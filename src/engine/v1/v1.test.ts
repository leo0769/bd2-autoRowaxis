import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { DatasetIndex, HuntDataset } from '../../data/types';
import type { BoxCharacter } from '../../box/types';
import { buildTeamsV1, buildUnitsV1, capabilities, elementAdvantage, parseSkillEffects } from './model';
import { solveFiendAutoMain, solveFiendV1 } from './solver';
import { parseGameKeeRoster } from '../../box/gamekee';
import { existsSync } from 'node:fs';
import { defaultHuntConfig } from '../boss';

function loadDataset(): HuntDataset {
  const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
  return JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
}

function mkChar(
  name: string,
  roleId: number,
  opts: { phys?: number; magic?: number; critChance?: number; critDamage?: number; elementDamage?: number; element?: string },
  costumeIds: Array<[number, number?]>,
): BoxCharacter {
  return {
    roleId,
    name,
    element: opts.element ?? '火',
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
    mkChar('主C', 9001, { magic: 3000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5, element: '光' }, [[4201, 5]]),
    mkChar('海伦娜', 9002, { magic: 1000 }, [[61001], [61002]]),
    mkChar('黎维塔', 9003, { phys: 1000 }, [[3801, 5]]),
    mkChar('黛安娜', 9004, { magic: 1000 }, [[2401]]),
    mkChar('索尼娅', 9005, { magic: 1000 }, [[3901]]),
    mkChar('补刀A', 9006, { magic: 2000 }, [[4202, 5]]),
    mkChar('补刀B', 9007, { magic: 1800 }, [[4201, 5]]),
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
    mkChar('主C', 9001, { magic: 3000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5, element: '光' }, [[4201, 5]]),
    mkChar('海伦娜', 9002, { magic: 1000 }, [[61001], [61002]]),
    mkChar('黎维塔', 9003, { phys: 1000 }, [[3801, 5]]),
    mkChar('黛安娜', 9004, { magic: 1000 }, [[2401]]),
    mkChar('索尼娅', 9005, { magic: 1000 }, [[3901]]),
    mkChar('补刀A', 9006, { magic: 2000 }, [[4202, 5]]),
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
    const rawBase = 3000 * (1 + 0.5 * 1.5) * (1 + 0.5 + 0.5) * 5; // 面板裸技能伤害（光克暗：属性伤害 50%+克制 50%）
    expect(mainDpsAction?.damage ?? 0).toBeGreaterThan(rawBase);
  });
});

