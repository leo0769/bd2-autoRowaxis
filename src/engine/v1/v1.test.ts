import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { DatasetIndex, HuntDataset } from '../../data/types';
import type { BoxCharacter } from '../../box/types';
import { buildTeamsV1, buildUnitsV1, capabilities, parseSkillEffects } from './model';
import { solveFiendV1 } from './solver';
import { defaultHuntConfig } from '../boss';

function loadDataset(): HuntDataset {
  const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
  return JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
}

function mkChar(
  name: string,
  roleId: number,
  opts: { phys?: number; magic?: number; critChance?: number; critDamage?: number; elementDamage?: number },
  costumeIds: Array<[number, number?]>,
): BoxCharacter {
  return {
    roleId,
    name,
    element: '火',
    awake: { imprintLevels: [0, 0, 0], isAwake: false },
    costumes: costumeIds.map(([id, level]) => ({
      costumeId: id,
      name: `c${id}`,
      level: level ?? 0,
      potentialNum: 0,
      skillPotentialNum: 0,
    })),
    equipments: [],
    stats: {
      physicalDamage: opts.phys ?? 0,
      magicDamage: opts.magic ?? 0,
      criticalChance: opts.critChance ?? 0.3,
      criticalDamage: opts.critDamage ?? 1,
      elementDamage: opts.elementDamage ?? 0.5,
    },
  };
}

describe('v1 effects parsing', () => {
  const ds = loadDataset();
  const units = buildUnitsV1(
    [
      mkChar('黎维塔', 3800, { phys: 1000 }, [[3801, 5]]),
      mkChar('海伦娜', 6100, { magic: 1000 }, [[61001, 0], [61002, 0], [61003, 0]]),
      mkChar('黛安娜', 2400, { magic: 1000 }, [[2401, 0]]),
      mkChar('莱维亚', 6730, { magic: 1000 }, [[67301, 0]]),
    ],
    ds,
  );
  const [levita, helena, diana, ravia] = units as [typeof units[0], typeof units[0], typeof units[0], typeof units[0]];

  it('黎维塔 暗黑圣女：物攻/暴击增益 + 回 3 SP', () => {
    const sk = levita.skills[0]!;
    expect(sk.effects.spGain).toBe(3);
    expect(sk.effects.buffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stat: 'atkPhys', scope: 'allies' }),
        expect.objectContaining({ stat: 'crit', scope: 'allies' }),
      ]),
    );
    const cap = capabilities(levita);
    expect(cap.hasAllyAtkPhys).toBe(true);
    expect(cap.hasAllyCrit).toBe(true);
    expect(cap.maxSpGain).toBe(3);
  });

  it('海伦娜：顶尖偶像回 4 SP；B 级偶像魔法力+暴击；客栈晴晖为下一名友军增伤', () => {
    const [sp, b, inn] = helena.skills as [typeof helena.skills[0], typeof helena.skills[0], typeof helena.skills[0]];
    expect(sp!.effects.spGain).toBe(4);
    expect(b!.effects.buffs.map((x) => x.stat)).toEqual(expect.arrayContaining(['atkMag', 'crit']));
    expect(inn!.effects.buffs.some((x) => x.stat === 'amp' && x.scope === 'next')).toBe(true);
  });

  it('黛安娜 未知探究者：领域（属性伤害光环）；莱维亚：魔法易伤', () => {
    expect(diana.skills[0]!.effects.domain).toMatchObject({ stat: 'elem', turns: 8 });
    expect(ravia.skills[0]!.effects.vuln).toMatchObject({ atk: 'magic', value: 0.4 });
    const p = parseSkillEffects([], ds);
    expect(p).toEqual({ buffs: [], spGain: 0 });
  });
});

