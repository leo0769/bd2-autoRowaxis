import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { huntDisplayName, summarizeHunt } from './dataset';
import type { DatasetIndex, HuntDataset } from './types';

function loadCommittedDataset(): HuntDataset {
  const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
  return JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
}

describe('committed fiend-hunt dataset', () => {
  const ds = loadCommittedDataset();

  it('meta 与统计自洽', () => {
    expect(ds.meta.schemaVersion).toBe(1);
    expect(ds.meta.scope).toBe('fiend-hunt');
    expect(ds.stats.hunts).toBe(ds.hunts.length);
    expect(ds.stats.decks).toBe(Object.keys(ds.decks).length);
    expect(ds.stats.bossParts).toBe(Object.keys(ds.bossParts).length);
    expect(ds.validation.errors).toEqual([]);
  });

  it('battleDefault 含核心规则常量', () => {
    expect(ds.battleDefault['spStartPvECount']).toBe(15);
    expect(ds.battleDefault['spMaxCount']).toBe(20);
    expect(ds.battleDefault['chainDamageValue']).toBeGreaterThan(0);
  });

  it('79 个魔兽：hunt → deck / bossChar / bossParts 外键完整', () => {
    expect(ds.hunts.length).toBe(79);
    const charIds = new Set(ds.chars.map((c) => c.id));
    const costumeIds = new Set(ds.costumes.map((c) => c.id));
    for (const h of ds.hunts) {
      expect(ds.decks[String(h.deckId)], `deck of hunt ${h.id}`).toBeDefined();
      expect(charIds.has(h.bossCharId), `bossChar of hunt ${h.id}`).toBe(true);
      const parts = ds.bossParts[`h${h.partsGroupId}`];
      expect(parts && parts.length > 0, `bossParts of hunt ${h.id}`).toBe(true);
      const deck = ds.decks[String(h.deckId)]!;
      expect(deck.position.length).toBe(deck.costumeId.length);
      expect(deck.sequence.length).toBe(deck.costumeId.length);
      for (const cid of deck.costumeId) {
        expect(costumeIds.has(cid), `costume ${cid} in hunt ${h.id} deck`).toBe(true);
      }
    }
  });

  it('hunt 展示辅助：名称与摘要', () => {
    const h = ds.hunts[0]!;
    expect(huntDisplayName(h, ds)).not.toMatch(/^首领/);
    const s = summarizeHunt(h, ds);
    expect(s.spStart).toBeGreaterThan(0);
    expect(s.spTurn).toBeGreaterThan(0);
    expect(s.parts).toBeGreaterThan(0);
  });
});
