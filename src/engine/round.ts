import {
  GameRuleError,
  isPlayerCount,
  nextSeat,
  previousSeat,
  type PlayerCount,
  type RoundState,
  type Seat,
  type Tile,
} from './types';
import {
  dealRound,
  FULL_DECK_SIZE,
  isRealOkey,
  isWildTile,
  shuffleTiles,
  type DealResult,
} from './tiles';
import { validateWinningHand } from './solver';

export interface CreateRoundOptions {
  roundNumber: number;
  starterSeat: Seat;
  /** Active players at the table. Defaults to the classic four-player game. */
  playerCount?: PlayerCount;
  /** A complete, already shuffled 106-tile deck. Top of deck = index 0. */
  deck: readonly Tile[];
}

export function createRound(options: CreateRoundOptions): RoundState {
  const { roundNumber, starterSeat, deck } = options;
  const playerCount = options.playerCount ?? 4;
  if (!isPlayerCount(playerCount)) {
    throw new GameRuleError('INVALID_DECK', 'Player count must be 2, 3 or 4.');
  }
  if (starterSeat < 0 || starterSeat >= playerCount) {
    throw new GameRuleError('INVALID_SEAT', 'Starter seat is not active for this table size.');
  }
  if (deck.length !== FULL_DECK_SIZE) {
    throw new GameRuleError('INVALID_DECK', 'Deck must contain 106 tiles.');
  }
  if (new Set(deck.map((t) => t.id)).size !== FULL_DECK_SIZE) {
    throw new GameRuleError('INVALID_DECK', 'Deck tile IDs must be unique.');
  }
  let dealt: DealResult;
  try {
    dealt = dealRound(deck, starterSeat, playerCount);
  } catch (error) {
    throw new GameRuleError('INVALID_DECK', error instanceof Error ? error.message : 'Invalid deck.');
  }

  return {
    roundNumber,
    playerCount,
    starterSeat,
    turnSeat: starterSeat,
    phase: 'awaiting-first-discard',
    indicator: dealt.indicator,
    okey: dealt.okey,
    hands: dealt.hands,
    stock: dealt.stock,
    discards: [],
    drawnTileId: null,
    drawnFromDiscard: false,
    moveCount: 0,
    winnerSeat: null,
    winInfo: null,
    result: null,
  };
}

/** Shuffles a full tile set using the supplied unbiased random integer source. */
export function shuffleDeck(
  tiles: readonly Tile[],
  randomInt: (maxExclusive: number) => number,
): Tile[] {
  return shuffleTiles(tiles, randomInt);
}

/**
 * First move of the round: the starter (holding 15 tiles) discards one tile
 * without drawing. The remaining 14 tiles are checked for a win.
 */
export function firstDiscard(state: RoundState, seat: Seat, tileId: string): boolean {
  assertNotOver(state);
  if (state.phase !== 'awaiting-first-discard') {
    throw new GameRuleError('WRONG_PHASE', 'The first discard has already been made.');
  }
  if (state.turnSeat !== seat || state.starterSeat !== seat) {
    throw new GameRuleError('NOT_YOUR_TURN');
  }
  return performDiscard(state, seat, tileId, true);
}

/** Draws the top tile of the stock (index 0). */
export function drawFromStock(state: RoundState, seat: Seat): Tile {
  assertNotOver(state);
  if (state.phase !== 'awaiting-draw') {
    throw new GameRuleError('WRONG_PHASE', 'You cannot draw right now.');
  }
  if (state.turnSeat !== seat) {
    throw new GameRuleError('NOT_YOUR_TURN');
  }
  const tile = state.stock.shift();
  if (!tile) {
    throw new GameRuleError('STOCK_EMPTY', 'The stock is empty.');
  }
  state.hands[seat].push(tile);
  state.drawnTileId = tile.id;
  state.drawnFromDiscard = false;
  state.phase = 'awaiting-discard';
  state.moveCount += 1;
  return tile;
}

/**
 * Takes the most recent discard (which must belong to the previous player).
 * The taken tile is locked for this turn and cannot be discarded back.
 */
export function takeDiscard(state: RoundState, seat: Seat): Tile {
  assertNotOver(state);
  if (state.phase !== 'awaiting-draw') {
    throw new GameRuleError('WRONG_PHASE', 'You cannot take a discard right now.');
  }
  if (state.turnSeat !== seat) {
    throw new GameRuleError('NOT_YOUR_TURN');
  }
  const top = state.discards[state.discards.length - 1];
  if (!top || top.bySeat !== previousSeat(seat, state.playerCount)) {
    throw new GameRuleError('DISCARD_NOT_AVAILABLE', 'There is no discard available to take.');
  }
  state.discards.pop();
  state.hands[seat].push(top.tile);
  state.drawnTileId = top.tile.id;
  state.drawnFromDiscard = true;
  state.phase = 'awaiting-discard';
  state.moveCount += 1;
  return top.tile;
}

