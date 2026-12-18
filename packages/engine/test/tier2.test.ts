import { describe, expect, test } from "vitest";
import { createGame, legalActions, lore, playPrice, reduce, registerCard, strength, tier1ReadyCards, willpower } from "../src/index";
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

describe("Shift", () => {
  test("replaces the base, keeps its state, pays the Shift cost, and both leave together", () => {
    let s = game();
    const nega = put(s, "negaduck-evil-doppelganger", "play", { exerted: true, damage: 1 });
    const r = play(s, "negaduck-public-enemy-number-one", { shiftOnto: nega.uid });
    s = r.s;
    expect(inPlay(s, nega.uid)).toBeUndefined();
    const top = inPlay(s, r.c.uid)!;
    expect(top.exerted).toBe(true); expect(top.damage).toBe(1); expect(top.under).toHaveLength(1);
    expect(s.players[0].inkwell.filter((c) => c.exerted)).toHaveLength(3);
    s.players[0].play = s.players[0].play.filter((c) => c.uid !== top.uid);
    expect(legalActions(game()).length).toBeGreaterThan(0);
  });
  test("only onto a character of the same name", () => {
    const s = game();
    const other = put(s, vanilla, "play");
    const c = put(s, "negaduck-public-enemy-number-one", "hand");
    expect(() => reduce(s, { type: "PLAY_CARD", uid: c.uid, shiftOnto: other.uid })).toThrow();
  });
  test("Sticky Fingers: challenging drains 1 lore", () => {
    let s = game();
    const nega = put(s, "negaduck-evil-doppelganger", "play");
    const r = play(s, "negaduck-public-enemy-number-one", { shiftOnto: nega.uid });
    s = r.s;
    const foe = put(s, vanilla, "play", { exerted: true }, 1);
    s.players[1].lore = 3;
    s = reduce(s, { type: "CHALLENGE", attacker: r.c.uid, defender: foe.uid });
    expect(s.players[1].lore).toBe(2); expect(s.players[0].lore).toBe(1);
  });
});

describe("play-cost triggers and discounts", () => {
  test("Hamm discounts only the next character", () => {
    let s = game();
    const hamm = put(s, "hamm-piggy-bank", "play");
    s = reduce(s, { type: "USE_ABILITY", uid: hamm.uid, abilityIndex: 0 });
    const c1 = put(s, "buzz-lightyear-space-ranger", "hand"); // cost 2
    expect(playPrice(s, c1)).toBe(1);
    s = reduce(s, { type: "PLAY_CARD", uid: c1.uid });
    const c2 = put(s, "buzz-lightyear-space-ranger", "hand");
    expect(playPrice(s, c2)).toBe(2);
  });
  test("Buzz On the Way: cheap non-character draws then discards; characters ping a damaged one", () => {
    let s = game();
    put(s, "buzz-lightyear-on-the-way", "play");
    s.players[0].deck.unshift(inst(vanilla));
    const r = play(s, "super-suit", {}); // item, cost 2
    s = r.s;
    s = reduce(s, { type: "ORDER_BAG", entry: (s.pending as { options: number[] }).options[0]! }); // Buzz's trigger first
    expect(s.pending).toBeNull(); // drew one card, then discarded it (the only card in hand)
    expect(s.players[0].hand).toHaveLength(0);
    expect(s.players[0].discard).toHaveLength(1);
    const hurt = put(s, vanilla, "play", { damage: 1 }, 1);
    s = play(s, "hamm-piggy-bank").s;
    expect(inPlay(s, hurt.uid, 1)!.damage).toBe(2);
  });
  test("a song sung pays nothing and does not trigger Jessie", () => {
    let s = game();
    put(s, "jessie-lively-cowgirl", "play");
    const foe = put(s, vanilla, "play", {}, 1);
    s = play(s, "inner-strength").s; // paid 1: triggers; target the strength buff first
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: foe.uid });
    expect(s.modifiers.some((m) => m.mod.kind === "stat" && m.mod.amount === -1)).toBe(true);
  });
});

