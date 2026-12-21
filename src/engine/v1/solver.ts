/**
 * v1 多队排轴求解器（v1.4）：
 *  - 全局 10 回合时间线（T1..T10，第 11 回合死亡时间）；
 *  - 队伍按 1→2→3 顺序出场，只能在回合边界切到下一队（切换后旧队不再出场）；
 *  - 1 队=垫队（领域/易伤/SP 充能），2 队=主队（主 C+队内拐），3 队=补伤；
 *  - 支持：属性/暴击/暴伤/属性伤害/伤害增幅/持续伤害增幅（血色）增益、易伤、领域、SP 回复；
 *  - 属性伤害只在「属性克制」时生效（克制 +50% 属性伤害）；每段命中叠连锁（每层 +10%）；
 *  - 持续伤害（出血/DOT）：回合末结算，按施放者当前面板+buff 重算，重复施放刷新不叠加，不同服装共存；
 *  - 爆发（costumeBursts）：额外 SP 换倍率（最强伤害技能可选）。
 *  - 用 Beam Search 在「是否换队 × 每回合 5 个槽位的动作选择」上求累计伤害最大。
 */
import type { HuntDataset } from '../../data/types';
import {
  buildTeamsV1,
  buildUnitsV1,
  elementAdvantage,
  rankMainCandidates,
  type SkillV1,
  type StatKey,
  type TeamPlanV1,
  type UnitV1,
} from './model';
import type { BoxCharacter } from '../../box/types';
import { skillPartWeight, type BossPartCell } from './range';

export interface V1Config {
  /** Boss 属性（属性克制 +50% 属性伤害；缺省不计算克制，此时属性伤害不生效） */
  enemyElement?: number | string;
  rounds: number;
  spStart: number;
  spTurn: number;
  spCap: number;
  /** 普攻恢复 SP，缺省 1 */
  basicSpGain?: number;
  /** 每层连锁增伤（缺省取 battleDefault.chainDamageValue=0.1） */
  chainRate?: number;
  /** Boss 部位数（吸收类血气叠层：每个部位的持续伤害各计 1 个效果） */
  bossPartCount?: number;
  /** Boss 部位格与弱点（用于技能命中多部位/弱点倍率） */
  bossParts?: BossPartCell[];
  beamWidth?: number;
}

interface BuffInst {
  stat: StatKey;
  value: number;
  remaining: number;
  /** 叠层数（dotAmp / 血色） */
  stacks?: number;
  overlapMax?: number;
}
interface VulnInst {
  atk: 'physical' | 'magic';
  value: number;
  remaining: number;
}
interface DomainInst {
  stat: StatKey;
  value: number;
  remaining: number;
}
/** 持续伤害（挂在 Boss 身上，换队保留；回合末按施放者当前面板+buff 结算） */
interface DotInst {
  teamIdx: number;
  slot: number;
  costumeId: number;
  dotIndex: number;
  /** 每回合系数（含爆发倍率） */
  coef: number;
  /** 命中部位倍率（多部位/弱点；DOT 按施加时的命中部位数放大） */
  weight: number;
  remaining: number;
}

/** 易伤：按攻击类型各保留一条（同名/更强则刷新，不重复叠加多个来源） */
function applyVulnList(list: VulnInst[], v: { atk: 'physical' | 'magic' | 'all'; value: number; turns: number }): VulnInst[] {
  const affected: Array<'physical' | 'magic'> = v.atk === 'all' ? ['physical', 'magic'] : [v.atk];
  const out = list.slice();
  for (const a of affected) {
    const idx = out.findIndex((x) => x.atk === a);
    if (idx >= 0) {
      if (v.value >= out[idx]!.value) out[idx] = { atk: a, value: v.value, remaining: v.turns };
    } else {
      out.push({ atk: a, value: v.value, remaining: v.turns });
    }
  }
  return out;
}

export interface V1Step {
  slot: number;
  costumeId: number | null;
  /** 是否开爆发 */
  burst?: boolean;
}

export interface V1PlanRound {
  teamIdx: number;
  switched: boolean;
  steps: V1Step[];
}

export interface V1ActionLog {
  slot: number;
  unitName: string;
  kind: 'basic' | 'skill';
  costumeId: number | null;
  label: string;
  spCost: number;
  spDelta: number;
  damage: number;
  /** 是否开爆发 */
  burst?: boolean;
  /** 本动作施加/刷新的配合效果摘要（用于展示） */
  effectSummary: string;
}

export interface V1RoundLog {
  round: number;
  teamIdx: number;
  teamRole: TeamPlanV1['role'];
  spStart: number;
  spEnd: number;
  actions: V1ActionLog[];
  /** 本回合 DOT 结算伤害 */
  dotDamage: number;
  roundDamage: number;
  totalDamage: number;
}

