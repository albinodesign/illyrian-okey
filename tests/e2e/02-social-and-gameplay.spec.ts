import { expect, test, type Page } from '@playwright/test';
import {
  centerOf,
  closeSessions,
  findStarter,
  ownName,
  rackButton,
  rackCount,
  rackTileIds,
  setupTable,
  startMatch,
  touchDrag,
  waitForDiscardTurn,
  waitForDrawTurn,
} from './helpers';

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

async function gapBetween(page: Page, indexA: number, indexB: number): Promise<number> {
  const buttons = page.locator('.tile-rack .rack-tile-btn');
  const a = (await buttons.nth(indexA).boundingBox())!;
  const b = (await buttons.nth(indexB).boundingBox())!;
  return Math.round((b.x - (a.x + a.width)) * 10) / 10;
}

test.describe('lobby, private hands and a calm game table', () => {
  test('four phones join one lobby, start, see only their own hand and get unmistakable turn guidance', async ({ browser }) => {
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphone13', 'pixel7', 'iphoneSE'],
    });
    const [alban, elona, ardit, vjosa] = setup.pages as [Page, Page, Page, Page];

    // No chat or social controls remain in the waiting room.
    for (const page of [alban, elona, ardit, vjosa]) {
      await expect(page.getByRole('button', { name: /chat/i })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Share invite' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Copy table code/ })).toBeVisible();
    }

    await startMatch(alban, setup.pages);
    const starter = await findStarter(setup.pages);
    const starterName = await ownName(starter);

    for (const page of setup.pages) {
      await expect(page.locator('.game-screen')).toHaveAttribute('data-round', '1');
      expect(await rackCount(page)).toBe(page === starter ? 15 : 14);
      await expect(page.locator('.chat-panel')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /chat|reaction/i })).toHaveCount(0);
      await expect(page.locator('.rack-shell')).toBeVisible();
      await expect(page.locator('.pile-cta')).toHaveCount(0);
      if (page === starter) {
        await expect(page.locator('.own-turn-pill')).toBeVisible();
        await expect(page.locator('.own-turn-pill')).toContainText(/your turn/i);
        await expect(page.locator('.action-hint')).toContainText('Select a tile to discard');
        await expect(page.getByRole('button', { name: 'Discard tile' })).toBeDisabled();
        await expect(page.locator('.opp-chip[data-active="true"]')).toHaveCount(0);
      } else {
        await expect(page.locator('.own-turn-pill')).toHaveCount(0);
        await expect(page.locator('.action-hint.action-wait')).toContainText(`Waiting for ${starterName}`);
        await expect(page.locator('.opp-chip[data-active="true"]')).toHaveCount(1);
        await expect(page.locator('.opp-chip[data-active="true"] .turn-pill')).toContainText(/turn/i);
        await expect(page.locator('.own-score')).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
    }
    const counts = await Promise.all(setup.pages.map((p) => rackCount(p)));
    expect(counts.sort()).toEqual([14, 14, 14, 15]);

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('turn flow: select, draw, take, locked tile, sorting, touch reorder, group spaces and reload reconnection', async ({ browser }) => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphone13', 'pixel7', 'iphone13'],
    });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter = await findStarter(pages);

    // Discard is disabled without a selected tile; selection toggles cleanly.
    const discardBtn = starter.getByRole('button', { name: 'Discard tile' });
    await expect(discardBtn).toBeDisabled();
    await expect(starter.locator('.action-hint')).toContainText('Select a tile to discard');
    const red4 = rackButton(starter, /^Red 4$/);
    await red4.click();
    await expect(red4).toHaveAttribute('aria-pressed', 'true');
    await expect(starter.locator('.action-hint')).toContainText('Red 4');
    await red4.click();
    await expect(red4).toHaveAttribute('aria-pressed', 'false');
    await expect(starter.locator('.action-hint')).toContainText('Select a tile to discard');

    // First discard (not the rigged winning tile).
    await red4.click();
    await expect(discardBtn).toBeEnabled();
    await discardBtn.click();
    await expect(starter.locator('.result-overlay')).toHaveCount(0);

    const p2 = await waitForDrawTurn(pages);
    expect(p2).not.toBe(starter);
    const discardPile = p2.locator('.table-piles-row .pile-btn').nth(1);
    await expect(discardPile.locator('.tile-number')).toHaveText('4');
    await expect(p2.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('48');
    // Actionable piles advertise the action directly.
    await expect(p2.locator('.pile-cta')).toHaveCount(2);
    await expect(p2.locator('.pile-cta').first()).toContainText(/draw/i);
    await expect(p2.getByRole('button', { name: 'Draw tile' })).toBeEnabled();
    await expect(p2.getByRole('button', { name: 'Take discard' })).toBeEnabled();
    await expect(p2.locator('.own-turn-pill')).toBeVisible();
    expect(await rackCount(p2)).toBe(14);

    // Draw from stock.
    await p2.getByRole('button', { name: 'Draw tile' }).click();
    await expect(p2.locator('.own-turn-pill')).toBeVisible();
    await expect(p2.getByRole('button', { name: 'Draw tile' })).toHaveCount(0);
    await expect(p2.locator('.tile-rack .rack-tile-btn')).toHaveCount(15);
    await expect(p2.locator('.action-hint')).toContainText('Select a tile to discard');
    expect(await rackCount(p2)).toBe(15);
    await expect(p2.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');
    const newTile = rackButton(p2, /new tile/);
    await expect(newTile).toHaveCount(1);
    await newTile.click();
    await expect(p2.getByRole('button', { name: 'Discard tile' })).toBeEnabled();
    await p2.getByRole('button', { name: 'Discard tile' }).click();

    // Third player takes the discard; the taken tile is locked for the turn.
    const p3 = await waitForDrawTurn(pages);
    expect(new Set([starter, p2, p3]).size).toBe(3);
    await expect(p3.getByRole('button', { name: 'Take discard' })).toBeEnabled();
    await p3.getByRole('button', { name: 'Take discard' }).click();
    await expect(p3.locator('.tile-rack .rack-tile-btn')).toHaveCount(15);
    await expect(p3.locator('.own-turn-pill')).toBeVisible();
    expect(await rackCount(p3)).toBe(15);
    await expect(p3.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');
    const locked = rackButton(p3, /locked — just taken from discard/);
    await expect(locked).toHaveCount(1);
    await locked.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeDisabled();
    await expect(p3.locator('.action-hint')).toContainText('Just taken — choose another tile to discard');
    await p3.waitForTimeout(350);
    await locked.click();
    await expect(locked).toHaveAttribute('aria-pressed', 'false');

    // Sort modes.
    await p3.getByRole('button', { name: 'Sort tiles by color' }).click();
    await expect(p3.getByRole('button', { name: 'Sort tiles by color' })).toHaveAttribute('aria-pressed', 'true');
    await p3.getByRole('button', { name: 'Sort tiles by number' }).click();
    await expect(p3.getByRole('button', { name: 'Sort tiles by number' })).toHaveAttribute('aria-pressed', 'true');
    await p3.getByRole('button', { name: 'Use manual tile order' }).click();
    await expect(p3.getByRole('button', { name: 'Use manual tile order' })).toHaveAttribute('aria-pressed', 'true');
    await p3.waitForTimeout(600);

    // Touch-drag the first tile past the third tile to reorder.
    const before = await rackTileIds(p3);
    const firstTile = p3.locator('.tile-rack .rack-tile-btn').nth(0);
    const thirdTile = p3.locator('.tile-rack .rack-tile-btn').nth(2);
    const from = await centerOf(firstTile);
    const thirdBox = (await thirdTile.boundingBox())!;
    const to = { x: thirdBox.x + thirdBox.width * 0.82, y: thirdBox.y + thirdBox.height * 0.5 };
    await touchDrag(p3, from, to);
    await expect.poll(async () => (await rackTileIds(p3))[0], { timeout: 5000 }).not.toBe(before[0]);
    const afterDrag = await rackTileIds(p3);
    expect(afterDrag.slice(0, 3)).toEqual([before[1], before[2], before[0]]);
    await expect(p3.getByRole('button', { name: 'Use manual tile order' })).toHaveAttribute('aria-pressed', 'true');
    await p3.waitForTimeout(500);
    const baseGap = await gapBetween(p3, 3, 4);
    const normalGap = await gapBetween(p3, 0, 1);
    // Consistent tile-to-tile spacing.
    expect(Math.abs(baseGap - normalGap)).toBeLessThanOrEqual(0.6);

    // Group spaces: enter group mode, add a break before the fourth tile, leave group mode.
    await p3.getByRole('button', { name: 'Add or remove spaces between groups of tiles' }).click();
    await expect(p3.locator('.group-handle')).toHaveCount(13); // 15 tiles in two shelves → 7 + 6 boundaries
    const handles = p3.locator('.group-handle');
    await expect(handles.nth(2)).toHaveAttribute('aria-pressed', 'false');
    await handles.nth(2).click();
    await expect(handles.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(handles.nth(2)).toHaveAttribute('aria-label', /Remove group space before/);
    // Group mode replaces discard with a clear Done action and keeps the discard disabled.
    await expect(p3.getByRole('button', { name: 'Done' })).toBeEnabled();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toHaveCount(0);
    await expect(p3.locator('.action-hint')).toContainText('Tap + between tiles to add a gap');
    await p3.getByRole('button', { name: 'Done' }).click();
    await expect(p3.locator('.group-handle')).toHaveCount(0);
    await expect(p3.locator('.action-hint')).toContainText('Select a tile to discard');
    await p3.waitForTimeout(500);
    // The break appears as a wider gap between tile 3 and 4 (zero-based indices 2 → 3) while all other gaps stay even.
    const breakGap = await gapBetween(p3, 2, 3);
    const otherGap = await gapBetween(p3, 3, 4);
    expect(breakGap).toBeGreaterThan(otherGap + 6);
    expect(otherGap).toBeCloseTo(normalGap, 0);

    // Refresh: seat, hand, manual order and the group space all return.
    await p3.reload();
    await expect(p3.locator('.game-screen')).toBeVisible({ timeout: 15_000 });
    await expect(p3.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 10_000 });
    await waitForDiscardTurn([p3]);
    expect(await rackTileIds(p3)).toEqual(afterDrag);
    expect(await gapBetween(p3, 2, 3)).toBeGreaterThan(otherGap + 6);
    await expect(p3.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');

    // Locked tile is still protected after the reconnect.
    const lockedAfter = rackButton(p3, /locked — just taken from discard/);
    await expect(lockedAfter).toHaveCount(1);
    await lockedAfter.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeDisabled();
    const unlocked = p3.locator('.tile-rack .rack-tile-btn:not([aria-label*="locked"])').first();
    await unlocked.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeEnabled();
    await p3.getByRole('button', { name: 'Discard tile' }).click();
    const p4 = await waitForDrawTurn(pages);
    expect(new Set([starter, p2, p3, p4]).size).toBe(4);
    await expect(p4.locator('.own-turn-pill')).toBeVisible();
    await expect(p4.locator('.action-hint.action-wait')).toHaveCount(0);

    await expectNoHorizontalOverflow(p3);
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('rotating the phones keeps the game intact, and touch drag-to-discard wins without any social UI', async ({ browser }) => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphoneMax', 'pixel7', 'iphoneSE'],
    });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter = await findStarter(pages);
    const starterName = await ownName(starter);

    // Rotate every device to landscape: nothing resets or moves.
    const originalSizes = pages.map((p) => p.viewportSize()!);
    const labelsBeforeRotate = await Promise.all(
      pages.map((p) =>
        p.locator('.tile-rack .rack-tile-btn').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))),
      ),
    );
    const idsBeforeRotate = await rackTileIds(starter);
    for (const page of pages) await page.setViewportSize({ width: 844, height: 390 });
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'landscape');
    await expect(starter.locator('.rack-shelf')).toHaveCount(2);
    expect(await rackTileIds(starter)).toEqual(idsBeforeRotate);
    expect(await rackCount(starter)).toBe(15);
    await expect(starter.locator('.result-overlay')).toHaveCount(0);
    await expect(starter.locator('.own-turn-pill')).toBeVisible();
    await expect(starter.locator('.action-hint')).toContainText('Select a tile to discard');
    await expectNoHorizontalOverflow(starter);
    for (const locator of [
      starter.locator('.tile-rack'),
      starter.locator('.game-action-bar'),
      starter.locator('.table-felt'),
      starter.locator('.game-top'),
    ]) {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(-1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(391);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(845);
    }
    for (let i = 0; i < pages.length; i++) await pages[i]!.setViewportSize(originalSizes[i]!);
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'portrait');
    await expect(starter.locator('.rack-shelf')).toHaveCount(2);
    expect(await rackTileIds(starter)).toEqual(idsBeforeRotate);
    for (const page of pages) {
      const labels = await page
        .locator('.tile-rack .rack-tile-btn')
        .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
      expect(labels).toEqual(labelsBeforeRotate[pages.indexOf(page)]);
    }

    // Social UI is gone for good.
    for (const page of pages) {
      await expect(page.locator('.chat-panel')).toHaveCount(0);
      await expect(page.locator('.reaction-layer')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /chat|reaction|send a reaction/i })).toHaveCount(0);
    }

    // Drag the winning final discard onto the discard pile with a real touch gesture.
    const winningTile = rackButton(starter, /^Yellow 13$/);
    const from = await centerOf(winningTile);
    const dropCard = starter.locator('.table-piles-row .pile-btn').nth(1).locator('.pile-card');
    const to = await centerOf(dropCard);
    await touchDrag(starter, from, to, 10);
    await expect(starter.locator('.result-overlay')).toBeVisible({ timeout: 8_000 });
    await expect(starter.locator('.result-overlay')).toContainText(`${starterName} wins the round`);
    await expect(starter.locator('.result-overlay')).toContainText('Classic win');
    for (const page of pages) {
      await expect(page.locator('.result-overlay')).toBeVisible({ timeout: 8_000 });
    }

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});
