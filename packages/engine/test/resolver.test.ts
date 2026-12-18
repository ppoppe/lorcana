import { beforeEach, describe, expect, test } from "vitest";
import {
  DecisionLogger, onPlay as playTrigger, advance, createGame, legalActions, pushFrame, reduce, registerCard, registerEffect, stepLogged,
} from "../src/index";
import type { AbilityDef, BagEntry, CardDefinition, CardInstance, DecisionRecord, EffectStep, GameState } from "../src/index";

declare module "../src/types" {
  interface EffectParamsMap {
    "t-mark": { v: string };
    "t-discards": undefined; "t-nest": undefined; "t-late": undefined; "t-spawn": undefined; "t-loop": undefined;
  }
}

const marks: string[] = [];
registerEffect("t-mark", (_s, c) => { marks.push(String(c.params.v)); });
registerEffect("t-discards", (s, c) => { marks.push(`discard:${s.players[c.player].discard.length}`); });
registerEffect("t-nest", (s, c) =>
  pushFrame(s, c.player, c.sourceUid, "nested", [{ effectId: "t-mark", params: { v: "inner" } }]));
registerEffect("t-late", (s, c) => { // a trigger that fires while an effect is resolving
  s.bag.push({ id: s.nextUid++, player: c.player, sourceUid: c.sourceUid, defId: "r-vanilla", name: "Late", steps: [{ effectId: "t-mark", params: { v: "late" } }] });
});
registerEffect("t-spawn", (s, c) => { // the resolving player's trigger and the opponent's trigger
  const step = (v: string): EffectStep[] => [{ effectId: "t-mark", params: { v } }];
  const mk = (player: 0 | 1, name: string): BagEntry => ({ id: s.nextUid++, player, sourceUid: c.sourceUid, defId: "r-vanilla", name, steps: step(name) });
  s.bag.push(mk(c.player, "s"), mk(c.player === 0 ? 1 : 0, "o"));
  marks.push("x");
});
registerEffect("t-loop", (s, c) => {
  s.bag.push({ id: s.nextUid++, player: c.player, sourceUid: c.sourceUid, defId: "r-vanilla", name: "Loop", steps: [{ effectId: "t-loop" }] });
});

const base: Omit<CardDefinition, "id" | "name" | "fullName"> = {
  ink: "Amber", type: "Character", cost: 1, inkable: true,
  classifications: [], strength: 1, willpower: 3, lore: 1, keywords: [], abilities: [],
};
const reg = (id: string, over: Partial<CardDefinition> = {}) =>
  registerCard({ ...base, id, name: id, fullName: id, ...over });
const onPlay = (name: string, ...steps: AbilityDef["steps"]): AbilityDef => ({ name, trigger: playTrigger(), steps });
const mark = (v: string): EffectStep => ({ effectId: "t-mark", params: { v } });

reg("r-vanilla");
reg("r-one", { abilities: [onPlay("One", mark("one"))] });
reg("r-two", { abilities: [onPlay("A1", mark("a1")), onPlay("A2", mark("a2"))] });
reg("r-same", { abilities: [onPlay("Same", mark("s1")), onPlay("Same", mark("s2"))] });
reg("r-act", { type: "Action", abilities: [onPlay("Act", mark("o1"), { effectId: "t-nest" }, mark("o2"))] });
reg("r-act-late", { type: "Action", abilities: [onPlay("ActLate", { effectId: "t-late" }, mark("after"))] });
reg("r-act-disc", { type: "Action", abilities: [onPlay("ActDisc", { effectId: "t-discards" })] });
reg("r-loop", { type: "Action", abilities: [onPlay("Loop", { effectId: "t-loop" })] });
reg("r-lonely-support", { keywords: [{ kind: "Support" }] });

const deck = Array.from({ length: 60 }, () => "r-vanilla");
let uid = 7000;
const inst = (defId: string): CardInstance => ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null });
const entry = (state: GameState, player: 0 | 1, name: string, v: string): BagEntry => ({
  id: state.nextUid++, player, sourceUid: 0, defId: "r-vanilla", name, steps: [mark(v)],
});

function game(): GameState {
  let s = createGame([deck, deck], 3);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < 3; i++) s.players[0].inkwell.push(inst("r-vanilla"));
  return s;
}

beforeEach(() => { marks.length = 0; });

