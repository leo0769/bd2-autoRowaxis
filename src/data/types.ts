/** 魔兽追踪者数据子集的类型（对应 scripts/build-dataset.mjs 的输出） */

export interface HuntEntry {
  /** 等级血量/伤害追加：[levelHealthAdd, levelDamageAdd]（新魔兽按等级给出） */
  levelAdds?: Record<string, [number, number]>;
  id: number;
  packId?: number;
  deckId: number;
  partsGroupId: number;
  bossCharId: number;
  icon?: string;
  maxLevel?: number;
  levelUp?: number[];
  stage2Level?: number;
  stage2Ratio?: number;
  stage3Level?: number;
  stage3Ratio?: number;
  spStart?: number;
  spTurn?: number;
  fixCriticalChain?: number;
}

export interface BossPart {
  costumeId: number;
  charId: number;
  name: string;
  nameTextId?: number;
  weak: boolean;
  body: number;
  icon?: string;
}

export interface BossPartRow {
  id: number;
  grid: number;
  type: number;
  parentCharId: number;
  costumeId: number;
  conditionId?: number;
  priority?: number;
  turnType?: number;
  weakDmg?: number;
}

export interface DatasetChar {
  id: number;
  uniqueCharId?: number;
  name?: string;
  element?: number;
  defaultCostumeId?: number;
  criticalChanceValue?: number;
  criticalDamageRateValue?: number;
  healthValue?: number;
  physicalPowerValue?: number;
  magicPowerValue?: number;
  physicalDefenseValue?: number;
  magicDefenseValue?: number;
  elementPowerValue?: number;
  elementDefenseValue?: number;
  grade?: number;
  growthgrade?: number;
  charGrowthId?: number;
  talentId?: number;
}

export interface DatasetCostume {
  id: number;
  name?: string;
  useUniqueCharId?: number;
  skillGroupId?: number;
  maxLevel?: number;
  growthGroupId?: number;
  designId?: number;
  attackRangeCount?: number;
  spAttackAddCount?: number;
}

export interface CharGrowthRow {
  id: number;
  charLevelGroupId: number;
  maxLevel?: number;
}

export interface CharLevelRow {
  id: number;
  groupId?: number;
  health?: number;
  physicalPower?: number;
  magicPower?: number;
  [key: string]: number | string | undefined;
}

export interface HuntDeck {
  id: number;
  charId: number[];
  costumeId: number[];
  costumeId2?: number[];
  level: number[];
  position: number[];
  sequence: number[];
  healthRate?: number;
  damageRate?: number;
  deathTimeStartTurnPvE?: number;
}

export interface HuntDatasetMeta {
  schemaVersion: number;
  gameVersion: string;
  dataVersion: string;
  builtAt: string;
  scope: string;
  note?: string;
}

export interface BurstEntry {
  id?: number;
  spReqCount?: number;
  modifyValue?: number[];
  valueType?: number[];
  burstBuff?: number[];
  burstText?: number[];
}

export interface HuntDataset {
  meta: HuntDatasetMeta;
  battleDefault: Record<string, number>;
  costumeBursts?: Record<string, Record<string, BurstEntry>>;
  chars: DatasetChar[];
  costumes: DatasetCostume[];
  skills: Record<string, unknown>;
  buffs: Record<string, unknown>;
  hunts: HuntEntry[];
  charGrowth: Record<string, CharGrowthRow>;
  charLevels: Record<string, Record<string, CharLevelRow>>;
  bossParts: Record<string, BossPart[]>;
  bossPartRows: Record<string, BossPartRow[]>;
  decks: Record<string, HuntDeck>;
  texts: { cn?: Record<string, Record<string, string>> };
  stats: Record<string, number>;
  validation: { errors: string[]; warnings: string[] };
}

export interface DatasetIndex {
  latest: string;
  files: string[];
  builtAt: string;
  scope: string;
}
