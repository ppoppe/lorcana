/**
 * Writes rules text for every implemented card to packages/web/src/generated/cardtext.json ({ id: [ability text, ...] }).
 * Git-ignored: it is fetched fresh at build time (npm run build / dev run this first) and never committed.
 * If the download fails the app still builds; cards just show no rules text on the CSS frame.
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { implementedCards } from "../packages/engine/src/index";
import { loadCards, pickPrintings } from "./lorcanajson";

const OUT = new URL("../packages/web/src/generated/", import.meta.url);
const FILE = new URL("cardtext.json", OUT);
mkdirSync(OUT, { recursive: true });
try {
  const byId = pickPrintings(await loadCards());
  const text: Record<string, string[]> = {};
  for (const id of Object.keys(implementedCards)) {
    const lines = (byId.get(id)?.abilities ?? []).map((a) => (a.fullText ?? "").replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
    if (lines.length) text[id] = lines;
  }
  writeFileSync(FILE, JSON.stringify(text));
  console.log(`rules text for ${Object.keys(text).length} cards`);
} catch (e) {
  if (!existsSync(FILE)) writeFileSync(FILE, "{}");
  console.warn(`card text not updated (${(e as Error).message}); continuing without it`);
}
