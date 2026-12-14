import { io } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type { AckResult } from '../../src/shared/protocol';
import { seededRandomInt } from '../unit/helpers';
import { closeAll, sleep, startTestCore, TestClient, type TestCore } from './helpers';

let core: TestCore | null = null;
const clients: TestClient[] = [];

function raw<T>(client: TestClient, event: string, payload: unknown): Promise<AckResult<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`raw ack timeout: ${event}`)), 3000);
    (client.socket as unknown as { emit: (ev: string, data: unknown, cb: (r: AckResult<T>) => void) => void }).emit(
      event,
      payload,
      (result: AckResult<T>) => {
        clearTimeout(timer);
        resolve(result);
      },
    );
  });
}

function tryConnect(
  baseUrl: string,
  options: { cookie?: string; origin?: string },
): Promise<{ connected: boolean; error?: string }> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {};
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.origin) headers.Origin = options.origin;
    const socket = io(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      timeout: 2500,
      extraHeaders: headers,
    });
    let settled = false;
    const finish = (value: { connected: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.close();
      resolve(value);
    };
    socket.on('connect', () => finish({ connected: true }));
    socket.on('connect_error', (error) => finish({ connected: false, error: error.message }));
    setTimeout(() => finish({ connected: false, error: 'timeout' }), 2600);
  });
}

afterEach(async () => {
  await closeAll(clients.splice(0));
  if (core) {
    await core.close();
    core = null;
  }
});

