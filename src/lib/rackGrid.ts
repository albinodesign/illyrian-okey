import { TILE_ASPECT } from './tileMetrics';

/**
 * Two-row Okey rack grid model.
 *
 * The rack is a 2 × 12 logical grid with fixed slot coordinates. Empty slots
 * are valid, persisted positions: moving tiles never compacts or removes the
 * player's gaps automatically. Slot coordinates live entirely on the client —
 * the server hand stays authoritative and is only referenced by tile id.
 */
export const RACK_ROWS = 2;
export const RACK_COLS = 12;
export const RACK_SLOT_COUNT = RACK_ROWS * RACK_COLS;

export type RackOrientation = 'portrait' | 'landscape';
export type RackSlots = Array<string | null>;

export interface RackCell {
  row: number;
  col: number;
  index: number;
}

export type RackDropIntent =
  | { kind: 'move'; row: number; col: number; index: number }
  | { kind: 'swap'; row: number; col: number; index: number }
  | {
      kind: 'insert';
      row: number;
      col: number;
      index: number;
      boundary: number;
      prefer: 'before' | 'after';
    };

export interface RackBoundary {
  tileId: string;
  row: number;
  col: number;
  index: number;
  prevTileId: string;
  prevCol: number;
  hasGap: boolean;
}

export interface RackGeometry {
  orientation: RackOrientation;
  rows: number;
  cols: number;
  tileW: number;
  tileH: number;
  gap: number;
  pitchX: number;
  shelfPadX: number;
  shelfPadTop: number;
  shelfGap: number;
  lipH: number;
  topPad: number;
  bottomPad: number;
  shelfH: number;
  shelfStride: number;
  rowStride: number;
  gridW: number;
  gridH: number;
  gridLeft: number;
  gridTop: number;
  boardW: number;
  boardH: number;
}

const LAYOUT = {
  visiblePortraitColumns: 8,
  shelfPadX: 6,
  shelfPadTop: 4,
  shelfGap: 5,
  lipPortrait: 9,
  lipLandscape: 8,
  topPadPortrait: 10,
  topPadLandscape: 8,
  bottomPad: 2,
  gapPortrait: 6,
  gapPortraitNarrow: 5,
  gapLandscape: 6,
  gapLandscapeNarrow: 5,
  portraitMaxTile: 44,
  portraitMinTile: 30,
  landscapeMaxTile: 46,
  landscapeMinTile: 30,
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function slotIndex(row: number, col: number, cols = RACK_COLS): number {
  return row * cols + col;
}

export function rowColOf(index: number, cols = RACK_COLS): { row: number; col: number } {
  return { row: Math.floor(index / cols), col: index % cols };
}

export function emptySlots(cols = RACK_COLS): RackSlots {
  return new Array<string | null>(RACK_ROWS * cols).fill(null);
}

/** Deterministic clean layout: upper row one tile longer on odd hands, left-aligned. */
export function defaultLayout(tileIds: string[], cols = RACK_COLS): RackSlots {
  const slots = emptySlots(cols);
  const topCount = Math.ceil(tileIds.length / 2);
  tileIds.forEach((id, i) => {
    let row = i < topCount ? 0 : 1;
    let col = i < topCount ? i : i - topCount;
    if (col >= cols) {
      // Defensive fallback for oversized hands: place into the next free slot.
      const placed = placeIncoming(slots, id, cols);
      slots.splice(0, slots.length, ...placed);
      return;
    }
    if (row >= RACK_ROWS) {
      row = RACK_ROWS - 1;
      col = cols - 1;
    }
    slots[slotIndex(row, col, cols)] = id;
  });
  return slots;
}

/**
 * Places a new tile after the rightmost occupied tile in each row (starting
 * with the upper row), so intentional gaps earlier in the row stay intact.
 */
export function placeIncoming(slots: RackSlots, tileId: string, cols = RACK_COLS): RackSlots {
  const next = slots.slice();
  for (let row = 0; row < RACK_ROWS; row++) {
    let rightmost = -1;
    for (let col = 0; col < cols; col++) {
      if (next[slotIndex(row, col, cols)] !== null) rightmost = col;
    }
    for (let col = rightmost + 1; col < cols; col++) {
      const idx = slotIndex(row, col, cols);
      if (next[idx] === null) {
        next[idx] = tileId;
        return next;
      }
    }
  }
  for (let row = 0; row < RACK_ROWS; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = slotIndex(row, col, cols);
      if (next[idx] === null) {
        next[idx] = tileId;
        return next;
      }
    }
  }
  return next;
}

