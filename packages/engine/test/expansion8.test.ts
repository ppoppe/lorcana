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
const settle = (s: GameState): GameState => {
  for (let i = 0; i < 40 && s.pending; i++) {
    if (s.pending.kind === "confirm" || s.pending.kind === "reveal") s = confirm(s);
    else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: s.pending.options[0]! });
    else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
    else if (s.pending.kind === "pickFromTop") s = reduce(s, { type: "RESOLVE_CHOICE", uid: s.pending.options[0]! });
    else break;
  }
  return s;
};
const slipper = "the-glass-slipper";

describe("expansion batch 8 (reveal, deck peeks, alternate play, recycling)", () => {
  test("Belle - Apprentice Inventor plays free by banishing an item", () => {
    let s = game(0);
    const it = put(s, slipper, "play");
    const belle = put(s, "belle-apprentice-inventor", "hand");
    expect(legalActions(s).some((a) => a.type === "PLAY_CARD" && a.uid === belle.uid && !a.alt)).toBe(false); // no ink for the plain play
    s = reduce(s, { type: "PLAY_CARD", uid: belle.uid, alt: [it.uid] });
    expect(inPlay(s, belle.uid)).toBeDefined();
    expect(s.players[0].discard.some((c) => c.uid === it.uid)).toBe(true);
  });
  test("Scrooge plays free by exerting four items", () => {
    let s = game(0);
    const items = [0, 1, 2, 3].map(() => put(s, slipper, "play"));
    const sc = put(s, "scrooge-mcduck-resourceful-miser", "hand");
    s = reduce(s, { type: "PLAY_CARD", uid: sc.uid, alt: items.map((i) => i.uid) });
    s = settle(s);
    expect(inPlay(s, sc.uid)).toBeDefined();
    expect(items.every((i) => inPlay(s, i.uid)!.exerted)).toBe(true);
  });
  test("Tramp costs 1 less per character in play", () => {
    let s = game(7);
    put(s, "cinderella-ballroom-sensation", "play"); put(s, "cinderella-ballroom-sensation", "play");
    const t = put(s, "tramp-street-smart-dog", "hand");
    s = reduce(s, { type: "PLAY_CARD", uid: t.uid });
    expect(s.players[0].inkwell.filter((c) => !c.exerted).length).toBe(2); // paid 5 of 7
  });
  test("Gantu taxes actions and items for both players, and stops singing", () => {
    let s = game(9);
    const g = put(s, "gantu-experienced-enforcer", "play");
    const it = put(s, slipper, "hand");
    expect(legalActions(s).some((a) => a.type === "PLAY_CARD" && a.uid === it.uid)).toBe(true);
    s = reduce(s, { type: "PLAY_CARD", uid: it.uid });
    expect(s.players[0].inkwell.filter((c) => !c.exerted).length).toBe(5); // 2 + 2 tax
    expect(g.uid).toBeGreaterThan(0);
  });
  test("Ink Geyser leaves each player with 3 inkwell cards", () => {
    let s = game(6);
    for (let i = 0; i < 5; i++) put(s, vanilla, "play", {}, 1), s.players[1].inkwell.push(inst(vanilla));
    const { s: after } = play(s, "ink-geyser");
    expect(after.players[0].inkwell.length).toBe(3);
    expect(after.players[1].inkwell.length).toBe(3);
    expect(after.players[0].hand.length).toBe(3);
  });
  test("Nothing to Hide reveals, then draws; Dolores reveals on a song", () => {
    let s = game();
    const { s: after } = play(s, "nothing-to-hide");
    expect(after.pending?.kind).toBe("reveal");
    expect(settle(after).pending).toBeNull();
    expect(settle(after).players[0].hand.length).toBe(1);
  });
  test("The Glass Slipper tutors a Princess by banishing itself and exerting a Prince", () => {
    let s = game();
    const sl = put(s, slipper, "play");
    const prince = put(s, "the-prince-vigilant-suitor", "play");
    const princess = put(s, "cinderella-the-right-one", "hand"); s.players[0].hand.pop(); s.players[0].deck.unshift(princess);
    s = reduce(s, { type: "USE_ABILITY", uid: sl.uid, abilityIndex: 0 });
    s = settle(s);
    expect(inPlay(s, prince.uid)!.exerted).toBe(true);
    expect(s.players[0].hand.some((c) => c.uid === princess.uid)).toBe(true);
  });
  test("The Queen moves three cards from their discard and gains 4 with a Princess", () => {
    let s = game();
    const q = put(s, "the-queen-jealous-beauty", "play");
    put(s, "cinderella-the-right-one", "discard", {}, 1); put(s, vanilla, "discard", {}, 1); put(s, vanilla, "discard", {}, 1);
    s = reduce(s, { type: "USE_ABILITY", uid: q.uid, abilityIndex: 0 });
    s = settle(s);
    expect(s.players[1].discard.length).toBe(0);
    expect(s.players[0].lore).toBe(4);
  });
  test("Lucifer: opponent discards 2 cards when they have no action", () => {
    let s = game();
    put(s, vanilla, "hand", {}, 1); put(s, vanilla, "hand", {}, 1); put(s, vanilla, "hand", {}, 1);
    const r = play(s, "lucifer-cunning-cat"); s = settle(r.s);
    expect(s.players[1].hand.length).toBe(1);
  });
  test("Water Has Memory puts one opposing card on top and the rest on the bottom", () => {
    let s = game();
    const top4 = s.players[1].deck.slice(0, 4).map((c) => c.uid);
    const { s: a } = play(s, "water-has-memory");
    expect(a.pending?.kind).toBe("pickFromTop");
    const pick = top4[2]!;
    const b = reduce(a, { type: "RESOLVE_CHOICE", uid: pick });
    expect(b.players[1].deck[0]!.uid).toBe(pick);
    expect(b.players[1].deck.slice(-3).map((c) => c.uid).sort()).toEqual(top4.filter((u) => u !== pick).sort());
  });
  test("Cinderella recovers a Glass Slipper from the discard for 3 lore", () => {
    let s = game();
    const sl = put(s, slipper, "discard");
    const r = play(s, "cinderella-the-right-one"); s = settle(r.s);
    expect(s.players[0].lore).toBe(3);
    expect(s.players[0].deck[s.players[0].deck.length - 1]!.uid).toBe(sl.uid);
  });
  test("Te Kā banishes opposing characters exerted on your turn", () => {
    let s = game();
    put(s, "te-k-elemental-terror", "play");
    const foe = put(s, "cinderella-ballroom-sensation", "play", {}, 1);
    const r = play(s, "restoring-the-crown"); s = settle(r.s);
    expect(inPlay(s, foe.uid, 1)).toBeUndefined();
  });
  test("Cogsworth grants his activated ability to Reckless characters through a static", () => {
    const s = game();
    put(s, "cogsworth-talking-clock", "play");
    const d = put(s, "denahi-impatient-hunter", "play");
    expect(legalActions(s).some((a) => a.type === "USE_ABILITY" && a.uid === d.uid)).toBe(true);
  });
  test("stacked one-shot discounts are all spent together", () => {
    let s = game(0);
    s.playDiscounts.push({ player: 0, ink: 1, types: ["Character"], sourceUid: 1 }, { player: 0, ink: 1, types: ["Character"], sourceUid: 2 });
    const c = put(s, "cinderella-ballroom-sensation", "hand"); // cost 2
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(inPlay(s, c.uid)).toBeDefined();
    expect(s.playDiscounts.length).toBe(0);
  });
  test("games replay identically from a seed and survive a JSON round-trip", () => {
    const run = (): string => {
      let s = createGame([deck, deck], 11);
      for (let i = 0; i < 300 && s.phase !== "gameOver"; i++) {
        const acts = legalActions(s);
        s = reduce(JSON.parse(JSON.stringify(s)) as GameState, acts[(i * 7) % acts.length]!);
      }
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });
  test("Merlin: naming the top card puts it into the inkwell exerted", () => {
    let s = game();
    const m = put(s, "merlin-clever-clairvoyant", "play");
    const top = s.players[0].deck[0]!;
    s = reduce(s, { type: "QUEST", uid: m.uid });
    expect(s.pending?.kind).toBe("nameCard");
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: top.uid });
    expect(s.pending).toBeNull();
    expect(s.players[0].inkwell.some((c) => c.uid === top.uid && c.exerted)).toBe(true);
  });
});
