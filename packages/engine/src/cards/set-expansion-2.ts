import { registerCard } from "../registry";
import type { AbilityDef, CardFilter, CardType, Condition, EffectStep, EventFilter, Keyword, Mod } from "../types";
import { addMod, character, onPlay, onQuest } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const statics = (name: string, ...s: NonNullable<AbilityDef["statics"]>): AbilityDef => ({ name, trigger: { kind: "Static" }, steps: [], statics: s });
const ALL_TYPES: CardType[] = ["Action", "Song", "Item", "Location", "Character"];
const SELF: CardFilter = { self: true };
const ownAction: CardFilter = { side: "own", types: ["Action", "Song"] };
const shift = (cost: number): Keyword => ({ kind: "Shift", cost });
const str = (amount: number): Mod => ({ kind: "stat", stat: "strength", amount });
const lore = (amount: number, per?: "damage" | "opposingHand"): Mod => ({ kind: "stat", stat: "lore", amount, ...(per ? { per } : {}) });
const oppHandEmpty: Condition = { kind: "handSize", side: "opposing", max: 0 };
const ownCharacters: CardFilter = { side: "own", types: ["Character"] };
const ownDwarfs: CardFilter = { side: "own", classifications: ["Seven Dwarfs"] };
const cantQuestSelf: EffectStep = { ...addMod({ kind: "flag", flag: "cantQuest" }, "endOfTurn", "self"), ifPrevious: true };
/** "During your turn, whenever this character banishes another character in a challenge, you may ready this character. They can't quest for the rest of this turn." */
const banishesInChallenge = (name: string): AbilityDef => ability(name,
  onEvent({ event: "banished", subject: { other: true, types: ["Character"] }, inChallenge: true, banisher: SELF, turn: "own" }),
  { effectId: "ready", optional: true, target: "self" }, cantQuestSelf);
const bothWays = (name: string, ...steps: EffectStep[]): AbilityDef[] => [
  ability(name, onPlay(), ...steps),
  ability(name, onEvent({ event: "left", subject: SELF }), ...steps),
];

