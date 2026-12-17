# Architecture

## 1. Overview

ILLYRIAN OKEY is a single-deployable, real-time multiplayer web game. One Node.js process serves the Next.js frontend, REST endpoints and Socket.IO on the same origin and port. Room state lives in memory with SQLite snapshots for restart recovery.

```
Browser (Next.js App Router, React 19, client components)
   │  fetch /api/session, /api/stats, /api/health
   │  Socket.IO (polling → WebSocket upgrade), cookie-authenticated
   ▼
server/core.ts  ── HTTP API, Socket.IO, auth handshake, origin checks, rate limits, targeted broadcasts
   │
   ├── server/roomManager.ts ── lobby, host powers, player-count management, timers, idempotency, match orchestration
   │        │
   │        ├── src/engine/*  ── pure Classic Okey engine (tiles, deal, turns, solver, scoring)
   │        └── server/persistence.ts ── RoomStore: SqliteStore (production) / MemoryStore (tests)
   │
   └── Next.js request handler ── pages, static assets, PWA manifest, service worker
```

The engine and room manager never import React, Next.js or Socket.IO types. The frontend imports only types and pure presentation helpers from the engine; it never runs rules logic or receives hidden state.

## 2. Technology choices

| Layer | Choice | Why |
| --- | --- | --- |
| UI | Next.js 15 (App Router), React 19, TypeScript strict, Tailwind CSS 4, Motion 12 | Mature mobile web stack, file-system routing for `/room/[code]`, easy PWA manifest/metadata, small per-route bundles (177–214 kB first load JS), excellent touch/animation control. |
| Realtime | Socket.IO 4 (server + client) | Automatic reconnection/backoff, heartbeats, ack callbacks with timeouts, namespace-free single endpoint, polling fallback before WebSocket upgrade (useful on restrictive mobile networks). |
| Server | Node.js `http` + custom server + `tsx` (dev) / esbuild bundle (prod) | One process serves UI, API and WebSockets; no reverse-proxy requirement for local/LAN. |
| Validation | Zod 4 at the socket boundary + explicit semantic validators | Reject malformed payloads early; semantic errors return stable codes mapped to localized messages. |
| Persistence | Node built-in `node:sqlite` (`DatabaseSync`), WAL mode | Zero native dependencies; durable room snapshots and match history for a single-node deployment. Behind a `RoomStore` interface. |
| Tests | Vitest 3, Playwright 1.66 (Chromium + WebKit) | Fast pure engine tests, real-socket integration tests in the same process, real production-build mobile E2E in two browser engines. |

**Why not PostgreSQL/Redis?** The brief lists them “where persistent data is necessary” and “when required”. This product is deliberately a single-instance real-time server: rooms fit comfortably in memory, snapshots survive process restarts in SQLite, and Socket.IO serves all clients from one process. Redis would only be needed for multi-instance fan-out and a shared room store; adding it without that would add failure modes without benefit. PostgreSQL would be a drop-in behind `RoomStore` if multi-node analytics/history became a requirement. The trade-off is documented in `DEPLOYMENT.md`.

## 3. Repository map

