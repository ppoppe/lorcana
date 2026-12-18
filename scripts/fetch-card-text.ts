/**
 * Also writes generated/cardsets.json ({ sets: { number: name }, cards: { id: [set numbers] } }) for the deck builder's set filter.
 * Writes rules text for every implemented card to packages/web/src/generated/cardtext.json ({ id: [ability text, ...] }).
 * Git-ignored: it is fetched fresh at build time (npm run build / dev run this first) and never committed.
 * If the download fails the app still builds; cards just show no rules text on the CSS frame.
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { implementedCards } from "../packages/engine/src/index";
import { pickPrintings, slug } from "./lorcanajson";
import type { LjCard } from "./lorcanajson";

const OUT = new URL("../packages/web/src/generated/", import.meta.url);
const FILE = new URL("cardtext.json", OUT);
const SETS_FILE = new URL("cardsets.json", OUT);
mkdirSync(OUT, { recursive: true });
try {
  const res = await fetch("https://lorcanajson.org/files/current/en/allCards.json", { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`LorcanaJSON: HTTP ${res.status}`);
  const data = (await res.json()) as { sets: Record<string, { name: string; type?: string }>; cards: (LjCard & { setCode: string | number })[] };
  const all = data.cards;
  const byId = pickPrintings(all);
  // Every numbered set a card was printed in (reprints count), so the builder can filter by "my sets".
  const inSets: Record<string, Set<string>> = {};
  for (const c of all) {
    const code = String(c.setCode);
    if (!/^\d+$/.test(code)) continue;
    (inSets[slug(c.fullName)] ??= new Set()).add(code);
  }
  const cardSets: Record<string, string[]> = {};
  const usedSets = new Set<string>();
  for (const id of Object.keys(implementedCards)) {
    const codes = [...(inSets[id] ?? [])].sort((a, b) => +a - +b);
    if (codes.length) { cardSets[id] = codes; codes.forEach((c) => usedSets.add(c)); }
  }
  const setNames: Record<string, string> = {};
  for (const code of [...usedSets].sort((a, b) => +a - +b)) setNames[code] = data.sets[code]?.name ?? `Set ${code}`;
  writeFileSync(SETS_FILE, JSON.stringify({ sets: setNames, cards: cardSets }));
  const text: Record<string, string[]> = {};
  for (const id of Object.keys(implementedCards)) {
    const lines = (byId.get(id)?.abilities ?? []).map((a) => (a.fullText ?? "").replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
    if (lines.length) text[id] = lines;
  }
  writeFileSync(FILE, JSON.stringify(text));
  const missing = Object.keys(implementedCards).filter((id) => !text[id]).length;
  console.log(`rules text for ${Object.keys(text).length} cards (${missing} without)`);
} catch (e) {
  if (!existsSync(FILE)) writeFileSync(FILE, "{}");
  if (!existsSync(SETS_FILE)) writeFileSync(SETS_FILE, "{}");
  console.warn(`card text not updated (${(e as Error).message}); continuing without it`);
  if (process.env.CI) process.exit(1); // the hosted build must not silently lose all rules text
}
