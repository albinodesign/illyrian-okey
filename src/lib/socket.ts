import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  OnlineStats,
  RoomSummary,
  ServerToClientEvents,
} from '../shared/protocol';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface SessionInfo {
  guestId: string;
  room: RoomSummary | null;
}

const CONNECT_TIMEOUT_MS = 10_000;
const EVENT_TIMEOUT_MS = 8_000;

class GameSocketService {
  private socket: AppSocket | null = null;
  private connectPromise: Promise<AppSocket> | null = null;
  private sessionPromise: Promise<SessionInfo> | null = null;
  private session: SessionInfo | null = null;

  getSocket(): AppSocket {
    if (!this.socket) {
      this.socket = io({
        autoConnect: false,
        withCredentials: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 350,
        reconnectionDelayMax: 5000,
        randomizationFactor: 0.5,
        timeout: CONNECT_TIMEOUT_MS,
        transports: ['polling', 'websocket'],
      });
    }
    return this.socket;
  }

  getSession(): SessionInfo | null {
    return this.session;
  }

  async ensureSession(force = false): Promise<SessionInfo> {
    if (this.session && !force) return this.session;
    if (!this.sessionPromise || force) {
      this.sessionPromise = fetch('/api/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Session request failed (${res.status})`);
          const data = (await res.json()) as SessionInfo;
          this.session = data;
          return data;
        })
        .finally(() => {
          this.sessionPromise = null;
        });
    }
    return this.sessionPromise;
  }

  /** Resolves with the connected socket. Retries once if the session must be refreshed. */
  async connect(): Promise<AppSocket> {
    const socket = this.getSocket();
    if (socket.connected) return socket;
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = (async () => {
      await this.ensureSession();
      try {
        return await this.openSocket(socket);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'SESSION_REQUIRED') {
          await this.ensureSession(true);
          return await this.openSocket(socket);
        }
        throw error;
      }
    })().finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  private openSocket(socket: AppSocket): Promise<AppSocket> {
    return new Promise<AppSocket>((resolve, reject) => {
      if (socket.connected) {
        resolve(socket);
        return;
      }
      let settled = false;
      const cleanup = () => {
        socket.off('connect', onConnect);
        socket.off('connect_error', onError);
        clearTimeout(timer);
      };
      const onConnect = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(socket);
      };
      const onError = (error: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        // Stop Socket.IO's own retry loop here; callers decide when to reconnect.
        socket.disconnect();
        reject(error);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        socket.disconnect();
        reject(new Error('TIMEOUT'));
      }, CONNECT_TIMEOUT_MS);
      socket.once('connect', onConnect);
      socket.once('connect_error', onError);
      socket.connect();
    });
  }

  /** Reconnects after backgrounding or network loss. */
  async reconnect(): Promise<void> {
    const socket = this.getSocket();
    if (socket.connected) return;
    try {
      await this.connect();
    } catch {
      // AppProvider listens for connection events and keeps the offline UI visible.
    }
  }

  async request<T>(
    event: keyof ClientToServerEvents,
    payload: unknown,
    options: { timeoutMs?: number; skipConnect?: boolean } = {},
  ): Promise<AckResult<T>> {
    const socket = this.getSocket();
    if (!socket.connected && !options.skipConnect) {
      try {
        await this.connect();
      } catch (error) {
        const code = error instanceof Error && error.message === 'SESSION_REQUIRED' ? 'SESSION_REQUIRED' : 'NETWORK';
        return { ok: false, error: { code, message: error instanceof Error ? error.message : 'offline' } };
      }
    }
    if (!socket.connected) {
      return { ok: false, error: { code: 'NETWORK', message: 'No connection' } };
    }
    const timeoutMs = options.timeoutMs ?? EVENT_TIMEOUT_MS;
    return new Promise<AckResult<T>>((resolve) => {
      const emit = socket as unknown as {
        timeout: (ms: number) => {
          emit: (
            ev: string,
            data: unknown,
            cb: (err: Error | null, response?: AckResult<T>) => void,
          ) => void;
        };
      };
      emit.timeout(timeoutMs).emit(event, payload, (err, response) => {
        if (err || !response) {
          resolve({ ok: false, error: { code: 'TIMEOUT', message: 'The table did not respond.' } });
          return;
        }
        resolve(response);
      });
    });
  }

  async getStats(): Promise<OnlineStats | null> {
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json()) as OnlineStats;
    } catch {
      return null;
    }
  }
}

export const gameSocket = new GameSocketService();

export function newActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}
