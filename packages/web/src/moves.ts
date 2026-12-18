import { abilitiesOf, findCard, getCard, playPrice } from "../../engine/src/index";
import type { Action, GameState } from "../../engine/src/index";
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
    const play = mine.find((a) => a.type === "PLAY_CARD" && a.shiftOnto === undefined && !a.exerted);
    const price = playPrice(state, card);
    if (play) opts.push({ label: def.type === "Character" || def.type === "Item" || def.type === "Location" ? "Play" : "Cast", detail: `${price} ink`, action: play });
    else opts.push({ label: "Play", detail: price > readyInk(state, p) ? `needs ${price} ink` : "not now", off: true });
    const exerted = mine.find((a) => a.type === "PLAY_CARD" && a.exerted);
    if (exerted) opts.push({ label: "Play exerted", detail: `${price} ink`, action: exerted });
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
    if (f.card.exerted) return `${def.name} is exerted`;
    if (!f.card.dry) return `${def.name} was just played`;
  }
  return `${cardName(state, uid)} has no legal moves`;
}
