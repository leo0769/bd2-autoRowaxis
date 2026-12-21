/** 内部 Box 模型（与数据源解耦；GameKee / 手动 / 其它来源统一转成它） */

export interface BoxCostume {
  /** 游戏数据表 costumes.id（GameKee 的 costumeList[].id / designId 与之一致） */
  costumeId: number;
  designId?: number;
  name: string;
  /** GameKee 字典 name_code，如 "593531-2"（内容 id-皮肤序号） */
  nameCode?: string;
  /** 突破等级 0..5（+0..+5） */
  level: number;
  /** 潜能数量（GameKee 只给数量，不给点亮的节点） */
  potentialNum: number;
  skillPotentialNum: number;
  useChar?: number;
  icon?: string;
}

export interface BoxEquipmentOption {
  statType: number;
  value: number;
  isPercent: boolean;
}

export interface BoxEquipment {
  id: number;
  name?: string;
  /** 0..4（GameKee slotType） */
  slotType: number;
  grade?: number;
  level?: number;
  main: BoxEquipmentOption[];
  sub: BoxEquipmentOption[];
  private: BoxEquipmentOption[];
}

export interface BoxStats {
  health?: number;
  physicalDamage?: number;
  magicDamage?: number;
  physicalDefense?: number;
  magicDefense?: number;
  criticalChance?: number;
  criticalDamage?: number;
  elementDamage?: number;
  elementResistance?: number;
}

export interface BoxCharacter {
  /** 来源平台的记录 id（GameKee Role.id，用于查询详情） */
  roleRecordId?: number;
  /** GameKee role_id（与游戏数据表 chars.id 的对应关系见 docs/03 映射说明） */
  roleId: number;
  name: string;
  element?: string;
  position?: string;
  level?: number;
  grade?: number;
  growthGrade?: number;
  awake: {
    imprintLevels: [number, number, number];
    isAwake: boolean;
  };
  costumes: BoxCostume[];
  equipments: BoxEquipment[];
  stats: BoxStats;
  /** 练度值（GameKee proficiency） */
  proficiency?: number;
}

export interface Box {
  schemaVersion: 1;
  source: 'gamekee-myRoleList' | 'manual' | 'imported';
  exportedAt: string;
  gameUid?: string;
  characters: BoxCharacter[];
  warnings: string[];
}

export const COSTUME_MAX_LEVEL = 5;
export const SLOT_NAMES = ['武器', '盔甲', '头盔', '饰品', '手套'] as const;
