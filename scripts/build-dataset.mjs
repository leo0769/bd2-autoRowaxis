#!/usr/bin/env node
/**
 * 从原始数据表 game.json（模拟器 dataset 样本 / 自行导出的原始表）抽取
 * 「魔兽追踪者（Fiend Hunt）」子集，输出到 public/dataset/<gameVersion>.json。
 *
 * 用法：
 *   node scripts/build-dataset.mjs <path/to/game.json> [outDir=public/dataset]
 *
 * 退出码非 0 表示校验失败（外键缺失等）。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

const [, , rawPathArg, outDirArg] = process.argv;
if (!rawPathArg) {
  console.error('用法: node scripts/build-dataset.mjs <path/to/game.json> [outDir]');
  process.exit(2);
}
const rawPath = resolve(rawPathArg);
const outDir = resolve(outDirArg ?? join(repoRoot, 'public', 'dataset'));
if (!existsSync(rawPath)) {
  console.error(`找不到原始数据文件: ${rawPath}`);
  process.exit(2);
}

const game = JSON.parse(readFileSync(rawPath, 'utf8'));
const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

// ---------- 白名单裁剪（减少体积，保留规则引擎所需字段） ----------

const CHARS_KEYS = [
  'id',
  'uniqueCharId',
  'name',
  'element',
  'defaultCostumeId',
  'criticalChanceValue',
  'criticalDamageRateValue',
  'healthValue',
  'physicalPowerValue',
  'magicPowerValue',
  'physicalDefenseValue',
  'magicDefenseValue',
  'elementPowerValue',
  'elementDefenseValue',
  'grade',
  'growthgrade',
  'charGrowthId',
  'talentId',
];

const COSTUME_KEYS = [
  'id',
  'name',
  'useUniqueCharId',
  'skillGroupId',
  'maxLevel',
  'growthGroupId',
  'designId',
  'attackRangeCount',
  'spAttackAddCount',
  'normalAttackNameSkillTextId',
  'normalAttackDescSkillTextId',
  'norSubAttackBuffId',
  'norSubAttackDescSkillTextId',
  'norSubAttackNameSkillTextId',
];

const pick = (obj, keys) => {
  const out = {};
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
};

const chars = (game.chars ?? []).map((c) => pick(c, CHARS_KEYS));
const costumes = (game.costumes ?? []).map((c) => pick(c, COSTUME_KEYS));

// ---------- 魔兽追踪者 ----------

const hunts = Array.isArray(game.hunts) ? game.hunts : [];
if (hunts.length === 0) fail('hunts 为空');

const huntDeckIds = new Set(hunts.map((h) => h.deckId));
const decks = {};
for (const id of huntDeckIds) {
  const d = game.battleDecks?.[String(id)];
  if (!d) {
    fail(`hunts 引用的 deckId=${id} 不存在于 battleDecks`);
    continue;
  }
  decks[id] = {
    id: d.id,
    charId: d.charId,
    costumeId: d.costumeId,
    costumeId2: d.costumeId2,
    level: d.level,
    position: d.position,
    sequence: d.sequence,
    healthRate: d.healthRate,
    damageRate: d.damageRate,
    deathTimeStartTurnPvE: d.deathTimeStartTurnPvE,
  };
}

const bossParts = {};
for (const [key, v] of Object.entries(game.bossParts ?? {})) {
  if (key.startsWith('h')) bossParts[key] = v;
}
const bossPartRows = {};
for (const [key, v] of Object.entries(game.bossPartRows ?? {})) {
  if (key.startsWith('h')) bossPartRows[key] = v;
}

// 校验：hunt → 部位、首领角色、deck
const charIds = new Set(chars.map((c) => c.id));
for (const h of hunts) {
  if (!charIds.has(h.bossCharId)) fail(`hunt ${h.id}: bossCharId=${h.bossCharId} 不在 chars`);
  const partsKey = `h${h.partsGroupId}`;
  if (!bossParts[partsKey]) fail(`hunt ${h.id}: 缺少 bossParts[${partsKey}]`);
  if (!bossPartRows[partsKey]) warnings.push(`hunt ${h.id}: 缺少 bossPartRows[${partsKey}]`);
  const d = decks[h.deckId];
  if (d) {
    for (const cid of d.costumeId ?? []) {
      if (cid && !costumes.some((c) => c.id === cid)) {
        fail(`hunt ${h.id}: deck 服装 ${cid} 不在 costumes`);
        break;
      }
    }
  }
}

// ---------- 技能 / Buff ----------

const skills = game.skills ?? {};
const buffs = game.buffs ?? {};
const costumeBursts = game.costumeBursts ?? {};
const costumeNodes = game.costumeNodes ?? {};
const costumeNodeGroups = game.costumeNodeGroups ?? {};
const buffConditions = game.buffConditions ?? {};
const buffImmuneGroups = game.buffImmuneGroups ?? {};
const battleFieldBuffs = game.battleFieldBuffs ?? {};
const charAwake = game.charAwake ?? {};
const charImprint = game.charImprint ?? {};
const talentSkills = game.talentSkills ?? [];
const playable = game.playable ?? [];
const playableCostumes = game.playableCostumes ?? [];

const costumeIds = new Set(costumes.map((c) => c.id));
for (const id of playableCostumes) {
  if (!costumeIds.has(id)) fail(`playableCostumes 中的 ${id} 不在 costumes`);
}
const charIds2 = new Set(chars.map((c) => c.id));
const playableInChars = (playable ?? []).filter((id) => charIds2.has(id)).length;
warnings.push(
  `playable 列表共 ${playable?.length ?? 0} 项，其中 ${playableInChars} 项能直接匹配 chars.id（playable 是另一套索引，未做外键校验）`,
);

// ---------- 文本（简中，只留名称类） ----------

const cn = game.texts?.cn ?? {};
const texts = { cn: {} };
for (const k of ['chars', 'costumes', 'talents', 'misc']) {
  if (cn[k]) texts.cn[k] = cn[k];
}

// ---------- 输出 ----------

const dataset = {
  meta: {
    schemaVersion: 1,
    gameVersion: game.gameVersion ?? 'unknown',
    dataVersion: game.version ?? 'unknown',
    builtAt: new Date().toISOString(),
    scope: 'fiend-hunt',
    note: '由 scripts/build-dataset.mjs 从原始数据表抽取；仅包含魔兽追踪者所需子集。',
  },
  battleDefault: game.battleDefault ?? {},
  chars,
  costumes,
  skills,
  buffs,
  buffConditions,
  buffImmuneGroups,
  battleFieldBuffs,
  costumeBursts,
  costumeNodes,
  costumeNodeGroups,
  charGrowth: game.charGrowth ?? {},
  charLevels: game.charLevels ?? {},
  charAwake,
  charImprint,
  talentSkills,
  playable,
  playableCostumes,
  hunts,
  bossParts,
  bossPartRows,
  decks,
  texts,
  stats: {
    chars: chars.length,
    costumes: costumes.length,
    skills: Object.keys(skills).length,
    buffs: Object.keys(buffs).length,
    hunts: hunts.length,
    decks: Object.keys(decks).length,
    bossParts: Object.keys(bossParts).length,
  },
  validation: {
    errors,
    warnings,
  },
};

mkdirSync(outDir, { recursive: true });
const version = String(game.gameVersion ?? 'unknown').replace(/[^0-9a-zA-Z._-]/g, '_');
const outFile = join(outDir, `${version}.json`);
writeFileSync(outFile, JSON.stringify(dataset));
const indexFile = join(outDir, 'index.json');
writeFileSync(
  indexFile,
  JSON.stringify({ latest: version, files: [`${version}.json`], builtAt: dataset.meta.builtAt, scope: 'fiend-hunt' }, null, 2),
);

const bytes = Buffer.byteLength(readFileSync(outFile));
console.log(`dataset -> ${outFile} (${(bytes / 1048576).toFixed(2)} MB)`);
console.log('stats:', JSON.stringify(dataset.stats));
console.log('warnings:', warnings.length, warnings.slice(0, 5));
console.log('errors:', errors.length);
for (const e of errors.slice(0, 20)) console.log('  ERR', e);
process.exit(errors.length > 0 ? 1 : 0);
