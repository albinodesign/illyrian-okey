# ILLYRIAN OKEY — Ruleset & Game Engine Specification

This document records the exact rules enforced by `src/engine` and `server/roomManager.ts`, including the decisions made where real-table Okey traditions differ. Every rule below is covered by unit, integration and/or E2E tests.

## 1. Research basis

The default ruleset is **Classic Okey (Düz Okey)** for two, three or four players, cross-checked against:

- Pagat — *Okey* (John McLeod): https://www.pagat.com/rummy/okey.html
- Wikipedia — *Okey*: https://en.wikipedia.org/wiki/Okey
- LITE Games — *Okey: Rules*: https://info.lite.games/en/support/solutions/articles/60000688857-okey-rules
- Beni Tanı — *How to Play Okey*: https://benitaniapp.com/en/blog/how-to-play-okey

These sources agree on the core four-player game: 106 tiles, indicator and next-number Okey with 13→1 wrap, 15-tile starter who discards first, draw-or-take-discard followed by a discard, runs/sets/seven pairs, wild Okey tiles, false jokers fixed to the Okey face, and a 20-point scoring ladder. Pagat and Wikipedia note that Okey can also be played with two or three players while leaving the exact reduced-player distribution to the table. Where tables differ, this product chooses one explicit, documented behaviour rather than silently mixing variants.

### Multi-table adaptation (2, 3 and 4 players) — researched decision

- **Chosen ruleset (ILLYRIAN OKEY multi-table Classic):** every table uses the same 106-tile deck and the same authentic 14-tile winning hand. The starter receives **15** tiles; every other active player receives **14**. The indicator is removed first. The rest is the stock: **48 tiles for 4 players, 62 for 3, 76 for 2**.
- Turn order simply cycles through the active seats counterclockwise (`0→1→…→n−1→0`). You always take the discard of the active player immediately before you. The starter rotates one active seat each round.
- Winning combinations, wildcard/Okey rules, discard-lock, stock exhaustion, scoring values, ranking, timers and rematch behaviour are identical; penalties apply to every other active player (1 opponent in heads-up, 2 in a three-player game, 3 in the classic game).
- **Why this adaptation:** it preserves the authentic Okey hand (14 tiles / 15th discard) and works identically with the physical 106-tile set. It is the most common informal adaptation (“deal the same, skip missing players”) and was repeatedly described in Turkish table discussions.
- **Rejected variant:** a forum/AI-snippet suggestion of 21 tiles each or stack-splitting for two/three players has no consistent authoritative rule set and would make the winning condition incompatible with the classic 14-tile hand; it is not used.
- The player count is a server-validated lobby setting (`playerCount ∈ {2,3,4}`) chosen by the host. Capacity, ready checks, starting conditions, seats, deal, turn rotation, scoring arrays, match results and reconnection timers all use the configured count. In the lobby the host may change it; lowering it below an occupied seat is rejected (`SEATS_OCCUPIED`), expanding reopens empty seats, and any rules change resets ready flags.

## 2. Tiles

- Four colors: **red, yellow, blue, black**.
- Numbers **1–13**, two physical copies per color-number → 104 numbered tiles.
- **Two false jokers** (*sahte okey*) → **106 physical tiles** total.
- Every physical tile has a unique server ID: `red-7-a`, `red-7-b`, …, `false-joker-a`, `false-joker-b`. Duplicate-looking tiles are independent copies.
- Tile identity is tracked through deals, draws, discards, validation and winning-hand revelation; conservation (106 distinct tiles) is asserted in tests.

## 3. Indicator and Okey

1. The 106-tile deck is shuffled with an unbiased Fisher–Yates shuffle driven by `crypto.randomInt` on the server (`crypto.randomInt` is replaced only by a deterministic source in tests).
2. The first numbered tile from the top of the shuffled deck becomes the face-up **indicator**. A false joker is never chosen as the indicator. The indicator is removed from play and never enters the stock.
3. **Okey face** = same color as the indicator, number + 1, with `13 → 1`.
   - Blue 9 → Okey Blue 10.
   - Red 13 → Okey Red 1.