export interface V1SolveResult {
  teams: TeamPlanV1[];
  mainDamageType: 'physical' | 'magic';
  mainDpsName: string;
  rounds: V1RoundLog[];
  totalDamage: number;
  teamDamage: number[];
  teamRounds: number[][];
  totalRounds: number;
}

interface State {
  teamIdx: number;
  sp: number;
  cds: number[];
  ally: BuffInst[][];
  domains: DomainInst[];
  vulns: VulnInst[];
  dots: DotInst[];
  damage: number;
  plan: V1PlanRound[];
}

function offsetsOf(team: TeamPlanV1): number[] {
  const offs: number[] = [];
  let total = 0;
  for (const u of team.units) {
    offs.push(total);
    total += u.skills.length;
  }
  return offs;
}

function zeroCds(team: TeamPlanV1): number[] {
  return new Array<number>(team.units.reduce((a, u) => a + u.skills.length, 0)).fill(0);
}

/** 施加/刷新一个增益：dotAmp 按层叠加（上限 overlapMax，回合刷新）；普通效果同值刷新不叠加 */
function applyBuff(
  list: BuffInst[],
  stat: StatKey,
  value: number,
  turns: number,
  overlapCount?: number,
  overlapMax?: number,
): BuffInst[] {
  if (stat === 'dotAmp' && overlapCount !== undefined && overlapCount > 0) {
    // 不同来源的血气独立成池（叛夜上限 20 与圣诞主宰上限 40 分开叠，可合计 60 层）
    const capKey = overlapMax ?? 99;
    const idx = list.findIndex(
      (b) => b.stat === 'dotAmp' && Math.abs(b.value - value) < 1e-9 && (b.overlapMax ?? 99) === capKey,
    );
    if (idx >= 0) {
      const old = list[idx]!;
      const cap = overlapMax ?? old.overlapMax ?? 99;
      const out = list.slice();
      out[idx] = {
        ...old,
        stacks: Math.min(cap, (old.stacks ?? 1) + overlapCount),
        remaining: Math.max(old.remaining, turns),
        overlapMax: cap,
      };
      return out;
    }
    return [...list, { stat, value, remaining: turns, stacks: overlapCount, overlapMax: overlapMax ?? 99 }];
  }
  const out = list.filter((b) => !(b.stat === stat && Math.abs(b.value - value) < 1e-9));
  out.push({ stat, value, remaining: turns });
  return out;
}

/** 当前 dotAmp（血气）总层数 */
function dotAmpStacks(buffs: BuffInst[]): number {
  let s = 0;
  for (const b of buffs) if (b.stat === 'dotAmp') s += b.stacks ?? 1;
  return s;
}

function sumStat(buffs: BuffInst[], domains: DomainInst[], key: StatKey): number {
  let s = 0;
  for (const b of buffs) if (b.stat === key) s += b.value * (b.stacks ?? 1);
  for (const d of domains) if (d.stat === key) s += d.value;
  return s;
}

/** 单段伤害系数（1 段、系数 1）：面板 × 攻击增益 × 暴击期望 × 克制属性乘区 × 增伤 × 易伤 */
function perHitDamage(
  unit: UnitV1,
  buffs: BuffInst[],
  domains: DomainInst[],
  vulns: VulnInst[],
  enemyElement?: number | string,
): number {
  const atkKey: StatKey = unit.attackType === 'physical' ? 'atkPhys' : 'atkMag';
  const atkAdd = sumStat(buffs, domains, atkKey);
  const critAdd = sumStat(buffs, domains, 'crit');
  const critDmgAdd = sumStat(buffs, domains, 'critDmg');
  const elemAdd = sumStat(buffs, domains, 'elem');
  const ampAdd = sumStat(buffs, domains, 'amp');
  const critChance = Math.max(0, Math.min(1, unit.panel.critChance + critAdd));
  const critDamage = Math.max(0, unit.panel.critDamage + critDmgAdd);
  const critMult = 1 + critChance * critDamage;
  // 属性伤害只在克制时生效：面板属性伤害 + 属性增伤增益 + 克制 50%
  const adv = elementAdvantage(unit.element, enemyElement) > 0;
  const elem = adv ? Math.max(0, unit.panel.elementDamage + elemAdd + 0.5) : 0;
  let vuln = 0;
  for (const v of vulns) if (v.atk === unit.attackType) vuln = Math.max(vuln, v.value);
  const attack = unit.panel.attack * (1 + atkAdd);
  return attack * critMult * (1 + elem) * (1 + ampAdd) * (1 + vuln);
}

