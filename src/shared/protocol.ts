import type {
  DiscardEntry,
  NumberTile,
  RoundPhase,
  RoundState,
  Seat,
  Tile,
  TileFace,
  WinInfo,
} from '../engine/types';
import type { MatchResult, ScoreTuple } from '../engine/scoring';
import type { MatchSettings } from './settings';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAX_PLAYERS = 4;
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 16;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_HISTORY_LIMIT = 60;
export const AVATAR_COUNT = 8;

export const QUICK_CHAT_IDS = [
  'good-luck',
  'bravo',
  'lets-play',
  'one-more-round',
  'wait',
  'gg',
] as const;
export type QuickChatId = (typeof QUICK_CHAT_IDS)[number];

export const REACTION_EMOJIS = ['👏', '🔥', '😂', '😮', '🍀', '❤️'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_PREFIX = 'ILLY-';
export const ROOM_CODE_REGEX = /^ILLY-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

/** Accepts "ILLY-7K92", "illy7k92", "7K92" or a full invitation URL. */
export function normalizeRoomCode(input: string): string | null {
  if (typeof input !== 'string') return null;
  let value = input.trim();
  if (!value) return null;
  const urlMatch = value.match(/\/room\/([A-Za-z0-9-]+)/i);
  if (urlMatch) value = urlMatch[1]!;
  value = value.replace(/\s+/g, '').toUpperCase();
  if (value.startsWith('ILLY')) value = value.slice(4);
  value = value.replace(/^-+/, '');
  if (/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(value)) {
    return `ILLY-${value}`;
  }
  return null;
}

export function isRoomCode(value: string): boolean {
  return ROOM_CODE_REGEX.test(value);
}

// ---------------------------------------------------------------------------
// Room / public state views
// ---------------------------------------------------------------------------

export type RoomPhase = 'lobby' | 'active' | 'finished';

export interface PublicPlayer {
  seat: Seat;
  name: string;
  avatarId: number;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  score: number;
  roundWins: number;
}

export interface PublicDiscard {
  tile: Tile;
  bySeat: Seat;
  moveNumber: number;
}

export type PenaltyReason = 'normal' | 'seven-pairs' | 'okey-discard' | 'seven-pairs+okey-discard';

export interface RoundOutcome {
  roundNumber: number;
  kind: 'win' | 'draw';
  winnerSeat: Seat | null;
  winInfo: WinInfo | null;
  penalty: number;
  penaltyReason: PenaltyReason | null;
  deltas: ScoreTuple;
  scoresAfter: ScoreTuple;
  matchOver: boolean;
  matchEndReason: 'score-zero' | 'round-limit' | null;
  finishedAt: number;
}

export type LastMoveKind = 'draw' | 'take-discard' | 'discard' | 'pass' | 'round-start';

export interface LastMove {
  seq: number;
  kind: LastMoveKind;
  seat: Seat;
  /** Public tile for discards and taken discards. Never includes hidden drawn tiles. */
  tile?: Tile;
  at: number;
}

export interface RoundView {
  roundNumber: number;
  starterSeat: Seat;
  turnSeat: Seat;
  phase: RoundPhase;
  indicator: NumberTile;
  okey: TileFace;
  /** The recipient's own hand only. */
  hand: Tile[];
  /** Public tile count for seats 0–3 (0 when a seat is empty). */
  handCounts: [number, number, number, number];
  stockCount: number;
  discards: PublicDiscard[];
  /** Only present when it belongs to the recipient (never leaks another player's draw). */
  drawnTileId: string | null;
  drawnFromDiscard: boolean;
  moveCount: number;
  winnerSeat: Seat | null;
  winInfo: WinInfo | null;
  result: RoundState['result'];
  lastMove: LastMove | null;
  /** Epoch ms deadline when the current player is disconnected and may forfeit. */
  turnDeadline: number | null;
}

export interface MatchView {
  roundsPlayed: number;
  scores: ScoreTuple;
  roundWins: ScoreTuple;
  matchResult: MatchResult | null;
  history: RoundOutcome[];
}

export interface TextChatMessage {
  id: string;
  kind: 'text';
  seat: Seat;
  name: string;
  text: string;
  at: number;
}

export interface QuickChatMessage {
  id: string;
  kind: 'quick';
  seat: Seat;
  name: string;
  quickId: QuickChatId;
  at: number;
}

export type SystemChatEvent =
  | { type: 'joined'; seat: Seat; name?: string }
  | { type: 'left'; seat: Seat; name?: string }
  | { type: 'disconnected'; seat: Seat; name?: string }
  | { type: 'reconnected'; seat: Seat; name?: string }
  | { type: 'host-changed'; seat: Seat; name?: string }
  | { type: 'kicked'; seat: Seat; name?: string }
  | { type: 'match-abandoned'; seat: Seat; name?: string }
  | { type: 'match-started' };

export interface SystemChatMessage {
  id: string;
  kind: 'system';
  event: SystemChatEvent;
  at: number;
}

export type ChatMessage = TextChatMessage | QuickChatMessage | SystemChatMessage;

export interface RoomView {
  code: string;
  phase: RoomPhase;
  hostSeat: Seat;
  settings: MatchSettings;
  players: PublicPlayer[];
  youSeat: Seat;
  round: RoundView | null;
  match: MatchView;
  lastRound: RoundOutcome | null;
  chat: ChatMessage[];
  version: number;
  createdAt: number;
  maxPlayers: number;
}

export interface ReactionEvent {
  id: string;
  seat: Seat;
  emoji: ReactionEmoji;
  at: number;
}

export interface OnlineStats {
  onlinePlayers: number;
  activeRooms: number;
  gamesInProgress: number;
}

export interface RoomSummary {
  code: string;
  phase: RoomPhase;
  playerCount: number;
  connectedCount: number;
}

// ---------------------------------------------------------------------------
// Socket.IO contracts
// ---------------------------------------------------------------------------

export type AckResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

export type Ack<T = undefined> = (result: AckResult<T>) => void;

export interface RoomCreatePayload {
  name: string;
  avatarId: number;
  settings?: MatchSettings;
}

export interface RoomJoinPayload {
  code: string;
  name: string;
  avatarId: number;
}

export interface RoomSyncPayload {
  code?: string;
}

export interface RoomSyncData {
  room: RoomView | null;
  stats: OnlineStats;
  guestId: string;
}

export interface NameProfilePayload {
  name: string;
  avatarId: number;
}

export interface ActionPayload {
  actionId: string;
}

export interface DiscardPayload extends ActionPayload {
  tileId: string;
}

export interface SeatPayload {
  seat: Seat;
}

export interface SettingsPayload {
  settings: MatchSettings;
}

export interface ClientToServerEvents {
  'room:create': (payload: RoomCreatePayload, ack: Ack<{ code: string }>) => void;
  'room:join': (payload: RoomJoinPayload, ack: Ack<{ code: string }>) => void;
  'room:sync': (payload: RoomSyncPayload | undefined, ack: Ack<RoomSyncData>) => void;
  'room:leave': (payload: ActionPayload | undefined, ack: Ack<{ left: true }>) => void;
  'room:setReady': (payload: { ready: boolean }, ack: Ack<{ ready: boolean }>) => void;
  'room:updateProfile': (payload: NameProfilePayload, ack: Ack<NameProfilePayload>) => void;
  'room:updateSettings': (payload: SettingsPayload, ack: Ack<{ settings: MatchSettings }>) => void;
  'room:removePlayer': (payload: SeatPayload, ack: Ack<{ seat: Seat }>) => void;
  'room:transferHost': (payload: SeatPayload, ack: Ack<{ seat: Seat }>) => void;
  'room:start': (payload: ActionPayload, ack: Ack<{ code: string }>) => void;
  'room:nextRound': (payload: ActionPayload, ack: Ack<{ roundNumber: number }>) => void;
  'room:playAgain': (payload: ActionPayload, ack: Ack<{ phase: RoomPhase }>) => void;
  'game:draw': (payload: ActionPayload, ack: Ack<{ drawn: true }>) => void;
  'game:takeDiscard': (payload: ActionPayload, ack: Ack<{ taken: true }>) => void;
  'game:discard': (payload: DiscardPayload, ack: Ack<{ won: boolean }>) => void;
  'game:pass': (payload: ActionPayload, ack: Ack<{ ended: true }>) => void;
  'chat:send': (payload: { text: string; actionId: string }, ack: Ack<{ sent: true }>) => void;
  'chat:quick': (payload: { quickId: QuickChatId; actionId: string }, ack: Ack<{ sent: true }>) => void;
  'reaction:send': (payload: { emoji: ReactionEmoji; nonce: string }, ack: Ack<{ sent: true }>) => void;
  'stats:get': (ack: Ack<OnlineStats>) => void;
}

export interface ServerToClientEvents {
  'room:state': (view: RoomView) => void;
  'room:kicked': (payload: { code: string; reason: 'removed' | 'room-closed' | 'left'; seat?: Seat }) => void;
  'room:reaction': (payload: ReactionEvent) => void;
  'stats:update': (stats: OnlineStats) => void;
}

export const ERROR_MESSAGES: Record<string, string> = {
  BAD_REQUEST: 'That request could not be understood.',
  INVALID_NAME: 'Please choose a name between 2 and 16 characters.',
  INVALID_AVATAR: 'Please choose a valid avatar.',
  INVALID_SETTINGS: 'Those table rules are not valid.',
  ROOM_NOT_FOUND: 'That table does not exist or has expired.',
  ROOM_FULL: 'That table is already full.',
  ROOM_IN_PROGRESS: 'That table is already playing.',
  ROOM_FINISHED: 'That match has finished.',
  NAME_TAKEN: 'That name is already taken at this table.',
  NOT_IN_ROOM: 'You are not seated at this table.',
  NOT_HOST: 'Only the host can do that.',
  WRONG_PHASE: 'That action is not possible right now.',
  NOT_READY: 'All four players must be connected and ready.',
  NOT_ENOUGH_PLAYERS: 'Four players are needed to start.',
  ALREADY_IN_MATCH: 'You are still seated at an active table. Return to it first.',
  ROUND_OVER: 'This round is over.',
  NOT_YOUR_TURN: 'It is not your turn.',
  STOCK_EMPTY: 'The stock is empty. Take the discard or end the round.',
  DISCARD_NOT_AVAILABLE: 'There is no discard to take.',
  TAKEN_DISCARD_LOCKED: 'You cannot discard the tile you just took. Discard another tile.',
  TILE_NOT_IN_HAND: 'That tile is not in your hand.',
  STOCK_NOT_EMPTY: 'Tiles remain in the stock.',
  RATE_LIMITED: 'You are doing that too quickly. Please wait a moment.',
  SESSION_REQUIRED: 'Your session has expired. Reconnecting…',
  CHAT_TOO_LONG: 'Messages can be up to 200 characters.',
  CHAT_EMPTY: 'Write a message first.',
  INTERNAL: 'Something went wrong. Please try again.',
  TIMEOUT: 'The table did not respond. Reconnecting…',
};
