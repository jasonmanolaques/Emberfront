/* ---------- playing online (since v116) ----------
   The title screen's online part and this browser's link to the server (server/server.ts, src/net/protocol.ts): the next match counting
   down, with who joined it; a click on its card joins it. When the match begins the server says who you are; from then on the game moves only as the
   server's turns arrive (main.ts plays them: playTurns), your orders go to the server (sim.ts commandSink) and come back in a turn, the same
   for every player. Leaving a match is for good: the page goes back to the title. A connection that drops is tried again for REJOIN_MS,
   and the game goes on from where it was (since v205). */
import { $ } from './dom';
import { toast } from './hud';
import { client } from '../client';
import { W } from '../sim/state';
import { commandSink } from '../sim/sim';
import { advance, stateHash } from '../sim/match';
import { PROTOCOL, HASH_EVERY, FANTASY_FLAGS, FANTASY_STYLES, QUEUE, QUEUE_MODES, type ToClient, type ToServer, type LobbyInfo, type QueueMode } from '../net/protocol';
import { startOnline, finishPick, stepSlices, tickUnderWay, MAPS } from '../game';
import { countryByCode } from '../core/countries';
import { flagCSS } from '../render/flags';
import { openFlags, chooseFlag, shutNations } from './nations';
import { shutUnits } from './units';
import { setupStyles, styleSlot, setStyle, shutStyles } from './styles';
import { setupFonts, setFont, shutFonts } from './fonts';
import { setupAccount, settingsChanged, gainedXp, shutAccount } from './account';
import { PLAYER } from '../core/constants';
import { modeOn, MODES } from './menu';
import { TEAM_COLORS } from '../sim/modes';
import { tr } from '../core/i18n';

interface Turn { n: number; c: unknown[] }
export const net = {
  ws: null as WebSocket | null,
  up: false,             // connected
  everUp: false,         // connected at least once (a page with no server behind it never is: the panel says so and stops trying)
  lobbies: [] as LobbyInfo[],   // the queue: every lobby coming up, soonest first (since v170)
  joined: null as string | null,   // the lobby we joined
  team: 0,               // our team in a 2v2 lobby (1..10), as the server has it (since v172)
  at: 0,                 // when the queue last came (its times count down from then)
  online: 0, playing: 0,
  turns: [] as Turn[],   // turns come in, waiting to be played
  ticksPerTurn: 2,
  played: 0,             // the last turn played
  desync: false,
  prints: new Map<number, number>(),   // the fingerprints sent, by turn (the last few: for tests and for a desync's report)
  retry: 0,
  resultSent: false,     // this match's result went to the server (once a match: protocol 'result')
  token: '',             // in a match: what the server knows this browser by, to come back after a dropped connection (since v205)
  got: 0,                // the last turn that came
  lost: 0,               // when the connection to the match dropped (performance.now(); 0: connected)
  heard: 0,              // when the server last said anything (performance.now())
};
/** How long a browser whose connection dropped in a match keeps trying to come back (the server waits 90 s: server.ts GRACE_MS). */
const REJOIN_MS = 80_000;
/** In a match the turns come ten a second: a connection silent this long is taken for dead (a network gone without a word, which can
    leave a socket open for minutes), and made again. */
const SILENT_MS = 4000;
setInterval(() => {
  const ws=net.ws;
  if (!ws || !client.online || !net.up || performance.now()-net.heard<SILENT_MS) return;
  ws.onclose=null; ws.onmessage=null; try { ws.close(4001,'silent'); } catch { /* gone already */ }
  closed(ws);
},1000);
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
/* What this browser asked for (a lobby joined, or none: left) and the server has not yet confirmed (since v192): shown at once, so a click
   answers without waiting for the server, and a queue that came before the server heard of it doesn't flip the cards back and forth. */
