import { useEffect, useState, useSyncExternalStore } from "react";
import { Board, STAGE_H, STAGE_W } from "./Board";
import { Game } from "./game";
import type { Setup } from "./game";
import { Curtain, GameOver, Mulligan, SetupScreen } from "./Screens";

function useScale(): number {
  const calc = (): number => Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  const [k, setK] = useState(calc);
  useEffect(() => { const f = (): void => setK(calc()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return k;
}

function Play({ game, onMenu, onRematch }: { game: Game; onMenu: () => void; onRematch: () => void }) {
  const version = useSyncExternalStore(game.subscribe, game.getVersion);
  const k = useScale();
  const pass = game.botSeat === null;
  const [viewerSeat, setViewer] = useState<0 | 1 | null>(null);
  const viewer: 0 | 1 | null = pass ? viewerSeat : 0;
  const s = game.state;

  // The bot moves after a short pause so its play is visible.
  useEffect(() => {
    if (game.botSeat === null || game.over || game.acting !== game.botSeat) return;
    const t = setTimeout(() => game.botStep(), s.phase === "mulligan" ? 300 : 600);
    return () => clearTimeout(t);
  }, [version, game, s.phase]);

  const curtain = pass && !game.over && viewer !== game.acting;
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
        {game.over && <div className="full solid"><GameOver game={game} onRematch={onRematch} onMenu={onMenu} /></div>}
      </div>
    </div>
  );
}

export function App() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const start = (s: Setup): void => { setSetup(s); setGame(new Game(s)); };
  if (!game || !setup) return <SetupScreen onStart={start} />;
  return <Play key={setup.seed} game={game} onMenu={() => setGame(null)} onRematch={() => start({ ...setup, seed: Math.floor(Math.random() * 2 ** 31) })} />;
}
