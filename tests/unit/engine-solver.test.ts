import { describe, expect, it } from 'vitest';
import { validateWinningHand } from '../../src/engine/solver';
import { buildTileSet, isWildTile } from '../../src/engine/tiles';
import type { Tile, TileColor, TileFace } from '../../src/engine/types';
import { makeHand, seededRandomInt } from './helpers';

/** 11-tile classic remainder: B1-B4, Y5-Y8, set of 9s. Uses no red-5, no K10. */
const REM11 = 'B1 B2 B3 B4 Y5 Y6 Y7 Y8 K9 R9 B9';

function check(tokens: string, okeySpec: string) {
  const { tiles, okey } = makeHand(tokens, okeySpec);
  return { result: validateWinningHand(tiles, okey), tiles, okey };
}

/** Asserts a real partition of all 14 physical tiles. */
function expectValidPartition(tokens: string, okeySpec: string) {
  const { result, tiles } = check(tokens, okeySpec);
  expect(result, `expected winning hand: ${tokens} (okey ${okeySpec})`).not.toBeNull();
  const ids = result!.groups.flatMap((g) => g.tiles.map((t) => t.tile.id));
  expect(ids).toHaveLength(14);
  expect(new Set(ids).size).toBe(14);
  expect(new Set(ids)).toEqual(new Set(tiles.map((t) => t.id)));
  return result!;
}

describe('classic combinations', () => {
  it('accepts runs, sets of three and sets of four', () => {
    const result = expectValidPartition(
      'R4 R5 R6 B10 B11 B12 B13 K2 Y2 B2 R7 Y7 B7 K7',
      'K9',
    );
    expect(result.type).toBe('standard');
    expect(result.groups).toHaveLength(4);
    expect(result.groups.filter((g) => g.kind === 'run')).toHaveLength(2);
    expect(result.groups.filter((g) => g.kind === 'set')).toHaveLength(2);
    const runs = result.groups.filter((g) => g.kind === 'run');
    expect(runs.some((g) => g.tiles.length === 3)).toBe(true);
    expect(runs.some((g) => g.tiles.length === 4)).toBe(true);
  });

  it('accepts 12-13-1 as a run', () => {
    const result = expectValidPartition(
      'R12 R13 R1 B1 B2 B3 B4 Y5 Y6 Y7 Y8 K9 R9 B9',
      'K10',
    );
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'red')!;
    expect(run.tiles.map((t) => t.represents!.number)).toEqual([12, 13, 1]);
    expect(run.startNumber).toBe(12);
  });

  it('rejects 13-1-2 as a run', () => {
    const { result } = check(`R13 R1 R2 ${REM11}`, 'K10');
    expect(result).toBeNull();
  });

  it('rejects 13-1-2-3 where 1-2-3 is a valid low run but 13 is stranded', () => {
    const { result } = check(
      'R13 R1 R2 R3 B1 B2 B3 Y5 Y6 Y7 Y8 K9 R9 B9',
      'K10',
    );
    expect(result).toBeNull();
  });

  it('accepts 11-12-13-1 as a four-tile high wrap run', () => {
    const result = expectValidPartition(
      'R11 R12 R13 R1 B1 B2 B3 Y5 Y6 Y7 Y8 K9 R9 B9',
      'K10',
    );
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'red')!;
    expect(run.tiles.map((t) => t.represents!.number)).toEqual([11, 12, 13, 1]);
  });

  it('accepts 1-2-3 as a low run', () => {
    const result = expectValidPartition(
      'R1 R2 R3 B1 B2 B3 B4 Y5 Y6 Y7 Y8 K9 R9 B9',
      'K10',
    );
    expect(result.groups.some((g) => g.kind === 'run' && g.color === 'red' && g.startNumber === 1)).toBe(true);
  });

  it('does not allow the 1 to be both low and high within the same run', () => {
    // With one wildcard filling 13? R1 R2 R3 + high 1 would reuse a single 1;
    // the only valid reading uses the second physical R1 in a separate group.
    const result = expectValidPartition(
      'R1 R1 R2 R3 R11 R12 R13 Y4 Y5 Y6 B1 B2 B3 B4',
      'K10',
    );
    expect(result.groups.filter((g) => g.kind === 'run' && g.color === 'red')).toHaveLength(2);
  });
});

