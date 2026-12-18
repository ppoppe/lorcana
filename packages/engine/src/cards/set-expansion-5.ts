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
const flag = (f: "cantQuest" | "cantChallenge" | "cantBeChallenged" | "canChallengeReady" | "cantReady" | "cantBeDamaged"): Mod => ({ kind: "flag", flag: f });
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
const shiftedFloodborn: CardFilter = { side: "own", types: ["Character"], classifications: ["Floodborn"], hasCardUnder: true };
const sourceShifted: Condition = { kind: "sourceShifted" };
const cantReadyNext: EffectStep = addMod(flag("cantReady"), "theirNextTurn", { side: "opposing" });
/** "Choose one: banish her, or return another chosen character of yours to your hand." */
const mim = (name: string): EffectStep[] => [bounceOwn, { effectId: "banish", target: "self", unlessPrevious: true }];

/** Batch 5: cards unlocked by scaling counts, once-per-turn, can't-ready, readied/chosen events, Vanish, pay-to-draw, inkwell moves and reveal-and-play. */
export const expansion5Cards = [
  // ---- Rise of the Floodborn ----
  ch("Christopher Robin - Adventurer", "Amber", undefined, 6, true, ["Dreamborn", "Hero"], [2, 6, 2],
    [ability("WE'LL ALWAYS BE TOGETHER", onEvent({ event: "readied", subject: SELF }), { effectId: "gainLore", params: { n: 2 }, condition: exists({ side: "own", other: true }, 2) })]),
  ch("Mufasa - Betrayed Leader", "Amber", undefined, 5, true, ["Storyborn", "Mentor", "King"], [3, 3, 2],
    [ability("THE SUN WILL SET", onBanished(), { effectId: "revealPlay", params: { types: ["Character"], exerted: true }, optional: true })]),
  ch("Mulan - Reflecting", "Amber", undefined, 4, true, ["Floodborn", "Hero", "Princess"], [3, 3, 2],
    [ability("HONOR TO THE ANCESTORS", onQuest(), { effectId: "revealPlay", params: { types: ["Song"] }, optional: true })], [shift(2)]),
  song({ fullName: "Zero to Hero", ink: "Amber", cost: 2, inkable: false, abilities: [ability("Zero to Hero", onPlay(), { effectId: "discountNext", params: { ink: 1, types: ["Character"] }, scale: { kind: "cards", filter: ownChars } })] }),
  ch("Fairy Godmother - Mystic Armorer", "Amethyst", undefined, 5, true, ["Floodborn", "Mentor", "Fairy"], [3, 4, 2],
    [ability("FORGET THE COACH, HERE'S A SWORD", onQuest(),
      addMod(kw({ kind: "Challenger", value: 3 }), "endOfTurn", all({ side: "own" })),
      addMod({ kind: "grant", ability: ability("RETURN", onBanished(SELF, { inChallenge: true }), { effectId: "returnToHand" }) }, "endOfTurn", all({ side: "own" })))], [shift(2)]),
  ch("Madam Mim - Fox", "Amethyst", undefined, 3, true, ["Storyborn", "Villain", "Sorcerer"], [4, 3, 1], [ability("CHASING THE RABBIT", onPlay(), ...mim("Fox"))], [{ kind: "Rush" }]),
  ch("Madam Mim - Snake", "Amethyst", undefined, 2, true, ["Storyborn", "Villain", "Sorcerer"], [3, 3, 1], [ability("JUST YOU WAIT", onPlay(), ...mim("Snake"))]),
  ch("Madam Mim - Purple Dragon", "Amethyst", undefined, 7, true, ["Storyborn", "Villain", "Sorcerer", "Dragon"], [5, 7, 4],
    [ability("I WIN, I WIN!", onPlay(), bounceOwn, { ...bounceOwn, unlessPrevious: false, ifPrevious: true }, { effectId: "banish", target: "self", unlessPrevious: true })], [{ kind: "Evasive" }]),
  ch("Madam Mim - Rival of Merlin", "Amethyst", undefined, 5, true, ["Floodborn", "Villain", "Sorcerer"], [2, 5, 2],
    [activated("GRUESOME AND GRIM", 0, true, { effectId: "playFree", params: { rush: true, banishAtEnd: true }, target: { side: "own", zone: "hand", types: ["Character"], maxCost: 4 } })], [shift(3)]),
  song({ fullName: "Gruesome and Grim", ink: "Amethyst", cost: 3, inkable: false, abilities: [ability("Gruesome and Grim", onPlay(),
    { effectId: "playFree", params: { rush: true, banishAtEnd: true }, target: { side: "own", zone: "hand", types: ["Character"], maxCost: 4 } })] }),
  action({ fullName: "I'm Stuck!", ink: "Amethyst", cost: 1, inkable: true, abilities: [ability("I'm Stuck!", onPlay(), addMod(flag("cantReady"), "theirNextTurn", { side: "any", exerted: true }))] }),
  ch("Bucky - Squirrel Squeak Tutor", "Emerald", undefined, 3, true, ["Storyborn", "Ally"], [1, 1, 1],
    [ability("SQUEAK", onPlay(shiftedFloodborn), { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" } })]),
  action({ fullName: "Pack Tactics", ink: "Emerald", cost: 4, inkable: true, abilities: [ability("Pack Tactics", onPlay(), { effectId: "gainLore", params: { n: 1 }, scale: { kind: "cards", filter: { side: "opposing", damaged: true } } })] }),
  ch("Lady Tremaine - Overbearing Matriarch", "Ruby", undefined, 2, false, ["Storyborn", "Villain"], [2, 2, 1],
    [ability("NOT FOR YOU", onPlay(), { effectId: "loseLore", params: { n: 1 }, condition: { kind: "opponentMoreLore" } })]),
  ch("Minnie Mouse - Wide-Eyed Diver", "Ruby", undefined, 4, true, ["Floodborn", "Hero"], [2, 3, 1],
    [ability("UNDERSEA ADVENTURE", onEvent({ event: "played", subject: { side: "own", types: ["Action", "Song"] } }),
      { ...addMod(lore(2), "endOfTurn", "self"), condition: { kind: "eventThisTurn", event: { event: "played", subject: { side: "own", types: ["Action", "Song"] } }, min: 2 } })], [shift(2), { kind: "Evasive" }]),
  item({ fullName: "Dinner Bell", ink: "Ruby", cost: 4, inkable: false, abilities: [activated("YOU KNOW WHAT HAPPENS", 2, true,
    { effectId: "draw", params: { n: 1 }, target: { side: "own" }, scale: { kind: "targetDamage" } }, { effectId: "banish", target: "previous" })] }),
  item({ fullName: "Sword in the Stone", ink: "Ruby", cost: 1, inkable: false, abilities: [activated("Sword in the Stone", 2, true,
    { ...addMod(str(1), "endOfTurn", { side: "any" }), scale: { kind: "targetDamage" } })] }),
  ch("Basil - Great Mouse Detective", "Sapphire", undefined, 6, true, ["Floodborn", "Hero", "Detective"], [3, 4, 3],
    [ability("THERE'S ALWAYS A CHANCE", onPlay(), { effectId: "draw", params: { n: 2 }, optional: true, condition: sourceShifted })], [shift(5)]),
  ch("Cogsworth - Talking Clock", "Sapphire", undefined, 2, true, ["Storyborn", "Ally"], [2, 3, 1],
    [statics("WAIT A MINUTE", { to: { side: "own", hasKeyword: "Reckless" }, mod: { kind: "grant", ability: activated("WAIT A MINUTE", 0, true, { effectId: "gainLore", params: { n: 1 } }) } })]),
  ch("James - Role Model", "Sapphire", undefined, 4, false, ["Storyborn", "Mentor"], [3, 3, 2],
    [ability("NEVER, EVER LOSE SIGHT", onBanished(), { effectId: "toInkwell", params: { exerted: true }, optional: true, target: "self" })]),
  ch("Mrs. Judson - Housekeeper", "Sapphire", undefined, 4, false, ["Storyborn", "Ally"], [1, 5, 2],
    [ability("TIDY UP", onPlay(ownFloodborn), { effectId: "topToInkwell", params: { exerted: true }, optional: true })]),
  ch("Winnie the Pooh - Having a Think", "Sapphire", undefined, 3, true, ["Storyborn", "Hero"], [2, 3, 2],
    [ability("HUNNY POT", onQuest(), { effectId: "toInkwell", params: {}, optional: true, target: { side: "own", zone: "hand" } })]),
  item({ fullName: "Maurice's Workshop", ink: "Sapphire", cost: 3, inkable: false, abilities: [ability("LOOKING FOR THIS?", onPlay({ side: "own", types: ["Item"], other: true }), { effectId: "draw", params: { n: 1 }, optional: true, pay: 1 })] }),
  song({ fullName: "Strength of a Raging Fire", ink: "Steel", cost: 3, inkable: true, abilities: [ability("Strength of a Raging Fire", onPlay(),
    { effectId: "damage", params: { n: 1 }, target: { side: "any" }, scale: { kind: "cards", filter: ownChars } })] }),
  item({ fullName: "Weight Set", ink: "Steel", cost: 3, inkable: true, abilities: [ability("TRAINING", onPlay({ side: "own", types: ["Character"], minStrength: 4 }), { effectId: "draw", params: { n: 1 }, optional: true, pay: 1 })] }),
  ch("Hiro Hamada - Armor Designer", "Emerald", "Sapphire", 7, true, ["Floodborn", "Hero", "Inventor"], [4, 6, 3],
    [statics("YOU CAN BE WAY MORE", { to: shiftedFloodborn, mod: kw({ kind: "Evasive" }) }, { to: shiftedFloodborn, mod: kw({ kind: "Ward" }) })], [shift(5)]),
  // ---- Archazia's Island ----
  ch("Bolt - Superdog", "Amber", "Steel", 5, true, ["Floodborn", "Hero"], [3, 5, 2],
    [ability("MARK OF POWER", onEvent({ event: "readied", subject: SELF }), { effectId: "gainLore", params: { n: 1 }, scale: { kind: "cards", filter: { side: "own", other: true, undamaged: true } } }),
     activated("BOLT STARE", 0, true, { effectId: "banish", target: { side: "any", classifications: ["Illusion"] } })], [shift(3)]),
  ch("Mittens - Sassy Street Cat", "Amber", undefined, 5, false, ["Storyborn", "Ally"], [4, 5, 2],
    [once(onInk("NO THANKS NECESSARY", addMod(lore(1), "endOfTurn", all({ side: "own", other: true, hasKeyword: "Bodyguard" }))))], [{ kind: "Bodyguard" }]),
  ch("Kuzco - Temporary Whale", "Amethyst", undefined, 5, false, ["Storyborn", "King"], [1, 4, 2],
    [once(onInk("DON'T YOU SAY A WORD", { effectId: "bounce", params: { draw: { n: 1, who: "owner" } }, optional: true, target: { side: "any", types: ["Character", "Item", "Location"], maxCost: 2 } }))]),
  ch("Daisy Duck - Multitalented Pirate", "Emerald", undefined, 8, false, ["Dreamborn", "Hero", "Pirate", "Captain"], [6, 5, 3],
    [once(onInk("FOWL PLAY", { effectId: "bounce", params: {}, target: { side: "opposing", chooser: "owner" } }))]),
  ch("Lyle Tiberius Rourke - Crystallized Mercenary", "Ruby", undefined, 8, true, ["Storyborn", "Villain"], [6, 4, 3],
    [once(onInk("EXPLOSIVE", { effectId: "damage", params: { n: 2 }, target: all({ side: "any" }) }))]),
  ch("Giant Cobra - Ghostly Serpent", "Amethyst", "Steel", 3, true, ["Dreamborn", "Ally", "Illusion"], [4, 4, 1],
    [ability("MYSTERIOUS ADVANTAGE", onPlay(), { effectId: "discard", optional: true, target: { side: "own", zone: "hand" } }, { effectId: "gainLore", params: { n: 2 }, ifPrevious: true })], [{ kind: "Vanish" }]),
  ch("Archimedes - Exceptional Owl", "Amethyst", undefined, 2, true, ["Storyborn", "Ally"], [2, 2, 1],
    [ability("MORE TO LEARN", onEvent({ event: "chosen", subject: SELF }), draw1)]),
  ch("Chernabog - Creature of the Night", "Amethyst", undefined, 5, false, ["Storyborn", "Villain"], [2, 6, 1],
    [ability("MIDNIGHT REVEL", onPlay(), { effectId: "exert", target: { side: "opposing", exerted: false, chooser: "owner" } }, { ...addMod(flag("cantReady"), "theirNextTurn", "previous"), ifPrevious: true })]),
  ch("Anna - Ice Breaker", "Amethyst", "Sapphire", 4, true, ["Dreamborn", "Hero", "Queen", "Sorcerer"], [2, 3, 2],
    [ability("WINTER AMBUSH", onPlay(), addMod(flag("cantReady"), "theirNextTurn", { side: "opposing" }))], [{ kind: "Support" }]),
  ch("Elsa - Ice Maker", "Amethyst", "Sapphire", 7, false, ["Floodborn", "Hero", "Queen", "Sorcerer"], [5, 5, 2],
    [ability("WINTER WALL", onQuest(), { effectId: "exert", optional: true, target: { side: "any" } },
      { ...addMod(flag("cantReady"), "theirNextTurn", "previous"), ifPrevious: true, condition: exists({ side: "own", names: ["Anna"] }) })], [shift(4)]),
  ch("Baymax - Giant Robot", "Emerald", "Sapphire", 6, false, ["Floodborn", "Hero", "Robot"], [5, 5, 2],
    [ability("FUNCTIONALITY IMPROVED", onPlay(), { effectId: "heal", params: { n: 99 }, target: "self", condition: sourceShifted })], [{ kind: "Shift", cost: 4, variant: "Universal" }]),
  ch("Honey Lemon - Chemistry Whiz", "Sapphire", undefined, 2, true, ["Storyborn", "Hero", "Inventor"], [2, 2, 1],
    [ability("PRETTY GREAT, HUH?", onPlay(shiftedFloodborn), heal(2))]),
  item({ fullName: "Baymax's Charging Station", ink: "Sapphire", cost: 3, inkable: true, abilities: [ability("ENERGY CONVERTER", onPlay(shiftedFloodborn), draw1)] }),
  ch("Baloo - Ol' Iron Paws", "Ruby", undefined, 6, false, ["Storyborn", "Ally"], [5, 4, 2],
    [statics("FIGHT LIKE A BEAR", { to: { side: "own", minStrength: 7 }, mod: flag("cantBeDamaged") })]),
  ch("Maid Marian - Badminton Ace", "Sapphire", "Steel", 4, true, ["Dreamborn", "Hero", "Princess"], [3, 3, 2],
    [ability("GOOD SHOT", onEvent({ event: "damaged", subject: { side: "own", types: ["Character"], classifications: ["Ally"] }, turn: "opposing" }), { effectId: "damage", params: { n: 1 }, target: { side: "opposing" } }),
     statics("FAIR PLAY", { to: { side: "own", names: ["Lady Kluck"] }, mod: kw({ kind: "Resist", value: 1 }) })]),
  ch("Fa Zhou - War Hero", "Steel", undefined, 3, true, ["Storyborn", "Hero"], [2, 3, 1],
    [ability("TRAINING EXERCISES", onChallenge(ownChars), { effectId: "gainLore", params: { n: 3 }, condition: { kind: "eventThisTurn", event: { event: "challenged", subject: ownChars }, min: 2 } })]),
  ch("Tick-Tock - Relentless Crocodile", "Steel", undefined, 5, true, ["Storyborn"], [5, 6, 1],
    [statics("LOOKING FOR LUNCH", { to: SELF, mod: kw({ kind: "Evasive" }), when: { kind: "all", of: [myTurn, exists({ side: "any", classifications: ["Pirate"] })] } })]),
  ch("Orville - Albatross Air", "Steel", undefined, 3, true, ["Storyborn", "Ally"], [4, 3, 1],
    [statics("WELCOME ABOARD, FOLKS", { to: SELF, mod: kw({ kind: "Evasive" }), when: { kind: "all", of: [myTurn, exists({ side: "own", names: ["Miss Bianca", "Bernard"] })] } })]),
  ch("John Silver - Vengeful Pirate", "Emerald", "Steel", 8, true, ["Storyborn", "Villain", "Alien", "Pirate", "Captain"], [6, 4, 2],
    [statics("DRAWN TO A FIGHT", { to: SELF, zone: "hand", mod: { kind: "discount", ink: 2 }, when: { kind: "eventThisTurn", event: { event: "damaged", subject: { side: "opposing", types: ["Character"] } } } }),
     ability("I AIN'T GONE SOFT!", onEvent({ event: "played", subject: ownAction }), { effectId: "damage", params: { n: 1 }, optional: true, target: { side: "any" } })], [{ kind: "Resist", value: 1 }]),
  ch("Mulan - Imperial General", "Ruby", "Steel", 7, true, ["Floodborn", "Hero", "Princess"], [5, 6, 2],
    [ability("EXCEPTIONAL LEADER", onChallenge(SELF), addMod(flag("canChallengeReady"), "endOfTurn", all({ side: "own", other: true })))], [shift(5), { kind: "Evasive" }]),
  ch("Pepper - Quick-Thinking Puppy", "Sapphire", undefined, 3, true, ["Storyborn", "Puppy"], [2, 2, 1],
    [ability("IN THE NICK OF TIME", onBanished({ side: "own", other: true, classifications: ["Puppy"] }), { effectId: "toInkwell", params: { exerted: true }, optional: true, target: "trigger" })]),
  ch("HeiHei - Expanded Consciousness", "Sapphire", "Steel", 5, true, ["Floodborn", "Ally"], [1, 5, 2],
    [ability("CLEAR YOUR MIND", onPlay(), { effectId: "toInkwell", params: { exerted: true }, target: all({ side: "own", zone: "hand" }) })], [shift(3), { kind: "Resist", value: 1 }]),
  song({ fullName: "All Is Found", ink: "Sapphire", cost: 5, inkable: true, abilities: [ability("All Is Found", onPlay(),
    { effectId: "toInkwell", params: { exerted: true }, optional: true, target: { side: "own", zone: "discard" } }, { effectId: "toInkwell", params: { exerted: true }, optional: true, target: { side: "own", zone: "discard" } })] }),
  action({ fullName: "Show Me More!", ink: "Amethyst", cost: 2, inkable: false, abilities: [ability("Show Me More!", onPlay(), { effectId: "drawAll", params: { n: 3 } })] }),
  song({ fullName: "He's a Tramp", ink: "Emerald", cost: 1, inkable: true, abilities: [ability("He's a Tramp", onPlay(), { ...addMod(str(1), "endOfTurn", { side: "any" }), scale: { kind: "cards", filter: ownChars } })] }),
  ch("Tramp - Enterprising Dog", "Emerald", undefined, 2, true, ["Storyborn", "Hero"], [1, 3, 1],
    [statics("HEY, PIDGE", { to: SELF, zone: "hand", mod: { kind: "discount", ink: 1 }, when: exists({ side: "own", names: ["Lady"] }) }),
     ability("NO TIME FOR WISECRACKS", onPlay(), { ...addMod(str(1), "endOfTurn", { side: "own" }), scale: { kind: "cards", filter: { side: "own", other: true } } })]),
  ch("Jasmine - Inspired Researcher", "Sapphire", "Steel", 5, false, ["Storyborn", "Hero", "Princess"], [3, 5, 2],
    [ability("EXTRA ASSISTANCE", onQuest(), { effectId: "draw", params: { n: 1 }, scale: { kind: "cards", filter: { side: "own", classifications: ["Ally"] } }, condition: { kind: "handSize", side: "own", max: 0 } })]),
];

for (const c of expansion5Cards) registerCard(c);
