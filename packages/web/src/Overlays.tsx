import { useState } from "react";
import type { ReactNode } from "react";
import { findCard, getCard } from "../../engine/src/index";
import type { CardInstance, GameState, PendingChoice } from "../../engine/src/index";
import { bots } from "./data";
import { CardView, cardImageUrl, rulesText } from "./CardView";
import type { Game } from "./game";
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

export function InspectModal({ item, state, onClose }: { item: Inspected; state: GameState; onClose: () => void }) {
  const info = rulesText(item.defId, state, item.inst);
  const [img, setImg] = useState(true);
  return (
    <Modal onClose={onClose}>
      <div className="inspect">
        {img ? (getCard(item.defId).type === "Location"
          ? <div className="locfull"><img src={cardImageUrl(item.defId)} alt={info.title} draggable={false} onError={() => setImg(false)} /></div>
          : <img className="fullcard" src={cardImageUrl(item.defId)} alt={info.title} draggable={false} onError={() => setImg(false)} />)
          : <CardView defId={item.defId} inst={item.inst} state={state} size={32} />}
        <div className="rules"><b>{info.title}</b>{info.lines.map((l, i) => <div key={i}>{l}</div>)}<div className="faint">Tap anywhere to close</div></div>
      </div>
    </Modal>
  );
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
export function PendingModal({ game, pend }: { game: Game; pend: PendingChoice }) {
  const s = game.state;
  const src = (uid: number): string => cardName(s, uid);
  switch (pend.kind) {
    case "confirm":
      return (
        <Modal>
          <h3>{src(pend.sourceUid)}</h3><p>{pend.name}: do you want to?</p>
          <div className="row"><button className="opt" onClick={() => game.act({ type: "CONFIRM", accept: true })}>Yes</button><button className="opt alt" onClick={() => game.act({ type: "CONFIRM", accept: false })}>No thanks</button></div>
        </Modal>
      );
    case "pickFromTop": {
      const top = s.players[pend.player].deck.slice(0, pend.n);
      return (
        <Modal>
          <h3>Look at the top {pend.n} cards</h3><p>{src(pend.sourceUid)}: take one of the highlighted cards, or none.</p>
          <div className="pickrow">{top.map((c) => (
            <CardView key={c.uid} defId={c.defId} size={11} cls={pend.options.includes(c.uid) ? "can" : "dis"}
              onTap={pend.options.includes(c.uid) ? () => game.act({ type: "RESOLVE_CHOICE", uid: c.uid }) : undefined} />
          ))}</div>
          <div className="row"><button className="opt alt" onClick={() => game.act({ type: "RESOLVE_CHOICE" })}>Take nothing</button></div>
        </Modal>
      );
    }
    case "target": {
      const cards = pend.options.map((uid) => findCard(s, uid)).filter((f) => f !== undefined);
      return (
        <Modal>
          <h3>Choose a card</h3><p>{src(pend.sourceUid)}</p>
          <div className="pickrow wrap">{cards.map((f) => (
            <CardView key={f.card.uid} defId={f.card.defId} inst={f.card} state={s} size={11} cls="can" onTap={() => game.act({ type: "RESOLVE_CHOICE", uid: f.card.uid })} />
          ))}</div>
        </Modal>
      );
    }
    case "order": {
      const entries = s.bag.filter((e) => pend.options.includes(e.id));
      return (
        <Modal>
          <h3>Several abilities triggered</h3><p>Choose which resolves first.</p>
          <div className="row col">{entries.map((e, i) => (
            <button key={e.id} className="opt" onClick={() => game.act({ type: "ORDER_BAG", entry: e.id })}>{getCard(e.defId).name} · {e.name}<span className="pill">{i + 1}</span></button>
          ))}</div>
        </Modal>
      );
    }
  }
}
