import { describe, expect, it } from 'vitest';
import { buildTileSet, dealRound, shuffleTiles, turnOrderFrom, FULL_DECK_SIZE } from '../../src/engine/tiles';
import { createRound, discardTile, drawFromStock, firstDiscard, takeDiscard, assertTileConservation } from '../../src/engine/round';
import { applyRoundToScore, buildMatchResult, computePenalty } from '../../src/engine/scoring';
import { DEFAULT_MATCH_SETTINGS, validateMatchSettings } from '../../src/shared/settings';
import { GameRuleError, activeSeats, nextSeat, previousSeat, type PlayerCount, type Seat } from '../../src/engine/types';
import { buildRiggedDeck, seededRandomInt } from './helpers';

describe('multi-table deal (2, 3 and 4 players)', () => {
  const deck = shuffleTiles(buildTileSet(), seededRandomInt(31415));
  const cases: Array<{ players: PlayerCount; stock: number }> = [
    { players: 2, stock: 76 },
    { players: 3, stock: 62 },
    { players: 4, stock: 48 },
  ];

  it.each(cases)('deals 15 to the starter and 14 to everyone else for $players players ($stock stock)', ({ players, stock }) => {
    for (const starter of activeSeats(players)) {
      const dealt = dealRound(deck, starter, players);
      expect(dealt.hands).toHaveLength(players);
      expect(dealt.hands[starter]).toHaveLength(15);
      for (const seat of activeSeats(players)) {
        if (seat !== starter) expect(dealt.hands[seat]).toHaveLength(14);
      }
      expect(dealt.stock).toHaveLength(stock);
      const ids = [dealt.indicator.id, ...dealt.hands.flat().map((t) => t.id), ...dealt.stock.map((t) => t.id)];
      expect(ids).toHaveLength(FULL_DECK_SIZE);
      expect(new Set(ids).size).toBe(FULL_DECK_SIZE);
      expect(new Set(ids)).toEqual(new Set(deck.map((t) => t.id)));
    }
  });

  it('computes the stock from the active player count: 105 − 15 − 14×(n−1)', () => {
    for (const players of [2, 3, 4] as PlayerCount[]) {
      const dealt = dealRound(deck, 0, players);
      expect(dealt.stock.length).toBe(105 - 15 - 14 * (players - 1));
    }
  });

  it('rejects starters outside the active seats and invalid player counts', () => {
    expect(() => dealRound(deck, 2 as Seat, 2)).toThrow();
    expect(() => dealRound(deck, 3 as Seat, 3)).toThrow();
    expect(() => dealRound(deck, 0, 5 as PlayerCount)).toThrow();
    expect(() => createRound({ roundNumber: 1, starterSeat: 2, playerCount: 2, deck })).toThrowError(GameRuleError);
  });
});

describe('turn rotation with fewer players', () => {
  it('rotates seats 0 → 1 → 2 → 0 for three players', () => {
    expect(turnOrderFrom(0, 3)).toEqual([0, 1, 2]);
    expect(turnOrderFrom(2, 3)).toEqual([2, 0, 1]);
    expect(nextSeat(0, 3)).toBe(1);
    expect(nextSeat(2, 3)).toBe(0);
    expect(previousSeat(0, 3)).toBe(2);
  });

  it('rotates seats 0 ↔ 1 for two players', () => {
    expect(turnOrderFrom(1, 2)).toEqual([1, 0]);
    expect(nextSeat(0, 2)).toBe(1);
    expect(nextSeat(1, 2)).toBe(0);
    expect(previousSeat(0, 2)).toBe(1);
  });

  it('runs a complete three-player turn cycle, including taking the previous discard', () => {
    const hands: [string, string, string | null, null] = [
      'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9',
      'R2 R7 R8 B4 B6 Y2 Y4 Y6 K3 K5 K6 K8 K11 K12',
      'B2 B7 B8 Y7 Y8 K1 K2 K4 K7 K9 K10 K13 R1 R4',
      null,
    ];
    const deck = buildRiggedDeck(0, { indicator: 'K9', hands });
    const state = createRound({ roundNumber: 1, starterSeat: 0, playerCount: 3, deck });
    expect(state.playerCount).toBe(3);
    expect(state.hands).toHaveLength(3);
    expect(state.hands.map((h) => h.length)).toEqual([15, 14, 14]);
    expect(state.stock).toHaveLength(62);
    assertTileConservation(state);

    const first = state.hands[0][0]!;
    firstDiscard(state, 0, first.id);
    expect(state.turnSeat).toBe(1);
    const drawn = drawFromStock(state, 1);
    discardTile(state, 1, drawn.id);
    expect(state.turnSeat).toBe(2);

    // Seat 2 discards; then seat 0 (previous seat of 0 is 2 in a 3-player game) takes it.
    const secondDiscard = state.hands[2][0]!;
    drawFromStock(state, 2);
    discardTile(state, 2, secondDiscard.id);
    expect(state.turnSeat).toBe(0);
    expect(state.discards[state.discards.length - 1]).toMatchObject({ bySeat: 2, tile: { id: secondDiscard.id } });
    const taken = takeDiscard(state, 0);
    expect(taken.id).toBe(secondDiscard.id);
    expect(state.hands[0]).toHaveLength(15);
    assertTileConservation(state);
  });

  it('runs a two-player turn cycle and rejects out-of-turn actions', () => {
    const hands: [string, string, null, null] = [
      'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9',
      'R2 R7 R8 B4 B6 Y2 Y4 Y6 K3 K5 K6 K8 K11 K12',
      null,
      null,
    ];
    const deck = buildRiggedDeck(0, { indicator: 'K9', hands });
    const state = createRound({ roundNumber: 1, starterSeat: 0, playerCount: 2, deck });
    expect(state.hands.map((h) => h.length)).toEqual([15, 14]);
    expect(state.stock).toHaveLength(76);
    assertTileConservation(state);

    expect(() => drawFromStock(state, 1)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));
    firstDiscard(state, 0, state.hands[0][0]!.id);
    expect(state.turnSeat).toBe(1);
    expect(() => drawFromStock(state, 0)).toThrowError(expect.objectContaining({ code: 'NOT_YOUR_TURN' }));
    const drawn = drawFromStock(state, 1);
    discardTile(state, 1, drawn.id);
    expect(state.turnSeat).toBe(0);
    const second = drawFromStock(state, 0);
    discardTile(state, 0, second.id);
    expect(state.turnSeat).toBe(1);
    assertTileConservation(state);
  });
});

