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
const flag = (f: "cantQuest" | "cantChallenge" | "cantBeChallenged" | "canChallengeReady" | "cantReady" | "cantBeDamaged" | "noDiscard" | "noDamageVsDamaged" | "cantBeChallengedByDamaged" | "raisesLoreToWin" | "opponentsCantSing" | "opponentsCantPlayActions" | "absorbsDamage"): Mod => ({ kind: "flag", flag: f });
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
const ownChars: CardFilter = { side: "own", types: ["Character"] };
const handEmpty: Condition = { kind: "handSize", side: "own", max: 0 };

/** Batch 7: restrictions on singing and actions, damage absorbing, challenge-only bonuses, "shift onto this card", and returned-from-discard triggers. */
export const expansion7Cards = [
  ch("Basil - Secret Informer", "Emerald", undefined, 6, true, ["Dreamborn", "Hero", "Detective"], [3, 6, 3],
    [ability("DRAW THEM OUT", onQuest(), addMod(kw({ kind: "Reckless" }), "theirNextTurn", all({ side: "opposing", damaged: true })))]),
  ch("Enchantress - Unexpected Judge", "Emerald", undefined, 2, true, ["Dreamborn", "Sorcerer"], [1, 1, 2],
    [statics("TRUE FORM", { to: SELF, mod: { kind: "defendBonus", amount: 2 } })]),
  ch("Mushu - Majestic Dragon", "Ruby", "Steel", 5, true, ["Storyborn", "Ally", "Dragon"], [4, 4, 1],
    [statics("INTIMIDATING AND AWE-INSPIRING", { to: { side: "own" }, mod: { kind: "challengeResist", amount: 2 } }),
     ability("GUARDIAN OF LOST SOULS", onEvent({ event: "banished", subject: { other: true, types: ["Character"] }, inChallenge: true, banisher: { side: "own", types: ["Character"] }, turn: "own" }), { effectId: "gainLore", params: { n: 2 } })]),
  ch("Pete - Space Pirate", "Emerald", "Steel", 6, true, ["Floodborn", "Villain", "Pirate"], [5, 5, 2],
    [statics("FRIGHTFUL SCHEME", { to: SELF, mod: flag("opponentsCantSing"), when: { kind: "sourceExerted" } },
      { to: { side: "own", classifications: ["Pirate"] }, mod: kw({ kind: "Resist", value: 1 }), when: { kind: "sourceExerted" } })], [shift(4)]),
  ch("Beast - Selfless Protector", "Steel", undefined, 6, true, ["Storyborn", "Hero", "Prince"], [2, 8, 1], [statics("SHIELD ANOTHER", { to: SELF, mod: flag("absorbsDamage") })]),
  ch("Tiana - Celebrating Princess", "Steel", undefined, 4, false, ["Dreamborn", "Hero", "Princess"], [1, 4, 2],
    [statics("WHAT YOU GIVE IS WHAT YOU GET", { to: SELF, mod: flag("opponentsCantPlayActions"), when: { kind: "all", of: [{ kind: "sourceExerted" }, handEmpty] } })], [{ kind: "Resist", value: 2 }]),
  ch("Hiro Hamada - Future Champion", "Emerald", undefined, 3, true, ["Storyborn", "Hero", "Inventor"], [3, 3, 1],
    [ability("ORIGIN STORY", onEvent({ event: "played", subject: { side: "own", types: ["Character"], classifications: ["Floodborn"] }, ontoSource: true }), { effectId: "draw", params: { n: 1 } })]),
  ch("Fix-It Felix, Jr. - Pint-Sized Hero", "Amber", "Ruby", 5, true, ["Storyborn", "Hero", "Racer"], [4, 4, 2],
    [ability("LET'S GET TO WORK", onEvent({ event: "returned", subject: { side: "own", types: ["Character"], classifications: ["Racer"] } }),
      { ...{ effectId: "ready" as const, optional: true, target: { side: "any", classifications: ["Racer"] } as TargetFilter } }, { ...addMod(flag("cantQuest"), "endOfTurn", "previous"), ifPrevious: true })]),
];

for (const c of expansion7Cards) registerCard(c);
