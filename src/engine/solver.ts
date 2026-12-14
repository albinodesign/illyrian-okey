import {
  TILE_COLORS,
  type GroupTile,
  type Tile,
  type TileColor,
  type TileFace,
  type WinningGroup,
  type WinningGroupKind,
  type WinType,
} from './types';
import { faceKey, fixedFace, isWildTile } from './tiles';

export interface HandPartition {
  type: WinType;
  groups: WinningGroup[];
}

interface FixedTile {
  tile: Tile;
  color: TileColor;
  number: number;
}

interface DraftGroup {
  kind: WinningGroupKind;
  color?: TileColor;
  startNumber?: number;
  number?: number;
  tiles: GroupTile[];
}

interface Candidate {
  group: DraftGroup;
  fixedKeys: string[];
  wildCount: number;
}

/** A legal run sequence. A high wrap ends with 1 after 13 and stops there. */
interface RunSequence {
  color: TileColor;
  numbers: number[];
  startNumber: number;
}

const COLOR_ORDER: Record<TileColor, number> = {
  red: 0,
  yellow: 1,
  blue: 2,
  black: 3,
};

/**
 * Deterministic, exhaustive validator for a 14-tile winning hand.
 *
 * Rules implemented:
 * - Runs: 3+ consecutive numbers of one color. 12-13-1 is valid; 13-1-2 is not,
 *   and a run never continues after a high 1.
 * - Sets: 3 or 4 tiles of the same number in distinct colors.
 * - Seven pairs: seven pairs of identical represented tiles. Real Okey tiles
 *   are wild and may pair with any tile or with each other.
 * - Real Okey tiles (2 physical copies) are wildcards.
 * - False jokers are NOT wild: they are fixed copies of the round's Okey face.
 *
 * Seven pairs is checked first. If a hand satisfies both seven pairs and the
 * standard partition it is classified as seven pairs (deterministic, and the
 * higher-scoring interpretation).
 */
export function validateWinningHand(tiles: readonly Tile[], okey: TileFace): HandPartition | null {
  if (tiles.length !== 14) return null;

  const wilds: Tile[] = [];
  const fixed: FixedTile[] = [];
  for (const tile of tiles) {
    if (isWildTile(tile, okey)) {
      wilds.push(tile);
    } else {
      const face = fixedFace(tile, okey);
      if (!face) return null;
      fixed.push({ tile, color: face.color, number: face.number });
    }
  }

  const pairs = solveSevenPairs(fixed, wilds, okey);
  if (pairs) return { type: 'seven-pairs', groups: pairs };

  const standard = solveStandard(fixed, wilds);
  if (standard) return { type: 'standard', groups: standard };

  return null;
}

// ---------------------------------------------------------------------------
// Seven pairs
// ---------------------------------------------------------------------------

function solveSevenPairs(fixed: FixedTile[], wilds: Tile[], okey: TileFace): WinningGroup[] | null {
  if (fixed.length + wilds.length !== 14) return null;

  const buckets = new Map<string, FixedTile[]>();
  for (const f of fixed) {
    const key = faceKey(f);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(f);
    else buckets.set(key, [f]);
  }

  const sortedKeys = [...buckets.keys()].sort(compareFaceKeys);
  const oddLeftovers: FixedTile[] = [];
  const groups: DraftGroup[] = [];

  for (const key of sortedKeys) {
    const bucket = buckets.get(key)!;
    let i = 0;
    while (i + 1 < bucket.length) {
      const a = bucket[i]!;
      const b = bucket[i + 1]!;
      groups.push({
        kind: 'pair',
        color: a.color,
        number: a.number,
        tiles: [
          { tile: a.tile, represents: { color: a.color, number: a.number } },
          { tile: b.tile, represents: { color: b.color, number: b.number } },
        ],
      });
      i += 2;
    }
    if (i < bucket.length) oddLeftovers.push(bucket[i]!);
  }

  const wildQueue = wilds.slice();
  if (oddLeftovers.length > wildQueue.length) return null;

  for (const fixedTile of oddLeftovers) {
    const wild = wildQueue.shift();
    if (!wild) return null;
    const face: TileFace = { color: fixedTile.color, number: fixedTile.number };
    groups.push({
      kind: 'pair',
      color: fixedTile.color,
      number: fixedTile.number,
      tiles: [
        { tile: fixedTile.tile, represents: face },
        { tile: wild, represents: face },
      ],
    });
  }

  while (wildQueue.length > 0) {
    const a = wildQueue.shift()!;
    const b = wildQueue.shift();
    if (!b) return null;
    const face: TileFace = { ...okey };
    groups.push({
      kind: 'pair',
      color: face.color,
      number: face.number,
      tiles: [
        { tile: a, represents: face },
        { tile: b, represents: face },
      ],
    });
  }

  if (groups.length !== 7) return null;
  return sortGroups(groups.map(toWinningGroup));
}

