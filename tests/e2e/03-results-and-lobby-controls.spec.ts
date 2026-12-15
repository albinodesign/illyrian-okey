import { expect, test, type Page } from '@playwright/test';
import {
  closeSessions,
  createLobby,
  expectSeated,
  findStarter,
  joinViaCode,
  joinViaInvite,
  launchMobile,
  ownName,
  rackButton,
  readyAll,
  setupTable,
  startMatch,
  type MobileSession,
} from './helpers';

test.describe('results, scoring and rematches', () => {
  test('standard win → next round → seven pairs → Okey discard', async ({ browser }) => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(browser, {
      kinds: ['iphone13', 'iphone13', 'pixel7', 'iphoneSE'],
    });
    const pages = setup.pages;
    const host = setup.host;
    await startMatch(host, pages);

    // ---------- Round 1: classic win ----------
    const starter1 = await findStarter(pages);
    const starter1Name = await ownName(starter1);
    await rackButton(starter1, /^Yellow 13$/).click();
    await starter1.getByRole('button', { name: 'Discard tile' }).click();
    for (const page of pages) {
      const overlay = page.locator('.result-overlay');
      await expect(overlay).toBeVisible({ timeout: 8_000 });
      await expect(overlay.getByRole('heading', { name: `${starter1Name} wins the round` })).toBeVisible();
      await expect(overlay.getByText('Classic win', { exact: true })).toBeVisible();
      await expect(overlay.locator('[role="group"]')).toHaveCount(4);
      await expect(overlay.locator('[data-testid^="score-row-"]')).toHaveCount(4);
      await expect(overlay.locator('[data-testid^="score-row-"]').filter({ hasText: '−2' })).toHaveCount(3);
      await expect(overlay.locator('[data-testid^="score-row-"]').filter({ hasText: '—' })).toHaveCount(1);
      await expect(overlay).toContainText('Final discard');
      await expect(overlay).toContainText('Round 1 complete');
    }
    // Only the host can deal the next round.
    await expect(host.locator('.result-overlay').getByRole('button', { name: 'Next round' })).toBeEnabled();
    const guest = pages.find((p) => p !== host)!;
    await expect(guest.locator('.result-overlay').getByRole('button', { name: 'Next round' })).toHaveCount(0);
    await expect(guest.locator('.result-overlay')).toContainText('Waiting for Alban to deal…');

    // ---------- Round 2: seven pairs ----------
    await host.locator('.result-overlay').getByRole('button', { name: 'Next round' }).click();
    for (const page of pages) {
      await expect(page.locator('.result-overlay')).toHaveCount(0, { timeout: 8_000 });
      await expect(page.locator('.game-screen')).toHaveAttribute('data-round', '2', { timeout: 8_000 });
      await expect(page.locator('.tile-rack .rack-tile-btn').first()).toBeVisible();
    }
    const starter2 = await findStarter(pages);
    expect(starter2).not.toBe(starter1);
    const starter2Name = await ownName(starter2);
    await rackButton(starter2, /^Yellow 12$/).click();
    await starter2.getByRole('button', { name: 'Discard tile' }).click();
    for (const page of pages) {
      const overlay = page.locator('.result-overlay');
      await expect(overlay.getByRole('heading', { name: `${starter2Name} wins the round` })).toBeVisible({
        timeout: 8_000,
      });
      await expect(overlay.getByText('Seven pairs', { exact: true })).toBeVisible();
      await expect(overlay.locator('[role="group"]')).toHaveCount(7);
      await expect(overlay.locator('[data-testid^="score-row-"]').filter({ hasText: '−4' })).toHaveCount(3);
    }

    // ---------- Round 3: discarding a real Okey tile ----------
    await host.locator('.result-overlay').getByRole('button', { name: 'Next round' }).click();
    for (const page of pages) {
      await expect(page.locator('.result-overlay')).toHaveCount(0, { timeout: 8_000 });
      await expect(page.locator('.game-screen')).toHaveAttribute('data-round', '3', { timeout: 8_000 });
    }
    const starter3 = await findStarter(pages);
    expect(starter3).not.toBe(starter2);
    const starter3Name = await ownName(starter3);
    const okeyTile = rackButton(starter3, /^Red 5, Okey wildcard/);
    await expect(okeyTile).toHaveCount(1);
    await okeyTile.click();
    await starter3.getByRole('button', { name: 'Discard tile' }).click();
    for (const page of pages) {
      const overlay = page.locator('.result-overlay');
      await expect(overlay.getByRole('heading', { name: `${starter3Name} wins the round` })).toBeVisible({
        timeout: 8_000,
      });
      await expect(overlay.getByText('Okey discard', { exact: true }).first()).toBeVisible();
      await expect(overlay.locator('[role="group"]')).toHaveCount(4);
      await expect(overlay.locator('[data-testid^="score-row-"]').filter({ hasText: '−4' })).toHaveCount(3);
      await expect(overlay).toContainText('Round 3 complete');
    }

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('custom Classic-20 rules → match ends at zero → final ranking → play again resets the table', async ({ browser }) => {
    test.setTimeout(120_000);
    const sessions: MobileSession[] = [];
    for (let i = 0; i < 4; i++) sessions.push(await launchMobile(browser, i === 2 ? 'pixel7' : 'iphone13'));
    const [host, p2, p3, p4] = sessions.map((s) => s.page) as [Page, Page, Page, Page];
    const pages = [host, p2, p3, p4];

    const code = await createLobby(host, 'Alban', 'Eagle wing');

    // Host edits rules: starting points 20 → 10, ordinary win 2 → 10.
    await host.getByRole('button', { name: /Table rules/i }).click();
    const rulesDialog = host.getByRole('dialog', { name: 'Table rules' });
    await expect(rulesDialog).toBeVisible();
    for (let i = 0; i < 2; i++) await rulesDialog.getByRole('button', { name: 'Decrease Starting points' }).click();
    for (let i = 0; i < 8; i++) await rulesDialog.getByRole('button', { name: 'Increase Ordinary win' }).click();
    await rulesDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(rulesDialog).toHaveCount(0);
    await expect(host.getByRole('button', { name: /Table rules/i })).toContainText('10 pts · 10/4/4');

    await joinViaInvite(p2, code, 'Elona', 'Sun of the south');
    await joinViaCode(p3, code, 'Ardit', 'Stone tower');
    await joinViaInvite(p4, code, 'Vjosa', 'Flame');
    for (const page of pages) {
      await expect(page.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(4, { timeout: 10_000 });
      await expect(page.getByRole('button', { name: /Table rules/i })).toContainText('10 pts · 10/4/4');
    }
    await readyAll(pages);
    await host.getByRole('button', { name: 'Start match' }).click();
    for (const page of pages) await expect(page.locator('.game-screen')).toBeVisible({ timeout: 12_000 });

    const starter = await findStarter(pages);
    const starterName = await ownName(starter);
    await rackButton(starter, /^Yellow 13$/).click();
    await starter.getByRole('button', { name: 'Discard tile' }).click();

    for (const page of pages) {
      const results = page.locator('[data-testid="match-results"]');
      await expect(results).toBeVisible({ timeout: 8_000 });
      await expect(results.getByRole('heading', { name: `${starterName} takes the table` })).toBeVisible();
      await expect(results).toContainText('The match ended when a player reached zero points.');
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText(starterName);
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText('10');
      await expect(results.locator('[data-testid="ranking-1"]')).toContainText('Rounds won: 1');
      for (const rank of [2, 3, 4]) {
        await expect(results.locator(`[data-testid="ranking-${rank}"]`)).toContainText('0');
      }
    }

    // Host controls rematch; guests wait and stay on results.
    const guest = starter === host ? p2 : starter;
    await expect(guest.locator('[data-testid="match-results"]').getByRole('button', { name: 'Play again' })).toHaveCount(0);
    await expect(guest.locator('[data-testid="match-results"]')).toContainText('Waiting for Alban to set up a rematch…');
    await expect(host.locator('[data-testid="match-results"]').getByRole('button', { name: 'Play again' })).toBeVisible();
    await host.locator('[data-testid="match-results"]').getByRole('button', { name: 'Play again' }).click();

    for (const page of pages) {
      await expect(page.locator('[data-testid="match-results"]')).toHaveCount(0, { timeout: 8_000 });
      await expect(page.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(4, { timeout: 8_000 });
      await expect(page.getByRole('button', { name: /Table rules/i })).toContainText('10 pts · 10/4/4');
      if (page === host) await expect(page.getByRole('button', { name: 'Start match' })).toBeDisabled();
      else await expect(page.getByRole('button', { name: 'Start match' })).toHaveCount(0);
      await expect(page.locator('.seat-ready-badge').filter({ hasText: 'Not ready' })).toHaveCount(4);
    }
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});

test.describe('lobby controls, invitations and validation', () => {
  test('profile edit, host transfer, kick, and leaving are synchronized', async ({ browser }) => {
    const { setup, sessions } = await setupTable(browser);
    const [alban, elona, ardit, vjosa] = setup.pages as [Page, Page, Page, Page];

    // Non-host edits their name and emblem; everyone sees the change.
    await ardit.getByRole('button', { name: 'Edit your name and emblem' }).click();
    const profileDialog = ardit.getByRole('dialog', { name: 'Your seat' });
    await expect(profileDialog).toBeVisible();
    await profileDialog.getByLabel('Your name').fill('Ardit Pro');
    await profileDialog.getByRole('radio', { name: 'Morning star' }).click();
    await profileDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(profileDialog).toHaveCount(0);
    for (const page of setup.pages) await expectSeated(page, 'Ardit Pro');

    // Host transfers host privileges to Elona.
    await alban.getByRole('button', { name: 'Player options — Elona' }).click();
    await alban.getByRole('dialog').getByRole('button', { name: 'Make host' }).click();
    const confirmHost = alban.getByRole('dialog', { name: 'Make host' });
    await expect(confirmHost).toBeVisible();
    await confirmHost.getByRole('button', { name: 'Make host' }).click();
    await expect(elona.getByRole('button', { name: 'Start match' })).toBeVisible({ timeout: 8_000 });
    await expect(alban.getByRole('button', { name: 'Start match' })).toHaveCount(0);
    await expect(alban.locator('.seat-card').filter({ hasText: 'Elona' })).toContainText('Host');
    await expect(elona.locator('.seat-card').filter({ hasText: 'Alban' })).not.toContainText('Host');

    // The new host removes Vjosa, who is sent home with a clear notice.
    await elona.getByRole('button', { name: 'Player options — Vjosa' }).click();
    await elona.getByRole('dialog').getByRole('button', { name: 'Remove from table' }).click();
    const confirmRemove = elona.getByRole('dialog', { name: 'Remove from table' });
    await expect(confirmRemove).toBeVisible();
    await confirmRemove.getByRole('button', { name: 'Remove from table' }).click();
    await expect(vjosa).toHaveURL(/\/$/, { timeout: 8_000 });
    await expect(vjosa.locator('.toast-item').filter({ hasText: 'You were removed from this table.' })).toBeVisible({
      timeout: 5_000,
    });
    for (const page of [alban, elona, ardit]) {
      await expect(page.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(3, { timeout: 8_000 });
      await expect(page.getByText('Waiting for players (3/4)')).toBeVisible();
    }
    await expect(elona.getByRole('button', { name: 'Start match' })).toBeDisabled();

    // Another player leaves voluntarily.
    await ardit.getByRole('button', { name: 'Leave room' }).click();
    const leaveDialog = ardit.getByRole('dialog', { name: 'Leave this lobby?' });
    await leaveDialog.getByRole('button', { name: 'Leave room' }).click();
    await expect(ardit).toHaveURL(/\/$/, { timeout: 8_000 });
    await expect(alban.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(2, { timeout: 8_000 });

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });

  test('join validation, full rooms, in-progress rooms and home return banner', async ({ browser }) => {
    test.setTimeout(120_000);
    const sessions: MobileSession[] = [];
    for (let i = 0; i < 5; i++) sessions.push(await launchMobile(browser, 'iphone13'));
    const [host, p2, p3, p4, fifth] = sessions.map((s) => s.page) as [Page, Page, Page, Page, Page];

    // Invalid code format on the join page.
    await fifth.goto('/join');
    await fifth.getByLabel('Table code').fill('not-a-code');
    await fifth.getByLabel('Your name').fill('Miri');
    await fifth.getByRole('button', { name: 'Take a seat' }).click();
    await expect(fifth.locator('form').getByRole('alert')).toContainText('That code does not look right. Use the format ILLY-7K92.');

    // Valid format, unknown table.
    await fifth.getByLabel('Table code').fill('ILLY-2222');
    await fifth.getByRole('button', { name: 'Take a seat' }).click();
    await expect(fifth.locator('form').getByRole('alert')).toContainText('That table does not exist or has expired.');

    // Full table on an invitation link.
    const code = await createLobby(host, 'Alban', 'Eagle wing');
    await joinViaInvite(p2, code, 'Elona', 'Sun of the south');
    await joinViaCode(p3, code, 'Ardit', 'Stone tower');
    await joinViaInvite(p4, code, 'Vjosa', 'Flame');
    await expect(host.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(4, { timeout: 10_000 });
    await fifth.goto(`/room/${code}`);
    await fifth.getByLabel('Your name').fill('Miri');
    await fifth.getByRole('button', { name: 'Take a seat' }).click();
    await expect(fifth.locator('form').getByRole('alert')).toContainText('That table is already full.');

    // Home shows a "seat waiting" banner when this browser is already in a room.
    await p2.goto('/');
    const returnBanner = p2.getByRole('link', { name: new RegExp(`Return to lobby ${code}`) });
    await expect(returnBanner).toBeVisible({ timeout: 8_000 });
    await returnBanner.click();
    await expect(p2).toHaveURL(new RegExp(`/room/${code}$`));
    await expectSeated(p2, 'Elona');

    // In-progress room rejects newcomers.
    await readyAll([host, p2, p3, p4]);
    await host.getByRole('button', { name: 'Start match' }).click();
    await expect(host.locator('.game-screen')).toBeVisible({ timeout: 12_000 });
    await fifth.goto(`/room/${code}`);
    await fifth.getByLabel('Your name').fill('Miri');
    await fifth.getByRole('button', { name: 'Take a seat' }).click();
    await expect(fifth.locator('form').getByRole('alert')).toContainText('That table is already playing.');

    // Visiting a dead invitation shows a clear invalid screen.
    await fifth.goto('/room/ILLY');
    await expect(fifth.getByRole('heading', { name: 'Invalid invitation' })).toBeVisible();

    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});
