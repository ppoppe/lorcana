import { describe, expect, test } from "vitest";
import {
  DecisionLogger, createGame, cost, playPrice, getCard, hasKeyword, implementedCards, legalActions, nextFloat, parseJsonl,
  registerCard, replayLog, reduce, stepLogged, strength, tier1MoreCards, tier1ModifierCards, tier1ReadyCards,
} from "../src/index";
import type { CardInstance, GameState } from "../src/index";

const vanilla = tier1ReadyCards[0]!.id;
const deck = Array.from({ length: 60 }, () => vanilla);
let uid = 20000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function game(): GameState {
  let s = createGame([deck, deck], 4);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < 6; i++) s.players[0].inkwell.push(inst(vanilla));
  return s;
}
const play = (s: GameState, id: string): GameState => {
  const c = inst(id);
  s.players[0].hand.push(c);
  return reduce(s, { type: "PLAY_CARD", uid: c.uid });
};
const on = (s: GameState, p: 0 | 1, u: number): CardInstance => s.players[p].play.find((c) => c.uid === u)!;

registerCard({ // synthetic cost-reduction card (Bullseye-style)
  id: "m-cheap", name: "Cheap", fullName: "Cheap", ink: "Amber", type: "Character", cost: 3, inkable: true,
  classifications: [], strength: 1, willpower: 1, lore: 1, keywords: [],
  abilities: [{ name: "Discount", trigger: { kind: "Static" }, steps: [], statics: [{
    to: { self: true }, zone: "hand", mod: { kind: "discount", ink: 1 },
    when: { kind: "exists", filter: { side: "own", names: ["Woody"] } },
  }] }],
});

test("tier 1 modifier cards register", () => {
  expect(tier1ModifierCards).toHaveLength(5);
  for (const c of tier1ModifierCards) expect(implementedCards[c.id]).toBe(c);
});

describe("LeFou: ready + can't quest", () => {
  test("readies the target, which cannot quest this turn but can next turn", () => {
    let s = game();
    const ally = inst(vanilla, { exerted: true });
    s.players[0].play.push(ally);
    s = play(s, "lefou-instigator"); // two characters: choose
    expect(s.pending?.kind).toBe("target");
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: ally.uid });
    expect(on(s, 0, ally.uid).exerted).toBe(false);
    expect(legalActions(s).some((a) => a.type === "QUEST" && a.uid === ally.uid)).toBe(false);
    s = reduce(s, { type: "PASS_TURN" });
    s = reduce(s, { type: "PASS_TURN" });
    expect(legalActions(s).some((a) => a.type === "QUEST" && a.uid === ally.uid)).toBe(true);
  });
  test("with only itself in play it targets itself automatically", () => {
    const s = play(game(), "lefou-instigator");
    expect(s.pending).toBeNull();
    expect(s.modifiers).toHaveLength(1);
  });
});

describe("statics", () => {
  test("Bo Peep gives Woody Bodyguard only while in play, only to your Woodys", () => {
    let s = game();
    const woody = inst("woody-waiting-for-a-friend"), oppWoody = inst("woody-waiting-for-a-friend");
    s.players[0].play.push(woody); s.players[1].play.push(oppWoody);
    expect(hasKeyword(s, woody, "Bodyguard")).toBe(false);
    s = play(s, "bo-peep-caring-shepherd");
    expect(hasKeyword(s, on(s, 0, woody.uid), "Bodyguard")).toBe(true);
    expect(hasKeyword(s, on(s, 1, oppWoody.uid), "Bodyguard")).toBe(false);
  });
  test("The Queen gets +2 strength only while an opposing character is damaged", () => {
    const s = game();
    const q = inst("the-queen-evil-ruler"), foe = inst(vanilla), mine = inst(vanilla, { damage: 1 });
    s.players[0].play.push(q, mine); s.players[1].play.push(foe);
    expect(strength(s, q)).toBe(2);
    foe.damage = 1;
    expect(strength(s, q)).toBe(4);
  });
  test("a discount static lowers the price, not the cost, while the condition holds", () => {
    const s = game();
    const c = inst("m-cheap");
    s.players[0].hand.push(c);
    expect(playPrice(s, c)).toBe(3);
    s.players[0].play.push(inst("woody-waiting-for-a-friend"));
    expect(playPrice(s, c)).toBe(2);
    expect(cost(s, c)).toBe(3); // singing and "cost N or less" still see 3
    expect(legalActions(s).some((a) => a.type === "PLAY_CARD" && a.uid === c.uid)).toBe(true);
    const paid = reduce(s, { type: "PLAY_CARD", uid: c.uid });
    expect(paid.players[0].inkwell.filter((i) => i.exerted)).toHaveLength(2);
  });
});

describe("events + conditions on real cards", () => {
  test("Mickey draws on quest only after another character was played", () => {
    let s = game();
    s = play(s, "mickey-mouse-experienced-traveler");
    on(s, 0, s.players[0].play[0]!.uid).dry = true;
    const mickey = s.players[0].play[0]!;
    s = reduce(s, { type: "QUEST", uid: mickey.uid });
    expect(s.pending).toBeNull(); // condition false: no prompt
    s = reduce(s, { type: "PASS_TURN" });
    s = reduce(s, { type: "PASS_TURN" });
    s = play(s, vanilla);
    s = reduce(s, { type: "QUEST", uid: mickey.uid });
    expect(s.pending?.kind).toBe("confirm");
    const hand = s.players[0].hand.length;
    s = reduce(s, { type: "CONFIRM", accept: true });
    expect(s.players[0].hand.length).toBe(hand + 1);
  });
  test("Sleepy draws when banished only with a Seven Dwarfs or Princess in play", () => {
    const mk = (withDwarf: boolean): GameState => {
      const s = game();
      const sleepy = inst("sleepy-deep-sleeper", { exerted: true, damage: 1 });
      s.players[0].play.push(sleepy);
      if (withDwarf) s.players[0].play.push(inst("happy-joyful-adventurer"));
      const atk = inst(vanilla); s.players[1].play.push(atk);
      const t = reduce(s, { type: "PASS_TURN" });
      return reduce(t, { type: "CHALLENGE", attacker: atk.uid, defender: sleepy.uid });
    };
    expect(mk(false).pending).toBeNull();
    expect(mk(true).pending?.kind).toBe("confirm");
  });
});

test("random games with modifier cards finish and replay exactly", () => {
  const ids = [...tier1MoreCards, ...tier1ModifierCards, ...tier1ReadyCards].map((c) => c.id);
  for (const seed of [21, 22, 23]) {
    const mk = (off: number) => Array.from({ length: 60 }, (_, i) => ids[(i + off) % ids.length] as string);
    const decks: [string[], string[]] = [mk(0), mk(7)];
    const logger = new DecisionLogger({ seed, first: 0, decks, players: ["r", "r"] });
    const pick = { rngState: seed };
    let s = createGame(decks, seed, 0);
    for (let n = 0; s.phase !== "gameOver" && n < 20000; n++) {
      const legal = legalActions(s);
      s = stepLogged(s, Math.floor(nextFloat(pick) * legal.length), logger);
    }
    expect(s.phase).toBe("gameOver");
    expect(replayLog(parseJsonl(logger.toJsonl()))).toEqual(s);
  }
  expect(getCard(ids[0] as string)).toBeDefined();
});