// ---------------------------------------------------------------------------
// Standard hands (runs + sets)
// ---------------------------------------------------------------------------

function solveStandard(fixed: FixedTile[], wilds: Tile[]): WinningGroup[] | null {
  const buckets = new Map<string, FixedTile[]>();
  for (const f of fixed) {
    const key = faceKey(f);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(f);
    else buckets.set(key, [f]);
  }

  const failed = new Set<string>();
  const result = search(buckets, wilds, failed);
  if (!result) return null;
  return sortGroups(result.map(toWinningGroup));
}

function stateKey(buckets: Map<string, FixedTile[]>, wildCount: number): string {
  const parts: string[] = [];
  for (const key of [...buckets.keys()].sort()) {
    const n = buckets.get(key)!.length;
    if (n > 0) parts.push(`${key}:${n}`);
  }
  return `${parts.join(',')}|w${wildCount}`;
}

function firstNonEmptyKey(buckets: Map<string, FixedTile[]>): string | null {
  let best: string | null = null;
  for (const [key, bucket] of buckets) {
    if (bucket.length === 0) continue;
    if (best === null || compareFaceKeys(key, best) < 0) best = key;
  }
  return best;
}

/**
 * Backtracking exact cover.
 *
 * Invariant: every group contains at least one fixed tile. With at most two
 * physical wildcards, a group made only of wildcards is impossible (minimum
 * group size is 3), so anchoring every step on a fixed tile is complete.
 */
function search(
  buckets: Map<string, FixedTile[]>,
  wilds: Tile[],
  failed: Set<string>,
): DraftGroup[] | null {
  const key = stateKey(buckets, wilds.length);
  if (failed.has(key)) return null;

  const anchorKey = firstNonEmptyKey(buckets);
  if (anchorKey === null) {
    return wilds.length === 0 ? [] : null;
  }

  const anchorBucket = buckets.get(anchorKey)!;
  const anchor = anchorBucket[anchorBucket.length - 1]!;
  const candidates = buildCandidates(anchor, buckets, wilds);

  for (const candidate of candidates) {
    // Consume fixed tiles.
    const removed: FixedTile[] = [];
    let valid = true;
    for (const fk of candidate.fixedKeys) {
      const bucket = buckets.get(fk);
      if (!bucket || bucket.length === 0) {
        valid = false;
        break;
      }
      removed.push(bucket.pop()!);
    }

    if (valid) {
      const remainingWilds = wilds.slice(candidate.wildCount);
      const rest = search(buckets, remainingWilds, failed);
      if (rest) {
        return [candidate.group, ...rest];
      }
    }

    // Restore fixed tiles before trying the next candidate.
    for (let i = 0; i < removed.length; i++) {
      buckets.get(candidate.fixedKeys[i]!)!.push(removed[i]!);
    }
  }

  failed.add(key);
  return null;
}

