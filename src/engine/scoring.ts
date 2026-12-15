import { activeSeats, type Seat, type WinInfo } from './types';
import type { MatchSettings } from '../shared/settings';

/** Per-seat score lists sized to the active player count (2, 3 or 4). */
export type ScoreTuple = number[];

export interface PenaltyBreakdown {
  /** Points deducted from every non-winner. */
  penalty: number;
  reason: 'normal' | 'seven-pairs' | 'okey-discard' | 'seven-pairs+okey-discard';
  normal: number;
  sevenPairsBonus: number;
  okeyDiscardBonus: number;
}

/**
 * Classic 20-style scoring:
 * - ordinary win: normalWinPenalty (default 2)
 * - seven pairs: sevenPairsPenalty (default 4)
 * - discarding a real Okey tile: okeyDiscardPenalty (default 4)
 * Bonuses never stack: the largest applicable penalty is charged once.
 */
export function computePenalty(settings: MatchSettings, winInfo: WinInfo | null): PenaltyBreakdown {
  const normal = settings.normalWinPenalty;
  if (!winInfo) {
    return { penalty: 0, reason: 'normal', normal: 0, sevenPairsBonus: 0, okeyDiscardBonus: 0 };
  }
  const sevenPairsBonus = winInfo.sevenPairs ? settings.sevenPairsPenalty : 0;
  const okeyDiscardBonus = winInfo.okeyDiscard ? settings.okeyDiscardPenalty : 0;
  const penalty = Math.max(normal, sevenPairsBonus, okeyDiscardBonus);
  let reason: PenaltyBreakdown['reason'] = 'normal';
  if (winInfo.sevenPairs && winInfo.okeyDiscard) reason = 'seven-pairs+okey-discard';
  else if (winInfo.sevenPairs) reason = 'seven-pairs';
  else if (winInfo.okeyDiscard) reason = 'okey-discard';
  return { penalty, reason, normal, sevenPairsBonus, okeyDiscardBonus };
}

export type MatchEndReason = 'score-zero' | 'round-limit' | 'abandoned';

export function isMatchOverAfterRound(
  settings: MatchSettings,
  scores: ScoreTuple,
  roundsPlayed: number,
): { over: boolean; reason: MatchEndReason | null } {
  const hitZero = scores.some((s) => s <= 0);
  const roundCap = roundsPlayed >= settings.roundLimit;
  if (settings.endCondition === 'score-zero') {
    return hitZero ? { over: true, reason: 'score-zero' } : { over: false, reason: null };
  }
  if (settings.endCondition === 'rounds') {
    return roundCap ? { over: true, reason: 'round-limit' } : { over: false, reason: null };
  }
  if (hitZero) return { over: true, reason: 'score-zero' };
  if (roundCap) return { over: true, reason: 'round-limit' };
  return { over: false, reason: null };
}

export interface RoundScoreInput {
  scores: ScoreTuple;
  roundWins: ScoreTuple;
  roundsPlayed: number;
  winnerSeat: Seat | null;
  winInfo: WinInfo | null;
  settings: MatchSettings;
}

export interface RoundScoreOutput {
  scores: ScoreTuple;
  roundWins: ScoreTuple;
  roundsPlayed: number;
  deltas: ScoreTuple;
  penalty: number;
  penaltyReason: PenaltyBreakdown['reason'] | null;
  matchOver: boolean;
  matchEndReason: MatchEndReason | null;
}

/** Applies a round outcome to the running match totals. Pure and deterministic. */
export function applyRoundToScore(input: RoundScoreInput): RoundScoreOutput {
  const playerCount = input.scores.length;
  const scores = [...input.scores];
  const roundWins = [...input.roundWins];
  const deltas: ScoreTuple = new Array<number>(playerCount).fill(0);

  let penalty = 0;
  let penaltyReason: PenaltyBreakdown['reason'] | null = null;

  if (input.winnerSeat !== null && input.winInfo) {
    const breakdown = computePenalty(input.settings, input.winInfo);
    penalty = breakdown.penalty;
    penaltyReason = breakdown.reason;
    roundWins[input.winnerSeat] += 1;
    for (const seat of activeSeats(playerCount as 2 | 3 | 4)) {
      if (seat !== input.winnerSeat) {
        scores[seat] -= penalty;
        deltas[seat] = -penalty;
      }
    }
  }

  const roundsPlayed = input.roundsPlayed + 1;
  const end = isMatchOverAfterRound(input.settings, scores, roundsPlayed);
  return {
    scores,
    roundWins,
    roundsPlayed,
    deltas,
    penalty,
    penaltyReason,
    matchOver: end.over,
    matchEndReason: end.reason,
  };
}

// ---------------------------------------------------------------------------
// Match ranking
// ---------------------------------------------------------------------------

export interface RankingEntry {
  seat: Seat;
  /** Enriched by the server from the room roster so results survive players leaving. */
  name?: string;
  score: number;
  roundWins: number;
  rank: number;
  forfeited: boolean;
}

export interface MatchResult {
  winnerSeat: Seat;
  ranking: RankingEntry[];
  reason: MatchEndReason;
  endedAt: number;
}

/**
 * Final ranking. Higher score wins. Ties are broken by:
 * 1. more rounds won, 2. lower seat number (deterministic final fallback).
 * An abandoned match places the forfeiting player last and ranks the rest by
 * the same rules based on the scores at the moment of abandonment.
 */
export function buildMatchResult(args: {
  scores: ScoreTuple;
  roundWins: ScoreTuple;
  reason: MatchEndReason;
  endedAt: number;
  forfeitedSeat?: Seat | null;
}): MatchResult {
  const { scores, roundWins, reason, endedAt } = args;
  const forfeitedSeat = args.forfeitedSeat ?? null;

  const seats = scores.map((_, index) => index as Seat).sort((a, b) => {
    if (forfeitedSeat !== null) {
      if (a === forfeitedSeat && b !== forfeitedSeat) return 1;
      if (b === forfeitedSeat && a !== forfeitedSeat) return -1;
    }
    if (scores[b] !== scores[a]) return scores[b] - scores[a];
    if (roundWins[b] !== roundWins[a]) return roundWins[b] - roundWins[a];
    return a - b;
  });

  const ranking: RankingEntry[] = seats.map((seat, index) => ({
    seat,
    score: scores[seat],
    roundWins: roundWins[seat],
    rank: index + 1,
    forfeited: seat === forfeitedSeat,
  }));

  return {
    winnerSeat: ranking[0]!.seat,
    ranking,
    reason,
    endedAt,
  };
}
