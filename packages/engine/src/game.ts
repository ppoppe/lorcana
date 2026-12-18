import { getCard } from "./registry";
import { advance, answerPending, emit, queueTurnTriggers, startAbility, startAction } from "./resolver";
import { shuffle } from "./rng";
import { abilitiesOf, actionCost, challengeResist, defendBonus, cost, expireModifiers, getKeyword, hasFlag, hasKeyword, lore, matchingDiscounts, playDiscount, playPrice, shiftDiscount, strength, willpower } from "./derived";
import { findCard, findKeyword, other } from "./util";
import type {
  Action, CardDefinition, CardInstance, GameEvent, GameState, PendingChoice, PlayerState,
} from "./types";

export const LORE_TO_WIN = 20;
/** Lore a player needs to win: 25 while an opponent has a card that raises it (Donald Duck - Flustered Sorcerer). */
export function loreToWin(state: GameState, p: 0 | 1): number {
  return state.players[other(p)].play.some((c) => hasFlag(state, c, "raisesLoreToWin")) ? 25 : LORE_TO_WIN;
}
export const HAND_SIZE = 7;

function newPlayer(): PlayerState {
  return {
    deck: [], hand: [], play: [], inkwell: [], discard: [],
    lore: 0, inkedThisTurn: false, mulliganDone: false,
  };
}

export function createGame(
  decks: [string[], string[]],
  seed: number,
  first: 0 | 1 = 0,
): GameState {
  const state: GameState = {
    turn: 1, active: first, phase: "mulligan",
    players: [newPlayer(), newPlayer()],
    nextUid: 1, rngState: seed >>> 0, winner: null,
    pending: null, frames: [], modifiers: [], turnLog: [], bag: [], bagPlayer: null, playDiscounts: [], usedOnce: [], passing: false,
  };
  for (const p of [0, 1] as const) {
    const pl = state.players[p];
    for (const defId of decks[p]) {
      getCard(defId); // fail fast on unknown ids
      pl.deck.push({ uid: state.nextUid++, defId, exerted: false, damage: 0, dry: true, atLocation: null });
    }
    shuffle(pl.deck, state);
    draw(state, p, HAND_SIZE);
  }
  return state;
}

/** Drawing from an empty deck loses the game. */
export function draw(state: GameState, p: 0 | 1, n: number): void {
  const pl = state.players[p];
  for (let i = 0; i < n; i++) {
    const c = pl.deck.shift();
    if (!c) return endGame(state, other(p));
    pl.hand.push(c);
  }
}

function endGame(state: GameState, winner: 0 | 1): void {
  if (state.phase === "gameOver") return;
  state.phase = "gameOver";
  state.winner = winner;
}

export function gainLore(state: GameState, p: 0 | 1, n: number): void {
  const pl = state.players[p];
  pl.lore += n;
  if (pl.lore >= loreToWin(state, p)) endGame(state, p);
}

/** Ready -> Set -> Draw. */
function startTurn(state: GameState, skipDraw: boolean): void {
  const p = state.active;
  const pl = state.players[p];
  expireModifiers(state, { startOfTurnOf: p }); // "until the start of your next turn" ends
  const readied: CardInstance[] = [];
  for (const c of pl.play) { // Ready + Set (ink dries)
    if (c.exerted && !hasFlag(state, c, "cantReady")) { c.exerted = false; readied.push(c); }
    c.dry = true;
  }
  for (const c of readied) emit(state, { kind: "readied", player: p, uid: c.uid, defId: c.defId, cardType: getCard(c.defId).type }, c);
  for (const c of pl.inkwell) c.exerted = false;
  pl.inkedThisTurn = false;
  for (const c of pl.play) { // Set: locations gain lore
    if (getCard(c.defId).type === "Location") gainLore(state, p, lore(state, c)); // Set: derived lore
  }
  if (!skipDraw && state.phase !== "gameOver") draw(state, p, 1);
  queueTurnTriggers(state, p, "StartOfTurn");
}

