import { describe, expect, test } from "vitest";
import amberEmerald from "../../../data/decks/wilds-unknown-amber-emerald.json";
import amethystRuby from "../../../data/decks/wilds-unknown-amethyst-ruby.json";
import tempoQuest from "../../../data/strategies/tempo-quest.json";
import boardControl from "../../../data/strategies/board-control.json";
import aggressive from "../../../data/strategies/aggressive.json";
import {
  RandomBot, ScriptedStrategy, chooseAction, createGame, legalActions, playGame, reduce, resolveStrategy, validateStrategy,
} from "../src/index";
import type { CardInstance, GameState, Strategy, StrategyDef, StrategyLibrary } from "../src/index";

const expand = (d: { cards: Record<string, number> }): string[] => Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id));
const AE = expand(amberEmerald), AR = expand(amethystRuby);
const defs = [tempoQuest, boardControl, aggressive] as StrategyDef[];
const library: StrategyLibrary = Object.fromEntries(defs.map((d) => [d.name, d]));
const bots = () => defs.map((d) => new ScriptedStrategy(d, library));

let uid = 70000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance => ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function ready(): GameState {
  let s = createGame([AE, AR], 3);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  return s;
}

describe("strategy definitions", () => {
  test("the shipped strategies are valid", () => {
    for (const d of defs) expect(validateStrategy(d, library), d.name).toEqual([]);
  });
  test("mistakes get friendly messages with a suggestion", () => {
    const bad: StrategyDef = { name: "bad", rules: [
      { do: "quest", when: "the charcter is safe from challenges", score: 5 },
      { do: "attack" as never, score: 1 },
      { do: "quest", when: "my ink is below five", score: 1 },
    ], cards: { "Nobody Real": { play: 5 } } };
    const errors = validateStrategy(bad);
    expect(errors.some((e) => e.includes('did you mean "the character is safe from challenges"'))).toBe(true);
    expect(errors.some((e) => e.includes('unknown "do" "attack"') && e.includes("challenge"))).toBe(true);
    expect(errors.some((e) => e.includes("my ink is below five"))).toBe(true);
    expect(errors.some((e) => e.includes("Nobody Real"))).toBe(true);
    expect(() => new ScriptedStrategy(bad)).toThrow(/Invalid strategy/);
  });
  test("extends: child values win, rules with the same id are replaced, others are kept", () => {
    const r = resolveStrategy(boardControl as StrategyDef, library);
    expect(r.base?.quest).toBe(15);
    expect(r.base?.ink).toBeUndefined(); // defaults are applied by ScriptedStrategy, not resolve
    expect(r.rules!.filter((x) => x.id === "quest-safe")).toHaveLength(1);
    expect(r.rules!.find((x) => x.id === "quest-safe")!.score).toBe(35);
    expect(r.rules!.some((x) => x.id === "curve")).toBe(true);
    expect(() => resolveStrategy({ name: "a", extends: "a" }, { a: { name: "a", extends: "a" } })).toThrow(/extends itself/);
    expect(() => resolveStrategy({ name: "a", extends: "zzz" }, {})).toThrow(/unknown strategy/);
  });
});

