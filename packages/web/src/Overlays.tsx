import { useState } from "react";
import type { ReactNode } from "react";
import { findCard, getCard } from "../../engine/src/index";
import type { CardInstance, GameState, PendingChoice } from "../../engine/src/index";
import { bots, cardText } from "./data";
import { CardView, cardImageUrl, rulesText } from "./CardView";
import type { GameView } from "./game";
import { cardName } from "./game";

export interface Inspected { defId: string; inst?: CardInstance }

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="scrim" onPointerUp={onClose}>
      <div className="modal" onPointerUp={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export function ConfirmModal({ title, text, yes, no, onYes, onNo }: { title: string; text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <Modal>
      <h3>{title}</h3><p>{text}</p>
      <div className="row"><button className="opt" onClick={onYes}>{yes}</button><button className="opt alt" onClick={onNo}>{no}</button></div>
    </Modal>
  );
}

/** A card shown large: the real image when there is one (locations turned to read normally), else the CSS card. `w` = width in px for portrait cards. */
export function BigCard({ defId, inst, state, w = 300, showText = true }: { defId: string; inst?: CardInstance; state?: GameState; w?: number; showText?: boolean }) {
  const [img, setImg] = useState(true);
  const def = getCard(defId);
  if (!img) {
    const text = showText ? cardText[defId] : undefined;
    return (
      <div className="bigfallback" style={{ width: w }}>
        <CardView defId={defId} inst={inst} state={state} size={w / 9.4} />
        {text && <div className="cardtext">{text.map((t, i) => <p key={i}>{t}</p>)}</div>}
      </div>
    );
  }
  const src = cardImageUrl(defId);
  if (def.type === "Location") {
    const lw = w * 1.4, lh = w; // landscape box; the portrait image inside is turned 90 degrees
    return <div className="locfull" style={{ width: lw, height: lh }}><img src={src} alt={def.fullName} draggable={false} style={{ width: lh, height: lw }} onError={() => setImg(false)} /></div>;
  }
  return <img className="fullcard" style={{ width: w }} src={src} alt={def.fullName} draggable={false} onError={() => setImg(false)} />;
}

export function InspectModal({ item, state, onClose }: { item: Inspected; state: GameState; onClose: () => void }) {
  const info = rulesText(item.defId, state, item.inst);
  return (
    <Modal onClose={onClose}>
      <div className="inspect">
        <BigCard defId={item.defId} inst={item.inst} state={state} w={300} showText={false} />
        <div className="rules"><b>{info.title}</b>{info.lines.map((l, i) => <div key={i}>{l}</div>)}<div className="faint">Tap anywhere to close</div></div>
      </div>
    </Modal>
  );
}

/** The card that is asking the player something, so its rules can be read without remembering them. */
export function SourceCard({ state, uid, w = 230 }: { state: GameState; uid: number; w?: number }) {
  const f = findCard(state, uid);
  return f ? <div className="srccard"><BigCard defId={f.card.defId} inst={f.card} state={state} w={w} /></div> : null;
}

export function BotInfoModal({ botId, onClose }: { botId: string; onClose: () => void }) {
  const bot = bots.find((b) => b.id === botId);
  return (
    <Modal onClose={onClose}>
      <h3>{bot?.name ?? "Bot"}</h3>
      <p>{bot?.description || "No description."}</p>
      {bot && bot.rules.length > 0 && <div className="rules" style={{ textAlign: "left" }}><b>Habits</b>{bot.rules.map((r, i) => <div key={i}>• {r}</div>)}</div>}
      <div className="faint">Tap anywhere to close</div>
    </Modal>
  );
}

export function PileModal({ state, seat, title, onClose, onInspect }: { state: GameState; seat: 0 | 1; title: string; onClose: () => void; onInspect: (c: CardInstance) => void }) {
  const cards = [...state.players[seat].discard].reverse();
  return (
    <Modal onClose={onClose}>
      <h3>{title} ({cards.length})</h3>
      <div className="pickrow wrap">{cards.map((c) => <CardView key={c.uid} defId={c.defId} size={9} onTap={() => onInspect(c)} />)}</div>
      {cards.length === 0 && <p>Empty.</p>}
      <div className="faint">Tap a card for details · tap outside to close</div>
    </Modal>
  );
}

/** A decision the engine is waiting on that does not fit in target mode on the board. */
export function PendingModal({ game, pend }: { game: GameView; pend: PendingChoice }) {
  const s = game.state;
  const cancel = game.canCancelBy(pend.player) ? <button className="opt cancelbtn" onClick={() => game.cancel()}>↩ Cancel (take back this move)</button> : null;
  const src = (uid: number): string => cardName(s, uid);
  switch (pend.kind) {
    case "confirm":
      return (
        <Modal>
          <div className="withcard">
            <SourceCard state={s} uid={pend.sourceUid} />
            <div><h3>{src(pend.sourceUid)}</h3><p>{pend.name}: {pend.choice ? "choose one:" : "do you want to use it?"}</p>
              {!pend.choice && (() => { const f = findCard(s, pend.sourceUid); const lines = f ? rulesText(f.card.defId).lines.filter((l) => l.toUpperCase().startsWith(pend.name.toUpperCase())) : []; return lines.length > 0 ? <p className="rulesline">{lines[0]}</p> : null; })()}
              <div className="row"><button className="opt" onClick={() => game.act({ type: "CONFIRM", accept: true })}>{pend.choice?.[0] ?? "Yes"}</button><button className={pend.choice ? "opt" : "opt alt"} onClick={() => game.act({ type: "CONFIRM", accept: false })}>{pend.choice?.[1] ?? "No thanks"}</button></div>{cancel && <div className="row">{cancel}</div>}</div>
          </div>
        </Modal>
      );
    case "pickFromTop": {
      const top = s.players[pend.deckOwner ?? pend.player].deck.slice(0, pend.n);
      const where = pend.to === "inkwell" ? "put it into your inkwell facedown and exerted" : pend.to === "top" ? "put it on top of the deck" : pend.slots ? "take up to that many of the highlighted cards (tap one at a time)" : "take one of the highlighted cards";
      const rest = pend.rest === "top" ? "the rest go back on top" : pend.rest === "shuffle" ? "the deck is shuffled afterwards" : "the rest go on the bottom";
      return (
        <Modal>
          <div className="withcard"><SourceCard state={s} uid={pend.sourceUid} w={190} /><div>
          <h3>Look at the top {pend.keep ? "card" : `${Math.min(pend.n, top.length)} cards`}{pend.deckOwner !== undefined ? " of their deck" : ""}</h3><p>{src(pend.sourceUid)}: {pend.keep ? "keep it on top of your deck, or put it on the bottom." : `${where}, or none; ${rest}.`}</p>
          <div className={top.length > 6 ? "pickrow wrap" : "pickrow"}>{top.map((c) => (
            <CardView key={c.uid} defId={c.defId} size={11} cls={pend.options.includes(c.uid) ? "can" : "dis"}
              onTap={pend.options.includes(c.uid) ? () => game.act({ type: "RESOLVE_CHOICE", uid: c.uid }) : undefined} />
          ))}</div>
          <div className="row"><button className="opt alt" onClick={() => game.act({ type: "RESOLVE_CHOICE" })}>{pend.keep ? "Put on the bottom" : "Take nothing"}</button></div>
          {cancel && <div className="row">{cancel}</div>}
          </div></div>
        </Modal>
      );
    }
    case "nameCard": {
      const cards = s.players[pend.player].deck.filter((c) => pend.options.includes(c.uid));
      return (
        <Modal>
          <div className="withcard"><SourceCard state={s} uid={pend.sourceUid} w={190} /><div>
          <h3>Name a card</h3><p>{src(pend.sourceUid)}: pick any card in your deck. If your top card is that card, it goes into your inkwell.</p>
          <div className="pickrow wrap">{cards.map((c) => <CardView key={c.uid} defId={c.defId} size={9} cls="can" onTap={() => game.act({ type: "RESOLVE_CHOICE", uid: c.uid })} />)}</div>
          {cancel && <div className="row">{cancel}</div>}
          </div></div>
        </Modal>
      );
    }
    case "reveal": {
      const hand = s.players[pend.target].hand;
      return (
        <Modal>
          <div className="withcard"><SourceCard state={s} uid={pend.sourceUid} w={190} /><div>
          <h3>Their hand</h3><p>{src(pend.sourceUid)}: {hand.length ? "this is what they are holding." : "their hand is empty."}</p>
          <div className="pickrow wrap">{hand.map((c) => <CardView key={c.uid} defId={c.defId} size={10} />)}</div>
          <div className="row"><button className="opt" onClick={() => game.act({ type: "CONFIRM", accept: true })}>OK</button></div>
          {cancel && <div className="row">{cancel}</div>}
          </div></div>
        </Modal>
      );
    }
    case "target": {
      const cards = pend.options.map((uid) => findCard(s, uid)).filter((f) => f !== undefined);
      return (
        <Modal>
          <div className="withcard"><SourceCard state={s} uid={pend.sourceUid} w={190} /><div>
          <h3>Choose a card</h3><p>{src(pend.sourceUid)}</p>
          <div className="pickrow wrap">{cards.map((f) => (
            <CardView key={f.card.uid} defId={f.card.defId} inst={f.card} state={s} size={11} cls="can" onTap={() => game.act({ type: "RESOLVE_CHOICE", uid: f.card.uid })} />
          ))}</div>
          {cancel && <div className="row">{cancel}</div>}
          </div></div>
        </Modal>
      );
    }
    case "order": {
      const entries = s.bag.filter((e) => pend.options.includes(e.id));
      return (
        <Modal>
          <h3>Several abilities triggered</h3><p>Choose which resolves first.</p>
          <div className="row col">{entries.map((e, i) => (
            <button key={e.id} className="opt tall" onClick={() => game.act({ type: "ORDER_BAG", entry: e.id })}><SourceCard state={s} uid={e.sourceUid} w={90} />{getCard(e.defId).name} · {e.name}<span className="pill">{i + 1}</span></button>
          ))}{cancel}</div>
        </Modal>
      );
    }
  }
}
