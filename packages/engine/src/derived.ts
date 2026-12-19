/**
 * Derived card values: printed value + timed modifiers + static abilities.
 * Never read `def.strength` etc. directly for game decisions; use these.
 */
import { getCard } from "./registry";
import { findCard, locate, other } from "./util";
import type {
  AbilityDef, CardFilter, CardInstance, CardType, Condition, EventFilter, Expiry, FlagName, GameEvent, GameState, Keyword, Mod, StatName,
} from "./types";


const SUPPORT: AbilityDef = {
  name: "Support",
  trigger: { kind: "On", event: { event: "quested", subject: { self: true } } },
  steps: [{ effectId: "supportBoost", optional: true, target: { side: "own", other: true } }],
};

/** A card's abilities: printed ones plus those its keywords stand for (Support is a quest trigger). */
let grantingStatics = false; // re-entrancy guard: matching a grant's target can read keywords, which read abilities
export function abilitiesOf(state: GameState, card: CardInstance): AbilityDef[] {
  const out = [...getCard(card.defId).abilities];
  for (const m of modsFor(state, card, false)) if (m.kind === "grant") out.push(m.ability);
  const here = grantingStatics ? undefined : findCard(state, card.uid);
  if (here?.zone === "play") { // abilities granted by other cards' static abilities (Cogsworth); sources are read by their printed abilities only
    grantingStatics = true;
    try {
      for (const p of [0, 1] as const) for (const src of state.players[p].play) {
        for (const ab of getCard(src.defId).abilities) {
          if (ab.trigger.kind !== "Static") continue;
          for (const se of ab.statics ?? []) {
            if (se.mod.kind !== "grant" || (se.zone ?? "play") !== "play") continue;
            if (!matchesCard(state, se.to, card, here.p, { controller: p, sourceUid: src.uid }, se.to.self ? undefined : ["Character"])) continue;
            if (se.when && !conditionHolds(state, se.when, p, src.uid)) continue;
            out.push(se.mod.ability);
          }
        }
      }
    } finally { grantingStatics = false; }
  }
  if (keywordsOf(state, card, false).some((k) => k.kind === "Support")) out.push(SUPPORT);
  return out;
}

/** `statics: false` skips static abilities (used inside conditions so they cannot recurse). */
function modsFor(state: GameState, card: CardInstance, statics: boolean): Mod[] {
  const out: Mod[] = [];
  for (const m of state.modifiers) if (m.uid === card.uid) out.push(m.mod);
  if (!statics) return out;
  const here = findCard(state, card.uid);
  if (!here) return out;
  // Static sources: cards in play, plus the card itself while in hand (its own "pay less" abilities work from hand).
  const sources: { p: 0 | 1; src: CardInstance }[] = [];
  for (const p of [0, 1] as const) for (const src of state.players[p].play) sources.push({ p, src });
  if (here.zone === "hand") sources.push({ p: here.p, src: here.card });
  for (const { p, src } of sources) {
    for (const ab of abilitiesOf(state, src)) {
      if (ab.trigger.kind !== "Static") continue;
      for (const se of ab.statics ?? []) {
        if ((se.zone ?? "play") !== here.zone) continue;
        const subject = { controller: p, sourceUid: src.uid };
        if (!matchesCard(state, se.to, card, here.p, subject, se.to.self ? undefined : ["Character"])) continue;
        if (se.when && !conditionHolds(state, se.when, p, src.uid)) continue;
        out.push(se.mod);
      }
    }
  }
  return out;
}

function stat(state: GameState, card: CardInstance, which: StatName, statics = true): number {
  const def = getCard(card.defId);
  const printed = which === "strength" ? def.strength : which === "willpower" ? def.willpower : which === "lore" ? def.lore : def.cost;
  let v = printed ?? 0;
  for (const m of modsFor(state, card, statics)) {
    if (m.kind !== "stat" || m.stat !== which) continue;
    if (!m.per) { v += m.amount; continue; }
    const here = findCard(state, card.uid);
    const count = m.per === "damage" ? card.damage
      : m.per === "opposingHand" ? (here ? state.players[other(here.p)].hand.length : 0)
      : here ? state.players[here.p].play.filter((x) => x.uid !== card.uid && getCard(x.defId).type === "Character").length : 0;
    v += m.amount * count;
  }
  return Math.max(0, v);
}

export const strength = (s: GameState, c: CardInstance): number => stat(s, c, "strength");
export const willpower = (s: GameState, c: CardInstance): number => stat(s, c, "willpower");
export const lore = (s: GameState, c: CardInstance): number => stat(s, c, "lore");

/** A card's cost (what singing and "cost N or less" see): printed value plus modifiers. */
export const cost = (state: GameState, card: CardInstance): number => stat(state, card, "cost");

/** What the player actually pays in ink: the cost minus discounts ("you pay 1 less"). Discounts never change the cost. */
export function playPrice(state: GameState, card: CardInstance): number {
  let v = cost(state, card);
  for (const m of modsFor(state, card, true)) if (m.kind === "discount" && !m.shift) v -= m.ink * discountFactor(state, card, m);
  return Math.max(0, v - playDiscount(state, card));
}