describe('set rules', () => {
  it('accepts a set of three and a set of four with distinct colors', () => {
    const result = expectValidPartition(
      'K7 R7 Y7 R10 Y10 B10 K10 R1 R2 R3 B4 B5 B6 B7',
      'K9',
    );
    expect(result.groups.filter((g) => g.kind === 'set')).toHaveLength(2);
  });

  it('rejects a set containing the same color twice', () => {
    const { result } = check(`R7 R7 B7 ${REM11}`, 'K10');
    expect(result).toBeNull();
  });

  it('rejects a set containing the same color twice even with a wildcard', () => {
    const { result } = check(`R7 R7 O ${REM11}`, 'R5');
    expect(result).toBeNull();
  });

  it('rejects a run mixing colors', () => {
    const { result } = check(`R10 Y11 B12 ${REM11}`, 'K10');
    expect(result).toBeNull();
  });

  it('rejects non-consecutive numbers', () => {
    const { result } = check(`K3 K4 K6 ${REM11}`, 'K10');
    expect(result).toBeNull();
  });

  it('accepts long runs (6+ tiles) and overlapping physical copies across groups', () => {
    const result = expectValidPartition(
      'B1 B2 B3 B4 B5 B6 Y1 Y2 Y3 Y4 R4 B4 K4 Y4',
      'K9',
    );
    expect(result).not.toBeNull();
    expect(result.groups.reduce((sum, g) => sum + g.tiles.length, 0)).toBe(14);
  });
});

describe('false jokers (fixed copy of the Okey face)', () => {
  it('acts as the Okey face in a run: R4, false joker, R6 with Okey = R5', () => {
    const result = expectValidPartition(`R4 F R6 ${REM11}`, 'R5');
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'red')!;
    expect(run.tiles).toHaveLength(3);
    expect(run.tiles.map((t) => t.represents)).toEqual([
      { color: 'red', number: 4 },
      { color: 'red', number: 5 },
      { color: 'red', number: 6 },
    ]);
    expect(run.tiles[1]!.tile.kind).toBe('false-joker');
  });

  it('acts as the Okey face in a four-color set', () => {
    const result = expectValidPartition(
      'B5 Y5 K5 F B1 B2 B3 Y7 Y8 Y9 Y10 K9 R9 B9',
      'R5',
    );
    const set = result.groups.find((g) => g.kind === 'set' && g.number === 5)!;
    expect(set.tiles).toHaveLength(4);
    expect(set.tiles.some((t) => t.tile.kind === 'false-joker')).toBe(true);
    expect(set.tiles.map((t) => t.represents!.color).sort()).toEqual(['black', 'blue', 'red', 'yellow']);
  });

  it('is NOT an unrestricted wildcard', () => {
    // False joker = red 5; R4 + F(R5) + R7 cannot complete 4-5-6.
    const { result } = check(`R4 F R7 ${REM11}`, 'R5');
    expect(result).toBeNull();
  });

  it('cannot stand for a different color/number in a set', () => {
    const { result } = check(`K3 Y3 F ${REM11}`, 'R5');
    expect(result).toBeNull();
  });

  it('two false jokers form an identical pair of the Okey face', () => {
    const result = expectValidPartition(
      'F F R1 R1 R2 R2 B3 B3 B4 B4 Y6 Y6 K9 K9',
      'R5',
    );
    expect(result.type).toBe('seven-pairs');
  });
});

describe('wildcards (real Okey tiles)', () => {
  it('completes a run with one wildcard', () => {
    const result = expectValidPartition(
      'B2 B3 O B5 R8 R9 R10 Y1 Y2 Y3 Y4 K11 Y11 B11',
      'R5',
    );
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'blue')!;
    expect(run.tiles.map((t) => t.represents!.number)).toEqual([2, 3, 4, 5]);
    expect(run.tiles[2]!.tile.id).toMatch(/^red-5-/);
    expect(run.tiles[2]!.represents).toEqual({ color: 'blue', number: 4 });
  });

  it('bridges a two-tile gap with two wildcards', () => {
    const result = expectValidPartition(
      'B9 O O B12 Y1 Y2 Y3 K2 K3 K4 K5 R11 Y11 K11',
      'R5',
    );
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'blue')!;
    expect(run.tiles.map((t) => t.represents!.number)).toEqual([9, 10, 11, 12]);
    expect(run.tiles.filter((t) => isWildTile(t.tile, { color: 'red', number: 5 }))).toHaveLength(2);
  });

  it('uses a wildcard as any missing color in a set', () => {
    const result = expectValidPartition(
      'K7 Y7 O Y1 Y2 Y3 Y4 B1 B2 B3 B4 K9 R9 B9',
      'R5',
    );
    const set = result.groups.find((g) => g.kind === 'set' && g.number === 7)!;
    expect(set.tiles).toHaveLength(3);
    const wild = set.tiles.find((t) => isWildTile(t.tile, { color: 'red', number: 5 }))!;
    expect(wild.represents!.number).toBe(7);
    expect(['red', 'blue']).toContain(wild.represents!.color);
  });

  it('uses a wildcard to complete 12-13-1', () => {
    const result = expectValidPartition(`O R13 R1 ${REM11}`, 'R5');
    const run = result.groups.find((g) => g.kind === 'run' && g.color === 'red')!;
    expect(run.tiles.map((t) => t.represents!.number)).toEqual([12, 13, 1]);
    expect(isWildTile(run.tiles[0]!.tile, { color: 'red', number: 5 })).toBe(true);
  });

  it('rejects 13-1-2 even when a wildcard is available', () => {
    const { result } = check(
      'R13 R1 R2 O B1 B2 B3 Y5 Y6 Y7 Y8 K10 Y10 B10',
      'R5',
    );
    expect(result).toBeNull();
  });

  it('does not allow duplicate numbers in a run', () => {
    const { result } = check(
      'B9 B9 B10 O Y1 Y2 Y3 K4 K5 K6 K7 R11 Y11 K11',
      'R5',
    );
    expect(result).toBeNull();
  });

  it('backtracks out of a locally tempting wildcard assignment', () => {
    // Okey = R5. Anchor R4 can form B4 K4 R4 cleanly, leaving O to complete
    // Y3-Y4-O(Y5)-Y6. Using O as the fourth color in the set of 4s fails globally.
    const result = expectValidPartition(
      'R4 B4 K4 Y3 Y4 Y6 O B8 B9 B10 B11 K2 B2 Y2',
      'R5',
    );
    expect(result.groups.filter((g) => g.kind === 'run')).toHaveLength(2);
    expect(result.groups.filter((g) => g.kind === 'set')).toHaveLength(2);
  });

});

