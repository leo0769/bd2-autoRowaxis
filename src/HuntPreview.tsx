import { useEffect, useMemo, useState } from 'react';
import { huntDisplayName, loadHuntDataset, summarizeHunt } from './data/dataset';
import type { HuntDataset } from './data/types';

export default function HuntPreview() {
  const [ds, setDs] = useState<HuntDataset | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    loadHuntDataset()
      .then((data) => {
        if (alive) setDs(data);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  const hunts = useMemo(() => {
    if (!ds) return [];
    const q = query.trim().toLowerCase();
    return ds.hunts
      .map((h) => ({ hunt: h, name: huntDisplayName(h, ds), summary: summarizeHunt(h, ds) }))
      .filter(({ hunt, name }) => !q || name.toLowerCase().includes(q) || String(hunt.id) === q);
  }, [ds, query]);

  return (
    <section className="panel">
      <h2>
        4. 魔兽追踪者 · 数据预览{' '}
        {ds && (
          <span className="tag muted">
            data v{ds.meta.gameVersion} · {ds.hunts.length} 个魔兽
          </span>
        )}
      </h2>
      <p className="muted small">
        来自本项目自建数据子集（<code>public/dataset/{ds?.meta.gameVersion ?? '…'}.json</code>），包含首领、部位、编队与规则常量；
        这里先确认数据打通，排轴引擎（Phase 2）下一步接入。
      </p>
      {error && <div className="error">加载数据集失败：{error}</div>}
      {!ds && !error && <p className="muted">正在加载数据子集…</p>}
      {ds && (
        <>
          <div className="row">
            <input
              className="search"
              placeholder="按首领名或编号筛选（如 暗食 / 1）…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span className="muted small">
              规则常量：初始 SP {ds.battleDefault['spStartPvECount']} · 上限 {ds.battleDefault['spMaxCount']} · 连锁 +
              {Math.round((ds.battleDefault['chainDamageValue'] ?? 0) * 100)}%/层（上限 {ds.battleDefault['chainMaxCount']} 层）
            </span>
          </div>
          <div className="hunt-grid">
            {hunts.map(({ hunt, name, summary }) => {
              const parts = ds.bossParts[`h${hunt.partsGroupId}`] ?? [];
              return (
                <div key={hunt.id} className="hunt-card">
                  <div className="hunt-head">
                    <span className="hunt-id">#{hunt.id}</span>
                    <span className="hunt-name">{name}</span>
                    <span className="tag">SP {summary.spStart} / 每回合 +{summary.spTurn}</span>
                    {summary.fixCriticalChain !== undefined && summary.fixCriticalChain > 0 && (
                      <span className="tag">固定连锁 {summary.fixCriticalChain}</span>
                    )}
                  </div>
                  <div className="muted small">
                    部位 {summary.parts} 个（{parts.map((p) => p.name).join(' / ')}）
                    {summary.stage2Level !== undefined && ` · 阶段阈值 Lv.${summary.stage2Level}/${summary.stage3Level ?? '-'}`}
                    {hunt.maxLevel !== undefined && ` · 上限 Lv.${hunt.maxLevel}`}
                  </div>
                </div>
              );
            })}
          </div>
          {hunts.length === 0 && <p className="muted">没有匹配的魔兽。</p>}
        </>
      )}
    </section>
  );
}
