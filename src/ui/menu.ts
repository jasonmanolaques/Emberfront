/* ---------- the title's top bar (since v167) ----------
   The main menu is the coin and the name in front, the player's kingdom, and the queue of online matches under them (ui/online.ts).
   A bar across the top opens a window for each of five things, none of them chosen until clicked, each shut with its X:
   - Multiplayer: the game modes the player wants in their queue, turned on and off (kept in this browser); shut it and the queue on the
     main menu shows those modes' matches, soonest first (since v170 each mode has its own: Grand Ducat on Europe with bots in the empty
     places, Skirmish 2 v 2 and Duel 1 v 1 on their own maps in turn, bots in their empty places too since v193: server/queue.ts). Zombie has no matches yet.
   - Kingdom Designer: everything about how the player's kingdom looks (name, lettering, flag, style), with a picture of it.
   - Solo: a match of one's own against the computer: the map, your country, and how many rivals (as many as the map has room for).
   - Unit Codex: the professional units of each map (ui/units.ts), in its own window.
   - Tutorial: the guided match (ui/tutorial.ts).
   The bar shows only while the title does; the windows sit under it. */
import { $, txt, hide } from './dom';
import { client } from '../client';
import { countryByCode } from '../core/countries';
import { cultureOf, STYLE_LIST } from '../core/cultures';
import { fontById } from '../core/fonts';
import { soloKingdoms } from '../core/constants';
import { TEAM_COLORS } from '../sim/modes';
import { flagCSS } from '../render/flags';
import { drawStylePreview } from '../render/sprites';
import { MAPS, newGame } from '../game';
import { openUnits } from './units';
import { rivalRoom, setRivalCount, openNations, handPicked, standardRivals } from './nations';
import { refreshQueue } from './online';
import { lang } from '../core/i18n';

/** The game modes of the online queue, in the order shown. */
export const MODES = ['grand', 'skirmish', 'duel', 'zombie'] as const;
export type Mode = typeof MODES[number];
const MODES_KEY='emberfront.modes2';   // (a new key in v170, when 2v2 and 1v1 got matches: everyone starts with all three on)
const TABS = ['multi', 'designer', 'solo', 'codex', 'tutorial'] as const;
type Tab = typeof TABS[number];

let on=new Set<Mode>(['grand','skirmish','duel']);   // (every mode with matches, until the player chooses otherwise)
/** Is game mode m turned on in the player's queue? */
export const modeOn = (m: Mode) => on.has(m);

let tab: Tab | null=null, page: Tab | null=null;   // the tab lit, and the window open (the codex is a window of its own: ui/units.ts)

function setModes(){
  for (const b of $('modes').querySelectorAll<HTMLButtonElement>('button.mode')){ const m=b.dataset.mode as Mode, p=on.has(m); b.setAttribute('aria-pressed',String(p)); b.classList.toggle('on',p); }
}
function light(t: Tab | null){
  tab=t;
  for (const b of $('topnav').querySelectorAll<HTMLButtonElement>('button.tn')){ const s=b.dataset.tab===t; b.setAttribute('aria-selected',String(s)); b.classList.toggle('on',s); }
}
/** Shuts any window the title opened (the countries, flags, styles, lettering, the codex), as its own close button would. */
function shutWindows(){
  for (const [win,x] of [['nations','nClose'],['styles','sClose'],['fonts','fClose'],['units','ubClose']] as const) if (!$(win).hidden) $(x).click();
}
/** Opens tab t's window over the main menu (the codex opens its own window). */
export function showTab(t: Tab){
  shutWindows(); closePage();
  light(t);
  if (t==='codex'){ openUnits(); return; }
  page=t;
  for (const el of $('intro').querySelectorAll<HTMLElement>('.page')) el.hidden=el.dataset.page!==t;
  $('pgShade').hidden=false;
  $('intro').hidden=false;
  if (t==='solo') solo();
  if (t==='designer') designer(true);
}
/** Shuts the window open over the main menu, back to the menu and its queue. */
export function closePage(){
  if (page===null && $('pgShade').hidden) return;
  page=null; light(null);
  for (const el of $('intro').querySelectorAll<HTMLElement>('.page')) el.hidden=true;
  $('pgShade').hidden=true;
  refreshQueue();
}

