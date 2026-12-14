import { describe, expect, it } from 'vitest';
import {
  applyRoundToScore,
  buildMatchResult,
  computePenalty,
  isMatchOverAfterRound,
  type ScoreTuple,
} from '../../src/engine/scoring';
import {
  DEFAULT_MATCH_SETTINGS,
  SETTINGS_LIMITS,
  validateMatchSettings,
  type MatchSettings,
} from '../../src/shared/settings';
import { buildTileSet } from '../../src/engine/tiles';
import type { WinInfo } from '../../src/engine/types';

const ordinaryWin: WinInfo = {
  type: 'standard',
  sevenPairs: false,
  okeyDiscard: false,
  discardedTile: buildTileSet()[0]!,
  groups: [],
};
const okeyDiscardWin: WinInfo = { ...ordinaryWin, okeyDiscard: true };
const sevenPairsWin: WinInfo = { ...ordinaryWin, type: 'seven-pairs', sevenPairs: true };
const sevenPairsOkeyWin: WinInfo = { ...sevenPairsWin, okeyDiscard: true };

function settings(overrides: Partial<MatchSettings> = {}): MatchSettings {
  return { ...DEFAULT_MATCH_SETTINGS, ...overrides };
}

describe('penalty calculation', () => {
  it('uses the documented Classic 20 defaults (2 / 4 / 4)', () => {
    const s = settings();
    expect(computePenalty(s, ordinaryWin).penalty).toBe(2);
    expect(computePenalty(s, sevenPairsWin).penalty).toBe(4);
    expect(computePenalty(s, okeyDiscardWin).penalty).toBe(4);
    expect(computePenalty(s, sevenPairsOkeyWin).penalty).toBe(4);
    expect(computePenalty(s, null).penalty).toBe(0);
  });

  it('never stacks bonuses: it charges the largest applicable penalty once', () => {
    const s = settings({ normalWinPenalty: 2, sevenPairsPenalty: 5, okeyDiscardPenalty: 3 });
    expect(computePenalty(s, sevenPairsWin).penalty).toBe(5);
    expect(computePenalty(s, okeyDiscardWin).penalty).toBe(3);
    expect(computePenalty(s, sevenPairsOkeyWin).penalty).toBe(5);
    expect(computePenalty(s, sevenPairsOkeyWin).reason).toBe('seven-pairs+okey-discard');

    const s2 = settings({ normalWinPenalty: 7, sevenPairsPenalty: 5, okeyDiscardPenalty: 3 });
    expect(computePenalty(s2, sevenPairsOkeyWin).penalty).toBe(7);
    expect(computePenalty(s2, sevenPairsOkeyWin).reason).toBe('seven-pairs+okey-discard');
  });
});

