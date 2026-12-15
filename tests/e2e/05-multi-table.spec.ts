import { expect, test, type Page } from '@playwright/test';
import {
  closeSessions,
  createLobby,
  findStarter,
  joinViaCode,
  joinViaInvite,
  launchMobile,
  ownName,
  rackButton,
  rackCount,
  setupTable,
  startMatch,
  type MobileSession,
} from './helpers';

async function makeQuickMatchRules(host: Page): Promise<void> {
  await host.getByRole('button', { name: /Table rules/i }).click();
  const dialog = host.getByRole('dialog', { name: 'Table rules' });
  await expect(dialog).toBeVisible();
  // 20 → 10 starting points, 2 → 10 ordinary win. First win ends the match at zero.
  for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: 'Decrease Starting points' }).click();
  for (let i = 0; i < 8; i++) await dialog.getByRole('button', { name: 'Increase Ordinary win' }).click();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe('Scenario A — two-player table', () => {
  test('select 2 players, edit rules, play a complete match, verify results and rematch', async ({ browser }) => {
    const sessions: MobileSession[] = [await launchMobile(browser, 'iphone13'), await launchMobile(browser, 'pixel7')];
    const [host, guest] = sessions.map((s) => s.page) as [Page, Page];
    const code = await createLobby(host, 'Alban', 'Eagle wing', 2);
    // Only two seats are displayed for a two-player table.
    await expect(host.locator('.seat-card')).toHaveCount(2);
    await expect(host.locator('.seat-card[data-empty="true"]')).toHaveCount(1);
    await expect(host.getByRole('button', { name: /Table rules/i })).toContainText('2 players');

    await makeQuickMatchRules(host);
    await expect(host.getByRole('button', { name: /Table rules/i })).toContainText('2 players · 10 pts · 10/4/4');

    await joinViaInvite(guest, code, 'Elona', 'Sun of the south');
    await expect(host.locator('.seat-card[data-empty="true"]')).toHaveCount(0);
    await expect(guest.locator('.seat-card')).toHaveCount(2);
    await expect(guest.getByRole('button', { name: /Table rules/i })).toContainText('2 players · 10 pts · 10/4/4');
    await startMatch(host, [host, guest]);

    for (const page of [host, guest]) {
      await expect(page.locator('.game-screen')).toHaveAttribute('data-count', '2');
      await expect(page.locator('.game-screen')).toHaveAttribute('data-round', '1');
      // Two-player table: exactly one opponent, placed across; no left/right seats.
      await expect(page.locator('.opp-chip')).toHaveCount(1);
      await expect(page.locator('.opp-chip[data-side="across"]')).toHaveCount(1);
      await expect(page.locator('.game-left .opp-chip')).toHaveCount(0);
      await expect(page.locator('.game-right .opp-chip')).toHaveCount(0);
      // 2 players: stock 106 − 1 indicator − 15 − 14 = 76.
      await expect(page.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('76');
    }
    const counts = [await rackCount(host), await rackCount(guest)].sort();
    expect(counts).toEqual([14, 15]);

    const starter = await findStarter([host, guest]);
    const starterName = await ownName(starter);
    await rackButton(starter, /^Yellow 13$/).click();
    await starter.getByRole('button', { name: 'Discard tile' }).click();

    for (const page of [host, guest]) {
      const results = page.locator('[data-testid="match-results"]');
      await expect(results).toBeVisible({ timeout: 8_000 });
      await expect(results.getByRole('heading', { name: `${starterName} takes the table` })).toBeVisible();
      await expect(results.locator('[data-testid^="ranking-"]')).toHaveCount(2);
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText(starterName);
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText('10');
      await expect(results.locator('[data-testid="ranking-2"]')).toContainText('0');
    }

    // Host starts a rematch: back to a clean two-seat lobby.
    await host.locator('[data-testid="match-results"]').getByRole('button', { name: 'Play again' }).click();
    for (const page of [host, guest]) {
      await expect(page.locator('.seat-card')).toHaveCount(2, { timeout: 8_000 });
      await expect(page.locator('.seat-card[data-empty="true"]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Table rules/i })).toContainText('2 players · 10 pts');
      await expect(page.locator('.seat-ready-badge').filter({ hasText: 'Not ready' })).toHaveCount(2);
    }
    await expect(host.getByRole('button', { name: 'Start match' })).toBeDisabled();
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});

test.describe('Scenario B — three-player table', () => {
  test('select 3 players, play a complete match, verify layout, stock, results and rematch', async ({ browser }) => {
    const sessions: MobileSession[] = [];
    for (let i = 0; i < 3; i++) sessions.push(await launchMobile(browser, i === 1 ? 'pixel7' : 'iphone13'));
    const [host, p2, p3] = sessions.map((s) => s.page) as [Page, Page, Page];
    const code = await createLobby(host, 'Alban', 'Eagle wing', 3);
    await expect(host.locator('.seat-card')).toHaveCount(3);
    await expect(host.locator('.seat-card[data-empty="true"]')).toHaveCount(2);

    await makeQuickMatchRules(host);
    await joinViaInvite(p2, code, 'Elona', 'Sun of the south');
    await joinViaCode(p3, code, 'Ardit', 'Stone tower');
    for (const page of [host, p2, p3]) {
      await expect(page.locator('.seat-card[data-empty="true"]')).toHaveCount(0);
      await expect(page.locator('.seat-card')).toHaveCount(3);
      await expect(page.getByRole('button', { name: /Table rules/i })).toContainText('3 players · 10 pts');
    }
    await startMatch(host, [host, p2, p3]);

    for (const page of [host, p2, p3]) {
      await expect(page.locator('.game-screen')).toHaveAttribute('data-count', '3');
      // Three-player table: two opponents left and right; no across seat.
      await expect(page.locator('.opp-chip')).toHaveCount(2);
      await expect(page.locator('.opp-chip[data-side="side"]')).toHaveCount(2);
      await expect(page.locator('.opp-chip[data-side="across"]')).toHaveCount(0);
      // 3 players: stock 106 − 1 indicator − 15 − 14 − 14 = 62.
      await expect(page.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('62');
    }
    const counts = [await rackCount(host), await rackCount(p2), await rackCount(p3)].sort();
    expect(counts).toEqual([14, 14, 15]);

    const starter = await findStarter([host, p2, p3]);
    const starterName = await ownName(starter);
    await rackButton(starter, /^Yellow 13$/).click();
    await starter.getByRole('button', { name: 'Discard tile' }).click();

    for (const page of [host, p2, p3]) {
      const results = page.locator('[data-testid="match-results"]');
      await expect(results).toBeVisible({ timeout: 8_000 });
      await expect(results.getByRole('heading', { name: `${starterName} takes the table` })).toBeVisible();
      await expect(results.locator('[data-testid^="ranking-"]')).toHaveCount(3);
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText(starterName);
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText('10');
      await expect(results.locator('[data-testid="ranking-2"]')).toContainText('0');
      await expect(results.locator('[data-testid="ranking-3"]')).toContainText('0');
    }

    await host.locator('[data-testid="match-results"]').getByRole('button', { name: 'Play again' }).click();
    for (const page of [host, p2, p3]) {
      await expect(page.locator('.seat-card')).toHaveCount(3, { timeout: 8_000 });
      await expect(page.locator('.seat-card[data-empty="true"]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Table rules/i })).toContainText('3 players · 10 pts');
      await expect(page.locator('.seat-ready-badge').filter({ hasText: 'Not ready' })).toHaveCount(3);
    }
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('three-player round rotation: after round one the next starter rotates and the stock stays 62', async ({ browser }) => {
    const { setup, sessions } = await setupTable(browser, { playerCount: 3 });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter1 = await findStarter(pages);
    expect(await rackCount(starter1)).toBe(15);
    await rackButton(starter1, /^Yellow 13$/).click();
    await starter1.getByRole('button', { name: 'Discard tile' }).click();

    for (const page of pages) {
      const overlay = page.locator('.result-overlay');
      await expect(overlay).toBeVisible({ timeout: 8_000 });
      await expect(overlay).toContainText('Classic win');
      await expect(overlay.locator('[data-testid^="score-row-"]')).toHaveCount(3);
      await expect(overlay.locator('[data-testid^="score-row-"]').filter({ hasText: '−2' })).toHaveCount(2);
    }
    await setup.host.locator('.result-overlay').getByRole('button', { name: 'Next round' }).click();
    for (const page of pages) {
      await expect(page.locator('.result-overlay')).toHaveCount(0, { timeout: 8_000 });
      await expect(page.locator('.game-screen')).toHaveAttribute('data-round', '2', { timeout: 8_000 });
      await expect(page.locator('.table-piles-row .pile-btn').nth(0).locator('.pile-count')).toHaveText('62');
    }
    const starter2 = await findStarter(pages);
    expect(starter2).not.toBe(starter1);
    expect(await rackCount(starter2)).toBe(15);
    const counts = await Promise.all(pages.map((p) => rackCount(p)));
    expect(counts.sort()).toEqual([14, 14, 15]);

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});