let want: { id: string | null; at: number } | null=null;
const WANT_MS=2500;
/** The lobby we are in, as the cards show it: the one asked for while the server has not answered, else the server's. */
const joinedNow = () => want && performance.now()-want.at<WANT_MS ? want.id : net.joined;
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
  ws.onopen=() => {
    net.up=true; net.everUp=true; net.retry=0; net.heard=performance.now();
    const back=client.online && net.lost && net.token ? { token:net.token, from:net.got } : undefined;   // (back into the match, since v205)
    send({ type:'hello', v:PROTOCOL, sid:browserId(), rejoin:back }); panel();
  };
  ws.onmessage=e => { net.heard=performance.now(); let m: ToClient; try { m=JSON.parse(String(e.data)); } catch { return; } onMessage(m); };
  ws.onclose=() => closed(ws);
  if (client.online) setTimeout(() => { if (net.ws===ws && !net.up){ ws.onclose=null; try { ws.close(); } catch { /* never open */ } closed(ws); } },5000);   // (coming back: no answer in 5 s, try again)
}
/** Connection ws is gone. */
function closed(ws: WebSocket){
  if (net.ws!==ws) return;
  const wasPlaying=client.online;
  net.ws=null; net.up=false; net.lobbies=[]; net.joined=null; want=null;
  if (wasPlaying){
    // the match goes on without us for now (since v205): its game waits here for the turns, and we try again every second for
    // REJOIN_MS; once back, the turns missed come and are played through (main.ts plays a backlog fast)
    const now=performance.now(); if (!net.lost) net.lost=now;
    if (!net.token || now-net.lost>REJOIN_MS){ leftMatch('Connection lost'); return; }
    toast('Connection lost: reconnecting…'); setTimeout(connect,1000); return;
  }
  net.retry++; panel();
  if (net.everUp || net.retry<3) setTimeout(connect,Math.min(30000,2000*2**net.retry));   // (the title keeps trying, more slowly each time)
}

/** A match begins: every window opened from the title goes at once (the flags, the styles, the unit browser, the account menu,
    feedback), choosing nothing and showing the title nowhere again; a field being typed in lets go of the keyboard. */
function closeTitleWindows(){
  shutNations(); shutStyles(); shutFonts(); shutUnits(); shutAccount();
  const a=document.activeElement; if (a instanceof HTMLElement && a!==document.body) a.blur();
}

/** A page left open across an update (since v177): the server says it is out of date. On the title, with no match, solo game or
    tutorial under way, it loads the new one at once (at most once in ten minutes, should the new page somehow not have come yet). */
function staleReload(text: string){
  if (!/out of date/.test(text) || client.state!=='intro' || client.tutorial) return false;
  const KEY='emberfront.staleReload', now=Date.now();
  try { const last=Number(sessionStorage.getItem(KEY) || 0); if (now-last<600000) return false; sessionStorage.setItem(KEY,String(now)); } catch { return false; }
  location.reload(); return true;
}

function onMessage(m: ToClient){
  if (m.type==='welcome' || m.type==='lobbies'){ net.online=m.online; net.playing=m.playing; }
  if (m.type==='lobbies'){
    const was=net.joined;
    net.lobbies=m.lobbies; net.joined=m.joined; net.team=m.team ?? 0; net.at=performance.now();
    if (want && (m.joined===want.id || performance.now()-want.at>=WANT_MS)) want=null;
    else if (!want && was && m.joined && m.joined!==was) toast('Not enough players: you are in the next match');   // (the server passed us on: server/queue.ts)
    autoTeam(); panel();
  }
  else if (m.type==='error'){ if (client.online && net.lost){ leftMatch(m.text); return; } want=null; if (!staleReload(m.text)) toast(m.text); panel(); }   // (a match that couldn't be rejoined: gone)
  else if (m.type==='start' && !client.tutorial){   // (not under the tutorial: it left the lobby when it began)
    net.turns=[]; turn=null; turnLeft=0; net.played=0; net.desync=false; net.ticksPerTurn=m.ticksPerTurn; net.joined=null; net.lobbies=[]; net.resultSent=false;
    net.token=m.token ?? ''; net.got=0; net.lost=0;
    commandSink.send=c => send({ type:'cmd', c });
    closeTitleWindows();
    startOnline(m.seed,m.map,m.me,m.humans,m.nicks,m.styles ?? [],m.rivals,m.fonts ?? [],{ mode:m.mode ?? 'grand', teams:m.teams });
  }
  else if (m.type==='turn'){ if (m.n<=net.got) return; net.got=m.n; net.turns.push({ n:m.n, c:m.c }); if (document.hidden) keepUp(); }
  else if (m.type==='rejoined'){ net.lost=0; toast('Back in the match'); }   // (a tab in the background plays each turn as it comes: since v157)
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
  const until=performance.now()+budget; let k=0;
  // a turn's ticks are worked through in slices (game.ts stepSlices, since v184), as many in a frame as the budget allows: a turn can be left
  // half played till the next frame; its commands go in before its first tick, the fingerprint is taken once its last tick is done
  for (;;){
    if (!turn){
      if (!net.turns.length) break;
      turn=net.turns.shift()!; turnLeft=net.ticksPerTurn;
      W.commands.push(...(turn.c as never[]));
    }
    while (turnLeft>0 && client.state==='pick'){ turnLeft--; if (advance()) finishPick(); }   // (the choosing: as it was)
    if (client.state!=='pick') stepSlices(until,() => { if (turnLeft>0){ turnLeft--; return true; } return false; });
    if (turnLeft>0 || tickUnderWay()) break;   // (out of time: the rest of the turn next frame)
    net.played=turn.n; k++;
    if (turn.n%HASH_EVERY===0){ const h=stateHash(); send({ type:'hash', turn:turn.n, h }); net.prints.set(turn.n,h); if (net.prints.size>20) net.prints.delete(net.prints.keys().next().value!); }
    turn=null;
    if (performance.now()>=until) break;
  }
  return k;
}
/** The turn being played (its ticks spread over frames), and how many of its ticks are still to begin. */
let turn: Turn | null=null, turnLeft=0;
/** How many turns wait to be played (the HUD shows it when the browser falls behind). */
export const behind = () => net.turns.length;

