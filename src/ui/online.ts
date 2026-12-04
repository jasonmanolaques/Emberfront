/* ---------- playing online (since v116) ----------
   The title screen's online panel and this browser's link to the server (server/server.ts, src/net/protocol.ts). The panel shows the public
   lobby counting down (or the private lobby you are in) with who is in it; Play online joins the public lobby, Private lobby opens one with
   a code to give friends, Join takes a code. When the match begins the server says who you are; from then on the game moves only as the
   server's turns arrive (main.ts plays them: playTurns), your orders go to the server (sim.ts commandSink) and come back in a turn, the same
   for every player. Leaving a match is for good: the page goes back to the title. */
import { $ } from './dom';
import { toast } from './hud';
import { client } from '../client';
import { W } from '../sim/state';
import { commandSink } from '../sim/sim';
import { advance, stateHash } from '../sim/match';
import { PROTOCOL, HASH_EVERY, CODE_LEN, type ToClient, type ToServer, type LobbyInfo } from '../net/protocol';
import { startOnline, finishPick, step as afterStep } from '../game';
import { countryByCode } from '../core/countries';
import { flagCSS } from '../render/flags';

interface Turn { n: number; c: unknown[] }
export const net = {
  ws: null as WebSocket | null,
  up: false,             // connected
  everUp: false,         // connected at least once (a page with no server behind it never is: the panel says so and stops trying)
  lobby: null as LobbyInfo | null,
  inLobby: false,        // we are in the lobby shown
  online: 0, playing: 0,
  turns: [] as Turn[],   // turns come in, waiting to be played
  ticksPerTurn: 2,
  played: 0,             // the last turn played
  desync: false,
  prints: new Map<number, number>(),   // the fingerprints sent, by turn (the last few: for tests and for a desync's report)
  retry: 0,
};
const NAME_KEY='emberfront.name', FLASH_KEY='emberfront.flash';
const send = (m: ToServer) => { if (net.ws && net.ws.readyState===WebSocket.OPEN) net.ws.send(JSON.stringify(m)); };

