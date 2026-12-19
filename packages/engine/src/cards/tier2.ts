import { registerCard } from "../registry";
import type { AbilityDef, CardFilter, CardType, EffectStep, EventFilter } from "../types";
import { action, addMod, character, item, location, onBanished, onChallenge, onPlay, onQuest, song } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const NON_CHARACTER: CardType[] = ["Action", "Song", "Item", "Location"];
const own: CardFilter = { side: "own" };
const ownHero: CardFilter = { side: "own", classifications: ["Hero"] };
const ownSuper: CardFilter = { side: "own", classifications: ["Super"] };

/** Tier 2: the remaining cards of both Wilds Unknown starter decks. Text from lorcana-oracle and lorcanaplayer.com. */
export const tier2Cards = [
  // ---- Amber / Emerald ----
  character({ fullName: "Hamm - Piggy Bank", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Toy"], stats: [2, 3, 1],
    abilities: [ability("LOOSE CHANGE", { kind: "Activated", exert: true, inkCost: 0 }, { effectId: "discountNext", params: { ink: 1, types: ["Character"] } })] }),
  character({ fullName: "Rex - Protective Dinosaur", ink: "Amber", cost: 2, inkable: true, classifications: ["Storyborn", "Ally", "Dinosaur", "Toy"], stats: [3, 1, 1],
    keywords: [{ kind: "Bodyguard" }],
    abilities: [ability("RUN AWAY!", onBanished(undefined, { turn: "opposing" }), { effectId: "gainLore", params: { n: 1 } })] }),
  character({ fullName: "Buzz Lightyear - On the Way", ink: "Emerald", cost: 3, inkable: true, classifications: ["Storyborn", "Captain", "Hero", "Toy"], stats: [4, 2, 1],
    abilities: [
      ability("SECRET MISSION", onEvent({ event: "played", subject: { ...own, types: NON_CHARACTER }, maxPaid: 2 }),
        { effectId: "draw", params: { n: 1 } }, { effectId: "discard", target: { side: "own", zone: "hand" } }),
      ability("WORLD'S GREATEST TOY", onEvent({ event: "played", subject: { ...own, types: ["Character"] }, maxPaid: 2 }),
        { effectId: "damage", params: { n: 1 }, target: { side: "opposing", damaged: true } }),
    ] }),
  character({ fullName: "Jessie - Lively Cowgirl", ink: "Amber", cost: 3, inkable: true, classifications: ["Storyborn", "Hero", "Toy"], stats: [3, 3, 1],
    abilities: [
      ability("PART OF A FAMILY", onQuest(), { effectId: "draw", params: { n: 1 }, optional: true,
        condition: { kind: "exists", min: 2, filter: { side: "own", other: true, classifications: ["Toy"] } } }),
      ability("YODEL-AY-HEE-HOO!", onEvent({ event: "played", subject: own, maxPaid: 2 }),
        addMod({ kind: "stat", stat: "strength", amount: -1 }, "nextTurn", { side: "opposing" })),
    ] }),
  character({ fullName: "Lenny - Toy Binoculars", ink: "Emerald", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Toy"], stats: [0, 2, 1],
    abilities: [
      ability("TAKE A GOOD LOOK", onPlay(), { effectId: "discard", target: { side: "opposing", zone: "hand", types: ["Action", "Song"] } }),
      // "Once during your turn" is approximated by "while exerted": readying only matters when it is tired.
      ability("COMIN' UP FAST", onEvent({ event: "played", subject: { ...own, types: ["Action", "Song"] }, turn: "own" }),
        { effectId: "ready", optional: true, target: "self", condition: { kind: "sourceExerted" } }),
    ] }),
  { ...character({ fullName: "Merida - Gifted Archer", ink: "Emerald", cost: 5, inkable: true, classifications: ["Floodborn", "Hero", "Princess"], stats: [3, 6, 2],
    keywords: [{ kind: "Shift", cost: 3 }],
    abilities: [ability("FIERCE PROTECTION", onChallenge({ side: "opposing" }, { defender: { self: true } }),
      { effectId: "damage", params: { n: 1 }, optional: true, target: "trigger", condition: { kind: "sourceExerted" } })] }) },
  item({ fullName: "Safety Rope", ink: "Amber", cost: 2, inkable: false, abilities: [
    ability("GRAB HOLD!", onPlay(), { effectId: "discardToDeck", optional: true, target: { side: "own", zone: "discard", types: ["Character"] } }),
    ability("PACK IT UP", { kind: "EndOfTurn" }, { effectId: "banish", optional: true, target: "self" }, { effectId: "draw", params: { n: 1 }, ifPrevious: true }),
  ] }),
  song({ fullName: "This Growing Pressure", ink: "Amber", cost: 3, inkable: true, abilities: [
    ability("This Growing Pressure", onPlay(),
      addMod({ kind: "flag", flag: "cantChallenge" }, "theirNextTurn", { side: "opposing" }),
      addMod({ kind: "flag", flag: "mustQuest" }, "theirNextTurn", "previous"),
      { effectId: "draw", params: { n: 1 } }),
  ] }),
  // "Up to 2 chosen characters": two optional picks.
  song({ fullName: "Strange Things", ink: "Emerald", cost: 4, inkable: true, abilities: [
    ability("Strange Things", onPlay(),
      { ...addMod({ kind: "flag", flag: "cantQuest" }, "nextTurn", { side: "any" }), optional: true },
      { ...addMod({ kind: "flag", flag: "cantQuest" }, "nextTurn", { side: "any" }), optional: true },
      { effectId: "draw", params: { n: 1 } }),
  ] }),
  location({ fullName: "Andy's Room - Home Base", ink: "Amber", cost: 3, inkable: true, moveCost: 2, willpower: 8, lore: 1, abilities: [{
    name: "ANDY'S FAVORITE", trigger: { kind: "Static" }, steps: [], statics: ["willpower", "lore"].map((stat) => ({
      to: { atSource: true }, mod: { kind: "stat" as const, stat: stat as "willpower" | "lore", amount: stat === "willpower" ? 2 : 1 },
      when: { kind: "exists" as const, exactly: 1, filter: { atSource: true } },
    })),
  }] }),

  // ---- Amethyst / Ruby ----
  character({ fullName: "Edna Mode - Fashion Designer", ink: "Amethyst", cost: 3, inkable: true, classifications: ["Storyborn", "Ally", "Inventor"], stats: [2, 2, 2],
    abilities: [
      ability("NO CAPES!", onPlay(), { effectId: "bounce", params: { draw: { n: 1, who: "owner" } }, optional: true, target: { side: "any", types: ["Item"], maxCost: 2 } }),
      ability("MAKING SUPERS FABULOUS", onQuest(), addMod({ kind: "stat", stat: "lore", amount: 1 }, "endOfTurn", { ...ownSuper, all: true })),
    ] }),
  character({ fullName: "Jack-Jack Parr - Incredible Potential", ink: "Ruby", cost: 4, inkable: true, classifications: ["Storyborn", "Hero", "Super"], stats: [4, 4, 1],
    abilities: [ability("WEIRD THINGS ARE HAPPENING", { kind: "StartOfTurn" },
      { effectId: "mill", optional: true },
      { ...addMod({ kind: "stat", stat: "strength", amount: 2 }, "endOfTurn", "self"), condition: { kind: "milled", types: ["Character"] } },
      { ...addMod({ kind: "stat", stat: "lore", amount: 2 }, "endOfTurn", "self"), condition: { kind: "milled", types: ["Action", "Song", "Item"] } },
      { effectId: "banish", target: { side: "any" }, condition: { kind: "milled", types: ["Location"] } })] }),
  character({ fullName: "Mrs. Incredible - Super Stretchy", ink: "Amethyst", cost: 5, inkable: true, classifications: ["Storyborn", "Hero", "Super"], stats: [5, 6, 1],
    abilities: [ability("FLEXIBLE THINKING", { kind: "StartOfTurn" }, // choose one: Evasive, or +1 lore
      { ...addMod({ kind: "keyword", keyword: { kind: "Evasive" } }, "nextTurn", "self"), optional: true, choice: ["This character gets Evasive next turn", "This character gets +1 lore next turn"] },
      { ...addMod({ kind: "stat", stat: "lore", amount: 1 }, "endOfTurn", "self"), unlessPrevious: true })] }),
  character({ fullName: "Negaduck - Public Enemy Number One", ink: "Ruby", cost: 5, inkable: true, classifications: ["Floodborn", "Super", "Villain"], stats: [6, 5, 1],
    keywords: [{ kind: "Shift", cost: 3 }],
    abilities: [ability("STICKY FINGERS", onChallenge(), { effectId: "loseLore", params: { n: 1 } }, { effectId: "gainLore", params: { n: 1 } })] }),
  character({ fullName: "Frozone - Super Cool", ink: "Amethyst", cost: 6, inkable: false, classifications: ["Storyborn", "Super", "Hero"], stats: [6, 4, 2],
    keywords: [{ kind: "Rush" }],
    abilities: [ability("JUST CHILL", onPlay(), { effectId: "exert", optional: true, target: { side: "opposing" },
      condition: { kind: "exists", filter: { side: "own", other: true, classifications: ["Super"] } } })] }),
  item({ fullName: "Mushu's Rocket", ink: "Ruby", cost: 1, inkable: true, abilities: [
    ability("I NEED FIREPOWER", onPlay(), addMod({ kind: "keyword", keyword: { kind: "Rush" } }, "endOfTurn", { side: "any" })),
    ability("HITCH A RIDE", { kind: "Activated", exert: false, inkCost: 2 }, { effectId: "banish", target: "self" },
      addMod({ kind: "keyword", keyword: { kind: "Rush" } }, "endOfTurn", { side: "any" })),
  ] }),
  item({ fullName: "Super Suit", ink: "Amethyst", cost: 2, inkable: false, abilities: [
    ability("SIMPLE, ELEGANT", onPlay(), { effectId: "gainLore", params: { n: 1 }, condition: { kind: "exists", filter: ownHero } }),
    ability("SUIT UP", { kind: "Activated", exert: true, inkCost: 2 }, { effectId: "draw", params: { n: 1 },
      condition: { kind: "eventThisTurn", event: { event: "played", subject: { ...ownHero, types: ["Character"] } } } }),
  ] }),
  action({ fullName: "Inner Strength", ink: "Ruby", cost: 1, inkable: true, abilities: [
    ability("Inner Strength", onPlay(), addMod({ kind: "stat", stat: "strength", amount: 1 }, "endOfTurn", { side: "any" }), { effectId: "draw", params: { n: 1 } }),
  ] }),
  action({ fullName: "Hero Work", ink: "Ruby", cost: 2, inkable: true, abilities: [
    ability("Hero Work", onPlay(),
      addMod({ kind: "stat", stat: "strength", amount: 1 }, "endOfTurn", { ...own, all: true }),
      addMod({ kind: "grant", ability: ability("Hero Work", onChallenge(), { effectId: "loseLore", params: { n: 1 } }, { effectId: "gainLore", params: { n: 1 } }) },
        "endOfTurn", { ...ownHero, all: true })),
  ] }),
  action({ fullName: "Super Relocation Program", ink: "Amethyst", cost: 4, inkable: true, abilities: [
    ability("Super Relocation Program", onPlay(),
      { effectId: "bounce", params: { draw: { n: 2, who: "controller", ifClass: "Hero" } }, target: { side: "own" } }),
  ] }),
  location({ fullName: "Sleepy Hollow - The Bridge", ink: "Ruby", cost: 3, inkable: true, moveCost: 1, willpower: 6, lore: 0, abilities: [
    ability("HEAD FOR THE BRIDGE!", onQuest({ atSource: true }),
      { effectId: "banish", optional: true, target: "self" },
      { effectId: "gainLore", params: { n: 2 }, ifPrevious: true },
      { ...addMod({ kind: "keyword", keyword: { kind: "Evasive" } }, "nextTurn", "trigger"), ifPrevious: true }),
  ] }),
];

for (const c of tier2Cards) registerCard(c);
