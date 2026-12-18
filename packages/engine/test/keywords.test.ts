import { describe, expect, test } from "vitest";
import { createGame, legalActions, reduce, registerCard } from "../src/index";
import type { CardDefinition, CardInstance, GameState, Keyword } from "../src/index";

const base: Omit<CardDefinition, "id" | "name" | "fullName"> = {
  ink: "Amber", type: "Character", cost: 1, inkable: true,
  classifications: [], strength: 2, willpower: 3, lore: 1, keywords: [], abilities: [],
};
const reg = (id: string, over: Partial<CardDefinition> = {}, keywords: Keyword[] = []) =>
  registerCard({ ...base, id, name: id, fullName: id, keywords, ...over });

reg("k-vanilla");
reg("k-rush", {}, [{ kind: "Rush" }]);
reg("k-evasive", {}, [{ kind: "Evasive" }]);
reg("k-ward", { type: "Item", abilities: [] }, []);
reg("k-bodyguard", {}, [{ kind: "Bodyguard" }]);
reg("k-support", { strength: 3 }, [{ kind: "Support" }]);
reg("k-challenger", { strength: 1 }, [{ kind: "Challenger", value: 2 }]);
reg("k-singer", { cost: 1 }, [{ kind: "Singer", value: 5 }]);
reg("k-warded", {}, [{ kind: "Ward" }]);
reg("k-song", { type: "Song", cost: 4, abilities: [{ name: "Tune", trigger: { kind: "OnPlay" }, steps: [{ effectId: "gainLore", params: { n: 2 } }] }] });
reg("k-bolt", { type: "Action", cost: 1, abilities: [{ name: "Bolt", trigger: { kind: "OnPlay" }, steps: [{ effectId: "damage", params: { n: 1 }, target: "opposingCharacter" }] }] });
reg("k-item", { type: "Item", cost: 1, abilities: [{ name: "Draw", trigger: { kind: "Activated", exert: true, inkCost: 1 }, steps: [{ effectId: "draw", params: { n: 1 } }] }] });
reg("k-place", { type: "Location", cost: 1, willpower: 5, moveCost: 1, lore: 1, strength: 0 });

type Rec = Record<string, unknown>;
const deck = Array.from({ length: 60 }, () => "k-vanilla");
let uid = 1000;
const inst = (defId: string, o: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: uid++, defId, exerted: false, damage: 0, dry: true, atLocation: null, ...o });

function game(): GameState {
  let s = createGame([deck, deck], 3);
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s = reduce(s, { type: "MULLIGAN", uids: [] });
  s.players[0].hand = []; s.players[1].hand = [];
  return s;
}
const has = (s: GameState, type: string, pred: (a: Rec) => boolean = () => true) =>
  legalActions(s).some((a) => a.type === type && pred(a as Rec));
const ink = (s: GameState, p: 0 | 1, n: number) => {
  for (let i = 0; i < n; i++) s.players[p].inkwell.push(inst("k-vanilla"));
};

