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
| Vitest unit | **127 passed** (6 files) |
| Vitest integration | **18 passed** (5 files) |
| Playwright E2E | **19 passed** (6 spec files, Chromium mobile + WebKit/Safari) |
| Production build | pass (`next build` + `dist-server/main.mjs`) |

### Unit tests (`tests/unit`)

- **engine-tiles.test.ts (20)** — 106 unique tiles; 104 numbered (2 copies of every color-number); 2 false jokers; deterministic seeded shuffle is a permutation and unmutated; uniformity sanity check over 3,000 seeds; broken RNG rejected; Okey next-number and 13→1 wrap; only the two real Okey tiles are wild; deal 15/14/14/14 + 48 stock + 1 indicator with 106-tile accounting for every starter seat; false joker never chosen as indicator; malformed decks rejected; round initialization phases and first-discard permissions.
- **engine-solver.test.ts (37)** — accepted runs/sets of 3 and 4; 12-13-1 valid, 13-1-2 and 13-1-2-3 invalid; 11-12-13-1 valid; 1-2-3 valid; duplicate-color sets rejected with and without wild; mixed-color/non-consecutive rejected; false joker fixed to Okey face (valid in run/set/pair, cannot substitute arbitrary tiles); one/two wildcards completing runs, bridging gaps, missing set color, 12-13-1, split across groups; ambiguous wildcard placement requiring backtracking; duplicate run numbers rejected; seven pairs with wildcard + tile, two wildcards paired, two odd leftovers fixed, wildcard + false joker, false joker + unrelated rejected; 500 randomized valid hands with exact physical-tile partitions; 2,000 random-hand performance check.
- **engine-round.test.ts (18)** — first discard, out-of-turn/wrong-phase rejection, draw→discard→turn rotation, double draw rejected, discard tile not in hand, take discard + locked-tile rule, real stock not consumed by take-discard, only most recent discard available, empty-pile edge, turn cycle 0→1→2→3→0, wins on first discard, real-Okey-discard flag, seven-pairs flag, non-starter draw-and-win, false-joker final discard does not earn Okey bonus, empty-stock pass draw, can't pass with stock, taking last discard with empty stock, typed `GameRuleError` codes, tile conservation.
- **engine-scoring.test.ts (18)** — Classic 20 penalties, no stacking / largest-of rule, custom settings, non-mutation, score-zero / fixed-rounds / either end conditions, ranking tie-breaks (score, rounds won, seat), abandoned-match forfeiter last, settings validation bounds and type rejection.
- **engine-multi-table.test.ts (15)** — 2/3/4-player deals (15/14/14/14 with stock 76/62/48, complete 106-tile accounting for every starter seat), invalid starter/player-count rejection, 2- and 3-player turn cycles (including taking the previous active player's discard across a wrap), dynamic scoring/deltas/ranking/forfeit for 2 and 3 seats, player-count settings validation and backward-compatible default.
- **rack-grid.test.ts (19)** — clean 8+7 / 7+7 default two-row layouts; gap-preserving `mergeSlots` reconcile for discards, new draws and dirty/duplicate storage; pointer hit-testing to empty slots, occupied centres and edge/gap insertion; move, same-row swap, cross-row swap, insert before/after with shift, no-op insertion, existing-gap reuse, cross-row insert, full-row swap fallback and multi-step tile-conservation invariants; real gap open/close via Groups and full-row failure; geometry bounds for landscape phones (844×390, 915×412, 932×430, 667×375, 568×320), portrait widths (320–430) showing eight columns and short-screen tile caps.

### Integration tests (`tests/integration`, real server + Socket.IO clients)

Each test creates an isolated core on port 0 with `MemoryStore` (or `SqliteStore` for restart tests), real guest sessions via `/api/session` cookies, and real Socket.IO clients.

- **multiplayer.test.ts (3)** — 4 clients: create lobby, join via invitation URL/raw code/lower-case code, host-only enforcement, duplicate name, full room, invalid code, profile/settings updates, ready/start validation, duplicate start idempotency, late join rejected, private deal 15/14/14/14 and payload leak scan for forbidden keys and all other players’ tile IDs, select/discard, draw, stock count, others never see drawn tile ID, double draw/not-in-hand rejection, duplicate discard action ID no double-apply, take-discard lock, profile/ready/settings locked during active play.
- **win-flow.test.ts (2)** — deterministic rigged decks: standard win → public groups and scores → host-only next round → rotated starter → round 2 flow; custom rules → seven-pairs win → zero-score match end → ranking 1–4 with names → non-host play-again rejected → host play again resets lobby/scores/ready.
- **resilience.test.ts (5)** — refresh/reconnect restores seat and exact hand, no auto-discard, turn deadline clears; host transfer after grace, lobby seat removal after grace, rejoin, explicit leave; disconnected player on turn forfeits after grace with no invented moves, host transfer, forfeiter ranked last, reconnect sees result, rematch; explicit active leave forfeits without hanging; **SQLite restart recovery** — create game, discard, shut down server, boot new server/store on same file, reconnect all cookies, verify round/turn/discard/hand restored and play continues.
- **security.test.ts (4)** — unauthenticated socket, forged cookie, cross-origin handshake rejected, cross-origin API 403, health intact; HttpOnly/SameSite cookie attributes, `/api/me/room` (now including `maxPlayers`), `/api/stats`, API 404/405; malformed payload matrix, unknown fields stripped, host permission matrix, transfer + kick + unread removal, socket event-flood rate limiting; independent room isolation (state changes in room A never mutate room B) and live stats.
- **player-counts.test.ts (4)** — **complete 2-player match** (capacity, 3rd join rejected, 15/14 deal, stock 76, private-hand scan, win, [10,0] scores, 2-row ranking, rematch); 2-player next-round starter rotation 0↔1 and turn cycle; **complete 3-player match** (4th join rejected, 15/14/14, stock 62, win, [20,18,18], next-round rotation to seat 1, cycle 1→2→0→1, take-discard wrap from seat 2 to seat 0, locked discard); lobby player-count changes (blocked below occupied seats, reset readiness, capacity reopen).

### E2E mobile tests (`tests/e2e`)

**Chromium mobile emulation** (iPhone 13, iPhone 14 Pro Max, iPhone SE 320×568, Pixel 7; real touch events; separate browser context per player):

- **01-branding-and-settings.spec.ts (4)** — homepage on iPhone 13: heading, new tagline, CTA links, real online stats (`Online: n · Tables: m`), action boxes inside viewport, no horizontal overflow; settings persistence (sound/haptics off, reduced motion, sorting, EN→SQ language switch, reload persistence, Albanian homepage); rules page content including the 2/3/4-player section, visual tile examples and tables; PWA manifest/icons/offline page/service-worker activation.
- **02-social-and-gameplay.spec.ts (3)** —
  1. 4 phones (iPhone 13, Pixel 7, iPhone SE) join, no chat/social controls exist, ready/start, private rack counts (15/14/14/14 in two shelves), turn guidance (`YOUR TURN` pill, `Select a tile to discard` hint, active opponent TURN pill, `Waiting for <name>` bar).
  2. Turn flow & organization: select/deselect toggle, first discard, stock draw, actionable pile CTAs, take discard, locked tile cannot be discarded, sorting modes, **real CDP touch drag reorder** on the grid, **Groups mode** (+/− handles, Done action, 13 handles for 15 tiles), real empty gap slot widening vs. base gap, **reload** restoring seat/hand/manual arrangement/gap, locked tile protection after reconnect, unlocked discard passes turn.
  3. Rotate all four devices to 844×390 landscape (no reset, two shelves + 24 slots, order/labels preserved, controls inside 390 px, no overflow), rotate back (two shelves), no chat/reaction UI, **touch drag final discard onto discard pile wins** and shows results on every device.
- **03-results-and-lobby-controls.spec.ts (4)** — classic win results (4 groups, deltas −2, winner “—”, host Next round, guest waiting, sticky footer action), round 2 seven pairs (7 groups, −4), round 3 Okey discard; custom rules via UI (start 10, ordinary 10) → **complete 4-player match** results with “takes the table”, ranking, reason, guest waiting, host Play again → waiting room reset; profile edit, host transfer, kick → redirected home with notice, voluntary leave; join-page invalid/unknown code errors, full table error, home “seat waiting” return banner, in-progress room rejection, invalid invite URL screen.
- **06-two-row-rack.spec.ts (2)** — landscape (iPhone 13 + Pixel 7): two-row physical geometry across **844×390, 915×412, 667×375, 932×430 and 568×320** (two shelves, 24 sockets, 8+7 rows, 27:40 tile ratio, consistent gaps, zero overlap, no horizontal scroll, controls inside viewport, no document overflow); **real touch drag**: move to empty slot (source gap preserved, no accidental discard/draw), cross-row move, same-row swap, cross-row swap, insert at the seam between adjacent tiles (row shifts right, source gap remains), Groups add/close gap via handle, Color/Number sort views followed by Manual restoring the exact arrangement, **reload** restoring every tile coordinate and gap, then discarding, guest draw/discard with new-tile marker, starter draw/discard with unchanged existing positions and no duplicates. Portrait: **390×844, 375×667, 412×915, 430×932 and 320×568** (two shelves, eight visible columns, horizontal board scroll, no overlap); **real touch swipe** scrolls the rack, drag into previously hidden column 10, rotation to landscape and back keeps the exact slot map, PWA viewport-fit metadata, `navigator.standalone` reload persistence and iPhone notch safe-area simulation in standalone landscape still fit both rows with no overflow.

**WebKit engine (iPhone Safari equivalent)** — `04-webkit-safari.spec.ts (3)`:

1. Homepage, settings language switch, Albanian rules page in real WebKit; no overflow.
2. Four independent WebKit iPhone clients create, join via link/code, ready, start, tap-select and discard, draw, discard drawn tile, take discard availability; all pages synchronized; no errors.
3. Rotate WebKit pages to 844×390 landscape and back; two shelves + 24 slots, two distinct tile row tops, action bar inside 390 px, **WebKit pointer drag moves a tile into an empty grid slot**, and the rigged win displays the results overlay.

- **05-multi-table.spec.ts (3)** — **Scenario A (2 players):** create with the 2-player selector, only two seats shown, edit rules via UI, join, complete match, `data-count=2`, one across opponent, stock 76, 15/14 hands, 2-row ranking 10/0, Play again resets a two-seat lobby. **Scenario B (3 players):** 3-player selector, three seats, complete match, `data-count=3`, two side opponents with no across seat, stock 62, 15/14/14 hands, 3-row ranking, Play again resets a three-seat lobby; plus a default-rules 3-player round-1 win → Next round verifies rotated starter, 15/14/14 and stock 62.

### Deterministic E2E deck hook

`ILLYRIAN_TEST_DECK_FILE` points to JSON generated by `scripts/make-test-decks.ts` via `buildRiggedDeck` (test helper). Round 1 gives the starter a classic winning 14 + Yellow 13 extra (indicator Black 9 → Okey Black 10); round 2 gives seven pairs + Yellow 12 (indicator Black 13 → Okey Blue 1); round 3 gives a winning hand + real Okey Red 5 extra (indicator Red 4 → Okey Red 5). The deck is a complete 106-tile permutation; all game rules, validation and Socket.IO flows remain real. Without the env var the server shuffles with `crypto.randomInt`.

## 3. Device / viewport matrix covered automatically

| Profile | Logical viewport | Engine | Coverage |
| --- | --- | --- | --- |
| iPhone SE | 320×568 | Chromium mobile + WebKit (via E2E multi-device) | No overflow, 8+7 rack, small-phone game layout, join, results |
| iPhone 13 | 390×664 | Chromium mobile, WebKit | Full flows, landscape 844×390, PWA |
| iPhone 14 Pro Max | 430×740 | Chromium mobile | Landscape rotation/touch-win test, physical rack at large width |
| Pixel 7 (Android) | 412×839 | Chromium mobile | Full flows, keyboard-capable inputs, landscape |
| 320×568 / 375×667 / 390×844 / 412×915 / 430×932 | — | Chromium mobile | Portrait two-row rack, eight visible columns + horizontal scroll, no overlap/overflow; 320×568 small-phone game layout |
| 568×320 / 667×375 / 844×390 / 915×412 / 932×430 | — | Chromium mobile + WebKit | Landscape two-row rack, all 12 columns visible, compact short-screen layout, safe-area notch simulation, pointer/touch grid drag, bounds and overlap checks |

## 4. Manual four-phone verification checklist

Automated emulation cannot fully replace physical devices. Before public launch, perform this 15-minute check on real phones (2× iPhone Safari, 2× Android Chrome), ideally on mixed Wi-Fi/mobile data:

- [ ] Open the production HTTPS URL on all phones; confirm home fits without zoom/scroll on the smallest phone.
- [ ] Check the 2 / 3 / 4 player selector on Create; create a 4-player lobby on phone A; copy invite link; open in WhatsApp → Safari/Chrome opens and joins as B.
- [ ] Join by typing the code on C; open link on D. All four see the same seats/names/emblems and the rules summary shows `4 players`.
- [ ] In a second lobby, pick 2 players and verify only two seat cards appear; in a third, pick 3 and verify three cards and two opponent chips in game (no chat UI anywhere).
- [ ] Open Table rules in the lobby, change player count/penalties, save; confirm ready flags reset and the summary updates. Verify the host cannot select fewer seats than are occupied.
- [ ] Ready up all; host starts. Each phone shows 15 (starter) or 14 tiles with readable numbers and no clipping.
- [ ] Starter selects a tile. In landscape confirm both rack rows and empty slots are visible with comfortable tile gaps. Drag a tile to an empty slot, drag a tile onto another tile to swap, drag a tile between two tiles to insert/shift, and drag across rows. Open Groups, add and remove a gap, tap Done; confirm gaps persist after a page refresh. Discard via button and confirm TURN/YOUR TURN indicators move on all phones.
- [ ] Next player draws, sees the new-tile marker, discards; following player takes the discard and verifies the locked tile cannot be discarded.
- [ ] Lock a phone / switch apps for 20 seconds during your turn; return and confirm the same hand, order and turn. Confirm others saw “Offline” then “Reconnected”.
- [ ] Rotate each phone during a turn; layout keeps the two-row rack with the same arrangement, gaps and turn state in both portrait and landscape; rotate back. In portrait verify the rack scrolls sideways to reach later slots without squeezing tiles.
- [ ] Verify the tiles sit on the wooden rack with a consistent gap and readable numbers on the smallest phone; confirm no chat/social controls appear on the game screen.
- [ ] Complete a round; verify winning groups, final discard, deltas and scores; host taps Next round (always reachable in the sticky footer); all phones deal together and the starter rotates.
- [ ] Set up a custom match (10 pts, ordinary win 10) to reach Match Results quickly in 2-, 3- and 4-player modes; verify 2/3/4 ranking rows, Play again, Return home.
- [ ] Verify host controls: make host, remove player, settings change. Verify removed player returns home with notice.
- [ ] Test network loss: enable airplane mode for < 90 s then restore; confirm reconnection. For timeout testing, stay offline > 90 s on your turn; confirm the match ends as abandoned with forfeiter last and no tile auto-played.
- [ ] Add to Home Screen on iPhone (Share → Add to Home Screen) and Android (Install app); launch standalone; verify safe areas/notch do not clip the rack or action bar, no page scroll/zoom, and reconnect after backgrounding.
- [ ] Check reduced motion setting and sound/haptic toggles behave on device.

## 5. Known test limitations

- Real Safari/Chrome on physical hardware was not available; WebKit 27.2 automated engine and Chromium mobile emulation with touch/UA/viewport were used instead.
- iOS haptics (`navigator.vibrate`) do not exist in Safari; haptics work in Chromium/Android where supported and are always optional.
- Soft keyboard inset behaviour varies by browser; unit/E2E checks use headless browsers without a real IME. Manual checklist covers this.
- Multi-instance / Redis fan-out, Docker image build, and real carrier network switching are not covered by automated tests.
- The deterministic E2E deck hook means E2E random deals are not exercised; random shuffling, deal distribution, 2/3/4-player stock sizes and a 500-hand solver property test run in Vitest.
- Physical device performance (60 fps, haptics, soft keyboard insets) is validated only through emulation + the manual checklist.
