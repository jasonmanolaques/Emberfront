/* ---------- Ducat's server (since v116) ----------
   Runs no game. It serves the built site (dist/) and, on /ws, keeps the lobbies and relays the matches:

   - The queue (since v170: queue.ts): every game mode (Grand Ducat on Europe, 2v2 and 1v1 on their own maps in turn) always has lobbies
     coming up, each counting down on its own clock; a full one starts at once, one whose time is up starts with the players it has
     (Grand Ducat's bots fill the other places; 1v1 and 2v2 have none, and pass too few players on to their next lobby). There are no
     private lobbies (they went in v117).
   - In a match the server gathers the players' commands and every TURN_MS sends them to everyone as one numbered turn (lockstep: each
     browser plays the same turns and computes the same game). It sets the kingdom on every command to the sender's own, so nobody can
     give orders for another. A player whose connection closes is gone for good: his kingdom stays, doing nothing ('leave'), and he can't
     come back. A match with nobody left ends.
   - Every HASH_EVERY turns each browser sends a fingerprint of its game; one that differs from the others is reported ('desync').
   - A person counts once (since v157): by his account when logged in, else by his browser's own id (the same in all its tabs), so two tabs
     are one player online, and a second tab can't join while the first is in the next match or playing one.

   Accounts (Discord login, settings, feedback) are in accounts.ts.

   Run: node server/server.ts (PORT, default 8080; LOBBY_MS to shorten the countdowns for tests: every mode's in step with Grand Ducat's). */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gzip, brotliCompress, constants as zc } from 'node:zlib';
import { join, extname, normalize } from 'node:path';
import { randomInt, createHash } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { accountRoute, setupAccounts, accountsOn, accountOf, awardMatch } from './accounts.ts';
import { Queue, type QLobby, type QEvents } from './queue.ts';
import { PROTOCOL, TURN_MS, TICKS_PER_TURN, LOBBY_MS as LOBBY_DEFAULT, QUEUE, HASH_EVERY, FANTASY_FLAGS, FANTASY_STYLES, levelOf, type LobbyInfo, type ToClient, type ToServer } from '../src/net/protocol.ts';

const PORT = Number(process.env.PORT ?? 8080);
const LOBBY_MS = Number(process.env.LOBBY_MS ?? LOBBY_DEFAULT);
const MINUTE_MS = Number(process.env.MINUTE_MS ?? 60_000);   // (a minute of play, for XP: tests shorten it)
const DIST = normalize(join(import.meta.dirname, '..', 'dist'));
const MAX_MSG = 4096;             // bytes a message may be
const CMDS_PER_TURN = 20;         // commands a player may send in one turn (more are dropped)
const MAX_TURNS = 4*3600*10;      // a match ends after four hours whatever happens
const COMMANDS = new Set(['ally','approve','army','attack','build','call','colonize','cutTies','declare','deescalate','draftAll','endWar','grand','merge','peace','pick','reinforceAll','research','ship','soldiers','treaty','treatyAnswer','treatyCancel','unmerge']);

interface Player { ws: WebSocket; name: string; code: string; style: string; font: string; match: Match | null; nation: number; sent: number;
  acct: { id: string; level: number } | null;   // logged in (since v147): his account, else a guest
  xpDone: boolean;                               // his XP for the match he is in is given (once a match)
  sid: string; cid: number; }                    // his browser's id (all its tabs alike: '' if it sent none), and this connection's
type Lobby = QLobby<Player>;
interface Match { id: number; players: Player[]; turn: number; pending: unknown[]; timer: NodeJS.Timeout; hashes: Map<number, number>; desynced: boolean; started: number; }

const players = new Set<Player>();
const matches = new Set<Match>();
const queue = new Queue<Player>(() => Date.now(), LOBBY_MS/LOBBY_DEFAULT);
let matchSeq = 0;
const playing = () => { let k=0; for (const m of matches) k+=m.players.length; return k; };
/** Who a connection is: his account, else his browser, else just this connection. */
const who = (p: Player) => p.acct ? 'a:'+p.acct.id : p.sid ? 's:'+p.sid : 'c:'+p.cid;
/** People online: each counted once, however many tabs. */
const online = () => { const s=new Set<string>(); for (const p of players) s.add(who(p)); return s.size; };
let connSeq = 0;
function send(p: Player, m: ToClient){ if (p.ws.readyState===WebSocket.OPEN) p.ws.send(JSON.stringify(m)); }
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu,'').trim().slice(0,n);