describe("keywords", () => {
  test("Rush: wet character can challenge but not quest", () => {
    const s = game();
    const r = inst("k-rush", { dry: false }); const v = inst("k-vanilla", { dry: false });
    s.players[0].play.push(r, v);
    s.players[1].play.push(inst("k-vanilla", { exerted: true }));
    expect(has(s, "CHALLENGE", (a) => a.attacker === r.uid)).toBe(true);
    expect(has(s, "CHALLENGE", (a) => a.attacker === v.uid)).toBe(false);
    expect(has(s, "QUEST", (a) => a.uid === r.uid)).toBe(false);
  });
  test("Evasive: only evasive characters can challenge it", () => {
    const s = game();
    const a = inst("k-vanilla"), e = inst("k-evasive"), t = inst("k-evasive", { exerted: true });
    s.players[0].play.push(a, e);
    s.players[1].play.push(t);
    expect(has(s, "CHALLENGE", (x) => x.attacker === a.uid)).toBe(false);
    expect(has(s, "CHALLENGE", (x) => x.attacker === e.uid)).toBe(true);
  });
  test("Bodyguard: exerted bodyguard must be chosen; can enter exerted", () => {
    const s = game();
    const a = inst("k-vanilla"), bg = inst("k-bodyguard", { exerted: true }), other = inst("k-vanilla", { exerted: true });
    s.players[0].play.push(a); s.players[1].play.push(bg, other);
    const targets = legalActions(s).filter((x) => x.type === "CHALLENGE").map((x) => (x as Rec).defender);
    expect(targets).toEqual([bg.uid]);
    const h = inst("k-bodyguard"); s.players[0].hand.push(h); ink(s, 0, 1);
    expect(has(s, "PLAY_CARD", (x) => x.uid === h.uid && x.exerted === true)).toBe(true);
    const n = reduce(s, { type: "PLAY_CARD", uid: h.uid, exerted: true });
    expect(n.players[0].play.find((c) => c.uid === h.uid)!.exerted).toBe(true);
  });
  test("Support: optional; adds strength to another character this turn only", () => {
    let s = game();
    const sup = inst("k-support"), ally = inst("k-vanilla");
    s.players[0].play.push(sup, ally);
    s = reduce(s, { type: "QUEST", uid: sup.uid });
    expect(s.pending?.kind).toBe("confirm");
    const declined = reduce(s, { type: "CONFIRM", accept: false });
    expect(declined.pending).toBeNull();
    expect(declined.players[0].play.find((c) => c.uid === ally.uid)!.strengthBonus).toBeUndefined();
    s = reduce(s, { type: "CONFIRM", accept: true }); // one other character: target is automatic
    expect(s.pending).toBeNull();
    expect(s.players[0].play.find((c) => c.uid === ally.uid)!.strengthBonus).toBe(3);
    s = reduce(s, { type: "PASS_TURN" });
    expect(s.players[0].play.find((c) => c.uid === ally.uid)!.strengthBonus).toBe(0);
  });
  test("Challenger: +N strength while challenging only", () => {
    let s = game();
    const c = inst("k-challenger"), d = inst("k-vanilla", { exerted: true });
    s.players[0].play.push(c); s.players[1].play.push(d);
    s = reduce(s, { type: "CHALLENGE", attacker: c.uid, defender: d.uid });
    expect(s.players[1].discard).toHaveLength(1); // 1 + 2 = 3 damage >= willpower 3
  });
  test("Ward: opposing effects cannot choose it, so the only legal target is automatic", () => {
    let s = game();
    const w = inst("k-warded"), v = inst("k-vanilla"), b = inst("k-bolt");
    s.players[1].play.push(w, v); s.players[0].hand.push(b); ink(s, 0, 1);
    s = reduce(s, { type: "PLAY_CARD", uid: b.uid });
    expect(s.pending).toBeNull();
    expect(s.players[1].play.find((c) => c.uid === v.uid)!.damage).toBe(1);
    expect(s.players[1].play.find((c) => c.uid === w.uid)!.damage).toBe(0);
    expect(s.players[0].discard.map((c) => c.uid)).toContain(b.uid);
  });
  test("targets are chosen when the effect resolves", () => {
    let s = game();
    const v1 = inst("k-vanilla"), v2 = inst("k-vanilla"), b = inst("k-bolt");
    s.players[1].play.push(v1, v2); s.players[0].hand.push(b); ink(s, 0, 1);
    s = reduce(s, { type: "PLAY_CARD", uid: b.uid });
    expect(s.pending).toMatchObject({ kind: "target", options: [v1.uid, v2.uid] });
    expect(s.players[0].discard).toHaveLength(0); // the action is still resolving
    expect(() => reduce(s, { type: "PASS_TURN" })).toThrow();
    expect(() => reduce(s, { type: "RESOLVE_CHOICE" })).toThrow();
    s = reduce(s, { type: "RESOLVE_CHOICE", uid: v2.uid });
    expect(s.players[1].play.find((c) => c.uid === v2.uid)!.damage).toBe(1);
    expect(s.players[0].discard.map((c) => c.uid)).toContain(b.uid);
  });
});

describe("card types", () => {
  test("Song: Singer exerts to sing instead of paying ink", () => {
    let s = game();
    const song = inst("k-song"), sg = inst("k-singer"), small = inst("k-vanilla");
    s.players[0].hand.push(song); s.players[0].play.push(sg, small);
    expect(has(s, "PLAY_CARD")).toBe(false); // no ink
    expect(legalActions(s).filter((a) => a.type === "SING_SONG").map((a) => (a as Rec).singerUid)).toEqual([sg.uid]);
    s = reduce(s, { type: "SING_SONG", songUid: song.uid, singerUid: sg.uid });
    expect(s.players[0].lore).toBe(2);
    expect(s.players[0].discard.map((c) => c.uid)).toContain(song.uid);
    expect(s.players[0].play.find((c) => c.uid === sg.uid)!.exerted).toBe(true);
  });
  test("Item: activated ability exerts, pays ink, draws", () => {
    let s = game();
    const it = inst("k-item"); s.players[0].play.push(it); ink(s, 0, 1);
    const before = s.players[0].hand.length;
    s = reduce(s, { type: "USE_ABILITY", uid: it.uid, abilityIndex: 0 });
    expect(s.players[0].hand.length).toBe(before + 1);
    expect(has(s, "USE_ABILITY")).toBe(false);
  });
  test("Location: move cost, lore at start of turn, challengeable, banish frees characters", () => {
    let s = game();
    const loc = inst("k-place"), c = inst("k-vanilla");
    s.players[0].play.push(loc, c); ink(s, 0, 1);
    s = reduce(s, { type: "MOVE_TO_LOCATION", uid: c.uid, locationUid: loc.uid });
    expect(s.players[0].play.find((x) => x.uid === c.uid)!.atLocation).toBe(loc.uid);
    expect(s.players[0].inkwell[0]!.exerted).toBe(true);
    s = reduce(reduce(s, { type: "PASS_TURN" }), { type: "PASS_TURN" });
    expect(s.players[0].lore).toBe(1);
    const atk = inst("k-vanilla"); s.players[1].play.push(atk);
    s.players[0].play.find((x) => x.uid === loc.uid)!.damage = 4;
    s = reduce(s, { type: "PASS_TURN" });
    s = reduce(s, { type: "CHALLENGE", attacker: atk.uid, defender: loc.uid });
    expect(s.players[0].play.find((x) => x.uid === loc.uid)).toBeUndefined();
    expect(s.players[0].play.find((x) => x.uid === c.uid)!.atLocation).toBeNull();
  });
});
