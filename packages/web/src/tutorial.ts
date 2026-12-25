import { createGame, getCard, reduce } from "../../engine/src/index";
import type { GameState } from "../../engine/src/index";

/** The decks the "Learn to play" game uses: the player gets Playful Teamwork, the bot Daring Heroics. */
export const TUTORIAL_DECKS = { player: "wilds-unknown-amber-emerald", bot: "wilds-unknown-amethyst-ruby" } as const;

/** A friendly opening hand: several inkable cards, a few cheap characters to play first, and nothing too expensive. */
function friendly(state: GameState): boolean {
  const hand = state.players[0].hand.map((c) => getCard(c.defId));
  const cheapChars = hand.filter((d) => d.type === "Character" && d.cost <= 3).length;
  return hand.filter((d) => d.inkable).length >= 3 && cheapChars >= 2 && hand.filter((d) => d.cost >= 6).length <= 1;
}

/**
 * Start a tutorial game: the player goes first with a friendly hand, and the mulligan step is skipped for both sides
 * (everyone keeps their opening hand). Looks for a friendly hand from `seed` upwards, so a rematch with a new seed varies the game.
 */
export function tutorialOpening(decks: [string[], string[]], seed: number): { state: GameState; seed: number } {
  let s = seed, state = createGame(decks, s, 0);
  for (let i = 0; i < 300 && !friendly(state); i++) state = createGame(decks, ++s, 0);
  for (let i = 0; i < 2; i++) state = reduce(state, { type: "MULLIGAN", uids: [] });
  return { state, seed: s };
}
