import { expect, test } from '@playwright/test';
import { closeSessions, launchMobile } from './helpers';

test.describe('brand, settings, rules and PWA', () => {
  test('homepage is premium, mobile-fit and shows real online stats', async ({ browser }) => {
    const session = await launchMobile(browser, 'iphone13');
    const { page } = session;
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /ILLYRIAN\s+OKEY/i })).toBeVisible();
    await expect(page.getByText('One Table. Your Friends. One Winner.')).toBeVisible();
    await expect(page.getByText('2–4 players · 106 tiles')).toBeVisible();
    await expect(page.getByRole('link', { name: /Create Lobby/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Join Lobby/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /How to play/i })).toBeVisible();
    // Online status comes from the server (at least this client is connected).
    await expect(page.getByText(/Online: \d+ · Tables: \d+/)).toBeVisible({ timeout: 10_000 });

    // No horizontal overflow; both primary actions sit inside the visual viewport.
    const metrics = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      sh: document.documentElement.scrollHeight,
      ch: document.documentElement.clientHeight,
    }));
    expect(metrics.sw).toBeLessThanOrEqual(metrics.cw);
    for (const name of [/Create Lobby/i, /Join Lobby/i]) {
      const box = await page.getByRole('link', { name }).boundingBox();
      const viewport = page.viewportSize()!;
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 2);
    }
    expect(session.errors).toEqual([]);
    await closeSessions([session]);
  });

  test('settings persist, English/Albanian switch works, and reduced motion is applied', async ({ browser }) => {
    const session = await launchMobile(browser, 'iphone13');
    const { page } = session;
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    // Toggle sound off and haptics off.
    const sound = page.getByRole('switch', { name: 'Sound effects' });
    const haptics = page.getByRole('switch', { name: 'Haptic feedback' });
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await sound.click();
    await haptics.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    await expect(haptics).toHaveAttribute('aria-checked', 'false');

    // Motion → Reduced, sorting → By number.
    await page.getByRole('button', { name: 'Reduced', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Reduced', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'By number', exact: true }).click();
    await page.getByRole('button', { name: 'By number', exact: true }).getByText('By number').waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');

    // Language → Shqip.
    await page.getByRole('button', { name: 'Shqip', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Cilësimet' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'sq');

    // Preferences survive a full reload.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Cilësimet' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Efektet zanore' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('button', { name: 'Të pakësuara', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');

    // Albanian homepage.
    await page.getByRole('button', { name: 'Kthehu' }).click();
    await expect(page.getByRole('link', { name: /Krijo tavolinë/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Bashkohu/i })).toBeVisible();
    await expect(page.getByText('Një tavolinë. Miqtë e tu. Një fitues.')).toBeVisible();
    expect(session.errors).toEqual([]);
    await closeSessions([session]);
  });

  test('rules page documents the authentic Classic Okey ruleset with visual examples', async ({ browser }) => {
    const session = await launchMobile(browser, 'iphone13');
    const { page } = session;
    await page.goto('/');
    await page.getByRole('link', { name: /How to play/i }).click();
    await expect(page).toHaveURL(/\/rules$/);
    await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tables for 2, 3 or 4 players' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tiles, indicator and Okey' })).toBeVisible();
    await expect(page.getByText(/106 tiles: 4 colors/)).toBeVisible();
    await expect(page.getByText(/12-13-1 is valid/)).toBeVisible();
    await expect(page.getByText(/13-1-2 is invalid/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scoring — Classic 20 preset' })).toBeVisible();
    await expect(page.getByText(/Seven pairs win/).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Disconnects, leaving and timeouts/ })).toBeVisible();
    expect(await page.locator('.okey-tile').count()).toBeGreaterThan(15);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(session.errors).toEqual([]);
    await closeSessions([session]);
  });

  test('PWA manifest, icons, service worker and offline fallback are served', async ({ browser, request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.name).toBe('ILLYRIAN OKEY');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      const res = await request.get(icon.src);
      expect(res.ok(), icon.src).toBe(true);
      expect(res.headers()['content-type']).toContain('image/png');
    }
    const offlineRes = await request.get('/offline');
    expect(offlineRes.ok()).toBe(true);

    const session = await launchMobile(browser, 'iphone13');
    const { page } = session;
    await page.goto('/');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    const swState = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return 'unsupported';
      const reg = await navigator.serviceWorker.ready;
      return reg.active?.scriptURL ?? 'none';
    });
    expect(swState).toContain('/sw.js');
    expect(session.errors).toEqual([]);
    await closeSessions([session]);
  });
});
