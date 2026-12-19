import { useRef, useState } from "react";
import type { CSSProperties, PointerEvent as PointerEvent$, ReactNode } from "react";
import { abilitiesOf, getCard, keywordsOf, lore, strength, willpower } from "../../engine/src/index";
import type { CardInstance, GameState, Keyword } from "../../engine/src/index";
import { cardText } from "./data";

/** Safari before 14 (old iPads) cannot decode WebP: a canvas only exports WebP when the browser supports it. Those get the .jpg copies. */
const WEBP = ((): boolean => { try { return document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp"); } catch { return false; } })();
export const cardImageUrl = (id: string): string => `${import.meta.env.BASE_URL}cards/${id}.${WEBP ? "webp" : "jpg"}`;
const TYPE_EMOJI: Record<string, string> = { Character: "🎭", Action: "⚡", Song: "🎵", Item: "🔧", Location: "🏰" };
export const kwText = (k: Keyword): string => {
  switch (k.kind) {
    case "Challenger": return `Challenger +${k.value}`;
    case "Singer": return `Singer ${k.value}`;
    case "Resist": return `Resist ${k.value}`;
    case "Shift": return `Shift ${k.cost}`;
    default: return k.kind;
  }
};

/** Tap vs long-press (touch-first: no hover). A long press calls `onLong` and suppresses the tap. */
export function usePress(onTap?: () => void, onLong?: () => void, onDragStart?: (x: number, y: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const long = useRef(false);
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const clear = (): void => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  return {
    onPointerDown: (e: PointerEvent$) => {
      long.current = false; moved.current = false; start.current = { x: e.clientX, y: e.clientY }; clear();
      timer.current = setTimeout(() => { long.current = true; onLong?.(); }, 450);
      onDragStart?.(e.clientX, e.clientY);
    },
    onPointerMove: (e: PointerEvent$) => { // moving far enough makes it a drag: no long-press, no tap
      if (!moved.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) { moved.current = true; clear(); }
    },
    onPointerUp: () => { clear(); if (!long.current && !moved.current) onTap?.(); },
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
  };
}

interface Props {
  defId: string;
  inst?: CardInstance;
  state?: GameState; // with `inst`: shows current (modified) stats, keywords and damage
  cls?: string;
  faceDown?: boolean;
  size?: number; // font-size in px; the card is 7.8em wide
  onTap?: () => void;
  onInspect?: () => void;
  onDragStart?: (x: number, y: number) => void; // pointer went down at (x, y): the owner decides whether this becomes a drag
  badge?: ReactNode;
}

/** A card drawn with a CSS frame. If `cards/<id>.webp` exists it covers the art window; otherwise the frame stands alone. */
export function CardView({ defId, inst, state, cls = "", faceDown, size, onTap, onInspect, onDragStart, badge }: Props) {
  const [img, setImg] = useState(true);
  const press = usePress(onTap, onInspect, onDragStart);
  const style: CSSProperties = { fontSize: size };
  if (faceDown) return <div className={`card back ${cls}`} style={style} />;
  const def = getCard(defId);
  const live = inst && state;
  const kws = live ? keywordsOf(state, inst) : def.keywords;
  const str = live && def.strength !== undefined ? strength(state, inst) : def.strength;
  const wil = live && def.willpower !== undefined ? willpower(state, inst) : def.willpower;
  const lor = live && def.lore !== undefined ? lore(state, inst) : def.lore;
  const isLoc = def.type === "Location"; // locations are printed sideways: drawn landscape, with the art turned to read normally
  const classes = ["card", def.ink2 ? "dual" : "", isLoc ? "loc" : "", isLoc && img ? "hasimg" : "", inst?.exerted ? "exerted" : "", inst && !inst.dry && def.type === "Character" ? "wet" : "", def.inkable ? "" : "uninkable", cls].join(" ");
  const sub = def.type === "Character" ? kws.map(kwText).join(", ") : def.type === "Location" ? `Location · move ${def.moveCost ?? 0}` : def.type;
  return (
    <div className={classes} style={{ ...style, ["--c" as string]: `var(--${def.ink})`, ...(def.ink2 ? { ["--c2" as string]: `var(--${def.ink2})` } : {}) }} data-uid={inst?.uid} {...press}>
      <div className="cost">{def.cost}</div>
      {isLoc && img && <div className="locimg" style={{ backgroundImage: `url(${cardImageUrl(def.id)})` }} />}
      <div className="art">
        <span className="emo">{TYPE_EMOJI[def.type]}</span>
        {img && <>
          {!isLoc && <div className="artimg" style={{ backgroundImage: `url(${cardImageUrl(def.id)})` }} />}
          <img src={cardImageUrl(def.id)} alt="" style={{ display: "none" }} onError={() => setImg(false)} />
        </>}
      </div>
      <div className="nm">{def.name}</div>
      <div className="kw">{sub || "\u00a0"}</div>
      {str !== undefined && wil !== undefined ? <div className="stats"><b>⚔{str}</b><b>🛡{wil}</b></div> : <div className="stats" />}
      {lor ? <div className="loreb">{lor}</div> : null}
      {inst && inst.damage > 0 ? <div className="dmg">{inst.damage}</div> : null}
      {inst?.under?.length ? <div className="under">+{inst.under.length}</div> : null}
      {badge}
    </div>
  );
}

/** Rules text for the inspect view, from the card data. */
export function rulesText(defId: string, state?: GameState, inst?: CardInstance): { title: string; lines: string[] } {
  const def = getCard(defId);
  const lines: string[] = [];
  lines.push([def.type, `${def.cost} ink`, def.inkable ? "inkable" : "not inkable", def.classifications.join(" · ")].filter(Boolean).join(" · "));
  if (def.strength !== undefined) lines.push(`${def.strength} strength · ${def.willpower ?? 0} willpower · ${def.lore ?? 0} lore`);
  if (!cardText[defId]) for (const k of state && inst ? keywordsOf(state, inst) : def.keywords) lines.push(kwText(k));
  const kind: Record<string, string> = { On: "triggered", Static: "static", Activated: "activated", StartOfTurn: "start of turn", EndOfTurn: "end of turn" };
  const text = cardText[defId];
  if (text) lines.push(...text); // the real rules text, when it was fetched
  else for (const a of state && inst ? abilitiesOf(state, inst) : def.abilities) lines.push(`${a.name} (${kind[a.trigger.kind] ?? a.trigger.kind})`);
  return { title: def.fullName, lines };
}