/** The turn actually changes hands (after end-of-turn triggers have resolved). */
export function finishTurn(state: GameState): void {
  const p = state.active;
  state.passing = false;
  for (const m of state.modifiers.filter((x) => x.mod.kind === "flag" && x.mod.flag === "banishAtEnd")) { // "at the end of the turn, banish them"
    const f = findCard(state, m.uid);
    if (f?.zone === "play") banishCard(state, f.p, f.card);
  }
  expireModifiers(state, "endOfTurn"); // "this turn" effects end
  expireModifiers(state, { endOfTurnOf: p }); // "during their next turn" effects end
  state.turnLog = [];
  state.playDiscounts = [];
  state.usedOnce = [];
  state.active = other(p);
  state.turn += 1;
  startTurn(state, false);
}

/** Who must act now (mulligan order: starting player first). */
export function actingPlayer(state: GameState): 0 | 1 {
  if (state.pending) return state.pending.player;
  if (state.phase === "mulligan") {
    return state.players[state.active].mulliganDone ? other(state.active) : state.active;
  }
  return state.active;
}

function readyInk(pl: PlayerState): number {
  return pl.inkwell.filter((c) => !c.exerted).length;
}

function find(list: CardInstance[], uid: number): CardInstance | undefined {
  return list.find((c) => c.uid === uid);
}

const isChar = (c: CardInstance): boolean => getCard(c.defId).type === "Character";
const canEnterExerted = (def: CardDefinition): boolean =>
  def.type === "Character" && (!!def.mayEnterExerted || !!findKeyword(def, "Bodyguard"));

/** What an action costs: ink to pay and cards to exert. Every action's price goes through this. */
interface Cost { ink: number; exert: number[] }
const FREE: Cost = { ink: 0, exert: [] };

/** Build a cost if it can be paid now: enough ready ink, and each card to exert is ready (dry unless `wetOk`). */
function mkCost(state: GameState, p: 0 | 1, spec: { ink?: number; exert?: number[]; wetOk?: boolean }): Cost | undefined {
  const pl = state.players[p];
  const c: Cost = { ink: spec.ink ?? 0, exert: spec.exert ?? [] };
  if (c.ink > readyInk(pl)) return undefined;
  for (const uid of c.exert) {
    const x = find(pl.play, uid);
    if (!x || x.exerted || (isChar(x) && !x.dry && !spec.wetOk)) return undefined;
  }
  return c;
}

/** Pay `n` ink now (for "you may pay N ink" steps). False, with nothing paid, if the ink isn't there. */
export function payInk(state: GameState, p: 0 | 1, n: number): boolean {
  if (n > readyInk(state.players[p])) return false;
  pay(state, p, { ink: n, exert: [] });
  return true;
}
export const canPayInk = (state: GameState, p: 0 | 1, n: number): boolean => n <= readyInk(state.players[p]);

function pay(state: GameState, p: 0 | 1, cost: Cost): void {
  const pl = state.players[p];
  let left = cost.ink;
  for (const i of pl.inkwell) if (left > 0 && !i.exerted) { i.exerted = true; left--; }
  for (const uid of cost.exert) { const x = find(pl.play, uid); if (x) x.exerted = true; }
}

/**
 * The one legality rule per action: returns what it costs, or undefined when it can't be done now.
 * `legalActions` lists candidates and keeps those that pass; `apply` refuses the rest.
 */
