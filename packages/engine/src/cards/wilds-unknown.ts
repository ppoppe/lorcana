import { registerCard } from "../registry";
import type { CardDefinition } from "../types";
import { onPlay } from "./helpers";

/** Stats and text verified against lorcana-oracle (set 12). */
export const wildsUnknownCards: CardDefinition[] = [
  {
    id: "woody-waiting-for-a-friend",
    name: "Woody", version: "Waiting for a Friend", fullName: "Woody - Waiting for a Friend",
    ink: "Amber", type: "Character", cost: 1, inkable: true,
    classifications: ["Storyborn", "Hero", "Toy"],
    strength: 2, willpower: 2, lore: 1,
    keywords: [], abilities: [],
  },
  {
    id: "woody-leader-of-the-toys",
    name: "Woody", version: "Leader of the Toys", fullName: "Woody - Leader of the Toys",
    ink: "Amber", type: "Character", cost: 4, inkable: true,
    classifications: ["Storyborn", "Hero", "Toy"],
    strength: 3, willpower: 4, lore: 1,
    keywords: [],
    abilities: [{
      name: "LET'S GO HOME",
      trigger: onPlay(),
      steps: [{
        effectId: "lookTopPick",
        params: { n: 4, take: [{ types: ["Character"], classifications: ["Toy"] }, { types: ["Location"], names: ["Andy's Room"] }] },
      }],
    }],
  },
];

for (const c of wildsUnknownCards) registerCard(c);
