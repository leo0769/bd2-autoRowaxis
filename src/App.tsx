import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { BoxParseError, parseGameKeeRoster, summarizeBox } from './box/gamekee';
import type { Box, BoxCharacter } from './box/types';
import { SLOT_NAMES } from './box/types';
import sampleRole from '../samples/gamekee-roster.sample.json';
import HuntPreview from './HuntPreview';
import AutoPlanner from './AutoPlanner';
import Skillbook from './Skillbook';

const STAT_LABELS: Array<[keyof BoxCharacter['stats'], string]> = [
  ['physicalDamage', '攻击力'],
  ['magicDamage', '魔法力'],
  ['health', '生命力'],
  ['criticalChance', '暴击率'],
  ['criticalDamage', '暴击伤害'],
  ['elementDamage', '属性伤害'],
  ['elementResistance', '属性抵抗'],
];

function pct(v: number | undefined): string {
  if (v === undefined) return '—';
  return `${(v * 100).toFixed(1)}%`;
}

function numOrDash(v: number | undefined, digits = 0): string {
  if (v === undefined) return '—';
  return digits > 0 ? v.toFixed(digits) : String(Math.round(v));
}

function levelPips(level: number): string {
  const n = Math.max(0, Math.min(5, level));
  return '●'.repeat(n) + '○'.repeat(5 - n);
}