function planAction(state: GameState, p: 0 | 1, a: Action): Cost | undefined {
  const pl = state.players[p];
  const opp = state.players[other(p)];
  switch (a.type) {
    case "INK_CARD": {
      const c = find(pl.hand, a.uid);
      return c && !pl.inkedThisTurn && getCard(c.defId).inkable ? FREE : undefined;
    }
    case "PLAY_CARD": {
      const c = find(pl.hand, a.uid);
      if (!c || (a.exerted && !canEnterExerted(getCard(c.defId)))) return undefined;
      const alt = getCard(c.defId).altPlay;
      if (a.alt) { // play free by exerting / banishing items of yours
        if (!alt || a.exerted || a.shiftOnto !== undefined) return undefined;
        const items = a.alt.map((u) => find(pl.play, u));
        if (new Set(a.alt).size !== a.alt.length || items.some((x) => !x || getCard(x.defId).type !== "Item")) return undefined;
        if (alt.cost === "exertItems") return a.alt.length === alt.count ? mkCost(state, p, { exert: a.alt }) : undefined;
        return a.alt.length === 1 ? FREE : undefined;
      }
      if (a.shiftOnto !== undefined) { // Shift: pay the Shift cost instead, onto your own character with the same name
        const base = find(pl.play, a.shiftOnto);
        const shift = findKeyword(getCard(c.defId), "Shift");
        if (!shift || a.exerted || !base || !isChar(base)) return undefined;
        const bd = getCard(base.defId);
        const fits = shift.variant === "Universal" ? true : shift.variant === "Puppy" ? bd.classifications.includes("Puppy") : bd.name === getCard(c.defId).name;
        if (!fits) return undefined;
        return mkCost(state, p, { ink: Math.max(0, shift.cost - playDiscount(state, c) - shiftDiscount(state, c)) });
      }
      if ((getCard(c.defId).type === "Action" || getCard(c.defId).type === "Song") && state.players[other(p)].play.some((x) => hasFlag(state, x, "opponentsCantPlayActions"))) return undefined;
      return mkCost(state, p, { ink: playPrice(state, c) });
    }
    case "SING_SONG": {
      const song = find(pl.hand, a.songUid);
      const singer = find(pl.play, a.singerUid);
      if (!song || !singer || getCard(song.defId).type !== "Song" || !isChar(singer)) return undefined;
      if (singValue(state, singer) < cost(state, song) || mustQuest(state, p, singer)) return undefined;
      if (state.players[other(p)].play.some((x) => hasFlag(state, x, "opponentsCantSing"))) return undefined;
      if (state.players[0].play.concat(state.players[1].play).some((x) => hasFlag(state, x, "noSinging"))) return undefined; // Gantu
      return mkCost(state, p, { exert: [singer.uid] });
    }
    case "QUEST": {
      const c = find(pl.play, a.uid);
      if (!c || !isChar(c) || hasFlag(state, c, "cantQuest")) return undefined;
      return mkCost(state, p, { ink: actionCost(state, c, "quest"), exert: [c.uid] });
    }
    case "CHALLENGE": {
      const at = find(pl.play, a.attacker);
      const d = find(opp.play, a.defender);
      if (!at || !d || !canChallenge(state, p, at, d) || mustQuest(state, p, at)) return undefined;
      return mkCost(state, p, { ink: actionCost(state, at, "challenge"), exert: [at.uid], wetOk: hasKeyword(state, at, "Rush") });
    }
    case "MOVE_TO_LOCATION": {
      const c = find(pl.play, a.uid);
      const l = find(pl.play, a.locationUid);
      if (!c || !l || !isChar(c) || getCard(l.defId).type !== "Location" || l.uid === c.atLocation) return undefined;
      return mkCost(state, p, { ink: getCard(l.defId).moveCost ?? 0 });
    }
    case "USE_ABILITY": {
      const c = find(pl.play, a.uid);
      const t = c && abilitiesOf(state, c)[a.abilityIndex]?.trigger;
      if (!c || !t || t.kind !== "Activated" || (t.exert && mustQuest(state, p, c))) return undefined;
      return mkCost(state, p, { ink: t.inkCost, exert: t.exert ? [c.uid] : [] });
    }
    case "PASS_TURN":
      return pl.play.some((c) => mustQuest(state, p, c)) ? undefined : FREE;
    default:
      return undefined;
  }
}

/** "Must quest if able": the card has the flag and can still quest, so it may do nothing else, and the turn can't end. */
function mustQuest(state: GameState, p: 0 | 1, c: CardInstance): boolean {
  return isChar(c) && hasFlag(state, c, "mustQuest") && !!planAction(state, p, { type: "QUEST", uid: c.uid });
}

function canChallenge(state: GameState, p: 0 | 1, a: CardInstance, d: CardInstance): boolean {
  const ad = getCard(a.defId);
  if (ad.type !== "Character" || hasFlag(state, a, "cantChallenge")) return false;
  const dd = getCard(d.defId);
  if (dd.type === "Location") return true;
  if (dd.type !== "Character" || hasFlag(state, d, "cantBeChallenged")) return false;
  if (!d.exerted && !hasFlag(state, a, "canChallengeReady")) return false;
  if (a.damage > 0 && hasFlag(state, d, "cantBeChallengedByDamaged")) return false;
  const reach = (x: CardInstance): boolean => !hasKeyword(state, x, "Evasive") || hasKeyword(state, a, "Evasive");
  if (!reach(d)) return false;
  const guarded = state.players[other(p)].play.some((x) => {
    const xd = getCard(x.defId);
    return x.exerted && xd.type === "Character" && hasKeyword(state, x, "Bodyguard") && reach(x);
  });
  return !guarded || hasKeyword(state, d, "Bodyguard");
}