/* ---------- Kingdom Designer: the picture of the kingdom ---------- */
let drawn='';
function designer(force=false){
  const k=countryByCode.get(client.me), f=fontById(client.font), name=client.name || k?.name || 'Your kingdom';
  const fl=$('kdFlag'); fl.style.cssText=k ? flagCSS(k.code) : ''; fl.classList.toggle('none',!k);
  const n=$('kdName'); txt(n,name);
  n.style.fontFamily=`"${f.family}", "Barlow Semi Condensed", system-ui, sans-serif`; n.style.fontWeight=String(f.weight);
  const style=client.style || cultureOf(client.me), key=`${style}|${client.me}`;
  if (force || key!==drawn){
    drawn=key;
    const c=$('kdStyle') as HTMLCanvasElement, t=document.createElement('canvas'); t.width=64; t.height=48;
    drawStylePreview(t.getContext('2d')!,style,k?.code ?? '',k?.hex ?? '#c8a040');
    const g=c.getContext('2d')!; g.imageSmoothingEnabled=false; g.clearRect(0,0,c.width,c.height); g.drawImage(t,0,0,c.width,c.height);
  }
}
/** "Playing as" on the main menu: the kingdom as the Kingdom Designer made it (since v193: its flag, its name in its own lettering, its
    style and its capital, in its colour; before, a flag and a name, and a click opened the designer). Only the Kingdom Designer changes
    it; it follows every change made there (or by logging in) within a quarter second, and is drawn again only when something changed. */
let meKey='';
function meChip(){
  const k=countryByCode.get(client.me), f=fontById(client.font), name=client.name || k?.name || 'Your kingdom';
  const style=client.style || cultureOf(client.me), key=[client.me,name,client.font,style].join('|');
  if (key===meKey) return;
  meKey=key;
  const fl=$('mcFlag'); fl.style.cssText=k ? flagCSS(k.code) : ''; fl.classList.toggle('none',!k);
  fl.title=k ? k.name : 'A flag at random';
  const n=$('mcName'); txt(n,name);
  n.style.fontFamily=`"${f.family}", "Barlow Semi Condensed", system-ui, sans-serif`; n.style.fontWeight=String(f.weight);
  txt($('mcStyle'),STYLE_LIST.find(s => s.id===style)?.name ?? style); txt($('mcLand'),k?.name ?? ''); hide($('mcLand'),!k || k.name===name);   // (each a name of its own: translated as one)
  $('meChip').style.setProperty('--kc',k?.hex ?? '#c8a040');
  const c=$('mcCastle') as HTMLCanvasElement, g=c.getContext('2d')!;
  g.clearRect(0,0,c.width,c.height); drawStylePreview(g,style,k?.code ?? '',k?.hex ?? '#c8a040');
}

/* ---------- Solo: the scenario ---------- */
function solo(){
  const maps=$('seMaps');
  if (maps.childElementCount!==MAPS.length){
    maps.textContent='';
    MAPS.forEach((m,i) => {
      const b=document.createElement('button'); b.type='button'; b.className='mapc'; b.setAttribute('role','radio'); b.dataset.i=String(i);
      if (m.thumb){ const img=document.createElement('img'); img.loading='lazy'; img.src=m.thumb; img.alt=''; b.append(img); }
      const cap=document.createElement('span'); const t=document.createElement('b'); t.textContent=m.name; const s=document.createElement('small');
      s.className='mk'; cap.append(t,s); b.append(cap);
      b.onclick=() => { if (client.mapIndex!==i){ client.mapIndex=i; newGame(); } solo(); };
      maps.append(b);
    });
  }
  for (const b of maps.querySelectorAll<HTMLButtonElement>('.mapc')){
    const i=Number(b.dataset.i), s=i===client.mapIndex; b.classList.toggle('on',s); b.setAttribute('aria-checked',String(s));
    b.querySelector('.mk')!.textContent=client.soloMode==='grand' ? `Up to ${soloKingdoms(MAPS[i].map,'grand')} kingdoms` : client.soloMode==='duel' ? '2 kingdoms' : '4 kingdoms';
  }
  // the game mode (since v172), on any map: 1v1 and 2v2 have their own rules (sim/modes.ts) and a fixed number of kingdoms
  const mode=client.soloMode;
  for (const b of $('seModes').querySelectorAll<HTMLButtonElement>('button')){ const s=b.dataset.m===mode; b.classList.toggle('on',s); b.setAttribute('aria-checked',String(s)); }
  $('seBotsRow').hidden=mode!=='grand'; $('seTeamRow').hidden=mode!=='skirmish';
  const fixed=mode==='duel' ? 1 : mode==='skirmish' ? 3 : 0;
  if (fixed && client.rivals.filter(c => c!==client.me).length!==fixed) setRivalCount(fixed);
  else if (!fixed && client.rivals.length>rivalRoom()) setRivalCount(rivalRoom());
  const teams=$('seTeams');
  if (!teams.children.length) teams.innerHTML=TEAM_COLORS.map((c,i) => `<button type="button" class="tsw" role="radio" data-t="${i+1}" style="--tm:${c.hex}" title="${c.name} team" aria-label="${c.name} team"><span class="tsn"></span></button>`).join('');
  for (const b of teams.querySelectorAll<HTMLButtonElement>('.tsw')){ const s=Number(b.dataset.t)===client.soloTeam; b.classList.toggle('mine',s); b.setAttribute('aria-checked',String(s)); b.querySelector('.tsn')!.textContent=s ? '✓' : ''; }
  const r=$('seBots') as HTMLInputElement, max=rivalRoom();
  r.max=String(max);
  if (document.activeElement!==r) r.value=String(Math.max(1,Math.min(max,client.rivals.length)));
  $('seBotsN').textContent=String(client.rivals.length);
  $('seBotsMax').textContent=`of ${max}${handPicked() ? ' · chosen by hand' : ''}`;
  r.style.setProperty('--fill',`${(Math.max(1,client.rivals.length)-1)/Math.max(1,max-1)*100}%`);
}

