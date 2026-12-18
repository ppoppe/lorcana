import { banishCard, banishIfDead, draw, gainLore } from "./game";
import { getCard, registerEffect } from "./registry";
import { addModifier, strength } from "./derived";
import { findCard, locate } from "./util";
import type { Expiry } from "./types";

const num = (v: unknown, d = 1): number => (typeof v === "number" ? v : d);

/** Built-in effect library referenced by AbilityDef.effectId. */
registerEffect("draw", (s, c) => draw(s, c.player, num(c.params.n)));
registerEffect("gainLore", (s, c) => gainLore(s, c.player, num(c.params.n)));
registerEffect("damage", (s, c) => {
  const t = c.targetUid === undefined ? undefined : locate(s, c.targetUid);
  if (!t) return;
  t.card.damage += num(c.params.n);
  banishIfDead(s, t.p, t.card);
});
registerEffect("heal", (s, c) => {
  const t = c.targetUid === undefined ? undefined : locate(s, c.targetUid);
  if (t) t.card.damage = Math.max(0, t.card.damage - num(c.params.n));
});
registerEffect("banish", (s, c) => {
  const t = c.targetUid === undefined ? undefined : locate(s, c.targetUid);
  if (t) banishCard(s, t.p, t.card);
});

/**
 * Look at the top n cards of your deck; you may take a Toy-style classified character
 * (params.classification) or a location named params.orLocationNamed; rest go to the bottom.
 * With nothing eligible there is no decision, so the cards just rotate to the bottom.
 */
registerEffect("lookTopPick", (s, c) => {
  const pl = s.players[c.player];
  const n = Math.min(num(c.params.n), pl.deck.length);
  const cls = typeof c.params.classification === "string" ? c.params.classification : "";
  const loc = typeof c.params.orLocationNamed === "string" ? c.params.orLocationNamed : "";
  const options = pl.deck.slice(0, n).filter((card) => {
    const d = getCard(card.defId);
    return (d.type === "Character" && cls !== "" && d.classifications.includes(cls)) ||
      (d.type === "Location" && loc !== "" && d.name === loc);
  }).map((card) => card.uid);
  if (options.length === 0) {
    pl.deck.push(...pl.deck.splice(0, n));
    return;
  }
  s.pending = { kind: "pickFromTop", player: c.player, sourceUid: c.sourceUid, n, options };
});

/** Support: add the source character's strength to the chosen character's strength this turn. */
registerEffect("supportBoost", (s, c) => {
  const src = locate(s, c.sourceUid);
  if (src && c.targetUid !== undefined) {
    addModifier(s, c.targetUid, c.sourceUid, { kind: "stat", stat: "strength", amount: strength(s, src.card) }, { until: "endOfTurn" });
  }
});

const expiry = (c: { player: 0 | 1; params: Record<string, number | string | boolean> }): Expiry =>
  c.params.until === "nextTurn" ? { until: "startOfTurn", player: c.player } : { until: "endOfTurn" };

/** params: stat, amount, until ("endOfTurn" default | "nextTurn" = start of the controller's next turn). */
registerEffect("modStat", (s, c) => {
  const stat = c.params.stat;
  if (c.targetUid === undefined || (stat !== "strength" && stat !== "willpower" && stat !== "lore" && stat !== "cost")) return;
  addModifier(s, c.targetUid, c.sourceUid, { kind: "stat", stat, amount: num(c.params.amount) }, expiry(c));
});

/** params: flag ("cantQuest" | "cantChallenge"), until. */
registerEffect("modFlag", (s, c) => {
  const flag = c.params.flag;
  if (c.targetUid === undefined || (flag !== "cantQuest" && flag !== "cantChallenge")) return;
  addModifier(s, c.targetUid, c.sourceUid, { kind: "flag", flag }, expiry(c));
});

registerEffect("ready", (s, c) => {
  const t = c.targetUid === undefined ? undefined : locate(s, c.targetUid);
  if (t) t.card.exerted = false;
});

/** Discard the chosen card from a hand. */
registerEffect("discard", (s, c) => {
  const f = c.targetUid === undefined ? undefined : findCard(s, c.targetUid);
  if (!f || f.zone !== "hand") return;
  const pl = s.players[f.p];
  pl.hand = pl.hand.filter((x) => x.uid !== f.card.uid);
  pl.discard.push(f.card);
});

/** Return the source card from the discard to its owner's hand ("return this card to your hand"). */
registerEffect("returnToHand", (s, c) => {
  const f = findCard(s, c.sourceUid);
  if (!f || f.zone !== "discard") return;
  const pl = s.players[f.p];
  pl.discard = pl.discard.filter((x) => x.uid !== f.card.uid);
  pl.hand.push(f.card);
});
