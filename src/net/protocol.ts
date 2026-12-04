/* ---------- the online protocol (since v116) ----------
   What the browser and the server (server/server.ts) say to each other over a WebSocket, as JSON. The server runs no game: it keeps the
   lobbies, and during a match it gathers the players' commands and sends them back to everyone as numbered turns, one every TURN_MS. Each
   browser plays every turn's TICKS_PER_TURN steps after putting the turn's commands in the queue, so all of them compute the same game.
   Shared by the server and the browser: plain types and numbers only. */

export const PROTOCOL = 3;              // bumped when the messages change: a browser and a server of different versions don't play together
export const TURN_MS = 100;             // a turn every 100 ms...
export const TICKS_PER_TURN = 2;        // ...of two steps (the game runs 20 steps a second on the clock)
export const LOBBY_MS = 60_000;         // a public lobby is open 60 s
export const PUBLIC_MAP = 'europe-s';   // the public matches are played on the small Europe...
export const KINGDOMS = 64;             // ...with 64 kingdoms, the bots filling the places nobody took
export const MAX_PLAYERS = 30;          // at most 30 people in a match
export const HASH_EVERY = 50;           // every 50 turns (5 s) each browser sends a fingerprint of its game, to catch one that went its own way

/** The next match, open to join (there is one at a time, since v117: no private lobbies). name: the player's kingdom's name ('' for his
    country's); code: his flag's country ('' for one at random). */
export interface LobbyInfo { id: string; map: string; left: number; players: { name: string; code: string }[]; max: number; }

/** From the browser. */
export type ToServer =
  | { type: 'hello'; v: number }
  | { type: 'join'; name: string; code: string; style: string }                  // into the next match (again while in it: a new name or flag)
  | { type: 'leave' }                                             // out of the lobby (in a match: close the socket, there is no coming back)
  | { type: 'cmd'; c: unknown }                                   // a command for the game (sim/state.ts Command; the server sets its nation)
  | { type: 'hash'; turn: number; h: number };

/** From the server. */
export type ToClient =
  | { type: 'welcome'; v: number; online: number; playing: number }
  | { type: 'lobby'; lobby: LobbyInfo | null; you: boolean; online: number; playing: number }   // the next match (you: this browser has joined it)
  | { type: 'start'; seed: number; map: string; me: number; humans: string[]; nicks: string[]; styles: string[]; rivals: number; turnMs: number; ticksPerTurn: number }
  | { type: 'turn'; n: number; c: unknown[] }
  | { type: 'desync'; turn: number }
  | { type: 'error'; text: string };
