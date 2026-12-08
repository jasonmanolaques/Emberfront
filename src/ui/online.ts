/* ---------- playing online (since v116) ----------
   The title screen's online part and this browser's link to the server (server/server.ts, src/net/protocol.ts): the next match counting
   down, with who joined it; a click on its card joins it. When the match begins the server says who you are; from then on the game moves only as the
   server's turns arrive (main.ts plays them: playTurns), your orders go to the server (sim.ts commandSink) and come back in a turn, the same
   for every player. Leaving a match is for good: the page goes back to the title. */
import { $ } from './dom';
import { toast } from './hud';
import { client } from '../client';
import { W } from '../sim/state';
import { commandSink } from '../sim/sim';
import { advance, stateHash } from '../sim/match';
import { PROTOCOL, HASH_EVERY, FANTASY_FLAGS, FANTASY_STYLES, type ToClient, type ToServer, type LobbyInfo } from '../net/protocol';
import { startOnline, finishPick, step as afterStep } from '../game';
import { countryByCode } from '../core/countries';
import { flagCSS } from '../render/flags';
import { openFlags, chooseFlag, shutNations } from './nations';
import { shutUnits } from './units';
import { setupStyles, styleSlot, setStyle, shutStyles } from './styles';
import { setupFonts, setFont, shutFonts } from './fonts';
import { setupAccount, settingsChanged, gainedXp, shutAccount } from './account';
import { PLAYER } from '../core/constants';
import { modeOn, MODES } from './menu';

interface Turn { n: number; c: unknown[] }
export const net = {
  ws: null as WebSocket | null,
  up: false,             // connected
  everUp: false,         // connected at least once (a page with no server behind it never is: the panel says so and stops trying)
  lobby: null as LobbyInfo | null,
  inLobby: false,        // we joined the next match
  online: 0, playing: 0,
  turns: [] as Turn[],   // turns come in, waiting to be played
  ticksPerTurn: 2,
  played: 0,             // the last turn played
  desync: false,
  prints: new Map<number, number>(),   // the fingerprints sent, by turn (the last few: for tests and for a desync's report)
  retry: 0,
  resultSent: false,     // this match's result went to the server (once a match: protocol 'result')
};
const NAME_KEY='emberfront.name', FLAG_KEY='emberfront.flag', FLASH_KEY='emberfront.flash', SID_KEY='emberfront.sid';
/** This browser's own id, kept for good and shared by all its tabs: the server counts a person once however many tabs he has open, and
    lets him into one match at a time (since v157). */
function browserId(){
  try {
    let s=localStorage.getItem(SID_KEY);
    if (!s || !/^[a-z0-9]{16,40}$/.test(s)){ const b=new Uint8Array(12); crypto.getRandomValues(b); s=[...b].map(x => x.toString(36).padStart(2,'0')).join('').slice(0,24); localStorage.setItem(SID_KEY,s); }
    return s;
  } catch { return undefined; }   // (no storage: the tab counts alone)
}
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
  ws.onopen=() => { net.up=true; net.everUp=true; net.retry=0; send({ type:'hello', v:PROTOCOL, sid:browserId() }); panel(); };
  ws.onmessage=e => { let m: ToClient; try { m=JSON.parse(String(e.data)); } catch { return; } onMessage(m); };
  ws.onclose=() => {
    const wasPlaying=client.online;
    net.ws=null; net.up=false; net.lobby=null; net.inLobby=false;
    if (wasPlaying) leftMatch('Connection lost');
    net.retry++; panel();
    if (net.everUp || net.retry<3) setTimeout(connect,Math.min(30000,2000*2**net.retry));   // (the title keeps trying, more slowly each time)
  };
}

/** A match begins: every window opened from the title goes at once (the flags, the styles, the unit browser, the account menu,
    feedback), choosing nothing and showing the title nowhere again; a field being typed in lets go of the keyboard. */
function closeTitleWindows(){
  shutNations(); shutStyles(); shutFonts(); shutUnits(); shutAccount();
  const a=document.activeElement; if (a instanceof HTMLElement && a!==document.body) a.blur();
}