describe('scoring and ranking for 2/3 players', () => {
  const winInfo = {
    type: 'standard' as const,
    sevenPairs: false,
    okeyDiscard: false,
    discardedTile: buildTileSet()[0]!,
    groups: [],
  };

  it('deducts the penalty from every other active player only', () => {
    const two = applyRoundToScore({
      scores: [20, 20],
      roundWins: [0, 0],
      roundsPlayed: 0,
      winnerSeat: 0,
      winInfo,
      settings: DEFAULT_MATCH_SETTINGS,
    });
    expect(two.scores).toEqual([20, 18]);
    expect(two.deltas).toEqual([0, -2]);
    expect(two.roundWins).toEqual([1, 0]);

    const three = applyRoundToScore({
      scores: [20, 20, 20],
      roundWins: [0, 0, 0],
      roundsPlayed: 0,
      winnerSeat: 1,
      winInfo: { ...winInfo, sevenPairs: true, type: 'seven-pairs' },
      settings: DEFAULT_MATCH_SETTINGS,
    });
    expect(three.scores).toEqual([16, 20, 16]);
    expect(three.deltas).toEqual([-4, 0, -4]);
    expect(three.roundWins).toEqual([0, 1, 0]);
  });

  it('ends the match when a player hits zero in a two-player game', () => {
    const result = applyRoundToScore({
      scores: [2, 10],
      roundWins: [0, 1],
      roundsPlayed: 3,
      winnerSeat: 1,
      winInfo,
      settings: DEFAULT_MATCH_SETTINGS,
    });
    expect(result.scores).toEqual([0, 10]);
    expect(result.matchOver).toBe(true);
    expect(result.matchEndReason).toBe('score-zero');
  });

  it('ranks only the active players and handles ties and forfeits', () => {
    const two = buildMatchResult({ scores: [18, 20], roundWins: [0, 1], reason: 'score-zero', endedAt: 1 });
    expect(two.ranking).toHaveLength(2);
    expect(two.ranking.map((r) => [r.rank, r.seat])).toEqual([[1, 1], [2, 0]]);
    expect(two.winnerSeat).toBe(1);

    const three = buildMatchResult({ scores: [16, 16, 12], roundWins: [0, 2, 1], reason: 'round-limit', endedAt: 1 });
    expect(three.ranking.map((r) => r.seat)).toEqual([1, 0, 2]);
    expect(three.winnerSeat).toBe(1);

    const abandoned = buildMatchResult({
      scores: [20, 18, 16],
      roundWins: [0, 1, 0],
      reason: 'abandoned',
      endedAt: 1,
      forfeitedSeat: 0,
    });
    expect(abandoned.ranking.map((r) => r.seat)).toEqual([1, 2, 0]);
    expect(abandoned.ranking[2]).toMatchObject({ seat: 0, forfeited: true, rank: 3 });
  });

  it('penalty computation is independent of player count', () => {
    expect(computePenalty(DEFAULT_MATCH_SETTINGS, winInfo).penalty).toBe(2);
    expect(computePenalty(DEFAULT_MATCH_SETTINGS, { ...winInfo, okeyDiscard: true }).penalty).toBe(4);
  });
});

describe('settings with playerCount', () => {
  it('defaults to classic four players and accepts 2, 3 or 4 only', () => {
    expect(DEFAULT_MATCH_SETTINGS.playerCount).toBe(4);
    expect(validateMatchSettings({ ...DEFAULT_MATCH_SETTINGS, playerCount: 2 }).ok).toBe(true);
    expect(validateMatchSettings({ ...DEFAULT_MATCH_SETTINGS, playerCount: 3 }).ok).toBe(true);
    expect(validateMatchSettings({ ...DEFAULT_MATCH_SETTINGS, playerCount: 4 }).ok).toBe(true);
    for (const bad of [1, 5, 0, 2.5, '4', null]) {
      expect(validateMatchSettings({ ...DEFAULT_MATCH_SETTINGS, playerCount: bad }).ok, String(bad)).toBe(false);
    }
  });

  it('treats settings without playerCount as classic four (backward-compatible input)', () => {
    const { playerCount: _ignored, ...rest } = DEFAULT_MATCH_SETTINGS;
    const parsed = validateMatchSettings(rest);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.playerCount).toBe(4);
  });
});
