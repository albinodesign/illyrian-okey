# ILLYRIAN OKEY

**One Table. Your Friends. One Winner.**

A premium, mobile-first, real-time multiplayer implementation of Classic Okey (Düz Okey) with a distinctly Albanian identity. Two, three or four friends open ILLYRIAN OKEY on their phones, create or join a private table, and play a complete match in real time through Safari, Chrome or an installed PWA.

Built as a real product: a server-authoritative game engine, an authenticated real-time room system with reconnection, and a calm, touch-first game table designed for phones from the ground up.

---

## Highlights

- **2, 3 or 4 players** — the host chooses the table size in the lobby (4 Players is the classic default). Capacity, seats, ready checks, deal, stock size, turn order, scoring, ranking, reconnection and rematch all adapt to the configured count; the server never trusts a client-supplied count.
- **Real multiplayer rooms** — private `ILLY-XXXX` codes, shareable invitation URLs (`/room/ILLY-XXXX`), manual code entry, native share sheet where supported, copy-to-clipboard fallback.
- **Authentic Classic Okey** — 106 individually identified physical tiles, indicator & Okey with 13→1 wrap, 15/14/14/14 deal, wildcard-aware win validation (runs, sets, seven pairs, ambiguous wildcard assignments), false-joker rules, Okey-discard and seven-pairs scoring, configurable match rules.
- **Physical game table** — real 27 × 40 mm tile proportions, warm ivory stones with restrained depth, and a dark walnut two-row rack with 12 fixed sockets per row, recessed grooves and retaining lips. Tiles sit on the rack and snap to the invisible grid, never float or overlap. Portrait keeps eight comfortable columns visible with horizontal rack scrolling; landscape keeps both rows and all 12 columns (with empty slots) visible at once, including compact layouts for small phones.
- **Rack organization** — tap to select, touch-drag with smart snap-to-grid: drop on an empty slot to move, on another tile to swap, or between tiles to insert and shift the row. Empty slots are intentional and survive drags, discards, draws and reconnects. Sort by color or number as live views, return to manual order, and use **Groups** to add or close a real gap slot between tiles. The private arrangement persists per room, round and seat even across a refresh; it never changes server game state.
- **Clarity over clutter** — no chat, no reactions, no social widgets. The game screen shows only opponents, turn state, indicator/Okey, stock, discard pile, the rack and the action needed right now. Actionable piles are highlighted with labels; the active player is marked with a TURN badge; your own turn shows a YOUR TURN pill and direct action buttons.
- **Subtle life** — tile fly-in from stock/discard, discard pile entrance, turn-change cue, responsive selection lift, smooth reordering, restrained round-result reveal. Reduced motion is respected everywhere.
- **Reconnection that works** — refresh the tab, switch apps or lock the phone and return to the same seat, hand and private rack arrangement. No tile is ever auto-played.
- **Albanian identity** — authentic public-domain double-headed eagle from the national flag of Albania inside a custom tile-shaped gold crest, deep charcoal / burgundy / flag red / antique gold palette, subtle Illyrian geometric ornamentation, bundled Cormorant Garamond + Manrope fonts.
- **Bilingual** — English and Shqip, switchable at any time and persisted per device.
- **PWA** — installable manifest, maskable icons, offline fallback, static-only service-worker cache (never caches API, Socket.IO, session or private game state).
- **Durable match state** — active rooms are snapshotted to SQLite after every mutation so a server restart does not lose an in-progress game; finished matches are recorded too.

---

## Quick start

Requirements: **Node.js ≥ 22.5** (Node 24 LTS recommended — the built-in `node:sqlite` module is stable there), npm 10+.

```bash
npm install
npm run dev
# → http://localhost:3000
```

For phones on the same Wi-Fi network use your computer's LAN IP (for example `http://192.168.1.20:3000`). Clipboard works on `localhost` or HTTPS; on plain LAN HTTP the app falls back to the native share sheet/legacy copy path.

### Production

```bash
cp .env.example .env       # set SESSION_SECRET, NEXT_PUBLIC_APP_URL, DATA_DIR, PORT…
npm run build              # builds Next.js + bundles the Node server (dist-server/main.mjs)
npm start                  # serves UI, API and Socket.IO from one process
```

Health check: `GET /api/health` → `{ "status": "ok", ... }`.

### Deploy to the cloud (GitHub → live HTTPS URL)

