import { getCard } from "./registry";
import { inksOfDef } from "./types";

export const MIN_DECK_SIZE = 60;
export const MAX_INK_COLORS = 2;
export const MAX_COPIES = 4;

export interface DeckValidation {
  valid: boolean;
  errors: string[];
}

/** `defIds` is the full card list (one entry per copy). Copies are counted per full card name. */
export function validateDeck(defIds: string[]): DeckValidation {
  const errors: string[] = [];
  if (defIds.length < MIN_DECK_SIZE) {
    errors.push(`Deck has ${defIds.length} cards; minimum is ${MIN_DECK_SIZE}`);
  }
  const copies = new Map<string, number>();
  const limits = new Map<string, number>();
  const inks = new Set<string>();
  for (const id of defIds) {
    const def = getCard(id);
    for (const i of inksOfDef(def)) inks.add(i);
    if (def.maxCopies !== undefined) limits.set(def.fullName, def.maxCopies);
    copies.set(def.fullName, (copies.get(def.fullName) ?? 0) + 1);
  }
  if (inks.size > MAX_INK_COLORS) {
    errors.push(`Deck uses ${inks.size} ink colors (${[...inks].sort().join(", ")}); maximum is ${MAX_INK_COLORS}`);
  }
  for (const [name, n] of copies) {
    const limit = limits.get(name) ?? MAX_COPIES;
    if (n > limit) errors.push(`${n} copies of "${name}"; maximum is ${limit}`);
  }
  return { valid: errors.length === 0, errors };
}
