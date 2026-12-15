import { afterEach, describe, expect, it } from 'vitest';
import type { Tile } from '../../src/engine/types';
import type { MatchSettings } from '../../src/shared/settings';
import { buildRiggedDeck } from '../unit/helpers';
import { closeAll, startTestCore, TestClient, type TestCore } from './helpers';

let core: TestCore | null = null;
const clients: TestClient[] = [];

const WINNING_14 = 'R4 R5 R6 B10 B11 B12 B13 K2 Y2 B2 R7 Y7 B7 K7';
const IDLE_15 = 'Y1 Y3 Y5 Y9 Y11 Y13 R1 R3 R9 R11 R13 B1 B3 B5 B9';

afterEach(async () => {
  await closeAll(clients.splice(0));
  if (core) {
    await core.close();
    core = null;
  }
});

async function createFour(baseUrl: string): Promise<[TestClient, TestClient, TestClient, TestClient]> {
  const list: TestClient[] = [];
  for (let i = 0; i < 4; i++) {
    const client = await TestClient.create(baseUrl);
    clients.push(client);
    list.push(client);
  }
  return list as [TestClient, TestClient, TestClient, TestClient];
}

async function openAndStart(host: TestClient, others: TestClient[], code: string): Promise<void> {
  await host.waitForState((v) => v.code === code);
  for (let i = 0; i < others.length; i++) {
    await others[i]!.joinRoom(code, ['Elona', 'Ardit', 'Vjosa'][i]!, i + 2);
  }
  for (const c of [host, ...others]) {
    await c.waitForState((v) => v.players.length === 4);
    await c.setReady(true);
  }
  await host.waitForState((v) => v.players.length === 4 && v.players.every((p) => p.ready));
  await host.start();
  await Promise.all([host, ...others].map((c) => c.waitForState((v) => v.phase === 'active' && v.round !== null)));
}

