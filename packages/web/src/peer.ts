/** PeerJS (WebRTC) transport for two-device play. The public PeerJS cloud server only introduces the two devices; game data goes directly between them. */
import Peer from "peerjs";
import type { DataConnection } from "peerjs";
import type { Msg, Transport } from "./online";

const PREFIX = "lorcana-lab-";
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ"; // no I or O: easy to read aloud
export const cleanCode = (s: string): string => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
const randomCode = (): string => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");

function wrap(conn: DataConnection): Transport {
  let cb: ((m: Msg) => void) | null = null;
  const early: Msg[] = [];
  let onClose: (() => void) | null = null;
  conn.on("data", (d) => { if (cb) cb(d as Msg); else early.push(d as Msg); });
  conn.on("close", () => onClose?.());
  conn.on("error", () => onClose?.());
  return {
    send: (m) => { if (conn.open) conn.send(m); },
    close: () => conn.close(),
    onMessage: (f) => { cb = f; while (early.length) f(early.shift() as Msg); },
    onClose: (f) => { onClose = f; },
  };
}

export interface RoomHandle { close(): void }

/** Open a room with a fresh 4-letter code. `onGuest` fires for each device that connects (also a rejoin). */
export function hostRoom(h: { onCode(code: string): void; onGuest(tx: Transport): void; onError(msg: string): void }): RoomHandle {
  let peer: Peer | null = null;
  let closed = false;
  const open = (attempt: number): void => {
    const code = randomCode();
    const p = new Peer(PREFIX + code);
    peer = p;
    p.on("open", () => h.onCode(code));
    // Sleeping iPads drop the link to the matchmaking server; until it is restored nobody can find the room (rejoin fails with "no room").
    const revive = (): void => { if (!closed && !p.destroyed && p.disconnected) p.reconnect(); };
    p.on("disconnected", revive);
    document.addEventListener("visibilitychange", revive);
    p.on("close", () => document.removeEventListener("visibilitychange", revive));
    p.on("connection", (conn) => conn.on("open", () => h.onGuest(wrap(conn))));
    p.on("error", (e) => {
      if (closed) return;
      if (e.type === "unavailable-id" && attempt < 8) { p.destroy(); open(attempt + 1); return; }
      h.onError(e.type === "network" || e.type === "server-error" || e.type === "socket-error" ? "Can't reach the matchmaking server. Check the internet connection." : `Connection problem (${e.type}).`);
    });
  };
  open(0);
  return { close: () => { closed = true; peer?.destroy(); } };
}

/** Connect to a room by its code. */
export function joinRoom(code: string, h: { onOpen(tx: Transport): void; onError(msg: string): void }): RoomHandle {
  let closed = false;
  const peer = new Peer();
  let tries = 0;
  const dial = (): void => {
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: "json" });
    conn.on("open", () => { if (!closed) h.onOpen(wrap(conn)); });
  };
  peer.on("open", dial);
  peer.on("error", (e) => {
    if (closed) return;
    if (e.type === "peer-unavailable" && ++tries < 5) { setTimeout(() => { if (!closed) dial(); }, 2000); return; } // the host may still be reconnecting to the server
    h.onError(e.type === "peer-unavailable" ? `No room with code ${code}. Check the code, and that the host is still waiting.` : e.type === "network" || e.type === "server-error" || e.type === "socket-error" ? "Can't reach the matchmaking server. Check the internet connection." : `Connection problem (${e.type}).`);
  });
  return { close: () => { closed = true; peer.destroy(); } };
}