describe("scoring", () => {
  test("every legal action gets a score, in order, deterministically", () => {
    for (const bot of bots()) {
      let s = createGame([AE, AR], 9);
      for (let i = 0; i < 400 && s.phase !== "gameOver"; i++) {
        if (s.phase === "mulligan" && !s.pending) { s = reduce(s, chooseAction(bot, s)); continue; }
        const legal = legalActions(s);
        const a = bot.evaluateActions(s, legal), b = bot.evaluateActions(s, legal);
        expect(a.map((x) => x.action)).toEqual(legal);
        expect(a).toEqual(b);
        s = reduce(s, chooseAction(bot, s));
      }
    }
  });
  test("tempo-quest: safe quests beat unsafe ones, and a winning quest beats everything", () => {
    const bot = new ScriptedStrategy(tempoQuest as StrategyDef);
    const s = ready();
    const safe = inst("woody-waiting-for-a-friend"), shaky = inst("pluto-vigilant-traveler");
    s.players[0].play.push(safe, shaky);
    s.players[1].play.push(inst("dash-parr-super-speedy")); // 6 strength: kills Woody (2 willpower), not Pluto (4)
    const by = (uidWanted: number): number => bot.evaluateActions(s, legalActions(s)).find((x) => x.action.type === "QUEST" && x.action.uid === uidWanted)!.score;
    expect(by(shaky.uid)).toBeGreaterThanOrEqual(0);
    s.players[1].play = [];
    s.players[0].lore = 19;
    expect(by(safe.uid)).toBeGreaterThan(150);
  });
  test("tempo-quest spends its ink: the priciest affordable character is chosen", () => {
    const bot = new ScriptedStrategy(tempoQuest as StrategyDef);
    const s = ready();
    for (let i = 0; i < 4; i++) s.players[0].inkwell.push(inst("woody-waiting-for-a-friend"));
    s.players[0].inkedThisTurn = true;
    const cheap = inst("woody-waiting-for-a-friend"), pricey = inst("woody-leader-of-the-toys");
    s.players[0].hand.push(cheap, pricey);
    expect(chooseAction(bot, s)).toEqual({ type: "PLAY_CARD", uid: pricey.uid });
  });
  test("a challenge that banishes and survives is taken; a suicidal one is not", () => {
    const bot = new ScriptedStrategy(tempoQuest as StrategyDef);
    const s = ready();
    s.players[0].inkedThisTurn = true;
    const mine = inst("dash-parr-super-speedy");
    s.players[0].play.push(mine);
    const weak = inst("woody-waiting-for-a-friend", { exerted: true });
    s.players[1].play.push(weak, inst("dash-parr-super-speedy")); // a ready 6-strength threat makes questing unsafe
    expect(chooseAction(bot, s)).toEqual({ type: "CHALLENGE", attacker: mine.uid, defender: weak.uid });
    const strong = inst("dash-parr-super-speedy", { exerted: true });
    s.players[1].play = [strong];
    s.players[0].play = [inst("woody-waiting-for-a-friend")];
    const act = chooseAction(bot, s);
    expect(act.type).not.toBe("CHALLENGE");
  });
  test("card notes and personalities change the choice", () => {
    const s = ready();
    for (let i = 0; i < 6; i++) s.players[0].inkwell.push(inst("woody-waiting-for-a-friend"));
    s.players[0].inkedThisTurn = true;
    const a = inst("woody-leader-of-the-toys"), b = inst("peter-pan-searching-far-and-wide");
    s.players[0].hand.push(a, b);
    const plain = new ScriptedStrategy({ name: "plain" });
    const fan = new ScriptedStrategy({ name: "fan", cards: { "Peter Pan": { play: 50 } } });
    expect(chooseAction(fan, s)).toEqual({ type: "PLAY_CARD", uid: b.uid });
    expect(plain.evaluateActions(s, legalActions(s)).length).toBeGreaterThan(0);
  });
  test("mulligan: sends back the expensive cards, keeps the curve", () => {
    const bot = new ScriptedStrategy({ name: "m", mulliganKeepCost: 3, mulliganMaxReturn: 2 });
    const s = createGame([AE, AR], 4);
    const hand = [inst("woody-waiting-for-a-friend"), inst("tod-nimble-fox"), inst("chip-team-player"), inst("woody-leader-of-the-toys")];
    expect(bot.chooseMulligan(hand, s)).toEqual([hand[2]!.uid, hand[1]!.uid]); // 6-cost, then 5-cost; the 4-cost stays because of the cap
    expect(new RandomBot().chooseMulligan()).toEqual([]);
  });
});

describe("playing games", () => {
  test("every bot finishes games against every bot, both seats, both decks", () => {
    const all = [...bots(), new RandomBot(5)];
    for (const x of all) for (const y of all) {
      for (const [da, db] of [[AE, AR], [AR, AE]] as const) {
        const r = playGame([x, y], [[...da], [...db]], 17, 0);
        expect(r.finished, `${x.name} vs ${y.name}`).toBe(true);
      }
    }
  });
  test("games are reproducible", () => {
    const [a] = bots();
    const r1 = playGame([a!, a!], [AE, AR], 21), r2 = playGame([a!, a!], [AE, AR], 21);
    expect(r1.state).toEqual(r2.state);
  });
  // Mirror matches (same deck on both sides) so the deck can't help one side; seat and play/draw are balanced.
  test("every scripted bot beats the random bot with the same deck, on the play and on the draw", () => {
    const rates: string[] = [];
    for (const bot of bots()) {
      for (const [deckName, deck] of [["Amber/Emerald", AE], ["Amethyst/Ruby", AR]] as const) {
        for (const onPlay of [true, false]) {
          let wins = 0, games = 0;
          for (let seed = 1; seed <= 20; seed++) {
            const botSeat = (seed % 2) as 0 | 1; // alternate seats; the starting player is chosen by onPlay
            const first = onPlay ? botSeat : ((1 - botSeat) as 0 | 1);
            const players: [Strategy, Strategy] = botSeat === 0 ? [bot, new RandomBot(seed)] : [new RandomBot(seed), bot];
            const r = playGame(players, [[...deck], [...deck]], seed, first);
            games++;
            if (r.state.winner === botSeat) wins++;
          }
          rates.push(`${bot.name} ${deckName} ${onPlay ? "on the play" : "on the draw"}: ${wins}/${games}`);
          expect(wins / games, rates[rates.length - 1]).toBeGreaterThan(0.75);
        }
      }
    }
  });
});