/**
 * Discards one tile from the current player's 15-tile hand, then validates the
 * remaining 14 tiles. Returns true if the discard completes a winning hand.
 */
export function discardTile(state: RoundState, seat: Seat, tileId: string): boolean {
  assertNotOver(state);
  if (state.turnSeat !== seat) {
    throw new GameRuleError('NOT_YOUR_TURN');
  }
  if (state.phase === 'awaiting-first-discard') {
    if (state.starterSeat !== seat) throw new GameRuleError('NOT_YOUR_TURN');
    return performDiscard(state, seat, tileId, true);
  }
  if (state.phase !== 'awaiting-discard') {
    throw new GameRuleError('WRONG_PHASE', 'Draw or take a discard before discarding.');
  }
  if (state.drawnFromDiscard && state.drawnTileId === tileId) {
    throw new GameRuleError('TAKEN_DISCARD_LOCKED', 'A taken discard cannot be discarded back this turn.');
  }
  return performDiscard(state, seat, tileId, false);
}

function performDiscard(state: RoundState, seat: Seat, tileId: string, first: boolean): boolean {
  const hand = state.hands[seat];
  const index = hand.findIndex((t) => t.id === tileId);
  if (index === -1) {
    throw new GameRuleError('TILE_NOT_IN_HAND');
  }
  if (hand.length !== 15) {
    throw new GameRuleError('WRONG_PHASE', 'A discard requires 15 tiles in hand.');
  }
  const [tile] = hand.splice(index, 1);
  if (!tile) throw new GameRuleError('TILE_NOT_IN_HAND');

  state.moveCount += 1;
  state.discards.push({ tile, bySeat: seat, moveNumber: state.moveCount });
  state.drawnTileId = null;
  state.drawnFromDiscard = false;

  const partition = validateWinningHand(hand, state.okey);
  if (partition) {
    state.phase = 'round-over';
    state.winnerSeat = seat;
    state.winInfo = {
      type: partition.type,
      sevenPairs: partition.type === 'seven-pairs',
      okeyDiscard: isRealOkey(tile, state.okey),
      discardedTile: tile,
      groups: partition.groups,
    };
    state.result = { kind: 'win', winnerSeat: seat, winInfo: state.winInfo };
    return true;
  }

  void first;
  state.turnSeat = nextSeat(seat, state.playerCount);
  state.phase = 'awaiting-draw';
  return false;
}

/**
 * When the stock is empty, the player to move may take the previous discard or
 * decline; declining ends the round as a draw with no score changes.
 */
export function passEmptyStock(state: RoundState, seat: Seat): void {
  assertNotOver(state);
  if (state.phase !== 'awaiting-draw') {
    throw new GameRuleError('WRONG_PHASE');
  }
  if (state.turnSeat !== seat) {
    throw new GameRuleError('NOT_YOUR_TURN');
  }
  if (state.stock.length > 0) {
    throw new GameRuleError('STOCK_NOT_EMPTY', 'You must draw while tiles remain in the stock.');
  }
  state.moveCount += 1;
  state.phase = 'round-over';
  state.winnerSeat = null;
  state.winInfo = null;
  state.result = { kind: 'draw', winnerSeat: null, winInfo: null };
  state.drawnTileId = null;
  state.drawnFromDiscard = false;
}

function assertNotOver(state: RoundState): void {
  if (state.phase === 'round-over') {
    throw new GameRuleError('ROUND_OVER', 'The round is over.');
  }
}

/** Total physical tile conservation check (used by tests and server assertions). */
export function countAllTiles(state: RoundState): number {
  return (
    state.hands.reduce((sum, hand) => sum + hand.length, 0) +
    state.stock.length +
    state.discards.length +
    1 // indicator
  );
}

export function assertTileConservation(state: RoundState): void {
  const ids = new Set<string>();
  const add = (tile: Tile) => {
    if (ids.has(tile.id)) throw new Error(`Duplicate physical tile ${tile.id}`);
    ids.add(tile.id);
  };
  add(state.indicator);
  for (const hand of state.hands) for (const tile of hand) add(tile);
  for (const tile of state.stock) add(tile);
  for (const entry of state.discards) add(entry.tile);
  if (ids.size !== FULL_DECK_SIZE) {
    throw new Error(`Tile conservation violated: ${ids.size} tiles accounted for, expected ${FULL_DECK_SIZE}.`);
  }
}

/** Re-exported convenience for tests and server logic. */
export function isCurrentPlayersWild(tile: Tile, state: RoundState): boolean {
  return isWildTile(tile, state.okey);
}

