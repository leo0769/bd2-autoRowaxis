import type { DatasetIndex, HuntDataset, HuntEntry } from './types';

let cached: Promise<HuntDataset> | null = null;

/** 浏览器端加载 public/dataset 下最新版本的魔兽追踪者数据子集。 */
export async function loadHuntDataset(baseUrl = ''): Promise<HuntDataset> {
  if (cached) return cached;
  cached = (async () => {
    const indexRes = await fetch(`${baseUrl}/dataset/index.json`, { cache: 'no-cache' });
    if (!indexRes.ok) throw new Error(`读取 dataset/index.json 失败（HTTP ${indexRes.status}）`);
    const index = (await indexRes.json()) as DatasetIndex;
    const dataRes = await fetch(`${baseUrl}/dataset/${index.latest}.json`, { cache: 'no-cache' });
    if (!dataRes.ok) throw new Error(`读取 dataset/${index.latest}.json 失败（HTTP ${dataRes.status}）`);
    const data = (await dataRes.json()) as HuntDataset;
    if (data?.meta?.schemaVersion !== 1) {
      throw new Error(`不支持的数据集版本：${String(data?.meta?.schemaVersion)}`);
    }
    return data;
  })();
  return cached;
}

export function resetHuntDatasetCache(): void {
  cached = null;
}

export function huntDisplayName(hunt: HuntEntry, dataset: HuntDataset): string {
  const boss = dataset.chars.find((c) => c.id === hunt.bossCharId);
  return boss?.name ?? `首领 ${hunt.bossCharId}`;
}

export interface HuntSummary {
  spStart: number;
  spTurn: number;
  parts: number;
  stage2Level?: number;
  stage3Level?: number;
  fixCriticalChain?: number;
}

/** 从 hunts + bossParts + battleDefault 提取列表展示所需的摘要信息。 */
export function summarizeHunt(hunt: HuntEntry, dataset: HuntDataset): HuntSummary {
  const parts = dataset.bossParts[`h${hunt.partsGroupId}`]?.length ?? 0;
  return {
    spStart: hunt.spStart ?? dataset.battleDefault['spStartPvECount'] ?? 15,
    spTurn: hunt.spTurn ?? 5,
    parts,
    stage2Level: hunt.stage2Level,
    stage3Level: hunt.stage3Level,
    fixCriticalChain: hunt.fixCriticalChain,
  };
}
