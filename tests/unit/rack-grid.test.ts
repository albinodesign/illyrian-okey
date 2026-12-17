import { describe, expect, it } from 'vitest';
import {
  RACK_COLS,
  RACK_SLOT_COUNT,
  applyDrop,
  computeRackGeometry,
  defaultLayout,
  dropIntentKey,
  emptySlots,
  groupBoundaries,
  mergeSlots,
  resolveDropIntent,
  slotOf,
  tileIdsInOrder,
  toggleGapBefore,
  type RackSlots,
} from '../../src/lib/rackGrid';

function ids(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
}

function occupiedCount(slots: RackSlots): number {
  return slots.filter((slot) => slot !== null).length;
}

function expectInvariant(before: RackSlots, after: RackSlots): void {
  expect(after).toHaveLength(RACK_SLOT_COUNT);
  expect(occupiedCount(after)).toBe(occupiedCount(before));
  const beforeIds = tileIdsInOrder(before).sort();
  const afterIds = tileIdsInOrder(after).sort();
  expect(afterIds).toEqual(beforeIds);
  expect(new Set(afterIds).size).toBe(afterIds.length);
}

describe('rack grid layout', () => {
  it('creates a clean two-row layout with the upper row one tile longer on odd hands', () => {
    const hand15 = ids('t', 15);
    const layout15 = defaultLayout(hand15);
    expect(layout15).toHaveLength(24);
    expect(layout15.slice(0, 8)).toEqual(hand15.slice(0, 8));
    expect(layout15.slice(8, 12)).toEqual([null, null, null, null]);
    expect(layout15[12]).toBe(hand15[8]); // row 1 starts at slot index 12
    expect(layout15.slice(12, 19)).toEqual(hand15.slice(8));
    expect(layout15.slice(19, 24)).toEqual([null, null, null, null, null]);

    const hand14 = ids('h', 14);
    const layout14 = defaultLayout(hand14);
    expect(layout14.slice(0, 7)).toEqual(hand14.slice(0, 7));
    expect(layout14[7]).toBeNull();
    expect(layout14.slice(12, 19)).toEqual(hand14.slice(7));
    expect(layout14[19]).toBeNull();
  });

  it('reconciles a persisted grid with hand changes without collapsing gaps', () => {
    const hand = ids('t', 15);
    const layout = defaultLayout(hand);
    // Create an intentional gap in the upper row: move t0 to col 10.
    const moved = applyDrop(layout, 0, { kind: 'move', row: 0, col: 10, index: 10 });
    expect(moved[0]).toBeNull();
    expect(moved[10]).toBe('t1');

    // Discard t4 from col 3, leaving another gap.
    const afterDiscard = mergeSlots(moved, hand.filter((id) => id !== 't4'));
    expect(afterDiscard[3]).toBeNull();
    expect(afterDiscard[0]).toBeNull();
    expect(afterDiscard[10]).toBe('t1');

    // New tile arrives: appended after the row's rightmost occupied slot (col 10 → col 11).
    const afterDraw = mergeSlots(afterDiscard, [...hand.filter((id) => id !== 't4'), 'new1']);
    expect(afterDraw[11]).toBe('new1');
    expect(afterDraw[0]).toBeNull();
    expect(afterDraw[3]).toBeNull();
    expect(afterDraw[10]).toBe('t1');
    expect(occupiedCount(afterDraw)).toBe(15);

    // Discard the rightmost tile (t8 at col 7) then draw: the row is full to col 11,
    // so the new tile takes the next free slot in the lower row; earlier gaps stay.
    const afterRightDiscard = mergeSlots(
      afterDraw,
      [...hand.filter((id) => id !== 't4' && id !== 't8'), 'new1'],
    );
    expect(afterRightDiscard[7]).toBeNull();
    const afterNextDraw = mergeSlots(afterRightDiscard, [
      ...hand.filter((id) => id !== 't4' && id !== 't8'),
      'new1',
      'new2',
    ]);
    expect(afterNextDraw[19]).toBe('new2');
    expect(afterNextDraw[0]).toBeNull();
    expect(afterNextDraw[3]).toBeNull();
    expect(afterNextDraw[7]).toBeNull();
  });

  it('sanitizes duplicate/invalid persisted tile ids', () => {
    const hand = ids('t', 4);
    const dirty = emptySlots();
    dirty[0] = 't1';
    dirty[1] = 't1';
    dirty[2] = 'ghost';
    dirty[3] = 't3';
    const merged = mergeSlots(dirty, hand);
    expect(tileIdsInOrder(merged).sort()).toEqual(hand.slice().sort());
    expect(slotOf(merged, 't1')).toMatchObject({ row: 0, col: 0 });
    expect(slotOf(merged, 't3')).toMatchObject({ row: 0, col: 3 });
  });
});

