import { registerCard } from "../registry";
import type { AbilityDef, CardFilter, Condition, EffectStep, EventFilter, InkColor, Keyword, Mod, TargetFilter } from "../types";
import { action, addMod, character, item, onBanished, onChallenge, onPlay, onQuest, song } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const statics = (name: string, ...s: NonNullable<AbilityDef["statics"]>): AbilityDef => ({ name, trigger: { kind: "Static" }, steps: [], statics: s });
const activated = (name: string, inkCost: number, exert: boolean, ...steps: EffectStep[]): AbilityDef => ability(name, { kind: "Activated", exert, inkCost }, ...steps);
const SELF: CardFilter = { self: true };
const shift = (cost: number): Keyword => ({ kind: "Shift", cost });
const str = (amount: number): Mod => ({ kind: "stat", stat: "strength", amount });
const wil = (amount: number): Mod => ({ kind: "stat", stat: "willpower", amount });
const lore = (amount: number): Mod => ({ kind: "stat", stat: "lore", amount });
const kw = (keyword: Keyword): Mod => ({ kind: "keyword", keyword });
const flag = (f: "cantQuest" | "cantChallenge" | "cantBeChallenged" | "canChallengeReady" | "cantReady" | "cantBeDamaged" | "noDiscard" | "noDamageVsDamaged" | "cantBeChallengedByDamaged" | "raisesLoreToWin"): Mod => ({ kind: "flag", flag: f });
const all = (f: TargetFilter): TargetFilter => ({ ...f, all: true });
const myTurn: Condition = { kind: "turn", whose: "own" };
const damagedSelf: Condition = { kind: "sourceDamaged", damaged: true };
const undamagedSelf: Condition = { kind: "sourceDamaged", damaged: false };
const ownItem: CardFilter = { side: "own", types: ["Item"] };
const ownAction: CardFilter = { side: "own", types: ["Action"] }; // actions that aren't songs
const draw1: EffectStep = { effectId: "draw", params: { n: 1 }, optional: true };
const loot: EffectStep[] = [draw1, { effectId: "discard", ifPrevious: true, target: { side: "own", zone: "hand" } }];
const bounceOwn: EffectStep = { effectId: "bounce", params: {}, optional: true, target: { side: "own", other: true } };
const heal = (n: number, optional = true, target: TargetFilter = { side: "any" }): EffectStep => ({ effectId: "heal", params: { n }, optional, target });
const exists = (filter: CardFilter, min?: number): Condition => ({ kind: "exists", filter, ...(min ? { min } : {}) });
const banishesInChallenge = (name: string, ...steps: EffectStep[]): AbilityDef =>
  ability(name, onEvent({ event: "banished", subject: { other: true, types: ["Character"] }, inChallenge: true, banisher: SELF, turn: "own" }), ...steps);
/** "During your turn, whenever a card is put into your inkwell, ..." */
const onInk = (name: string, ...steps: EffectStep[]): AbilityDef => ability(name, onEvent({ event: "inked", subject: { side: "own" }, turn: "own" }), ...steps);
const sings = (name: string, ...steps: EffectStep[]): AbilityDef => ability(name, onEvent({ event: "sang", subject: { side: "own" } }), ...steps);
const ch = (fullName: string, ink: InkColor, ink2: InkColor | undefined, cost: number, inkable: boolean, classifications: string[], stats: [number, number, number],
  abilities: AbilityDef[], keywords: Keyword[] = []) =>
  character({ fullName, ink, ...(ink2 ? { ink2 } : {}), cost, inkable, classifications, stats, abilities, ...(keywords.length ? { keywords } : {}) });

