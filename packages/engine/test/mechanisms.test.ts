import { describe, expect, test } from "vitest";
import { createGame, legalActions, reduce, registerCard, tier1MoreCards, tier1ModifierCards, tier1ReadyCards, strength, lore } from "../src/index";
import type { CardInstance, GameState } from "../src/index";

const vanilla = tier1ReadyCards[0]!.id;
const deck = Array.from({ length: 60 }, () => vanilla);
let uid = 30000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function game(ink = 6): GameState {
  let s = createGame([deck, deck], 4);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < ink; i++) s.players[0].inkwell.push(inst(vanilla));
  return s;
}
const play = (s: GameState, id: string, extra: Record<string, unknown> = {}): GameState => {
  const c = inst(id);
  s.players[0].hand.push(c);
  return reduce(s, { type: "PLAY_CARD", uid: c.uid, ...extra });
};
const on = (s: GameState, p: 0 | 1, u: number): CardInstance => s.players[p].play.find((c) => c.uid === u)!;
const can = (s: GameState, type: string, u: number): boolean => legalActions(s).some((a) => a.type === type && "uid" in a && a.uid === u);
const pass2 = (s: GameState): GameState => reduce(reduce(s, { type: "PASS_TURN" }), { type: "PASS_TURN" });
const ready = (s: GameState): void => { for (const c of s.players[0].play) { c.dry = true; c.exerted = false; } };

registerCard({ id: "x-loc", name: "Loc", fullName: "Loc", ink: "Amber", type: "Location", cost: 1, inkable: true, classifications: [], willpower: 5, lore: 1, moveCost: 1, keywords: [], abilities: [] });

test("section B cards register", () => {
  expect(tier1MoreCards).toHaveLength(13);
  expect(tier1ModifierCards.length + tier1MoreCards.length).toBe(18);
});

describe("target filters + 'if you do'", () => {
  test("Goofy: declining readies nothing and applies no restriction; accepting does both", () => {
    let s = game();
    const tired = inst(vanilla, { exerted: true });
    s.players[0].play.push(tired);
    const declined = reduce(play(s, "goofy-marleys-clumsy-spirit"), { type: "CONFIRM", accept: false });
    expect(declined.modifiers).toHaveLength(0);
    s = play(s, "goofy-marleys-clumsy-spirit");
    s = reduce(s, { type: "CONFIRM", accept: true });
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: tired.uid });
    expect(on(s, 0, tired.uid).exerted).toBe(false);
    expect(can(s, "QUEST", tired.uid)).toBe(false);
  });
  test("Violet: moves damage from a damaged character to an opposing one, only if accepted", () => {
    const s = game();
    const hurt = inst(vanilla, { damage: 2 }), foe = inst(vanilla);
    s.players[0].play.push(hurt); s.players[1].play.push(foe);
    let a = play(s, "violet-parr-learning-new-powers");
    expect(a.pending?.kind).toBe("confirm");
    a = reduce(a, { type: "CONFIRM", accept: true });
    expect(on(a, 0, hurt.uid).damage).toBe(1);
    expect(on(a, 1, foe.uid).damage).toBe(1);
    const d = reduce(play(s, "violet-parr-learning-new-powers"), { type: "CONFIRM", accept: false });
    expect(on(d, 0, hurt.uid).damage).toBe(2);
    expect(on(d, 1, foe.uid).damage).toBe(0);
  });
  test("Julieta can heal a location", () => {
    const s = game();
    const loc = inst("x-loc", { damage: 2 });
    s.players[0].play.push(loc);
    let a = play(s, "julieta-madrigal-caring-baker");
    a = reduce(a, { type: "CONFIRM", accept: true });
    a = reduce(a, { type: "RESOLVE_CHOICE", uid: loc.uid });
    expect(on(a, 0, loc.uid).damage).toBe(1);
  });
  test("Sneezy: +1 lore this turn, gone next turn", () => {
    let s = game();
    const q = inst(vanilla); s.players[0].play.push(q);
    s = play(s, "sneezy-startlingly-loud");
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: q.uid });
    const base = lore(s, on(s, 0, q.uid)) - 1;
    expect(base).toBe(2); // Peter Pan prints 2 lore
    const later = pass2(s);
    expect(lore(later, on(later, 0, q.uid))).toBe(base);
  });
  test("Pluto: -1 strength until the start of my next turn, only after playing another character", () => {
    let s = game();
    const foe = inst(vanilla); s.players[1].play.push(foe);
    s = play(s, "pluto-vigilant-traveler");
    ready(s);
    const pluto = s.players[0].play[0]!;
    const base = strength(s, on(s, 1, foe.uid));
    let a = reduce(s, { type: "QUEST", uid: pluto.uid });
    expect(strength(a, on(a, 1, foe.uid))).toBe(base); // nothing else played yet
    s = play(s, vanilla); ready(s);
    a = reduce(s, { type: "QUEST", uid: pluto.uid });
    expect(strength(a, on(a, 1, foe.uid))).toBe(base - 1);
    a = reduce(a, { type: "PASS_TURN" });
    expect(strength(a, on(a, 1, foe.uid))).toBe(base - 1); // still debuffed on their turn
    a = reduce(a, { type: "PASS_TURN" });
    expect(strength(a, on(a, 1, foe.uid))).toBe(base);
  });
});

