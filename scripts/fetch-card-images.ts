/**
 * Downloads card art for every implemented card into packages/web/public/cards/<id>.webp (git-ignored: artwork is never committed).
 * Source: LorcanaJSON (card list) -> Ravensburger's image server. Run: npm run cards:images [-- --force]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { implementedCards } from "../packages/engine/src/index";
import { loadCards, pickPrintings } from "./lorcanajson";

const OUT = new URL("../packages/web/public/cards/", import.meta.url);
const force = process.argv.includes("--force");

mkdirSync(OUT, { recursive: true });
const byId = pickPrintings(await loadCards());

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
    const resized = sharp(Buffer.from(await img.arrayBuffer())).resize({ width: 420 });
    writeFileSync(file, await resized.clone().webp({ quality: 80 }).toBuffer());
    writeFileSync(new URL(`${id}.jpg`, OUT), await resized.clone().jpeg({ quality: 75 }).toBuffer()); // old iPads (Safari < 14) cannot show WebP
    done++;
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(`downloaded ${done}, already had ${skipped}, missing ${missing.length}${missing.length ? `: ${missing.join(", ")}` : ""}`);