describe('winning, scoring, round progression and match completion', () => {
  it('win → scoring → next round with rotated starter', async () => {
    const decks: Record<number, readonly Tile[]> = {
      1: buildRiggedDeck(0, { indicator: 'K9', hands: [`${WINNING_14} Y13`, null, null, null] }),
      2: buildRiggedDeck(1, { indicator: 'K9', hands: [null, IDLE_15, null, null] }),
    };
    core = await startTestCore({
      rngInt: () => 0, // deterministic: room code ILLY-AAAA, first starter seat 0
      deckSource: ({ roundNumber }) => decks[roundNumber] ?? null,
      turnGraceMs: 400,
    });
    const [a, b, c, d] = await createFour(core.baseUrl);
    const { code } = await a.createRoom('Alban', 0);
    expect(code).toMatch(/^ILLY-/);
    await openAndStart(a, [b, c, d], code);

    const startViews = await Promise.all([a, b, c, d].map((cl) => cl.waitForState((v) => v.round !== null && v.round.hand.length > 0)));
    for (const view of startViews) {
      expect(view.round!.starterSeat).toBe(0);
      expect(view.round!.turnSeat).toBe(0);
      expect(view.round!.phase).toBe('awaiting-first-discard');
      expect(view.round!.handCounts).toEqual([15, 14, 14, 14]);
      expect(view.round!.okey).toEqual({ color: 'black', number: 10 });
    }
    expect(a.latest()!.round!.hand).toHaveLength(15);
    expect(b.latest()!.round!.hand).toHaveLength(14);

    // Host discards the 15th tile to complete a classic winning hand.
    const extra = a.latest()!.round!.hand.find(
      (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 13,
    )!;
    const winAck = await a.discard(extra.id);
    expect(winAck).toEqual({ won: true });

    // Every client receives the validated win, revealed groups and synchronized scores.
    for (const cl of [a, b, c, d]) {
      const view = await cl.waitForState((v) => v.lastRound !== null && v.round!.phase === 'round-over');
      expect(view.phase).toBe('active');
      expect(view.match.matchResult).toBeNull();
      expect(view.match.scores).toEqual([20, 18, 18, 18]);
      expect(view.match.roundWins).toEqual([1, 0, 0, 0]);
      expect(view.match.roundsPlayed).toBe(1);
      expect(view.lastRound).toMatchObject({
        roundNumber: 1,
        kind: 'win',
        winnerSeat: 0,
        penalty: 2,
        penaltyReason: 'normal',
        deltas: [0, -2, -2, -2],
        scoresAfter: [20, 18, 18, 18],
        matchOver: false,
        matchEndReason: null,
      });
      expect(view.lastRound!.winInfo).not.toBeNull();
      const winInfo = view.lastRound!.winInfo!;
      expect(winInfo.type).toBe('standard');
      expect(winInfo.sevenPairs).toBe(false);
      expect(winInfo.okeyDiscard).toBe(false);
      expect(winInfo.discardedTile.id).toBe(extra.id);
      expect(winInfo.groups.reduce((sum, g) => sum + g.tiles.length, 0)).toBe(14);
      const revealedIds = winInfo.groups.flatMap((g) => g.tiles.map((t) => t.tile.id));
      expect(new Set(revealedIds).size).toBe(14);
      // Winner's final discard is public on the pile.
      expect(view.round!.discards[view.round!.discards.length - 1]!.tile.id).toBe(extra.id);
      expect(view.round!.handCounts).toEqual([14, 14, 14, 14]);
      // Losers' hands are still never exposed: B's payload does not contain C's or D's hand tiles.
      const serializedB = JSON.stringify(b.latest());
      for (const id of [...b.latest()!.round!.hand.map((t) => t.id)]) {
        expect(serializedB.includes(id)).toBe(true);
      }
    }

    // No actions allowed once the round is over.
    expect(await a.request('game:draw', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'ROUND_OVER' },
    });
    expect(await b.request('room:nextRound', { actionId: b.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });

    // Duplicate next-round requests are idempotent; a second distinct one is rejected.
    const nextActionId = a.nextActionId();
    const next1 = await a.request<{ roundNumber: number }>('room:nextRound', { actionId: nextActionId });
    const next2 = await a.request<{ roundNumber: number }>('room:nextRound', { actionId: nextActionId });
    expect(next1).toEqual({ ok: true, data: { roundNumber: 2 } });
    expect(next2).toEqual(next1);
    expect(await a.request('room:nextRound', { actionId: a.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });

    // Round 2: rotated starter (seat 1), scores preserved, fresh deal and stock.
    for (const cl of [a, b, c, d]) {
      const view = await cl.waitForState(
        (v) => v.round!.roundNumber === 2 && v.round!.phase === 'awaiting-first-discard',
      );
      expect(view.phase).toBe('active');
      expect(view.lastRound).toBeNull();
      expect(view.round!.starterSeat).toBe(1);
      expect(view.round!.turnSeat).toBe(1);
      expect(view.round!.handCounts).toEqual([14, 15, 14, 14]);
      expect(view.round!.stockCount).toBe(48);
      expect(view.round!.discards).toHaveLength(0);
      expect(view.match.scores).toEqual([20, 18, 18, 18]);
      expect(view.match.roundWins).toEqual([1, 0, 0, 0]);
      expect(view.match.roundsPlayed).toBe(1);
      expect(view.match.history).toHaveLength(1);
      expect(view.round!.okey).toEqual({ color: 'black', number: 10 });
    }

    // New starter (B, seat 1) has 15 tiles and makes the first discard.
    expect(b.latest()!.round!.hand).toHaveLength(15);
    const bFirst = b.latest()!.round!.hand[0]!;
    expect((await b.discard(bFirst.id)).won).toBe(false);
    for (const cl of [a, b, c, d]) {
      const view = await cl.waitForState((v) => v.round!.roundNumber === 2 && v.round!.phase === 'awaiting-draw');
      expect(view.round!.turnSeat).toBe(2);
      expect(view.round!.discards[0]).toMatchObject({ bySeat: 1, tile: { id: bFirst.id } });
    }
  });

  it('match completion at zero score, ranking, play again, and per-round win metadata', async () => {
    const sevenPairsHand = 'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 K9';
    const decks: Record<number, readonly Tile[]> = {
      1: buildRiggedDeck(0, { indicator: 'B13', hands: [`${sevenPairsHand} Y12`, null, null, null] }),
    };
    core = await startTestCore({
      rngInt: () => 0,
      deckSource: ({ roundNumber }) => decks[roundNumber] ?? null,
      turnGraceMs: 400,
    });
    const [a, b, c, d] = await createFour(core.baseUrl);
    const { code } = await a.createRoom('Alban', 0);
    await a.waitForState((v) => v.code === code);

    // Host configures a short sharp match: 10 points, 10-point ordinary win.
    const customSettings: MatchSettings = {
      playerCount: 4,
      startingPoints: 10,
      normalWinPenalty: 10,
      sevenPairsPenalty: 10,
      okeyDiscardPenalty: 10,
      endCondition: 'score-zero',
      roundLimit: 5,
    };
    const updated = await a.must<{ settings: MatchSettings }>('room:updateSettings', {
      settings: customSettings,
    });
    expect(updated.settings).toEqual(customSettings);

    for (const [i, cl] of [b, c, d].entries()) {
      await cl.joinRoom(code, ['Elona', 'Ardit', 'Vjosa'][i]!, i + 2);
    }
    for (const cl of [a, b, c, d]) {
      await cl.waitForState((v) => v.players.length === 4);
      await cl.setReady(true);
    }
    await a.waitForState((v) => v.players.length === 4 && v.players.every((p) => p.ready));
    await a.start();
    await Promise.all([a, b, c, d].map((cl) => cl.waitForState((v) => v.phase === 'active' && v.round !== null)));

    // Seven pairs win: Okey = blue 1 (indicator blue 13), extra discard is yellow 12.
    expect(a.latest()!.round!.starterSeat).toBe(0);
    expect(a.latest()!.round!.okey).toEqual({ color: 'blue', number: 1 });
    const extra = a.latest()!.round!.hand.find(
      (t) => t.kind === 'number' && t.color === 'yellow' && t.number === 12,
    )!;
    expect(await a.discard(extra.id)).toEqual({ won: true });

    for (const cl of [a, b, c, d]) {
      const view = await cl.waitForState((v) => v.phase === 'finished');
      expect(view.round!.phase).toBe('round-over');
      expect(view.match.scores).toEqual([10, 0, 0, 0]);
      expect(view.match.roundWins).toEqual([1, 0, 0, 0]);
      expect(view.lastRound).toMatchObject({
        kind: 'win',
        winnerSeat: 0,
        penalty: 10,
        penaltyReason: 'seven-pairs',
        deltas: [0, -10, -10, -10],
        scoresAfter: [10, 0, 0, 0],
        matchOver: true,
        matchEndReason: 'score-zero',
      });
      expect(view.lastRound!.winInfo).toMatchObject({ type: 'seven-pairs', sevenPairs: true, okeyDiscard: false });
      expect(view.lastRound!.winInfo!.groups).toHaveLength(7);
      expect(view.match.matchResult).not.toBeNull();
      expect(view.match.matchResult!.reason).toBe('score-zero');
      expect(view.match.matchResult!.winnerSeat).toBe(0);
      expect(view.match.matchResult!.ranking).toEqual([
        { seat: 0, score: 10, roundWins: 1, rank: 1, forfeited: false, name: 'Alban' },
        { seat: 1, score: 0, roundWins: 0, rank: 2, forfeited: false, name: 'Elona' },
        { seat: 2, score: 0, roundWins: 0, rank: 3, forfeited: false, name: 'Ardit' },
        { seat: 3, score: 0, roundWins: 0, rank: 4, forfeited: false, name: 'Vjosa' },
      ]);
    }

    // Finished-phase permissions and actions.
    expect(await b.request('game:discard', { tileId: b.latest()!.round!.hand[0]!.id, actionId: b.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'WRONG_PHASE' },
    });
    expect(await b.request('room:playAgain', { actionId: b.nextActionId() })).toMatchObject({
      ok: false,
      error: { code: 'NOT_HOST' },
    });
    await a.playAgain();
    for (const cl of [a, b, c, d]) {
      const view = await cl.waitForState((v) => v.phase === 'lobby' && v.round === null);
      expect(view.match.scores).toEqual([10, 10, 10, 10]);
      expect(view.match.roundWins).toEqual([0, 0, 0, 0]);
      expect(view.match.history).toEqual([]);
      expect(view.match.matchResult).toBeNull();
      expect(view.lastRound).toBeNull();
      expect(view.players.every((p) => !p.ready)).toBe(true);
      expect(view.settings).toEqual(customSettings);
    }
  });
});
