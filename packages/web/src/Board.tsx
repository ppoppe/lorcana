import { TABLES, loadTable, matUrl, saveTable, tableCss } from "./tables";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { getCard, loreToWin, other } from "../../engine/src/index";
import type { Action, CardInstance } from "../../engine/src/index";
import { bots } from "./data";
import { CardView } from "./CardView";
import { cardName, describeAction } from "./game";
import { LESSONS, coachFor } from "./coach";
import type { GameView } from "./game";
import { dropAction, optionsFor, sourceUid, whyNot } from "./moves";
import type { Option } from "./moves";
import { BotInfoModal, ConfirmModal, InspectModal, Modal, PendingModal, PileModal, SourceCard } from "./Overlays";
import type { Inspected } from "./Overlays";

export const STAGE_W = 1180, STAGE_H = 820;

interface Targeting { prompt: string; map: Map<number, Action> }
type Modal = null | { kind: "pass" } | { kind: "menu" } | { kind: "leave" } | { kind: "bot" } | { kind: "pile"; seat: 0 | 1 };

/** Font size (px) that makes a row of cards fit the play area; */
function rowFont(cards: CardInstance[]): number {
  const em = cards.reduce((t, c) => t + (getCard(c.defId).type === "Location" ? 10.8 : 7.8) + (c.exerted ? 3.8 : 1), 0);
  return Math.max(6.5, Math.min(10, 950 / Math.max(em, 1)));
}