/** Out of the match (the player chose to leave, or the connection could not be had again): back to the title. There is no coming back to it. */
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
   matches of the game modes the player turned on (since v170 each mode has its own lobbies and clock: the queue below). Solo has a page
   of its own. */
/** No server behind this page (a page opened from a file, the preview on claude.ai, or none answering): online play is not to be had. */
export const serverless = () => !serverUrl() || (!net.everUp && net.retry>=3);
/** How each queue mode is shown: its badge, and the line under the map's name. */
const MODE_TAG: Record<QueueMode, string> = { grand: 'Grand Ducat', skirmish: '2v2', duel: '1v1' };
const MODE_SUB: Record<QueueMode, string> = { grand: '64 kingdoms · bots fill the empty places', skirmish: '4 players · bots fill the empty places', duel: '2 players · a bot if no one joins' };
const mapOf = (id: string) => MAPS.find(m => m.map===id);
/** A lobby's time left now (the server's figure, counted down since it came). */
const leftOf = (l: LobbyInfo) => Math.max(0,l.left-(performance.now()-net.at));
const secs = (l: LobbyInfo) => leftOf(l)<=0 ? tr('Starting…') : `${Math.ceil(leftOf(l)/1000)}s`;
/** The queue the player sees: the lobbies of the modes the player turned on, soonest first. One whose time is up goes from the cards the
    moment its countdown ends (since v192: it stayed, clickable, until the server's next word, and the cards moved under the pointer at a
    moment nobody could see coming), unless we are in it: it shows that it is starting. */
const shown = () => { const j=joinedNow(); return net.lobbies.filter(l => modeOn(l.mode) && (leftOf(l)>0 || l.id===j)).sort((a,b) => a.left-b.left); };
/* (since v192) A card whose match changed under it (the big card showing the next match, the small ones moving up) takes no click for
   SHIFT_MS: the click was aimed at what was there before. A press that began on one match and ends on another is no click either. */
const SHIFT_MS = 450;
let shiftAt = -1e9, pressId: string | null = null, pressAt = -1e9;
const nextCards = new Map<string, HTMLButtonElement>();   // the small cards, one per lobby, kept while it is in the queue
const NEXT_MAX = 6;   // small cards after the big one
/* The queue on the main menu (since v170, after OpenFront's): the soonest lobby of the modes turned on as the big card, the ones after it
   as small cards beside it in the order they begin, each with its own countdown; a click on any joins that one (or leaves it). */
