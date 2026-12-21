import { describe, expect, it } from 'vitest';
import { BoxParseError, parseGameKeeRoster, summarizeBox } from './gamekee';
import sampleRole from '../../samples/gamekee-roster.sample.json';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('parseGameKeeRoster', () => {
  it('解析单条 Role（脱敏样例）并抽出 box 字段', () => {
    const box = parseGameKeeRoster(clone(sampleRole));
    expect(box.schemaVersion).toBe(1);
    expect(box.source).toBe('gamekee-myRoleList');
    expect(box.characters).toHaveLength(1);

    const ch = box.characters[0]!;
    expect(ch.roleId).toBe(12);
    expect(ch.name).toBe('示例角色');
    expect(ch.element).toBe('水');
    expect(ch.level).toBe(43);
    expect(ch.grade).toBe(5);
    expect(ch.awake).toEqual({ imprintLevels: [0, 0, 0], isAwake: false });
    expect(ch.costumes).toHaveLength(1);
    expect(ch.costumes[0]).toMatchObject({
      costumeId: 102,
      designId: 102,
      name: '示例服装',
      level: 1,
      potentialNum: 0,
      skillPotentialNum: 0,
    });
    expect(ch.equipments).toHaveLength(1);
    expect(ch.equipments[0]).toMatchObject({ id: 943001, slotType: 1, grade: 4, name: '示例装备' });
    expect(ch.equipments[0]!.main).toHaveLength(1);
    expect(ch.equipments[0]!.main[0]).toEqual({ statType: 4, value: 0.09, isPercent: true });
    expect(ch.equipments[0]!.private[0]).toEqual({ statType: 1, value: 0.45, isPercent: true });
    expect(ch.stats.physicalDamage).toBe(81);
    expect(ch.stats.criticalChance).toBe(0.56);
    expect(ch.stats.criticalDamage).toBe(1.02);
  });

  it('接受 myRoleList 完整响应 { code, msg, data: Role[] } 与 JSON 字符串', () => {
    const payload = { code: 0, msg: '成功', data: [clone(sampleRole)] };
    const box = parseGameKeeRoster(JSON.stringify(payload));
    expect(box.characters).toHaveLength(1);
    expect(box.characters[0]!.name).toBe('示例角色');
  });

  it('extra_info 缺失时退回扁平 costume_items', () => {
    const role = clone(sampleRole) as Record<string, unknown>;
    delete role['extra_info'];
    const box = parseGameKeeRoster([role]);
    expect(box.characters[0]!.costumes).toHaveLength(1);
    expect(box.characters[0]!.costumes[0]).toMatchObject({
      costumeId: 593531,
      nameCode: '593531-2',
      name: '示例服装',
      level: 1,
      potentialNum: 0,
    });
  });

  it('已规范化的 Box 直接透传', () => {
    const first = parseGameKeeRoster(clone(sampleRole));
    const second = parseGameKeeRoster(first);
    expect(second).toBe(first);
  });

  it('非法输入给出可读错误', () => {
    expect(() => parseGameKeeRoster('   ')).toThrow(BoxParseError);
    expect(() => parseGameKeeRoster('{bad json')).toThrow(/不是合法的 JSON/);
    expect(() => parseGameKeeRoster({ code: 403, msg: '缺少游戏信息' })).toThrow(/code=403/);
    expect(() => parseGameKeeRoster({ code: 0, data: [] })).toThrow(/没有可导入/);
    expect(() => parseGameKeeRoster({ hello: 'world' })).toThrow(/未找到角色数组/);
  });

  it('无效条目跳过并记录 warnings', () => {
    const role = clone(sampleRole) as Record<string, unknown>;
    delete role['role_name'];
    const box = parseGameKeeRoster([clone(sampleRole), role]);
    expect(box.characters).toHaveLength(1);
    expect(box.warnings).toHaveLength(1);
    expect(box.warnings[0]).toMatch(/第 2 条/);
  });
});

describe('summarizeBox', () => {
  it('统计角色/服装突破分布与装备', () => {
    const role = clone(sampleRole);
    const a = clone(role);
    const b = clone(role);
    // 让三条服装覆盖不同突破等级
    editFirstCostumeLevel(role, 5);
    editFirstCostumeLevel(a, 3);
    editFirstCostumeLevel(b, 0);
    const box = parseGameKeeRoster([role, a, b]);
    const s = summarizeBox(box);
    expect(s.characters).toBe(3);
    expect(s.costumes).toBe(3);
    expect(s.costumesByLevel).toEqual({ 0: 1, 3: 1, 5: 1 });
    expect(s.fullBroken).toBe(1);
    expect(s.highBroken).toBe(2);
    expect(s.equipments).toBe(3);
    expect(s.elements['水']).toBe(3);
  });
});

function editFirstCostumeLevel(role: Record<string, unknown>, level: number) {
  const extra = JSON.parse(String(role['extra_info'])) as {
    costumeList: Array<{ level: number }>;
  };
  extra.costumeList[0]!.level = level;
  role['extra_info'] = JSON.stringify(extra);
  const items = role['costume_items'] as Array<{ level: number }>;
  items[0]!.level = level;
}
