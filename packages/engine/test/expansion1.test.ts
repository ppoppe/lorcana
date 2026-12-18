import { describe, expect, test } from "vitest";
import { createGame, keywordsOf, legalActions, reduce, strength, tier1ReadyCards } from "../src/index";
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

describe("expansion batch 1", () => {
  test("Doc: questing makes the next character cost 1 less", () => {
    let s = game();
    const doc = put(s, "doc-leader-of-the-seven-dwarfs", "play");
    s = reduce(s, { type: "QUEST", uid: doc.uid });
    expect(s.playDiscounts).toHaveLength(1);
  });
  test("Grumpy gives other Seven Dwarfs +1 strength, not himself", () => {
    const s = game();
    const g = put(s, "grumpy-bad-tempered", "play");
    const d = put(s, "doc-leader-of-the-seven-dwarfs", "play");
    expect(strength(s, d)).toBe(3);
    expect(strength(s, g)).toBe(3);
  });
  test("Grand Duke buffs your Princess characters", () => {
    const s = game();
    put(s, "grand-duke-advisor-to-the-king", "play");
    expect(strength(s, put(s, "snow-white-lost-in-the-forest", "play"))).toBe(3);
  });
  test("Daisy Duck's quest makes the opponent discard (they choose)", () => {
    let s = game();
    const daisy = put(s, "daisy-duck-secret-agent", "play");
    put(s, "grumpy-bad-tempered", "hand", {}, 1);
    s = reduce(s, { type: "QUEST", uid: daisy.uid });
    while (s.pending) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: s.pending.options[0]! });
      else break;
    }
    expect(s.players[1].hand).toHaveLength(0);
    expect(s.players[1].discard).toHaveLength(1);
  });
  test("HeiHei returns to hand when banished in a challenge", () => {
    let s = game();
    const foe = put(s, "grumpy-bad-tempered", "play", { exerted: false }, 1);
    s.players[0].deck.push(inst(vanilla));
    const hei = put(s, "heihei-persistent-presence", "play", { exerted: true });
    s = pass(s); // opponent's turn: grumpy challenges kuzco
    s = reduce(s, { type: "CHALLENGE", attacker: foe.uid, defender: hei.uid });
    while (s.pending) s = s.pending.kind === "confirm" ? confirm(s) : reduce(s, { type: "RESOLVE_CHOICE" });
    expect(s.players[0].hand.some((c) => c.defId === "heihei-persistent-presence")).toBe(true);
  });
  test("Namaari banishes itself to banish a chosen character", () => {
    let s = game();
    const n = put(s, "namaari-nemesis", "play");
    const foe = put(s, "grumpy-bad-tempered", "play", {}, 1);
    s = reduce(s, { type: "USE_ABILITY", uid: n.uid, abilityIndex: 0 });
    while (s.pending) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: foe.uid });
      else break;
    }
    expect(inPlay(s, n.uid)).toBeUndefined();
    expect(inPlay(s, foe.uid, 1)).toBeUndefined();
  });
  test("Cogsworth gives your other characters Resist +1", () => {
    const s = game();
    put(s, "cogsworth-grandfather-clock", "play");
    const d = put(s, "grumpy-bad-tempered", "play");
    expect(keywordsOf(s, d)).toContainEqual({ kind: "Resist", value: 1 });
  });
  test("Peter Pan's Shadow gives Rush characters Evasive", () => {
    const s = game();
    put(s, "peter-pans-shadow-not-sewn-on", "play");
    const r = put(s, "peter-pans-shadow-not-sewn-on", "play");
    expect(keywordsOf(s, r)).toContainEqual({ kind: "Evasive" });
  });
});
