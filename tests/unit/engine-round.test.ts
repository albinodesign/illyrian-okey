import { describe, expect, it } from 'vitest';
import {
  assertTileConservation,
  createRound,
  discardTile,
  drawFromStock,
  firstDiscard,
  passEmptyStock,
  takeDiscard,
} from '../../src/engine/round';
import { GameRuleError, type NumberTile, type RoundState, type Tile } from '../../src/engine/types';
import { buildRiggedDeck } from './helpers';

function findTile(state: RoundState, predicate: (tile: Tile) => boolean): Tile {
  for (const hand of state.hands) {
    const tile = hand.find(predicate);
    if (tile) return tile;
  }
  throw new Error('Tile not found in any hand');
}

const SEAT2_IDLE = 'B2 B7 B8 Y7 Y8 K1 K2 K4 K7 K9 K10 K13 R1 R4';
const SEAT3_IDLE = 'R3 R4 R5 B3 B6 B9 Y2 Y3 Y4 K3 K5 K6 K8 K12';

function idleDeck(
  starter = 0,
  extra?: Partial<{ hands: [string, string, string, string]; stockTop: string[]; indicator: string }>,
) {
  const hands: [string, string, string, string] = extra?.hands ?? [
    'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9',
    'R2 R7 R8 B4 B6 Y2 Y4 Y6 K3 K5 K6 K8 K11 K12',
    SEAT2_IDLE,
    SEAT3_IDLE,
  ];
  return buildRiggedDeck(starter, {
    indicator: extra?.indicator ?? 'K9',
    hands,
    stockTop: extra?.stockTop ?? ['Y10', 'B10'],
  });
}

