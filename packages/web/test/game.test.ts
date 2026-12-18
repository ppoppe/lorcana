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

describe("cancelling a started action", () => {
  /** A main-phase game where player 0 has `cardId` in hand, plenty of ink, and two characters in play (so targets are a real choice). */
  function ready(cardId: string) {
    const g = new Game({ ...setup(21, "pass"), deck0: decks[1]?.id ?? "" }); // the Amethyst/Ruby deck has LeFou
    const s = structuredClone(g.state);
    s.phase = "main"; s.turn = 5; s.active = 0;
    for (const p of [0, 1] as const) for (const pl of [s.players[p]]) { pl.mulliganDone = true; }
    const pl = s.players[0];
    const takeFrom = (list: typeof pl.deck, id: string) => { const i = list.findIndex((c) => c.defId === id); return i < 0 ? undefined : list.splice(i, 1)[0]; };
    const find = (id: string) => takeFrom(pl.deck, id) ?? takeFrom(pl.hand, id)!;
    pl.hand.push(find(cardId));
    for (let i = 0; i < 6; i++) pl.inkwell.push(pl.deck.shift()!);
    const chars = pl.deck.filter((c) => getCard(c.defId).type === "Character").slice(0, 2);
    for (const c of chars) { pl.deck.splice(pl.deck.indexOf(c), 1); c.dry = true; pl.play.push(c); }
    g.state = s;
    return { g, uid: pl.hand[pl.hand.length - 1]!.uid };
  }

  it("takes a played card back, with its ink, when the player cancels a target choice", () => {
    const { g, uid } = ready("lefou-instigator");
    const before = g.state;
    g.act({ type: "PLAY_CARD", uid });
    expect(g.state.pending?.kind).toBeDefined();
    expect(g.canCancel).toBe(true);
    g.cancel();
    expect(g.state).toBe(before); // exactly the state before the card was played
    expect(g.state.players[0].hand.some((c) => c.uid === uid)).toBe(true);
    expect(g.state.pending).toBeNull();
  });

  it("offers no cancel when nothing is pending, or when the choice belongs to the other player", () => {
    const { g, uid } = ready("lefou-instigator");
    expect(g.canCancel).toBe(false);
    g.act({ type: "INK_CARD", uid: g.state.players[0].hand.find((c) => c.uid !== uid)?.uid ?? uid });
    expect(g.canCancel).toBe(false);
  });
});