/** 技能直伤（逐段吃连锁：每命中 1 段 +率，段内顺序累加） */
function directDamage(
  unit: UnitV1,
  coef: number,
  hits: number,
  buffs: BuffInst[],
  domains: DomainInst[],
  vulns: VulnInst[],
  enemyElement: number | string | undefined,
  chain: number,
  chainRate: number,
  burstMult: number,
): number {
  const base = perHitDamage(unit, buffs, domains, vulns, enemyElement) * coef * burstMult;
  // sum_{i=0..hits-1} (1 + chainRate*(chain+i))
  const chainMult = hits * (1 + chainRate * chain) + chainRate * ((hits * (hits - 1)) / 2);
  return base * chainMult;
}

/** DOT 每回合伤害：按施放者当前面板+buff 重算，受持续伤害增幅（dotAmp/血色）加成，不吃连锁 */
function dotTickDamage(
  unit: UnitV1,
  coef: number,
  weight: number,
  ownerBuffs: BuffInst[],
  domains: DomainInst[],
  vulns: VulnInst[],
  enemyElement?: number | string,
): number {
  const dotAmp = sumStat(ownerBuffs, domains, 'dotAmp');
  return perHitDamage(unit, ownerBuffs, domains, vulns, enemyElement) * coef * (1 + dotAmp) * weight;
}

interface Option {
  skill: SkillV1 | null; // null = basic
  burst?: boolean;
}

function skillSupportScore(sk: SkillV1): number {
  const e = sk.effects;
  let s = 0;
  if (e.domain && e.domain.stat !== 'defense') s += 100;
  if (e.vuln) s += 80;
  s += e.spGain * 15;
  if (e.buffs.length > 0) s += 60;
  for (const d of sk.dots) s += 50 + d.coef * d.turns * 4; // 持续伤害：垫队铺 DOT 有跨队价值
  return s;
}

function skillTotalCoef(sk: SkillV1): number {
  const direct = sk.coefPerHit * sk.hits;
  const dot = sk.dots.reduce((a, d) => a + d.coef * d.turns, 0);
  return direct + dot;
}

function optionsForUnit(unit: UnitV1): Option[] {
  const opts: Option[] = [{ skill: null }];
  const dmg = unit.skills
    .filter((s) => s.isDamage)
    .sort((a, b) => skillTotalCoef(b) / Math.max(1, b.sp) - skillTotalCoef(a) / Math.max(1, a.sp) || a.costumeId - b.costumeId)[0];
  const supps = unit.skills
    .filter((s) => skillSupportScore(s) > 0)
    .filter((s) => s !== dmg)
    .sort((a, b) => skillSupportScore(b) - skillSupportScore(a) || a.sp - b.sp || a.costumeId - b.costumeId)
    .slice(0, 2);
  const seen = new Set<number>();
  for (const s of [dmg, ...supps]) {
    if (s && !seen.has(s.costumeId)) {
      seen.add(s.costumeId);
      opts.push({ skill: s });
      if (s === dmg && s.burst) opts.push({ skill: s, burst: true });
    }
  }
  return opts;
}

function stateKey(s: State): string {
  const allyKey = s.ally
    .map((list) => list.map((b) => `${b.stat}:${b.value}:${b.stacks ?? 1}:${b.remaining}`).sort().join(','))
    .join('|');
  const domKey = s.domains.map((d) => `${d.stat}:${d.value}:${d.remaining}`).sort().join(',');
  const vulnKey = s.vulns.map((v) => `${v.atk}:${v.value}:${v.remaining}`).sort().join(',');
  const dotKey = s.dots
    .map((d) => `${d.teamIdx}:${d.slot}:${d.costumeId}:${d.dotIndex}:${d.coef}:${Math.round(d.weight)}:${d.remaining}`)
    .sort()
    .join(',');
  return `${s.teamIdx}#${s.sp}#${s.cds.join(',')}#${allyKey}#${domKey}#${vulnKey}#${dotKey}`;
}

export interface SolveV1Options extends V1Config {
  maxTeamSize?: number;
  /** 强制指定主 C（boxIndex）；缺省用循环估算最高者 */
  mainDpsBoxIndex?: number;
}

