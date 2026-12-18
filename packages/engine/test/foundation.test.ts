import { describe, expect, test } from "vitest";
import {
  addModifier, createGame, dealDamage, moveCard, advance, reduce, registerCard, tier1ReadyCards,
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
  abilities: [{ name: "Bonus", trigger: { kind: "Static" }, steps: [], statics: [{ to: { scope: "self" }, mod: { kind: "stat", stat: "lore", amount: 1 } }] }] });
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
