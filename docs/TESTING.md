# Testing

ILLYRIAN OKEY is verified at three layers: pure engine unit tests, real-socket integration tests against an ephemeral authoritative server, and production-build mobile E2E tests in Chromium and WebKit.

## 1. Commands

```bash
npm run typecheck        # strict TypeScript, app + server + tests
npm run test             # Vitest unit + integration (no browser needed)
npm run test:unit        # engine only
npm run test:integration # 4-client Socket.IO tests
npx playwright install chromium webkit   # once per machine
npm run test:e2e         # build + deterministic fixtures + Playwright mobile suites
npm run test:all         # everything
```

Playwright config (`playwright.config.ts`) starts the **built production server** on `127.0.0.1:3310` with an isolated `.e2e-data` directory and the deterministic test deck file. It does not mock Socket.IO or the API.

## 2. Latest results (local run, this delivery)

| Suite | Result |
| --- | --- |
| `tsc --noEmit` | pass |
| Vitest unit | **93 passed** (4 files) |
| Vitest integration | **14 passed** (4 files) |
| Playwright E2E | **14 passed** (4 spec files, Chromium mobile + WebKit/Safari) |
| Production build | pass (`next build` + `dist-server/main.mjs`) |

### Unit tests (`tests/unit`)

- **engine-tiles.test.ts (20)** — 106 unique tiles; 104 numbered (2 copies of every color-number); 2 false jokers; deterministic seeded shuffle is a permutation and unmutated; uniformity sanity check over 3,000 seeds; broken RNG rejected; Okey next-number and 13→1 wrap; only the two real Okey tiles are wild; deal 15/14/14/14 + 48 stock + 1 indicator with 106-tile accounting for every starter seat; false joker never chosen as indicator; malformed decks rejected; round initialization phases and first-discard permissions.
- **engine-solver.test.ts (37)** — accepted runs/sets of 3 and 4; 12-13-1 valid, 13-1-2 and 13-1-2-3 invalid; 11-12-13-1 valid; 1-2-3 valid; duplicate-color sets rejected with and without wild; mixed-color/non-consecutive rejected; false joker fixed to Okey face (valid in run/set/pair, cannot substitute arbitrary tiles); one/two wildcards completing runs, bridging gaps, missing set color, 12-13-1, split across groups; ambiguous wildcard placement requiring backtracking; duplicate run numbers rejected; seven pairs with wildcard + tile, two wildcards paired, two odd leftovers fixed, wildcard + false joker, false joker + unrelated rejected; 500 randomized valid hands with exact physical-tile partitions; 2,000 random-hand performance check.
- **engine-round.test.ts (18)** — first discard, out-of-turn/wrong-phase rejection, draw→discard→turn rotation, double draw rejected, discard tile not in hand, take discard + locked-tile rule, real stock not consumed by take-discard, only most recent discard available, empty-pile edge, turn cycle 0→1→2→3→0, wins on first discard, real-Okey-discard flag, seven-pairs flag, non-starter draw-and-win, false-joker final discard does not earn Okey bonus, empty-stock pass draw, can't pass with stock, taking last discard with empty stock, typed `GameRuleError` codes, tile conservation.
- **engine-scoring.test.ts (18)** — Classic 20 penalties, no stacking / largest-of rule, custom settings, non-mutation, score-zero / fixed-rounds / either end conditions, ranking tie-breaks (score, rounds won, seat), abandoned-match forfeiter last, settings validation bounds and type rejection.

### Integration tests (`tests/integration`, real server + Socket.IO clients)

Each test creates an isolated core on port 0 with `MemoryStore` (or `SqliteStore` for restart tests), real guest sessions via `/api/session` cookies, and real Socket.IO clients.

