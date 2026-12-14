import crypto from 'node:crypto';
import {
  applyRoundToScore,
  buildMatchResult,
  type MatchEndReason,
  type MatchResult,
  type PenaltyBreakdown,
  type ScoreTuple,
} from '../src/engine/scoring';
import {
  createRound,
  discardTile,
  drawFromStock,
  firstDiscard,
  passEmptyStock,
  shuffleDeck,
  takeDiscard,
} from '../src/engine/round';
import { buildTileSet } from '../src/engine/tiles';
import {
  GameRuleError,
  nextSeat,
  SEAT_COUNT,
  type RoundState,
  type Seat,
  type Tile,
  type WinInfo,
} from '../src/engine/types';
import {
  CHAT_HISTORY_LIMIT,
  ERROR_MESSAGES,
  MAX_PLAYERS,
  QUICK_CHAT_IDS,
  REACTION_EMOJIS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_PREFIX,
  isRoomCode,
  normalizeRoomCode,
  type AckResult,
  type ChatMessage,
  type LastMove,
  type MatchView,
  type OnlineStats,
  type PublicPlayer,
  type QuickChatId,
  type ReactionEmoji,
  type ReactionEvent,
  type RoomPhase,
  type RoomSummary,
  type RoomView,
  type RoundOutcome,
  type RoundView,
  type SystemChatEvent,
} from '../src/shared/protocol';
import {
  DEFAULT_MATCH_SETTINGS,
  validateMatchSettings,
  type MatchSettings,
} from '../src/shared/settings';
import type { MatchRecord, PersistedRoom, RoomStore } from './persistence';
import { namesEqual, normalizeAvatarId, normalizeChatText, normalizeName } from './text';

// ---------------------------------------------------------------------------
// Public server-internal types (never serialized directly to clients)
// ---------------------------------------------------------------------------

export interface InternalPlayer {
  guestId: string;
  seat: Seat;
  name: string;
  avatarId: number;
  connected: boolean;
  ready: boolean;
  joinedAt: number;
}

interface RoomTimers {
  turn: NodeJS.Timeout | null;
  turnDeadlineAt: number | null;
  turnKey: string | null;
  hostTransfer: NodeJS.Timeout | null;
  lobbyRemoval: Map<Seat, NodeJS.Timeout>;
}

export interface InternalRoom {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  phase: RoomPhase;
  hostSeat: Seat;
  settings: MatchSettings;
  players: Array<InternalPlayer | null>;
  scores: ScoreTuple;
  roundWins: ScoreTuple;
  roundsPlayed: number;
  round: RoundState | null;
  lastRound: RoundOutcome | null;
  history: RoundOutcome[];
  matchResult: MatchResult | null;
  chat: ChatMessage[];
  version: number;
  lastMove: LastMove | null;
  moveSeq: number;
  timers: RoomTimers;
  actionCache: Map<string, { data: unknown; at: number }>;
}

export interface RoomManagerHooks {
  broadcastRoom(room: InternalRoom): void;
  kickGuest(
    guestId: string,
    code: string,
    reason: 'removed' | 'room-closed',
    seat?: Seat,
  ): void;
  broadcastReaction(room: InternalRoom, event: ReactionEvent): void;
  statsChanged(): void;
}

export interface DeckSourceContext {
  code: string;
  roundNumber: number;
  starterSeat: Seat;
  roundsPlayed: number;
}

export type DeckSource = (ctx: DeckSourceContext) => readonly Tile[] | null;

export interface RoomManagerOptions {
  hooks: RoomManagerHooks;
  store: RoomStore;
  hostTransferMs?: number;
  turnGraceMs?: number;
  lobbySeatGraceMs?: number;
  roomIdleTtlMs?: number;
  cleanupIntervalMs?: number;
  rngInt?: (maxExclusive: number) => number;
  /** Test-only deterministic deck hook. Production leaves this undefined. */
  deckSource?: DeckSource;
  now?: () => number;
}

export class ActionError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? ERROR_MESSAGES[code] ?? code);
    this.name = 'ActionError';
    this.code = code;
  }
}

function ok<T>(data: T): AckResult<T> {
  return { ok: true, data };
}

function fail<T = never>(code: string, message?: string): AckResult<T> {
  return { ok: false, error: { code, message: message ?? ERROR_MESSAGES[code] ?? code } };
}

function createTimers(): RoomTimers {
  return { turn: null, turnDeadlineAt: null, turnKey: null, hostTransfer: null, lobbyRemoval: new Map() };
}

