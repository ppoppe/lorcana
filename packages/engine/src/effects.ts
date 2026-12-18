import { emit } from "./resolver";
import { nextFloat, shuffle } from "./rng";
import { banishCard, dealDamage, draw, gainLore, moveCard, playCard } from "./game";
import { other as otherPlayer } from "./util";
import { getCard, registerEffect } from "./registry";
import { addModifier, hasFlag, matchesCard, strength } from "./derived";
import { findCard, locate, other } from "./util";
import type { Expiry } from "./types";

/** Built-in effect library. Params are typed per effect id in EffectParamsMap. */
registerEffect("draw", (s, c) => draw(s, c.player, c.params.n));
registerEffect("gainLore", (s, c) => gainLore(s, c.player, c.params.n));
registerEffect("damage", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) dealDamage(s, t.card, c.params.n); }
});
registerEffect("heal", (s, c) => {
  for (const uid of c.targets) {
    const t = locate(s, uid);
    if (!t) continue;
    const had = t.card.damage;
    t.card.damage = Math.max(0, had - c.params.n);
    if (had > t.card.damage) emit(s, { kind: "healed", player: t.p, uid, defId: t.card.defId, cardType: getCard(t.card.defId).type }, t.card);
  }
});
registerEffect("banish", (s, c) => {
  for (const uid of c.targets) { const t = locate(s, uid); if (t) banishCard(s, t.p, t.card); }
});
registerEffect("ready", (s, c) => {
  for (const uid of c.targets) {
    const t = locate(s, uid);
    if (!t) continue;
    const was = t.card.exerted;
    t.card.exerted = false;
    if (was) emit(s, { kind: "readied", player: t.p, uid, defId: t.card.defId, cardType: getCard(t.card.defId).type }, t.card);
  }
});
registerEffect("discard", (s, c) => {
  for (const uid of c.targets) {
    const f = findCard(s, uid);
    if (f?.zone !== "hand") continue;
    if (s.players[f.p].play.some((x) => hasFlag(s, x, "noDiscard"))) continue; // Kronk - Laid Back
    moveCard(s, uid, "discard");
    emit(s, { kind: "discarded", player: f.p, uid, defId: f.card.defId, cardType: getCard(f.card.defId).type }, f.card);
  }
});
registerEffect("returnFromDiscard", (s, c) => {
  for (const uid of c.targets) {
    const f = findCard(s, uid);
    if (f?.zone !== "discard") continue;
    moveCard(s, uid, "hand");
    emit(s, { kind: "returned", player: f.p, uid, defId: f.card.defId, cardType: getCard(f.card.defId).type }, f.card);
  }
});
/** Return the source card from the discard to its owner's hand ("return this card to your hand"). */
registerEffect("returnToHand", (s, c) => {
  if (findCard(s, c.sourceUid)?.zone === "discard") moveCard(s, c.sourceUid, "hand");
});

/** One effect for every timed modifier: stats, granted keywords, restrictions, extra costs. */
registerEffect("addMod", (s, c) => {
  for (const uid of c.targets) {
    const owner = locate(s, uid)?.p ?? c.player;
    const expires: Expiry = c.params.until === "nextTurn" ? { until: "startOfTurn", player: c.player }
      : c.params.until === "theirNextTurn" ? { until: "endOfTurnOf", player: owner }
      : { until: "endOfTurn" };
    addModifier(s, uid, c.sourceUid, c.params.mod, expires);
  }
});

/** Support: add the source character's strength to the chosen character's strength this turn. */
registerEffect("supportBoost", (s, c) => {
  const src = locate(s, c.sourceUid);
  if (!src) return;
  const amount = strength(s, src.card);
  for (const uid of c.targets) addModifier(s, uid, c.sourceUid, { kind: "stat", stat: "strength", amount }, { until: "endOfTurn" });
});

/**
 * Look at the top n cards of your deck; you may take one matching any of `take`; the rest go to the bottom.
 * With nothing eligible there is no decision, so the cards just rotate to the bottom.
 */
