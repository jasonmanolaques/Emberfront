/* ---------- the online protocol (since v116) ----------
   What the browser and the server (server/server.ts) say to each other over a WebSocket, as JSON. The server runs no game: it keeps the
   lobbies, and during a match it gathers the players' commands and sends them back to everyone as numbered turns, one every TURN_MS. Each
   browser plays every turn's TICKS_PER_TURN steps after putting the turn's commands in the queue, so all of them compute the same game.
   Shared by the server and the browser: plain types and numbers only. */

export const PROTOCOL = 10;              // bumped when the messages change: a browser and a server of different versions don't play together
export const TURN_MS = 100;             // a turn every 100 ms...
export const TICKS_PER_TURN = 2;        // ...of two steps (the game runs 20 steps a second on the clock)
export const LOBBY_MS = 60_000;         // a public lobby is open 60 s
export const PUBLIC_MAP = 'europe-s';   // the public matches are played on the small Europe...
export const KINGDOMS = 64;             // ...with 64 kingdoms, the bots filling the places nobody took
export const MAX_PLAYERS = 30;          // at most 30 people in a match
export const HASH_EVERY = 50;           // every 50 turns (5 s) each browser sends a fingerprint of its game, to catch one that went its own way

/** The flags and building styles only a logged-in player may use (since v147; core/countries.ts and core/cultures.ts mark them fantasy:
    tests/accounts.test.ts checks the lists agree). Where accounts are off (no server, or one without a database) everyone may. */
export const FANTASY_FLAGS = ['ASH','DRG','FRS','SUN','NIG','IRN','EMB','TID','STG','RAV','GRF','SRP','STM','ROS','OBS','WLF','AMB','SKY','BLD','CRY','THR','GLD','VOI','LIO','SAL'];
export const FANTASY_STYLES = ['elven','dwarven','crystal','infernal','frost','mushroom','sylvan','celestial'];

/** Levels (since v147): level L needs 50·L·(L-1) XP in all (level 2 at 100, 5 at 1000, 10 at 4500, 20 at 19 000). */
export const xpForLevel = (L: number) => 50*L*(L-1);
export function levelOf(xp: number){ let L=1; while (xpForLevel(L+1)<=xp) L++; return L; }
/** The XP a match gives a logged-in player: 5 a minute his kingdom stood (at most 90 minutes), up to 400 for the most land it held
    (its peak share of the land), 300 for a win. Nothing for a match left within 2 minutes; no win bonus within 5. */
export function matchXp(minutes: number, peak: number, won: boolean){
  if (!(minutes>=2)) return 0;
  return Math.round(5*Math.min(minutes,90)+400*Math.max(0,Math.min(1,peak || 0))+(won && minutes>=5 ? 300 : 0));
}

/** The next match, open to join (there is one at a time, since v117: no private lobbies). name: the player's kingdom's name ('' for his
    country's); code: his flag's country ('' for one at random). */
export interface LobbyInfo { id: string; map: string; left: number; players: { name: string; code: string; lv: number }[]; max: number; }   // (lv: a logged-in player's level, 0 for a guest)

/** From the browser. */
export type ToServer =
  | { type: 'hello'; v: number; sid?: string }                   // sid: this browser's own id, the same in all its tabs (since v157: one person, one player)
  | { type: 'join'; name: string; code: string; style: string; font?: string }                  // into the next match (again while in it: a new name or flag)
  | { type: 'leave' }                                             // out of the lobby (in a match: close the socket, there is no coming back)
  | { type: 'cmd'; c: unknown }                                   // a command for the game (sim/state.ts Command; the server sets its nation)
  | { type: 'hash'; turn: number; h: number }
  | { type: 'result'; won: boolean; peak: number };                // his match is decided for him (won, or his kingdom fell), or he leaves it: once a match

/** From the server. */
export type ToClient =
  | { type: 'welcome'; v: number; online: number; playing: number }
  | { type: 'lobby'; lobby: LobbyInfo | null; you: boolean; online: number; playing: number }   // the next match (you: this browser has joined it)
  | { type: 'start'; seed: number; map: string; me: number; humans: string[]; nicks: string[]; styles: string[]; fonts?: string[]; rivals: number; turnMs: number; ticksPerTurn: number }
  | { type: 'turn'; n: number; c: unknown[] }
  | { type: 'desync'; turn: number }
  | { type: 'xp'; gained: number; xp: number; level: number }      // a logged-in player's XP for the match (after his 'result')
  | { type: 'error'; text: string };
