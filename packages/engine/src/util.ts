import type { CardDefinition, CardInstance, GameState, Keyword } from "./types";

export const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0);

export function findKeyword<K extends Keyword["kind"]>(
  def: CardDefinition,
  kind: K,
): Extract<Keyword, { kind: K }> | undefined {
  return def.keywords.find((k): k is Extract<Keyword, { kind: K }> => k.kind === kind);
}

/** A card in play, with its controller. */
export function locate(state: GameState, uid: number): { p: 0 | 1; card: CardInstance } | undefined {
  for (const p of [0, 1] as const) {
    const card = state.players[p].play.find((c) => c.uid === uid);
    if (card) return { p, card };
  }
  return undefined;
}
