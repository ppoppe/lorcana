import { describe, expect, it } from "vitest";
import { Game } from "../src/game";
import { dropAction } from "../src/moves";
import type { Setup } from "../src/game";
import { coachFor } from "../src/coach";
import type { CoachKind } from "../src/coach";
import { LENNY, TUTORIAL_DECKS, TUTORIAL_SEED } from "../src/tutorial";

const tut = (seed: number): Setup => ({ mode: "bot", deck0: TUTORIAL_DECKS.player, deck1: TUTORIAL_DECKS.bot, bot: "random", first: 0, seed, tutorial: true });

describe("Tutorial", () => {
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

  it("the fixed tutorial seed: a two-cost nudge on turn 3, Lenny spotlighted on turn 7, a safe challenge on turn 5, and a win", () => {
    const g = new Game(tut(TUTORIAL_SEED));
    let twoInk = false, read = false, challengeAt = 0, lennyInked = false;
    for (let i = 0; i < 3000 && !g.over; i++) {
      if (g.botStep()) continue;
      const c = coachFor(g.state, g.legal(), 0)!;
      if (g.state.turn === 3 && c.kind === "play" && c.short.includes("two ink")) twoInk = true;
      if (g.state.turn === 7 && c.kind === "read") read = true;
      if (c.kind === "challenge" && !challengeAt) challengeAt = g.state.turn;
      if (c.action?.type === "INK_CARD" && g.state.players[0].hand.find((x) => x.uid === (c.action as { uid: number }).uid)?.defId === LENNY) lennyInked = true;
      g.act(c.action ?? g.legal()[0]!);
    }
    expect(twoInk).toBe(true);
    expect(read).toBe(true);
    expect(challengeAt).toBe(5);
    expect(lennyInked).toBe(false);
    expect(g.state.winner).toBe(0);
  });

  it("every run of the tutorial starts from the same opening hand", () => {
    const hand = (g: Game) => g.state.players[0].hand.map((c) => c.defId).join(",");
    expect(hand(new Game(tut(TUTORIAL_SEED)))).toBe(hand(new Game(tut(TUTORIAL_SEED))));
  });
});

describe("dragging a card from hand to the play area", () => {
  it("asks how to play a card that can enter exerted (Lord MacGuffin) instead of choosing for you", () => {
    const g = new Game({ ...tut(5), mode: "pass", tutorial: false });
    g.act({ type: "MULLIGAN", uids: [] }); g.act({ type: "MULLIGAN", uids: [] });
    const p = g.state.players[0];
    const mac = p.deck.splice(p.deck.findIndex((c) => c.defId === "lord-macguffin-clever-swordsman"), 1)[0]!;
    p.hand.push(mac);
    for (let k = 0; k < 6; k++) p.inkwell.push({ uid: 9000 + k, defId: mac.defId, exerted: false, damage: 0, dry: true, atLocation: null });
    const r = dropAction(g.state, g.legal(), mac.uid, { zone: "play" }, 0);
    expect(r).toEqual({ pick: mac.uid });
    const plain = p.hand.find((c) => c.defId !== mac.defId && g.legal().some((a) => a.type === "PLAY_CARD" && a.uid === c.uid && !a.exerted));
    if (plain) expect(dropAction(g.state, g.legal(), plain.uid, { zone: "play" }, 0)).toMatchObject({ act: { type: "PLAY_CARD" } });
  });
});
