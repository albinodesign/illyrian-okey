import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  centerOf,
  closeSessions,
  findStarter,
  rackButton,
  rackSnapshot,
  setupTable,
  startMatch,
  touchDrag,
  waitForDrawTurn,
  waitForRackSettled,
  type RackTileSnapshot,
} from './helpers';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

async function boxOf(locator: Locator): Promise<Box> {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error('Element has no bounding box');
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    left: rect.x,
    right: rect.x + rect.width,
    top: rect.y,
    bottom: rect.y + rect.height,
  };
}

async function expectNoDocumentOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    sh: document.documentElement.scrollHeight,
    ch: document.documentElement.clientHeight,
  }));
  expect(metrics.sw).toBeLessThanOrEqual(metrics.cw + 1);
  expect(metrics.sh).toBeLessThanOrEqual(metrics.ch + 1);
}

function expectNoOverlap(tiles: RackTileSnapshot[]): void {
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) {
      const a = tiles[i]!.box;
      const b = tiles[j]!.box;
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(overlapX > 0.6 && overlapY > 0.6, `${tiles[i]!.id} overlaps ${tiles[j]!.id}`).toBe(false);
    }
  }
}

function tileMap(tiles: RackTileSnapshot[]): Map<string, { row: number; col: number; slot: number }> {
  return new Map(tiles.map((tile) => [tile.id, { row: tile.row, col: tile.col, slot: tile.slot }]));
}

function expectValidSlotMap(slots: Array<string | null>, expectedCount: number): void {
  const ids = slots.filter((id): id is string => typeof id === 'string');
  expect(slots).toHaveLength(24);
  expect(ids).toHaveLength(expectedCount);
  expect(new Set(ids).size).toBe(expectedCount);
}

