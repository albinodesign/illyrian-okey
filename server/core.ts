import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  type AckResult,
  type ClientToServerEvents,
  type OnlineStats,
  type RoomSyncData,
  type ServerToClientEvents,
} from '../src/shared/protocol';
import {
  isSecureRequest,
  newGuestId,
  requestSession,
  sessionCookieHeader,
} from './auth';
import { loadConfig, type AppConfig } from './config';
import { MemoryStore, type RoomStore } from './persistence';
import { RateLimiter } from './rateLimit';
import {
  RoomManager,
  serializeRoom,
  totalOnlineStats,
  type DeckSource,
  type InternalRoom,
} from './roomManager';

export interface CoreOptions extends Partial<AppConfig> {
  /** Optional Next.js request handler. Tests omit it and only use API + WebSockets. */
  nextHandler?: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
  store?: RoomStore;
  deckSource?: DeckSource;
  /** Injectable random integer source (tests only; production uses crypto.randomInt). */
  rngInt?: (maxExclusive: number) => number;
}

export interface CoreApp {
  server: http.Server;
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
  manager: RoomManager;
  config: AppConfig;
  store: RoomStore;
  start(port?: number, host?: string): Promise<{ port: number }>;
  close(): Promise<void>;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, ServerToClientEvents, { guestId: string }>;

const actionIdSchema = z.string().min(4).max(80).regex(/^[A-Za-z0-9_-]+$/);
const seatSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const actionPayloadSchema = z.object({ actionId: actionIdSchema });

const createSchema = z.object({
  name: z.unknown(),
  avatarId: z.unknown(),
  settings: z.unknown().optional(),
});
const joinSchema = z.object({
  code: z.string().max(400),
  name: z.unknown(),
  avatarId: z.unknown(),
});
const syncSchema = z.object({ code: z.string().max(400).optional() }).optional();
const setReadySchema = z.object({ ready: z.boolean() });
const updateProfileSchema = z.object({ name: z.unknown(), avatarId: z.unknown() });
const updateSettingsSchema = z.object({ settings: z.unknown() });
const seatPayloadSchema = z.object({ seat: seatSchema });
const discardSchema = z.object({ actionId: actionIdSchema, tileId: z.string().min(1).max(60) });
const chatSendSchema = z.object({ text: z.string().max(4000), actionId: actionIdSchema });
const quickChatSchema = z.object({
  quickId: z.enum(['good-luck', 'bravo', 'lets-play', 'one-more-round', 'wait', 'gg']),
  actionId: actionIdSchema,
});
const reactionSchema = z.object({
  emoji: z.enum(['👏', '🔥', '😂', '😮', '🍀', '❤️']),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{4,32}$/),
});

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  res.end(payload);
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
}

function isOriginAllowed(req: IncomingMessage, config: AppConfig): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // native clients / same-origin GET without Origin
  try {
    const parsed = new URL(origin);
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (host && parsed.host === host) return true;
    return config.allowedOrigins.includes(origin);
  } catch {
    return false;
  }
}

function fail(code: string, message: string): AckResult<never> {
  return { ok: false, error: { code, message } };
}

const BAD_REQUEST: AckResult<never> = {
  ok: false,
  error: { code: 'BAD_REQUEST', message: 'That request could not be understood.' },
};
const RATE_LIMITED: AckResult<never> = {
  ok: false,
  error: { code: 'RATE_LIMITED', message: 'You are doing that too quickly. Please wait a moment.' },
};

