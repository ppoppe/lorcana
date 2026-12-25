import { describe, expect, it } from "vitest";
import { Game } from "../src/game";
import type { Setup } from "../src/game";
import { coachFor } from "../src/coach";
import type { CoachKind } from "../src/coach";
import { TUTORIAL_DECKS } from "../src/tutorial";

const tut = (seed: number): Setup => ({ mode: "bot", deck0: TUTORIAL_DECKS.player, deck1: TUTORIAL_DECKS.bot, bot: "random", first: 0, seed, tutorial: true });

describe("Learn to play", () => {
  it("starts in the main phase, player first, with a friendly hand and no mulligan", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = new Game(tut(seed));
      expect(g.state.phase).toBe("main");
      expect(g.acting).toBe(0);
      expect(g.state.players[0].hand.length).toBe(7);
    }
  });

  it("the coach always suggests a legal move, and following it plays whole games to the end", () => {
    const kinds = new Set<CoachKind>();
    for (let seed = 1; seed <= 15; seed++) {
      const g = new Game(tut(seed));
      for (let i = 0; i < 3000 && !g.over; i++) {
        if (g.botStep()) continue;
        const c = coachFor(g.state, g.legal(), 0);
        expect(c).not.toBeNull();
        kinds.add(c!.kind);
        if (c!.action) {
          expect(g.legal().some((a) => JSON.stringify(a) === JSON.stringify(c!.action))).toBe(true);
          g.act(c!.action);
        } else g.act(g.legal()[0]!); // a pending choice: take the first option
      }
      expect(g.over).toBe(true);
    }
    for (const k of ["ink", "play", "quest", "pass"] as CoachKind[]) expect(kinds.has(k)).toBe(true);
  });
});