function onMessage(m: ToClient){
  if (m.type==='welcome' || m.type==='lobby'){ net.online=m.online; net.playing=m.playing; }
  if (m.type==='lobby'){ net.lobby=m.lobby; net.inLobby=m.you; panel(); }
  else if (m.type==='error') toast(m.text);
  else if (m.type==='start' && !client.tutorial){   // (not under the tutorial: it left the lobby when it began)
    net.turns=[]; net.played=0; net.desync=false; net.ticksPerTurn=m.ticksPerTurn; net.inLobby=false; net.lobby=null; net.resultSent=false;
    commandSink.send=c => send({ type:'cmd', c });
    closeTitleWindows();
    startOnline(m.seed,m.map,m.me,m.humans,m.nicks,m.styles ?? [],m.rivals,m.fonts ?? []);
  }
  else if (m.type==='turn'){ net.turns.push({ n:m.n, c:m.c }); if (document.hidden) keepUp(); }   // (a tab in the background plays each turn as it comes: since v157)
  else if (m.type==='desync'){ net.desync=true; toast('Out of sync with other players'); }
  else if (m.type==='xp'){
    gainedXp(m);
    const x=$('overXp'); x.textContent=`+${m.gained} XP · Level ${m.level}`; x.hidden=false;
  }
}

/** A tab in the background (or just brought back): every turn that came in is played at once, nothing drawn, so the game there is always at the
    moment the other players see (since v157: before, a hidden tab stopped, and on coming back fast-forwarded through all it had missed). */
function keepUp(){ try { playTurns(1e9); } catch (e){ console.error(e); } }
/** Plays the turns that have come in (main.ts, every frame): all of them, or as many as fit in `budget` ms when far behind. Returns how many
    were played. */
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
/** His match is decided for him (the end card: hud.ts), or he leaves it: the server gives his XP for it (logged in), once. */
function sendResult(won: boolean, peak: number){ if (!client.online || net.resultSent) return; net.resultSent=true; send({ type:'result', won, peak }); }
window.addEventListener('ducat:result',e => { const d=(e as CustomEvent<{ won: boolean; peak: number }>).detail; sendResult(d.won,d.peak); });
/** The player leaves the match he is in, for good. */
export function quitMatch(){ sendResult(false,W.nations[PLAYER]?.peak ?? 0); if (net.ws){ net.ws.onclose=null; net.ws.close(1000,'left'); } leftMatch('You left the match'); }

/* ---------- the title screen (since v117, after OpenFront's) ----------
   The player's name (his kingdom's) and flag on top, the next match below as a big card with its map, the countdown and how many people
   joined it: a click joins it (or leaves it). Who joined is listed under it, with their flags. Every player plays online, in the next match
   (since v121 there is no Solo button); only without a server (a page opened from a file, the preview on claude.ai) is the game alone
   offered, as the one way to play there. Since v167 it is the Multiplayer page of the title's top bar (ui/menu.ts): the queue shows the
   matches of the game modes the player turned on; only Grand Ducat (this map, every player online) has matches yet. Solo has a page of
   its own. */