export function solveFiendV1(characters: BoxCharacter[], dataset: HuntDataset, cfg: SolveV1Options): V1SolveResult {
  const units = buildUnitsV1(characters, dataset);
  const built = buildTeamsV1(
    units,
    cfg.maxTeamSize ?? 5,
    {
      rounds: cfg.rounds,
      spStart: cfg.spStart,
      spTurn: cfg.spTurn,
      spCap: cfg.spCap,
      basicSpGain: cfg.basicSpGain ?? 1,
      enemyElement: cfg.enemyElement,
    },
    cfg.mainDpsBoxIndex,
  );
  const teams = built.teams;
  const beamWidth = Math.max(1, cfg.beamWidth ?? 16);
  const basicGain = cfg.basicSpGain ?? 1;
  const chainRate = cfg.chainRate ?? (typeof dataset.battleDefault?.chainDamageValue === 'number' ? dataset.battleDefault.chainDamageValue : 0.1);
  const enemyElement = cfg.enemyElement;
  const parts = Math.max(1, cfg.bossPartCount ?? 1);
  const partCache = new Map<SkillV1, number>();
  const partWeight = (sk: SkillV1): number => {
    let w = partCache.get(sk);
    if (w === undefined) {
      w = skillPartWeight(cfg.bossParts, sk.rangeKind, sk.rangeCount);
      partCache.set(sk, w);
    }
    return w;
  };

  const layouts = teams.map((t) => offsetsOf(t));
  const teamOptions = teams.map((t) => t.units.map((u) => optionsForUnit(u)));

  let beam: State[] = [
    {
      teamIdx: 0,
      sp: 0,
      cds: zeroCds(teams[0]!),
      ally: teams[0]!.units.map(() => []),
      domains: [],
      vulns: [],
      dots: [],
      damage: 0,
      plan: [],
    },
  ];

  for (let r = 1; r <= cfg.rounds; r++) {
    const nextMap = new Map<string, State>();
    for (const prev of beam) {
      const teamChoices: Array<{ teamIdx: number; switched: boolean }> = [{ teamIdx: prev.teamIdx, switched: false }];
      if (r > 1 && prev.teamIdx + 1 < teams.length) {
        teamChoices.push({ teamIdx: prev.teamIdx + 1, switched: true });
      }

      for (const choice of teamChoices) {
        const team = teams[choice.teamIdx]!;
        const unitCount = team.units.length;
        const spStart = r === 1 ? Math.min(cfg.spCap, cfg.spStart) : Math.min(cfg.spCap, prev.sp + cfg.spTurn);

        let cds0: number[];
        let domains0: DomainInst[];
        let vulns0: VulnInst[];
        let ally0: BuffInst[][];
        if (choice.switched) {
          cds0 = zeroCds(team);
          ally0 = team.units.map(() => []);
          domains0 = prev.domains.map((d) => ({ ...d, remaining: d.remaining - 1 })).filter((d) => d.remaining > 0);
          vulns0 = prev.vulns.map((v) => ({ ...v, remaining: v.remaining - 1 })).filter((v) => v.remaining > 0);
        } else {
          cds0 = prev.cds.map((c) => (c > 0 ? c - 1 : 0));
          ally0 = prev.ally.map((list) =>
            list.map((b) => ({ ...b, remaining: b.remaining - 1 })).filter((b) => b.remaining > 0),
          );
          domains0 = r === 1 ? [] : prev.domains.map((d) => ({ ...d, remaining: d.remaining - 1 })).filter((d) => d.remaining > 0);
          vulns0 = r === 1 ? [] : prev.vulns.map((v) => ({ ...v, remaining: v.remaining - 1 })).filter((v) => v.remaining > 0);
        }
        // dots 已在上一回合末递减，这里不重复递减；换队保留

        const steps: V1Step[] = [];
        const offs = layouts[choice.teamIdx]!;

        const dfs = (
          slot: number,
          sp: number,
          cds: number[],
          ally: BuffInst[][],
          domains: DomainInst[],
          vulns: VulnInst[],
          dots: DotInst[],
          pendingNext: BuffInst[],
          roundDamage: number,
          chain: number,
        ) => {
          if (slot === unitCount) {
            // ---- 回合末：DOT 结算（按施放者当前面板+buff 重算） ----
            let tick = 0;
            for (const d of dots) {
              const owner = teams[d.teamIdx]?.units[d.slot];
              if (!owner) continue;
              const ownerBuffs = d.teamIdx === choice.teamIdx ? (ally[d.slot] ?? []) : [];
              tick += dotTickDamage(owner, d.coef, d.weight, ownerBuffs, domains, vulns, enemyElement);
            }
            const dotsNext = dots.map((d) => ({ ...d, remaining: d.remaining - 1 })).filter((d) => d.remaining > 0);
            const plan: V1PlanRound[] = [
              ...prev.plan,
              { teamIdx: choice.teamIdx, switched: choice.switched, steps: steps.slice() },
            ];
            const st: State = {
              teamIdx: choice.teamIdx,
              sp,
              cds: cds.slice(),
              ally: ally.map((l) => l.slice()),
              domains: domains.slice(),
              vulns: vulns.slice(),
              dots: dotsNext,
              damage: prev.damage + roundDamage + tick,
              plan,
            };
            const key = stateKey(st);
            const old = nextMap.get(key);
            if (!old || st.damage > old.damage) nextMap.set(key, st);
            return;
          }

          const unit = team.units[slot]!;
          const baseOff = offs[slot]!;
          let allyHere = ally;
          if (pendingNext.length > 0) {
            allyHere = ally.map((l, i) => {
              if (i !== slot) return l;
              let nl = l;
              for (const b of pendingNext) nl = applyBuff(nl, b.stat, b.value, b.remaining);
              return nl;
            });
          }
          const curBuffs = allyHere[slot]!;
          const snapshot = () => ({
            ally: allyHere.map((l) => l.slice()),
            domains: domains.slice(),
            vulns: vulns.slice(),
            dots: dots.slice(),
          });

          for (const opt of teamOptions[choice.teamIdx]![slot]!) {
            if (opt.skill === null) {
              const dmg = directDamage(unit, 1, 1, curBuffs, domains, vulns, enemyElement, chain, chainRate, 1);
              const gain = Math.min(basicGain, cfg.spCap - sp);
              const snap = snapshot();
              steps.push({ slot, costumeId: null });
              dfs(slot + 1, sp + gain, cds, snap.ally, snap.domains, snap.vulns, snap.dots, [], roundDamage + dmg, chain + 1);
              steps.pop();
              continue;
            }
            const sk = opt.skill;
            const flat = baseOff + unit.skills.indexOf(sk);
            if ((cds[flat] ?? 0) > 0) continue;
            const useBurst = opt.burst === true && !!sk.burst;
            const burstCost = useBurst ? sk.burst!.spCost : 0;
            const mult = useBurst ? sk.burst!.multiplier : 1;
            if (sk.sp + burstCost > sp) continue;

            const hits = sk.coefPerHit > 0 ? sk.hits : 0;
            // 血气放大直伤：按当前血气层数 + 本技能自身叠加层数（自身血气先于攻击生效）
            let bloodFactor = 1;
            if (sk.bloodScale) {
              const ownInc = sk.effects.buffs
                .filter((b) => b.stat === 'dotAmp' && b.scope === 'self' && !b.absorb)
                .reduce((a, b) => a + (b.overlapCount ?? 0), 0);
              bloodFactor = Math.max(1, dotAmpStacks(curBuffs) + ownInc);
            }
            const pWeight = partWeight(sk);
            const dmg =
              hits > 0
                ? directDamage(unit, sk.coefPerHit, hits, curBuffs, domains, vulns, enemyElement, chain, chainRate, mult) * bloodFactor * pWeight
                : 0;
            const chainAfter = chain + hits;
            const newSp = Math.min(cfg.spCap, sp - sk.sp - burstCost + sk.effects.spGain);
            const newCds = cds.slice();
            if (sk.cooldown > 0) newCds[flat] = sk.cooldown;

            let newAlly = allyHere;
            let newDomains = domains;
            let newVulns = vulns;
            let nextPending: BuffInst[] = [];

            if (sk.effects.domain && sk.effects.domain.stat !== 'defense') {
              const dstat = sk.effects.domain.stat as StatKey;
              newDomains = domains.filter((d) => !(d.stat === dstat && Math.abs(d.value - sk.effects.domain!.value) < 1e-9));
              newDomains.push({ stat: dstat, value: sk.effects.domain.value, remaining: sk.effects.domain.turns });
            }
            if (sk.effects.vuln) newVulns = applyVulnList(vulns, sk.effects.vuln);
            if (sk.effects.buffs.length > 0) {
              newAlly = allyHere.map((l) => l.slice());
              for (const b of sk.effects.buffs) {
                if (b.scope === 'next') {
                  nextPending.push({ stat: b.stat, value: b.value, remaining: b.turns, stacks: b.overlapCount, overlapMax: b.overlapMax });
                } else if (b.scope === 'allies') {
                  newAlly = newAlly.map((l) =>
                    applyBuff(l, b.stat, b.value, b.turns, b.absorb ? Math.max(1, dots.length * parts) : b.overlapCount, b.overlapMax),
                  );
                } else {
                  // 吸收：本次技能自身的出血也会被计入（先施加出血再吸收）
                  const inc: number = b.absorb ? (dots.length + sk.dots.length) * parts : (b.overlapCount ?? 0);
                  if (b.absorb && inc <= 0) continue; // 没有可吸收的持续伤害 → 不叠层
                  newAlly[slot] = applyBuff(newAlly[slot]!, b.stat, b.value, b.turns, inc > 0 ? inc : undefined, b.overlapMax);
                }
              }
            }

            let newDots = dots;
            if (sk.dots.length > 0) {
              newDots = dots.filter((d) => !(d.teamIdx === choice.teamIdx && d.slot === slot && d.costumeId === sk.costumeId));
              sk.dots.forEach((d, di) => {
                newDots.push({
                  teamIdx: choice.teamIdx,
                  slot,
                  costumeId: sk.costumeId,
                  dotIndex: di,
                  coef: d.coef * mult,
                  weight: pWeight,
                  remaining: d.turns,
                });
              });
            }

            steps.push({ slot, costumeId: sk.costumeId, burst: useBurst || undefined });
            dfs(
              slot + 1,
              newSp,
              newCds,
              newAlly,
              newDomains,
              newVulns,
              newDots,
              nextPending,
              roundDamage + dmg,
              chainAfter,
            );
            steps.pop();
          }
        };

        dfs(
          0,
          spStart,
          cds0,
          ally0.map((l) => l.slice()),
          domains0.slice(),
          vulns0.slice(),
          prev.dots,
          [],
          0,
          0,
        );
      }
    }

    const next = [...nextMap.values()];
    next.sort((a, b) => b.damage - a.damage || b.teamIdx - a.teamIdx || b.sp - a.sp);
    beam = next.slice(0, beamWidth);
  }

  let best = beam[0]!;
  for (const s of beam) if (s.damage > best.damage) best = s;

  const replayed = replayV1(teams, best.plan, { ...cfg, chainRate });
  if (Math.abs(replayed.totalDamage - best.damage) > 1e-4 * Math.max(1, best.damage)) {
    throw new Error(`v1 求解与回放不一致：${best.damage} vs ${replayed.totalDamage}`);
  }
  return {
    teams,
    mainDamageType: built.mainDamageType,
    mainDpsName: built.mainDpsName,
    ...replayed,
    totalRounds: cfg.rounds,
  };
}