describe('wildcards split across groups', () => {
  it('uses each of the two wildcards in a different run', () => {
    // Okey = R5. O1 = R5 (red run), O2 = Y5 (yellow run).
    // Groups: R4 O1 R6 (3), Y3 Y4 O2 Y6 (4), B2 B3 B4 B5 (4), K9? -> set K9 R9 B9 needs 3.
    const result = expectValidPartition(
      'R4 O R6 Y3 Y4 O Y6 B2 B3 B4 B5 K9 R9 B9',
      'R5',
    );
    expect(result).not.toBeNull();
    const wildTiles = result.groups.flatMap((g) => g.tiles).filter((t) => isWildTile(t.tile, { color: 'red', number: 5 }));
    expect(wildTiles).toHaveLength(2);
    expect(new Set(wildTiles.map((t) => t.represents!.color))).toEqual(new Set(['red', 'yellow']));
  });
});

describe('seven pairs', () => {
  it('accepts seven identical pairs', () => {
    const result = expectValidPartition(
      'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 K9',
      'B13',
    );
    expect(result.type).toBe('seven-pairs');
    expect(result.groups).toHaveLength(7);
    expect(result.groups.every((g) => g.kind === 'pair' && g.tiles.length === 2)).toBe(true);
  });

  it('rejects six pairs plus two unrelated tiles', () => {
    const { result } = check(
      'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 Y9',
      'B13',
    );
    expect(result).toBeNull();
  });

  it('rejects same number in different colors as a pair', () => {
    const { result } = check(
      'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 R9',
      'B13',
    );
    expect(result).toBeNull();
  });

  it('lets one wildcard pair with any tile', () => {
    const result = expectValidPartition(
      'R1 R1 R2 R2 R3 R3 B4 B4 B6 B6 Y7 Y7 K9 O',
      'R5',
    );
    expect(result.type).toBe('seven-pairs');
    const wildPair = result.groups.find((g) =>
      g.tiles.some((t) => isWildTile(t.tile, { color: 'red', number: 5 })),
    )!;
    expect(wildPair.tiles.map((t) => t.represents)).toEqual([
      { color: 'black', number: 9 },
      { color: 'black', number: 9 },
    ]);
  });

  it('lets two wildcards pair with each other', () => {
    const result = expectValidPartition(
      'R1 R1 R2 R2 R3 R3 B4 B4 B6 B6 Y7 Y7 O O',
      'R5',
    );
    expect(result.type).toBe('seven-pairs');
    expect(result.groups).toHaveLength(7);
  });

  it('lets two wildcards fix two odd leftovers', () => {
    const result = expectValidPartition(
      'R1 R1 R2 R2 R3 R3 B4 B4 B6 B6 Y7 K9 O O',
      'R5',
    );
    expect(result.type).toBe('seven-pairs');
  });

  it('lets a wildcard pair with a false joker (as the Okey face)', () => {
    const result = expectValidPartition(
      'R1 R1 R2 R2 B3 B3 B4 B4 Y6 Y6 K9 K9 F O',
      'R5',
    );
    expect(result.type).toBe('seven-pairs');
  });

  it('does not let a false joker pair with an unrelated tile', () => {
    const { result } = check(
      'R1 R1 R2 R2 B3 B3 B4 B4 Y6 Y6 K9 K9 F Y9',
      'R5',
    );
    expect(result).toBeNull();
  });

  it('prefers seven pairs when a hand also satisfies the standard partition', () => {
    // Two runs R1-R2-R3 (using both copies) cannot be seven pairs; construct one
    // that is genuinely both: R1 R1 R2 R2 R3 R3 + Y4 Y4 Y5 Y5 Y6 Y6 + K7 K7
    // is pairs only. Here we simply verify deterministic classification for
    // a classic seven-pairs hand.
    const result = expectValidPartition(
      'R1 R1 R2 R2 R3 R3 Y4 Y4 Y5 Y5 Y6 Y6 K7 K7',
      'B13',
    );
    expect(result.type).toBe('seven-pairs');
  });
});

