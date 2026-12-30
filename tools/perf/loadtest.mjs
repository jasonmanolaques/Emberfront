#!/usr/bin/env node
/* ---------- tools/perf/loadtest.mjs: the server under load, on this machine only ----------
   Starts a server of its own (server/server.ts, on a free port of 127.0.0.1, accounts off: no database, no Discord, whatever this shell
   has set) and fills it with players that run no game: each joins a Grand Ducat lobby (30 to a match, the most the game allows), then
   plays its part of the lockstep as a browser does: it reads every turn, sends a fingerprint every HASH_EVERY turns (all alike: no
   desync) and commands at a person's pace (one every --cmd seconds on average, the size of real ones). It never touches another host.

   node tools/perf/loadtest.mjs [--matches 50] [--players 30] [--secs 60] [--cmd 2] [--slow 0] [--stall 15]
     --slow N    N players of each match stop reading their connection for --stall seconds a third of the way through (a phone in a
                 tunnel, a browser tab frozen): the others' turns must come on time all the same, and the server's memory must not run away
     --cut B     the server cuts a connection with more than B bytes of turns unread (its SLOW_BYTES; default a megabyte)
     --drop N    N players of each match (after the slow ones) lose their connection a third of the way through and come back --away
                 seconds later (default 10) with the token their 'start' gave: each must be back with every turn it missed, and no 'leave'
                 for it in the turns
     --grace S   the server waits S seconds for a dropped player (its GRACE_MS; default 90): with --away longer, each is told it can't
                 come back, and the others see his 'leave'
     --liars N   N players of each match (its last N) send a wrong fingerprint once the measuring begins: they, and nobody else, must be
                 told they are out of step (the server judges by the fingerprint most players have)
   Reports the server's CPU (one core = 100%) and memory, each in all and a match; each player's bytes a second each way; the turns'
   spacing as players see it (100 ms is on time); a command's way to the server and back in its turn; desyncs, errors, drops. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WebSocket } = require('ws');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i=argv.indexOf('--'+k); return i>=0 ? Number(argv[i+1]) : d; };
const MATCHES=opt('matches',50), PER=opt('players',30), SECS=opt('secs',60), CMD_S=opt('cmd',2), SLOW=opt('slow',0), STALL=opt('stall',15), LIARS=opt('liars',0), CUT=opt('cut',0), DROP=opt('drop',0), AWAY=opt('away',10), GRACE=opt('grace',0);
const ROOT = join(import.meta.dirname, '..', '..');
const { PROTOCOL, HASH_EVERY, TURN_MS } = await import(join(ROOT, 'src', 'net', 'protocol.ts'));

const freePort = () => new Promise(ok => { const s=createServer().listen(0,'127.0.0.1',() => { const p=s.address().port; s.close(() => ok(p)); }); });
const sleep = ms => new Promise(ok => setTimeout(ok,ms));
const pct = (a, q) => { if (!a.length) return 0; const s=a.slice().sort((x,y) => x-y); return s[Math.min(s.length-1,Math.floor(s.length*q))]; };

/* ---------- the server ---------- */
const port=await freePort();
const env={ ...process.env, PORT:String(port), LOBBY_MS:'600000', ...(CUT ? { SLOW_BYTES:String(CUT) } : {}), ...(GRACE ? { GRACE_MS:String(GRACE*1000) } : {}) };   // (long countdowns: the lobbies start full, when their 30th player joins)
for (const k of ['DATABASE_URL','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','FEEDBACK_WEBHOOK','PUBLIC_URL']) delete env[k];
const srv=spawn(process.execPath,[join(ROOT,'server','server.ts')],{ env, stdio:['ignore','pipe','pipe'] });
let srvLog='';
srv.stdout.on('data',d => { srvLog+=d; }); srv.stderr.on('data',d => { srvLog+=d; });
const stopServer = () => { if (srv.exitCode===null) srv.kill('SIGTERM'); };
process.on('exit',stopServer); process.on('SIGINT',() => { stopServer(); process.exit(130); });
for (let i=0;i<100 && !/ducat server on/.test(srvLog);i++) await sleep(100);
if (!/ducat server on/.test(srvLog)){ console.error('the server did not start:\n'+srvLog); process.exit(1); }
/** The server process's CPU time (ms, user and system) and resident memory (MB), from /proc. */
function usage(){
  const f=readFileSync(`/proc/${srv.pid}/stat`,'utf8').split(') ')[1].split(' '), hz=100;
  const rss=Number(readFileSync(`/proc/${srv.pid}/status`,'utf8').match(/VmRSS:\s+(\d+)/)[1])/1024;
  return { cpu:(Number(f[11])+Number(f[12]))*1000/hz, rss };
}
await sleep(4000);   // (it reads and compresses the site's files as it starts: let that pass)
const idle=usage();

