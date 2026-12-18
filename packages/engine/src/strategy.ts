/**
 * Strategies: bots that score every legal action; the highest score is played.
 *
 * `ScriptedStrategy` runs a plain-data `StrategyDef` (see data/strategies/*.json):
 *   score of an action = base[kind of action] + the sum of the scores of every rule that applies to it
 *                        + a card note, if the card has one.
 * Rules are written in a small fixed vocabulary (`CONDITIONS`), e.g. "the challenge banishes their character".
 * Choices a card asks for (pick a target, "you may", look at the top cards) use built-in logic.
 */
import { nextFloat } from "./rng";
import { actingPlayer, createGame, legalActions, reduce } from "./game";
import { cost, getKeyword, hasKeyword, lore, playPrice, strength, willpower } from "./derived";
import { getCard, implementedCards } from "./registry";
import { findCard, other } from "./util";
import type { Action, CardInstance, EffectStep, GameState, Keyword, PendingChoice } from "./types";

export interface ScoredAction { action: Action; score: number; why: string[] }

export interface Strategy {
  name: string;
  /** Uids of the cards in the opening hand to send back (empty = keep). */
  chooseMulligan(hand: CardInstance[], state: GameState): number[];
  /** One entry per legal action, in the same order. */
  evaluateActions(state: GameState, legal: Action[]): ScoredAction[];
}

// ---- the data format ---------------------------------------------------------------------------

