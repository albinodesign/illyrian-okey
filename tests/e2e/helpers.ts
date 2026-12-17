import { expect, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';

export type MobileKind = 'iphone13' | 'iphoneSE' | 'iphoneMax' | 'pixel7';

const DEVICE_MAP = {
  iphone13: devices['iPhone 13'],
  iphoneSE: devices['iPhone SE'],
  iphoneMax: devices['iPhone 14 Pro Max'],
  pixel7: devices['Pixel 7'],
} as const;

export interface MobileSession {
  context: BrowserContext;
  page: Page;
  errors: string[];
}

export async function launchMobile(browser: Browser, kind: MobileKind = 'iphone13'): Promise<MobileSession> {
  const device = DEVICE_MAP[kind];
  const context = await browser.newContext({
    ...device,
    locale: 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${String(error)}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const text = message.text();
      // Ignore expected transport noise when a test intentionally drops the network.
      if (!text.includes('WebSocket connection') && !text.includes('net::ERR_INTERNET_DISCONNECTED')) {
        errors.push(`console: ${text}`);
      }
    }
  });
  return { context, page, errors };
}

export async function closeSessions(sessions: MobileSession[]): Promise<void> {
  await Promise.allSettled(sessions.map((session) => session.context.close()));
}

export async function createLobby(
  page: Page,
  name = 'Alban',
  avatar?: string,
  playerCount: 2 | 3 | 4 = 4,
): Promise<string> {
  await page.goto('/create');
  await expect(page.getByRole('heading', { name: 'Create a table' })).toBeVisible();
  await page.getByLabel('Your name').fill(name);
  if (avatar) await page.getByRole('radio', { name: avatar }).click();
  if (playerCount !== 4) {
    await page.getByTestId(`player-count-${playerCount}`).click();
    await expect(page.getByTestId(`player-count-${playerCount}`)).toHaveAttribute('aria-checked', 'true');
  }
  await page.getByRole('button', { name: 'Create private table' }).click();
  await page.waitForURL(/\/room\/ILLY-[A-Z0-9]{4}$/, { timeout: 15_000 });
  const code = new URL(page.url()).pathname.split('/').pop()!;
  await expect(page.locator('.seat-card').filter({ hasText: name })).toBeVisible();
  return code;
}

export async function expectSeated(page: Page, name: string): Promise<void> {
  await expect(page.locator('.seat-card').filter({ hasText: name })).toBeVisible({ timeout: 10_000 });
}

export async function joinViaInvite(
  page: Page,
  code: string,
  name: string,
  avatar?: string,
): Promise<void> {
  await page.goto(`/room/${code}`);
  await expect(page.getByRole('button', { name: 'Take a seat' })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Your name').fill(name);
  if (avatar) await page.getByRole('radio', { name: avatar }).click();
  await page.getByRole('button', { name: 'Take a seat' }).click();
  await expectSeated(page, name);
}

export async function joinViaCode(
  page: Page,
  code: string,
  name: string,
  avatar?: string,
): Promise<void> {
  await page.goto('/join');
  await expect(page.getByRole('heading', { name: 'Join a table' })).toBeVisible();
  await page.getByLabel('Table code').fill(code);
  await page.getByLabel('Your name').fill(name);
  if (avatar) await page.getByRole('radio', { name: avatar }).click();
  await page.getByRole('button', { name: 'Take a seat' }).click();
  await page.waitForURL(new RegExp(`/room/${code}$`), { timeout: 10_000 });
  await expectSeated(page, name);
}

export async function readyAll(pages: Page[]): Promise<void> {
  const host = pages[0]!;
  for (const page of pages) {
    const ready = page.getByRole('button', { name: /^I'm ready$/ });
    await expect(ready).toBeEnabled();
    await ready.click();
  }
  await expect(host.getByRole('button', { name: 'Start match' })).toBeEnabled({ timeout: 8_000 });
}

export async function startMatch(hostPage: Page, pages: Page[]): Promise<void> {
  await readyAll(pages);
  await hostPage.getByRole('button', { name: 'Start match' }).click();
  for (const page of pages) {
    await expect(page.locator('.game-screen')).toBeVisible({ timeout: 12_000 });
    await expect(page.locator('.tile-rack .rack-tile-btn').first()).toBeVisible({ timeout: 8_000 });
  }
}

export interface TableSetup {
  code: string;
  host: Page;
  pages: Page[];
  names: string[];
}

export async function setupTable(
  browser: Browser,
  options: { kinds?: MobileKind[]; names?: string[]; avatars?: string[]; playerCount?: 2 | 3 | 4 } = {},
): Promise<{ setup: TableSetup; sessions: MobileSession[] }> {
  const playerCount = options.playerCount ?? 4;
  const defaultKinds: MobileKind[] = ['iphone13', 'iphone13', 'pixel7', 'iphoneSE'];
  const kinds = options.kinds ?? defaultKinds.slice(0, playerCount);
  const names = (options.names ?? ['Alban', 'Elona', 'Ardit', 'Vjosa']).slice(0, playerCount);
  const avatars = options.avatars ?? ['Eagle wing', 'Sun of the south', 'Stone tower', 'Flame'];
  const sessions: MobileSession[] = [];
  for (let i = 0; i < playerCount; i++) sessions.push(await launchMobile(browser, kinds[i]!));
  const pages = sessions.map((s) => s.page);
  const code = await createLobby(pages[0]!, names[0]!, avatars[0], playerCount);
  if (playerCount >= 2) await joinViaInvite(pages[1]!, code, names[1]!, avatars[1]);
  if (playerCount >= 3) await joinViaCode(pages[2]!, code, names[2]!, avatars[2]);
  if (playerCount >= 4) await joinViaInvite(pages[3]!, code, names[3]!, avatars[3]);
  for (const page of pages) {
    await expect(page.locator('.seat-card').filter({ hasNotText: 'Open seat' })).toHaveCount(playerCount, { timeout: 10_000 });
  }
  return { setup: { code, host: pages[0]!, pages, names }, sessions };
}

export async function rackCount(page: Page): Promise<number> {
  return page.locator('.tile-rack .rack-tile-btn').count();
}

export async function rackLabels(page: Page): Promise<string[]> {
  return page.locator('.tile-rack .rack-tile-btn').evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label') ?? ''),
  );
}

export async function rackTileIds(page: Page): Promise<string[]> {
  return page.locator('.tile-rack .rack-tile-btn').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-tile-id') ?? ''),
  );
}

export interface RackTileSnapshot {
  id: string;
  label: string;
  row: number;
  col: number;
  slot: number;
  box: { x: number; y: number; width: number; height: number };
}

/** Reads the persisted two-row grid state and measured tile boxes. */
export async function rackSnapshot(page: Page): Promise<{
  tiles: RackTileSnapshot[];
  slots: Array<string | null>;
}> {
  return page.evaluate(() => {
    const slots = Array.from(document.querySelectorAll<HTMLElement>('.rack-slot')).map((slotEl) => {
      const slot = Number(slotEl.dataset.slotIndex);
      const btn = document.querySelector<HTMLElement>(`.rack-tile-btn[data-slot-index="${slot}"]`);
      return btn?.dataset.tileId ?? null;
    });
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('.rack-tile-btn')).map((btn) => {
      const rect = btn.getBoundingClientRect();
      return {
        id: btn.dataset.tileId ?? '',
        label: btn.getAttribute('aria-label') ?? '',
        row: Number(btn.dataset.row),
        col: Number(btn.dataset.col),
        slot: Number(btn.dataset.slotIndex),
        box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      };
    });
    return { tiles, slots };
  });
}

