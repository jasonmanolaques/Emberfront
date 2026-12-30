/* ---------- the online protocol (since v116) ----------
   What the browser and the server (server/server.ts) say to each other over a WebSocket, as JSON. The server runs no game: it keeps the
   lobbies, and during a match it gathers the players' commands and sends them back to everyone as numbered turns, one every TURN_MS. Each
   browser plays every turn's TICKS_PER_TURN steps after putting the turn's commands in the queue, so all of them compute the same game.
   Shared by the server and the browser: plain types and numbers only. */

export const PROTOCOL = 19;              // bumped when the messages change: a browser and a server of different versions don't play together
export const TURN_MS = 100;             // a turn every 100 ms...
export const TICKS_PER_TURN = 2;        // ...of two steps (the game runs 20 steps a second on the clock)
export const LOBBY_MS = 60_000;         // a Grand Ducat lobby is open 60 s (the other modes' times are in QUEUE, in step with it)
export const PUBLIC_MAP = 'europe-s';   // Grand Ducat is played on the small Europe (and since v175 on Russia, in turn: QUEUE)...
export const KINGDOMS = 64;             // ...with 64 kingdoms, the bots filling the places nobody took
export const MAX_PLAYERS = 30;          // at most 30 people in a match

/* The queue (since v170, after OpenFront's): each game mode runs on its own, always with QUEUE_AHEAD lobbies coming up, one after another
   every `every` ms, its maps in turn. A lobby that fills starts at once; when its time is up it starts with the players it has if they are
   at least `min` (an even number of them for a mode that is `even`), the bots filling the rest where the mode has bots; else its players
   move on to the mode's next lobby, still queued. Since v193 every mode has bots and starts with one player: a 1v1 or 2v2 short of people
   when its time is up is played against bots (before, its players were passed on and on, and a lone player's match never began).
   No two lobbies of the whole queue start within QUEUE_GAP of each other, so the soonest is always clear. */
export type QueueMode = 'grand' | 'skirmish' | 'duel';
export interface ModeSpec { maps: string[]; players: number; kingdoms: number; min: number; every: number; even?: boolean; bots: boolean }
export const QUEUE: Record<QueueMode, ModeSpec> = {
  grand: { maps: ['europe-s','russia'], players: MAX_PLAYERS, kingdoms: KINGDOMS, min: 1, every: LOBBY_MS, bots: true },
  skirmish: { maps: ['balkan','italy','japan'], players: 4, kingdoms: 4, min: 1, every: 45_000, bots: true },   // (min 2, even, no bots before v193)
  duel: { maps: ['britain','france'], players: 2, kingdoms: 2, min: 1, every: 35_000, bots: true },   // (min 2, no bots before v193)
};
/** The teams a 2v2 player chooses from (their colours: TEAM_COLORS in sim/modes.ts). */
export const TEAM_COUNT = 10;
export const QUEUE_MODES = Object.keys(QUEUE) as QueueMode[];
export const QUEUE_AHEAD = 3;           // lobbies each mode has coming up
export const QUEUE_GAP = 6_000;         // the least time between two lobbies' starts, across the modes
export const HASH_EVERY = 50;           // every 50 turns (5 s) each browser sends a fingerprint of its game, to catch one that went its own way

/** The flags and building styles only a logged-in player may use (since v147; core/countries.ts and core/cultures.ts mark them fantasy:
    tests/accounts.test.ts checks the lists agree). Where accounts are off (no server, or one without a database) everyone may. */
export const FANTASY_FLAGS = ['ASH','DRG','FRS','SUN','NIG','IRN','EMB','TID','STG','RAV','GRF','SRP','STM','ROS','OBS','WLF','AMB','SKY','BLD','CRY','THR','GLD','VOI','LIO','SAL',
  'KRK','PHX','HYD','UNI','BEA','TSK','SWN','FOX','SCR','SCP','SPI','BNE','SPR','ANV','TRE','HRG','THS','LHT','CMP','WHT','BEE','HRS','BLA','AXE','BOW',
  'GRL','RUN','TRI','SVN','MTN','VOL','CMT','LOT','TGR','FTH','WHL','FSH','CRL','ELM','DUN','RKH','SCL','OAK','ECL','GLS','TWR','BAT','MSK','TRT','VIN'];   // (the second line on: since v197)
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

/** A lobby of the queue, open to join. Players: name, the kingdom's name ('' for its country's); code, its flag's country ('' for one at random). */
export interface LobbyInfo { id: string; mode: QueueMode; map: string; left: number; players: { name: string; code: string; lv: number; team: number }[]; max: number; }   // (lv: a logged-in player's level, 0 for a guest; team: the 2v2 team chosen, 1..10, or 0)

/** From the browser. */
export type ToServer =
  | { type: 'hello'; v: number; sid?: string; rejoin?: { token: string; from: number } }   // sid: this browser's own id, the same in all its tabs (since v157: one person, one player); rejoin: back into the match its connection dropped out of (since v205: the token its 'start' gave, and the last turn it had)
  | { type: 'join'; lobby: string; name: string; code: string; style: string; font?: string }    // into that lobby, out of any other (again while in it: a new name or flag)
  | { type: 'team'; team: number }                                // in a 2v2 lobby: the team to play on (1..10, a colour of TEAM_COLORS in sim/modes.ts; 0: none yet)
  | { type: 'leave' }                                             // out of the lobby (in a match: close the socket with code 1000, for good)
  | { type: 'cmd'; c: unknown }                                   // a command for the game (sim/state.ts Command; the server sets its nation)
  | { type: 'hash'; turn: number; h: number }
  | { type: 'result'; won: boolean; peak: number };                // his match is decided for him (won, or his kingdom fell), or he leaves it: once a match

/** From the server. */
export type ToClient =
  | { type: 'welcome'; v: number; online: number; playing: number }
  | { type: 'lobbies'; lobbies: LobbyInfo[]; joined: string | null; team?: number; online: number; playing: number }   // the queue, soonest first (joined: the lobby this browser is in; team: its 2v2 team, since v172)
  | { type: 'start'; seed: number; map: string; me: number; humans: string[]; nicks: string[]; styles: string[]; fonts?: string[]; rivals: number; turnMs: number; ticksPerTurn: number; mode: QueueMode; teams?: number[]; token?: string }   // (mode and teams since v172: teams[i] the team of humans[i], in a 2v2)
  | { type: 'turn'; n: number; c: unknown[] }
  | { type: 'rejoined'; turn: number }                            // back in the match (since v205): the turns it missed follow, up to this one
  | { type: 'desync'; turn: number }                              // this browser's game differs from most players' since that turn (since v205 told to it alone)
  | { type: 'xp'; gained: number; xp: number; level: number }      // a logged-in player's XP for the match (after his 'result')
  | { type: 'error'; text: string };
