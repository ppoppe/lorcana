import { registerCard } from "../registry";
import type { AbilityDef, Condition, EffectStep } from "../types";
import { character } from "./helpers";

const playedAnother: Condition = { kind: "eventThisTurn", event: "played", who: "self", cardType: "Character", excludeSource: true };
const playedAny: Condition = { kind: "eventThisTurn", event: "played", who: "self", cardType: "Character" };
const cantQuest: EffectStep = { effectId: "modFlag", target: "previous", ifPrevious: true, params: { flag: "cantQuest", until: "endOfTurn" } };
const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const healSteps: EffectStep[] = [{ effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any", types: ["Character", "Location"] } }];

/** Tier 1 section B cards built from the shared mechanisms (targets, conditions, statics, modifiers). */
export const tier1MoreCards = [
  character({ fullName: "Goofy - Marley's Clumsy Spirit", ink: "Ruby", cost: 5, inkable: true, classifications: ["Storyborn", "Ally", "Ghost"], stats: [5, 5, 2],
    abilities: [ability("PREPARE YOURSELF", { kind: "OnPlay" }, { effectId: "ready", optional: true, target: { side: "any" } }, cantQuest)] }),
  character({ fullName: "Daisy Duck - Trendy Traveler", ink: "Ruby", cost: 3, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [3, 3, 1],
    abilities: [ability("BREAK IS OVER", { kind: "OnQuest" }, { effectId: "ready", optional: true, target: { side: "any", other: true }, condition: playedAny }, cantQuest)] }),
  character({ fullName: "Pluto - Vigilant Traveler", ink: "Amber", cost: 2, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [1, 4, 1],
    abilities: [ability("BEWARE OF DOG", { kind: "OnQuest" }, { effectId: "modStat", params: { stat: "strength", amount: -1, until: "nextTurn" }, target: { side: "opposing" }, condition: playedAnother })] }),
  character({ fullName: "Donald Duck - Distracted Traveler", ink: "Emerald", cost: 5, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [3, 6, 2],
    abilities: [ability("BURNING CURIOSITY", { kind: "OnQuest" }, { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" }, condition: playedAnother })] }),
  character({ fullName: "Mirage - Super Recruiter", ink: "Amethyst", cost: 4, inkable: true, classifications: ["Storyborn", "Ally"], stats: [3, 3, 1],
    abilities: [ability("BUSINESS ARRANGEMENT", { kind: "OnPlay" }, { effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "inPlay", who: "own", classifications: ["Super", "Hero"] } })] }),
  character({ fullName: "Chip - Team Player", ink: "Amber", cost: 6, inkable: true, classifications: ["Dreamborn", "Hero"], stats: [2, 7, 2],
    abilities: [ability("RANGER RESOURCEFULNESS", { kind: "OnPlay" }, { effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "inPlay", who: "own", minWillpower: 4, excludeSource: true } })] }),
  character({ fullName: "Sneezy - Startlingly Loud", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [3, 4, 1],
    abilities: [ability("GESUNDHEIT", { kind: "OnPlay" }, { effectId: "modStat", params: { stat: "lore", amount: 1 }, target: { side: "any" } })] }),
  character({ fullName: "Will o' the Wisp - Forest Spirit", ink: "Amethyst", cost: 1, inkable: true, classifications: ["Storyborn"], stats: [0, 3, 1],
    abilities: [ability("COME ON OUT", { kind: "OnBanished", inChallenge: true }, { effectId: "returnToHand", optional: true })] }),
  character({ fullName: "Bullseye - Loyal Horse", ink: "Amber", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Toy"], stats: [4, 3, 1],
    abilities: [{ name: "LET'S RIDE", trigger: { kind: "Static" }, steps: [], statics: [{ to: { scope: "self" }, mod: { kind: "stat", stat: "cost", amount: -1 }, when: { kind: "inPlay", who: "own", names: ["Woody", "Jessie"] } }] }] }),
  character({ fullName: "RC - Remote-Controlled Car", ink: "Emerald", cost: 1, inkable: true, classifications: ["Storyborn", "Ally", "Toy", "Racer"], stats: [3, 2, 2],
    abilities: [{ name: "LOW BATTERIES", trigger: { kind: "Static" }, steps: [], statics: [
      { to: { scope: "self" }, mod: { kind: "actionCost", action: "quest", ink: 1 } },
      { to: { scope: "self" }, mod: { kind: "actionCost", action: "challenge", ink: 1 } },
    ] }] }),
  { ...character({ fullName: "Lord MacGuffin - Clever Swordsman", ink: "Emerald", cost: 5, inkable: false, classifications: ["Storyborn", "Ally"], stats: [6, 4, 2],
    abilities: [ability("WAIT FOR IT...", { kind: "OnPlay" }, { effectId: "damage", params: { n: 3 }, target: { side: "any", damaged: true }, condition: { kind: "sourceExerted" } })] }), mayEnterExerted: true },
  character({ fullName: "Violet Parr - Learning New Powers", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Super", "Hero"], stats: [4, 2, 1], keywords: [{ kind: "Evasive" }],
    abilities: [ability("DEFLECT", { kind: "OnPlay" },
      { effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any", damaged: true } },
      { effectId: "damage", params: { n: 1 }, ifPrevious: true, target: { side: "opposing" } })] }),
  character({ fullName: "Julieta Madrigal - Caring Baker", ink: "Amber", cost: 1, inkable: true, classifications: ["Dreamborn", "Mentor", "Madrigal"], stats: [1, 2, 1],
    abilities: [ability("MAKE A WISH", { kind: "OnPlay" }, ...healSteps), ability("MAKE A WISH", { kind: "OnQuest" }, ...healSteps)] }),
];

for (const c of tier1MoreCards) registerCard(c);