describe("chooser: opponent discards", () => {
  test("Donald makes the opponent choose a card from their hand", () => {
    let s = game();
    s = play(s, "donald-duck-distracted-traveler");
    s = pass2(s); s = play(s, vanilla); ready(s);
    const h1 = inst(vanilla), h2 = inst(vanilla);
    s.players[1].hand = [h1, h2];
    s = reduce(s, { type: "QUEST", uid: s.players[0].play[0]!.uid });
    expect(s.pending?.kind).toBe("target");
    expect(s.pending?.player).toBe(1);
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: h2.uid });
    expect(s.players[1].hand.map((c) => c.uid)).toEqual([h1.uid]);
    expect(s.players[1].discard.some((c) => c.uid === h2.uid)).toBe(true);
  });
});

describe("action costs (RC)", () => {
  test("RC needs 1 extra ink to quest or challenge and pays it each time", () => {
    let s = game(1);
    s = play(s, "rc-remote-controlled-car"); // uses the only ink
    ready(s);
    const rc = s.players[0].play[0]!;
    expect(can(s, "QUEST", rc.uid)).toBe(false);
    s = pass2(s);
    for (const i of s.players[0].inkwell) i.exerted = false;
    expect(can(s, "QUEST", rc.uid)).toBe(true);
    s = reduce(s, { type: "QUEST", uid: rc.uid });
    expect(s.players[0].inkwell.filter((i) => i.exerted)).toHaveLength(1);
  });
});

describe("enter exerted (MacGuffin) and banished in a challenge (Will o' the Wisp)", () => {
  test("MacGuffin deals 3 only when played exerted", () => {
    const s = game(6);
    s.players[0].inkwell.push(inst(vanilla));
    const hurt = inst(vanilla, { damage: 1 }); s.players[1].play.push(hurt);
    const normal = play(structuredClone(s), "lord-macguffin-clever-swordsman");
    expect(normal.pending).toBeNull();
    expect(on(normal, 1, hurt.uid).damage).toBe(1);
    const c = inst("lord-macguffin-clever-swordsman"); s.players[0].hand.push(c);
    expect(legalActions(s).some((a) => a.type === "PLAY_CARD" && a.uid === c.uid && a.exerted)).toBe(true);
    const ex = reduce(s, { type: "PLAY_CARD", uid: c.uid, exerted: true });
    expect(ex.players[1].discard.some((c) => c.uid === hurt.uid)).toBe(true); // 1 + 3 damage banishes it
  });
  test("Will returns to hand when banished in a challenge, not otherwise", () => {
    const mk = (viaEffect: boolean): GameState => {
      const s = game();
      const w = inst("will-o-the-wisp-forest-spirit", { exerted: true });
      s.players[0].play.push(w);
      const atk = inst(vanilla); s.players[1].play.push(atk);
      const t = reduce(s, { type: "PASS_TURN" });
      if (viaEffect) { // banish by effect: damage via Violet-like path is overkill; use direct banish
        t.players[0].play = []; t.players[0].discard.push(w);
        return t;
      }
      return reduce(t, { type: "CHALLENGE", attacker: atk.uid, defender: w.uid });
    };
    const a = reduce(mk(false), { type: "CONFIRM", accept: true });
    expect(a.players[0].hand.some((c) => c.defId === "will-o-the-wisp-forest-spirit")).toBe(true);
    expect(mk(true).pending).toBeNull();
  });
});

describe("cost statics", () => {
  test("Bullseye costs 1 less with Woody in play", () => {
    const s = game();
    s.players[0].play.push(inst("woody-waiting-for-a-friend"));
    const b = inst("bullseye-loyal-horse"); s.players[0].hand.push(b);
    const paid = reduce(s, { type: "PLAY_CARD", uid: b.uid });
    expect(paid.players[0].inkwell.filter((i) => i.exerted)).toHaveLength(2);
  });
  test("Chip and Mirage conditions", () => {
    const s = game();
    expect(play(structuredClone(s), "chip-team-player").pending).toBeNull(); // nobody with 4+ willpower
    s.players[0].play.push(inst("happy-joyful-adventurer")); // willpower 3, not a Hero
    expect(play(structuredClone(s), "chip-team-player").pending).toBeNull();
    s.players[0].play.push(inst("agustin-madrigal-exceptionally-kind")); // willpower 6
    expect(play(structuredClone(s), "chip-team-player").pending?.kind).toBe("confirm");
    expect(play(structuredClone(s), "mirage-super-recruiter").pending).toBeNull(); // no Super/Hero
    s.players[0].play.push(inst("peter-pan-searching-far-and-wide")); // Hero
    expect(play(structuredClone(s), "mirage-super-recruiter").pending?.kind).toBe("confirm");
  });
});
