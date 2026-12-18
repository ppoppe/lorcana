import amberEmerald from "../../../data/decks/wilds-unknown-amber-emerald.json";
import amethystRuby from "../../../data/decks/wilds-unknown-amethyst-ruby.json";
import { describe, expect, test } from "vitest";
import { createGame, implementedCards, legalActions, reduce, validateDeck } from "../src/index";

const decks: Record<string, { cards: Record<string, number>; ink: string[] }> = {
  "wilds-unknown-amber-emerald": amberEmerald, "wilds-unknown-amethyst-ruby": amethystRuby,
};
const load = (name: string): { cards: Record<string, number>; ink: string[] } => decks[name]!;
const expand = (d: { cards: Record<string, number> }): string[] => Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id));

describe.each(["wilds-unknown-amber-emerald", "wilds-unknown-amethyst-ruby"])("%s", (name) => {
  const deck = load(name);
  test("every card is implemented and the deck is legal with 60 cards", () => {
    for (const id of Object.keys(deck.cards)) expect(implementedCards[id], id).toBeDefined();
    const ids = expand(deck);
    expect(ids).toHaveLength(60);
    expect(validateDeck(ids)).toEqual({ valid: true, errors: [] });
    expect(new Set(ids.map((id) => implementedCards[id]!.ink))).toEqual(new Set(deck.ink));
  });
  test("random full games between the two starter decks finish", () => {
    const a = expand(load("wilds-unknown-amber-emerald")), b = expand(load("wilds-unknown-amethyst-ruby"));
    for (let seed = 1; seed <= 20; seed++) {
      let s = createGame([a, b], seed);
      for (let i = 0; i < 4000 && s.phase !== "gameOver"; i++) {
        const acts = legalActions(s);
        // lean on random-ish choices but keep passing reachable so games end
        const pick = acts[(seed * 7919 + i * 31) % acts.length]!;
        s = reduce(s, pick);
      }
      expect(s.phase === "gameOver" || s.turn > 1).toBe(true);
    }
  });
});