const SOLO_KEY='emberfront.solo';
/** The Solo page's mode and team, kept in this browser. */
function keepSolo(){ try { localStorage.setItem(SOLO_KEY,JSON.stringify({ mode: client.soloMode, team: client.soloTeam })); } catch { /* no storage */ } }
export function setupMenu(){
  try {
    const s=JSON.parse(localStorage.getItem(SOLO_KEY) ?? 'null');
    if (s && ['grand','skirmish','duel'].includes(s.mode)) client.soloMode=s.mode;
    if (s && Number.isInteger(s.team) && s.team>=1 && s.team<=TEAM_COLORS.length) client.soloTeam=s.team;
  } catch { /* no storage, or nothing kept */ }
  $('seModes').addEventListener('click',e => {
    const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-m]'); if (!b || b.dataset.m===client.soloMode) return;
    client.soloMode=b.dataset.m as typeof client.soloMode; keepSolo();
    setRivalCount(standardRivals()); solo();
  });
  $('seTeams').addEventListener('click',e => {
    const b=(e.target as HTMLElement).closest<HTMLButtonElement>('.tsw'); if (!b) return;
    client.soloTeam=Number(b.dataset.t); keepSolo(); solo();
  });
  if (lang==='ru') $('skName').textContent='Схватка';   // (the dictionary's "Skirmish" is the elite trait, a different word in Russian)
  try {
    const m=JSON.parse(localStorage.getItem(MODES_KEY) ?? 'null');
    if (Array.isArray(m)){ const ok: Mode[]=MODES.filter(x => m.includes(x)); on=new Set(ok); }
  } catch { /* no storage, or nothing kept */ }
  setModes();
  $('modes').addEventListener('click',e => {
    const b=(e.target as HTMLElement).closest('button.mode') as HTMLButtonElement | null; if (!b) return;
    const m=b.dataset.mode as Mode; if (on.has(m)) on.delete(m); else on.add(m);
    try { localStorage.setItem(MODES_KEY,JSON.stringify([...on])); } catch { /* no storage */ }
    setModes(); refreshQueue();
  });
  for (const x of $('intro').querySelectorAll<HTMLButtonElement>('.pclose')) x.onclick=() => closePage();
  $('pgShade').onclick=() => closePage();
  document.addEventListener('keydown',e => {
    if (e.key==='Escape' && page!==null && client.state==='intro' && !$('intro').hidden){ e.preventDefault(); closePage(); }
  });
  $('topnav').addEventListener('click',e => { const b=(e.target as HTMLElement).closest('button.tn') as HTMLButtonElement | null; if (b) showTab(b.dataset.tab as Tab); });
  $('mpToSolo').onclick=() => showTab('solo');
  const r=$('seBots') as HTMLInputElement;
  r.addEventListener('input',() => { setRivalCount(+r.value); solo(); });
  $('seHand').onclick=() => openNations();
  light(null);
  setInterval(() => {
    const up=client.state==='intro';
    hide($('topnav'),!up); document.body.classList.toggle('titleup',up);
    if (!up){ if (page!==null) closePage(); return; }   // (a match began from a window: the title comes back without it)
    if (tab==='codex' && $('units').hidden) light(null);   // (the codex closed: back to the main menu)
    meChip();
    if (page==='designer') designer();
    if (page==='solo') solo();
  },250);
}
