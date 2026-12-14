import { afterEach, describe, expect, it } from 'vitest';
import { okeyFaceFromIndicator } from '../../src/engine/tiles';
import type { NumberTile, Seat } from '../../src/engine/types';
import { seededRandomInt } from '../unit/helpers';
import {
  closeAll,
  collectKeys,
  sleep,
  startTestCore,
  TestClient,
  type TestCore,
} from './helpers';

let core: TestCore | null = null;
const clients: TestClient[] = [];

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

const NAMES = ['Alban', 'Elona', 'Ardit', 'Vjosa'] as const;
const AVATARS = [1, 2, 3, 4] as const;

async function openLobby(): Promise<{ list: TestClient[]; code: string }> {
  const [a, b, c, d] = await makeClients(4);
  const { code } = await a.createRoom(NAMES[0], AVATARS[0]);
  await a.waitForState((v) => v.code === code);
  await b.joinRoom(`https://illyrian-okey.example/room/${code}`, NAMES[1], AVATARS[1]);
  await c.joinRoom(code.toUpperCase(), NAMES[2], AVATARS[2]);
  await d.joinRoom(`  ${code.toLowerCase()}  `, NAMES[3], AVATARS[3]);
  for (const client of [a!, b!, c!, d!]) {
    await client.waitForState((v) => v.code === code && v.players.length === 4);
  }
  return { list: [a!, b!, c!, d!], code };
}

async function startGame(): Promise<{
  list: TestClient[];
  bySeat: Map<Seat, TestClient>;
  code: string;
  starterSeat: Seat;
}> {
  const { list, code } = await openLobby();
  for (const client of list) await client.setReady(true);
  await list[0]!.waitForState((v) => v.players.every((p) => p.ready));
  await list[0]!.start();
  const views = await Promise.all(
    list.map((client) =>
      client.waitForState((v) => v.phase === 'active' && v.round !== null && v.round.hand.length > 0),
    ),
  );
  const starterSeat = views[0]!.round!.starterSeat as Seat;
  await Promise.all(
    list.map((client) => client.waitForState((v) => v.round!.hand.length === (v.youSeat === starterSeat ? 15 : 14))),
  );
  const bySeat = new Map<Seat, TestClient>();
  for (const client of list) bySeat.set(client.latest()!.youSeat, client);
  return { list, bySeat, code, starterSeat };
}

afterEach(async () => {
  await closeAll(clients.splice(0));
  if (core) {
    await core.close();
    core = null;
  }
});