/**
 * Reconciles a persisted arrangement with the authoritative hand:
 * - removes tiles that are no longer in hand (leaving their slot empty),
 * - preserves every surviving tile's exact slot and all empty gaps,
 * - places newly drawn/taken tiles in a predictable free slot.
 */
export function mergeSlots(prev: RackSlots | null | undefined, handIds: string[], cols = RACK_COLS): RackSlots {
  const handSet = new Set(handIds);
  const next = emptySlots(cols);
  const seen = new Set<string>();
  for (let i = 0; i < next.length; i++) {
    const id = Array.isArray(prev) ? prev[i] : null;
    if (typeof id === 'string' && handSet.has(id) && !seen.has(id)) {
      next[i] = id;
      seen.add(id);
    }
  }
  for (const id of handIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const placed = placeIncoming(next, id, cols);
    for (let i = 0; i < next.length; i++) next[i] = placed[i] ?? null;
  }
  return next;
}

export function slotOf(slots: RackSlots, tileId: string, cols = RACK_COLS): RackCell | null {
  const index = slots.indexOf(tileId);
  if (index === -1) return null;
  const { row, col } = rowColOf(index, cols);
  return { row, col, index };
}

export function tileIdsInOrder(slots: RackSlots): string[] {
  const ids: string[] = [];
  for (const id of slots) if (typeof id === 'string') ids.push(id);
  return ids;
}

export function groupBoundaries(slots: RackSlots, cols = RACK_COLS): RackBoundary[] {
  const boundaries: RackBoundary[] = [];
  for (let row = 0; row < RACK_ROWS; row++) {
    let prev: { id: string; col: number } | null = null;
    for (let col = 0; col < cols; col++) {
      const idx = slotIndex(row, col, cols);
      const id = slots[idx];
      if (typeof id !== 'string') continue;
      if (prev) {
        boundaries.push({
          tileId: id,
          row,
          col,
          index: idx,
          prevTileId: prev.id,
          prevCol: prev.col,
          hasGap: col > prev.col + 1,
        });
      }
      prev = { id, col };
    }
  }
  return boundaries;
}

/**
 * Opens one logical gap slot before a tile, or closes one existing gap slot.
 * Returns null if the operation is impossible (e.g. the row is completely full).
 */
export function toggleGapBefore(
  slots: RackSlots,
  tileId: string,
  cols = RACK_COLS,
): { slots: RackSlots; added: boolean } | null {
  const cell = slotOf(slots, tileId, cols);
  if (!cell) return null;
  const { row, col } = cell;
  const rowStart = row * cols;
  let prevCol = -1;
  for (let c = col - 1; c >= 0; c--) {
    if (slots[rowStart + c] !== null) {
      prevCol = c;
      break;
    }
  }
  if (prevCol === -1) return null;
  const hasGap = col > prevCol + 1;
  const next = slots.slice();

  if (hasGap) {
    // Remove one empty slot from the gap block and shift the whole suffix left.
    for (let c = col - 1; c < cols - 1; c++) next[rowStart + c] = next[rowStart + c + 1]!;
    next[rowStart + cols - 1] = null;
    return { slots: next, added: false };
  }

  // Open one gap at the tile's current slot.
  let rightEmpty = -1;
  for (let c = col + 1; c < cols; c++) {
    if (next[rowStart + c] === null) {
      rightEmpty = c;
      break;
    }
  }
  if (rightEmpty !== -1) {
    for (let c = rightEmpty; c > col; c--) next[rowStart + c] = next[rowStart + c - 1]!;
    next[rowStart + col] = null;
    return { slots: next, added: true };
  }
  let leftEmpty = -1;
  for (let c = col - 1; c >= 0; c--) {
    if (next[rowStart + c] === null) {
      leftEmpty = c;
      break;
    }
  }
  if (leftEmpty !== -1) {
    for (let c = leftEmpty; c < col - 1; c++) next[rowStart + c] = next[rowStart + c + 1]!;
    next[rowStart + col - 1] = null;
    return { slots: next, added: true };
  }
  return null;
}

/**
 * Applies a drop to the grid.
 * - empty target: move there (the source slot becomes an intentional gap),
 * - occupied target centre: swap the two tiles,
 * - occupied target edge / gap: insert at that boundary, shifting the row
 *   into an available slot (or swapping when the row is completely full).
 *
 * Returns the same array reference for a no-op.
 */