describe('applying a round to match scores', () => {
  it('ordinary win: winner unchanged, each opponent loses 2', () => {
    const result = applyRoundToScore({
      scores: [20, 20, 20, 20],
      roundWins: [0, 0, 0, 0],
      roundsPlayed: 0,
      winnerSeat: 2,
      winInfo: ordinaryWin,
      settings: settings(),
    });
    expect(result.scores).toEqual([18, 18, 20, 18]);
    expect(result.deltas).toEqual([-2, -2, 0, -2]);
    expect(result.roundWins).toEqual([0, 0, 1, 0]);
    expect(result.roundsPlayed).toBe(1);
    expect(result.penalty).toBe(2);
    expect(result.matchOver).toBe(false);
    expect(result.matchEndReason).toBeNull();
  });

  it('seven pairs: opponents lose 4', () => {
    const result = applyRoundToScore({
      scores: [20, 20, 20, 20],
      roundWins: [0, 0, 0, 0],
      roundsPlayed: 0,
      winnerSeat: 1,
      winInfo: sevenPairsWin,
      settings: settings(),
    });
    expect(result.scores).toEqual([16, 20, 16, 16]);
    expect(result.penalty).toBe(4);
  });

  it('discarding the Okey: opponents lose 4', () => {
    const result = applyRoundToScore({
      scores: [20, 20, 20, 20],
      roundWins: [0, 0, 0, 0],
      roundsPlayed: 0,
      winnerSeat: 0,
      winInfo: okeyDiscardWin,
      settings: settings(),
    });
    expect(result.scores).toEqual([20, 16, 16, 16]);
    expect(result.penalty).toBe(4);
  });

  it('a drawn round changes no scores and awards no round win, but counts as a played round', () => {
    const result = applyRoundToScore({
      scores: [20, 18, 16, 14],
      roundWins: [1, 0, 2, 0],
      roundsPlayed: 3,
      winnerSeat: null,
      winInfo: null,
      settings: settings(),
    });
    expect(result.scores).toEqual([20, 18, 16, 14]);
    expect(result.deltas).toEqual([0, 0, 0, 0]);
    expect(result.roundWins).toEqual([1, 0, 2, 0]);
    expect(result.roundsPlayed).toBe(4);
    expect(result.penalty).toBe(0);
    expect(result.penaltyReason).toBeNull();
    expect(result.matchOver).toBe(false);
  });

  it('supports custom scoring settings', () => {
    const result = applyRoundToScore({
      scores: [30, 30, 30, 30],
      roundWins: [0, 0, 0, 0],
      roundsPlayed: 0,
      winnerSeat: 3,
      winInfo: ordinaryWin,
      settings: settings({ startingPoints: 30, normalWinPenalty: 3 }),
    });
    expect(result.scores).toEqual([27, 27, 27, 30]);
    expect(result.penalty).toBe(3);
  });

  it('does not mutate its input arrays', () => {
    const scores: ScoreTuple = [20, 20, 20, 20];
    const wins: ScoreTuple = [0, 0, 0, 0];
    applyRoundToScore({
      scores,
      roundWins: wins,
      roundsPlayed: 0,
      winnerSeat: 0,
      winInfo: ordinaryWin,
      settings: settings(),
    });
    expect(scores).toEqual([20, 20, 20, 20]);
    expect(wins).toEqual([0, 0, 0, 0]);
  });
});

describe('match-ending conditions', () => {
  it('score-zero: ends when any player reaches 0 or below', () => {
    const s = settings({ endCondition: 'score-zero' });
    expect(isMatchOverAfterRound(s, [4, 8, 12, 16], 3)).toEqual({ over: false, reason: null });
    expect(isMatchOverAfterRound(s, [2, 8, 12, 16], 3)).toEqual({ over: false, reason: null });
    expect(isMatchOverAfterRound(s, [0, 8, 12, 16], 3)).toEqual({ over: true, reason: 'score-zero' });
    expect(isMatchOverAfterRound(s, [-2, 8, 12, 16], 3)).toEqual({ over: true, reason: 'score-zero' });
  });

  it('rounds: ends exactly after the configured number of rounds even if scores are high', () => {
    const s = settings({ endCondition: 'rounds', roundLimit: 3 });
    expect(isMatchOverAfterRound(s, [20, 20, 20, 20], 2)).toEqual({ over: false, reason: null });
    expect(isMatchOverAfterRound(s, [20, 20, 20, 20], 3)).toEqual({ over: true, reason: 'round-limit' });
    // Fixed-round mode ignores zero scores until the round cap is reached.
    expect(isMatchOverAfterRound(s, [-4, 20, 20, 20], 2)).toEqual({ over: false, reason: null });
  });

  it('either: ends on the first of zero-score or round cap', () => {
    const s = settings({ endCondition: 'either', roundLimit: 5 });
    expect(isMatchOverAfterRound(s, [2, 10, 12, 14], 2)).toEqual({ over: false, reason: null });
    expect(isMatchOverAfterRound(s, [0, 10, 12, 14], 2)).toEqual({ over: true, reason: 'score-zero' });
    expect(isMatchOverAfterRound(s, [2, 10, 12, 14], 5)).toEqual({ over: true, reason: 'round-limit' });
  });

  it('reports match over on the round that pushes a player to zero', () => {
    const result = applyRoundToScore({
      scores: [2, 8, 12, 16],
      roundWins: [2, 1, 0, 0],
      roundsPlayed: 4,
      winnerSeat: 3,
      winInfo: ordinaryWin,
      settings: settings({ endCondition: 'score-zero' }),
    });
    expect(result.scores).toEqual([0, 6, 10, 16]);
    expect(result.matchOver).toBe(true);
    expect(result.matchEndReason).toBe('score-zero');
  });

  it('reports round-limit on the final scheduled round', () => {
    const result = applyRoundToScore({
      scores: [20, 20, 20, 20],
      roundWins: [0, 0, 0, 0],
      roundsPlayed: 2,
      winnerSeat: 0,
      winInfo: ordinaryWin,
      settings: settings({ endCondition: 'rounds', roundLimit: 3 }),
    });
    expect(result.roundsPlayed).toBe(3);
    expect(result.matchOver).toBe(true);
    expect(result.matchEndReason).toBe('round-limit');
  });
});