registerEffect("lookTopPick", (s, c) => {
  const owner = c.params.deck === "opponent" ? otherPlayer(c.player) : c.player;
  const pl = s.players[owner];
  const n = Math.min(c.params.n, pl.deck.length);
  const who = { controller: c.player, sourceUid: c.sourceUid };
  const filters = c.params.groups ?? c.params.take;
  const options = pl.deck.slice(0, n)
    .filter((card) => filters.some((f) => matchesCard(s, f, card, owner, who)))
    .map((card) => card.uid);
  const rest = c.params.rest ?? "bottom";
  if (options.length === 0) {
    if (rest === "bottom") pl.deck.push(...pl.deck.splice(0, n));
    else if (rest === "shuffle") shuffle(pl.deck, s);
    return;
  }
  s.pending = {
    kind: "pickFromTop", player: c.player, sourceUid: c.sourceUid, n, options, rest,
    ...(owner !== c.player ? { deckOwner: owner } : {}), ...(c.params.to ? { to: c.params.to } : {}), ...(c.params.groups ? { slots: c.params.groups } : {}),
  };
});
registerEffect("nameReveal", (s, c) => {
  const seen = new Set<string>();
  const options = s.players[c.player].deck.filter((x) => !seen.has(x.defId) && seen.add(x.defId)).map((x) => x.uid);
  if (options.length) s.pending = { kind: "nameCard", player: c.player, sourceUid: c.sourceUid, options };
});
registerEffect("revealHand", (s, c) => { s.pending = { kind: "reveal", player: c.player, sourceUid: c.sourceUid, target: otherPlayer(c.player) }; });
registerEffect("discardToBottom", (s, c) => { for (const uid of c.targets) if (findCard(s, uid)?.zone === "discard") moveCard(s, uid, "deck", "bottom"); });
registerEffect("millDeck", (s, c) => {
  const p = c.params.who === "self" ? c.player : otherPlayer(c.player);
  for (let i = 0; i < c.params.n; i++) { const top = s.players[p].deck[0]; if (top) moveCard(s, top.uid, "discard"); }
});
registerEffect("drawOpponent", (s, c) => draw(s, otherPlayer(c.player), c.params.n));
/** Ink Geyser: everyone exerts their whole inkwell, then anyone with more than 3 inkwell cards returns random ones to hand until 3 remain. */
registerEffect("inkGeyser", (s) => {
  for (const p of [0, 1] as const) {
    const pl = s.players[p];
    for (const i of pl.inkwell) i.exerted = true;
    while (pl.inkwell.length > 3) {
      const pick = pl.inkwell[Math.floor(nextFloat(s) * pl.inkwell.length)] as (typeof pl.inkwell)[number];
      moveCard(s, pick.uid, "hand");
    }
  }
});

registerEffect("exert", (s, c) => {
  for (const uid of c.targets) {
    const t = locate(s, uid);
    if (!t) continue;
    const was = t.card.exerted;
    t.card.exerted = true;
    if (!was) emit(s, { kind: "exerted", player: t.p, uid, defId: t.card.defId, cardType: getCard(t.card.defId).type }, t.card);
  }
});

/** "Each opponent loses N lore." */
registerEffect("loseLore", (s, c) => {
  const opp = s.players[other(c.player)];
  opp.lore = Math.max(0, opp.lore - c.params.n);
});

/** Put the top card of your deck into your discard and remember its type for "milled" conditions. */
registerEffect("mill", (s, c) => {
  const top = s.players[c.player].deck[0];
  const frame = s.frames[s.frames.length - 1];
  if (!top || !frame) return;
  moveCard(s, top.uid, "discard");
  frame.milled = getCard(top.defId).type;
});

registerEffect("discardToDeck", (s, c) => {
  for (const uid of c.targets) if (findCard(s, uid)?.zone === "discard") moveCard(s, uid, "deck", "top");
});

/** "You pay 1 less for the next character you play this turn." Ends with the turn or when used. */
registerEffect("discountNext", (s, c) => {
  s.playDiscounts.push({ player: c.player, ink: c.params.ink, types: c.params.types, sourceUid: c.sourceUid, ...(c.params.classification ? { classification: c.params.classification } : {}) });
});

