/** Saved decks (localStorage), deck text import/export and deck statistics. Pure functions, so they are easy to test. */
import { implementedCards, inksOfDef, validateDeck } from "../../engine/src/index";
import type { CardType } from "../../engine/src/index";
import { decks as starterDecks } from "./data";
import type { DeckInfo } from "./data";

export interface SavedDeck { id: string; name: string; cards: Record<string, number>; updated: number }

const KEY = "lorcana.decks";
const store = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);
const slug = (s: string): string => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function loadSaved(): SavedDeck[] {
  try {
    const raw = JSON.parse(store()?.getItem(KEY) ?? "[]") as SavedDeck[];
    return raw.map((d) => ({ ...d, cards: Object.fromEntries(Object.entries(d.cards).filter(([id, n]) => implementedCards[id] && n > 0)) }));
  } catch { return []; }
}
const saveAll = (list: SavedDeck[]): void => { store()?.setItem(KEY, JSON.stringify(list)); };
export function upsertDeck(deck: SavedDeck): void {
  const list = loadSaved().filter((d) => d.id !== deck.id);
  saveAll([{ ...deck, updated: Date.now() }, ...list]);
}
export function removeDeck(id: string): void { saveAll(loadSaved().filter((d) => d.id !== id)); }
export const newDeckId = (): string => `custom-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export const toList = (cards: Record<string, number>): string[] => Object.entries(cards).flatMap(([id, n]) => Array<string>(n).fill(id));
export const countOf = (cards: Record<string, number>): number => Object.values(cards).reduce((a, b) => a + b, 0);
export const inksOf = (cards: Record<string, number>): string[] => [...new Set(Object.keys(cards).flatMap((id) => { const d = implementedCards[id]; return d ? inksOfDef(d) : []; }))].sort();
export const check = (cards: Record<string, number>): { valid: boolean; errors: string[] } => validateDeck(toList(cards));

/** Starter decks plus the player's own valid decks: what can be chosen to play with. */
export function playableDecks(): DeckInfo[] {
  const mine = loadSaved().filter((d) => check(d.cards).valid).map((d): DeckInfo => ({ id: d.id, name: d.name, ink: inksOf(d.cards), cards: toList(d.cards) }));
  return [...starterDecks, ...mine];
}
export function findDeck(id: string): DeckInfo | undefined { return playableDecks().find((d) => d.id === id); }

export function deckStats(cards: Record<string, number>) {
  const curve = Array<number>(9).fill(0); // cost 0..7, and 8 = "8+"
  const byType: Record<string, number> = {}, byInk: Record<string, number> = {};
  let inkable = 0, uninkable = 0;
  for (const [id, n] of Object.entries(cards)) {
    const c = implementedCards[id];
    if (!c) continue;
    curve[Math.min(c.cost, 8)] = (curve[Math.min(c.cost, 8)] ?? 0) + n;
    byType[c.type] = (byType[c.type] ?? 0) + n;
    for (const i of inksOfDef(c)) byInk[i] = (byInk[i] ?? 0) + n;
    if (c.inkable) inkable += n; else uninkable += n;
  }
  return { total: countOf(cards), curve, byType: byType as Partial<Record<CardType, number>>, byInk, inkable, uninkable };
}

/** "4 Woody - Waiting for a Friend", one per line. */
export function formatDeckText(name: string, cards: Record<string, number>): string {
  const lines = Object.entries(cards).map(([id, n]) => ({ n, c: implementedCards[id] })).filter((x) => x.c)
    .sort((a, b) => (a.c?.cost ?? 0) - (b.c?.cost ?? 0) || (a.c?.fullName ?? "").localeCompare(b.c?.fullName ?? ""))
    .map((x) => `${x.n} ${x.c?.fullName ?? ""}`);
  return [`# ${name}`, ...lines].join("\n");
}

/** Reads the text format above (also "4x Name", other dashes) or a JSON deck `{ name, cards: { id: n } }`. Unknown cards are reported, not fatal. */
export function parseDeckText(text: string): { name?: string; cards: Record<string, number>; unknown: string[] } {
  const cards: Record<string, number> = {}, unknown: string[] = [];
  const add = (id: string, n: number): void => { cards[id] = Math.min(99, (cards[id] ?? 0) + n); };
  const t = text.trim();
  if (t.startsWith("{")) {
    try {
      const j = JSON.parse(t) as { name?: string; cards?: Record<string, number> };
      for (const [id, n] of Object.entries(j.cards ?? {})) (implementedCards[id] ? add(id, Number(n) || 0) : unknown.push(id));
      return { ...(j.name ? { name: j.name } : {}), cards, unknown };
    } catch { /* fall through to text */ }
  }
  let name: string | undefined;
  const byBase = new Map<string, string[]>();
  for (const c of Object.values(implementedCards)) byBase.set(slug(c.name), [...(byBase.get(slug(c.name)) ?? []), c.id]);
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { name = name ?? line.replace(/^#+\s*/, ""); continue; }
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    const n = m ? Number(m[1]) : 1;
    const label = (m ? m[2] : line) as string;
    const id = slug(label.replace(/[–—]/g, "-"));
    const bases = byBase.get(id);
    const hit = implementedCards[id] ? id : bases?.length === 1 ? bases[0] : undefined;
    if (hit) add(hit, n); else unknown.push(label);
  }
  return { ...(name ? { name } : {}), cards, unknown };
}
