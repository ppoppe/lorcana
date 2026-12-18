/**
 * Downloads card art for every implemented card into packages/web/public/cards/<id>.webp (git-ignored: artwork is never committed).
 * Source: LorcanaJSON (card list) -> Ravensburger's image server. Run: npm run cards:images [-- --force]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { implementedCards } from "../packages/engine/src/index";

interface LjCard { fullName: string; images?: { full?: string } }
const OUT = new URL("../packages/web/public/cards/", import.meta.url);
const force = process.argv.includes("--force");
const slug = (s: string): string => s.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

mkdirSync(OUT, { recursive: true });
const res = await fetch("https://lorcanajson.org/files/current/en/allCards.json");
if (!res.ok) throw new Error(`LorcanaJSON: HTTP ${res.status}`);
const all = ((await res.json()) as { cards: LjCard[] }).cards;

// One image per card id: prefer the Wilds Unknown printing (set 12), then any numbered set, then anything (promos).
const rank = (c: LjCard): number => (c.images?.full?.includes("/set12/") ? 0 : /\/set\d+\//.test(c.images?.full ?? "") ? 1 : 2);
const byId = new Map<string, LjCard>();
for (const c of all) {
  if (!c.images?.full) continue;
  const id = slug(c.fullName), cur = byId.get(id);
  if (!cur || rank(c) < rank(cur)) byId.set(id, c);
}

let done = 0, skipped = 0;
const missing: string[] = [];
const queue = Object.keys(implementedCards);
async function worker(): Promise<void> {
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    const file = new URL(`${id}.webp`, OUT);
    if (!force && existsSync(file)) { skipped++; continue; }
    const url = byId.get(id)?.images?.full;
    if (!url) { missing.push(id); continue; }
    const img = await fetch(url);
    if (!img.ok) { missing.push(`${id} (HTTP ${img.status})`); continue; }
    writeFileSync(file, await sharp(Buffer.from(await img.arrayBuffer())).resize({ width: 420 }).webp({ quality: 80 }).toBuffer());
    done++;
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(`downloaded ${done}, already had ${skipped}, missing ${missing.length}${missing.length ? `: ${missing.join(", ")}` : ""}`);