describe('final ranking', () => {
  it('ranks by score descending', () => {
    const result = buildMatchResult({
      scores: [12, 18, 0, 6],
      roundWins: [2, 1, 0, 1],
      reason: 'score-zero',
      endedAt: 1000,
    });
    expect(result.ranking.map((r) => r.seat)).toEqual([1, 0, 3, 2]);
    expect(result.ranking.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(result.winnerSeat).toBe(1);
    expect(result.reason).toBe('score-zero');
  });

  it('breaks score ties by rounds won, then by lower seat', () => {
    const result = buildMatchResult({
      scores: [16, 16, 16, 16],
      roundWins: [1, 3, 1, 2],
      reason: 'round-limit',
      endedAt: 1000,
    });
    expect(result.ranking.map((r) => r.seat)).toEqual([1, 3, 0, 2]);
    expect(result.winnerSeat).toBe(1);
  });

  it('places a forfeiting player last in an abandoned match', () => {
    const result = buildMatchResult({
      scores: [20, 18, 16, 2],
      roundWins: [0, 0, 0, 0],
      reason: 'abandoned',
      endedAt: 1000,
      forfeitedSeat: 0,
    });
    expect(result.ranking.map((r) => r.seat)).toEqual([1, 2, 3, 0]);
    expect(result.ranking[3]).toMatchObject({ seat: 0, rank: 4, forfeited: true });
    expect(result.winnerSeat).toBe(1);
  });
});

describe('settings validation', () => {
  it('accepts defaults and bounds', () => {
    expect(validateMatchSettings(DEFAULT_MATCH_SETTINGS).ok).toBe(true);
    const atMax = validateMatchSettings({
      startingPoints: SETTINGS_LIMITS.startingPoints.max,
      normalWinPenalty: 10,
      sevenPairsPenalty: 10,
      okeyDiscardPenalty: 10,
      endCondition: 'either',
      roundLimit: SETTINGS_LIMITS.roundLimit.max,
    });
    expect(atMax.ok).toBe(true);
  });

  it('rejects non-integers, out-of-range values and unknown conditions', () => {
    const cases: unknown[] = [
      null,
      {},
      { ...DEFAULT_MATCH_SETTINGS, startingPoints: 5 },
      { ...DEFAULT_MATCH_SETTINGS, startingPoints: 20.5 },
      { ...DEFAULT_MATCH_SETTINGS, normalWinPenalty: 0 },
      { ...DEFAULT_MATCH_SETTINGS, sevenPairsPenalty: 11 },
      { ...DEFAULT_MATCH_SETTINGS, okeyDiscardPenalty: '4' },
      { ...DEFAULT_MATCH_SETTINGS, endCondition: 'unsupported' },
      { ...DEFAULT_MATCH_SETTINGS, roundLimit: 0 },
      { ...DEFAULT_MATCH_SETTINGS, roundLimit: 31 },
    ];
    for (const input of cases) {
      expect(validateMatchSettings(input).ok, JSON.stringify(input)).toBe(false);
    }
  });
});
