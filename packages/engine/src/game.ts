import { getCard } from "./registry";
import { shuffle } from "./rng";
import type { Action, CardInstance, GameState, PlayerState } from "./types";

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
function draw(state: GameState, p: 0 | 1, n: number): void {
  const pl = state.players[p];
  for (let i = 0; i < n; i++) {
    const c = pl.deck.shift();
    if (!c) return endGame(state, p === 0 ? 1 : 0);
    pl.hand.push(c);
  }
}

function endGame(state: GameState, winner: 0 | 1): void {
  if (state.phase === "gameOver") return;
  state.phase = "gameOver";
  state.winner = winner;
}

function gainLore(state: GameState, p: 0 | 1, n: number): void {
  const pl = state.players[p];
  pl.lore += n;
  if (pl.lore >= LORE_TO_WIN) endGame(state, p);
}

/** Ready -> Set -> Draw. */
function startTurn(state: GameState, skipDraw: boolean): void {
  const p = state.active;
  const pl = state.players[p];
  for (const c of pl.play) { c.exerted = false; c.dry = true; } // Ready + Set (ink dries)
  for (const c of pl.inkwell) c.exerted = false;
  pl.inkedThisTurn = false;
  for (const c of pl.play) { // Set: locations gain lore
    const def = getCard(c.defId);
    if (def.type === "Location" && def.lore) gainLore(state, p, def.lore);
  }
  if (!skipDraw && state.phase !== "gameOver") draw(state, p, 1);
}

/** Who must act now (mulligan order: starting player first). */
export function actingPlayer(state: GameState): 0 | 1 {
  if (state.phase === "mulligan") {
    return state.players[state.active].mulliganDone ? (state.active === 0 ? 1 : 0) : state.active;
  }
  return state.active;
}

function readyInk(pl: PlayerState): number {
  return pl.inkwell.filter((c) => !c.exerted).length;
}

function find(list: CardInstance[], uid: number): CardInstance | undefined {
  return list.find((c) => c.uid === uid);
}

export function legalActions(state: GameState): Action[] {
  if (state.phase === "gameOver") return [];
  const p = actingPlayer(state);
  const pl = state.players[p];
  if (state.phase === "mulligan") {
    return [{ type: "MULLIGAN", uids: [] }, { type: "MULLIGAN", uids: pl.hand.map((c) => c.uid) }];
  }
  const opp = state.players[p === 0 ? 1 : 0];
  const out: Action[] = [];
  const ink = readyInk(pl);
  for (const c of pl.hand) {
    const def = getCard(c.defId);
    if (def.inkable && !pl.inkedThisTurn) out.push({ type: "INK_CARD", uid: c.uid });
    if (def.cost <= ink) out.push({ type: "PLAY_CARD", uid: c.uid });
  }
  for (const c of pl.play) {
    const def = getCard(c.defId);
    if (def.type !== "Character" || !c.dry || c.exerted) continue;
    out.push({ type: "QUEST", uid: c.uid });
    for (const d of opp.play) {
      if (d.exerted && getCard(d.defId).type === "Character") {
        out.push({ type: "CHALLENGE", attacker: c.uid, defender: d.uid });
      }
    }
  }
  out.push({ type: "PASS_TURN" });
  return out;
}

function banishIfDead(state: GameState, p: 0 | 1, c: CardInstance): void {
  const pl = state.players[p];
  if (c.damage < (getCard(c.defId).willpower ?? 0)) return;
  pl.play = pl.play.filter((x) => x.uid !== c.uid);
  pl.discard.push({ ...c, exerted: false, damage: 0, dry: true, atLocation: null });
}

/** Pure reducer: returns a new state, throws on an illegal action. */
export function reduce(prev: GameState, action: Action): GameState {
  if (prev.phase === "gameOver") throw new Error("Game is over");
  const state = structuredClone(prev);
  const p = actingPlayer(state);
  const o: 0 | 1 = p === 0 ? 1 : 0;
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
    return state;
  }

  switch (action.type) {
    case "INK_CARD": {
      const c = find(pl.hand, action.uid);
      if (!c || pl.inkedThisTurn || !getCard(c.defId).inkable) throw new Error("Cannot ink");
      pl.hand = pl.hand.filter((x) => x.uid !== c.uid);
      pl.inkwell.push({ ...c, exerted: false });
      pl.inkedThisTurn = true;
      return state;
    }
    case "PLAY_CARD": {
      const c = find(pl.hand, action.uid);
      if (!c) throw new Error("Card not in hand");
      const def = getCard(c.defId);
      if (def.cost > readyInk(pl)) throw new Error("Not enough ink");
      let toPay = def.cost;
      for (const i of pl.inkwell) if (toPay > 0 && !i.exerted) { i.exerted = true; toPay--; }
      pl.hand = pl.hand.filter((x) => x.uid !== c.uid);
      if (def.type === "Action" || def.type === "Song") pl.discard.push(c); // effects: 1.4+
      else pl.play.push({ ...c, dry: false, exerted: false }); // wet ink: can't act this turn
      return state;
    }
    case "QUEST": {
      const c = find(pl.play, action.uid);
      const def = c && getCard(c.defId);
      if (!c || !def || def.type !== "Character" || !c.dry || c.exerted) throw new Error("Cannot quest");
      c.exerted = true;
      gainLore(state, p, def.lore ?? 0);
      return state;
    }
    case "CHALLENGE": {
      const a = find(pl.play, action.attacker);
      const d = find(opp.play, action.defender);
      if (!a || !d || !a.dry || a.exerted || !d.exerted) throw new Error("Cannot challenge");
      const ad = getCard(a.defId);
      const dd = getCard(d.defId);
      if (ad.type !== "Character" || dd.type !== "Character") throw new Error("Cannot challenge");
      a.exerted = true;
      const toDefender = ad.strength ?? 0; // damage is simultaneous
      const toAttacker = dd.strength ?? 0;
      d.damage += toDefender;
      a.damage += toAttacker;
      banishIfDead(state, p, a);
      banishIfDead(state, o, d);
      return state;
    }
    case "PASS_TURN": {
      state.active = o;
      state.turn += 1;
      startTurn(state, false);
      return state;
    }
    default:
      throw new Error(`Action not implemented yet: ${action.type}`);
  }
}
