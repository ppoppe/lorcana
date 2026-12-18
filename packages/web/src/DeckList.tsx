import { useState } from "react";
import { decks as starters } from "./data";
import { check, countOf, inksOf, loadSaved, newDeckId, removeDeck, upsertDeck } from "./decks";
import type { SavedDeck } from "./decks";

const asCards = (list: string[]): Record<string, number> => list.reduce<Record<string, number>>((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});

export function DeckList({ onEdit, onBack }: { onEdit: (d: SavedDeck) => void; onBack: () => void }) {
  const [list, setList] = useState(loadSaved());
  const [confirm, setConfirm] = useState<string | null>(null);
  const refresh = (): void => setList(loadSaved());
  const copyStarter = (id: string): void => {
    const s = starters.find((d) => d.id === id);
    if (!s) return;
    const d: SavedDeck = { id: newDeckId(), name: `${s.name} (copy)`, cards: asCards(s.cards), updated: Date.now() };
    upsertDeck(d);
    onEdit(d);
  };
  const duplicate = (d: SavedDeck): void => { upsertDeck({ ...d, id: newDeckId(), name: `${d.name} (copy)` }); refresh(); };
  return (
    <div className="screen">
      <h1>My decks</h1>
      <div className="decklist">
        {list.length === 0 && <div className="faint">No decks yet. Make a new one, or copy a starter deck to change it.</div>}
        {list.map((d) => {
          const v = check(d.cards);
          return (
            <div key={d.id} className="deckrow">
              <div className="dinfo"><b>{d.name}</b><span className="faint">{countOf(d.cards)} cards · {inksOf(d.cards).join(" / ") || "empty"} · {v.valid ? "legal" : "not legal yet"}</span></div>
              <button className="btn" onClick={() => onEdit(d)}>Edit</button>
              <button className="btn ghost" onClick={() => duplicate(d)}>Copy</button>
              {confirm === d.id ? <button className="btn danger" onClick={() => { removeDeck(d.id); setConfirm(null); refresh(); }}>Delete?</button> : <button className="btn ghost" onClick={() => setConfirm(d.id)}>Delete</button>}
            </div>
          );
        })}
      </div>
      <div className="row">
        <button className="bigbtn" onClick={() => onEdit({ id: newDeckId(), name: "New deck", cards: {}, updated: Date.now() })}>New deck</button>
        {starters.map((s) => <button key={s.id} className="bigbtn alt" onClick={() => copyStarter(s.id)}>Copy “{s.name}”</button>)}
        <button className="bigbtn alt" onClick={onBack}>Back</button>
      </div>
    </div>
  );
}