describe('round flow', () => {
  it('first discard: starter discards without drawing, turn advances, phase awaiting-draw', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    const tile = state.hands[0][0]!;
    const won = firstDiscard(state, 0, tile.id);
    expect(won).toBe(false);
    expect(state.phase).toBe('awaiting-draw');
    expect(state.turnSeat).toBe(1);
    expect(state.hands[0]).toHaveLength(14);
    expect(state.discards).toHaveLength(1);
    expect(state.discards[0]).toMatchObject({ bySeat: 0, tile: { id: tile.id } });
    assertTileConservation(state);
  });

  it('rejects out-of-turn and wrong-phase actions', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    expect(() => drawFromStock(state, 1)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));
    const starterTile = state.hands[0][0]!;
    firstDiscard(state, 0, starterTile.id);

    expect(() => drawFromStock(state, 0)).toThrowError(expect.objectContaining({ code: 'NOT_YOUR_TURN' }));
    expect(() => takeDiscard(state, 0)).toThrowError(expect.objectContaining({ code: 'NOT_YOUR_TURN' }));
    expect(() => discardTile(state, 1, state.hands[1][0]!.id)).toThrowError(
      expect.objectContaining({ code: 'WRONG_PHASE' }),
    );
    expect(() => discardTile(state, 0, state.hands[0][0]!.id)).toThrowError(
      expect.objectContaining({ code: 'NOT_YOUR_TURN' }),
    );
    expect(state.hands[0]).toHaveLength(14);
  });

  it('draw → discard → next turn, and enforces no double draws', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    const starterTile = state.hands[0][0]!;
    firstDiscard(state, 0, starterTile.id);
    const stockBefore = state.stock.length;

    const drawn = drawFromStock(state, 1);
    expect(drawn.id).toBe(state.hands[1][state.hands[1].length - 1]!.id);
    expect(state.stock.length).toBe(stockBefore - 1);
    expect(state.hands[1]).toHaveLength(15);
    expect(state.phase).toBe('awaiting-discard');
    expect(state.turnSeat).toBe(1);
    expect(state.drawnTileId).toBe(drawn.id);
    expect(state.drawnFromDiscard).toBe(false);

    expect(() => drawFromStock(state, 1)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));
    expect(() => takeDiscard(state, 1)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));

    // A player may discard the tile they just drew from the stock.
    const won = discardTile(state, 1, drawn.id);
    expect(won).toBe(false);
    expect(state.hands[1]).toHaveLength(14);
    expect(state.phase).toBe('awaiting-draw');
    expect(state.turnSeat).toBe(2);
    expect(state.drawnTileId).toBeNull();
    expect(state.discards[state.discards.length - 1]).toMatchObject({ bySeat: 1, tile: { id: drawn.id } });
    assertTileConservation(state);
  });

  it('rejects discarding a tile that is not in hand', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    drawFromStock(state, 1);
    expect(() => discardTile(state, 1, state.hands[2][0]!.id)).toThrowError(
      expect.objectContaining({ code: 'TILE_NOT_IN_HAND' }),
    );
  });

  it('take discard: adds the previous discard, locks it for the turn, and advances', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    const starterTile = state.hands[0][0]!;
    firstDiscard(state, 0, starterTile.id);
    const stockBefore = state.stock.length;

    const taken = takeDiscard(state, 1);
    expect(taken.id).toBe(starterTile.id);
    expect(state.stock.length).toBe(stockBefore); // taking a discard does not consume the stock
    expect(state.discards).toHaveLength(0);
    expect(state.hands[1]).toHaveLength(15);
    expect(state.phase).toBe('awaiting-discard');
    expect(state.drawnFromDiscard).toBe(true);
    expect(state.drawnTileId).toBe(taken.id);

    // The taken discard is locked for this turn.
    expect(() => discardTile(state, 1, taken.id)).toThrowError(
      expect.objectContaining({ code: 'TAKEN_DISCARD_LOCKED' }),
    );

    const other = state.hands[1].find((t) => t.id !== taken.id)!;
    const won = discardTile(state, 1, other.id);
    expect(won).toBe(false);
    expect(state.turnSeat).toBe(2);
    expect(state.phase).toBe('awaiting-draw');
    // The discards pile now holds the newly discarded tile only (taken one is in seat 1's hand).
    expect(state.discards[state.discards.length - 1]).toMatchObject({ bySeat: 1, tile: { id: other.id } });
    expect(state.hands[1].some((t) => t.id === taken.id)).toBe(true);
    assertTileConservation(state);

    // Next player can take seat 1's discard.
    const taken2 = takeDiscard(state, 2);
    expect(taken2.id).toBe(other.id);
    expect(state.hands[2]).toHaveLength(15);
  });

  it('only the most recent discard is available (after a draw and discard, the old discard is buried)', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    const first = state.hands[0][0]!;
    firstDiscard(state, 0, first.id);
    drawFromStock(state, 1);
    const discard1 = state.hands[1][0]!;
    discardTile(state, 1, discard1.id);
    // Seat 1 drew from stock, so seat 0's discard remains on the pile under seat 1's.
    expect(state.discards.map((d) => d.tile.id)).toEqual([first.id, discard1.id]);
    const taken = takeDiscard(state, 2);
    expect(taken.id).toBe(discard1.id);
    expect(state.discards.map((d) => d.tile.id)).toEqual([first.id]);
  });

  it('cannot take a discard when there is none', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    // Starter holding 15 can only discard, never draw or take.
    expect(() => takeDiscard(state, 0)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));
    // After the first discard is taken, the pile is empty; seat 2 cannot draw it.
    firstDiscard(state, 0, state.hands[0][0]!.id);
    takeDiscard(state, 1);
    const other = state.hands[1][0]!.id;
    discardTile(state, 1, other);
    takeDiscard(state, 2); // takes the only discard
    expect(state.discards).toHaveLength(0);
    discardTile(state, 2, state.hands[2][0]!.id);
    expect(state.discards).toHaveLength(1);
    assertTileConservation(state);
  });

  it('rotates turns 0 → 1 → 2 → 3 → 0', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    for (const expected of [1, 2, 3, 0]) {
      expect(state.turnSeat).toBe(expected);
      const drawn = drawFromStock(state, expected as 0 | 1 | 2 | 3);
      discardTile(state, expected as 0 | 1 | 2 | 3, drawn.id);
    }
    expect(state.turnSeat).toBe(1);
    assertTileConservation(state);
  });
});

