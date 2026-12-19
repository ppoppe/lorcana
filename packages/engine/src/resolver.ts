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
import { abilitiesOf, conditionHolds, eventMatches, hasKeyword, lore, matchesCard } from "./derived";
import { banishCard, canPayInk, checkGameState, finishTurn, moveCard, payInk } from "./game";
import { findCard, locate, other } from "./util";
import { shuffle } from "./rng";
import type {
  AbilityTrigger, Action, BagEntry, CardInstance, Count, EffectFrame, EffectStep, GameEvent,
  GameState, TargetFilter,
} from "./types";

const MAX_STEPS = 10_000; // runaway guard

/** Cards a step may choose (characters unless the filter says otherwise). Ward: opponents can't choose a Ward character. */
export function validTargets(state: GameState, p: 0 | 1, f: TargetFilter, sourceUid: number, last: number[] = []): number[] {
  if (f.maxCostOfPrevious) {
    const prev = last[0] === undefined ? undefined : findCard(state, last[0]);
    f = { ...f, maxCost: prev ? getCard(prev.card.defId).cost : 0 };
  }
  const zone = f.zone ?? "play";
  const who = { controller: p, sourceUid };
  const out: number[] = [];
  for (const side of [p, other(p)]) {
    for (const c of state.players[side][zone]) {
      if (!matchesCard(state, f, c, side, who, zone === "play" ? ["Character"] : undefined)) continue;
      if (zone === "play" && side !== p && !f.all && hasKeyword(state, c, "Ward")) continue;
      if (f.notPrevious && last.includes(c.uid)) continue;
      out.push(c.uid);
    }
  }
  return out;
}

/** Who makes the choice for a targeted step. */
const chooserOf = (f: EffectFrame, t: TargetFilter): 0 | 1 =>
  t.chooser === "owner" && t.side === "opposing" ? other(f.player) : f.player;

export function pushFrame(
  state: GameState, p: 0 | 1, sourceUid: number, name: string, steps: EffectStep[], discardCard?: CardInstance, eventUid?: number,
): void {
  const frame: EffectFrame = { player: p, sourceUid, name, steps, index: 0, stage: "start", prevRan: false };
  if (discardCard) frame.discardCard = discardCard;
  if (eventUid !== undefined) frame.eventUid = eventUid;
  state.frames.push(frame);
}

/** An action or song resolves right away, then goes to its owner's discard. */
export function startAction(state: GameState, p: 0 | 1, card: CardInstance): void {
  const def = getCard(card.defId);
  const steps = def.abilities.filter((a) => a.trigger.kind === "On" && a.trigger.event.event === "played" && a.trigger.event.subject.self).flatMap((a) => a.steps);
  pushFrame(state, p, card.uid, def.fullName, steps, card);
}

export function startAbility(state: GameState, p: 0 | 1, card: CardInstance, abilityIndex: number): void {
  const ab = abilitiesOf(state, card)[abilityIndex];
  if (!ab) throw new Error("No such ability");
  pushFrame(state, p, card.uid, ab.name, ab.steps);
}

/**
 * Record an event in the turn log and queue every triggered ability that watches it.
 * Cards in play are candidates; so is a banished card (it has just left play).
 */
export function emit(state: GameState, ev: GameEvent, subject: CardInstance, under?: CardInstance): void {
  state.turnLog.push(ev);
  const candidates: { owner: 0 | 1; card: CardInstance }[] = [];
  for (const o of [state.active, other(state.active)]) {
    for (const card of state.players[o].play) candidates.push({ owner: o, card });
  }
  if (ev.kind === "banished" || ev.kind === "left") candidates.push({ owner: ev.player, card: subject });
  if (under) candidates.push({ owner: ev.player, card: under }); // the card shifted onto: only its "when you shift onto this" abilities
  for (const { owner, card } of candidates) {
    const add = (name: string, steps: EffectStep[]): void => {
      state.bag.push({ id: state.nextUid++, player: owner, sourceUid: card.uid, defId: card.defId, name, steps, eventUid: ev.uid });
    };
    for (const ab of abilitiesOf(state, card)) {
      if (ab.trigger.kind !== "On" || !eventMatches(state, ab.trigger.event, ev, owner, card.uid)) continue;
      if (card === under && !ab.trigger.event.ontoSource) continue;
      if (ab.oncePerTurn) {
        const key = `${card.uid}:${ab.name}`;
        if (state.usedOnce.includes(key)) continue;
        state.usedOnce.push(key);
      }
      add(ab.name, ab.steps);
    }
  }
}

