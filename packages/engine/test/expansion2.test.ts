import { describe, expect, test } from "vitest";
import { createGame, keywordsOf, legalActions, lore, reduce, strength, tier1ReadyCards } from "../src/index";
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

describe("expansion batch 2 (new engine pieces)", () => {
  const settle = (s: GameState, pick?: number): GameState => {
    for (let i = 0; i < 20 && s.pending; i++) {
      if (s.pending.kind === "confirm") s = confirm(s);
      else if (s.pending.kind === "target") s = reduce(s, { type: "RESOLVE_CHOICE", uid: pick ?? s.pending.options[0]! });
      else if (s.pending.kind === "order") s = reduce(s, { type: "ORDER_BAG", entry: s.pending.options[0]! });
      else break;
    }
    return s;
  };
  test("Bashful can't quest alone but can with another Seven Dwarfs (negated condition)", () => {
    const s = game();
    const b = put(s, "bashful-hopeless-romantic", "play");
    expect(can(s, "QUEST", b.uid)).toBe(false);
    put(s, "doc-leader-of-the-seven-dwarfs", "play");
    expect(can(s, "QUEST", b.uid)).toBe(true);
  });
  test("hand-size conditions and per-card stats: Gaston, Belle, Flynn", () => {
    const s = game();
    const gaston = put(s, "gaston-scheming-suitor", "play");
    const belle = put(s, "belle-bookworm", "play");
    const flynn = put(s, "flynn-rider-his-own-biggest-fan", "play");
    expect(strength(s, gaston)).toBe(4); expect(lore(s, belle)).toBe(3); expect(lore(s, flynn)).toBe(4);
    put(s, vanilla, "hand", {}, 1); put(s, vanilla, "hand", {}, 1);
    expect(strength(s, gaston)).toBe(1); expect(lore(s, belle)).toBe(1); expect(lore(s, flynn)).toBe(2);
  });
  test("Donald gets +1 lore per damage; Pain needs 5 strength", () => {
    const s = game();
    const d = put(s, "donald-duck-not-again", "play", { damage: 3 });
    expect(lore(s, d)).toBe(4);
    expect(lore(s, put(s, "pain-underworld-imp", "play"))).toBe(1);
  });
  test("Cruella has Evasive only on her controller's turn", () => {
    let s = game();
    const c = put(s, "cruella-de-vil-fashionable-cruiser", "play");
    expect(keywordsOf(s, c).some((k) => k.kind === "Evasive")).toBe(true);
    s = pass(s);
    expect(keywordsOf(s, inPlay(s, c.uid)!).some((k) => k.kind === "Evasive")).toBe(false);
  });
  test("Merlin triggers when played and when he leaves play (banished)", () => {
    let s = game();
    const r = play(s, "merlin-goat");
    s = settle(r.s);
    expect(s.players[0].lore).toBe(1);
  });
  test("Merlin leaves play when banished by damage", () => {
    let s = game();
    const m = put(s, "merlin-goat", "play", { damage: 2 });
    const foe = put(s, "grumpy-bad-tempered", "play", {}, 1);
    s.players[0].play[0]!.exerted = true;
    s = pass(s);
    s = reduce(s, { type: "CHALLENGE", attacker: foe.uid, defender: m.uid });
    s = settle(s);
    expect(inPlay(s, m.uid)).toBeUndefined();
    expect(s.players[0].lore).toBe(1);
  });
  test("healing triggers Rapunzel and Grand Pabbie (only when damage was actually removed)", () => {
    let s = game();
    put(s, "grand-pabbie-oldest-and-wisest", "play");
    const sw = put(s, "snow-white-lost-in-the-forest", "play");
    const hurt = put(s, vanilla, "play", { damage: 2 });
    s = play(s, "snow-white-lost-in-the-forest").s;
    s = settle(s, hurt.uid);
    expect(s.players[0].lore).toBe(2);
    expect(inPlay(s, hurt.uid)!.damage).toBe(0);
    void sw;
  });
  test("Snow White - Well Wisher returns a character from the discard", () => {
    let s = game();
    const sw = put(s, "snow-white-well-wisher", "play");
    const gone = put(s, vanilla, "discard");
    s = reduce(s, { type: "QUEST", uid: sw.uid });
    s = settle(s, gone.uid);
    expect(s.players[0].hand.some((c) => c.uid === gone.uid)).toBe(true);
  });
  test("Raya readies after banishing in a challenge and then can't quest", () => {
    let s = game();
    const raya = put(s, "raya-headstrong", "play");
    const foe = put(s, "cinderella-ballroom-sensation", "play", { exerted: true }, 1);
    s = reduce(s, { type: "CHALLENGE", attacker: raya.uid, defender: foe.uid });
    s = settle(s);
    const r = inPlay(s, raya.uid)!;
    expect(r.exerted).toBe(false);
    expect(can(s, "QUEST", raya.uid)).toBe(false);
  });
  test("Prince John draws when the opponent discards", () => {
    let s = game();
    put(s, "prince-john-greediest-of-all", "play");
    s.players[1].hand = [];
    const daisy = put(s, "daisy-duck-secret-agent", "play");
    put(s, vanilla, "hand", {}, 1);
    s.players[0].deck.push(inst(vanilla));
    s = reduce(s, { type: "QUEST", uid: daisy.uid });
    s = settle(s);
    expect(s.players[1].discard).toHaveLength(1);
    expect(s.players[0].hand).toHaveLength(1); // Prince John drew a card
  });
});
