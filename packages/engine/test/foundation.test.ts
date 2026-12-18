import { describe, expect, test } from "vitest";
import {
  addModifier, createGame, legalActions, matchesCard, playPrice, dealDamage, moveCard, advance, reduce, registerCard, tier1ReadyCards,
} from "../src/index";
import type { CardDefinition, EffectStep, CardInstance, GameState } from "../src/index";

const vanilla = tier1ReadyCards[0]!.id;
const deck = Array.from({ length: 60 }, () => vanilla);
let uid = 40000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function game(): GameState {
  let s = createGame([deck, deck], 4);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  return s;
}
const base: Pick<CardDefinition, "ink" | "cost" | "inkable" | "classifications" | "keywords" | "abilities"> = { ink: "Amber", cost: 1, inkable: true, classifications: [], keywords: [], abilities: [] };
registerCard({ ...base, id: "f-resist", name: "Resist", fullName: "Resist", type: "Character", strength: 1, willpower: 5, lore: 1, keywords: [{ kind: "Resist", value: 2 }] });
registerCard({ ...base, id: "f-loc-plus", name: "Loc+", fullName: "Loc+", type: "Location", willpower: 6, lore: 2, moveCost: 1,
  abilities: [{ name: "Bonus", trigger: { kind: "Static" }, steps: [], statics: [{ to: { self: true }, mod: { kind: "stat", stat: "lore", amount: 1 } }] }] });
registerCard({ ...base, id: "f-loc", name: "Loc", fullName: "Loc", type: "Location", willpower: 6, lore: 2, moveCost: 1 });

describe("foundation: zones, damage, game-state check", () => {
  test("Resist reduces damage but never below zero", () => {
    const s = game();
    const c = inst("f-resist"); s.players[0].play.push(c);
    dealDamage(s, c, 3);
    expect(c.damage).toBe(1);
    dealDamage(s, c, 1);
    expect(c.damage).toBe(1);
  });
  test("a willpower debuff banishes a character at the next state check", () => {
    const s = game();
    const c = inst(vanilla, { damage: 2 }); s.players[0].play.push(c); // Peter Pan: willpower 3
    addModifier(s, c.uid, c.uid, { kind: "stat", stat: "willpower", amount: -1 }, { until: "endOfTurn" });
    advance(s);
    expect(s.players[0].play).toHaveLength(0);
    expect(s.players[0].discard.some((x) => x.uid === c.uid)).toBe(true);
    expect(s.modifiers).toHaveLength(0);
  });
  test("moveCard resets the card, drops its modifiers and frees characters at a location", () => {
    const s = game();
    const loc = inst("f-loc"), c = inst(vanilla, { damage: 1, exerted: true, atLocation: loc.uid });
    s.players[0].play.push(loc, c);
    addModifier(s, loc.uid, loc.uid, { kind: "stat", stat: "lore", amount: 1 }, { until: "endOfTurn" });
    moveCard(s, loc.uid, "hand");
    expect(s.players[0].hand.map((x) => x.uid)).toEqual([loc.uid]);
    expect(s.modifiers).toHaveLength(0);
    expect(s.players[0].play[0]?.atLocation).toBeNull();
    moveCard(s, c.uid, "deck", "top");
    expect(s.players[0].deck[0]).toMatchObject({ uid: c.uid, damage: 0, exerted: false });
  });
  test("a location's lore at the start of the turn is its derived lore", () => {
    let s = game();
    s.players[0].play.push(inst("f-loc-plus")); // printed 2, static +1
    s = reduce(s, { type: "PASS_TURN" });
    s = reduce(s, { type: "PASS_TURN" }); // player 0's Set step
    expect(s.players[0].lore).toBe(3);
  });
});

test("effect step params are checked at compile time", () => {
  const ok: EffectStep = { effectId: "draw", params: { n: 1 } };
  // @ts-expect-error a typo in a param name is a type error
  const typo: EffectStep = { effectId: "draw", params: { count: 1 } };
  // @ts-expect-error unknown effect id
  const unknown: EffectStep = { effectId: "drwa", params: { n: 1 } };
  expect([ok, typo, unknown]).toHaveLength(3);
});

