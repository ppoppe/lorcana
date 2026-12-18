import { registerCard } from "../registry";
import type { AbilityDef, CardFilter, CardType, EffectStep, EventFilter, Keyword, Mod } from "../types";
import { addMod, character, onBanished, onChallenge, onPlay, onQuest } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const statics = (name: string, ...s: NonNullable<AbilityDef["statics"]>): AbilityDef => ({ name, trigger: { kind: "Static" }, steps: [], statics: s });
const ALL_TYPES: CardType[] = ["Character", "Action", "Song", "Item", "Location"];
const own: CardFilter = { side: "own" };
const ownFloodborn: CardFilter = { side: "own", types: ["Character"], classifications: ["Floodborn"] };
const ownAction: CardFilter = { side: "own", types: ["Action", "Song"] };
const shift = (cost: number): Keyword => ({ kind: "Shift", cost });
const str = (amount: number): Mod => ({ kind: "stat", stat: "strength", amount });
const dwarfs = (extra: CardFilter = {}): CardFilter => ({ side: "own", classifications: ["Seven Dwarfs"], ...extra });

/**
 * Batch 1 of hand-coded Rise of the Floodborn characters (set 2): those whose text fits the existing effect vocabulary.
 * Cards skipped here need new engine pieces (leaves-play / damage / ready / discard events, negated conditions, "enters exerted", etc.).
 */
