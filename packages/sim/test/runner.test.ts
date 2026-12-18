import amberEmerald from "../../../data/decks/wilds-unknown-amber-emerald.json";
import amethystRuby from "../../../data/decks/wilds-unknown-amethyst-ruby.json";
import tempoQuest from "../../../data/strategies/tempo-quest.json";
import { describe, expect, test } from "vitest";
import type { StrategyDef } from "../../engine/src/index";
import { emptyStats, mergeStats, runJob } from "../src/runner";
import type { Job, Resources } from "../src/runner";

const expand = (d: { cards: Record<string, number> }): string[] => Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id));
const res: Resources = {
  decks: { ae: expand(amberEmerald), ar: expand(amethystRuby) },
  library: { "tempo-quest": tempoQuest as StrategyDef },
};
const job = (over: Partial<Job>): Job => ({ id: 0, a: { bot: "tempo-quest", deck: "ae" }, b: { bot: "random", deck: "ar" }, start: 0, count: 8, seed: 5, maxSteps: 5000, ...over });

describe("runJob", () => {
  test("counts every game exactly once, balanced on the play and the draw", () => {
    const s = runJob(job({}), res);
    expect(s.games).toBe(8);
    expect(s.aWins + s.bWins + s.unfinished).toBe(8);
    expect(s.aGamesOnPlay).toBe(4);
    expect(s.aGamesOnDraw).toBe(4);
    expect(s.firstWins).toBeLessThanOrEqual(8);
  });

  test("is deterministic, and chunks add up to the whole run", () => {
    const whole = runJob(job({ count: 8 }), res);
    expect(runJob(job({ count: 8 }), res)).toEqual(whole);
    const parts = emptyStats();
    for (const start of [0, 3, 6]) mergeStats(parts, runJob(job({ start, count: start === 6 ? 2 : 3 }), res));
    expect(parts).toEqual(whole);
  });

  test("a scripted bot beats random in a same-deck mirror and reports sane metrics", () => {
    const s = runJob(job({ b: { bot: "random", deck: "ae" }, count: 12 }), res);
    expect(s.aWins).toBeGreaterThanOrEqual(10);
    expect(s.winnerTurnSum / (s.aWins + s.bWins)).toBeGreaterThan(3);
    expect(s.screwChecked).toBeGreaterThan(0);
  });

  test("unknown bots and decks are reported by name", () => {
    expect(() => runJob(job({ a: { bot: "nope", deck: "ae" } }), res)).toThrow('Unknown bot "nope"');
    expect(() => runJob(job({ b: { bot: "random", deck: "zz" } }), res)).toThrow('Unknown deck "zz"');
  });
});