/** Queue every ability of the player's cards in play with this trigger ("at the start / end of your turn"). */
export function queueTurnTriggers(state: GameState, p: 0 | 1, kind: "StartOfTurn" | "EndOfTurn"): void {
  for (const card of state.players[p].play) {
    for (const ab of abilitiesOf(state, card)) {
      if (ab.trigger.kind === kind) state.bag.push({ id: state.nextUid++, player: p, sourceUid: card.uid, defId: card.defId, name: ab.name, steps: ab.steps });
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
    else if (takeFromBag(state)) continue;
    else if (state.passing) finishTurn(state); // end-of-turn triggers are done: the turn passes
    else return;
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
  if (step.repeat) { // "that many times": expand into separate steps, each with its own choice
    const k = countFor(state, f, step.repeat, []);
    const { repeat: _r, ...one } = step;
    f.steps = [...f.steps.slice(0, f.index), ...Array<EffectStep>(k).fill(one as EffectStep), ...f.steps.slice(f.index + 1)];
    return;
  }
  if (step.ifPrevious && !f.prevRan) return skip();
  if (step.unlessPrevious && f.prevRan) return skip();
  if (step.pay && !canPayInk(state, f.player, step.pay)) return skip();
  if (step.condition && !conditionHolds(state, step.condition, f.player, f.sourceUid, f.last)) return skip();
  const run = (targets: number[]): void => {
    f.index++; f.stage = "start"; f.prevRan = true; delete f.target; // move on first: the effect may set a pending choice or push a frame
    if (targets.length > 0) f.last = targets;
    if (step.pay) payInk(state, f.player, step.pay);
    if (step.effectId === "discardToBottom") f.moved = [...(f.moved ?? []), ...targets];
    if (typeof step.target === "object" && !step.target.all) targets = chosenBy(state, f, targets);
    const before = step.effectId === "heal" ? targets.reduce((n, u) => n + (findCard(state, u)?.card.damage ?? 0), 0) : 0;
    runEffect(state, step.scale ? scaled(step, countFor(state, f, step.scale, targets)) : step, { player: f.player, sourceUid: f.sourceUid, targets });
    if (step.effectId === "heal") f.healed = before - targets.reduce((n, u) => n + (findCard(state, u)?.card.damage ?? 0), 0);
  };
  const filter = typeof step.target === "object" ? step.target : undefined;
  const asker = step.askOpponent ? other(f.player) : filter ? chooserOf(f, filter) : f.player; // whose "you may" it is
  const options = filter ? validTargets(state, f.player, filter, f.sourceUid, f.last) : [];
  // Targets that need no choice: the last step's, the source card, the triggering card, or "all matching".
  let fixed: number[] | undefined;
  if (step.target === "previous") fixed = (f.last ?? []).filter((u) => findCard(state, u));
  else if (step.target === "self") fixed = findCard(state, f.sourceUid) ? [f.sourceUid] : [];
  else if (step.target === "trigger") fixed = f.eventUid !== undefined && findCard(state, f.eventUid) ? [f.eventUid] : [];
  else if (filter?.all) fixed = options;
  if (fixed) {
    if (fixed.length === 0) return skip();
    if (step.optional && f.stage === "start") {
      state.pending = { kind: "confirm", player: asker, sourceUid: f.sourceUid, name: f.name, ...(step.choice ? { choice: step.choice } : {}) };
      return;
    }
    return run(fixed);
  }
  if (filter && options.length === 0) return skip(); // nothing to choose: the step does nothing
  if (step.optional && f.stage === "start") {
    state.pending = { kind: "confirm", player: asker, sourceUid: f.sourceUid, name: f.name, ...(step.choice ? { choice: step.choice } : {}) };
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
  pushFrame(state, e.player, e.sourceUid, e.name, e.steps, undefined, e.eventUid);
}

/** Apply the player's answer to `state.pending`. */
export function answerPending(state: GameState, action: Action): void {
  const pend = state.pending;
  if (!pend) throw new Error("No pending choice");
  const f = state.frames[state.frames.length - 1];
  switch (pend.kind) {
    case "nameCard": {
      if (action.type !== "RESOLVE_CHOICE" || action.uid === undefined || !pend.options.includes(action.uid)) throw new Error("Name a card");
      const named = state.players[pend.player].deck.find((x) => x.uid === action.uid)?.defId;
      const top = state.players[pend.player].deck[0];
      if (top && top.defId === named && moveCard(state, top.uid, "inkwell")) {
        const placed = state.players[pend.player].inkwell.find((x) => x.uid === top.uid);
        if (placed) placed.exerted = true;
      }
      break;
    }
    case "reveal": {
      if (action.type !== "CONFIRM") throw new Error("Press OK when you have looked");
      break;
    }
    case "pickFromTop": {
      if (action.type !== "RESOLVE_CHOICE") throw new Error("Choose a card or take nothing");
      if (action.uid !== undefined && !pend.options.includes(action.uid)) throw new Error("Invalid choice");
      const owner = pend.deckOwner ?? pend.player;
      const top = state.players[owner].deck.slice(0, pend.n).map((c) => c.uid);
      if (pend.keep) { // "put it on either the top or the bottom": choosing the card keeps it on top
        if (action.uid === undefined) for (const uid of top) moveCard(state, uid, "deck", "bottom");
        break;
      }
      let left = top;
      if (action.uid !== undefined) {
        left = top.filter((u) => u !== action.uid);
        const taken = state.players[owner].deck.find((c) => c.uid === action.uid) as CardInstance;
        if (pend.to === "inkwell") {
          moveCard(state, taken.uid, "inkwell");
          const placed = state.players[owner].inkwell.find((c) => c.uid === taken.uid);
          if (placed) placed.exerted = true;
        } else if (pend.to === "top") left = top.filter((u) => u !== action.uid); // stays where it is; the rest go to the bottom below
        else moveCard(state, taken.uid, "hand");
        if (pend.slots && pend.to !== "top") { // one pick per slot: offer what is left for the remaining slots
          const slots = [...pend.slots];
          const who = { controller: pend.player, sourceUid: pend.sourceUid };
          const i = slots.findIndex((f) => matchesCard(state, f, taken, owner, who));
          if (i >= 0) slots.splice(i, 1);
          const rest = state.players[owner].deck.slice(0, left.length);
          const options = rest.filter((c) => slots.some((f) => matchesCard(state, f, c, owner, who))).map((c) => c.uid);
          if (slots.length > 0 && options.length > 0) {
            state.pending = { ...pend, n: left.length, options, slots };
            return;
          }
        }
      }
      const mode = pend.rest ?? "bottom";
      if (mode === "bottom") for (const uid of left) moveCard(state, uid, "deck", "bottom"); // rest to the bottom, original order
      else if (mode === "shuffle") shuffle(state.players[owner].deck, state);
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

/** How many of what a step's `scale` asks for. */
function countFor(state: GameState, f: EffectFrame, c: Count, targets: number[]): number {
  if (c.kind === "movedPrincess") return (f.moved ?? []).some((u) => (findCard(state, u) ? getCard(findCard(state, u)!.card.defId).classifications.includes("Princess") : false)) ? 1 : 0;
  if (c.kind === "moved") return (f.moved ?? []).length;
  if (c.kind === "healed") return f.healed ?? 0;
  if (c.kind === "previousLore") { const p = f.last?.[0] === undefined ? undefined : findCard(state, f.last[0]); return p ? getCard(p.card.defId).lore ?? 0 : 0; }
  if (c.kind === "sourceLore") { const s = findCard(state, f.sourceUid); return s ? lore(state, s.card) : 0; }
  if (c.kind === "targetDamage") return targets[0] === undefined ? 0 : findCard(state, targets[0])?.card.damage ?? 0;
  const who = { controller: f.player, sourceUid: f.sourceUid };
  let n = 0;
  if (c.kind !== "cards") return 0;
  for (const p of [0, 1] as const) for (const x of state.players[p].play) if (matchesCard(state, c.filter, x, p, who, ["Character"])) n++;
  return n;
}

/** The step with its amount multiplied (draw/lore/damage/heal `n`, a stat change, or a discount). */
function scaled(step: EffectStep, k: number): EffectStep {
  const p = step.params as Record<string, unknown> | undefined;
  if (!p) return step;
  const out: Record<string, unknown> = { ...p };
  if (typeof p.n === "number") out.n = p.n * k;
  if (typeof p.ink === "number") out.ink = p.ink * k;
  const mod = p.mod as { kind?: string; amount?: number } | undefined;
  if (mod?.kind === "stat" && typeof mod.amount === "number") out.mod = { ...mod, amount: mod.amount * k };
  return { ...step, params: out } as EffectStep;
}

/**
 * Opponents' cards chosen by this step: tell watchers ("chosen" event: Archimedes) and apply Vanish
 * (an action that chooses a Vanish character banishes it instead). Returns the targets left.
 */
function chosenBy(state: GameState, f: EffectFrame, targets: number[]): number[] {
  const out: number[] = [];
  for (const uid of targets) {
    const t = findCard(state, uid);
    if (!t || t.zone !== "play" || t.p === f.player) { out.push(uid); continue; }
    emit(state, { kind: "chosen", player: t.p, uid, defId: t.card.defId, cardType: getCard(t.card.defId).type }, t.card);
    if (f.discardCard && hasKeyword(state, t.card, "Vanish")) banishCard(state, t.p, t.card);
    else out.push(uid);
  }
  return out;
}
