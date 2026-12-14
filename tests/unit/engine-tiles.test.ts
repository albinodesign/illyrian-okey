import { describe, expect, it } from 'vitest';
import {
  buildTileSet,
  dealRound,
  FULL_DECK_SIZE,
  isRealOkey,
  okeyFaceFromIndicator,
  shuffleTiles,
} from '../../src/engine/tiles';
import { countAllTiles, createRound, assertTileConservation, discardTile } from '../../src/engine/round';
import { GameRuleError, TILE_COLORS, type NumberTile, type Seat } from '../../src/engine/types';
import { seededRandomInt } from './helpers';

describe('tile set', () => {
  it('contains exactly 106 physical tiles', () => {
    expect(buildTileSet()).toHaveLength(106);
  });

  it('has 104 numbered tiles: two of every color-number combination', () => {
    const tiles = buildTileSet();
    const numbered = tiles.filter((t): t is NumberTile => t.kind === 'number');
    expect(numbered).toHaveLength(104);
    for (const color of TILE_COLORS) {
      for (let n = 1; n <= 13; n++) {
        const matching = numbered.filter((t) => t.color === color && t.number === n);
        expect(matching).toHaveLength(2);
        expect(new Set(matching.map((t) => t.id)).size).toBe(2);
        expect(new Set(matching.map((t) => t.copy))).toEqual(new Set([0, 1]));
      }
    }
  });

  it('contains two false jokers', () => {
    const tiles = buildTileSet();
    const falseJokers = tiles.filter((t) => t.kind === 'false-joker');
    expect(falseJokers).toHaveLength(2);
    expect(new Set(falseJokers.map((t) => t.id)).size).toBe(2);
  });

  it('gives every physical tile a unique ID (duplicates stay distinguishable)', () => {
    const tiles = buildTileSet();
    expect(new Set(tiles.map((t) => t.id)).size).toBe(106);
    // The two physical copies of a face must not share an ID.
    const red7 = tiles.filter((t) => t.kind === 'number' && t.color === 'red' && t.number === 7);
    expect(red7[0]!.id).not.toBe(red7[1]!.id);
  });
});

describe('shuffle', () => {
  it('is a deterministic permutation for a seeded random source', () => {
    const deck = buildTileSet();
    const a = shuffleTiles(deck, seededRandomInt(42));
    const b = shuffleTiles(deck, seededRandomInt(42));
    const c = shuffleTiles(deck, seededRandomInt(43));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a).not.toEqual(deck);
    expect(new Set(a.map((t) => t.id)).size).toBe(106);
    expect([...a].map((t) => t.id).sort()).toEqual([...deck].map((t) => t.id).sort());
  });

  it('does not mutate the original deck', () => {
    const deck = buildTileSet();
    const before = deck.map((t) => t.id);
    shuffleTiles(deck, seededRandomInt(7));
    expect(deck.map((t) => t.id)).toEqual(before);
  });

  it('produces a roughly uniform first tile over many seeded shuffles', () => {
    const deck = buildTileSet();
    const counts = new Map<string, number>();
    for (let seed = 1; seed <= 3000; seed++) {
      const shuffled = shuffleTiles(deck, seededRandomInt(seed));
      const id = shuffled[0]!.id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    // 3000 samples over 106 tiles: expect ~28 each; check no tile is wildly over/under represented.
    expect(counts.size).toBeGreaterThan(95);
    for (const count of counts.values()) {
      expect(count).toBeLessThan(70);
    }
  });

  it('rejects a broken random source', () => {
    const deck = buildTileSet();
    expect(() => shuffleTiles(deck, (max) => max)).toThrow();
    expect(() => shuffleTiles(deck, () => -1)).toThrow();
  });
});

