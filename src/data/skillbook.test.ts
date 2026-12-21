import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

interface Entry {
  costumeId: number;
  costumeName: string;
  charName: string;
  sp: number;
  cooldown: number;
  hits: number;
  coefPerHit: number;
  tags: string[];
  effects: Array<{ kind: string; label: string; value?: number }>;
  variants: Array<{ sp: number; cooldown: number; hits: number; coefPerHit: number }>;
}

const book = JSON.parse(readFileSync('public/dataset/skillbook.json', 'utf8')) as { meta: { count: number }; costumes: Entry[] };
const byId = (id: number) => book.costumes.find((c) => c.costumeId === id)!;

describe('skillbook.json', () => {
  it('194 套可玩服装均生成条目', () => {
    expect(book.costumes).toHaveLength(194);
    expect(book.meta.count).toBe(194);
  });

  it('关键定位标签能识别：SP 充能 / 攻击增益 / 暴击拐 / 易伤 / 领域 / 连锁', () => {
    const helena = byId(61001); // 顶尖偶像
    expect(helena.tags).toContain('SP 充能');
    expect(helena.effects.some((e) => e.label.includes('回复 SP +4'))).toBe(true);

    const bHelena = byId(61002); // B 级偶像
    expect(bHelena.tags).toEqual(expect.arrayContaining(['攻击增益', '暴击拐']));

    const levita = byId(3801); // 暗黑圣女
    expect(levita.tags).toEqual(expect.arrayContaining(['攻击增益', '暴击拐', 'SP 充能']));
    expect(levita.effects.map((e) => e.label)).toEqual(
      expect.arrayContaining(['物理攻击力提升 35%', '暴击率提升 25%', '回复 SP +3']),
    );

    expect(byId(2401).tags).toContain('领域'); // 未知探究者
    expect(byId(66801).tags).toEqual(expect.arrayContaining(['领域', '暴伤拐', 'SP 充能']));
    expect(byId(66907).tags).toContain('连锁');
    expect(byId(67301).tags).toContain('易伤'); // 田径社社长
  });

  it('伤害系数 / 段数 / 突破变体下标', () => {
    const plette = byId(4201); // 惊悚之梦
    expect(plette.coefPerHit).toBe(5);
    expect(plette.hits).toBe(1);
    const plette2 = byId(4202); // 奇迹紫罗兰
    expect(plette2.hits).toBe(7);
    expect(plette2.coefPerHit).toBeCloseTo(0.35, 6);
    const fj = byId(68002);
    expect(fj.coefPerHit).toBe(3);
    expect(fj.variants.length).toBe(6);
    const weak = byId(61001).variants[0]!;
    expect(weak.sp).toBe(2);
  });
});
