import type { UnitDef } from './units';

export interface BattleConfig {
  /** 开局 SP */
  spStart: number;
  /** 每回合开始增加的 SP（首回合不加） */
  spTurn: number;
  /** SP 上限（v0 假设，见 docs/02） */
  spCap: number;
  /** 总回合数 */
  rounds: number;
  /** 普攻恢复的 SP（游戏规则默认 1；0 可关闭） */
  basicSpGain?: number;
}

export interface PlanStep {
  /** 单位在 units 数组中的下标（0-based，按传入顺序） */
  unit: number;
  /** null = 普攻；否则为要使用的服装 id */
  costumeId: number | null;
}

/** 排轴：plan[roundIndex] = 该回合按出手顺序排列的动作列表 */
export type Plan = PlanStep[][];

export interface ActionLog {
  unit: number;
  unitName: string;
  kind: 'basic' | 'skill' | 'invalid';
  costumeId: number | null;
  label: string;
  spCost: number;
  /** SP 变化：技能为负（消耗），普攻为正（回复）；非法动作 0 */
  spDelta: number;
  /** 爆发等级（v0 未建模，恒为 0） */
  burst: number;
  damage: number;
}

export interface RoundLog {
  round: number;
  spStart: number;
  spEnd: number;
  actions: ActionLog[];
  roundDamage: number;
  totalDamage: number;
}

export interface BattleResult {
  totalDamage: number;
  rounds: RoundLog[];
  unitDamage: number[];
  errors: string[];
}

export function skillKey(unitIndex: number, costumeId: number): string {
  return `${unitIndex}:${costumeId}`;
}

export function findSkill(unit: UnitDef, costumeId: number) {
  return unit.skills.find((s) => s.costumeId === costumeId);
}

/**
 * 确定性事件模拟（v0）：
 * - 每回合开始：第 1 回合 SP = spStart；之后 SP = min(cap, SP + spTurn)，同时全部冷却 -1；
 * - 按 plan 的顺序执行动作：普攻免费无冷却；技能校验 SP 与冷却，扣 SP、进入冷却；
 * - 非法动作记入 errors 并跳过（不产生伤害/消耗）。
 */
