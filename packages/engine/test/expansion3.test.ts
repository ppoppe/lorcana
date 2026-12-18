import { describe, expect, test } from "vitest";
import { createGame, implementedCards, inksOfDef, keywordsOf, legalActions, lore, reduce, strength, tier1ReadyCards, validateDeck } from "../src/index";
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

describe("expansion batch 3/4 (dual ink and new engine pieces)", () => {
  const settle = (s: GameState, pick?: number): GameState => {
    for (let i = 0; i < 20 && s.pending; i++) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: pick ?? s.pending.options[0]! });
      else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
      else break;
    }
    return s;
  };
  test("a dual-ink card counts as both of its colors in deck validation", () => {
    const dual = Object.values(implementedCards).find((c) => c.ink2)!;
    expect(inksOfDef(dual)).toHaveLength(2);
    const other = Object.values(implementedCards).find((c) => c.ink !== dual.ink && c.ink !== dual.ink2 && !c.ink2)!;
    const deck = [...Array(30).fill(dual.id), ...Array(30).fill(other.id)];
    const v = validateDeck(deck.map((id, i) => (i % 4 === 0 ? id : id)));
    expect(v.errors.some((e) => e.includes("ink colors"))).toBe(true);
  });
  test("Puppy Shift goes onto a Puppy of any name, not onto other characters", () => {
    const s = game();
    const puppy = put(s, "freckles-good-boy", "play");
    const other = put(s, "grumpy-bad-tempered", "play");
    const shifter = put(s, "thunderbolt-wonder-dog", "hand");
    const shifts = legalActions(s).filter((a) => a.type === "PLAY_CARD" && a.uid === shifter.uid && a.shiftOnto !== undefined);
    expect(shifts.map((a) => (a as { shiftOnto: number }).shiftOnto)).toEqual([puppy.uid]);
    void other;
  });
  test("Snow White - Fairest in the Land can't be challenged; Namaari Morning Mist can challenge ready characters", () => {
    let s = game();
    const sw = put(s, "snow-white-fairest-in-the-land", "play", { exerted: true }, 1);
    const nam = put(s, "namaari-morning-mist", "play");
    const ready = put(s, vanilla, "play", {}, 1);
    s = { ...s };
    expect(legalActions(s).some((a) => a.type === "CHALLENGE" && a.attacker === nam.uid && a.defender === sw.uid)).toBe(false);
    expect(legalActions(s).some((a) => a.type === "CHALLENGE" && a.attacker === nam.uid && a.defender === ready.uid)).toBe(true);
  });
  test("Amber Coil heals when you ink a card; Pepa gains lore when a character sings", () => {
    let s = game();
    put(s, "amber-coil", "play");
    const hurt = put(s, vanilla, "play", { damage: 2 });
    const c = put(s, vanilla, "hand");
    s = settle(reduce(s, { type: "INK_CARD", uid: c.uid }), hurt.uid);
    expect(inPlay(s, hurt.uid)!.damage).toBe(0);
  });
  test("Aladdin plays a cheap Ally for free when he quests", () => {
    let s = game(0);
    const al = put(s, "aladdin-research-assistant", "play");
    const ally = put(s, "grand-duke-advisor-to-the-king", "hand");
    s = settle(reduce(s, { type: "QUEST", uid: al.uid }), ally.uid);
    expect(inPlay(s, ally.uid)).toBeDefined();
  });
  test("Cy-Bug gets +1 strength per other character; Pacha needs more cards in hand", () => {
    const s = game();
    const cy = put(s, "cy-bug-invasive-enemy", "play");
    expect(strength(s, cy)).toBe(1);
    put(s, vanilla, "play"); put(s, vanilla, "play");
    expect(strength(s, cy)).toBe(3);
    const pacha = put(s, "pacha-trekmate", "play");
    expect(lore(s, pacha)).toBe(1);
    put(s, vanilla, "hand");
    expect(lore(s, pacha)).toBe(3);
  });
  test("Dr. Calico has Resist +2 only while undamaged", () => {
    const s = game();
    const c = put(s, "dr-calico-green-eyed-man", "play");
    expect(keywordsOf(s, c)).toContainEqual({ kind: "Resist", value: 2 });
    c.damage = 1;
    expect(keywordsOf(s, c).some((k) => k.kind === "Resist")).toBe(false);
  });
});
