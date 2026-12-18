import { getCard, getEffect } from "./registry";
import { shuffle } from "./rng";
import type {
  AbilityDef, AbilityTarget, Action, CardDefinition, CardInstance, GameState, Keyword, PendingChoice, PlayerState,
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
    nextUid: 1, rngState: seed >>> 0, winner: null, pending: null,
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
    if (!c) return endGame(state, p === 0 ? 1 : 0);
    pl.hand.push(c);
  }
}

function endGame(state: GameState, winner: 0 | 1): void {
  if (state.phase === "gameOver") return;
  state.phase = "gameOver";
  state.winner = winner;
}

export function findKeyword<K extends Keyword["kind"]>(
  def: CardDefinition,
  kind: K,
): Extract<Keyword, { kind: K }> | undefined {
  return def.keywords.find((k): k is Extract<Keyword, { kind: K }> => k.kind === kind);
}

const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0);

export function locate(state: GameState, uid: number): { p: 0 | 1; card: CardInstance } | undefined {
  for (const p of [0, 1] as const) {
    const card = state.players[p].play.find((c) => c.uid === uid);
    if (card) return { p, card };
  }
  return undefined;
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
  if (state.pending) return state.pending.player;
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

const isChar = (c: CardInstance): boolean => getCard(c.defId).type === "Character";
const canAct = (c: CardInstance): boolean => isChar(c) && c.dry && !c.exerted;

function payInk(pl: PlayerState, cost: number): void {
  let left = cost;
  for (const i of pl.inkwell) if (left > 0 && !i.exerted) { i.exerted = true; left--; }
}

/** Ward: opponents' effects can't choose a Ward character. */
function validTargets(state: GameState, p: 0 | 1, target: AbilityTarget | undefined): number[] {
  if (!target || target === "none") return [];
  const own = state.players[p].play.filter(isChar).map((c) => c.uid);
  const opp = state.players[other(p)].play
    .filter((c) => isChar(c) && !findKeyword(getCard(c.defId), "Ward"))
    .map((c) => c.uid);
  if (target === "ownCharacter") return own;
  if (target === "opposingCharacter") return opp;
  return [...own, ...opp];
}

function targetedAbility(def: CardDefinition, trigger: "OnPlay"): AbilityDef | undefined {
  return def.abilities.find((a) => a.trigger.kind === trigger && a.target && a.target !== "none");
}

function runTriggers(
  state: GameState, p: 0 | 1, card: CardInstance, kind: "OnPlay" | "OnQuest", targetUid?: number,
): void {
  for (const ab of getCard(card.defId).abilities) {
    if (ab.trigger.kind !== kind) continue;
    getEffect(ab.effectId)(state, { player: p, sourceUid: card.uid, targetUid, params: ab.params ?? {} });
  }
}

const strengthOf = (c: CardInstance): number => (getCard(c.defId).strength ?? 0) + (c.strengthBonus ?? 0);

function canChallenge(state: GameState, p: 0 | 1, a: CardInstance, d: CardInstance): boolean {
  const ad = getCard(a.defId);
  if (ad.type !== "Character" || a.exerted) return false;
  if (!a.dry && !findKeyword(ad, "Rush")) return false;
  const dd = getCard(d.defId);
  if (dd.type === "Location") return true;
  if (dd.type !== "Character" || !d.exerted) return false;
  const reach = (x: CardDefinition): boolean => !findKeyword(x, "Evasive") || !!findKeyword(ad, "Evasive");
  if (!reach(dd)) return false;
  const guarded = state.players[other(p)].play.some((x) => {
    const xd = getCard(x.defId);
    return x.exerted && xd.type === "Character" && !!findKeyword(xd, "Bodyguard") && reach(xd);
  });
  return !guarded || !!findKeyword(dd, "Bodyguard");
}

/** Singing: a character can exert to sing a song costing <= its cost (or Singer N). */
function singValue(c: CardInstance): number {
  const def = getCard(c.defId);
  return Math.max(def.cost, findKeyword(def, "Singer")?.value ?? 0);
}

export function legalActions(state: GameState): Action[] {
  if (state.phase === "gameOver") return [];
  if (state.pending) {
    const picks: Action[] = state.pending.options.map((uid) => ({ type: "RESOLVE_CHOICE", uid }));
    return [...picks, { type: "RESOLVE_CHOICE" }];
  }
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
    const ab = targetedAbility(def, "OnPlay");
    const targets: (number | undefined)[] = ab ? validTargets(state, p, ab.target) : [];
    if (targets.length === 0) targets.push(undefined);
    if (def.cost <= ink) {
      const exertedOpts = def.type === "Character" && findKeyword(def, "Bodyguard") ? [false, true] : [false];
      for (const exerted of exertedOpts) {
        for (const targetUid of targets) {
          const a: Action = { type: "PLAY_CARD", uid: c.uid };
          if (exerted) a.exerted = true;
          if (targetUid !== undefined) a.targetUid = targetUid;
          out.push(a);
        }
      }
    }
    if (def.type === "Song") {
      for (const s of pl.play) {
        if (!canAct(s) || singValue(s) < def.cost) continue;
        for (const targetUid of targets) {
          const a: Action = { type: "SING_SONG", songUid: c.uid, singerUid: s.uid };
          if (targetUid !== undefined) a.targetUid = targetUid;
          out.push(a);
        }
      }
    }
  }
  for (const c of pl.play) {
    const def = getCard(c.defId);
    if (def.type === "Character") {
      if (canAct(c)) {
        out.push({ type: "QUEST", uid: c.uid });
        if (findKeyword(def, "Support")) {
          for (const t of pl.play) {
            if (t.uid !== c.uid && isChar(t)) out.push({ type: "QUEST", uid: c.uid, supportTarget: t.uid });
          }
        }
      }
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
      const targets = validTargets(state, p, ab.target);
      if (ab.target && ab.target !== "none" && targets.length === 0) return;
      if (targets.length === 0) out.push({ type: "USE_ABILITY", uid: c.uid, abilityIndex });
      for (const targetUid of targets) out.push({ type: "USE_ABILITY", uid: c.uid, abilityIndex, targetUid });
    });
  }
  out.push({ type: "PASS_TURN" });
  return out;
}

