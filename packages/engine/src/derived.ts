/**
 * Derived card values: printed value + timed modifiers + static abilities.
 * Never read `def.strength` etc. directly for game decisions; use these.
 */
import { getCard } from "./registry";
import { findCard, locate, other } from "./util";
import type {
  CardInstance, Condition, Expiry, FlagName, GameState, Keyword, Mod, StatName, StaticEffect,
} from "./types";

const isChar = (c: CardInstance): boolean => getCard(c.defId).type === "Character";

/** `statics: false` skips static abilities (used inside conditions so they cannot recurse). */
function modsFor(state: GameState, card: CardInstance, statics: boolean): Mod[] {
  const out: Mod[] = [];
  for (const m of state.modifiers) if (m.uid === card.uid) out.push(m.mod);
  const here = locate(state, card.uid);
  if (!statics || !here || !isChar(card)) return out;
  const name = getCard(card.defId).name;
  for (const p of [0, 1] as const) {
    for (const src of state.players[p].play) {
      for (const ab of getCard(src.defId).abilities) {
        if (ab.trigger.kind !== "Static") continue;
        for (const se of ab.statics ?? []) {
          if (!staticApplies(se, p, src, here.p, card, name)) continue;
          if (se.when && !conditionHolds(state, se.when, p, src.uid)) continue;
          out.push(se.mod);
        }
      }
    }
  }
  return out;
}

function staticApplies(se: StaticEffect, srcOwner: 0 | 1, src: CardInstance, cardOwner: 0 | 1, card: CardInstance, name: string): boolean {
  const { scope, names } = se.to;
  if (names && !names.includes(name)) return false;
  switch (scope) {
    case "self": return card.uid === src.uid;
    case "own": return cardOwner === srcOwner;
    case "opposing": return cardOwner !== srcOwner;
    case "any": return true;
  }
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

/** Ink cost to play: printed, timed modifiers, and the card's own static reductions. */
export function cost(state: GameState, player: 0 | 1, card: CardInstance): number {
  let v = getCard(card.defId).cost;
  for (const m of state.modifiers) if (m.uid === card.uid && m.mod.kind === "stat" && m.mod.stat === "cost") v += m.mod.amount;
  for (const ab of getCard(card.defId).abilities) {
    if (ab.trigger.kind !== "Static") continue;
    for (const se of ab.statics ?? []) {
      if (se.to.scope !== "self" || se.mod.kind !== "stat" || se.mod.stat !== "cost") continue;
      if (!se.when || conditionHolds(state, se.when, player, card.uid)) v += se.mod.amount;
    }
  }
  return Math.max(0, v);
}

export function keywordsOf(state: GameState, card: CardInstance): Keyword[] {
  const out = [...getCard(card.defId).keywords];
  for (const m of modsFor(state, card, true)) if (m.kind === "keyword") out.push(m.keyword);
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

/** Evaluate an "if" against this turn's log or the board. */
export function conditionHolds(state: GameState, c: Condition, player: 0 | 1, sourceUid: number): boolean {
  if (c.kind === "eventThisTurn") {
    return state.turnLog.some((e) =>
      e.kind === c.event &&
      (c.who === "any" || (c.who === "self" ? e.player === player : e.player !== player)) &&
      (c.cardType === undefined || e.cardType === c.cardType) &&
      (!c.excludeSource || e.uid !== sourceUid));
  }
  if (c.kind === "sourceExerted") return !!findCard(state, sourceUid)?.card.exerted;
  const side = c.who === "own" ? player : other(player);
  return state.players[side].play.some((card) => {
    const def = getCard(card.defId);
    if (def.type !== "Character") return false;
    if (c.excludeSource && card.uid === sourceUid) return false;
    if (c.names && !c.names.includes(def.name)) return false;
    if (c.classifications && !c.classifications.some((k) => def.classifications.includes(k))) return false;
    if (c.damaged && card.damage === 0) return false;
    if (c.minWillpower !== undefined && stat(state, card, "willpower", false) < c.minWillpower) return false;
    return true;
  });
}

/** Extra ink paid each time this character quests or challenges (e.g. RC's Low Batteries). */
export function actionCost(state: GameState, card: CardInstance, action: "quest" | "challenge"): number {
  let n = 0;
  for (const m of modsFor(state, card, true)) if (m.kind === "actionCost" && m.action === action) n += m.ink;
  return n;
}