```
src/engine/
  types.ts       Seat, Tile, RoundState, WinInfo, GameRuleError
  tiles.ts       buildTileSet, shuffleTiles, dealRound, Okey face computation
  solver.ts      exhaustive wildcard-aware partition validator (runs/sets/seven pairs)
  round.ts       createRound, firstDiscard, drawFromStock, takeDiscard, discardTile, passEmptyStock
  scoring.ts     computePenalty, applyRoundToScore, isMatchOverAfterRound, buildMatchResult
src/shared/
  settings.ts    MatchSettings, defaults, limits, validateMatchSettings
  protocol.ts    RoomView/RoundView/LastMove types, Socket.IO event maps, error codes, constants
src/lib/
  i18n.ts        EN/SQ dictionary (~300 keys) + error-code mapping
  preferences.ts localStorage preferences/profile
  sound.ts       lazy WebAudio synthesizer (no audio assets)
  socket.ts      singleton Socket.IO client with session bootstrap, ack timeouts, reconnect
  hooks.ts       media queries, ResizeObserver measurements, countdown, copy, scroll lock
  ui.ts          tile presentation helpers, formatting, clipboard/share fallbacks
  useRackOrder.ts per-round manual/sorted rack ordering + persistence
src/components/  brand, ui primitives, forms, settings, rules, room, game components
src/app/         routes: /, /create, /join, /room/[code], /rules, /settings, /offline, manifest.ts
server/
  main.ts        Next.js + core bootstrap, graceful shutdown, E2E deck hook
  core.ts        HTTP server, REST, Socket.IO auth/handlers/rate limits, broadcast hooks
  roomManager.ts internal Room/Player state, commands, timers, serialization
  auth.ts        HMAC session tokens, cookie parsing/issue
  persistence.ts SqliteStore / MemoryStore
  rateLimit.ts   token-bucket limiters
  text.ts        Unicode-safe display-name normalization
tests/unit, tests/integration, tests/e2e
```

## 4. Game engine

- **`buildTileSet()`** creates 106 objects with stable physical IDs. The deck is immutable data; `shuffleTiles` returns a new Fisher–Yates permutation validated against the supplied random source.
- **`dealRound(deck, starterSeat)`** picks the first numbered tile as indicator, removes it, deals contiguously 15/14/14/14 from the starter, returns 48-tile stock.
- **`RoundState`** is a plain serializable object (hands, stock, discards, indicator, okey, turn/phase, drawn tile, result). The room manager keeps it in memory and snapshots it.
- Engine actions mutate a `RoundState` and throw `GameRuleError` with stable codes: `ROUND_OVER`, `NOT_YOUR_TURN`, `WRONG_PHASE`, `STOCK_EMPTY`, `DISCARD_NOT_AVAILABLE`, `TAKEN_DISCARD_LOCKED`, `TILE_NOT_IN_HAND`, `STOCK_NOT_EMPTY`, `INVALID_DECK`.
- **Solver** is described in `RULES.md` §6. It is exact, deterministic and independent of UI.

## 5. Room manager (`server/roomManager.ts`)

### Internal model

```ts
InternalRoom {
  code, createdAt, lastActivityAt, phase: 'lobby' | 'active' | 'finished',
  hostSeat, settings, players: (InternalPlayer|null)[4],
  scores, roundWins, roundsPlayed, round: RoundState|null,
  lastRound: RoundOutcome|null, history: RoundOutcome[], matchResult: MatchResult|null,
  version, lastMove, moveSeq,
  timers { turn, turnDeadlineAt, turnKey, hostTransfer, lobbyRemoval },
  actionCache
}
InternalPlayer { guestId, seat, name, avatarId, connected, ready, joinedAt }
```

Indexes: `rooms: Map<code, InternalRoom>`, `guestIndex: Map<guestId, code>`. In `core.ts`, `guestSockets: Map<guestId, Set<socketId>>` maps guests to live sockets (multiple tabs supported).

### Commands

| Domain | Commands |
| --- | --- |
| Lobby | `room:create`, `room:join`, `room:sync`, `room:leave`, `room:setReady`, `room:updateProfile`, `room:updateSettings`, `room:removePlayer`, `room:transferHost`, `room:start`, `room:nextRound`, `room:playAgain` |
| Gameplay | `game:draw`, `game:takeDiscard`, `game:discard`, `game:pass` |
| Stats | `stats:get` |

