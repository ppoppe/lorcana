import { TABLES } from "./tables";
import { DecisionLogger, actingPlayer, chooseAction, createGame, findCard, getCard, legalActions, reduce } from "../../engine/src/index";
import type { Action, GameState, ScoredAction, Strategy } from "../../engine/src/index";
import { hintBotId, makeBot } from "./data";
import { findDeck } from "./decks";
import { tutorialOpening } from "./tutorial";

export interface Setup {
  mode: "bot" | "pass" | "online"; // online: two devices, one seat each (see online.ts)
  deck0: string;
  deck1: string;
  bot: string;
  first: 0 | 1 | "random";
  seed: number;
  cards0?: string[]; // explicit card lists (online play: the other device's own deck); otherwise looked up by id
  cards1?: string[];
  tutorial?: boolean; // "Learn to play": friendly opening hand, no mulligan, a coach on the board
}

interface Snapshot { state: GameState; logLen: number; feedLen: number; actor: 0 | 1 }

const same = (a: Action, b: Action): boolean => JSON.stringify(a) === JSON.stringify(b);

export function cardName(state: GameState, uid: number): string {
  const f = findCard(state, uid);
  return f ? getCard(f.card.defId).fullName : "a card";
}

/** Card name only if the card is in a public zone (in play or discard); hidden cards are just "a card". */
function publicName(state: GameState, uid: number): string {
  const f = findCard(state, uid);
  return f && (f.zone === "play" || f.zone === "discard") ? cardName(state, uid) : "a card";
}

/** Plain-English description of an action taken in `state` (before it was applied). */
export function describeAction(state: GameState, a: Action): string {
  const n = (uid: number): string => cardName(state, uid);
  switch (a.type) {
    case "MULLIGAN": return a.uids.length ? `replaced ${a.uids.length} card${a.uids.length > 1 ? "s" : ""}` : "kept their hand";
    case "INK_CARD": return "added a card to the inkwell";
    case "PLAY_CARD": return a.alt ? `played ${n(a.uid)} free` : a.shiftOnto !== undefined ? `shifted ${n(a.uid)} onto ${n(a.shiftOnto)}` : `played ${n(a.uid)}${a.exerted ? " exerted" : ""}`;
    case "QUEST": return `quested with ${n(a.uid)}`;
    case "CHALLENGE": return `challenged ${n(a.defender)} with ${n(a.attacker)}`;
    case "SING_SONG": return `sang ${n(a.songUid)} with ${n(a.singerUid)}`;
    case "MOVE_TO_LOCATION": return `moved ${n(a.uid)} to ${n(a.locationUid)}`;
    case "USE_ABILITY": return `used ${n(a.uid)}'s ability`;
    case "RESOLVE_CHOICE": return a.uid === undefined ? "chose nothing" : `chose ${publicName(state, a.uid)}`;
    case "CONFIRM": return a.accept ? "said yes" : "said no";
    case "ORDER_BAG": return "ordered a trigger";
    case "PASS_TURN": return "passed the turn";
  }
}

/** What the UI needs from a game: implemented by `Game` (local or hosting) and `RemoteGame` (the guest's mirror in online play). */
export interface GameView {
  readonly setup: Setup;
  readonly state: GameState;
  readonly feed: string[];
  readonly botSeat: 0 | 1 | null;
  readonly acting: 0 | 1;
  readonly over: boolean;
  readonly hintBot: { name: string };
  readonly logger: { toJsonl(): string };
  readonly oppMat?: string; // the other player's table mat (a tables.ts id), shown under their half
  setMyMat?(id: string): void; // tell the other side which mat we picked
  readonly lastError?: string; // online guest: why the host refused the last move
  subscribe(fn: () => void): () => void;
  getVersion(): number;
  legal(): Action[];
  act(action: Action): void;
  undo(): void;
  cancel(): void;
  canUndoBy(seat: 0 | 1): boolean;
  canCancelBy(seat: 0 | 1): boolean;
  hint(): ScoredAction[];
  label(p: 0 | 1): string;
}

/** One game in progress: state, undo history, decision log and (optionally) a bot. A plain class so the UI can subscribe to it. */
export class Game implements GameView {
  state: GameState;
  readonly logger: DecisionLogger;
  readonly bot: Strategy | null;
  readonly botSeat: 0 | 1 | null;
  readonly hintBot: Strategy;
  feed: string[] = [];
  version = 0;
  private history: Snapshot[] = [];
  private listeners = new Set<() => void>();
  private legalCache: { state: GameState; legal: Action[] } | null = null;

