import { describe, expect, test } from "vitest";
import { createGame, legalActions, reduce, registerCard, actingPlayer } from "../src/index";
import type { CardDefinition, GameState } from "../src/index";

const base: Omit<CardDefinition, "id" | "name" | "fullName"> = {
  ink: "Amber", type: "Character", cost: 1, inkable: true,
  classifications: [], strength: 2, willpower: 2, lore: 1, keywords: [], abilities: [],
};
registerCard({ ...base, id: "t-one", name: "T", fullName: "T" });
registerCard({ ...base, id: "t-big", name: "Big", fullName: "Big", strength: 3, willpower: 4 });

const deck = (n = 60) => Array.from({ length: n }, (_, i) => (i % 2 ? "t-one" : "t-big"));
const start = (seed = 1): GameState => {
  let s = createGame([deck(), deck()], seed);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  return reduce(s, { type: "MULLIGAN", uids: [] });
};

describe("setup", () => {
  test("60-card decks, 7-card hands, deterministic by seed", () => {
    const s = createGame([deck(), deck()], 42);
    expect(s.players[0].hand).toHaveLength(7);
    expect(s.players[0].deck).toHaveLength(53);
    expect(createGame([deck(), deck()], 42)).toEqual(s);
    expect(createGame([deck(), deck()], 43)).not.toEqual(s);
  });
  test("one-time mulligan keeps hand size, starter skips first draw", () => {
    let s = createGame([deck(), deck()], 7);
    expect(actingPlayer(s)).toBe(0);
    const bottom = s.players[0].hand.slice(0, 3).map((c) => c.uid);
    s = reduce(s, { type: "MULLIGAN", uids: bottom });
    expect(s.players[0].hand).toHaveLength(7);
    expect(s.players[0].deck).toHaveLength(53);
    expect(actingPlayer(s)).toBe(1);
    s = reduce(s, { type: "MULLIGAN", uids: [] });
    expect(s.phase).toBe("main");
    expect(s.players[0].hand).toHaveLength(7);
  });
  test("second player draws on their first turn", () => {
    const s = reduce(start(), { type: "PASS_TURN" });
    expect(s.players[1].hand).toHaveLength(8);
  });
});

describe("turn rules", () => {
  test("ink once per turn", () => {
    let s = start();
    const inkAct = legalActions(s).find((a) => a.type === "INK_CARD")!;
    s = reduce(s, inkAct);
    expect(s.players[0].inkwell).toHaveLength(1);
    expect(legalActions(s).some((a) => a.type === "INK_CARD")).toBe(false);
  });
  test("wet ink: cannot quest the turn played, can next turn", () => {
    let s = start();
    s = reduce(s, legalActions(s).find((a) => a.type === "INK_CARD")!);
    const play = legalActions(s).find((a) => a.type === "PLAY_CARD");
    expect(play).toBeDefined();
    s = reduce(s, play!);
    expect(legalActions(s).some((a) => a.type === "QUEST")).toBe(false);
    s = reduce(reduce(s, { type: "PASS_TURN" }), { type: "PASS_TURN" });
    expect(legalActions(s).some((a) => a.type === "QUEST")).toBe(true);
  });
  test("quest gains lore and exerts", () => {
    let s = start();
    s = reduce(s, legalActions(s).find((a) => a.type === "INK_CARD")!);
    s = reduce(s, legalActions(s).find((a) => a.type === "PLAY_CARD")!);
    s = reduce(reduce(s, { type: "PASS_TURN" }), { type: "PASS_TURN" });
    const q = legalActions(s).find((a) => a.type === "QUEST")!;
    s = reduce(s, q);
    expect(s.players[0].lore).toBe(1);
    expect(legalActions(s).some((a) => a.type === "QUEST")).toBe(false);
  });
  test("challenge: simultaneous damage, banish, damage persists", () => {
    const s = start();
    const mk = (defId: string, uid: number, exerted: boolean) =>
      ({ uid, defId, exerted, damage: 0, dry: true, atLocation: null });
    s.players[0].play.push(mk("t-big", 900, false));
    s.players[1].play.push(mk("t-one", 901, true), mk("t-big", 902, true));
    // big(3/4) vs one(2/2): defender banished, attacker takes 2 and survives
    let n = reduce(s, { type: "CHALLENGE", attacker: 900, defender: 901 });
    expect(n.players[1].discard.map((c) => c.uid)).toContain(901);
    expect(n.players[0].play[0]!.damage).toBe(2);
    // second challenge needs a ready attacker; attacker is exerted now
    expect(() => reduce(n, { type: "CHALLENGE", attacker: 900, defender: 902 })).toThrow();
    // untouched original state (purity)
    expect(s.players[1].play).toHaveLength(2);
    n = reduce(n, { type: "PASS_TURN" });
    expect(n.active).toBe(1);
  });
  test("20 lore wins; empty deck loses", () => {
    const s = start();
    s.players[0].lore = 19;
    s.players[0].play.push({ uid: 950, defId: "t-one", exerted: false, damage: 0, dry: true, atLocation: null });
    const w = reduce(s, { type: "QUEST", uid: 950 });
    expect(w.phase).toBe("gameOver");
    expect(w.winner).toBe(0);
    const d = start();
    d.players[1].deck = [];
    const l = reduce(d, { type: "PASS_TURN" });
    expect(l.winner).toBe(0);
  });
});