describe('v1.1 DOT + 爆发 + 主C 循环评分', () => {
  const ds = loadDataset();

  it('解析斐杰双皮的 DOT：禁忌圣诞 200%/6 回合、叛夜 300%/4 回合 + 直伤', () => {
    const units = buildUnitsV1(
      [mkChar('斐杰', 680, { magic: 811, critChance: 0.52, critDamage: 0.68, elementDamage: 0.956 }, [[68002, 1], [68001, 0]])],
      ds,
    );
    const fj = units[0]!;
    const jinji = fj.skills.find((x) => x.costumeId === 68002)!;
    expect(jinji.dots).toEqual([{ coef: 2, turns: 6 }]);
    expect(jinji.coefPerHit).toBe(3);
    expect(jinji.baseDamage).toBeGreaterThan(0);
    const panye = fj.skills.find((x) => x.costumeId === 68001)!;
    expect(panye.dots).toEqual([{ coef: 3, turns: 4 }]); // +0 变体 300%/回合
    const cap = capabilities(fj);
    expect(cap.maxSkillTotal).toBeGreaterThan(cap.maxDamage); // DOT 计入单技能完整伤害
    expect(cap.cycleDamage).toBeGreaterThan(0);
  });

  it('解析爆发档位：纯白圣诞+5 ×2.5 / 1SP；禁忌圣诞+1 至少 +75%', () => {
    const units = buildUnitsV1(
      [
        mkChar('神圣悠丝缇亚', 350, { phys: 2967, critChance: 0.46, critDamage: 4.4768, elementDamage: 0.9 }, [[3502, 5]]),
        mkChar('斐杰', 680, { magic: 811 }, [[68002, 1]]),
      ],
      ds,
    );
    const ys = units[0]!.skills[0]!;
    expect(ys.burst).toBeDefined();
    expect(ys.burst!.spCost).toBe(1);
    expect(ys.burst!.multiplier).toBeCloseTo(2.5, 5);
    const fj = units[1]!.skills[0]!;
    expect(fj.burst).toBeDefined();
    expect(fj.burst!.multiplier).toBeGreaterThanOrEqual(1.75);
  });

  it('新主C口径：带 DOT 的斐杰胜过同面板的纯直伤角色（不再只看单次直伤）', () => {
    const units = buildUnitsV1(
      [
        mkChar('纯直伤', 9001, { magic: 2000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[4201, 5]]),
        mkChar('斐杰', 680, { magic: 2000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[68002, 5], [68001, 5]]),
      ],
      ds,
    );
    const [direct, fj] = [capabilities(units[0]!), capabilities(units[1]!)];
    expect(fj.cycleDamage).toBeGreaterThan(direct.cycleDamage);
    const built = buildTeamsV1(units);
    expect(built.mainDpsName).toBe('斐杰');
  });

  it('同面板的 DOT 技能在求解器里产生逐回合持续伤害，且回放一致', () => {
    const hunt = ds.hunts.find((h) => h.id === 79)!;
    const cfg = defaultHuntConfig(ds, hunt);
    const chars = [
      mkChar('斐杰', 680, { magic: 2000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[68002, 5], [68001, 5]]),
      mkChar('海伦娜', 6100, { magic: 1000 }, [[61001], [61002]]),
    ];
    const res = solveFiendV1(chars, ds, { ...cfg, rounds: 5, beamWidth: 8 });
    expect(res.totalDamage).toBeGreaterThan(0);
    expect(res.rounds.length).toBe(5);
    // 施放 DOT 技能后，当回合即产生 DOT 伤害
    expect(res.rounds.some((r) => r.dotDamage > 0)).toBe(true);
    // 输出动作中的 DOT/爆发标注
    const effs = res.rounds.flatMap((r) => r.actions.map((a) => a.effectSummary)).join(' ');
    expect(effs).toContain('持续伤害');
    let cum = 0;
    for (const r of res.rounds) {
      cum += r.roundDamage;
      expect(r.totalDamage).toBeCloseTo(cum, 2);
    }
  });
});

describe('v1.2 属性克制（光暗互克 / 水克火克风克水，克制 +50% 属性伤害）', () => {
  const ds = loadDataset();

  it('克制关系与 50% 加成', () => {
    expect(elementAdvantage('暗', 3)).toBe(0.5); // 暗克光
    expect(elementAdvantage('光', 4)).toBe(0.5); // 光克暗
    expect(elementAdvantage('光', 3)).toBe(0); // 光打光不克制
    expect(elementAdvantage('暗', 4)).toBe(0);
    expect(elementAdvantage('水', 1)).toBe(0.5);
    expect(elementAdvantage('火', 2)).toBe(0.5);
    expect(elementAdvantage('风', 5)).toBe(0.5);
    expect(elementAdvantage('火', 5)).toBe(0);
    expect(elementAdvantage(undefined, 3)).toBe(0);
  });

  it('光属性 Boss（hunt 80）下：暗属性斐杰 循环输出提升，光属性不吃加成', () => {
    const dark = buildUnitsV1(
      [mkChar('斐杰', 680, { magic: 2000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[68002, 5], [68001, 5]])],
      ds,
    )[0]!;
    dark.element = '暗';
    const light = buildUnitsV1(
      [mkChar('光角色', 350, { phys: 2000, critChance: 0.5, critDamage: 1.5, elementDamage: 0.5 }, [[3502, 5]])],
      ds,
    )[0]!;
    light.element = '光';
    const darkNo = capabilities(dark).cycleDamage;
    const darkAdv = capabilities(dark, { enemyElement: 3, spStart: 15, spTurn: 7, spCap: 20 }).cycleDamage;
    const lightNo = capabilities(light).cycleDamage;
    const lightVsLight = capabilities(light, { enemyElement: 3, spStart: 15, spTurn: 7, spCap: 20 }).cycleDamage;
    expect(darkAdv).toBeGreaterThan(darkNo);
    // 属性伤害只在克制时生效：暗打光 (1+0.5+0.5)=2.0 倍；光打光不克制、属性伤害不生效 → 1 倍
    expect(darkAdv / darkNo).toBeCloseTo(2.0, 2);
    expect(lightVsLight).toBeCloseTo(lightNo, 6);
  });
});