Every command returns a typed ack `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. Mutating state commands take a client-generated `actionId`; the room keeps a bounded cache keyed by `guestId:actionId`, so a retried command (lost ack, double tap, flaky network) returns the original result without re-applying. Success ordering: mutate → bump `version`/`lastActivity` → persist snapshot → broadcast personalized views → ack.

### Round lifecycle

1. `room:start` checks host, lobby phase, and that **all `settings.playerCount` active seats are present, connected and ready**. Scores reset to `startingPoints` (array length = playerCount); random starter among active seats via secure RNG; round 1 created with `playerCount`; phase `active`; fresh GameScreen keyed by round.
2. Gameplay commands validate membership, active phase, engine rules. `discard`/`pass` that end the round call `completeRound` → `applyRoundToScore` → construct `RoundOutcome` with penalty, deltas, scoresAfter, matchOver, matchEndReason.
3. If the match is over: enrich `MatchResult` with names, set phase `finished`, clear turn timer, record `MatchRecord`, broadcast. Otherwise phase stays `active` with `round.phase = 'round-over'` and `lastRound` drives the Round Results overlay.
4. `room:nextRound` (host, active, round-over, match not over): starter rotates `(starter + 1) mod playerCount`, round number = `roundsPlayed + 1`, new deal, `lastRound = null`.
5. `room:playAgain` (host, finished): resets scores/history/ready flags and returns the room to `lobby`.

### Timers

All timers are stored per room and `.unref()`ed; cleared on room deletion, phase transitions and `close()`. Timers are re-armed from persisted snapshots after a restart.

- **Turn grace**: armed when it is the turn of a disconnected player during an active, non-finished round. `turnDeadline` (epoch ms) is included in `RoundView` so clients show a live countdown. When it fires, `finishAbandoned(room, seat)` ends the match as abandoned.
- **Host transfer**: armed when the host is disconnected and at least one other player is connected. Fires after `hostTransferMs` and promotes the next connected active seat (cycling only within `settings.playerCount`).
- **Lobby seat removal**: armed for each disconnected player while `phase === 'lobby'`; fires after `lobbySeatGraceMs`, removes the seat and transfers host if needed.
- **Idle sweep**: interval deletes rooms with no connected players older than `roomIdleTtlMs`.

### Leaving and removal

- Removing a seat clears membership indexes, deletes guest→room mapping, fixes host ownership (next connected, else next present within the active seats), and deletes the room when empty. Players joining are placed in the lowest free seat below `settings.playerCount`; `ROOM_FULL` applies once that count is reached.
- Leaving during `active` calls `finishAbandoned` first (recording the result with the leaver ranked last), then removes the seat. Remaining players see the finished match result.
- Hosts can remove other players only in `lobby`; `transferHost` requires a present connected target.

## 6. Privacy boundary — per-recipient serialization

`serializeRoom(room, seat)` produces the only object ever sent to a client. For each recipient:

- `round.hand` = **that seat's tiles only**.
- `round.handCounts` = public counts for every active seat (array length = `playerCount`).
- `round.stockCount` = number only; stock order and drawn tile identities never sent.
- `round.drawnTileId` is non-null **only when it is the recipient's turn**; other clients receive `null`.
- `round.drawnFromDiscard` is public only during `awaiting-discard` (everyone saw the discard leave the pile).
- `winInfo` (winning groups, final discard) is included only after a win, when it is intentionally revealed to everyone.
- No `guestId`, socket IDs, internal player records, timers, action cache, deck or stock keys are serialized. Integration tests recursively scan payloads for forbidden keys and every other player's physical tile IDs.

## 7. Socket layer & realtime transport (`server/core.ts`)

- Socket.IO path `/socket.io`, `serveClient: false`, ping interval 10 s / timeout 15 s by default, 16 kB max buffer, connection timeout 15 s.
- **Handshake auth middleware** verifies the HMAC-signed `illyrian_session` cookie (`guestId.exp.signature`, 180 days). Missing/invalid → `connect_error` with `SESSION_REQUIRED`.
- **Origin check** (`allowRequest` + `/api`): allows requests with no `Origin` (native/tests) or whose parsed host equals the request Host / `x-forwarded-host`; optional `ALLOWED_ORIGINS` allowlist (origin check only — no CORS response headers are emitted, the browser app is same-origin).
- **Event wrapper** (`onEvent`): token-bucket rate limit per guest (50 burst / 8 per second), Zod payload parse, consistent error acks, exception guard.
- **Targeted broadcasts**: `broadcastRoom(room)` loops over present players, looks up their live sockets and emits `room:state` serialized individually for that player's seat. Multiple tabs for the same guest get the same seat view. `stats:update` is debounced 25 ms.
- **Presence lifecycle**: first socket for a guest → `manager.onGuestConnected(guestId)`; last socket closed → `onGuestDisconnected(guestId)`. Disconnecting schedules timers (lobby seat grace, host transfer, disconnected-turn grace); the client reconnects with Socket.IO backoff and calls `room:sync`.
- **Stats**: `onlinePlayers` = distinct guests with ≥1 live socket; `activeRooms` = rooms in memory; `gamesInProgress` = rooms in `active` phase. Exposed through `/api/stats`, `stats:update`, and `stats:get`; home page displays it live.

## 8. Protocol summary

Client → server (all typed in `src/shared/protocol.ts`):

- `room:create { name, avatarId, settings? }`
- `room:join { code, name, avatarId }`
- `room:sync { code? }` → `{ room, stats, guestId }`
- `room:leave { actionId? }`, `room:setReady { ready }`, `room:updateProfile { name, avatarId }`, `room:updateSettings { settings }`, `room:removePlayer { seat }`, `room:transferHost { seat }`
- `room:start`, `room:nextRound`, `room:playAgain` `{ actionId }`
- `game:draw`, `game:takeDiscard`, `game:pass` `{ actionId }`, `game:discard { tileId, actionId }`
- `stats:get`

Server → client:

- `room:state (RoomView)` — full versioned snapshot personalized per recipient. Clients ignore snapshots with a lower `version` than the one already shown.
- `room:kicked { code, reason: 'removed' | 'room-closed' | 'left', seat? }`
- `stats:update (OnlineStats)`

Full snapshots (rather than deltas) keep reconnection and multi-tab logic simple and robust: any missed message is repaired by the next snapshot or `room:sync`.

### REST endpoints

| Method & path | Purpose |
| --- | --- |
| `GET /api/session` | Creates/validates guest session cookie; returns `{ guestId, room }`; never returns room internals. |
| `GET /api/me/room` | Summary `{ code, phase, playerCount, connectedCount }` or `null` for the home “seat waiting” banner. |
| `GET /api/stats` | `{ onlinePlayers, activeRooms, gamesInProgress }` |
| `GET /api/health` | Health/readiness JSON (`status`, `service`, `version`, `uptimeSec`, `rooms`, `activeGames`). |

All API/HTML responses carry `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, and `Content-Security-Policy: frame-ancestors 'none'`.

