import { describe, expect, test } from "vitest";
import {
  DecisionLogger, actingPlayer, createGame, getCard, legalActions, nextFloat, parseJsonl, reduce,
  registerCard, replayLog, stepLogged,
} from "../src/index";
import type { CardInstance, DecisionRecord, GameState } from "../src/index";

registerCard({
  id: "w-andys-room", name: "Andy's Room", fullName: "Andy's Room - Test", ink: "Amber", type: "Location",
  cost: 3, inkable: true, classifications: [], willpower: 6, moveCost: 2, lore: 1, keywords: [], abilities: [],
});
registerCard({
  id: "w-other", name: "Other", fullName: "Other", ink: "Amber", type: "Character", cost: 2, inkable: true,
  classifications: ["Storyborn", "Ally"], strength: 1, willpower: 1, lore: 1, keywords: [], abilities: [],
});

const opts = (s: GameState): number[] | undefined =>
  s.pending && "options" in s.pending ? s.pending.options : undefined;

const WAF = "woody-waiting-for-a-friend";
const LOTT = "woody-leader-of-the-toys";
let uid = 5000;
const inst = (defId: string): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null });

function start(seed = 1, deckA = [LOTT, WAF], deckB = [WAF]): GameState {
  const mk = (ids: string[]) => Array.from({ length: 60 }, (_, i) => ids[i % ids.length] as string);
  let s = createGame([mk(deckA), mk(deckB)], seed);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  return reduce(s, { type: "MULLIGAN", uids: [] });
}

describe("pilot cards", () => {
  test("registered stats match the oracle", () => {
    const a = getCard(WAF), b = getCard(LOTT);
    expect([a.cost, a.strength, a.willpower, a.lore]).toEqual([1, 2, 2, 1]);
    expect([b.cost, b.strength, b.willpower, b.lore]).toEqual([4, 3, 4, 1]);
    expect(b.classifications).toContain("Toy");
  });

  test("Woody - Waiting for a Friend: ink, play, quest next turn", () => {
    let s = start();
    s.players[0].hand = [inst(WAF), inst(WAF)];
    s = reduce(s, { type: "INK_CARD", uid: s.players[0].hand[0]!.uid });
    const play = legalActions(s).find((a) => a.type === "PLAY_CARD")!;
    s = reduce(s, play);
    s = reduce(reduce(s, { type: "PASS_TURN" }), { type: "PASS_TURN" });
    s = reduce(s, legalActions(s).find((a) => a.type === "QUEST")!);
    expect(s.players[0].lore).toBe(1);
  });

  function setupLott(topIds: string[]) {
    const s = start();
    const lott = inst(LOTT);
    s.players[0].hand = [lott];
    for (let i = 0; i < 4; i++) s.players[0].inkwell.push(inst(WAF));
    const top = topIds.map(inst);
    s.players[0].deck = [...top, ...s.players[0].deck];
    return { s, lott, top };
  }

  test("Leader of the Toys: take a Toy, rest go to the bottom in order", () => {
    const { s, lott, top } = setupLott(["w-other", WAF, "w-andys-room", "w-other"]);
    const deckBefore = s.players[0].deck.length;
    let n = reduce(s, { type: "PLAY_CARD", uid: lott.uid });
    expect(opts(n)).toEqual([top[1]!.uid, top[2]!.uid]);
    expect(actingPlayer(n)).toBe(0);
    expect(() => reduce(n, { type: "PASS_TURN" })).toThrow();
    expect(() => reduce(n, { type: "RESOLVE_CHOICE", uid: top[0]!.uid })).toThrow(); // not eligible
    expect(legalActions(n)).toHaveLength(3); // two options + take nothing
    n = reduce(n, { type: "RESOLVE_CHOICE", uid: top[1]!.uid });
    expect(n.pending).toBeNull();
    expect(n.players[0].hand.map((c) => c.uid)).toContain(top[1]!.uid);
    expect(n.players[0].deck).toHaveLength(deckBefore - 1);
    expect(n.players[0].deck.slice(-3).map((c) => c.uid)).toEqual([top[0]!.uid, top[2]!.uid, top[3]!.uid]);
    expect(s.pending).toBeNull(); // original state untouched
  });

  test("Leader of the Toys: may take nothing; Andy's Room by name is eligible", () => {
    const { s, lott, top } = setupLott(["w-other", "w-other", "w-andys-room", "w-other"]);
    let n = reduce(s, { type: "PLAY_CARD", uid: lott.uid });
    expect(opts(n)).toEqual([top[2]!.uid]);
    const size = n.players[0].deck.length;
    n = reduce(n, { type: "RESOLVE_CHOICE" });
    expect(n.players[0].deck).toHaveLength(size);
    expect(n.players[0].deck.slice(-4).map((c) => c.uid)).toEqual(top.map((c) => c.uid));
  });

  test("Leader of the Toys: nothing eligible means no decision", () => {
    const { s, lott } = setupLott(["w-other", "w-other", "w-other", "w-other"]);
    const n = reduce(s, { type: "PLAY_CARD", uid: lott.uid });
    expect(n.pending).toBeNull();
    expect(legalActions(n).some((a) => a.type === "PASS_TURN")).toBe(true);
  });

  test("pending pick is logged with the cards seen", () => {
    const { s, lott, top } = setupLott([WAF, "w-other", "w-other", "w-other"]);
    const mk = (id: string) => Array.from({ length: 60 }, () => id);
    const logger = new DecisionLogger({ seed: 1, first: 0, decks: [mk(LOTT), mk(WAF)], players: ["h", "b"] });
    // pending record shape
    const rec = (() => {
      const l = new DecisionLogger({ seed: 1, first: 0, decks: [mk(LOTT), mk(WAF)], players: ["h", "b"] });
      const n = reduce(s, { type: "PLAY_CARD", uid: lott.uid });
      stepLogged(n, 0, l);
      return l.lines[1] as DecisionRecord;
    })();
    expect(rec.board.pending?.cards?.map((c) => c.uid)).toEqual(top.map((c) => c.uid));
    expect(rec.action).toEqual({ type: "RESOLVE_CHOICE", uid: top[0]!.uid });
  });

  test("random playouts with the pilot cards finish, stay deterministic and replay", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const mk = (id: string) => Array.from({ length: 60 }, (_, i) => (i % 2 ? id : WAF));
      const decks: [string[], string[]] = [mk(LOTT), mk(LOTT)];
      const logger = new DecisionLogger({ seed, first: 0, decks, players: ["r", "r"] });
      const pick = { rngState: seed * 7919 };
      let s = createGame(decks, seed);
      let steps = 0;
      while (s.phase !== "gameOver" && steps++ < 20000) {
        const legal = legalActions(s);
        s = stepLogged(s, Math.floor(nextFloat(pick) * legal.length), logger);
      }
      expect(s.phase).toBe("gameOver");
      expect(replayLog(parseJsonl(logger.toJsonl()))).toEqual(s);
    }
  });
});
