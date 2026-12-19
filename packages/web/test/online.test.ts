import { describe, expect, it } from "vitest";
import { Game } from "../src/game";
import { HostLink, RemoteGame, loopbackPair, redactFor } from "../src/online";
import { decks } from "../src/data";

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const lcg = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const mk = (seed: number) => new Game({ mode: "online", deck0: decks[0]!.id, deck1: decks[1]!.id, bot: "aggressive", first: "random", seed });

async function connect(g: Game) {
  const [ta, tb] = loopbackPair();
  const link = new HostLink(g, ta);
  const remote = new RemoteGame(g.setup, 1, tb);
  await flush();
  return { link, remote };
}

describe("two-device play", () => {
  it("hides the opponent's hand, deck and inkwell from each side but not your own", async () => {
    const g = mk(1);
    const { remote } = await connect(g);
    expect(remote.ready).toBe(true);
    const s = remote.state;
    expect(s.players[0].hand.length).toBe(g.state.players[0].hand.length);
    expect(s.players[0].hand.every((c) => c.defId === "")).toBe(true);
    expect(s.players[0].deck.every((c) => c.defId === "")).toBe(true);
    expect(s.players[1].hand.map((c) => c.defId)).toEqual(g.state.players[1].hand.map((c) => c.defId));
    expect(redactFor(g.state, 0).players[1].hand.every((c) => c.defId === "")).toBe(true);
    expect(s.rngState).toBe(0);
  });

  it("plays whole games with the host and guest each moving only on their own turn, staying in sync", async () => {
    for (const seed of [2, 3]) {
      const g = mk(seed), rng = lcg(seed);
      const { remote } = await connect(g);
      let steps = 0;
      while (!g.over && steps++ < 3000) {
        if (g.acting === 1) {
          const l = remote.legal();
          remote.act(l[Math.floor(rng() * l.length)]!);
          await flush();
        } else {
          const l = g.legal();
          g.act(l[Math.floor(rng() * l.length)]!);
          await flush();
        }
        expect(JSON.stringify(remote.state)).toBe(JSON.stringify(redactFor(g.state, 1)));
        // the guest's board asks for legal moves on every render, including on the host's turn (hidden hand): must not throw
        expect(() => remote.legal()).not.toThrow();
        if (g.acting === 0) expect(remote.legal()).toEqual([]);
      }
      expect(g.over).toBe(true);
      expect(remote.over).toBe(true);
    }
  });

  it("rejects a guest move made out of turn and resyncs", async () => {
    const g = mk(4);
    const { remote } = await connect(g);
    while (g.state.phase === "mulligan") { if (g.acting === 1) remote.act({ type: "MULLIGAN", uids: [] }); else g.act({ type: "MULLIGAN", uids: [] }); await flush(); }
    if (g.acting === 1) { remote.act({ type: "PASS_TURN" }); await flush(); } // hand the turn to the host
    expect(g.acting).toBe(0);
    const before = JSON.stringify(g.state);
    remote.act({ type: "PASS_TURN" }); await flush();
    expect(remote.lastError).toMatch(/not your turn/);
    expect(JSON.stringify(g.state)).toBe(before);
  });

  it("only lets a player undo their own last move, and lets the guest rejoin with a fresh connection", async () => {
    const g = mk(6);
    const { remote } = await connect(g);
    while (g.state.phase === "mulligan") { if (g.acting === 1) { remote.act({ type: "MULLIGAN", uids: [] }); await flush(); } else g.act({ type: "MULLIGAN", uids: [] }); await flush(); }
    // make a host move, then check the guest cannot undo it
    if (g.acting === 0) { const ink = g.legal().find((a) => a.type === "INK_CARD"); if (ink) g.act(ink); await flush(); expect(remote.canUndoBy()).toBe(false); expect(g.canUndoBy(0)).toBe(true); }
    const { remote: again } = await connect(g); // a new connection to the same game
    expect(again.ready).toBe(true);
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(redactFor(g.state, 1)));
  });

  it("hides the viewer's own deck and face-down ink from the wire", () => {
    const g = mk(1);
    const c = g.state.players[0].hand[0]!;
    g.state.turnLog.push({ kind: "inked", player: 0, uid: c.uid, defId: c.defId, cardType: "Character" });
    for (const seat of [0, 1] as const) {
      const r = redactFor(g.state, seat);
      expect(r.players[seat].deck.every((x) => x.defId === "")).toBe(true);
      expect(r.turnLog.filter((e) => e.kind === "inked").every((e) => e.defId === "")).toBe(true);
    }
  });

  it("shows each player the other's table mat", async () => {
    const g = mk(1);
    const { remote } = await connect(g);
    remote.setMyMat("loki");
    g.setMyMat("cap");
    await new Promise((r) => setTimeout(r, 0));
    expect(g.oppMat).toBe("loki");
    expect(remote.oppMat).toBe("cap");
  });
});
