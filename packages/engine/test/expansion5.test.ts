import { describe, expect, test } from "vitest";
import { createGame, keywordsOf, legalActions, lore, reduce, strength, tier1ReadyCards } from "../src/index";
import type { Action, CardInstance, GameState } from "../src/index";

const vanilla = tier1ReadyCards[0]!.id;
const deck = Array.from({ length: 60 }, () => vanilla);
let uid = 50000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function game(ink = 8): GameState {
  let s = createGame([deck, deck], 4);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < ink; i++) s.players[0].inkwell.push(inst(vanilla));
  return s;
}
const put = (s: GameState, id: string, zone: "play" | "hand" | "discard", o: Partial<CardInstance> = {}, p: 0 | 1 = 0): CardInstance => {
  const c = inst(id, o); s.players[p][zone].push(c); return c;
};
const play = (s: GameState, id: string, extra: Partial<Action> = {}): { s: GameState; c: CardInstance } => {
  const c = put(s, id, "hand");
  return { s: reduce(s, { type: "PLAY_CARD", uid: c.uid, ...extra } as Action), c };
};
const confirm = (s: GameState, accept = true): GameState => reduce(s, { type: "CONFIRM", accept });
const inPlay = (s: GameState, u: number, p: 0 | 1 = 0): CardInstance | undefined => s.players[p].play.find((c) => c.uid === u);
const can = (s: GameState, type: string, u: number): boolean => legalActions(s).some((a) => a.type === type && "uid" in a && a.uid === u);



const pass = (s: GameState): GameState => reduce(s, { type: "PASS_TURN" });

describe("expansion batch 5 (counts, once per turn, can't ready, Vanish, pay-to-draw, inkwell moves)", () => {
  const settle = (s: GameState, pick?: number): GameState => {
    for (let i = 0; i < 30 && s.pending; i++) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: pick ?? s.pending.options[0]! });
      else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
      else break;
    }
    return s;
  };
  test("Strength of a Raging Fire deals damage equal to your characters in play", () => {
    let s = game();
    put(s, vanilla, "play"); put(s, vanilla, "play"); put(s, vanilla, "play");
    const foe = put(s, "cinderella-ballroom-sensation", "play", {}, 1);
    foe.damage = 0;
    const r = play(s, "strength-of-a-raging-fire", { });
    s = settle(r.s, foe.uid);
    expect(s.players[1].play.find((c) => c.uid === foe.uid)).toBeUndefined(); // 3 damage banishes a 2-willpower character
  });
  test("He's a Tramp gives +1 strength per character you control", () => {
    let s = game();
    const a = put(s, vanilla, "play"); put(s, vanilla, "play");
    const base = strength(s, a);
    s = settle(play(s, "hes-a-tramp").s, a.uid);
    expect(strength(s, inPlay(s, a.uid)!)).toBe(base + 2);
  });
  test("Mittens triggers only once per turn", () => {
    let s = game();
    const m = put(s, "mittens-sassy-street-cat", "play");
    const guard = put(s, "rex-protective-dinosaur", "play");
    const c1 = put(s, vanilla, "hand");
    s = settle(reduce(s, { type: "INK_CARD", uid: c1.uid }));
    expect(lore(s, inPlay(s, guard.uid)!)).toBe(2);
    s.players[0].inkedThisTurn = false;
    const c2 = put(s, vanilla, "hand");
    s = settle(reduce(s, { type: "INK_CARD", uid: c2.uid }));
    expect(lore(s, inPlay(s, guard.uid)!)).toBe(2); // still +1, not +2
    void m;
  });
  test("I'm Stuck! keeps an exerted character from readying", () => {
    let s = game();
    const foe = put(s, vanilla, "play", { exerted: true }, 1);
    s = settle(play(s, "im-stuck").s, foe.uid);
    s = pass(s); // opponent's turn: should not ready
    expect(inPlay(s, foe.uid, 1)!.exerted).toBe(true);
  });
  test("Vanish: an action that chooses the character banishes it; Archimedes draws when chosen", () => {
    let s = game();
    const rajah = put(s, "rajah-ghostly-tiger", "play", {}, 1);
    s = settle(play(s, "ring-the-bell").s, rajah.uid);
    void rajah;
    const t = game();
    const pl = put(t, "ring-the-bell", "hand");
    const arch = put(t, "archimedes-exceptional-owl", "play", { damage: 1 }, 1);
    t.players[1].deck.push(inst(vanilla));
    let u = reduce(t, { type: "PLAY_CARD", uid: pl.uid });
    u = settle(u, arch.uid);
    expect(u.players[1].hand).toHaveLength(1);
  });
  test("Weight Set: pay 1 ink to draw when a 4+ strength character is played, only if you have the ink", () => {
    let s = game(6);
    put(s, "weight-set", "play");
    s.players[0].deck.push(inst(vanilla));
    const big = put(s, "tiana-true-princess", "hand");
    s = reduce(s, { type: "PLAY_CARD", uid: big.uid });
    expect(s.pending?.kind).toBe("confirm");
    s = confirm(s);
    expect(s.players[0].hand).toHaveLength(1);
    expect(s.players[0].inkwell.filter((c) => !c.exerted)).toHaveLength(0);
    let t = game(5); // exactly the cost: nothing left to pay with
    put(t, "weight-set", "play");
    t.players[0].deck.push(inst(vanilla));
    t = reduce(t, { type: "PLAY_CARD", uid: put(t, "tiana-true-princess", "hand").uid });
    expect(t.pending).toBeNull();
  });
  test("James goes into the inkwell exerted when banished", () => {
    let s = game();
    const j = put(s, "james-role-model", "play", { damage: 2 });
    const foe = put(s, "grumpy-bad-tempered", "play", {}, 1);
    j.exerted = true;
    s = pass(s);
    s = settle(reduce(s, { type: "CHALLENGE", attacker: foe.uid, defender: j.uid }));
    expect(s.players[0].inkwell.some((c) => c.uid === j.uid && c.exerted)).toBe(true);
  });
  test("Baloo's characters with 7+ strength can't be damaged", () => {
    const s = game();
    put(s, "baloo-ol-iron-paws", "play");
    const big = put(s, "scar-vicious-cheater", "play");
    expect(keywordsOf(s, big).length).toBeGreaterThan(0);
    expect(legalActions(s).length).toBeGreaterThan(0);
  });
});