## 9. Persistence

- `RoomStore` interface: `loadRooms`, `saveRoom`, `deleteRoom`, `recordMatch`, `countMatches`, `close`.
- `SqliteStore`: tables `rooms(code PRIMARY KEY, state JSON, updated_at)` and `matches(id, code, finished_at, winner_name, payload JSON)`. WAL mode, `synchronous=NORMAL`.
- Snapshots (`schema: 1`) contain the internal room minus timers/action cache. On boot, `RoomManager.loadPersistedRooms()` hydrates rooms, marks all players disconnected, rebuilds indexes and re-arms host-transfer/turn-grace/lobby-seat timers. The next connection from each guest reconnects their seat and gets a full state snapshot.
- `MatchRecord` includes room code, finish time, winner, reason, rounds played, settings and final ranking.
- `MemoryStore` is used by integration tests and as a safe fallback in development if SQLite cannot open.

## 10. Frontend architecture

- **AppProvider** (`src/components/providers/AppProvider.tsx`): preferences/profile hydration, i18n translator, Socket.IO connection lifecycle (connect, status, stats, reconnect on `online`/`visibilitychange`), toasts, WebAudio/haptics helpers, reduced-motion `MotionConfig`, PWA install prompt capture and production-only service-worker registration.
- **Routing**: `/` home; `/create`; `/join`; `/room/[code]`; `/rules`; `/settings`; `/offline`; `manifest.ts`. `/room/[code]` normalizes the code (`normalizeRoomCode` accepts `ILLY-7K92`, lowercase, spaces or a full invite URL) and renders `RoomClient` or an invalid-invitation screen.
- **RoomClient**: attaches `room:state` and `room:kicked` listeners before calling `room:sync`; re-syncs on every socket `connect` (including reconnects). Version guard discards stale snapshots. If no membership exists for the target code, `InviteGate` collects name/emblem and calls `room:join`; if the guest is seated in another room, its summary is shown with return link. Phase routing: `lobby → WaitingRoom`, `active/finished → GameScreen` keyed by `room:roundNumber` so per-round UI state resets naturally while match state stays on the server.
- **WaitingRoom**: invite panel (copy code, copy link, Web Share fallback), seat cards adapting to 2 / 3 / 4 players with host/ready/offline badges, profile sheet, seat actions (make host/remove) with confirm dialogs, rules editor sheet (host writable / guest read-only, including player count with lower-bound protection), ready control, start button (host) with live requirement hint based on `settings.playerCount`.
- **GameScreen** (no chat, no reactions, no social widgets):
  - Layout is one CSS grid driven by `data-orientation` and `data-count` (2/3/4). **4 players:** left = previous, across = opposite, right = next. **3 players:** left/right only, no across. **2 players:** one opponent across and a wider centered table. The top bar contains only menu, round number and rules.
  - `CenterTable`: indicator & Okey tiles with labels, stacked stock pile with count, discard pile with top tile (also the drag-drop target). No redundant status line: actionable piles pulse gently and show a `DRAW` / `TAKE` call-to-action; the discard pile shows a dashed drop target whenever discarding is legal and a solid highlighted target once a tile is selected. The empty discard slot avoids nested dashed borders.
  - `OpponentChip`: avatar, name, tile count, score, turn pill with pulsing dot (text + color, never color alone), offline pill with countdown in the action bar.
  - `rackGrid` (`src/lib/rackGrid.ts`): pure 2 × 12 logical rack model with fixed slot coordinates and tile identities. Empty slots are valid persisted positions. `defaultLayout` deals a clean 8+7 or 7+7 two-row start; `mergeSlots` reconciles an arrangement with the authoritative hand while preserving gaps and placing incoming tiles after the rightmost occupied slot (upper row first); `resolveDropIntent` maps a pointer to the nearest slot and classifies move / swap / insert; `applyDrop` performs move, swap, or insertion with left/right shifting into free capacity; `toggleGapBefore` opens/closes a real gap slot; `computeRackGeometry` derives tile size, shelf/board geometry and compact short-landscape layouts.
  - `useRackOrder` (`src/lib/useRackOrder.ts`): per-room/round/seat `localStorage` persistence (v3) of sort mode and the manual slot map. Color/number sorts are live views over the same hand; dragging captures the current view into manual mode. Discards and new draws reconcile through `mergeSlots`, so gaps and surviving tile positions persist across draws, discards, reconnects and rotations. Nothing here mutates or trusts authoritative game state beyond tile IDs.
  - `TileRack`: measures the scrolling viewport with `ResizeObserver` and the window height with a viewport hook, then renders two wooden `.rack-shelf` bands with inset `.rack-slot` sockets and front retaining lips behind/over the tiles. Tiles are absolutely positioned in the logical grid via Motion springs; selected tiles lift above the lip (z-index 9), unselected tiles tuck behind it. Pointer events implement tap selection, touch drag with a portal ghost, live target-slot highlight (gold for move, crimson/gold ring for swap, caret + slot ring for insert), haptic cues and discard-drop when the drag is over the discard pile and legal. Auto-scroll during drag and one-time minimal reveal of a newly drawn off-screen tile keep portrait columns accessible. **Groups mode** renders `+ / −` handles between consecutive occupied tiles in each row; tapping toggles a real empty gap slot, and a full row reports the localized limit. Entry animations come from the stock/discard direction with reduced-motion support. Keyboard activation and arrow-key focus movement work on every tile.
  - Own row: avatar, name, score (or a gold `YOUR TURN` pill while it is your turn), and a compact toolbar — Color, Number, Manual and Groups. Labels collapse to accessible icon buttons on widths below 380 px; Groups stays icon-only with a clear aria-label/title.
  - `ActionBar`: animated contextual row. On your draw turn: Draw tile (with stock count) + Take discard (with mini top-discard tile); when stock is empty: Take discard + End round. On your discard turn: hint area (tile name/locked warning) + Discard tile, or Done in Groups mode. On opponents’ turns: a single calm strip reading `Waiting for <name>…` or `<name> disconnected · m:ss`. No reaction or chat buttons.
  - Results: `RoundResultsOverlay` and `MatchResultsOverlay` use a fixed scroll area with a sticky footer so the primary next-step action is always reachable. Staggered winning-group entrance, wildcard substitution notes, final discard, dynamic score rows (2/3/4), ranking with names/scores, host/guest controls.
