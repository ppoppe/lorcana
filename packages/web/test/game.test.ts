import { describe, expect, it } from "vitest";
import { parseJsonl, replayLog, getCard } from "../../engine/src/index";
import { Game } from "../src/game";
import { optionsFor, sourceUid } from "../src/moves";
import { bots, decks } from "../src/data";

const setup = (seed: number, mode: "bot" | "pass" = "bot") => ({ mode, deck0: decks[0]?.id ?? "", deck1: decks[1]?.id ?? "", bot: "aggressive", first: "random" as const, seed });

/** A "human" that plays a random legal action, via the same Game API the UI uses. */
function playOut(g: Game, rng: () => number, limit = 4000): void {
  for (let i = 0; i < limit && !g.over; i++) {
    if (g.botStep()) continue;
    const legal = g.legal();
    g.act(legal[Math.floor(rng() * legal.length)]!);
  }
}
const lcg = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

describe("web Game session", () => {
  it("lists the bots and decks from data/", () => {
    expect(decks.length).toBeGreaterThanOrEqual(2);
    expect(bots.map((b) => b.id)).toContain("random");
    expect(bots.find((b) => b.id === "aggressive")?.description).toBeTruthy();
  });

  it("plays full games against a bot without an illegal move, and the log replays to the same result", () => {
    for (const seed of [1, 2, 3]) {
      const g = new Game(setup(seed));
      playOut(g, lcg(seed));
      expect(g.over).toBe(true);
      const replayed = replayLog(parseJsonl(g.logger.toJsonl()));
      expect(replayed.winner).toBe(g.state.winner);
      expect(replayed.players[0].lore).toBe(g.state.players[0].lore);
    }
  });

  it("pass-and-play has no bot and both seats act", () => {
    const g = new Game(setup(5, "pass"));
    expect(g.botSeat).toBeNull();
    expect(g.botStep()).toBe(false);
    const seats = new Set<number>();
    for (let i = 0; i < 400 && !g.over; i++) { seats.add(g.acting); const l = g.legal(); g.act(l[i % l.length]!); }
    expect(seats.size).toBe(2);
  });

  it("accepts a partial mulligan (not in legalActions) and logs it", () => {
    const g = new Game(setup(7));
    const seat = g.acting;
    const hand = g.state.players[seat].hand.map((c) => c.uid);
    g.act({ type: "MULLIGAN", uids: hand.slice(0, 2) });
    expect(g.state.players[seat].hand.length).toBe(7);
    expect(g.state.players[seat].mulliganDone).toBe(true);
    expect(g.logger.lines.length).toBe(2);
  });

  it("undo restores state and trims the log; passing the turn clears undo", () => {
    const g = new Game(setup(9));
    while (g.state.phase === "mulligan") { g.act({ type: "MULLIGAN", uids: [] }, g.acting === g.botSeat); }
    while (g.acting === g.botSeat) g.botStep();
    const before = g.state, lines = g.logger.lines.length;
    const ink = g.legal().find((a) => a.type === "INK_CARD");
    expect(ink).toBeTruthy();
    g.act(ink!);
    expect(g.canUndo).toBe(true);
    g.undo();
    expect(g.state).toBe(before);
    expect(g.logger.lines.length).toBe(lines);
    g.act({ type: "PASS_TURN" });
    expect(g.canUndo).toBe(false);
  });

  it("optionsFor offers Play / Add to inkwell for a hand card and never fails to resolve", () => {
    const g = new Game(setup(11));
    while (g.state.phase === "mulligan") g.act({ type: "MULLIGAN", uids: [] }, g.acting === g.botSeat);
    while (g.acting === g.botSeat) g.botStep();
    const s = g.state, legal = g.legal();
    for (const c of s.players[0].hand) {
      const labels = optionsFor(s, c.uid, legal).map((o) => o.label);
      expect(labels).toContain("Add to inkwell");
      expect(labels.some((l) => l === "Play" || l === "Cast")).toBe(true);
      expect(getCard(c.defId)).toBeTruthy();
    }
    // every option that runs an action is itself a legal action
    for (const a of legal) { const u = sourceUid(a); if (u !== undefined) for (const o of optionsFor(s, u, legal)) if (o.action) expect(legal).toContainEqual(o.action); }
  });
});
