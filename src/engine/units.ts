import type { BoxCharacter, BoxCostume } from '../box/types';
import type { DatasetCostume, HuntDataset } from '../data/types';

/** 技能（某件服装在指定突破等级下的变体）——引擎可用的数值化描述 */
export interface SkillInfo {
  costumeId: number;
  costumeName: string;
  /** 突破等级 0..5（同时也是 skills 表变体下标） */
  level: number;
  sp: number;
  cooldown: number;
  hits: number;
  /** 每段伤害系数（如 0.9 = 攻击力 90%） */
  coefPerHit: number;
  /** 本次施放的期望总伤害（已含攻击/暴击期望/属性加成） */
  damage: number;
  /** 是否为伤害技能（false = 纯辅助/增益技能，v0 不参与求解） */
  isDamage: boolean;
  /** 变体是否查到（数据缺失时 false，仅用于诊断） */
  resolved: boolean;
}

export interface UnitDef {
  index: number;
  /** 在 Box.characters 中的下标 */
  boxIndex: number;
  name: string;
  element: string;
  roleId: number;
  attackType: 'physical' | 'magic';
  panel: {
    attack: number;
    critChance: number;
    critDamage: number;
    elementDamage: number;
  };
  /** 单段基础期望伤害 = attack * critMult * (1 + elementDamage) */
  damagePerHit: number;
  basic: { hits: number; coefPerHit: number; damage: number };
  skills: SkillInfo[];
}

interface SkillVariant {
  spReqCount?: number;
  cooldown?: number;
  repeatCount?: number;
  attackType?: number;
  buffId?: number[];
}

/** 从技能变体的 buffId 里取每段伤害系数：DotDamage / EnhancedDamage 的 buffValue 最大值 */
export function extractDamageCoef(buffIds: number[] | undefined, buffs: Record<string, unknown>): number {
  if (!Array.isArray(buffIds)) return 0;
  let coef = 0;
  for (const id of buffIds) {
    const b = buffs[String(id)] as { classType?: string; buffValue?: number } | undefined;
    if (!b || typeof b.classType !== 'string') continue;
    if (!/Damage/.test(b.classType)) continue;
    const v = typeof b.buffValue === 'number' && Number.isFinite(b.buffValue) ? b.buffValue : 0;
    if (v > coef) coef = v;
  }
  return coef;
}

export function buildSkillInfo(
  costume: BoxCostume,
  dataset: HuntDataset,
  damagePerHit: number,
): SkillInfo {
  const dsCostume = dataset.costumes.find((c) => c.id === costume.costumeId);
  const group = dsCostume?.skillGroupId !== undefined ? dataset.skills[String(dsCostume.skillGroupId)] : undefined;
  const variants = Array.isArray(group) ? (group as SkillVariant[]) : undefined;
  if (!variants || variants.length === 0) {
    return {
      costumeId: costume.costumeId,
      costumeName: costume.name,
      level: costume.level,
      sp: 0,
      cooldown: 0,
      hits: 1,
      coefPerHit: 0,
      damage: 0,
      isDamage: false,
      resolved: false,
    };
  }
  const idx = Math.max(0, Math.min(costume.level, variants.length - 1));
  const v = variants[idx]!;
  const sp = v.spReqCount ?? 0;
  const cooldown = v.cooldown ?? 0;
  const hits = v.repeatCount && v.repeatCount > 0 ? v.repeatCount : 1;
  const coef = extractDamageCoef(v.buffId, dataset.buffs);
  const damage = coef > 0 ? damagePerHit * hits * coef : 0;
  return {
    costumeId: costume.costumeId,
    costumeName: costume.name,
    level: costume.level,
    sp,
    cooldown,
    hits,
    coefPerHit: coef,
    damage,
    isDamage: coef > 0 && damage > 0,
    resolved: true,
  };
}

/** 把一条 Box 角色转成战斗单位（v0：面板直接用 GameKee 结算值，不重算装备） */
export function buildUnitDef(character: BoxCharacter, boxIndex: number, dataset: HuntDataset): UnitDef {
  const s = character.stats;
  const phys = s.physicalDamage ?? 0;
  const magic = s.magicDamage ?? 0;
  const attackType: 'physical' | 'magic' = phys >= magic ? 'physical' : 'magic';
  const attack = Math.max(phys, magic);
  const critChance = Math.max(0, s.criticalChance ?? 0);
  const critDamage = Math.max(0, s.criticalDamage ?? 0);
  const elementDamage = Math.max(0, s.elementDamage ?? 0);
  const critMult = 1 + critChance * critDamage;
  const damagePerHit = attack * critMult * (1 + elementDamage);

  const skills = character.costumes.map((c) => buildSkillInfo(c, dataset, damagePerHit));
  return {
    index: boxIndex,
    boxIndex,
    name: character.name,
    element: character.element ?? '未知',
    roleId: character.roleId,
    attackType,
    panel: { attack, critChance, critDamage, elementDamage },
    damagePerHit,
    basic: { hits: 1, coefPerHit: 1, damage: damagePerHit },
    skills,
  };
}

export function buildAllUnits(units: BoxCharacter[], dataset: HuntDataset): UnitDef[] {
  return units.map((c, i) => buildUnitDef(c, i, dataset));
}

/** 供外部读取的服装数值查询（不依赖 BoxCharacter） */
export function describeCostume(costumeId: number, dataset: HuntDataset): DatasetCostume | undefined {
  return dataset.costumes.find((c) => c.id === costumeId);
}