/** Singing: a character can exert to sing a song costing <= its cost (or Singer N). */
function singValue(state: GameState, c: CardInstance): number {
  return Math.max(cost(state, c), getKeyword(state, c, "Singer")?.value ?? 0);
}

function pendingActions(pend: PendingChoice): Action[] {
  switch (pend.kind) {
    case "pickFromTop":
      return [...pend.options.map((uid): Action => ({ type: "RESOLVE_CHOICE", uid })), { type: "RESOLVE_CHOICE" }];
    case "target":
      return pend.options.map((uid): Action => ({ type: "RESOLVE_CHOICE", uid }));
    case "confirm":
      return [{ type: "CONFIRM", accept: true }, { type: "CONFIRM", accept: false }];
    case "reveal":
      return [{ type: "CONFIRM", accept: true }];
    case "nameCard":
      return pend.options.map((uid): Action => ({ type: "RESOLVE_CHOICE", uid }));
    case "order":
      return pend.options.map((entry): Action => ({ type: "ORDER_BAG", entry }));
  }
}

export function legalActions(state: GameState): Action[] {
  if (state.phase === "gameOver") return [];
  if (state.pending) return pendingActions(state.pending);
  const p = actingPlayer(state);
  const pl = state.players[p];
  if (state.phase === "mulligan") {
    return [{ type: "MULLIGAN", uids: [] }, { type: "MULLIGAN", uids: pl.hand.map((c) => c.uid) }];
  }
  const out: Action[] = [];
  const add = (a: Action): void => { if (planAction(state, p, a)) out.push(a); };
  for (const c of pl.hand) {
    const def = getCard(c.defId);
    add({ type: "INK_CARD", uid: c.uid });
    add({ type: "PLAY_CARD", uid: c.uid });
    if (canEnterExerted(def)) add({ type: "PLAY_CARD", uid: c.uid, exerted: true });
    if (def.altPlay) {
      const items = pl.play.filter((x) => getCard(x.defId).type === "Item");
      if (def.altPlay.cost === "banishItem") for (const it of items) add({ type: "PLAY_CARD", uid: c.uid, alt: [it.uid] });
      else add({ type: "PLAY_CARD", uid: c.uid, alt: items.filter((x) => !x.exerted).slice(0, def.altPlay.count).map((x) => x.uid) });
    }
    if (findKeyword(def, "Shift")) for (const b of pl.play) add({ type: "PLAY_CARD", uid: c.uid, shiftOnto: b.uid });
    if (def.type === "Song") for (const s of pl.play) add({ type: "SING_SONG", songUid: c.uid, singerUid: s.uid });
  }
  for (const c of pl.play) {
    if (isChar(c)) {
      add({ type: "QUEST", uid: c.uid });
      for (const d of state.players[other(p)].play) add({ type: "CHALLENGE", attacker: c.uid, defender: d.uid });
      for (const l of pl.play) add({ type: "MOVE_TO_LOCATION", uid: c.uid, locationUid: l.uid });
    }
    abilitiesOf(state, c).forEach((ab, abilityIndex) => {
      if (ab.trigger.kind === "Activated") add({ type: "USE_ABILITY", uid: c.uid, abilityIndex });
    });
  }
  add({ type: "PASS_TURN" });
  return out;
}

/**
 * Move a card (from any zone) to another zone of its owner. Leaving play drops its modifiers and
 * frees characters at a location; the card comes back fresh (ready, undamaged, dry).
 */
