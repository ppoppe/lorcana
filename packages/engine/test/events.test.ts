import { beforeEach, describe, expect, test } from "vitest";
import { createGame, onPlay, playedCharacter, reduce, registerCard, registerEffect } from "../src/index";
import type { AbilityDef, CardDefinition, CardFilter, CardInstance, EventFilter, GameState } from "../src/index";

type Watch = "ownOther" | "opposing" | "any";

declare module "../src/types" {
  interface EffectParamsMap { "e-mark": { v: string } }
}

const marks: string[] = [];
registerEffect("e-mark", (_s, c) => { marks.push(String(c.params.v)); });

const base: Omit<CardDefinition, "id" | "name" | "fullName"> = {
  ink: "Amber", type: "Character", cost: 1, inkable: true,
  classifications: [], strength: 2, willpower: 3, lore: 1, keywords: [], abilities: [],
};
const reg = (id: string, over: Partial<CardDefinition> = {}) =>
  registerCard({ ...base, id, name: id, fullName: id, ...over });
const eventOf: Record<"OnPlay" | "OnQuest" | "OnChallenge" | "OnBanished", EventFilter["event"]> =
  { OnPlay: "played", OnQuest: "quested", OnChallenge: "challenged", OnBanished: "banished" };
const subjectOf = (w: Watch | undefined): CardFilter =>
  w === undefined ? { self: true } : w === "ownOther" ? { side: "own", other: true } : w === "opposing" ? { side: "opposing" } : {};
const watcher = (kind: "OnPlay" | "OnQuest" | "OnChallenge" | "OnBanished", watch: Watch | undefined, v: string, chal = false): AbilityDef => ({
  name: v, trigger: { kind: "On", event: { event: eventOf[kind], subject: subjectOf(watch), ...(kind === "OnBanished" && chal ? { inChallenge: true } : {}) } }, steps: [{ effectId: "e-mark", params: { v } }],
});

reg("e-vanilla");
reg("e-tough", { willpower: 9 });
reg("e-frail", { willpower: 1 });
reg("e-self-play", { abilities: [watcher("OnPlay", undefined, "selfPlay")] });
reg("e-watch-own", { abilities: [watcher("OnPlay", "ownOther", "ownOther")] });
reg("e-watch-opp", { abilities: [watcher("OnPlay", "opposing", "opp")] });
reg("e-watch-quest", { abilities: [watcher("OnQuest", "any", "anyQuest")] });
reg("e-self-banish", { willpower: 1, abilities: [watcher("OnBanished", undefined, "selfBanished")] });
reg("e-watch-banish", { abilities: [watcher("OnBanished", "ownOther", "friendDied")] });
reg("e-chal", { strength: 3, abilities: [watcher("OnChallenge", undefined, "iChallenged")] });
reg("e-act", { type: "Action", cost: 1 });
reg("e-cond", { abilities: [{
  name: "Cond", trigger: onPlay(),
  steps: [{ effectId: "e-mark", params: { v: "cond" }, condition: playedCharacter(true) }],
}] });

const deck = Array.from({ length: 60 }, () => "e-vanilla");
let uid = 9000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });

function game(): GameState {
  let s = createGame([deck, deck], 5);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < 6; i++) s.players[0].inkwell.push(inst("e-vanilla"));
  return s;
}
const play = (s: GameState, defId: string): GameState => {
  const c = inst(defId);
  s.players[0].hand.push(c);
  return reduce(s, { type: "PLAY_CARD", uid: c.uid });
};

beforeEach(() => { marks.length = 0; });

describe("events and the turn log", () => {
  test("playing, questing and challenging are logged; the log clears on pass", () => {
    let s = game();
    s = play(s, "e-vanilla");
    const q = s.players[0].play[0] as CardInstance; q.dry = true;
    s = reduce(s, { type: "QUEST", uid: q.uid });
    expect(s.turnLog.map((e) => e.kind)).toEqual(["played", "quested"]);
    s = reduce(s, { type: "PASS_TURN" });
    expect(s.turnLog).toEqual([]);
  });

  test("watch scopes: self, ownOther, opposing", () => {
    let s = game();
    s.players[1].play.push(inst("e-watch-opp"));
    s = play(s, "e-watch-own");
    s = play(s, "e-self-play");
    while (s.pending?.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0] as number });
    // e-watch-own sees e-self-play (ownOther); e-self-play fires for itself; opposing watcher sees both
    expect(marks.sort()).toEqual(["opp", "opp", "ownOther", "selfPlay"].sort());
  });

  test("a trigger can watch any card's quest", () => {
    let s = game();
    s.players[1].play.push(inst("e-watch-quest"));
    const q = inst("e-vanilla"); s.players[0].play.push(q);
    s = reduce(s, { type: "QUEST", uid: q.uid });
    expect(marks).toEqual(["anyQuest"]);
  });

  test("banished: the subject's own trigger fires after it left play, and watchers see it", () => {
    let s = game();
    s.players[0].play.push(inst("e-watch-banish"));
    const dying = inst("e-self-banish", { exerted: true });
    s.players[0].play.push(dying);
    s.players[0].hand = [];
    const atk = inst("e-chal"); s.players[1].play.push(atk);
    s = reduce(s, { type: "PASS_TURN" }); // player 1 active
    s = reduce(s, { type: "CHALLENGE", attacker: atk.uid, defender: dying.uid });
    expect(s.pending?.kind).toBe("order"); // two different abilities of player 0 are waiting
    while (s.pending?.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0] as number });
    expect(marks.sort()).toEqual(["friendDied", "iChallenged", "selfBanished"].sort());
    expect(s.turnLog.map((e) => e.kind).filter((k) => k === "challenged" || k === "banished")).toEqual(["challenged", "banished"]);
  });

  test("action cards are logged as played without firing their own self trigger twice", () => {
    let s = game();
    s = play(s, "e-act");
    expect(s.turnLog).toHaveLength(1);
    expect(s.turnLog[0]?.cardType).toBe("Action");
  });
});

describe("conditions", () => {
  test("'another character played this turn' is false alone, true after one", () => {
    let s = game();
    s = play(s, "e-cond");
    expect(marks).toEqual([]);
    s = play(s, "e-vanilla");
    s = play(s, "e-cond");
    expect(marks).toEqual(["cond"]);
  });

  test("an action does not satisfy a Character condition", () => {
    let s = game();
    s = play(s, "e-act");
    play(s, "e-cond");
    expect(marks).toEqual([]);
  });
});