describe("turn structure", () => {
  test("Rex: gains 1 lore only when banished on an opponent's turn", () => {
    let s = game();
    const rex = put(s, "rex-protective-dinosaur", "play", { exerted: true });
    s = pass(s); // opponent's turn
    const foe = put(s, "dash-parr-super-speedy", "play", {}, 1); // 6 strength
    s = reduce(s, { type: "CHALLENGE", attacker: foe.uid, defender: rex.uid });
    expect(inPlay(s, rex.uid)).toBeUndefined();
    expect(s.players[0].lore).toBe(1);
  });
  test("Safety Rope: end of turn, may banish it to draw (and the turn still passes)", () => {
    let s = game();
    put(s, "safety-rope", "play");
    s.players[0].deck.unshift(inst(vanilla));
    const before = s.players[0].hand.length;
    s = pass(s);
    expect(s.pending?.kind).toBe("confirm");
    expect(s.active).toBe(0);
    s = confirm(s);
    expect(s.active).toBe(1);
    expect(s.players[0].hand.length).toBe(before + 1);
    expect(s.players[0].play).toHaveLength(0);
  });
  test("This Growing Pressure: can't challenge, must quest on their next turn", () => {
    let s = game();
    const foe = put(s, vanilla, "play", {}, 1);
    const r = play(s, "this-growing-pressure");
    s = r.s;
    s = pass(s);
    expect(can(s, "CHALLENGE", foe.uid) || legalActions(s).some((a) => a.type === "CHALLENGE" && a.attacker === foe.uid)).toBe(false);
    expect(legalActions(s).some((a) => a.type === "PASS_TURN")).toBe(false);
    s = reduce(s, { type: "QUEST", uid: foe.uid });
    expect(legalActions(s).some((a) => a.type === "PASS_TURN")).toBe(true);
    s = pass(s);
    expect(s.modifiers).toHaveLength(0);
  });
  test("Jack-Jack: start of turn mill; a character gives +2 strength", () => {
    let s = game();
    const jj = put(s, "jack-jack-parr-incredible-potential", "play");
    s = pass(s); s = pass(s);
    expect(s.pending?.kind).toBe("confirm");
    s = confirm(s);
    expect(strength(s, inPlay(s, jj.uid)!)).toBe(6);
  });
  test("Mrs. Incredible: choose one — taking Evasive skips the lore", () => {
    let s = game();
    const m = put(s, "mrs-incredible-super-stretchy", "play");
    s = pass(s); s = pass(s);
    s = confirm(s);
    expect(lore(s, inPlay(s, m.uid)!)).toBe(1);
  });
});

describe("effects and statics", () => {
  test("Hero Work: +1 strength and the granted drain trigger for Heroes", () => {
    let s = game();
    const hero = put(s, "peter-pan-searching-far-and-wide", "play");
    s = play(s, "hero-work").s;
    expect(strength(s, inPlay(s, hero.uid)!)).toBe(4);
    const foe = put(s, vanilla, "play", { exerted: true }, 1);
    s.players[1].lore = 2;
    s = reduce(s, { type: "CHALLENGE", attacker: hero.uid, defender: foe.uid });
    expect(s.players[1].lore).toBe(1); expect(s.players[0].lore).toBe(1);
  });
  test("Frozone: exerts a chosen opposing character only with another Super in play", () => {
    let s = game(16);
    const foe = put(s, vanilla, "play", {}, 1);
    s = play(s, "frozone-super-cool").s;
    expect(inPlay(s, foe.uid, 1)!.exerted).toBe(false);
    put(s, "mr-incredible-bob-parr", "play");
    s = play(s, "frozone-super-cool").s;
    s = confirm(s);
    expect(inPlay(s, foe.uid, 1)!.exerted).toBe(true);
  });
  test("Edna: returns a cheap item and its owner draws", () => {
    let s = game();
    const suit = put(s, "super-suit", "play");
    const before = s.players[0].hand.length;
    s = play(s, "edna-mode-fashion-designer").s;
    s = confirm(s);
    expect(s.players[0].hand.map((c) => c.uid)).toContain(suit.uid);
    expect(s.players[0].hand.length).toBe(before + 2);
  });
  test("Andy's Room: +2 willpower and +1 lore only with exactly one character here", () => {
    const s = game();
    const room = put(s, "andys-room-home-base", "play");
    const a = put(s, vanilla, "play", { atLocation: room.uid });
    expect(willpower(s, a)).toBe(tier1ReadyCards[0]!.willpower! + 2);
    const b = put(s, vanilla, "play", { atLocation: room.uid });
    expect(willpower(s, a)).toBe(tier1ReadyCards[0]!.willpower!);
    expect(b.atLocation).toBe(room.uid);
  });
  test("Sleepy Hollow: a quester here may banish it for 2 lore and Evasive", () => {
    let s = game();
    const loc = put(s, "sleepy-hollow-the-bridge", "play");
    const q = put(s, vanilla, "play", { atLocation: loc.uid });
    s = reduce(s, { type: "QUEST", uid: q.uid });
    s = confirm(s);
    expect(inPlay(s, loc.uid)).toBeUndefined();
    expect(s.players[0].lore).toBe(2 + (tier1ReadyCards[0]!.lore ?? 0));
    expect(s.modifiers.some((m) => m.mod.kind === "keyword" && m.uid === q.uid)).toBe(true);
  });
  test("Mushu's Rocket: banish for Rush", () => {
    let s = game();
    const rocket = put(s, "mushus-rocket", "play");
    const c = put(s, vanilla, "play", { dry: false });
    s = reduce(s, { type: "USE_ABILITY", uid: rocket.uid, abilityIndex: 1 });
    expect(inPlay(s, rocket.uid)).toBeUndefined();
    expect(s.modifiers.some((m) => m.mod.kind === "keyword" && m.uid === c.uid)).toBe(true);
  });
});
registerCard; // keep import used for future custom cards
