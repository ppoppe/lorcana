import { describe, expect, test } from "vitest";
import {
  DecisionLogger, createGame, legalActions, parseJsonl, registerCard, replayLog, stepLogged, validateDeck,
} from "../src/index";
import type { CardDefinition, DecisionRecord } from "../src/index";

const base: Omit<CardDefinition, "id" | "name" | "fullName"> = {
  ink: "Amber", type: "Character", cost: 2, inkable: true,
  classifications: [], strength: 1, willpower: 1, lore: 1, keywords: [], abilities: [],
};
for (let i = 0; i < 15; i++) registerCard({ ...base, id: `d-a${i}`, name: `A${i}`, fullName: `A${i}` });
registerCard({ ...base, id: "d-ruby", name: "R", fullName: "R", ink: "Ruby" });
registerCard({ ...base, id: "d-steel", name: "S", fullName: "S", ink: "Steel" });
registerCard({ ...base, id: "d-v1", name: "V", fullName: "V - One" });
registerCard({ ...base, id: "d-v1-alt", name: "V", fullName: "V - One" }); // reprint, same full name

const legalDeck = Array.from({ length: 60 }, (_, i) => `d-a${i % 15}`); // 4 copies each

describe("validateDeck", () => {
  test("accepts 60 cards, <=2 inks, <=4 copies", () => {
    expect(validateDeck(legalDeck)).toEqual({ valid: true, errors: [] });
    expect(validateDeck([...legalDeck.slice(0, 59), "d-ruby"]).valid).toBe(true);
  });
  test("rejects short decks", () => {
    expect(validateDeck(legalDeck.slice(0, 59)).errors[0]).toMatch(/minimum is 60/);
  });
  test("rejects 3 ink colors", () => {
    const d = [...legalDeck.slice(0, 58), "d-ruby", "d-steel"];
    expect(validateDeck(d).errors.join()).toMatch(/3 ink colors/);
  });
  test("rejects >4 copies, counting by full name across printings", () => {
    const d = [...legalDeck.slice(0, 55), "d-v1", "d-v1", "d-v1", "d-v1-alt", "d-v1-alt"];
    expect(validateDeck(d).errors.join()).toMatch(/5 copies of "V - One"/);
  });
});

describe("decision logger", () => {
  test("logs mulligan context, round-trips JSONL, and replays to the same state", () => {
    const logger = new DecisionLogger({ seed: 5, first: 0, decks: [legalDeck, legalDeck], players: ["human", "bot:test"] });
    let s = createGame([legalDeck, legalDeck], 5, 0);
    s = stepLogged(s, 1, logger); // mulligan whole hand
    s = stepLogged(s, 0, logger); // keep
    for (let i = 0; i < 6; i++) s = stepLogged(s, legalActions(s).length - 1, logger); // pass turns

    const lines = parseJsonl(logger.toJsonl());
    expect(lines[0]!.kind).toBe("header");
    const mull = lines[1] as DecisionRecord;
    expect(mull.mulligan!.onPlay).toBe(true);
    expect(mull.mulligan!.hand).toHaveLength(7);
    expect(mull.mulligan!.bottomed).toHaveLength(7);
    expect((lines[2] as DecisionRecord).mulligan!.onPlay).toBe(false);
    expect((lines[2] as DecisionRecord).mulligan!.bottomed).toHaveLength(0);
    const later = lines[3] as DecisionRecord;
    expect(later.mulligan).toBeUndefined();
    expect(later.legal[later.chosen]).toEqual(later.action);
    expect(replayLog(lines)).toEqual(s);
  });
  test("rejects out-of-range choice", () => {
    const logger = new DecisionLogger({ seed: 1, first: 0, decks: [legalDeck, legalDeck], players: ["a", "b"] });
    expect(() => stepLogged(createGame([legalDeck, legalDeck], 1), 99, logger)).toThrow();
  });
});