describe('winning', () => {
  it('starter can win with the very first discard (remaining 14 tiles valid)', () => {
    const winning14 = 'R4 R5 R6 B10 B11 B12 B13 K2 Y2 B2 R7 Y7 B7 K7';
    const deck = buildRiggedDeck(0, {
      indicator: 'K9',
      hands: [`${winning14} Y13`, null, null, null],
    });
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck });
    expect(state.okey).toEqual({ color: 'black', number: 10 });
    const extra = findTile(state, (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 13);
    const won = firstDiscard(state, 0, extra.id);
    expect(won).toBe(true);
    expect(state.phase).toBe('round-over');
    expect(state.winnerSeat).toBe(0);
    expect(state.winInfo).not.toBeNull();
    expect(state.winInfo!.type).toBe('standard');
    expect(state.winInfo!.sevenPairs).toBe(false);
    expect(state.winInfo!.okeyDiscard).toBe(false);
    expect(state.winInfo!.discardedTile.id).toBe(extra.id);
    expect(state.winInfo!.groups.reduce((n, g) => n + g.tiles.length, 0)).toBe(14);
    expect(state.result).toEqual({ kind: 'win', winnerSeat: 0, winInfo: state.winInfo });
    assertTileConservation(state);
    // No further actions after a win.
    expect(() => drawFromStock(state, 1)).toThrowError(expect.objectContaining({ code: 'ROUND_OVER' }));
    expect(() => discardTile(state, 1, state.hands[1][0]!.id)).toThrowError(
      expect.objectContaining({ code: 'ROUND_OVER' }),
    );
  });

  it('winning by discarding a real Okey tile is flagged for the bonus', () => {
    const winning14 = 'B1 B2 B3 Y6 Y7 Y8 Y9 K2 R2 B2 R10 Y10 B10 K10';
    const deck = buildRiggedDeck(0, {
      indicator: 'R4',
      hands: [`${winning14} O`, null, null, null],
    });
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck });
    expect(state.okey).toEqual({ color: 'red', number: 5 });
    const okeyTile = state.hands[0].find((t) => t.id.startsWith('red-5-'))!;
    const won = firstDiscard(state, 0, okeyTile.id);
    expect(won).toBe(true);
    expect(state.winInfo!.okeyDiscard).toBe(true);
    expect(state.winInfo!.sevenPairs).toBe(false);
  });

  it('winning with seven pairs is flagged as seven-pairs', () => {
    const pairs = 'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 K9';
    const deck = buildRiggedDeck(0, {
      indicator: 'B13', // Okey = B1
      hands: [`${pairs} Y12`, null, null, null],
    });
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck });
    expect(state.okey).toEqual({ color: 'blue', number: 1 });
    const extra = state.hands[0].find((t) => t.kind === 'number' && t.color === 'yellow' && t.number === 12)!;
    const won = firstDiscard(state, 0, extra.id);
    expect(won).toBe(true);
    expect(state.winInfo!.sevenPairs).toBe(true);
    expect(state.winInfo!.type).toBe('seven-pairs');
    expect(state.winInfo!.groups).toHaveLength(7);
    expect(state.winInfo!.okeyDiscard).toBe(false);
  });

  it('a non-starter can draw the winning tile and win by discarding a junk tile', () => {
    const deck = buildRiggedDeck(0, {
      indicator: 'K9', // Okey = K10 (not in the winning hand)
      hands: [
        'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9',
        'R4 R5 R6 B10 B11 B12 K2 Y2 B2 R7 Y7 B7 K7 Y12',
        null,
        null,
      ],
      stockTop: ['B13'],
    });
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    const drawn = drawFromStock(state, 1);
    expect(drawn).toMatchObject({ kind: 'number', color: 'blue', number: 13 });
    expect(state.hands[1]).toHaveLength(15);
    const junk = state.hands[1].find((t) => t.kind === 'number' && t.color === 'yellow' && t.number === 12)!;
    const won = discardTile(state, 1, junk.id);
    expect(won).toBe(true);
    expect(state.winnerSeat).toBe(1);
    expect(state.turnSeat).toBe(1);
    expect(state.winInfo!.discardedTile.id).toBe(junk.id);
    expect(state.winInfo!.groups.reduce((n, g) => n + g.tiles.length, 0)).toBe(14);
    assertTileConservation(state);
  });

  it('a false joker as the final discard does NOT trigger the real-Okey bonus', () => {
    const winning14 = 'B1 B2 B3 Y6 Y7 Y8 Y9 K2 R2 B2 R10 Y10 B10 K10';
    const deck = buildRiggedDeck(0, {
      indicator: 'R4', // Okey = R5, false joker acts as R5
      hands: [`${winning14} F`, null, null, null],
    });
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck });
    const fj = state.hands[0].find((t) => t.kind === 'false-joker')!;
    const won = firstDiscard(state, 0, fj.id);
    expect(won).toBe(true);
    expect(state.winInfo!.okeyDiscard).toBe(false);
  });
});