describe('indicator and Okey', () => {
  it('uses the next number in the same color', () => {
    expect(okeyFaceFromIndicator({ color: 'blue', number: 9 })).toEqual({ color: 'blue', number: 10 });
    expect(okeyFaceFromIndicator({ color: 'red', number: 1 })).toEqual({ color: 'red', number: 2 });
    expect(okeyFaceFromIndicator({ color: 'yellow', number: 12 })).toEqual({ color: 'yellow', number: 13 });
  });

  it('wraps 13 to 1', () => {
    expect(okeyFaceFromIndicator({ color: 'red', number: 13 })).toEqual({ color: 'red', number: 1 });
    expect(okeyFaceFromIndicator({ color: 'black', number: 13 })).toEqual({ color: 'black', number: 1 });
  });

  it('identifies exactly the two real Okey tiles as wild', () => {
    const deck = buildTileSet();
    const okey = { color: 'blue' as const, number: 10 };
    const real = deck.filter((t) => isRealOkey(t, okey));
    expect(real).toHaveLength(2);
  });
});

describe('dealing', () => {
  const deck = shuffleTiles(buildTileSet(), seededRandomInt(1234));

  it.each([0, 1, 2, 3] as Seat[])('deals 15 to starter %i, 14 to others, 48 stock, 1 indicator', (starter) => {
    const dealt = dealRound(deck, starter);
    expect(dealt.hands[starter]).toHaveLength(15);
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      if (seat !== starter) expect(dealt.hands[seat]).toHaveLength(14);
    }
    expect(dealt.stock).toHaveLength(48);
    expect(dealt.indicator.kind).toBe('number');
    expect(dealt.okey).toEqual(okeyFaceFromIndicator(dealt.indicator));

    const allIds = [
      dealt.indicator.id,
      ...dealt.hands.flat().map((t) => t.id),
      ...dealt.stock.map((t) => t.id),
    ];
    expect(allIds).toHaveLength(106);
    expect(new Set(allIds).size).toBe(106);
    expect(new Set(allIds)).toEqual(new Set(deck.map((t) => t.id)));
  });

  it('never picks a false joker as the indicator, even at the top of the deck', () => {
    const falseJokers = deck.filter((t) => t.kind === 'false-joker');
    const rest = deck.filter((t) => t.kind !== 'false-joker');
    const rigged = [...falseJokers, ...rest];
    const dealt = dealRound(rigged, 0);
    expect(dealt.indicator.kind).toBe('number');
    expect(dealt.indicator.id).toBe(rest[0]!.id);
    // Both false jokers are still in play (dealt to player 0 as part of its 15).
    expect(dealt.hands.flat().filter((t) => t.kind === 'false-joker')).toHaveLength(2);
  });

  it('rejects malformed decks', () => {
    expect(() => dealRound(deck.slice(0, 105), 0)).toThrow();
    expect(() => dealRound([...deck.slice(0, 105), deck[0]!], 0)).toThrow();
  });
});

describe('round initialization', () => {
  it('starts with the starter holding 15 and the phase awaiting their first discard', () => {
    const deck = shuffleTiles(buildTileSet(), seededRandomInt(9));
    for (const starter of [0, 1, 2, 3] as Seat[]) {
      const round = createRound({ roundNumber: 1, starterSeat: starter, deck });
      expect(round.phase).toBe('awaiting-first-discard');
      expect(round.turnSeat).toBe(starter);
      expect(round.hands[starter]).toHaveLength(15);
      expect(round.stock).toHaveLength(48);
      expect(round.discards).toHaveLength(0);
      expect(countAllTiles(round)).toBe(FULL_DECK_SIZE);
      assertTileConservation(round);
    }
  });

  it('only lets the starter make the first discard', () => {
    const deck = shuffleTiles(buildTileSet(), seededRandomInt(11));
    const round = createRound({ roundNumber: 1, starterSeat: 2, deck });
    expect(() => discardTile(round, 3, round.hands[3][0]!.id)).toThrowError(GameRuleError);
    expect(round.hands[2]).toHaveLength(15);
  });

  it('rejects invalid decks', () => {
    const deck = buildTileSet();
    expect(() => createRound({ roundNumber: 1, starterSeat: 0, deck: deck.slice(0, 105) })).toThrow();
    expect(() =>
      createRound({ roundNumber: 1, starterSeat: 0, deck: [...deck.slice(0, 105), deck[0]!] }),
    ).toThrow();
  });
});
