import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { DatasetIndex, HuntDataset } from '../data/types';
import { computeBossHp, defaultHuntConfig, huntMaxLevel, threeSignificantHp } from './boss';
import { simulateBattle, type BattleConfig, type Plan } from './battle';
import { solveMultiTeam } from './solver';
import type { UnitDef } from './units';

function loadDataset(): HuntDataset {
  const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
  return JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
}

describe('boss hp & level rules', () => {
  const ds = loadDataset();
  const h1 = ds.hunts.find((h) => h.id === 1)!;
  const h79 = ds.hunts.find((h) => h.id === 79)!;

  it('threeSignificantHp：向下保留 3 位有效数字', () => {
    expect(threeSignificantHp(11220)).toBe(11200);
    expect(threeSignificantHp(772000)).toBe(772000);
    expect(threeSignificantHp(123)).toBe(123);
    expect(threeSignificantHp(0)).toBe(0);
  });

  it('当期魔兽 #79：1~5 级血量符合客户端公式（levelAdds）', () => {
    expect(huntMaxLevel(h79)).toBe(5);
    expect(computeBossHp(ds, h79, 1)).toBe(772000);
    expect(computeBossHp(ds, h79, 2)).toBe(16911200);
    expect(computeBossHp(ds, h79, 3)).toBe(172011600);
    expect(computeBossHp(ds, h79, 4)).toBe(2070012300);
    expect(computeBossHp(ds, h79, 5)).toBe(9000000013200);
  });

  it('旧魔兽 #1：1~30 级血量随等级增长且阶段阈值生效', () => {
    expect(huntMaxLevel(h1)).toBe(30);
    expect(computeBossHp(ds, h1, 1)).toBe(6600);
    expect(computeBossHp(ds, h1, 12)).toBe(185000000);
    expect(computeBossHp(ds, h1, 13)).toBe(254000000);
    expect(computeBossHp(ds, h1, 14)).toBe(334000000);
    expect(computeBossHp(ds, h1, 15)).toBe(363000000);
    expect(computeBossHp(ds, h1, 30)).toBe(4560000000);
    let prev = 0;
    for (let lv = 1; lv <= 30; lv++) {
      const hp = computeBossHp(ds, h1, lv);
      expect(hp).toBeGreaterThan(prev);
      prev = hp;
    }
  });

  it('defaultHuntConfig：SP 上限 20（battleDefault.spMaxCount），回合数 10（死亡时间前）', () => {
    const c79 = defaultHuntConfig(ds, h79);
    expect(c79).toMatchObject({ rounds: 10, spStart: 15, spTurn: 5, spCap: 20, basicSpGain: 1, enemyElement: 4, bossPartCount: ds.bossParts['h79']?.length ?? 1 });
    expect(c79.bossParts!.length).toBe(ds.bossPartRows['h79']!.length);
    const c1 = defaultHuntConfig(ds, h1);
    expect(c1.spStart).toBe(20);
    expect(c1.spCap).toBe(20);
  });
});

describe('basic attack SP gain', () => {
  const unit: UnitDef = {
    index: 0,
    boxIndex: 0,
    name: '甲',
    element: '火',
    roleId: 1,
    attackType: 'physical',
    panel: { attack: 100, critChance: 0, critDamage: 0, elementDamage: 0 },
    damagePerHit: 100,
    basic: { hits: 1, coefPerHit: 1, damage: 10 },
    skills: [
      { costumeId: 11, costumeName: '大招', level: 0, sp: 5, cooldown: 0, hits: 1, coefPerHit: 1, damage: 100, isDamage: true, resolved: true },
    ],
  };

  it('普攻回复 1 SP（不超过上限），攒够后能放技能', () => {
    const cfg: BattleConfig = { spStart: 2, spTurn: 0, spCap: 5, rounds: 4, basicSpGain: 1 };
    const plan: Plan = [
      [{ unit: 0, costumeId: null }],
      [{ unit: 0, costumeId: null }],
      [{ unit: 0, costumeId: null }],
      [{ unit: 0, costumeId: 11 }],
    ];
    const res = simulateBattle([unit], plan, cfg);
    expect(res.errors).toEqual([]);
    expect(res.rounds.map((r) => r.spEnd)).toEqual([3, 4, 5, 0]);
    expect(res.totalDamage).toBe(10 * 3 + 100);
    expect(res.rounds[0]!.actions[0]!.spDelta).toBe(1);
    expect(res.rounds[3]!.actions[0]!.spDelta).toBe(-5);
  });

  it('SP 达上限时普攻不再溢出', () => {
    const cfg: BattleConfig = { spStart: 5, spTurn: 0, spCap: 5, rounds: 1, basicSpGain: 1 };
    const res = simulateBattle([unit], [[{ unit: 0, costumeId: null }]], cfg);
    expect(res.rounds[0]!.spEnd).toBe(5);
    expect(res.rounds[0]!.actions[0]!.spDelta).toBe(0);
  });
});

describe('multi-team solver (v0 近似)', () => {
  function mk(i: number, dmg: number): UnitDef {
    return {
      index: i,
      boxIndex: i,
      name: `角色${i}`,
      element: '火',
      roleId: 100 + i,
      attackType: 'physical',
      panel: { attack: 100, critChance: 0, critDamage: 0, elementDamage: 0 },
      damagePerHit: 100,
      basic: { hits: 1, coefPerHit: 1, damage: 10 },
      skills: [
        { costumeId: 1000 + i, costumeName: '技能', level: 0, sp: 2, cooldown: 3, hits: 1, coefPerHit: 1, damage: dmg, isDamage: true, resolved: true },
      ],
    };
  }

  it('按 1→2→3 队选人且队员互不重复，总伤害为各队之和', () => {
    const units = [mk(0, 500), mk(1, 400), mk(2, 300), mk(3, 200), mk(4, 100), mk(5, 50)];
    const r = solveMultiTeam(units, { rounds: 3, spStart: 10, spTurn: 5, spCap: 20, basicSpGain: 1, teamCount: 2, teamSize: 3 });
    expect(r.teams).toHaveLength(2);
    const names1 = r.teams[0]!.team.map((u) => u.name);
    const names2 = r.teams[1]!.team.map((u) => u.name);
    expect(names1).toEqual(['角色0', '角色1', '角色2']);
    expect(names2).toEqual(['角色3', '角色4', '角色5']);
    expect(r.teams[0]!.result.errors).toEqual([]);
    expect(r.teams[1]!.result.errors).toEqual([]);
    expect(r.totalDamage).toBeCloseTo(r.teams[0]!.result.totalDamage + r.teams[1]!.result.totalDamage, 6);
    expect(r.cumulativeDamage[1]).toBeCloseTo(r.totalDamage, 6);
  });

  it('teamCount=1 时等同单队求解', () => {
    const units = [mk(0, 500), mk(1, 400)];
    const r = solveMultiTeam(units, { rounds: 2, spStart: 10, spTurn: 5, spCap: 20, teamCount: 1, teamSize: 2 });
    expect(r.teams).toHaveLength(1);
    expect(r.totalDamage).toBeCloseTo(r.teams[0]!.result.totalDamage, 6);
  });
});