export function applyDrop(slots: RackSlots, sourceIndex: number, intent: RackDropIntent, cols = RACK_COLS): RackSlots {
  const src = slots[sourceIndex];
  if (typeof src !== 'string') return slots;

  if (intent.kind === 'move') {
    if (intent.index === sourceIndex || slots[intent.index] !== null) return slots;
    const next = slots.slice();
    next[sourceIndex] = null;
    next[intent.index] = src;
    return next;
  }

  if (intent.kind === 'swap') {
    if (intent.index === sourceIndex) return slots;
    const other = slots[intent.index];
    if (typeof other !== 'string') {
      if (slots[intent.index] !== null) return slots;
      const next = slots.slice();
      next[sourceIndex] = null;
      next[intent.index] = src;
      return next;
    }
    const next = slots.slice();
    next[sourceIndex] = other;
    next[intent.index] = src;
    return next;
  }

  // Insert with shift, keeping all other gaps intact.
  const row = intent.row;
  const boundary = clamp(intent.boundary, 0, cols);
  const rowStart = row * cols;
  const next = slots.slice();
  next[sourceIndex] = null;
  const rowArr = next.slice(rowStart, rowStart + cols);

  let prev = -1;
  for (let c = boundary - 1; c >= 0; c--) {
    if (rowArr[c] !== null) {
      prev = c;
      break;
    }
  }
  let nextOccupied = -1;
  for (let c = boundary; c < cols; c++) {
    if (rowArr[c] !== null) {
      nextOccupied = c;
      break;
    }
  }
  const q = nextOccupied === -1 ? cols : nextOccupied;

  const holes: number[] = [];
  for (let c = prev + 1; c < q; c++) {
    if (rowArr[c] === null) holes.push(c);
  }
  if (holes.length > 0) {
    const target = intent.prefer === 'before' && q < cols ? holes[holes.length - 1]! : holes[0]!;
    rowArr[target] = src;
    for (let c = 0; c < cols; c++) next[rowStart + c] = rowArr[c] ?? null;
    return next;
  }

  if (q < cols) {
    let rightEmpty = -1;
    for (let c = q; c < cols; c++) {
      if (rowArr[c] === null) {
        rightEmpty = c;
        break;
      }
    }
    if (rightEmpty !== -1) {
      for (let c = rightEmpty; c > q; c--) rowArr[c] = rowArr[c - 1]!;
      rowArr[q] = src;
      for (let c = 0; c < cols; c++) next[rowStart + c] = rowArr[c] ?? null;
      return next;
    }
  }

  let leftEmpty = -1;
  for (let c = boundary - 1; c >= 0; c--) {
    if (rowArr[c] === null) {
      leftEmpty = c;
      break;
    }
  }
  if (leftEmpty !== -1 && boundary > 0) {
    for (let c = leftEmpty; c < boundary - 1; c++) rowArr[c] = rowArr[c + 1]!;
    rowArr[boundary - 1] = src;
    for (let c = 0; c < cols; c++) next[rowStart + c] = rowArr[c] ?? null;
    return next;
  }

  // Row is completely full and the source came from the other row: swap.
  const fallbackCol = clamp(intent.col, 0, cols - 1);
  const fallbackIndex = slotIndex(row, fallbackCol, cols);
  const other = slots[fallbackIndex];
  if (typeof other === 'string' && fallbackIndex !== sourceIndex) {
    const swapped = slots.slice();
    swapped[sourceIndex] = other;
    swapped[fallbackIndex] = src;
    return swapped;
  }
  return slots;
}

export function dropIntentKey(intent: RackDropIntent | null): string {
  if (!intent) return '';
  if (intent.kind === 'insert') {
    return `insert:${intent.row}:${intent.boundary}:${intent.prefer}`;
  }
  return `${intent.kind}:${intent.row}:${intent.col}`;
}

/**
 * Resolves a pointer position (in grid-local CSS pixels) to the nearest
 * logical slot and one consistent drop intent:
 * - empty slot → move
 * - occupied slot centre → swap
 * - occupied slot edge or the gap between slots → insert before/after
 */
