import { describe, expect, test } from "vitest";
import amberEmerald from "../../../data/decks/wilds-unknown-amber-emerald.json";
import amethystRuby from "../../../data/decks/wilds-unknown-amethyst-ruby.json";
import {
  HAND_SIZE, createGame, getCard, implementedCards, legalActions, reduce, validateDeck, willpower,
} from "../src/index";
import type { Action, GameState } from "../src/index";

const expand = (d: { cards: Record<string, number> }): string[] => Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id));
const AE = expand(amberEmerald), AR = expand(amethystRuby);

/** Small deterministic PRNG so fuzz runs are reproducible. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Every card of a player, wherever it is (including cards shifted under others and an action mid-resolution). */
function cardCount(s: GameState, p: 0 | 1): number {
  const pl = s.players[p];
  let n = pl.deck.length + pl.hand.length + pl.inkwell.length + pl.discard.length + pl.play.length;
  for (const c of pl.play) n += c.under?.length ?? 0;
  for (const f of s.frames) if (f.player === p && f.discardCard) n++;
  return n;
}

const FUZZ_PLAYED = new Set<string>();

describe("mulligan", () => {
  test("partial mulligan: chosen cards go back, same number drawn, hand size kept", () => {
    let s = createGame([AE, AR], 11);
    const give = s.players[0].hand.slice(0, 3).map((c) => c.uid);
    s = reduce(s, { type: "MULLIGAN", uids: give });
    expect(s.players[0].hand).toHaveLength(HAND_SIZE);
    expect(cardCount(s, 0)).toBe(60);
  });
  test("starting player decides first, then the other; main phase begins only after both", () => {
    let s = createGame([AE, AR], 12);
    expect(s.phase).toBe("mulligan");
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    expect(s.phase).toBe("mulligan");
    expect(legalActions(s).every((a) => a.type === "MULLIGAN")).toBe(true);
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    expect(s.phase).toBe("main");
  });
  test("only a mulligan is allowed during the mulligan phase", () => {
    const s = createGame([AE, AR], 13);
    expect(() => reduce(s, { type: "PASS_TURN" })).toThrow();
  });
  test("a second mulligan is not offered after you have decided", () => {
    let s = createGame([AE, AR], 14);
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    expect(legalActions(s).some((a) => a.type === "MULLIGAN")).toBe(false);
  });
});

describe("starter deck legality", () => {
  test.each([["Playful Teamwork", AE], ["Daring Heroics", AR]] as const)("%s: 60 cards, 2 inks, <=4 per name, all inkable-or-not as printed", (_n, ids) => {
    expect(validateDeck([...ids])).toEqual({ valid: true, errors: [] });
    const per = new Map<string, number>();
    for (const id of ids) per.set(id, (per.get(id) ?? 0) + 1);
    expect([...per.values()].every((n) => n <= 4)).toBe(true);
  });
  test("every registered card has consistent shape for its type", () => {
    for (const c of Object.values(implementedCards)) {
      if (c.type === "Character") expect(c.strength !== undefined && c.willpower !== undefined && c.lore !== undefined, c.id).toBe(true);
      if (c.type === "Location") expect(c.moveCost !== undefined && c.willpower !== undefined, c.id).toBe(true);
      if (c.type !== "Character" && c.type !== "Location") expect(c.strength, c.id).toBeUndefined();
      expect(c.id).toBe(c.fullName.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
    }
  });
});

describe("fuzz: both starter decks, every seed, every action", () => {
  const SEEDS = 40;
  const played = FUZZ_PLAYED;
  for (const [label, decks] of [["AE vs AR", [AE, AR]], ["AR vs AE", [AR, AE]]] as const) {
    test(`${label}: invariants hold after every action and games replay identically`, () => {
      let finished = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const rand = rng(seed * 101);
        let s = createGame([[...decks[0]], [...decks[1]]], seed);
        const history: Action[] = [];
        for (let i = 0; i < 3000 && s.phase !== "gameOver"; i++) {
          const acts = legalActions(s);
          expect(acts.length, `seed ${seed} step ${i}: a live game always has a legal action`).toBeGreaterThan(0);
          const nonPass = acts.filter((a) => a.type !== "PASS_TURN");
          const pick = nonPass.length > 0 && rand() < 0.85 ? nonPass[Math.floor(rand() * nonPass.length)]! : acts[Math.floor(rand() * acts.length)]!;
          history.push(pick);
          if (pick.type === "PLAY_CARD" || pick.type === "SING_SONG") {
            const u = pick.type === "PLAY_CARD" ? pick.uid : pick.songUid;
            const c = s.players[s.active].hand.find((x) => x.uid === u);
            if (c) played.add(c.defId);
          }
          s = reduce(s, pick);
          // invariants
          expect(cardCount(s, 0), `seed ${seed} step ${i} p0`).toBe(60);
          expect(cardCount(s, 1), `seed ${seed} step ${i} p1`).toBe(60);
          if (!s.pending && s.frames.length === 0) {
            for (const p of [0, 1] as const) for (const c of s.players[p].play) {
              const t = getCard(c.defId).type;
              if (t === "Character" || t === "Location") expect(c.damage, `${c.defId} should have been banished`).toBeLessThan(willpower(s, c));
            }
          }
          const uids = [0, 1].flatMap((p) => (["deck", "hand", "play", "inkwell", "discard"] as const).flatMap((z) => s.players[p as 0 | 1][z].map((c) => c.uid)));
          expect(new Set(uids).size).toBe(uids.length);
          if (i % 25 === 0) expect(JSON.parse(JSON.stringify(s))).toEqual(s); // plain JSON, safe for structuredClone and workers
        }
        if (s.phase === "gameOver") finished++;
        // replay determinism
        let r = createGame([[...decks[0]], [...decks[1]]], seed);
        for (const a of history) r = reduce(r, a);
        expect(r).toEqual(s);
      }
      expect(finished).toBeGreaterThan(0);
    });
  }
});

describe("reducer purity", () => {
  test("reduce never mutates its input", () => {
    let s = createGame([AE, AR], 5);
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    const before = structuredClone(s);
    reduce(s, legalActions(s)[0] as Action);
    expect(s).toEqual(before);
  });
});

describe("coverage", () => {
  test("the fuzz runs above actually play every starter card at least once", () => {
    const want = new Set([...AE, ...AR]);
    const missing = [...want].filter((id) => !FUZZ_PLAYED.has(id));
    expect(missing).toEqual([]);
  });
});
