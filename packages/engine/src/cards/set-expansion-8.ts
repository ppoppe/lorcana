import { registerCard } from "../registry";
import type { AbilityDef, CardDefinition, CardFilter, Condition, EffectStep, EventFilter, InkColor, Keyword, Mod, TargetFilter } from "../types";
import { action, addMod, character, item, onPlay, onQuest, song } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const statics = (name: string, ...s: NonNullable<AbilityDef["statics"]>): AbilityDef => ({ name, trigger: { kind: "Static" }, steps: [], statics: s });
const activated = (name: string, inkCost: number, exert: boolean, ...steps: EffectStep[]): AbilityDef => ability(name, { kind: "Activated", exert, inkCost }, ...steps);
const shift = (cost: number): Keyword => ({ kind: "Shift", cost });
const ch = (fullName: string, ink: InkColor, ink2: InkColor | undefined, cost: number, inkable: boolean, classifications: string[], stats: [number, number, number],
  abilities: AbilityDef[], keywords: Keyword[] = []): CardDefinition =>
  character({ fullName, ink, ...(ink2 ? { ink2 } : {}), cost, inkable, classifications, stats, abilities, ...(keywords.length ? { keywords } : {}) });
const own: TargetFilter = { side: "own" };
const ownChar: CardFilter = { side: "own", types: ["Character"] };
const anyCard: CardFilter = {};
const sings = (name: string, ...steps: EffectStep[]): AbilityDef => ability(name, onEvent({ event: "sang", subject: { side: "own" } }), ...steps);
const discountMod = (ink: number, per?: "ownCharacters" | "itemsInDiscard", shiftOnly = false): Mod => ({ kind: "discount", ink, ...(per ? { per } : {}), ...(shiftOnly ? { shift: true } : {}) });
const oppHand: TargetFilter = { side: "opposing", zone: "hand", chooser: "owner" };
const ready: Condition = { kind: "exists", filter: { side: "own", types: ["Character"], classifications: ["Prince"], exerted: false } };

