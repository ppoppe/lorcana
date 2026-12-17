import type { CardDefinition } from "./types";

/** Central registry: the Deck Builder lists everything registered here. */
export const implementedCards: Record<string, CardDefinition> = {};

export function registerCard(def: CardDefinition): void {
  implementedCards[def.id] = def;
}

export function getCard(id: string): CardDefinition {
  const def = implementedCards[id];
  if (!def) throw new Error(`Unknown card id: ${id}`);
  return def;
}
