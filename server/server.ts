/* ---------- Emberfront's server (since v116) ----------
   Runs no game. It serves the built site (dist/) and, on /ws, keeps the lobbies and relays the matches:

   - A public lobby on the small Europe is always open, counting down 60 s (LOBBY_MS). When the time is up and nobody joined, it is dropped
     and a new one starts counting; when at least one player joined, the match begins for them, the bots filling the other places, and a
     new public lobby opens at once. So a new one is always counting down, whatever matches are being played.
   - A private lobby is opened by a player and joined with its code; its host starts it.
   - In a match the server gathers the players' commands and every TURN_MS sends them to everyone as one numbered turn (lockstep: each
     browser plays the same turns and computes the same game). It sets the kingdom on every command to the sender's own, so nobody can
     give orders for another. A player whose connection closes is gone for good: his kingdom stays, doing nothing ('leave'), and he can't
     come back. A match with nobody left ends.
   - Every HASH_EVERY turns each browser sends a fingerprint of its game; one that differs from the others is reported ('desync').

   Run: node server/server.ts (PORT, default 8080; LOBBY_MS to shorten the countdown for tests). */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { PROTOCOL, TURN_MS, TICKS_PER_TURN, LOBBY_MS as LOBBY_DEFAULT, PUBLIC_MAP, KINGDOMS, MAX_PLAYERS, HASH_EVERY, CODE_LEN, type LobbyInfo, type ToClient, type ToServer } from '../src/net/protocol.ts';

const PORT = Number(process.env.PORT ?? 8080);
const LOBBY_MS = Number(process.env.LOBBY_MS ?? LOBBY_DEFAULT);
const DIST = normalize(join(import.meta.dirname, '..', 'dist'));
const MAX_MSG = 4096;             // bytes a message may be
const CMDS_PER_TURN = 20;         // commands a player may send in one turn (more are dropped)
const MAX_TURNS = 4*3600*10;      // a match ends after four hours whatever happens
const PRIVATE_IDLE_MS = 30*60_000;   // a private lobby nobody starts closes after half an hour
const COMMANDS = new Set(['ally','approve','army','attack','build','call','colonize','cutTies','declare','deescalate','draftAll','endWar','merge','peace','pick','reinforceAll','research','ship','soldiers','treaty','treatyAnswer','treatyCancel','unmerge']);

interface Player { ws: WebSocket; name: string; code: string; lobby: Lobby | null; match: Match | null; nation: number; sent: number; }
interface Lobby { id: string; kind: 'public' | 'private'; map: string; endsAt: number; players: Player[]; host: Player | null; opened: number; }
interface Match { id: number; players: Player[]; turn: number; pending: unknown[]; timer: NodeJS.Timeout; hashes: Map<number, number>; desynced: boolean; started: number; }

const players = new Set<Player>();
const lobbies = new Map<string, Lobby>();   // private lobbies, by code
const matches = new Set<Match>();
let publicLobby = openPublic();
let matchSeq = 0;

function openPublic(): Lobby { return { id: 'p'+Date.now().toString(36), kind: 'public', map: PUBLIC_MAP, endsAt: Date.now()+LOBBY_MS, players: [], host: null, opened: Date.now() }; }
function newCode(){ const A='ABCDEFGHJKLMNPQRSTUVWXYZ'; let c=''; do { c=''; for (let i=0;i<CODE_LEN;i++) c+=A[randomInt(A.length)]; } while (lobbies.has(c)); return c; }
const playing = () => { let k=0; for (const m of matches) k+=m.players.length; return k; };
function send(p: Player, m: ToClient){ if (p.ws.readyState===WebSocket.OPEN) p.ws.send(JSON.stringify(m)); }
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu,'').trim().slice(0,n);