function buildCandidates(
  anchor: FixedTile,
  buckets: Map<string, FixedTile[]>,
  wilds: Tile[],
): Candidate[] {
  const candidates: Candidate[] = [];
  const { color, number } = anchor;

  // ---- Sets: 3 or 4 tiles, same number, distinct colors ----
  const otherColors = TILE_COLORS.filter((c) => c !== color);
  for (const size of [3, 4] as const) {
    const chosenColorSets = combinations(otherColors, size - 1);
    for (const chosenColors of chosenColorSets) {
      // For each required color: either take an available fixed tile or spend a wildcard.
      const optionsPerColor: Array<Array<{ fixedKey?: string; useWild: boolean }>> = [];
      for (const c of chosenColors) {
        const fk = faceKey({ color: c, number });
        const opts: Array<{ fixedKey?: string; useWild: boolean }> = [];
        if ((buckets.get(fk)?.length ?? 0) > 0) opts.push({ fixedKey: fk, useWild: false });
        opts.push({ useWild: true });
        optionsPerColor.push(opts);
      }
      for (const combo of cartesian(optionsPerColor)) {
        const wildCount = combo.reduce((sum, o) => sum + (o.useWild ? 1 : 0), 0);
        if (wildCount > wilds.length) continue;
        const fixedKeys: string[] = [faceKey({ color: anchor.color, number: anchor.number })];
        const tiles: GroupTile[] = [
          { tile: anchor.tile, represents: { color: anchor.color, number: anchor.number } },
        ];
        let wildCursor = 0;
        for (let i = 0; i < chosenColors.length; i++) {
          const c = chosenColors[i]!;
          const option = combo[i]!;
          const face: TileFace = { color: c, number };
          if (option.fixedKey) {
            fixedKeys.push(option.fixedKey);
            const bucket = buckets.get(option.fixedKey)!;
            tiles.push({ tile: bucket[bucket.length - 1]!.tile, represents: face });
          } else {
            tiles.push({ tile: wilds[wildCursor++]!, represents: face });
          }
        }
        candidates.push({
          group: { kind: 'set', number, tiles },
          fixedKeys,
          wildCount,
        });
      }
    }
  }

  // ---- Runs: 3+ consecutive same color; high wrap ends in 1 ----
  const sequences = runSequencesFor(color, number);
  for (const seq of sequences) {
    const length = seq.numbers.length;
    const anchorPos = seq.numbers.indexOf(number);
    if (anchorPos === -1) continue;

    // For each non-anchor position: either an available fixed tile or a wildcard.
    const positions: number[] = [];
    const optionsPerPosition: Array<Array<{ fixedKey?: string; useWild: boolean }>> = [];
    for (let pos = 0; pos < length; pos++) {
      if (pos === anchorPos) continue;
      const value = seq.numbers[pos]!;
      const fk = faceKey({ color, number: value });
      const opts: Array<{ fixedKey?: string; useWild: boolean }> = [];
      if ((buckets.get(fk)?.length ?? 0) > 0) opts.push({ fixedKey: fk, useWild: false });
      opts.push({ useWild: true });
      positions.push(pos);
      optionsPerPosition.push(opts);
    }

    for (const combo of cartesian(optionsPerPosition)) {
      const wildCount = combo.reduce((sum, o) => sum + (o.useWild ? 1 : 0), 0);
      if (wildCount > wilds.length) continue;
      const fixedKeys: string[] = [faceKey({ color: anchor.color, number: anchor.number })];
      const tiles: GroupTile[] = new Array(length);
      tiles[anchorPos] = { tile: anchor.tile, represents: { color, number } };
      let wildCursor = 0;
      for (let i = 0; i < positions.length; i++) {
        const pos = positions[i]!;
        const value = seq.numbers[pos]!;
        const option = combo[i]!;
        const face: TileFace = { color, number: value };
        if (option.fixedKey) {
          fixedKeys.push(option.fixedKey);
          const bucket = buckets.get(option.fixedKey)!;
          tiles[pos] = { tile: bucket[bucket.length - 1]!.tile, represents: face };
        } else {
          tiles[pos] = { tile: wilds[wildCursor++]!, represents: face };
        }
      }
      candidates.push({
        group: {
          kind: 'run',
          color,
          startNumber: seq.startNumber,
          tiles,
        },
        fixedKeys,
        wildCount,
      });
    }
  }

  // Shorter groups and runs first → deterministic, compact decompositions.
  candidates.sort(compareCandidates);
  return candidates;
}

// ---------------------------------------------------------------------------
// Sequence generation and helpers
// ---------------------------------------------------------------------------

