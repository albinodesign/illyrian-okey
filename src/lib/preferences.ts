import type { Language } from './i18n';

export type SortMode = 'manual' | 'color' | 'number';
export type MotionPreference = 'system' | 'full' | 'reduced';

export interface Preferences {
  language: Language;
  sound: boolean;
  haptics: boolean;
  motion: MotionPreference;
  sortMode: SortMode;
}

export interface LocalProfile {
  name: string;
  avatarId: number;
}

export const PREFS_STORAGE_KEY = 'illyrian:prefs:v1';
export const PROFILE_STORAGE_KEY = 'illyrian:profile:v1';

export const DEFAULT_PREFERENCES: Preferences = {
  language: 'en',
  sound: true,
  haptics: true,
  motion: 'system',
  sortMode: 'manual',
};

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function detectDefaultLanguage(): Language {
  if (!isBrowser()) return 'en';
  const stored = window.localStorage.getItem(PREFS_STORAGE_KEY);
  if (stored) return 'en';
  const nav = (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase();
  return nav.startsWith('sq') ? 'sq' : 'en';
}

export function loadPreferences(): Preferences {
  if (!isBrowser()) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES, language: detectDefaultLanguage() };
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const language: Language = parsed.language === 'sq' ? 'sq' : 'en';
    const motion: MotionPreference =
      parsed.motion === 'full' || parsed.motion === 'reduced' || parsed.motion === 'system'
        ? parsed.motion
        : 'system';
    const sortMode: SortMode =
      parsed.sortMode === 'color' || parsed.sortMode === 'number' || parsed.sortMode === 'manual'
        ? parsed.sortMode
        : 'manual';
    return {
      language,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : true,
      haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : true,
      motion,
      sortMode,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: Preferences): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage can be unavailable in private mode; preferences remain in memory.
  }
}

export function loadProfile(): LocalProfile {
  if (!isBrowser()) return { name: '', avatarId: 0 };
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { name: '', avatarId: 0 };
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    const name = typeof parsed.name === 'string' ? parsed.name.slice(0, 32) : '';
    const avatarId =
      typeof parsed.avatarId === 'number' && Number.isInteger(parsed.avatarId) && parsed.avatarId >= 0 && parsed.avatarId < 8
        ? parsed.avatarId
        : 0;
    return { name, avatarId };
  } catch {
    return { name: '', avatarId: 0 };
  }
}

export function saveProfile(profile: LocalProfile): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

/** Display-name validation mirroring the server (2–16 code points, letters/numbers). */
export function validateDisplayName(input: string): boolean {
  const cleaned = input.normalize('NFC').replace(/\s+/g, ' ').trim();
  const length = Array.from(cleaned).length;
  return length >= 2 && length <= 16 && /[\p{L}\p{N}]/u.test(cleaned);
}
