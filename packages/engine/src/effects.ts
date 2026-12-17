import { banishCard, banishIfDead, draw, gainLore, locate } from "./game";
import { registerEffect } from "./registry";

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
