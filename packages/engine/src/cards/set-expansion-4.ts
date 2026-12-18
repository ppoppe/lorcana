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
const flag = (f: "cantQuest" | "cantChallenge" | "cantBeChallenged" | "canChallengeReady"): Mod => ({ kind: "flag", flag: f });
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

/** Batch 4: Archazia's Island abilities (and its actions and items) that the engine can express. */
export const expansion4Cards = [
  // ---- actions ----
  song({ fullName: "So Much to Give", ink: "Amber", cost: 2, inkable: true, abilities: [ability("So Much to Give", onPlay(), { effectId: "draw", params: { n: 1 } }, addMod(kw({ kind: "Bodyguard" }), "nextTurn", { side: "any" }))] }),
  action({ fullName: "Restoring the Heart", ink: "Amber", ink2: "Sapphire", cost: 1, inkable: true, abilities: [ability("Restoring the Heart", onPlay(),
    { effectId: "heal", params: { n: 3 }, optional: true, target: { side: "any", types: ["Character", "Location"] } }, { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "Magical Maneuvers", ink: "Amethyst", cost: 2, inkable: true, abilities: [ability("Magical Maneuvers", onPlay(),
    { effectId: "bounce", params: {}, target: { side: "own" } }, { effectId: "exert", target: { side: "any" } })] }),
  song({ fullName: "This Is My Family", ink: "Amethyst", cost: 2, inkable: false, abilities: [ability("This Is My Family", onPlay(), { effectId: "gainLore", params: { n: 1 } }, { effectId: "draw", params: { n: 1 } })] }),
  action({ fullName: "Wake Up, Alice!", ink: "Emerald", cost: 1, inkable: true, abilities: [ability("Wake Up, Alice!", onPlay(), { effectId: "bounce", params: {}, target: { side: "any", damaged: true } })] }),
  action({ fullName: "We've Got Company!", ink: "Ruby", cost: 3, inkable: false, abilities: [ability("We've Got Company!", onPlay(),
    { effectId: "ready", target: all({ side: "own" }) }, addMod(kw({ kind: "Reckless" }), "endOfTurn", all({ side: "own" })))] }),
  action({ fullName: "Out of Order", ink: "Ruby", cost: 7, inkable: true, abilities: [ability("Out of Order", onPlay(), { effectId: "banish", target: { side: "any" } })] }),
  action({ fullName: "Restoring Atlantis", ink: "Steel", cost: 5, inkable: false, abilities: [ability("Restoring Atlantis", onPlay(), addMod(flag("cantBeChallenged"), "nextTurn", all({ side: "own" })))] }),
  action({ fullName: "Double Trouble", ink: "Steel", cost: 2, inkable: true, abilities: [ability("Double Trouble", onPlay(),
    { effectId: "damage", params: { n: 1 }, optional: true, target: { side: "any" } }, { effectId: "damage", params: { n: 1 }, optional: true, target: { side: "any" } })] }),
  // ---- items ----
  item({ fullName: "Amber Coil", ink: "Amber", cost: 1, inkable: true, abilities: [onInk("HEALING AURA", heal(2))] }),
  item({ fullName: "Emerald Coil", ink: "Emerald", cost: 3, inkable: false, abilities: [onInk("SHIMMERING WINGS", addMod(kw({ kind: "Evasive" }), "nextTurn", { side: "any" }))] }),
  item({ fullName: "Ruby Coil", ink: "Ruby", cost: 2, inkable: true, abilities: [onInk("CRIMSON SPARK", addMod(str(2), "endOfTurn", { side: "any" }))] }),
  item({ fullName: "Sapphire Coil", ink: "Sapphire", cost: 2, inkable: true, abilities: [onInk("BRILLIANT SHINE", { ...addMod(str(-2), "endOfTurn", { side: "any" }), optional: true })] }),
  item({ fullName: "Steel Coil", ink: "Steel", cost: 2, inkable: false, abilities: [onInk("METALLIC FLOW", ...loot)] }),
  item({ fullName: "Spaghetti Dinner", ink: "Amber", cost: 2, inkable: false, abilities: [activated("FINE DINING", 1, true, { effectId: "gainLore", params: { n: 1 }, condition: exists({ side: "own" }, 2) })] }),
  item({ fullName: "Kanine Krunchies", ink: "Amber", cost: 1, inkable: true, abilities: [statics("YOU CAN BE A CHAMPION, TOO", { to: { side: "own", classifications: ["Puppy"] }, mod: wil(1) })] }),
  item({ fullName: "Unconventional Tool", ink: "Ruby", cost: 1, inkable: true, abilities: [ability("FIXED IN NO TIME", onBanished(), { effectId: "discountNext", params: { ink: 2, types: ["Item"] } })] }),
  item({ fullName: "Maurice's Machine", ink: "Ruby", ink2: "Sapphire", cost: 3, inkable: true, abilities: [ability("BREAK DOWN", onBanished(),
    { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Item"], maxCost: 2 } })] }),
  item({ fullName: "Devil's Eye Diamond", ink: "Ruby", cost: 2, inkable: true, abilities: [activated("THE PRICE OF POWER", 0, true,
    { effectId: "gainLore", params: { n: 1 }, condition: { kind: "eventThisTurn", event: { event: "damaged", subject: { side: "own", types: ["Character"] } } } })] }),
  item({ fullName: "Training Staff", ink: "Steel", cost: 2, inkable: true, abilities: [activated("PRECISION STRIKE", 1, true, addMod(kw({ kind: "Challenger", value: 2 }), "endOfTurn", { side: "any" }))] }),
  // ---- Amber ----
  ch("Rhino - Motivational Speaker", "Amber", "Steel", 6, false, ["Storyborn", "Ally"], [4, 7, 2], [statics("DESTINY CALLING", { to: { side: "own", other: true }, mod: wil(2) })]),
  ch("Roger Radcliffe - Dog Lover", "Amber", undefined, 1, true, ["Storyborn", "Ally"], [1, 2, 1], [ability("THERE YOU GO", onQuest(), { effectId: "heal", params: { n: 1 }, target: all({ side: "own", classifications: ["Puppy"] }) })]),
  ch("Peg - Natural Performer", "Amber", "Emerald", 3, true, ["Storyborn", "Ally"], [2, 4, 1], [activated("CAPTIVE AUDIENCE", 0, true, { effectId: "draw", params: { n: 1 }, condition: exists({ side: "own", other: true }, 3) })]),
  ch("Wendy Darling - Pirate Queen", "Amber", "Ruby", 7, true, ["Dreamborn", "Hero", "Queen", "Pirate", "Captain"], [5, 7, 2],
    [ability("TELL NO TALES", onBanished({ side: "own", other: true, types: ["Character"] }), heal(99))], [{ kind: "Evasive" }]),
  ch("Aurora - Waking Beauty", "Amber", undefined, 3, true, ["Storyborn", "Hero", "Princess"], [1, 4, 2],
    [ability("SWEET DREAMS", onEvent({ event: "healed", subject: { types: ["Character"] } }), { effectId: "ready", target: "self" }, addMod(flag("cantQuest"), "endOfTurn", "self"), addMod(flag("cantChallenge"), "endOfTurn", "self"))],
    [{ kind: "Singer", value: 5 }]),
  ch("Mariano Guzman - Handsome Suitor", "Amber", undefined, 3, true, ["Storyborn", "Ally"], [3, 4, 1],
    [statics("I SEE YOU", { to: SELF, mod: lore(1), when: exists({ side: "own", names: ["Dolores Madrigal"] }) })]),
  ch("Candlehead - Dedicated Racer", "Amber", undefined, 2, true, ["Storyborn", "Ally", "Racer"], [2, 2, 1], [ability("WINNING ISN'T EVERYTHING", onBanished(), heal(2))]),
  ch("King Candy - Royal Racer", "Amber", "Ruby", 4, false, ["Storyborn", "Villain", "King", "Racer"], [2, 2, 2],
    [ability("SWEET REVENGE", onBanished({ side: "own", other: true, classifications: ["Racer"] }), { effectId: "banish", target: { side: "opposing", chooser: "owner" } })]),
  ch("Penny - Bolt's Person", "Amber", "Steel", 2, true, ["Storyborn", "Ally"], [1, 2, 2],
    [ability("ENDURING LOYALTY", onPlay(), heal(2), { ...addMod(kw({ kind: "Resist", value: 1 }), "nextTurn", "previous"), ifPrevious: true })]),
  ch("Isabela Madrigal - In the Moment", "Amber", undefined, 5, false, ["Storyborn", "Ally", "Madrigal"], [3, 3, 4], [sings("I'M TIRED OF PERFECT", addMod(flag("cantBeChallenged"), "nextTurn", "self"))]),
  ch("Calhoun - Courageous Rescuer", "Amber", "Ruby", 6, true, ["Floodborn", "Hero", "Racer"], [5, 5, 2],
    [ability("BACK TO START POSITIONS!", onChallenge(SELF), { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Character"], classifications: ["Racer"] } })], [shift(4)]),
  ch("Wreck-It Ralph - Hero's Duty", "Amber", undefined, 6, true, ["Storyborn", "Hero"], [3, 8, 1],
    [ability("OUTFLANK", onBanished({ side: "own", other: true, types: ["Character"] }, { turn: "own" }), addMod(lore(1), "endOfTurn", "self"))]),
  ch("Lady - Miss Park Avenue", "Amber", "Emerald", 5, false, ["Floodborn", "Hero"], [4, 4, 2],
    [ability("SOMETHING WONDERFUL", onPlay(),
      { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Character"], maxCost: 2 } },
      { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Character"], maxCost: 2 } })], [shift(3)]),
  ch("Kenai - Protective Brother", "Amber", undefined, 4, true, ["Storyborn", "Hero"], [2, 4, 1],
    [ability("HE NEEDS ME", { kind: "EndOfTurn" }, { effectId: "ready", optional: true, condition: { kind: "sourceExerted" }, target: { side: "own", other: true } }, { effectId: "heal", params: { n: 99 }, ifPrevious: true, target: "previous" })]),
  ch("Snow White - Fairest in the Land", "Amber", undefined, 4, true, ["Storyborn", "Hero", "Princess"], [2, 2, 2], [statics("HIDDEN AWAY", { to: SELF, mod: flag("cantBeChallenged") })]),
  ch("Mirabel Madrigal - Musically Talented", "Amber", "Amethyst", 6, true, ["Floodborn", "Hero", "Madrigal"], [2, 6, 2],
    [ability("HER OWN SPECIAL GIFT", onQuest(), { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Song"], maxCost: 3 } })], [shift(4)]),
  ch("Calhoun - Battle-Tested", "Amber", undefined, 3, true, ["Dreamborn", "Hero", "Racer"], [2, 4, 1],
    [ability("TACTICAL ADVANTAGE", onPlay(), { effectId: "discard", optional: true, target: { side: "own", zone: "hand" } }, { ...addMod(str(-3), "nextTurn", { side: "opposing" }), ifPrevious: true })]),
  ch("Pepa Madrigal - Sensitive Sister", "Amber", undefined, 3, true, ["Storyborn", "Ally", "Madrigal"], [2, 4, 1], [sings("CLEAR SKIES, CLEAR SKIES", { effectId: "gainLore", params: { n: 1 } })]),
  // ---- Amethyst ----
  ch("Treasure Guardian - Foreboding Sentry", "Amethyst", undefined, 4, true, ["Storyborn"], [3, 3, 2],
    [ability("UNTOLD TREASURE", onPlay(), { ...draw1, condition: exists({ side: "own", classifications: ["Illusion"] }) })]),
  ch("Honeymaren - Northuldra Guide", "Amethyst", undefined, 2, true, ["Storyborn", "Ally"], [2, 2, 1],
    [ability("TALE OF THE FIFTH SPIRIT", onPlay(), { effectId: "gainLore", params: { n: 1 }, condition: exists({ side: "opposing", exerted: true }) })]),
  ch("Hades - Fast Talker", "Amethyst", "Ruby", 6, false, ["Storyborn", "Villain", "Deity"], [4, 6, 2],
    [ability("FOR JUST A LITTLE PAIN", onPlay(), { effectId: "damage", params: { n: 2 }, optional: true, target: { side: "own", other: true } }, { effectId: "banish", ifPrevious: true, target: { side: "any", maxCost: 3 } })]),
  ch("Elsa - Trusted Sister", "Amethyst", undefined, 2, true, ["Storyborn", "Hero", "Queen", "Sorcerer"], [2, 3, 1],
    [ability("WHAT DO WE DO NOW?", onQuest(), { effectId: "gainLore", params: { n: 1 }, condition: exists({ side: "own", names: ["Anna"] }) })]),
  ch("Madam Mim - Cheating Spellcaster", "Amethyst", undefined, 6, true, ["Storyborn", "Villain", "Sorcerer"], [4, 5, 2],
    [ability("PLAY ROUGH", onQuest(), { effectId: "exert", target: { side: "opposing" } })]),
  ch("Yzma - Transformed Kitten", "Amethyst", undefined, 2, true, ["Storyborn", "Villain", "Sorcerer"], [2, 1, 1],
    [ability("I WIN", onBanished(), { effectId: "returnToHand", optional: true, condition: { kind: "moreCardsInHand" } })]),
  ch("Bucky - Nutty Rascal", "Amethyst", undefined, 3, true, ["Dreamborn", "Ally"], [3, 2, 1], [ability("POP!", onBanished(SELF, { inChallenge: true }), draw1)]),
  ch("Sven - Keen-Eyed Reindeer", "Amethyst", "Sapphire", 5, true, ["Storyborn", "Ally"], [2, 6, 1],
    [ability("FORMIDABLE GLARE", onPlay(), addMod(str(-3), "endOfTurn", { side: "any" }))], [{ kind: "Rush" }]),
  ch("Kenai - Magical Bear", "Amethyst", undefined, 3, true, ["Storyborn", "Hero"], [1, 4, 1],
    [ability("WISDOM OF HIS STORY", onBanished(SELF, { inChallenge: true, turn: "own" }), { effectId: "returnToHand" }, { effectId: "gainLore", params: { n: 1 } })], [{ kind: "Challenger", value: 2 }]),
  // ---- Emerald ----
  ch("Grewnge - Cannon Expert", "Emerald", undefined, 2, true, ["Storyborn", "Ally", "Pirate"], [2, 2, 1],
    [ability("RAPID FIRE", onQuest(), { effectId: "discountNext", params: { ink: 1, types: ["Action", "Song"] } })]),
  ch("Baymax - Low Battery", "Emerald", undefined, 2, true, ["Storyborn", "Hero", "Robot"], [3, 2, 2], [ability("SHHHHH", onPlay(), { effectId: "exert", target: "self" })]),
  ch("Pete - Pirate Scoundrel", "Emerald", undefined, 1, true, ["Storyborn", "Villain", "Pirate"], [1, 2, 1],
    [ability("PILFER AND PLUNDER", onEvent({ event: "played", subject: ownAction }), { effectId: "banish", optional: true, target: { side: "any", types: ["Item"] } })]),
  ch("Cheshire Cat - Perplexing Feline", "Emerald", undefined, 5, true, ["Storyborn"], [4, 3, 2],
    [ability("MAD GRIN", onPlay(), { effectId: "damage", params: { n: 2 }, optional: true, target: { side: "any", damaged: true } })]),
  ch("Shere Khan - Infamous Tiger", "Emerald", undefined, 4, false, ["Storyborn", "Villain"], [4, 4, 4],
    [ability("WHAT A PITY", onPlay(), { effectId: "discard", target: { side: "own", zone: "hand", all: true } })]),
  ch("Mad Hatter - Unruly Eccentric", "Emerald", "Ruby", 6, true, ["Storyborn"], [3, 5, 2],
    [ability("UNBIRTHDAY PRESENT", onChallenge({ damaged: true }), draw1)]),
  ch("Queen of Hearts - Unpredictable Bully", "Emerald", "Ruby", 5, false, ["Floodborn", "Villain", "Queen"], [2, 6, 2],
    [ability("IF I LOSE MY TEMPER...", onPlay({ other: true, types: ["Character"] }), { effectId: "damage", params: { n: 1 }, target: "trigger" })], [shift(3)]),
  ch("Donald Duck - Lively Pirate", "Emerald", undefined, 2, false, ["Dreamborn", "Hero", "Pirate"], [1, 1, 2],
    [ability("DUCK OF ACTION", onChallenge({ side: "opposing" }, { defender: SELF }), { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Action"] } })]),
  ch("Lady - Elegant Spaniel", "Emerald", undefined, 1, false, ["Storyborn", "Hero"], [1, 2, 1],
    [statics("A DOG'S LIFE", { to: SELF, mod: lore(1), when: exists({ side: "own", names: ["Tramp"] }) })]),
  ch("Yzma - Exasperated Schemer", "Emerald", undefined, 2, true, ["Storyborn", "Villain", "Sorcerer"], [2, 2, 1], [ability("HOW SHALL I DO IT?", onPlay(), ...loot)]),
  ch("Pacha - Trekmate", "Emerald", undefined, 3, true, ["Storyborn", "Hero"], [3, 2, 1],
    [statics("FULL PACK", { to: SELF, mod: lore(2), when: { kind: "moreCardsInHand" } })]),
  ch("Tweedledee & Tweedledum - Strange Storytellers", "Emerald", "Ruby", 5, true, ["Storyborn"], [4, 4, 2],
    [ability("ANOTHER RECITATION", onQuest(), { effectId: "bounce", params: {}, optional: true, target: { side: "any", damaged: true } })]),
  ch("Gizmoduck - Suited Up", "Emerald", "Steel", 4, true, ["Storyborn", "Inventor"], [4, 3, 1],
    [statics("BLATHERING BLATHERSKITE", { to: SELF, mod: flag("canChallengeReady") })], [{ kind: "Resist", value: 1 }]),
  ch("Fidget - Sneaky Bat", "Emerald", "Ruby", 4, true, ["Storyborn", "Ally"], [2, 3, 2],
    [ability("I TOOK CARE OF EVERYTHING", onQuest(), addMod(kw({ kind: "Evasive" }), "nextTurn", { side: "own", other: true }))], [{ kind: "Evasive" }]),
  ch("Mr. Smee - Efficient Captain", "Emerald", "Steel", 3, false, ["Dreamborn", "Villain", "Pirate", "Captain"], [3, 3, 1],
    [ability("PIPE UP THE CREW", onEvent({ event: "played", subject: ownAction }), { effectId: "ready", optional: true, target: { side: "own", classifications: ["Pirate"] } })]),
  ch("Anastasia - Bossy Stepsister", "Emerald", undefined, 3, true, ["Storyborn", "Ally"], [3, 1, 2],
    [ability("OH, I HATE THIS!", onChallenge({ side: "opposing" }, { defender: SELF }), { effectId: "discard", target: { side: "opposing", zone: "hand", chooser: "owner" } })]),
  // ---- Ruby ----
  ch("Grandmother Fa - Spirited Elder", "Ruby", undefined, 2, true, ["Storyborn", "Ally"], [1, 1, 2],
    [ability("I'VE GOT ALL THE LUCK WE'LL NEED", onQuest(), { ...addMod(str(2), "endOfTurn", { side: "own" }), optional: true })]),
  ch("Queen of Hearts - Losing Her Temper", "Ruby", undefined, 2, true, ["Storyborn", "Villain", "Queen"], [1, 4, 1],
    [statics("ROYAL PAIN", { to: SELF, mod: str(3), when: damagedSelf })]),
  ch("The Matchmaker - Unforgiving Expert", "Ruby", undefined, 4, true, ["Storyborn"], [4, 3, 1],
    [ability("YOU ARE A DISGRACE!", onChallenge(SELF), { effectId: "loseLore", params: { n: 1 } })]),
  ch("Stabbington Brother - Without a Patch", "Ruby", undefined, 4, false, ["Storyborn", "Ally"], [3, 4, 1],
    [statics("GET 'EM!", { to: { side: "own", other: true, names: ["Stabbington Brother"] }, mod: kw({ kind: "Rush" }) })], [{ kind: "Rush" }]),
  ch("Cy-Bug - Invasive Enemy", "Ruby", undefined, 2, true, ["Storyborn"], [1, 2, 1],
    [statics("HIVE MIND", { to: SELF, mod: { kind: "stat", stat: "strength", amount: 1, per: "otherOwnCharacters" } })]),
  ch("Stabbington Brother - With a Patch", "Ruby", undefined, 5, true, ["Storyborn", "Ally"], [4, 4, 1],
    [ability("CRIME OF OPPORTUNITY", onPlay(), { effectId: "loseLore", params: { n: 1 } })]),
  ch("Card Soldiers - Royal Troops", "Ruby", undefined, 1, true, ["Storyborn", "Ally"], [1, 2, 1],
    [statics("TAKE POINT", { to: SELF, mod: str(2), when: exists({ side: "any", damaged: true }) })]),
  ch("Cogsworth - Climbing Clock", "Ruby", undefined, 3, true, ["Storyborn", "Ally"], [3, 3, 1],
    [statics("STILL USEFUL", { to: SELF, mod: str(2), when: { kind: "inDiscard", types: ["Item"] } })]),
  ch("Beagle Boys - Small-Time Crooks", "Ruby", "Sapphire", 4, true, ["Storyborn", "Villain"], [3, 3, 2],
    [ability("HURRY IT UP!", onQuest(), addMod(kw({ kind: "Rush" }), "endOfTurn", { side: "own" }), addMod(kw({ kind: "Resist", value: 1 }), "endOfTurn", "previous"))]),
  ch("Li Shang - Newly Promoted", "Ruby", "Steel", 3, false, ["Storyborn", "Hero", "Captain"], [2, 3, 1],
    [statics("I WON'T LET YOU DOWN", { to: SELF, mod: flag("canChallengeReady") }), statics("ENORMOUS RESPONSIBILITY", { to: SELF, mod: str(2), when: damagedSelf })]),
  ch("Moana - Island Explorer", "Ruby", undefined, 4, true, ["Storyborn", "Hero", "Princess"], [4, 3, 1],
    [ability("ADVENTUROUS SPIRIT", onChallenge(SELF), addMod(str(3), "endOfTurn", { side: "own", other: true }))], [{ kind: "Evasive" }]),
  ch("Goofy - Extreme Athlete", "Ruby", undefined, 7, true, ["Storyborn", "Ally"], [7, 6, 1],
    [ability("STAR POWER", onChallenge(SELF), addMod(lore(1), "endOfTurn", all({ side: "own", other: true })))], [{ kind: "Evasive" }]),
  ch("Ratigan - Nefarious Criminal", "Ruby", undefined, 4, true, ["Storyborn", "Villain"], [3, 3, 1],
    [ability("A MARVELOUS PERFORMANCE", onEvent({ event: "played", subject: { side: "own", types: ["Action", "Song"] } }), { effectId: "gainLore", params: { n: 1 }, condition: { kind: "sourceExerted" } })]),
  ch("Milo Thatch - Undaunted Scholar", "Ruby", undefined, 2, true, ["Storyborn", "Hero"], [2, 2, 1],
    [ability("I'M YOUR GUY", onEvent({ event: "played", subject: { side: "own", types: ["Action", "Song"] } }), { ...addMod(str(2), "endOfTurn", { side: "any" }), optional: true })]),
  // ---- Sapphire ----
  ch("Clarabelle - News Reporter", "Sapphire", undefined, 4, true, ["Storyborn", "Ally"], [3, 3, 2],
    [statics("BREAKING STORY", { to: { side: "own", other: true, hasKeyword: "Support" }, mod: str(1) })], [{ kind: "Support" }]),
  ch("Mattias - Arendelle General", "Sapphire", undefined, 2, true, ["Storyborn", "Ally", "Knight"], [3, 2, 1],
    [statics("PROUD TO SERVE", { to: { side: "own", classifications: ["Queen"] }, mod: kw({ kind: "Ward" }) })]),
  ch("Monsieur D'Arque - Despicable Proprietor", "Sapphire", undefined, 1, true, ["Storyborn", "Villain"], [1, 2, 1],
    [ability("I'VE COME TO COLLECT", onQuest(), { effectId: "banish", optional: true, target: ownItem }, { effectId: "draw", params: { n: 1 }, ifPrevious: true })]),
  ch("Tamatoa - Happy as a Clam", "Sapphire", undefined, 6, true, ["Storyborn", "Villain"], [4, 5, 2],
    [ability("COOLEST COLLECTION", onPlay(),
      { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Item"] } },
      { effectId: "returnFromDiscard", optional: true, target: { side: "own", zone: "discard", types: ["Item"] } }),
     ability("I'M BEAUTIFUL, BABY!", onQuest(), { effectId: "playFree", params: {}, optional: true, target: { side: "own", zone: "hand", types: ["Item"] } })]),
  ch("Marie - Favored Kitten", "Sapphire", undefined, 2, true, ["Storyborn", "Ally"], [1, 2, 2],
    [ability("I'LL SHOW YOU", onQuest(), { ...addMod(str(-2), "endOfTurn", { side: "any" }), optional: true })]),
  ch("Freckles - Good Boy", "Sapphire", undefined, 2, true, ["Storyborn", "Puppy"], [2, 2, 1],
    [ability("JUST SO CUTE!", onPlay(), addMod(str(-1), "endOfTurn", { side: "opposing" }))]),
  ch("Penny the Orphan - Clever Child", "Sapphire", undefined, 2, true, ["Storyborn", "Ally"], [2, 1, 2],
    [statics("OUR BOTTLE WORKED!", { to: SELF, mod: kw({ kind: "Ward" }), when: exists({ side: "own", classifications: ["Hero"] }) })]),
  ch("Jebidiah Farnsworth - Expedition Cook", "Sapphire", undefined, 4, true, ["Storyborn", "Ally"], [3, 3, 1],
    [ability("I GOT YOUR FOUR BASIC FOOD GROUPS", onPlay(), addMod(kw({ kind: "Resist", value: 1 }), "nextTurn", { side: "any" }))], [{ kind: "Support" }]),
  ch("Baymax - Upgraded Robot", "Sapphire", undefined, 5, true, ["Storyborn", "Hero", "Robot"], [3, 5, 1],
    [ability("ADVANCED SCANNER", onPlay(), { effectId: "lookTopPick", params: { n: 4, take: [{ types: ["Character"], classifications: ["Floodborn"] }] } })], [{ kind: "Support" }]),
  // ---- Steel ----
  ch("Dr. Calico - Green-Eyed Man", "Steel", undefined, 4, true, ["Storyborn", "Villain"], [3, 4, 1],
    [statics("YOU'RE BEGINNING TO IRK ME", { to: SELF, mod: kw({ kind: "Resist", value: 2 }), when: undamagedSelf })]),
  ch("Helga Sinclair - Tough as Nails", "Steel", undefined, 2, false, ["Storyborn", "Villain"], [0, 4, 1],
    [statics("QUICK REFLEXES", { to: SELF, mod: kw({ kind: "Evasive" }), when: myTurn })], [{ kind: "Challenger", value: 3 }]),
  ch("Bolt - Headstrong Dog", "Steel", undefined, 2, true, ["Storyborn", "Hero"], [1, 3, 1],
    [ability("THERE'S NO TURNING BACK", onQuest(), { ...draw1, condition: undamagedSelf }, { effectId: "discard", ifPrevious: true, target: { side: "own", zone: "hand" } })]),
  ch("Raya - Guidance Seeker", "Steel", undefined, 3, true, ["Storyborn", "Hero", "Princess"], [1, 4, 2],
    [onInk("A GREATER PURPOSE", addMod(kw({ kind: "Resist", value: 1 }), "nextTurn", "self"))]),
  ch("Razoul - Menacing Guard", "Steel", undefined, 2, true, ["Dreamborn", "Ally", "Captain"], [1, 3, 1],
    [ability("MY ORDERS COME FROM JAFAR", onPlay(), { effectId: "banish", optional: true, condition: exists({ side: "own", names: ["Jafar"] }), target: { side: "any", types: ["Item"] } })]),
  ch("Jafar - Aspiring Ruler", "Steel", undefined, 3, true, ["Dreamborn", "Villain", "Sorcerer"], [3, 2, 2],
    [ability("THAT'S BETTER", onPlay(), addMod(kw({ kind: "Challenger", value: 2 }), "endOfTurn", { side: "any" }))]),
  ch("Kakamora - Band of Pirates", "Steel", undefined, 4, true, ["Storyborn", "Pirate"], [1, 6, 1],
    [statics("SHOWBOATING", { to: SELF, mod: kw({ kind: "Challenger", value: 3 }), when: exists({ side: "own", other: true, classifications: ["Pirate"] }) })]),
  ch("Mulan - Disguised Soldier", "Steel", undefined, 1, true, ["Storyborn", "Hero", "Princess"], [2, 1, 1], [ability("WHERE DO I SIGN IN?", onPlay(), ...loot)]),
  ch("Miss Bianca - Unwavering Agent", "Steel", undefined, 6, true, ["Dreamborn", "Hero"], [5, 5, 1],
    [statics("HAVE A LITTLE FAITH", { to: SELF, zone: "hand", mod: { kind: "discount", ink: 2 }, when: exists({ side: "own", classifications: ["Ally"] }) })]),
  ch("Aladdin - Research Assistant", "Steel", undefined, 4, false, ["Storyborn", "Hero"], [2, 4, 2],
    [ability("HELPING HAND", onQuest(), { effectId: "playFree", params: {}, optional: true, target: { side: "own", zone: "hand", types: ["Character"], classifications: ["Ally"], maxCost: 3 } }),
     statics("PUT IN THE EFFORT", { to: { side: "own", classifications: ["Ally"] }, mod: str(1), when: { kind: "sourceExerted" } })]),
  ch("Bagheera - Guardian Jaguar", "Steel", undefined, 5, true, ["Storyborn", "Ally"], [4, 3, 2],
    [ability("YOU'VE GOT TO BE BRAVE", onBanished(SELF, { turn: "opposing" }), { effectId: "damage", params: { n: 2 }, target: all({ side: "opposing" }) })], [{ kind: "Bodyguard" }]),
  ch("Mickey Mouse - Inspirational Warrior", "Steel", undefined, 2, false, ["Dreamborn", "Hero"], [1, 1, 1],
    [banishesInChallenge("STIRRING SPIRIT", { effectId: "playFree", params: {}, optional: true, target: { side: "own", zone: "hand", types: ["Character"] } })]),
];

for (const c of expansion4Cards) registerCard(c);
