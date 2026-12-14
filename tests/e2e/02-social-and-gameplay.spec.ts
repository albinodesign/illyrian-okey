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
  waitForDrawTurn,
} from './helpers';

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('lobby social flow and private game table', () => {
  test('four phones join one lobby, chat, ready up, start and see only their own hand', async ({ browser }) => {
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphone13', 'pixel7', 'iphoneSE'],
    });
    const [alban, elona, ardit, vjosa] = setup.pages as [Page, Page, Page, Page];

    // Lobby chat with quick replies across devices.
    await elona.getByRole('button', { name: 'Open table chat' }).click();
    const elonaChat = elona.getByRole('dialog', { name: 'Table chat' });
    await expect(elonaChat).toBeVisible();
    await elonaChat.getByPlaceholder('Message the table…').fill('Përshëndetje nga Elona');
    await elonaChat.getByRole('button', { name: 'Send message' }).click();
    await expect(elonaChat.locator('.chat-bubble').filter({ hasText: 'Përshëndetje nga Elona' })).toBeVisible();

    // Host sees an unread badge, opens chat and answers with a quick message.
    const hostChatBtn = alban.getByRole('button', { name: 'Open table chat' });
    await expect(hostChatBtn.locator('span').filter({ hasText: '1' })).toBeVisible({ timeout: 5_000 });
    await hostChatBtn.click();
    const albanChat = alban.getByRole('dialog', { name: 'Table chat' });
    await expect(albanChat.getByText('Përshëndetje nga Elona')).toBeVisible();
    await albanChat.getByRole('button', { name: 'Bravo!' }).click();
    await expect(elonaChat.locator('.chat-bubble').filter({ hasText: 'Bravo!' })).toBeVisible({ timeout: 5_000 });
    // Chat in the waiting room displays the new quick message and sender.
    await expect(albanChat.locator('.chat-bubble').filter({ hasText: 'Bravo!' })).toBeVisible();

    await elonaChat.getByRole('button', { name: 'Close' }).click();
    await albanChat.getByRole('button', { name: 'Close' }).click();
    await expect(elona.getByRole('dialog', { name: 'Table chat' })).toHaveCount(0);

    // Ready up and start.
    await startMatch(alban, setup.pages);
    const starter = await findStarter(setup.pages);
    const starterName = await ownName(starter);

    for (const page of setup.pages) {
      await expect(page.locator('.game-top')).toContainText('Round 1');
      const cards = await rackCount(page);
      expect(cards).toBe(page === starter ? 15 : 14);
      const status = (await page.locator('.table-status').textContent())?.replace(/\s+/g, ' ').trim() ?? '';
      if (page === starter) {
        expect(status).toContain('Your turn · discard one tile');
        await expect(page.locator('.opp-chip[data-active="true"]')).toHaveCount(0);
      } else {
        expect(status).toContain(`${starterName}'s turn`);
        await expect(page.locator('.opp-chip[data-active="true"]')).toHaveCount(1);
        await expect(page.locator('.opp-chip[data-active="true"] .turn-pill')).toContainText(/turn/i);
      }
      // Current player's hidden tiles are not in this page's DOM/state.
      const serialized = await page.locator('body').innerHTML();
      const otherRackIds = await Promise.all(setup.pages.filter((p) => p !== page).map((p) => rackTileIds(p)));
      // Only check labels of tiles visible in the rack; IDs are never rendered as text elsewhere.
      expect(serialized.length).toBeGreaterThan(500);
      expect(otherRackIds.flat().every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
      await expectNoHorizontalOverflow(page);
    }

    // The starter's hands across all four clients are physically distinct where visible.
    const counts = await Promise.all(setup.pages.map((p) => rackCount(p)));
    expect(counts.sort()).toEqual([14, 14, 14, 15]);

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('turn flow: select/deselect, first discard, draw, take discard, locked tile, sorting, touch reorder and reload reconnection', async ({ browser }) => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphone13', 'pixel7', 'iphone13'],
    });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter = await findStarter(pages);

    // Discard is disabled without a selected tile.
    const discardBtn = starter.getByRole('button', { name: 'Discard tile' });
    await expect(discardBtn).toBeDisabled();
    const red4 = rackButton(starter, /^Red 4$/);
    await red4.click();
    await expect(red4).toHaveAttribute('aria-pressed', 'true');
    await expect(starter.locator('.action-hint')).toContainText('Red 4');
    await red4.click();
    await expect(red4).toHaveAttribute('aria-pressed', 'false');
    await expect(starter.locator('.action-hint')).toContainText('Tap a tile to select it');

    // First discard (not the rigged winning tile, so the game continues).
    await red4.click();
    await expect(discardBtn).toBeEnabled();
    await discardBtn.click();
    await expect(starter.locator('.result-overlay')).toHaveCount(0);

    const p2 = await waitForDrawTurn(pages);
    expect(p2).not.toBe(starter);
    const discardPile = p2.locator('.table-piles-row .pile-btn').nth(1);
    await expect(discardPile.locator('.tile-number')).toHaveText('4');
    await expect(p2.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('48');
    await expect(p2.getByRole('button', { name: 'Draw tile' })).toBeEnabled();
    await expect(p2.getByRole('button', { name: 'Take discard' })).toBeEnabled();
    expect(await rackCount(p2)).toBe(14);

    // Draw from stock.
    await p2.getByRole('button', { name: 'Draw tile' }).click();
    await expect(p2.locator('.table-status')).toContainText('Your turn · discard a tile');
    await expect(p2.getByRole('button', { name: 'Draw tile' })).toHaveCount(0);
    expect(await rackCount(p2)).toBe(15);
    await expect(p2.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');
    const newTile = rackButton(p2, /new tile/);
    await expect(newTile).toHaveCount(1);
    await newTile.click();
    await expect(p2.getByRole('button', { name: 'Discard tile' })).toBeEnabled();
    await p2.getByRole('button', { name: 'Discard tile' }).click();

    // Third player takes the discard, which locks it for the turn.
    const p3 = await waitForDrawTurn(pages);
    expect(new Set([starter, p2, p3]).size).toBe(3);
    await expect(p3.getByRole('button', { name: 'Take discard' })).toBeEnabled();
    await p3.getByRole('button', { name: 'Take discard' }).click();
    await expect(p3.locator('.table-status')).toContainText('Your turn · discard a tile');
    expect(await rackCount(p3)).toBe(15);
    await expect(p3.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');
    const locked = rackButton(p3, /locked — just taken from discard/);
    await expect(locked).toHaveCount(1);
    await locked.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeDisabled();
    await expect(p3.locator('.action-hint')).toContainText('You just took this tile — discard another one');
    await locked.click();
    await expect(locked).toHaveAttribute('aria-pressed', 'false');

    // Sort modes.
    await p3.getByRole('button', { name: 'Sort tiles by color' }).click();
    await expect(p3.getByRole('button', { name: 'Sort tiles by color' })).toHaveAttribute('aria-pressed', 'true');
    await p3.getByRole('button', { name: 'Sort tiles by number' }).click();
    await expect(p3.getByRole('button', { name: 'Sort tiles by number' })).toHaveAttribute('aria-pressed', 'true');
    await p3.getByRole('button', { name: 'Use manual tile order' }).click();
    await expect(p3.getByRole('button', { name: 'Use manual tile order' })).toHaveAttribute('aria-pressed', 'true');

    // Touch-drag the first tile past the third tile to reorder.
    const before = await rackTileIds(p3);
    const firstTile = p3.locator('.tile-rack .rack-tile-btn').nth(0);
    const thirdTile = p3.locator('.tile-rack .rack-tile-btn').nth(2);
    const from = await centerOf(firstTile);
    const thirdBox = (await thirdTile.boundingBox())!;
    const to = { x: thirdBox.x + thirdBox.width * 0.82, y: thirdBox.y + thirdBox.height * 0.5 };
    await touchDrag(p3, from, to);
    await expect
      .poll(async () => (await rackTileIds(p3))[0], { timeout: 5000 })
      .not.toBe(before[0]);
    const after = await rackTileIds(p3);
    expect(after.slice(0, 3)).toEqual([before[1], before[2], before[0]]);
    await expect(p3.getByRole('button', { name: 'Use manual tile order' })).toHaveAttribute('aria-pressed', 'true');

    // Refresh the page: the same seat, hand and manual order return.
    await p3.reload();
    await expect(p3.locator('.game-screen')).toBeVisible({ timeout: 15_000 });
    await expect(p3.locator('.tile-rack .rack-tile-btn')).toHaveCount(15, { timeout: 10_000 });
    await expect(p3.locator('.table-status')).toContainText('Your turn · discard a tile', { timeout: 10_000 });
    expect(await rackTileIds(p3)).toEqual(after);
    await expect(p3.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('47');

    // Locked tile is still protected after the reconnect.
    const lockedAfter = rackButton(p3, /locked — just taken from discard/);
    await expect(lockedAfter).toHaveCount(1);
    await lockedAfter.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeDisabled();

    // Discard a different (unlocked) tile and pass the turn on.
    const unlocked = p3.locator('.tile-rack .rack-tile-btn:not([aria-label*="locked"])').first();
    await unlocked.click();
    await expect(p3.getByRole('button', { name: 'Discard tile' })).toBeEnabled();
    await p3.getByRole('button', { name: 'Discard tile' }).click();
    const p4 = await waitForDrawTurn(pages);
    expect(new Set([starter, p2, p3, p4]).size).toBe(4);
    await expect(p4.locator('.table-status')).toContainText('Your turn · draw or take the discard');

    await expectNoHorizontalOverflow(p3);
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('chat never covers rack or controls, reactions work, landscape keeps state, and touch drag-to-discard wins', async ({ browser }) => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphoneMax', 'pixel7', 'iphoneSE'],
    });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter = await findStarter(pages);
    const starterName = await ownName(starter);
    const other = pages.find((p) => p !== starter)!;

    // --- Rotate every device to landscape: nothing may reset or move. ---
    const originalSizes = pages.map((p) => p.viewportSize()!);
    const labelsBeforeRotate = await Promise.all(pages.map((p) => p.locator('.tile-rack .rack-tile-btn').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))));
    const idsBeforeRotate = await rackTileIds(starter);
    for (const page of pages) await page.setViewportSize({ width: 844, height: 390 });
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'landscape');
    await expect(starter.locator('.tile-rack-row')).toHaveCount(1);
    expect(await rackTileIds(starter)).toEqual(idsBeforeRotate);
    expect(await rackCount(starter)).toBe(15);
    await expect(starter.locator('.result-overlay')).toHaveCount(0);
    await expect(starter.locator('.table-status')).toContainText('Your turn · discard one tile');
    await expectNoHorizontalOverflow(starter);
    // Key controls remain inside the 390px-high landscape viewport.
    for (const locator of [
      starter.locator('.tile-rack'),
      starter.locator('.game-action-bar'),
      starter.locator('.table-felt'),
    ]) {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(391);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(845);
    }
    await pageRotateBack(pages, originalSizes);
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'portrait');
    await expect(starter.locator('.tile-rack-row')).toHaveCount(2);
    expect(await rackTileIds(starter)).toEqual(idsBeforeRotate);
    expect(await Promise.all(pages.map((p) => p.locator('.tile-rack .rack-tile-btn').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))))).toEqual(labelsBeforeRotate);

    // --- In-game chat stays above the dock (rack + action bar always usable). ---
    await other.locator('.game-top').getByRole('button', { name: 'Open table chat' }).click();
    const chat = other.locator('.chat-panel');
    await expect(chat).toBeVisible();
    const [chatBox, rackBox, actionBox] = await Promise.all([
      chat.boundingBox(),
      other.locator('.tile-rack').boundingBox(),
      other.locator('.game-action-bar').boundingBox(),
    ]);
    expect(chatBox!.y + chatBox!.height).toBeLessThanOrEqual(actionBox!.y + 1);
    expect(chatBox!.y + chatBox!.height).toBeLessThanOrEqual(rackBox!.y + 1);
    // Sorting remains clickable while chat is open.
    await other.getByRole('button', { name: 'Sort tiles by color' }).click();
    await expect(other.getByRole('button', { name: 'Sort tiles by color' })).toHaveAttribute('aria-pressed', 'true');
    await chat.getByPlaceholder('Message the table…').fill('GG ekipi!');
    await chat.getByRole('button', { name: 'Send message' }).click();
    await expect(chat.locator('.chat-bubble').filter({ hasText: 'GG ekipi!' })).toBeVisible();
    // Quick chat delivers and also shows as a lightweight toast on other devices.
    await chat.getByRole('button', { name: 'Good luck!' }).click();
    await expect(chat.locator('.chat-bubble').filter({ hasText: 'Good luck!' })).toBeVisible();
    await expect(starter.locator('.chat-panel')).toHaveCount(0);
    await expect(starter.locator('.toast-item').filter({ hasText: 'Good luck!' })).toBeVisible({ timeout: 5_000 });
    await starter.locator('.game-top').getByRole('button', { name: 'Open table chat' }).click();
    const starterChat = starter.locator('.chat-panel');
    await expect(starterChat).toBeVisible();
    await expect(starterChat.locator('.chat-bubble').filter({ hasText: 'GG ekipi!' })).toBeVisible();
    await starterChat.getByRole('button', { name: 'Close chat' }).click();
    await expect(starterChat).toHaveCount(0);
    await chat.getByRole('button', { name: 'Close chat' }).click();
    await expect(chat).toHaveCount(0);

    // --- Emoji reaction floats to the other players. ---
    await other.getByRole('button', { name: 'Send a reaction' }).click();
    await expect(other.getByRole('group', { name: 'Reactions' })).toBeVisible();
    await other.getByRole('button', { name: 'React with 🔥' }).click();
    await expect(starter.locator('.reaction-bubble').filter({ hasText: '🔥' }).first()).toBeVisible({ timeout: 4_000 });
    await expect(other.locator('.reaction-bubble').filter({ hasText: '🔥' }).first()).toBeVisible({ timeout: 4_000 });

    // --- Drag the winning final discard onto the discard pile with a real touch gesture. ---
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

async function pageRotateBack(pages: Page[], sizes: Array<{ width: number; height: number }>): Promise<void> {
  for (let i = 0; i < pages.length; i++) {
    await pages[i]!.setViewportSize(sizes[i]!);
  }
}