/** Geometry / physical-layout assertions shared by landscape and portrait. */
async function expectPhysicalTwoRowRack(
  page: Page,
  options: { expectedTiles: number; orientation: 'landscape' | 'portrait'; viewportWidth: number; viewportHeight: number },
): Promise<{ snapshot: Awaited<ReturnType<typeof rackSnapshot>>; tileW: number; tileH: number }> {
  const { expectedTiles, orientation, viewportWidth, viewportHeight } = options;
  await expect(page.locator('.game-screen')).toHaveAttribute('data-orientation', orientation);
  await waitForRackSettled(page);

  // Two distinct wooden shelves and a full 2 × 12 logical grid.
  const shelves = page.locator('.rack-shelf');
  await expect(shelves).toHaveCount(2);
  const shelfBoxes = [await boxOf(shelves.nth(0)), await boxOf(shelves.nth(1))];
  expect(shelfBoxes[1]!.top - shelfBoxes[0]!.bottom).toBeGreaterThanOrEqual(2.5);
  await expect(page.locator('.rack-slot')).toHaveCount(24);
  await expect(page.locator('.rack-grid')).toHaveAttribute('data-cols', '12');
  await expect(page.locator('.rack-grid')).toHaveAttribute('data-rows', '2');

  const snapshot = await rackSnapshot(page);
  expectValidSlotMap(snapshot.slots, expectedTiles);
  expect(snapshot.tiles).toHaveLength(expectedTiles);
  expectNoOverlap(snapshot.tiles);

  // Two clearly separated rows, each internally aligned to a single baseline.
  const rowTops = new Map<number, number[]>();
  for (const tile of snapshot.tiles) {
    if (!rowTops.has(tile.row)) rowTops.set(tile.row, []);
    rowTops.get(tile.row)!.push(tile.box.y);
  }
  expect([...rowTops.keys()].sort()).toEqual([0, 1]);
  for (const tops of rowTops.values()) {
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(0.7);
  }
  const row0Top = Math.min(...rowTops.get(0)!);
  const row1Top = Math.min(...rowTops.get(1)!);

  // Consistent comfortable proportions and spacing.
  const widths = snapshot.tiles.map((t) => t.box.width);
  const heights = snapshot.tiles.map((t) => t.box.height);
  const tileW = widths[0]!;
  const tileH = heights[0]!;
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(0.15);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(0.25);
  expect(tileW).toBeGreaterThanOrEqual(30);
  expect(tileW).toBeLessThanOrEqual(46);
  expect(Math.abs(tileW / tileH - 27 / 40)).toBeLessThanOrEqual(0.02);
  // Visible vertical gap between the two tile rows.
  expect(row1Top - (row0Top + tileH)).toBeGreaterThanOrEqual(5);

  const horizontalGaps: number[] = [];
  for (const row of [0, 1]) {
    const rowTiles = snapshot.tiles.filter((t) => t.row === row).sort((a, b) => a.col - b.col);
    for (let i = 1; i < rowTiles.length; i++) {
      const prev = rowTiles[i - 1]!;
      const cur = rowTiles[i]!;
      const gap = cur.box.x - (prev.box.x + prev.box.width);
      if (cur.col === prev.col + 1) {
        expect(gap).toBeGreaterThanOrEqual(4.5);
        horizontalGaps.push(gap);
      } else {
        expect(gap).toBeGreaterThan(tileW * 0.5);
      }
    }
  }
  if (horizontalGaps.length > 1) {
    expect(Math.max(...horizontalGaps) - Math.min(...horizontalGaps)).toBeLessThanOrEqual(0.5);
  }

  // Every tile sits inside the logical grid; grid/shelves stay inside the shell.
  const gridBox = await boxOf(page.locator('.rack-grid'));
  const rackBox = await boxOf(page.locator('.rack-shell'));
  for (const tile of snapshot.tiles) {
    expect(tile.box.x).toBeGreaterThanOrEqual(gridBox.x - 0.8);
    expect(tile.box.x + tile.box.width).toBeLessThanOrEqual(gridBox.x + gridBox.width + 0.8);
    expect(tile.box.y).toBeGreaterThanOrEqual(gridBox.y - 0.8);
    expect(tile.box.y + tile.box.height).toBeLessThanOrEqual(gridBox.y + gridBox.height + 0.8);
  }
  expect(rackBox.left).toBeGreaterThanOrEqual(-1);
  expect(rackBox.right).toBeLessThanOrEqual(viewportWidth + 1);
  expect(rackBox.bottom).toBeLessThanOrEqual(viewportHeight + 1);

  const actionBox = await boxOf(page.locator('.game-action-bar'));
  expect(actionBox.right).toBeLessThanOrEqual(viewportWidth + 1);
  expect(actionBox.bottom).toBeLessThanOrEqual(viewportHeight + 1);
  const ownRowBox = await boxOf(page.locator('.game-own-row'));
  expect(ownRowBox.bottom).toBeLessThanOrEqual(rackBox.top + 1);
  expect(rackBox.bottom).toBeLessThanOrEqual(actionBox.top + 2);

  const tableBox = await boxOf(page.locator('.table-felt'));
  expect(tableBox.bottom).toBeLessThanOrEqual(ownRowBox.top + 1);
  expect(tableBox.top).toBeGreaterThanOrEqual(-1);

  const scrollMetrics = await page.locator('.rack-scroll').evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollLeft: el.scrollLeft,
  }));
  const scrollBox = await boxOf(page.locator('.rack-scroll'));

  if (orientation === 'landscape') {
    // All 12 columns (tiles + empty slots) visible with no horizontal scrolling.
    expect(scrollMetrics.scrollWidth).toBeLessThanOrEqual(scrollMetrics.clientWidth + 1);
    expect(gridBox.left).toBeGreaterThanOrEqual(scrollBox.left - 1);
    expect(gridBox.right).toBeLessThanOrEqual(scrollBox.right + 1);
    for (const tile of snapshot.tiles) {
      expect(tile.box.x).toBeGreaterThanOrEqual(0);
      expect(tile.box.x + tile.box.width).toBeLessThanOrEqual(viewportWidth + 0.5);
      expect(tile.box.y).toBeGreaterThanOrEqual(0);
      expect(tile.box.y + tile.box.height).toBeLessThanOrEqual(viewportHeight + 0.5);
    }
    const across = page.locator('.opp-chip[data-side="across"]');
    if ((await across.count()) > 0) {
      const acrossBox = await boxOf(across);
      expect(acrossBox.bottom).toBeLessThanOrEqual(tableBox.top + 2);
      expect(acrossBox.top).toBeGreaterThanOrEqual(-1);
    }
  } else {
    // Portrait keeps eight comfortable columns visible and scrolls the rest.
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth + 20);
    const row0 = snapshot.tiles.filter((t) => t.row === 0).sort((a, b) => a.col - b.col);
    const row1 = snapshot.tiles.filter((t) => t.row === 1).sort((a, b) => a.col - b.col);
    expect(row0).toHaveLength(Math.ceil(expectedTiles / 2));
    expect(row1).toHaveLength(Math.floor(expectedTiles / 2));
    for (const tile of snapshot.tiles) {
      if (scrollMetrics.scrollLeft <= 1 && tile.col < 8) {
        expect(tile.box.x).toBeGreaterThanOrEqual(scrollBox.left - 0.8);
        expect(tile.box.x + tile.box.width).toBeLessThanOrEqual(scrollBox.right + 0.8);
      }
      expect(tile.box.y + tile.box.height).toBeLessThanOrEqual(scrollBox.bottom + 0.8);
      expect(tile.box.y).toBeGreaterThanOrEqual(scrollBox.top - 0.8);
    }
    const eightColumns = 8 * tileW + 7 * 6;
    expect(eightColumns).toBeLessThanOrEqual(scrollMetrics.clientWidth + 2);
    expect(9 * tileW + 8 * 6).toBeGreaterThan(scrollMetrics.clientWidth);
    expect(scrollMetrics.scrollLeft).toBeGreaterThanOrEqual(0);
  }

  await expectNoDocumentOverflow(page);
  return { snapshot, tileW, tileH };
}

