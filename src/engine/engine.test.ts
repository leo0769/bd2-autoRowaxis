import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sampleRole from '../../samples/gamekee-roster.sample.json';
import { parseGameKeeRoster } from '../box/gamekee';
import type { DatasetIndex, HuntDataset } from '../data/types';
import { basicOnlyPlan, greedyPlan, simulateBattle, type BattleConfig, type Plan } from './battle';
import { buildAllUnits, buildUnitDef } from './units';
import type { UnitDef } from './units';
import { solveHunt } from './solver';

function loadDataset(): HuntDataset {
  const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
  return JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
}

function makeUnit(index: number, name: string, basic: number, skills: Array<{ id: number; sp: number; cd: number; dmg: number }>): UnitDef {
  return {
    index,
    boxIndex: index,
    name,
    element: '火',
    roleId: 1000 + index,
    attackType: 'physical',
    panel: { attack: 100, critChance: 0, critDamage: 0, elementDamage: 0 },
    damagePerHit: 100,
    basic: { hits: 1, coefPerHit: 1, damage: basic },
    skills: skills.map((s) => ({
      costumeId: s.id,
      costumeName: `技能${s.id}`,
      level: 0,
      sp: s.sp,
      cooldown: s.cd,
      hits: 1,
      coefPerHit: 1,
      damage: s.dmg,
      isDamage: true,
      resolved: true,
    })),
  };
}

describe('battle simulator', () => {
  it('SP 扣除 / 冷却约束 / 非法动作记入 errors', () => {
    const u = makeUnit(0, '甲', 50, [{ id: 1, sp: 5, cd: 2, dmg: 100 }]);
    const cfg: BattleConfig = { spStart: 10, spTurn: 0, spCap: 10, rounds: 4 };
    const plan: Plan = [
      [{ unit: 0, costumeId: 1 }], // R1 可用，进入 cd=2
      [{ unit: 0, costumeId: 1 }], // R2 冷却中 → 非法
      [{ unit: 0, costumeId: 1 }], // R3 冷却结束，可用
      [{ unit: 0, costumeId: null }], // R4 普攻
    ];
    const res = simulateBattle([u], plan, cfg);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toMatch(/R2/);
    expect(res.rounds[0]!.spEnd).toBe(5);
    expect(res.rounds[0]!.roundDamage).toBe(100);
    expect(res.rounds[1]!.roundDamage).toBe(0);
    expect(res.rounds[2]!.roundDamage).toBe(100);
    expect(res.rounds[3]!.roundDamage).toBe(50);
    expect(res.totalDamage).toBe(250);
    // SP 不会为负、不超过上限
    for (const r of res.rounds) {
      expect(r.spEnd).toBeGreaterThanOrEqual(0);
      expect(r.spStart).toBeLessThanOrEqual(cfg.spCap);
    }
  });

  it('SP 不足时技能非法', () => {
    const u = makeUnit(0, '甲', 10, [{ id: 1, sp: 6, cd: 0, dmg: 100 }]);
    const cfg: BattleConfig = { spStart: 5, spTurn: 0, spCap: 10, rounds: 1 };
    const res = simulateBattle([u], [[{ unit: 0, costumeId: 1 }]], cfg);
    expect(res.errors[0]).toMatch(/SP 不足/);
    expect(res.totalDamage).toBe(0);
  });

  it('同一回合重复行动被拒绝', () => {
    const u = makeUnit(0, '甲', 10, []);
    const cfg: BattleConfig = { spStart: 5, spTurn: 0, spCap: 10, rounds: 1 };
    const res = simulateBattle([u], [[{ unit: 0, costumeId: null }, { unit: 0, costumeId: null }]], cfg);
    expect(res.errors[0]).toMatch(/行动了两次/);
    expect(res.totalDamage).toBe(10);
  });
});

