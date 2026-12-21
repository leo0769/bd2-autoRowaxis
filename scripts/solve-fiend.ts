/**
 * 魔兽追踪者自动排轴 / 测伤 CLI（v1 配合模型：定位分队 + 增益/易伤/领域/SP 充能）
 *
 * 用法:
 *   npm run solve -- <box.json> [huntId=80] [level=1] [beam=16]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseGameKeeRoster } from '../src/box/gamekee';
import type { DatasetIndex, HuntDataset, HuntEntry } from '../src/data/types';
import { computeBossHp, defaultHuntConfig, huntMaxLevel } from '../src/engine/boss';
import { solveFiendAutoMain } from '../src/engine/v1/solver';

const args = process.argv.slice(2);
if (args.length < 1) {
  console.error('用法: npm run solve -- <box.json> [huntId=80] [level=1] [beam=16]');
  process.exit(2);
}
const boxPath = resolve(args[0]!);
const huntId = Number(args[1] ?? 80); // 缺省：当前最新一期魔兽（#80 光属性）
const level = Number(args[2] ?? 1);
const beamWidth = Number(args[3] ?? 16);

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
const cfg = defaultHuntConfig(ds, hunt);
const bossHp = computeBossHp(ds, hunt, level);
const boss = ds.chars.find((c) => c.id === hunt.bossCharId);
const bossName = boss?.name ?? `首领 ${hunt.bossCharId}`;

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const big = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)}万亿` : n >= 1e8 ? `${(n / 1e8).toFixed(2)}亿` : n >= 1e4 ? `${(n / 1e4).toFixed(1)}万` : fmt(n));
const ROLE: Record<string, string> = { setup: '垫队', main: '主队', cleanup: '补伤' };

const t0 = Date.now();
const res = solveFiendAutoMain(box.characters, ds, { ...cfg, beamWidth, enemyElement: boss?.element });
const ms = Date.now() - t0;

console.log(`== 魔兽追踪者 #${hunt.id} ${bossName}（属性 ${boss?.element ?? '?'}） · Lv.${level}/${maxLevel} · 数据 v${ds.meta.gameVersion} · 模型 v1.4 估算 ==`);
console.log(`规则: 全局 ${cfg.rounds} 回合 · SP 起始 ${cfg.spStart} / 每回合 +${cfg.spTurn} / 上限 ${cfg.spCap} · 普攻 +${cfg.basicSpGain ?? 1} SP · 求解 ${ms}ms`);
console.log(`Boss 血量: ${fmt(bossHp)}（${big(bossHp)}） · box: ${box.characters.length} 角色 · 主 C: ${res.mainDpsName}（${res.mainDamageType === 'physical' ? '物理' : '魔法'}）`);
console.log('主 C 候选实测: ' + res.candidates.map((c) => `${c.name}=${big(c.teamTotal)}`).join(' ｜ '));

for (let i = 0; i < res.teams.length; i++) {
  const t = res.teams[i]!;
  console.log(`\n[${i + 1} 队 · ${ROLE[t.role]}] 伤害 ${fmt(res.teamDamage[i] ?? 0)}（${big(res.teamDamage[i] ?? 0)}） 出场回合: ${res.teamRounds[i]!.join(',') || '未出场'}`);
  console.log('  出手顺序: ' + t.units.map((u, j) => `${j + 1}.${u.name}`).join('  '));
}

const killed = res.totalDamage >= bossHp;
let killRound: number | null = null;
for (const rd of res.rounds) if (rd.totalDamage >= bossHp) { killRound = rd.round; break; }
console.log(
  `\n结论: ${killed ? `可击杀（T${killRound}）` : `未击杀（剩余 ${(((bossHp - res.totalDamage) / bossHp) * 100).toFixed(1)}%）`} · 总伤害 ${fmt(res.totalDamage)}（${big(res.totalDamage)}）`,
);

console.log('\n[全局回合轴]');
for (const rd of res.rounds) {
  console.log(`T${rd.round} [${rd.teamIdx + 1}队·${ROLE[rd.teamRole]}] SP ${rd.spStart}→${rd.spEnd} 本轮 ${fmt(rd.roundDamage)} 累计 ${fmt(rd.totalDamage)}`);
  console.log(
    '   ' +
      rd.actions
        .map((a) => `${a.unitName}:${a.kind === 'skill' ? a.label : '普攻'} ${big(a.damage)}${a.effectSummary ? `【${a.effectSummary}】` : ''}`)
        .join(' | '),
  );
}
