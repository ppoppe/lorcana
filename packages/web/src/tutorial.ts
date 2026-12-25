import { createGame, getCard, reduce } from "../../engine/src/index";
import type { GameState } from "../../engine/src/index";

/** The decks the "Learn to play" game uses: the player gets Playful Teamwork, the bot Daring Heroics. */
export const TUTORIAL_DECKS = { player: "wilds-unknown-amber-emerald", bot: "wilds-unknown-amethyst-ruby" } as const;

/**
 * The tutorial always uses this seed, so every run is the same game to begin with: the same opening hand, the same draws,
 * a two-cost card on turn 3, Lenny on turn 7 and a safe challenge on turn 5 (checked in test/tutorial.test.ts).
 */
export const TUTORIAL_SEED = 27;

/** A friendly opening hand: several inkable cards, a few cheap characters to play first, and nothing too expensive. */
function friendly(state: GameState): boolean {
  const hand = state.players[0].hand.map((c) => getCard(c.defId));
  if (state.players[0].hand.some((c) => c.defId === LENNY)) return false; // Lenny arrives on turn 7 (see below)
  const cheapChars = hand.filter((d) => d.type === "Character" && d.cost <= 3).length;
  // Plain cards (no abilities) for the first two turns, so a beginner is not asked to make a choice before they know the basics.
  const plainOne = hand.some((d) => d.type === "Character" && d.cost === 1 && d.abilities.length === 0);
  const twoDrop = hand.some((d) => d.type === "Character" && d.cost === 2 && d.abilities.length === 0); // for turn 3: "now that you have two ink..."
  const inkFodder = hand.filter((d) => d.inkable && d.cost >= 3).length >= 2; // what the coach inks on turns 1 and 2, so the two-drop stays in hand
  return hand.filter((d) => d.inkable).length >= 3 && cheapChars >= 2 && plainOne && twoDrop && inkFodder && hand.filter((d) => d.cost >= 6).length <= 1;
}

/** The card the tutorial plays up on turn 7 (the player's fourth turn, with four ink): "press and hold to read it, then watch it happen". */
export const LENNY = "lenny-toy-binoculars";

/** Put Lenny third from the top of the player's deck: the starting player draws on turns 3, 5 and 7, so he is drawn on turn 7. */
function stackLenny(state: GameState): void {
  const deck = state.players[0].deck;
  const i = deck.findIndex((c) => c.defId === LENNY);
  if (i < 0 || deck.length < 3) return; // a deck without Lenny just skips the lesson
  [deck[i], deck[2]] = [deck[2]!, deck[i]!];
}

/**
 * Start a tutorial game: the player goes first with a friendly hand, and the mulligan step is skipped for both sides
 * (everyone keeps their opening hand). Looks for a friendly hand from `seed` upwards, so a rematch with a new seed varies the game.
 */
export function tutorialOpening(decks: [string[], string[]], seed: number): { state: GameState; seed: number } {
  let s = seed, state = createGame(decks, s, 0);
  for (let i = 0; i < 300 && !friendly(state); i++) state = createGame(decks, ++s, 0);
  for (let i = 0; i < 2; i++) state = reduce(state, { type: "MULLIGAN", uids: [] }); // keeping still reshuffles the deck, so stack after
  stackLenny(state);
  return { state, seed: s };
}
