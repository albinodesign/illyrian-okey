# ILLYRIAN OKEY

**One Table. Four Players. One Winner.**

A premium, mobile-first, real-time multiplayer implementation of Classic Okey (Düz Okey) with a distinctly Albanian identity. Four friends open ILLYRIAN OKEY on their phones, create or join a private table, and play a complete match in real time through Safari, Chrome or an installed PWA.

Built as a real product: a server-authoritative game engine, an authenticated real-time room system with reconnection, and a touch-first game interface designed for phones from the ground up.

---

## Highlights

- **Real multiplayer rooms** — private `ILLY-XXXX` codes, shareable invitation URLs (`/room/ILLY-XXXX`), manual code entry, native share sheet where supported, copy-to-clipboard fallback.
- **Authentic Classic Okey** — 106 individually identified physical tiles, indicator & Okey with 13→1 wrap, 15/14/14/14 deal, 48-tile stock, wildcard-aware win validation (runs, sets, seven pairs, ambiguous wildcard assignments), false-joker rules, Okey-discard and seven-pairs scoring, configurable match rules.
- **Server-authoritative** — the browser never computes a deal, validates a move or sees another player’s hand. Every action is validated on the server and serialized separately for each recipient.
- **Reconnection that works** — refresh the tab, switch apps or lock the phone and return to the same seat, hand and private rack arrangement. No tile is ever auto-played.
- **Mobile game table** — purpose-built portrait and landscape layouts, physical-feeling ivory tiles, tap-to-select, touch drag-to-reorder, drag-to-discard, color/number sorting, custom ordering persisted per round, safe-area insets, dynamic viewport units, 60 fps-friendly motion.
- **Social** — real-time lobby and table chat, six quick messages, emoji reactions, connection notices, ready states, host controls.
- **Premium visual identity** — original double-headed eagle crest, deep charcoal / burgundy / flag red / antique gold palette, subtle Illyrian geometric ornamentation, bundled Cormorant Garamond + Manrope fonts (no external font CDN at runtime).
- **Bilingual** — English and Shqip, switchable at any time and persisted per device.
- **PWA** — installable manifest, maskable icons, offline fallback, static-only service-worker cache (never caches API, Socket.IO, session or private game state).
- **Durable match state** — active rooms are snapshotted to SQLite after every mutation, so a server restart does not lose an in-progress game; finished matches are recorded too.

---

## Quick start

Requirements: **Node.js ≥ 22.5** (Node 24 LTS recommended — the built-in `node:sqlite` module is stable there), npm 10+.

```bash
npm install
npm run dev
# → http://localhost:3000
```

Open the app on your phone or in a mobile emulator. For phones on the same Wi-Fi network, use your computer's LAN IP (for example `http://192.168.1.20:3000`) — the session cookie and Socket.IO origin checks work on same-host LAN origins. Clipboard works on `localhost` or HTTPS; on plain LAN HTTP the app falls back to the native share sheet/legacy copy path.

### Production

```bash
cp .env.example .env       # set SESSION_SECRET, NEXT_PUBLIC_APP_URL, DATA_DIR, PORT…
npm run build              # builds Next.js + bundles the Node server (dist-server/main.mjs)
npm start                  # serves UI, API and Socket.IO from one process
```

Health check: `GET /api/health` → `{ "status": "ok", ... }`.

### Deploy to the cloud (GitHub → live HTTPS URL)

This app needs **one always-on Node process with WebSocket support**, so Vercel serverless is not suitable. The repository includes ready-made configs for the two easiest hosts:

- **Render (recommended, free tier available):** [Deploy to Render](https://render.com/deploy?repo=https://github.com/albinodesign/illyrian-okey) — sign in with GitHub, approve the Blueprint (`render.yaml`), and Render builds the Dockerfile and gives you an `https://…onrender.com` URL. Free services sleep after ~15 minutes idle and use ephemeral storage, so rooms are lost on sleep/redeploy. For a permanent table: switch to Starter and uncomment the `disk` block in `render.yaml` (`/data` volume).
- **Railway:** create a project from the GitHub repo (`railway.json` is included), add a volume mounted at `/data`, and set `SESSION_SECRET`. Railway runs the Dockerfile with WebSockets and persistent storage.
- **Any VPS / Docker host:** `docker build` + `docker run` with a volume at `/data` (see `docs/DEPLOYMENT.md` for nginx, systemd, backups, TLS and health checks).

After the first deploy, set `NEXT_PUBLIC_APP_URL` to your live HTTPS URL and redeploy so OpenGraph metadata uses the right domain. Invitation links themselves always use the current browser origin, so sharing works immediately.

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for TLS/reverse-proxy configuration, systemd, Docker, backups, environment variables and scaling notes.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server (Next.js dev + Socket.IO through `tsx server/main.ts`, hot reload). |
| `npm run build` | Production Next.js build + esbuild server bundle (`dist-server/main.mjs`). |
| `npm start` | Runs the production server (`NODE_ENV=production`). |
| `npm run typecheck` | Strict TypeScript check of app, server and tests. |
| `npm run test` | Vitest unit + real-socket multiplayer integration suites. |
| `npm run test:unit` | Pure engine tests only. |
| `npm run test:integration` | Real 4-client Socket.IO integration tests against an ephemeral server. |
| `npm run test:e2e` | Builds, generates deterministic test decks and runs Playwright mobile suites (Chromium iPhone/Pixel + WebKit/Safari). |
| `npm run icons` | Regenerates PWA/app icons from the vector crest (`scripts/generate-icons.mjs`). |

---

## Architecture at a glance

```
┌──────────────────────────── Browser (mobile-first PWA) ────────────────────────────┐
│  Next.js App Router · React 19 · Tailwind CSS 4 · Motion                          │
│  Home · Create · Join · Waiting Room · Game Table · Results · Rules · Settings     │
│  Socket.IO client (session cookie)      REST: /api/session, /api/stats, /api/health│
└───────────────────────────────────────┬────────────────────────────────────────────┘
                                        │ HTTP + WebSocket (same origin, HttpOnly cookie)
┌───────────────────────────────────────▼────────────────────────────────────────────┐
│  Node.js custom server (server/)                                                   │
│  auth (HMAC guest sessions) · rate limiting · Zod validation · REST · Socket.IO   │
│  RoomManager: lobby, seats, host powers, chat, reconnection grace, timeout policy  │
│  Pure game engine (src/engine): tiles · deal · turns · solver · scoring            │
│  Persistence: RoomStore → SQLite (room snapshots + match records; Memory for tests)│
└────────────────────────────────────────────────────────────────────────────────────┘
```

The **game engine** (`src/engine`) is pure TypeScript with no framework, network or DOM dependency; the **room manager** (`server/roomManager.ts`) owns match orchestration; the **socket layer** (`server/core.ts`) owns transport, auth and rate limits; the **UI** (`src/app`, `src/components`) is presentation only. Full details: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

### Selected ruleset (Classic 20)

The documented default ruleset mirrors traditional Classic Okey and was verified against published rules (Pagat, Wikipedia, Lite Games). Key points:

- 4 players, 106 physical tiles (two copies of every color 1–13 + two false jokers).
- Indicator is a numbered tile (never a false joker); Okey = next number in the same color, `13 → 1`. The two real Okey tiles are wild. False jokers are **not** wild — they always act strictly as the Okey tile.
- Deal 15/14/14/14; the starter discards first without drawing. A starter whose remaining 14 tiles are already valid wins immediately.
- On turn: draw the top stock tile **or** take the previous player’s latest discard, then discard. A just-taken discard is locked for that turn. Only the latest discard is available.
- Runs: 3+ consecutive tiles of one color. `12-13-1` is valid; `13-1-2` is not. Sets: 3 or 4 tiles of one number in distinct colors. Seven pairs: seven identical pairs (wilds pair with any tile or each other).
- Winning: after discarding the 15th tile, the server validates that the remaining 14 tiles partition completely into runs/sets or seven pairs.
- Scoring (Classic 20): start 20; ordinary win −2, seven pairs −4, real Okey final discard −4 to each opponent. **Bonuses never stack** — the largest applicable penalty applies once. A drawn round (empty stock, player declines the last discard) scores 0.
- Match ends when a player reaches 0 or below (default), after N rounds, or either — host-configurable together with start points and penalties.
- Ties: higher score → more rounds won → lower seat number (deterministic fallback).
- Timeouts: lobby seats held 5 min; host transfers after 10 s; disconnected player on turn gets 90 s before the match ends as abandoned with no auto-moves (forfeiter ranked last).
- Not included: Okey 101, partnerships, single-color doubling, gösterme (indicator twin). See **[docs/RULES.md](docs/RULES.md)** for the complete specification and source notes.

---

## Testing

Latest local run (see **[docs/TESTING.md](docs/TESTING.md)** for the full matrix):

| Suite | Count | Notes |
| --- | --- | --- |
| Unit (Vitest) | 93 tests | Tiles, shuffle, deal, round flow, solver (incl. 500 randomized valid hands + edge cases), scoring, match end conditions. |
| Integration (Vitest, real Socket.IO) | 14 tests | 4 real clients: lobby, URL/code joins, privacy leakage checks, turn sync, duplicates, locked discard, win/score/next round/rematch, 7-pairs, custom match finish, reconnect, host transfer, seat expiry, turn-grace forfeit, SQLite restart recovery, security/rate limits/origin checks. |
| E2E mobile (Playwright) | 14 tests | Mobile Chromium emulation (iPhone 13/SE/Max, Pixel 7) **and** WebKit (iPhone Safari engine): branding/i18n/PWA, real touch drag, drag-to-discard, chat non-obstruction, reactions, reload/reconnect, landscape, results, host controls, join errors. |

Run everything: `npm run test:all` (requires Playwright browsers; `npx playwright install chromium webkit` once).

The E2E suite launches the production server with `ILLYRIAN_TEST_DECK_FILE=tests/e2e/.fixtures/decks.json` so winning hands are deterministic. This hook is inert unless that environment variable is set; production shuffling always uses `crypto.randomInt`.

---

## Project structure

```
src/
  app/                 Next.js routes: /, /create, /join, /room/[code], /rules, /settings, /offline, manifest.ts
  engine/              Pure game engine: types, tiles, solver, round, scoring
  shared/              Settings + Socket.IO/RoomView protocol shared with the client
  components/          Brand, UI primitives, forms, settings, rules, room, game components
  lib/                 i18n (EN/SQ), preferences, sound synth, Socket.IO service, hooks, tile helpers
server/
  core.ts              HTTP API, Socket.IO, auth handshake, rate limits, per-recipient broadcast
  roomManager.ts       Authoritative lobby/game orchestration, timers, idempotency, persistence
  persistence.ts       SQLite + in-memory stores
  auth.ts              HMAC-signed HttpOnly guest sessions
  main.ts              Next.js + custom server entry
tests/
  unit/                Engine tests
  integration/         Real-socket multi-client tests
  e2e/                 Playwright mobile suites (Chromium + WebKit)
docs/                  RULES.md · ARCHITECTURE.md · DEPLOYMENT.md · SECURITY.md · TESTING.md
scripts/               Server bundle, icons, deterministic test decks
public/                Fonts, icons, generated OG image, service worker
```

---

## Privacy & security summary

- Opaque guest ID in an `HttpOnly`, `SameSite=Lax`, HMAC-signed cookie (180 days). No account required; no personal data collected.
- Each player receives a serialized `RoomView` containing only their own hand. Other hands, the stock order and drawn tile identities never leave the server. Verified by integration tests scanning full payloads for other players’ tile IDs and forbidden keys.
- Every action is validated server-side (turn, phase, tile ownership, locked discard, host/phase permissions); commands carry unique action IDs and are idempotent against retries.
- Cryptographically secure shuffling and room codes; collision-checked codes; rate limits for chat, reactions, room actions and API requests; same-origin checks; strict security headers; Zod payload validation; no debug endpoints.
- Service worker caches static assets and a generic offline page only. API, `/socket.io/`, session cookies and private state are never cached.

More: **[docs/SECURITY.md](docs/SECURITY.md)**.

---

## Product decisions & honest limitations

- **Single-node real-time coordination.** Rooms live in the memory of one Node process and are snapshotted to SQLite for restart recovery. PostgreSQL and Redis were evaluated but are not required for this single-instance design; horizontal multi-instance scaling would need a shared room store + pub/sub adapter and is intentionally out of scope (details in `docs/ARCHITECTURE.md` and `docs/DEPLOYMENT.md`). Rate limits and Socket.IO sessions are per-process.
- **SQLite via Node’s built-in driver.** Zero native dependencies; ideal for a single private-table server. Node 22 prints an `ExperimentalWarning` for `node:sqlite`; Node 24 does not. The store sits behind a `RoomStore` interface so another database can be substituted.
- **No real-device lab was available to the automated build.** Automated tests cover iPhone SE, iPhone 13, iPhone 14 Pro Max and Pixel 7 viewports in Chromium plus iPhone 13 in the WebKit/Safari engine, including multi-touch-style drag gestures via CDP. A manual four-phone checklist is provided in `docs/TESTING.md` for final on-device verification of Safari/Chrome quirks, haptics, keyboard behaviour and real network switching.
- **Deliberately one ruleset.** Classic (Düz) Okey only; Okey 101 and house variations are excluded and documented.
- **Guest-only identity.** There are no accounts, friend lists or cross-device profiles; joining again requires the same browser session cookie (or a free seat).

---

## Documentation

- [docs/RULES.md](docs/RULES.md) — complete Classic Okey ruleset, solver semantics, scoring, timeout policy, sources.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, protocol, state model, privacy boundary, data storage, frontend design system.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production configuration, reverse proxy/TLS, systemd, Docker, backups, monitoring, scaling path.
- [docs/SECURITY.md](docs/SECURITY.md) — threat model, controls, verification and residual risks.
- [docs/TESTING.md](docs/TESTING.md) — test strategy, latest results, device matrix, manual four-phone test plan.