/** The player-level "next character you play costs less" discount that would apply to this card now. */
/** A "per" discount counts something on the card owner's side; plain discounts count once. */
function discountFactor(state: GameState, card: CardInstance, m: { per?: "ownCharacters" | "itemsInDiscard" }): number {
  if (!m.per) return 1;
  const p = findCard(state, card.uid)?.p;
  if (p === undefined) return 0;
  return m.per === "ownCharacters"
    ? state.players[p].play.filter((x) => x.uid !== card.uid && getCard(x.defId).type === "Character").length
    : state.players[p].discard.filter((x) => getCard(x.defId).type === "Item").length;
}

export function shiftDiscount(state: GameState, card: CardInstance): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "discount" && m.shift) n += m.ink * discountFactor(state, card, m);
  return n;
}

/** Extra strength a character has while it is being challenged. */
export function defendBonus(state: GameState, card: CardInstance): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "defendBonus") n += m.amount;
  return n;
}

/** Resist a character has only while it is the one challenging. */
export function challengeResist(state: GameState, card: CardInstance): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "challengeResist") n += m.amount;
  return n;
}

/** Indices of the one-shot "next card costs less" discounts that apply to this card. */
export function matchingDiscounts(state: GameState, card: CardInstance): number[] {
  const owner = findCard(state, card.uid)?.p;
  const def = getCard(card.defId);
  const out: number[] = [];
  state.playDiscounts.forEach((d, i) => { if (d.player === owner && d.types.includes(def.type) && (!d.classification || def.classifications.includes(d.classification))) out.push(i); });
  return out;
}
export function playDiscount(state: GameState, card: CardInstance): number {
  return matchingDiscounts(state, card).reduce((n, i) => n + (state.playDiscounts[i] as { ink: number }).ink, 0);
}

export function keywordsOf(state: GameState, card: CardInstance, statics = true): Keyword[] {
  const out = [...getCard(card.defId).keywords];
  for (const m of modsFor(state, card, statics)) if (m.kind === "keyword") out.push(m.keyword);
  return out;
}

export function getKeyword<K extends Keyword["kind"]>(
  state: GameState, card: CardInstance, kind: K,
): Extract<Keyword, { kind: K }> | undefined {
  return keywordsOf(state, card).find((k): k is Extract<Keyword, { kind: K }> => k.kind === kind);
}
export const hasKeyword = (s: GameState, c: CardInstance, kind: Keyword["kind"]): boolean => !!getKeyword(s, c, kind);

export const hasFlag = (s: GameState, c: CardInstance, flag: FlagName): boolean =>
  modsFor(s, c, true).some((m) => m.kind === "flag" && m.flag === flag);

/** Does any card in play on these sides carry this rule flag? (Such rules sit on one card but affect a whole player.) */
export function flagInPlay(state: GameState, sides: (0 | 1)[], flag: FlagName): boolean {
  return sides.some((p) => state.players[p].play.some((c) => hasFlag(state, c, flag)));
}

export function addModifier(state: GameState, uid: number, sourceUid: number, mod: Mod, expires: Expiry): void {
  state.modifiers.push({ id: state.nextUid++, uid, sourceUid, mod, expires });
}

export function expireModifiers(state: GameState, ending: "endOfTurn" | { startOfTurnOf: 0 | 1 } | { endOfTurnOf: 0 | 1 }): void {
  state.modifiers = state.modifiers.filter((m) => {
    if (ending === "endOfTurn") return m.expires.until !== "endOfTurn";
    if ("startOfTurnOf" in ending) return !(m.expires.until === "startOfTurn" && m.expires.player === ending.startOfTurnOf);
    return !(m.expires.until === "endOfTurnOf" && m.expires.player === ending.endOfTurnOf);
  });
}

/** Who is asking: the ability's controller and its own card. Sides in filters are relative to this. */
export interface FilterSubject { controller: 0 | 1; sourceUid: number }

/** Does `card` (owned by `owner`) match the filter? `defaultTypes` applies when the filter names no types. */
export function matchesCard(
  state: GameState, f: CardFilter, card: CardInstance, owner: 0 | 1, who: FilterSubject, defaultTypes?: CardType[],
): boolean {
  const def = getCard(card.defId);
  if (f.self && card.uid !== who.sourceUid) return false;
  if (f.other && card.uid === who.sourceUid) return false;
  if (f.side === "own" && owner !== who.controller) return false;
  if (f.side === "opposing" && owner === who.controller) return false;
  const types = f.types ?? defaultTypes;
  if (types && !types.includes(def.type)) return false;
  if (f.names && !f.names.includes(def.name)) return false;
  if (f.classifications && !f.classifications.some((k) => def.classifications.includes(k))) return false;
  if (f.damaged && card.damage === 0) return false;
  if (f.undamaged && card.damage > 0) return false;
  if (f.challengedThisTurn && !state.turnLog.some((e) => e.kind === "challenged" && e.target === card.uid)) return false;
  if (f.maxStrength !== undefined && stat(state, card, "strength", false) > f.maxStrength) return false;
  if (f.exerted !== undefined && card.exerted !== f.exerted) return false;
  if (f.minStrength !== undefined && stat(state, card, "strength", false) < f.minStrength) return false;
  if (f.minWillpower !== undefined && stat(state, card, "willpower", false) < f.minWillpower) return false;
  if (f.maxCost !== undefined && stat(state, card, "cost", false) > f.maxCost) return false;
  if (f.hasCardUnder && !(card.under && card.under.length > 0)) return false;
  if (f.atSource && card.atLocation !== who.sourceUid) return false;
  if (f.hasKeyword && !keywordsOf(state, card, false).some((k) => k.kind === f.hasKeyword)) return false;
  return true;
}