describe('units from box + dataset', () => {
  const ds = loadDataset();
  const box = parseGameKeeRoster(structuredClone(sampleRole));
  const ch = box.characters[0]!;

  it('样例角色（服装 102 突破 +1）→ 技能数值符合数据表', () => {
    const unit = buildUnitDef(ch, 0, ds);
    const s = ch.stats;
    const expectedHit = (s.physicalDamage ?? 0) * (1 + (s.criticalChance ?? 0) * (s.criticalDamage ?? 0)) * (1 + (s.elementDamage ?? 0));
    expect(unit.damagePerHit).toBeCloseTo(expectedHit, 6);
    const sk = unit.skills[0]!;
    expect(sk.costumeId).toBe(102);
    expect(sk.resolved).toBe(true);
    expect(sk.sp).toBe(4); // 102[1].spReqCount
    expect(sk.cooldown).toBe(5);
    expect(sk.hits).toBe(3); // repeatCount
    expect(sk.coefPerHit).toBeCloseTo(0.9, 6); // DotDamage buffValue
    expect(sk.damage).toBeCloseTo(expectedHit * 3 * 0.9, 6);
    expect(unit.basic.damage).toBeCloseTo(expectedHit, 6);
  });

  it('真实数据集 + 样例 box 可以求解魔兽排轴', () => {
    const units = buildAllUnits(box.characters, ds);
    const hunt = ds.hunts[0]!;
    const solved = solveHunt(units, {
      rounds: 3,
      spStart: hunt.spStart ?? 20,
      spTurn: hunt.spTurn ?? 5,
      spCap: 30,
      beamWidth: 8,
    });
    expect(solved.result.errors).toEqual([]);
    expect(solved.result.totalDamage).toBeGreaterThan(0);
    expect(solved.plan).toHaveLength(3);
    expect(solved.team).toHaveLength(1);
    expect(solved.result.totalDamage).toBeGreaterThanOrEqual(solved.baselines.greedy - 1e-6);
    expect(solved.result.totalDamage).toBeGreaterThanOrEqual(solved.baselines.basicOnly);
  });
});

describe('solver', () => {
  it('确定性 + 不劣于基准 + 满足约束', () => {
    const units = [
      makeUnit(0, '甲', 50, [
        { id: 11, sp: 5, cd: 1, dmg: 100 },
        { id: 12, sp: 3, cd: 0, dmg: 60 },
      ]),
      makeUnit(1, '乙', 40, [{ id: 21, sp: 4, cd: 0, dmg: 80 }]),
      makeUnit(2, '丙', 30, [{ id: 31, sp: 6, cd: 0, dmg: 90 }]),
    ];
    const cfg: BattleConfig = { spStart: 8, spTurn: 3, spCap: 20, rounds: 4 };
    const a = solveHunt(units, { ...cfg, beamWidth: 50 });
    const b = solveHunt(units, { ...cfg, beamWidth: 50 });
    expect(a.result.totalDamage).toBe(b.result.totalDamage);
    expect(a.plan).toEqual(b.plan);
    expect(a.result.errors).toEqual([]);
    expect(a.team).toHaveLength(3);
    const basic = simulateBattle(a.team, basicOnlyPlan(a.team, cfg.rounds), cfg).totalDamage;
    const greedy = simulateBattle(a.team, greedyPlan(a.team, cfg), cfg).totalDamage;
    expect(a.baselines.basicOnly).toBeCloseTo(basic, 6);
    expect(a.baselines.greedy).toBeCloseTo(greedy, 6);
    expect(a.result.totalDamage).toBeGreaterThanOrEqual(greedy - 1e-6);
    expect(a.result.totalDamage).toBeGreaterThanOrEqual(basic);
  });

  it('小规模穷举对照：beam 搜索能拿到最优解', () => {
    const units = [
      makeUnit(0, '甲', 10, [{ id: 11, sp: 4, cd: 1, dmg: 30 }]),
      makeUnit(1, '乙', 8, [{ id: 21, sp: 3, cd: 1, dmg: 22 }]),
    ];
    const cfg: BattleConfig = { spStart: 5, spTurn: 2, spCap: 10, rounds: 2 };
    // 穷举所有合法计划
    const perUnit = units.map((u) => [null, ...u.skills.map((s) => s.costumeId)]);
    let bruteBest = -1;
    for (const r1u0 of perUnit[0]!) {
      for (const r1u1 of perUnit[1]!) {
        for (const r2u0 of perUnit[0]!) {
          for (const r2u1 of perUnit[1]!) {
            const plan: Plan = [
              [
                { unit: 0, costumeId: r1u0 },
                { unit: 1, costumeId: r1u1 },
              ],
              [
                { unit: 0, costumeId: r2u0 },
                { unit: 1, costumeId: r2u1 },
              ],
            ];
            const res = simulateBattle(units, plan, cfg);
            if (res.errors.length === 0 && res.totalDamage > bruteBest) bruteBest = res.totalDamage;
          }
        }
      }
    }
    const solved = solveHunt(units, { ...cfg, beamWidth: 64 });
    expect(solved.result.totalDamage).toBeCloseTo(bruteBest, 6);
  });

  it('选队：按最高单次技能伤害取前 N，并拒绝 0 伤害角色入队', () => {
    const units = [
      makeUnit(0, '低', 10, [{ id: 11, sp: 1, cd: 0, dmg: 20 }]),
      makeUnit(1, '高', 10, [{ id: 21, sp: 1, cd: 0, dmg: 200 }]),
      makeUnit(2, '无伤害', 500, []),
    ];
    const solved = solveHunt(units, { spStart: 10, spTurn: 5, spCap: 20, rounds: 1, teamSize: 1 });
    expect(solved.team.map((u) => u.name)).toEqual(['高']);
  });
});
