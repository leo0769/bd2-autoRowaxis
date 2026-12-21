import type {
  Box,
  BoxCharacter,
  BoxCostume,
  BoxEquipment,
  BoxEquipmentOption,
  BoxStats,
} from './types';

export class BoxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoxParseError';
  }
}

type Json = Record<string, unknown>;

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function bool(v: unknown): boolean {
  return v === true;
}

/** GameKee 不少字段是「字符串套 JSON」，容错解析。 */
function parseMaybeJsonObject(v: unknown): Json {
  if (isObj(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(v);
      return isObj(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parseOptions(v: unknown): BoxEquipmentOption[] {
  if (!Array.isArray(v)) return [];
  const out: BoxEquipmentOption[] = [];
  for (const item of v) {
    if (!isObj(item)) continue;
    const statType = num(item['charStatType']);
    const value = num(item['charStatValue']);
    if (statType === undefined || value === undefined) continue;
    out.push({ statType, value, isPercent: bool(item['charStatIsPercent']) });
  }
  return out;
}

function parseEquipment(v: unknown): BoxEquipment[] {
  if (!Array.isArray(v)) return [];
  const out: BoxEquipment[] = [];
  for (const item of v) {
    if (!isObj(item)) continue;
    const id = num(item['id']);
    if (id === undefined) continue;
    out.push({
      id,
      name: str(item['name']),
      slotType: num(item['slotType']) ?? -1,
      grade: num(item['grade']),
      level: num(item['level']),
      main: parseOptions(item['mainOption']),
      sub: parseOptions(item['subOption']),
      private: parseOptions(item['privateOption']),
    });
  }
  return out;
}

function parseCostumes(extra: Json, role: Json): BoxCostume[] {
  const out: BoxCostume[] = [];
  const list = extra['costumeList'];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!isObj(item)) continue;
      const id = num(item['id']);
      if (id === undefined) continue;
      out.push({
        costumeId: id,
        designId: num(item['designId']),
        name: str(item['nameCn']) ?? '未命名服装',
        level: num(item['level']) ?? 0,
        potentialNum: num(item['potentialNum']) ?? 0,
        skillPotentialNum: num(item['skillPotentialNum']) ?? 0,
        useChar: num(item['useChar']),
      });
    }
  }
  // 兼容只有扁平 costume_items 的返回（无 extra_info.costumeList 时）
  if (out.length === 0 && Array.isArray(role['costume_items'])) {
    for (const item of role['costume_items']) {
      if (!isObj(item)) continue;
      const nameCode = str(item['name_code']);
      const idFromCode = nameCode ? num(nameCode.split('-')[0]) : undefined;
      const id = num(item['id']) ?? idFromCode;
      if (id === undefined) continue;
      out.push({
        costumeId: id,
        name: str(item['nameCn']) ?? '未命名服装',
        nameCode,
        level: num(item['level']) ?? 0,
        potentialNum: num(item['potential_num']) ?? 0,
        skillPotentialNum: num(item['skill_potential_num']) ?? 0,
        useChar: num(item['useChar']),
        icon: str(item['icon']),
      });
    }
  }
  return out;
}

function parseAwake(extra: Json): BoxCharacter['awake'] {
  const a = isObj(extra['awakeInfo']) ? extra['awakeInfo'] : {};
  return {
    imprintLevels: [
      num(a['imprintSlot1Level']) ?? 0,
      num(a['imprintSlot2Level']) ?? 0,
      num(a['imprintSlot3Level']) ?? 0,
    ],
    isAwake: bool(a['isAwake']),
  };
}

function parseStats(extra: Json, role: Json): BoxStats {
  const pick = (extraKey: string, roleKey: string): number | undefined =>
    num(extra[extraKey]) ?? num(role[roleKey]);
  return {
    health: pick('health', 'health'),
    physicalDamage: pick('physicalDamage', 'physical_damage'),
    magicDamage: pick('magicDamage', 'magic_damage'),
    physicalDefense: num(extra['physicalDefense']),
    magicDefense: num(extra['magicDefense']),
    criticalChance: num(extra['criticalChance']),
    criticalDamage: pick('criticalDamage', 'critical_damage'),
    elementDamage: pick('elementDamage', 'element_damage'),
    elementResistance: num(extra['elementResistance']),
  };
}

function parseRole(role: Json): BoxCharacter | null {
  const name = str(role['role_name']) ?? str(role['name']);
  const roleId = num(role['role_id']);
  if (!name || roleId === undefined) return null;

  const extra = parseMaybeJsonObject(role['extra_info']);
  const charInfo = isObj(extra['charInfo']) ? extra['charInfo'] : {};

  return {
    roleRecordId: num(role['id']),
    roleId,
    name,
    element: str(role['element']) ?? str(role['attr']),
    position: str(role['position']),
    level: num(charInfo['level']),
    grade: num(charInfo['grade']),
    growthGrade: num(charInfo['growthGrade']),
    awake: parseAwake(extra),
    costumes: parseCostumes(extra, role),
    equipments: parseEquipment(extra['equipmentList']),
    stats: parseStats(extra, role),
    proficiency: num(role['proficiency']),
  };
}

function isNormalizedBox(v: unknown): v is Box {
  return (
    isObj(v) &&
    v['schemaVersion'] === 1 &&
    Array.isArray(v['characters']) &&
    typeof v['source'] === 'string'
  );
}

/**
 * 解析 GameKee 练度导出 JSON。
 *
 * 接受：
 *  - `{ code, msg, data: Role[] }`（/v1/protected/userBindGameUser/myRoleList 的完整响应）
 *  - `Role[]`（只保存了 data 数组）
 *  - 已经规范化的 Box（`schemaVersion: 1`，直接返回）
 */
export function parseGameKeeRoster(input: unknown): Box {
  let raw: unknown = input;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text === '') throw new BoxParseError('内容为空，请粘贴 GameKee 练度 JSON 或选择文件。');
    try {
      raw = JSON.parse(text);
    } catch (e) {
      throw new BoxParseError(
        `不是合法的 JSON：${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  if (isNormalizedBox(raw)) {
    return raw;
  }

  let roles: unknown = raw;
  let gameUid: string | undefined;

  if (isObj(raw) && ('code' in raw || 'data' in raw)) {
    const code = num(raw['code']);
    if (code !== undefined && code !== 0) {
      throw new BoxParseError(
        `GameKee 返回错误（code=${code}）：${str(raw['msg']) ?? '未知错误'}`,
      );
    }
    roles = raw['data'];
    if (isObj(roles)) {
      gameUid = str(roles['game_uid']);
      roles = roles['characters'] ?? roles['list'] ?? roles['role'] ?? roles['data'];
    }
  }

  // 单条 Role 也接受（方便只保存了一个角色的详情）
  if (isObj(roles) && ('role_id' in roles || 'role_name' in roles)) {
    roles = [roles];
  }

  if (!Array.isArray(roles)) {
    throw new BoxParseError(
      '未找到角色数组。需要的是 GameKee「/v1/protected/userBindGameUser/myRoleList」响应（{code,msg,data:[...]}) 或它的 data 数组。',
    );
  }

  const characters: BoxCharacter[] = [];
  const warnings: string[] = [];
  roles.forEach((role, i) => {
    if (!isObj(role)) {
      warnings.push(`第 ${i + 1} 条不是对象，已跳过。`);
      return;
    }
    const parsed = parseRole(role);
    if (parsed) characters.push(parsed);
    else warnings.push(`第 ${i + 1} 条缺少 role_name / role_id，已跳过。`);
  });

  if (characters.length === 0) {
    throw new BoxParseError('角色数组为空（或全部条目无效），没有可导入的 box 数据。');
  }

  return {
    schemaVersion: 1,
    source: 'gamekee-myRoleList',
    exportedAt: new Date().toISOString(),
    gameUid,
    characters,
    warnings,
  };
}

export interface BoxSummary {
  characters: number;
  costumes: number;
  /** level(0..5) -> 服装数 */
  costumesByLevel: Record<number, number>;
  fullBroken: number;
  highBroken: number;
  equipments: number;
  awakeCharacters: number;
  elements: Record<string, number>;
}

export function summarizeBox(box: Box): BoxSummary {
  const costumesByLevel: Record<number, number> = {};
  const elements: Record<string, number> = {};
  let costumes = 0;
  let fullBroken = 0;
  let highBroken = 0;
  let equipments = 0;
  let awakeCharacters = 0;

  for (const ch of box.characters) {
    const el = ch.element ?? '未知';
    elements[el] = (elements[el] ?? 0) + 1;
    if (ch.awake.isAwake || ch.awake.imprintLevels.some((v) => v > 0)) awakeCharacters += 1;
    equipments += ch.equipments.length;
    for (const c of ch.costumes) {
      costumes += 1;
      const lv = Math.max(0, Math.min(5, c.level));
      costumesByLevel[lv] = (costumesByLevel[lv] ?? 0) + 1;
      if (lv >= 5) fullBroken += 1;
      if (lv >= 3) highBroken += 1;
    }
  }

  return {
    characters: box.characters.length,
    costumes,
    costumesByLevel,
    fullBroken,
    highBroken,
    equipments,
    awakeCharacters,
    elements,
  };
}
