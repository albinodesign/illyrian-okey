import { expect, test, webkit, type Browser } from '@playwright/test';
import {
  centerOf,
  closeSessions,
  findStarter,
  launchMobile,
  rackButton,
  rackCount,
  setupTable,
  startMatch,
  waitForDrawTurn,
  waitForRackSettled,
  type MobileSession,
} from './helpers';

/**
 * Runs on Playwright's WebKit engine with iPhone device descriptors — the
 * closest automated equivalent to iPhone Safari. Chromium-based specs cover
 * Chrome/Android.
 */
test.describe('iPhone Safari (WebKit engine)', () => {
  let safari: Browser;

  test.beforeAll(async () => {
    safari = await webkit.launch();
  });

  test.afterAll(async () => {
    await safari.close();
  });

  test('homepage, safe settings and the rules page render and function in Safari', async () => {
    const session = await launchMobile(safari, 'iphone13');
    const { page } = session;
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /ILLYRIAN\s+OKEY/i })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Shqip', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Cilësimet' })).toBeVisible();
    await page.getByRole('button', { name: 'Kthehu' }).click();
    await expect(page.getByRole('link', { name: /Krijo tavolinë/i })).toBeVisible();
    await page.goto('/rules');
    await expect(page.getByRole('heading', { name: 'Si të luash' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kombinimet e vlefshme' })).toBeVisible();
    expect(session.errors).toEqual([]);
    await closeSessions([session]);
  });

  test('four Safari clients create, join, ready up and play synchronized turns', async () => {
    test.setTimeout(120_000);
    const sessions: MobileSession[] = [];
    let setupResult: Awaited<ReturnType<typeof setupTable>> | null = null;
    try {
      setupResult = await setupTable(safari, {
        kinds: ['iphone13', 'iphone13', 'iphone13', 'iphone13'],
      });
      const { setup } = setupResult;
      const pages = setup.pages;
      sessions.push(...setupResult.sessions);
      await startMatch(setup.host, pages);
      const starter = await findStarter(pages);
      for (const page of pages) {
        await expect(page.locator('.game-screen')).toBeVisible();
      }
      // Starter discards Red 4 without winning.
      const red4 = rackButton(starter, /^Red 4$/);
      await red4.tap();
      await expect(red4).toHaveAttribute('aria-pressed', 'true');
      await starter.getByRole('button', { name: 'Discard tile' }).tap();
      const next = await waitForDrawTurn(pages);
      expect(next).not.toBe(starter);
      await expect(next.getByRole('button', { name: 'Draw tile' })).toBeEnabled();
      await next.getByRole('button', { name: 'Draw tile' }).tap();
      await expect(next.locator('.own-turn-pill')).toBeVisible();
      await expect(next.getByRole('button', { name: 'Draw tile' })).toHaveCount(0);
      expect(await rackCount(next)).toBe(15);
      const newTile = rackButton(next, /new tile/);
      await newTile.tap();
      await next.getByRole('button', { name: 'Discard tile' }).tap();
      const third = await waitForDrawTurn(pages.filter((p) => p !== next));
      await expect(third.getByRole('button', { name: 'Take discard' })).toBeEnabled();
      // No horizontal overflow on any Safari client.
      for (const page of pages) {
        const delta = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(delta).toBeLessThanOrEqual(0);
      }
      for (const session of setupResult.sessions) expect(session.errors).toEqual([]);
    } finally {
      if (setupResult) await closeSessions(setupResult.sessions);
      for (const session of sessions) {
        if (!setupResult?.sessions.includes(session)) await closeSessions([session]);
      }
    }
  });

  test('landscape layout and result overlay work in Safari', async () => {
    test.setTimeout(120_000);
    const { setup, sessions } = await setupTable(safari, {
      kinds: ['iphone13', 'iphone13', 'iphone13', 'iphone13'],
    });
    const pages = setup.pages;
    await startMatch(setup.host, pages);
    const starter = await findStarter(pages);
    const original = pages.map((p) => p.viewportSize()!);
    // Rotate to landscape (iPhone 13 landscape logical size).
    for (const page of pages) await page.setViewportSize({ width: 844, height: 390 });
    await expect(starter.locator('.game-screen')).toHaveAttribute('data-orientation', 'landscape');
    await expect(starter.locator('.rack-shelf')).toHaveCount(2);
    await expect(starter.locator('.rack-slot')).toHaveCount(24);
    await waitForRackSettled(starter);
    const landscapeRowTops = await starter.locator('.rack-tile-btn').evaluateAll((els) =>
      Array.from(new Set(els.map((el) => Math.round(el.getBoundingClientRect().top * 10) / 10))),
    );
    expect(landscapeRowTops).toHaveLength(2);
    const actionBox = await starter.locator('.game-action-bar').boundingBox();
    expect(actionBox).not.toBeNull();
    expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(391);

    // Pointer drag in WebKit: move a tile into an empty grid slot.
    const from = await centerOf(starter.locator('.rack-tile-btn[data-slot-index="0"]'));
    const to = await centerOf(starter.locator('.rack-slot[data-slot-index="9"]'));
    await starter.mouse.move(from.x, from.y);
    await starter.mouse.down();
    await starter.mouse.move(to.x, to.y, { steps: 10 });
    await starter.mouse.up();
    await waitForRackSettled(starter);
    await expect(starter.locator('.rack-tile-btn[data-slot-index="9"]')).toHaveCount(1);
    await expect(starter.locator('.rack-tile-btn[data-slot-index="0"]')).toHaveCount(0);
    expect(await rackCount(starter)).toBe(15);

    for (const page of pages) await page.setViewportSize(original[pages.indexOf(page)]!);
    await expect(starter.locator('.rack-shelf')).toHaveCount(2);
    // Win the round with the rigged final discard.
    await rackButton(starter, /^Yellow 13$/).tap();
    await starter.getByRole('button', { name: 'Discard tile' }).tap();
    await expect(starter.locator('.result-overlay')).toBeVisible({ timeout: 8_000 });
    await expect(starter.locator('.result-overlay')).toContainText('Classic win');
    for (const session of sessions) expect(session.errors).toEqual([]);
    await closeSessions(sessions);
  });
});

