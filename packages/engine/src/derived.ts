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
export function abilitiesOf(state: GameState, card: CardInstance): AbilityDef[] {
  const out = getCard(card.defId).abilities;
  return keywordsOf(state, card, false).some((k) => k.kind === "Support") ? [...out, SUPPORT] : out;
}

/** `statics: false` skips static abilities (used inside conditions so they cannot recurse). */
function modsFor(state: GameState, card: CardInstance, statics: boolean): Mod[] {
  const out: Mod[] = [];
  for (const m of state.modifiers) if (m.uid === card.uid) out.push(m.mod);
  const here = findCard(state, card.uid);
  if (!statics || !here) return out;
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
  for (const m of modsFor(state, card, statics)) if (m.kind === "stat" && m.stat === which) v += m.amount;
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
  for (const m of modsFor(state, card, true)) if (m.kind === "discount") v -= m.ink;
  return Math.max(0, v);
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

export function addModifier(state: GameState, uid: number, sourceUid: number, mod: Mod, expires: Expiry): void {
  state.modifiers.push({ id: state.nextUid++, uid, sourceUid, mod, expires });
}

export function expireModifiers(state: GameState, ending: "endOfTurn" | { startOfTurnOf: 0 | 1 }): void {
  state.modifiers = state.modifiers.filter((m) =>
    ending === "endOfTurn"
      ? m.expires.until !== "endOfTurn"
      : !(m.expires.until === "startOfTurn" && m.expires.player === ending.startOfTurnOf));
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
  if (f.exerted !== undefined && card.exerted !== f.exerted) return false;
  if (f.minWillpower !== undefined && stat(state, card, "willpower", false) < f.minWillpower) return false;
  if (f.maxCost !== undefined && stat(state, card, "cost", false) > f.maxCost) return false;
  if (f.hasKeyword && !keywordsOf(state, card, false).some((k) => k.kind === f.hasKeyword)) return false;
  return true;
}

/** Does this event match the pattern, for an ability controlled by `controller` on card `sourceUid`? */
export function eventMatches(state: GameState, f: EventFilter, ev: GameEvent, controller: 0 | 1, sourceUid: number): boolean {
  if (ev.kind !== f.event) return false;
  if (f.inChallenge && !ev.inChallenge) return false;
  const who = { controller, sourceUid };
  const subject = findCard(state, ev.uid);
  if (!subject || !matchesCard(state, f.subject, subject.card, ev.player, who)) return false;
  if (f.defender) {
    const d = ev.target === undefined ? undefined : findCard(state, ev.target);
    if (!d || !matchesCard(state, f.defender, d.card, d.p, who)) return false;
  }
  return true;
}

/** Evaluate an "if" against this turn's log or the board. */
export function conditionHolds(state: GameState, c: Condition, player: 0 | 1, sourceUid: number): boolean {
  switch (c.kind) {
    case "eventThisTurn":
      return state.turnLog.some((e) => eventMatches(state, c.event, e, player, sourceUid));
    case "sourceExerted":
      return !!findCard(state, sourceUid)?.card.exerted;
    case "exists": {
      const who = { controller: player, sourceUid };
      return ([0, 1] as const).some((p) =>
        state.players[p].play.some((card) => matchesCard(state, c.filter, card, p, who, ["Character"])));
    }
  }
}

/** Extra ink paid each time this character quests or challenges (e.g. RC's Low Batteries). */
export function actionCost(state: GameState, card: CardInstance, action: "quest" | "challenge"): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "actionCost" && m.action === action) n += m.ink;
  return n;
}