export function Board({ game, viewer, onMenu }: { game: GameView; viewer: 0 | 1; onMenu: () => void }) {
  const version = useSyncExternalStore(game.subscribe, game.getVersion);
  const s = game.state;
  const opp = other(viewer);
  const me = s.players[viewer], them = s.players[opp];
  const legal = game.legal();
  const myTurn = game.acting === viewer && !game.over;
  const pend = s.pending && s.pending.player === viewer ? s.pending : null;
  const stage = useRef<HTMLDivElement>(null);

  const [sel, setSel] = useState<number | null>(null);
  const [targeting, setTargeting] = useState<Targeting | null>(null);
  const [inspect, setInspect] = useState<Inspected | null>(null);
  const [toast, setToast] = useState("");
  const [hintOn, setHintOn] = useState(false);
  const [table, setTable] = useState(loadTable);
  useEffect(() => { game.setMyMat?.(table); }, [game, table]); // the other player's screen shows our mat
  const [hintsEnabled, setHintsEnabled] = useState(() => localStorage.getItem("lorcana.hints") === "1"); // off by default: cleaner board
  const setHints = (on: boolean): void => { localStorage.setItem("lorcana.hints", on ? "1" : "0"); setHintsEnabled(on); setHintOn(false); };
  const [modal, setModal] = useState<Modal>(null);
  const [drag, setDrag] = useState<{ uid: number; x: number; y: number } | null>(null); // x, y in stage coordinates
  const [sheetPos, setSheetPos] = useState<{ x: number; y: number; below: boolean } | null>(null);

  useEffect(() => { setSel(null); setTargeting(null); }, [version]);
  useEffect(() => { if (game.lastError) setToast(game.lastError); }, [version]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  // Pending target choice with every option on the board: use target mode. Otherwise a list modal handles it.
  const onBoard = (uid: number): boolean => [0, 1].some((p) => s.players[p as 0 | 1].play.some((c) => c.uid === uid));
  let pendMap: Map<number, Action> | null = null;
  if (pend?.kind === "target" && pend.options.every(onBoard)) pendMap = new Map(pend.options.map((uid): [number, Action] => [uid, { type: "RESOLVE_CHOICE", uid }]));
  const targetMap = targeting?.map ?? pendMap;

  const canAct = new Set<number>();
  if (myTurn && !pend && !targeting) for (const a of legal) { const u = sourceUid(a); if (u !== undefined) canAct.add(u); }
  const hint = hintOn && myTurn && !pend && s.phase === "main" ? game.hint() : [];
  // "Learn to play": the coach picks the move that glows, and explains each kind of move the first time it comes up.
  const tutorial = !!game.setup.tutorial;
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const coach = tutorial && !game.over ? coachFor(s, legal, viewer) : null;
  const lessonKey = !tutorial || game.over || modal || inspect || pend ? null
    : !seen.has("welcome") ? "welcome" : coach && coach.kind in LESSONS && !seen.has(coach.kind) && myTurn ? (coach.kind as keyof typeof LESSONS) : null;
  const lesson = lessonKey ? LESSONS[lessonKey as keyof typeof LESSONS] : null;
  const hintTop = tutorial ? coach?.action : hint[0]?.action;
  const hintUid = hintTop ? sourceUid(hintTop) : undefined;
  const hintTarget = hintTop?.type === "CHALLENGE" ? hintTop.defender : undefined;

  useLayoutEffect(() => {
    if (sel === null || !stage.current) { setSheetPos(null); return; }
    const el = stage.current.querySelector<HTMLElement>(`[data-uid="${sel}"]`);
    if (!el) { setSheetPos(null); return; }
    const k = stage.current.getBoundingClientRect().width / STAGE_W, sr = stage.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    const below = (r.top - sr.top) / k < 330;
    setSheetPos({ x: (r.left + r.width / 2 - sr.left) / k, y: below ? (r.bottom - sr.top) / k : (r.top - sr.top) / k, below });
  }, [sel, version]);

  const flash = (msg: string): void => setToast(msg);

  // Drag a card from hand onto the play area / inkwell, or a card onto another card (challenge, shift, sing, move).
  const startDrag = (uid: number, owner: 0 | 1, x0: number, y0: number): void => {
    if (!myTurn || pend || targetMap || owner !== viewer || !legal.some((a) => sourceUid(a) === uid) || !stage.current) return;
    const st = { active: false };
    const toStage = (e: PointerEvent): { x: number; y: number } => {
      const r = stage.current?.getBoundingClientRect();
      const k = r ? r.width / STAGE_W : 1;
      return { x: (e.clientX - (r?.left ?? 0)) / k, y: (e.clientY - (r?.top ?? 0)) / k };
    };
    const off = (): void => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); };
    const move = (e: PointerEvent): void => {
      if (!st.active && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) { st.active = true; setSel(null); }
      if (st.active) setDrag({ uid, ...toStage(e) });
    };
    const up = (e: PointerEvent): void => { off(); if (st.active) { setDrag(null); dropCard(uid, e.clientX, e.clientY); } };
    const cancel = (): void => { off(); setDrag(null); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  };
  const dropCard = (uid: number, x: number, y: number): void => {
    const els = document.elementsFromPoint(x, y);
    const zone = els.map((e) => e.closest<HTMLElement>("[data-drop]")).find((e) => e)?.dataset.drop;
    const onCard = els.map((e) => e.closest<HTMLElement>("[data-uid]")).find((e) => e && Number(e.dataset.uid) !== uid);
    const r = dropAction(s, legal, uid, { zone, ...(onCard ? { onCard: Number(onCard.dataset.uid) } : {}) }, viewer);
    if (r && "act" in r) game.act(r.act);
    else if (r && "pick" in r) { setSel(r.pick); flash("Choose how to play it"); } // the same menu as tapping the card
    else if (r) flash(r.why);
  };
  const dragOpts = drag ? optionsFor(s, drag.uid, legal) : [];
  const dragTargets = new Set<number>();
  for (const o of dragOpts) o.targets?.forEach((_a, t) => dragTargets.add(t));
  const dragInHand = drag ? me.hand.some((c) => c.uid === drag.uid) : false;
  const dropPlayOk = dragInHand && dragOpts.some((o) => o.action?.type === "PLAY_CARD");
  const dropQuestOk = !dragInHand && dragOpts.some((o) => o.action?.type === "QUEST");
  const dropInkOk = dragInHand && dragOpts.some((o) => o.action?.type === "INK_CARD");

  const tap = (uid: number, owner: 0 | 1): void => {
    if (targetMap) { const a = targetMap.get(uid); if (a) game.act(a); return; }
    if (!myTurn || pend || owner !== viewer) return;
    if (sel === uid) { setSel(null); return; }
    if (!legal.some((a) => sourceUid(a) === uid)) { flash(whyNot(s, uid)); setSel(null); return; }
    setSel(uid);
  };
  const inspectCard = (c: CardInstance): void => setInspect({ defId: c.defId, inst: c });

  const runOption = (o: Option): void => {
    if (o.off) return;
    if (o.action) game.act(o.action);
    else if (o.targets) setTargeting({ prompt: o.prompt ?? "Choose a target", map: o.targets });
  };

  const cardEl = (c: CardInstance, owner: 0 | 1, size?: number): ReactNode => {
    const cls = [
      sel === c.uid ? "sel" : "",
      targetMap?.has(c.uid) ? "tgt" : targetMap && c.uid !== sel ? "dim" : "",
      canAct.has(c.uid) ? "can" : "",
      hintUid === c.uid || hintTarget === c.uid ? "hinted" : "",
      drag?.uid === c.uid ? "dragging" : "",
      drag && dragTargets.has(c.uid) ? "tgt" : "",
    ].join(" ");
    return <CardView key={c.uid} defId={c.defId} inst={c} state={s} cls={cls} size={size} onTap={() => tap(c.uid, owner)} onInspect={() => inspectCard(c)} onDragStart={(x, y) => startDrag(c.uid, owner, x, y)} />;
  };

  const playRow = (cards: CardInstance[], owner: 0 | 1): ReactNode => {
    const fs = rowFont(cards);
    return cards.map((c) => cardEl(c, owner, fs));
  };

  const readyInk = me.inkwell.filter((c) => !c.exerted).length;
  const online = game.setup.mode === "online";
  const oppBot = game.botSeat === opp;
  const botName = oppBot ? bots.find((b) => b.id === game.setup.bot)?.name ?? "Bot" : "";
  const myName = game.botSeat === null && !online ? `Player ${viewer + 1}` : "You";
  const oppName = oppBot ? `Bot · ${botName}` : online ? "Opponent" : `Player ${opp + 1}`;
  const turnOf = s.active === viewer ? (game.botSeat === null && !online ? `Player ${viewer + 1}'s turn` : "Your turn") : online ? "Opponent's turn" : game.botSeat === null ? `Player ${opp + 1}'s turn` : "Bot's turn";
  const last = game.feed[game.feed.length - 1];
  const prompt = targeting?.prompt ?? (pendMap ? "Choose a target" : coach ? coach.short : !myTurn && !game.over ? (oppBot ? "Bot is thinking…" : online ? "Waiting for your opponent…" : "") : last ?? "");
  const canPassFree = !legal.some((a) => a.type === "QUEST" || a.type === "PLAY_CARD");

  const pile = (seat: 0 | 1): ReactNode => {
    const p = s.players[seat];
    const top = p.discard[p.discard.length - 1];
    return (
      <>
        <div className="box pilebox"><span className="lbl">Deck</span>
          <div className="stackp"><CardView defId="" faceDown size={6} cls="s2" /><CardView defId="" faceDown size={6} cls="s1" /><CardView defId="" faceDown size={6} /></div>
          <b>{p.deck.length}</b></div>
        <div className="box pilebox" onPointerUp={() => setModal({ kind: "pile", seat })}><span className="lbl">Discard</span>
          <div className="stackp">{top ? <CardView defId={top.defId} size={6} /> : <div className="empty" />}</div>
          <b>{p.discard.length}</b></div>
      </>
    );
  };

  const inkTiles = (seat: 0 | 1): ReactNode => s.players[seat].inkwell.map((c) => <i key={c.uid} className={c.exerted ? "ex" : ""} />);
  const loreBox = (seat: 0 | 1, name: string, onName?: () => void): ReactNode => (
    <div className={`box lorebox ${seat === viewer && dropQuestOk ? "dropok" : ""}`} data-drop={seat === viewer ? "quest" : undefined}>
      <span className="who" onPointerUp={onName}>{name}{onName ? " ⓘ" : ""}</span>
      <div className="lorebig">{s.players[seat].lore}<small> / {loreToWin(s, seat)}</small></div>
      <div className="bar"><i style={{ width: `${Math.min(100, (s.players[seat].lore / loreToWin(s, seat)) * 100)}%` }} /></div>
    </div>
  );

  const selOptions = sel !== null && myTurn && !targeting ? optionsFor(s, sel, legal) : [];
  const selCard = sel !== null ? [...me.hand, ...me.play].find((c) => c.uid === sel) : undefined;
  const handFont = me.hand.length > 9 ? 10 : 11.3;

  return (
    <div className="stage" ref={stage} style={{ width: STAGE_W, height: STAGE_H, ["--table-bg" as string]: tableCss(table) }}>
      {game.oppMat && game.oppMat !== "night" && <div className="matart opp" style={{ background: matUrl(game.oppMat) ? `url(${matUrl(game.oppMat)}) center/cover` : tableCss(game.oppMat) }} />}
      {matUrl(table) && <div className="matart" style={{ backgroundImage: `url(${matUrl(table)})` }} />}
      <div className="opphand"><span>{oppBot ? "Bot" : online ? "Opponent" : `Player ${opp + 1}`} hand · {them.hand.length}</span>{them.hand.slice(0, 12).map((c) => <i key={c.uid} />)}</div>

      <div className="mat opp">
        <div className="box play"><span className="lbl">{oppName} · play area</span>{playRow(them.play, opp)}</div>
        <div className="box ink"><span className="lbl">Opponent inkwell</span><div className="inkcards">{inkTiles(opp)}</div>
          <div className="inkcount"><b>{them.inkwell.length}</b><br /><span className="sub">{them.inkwell.filter((c) => !c.exerted).length} ready</span></div></div>
        <div className="col">{loreBox(opp, oppBot ? botName : oppName, oppBot ? () => setModal({ kind: "bot" }) : undefined)}{pile(opp)}</div>
      </div>

      <div className="mid">
        <span className="phase">Turn {s.turn} · <b>{turnOf}</b>{myTurn && s.phase === "main" ? ` · ${readyInk} of ${me.inkwell.length} ink ready` : ""}</span>
        <span className={`prompt ${coach ? "coachp" : ""}`} style={{ visibility: prompt ? "visible" : "hidden" }}>{prompt || "\u00a0"}</span>
        <span className="btns">
          {hintsEnabled && !online && !tutorial && <button className={`btn hintbtn ${hintOn ? "on" : ""}`} onClick={() => setHintOn(!hintOn)}>💡 Hint</button>}
          <button className="btn ghost" disabled={!game.canUndoBy(viewer) || !myTurn} onClick={() => game.undo()}>Undo</button>
          <button className={`btn ${hintTop?.type === "PASS_TURN" ? "hinted" : ""}`} disabled={!myTurn || !!pend || s.phase !== "main"}
            onClick={() => (canPassFree ? game.act({ type: "PASS_TURN" }) : setModal({ kind: "pass" }))}>Pass turn</button>
          <button className="btn ghost" onClick={() => setModal({ kind: "menu" })}>☰</button>
        </span>
        {hint.length > 0 && (
          <div className="hintpop"><b>Bot Hint</b> <span className="sub">({game.hintBot.name})</span>
            {hint.slice(0, 5).map((h, i) => (
              <div key={i} className="hrow"><span>{describeAction(s, h.action)}<em>{h.why.slice(0, 2).join("; ")}</em></span><span className="sc">{h.score.toFixed(1)}</span></div>
            ))}</div>
        )}
      </div>

      <div className="mat me">
        <div className={`box play ${dropPlayOk ? "dropok" : ""}`} data-drop="play"><span className="lbl">Your play area</span>{playRow(me.play, viewer)}</div>
        <div className={`box ink ${dropInkOk ? "dropok" : ""}`} data-drop="ink"><span className="lbl">Your inkwell</span><div className="inkcards">{inkTiles(viewer)}</div>
          <div className="inkcount"><b>{me.inkwell.length}</b><br /><span className="sub">{readyInk} ready</span></div></div>
        <div className="col">{loreBox(viewer, myName)}{pile(viewer)}</div>
      </div>

      <div className="hand" style={{ ["--ov" as string]: me.hand.length > 10 ? "-22px" : "-4px" }}>
        {me.hand.map((c) => cardEl(c, viewer, handFont))}
      </div>

      {drag && (() => { const c = me.hand.find((x) => x.uid === drag.uid) ?? me.play.find((x) => x.uid === drag.uid); return c ? <div className="dragghost" style={{ left: drag.x, top: drag.y }}><CardView defId={c.defId} inst={c} state={s} size={11} /></div> : null; })()}
      {toast && <div className="toast">{toast}</div>}
      {lesson && lessonKey && (
        <Modal>
          <h3>{lesson.title}</h3>
          {lesson.lines.map((l, i) => <p key={i} className="lessonp">{l}</p>)}
          <div className="row"><button className="opt" onClick={() => setSeen(new Set(Array.from(seen).concat(lessonKey)))}>{lessonKey === "welcome" ? "Let's play!" : "Got it"}</button></div>
        </Modal>
      )}
      {targeting && !pend && <div className="banner"><span>{targeting.prompt} tap a red target</span><button className="cancel" onClick={() => setTargeting(null)}>Cancel</button></div>}
      {pendMap && pend?.kind === "target" && <><div className="banner"><span>{cardName(s, pend.sourceUid)}: choose a target</span>{game.canCancelBy(viewer) && <button className="cancel" onClick={() => game.cancel()}>↩ Cancel</button>}</div><div className="srcpanel"><SourceCard state={s} uid={pend.sourceUid} w={200} /></div></>}

      {selCard && sheetPos && selOptions.length > 0 && (
        <div className={`sheet ${sheetPos.below ? "below" : ""}`} style={{ left: sheetPos.x, top: sheetPos.y, transform: `translate(-50%, ${sheetPos.below ? "14px" : "calc(-100% - 14px)"})` }}>
          {selOptions.map((o, i) => (
            <button key={i} className={`opt ${o.off ? "off" : ""}`} onClick={() => runOption(o)}><span>{o.label}</span><small>{o.detail}</small></button>
          ))}
          <button className="opt alt" onClick={() => { setInspect({ defId: selCard.defId, inst: selCard }); setSel(null); }}><span>🔍 Details</span><small>or long-press</small></button>
        </div>
      )}

      {pend && !pendMap && <PendingModal game={game} pend={pend} />}
      {inspect && <InspectModal item={inspect} state={s} onClose={() => setInspect(null)} />}
      {modal?.kind === "pile" && <PileModal state={s} seat={modal.seat} title={modal.seat === viewer ? "Your discard" : "Opponent's discard"} onClose={() => setModal(null)} onInspect={(c) => { setModal(null); inspectCard(c); }} />}
      {modal?.kind === "bot" && <BotInfoModal botId={game.setup.bot} onClose={() => setModal(null)} />}
      {modal?.kind === "pass" && (
        <ConfirmModal title="Pass the turn?" text="You still have moves available." yes="Pass turn" no="Keep playing"
          onYes={() => { setModal(null); game.act({ type: "PASS_TURN" }); }} onNo={() => setModal(null)} />
      )}
      {modal?.kind === "menu" && (
        <Modal onClose={() => setModal(null)}>
          <h3>Menu</h3>
          <div className="row col">
            <div className="tables">{TABLES.map((t) => (
              <button key={t.id} className={`tablechip ${t.id === table ? "on" : ""}`} style={{ background: t.mat ? `url(${matUrl(t.id)}) center/cover, ${t.css}` : t.css }} onClick={() => { setTable(t.id); saveTable(t.id); }}><span>{t.label}</span></button>
            ))}</div>
            <button className="opt alt" onClick={() => setHints(!hintsEnabled)}>Bot Hint button: {hintsEnabled ? "On" : "Off"}</button>
            <button className="opt alt" onClick={() => setModal({ kind: "leave" })}>Leave game</button>
            <button className="opt" onClick={() => setModal(null)}>Back to game</button>
          </div>
        </Modal>
      )}
      {modal?.kind === "leave" && (
        <ConfirmModal title="Leave this game?" text="The current game will be lost." yes="Back to menu" no="Keep playing"
          onYes={() => { setModal(null); onMenu(); }} onNo={() => setModal(null)} />
      )}
    </div>
  );
}