export function createCore(options: CoreOptions = {}): CoreApp {
  const config = loadConfig(options);
  const store: RoomStore = options.store ?? new MemoryStore();
  const startedAt = Date.now();

  // ---- Presence maps ----
  const guestSockets = new Map<string, Set<string>>();
  const socketGuest = new Map<string, string>();
  let currentStats: OnlineStats = totalOnlineStats(0, { activeRooms: 0, gamesInProgress: 0 });
  let statsTimer: NodeJS.Timeout | null = null;
  let closed = false;

  // ---- Rate limiters ----
  const eventLimiter = new RateLimiter(50, 8); // burst 50, refill 8/s
  const chatLimiter = new RateLimiter(5, 0.8); // ~1 chat per 1.25s sustained, burst 5
  const quickLimiter = new RateLimiter(5, 0.8);
  const reactionLimiter = new RateLimiter(4, 0.5);
  const roomActionLimiter = new RateLimiter(12, 0.15);
  const sessionLimiter = new RateLimiter(120, 2);
  const apiLimiter = new RateLimiter(240, 8);

  function computeStats(): OnlineStats {
    return totalOnlineStats(guestSockets.size, manager.getRoomCounts());
  }

  function scheduleStatsBroadcast(): void {
    if (closed || statsTimer) return;
    statsTimer = setTimeout(() => {
      statsTimer = null;
      if (closed) return;
      const stats = computeStats();
      currentStats = stats;
      io.emit('stats:update', stats);
    }, 25);
    statsTimer.unref?.();
  }

  const manager = new RoomManager({
    store,
    hostTransferMs: config.hostTransferMs,
    turnGraceMs: config.turnGraceMs,
    lobbySeatGraceMs: config.lobbySeatGraceMs,
    roomIdleTtlMs: config.roomIdleTtlMs,
    cleanupIntervalMs: config.cleanupIntervalMs,
    deckSource: options.deckSource,
    rngInt: options.rngInt,
    hooks: {
      broadcastRoom(room: InternalRoom) {
        for (const player of room.players) {
          if (!player) continue;
          const sockets = guestSockets.get(player.guestId);
          if (!sockets) continue;
          for (const socketId of sockets) {
            const sock = io.sockets.sockets.get(socketId) as GameSocket | undefined;
            if (sock) sock.emit('room:state', serializeRoom(room, player.seat));
          }
        }
      },
      kickGuest(guestId, code, reason, seat) {
        const sockets = guestSockets.get(guestId);
        if (!sockets) return;
        for (const socketId of sockets) {
          const sock = io.sockets.sockets.get(socketId) as GameSocket | undefined;
          if (sock) sock.emit('room:kicked', { code, reason, seat });
        }
      },
      broadcastReaction(room, event) {
        for (const player of room.players) {
          if (!player) continue;
          const sockets = guestSockets.get(player.guestId);
          if (!sockets) continue;
          for (const socketId of sockets) {
            const sock = io.sockets.sockets.get(socketId) as GameSocket | undefined;
            if (sock) sock.emit('room:reaction', event);
          }
        }
      },
      statsChanged() {
        scheduleStatsBroadcast();
      },
    },
  });

  // ---- HTTP server ----
  const server = http.createServer((req, res) => {
    applySecurityHeaders(res);
    handleRequest(req, res).catch((error) => {
      console.error('[http] Unhandled request error:', error);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'INTERNAL' });
      } else {
        res.end();
      }
    });
  });

  function resolveGuestId(req: IncomingMessage, res: ServerResponse, allowCreate: boolean): string | null {
    const session = requestSession(req, config.sessionSecret);
    if (session) return session.guestId;
    if (!allowCreate) return null;
    const guestId = newGuestId();
    res.setHeader(
      'Set-Cookie',
      sessionCookieHeader({
        guestId,
        secret: config.sessionSecret,
        secure: isSecureRequest(req, config.cookieSecure),
      }),
    );
    return guestId;
  }

  function clientIp(req: IncomingMessage): string {
    return req.socket.remoteAddress ?? 'unknown';
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = req.method ?? 'GET';
    let url: URL;
    try {
      url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    } catch {
      sendJson(res, 400, { error: 'BAD_REQUEST' });
      return;
    }
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      // Only same-origin browser calls and native clients (no Origin) are accepted.
      if (req.headers.origin && !isOriginAllowed(req, config)) {
        sendJson(res, 403, { error: 'FORBIDDEN_ORIGIN' });
        return;
      }
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
        return;
      }
      if (!apiLimiter.consume(clientIp(req))) {
        sendJson(res, 429, { error: 'RATE_LIMITED' });
        return;
      }
      if (pathname === '/api/health') {
        const counts = manager.getRoomCounts();
        sendJson(res, 200, {
          status: 'ok',
          service: 'illyrian-okey',
          version: '1.0.0',
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
          rooms: counts.activeRooms,
          activeGames: counts.gamesInProgress,
        });
        return;
      }
      if (pathname === '/api/stats') {
        sendJson(res, 200, computeStats());
        return;
      }
      if (pathname === '/api/session') {
        if (!sessionLimiter.consume(clientIp(req))) {
          sendJson(res, 429, { error: 'RATE_LIMITED' });
          return;
        }
        const guestId = resolveGuestId(req, res, true)!;
        sendJson(res, 200, { guestId, room: manager.getRoomSummaryForGuest(guestId) });
        return;
      }
      if (pathname === '/api/me/room') {
        const guestId = resolveGuestId(req, res, true)!;
        sendJson(res, 200, { room: manager.getRoomSummaryForGuest(guestId) });
        return;
      }
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return;
    }

    if (options.nextHandler) {
      await options.nextHandler(req, res);
      return;
    }
    sendJson(res, 404, { error: 'NOT_FOUND' });
  }

  // ---- Socket.IO ----
  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(server, {
    serveClient: false,
    path: '/socket.io',
    pingInterval: config.heartbeatIntervalMs,
    pingTimeout: Math.max(5_000, Math.round(config.heartbeatIntervalMs * 1.5)),
    maxHttpBufferSize: 16 * 1024,
    connectTimeout: 15_000,
    allowRequest: (req, callback) => {
      if (!isOriginAllowed(req, config)) {
        callback('Origin not allowed', false);
        return;
      }
      callback(null, true);
    },
  });

  io.use((socket, next) => {
    const session = requestSession(socket.request, config.sessionSecret);
    if (!session) {
      const error = new Error('SESSION_REQUIRED') as Error & { data?: { code: string } };
      error.data = { code: 'SESSION_REQUIRED' };
      next(error);
      return;
    }
    (socket as GameSocket).data.guestId = session.guestId;
    next();
  });

  function socketsOfGuest(guestId: string): GameSocket[] {
    const ids = guestSockets.get(guestId);
    if (!ids) return [];
    const result: GameSocket[] = [];
    for (const id of ids) {
      const sock = io.sockets.sockets.get(id) as GameSocket | undefined;
      if (sock) result.push(sock);
    }
    return result;
  }

  function safeAck<T>(ack: unknown, result: AckResult<T>): void {
    if (typeof ack === 'function') {
      try {
        (ack as (r: AckResult<T>) => void)(result);
      } catch (error) {
        console.error('[socket] Ack callback threw:', error);
      }
    }
  }

  /**
   * Wraps a typed event handler with payload validation, rate limiting and
   * consistent error acks. `handler` returns an AckResult.
   */
  function onEvent<TInput, TOutput>(
    socket: GameSocket,
    guestId: string,
    schema: z.ZodType<TInput>,
    handler: (input: TInput, ack: (result: AckResult<TOutput>) => void) => void,
  ): (rawPayload: unknown, rawAck?: unknown) => void {
    return (rawPayload, rawAck) => {
      const ack = (result: AckResult<TOutput>) => safeAck(rawAck, result);
      if (closed) return ack(fail('INTERNAL', 'Server is shutting down.'));
      if (!eventLimiter.consume(guestId)) return ack(RATE_LIMITED);
      // Clients may call single-payload events with (payload, ack). If rawAck is
      // missing and the payload is a function, it is actually the ack (empty payload).
      let payload = rawPayload;
      let ackCandidate = rawAck;
      if (typeof payload === 'function') {
        ackCandidate = payload;
        payload = undefined;
      }
      const wrappedAck = (result: AckResult<TOutput>) => safeAck(ackCandidate, result);
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        wrappedAck(BAD_REQUEST);
        return;
      }
      try {
        handler(parsed.data, wrappedAck);
      } catch (error) {
        console.error('[socket] Handler error:', error);
        wrappedAck(fail('INTERNAL', 'Something went wrong. Please try again.'));
      }
    };
  }

  io.on('connection', (socket) => {
    const guestId = socket.data.guestId;
    socketGuest.set(socket.id, guestId);
    let set = guestSockets.get(guestId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      guestSockets.set(guestId, set);
    }
    set.add(socket.id);

    if (wasOffline) manager.onGuestConnected(guestId);

    // Always send a fresh snapshot to the newly connected socket.
    const view = manager.sync(guestId);
    if (view) socket.emit('room:state', view);
    currentStats = computeStats();
    scheduleStatsBroadcast();

    // ---- Room lifecycle ----
    socket.on(
      'room:create',
      onEvent(socket, guestId, createSchema, (input, ack) => {
        if (!roomActionLimiter.consume(guestId)) return ack(RATE_LIMITED);
        ack(manager.createRoom(guestId, { name: input.name, avatarId: input.avatarId, settings: input.settings }));
      }),
    );

    socket.on(
      'room:join',
      onEvent(socket, guestId, joinSchema, (input, ack) => {
        if (!roomActionLimiter.consume(guestId)) return ack(RATE_LIMITED);
        ack(manager.joinRoom(guestId, { code: input.code, name: input.name, avatarId: input.avatarId }));
      }),
    );

    socket.on(
      'room:sync',
      onEvent<z.infer<typeof syncSchema>, RoomSyncData>(socket, guestId, syncSchema, (_input, ack) => {
        const room = manager.sync(guestId);
        const data: RoomSyncData = { room, stats: computeStats(), guestId };
        ack({ ok: true, data });
      }),
    );

    socket.on(
      'room:leave',
      onEvent(socket, guestId, z.union([actionPayloadSchema, z.undefined()]), (input, ack) => {
        const beforeCode = manager.getRoomSummaryForGuest(guestId)?.code ?? null;
        const result = manager.leave(guestId, input?.actionId);
        if (result.ok && beforeCode) {
          // Notify every tab of this guest so none keeps a stale table on screen.
          for (const sock of socketsOfGuest(guestId)) {
            sock.emit('room:kicked', { code: beforeCode, reason: 'left' });
          }
        }
        ack(result);
      }),
    );

    socket.on(
      'room:setReady',
      onEvent(socket, guestId, setReadySchema, (input, ack) => {
        ack(manager.setReady(guestId, input.ready));
      }),
    );

    socket.on(
      'room:updateProfile',
      onEvent(socket, guestId, updateProfileSchema, (input, ack) => {
        ack(manager.updateProfile(guestId, { name: input.name, avatarId: input.avatarId }));
      }),
    );

    socket.on(
      'room:updateSettings',
      onEvent(socket, guestId, updateSettingsSchema, (input, ack) => {
        ack(manager.updateSettings(guestId, input.settings));
      }),
    );

    socket.on(
      'room:removePlayer',
      onEvent(socket, guestId, seatPayloadSchema, (input, ack) => {
        ack(manager.removePlayer(guestId, input.seat));
      }),
    );

    socket.on(
      'room:transferHost',
      onEvent(socket, guestId, seatPayloadSchema, (input, ack) => {
        ack(manager.transferHost(guestId, input.seat));
      }),
    );

    socket.on(
      'room:start',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.startMatch(guestId, input.actionId));
      }),
    );

    socket.on(
      'room:nextRound',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.nextRound(guestId, input.actionId));
      }),
    );

    socket.on(
      'room:playAgain',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.playAgain(guestId, input.actionId));
      }),
    );

    // ---- Gameplay ----
    socket.on(
      'game:draw',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.draw(guestId, input.actionId));
      }),
    );

    socket.on(
      'game:takeDiscard',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.takeDiscard(guestId, input.actionId));
      }),
    );

    socket.on(
      'game:discard',
      onEvent(socket, guestId, discardSchema, (input, ack) => {
        ack(manager.discard(guestId, input.tileId, input.actionId));
      }),
    );

    socket.on(
      'game:pass',
      onEvent(socket, guestId, actionPayloadSchema, (input, ack) => {
        ack(manager.pass(guestId, input.actionId));
      }),
    );

    // ---- Social ----
    socket.on(
      'chat:send',
      onEvent(socket, guestId, chatSendSchema, (input, ack) => {
        if (!chatLimiter.consume(guestId)) return ack(RATE_LIMITED);
        ack(manager.sendChat(guestId, input.text, input.actionId));
      }),
    );

    socket.on(
      'chat:quick',
      onEvent(socket, guestId, quickChatSchema, (input, ack) => {
        if (!quickLimiter.consume(guestId)) return ack(RATE_LIMITED);
        ack(manager.sendQuick(guestId, input.quickId, input.actionId));
      }),
    );

    socket.on(
      'reaction:send',
      onEvent(socket, guestId, reactionSchema, (input, ack) => {
        if (!reactionLimiter.consume(guestId)) return ack(RATE_LIMITED);
        ack(manager.sendReaction(guestId, input.emoji, input.nonce));
      }),
    );

    socket.on('stats:get', (rawAck?: unknown) => {
      const ack = (result: AckResult<OnlineStats>) => safeAck(rawAck, result);
      const stats = computeStats();
      currentStats = stats;
      ack({ ok: true, data: stats });
    });

    socket.on('disconnect', () => {
      socketGuest.delete(socket.id);
      const sockets = guestSockets.get(guestId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          guestSockets.delete(guestId);
          manager.onGuestDisconnected(guestId);
        }
      }
      currentStats = computeStats();
      scheduleStatsBroadcast();
    });
  });

  async function start(port = config.port, host = config.host): Promise<{ port: number }> {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    });
    const address = server.address() as AddressInfo | null;
    return { port: address?.port ?? port };
  }

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;
    if (statsTimer) clearTimeout(statsTimer);
    statsTimer = null;
    manager.close();
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
    try {
      store.close();
    } catch (error) {
      console.error('[core] store close failed:', error);
    }
  }


  return { server, io, manager, config, store, start, close };
}
