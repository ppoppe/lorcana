import type { Job, Side, Stats } from "./runner";
import { SCREW_MIN, SCREW_OWN_TURNS } from "./runner";

export interface MatchResult { a: Side; b: Side; stats: Stats }

const pct = (n: number, d: number): string => (d === 0 ? "  n/a" : `${((100 * n) / d).toFixed(1)}%`.padStart(6));
const ratio = (n: number, d: number): number => (d === 0 ? NaN : n / d);
export const label = (s: Side): string => `${s.bot}@${s.deck}`;

/** Win % with a 95% margin (normal approximation), so the user can tell a real gap from noise. */
export function winRate(st: Stats): { rate: number; margin: number } {
  const rate = ratio(st.aWins, st.games);
  return { rate, margin: 1.96 * Math.sqrt((rate * (1 - rate)) / Math.max(1, st.games)) };
}

export function describeMatch(m: MatchResult): string {
  const st = m.stats, w = winRate(st);
  const lines = [
    `${label(m.a)}  vs  ${label(m.b)}   (${st.games} games)`,
    `  A win ${(100 * w.rate).toFixed(1)}% ±${(100 * w.margin).toFixed(1)}   B win ${pct(st.bWins, st.games).trim()}   unfinished ${st.unfinished}`,
    `  A on the play ${pct(st.aWinsOnPlay, st.aGamesOnPlay).trim()}   A on the draw ${pct(st.aWinsOnDraw, st.aGamesOnDraw).trim()}`,
    `  avg victory turn ${(st.winnerTurnSum / Math.max(1, st.aWins + st.bWins)).toFixed(1)}   avg lore diff (A-B) ${(st.loreDiffSum / Math.max(1, st.games)).toFixed(1)}`,
    `  ink-screw (<${SCREW_MIN} ink after ${SCREW_OWN_TURNS} turns): A ${pct(st.aScrewed, st.screwChecked).trim()}  B ${pct(st.bScrewed, st.screwChecked).trim()}`,
  ];
  return lines.join("\n");
}

/** A square table of row-vs-column win rates (row's point of view). */
function matrix(title: string, names: string[], cell: (r: string, c: string) => Stats | undefined): string {
  const w = Math.max(...names.map((n) => n.length), 4) + 2;
  const out = [title, " ".repeat(w) + names.map((n) => n.padStart(w)).join("")];
  for (const r of names) {
    out.push(r.padEnd(w) + names.map((c) => {
      const st = r === c ? undefined : cell(r, c);
      return (st ? `${(100 * (st.aWins / Math.max(1, st.games))).toFixed(1)}%` : "-").padStart(w);
    }).join(""));
  }
  return out.join("\n");
}

/** The three comparisons that answer different questions: bot skill, deck strength, and play-vs-draw. */
export function describeGrid(results: MatchResult[], bots: string[], decks: string[]): string {
  const find = (a: Side, b: Side): MatchResult | undefined => results.find((m) => label(m.a) === label(a) && label(m.b) === label(b));
  const parts: string[] = [];
  for (const d of decks) {
    parts.push(matrix(`Bot skill on ${d} (both sides play this deck; cell = row bot's win %)`, bots,
      (r, c) => find({ bot: r, deck: d }, { bot: c, deck: d })?.stats));
  }
  for (const b of bots) {
    parts.push(matrix(`Deck strength with ${b} (both sides use this bot; cell = row deck's win %)`, decks,
      (r, c) => find({ bot: b, deck: r }, { bot: b, deck: c })?.stats));
  }
  let first = 0, finished = 0;
  for (const m of results) { first += m.stats.firstWins; finished += m.stats.games - m.stats.unfinished; }
  parts.push(`Going first wins ${pct(first, finished).trim()} of finished games (${finished} games, all matchups)`);
  return parts.join("\n\n");
}

export function toCsv(results: MatchResult[]): string {
  const head = "a_bot,a_deck,b_bot,b_deck,games,a_wins,b_wins,unfinished,a_win_on_play,a_games_on_play,a_win_on_draw,a_games_on_draw,avg_victory_turn,avg_lore_diff,a_screw,b_screw,screw_checked";
  const rows = results.map((m) => {
    const s = m.stats;
    return [m.a.bot, m.a.deck, m.b.bot, m.b.deck, s.games, s.aWins, s.bWins, s.unfinished, s.aWinsOnPlay, s.aGamesOnPlay, s.aWinsOnDraw, s.aGamesOnDraw,
      (s.winnerTurnSum / Math.max(1, s.aWins + s.bWins)).toFixed(2), (s.loreDiffSum / Math.max(1, s.games)).toFixed(2), s.aScrewed, s.bScrewed, s.screwChecked].join(",");
  });
  return [head, ...rows].join("\n") + "\n";
}

export type { Job };