const ownFloodborn: CardFilter = { side: "own", types: ["Character"], classifications: ["Floodborn"] };
const once = (a: AbilityDef): AbilityDef => ({ ...a, oncePerTurn: true });
const ownChars: CardFilter = { side: "own", types: ["Character"] };
/** "You may remove up to N damage from a character to deal that much damage to an opposing character." */
const moveDamage = (n: number): EffectStep[] => [
  { effectId: "heal", params: { n }, optional: true, target: { side: "any", damaged: true } },
  { effectId: "damage", params: { n: 1 }, ifPrevious: true, scale: { kind: "healed" }, target: { side: "opposing" } },
];

/** Batch 6: damage moving, "another", challenged-this-turn, Shift discounts, random discards, look-and-keep, and more flags (noDiscard, 25 lore to win, ...). */
export const expansion6Cards = [
  // ---- Rise of the Floodborn ----
  action({ fullName: "Last Stand", ink: "Amber", cost: 2, inkable: false, abilities: [ability("Last Stand", onPlay(), { effectId: "banish", target: { side: "any", challengedThisTurn: true } })] }),
  ch("Panic - Underworld Imp", "Emerald", undefined, 3, false, ["Storyborn", "Ally"], [2, 3, 2],
    [ability("I CAN HANDLE IT", onPlay(), addMod(str(2), "endOfTurn", { side: "any" }), { ...addMod(str(2), "endOfTurn", "previous"), condition: { kind: "previousNamed", names: ["Pain"] } })]),
  ch("The Queen - Disguised Peddler", "Emerald", undefined, 3, false, ["Storyborn", "Villain", "Queen"], [2, 3, 0],
    [activated("A PERFECT DISGUISE", 0, true, { effectId: "discard", target: { side: "own", zone: "hand", types: ["Character"] } }, { effectId: "gainLore", params: { n: 1 }, ifPrevious: true, scale: { kind: "previousLore" } })]),
  song({ fullName: "Bibbidi Bobbidi Boo", ink: "Emerald", cost: 3, inkable: false, abilities: [ability("Bibbidi Bobbidi Boo", onPlay(),
    { effectId: "bounce", params: {}, target: { side: "own" } },
    { effectId: "playFree", params: {}, ifPrevious: true, target: { side: "own", zone: "hand", types: ["Character"], maxCostOfPrevious: true } })] }),
  song({ fullName: "Teeth and Ambitions", ink: "Ruby", cost: 2, inkable: true, abilities: [ability("Teeth and Ambitions", onPlay(),
    { effectId: "damage", params: { n: 2 }, target: { side: "own" } }, { effectId: "damage", params: { n: 2 }, ifPrevious: true, target: { side: "any", notPrevious: true } })] }),
  ch("Ratigan - Very Large Mouse", "Ruby", undefined, 5, false, ["Storyborn", "Villain"], [3, 3, 2],
    [ability("THIS IS MY KINGDOM", onPlay(), { effectId: "exert", target: { side: "opposing", maxStrength: 3 } }, { effectId: "ready", target: { side: "own" } }, { ...addMod(flag("cantQuest"), "endOfTurn", "previous"), ifPrevious: true })]),
  ch("Raya - Leader of Heart", "Ruby", undefined, 6, true, ["Floodborn", "Hero", "Princess"], [5, 3, 2],
    [statics("CHAMPION OF KUMANDRA", { to: SELF, mod: flag("noDamageVsDamaged") })], [shift(4)]),
  ch("Merlin - Shapeshifter", "Amethyst", undefined, 4, true, ["Storyborn", "Mentor", "Sorcerer"], [1, 5, 1],
    [ability("BATTLE OF WITS", onEvent({ event: "left", subject: { side: "own", other: true, types: ["Character"] }, leftTo: "hand" }), addMod(lore(1), "endOfTurn", "self"))]),
  ch("Yzma - Scary Beyond All Reason", "Amethyst", undefined, 6, true, ["Floodborn", "Villain", "Sorcerer"], [4, 4, 2],
    [ability("CRUEL IRONY", onPlay(), { effectId: "shuffleIntoDeck", target: { side: "any", other: true } }, { effectId: "drawTargetOwner", params: { n: 2 }, ifPrevious: true, target: "previous" })], [shift(4)]),
  ch("Judy Hopps - Optimistic Officer", "Sapphire", undefined, 3, true, ["Storyborn", "Hero"], [2, 3, 2],
    [ability("DON'T CALL ME CUTE", onPlay(), { effectId: "banish", optional: true, target: { side: "any", types: ["Item"] } }, { effectId: "drawTargetOwner", params: { n: 1 }, ifPrevious: true, target: "previous" })]),
  ch("Merlin - Squirrel", "Amethyst", undefined, 2, true, ["Storyborn", "Mentor", "Sorcerer"], [2, 1, 1],
    [ability("LOOK BEFORE YOU LEAP", onPlay(), { effectId: "lookTopKeep" }), ability("LOOK BEFORE YOU LEAP", onEvent({ event: "left", subject: SELF }), { effectId: "lookTopKeep" })]),
  // ---- Archazia's Island ----
  ch("Perdita - Playful Mother", "Amber", "Sapphire", 4, true, ["Storyborn", "Hero"], [1, 4, 2],
    [ability("WHO'S NEXT?", onQuest(), { effectId: "discountNext", params: { ink: 2, types: ["Character"], classification: "Puppy" } }),
     statics("DON'T BE AFRAID", { to: { side: "own", classifications: ["Puppy"] }, mod: kw({ kind: "Ward" }) })]),
  ch("Pongo - Dear Old Dad", "Amber", "Sapphire", 6, false, ["Storyborn", "Hero"], [5, 5, 2],
    [ability("FOUND YOU, YOU LITTLE RASCAL", { kind: "StartOfTurn" }, { effectId: "playFree", params: {}, optional: true, target: { side: "own", zone: "inkwell", types: ["Character"], classifications: ["Puppy"] } })]),
  ch("Minnie Mouse - Storyteller", "Amber", undefined, 2, false, ["Storyborn", "Hero"], [1, 2, 0],
    [ability("GATHER AROUND", onPlay(ownChars), addMod(lore(1), "endOfTurn", "self")),
     ability("JUST ONE MORE", onQuest(), { ...addMod(str(-1), "nextTurn", { side: "opposing" }), scale: { kind: "sourceLore" } })]),
  ch("Jafar - Newly Crowned", "Amethyst", "Steel", 4, true, ["Dreamborn", "Villain", "Sorcerer"], [2, 4, 2],
    [ability("THIS IS NOT DONE YET", onBanished({ side: "own", other: true, types: ["Character"], classifications: ["Illusion"] }, { turn: "opposing" }), { effectId: "returnFromDiscard", optional: true, target: "trigger" })]),
  ch("Kronk - Laid Back", "Amethyst", "Emerald", 5, false, ["Storyborn", "Ally"], [4, 4, 2],
    [statics("I'M LOVIN' THIS", { to: SELF, mod: flag("noDiscard") })], [{ kind: "Ward" }]),
  ch("Mother Gothel - Vain Sorceress", "Amethyst", "Ruby", 3, true, ["Storyborn", "Villain", "Sorcerer"], [1, 4, 1],
    [ability("NOW YOU'VE UPSET ME", onChallenge(ownChars), ...moveDamage(1))]),
  ch("Yzma - Above It All", "Amethyst", "Emerald", 7, true, ["Floodborn", "Villain", "Queen"], [3, 8, 2],
    [ability("BACK TO WORK", onBanished({ other: true, types: ["Character"] }, { inChallenge: true }),
      { effectId: "returnFromDiscard", target: "trigger" }, { effectId: "discardRandom", params: { who: "targetOwner" }, ifPrevious: true, target: "previous" })], [shift(5), { kind: "Evasive" }]),
  ch("Kuzco - Panicked Llama", "Amethyst", "Emerald", 4, false, ["Storyborn", "King"], [2, 2, 2],
    [ability("WE CAN FIGURE THIS OUT", { kind: "StartOfTurn" },
      { effectId: "drawAll", params: { n: 1 }, optional: true },
      { effectId: "discard", unlessPrevious: true, target: { side: "own", zone: "hand" } },
      { effectId: "discard", ifPrevious: true, target: { side: "opposing", zone: "hand", chooser: "owner" } })], [{ kind: "Evasive" }]),
  ch("Donald Duck - Flustered Sorcerer", "Amethyst", undefined, 7, false, ["Dreamborn", "Ally", "Sorcerer"], [5, 6, 3],
    [statics("OBFUSCATE!", { to: SELF, mod: flag("raisesLoreToWin") })]),
  ch("Panic - High-Strung Imp", "Amethyst", undefined, 4, true, ["Storyborn", "Ally"], [2, 3, 2], [ability("STARTLED SHRIEK", onPlay(), ...moveDamage(2))]),
  item({ fullName: "Amethyst Coil", ink: "Amethyst", cost: 3, inkable: false, abilities: [onInk("MAGICAL TOUCH", ...moveDamage(1))] }),
  ch("Yokai - Intellectual Schemer", "Emerald", "Sapphire", 2, true, ["Storyborn", "Villain", "Inventor"], [1, 2, 1],
    [statics("INNOVATE", { to: { side: "own" }, zone: "hand", mod: { kind: "discount", ink: 1, shift: true } })]),
  ch("King of Hearts - Picky Ruler", "Emerald", undefined, 4, false, ["Storyborn", "Ally", "King"], [3, 3, 2],
    [statics("OBJECTIONABLE STATE", { to: { side: "own" }, mod: flag("cantBeChallengedByDamaged") })]),
  ch("Lady Tremaine - Bitterly Jealous", "Emerald", undefined, 6, false, ["Storyborn", "Villain"], [3, 3, 2],
    [activated("THAT'S QUITE ENOUGH", 0, true, { effectId: "bounce", params: {}, target: { side: "any", damaged: true } }, { effectId: "discardRandom", params: { who: "opponent" }, ifPrevious: true })]),
  ch("Beast - Frustrated Designer", "Ruby", "Sapphire", 6, false, ["Dreamborn", "Hero", "Prince", "Inventor"], [5, 5, 2],
    [activated("I'VE HAD IT!", 2, true,
      { effectId: "banish", target: ownItem, condition: exists(ownItem, 2) }, { effectId: "banish", ifPrevious: true, target: ownItem }, { effectId: "damage", params: { n: 5 }, ifPrevious: true, target: { side: "any" } })]),
  ch("Dawson - Puzzling Sleuth", "Sapphire", undefined, 1, false, ["Storyborn", "Ally", "Detective"], [1, 2, 1], [once(onInk("BE SENSIBLE", { effectId: "lookTopKeep" }))]),
  { ...ch("Scrooge McDuck - Resourceful Miser", "Sapphire", undefined, 4, true, ["Storyborn", "Hero"], [4, 4, 1],
    [ability("FORTUNE HUNTER", onPlay(), { effectId: "lookTopPick", params: { n: 4, take: [{ types: ["Item"] }] } })]), altPlay: { cost: "exertItems" as const, count: 4 } },
  ch("Maurice - Unconventional Inventor", "Ruby", undefined, 4, true, ["Storyborn", "Mentor", "Inventor"], [5, 2, 1],
    [ability("HOW ON EARTH DID THAT HAPPEN?", onPlay(), { effectId: "banish", optional: true, target: ownItem }, { effectId: "draw", params: { n: 1 }, ifPrevious: true },
      { effectId: "banish", optional: true, ifPrevious: true, condition: { kind: "previousNamed", names: ["Maurice's Machine"] }, target: { side: "any", maxStrength: 2 } })]),
];

for (const c of expansion6Cards) registerCard(c);