interface ReplayOut {
  rounds: V1RoundLog[];
  totalDamage: number;
  teamDamage: number[];
  teamRounds: number[][];
}

/** 按给定 plan 确定性复算（与求解器同一套规则），输出逐回合日志 */
export function replayV1(teams: TeamPlanV1[], plan: V1PlanRound[], cfg: V1Config): ReplayOut {
  const layouts = teams.map((t) => offsetsOf(t));
  const rounds: V1RoundLog[] = [];
  const teamDamage = teams.map(() => 0);
  const teamRounds: number[][] = teams.map(() => []);
  const basicGain = cfg.basicSpGain ?? 1;
  const chainRate = cfg.chainRate ?? 0.1;
  const enemyElement = cfg.enemyElement;
  const parts = Math.max(1, cfg.bossPartCount ?? 1);
  const partCache = new Map<SkillV1, number>();
  const partWeight = (sk: SkillV1): number => {
    let w = partCache.get(sk);
    if (w === undefined) {
      w = skillPartWeight(cfg.bossParts, sk.rangeKind, sk.rangeCount);
      partCache.set(sk, w);
    }
    return w;
  };
  let sp = Math.min(cfg.spCap, cfg.spStart);
  let cds = zeroCds(teams[0]!);
  let ally: BuffInst[][] = teams[0]!.units.map(() => []);
  let domains: DomainInst[] = [];
  let vulns: VulnInst[] = [];
  let dots: DotInst[] = [];
  let prevTeam = 0;
  let total = 0;

  for (let r = 1; r <= cfg.rounds; r++) {
    const pr = plan[r - 1];
    if (!pr) break;
    const team = teams[pr.teamIdx]!;
    if (r > 1) {
      sp = Math.min(cfg.spCap, sp + cfg.spTurn);
      domains = domains.map((d) => ({ ...d, remaining: d.remaining - 1 })).filter((d) => d.remaining > 0);
      vulns = vulns.map((v) => ({ ...v, remaining: v.remaining - 1 })).filter((v) => v.remaining > 0);
      if (pr.teamIdx !== prevTeam) {
        cds = zeroCds(team);
        ally = team.units.map(() => []);
      } else {
        cds = cds.map((c) => (c > 0 ? c - 1 : 0));
        ally = ally.map((l) => l.map((b) => ({ ...b, remaining: b.remaining - 1 })).filter((b) => b.remaining > 0));
      }
    }
    prevTeam = pr.teamIdx;
    teamRounds[pr.teamIdx]!.push(r);
    const spStart = sp;
    const offs = layouts[pr.teamIdx]!;
    const actions: V1ActionLog[] = [];
    let pending: BuffInst[] = [];
    let roundDamage = 0;
    let chain = 0;

    for (const step of pr.steps) {
      const unit = team.units[step.slot];
      if (!unit) continue;
      if (pending.length > 0) {
        for (const b of pending) ally[step.slot] = applyBuff(ally[step.slot]!, b.stat, b.value, b.remaining);
        pending = [];
      }
      if (step.costumeId === null) {
        const dmg = directDamage(unit, 1, 1, ally[step.slot]!, domains, vulns, enemyElement, chain, chainRate, 1);
        chain += 1;
        const gain = Math.min(basicGain, cfg.spCap - sp);
        sp += gain;
        roundDamage += dmg;
        total += dmg;
        teamDamage[pr.teamIdx]! += dmg;
        actions.push({
          slot: step.slot,
          unitName: unit.name,
          kind: 'basic',
          costumeId: null,
          label: '普攻',
          spCost: 0,
          spDelta: gain,
          damage: dmg,
          effectSummary: '',
        });
        continue;
      }
      const idx = unit.skills.findIndex((s) => s.costumeId === step.costumeId);
      if (idx < 0) continue;
      const sk = unit.skills[idx]!;
      const useBurst = step.burst === true && !!sk.burst;
      const burstCost = useBurst ? sk.burst!.spCost : 0;
      const mult = useBurst ? sk.burst!.multiplier : 1;
      const hits = sk.coefPerHit > 0 ? sk.hits : 0;
      let bloodFactor = 1;
      if (sk.bloodScale) {
        const ownInc = sk.effects.buffs
          .filter((b) => b.stat === 'dotAmp' && b.scope === 'self' && !b.absorb)
          .reduce((a, b) => a + (b.overlapCount ?? 0), 0);
        bloodFactor = Math.max(1, dotAmpStacks(ally[step.slot] ?? []) + ownInc);
      }
      const pWeight = partWeight(sk);
      const dmg = hits > 0 ? directDamage(unit, sk.coefPerHit, hits, ally[step.slot]!, domains, vulns, enemyElement, chain, chainRate, mult) * bloodFactor * pWeight : 0;
      chain += hits;

      // 吸收：按施放前敌人身上的持续伤害效果数（× 部位数）叠层
      const absorbCount = (dots.length + sk.dots.length) * parts; // 含本次技能自身施加的出血
      if (sk.dots.length > 0) {
        dots = dots.filter((d) => !(d.teamIdx === pr.teamIdx && d.slot === step.slot && d.costumeId === sk.costumeId));
        sk.dots.forEach((d, di) => {
          dots.push({
            teamIdx: pr.teamIdx,
            slot: step.slot,
            costumeId: sk.costumeId,
            dotIndex: di,
            coef: d.coef * mult,
            weight: pWeight,
            remaining: d.turns,
          });
        });
      }
      sp = Math.min(cfg.spCap, sp - sk.sp - burstCost + sk.effects.spGain);
      const flat = offs[step.slot]! + idx;
      if (sk.cooldown > 0) cds[flat] = sk.cooldown;
      const effParts: string[] = [];
      if (sk.effects.spGain > 0) effParts.push(`SP+${sk.effects.spGain}`);
      if (sk.effects.domain && sk.effects.domain.stat !== 'defense') {
        const d = sk.effects.domain;
        domains = domains.filter((x) => !(x.stat === d.stat && Math.abs(x.value - d.value) < 1e-9));
        domains.push({ stat: d.stat as StatKey, value: d.value, remaining: d.turns });
        effParts.push(`${statLabel(d.stat as StatKey)}+${Math.round(d.value * 100)}%(${d.turns}回合领域)`);
      }
      if (sk.effects.vuln) {
        const v = sk.effects.vuln;
        vulns = applyVulnList(vulns, v);
        effParts.push(`易伤+${Math.round(v.value * 100)}%(${v.turns}回合)`);
      }
      if (sk.dots.length > 0) {
        for (const d of sk.dots) effParts.push(`持续伤害${Math.round(d.coef * mult * 100)}%/回合(${d.turns}回合)`);
      }
      if (useBurst) effParts.push(`爆发×${sk.burst!.multiplier}`);
      for (const b of sk.effects.buffs) {
        const label = statLabel(b.stat);
        if (b.stat === 'dotAmp') {
          const inc: number = b.absorb ? absorbCount : (b.overlapCount ?? 0);
          if (b.absorb && inc <= 0) continue;
          if (inc > 0) effParts.push(`${label}+${Math.round(b.value * 100)}%×${inc}层`);
          else effParts.push(`${label}+${Math.round(b.value * 100)}%(${b.turns}回合)`);
        } else {
          effParts.push(`${label}+${Math.round(b.value * 100)}%(${b.turns}回合)`);
        }
        if (b.scope === 'next') {
          pending.push({ stat: b.stat, value: b.value, remaining: b.turns, stacks: b.overlapCount, overlapMax: b.overlapMax });
        } else if (b.scope === 'allies') {
          ally = ally.map((l) => applyBuff(l, b.stat, b.value, b.turns, b.absorb ? absorbCount : b.overlapCount, b.overlapMax));
        } else {
          const inc: number = b.absorb ? absorbCount : (b.overlapCount ?? 0);
          ally[step.slot] = applyBuff(ally[step.slot]!, b.stat, b.value, b.turns, inc > 0 ? inc : undefined, b.overlapMax);
        }
      }
      roundDamage += dmg;
      total += dmg;
      teamDamage[pr.teamIdx]! += dmg;
      actions.push({
        slot: step.slot,
        unitName: unit.name,
        kind: 'skill',
        costumeId: sk.costumeId,
        label: `${sk.costumeName} +${sk.level}`,
        spCost: sk.sp + burstCost,
        spDelta: sk.effects.spGain - sk.sp - burstCost,
        burst: useBurst || undefined,
        damage: dmg,
        effectSummary: effParts.join('、'),
      });
    }

    // 回合末 DOT 结算（按施放者当前面板+buff；换队则无 buff）并递减
    let dotDamage = 0;
    for (const d of dots) {
      const ownerTeam = teams[d.teamIdx];
      const owner = ownerTeam?.units[d.slot];
      if (!owner) continue;
      const ownerBuffs = d.teamIdx === pr.teamIdx ? (ally[d.slot] ?? []) : [];
      const dmg = dotTickDamage(owner, d.coef, d.weight, ownerBuffs, domains, vulns, enemyElement);
      dotDamage += dmg;
      teamDamage[d.teamIdx] = (teamDamage[d.teamIdx] ?? 0) + dmg;
    }
    if (dotDamage > 0) {
      roundDamage += dotDamage;
      total += dotDamage;
    }
    dots = dots.map((d) => ({ ...d, remaining: d.remaining - 1 })).filter((d) => d.remaining > 0);

    rounds.push({
      round: r,
      teamIdx: pr.teamIdx,
      teamRole: team.role,
      spStart,
      spEnd: sp,
      actions,
      dotDamage,
      roundDamage,
      totalDamage: total,
    });
  }
  return { rounds, totalDamage: total, teamDamage, teamRounds };
}

