/**
 * Effect resolution (Comprehensive Rules 6.7 and 7.7).
 *
 * - Actions, songs and activated abilities resolve immediately as a frame on the stack.
 * - Triggered abilities go into the bag and wait until the current effect has fully resolved.
 * - The bag resolves one ability at a time: the active player first (in an order they choose),
 *   then the bag passes to the opponent. Only the currently resolving player's new triggers
 *   can be picked next; the other player's wait for their turn.
 * - Steps that need an answer set `state.pending` and stop; answering resumes resolution.
 */
import { getCard, getEffect } from "./registry";
import { findKeyword, other } from "./util";
import type {
  AbilityTarget, AbilityTrigger, Action, BagEntry, CardInstance, Condition, EffectFrame, EffectStep, GameEvent,
  GameState, Watch,
} from "./types";

const MAX_STEPS = 10_000; // runaway guard

/** Ward: opponents can't choose a Ward character. */
export function validTargets(
  state: GameState, p: 0 | 1, target: AbilityTarget, sourceUid: number,
): number[] {
  if (target === "none") return [];
  const chars = (pl: 0 | 1) => state.players[pl].play.filter((c) => getCard(c.defId).type === "Character");
  const own = chars(p).filter((c) => target !== "ownOtherCharacter" || c.uid !== sourceUid);
  const opp = chars(other(p)).filter((c) => !findKeyword(getCard(c.defId), "Ward"));
  const list =
    target === "opposingCharacter" ? opp :
    target === "anyCharacter" ? [...own, ...opp] :
    own;
  return list.map((c) => c.uid);
}

export function pushFrame(
  state: GameState, p: 0 | 1, sourceUid: number, name: string, steps: EffectStep[], discardCard?: CardInstance,
): void {
  const frame: EffectFrame = { player: p, sourceUid, name, steps, index: 0, stage: "start" };
  if (discardCard) frame.discardCard = discardCard;
  state.frames.push(frame);
}

/** An action or song resolves right away, then goes to its owner's discard. */
export function startAction(state: GameState, p: 0 | 1, card: CardInstance): void {
  const def = getCard(card.defId);
  const steps = def.abilities.filter((a) => a.trigger.kind === "OnPlay").flatMap((a) => a.steps);
  pushFrame(state, p, card.uid, def.fullName, steps, card);
}

export function startAbility(state: GameState, p: 0 | 1, card: CardInstance, abilityIndex: number): void {
  const ab = getCard(card.defId).abilities[abilityIndex];
  if (!ab) throw new Error("No such ability");
  pushFrame(state, p, card.uid, ab.name, ab.steps);
}

const triggerFor: Record<GameEvent["kind"], AbilityTrigger["kind"]> = {
  played: "OnPlay", quested: "OnQuest", challenged: "OnChallenge", banished: "OnBanished",
};

function watches(watch: Watch, owner: 0 | 1, ownUid: number, ev: GameEvent): boolean {
  switch (watch) {
    case "self": return ev.uid === ownUid;
    case "ownOther": return ev.player === owner && ev.uid !== ownUid;
    case "opposing": return ev.player !== owner;
    case "any": return true;
  }
}

/**
 * Record an event in the turn log and queue every triggered ability that watches it.
 * `subject` is the card the event is about; it counts as a candidate even when no longer in play (banished).
 */
export function emit(state: GameState, ev: GameEvent, subject: CardInstance): void {
  state.turnLog.push(ev);
  const candidates: { owner: 0 | 1; card: CardInstance }[] = [];
  for (const o of [state.active, other(state.active)]) {
    for (const card of state.players[o].play) candidates.push({ owner: o, card });
  }
  if (ev.kind === "banished") candidates.push({ owner: ev.player, card: subject });
  const wanted = triggerFor[ev.kind];
  for (const { owner, card } of candidates) {
    const def = getCard(card.defId);
    const add = (name: string, steps: EffectStep[]): void => {
      state.bag.push({ id: state.nextUid++, player: owner, sourceUid: card.uid, defId: card.defId, name, steps });
    };
    for (const ab of def.abilities) {
      if (ab.trigger.kind !== wanted) continue;
      const w = "watch" in ab.trigger ? ab.trigger.watch : undefined;
      if (watches(w ?? "self", owner, card.uid, ev)) add(ab.name, ab.steps);
    }
    if (ev.kind === "quested" && ev.uid === card.uid && findKeyword(def, "Support")) {
      add("Support", [{ effectId: "supportBoost", target: "ownOtherCharacter", optional: true }]);
    }
  }
}

