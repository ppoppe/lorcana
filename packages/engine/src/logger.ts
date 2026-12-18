import { actingPlayer, createGame, legalActions, reduce } from "./game";
import { getCard } from "./registry";
import type { Action, CardInstance, GameState, PendingChoice } from "./types";

/** First JSONL line: everything needed to replay the game deterministically. */
export interface LogHeader {
  kind: "header";
  version: 1;
  seed: number;
  first: 0 | 1;
  decks: [string[], string[]];
  players: [string, string]; // e.g. "human", "bot:TempoQuestBot"
}

interface CardBrief { id: string; cost: number; inkable: boolean }
interface PlayBrief { id: string; ex: boolean; dmg: number; dry: boolean }

/** Extra context on mulligan decisions so analysis can guess why a hand was kept or sent back. */
export interface MulliganContext {
  onPlay: boolean; // acting player is the starting player (skips first draw)
  hand: CardBrief[]; // full opening hand; counts/averages are derived at analysis time
  bottomed: string[]; // card ids sent back (empty = kept)
}

export interface BoardSummary {
  hand: CardBrief[]; // acting player's hand
  inkReady: number;
  inkTotal: number;
  inkedThisTurn: boolean;
  deck: number;
  play: PlayBrief[];
  oppPlay: PlayBrief[];
  oppHand: number;
  oppInk: number;
  pending?: PendingSummary; // the decision being asked, with the cards the legal actions refer to
}

export interface PendingSummary {
  kind: "pickFromTop" | "target" | "confirm" | "order" | "reveal";
  source?: string; // card id (or ability name for confirm/order entries) that caused the decision
  cards?: (CardBrief & { uid: number })[]; // pickFromTop: top cards seen; target: the candidates
  entries?: { id: number; source: string; name: string }[]; // order: waiting triggers
}

export interface DecisionRecord {
  kind: "decision";
  turn: number;
  player: 0 | 1;
  lore: [number, number];
  board: BoardSummary;
  legal: Action[];
  chosen: number; // index into `legal` (only stable for the same engine version)
  action: Action; // the chosen action itself, so logs survive reordering of legalActions()
  mulligan?: MulliganContext;
}

export type LogLine = LogHeader | DecisionRecord;

const brief = (c: CardInstance): CardBrief => {
  const d = getCard(c.defId);
  return { id: c.defId, cost: d.cost, inkable: d.inkable };
};
const playBrief = (c: CardInstance): PlayBrief => ({ id: c.defId, ex: c.exerted, dmg: c.damage, dry: c.dry });

export function summarizeBoard(state: GameState, p: 0 | 1): BoardSummary {
  const me = state.players[p];
  const opp = state.players[p === 0 ? 1 : 0];
  const board: BoardSummary = {
    hand: me.hand.map(brief),
    inkReady: me.inkwell.filter((c) => !c.exerted).length,
    inkTotal: me.inkwell.length,
    inkedThisTurn: me.inkedThisTurn,
    deck: me.deck.length,
    play: me.play.map(playBrief),
    oppPlay: opp.play.map(playBrief),
    oppHand: opp.hand.length,
    oppInk: opp.inkwell.length,
  };
  if (state.pending) board.pending = summarizePending(state, state.pending);
  return board;
}

function summarizePending(state: GameState, pend: PendingChoice): PendingSummary {
  const withUid = (c: CardInstance) => ({ uid: c.uid, ...brief(c) });
  const inPlay = (uid: number): CardInstance | undefined =>
    state.players[0].play.concat(state.players[1].play).find((c) => c.uid === uid);
  switch (pend.kind) {
    case "pickFromTop":
      return { kind: pend.kind, cards: state.players[pend.deckOwner ?? pend.player].deck.slice(0, pend.n).map(withUid) };
    case "reveal":
      return { kind: pend.kind, cards: state.players[pend.target].hand.map(withUid) };
    case "nameCard":
      return { kind: "target", cards: state.players[pend.player].deck.filter((c) => pend.options.includes(c.uid)).map(withUid) };
    case "target":
      return {
        kind: pend.kind, source: inPlay(pend.sourceUid)?.defId,
        cards: pend.options.map(inPlay).filter((c): c is CardInstance => !!c).map(withUid),
      };
    case "confirm":
      return { kind: pend.kind, source: inPlay(pend.sourceUid)?.defId, entries: [{ id: 0, source: pend.name, name: pend.name }] };
    case "order":
      return {
        kind: pend.kind,
        entries: state.bag.filter((e) => pend.options.includes(e.id)).map((e) => ({ id: e.id, source: e.defId, name: e.name })),
      };
  }
}

export function makeDecisionRecord(state: GameState, legal: Action[], chosen: number): DecisionRecord {
  const action = legal[chosen];
  if (!action) throw new Error(`chosen index ${chosen} out of range (${legal.length} legal actions)`);
  const player = actingPlayer(state);
  const rec: DecisionRecord = {
    kind: "decision",
    turn: state.turn,
    player,
    lore: [state.players[0].lore, state.players[1].lore],
    board: summarizeBoard(state, player),
    legal,
    chosen,
    action,
  };
  if (state.phase === "mulligan" && action.type === "MULLIGAN") {
    const hand = state.players[player].hand;
    rec.mulligan = {
      onPlay: state.active === player,
      hand: hand.map(brief),
      bottomed: hand.filter((c) => action.uids.includes(c.uid)).map((c) => c.defId),
    };
  }
  return rec;
}

/** Collects JSONL lines; no I/O so it runs in the engine, workers and the browser alike. */
export class DecisionLogger {
  readonly lines: LogLine[];
  constructor(header: Omit<LogHeader, "kind" | "version">) {
    this.lines = [{ kind: "header", version: 1, ...header }];
  }
  record(state: GameState, legal: Action[], chosen: number): void {
    this.lines.push(makeDecisionRecord(state, legal, chosen));
  }
  toJsonl(): string {
    return this.lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
  }
}

/** Log the decision `legalActions(state)[chosen]` and apply it. */
export function stepLogged(state: GameState, chosen: number, logger: DecisionLogger): GameState {
  const legal = legalActions(state);
  logger.record(state, legal, chosen);
  return reduce(state, legal[chosen] as Action);
}

export function parseJsonl(text: string): LogLine[] {
  return text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as LogLine);
}

/** Rebuild the game from a log, applying each recorded action. Throws if any is illegal. */
export function replayLog(lines: LogLine[]): GameState {
  const [head, ...rest] = lines;
  if (!head || head.kind !== "header") throw new Error("Log must start with a header");
  let state = createGame(head.decks, head.seed, head.first);
  for (const l of rest) if (l.kind === "decision") state = reduce(state, l.action);
  return state;
}