function info(l: Lobby): LobbyInfo {
  return { id: l.id, mode: l.mode, map: l.map, left: Math.max(0,l.endsAt-Date.now()), players: l.players.map(q => ({ name: q.name, code: q.code, lv: q.acct?.level ?? 0, team: queue.teamOf(q) })), max: QUEUE[l.mode].players };
}
/** Tells every player not in a match about the queue: every lobby coming up, who joined it, and when it begins (the browser shows the modes its player turned on). */
function broadcastLobbies(){
  const on=online(), inGames=playing(), lobbies=queue.list().map(info);
  for (const p of players){ if (p.match) continue; send(p,{ type:'lobbies', lobbies, joined: queue.of(p)?.id ?? null, team: queue.teamOf(p), online: on, playing: inGames }); }
}
function leaveLobby(p: Player){ queue.leave(p); }
/** What the queue did: matches to begin, and the players it could find no room for told so. */
function apply(ev: QEvents<Player>){
  for (const l of ev.start) startMatch(l);
  for (const p of ev.dropped) send(p,{ type:'error', text:'No room in the next match: join another' });
}

/* ---------- matches ---------- */
function startMatch(l: Lobby){
  const spec=QUEUE[l.mode], ps=l.players.slice(0,spec.players); if (!ps.length) return;
  const m: Match={ id: ++matchSeq, players: ps, turn: 0, pending: [], timer: setInterval(() => step(m),TURN_MS), hashes: new Map(), desynced: false, started: Date.now() };
  matches.add(m);
  const seed=randomInt(1,2147483647), humans=ps.map(p => p.code), nicks=ps.map(p => p.name), styles=ps.map(p => p.style), fonts=ps.map(p => p.font);
  const rivals=spec.bots ? spec.kingdoms-ps.length : 0;   // (bots fill the empty places: Grand Ducat's, and since v193 a 1v1's or 2v2's short of people)
  const teams=l.mode==='skirmish' ? queue.balance({ ...l, players: ps },ps.length+rivals) : undefined;   // (2v2: two even teams, from what the players chose; the bots fill the places left)
  ps.forEach((p,i) => { p.match=m; p.nation=i+1; p.xpDone=false; send(p,{ type:'start', seed, map: l.map, me: i+1, humans, nicks, styles, fonts, rivals, turnMs: TURN_MS, ticksPerTurn: TICKS_PER_TURN, mode: l.mode, teams }); });
  console.log(`match ${m.id}: ${ps.length} player(s) on ${l.map} (${l.mode}), seed ${seed}`);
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
  for (const p of m.players){ award(p,false,0); p.match=null; if (p.ws.readyState===WebSocket.OPEN) p.ws.close(1000,'match over'); }
  console.log(`match ${m.id} ended (${why}) after ${m.turn} turns`);
}
/** A player leaves a match (his connection closed): his kingdom stays, doing nothing, from the next turn on. */
function leaveMatch(p: Player){
  const m=p.match; if (!m) return;
  award(p,false,0);   // (one who leaves before his match is decided: XP for the time he played)
  m.players=m.players.filter(q => q!==p); p.match=null;
  m.pending.push({ type: 'leave', nation: p.nation });
  if (!m.players.length) endMatch(m,'everyone left');
}
/** A logged-in player's XP for his match, once: when it is decided for him (his 'result': he won, or his kingdom fell), or when he
    leaves it or it ends. The time is the server's own; the result (a win, the most land he held) is his browser's word. */
function award(p: Player, won: boolean, peak: number){
  const m=p.match; if (!p.acct || p.xpDone || !m) return;
  p.xpDone=true;
  const a=p.acct, minutes=(Date.now()-m.started)/MINUTE_MS;
  void awardMatch(a.id,minutes,Number(peak) || 0,won===true).then(r => { if (!r || !r.gained) return; a.level=r.level; send(p,{ type:'xp', ...r }); });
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
    case 'hello':
      if (msg.v!==PROTOCOL){ send(p,{ type:'error', text:'This page is out of date: reload it to play online' }); break; }
      if (typeof msg.sid==='string' && /^[a-z0-9]{16,40}$/.test(msg.sid)) p.sid=msg.sid;
      send(p,{ type:'welcome', v: PROTOCOL, online: online(), playing: playing() }); break;
    case 'join': {   // (into a lobby of the queue, out of any other; again while in it: a new name or flag, keeping the place)
      if (p.match) return;
      const id=String(msg.lobby ?? ''), was=queue.of(p);
      if (was?.id!==id) for (const q of players) if (q!==p && who(q)===who(p) && (queue.of(q) || q.match)){ send(p,{ type:'error', text:q.match ? 'You are playing in another tab' : 'You joined in another tab' }); return; }   // (one kingdom a person)
      p.name=clean(msg.name,16); p.code=clean(msg.code,3).toUpperCase(); p.style=String(msg.style ?? '').replace(/[^a-z]/g,'').slice(0,16);
      p.font=String(msg.font ?? '').replace(/[^a-z]/g,'').slice(0,16);
      if (accountsOn && !p.acct){ if (FANTASY_FLAGS.includes(p.code)) p.code=''; if (FANTASY_STYLES.includes(p.style)) p.style=''; p.font=''; }   // (fantasy, and a lettering of one's own, are for accounts)
      const r=queue.join(p,id);
      if (typeof r==='string'){ send(p,{ type:'error', text:r }); break; }
      apply(r); broadcastLobbies(); break;
    }
    case 'team': { if (p.match) return; const e=queue.setTeam(p,Number(msg.team)); if (e) send(p,{ type:'error', text:e }); broadcastLobbies(); break; }   // (2v2: since v172)
    case 'leave': leaveLobby(p); broadcastLobbies(); break;
    case 'cmd': command(p,msg.c); break;
    case 'hash': hash(p,msg.turn,msg.h); break;
    case 'result': award(p,msg.won===true,Number(msg.peak)); break;
  }
}

