import { findCard, getCard, strength, willpower } from "../../engine/src/index";
import type { Action, GameState } from "../../engine/src/index";
import { LENNY } from "./tutorial";

export type CoachKind = "ink" | "play" | "read" | "challenge" | "quest" | "pass" | "choice" | "wait";

/** What the tutorial coach says right now, and which move it points at (that card or button glows on the board). */
export interface Coach { kind: CoachKind; action?: Action; short: string; }

/** A longer explanation, shown once the first time a lesson comes up. */
export const LESSONS: Record<"welcome" | "ink" | "play" | "read" | "challenge" | "quest" | "pass", { title: string; lines: string[] }> = {
  welcome: {
    title: "Welcome to Lorcana!",
    lines: [
      "The goal: be the first player to collect 20 lore.",
      "You earn lore by sending your characters on quests. On your turn you can add ink, play cards, quest or challenge, and then pass.",
      "Don't worry about remembering it all. I'll point at what to do next. Look for the glowing card or button, and tap it.",
    ],
  },
  ink: {
    title: "Add Ink",
    lines: [
      "Ink is the energy that pays for your cards. Once each turn you may add one card from your hand to your inkwell (face down).",
      "Every card in your inkwell gives you 1 ink to spend each turn. Tap the glowing card, then choose Ink.",
    ],
  },
  play: {
    title: "Play a Character",
    lines: [
      "The number in a card's top corner is its ink cost. You can play it if you have that much ready ink.",
      "A new character needs to wait one turn before it can quest or challenge. Tap the glowing card, then choose Play.",
    ],
  },
  read: {
    title: "Read Your Cards",
    lines: [
      "Many cards have a special ability written on them. Press and hold on a card to read it up close.",
      "This card's ability happens the moment you play it. Read it first, then tap the card, choose Play, and watch it work.",
    ],
  },
  quest: {
    title: "Go on a Quest",
    lines: [
      "Questing sends a character to earn lore. The gold number on the card says how much.",
      "The character tilts sideways (that's called exerted) and rests until your next turn. Tap the glowing character, then choose Quest.",
    ],
  },
  challenge: {
    title: "Challenge!",
    lines: [
      "You can attack a tilted (exerted) character of your opponent's. Your characters hit each other with their strength.",
      "If a character takes damage equal to its willpower, it is banished. This attack is a good one: yours wins and survives. Tap your glowing character, then the glowing target.",
    ],
  },
  pass: {
    title: "Pass the Turn",
    lines: [
      "When you have nothing good left to do, pass the turn. Your tilted characters and ink stand back up at the start of your next turn, and you draw a card.",
    ],
  },
};

/** A challenge worth showing a beginner: it banishes the defender and the attacker survives. */
function goodChallenge(state: GameState, legal: Action[]): Action | undefined {
  for (const a of legal) {
    if (a.type !== "CHALLENGE") continue;
    const att = findCard(state, a.attacker)?.card, def = findCard(state, a.defender)?.card;
    if (!att || !def || getCard(def.defId).type !== "Character") continue;
    if (strength(state, att) >= willpower(state, def) - def.damage && strength(state, def) < willpower(state, att) - att.damage) return a;
  }
  return undefined;
}

const cost = (state: GameState, uid: number): number => { const f = findCard(state, uid); return f ? getCard(f.card.defId).cost : 0; };

/** Suggest the next sensible move for `me`: ink, then play, then a good challenge, then quest, then pass. */
export function coachFor(state: GameState, legal: Action[], me: 0 | 1): Coach | null {
  if (state.phase === "gameOver") return null;
  const pend = state.pending;
  if (pend) {
    return pend.player === me ? { kind: "choice", short: "👉 Make a choice. Tap one of the glowing cards or the buttons." } : { kind: "wait", short: "Your opponent is choosing…" };
  }
  const acting = state.active;
  if (acting !== me) return { kind: "wait", short: "Your opponent's turn. Watch what they do!" };
  // Never ink the card the turn-7 lesson is about: if he is the only choice, skip inking this turn.
  const inks = legal.filter((a): a is Extract<Action, { type: "INK_CARD" }> => a.type === "INK_CARD" && findCard(state, a.uid)?.card.defId !== LENNY);
  // Inking every turn is not a rule: once the inkwell covers the most expensive card in hand (and there are 5+), keep the cards instead.
  const have = state.players[me].inkwell.length;
  const priciest = Math.max(0, ...state.players[me].hand.filter((c) => c.defId !== LENNY).map((c) => getCard(c.defId).cost));
  const enough = have >= 8 || (have >= 5 && priciest <= have);
  if (inks.length > 0 && !enough) {
    const pool = inks;
    const pick = pool.reduce((best, a) => (cost(state, a.uid) > cost(state, best.uid) ? a : best));
    return { kind: "ink", action: pick, short: "👉 Add ink: tap the glowing card, then tap Ink." };
  }
  const allPlays = legal.filter((a): a is Extract<Action, { type: "PLAY_CARD" }> => a.type === "PLAY_CARD" && a.shiftOnto === undefined && !a.alt && !a.exerted);
  const plain = (uid: number): boolean => { const f = findCard(state, uid); return !!f && getCard(f.card.defId).abilities.length === 0; };
  // The first two turns use cards with no abilities, so nothing asks a beginner for a choice yet.
  const plays = state.turn <= 3 && allPlays.some((a) => plain(a.uid)) ? allPlays.filter((a) => plain(a.uid)) : allPlays;
  if (plays.length > 0) {
    const isChar = (uid: number): boolean => { const f = findCard(state, uid); return !!f && getCard(f.card.defId).type === "Character"; };
    const pick = plays.reduce((best, a) => {
      const ca = isChar(a.uid) ? 1 : 0, cb = isChar(best.uid) ? 1 : 0;
      return ca !== cb ? (ca > cb ? a : best) : cost(state, a.uid) > cost(state, best.uid) ? a : best;
    });
    const lenny = plays.find((a) => findCard(state, a.uid)?.card.defId === LENNY);
    if (lenny) return { kind: "read", action: lenny, short: "👉 Press and hold the glowing card to read what it does. Then tap it and choose Play." };
    if (cost(state, pick.uid) === 2 && state.turn <= 3) { // the player's second turn: two ink, so a two-cost card is now possible
      const name = (findCard(state, pick.uid) ? getCard(findCard(state, pick.uid)!.card.defId).fullName : "a card").split(" - ")[0];
      return { kind: "play", action: pick, short: `👉 Now that you have two ink, you can play ${name}, who costs 2! Tap the glowing card, then tap Play.` };
    }
    return { kind: "play", action: pick, short: "👉 Play a card: tap the glowing card, then tap Play." };
  }
  const ch = goodChallenge(state, legal);
  if (ch) return { kind: "challenge", action: ch, short: "👉 Challenge! Tap the glowing character, then the glowing target." };
  const quests = legal.filter((a): a is Extract<Action, { type: "QUEST" }> => a.type === "QUEST");
  if (quests.length > 0) {
    const lore = (uid: number): number => { const f = findCard(state, uid); return f ? getCard(f.card.defId).lore ?? 0 : 0; };
    const pick = quests.reduce((best, a) => (lore(a.uid) > lore(best.uid) ? a : best));
    return { kind: "quest", action: pick, short: "👉 Quest for lore: tap the glowing character, then tap Quest." };
  }
  return { kind: "pass", action: { type: "PASS_TURN" }, short: "👉 All done? Tap Pass turn." };
}