/** Evaluate a step's condition against this turn's log. */
export function conditionHolds(state: GameState, c: Condition, player: 0 | 1, sourceUid: number): boolean {
  return state.turnLog.some((e) =>
    e.kind === c.event &&
    (c.who === "any" || (c.who === "self" ? e.player === player : e.player !== player)) &&
    (c.cardType === undefined || e.cardType === c.cardType) &&
    (!c.excludeSource || e.uid !== sourceUid));
}

/** Run resolution until it needs an answer, or there is nothing left to resolve. */
export function advance(state: GameState): void {
  for (let i = 0; i < MAX_STEPS; i++) {
    if (state.pending || state.phase === "gameOver") return;
    const top = state.frames[state.frames.length - 1];
    if (top) runStep(state, top);
    else if (!takeFromBag(state)) return;
  }
  throw new Error("Effect resolution did not terminate");
}

function runStep(state: GameState, f: EffectFrame): void {
  const step = f.steps[f.index];
  if (!step) {
    state.frames.pop();
    if (f.discardCard) state.players[f.player].discard.push(f.discardCard);
    return;
  }
  const next = (): void => { f.index++; f.stage = "start"; delete f.target; };
  if (step.condition && !conditionHolds(state, step.condition, f.player, f.sourceUid)) return next();
  const needsTarget = !!step.target && step.target !== "none";
  const options = needsTarget ? validTargets(state, f.player, step.target as AbilityTarget, f.sourceUid) : [];
  if (needsTarget && options.length === 0) return next(); // nothing to choose: the step does nothing
  if (step.optional && f.stage === "start") {
    state.pending = { kind: "confirm", player: f.player, sourceUid: f.sourceUid, name: f.name };
    return;
  }
  if (needsTarget && f.stage !== "targeted") {
    if (options.length === 1) f.target = options[0] as number;
    else {
      state.pending = { kind: "target", player: f.player, sourceUid: f.sourceUid, options };
      return;
    }
  }
  const target = f.target;
  next(); // move on first: the effect may set a pending choice or push a nested frame
  getEffect(step.effectId)(state, { player: f.player, sourceUid: f.sourceUid, targetUid: target, params: step.params ?? {} });
}

const sameAbility = (a: BagEntry, b: BagEntry): boolean => a.defId === b.defId && a.name === b.name;

/** Move the next bag entry onto the frame stack (or ask the player which). False when the bag is empty. */
function takeFromBag(state: GameState): boolean {
  if (state.bag.length === 0) { state.bagPlayer = null; return false; }
  let cur = state.bagPlayer ?? state.active;
  let mine = state.bag.filter((e) => e.player === cur);
  if (mine.length === 0) { cur = other(cur); mine = state.bag.filter((e) => e.player === cur); } // pass the bag
  state.bagPlayer = cur;
  const first = mine[0] as BagEntry;
  if (mine.every((e) => sameAbility(e, first))) startFromBag(state, first.id); // nothing to choose between
  else state.pending = { kind: "order", player: cur, options: mine.map((e) => e.id) };
  return true;
}

function startFromBag(state: GameState, id: number): void {
  const e = state.bag.find((x) => x.id === id);
  if (!e) throw new Error("No such bag entry");
  state.bag = state.bag.filter((x) => x.id !== id);
  pushFrame(state, e.player, e.sourceUid, e.name, e.steps);
}

/** Apply the player's answer to `state.pending`. */
export function answerPending(state: GameState, action: Action): void {
  const pend = state.pending;
  if (!pend) throw new Error("No pending choice");
  const f = state.frames[state.frames.length - 1];
  switch (pend.kind) {
    case "pickFromTop": {
      if (action.type !== "RESOLVE_CHOICE") throw new Error("Choose a card or take nothing");
      if (action.uid !== undefined && !pend.options.includes(action.uid)) throw new Error("Invalid choice");
      const pl = state.players[pend.player];
      const top = pl.deck.splice(0, pend.n);
      pl.hand.push(...top.filter((c) => c.uid === action.uid));
      pl.deck.push(...top.filter((c) => c.uid !== action.uid)); // rest to the bottom, original order
      break;
    }
    case "target": {
      if (action.type !== "RESOLVE_CHOICE" || action.uid === undefined || !pend.options.includes(action.uid) || !f) {
        throw new Error("Choose one of the offered targets");
      }
      f.target = action.uid;
      f.stage = "targeted";
      break;
    }
    case "confirm": {
      if (action.type !== "CONFIRM" || !f) throw new Error("Confirm or decline");
      if (action.accept) f.stage = "confirmed";
      else { f.index++; f.stage = "start"; delete f.target; } // declined: skip the step
      break;
    }
    case "order": {
      if (action.type !== "ORDER_BAG" || !pend.options.includes(action.entry)) throw new Error("Choose a waiting ability");
      state.pending = null;
      startFromBag(state, action.entry);
      return;
    }
  }
  state.pending = null;
}
