import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Seat } from '../../src/engine/types';
import { SqliteStore } from '../../server/persistence';
import { seededRandomInt } from '../unit/helpers';
import { closeAll, sleep, startTestCore, TestClient, TEST_SECRET, type TestCore } from './helpers';

let core: TestCore | null = null;
const clients: TestClient[] = [];
const tempDirs: string[] = [];

async function createFour(baseUrl: string): Promise<[TestClient, TestClient, TestClient, TestClient]> {
  const list: TestClient[] = [];
  for (let i = 0; i < 4; i++) {
    const client = await TestClient.create(baseUrl);
    clients.push(client);
    list.push(client);
  }
  return list as [TestClient, TestClient, TestClient, TestClient];
}

async function fillAndStart(
  list: [TestClient, TestClient, TestClient, TestClient],
  options: { ready?: boolean; code?: string } = {},
): Promise<{ code: string; starterSeat: Seat; bySeat: Map<Seat, TestClient> }> {
  const [a, b, c, d] = list;
  const code = options.code ?? (await a.createRoom('Alban', 0)).code;
  if (!options.code) await a.waitForState((v) => v.code === code);
  const names = ['Elona', 'Ardit', 'Vjosa'];
  for (const [i, cl] of [b, c, d].entries()) {
    await cl.joinRoom(code, names[i]!, i + 2);
  }
  for (const cl of list) {
    await cl.waitForState((v) => v.code === code && v.players.length === 4);
    if (options.ready !== false) await cl.setReady(true);
  }
  if (options.ready === false) {
    return { code, starterSeat: 0 as Seat, bySeat: new Map() };
  }
  await a.waitForState((v) => v.players.length === 4 && v.players.every((p) => p.ready));
  await a.start();
  const views = await Promise.all(list.map((cl) => cl.waitForState((v) => v.phase === 'active' && v.round !== null)));
  const starterSeat = views[0]!.round!.starterSeat as Seat;
  await Promise.all(
    list.map((cl) =>
      cl.waitForState((v) => v.round!.hand.length === (v.youSeat === starterSeat ? 15 : 14) && v.round!.hand.length > 0),
    ),
  );
  const bySeat = new Map<Seat, TestClient>();
  for (const cl of list) bySeat.set(cl.latest()!.youSeat, cl);
  return { code, starterSeat, bySeat };
}

afterEach(async () => {
  await closeAll(clients.splice(0));
  if (core) {
    await core.close();
    core = null;
  }
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
});

