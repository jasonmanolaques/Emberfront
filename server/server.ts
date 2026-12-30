/* ---------- Ducat's server (since v116) ----------
   Runs no game. It serves the built site (dist/) and, on /ws, keeps the lobbies and relays the matches:

   - The queue (since v170: queue.ts): every game mode (Grand Ducat on Europe, 2v2 and 1v1 on their own maps in turn) always has lobbies
     coming up, each counting down on its own clock; a full one starts at once, one whose time is up starts with the players it has
     (Grand Ducat's bots fill the other places; 1v1 and 2v2 have none, and pass too few players on to their next lobby). There are no
     private lobbies (they went in v117).
   - In a match the server gathers the players' commands and every TURN_MS sends them to everyone as one numbered turn (lockstep: each
     browser plays the same turns and computes the same game). It sets the kingdom on every command to the sender's own, so nobody can
     give orders for another. A player who leaves is gone for good: his kingdom stays, doing nothing ('leave'). One whose connection
     drops has GRACE_MS to come back (since v205). A match with nobody left ends.
   - Every HASH_EVERY turns each browser sends a fingerprint of its game; a player whose fingerprint differs from most players' is told
     so ('desync'), that player alone (since v205). A browser that stops reading has its connection cut past SLOW_BYTES unread.
   - A person counts once (since v157): by his account when logged in, else by his browser's own id (the same in all its tabs), so two tabs
     are one player online, and a second tab can't join while the first is in the next match or playing one.

   Accounts (Discord login, settings, feedback) are in accounts.ts.

   Run: node server/server.ts (PORT, default 8080; LOBBY_MS to shorten the countdowns for tests: every mode's in step with Grand Ducat's). */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gzip, brotliCompress, constants as zc } from 'node:zlib';
import { join, extname, normalize } from 'node:path';
import { randomInt, randomBytes, createHash } from 'node:crypto';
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
const SLOW_BYTES = Number(process.env.SLOW_BYTES) || 1<<20;   // turns unread by a browser past which its connection is cut (a megabyte: ten minutes and more of turns; SLOW_BYTES for tests)
const COMMANDS = new Set(['ally','approve','army','attack','build','call','colonize','cutTies','declare','deescalate','draftAll','endWar','grand','merge','peace','pick','reinforceAll','research','ship','soldiers','treaty','treatyAnswer','treatyCancel','unmerge']);

interface Player { ws: WebSocket; name: string; code: string; style: string; font: string; match: Match | null; nation: number; sent: number;
  acct: { id: string; level: number } | null;   // logged in (since v147): his account, else a guest
  xpDone: boolean;                               // his XP for the match he is in is given (once a match)
  sid: string; cid: number;                      // his browser's id (all its tabs alike: '' if it sent none), and this connection's
  outOfStep: number;                             // the turn this player's game was found to differ from the others' (0: in step)
  token: string;                                 // in a match: what this player's browser shows to come back into it (since v205)
  away: number; awayTimer: NodeJS.Timeout | null; }   // the connection dropped (Date.now(); 0: here), and the end of the wait
type Lobby = QLobby<Player>;
interface Match { id: number; players: Player[]; turn: number; pending: unknown[]; timer: NodeJS.Timeout; started: number;
  prints: Map<number, Map<Player, number>>;   // the fingerprints said for each turn not yet judged, by player
  verdict: Map<number, number>;               // the last turns judged: the fingerprint most players had
  outOfStep: number;                          // how many of its players were found out of step
  log: string[]; }                            // the last LOG_TURNS turns sent, by turn % LOG_TURNS (for those who come back)