function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function CharacterCard({ ch }: { ch: BoxCharacter }) {
  return (
    <details className="char-card">
      <summary>
        <span className="char-name">{ch.name}</span>
        <span className="tag">{ch.element ?? '—'}</span>
        <span className="tag">{ch.position || '未标注'}</span>
        {ch.level !== undefined && <span className="tag">Lv.{ch.level}</span>}
        <span className="tag muted">
          服装 {ch.costumes.length} · 装备 {ch.equipments.length}
        </span>
        {(ch.awake.isAwake || ch.awake.imprintLevels.some((v) => v > 0)) && (
          <span className="tag accent">觉醒</span>
        )}
      </summary>
      <div className="char-body">
        <div className="stats-row">
          {STAT_LABELS.map(([key, label]) => {
            const v = ch.stats[key];
            const isPct = ['criticalChance', 'criticalDamage', 'elementDamage', 'elementResistance'].includes(key);
            return (
              <div key={key} className="stat">
                <span className="stat-label">{label}</span>
                <span className="stat-value">{isPct ? pct(v) : numOrDash(v, ch.level !== undefined && v !== undefined && v < 10 ? 2 : 0)}</span>
              </div>
            );
          })}
        </div>

        {ch.costumes.length > 0 && (
          <table className="mini-table">
            <thead>
              <tr>
                <th>服装</th>
                <th>id</th>
                <th>突破</th>
                <th>潜能 / 技能潜能</th>
              </tr>
            </thead>
            <tbody>
              {ch.costumes.map((c) => (
                <tr key={`${c.costumeId}-${c.name}`}>
                  <td>{c.name}</td>
                  <td className="mono">{c.costumeId}</td>
                  <td>
                    <span className="pips">+{c.level}</span> <span className="pips-dots">{levelPips(c.level)}</span>
                  </td>
                  <td>
                    {c.potentialNum} / {c.skillPotentialNum}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {ch.equipments.length > 0 && (
          <ul className="equip-list">
            {ch.equipments.map((eq, i) => (
              <li key={`${eq.id}-${i}`}>
                <span className="tag">{SLOT_NAMES[eq.slotType] ?? `槽位${eq.slotType}`}</span>
                <span>{eq.name ?? `装备 ${eq.id}`}</span>
                <span className="muted">
                  {[...eq.main, ...eq.sub, ...eq.private]
                    .map(
                      (o) =>
                        `${o.statType}:${o.isPercent ? `${(o.value * 100).toFixed(2)}%` : o.value}`,
                    )
                    .join(' / ') || '无词条'}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="meta muted">
          <span>刻印：{ch.awake.imprintLevels.join(' / ') || '0 / 0 / 0'}</span>
          <span>练度值：{ch.proficiency ?? '—'}</span>
          <span>roleId：{ch.roleId}</span>
        </div>
      </div>
    </details>
  );
}

export default function App() {
  const [box, setBox] = useState<Box | null>(null);
  const [error, setError] = useState<string>('');
  const [text, setText] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [element, setElement] = useState<string>('全部');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = (input: unknown) => {
    try {
      const parsed = parseGameKeeRoster(input);
      setBox(parsed);
      setError('');
      setQuery('');
      setElement('全部');
    } catch (e) {
      setBox(null);
      setError(e instanceof BoxParseError ? e.message : `解析失败：${String(e)}`);
    }
  };

  const onFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setText(content);
    load(content);
    ev.target.value = '';
  };

  const summary = useMemo(() => (box ? summarizeBox(box) : null), [box]);

  const elements = useMemo(() => {
    if (!box) return [] as string[];
    return Array.from(new Set(box.characters.map((c) => c.element ?? '未知')));
  }, [box]);

  const filtered = useMemo(() => {
    if (!box) return [] as BoxCharacter[];
    const q = query.trim().toLowerCase();
    return box.characters.filter((c) => {
      if (element !== '全部' && (c.element ?? '未知') !== element) return false;
      if (!q) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      return c.costumes.some((co) => co.name.toLowerCase().includes(q));
    });
  }, [box, query, element]);

  return (
    <div className="app">
      <header className="hero">
        <h1>bd2-autoRowaxis</h1>
        <p className="sub">
          棕色尘埃 2 · 按 box 的 PVE 排轴工具 <span className="tag accent">Phase 1 · Box 导入</span>
        </p>
        <p className="muted small">
          当前玩法：魔兽追踪者（先行） · 数据来源：GameKee 练度导出 JSON（只在本机浏览器解析，不上传任何数据）
        </p>
      </header>

      <section className="panel">
        <h2>1. 导入 box</h2>
        <p className="muted small">
          保存 GameKee 练度接口返回（<code>myRoleList</code>，形如 <code>{'{ code, msg, data: [...] }'}</code>）为 <code>.json</code> 后选择文件，或直接粘贴 JSON。
        </p>
        <div className="row">
          <button className="btn primary" onClick={() => fileRef.current?.click()}>
            选择 JSON 文件
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json,text/plain" hidden onChange={onFile} />
          <button
            className="btn"
            onClick={() =>
              load({
                code: 0,
                msg: '成功',
                data: [sampleRole],
              })
            }
          >
            载入脱敏示例
          </button>
          <button className="btn" disabled={!text.trim()} onClick={() => load(text)}>
            解析下方文本
          </button>
          {box && (
            <button
              className="btn"
              onClick={() => downloadJson(`box-${new Date().toISOString().slice(0, 10)}.json`, box)}
            >
              导出规范化 box
            </button>
          )}
        </div>
        <textarea
          className="paste"
          placeholder={'在此粘贴 GameKee myRoleList 响应 JSON（例如 {"code":0,"msg":"成功","data":[ ... ]}）'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
        />
        <details className="guide">
          <summary>怎么从 GameKee 拿到这段 JSON？</summary>
          <ol>
            <li>
              登录 GameKee，打开自己的练度页：
              <code>https://www.gamekee.com/user/zs/index/你的uid.html</code>
            </li>
            <li>
              按 <code>F12</code> 打开控制台（Console），粘贴下面代码并回车（首次可能要先输入{' '}
              <code>allow pasting</code>）：
              <pre>{`(async () => {
  const token = decodeURIComponent((document.cookie.match(/(?:^|;\\s*)userToken=([^;]+)/) || [])[1] || '');
  const res = await fetch('/v1/protected/userBindGameUser/myRoleList', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'game-alias': 'zsca2',
      'Lang': 'zh-cn', 'device-num': '1', 'Access-Token': token },
    body: '{}', credentials: 'include',
  });
  const text = await res.text();
  copy(text);
  console.log('已复制 box JSON，长度', text.length);
})();`}</pre>
            </li>
            <li>
              看到「已复制 box JSON」后，把剪贴板内容粘贴到上面的文本框 → 点「解析下方文本」；或存成{' '}
              <code>box.json</code> 后用「选择 JSON 文件」。
            </li>
          </ol>
          <p className="muted small">
            不用控制台也行：F12 → Network → 筛 Fetch/XHR → 刷新练度页 → 找 <code>myRoleList</code> → 响应右键复制。详见仓库{' '}
            <code>docs/06-box-import-guide.md</code>。
          </p>
        </details>
        {error && <div className="error">解析失败：{error}</div>}
      </section>

      {box && summary && (
        <>
          <section className="panel">
            <h2>2. 概览</h2>
            <div className="chips">
              <span className="chip">角色 <b>{summary.characters}</b></span>
              <span className="chip">服装 <b>{summary.costumes}</b></span>
              <span className="chip">满破(+5) <b>{summary.fullBroken}</b></span>
              <span className="chip">高破(+3及以上) <b>{summary.highBroken}</b></span>
              <span className="chip">有觉醒/刻印 <b>{summary.awakeCharacters}</b></span>
              <span className="chip">装备 <b>{summary.equipments}</b></span>
            </div>
            <div className="level-bar">
              {[0, 1, 2, 3, 4, 5].map((lv) => (
                <span key={lv} className="chip soft">
                  +{lv}: {summary.costumesByLevel[lv] ?? 0}
                </span>
              ))}
            </div>
            {box.warnings.length > 0 && (
              <p className="warn">有 {box.warnings.length} 条记录被跳过：{box.warnings.slice(0, 3).join('；')}</p>
            )}
          </section>

          <section className="panel">
            <h2>3. 角色与服装（{filtered.length} / {box.characters.length}）</h2>
            <div className="row">
              <input
                className="search"
                placeholder="搜索角色名或服装名…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select value={element} onChange={(e) => setElement(e.target.value)}>
                <option value="全部">全部属性</option>
                {elements.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
              </select>
            </div>
            <div className="char-grid">
              {filtered.map((ch) => (
                <CharacterCard key={`${ch.roleRecordId ?? ch.roleId}-${ch.name}`} ch={ch} />
              ))}
            </div>
            {filtered.length === 0 && <p className="muted">没有匹配的角色。</p>}
          </section>
        </>
      )}

      <AutoPlanner box={box} />
      <Skillbook />
      <HuntPreview />

      <footer className="muted small footer">
        非官方工具，与游戏开发商/发行商无关 · 所有数据在本地浏览器处理，不上传服务器 ·
        详见仓库 docs/ 目录
      </footer>
    </div>
  );
}
