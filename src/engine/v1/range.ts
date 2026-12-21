/**
 * 技能攻击范围形状（移植自参考实现 BD2-PyFlow targeting.range_indices）：
 * 3×4 棋盘（0..11，行优先，3 列），kind = attackRange（0..36），count = attackRangeCount。
 */
export function rangeIndices(main: number, kind: number, count: number): number[] {
  if (main < 0 || main >= 12 || count < 0) return [main];
  const result: number[] = [main];
  const column = main % 3;
  const add = (rowDelta: number, colDelta: number) => {
    const row = Math.floor(main / 3) + rowDelta;
    const col = column + colDelta;
    if (row >= 0 && row < 4 && col >= 0 && col < 3) result.push(row * 3 + col);
  };
  const raw = (index: number) => {
    if (index >= 0 && index < 12) result.push(index);
  };
  const rowOffsets = (rowDelta: number, radius: number, omitMain = true, omitCenter = false) => {
    const row = Math.floor(main / 3) + rowDelta;
    if (row < 0 || row >= 4) return;
    for (let colDelta = -radius; colDelta <= radius; colDelta++) {
      const index = row * 3 + column + colDelta;
      if (column + colDelta < 0 || column + colDelta >= 3) continue;
      if (omitMain && index === main) continue;
      if (omitCenter && colDelta === 0) continue;
      raw(index);
    }
  };

  if (kind === 6) {
    for (let i = 0; i < 12; i++) if (i !== main) result.push(i);
  } else if (kind === 12) {
    for (const [r, c] of [
      [0, 1], [0, -1], [1, 0], [-1, 0], [1, -1], [1, 1], [-1, -1], [-1, 1],
    ] as const) add(r, c);
  } else if (kind === 25) {
    for (let row = 0; row <= count; row++)
      for (let col = -count; col <= count; col++) if (row || col) add(row, col);
  } else if (kind === 14 || kind === 15) {
    add(1, kind === 14 ? -1 : 1);
    for (let index = 0; index < count; index++) {
      const candidate = main + (2 - index) * 3;
      if (candidate < 12) raw(candidate);
    }
  } else if (kind === 16) {
    for (const sign of [-1, 1]) for (let d = 1; d <= count; d++) add(d, sign * d);
  } else if (kind === 17 || kind === 18) {
    add(1, 0);
    add(0, kind === 17 ? -1 : 1);
  } else if (kind === 19) {
    for (let row = 1; row <= count; row++) rowOffsets(row, row);
  } else if (kind === 21) {
    for (let row = 0; row <= count; row++) rowOffsets(row, count - row);
    for (let row = 1; row <= count; row++) rowOffsets(-row, count - row);
  } else if (kind === 22) {
    for (const row of [0, 1, 2, -1, -2]) rowOffsets(row, 1);
  } else if (kind === 23 || kind === 24) {
    const sign = kind === 23 ? 1 : -1;
    for (let d = 1; d <= count; d++) add(d, sign * d);
    for (let d = 1; d <= count; d++) add(-d, -sign * d);
  } else if (kind === 26) {
    for (const row of [0, -1]) rowOffsets(row, count, true, true);
  } else if (kind === 27) {
    result.length = 0;
    for (let d = 0; d < count; d++) {
      const cols = d === 0 ? [0] : [-d, d];
      for (const cd of cols) {
        if (column + cd < 0 || column + cd >= 3) continue;
        for (let row = Math.floor(main / 3); row < 4; row++) raw(row * 3 + column + cd);
      }
    }
  } else if (kind === 28) {
    result.length = 0;
    for (let i = 0; i < 12; i += 2) result.push(i);
  } else if (kind === 29) {
    for (let row = 0; row < count + 2; row++) rowOffsets(row, count);
  } else if (kind === 30) {
    for (const [r, c] of [[1, -1], [1, 1], [-1, -1], [-1, 1]] as const) add(r, c);
    for (let index = 0; index < Math.max(1, count); index++) {
      const distance = 2 - index;
      let cand = main + distance;
      if (cand < main + 3 - column) raw(cand);
      cand = main - distance;
      if (cand >= main - column) raw(cand);
      cand = main - 3 * distance;
      if (cand >= 0) raw(cand);
    }
  } else if (kind === 31) {
    for (let row = 1; row <= (count === 1 ? 3 : 4); row++) {
      if (row % 2 === 0) add(row, 0);
      else {
        add(row, -1);
        add(row, 1);
      }
      if (count === 2 && row % 2 === 0) {
        add(row, -2);
        add(row, 2);
      }
    }
  } else if (kind === 32) {
    for (let d = 1; d <= count; d++) {
      for (const [r, c] of [[d, -d], [d, d], [-d, -d], [-d, d]] as const) add(r, c);
    }
    for (let d = 1; d <= count; d++) {
      add(d, 0);
      add(-d, 0);
    }
  } else if (kind === 33) {
    for (let row = 0; row <= count * 2; row++) rowOffsets(row, count - Math.abs(count - row));
  } else if (kind === 34) {
    for (const d of [1, 2]) {
      add(0, d);
      add(0, -d);
    }
    for (const [r, c] of [[1, -1], [1, 1], [-1, -1], [-1, 1]] as const) add(r, c);
  } else if (kind === 35) {
    add(1, 0);
    for (const row of [2, 3]) {
      add(row, 0);
      add(row, -1);
      add(row, 1);
    }
  } else if (kind === 36) {
    for (const col of [0, -1, 1]) add(1, col);
    for (const row of [2, 3]) for (const col of [0, -2, 2]) add(row, col);
  } else if (kind === 20) {
    // 客户端无 case 20
  } else if (kind === 13) {
    for (let d = 1; d <= count; d++) {
      add(d, 0);
      add(0, d);
      add(0, -d);
      if (d === 2) {
        add(1, 1);
        add(1, -1);
      }
    }
  } else {
    const maxD = kind === 4 ? Math.max(1, count) : count;
    for (let d = 1; d <= maxD; d++) {
      const offsets: Record<number, Array<[number, number]>> = {
        0: [],
        1: [[d, 0]],
        2: [[0, d], [0, -d]],
        3: [[d, 0], [-d, 0]],
        4: [[0, d], [0, -d], [d, 0], [-d, 0]],
        5: [[d, -d], [d, d], [-d, -d], [-d, d]],
        7: [[0, -d]],
        8: [[0, d]],
        9: [[d, -d]],
        10: [[d, d]],
        11: [[-d, 0]],
      };
      for (const [r, c] of offsets[kind] ?? []) add(r, c);
    }
  }
  return result;
}

export interface BossPartCell {
  grid: number;
  weakDmg?: number;
}

/**
 * 技能命中 Boss 部位的总倍率（所有可能站位里取最优）：
 * 每个被命中的部位都吃一次该段伤害；弱点部位（weakDmg>0）按 1+weakDmg 倍（客户端新表 weakDmg=1 → 2 倍）。
 */
export function skillPartWeight(
  boss: BossPartCell[] | undefined,
  kind: number | undefined,
  count: number | undefined,
): number {
  if (!boss || boss.length === 0 || kind === undefined) return 1;
  const mult = new Map<number, number>();
  for (const b of boss) {
    if (b.grid >= 0 && b.grid < 12) mult.set(b.grid, 1 + (b.weakDmg && b.weakDmg > 0 ? b.weakDmg : 0));
  }
  let best = 0;
  for (let main = 0; main < 12; main++) {
    const cells = rangeIndices(main, kind, count ?? 0);
    const seen = new Set<number>();
    let w = 0;
    for (const c of cells) {
      if (seen.has(c)) continue;
      seen.add(c);
      const v = mult.get(c);
      if (v) w += v;
    }
    if (w > best) best = w;
  }
  return Math.max(1, best);
}