describe('lobby system', () => {
  it('creates a private room, joins by invitation URL/code, validates membership and starts with four ready players', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(4242) });
    const [a, b, c, d] = (await makeClients(4)) as [TestClient, TestClient, TestClient, TestClient];

    // Create lobby.
    const { code } = await a.createRoom('Alban', 1);
    expect(code).toMatch(/^ILLY-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    await a.waitForState((v) => v.code === code && v.phase === 'lobby');
    expect(a.latest()!.youSeat).toBe(0);
    expect(a.latest()!.players).toHaveLength(1);
    expect(a.latest()!.players[0]).toMatchObject({
      name: 'Alban',
      seat: 0,
      isHost: true,
      ready: false,
      connected: true,
      avatarId: 1,
    });

    // Join via full URL, raw code, lower-case code.
    await b.joinRoom(`https://illyrian-okey.example/room/${code}`, 'Elona', 2);
    await c.joinRoom(code.toUpperCase(), 'Ardit', 3);
    await d.joinRoom(`  ${code.toLowerCase()}  `, 'Vjosa', 4);

    for (const client of [a, b, c, d]) {
      const view = await client.waitForState((v) => v.players.length === 4 && v.code === code);
      expect(view.players.map((p) => p.name)).toEqual(['Alban', 'Elona', 'Ardit', 'Vjosa']);
      expect(view.players.map((p) => p.seat)).toEqual([0, 1, 2, 3]);
      expect(view.phase).toBe('lobby');
      expect(view.round).toBeNull();
      expect(view.maxPlayers).toBe(4);
      expect(view.players.filter((p) => p.isHost).map((p) => p.seat)).toEqual([0]);
    }
    expect(b.latest()!.youSeat).toBe(1);
    expect(c.latest()!.youSeat).toBe(2);
    expect(d.latest()!.youSeat).toBe(3);

    // Authorization.
    expect(await b.request('room:start', { actionId: b.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });
    expect(
      await b.request('room:updateSettings', {
        settings: { ...a.latest()!.settings, startingPoints: 30 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await c.request('room:removePlayer', { seat: 1 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });

    // Duplicate name rejected case-insensitively; full room rejected; unknown code rejected.
    const extra1 = await TestClient.create(core.baseUrl);
    const extra2 = await TestClient.create(core.baseUrl);
    clients.push(extra1, extra2);
    expect(await extra1.request('room:join', { code, name: '  elona ', avatarId: 1 })).toMatchObject({
      ok: false,
      error: { code: 'NAME_TAKEN' },
    });
    expect(await extra1.request('room:join', { code, name: 'Miri', avatarId: 1 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });
    expect(await extra2.request('room:join', { code: 'ILLY-XXXX', name: 'Miri', avatarId: 1 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });
    expect(await extra2.request('room:join', { code: 'not-a-code', name: 'Miri', avatarId: 1 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });

    // Invalid names / avatars / settings.
    const validName = await a.request('room:updateProfile', { name: 'A', avatarId: 0 });
    expect(validName).toMatchObject({ ok: false, error: { code: 'INVALID_NAME' } });
    const badAvatar = await a.request('room:updateProfile', { name: 'Alban', avatarId: 999 });
    expect(badAvatar).toMatchObject({ ok: false, error: { code: 'INVALID_AVATAR' } });
    const badSettings = await a.request('room:updateSettings', {
      settings: { ...a.latest()!.settings, startingPoints: 999 },
    });
    expect(badSettings).toMatchObject({ ok: false, error: { code: 'INVALID_SETTINGS' } });

    // Rename + host updates settings.
    await a.must('room:updateProfile', { name: 'Alban Kastrioti', avatarId: 5 });
    const settingsData = await a.must<{ settings: { startingPoints: number; roundLimit: number } }>(
      'room:updateSettings',
      {
        settings: {
          startingPoints: 30,
          normalWinPenalty: 3,
          sevenPairsPenalty: 5,
          okeyDiscardPenalty: 6,
          endCondition: 'rounds',
          roundLimit: 4,
        },
      },
    );
    expect(settingsData.settings).toMatchObject({ startingPoints: 30, roundLimit: 4 });
    await b.waitForState(
      (v) => v.players[0]!.name === 'Alban Kastrioti' && v.settings.startingPoints === 30,
    );
    expect(b.latest()!.match.scores).toEqual([30, 30, 30, 30]);

    // Ready + start validation: four players are present but nobody is ready yet.
    expect(await a.request('room:start', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' },
    });
    await a.setReady(true);
    await b.setReady(true);
    await c.setReady(true);
    await a.waitForState((v) => v.players.filter((p) => p.ready).length === 3);
    expect(await a.request('room:start', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' },
    });
    await d.setReady(true);
    await a.waitForState((v) => v.players.every((p) => p.ready));

    // Start, duplicate start protection, and cross-client synchronization.
    const actionId = a.nextActionId();
    const firstStart = await a.request<{ code: string }>('room:start', { actionId });
    const duplicateStart = await a.request<{ code: string }>('room:start', { actionId });
    expect(firstStart).toEqual({ ok: true, data: { code } });
    expect(duplicateStart).toEqual(firstStart);
    expect(await a.request('room:start', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });

    const views = await Promise.all(
      [a, b, c, d].map((client) =>
        client.waitForState((v) => v.phase === 'active' && v.round !== null && v.round.hand.length > 0),
      ),
    );
    for (const view of views) {
      expect(view.phase).toBe('active');
      expect(view.round!.phase).toBe('awaiting-first-discard');
      expect(view.round!.stockCount).toBe(48);
      expect(view.settings.startingPoints).toBe(30);
      expect(view.match.scores).toEqual([30, 30, 30, 30]);
      expect(view.round!.discards).toHaveLength(0);
    }

    // Joining an in-progress room is rejected.
    const late = await TestClient.create(core.baseUrl);
    clients.push(late);
    expect(await late.request('room:join', { code, name: 'Late', avatarId: 0 })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_IN_PROGRESS' },
    });
  });
});

describe('private state and game table', () => {
  it('deals 15/14/14/14, exposes only each player’s own hand and synchronizes public state', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(2026) });
    const { list, bySeat, starterSeat } = await startGame();
    expect(list).toHaveLength(4);

    const handBySeat = new Map<Seat, string[]>();
    for (const client of list) {
      const view = client.latest()!;
      const round = view.round!;
      const seat = view.youSeat;
      const ownHand = round.hand;
      expect(ownHand).toHaveLength(seat === starterSeat ? 15 : 14);
      handBySeat.set(seat, ownHand.map((t) => t.id));
      expect(round.indicator.kind).toBe('number');
      expect(round.okey).toEqual(okeyFaceFromIndicator(round.indicator as NumberTile));
      expect(round.turnSeat).toBe(starterSeat);
      expect(round.starterSeat).toBe(starterSeat);
      expect(round.stockCount).toBe(48);
      expect(round.handCounts[starterSeat]).toBe(15);
      for (const s of [0, 1, 2, 3] as Seat[]) {
        if (s !== starterSeat) expect(round.handCounts[s]).toBe(14);
      }
      expect(view.match.scores).toEqual([20, 20, 20, 20]);
      expect(view.round!.turnDeadline).toBeNull();

      // Structural leak checks.
      const keys = collectKeys(view);
      for (const forbidden of ['hands', 'stock', 'guestId', 'socketIds', 'deck', 'actionCache', 'guestIndex']) {
        expect(keys.has(forbidden), `payload must not contain key ${forbidden}`).toBe(false);
      }
    }
    expect(new Set([...handBySeat.values()].flat()).size).toBe(57);
    // No player's hand contains a duplicate physical tile.
    for (const ids of handBySeat.values()) expect(new Set(ids).size).toBe(ids.length);

    // Full payload scan: a recipient's state never contains another seat's tile IDs.
    for (const client of list) {
      const view = client.latest()!;
      const serialized = JSON.stringify(view);
      for (const [otherSeat, ids] of handBySeat) {
        if (otherSeat === view.youSeat) continue;
        for (const id of ids) {
          expect(serialized.includes(id), `seat ${view.youSeat} payload leaked ${id} from seat ${otherSeat}`).toBe(
            false,
          );
        }
      }
    }

    // Out-of-turn and wrong-phase actions are rejected without changing state.
    const starter = bySeat.get(starterSeat)!;
    const secondSeat = ((starterSeat + 1) % 4) as Seat;
    const second = bySeat.get(secondSeat)!;
    const beforeVersion = starter.latest()!.version;
    expect(await starter.request('game:draw', { actionId: starter.nextActionId() })).toMatchObject({
      ok: false,
    });
    expect(
      await second.request('game:discard', {
        tileId: second.latest()!.round!.hand[0]!.id,
        actionId: second.nextActionId(),
      }),
    ).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    expect(await second.request('game:takeDiscard', { actionId: second.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });
    expect(starter.latest()!.version).toBe(beforeVersion);

    // First discard.
    const firstTile = starter.latest()!.round!.hand[0]!;
    expect((await starter.discard(firstTile.id)).won).toBe(false);
    for (const client of list) {
      const view = await client.waitForState(
        (v) => v.round!.phase === 'awaiting-draw' && v.round!.discards.length === 1,
      );
      expect(view.round!.turnSeat).toBe(secondSeat);
      expect(view.round!.handCounts[starterSeat]).toBe(14);
      expect(view.round!.discards[0]).toMatchObject({ bySeat: starterSeat, tile: { id: firstTile.id } });
      expect(view.version).toBe(starter.latest()!.version);
    }
  });

  it('draw, discard, take-discard lock, duplicate-action protection, chat and reactions stay synchronized', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(777) });
    const { list, bySeat, starterSeat } = await startGame();
    const starter = bySeat.get(starterSeat)!;
    const secondSeat = ((starterSeat + 1) % 4) as Seat;
    const thirdSeat = ((starterSeat + 2) % 4) as Seat;
    const fourthSeat = ((starterSeat + 3) % 4) as Seat;
    const second = bySeat.get(secondSeat)!;
    const third = bySeat.get(thirdSeat)!;
    const fourth = bySeat.get(fourthSeat)!;

    // Starter discards.
    const firstTile = starter.latest()!.round!.hand[0]!;
    await starter.discard(firstTile.id);
    await second.waitForState((v) => v.round!.phase === 'awaiting-draw' && v.round!.turnSeat === secondSeat);

    // Second draws from stock.
    const handBeforeDraw = second.latest()!.round!.hand.map((t) => t.id);
    await second.draw();
    const afterDraw = await second.waitForState(
      (v) => v.round!.phase === 'awaiting-discard' && v.round!.hand.length === 15,
    );
    const drawnTileId = afterDraw.round!.drawnTileId!;
    expect(drawnTileId).toBeTruthy();
    expect(handBeforeDraw).not.toContain(drawnTileId);
    expect(afterDraw.round!.hand[14]!.id).toBe(drawnTileId);
    expect(afterDraw.round!.stockCount).toBe(47);

    // Other clients see the count and stock change but never the drawn tile ID.
    for (const client of [starter, third, fourth]) {
      const view = await client.waitForState(
        (v) => v.round!.handCounts[secondSeat] === 15 && v.round!.stockCount === 47,
      );
      expect(view.round!.drawnTileId).toBeNull();
      expect(JSON.stringify(view)).not.toContain(drawnTileId);
    }

    // Double draw rejected.
    expect(await second.request('game:draw', { actionId: second.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });
    // Discarding a tile not in hand rejected.
    expect(
      await second.request('game:discard', {
        tileId: second.latest()!.round!.indicator.id,
        actionId: second.nextActionId(),
      }),
    ).toMatchObject({ ok: false, error: { code: 'TILE_NOT_IN_HAND' } });

    // Duplicate action ID returns the same ack and never applies twice.
    const discardActionId = second.nextActionId();
    const discardPayload = { tileId: drawnTileId, actionId: discardActionId };
    const discard1 = await second.request<{ won: boolean }>('game:discard', discardPayload);
    const discard2 = await second.request<{ won: boolean }>('game:discard', discardPayload);
    expect(discard1).toEqual({ ok: true, data: { won: false } });
    expect(discard2).toEqual(discard1);

    const afterDiscard = await second.waitForState(
      (v) => v.round!.turnSeat === thirdSeat && v.round!.phase === 'awaiting-draw',
    );
    const versionAfterDiscard = afterDiscard.version;
    expect(afterDiscard.round!.handCounts[secondSeat]).toBe(14);
    expect(afterDiscard.round!.discards.map((d) => d.tile.id)).toEqual([firstTile.id, drawnTileId]);
    await sleep(60);
    expect(second.latest()!.version).toBe(versionAfterDiscard);
    expect(second.latest()!.round!.handCounts[secondSeat]).toBe(14);

    // Third takes the previous discard.
    const thirdHandBefore = third.latest()!.round!.hand.map((t) => t.id);
    expect(thirdHandBefore).toHaveLength(14);
    await third.takeDiscard();
    const thirdAfterTake = await third.waitForState(
      (v) => v.round!.phase === 'awaiting-discard' && v.round!.hand.length === 15,
    );
    expect(thirdAfterTake.round!.drawnFromDiscard).toBe(true);
    expect(thirdAfterTake.round!.drawnTileId).toBe(drawnTileId);
    expect(thirdAfterTake.round!.stockCount).toBe(47); // stock unchanged
    expect(thirdAfterTake.round!.hand.some((t) => t.id === drawnTileId)).toBe(true);
    expect(thirdAfterTake.round!.discards.map((d) => d.tile.id)).toEqual([firstTile.id]);
    // Taken discard is public info, so other clients may see that the pile changed.
    const fourthView = await fourth.waitForState(
      (v) => v.round!.phase === 'awaiting-discard' && v.round!.handCounts[thirdSeat] === 15,
    );
    expect(fourthView.round!.discards.map((d) => d.tile.id)).toEqual([firstTile.id]);
    expect(fourthView.round!.drawnTileId).toBeNull();

    // Taken discard cannot be discarded back.
    expect(
      await third.request('game:discard', { tileId: drawnTileId, actionId: third.nextActionId() }),
    ).toMatchObject({ ok: false, error: { code: 'TAKEN_DISCARD_LOCKED' } });

    // Discard a different tile.
    const thirdDiscard = third.latest()!.round!.hand.find((t) => t.id !== drawnTileId)!;
    await third.discard(thirdDiscard.id);
    for (const client of list) {
      const view = await client.waitForState(
        (v) => v.round!.turnSeat === fourthSeat && v.round!.phase === 'awaiting-draw',
      );
      expect(view.round!.discards.map((d) => d.tile.id)).toEqual([firstTile.id, thirdDiscard.id]);
      expect(view.round!.handCounts[thirdSeat]).toBe(14);
    }

    // Chat: plain text, quick message, HTML is kept as inert text.
    const rawText = 'Përshëndetje <script>alert(1)</script> 🔥';
    await starter.chat(rawText);
    await second.quick('good-luck');
    const thirdText = await fourth.request('chat:send', { text: '   ', actionId: fourth.nextActionId() });
    expect(thirdText).toMatchObject({ ok: false, error: { code: 'CHAT_EMPTY' } });

    const starterName = starter.latest()!.players.find((p) => p.seat === starterSeat)!.name;
    for (const client of list) {
      const view = await client.waitForState((v) =>
        v.chat.some((m) => m.kind === 'text' && m.text === rawText),
      );
      expect(view.chat.some((m) => m.kind === 'quick' && m.quickId === 'good-luck' && m.seat === secondSeat)).toBe(
        true,
      );
      const textMsg = view.chat.find((m) => m.kind === 'text' && m.text === rawText);
      expect(textMsg).toMatchObject({ kind: 'text', seat: starterSeat, name: starterName });
    }
    const tooLong = await third.request('chat:send', { text: 'x'.repeat(201), actionId: third.nextActionId() });
    expect(tooLong).toMatchObject({ ok: false, error: { code: 'CHAT_TOO_LONG' } });

    // Emoji reaction is broadcast ephemeral.
    const nonce = 'reaction_1';
    expect(
      await third.request('reaction:send', { emoji: '🔥', nonce }),
    ).toEqual({ ok: true, data: { sent: true } });
    await sleep(40);
    for (const client of list) {
      expect(client.reactions.some((r) => r.seat === thirdSeat && r.emoji === '🔥' && r.id === `${thirdSeat}-${nonce}`)).toBe(
        true,
      );
    }

    // Profile / ready / settings are locked once the match is active.
    expect(await starter.request('room:setReady', { ready: false })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });
    expect(await starter.request('room:updateProfile', { name: 'New Name', avatarId: 0 })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });
    const host = list[0]!;
    expect(
      await host.request('room:updateSettings', { settings: host.latest()!.settings }),
    ).toMatchObject({ ok: false, error: { code: 'WRONG_PHASE' } });
  });
});