describe('rack smart snap resolution', () => {
  const metricsFor = (tileW = 40, gap = 6) => ({
    tileW,
    tileH: 60,
    pitchX: tileW + gap,
    rowStride: 70,
  });

  it('targets empty slots, occupied centres and occupied edges consistently', () => {
    const slots = emptySlots();
    slots[0] = 'a';
    slots[1] = 'b';
    slots[2] = 'c';
    const metrics = metricsFor();
    const sourceIndex = 0;

    // Empty slot row 0 col 5 → move.
    const move = resolveDropIntent(5 * 46 + 20, 30, slots, sourceIndex, metrics);
    expect(move).toMatchObject({ kind: 'move', row: 0, col: 5, index: 5 });

    // Empty slot row 1 col 2 → move.
    const crossRow = resolveDropIntent(2 * 46 + 20, 70 + 30, slots, sourceIndex, metrics);
    expect(crossRow).toMatchObject({ kind: 'move', row: 1, col: 2 });

    // Centre of occupied slot (col 2) → swap.
    const swap = resolveDropIntent(2 * 46 + 20, 30, slots, sourceIndex, metrics);
    expect(swap).toMatchObject({ kind: 'swap', row: 0, col: 2, index: 2 });

    // Left edge of occupied slot col 2 → insert before col 2.
    const before = resolveDropIntent(2 * 46 + 4, 30, slots, sourceIndex, metrics);
    expect(before).toMatchObject({ kind: 'insert', row: 0, col: 2, boundary: 2, prefer: 'before' });

    // Right edge of occupied slot col 2 → insert after col 2.
    const after = resolveDropIntent(2 * 46 + 36, 30, slots, sourceIndex, metrics);
    expect(after).toMatchObject({ kind: 'insert', row: 0, col: 2, boundary: 3, prefer: 'after' });

    // The gap between occupied col 1 and col 2 also resolves to an insertion at boundary 2.
    const gapPoint = resolveDropIntent(1 * 46 + 40 + 3, 30, slots, sourceIndex, metrics);
    expect(gapPoint).toMatchObject({ kind: 'insert', boundary: 2 });

    // Own slot and far-away points produce no target.
    expect(resolveDropIntent(20, 30, slots, sourceIndex, metrics)).toBeNull();
    expect(resolveDropIntent(-200, 30, slots, 3, metrics)).toBeNull();
    expect(resolveDropIntent(20, 400, slots, 3, metrics)).toBeNull();
  });

  it('differentiates target keys for preview updates', () => {
    const swap = { kind: 'swap', row: 0, col: 2, index: 2 } as const;
    const insert = { kind: 'insert', row: 0, col: 2, index: 2, boundary: 3, prefer: 'after' } as const;
    expect(dropIntentKey(swap)).not.toBe(dropIntentKey(insert));
    expect(dropIntentKey(null)).toBe('');
  });
});

