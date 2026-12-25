import { registerCard } from "../registry";
import type { AbilityDef, Condition, EffectStep } from "../types";
import { addMod, character, onBanished, onPlay, onQuest, playedCharacter } from "./helpers";

const playedAnother: Condition = playedCharacter(true);
const playedAny: Condition = playedCharacter();
const cantQuest: EffectStep = addMod({ kind: "flag", flag: "cantQuest" }, "endOfTurn", "previous", { ifPrevious: true });
const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const healSteps: EffectStep[] = [{ effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any", types: ["Character", "Location"] } }];

/** Tier 1 section B cards built from the shared mechanisms (targets, conditions, statics, modifiers). */
export const tier1MoreCards = [
  character({ fullName: "Goofy - Marley's Clumsy Spirit", ink: "Ruby", cost: 5, inkable: true, classifications: ["Storyborn", "Ally", "Ghost"], stats: [5, 5, 2],
    abilities: [ability("PREPARE YOURSELF", onPlay(), { effectId: "ready", optional: true, target: { side: "any" } }, cantQuest)] }),
  character({ fullName: "Daisy Duck - Trendy Traveler", ink: "Ruby", cost: 3, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [3, 3, 1],
    abilities: [ability("BREAK IS OVER", onQuest(), { effectId: "ready", optional: true, target: { side: "any", other: true }, condition: playedAny }, cantQuest)] }),
  character({ fullName: "Pluto - Vigilant Traveler", ink: "Amber", cost: 2, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [1, 4, 1],
    abilities: [ability("BEWARE OF DOG", onQuest(), { ...addMod({ kind: "stat", stat: "strength", amount: -1 }, "nextTurn", { side: "opposing" }), condition: playedAnother })] }),
  character({ fullName: "Donald Duck - Distracted Traveler", ink: "Emerald", cost: 5, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [3, 6, 2],
    abilities: [ability("BURNING CURIOSITY", onQuest(), { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" }, condition: playedAnother })] }),
  character({ fullName: "Mirage - Super Recruiter", ink: "Amethyst", cost: 4, inkable: true, classifications: ["Storyborn", "Ally"], stats: [3, 3, 1],
    abilities: [ability("BUSINESS ARRANGEMENT", onPlay(), { effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "exists", filter: { side: "own", classifications: ["Super", "Hero"] } } })] }),
  character({ fullName: "Chip - Team Player", ink: "Amber", cost: 6, inkable: true, classifications: ["Dreamborn", "Hero"], stats: [2, 7, 2],
    abilities: [ability("RANGER RESOURCEFULNESS", onPlay(), { effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "exists", filter: { side: "own", minWillpower: 4, other: true } } })] }),
  character({ fullName: "Sneezy - Startlingly Loud", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [3, 4, 1],
    abilities: [ability("GESUNDHEIT", onPlay(), addMod({ kind: "stat", stat: "lore", amount: 1 }, "endOfTurn", { side: "any" }))] }),
  character({ fullName: "Will o' the Wisp - Forest Spirit", ink: "Amethyst", cost: 1, inkable: true, classifications: ["Storyborn"], stats: [0, 3, 1],
    abilities: [ability("COME ON OUT", onBanished(undefined, { inChallenge: true }), { effectId: "returnToHand", optional: true })] }),
  character({ fullName: "Bullseye - Loyal Horse", ink: "Amber", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Toy"], stats: [4, 3, 1],
    abilities: [{ name: "LET'S RIDE", trigger: { kind: "Static" }, steps: [], statics: [{ to: { self: true }, zone: "hand", mod: { kind: "discount", ink: 1 }, when: { kind: "exists", filter: { side: "own", names: ["Woody", "Jessie"] } } }] }] }),
  character({ fullName: "RC - Remote-Controlled Car", ink: "Emerald", cost: 1, inkable: true, classifications: ["Storyborn", "Ally", "Toy", "Racer"], stats: [3, 2, 2],
    abilities: [{ name: "LOW BATTERIES", trigger: { kind: "Static" }, steps: [], statics: [
      { to: { self: true }, mod: { kind: "actionCost", action: "quest", ink: 1 } },
      { to: { self: true }, mod: { kind: "actionCost", action: "challenge", ink: 1 } },
    ] }] }),
  { ...character({ fullName: "Lord MacGuffin - Clever Swordsman", ink: "Emerald", cost: 5, inkable: false, classifications: ["Storyborn", "Ally"], stats: [6, 4, 2],
    abilities: [ability("WAIT FOR IT...", onPlay(), { effectId: "damage", params: { n: 3 }, target: { side: "any", damaged: true }, condition: { kind: "sourceExerted" } })] }), mayEnterExerted: true },
  character({ fullName: "Violet Parr - Learning New Powers", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Super", "Hero"], stats: [4, 2, 1], keywords: [{ kind: "Evasive" }],
    abilities: [ability("DEFLECT", onPlay(),
      { effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any", damaged: true } },
      { effectId: "damage", params: { n: 1 }, ifPrevious: true, target: { side: "opposing" } })] }),
  character({ fullName: "Julieta Madrigal - Caring Baker", ink: "Amber", cost: 1, inkable: true, classifications: ["Dreamborn", "Mentor", "Madrigal"], stats: [1, 2, 1],
    abilities: [ability("RESTORING RECIPE", onPlay(), ...healSteps), ability("RESTORING RECIPE", onQuest(), ...healSteps)] }),
];

for (const c of tier1MoreCards) registerCard(c);
