import { describe, expect, test } from "vitest";
import {
  DecisionLogger, createGame, getCard, implementedCards, legalActions, nextFloat, parseJsonl, replayLog,
  slug, stepLogged, tier1ReadyCards,
} from "../src/index";

describe("tier 1 ready cards", () => {
  test("14 cards registered with consistent ids and sane stats", () => {
    expect(tier1ReadyCards).toHaveLength(14);
    for (const c of tier1ReadyCards) {
      expect(implementedCards[c.id]).toBe(c);
      expect(c.id).toBe(slug(c.fullName));
      expect(c.type).toBe("Character");
      expect(c.cost).toBeGreaterThan(0);
      expect(c.willpower).toBeGreaterThan(0);
    }
  });
  test("keywords are on the right cards", () => {
    const kw = (id: string) => getCard(id).keywords.map((k) => k.kind);
    expect(kw("tod-nimble-fox")).toEqual(["Evasive"]);
    expect(kw("merida-defiant-daughter")).toEqual(["Ward"]);
    expect(kw("agustin-madrigal-exceptionally-kind")).toEqual(["Support"]);
    expect(kw("dash-parr-super-speedy")).toEqual(["Rush"]);
    expect(getCard("rabbit-fed-up").keywords).toEqual([{ kind: "Challenger", value: 3 }]);
    expect(kw("peter-pan-searching-far-and-wide")).toEqual([]);
    expect(getCard("hamish-hubert-harris-troublemaking-triplets").name).toBe("Hamish, Hubert & Harris");
  });
  test("random full games with these cards finish and replay exactly", () => {
    const ids = tier1ReadyCards.map((c) => c.id);
    for (const seed of [11, 12, 13, 14]) {
      const mk = (off: number) => Array.from({ length: 60 }, (_, i) => ids[(i + off) % ids.length] as string);
      const decks: [string[], string[]] = [mk(0), mk(5)];
      const logger = new DecisionLogger({ seed, first: 1, decks, players: ["r", "r"] });
      const pick = { rngState: seed };
      let s = createGame(decks, seed, 1);
      for (let n = 0; s.phase !== "gameOver" && n < 20000; n++) {
        const legal = legalActions(s);
        s = stepLogged(s, Math.floor(nextFloat(pick) * legal.length), logger);
      }
      expect(s.phase).toBe("gameOver");
      expect(replayLog(parseJsonl(logger.toJsonl()))).toEqual(s);
    }
  });
});
