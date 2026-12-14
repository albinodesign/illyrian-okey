'use client';

import { clsx, type ClassValue } from 'clsx';
import type { Tile, TileColor, TileFace, NumberTile, WinningGroup } from '../engine/types';

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path (also used on LAN HTTP testing)
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export async function shareInvite(data: { title: string; text: string; url: string }): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share(data);
      return 'shared';
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    // fall back to copying below
  }
  const ok = await copyText(`${data.text}\n${data.url}`);
  return ok ? 'copied' : 'failed';
}

export function inviteUrlFor(code: string): string {
  if (typeof window === 'undefined') return `/room/${code}`;
  return `${window.location.origin}/room/${code}`;
}

// ---------------------------------------------------------------------------
// Tile presentation helpers (client side, no game rules here)
// ---------------------------------------------------------------------------

export const COLOR_ORDER: TileColor[] = ['red', 'yellow', 'blue', 'black'];

export const COLOR_NAMES: Record<TileColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  blue: 'Blue',
  black: 'Black',
};

export const COLOR_NAME_KEYS: Record<TileColor, string> = {
  red: 'color.red',
  yellow: 'color.yellow',
  blue: 'color.blue',
  black: 'color.black',
};

export const COLOR_LETTERS: Record<TileColor, string> = {
  red: 'R',
  yellow: 'Y',
  blue: 'B',
  black: 'K',
};

export function isWild(tile: Tile, okey: TileFace): boolean {
  return tile.kind === 'number' && tile.color === okey.color && tile.number === okey.number;
}

export function tileFace(tile: Tile, okey: TileFace): TileFace | null {
  if (tile.kind === 'false-joker') return okey;
  return { color: tile.color, number: tile.number };
}

export function tileColor(tile: Tile, okey: TileFace): TileColor | null {
  if (tile.kind === 'false-joker') return null;
  return tile.color;
}

export function muteOkeyTile(okey: TileFace): NumberTile {
  return {
    id: `okey-face-${okey.color}-${okey.number}`,
    kind: 'number',
    color: okey.color,
    number: okey.number,
    copy: 0,
  };
}

const SORT_COLOR: Record<TileColor, number> = { red: 0, yellow: 1, blue: 2, black: 3 };

/** Sorts a rack preview. Wild tiles first, then false jokers, then numbered tiles. */
export function sortTiles(tiles: Tile[], okey: TileFace, mode: 'color' | 'number' | 'manual'): Tile[] {
  if (mode === 'manual') return tiles;
  const rank = (tile: Tile): number => {
    if (isWild(tile, okey)) return 0;
    if (tile.kind === 'false-joker') return 1;
    return 2;
  };
  return tiles.slice().sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (a.kind !== 'number' || b.kind !== 'number') return a.id.localeCompare(b.id);
    if (mode === 'color') {
      return SORT_COLOR[a.color] - SORT_COLOR[b.color] || a.number - b.number || a.id.localeCompare(b.id);
    }
    return a.number - b.number || SORT_COLOR[a.color] - SORT_COLOR[b.color] || a.id.localeCompare(b.id);
  });
}

/** Groups a winning hand's represented numbers for readable captions. */
export function groupNumbers(group: WinningGroup): number[] {
  return group.tiles.map((gt) => gt.represents?.number ?? (gt.tile.kind === 'number' ? gt.tile.number : 0));
}

export function groupColor(group: WinningGroup): TileColor | null {
  if (group.kind === 'run' || group.kind === 'pair') return group.color ?? group.tiles[0]?.represents?.color ?? null;
  return null;
}

export function formatGroupCaption(
  group: WinningGroup,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (group.kind === 'pair') {
    const nums = groupNumbers(group);
    const allWild = group.tiles.every((gt) => gt.tile.id.startsWith('__wild__'));
    const color = groupColor(group);
    if (color && nums[0] && !allWild) {
      return `${t('result.pair')} · ${t(COLOR_NAME_KEYS[color])} ${nums[0]}`;
    }
    return `${t('result.pair')} · ${t('game.okey')}`;
  }
  if (group.kind === 'set') {
    return t('result.setLabel', { n: group.number ?? groupNumbers(group)[0] ?? 0 });
  }
  const color = groupColor(group);
  const nums = groupNumbers(group);
  const isWrap = nums.length >= 2 && nums[nums.length - 1] === 1;
  const label = isWrap ? nums.join('–') : `${nums[0]}–${nums[nums.length - 1]}`;
  return `${t('result.run')} · ${color ? t(COLOR_NAME_KEYS[color]) : ''} ${label}`.trim();
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function seatLabel(seat: number): string {
  return ['S', 'E', 'W', 'N'][seat] ?? String(seat);
}
