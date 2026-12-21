#!/usr/bin/env node
/**
 * 从原始游戏数据表(game.json)生成「服装技能图鉴」public/dataset/skillbook.json
 * - 结构化：SP / 冷却 / 段数 / 每段系数 / 效果列表（由 buffs 表数值化）/ 定位标签
 * - 文案：技能名与描述（简中，来自 texts.cn.skillText，占位符为原样）
 *
 * 用法：node scripts/build-skillbook.mjs <path/to/game.json> [out=public/dataset/skillbook.json]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const rawPath = resolve(process.argv[2] ?? '');
const outPath = resolve(process.argv[3] ?? resolve(repoRoot, 'public/dataset/skillbook.json'));
if (!process.argv[2]) {
  console.error('用法: node scripts/build-skillbook.mjs <path/to/game.json> [out.json]');
  process.exit(2);
}
const game = JSON.parse(readFileSync(rawPath, 'utf8'));
const cnTexts = game.texts?.cn ?? {};
const skillText = cnTexts.skillText ?? {};
const costumeNames = cnTexts.costumes ?? {};
const charNames = cnTexts.chars ?? {};

const STAT_LABELS = {
  1: '生命力',
  2: '防御相关',
  3: '物理攻击力',
  4: '魔法力',
  5: '物理防御力',
  6: '魔法抵抗',
  7: '暴击率',
  8: '暴击伤害',
  9: '属性伤害',
};

const CLASS_LABELS = {
  StatBuff: '属性增减',
  SkillPointBuff: 'SP 回复',
  EnhancedDamage: '伤害增幅',
  Vulnerable: '易伤',
  ChainBuff: '连锁',
  ChainKeeperBuff: '连锁强化',
  Aura: '领域',
  Summon: '召唤',
  CoolTimeChange: '冷却变化',
  Barrier: '护盾',
  Heal: '治疗',
  EnergyGuard: '防护',
  Revival: '复活',
  KnockBack: '击退',
  BloodBlessing: '吸血/血之祝福',
  BuffParent: '组合效果',
  BuffTurnChange: '持续回合变化',
  BuffGroupCancel: '驱散',
  SpReduction: 'SP 削减',
  Dodge: '闪避',
  Vampire: '吸血',
  SelfDestruction: '自爆',
  InstantDeath: '即死',
  WoundedAddBuff: '负伤追加',
  HitTargetBuffGroupCountAddBuff: '命中追加',
  BuffApplyStatChange: '属性变更',
};

const charsByUnique = new Map();
for (const ch of game.chars ?? []) {
  if (!charsByUnique.has(ch.uniqueCharId)) charsByUnique.set(ch.uniqueCharId, ch);
}
const costumeById = new Map((game.costumes ?? []).map((c) => [c.id, c]));

const cleanText = (s) =>
  String(s ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function pct(v) {
  return `${Math.round(v * 1000) / 10}%`;
}

function describeEffects(buffIds, damageType) {
  const effects = [];
  const tags = new Set();
  let coefPerHit = 0;
  for (const id of buffIds ?? []) {
    const b = game.buffs?.[String(id)];
    if (!b) continue;
    const ct = b.classType;
    const v = typeof b.buffValue === 'number' ? b.buffValue : undefined;
    const turns = typeof b.buffTurn === 'number' ? b.buffTurn : undefined;
    switch (ct) {
      case 'DotDamage':
        if (turns === undefined) {
          // 直接伤害分量（无 buffTurn 的 DotDamage 即技能伤害系数）
          if (v !== undefined && v > coefPerHit) coefPerHit = v;
        } else if (v !== undefined) {
          effects.push({ kind: 'dot', label: `持续伤害 ${pct(v)}/回合`, value: v, turns });
          tags.add('持续伤害');
        }
        break;
      case 'StatBuff': {
        if (v === undefined) break;
        const stat = STAT_LABELS[b.statType] ?? `statType ${b.statType ?? '?'}`;
        const sign = v < 0 ? '降低' : '提升';
        effects.push({
          kind: v < 0 ? 'debuff' : 'buff',
          label: `${stat}${sign} ${pct(Math.abs(v))}`,
          value: v,
          turns,
          stat: b.statType,
        });
        if (v > 0 && [3, 4].includes(b.statType)) tags.add('攻击增益');
        if (v > 0 && [7].includes(b.statType)) tags.add('暴击拐');
        if (v > 0 && [8].includes(b.statType)) tags.add('暴伤拐');
        if (v > 0 && [9].includes(b.statType)) tags.add('属性增伤');
        if (v < 0) tags.add('减益');
        break;
      }
      case 'SkillPointBuff': {
        if (v === undefined) break;
        effects.push({ kind: 'sp', label: `${v > 0 ? '回复' : '削减'} SP ${v > 0 ? '+' : ''}${v}`, value: v });
        if (v > 0) tags.add('SP 充能');
        else tags.add('SP 削减');
        break;
      }
      case 'EnhancedDamage': {
        if (v === undefined) break;
        effects.push({ kind: 'amp', label: `伤害增幅 +${pct(v)}`, value: v, turns });
        tags.add('伤害增幅');
        break;
      }
      case 'Vulnerable': {
        if (v === undefined) break;
        effects.push({ kind: 'vuln', label: `易伤（倍率 ${v}）`, value: v, turns });
        tags.add('易伤');
        break;
      }
      case 'ChainBuff':
      case 'ChainKeeperBuff': {
        effects.push({ kind: 'chain', label: `${CLASS_LABELS[ct] ?? ct} ${v ?? ''}`.trim(), value: v, turns });
        tags.add('连锁');
        break;
      }
      case 'Aura': {
        effects.push({ kind: 'aura', label: `领域（持续 ${turns ?? '?'} 回合${b.AddBuffId ? `，附带 #${b.AddBuffId}` : ''}）`, turns, ref: b.AddBuffId });
        tags.add('领域');
        break;
      }
      case 'Summon': {
        effects.push({ kind: 'summon', label: `召唤 #${v ?? '?'}`, value: v });
        tags.add('召唤');
        break;
      }
      case 'CoolTimeChange': {
        effects.push({ kind: 'cd', label: `冷却变化 ${v && v > 0 ? '+' : ''}${v ?? '?'} 回合`, value: v });
        tags.add('冷却调整');
        break;
      }
      case 'Barrier': {
        effects.push({ kind: 'barrier', label: `护盾 ${v !== undefined ? pct(v) : ''}`, value: v, turns });
        tags.add('生存');
        break;
      }
      case 'Heal': {
        effects.push({ kind: 'heal', label: `治疗 ${v !== undefined ? pct(v) : ''}`, value: v, turns });
        tags.add('生存');
        break;
      }
      case 'Revival':
      case 'EnergyGuard':
      case 'BuffParent': {
        effects.push({ kind: 'defense', label: CLASS_LABELS[ct] ?? ct, value: v, turns });
        tags.add('生存');
        break;
      }
      default: {
        // 未单列的效果保留原始类型，便于后续补充语义
        if (ct && ct !== 'BuffGroupCancel') {
          effects.push({ kind: 'other', label: `${CLASS_LABELS[ct] ?? ct}${v !== undefined ? ` ${v}` : ''}${turns !== undefined ? `（${turns}回合）` : ''}`, value: v, turns, raw: ct });
        }
      }
    }
  }
  if (coefPerHit > 0) tags.add('输出');
  return { coefPerHit, effects, tags };
}

const entries = [];
for (const costumeId of game.playableCostumes ?? []) {
  const costume = costumeById.get(costumeId);
  if (!costume) continue;
  const variantsRaw = game.skills?.[String(costume.skillGroupId)];
  const variants = Array.isArray(variantsRaw) ? variantsRaw : [];
  if (variants.length === 0) continue;
  const v0 = variants[0];
  const char = charsByUnique.get(costume.useUniqueCharId);
  const buffIds = v0.buffId ?? [];
  const { coefPerHit, effects, tags } = describeEffects(buffIds, v0.attackType);
  const hits = v0.repeatCount && v0.repeatCount > 0 ? v0.repeatCount : coefPerHit > 0 ? 1 : 0;
  if (coefPerHit === 0) tags.delete('输出');
  // 伤害类型：直接伤害 buff 的 statType 3=物理 4=魔法
  let damageType = '';
  for (const id of buffIds) {
    const b = game.buffs?.[String(id)];
    if (b && b.classType === 'DotDamage' && b.buffTurn === undefined) {
      if (b.statType === 3) damageType = '物理';
      else if (b.statType === 4) damageType = '魔法';
      break;
    }
  }
  entries.push({
    costumeId,
    costumeName: costumeNames[String(costumeId)] ?? costume.name ?? '',
    charName: char ? charNames[String(char.id)] ?? char.name ?? '' : '',
    uniqueCharId: costume.useUniqueCharId,
    skillName: cleanText(skillText[String(v0.skillNameSkillTextId)]),
    desc: cleanText(skillText[String(v0.skillDescSkillTextId)]),
    sp: v0.spReqCount ?? 0,
    cooldown: v0.cooldown ?? 0,
    hits,
    damageType,
    coefPerHit,
    totalCoef: Math.round(coefPerHit * hits * 1000) / 1000,
    tags: [...tags],
    effects,
    variants: variants.map((v) => ({
      sp: v.spReqCount ?? 0,
      cooldown: v.cooldown ?? 0,
      hits: v.repeatCount ?? 1,
      coefPerHit: (() => {
        let c = 0;
        for (const id of v.buffId ?? []) {
          const b = game.buffs?.[String(id)];
          if (b && b.classType === 'DotDamage' && b.buffTurn === undefined && typeof b.buffValue === 'number' && b.buffValue > c) c = b.buffValue;
        }
        return c;
      })(),
    })),
  });
}

const out = {
  meta: {
    schemaVersion: 1,
    gameVersion: game.gameVersion ?? 'unknown',
    dataVersion: game.version ?? 'unknown',
    builtAt: new Date().toISOString(),
    count: entries.length,
    note: '服装技能图鉴：结构化数值来自原始数据表（skills/buffs），文案来自 texts.cn.skillText（占位符为原样）。变体数组下标 = 突破等级 0..5。',
  },
  costumes: entries,
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(out));
console.log(`skillbook -> ${outPath} (${(Buffer.byteLength(JSON.stringify(out)) / 1024).toFixed(0)} KB, ${entries.length} costumes)`);
const tagCount = {};
for (const e of entries) for (const t of e.tags) tagCount[t] = (tagCount[t] ?? 0) + 1;
console.log('tag counts:', JSON.stringify(tagCount));
