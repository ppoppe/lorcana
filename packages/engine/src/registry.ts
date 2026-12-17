import type { CardDefinition, GameState } from "./types";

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

export interface EffectCtx {
  player: 0 | 1;
  sourceUid: number;
  targetUid?: number;
  params: Record<string, number | string | boolean>;
}
export type EffectFn = (state: GameState, ctx: EffectCtx) => void;

const effects: Record<string, EffectFn> = {};

export function registerEffect(id: string, fn: EffectFn): void {
  effects[id] = fn;
}

export function getEffect(id: string): EffectFn {
  const fn = effects[id];
  if (!fn) throw new Error(`Unknown effect id: ${id}`);
  return fn;
}