export function moveCard(
  state: GameState, uid: number, to: "hand" | "discard" | "deck" | "inkwell", position: "top" | "bottom" = "top",
): CardInstance | undefined {
  const f = findCard(state, uid);
  if (!f) return undefined;
  const pl = state.players[f.p];
  pl[f.zone] = pl[f.zone].filter((x) => x.uid !== uid);
  if (f.zone === "play") {
    for (const x of pl.play) if (x.atLocation === uid) x.atLocation = null;
    state.modifiers = state.modifiers.filter((m) => m.uid !== uid);
  }
  const { under, ...bare } = f.card; // cards shifted underneath go to the discard with it
  if (under) pl.discard.push(...under);
  const fresh: CardInstance = { ...bare, exerted: false, damage: 0, dry: true, atLocation: null };
  if (to === "deck" && position === "top") pl.deck.unshift(fresh);
  else pl[to].push(fresh);
  if (f.zone === "play") emit(state, { kind: "left", player: f.p, uid, defId: f.card.defId, cardType: getCard(f.card.defId).type, to }, f.card);
  return fresh;
}

/** Banish: play -> discard, then tell watchers. */
export function banishCard(state: GameState, p: 0 | 1, c: CardInstance, inChallenge = false, by?: CardInstance): void {
  moveCard(state, c.uid, "discard");
  const ev: GameEvent = { kind: "banished", player: p, uid: c.uid, defId: c.defId, cardType: getCard(c.defId).type, inChallenge };
  if (by) ev.by = { uid: by.uid, player: other(p), defId: by.defId };
  emit(state, ev, c);
}

/** All damage goes through here: Resist reduces it. */
export function dealDamage(state: GameState, card: CardInstance, n: number, extraResist = 0): void {
  if (hasFlag(state, card, "cantBeDamaged")) return;
  const here = findCard(state, card.uid);
  if (here?.zone === "play" && n > 0) { // Beast - Selfless Protector: another character takes the damage as counters instead
    const guard = state.players[here.p].play.find((x) => x.uid !== card.uid && hasFlag(state, x, "absorbsDamage"));
    if (guard) { guard.damage += n; return; }
  }
  const resist = (getKeyword(state, card, "Resist")?.value ?? 0) + extraResist;
  const dealt = Math.max(0, n - resist);
  card.damage += dealt;
  if (dealt > 0) {
    const f = findCard(state, card.uid);
    if (f?.zone === "play") emit(state, { kind: "damaged", player: f.p, uid: card.uid, defId: card.defId, cardType: getCard(card.defId).type }, card);
  }
}

/** Game-state check (Comprehensive Rules 1.9): banish anything with damage >= willpower. */
export function checkGameState(state: GameState, inChallenge = false, pair?: [CardInstance, CardInstance]): void {
  for (const p of [state.active, other(state.active)]) {
    const dead = state.players[p].play.filter((c) => {
      const t = getCard(c.defId).type;
      return (t === "Character" || t === "Location") && c.damage >= willpower(state, c);
    });
    for (const c of dead) banishCard(state, p, c, inChallenge, pair?.find((x) => x.uid !== c.uid));
  }
}

/** Pure reducer: returns a new state, throws on an illegal action. */
export function reduce(prev: GameState, action: Action): GameState {
  if (prev.phase === "gameOver") throw new Error("Game is over");
  const state = structuredClone(prev);
  apply(state, action);
  advance(state); // resolve whatever the action set in motion, up to the next decision
  return state;
}

/** Put a card from hand into play (or resolve it, for actions and songs) and announce it. One path for every way to play. */
export function playCard(state: GameState, p: 0 | 1, uid: number, exerted: boolean, paid?: number, shiftOnto?: number): void {
  const pl = state.players[p];
  const c = find(pl.hand, uid) as CardInstance;
  const type = getCard(c.defId).type;
  pl.hand = pl.hand.filter((x) => x.uid !== uid);
  let subject = c;
  let shiftedBase: CardInstance | undefined;
  if (type === "Action" || type === "Song") startAction(state, p, c);
  else if (shiftOnto !== undefined) { // takes the place of the character it shifts onto, keeping its state
    const i = pl.play.findIndex((x) => x.uid === shiftOnto);
    const { under, ...base } = pl.play[i] as CardInstance;
    shiftedBase = base as CardInstance;
    subject = { ...c, exerted: base.exerted, damage: base.damage, dry: base.dry, atLocation: base.atLocation, under: [...(under ?? []), base as CardInstance] };
    pl.play[i] = subject;
    for (const m of state.modifiers) if (m.uid === shiftOnto) m.uid = uid;
    for (const x of pl.play) if (x.atLocation === shiftOnto) x.atLocation = uid;
  } else { subject = { ...c, dry: false, exerted }; pl.play.push(subject); } // wet ink
  const ev: GameEvent = { kind: "played", player: p, uid, defId: c.defId, cardType: type };
  if (paid !== undefined) ev.paid = paid;
  if (shiftOnto !== undefined) ev.onto = shiftOnto;
  emit(state, ev, subject, shiftedBase);
}

