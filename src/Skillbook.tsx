import { useEffect, useMemo, useState } from 'react';

interface SkillEffect {
  kind: string;
  label: string;
}

interface SkillbookEntry {
  costumeId: number;
  costumeName: string;
  charName: string;
  skillName: string;
  desc: string;
  sp: number;
  cooldown: number;
  hits: number;
  damageType: string;
  coefPerHit: number;
  totalCoef: number;
  tags: string[];
  effects: SkillEffect[];
}

interface SkillbookFile {
  meta: { gameVersion: string; count: number };
  costumes: SkillbookEntry[];
}

export default function Skillbook() {
  const [book, setBook] = useState<SkillbookFile | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('全部');

  useEffect(() => {
    let alive = true;
    fetch('/dataset/skillbook.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<SkillbookFile>;
      })
      .then((data) => {
        if (alive) setBook(data);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  const allTags = useMemo(() => {
    if (!book) return [] as string[];
    const s = new Set<string>();
    for (const c of book.costumes) for (const t of c.tags) s.add(t);
    return ['全部', ...Array.from(s)];
  }, [book]);

  const rows = useMemo(() => {
    if (!book) return [] as SkillbookEntry[];
    const q = query.trim().toLowerCase();
    return book.costumes.filter((c) => {
      if (tag !== '全部' && !c.tags.includes(tag)) return false;
      if (!q) return true;
      return (
        c.costumeName.toLowerCase().includes(q) ||
        c.charName.toLowerCase().includes(q) ||
        c.skillName.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [book, query, tag]);

  return (
    <section className="panel">
      <h2>
        6. 服装技能图鉴 · 定位标签{' '}
        {book && (
          <span className="tag muted">
            {book.costumes.length} 套服装 · 数据 v{book.meta.gameVersion}
          </span>
        )}
      </h2>
      <p className="muted small">
        从原始数据表解析：SP / 冷却 / 段数 / 每段系数 / 效果（增益、暴击、易伤、SP 充能、领域、连锁等）与定位标签，
        用于「按技能配合组队」而不是按战力堆人。数据文件 <code>public/dataset/skillbook.json</code>，说明见{' '}
        <code>docs/07-skill-and-mechanics.md</code>。
      </p>
      {error && <div className="error">技能图鉴加载失败：{error}</div>}
      {!book && !error && <p className="muted">正在加载技能图鉴…</p>}
      {book && (
        <>
          <div className="row">
            <input
              className="search"
              placeholder="搜索角色 / 服装 / 技能名 / 标签（如 海伦娜、暴击拐、领域、SP 充能）…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select value={tag} onChange={(e) => setTag(e.target.value)}>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <span className="muted small">{rows.length} 条</span>
          </div>
          <div className="skillbook-list">
            {rows.map((c) => (
              <div key={c.costumeId} className="skill-row">
                <div className="skill-head">
                  <b>{c.costumeName}</b>
                  <span className="muted">{c.charName}</span>
                  <span className="mono muted">#{c.costumeId}</span>
                  <span className="tag">SP {c.sp}</span>
                  <span className="tag">CD {c.cooldown}</span>
                  {c.totalCoef > 0 && (
                    <span className="tag accent">
                      {c.damageType || '伤害'} {Math.round(c.totalCoef * 100)}%{c.hits > 1 ? `（${c.hits}段×${Math.round(c.coefPerHit * 100)}%）` : ''}
                    </span>
                  )}
                  {c.tags.map((t) => (
                    <span key={t} className={`tag ${t === '输出' ? 'muted' : 'accent'}`}>
                      {t}
                    </span>
                  ))}
                </div>
                <div className="small">
                  <span className="muted">{c.skillName}</span>
                  {c.effects.length > 0 && <> · {c.effects.map((e) => e.label).join('；')}</>}
                </div>
              </div>
            ))}
          </div>
          {rows.length === 0 && <p className="muted">没有匹配的服装。</p>}
        </>
      )}
    </section>
  );
}