- **multiplayer.test.ts (3)** — 4 clients: create lobby, join via invitation URL/raw code/lower-case code, host-only enforcement, duplicate name, full room, invalid code, profile/settings updates, ready/start validation, duplicate start idempotency, late join rejected, private deal 15/14/14/14 and payload leak scan for forbidden keys and all other players’ tile IDs, turn-status signals, select/discard, draw, stock count, others never see drawn tile ID, double draw/not-in-hand rejection, duplicate discard action ID no double-apply, take-discard lock, chat/quick/HTML-as-text/empty/overlong, emoji reaction broadcast, profile/ready/settings locked during active play.
- **win-flow.test.ts (2)** — deterministic rigged decks: standard win → public groups and scores → host-only next round → rotated starter → round 2 flow; custom rules → seven-pairs win → zero-score match end → ranking 1–4 with names → non-host play-again rejected → host play again resets lobby/scores/ready.
- **resilience.test.ts (5)** — refresh/reconnect restores seat and exact hand, no auto-discard, turn deadline clears; host transfer after grace, lobby seat removal after grace, rejoin, explicit leave; disconnected player on turn forfeits after grace with no invented moves, host transfer, forfeiter ranked last, reconnect sees result, rematch; explicit active leave forfeits without hanging; **SQLite restart recovery** — create game, discard, shut down server, boot new server/store on same file, reconnect all cookies, verify round/turn/discard/hand restored and play continues.
- **security.test.ts (4)** — unauthenticated socket, forged cookie, cross-origin handshake rejected, cross-origin API 403, health intact; HttpOnly/SameSite cookie attributes, `/api/me/room`, `/api/stats`, API 404/405; malformed payload matrix, unknown fields stripped, host permission matrix, transfer + kick + unread removal, chat rate limit 5 burst; independent room isolation and live stats.

### E2E mobile tests (`tests/e2e`)

**Chromium mobile emulation** (iPhone 13, iPhone 14 Pro Max, iPhone SE 320×568, Pixel 7; real touch events; separate browser context per player):

- **01-branding-and-settings.spec.ts (4)** — homepage on iPhone 13: heading, tagline, CTA links, real online stats, action boxes inside viewport, no horizontal overflow; settings persistence (sound/haptics off, reduced motion, sorting, EN→SQ language switch, reload persistence, Albanian homepage); rules page content + visual tile examples + tables; PWA manifest/icons/offline page/service-worker activation.
- **02-social-and-gameplay.spec.ts (3)** —
  1. 4 phones (including Pixel 7 and iPhone SE) join, lobby chat with unread badge, quick reply, ready/start, private rack counts, turn status + non-color TURN pill for active opponent.
  2. Turn flow: select/deselect toggle, first discard, stock draw, others see counts, duplicate/prevention via lock, take discard, locked tile cannot be discarded, sorting modes, **real CDP touch drag reorder** across tiles, manual order persisted across **page reload** with seat/hand restored, locked tile still locked after reconnect, unlocked discard passes turn.
  3. Rotate all four devices to 844×390 landscape: no reset, order/labels preserved, single-row rack, controls within 390 px height; rotate back; in-game chat panel positioned above dock (never covers rack or action bar) while sort controls remain clickable; quick chat + toast; emoji reaction bubbles; **touch drag final discard onto discard pile wins the round** and results overlay appears on all devices.
- **03-results-and-lobby-controls.spec.ts (4)** — classic win results (4 groups, deltas −2, winner “—”, host Next round, guest waiting), round 2 seven pairs (7 groups, −4), round 3 Okey discard; custom rules via UI (start 10, ordinary 10) → match results with “takes the table”, ranking, reason, guest waiting, host Play again → waiting room reset; profile edit, host transfer, kick → redirected home with notice, voluntary leave; join-page invalid/unknown code errors, full table error, home “seat waiting” return banner, in-progress room rejection, invalid invite URL screen.

**WebKit engine (iPhone Safari equivalent)** — `04-webkit-safari.spec.ts (3)`:

1. Homepage, settings language switch, Albanian rules page in real WebKit; no overflow.
2. Four independent WebKit iPhone clients create, join via link/code, ready, start, tap-select and discard, draw, discard drawn tile, take discard availability; all pages synchronized; no errors.
3. Rotate WebKit pages to 844×390 landscape and back; no reset; rigged win displays results overlay.

### Deterministic E2E deck hook

