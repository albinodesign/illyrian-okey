import { buildTileSet, okeyFaceFromIndicator } from '../../src/engine/tiles';
import type { NumberTile, Tile, TileColor, TileFace } from '../../src/engine/types';

const COLOR_BY_LETTER: Record<string, TileColor> = {
  R: 'red',
  Y: 'yellow',
  B: 'blue',
  K: 'black',
};

export function faceFromOkeyNotation(spec: string): TileFace {
  const color = COLOR_BY_LETTER[spec[0]!.toUpperCase()];
  if (!color) throw new Error(`Bad color in ${spec}`);
  return { color, number: Number(spec.slice(1)) };
}

/**
 * Test-only hand builder.
 * Tokens: R4, Y11, B1, K7; "O" = a real Okey wild tile; "F" = a false joker.
 * If a numbered token matches the Okey face, the real Okey tile is selected
 * (which is wild). Use F for the fixed false-joker copy of the Okey face.
 */
export function makeHand(tokens: string, okeySpec: string): { tiles: Tile[]; okey: TileFace } {
  const okey = faceFromOkeyNotation(okeySpec);
  const pool = buildTileSet();
  const used = new Set<string>();
  const tiles: Tile[] = [];

  const take = (predicate: (t: Tile) => boolean): Tile => {
    const tile = pool.find((t) => !used.has(t.id) && predicate(t));
    if (!tile) throw new Error(`No available tile for token in "${tokens}" (okey ${okeySpec})`);
    used.add(tile.id);
    tiles.push(tile);
    return tile;
  };

  for (const tokenRaw of tokens.trim().split(/\s+/)) {
    const token = tokenRaw.toUpperCase();
    if (token === 'O') {
      take((t) => t.kind === 'number' && t.color === okey.color && t.number === okey.number);
    } else if (token === 'F') {
      take((t) => t.kind === 'false-joker');
    } else {
      const color = COLOR_BY_LETTER[token[0]!];
      const number = Number(token.slice(1));
      if (!color || !Number.isInteger(number)) throw new Error(`Bad token ${token}`);
      take((t) => t.kind === 'number' && t.color === color && t.number === number);
    }
  }
  return { tiles, okey };
}

export interface RiggedDeckSpec {
  indicator: string;
  /**
   * Hand tokens per seat. Starter must have 15, others 14. O = wild, F = false joker.
   * A null hand is filled with arbitrary remaining tiles.
   */
  hands: [string | null, string | null, string | null, string | null];
  /** Tokens placed at the top of the stock first (in order). Remaining tiles fill the stock. */
  stockTop?: string[];
}

/**
 * Builds a complete 106-tile deck with a chosen indicator, hands and stock top.
 * Deck order: [indicator, starter 15, next 14, next 14, next 14, stockTop..., fillers...]
 */
export function buildRiggedDeck(starterSeat: number, spec: RiggedDeckSpec): Tile[] {
  const pool = buildTileSet();
  const used = new Set<string>();
  const okey = faceFromOkeyNotation(spec.indicator);
  const okeyFace = { color: okey.color, number: okey.number === 13 ? 1 : okey.number + 1 };

  const take = (tokenRaw: string): Tile => {
    const token = tokenRaw.toUpperCase();
    let tile: Tile | undefined;
    if (token === 'O') {
      tile = pool.find(
        (t) =>
          !used.has(t.id) &&
          t.kind === 'number' &&
          t.color === okeyFace.color &&
          t.number === okeyFace.number,
      );
    } else if (token === 'F') {
      tile = pool.find((t) => !used.has(t.id) && t.kind === 'false-joker');
    } else {
      const color = COLOR_BY_LETTER[token[0]!];
      const number = Number(token.slice(1));
      tile = pool.find(
        (t) => !used.has(t.id) && t.kind === 'number' && t.color === color && t.number === number,
      );
    }
    if (!tile) throw new Error(`Rigged deck: no tile available for ${tokenRaw}`);
    used.add(tile.id);
    return tile;
  };

  const indicator = take(spec.indicator) as NumberTile;
  const deck: Tile[] = [indicator];
  for (let offset = 0; offset < 4; offset++) {
    const seat = (starterSeat + offset) % 4;
    const tokens = spec.hands[seat];
    if (tokens === null) {
      const count = offset === 0 ? 15 : 14;
      let added = 0;
      for (const candidate of pool) {
        if (added >= count) break;
        if (used.has(candidate.id)) continue;
        used.add(candidate.id);
        deck.push(candidate);
        added++;
      }
      if (added !== count) throw new Error('Rigged deck ran out of filler cards');
    } else {
      for (const tok of tokens.trim().split(/\s+/)) deck.push(take(tok));
    }
  }
  for (const tok of spec.stockTop ?? []) deck.push(take(tok));
  const fillers = pool.filter((t) => !used.has(t.id));
  deck.push(...fillers);
  if (deck.length !== 106) throw new Error(`Rigged deck must be 106 tiles, got ${deck.length}`);
  return deck;
}

/** Deterministic PRNG for tests (mulberry32). */
export function seededRandomInt(seed: number): (maxExclusive: number) => number {
  let state = seed >>> 0;
  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (maxExclusive: number) => Math.floor(next() * maxExclusive);
}

export function okeyIndicatorFor(okey: TileFace): Pick<NumberTile, 'color' | 'number'> {
  const number = okey.number === 1 ? 13 : okey.number - 1;
  return { color: okey.color, number };
}

export function okeyOfIndicator(indicator: Pick<NumberTile, 'color' | 'number'>): TileFace {
  return okeyFaceFromIndicator(indicator);
}