4. The **two real tiles** matching the Okey face are **wildcards**. They may represent any color and number when completing a run, set or pair.
5. The **two false jokers are not unrestricted wildcards**. A false joker always acts strictly as the current Okey tile:
   - With Okey Red 5, `Red 4 + false joker + Red 6` is a valid run (false joker = Red 5).
   - `Red 4 + false joker + Red 7` is **not** valid (false joker cannot be both Red 5 and Red 6).
   - `Black 8 + Yellow 8 + false joker` is **not** a set of 8s when Okey is Red 5.
   - Two false jokers form an identical pair of the Okey face; a false joker pairs with a real Okey tile as the same face.

## 4. Deal and turn order

- Active seats are `0 … playerCount−1` in counterclockwise turn order (2, 3 or 4 depending on the lobby setting).
- Deck order: `[indicator, …rest]`; the indicator is extracted; remaining tiles are dealt contiguously in active-seat turn order starting from the starter: **15 to the starter, 14 to each other active player**. The remaining tiles form the stock (top = first remaining tile): **4 players → 48, 3 players → 62, 2 players → 76**. Total conservation: `1 + 15 + 14×(n−1) + stock = 106`.
- Turn order increments `seat = (seat + 1) mod playerCount`. On screen, the next player is shown on the right, opposite across, and the previous player on the left.
- The starting player rotates one active seat every round: `starterNext = (starterPrevious + 1) mod playerCount`. The first starter of a match is chosen randomly among the active seats by the server.
- The starter holding 15 tiles must **discard first without drawing**. If their remaining 14 tiles are already a valid winning hand, the round ends immediately with that discard.
- From the next turn onward, a player may:
  1. **Draw** the top tile from the stock, **or**
  2. **Take** the most recent discard (which always belongs to the immediately previous player), then
  3. **Discard** one tile from their 15-tile hand.
- There are **no melds/exposures during play** and no “declare win” button. Winning is evaluated automatically after every discard.
- If the active player takes a discard, that physical tile is **locked for the turn** and cannot be discarded back. Any other tile in hand may be discarded. A tile drawn from the stock may be discarded immediately.
- All physical tiles are accounted for at all times: `hands + stock + discards + indicator = 106`.
- Only the latest discard is available. In this digital implementation the whole discard history is public and shown as the discard pile; older discards are buried and cannot be taken.

## 5. Valid combinations

A winning hand contains exactly 14 tiles and every tile must be used exactly once.

### Runs
- At least 3 consecutive numbers of one color.
- The 1 may be played low (`1-2-3-…`) **or** high after 13 (`12-13-1`, `11-12-13-1`, …), never both in the same run.
- A high-wrap run stops after the 1. `12-13-1` is valid; `13-1-2` is **invalid**, as is `13-1-2-3`.
- A run never contains the same number/position twice.

### Sets
- 3 or 4 tiles of the same number in distinct colors.
- A color cannot appear twice in a set, even with a wildcard (e.g. `Red 7 + Red 7 + wild` is not a set).

### Seven pairs
- Seven pairs of identical tiles (same color and number).
- Each physical copy is distinct; the deck provides exactly two numbered copies per face, and false jokers add fixed Okey-face copies.
- A real Okey wildcard can pair with **any** tile, or with another wildcard. Two wildcards can form a pair together.
- Pairing rule (complete): let `O` = number of fixed tile types with odd counts and `W` = number of real wildcards. Seven pairs is valid iff `O ≤ W` and `(W − O)` is even (guaranteed by parity for 14 tiles). Fixed duplicates pair first; each leftover pairs with a wildcard; remaining wildcards pair together.
- If a hand is valid as both standard groups and seven pairs, it is classified as **seven pairs** (deterministic and higher-scoring).

### Wildcards in runs/sets
- A real Okey tile represents any missing position in a valid run, including extending a run, bridging gaps, completing `12-13-1`, or standing in as a missing color in a set.
- Wildcards never create duplicate positions (e.g. two 9s in the same run).

### False jokers
- Treated as fixed tiles of the Okey face wherever that face fits.
- A false joker can therefore sit inside a set as the Okey’s color, inside a run at the Okey’s number, or in a pair with its matching face/wild.

## 6. Win validation engine (`src/engine/solver.ts`)

`validateWinningHand(tiles, okey)` is deterministic, exact and framework-free.

