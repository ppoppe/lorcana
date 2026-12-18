import { ScriptedStrategy, RandomBot, actingPlayer, chooseAction, createGame, reduce } from "../../engine/src/index";
import type { Strategy, StrategyDef, StrategyLibrary } from "../../engine/src/index";

/** One side of a matchup: which bot plays which deck. */
export interface Side { bot: string; deck: string }

/** A batch of games: games `start` .. `start + count - 1` of a matchup. Plain data so it can cross a worker boundary. */
export interface Job { id: number; a: Side; b: Side; start: number; count: number; seed: number; maxSteps: number }

/** Totals from side A's point of view. Additive, so chunks from any worker can be merged. */
export interface Stats {
  games: number; aWins: number; bWins: number; unfinished: number;
  aWinsOnPlay: number; aGamesOnPlay: number; aWinsOnDraw: number; aGamesOnDraw: number;
  winnerTurnSum: number; // the winner's own turn count, summed over finished games
  loreDiffSum: number; // A's lore minus B's lore at the end, summed over all games
  aScrewed: number; bScrewed: number; screwChecked: number; // see SCREW_TURN
  firstWins: number; // games won by whoever played first
  steps: number;
}

/** Ink-screw: fewer than SCREW_MIN cards in the inkwell once each player has had SCREW_OWN_TURNS turns. */
export const SCREW_OWN_TURNS = 4;
export const SCREW_MIN = 4;

export const emptyStats = (): Stats => ({
  games: 0, aWins: 0, bWins: 0, unfinished: 0, aWinsOnPlay: 0, aGamesOnPlay: 0, aWinsOnDraw: 0, aGamesOnDraw: 0,
  winnerTurnSum: 0, loreDiffSum: 0, aScrewed: 0, bScrewed: 0, screwChecked: 0, firstWins: 0, steps: 0,
});

export function mergeStats(into: Stats, from: Stats): Stats {
  for (const k of Object.keys(from) as (keyof Stats)[]) into[k] += from[k];
  return into;
}

export interface Resources {
  decks: Record<string, string[]>; // deck name -> 60 card ids
  library: StrategyLibrary; // bot name -> definition ("random" is built in)
}

const scripted = new Map<string, ScriptedStrategy>();
function makeBot(name: string, res: Resources, seed: number): Strategy {
  if (name === "random") return new RandomBot(seed);
  let bot = scripted.get(name);
  if (!bot) {
    const def: StrategyDef | undefined = res.library[name];
    if (!def) throw new Error(`Unknown bot "${name}"`);
    bot = new ScriptedStrategy(def, res.library);
    scripted.set(name, bot);
  }
  return bot;
}

/** Play every game in the job. Even games: A plays first; odd games: B does. A's seat alternates every two games, so all four combinations are balanced. */
export function runJob(job: Job, res: Resources): Stats {
  const s = emptyStats();
  const deckA = res.decks[job.a.deck], deckB = res.decks[job.b.deck];
  if (!deckA || !deckB) throw new Error(`Unknown deck "${deckA ? job.b.deck : job.a.deck}"`);
  for (let g = job.start; g < job.start + job.count; g++) {
    const seed = job.seed + g;
    const aFirst = g % 2 === 0;
    const aSeat: 0 | 1 = (g >> 1) % 2 === 0 ? 0 : 1;
    const bSeat: 0 | 1 = aSeat === 0 ? 1 : 0;
    const bots: [Strategy, Strategy] = aSeat === 0
      ? [makeBot(job.a.bot, res, seed + 1000), makeBot(job.b.bot, res, seed + 2000)]
      : [makeBot(job.b.bot, res, seed + 2000), makeBot(job.a.bot, res, seed + 1000)];
    const decks: [string[], string[]] = aSeat === 0 ? [deckA, deckB] : [deckB, deckA];
    const first = aFirst ? aSeat : bSeat;

    let state = createGame(decks, seed, first);
    let steps = 0, checked = false;
    while (state.phase !== "gameOver" && steps < job.maxSteps) {
      state = reduce(state, chooseAction(bots[actingPlayer(state)], state));
      steps++;
      if (!checked && state.turn > SCREW_OWN_TURNS * 2) {
        checked = true;
        s.screwChecked++;
        if (state.players[aSeat].inkwell.length < SCREW_MIN) s.aScrewed++;
        if (state.players[bSeat].inkwell.length < SCREW_MIN) s.bScrewed++;
      }
    }
    s.games++; s.steps += steps;
    if (aFirst) s.aGamesOnPlay++; else s.aGamesOnDraw++;
    s.loreDiffSum += state.players[aSeat].lore - state.players[bSeat].lore;
    if (state.phase !== "gameOver" || state.winner === null) { s.unfinished++; continue; }
    if (state.winner === first) s.firstWins++;
    const winnerIsA = state.winner === aSeat;
    if (winnerIsA) { s.aWins++; if (aFirst) s.aWinsOnPlay++; else s.aWinsOnDraw++; } else s.bWins++;
    // global turn t: the first player had ceil(t/2) turns, the second floor(t/2)
    s.winnerTurnSum += state.winner === first ? (state.turn + 1) >> 1 : state.turn >> 1;
  }
  return s;
}