function apply(state: GameState, action: Action): void {
  if (state.pending) return answerPending(state, action);

  const p = actingPlayer(state);
  const o = other(p);
  const pl = state.players[p];
  const opp = state.players[o];

  if (state.phase === "mulligan") {
    if (action.type !== "MULLIGAN") throw new Error("Must mulligan or keep first");
    const put = pl.hand.filter((c) => action.uids.includes(c.uid));
    pl.hand = pl.hand.filter((c) => !action.uids.includes(c.uid));
    draw(state, p, put.length);
    pl.deck.push(...put);
    shuffle(pl.deck, state);
    pl.mulliganDone = true;
    if (state.players[0].mulliganDone && state.players[1].mulliganDone) {
      state.phase = "main";
      startTurn(state, true); // starting player skips first draw
    }
    return;
  }

  const price = planAction(state, p, action);
  if (!price) throw new Error(`Illegal action: ${action.type}`);
  const discountUsed = action.type === "PLAY_CARD" && !action.alt && playDiscount(state, find(pl.hand, action.uid) as CardInstance) > 0;
  pay(state, p, price);

  switch (action.type) {
    case "INK_CARD": {
      const inked = moveCard(state, action.uid, "inkwell");
      pl.inkedThisTurn = true;
      if (inked) emit(state, { kind: "inked", player: p, uid: inked.uid, defId: inked.defId, cardType: getCard(inked.defId).type }, inked);
      return;
    }
    case "PLAY_CARD": {
      if (discountUsed) { // the one-shot discount applies to this card, and is spent
        for (const i of matchingDiscounts(state, find(pl.hand, action.uid) as CardInstance).reverse()) state.playDiscounts.splice(i, 1);
      }
      if (action.alt && getCard((find(pl.hand, action.uid) as CardInstance).defId).altPlay?.cost === "banishItem") {
        const it = find(pl.play, action.alt[0] as number) as CardInstance;
        banishCard(state, p, it);
      }
      return playCard(state, p, action.uid, !!action.exerted, price.ink, action.shiftOnto);
    }
    case "SING_SONG": {
      const singer = find(pl.play, action.singerUid) as CardInstance;
      emit(state, { kind: "sang", player: p, uid: singer.uid, defId: singer.defId, cardType: "Character" }, singer);
      return playCard(state, p, action.songUid, false);
    }
    case "QUEST": {
      const c = find(pl.play, action.uid) as CardInstance;
      gainLore(state, p, lore(state, c));
      emit(state, { kind: "quested", player: p, uid: c.uid, defId: c.defId, cardType: "Character" }, c);
      return;
    }
    case "CHALLENGE": {
      const a = find(pl.play, action.attacker) as CardInstance;
      const d = find(opp.play, action.defender) as CardInstance;
      const challenger = getKeyword(state, a, "Challenger")?.value ?? 0;
      const toDefender = strength(state, a) + challenger; // damage is simultaneous
      const toAttacker = hasFlag(state, a, "noDamageVsDamaged") && d.damage > 0 ? 0 : strength(state, d) + defendBonus(state, d);
      emit(state, { kind: "challenged", player: p, uid: a.uid, defId: a.defId, cardType: "Character", target: d.uid }, a);
      dealDamage(state, d, toDefender);
      dealDamage(state, a, toAttacker, challengeResist(state, a));
      checkGameState(state, true, [a, d]);
      return;
    }
    case "MOVE_TO_LOCATION": {
      (find(pl.play, action.uid) as CardInstance).atLocation = action.locationUid;
      return;
    }
    case "USE_ABILITY": {
      startAbility(state, p, find(pl.play, action.uid) as CardInstance, action.abilityIndex);
      return;
    }
    case "PASS_TURN": {
      state.passing = true; // end-of-turn triggers resolve first; `advance` then calls finishTurn
      queueTurnTriggers(state, p, "EndOfTurn");
      return;
    }
    default:
      throw new Error(`Action not allowed now: ${action.type}`);
  }
}
