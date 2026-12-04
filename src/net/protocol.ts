/* ---------- the online protocol (since v116) ----------
   What the browser and the server (server/server.ts) say to each other over a WebSocket, as JSON. The server runs no game: it keeps the
   lobbies, and during a match it gathers the players' commands and sends them back to everyone as numbered turns, one every TURN_MS. Each
   browser plays every turn's TICKS_PER_TURN steps after putting the turn's commands in the queue, so all of them compute the same game.
   Shared by the server and the browser: plain types and numbers only. */

export const PROTOCOL = 1;              // bumped when the messages change: a browser and a server of different versions don't play together
export const TURN_MS = 100;             // a turn every 100 ms...
export const TICKS_PER_TURN = 2;        // ...of two steps (the game runs 20 steps a second on the clock)
export const LOBBY_MS = 60_000;         // a public lobby is open 60 s
export const PUBLIC_MAP = 'europe-s';   // the public matches are played on the small Europe...
export const KINGDOMS = 64;             // ...with 64 kingdoms, the bots filling the places nobody took
export const MAX_PLAYERS = 30;          // at most 30 people in a match
export const HASH_EVERY = 50;           // every 50 turns (5 s) each browser sends a fingerprint of its game, to catch one that went its own way
export const CODE_LEN = 5;              // a private lobby's code: 5 letters

export interface LobbyInfo { id: string; kind: 'public' | 'private'; map: string; left: number; players: { name: string; code: string }[]; max: number; host?: boolean; }

/** From the browser. */
export type ToServer =
  | { type: 'hello'; v: number }
  | { type: 'join'; lobby: string; name: string; code: string }   // lobby: 'public', or a private lobby's code
  | { type: 'create'; name: string; code: string }                // open a private lobby (and join it)
  | { type: 'start' }                                             // the host starts his private lobby
  | { type: 'leave' }                                             // out of the lobby (in a match: close the socket, there is no coming back)
  | { type: 'cmd'; c: unknown }                                   // a command for the game (sim/state.ts Command; the server sets its nation)
  | { type: 'hash'; turn: number; h: number };

/** From the server. */
export type ToClient =
  | { type: 'welcome'; v: number; online: number; playing: number }
  | { type: 'lobby'; lobby: LobbyInfo | null; you: boolean; online: number; playing: number }   // the lobby the browser sees (you: it is in it)
  | { type: 'start'; seed: number; map: string; me: number; humans: string[]; nicks: string[]; rivals: number; turnMs: number; ticksPerTurn: number }
  | { type: 'turn'; n: number; c: unknown[] }
  | { type: 'desync'; turn: number }
  | { type: 'error'; text: string };
