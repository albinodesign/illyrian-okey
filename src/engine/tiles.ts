import {
  MAX_NUMBER,
  MIN_NUMBER,
  TILE_COLORS,
  activeSeats,
  type FalseJokerTile,
  type PlayerCount,
  type NumberTile,
  type Seat,
  type Tile,
  type TileColor,
  type TileFace,
} from './types';

export const FULL_DECK_SIZE = 106;

/** Builds the 106 physical tiles: 2 × 4 colors × 13 numbers + 2 false jokers. */
export function buildTileSet(): Tile[] {
  const tiles: Tile[] = [];
  for (const color of TILE_COLORS) {
    for (let number = MIN_NUMBER; number <= MAX_NUMBER; number++) {
      for (const copy of [0, 1] as const) {
        const tile: NumberTile = {
          id: `${color}-${number}-${copy === 0 ? 'a' : 'b'}`,
          kind: 'number',
          color,
          number,
          copy,
        };
        tiles.push(tile);
      }
    }
  }
  for (const copy of [0, 1] as const) {
    const tile: FalseJokerTile = {
      id: `false-joker-${copy === 0 ? 'a' : 'b'}`,
      kind: 'false-joker',
      copy,
    };
    tiles.push(tile);
  }
  return tiles;
}

/** Unbiased Fisher–Yates shuffle. The caller supplies the random integer source. */
export function shuffleTiles<T>(items: readonly T[], randomInt: (maxExclusive: number) => number): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    if (j < 0 || j >= i + 1 || !Number.isInteger(j)) {
      throw new Error(`randomInt(${i + 1}) returned invalid value: ${j}`);
    }
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function isNumberTile(tile: Tile): tile is NumberTile {
  return tile.kind === 'number';
}

export function isFalseJoker(tile: Tile): tile is FalseJokerTile {
  return tile.kind === 'false-joker';
}

/** The Okey (wild) face is the same color as the indicator, one number higher (13 wraps to 1). */
export function okeyFaceFromIndicator(indicator: Pick<NumberTile, 'color' | 'number'>): TileFace {
  return {
    color: indicator.color,
    number: indicator.number === MAX_NUMBER ? MIN_NUMBER : indicator.number + 1,
  };
}

export function sameFace(a: TileFace, b: TileFace): boolean {
  return a.color === b.color && a.number === b.number;
}

export function faceKey(face: TileFace): string {
  return `${face.color}-${face.number}`;
}

/** True only for a real Okey tile (one of the two physical wild tiles). */
export function isRealOkey(tile: Tile, okey: TileFace): boolean {
  return tile.kind === 'number' && tile.color === okey.color && tile.number === okey.number;
}

/** True when the tile is a wildcard (real Okey). False jokers are NOT wild. */
export function isWildTile(tile: Tile, okey: TileFace): boolean {
  return isRealOkey(tile, okey);
}

/**
 * The fixed face of a non-wild tile.
 * False jokers act strictly as the current Okey face (not as unrestricted wildcards).
 */
export function fixedFace(tile: Tile, okey: TileFace): TileFace | null {
  if (tile.kind === 'false-joker') return { ...okey };
  if (isRealOkey(tile, okey)) return null;
  return { color: tile.color, number: tile.number };
}

/** Human-facing face for UI: wilds are displayed as themselves, false jokers show no number. */
export function effectiveFace(tile: Tile, okey: TileFace): TileFace | null {
  if (tile.kind === 'false-joker') return { ...okey };
  return { color: tile.color, number: tile.number };
}

export function isIndicatorTile(tile: Tile, indicator: Pick<NumberTile, 'color' | 'number'>): boolean {
  return tile.kind === 'number' && tile.color === indicator.color && tile.number === indicator.number;
}

export interface DealResult {
  indicator: NumberTile;
  okey: TileFace;
  hands: Tile[][];
  stock: Tile[];
}

/**
 * Deals a shuffled 106-tile deck for 2, 3 or 4 active players.
 *
 * ILLYRIAN OKEY's documented multi-table adaptation keeps the authentic
 * Classic Okey hand structure identically for every table size:
 * - The first numbered tile from the top becomes the face-up indicator; the
 *   indicator never enters the stock. (Uniformly random among the 104 numbered tiles.)
 * - The starting player receives 15 tiles; every other active player receives 14.
 * - The remaining tiles form the draw stock (top = index 0):
 *   4 players → 48 stock, 3 players → 62 stock, 2 players → 76 stock.
 *
 * Every one of the 106 tiles is always accounted for:
 * 1 indicator + 15 + 14×(players−1) + stock = 106.
 */
export function dealRound(
  deck: readonly Tile[],
  starterSeat: Seat,
  playerCount: PlayerCount = 4,
): DealResult {
  if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
    throw new Error(`Unsupported player count: ${String(playerCount)}`);
  }
  if (starterSeat < 0 || starterSeat >= playerCount) {
    throw new Error(`Starter seat ${starterSeat} is not active for ${playerCount} players.`);
  }
  if (deck.length !== FULL_DECK_SIZE) {
    throw new Error(`A deck must contain exactly ${FULL_DECK_SIZE} tiles.`);
  }
  const ids = new Set(deck.map((t) => t.id));
  if (ids.size !== FULL_DECK_SIZE) {
    throw new Error('Deck contains duplicate physical tile IDs.');
  }

  const indicatorIndex = deck.findIndex((t) => t.kind === 'number');
  if (indicatorIndex === -1) {
    throw new Error('Deck contains no numbered tile to use as indicator.');
  }
  const indicator = deck[indicatorIndex] as NumberTile;
  const remaining = deck.filter((_, index) => index !== indicatorIndex);
  const okey = okeyFaceFromIndicator(indicator);

  const hands: Tile[][] = Array.from({ length: playerCount }, () => []);
  let cursor = 0;
  for (let offset = 0; offset < playerCount; offset++) {
    const seat = ((starterSeat + offset) % playerCount) as Seat;
    const count = offset === 0 ? 15 : 14;
    hands[seat] = remaining.slice(cursor, cursor + count);
    cursor += count;
  }
  const stock = remaining.slice(cursor);

  return { indicator, okey, hands, stock };
}

/** Active seats in turn order starting from `startSeat`. */
export function turnOrderFrom(startSeat: Seat, playerCount: PlayerCount = 4): Seat[] {
  return activeSeats(playerCount).map((_, offset) => ((startSeat + offset) % playerCount) as Seat);
}