async function tileButtonAtSlot(page: Page, slot: number): Promise<Locator> {
  return page.locator(`.rack-tile-btn[data-slot-index="${slot}"]`);
}

async function dragTileToSlot(page: Page, fromSlot: number, toSlot: number): Promise<void> {
  const from = await centerOf(await tileButtonAtSlot(page, fromSlot));
  const to = await centerOf(page.locator(`.rack-slot[data-slot-index="${toSlot}"]`));
  await touchDrag(page, from, to, 10);
  await waitForRackSettled(page);
}

test.describe('two-row smart-snap tile rack', () => {
  test('landscape: physical two-row grid, move, cross-row, swap, insert, gaps, sort restore, reconnection and gameplay', async ({ browser }) => {
    test.setTimeout(150_000);
    const { setup, sessions } = await setupTable(browser, {
      playerCount: 2,
      kinds: ['iphone13', 'pixel7'],
    });
    await startMatch(setup.host, setup.pages);
    const starter = await findStarter(setup.pages);
    const guest = setup.pages.find((p) => p !== starter)!;

    // Realistic landscape phone viewports, including small/old and large phones.
    for (const [width, height] of [
      [844, 390],
      [915, 412],
      [667, 375],
      [932, 430],
      [568, 320],
    ] as const) {
      await starter.setViewportSize({ width, height });
      await waitForRackSettled(starter);
      const { snapshot } = await expectPhysicalTwoRowRack(starter, {
        expectedTiles: 15,
        orientation: 'landscape',
        viewportWidth: width,
        viewportHeight: height,
      });
      expect(snapshot.tiles.filter((t) => t.row === 0)).toHaveLength(8);
      expect(snapshot.tiles.filter((t) => t.row === 1)).toHaveLength(7);
    }

    // The second player holds 14 tiles: 7 in each row, same physical grid.
    await guest.setViewportSize({ width: 915, height: 412 });
    await waitForRackSettled(guest);
    const guestRack = await expectPhysicalTwoRowRack(guest, {
      expectedTiles: 14,
      orientation: 'landscape',
      viewportWidth: 915,
      viewportHeight: 412,
    });
    expect(guestRack.snapshot.tiles.filter((t) => t.row === 0)).toHaveLength(7);
    expect(guestRack.snapshot.tiles.filter((t) => t.row === 1)).toHaveLength(7);

    // Settle on a standard iPhone landscape viewport for the interaction checks.
    await starter.setViewportSize({ width: 844, height: 390 });
    await waitForRackSettled(starter);
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'landscape');
    let snapshot = (await rackSnapshot(starter));
    const handIds = snapshot.tiles.map((t) => t.id).sort();
    const discardTileCountBefore = await starter.locator('.table-piles-row .pile-btn').nth(1).locator('.okey-tile').count();

    // a) Move a tile into an empty slot: source becomes an intentional gap.
    const movingId = snapshot.tiles.find((t) => t.slot === 0)!.id;
    await dragTileToSlot(starter, 0, 9); // row 0 col 0 → row 0 col 9
    snapshot = await rackSnapshot(starter);
    expectValidSlotMap(snapshot.slots, 15);
    expect(tileMap(snapshot.tiles).get(movingId)).toMatchObject({ row: 0, col: 9, slot: 9 });
    expect(snapshot.slots[0]).toBeNull();
    expect(snapshot.slots[9]).toBe(movingId);
    expect(snapshot.tiles.map((t) => t.id).sort()).toEqual(handIds);
    await expect(starter.locator('.own-turn-pill')).toBeVisible();
    await expect(starter.locator('.action-hint')).toContainText('Select a tile to discard');
    expect(await starter.locator('.table-piles-row .pile-btn').nth(1).locator('.okey-tile').count()).toBe(discardTileCountBefore);
    await expect(starter.locator('.result-overlay')).toHaveCount(0);

    // b) Move across rows (upper row → lower row empty slot).
    const crossId = snapshot.tiles.find((t) => t.slot === 1)!.id;
    await dragTileToSlot(starter, 1, 21); // row 0 col 1 → row 1 col 9
    snapshot = await rackSnapshot(starter);
    expect(tileMap(snapshot.tiles).get(crossId)).toMatchObject({ row: 1, col: 9, slot: 21 });
    expect(snapshot.slots[1]).toBeNull();
    expect(snapshot.slots[21]).toBe(crossId);
    expectValidSlotMap(snapshot.slots, 15);
    expect(snapshot.tiles.map((t) => t.id).sort()).toEqual(handIds);

    // c) Swap two occupied positions in the same row by dropping on the target centre.
    const aId = snapshot.tiles.find((t) => t.slot === 2)!.id;
    const bId = snapshot.tiles.find((t) => t.slot === 3)!.id;
    const fromA = await centerOf(await tileButtonAtSlot(starter, 2));
    const toB = await centerOf(await tileButtonAtSlot(starter, 3));
    await touchDrag(starter, fromA, toB, 10);
    await waitForRackSettled(starter);
    snapshot = await rackSnapshot(starter);
    expect(tileMap(snapshot.tiles).get(aId)).toMatchObject({ row: 0, col: 3, slot: 3 });
    expect(tileMap(snapshot.tiles).get(bId)).toMatchObject({ row: 0, col: 2, slot: 2 });
    expect(snapshot.slots[2]).toBe(bId);
    expect(snapshot.slots[3]).toBe(aId);
    expectValidSlotMap(snapshot.slots, 15);

    // Cross-row swap as well.
    const cId = snapshot.tiles.find((t) => t.slot === 4)!.id; // row 0 col 4
    const dId = snapshot.tiles.find((t) => t.slot === 12)!.id; // row 1 col 0
    const fromC = await centerOf(await tileButtonAtSlot(starter, 4));
    const toD = await centerOf(await tileButtonAtSlot(starter, 12));
    await touchDrag(starter, fromC, toD, 10);
    await waitForRackSettled(starter);
    snapshot = await rackSnapshot(starter);
    expect(tileMap(snapshot.tiles).get(cId)).toMatchObject({ row: 1, col: 0, slot: 12 });
    expect(tileMap(snapshot.tiles).get(dId)).toMatchObject({ row: 0, col: 4, slot: 4 });
    expectValidSlotMap(snapshot.slots, 15);

    // d) Insert between two adjacent occupied tiles: drop on the seam/gap.
    // Row 0 cols 2..7 are still densely occupied; add a tile from row 1 col 1 between col 4 and 5.
    const sourceId = snapshot.tiles.find((t) => t.slot === 13)!.id; // row 1 col 1
    const oldCol5 = snapshot.tiles.find((t) => t.slot === 5)!.id; // row 0 col 5
    const oldCol6 = snapshot.tiles.find((t) => t.slot === 6)!.id; // row 0 col 6
    const oldCol7 = snapshot.tiles.find((t) => t.slot === 7)!.id; // row 0 col 7
    const sourceCenter = await centerOf(await tileButtonAtSlot(starter, 13));
    const slot4 = await boxOf(starter.locator('.rack-slot[data-slot-index="4"]'));
    const slot5 = await boxOf(starter.locator('.rack-slot[data-slot-index="5"]'));
    const seam = { x: (slot4.right + slot5.left) / 2, y: slot5.y + slot5.height / 2 };
    await touchDrag(starter, sourceCenter, seam, 10);
    await waitForRackSettled(starter);
    snapshot = await rackSnapshot(starter);
    expectValidSlotMap(snapshot.slots, 15);
    expect(tileMap(snapshot.tiles).get(sourceId)).toMatchObject({ row: 0, col: 5, slot: 5 });
    expect(tileMap(snapshot.tiles).get(oldCol5)).toMatchObject({ row: 0, col: 6, slot: 6 });
    expect(tileMap(snapshot.tiles).get(oldCol6)).toMatchObject({ row: 0, col: 7, slot: 7 });
    expect(tileMap(snapshot.tiles).get(oldCol7)).toMatchObject({ row: 0, col: 8, slot: 8 });
    expect(snapshot.slots[13]).toBeNull();
    expectNoOverlap(snapshot.tiles);

    // e) Groups mode adds/removes a real empty gap slot without breaking the grid.
    const beforeGroup = await rackSnapshot(starter);
    await starter.getByRole('button', { name: 'Add or remove spaces between groups of tiles' }).click();
    await expect(starter.locator('.group-handle')).toHaveCount(13);
    const targetTileId = beforeGroup.tiles.find((t) => t.row === 0 && t.col === 7)!.id;
    const targetLabel = beforeGroup.tiles.find((t) => t.id === targetTileId)!.label;
    const addHandle = starter.locator('.group-handle[data-row="0"][data-col="7"]');
    await expect(addHandle).toHaveAttribute('aria-pressed', 'false');
    await addHandle.click();
    await waitForRackSettled(starter);
    const afterGap = await rackSnapshot(starter);
    expectValidSlotMap(afterGap.slots, 15);
    expect(tileMap(afterGap.tiles).get(targetTileId)).toMatchObject({ row: 0, col: 8, slot: 8 });
    expect(afterGap.slots[7]).toBeNull();
    const removeHandle = starter.locator('.group-handle[aria-label="Remove group space before ' + targetLabel + '"]');
    await expect(removeHandle).toHaveCount(1);
    await expect(removeHandle).toHaveAttribute('aria-pressed', 'true');
    await removeHandle.click();
    await waitForRackSettled(starter);
    const afterGapClosed = await rackSnapshot(starter);
    expect(afterGapClosed.slots).toEqual(beforeGroup.slots);
    expect(tileMap(afterGapClosed.tiles)).toEqual(tileMap(beforeGroup.tiles));
    await starter.getByRole('button', { name: 'Done' }).click();
    await expect(starter.locator('.group-handle')).toHaveCount(0);

    // f) Color/Number sort views do not destroy the manual arrangement; Manual restores every gap.
    const manualArrangement = await rackSnapshot(starter);
    await starter.getByRole('button', { name: 'Sort tiles by color' }).click();
    await expect(starter.getByRole('button', { name: 'Sort tiles by color' })).toHaveAttribute('aria-pressed', 'true');
    await waitForRackSettled(starter);
    const colorView = await rackSnapshot(starter);
    expectValidSlotMap(colorView.slots, 15);
    expectNoOverlap(colorView.tiles);
    await starter.getByRole('button', { name: 'Sort tiles by number' }).click();
    await expect(starter.getByRole('button', { name: 'Sort tiles by number' })).toHaveAttribute('aria-pressed', 'true');
    await waitForRackSettled(starter);
    expectNoOverlap((await rackSnapshot(starter)).tiles);
    await starter.getByRole('button', { name: 'Use manual tile order' }).click();
    await expect(starter.getByRole('button', { name: 'Use manual tile order' })).toHaveAttribute('aria-pressed', 'true');
    await waitForRackSettled(starter);
    const restored = await rackSnapshot(starter);
    expect(restored.slots).toEqual(manualArrangement.slots);
    expect(tileMap(restored.tiles)).toEqual(tileMap(manualArrangement.tiles));

    // g) Reload / reconnection restores the exact two-row arrangement and gaps.
    await starter.reload();
    await expect(starter.locator('.game-screen')).toBeVisible({ timeout: 15_000 });
    await expect(starter.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 12_000 });
    await expect(starter.locator('.own-turn-pill')).toBeVisible({ timeout: 12_000 });
    await waitForRackSettled(starter);
    const reconnected = await rackSnapshot(starter);
    expectValidSlotMap(reconnected.slots, 15);
    expect(reconnected.slots).toEqual(manualArrangement.slots);
    expect(tileMap(reconnected.tiles)).toEqual(tileMap(manualArrangement.tiles));
    await expectNoDocumentOverflow(starter);

    // h) Game actions still work and never fire accidentally from a drag.
    const discardChoice = reconnected.tiles.find((t) => !t.label.startsWith('Yellow 13'))!;
    await starter.locator(`.rack-tile-btn[data-tile-id="${discardChoice.id}"]`).click();
    await expect(starter.getByRole('button', { name: 'Discard tile' })).toBeEnabled();
    await starter.getByRole('button', { name: 'Discard tile' }).click();
    await expect(starter.locator('.tile-rack .rack-tile-btn')).toHaveCount(14, { timeout: 8_000 });
    const afterStarterDiscard = await rackSnapshot(starter);
    expectValidSlotMap(afterStarterDiscard.slots, 14);
    expect(afterStarterDiscard.tiles.some((t) => t.id === discardChoice.id)).toBe(false);
    // All remaining tiles keep their exact grid positions (its slot becomes a gap).
    for (const tile of afterStarterDiscard.tiles) {
      expect(tileMap(manualArrangement.tiles).get(tile.id)).toMatchObject({ row: tile.row, col: tile.col, slot: tile.slot });
    }

    await guest.setViewportSize({ width: 915, height: 412 });
    await waitForRackSettled(guest);
    const guestTurn = await waitForDrawTurn([guest]);
    expect(guestTurn).toBe(guest);
    await guest.getByRole('button', { name: 'Draw tile' }).click();
    await expect(guest.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 8_000 });
    await waitForRackSettled(guest);
    const guestAfterDraw = await rackSnapshot(guest);
    expectValidSlotMap(guestAfterDraw.slots, 15);
    expect(guestAfterDraw.tiles.filter((t) => t.label.includes('new tile'))).toHaveLength(1);
    expectNoOverlap(guestAfterDraw.tiles);
    const guestNew = rackButton(guest, /new tile/);
    await guestNew.click();
    await guest.getByRole('button', { name: 'Discard tile' }).click();
    await expect(guest.locator('.tile-rack .rack-tile-btn')).toHaveCount(14, { timeout: 8_000 });

    const starterDrawTurn = await waitForDrawTurn([starter], 10_000);
    expect(starterDrawTurn).toBe(starter);
    await starter.getByRole('button', { name: 'Draw tile' }).click();
    await expect(starter.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 8_000 });
    await waitForRackSettled(starter);
    const starterDrew = await rackSnapshot(starter);
    expectValidSlotMap(starterDrew.slots, 15);
    expect(starterDrew.tiles.filter((t) => t.label.includes('new tile'))).toHaveLength(1);
    expectNoOverlap(starterDrew.tiles);
    // Existing tiles still keep their chosen row/col positions after drawing.
    for (const tile of afterStarterDiscard.tiles) {
      expect(tileMap(starterDrew.tiles).get(tile.id)).toMatchObject({ row: tile.row, col: tile.col, slot: tile.slot });
    }
    const starterNew = rackButton(starter, /new tile/);
    await starterNew.click();
    await starter.getByRole('button', { name: 'Discard tile' }).click();
    await expect(starter.locator('.tile-rack .rack-tile-btn')).toHaveCount(14, { timeout: 8_000 });

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('portrait: two rows scroll horizontally, survive rotation, and emulate installed PWA with safe areas', async ({ browser }) => {
    test.setTimeout(150_000);
    const { setup, sessions } = await setupTable(browser, {
      playerCount: 2,
      kinds: ['iphone13', 'pixel7'],
    });
    await startMatch(setup.host, setup.pages);
    const starter = await findStarter(setup.pages);
    await waitForRackSettled(starter);

    // Different portrait phones: both rows stay visible/comfortable and scroll sideways.
    for (const [width, height] of [
      [390, 844],
      [375, 667],
      [412, 915],
      [430, 932],
      [320, 568],
    ] as const) {
      await starter.setViewportSize({ width, height });
      await waitForRackSettled(starter);
      await expectPhysicalTwoRowRack(starter, {
        expectedTiles: 15,
        orientation: 'portrait',
        viewportWidth: width,
        viewportHeight: height,
      });
    }

    // Real touch swipe on the empty socket pans the 12-column board right.
    await starter.setViewportSize({ width: 390, height: 844 });
    await waitForRackSettled(starter);
    await starter.locator('.rack-scroll').evaluate((el) => el.scrollTo({ left: 0 }));
    const emptySocket = await boxOf(starter.locator('.rack-slot[data-slot-index="19"]'));
    const swipeFrom = { x: emptySocket.x + emptySocket.width / 2, y: emptySocket.y + emptySocket.height / 2 };
    await touchDrag(starter, swipeFrom, { x: swipeFrom.x - 110, y: swipeFrom.y }, 10);
    await expect
      .poll(async () => starter.locator('.rack-scroll').evaluate((el) => el.scrollLeft), { timeout: 3000 })
      .toBeGreaterThan(25);

    // With a real user swipe having proven native panning, jump to the far edge
    // to interact with the previously hidden columns 8–11.
    await starter.locator('.rack-scroll').evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    await starter.waitForTimeout(120);
    const slot10 = await boxOf(starter.locator('.rack-slot[data-slot-index="10"]'));
    const scrollRect = await boxOf(starter.locator('.rack-scroll'));
    expect(slot10.x + slot10.width).toBeLessThanOrEqual(scrollRect.right + 1);

    // Drag an off-screen-column tile into one of the newly revealed empty slots.
    const beforePortraitDrag = await rackSnapshot(starter);
    const dragTile = beforePortraitDrag.tiles.find((t) => t.row === 0 && t.col === 5)!;
    const from = await centerOf(await tileButtonAtSlot(starter, dragTile.slot));
    const to = await centerOf(starter.locator('.rack-slot[data-slot-index="10"]'));
    await touchDrag(starter, from, to, 10);
    await waitForRackSettled(starter);
    const afterPortraitDrag = await rackSnapshot(starter);
    expectValidSlotMap(afterPortraitDrag.slots, 15);
    expect(tileMap(afterPortraitDrag.tiles).get(dragTile.id)).toMatchObject({ row: 0, col: 10, slot: 10 });
    expect(afterPortraitDrag.slots[dragTile.slot]).toBeNull();
    expect(afterPortraitDrag.slots[10]).toBe(dragTile.id);

    // Rotate to landscape: same logical cells, all 12 columns visible, both rows fit.
    await starter.setViewportSize({ width: 844, height: 390 });
    await waitForRackSettled(starter);
    const landscape = await expectPhysicalTwoRowRack(starter, {
      expectedTiles: 15,
      orientation: 'landscape',
      viewportWidth: 844,
      viewportHeight: 390,
    });
    expect(landscape.snapshot.slots).toEqual(afterPortraitDrag.slots);
    expect(tileMap(landscape.snapshot.tiles)).toEqual(tileMap(afterPortraitDrag.tiles));

    // Rotate back: arrangement remains identical in portrait too.
    await starter.setViewportSize({ width: 390, height: 844 });
    await waitForRackSettled(starter);
    const portraitAgain = await expectPhysicalTwoRowRack(starter, {
      expectedTiles: 15,
      orientation: 'portrait',
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(portraitAgain.snapshot.slots).toEqual(afterPortraitDrag.slots);
    expect(tileMap(portraitAgain.snapshot.tiles)).toEqual(tileMap(afterPortraitDrag.tiles));

    // Installed PWA / Add to Home Screen simulation: manifest metadata,
    // navigator.standalone detection, reload persistence, and iPhone notch
    // safe areas in standalone landscape.
    const viewportContent = await starter.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewportContent).toContain('viewport-fit=cover');
    await starter.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
    });
    await starter.reload();
    await expect(starter.locator('.game-screen')).toBeVisible({ timeout: 15_000 });
    await expect(starter.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 12_000 });
    await expect(starter.locator('.own-turn-pill')).toBeVisible({ timeout: 12_000 });
    await waitForRackSettled(starter);
    const pwaReloaded = await rackSnapshot(starter);
    expect(pwaReloaded.slots).toEqual(afterPortraitDrag.slots);
    await starter.addStyleTag({
      content: ':root{--safe-top:0px;--safe-bottom:21px;--safe-left:44px;--safe-right:44px;}',
    });
    await starter.setViewportSize({ width: 844, height: 390 });
    await waitForRackSettled(starter);
    await expectPhysicalTwoRowRack(starter, {
      expectedTiles: 15,
      orientation: 'landscape',
      viewportWidth: 844,
      viewportHeight: 390,
    });
    // No accidental horizontal overflow from safe-area padding + two-row rack.
    await expectNoDocumentOverflow(starter);

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});
