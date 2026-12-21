/**
 * v1 引擎模型：把技能效果结构化（增益 / 易伤 / 领域 / SP 充能 / 伤害增幅），
 * 并支持「1 队垫刀开领域/上易伤/充 SP → 2 队主输出 → 3 队补伤」的多队编排。
 *
 * 数值口径仍为估算模型（见 docs/02 §8、docs/07）：不建模站位命中、连锁、持续伤害、Boss 机制、阵亡与爆发。
 * 效果解析依据原始 buffs 表字段：
 *  - StatBuff: statType 3=物攻% 4=魔法力% 7=暴击率 8=暴击伤害 9/11=属性伤害；buffApplyType 1=友军全体 2=自身 4=下一名友军
 *  - SkillPointBuff: SP 变化；EnhancedDamage: 伤害增幅；Vulnerable: 易伤(subType 1=物理 2=魔法 3=全)
 *  - Aura: 领域，AddBuffId 指向实际光环效果
 */
import type { BoxCharacter } from '../../box/types';
import type { HuntDataset } from '../../data/types';

export type StatKey = 'atkPhys' | 'atkMag' | 'crit' | 'critDmg' | 'elem' | 'amp' | 'dotAmp';

/** 属性编号（数据表）：1=火 2=风 3=光 4=暗 5=水 */
const ELEMENT_NUM: Record<string, number> = {
  火: 1, fire: 1, 风: 2, 風: 2, wind: 2, 光: 3, light: 3, 暗: 4, dark: 4, 水: 5, water: 5,
};
/** 克制关系：水克火、火克风、风克水、光暗互克 */
const COUNTERS: Record<number, number> = { 5: 1, 1: 2, 2: 5, 3: 4, 4: 3 };

/** 属性克制加成（克制时 +50% 属性伤害；光暗互克，火水风无逆克抗性，未克制返回 0） */
export function elementAdvantage(attacker: string | number | undefined, enemy: string | number | undefined): number {
  if (attacker === undefined || attacker === null || enemy === undefined || enemy === null) return 0;
  const a = typeof attacker === 'number' ? attacker : ELEMENT_NUM[String(attacker).trim()];
  const e = typeof enemy === 'number' ? enemy : ELEMENT_NUM[String(enemy).trim()];
  if (a === undefined || e === undefined || Number.isNaN(a) || Number.isNaN(e)) return 0;
  return COUNTERS[a] === e ? 0.5 : 0;
}

export interface BuffSpec {
  stat: StatKey;
  value: number;
  turns: number;
  scope: 'allies' | 'self' | 'next';
  /** 每次施放叠加层数 / 最大层数（血色 etc.，EnhancedDamage subType 16） */
  overlapCount?: number;
  overlapMax?: number;
  /** 吸收敌人身上的持续伤害效果来叠层（AddBuffId） */
  absorb?: boolean;
}

export interface VulnSpec {
  atk: 'physical' | 'magic' | 'all';
  value: number;
  turns: number;
}

export interface DomainSpec {
  stat: StatKey | 'defense';
  value: number;
  turns: number;
}

export interface SkillEffects {
  buffs: BuffSpec[];
  vuln?: VulnSpec;
  spGain: number;
  domain?: DomainSpec;
}

export interface DotSpec {
  /** 每回合系数（buffValue，如 3 = 300%/回合） */
  coef: number;
  turns: number;
}

/** 爆发（costumeBursts）：额外消耗 spCost，伤害倍率 ×multiplier（含直伤与 DOT） */
export interface BurstSpec {
  spCost: number;
  multiplier: number;
}

export interface SkillV1 {
  costumeId: number;
  costumeName: string;
  level: number;
  sp: number;
  cooldown: number;
  hits: number;
  coefPerHit: number;
  /** 无增益/易伤/领域的裸伤害（实际伤害结算时乘 buff） */
  baseDamage: number;
  isDamage: boolean;
  /** 持续伤害（每回合按施放者面板结算，持续 turns 回合，可跨队保留） */
  dots: DotSpec[];
  /** 该技能可用的最佳爆发档位（无则 undefined） */
  burst?: BurstSpec;
  /** 攻击范围形状（attackRange / attackRangeCount），用于计算命中 Boss 部位数 */
  rangeKind?: number;
  rangeCount?: number;
  /** 直伤按自身血气层数放大（如斐杰叛夜：每层血气造成 X% 魔法伤害） */
  bloodScale?: boolean;
  effects: SkillEffects;
  resolved: boolean;
}