describe('socket authentication and origin checks', () => {
  it('rejects unauthenticated sockets, forged cookies and cross-origin handshakes', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(11) });
    const valid = await TestClient.create(core.baseUrl);
    clients.push(valid);
    const ok = await tryConnect(core.baseUrl, { cookie: valid.cookie, origin: core.baseUrl });
    expect(ok.connected).toBe(true);

    const unauthenticated = await tryConnect(core.baseUrl, { origin: core.baseUrl });
    expect(unauthenticated).toMatchObject({ connected: false, error: 'SESSION_REQUIRED' });

    const forged = await tryConnect(core.baseUrl, {
      cookie: 'illyrian_session=11111111-1111-4111-8111-111111111111.9999999999.forged',
      origin: core.baseUrl,
    });
    expect(forged).toMatchObject({ connected: false, error: 'SESSION_REQUIRED' });

    const crossOrigin = await tryConnect(core.baseUrl, {
      cookie: valid.cookie,
      origin: 'https://evil.example',
    });
    expect(crossOrigin.connected).toBe(false);

    // HTTP API rejects cross-origin browser calls as well.
    const forbidden = await fetch(`${core.baseUrl}/api/session`, { headers: { Origin: 'https://evil.example' } });
    expect(forbidden.status).toBe(403);

    // Health endpoint stays available.
    const health = await fetch(`${core.baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok', service: 'illyrian-okey' });
  });
});

describe('HTTP API and session security', () => {
  it('issues signed HttpOnly cookies, scopes API responses and rejects unsupported methods', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(12) });
    const response = await fetch(`${core.baseUrl}/api/session`);
    expect(response.status).toBe(200);
    const setCookie = response.headers.getSetCookie().find((c) => c.startsWith('illyrian_session='))!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).not.toMatch(/Secure/); // cookieSecure=false in the test harness
    const body = (await response.json()) as { guestId: string; room: unknown };
    expect(body.guestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(body.room).toBeNull();

    const cookie = setCookie.split(';')[0]!;
    const a = await TestClient.withCookie(core.baseUrl, cookie);
    clients.push(a);
    const { code } = await a.createRoom('Alban', 0);
    await a.waitForState((v) => v.code === code);

    // /api/me/room uses the signed cookie and never exposes room internals.
    const me = await fetch(`${core.baseUrl}/api/me/room`, { headers: { Cookie: cookie } });
    expect(await me.json()).toEqual({
      room: { code, phase: 'lobby', playerCount: 1, connectedCount: 1 },
    });
    const anonymous = await fetch(`${core.baseUrl}/api/me/room`);
    expect(await anonymous.json()).toEqual({ room: null });

    const stats = (await (await fetch(`${core.baseUrl}/api/stats`)).json()) as {
      onlinePlayers: number;
      activeRooms: number;
      gamesInProgress: number;
    };
    expect(stats).toEqual({ onlinePlayers: 1, activeRooms: 1, gamesInProgress: 0 });

    // API surface hardening.
    expect((await fetch(`${core.baseUrl}/api/nope`)).status).toBe(404);
    expect((await fetch(`${core.baseUrl}/api/session`, { method: 'POST' })).status).toBe(405);
    const noOriginLeak = await fetch(`${core.baseUrl}/api/stats`);
    expect(await noOriginLeak.text()).not.toContain(code);
  });
});

describe('validation, authorization and abuse resistance', () => {
  it('validates malformed payloads, enforces host powers and rate-limits chat', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(13) });
    const a = await TestClient.create(core.baseUrl);
    const b = await TestClient.create(core.baseUrl);
    clients.push(a, b);
    const { code } = await a.createRoom('Alban', 0);
    await a.waitForState((v) => v.code === code);
    await b.joinRoom(code, 'Elona', 2);
    await b.waitForState((v) => v.code === code && v.players.length === 2);

    // Malformed payloads are rejected without crashing the server.
    expect(await raw(a, 'game:discard', { tileId: 123, actionId: 'valid_id_1' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'game:discard', { tileId: 'red-1-a' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'game:draw', { actionId: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'room:removePlayer', { seat: 9 })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'room:transferHost', { seat: '1' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'chat:quick', { quickId: 'hack', actionId: 'valid_id_2' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'reaction:send', { emoji: '💩', nonce: 'nonce_1234' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await raw(a, 'reaction:send', { emoji: '🔥', nonce: '<script>' })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    const stranger = await TestClient.create(core.baseUrl);
    clients.push(stranger);
    expect(await raw(stranger, 'room:join', { code, name: {}, avatarId: [] })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_NAME' },
    });
    // Unknown fields are stripped, not trusted.
    const withJunk = await raw(a, 'game:draw', {
      actionId: 'valid_id_3',
      tileId: 'red-13-a',
      seat: 2,
      phase: 'awaiting-draw',
    });
    expect(withJunk).toMatchObject({ ok: false, error: { code: 'WRONG_PHASE' } });

    // Non-host cannot use host powers; host cannot remove self or an empty seat.
    expect(await b.request('room:removePlayer', { seat: 0 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });
    expect(await b.request('room:transferHost', { seat: 0 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });
    expect(await a.request('room:removePlayer', { seat: 0 })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await a.request('room:removePlayer', { seat: 3 })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });
    expect(await a.request('room:transferHost', { seat: 3 })).toMatchObject({
      ok: false,
      error: { code: 'BAD_REQUEST' },
    });

    // Host transfer and removal.
    expect(await a.request('room:transferHost', { seat: 1 })).toEqual({ ok: true, data: { seat: 1 } });
    const transferred = await a.waitForState((v) => v.hostSeat === 1);
    expect(transferred.players.find((p) => p.seat === 1)!.isHost).toBe(true);
    expect(transferred.players.find((p) => p.seat === 0)!.isHost).toBe(false);
    expect(await a.request('room:removePlayer', { seat: 1 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });
    expect(await b.request('room:removePlayer', { seat: 0 })).toEqual({ ok: true, data: { seat: 0 } });
    await sleep(30);
    expect(a.kicked.some((k) => k.reason === 'removed' && k.code === code)).toBe(true);
    const syncA = await a.request<{ room: unknown }>('room:sync', {});
    expect(syncA.ok && syncA.data.room).toBeNull();
    const bAfter = await b.waitForState((v) => v.players.length === 1 && v.players[0]!.isHost);
    expect(bAfter.players[0]!.name).toBe('Elona');

    // Chat rate limit: burst capacity is 5 per guest.
    const outcomes: Array<{ ok: boolean }> = [];
    for (let i = 0; i < 12; i++) {
      const result = await raw(b, 'chat:send', { text: `spam ${i}`, actionId: `spam_${i}_${Date.now()}` });
      outcomes.push(result);
    }
    expect(outcomes.filter((o) => o.ok)).toHaveLength(5);
    expect(outcomes.slice(5).every((o) => !o.ok)).toBe(true);
    const limited = outcomes[5] as unknown as AckResult<never>;
    expect(limited).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    await sleep(30);
    const chatMessages = b.latest()!.chat.filter((m) => m.kind === 'text');
    expect(chatMessages).toHaveLength(5);

    // Server is alive and healthy after the abuse.
    const health = (await (await fetch(`${core.baseUrl}/api/health`)).json()) as { status: string; rooms: number };
    expect(health.status).toBe('ok');
    expect(health.rooms).toBe(1);
  });

  it('keeps independent rooms isolated and reports real online stats', async () => {
    core = await startTestCore({ rngInt: seededRandomInt(14) });
    const [a1, a2, b1, b2] = [
      await TestClient.create(core.baseUrl),
      await TestClient.create(core.baseUrl),
      await TestClient.create(core.baseUrl),
      await TestClient.create(core.baseUrl),
    ] as [TestClient, TestClient, TestClient, TestClient];
    clients.push(a1, a2, b1, b2);

    const roomA = await a1.createRoom('Alban', 0);
    await a1.waitForState((v) => v.code === roomA.code);
    await a2.joinRoom(roomA.code, 'Elona', 1);
    const roomB = await b1.createRoom('Ardit', 2);
    await b1.waitForState((v) => v.code === roomB.code);
    await b2.joinRoom(roomB.code, 'Vjosa', 3);
    expect(roomA.code).not.toBe(roomB.code);

    await a1.waitForState((v) => v.players.length === 2);
    await b1.waitForState((v) => v.players.length === 2);
    expect(b1.latest()!.players.map((p) => p.name)).toEqual(['Ardit', 'Vjosa']);
    expect(a1.latest()!.players.map((p) => p.name)).toEqual(['Alban', 'Elona']);

    // Chat in room A never reaches room B.
    await a1.chat('secret-from-room-a');
    await a2.waitForState((v) => v.chat.some((m) => m.kind === 'text' && m.text === 'secret-from-room-a'));
    await sleep(50);
    expect(JSON.stringify(b1.latest())).not.toContain('secret-from-room-a');
    expect(JSON.stringify(b2.latest())).not.toContain('secret-from-room-a');
    expect(JSON.stringify(a2.latest())).not.toContain(roomB.code);

    // Stats reflect real data: four connected guests, two rooms, no active game.
    const stats = (await (await fetch(`${core.baseUrl}/api/stats`)).json()) as Record<string, number>;
    expect(stats).toEqual({ onlinePlayers: 4, activeRooms: 2, gamesInProgress: 0 });
    const sync = await b2.request<{ room: { code: string } }>('room:sync', {});
    expect(sync.ok && sync.data.room.code).toBe(roomB.code);
  });
});
