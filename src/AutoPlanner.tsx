import { useEffect, useMemo, useState } from 'react';
import type { Box } from './box/types';
import { huntDisplayName, loadHuntDataset } from './data/dataset';
import type { HuntDataset } from './data/types';
import { buildAllUnits } from './engine/units';
import { solveHunt, type SolvedAxis } from './engine/solver';

function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export default function AutoPlanner({ box }: { box: Box | null }) {
  const [ds, setDs] = useState<HuntDataset | null>(null);
  const [dsError, setDsError] = useState('');
  const [huntId, setHuntId] = useState<number>(79);
  const [rounds, setRounds] = useState<number>(10);
  const [spCap, setSpCap] = useState<number>(30);
  const [solved, setSolved] = useState<SolvedAxis | null>(null);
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

  const run = () => {
    if (!ds || !box || !hunt) return;
    setBusy(true);
    setError('');
    try {
      const units = buildAllUnits(box.characters, ds);
      const res = solveHunt(units, {
        rounds,
        spStart: hunt.spStart ?? 20,
        spTurn: hunt.spTurn ?? 5,
        spCap,
        teamSize: 5,
        beamWidth: 40,
      });
      setSolved(res);
    } catch (e) {
      setSolved(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>
        5. 魔兽追踪者 · 自动排轴（v0 估算）{' '}
        {ds && <span className="tag muted">数据 v{ds.meta.gameVersion}</span>}
      </h2>
      <p className="muted small">
        基于当前导入的 box 选 5 人、按伤害/SP/冷却用 Beam Search 排出逐回合轴。v0 模型只计直接伤害（攻击 × 技能倍率 × 段数 × 暴击期望 × 属性加成），
        不含 buff/debuff、首领机制、护盾与站位命中，数值仅用于比较方案，不等同实战伤害。
      </p>
      {dsError && <div className="error">数据集加载失败：{dsError}</div>}
      {!box && <p className="muted">先在上面导入 box（JSON），再来这里自动排轴。</p>}
      {ds && box && (
        <>
          <div className="row">
            <select value={huntId} onChange={(e) => setHuntId(Number(e.target.value))}>
              {ds.hunts.map((h) => (
                <option key={h.id} value={h.id}>
                  #{h.id} {huntDisplayName(h, ds)}
                </option>
              ))}
            </select>
            <label className="small muted">
              回合数{' '}
              <input
                className="num-input"
                type="number"
                min={1}
                max={30}
                value={rounds}
                onChange={(e) => setRounds(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
              />
            </label>
            <label className="small muted">
              SP 上限{' '}
              <input
                className="num-input"
                type="number"
                min={10}
                max={99}
                value={spCap}
                onChange={(e) => setSpCap(Math.max(10, Math.min(99, Number(e.target.value) || 30)))}
              />
            </label>
            <button className="btn primary" disabled={busy} onClick={run}>
              {busy ? '计算中…' : '自动排轴'}
            </button>
          </div>
          {error && <div className="error">排轴失败：{error}</div>}
          {solved && (
            <>
              <div className="chips">
                <span className="chip">求解器 <b>{fmt(solved.result.totalDamage)}</b></span>
                <span className="chip">贪心 <b>{fmt(solved.baselines.greedy)}</b></span>
                <span className="chip">纯普攻 <b>{fmt(solved.baselines.basicOnly)}</b></span>
                <span className="chip">约束错误 <b>{solved.result.errors.length}</b></span>
              </div>
              <div className="solved-team">
                {solved.team.map((u) => {
                  const top = [...u.skills].filter((s) => s.isDamage).sort((a, b) => b.damage - a.damage).slice(0, 2);
                  return (
                    <span key={u.roleId + u.name} className="tag">
                      {u.name}（{u.element}·单段 {fmt(u.damagePerHit)}）: {top.map((s) => `${s.costumeName}+${s.level} ${s.sp}SP/伤害${fmt(s.damage)}`).join(' / ')}
                    </span>
                  );
                })}
              </div>
              <table className="mini-table axis-table">
                <thead>
                  <tr>
                    <th>回合</th>
                    <th>SP 起始→结束</th>
                    <th>动作</th>
                    <th>本轮伤害</th>
                    <th>累计</th>
                  </tr>
                </thead>
                <tbody>
                  {solved.result.rounds.map((rd) => (
                    <tr key={rd.round}>
                      <td>T{rd.round}</td>
                      <td className="mono">
                        {rd.spStart}→{rd.spEnd}
                      </td>
                      <td>
                        {rd.actions
                          .map((a) => `${a.unitName}:${a.label}${a.kind === 'skill' ? `(${a.spCost}SP)` : ''} ${fmt(a.damage)}`)
                          .join(' ｜ ')}
                      </td>
                      <td>{fmt(rd.roundDamage)}</td>
                      <td>{fmt(rd.totalDamage)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </section>
  );
}
