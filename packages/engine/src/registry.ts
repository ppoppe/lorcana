import type { CardDefinition, EffectParamsMap, EffectStep, GameState } from "./types";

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

export interface EffectCtx<K extends keyof EffectParamsMap = keyof EffectParamsMap> {
  player: 0 | 1; // controller
  sourceUid: number;
  targets: number[]; // chosen cards (empty when the step has no target)
  params: EffectParamsMap[K];
}
type StoredEffect = (state: GameState, ctx: EffectCtx) => void;

const effects: Record<string, StoredEffect> = {};

export function registerEffect<K extends keyof EffectParamsMap>(
  id: K, fn: (state: GameState, ctx: EffectCtx<K>) => void,
): void {
  effects[id] = fn as unknown as StoredEffect; // params are keyed by id, so the pairing is checked at registration
}

/** Run a step's effect. The only place the step's params meet the handler untyped. */
export function runEffect(state: GameState, step: EffectStep, ctx: Omit<EffectCtx, "params">): void {
  const fn = effects[step.effectId];
  if (!fn) throw new Error(`Unknown effect id: ${step.effectId}`);
  fn(state, { ...ctx, params: step.params } as EffectCtx);
}