registerEffect("bounce", (s, c) => {
  for (const uid of c.targets) {
    const t = locate(s, uid);
    if (!t) continue;
    const isClass = !c.params.draw?.ifClass || getCard(t.card.defId).classifications.includes(c.params.draw.ifClass);
    moveCard(s, uid, "hand");
    const d = c.params.draw;
    if (d && isClass) draw(s, d.who === "owner" ? t.p : c.player, d.n);
  }
});

/** "Play a card for free": nothing is paid. With `rush`, a character can challenge the turn it is played. */
registerEffect("playFree", (s, c) => {
  for (const uid of c.targets) {
    if (findCard(s, uid)?.zone !== "hand" && findCard(s, uid)?.zone !== "inkwell") continue;
    if (findCard(s, uid)?.zone === "inkwell") moveCard(s, uid, "hand"); // Pongo: from the inkwell
    playCard(s, findCard(s, uid)?.p ?? c.player, uid, false, 0); // each player plays their own card (Hercules)
    if (c.params.rush) addModifier(s, uid, c.sourceUid, { kind: "keyword", keyword: { kind: "Rush" } }, { until: "endOfTurn" });
    if (c.params.banishAtEnd) addModifier(s, uid, c.sourceUid, { kind: "flag", flag: "banishAtEnd" }, { until: "endOfTurn" });
  }
});

registerEffect("drawAll", (s, c) => { draw(s, c.player, c.params.n); draw(s, otherPlayer(c.player), c.params.n); });

const intoInkwell = (s: Parameters<typeof moveCard>[0], uid: number, exerted: boolean): void => {
  const f = findCard(s, uid);
  if (!f || f.zone === "inkwell") return;
  const moved = moveCard(s, uid, "inkwell");
  if (!moved) return;
  const placed = s.players[f.p].inkwell.find((x) => x.uid === uid);
  if (placed) placed.exerted = exerted;
  emit(s, { kind: "inked", player: f.p, uid, defId: moved.defId, cardType: getCard(moved.defId).type }, moved);
};
registerEffect("toInkwell", (s, c) => { for (const uid of c.targets) intoInkwell(s, uid, !!c.params.exerted); });
registerEffect("topToInkwell", (s, c) => {
  const top = s.players[c.player].deck[0];
  if (top) intoInkwell(s, top.uid, !!c.params.exerted);
});
registerEffect("revealPlay", (s, c) => {
  const top = s.players[c.player].deck[0];
  if (!top || !c.params.types.includes(getCard(top.defId).type)) return;
  moveCard(s, top.uid, "hand");
  playCard(s, c.player, top.uid, !!c.params.exerted, 0);
});

registerEffect("drawTargetOwner", (s, c) => {
  const f = c.targets[0] === undefined ? undefined : findCard(s, c.targets[0]);
  if (f) draw(s, f.p, c.params.n);
});
registerEffect("discardRandom", (s, c) => {
  const p = c.params.who === "opponent" ? otherPlayer(c.player) : c.targets[0] === undefined ? undefined : findCard(s, c.targets[0])?.p;
  if (p === undefined) return;
  const hand = s.players[p].hand;
  if (hand.length === 0 || s.players[p].play.some((x) => hasFlag(s, x, "noDiscard"))) return;
  const pick = hand[Math.floor(nextFloat(s) * hand.length)] as (typeof hand)[number];
  moveCard(s, pick.uid, "discard");
  emit(s, { kind: "discarded", player: p, uid: pick.uid, defId: pick.defId, cardType: getCard(pick.defId).type }, pick);
});
registerEffect("shuffleIntoDeck", (s, c) => {
  for (const uid of c.targets) {
    const f = findCard(s, uid);
    if (!f) continue;
    moveCard(s, uid, "deck", "bottom");
    shuffle(s.players[f.p].deck, s);
  }
});
registerEffect("lookTopKeep", (s, c) => {
  const top = s.players[c.player].deck[0];
  if (top) s.pending = { kind: "pickFromTop", player: c.player, sourceUid: c.sourceUid, n: 1, options: [top.uid], keep: true };
});