/** Batch 2 of Rise of the Floodborn: cards unlocked by the new engine pieces (not / hand-size / own-stat conditions, per-count stats, leaves-play, damaged, healed, discarded and challenge-banisher events, return from discard). */
export const expansion2Cards = [
  character({ fullName: "Bashful - Hopeless Romantic", ink: "Amber", cost: 4, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [2, 5, 3],
    abilities: [statics("OH, GOSH!", { to: SELF, mod: { kind: "flag", flag: "cantQuest" }, when: { kind: "not", of: { kind: "exists", filter: { ...ownDwarfs, other: true } } } })] }),
  character({ fullName: "Snow White - Well Wisher", ink: "Amber", cost: 6, inkable: false, classifications: ["Floodborn", "Hero", "Princess"], stats: [3, 5, 2],
    keywords: [shift(4)],
    abilities: [ability("WISHES COME TRUE", onQuest(), { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Character"] } })] }),
  character({ fullName: "Rapunzel - Gifted Artist", ink: "Amber", cost: 5, inkable: true, classifications: ["Floodborn", "Hero", "Princess"], stats: [0, 6, 2],
    keywords: [shift(3)],
    abilities: [ability("LET YOUR POWER SHINE", onEvent({ event: "healed", subject: ownCharacters }), { effectId: "draw", params: { n: 1 }, optional: true })] }),
  character({ fullName: "Sleepy - Nodding Off", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [2, 3, 2],
    abilities: [ability("YAWN!", onPlay(), { effectId: "exert", target: "self" })] }),
  character({ fullName: "Sneezy - Very Allergic", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [1, 4, 1],
    abilities: [ability("AH-CHOO!", onPlay(ownDwarfs), addMod(str(-1), "endOfTurn", { side: "any" }))] }),
  character({ fullName: "Merlin - Crab", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Mentor", "Sorcerer"], stats: [3, 3, 1],
    abilities: bothWays("READY OR NOT!", addMod({ kind: "keyword", keyword: { kind: "Challenger", value: 3 } }, "endOfTurn", { side: "any" })) }),
  character({ fullName: "Merlin - Goat", ink: "Amethyst", cost: 4, inkable: true, classifications: ["Storyborn", "Mentor", "Sorcerer"], stats: [4, 3, 1],
    abilities: bothWays("HERE I COME!", { effectId: "gainLore", params: { n: 1 } }) }),
  character({ fullName: "Merlin - Rabbit", ink: "Amethyst", cost: 4, inkable: false, classifications: ["Storyborn", "Mentor", "Sorcerer"], stats: [2, 3, 1],
    abilities: bothWays("HOPPITY HIP!", { effectId: "draw", params: { n: 1 }, optional: true }) }),
  character({ fullName: "Belle - Bookworm", ink: "Emerald", cost: 3, inkable: false, classifications: ["Storyborn", "Hero", "Princess"], stats: [2, 4, 1],
    abilities: [statics("USE YOUR IMAGINATION", { to: SELF, mod: lore(2), when: oppHandEmpty })] }),
  character({ fullName: "Gaston - Scheming Suitor", ink: "Emerald", cost: 2, inkable: true, classifications: ["Storyborn", "Villain"], stats: [1, 3, 1],
    abilities: [statics("YES, I'M INTIMIDATING", { to: SELF, mod: str(3), when: oppHandEmpty })] }),
  character({ fullName: "Flynn Rider - His Own Biggest Fan", ink: "Emerald", cost: 4, inkable: false, classifications: ["Floodborn", "Hero", "Prince"], stats: [2, 3, 4],
    keywords: [shift(2), { kind: "Evasive" }],
    abilities: [statics("ONE LAST, BIG SCORE", { to: SELF, mod: lore(-1, "opposingHand") })] }),
  character({ fullName: "Pain - Underworld Imp", ink: "Emerald", cost: 2, inkable: true, classifications: ["Storyborn", "Ally"], stats: [1, 4, 1],
    abilities: [statics("COMING, YOUR MOST LUGUBRIOUSNESS", { to: SELF, mod: lore(2), when: { kind: "sourceStat", stat: "strength", min: 5 } })] }),
  character({ fullName: "Pete - Bad Guy", ink: "Emerald", cost: 5, inkable: true, classifications: ["Storyborn", "Villain"], stats: [3, 4, 2],
    keywords: [{ kind: "Ward" }],
    abilities: [
      ability("TAKE THAT!", onEvent({ event: "played", subject: ownAction }), addMod(str(2), "endOfTurn", "self")),
      statics("WHO'S NEXT?", { to: SELF, mod: lore(2), when: { kind: "sourceStat", stat: "strength", min: 7 } }),
    ] }),
  character({ fullName: "Prince John - Greediest of All", ink: "Emerald", cost: 3, inkable: false, classifications: ["Dreamborn", "Villain", "Prince"], stats: [1, 2, 2],
    keywords: [{ kind: "Ward" }],
    abilities: [ability("I SENTENCE YOU", onEvent({ event: "discarded", subject: { side: "opposing", types: ALL_TYPES } }), { effectId: "draw", params: { n: 1 }, optional: true })] }),
  character({ fullName: "Beast - Relentless", ink: "Emerald", cost: 6, inkable: true, classifications: ["Storyborn", "Hero", "Prince"], stats: [4, 5, 2],
    abilities: [ability("SECOND WIND", onEvent({ event: "damaged", subject: { side: "opposing", types: ["Character"] } }), { effectId: "ready", optional: true, target: "self" })] }),
  character({ fullName: "Donald Duck - Not Again!", ink: "Ruby", cost: 5, inkable: true, classifications: ["Dreamborn", "Hero"], stats: [1, 5, 1],
    keywords: [{ kind: "Evasive" }],
    abilities: [statics("PHOOEY!", { to: SELF, mod: lore(1, "damage") })] }),
  character({ fullName: "Mother Gothel - Withered and Wicked", ink: "Ruby", cost: 2, inkable: true, classifications: ["Storyborn", "Villain"], stats: [3, 4, 1],
    abilities: [ability("WHAT HAVE YOU DONE?!", onPlay(), { effectId: "damage", params: { n: 3 }, target: "self" })] }),
  character({ fullName: "Raya - Headstrong", ink: "Ruby", cost: 3, inkable: true, classifications: ["Storyborn", "Hero", "Princess"], stats: [2, 3, 1],
    abilities: [banishesInChallenge("NOTE TO SELF, DON'T DIE")] }),
  character({ fullName: "Scar - Vicious Cheater", ink: "Ruby", cost: 7, inkable: false, classifications: ["Storyborn", "Villain"], stats: [6, 5, 2],
    keywords: [{ kind: "Rush" }],
    abilities: [banishesInChallenge("DADDY ISN'T HERE TO SAVE YOU")] }),
  character({ fullName: "Alice - Growing Girl", ink: "Sapphire", cost: 3, inkable: true, classifications: ["Dreamborn", "Hero"], stats: [1, 4, 1],
    abilities: [
      statics("GOOD ADVICE", { to: { side: "own", other: true }, mod: { kind: "keyword", keyword: { kind: "Support" } } }),
      statics("WHAT DID I DO?", { to: SELF, mod: lore(4), when: { kind: "sourceStat", stat: "strength", min: 10 } }),
    ] }),
  character({ fullName: "Cruella De Vil - Fashionable Cruiser", ink: "Sapphire", cost: 2, inkable: true, classifications: ["Dreamborn", "Villain"], stats: [3, 2, 1],
    abilities: [statics("NOW GET GOING", { to: SELF, mod: { kind: "keyword", keyword: { kind: "Evasive" } }, when: { kind: "turn", whose: "own" } })] }),
  character({ fullName: "Grand Pabbie - Oldest and Wisest", ink: "Sapphire", cost: 7, inkable: false, classifications: ["Storyborn", "Mentor"], stats: [3, 6, 3],
    abilities: [ability("ANCIENT INSIGHT", onEvent({ event: "healed", subject: ownCharacters }), { effectId: "gainLore", params: { n: 2 } })] }),
];

for (const c of expansion2Cards) registerCard(c);
