# Security & Fair Play

This document describes the threat model, implemented controls, how they are verified, and residual risks. The design treats every browser as untrusted.

## 1. Threat model

| Threat | Mitigation |
| --- | --- |
| Player inspects network/DOM to see opponents’ tiles or stock order | Per-recipient serialization; hidden data never leaves the server. Full payload scans in integration tests. |
| Forged game actions (out of turn, wrong tiles, double draw, discarding locked tile, acting in wrong phase) | Server-authoritative engine throws typed `GameRuleError`; socket handlers never accept client game state. |
| Non-host uses host powers (start, kick, transfer, settings) or non-member acts in a room | Membership resolved from signed session cookie → `guestIndex`; host checks on every privileged command; no guest IDs accepted from clients. |
| Duplicate/replayed commands from retries, double taps or flaky mobile networks | Client-generated `actionId`; bounded per-room idempotency cache keyed by `guestId:actionId` returns the original result without re-applying. |
| Predictable room codes / unauthorized entry by guessing codes | 32-symbol unambiguous alphabet → 32⁴ ≈ 1,048,576 codes, collision-checked with CSPRNG; authorization is session-bound (membership + signed cookie), not code-only. Host can remove strangers in lobby; codes expire with idle room sweep. |
| Rigged shuffling | Server Fisher–Yates with `crypto.randomInt`; deck/indicator/deal never computed on client. |
| Session hijacking / tampering | Opaque random UUID guest ID inside HMAC-SHA256 signed token (`timingSafeEqual`), `HttpOnly`, `SameSite=Lax`, `Path=/`, 180-day expiry, `Secure` under TLS (`COOKIE_SECURE=auto`/`true`). |
| Cross-site WebSocket hijacking / CSRF | Same-origin checks: `Origin` host must equal request `Host`/`x-forwarded-host` (or `ALLOWED_ORIGINS`). Browsers cannot read responses cross-origin; no state-changing non-GET REST endpoints exist. `SameSite=Lax` cookie. |
| Chat/reaction spam, flooding actions | Token buckets per guest: chat 5 burst (~0.8/s refill), quick chat 5, reactions 4 (~0.5/s), room create/join 12 (~0.15/s), socket events 50 burst / 8 per second; API limiters per IP. |
| Malformed / oversized payloads | Zod schemas at socket boundary, explicit type/length checks in `server/text.ts`, Socket.IO `maxHttpBufferSize = 16 kB`, connection/event timeouts, ack error codes. |
| XSS via names/chat | Names and chat are normalized (Unicode NFC, control/bidi override chars stripped, length limits) and rendered as React text nodes; no `dangerouslySetInnerHTML`. HTML/script payloads are stored and shown inertly. |
| Clickjacking / MIME sniffing | `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` disabling camera/mic/geolocation/payment, `Cross-Origin-Opener-Policy: same-origin`. |
| Sensitive data in offline/PWA caches | Service worker only caches static assets and a generic `/offline` page. `/api/*`, `/socket.io/*` and navigation HTML are never stored; guest identity lives in an HttpOnly cookie (not accessible to JS). |
| Info leaks in logs / debug endpoints | No debug endpoints; logs contain room codes and error text, not hands or stock. `/api/health` exposes only uptime/counters; `/api/stats` only aggregates. |
| Denial of service via connection/room churn | Idle room sweep, lobby seat expiry, connection timeouts, bounded chat history (60), bounded action cache (300/room), bounded reaction buffer client-side, per-IP API/session limiters. |
| Rule disputes / “client said I won” | Winning validation is fully server-side and exact; client has no declare-win command. |

## 2. Session & guest identity

1. Browser calls `GET /api/session`. If no valid cookie exists, the server creates `crypto.randomUUID()` guest ID and sets `illyrian_session=<guestId>.<exp>.<hmac>` (HttpOnly, SameSite=Lax, Secure under HTTPS, 180 days).
2. Socket.IO handshake middleware verifies the same cookie (`verifySessionToken`) before accepting the connection. Invalid/missing → `connect_error` message `SESSION_REQUIRED`; the client refreshes the session and retries once.
3. A guest is mapped to at most one room (`guestIndex`). Reconnecting with the same cookie restores the seat, hand and turn. Multiple tabs share the guest identity; each gets the same per-seat view.
4. No passwords, emails, phone numbers or OAuth are collected. Local preferences/profile name/avatar and rack order live in `localStorage` only.

**Secret management:** `SESSION_SECRET` (≥ 32 chars) should be injected in production. If absent, the server generates one on first boot and stores it at `DATA_DIR/.session-secret` with mode `0600` (single-node convenience) and logs a warning.

## 3. Authorization matrix

| Action | Who may perform it | Server check |
| --- | --- | --- |
| create / join lobby | Any guest not currently in an active match | Existing lobby/finished membership auto-leaves; active match → `ALREADY_IN_MATCH`; phase/full/name checks. |
| `room:sync` | Seated member | Returns only their own serialized view; otherwise `null`. |
| setReady / updateProfile | Seated member in `lobby` | Phase check; name uniqueness (case-insensitive); avatar range. |
| updateSettings / start / removePlayer / transferHost | Host (transfer/remove rules vary) | `hostSeat === player.seat`; phase checks; settings range validation; cannot remove self/empty seat; transfer target must be present and connected. |
| nextRound | Host in `active` round-over with match not over | Phase/result checks. |
| playAgain | Host in `finished` | Resets scores/ready flags, reopens lobby. |
| draw / takeDiscard / discard / pass | Seated player, active round, current turn | Engine validates phase, turn, stock, top-discard ownership (`bySeat === previous`), tile ownership, locked discard; pass only when stock empty. |
| chat / quick / reactions | Seated member (any room phase) | Rate limits, text normalization/limits, enum whitelists for quick IDs and emoji, nonce regex. |
| leave active match | Seated member | Treated as forfeit: abandoned match recorded, seat removed. Lobby/finished leave just frees the seat. |

