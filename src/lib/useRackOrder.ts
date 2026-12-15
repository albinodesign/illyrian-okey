'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tile, TileFace } from '../engine/types';
import type { SortMode } from './preferences';
import { sortTiles } from './ui';
import { TILE_SIZE } from './tileMetrics';

interface StoredRack {
  mode?: SortMode;
  manual?: string[];
  /** Tile IDs that begin a visual group: extra space is shown before them in manual mode. */
  breaks?: string[];
}

function storageKey(code: string, roundNumber: number, seat: number): string {
  return `illyrian:rack:v2:${code}:${roundNumber}:${seat}`;
}

function readStored(key: string): StoredRack | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRack;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, data: StoredRack): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // private browsing / quota — ordering still works in memory
  }
}

function isSortMode(value: unknown): value is SortMode {
  return value === 'manual' || value === 'color' || value === 'number';
}

function mergeManual(manual: string[] | undefined, hand: Tile[]): string[] {
  const handIds = hand.map((t) => t.id);
  const handSet = new Set(handIds);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of manual ?? []) {
    if (handSet.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const id of handIds) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function normalizeBreaks(breaks: string[] | undefined, hand: Tile[]): string[] {
  const handSet = new Set(hand.map((t) => t.id));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of breaks ?? []) {
    if (handSet.has(id) && !seen.has(id) && result.length < TILE_SIZE.maxGroupBreaks) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/**
 * Per-round rack organization.
 *
 * - Manual ordering is always preserved; sorting by color/number is a live
 *   view over the same hand and never overwrites the manual order.
 * - Any tile can be marked as starting a new visual group ("group break").
 *   In manual mode this creates a wider space before that tile; up to four
 *   separators keep tiles readable on narrow phones.
 * - The hosting GameScreen is keyed per round, so initializers run once.
 */
export function useRackOrder({
  roomCode,
  roundNumber,
  seat,
  hand,
  okey,
  defaultMode,
}: {
  roomCode: string;
  roundNumber: number;
  seat: number;
  hand: Tile[];
  okey: TileFace;
  defaultMode: SortMode;
}) {
  const key = storageKey(roomCode, roundNumber, seat);
  const initial = useRef<StoredRack | null | undefined>(undefined);
  if (initial.current === undefined) initial.current = readStored(key);
  const stored = initial.current;

  const [mode, setModeState] = useState<SortMode>(() =>
    stored && isSortMode(stored.mode) ? stored.mode : defaultMode,
  );
  const [manual, setManual] = useState<string[]>(() => mergeManual(stored?.manual, hand));
  const [breaks, setBreaks] = useState<string[]>(() => normalizeBreaks(stored?.breaks, hand));

  const handKey = hand.map((t) => t.id).join(',');

  useEffect(() => {
    setManual((prev) => {
      const next = mergeManual(prev, hand);
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) return prev;
      return next;
    });
    setBreaks((prev) => {
      const next = normalizeBreaks(prev, hand);
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) return prev;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey]);

  useEffect(() => {
    writeStored(key, { mode, manual, breaks });
  }, [key, mode, manual, breaks]);

  const tilesById = useMemo(() => new Map(hand.map((t) => [t.id, t])), [hand]);

  const orderedTiles = useMemo(() => {
    if (mode === 'manual') {
      const ordered: Tile[] = [];
      for (const id of manual) {
        const tile = tilesById.get(id);
        if (tile) ordered.push(tile);
      }
      if (ordered.length !== hand.length) {
        const included = new Set(ordered.map((t) => t.id));
        for (const tile of hand) if (!included.has(tile.id)) ordered.push(tile);
      }
      return ordered;
    }
    return sortTiles(hand, okey, mode);
  }, [mode, manual, hand, tilesById, okey]);

  const breakBefore = useMemo(() => new Set(mode === 'manual' ? breaks : []), [breaks, mode]);

  const setMode = useCallback((next: SortMode) => {
    setModeState(next);
  }, []);

  const reorderTo = useCallback(
    (ids: string[]) => {
      const valid = ids.filter((id) => tilesById.has(id));
      const seen = new Set(valid);
      for (const tile of hand) if (!seen.has(tile.id)) valid.push(tile.id);
      setModeState('manual');
      setManual(valid);
    },
    [hand, tilesById],
  );

  /** Toggles a visual group separator before `tileId`. Returns false when the limit is reached. */
  const toggleBreakBefore = useCallback(
    (tileId: string): boolean => {
      if (!tilesById.has(tileId)) return false;
      let allowed = true;
      setBreaks((prev) => {
        if (prev.includes(tileId)) {
          return prev.filter((id) => id !== tileId);
        }
        if (prev.length >= TILE_SIZE.maxGroupBreaks) {
          allowed = false;
          return prev;
        }
        return [...prev, tileId];
      });
      return allowed;
    },
    [tilesById],
  );

  const clearBreaks = useCallback(() => setBreaks([]), []);

  return {
    mode,
    setMode,
    reorderTo,
    orderedTiles,
    breakBefore,
    breakCount: breaks.length,
    toggleBreakBefore,
    clearBreaks,
  };
}
