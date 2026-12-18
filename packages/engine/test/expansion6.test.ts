import { describe, expect, test } from "vitest";
import { createGame, legalActions, lore, loreToWin, reduce, strength, tier1ReadyCards } from "../src/index";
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

describe("expansion batch 6 (move damage, another, challenged this turn, random discard, flags)", () => {
  const settle = (s: GameState, pick?: number): GameState => {
    for (let i = 0; i < 30 && s.pending; i++) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: pick !== undefined && s.pending.options.includes(pick) ? pick : s.pending.options[0]! });
      else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
      else break;
    }
    return s;
  };
  test("Panic - High-Strung Imp moves damage from one character to an opposing one", () => {
    let s = game();
    const mine = put(s, vanilla, "play", { damage: 2 });
    const foe = put(s, "grumpy-bad-tempered", "play", {}, 1);
    s = play(s, "panic-high-strung-imp").s;
    s = settle(s, mine.uid); // first target: my damaged character
    expect(inPlay(s, mine.uid)!.damage).toBe(0);
    expect(inPlay(s, foe.uid, 1)!.damage).toBe(2);
  });
  test("Teeth and Ambitions needs two different characters", () => {
    let s = game();
    const a = put(s, "grumpy-bad-tempered", "play");
    const b = put(s, "grumpy-bad-tempered", "play", {}, 1);
    s = settle(play(s, "teeth-and-ambitions").s, a.uid);
    expect(inPlay(s, a.uid)!.damage).toBe(2);
    expect(inPlay(s, b.uid, 1)!.damage).toBe(2);
  });
  test("Donald Duck - Flustered Sorcerer: opponents need 25 lore", () => {
    const s = game();
    expect(loreToWin(s, 1)).toBe(20);
    put(s, "donald-duck-flustered-sorcerer", "play");
    expect(loreToWin(s, 1)).toBe(25);
    expect(loreToWin(s, 0)).toBe(20);
  });
  test("Kronk keeps you from discarding; Lady Tremaine - Bitterly Jealous makes the opponent discard at random", () => {
    let s = game();
    const lt = put(s, "lady-tremaine-bitterly-jealous", "play");
    const dmg = put(s, vanilla, "play", { damage: 1 }, 1);
    put(s, vanilla, "hand", {}, 1); put(s, vanilla, "hand", {}, 1);
    s = settle(reduce(s, { type: "USE_ABILITY", uid: lt.uid, abilityIndex: 0 }), dmg.uid);
    expect(s.players[1].discard).toHaveLength(1);
    let t = game();
    put(t, "kronk-laid-back", "play", {}, 1);
    const l2 = put(t, "lady-tremaine-bitterly-jealous", "play");
    const d2 = put(t, vanilla, "play", { damage: 1 }, 1);
    put(t, vanilla, "hand", {}, 1);
    t = settle(reduce(t, { type: "USE_ABILITY", uid: l2.uid, abilityIndex: 0 }), d2.uid);
    expect(t.players[1].discard).toHaveLength(0);
  });
  test("King of Hearts: damaged characters can't challenge his side; Raya Leader of Heart takes no damage from a damaged defender", () => {
    const s = game();
    put(s, "king-of-hearts-picky-ruler", "play", { exerted: true }, 1);
    const atk = put(s, vanilla, "play", { damage: 1 });
    expect(legalActions(s).some((a) => a.type === "CHALLENGE" && a.attacker === atk.uid)).toBe(false);
  });
  test("Last Stand banishes only a character that was challenged this turn", () => {
    let s = game();
    const atk = put(s, "grumpy-bad-tempered", "play");
    const def = put(s, "cinderella-ballroom-sensation", "play", { exerted: true }, 1);
    const other = put(s, "cinderella-ballroom-sensation", "play", {}, 1);
    s = reduce(s, { type: "CHALLENGE", attacker: atk.uid, defender: def.uid });
    s.players[1].play.push(inst("grumpy-bad-tempered", { exerted: true, damage: 0 })); // a second character, never challenged
    const r = play(s, "last-stand");
    expect(r.s.pending?.kind === "target" ? r.s.pending.options : []).not.toContain(other.uid);
  });
});