describe('rack drops', () => {
  it('moves a tile into an empty slot and leaves its source slot empty', () => {
    const slots = defaultLayout(ids('t', 15));
    const next = applyDrop(slots, 0, { kind: 'move', row: 1, col: 9, index: 21 });
    expect(next).not.toBe(slots);
    expect(next[0]).toBeNull();
    expect(next[21]).toBe('t1');
    expectInvariant(slots, next);
  });

  it('swaps occupied slots in the same row and across rows', () => {
    const slots = defaultLayout(ids('t', 15));
    const sameRow = applyDrop(slots, 0, { kind: 'swap', row: 0, col: 3, index: 3 });
    expect(sameRow[0]).toBe('t4');
    expect(sameRow[3]).toBe('t1');
    expectInvariant(slots, sameRow);

    const crossRow = applyDrop(slots, 0, { kind: 'swap', row: 1, col: 2, index: 14 });
    expect(crossRow[0]).toBe('t11');
    expect(crossRow[14]).toBe('t1');
    expectInvariant(slots, crossRow);
  });

  it('inserts before or after adjacent tiles and shifts the row into free space', () => {
    const slots = defaultLayout(ids('t', 15));
    // Move t1 (col 0) after t3 (col 2): the row shifts right into trailing space.
    const after = applyDrop(slots, 0, {
      kind: 'insert',
      row: 0,
      col: 2,
      index: 2,
      boundary: 3,
      prefer: 'after',
    });
    expect(after.slice(0, 9)).toEqual([null, 't2', 't3', 't1', 't4', 't5', 't6', 't7', 't8']);
    expectInvariant(slots, after);

    // Move t4 (col 3) before t1 (col 0) of a dense row.
    const dense = defaultLayout(ids('d', 15));
    const before = applyDrop(dense, 3, {
      kind: 'insert',
      row: 0,
      col: 0,
      index: 0,
      boundary: 0,
      prefer: 'before',
    });
    expect(before.slice(0, 8)).toEqual(['d4', 'd1', 'd2', 'd3', 'd5', 'd6', 'd7', 'd8']);
    expect(before[8]).toBeNull(); // suffix shifted right into the free slot? source hole consumed
    expectInvariant(dense, before);
  });

  it('is a no-op when dropping a tile immediately back into its own boundary', () => {
    const slots = defaultLayout(ids('t', 15));
    // t3 at col 2 inserted before t4 (col 3) is already its position.
    const next = applyDrop(slots, 2, {
      kind: 'insert',
      row: 0,
      col: 3,
      index: 3,
      boundary: 3,
      prefer: 'before',
    });
    expect(next).toEqual(slots);
  });

  it('uses existing intentional gaps before creating new space', () => {
    let slots = defaultLayout(ids('t', 14)); // 7 + 7, empty col 7+ in both rows
    // Insert between t3 and t4 at boundary 3: gap exists at col 7; row shifts t4..t7 right one.
    const inserted = applyDrop(slots, 0, {
      kind: 'insert',
      row: 0,
      col: 2,
      index: 2,
      boundary: 3,
      prefer: 'after',
    });
    expect(inserted.slice(0, 8)).toEqual([null, 't2', 't3', 't1', 't4', 't5', 't6', 't7']);
    expect(inserted[8]).toBeNull();
    expectInvariant(slots, inserted);

    // An insertion at the edge of a group lands in the nearest existing gap slot first.
    slots = emptySlots();
    slots[0] = 'a';
    slots[1] = 'b';
    slots[4] = 'c';
    slots[6] = 'd';
    const gapInsert = applyDrop(slots, 6, {
      kind: 'insert',
      row: 0,
      col: 1,
      index: 1,
      boundary: 2,
      prefer: 'after',
    });
    expect(gapInsert[0]).toBe('a');
    expect(gapInsert[1]).toBe('b');
    expect(gapInsert[2]).toBe('d');
    expect(gapInsert[3]).toBeNull();
    expect(gapInsert[4]).toBe('c');
    expect(gapInsert[6]).toBeNull();
    expectInvariant(slots, gapInsert);
  });

  it('moves tiles between rows while keeping both row orders intact', () => {
    const slots = defaultLayout(ids('t', 15));
    // Cross-row swap.
    const swapped = applyDrop(slots, 0, { kind: 'swap', row: 1, col: 0, index: 12 });
    expect(swapped[0]).toBe('t9');
    expect(swapped[12]).toBe('t1');
    expectInvariant(slots, swapped);

    // Cross-row insert between t10 and t11 in row 1 (boundary 14).
    const inserted = applyDrop(slots, 0, {
      kind: 'insert',
      row: 1,
      col: 1,
      index: 13,
      boundary: 2,
      prefer: 'after',
    });
    expect(inserted[12]).toBe('t9');
    expect(inserted[13]).toBe('t10');
    expect(inserted[14]).toBe('t1');
    expect(inserted[15]).toBe('t11');
    expect(inserted[0]).toBeNull();
    expect(occupiedCount(inserted)).toBe(15);
    expectInvariant(slots, inserted);
  });

  it('preserves all tiles and gaps through a sequence of moves, swaps and inserts', () => {
    let slots = defaultLayout(ids('t', 15));
    const sequence = [
      { source: 0, intent: { kind: 'move', row: 0, col: 10, index: 10 } as const },
      { source: 14, intent: { kind: 'swap', row: 0, col: 5, index: 5 } as const },
      { source: 4, intent: { kind: 'insert', row: 1, col: 3, index: 15, boundary: 3, prefer: 'before' } as const },
      { source: 20, intent: { kind: 'insert', row: 0, col: 2, index: 2, boundary: 3, prefer: 'after' } as const },
    ];
    for (const step of sequence) {
      const sourceId = slots[step.source];
      if (!sourceId) continue;
      const next = applyDrop(slots, step.source, step.intent);
      expectInvariant(slots, next);
      slots = next;
    }
  });

  it('falls back to a swap when inserting into a completely full row from the other row', () => {
    const slots = emptySlots();
    for (let col = 0; col < RACK_COLS; col++) slots[col] = `top${col}`;
    slots[12] = 'bottom0';
    // Insert between top5 and top6 while top row is full: swap with target col 6.
    const next = applyDrop(slots, 12, {
      kind: 'insert',
      row: 0,
      col: 6,
      index: 6,
      boundary: 7,
      prefer: 'after',
    });
    expect(next[12]).toBe('top6');
    expect(next[6]).toBe('bottom0');
    expectInvariant(slots, next);
  });
});

