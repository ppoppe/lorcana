import { registerCard } from "../registry";
import type { AbilityDef, CardFilter, CardType, Condition, EffectStep, EventFilter, Keyword, Mod, TargetFilter } from "../types";
import { action, addMod, character, item, onBanished, onChallenge, onPlay, onQuest, song } from "./helpers";

const ability = (name: string, trigger: AbilityDef["trigger"], ...steps: EffectStep[]): AbilityDef => ({ name, trigger, steps });
const onEvent = (event: EventFilter): AbilityDef["trigger"] => ({ kind: "On", event });
const statics = (name: string, ...s: NonNullable<AbilityDef["statics"]>): AbilityDef => ({ name, trigger: { kind: "Static" }, steps: [], statics: s });
const activated = (name: string, inkCost: number, exert: boolean, ...steps: EffectStep[]): AbilityDef => ability(name, { kind: "Activated", exert, inkCost }, ...steps);
const SELF: CardFilter = { self: true };
const ownFloodborn: CardFilter = { side: "own", types: ["Character"], classifications: ["Floodborn"] };
const shift = (cost: number): Keyword => ({ kind: "Shift", cost });
const str = (amount: number): Mod => ({ kind: "stat", stat: "strength", amount });
const kw = (keyword: Keyword): Mod => ({ kind: "keyword", keyword });
const flag = (f: "cantQuest" | "canChallengeReady"): Mod => ({ kind: "flag", flag: f });
const myTurn: Condition = { kind: "turn", whose: "own" };
const ownItem: CardFilter = { side: "own", types: ["Item"] };
const draw1: EffectStep = { effectId: "draw", params: { n: 1 }, optional: true };
/** "You may draw a card, then choose and discard a card." */
const loot: EffectStep[] = [draw1, { effectId: "discard", ifPrevious: true, target: { side: "own", zone: "hand" } }];
const banishesInChallenge = (name: string, ...steps: EffectStep[]): AbilityDef =>
  ability(name, onEvent({ event: "banished", subject: { other: true, types: ["Character"] }, inChallenge: true, banisher: SELF, turn: "own" }), ...steps);
const all = (f: TargetFilter): TargetFilter => ({ ...f, all: true });