export interface UnitV1 {
  /** 在 teams 数组内的槽位（0..4），也即出手顺序 */
  index: number;
  boxIndex: number;
  name: string;
  element: string;
  roleId: number;
  attackType: 'physical' | 'magic';
  panel: { attack: number; critChance: number; critDamage: number; elementDamage: number };
  /** 面板单段裸伤害（未含技能系数、未含增益） */
  damagePerHit: number;
  basicDamage: number;
  skills: SkillV1[];
}

interface RawVariant {
  spReqCount?: number;
  cooldown?: number;
  repeatCount?: number;
  attackRange?: number;
  attackRangeCount?: number;
  buffId?: number[];
}

function mapStat(statType: number | undefined): StatKey | undefined {
  switch (statType) {
    case 3:
      return 'atkPhys';
    case 4:
      return 'atkMag';
    case 7:
      return 'crit';
    case 8:
      return 'critDmg';
    case 9:
    case 11:
      return 'elem';
    default:
      return undefined;
  }
}

export function parseSkillEffects(buffIds: number[] | undefined, dataset: HuntDataset): SkillEffects {
  const out: SkillEffects = { buffs: [], spGain: 0 };
  if (!Array.isArray(buffIds)) return out;
  for (const id of buffIds) {
    const b = dataset.buffs[String(id)] as Record<string, unknown> | undefined;
    if (!b) continue;
    const ct = String(b['classType'] ?? '');
    const v = typeof b['buffValue'] === 'number' ? (b['buffValue'] as number) : undefined;
    const turns = typeof b['buffTurn'] === 'number' ? (b['buffTurn'] as number) : 0;
    const applyType = typeof b['buffApplyType'] === 'number' ? (b['buffApplyType'] as number) : undefined;

    if (ct === 'StatBuff' && v !== undefined && v > 0) {
      const stat = mapStat(typeof b['statType'] === 'number' ? (b['statType'] as number) : undefined);
      if (!stat) continue;
      const scope: BuffSpec['scope'] = applyType === 1 ? 'allies' : applyType === 4 ? 'next' : 'self';
      out.buffs.push({ stat, value: v, turns: Math.max(1, turns || 1), scope });
      continue;
    }
    if (ct === 'SkillPointBuff' && v !== undefined && v > 0) {
      out.spGain += v;
      continue;
    }
    if (ct === 'EnhancedDamage' && v !== undefined && v > 0) {
      const sub = typeof b['subType'] === 'number' ? (b['subType'] as number) : undefined;
      const scope: BuffSpec['scope'] = applyType === 1 ? 'allies' : applyType === 4 ? 'next' : 'self';
      const bs: BuffSpec = { stat: sub === 16 ? 'dotAmp' : 'amp', value: v, turns: Math.max(1, turns || 1), scope };
      const oc = b['overLapCount'];
      const om = b['overLapMax'];
      if (typeof oc === 'number' && oc > 0) bs.overlapCount = oc;
      if (typeof om === 'number' && om > 0) bs.overlapMax = om;
      out.buffs.push(bs);
      continue;
    }
    if (ct === 'HitTargetBuffGroupCountAddBuff') {
      // 吸收敌人身上的持续伤害效果 → 叠加血色（dotAmp）：AddBuffId 指向真实叠层 buff
      const addId = b['AddBuffId'];
      if (addId !== undefined) {
        const add = dataset.buffs[String(addId)] as Record<string, unknown> | undefined;
        if (add && add['classType'] === 'EnhancedDamage' && add['subType'] === 16 && typeof add['buffValue'] === 'number') {
          const om = typeof add['overLapMax'] === 'number' && add['overLapMax'] > 0 ? (add['overLapMax'] as number) : 40;
          out.buffs.push({
            stat: 'dotAmp',
            value: add['buffValue'] as number,
            turns: Math.max(1, typeof add['buffTurn'] === 'number' ? (add['buffTurn'] as number) : 6),
            scope: 'self',
            absorb: true,
            overlapCount: 1,
            overlapMax: om,
          });
        }
      }
      continue;
    }
    if (ct === 'Vulnerable' && v !== undefined && v > 0) {
      const sub = typeof b['subType'] === 'number' ? (b['subType'] as number) : 3;
      const atk: VulnSpec['atk'] = sub === 1 ? 'physical' : sub === 2 ? 'magic' : 'all';
      out.vuln = { atk, value: v, turns: Math.max(1, turns || 1) };
      continue;
    }
    if (ct === 'Aura') {
      const addId = b['AddBuffId'];
      const auraTurns = Math.max(1, turns || 1);
      if (addId !== undefined) {
        const add = dataset.buffs[String(addId)] as Record<string, unknown> | undefined;
        if (add && add['classType'] === 'StatBuff') {
          const stat = mapStat(typeof add['statType'] === 'number' ? (add['statType'] as number) : undefined);
          if (stat) {
            // 光环类 StatBuff 的实际数值在 magicValue（如 2401005 statType 11 magicValue 0.2）
            const mv = typeof add['magicValue'] === 'number' ? (add['magicValue'] as number) : undefined;
            const av = mv !== undefined ? mv : typeof add['buffValue'] === 'number' ? (add['buffValue'] as number) : 0;
            if (av > 0) {
              out.domain = { stat, value: av, turns: auraTurns };
            } else {
              out.domain = { stat: 'defense', value: 0, turns: auraTurns };
            }
          }
        } else {
          out.domain = { stat: 'defense', value: 0, turns: auraTurns };
        }
      }
    }
  }
  return out;
}

