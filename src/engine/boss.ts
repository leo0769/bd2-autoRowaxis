import type { BattleConfig } from './battle';
import type { HuntDataset, HuntEntry } from '../data/types';

/** 保留 3 位有效数字（向下取整），对应客户端怪物血量算法 */
export function threeSignificantHp(hp: number): number {
  const n = Math.max(0, Math.trunc(hp));
  const text = String(n);
  if (text.length <= 3) return n;
  const unit = 10 ** (text.length - 3);
  return Math.floor(n / unit) * unit;
}

/**
 * 魔兽追踪者 Boss 血量（等级 1..maxLevel）。
 * 公式来自社区逆向的客户端逻辑（BD2-PyFlow pve_rules.monster_hunt_stats）：
 *   baseHp = trunc(healthValue * (1 + CharLevelTable[group, 1].health))
 *   healthMult = 1 + (level-1) * (levelUpHealthRate*0.01) * level^levelUpHealthSlope * stageRatio
 *   hp = threeSignificantHp(round(baseHp * healthMult)) + levelHealthAdd
 * 其中 hunts[].levelUp = [healthRate, healthSlope, damageRate, damageSlope]，
 * stageRatio：level > stage3Level 用 stage3Ratio，否则 level > stage2Level 用 stage2Ratio，否则 1。
 * levelHealthAdd 来自 hunts[].levelAdds[level][0]（新魔兽按等级给出；旧魔兽为空）。
 */
export function computeBossHp(dataset: HuntDataset, hunt: HuntEntry, level: number): number {
  if (!Number.isInteger(level) || level < 1) throw new Error(`非法魔兽等级：${level}`);
  const boss = dataset.chars.find((c) => c.id === hunt.bossCharId);
  if (!boss || boss.healthValue === undefined) throw new Error(`找不到首领角色 ${hunt.bossCharId} 的血量数据`);

  const growth = boss.charGrowthId !== undefined ? dataset.charGrowth?.[String(boss.charGrowthId)] : undefined;
  const levelTable = growth ? dataset.charLevels?.[String(growth.charLevelGroupId)] : undefined;
  const row1 = levelTable?.['1'];
  const baseHp = Math.trunc(boss.healthValue * (1 + (row1?.health ?? 0)));

  const up = hunt.levelUp;
  const healthRate = up?.[0] ?? 0;
  const healthSlope = up?.[1] ?? 0;
  let stage = 1;
  if (hunt.stage3Level !== undefined && level > hunt.stage3Level) stage = hunt.stage3Ratio ?? 1;
  else if (hunt.stage2Level !== undefined && level > hunt.stage2Level) stage = hunt.stage2Ratio ?? 1;

  const mult = 1 + (level - 1) * (healthRate * 0.01) * Math.pow(level, healthSlope) * stage;
  const scaled = threeSignificantHp(Math.round(baseHp * mult));
  const add = hunt.levelAdds?.[String(level)]?.[0] ?? 0;
  return scaled + add;
}

/** 某只魔兽可选等级范围（1..maxLevel） */
export function huntMaxLevel(hunt: HuntEntry): number {
  return hunt.maxLevel && hunt.maxLevel > 0 ? hunt.maxLevel : 30;
}

/**
 * 魔兽追踪者的战斗规则默认配置（不再让用户手填）：
 * - SP 上限：battleDefault.spMaxCount = 20（全局规则：每场战斗 SP 上限 20）
 * - 起始/每回合增长：取 hunts[].spStart / spTurn
 * - 回合数：固定 10（第 11 回合进入「死亡时间」，battleDefault.deathTimeStartTurnPvE = 11）
 * - 普攻回 1 SP（游戏规则：普攻/推推回 1 SP）
 */
export function defaultHuntConfig(dataset: HuntDataset, hunt: HuntEntry): BattleConfig & {
  enemyElement?: number;
  bossPartCount?: number;
  bossParts?: Array<{ grid: number; weakDmg?: number }>;
} {
  const deathTurn = dataset.battleDefault['deathTimeStartTurnPvE'] ?? 11;
  const boss = dataset.chars.find((c) => c.id === hunt.bossCharId);
  const rows = dataset.bossPartRows?.[`h${hunt.partsGroupId}`] ?? [];
  const parts = dataset.bossParts?.[`h${hunt.partsGroupId}`] ?? rows;
  return {
    rounds: Math.max(1, deathTurn - 1),
    spStart: hunt.spStart ?? dataset.battleDefault['spStartPvECount'] ?? 15,
    spTurn: hunt.spTurn ?? 5,
    spCap: dataset.battleDefault['spMaxCount'] ?? 20,
    basicSpGain: 1,
    enemyElement: boss?.element,
    bossPartCount: parts.length > 0 ? parts.length : 1,
    bossParts: rows.map((r) => ({ grid: r.grid, weakDmg: r.weakDmg })),
  };
}
