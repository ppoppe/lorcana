import { abilitiesOf, actionCost, findCard, getCard, hasFlag, hasKeyword, other, playPrice } from "../../engine/src/index";
import type { Action, CardInstance, GameState } from "../../engine/src/index";
import { cardName } from "./game";

/** The card an action is "about", i.e. the card a player taps to start it. */
export function sourceUid(a: Action): number | undefined {
  switch (a.type) {
    case "INK_CARD": case "PLAY_CARD": case "QUEST": case "MOVE_TO_LOCATION": case "USE_ABILITY": return a.uid;
    case "CHALLENGE": return a.attacker;
    case "SING_SONG": return a.songUid;
    default: return undefined;
  }
}

export interface Option {
  label: string;
  detail?: string;
  /** Run immediately. */
  action?: Action;
  /** Or: enter target mode, where tapping a card (keyed by uid) runs its action. */
  targets?: Map<number, Action>;
  prompt?: string;
  off?: boolean;
}

export const readyInk = (state: GameState, p: 0 | 1): number => state.players[p].inkwell.filter((c) => !c.exerted).length;

/** What the player may do with one of their cards, from the legal actions. Unavailable choices are listed greyed out with a reason. */
export function optionsFor(state: GameState, uid: number, legal: Action[]): Option[] {
  const mine = legal.filter((a) => sourceUid(a) === uid);
  const found = findCard(state, uid);
  if (!found) return [];
  const { p, zone, card } = found;
  const def = getCard(card.defId);
  const opts: Option[] = [];
  const targetsBy = (pick: (a: Action) => number | undefined): Map<number, Action> => {
    const m = new Map<number, Action>();
    for (const a of mine) { const t = pick(a); if (t !== undefined) m.set(t, a); }
    return m;
  };
  if (zone === "hand") {
    const play = mine.find((a) => a.type === "PLAY_CARD" && a.shiftOnto === undefined && !a.exerted && !a.alt);
    const price = playPrice(state, card);
    if (play) opts.push({ label: def.type === "Character" || def.type === "Item" || def.type === "Location" ? "Play" : "Cast", detail: `${price} ink`, action: play });
    else opts.push({ label: "Play", detail: price > readyInk(state, p) ? `needs ${price} ink` : "not now", off: true });
    const exerted = mine.find((a) => a.type === "PLAY_CARD" && a.exerted);
    if (exerted) opts.push({ label: "Play exerted", detail: `${price} ink`, action: exerted });
    const alts = mine.filter((a) => a.type === "PLAY_CARD" && a.alt);
    const altFirst = alts[0];
    if (altFirst && altFirst.type === "PLAY_CARD" && altFirst.alt) {
      if (altFirst.alt.length === 1) opts.push({ label: "Play free…", detail: "banish an item", targets: targetsBy((a) => (a.type === "PLAY_CARD" ? a.alt?.[0] : undefined)), prompt: `Banish which item to play ${def.fullName}?` });
      else opts.push({ label: "Play free", detail: `exert ${altFirst.alt.length} items`, action: altFirst });
    }
    const shifts = targetsBy((a) => (a.type === "PLAY_CARD" ? a.shiftOnto : undefined));
    if (shifts.size) opts.push({ label: "Shift onto…", targets: shifts, prompt: `Shift ${def.fullName} onto…` });
    const sing = targetsBy((a) => (a.type === "SING_SONG" ? a.singerUid : undefined));
    if (sing.size) opts.push({ label: "Sing…", detail: "choose singer", targets: sing, prompt: `Who sings ${def.fullName}?` });
    const ink = mine.find((a) => a.type === "INK_CARD");
    if (ink) opts.push({ label: "Add to inkwell", action: ink });
    else opts.push({ label: "Add to inkwell", detail: !def.inkable ? "not inkable" : state.players[p].inkedThisTurn ? "already inked" : "not now", off: true });
  } else if (zone === "play") {
    const quest = mine.find((a) => a.type === "QUEST");
    if (quest) opts.push({ label: "Quest", detail: def.lore ? `+${def.lore} lore` : undefined, action: quest });
    const fights = targetsBy((a) => (a.type === "CHALLENGE" ? a.defender : undefined));
    if (fights.size) opts.push({ label: "Challenge…", detail: "pick a target", targets: fights, prompt: `${def.fullName} challenges…` });
    const moves = targetsBy((a) => (a.type === "MOVE_TO_LOCATION" ? a.locationUid : undefined));
    if (moves.size) opts.push({ label: "Move to location…", targets: moves, prompt: `Move ${def.fullName} to…` });
    for (const a of mine) {
      if (a.type !== "USE_ABILITY") continue;
      opts.push({ label: abilitiesOf(state, card)[a.abilityIndex]?.name ?? "Ability", detail: "ability", action: a });
    }
  }
  return opts;
}

/** Why `uid` can't quest, in plain words; undefined if it can. */
export function whyCantQuest(state: GameState, uid: number): string | undefined {
  const f = findCard(state, uid);
  if (!f || f.zone !== "play") return undefined;
  const c = f.card, def = getCard(c.defId);
  if (def.type !== "Character") return `${def.name} isn't a character`;
  if (c.exerted) return `${def.name} is exerted`;
  if (!c.dry) return `${def.name} was just played`;
  if (hasFlag(state, c, "cantQuest")) return `${def.name} can't quest this turn`;
  if (actionCost(state, c, "quest") > readyInk(state, f.p)) return `${def.name} needs more ink to quest`;
  return undefined;
}

