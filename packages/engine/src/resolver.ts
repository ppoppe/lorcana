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
import { getCard, runEffect } from "./registry";
import { conditionHolds, hasKeyword } from "./derived";
import { checkGameState, moveCard } from "./game";
import { findCard, other } from "./util";
import type {
  AbilityTrigger, Action, BagEntry, CardInstance, EffectFrame, EffectStep, GameEvent,
  GameState, TargetFilter, Watch,
} from "./types";

const MAX_STEPS = 10_000; // runaway guard

/** Cards a step may choose. Ward: opponents can't choose a Ward character. */
export function validTargets(state: GameState, p: 0 | 1, f: TargetFilter, sourceUid: number): number[] {
  const sides = f.side === "own" ? [p] : f.side === "opposing" ? [other(p)] : [p, other(p)];
  const zone = f.zone ?? "play";
  const types = f.types ?? (zone === "play" ? ["Character" as const] : undefined);
  const out: number[] = [];
  for (const side of sides) {
    for (const c of state.players[side][zone]) {
      if (types && !types.includes(getCard(c.defId).type)) continue;
      if (f.other && c.uid === sourceUid) continue;
      if (f.damaged && c.damage === 0) continue;
      if (zone === "play" && side !== p && hasKeyword(state, c, "Ward")) continue;
      out.push(c.uid);
    }
  }
  return out;
}

/** Who makes the choice for a targeted step. */
const chooserOf = (f: EffectFrame, t: TargetFilter): 0 | 1 =>
  t.chooser === "owner" && t.side === "opposing" ? other(f.player) : f.player;

export function pushFrame(
  state: GameState, p: 0 | 1, sourceUid: number, name: string, steps: EffectStep[], discardCard?: CardInstance,
): void {
  const frame: EffectFrame = { player: p, sourceUid, name, steps, index: 0, stage: "start", prevRan: false };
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
      if ("inChallenge" in ab.trigger && ab.trigger.inChallenge && !ev.inChallenge) continue;
      const w = "watch" in ab.trigger ? ab.trigger.watch : undefined;
      if (watches(w ?? "self", owner, card.uid, ev)) add(ab.name, ab.steps);
    }
    if (ev.kind === "quested" && ev.uid === card.uid && hasKeyword(state, card, "Support")) {
      add("Support", [{ effectId: "supportBoost", target: { side: "own", other: true }, optional: true }]);
    }
  }
}

/** Run resolution until it needs an answer, or there is nothing left to resolve. */
export function advance(state: GameState): void {
  for (let i = 0; i < MAX_STEPS; i++) {
    if (state.phase !== "gameOver") checkGameState(state);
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
  const skip = (): void => { f.index++; f.stage = "start"; f.prevRan = false; delete f.target; };
  if (step.ifPrevious && !f.prevRan) return skip();
  if (step.condition && !conditionHolds(state, step.condition, f.player, f.sourceUid)) return skip();
  const run = (targets: number[]): void => {
    f.index++; f.stage = "start"; f.prevRan = true; delete f.target; // move on first: the effect may set a pending choice or push a frame
    if (targets.length > 0) f.last = targets;
    runEffect(state, step, { player: f.player, sourceUid: f.sourceUid, targets });
  };
  if (step.target === "previous") { // same target(s) as the last targeted step
    const live = (f.last ?? []).filter((u) => findCard(state, u));
    if (live.length === 0) return skip();
    return run(live);
  }
  const filter = typeof step.target === "object" ? step.target : undefined;
  const options = filter ? validTargets(state, f.player, filter, f.sourceUid) : [];
  if (filter && options.length === 0) return skip(); // nothing to choose: the step does nothing
  if (step.optional && f.stage === "start") {
    state.pending = { kind: "confirm", player: f.player, sourceUid: f.sourceUid, name: f.name };
    return;
  }
  if (filter && f.stage !== "targeted") {
    if (options.length === 1) f.target = options[0] as number;
    else {
      state.pending = { kind: "target", player: chooserOf(f, filter), sourceUid: f.sourceUid, options };
      return;
    }
  }
  run(f.target === undefined ? [] : [f.target]);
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
      const top = state.players[pend.player].deck.slice(0, pend.n).map((c) => c.uid);
      for (const uid of top) moveCard(state, uid, uid === action.uid ? "hand" : "deck", "bottom"); // rest to the bottom, original order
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
      else { f.index++; f.stage = "start"; f.prevRan = false; delete f.target; } // declined: skip the step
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