function info(l: Lobby, p: Player): LobbyInfo {
  return { id: l.id, kind: l.kind, map: l.map, left: l.kind==='public' ? Math.max(0,l.endsAt-Date.now()) : -1, players: l.players.map(q => ({ name: q.name, code: q.code })), max: MAX_PLAYERS, host: l.host===p };
}
/** Tells every player not in a match what he sees: the lobby he is in, or the public lobby. */
function broadcastLobbies(){
  const online=players.size, inGames=playing();
  for (const p of players){ if (p.match) continue; const l=p.lobby ?? publicLobby; send(p,{ type:'lobby', lobby: info(l,p), you: !!p.lobby, online, playing: inGames }); }
}
function leaveLobby(p: Player){
  const l=p.lobby; if (!l) return;
  l.players=l.players.filter(q => q!==p); p.lobby=null;
  if (l.kind==='private'){ if (!l.players.length) lobbies.delete(l.id); else if (l.host===p) l.host=l.players[0]; }
}

/* ---------- matches ---------- */
function startMatch(l: Lobby){
  const ps=l.players.slice(0,MAX_PLAYERS); if (!ps.length) return;
  const m: Match={ id: ++matchSeq, players: ps, turn: 0, pending: [], timer: setInterval(() => step(m),TURN_MS), hashes: new Map(), desynced: false, started: Date.now() };
  matches.add(m);
  const seed=randomInt(1,2147483647), humans=ps.map(p => p.code), nicks=ps.map(p => p.name);
  ps.forEach((p,i) => { p.lobby=null; p.match=m; p.nation=i+1; send(p,{ type:'start', seed, map: l.map, me: i+1, humans, nicks, rivals: KINGDOMS-ps.length, turnMs: TURN_MS, ticksPerTurn: TICKS_PER_TURN }); });
  if (l.kind==='private') lobbies.delete(l.id);
  console.log(`match ${m.id}: ${ps.length} player(s) on ${l.map}, seed ${seed}`);
}
/** One turn: the commands gathered since the last, to everyone. */
function step(m: Match){
  m.turn++;
  const msg=JSON.stringify({ type: 'turn', n: m.turn, c: m.pending } satisfies ToClient);
  m.pending=[];
  for (const p of m.players){ p.sent=0; if (p.ws.readyState===WebSocket.OPEN) p.ws.send(msg); }
  if (m.turn>=MAX_TURNS) endMatch(m,'time');
}
function endMatch(m: Match, why: string){
  clearInterval(m.timer); matches.delete(m);
  for (const p of m.players){ p.match=null; if (p.ws.readyState===WebSocket.OPEN) p.ws.close(1000,'match over'); }
  console.log(`match ${m.id} ended (${why}) after ${m.turn} turns`);
}
/** A player leaves a match (his connection closed): his kingdom stays, doing nothing, from the next turn on. */
function leaveMatch(p: Player){
  const m=p.match; if (!m) return;
  m.players=m.players.filter(q => q!==p); p.match=null;
  m.pending.push({ type: 'leave', nation: p.nation });
  if (!m.players.length) endMatch(m,'everyone left');
}
function command(p: Player, c: unknown){
  const m=p.match; if (!m || !c || typeof c!=='object') return;
  const cmd=c as Record<string, unknown>;
  if (typeof cmd.type!=='string' || !COMMANDS.has(cmd.type)) return;
  if (++p.sent>CMDS_PER_TURN) return;
  cmd.nation=p.nation;   // (a player gives orders for his own kingdom only)
  m.pending.push(cmd);
}
function hash(p: Player, turn: number, h: number){
  const m=p.match; if (!m || !Number.isInteger(turn) || turn%HASH_EVERY!==0 || turn>m.turn) return;
  const first=m.hashes.get(turn);
  if (first===undefined){ m.hashes.set(turn,h); if (m.hashes.size>40) m.hashes.delete(m.hashes.keys().next().value!); return; }
  if (first!==h && !m.desynced){ m.desynced=true; console.warn(`match ${m.id}: desync at turn ${turn} (${p.name})`); for (const q of m.players) send(q,{ type:'desync', turn }); }
}