## 4. Anti-cheat / fair play

- **Hidden information boundary:** `serializeRoom(room, seat)` is the sole outbound serializer. Hidden fields never enter JSON: other hands, stock array/order, others’ drawn tile IDs, guest IDs, socket IDs, action cache or deck. `drawnTileId` is included only for the recipient during their own turn.
- **Reveal only on win:** winner’s 14 tiles/final discard are exposed publicly only after server validation. Losers’ hands stay private.
- **No client-side rules:** the browser computes no legal moves or outcomes. UI state is derived strictly from server snapshots.
- **Action idempotency:** `runAction` caches successful results per guest/action ID. Retrying a discard/start with the same ID never applies twice; a different ID hits normal turn/phase validation and is rejected.
- **Versioned snapshots:** clients ignore snapshots with a lower `version` than already displayed; server increments version on every mutation.
- **Randomness:** `crypto.randomInt` drives Fisher–Yates, room codes and first starter. The test-only RNG/deck seams are constructor options / `ILLYRIAN_TEST_DECK_FILE`, never reachable from client input or HTTP endpoints.

## 5. Input validation & text handling

- Display names: Unicode NFC, control/zero-width/bidi-override characters removed, whitespace collapsed, 2–16 code points, must contain a letter or number; uniqueness per room case-insensitively.
- Chat: NFC, control chars stripped, whitespace collapsed, 1–200 code points, single line.
- Avatars: integer 0–7 (`AVATAR_COUNT`), quick IDs and reaction emoji whitelisted by enums/arrays.
- Settings: integer range/step checks in shared `validateMatchSettings` (server re-validates even though UI steppers constrain).
- Tile IDs / action IDs / nonces: length and character-regex validated by Zod before reaching the manager.
- Unknown JSON fields are stripped by Zod objects; client-supplied `seat`, `phase`, `tile` or score fields are ignored.

## 6. Evidence in automated tests

`tests/integration/security.test.ts`, `multiplayer.test.ts`, `resilience.test.ts` verify, among others:

- Unauthenticated socket → `SESSION_REQUIRED`; forged cookie rejected; cross-origin handshake rejected; cross-origin `/api/session` → 403.
- Cookie flags: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` only in secure contexts (disabled in test harness via `COOKIE_SECURE=false`).
- Malformed payloads → `BAD_REQUEST`/semantic errors without crashing server; unknown fields not trusted.
- Non-host rejected for settings/start/remove/transfer; host cannot remove self/empty seat.
- Full 4-client payload scan: no `hands`, `stock`, `guestId`, `socketIds`, `deck`, `actionCache` keys, and none of another seat’s 14–15 physical tile IDs anywhere in a recipient’s state. Other clients never receive a drawn tile ID (even when hand count changes).
- Duplicate start/discard/next-round action IDs return identical acks without a second mutation (version stays unchanged).
- Locked taken discard rejected with `TAKEN_DISCARD_LOCKED`; out-of-turn/wrong-phase/tile-not-in-hand rejected.
- Chat burst: 5 succeed, subsequent ones returned `RATE_LIMITED`; empty/overlong chat rejected.
- Independent rooms isolated: chat and state from room A never appear in room B payloads.
- E2E: hostile HTML in names/messages is rendered inertly; UI-level authorization hides host controls.

## 7. Residual risks & operational guidance

- **Single-node trust boundary:** rate limits and session presence are in-process; a determined distributed attacker can exhaust resources at the network layer. Put the service behind a TLS reverse proxy with connection/request limits and monitor `/api/health`.
- **Guest sessions are bearer cookies:** anyone with a copy of a session cookie can resume that guest’s seat. Cookies are HttpOnly/SameSite/Secure; device sharing is the user’s responsibility. There are no accounts or recovery.
- **No recovery across cleared cookies/browsers:** clearing site data loses the guest session; the player can rejoin a lobby only if a seat is free, or a new match. Host transfer/forfeit timeouts keep tables from stalling.
- **Chat/social content:** plain text only, no moderation or reporting tools (private friend tables). Offensive names can be changed by the player or removed by the host in lobby.
- **CSP:** a `frame-ancestors 'none'` policy is set, but a strict script-src CSP is not enabled because Next.js App Router inlines hydration scripts and would require nonce plumbing. React escaping, absent `dangerouslySetInnerHTML` and no third-party scripts reduce XSS exposure. If a full CSP is required, implement per-request nonces in the custom server and Next middleware.
- **Persistence:** SQLite file contains room snapshots including players’ hands and guest IDs; protect the volume with OS permissions and backups. It is not encrypted at rest by the app.
- **Test deck hook:** if `ILLYRIAN_TEST_DECK_FILE` is accidentally set in production, deals become deterministic. It is documented as test-only, not present in `.env.example` defaults, and should be blocked by deployment policy.
- **Docker image:** the Dockerfile follows the tested build steps but was not built in the development environment (no Docker available). Validate it in CI before relying on it.
- **Manual devices:** physical Safari/Chrome quirks (keyboard viewport, haptics availability, carrier network switching) should be verified with the manual checklist in `docs/TESTING.md`.