describe('exhausted stock', () => {
  it('ends the round as a draw when the player to move declines the last discard', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    // Simulate all stock tiles having been drawn and discarded without a winner.
    state.stock = [];
    state.turnSeat = 1;
    state.phase = 'awaiting-draw';

    expect(() => drawFromStock(state, 1)).toThrowError(expect.objectContaining({ code: 'STOCK_EMPTY' }));
    passEmptyStock(state, 1);
    expect(state.phase).toBe('round-over');
    expect(state.result).toEqual({ kind: 'draw', winnerSeat: null, winInfo: null });
    expect(state.winnerSeat).toBeNull();
    expect(() => passEmptyStock(state, 2)).toThrowError(expect.objectContaining({ code: 'ROUND_OVER' }));
  });

  it('cannot pass while stock tiles remain', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    expect(() => passEmptyStock(state, 1)).toThrowError(expect.objectContaining({ code: 'STOCK_NOT_EMPTY' }));
  });

  it('with empty stock, the player may still take the previous discard and attempt to win', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    const starterTile = state.hands[0][0]!;
    firstDiscard(state, 0, starterTile.id);
    state.stock = [];
    const taken = takeDiscard(state, 1);
    expect(taken.id).toBe(starterTile.id);
    expect(state.hands[1]).toHaveLength(15);
    expect(() => discardTile(state, 1, taken.id)).toThrowError(
      expect.objectContaining({ code: 'TAKEN_DISCARD_LOCKED' }),
    );
    discardTile(state, 1, state.hands[1][0]!.id);
    expect(state.phase).toBe('awaiting-draw');
    expect(state.turnSeat).toBe(2);
    expect(state.stock).toHaveLength(0);
  });

  it('passEmptyStock is only allowed for the current player in the draw phase', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    firstDiscard(state, 0, state.hands[0][0]!.id);
    state.stock = [];
    expect(() => passEmptyStock(state, 2)).toThrowError(expect.objectContaining({ code: 'NOT_YOUR_TURN' }));
  });
});

describe('error type', () => {
  it('throws GameRuleError instances with stable codes', () => {
    const state = createRound({ roundNumber: 1, starterSeat: 0, deck: idleDeck(0) });
    try {
      drawFromStock(state, 0);
      expect.unreachable('should throw');
    } catch (error) {
      expect(error).toBeInstanceOf(GameRuleError);
      expect((error as GameRuleError).code).toBe('WRONG_PHASE');
    }
  });
});
