import { describe, expect, test } from "vitest";
import { createGame, legalActions, lore, loreToWin, reduce, strength, tier1ReadyCards } from "../src/index";
import type { Action, CardInstance, GameState } from "../src/index";

const vanilla = tier1ReadyCards[0]!.id;
const deck = Array.from({ length: 60 }, () => vanilla);
let uid = 50000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });
function game(ink = 8): GameState {
  let s = createGame([deck, deck], 4);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  for (let i = 0; i < ink; i++) s.players[0].inkwell.push(inst(vanilla));
  return s;
}
const put = (s: GameState, id: string, zone: "play" | "hand" | "discard", o: Partial<CardInstance> = {}, p: 0 | 1 = 0): CardInstance => {
  const c = inst(id, o); s.players[p][zone].push(c); return c;
};
const play = (s: GameState, id: string, extra: Partial<Action> = {}): { s: GameState; c: CardInstance } => {
  const c = put(s, id, "hand");
  return { s: reduce(s, { type: "PLAY_CARD", uid: c.uid, ...extra } as Action), c };
};
const confirm = (s: GameState, accept = true): GameState => reduce(s, { type: "CONFIRM", accept });
const inPlay = (s: GameState, u: number, p: 0 | 1 = 0): CardInstance | undefined => s.players[p].play.find((c) => c.uid === u);
const can = (s: GameState, type: string, u: number): boolean => legalActions(s).some((a) => a.type === type && "uid" in a && a.uid === u);
const pass = (s: GameState): GameState => reduce(s, { type: "PASS_TURN" });




describe("expansion batch 7 (restrictions, absorb, challenge-only bonuses, shift onto this card)", () => {
  const settle = (s: GameState): GameState => {
    for (let i = 0; i < 30 && s.pending; i++) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: s.pending.options[0]! });
      else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
      else break;
    }
    return s;
  };
  test("Enchantress hits harder while being challenged", () => {
    let s = game();
    const atk = put(s, "cinderella-ballroom-sensation", "play"); // 1/2/1
    const ench = put(s, "enchantress-unexpected-judge", "play", { exerted: true }, 1); // 1/1, +2 while defending
    s = reduce(s, { type: "CHALLENGE", attacker: atk.uid, defender: ench.uid });
    expect(inPlay(s, atk.uid)).toBeUndefined(); // took 1 + 2 = 3 damage >= willpower 2
  });
  test("Beast - Selfless Protector takes damage meant for another character", () => {
    let s = game();
    const beast = put(s, "beast-selfless-protector", "play");
    const mate = put(s, "cinderella-ballroom-sensation", "play", { exerted: true });
    const foe = put(s, "grumpy-bad-tempered", "play", {}, 1);
    s = pass(s);
    s = reduce(s, { type: "CHALLENGE", attacker: foe.uid, defender: mate.uid });
    s = settle(s);
    expect(inPlay(s, mate.uid)!.damage).toBe(0);
    expect(inPlay(s, beast.uid)!.damage).toBe(3);
  });
  test("Mushu's characters resist 2 damage while challenging", () => {
    let s = game();
    put(s, "mushu-majestic-dragon", "play");
    const atk = put(s, "grumpy-bad-tempered", "play"); // strength 3
    const def = put(s, "grumpy-bad-tempered", "play", { exerted: true }, 1);
    s = reduce(s, { type: "CHALLENGE", attacker: atk.uid, defender: def.uid });
    s = settle(s);
    expect(inPlay(s, atk.uid)!.damage).toBe(1); // 3 - 2
  });
  test("Pete - Space Pirate stops opposing characters from singing while exerted", () => {
    const s = game();
    put(s, "pete-space-pirate", "play", { exerted: true }, 1);
    const song = put(s, "legend-of-the-sword-in-the-stone", "hand");
    put(s, "grumpy-bad-tempered", "play");
    expect(legalActions(s).some((a) => a.type === "SING_SONG" && a.songUid === song.uid)).toBe(false);
  });
  test("Hiro Hamada - Future Champion draws when you Shift a Floodborn onto him", () => {
    let s = game();
    const hiro = put(s, "hiro-hamada-future-champion", "play");
    put(s, "hiro-hamada-armor-designer", "hand"); // not a legal Shift onto Hiro? it shares the name
    s.players[0].deck.push(inst(vanilla));
    const shifter = put(s, "hiro-hamada-armor-designer", "hand");
    s = settle(reduce(s, { type: "PLAY_CARD", uid: shifter.uid, shiftOnto: hiro.uid }));
    expect(s.players[0].hand.length).toBe(2); // the other copy in hand + the card drawn
  });
});