/* ---------- messages ---------- */
function onMessage(p: Player, raw: string){
  let msg: ToServer; try { msg=JSON.parse(raw); } catch { return; }
  if (!msg || typeof msg!=='object') return;
  switch (msg.type){
    case 'hello': if (msg.v!==PROTOCOL) send(p,{ type:'error', text:'This page is out of date: reload it to play online' }); break;
    case 'join': {
      if (p.match) return;
      const l=msg.lobby==='public' ? publicLobby : lobbies.get(clean(msg.lobby,CODE_LEN).toUpperCase());
      if (!l){ send(p,{ type:'error', text:'No lobby with that code' }); return; }
      if (l.players.length>=MAX_PLAYERS){ send(p,{ type:'error', text:'That lobby is full' }); return; }
      leaveLobby(p); p.name=clean(msg.name,16) || 'Player'; p.code=clean(msg.code,3).toUpperCase(); p.lobby=l; l.players.push(p);
      broadcastLobbies(); break;
    }
    case 'create': {
      if (p.match) return;
      leaveLobby(p); p.name=clean(msg.name,16) || 'Player'; p.code=clean(msg.code,3).toUpperCase();
      const l: Lobby={ id: newCode(), kind: 'private', map: PUBLIC_MAP, endsAt: 0, players: [p], host: p, opened: Date.now() };
      lobbies.set(l.id,l); p.lobby=l; broadcastLobbies(); break;
    }
    case 'start': { const l=p.lobby; if (l && l.kind==='private' && l.host===p){ startMatch(l); broadcastLobbies(); } break; }
    case 'leave': leaveLobby(p); broadcastLobbies(); break;
    case 'cmd': command(p,msg.c); break;
    case 'hash': hash(p,msg.turn,msg.h); break;
  }
}

/* ---------- the clock: the public lobby, every quarter second ---------- */
setInterval(() => {
  const now=Date.now();
  if (now>=publicLobby.endsAt){
    const l=publicLobby; publicLobby=openPublic();   // (a new one counts down at once, matches or not)
    if (l.players.length) startMatch(l);
  }
  for (const [code,l] of lobbies) if (now-l.opened>PRIVATE_IDLE_MS){ for (const p of l.players){ p.lobby=null; send(p,{ type:'error', text:'The private lobby closed' }); } lobbies.delete(code); }
  broadcastLobbies();
},250);

/* ---------- the site ---------- */
const TYPES: Record<string, string> = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.ico':'image/x-icon', '.webp':'image/webp' };
async function serveFile(req: IncomingMessage, res: ServerResponse){
  const url=new URL(req.url ?? '/','http://x');
  if (url.pathname==='/health'){ res.writeHead(200,{ 'content-type':'application/json' }); res.end(JSON.stringify({ ok:true, online:players.size, matches:matches.size })); return; }
  let path=normalize(join(DIST,decodeURIComponent(url.pathname)));
  if (!path.startsWith(DIST)){ res.writeHead(403); res.end(); return; }
  try { if ((await stat(path)).isDirectory()) path=join(path,'index.html'); } catch { path=join(DIST,'index.html'); }
  try {
    const body=await readFile(path);
    res.writeHead(200,{ 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}
const http=createServer((req,res) => { serveFile(req,res).catch(() => { res.writeHead(500); res.end(); }); });
const wss=new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG });
wss.on('connection',ws => {
  const p: Player={ ws, name: 'Player', code: '', lobby: null, match: null, nation: 0, sent: 0 };
  players.add(p);
  send(p,{ type:'welcome', v: PROTOCOL, online: players.size, playing: playing() });
  ws.on('message',data => onMessage(p,String(data)));
  ws.on('close',() => { leaveLobby(p); leaveMatch(p); players.delete(p); });
  ws.on('error',() => {});
});
http.listen(PORT,() => console.log(`emberfront server on :${PORT} (lobby ${LOBBY_MS/1000} s)`));