1. Split the 14 tiles into fixed tiles (numbered non-Okey tiles + false jokers mapped to the Okey face) and `W ≤ 2` wildcards.
2. Run the seven-pairs solver first. If it succeeds, return `type: 'seven-pairs'` with seven `pair` groups and the represented face for wild/false-joker tiles.
3. Otherwise run a backtracking exact-cover search:
   - Anchor each step on a fixed remaining tile (canonical lowest color-number key).
   - Enumerate every legal group containing the anchor:
     - Sets of size 3 and 4: choose the other colors; each chosen color uses an available fixed tile or a wildcard (both branches explored when a fixed tile exists, preserving fixed tiles for other groups when needed).
     - Every valid run sequence containing the anchor’s number (ascending segments of length ≥ 3, plus high-wrap `[a..13, 1]` for `a ∈ [2..12]`), filling every other position with an available fixed tile or a wildcard.
   - Memoize failed states `(remaining fixed counts, wilds left)`.
4. Completeness argument: with at most two wildcards and a minimum group size of 3, every group in any valid partition contains at least one fixed tile. Choosing the anchor’s true group in each step therefore finds every possible partition. Backtracking explores alternate wildcard placements and restores state on failure.
5. The result includes displayed groups with each tile’s physical identity and the face it represents (`GroupTile.represents`), used by the results UI to show valid combinations.

Performance: 2,000 random 14-tile checks finish in roughly 0.2–0.5 s in tests; 500 randomly generated valid hands (including wildcards and false jokers) are all recognized with exact 14-tile partitions.

### Win metadata
- `sevenPairs`: true when the partition is seven pairs.
- `okeyDiscard`: true when the **final discarded physical tile is a real Okey wildcard**. Discarding a false joker last does **not** earn this bonus — it is not a real Okey tile.
- `discardedTile`: the final discard (also appended to the public discard pile).

## 7. Stock exhaustion and drawn rounds

- You cannot pass while stock tiles remain.
- When the stock is empty and it is your turn to draw, you may:
  - take the last discard (it is locked like any taken discard) and attempt to win, or
  - choose **End round** (`game:pass`), which ends the round as a draw.
- A drawn round awards no points and no round win, but counts as a played round (`roundsPlayed + 1`) toward round-limit end conditions.
- No automatic move is ever invented for an absent player.

## 8. Default scoring — “Classic 20”

Each active player starts at **20** points (configurable). The winner’s score is unchanged; **every other active player loses the penalty** (one opponent in a 2-player game, two in a 3-player game, three in a 4-player game):

| Situation | Penalty charged to each opponent | Default |
| --- | --- | --- |
| Ordinary win (runs + sets) | `normalWinPenalty` | 2 |
| Seven pairs win | `sevenPairsPenalty` | 4 |
| Final discard is a real Okey tile | `okeyDiscardPenalty` | 4 |
| Seven pairs **and** Okey discard | `max(normal, sevenPairs, okeyDiscard)` — never summed | 4 |
| Drawn round | 0 | 0 |

The server computes the single largest applicable penalty from the host’s settings; bonuses do not stack.

### Configurable settings (host, lobby only)

Validated by `validateMatchSettings` on the server and shared with the UI:

| Setting | Range | Default |
| --- | --- | --- |
| `playerCount` | 2 · 3 · 4 | 4 (Classic) |
| `startingPoints` | 10–50, step 5 | 20 |
| `normalWinPenalty` | 1–10 | 2 |
| `sevenPairsPenalty` | 1–10 | 4 |
| `okeyDiscardPenalty` | 1–10 | 4 |
| `endCondition` | `score-zero` · `rounds` · `either` | `score-zero` |
| `roundLimit` | 1–30 | 5 (only used by `rounds` / `either`) |

- `score-zero`: match ends after a round in which any player’s score is ≤ 0.
- `rounds`: match ends after exactly `roundLimit` rounds regardless of scores.
- `either`: ends on whichever happens first.

### Match ranking & tie-breaks (2, 3 or 4 active seats)

`buildMatchResult` sorts the active players by:

1. Higher score.
2. More rounds won.
3. Lower seat number (deterministic final fallback ensuring one winner).
4. In an abandoned match, the forfeiting player is always ranked last; the remaining active players use the same ordering on current scores.
5. Match results therefore contain 2, 3 or 4 ranking rows depending on the configured table size.