describe('v1 role-based team building', () => {
  const ds = loadDataset();
  const chars: BoxCharacter[] = [
    mkChar('主C', 9001, { magic: 3000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[4201, 5]]),
    mkChar('海伦娜', 9002, { magic: 1000 }, [[61001], [61002]]),
    mkChar('黎维塔', 9003, { phys: 1000 }, [[3801, 5]]),
    mkChar('黛安娜', 9004, { magic: 1000 }, [[2401]]),
    mkChar('索尼娅', 9005, { magic: 1000 }, [[3901]]),
    mkChar('补刀A', 9006, { magic: 2000 }, [[68002]]),
    mkChar('补刀B', 9007, { magic: 1800 }, [[4202]]),
  ];
  const units = buildUnitsV1(chars, ds);
  const built = buildTeamsV1(units);

  it('1 队=垫队（领域/易伤），2 队=主队（辅助在前、主 C 最后），3 队=补伤', () => {
    expect(built.mainDpsName).toBe('主C');
    expect(built.mainDamageType).toBe('magic');
    const roles = built.teams.map((t) => t.role);
    expect(roles).toEqual(['setup', 'main', 'cleanup']);
    const setup = built.teams[0]!.units.map((u) => u.name);
    expect(setup).toEqual(expect.arrayContaining(['黛安娜', '索尼娅']));
    const main = built.teams[1]!.units;
    expect(main[main.length - 1]!.name).toBe('主C'); // 主 C 最后出手
    expect(main.map((u) => u.name)).toEqual(expect.arrayContaining(['海伦娜', '黎维塔']));
    expect(setup.includes('主C')).toBe(false);
    // 队伍之间不重复
    const all = built.teams.flatMap((t) => t.units.map((u) => u.boxIndex));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('v1 multi-team solver', () => {
  const ds = loadDataset();
  const hunt = ds.hunts.find((h) => h.id === 79)!;
  const cfg = defaultHuntConfig(ds, hunt);
  const chars: BoxCharacter[] = [
    mkChar('主C', 9001, { magic: 3000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[4201, 5]]),
    mkChar('海伦娜', 9002, { magic: 1000 }, [[61001], [61002]]),
    mkChar('黎维塔', 9003, { phys: 1000 }, [[3801, 5]]),
    mkChar('黛安娜', 9004, { magic: 1000 }, [[2401]]),
    mkChar('索尼娅', 9005, { magic: 1000 }, [[3901]]),
    mkChar('补刀A', 9006, { magic: 2000 }, [[68002]]),
  ];

  it('垫队 T1 开领域/上易伤，主队随后接手；伤害正数、确定性、时间线单调', () => {
    const opts = { ...cfg, rounds: 5, beamWidth: 10 };
    const a = solveFiendV1(chars, ds, opts);
    const b = solveFiendV1(chars, ds, opts);
    expect(a.totalDamage).toBeCloseTo(b.totalDamage, 6);
    expect(a.teams.map((t) => t.role)).toEqual(['setup', 'main', 'cleanup']);
    expect(a.rounds).toHaveLength(5);
    expect(a.rounds[0]!.teamIdx).toBe(0); // 从 1 队开始
    expect(a.rounds[0]!.teamRole).toBe('setup');
    // 换队只能向后，且每回合最多前进 1 队
    for (let i = 1; i < a.rounds.length; i++) {
      const d = a.rounds[i]!.teamIdx - a.rounds[i - 1]!.teamIdx;
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1);
    }
    // 垫队至少上了 1 回合，主队也上了
    expect(a.rounds.some((r) => r.teamRole === 'main')).toBe(true);
    // T1 应出现领域/易伤效果
    const t1Effects = a.rounds[0]!.actions.map((x) => x.effectSummary).join(' ');
    expect(t1Effects).toContain('领域');
    expect(t1Effects).toContain('易伤');
    // SP 在 [0, spCap] 内
    for (const r of a.rounds) {
      expect(r.spStart).toBeGreaterThanOrEqual(0);
      expect(r.spStart).toBeLessThanOrEqual(cfg.spCap);
      expect(r.spEnd).toBeGreaterThanOrEqual(0);
      expect(r.spEnd).toBeLessThanOrEqual(cfg.spCap);
    }
    // 主队吃到了垫队留下的易伤/领域：主队首回合输出应显著高于无增益裸伤害（主C单次技能 baseDamage）
    const mainRounds = a.rounds.filter((r) => r.teamRole === 'main');
    const mainDpsAction = mainRounds[0]!.actions.find((x) => x.unitName === '主C' && x.kind === 'skill');
    const rawBase = 3000 * (1 + 0.5 * 1.5) * (1 + 0.5) * 5; // 面板裸技能伤害
    expect(mainDpsAction?.damage ?? 0).toBeGreaterThan(rawBase);
  });
});
