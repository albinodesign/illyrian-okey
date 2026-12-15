import { AVATAR_COUNT, NAME_MAX_LENGTH, NAME_MIN_LENGTH } from '../src/shared/protocol';

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F]/g;
const BIDI_OVERRIDES = /[\u202A-\u202E\u2066-\u2069]/g;

/** Returns a safe, trimmed display name or null when invalid. */
export function normalizeName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .normalize('NFC')
    .replace(CONTROL_CHARS, ' ')
    .replace(BIDI_OVERRIDES, '')
    .replace(/\s+/g, ' ')
    .trim();
  const length = Array.from(cleaned).length;
  if (length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) return null;
  if (!/[\p{L}\p{N}]/u.test(cleaned)) return null;
  return cleaned;
}

export function normalizeAvatarId(input: unknown): number | null {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < 0 || input >= AVATAR_COUNT) {
    return null;
  }
  return input;
}

export function namesEqual(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
