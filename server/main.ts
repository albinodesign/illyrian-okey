import fs from 'node:fs';
import next from 'next';
import { loadConfig } from './config';
import { createCore } from './core';
import { createDefaultStore, MemoryStore, type RoomStore } from './persistence';
import type { DeckSource } from './roomManager';
import type { Tile } from '../src/engine/types';

async function main(): Promise<void> {
  const dev = process.env.NODE_ENV !== 'production';
  const config = loadConfig();
  const hostname = config.host;
  const port = config.port;

  const nextApp = next({ dev, hostname, port, dir: process.cwd() });
  const handle = nextApp.getRequestHandler();
  await nextApp.prepare();

  let store: RoomStore;
  try {
    store = createDefaultStore(config.dataDir);
  } catch (error) {
    console.error('[store] Could not open SQLite store. Falling back to in-memory storage.', error);
    store = new MemoryStore();
  }

  /**
   * Deterministic deck hook used ONLY by the automated Playwright suite.
   * It is inert unless the operator explicitly launches the server with
   * ILLYRIAN_TEST_DECK_FILE pointing at a JSON file of rigged decks.
   */
  let deckSource: DeckSource | undefined;
  if (process.env.ILLYRIAN_TEST_DECK_FILE) {
    try {
      const raw = fs.readFileSync(process.env.ILLYRIAN_TEST_DECK_FILE, 'utf8');
      const decks = JSON.parse(raw) as Record<string, Tile[]>;
      deckSource = ({ roundNumber }) => decks[String(roundNumber)] ?? null;
      console.warn('[test] Deterministic E2E deck source is enabled.');
    } catch (error) {
      console.error('[test] Failed to load ILLYRIAN_TEST_DECK_FILE:', error);
      process.exit(1);
    }
  }

  const core = createCore({
    ...config,
    store,
    deckSource,
    nextHandler: (req, res) => handle(req, res),
  });

  const address = await core.start(port, hostname);
  console.log(`ILLYRIAN OKEY (${config.nodeEnv}) listening on http://${hostname}:${address.port}`);

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`\n[server] ${signal} received — closing table server…`);
    try {
      await core.close();
      await nextApp.close().catch(() => undefined);
    } catch (error) {
      console.error('[server] Error during shutdown:', error);
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[server] Fatal startup error:', error);
  process.exit(1);
});
