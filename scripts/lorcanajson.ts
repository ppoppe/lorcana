/** Shared helpers for the scripts that read the LorcanaJSON card list. */
export interface LjCard { fullName: string; images?: { full?: string }; abilities?: { fullText?: string }[] }

export const slug = (s: string): string => s.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function loadCards(): Promise<LjCard[]> {
  const res = await fetch("https://lorcanajson.org/files/current/en/allCards.json");
  if (!res.ok) throw new Error(`LorcanaJSON: HTTP ${res.status}`);
  return ((await res.json()) as { cards: LjCard[] }).cards;
}

/** One printing per card id: prefer the Wilds Unknown printing (set 12), then any numbered set, then anything (promos). */
export function pickPrintings(all: LjCard[]): Map<string, LjCard> {
  const rank = (c: LjCard): number => (c.images?.full?.includes("/set12/") ? 0 : /\/set\d+\//.test(c.images?.full ?? "") ? 1 : 2);
  const byId = new Map<string, LjCard>();
  for (const c of all) {
    if (!c.images?.full) continue;
    const id = slug(c.fullName), cur = byId.get(id);
    if (!cur || rank(c) < rank(cur)) byId.set(id, c);
  }
  return byId;
}