  constructor(readonly setup: Setup) {
    const c0 = setup.cards0 ?? findDeck(setup.deck0)?.cards, c1 = setup.cards1 ?? findDeck(setup.deck1)?.cards;
    if (!c0 || !c1) throw new Error("Unknown deck");
    const d0 = { cards: c0 }, d1 = { cards: c1 };
    const first = setup.first === "random" ? ((setup.seed & 1) as 0 | 1) : setup.first;
    let seed = setup.seed;
    if (setup.tutorial) { const t = tutorialOpening([d0.cards, d1.cards], setup.seed); this.state = t.state; seed = t.seed; }
    else this.state = createGame([d0.cards, d1.cards], setup.seed, first);
    this.botSeat = setup.mode === "bot" ? 1 : null;
    this.bot = setup.mode === "bot" ? makeBot(setup.bot, setup.seed) : null;
    this.hintBot = makeBot(hintBotId(setup.bot), setup.seed);
    if (setup.mode === "bot") { const mats = TABLES.filter((t) => t.mat); this.oppMat = mats[setup.seed % mats.length]?.id; } // the bot gets a mat of its own
    this.logger = new DecisionLogger({
      seed, first, decks: [d0.cards, d1.cards],
      players: ["human", setup.mode === "bot" ? `bot:${this.bot?.name ?? "?"}` : "human"],
    });
  }

  /** Host / local game: the opponent's mat (set by the guest over the wire, or random for a bot) and our own, which the guest is shown. */
  oppMat: string | undefined = undefined;
  myMat: string | undefined = undefined;
  setMyMat = (id: string): void => { if (this.myMat !== id) { this.myMat = id; this.touch(); } };
  setOppMat(id: string): void { if (this.oppMat !== id) { this.oppMat = id; this.touch(); } }
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = (): number => this.version;
  private touch(): void { this.version++; this.reportDebug(); for (const l of this.listeners) l(); }

  /** Dev server only: send the full state to the Vite debug endpoint (saved to .debug/latest.json). Silent when absent or in production builds. */
  private reportDebug(): void {
    if (!import.meta.env.DEV) return;
    const body = JSON.stringify({ seed: this.setup.seed, at: new Date().toISOString(), setup: this.setup, acting: this.acting, state: this.state, feed: this.feed, log: this.logger.toJsonl() });
    fetch("/__debug/state", { method: "POST", body, keepalive: false }).catch(() => undefined);
  }

  get acting(): 0 | 1 { return actingPlayer(this.state); }
  get over(): boolean { return this.state.phase === "gameOver"; }
  get canUndo(): boolean { return this.history.length > 0; }

  legal(): Action[] {
    if (this.legalCache?.state !== this.state) this.legalCache = { state: this.state, legal: legalActions(this.state) };
    return this.legalCache.legal;
  }

  /** Apply an action. Human moves can be undone until the turn passes or the bot moves. */
  act(action: Action, byBot = false): void {
    const legal = this.legal();
    let idx = legal.findIndex((a) => same(a, action));
    let logged = legal;
    if (idx < 0 && action.type === "MULLIGAN" && this.state.phase === "mulligan") { // any subset of the hand may go back; `legal` lists only keep-all / replace-all
      logged = [...legal, action];
      idx = legal.length;
    }
    if (idx < 0) throw new Error(`Illegal action ${JSON.stringify(action)}`);
    const before = this.state;
    const who = this.acting;
    const snap: Snapshot = { state: before, logLen: this.logger.lines.length, feedLen: this.feed.length, actor: who };
    this.logger.record(before, logged, idx);
    this.state = reduce(before, action);
    this.feed.push(`${this.label(who)} ${describeAction(before, action)}`);
    if (byBot || action.type === "PASS_TURN" || action.type === "MULLIGAN" || this.state.turn !== before.turn) this.history = [];
    else this.history.push(snap);
    this.touch();
  }

  undo(): void {
    const snap = this.history.pop();
    if (!snap) return;
    this.state = snap.state;
    this.logger.lines.length = snap.logLen;
    this.feed.length = snap.feedLen;
    this.touch();
  }

  /** Undo / cancel only for the player who made the last move (matters when each player has their own device). */
  canUndoBy(seat: 0 | 1): boolean { return this.history[this.history.length - 1]?.actor === seat; }
  canCancelBy(seat: 0 | 1): boolean { return this.canCancel && this.history[this.history.length - 1]?.actor === seat; }

  /** A player who started an action that now waits on their own choice (target, "may", ...) can take the whole action back. */
  get canCancel(): boolean {
    const last = this.history[this.history.length - 1];
    return !!this.state.pending && !!last && last.actor === this.state.pending.player;
  }

  /** Undo back to the last settled position, i.e. before the action that started the pending choice. */
  cancel(): void {
    while (this.history.length > 0) {
      this.undo();
      if (!this.state.pending) break;
    }
  }

  /** Let the bot make one move; returns false when it is not the bot's decision. */
  botStep(): boolean {
    if (!this.bot || this.botSeat === null || this.over || this.acting !== this.botSeat) return false;
    this.act(chooseAction(this.bot, this.state), true);
    return true;
  }

  hint(): ScoredAction[] {
    if (this.over) return [];
    return this.hintBot.evaluateActions(this.state, this.legal()).sort((a, b) => b.score - a.score);
  }

  label(p: 0 | 1): string { return this.botSeat === p ? "Bot" : this.botSeat !== null ? "You" : `Player ${p + 1}`; }
}