const players = new Set<Player>();
/** Counts since the server started (for the logs and the load test): players found out of step, connections cut for not reading. */
const stats = { outOfStep: 0, cut: 0, away: 0, back: 0 };
/** Each connection's player (a player coming back takes his new connection over). */
const conns = new Map<WebSocket, Player>();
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
  const m: Match={ id: ++matchSeq, players: ps, turn: 0, pending: [], timer: setInterval(() => step(m),TURN_MS), started: Date.now(), prints: new Map(), verdict: new Map(), outOfStep: 0, log: [] };
  matches.add(m);
  const seed=randomInt(1,2147483647), humans=ps.map(p => p.code), nicks=ps.map(p => p.name), styles=ps.map(p => p.style), fonts=ps.map(p => p.font);
  const rivals=spec.bots ? spec.kingdoms-ps.length : 0;   // (bots fill the empty places: Grand Ducat's, and since v193 a 1v1's or 2v2's short of people)
  const teams=l.mode==='skirmish' ? queue.balance({ ...l, players: ps },ps.length+rivals) : undefined;   // (2v2: two even teams, from what the players chose; the bots fill the places left)
  ps.forEach((p,i) => { p.match=m; p.nation=i+1; p.xpDone=false; p.outOfStep=0; p.token=randomBytes(18).toString('base64url'); send(p,{ type:'start', seed, map: l.map, me: i+1, humans, nicks, styles, fonts, rivals, turnMs: TURN_MS, ticksPerTurn: TICKS_PER_TURN, mode: l.mode, teams, token: p.token }); });
  console.log(`match ${m.id}: ${ps.length} player(s) on ${l.map} (${l.mode}), seed ${seed}`);
}
/** One turn: the commands gathered since the last, to everyone. */
function step(m: Match){
  m.turn++;
  const msg=JSON.stringify({ type: 'turn', n: m.turn, c: m.pending } satisfies ToClient);
  m.pending=[]; m.log[m.turn%LOG_TURNS]=msg;
  for (let i=0;i<m.players.length;i++){ const p=m.players[i]; p.sent=0;
    if (p.ws.readyState!==WebSocket.OPEN) continue;
    p.ws.send(msg);
    // a browser that has stopped reading (a phone asleep, a frozen tab): its turns pile up here, unread. Past SLOW_BYTES its connection is
    // cut (since v205), rather than the server holding on to them without end; nobody else ever waits for a slow browser either way
    if (p.ws.bufferedAmount>SLOW_BYTES){ console.warn(`match ${m.id}: ${p.name} cut off, ${p.ws.bufferedAmount} bytes unread`); stats.cut++; p.ws.terminate(); }
  }
  if (m.turn%HASH_EVERY===0) for (const t of [...m.prints.keys()]) if (m.turn-t>=JUDGE_TURNS) judge(m,t);   // (those who never said are left out)
  if (m.turn>=MAX_TURNS) endMatch(m,'time');
}
function endMatch(m: Match, why: string){
  clearInterval(m.timer); matches.delete(m);
  for (const p of m.players){ award(p,false,0); p.match=null; if (p.ws.readyState===WebSocket.OPEN) p.ws.close(1000,'match over'); if (p.away) gone(p); }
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
/* ---------- coming back (since v205) ----------
   A player whose connection drops in a match (not one who left it: the browser closes with 1000, or 1001 as its page goes) keeps their place
   for GRACE_MS: their kingdom waits, as it would for orders. Their browser, its game still in hand, connects again and says so ('hello' with the
   token its 'start' gave and the last turn it had); it is sent the turns it missed, from the last LOG_TURNS, plays them through, and is back.
   Past GRACE_MS they have left the match ('leave'), as before. (A browser that reloads or closes has no game to come back with: it leaves.) */
const GRACE_MS = Number(process.env.GRACE_MS) || 90_000;   // (GRACE_MS for tests)
const LOG_TURNS = 1800;   // turns kept for those coming back: three minutes, more than GRACE_MS (under a megabyte a match)
function dropped(p: Player, code: number){
  leaveLobby(p);
  if (!p.match || code===1000 || code===1001){ leaveMatch(p); players.delete(p); return; }
  p.away=Date.now(); stats.away++;
  p.awayTimer=setTimeout(() => { p.awayTimer=null; if (p.away){ console.log(`match ${p.match?.id}: ${p.name} did not come back`); leaveMatch(p); gone(p); } },GRACE_MS);
}
/** A player away for good: no longer waited for. */
function gone(p: Player){ p.away=0; if (p.awayTimer){ clearTimeout(p.awayTimer); p.awayTimer=null; } players.delete(p); }
/** Connection p says it is player `token`'s browser, back with the turns up to `from`: it takes that player's place. */
function rejoin(p: Player, token: unknown, from: unknown){
  let q: Player | null=null;
  if (typeof token==='string' && token.length>=16) for (const x of players) if (x.match && x.token===token){ q=x; break; }
  if (q===p) return;   // (back already, on this connection)
  const m=q?.match;
  if (!q || !m || typeof from!=='number' || !Number.isInteger(from) || from>m.turn || from<m.turn-LOG_TURNS){
    send(p,{ type:'error', text:'The match could not be rejoined' }); return;
  }
  if (q.ws!==p.ws){ conns.delete(q.ws); if (q.ws.readyState!==WebSocket.CLOSED) q.ws.terminate(); }   // (its old connection, if the server had not yet seen it drop)
  leaveLobby(p); q.ws=p.ws; conns.set(p.ws,q); players.delete(p);
  if (q.away){ q.away=0; if (q.awayTimer){ clearTimeout(q.awayTimer); q.awayTimer=null; } }
  stats.back++;
  console.log(`match ${m.id}: ${q.name} back after ${m.turn-from} turns`);
  send(q,{ type:'rejoined', turn: m.turn });
  for (let t=from+1;t<=m.turn;t++) q.ws.send(m.log[t%LOG_TURNS]);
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
/* ---------- in step (since v205) ----------
   Every HASH_EVERY turns each browser says the fingerprint of its game (sim/match.ts stateHash). When all the match's players have said
   theirs for a turn (or JUDGE_TURNS later, with those who did), the one most of them have is the game; a player whose fingerprint differs
   is out of step, and told so, that player alone ('desync'). (Before, the first to say was taken for the game, and a difference told everyone:
   one browser in error made the whole match look out of step.) A fingerprint said late, for a turn already judged, is set against its
   verdict. */
const JUDGE_TURNS = 300;   // a turn's fingerprints are judged at most 30 s after it, whoever has not said
const VERDICTS = 40;       // turns judged and remembered, for those who say late
function hash(p: Player, turn: number, h: number){
  const m=p.match; if (!m || !Number.isInteger(turn) || turn<=0 || turn%HASH_EVERY!==0 || turn>m.turn || typeof h!=='number' || !Number.isFinite(h)) return;
  const v=m.verdict.get(turn);
  if (v!==undefined){ if (v!==h) outOfStep(m,p,turn,h,v); return; }
  let row=m.prints.get(turn); if (!row){ row=new Map(); m.prints.set(turn,row); }
  row.set(p,h);
  if (row.size>=m.players.length) judge(m,turn);
}
function judge(m: Match, turn: number){
  const row=m.prints.get(turn); if (!row) return;
  m.prints.delete(turn);
  const votes=new Map<number, number>(); for (const h of row.values()) votes.set(h,(votes.get(h) ?? 0)+1);
  let best=0, most=0, tied=false; for (const [h,k] of votes){ if (k>most){ best=h; most=k; tied=false; } else if (k===most) tied=true; }
  m.verdict.set(turn,best); if (m.verdict.size>VERDICTS) m.verdict.delete(m.verdict.keys().next().value!);
  if (votes.size<2) return;
  if (tied) console.warn(`match ${m.id}: turn ${turn}, no fingerprint most players have (${[...votes.values()].join(' / ')})`);
  for (const [q,h] of row) if (tied || h!==best) outOfStep(m,q,turn,h,best);   // (no majority: each told)
}
function outOfStep(m: Match, p: Player, turn: number, h: number, want: number){
  if (p.outOfStep) return;   // (told once)
  p.outOfStep=turn; m.outOfStep++; stats.outOfStep++;
  console.warn(`match ${m.id}: ${p.name} (kingdom ${p.nation}) out of step at turn ${turn}: ${h}, most have ${want}`);
  send(p,{ type:'desync', turn });
}

/* ---------- messages ---------- */
function onMessage(p: Player, raw: string){
  let msg: ToServer; try { msg=JSON.parse(raw); } catch { return; }
  if (!msg || typeof msg!=='object') return;
  switch (msg.type){
    case 'hello':
      if (msg.v!==PROTOCOL){ send(p,{ type:'error', text:'This page is out of date: reload it to play online' }); break; }
      if (typeof msg.sid==='string' && /^[a-z0-9]{16,40}$/.test(msg.sid)) p.sid=msg.sid;
      send(p,{ type:'welcome', v: PROTOCOL, online: online(), playing: playing() });
      if (msg.rejoin && typeof msg.rejoin==='object') rejoin(p,msg.rejoin.token,msg.rejoin.from);
      break;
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
  if (url.pathname==='/health'){ res.writeHead(200,{ 'content-type':'application/json' }); res.end(JSON.stringify({ ok:true, online:online(), matches:matches.size, outOfStep:stats.outOfStep, cut:stats.cut, away:stats.away, back:stats.back })); return; }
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
  const p: Player={ ws, name: '', code: '', style: '', font: '', match: null, nation: 0, sent: 0, acct: null, xpDone: false, sid: '', cid: ++connSeq, outOfStep: 0, token: '', away: 0, awayTimer: null };
  void accountOf(req).then(a => { if (a) p.acct={ id: a.id, level: levelOf(a.xp) }; });
  players.add(p); conns.set(ws,p);   // (welcomed once it says hello, and who it is)
  ws.on('message',data => { const q=conns.get(ws); if (q) onMessage(q,String(data)); });
  ws.on('close',code => { const q=conns.get(ws); if (!q) return; conns.delete(ws); dropped(q,code); });
  ws.on('error',() => {});
});
http.listen(PORT,() => console.log(`ducat server on :${PORT} (Grand Ducat lobbies ${LOBBY_MS/1000} s)`));
warm(DIST).catch(() => {});   // (the site's files read and compressed ahead of the first visitors)
void setupAccounts();