export function resolveDropIntent(
  localX: number,
  localY: number,
  slots: RackSlots,
  sourceIndex: number,
  metrics: { tileW: number; tileH: number; pitchX: number; rowStride: number; cols?: number },
): RackDropIntent | null {
  const cols = metrics.cols ?? RACK_COLS;
  const { tileW, tileH, pitchX, rowStride } = metrics;
  const gap = pitchX - tileW;
  const gridW = cols * tileW + (cols - 1) * gap;
  const gridH = (RACK_ROWS - 1) * rowStride + tileH;
  const marginX = tileW * 0.75;
  const marginY = tileH * 0.55;
  if (localX < -marginX || localX > gridW + marginX || localY < -marginY || localY > gridH + marginY) {
    return null;
  }
  const col = clamp(Math.round((localX - tileW / 2) / pitchX), 0, cols - 1);
  const row = clamp(Math.round((localY - tileH / 2) / rowStride), 0, RACK_ROWS - 1);
  const index = slotIndex(row, col, cols);
  if (index === sourceIndex) return null;
  const occupant = slots[index];
  if (occupant === null) return { kind: 'move', row, col, index };
  const localSlotX = localX - col * pitchX;
  const edge = tileW * 0.24;
  if (localSlotX < edge) {
    return { kind: 'insert', row, col, index, boundary: col, prefer: 'before' };
  }
  if (localSlotX > tileW - edge) {
    return { kind: 'insert', row, col, index, boundary: col + 1, prefer: 'after' };
  }
  return { kind: 'swap', row, col, index };
}

/**
 * Computes physical rack geometry for the current orientation and available
 * width. Landscape always fits all 12 columns and two rows; portrait shows
 * eight comfortable columns at a time and lets the board scroll horizontally.
 */
export function computeRackGeometry({
  orientation,
  containerWidth,
  viewportHeight,
}: {
  orientation: RackOrientation;
  containerWidth: number;
  viewportHeight: number;
}): RackGeometry {
  const landscape = orientation === 'landscape';
  const cw = containerWidth > 0 ? containerWidth : landscape ? 640 : 340;
  const compactLandscape = landscape && viewportHeight > 0 && viewportHeight <= 360;
  const gap = landscape
    ? cw < 470
      ? LAYOUT.gapLandscapeNarrow
      : LAYOUT.gapLandscape
    : cw < 300
      ? LAYOUT.gapPortraitNarrow
      : LAYOUT.gapPortrait;
  const shelfPadX = LAYOUT.shelfPadX;
  const shelfPadTop = compactLandscape ? 3 : LAYOUT.shelfPadTop;
  const shelfGap = compactLandscape ? 3 : LAYOUT.shelfGap;
  const bottomPad = compactLandscape ? 0 : LAYOUT.bottomPad;
  const topPad = compactLandscape ? 6 : landscape ? LAYOUT.topPadLandscape : LAYOUT.topPadPortrait;
  const lipH = compactLandscape ? 7 : landscape ? LAYOUT.lipLandscape : LAYOUT.lipPortrait;
  const available = Math.max(0, cw - shelfPadX * 2);

  let tileW: number;
  if (landscape) {
    const fit = (available - (RACK_COLS - 1) * gap) / RACK_COLS;
    let maxW: number = LAYOUT.landscapeMaxTile;
    if (viewportHeight > 0 && viewportHeight < 376) {
      // Short landscape viewports: keep both rows plus the control bar on screen.
      maxW = Math.min(maxW, Math.max(LAYOUT.landscapeMinTile, (viewportHeight - 231) * (TILE_ASPECT / 2)));
    }
    tileW = Math.max(LAYOUT.landscapeMinTile, Math.min(maxW, fit));
  } else {
    const fit = (available - (LAYOUT.visiblePortraitColumns - 1) * gap) / LAYOUT.visiblePortraitColumns;
    tileW = Math.max(LAYOUT.portraitMinTile, Math.min(LAYOUT.portraitMaxTile, fit));
  }
  tileW = round2(tileW);
  const tileH = round2(tileW / TILE_ASPECT);
  const pitchX = tileW + gap;
  const gridW = RACK_COLS * tileW + (RACK_COLS - 1) * gap;
  const shelfH = shelfPadTop + tileH;
  const shelfStride = shelfH + shelfGap;
  const rowStride = shelfStride;
  const gridH = rowStride + tileH;
  const boardW = landscape ? cw : Math.max(cw, gridW + shelfPadX * 2);
  const boardH = topPad + 2 * shelfH + shelfGap + bottomPad;
  const gridLeft = landscape ? Math.max(shelfPadX, Math.round((boardW - gridW) / 2)) : shelfPadX;
  const gridTop = topPad + shelfPadTop;

  return {
    orientation,
    rows: RACK_ROWS,
    cols: RACK_COLS,
    tileW,
    tileH,
    gap,
    pitchX,
    shelfPadX,
    shelfPadTop,
    shelfGap,
    lipH,
    topPad,
    bottomPad,
    shelfH,
    shelfStride,
    rowStride,
    gridW,
    gridH,
    gridLeft,
    gridTop,
    boardW,
    boardH,
  };
}
