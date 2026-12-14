import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  dataDir: string;
  sessionSecret: string;
  allowedOrigins: string[];
  hostTransferMs: number;
  turnGraceMs: number;
  lobbySeatGraceMs: number;
  roomIdleTtlMs: number;
  heartbeatIntervalMs: number;
  cleanupIntervalMs: number;
  cookieSecure: 'auto' | 'true' | 'false';
  exposeTestDeck: boolean;
}

function intEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) return fallback;
  return Math.floor(value);
}

function loadOrCreateSecret(dataDir: string): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_EPHEMERAL_SECRET !== '1') {
    // Persisting a generated secret is acceptable for single-node deployments and
    // keeps guest sessions valid across restarts. Operators can inject SESSION_SECRET.
    console.warn('[security] SESSION_SECRET is not set; using a persisted generated secret.');
  }
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const secretPath = path.join(dataDir, '.session-secret');
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('base64url');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch (error) {
    console.warn('[security] Could not persist session secret; using an ephemeral secret.', error);
    return crypto.randomBytes(48).toString('base64url');
  }
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const dataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const config: AppConfig = {
    nodeEnv,
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    port: overrides.port ?? intEnv('PORT', 3000, 1),
    dataDir,
    sessionSecret: overrides.sessionSecret ?? loadOrCreateSecret(dataDir),
    allowedOrigins:
      overrides.allowedOrigins ??
      (process.env.ALLOWED_ORIGINS ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    hostTransferMs: overrides.hostTransferMs ?? intEnv('HOST_TRANSFER_GRACE_MS', 10_000, 50),
    turnGraceMs: overrides.turnGraceMs ?? intEnv('TURN_GRACE_MS', 90_000, 50),
    lobbySeatGraceMs: overrides.lobbySeatGraceMs ?? intEnv('LOBBY_SEAT_GRACE_MS', 300_000, 50),
    roomIdleTtlMs: overrides.roomIdleTtlMs ?? intEnv('ROOM_IDLE_TTL_MS', 2 * 60 * 60 * 1000, 1000),
    heartbeatIntervalMs: overrides.heartbeatIntervalMs ?? intEnv('SOCKET_PING_INTERVAL_MS', 10_000, 1000),
    cleanupIntervalMs: overrides.cleanupIntervalMs ?? intEnv('CLEANUP_INTERVAL_MS', 60_000, 100),
    cookieSecure: overrides.cookieSecure ?? ((process.env.COOKIE_SECURE as AppConfig['cookieSecure']) || 'auto'),
    exposeTestDeck: overrides.exposeTestDeck ?? false,
  };
  return config;
}
