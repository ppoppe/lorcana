import { banishCard, dealDamage, draw, gainLore, moveCard } from "./game";
import { getCard, registerEffect } from "./registry";
import { addModifier, strength } from "./derived";
import { findCard, locate } from "./util";

/** Built-in effect library. Params are typed per effect id in EffectParamsMap. */
registerEffect("draw", (s, c) => draw(s, c.player, c.params.n));
registerEffect("gainLore", (s, c) => gainLore(s, c.player, c.params.n));
registerEffect("damage", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) dealDamage(s, t.card, c.params.n); }
});
registerEffect("heal", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) t.card.damage = Math.max(0, t.card.damage - c.params.n); }
});
registerEffect("banish", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) banishCard(s, t.p, t.card); }
});
registerEffect("ready", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) t.card.exerted = false; }
});
registerEffect("discard", (s, c) => {
  for (const uid of c.targets) if (findCard(s, uid)?.zone === "hand") moveCard(s, uid, "discard");
});
/** Return the source card from the discard to its owner's hand ("return this card to your hand"). */
registerEffect("returnToHand", (s, c) => {
  if (findCard(s, c.sourceUid)?.zone === "discard") moveCard(s, c.sourceUid, "hand");
});

/** One effect for every timed modifier: stats, granted keywords, restrictions, extra costs. */
registerEffect("addMod", (s, c) => {
  const expires = c.params.until === "nextTurn" ? { until: "startOfTurn" as const, player: c.player } : { until: "endOfTurn" as const };
  for (const uid of c.targets) addModifier(s, uid, c.sourceUid, c.params.mod, expires);
});

/** Support: add the source character's strength to the chosen character's strength this turn. */
registerEffect("supportBoost", (s, c) => {
  const src = locate(s, c.sourceUid);
  if (!src) return;
  const amount = strength(s, src.card);
  for (const uid of c.targets) addModifier(s, uid, c.sourceUid, { kind: "stat", stat: "strength", amount }, { until: "endOfTurn" });
});

/**
 * Look at the top n cards of your deck; you may take a Toy-style classified character
 * (params.classification) or a location named params.orLocationNamed; rest go to the bottom.
 * With nothing eligible there is no decision, so the cards just rotate to the bottom.
 */
registerEffect("lookTopPick", (s, c) => {
  const pl = s.players[c.player];
  const n = Math.min(c.params.n, pl.deck.length);
  const cls = c.params.classification ?? "";
  const loc = c.params.orLocationNamed ?? "";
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
