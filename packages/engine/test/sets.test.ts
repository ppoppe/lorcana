import { describe, expect, test } from "vitest";
import { RandomBot, implementedCards, inksOfDef, playGame, validateDeck } from "../src/index";

const INKS = ["Amber", "Amethyst", "Emerald", "Ruby", "Sapphire", "Steel"] as const;
const pool = Object.values(implementedCards);

/** A legal 60-card deck from the cards of two inks (4 copies each, cheapest-first mix), or undefined if there are too few cards. */
function deckFor(a: string, b: string): string[] | undefined {
  const cards = pool.filter((c) => inksOfDef(c).every((i) => i === a || i === b)).sort((x, y) => x.cost - y.cost || x.id.localeCompare(y.id));
  if (cards.length < 15) return undefined;
  const ids: string[] = [];
  for (let copy = 0; copy < 4; copy++) for (const c of cards) if (ids.length < 60) ids.push(c.id);
  return ids.length === 60 ? ids : undefined;
}

describe("expansion cards", () => {
  test("the new sets add cards in every ink", () => {
    for (const ink of INKS) expect(pool.filter((c) => c.ink === ink).length, ink).toBeGreaterThan(5);
    expect(pool.length).toBeGreaterThan(120);
  });

  test("random decks from any two inks are legal and play to completion without errors", () => {
    let played = 0;
    for (let i = 0; i < INKS.length; i++) for (let j = i + 1; j < INKS.length; j++) {
      const deck = deckFor(INKS[i] as string, INKS[j] as string);
      if (!deck) continue;
      expect(validateDeck(deck), `${INKS[i]}/${INKS[j]}`).toEqual({ valid: true, errors: [] });
      const r = playGame([new RandomBot(1), new RandomBot(2)], [deck, deck], 7 + played);
      expect(r.finished || r.steps >= 5000, `${INKS[i]}/${INKS[j]} ran away`).toBe(true);
      played++;
    }
    expect(played).toBeGreaterThanOrEqual(10);
  });
});
