/**
 * Core domain types for Classic Okey (Düz Okey).
 * This module is platform-neutral: it is shared by the engine, server and UI.
 */

export const SEAT_COUNT = 4;
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const PLAYER_COUNTS = [2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];
export type ScoreList = number[];

/** Active seat numbers for a table size (contiguous from 0). */
export function activeSeats(playerCount: PlayerCount): Seat[] {
  return SEATS.slice(0, playerCount);
}

export const TILE_COLORS = ['red', 'yellow', 'blue', 'black'] as const;
export type TileColor = (typeof TILE_COLORS)[number];

export const MIN_NUMBER = 1;
export const MAX_NUMBER = 13;
export const TILES_PER_HAND = 14;

export interface TileFace {
  color: TileColor;
  number: number;
}

export interface NumberTile {
  id: string;
  kind: 'number';
  color: TileColor;
  number: number;
  copy: 0 | 1;
}

export interface FalseJokerTile {
  id: string;
  kind: 'false-joker';
  copy: 0 | 1;
}

export type Tile = NumberTile | FalseJokerTile;

export interface DiscardEntry {
  tile: Tile;
  bySeat: Seat;
  moveNumber: number;
}

export interface GroupTile {
  tile: Tile;
  /**
   * The face this tile stands for inside a winning group.
   * Present for wildcards (real Okey tiles) and false jokers.
   */
  represents?: TileFace;
}

export type WinningGroupKind = 'run' | 'set' | 'pair';

export interface WinningGroup {
  kind: WinningGroupKind;
  color?: TileColor;
  /** For runs: first number of the sequence (a high wrap run starts at e.g. 12). */
  startNumber?: number;
  /** For sets and pairs: the represented number. */
  number?: number;
  tiles: GroupTile[];
}

export type WinType = 'standard' | 'seven-pairs';

export interface WinInfo {
  type: WinType;
  sevenPairs: boolean;
  /** True when the final discarded physical tile is a real Okey (wild) tile. */
  okeyDiscard: boolean;
  discardedTile: Tile;
  groups: WinningGroup[];
}

export type RoundPhase =
  | 'awaiting-first-discard'
  | 'awaiting-draw'
  | 'awaiting-discard'
  | 'round-over';

export interface RoundResult {
  kind: 'win' | 'draw';
  winnerSeat: Seat | null;
  winInfo: WinInfo | null;
}

export interface RoundState {
  roundNumber: number;
  /** Number of active players at this table (2, 3 or 4). */
  playerCount: PlayerCount;
  starterSeat: Seat;
  turnSeat: Seat;
  phase: RoundPhase;
  indicator: NumberTile;
  okey: TileFace;
  hands: Tile[][];
  stock: Tile[];
  discards: DiscardEntry[];
  /** Tile drawn or taken this turn (private to the current player until revealed). */
  drawnTileId: string | null;
  drawnFromDiscard: boolean;
  moveCount: number;
  winnerSeat: Seat | null;
  winInfo: WinInfo | null;
  result: RoundResult | null;
}

export type RuleErrorCode =
  | 'ROUND_OVER'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'STOCK_EMPTY'
  | 'DISCARD_NOT_AVAILABLE'
  | 'TAKEN_DISCARD_LOCKED'
  | 'TILE_NOT_IN_HAND'
  | 'STOCK_NOT_EMPTY'
  | 'INVALID_DECK'
  | 'INVALID_SEAT';

export class GameRuleError extends Error {
  readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'GameRuleError';
    this.code = code;
  }
}

export function isPlayerCount(value: unknown): value is PlayerCount {
  return value === 2 || value === 3 || value === 4;
}

export function nextSeat(seat: Seat, playerCount: PlayerCount = 4): Seat {
  return ((seat + 1) % playerCount) as Seat;
}

export function previousSeat(seat: Seat, playerCount: PlayerCount = 4): Seat {
  return ((seat + playerCount - 1) % playerCount) as Seat;
}