`ILLYRIAN_TEST_DECK_FILE` points to JSON generated by `scripts/make-test-decks.ts` via `buildRiggedDeck` (test helper). Round 1 gives the starter a classic winning 14 + Yellow 13 extra (indicator Black 9 → Okey Black 10); round 2 gives seven pairs + Yellow 12 (indicator Black 13 → Okey Blue 1); round 3 gives a winning hand + real Okey Red 5 extra (indicator Red 4 → Okey Red 5). The deck is a complete 106-tile permutation; all game rules, validation and Socket.IO flows remain real. Without the env var the server shuffles with `crypto.randomInt`.

## 3. Device / viewport matrix covered automatically

| Profile | Logical viewport | Engine | Coverage |
| --- | --- | --- | --- |
| iPhone SE | 320×568 | Chromium mobile + WebKit (via E2E multi-device) | No overflow, 8+7 rack, small-phone game layout, join, results |
| iPhone 13 | 390×664 | Chromium mobile, WebKit | Full flows, landscape 844×390, PWA |
| iPhone 14 Pro Max | 430×740 | Chromium mobile | Chat/reaction/landscape/touch-win test |
| Pixel 7 (Android) | 412×839 | Chromium mobile | Full flows, keyboard-capable inputs, landscape |
| 320×568 / 390×664 / 430×740 | — | manual dev screenshots | Visual review of home, waiting room, game states, results, rules, sheet |

## 4. Manual four-phone verification checklist

Automated emulation cannot fully replace physical devices. Before public launch, perform this 15-minute check on real phones (2× iPhone Safari, 2× Android Chrome), ideally on mixed Wi-Fi/mobile data:

- [ ] Open the production HTTPS URL on all phones; confirm home fits without zoom/scroll on the smallest phone.
- [ ] Create a lobby on phone A; copy invite link; open in WhatsApp → Safari/Chrome opens and joins as B.
- [ ] Join by typing the code on C; open link on D. All four see the same seats/names/emblems.
- [ ] Type in lobby chat with the keyboard open; confirm input stays visible and messages arrive instantly; try native Share.
- [ ] Ready up all; host starts. Each phone shows 15 (starter) or 14 tiles with readable numbers and no clipping.
- [ ] Starter selects a tile; drags tiles to reorder; locks/unlocks selection; discards via button. Confirm turn pill/highlight moves on all phones.
- [ ] Next player draws, sees the new-tile marker, discards; following player takes the discard and verifies the locked tile cannot be discarded.
- [ ] Lock a phone / switch apps for 20 seconds during your turn; return and confirm the same hand, order and turn. Confirm others saw “Offline” then “Reconnected”.
- [ ] Rotate each phone during a turn; layout switches to landscape without losing order/selection/turn; rotate back.
- [ ] Open chat during a game; verify rack and action bar stay visible/usable; send quick messages and emoji reactions; confirm bubbles appear on all phones.
- [ ] Complete a round; verify winning groups, final discard, deltas and scores; host taps Next round; all phones deal together.
- [ ] Set up a custom match (10 pts, ordinary win 10) to reach Match Results quickly; verify ranking, Play again, Return home.
- [ ] Verify host controls: make host, remove player, settings change. Verify removed player returns home with notice.
- [ ] Test network loss: enable airplane mode for < 90 s then restore; confirm reconnection. For timeout testing, stay offline > 90 s on your turn; confirm the match ends as abandoned with forfeiter last and no tile auto-played.
- [ ] Add to Home Screen on iPhone (Share → Add to Home Screen) and Android (Install app); launch standalone; verify reconnect after backgrounding.
- [ ] Check reduced motion setting and sound/haptic toggles behave on device.

## 5. Known test limitations

- Real Safari/Chrome on physical hardware was not available; WebKit 27.2 automated engine and Chromium mobile emulation with touch/UA/viewport were used instead.
- iOS haptics (`navigator.vibrate`) do not exist in Safari; haptics work in Chromium/Android where supported and are always optional.
- Soft keyboard inset behaviour varies by browser; unit/E2E checks use headless browsers without a real IME. Manual checklist covers this.
- Multi-instance / Redis fan-out, Docker image build, and real carrier network switching are not covered by automated tests.
- The deterministic E2E deck hook means E2E random deals are not exercised; random shuffling, deal distribution and a 500-hand solver property test run in Vitest.