/** What kind of move an action is. Rules and base scores are written per kind. */
export const ACTION_KINDS = [
  "ink", "play-character", "play-action", "play-song", "play-item", "play-location",
  "shift", "sing", "quest", "challenge", "move", "ability", "pass",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export interface Rule {
  id?: string; // a child strategy's rule with the same id replaces the parent's
  note?: string; // plain-English reason, shown when explaining a decision
  do: ActionKind | "any";
  when?: string | string[]; // all must hold (from CONDITIONS); default: always
  score: number; // added to the action's score when the rule applies (may be negative)
}

export interface StrategyDef {
  name: string;
  description?: string;
  extends?: string; // name of another strategy to start from
  base?: Partial<Record<ActionKind, number>>; // starting score per kind of move
  mulliganKeepCost?: number; // opening hand: send back cards costing more than this
  mulliganMaxReturn?: number;
  rules?: Rule[];
  cards?: Record<string, { play?: number; ink?: number }>; // per-card notes, by card name or full name
}

export const DEFAULT_BASE: Record<ActionKind, number> = {
  ink: 50, "play-character": 40, "play-action": 35, "play-song": 30, "play-item": 35, "play-location": 30,
  shift: 45, sing: 45, quest: 30, challenge: -10, move: 5, ability: 25, pass: 0,
};

// ---- the vocabulary ----------------------------------------------------------------------------

/** What a rule's conditions can look at: the state and the action being scored. */
interface Ctx {
  state: GameState;
  me: 0 | 1;
  kind: ActionKind;
  card?: CardInstance; // the card played / inked / sung, or the character that quests / challenges / moves / uses an ability
  target?: CardInstance; // the defender of a challenge, or the location moved to
  legal: Action[];
}

interface ConditionDef {
  template: string; // "N" stands for a whole number
  help: string;
  test: (c: Ctx, n: number) => boolean;
}

const opponent = (c: Ctx): 0 | 1 => other(c.me);
const myPlay = (c: Ctx): CardInstance[] => c.state.players[c.me].play;
const isChar = (x: CardInstance): boolean => getCard(x.defId).type === "Character";
const myHand = (c: Ctx): CardInstance[] => c.state.players[c.me].hand;

/** Damage a hit of `power` really does to `to` (Resist reduces it). */
const hit = (c: Ctx, to: CardInstance, power: number): number => Math.max(0, power - (getKeyword(c.state, to, "Resist")?.value ?? 0));
const remaining = (c: Ctx, x: CardInstance): number => willpower(c.state, x) - x.damage;

/** Could one of the opponent's characters banish `x` by challenging it next turn? */
function endangered(c: Ctx, x: CardInstance): boolean {
  const evasive = hasKeyword(c.state, x, "Evasive");
  return c.state.players[opponent(c)].play.some((o) => {
    if (!isChar(o) || (evasive && !hasKeyword(c.state, o, "Evasive"))) return false;
    return hit(c, x, strength(c.state, o) + (getKeyword(c.state, o, "Challenger")?.value ?? 0)) >= remaining(c, x);
  });
}

const maxPlayPrice = (c: Ctx): number =>
  Math.max(-1, ...c.legal.flatMap((a) => {
    if (a.type !== "PLAY_CARD" || a.shiftOnto !== undefined) return [];
    const h = myHand(c).find((x) => x.uid === a.uid);
    return h ? [playPrice(c.state, h)] : [];
  }));

const KEYWORDS: Keyword["kind"][] = ["Rush", "Evasive", "Ward", "Bodyguard", "Support", "Reckless", "Challenger", "Singer", "Resist", "Shift"];

export const CONDITIONS: ConditionDef[] = [
  { template: "always", help: "Always true.", test: () => true },
  { template: "I am ahead on lore", help: "I have more lore than the opponent.", test: (c) => c.state.players[c.me].lore > c.state.players[opponent(c)].lore },
  { template: "I am behind on lore", help: "I have less lore than the opponent.", test: (c) => c.state.players[c.me].lore < c.state.players[opponent(c)].lore },
  { template: "I am within N lore of winning", help: "I need N lore or fewer to reach 20.", test: (c, n) => 20 - c.state.players[c.me].lore <= n },
  { template: "the opponent is within N lore of winning", help: "The opponent needs N lore or fewer to reach 20.", test: (c, n) => 20 - c.state.players[opponent(c)].lore <= n },
  { template: "my ink is below N", help: "I have fewer than N cards in my inkwell.", test: (c, n) => c.state.players[c.me].inkwell.length < n },
  { template: "my ink is N or more", help: "I have at least N cards in my inkwell.", test: (c, n) => c.state.players[c.me].inkwell.length >= n },
  { template: "it is turn N or later", help: "The game is on turn N or later (both players' turns count).", test: (c, n) => c.state.turn >= n },
  { template: "I have N or more characters in play", help: "Counts my characters.", test: (c, n) => myPlay(c).filter(isChar).length >= n },
  { template: "the opponent has N or more characters in play", help: "Counts their characters.", test: (c, n) => c.state.players[opponent(c)].play.filter(isChar).length >= n },
  { template: "it is as expensive as I can afford", help: "Of the cards I can play right now, this one costs the most.",
    test: (c) => !!c.card && (c.kind.startsWith("play-") || c.kind === "shift") && playPrice(c.state, c.card) === maxPlayPrice(c) },
  { template: "it costs N or less", help: "The card's cost is N or less.", test: (c, n) => !!c.card && cost(c.state, c.card) <= n },
  { template: "it costs N or more", help: "The card's cost is N or more.", test: (c, n) => !!c.card && cost(c.state, c.card) >= n },
  { template: "it is my most expensive card in hand", help: "No card in my hand costs more.",
    test: (c) => !!c.card && myHand(c).every((x) => cost(c.state, x) <= cost(c.state, c.card as CardInstance)) },
  { template: "it is my cheapest card in hand", help: "No card in my hand costs less.",
    test: (c) => !!c.card && myHand(c).every((x) => cost(c.state, x) >= cost(c.state, c.card as CardInstance)) },
  ...KEYWORDS.map((k): ConditionDef => ({
    template: `it has ${k}`, help: `The card has ${k}.`, test: (c) => !!c.card && hasKeyword(c.state, c.card, k),
  })),
  { template: "the character is safe from challenges", help: "No opposing character could banish it by challenging next turn.",
    test: (c) => !!c.card && isChar(c.card) && !endangered(c, c.card) },
  { template: "the character has N or more lore", help: "The questing character's lore is N or more.", test: (c, n) => !!c.card && lore(c.state, c.card) >= n },
  { template: "this quest wins the game", help: "Questing brings me to 20 lore.",
    test: (c) => c.kind === "quest" && !!c.card && c.state.players[c.me].lore + lore(c.state, c.card) >= 20 },
  { template: "the challenge banishes their character", help: "My attacker deals enough damage to banish the defender.",
    test: (c) => c.kind === "challenge" && !!c.card && !!c.target &&
      hit(c, c.target, strength(c.state, c.card) + (getKeyword(c.state, c.card, "Challenger")?.value ?? 0)) >= remaining(c, c.target) },
  { template: "my character survives the challenge", help: "The defender can't deal enough damage to banish my attacker (locations never fight back).",
    test: (c) => c.kind === "challenge" && !!c.card && !!c.target &&
      (getCard(c.target.defId).type === "Location" || hit(c, c.card, strength(c.state, c.target)) < remaining(c, c.card)) },
  { template: "their character has N or more lore", help: "The defender's lore is N or more.", test: (c, n) => c.kind === "challenge" && !!c.target && lore(c.state, c.target) >= n },
  { template: "the target is a location", help: "The defender is a location.", test: (c) => !!c.target && getCard(c.target.defId).type === "Location" },
];

interface Compiled { def: ConditionDef; n: number }

/** Match a condition sentence against the vocabulary ("my ink is below 5" -> template "my ink is below N"). */
export function parseCondition(text: string): Compiled | undefined {
  const norm = text.trim().replace(/\s+/g, " ").toLowerCase();
  for (const def of CONDITIONS) {
    const re = new RegExp(`^${def.template.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\bn\b/g, "(\\d+)")}$`);
    const m = re.exec(norm);
    if (m) return { def, n: m[1] === undefined ? 0 : Number(m[1]) };
  }
  return undefined;
}

function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) (d[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    (d[i] as number[])[j] = Math.min(
      (d[i - 1] as number[])[j]! + 1, (d[i] as number[])[j - 1]! + 1,
      (d[i - 1] as number[])[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return (d[a.length] as number[])[b.length] as number;
}

const closest = (text: string, options: string[]): string | undefined =>
  [...options].sort((x, y) => distance(text.toLowerCase(), x.toLowerCase()) - distance(text.toLowerCase(), y.toLowerCase()))[0];

// ---- loading and checking definitions ------------------------------------------------------------

export type StrategyLibrary = Record<string, StrategyDef>;

/** Collapse `extends` chains into one definition. Child values win; rules with the same id are replaced. */
export function resolveStrategy(def: StrategyDef, library: StrategyLibrary, seen: string[] = []): StrategyDef {
  if (!def.extends) return def;
  if (seen.includes(def.name)) throw new Error(`Strategy "${def.name}" extends itself (${[...seen, def.name].join(" -> ")})`);
  const parentDef = library[def.extends];
  if (!parentDef) throw new Error(`Strategy "${def.name}" extends unknown strategy "${def.extends}"`);
  const parent = resolveStrategy(parentDef, library, [...seen, def.name]);
  const rules = [...(parent.rules ?? [])];
  for (const r of def.rules ?? []) {
    const i = r.id ? rules.findIndex((p) => p.id === r.id) : -1;
    if (i >= 0) rules[i] = r; else rules.push(r);
  }
  const { extends: _drop, ...mine } = def;
  return {
    ...parent, ...mine,
    base: { ...parent.base, ...def.base },
    cards: { ...parent.cards, ...def.cards },
    rules,
  };
}

/** Human-friendly problems with a definition (empty = fine). Suggests the closest valid wording. */
export function validateStrategy(def: StrategyDef, library: StrategyLibrary = {}): string[] {
  const errors: string[] = [];
  let r: StrategyDef;
  try { r = resolveStrategy(def, library); } catch (e) { return [(e as Error).message]; }
  const templates = CONDITIONS.map((c) => c.template);
  for (const k of Object.keys(r.base ?? {})) {
    if (!(ACTION_KINDS as readonly string[]).includes(k)) errors.push(`base: unknown kind "${k}" (choose from: ${ACTION_KINDS.join(", ")})`);
  }
  (r.rules ?? []).forEach((rule, i) => {
    const label = `rule ${rule.id ?? i + 1}`;
    if (rule.do !== "any" && !(ACTION_KINDS as readonly string[]).includes(rule.do)) errors.push(`${label}: unknown "do" "${rule.do}" (choose from: ${[...ACTION_KINDS, "any"].join(", ")})`);
    if (typeof rule.score !== "number" || !Number.isFinite(rule.score)) errors.push(`${label}: "score" must be a number`);
    for (const w of Array.isArray(rule.when) ? rule.when : rule.when ? [rule.when] : []) {
      if (!parseCondition(w)) errors.push(`${label}: unknown condition "${w}"${hint(w, templates)}`);
    }
  });
  for (const name of Object.keys(r.cards ?? {})) {
    if (!Object.values(implementedCards).some((c) => c.name === name || c.fullName === name)) errors.push(`cards: no implemented card called "${name}"`);
  }
  return errors;
}
const hint = (text: string, options: string[]): string => {
  const best = closest(text, options);
  return best ? ` - did you mean "${best}"?` : "";
};

// ---- the scripted strategy -----------------------------------------------------------------------

interface CompiledRule { rule: Rule; when: Compiled[] }

export class ScriptedStrategy implements Strategy {
  readonly name: string;
  private readonly base: Record<ActionKind, number>;
  private readonly rules: CompiledRule[];
  private readonly def: StrategyDef;

  /** Throws with every problem listed if the definition is invalid. */
  constructor(def: StrategyDef, library: StrategyLibrary = {}) {
    const problems = validateStrategy(def, library);
    if (problems.length > 0) throw new Error(`Invalid strategy "${def.name}":\n- ${problems.join("\n- ")}`);
    this.def = resolveStrategy(def, library);
    this.name = def.name;
    this.base = { ...DEFAULT_BASE, ...this.def.base };
    this.rules = (this.def.rules ?? []).map((rule) => ({
      rule, when: (Array.isArray(rule.when) ? rule.when : rule.when ? [rule.when] : []).map((w) => parseCondition(w) as Compiled),
    }));
  }

  chooseMulligan(hand: CardInstance[], state: GameState): number[] {
    const keep = this.def.mulliganKeepCost ?? 4;
    const max = this.def.mulliganMaxReturn ?? 3;
    return hand
      .filter((c) => cost(state, c) > keep)
      .sort((a, b) => cost(state, b) - cost(state, a))
      .slice(0, max)
      .map((c) => c.uid);
  }

  evaluateActions(state: GameState, legal: Action[]): ScoredAction[] {
    if (state.pending) return scoreChoice(state, state.pending, legal);
    const me = actingPlayer(state);
    if (state.phase === "mulligan") {
      const want = new Set(this.chooseMulligan(state.players[me].hand, state));
      return legal.map((action) => {
        if (action.type !== "MULLIGAN") return { action, score: 0, why: [] };
        const diff = state.players[me].hand.filter((c) => want.has(c.uid) !== action.uids.includes(c.uid)).length;
        return { action, score: -diff, why: [`${diff} cards differ from my preferred mulligan`] };
      });
    }
    return legal.map((action) => this.scoreOne(state, me, action, legal));
  }

  private scoreOne(state: GameState, me: 0 | 1, action: Action, legal: Action[]): ScoredAction {
    const ctx = describe(state, me, action, legal);
    if (!ctx) return { action, score: 0, why: [] };
    let score = this.base[ctx.kind];
    const why = [`${ctx.kind} starts at ${score}`];
    for (const { rule, when } of this.rules) {
      if (rule.do !== "any" && rule.do !== ctx.kind) continue;
      if (!when.every((w) => w.def.test(ctx, w.n))) continue;
      score += rule.score;
      why.push(`${rule.note ?? rule.id ?? rule.when ?? "rule"}: ${rule.score >= 0 ? "+" : ""}${rule.score}`);
    }
    const note = ctx.card && this.cardNote(ctx.card);
    if (note) {
      const bonus = ctx.kind === "ink" ? note.ink : ctx.kind.startsWith("play-") || ctx.kind === "shift" || ctx.kind === "sing" ? note.play : undefined;
      if (bonus) { score += bonus; why.push(`card note for ${getCard(ctx.card!.defId).name}: ${bonus >= 0 ? "+" : ""}${bonus}`); }
    }
    return { action, score, why };
  }

  private cardNote(card: CardInstance): { play?: number; ink?: number } | undefined {
    const d = getCard(card.defId);
    return this.def.cards?.[d.fullName] ?? this.def.cards?.[d.name];
  }
}

/** Work out what kind of move an action is and which cards it involves. Undefined for choices and mulligans. */
function describe(state: GameState, me: 0 | 1, action: Action, legal: Action[]): Ctx | undefined {
  const pl = state.players[me];
  const opp = state.players[other(me)];
  const inHand = (uid: number): CardInstance | undefined => pl.hand.find((c) => c.uid === uid);
  const inPlay = (uid: number): CardInstance | undefined => pl.play.find((c) => c.uid === uid);
  const mk = (kind: ActionKind, card?: CardInstance, target?: CardInstance): Ctx => {
    const c: Ctx = { state, me, kind, legal };
    if (card) c.card = card;
    if (target) c.target = target;
    return c;
  };
  switch (action.type) {
    case "INK_CARD": return mk("ink", inHand(action.uid));
    case "PLAY_CARD": {
      const c = inHand(action.uid);
      if (!c) return undefined;
      if (action.shiftOnto !== undefined) return mk("shift", c);
      return mk(`play-${getCard(c.defId).type.toLowerCase()}` as ActionKind, c);
    }
    case "SING_SONG": return mk("sing", inHand(action.songUid));
    case "QUEST": return mk("quest", inPlay(action.uid));
    case "CHALLENGE": return mk("challenge", inPlay(action.attacker), opp.play.find((c) => c.uid === action.defender));
    case "MOVE_TO_LOCATION": return mk("move", inPlay(action.uid), inPlay(action.locationUid));
    case "USE_ABILITY": return mk("ability", inPlay(action.uid));
    case "PASS_TURN": return mk("pass");
    default: return undefined;
  }
}

// ---- built-in logic for choices a card asks for ----------------------------------------------------

const value = (state: GameState, c: CardInstance): number => lore(state, c) * 2 + strength(state, c) + willpower(state, c) * 0.5;

/** Does the step being resolved hurt the card it targets (damage, banish, exert, penalties)? */
function isHarmful(step: EffectStep | undefined): boolean {
  if (!step) return false;
  switch (step.effectId) {
    case "damage": case "banish": case "exert": return true;
    case "addMod": {
      const m = step.params.mod;
      return (m.kind === "stat" && m.amount < 0) || m.kind === "flag";
    }
    default: return false;
  }
}

function scoreChoice(state: GameState, pend: PendingChoice, legal: Action[]): ScoredAction[] {
  switch (pend.kind) {
    case "confirm": // "you may": yes
      return legal.map((action) => ({ action, score: action.type === "CONFIRM" && action.accept ? 10 : 0, why: ["optional effects are worth taking"] }));
    case "order":
      return legal.map((action, i) => ({ action, score: -i, why: ["first waiting ability"] }));
    case "nameCard":
      return legal.map((action, i) => ({ action, score: -i, why: ["any name will do"] }));
    case "reveal":
      return legal.map((action) => ({ action, score: 0, why: ["just look"] }));
    case "pickFromTop":
      return legal.map((action) => {
        const c = action.type === "RESOLVE_CHOICE" && action.uid !== undefined ? state.players[pend.deckOwner ?? pend.player].deck.find((x) => x.uid === action.uid) : undefined;
        return { action, score: c ? 1 + cost(state, c) : 0, why: [c ? "take the most expensive option" : "take nothing"] };
      });
    case "target": {
      const frame = state.frames[state.frames.length - 1];
      const step = frame?.steps[frame.index];
      const harmful = isHarmful(step);
      return legal.map((action) => {
        const f = action.type === "RESOLVE_CHOICE" && action.uid !== undefined ? findCard(state, action.uid) : undefined;
        if (!f) return { action, score: 0, why: [] };
        const mine = f.p === pend.player;
        const v = f.zone === "play" ? value(state, f.card) : cost(state, f.card);
        const id = step?.effectId;
        let score: number; let why: string;
        if (id === "discard") { score = mine ? -v : v; why = mine ? "discard my least valuable card" : "discard their most valuable card"; }
        else if (id === "bounce") { score = mine ? f.card.damage * 4 - v : -20; why = "return my damaged or cheap card"; }
        else if (id === "discardToDeck") { score = v; why = "the best card from my discard"; }
        else if (harmful) {
          const kills = id === "damage" && step?.effectId === "damage" && step.params.n >= willpower(state, f.card) - f.card.damage;
          score = mine ? -100 : v + (kills ? 50 : 0); why = "hurt their most valuable character";
        } else {
          score = mine ? v + (id === "ready" && f.card.exerted ? 10 : 0) + (id === "heal" ? f.card.damage * 3 : 0) : -100; why = "help my best character";
        }
        return { action, score, why: [why] };
      });
    }
  }
}

// ---- bots ----------------------------------------------------------------------------------------

/** Picks any legal action at random (own seeded generator, so runs are reproducible). */
export class RandomBot implements Strategy {
  readonly name = "Random";
  private readonly rng: { rngState: number };
  constructor(seed = 1) { this.rng = { rngState: seed >>> 0 }; }
  chooseMulligan(): number[] { return []; }
  evaluateActions(_state: GameState, legal: Action[]): ScoredAction[] {
    return legal.map((action) => ({ action, score: nextFloat(this.rng), why: ["random"] }));
  }
}

/** The action a strategy would play now (highest score; the first of equals). */
export function chooseAction(strategy: Strategy, state: GameState): Action {
  const me = actingPlayer(state);
  if (state.phase === "mulligan" && !state.pending) {
    return { type: "MULLIGAN", uids: strategy.chooseMulligan(state.players[me].hand, state) };
  }
  const legal = legalActions(state);
  const scored = strategy.evaluateActions(state, legal);
  let best = scored[0];
  for (const s of scored) if (!best || s.score > best.score) best = s;
  if (!best) throw new Error("No legal action");
  return best.action;
}

export interface MatchResult { state: GameState; steps: number; finished: boolean }

/** Play one game between two strategies (index = player number) until someone wins or `maxSteps` is reached. */
export function playGame(
  strategies: [Strategy, Strategy], decks: [string[], string[]], seed: number, first: 0 | 1 = 0, maxSteps = 5000,
): MatchResult {
  let state = createGame(decks, seed, first);
  let steps = 0;
  while (state.phase !== "gameOver" && steps < maxSteps) {
    state = reduce(state, chooseAction(strategies[actingPlayer(state)], state));
    steps++;
  }
  return { state, steps, finished: state.phase === "gameOver" };
}
