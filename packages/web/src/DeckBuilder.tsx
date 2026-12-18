import { useMemo, useState } from "react";
import { implementedCards, inksOfDef } from "../../engine/src/index";
import type { CardType, InkColor } from "../../engine/src/index";
import { CardView, rulesText } from "./CardView";
import { check, countOf, deckStats, formatDeckText, newDeckId, parseDeckText, upsertDeck } from "./decks";
import type { SavedDeck } from "./decks";
import { cardSets, setNames } from "./data";
import { BigCard, Modal } from "./Overlays";

const INKS: InkColor[] = ["Amber", "Amethyst", "Emerald", "Ruby", "Sapphire", "Steel"];
const TYPES: CardType[] = ["Character", "Action", "Song", "Item", "Location"];
const COSTS = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // 8 = "8+"
const MAX_COPIES = 4;
const ALL = Object.values(implementedCards).sort((a, b) => INKS.indexOf(a.ink) - INKS.indexOf(b.ink) || a.cost - b.cost || a.fullName.localeCompare(b.fullName));

const SETS_KEY = "lorcana.sets";
const loadSets = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(SETS_KEY) ?? "[]") as string[]); } catch { return new Set(); } };
const SET_CODES = Object.keys(setNames).sort((a, b) => +a - +b);

const toggle = <T,>(set: Set<T>, v: T): Set<T> => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };

/** Cost histogram: one bar per cost, the count written on the bar (touch has no hover), baseline-anchored. */
function Curve({ curve }: { curve: number[] }) {
  const max = Math.max(1, ...curve);
  return (
    <div className="curve" role="img" aria-label={`Cost curve: ${curve.map((n, c) => `${n} at cost ${c}`).join(", ")}`}>
      {curve.map((n, c) => (
        <div key={c} className="curvecol">
          <span className="curven">{n || ""}</span>
          <div className="curvebar" style={{ height: `${(n / max) * 100}%` }} />
          <span className="curvex">{c === 8 ? "8+" : c}</span>
        </div>
      ))}
    </div>
  );
}

/** Inkable vs not: two labelled segments of one bar. */
function InkableBar({ inkable, uninkable }: { inkable: number; uninkable: number }) {
  const total = inkable + uninkable;
  return (
    <div>
      <div className="inkbar">
        <div className="inkseg yes" style={{ width: `${total ? (inkable / total) * 100 : 50}%` }}>{inkable > 0 ? `${inkable} inkable` : ""}</div>
        <div className="inkseg no" style={{ width: `${total ? (uninkable / total) * 100 : 50}%` }}>{uninkable > 0 ? `${uninkable} not` : ""}</div>
      </div>
    </div>
  );
}