describe("bag (Comprehensive Rules 7.7)", () => {
  test("a single trigger resolves with no decision", () => {
    let s = game();
    const c = inst("r-one"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(s.pending).toBeNull();
    expect(marks).toEqual(["one"]);
  });
  test("the controller chooses the order of their own triggers", () => {
    let s = game();
    const c = inst("r-two"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    const [first, second] = (s.pending as { options: number[] }).options;
    expect(legalActions(s)).toEqual([{ type: "ORDER_BAG", entry: first }, { type: "ORDER_BAG", entry: second }]);
    s = reduce(s, { type: "ORDER_BAG", entry: second! });
    expect(s.pending).toBeNull();
    expect(marks).toEqual(["a2", "a1"]);
  });
  test("identical triggers need no ordering decision", () => {
    let s = game();
    const c = inst("r-same"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(s.pending).toBeNull();
    expect(marks).toEqual(["s1", "s2"]);
  });
  test("active player resolves all of theirs first, then the bag passes to the opponent", () => {
    let s = game();
    s.bag.push(entry(s, 1, "Z", "z"), entry(s, 0, "X", "x"), entry(s, 0, "Y", "y"));
    advance(s);
    expect(s.pending).toMatchObject({ kind: "order", player: 0 });
    s = reduce(s, { type: "ORDER_BAG", entry: s.bag.find((e) => e.name === "Y")!.id });
    expect(marks).toEqual(["y", "x", "z"]);
    expect(s.bag).toHaveLength(0);
    expect(s.bagPlayer).toBeNull();
  });
  test("new triggers by the resolving player can go next; the opponent's wait their turn (rule example B)", () => {
    let s = game();
    const spawn: BagEntry = { id: s.nextUid++, player: 0, sourceUid: 0, defId: "r-vanilla", name: "X", steps: [{ effectId: "t-spawn" }] };
    s.bag.push(spawn, entry(s, 0, "Y", "y"));
    advance(s); // X vs Y: a real choice
    s = reduce(s, { type: "ORDER_BAG", entry: spawn.id });
    expect(marks).toEqual(["x"]);
    expect(s.pending).toMatchObject({ kind: "order", player: 0 }); // S (new) vs Y; the opponent's O is not offered
    expect((s.pending as { options: number[] }).options).toHaveLength(2);
    s = reduce(s, { type: "ORDER_BAG", entry: s.bag.find((e) => e.name === "s")!.id });
    expect(marks).toEqual(["x", "s", "y", "o"]);
  });
  test("a trigger waits until the current effect has completely resolved", () => {
    let s = game();
    const c = inst("r-act-late"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(marks).toEqual(["after", "late"]);
  });
});

describe("frames", () => {
  test("nested effects finish before the outer effect continues", () => {
    let s = game();
    const c = inst("r-act"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(marks).toEqual(["o1", "inner", "o2"]);
    expect(s.frames).toHaveLength(0);
  });
  test("an action is not in the discard while it resolves, and is afterwards", () => {
    let s = game();
    const c = inst("r-act-disc"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(marks).toEqual(["discard:0"]);
    expect(s.players[0].discard.map((x) => x.uid)).toEqual([c.uid]);
  });
  test("runaway resolution is stopped", () => {
    const s = game();
    const c = inst("r-loop"); s.players[0].hand.push(c);
    expect(() => reduce(s, { type: "PLAY_CARD", uid: c.uid })).toThrow(/terminate/);
  });
});

describe("optional steps", () => {
  test("no prompt when there is nothing to choose", () => {
    let s = game();
    const c = inst("r-lonely-support"); s.players[0].play.push(c);
    s = reduce(s, { type: "QUEST", uid: c.uid });
    expect(s.pending).toBeNull(); // Support has no other character to target
  });
  test("decisions are logged with the cards involved", () => {
    const logger = new DecisionLogger({ seed: 1, first: 0, decks: [deck, deck], players: ["a", "b"] });
    let s = game();
    const c = inst("r-two"); s.players[0].hand.push(c);
    s = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    stepLogged(s, 0, logger);
    const rec = logger.lines[1] as DecisionRecord;
    expect(rec.board.pending?.kind).toBe("order");
    expect(rec.board.pending?.entries?.map((e) => e.name).sort()).toEqual(["A1", "A2"]);
    expect(rec.action.type).toBe("ORDER_BAG");
  });
});