/* ---------- the players ---------- */
class Player {
  constructor(i){ this.i=i; this.m=Math.floor(i/PER); this.slow=i%PER<SLOW; this.drop=!this.slow && i%PER<SLOW+DROP; this.liar=i%PER>=PER-LIARS; this.token=''; this.reAt=0; this.backTurn=0; this.caught=0; this.skips=0; this.leaves=0; this.ws=null; this.lobbies=[]; this.started=false; this.turn=0; this.last=0;
    this.down=0; this.up=0; this.gaps=[]; this.lat=[]; this.sent=new Map(); this.desync=0; this.errors=[]; this.closed=false; this.counting=false; this.turns=0; this.nonce=0; this.timer=null; }
  open(back=false){
    return new Promise((ok,no) => {
      const ws=this.ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);
      ws.on('open',() => { this.send({ type:'hello', v:PROTOCOL, sid:'lt'+String(this.i).padStart(14,'0'), rejoin: back ? { token:this.token, from:this.turn } : undefined }); ok(); });
      ws.on('error',e => { this.errors.push(String(e.message)); no(e); });
      ws.on('close',() => { if (ws===this.ws) this.closed=true; });
      ws.on('message',raw => this.onMessage(raw));
    });
  }
  send(m){ const s=JSON.stringify(m); if (this.counting) this.up+=s.length; if (this.ws?.readyState===WebSocket.OPEN) this.ws.send(s); }
  /** Its connection lost (no goodbye: the server sees it drop), and back AWAY seconds later. */
  lose(){ const ws=this.ws; this.ws=null; ws.terminate(); setTimeout(() => { this.reAt=performance.now(); this.open(true).catch(() => {}); },AWAY*1000); }
  onMessage(raw){
    const now=performance.now(); if (this.counting) this.down+=raw.length;
    const m=JSON.parse(String(raw));
    if (m.type==='lobbies'){ this.lobbies=m.lobbies; return; }
    if (m.type==='error'){ if (this.reAt) this.refused=m.text; else this.errors.push(m.text); return; }
    if (m.type==='start'){ this.started=true; this.me=m.me; this.token=m.token ?? ''; this.command(); return; }
    if (m.type==='rejoined'){ this.backTurn=m.turn; return; }
    if (m.type==='desync'){ this.desync++; return; }
    if (m.type!=='turn') return;
    if (this.counting && this.last){ this.gaps.push(now-this.last); this.turns++; }
    if (this.turn && m.n!==this.turn+1) this.skips++;
    if (this.reAt && !this.caught && this.backTurn && m.n>=this.backTurn) this.caught=now-this.reAt;
    for (const c of m.c) if (c.type==='leave') this.leaves++;
    this.last=now; this.turn=m.n;
    for (const c of m.c) if (c.nation===this.me && c.k!==undefined){ const t=this.sent.get(c.k); if (t!==undefined){ if (this.counting) this.lat.push(now-t); this.sent.delete(c.k); } }
    if (m.n%HASH_EVERY===0) this.send({ type:'hash', turn:m.n, h:m.n*7919+(this.liar && this.counting ? 1 : 0) });   // (everyone's alike, but a liar's)
  }
  /** A command now and then, at any moment as a person gives them (one every CMD_S seconds on average), the size of a real one. */
  command(){
    if (this.closed) return;
    if (this.started){ const k=++this.nonce; this.sent.set(k,performance.now()); this.send({ type:'cmd', c:{ type:'army', id:1000+this.i, to:{ x:(this.i*37)%900, y:(this.i*53)%600 }, how:'move', k } }); }
    this.timer=setTimeout(() => this.command(),-Math.log(1-Math.random())*CMD_S*1000);
  }
}
const N=MATCHES*PER, ps=[];
console.log(`server on 127.0.0.1:${port} (pid ${srv.pid}, ${idle.rss.toFixed(0)} MB) · ${N} players for ${MATCHES} matches of ${PER}`);
for (let i=0;i<N;i+=100){ const batch=[]; for (let j=i;j<Math.min(N,i+100);j++){ const p=new Player(j); ps.push(p); batch.push(p.open()); } await Promise.all(batch); }
await sleep(600);
const t0=performance.now();
for (let g=0;g<MATCHES;g++){   // each match's players into one lobby, the soonest of Grand Ducat's with room
  const group=ps.slice(g*PER,(g+1)*PER), seer=ps.slice(g*PER).find(p => !p.started) ?? group[0];
  let lobby=null;
  for (let k=0;k<50 && !lobby;k++){ lobby=seer.lobbies.find(l => l.mode==='grand' && l.players.length===0); if (!lobby) await sleep(100); }
  if (!lobby){ console.error(`no lobby for match ${g}`); break; }
  for (const p of group) p.send({ type:'join', lobby:lobby.id, name:`p${p.i}`, code:'', style:'' });
  for (let k=0;k<100 && group.some(p => !p.started);k++) await sleep(50);
  if (group.some(p => !p.started)){ console.error(`match ${g} did not start: ${group.filter(p => !p.started).length} waiting; ${group.flatMap(p => p.errors).slice(0,3).join(' | ')}`); break; }
  await sleep(300);   // (the next lobby's list in)
}
const startedN=ps.filter(p => p.started).length;
console.log(`${startedN} players in ${Math.round(startedN/PER)} matches after ${((performance.now()-t0)/1000).toFixed(1)} s`);
await sleep(5000);

