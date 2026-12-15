/**
 * Match settings shared by server validation, the scoring engine and the UI.
 * The defaults are the documented "Classic 20" ruleset of ILLYRIAN OKEY.
 */

import { isPlayerCount, type PlayerCount } from '../engine/types';

export type EndCondition = 'score-zero' | 'rounds' | 'either';

export interface MatchSettings {
  /** Number of active players at this table: 2, 3 or 4. Classic: 4. */
  playerCount: PlayerCount;
  /** Everyone starts with this many points. Classic: 20. */
  startingPoints: number;
  /** Points deducted from every opponent on an ordinary win. Classic: 2. */
  normalWinPenalty: number;
  /** Points deducted from every opponent on a seven-pairs win. Classic: 4. */
  sevenPairsPenalty: number;
  /** Points deducted from every opponent when the final discard is a real Okey tile. Classic: 4. */
  okeyDiscardPenalty: number;
  /** When the match ends. */
  endCondition: EndCondition;
  /** Round cap used by 'rounds' and 'either'. */
  roundLimit: number;
}

export const DEFAULT_MATCH_SETTINGS: MatchSettings = {
  playerCount: 4,
  startingPoints: 20,
  normalWinPenalty: 2,
  sevenPairsPenalty: 4,
  okeyDiscardPenalty: 4,
  endCondition: 'score-zero',
  roundLimit: 5,
};

export const SETTINGS_LIMITS = {
  startingPoints: { min: 10, max: 50, step: 5 },
  normalWinPenalty: { min: 1, max: 10, step: 1 },
  sevenPairsPenalty: { min: 1, max: 10, step: 1 },
  okeyDiscardPenalty: { min: 1, max: 10, step: 1 },
  roundLimit: { min: 1, max: 30, step: 1 },
} as const;

export type SettingsValidation =
  | { ok: true; value: MatchSettings }
  | { ok: false; errors: string[] };

function checkInt(
  errors: string[],
  key: string,
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    errors.push(`${key} must be an integer between ${min} and ${max}.`);
    return null;
  }
  return value;
}

export function validateMatchSettings(input: unknown): SettingsValidation {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null) {
    return { ok: false, errors: ['Settings must be an object.'] };
  }
  const raw = input as Record<string, unknown>;
  const playerCount = raw.playerCount === undefined ? 4 : raw.playerCount;
  if (!isPlayerCount(playerCount)) {
    errors.push('playerCount must be 2, 3 or 4.');
  }
  const startingPoints = checkInt(
    errors,
    'startingPoints',
    raw.startingPoints,
    SETTINGS_LIMITS.startingPoints.min,
    SETTINGS_LIMITS.startingPoints.max,
  );
  const normalWinPenalty = checkInt(
    errors,
    'normalWinPenalty',
    raw.normalWinPenalty,
    SETTINGS_LIMITS.normalWinPenalty.min,
    SETTINGS_LIMITS.normalWinPenalty.max,
  );
  const sevenPairsPenalty = checkInt(
    errors,
    'sevenPairsPenalty',
    raw.sevenPairsPenalty,
    SETTINGS_LIMITS.sevenPairsPenalty.min,
    SETTINGS_LIMITS.sevenPairsPenalty.max,
  );
  const okeyDiscardPenalty = checkInt(
    errors,
    'okeyDiscardPenalty',
    raw.okeyDiscardPenalty,
    SETTINGS_LIMITS.okeyDiscardPenalty.min,
    SETTINGS_LIMITS.okeyDiscardPenalty.max,
  );
  const roundLimit = checkInt(
    errors,
    'roundLimit',
    raw.roundLimit,
    SETTINGS_LIMITS.roundLimit.min,
    SETTINGS_LIMITS.roundLimit.max,
  );
  const endCondition = raw.endCondition;
  if (endCondition !== 'score-zero' && endCondition !== 'rounds' && endCondition !== 'either') {
    errors.push('endCondition must be score-zero, rounds or either.');
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      playerCount: playerCount as PlayerCount,
      startingPoints: startingPoints!,
      normalWinPenalty: normalWinPenalty!,
      sevenPairsPenalty: sevenPairsPenalty!,
      okeyDiscardPenalty: okeyDiscardPenalty!,
      endCondition: endCondition as EndCondition,
      roundLimit: roundLimit!,
    },
  };
}

export function settingsEqual(a: MatchSettings, b: MatchSettings): boolean {
  return (
    a.playerCount === b.playerCount &&
    a.startingPoints === b.startingPoints &&
    a.normalWinPenalty === b.normalWinPenalty &&
    a.sevenPairsPenalty === b.sevenPairsPenalty &&
    a.okeyDiscardPenalty === b.okeyDiscardPenalty &&
    a.endCondition === b.endCondition &&
    a.roundLimit === b.roundLimit
  );
}