/** No server behind this page (a page opened from a file, the preview on claude.ai, or none answering): online play is not to be had. */
export const serverless = () => !serverUrl() || (!net.everUp && net.retry>=3);
function panel(){
  const none=serverless(), grand=modeOn('grand'), any=MODES.some(modeOn);
  const card=$('olCard') as HTMLButtonElement, L=net.lobby, inIt=net.inLobby;
  card.hidden=none || !grand; $('olLine').hidden=none;
  $('mpOffline').hidden=!none;
  const empty=$('mpEmpty'); empty.hidden=none || grand; empty.textContent=any ? 'No matches in the queue for these modes yet' : 'Turn on a game mode to see its matches';
  if (none || !grand){ $('olPlayers').hidden=true; if (none) return; }
  const img=$('olMap') as HTMLImageElement; if (!img.getAttribute('src')) img.src='maps/europe.webp';
  card.disabled=!net.up || !L;
  card.classList.toggle('in',inIt);
  $('olTimer').textContent = L ? `${Math.ceil(L.left/1000)}s` : '–';
  $('olCount').textContent = L ? `${L.players.length}/${L.max}` : `0/30`;
  $('olJoined').textContent = inIt ? "✓ You're in" : 'Join';
  card.setAttribute('aria-label', inIt ? 'Leave the next match' : 'Join the next match');
  $('olStatus').textContent = !net.up ? 'Connecting to the server…' : `${net.online} online · ${net.playing} playing`;
  $('olDot').classList.toggle('on',net.up);
  if (!grand) return;
  const list=$('olPlayers');
  const html=(L?.players ?? []).map(p => { const k=countryByCode.get(p.code); return `<li>${k ? `<i class="flag" style="${flagCSS(k.code)}"></i>` : '<i class="flag none" title="A flag at random"></i>'}<span>${esc(p.name || k?.name || 'Player')}</span>${p.lv ? `<b class="lv" title="Level ${p.lv}">${p.lv}</b>` : ''}</li>`; }).join('');
  if (list.dataset.h!==html){ list.dataset.h=html; list.innerHTML=html; }
  list.hidden=!html;
}
/** The queue drawn again at once (a game mode turned on or off). */
export const refreshQueue = () => panel();
const esc = (s: string) => s.replace(/[&<>"]/g,c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]!));
/** The flag slot beside the name: the chosen country's flag, or none (one at random). */
function flagSlot(){
  const k=countryByCode.get(client.me);
  $('olFlagImg').style.cssText=k ? flagCSS(k.code) : '';
  $('olFlagImg').classList.toggle('none',!k);
  $('olFlagName').textContent=k?.name ?? 'Choose a flag';
}
const me = () => ({ name: client.name, code: client.me, style: client.style, font: client.font });
/** Joined, a new name or flag is sent at once (the list shows it). */
/** Out of the next match's lobby, if this browser joined it (the tutorial begins). */
export function leaveLobby(){ if (net.inLobby){ send({ type:'leave' }); net.inLobby=false; panel(); } }
const resend = () => { if (net.inLobby) send({ type:'join', ...me() }); };

export function setupOnline(){
  document.addEventListener('visibilitychange',() => { if (client.online) keepUp(); });
  const name=$('olName') as HTMLInputElement;
  try { name.value=localStorage.getItem(NAME_KEY) ?? ''; const f=localStorage.getItem(FLAG_KEY); if (f) chooseFlag(f); } catch { /* no storage */ }
  const typed=() => { client.name=name.value.replace(/[^\p{L}\p{N} _.'-]/gu,'').trim().slice(0,16); };
  typed();
  name.addEventListener('input',typed);
  name.addEventListener('change',() => { typed(); try { localStorage.setItem(NAME_KEY,client.name); } catch { /* no storage */ } resend(); settingsChanged(); });
  name.addEventListener('keydown',e => { if (e.key==='Enter') name.blur(); });
  $('olFlag').onclick=() => openFlags(code => { try { localStorage.setItem(FLAG_KEY,code); } catch { /* no storage */ } flagSlot(); resend(); settingsChanged(); });
  $('olCard').onclick=() => { typed(); if (net.inLobby) send({ type:'leave' }); else send({ type:'join', ...me() }); };
  window.addEventListener('beforeunload',e => { if (client.online){ e.preventDefault(); } });
  try { const f=sessionStorage.getItem(FLASH_KEY); if (f){ sessionStorage.removeItem(FLASH_KEY); setTimeout(() => toast(f),300); } } catch { /* no storage */ }
  setupStyles(() => { resend(); settingsChanged(); });
  setupFonts(() => { resend(); settingsChanged(); });
  flagSlot(); panel(); connect();
  void setupAccount(() => ({ name: client.name, flag: client.me, style: client.style, font: client.font }), s => {   // (logged in: the account's settings)
    name.value=s.name; typed(); try { localStorage.setItem(NAME_KEY,client.name); } catch { /* no storage */ }
    if (s.flag){ chooseFlag(s.flag); try { localStorage.setItem(FLAG_KEY,s.flag); } catch { /* no storage */ } }
    setStyle(s.style); setFont(s.font ?? ''); flagSlot(); resend();
  }, () => {   // (a guest where accounts are on: the fantasy flags and styles are for accounts)
    if (FANTASY_FLAGS.includes(client.me)) client.me='';
    if (FANTASY_STYLES.includes(client.style)) client.style='';
    setFont('');   // (and a lettering of one's own)
    flagSlot(); styleSlot(); resend();
  });
  setInterval(() => { if (client.state==='intro'){ panel(); flagSlot(); styleSlot(); } },250);
}
