import { RandomBot, ScriptedStrategy, resolveStrategy } from "../../engine/src/index";
import type { Strategy, StrategyDef, StrategyLibrary } from "../../engine/src/index";

interface DeckFile { name: string; ink: string[]; cards: Record<string, number> }
export interface DeckInfo { id: string; name: string; ink: string[]; cards: string[] }
export interface BotInfo { id: string; name: string; description: string; rules: string[] }

const stratFiles = import.meta.glob<StrategyDef>("../../../data/strategies/*.json", { eager: true, import: "default" });
const deckFiles = import.meta.glob<DeckFile>("../../../data/decks/*.json", { eager: true, import: "default" });
const baseName = (path: string): string => (path.split("/").pop() ?? path).replace(/\.json$/, "");

export const library: StrategyLibrary = Object.fromEntries(Object.entries(stratFiles).map(([p, d]) => [baseName(p), d]));

export const decks: DeckInfo[] = Object.entries(deckFiles)
  .map(([p, d]) => ({ id: baseName(p), name: d.name, ink: d.ink, cards: Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id)) }))
  .sort((a, b) => a.id.localeCompare(b.id));

const RANDOM: BotInfo = { id: "random", name: "Random", description: "Plays any legal move at random. A good first opponent.", rules: [] };

export const bots: BotInfo[] = [
  RANDOM,
  ...Object.entries(library).map(([id, def]): BotInfo => {
    const resolved = resolveStrategy(def, library);
    const rules = (resolved.rules ?? []).filter((r) => r.note).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 5).map((r) => r.note as string);
    return { id, name: def.name, description: def.description ?? "", rules };
  }),
];

export function makeBot(id: string, seed: number): Strategy {
  const def = library[id];
  return def ? new ScriptedStrategy(def, library) : new RandomBot(seed);
}

/** The strategy behind Bot Hint: the chosen bot, or the first scripted one if that bot is Random. */
export const hintBotId = (botId: string): string => (library[botId] ? botId : Object.keys(library)[0] ?? "random");

/** Rules text per card id, fetched at build time into generated/cardtext.json (absent or partial is fine). */
const textFiles = import.meta.glob<Record<string, string[]>>("./generated/cardtext.json", { eager: true, import: "default" });
/** Which sets each card was printed in, fetched at build time into generated/cardsets.json (absent: the set filter is hidden). */
const setFiles = import.meta.glob<{ sets?: Record<string, string>; cards?: Record<string, string[]> }>("./generated/cardsets.json", { eager: true, import: "default" });
const setData = Object.values(setFiles)[0] ?? {};
export const setNames: Record<string, string> = setData.sets ?? {};
export const cardSets: Record<string, string[]> = setData.cards ?? {};
export const cardText: Record<string, string[]> = Object.values(textFiles)[0] ?? {};