/** 从 costumeBursts 组里取最优爆发档位（valueType 10 = 伤害倍率增幅；按「倍率增幅/总 SP 消耗」择优） */
export function parseBurst(group: unknown): BurstSpec | undefined {
  if (!group || typeof group !== 'object') return undefined;
  let best: BurstSpec | undefined;
  let bestScore = 0;
  for (const raw of Object.values(group as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as { spReqCount?: number; modifyValue?: number[]; valueType?: number[] };
    const types = r.valueType ?? [];
    const vals = r.modifyValue ?? [];
    let mult = 1;
    for (let i = 0; i < types.length; i++) {
      if (types[i] === 10 && typeof vals[i] === 'number' && vals[i]! > 0) mult += vals[i]!;
    }
    if (mult <= 1) continue;
    const spCost = typeof r.spReqCount === 'number' && r.spReqCount > 0 ? r.spReqCount : 0;
    const score = (mult - 1) / (spCost + 1);
    if (!best || score > bestScore) {
      best = { spCost, multiplier: mult };
      bestScore = score;
    }
  }
  return best;
}

export function buildUnitsV1(characters: BoxCharacter[], dataset: HuntDataset): UnitV1[] {
  const costumeById = new Map(dataset.costumes.map((c) => [c.id, c]));
  return characters.map((ch, boxIndex) => {
    const s = ch.stats;
    const phys = s.physicalDamage ?? 0;
    const magic = s.magicDamage ?? 0;
    const attackType: 'physical' | 'magic' = phys >= magic ? 'physical' : 'magic';
    const attack = Math.max(phys, magic);
    const critChance = Math.max(0, s.criticalChance ?? 0);
    const critDamage = Math.max(0, s.criticalDamage ?? 0);
    const elementDamage = Math.max(0, s.elementDamage ?? 0);
    const critMult = 1 + critChance * critDamage;
    const damagePerHit = attack * critMult * (1 + elementDamage);

    const skills: SkillV1[] = ch.costumes.map((co) => {
      const dsCostume = costumeById.get(co.costumeId);
      const rawGroup = dsCostume?.skillGroupId !== undefined ? dataset.skills[String(dsCostume.skillGroupId)] : undefined;
      if (!Array.isArray(rawGroup) || rawGroup.length === 0) {
        return {
          costumeId: co.costumeId,
          costumeName: co.name,
          level: co.level,
          sp: 0,
          cooldown: 0,
          hits: 1,
          coefPerHit: 0,
          baseDamage: 0,
          isDamage: false,
          dots: [],
          effects: { buffs: [], spGain: 0 },
          resolved: false,
        };
      }
      const variants = rawGroup as RawVariant[];
      const idx = Math.max(0, Math.min(co.level, variants.length - 1));
      const v = variants[idx]!;
      let coef = 0;
      const dots: DotSpec[] = [];
      for (const bid of v.buffId ?? []) {
        const b = dataset.buffs[String(bid)] as { classType?: string; buffValue?: number; buffTurn?: number } | undefined;
        if (!b || b.classType !== 'DotDamage' || typeof b.buffValue !== 'number' || b.buffValue <= 0) continue;
        if (b.buffTurn === undefined) {
          if (b.buffValue > coef) coef = b.buffValue;
        } else if (b.buffTurn > 0) {
          dots.push({ coef: b.buffValue, turns: b.buffTurn });
        }
      }
      const hits = v.repeatCount && v.repeatCount > 0 ? v.repeatCount : 1;
      const effects = parseSkillEffects(v.buffId, dataset);
      // 自身叠血气（非吸收型 dotAmp）且有直伤 → 伤害按血气层数放大
      const selfBlood = effects.buffs.some((b) => b.stat === 'dotAmp' && b.scope === 'self' && !b.absorb && (b.overlapCount ?? 0) > 0);
      const bloodScale = selfBlood && coef > 0;
      const baseDamage = coef > 0 ? damagePerHit * hits * coef : 0;
      return {
        costumeId: co.costumeId,
        costumeName: co.name,
        level: co.level,
        sp: v.spReqCount ?? 0,
        cooldown: v.cooldown ?? 0,
        hits,
        coefPerHit: coef,
        baseDamage,
        isDamage: baseDamage > 0 || dots.length > 0,
        dots,
        burst: parseBurst(dataset.costumeBursts?.[String(co.costumeId)]),
        rangeKind: v.attackRange,
        rangeCount: v.attackRangeCount,
        bloodScale,
        effects,
        resolved: true,
      };
    });

    return {
      index: boxIndex,
      boxIndex,
      name: ch.name,
      element: ch.element ?? '未知',
      roleId: ch.roleId,
      attackType,
      panel: { attack, critChance, critDamage, elementDamage },
      damagePerHit,
      basicDamage: damagePerHit,
      skills,
    };
  });
}

/** 技能是否带「可配合」效果（非纯伤害技能） */
export function hasSupportEffects(sk: SkillV1): boolean {
  const e = sk.effects;
  return e.buffs.length > 0 || !!e.vuln || e.spGain > 0 || !!e.domain;
}

/** 10 回合循环估算参数（缺省按魔兽追踪者规则：T10、SP 20 上限、起始 20、每回合 +5、普攻 +1） */
export interface CycleOptions {
  rounds?: number;
  spStart?: number;
  spTurn?: number;
  spCap?: number;
  basicSpGain?: number;
  /** Boss 属性（编号或中文名），用于属性克制 +50% 属性伤害 */
  enemyElement?: number | string;
}

/**
 * 单角色 10 回合循环输出估算（主 C 评分口径）：
 * - 每回合 SP = 上回合余额 + spTurn + 4 名普攻队友回 4×basicSpGain（近似 5 人主队的 SP 供给）；
 * - 技能受 SP 与冷却约束，可选普攻 / 各技能 / 各技能的爆发版（额外 SP 换倍率）；
 * - 伤害计入直接伤害（hits × coef）与 DOT 的全部回合（本轮起未超过剩余回合数）；
 * - 未计队友的增益/易伤/领域（用于横向比较角色自身潜力，不算绝对伤害）。
 */
export function estimateCycleDamage(unit: UnitV1, opts: CycleOptions = {}): number {
  const rounds = opts.rounds ?? 10;
  const spStart = opts.spStart ?? 20;
  const spTurn = opts.spTurn ?? 5;
  const spCap = opts.spCap ?? 20;
  const bg = opts.basicSpGain ?? 1;
  const allyGain = 4 * bg;
  const adv = elementAdvantage(unit.element, opts.enemyElement) > 0 ? 1 : 0;
  // 面板单段伤害：
  // 规则：属性伤害（面板属性伤害 + 领域/属性增伤）只在属性克制时生效；克制时再 +50% 属性伤害
  const baseDph =
    unit.panel.attack *
    (1 + unit.panel.critChance * unit.panel.critDamage) *
    (adv ? 1 + unit.panel.elementDamage + 0.5 : 1);

  interface S {
    sp: number;
    cds: number[];
    dmg: number;
  }
  let states = new Map<string, S>();
  const cd0 = unit.skills.map(() => 0);
  states.set(`${Math.min(spCap, spStart)}|${cd0.join(',')}`, { sp: Math.min(spCap, spStart), cds: cd0, dmg: 0 });

  for (let r = 1; r <= rounds; r++) {
    const next = new Map<string, S>();
    const push = (sp: number, cds: number[], dmg: number) => {
      const key = `${sp}|${cds.join(',')}`;
      const old = next.get(key);
      if (!old || dmg > old.dmg) next.set(key, { sp, cds, dmg });
    };
    for (const st of states.values()) {
      const sp0 = r === 1 ? st.sp : Math.min(spCap, st.sp + spTurn + allyGain);
      const cds0 = r === 1 ? st.cds : st.cds.map((v) => (v > 0 ? v - 1 : 0));
      // 普攻
      push(Math.min(spCap, sp0 + bg), cds0, st.dmg + baseDph);
      for (let i = 0; i < unit.skills.length; i++) {
        const sk = unit.skills[i]!;
        if (cds0[i]! > 0 || sk.sp > sp0) continue;
        const rem = rounds - r + 1;
        const dotTotal = sk.dots.reduce((a, d) => a + baseDph * d.coef * Math.min(d.turns, rem), 0);
        const direct = sk.coefPerHit > 0 ? baseDph * sk.hits * sk.coefPerHit : 0;
        const total = direct + dotTotal;
        if (total <= 0) continue;
        const cds1 = cds0.slice();
        if (sk.cooldown > 0) cds1[i] = sk.cooldown;
        push(Math.min(spCap, sp0 - sk.sp), cds1, st.dmg + total);
        if (sk.burst && sk.sp + sk.burst.spCost <= sp0) {
          push(Math.min(spCap, sp0 - sk.sp - sk.burst.spCost), cds1.slice(), st.dmg + total * sk.burst.multiplier);
        }
      }
    }
    states = new Map(
      [...next.values()]
        .sort((a, b) => b.dmg - a.dmg)
        .slice(0, 48)
        .map((st) => [`${st.sp}|${st.cds.join(',')}`, st] as const),
    );
  }
  let best = 0;
  for (const st of states.values()) if (st.dmg > best) best = st.dmg;
  return best;
}

/** 角色定位能力汇总 */
export interface UnitCapabilities {
  /** 单次技能最高直伤（旧 v0/v1 口径，仅直伤） */
  maxDamage: number;
  /** 单次技能完整伤害（直伤 + 全部 DOT，不含爆发） */
  maxSkillTotal: number;
  /** 10 回合循环输出估算（含 SP/CD/爆发/DOT/属性克制） */
  cycleDamage: number;
  hasDomain: boolean;
  vulnPhys: boolean;
  vulnMagic: boolean;
  hasAllyAtkPhys: boolean;
  hasAllyAtkMag: boolean;
  hasAllyCrit: boolean;
  hasAllyCritDmg: boolean;
  hasAllyAmp: boolean;
  maxSpGain: number;
  /** 拥有持续伤害技能的数量 / 持续伤害总系数（后续轮次） */
  dotSkillCount: number;
  dotCoefTotal: number;
  /** 是否有「吸收持续伤害叠血气」类技能（需垫队铺 DOT） */
  hasAbsorbDot: boolean;
}

export function capabilities(u: UnitV1, opts: CycleOptions = {}): UnitCapabilities {
  const cap: UnitCapabilities = {
    maxDamage: 0,
    maxSkillTotal: 0,
    cycleDamage: 0,
    hasDomain: false,
    vulnPhys: false,
    vulnMagic: false,
    hasAllyAtkPhys: false,
    hasAllyAtkMag: false,
    hasAllyCrit: false,
    hasAllyCritDmg: false,
    hasAllyAmp: false,
    maxSpGain: 0,
    dotSkillCount: 0,
    dotCoefTotal: 0,
    hasAbsorbDot: false,
  };
  for (const sk of u.skills) {
    const dotTotal = sk.dots.reduce((a, d) => a + u.damagePerHit * d.coef * d.turns, 0);
    const one = (sk.coefPerHit > 0 ? u.damagePerHit * sk.hits * sk.coefPerHit : 0) + dotTotal;
    if (sk.baseDamage > cap.maxDamage) cap.maxDamage = sk.baseDamage;
    if (one > cap.maxSkillTotal) cap.maxSkillTotal = one;
    const e = sk.effects;
    if (e.domain && e.domain.stat !== 'defense') cap.hasDomain = true;
    if (e.vuln) {
      if (e.vuln.atk === 'physical' || e.vuln.atk === 'all') cap.vulnPhys = true;
      if (e.vuln.atk === 'magic' || e.vuln.atk === 'all') cap.vulnMagic = true;
    }
    if (e.spGain > cap.maxSpGain) cap.maxSpGain = e.spGain;
    if (sk.dots.length > 0) {
      cap.dotSkillCount += 1;
      cap.dotCoefTotal += sk.dots.reduce((a, d) => a + d.coef * d.turns, 0);
    }
    if (e.buffs.some((b) => b.absorb)) cap.hasAbsorbDot = true;
    for (const b of e.buffs) {
      if (b.scope !== 'allies') continue;
      if (b.stat === 'atkPhys') cap.hasAllyAtkPhys = true;
      if (b.stat === 'atkMag') cap.hasAllyAtkMag = true;
      if (b.stat === 'crit') cap.hasAllyCrit = true;
      if (b.stat === 'critDmg') cap.hasAllyCritDmg = true;
      if (b.stat === 'amp') cap.hasAllyAmp = true;
    }
  }
  cap.cycleDamage = estimateCycleDamage(u, opts);
  return cap;
}

export interface TeamPlanV1 {
  role: 'setup' | 'main' | 'cleanup';
  units: UnitV1[];
}

export interface BuildTeamsResult {
  teams: TeamPlanV1[];
  mainDamageType: 'physical' | 'magic';
  mainDpsName: string;
}

/**
 * 角色定位组队（v1 启发式）：
 *  - 1 队（setup/垫队）：领域、对主 C 攻击类型生效的易伤、SP 充能（跨队/全局收益），不占用队内增伤拐；
 *  - 2 队（main/主队）：主 C（10 回合循环输出估算最高：直伤+DOT+爆发+SP/冷却）+ 队内拐（攻击/魔法增益、暴击、暴伤、伤害增幅），辅助在前、主 C 最后出手；
 *  - 3 队（cleanup/补伤）：剩余角色里伤害最高者。
 */
export function buildTeamsV1(
  allUnits: UnitV1[],
  maxTeamSize = 5,
  cycleOpts: CycleOptions = {},
  /** 指定主 C（boxIndex）；缺省按循环估算最高者 */
  mainDpsBoxIndex?: number,
): BuildTeamsResult {
  const caps = new Map<UnitV1, UnitCapabilities>();
  for (const u of allUnits) caps.set(u, capabilities(u, cycleOpts));
  const capOf = (u: UnitV1) => caps.get(u)!;

  // 主 C = 10 回合循环估算输出最高者（含 DOT / 爆发 / SP / 冷却 / 属性克制），不再只看单次直伤
  const rankedDps = [...allUnits].sort((a, b) => capOf(b).cycleDamage - capOf(a).cycleDamage || a.name.localeCompare(b.name));
  const chosen =
    mainDpsBoxIndex !== undefined ? allUnits.find((u) => u.boxIndex === mainDpsBoxIndex) : undefined;
  const mainDps = chosen && capOf(chosen).cycleDamage > 0 ? chosen : rankedDps[0];
  if (!mainDps || capOf(mainDps).cycleDamage <= 0) {
    throw new Error('box 中没有可用的输出角色');
  }
  const mainType = mainDps.attackType;
  const used = new Set<number>([mainDps.boxIndex]);

  // ---------- 2 队（主队）：先锁定主 C 的队内拐（攻击/魔法增益、暴击、暴伤、伤害增幅、SP 充能） ----------
  const supportScore = (u: UnitV1): number => {
    const c = capOf(u);
    let s = 0;
    if (mainType === 'physical' ? c.hasAllyAtkPhys : c.hasAllyAtkMag) s += 1000;
    if (c.hasAllyCrit) s += 800;
    if (c.hasAllyCritDmg) s += 700;
    if (c.hasAllyAmp) s += 600;
    if (c.maxSpGain > 0) s += 300 + c.maxSpGain * 20;
    return s;
  };
  const mainSupports = allUnits
    .filter((u) => !used.has(u.boxIndex) && supportScore(u) > 0)
    .sort((a, b) => supportScore(b) - supportScore(a) || a.name.localeCompare(b.name))
    .slice(0, maxTeamSize - 1);
  for (const u of mainSupports) used.add(u.boxIndex);

  // ---------- 1 队（垫队）：从剩余角色里选有跨队收益的（领域 / 对主 C 攻击类型生效的易伤 / SP 充能） ----------
  const mainAbsorb = capOf(mainDps).hasAbsorbDot;
  const setupScore = (u: UnitV1): number => {
    const c = capOf(u);
    let s = 0;
    if (c.hasDomain) s += 1000;
    if (mainType === 'physical' ? c.vulnPhys : c.vulnMagic) s += 600;
    s += c.maxSpGain * 40;
    // 主 C 有吸收型血气（斐杰圣诞皮）：垫队优先铺持续伤害供吸收（最多约 4 个 DOT 即可叠满 40 层，超出无收益）
    if (mainAbsorb) {
      s += Math.min(4, c.dotSkillCount) * 550 + Math.min(800, c.dotCoefTotal * 4);
    }
    return s;
  };
  const setupUnits = allUnits
    .filter((u) => !used.has(u.boxIndex) && setupScore(u) > 0)
    .sort((a, b) => setupScore(b) - setupScore(a) || a.name.localeCompare(b.name))
    .slice(0, maxTeamSize);
  for (const u of setupUnits) used.add(u.boxIndex);

  // ---------- 3 队（补伤）：剩余角色里伤害最高者 ----------
  const cleanupUnits = allUnits
    .filter((u) => !used.has(u.boxIndex) && capOf(u).cycleDamage > 0)
    .sort((a, b) => capOf(b).cycleDamage - capOf(a).cycleDamage || a.name.localeCompare(b.name))
    .slice(0, maxTeamSize);

  const reindex = (units: UnitV1[]): UnitV1[] => units.map((u, i) => ({ ...u, index: i }));
  const mainUnits: UnitV1[] = [...mainSupports, mainDps];
  const teams: TeamPlanV1[] = [];
  if (setupUnits.length > 0) teams.push({ role: 'setup', units: reindex(setupUnits) });
  teams.push({ role: 'main', units: reindex(mainUnits) });
  if (cleanupUnits.length > 0 && teams.length < 3) teams.push({ role: 'cleanup', units: reindex(cleanupUnits) });

  // 统一重新编号（team 内 slot）
  const finalTeams = teams.map((t) => ({ ...t, units: reindex(t.units) }));
  return { teams: finalTeams, mainDamageType: mainType, mainDpsName: mainDps.name };
}

/** 主 C 候选排名（按循环输出估算，取前 limit 名）；供求解器「候选主 C 逐个建队实测」使用 */
export function rankMainCandidates(
  allUnits: UnitV1[],
  cycleOpts: CycleOptions = {},
  limit = 4,
): Array<{ boxIndex: number; name: string; cycleDamage: number }> {
  const rows = allUnits.map((u) => {
    const cap = capabilities(u, cycleOpts);
    return { boxIndex: u.boxIndex, name: u.name, cycleDamage: cap.cycleDamage };
  });
  rows.sort((a, b) => b.cycleDamage - a.cycleDamage || a.name.localeCompare(b.name));
  return rows.filter((r) => r.cycleDamage > 0).slice(0, Math.max(1, limit));
}
