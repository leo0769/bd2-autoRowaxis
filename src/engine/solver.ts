import {
  basicOnlyPlan,
  greedyPlan,
  simulateBattle,
  type BattleConfig,
  type BattleResult,
  type Plan,
  type PlanStep,
} from './battle';
import type { UnitDef } from './units';

export interface SolverOptions extends BattleConfig {
  /** 队伍人数（魔兽追踪者最多 5） */
  teamSize?: number;
  /** Beam 宽度 */
  beamWidth?: number;
  /** 每个单位每回合最多考虑的伤害技能数（不含普攻） */
  maxOptionsPerUnit?: number;
}

export interface SolvedAxis {
  team: UnitDef[];
  plan: Plan;
  result: BattleResult;
  baselines: { basicOnly: number; greedy: number };
  /** 搜索过程中被评估过的状态数（诊断用） */
  nodesEvaluated: number;
}

/** 单角色评分：拥有的最高单次技能伤害（v0 选队启发式） */
export function scoreUnit(unit: UnitDef): number {
  let best = 0;
  for (const s of unit.skills) {
    if (s.isDamage && s.damage > best) best = s.damage;
  }
  return best;
}

export function selectTeam(allUnits: UnitDef[], teamSize = 5): UnitDef[] {
  const ranked = allUnits
    .filter((u) => scoreUnit(u) > 0)
    .map((u, i) => ({ u, i, score: scoreUnit(u) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, teamSize);
  return ranked.map((r, i) => ({ ...r.u, index: i, boxIndex: r.u.boxIndex }));
}

interface BeamState {
  sp: number;
  /** 扁平冷却表：单位 i 的技能 j 位于 offsets[i] + j */
  cds: number[];
  damage: number;
  plan: Plan;
}

interface FlatLayout {
  offsets: number[];
  total: number;
}

function buildLayout(team: UnitDef[]): FlatLayout {
  const offsets: number[] = [];
  let total = 0;
  for (const u of team) {
    offsets.push(total);
    total += u.skills.length;
  }
  return { offsets, total };
}

export function solveHunt(allUnits: UnitDef[], opts: SolverOptions): SolvedAxis {
  const teamSize = Math.min(opts.teamSize ?? 5, allUnits.length);
  const beamWidth = Math.max(1, opts.beamWidth ?? 40);
  const maxOpts = Math.max(1, opts.maxOptionsPerUnit ?? 2);
  const cfg: BattleConfig = {
    spStart: opts.spStart,
    spTurn: opts.spTurn,
    spCap: opts.spCap,
    rounds: opts.rounds,
    basicSpGain: opts.basicSpGain ?? 0,
  };
  const basicGain = cfg.basicSpGain ?? 0;

  const team = selectTeam(allUnits, teamSize);
  if (team.length === 0) {
    throw new Error('没有可用的伤害角色（box 中没有带伤害技能的服装）');
  }

  // 基准线
  const basicOnly = simulateBattle(team, basicOnlyPlan(team, cfg.rounds), cfg).totalDamage;
  const greedyBest = greedyPlan(team, cfg);
  const greedyRes = simulateBattle(team, greedyBest, cfg);

  const layout = buildLayout(team);
  const candidates: number[][] = team.map((u) => {
    const idx = u.skills
      .map((s, j) => ({ s, j }))
      .filter(({ s }) => s.isDamage && s.damage > 0)
      .sort((a, b) => b.s.damage - a.s.damage || a.s.costumeId - b.s.costumeId)
      .slice(0, maxOpts)
      .map(({ j }) => j);
    return idx;
  });

  let beam: BeamState[] = [
    {
      sp: Math.max(0, Math.min(cfg.spCap, cfg.spStart)),
      cds: new Array<number>(layout.total).fill(0),
      damage: 0,
      plan: [],
    },
  ];
  let nodesEvaluated = 0;

  for (let r = 1; r <= cfg.rounds; r++) {
    const nextMap = new Map<string, BeamState>();

    for (const state of beam) {
      // 回合开始：SP 增长与冷却递减（第 1 回合不处理）
      let sp0: number;
      let cds0: number[];
      if (r === 1) {
        sp0 = Math.max(0, Math.min(cfg.spCap, cfg.spStart));
        cds0 = state.cds;
      } else {
        sp0 = Math.min(cfg.spCap, state.sp + cfg.spTurn);
        cds0 = state.cds.map((v) => (v > 0 ? v - 1 : 0));
      }

      const steps: PlanStep[] = [];
      const dfs = (unitIdx: number, sp: number, cds: number[], roundDamage: number) => {
        if (unitIdx === team.length) {
          nodesEvaluated += 1;
          const plan: Plan = [...state.plan, steps.slice()];
          const damage = state.damage + roundDamage;
          const key = `${sp}|${cds.join(',')}`;
          const prev = nextMap.get(key);
          if (prev === undefined || damage > prev.damage) {
            nextMap.set(key, { sp, cds: cds.slice(), damage, plan });
          }
          return;
        }
        const u = team[unitIdx]!;
        const baseOff = layout.offsets[unitIdx]!;

        // 选项 1：普攻（回复 SP）
        steps.push({ unit: unitIdx, costumeId: null });
        dfs(unitIdx + 1, Math.min(cfg.spCap, sp + basicGain), cds, roundDamage + u.basic.damage);
        steps.pop();

        // 选项 2..：候选伤害技能（冷却已好且 SP 足够）
        for (const skillIdx of candidates[unitIdx]!) {
          const skill = u.skills[skillIdx]!;
          const flat = baseOff + skillIdx;
          if ((cds[flat] ?? 0) > 0) continue;
          if (skill.sp > sp) continue;
          const nextCds = cds.slice();
          if (skill.cooldown > 0) nextCds[flat] = skill.cooldown;
          steps.push({ unit: unitIdx, costumeId: skill.costumeId });
          dfs(unitIdx + 1, sp - skill.sp, nextCds, roundDamage + skill.damage);
          steps.pop();
        }
      };

      dfs(0, sp0, cds0, 0);
    }

    // 按累计伤害降序，稳定截断到 beamWidth
    const next = [...nextMap.values()];
    next.sort((a, b) => b.damage - a.damage || b.sp - a.sp);
    beam = next.slice(0, beamWidth);
  }

  // 取最终最优状态，并交给模拟器复算（保证日志/约束一致）
  let best = beam[0]!;
  for (const s of beam) {
    if (s.damage > best.damage) best = s;
  }
  const result = simulateBattle(team, best.plan, cfg);
  if (result.errors.length > 0) {
    throw new Error(`求解器产出非法轴：${result.errors[0]}`);
  }

  return {
    team,
    plan: best.plan,
    result,
    baselines: { basicOnly, greedy: greedyRes.totalDamage },
    nodesEvaluated,
  };
}


export interface MultiTeamOptions extends SolverOptions {
  /** 最多使用的队伍数（魔兽追踪者最多 3 队） */
  teamCount?: number;
}

export interface MultiTeamResult {
  teams: SolvedAxis[];
  /** 各队累计伤害（按出场顺序） */
  cumulativeDamage: number[];
  totalDamage: number;
}

/**
 * 多队自动排轴（v0 近似）：
 * - 队伍按 1→2→3 顺序出场，队员互不重复（每队最多 teamSize 人）；
 * - 每队独立从 hunt.spStart 起步、独立结算 SP/冷却，各自最多跑 cfg.rounds 回合；
 * - 未建模「换队后上一队不可再用」「场上残留增益/领域」「阵亡」等实战机制，仅用于结构展示与粗估。
 */
export function solveMultiTeam(allUnits: UnitDef[], opts: MultiTeamOptions): MultiTeamResult {
  const teamCount = Math.max(1, Math.min(3, opts.teamCount ?? 1));
  const teamSize = opts.teamSize ?? 5;
  const used = new Set<number>();
  const teams: SolvedAxis[] = [];
  const cumulativeDamage: number[] = [];
  let cumulative = 0;

  for (let t = 0; t < teamCount; t++) {
    const pool = allUnits.filter((u) => !used.has(u.boxIndex));
    const picked = selectTeam(pool, teamSize);
    if (picked.length === 0) break;
    for (const u of picked) used.add(u.boxIndex);
    const solved = solveHunt(picked, opts);
    teams.push(solved);
    cumulative += solved.result.totalDamage;
    cumulativeDamage.push(cumulative);
  }

  return { teams, cumulativeDamage, totalDamage: cumulative };
}