/** Where the server is: ?server=host:port, else the build's VITE_SERVER, else the page's own host (the server serves the site too). */
function serverUrl(): string | null {
  const q=new URLSearchParams(location.search).get('server') ?? (import.meta.env.VITE_SERVER as string | undefined);
  if (q) return /^wss?:\/\//.test(q) ? q : `${location.protocol==='https:' ? 'wss' : 'ws'}://${q}/ws`;
  if (location.protocol!=='http:' && location.protocol!=='https:') return null;   // (a page opened from a file: no server)
  if (/(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(location.hostname)) return null;   // (the preview page on claude.ai: no server behind it)
  return `${location.protocol==='https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

function connect(){
  const url=serverUrl(); if (!url){ panel(); return; }
  let ws: WebSocket; try { ws=new WebSocket(url); } catch { panel(); return; }
  net.ws=ws;
  ws.onopen=() => { net.up=true; net.everUp=true; net.retry=0; send({ type:'hello', v:PROTOCOL }); panel(); };
  ws.onmessage=e => { let m: ToClient; try { m=JSON.parse(String(e.data)); } catch { return; } onMessage(m); };
  ws.onclose=() => {
    const wasPlaying=client.online;
    net.ws=null; net.up=false; net.lobby=null; net.inLobby=false;
    if (wasPlaying) leftMatch('The connection to the server was lost: you have left the match');
    net.retry++; panel();
    if (net.everUp || net.retry<3) setTimeout(connect,Math.min(30000,2000*2**net.retry));   // (the title keeps trying, more slowly each time)
  };
}

function onMessage(m: ToClient){
  if (m.type==='welcome' || m.type==='lobby'){ net.online=m.online; net.playing=m.playing; }
  if (m.type==='lobby'){ net.lobby=m.lobby; net.inLobby=m.you; panel(); }
  else if (m.type==='error') toast(m.text);
  else if (m.type==='start'){
    net.turns=[]; net.played=0; net.desync=false; net.ticksPerTurn=m.ticksPerTurn; net.inLobby=false; net.lobby=null;
    commandSink.send=c => send({ type:'cmd', c });
    startOnline(m.seed,m.map,m.me,m.humans,m.nicks,m.rivals);
  }
  else if (m.type==='turn') net.turns.push({ n:m.n, c:m.c });
  else if (m.type==='desync'){ net.desync=true; toast('This match went out of step between players: what you see may differ from what they see'); }
}

/** Plays the turns that have come in (main.ts, every frame): all of them, or as many as fit in `budget` ms when far behind (a tab left in
    the background catches up at speed). Returns how many were played. */
export function playTurns(budget: number): number {
  if (!client.online) return 0;
  const t0=performance.now(); let k=0;
  while (net.turns.length && (k===0 || performance.now()-t0<budget)){
    const turn=net.turns.shift()!;
    W.commands.push(...(turn.c as never[]));
    for (let i=0;i<net.ticksPerTurn;i++){
      if (client.state==='pick'){ if (advance()) finishPick(); }
      else afterStep();
    }
    net.played=turn.n; k++;
    if (turn.n%HASH_EVERY===0){ const h=stateHash(); send({ type:'hash', turn:turn.n, h }); net.prints.set(turn.n,h); if (net.prints.size>20) net.prints.delete(net.prints.keys().next().value!); }
  }
  return k;
}
/** How many turns wait to be played (the HUD shows it when the browser falls behind). */
export const behind = () => net.turns.length;

/** Out of the match (the connection closed, or the player chose to leave): back to the title. There is no coming back to it. */
export function leftMatch(why?: string){
  if (!client.online) return;
  client.online=false; commandSink.send=null; net.turns=[];
  try { if (why) sessionStorage.setItem(FLASH_KEY,why); } catch { /* no storage */ }
  location.reload();   // (the simplest clean slate: the page as it was at the start; the reason is shown once it has loaded)
}
/** The player leaves the match he is in, for good. */
export function quitMatch(){ if (net.ws){ net.ws.onclose=null; net.ws.close(1000,'left'); } leftMatch('You left the match'); }

/* ---------- the panel ---------- */
const nameOf = () => (($('olName') as HTMLInputElement).value.trim().slice(0,16) || 'Player');
function panel(){
  const box=$('online'); if (!box) return;
  const url=serverUrl();
  box.hidden=!url;
  if (!url) return;
  const L=net.lobby, inIt=net.inLobby;
  const none=!net.everUp && net.retry>=3;   // (no server here: this page is only for playing alone)
  $('olStatus').textContent = none ? 'Not available on this page' : !net.up ? 'Connecting to the server…' : `${net.online} online · ${net.playing} playing`;
  $('olDot').classList.toggle('on',net.up);
  const list=$('olPlayers');
  if (L){
    const when = L.kind==='public' ? `starts in ${Math.ceil(L.left/1000)} s` : `private · code ${L.id}`;
    $('olLobby').textContent=`Europe · ${when} · ${L.players.length}/${L.max} player${L.players.length===1 ? '' : 's'}`;
    const html=L.players.map(p => { const k=countryByCode.get(p.code); return `<li>${k ? `<i class="flag" style="${flagCSS(k.code)}"></i>` : '<i class="flag none"></i>'}<span>${esc(p.name)}</span></li>`; }).join('');
    if (list.dataset.h!==html){ list.dataset.h=html; list.innerHTML=html; }
  } else { $('olLobby').textContent = net.up ? 'Waiting for the next lobby…' : ''; list.innerHTML=''; list.dataset.h=''; }
  list.hidden=!L || !L.players.length;
  const pub=$('olJoin') as HTMLButtonElement;
  pub.disabled=!net.up; pub.textContent = inIt ? 'Leave lobby' : 'Play online';
  ($('olCreate') as HTMLButtonElement).disabled=!net.up || inIt;
  ($('olJoinCode') as HTMLButtonElement).disabled=!net.up || inIt;
  ($('olCode') as HTMLInputElement).disabled=!net.up || inIt;
  $('olStart').hidden=!(inIt && L?.kind==='private' && L.host);
  $('olHint').textContent = inIt ? (L?.kind==='public' ? 'You are in: the match begins when the countdown ends, the bots filling the empty places.' : L?.host ? 'Give your friends the code, then start.' : 'Waiting for the host to start.') : 'Your country is the one chosen above (none: one at random).';
}
const esc = (s: string) => s.replace(/[&<>"]/g,c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]!));

export function setupOnline(){
  const name=$('olName') as HTMLInputElement;
  try { name.value=localStorage.getItem(NAME_KEY) ?? ''; } catch { /* no storage */ }
  name.addEventListener('change',() => { try { localStorage.setItem(NAME_KEY,name.value.trim()); } catch { /* no storage */ } });
  $('olJoin').onclick=() => { if (net.inLobby) send({ type:'leave' }); else send({ type:'join', lobby:'public', name:nameOf(), code:client.me }); };
  $('olCreate').onclick=() => send({ type:'create', name:nameOf(), code:client.me });
  const code=$('olCode') as HTMLInputElement;
  const joinCode=() => { const c=code.value.trim().toUpperCase(); if (c.length!==CODE_LEN){ toast(`A code has ${CODE_LEN} letters`); return; } send({ type:'join', lobby:c, name:nameOf(), code:client.me }); };
  $('olJoinCode').onclick=joinCode;
  code.addEventListener('keydown',e => { if (e.key==='Enter') joinCode(); });
  $('olStart').onclick=() => send({ type:'start' });
  window.addEventListener('beforeunload',e => { if (client.online){ e.preventDefault(); } });
  try { const f=sessionStorage.getItem(FLASH_KEY); if (f){ sessionStorage.removeItem(FLASH_KEY); setTimeout(() => toast(f),300); } } catch { /* no storage */ }
  panel(); connect();
  setInterval(() => { if (client.state==='intro') panel(); },500);
}
