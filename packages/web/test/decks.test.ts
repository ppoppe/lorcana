import { describe, expect, it } from "vitest";
import { implementedCards } from "../../engine/src/index";
import { check, countOf, deckStats, formatDeckText, inksOf, parseDeckText, playableDecks, toList } from "../src/decks";
import { decks } from "../src/data";

const starter = decks[0]!;
const asCards = (list: string[]) => list.reduce<Record<string, number>>((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});

describe("deck helpers", () => {
  it("round-trips a deck through the text format", () => {
    const cards = asCards(starter.cards);
    const text = formatDeckText("Mine", cards);
    const back = parseDeckText(text);
    expect(back.name).toBe("Mine");
    expect(back.unknown).toEqual([]);
    expect(back.cards).toEqual(cards);
  });
  it("accepts 4x, other dashes, base names that are unique, and reports unknown cards", () => {
    const r = parseDeckText("4x Woody – Waiting for a Friend\n2 Goofy - Marley's Clumsy Spirit\n3 Not A Real Card\nSafety Rope");
    expect(r.cards["woody-waiting-for-a-friend"]).toBe(4);
    expect(r.cards["goofy-marleys-clumsy-spirit"]).toBe(2);
    expect(r.cards["safety-rope"]).toBe(1);
    expect(r.unknown).toEqual(["Not A Real Card"]);
  });
  it("reads JSON decks too", () => {
    const r = parseDeckText(JSON.stringify({ name: "J", cards: { "safety-rope": 2, "nope": 1 } }));
    expect(r).toEqual({ name: "J", cards: { "safety-rope": 2 }, unknown: ["nope"] });
  });
  it("computes stats and validates", () => {
    const cards = asCards(starter.cards);
    const st = deckStats(cards);
    expect(st.total).toBe(60);
    expect(st.curve.reduce((a, b) => a + b, 0)).toBe(60);
    expect(st.inkable + st.uninkable).toBe(60);
    expect(check(cards).valid).toBe(true);
    expect(inksOf(cards).length).toBe(2);
    expect(check({ ...cards, "safety-rope": 9 }).valid).toBe(false); // too many copies
    expect(countOf(cards)).toBe(toList(cards).length);
  });
  it("lists the starter decks as playable", () => {
    expect(playableDecks().map((d) => d.id)).toEqual(expect.arrayContaining(decks.map((d) => d.id)));
    expect(Object.keys(implementedCards).length).toBeGreaterThan(100);
  });
});
