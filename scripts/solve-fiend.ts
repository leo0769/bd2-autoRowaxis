/**
 * 魔兽追踪者自动排轴 CLI（v0 估算模型）
 *
 * 用法:
 *   npx tsx scripts/solve-fiend.ts <box.json> [huntId=1] [rounds=10] [spCap=30] [beam=40]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseGameKeeRoster } from '../src/box/gamekee';
import type { DatasetIndex, HuntDataset, HuntEntry } from '../src/data/types';
import { buildAllUnits, type UnitDef } from '../src/engine/units';
import { solveHunt } from '../src/engine/solver';

const args = process.argv.slice(2);
if (args.length < 1) {
  console.error('用法: npx tsx scripts/solve-fiend.ts <box.json> [huntId=1] [rounds=10] [spCap=30] [beam=40]');
  process.exit(2);
}
const boxPath = resolve(args[0]!);
const huntId = Number(args[1] ?? 1);
const rounds = Number(args[2] ?? 10);
const spCap = Number(args[3] ?? 30);
const beamWidth = Number(args[4] ?? 40);

const index = JSON.parse(readFileSync('public/dataset/index.json', 'utf8')) as DatasetIndex;
const ds = JSON.parse(readFileSync(`public/dataset/${index.latest}.json`, 'utf8')) as HuntDataset;
const box = parseGameKeeRoster(readFileSync(boxPath, 'utf8'));

const hunt: HuntEntry | undefined = ds.hunts.find((h) => h.id === huntId);
if (!hunt) {
  console.error(`找不到魔兽 #${huntId}（可用 1..${ds.hunts.length}）`);
  process.exit(2);
}
const boss = ds.chars.find((c) => c.id === hunt.bossCharId);
const bossName = boss?.name ?? `首领 ${hunt.bossCharId}`;

const allUnits = buildAllUnits(box.characters, ds);
const solved = solveHunt(allUnits, {
  rounds,
  spStart: hunt.spStart ?? 20,
  spTurn: hunt.spTurn ?? 5,
  spCap,
  beamWidth,
  teamSize: 5,
});

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (a: number, b: number) => (b > 0 ? `${(((a - b) / b) * 100).toFixed(1)}%` : '—');

const describe = (u: UnitDef) => {
  const skills = [...u.skills].filter((s) => s.isDamage).sort((a, b) => b.damage - a.damage).slice(0, 2);
  return skills
    .map((s) => `${s.costumeName}+${s.level}(${s.sp}SP/CD${s.cooldown}→${fmt(s.damage)})`)
    .join(' / ');
};

console.log(`== 魔兽追踪者 #${hunt.id} ${bossName} · 数据 v${ds.meta.gameVersion} · 模型 v0 估算 ==`);
console.log(`SP: 起始 ${hunt.spStart ?? 20} / 每回合 +${hunt.spTurn ?? 5} / 上限 ${spCap} · 回合数 ${rounds} · beam ${beamWidth}`);
console.log(`解析 box: ${box.characters.length} 角色（来源 ${box.source}，warnings ${box.warnings.length}）`);
console.log('\n[队伍]');
for (const u of solved.team) {
  console.log(
    `  ${u.name}（${u.element}·${u.attackType === 'physical' ? '物理' : '魔法'}）单段 ${fmt(u.damagePerHit)} · 普攻 ${fmt(u.basic.damage)} · 候选: ${describe(u)}`,
  );
}

console.log('\n[结果]');
console.log(`  求解器(beam)  : ${fmt(solved.result.totalDamage)}`);
console.log(`  贪心基线      : ${fmt(solved.baselines.greedy)}（求解器 ${pct(solved.result.totalDamage, solved.baselines.greedy)}）`);
console.log(`  纯普攻基线    : ${fmt(solved.baselines.basicOnly)}（求解器 ${pct(solved.result.totalDamage, solved.baselines.basicOnly)}）`);
console.log(`  约束错误      : ${solved.result.errors.length} · 评估节点 ${solved.nodesEvaluated}`);

console.log('\n[逐回合轴]');
for (const rd of solved.result.rounds) {
  console.log(`T${rd.round}  SP ${rd.spStart}→${rd.spEnd}  本轮 ${fmt(rd.roundDamage)}  累计 ${fmt(rd.totalDamage)}`);
  console.log(
    '    ' +
      rd.actions
        .map((a) => `${a.unitName}:${a.label}${a.kind === 'skill' ? `(${a.spCost}SP)` : ''} ${fmt(a.damage)}`)
        .join(' | '),
  );
}

console.log('\n[角色伤害占比]');
const total = solved.result.totalDamage || 1;
solved.team.forEach((u, i) => {
  const d = solved.result.unitDamage[i] ?? 0;
  console.log(`  ${u.name}: ${fmt(d)} (${((d / total) * 100).toFixed(1)}%)`);
});