function panel(){
  const none=serverless(), Q=none ? [] : shown(), any=MODES.some(modeOn), queued=QUEUE_MODES.some(m => modeOn(m));
  const J0=joinedNow(), card=$('olCard') as HTMLButtonElement, L=Q[0] ?? null, inIt=!!L && J0===L.id;
  card.hidden=none || !L; $('olLine').hidden=none; $('olNext').hidden=none || Q.length<2;
  $('mpOffline').hidden=!none;
  const empty=$('mpEmpty'); empty.hidden=none || !!L || (queued && !net.up);
  empty.textContent=!any ? 'Turn on a game mode to see its matches' : !queued ? 'No matches in the queue for these modes yet' : 'Waiting for the queue…';
  $('olStatus').textContent = !net.up ? 'Connecting to the server…' : `${net.online} online · ${net.playing} playing`;
  $('olDot').classList.toggle('on',net.up);
  if (none || !L){ $('olPlayers').hidden=true; return; }
  const m=mapOf(L.map), img=$('olMap') as HTMLImageElement, src=m?.thumb ?? 'maps/europe.webp';
  if (img.getAttribute('src')!==src) img.src=src;
  if (card.dataset.id!==L.id){
    if (card.dataset.id) shiftAt=performance.now();
    card.dataset.id=L.id;
    if (!card.hidden){ card.classList.remove('swap'); void card.offsetWidth; card.classList.add('swap'); }   // (the new match fades in: a change one can see)
  }
  card.disabled=!net.up;
  card.classList.toggle('in',inIt);
  $('olMode').textContent=MODE_TAG[L.mode];
  $('olMapName').textContent=m?.name ?? L.map;
  $('olSub').textContent=MODE_SUB[L.mode];
  $('olTimer').textContent=secs(L);
  $('olCount').textContent=`${L.players.length}/${L.max}`;
  $('olJoined').textContent = inIt ? "✓ You're in" : 'Join';
  card.setAttribute('aria-label', inIt ? 'Leave this match' : 'Join this match');
  // the ones after it, small: each lobby's card made once and kept while it is in the queue, moved up as the ones before it go (since v192:
  // all made again whenever one went, their pictures loaded again), their times and counts set every time
  const next=Q.slice(1,1+NEXT_MAX), box=$('olNext');
  for (const [id,b] of nextCards) if (!next.some(l => l.id===id)){ b.remove(); nextCards.delete(id); shiftAt=performance.now(); }
  next.forEach((l,i) => {
    let b=nextCards.get(l.id);
    if (!b){
      const n=mapOf(l.map); b=document.createElement('button'); b.type='button'; b.className='qcard'; b.dataset.id=l.id;
      b.innerHTML=`<img src="${n?.thumb ?? 'maps/europe.webp'}" alt=""><span class="qt"></span><span class="qfoot"><em>${esc(MODE_TAG[l.mode])}</em><b>${esc(n?.name ?? l.map)}</b><small class="qn"></small></span>`;
      nextCards.set(l.id,b);
    }
    if (box.children[i]!==b){ const was=box.children[i]; box.insertBefore(b,was ?? null); if (was) shiftAt=performance.now(); }   // (one added at the end moves nothing under the pointer: since v193 the cards' first showing, and a lobby joining the back of the line, no longer swallowed a click)
  });
  next.forEach((l,i) => {
    const b=box.children[i] as HTMLButtonElement, mine=J0===l.id;
    b.classList.toggle('in',mine); b.disabled=!net.up;
    b.querySelector('.qt')!.textContent=mine ? `✓ ${secs(l)}` : secs(l);
    b.querySelector('.qn')!.textContent=`${l.players.length}/${l.max}`;
    b.title=mine ? 'Click to leave this match' : 'Click to join this match';
  });
  // who joined: the lobby you are in, else the big card's
  const J=net.lobbies.find(l => l.id===J0) ?? L;
  teamPanel(net.lobbies.find(l => l.id===J0));
  const list=$('olPlayers');
  const html=J.players.map(p => { const k=countryByCode.get(p.code), t=p.team ? TEAM_COLORS[p.team-1] : null; return `<li${t ? ` class="tm" style="--tm:${t.hex}" title="${esc(t.name)} team"` : ''}>${k ? `<i class="flag" style="${flagCSS(k.code)}"></i>` : '<i class="flag none" title="A flag at random"></i>'}<span>${esc(p.name || k?.name || 'Player')}</span>${p.lv ? `<b class="lv" title="Level ${p.lv}">${p.lv}</b>` : ''}</li>`; }).join('');
  if (list.dataset.h!==html){ list.dataset.h=html; list.innerHTML=html; }
  list.hidden=!html;
}
/* ---------- 2v2 teams (since v172) ----------
   In a 2v2 lobby the player chooses one of ten teams, each a colour, two players a team (half the lobby); the server keeps the choice and
   makes the teams even when the match starts (server/queue.ts). The colour last chosen is kept in this browser and asked for again on joining
   the next 2v2, if it has room. */