The ranking entries are enriched with player names on the server so results remain readable even if a player leaves afterwards.

## 9. Disconnects, leaving and timeout policy

All timeouts are configurable by the operator (environment variables); defaults below.

| Event | Behaviour |
| --- | --- |
| Network drop / app switch / phone lock / refresh | Socket disconnects, player is marked offline (dashed chip + “Offline”), hand/seat/turn are preserved, system notice added. No tile is auto-discarded and no move is invented. |
| Reconnect (same HttpOnly session cookie) | Server restores the same seat and private hand; client re-syncs via `room:sync`/`room:state`. If it is their turn, the disconnect-turn timer is cancelled. |
| Lobby seat offline | Held for **5 minutes** (`LOBBY_SEAT_GRACE_MS`). Reconnect cancels removal. Otherwise the seat is freed and others see the table size drop. |
| Host offline | Host privileges pass to the next connected player after **10 seconds** (`HOST_TRANSFER_GRACE_MS`). A returning former host does not automatically regain host. |
| Disconnected player on turn | Table waits up to **90 seconds** (`TURN_GRACE_MS`). If still offline when the timer fires, the match ends as **abandoned**: no auto-move, the disconnected player is ranked last, remaining players are ranked by current score, and the match result is shown/recoverable when they return. |
| Explicit “Leave table” during an active match (including between rounds) | Immediate **forfeit**: the match ends as abandoned for everyone, the leaver is ranked last, and their seat is removed. Confirmation warns clearly. |
| Explicit leave from lobby or finished match | Seat is freed immediately; host transfers if needed; in a finished match other players keep the result screen (names preserved in ranking). |
| Idle/empty rooms | Housekeeping sweep deletes rooms with no connected players after **2 hours** (`ROOM_IDLE_TTL_MS`). Expired codes return “table does not exist or has expired”. |

## 10. Variants intentionally excluded

- Okey 101 (opening sums, doubles opening, penalties) — not implemented.
- Partnerships (opposite players as a team).
- Single-color doubling / house bonuses.
- Gösterme (showing the indicator’s twin for 1 point before first draw).
- Claiming/taking the indicator tile as a last draw — the indicator never enters play.
- Auto-play or AI takeover for absent players.

Keeping one unambiguous ruleset is deliberate; adding variants later should be done as explicit, documented rule flags rather than silent changes.


## 11. Physical tile & rack reference

- Standard Turkish melamine Okey tiles are commonly sold with a **27 × 40 mm** footprint (some sets list 4 × 2.7 cm face dimensions, with 5–9 mm thickness). ILLYRIAN OKEY uses the 27 : 40 aspect ratio (`0.675`) for every tile, from the rack to result groups, via the single token file `src/lib/tileMetrics.ts`.
- Classic Okey racks (*ıstaka*) are typically about **43–44 cm long, 7.5–8 cm high and deep**. On a phone, the rack is a **two-row wooden tray with 12 fixed logical slots per row** (24 slots total). Landscape shows both rows and all 12 columns at once, sized from 30 px to 46 px wide while keeping the 27 : 40 tile ratio; portrait shows eight comfortable columns at a time and lets the board scroll horizontally rather than squeezing tiles. Empty slots are real, visible sockets — moving tiles leaves the source slot empty and never compacts gaps automatically.
- Drag interactions snap to the grid: release on an empty slot to move there, on another tile's centre to swap the two tiles, or at an occupied tile's edge / the gap between tiles to insert and shift the row (falling back to a swap only when a row is completely full). The nearest valid slot is highlighted and an insertion caret previews shifts while dragging, so players never need pixel-perfect placement. **Groups** mode adds or closes real empty gap slots before a tile (a row must have free capacity), and color/number sorts are live views that leave the saved manual arrangement intact.

## 12. Brand asset source

The double-headed eagle in the ILLYRIAN OKEY crest is taken from the **Flag of Albania** SVG on Wikimedia Commons (public domain; flag artwork by Sadik Kaceli, based on the Albanian coat of arms; https://commons.wikimedia.org/wiki/File:Flag_of_Albania.svg). It is rendered in antique gold inside an original tile-shaped crest. No copyrighted commercial logo is used.