/** Remove a card from play to its owner's discard; characters leave a banished location. */
export function banishCard(state: GameState, p: 0 | 1, c: CardInstance): void {
  const pl = state.players[p];
  pl.play = pl.play.filter((x) => x.uid !== c.uid);
  for (const x of pl.play) if (x.atLocation === c.uid) x.atLocation = null;
  pl.discard.push({ ...c, exerted: false, damage: 0, dry: true, atLocation: null, strengthBonus: 0 });
}

export function banishIfDead(state: GameState, p: 0 | 1, c: CardInstance): void {
  if (c.damage >= (getCard(c.defId).willpower ?? 0)) banishCard(state, p, c);
}

function resolvePending(state: GameState, pend: PendingChoice, uid?: number): void {
  if (uid !== undefined && !pend.options.includes(uid)) throw new Error("Invalid choice");
  const pl = state.players[pend.player];
  const top = pl.deck.splice(0, pend.n);
  pl.hand.push(...top.filter((c) => c.uid === uid));
  pl.deck.push(...top.filter((c) => c.uid !== uid)); // rest to the bottom, original order
  state.pending = null;
}

/** Pure reducer: returns a new state, throws on an illegal action. */
export function reduce(prev: GameState, action: Action): GameState {
  if (prev.phase === "gameOver") throw new Error("Game is over");
  const state = structuredClone(prev);
  const p = actingPlayer(state);
  const o = other(p);
  const pl = state.players[p];
  const opp = state.players[o];

  if (state.pending) {
    if (action.type !== "RESOLVE_CHOICE") throw new Error("Must resolve the pending choice first");
    resolvePending(state, state.pending, action.uid);
    return state;
  }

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

  const checkTarget = (def: CardDefinition, targetUid?: number): void => {
    if (targetUid === undefined) return;
    const ab = targetedAbility(def, "OnPlay");
    if (!ab || !validTargets(state, p, ab.target).includes(targetUid)) throw new Error("Invalid target");
  };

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
      if (action.exerted && !(def.type === "Character" && findKeyword(def, "Bodyguard"))) {
        throw new Error("Only Bodyguard characters may enter exerted");
      }
      checkTarget(def, action.targetUid);
      payInk(pl, def.cost);
      pl.hand = pl.hand.filter((x) => x.uid !== c.uid);
      if (def.type === "Action" || def.type === "Song") {
        runTriggers(state, p, c, "OnPlay", action.targetUid);
        pl.discard.push(c);
      } else {
        const inPlay = { ...c, dry: false, exerted: !!action.exerted }; // wet ink
        pl.play.push(inPlay);
        runTriggers(state, p, inPlay, "OnPlay", action.targetUid);
      }
      return state;
    }
    case "SING_SONG": {
      const song = find(pl.hand, action.songUid);
      const singer = find(pl.play, action.singerUid);
      if (!song || !singer || getCard(song.defId).type !== "Song") throw new Error("Cannot sing");
      const def = getCard(song.defId);
      if (!canAct(singer) || singValue(singer) < def.cost) throw new Error("Singer cannot sing this song");
      checkTarget(def, action.targetUid);
      singer.exerted = true;
      pl.hand = pl.hand.filter((x) => x.uid !== song.uid);
      runTriggers(state, p, song, "OnPlay", action.targetUid);
      pl.discard.push(song);
      return state;
    }
    case "QUEST": {
      const c = find(pl.play, action.uid);
      if (!c || !canAct(c)) throw new Error("Cannot quest");
      const def = getCard(c.defId);
      c.exerted = true;
      if (action.supportTarget !== undefined) {
        const t = find(pl.play, action.supportTarget);
        if (!findKeyword(def, "Support") || !t || t.uid === c.uid || !isChar(t)) throw new Error("Invalid Support target");
        t.strengthBonus = (t.strengthBonus ?? 0) + strengthOf(c);
      }
      gainLore(state, p, def.lore ?? 0);
      runTriggers(state, p, c, "OnQuest");
      return state;
    }
    case "CHALLENGE": {
      const a = find(pl.play, action.attacker);
      const d = find(opp.play, action.defender);
      if (!a || !d || !canChallenge(state, p, a, d)) throw new Error("Cannot challenge");
      a.exerted = true;
      const challenger = findKeyword(getCard(a.defId), "Challenger")?.value ?? 0;
      const toDefender = strengthOf(a) + challenger; // damage is simultaneous
      const toAttacker = strengthOf(d);
      d.damage += toDefender;
      a.damage += toAttacker;
      banishIfDead(state, p, a);
      banishIfDead(state, o, d);
      return state;
    }
    case "MOVE_TO_LOCATION": {
      const c = find(pl.play, action.uid);
      const l = find(pl.play, action.locationUid);
      if (!c || !l || !isChar(c) || getCard(l.defId).type !== "Location") throw new Error("Cannot move");
      const cost = getCard(l.defId).moveCost ?? 0;
      if (cost > readyInk(pl)) throw new Error("Not enough ink");
      payInk(pl, cost);
      c.atLocation = l.uid;
      return state;
    }
    case "USE_ABILITY": {
      const c = find(pl.play, action.uid);
      const def = c && getCard(c.defId);
      const ab = def?.abilities[action.abilityIndex];
      if (!c || !def || !ab || ab.trigger.kind !== "Activated") throw new Error("Cannot use ability");
      if (ab.trigger.exert && (c.exerted || (def.type === "Character" && !c.dry))) throw new Error("Not ready");
      if (ab.trigger.inkCost > readyInk(pl)) throw new Error("Not enough ink");
      if (ab.target && ab.target !== "none" && !validTargets(state, p, ab.target).includes(action.targetUid ?? -1)) {
        throw new Error("Invalid target");
      }
      if (ab.trigger.exert) c.exerted = true;
      payInk(pl, ab.trigger.inkCost);
      getEffect(ab.effectId)(state, { player: p, sourceUid: c.uid, targetUid: action.targetUid, params: ab.params ?? {} });
      return state;
    }
    case "PASS_TURN": {
      for (const x of [...pl.play, ...opp.play]) x.strengthBonus = 0; // "this turn" effects end
      state.active = o;
      state.turn += 1;
      startTurn(state, false);
      return state;
    }
    default:
      throw new Error(`Action not allowed now: ${action.type}`);
  }
}
