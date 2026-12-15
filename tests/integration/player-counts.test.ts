import { afterEach, describe, expect, it } from 'vitest';
import type { Tile } from '../../src/engine/types';
import { DEFAULT_MATCH_SETTINGS, type MatchSettings } from '../../src/shared/settings';
import { buildRiggedDeck } from '../unit/helpers';
import { closeAll, startTestCore, TestClient, type TestCore } from './helpers';

let core: TestCore | null = null;
const clients: TestClient[] = [];

const STANDARD_WIN = 'R4 R5 R6 B10 B11 B12 B13 K2 Y2 B2 R7 Y7 B7 K7';
const IDLE_15 = 'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9';

async function makeClients(count: number): Promise<TestClient[]> {
  if (!core) throw new Error('No test core');
  const created: TestClient[] = [];
  for (let i = 0; i < count; i++) {
    const client = await TestClient.create(core.baseUrl);
    clients.push(client);
    created.push(client);
  }
  return created;
}

afterEach(async () => {
  await closeAll(clients.splice(0));
  if (core) {
    await core.close();
    core = null;
  }
});

describe('2-player tables', () => {
  it('play a complete two-player match: capacity, deal, privacy, win, scoring, results and rematch', async () => {
    const settings: MatchSettings = {
      ...DEFAULT_MATCH_SETTINGS,
      playerCount: 2,
      startingPoints: 10,
      normalWinPenalty: 10,
      sevenPairsPenalty: 10,
      okeyDiscardPenalty: 10,
    };
    const decks: Record<number, readonly Tile[]> = {
      1: buildRiggedDeck(0, { indicator: 'K9', hands: [`${STANDARD_WIN} Y13`, null, null, null] }),
    };
    core = await startTestCore({
      rngInt: () => 0,
      deckSource: ({ roundNumber }) => decks[roundNumber] ?? null,
    });
    const [a, b, c] = (await makeClients(3)) as [TestClient, TestClient, TestClient];

    const { code } = await a.createRoom('Alban', 0, settings);
    await a.waitForState((v) => v.code === code);
    expect(a.latest()!.maxPlayers).toBe(2);
    expect(a.latest()!.settings.playerCount).toBe(2);
    await b.joinRoom(code, 'Elona', 2);
    const lobby = await a.waitForState((v) => v.code === code && v.players.length === 2);
    expect(lobby.players.map((p) => p.name)).toEqual(['Alban', 'Elona']);
    expect(lobby.match.scores).toEqual([10, 10]);
    // A third player is rejected: the table is configured for two.
    expect(await c.request('room:join', { code, name: 'Ardit', avatarId: 3 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });

    await a.setReady(true);
    expect(await a.request('room:start', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' },
    });
    await b.setReady(true);
    await a.waitForState((v) => v.players.length === 2 && v.players.every((p) => p.ready));
    await a.start();

    const views = await Promise.all(
      [a, b].map((cl) => cl.waitForState((v) => v.phase === 'active' && v.round !== null && v.round.hand.length > 0)),
    );
    for (const view of views) {
      expect(view.players).toHaveLength(2);
      expect(view.maxPlayers).toBe(2);
      expect(view.round!.starterSeat).toBe(0);
      expect(view.round!.turnSeat).toBe(0);
      expect(view.round!.handCounts).toEqual([15, 14]);
      expect(view.round!.handCounts).toHaveLength(2);
      expect(view.round!.stockCount).toBe(76);
      expect(view.match.scores).toEqual([10, 10]);
      expect(view.round!.okey).toEqual({ color: 'black', number: 10 });
    }
    expect(views[0]!.round!.hand).toHaveLength(15);
    expect(views[1]!.round!.hand).toHaveLength(14);
    const handA = views[0]!.round!.hand.map((t) => t.id);
    const handB = views[1]!.round!.hand.map((t) => t.id);
    expect(new Set([...handA, ...handB]).size).toBe(29);
    // Private hands never leak across seats.
    for (const id of handA) expect(JSON.stringify(views[1])).not.toContain(id);
    for (const id of handB) expect(JSON.stringify(views[0])).not.toContain(id);

    // Wrong player cannot act; host discards the rigged extra tile to win.
    expect(await b.request('game:draw', { actionId: b.nextActionId() })).toMatchObject({ ok: false });
    const extra = a.latest()!.round!.hand.find(
      (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 13,
    )!;
    expect(await a.discard(extra.id)).toEqual({ won: true });

    for (const cl of [a, b]) {
      const view = await cl.waitForState((v) => v.phase === 'finished');
      expect(view.match.scores).toEqual([10, 0]);
      expect(view.match.roundWins).toEqual([1, 0]);
      expect(view.lastRound).toMatchObject({
        kind: 'win',
        winnerSeat: 0,
        penalty: 10,
        deltas: [0, -10],
        scoresAfter: [10, 0],
        matchOver: true,
        matchEndReason: 'score-zero',
      });
      expect(view.match.matchResult!.ranking).toEqual([
        { seat: 0, name: 'Alban', score: 10, roundWins: 1, rank: 1, forfeited: false },
        { seat: 1, name: 'Elona', score: 0, roundWins: 0, rank: 2, forfeited: false },
      ]);
    }

    await a.playAgain();
    for (const cl of [a, b]) {
      const view = await cl.waitForState((v) => v.phase === 'lobby' && v.round === null);
      expect(view.players).toHaveLength(2);
      expect(view.maxPlayers).toBe(2);
      expect(view.match.scores).toEqual([10, 10]);
      expect(view.match.roundWins).toEqual([0, 0]);
      expect(view.players.every((p) => !p.ready)).toBe(true);
    }
  });

  it('rotates the starter between seats 0 and 1 and runs turns across rounds', async () => {
    const decks: Record<number, readonly Tile[]> = {
      1: buildRiggedDeck(0, { indicator: 'K9', hands: [`${STANDARD_WIN} Y13`, null, null, null] }),
      2: buildRiggedDeck(1, { indicator: 'K9', hands: [null, IDLE_15, null, null] }),
    };
    core = await startTestCore({ rngInt: () => 0, deckSource: ({ roundNumber }) => decks[roundNumber] ?? null });
    const [a, b] = await makeClients(2);
    const { code } = await a.createRoom('Alban', 0, { ...DEFAULT_MATCH_SETTINGS, playerCount: 2 });
    await a.waitForState((v) => v.code === code);
    await b.joinRoom(code, 'Elona', 2);
    for (const cl of [a!, b!]) {
      await cl.waitForState((v) => v.players.length === 2);
      await cl.setReady(true);
    }
    await a!.waitForState((v) => v.players.length === 2 && v.players.every((p) => p.ready));
    await a!.start();
    await Promise.all([a!, b!].map((cl) => cl.waitForState((v) => v.phase === 'active' && v.round !== null)));

    const extra = a!.latest()!.round!.hand.find(
      (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 13,
    )!;
    expect((await a!.discard(extra.id)).won).toBe(true);
    const outcome = await b!.waitForState((v) => v.lastRound !== null && v.round!.phase === 'round-over');
    expect(outcome.match.scores).toEqual([20, 18]);
    expect(outcome.lastRound!.deltas).toEqual([0, -2]);
    expect(outcome.phase).toBe('active');

    await a!.nextRound();
    for (const cl of [a!, b!]) {
      const view = await cl.waitForState((v) => v.round!.roundNumber === 2 && v.round!.phase === 'awaiting-first-discard');
      expect(view.round!.starterSeat).toBe(1);
      expect(view.round!.turnSeat).toBe(1);
      expect(view.round!.handCounts).toEqual([14, 15]);
      expect(view.round!.stockCount).toBe(76);
      expect(view.match.scores).toEqual([20, 18]);
    }
    // Starter seat 1 discards; turn passes to seat 0.
    const first = b!.latest()!.round!.hand[0]!;
    expect((await b!.discard(first.id)).won).toBe(false);
    await a!.waitForState((v) => v.round!.turnSeat === 0 && v.round!.phase === 'awaiting-draw');
    await a!.draw();
    const drawnId = a!.latest()!.round!.drawnTileId!;
    expect((await a!.discard(drawnId)).won).toBe(false);
    await b!.waitForState((v) => v.round!.turnSeat === 1 && v.round!.phase === 'awaiting-draw');
  });
});

describe('3-player tables', () => {
  it('deals 15/14/14, rejects a fourth player, wins, rotates to seat 1 and cycles 1 → 2 → 0 → 1', async () => {
    const decks: Record<number, readonly Tile[]> = {
      1: buildRiggedDeck(0, { indicator: 'K9', hands: [`${STANDARD_WIN} Y13`, null, null, null] }),
      2: buildRiggedDeck(1, { indicator: 'K9', hands: [null, IDLE_15, null, null] }),
    };
    core = await startTestCore({ rngInt: () => 0, deckSource: ({ roundNumber }) => decks[roundNumber] ?? null });
    const [a, b, c, d] = (await makeClients(4)) as [TestClient, TestClient, TestClient, TestClient];
    const { code } = await a.createRoom('Alban', 0, { ...DEFAULT_MATCH_SETTINGS, playerCount: 3 });
    await a.waitForState((v) => v.code === code);
    expect(a.latest()!.maxPlayers).toBe(3);
    await b.joinRoom(code, 'Elona', 2);
    await c.joinRoom(code, 'Ardit', 3);
    const lobby = await a.waitForState((v) => v.players.length === 3);
    expect(lobby.players.map((p) => p.seat)).toEqual([0, 1, 2]);
    expect(lobby.match.scores).toEqual([20, 20, 20]);
    expect(await d.request('room:join', { code, name: 'Vjosa', avatarId: 4 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });

    for (const cl of [a, b, c]) {
      await cl.waitForState((v) => v.players.length === 3);
      await cl.setReady(true);
    }
    await a.waitForState((v) => v.players.length === 3 && v.players.every((p) => p.ready));
    await a.start();
    const views = await Promise.all(
      [a, b, c].map((cl) => cl.waitForState((v) => v.phase === 'active' && v.round !== null && v.round.hand.length > 0)),
    );
    for (const view of views) {
      expect(view.players).toHaveLength(3);
      expect(view.maxPlayers).toBe(3);
      expect(view.round!.handCounts).toEqual([15, 14, 14]);
      expect(view.round!.stockCount).toBe(62);
      expect(view.round!.starterSeat).toBe(0);
      expect(view.round!.turnSeat).toBe(0);
      expect(view.match.scores).toEqual([20, 20, 20]);
    }
    const extra = a.latest()!.round!.hand.find(
      (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 13,
    )!;
    expect(await a.discard(extra.id)).toEqual({ won: true });
    for (const cl of [a, b, c]) {
      const view = await cl.waitForState((v) => v.lastRound !== null && v.round!.phase === 'round-over');
      expect(view.phase).toBe('active');
      expect(view.match.scores).toEqual([20, 18, 18]);
      expect(view.match.roundWins).toEqual([1, 0, 0]);
      expect(view.lastRound!.deltas).toEqual([0, -2, -2]);
      expect(view.lastRound!.scoresAfter).toHaveLength(3);
    }

    await a.nextRound();
    for (const cl of [a, b, c]) {
      const view = await cl.waitForState((v) => v.round!.roundNumber === 2 && v.round!.phase === 'awaiting-first-discard');
      expect(view.round!.starterSeat).toBe(1);
      expect(view.round!.turnSeat).toBe(1);
      expect(view.round!.handCounts).toEqual([14, 15, 14]);
      expect(view.round!.stockCount).toBe(62);
      expect(view.match.scores).toEqual([20, 18, 18]);
    }
    // Turn order for three players from starter seat 1: 1 → 2 → 0 → 1.
    const first = b.latest()!.round!.hand[0]!;
    expect((await b.discard(first.id)).won).toBe(false);
    await c.waitForState((v) => v.round!.turnSeat === 2 && v.round!.phase === 'awaiting-draw');
    // Seat 2 draws and discards the drawn tile.
    await c.draw();
    const drawn2 = c.latest()!.round!.drawnTileId!;
    expect((await c.discard(drawn2)).won).toBe(false);
    // Seat 0 takes seat 2's discard (previous seat of 0 is 2 in a three-player game).
    await a.waitForState((v) => v.round!.turnSeat === 0 && v.round!.phase === 'awaiting-draw');
    await a.takeDiscard();
    const afterTake = await a.waitForState((v) => v.round!.phase === 'awaiting-discard');
    expect(afterTake.round!.drawnTileId).toBe(drawn2);
    const lockedResponses = await a.request('game:discard', { tileId: drawn2, actionId: a.nextActionId() });
    expect(lockedResponses).toMatchObject({ ok: false, error: { code: 'TAKEN_DISCARD_LOCKED' } });
    const other = a.latest()!.round!.hand.find((t) => t.id !== drawn2)!;
    expect((await a.discard(other.id)).won).toBe(false);
    await b.waitForState((v) => v.round!.turnSeat === 1 && v.round!.phase === 'awaiting-draw');
  });
});

describe('lobby player-count changes', () => {
  it('adapts capacity, resets ready states, blocks shrinking below occupied seats and reopens empty seats', async () => {
    core = await startTestCore({ rngInt: () => 0 });
    const [a, b, c, d] = (await makeClients(4)) as [TestClient, TestClient, TestClient, TestClient];
    const { code } = await a.createRoom('Alban', 0);
    await a.waitForState((v) => v.code === code);
    await b.joinRoom(code, 'Elona', 2);
    await c.joinRoom(code, 'Ardit', 3);
    for (const cl of [a, b, c]) {
      await cl.waitForState((v) => v.players.length === 3);
      await cl.setReady(true);
    }
    await a.waitForState((v) => v.players.every((p) => p.ready));
    const current = a.latest()!.settings;

    // Seats 0, 1 and 2 are occupied: reducing to two must be rejected.
    expect(await a.request('room:updateSettings', { settings: { ...current, playerCount: 2 } })).toMatchObject({
      ok: false,
      error: { code: 'SEATS_OCCUPIED' },
    });

    // Remove seat 2, then reduce to two players.
    expect(await a.request('room:removePlayer', { seat: 2 })).toEqual({ ok: true, data: { seat: 2 } });
    await a.waitForState((v) => v.players.length === 2);
    const reduced = await a.request<{ settings: MatchSettings }>('room:updateSettings', {
      settings: { ...current, playerCount: 2 },
    });
    expect(reduced.ok).toBe(true);
    const twoView = await b.waitForState((v) => v.maxPlayers === 2 && v.settings.playerCount === 2);
    expect(twoView.players).toHaveLength(2);
    expect(twoView.players.every((p) => !p.ready)).toBe(true);
    expect(twoView.match.scores).toEqual([20, 20]);
    // Now a third player is rejected.
    expect(await d.request('room:join', { code, name: 'Vjosa', avatarId: 4 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });

    // Expand to four again: two empty seats reopen and Vjosa can join.
    const expanded = await a.request<{ settings: MatchSettings }>('room:updateSettings', {
      settings: { ...current, playerCount: 4 },
    });
    expect(expanded.ok).toBe(true);
    await a.waitForState((v) => v.maxPlayers === 4);
    await d.joinRoom(code, 'Vjosa', 4);
    const fourView = await a.waitForState((v) => v.players.length === 3);
    expect(fourView.players.map((p) => p.seat)).toEqual([0, 1, 2]);
    expect(fourView.match.scores).toHaveLength(4);
    // Seat 0/1 still ready? Readiness was reset by the settings change, then only joiners changed.
    expect(fourView.players.find((p) => p.seat === 0)!.ready).toBe(false);
  });
});
