import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { MatchSettings } from '../src/shared/settings';
import type { Seat } from '../src/engine/types';

export interface PersistedRoom {
  code: string;
  state: unknown;
  updatedAt: number;
}

export interface MatchRecord {
  id: string;
  code: string;
  finishedAt: number;
  winnerSeat: Seat | null;
  winnerName: string;
  reason: string;
  roundsPlayed: number;
  settings: MatchSettings;
  players: Array<{ seat: Seat; name: string; score: number; roundWins: number; rank: number }>;
}

export interface RoomStore {
  loadRooms(): PersistedRoom[];
  saveRoom(code: string, state: unknown, updatedAt: number): void;
  deleteRoom(code: string): void;
  recordMatch(record: MatchRecord): void;
  countMatches(): number;
  close(): void;
}

/** In-memory store used by tests and as a safe fallback when persistence is disabled. */
export class MemoryStore implements RoomStore {
  private rooms = new Map<string, PersistedRoom>();
  readonly matches: MatchRecord[] = [];

  loadRooms(): PersistedRoom[] {
    return [...this.rooms.values()].map((r) => ({ ...r }));
  }

  saveRoom(code: string, state: unknown, updatedAt: number): void {
    this.rooms.set(code, { code, state: structuredClone(state), updatedAt });
  }

  deleteRoom(code: string): void {
    this.rooms.delete(code);
  }

  recordMatch(record: MatchRecord): void {
    this.matches.push(structuredClone(record));
  }

  countMatches(): number {
    return this.matches.length;
  }

  close(): void {
    // nothing to do
  }
}

/**
 * Durable single-node persistence backed by SQLite (Node's built-in driver).
 * Rooms are saved as JSON snapshots after every mutation so an active match can
 * survive a process restart; finished matches are appended to `matches`.
 * No private game state is ever exposed through HTTP APIs.
 */
export class SqliteStore implements RoomStore {
  private db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        finished_at INTEGER NOT NULL,
        winner_name TEXT NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_matches_finished_at ON matches(finished_at DESC);
    `);
  }

  loadRooms(): PersistedRoom[] {
    const rows = this.db.prepare('SELECT code, state, updated_at FROM rooms ORDER BY updated_at ASC').all() as Array<{
      code: string;
      state: string;
      updated_at: number;
    }>;
    const rooms: PersistedRoom[] = [];
    for (const row of rows) {
      try {
        rooms.push({ code: row.code, state: JSON.parse(row.state) as unknown, updatedAt: row.updated_at });
      } catch (error) {
        console.error(`[store] Skipping corrupt room snapshot ${row.code}`, error);
      }
    }
    return rooms;
  }

  saveRoom(code: string, state: unknown, updatedAt: number): void {
    const payload = JSON.stringify(state);
    this.db
      .prepare(
        `INSERT INTO rooms (code, state, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
      )
      .run(code, payload, updatedAt);
  }

  deleteRoom(code: string): void {
    this.db.prepare('DELETE FROM rooms WHERE code = ?').run(code);
  }

  recordMatch(record: MatchRecord): void {
    const payload = JSON.stringify(record);
    this.db
      .prepare(
        `INSERT OR REPLACE INTO matches (id, code, finished_at, winner_name, payload) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(record.id, record.code, record.finishedAt, record.winnerName, payload);
  }

  countMatches(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM matches').get() as { count: number };
    return Number(row.count);
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // already closed
    }
  }
}

export function createDefaultStore(dataDir: string): RoomStore {
  fs.mkdirSync(dataDir, { recursive: true });
  return new SqliteStore(path.join(dataDir, 'illyrian-okey.sqlite'));
}
