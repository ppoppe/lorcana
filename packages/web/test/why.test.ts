import { describe, expect, it } from "vitest";
import { createGame, getCard } from "../../engine/src/index";
import { legalActions } from "../../engine/src/index";
import { dropAction, whyCantChallenge, whyCantQuest, whyNot } from "../src/moves";
import { decks } from "../src/data";

/** A game with one chosen card from each deck moved into play (ready, dry), turn 3 so nothing is "just played". */
function scenario(mine: string, theirs: string) {
  const d0 = decks.find((d) => d.cards.includes(mine))!, d1 = decks.find((d) => d.cards.includes(theirs))!;
  const s = createGame([d0.cards, d1.cards], 1, 0);
  s.phase = "main"; s.turn = 3;
  const take = (p: 0 | 1, id: string) => { const i = s.players[p].deck.findIndex((c) => c.defId === id); const [c] = s.players[p].deck.splice(i, 1); s.players[p].play.push(c!); return c!; };
  return { s, a: take(0, mine), d: take(1, theirs) };
}

describe("why a challenge is not possible", () => {
  it("says an opposing ready character can't be challenged", () => {
    const { s, a, d } = scenario("goofy-marleys-clumsy-spirit", "sleepy-deep-sleeper");
    expect(whyCantChallenge(s, a.uid, d.uid)).toMatch(/ready: only exerted/);
    expect(whyCantChallenge(s, a.uid)).toMatch(/all ready/);
    expect(whyNot(s, a.uid)).toMatch(/or challenge \(the opponent's characters are all ready/);
  });
  it("is fine once the defender is exerted, and mentions Evasive when the attacker lacks it", () => {
    const { s, a, d } = scenario("goofy-marleys-clumsy-spirit", "hamish-hubert-harris-troublemaking-triplets");
    d.exerted = true;
    expect(getCard(d.defId).keywords.some((k) => k.kind === "Evasive")).toBe(true);
    expect(whyCantChallenge(s, a.uid, d.uid)).toMatch(/Evasive/);
    const e = scenario("goofy-marleys-clumsy-spirit", "sleepy-deep-sleeper");
    e.d.exerted = true;
    expect(whyCantChallenge(e.s, e.a.uid, e.d.uid)).toBeUndefined();
  });
});

describe("why a quest is not possible", () => {
  it("allows a ready, dry character and explains exerted / just-played ones", () => {
    const { s, a } = scenario("goofy-marleys-clumsy-spirit", "sleepy-deep-sleeper");
    expect(whyCantQuest(s, a.uid)).toBeUndefined();
    a.exerted = true;
    expect(whyCantQuest(s, a.uid)).toMatch(/exerted/);
    a.exerted = false; a.dry = false;
    expect(whyCantQuest(s, a.uid)).toMatch(/just played/);
  });
});

describe("dropping a card", () => {
  it("explains a drop on a ready opposing character, and quests on the lore box", () => {
    const { s, a, d } = scenario("goofy-marleys-clumsy-spirit", "sleepy-deep-sleeper");
    const legal = legalActions(s);
    expect(dropAction(s, legal, a.uid, { onCard: d.uid }, 0)).toEqual({ why: expect.stringMatching(/^Can't challenge/) });
    const q = dropAction(s, legal, a.uid, { zone: "quest" }, 0);
    expect(q && "act" in q ? q.act.type : "why").toBe(legal.some((m) => m.type === "QUEST" && m.uid === a.uid) ? "QUEST" : "why");
    expect(dropAction(s, legal, a.uid, {}, 0)).toBeUndefined();
  });
});
