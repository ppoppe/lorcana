import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Board, STAGE_H, STAGE_W } from "./Board";
import { Game } from "./game";
import type { GameView, Setup } from "./game";
import { HostLink, RemoteGame } from "./online";
import type { Msg, Transport } from "./online";
import { hostRoom, joinRoom } from "./peer";
import type { RoomHandle } from "./peer";
import { DeckBuilder } from "./DeckBuilder";
import { DeckList } from "./DeckList";
import type { SavedDeck } from "./decks";
import { validateDeck } from "../../engine/src/index";
import { Curtain, GameOver, Lobby, Mulligan, SetupScreen } from "./Screens";
import type { OnlineChoice } from "./Screens";

function useScale(): number {
  const calc = (): number => Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  const [k, setK] = useState(calc);
  useEffect(() => { const f = (): void => setK(calc()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return k;
}

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);

interface PlayProps {
  game: GameView;
  seat?: 0 | 1; // online: the seat this device plays
  lost?: string; // online: the other device is gone (shown over the board)
  code?: string;
  onMenu: () => void;
  onRematch?: () => void;
  onRejoin?: () => void;
}

function Play({ game, seat: onlineSeat, lost, code, onMenu, onRematch, onRejoin }: PlayProps) {
  const version = useSyncExternalStore(game.subscribe, game.getVersion);
  const k = useScale();
  const online = game.setup.mode === "online";
  const hotseat = game.setup.mode === "pass";
  const [viewerSeat, setViewer] = useState<0 | 1 | null>(null);
  const viewer: 0 | 1 | null = online ? onlineSeat ?? 0 : hotseat ? viewerSeat : 0;
  const s = game.state;

  // The bot moves after a short pause so its play is visible.
  useEffect(() => {
    if (!(game instanceof Game) || game.botSeat === null || game.over || game.acting !== game.botSeat) return;
    const t = setTimeout(() => game.botStep(), s.phase === "mulligan" ? 300 : 600);
    return () => clearTimeout(t);
  }, [version, game, s.phase]);

  const curtain = hotseat && !game.over && viewer !== game.acting;
  const mulligan = !game.over && !curtain && s.phase === "mulligan" && !s.pending && viewer === game.acting;
  const seat = viewer ?? game.acting;

  return (
    <div className="fit">
      <div className="scaled" style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${k})` }}>
        <Board game={game} viewer={seat} onMenu={onMenu} />
        {curtain && (
          <div className="full solid"><Curtain game={game} /><button className="bigbtn" onClick={() => setViewer(game.acting)}>I'm Player {game.acting + 1} · Show board</button></div>
        )}
        {mulligan && <div className="full solid"><Mulligan key={`${seat}`} game={game} viewer={seat} onDone={() => undefined} /></div>}
        {game.over && <div className="full solid"><GameOver game={game} viewer={seat} onRematch={onRematch} onMenu={onMenu} /></div>}
        {lost && (
          <div className="full solid" style={{ zIndex: 70 }}>
            <h1>{lost}</h1>
            {code && <p>Room code {code}</p>}
            <div className="row">{onRejoin && <button className="bigbtn" onClick={onRejoin}>Rejoin</button>}<button className="bigbtn alt" onClick={onMenu}>Menu</button></div>
          </div>
        )}
      </div>
    </div>
  );
}

type Screen = { k: "setup" } | { k: "lobby"; code?: string; error?: string } | { k: "play" } | { k: "decks" } | { k: "build"; deck: SavedDeck };

export function App() {
  const [screen, setScreen] = useState<Screen>({ k: "setup" });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [seat, setSeat] = useState<0 | 1>(0);
  const [lost, setLost] = useState<string | undefined>();
  const [roomCode, setRoomCode] = useState<string | undefined>();
  const [, tick] = useState(0);
  useEffect(() => game?.subscribe(() => tick((t) => t + 1)), [game]); // re-render when a guest's mirror receives its first state
  const room = useRef<RoomHandle | null>(null);
  const link = useRef<HostLink | null>(null);
  const joinInfo = useRef<{ code: string; deck: string; cards: string[] } | null>(null);

  const leave = (): void => {
    room.current?.close(); room.current = null;
    link.current = null; joinInfo.current = null;
    setGame(null); setSetup(null); setLost(undefined); setRoomCode(undefined);
    setScreen({ k: "setup" });
  };

  const start = (s: Setup): void => { setSetup(s); setGame(new Game(s)); setScreen({ k: "play" }); };

  // ---- hosting: this device runs the game; the guest connects, picks a deck, and we start ----
  const host = (c: OnlineChoice & { role: "host" }): void => {
    setScreen({ k: "lobby" });
    let current: Game | null = null;
    room.current = hostRoom({
      onCode: (code) => { setRoomCode(code); setScreen({ k: "lobby", code }); },
      onError: (error) => setScreen({ k: "lobby", error }),
      onGuest: (tx: Transport) => {
        const first = (m: Msg): void => {
          if (m.t !== "hello") return;
          tx.onClose(() => setLost("Your opponent disconnected. Waiting for them to rejoin…"));
          if (current) { // the guest came back: same game, fresh connection
            link.current?.close();
            tx.send({ t: "welcome", seat: 1, setup: current.setup });
            link.current = new HostLink(current, tx);
            setLost(undefined);
            return;
          }
          const bad = validateDeck(m.cards);
          if (!bad.valid) { tx.send({ t: "error", msg: "That deck isn't legal: " + bad.errors[0] }); return; }
          const s: Setup = { mode: "online", deck0: c.deck, deck1: m.deck, cards0: c.cards, cards1: m.cards, bot: "random", first: "random", seed: newSeed() };
          current = new Game(s);
          tx.send({ t: "welcome", seat: 1, setup: s });
          link.current = new HostLink(current, tx);
          setSetup(s); setSeat(0); setGame(current); setLost(undefined); setScreen({ k: "play" });
        };
        tx.onMessage(first);
      },
    });
    void current;
  };

  const rematch = (): void => {
    if (!setup || !(game instanceof Game)) return;
    const s = { ...setup, seed: newSeed() };
    const g = new Game(s);
    link.current?.setGame(g);
    setSetup(s); setGame(g);
  };

  // ---- joining: this device mirrors the host's game ----
  const join = (c: OnlineChoice & { role: "join" }): void => {
    joinInfo.current = { code: c.code, deck: c.deck, cards: c.cards };
    setLost(undefined);
    setScreen({ k: "lobby" });
    room.current?.close();
    room.current = joinRoom(c.code, {
      onError: (error) => setScreen({ k: "lobby", error }),
      onOpen: (tx: Transport) => {
        tx.onClose(() => setLost("Connection lost"));
        tx.onMessage((m) => {
          if (m.t !== "welcome") return;
          const rg = new RemoteGame(m.setup, m.seat, tx);
          setSetup(m.setup); setSeat(m.seat); setGame(rg); setScreen({ k: "play" });
        });
        tx.send({ t: "hello", deck: c.deck, cards: c.cards });
      },
    });
  };

  const onOnline = (c: OnlineChoice): void => (c.role === "host" ? host(c) : join(c));

  if (screen.k === "setup") return <SetupScreen onStart={start} onOnline={onOnline} onDecks={() => setScreen({ k: "decks" })} />;
  if (screen.k === "decks") return <DeckList onEdit={(deck) => setScreen({ k: "build", deck })} onBack={() => setScreen({ k: "setup" })} />;
  if (screen.k === "build") return <DeckBuilder deck={screen.deck} onClose={() => setScreen({ k: "decks" })} />;
  if (screen.k === "lobby") return <Lobby code={screen.code} error={screen.error} onCancel={leave} />;
  if (!game || !setup) return <SetupScreen onStart={start} onOnline={onOnline} onDecks={() => setScreen({ k: "decks" })} />;
  if (game instanceof RemoteGame && !game.ready) return <Lobby onCancel={leave} />;
  const isGuest = game instanceof RemoteGame;
  return (
    <Play key={`${setup.seed}-${seat}`} game={game} seat={setup.mode === "online" ? seat : undefined} lost={lost} code={isGuest ? joinInfo.current?.code : roomCode}
      onMenu={leave} onRematch={isGuest ? undefined : () => (setup.mode === "online" ? rematch() : start({ ...setup, seed: setup.tutorial ? setup.seed : newSeed() }))}
      onRejoin={isGuest && joinInfo.current ? () => join({ role: "join", ...joinInfo.current! }) : undefined} />
  );
}