/* ---------- measuring ---------- */
const u0=usage(), samples=[], m0=performance.now();
for (const p of ps){ p.counting=true; p.down=p.up=0; }
let lag=[], lt=performance.now();
const lagT=setInterval(() => { const n=performance.now(); lag.push(n-lt-50); lt=n; },50);   // (this process's own lag: a busy tester would make the server look slow)
const stallAt=SECS/3, stalled=[];
for (let s=1;s<=SECS;s++){
  await sleep(1000);
  const u=usage(); samples.push({ s, cpu:u.cpu, rss:u.rss });
  if (SLOW && s===Math.round(stallAt)){ for (const p of ps) if (p.slow && p.started){ p.ws._socket.pause(); stalled.push(p); } console.log(`  ${stalled.length} players stop reading for ${STALL} s`); }
  if (DROP && s===Math.round(stallAt)){ let k=0; for (const p of ps) if (p.drop && p.started){ p.lose(); k++; } console.log(`  ${k} players lose their connection for ${AWAY} s`); }
  if (SLOW && s===Math.round(stallAt+STALL)){ for (const p of stalled) p.ws._socket.resume(); console.log('  ...and read again'); }
  if (s%10===0){ const prev=samples[samples.length-11] ?? { cpu:u0.cpu, s:0 }; console.log(`  ${s} s · server CPU ${((u.cpu-prev.cpu)/((s-prev.s)*10)).toFixed(0)}% · ${u.rss.toFixed(0)} MB`); }
}
clearInterval(lagT);
const secs=(performance.now()-m0)/1000, u1=usage();
for (const p of ps) p.counting=false;