function secureRandomInt(maxExclusive: number): number {
  return crypto.randomInt(0, maxExclusive);
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('base64url')}`;
}

const MAX_ACTION_CACHE = 300;
const SNAPSHOT_SCHEMA = 1;

// ---------------------------------------------------------------------------
// Room manager
// ---------------------------------------------------------------------------

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly guestIndex = new Map<string, string>();
  private readonly hooks: RoomManagerHooks;
  private readonly store: RoomStore;
  private readonly hostTransferMs: number;
  private readonly turnGraceMs: number;
  private readonly lobbySeatGraceMs: number;
  private readonly roomIdleTtlMs: number;
  private readonly cleanupIntervalMs: number;
  private readonly rngInt: (maxExclusive: number) => number;
  private readonly deckSource?: DeckSource;
  private readonly now: () => number;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private closed = false;

  constructor(options: RoomManagerOptions) {
    this.hooks = options.hooks;
    this.store = options.store;
    this.hostTransferMs = options.hostTransferMs ?? 10_000;
    this.turnGraceMs = options.turnGraceMs ?? 90_000;
    this.lobbySeatGraceMs = options.lobbySeatGraceMs ?? 300_000;
    this.roomIdleTtlMs = options.roomIdleTtlMs ?? 2 * 60 * 60 * 1000;
    this.cleanupIntervalMs = options.cleanupIntervalMs ?? 60_000;
    this.rngInt = options.rngInt ?? secureRandomInt;
    this.deckSource = options.deckSource;
    this.now = options.now ?? Date.now;
    this.loadPersistedRooms();
    if (this.cleanupIntervalMs > 0) {
      this.cleanupTimer = setInterval(() => this.sweepIdleRooms(), this.cleanupIntervalMs);
      this.cleanupTimer.unref?.();
    }
  }

  close(): void {
    this.closed = true;
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = null;
    for (const room of this.rooms.values()) this.clearAllTimers(room);
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  private loadPersistedRooms(): void {
    let persisted: PersistedRoom[] = [];
    try {
      persisted = this.store.loadRooms();
    } catch (error) {
      console.error('[roomManager] Failed to load persisted rooms:', error);
      return;
    }
    for (const entry of persisted) {
      const room = this.hydrateRoom(entry);
      if (!room) continue;
      this.rooms.set(room.code, room);
      for (const player of room.players) {
        if (player) this.guestIndex.set(player.guestId, room.code);
      }
    }
    // After a restart every socket is gone. Re-arm timers so reconnecting
    // players get their documented grace windows.
    for (const room of this.rooms.values()) {
      for (const player of room.players) {
        if (!player) continue;
        if (room.phase === 'lobby') this.scheduleLobbyRemoval(room, player.seat);
      }
      this.scheduleHostTransferIfNeeded(room);
      this.scheduleTurnGraceIfNeeded(room);
    }
  }

  private hydrateRoom(entry: PersistedRoom): InternalRoom | null {
    try {
      const raw = entry.state as Record<string, unknown>;
      if (!raw || raw.schema !== SNAPSHOT_SCHEMA || !isRoomCode(entry.code)) return null;
      const data = raw.room as InternalRoom;
      const validPhases: RoomPhase[] = ['lobby', 'active', 'finished'];
      if (!data || !validPhases.includes(data.phase)) return null;
      if (!Array.isArray(data.players) || data.players.length !== SEAT_COUNT) return null;
      const players = data.players.map((p) =>
        p ? { ...p, connected: false, ready: Boolean(p.ready) } : null,
      );
      const room: InternalRoom = {
        code: data.code,
        createdAt: data.createdAt,
        lastActivityAt: data.lastActivityAt,
        phase: data.phase,
        hostSeat: data.hostSeat,
        settings: data.settings,
        players,
        scores: data.scores,
        roundWins: data.roundWins,
        roundsPlayed: data.roundsPlayed,
        round: data.round ?? null,
        lastRound: data.lastRound ?? null,
        history: Array.isArray(data.history) ? data.history : [],
        matchResult: data.matchResult ?? null,
        chat: Array.isArray(data.chat) ? data.chat.slice(-CHAT_HISTORY_LIMIT) : [],
        version: data.version ?? 1,
        lastMove: data.lastMove ?? null,
        moveSeq: data.moveSeq ?? 0,
        timers: createTimers(),
        actionCache: new Map(),
      };
      if (!room.players.some(Boolean)) return null;
      if (!room.players[room.hostSeat]) {
        const next = room.players.findIndex(Boolean);
        if (next === -1) return null;
        room.hostSeat = next as Seat;
      }
      return room;
    } catch (error) {
      console.error(`[roomManager] Could not hydrate room ${entry.code}:`, error);
      return null;
    }
  }

  private snapshot(room: InternalRoom): unknown {
    const { timers: _t, actionCache: _a, ...rest } = room;
    return { schema: SNAPSHOT_SCHEMA, room: rest };
  }

  private persist(room: InternalRoom): void {
    try {
      this.store.saveRoom(room.code, this.snapshot(room), this.now());
    } catch (error) {
      console.error(`[roomManager] Failed to persist room ${room.code}:`, error);
    }
  }

  private recordMatch(room: InternalRoom): void {
    if (!room.matchResult) return;
    const ranking = room.matchResult.ranking;
    const record: MatchRecord = {
      id: newId('m'),
      code: room.code,
      finishedAt: room.matchResult.endedAt,
      winnerSeat: room.matchResult.winnerSeat,
      winnerName: room.players[room.matchResult.winnerSeat]?.name ?? 'Player',
      reason: room.matchResult.reason,
      roundsPlayed: room.roundsPlayed,
      settings: { ...room.settings },
      players: ranking.map((r) => ({
        seat: r.seat,
        name: room.players[r.seat]?.name ?? 'Player',
        score: r.score,
        roundWins: r.roundWins,
        rank: r.rank,
      })),
    };
    try {
      this.store.recordMatch(record);
    } catch (error) {
      console.error(`[roomManager] Failed to record match for ${room.code}:`, error);
    }
  }

  // -------------------------------------------------------------------------
  // Utility helpers
  // -------------------------------------------------------------------------

  private touch(room: InternalRoom): void {
    room.version += 1;
    room.lastActivityAt = this.now();
  }

  private commit(room: InternalRoom): void {
    this.persist(room);
    this.hooks.broadcastRoom(room);
  }

  private pushSystem(room: InternalRoom, event: SystemChatEvent): void {
    let enriched: SystemChatEvent;
    if (event.type === 'match-started') {
      enriched = event;
    } else {
      const name = event.name ?? room.players[event.seat]?.name;
      enriched = name ? { ...event, name } : event;
    }
    room.chat.push({ id: newId('s'), kind: 'system', event: enriched, at: this.now() });
    if (room.chat.length > CHAT_HISTORY_LIMIT) {
      room.chat.splice(0, room.chat.length - CHAT_HISTORY_LIMIT);
    }
  }

  private pushChat(room: InternalRoom, message: ChatMessage): void {
    room.chat.push(message);
    if (room.chat.length > CHAT_HISTORY_LIMIT) {
      room.chat.splice(0, room.chat.length - CHAT_HISTORY_LIMIT);
    }
  }

  private findEntry(guestId: string): { room: InternalRoom; player: InternalPlayer } | null {
    const code = this.guestIndex.get(guestId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) {
      this.guestIndex.delete(guestId);
      return null;
    }
    const player = room.players.find((p) => p?.guestId === guestId) ?? null;
    if (!player) {
      this.guestIndex.delete(guestId);
      return null;
    }
    return { room, player };
  }

  private requireEntry(guestId: string): { room: InternalRoom; player: InternalPlayer } {
    const entry = this.findEntry(guestId);
    if (!entry) throw new ActionError('NOT_IN_ROOM');
    return entry;
  }

  private requireHost(entry: { room: InternalRoom; player: InternalPlayer }): void {
    if (entry.room.hostSeat !== entry.player.seat) throw new ActionError('NOT_HOST');
  }

  private cacheAction(room: InternalRoom, key: string, data: unknown): void {
    room.actionCache.set(key, { data, at: this.now() });
    if (room.actionCache.size > MAX_ACTION_CACHE) {
      const oldest = room.actionCache.keys().next().value as string | undefined;
      if (oldest !== undefined) room.actionCache.delete(oldest);
    }
  }

  private runAction<T>(
    fn: (entry: { room: InternalRoom; player: InternalPlayer }) => T,
    guestId: string,
    actionId: string | undefined,
  ): AckResult<T> {
    let entry: { room: InternalRoom; player: InternalPlayer };
    try {
      entry = this.requireEntry(guestId);
    } catch (error) {
      if (error instanceof ActionError) return fail<T>(error.code);
      return fail<T>('INTERNAL');
    }
    const cacheKey = actionId ? `${guestId}:${actionId}` : null;
    if (cacheKey) {
      const cached = entry.room.actionCache.get(cacheKey);
      if (cached) return ok(cached.data as T);
    }
    try {
      const data = fn(entry);
      if (cacheKey) this.cacheAction(entry.room, cacheKey, data);
      return ok(data);
    } catch (error) {
      if (error instanceof ActionError) return fail<T>(error.code);
      if (error instanceof GameRuleError) {
        return fail<T>(error.code, error.message);
      }
      console.error('[roomManager] Unexpected action error:', error);
      return fail<T>('INTERNAL');
    }
  }

  // -------------------------------------------------------------------------
  // Timers: host transfer, lobby seat grace, disconnected turn forfeit
  // -------------------------------------------------------------------------

  private clearAllTimers(room: InternalRoom): void {
    this.clearTurnTimer(room);
    this.clearHostTransfer(room);
    for (const timer of room.timers.lobbyRemoval.values()) clearTimeout(timer);
    room.timers.lobbyRemoval.clear();
  }

  private clearLobbyTimers(room: InternalRoom): void {
    for (const timer of room.timers.lobbyRemoval.values()) clearTimeout(timer);
    room.timers.lobbyRemoval.clear();
  }

  private clearTurnTimer(room: InternalRoom): void {
    if (room.timers.turn) clearTimeout(room.timers.turn);
    room.timers.turn = null;
    room.timers.turnDeadlineAt = null;
    room.timers.turnKey = null;
  }

  private clearHostTransfer(room: InternalRoom): void {
    if (room.timers.hostTransfer) clearTimeout(room.timers.hostTransfer);
    room.timers.hostTransfer = null;
  }

  private pickNextConnected(room: InternalRoom, fromSeat: Seat): Seat | null {
    for (let offset = 1; offset < SEAT_COUNT; offset++) {
      const seat = ((fromSeat + offset) % SEAT_COUNT) as Seat;
      const player = room.players[seat];
      if (player && player.connected) return seat;
    }
    return null;
  }

  private pickNextPresent(room: InternalRoom, fromSeat: Seat): Seat | null {
    for (let offset = 1; offset < SEAT_COUNT; offset++) {
      const seat = ((fromSeat + offset) % SEAT_COUNT) as Seat;
      if (room.players[seat]) return seat;
    }
    return null;
  }

  private scheduleHostTransferIfNeeded(room: InternalRoom): void {
    if (this.closed) return;
    const host = room.players[room.hostSeat];
    if (!host || host.connected) {
      this.clearHostTransfer(room);
      return;
    }
    if (room.timers.hostTransfer) return;
    if (this.pickNextConnected(room, room.hostSeat) === null) return;
    if (this.hostTransferMs <= 0) {
      this.transferHostToNextConnected(room);
      return;
    }
    room.timers.hostTransfer = setTimeout(() => {
      room.timers.hostTransfer = null;
      if (this.closed || this.rooms.get(room.code) !== room) return;
      const currentHost = room.players[room.hostSeat];
      if (!currentHost || currentHost.connected) return;
      this.transferHostToNextConnected(room);
    }, this.hostTransferMs);
    room.timers.hostTransfer.unref?.();
  }

  private transferHostToNextConnected(room: InternalRoom): void {
    const next = this.pickNextConnected(room, room.hostSeat);
    if (next === null || next === room.hostSeat) return;
    room.hostSeat = next;
    this.pushSystem(room, { type: 'host-changed', seat: next });
    this.touch(room);
    this.commit(room);
  }

  private scheduleLobbyRemoval(room: InternalRoom, seat: Seat): void {
    if (this.closed || room.phase !== 'lobby') return;
    if (room.timers.lobbyRemoval.has(seat)) return;
    const player = room.players[seat];
    if (!player || player.connected) return;
    const timer = setTimeout(() => {
      room.timers.lobbyRemoval.delete(seat);
      if (this.closed || this.rooms.get(room.code) !== room || room.phase !== 'lobby') return;
      const current = room.players[seat];
      if (!current || current.connected) return;
      this.removeSeatInternal(room, seat, {
        systemEvent: { type: 'left', seat },
        kickReason: 'room-closed',
      });
    }, this.lobbySeatGraceMs);
    timer.unref?.();
    room.timers.lobbyRemoval.set(seat, timer);
  }

  private cancelLobbyRemoval(room: InternalRoom, seat: Seat): void {
    const timer = room.timers.lobbyRemoval.get(seat);
    if (timer) {
      clearTimeout(timer);
      room.timers.lobbyRemoval.delete(seat);
    }
  }

  private scheduleTurnGraceIfNeeded(room: InternalRoom): void {
    if (this.closed) return;
    if (room.phase !== 'active' || !room.round || room.round.phase === 'round-over' || room.matchResult) {
      this.clearTurnTimer(room);
      return;
    }
    const current = room.players[room.round.turnSeat];
    if (!current || current.connected) {
      this.clearTurnTimer(room);
      return;
    }
    const key = `${room.round.roundNumber}:${room.round.moveCount}:${room.round.turnSeat}`;
    if (room.timers.turn && room.timers.turnKey === key) return;
    this.clearTurnTimer(room);
    const seat = room.round.turnSeat;
    room.timers.turnKey = key;
    room.timers.turnDeadlineAt = this.now() + this.turnGraceMs;
    const timer = setTimeout(() => {
      room.timers.turn = null;
      room.timers.turnDeadlineAt = null;
      room.timers.turnKey = null;
      if (this.closed || this.rooms.get(room.code) !== room) return;
      if (room.phase !== 'active' || !room.round || room.round.phase === 'round-over') return;
      const currentPlayer = room.players[room.round.turnSeat];
      if (!currentPlayer || currentPlayer.connected) return;
      this.finishAbandoned(room, room.round.turnSeat);
    }, this.turnGraceMs);
    timer.unref?.();
    room.timers.turn = timer;
  }

  private withPlayerNames(room: InternalRoom, result: MatchResult): MatchResult {
    return {
      ...result,
      ranking: result.ranking.map((entry) => ({
        ...entry,
        name: entry.name ?? room.players[entry.seat]?.name ?? 'Player',
      })),
    };
  }

  private finishAbandoned(room: InternalRoom, forfeitedSeat: Seat): void {
    if (room.phase !== 'active' || room.matchResult) return;
    this.clearTurnTimer(room);
    const endedAt = this.now();
    room.matchResult = this.withPlayerNames(
      room,
      buildMatchResult({
        scores: room.scores,
        roundWins: room.roundWins,
        reason: 'abandoned',
        endedAt,
        forfeitedSeat,
      }),
    );
    room.phase = 'finished';
    this.pushSystem(room, { type: 'match-abandoned', seat: forfeitedSeat });
    this.recordMatch(room);
    this.scheduleHostTransferIfNeeded(room);
    this.touch(room);
    this.commit(room);
    this.hooks.statsChanged();
  }

  private sweepIdleRooms(): void {
    if (this.closed) return;
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      const anyConnected = room.players.some((p) => p?.connected);
      if (!anyConnected && now - room.lastActivityAt > this.roomIdleTtlMs) {
        this.deleteRoomInternal(room, 'room-closed');
      }
    }
  }

  private deleteRoomInternal(room: InternalRoom, reason: 'removed' | 'room-closed'): void {
    this.clearAllTimers(room);
    for (const player of room.players) {
      if (!player) continue;
      this.guestIndex.delete(player.guestId);
      this.hooks.kickGuest(player.guestId, room.code, reason, player.seat);
    }
    this.rooms.delete(room.code);
    try {
      this.store.deleteRoom(room.code);
    } catch (error) {
      console.error(`[roomManager] Failed to delete room ${room.code}:`, error);
    }
    this.hooks.statsChanged();
  }

  // -------------------------------------------------------------------------
  // Presence lifecycle (called by the socket layer)
  // -------------------------------------------------------------------------

  onGuestConnected(guestId: string): void {
    const entry = this.findEntry(guestId);
    if (!entry) return;
    const { room, player } = entry;
    if (player.connected) return;
    player.connected = true;
    this.cancelLobbyRemoval(room, player.seat);
    if (room.hostSeat === player.seat) this.clearHostTransfer(room);
    this.pushSystem(room, { type: 'reconnected', seat: player.seat });
    this.scheduleHostTransferIfNeeded(room);
    this.scheduleTurnGraceIfNeeded(room);
    this.touch(room);
    this.commit(room);
  }

  onGuestDisconnected(guestId: string): void {
    const entry = this.findEntry(guestId);
    if (!entry) return;
    const { room, player } = entry;
    if (!player.connected) return;
    player.connected = false;
    this.pushSystem(room, { type: 'disconnected', seat: player.seat });
    if (room.phase === 'lobby') this.scheduleLobbyRemoval(room, player.seat);
    this.scheduleHostTransferIfNeeded(room);
    this.scheduleTurnGraceIfNeeded(room);
    this.touch(room);
    this.commit(room);
  }

  // -------------------------------------------------------------------------
  // Seat removal helpers
  // -------------------------------------------------------------------------

  private removeSeatInternal(
    room: InternalRoom,
    seat: Seat,
    options: {
      systemEvent?: SystemChatEvent;
      kickReason?: 'removed' | 'room-closed';
      broadcast?: boolean;
      persist?: boolean;
    } = {},
  ): InternalPlayer | null {
    const player = room.players[seat];
    if (!player) return null;
    if (room.timers.lobbyRemoval.has(seat)) {
      clearTimeout(room.timers.lobbyRemoval.get(seat)!);
      room.timers.lobbyRemoval.delete(seat);
    }
    room.players[seat] = null;
    this.guestIndex.delete(player.guestId);

    const remaining = room.players.filter((p): p is InternalPlayer => p !== null);
    if (remaining.length === 0) {
      this.deleteRoomInternal(room, 'room-closed');
      return player;
    }

    if (room.hostSeat === seat) {
      const nextHost = this.pickNextConnected(room, seat) ?? this.pickNextPresent(room, seat);
      if (nextHost !== null) {
        room.hostSeat = nextHost;
        this.pushSystem(room, { type: 'host-changed', seat: nextHost });
      }
    }

    if (
      !options.systemEvent ||
      options.systemEvent.type === 'joined' ||
      options.systemEvent.type === 'host-changed' ||
      options.systemEvent.type === 'match-started'
    ) {
      // Host changes are pushed explicitly above for accurate ordering.
    } else {
      // The removed player is no longer in room.players; keep their name in the notice.
      this.pushSystem(room, { ...options.systemEvent, name: player.name });
    }

    if (options.kickReason) {
      this.hooks.kickGuest(player.guestId, room.code, options.kickReason, seat);
    }

    this.touch(room);
    this.scheduleHostTransferIfNeeded(room);
    if (options.broadcast !== false) this.commit(room);
    else this.persist(room);
    return player;
  }

  private leaveCurrentRoomOfGuest(guestId: string, allowActive: false): void {
    const entry = this.findEntry(guestId);
    if (!entry) return;
    if (entry.room.phase === 'active' && !allowActive) {
      throw new ActionError('ALREADY_IN_MATCH');
    }
    this.removeSeatInternal(entry.room, entry.player.seat, {
      systemEvent: { type: 'left', seat: entry.player.seat },
    });
  }

  // -------------------------------------------------------------------------
  // Lobby commands
  // -------------------------------------------------------------------------

  createRoom(
    guestId: string,
    payload: { name: unknown; avatarId: unknown; settings?: unknown },
  ): AckResult<{ code: string }> {
    try {
      const name = normalizeName(payload.name);
      if (!name) throw new ActionError('INVALID_NAME');
      const avatarId = normalizeAvatarId(payload.avatarId);
      if (avatarId === null) throw new ActionError('INVALID_AVATAR');
      let settings: MatchSettings = { ...DEFAULT_MATCH_SETTINGS };
      if (payload.settings !== undefined) {
        const parsed = validateMatchSettings(payload.settings);
        if (!parsed.ok) throw new ActionError('INVALID_SETTINGS', parsed.errors.join(' '));
        settings = parsed.value;
      }
      const existing = this.findEntry(guestId);
      if (existing) {
        if (existing.room.phase === 'active') throw new ActionError('ALREADY_IN_MATCH');
        this.leaveCurrentRoomOfGuest(guestId, false);
      }

      let code: string | null = null;
      for (let attempt = 0; attempt < 40; attempt++) {
        let candidate = ROOM_CODE_PREFIX;
        for (let i = 0; i < 4; i++) {
          candidate += ROOM_CODE_ALPHABET[this.rngInt(ROOM_CODE_ALPHABET.length)]!;
        }
        if (!this.rooms.has(candidate)) {
          code = candidate;
          break;
        }
      }
      if (!code) throw new ActionError('INTERNAL', 'Could not allocate a room code. Please try again.');

      const now = this.now();
      const room: InternalRoom = {
        code,
        createdAt: now,
        lastActivityAt: now,
        phase: 'lobby',
        hostSeat: 0,
        settings,
        players: [
          { guestId, seat: 0, name, avatarId, connected: true, ready: false, joinedAt: now },
          null,
          null,
          null,
        ],
        scores: [settings.startingPoints, settings.startingPoints, settings.startingPoints, settings.startingPoints],
        roundWins: [0, 0, 0, 0],
        roundsPlayed: 0,
        round: null,
        lastRound: null,
        history: [],
        matchResult: null,
        chat: [],
        version: 1,
        lastMove: null,
        moveSeq: 0,
        timers: createTimers(),
        actionCache: new Map(),
      };
      this.rooms.set(code, room);
      this.guestIndex.set(guestId, code);
      this.persist(room);
      this.hooks.statsChanged();
      this.commit(room);
      return ok({ code });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] createRoom failed:', error);
      return fail('INTERNAL');
    }
  }

  joinRoom(
    guestId: string,
    payload: { code: unknown; name: unknown; avatarId: unknown },
  ): AckResult<{ code: string }> {
    try {
      const code = typeof payload.code === 'string' ? normalizeRoomCode(payload.code) : null;
      if (!code) throw new ActionError('ROOM_NOT_FOUND');
      const room = this.rooms.get(code);
      if (!room) throw new ActionError('ROOM_NOT_FOUND');

      const existing = room.players.find((p) => p?.guestId === guestId);
      if (existing) {
        // Re-joining the same room is idempotent; profile changes use room:updateProfile.
        return ok({ code });
      }
      const name = normalizeName(payload.name);
      if (!name) throw new ActionError('INVALID_NAME');
      const avatarId = normalizeAvatarId(payload.avatarId);
      if (avatarId === null) throw new ActionError('INVALID_AVATAR');

      const other = this.findEntry(guestId);
      if (other) {
        if (other.room.phase === 'active') throw new ActionError('ALREADY_IN_MATCH');
        this.removeSeatInternal(other.room, other.player.seat, {
          systemEvent: { type: 'left', seat: other.player.seat },
        });
      }

      // The room reference may have been untouched by leaving another room.
      if (room.phase === 'active') throw new ActionError('ROOM_IN_PROGRESS');
      if (room.phase === 'finished') throw new ActionError('ROOM_FINISHED');
      const occupied = room.players.filter((p): p is InternalPlayer => p !== null);
      if (occupied.some((p) => namesEqual(p.name, name))) throw new ActionError('NAME_TAKEN');
      if (occupied.length >= MAX_PLAYERS) throw new ActionError('ROOM_FULL');
      const freeSeat = room.players.findIndex((p) => p === null);
      if (freeSeat === -1) throw new ActionError('ROOM_FULL');

      const now = this.now();
      const player: InternalPlayer = {
        guestId,
        seat: freeSeat as Seat,
        name,
        avatarId,
        connected: true,
        ready: false,
        joinedAt: now,
      };
      room.players[freeSeat] = player;
      this.guestIndex.set(guestId, code);
      this.pushSystem(room, { type: 'joined', seat: player.seat });
      this.touch(room);
      this.commit(room);
      return ok({ code });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] joinRoom failed:', error);
      return fail('INTERNAL');
    }
  }

  sync(guestId: string): RoomView | null {
    const entry = this.findEntry(guestId);
    if (!entry) return null;
    return serializeRoom(entry.room, entry.player.seat);
  }

  getRoomSummaryForGuest(guestId: string): RoomSummary | null {
    const entry = this.findEntry(guestId);
    if (!entry) return null;
    const players = entry.room.players.filter((p): p is InternalPlayer => p !== null);
    return {
      code: entry.room.code,
      phase: entry.room.phase,
      playerCount: players.length,
      connectedCount: players.filter((p) => p.connected).length,
    };
  }

  setReady(guestId: string, ready: boolean): AckResult<{ ready: boolean }> {
    try {
      const entry = this.requireEntry(guestId);
      if (entry.room.phase !== 'lobby') throw new ActionError('WRONG_PHASE');
      entry.player.ready = Boolean(ready);
      this.touch(entry.room);
      this.commit(entry.room);
      return ok({ ready: entry.player.ready });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] setReady failed:', error);
      return fail('INTERNAL');
    }
  }

  updateProfile(guestId: string, payload: { name: unknown; avatarId: unknown }): AckResult<{ name: string; avatarId: number }> {
    try {
      const entry = this.requireEntry(guestId);
      if (entry.room.phase !== 'lobby') throw new ActionError('WRONG_PHASE');
      const name = normalizeName(payload.name);
      if (!name) throw new ActionError('INVALID_NAME');
      const avatarId = normalizeAvatarId(payload.avatarId);
      if (avatarId === null) throw new ActionError('INVALID_AVATAR');
      const clash = entry.room.players.some(
        (p) => p && p.seat !== entry.player.seat && namesEqual(p.name, name),
      );
      if (clash) throw new ActionError('NAME_TAKEN');
      entry.player.name = name;
      entry.player.avatarId = avatarId;
      this.touch(entry.room);
      this.commit(entry.room);
      return ok({ name, avatarId });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] updateProfile failed:', error);
      return fail('INTERNAL');
    }
  }

  updateSettings(guestId: string, input: unknown): AckResult<{ settings: MatchSettings }> {
    try {
      const entry = this.requireEntry(guestId);
      this.requireHost(entry);
      if (entry.room.phase !== 'lobby') throw new ActionError('WRONG_PHASE');
      const parsed = validateMatchSettings(input);
      if (!parsed.ok) throw new ActionError('INVALID_SETTINGS', parsed.errors.join(' '));
      entry.room.settings = parsed.value;
      // Reflect the new starting score while still in the lobby.
      entry.room.scores = [
        parsed.value.startingPoints,
        parsed.value.startingPoints,
        parsed.value.startingPoints,
        parsed.value.startingPoints,
      ];
      this.touch(entry.room);
      this.commit(entry.room);
      return ok({ settings: parsed.value });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] updateSettings failed:', error);
      return fail('INTERNAL');
    }
  }

  removePlayer(guestId: string, seat: Seat): AckResult<{ seat: Seat }> {
    try {
      const entry = this.requireEntry(guestId);
      this.requireHost(entry);
      if (entry.room.phase !== 'lobby') throw new ActionError('WRONG_PHASE');
      if (seat === entry.player.seat) throw new ActionError('BAD_REQUEST', 'You cannot remove yourself.');
      const target = entry.room.players[seat];
      if (!target) throw new ActionError('BAD_REQUEST', 'That seat is already empty.');
      this.removeSeatInternal(entry.room, seat, {
        systemEvent: { type: 'kicked', seat },
        kickReason: 'removed',
      });
      return ok({ seat });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] removePlayer failed:', error);
      return fail('INTERNAL');
    }
  }

  transferHost(guestId: string, seat: Seat): AckResult<{ seat: Seat }> {
    try {
      const entry = this.requireEntry(guestId);
      this.requireHost(entry);
      const room = entry.room;
      if (seat === room.hostSeat) return ok({ seat });
      const target = room.players[seat];
      if (!target) throw new ActionError('BAD_REQUEST', 'That seat is empty.');
      if (!target.connected) throw new ActionError('BAD_REQUEST', 'That player is not connected.');
      room.hostSeat = seat;
      this.pushSystem(room, { type: 'host-changed', seat });
      this.touch(room);
      this.commit(room);
      return ok({ seat });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] transferHost failed:', error);
      return fail('INTERNAL');
    }
  }

  startMatch(guestId: string, actionId: string): AckResult<{ code: string }> {
    return this.runAction(({ room, player }) => {
      if (room.hostSeat !== player.seat) throw new ActionError('NOT_HOST');
      if (room.phase !== 'lobby') throw new ActionError('WRONG_PHASE');
      const present = room.players.filter((p): p is InternalPlayer => p !== null);
      if (present.length < MAX_PLAYERS) throw new ActionError('NOT_ENOUGH_PLAYERS');
      if (present.some((p) => !p.connected || !p.ready)) throw new ActionError('NOT_READY');

      this.clearLobbyTimers(room);
      this.clearHostTransfer(room);
      this.clearTurnTimer(room);

      const sp = room.settings.startingPoints;
      room.scores = [sp, sp, sp, sp];
      room.roundWins = [0, 0, 0, 0];
      room.roundsPlayed = 0;
      room.history = [];
      room.lastRound = null;
      room.matchResult = null;
      room.lastMove = null;

      const starter = this.rngInt(SEAT_COUNT) as Seat;
      const round = this.createNextRound(room, starter, 1);
      room.round = round;
      room.phase = 'active';
      this.pushSystem(room, { type: 'match-started' });
      room.lastMove = { seq: ++room.moveSeq, kind: 'round-start', seat: starter, at: this.now() };
      this.scheduleTurnGraceIfNeeded(room);
      this.touch(room);
      this.commit(room);
      this.hooks.statsChanged();
      return { code: room.code };
    }, guestId, actionId);
  }

  private createNextRound(room: InternalRoom, starterSeat: Seat, roundNumber: number): RoundState {
    let deck: readonly Tile[] | null = null;
    if (this.deckSource) {
      deck = this.deckSource({
        code: room.code,
        roundNumber,
        starterSeat,
        roundsPlayed: room.roundsPlayed,
      });
    }
    if (!deck) {
      deck = shuffleDeck(buildTileSet(), this.rngInt);
    }
    return createRound({ roundNumber, starterSeat, deck });
  }

  leave(guestId: string, actionId?: string): AckResult<{ left: true }> {
    const entry = this.findEntry(guestId);
    if (!entry) return ok({ left: true });
    const cacheKey = actionId ? `${guestId}:${actionId}` : null;
    if (cacheKey) {
      const cached = entry.room.actionCache.get(cacheKey);
      if (cached) return ok(cached.data as { left: true });
    }
    try {
      const { room, player } = entry;
      if (room.phase === 'active') {
        // Leaving an ongoing match forfeits it immediately: the forfeiter is ranked last.
        this.finishAbandoned(room, player.seat);
        this.removeSeatInternal(room, player.seat, { broadcast: true });
      } else {
        this.removeSeatInternal(room, player.seat, {
          systemEvent: { type: 'left', seat: player.seat },
        });
      }
      if (cacheKey && this.rooms.get(room.code) === room) {
        this.cacheAction(room, cacheKey, { left: true });
      }
      return ok({ left: true });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] leave failed:', error);
      return fail('INTERNAL');
    }
  }

  nextRound(guestId: string, actionId: string): AckResult<{ roundNumber: number }> {
    return this.runAction(({ room, player }) => {
      if (room.hostSeat !== player.seat) throw new ActionError('NOT_HOST');
      if (room.phase !== 'active') throw new ActionError('WRONG_PHASE');
      if (!room.round || room.round.phase !== 'round-over') throw new ActionError('WRONG_PHASE');
      if (room.matchResult) throw new ActionError('WRONG_PHASE');
      const starter = nextSeat(room.round.starterSeat);
      const roundNumber = room.roundsPlayed + 1;
      room.round = this.createNextRound(room, starter, roundNumber);
      room.lastRound = null;
      room.lastMove = { seq: ++room.moveSeq, kind: 'round-start', seat: starter, at: this.now() };
      this.scheduleTurnGraceIfNeeded(room);
      this.touch(room);
      this.commit(room);
      return { roundNumber };
    }, guestId, actionId);
  }

  playAgain(guestId: string, actionId: string): AckResult<{ phase: RoomPhase }> {
    return this.runAction(({ room, player }) => {
      if (room.hostSeat !== player.seat) throw new ActionError('NOT_HOST');
      if (room.phase !== 'finished') throw new ActionError('WRONG_PHASE');
      this.clearAllTimers(room);
      const sp = room.settings.startingPoints;
      room.phase = 'lobby';
      room.round = null;
      room.lastRound = null;
      room.lastMove = null;
      room.matchResult = null;
      room.history = [];
      room.roundsPlayed = 0;
      room.scores = [sp, sp, sp, sp];
      room.roundWins = [0, 0, 0, 0];
      for (const p of room.players) {
        if (p) p.ready = false;
      }
      this.scheduleHostTransferIfNeeded(room);
      this.touch(room);
      this.commit(room);
      this.hooks.statsChanged();
      return { phase: room.phase };
    }, guestId, actionId);
  }

  // -------------------------------------------------------------------------
  // Gameplay commands
  // -------------------------------------------------------------------------

  private requireActiveGame(room: InternalRoom): RoundState {
    if (room.phase !== 'active' || !room.round) throw new ActionError('WRONG_PHASE');
    return room.round;
  }

  draw(guestId: string, actionId: string): AckResult<{ drawn: true }> {
    return this.runAction(({ room, player }) => {
      const round = this.requireActiveGame(room);
      drawFromStock(round, player.seat);
      room.lastMove = { seq: ++room.moveSeq, kind: 'draw', seat: player.seat, at: this.now() };
      this.scheduleTurnGraceIfNeeded(room);
      this.touch(room);
      this.commit(room);
      return { drawn: true as const };
    }, guestId, actionId);
  }

  takeDiscard(guestId: string, actionId: string): AckResult<{ taken: true }> {
    return this.runAction(({ room, player }) => {
      const round = this.requireActiveGame(room);
      const tile = takeDiscard(round, player.seat);
      room.lastMove = {
        seq: ++room.moveSeq,
        kind: 'take-discard',
        seat: player.seat,
        tile,
        at: this.now(),
      };
      this.scheduleTurnGraceIfNeeded(room);
      this.touch(room);
      this.commit(room);
      return { taken: true as const };
    }, guestId, actionId);
  }

  discard(guestId: string, tileId: string, actionId: string): AckResult<{ won: boolean }> {
    return this.runAction(({ room, player }) => {
      const round = this.requireActiveGame(room);
      let won: boolean;
      if (round.phase === 'awaiting-first-discard') {
        won = firstDiscard(round, player.seat, tileId);
      } else {
        won = discardTile(round, player.seat, tileId);
      }
      const discarded = round.discards[round.discards.length - 1]!;
      room.lastMove = {
        seq: ++room.moveSeq,
        kind: 'discard',
        seat: player.seat,
        tile: discarded.tile,
        at: this.now(),
      };
      if (round.phase === 'round-over') {
        this.completeRound(room, round);
      } else {
        this.scheduleTurnGraceIfNeeded(room);
        this.touch(room);
        this.commit(room);
      }
      return { won };
    }, guestId, actionId);
  }

  pass(guestId: string, actionId: string): AckResult<{ ended: true }> {
    return this.runAction(({ room, player }) => {
      const round = this.requireActiveGame(room);
      passEmptyStock(round, player.seat);
      room.lastMove = { seq: ++room.moveSeq, kind: 'pass', seat: player.seat, at: this.now() };
      this.completeRound(room, round);
      return { ended: true as const };
    }, guestId, actionId);
  }

  private completeRound(room: InternalRoom, round: RoundState): void {
    const winInfo: WinInfo | null = round.winInfo;
    const winnerSeat = round.winnerSeat;
    const scored = applyRoundToScore({
      scores: room.scores,
      roundWins: room.roundWins,
      roundsPlayed: room.roundsPlayed,
      winnerSeat,
      winInfo,
      settings: room.settings,
    });
    room.scores = scored.scores;
    room.roundWins = scored.roundWins;
    room.roundsPlayed = scored.roundsPlayed;
    const outcome: RoundOutcome = {
      roundNumber: round.roundNumber,
      kind: winnerSeat !== null ? 'win' : 'draw',
      winnerSeat,
      winInfo,
      penalty: scored.penalty,
      penaltyReason: (scored.penaltyReason as PenaltyBreakdown['reason'] | null) ?? null,
      deltas: scored.deltas,
      scoresAfter: scored.scores,
      matchOver: scored.matchOver,
      matchEndReason:
        scored.matchEndReason === 'score-zero' || scored.matchEndReason === 'round-limit'
          ? scored.matchEndReason
          : null,
      finishedAt: this.now(),
    };
    room.lastRound = outcome;
    room.history.push(outcome);
    if (scored.matchOver) {
      room.matchResult = this.withPlayerNames(
        room,
        buildMatchResult({
          scores: room.scores,
          roundWins: room.roundWins,
          reason: scored.matchEndReason ?? 'score-zero',
          endedAt: outcome.finishedAt,
        }),
      );
      room.phase = 'finished';
      this.clearTurnTimer(room);
      this.recordMatch(room);
      this.scheduleHostTransferIfNeeded(room);
      this.touch(room);
      this.commit(room);
      this.hooks.statsChanged();
    } else {
      this.clearTurnTimer(room);
      this.touch(room);
      this.commit(room);
    }
  }

  // -------------------------------------------------------------------------
  // Chat and reactions
  // -------------------------------------------------------------------------

  sendChat(guestId: string, text: unknown, actionId: string): AckResult<{ sent: true }> {
    return this.runAction(({ room, player }) => {
      const normalized = normalizeChatText(text);
      if ('error' in normalized) throw new ActionError(normalized.error);
      this.pushChat(room, {
        id: newId('c'),
        kind: 'text',
        seat: player.seat,
        name: player.name,
        text: normalized.text,
        at: this.now(),
      });
      this.touch(room);
      this.commit(room);
      return { sent: true as const };
    }, guestId, actionId);
  }

  sendQuick(guestId: string, quickId: QuickChatId, actionId: string): AckResult<{ sent: true }> {
    return this.runAction(({ room, player }) => {
      if (!QUICK_CHAT_IDS.includes(quickId)) throw new ActionError('BAD_REQUEST');
      this.pushChat(room, {
        id: newId('q'),
        kind: 'quick',
        seat: player.seat,
        name: player.name,
        quickId,
        at: this.now(),
      });
      this.touch(room);
      this.commit(room);
      return { sent: true as const };
    }, guestId, actionId);
  }

  sendReaction(guestId: string, emoji: ReactionEmoji, nonce: string): AckResult<{ sent: true }> {
    try {
      const entry = this.requireEntry(guestId);
      if (!REACTION_EMOJIS.includes(emoji)) throw new ActionError('BAD_REQUEST');
      const event: ReactionEvent = {
        id: `${entry.player.seat}-${nonce}`.slice(0, 64),
        seat: entry.player.seat,
        emoji,
        at: this.now(),
      };
      this.hooks.broadcastReaction(entry.room, event);
      return ok({ sent: true as const });
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message);
      console.error('[roomManager] sendReaction failed:', error);
      return fail('INTERNAL');
    }
  }

  // -------------------------------------------------------------------------
  // Stats
  // -------------------------------------------------------------------------

  getRoomCounts(): { activeRooms: number; gamesInProgress: number } {
    let gamesInProgress = 0;
    for (const room of this.rooms.values()) {
      if (room.phase === 'active') gamesInProgress += 1;
    }
    return { activeRooms: this.rooms.size, gamesInProgress };
  }

  /** For tests and health diagnostics: never returns hidden hands. */
  getDiagnostics(): { rooms: number; activeGames: number } {
    const counts = this.getRoomCounts();
    return { rooms: counts.activeRooms, activeGames: counts.gamesInProgress };
  }
}

// ---------------------------------------------------------------------------
// Per-recipient serialization (private hand protection boundary)
// ---------------------------------------------------------------------------

export function serializeRound(room: InternalRoom, seat: Seat): RoundView {
  const round = room.round!;
  const handCounts: [number, number, number, number] = [0, 0, 0, 0];
  for (let s = 0; s < SEAT_COUNT; s++) handCounts[s] = round.hands[s]?.length ?? 0;
  const isRecipientTurn = round.turnSeat === seat;
  return {
    roundNumber: round.roundNumber,
    starterSeat: round.starterSeat,
    turnSeat: round.turnSeat,
    phase: round.phase,
    indicator: round.indicator,
    okey: round.okey,
    hand: round.hands[seat].map((tile) => ({ ...tile })),
    handCounts,
    stockCount: round.stock.length,
    discards: round.discards.map((d) => ({ tile: d.tile, bySeat: d.bySeat, moveNumber: d.moveNumber })),
    drawnTileId: isRecipientTurn ? round.drawnTileId : null,
    drawnFromDiscard: round.phase === 'awaiting-discard' ? round.drawnFromDiscard : false,
    moveCount: round.moveCount,
    winnerSeat: round.winnerSeat,
    winInfo: round.winInfo,
    result: round.result,
    lastMove: room.lastMove,
    turnDeadline:
      room.phase === 'active' && round.phase !== 'round-over' && room.timers.turnDeadlineAt
        ? room.timers.turnDeadlineAt
        : null,
  };
}

export function serializeRoom(room: InternalRoom, seat: Seat): RoomView {
  const players: PublicPlayer[] = [];
  for (let s = 0; s < SEAT_COUNT; s++) {
    const p = room.players[s];
    if (!p) continue;
    players.push({
      seat: p.seat,
      name: p.name,
      avatarId: p.avatarId,
      isHost: room.hostSeat === s,
      connected: p.connected,
      ready: p.ready,
      score: room.scores[s],
      roundWins: room.roundWins[s],
    });
  }
  const match: MatchView = {
    roundsPlayed: room.roundsPlayed,
    scores: [...room.scores] as ScoreTuple,
    roundWins: [...room.roundWins] as ScoreTuple,
    matchResult: room.matchResult,
    history: room.history,
  };
  return {
    code: room.code,
    phase: room.phase,
    hostSeat: room.hostSeat,
    settings: room.settings,
    players,
    youSeat: seat,
    round: room.round ? serializeRound(room, seat) : null,
    match,
    lastRound: room.lastRound,
    chat: room.chat.slice(-CHAT_HISTORY_LIMIT),
    version: room.version,
    createdAt: room.createdAt,
    maxPlayers: MAX_PLAYERS,
  };
}

export function totalOnlineStats(
  onlinePlayers: number,
  counts: { activeRooms: number; gamesInProgress: number },
): OnlineStats {
  return {
    onlinePlayers,
    activeRooms: counts.activeRooms,
    gamesInProgress: counts.gamesInProgress,
  };
}
