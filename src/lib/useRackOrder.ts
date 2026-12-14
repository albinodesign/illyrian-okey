'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tile, TileFace } from '../engine/types';
import type { SortMode } from './preferences';
import { sortTiles } from './ui';

interface StoredRack {
  mode?: SortMode;
  manual?: string[];
}

function storageKey(code: string, roundNumber: number, seat: number): string {
  return `illyrian:rack:${code}:${roundNumber}:${seat}`;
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

/**
 * Rack ordering: manual order is always preserved; color/number sorting is a
 * live view over the same hand. New tiles append to manual order. Dragging
 * switches to manual mode and saves the resulting order per room/round/seat.
 * The hosting component is keyed per round, so initializers run once per round.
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

  const handKey = hand.map((t) => t.id).join(',');
  const firstSync = useRef(true);

  // Sync new/removed tiles without disturbing the user's manual arrangement.
  useEffect(() => {
    if (firstSync.current) {
      firstSync.current = false;
      // Still make sure a stored manual array missing new ids gets completed.
    }
    setManual((prev) => {
      const next = mergeManual(prev, hand);
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) return prev;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey]);

  useEffect(() => {
    writeStored(key, { mode, manual });
  }, [key, mode, manual]);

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

  return { mode, setMode, reorderTo, orderedTiles, storageKey: key };
}
