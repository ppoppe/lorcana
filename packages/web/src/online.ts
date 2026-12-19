/**
 * Two-device play. The host runs the one real `Game`; the guest only sends the moves it wants to make and mirrors the
 * (redacted) state the host sends back. Everything here is transport-agnostic so it can be tested without a network.
 */
import { actingPlayer, legalActions } from "../../engine/src/index";
import type { Action, GameState, ScoredAction } from "../../engine/src/index";
import type { Game, GameView, Setup } from "./game";

export type Msg =
  | { t: "hello"; deck: string; cards: string[] }
  | { t: "welcome"; seat: 0 | 1; setup: Setup }
  | { t: "act"; action: Action }
  | { t: "undo" }
  | { t: "cancel" }
  | { t: "state"; state: GameState; feed: string[]; undo: boolean; cancel: boolean; mat?: string } // mat: the host's table mat
  | { t: "mat"; id: string } // guest -> host: the guest's table mat
  | { t: "error"; msg: string };

export interface Transport {
  send(m: Msg): void;
  close(): void;
  onMessage(cb: (m: Msg) => void): void;
  onClose(cb: () => void): void;
}

/** The state as `seat` may see it: the other player's hand, deck and inkwell are blanked (only their size is visible). */
export function redactFor(state: GameState, seat: 0 | 1): GameState {
  const s = structuredClone(state);
  const them = s.players[seat === 0 ? 1 : 0];
  const p = state.pending;
  const showHand = p?.kind === "reveal" && p.player === seat; // "reveal their hand": the viewer may see it, until the choice is answered
  const peek = p?.kind === "pickFromTop" && p.player === seat && p.deckOwner !== undefined ? p.n : 0; // looking at the top of their deck
  const mine = s.players[seat];
  const lookOwn = p?.kind === "nameCard" && p.player === seat ? mine.deck.length : p?.kind === "pickFromTop" && p.player === seat && p.deckOwner === undefined ? p.n : 0; // your own deck is hidden too, except cards you are looking at
  mine.deck = mine.deck.map((c, i) => (i < lookOwn ? c : { ...c, defId: "" }));
  s.turnLog = s.turnLog.map((e) => (e.kind === "inked" ? { ...e, defId: "" } : e)); // face-down ink cards
  for (const zone of ["hand", "deck", "inkwell"] as const) {
    them[zone] = them[zone].map((c, i) => (zone === "hand" && showHand) || (zone === "deck" && i < peek) ? c : { ...c, defId: "" });
  }
  s.rngState = 0;
  return s;
}

/** Host side: connects one guest (seat 1 by default) to the host's game. */
export class HostLink {
  private off: () => void;
  constructor(private game: Game, private tx: Transport, readonly seat: 0 | 1 = 1) {
    this.off = game.subscribe(() => this.push());
    tx.onMessage((m) => this.onMsg(m));
    this.push();
  }
  /** Rematch: keep the connection, play a new game. */
  setGame(game: Game): void { this.off(); this.game = game; this.off = game.subscribe(() => this.push()); this.push(); }
  push(): void {
    const g = this.game, seat = this.seat;
    this.tx.send({ t: "state", state: redactFor(g.state, seat), feed: g.feed.slice(-30), undo: g.canUndoBy(seat), cancel: g.canCancelBy(seat), ...(g.myMat ? { mat: g.myMat } : {}) });
  }
  private onMsg(m: Msg): void {
    const g = this.game, seat = this.seat;
    try {
      if (m.t === "act") {
        if (g.over || g.acting !== seat) throw new Error("not your turn");
        g.act(m.action);
      } else if (m.t === "mat") g.setOppMat(m.id);
      else if (m.t === "undo") { if (g.canUndoBy(seat)) g.undo(); }
      else if (m.t === "cancel") { if (g.canCancelBy(seat)) g.cancel(); }
    } catch (e) {
      this.tx.send({ t: "error", msg: (e as Error).message });
      this.push(); // resync the guest
    }
  }
  close(): void { this.off(); this.tx.close(); }
}

/** Guest side: looks like a `Game` to the UI, but every move goes to the host. */
export class RemoteGame implements GameView {
  state: GameState;
  feed: string[] = [];
  ready = false;
  readonly botSeat = null;
  readonly hintBot = { name: "" };
  readonly logger = { toJsonl: () => "" };
  lastError = "";
  oppMat: string | undefined = undefined;
  private myMat: string | undefined = undefined;
  setMyMat = (id: string): void => { this.myMat = id; this.tx.send({ t: "mat", id }); };
  private version = 0;
  private listeners = new Set<() => void>();
  private undoOk = false;
  private cancelOk = false;
  private legalCache: { state: GameState; legal: Action[] } | null = null;

  constructor(readonly setup: Setup, readonly seat: 0 | 1, private tx: Transport) {
    this.state = undefined as unknown as GameState; // until the first state arrives (`ready`)
    tx.onMessage((m) => {
      if (m.t === "state") { this.state = m.state; this.feed = m.feed; this.undoOk = m.undo; this.cancelOk = m.cancel; this.ready = true; this.oppMat = m.mat; this.touch(); }
      else if (m.t === "error") { this.lastError = m.msg; this.touch(); }
    });
  }
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = (): number => this.version;
  private touch(): void { this.version++; for (const l of this.listeners) l(); }
  get acting(): 0 | 1 { return actingPlayer(this.state); }
  get over(): boolean { return this.state.phase === "gameOver"; }
  legal(): Action[] {
    if (this.acting !== this.seat) return []; // the other player's hand is hidden from us: only the host can list their moves
    if (this.legalCache?.state !== this.state) this.legalCache = { state: this.state, legal: legalActions(this.state) };
    return this.legalCache.legal;
  }
  act(action: Action): void { this.lastError = ""; this.tx.send({ t: "act", action }); }
  undo(): void { this.tx.send({ t: "undo" }); }
  cancel(): void { this.tx.send({ t: "cancel" }); }
  canUndoBy(): boolean { return this.undoOk; }
  canCancelBy(): boolean { return this.cancelOk; }
  hint(): ScoredAction[] { return []; }
  label(p: 0 | 1): string { return `Player ${p + 1}`; }
}

/** Two linked in-memory transports, for tests. */
export function loopbackPair(): [Transport, Transport] {
  const mk = () => ({ cb: (_m: Msg) => undefined as void, close: () => undefined as void, closed: false });
  const a = mk(), b = mk();
  const side = (me: ReturnType<typeof mk>, other: ReturnType<typeof mk>): Transport => ({
    send: (m) => { const copy = JSON.parse(JSON.stringify(m)) as Msg; queueMicrotask(() => { if (!other.closed) other.cb(copy); }); },
    close: () => { me.closed = true; other.close(); },
    onMessage: (cb) => { me.cb = cb; },
    onClose: (cb) => { me.close = cb; },
  });
  return [side(a, b), side(b, a)];
}
