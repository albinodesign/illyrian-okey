import type { CSSProperties } from 'react';

/**
 * Central physical tile metrics.
 *
 * Reference: standard Turkish Okey (melamine) tiles are commonly sold as
 * 27 × 40 mm (some sets 27 × 40 mm, others 4 × 2.7 cm footprints) — an
 * aspect ratio of 0.675. Every tile in the UI, from the rack to result
 * groups, uses this single ratio and shared size tokens.
 */
export const TILE_WIDTH_MM = 27;
export const TILE_HEIGHT_MM = 40;
export const TILE_ASPECT = TILE_WIDTH_MM / TILE_HEIGHT_MM;

export const TILE_SIZE = {
  /** Center table: indicator + Okey tiles. */
  tableSlot: 34,
  /** Center table: stock + discard pile faces. */
  tablePile: 40,
  /** Result overlays / group grids. */
  result: 30,
  /** Landscape center table. */
  tableSlotLandscape: 27,
  tablePileLandscape: 32,
  /** Rack sizing bounds. */
  rackMaxPortrait: 46,
  rackMaxLandscape: 48,
  rackMin: 24,
  /** Rack layout constants. */
  rackColumnsPortrait: 8,
  rackColumnsLandscape: 15,
  rackGapWide: 5,
  rackGapNarrow: 4,
  groupBreakGap: 10,
  groupHandleWidth: 16,
  maxGroupBreaks: 4,
} as const;

export function tileHeight(width: number): number {
  return Math.round((width / TILE_ASPECT) * 100) / 100;
}

export function tileBoxStyle(width: number): CSSProperties {
  return {
    '--tw': `${width}px`,
    '--th': `${tileHeight(width)}px`,
  } as CSSProperties;
}