export function DeckBuilder({ deck, onClose }: { deck: SavedDeck; onClose: () => void }) {
  const [name, setName] = useState(deck.name);
  const [cards, setCards] = useState<Record<string, number>>(deck.cards);
  const [inks, setInks] = useState<Set<InkColor>>(new Set());
  const [types, setTypes] = useState<Set<CardType>>(new Set());
  const [costs, setCosts] = useState<Set<number>>(new Set());
  const [sets, setSets] = useState<Set<string>>(loadSets);
  const [inkableOnly, setInkableOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [id] = useState(deck.id || newDeckId());
  const [saved, setSaved] = useState(JSON.stringify([deck.name, deck.cards]));
  const [inspect, setInspect] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "export" | "import" | "leave">(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");

  const dirty = JSON.stringify([name, cards]) !== saved;
  const stats = useMemo(() => deckStats(cards), [cards]);
  const verdict = useMemo(() => check(cards), [cards]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL.filter((c) => (!inks.size || inksOfDef(c).some((i) => inks.has(i))) && (!types.size || types.has(c.type)) && (!costs.size || costs.has(Math.min(c.cost, 8)))
      && (!sets.size || (cardSets[c.id] ?? []).some((x) => sets.has(x))) && (!inkableOnly || c.inkable) && (!q || c.fullName.toLowerCase().includes(q)));
  }, [inks, types, costs, sets, inkableOnly, query]);
  const rows = Object.entries(cards).map(([cid, n]) => ({ c: implementedCards[cid], n })).filter((r) => r.c)
    .sort((a, b) => (a.c?.cost ?? 0) - (b.c?.cost ?? 0) || (a.c?.fullName ?? "").localeCompare(b.c?.fullName ?? ""));

  const flash = (m: string): void => { setToast(m); setTimeout(() => setToast(""), 2200); };
  const change = (cid: string, delta: number): void => {
    const n = (cards[cid] ?? 0) + delta;
    const max = implementedCards[cid]?.maxCopies ?? MAX_COPIES;
    if (n > max) { flash(`Only ${max} cop${max === 1 ? "y" : "ies"} of this card ${max === 1 ? "is" : "are"} allowed`); return; }
    const next = { ...cards };
    if (n <= 0) delete next[cid]; else next[cid] = n;
    setCards(next);
  };
  const save = (): void => {
    const nm = name.trim() || "My deck";
    upsertDeck({ id, name: nm, cards, updated: Date.now() });
    setName(nm); setSaved(JSON.stringify([nm, cards])); flash("Saved");
  };
  const exportDeck = (): void => { setText(formatDeckText(name.trim() || "My deck", cards)); setPanel("export"); setNote(""); };
  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(text); setNote("Copied to the clipboard."); }
    catch { setNote("Couldn't copy automatically: select the text and copy it."); }
  };
  const doImport = (): void => {
    const r = parseDeckText(text);
    if (!countOf(r.cards)) { setNote("No cards found in that text."); return; }
    setCards(r.cards);
    if (r.name) setName(r.name);
    setPanel(null);
    flash(r.unknown.length ? `Imported. ${r.unknown.length} not found: ${r.unknown.slice(0, 3).join(", ")}${r.unknown.length > 3 ? "…" : ""}` : "Imported");
  };

  return (
    <div className="builder">
      <div className="bcards">
        <div className="bfilters">
          <input className="search" value={query} placeholder="Search cards" onChange={(e) => setQuery(e.target.value)} />
          {SET_CODES.length > 1 && (
            <div className="chips">
              <span className="faint">My sets</span>
              {SET_CODES.map((code) => (
                <button key={code} className={`chip ${sets.has(code) ? "on" : ""}`} onClick={() => { const n = toggle(sets, code); setSets(n); localStorage.setItem(SETS_KEY, JSON.stringify([...n])); }}>{setNames[code]}</button>
              ))}
            </div>
          )}
          <div className="chips">
            {INKS.map((i) => <button key={i} className={`chip ink ${inks.has(i) ? "on" : ""}`} style={{ ["--c" as string]: `var(--${i})` }} onClick={() => setInks(toggle(inks, i))}>{i}</button>)}
          </div>
          <div className="chips">
            {COSTS.map((c) => <button key={c} className={`chip ${costs.has(c) ? "on" : ""}`} onClick={() => setCosts(toggle(costs, c))}>{c === 8 ? "8+" : c}</button>)}
            <span className="sep" />
            {TYPES.map((t) => <button key={t} className={`chip ${types.has(t) ? "on" : ""}`} onClick={() => setTypes(toggle(types, t))}>{t}</button>)}
            <button className={`chip ${inkableOnly ? "on" : ""}`} onClick={() => setInkableOnly(!inkableOnly)}>Inkable</button>
            {(inks.size || types.size || costs.size || inkableOnly || query) ? <button className="chip clear" onClick={() => { setInks(new Set()); setTypes(new Set()); setCosts(new Set()); setInkableOnly(false); setQuery(""); }}>Clear</button> : null}
          </div>
          <div className="faint left">{shown.length} cards · tap to add · press and hold to read</div>
        </div>
        <div className="grid">
          {shown.map((c) => {
            const n = cards[c.id] ?? 0;
            return (
              <div key={c.id} className="gcell">
                <CardView defId={c.id} size={11} onTap={() => change(c.id, 1)} onInspect={() => setInspect(c.id)} cls={n ? "ingrid" : ""} />
                {n > 0 && <div className="gcount"><button onClick={() => change(c.id, -1)}>−</button><b>{n}</b><button onClick={() => change(c.id, 1)}>+</button></div>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="bdeck">
        <div className="bhead">
          <input className="nameinput" value={name} onChange={(e) => setName(e.target.value)} placeholder="Deck name" />
          <div className={`count ${verdict.valid ? "ok" : ""}`}>{stats.total}<small> / 60+</small></div>
        </div>
        <div className="verdict">{verdict.valid ? "✓ Legal deck" : verdict.errors.map((e, i) => <div key={i}>• {e}</div>)}</div>
        <div className="bstats">
          <div><div className="slabel">Cost curve</div><Curve curve={stats.curve} /></div>
          <div><div className="slabel">Inkable</div><InkableBar inkable={stats.inkable} uninkable={stats.uninkable} /></div>
          <div className="slabel">{Object.entries(stats.byInk).map(([ink, n]) => `${ink} ${n}`).join(" · ") || "No cards yet"} {Object.entries(stats.byType).length ? "· " + Object.entries(stats.byType).map(([t, n]) => `${n} ${t.toLowerCase()}${n === 1 ? "" : "s"}`).join(", ") : ""}</div>
        </div>
        <div className="blist">
          {rows.map(({ c, n }) => c && (
            <div key={c.id} className={`brow ${c.ink2 ? "dual" : ""}`} style={{ ["--c" as string]: `var(--${c.ink})`, ["--c2" as string]: `var(--${c.ink2 ?? c.ink})` }}>
              <span className="bcost">{c.cost}</span>
              <span className="bname" onPointerUp={() => setInspect(c.id)}>{c.fullName}</span>
              <button className="step" onClick={() => change(c.id, -1)}>−</button><b className="bn">{n}</b><button className="step" onClick={() => change(c.id, 1)}>+</button>
            </div>
          ))}
          {rows.length === 0 && <div className="faint">Tap cards on the left to add them.</div>}
        </div>
        <div className="bbtns">
          <button className="btn" onClick={save} disabled={!dirty}>Save</button>
          <button className="btn ghost" onClick={exportDeck}>Export</button>
          <button className="btn ghost" onClick={() => { setText(""); setNote(""); setPanel("import"); }}>Import</button>
          <button className="btn ghost" onClick={() => (dirty ? setPanel("leave") : onClose())}>Done</button>
        </div>
      </div>

      {toast && <div className="toast bt">{toast}</div>}
      {inspect && (
        <Modal onClose={() => setInspect(null)}>
          <div className="inspect"><BigCard defId={inspect} w={300} showText={false} />
            <div className="rules"><b>{rulesText(inspect).title}</b>{rulesText(inspect).lines.map((l, i) => <div key={i}>{l}</div>)}
              <div className="row" style={{ justifyContent: "flex-start" }}><button className="opt" onClick={() => change(inspect, 1)}>Add one ({cards[inspect] ?? 0} in deck)</button></div>
              <div className="faint">Tap outside to close</div></div></div>
        </Modal>
      )}
      {(panel === "export" || panel === "import") && (
        <Modal>
          <h3>{panel === "export" ? "Export deck" : "Import deck"}</h3>
          <p>{panel === "export" ? "Copy this text to keep it or send it to someone." : "Paste a deck list: one card per line, like “4 Woody - Waiting for a Friend”."}</p>
          <textarea className="deckarea" value={text} readOnly={panel === "export"} onChange={(e) => setText(e.target.value)} onFocus={(e) => panel === "export" && e.currentTarget.select()} />
          {note && <div className="faint">{note}</div>}
          <div className="row">
            {panel === "export" ? <button className="opt" onClick={() => void copy()}>Copy</button> : <button className="opt" onClick={doImport}>Import</button>}
            <button className="opt alt" onClick={() => setPanel(null)}>Close</button>
          </div>
        </Modal>
      )}
      {panel === "leave" && (
        <Modal>
          <h3>Leave without saving?</h3><p>You have unsaved changes to this deck.</p>
          <div className="row"><button className="opt" onClick={() => { save(); onClose(); }}>Save and leave</button><button className="opt alt" onClick={onClose}>Discard changes</button><button className="opt alt" onClick={() => setPanel(null)}>Keep editing</button></div>
        </Modal>
      )}
    </div>
  );
}