const TEAM_KEY='emberfront.team';
let teamWanted=0;   // the team asked for on joining a 2v2 lobby (the one last chosen)
function teamPanel(J: LobbyInfo | undefined){
  const box=$('olTeams'), show=!!J && J.mode==='skirmish' && !client.online;
  box.hidden=!show; if (!show) return;
  const size=Math.max(1,J!.max/2), row=$('olTeamRow');
  $('olTeamMap').textContent=`· ${tr(mapOf(J!.map)?.name ?? J!.map)} · ${secs(J!)}`;   // (the match it is for: it may be a small card out of sight)
  if (!row.children.length) row.innerHTML=TEAM_COLORS.map((c,i) => `<button type="button" class="tsw" data-t="${i+1}" style="--tm:${c.hex}" title="${esc(c.name)} team" aria-label="${esc(c.name)} team"><span class="tsn"></span></button>`).join('');
  TEAM_COLORS.forEach((c,i) => {
    const b=row.children[i] as HTMLButtonElement, t=i+1, on=J!.players.filter(p => p.team===t).length, mine=net.team===t;
    b.classList.toggle('mine',mine); b.disabled=!mine && on>=size;
    b.querySelector('.tsn')!.textContent=mine ? '✓' : on ? `${on}/${size}` : '';
    b.setAttribute('aria-pressed',String(mine));
  });
}
/** Joined a 2v2 lobby with no team yet: ask for the one last chosen (if it has room). */
function autoTeam(){
  const J=net.lobbies.find(l => l.id===net.joined);
  if (!J || J.mode!=='skirmish' || net.team || !teamWanted || teamWanted===-1) return;
  if (J.players.filter(p => p.team===teamWanted).length>=J.max/2) return;
  send({ type:'team', team: teamWanted }); teamWanted=-1;   // (once a lobby: -1 until the player chooses again)
}
function chooseTeam(t: number){
  const next=net.team===t ? 0 : t;   // (the one chosen again: no team)
  send({ type:'team', team: next });
  net.team=next; panel();
  try { if (next) localStorage.setItem(TEAM_KEY,String(next)); } catch { /* no storage */ }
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
export function leaveLobby(){ if (joinedNow()){ send({ type:'leave' }); net.joined=null; want=null; panel(); } }
const resend = () => { const j=joinedNow(); if (j) send({ type:'join', lobby: j, ...me() }); };
/** A click on a lobby's card: join it, or leave it if you are in it. */
function toggle(id: string | undefined){
  if (!id || !net.up) return;
  const now=performance.now(), byPress=pressAt>now-3000;
  if (byPress && pressId!==id){ pressId=null; return; }   // (pressed on one match, let go on another)
  if ((byPress ? pressAt : now)-shiftAt<SHIFT_MS){ pressId=null; return; }   // (the card had just changed: aimed at the match before)
  pressId=null; pressAt=-1e9;
  const l=net.lobbies.find(o => o.id===id);
  if (joinedNow()===id){ send({ type:'leave' }); want={ id:null, at:now }; }
  else {
    if (!l || leftOf(l)<=0) return;   // (its time is up: it is starting, or gone)
    send({ type:'join', lobby: id, ...me() }); want={ id, at:now };
    try { teamWanted=+(localStorage.getItem(TEAM_KEY) ?? 0) || 0; } catch { /* no storage */ }
  }
  panel();
}
/** Where a press on a card began, and when (the click that ends it is checked against it: toggle). */
function pressed(e: PointerEvent){ const b=(e.target as HTMLElement).closest<HTMLElement>('.qcard, .matchcard'); pressId=b?.dataset.id ?? null; pressAt=performance.now(); }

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
  $('olCard').onclick=() => { typed(); toggle(($('olCard') as HTMLElement).dataset.id); };
  $('olCard').addEventListener('pointerdown',pressed); $('olNext').addEventListener('pointerdown',pressed);
  $('olCard').addEventListener('animationend',() => $('olCard').classList.remove('swap'));
  $('olNext').addEventListener('click',e => { const b=(e.target as HTMLElement).closest<HTMLElement>('.qcard'); if (b){ typed(); toggle(b.dataset.id); } });
  $('olTeamRow').addEventListener('click',e => { const b=(e.target as HTMLElement).closest<HTMLButtonElement>('.tsw'); if (b && !b.disabled) chooseTeam(+b.dataset.t!); });
  try { teamWanted=+(localStorage.getItem(TEAM_KEY) ?? 0) || 0; } catch { /* no storage */ }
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
