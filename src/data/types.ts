/** 魔兽追踪者数据子集的类型（对应 scripts/build-dataset.mjs 的输出） */

export interface HuntEntry {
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

export interface HuntDataset {
  meta: HuntDatasetMeta;
  battleDefault: Record<string, number>;
  chars: DatasetChar[];
  costumes: DatasetCostume[];
  skills: Record<string, unknown>;
  buffs: Record<string, unknown>;
  hunts: HuntEntry[];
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