This app needs **one always-on Node process with WebSocket support**, so Vercel serverless is not suitable. The repository includes ready-made configs for the two easiest hosts:

- **Render (recommended, genuinely free):** [Deploy to Render](https://render.com/deploy?repo=https://github.com/albinodesign/illyrian-okey) — sign in with GitHub, approve the Blueprint (`render.yaml`), and Render builds/starts the native Node service and gives you a permanent `https://…onrender.com` URL. No credit card is required. The free instance sleeps after ~15 idle minutes (first visit takes ~30–60 s to wake) and has an ephemeral filesystem. **For a game night:** open the URL once, wait for the lobby, then invite your friends; an active WebSocket keeps the service awake while you play. If everybody leaves for 15+ minutes, the table state is gone — just create a fresh lobby next time. For always-on hosting and persistent history, switch to Starter and use a `/data` disk.
- **Railway:** create a project from the GitHub repo (`railway.json` is included), add a volume mounted at `/data`, and set `SESSION_SECRET`.
- **Any VPS / Docker host:** `docker build` + `docker run` with a volume at `/data` (see `docs/DEPLOYMENT.md` for nginx, systemd, backups, TLS and health checks).
- **Important:** a Cloudflare Quick Tunnel (`cloudflared tunnel --url …`) is **not hosting** — it only forwards traffic while your Mac is awake and the process runs. That is why the old `trycloudflare.com` link dies after a day/sleep. Use Render (free) for a permanent URL.

After the first deploy, set `NEXT_PUBLIC_APP_URL` to your live HTTPS URL and redeploy so OpenGraph metadata uses the right domain.

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for reverse-proxy configuration, systemd, Docker, backups, environment variables and scaling notes.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server (Next.js dev + Socket.IO through `tsx server/main.ts`). |
| `npm run build` | Production Next.js build + esbuild server bundle (`dist-server/main.mjs`). |
| `npm start` | Runs the production server (`NODE_ENV=production`). |
| `npm run typecheck` | Strict TypeScript check of app, server and tests. |
| `npm run test` | Vitest unit + real-socket multiplayer integration suites. |
| `npm run test:unit` | Pure engine tests only. |
| `npm run test:integration` | Real multi-client Socket.IO tests against an ephemeral server. |
| `npm run test:e2e` | Builds, generates deterministic test decks and runs Playwright mobile suites (Chromium iPhone/Pixel + WebKit/Safari). |
| `npm run icons` | Regenerates PWA/app icons and OG image from the authentic eagle crest. |

---

## Architecture at a glance

```
┌──────────────────────────── Browser (mobile-first PWA) ────────────────────────────┐
│  Next.js App Router · React 19 · Tailwind CSS 4 · Motion                          │
│  Home · Create (2/3/4 players) · Join · Waiting Room · Game Table · Results       │
│  Socket.IO client (session cookie)      REST: /api/session, /api/stats, /api/health│
└───────────────────────────────────────┬────────────────────────────────────────────┘
                                        │ HTTP + WebSocket (same origin, HttpOnly cookie)
┌───────────────────────────────────────▼────────────────────────────────────────────┐
│  Node.js custom server (server/)                                                   │
│  auth (HMAC guest sessions) · rate limiting · Zod validation · REST · Socket.IO   │
│  RoomManager: lobby, seats, host powers, reconnection grace, timeout policy         │
│  Pure game engine (src/engine): tiles · deal · turns · solver · scoring (2–4 P)    │
│  Persistence: RoomStore → SQLite (room snapshots + match records; Memory for tests)│
└────────────────────────────────────────────────────────────────────────────────────┘
```

The **game engine** (`src/engine`) is pure TypeScript with no framework, network or DOM dependency; the **room manager** (`server/roomManager.ts`) owns match orchestration; the **socket layer** (`server/core.ts`) owns transport, auth and rate limits; the **UI** (`src/app`, `src/components`) is presentation only. Full details: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

### Selected ruleset (Classic 20, 2–4 players)

Verified against published Classic Okey rules (Pagat, Wikipedia, Lite Games, Beni Tanı). Key points:

- 4 colors × numbers 1–13 × 2 copies + 2 false jokers = 106 physical tiles.
- Indicator is a numbered tile (never a false joker); Okey = next number in the same color, `13 → 1`. The two real Okey tiles are wild. False jokers are **not** wild — they always act strictly as the Okey tile.
- **Tables of 2, 3 or 4 players** share the same hand structure: the starter receives 15 tiles, every other active player 14. The remaining tiles form the stock (48 for 4 players, 62 for 3, 76 for 2). Turns cycle through the active seats; you may take only the previous active player’s latest discard; scoring charges every other active player. This coherent adaptation is documented in `docs/RULES.md`.
- The starter discards first without drawing. A starter whose remaining 14 tiles are already valid wins immediately.
- On turn: draw the top stock tile **or** take the previous player’s latest discard, then discard. A just-taken discard is locked for that turn.
- Runs: 3+ consecutive tiles of one color. `12-13-1` is valid; `13-1-2` is not. Sets: 3 or 4 tiles of one number in distinct colors. Seven pairs: seven identical pairs (wilds pair with any tile or each other).
- Winning: after discarding the 15th tile, the server validates that the remaining 14 tiles partition completely into runs/sets or seven pairs.
- Scoring (Classic 20): start 20; ordinary win −2, seven pairs −4, real Okey final discard −4 to each opponent. **Bonuses never stack** — the largest applicable penalty applies once. A drawn round scores 0.
- Match ends at zero or below (default), after N rounds, or either — host-configurable with start points and penalties. Changing rules in the lobby resets ready states.
- Ties: higher score → more rounds won → lower seat number. Abandoned matches rank the forfeiter last.
- Timeouts: lobby seats held 5 min; host transfers after 10 s; disconnected player on turn gets 90 s before the match ends as abandoned with no auto-moves.
- Not included: Okey 101, partnerships, single-color doubling, gösterme. See **[docs/RULES.md](docs/RULES.md)**.

---

## Testing

Latest local run (details and device matrix in **[docs/TESTING.md](docs/TESTING.md)**):

| Suite | Count | Notes |
| --- | --- | --- |
| Unit (Vitest) | 127 tests | Tiles, shuffle, 2/3/4-player deals, round flow, solver (incl. 500 randomized valid hands + edge cases), scoring/ranking for 2–4 players, match end conditions, plus the 2 × 12 rack grid model (snap intents, moves, swaps, insert/shift, gaps, geometry). |
| Integration (Vitest, real Socket.IO) | 18 tests | 4 real clients: lobby, URL/code joins, privacy leakage checks, turn sync, duplicates, locked discard, wins/scores/rotations/rematch, **complete 2- and 3-player matches**, lobby player-count changes, reconnect, host transfer, seat expiry, forfeit, SQLite restart, security/origin checks. |
| E2E mobile (Playwright) | 19 tests | Mobile Chromium (iPhone 13/SE/Max, Pixel 7) **and** WebKit (iPhone Safari): 2P/3P/4P complete matches, physical two-row smart-snap rack across phone sizes, move/swap/insert/cross-row/gap/group/sort/reconnect, rotation, touch drag-to-discard win, results, host controls, join errors, i18n, PWA + safe-area simulation. |

Run everything: `npm run test:all` (requires Playwright browsers; `npx playwright install chromium webkit` once).

The E2E suite launches the production server with `ILLYRIAN_TEST_DECK_FILE=tests/e2e/.fixtures/decks.json` so winning hands are deterministic. This hook is inert unless that environment variable is set; production shuffling always uses `crypto.randomInt`.

---

## Project structure

```
src/
  app/                 Next.js routes: /, /create, /join, /room/[code], /rules, /settings, /offline, manifest.ts
  engine/              Pure game engine: types, tiles, solver, round, scoring (variable player counts)
  shared/              Settings + Socket.IO/RoomView protocol shared with the client
  components/
    brand/             Authentic eagle crest (eaglePaths.json, public domain), ornaments
    game/              Tile, TileRack (two-row snap grid, wooden shelves, groups), CenterTable, OpponentChip, Results
    room/              RoomClient, RoomGate, WaitingRoom, GameScreen
    settings/          MatchRules, PlayerCountSelector, RulesEditorSheet, SettingsPanel
    rules/             Quick rules + full illustrated rules
    ui/                Avatars, Sheet/ConfirmDialog, ProfileFields, Chrome
    providers/         AppProvider (prefs, socket, sound, haptics, PWA)
  lib/                 i18n (EN/SQ), tileMetrics (27×40), rackGrid model, useRackOrder, sound, socket, hooks, ui helpers
server/
  core.ts              HTTP API, Socket.IO, auth handshake, rate limits, per-recipient broadcast
  roomManager.ts       Authoritative lobby/game orchestration, timers, idempotency, persistence
  persistence.ts       SQLite + in-memory stores
  auth.ts              HMAC-signed HttpOnly guest sessions
  main.ts              Next.js + custom server entry
tests/
  unit/                Engine tests (incl. engine-multi-table.test.ts)
  integration/         Real-socket multi-client tests (incl. player-counts.test.ts)
  e2e/                 Playwright mobile suites (Chromium + WebKit)
docs/                  RULES.md · ARCHITECTURE.md · DEPLOYMENT.md · SECURITY.md · TESTING.md
scripts/               Server bundle, icon/OG generation, deterministic test decks
public/                Fonts, icons, generated OG image, service worker
```

---

## Asset licensing & attribution

- **Double-headed eagle:** from the *Flag of Albania* (public domain, Wikimedia Commons — https://commons.wikimedia.org/wiki/File:Flag_of_Albania.svg). Flag artwork by Sadik Kaceli, based on the Albanian coat of arms. Stored in `src/components/brand/eaglePaths.json`; recoloured in antique gold and placed in an original tile-shaped crest designed for ILLYRIAN OKEY. Public domain, no attribution required; credited here and in `docs/ARCHITECTURE.md`.
- **Fonts:** Cormorant Garamond and Manrope (SIL Open Font License), self-hosted in `public/fonts`.
- **Icons:** UI glyphs from Lucide (ISC License); app/PWA icons and OG image are generated from the crest above (`npm run icons`).
- **Everything else** (logo crest container, tiles, rack, ornaments, sounds) is original work for this project.

---

## Privacy & security summary

- Opaque guest ID in an `HttpOnly`, `SameSite=Lax`, HMAC-signed cookie (180 days). No account required; no personal data collected.
- Each player receives a serialized `RoomView` containing only their own hand. Other hands, stock order and drawn tile identities never leave the server. Verified by integration tests scanning full payloads.
- Every action is validated server-side (turn, phase, tile ownership, locked discard, host/phase permissions, configured player count); commands carry unique action IDs and are idempotent against retries.
- Cryptographically secure shuffling and room codes; rate limits for socket events, room actions and API requests; same-origin checks; strict security headers; Zod payload validation; no debug endpoints.
- Service worker caches static assets and a generic offline page only. API, `/socket.io/`, session cookies and private state are never cached.

More: **[docs/SECURITY.md](docs/SECURITY.md)**.

---

## Product decisions & honest limitations

- **Single-node real-time coordination.** Rooms live in the memory of one Node process and are snapshotted to SQLite for restart recovery. PostgreSQL and Redis are not required for this single-instance design; horizontal multi-instance scaling would need a shared room store + pub/sub adapter and is intentionally out of scope.
- **SQLite via Node’s built-in driver.** Zero native dependencies; Node 22 prints an `ExperimentalWarning` for `node:sqlite`, Node 24 does not. Hidden behind a `RoomStore` interface.
- **No real-device lab was available.** Automated tests cover iPhone SE, iPhone 13, iPhone 14 Pro Max and Pixel 7 viewports in Chromium plus iPhone 13 in the WebKit/Safari engine, including real touch drags via CDP. A manual four-phone checklist is in `docs/TESTING.md`.
- **Deliberately one ruleset.** Classic (Düz) Okey for 2–4 players; Okey 101 and house variations are excluded and documented.
- **Guest-only identity.** No accounts, friend lists or cross-device profiles; rejoining requires the same browser cookie (or a free seat).
- **No chat/social features** by product decision: the game screen is dedicated to Okey. Invitations, player identity and table settings remain.

---

## Documentation

- [docs/RULES.md](docs/RULES.md) — complete Classic Okey ruleset, 2/3/4-player adaptation, solver semantics, scoring, timeout policy, sources.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, protocol, state model, privacy boundary, frontend tile/rack system, asset credits.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production configuration, reverse proxy/TLS, systemd, Docker, Render/Railway, backups, monitoring, scaling path.
- [docs/SECURITY.md](docs/SECURITY.md) — threat model, controls, verification and residual risks.
- [docs/TESTING.md](docs/TESTING.md) — test strategy, latest results, device matrix, manual four-phone test plan.