/** Batch 3: the rest of Rise of the Floodborn that the engine can express (actions, songs, items, and more characters). */
export const expansion3Cards = [
  // ---- actions & songs ----
  action({ fullName: "Hold Still", ink: "Amber", cost: 2, inkable: true, abilities: [ability("Hold Still", onPlay(), { effectId: "heal", params: { n: 4 }, target: { side: "any" } })] }),
  song({ fullName: "Painting the Roses Red", ink: "Amber", cost: 2, inkable: true, abilities: [ability("Painting the Roses Red", onPlay(),
    { ...addMod(str(-1), "endOfTurn", { side: "any" }), optional: true }, { ...addMod(str(-1), "endOfTurn", { side: "any" }), optional: true }, { effectId: "draw", params: { n: 1 } })] }),
  song({ fullName: "World's Greatest Criminal Mind", ink: "Amber", cost: 3, inkable: true, abilities: [ability("World's Greatest Criminal Mind", onPlay(), { effectId: "banish", target: { side: "any", minStrength: 5 } })] }),
  song({ fullName: "Legend of the Sword in the Stone", ink: "Amethyst", cost: 2, inkable: true, abilities: [ability("Legend of the Sword in the Stone", onPlay(), addMod(kw({ kind: "Challenger", value: 3 }), "endOfTurn", { side: "any" }))] }),
  action({ fullName: "Bounce", ink: "Emerald", cost: 2, inkable: false, abilities: [ability("Bounce", onPlay(),
    { effectId: "bounce", params: {}, target: { side: "own" } }, { effectId: "bounce", params: {}, ifPrevious: true, target: { side: "any" } })] }),
  action({ fullName: "Hypnotize", ink: "Emerald", cost: 3, inkable: true, abilities: [ability("Hypnotize", onPlay(),
    { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" } }, { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "Improvise", ink: "Emerald", cost: 1, inkable: true, abilities: [ability("Improvise", onPlay(), addMod(str(1), "endOfTurn", { side: "any" }), { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "Ring the Bell", ink: "Emerald", cost: 3, inkable: true, abilities: [ability("Ring the Bell", onPlay(), { effectId: "banish", target: { side: "any", damaged: true } })] }),
  song({ fullName: "Go the Distance", ink: "Ruby", cost: 2, inkable: true, abilities: [ability("Go the Distance", onPlay(),
    { effectId: "ready", target: { side: "own", damaged: true } }, { ...addMod(flag("cantQuest"), "endOfTurn", "previous"), ifPrevious: true }, { effectId: "draw", params: { n: 1 } })] }),
  song({ fullName: "The Most Diabolical Scheme", ink: "Ruby", cost: 3, inkable: false, abilities: [ability("The Most Diabolical Scheme", onPlay(),
    { effectId: "banish", target: { side: "own", classifications: ["Villain"] } }, { effectId: "banish", ifPrevious: true, target: { side: "any" } })] }),
  action({ fullName: "What Did You Call Me?", ink: "Ruby", cost: 1, inkable: true, abilities: [ability("What Did You Call Me?", onPlay(), addMod(str(3), "endOfTurn", { side: "any", damaged: true }))] }),
  song({ fullName: "You Can Fly!", ink: "Ruby", cost: 2, inkable: true, abilities: [ability("You Can Fly!", onPlay(), addMod(kw({ kind: "Evasive" }), "nextTurn", { side: "any" }))] }),
  song({ fullName: "Four Dozen Eggs", ink: "Sapphire", cost: 4, inkable: true, abilities: [ability("Four Dozen Eggs", onPlay(), addMod(kw({ kind: "Resist", value: 2 }), "nextTurn", all({ side: "own" })))] }),
  action({ fullName: "Launch", ink: "Sapphire", cost: 3, inkable: false, abilities: [ability("Launch", onPlay(),
    { effectId: "banish", target: ownItem }, { effectId: "damage", params: { n: 5 }, ifPrevious: true, target: { side: "any" } })] }),
  action({ fullName: "Charge!", ink: "Steel", cost: 2, inkable: true, abilities: [ability("Charge!", onPlay(),
    addMod(kw({ kind: "Challenger", value: 2 }), "endOfTurn", { side: "any" }), addMod(kw({ kind: "Resist", value: 2 }), "endOfTurn", "previous"))] }),
  song({ fullName: "Let the Storm Rage On", ink: "Steel", cost: 3, inkable: false, abilities: [ability("Let the Storm Rage On", onPlay(),
    { effectId: "damage", params: { n: 2 }, target: { side: "any" } }, { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "Pick a Fight", ink: "Steel", cost: 2, inkable: false, abilities: [ability("Pick a Fight", onPlay(), addMod(flag("canChallengeReady"), "endOfTurn", { side: "any" }))] }),
  // ---- items ----
  item({ fullName: "Dragon Gem", ink: "Amber", cost: 3, inkable: false, abilities: [activated("BRING BACK TO LIFE", 3, true,
    { effectId: "returnFromDiscard", target: { side: "own", zone: "discard", types: ["Character"], hasKeyword: "Support" } })] }),
  item({ fullName: "Sleepy's Flute", ink: "Amber", cost: 2, inkable: false, abilities: [activated("A SILLY SONG", 0, true,
    { effectId: "gainLore", params: { n: 1 }, condition: { kind: "eventThisTurn", event: { event: "played", subject: { side: "own", types: ["Song"] } } } })] }),
  item({ fullName: "Binding Contract", ink: "Amethyst", cost: 4, inkable: false, abilities: [activated("FOR ALL ETERNITY", 0, true,
    { effectId: "exert", target: { side: "own", exerted: false } }, { effectId: "exert", ifPrevious: true, target: { side: "any" } })] }),
  item({ fullName: "Croquet Mallet", ink: "Amethyst", cost: 1, inkable: false, abilities: [activated("HURTLING HEDGEHOG", 0, false,
    { effectId: "banish", target: "self" }, { ...addMod(kw({ kind: "Rush" }), "endOfTurn", { side: "any" }), ifPrevious: true })] }),
  item({ fullName: "Perplexing Signposts", ink: "Amethyst", cost: 2, inkable: false, abilities: [activated("TO WONDERLAND", 0, false,
    { effectId: "banish", target: "self" }, { effectId: "bounce", params: {}, ifPrevious: true, target: { side: "own" } })] }),
  item({ fullName: "The Sorcerer's Spellbook", ink: "Amethyst", cost: 3, inkable: false, abilities: [activated("KNOWLEDGE", 1, true, { effectId: "gainLore", params: { n: 1 } })] }),
  item({ fullName: "Ratigan's Marvelous Trap", ink: "Emerald", cost: 3, inkable: false, abilities: [activated("SNAP! BOOM! TWANG!", 0, false,
    { effectId: "banish", target: "self" }, { effectId: "loseLore", params: { n: 2 }, ifPrevious: true })] }),
  item({ fullName: "Peter Pan's Dagger", ink: "Ruby", cost: 2, inkable: false, abilities: [statics("Peter Pan's Dagger", { to: { side: "own", hasKeyword: "Evasive" }, mod: str(1) })] }),
  item({ fullName: "Fang Crossbow", ink: "Sapphire", cost: 3, inkable: true, abilities: [
    activated("CAREFUL AIM", 2, true, addMod(str(-2), "endOfTurn", { side: "any" })),
    activated("STAY BACK!", 0, true, { effectId: "banish", target: "self" }, { effectId: "banish", ifPrevious: true, target: { side: "any", classifications: ["Dragon"] } }),
  ] }),
  item({ fullName: "Gumbo Pot", ink: "Sapphire", cost: 2, inkable: true, abilities: [activated("THE BEST I'VE EVER TASTED", 0, true,
    { effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any" } }, { effectId: "heal", params: { n: 1 }, optional: true, target: { side: "any" } })] }),
  item({ fullName: "Pawpsicle", ink: "Sapphire", cost: 1, inkable: true, abilities: [
    ability("JUMBO POP", onPlay(), draw1),
    activated("THAT'S REDWOOD", 0, false, { effectId: "banish", target: "self" }, { effectId: "heal", params: { n: 2 }, ifPrevious: true, target: { side: "any" } }),
  ] }),
  item({ fullName: "Sardine Can", ink: "Sapphire", cost: 4, inkable: true, abilities: [statics("FLIGHT CABIN", { to: { side: "own", exerted: true }, mod: kw({ kind: "Ward" }) })] }),
  item({ fullName: "Last Cannon", ink: "Steel", cost: 1, inkable: true, abilities: [activated("ARM YOURSELF", 1, false,
    { effectId: "banish", target: "self" }, { ...addMod(kw({ kind: "Challenger", value: 3 }), "endOfTurn", { side: "any" }), ifPrevious: true })] }),
  item({ fullName: "Mouse Armor", ink: "Steel", cost: 2, inkable: false, abilities: [activated("PROTECTION", 0, true, addMod(kw({ kind: "Resist", value: 1 }), "nextTurn", { side: "any" }))] }),
  // ---- characters ----
  character({ fullName: "Snow White - Unexpected Houseguest", ink: "Amber", cost: 2, inkable: false, classifications: ["Storyborn", "Hero", "Princess"], stats: [1, 2, 1],
    abilities: [statics("HOW DO YOU DO?", { to: { side: "own", classifications: ["Seven Dwarfs"] }, zone: "hand", mod: { kind: "discount", ink: 1 } })] }),
  character({ fullName: "Belle - Hidden Archer", ink: "Emerald", cost: 5, inkable: false, classifications: ["Floodborn", "Hero", "Princess"], stats: [3, 3, 3],
    keywords: [shift(3)],
    abilities: [ability("THORNY ARROWS", onChallenge({ side: "opposing" }, { defender: SELF }), { effectId: "discard", target: { side: "opposing", zone: "hand", all: true } })] }),
  character({ fullName: "Beast - Forbidding Recluse", ink: "Steel", cost: 4, inkable: true, classifications: ["Dreamborn", "Hero", "Prince"], stats: [3, 4, 1],
    abilities: [ability("YOU'RE NOT WELCOME HERE", onPlay(), { effectId: "damage", params: { n: 1 }, optional: true, target: { side: "any" } })] }),
  character({ fullName: "Beast - Tragic Hero", ink: "Steel", cost: 5, inkable: true, classifications: ["Floodborn", "Hero", "Prince"], stats: [3, 5, 2],
    keywords: [shift(3)],
    abilities: [ability("IT'S BETTER THIS WAY", { kind: "StartOfTurn" },
      { effectId: "draw", params: { n: 1 }, condition: { kind: "sourceDamaged", damaged: false } },
      { ...addMod(str(4), "endOfTurn", "self"), condition: { kind: "sourceDamaged", damaged: true } })] }),
  character({ fullName: "Benja - Guardian of the Dragon Gem", ink: "Steel", cost: 3, inkable: true, classifications: ["Storyborn", "Mentor", "King"], stats: [2, 3, 2],
    abilities: [ability("WE HAVE A CHOICE", onPlay(), { effectId: "banish", optional: true, target: { side: "any", types: ["Item"] } })] }),
  character({ fullName: "Chief Bogo - Respected Officer", ink: "Steel", cost: 4, inkable: false, classifications: ["Dreamborn"], stats: [2, 4, 2],
    abilities: [ability("INSUBORDINATION!", onPlay(ownFloodborn), { effectId: "damage", params: { n: 1 }, target: all({ side: "opposing" }) })] }),
  character({ fullName: "Cinderella - Knight in Training", ink: "Steel", cost: 2, inkable: true, classifications: ["Dreamborn", "Hero", "Princess", "Knight"], stats: [2, 2, 1],
    abilities: [ability("HAVE COURAGE", onPlay(), ...loot)] }),
  character({ fullName: "Cinderella - Stouthearted", ink: "Steel", cost: 7, inkable: true, classifications: ["Floodborn", "Hero", "Princess", "Knight"], stats: [5, 5, 3],
    keywords: [shift(5), { kind: "Resist", value: 2 }],
    abilities: [ability("THE SINGING SWORD", onEvent({ event: "played", subject: { side: "own", types: ["Song"] } }), addMod(flag("canChallengeReady"), "endOfTurn", "self"))] }),
  character({ fullName: "Jafar - Dreadnought", ink: "Steel", cost: 4, inkable: true, classifications: ["Floodborn", "Villain", "Sorcerer"], stats: [3, 4, 1],
    keywords: [shift(2)], abilities: [banishesInChallenge("NOW WHERE WERE WE?", draw1)] }),
  character({ fullName: "Jafar - Royal Vizier", ink: "Steel", cost: 2, inkable: true, classifications: ["Storyborn", "Villain", "Sorcerer"], stats: [3, 2, 1],
    abilities: [statics("I DON'T TRUST HIM, SIRE", { to: SELF, mod: kw({ kind: "Evasive" }), when: myTurn })] }),
  character({ fullName: "Kronk - Junior Chipmunk", ink: "Steel", cost: 6, inkable: true, classifications: ["Storyborn", "Ally"], stats: [4, 5, 2],
    keywords: [{ kind: "Resist", value: 1 }],
    abilities: [banishesInChallenge("SCOUT LEADER", { effectId: "damage", params: { n: 2 }, optional: true, target: { side: "any" } })] }),
  character({ fullName: "Lawrence - Jealous Manservant", ink: "Steel", cost: 3, inkable: true, classifications: ["Storyborn", "Ally"], stats: [0, 4, 2],
    abilities: [statics("PAYBACK", { to: SELF, mod: str(4), when: { kind: "sourceDamaged", damaged: false } })] }),
  character({ fullName: "Li Shang - Archery Instructor", ink: "Steel", cost: 5, inkable: true, classifications: ["Storyborn", "Hero"], stats: [3, 6, 2],
    abilities: [ability("ARCHERY LESSON", onQuest(), addMod(kw({ kind: "Evasive" }), "endOfTurn", all({ side: "own" })))] }),
  character({ fullName: "Magic Broom - Industrial Model", ink: "Steel", cost: 3, inkable: true, classifications: ["Dreamborn", "Broom"], stats: [2, 3, 1],
    abilities: [ability("MAKE IT SHINE", onPlay(), addMod(kw({ kind: "Resist", value: 1 }), "nextTurn", { side: "any" }))] }),
  character({ fullName: "Namaari - Morning Mist", ink: "Steel", cost: 4, inkable: false, classifications: ["Storyborn", "Villain", "Princess"], stats: [2, 4, 1],
    keywords: [{ kind: "Bodyguard" }], abilities: [statics("BLADES", { to: SELF, mod: flag("canChallengeReady") })] }),
  character({ fullName: "Queen of Hearts - Capricious Monarch", ink: "Steel", cost: 7, inkable: true, classifications: ["Storyborn", "Villain", "Queen"], stats: [5, 6, 1],
    abilities: [ability("OFF WITH THEIR HEADS!", onBanished({ side: "opposing", types: ["Character"] }), { effectId: "ready", optional: true, target: "self" })] }),
  character({ fullName: "Robin Hood - Capable Fighter", ink: "Steel", cost: 2, inkable: false, classifications: ["Dreamborn", "Hero"], stats: [1, 3, 1],
    abilities: [activated("SKIRMISH", 0, true, { effectId: "damage", params: { n: 1 }, target: { side: "any" } })] }),
  character({ fullName: "The Huntsman - Reluctant Enforcer", ink: "Steel", cost: 2, inkable: true, classifications: ["Storyborn", "Ally"], stats: [1, 1, 2],
    abilities: [ability("CHANGE OF HEART", onQuest(), ...loot)] }),
  character({ fullName: "Jasmine - Heir of Agrabah", ink: "Sapphire", cost: 1, inkable: true, classifications: ["Storyborn", "Hero", "Princess"], stats: [1, 2, 1],
    abilities: [ability("I'M A FAST LEARNER", onPlay(), { effectId: "heal", params: { n: 1 }, target: { side: "own" } })] }),
  character({ fullName: "Hiram Flaversham - Toymaker", ink: "Sapphire", cost: 4, inkable: true, classifications: ["Storyborn", "Inventor"], stats: [1, 6, 1],
    abilities: [
      ability("ARTIFICER", onPlay(), { effectId: "banish", optional: true, target: ownItem }, { effectId: "draw", params: { n: 2 }, ifPrevious: true }),
      ability("ARTIFICER", onQuest(), { effectId: "banish", optional: true, target: ownItem }, { effectId: "draw", params: { n: 2 }, ifPrevious: true }),
    ] }),
  character({ fullName: "Nick Wilde - Wily Fox", ink: "Sapphire", cost: 4, inkable: true, classifications: ["Storyborn", "Ally"], stats: [2, 4, 2],
    abilities: [ability("IT'S CALLED A HUSTLE", onPlay(), { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Item"], names: ["Pawpsicle"] } })] }),
  character({ fullName: "Noi - Orphaned Thief", ink: "Sapphire", cost: 2, inkable: true, classifications: ["Storyborn", "Ally"], stats: [1, 2, 2],
    abilities: [statics("HIDE AND SEEK",
      { to: SELF, mod: kw({ kind: "Resist", value: 1 }), when: { kind: "exists", filter: ownItem } },
      { to: SELF, mod: kw({ kind: "Ward" }), when: { kind: "exists", filter: ownItem } })] }),
  character({ fullName: "Sisu - Divine Water Dragon", ink: "Sapphire", cost: 4, inkable: false, classifications: ["Storyborn", "Hero", "Deity", "Dragon"], stats: [2, 4, 2],
    abilities: [ability("I TRUST YOU", onQuest(), { effectId: "lookTopPick", params: { n: 2, take: [{ types: ["Character", "Action", "Song", "Item", "Location"] as CardType[] }] } })] }),
];

for (const c of expansion3Cards) registerCard(c);
