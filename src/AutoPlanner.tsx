import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Box } from './box/types';
import { huntDisplayName, loadHuntDataset } from './data/dataset';
import type { HuntDataset } from './data/types';
import { defaultHuntConfig, computeBossHp, huntMaxLevel } from './engine/boss';
import { buildAllUnits } from './engine/units';
import { solveMultiTeam, type MultiTeamResult } from './engine/solver';
import type { BattleConfig } from './engine/battle';

function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function fmtBig(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} 万亿`;
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`;
  return fmt(n);
}

interface RunResult {
  huntId: number;
  level: number;
  cfg: BattleConfig;
  bossHp: number;
  multi: MultiTeamResult;
}

export default function AutoPlanner({ box }: { box: Box | null }) {
  const [ds, setDs] = useState<HuntDataset | null>(null);
  const [dsError, setDsError] = useState('');
  const [huntId, setHuntId] = useState<number>(79);
  const [level, setLevel] = useState<number>(1);
  const [teamCount, setTeamCount] = useState<number>(1);
  const [result, setResult] = useState<RunResult | null>(null);
  const [activeTeam, setActiveTeam] = useState<number>(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadHuntDataset()
      .then((data) => {
        if (!alive) return;
        setDs(data);
        const last = data.hunts[data.hunts.length - 1];
        if (last) setHuntId(last.id);
      })
      .catch((e: unknown) => {
        if (alive) setDsError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  const hunt = useMemo(() => ds?.hunts.find((h) => h.id === huntId), [ds, huntId]);
  const maxLevel = hunt ? huntMaxLevel(hunt) : 1;
  const safeLevel = Math.min(Math.max(1, level), maxLevel);
  const bossHpPreview = useMemo(() => {
    if (!ds || !hunt) return null;
    try {
      return computeBossHp(ds, hunt, safeLevel);
    } catch {
      return null;
    }
  }, [ds, hunt, safeLevel]);

  const run = () => {
    if (!ds || !box || !hunt) return;
    setBusy(true);
    setError('');
    try {
      const cfg = defaultHuntConfig(ds, hunt);
      const bossHp = computeBossHp(ds, hunt, safeLevel);
      const units = buildAllUnits(box.characters, ds);
      const multi = solveMultiTeam(units, { ...cfg, teamCount, teamSize: 5, beamWidth: 40 });
      setResult({ huntId: hunt.id, level: safeLevel, cfg, bossHp, multi });
      setActiveTeam(0);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const activeSolved = result?.multi.teams[activeTeam];
  const killed = result ? result.multi.totalDamage >= result.bossHp : false;
  // 找到首次达到 Boss 血量的队伍/回合
  let killAt: { team: number; round: number } | null = null;
  if (result && killed) {
    outer: for (let t = 0; t < result.multi.teams.length; t++) {
      for (const rd of result.multi.teams[t]!.result.rounds) {
        if ((result.multi.cumulativeDamage[t - 1] ?? 0) + rd.totalDamage >= result.bossHp) {
          // rd.totalDamage 为该队内累计伤害，cumulativeDamage[t-1] 为前面队伍累计，相加即全局累计
          killAt = { team: t, round: rd.round };
          break outer;
        }
      }
    }
  }

  return (
    <section className="panel">
      <h2>
        5. 魔兽追踪者 · 自动排轴 / 测伤（v0 估算）{' '}
        {ds && <span className="tag muted">数据 v{ds.meta.gameVersion}</span>}
      </h2>
      <p className="muted small">
        选「魔兽 + 等级」即可：Boss 血量按客户端等级公式计算，自动选队并排出逐回合轴（攻击顺序 1~5、技能/普攻、SP、伤害）。
        规则常量来自数据表：<b>SP 上限 {ds?.battleDefault['spMaxCount'] ?? 20}</b>、<b>回合数{' '}
          {(ds?.battleDefault['deathTimeStartTurnPvE'] ?? 11) - 1}</b>（第 {ds?.battleDefault['deathTimeStartTurnPvE'] ?? 11}{' '}
        回合进入死亡时间）、每队起始 SP / 每回合增长取该魔兽配置、普攻回 1 SP。
        <b> v0 为估算模型</b>：只算直接伤害，未建模爆发、buff/debuff、连锁、站位命中、首领机制与阵亡。
      </p>
      {dsError && <div className="error">数据集加载失败：{dsError}</div>}
      {!box && <p className="muted">先在上面导入 box（JSON），再来这里自动排轴。</p>}
      {ds && box && (
        <>
          <div className="row">
            <label className="small muted">
              魔兽{' '}
              <select value={huntId} onChange={(e) => { setHuntId(Number(e.target.value)); setLevel(1); setResult(null); }}>
                {ds.hunts.map((h) => (
                  <option key={h.id} value={h.id}>
                    #{h.id} {huntDisplayName(h, ds)}
                  </option>
                ))}
              </select>
            </label>
            <label className="small muted">
              等级{' '}
              <select value={safeLevel} onChange={(e) => { setLevel(Number(e.target.value)); setResult(null); }}>
                {Array.from({ length: maxLevel }, (_, i) => i + 1).map((lv) => (
                  <option key={lv} value={lv}>
                    Lv.{lv}
                  </option>
                ))}
              </select>
            </label>
            <label className="small muted">
              队伍数{' '}
              <select value={teamCount} onChange={(e) => { setTeamCount(Number(e.target.value)); setResult(null); }}>
                <option value={1}>1 队</option>
                <option value={2}>2 队</option>
                <option value={3}>3 队</option>
              </select>
            </label>
            <button className="btn primary" disabled={busy} onClick={run}>
              {busy ? '计算中…' : '自动排轴并测伤'}
            </button>
            {bossHpPreview !== null && (
              <span className="chip">
                Boss Lv.{safeLevel} 血量 <b>{fmtBig(bossHpPreview)}</b>（{fmt(bossHpPreview)}）
              </span>
            )}
          </div>
          {error && <div className="error">排轴失败：{error}</div>}

          {result && activeSolved && (
            <>
              <div className="chips">
                <span className={`chip ${killed ? 'chip-ok' : 'chip-warn'}`}>
                  {killed
                    ? `可击杀${killAt ? `：第 ${killAt.team + 1} 队 T${killAt.round}` : ''}`
                    : `未击杀：剩余 ${(((result.bossHp - result.multi.totalDamage) / result.bossHp) * 100).toFixed(1)}%`}
                </span>
                <span className="chip">
                  总伤害（{result.multi.teams.length} 队合计） <b>{fmtBig(result.multi.totalDamage)}</b>（{fmt(result.multi.totalDamage)}）
                </span>
                <span className="chip">Boss 血量 <b>{fmtBig(result.bossHp)}</b></span>
                <span className="chip">
                  贪心基线 <b>{fmt(result.multi.teams.reduce((a, t) => a + t.baselines.greedy, 0))}</b>
                </span>
                <span className="chip">
                  纯普攻基线 <b>{fmt(result.multi.teams.reduce((a, t) => a + t.baselines.basicOnly, 0))}</b>
                </span>
                <span className="chip">约束错误 <b>{result.multi.teams.reduce((a, t) => a + t.result.errors.length, 0)}</b></span>
              </div>

              <div className="team-tabs">
                {result.multi.teams.map((t, i) => (
                  <button
                    key={i}
                    className={`team-tab ${i === activeTeam ? 'active' : ''}`}
                    onClick={() => setActiveTeam(i)}
                  >
                    队伍 {i + 1} · {fmt(t.result.totalDamage)}
                  </button>
                ))}
              </div>
              {result.multi.teams.length > 1 && (
                <p className="muted small">
                  多队 v0 近似：按 1→2→3 队顺序、队员互不重复，每队独立结算 SP/冷却并各打 {result.cfg.rounds} 回合；未建模换队限制、场上残留领域/增益与阵亡。
                </p>
              )}

              <div className="axis-scroll">
                <div className="axis-grid" style={{ gridTemplateColumns: `132px repeat(${activeSolved.team.length}, minmax(128px, 1fr))` }}>
                  {/* 表头：出手顺序 */}
                  <div className="axis-corner muted small">回合 / 出手顺序 →</div>
                  {activeSolved.team.map((u, i) => (
                    <div key={`${u.roleId}-${u.name}`} className="axis-col-head">
                      <div className="order-badge">{i + 1}</div>
                      <div className="unit-name">{u.name}</div>
                      <div className="muted small">
                        {u.element} · {u.attackType === 'physical' ? '物理' : '魔法'} · 单段 {fmtBig(u.damagePerHit)}
                      </div>
                    </div>
                  ))}

                  {activeSolved.result.rounds.map((rd) => {
                    const byUnit = new Map<number, (typeof rd.actions)[number]>();
                    for (const a of rd.actions) byUnit.set(a.unit, a);
                    return (
                      <FragmentRow key={rd.round}>
                        <div className="axis-round-head">
                          <div className="round-no">T{rd.round}</div>
                          <div className="mono small">
                            SP {rd.spStart}→{rd.spEnd}
                          </div>
                          <div className="small">本轮 {fmtBig(rd.roundDamage)}</div>
                          <div className="muted small">累计 {fmtBig(rd.totalDamage)}</div>
                        </div>
                        {activeSolved.team.map((_, i) => {
                          const a = byUnit.get(i);
                          if (!a) {
                            return (
                              <div key={i} className="axis-cell idle">
                                <span className="muted small">—</span>
                              </div>
                            );
                          }
                          const isSkill = a.kind === 'skill';
                          return (
                            <div key={i} className={`axis-cell ${a.kind}`} title={`${a.unitName} ${a.label} 伤害 ${Math.round(a.damage)}`}>
                              <div className="cell-tags">
                                <span className={`act-badge ${isSkill ? 'skill' : a.kind === 'basic' ? 'basic' : 'invalid'}`}>
                                  {isSkill ? '技能' : a.kind === 'basic' ? '普攻' : '非法'}
                                </span>
                                <span className="burst-badge" title="v0 未建模爆发">爆 {a.burst}</span>
                              </div>
                              <div className="cell-label">{isSkill ? a.label : a.kind === 'basic' ? '普攻' : a.label}</div>
                              <div className="cell-meta mono">
                                {isSkill ? `${a.spCost}SP` : a.kind === 'basic' ? `+${a.spDelta}SP` : ''} · {fmtBig(a.damage)}
                              </div>
                            </div>
                          );
                        })}
                      </FragmentRow>
                    );
                  })}
                </div>
              </div>

              <p className="muted small">
                读法：列 = 出手顺序（1→5），行 = 回合；<span className="act-badge skill">技能</span> 显示服装名与突破等级，
                <span className="act-badge basic">普攻</span> 回 1 SP；每行左侧是回合号、SP 起止、本轮/累计伤害。
                「爆 0」表示 v0 未使用爆发（爆发系统尚未建模）。
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