/* ---------- the clock: the queue, every quarter second ---------- */
setInterval(() => { apply(queue.tick()); broadcastLobbies(); },250);

/* ---------- the site ---------- */
const TYPES: Record<string, string> = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.ico':'image/x-icon', '.webp':'image/webp' };
/* The site's files, read once and kept with their compressed forms (since v180: sent uncompressed before, 3.6 MB of script on a first visit).
   Text files are compressed in the background as they are first read (brotli at its best, which takes a couple of seconds for the script,
   and gzip, which is quick); until a form is ready the next best is sent. All are read at start-up, so the first visitors already get them.
   A file is read again if it changes on disk. Every response carries an ETag: a page asked for again unchanged is answered 304. */
const COMPRESS=new Set(['.html','.js','.css','.json','.svg']);
interface Packed { mtime: number; raw: Buffer; etag: string; gz?: Buffer; br?: Buffer }
const packed=new Map<string, Packed>();
const gzipP=promisify(gzip), brotliP=promisify(brotliCompress);
async function packedOf(path: string, mtime: number): Promise<Packed> {
  let p=packed.get(path);
  if (p && p.mtime===mtime) return p;
  const raw=await readFile(path);
  const q: Packed={ mtime, raw, etag:'"'+createHash('sha1').update(raw).digest('base64url').slice(0,22)+'"' };
  packed.set(path,q);
  if (COMPRESS.has(extname(path)) && raw.length>=1024){
    gzipP(raw,{ level:9 }).then(b => { q.gz=b; },() => {});
    brotliP(raw,{ params:{ [zc.BROTLI_PARAM_QUALITY]:11, [zc.BROTLI_PARAM_SIZE_HINT]:raw.length } }).then(b => { q.br=b; },() => {});
  }
  return q;
}
async function warm(dir: string){
  for (const e of await readdir(dir,{ withFileTypes:true })){
    const f=join(dir,e.name);
    if (e.isDirectory()) await warm(f); else await packedOf(f,(await stat(f)).mtimeMs);
  }
}
async function serveFile(req: IncomingMessage, res: ServerResponse){
  const url=new URL(req.url ?? '/','http://x');
  if (url.pathname==='/health'){ res.writeHead(200,{ 'content-type':'application/json' }); res.end(JSON.stringify({ ok:true, online:online(), matches:matches.size })); return; }
  if (await accountRoute(req,res,url)) return;
  if (url.pathname==='/privacy') url.pathname='/privacy.html';
  let path=normalize(join(DIST,decodeURIComponent(url.pathname)));
  if (!path.startsWith(DIST)){ res.writeHead(403); res.end(); return; }
  try { if ((await stat(path)).isDirectory()) path=join(path,'index.html'); } catch { path=join(DIST,'index.html'); }
  try {
    const f=await packedOf(path,(await stat(path)).mtimeMs);
    const head: Record<string, string>={ 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'etag': f.etag };
    if (COMPRESS.has(extname(path))) head['vary']='Accept-Encoding';
    if (req.headers['if-none-match']===f.etag){ res.writeHead(304,head); res.end(); return; }
    const accept=String(req.headers['accept-encoding'] ?? '');
    let body=f.raw;
    if (f.br && /\bbr\b/.test(accept)){ body=f.br; head['content-encoding']='br'; }
    else if (f.gz && /\bgzip\b/.test(accept)){ body=f.gz; head['content-encoding']='gzip'; }
    head['content-length']=String(body.length);
    res.writeHead(200,head);
    res.end(req.method==='HEAD' ? undefined : body);
  } catch { res.writeHead(404); res.end('not found'); }
}
const http=createServer((req,res) => { serveFile(req,res).catch(() => { res.writeHead(500); res.end(); }); });
const wss=new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG });
wss.on('connection',(ws,req) => {
  const p: Player={ ws, name: '', code: '', style: '', font: '', match: null, nation: 0, sent: 0, acct: null, xpDone: false, sid: '', cid: ++connSeq };
  void accountOf(req).then(a => { if (a) p.acct={ id: a.id, level: levelOf(a.xp) }; });
  players.add(p);   // (welcomed once it says hello, and who it is)
  ws.on('message',data => onMessage(p,String(data)));
  ws.on('close',() => { leaveLobby(p); leaveMatch(p); players.delete(p); });
  ws.on('error',() => {});
});
http.listen(PORT,() => console.log(`ducat server on :${PORT} (Grand Ducat lobbies ${LOBBY_MS/1000} s)`));
warm(DIST).catch(() => {});   // (the site's files read and compressed ahead of the first visitors)
void setupAccounts();