/** Does this event match the pattern, for an ability controlled by `controller` on card `sourceUid`? */
export function eventMatches(state: GameState, f: EventFilter, ev: GameEvent, controller: 0 | 1, sourceUid: number): boolean {
  if (ev.kind !== f.event) return false;
  if (f.leftTo && ev.to !== f.leftTo) return false;
  if (f.ontoSource && ev.onto !== sourceUid) return false;
  if (f.inChallenge && !ev.inChallenge) return false;
  if (f.maxPaid !== undefined && (ev.paid === undefined || ev.paid > f.maxPaid)) return false;
  if (f.turn === "own" && state.active !== controller) return false;
  if (f.turn === "opposing" && state.active === controller) return false;
  const who = { controller, sourceUid };
  if (f.banisher) {
    const b = ev.by;
    if (!b) return false;
    const rec = findCard(state, b.uid)?.card ?? { uid: b.uid, defId: b.defId, exerted: false, damage: 0, dry: true, atLocation: null };
    if (!matchesCard(state, f.banisher, rec, b.player, who)) return false;
  }
  // An action that has been played is in no zone, so fall back to what the event recorded.
  const card = findCard(state, ev.uid)?.card ?? { uid: ev.uid, defId: ev.defId, exerted: false, damage: 0, dry: true, atLocation: null };
  if (!matchesCard(state, f.subject, card, ev.player, who)) return false;
  if (f.defender) {
    const d = ev.target === undefined ? undefined : findCard(state, ev.target);
    if (!d || !matchesCard(state, f.defender, d.card, d.p, who)) return false;
  }
  return true;
}

/** Evaluate an "if" against this turn's log or the board. */
export function conditionHolds(state: GameState, c: Condition, player: 0 | 1, sourceUid: number, last?: number[]): boolean {
  switch (c.kind) {
    case "previousNamed": {
      const f = last?.[0] === undefined ? undefined : findCard(state, last[0]);
      return !!f && c.names.includes(getCard(f.card.defId).name);
    }
    case "eventThisTurn":
      return state.turnLog.filter((e) => eventMatches(state, c.event, e, player, sourceUid)).length >= (c.min ?? 1);
    case "all":
      return c.of.every((x) => conditionHolds(state, x, player, sourceUid, last));
    case "opponentMoreLore":
      return state.players[other(player)].lore > state.players[player].lore;
    case "sourceShifted": {
      const src = findCard(state, sourceUid)?.card;
      return !!src?.under && src.under.length > 0;
    }
    case "sourceExerted":
      return !!findCard(state, sourceUid)?.card.exerted;
    case "exists": {
      const who = { controller: player, sourceUid };
      let n = 0;
      for (const p of [0, 1] as const) {
        for (const card of state.players[p].play) if (matchesCard(state, c.filter, card, p, who, ["Character"])) n++;
      }
      return c.exactly !== undefined ? n === c.exactly : n >= (c.min ?? 1);
    }
    case "not":
      return !conditionHolds(state, c.of, player, sourceUid, last);
    case "handSize": {
      const n = state.players[c.side === "own" ? player : other(player)].hand.length;
      return n >= (c.min ?? 0) && n <= (c.max ?? Infinity);
    }
    case "sourceStat": {
      const src = findCard(state, sourceUid)?.card;
      return !!src && stat(state, src, c.stat, false) >= c.min;
    }
    case "sourceDamaged": {
      const src = findCard(state, sourceUid)?.card;
      return !!src && (src.damage > 0) === c.damaged;
    }
    case "moreCardsInHand":
      return state.players[player].hand.length > state.players[other(player)].hand.length;
    case "inDiscard":
      return state.players[player].discard.filter((x) => c.types.includes(getCard(x.defId).type)).length >= (c.min ?? 1);
    case "turn":
      return (c.whose === "own") === (state.active === player);
    case "milled": {
      const m = state.frames[state.frames.length - 1]?.milled;
      return m !== undefined && c.types.includes(m);
    }
  }
}

/** Extra ink paid each time this character quests or challenges (e.g. RC's Low Batteries). */
export function actionCost(state: GameState, card: CardInstance, action: "quest" | "challenge"): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "actionCost" && m.action === action) n += m.ink;
  return n;
}
