import { registerCard } from "../registry";
import { character } from "./helpers";

/**
 * Tier 1 cards that need no engine work beyond existing keywords (PLAN 1.6).
 * Data checked against lorcana-oracle / the official gallery; see data/tier1-oracle-lookup.md.
 */
export const tier1ReadyCards = [
  // Set 12 (Wilds Unknown)
  character({ fullName: "Peter Pan - Searching Far and Wide", ink: "Emerald", cost: 3, inkable: true, classifications: ["Dreamborn", "Hero"], stats: [3, 3, 2] }),
  character({ fullName: "Happy - Joyful Adventurer", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Seven Dwarfs"], stats: [3, 3, 1] }),
  character({ fullName: "Hamish, Hubert & Harris - Troublemaking Triplets", ink: "Emerald", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Prince"], stats: [3, 3, 1], keywords: [{ kind: "Evasive" }] }),
  character({ fullName: "Tod - Nimble Fox", ink: "Emerald", cost: 5, inkable: true, classifications: ["Storyborn", "Hero"], stats: [5, 4, 2], keywords: [{ kind: "Evasive" }] }),
  character({ fullName: "Frozone - Super Slick", ink: "Amethyst", cost: 2, inkable: true, classifications: ["Storyborn", "Super", "Hero"], stats: [2, 2, 1], keywords: [{ kind: "Evasive" }] }),
  character({ fullName: "Merida - Defiant Daughter", ink: "Emerald", cost: 2, inkable: true, classifications: ["Storyborn", "Hero", "Princess"], stats: [2, 3, 1], keywords: [{ kind: "Ward" }] }),
  character({ fullName: "Agustin Madrigal - Exceptionally Kind", ink: "Amber", cost: 4, inkable: true, classifications: ["Dreamborn", "Mentor", "Madrigal"], stats: [3, 6, 1], keywords: [{ kind: "Support" }] }),
  character({ fullName: "Dash Parr - Super Speedy", ink: "Ruby", cost: 5, inkable: false, classifications: ["Storyborn", "Super", "Hero"], stats: [6, 5, 1], keywords: [{ kind: "Rush" }] }),
  character({ fullName: "Elinor - Bespelled Queen", ink: "Amethyst", cost: 4, inkable: true, classifications: ["Storyborn", "Queen"], stats: [3, 4, 2], keywords: [{ kind: "Challenger", value: 2 }] }),
  character({ fullName: "Buzz Lightyear - Space Ranger", ink: "Emerald", cost: 2, inkable: true, classifications: ["Storyborn", "Hero", "Toy", "Captain"], stats: [3, 3, 1] }),
  character({ fullName: "Mr. Incredible - Bob Parr", ink: "Ruby", cost: 1, inkable: true, classifications: ["Storyborn", "Super", "Hero"], stats: [2, 2, 1] }),
  // Reprints from other sets used in the starter decks
  character({ fullName: "Winnie the Pooh - Hunny Wizard", ink: "Amethyst", cost: 5, inkable: true, classifications: ["Dreamborn", "Hero", "Sorcerer", "Hunny"], stats: [5, 5, 2] }), // set 9 printing
  character({ fullName: "Negaduck - Evil Doppelganger", ink: "Ruby", cost: 2, inkable: true, classifications: ["Storyborn", "Super", "Villain"], stats: [4, 2, 1] }), // set 11
  character({ fullName: "Rabbit - Fed Up", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Ally"], stats: [1, 4, 2], keywords: [{ kind: "Challenger", value: 3 }] }), // set 11
];

for (const c of tier1ReadyCards) registerCard(c);
