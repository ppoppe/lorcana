import { actingPlayer, createGame, legalActions, reduce } from "./game";
import { getCard } from "./registry";
import type { Action, CardInstance, GameState } from "./types";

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
  hand: CardBrief[]; // full opening hand
  inkable: number;
  cheap: number; // cards costing <= 3
  avgCost: number;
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
  return {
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
    const briefs = hand.map(brief);
    rec.mulligan = {
      onPlay: state.active === player,
      hand: briefs,
      inkable: briefs.filter((c) => c.inkable).length,
      cheap: briefs.filter((c) => c.cost <= 3).length,
      avgCost: briefs.length ? Math.round((briefs.reduce((s, c) => s + c.cost, 0) / briefs.length) * 100) / 100 : 0,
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