describe("one filter vocabulary", () => {
  test("a trigger can watch the defender role: 'whenever this is challenged'", () => {
    registerCard({ ...base, id: "f-bait", name: "Bait", fullName: "Bait", type: "Character", strength: 1, willpower: 9, lore: 1,
      abilities: [{ name: "Taunt", trigger: { kind: "On", event: { event: "challenged", subject: { side: "opposing" }, defender: { self: true } } },
        steps: [{ effectId: "gainLore", params: { n: 1 } }] }] });
    const s = game();
    const bait = inst("f-bait", { exerted: true }), atk = inst(vanilla);
    s.players[0].play.push(bait); s.players[1].play.push(atk);
    const t = reduce(s, { type: "PASS_TURN" });
    const after = reduce(t, { type: "CHALLENGE", attacker: atk.uid, defender: bait.uid });
    expect(after.players[0].lore).toBe(1);
  });
  test("filters combine exerted, cost, keyword and willpower checks", () => {
    const s = game();
    const c = inst("f-resist", { exerted: true });
    s.players[0].play.push(c);
    const who = { controller: 0 as const, sourceUid: 0 };
    expect(matchesCard(s, { exerted: true, maxCost: 1, hasKeyword: "Resist", minWillpower: 5 }, c, 0, who)).toBe(true);
    expect(matchesCard(s, { exerted: false }, c, 0, who)).toBe(false);
    expect(matchesCard(s, { maxCost: 0 }, c, 0, who)).toBe(false);
    expect(matchesCard(s, { hasKeyword: "Ward" }, c, 0, who)).toBe(false);
    expect(matchesCard(s, { side: "opposing" }, c, 0, who)).toBe(false);
  });
  test("a granted Support keyword gives the Support trigger", () => {
    let s = game();
    const a = inst(vanilla), b = inst(vanilla);
    s.players[0].play.push(a, b);
    addModifier(s, a.uid, a.uid, { kind: "keyword", keyword: { kind: "Support" } }, { until: "endOfTurn" });
    s = reduce(s, { type: "QUEST", uid: a.uid });
    expect(s.pending?.kind).toBe("confirm");
  });
});

describe("costs go through one path", () => {
  registerCard({ ...base, id: "f-song", name: "Song", fullName: "Song", type: "Song", cost: 3, abilities: [] });
  registerCard({ ...base, id: "f-bard", name: "Bard", fullName: "Bard", type: "Character", cost: 1, strength: 1, willpower: 2, lore: 1,
    abilities: [{ name: "Encore", trigger: { kind: "Static" }, steps: [], statics: [
      { to: { side: "own", types: ["Song"] }, zone: "hand", mod: { kind: "discount", ink: 1 } }] }] });

  test("another card's static can discount cards in hand without changing their cost", () => {
    const s = game();
    const song = inst("f-song"); s.players[0].hand.push(song);
    expect(playPrice(s, song)).toBe(3);
    s.players[0].play.push(inst("f-bard"));
    expect(playPrice(s, song)).toBe(2);
  });
  test("a discount does not let a cheap singer sing: singing compares against the card's cost", () => {
    const s = game();
    const song = inst("f-song"); s.players[0].hand.push(song);
    const singer = inst("f-bard"); s.players[0].play.push(singer); // cost 1 < song cost 3, even with the discount
    expect(legalActions(s).some((a) => a.type === "SING_SONG")).toBe(false);
  });
  test("an illegal action is refused by apply with the same rule legalActions uses", () => {
    const s = game();
    const c = inst("f-song"); s.players[0].hand.push(c); // no ink in the well
    expect(legalActions(s).some((a) => a.type === "PLAY_CARD")).toBe(false);
    expect(() => reduce(s, { type: "PLAY_CARD", uid: c.uid })).toThrow(/Illegal/);
  });
});
