import { useState } from "react";
import { other } from "../../engine/src/index";
import { bots } from "./data";
import { playableDecks, loadSaved } from "./decks";
import { CardView } from "./CardView";
import type { GameView, Setup } from "./game";
import { cleanCode } from "./peer";
import { TUTORIAL_DECKS } from "./tutorial";
import { InspectModal } from "./Overlays";
import type { Inspected } from "./Overlays";

const Seg = <T extends string | number>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) => (
  <div className="seg">{options.map((o) => <button key={String(o.id)} className={o.id === value ? "on" : ""} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>
);

const MODES: { id: Setup["mode"] | "learn"; label: string }[] = [{ id: "learn", label: "🎓 Learn to play" }, { id: "bot", label: "Play vs Bot" }, { id: "pass", label: "Pass-and-Play" }, { id: "online", label: "Two devices" }];

export type OnlineChoice = { role: "host"; deck: string; cards: string[] } | { role: "join"; deck: string; cards: string[]; code: string };

export function SetupScreen({ onStart, onOnline, onDecks }: { onStart: (s: Setup) => void; onOnline: (c: OnlineChoice) => void; onDecks: () => void }) {
  const decks = playableDecks();
  const hidden = loadSaved().length - decks.filter((d) => d.id.startsWith("custom-")).length; // saved decks that are not legal yet
  const [mode, setMode] = useState<Setup["mode"] | "learn">("bot");
  const [role, setRole] = useState<"host" | "join">("host");
  const [code, setCode] = useState("");
  const [deck0, setDeck0] = useState(decks[0]?.id ?? "");
  const [deck1, setDeck1] = useState(decks[1]?.id ?? decks[0]?.id ?? "");
  const [bot, setBot] = useState(bots.find((b) => b.id !== "random")?.id ?? "random");
  const [first, setFirst] = useState<Setup["first"]>("random");
  const deckOpts = decks.map((d) => ({ id: d.id, label: `${d.name} (${d.ink.join("/")})` }));
  const botInfo = bots.find((b) => b.id === bot);
  if (mode === "online") {
    const ready = role === "host" || cleanCode(code).length === 4;
    return (
      <div className="screen">
        <h1>New game</h1>
        <div className="form">
          <span>Mode</span><Seg value={mode} onChange={setMode} options={MODES} />
          <span>This device</span><Seg value={role} onChange={setRole} options={[{ id: "host", label: "Create a room" }, { id: "join", label: "Join a room" }]} />
          <span>Your deck</span><Seg value={deck0} onChange={setDeck0} options={deckOpts} />
          {role === "join" && <><span>Room code</span><input className="codebox" value={code} maxLength={4} placeholder="ABCD" autoCapitalize="characters" autoCorrect="off" onChange={(e) => setCode(cleanCode(e.target.value))} /></>}
        </div>
        <p>{role === "host" ? "You get a 4-letter code. The other device picks Join a room and types it. Both devices need internet to connect; after that, play goes directly between them." : "Ask the host for their 4-letter code."}</p>
        <button className="bigbtn" disabled={!ready} onClick={() => onOnline({ ...(role === "host" ? { role } : { role, code: cleanCode(code) }), deck: deck0, cards: decks.find((d) => d.id === deck0)?.cards ?? [] } as OnlineChoice)}>{role === "host" ? "Create room" : "Join"}</button>
        <button className="bigbtn alt" onClick={onDecks}>My decks</button>
      </div>
    );
  }
  if (mode === "learn") {
    return (
      <div className="screen">
        <h1>New game</h1>
        <div className="form"><span>Mode</span><Seg value={mode} onChange={setMode} options={MODES} /></div>
        <p>A guided first game. The first move goes to you, and the coach points at what to do next, one step at a time. No cards to choose, no rules to remember: just tap the glowing card or button.</p>
        <div className="row">
          <button className="bigbtn learn" onClick={() => onStart({ mode: "bot", deck0: TUTORIAL_DECKS.player, deck1: TUTORIAL_DECKS.bot, bot: "random", first: 0, seed: Math.floor(Math.random() * 2 ** 31), tutorial: true })}>Start lesson</button>
          <button className="bigbtn alt" onClick={onDecks}>My decks</button>
        </div>
      </div>
    );
  }
  return (
    <div className="screen">
      <h1>New game</h1>
      <div className="form">
        <span>Mode</span><Seg value={mode} onChange={setMode} options={MODES} />
        <span>{mode === "bot" ? "Your deck" : "Player 1 deck"}</span><Seg value={deck0} onChange={setDeck0} options={deckOpts} />
        <span>{mode === "bot" ? "Bot deck" : "Player 2 deck"}</span><Seg value={deck1} onChange={setDeck1} options={deckOpts} />
        <span>{mode === "bot" ? "Bot style" : "Hint style"}</span>
        <div><Seg value={bot} onChange={setBot} options={bots.map((b) => ({ id: b.id, label: b.name }))} /><div className="faint left">{botInfo?.description}</div></div>
        <span>Who goes first</span>
        <Seg value={String(first)} onChange={(v) => setFirst(v === "random" ? "random" : (Number(v) as 0 | 1))}
          options={[{ id: "random", label: "Random" }, { id: "0", label: mode === "bot" ? "Me" : "Player 1" }, { id: "1", label: mode === "bot" ? "Bot" : "Player 2" }]} />
      </div>
      {hidden > 0 && <div className="faint">{hidden} saved deck{hidden > 1 ? "s aren't" : " isn't"} legal yet (60+ cards, two inks, 4 copies max), so {hidden > 1 ? "they are" : "it is"} not listed here.</div>}
      <div className="row">
        <button className="bigbtn" onClick={() => onStart({ mode, deck0, deck1, bot, first, seed: Math.floor(Math.random() * 2 ** 31) })}>Start</button>
        <button className="bigbtn alt" onClick={onDecks}>My decks</button>
      </div>
    </div>
  );
}

export function Curtain({ game }: { game: GameView }) {
  const who = (game.acting + 1);
  const s = game.state;
  const reason = s.phase === "mulligan" && !s.pending ? "Opening hand" : s.pending && s.pending.player !== s.active ? "A choice for you" : `Turn ${s.turn}`;
  return (
    <>
      <div className="lock">🔒</div>
      <h1>Player {who}'s turn</h1>
      <p>{reason}. Hand the iPad to Player {who}; the board stays hidden until they are ready.</p>
    </>
  );
}

export function Mulligan({ game, viewer, onDone }: { game: GameView; viewer: 0 | 1; onDone: () => void }) {
  const hand = game.state.players[viewer].hand;
  const [out, setOut] = useState<number[]>([]);
  const [inspect, setInspect] = useState<Inspected | null>(null);
  const toggle = (uid: number): void => setOut(out.includes(uid) ? out.filter((u) => u !== uid) : [...out, uid]);
  return (
    <>
      {inspect && <InspectModal item={inspect} state={game.state} onClose={() => setInspect(null)} />}
      <h1>Opening hand</h1>
      <p>Tap cards to replace them, or press and hold a card to zoom in. You only get one mulligan.</p>
      <div className="mullrow">{hand.map((c) => <CardView key={c.uid} defId={c.defId} inst={c} state={game.state} size={14} cls={out.includes(c.uid) ? "out" : ""} onTap={() => toggle(c.uid)} onInspect={() => setInspect({ defId: c.defId, inst: c })} />)}</div>
      <button className="bigbtn" onClick={() => { game.act({ type: "MULLIGAN", uids: out }); onDone(); }}>{out.length ? `Replace ${out.length} and keep the rest` : `Keep all ${hand.length}`}</button>
    </>
  );
}

export function GameOver({ game, viewer, onRematch, onMenu }: { game: GameView; viewer: 0 | 1; onRematch?: () => void; onMenu: () => void }) {
  const s = game.state;
  const w = s.winner ?? 0;
  const online = game.setup.mode === "online";
  const human = online ? (w === viewer ? "You win" : "Your opponent wins") : game.botSeat === null ? `Player ${w + 1} wins` : w === game.botSeat ? "The bot wins" : "You win";
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([game.logger.toJsonl()], { type: "application/jsonl" }));
    const a = document.createElement("a");
    a.href = url; a.download = `lorcana-${game.setup.seed}.jsonl`; a.click();
    URL.revokeObjectURL(url);
  };
  const o = other(w);
  return (
    <>
      <div className="trophy">🏆</div>
      <h1>{human}, {s.players[w].lore} to {s.players[o].lore}</h1>
      <p>Game ended on turn {s.turn}.</p>
      <div className="row">
        {onRematch ? <button className="bigbtn" onClick={onRematch}>Rematch</button> : online ? <p>Waiting for the host to start a rematch…</p> : null}
        {!online || onRematch ? <button className="bigbtn alt" onClick={download}>Export match log</button> : null}
        <button className="bigbtn alt" onClick={onMenu}>Menu</button>
      </div>
    </>
  );
}

/** Shown while waiting for the other device. */
export function Lobby({ code, error, onCancel }: { code?: string; error?: string; onCancel: () => void }) {
  return (
    <div className="screen">
      {error ? <><h1>Couldn't connect</h1><p>{error}</p></> : code ? <><h1>Room code</h1><div className="bigcode">{code}</div><p>On the other device choose Two devices → Join a room, and type this code. Waiting for them to join…</p></> : <><h1>Connecting…</h1><p>Contacting the matchmaking server.</p></>}
      <button className="bigbtn alt" onClick={onCancel}>{error ? "Back" : "Cancel"}</button>
    </div>
  );
}
