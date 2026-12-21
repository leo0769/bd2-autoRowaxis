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

export type StatKey = 'atkPhys' | 'atkMag' | 'crit' | 'critDmg' | 'elem' | 'amp';

export interface BuffSpec {
  stat: StatKey;
  value: number;
  turns: number;
  scope: 'allies' | 'self' | 'next';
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
  basicDamage: number;
  skills: SkillV1[];
}

interface RawVariant {
  spReqCount?: number;
  cooldown?: number;
  repeatCount?: number;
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
      const scope: BuffSpec['scope'] = applyType === 1 ? 'allies' : applyType === 4 ? 'next' : 'self';
      out.buffs.push({ stat: 'amp', value: v, turns: Math.max(1, turns || 1), scope });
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
          effects: { buffs: [], spGain: 0 },
          resolved: false,
        };
      }
      const variants = rawGroup as RawVariant[];
      const idx = Math.max(0, Math.min(co.level, variants.length - 1));
      const v = variants[idx]!;
      let coef = 0;
      for (const bid of v.buffId ?? []) {
        const b = dataset.buffs[String(bid)] as { classType?: string; buffValue?: number; buffTurn?: number } | undefined;
        if (b && b.classType === 'DotDamage' && b.buffTurn === undefined && typeof b.buffValue === 'number' && b.buffValue > coef) {
          coef = b.buffValue;
        }
      }
      const hits = v.repeatCount && v.repeatCount > 0 ? v.repeatCount : 1;
      const effects = parseSkillEffects(v.buffId, dataset);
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
        isDamage: baseDamage > 0,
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

/** 角色定位能力汇总 */
export interface UnitCapabilities {
  maxDamage: number;
  hasDomain: boolean;
  vulnPhys: boolean;
  vulnMagic: boolean;
  hasAllyAtkPhys: boolean;
  hasAllyAtkMag: boolean;
  hasAllyCrit: boolean;
  hasAllyCritDmg: boolean;
  hasAllyAmp: boolean;
  maxSpGain: number;
}

export function capabilities(u: UnitV1): UnitCapabilities {
  const cap: UnitCapabilities = {
    maxDamage: 0,
    hasDomain: false,
    vulnPhys: false,
    vulnMagic: false,
    hasAllyAtkPhys: false,
    hasAllyAtkMag: false,
    hasAllyCrit: false,
    hasAllyCritDmg: false,
    hasAllyAmp: false,
    maxSpGain: 0,
  };
  for (const sk of u.skills) {
    if (sk.isDamage && sk.baseDamage > cap.maxDamage) cap.maxDamage = sk.baseDamage;
    const e = sk.effects;
    if (e.domain && e.domain.stat !== 'defense') cap.hasDomain = true;
    if (e.vuln) {
      if (e.vuln.atk === 'physical' || e.vuln.atk === 'all') cap.vulnPhys = true;
      if (e.vuln.atk === 'magic' || e.vuln.atk === 'all') cap.vulnMagic = true;
    }
    if (e.spGain > cap.maxSpGain) cap.maxSpGain = e.spGain;
    for (const b of e.buffs) {
      if (b.scope !== 'allies') continue;
      if (b.stat === 'atkPhys') cap.hasAllyAtkPhys = true;
      if (b.stat === 'atkMag') cap.hasAllyAtkMag = true;
      if (b.stat === 'crit') cap.hasAllyCrit = true;
      if (b.stat === 'critDmg') cap.hasAllyCritDmg = true;
      if (b.stat === 'amp') cap.hasAllyAmp = true;
    }
  }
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
 *  - 2 队（main/主队）：主 C（最高伤害技能）+ 队内拐（攻击/魔法增益、暴击、暴伤、伤害增幅），辅助在前、主 C 最后出手；
 *  - 3 队（cleanup/补伤）：剩余角色里伤害最高者。
 */
export function buildTeamsV1(allUnits: UnitV1[], maxTeamSize = 5): BuildTeamsResult {
  const caps = new Map<UnitV1, UnitCapabilities>();
  for (const u of allUnits) caps.set(u, capabilities(u));
  const capOf = (u: UnitV1) => caps.get(u)!;

  const rankedDps = [...allUnits].sort((a, b) => capOf(b).maxDamage - capOf(a).maxDamage || a.name.localeCompare(b.name));
  const mainDps = rankedDps[0];
  if (!mainDps || capOf(mainDps).maxDamage <= 0) {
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
  const setupScore = (u: UnitV1): number => {
    const c = capOf(u);
    let s = 0;
    if (c.hasDomain) s += 1000;
    if (mainType === 'physical' ? c.vulnPhys : c.vulnMagic) s += 600;
    s += c.maxSpGain * 40;
    return s;
  };
  const setupUnits = allUnits
    .filter((u) => !used.has(u.boxIndex) && setupScore(u) > 0)
    .sort((a, b) => setupScore(b) - setupScore(a) || a.name.localeCompare(b.name))
    .slice(0, maxTeamSize);
  for (const u of setupUnits) used.add(u.boxIndex);

  // ---------- 3 队（补伤）：剩余角色里伤害最高者 ----------
  const cleanupUnits = allUnits
    .filter((u) => !used.has(u.boxIndex) && capOf(u).maxDamage > 0)
    .sort((a, b) => capOf(b).maxDamage - capOf(a).maxDamage || a.name.localeCompare(b.name))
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