export function simulateBattle(units: UnitDef[], plan: Plan, cfg: BattleConfig): BattleResult {
  const errors: string[] = [];
  const basicSpGain = cfg.basicSpGain ?? 0;
  const cooldowns = new Map<string, number>();
  const unitDamage = units.map(() => 0);
  const roundLogs: RoundLog[] = [];
  let sp = 0;
  let totalDamage = 0;

  for (let r = 1; r <= cfg.rounds; r++) {
    const spStart = r === 1 ? Math.max(0, Math.min(cfg.spCap, cfg.spStart)) : Math.max(0, Math.min(cfg.spCap, sp + cfg.spTurn));
    if (r > 1) {
      for (const [k, v] of cooldowns) {
        if (v > 0) cooldowns.set(k, v - 1);
      }
    }
    sp = spStart;
    const steps = plan[r - 1] ?? [];
    const acted = new Set<number>();
    const actions: ActionLog[] = [];
    let roundDamage = 0;

    for (const step of steps) {
      const unit = units[step.unit];
      if (!unit) {
        errors.push(`R${r}: 单位下标 ${step.unit} 不存在`);
        continue;
      }
      if (acted.has(step.unit)) {
        errors.push(`R${r}: ${unit.name} 同一回合行动了两次`);
        actions.push({
          unit: step.unit,
          unitName: unit.name,
          kind: 'invalid',
          costumeId: step.costumeId,
          label: '重复行动（已忽略）',
          spCost: 0,
          spDelta: 0,
          burst: 0,
          damage: 0,
        });
        continue;
      }
      acted.add(step.unit);

      if (step.costumeId === null) {
        const dmg = unit.basic.damage;
        roundDamage += dmg;
        totalDamage += dmg;
        unitDamage[step.unit] = (unitDamage[step.unit] ?? 0) + dmg;
        const gain = Math.min(basicSpGain, cfg.spCap - sp);
        sp += gain;
        actions.push({
          unit: step.unit,
          unitName: unit.name,
          kind: 'basic',
          costumeId: null,
          label: '普攻',
          spCost: 0,
          spDelta: gain,
          burst: 0,
          damage: dmg,
        });
        continue;
      }

      const skill = findSkill(unit, step.costumeId);
      if (!skill) {
        errors.push(`R${r}: ${unit.name} 没有服装 ${step.costumeId}`);
        actions.push({
          unit: step.unit,
          unitName: unit.name,
          kind: 'invalid',
          costumeId: step.costumeId,
          label: `未知服装 ${step.costumeId}`,
          spCost: 0,
          spDelta: 0,
          burst: 0,
          damage: 0,
        });
        continue;
      }
      const cd = cooldowns.get(skillKey(step.unit, step.costumeId)) ?? 0;
      if (cd > 0) {
        errors.push(`R${r}: ${unit.name} 的「${skill.costumeName}」仍在冷却（剩余 ${cd}）`);
        actions.push({
          unit: step.unit,
          unitName: unit.name,
          kind: 'invalid',
          costumeId: step.costumeId,
          label: `${skill.costumeName} 冷却中`,
          spCost: 0,
          spDelta: 0,
          burst: 0,
          damage: 0,
        });
        continue;
      }
      if (skill.sp > sp) {
        errors.push(`R${r}: ${unit.name} 的「${skill.costumeName}」SP 不足（需要 ${skill.sp}，剩余 ${sp}）`);
        actions.push({
          unit: step.unit,
          unitName: unit.name,
          kind: 'invalid',
          costumeId: step.costumeId,
          label: `${skill.costumeName} SP 不足`,
          spCost: 0,
          spDelta: 0,
          burst: 0,
          damage: 0,
        });
        continue;
      }

      sp -= skill.sp;
      if (skill.cooldown > 0) cooldowns.set(skillKey(step.unit, step.costumeId), skill.cooldown);
      const dmg = skill.damage;
      roundDamage += dmg;
      totalDamage += dmg;
      unitDamage[step.unit] = (unitDamage[step.unit] ?? 0) + dmg;
      actions.push({
        unit: step.unit,
        unitName: unit.name,
        kind: 'skill',
        costumeId: step.costumeId,
        label: `${skill.costumeName} +${skill.level}`,
        spCost: skill.sp,
        spDelta: -skill.sp,
        burst: 0,
        damage: dmg,
      });
    }

    roundLogs.push({ round: r, spStart, spEnd: sp, actions, roundDamage, totalDamage });
  }

  return { totalDamage, rounds: roundLogs, unitDamage, errors };
}

/** 校验一个 Plan 是否能被引擎合法执行（只返回错误列表，不关心伤害） */
export function validatePlan(units: UnitDef[], plan: Plan, cfg: BattleConfig): string[] {
  return simulateBattle(units, plan, cfg).errors;
}

export function basicOnlyPlan(units: UnitDef[], rounds: number): Plan {
  const plan: Plan = [];
  for (let r = 0; r < rounds; r++) {
    plan.push(units.map((u) => ({ unit: u.index, costumeId: null })));
  }
  return plan;
}

/** 贪心基线：每回合按单位顺序，选当前 SP 够用且不在冷却中的最高伤害技能，否则普攻 */
export function greedyPlan(units: UnitDef[], cfg: BattleConfig): Plan {
  const plan: Plan = [];
  const cooldowns = new Map<string, number>();
  const basicSpGain = cfg.basicSpGain ?? 0;
  let sp = 0;

  for (let r = 1; r <= cfg.rounds; r++) {
    if (r === 1) {
      sp = Math.max(0, Math.min(cfg.spCap, cfg.spStart));
    } else {
      for (const [k, v] of cooldowns) {
        if (v > 0) cooldowns.set(k, v - 1);
      }
      sp = Math.min(cfg.spCap, sp + cfg.spTurn);
    }
    const roundPlan: PlanStep[] = [];
    for (const u of units) {
      const options = u.skills
        .filter((s) => s.isDamage && (cooldowns.get(skillKey(u.index, s.costumeId)) ?? 0) <= 0 && s.sp <= sp)
        .sort((a, b) => b.damage - a.damage || a.sp - b.sp || a.costumeId - b.costumeId);
      const best = options[0];
      if (best) {
        sp -= best.sp;
        if (best.cooldown > 0) cooldowns.set(skillKey(u.index, best.costumeId), best.cooldown);
        roundPlan.push({ unit: u.index, costumeId: best.costumeId });
      } else {
        sp = Math.min(cfg.spCap, sp + basicSpGain);
        roundPlan.push({ unit: u.index, costumeId: null });
      }
    }
    plan.push(roundPlan);
  }
  return plan;
}