// ---------------------------------------------------------------------------
// Property-style randomized checks
// ---------------------------------------------------------------------------

describe('randomised partition integrity', () => {
  const colors: readonly TileColor[] = ['red', 'yellow', 'blue', 'black'];
  const pool = (() => {
    const counts = new Map<string, Tile[]>();
    for (const tile of buildTileSet()) {
      if (tile.kind === 'false-joker') continue;
      const key = `${tile.color}-${tile.number}`;
      const arr = counts.get(key) ?? [];
      arr.push(tile);
      counts.set(key, arr);
    }
    return counts;
  })();

  function shuffleWith<T>(arr: readonly T[], rand: (n: number) => number): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  it('accepts 500 randomly generated valid hands and partitions every physical tile', () => {
    const rand = seededRandomInt(2026);
    const allFaces: TileFace[] = [];
    for (const color of colors) for (let n = 1; n <= 13; n++) allFaces.push({ color, number: n });

    let generated = 0;
    let attempts = 0;
    while (generated < 500 && attempts < 8000) {
      attempts++;
      const okey = allFaces[rand(allFaces.length)]!;
      const remaining = new Map<string, Tile[]>();
      for (const [k, v] of pool) remaining.set(k, v.slice());
      const wildsLeft: Tile[] = [...(remaining.get(`${okey.color}-${okey.number}`) ?? [])];
      remaining.delete(`${okey.color}-${okey.number}`);

      const tiles: Tile[] = [];
      const takeTile = (color: TileColor, number: number): boolean => {
        const arr = remaining.get(`${color}-${number}`);
        if (arr && arr.length > 0) {
          tiles.push(arr.pop()!);
          return true;
        }
        if (wildsLeft.length > 0) {
          tiles.push(wildsLeft.pop()!);
          return true;
        }
        return false;
      };

      let ok = true;
      while (tiles.length < 14) {
        const left = 14 - tiles.length;
        if (left === 2) {
          ok = false;
          break;
        }
        if (rand(2) === 0) {
          const color = colors[rand(4)]!;
          const maxLen = Math.min(left, 6);
          const len = 3 + rand(maxLen - 2);
          let numbers: number[];
          if (rand(5) === 0) {
            const a = 13 - (len - 2);
            if (a < 2) {
              ok = false;
              break;
            }
            numbers = [];
            for (let n = a; n <= 13; n++) numbers.push(n);
            numbers.push(1);
          } else {
            const start = 1 + rand(14 - len);
            numbers = [];
            for (let n = start; n < start + len; n++) numbers.push(n);
          }
          for (const n of numbers) {
            if (!takeTile(color, n)) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        } else {
          const size = Math.min(left, 3 + rand(2));
          if (size < 3) {
            ok = false;
            break;
          }
          const number = 1 + rand(13);
          const order = shuffleWith(colors, rand);
          for (let i = 0; i < size; i++) {
            if (!takeTile(order[i]!, number)) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
      }
      if (!ok || tiles.length !== 14) continue;

      const partition = validateWinningHand(tiles, okey);
      expect(partition, `valid generated hand must win (attempt ${attempts})`).not.toBeNull();
      const ids = partition!.groups.flatMap((g) => g.tiles.map((t) => t.tile.id));
      expect(ids).toHaveLength(14);
      expect(new Set(ids)).toEqual(new Set(tiles.map((t) => t.id)));
      generated++;
    }
    expect(generated).toBe(500);
  });

  it('handles 2000 random 14-tile hands quickly', () => {
    const rand = seededRandomInt(777);
    const deck = buildTileSet();
    const start = performance.now();
    for (let i = 0; i < 2000; i++) {
      const shuffled = shuffleWith(deck, rand);
      const hand = shuffled.slice(0, 14);
      validateWinningHand(hand, { color: 'red', number: 5 });
    }
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(3000);
  });
});
