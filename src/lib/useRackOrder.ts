'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tile, TileFace } from '../engine/types';
import type { SortMode } from './preferences';
import { sortTiles } from './ui';
import {
  RACK_SLOT_COUNT,
  defaultLayout,
  emptySlots,
  mergeSlots,
  toggleGapBefore,
  type RackSlots,
} from './rackGrid';

interface StoredRack {
  mode?: SortMode;
  slots?: unknown;
}

function storageKey(code: string, roundNumber: number, seat: number): string {
  return `illyrian:rack:v3:${code}:${roundNumber}:${seat}`;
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
    // private browsing / quota — arrangement still works in memory
  }
}

function isSortMode(value: unknown): value is SortMode {
  return value === 'manual' || value === 'color' || value === 'number';
}

function sanitizeSlots(raw: unknown, handIds: string[]): RackSlots | null {
  if (!Array.isArray(raw)) return null;
  const candidate = emptySlots();
  for (let i = 0; i < Math.min(raw.length, RACK_SLOT_COUNT); i++) {
    const value = raw[i];
    candidate[i] = typeof value === 'string' ? value : null;
  }
  return mergeSlots(candidate, handIds);
}

function sameSlots(a: RackSlots, b: RackSlots): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Per-round, per-seat rack organization persisted in localStorage.
 *
 * - Manual mode stores an explicit 2 × 12 slot map; empty slots are intentional
 *   gaps and survive drags, discards, new draws and reconnects.
 * - Color and number modes are live sorted views laid out cleanly over the same
 *   hand. Dragging in a sorted view captures that arrangement into manual mode.
 * - Group mode toggles real empty gap slots before a tile instead of stretching
 *   flex spacing, so the visual grid stays pixel-consistent.
 * - Nothing here changes authoritative game state; it only references tile IDs.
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

  const handIds = useMemo(() => hand.map((tile) => tile.id), [hand]);
  const handKey = handIds.join(',');
  const handIdsRef = useRef(handIds);
  handIdsRef.current = handIds;

  const [mode, setModeState] = useState<SortMode>(() =>
    stored && isSortMode(stored.mode) ? stored.mode : defaultMode,
  );
  const [manualSlots, setManualSlots] = useState<RackSlots>(() => {
    const sanitized = stored ? sanitizeSlots(stored.slots, handIds) : null;
    return sanitized ?? defaultLayout(handIds);
  });
  const manualRef = useRef(manualSlots);
  manualRef.current = manualSlots;

  // Reconcile with the authoritative hand without disturbing chosen gaps.
  useEffect(() => {
    setManualSlots((prev) => {
      const next = mergeSlots(prev, handIdsRef.current);
      if (sameSlots(prev, next)) return prev;
      manualRef.current = next;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey]);

  useEffect(() => {
    writeStored(key, { mode, slots: manualSlots });
  }, [key, mode, manualSlots]);

  const slots = useMemo<RackSlots>(() => {
    if (mode === 'manual') return manualSlots;
    const sortedIds = sortTiles(hand, okey, mode).map((tile) => tile.id);
    return defaultLayout(sortedIds);
  }, [mode, manualSlots, hand, okey]);

  const setMode = useCallback((next: SortMode) => {
    setModeState(next);
  }, []);

  /** Captures a drop from the currently displayed rack into manual mode. */
  const applySlots = useCallback((next: RackSlots) => {
    const normalized = mergeSlots(next, handIdsRef.current);
    manualRef.current = normalized;
    setModeState('manual');
    setManualSlots(normalized);
  }, []);

  /** Adds or removes one empty gap slot before a tile. Returns false if the row is full. */
  const toggleBreakBefore = useCallback((tileId: string): boolean => {
    const result = toggleGapBefore(manualRef.current, tileId);
    if (!result) return false;
    manualRef.current = result.slots;
    setModeState('manual');
    setManualSlots(result.slots);
    return true;
  }, []);

  return {
    mode,
    setMode,
    slots,
    applySlots,
    toggleBreakBefore,
  };
}