/* ---------- the report ---------- */
const live=ps.filter(p => p.started && !p.slow && !p.drop), slow=ps.filter(p => p.started && p.slow), drops=ps.filter(p => p.started && p.drop);
const gaps=live.flatMap(p => p.gaps), lat=live.flatMap(p => p.lat);
const cpu=(u1.cpu-u0.cpu)/(secs*10), rssPeak=Math.max(...samples.map(x => x.rss)), matches=Math.round(startedN/PER);
const turnsDue=secs*1000/TURN_MS, turnRate=live.reduce((s,p) => s+p.turns,0)/Math.max(1,live.length)/turnsDue*100;
const f=(v,d=1) => v.toFixed(d);
console.log(`\nload test · ${matches} matches of ${PER} players · ${f(secs,0)} s measured · a command every ${CMD_S} s a player${SLOW ? ` · ${SLOW} slow a match (${STALL} s)` : ''}`);
console.log(`server: CPU ${f(cpu)}% of a core (${f(cpu/Math.max(1,matches),2)}% a match) · memory ${f(u1.rss,0)} MB, peak ${f(rssPeak,0)} (idle ${f(idle.rss,0)}: ${f((rssPeak-idle.rss)/Math.max(1,matches),2)} MB a match)`);
console.log(`a player: ${f(live.reduce((s,p) => s+p.down,0)/live.length/secs/1024,2)} KB/s down, ${f(live.reduce((s,p) => s+p.up,0)/live.length/secs/1024,3)} KB/s up`);
console.log(`turns: ${f(turnRate)}% of those due arrived · spacing p50 ${f(pct(gaps,0.5))} p99 ${f(pct(gaps,0.99))} max ${f(pct(gaps,1))} ms (on time: ${TURN_MS})`);
console.log(`a command to its turn: p50 ${f(pct(lat,0.5))} p99 ${f(pct(lat,0.99))} max ${f(pct(lat,1))} ms (${lat.length} commands; the wait for the next turn is up to ${TURN_MS} ms)`);
if (SLOW){
  const sg=slow.flatMap(p => p.gaps);
  const behindBy=slow.map(p => (live.find(q => q.m===p.m)?.turn ?? p.turn)-p.turn);
  console.log(`slow players: ${slow.length} · after the stall, turns behind the others of their match: at most ${Math.max(...behindBy)} · their longest gap ${f(pct(sg,1),0)} ms · closed ${slow.filter(p => p.closed).length}`);
}
if (DROP){
  const back=drops.filter(p => p.caught>0), worst=Math.max(0,...back.map(p => p.caught));
  console.log(`dropped players: ${drops.length} · back in the match with every turn up to the present: ${back.length} · back to caught up: p50 ${f(pct(back.map(p => p.caught),0.5),0)} max ${f(worst,0)} ms · turns skipped ${drops.reduce((s,p) => s+p.skips,0)} · 'leave' seen by the others ${live.reduce((s,p) => s+p.leaves,0)/Math.max(1,live.length)} each · refused ${drops.filter(p => p.refused).length}${drops.find(p => p.refused) ? ` ('${drops.find(p => p.refused).refused}')` : ''}`);
}
const health=await fetch(`http://127.0.0.1:${port}/health`).then(r => r.json()).catch(() => ({}));
if (LIARS){ const liars=ps.filter(p => p.started && p.liar), told=liars.filter(p => p.desync>0).length, wrong=ps.filter(p => p.started && !p.liar && p.desync>0).length;
  console.log(`liars: ${liars.length}, told they are out of step ${told} (once each: ${liars.every(p => p.desync<=1)}) · honest players told so: ${wrong}`); }
console.log(`the server counts: out of step ${health.outOfStep ?? '?'}, cut off for not reading ${health.cut ?? '?'}, connections dropped in a match ${health.away ?? '?'}, back ${health.back ?? '?'}`);
console.log(`desyncs ${ps.reduce((s,p) => s+p.desync,0)} · errors ${ps.reduce((s,p) => s+p.errors.length,0)} · dropped ${ps.filter(p => p.closed).length} · this tester's own lag p99 ${f(pct(lag,0.99))} ms`);
for (const p of ps){ clearTimeout(p.timer); p.closed=true; p.ws?.terminate(); }
stopServer();
await sleep(200);
process.exit(0);