export const expansion1Cards = [
  // ---- Amber ----
  character({ fullName: "Doc - Leader of the Seven Dwarfs", ink: "Amber", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [2, 3, 2],
    abilities: [ability("SHARE AND SHARE ALIKE", onQuest(), { effectId: "discountNext", params: { ink: 1, types: ["Character"] } })] }),
  character({ fullName: "Mickey Mouse - Friendly Face", ink: "Amber", cost: 6, inkable: true, classifications: ["Storyborn", "Hero"], stats: [1, 6, 3],
    abilities: [ability("GLAD YOU'RE HERE!", onQuest(), { effectId: "discountNext", params: { ink: 3, types: ["Character"] } })] }),
  character({ fullName: "Dopey - Always Playful", ink: "Amber", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [2, 2, 1],
    abilities: [ability("ODD ONE OUT", onBanished(),
      addMod(str(2), "nextTurn", { side: "own", other: true, classifications: ["Seven Dwarfs"], all: true }))] }),
  character({ fullName: "Grand Duke - Advisor to the King", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally"], stats: [2, 2, 1],
    abilities: [statics("YES, YOUR MAJESTY", { to: { side: "own", classifications: ["Prince", "Princess", "King", "Queen"] }, mod: str(1) })] }),
  character({ fullName: "Grumpy - Bad-Tempered", ink: "Amber", cost: 4, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [3, 4, 1],
    abilities: [statics("THERE'S TROUBLE A-BREWIN'", { to: dwarfs({ other: true }), mod: str(1) })] }),
  character({ fullName: "King Louie - Jungle VIP", ink: "Amber", cost: 7, inkable: true, classifications: ["Storyborn", "King"], stats: [3, 8, 2],
    abilities: [ability("LAY IT ON THE LINE", onBanished({ other: true, types: ["Character"] }), { effectId: "heal", params: { n: 2 }, optional: true, target: "self" })] }),
  character({ fullName: "Nana - Darling Family Pet", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally"], stats: [1, 3, 1],
    abilities: [ability("NURSEMAID", onPlay(ownFloodborn), { effectId: "heal", params: { n: 99 }, optional: true, target: { side: "any" } })] }),
  character({ fullName: "Rapunzel - Sunshine", ink: "Amber", cost: 2, inkable: true, classifications: ["Dreamborn", "Hero", "Princess"], stats: [1, 4, 1],
    abilities: [ability("MAGIC HAIR", { kind: "Activated", exert: true, inkCost: 0 }, { effectId: "heal", params: { n: 2 }, target: { side: "any" } })] }),
  character({ fullName: "Snow White - Lost in the Forest", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Hero", "Princess"], stats: [2, 3, 1],
    abilities: [ability("I WON'T HURT YOU", onPlay(), { effectId: "heal", params: { n: 2 }, optional: true, target: { side: "any" } })] }),
  character({ fullName: "The Queen - Commanding Presence", ink: "Amber", cost: 5, inkable: true, classifications: ["Floodborn", "Villain", "Queen"], stats: [4, 3, 2],
    keywords: [shift(2)],
    abilities: [ability("WHO IS THE FAIREST?", onQuest(), addMod(str(-4), "endOfTurn", { side: "opposing" }), addMod(str(4), "endOfTurn", { side: "any" }))] }),
  // ---- Amethyst ----
  character({ fullName: "Arthur - Wizard's Apprentice", ink: "Amethyst", cost: 3, inkable: false, classifications: ["Dreamborn", "Hero", "Sorcerer"], stats: [1, 3, 1],
    abilities: [ability("STUDENT", onQuest(), { effectId: "bounce", params: {}, optional: true, target: { side: "own", other: true } }, { effectId: "gainLore", params: { n: 2 }, ifPrevious: true })] }),
  character({ fullName: "Blue Fairy - Rewarding Good Deeds", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Fairy"], stats: [1, 1, 1],
    keywords: [{ kind: "Evasive" }],
    abilities: [ability("ETHEREAL GLOW", onPlay(ownFloodborn), { effectId: "draw", params: { n: 1 }, optional: true })] }),
  character({ fullName: "Fairy Godmother - Pure Heart", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Fairy"], stats: [3, 4, 1],
    abilities: [ability("JUST LEAVE IT TO ME", onPlay({ side: "own", names: ["Cinderella"] }), { effectId: "exert", optional: true, target: { side: "any" } })] }),
  character({ fullName: "HeiHei - Persistent Presence", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [2, 1, 1],
    abilities: [ability("HE'S BACK!", onBanished(undefined, { inChallenge: true }), { effectId: "returnToHand" })] }),
  character({ fullName: "Jiminy Cricket - Pinocchio's Conscience", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Storyborn", "Mentor"], stats: [1, 2, 1],
    keywords: [{ kind: "Evasive" }],
    abilities: [ability("THAT STILL, SMALL VOICE", onPlay(), { effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "exists", filter: { side: "own", names: ["Pinocchio"] } } })] }),
  character({ fullName: "Kuzco - Wanted Llama", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Storyborn", "King"], stats: [1, 2, 1],
    abilities: [ability("OK, WHERE AM I?", onBanished(), { effectId: "draw", params: { n: 1 }, optional: true })] }),
  character({ fullName: "Peter Pan's Shadow - Not Sewn On", ink: "Amethyst", cost: 4, inkable: false, classifications: ["Storyborn", "Ally"], stats: [2, 3, 2],
    keywords: [{ kind: "Evasive" }, { kind: "Rush" }],
    abilities: [statics("TIPTOE", { to: { side: "own", other: true, hasKeyword: "Rush" }, mod: { kind: "keyword", keyword: { kind: "Evasive" } } })] }),
  character({ fullName: "Pinocchio - On the Run", ink: "Amethyst", cost: 5, inkable: false, classifications: ["Floodborn", "Hero"], stats: [3, 3, 2],
    keywords: [shift(3)],
    abilities: [ability("LISTEN TO YOUR CONSCIENCE", onPlay(), { effectId: "bounce", params: {}, optional: true, target: { side: "any", types: ["Character", "Item"], maxCost: 3 } })] }),
  character({ fullName: "Pinocchio - Talkative Puppet", ink: "Amethyst", cost: 2, inkable: false, classifications: ["Storyborn", "Hero"], stats: [1, 1, 1],
    abilities: [ability("TELLING LIES", onPlay(), { effectId: "exert", optional: true, target: { side: "opposing" } })] }),
  // ---- Emerald ----
  character({ fullName: "Cheshire Cat - From the Shadows", ink: "Emerald", cost: 8, inkable: true, classifications: ["Floodborn"], stats: [5, 6, 2],
    keywords: [shift(5), { kind: "Evasive" }],
    abilities: [ability("WICKED SMILE", { kind: "Activated", exert: true, inkCost: 0 }, { effectId: "banish", target: { side: "any", damaged: true } })] }),
  character({ fullName: "Daisy Duck - Secret Agent", ink: "Emerald", cost: 4, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [2, 3, 2],
    abilities: [ability("THWART", onQuest(), { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" } })] }),
  character({ fullName: "Donald Duck - Sleepwalker", ink: "Emerald", cost: 3, inkable: true, classifications: ["Storyborn"], stats: [0, 5, 1],
    abilities: [ability("STARTLED AWAKE", onEvent({ event: "played", subject: ownAction }), addMod(str(2), "endOfTurn", "self"))] }),
  character({ fullName: "Dr. Facilier - Fortune Teller", ink: "Emerald", cost: 7, inkable: true, classifications: ["Storyborn", "Villain", "Sorcerer"], stats: [4, 4, 3],
    keywords: [{ kind: "Evasive" }],
    abilities: [ability("YOU'RE IN MY WORLD", onQuest(), addMod({ kind: "flag", flag: "cantQuest" }, "theirNextTurn", { side: "opposing" }))] }),
  character({ fullName: "Queen of Hearts - Quick-Tempered", ink: "Emerald", cost: 2, inkable: false, classifications: ["Dreamborn", "Villain", "Queen"], stats: [1, 2, 2],
    abilities: [ability("ROYAL RAGE", onPlay(), { effectId: "damage", params: { n: 1 }, target: { side: "opposing", damaged: true } })] }),
  // ---- Ruby ----
  character({ fullName: "Honest John - Not That Honest", ink: "Ruby", cost: 3, inkable: false, classifications: ["Storyborn", "Villain"], stats: [2, 3, 1],
    abilities: [ability("EASY STREET", onPlay(ownFloodborn), { effectId: "loseLore", params: { n: 1 } })] }),
  character({ fullName: "Lady Tremaine - Imperious Queen", ink: "Ruby", cost: 6, inkable: false, classifications: ["Floodborn", "Villain", "Queen"], stats: [3, 4, 2],
    keywords: [shift(4)],
    abilities: [ability("POWER TO RULE AT LAST", onPlay(), { effectId: "banish", target: { side: "opposing", chooser: "owner" } })] }),
  character({ fullName: "Namaari - Nemesis", ink: "Ruby", cost: 4, inkable: false, classifications: ["Storyborn", "Villain", "Princess"], stats: [3, 3, 1],
    abilities: [ability("THIS SHOULDN'T TAKE LONG", { kind: "Activated", exert: true, inkCost: 0 }, { effectId: "banish", target: "self" }, { effectId: "banish", ifPrevious: true, target: { side: "any" } })] }),
  character({ fullName: "Queen of Hearts - Sensing Weakness", ink: "Ruby", cost: 5, inkable: true, classifications: ["Floodborn", "Villain", "Queen"], stats: [4, 3, 1],
    keywords: [shift(2)],
    abilities: [ability("LET THE GAME BEGIN", onChallenge(own), { effectId: "draw", params: { n: 1 }, optional: true })] }),
  character({ fullName: "Shere Khan - Menacing Predator", ink: "Ruby", cost: 3, inkable: true, classifications: ["Storyborn", "Villain"], stats: [3, 3, 1],
    abilities: [ability("DON'T INSULT MY INTELLIGENCE", onChallenge(own), { effectId: "gainLore", params: { n: 1 } })] }),
  character({ fullName: "Tigger - One of a Kind", ink: "Ruby", cost: 3, inkable: true, classifications: ["Dreamborn", "Tigger"], stats: [3, 3, 1],
    abilities: [ability("ENERGETIC", onEvent({ event: "played", subject: ownAction }), addMod(str(2), "endOfTurn", "self"))] }),
  // ---- Sapphire ----
  character({ fullName: "Cogsworth - Grandfather Clock", ink: "Sapphire", cost: 5, inkable: true, classifications: ["Floodborn", "Ally"], stats: [2, 5, 2],
    keywords: [shift(3), { kind: "Ward" }],
    abilities: [statics("UNWIND", { to: { side: "own", other: true }, mod: { kind: "keyword", keyword: { kind: "Resist", value: 1 } } })] }),
  character({ fullName: "Cruella De Vil - Perfectly Wretched", ink: "Sapphire", cost: 5, inkable: true, classifications: ["Floodborn", "Villain"], stats: [4, 3, 2],
    keywords: [shift(3)],
    abilities: [ability("OH, NO YOU DON'T", onQuest(), addMod(str(-2), "endOfTurn", { side: "opposing" }))] }),
  character({ fullName: "Gaston - Intellectual Powerhouse", ink: "Sapphire", cost: 6, inkable: false, classifications: ["Floodborn", "Villain"], stats: [4, 4, 3],
    keywords: [shift(4)],
    abilities: [ability("DEVELOPED BRAIN", onPlay(), { effectId: "lookTopPick", params: { n: 3, take: [{ types: ALL_TYPES }] } })] }),
];

for (const c of expansion1Cards) registerCard(c);
