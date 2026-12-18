import { registerCard } from "../registry";
import type { AbilityDef } from "../types";
import { character } from "./helpers";

const fanTheFlames: AbilityDef = {
  name: "FAN THE FLAMES",
  trigger: { kind: "OnPlay" },
  steps: [
    { effectId: "ready", target: { side: "any" } },
    { effectId: "modFlag", target: "previous", params: { flag: "cantQuest", until: "endOfTurn" } },
  ],
};

/** Tier 1 cards that use derived stats, modifiers, statics, events and conditions (PLAN 1.6a acceptance cards). */
export const tier1ModifierCards = [
  character({ fullName: "LeFou - Instigator", ink: "Ruby", cost: 2, inkable: true, classifications: ["Dreamborn", "Ally"], stats: [2, 2, 1], abilities: [fanTheFlames] }),
  character({
    fullName: "Mickey Mouse - Experienced Traveler", ink: "Amethyst", cost: 3, inkable: false,
    classifications: ["Dreamborn", "Hero", "Sorcerer"], stats: [2, 3, 1],
    abilities: [{
      name: "EXPERIENCED TRAVELER", trigger: { kind: "OnQuest" },
      steps: [{ effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "eventThisTurn", event: "played", who: "self", cardType: "Character", excludeSource: true } }],
    }],
  }),
  character({
    fullName: "Sleepy - Deep Sleeper", ink: "Amethyst", cost: 1, inkable: true,
    classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [1, 2, 1],
    abilities: [{
      name: "PLEASANT DREAMS", trigger: { kind: "OnBanished" },
      steps: [{ effectId: "draw", params: { n: 1 }, optional: true, condition: { kind: "inPlay", who: "own", classifications: ["Seven Dwarfs", "Princess"] } }],
    }],
  }),
  character({
    fullName: "Bo Peep - Caring Shepherd", ink: "Amber", cost: 3, inkable: true,
    classifications: ["Storyborn", "Ally", "Toy"], stats: [2, 3, 2],
    abilities: [{
      name: "SOMEBODY DO SOMETHING!", trigger: { kind: "Static" }, steps: [],
      statics: [{ to: { scope: "own", names: ["Woody"] }, mod: { kind: "keyword", keyword: { kind: "Bodyguard" } } }],
    }],
  }),
  character({
    fullName: "The Queen - Evil Ruler", ink: "Emerald", cost: 1, inkable: true,
    classifications: ["Storyborn", "Villain", "Queen", "Sorcerer"], stats: [2, 1, 1],
    abilities: [{
      name: "UNEQUALED CRUELTY", trigger: { kind: "Static" }, steps: [],
      statics: [{ to: { scope: "self" }, mod: { kind: "stat", stat: "strength", amount: 2 }, when: { kind: "inPlay", who: "opposing", damaged: true } }],
    }],
  }),
];

for (const c of tier1ModifierCards) registerCard(c);