- **Motion & reduced motion**: Motion 12 with `MotionConfig reducedMotion`, CSS `[data-motion="reduced"]` overrides, `prefers-reduced-motion` respected; setting can be System / Full / Reduced.
- **PWA**: `app/manifest.ts` (standalone, any orientation, any + maskable icons, shortcuts), icons generated from the crest, `public/sw.js` caches `/offline`, manifest, icons and fonts, serves hashed `/_next/static/*` cache-first; never caches `/api/*`, `/socket.io/*`, HTML responses or personal data.
- **Design system & brand asset**: deep charcoal `#0d0b0a`, graphite panels, burgundy glow, flag red `#d0202e`, antique gold `#c9a45c` / soft `#e6cc93`, warm ivory tiles; Cormorant Garamond display + Manrope UI bundled as latin/latin-ext WOFF2 in `public/fonts`. **Logo:** the double-headed eagle is the authentic public-domain eagle from the *Flag of Albania* (Wikimedia Commons, artwork by Sadik Kaceli based on the Albanian coat of arms), stored in `src/components/brand/eaglePaths.json` and rendered in antique gold inside an original custom tile-shaped crest (`Logo.tsx`). App icons and OG image are generated from the same crest (`npm run icons`). Tiles use the 27 × 40 mm proportions (`src/lib/tileMetrics.ts`), restrained bevels/edge depth, color + corner-shape pips, a refined gold wild badge, and the authentic eagle glyph on false jokers. The two-row wooden rack uses a warm dark-walnut/graphite gradient with recessed shelf bands and sockets, wood-grain lines and raised retaining lips; each row holds 12 logical slots.

## 11. Key trade-offs

1. **Full personalized snapshots vs. deltas** — slightly more bytes per update (a few kB); eliminates desync classes and makes reconnection trivial. A 4-player private table is low-frequency and low-bandwidth.
2. **In-memory rooms + SQLite snapshots vs. Redis/Postgres** — simpler, fast, one process, survives restarts. Not horizontally scalable; see `DEPLOYMENT.md`.
3. **Next.js custom server vs. separate frontend/backend** — one origin, one port, no CORS complexity, simpler cookies and WebSockets. The trade-off is deployment coupling (build step bundles Next + Node server).
4. **No client-side rule prediction** — every move waits for the server ack/broadcast; on normal mobile latency this is imperceptible and guarantees correctness.
5. **Deterministic QA deck env hook** — `ILLYRIAN_TEST_DECK_FILE` only in `server/main.ts`; absent in production, documented and excluded from `.env.example` defaults.