function statLabel(stat: StatKey): string {
  switch (stat) {
    case 'atkPhys':
      return '物攻';
    case 'atkMag':
      return '魔法力';
    case 'crit':
      return '暴击率';
    case 'critDmg':
      return '暴击伤害';
    case 'elem':
      return '属性伤害';
    case 'amp':
      return '伤害增幅';
    case 'dotAmp':
      return '持续伤害增幅';
  }
}

/** 候选主 C 实测结果 */
export interface MainCandidateResult {
  boxIndex: number;
  name: string;
  cycleDamage: number;
  teamTotal: number;
}

export interface AutoSolveResult extends V1SolveResult {
  candidates: MainCandidateResult[];
  selectedMainBoxIndex: number;
}

/**
 * v1.3+：主 C 取循环估算前 N 名候选，逐个按定位建队并模拟实测，取队伍总伤害最高。
 */
export function solveFiendAutoMain(
  characters: BoxCharacter[],
  dataset: HuntDataset,
  cfg: SolveV1Options,
  topN = 4,
): AutoSolveResult {
  const units = buildUnitsV1(characters, dataset);
  const cycleOpts = {
    rounds: cfg.rounds,
    spStart: cfg.spStart,
    spTurn: cfg.spTurn,
    spCap: cfg.spCap,
    basicSpGain: cfg.basicSpGain ?? 1,
    enemyElement: cfg.enemyElement,
  };
  const cands = rankMainCandidates(units, cycleOpts, topN);
  const quickBeam = Math.max(4, Math.min(8, cfg.beamWidth ?? 16));
  const rows: MainCandidateResult[] = [];
  for (const c of cands) {
    try {
      const r = solveFiendV1(characters, dataset, { ...cfg, beamWidth: quickBeam, mainDpsBoxIndex: c.boxIndex });
      rows.push({ boxIndex: c.boxIndex, name: c.name, cycleDamage: c.cycleDamage, teamTotal: r.totalDamage });
    } catch {
      // 忽略无法建队的候选
    }
  }
  if (rows.length === 0) throw new Error('没有可用的主 C 候选');
  rows.sort((a, b) => b.teamTotal - a.teamTotal || a.name.localeCompare(b.name));
  const best = rows[0]!;
  const final = solveFiendV1(characters, dataset, { ...cfg, mainDpsBoxIndex: best.boxIndex });
  return { ...final, candidates: rows, selectedMainBoxIndex: best.boxIndex };
}
