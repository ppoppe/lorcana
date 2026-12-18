import { getCard } from "./registry";
import { advance, answerPending, emit, startAbility, startAction } from "./resolver";
import { shuffle } from "./rng";
import { actionCost, cost, expireModifiers, getKeyword, hasFlag, hasKeyword, lore, strength, willpower } from "./derived";
import { findCard, findKeyword, other } from "./util";
import type {
  Action, CardDefinition, CardInstance, GameState, PendingChoice, PlayerState,
} from "./types";

export const LORE_TO_WIN = 20;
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
    pending: null, frames: [], modifiers: [], turnLog: [], bag: [], bagPlayer: null,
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
  if (pl.lore >= LORE_TO_WIN) endGame(state, p);
}

/** Ready -> Set -> Draw. */
function startTurn(state: GameState, skipDraw: boolean): void {
  const p = state.active;
  const pl = state.players[p];
  expireModifiers(state, { startOfTurnOf: p }); // "until the start of your next turn" ends
  for (const c of pl.play) { c.exerted = false; c.dry = true; } // Ready + Set (ink dries)
  for (const c of pl.inkwell) c.exerted = false;
  pl.inkedThisTurn = false;
  for (const c of pl.play) { // Set: locations gain lore
    if (getCard(c.defId).type === "Location") gainLore(state, p, lore(state, c)); // Set: derived lore
  }
  if (!skipDraw && state.phase !== "gameOver") draw(state, p, 1);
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
const canAct = (c: CardInstance): boolean => isChar(c) && c.dry && !c.exerted;
const canEnterExerted = (def: CardDefinition): boolean =>
  def.type === "Character" && (!!def.mayEnterExerted || !!findKeyword(def, "Bodyguard"));
function canQuest(state: GameState, p: 0 | 1, c: CardInstance): boolean {
  return canAct(c) && !hasFlag(state, c, "cantQuest") && actionCost(state, c, "quest") <= readyInk(state.players[p]);
}

function payInk(pl: PlayerState, cost: number): void {
  let left = cost;
  for (const i of pl.inkwell) if (left > 0 && !i.exerted) { i.exerted = true; left--; }
}


function canChallenge(state: GameState, p: 0 | 1, a: CardInstance, d: CardInstance): boolean {
  const ad = getCard(a.defId);
  if (ad.type !== "Character" || a.exerted || hasFlag(state, a, "cantChallenge")) return false;
  if (actionCost(state, a, "challenge") > readyInk(state.players[p])) return false;
  if (!a.dry && !hasKeyword(state, a, "Rush")) return false;
  const dd = getCard(d.defId);
  if (dd.type === "Location") return true;
  if (dd.type !== "Character" || !d.exerted) return false;
  const reach = (x: CardInstance): boolean => !hasKeyword(state, x, "Evasive") || hasKeyword(state, a, "Evasive");
  if (!reach(d)) return false;
  const guarded = state.players[other(p)].play.some((x) => {
    const xd = getCard(x.defId);
    return x.exerted && xd.type === "Character" && hasKeyword(state, x, "Bodyguard") && reach(x);
  });
  return !guarded || hasKeyword(state, d, "Bodyguard");
}

/** Singing: a character can exert to sing a song costing <= its cost (or Singer N). */
function singValue(state: GameState, p: 0 | 1, c: CardInstance): number {
  return Math.max(cost(state, p, c), getKeyword(state, c, "Singer")?.value ?? 0);
}

function pendingActions(pend: PendingChoice): Action[] {
  switch (pend.kind) {
    case "pickFromTop":
      return [...pend.options.map((uid): Action => ({ type: "RESOLVE_CHOICE", uid })), { type: "RESOLVE_CHOICE" }];
    case "target":
      return pend.options.map((uid): Action => ({ type: "RESOLVE_CHOICE", uid }));
    case "confirm":
      return [{ type: "CONFIRM", accept: true }, { type: "CONFIRM", accept: false }];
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
  const opp = state.players[other(p)];
  const out: Action[] = [];
  const ink = readyInk(pl);
  for (const c of pl.hand) {
    const def = getCard(c.defId);
    if (def.inkable && !pl.inkedThisTurn) out.push({ type: "INK_CARD", uid: c.uid });
    if (cost(state, p, c) <= ink) {
      out.push({ type: "PLAY_CARD", uid: c.uid });
      if (canEnterExerted(def)) {
        out.push({ type: "PLAY_CARD", uid: c.uid, exerted: true });
      }
    }
    if (def.type === "Song") {
      for (const s of pl.play) {
        if (canAct(s) && singValue(state, p, s) >= cost(state, p, c)) out.push({ type: "SING_SONG", songUid: c.uid, singerUid: s.uid });
      }
    }
  }
  for (const c of pl.play) {
    const def = getCard(c.defId);
    if (def.type === "Character") {
      if (canQuest(state, p, c)) out.push({ type: "QUEST", uid: c.uid });
      for (const d of opp.play) {
        if (canChallenge(state, p, c, d)) out.push({ type: "CHALLENGE", attacker: c.uid, defender: d.uid });
      }
      for (const l of pl.play) {
        const ld = getCard(l.defId);
        if (ld.type === "Location" && l.uid !== c.atLocation && (ld.moveCost ?? 0) <= ink) {
          out.push({ type: "MOVE_TO_LOCATION", uid: c.uid, locationUid: l.uid });
        }
      }
    }
    def.abilities.forEach((ab, abilityIndex) => {
      if (ab.trigger.kind !== "Activated") return;
      if (ab.trigger.exert && (c.exerted || (def.type === "Character" && !c.dry))) return;
      if (ab.trigger.inkCost > ink) return;
      out.push({ type: "USE_ABILITY", uid: c.uid, abilityIndex });
    });
  }
  out.push({ type: "PASS_TURN" });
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
  const fresh: CardInstance = { ...f.card, exerted: false, damage: 0, dry: true, atLocation: null };
  if (to === "deck" && position === "top") pl.deck.unshift(fresh);
  else pl[to].push(fresh);
  return fresh;
}

/** Banish: play -> discard, then tell watchers. */
export function banishCard(state: GameState, p: 0 | 1, c: CardInstance, inChallenge = false): void {
  moveCard(state, c.uid, "discard");
  emit(state, { kind: "banished", player: p, uid: c.uid, defId: c.defId, cardType: getCard(c.defId).type, inChallenge }, c);
}

/** All damage goes through here: Resist reduces it. */
export function dealDamage(state: GameState, card: CardInstance, n: number): void {
  const resist = getKeyword(state, card, "Resist")?.value ?? 0;
  card.damage += Math.max(0, n - resist);
}

/** Game-state check (Comprehensive Rules 1.9): banish anything with damage >= willpower. */
export function checkGameState(state: GameState, inChallenge = false): void {
  for (const p of [state.active, other(state.active)]) {
    const dead = state.players[p].play.filter((c) => {
      const t = getCard(c.defId).type;
      return (t === "Character" || t === "Location") && c.damage >= willpower(state, c);
    });
    for (const c of dead) banishCard(state, p, c, inChallenge);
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

  switch (action.type) {
    case "INK_CARD": {
      const c = find(pl.hand, action.uid);
      if (!c || pl.inkedThisTurn || !getCard(c.defId).inkable) throw new Error("Cannot ink");
      moveCard(state, c.uid, "inkwell");
      pl.inkedThisTurn = true;
      return;
    }
    case "PLAY_CARD": {
      const c = find(pl.hand, action.uid);
      if (!c) throw new Error("Card not in hand");
      const def = getCard(c.defId);
      const price = cost(state, p, c);
      if (price > readyInk(pl)) throw new Error("Not enough ink");
      if (action.exerted && !canEnterExerted(def)) {
        throw new Error("This card cannot enter exerted");
      }
      payInk(pl, price);
      pl.hand = pl.hand.filter((x) => x.uid !== c.uid);
      if (def.type === "Action" || def.type === "Song") {
        startAction(state, p, c);
        emit(state, { kind: "played", player: p, uid: c.uid, defId: c.defId, cardType: def.type }, c);
      } else {
        const inPlay = { ...c, dry: false, exerted: !!action.exerted }; // wet ink
        pl.play.push(inPlay);
        emit(state, { kind: "played", player: p, uid: c.uid, defId: c.defId, cardType: def.type }, inPlay);
      }
      return;
    }
    case "SING_SONG": {
      const song = find(pl.hand, action.songUid);
      const singer = find(pl.play, action.singerUid);
      if (!song || !singer || getCard(song.defId).type !== "Song") throw new Error("Cannot sing");
      if (!canAct(singer) || singValue(state, p, singer) < cost(state, p, song)) throw new Error("Singer cannot sing this song");
      singer.exerted = true;
      pl.hand = pl.hand.filter((x) => x.uid !== song.uid);
      startAction(state, p, song);
      emit(state, { kind: "played", player: p, uid: song.uid, defId: song.defId, cardType: "Song" }, song);
      return;
    }
    case "QUEST": {
      const c = find(pl.play, action.uid);
      if (!c || !canQuest(state, p, c)) throw new Error("Cannot quest");
      payInk(pl, actionCost(state, c, "quest"));
      c.exerted = true;
      gainLore(state, p, lore(state, c));
      emit(state, { kind: "quested", player: p, uid: c.uid, defId: c.defId, cardType: "Character" }, c);
      return;
    }
    case "CHALLENGE": {
      const a = find(pl.play, action.attacker);
      const d = find(opp.play, action.defender);
      if (!a || !d || !canChallenge(state, p, a, d)) throw new Error("Cannot challenge");
      payInk(pl, actionCost(state, a, "challenge"));
      a.exerted = true;
      const challenger = getKeyword(state, a, "Challenger")?.value ?? 0;
      const toDefender = strength(state, a) + challenger; // damage is simultaneous
      const toAttacker = strength(state, d);
      emit(state, { kind: "challenged", player: p, uid: a.uid, defId: a.defId, cardType: "Character", target: d.uid }, a);
      dealDamage(state, d, toDefender);
      dealDamage(state, a, toAttacker);
      checkGameState(state, true);
      return;
    }
    case "MOVE_TO_LOCATION": {
      const c = find(pl.play, action.uid);
      const l = find(pl.play, action.locationUid);
      if (!c || !l || !isChar(c) || getCard(l.defId).type !== "Location") throw new Error("Cannot move");
      const cost = getCard(l.defId).moveCost ?? 0;
      if (cost > readyInk(pl)) throw new Error("Not enough ink");
      payInk(pl, cost);
      c.atLocation = l.uid;
      return;
    }
    case "USE_ABILITY": {
      const c = find(pl.play, action.uid);
      const def = c && getCard(c.defId);
      const ab = def?.abilities[action.abilityIndex];
      if (!c || !def || !ab || ab.trigger.kind !== "Activated") throw new Error("Cannot use ability");
      if (ab.trigger.exert && (c.exerted || (def.type === "Character" && !c.dry))) throw new Error("Not ready");
      if (ab.trigger.inkCost > readyInk(pl)) throw new Error("Not enough ink");
      if (ab.trigger.exert) c.exerted = true;
      payInk(pl, ab.trigger.inkCost);
      startAbility(state, p, c, action.abilityIndex);
      return;
    }
    case "PASS_TURN": {
      expireModifiers(state, "endOfTurn"); // "this turn" effects end
      state.turnLog = [];
      state.active = o;
      state.turn += 1;
      startTurn(state, false);
      return;
    }
    default:
      throw new Error(`Action not allowed now: ${action.type}`);
  }
}