/** Waits until tile transforms / springs have settled (two identical samples). */
export async function waitForRackSettled(page: Page, timeout = 5000): Promise<void> {
  await expect
    .poll(
      async () => {
        const read = () =>
          page.locator('.rack-tile-btn').evaluateAll((els) =>
            els
              .map((el) => {
                const rect = el.getBoundingClientRect();
                return `${rect.left.toFixed(1)},${rect.top.toFixed(1)},${rect.width.toFixed(1)}`;
              })
              .join('|'),
          );
        const first = await read();
        await page.waitForTimeout(70);
        const second = await read();
        return first === second;
      },
      { timeout, intervals: [80, 100, 120] },
    )
    .toBe(true);
}

export async function findStarter(pages: Page[]): Promise<Page> {
  for (const page of pages) {
    await expect(page.locator('.tile-rack .rack-tile-btn').first()).toBeVisible({ timeout: 10_000 });
  }
  for (const page of pages) {
    if ((await rackCount(page)) === 15) return page;
  }
  throw new Error('No starter page with 15 tiles found');
}

/** Locates a rack tile button by its accessible name (aria-label). */
export function rackButton(page: Page, pattern: RegExp) {
  return page.locator('.tile-rack').getByRole('button', { name: pattern });
}

/** Real touch drag via the Chrome DevTools Protocol (touchStart → touchMove… → touchEnd). */
export async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 9,
): Promise<void> {
  const client = await page.context().newCDPSession(page);
  const point = (x: number, y: number) => ({ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 });
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(from.x, from.y)] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(x, y)] });
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(70);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(220);
  await client.detach().catch(() => undefined);
}

export async function centerOf(locator: ReturnType<Page['locator']>): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element has no bounding box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Returns the page whose turn it is and who can draw (or end the round when stock is empty). */
export async function waitForDrawTurn(pages: Page[], timeout = 12_000): Promise<Page> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const page of pages) {
      const ownTurn = await page.locator('.own-turn-pill').count().catch(() => 0);
      if (!ownTurn) continue;
      const canDraw = await page
        .getByRole('button', { name: /^(Draw tile|End round)/ })
        .count()
        .catch(() => 0);
      if (canDraw > 0) return page;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for a player draw turn');
}

/** Returns the page whose turn it is and who is in their discard phase. */
export async function waitForDiscardTurn(pages: Page[], timeout = 12_000): Promise<Page> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const page of pages) {
      const ownTurn = await page.locator('.own-turn-pill').count().catch(() => 0);
      if (!ownTurn) continue;
      const canDiscard = await page
        .getByRole('button', { name: /^(Discard tile|Done)$/ })
        .count()
        .catch(() => 0);
      if (canDiscard > 0) return page;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for a player discard turn');
}

export async function expectWaitingFor(page: Page, name: string): Promise<void> {
  await expect(page.locator('.action-hint.action-wait')).toContainText(`Waiting for ${name}`);
}

export async function ownName(page: Page): Promise<string> {
  return (await page.locator('.own-name').textContent())?.trim() ?? '';
}
