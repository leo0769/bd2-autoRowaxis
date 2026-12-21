import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Box } from './box/types';
import { huntDisplayName, loadHuntDataset } from './data/dataset';
import type { HuntDataset } from './data/types';
import { defaultHuntConfig, computeBossHp, huntMaxLevel } from './engine/boss';
import { solveFiendAutoMain, type AutoSolveResult } from './engine/v1/solver';

function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
function fmtBig(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} 万亿`;
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`;
  return fmt(n);
}

const ROLE_LABEL: Record<string, string> = { setup: '垫队', main: '主队', cleanup: '补伤' };

interface RunResult {
  huntId: number;
  level: number;
  bossHp: number;
  res: AutoSolveResult;
}

export default function AutoPlanner({ box }: { box: Box | null }) {
  const [ds, setDs] = useState<HuntDataset | null>(null);
  const [dsError, setDsError] = useState('');
  const [huntId, setHuntId] = useState<number>(79);
  const [level, setLevel] = useState<number>(1);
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
      const boss = ds.chars.find((c) => c.id === hunt.bossCharId);
      const res = solveFiendAutoMain(box.characters, ds, { ...cfg, beamWidth: 16, enemyElement: boss?.element });
      setResult({ huntId: hunt.id, level: safeLevel, bossHp, res });
      setActiveTeam(0);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const res = result?.res;
  const killed = res && result ? res.totalDamage >= result.bossHp : false;
  let killRound: number | null = null;
  if (res && result && killed) {
    for (const rd of res.rounds) {
      if (rd.totalDamage >= result.bossHp) {
        killRound = rd.round;
        break;
      }
    }
  }

  const activeTeamDef = res?.teams[activeTeam];
  const activeRounds = res ? res.rounds.filter((rd) => rd.teamIdx === activeTeam) : [];

  return (
    <section className="panel">
      <h2>
        5. 魔兽追踪者 · 自动排轴 / 测伤（v1 配合模型）{' '}
        {ds && <span className="tag muted">数据 v{ds.meta.gameVersion}</span>}
      </h2>
      <p className="muted small">
        选「魔兽 + 等级」即可：按<b>角色定位</b>自动分 3 队——<b>1 队垫队</b>（领域 / 易伤 / SP 充能）→ <b>2 队主队</b>（主 C +
        攻击/暴击/暴伤/增伤拐，拐在前、主 C 最后出手）→ <b>3 队补伤</b>；Beam Search 决定每回合动作与何时换队，并把增益/易伤/领域/SP 充能/普攻回 SP 计入伤害。
        规则：SP 上限 {ds?.battleDefault['spMaxCount'] ?? 20}、全局 {(ds?.battleDefault['deathTimeStartTurnPvE'] ?? 11) - 1} 回合（第{' '}
        {ds?.battleDefault['deathTimeStartTurnPvE'] ?? 11} 回合死亡时间）。<b>仍为估算模型</b>：未建模站位命中、连锁、持续伤害、爆发、Boss 机制与阵亡。
      </p>
      {dsError && <div className="error">数据集加载失败：{dsError}</div>}
      {!box && <p className="muted">先在上面导入 box（JSON），再来这里自动排轴。</p>}
      {ds && box && (
        <>
          <div className="row">
            <label className="small muted">
              魔兽{' '}
              <select
                value={huntId}
                onChange={(e) => {
                  setHuntId(Number(e.target.value));
                  setLevel(1);
                  setResult(null);
                }}
              >
                {ds.hunts.map((h) => (
                  <option key={h.id} value={h.id}>
                    #{h.id} {huntDisplayName(h, ds)}
                  </option>
                ))}
              </select>
            </label>
            <label className="small muted">
              等级{' '}
              <select
                value={safeLevel}
                onChange={(e) => {
                  setLevel(Number(e.target.value));
                  setResult(null);
                }}
              >
                {Array.from({ length: maxLevel }, (_, i) => i + 1).map((lv) => (
                  <option key={lv} value={lv}>
                    Lv.{lv}
                  </option>
                ))}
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

          {res && result && activeTeamDef && (
            <>
              <div className="chips">
                <span className={`chip ${killed ? 'chip-ok' : 'chip-warn'}`}>
                  {killed ? `可击杀：T${killRound}` : `未击杀：剩余 ${(((result.bossHp - res.totalDamage) / result.bossHp) * 100).toFixed(1)}%`}
                </span>
                <span className="chip">
                  总伤害 <b>{fmtBig(res.totalDamage)}</b>（{fmt(res.totalDamage)}）
                </span>
                <span className="chip">Boss 血量 <b>{fmtBig(result.bossHp)}</b></span>
                <span className="chip">主 C <b>{res.mainDpsName}</b>（{res.mainDamageType === 'physical' ? '物理' : '魔法'}）</span>
                {res.teams.map((t, i) => (
                  <span key={i} className="chip soft">
                    {ROLE_LABEL[t.role] ?? t.role}: {fmt(res.teamDamage[i] ?? 0)}
                  </span>
                ))}
              </div>

              <div className="flow-line small">
                回合走向：
                {groupRounds(res.rounds).map((g, i) => (
                  <span key={i} className="flow-step">
                    T{g.from}
                    {g.to > g.from ? `–T${g.to}` : ''} {ROLE_LABEL[g.role] ?? g.role}
                  </span>
                ))}
              </div>

              <div className="team-tabs">
                {res.teams.map((t, i) => (
                  <button key={i} className={`team-tab ${i === activeTeam ? 'active' : ''}`} onClick={() => setActiveTeam(i)}>
                    {i + 1} 队 · {ROLE_LABEL[t.role] ?? t.role} · {fmt(res.teamDamage[i] ?? 0)}
                  </button>
                ))}
              </div>

              {activeRounds.length === 0 ? (
                <p className="muted">
                  该队未出场：在 v1 估算下主队打满 {res.totalRounds} 回合伤害更高（模型未含阵亡/Boss 击杀队伍，接入后补伤队会自动接上）。
                </p>
              ) : (
                <div className="axis-scroll">
                  <div
                    className="axis-grid"
                    style={{ gridTemplateColumns: `132px repeat(${activeTeamDef.units.length}, minmax(140px, 1fr))` }}
                  >
                    <div className="axis-corner muted small">全局回合 / 出手顺序 →</div>
                    {activeTeamDef.units.map((u, i) => (
                      <div key={`${u.roleId}-${u.name}`} className="axis-col-head">
                        <div className="order-badge">{i + 1}</div>
                        <div className="unit-name">{u.name}</div>
                        <div className="muted small">
                          {u.element} · {u.attackType === 'physical' ? '物理' : '魔法'} · 单段 {fmtBig(u.basicDamage)}
                        </div>
                      </div>
                    ))}
                    {activeRounds.map((rd) => {
                      const bySlot = new Map<number, (typeof rd.actions)[number]>();
                      for (const a of rd.actions) bySlot.set(a.slot, a);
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
                          {activeTeamDef.units.map((_, i) => {
                            const a = bySlot.get(i);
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
                                  <span className={`act-badge ${isSkill ? 'skill' : 'basic'}`}>{isSkill ? '技能' : '普攻'}</span>
                                  <span className="burst-badge" title={a.burst ? '本回合开爆发（额外 SP 换倍率）' : '未开爆发'} style={a.burst ? { background: '#ffe8d6', color: '#b35400', borderColor: '#f0b98a' } : undefined}>{a.burst ? '爆' : '爆 0'}</span>
                                </div>
                                <div className="cell-label">{isSkill ? a.label : '普攻'}</div>
                                <div className="cell-meta mono">
                                  {isSkill ? `${a.spCost}SP` : `+${a.spDelta}SP`} · {fmtBig(a.damage)}
                                </div>
                                {a.effectSummary && <div className="cell-effect">{a.effectSummary}</div>}
                              </div>
                            );
                          })}
                        </FragmentRow>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="muted small">
                读法：队伍页签 = 1 队垫队 / 2 队主队 / 3 队补伤；行 = 全局回合（同一场战斗的时间线），列 = 该队出手顺序；格内标注技能/普攻、SP
                变化、伤害与施加的配合效果（增益/易伤/领域/SP 充能/持续伤害/爆发）。
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function groupRounds(rounds: AutoSolveResult['rounds']): Array<{ role: AutoSolveResult['teams'][number]['role']; from: number; to: number }> {
  const out: Array<{ role: AutoSolveResult['teams'][number]['role']; from: number; to: number }> = [];
  for (const r of rounds) {
    const last = out[out.length - 1];
    if (last && last.role === r.teamRole) {
      last.to = r.round;
    } else {
      out.push({ role: r.teamRole, from: r.round, to: r.round });
    }
  }
  return out;
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