describe('reconnection and seat reservation', () => {
  it('a refreshed client reconnects with the same session, seat, and hand; no tile is auto-played', async () => {
    core = await startTestCore({
      rngInt: seededRandomInt(31337),
      turnGraceMs: 1200,
      hostTransferMs: 400,
      lobbySeatGraceMs: 500,
    });
    const list = await createFour(core.baseUrl);
    const { starterSeat, bySeat } = await fillAndStart(list);
    const starter = bySeat.get(starterSeat)!;
    const others = list.filter((cl) => cl !== starter);
    const handBefore = starter.latest()!.round!.hand.map((t) => t.id).sort();
    const turnBefore = starter.latest()!.round!.turnSeat;
    const versionBefore = others[0]!.latest()!.version;

    // Simulate closing the tab / losing the network.
    starter.disconnect();

    for (const other of others) {
      const view = await other.waitForState(
        (v) =>
          v.players.find((p) => p.seat === starterSeat)!.connected === false && v.version > versionBefore,
      );
      expect(view.round!.discards).toHaveLength(0); // nothing was auto-discarded
      expect(view.round!.turnSeat).toBe(turnBefore);
      expect(view.round!.turnDeadline).not.toBeNull();
      expect(
        view.chat.some((m) => m.kind === 'system' && m.event.type === 'disconnected' && m.event.seat === starterSeat),
      ).toBe(true);
    }
    await sleep(80);
    expect(others[0]!.latest()!.round!.discards).toHaveLength(0);

    // Reconnect with the same HttpOnly guest cookie.
    const reconnected = await TestClient.withCookie(core.baseUrl, starter.cookie);
    clients.push(reconnected);
    const restored = await reconnected.waitForState(
      (v) => v.phase === 'active' && v.players.find((p) => p.seat === starterSeat)!.connected,
    );
    expect(restored.youSeat).toBe(starterSeat);
    expect(restored.round!.hand.map((t) => t.id).sort()).toEqual(handBefore);
    expect(restored.round!.phase).toBe('awaiting-first-discard');
    expect(restored.round!.turnSeat).toBe(starterSeat);
    expect(restored.round!.turnDeadline).toBeNull();
    expect(restored.round!.discards).toHaveLength(0);

    for (const other of others) {
      const view = await other.waitForState(
        (v) =>
          v.players.find((p) => p.seat === starterSeat)!.connected &&
          v.round!.turnDeadline === null,
      );
      expect(view.round!.discards).toHaveLength(0);
      expect(
        view.chat.some((m) => m.kind === 'system' && m.event.type === 'reconnected' && m.event.seat === starterSeat),
      ).toBe(true);
    }

    // The game resumes normally: the returning starter makes the first discard.
    const firstTile = restored.round!.hand[0]!;
    expect((await reconnected.discard(firstTile.id)).won).toBe(false);
    await others[0]!.waitForState((v) => v.round!.phase === 'awaiting-draw' && v.round!.discards.length === 1);
  });

  it('transfers host after grace, removes disconnected lobby seats after the lobby grace, and allows rejoin', async () => {
    core = await startTestCore({
      rngInt: seededRandomInt(555),
      hostTransferMs: 70,
      lobbySeatGraceMs: 220,
      turnGraceMs: 2000,
    });
    const [a, b, c, d] = await createFour(core.baseUrl);
    await fillAndStart([a, b, c, d], { ready: false });
    // Nobody is ready yet; this is a pure lobby scenario.
    expect(b.latest()!.phase).toBe('lobby');

    // Host disconnects → after the grace window, host passes to the next connected seat (B).
    a.disconnect();
    const bAsHost = await b.waitForState((v) => v.hostSeat === 1, 2500);
    expect(bAsHost.players.find((p) => p.seat === 0)!.connected).toBe(false);
    expect(bAsHost.players[1]!.isHost).toBe(true);
    expect(
      bAsHost.chat.some((m) => m.kind === 'system' && m.event.type === 'host-changed' && m.event.seat === 1),
    ).toBe(true);

    // Host reconnects but does not regain host automatically.
    const a2 = await TestClient.withCookie(core.baseUrl, a.cookie);
    clients.push(a2);
    const aView = await a2.waitForState((v) => v.hostSeat === 1 && v.players[0]!.connected);
    expect(aView.players[0]!.isHost).toBe(false);
    expect(aView.players[1]!.isHost).toBe(true);

    // D disconnects from the lobby: seat is held briefly, then removed.
    d.disconnect();
    await b.waitForState((v) => v.players.find((p) => p.seat === 3)?.connected === false);
    const withoutD = await b.waitForState((v) => v.players.length === 3, 2500);
    expect(withoutD.players.map((p) => p.seat)).toEqual([0, 1, 2]);
    // With only 3 players, the host cannot start.
    expect(await b.request('room:start', { actionId: b.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_ENOUGH_PLAYERS' },
    });

    // D returns with the same cookie: the membership is gone, so the room is not auto-restored.
    const d2 = await TestClient.withCookie(core.baseUrl, d.cookie);
    clients.push(d2);
    const syncAfterRemoval = await d2.request<{ room: unknown }>('room:sync', {});
    expect(syncAfterRemoval.ok && syncAfterRemoval.data.room).toBeNull();

    // D joins again and receives the freed seat 3.
    await d2.joinRoom(withoutD.code, 'Vjosa', 4);
    const rejoined = await b.waitForState((v) => v.players.length === 4);
    expect(rejoined.players.find((p) => p.name === 'Vjosa')!.seat).toBe(3);

    // Leaving explicitly frees the seat immediately and notifies the leaver.
    await c.leave();
    const afterLeave = await b.waitForState((v) => v.players.length === 3 && !v.players.some((p) => p.seat === 2));
    expect(afterLeave.players.map((p) => p.seat)).toEqual([0, 1, 3]);
    expect(c.kicked.some((k) => k.reason === 'left' && k.code === withoutD.code)).toBe(true);
  });

  it('does not hold the game hostage: a disconnected player on turn forfeits after the turn grace; no automatic moves', async () => {
    core = await startTestCore({
      rngInt: () => 0, // starter/host = seat 0
      hostTransferMs: 60,
      turnGraceMs: 170,
      lobbySeatGraceMs: 1000,
    });
    const list = await createFour(core.baseUrl);
    const { starterSeat, bySeat } = await fillAndStart(list);
    expect(starterSeat).toBe(0);
    const starter = bySeat.get(0)!;

    starter.disconnect();
    const observer = bySeat.get(1)!;
    const duringGrace = await observer.waitForState(
      (v) => v.players[0]!.connected === false && v.round!.turnDeadline !== null,
    );
    expect(duringGrace.phase).toBe('active');
    expect(duringGrace.round!.phase).toBe('awaiting-first-discard');
    expect(duringGrace.round!.discards).toHaveLength(0);
    expect(duringGrace.round!.handCounts).toEqual([15, 14, 14, 14]);

    // Still within the grace window: no tiles moved.
    await sleep(60);
    expect(observer.latest()!.round!.discards).toHaveLength(0);
    expect(observer.latest()!.phase).toBe('active');

    // After the grace window the match ends as abandoned; the forfeiter is ranked last.
    const finished = await observer.waitForState((v) => v.phase === 'finished', 2500);
    expect(finished.match.matchResult).not.toBeNull();
    expect(finished.match.matchResult!.reason).toBe('abandoned');
    expect(finished.match.matchResult!.winnerSeat).toBe(1);
    expect(finished.match.matchResult!.ranking.map((r) => r.seat)).toEqual([1, 2, 3, 0]);
    expect(finished.match.matchResult!.ranking[3]).toMatchObject({ seat: 0, rank: 4, forfeited: true });
    expect(finished.round!.discards).toHaveLength(0); // no invented moves
    expect(finished.hostSeat).toBe(1); // host passed to the next connected player
    expect(finished.chat.some((m) => m.kind === 'system' && m.event.type === 'match-abandoned')).toBe(true);
    // Scores at abandonment are kept untouched.
    expect(finished.match.scores).toEqual([20, 20, 20, 20]);

    // The forfeiter may reconnect and see the final result with their hand intact.
    const starter2 = await TestClient.withCookie(core.baseUrl, starter.cookie);
    clients.push(starter2);
    const afterReturn = await starter2.waitForState((v) => v.phase === 'finished' && v.players[0]!.connected);
    expect(afterReturn.youSeat).toBe(0);
    expect(afterReturn.round!.hand).toHaveLength(15);
    expect(afterReturn.match.matchResult!.reason).toBe('abandoned');

    // The new host can move the table back to the lobby for a rematch.
    await observer.playAgain();
    for (const cl of [starter2, ...list.slice(1)]) {
      const view = await cl.waitForState((v) => v.phase === 'lobby' && v.round === null);
      expect(view.match.scores).toEqual([20, 20, 20, 20]);
      expect(view.hostSeat).toBe(1);
      expect(view.players.every((p) => !p.ready)).toBe(true);
    }
  });

  it('leaving an active match explicitly ends it as abandoned (forfeit), without leaking or hanging', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(8080), turnGraceMs: 3000, hostTransferMs: 100 });
    const list = await createFour(core.baseUrl);
    const { starterSeat, bySeat } = await fillAndStart(list);
    const leaver = bySeat.get(starterSeat)!;
    const others = list.filter((cl) => cl !== leaver);
    await leaver.leave();
    expect(leaver.kicked.some((k) => k.reason === 'left')).toBe(true);
    for (const other of others) {
      const view = await other.waitForState((v) => v.phase === 'finished');
      const result = view.match.matchResult!;
      expect(result.reason).toBe('abandoned');
      expect(result.ranking[3]).toMatchObject({ seat: starterSeat, forfeited: true });
      expect(view.players).toHaveLength(3);
      expect(view.players.some((p) => p.seat === starterSeat)).toBe(false);
    }
    // The leaver is no longer a member and can create a new lobby.
    const sync = await leaver.request<{ room: { code: string } | null }>('room:sync', {});
    expect(sync.ok && sync.data.room).toBeNull();
    const created = await leaver.createRoom('Alban', 0);
    expect(created.code).toMatch(/^ILLY-/);
  });
});