describe('group gaps on the grid', () => {
  it('opens and closes a real empty gap slot before a tile', () => {
    const base = defaultLayout(ids('t', 15));
    const opened = toggleGapBefore(base, 't4');
    expect(opened).not.toBeNull();
    expect(opened!.added).toBe(true);
    expect(opened!.slots[3]).toBeNull();
    expect(opened!.slots[4]).toBe('t4');
    expect(opened!.slots[8]).toBe('t8');
    expectInvariant(base, opened!.slots);
    const boundary = groupBoundaries(opened!.slots).find((b) => b.tileId === 't4');
    expect(boundary).toMatchObject({ hasGap: true, prevTileId: 't3' });

    const closed = toggleGapBefore(opened!.slots, 't4');
    expect(closed).not.toBeNull();
    expect(closed!.added).toBe(false);
    expect(closed!.slots).toEqual(base);
  });

  it('supports several gaps in one row and closes them one at a time', () => {
    let slots = defaultLayout(ids('t', 15));
    const first = toggleGapBefore(slots, 't3');
    expect(first?.added).toBe(true);
    slots = first!.slots;
    const second = toggleGapBefore(slots, 't6');
    expect(second?.added).toBe(true);
    slots = second!.slots;
    expect(groupBoundaries(slots).filter((b) => b.hasGap).map((b) => b.tileId)).toEqual(['t3', 't6']);
    expectInvariant(defaultLayout(ids('t', 15)), slots);

    const closeFirst = toggleGapBefore(slots, 't3');
    expect(closeFirst?.added).toBe(false);
    expect(groupBoundaries(closeFirst!.slots).filter((b) => b.hasGap).map((b) => b.tileId)).toEqual(['t6']);
  });

  it('returns null when the row has no room for another gap', () => {
    const slots = emptySlots();
    for (let col = 0; col < RACK_COLS; col++) slots[col] = `top${col}`;
    expect(toggleGapBefore(slots, 'top5')).toBeNull();
  });
});

describe('rack geometry across phones', () => {
  it('landscape fits all 12 columns and two rows inside the rack board', () => {
    for (const [width, height] of [
      [844, 390],
      [915, 412],
      [932, 430],
      [667, 375],
      [568, 320],
    ] as const) {
      const g = computeRackGeometry({ orientation: 'landscape', containerWidth: width - 40, viewportHeight: height });
      expect(g.rows).toBe(2);
      expect(g.cols).toBe(12);
      expect(g.gridLeft).toBeGreaterThanOrEqual(g.shelfPadX);
      expect(g.gridLeft + g.gridW).toBeLessThanOrEqual(g.boardW - g.shelfPadX + 0.5);
      expect(g.shelfPadTop + g.tileH + g.shelfGap + g.shelfPadTop + g.tileH).toBeGreaterThan(g.tileH);
      expect(g.gridH).toBeGreaterThan(g.tileH + 20);
      expect(g.tileW).toBeGreaterThanOrEqual(30);
      expect(g.tileW).toBeLessThanOrEqual(46);
      expect(g.rows).toBe(2);
      expect(g.gap).toBeGreaterThanOrEqual(5);
      // Two distinct shelf bands with a visible gap between them (compact on very short phones).
      expect(g.shelfStride - g.shelfH).toBeGreaterThanOrEqual(3);
    }
  });

  it('portrait shows eight comfortable columns at once and scrolls the rest', () => {
    for (const width of [320, 360, 375, 390, 412, 430]) {
      const g = computeRackGeometry({ orientation: 'portrait', containerWidth: width, viewportHeight: 780 });
      expect(g.tileW).toBeGreaterThanOrEqual(30);
      expect(g.tileW).toBeLessThanOrEqual(44);
      const eightColsWidth = 8 * g.tileW + 7 * g.gap;
      expect(eightColsWidth).toBeLessThanOrEqual(width - 2 * g.shelfPadX + 0.2);
      // 12-column board is wider than the viewport → horizontal scroll is available.
      expect(g.gridW + 2 * g.shelfPadX).toBeGreaterThan(width - 0.5);
      expect(g.boardW).toBe(g.gridW + 2 * g.shelfPadX);
      expect(g.gridLeft).toBe(g.shelfPadX);
      expect(g.shelfStride - g.shelfH).toBeGreaterThanOrEqual(5);
    }
  });

  it('caps tile size on short landscape screens so the full rack stays on screen', () => {
    const tall = computeRackGeometry({ orientation: 'landscape', containerWidth: 800, viewportHeight: 390 });
    const short = computeRackGeometry({ orientation: 'landscape', containerWidth: 528, viewportHeight: 320 });
    expect(tall.tileW).toBe(46);
    expect(short.tileW).toBeLessThan(40);
    expect(short.tileW).toBeGreaterThanOrEqual(30);
    expect(short.boardH).toBeLessThan(tall.boardH);
  });
});