/** Batch 8: the last cards that needed new engine pieces (reveal hand, deck peeks at either deck, alternate play costs, opponent choices, inkwell tricks). */
export const expansion8Cards: CardDefinition[] = [
  // --- Reveal / opponent decides ---
  ch("Dolores Madrigal - Within Earshot", "Amethyst", undefined, 1, true, ["Storyborn", "Ally", "Madrigal"], [1, 2, 1],
    [sings("I HEAR YOU", { effectId: "revealHand" })]),
  action({ fullName: "Nothing to Hide", ink: "Sapphire", cost: 1, inkable: true, abilities: [ability("Nothing to Hide", onPlay(), { effectId: "revealHand" }, { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "The Return of Hercules", ink: "Emerald", cost: 5, inkable: true, abilities: [ability("The Return of Hercules", onPlay(),
    { effectId: "playFree", params: {}, optional: true, target: { side: "own", zone: "hand", types: ["Character"] } },
    { effectId: "playFree", params: {}, optional: true, target: { ...oppHand, types: ["Character"] } })] }),
  // Opponent discards one action, or else two cards (steps 2-3 run only when the action discard did not happen).
  ch("Lucifer - Cunning Cat", "Emerald", undefined, 5, false, ["Storyborn", "Ally"], [2, 2, 2],
    [ability("MOUSE CATCHER", onPlay(),
      { effectId: "discard", optional: true, target: { ...oppHand, types: ["Action", "Song"] } },
      { effectId: "discard", unlessPrevious: true, target: oppHand },
      { effectId: "discard", ifPrevious: true, target: oppHand })]),
  ch("Donald Duck - Perfect Gentleman", "Emerald", undefined, 4, true, ["Floodborn", "Ally"], [2, 5, 2],
    [ability("ALLOW ME", { kind: "StartOfTurn" }, { effectId: "draw", params: { n: 1 }, optional: true }, { effectId: "drawOpponent", params: { n: 1 }, optional: true, askOpponent: true })],
    [shift(3)]),
  ch("Merlin - Clever Clairvoyant", "Amethyst", "Sapphire", 1, true, ["Storyborn", "Mentor", "Sorcerer"], [0, 1, 1],
    [ability("PRESTIDIGITONIUM", onQuest(), { effectId: "nameReveal" })]),
  // --- Cards in the inkwell ---
  action({ fullName: "Falling Down the Rabbit Hole", ink: "Sapphire", cost: 4, inkable: false, abilities: [ability("Falling Down the Rabbit Hole", onPlay(),
    { effectId: "toInkwell", params: { exerted: true }, target: ownChar },
    { effectId: "toInkwell", params: { exerted: true }, target: { side: "opposing", types: ["Character"], chooser: "owner" } })] }),
  action({ fullName: "Ink Geyser", ink: "Emerald", ink2: "Sapphire", cost: 3, inkable: false, abilities: [ability("Ink Geyser", onPlay(), { effectId: "inkGeyser" })] }),
  ch("Kida - Creative Thinker", "Sapphire", undefined, 4, true, ["Storyborn", "Hero", "Princess"], [3, 3, 1],
    [activated("KEY TO THE PUZZLE", 0, true, { effectId: "lookTopPick", params: { n: 2, take: [anyCard], to: "inkwell", rest: "top" } })], [{ kind: "Ward" }]),
  // --- Looking at decks ---
  action({ fullName: "Water Has Memory", ink: "Sapphire", cost: 1, inkable: false, abilities: [ability("Water Has Memory", onPlay(),
    { effectId: "lookTopPick", params: { n: 4, take: [anyCard], deck: "opponent", to: "top", rest: "bottom" } })] }),
  song({ fullName: "The Family Madrigal", ink: "Amber", ink2: "Amethyst", cost: 5, inkable: true, abilities: [ability("The Family Madrigal", onPlay(),
    { effectId: "lookTopPick", params: { n: 5, take: [{ types: ["Character"], classifications: ["Madrigal"] }, { types: ["Song"] }], groups: [{ types: ["Character"], classifications: ["Madrigal"] }, { types: ["Song"] }], rest: "top" } })] }),
  ch("Lucky - Runt of the Litter", "Sapphire", undefined, 3, false, ["Storyborn", "Puppy"], [1, 3, 2],
    [ability("FOLLOW MY VOICE", onQuest(), { effectId: "lookTopPick", params: { n: 2, take: [{ types: ["Character"], classifications: ["Puppy"] }], groups: [{ types: ["Character"], classifications: ["Puppy"] }, { types: ["Character"], classifications: ["Puppy"] }], rest: "bottom" } })]),
  { ...item({ fullName: "The Glass Slipper", ink: "Amber", cost: 2, inkable: false, abilities: [activated("SEARCH THE KINGDOM", 0, false,
    { effectId: "exert", condition: ready, target: { side: "own", types: ["Character"], classifications: ["Prince"], exerted: false } },
    { effectId: "banish", ifPrevious: true, target: "self" },
    { effectId: "lookTopPick", ifPrevious: true, params: { n: 99, take: [{ types: ["Character"], classifications: ["Princess"] }], rest: "shuffle" } })] }), maxCopies: 2 },
  ch("Cinderella - The Right One", "Amber", undefined, 4, true, ["Storyborn", "Hero", "Princess"], [2, 4, 2],
    [ability("IF THE SLIPPER FITS", onPlay(),
      { effectId: "discardToBottom", optional: true, target: { side: "own", zone: "discard", types: ["Item"], names: ["The Glass Slipper"] } },
      { effectId: "gainLore", params: { n: 3 }, ifPrevious: true })]),
  // --- Discard-pile recycling ---
  ch("The Queen - Jealous Beauty", "Amethyst", undefined, 4, true, ["Storyborn", "Villain", "Queen", "Sorcerer"], [4, 3, 1],
    [activated("NO ORDINARY APPLE", 0, true,
      { effectId: "discardToBottom", target: { side: "opposing", zone: "discard" } },
      { effectId: "discardToBottom", target: { side: "opposing", zone: "discard" } },
      { effectId: "discardToBottom", target: { side: "opposing", zone: "discard" } },
      { effectId: "gainLore", params: { n: 3 } },
      { effectId: "gainLore", params: { n: 1 }, scale: { kind: "movedPrincess" } })]),
  ch("Belle - Mechanic Extraordinaire", "Ruby", "Sapphire", 9, true, ["Floodborn", "Hero", "Princess", "Inventor"], [7, 7, 3],
    [statics("SALVAGE", { to: { self: true }, zone: "hand", mod: discountMod(1, "itemsInDiscard", true) }),
     ability("REPURPOSE", onQuest(),
       { effectId: "discardToBottom", optional: true, target: { side: "own", zone: "discard", types: ["Item"] } },
       { effectId: "discardToBottom", optional: true, ifPrevious: true, target: { side: "own", zone: "discard", types: ["Item"] } },
       { effectId: "discardToBottom", optional: true, ifPrevious: true, target: { side: "own", zone: "discard", types: ["Item"] } },
       { effectId: "gainLore", params: { n: 1 }, scale: { kind: "moved" } })], [shift(7)]),
  // --- Alternate play costs ---
  { ...ch("Belle - Apprentice Inventor", "Sapphire", undefined, 3, true, ["Storyborn", "Hero", "Princess", "Inventor"], [3, 3, 1], []), altPlay: { cost: "banishItem" } },
  // --- Board effects ---
  ch("Tramp - Street-Smart Dog", "Amber", "Emerald", 7, true, ["Storyborn", "Hero"], [2, 6, 2],
    [statics("NOW IT'S A PARTY", { to: { self: true }, zone: "hand", mod: discountMod(1, "ownCharacters") }),
     ability("HOW'S PICKINGS?", onPlay(),
       { effectId: "draw", params: { n: 1 }, optional: true, scale: { kind: "cards", filter: { ...ownChar, other: true } } },
       { effectId: "discard", ifPrevious: true, repeat: { kind: "cards", filter: { ...ownChar, other: true } }, target: { ...own, zone: "hand" } })]),
  ch("Madame Medusa - Diamond Lover", "Amethyst", "Ruby", 4, true, ["Storyborn", "Villain"], [3, 4, 1],
    [ability("SEARCH THE SWAMP", onQuest(),
      { effectId: "damage", params: { n: 2 }, optional: true, target: { ...ownChar, other: true } },
      { effectId: "millDeck", params: { n: 3, who: "opponent" }, ifPrevious: true })]),
  ch("Te Kā - Elemental Terror", "Amethyst", "Ruby", 10, true, ["Floodborn", "Villain", "Deity"], [12, 12, 3],
    [ability("ANCIENT RAGE", onEvent({ event: "exerted", subject: { side: "opposing", types: ["Character"] }, turn: "own" }), { effectId: "banish", target: "trigger" })], [shift(7)]),
  action({ fullName: "Restoring the Crown", ink: "Amethyst", ink2: "Steel", cost: 6, inkable: false, abilities: [ability("Restoring the Crown", onPlay(),
    { effectId: "exert", target: { side: "opposing", types: ["Character"], all: true } },
    addMod({ kind: "grant", ability: ability("RESTORED", onEvent({ event: "banished", subject: { other: true, types: ["Character"] }, inChallenge: true, banisher: { self: true } }), { effectId: "gainLore", params: { n: 2 } }) },
      "endOfTurn", { side: "own", types: ["Character"], all: true }))] }),
  ch("Gantu - Experienced Enforcer", "Steel", undefined, 4, false, ["Storyborn", "Alien", "Captain"], [2, 4, 1],
    [ability("CLOSE ALL CHANNELS", onPlay(), addMod({ kind: "flag", flag: "noSinging" }, "nextTurn", "self")),
     statics("DON'T GET ANY IDEAS", { to: { side: "any", types: ["Action", "Song", "Item"] }, zone: "hand", mod: discountMod(-2) })]),
];

for (const c of expansion8Cards) registerCard(c);