describe('restart persistence', () => {
  it('restores an active match from SQLite after a server restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'illyrian-okey-test-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'test.sqlite');

    core = await startTestCore({
      store: new SqliteStore(dbPath),
      sessionSecret: TEST_SECRET,
      rngInt: seededRandomInt(2468),
      turnGraceMs: 5000,
      hostTransferMs: 5000,
      lobbySeatGraceMs: 5000,
    });
    const list = await createFour(core.baseUrl);
    const cookies = list.map((cl) => cl.cookie);
    const { code, starterSeat, bySeat } = await fillAndStart(list);
    const starter = bySeat.get(starterSeat)!;
    const secondSeat = ((starterSeat + 1) % 4) as Seat;
    const second = bySeat.get(secondSeat)!;
    const secondHandBefore = second.latest()!.round!.hand.map((t) => t.id).sort();
    const firstTile = starter.latest()!.round!.hand[0]!;
    await starter.discard(firstTile.id);
    await second.waitForState((v) => v.round!.phase === 'awaiting-draw' && v.round!.discards.length === 1);
    const versionBefore = second.latest()!.version;

    // Shut the server down completely.
    await closeAll(clients.splice(0));
    await core.close();
    core = null;

    // Boot a brand new process/store against the same SQLite file.
    core = await startTestCore({
      store: new SqliteStore(dbPath),
      sessionSecret: TEST_SECRET,
      rngInt: seededRandomInt(2468),
      turnGraceMs: 5000,
      hostTransferMs: 5000,
      lobbySeatGraceMs: 5000,
    });
    const reconnected: TestClient[] = [];
    for (const cookie of cookies) {
      const cl = await TestClient.withCookie(core.baseUrl, cookie);
      clients.push(cl);
      reconnected.push(cl);
    }
    const secondClient = reconnected[secondSeat]!;
    const restored = await secondClient.waitForState(
      (v) => v.code === code && v.phase === 'active' && v.round !== null && v.players.every((p) => p.connected),
    );
    expect(restored.youSeat).toBe(secondSeat);
    expect(restored.round!.roundNumber).toBe(1);
    expect(restored.round!.starterSeat).toBe(starterSeat);
    expect(restored.round!.turnSeat).toBe(secondSeat);
    expect(restored.round!.phase).toBe('awaiting-draw');
    expect(restored.round!.discards[0]).toMatchObject({ bySeat: starterSeat, tile: { id: firstTile.id } });
    expect(restored.round!.hand.map((t) => t.id).sort()).toEqual(secondHandBefore);
    expect(restored.version).toBeGreaterThanOrEqual(versionBefore);
    expect(restored.round!.handCounts).toEqual([14, 14, 14, 14].map((_, s) => (s === starterSeat ? 14 : 14)));
    expect(restored.match.scores).toEqual([20, 20, 20, 20]);

    // Play continues after the restart.
    await secondClient.draw();
    const afterDraw = await secondClient.waitForState(
      (v) => v.round!.phase === 'awaiting-discard' && v.round!.hand.length === 15,
    );
    const drawnId = afterDraw.round!.drawnTileId!;
    expect((await secondClient.discard(drawnId)).won).toBe(false);
    const thirdSeat = ((secondSeat + 1) % 4) as Seat;
    await reconnected[thirdSeat]!.waitForState((v) => v.round!.turnSeat === thirdSeat && v.round!.phase === 'awaiting-draw');
  });
});
