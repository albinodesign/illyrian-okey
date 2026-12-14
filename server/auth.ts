import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_COOKIE = 'illyrian_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 days

export interface Session {
  guestId: string;
  expiresAt: number;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(guestId: string, secret: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = `${guestId}.${exp}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(token: string | undefined | null, secret: string, now = Date.now()): Session | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [guestId, expRaw, signature] = parts as [string, string, string];
  if (!/^[0-9a-f-]{36}$/i.test(guestId)) return null;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp * 1000 <= now) return null;
  const expected = sign(`${guestId}.${expRaw}`, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { guestId, expiresAt: exp * 1000 };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function requestSession(req: IncomingMessage, secret: string): Session | null {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE], secret);
}

export function sessionCookieHeader(args: {
  guestId: string;
  secret: string;
  secure: boolean;
  now?: number;
}): string {
  const token = createSessionToken(args.guestId, args.secret, args.now);
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (args.secure) parts.push('Secure');
  return parts.join('; ');
}

export function isSecureRequest(req: IncomingMessage, mode: 'auto' | 'true' | 'false'): boolean {
  if (mode === 'true') return true;
  if (mode === 'false') return false;
  const forwarded = req.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string' && forwarded.split(',')[0]!.trim() === 'https') return true;
  return Boolean((req.socket as { encrypted?: boolean }).encrypted);
}

export function newGuestId(): string {
  return crypto.randomUUID();
}