/** Why `attackerUid` can't challenge (`defenderUid`, or anything when omitted), in plain words; undefined if it can. Mirrors the engine's challenge rules. */
export function whyCantChallenge(state: GameState, attackerUid: number, defenderUid?: number): string | undefined {
  const f = findCard(state, attackerUid);
  if (!f || f.zone !== "play") return undefined;
  const at = f.card, p = f.p, name = getCard(at.defId).name;
  if (getCard(at.defId).type !== "Character") return `${name} isn't a character`;
  if (at.exerted) return `${name} is exerted`;
  if (!at.dry && !hasKeyword(state, at, "Rush")) return `${name} was just played (needs Rush to challenge right away)`;
  if (hasFlag(state, at, "cantChallenge")) return `${name} can't challenge right now`;
  if (actionCost(state, at, "challenge") > readyInk(state, p)) return `${name} needs more ink to challenge`;
  const foes = state.players[other(p)].play;
  const reach = (x: CardInstance): boolean => !hasKeyword(state, x, "Evasive") || hasKeyword(state, at, "Evasive");
  const why = (d: CardInstance): string | undefined => {
    const dd = getCard(d.defId);
    if (dd.type === "Location") return undefined;
    if (dd.type !== "Character") return `${dd.name} can't be challenged`;
    if (!d.exerted) return `${dd.name} is ready: only exerted characters can be challenged`;
    if (!reach(d)) return `${dd.name} has Evasive: only Evasive characters can challenge it`;
    const guard = foes.find((x) => x.exerted && x.uid !== d.uid && getCard(x.defId).type === "Character" && hasKeyword(state, x, "Bodyguard") && reach(x));
    if (guard && !hasKeyword(state, d, "Bodyguard")) return `${getCard(guard.defId).name} has Bodyguard and must be challenged first`;
    return undefined;
  };
  if (defenderUid !== undefined) { const d = foes.find((x) => x.uid === defenderUid); return d ? why(d) : undefined; }
  if (foes.length === 0) return "the opponent has nothing in play to challenge";
  const reasons = foes.map(why);
  if (reasons.some((r) => r === undefined)) return undefined;
  return foes.every((d) => !d.exerted) ? "the opponent's characters are all ready: only exerted characters can be challenged" : reasons[0];
}

/** Why tapping a card did nothing (shown as a brief toast). */
export function whyNot(state: GameState, uid: number): string {
  const f = findCard(state, uid);
  if (!f) return "";
  const def = getCard(f.card.defId);
  if (f.zone === "hand") {
    const price = playPrice(state, f.card);
    if (price > readyInk(state, f.p)) return `${def.name}: needs ${price} ink, you have ${readyInk(state, f.p)}`;
    return `${def.name} can't be played right now`;
  }
  if (f.zone === "play") {
    if (def.type !== "Character") return `${def.name} has nothing to do right now`;
    if (f.card.exerted) return `${def.name} is exerted`;
    if (!f.card.dry) return `${def.name} was just played`;
    return `${def.name} can't quest (${whyCantQuest(state, uid)?.replace(`${def.name} `, "") ?? "not now"}) or challenge (${whyCantChallenge(state, uid) ?? "no legal target"})`;
  }
  return `${cardName(state, uid)} has no legal moves`;
}

/** What dropping a card means. `zone` is the drop zone under the finger ("play", "ink", "quest"), `onCard` another card under it. Returns the move to make, or the reason it can't be done. */
export function dropAction(state: GameState, legal: Action[], uid: number, drop: { zone?: string; onCard?: number }, viewer: 0 | 1): { act: Action } | { pick: number } | { why: string } | undefined {
  const opts = optionsFor(state, uid, legal);
  if (drop.onCard !== undefined) {
    for (const o of opts) { const a = o.targets?.get(drop.onCard); if (a) return { act: a }; }
  }
  const inHand = state.players[viewer].hand.some((c) => c.uid === uid);
  if (drop.zone === "quest" && !inHand) { // a character dropped on your lore box quests
    const q = legal.find((m) => m.type === "QUEST" && m.uid === uid);
    return q ? { act: q } : { why: `Can't quest: ${whyCantQuest(state, uid) ?? "not now"}` };
  }
  if (drop.onCard !== undefined && !inHand) { // a character dropped on a card that gives no legal move: say why
    const t = drop.onCard;
    const theirs = state.players[other(viewer)].play.some((c) => c.uid === t);
    return { why: theirs ? `Can't challenge: ${whyCantChallenge(state, uid, t) ?? "not now"}` : "Can't drop it there" };
  }
  if (drop.zone === "play" && inHand && legal.some((m) => m.type === "PLAY_CARD" && m.uid === uid && m.exerted)) return { pick: uid }; // more than one way to play it (e.g. enter exerted): ask
  if (drop.zone && inHand) {
    const a = legal.find((m) => (drop.zone === "play" ? m.type === "PLAY_CARD" && m.uid === uid && m.shiftOnto === undefined && !m.exerted && !m.alt : m.type === "INK_CARD" && m.uid === uid));
    if (a) return { act: a };
    return { why: drop.zone === "ink" ? `Can't ink that: ${opts.find((o) => o.label === "Add to inkwell")?.detail ?? "not now"}` : whyNot(state, uid) };
  }
  return undefined;
}