function runSequencesFor(color: TileColor, number: number): RunSequence[] {
  const sequences: RunSequence[] = [];

  // Plain ascending runs [a..b] with length >= 3.
  for (let a = 1; a <= 13; a++) {
    for (let b = a; b <= 13; b++) {
      if (b - a + 1 < 3) continue;
      if (number < a || number > b) continue;
      const numbers: number[] = [];
      for (let n = a; n <= b; n++) numbers.push(n);
      sequences.push({ color, numbers, startNumber: a });
    }
  }

  // High-wrap runs [a..13, 1] for a in [2..12].
  for (let a = 2; a <= 12; a++) {
    const numbers: number[] = [];
    for (let n = a; n <= 13; n++) numbers.push(n);
    numbers.push(1);
    if (numbers.length < 3) continue;
    if (number !== 1 && (number < a || number > 13)) continue;
    sequences.push({ color, numbers, startNumber: a });
  }

  sequences.sort((x, y) => x.numbers.length - y.numbers.length || x.startNumber - y.startNumber);
  return sequences;
}

function combinations<T>(items: readonly T[], choose: number): T[][] {
  if (choose === 0) return [[]];
  if (choose > items.length) return [];
  const result: T[][] = [];
  const walk = (start: number, current: T[]) => {
    if (current.length === choose) {
      result.push(current.slice());
      return;
    }
    for (let i = start; i < items.length; i++) {
      current.push(items[i]!);
      walk(i + 1, current);
      current.pop();
    }
  };
  walk(0, []);
  return result;
}

function cartesian<T>(lists: T[][]): T[][] {
  let result: T[][] = [[]];
  for (const list of lists) {
    const next: T[][] = [];
    for (const prefix of result) {
      for (const item of list) next.push([...prefix, item]);
    }
    result = next;
  }
  return result;
}

function parseFaceKey(key: string): [TileColor, number] {
  const idx = key.lastIndexOf('-');
  return [key.slice(0, idx) as TileColor, Number(key.slice(idx + 1))];
}

function compareFaceKeys(a: string, b: string): number {
  const [ca, na] = parseFaceKey(a);
  const [cb, nb] = parseFaceKey(b);
  return COLOR_ORDER[ca] - COLOR_ORDER[cb] || na - nb;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  const ga = a.group;
  const gb = b.group;
  const lenDiff = ga.tiles.length - gb.tiles.length;
  if (lenDiff !== 0) return lenDiff;
  const kindOrder = (k: WinningGroupKind) => (k === 'run' ? 0 : k === 'set' ? 1 : 2);
  const kindDiff = kindOrder(ga.kind) - kindOrder(gb.kind);
  if (kindDiff !== 0) return kindDiff;
  const colorDiff = (ga.color ? COLOR_ORDER[ga.color] : 9) - (gb.color ? COLOR_ORDER[gb.color] : 9);
  if (colorDiff !== 0) return colorDiff;
  const numDiff = (ga.startNumber ?? ga.number ?? 0) - (gb.startNumber ?? gb.number ?? 0);
  if (numDiff !== 0) return numDiff;
  return candidateSignature(ga).localeCompare(candidateSignature(gb));
}

function candidateSignature(g: DraftGroup): string {
  return g.tiles.map((t) => `${t.represents?.color ?? ''}${t.represents?.number ?? ''}`).join('|');
}

function toWinningGroup(draft: DraftGroup): WinningGroup {
  return {
    kind: draft.kind,
    ...(draft.color ? { color: draft.color } : {}),
    ...(draft.startNumber !== undefined ? { startNumber: draft.startNumber } : {}),
    ...(draft.number !== undefined ? { number: draft.number } : {}),
    tiles: draft.tiles.map((t) => ({
      tile: t.tile,
      ...(t.represents ? { represents: t.represents } : {}),
    })),
  };
}

function sortGroups(groups: WinningGroup[]): WinningGroup[] {
  const kindOrder: Record<WinningGroupKind, number> = { run: 0, set: 1, pair: 2 };
  return groups.slice().sort((a, b) => {
    const kindDiff = kindOrder[a.kind] - kindOrder[b.kind];
    if (kindDiff !== 0) return kindDiff;
    if (a.kind === 'run' && b.kind === 'run') {
      return (
        COLOR_ORDER[a.color!] - COLOR_ORDER[b.color!] ||
        (a.startNumber ?? 0) - (b.startNumber ?? 0) ||
        a.tiles.length - b.tiles.length
      );
    }
    return (
      (a.number ?? 0) - (b.number ?? 0) ||
      (a.color ? COLOR_ORDER[a.color] : 9) - (b.color ? COLOR_ORDER[b.color] : 9)
    );
  });
}
