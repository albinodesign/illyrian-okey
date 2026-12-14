import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  ReactionEvent,
  RoomView,
  ServerToClientEvents,
} from '../../src/shared/protocol';
import { createCore, type CoreApp, type CoreOptions } from '../../server/core';
import { MemoryStore, type RoomStore } from '../../server/persistence';

export const TEST_SECRET = 'test-secret-for-illyrian-okey-integration-suite-0123456789';

type ServerSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface TestCore {
  app: CoreApp;
  baseUrl: string;
  store: RoomStore;
  close: () => Promise<void>;
}

export async function startTestCore(options: CoreOptions = {}): Promise<TestCore> {
  const store = options.store ?? new MemoryStore();
  const app = createCore({
    port: 0,
    host: '127.0.0.1',
    sessionSecret: TEST_SECRET,
    cookieSecure: 'false',
    hostTransferMs: 80,
    turnGraceMs: 500,
    lobbySeatGraceMs: 220,
    roomIdleTtlMs: 60_000,
    cleanupIntervalMs: 0,
    ...options,
    store,
  });
  const { port } = await app.start(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    app,
    baseUrl,
    store,
    close: async () => {
      await app.close();
    },
  };
}

export class TestClient {
  readonly cookie: string;
  readonly socket: ServerSocket;
  readonly states: RoomView[] = [];
  readonly reactions: ReactionEvent[] = [];
  readonly kicked: Array<{ code: string; reason: string; seat?: number }> = [];
  readonly statsUpdates: Array<unknown> = [];
  guestId = '';
  private actionCounter = 0;

  private constructor(cookie: string, socket: ServerSocket) {
    this.cookie = cookie;
    this.socket = socket;
    socket.on('room:state', (view) => {
      this.states.push(view);
    });
    socket.on('room:reaction', (event) => {
      this.reactions.push(event);
    });
    socket.on('room:kicked', (payload) => {
      this.kicked.push(payload);
    });
    socket.on('stats:update', (stats) => {
      this.statsUpdates.push(stats);
    });
  }

  static async create(baseUrl: string): Promise<TestClient> {
    const response = await fetch(`${baseUrl}/api/session`, { headers: { Origin: baseUrl } });
    if (!response.ok) throw new Error(`session failed: ${response.status}`);
    const setCookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [response.headers.get('set-cookie') ?? ''];
    const raw = setCookies.find((c) => c.includes('illyrian_session='));
    if (!raw) throw new Error('No session cookie returned');
    const cookie = raw.split(';')[0]!;
    return TestClient.withCookie(baseUrl, cookie);
  }

  static async withCookie(baseUrl: string, cookie: string): Promise<TestClient> {
    const socket: ServerSocket = io(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      timeout: 4000,
      extraHeaders: { Cookie: cookie, Origin: baseUrl },
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('socket connect timeout')), 4000);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    const client = new TestClient(cookie, socket);
    const sync = await client.request<{ guestId: string; room: RoomView | null }>('room:sync', {});
    if (sync.ok) {
      client.guestId = sync.data.guestId;
      // The connection snapshot may have been emitted before listeners were
      // attached (synchronously after the handshake), so seed it from sync.
      if (sync.data.room) client.states.push(sync.data.room);
    }
    return client;
  }

  nextActionId(): string {
    this.actionCounter += 1;
    return `act_${this.actionCounter}_${Math.random().toString(36).slice(2, 10)}`;
  }

  request<T>(event: keyof ClientToServerEvents, payload: unknown): Promise<AckResult<T>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`ack timeout for ${event}`)), 4000);
      (this.socket as unknown as { emit: (ev: string, data: unknown, cb: (res: AckResult<T>) => void) => void }).emit(
        event,
        payload,
        (result: AckResult<T>) => {
          clearTimeout(timer);
          resolve(result);
        },
      );
    });
  }

  async must<T>(event: keyof ClientToServerEvents, payload: unknown): Promise<T> {
    const result = await this.request<T>(event, payload);
    if (!result.ok) {
      throw new Error(`${event} failed: ${result.error.code} (${result.error.message})`);
    }
    return result.data;
  }

  latest(): RoomView | undefined {
    return this.states[this.states.length - 1];
  }

  async waitForState(predicate: (view: RoomView) => boolean, timeoutMs = 3000): Promise<RoomView> {
    const start = Date.now();
    let lastSeen = this.latest();
    while (Date.now() - start < timeoutMs) {
      lastSeen = this.latest();
      if (lastSeen && predicate(lastSeen)) return lastSeen;
      await sleep(10);
    }
    throw new Error(
      `Timed out waiting for state. Last version=${lastSeen?.version} phase=${lastSeen?.phase} roundPhase=${lastSeen?.round?.phase}`,
    );
  }

  async createRoom(name: string, avatarId = 0, settings?: unknown): Promise<{ code: string }> {
    return this.must<{ code: string }>('room:create', { name, avatarId, ...(settings ? { settings } : {}) });
  }

  async joinRoom(code: string, name: string, avatarId = 0): Promise<{ code: string }> {
    return this.must<{ code: string }>('room:join', { code, name, avatarId });
  }

  async setReady(ready = true): Promise<void> {
    await this.must('room:setReady', { ready });
  }

  async start(): Promise<string> {
    const data = await this.must<{ code: string }>('room:start', { actionId: this.nextActionId() });
    return data.code;
  }

  async nextRound(): Promise<number> {
    const data = await this.must<{ roundNumber: number }>('room:nextRound', { actionId: this.nextActionId() });
    return data.roundNumber;
  }

  async playAgain(): Promise<void> {
    await this.must('room:playAgain', { actionId: this.nextActionId() });
  }

  async draw(): Promise<void> {
    await this.must('game:draw', { actionId: this.nextActionId() });
  }

  async takeDiscard(): Promise<void> {
    await this.must('game:takeDiscard', { actionId: this.nextActionId() });
  }

  async discard(tileId: string): Promise<{ won: boolean }> {
    return this.must<{ won: boolean }>('game:discard', { tileId, actionId: this.nextActionId() });
  }

  async chat(text: string): Promise<void> {
    await this.must('chat:send', { text, actionId: this.nextActionId() });
  }

  async quick(quickId: string): Promise<void> {
    await this.must('chat:quick', { quickId, actionId: this.nextActionId() });
  }

  async leave(): Promise<void> {
    await this.must('room:leave', { actionId: this.nextActionId() });
  }

  disconnect(): void {
    this.socket.disconnect();
  }

  async close(): Promise<void> {
    if (this.socket.connected) this.socket.disconnect();
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function closeAll(clients: TestClient[]): Promise<void> {
  await Promise.all(clients.map((c) => c.close()));
}

/** Recursively collects all object keys in a JSON-like value. */
export function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}