describe('v1.4 血气 / 出血 / 属性互连', () => {
  const ds = loadDataset();
  it('斐杰叛夜解析为血气叠层+直伤随血气放大；禁忌圣诞为吸收型叠层（不放大直伤）', () => {
    const [fj] = buildUnitsV1(
      [mkChar('斐杰', 680, { magic: 811, critChance: 0.52, critDamage: 0.68, elementDamage: 0.956, element: '暗' }, [[68001, 0], [68002, 1]])],
      ds,
    );
    const panye = fj!.skills.find((x) => x.costumeId === 68001)!;
    const jinji = fj!.skills.find((x) => x.costumeId === 68002)!;
    expect(panye.bloodScale).toBe(true);
    expect(jinji.bloodScale).toBe(false);
    expect(panye.effects.buffs).toEqual(
      expect.arrayContaining([expect.objectContaining({ stat: 'dotAmp', overlapCount: 3, overlapMax: 20 })]),
    );
    expect(jinji.effects.buffs).toEqual(
      expect.arrayContaining([expect.objectContaining({ stat: 'dotAmp', absorb: true, overlapMax: 40 })]),
    );
  });

  it('属性伤害只在克制时生效：光属性打光 Boss 不吃 90% 属性伤害，暗属性打光 Boss 吃', () => {
    const base = { magic: 1000, critChance: 0.2, critDamage: 1, elementDamage: 0.9 };
    const [light, dark] = buildUnitsV1(
      [
        mkChar('光', 9001, { ...base, element: '光' }, [[4202, 5]]),
        mkChar('暗', 9002, { ...base, element: '暗' }, [[4202, 5]]),
      ],
      ds,
    );
    const noEnemy = capabilities(light!).cycleDamage;
    const lightVsLight = capabilities(light!, { enemyElement: 3, rounds: 10, spStart: 15, spTurn: 7, spCap: 20 }).cycleDamage;
    expect(lightVsLight).toBeCloseTo(noEnemy, 6); // 同属性：属性伤害不生效
    const darkNo = capabilities(dark!).cycleDamage;
    const darkVsLight = capabilities(dark!, { enemyElement: 3, rounds: 10, spStart: 15, spTurn: 7, spCap: 20 }).cycleDamage;
    expect(darkVsLight / darkNo).toBeCloseTo(2.4, 2); // 1+0.9+0.5 = 2.4 倍
  });

  // 真实 box 回归需本机提供 BD2_BOX_JSON 环境变量（个人 box 不入库）；未提供则跳过
  const envBox = process.env['BD2_BOX_JSON'] ?? '';
  it.skipIf(!envBox || !existsSync(envBox))('当期光 Boss（#80）：真实 box 里斐杰主 C 优于伊柯利普斯与神圣悠丝缇亚（回归）', () => {
    const box = parseGameKeeRoster(readFileSync(envBox, 'utf8'));
    const hunt = ds.hunts.find((h) => h.id === 80)!;
    const boss = ds.chars.find((c) => c.id === hunt.bossCharId);
    const cfg = defaultHuntConfig(ds, hunt);
    const res = solveFiendAutoMain(box.characters, ds, { ...cfg, beamWidth: 6, enemyElement: boss?.element }, 4); // 10 回合才能体现出血长轴
    expect(res.mainDpsName).toBe('斐杰');
  });
});

describe('v1.5 命中部位 / 弱点 / 双血气池', () => {
  const ds = loadDataset();
  it('rangeIndices 形状与 skillPartWeight：h80 有 2 个弱点部位（×2），范围越大命中部位越多', async () => {
    const { rangeIndices, skillPartWeight } = await import('./range');
    expect(rangeIndices(4, 6, 1).length).toBe(12); // 全屏
    const rows = ds.bossPartRows['h80']!;
    const boss = rows.map((r) => ({ grid: r.grid, weakDmg: r.weakDmg }));
    const w = skillPartWeight(boss, 33, 1); // 圣誕主宰三叉戟
    expect(w).toBeGreaterThan(1);
    expect(w).toBeGreaterThanOrEqual(6); // 三叉戟命中多个部位（含弱点 ×2 后约 7）
    expect(skillPartWeight(boss, 29, 1)).toBeGreaterThan(1); // 纯白圣诞
    expect(skillPartWeight(undefined, 33, 1)).toBe(1);
  });
});
