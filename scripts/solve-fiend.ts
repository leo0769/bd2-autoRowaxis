/**
 * 魔兽追踪者自动排轴 / 测伤 CLI（v0 估算模型）
 *
 * 用法:
 *   npm run solve -- <box.json> [huntId=79] [level=1] [teamCount=1] [beam=40]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseGameKeeRoster } from '../src/box/gamekee';
import type { DatasetIndex, HuntDataset, HuntEntry } from '../src/data/types';
import { buildAllUnits } from '../src/engine/units';
import { computeBossHp, defaultHuntConfig, huntMaxLevel } from '../src/engine/boss';
import { solveMultiTeam } from '../src/engine/solver';

const args = process.argv.slice(2);
if (args.length < 1) {
  console.error('用法: npm run solve -- <box.json> [huntId=79] [level=1] [teamCount=1] [beam=40]');
  process.exit(2);
}
const boxPath = resolve(args[0]!);
const huntId = Number(args[1] ?? 79);
const level = Number(args[2] ?? 1);
const teamCount = Number(args[3] ?? 1);
const beamWidth = Number(args[4] ?? 40);

const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
const ds = JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
const box = parseGameKeeRoster(readFileSync(boxPath, 'utf8'));

const hunt: HuntEntry | undefined = ds.hunts.find((h) => h.id === huntId);
if (!hunt) {
  console.error(`找不到魔兽 #${huntId}`);
  process.exit(2);
}
const maxLevel = huntMaxLevel(hunt);
if (!Number.isInteger(level) || level < 1 || level > maxLevel) {
  console.error(`等级需为 1..${maxLevel}`);
  process.exit(2);
}
const boss = ds.chars.find((c) => c.id === hunt.bossCharId);
const bossName = boss?.name ?? `首领 ${hunt.bossCharId}`;
const cfg = defaultHuntConfig(ds, hunt);
const bossHp = computeBossHp(ds, hunt, level);

const units = buildAllUnits(box.characters, ds);
const multi = solveMultiTeam(units, { ...cfg, teamCount, teamSize: 5, beamWidth });

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const big = (n: number) => {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`;
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return fmt(n);
};

console.log(`== 魔兽追踪者 #${hunt.id} ${bossName} · Lv.${level}/${maxLevel} · 数据 v${ds.meta.gameVersion} · 模型 v0 估算 ==`);
console.log(
  `规则: 每队 ${cfg.rounds} 回合（第 ${(ds.battleDefault['deathTimeStartTurnPvE'] ?? 11)} 回合死亡时间） · SP 起始 ${cfg.spStart} / 每回合 +${cfg.spTurn} / 上限 ${cfg.spCap} · 普攻 +${cfg.basicSpGain ?? 0} SP`,
);
console.log(`Boss 血量: ${fmt(bossHp)}（${big(bossHp)}） · 解析 box: ${box.characters.length} 角色`);

const total = multi.totalDamage;
const killed = total >= bossHp;
let killAt: { team: number; round: number; damage: number } | null = null;
if (killed) {
  let before = 0;
  outer: for (let t = 0; t < multi.teams.length; t++) {
    for (const rd of multi.teams[t]!.result.rounds) {
      if (before + rd.roundDamage >= bossHp) {
        killAt = { team: t + 1, round: rd.round, damage: bossHp - before };
        break outer;
      }
      before += rd.roundDamage;
    }
  }
}
console.log(
  killed
    ? `结论: 可击杀（第 ${killAt?.team} 队 T${killAt?.round}） · 总伤害 ${fmt(total)}（${big(total)}）≈ 血量 ${((total / bossHp) * 100).toFixed(1)}%`
    : `结论: 未击杀 · 总伤害 ${fmt(total)}（${big(total)}） · 剩余 ${fmt(bossHp - total)}（${(((bossHp - total) / bossHp) * 100).toFixed(1)}%）`,
);
console.log(
  `基线: 贪心 ${fmt(multi.teams.reduce((a, t) => a + t.baselines.greedy, 0))} · 纯普攻 ${fmt(multi.teams.reduce((a, t) => a + t.baselines.basicOnly, 0))} · 约束错误 ${multi.teams.reduce((a, t) => a + t.result.errors.length, 0)}`,
);

for (let t = 0; t < multi.teams.length; t++) {
  const st = multi.teams[t]!;
  console.log(`\n[队伍 ${t + 1}] 伤害 ${fmt(st.result.totalDamage)}（${big(st.result.totalDamage)}）`);
  console.log('  出手顺序: ' + st.team.map((u, i) => `${i + 1}.${u.name}(${u.element}/${u.attackType === 'physical' ? '物' : '魔'})`).join('  '));
  for (const rd of st.result.rounds) {
    const cells = st.team.map((_, i) => {
      const a = rd.actions.find((x) => x.unit === i);
      if (!a) return '—';
      if (a.kind === 'skill') return `技·${a.label}(${a.spCost}SP) ${big(a.damage)}`;
      if (a.kind === 'basic') return `普攻(+${a.spDelta}SP) ${big(a.damage)}`;
      return `⚠${a.label}`;
    });
    console.log(`  T${rd.round}  SP ${rd.spStart}→${rd.spEnd}  本轮 ${fmt(rd.roundDamage)}  累计 ${fmt(rd.totalDamage)}`);
    console.log('     ' + cells.join(' ｜ '));
  }
}
