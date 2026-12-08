/* ---------- the title's top bar (since v167) ----------
   One bar across the top of the title screen, with five tabs, each a page of its own under it:
   - Multiplayer: the game modes the player wants in his queue, turned on and off (kept in this browser), and the queue itself (ui/online.ts).
     Only Grand Ducat, the Europe map with every player online and bots in the empty places, has matches yet: Skirmish (2 v 2, no bots),
     Duel (1 v 1) and Zombie may be turned on, and show nothing.
   - Kingdom Designer: everything about how the player's kingdom looks (name, lettering, flag, style), with a picture of it.
   - Solo: a match of one's own against the computer: the map, your country, and how many rivals (as many as the map has room for).
   - Unit Codex: the professional units of each map (ui/units.ts), in its own window.
   - Tutorial: the guided match (ui/tutorial.ts).
   The bar shows only while the title does; the windows the pages open (flags, styles, lettering, countries, the codex) sit under it. */
import { $ } from './dom';
import { client } from '../client';
import { countryByCode } from '../core/countries';
import { cultureOf } from '../core/cultures';
import { fontById } from '../core/fonts';
import { kingdomLimit } from '../core/constants';
import { flagCSS } from '../render/flags';
import { drawStylePreview } from '../render/sprites';
import { MAPS, newGame } from '../game';
import { openUnits } from './units';
import { rivalRoom, setRivalCount, openNations, handPicked } from './nations';
import { serverless, refreshQueue } from './online';
import { lang } from '../core/i18n';

/** The game modes of the online queue, in the order shown. */
export const MODES = ['grand', 'skirmish', 'duel', 'zombie'] as const;
export type Mode = typeof MODES[number];
const MODES_KEY='emberfront.modes', TAB_KEY='emberfront.tab';
const TABS = ['multi', 'designer', 'solo', 'codex', 'tutorial'] as const;
type Tab = typeof TABS[number];

let on=new Set<Mode>(['grand']);   // (Grand Ducat, until the player chooses otherwise)
/** Is game mode m turned on in the player's queue? */
export const modeOn = (m: Mode) => on.has(m);

let tab: Tab='multi', page: Tab='multi';   // the tab lit, and the page under the bar (the codex is a window: the page before it stays)

function setModes(){
  for (const b of $('modes').querySelectorAll<HTMLButtonElement>('button.mode')){ const m=b.dataset.mode as Mode, p=on.has(m); b.setAttribute('aria-pressed',String(p)); b.classList.toggle('on',p); }
}
function light(t: Tab){
  tab=t;
  for (const b of $('topnav').querySelectorAll<HTMLButtonElement>('button.tn')){ const s=b.dataset.tab===t; b.setAttribute('aria-selected',String(s)); b.classList.toggle('on',s); }
}
/** Shuts any window the title opened (the countries, flags, styles, lettering, the codex), as its own close button would. */
function shutWindows(){
  for (const [win,x] of [['nations','nClose'],['styles','sClose'],['fonts','fClose'],['units','ubClose']] as const) if (!$(win).hidden) $(x).click();
}
/** Goes to tab t: its page under the bar (the codex opens its window over the page that was showing). */
export function showTab(t: Tab){
  shutWindows();
  light(t);
  if (t==='codex'){ openUnits(); return; }
  page=t;
  for (const el of $('intro').querySelectorAll<HTMLElement>('.page')) el.hidden=el.dataset.page!==t;
  $('intro').hidden=false;
  try { localStorage.setItem(TAB_KEY,t); } catch { /* no storage */ }
  if (t==='solo') solo();
  if (t==='designer') designer(true);
  if (t==='multi') refreshQueue();
}

/* ---------- Kingdom Designer: the picture of the kingdom ---------- */
let drawn='';
function designer(force=false){
  const k=countryByCode.get(client.me), f=fontById(client.font), name=client.name || k?.name || 'Your kingdom';
  const fl=$('kdFlag'); fl.style.cssText=k ? flagCSS(k.code) : ''; fl.classList.toggle('none',!k);
  const n=$('kdName'); if (n.textContent!==name) n.textContent=name;
  n.style.fontFamily=`"${f.family}", "Barlow Semi Condensed", system-ui, sans-serif`; n.style.fontWeight=String(f.weight);
  const style=client.style || cultureOf(client.me), key=`${style}|${client.me}`;
  if (force || key!==drawn){
    drawn=key;
    const c=$('kdStyle') as HTMLCanvasElement, t=document.createElement('canvas'); t.width=64; t.height=48;
    drawStylePreview(t.getContext('2d')!,style,k?.code ?? '',k?.hex ?? '#c8a040');
    const g=c.getContext('2d')!; g.imageSmoothingEnabled=false; g.clearRect(0,0,c.width,c.height); g.drawImage(t,0,0,c.width,c.height);
  }
}
/** The chip on the Multiplayer page: who you play as (a click: the Kingdom Designer). */
function meChip(){
  const k=countryByCode.get(client.me), name=client.name || k?.name || 'Your kingdom';
  const fl=$('meFlag'); fl.style.cssText=k ? flagCSS(k.code) : ''; fl.classList.toggle('none',!k);
  const n=$('meName'); if (n.textContent!==name) n.textContent=name;
}

/* ---------- Solo: the scenario ---------- */
function solo(){
  const maps=$('seMaps');
  if (maps.childElementCount!==MAPS.length){
    maps.textContent='';
    MAPS.forEach((m,i) => {
      const b=document.createElement('button'); b.type='button'; b.className='mapc'; b.setAttribute('role','radio'); b.dataset.i=String(i);
      if (m.thumb){ const img=document.createElement('img'); img.src=m.thumb; img.alt=''; b.append(img); }
      const cap=document.createElement('span'); const t=document.createElement('b'); t.textContent=m.name; const s=document.createElement('small');
      s.textContent=`Up to ${kingdomLimit(m.map)} kingdoms`; cap.append(t,s); b.append(cap);
      b.onclick=() => { if (client.mapIndex!==i){ client.mapIndex=i; newGame(); } solo(); };
      maps.append(b);
    });
  }
  for (const b of maps.querySelectorAll<HTMLButtonElement>('.mapc')){ const s=Number(b.dataset.i)===client.mapIndex; b.classList.toggle('on',s); b.setAttribute('aria-checked',String(s)); }
  const r=$('seBots') as HTMLInputElement, max=rivalRoom();
  r.max=String(max);
  if (document.activeElement!==r) r.value=String(Math.max(1,Math.min(max,client.rivals.length)));
  $('seBotsN').textContent=String(client.rivals.length);
  $('seBotsMax').textContent=`of ${max}${handPicked() ? ' · chosen by hand' : ''}`;
  r.style.setProperty('--fill',`${(Math.max(1,client.rivals.length)-1)/Math.max(1,max-1)*100}%`);
}

export function setupMenu(){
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
  $('topnav').addEventListener('click',e => { const b=(e.target as HTMLElement).closest('button.tn') as HTMLButtonElement | null; if (b) showTab(b.dataset.tab as Tab); });
  $('meChip').onclick=() => showTab('designer');
  $('mpToSolo').onclick=() => showTab('solo');
  const r=$('seBots') as HTMLInputElement;
  r.addEventListener('input',() => { setRivalCount(+r.value); solo(); });
  $('seHand').onclick=() => openNations();
  // the first page: the one last seen, else Multiplayer (Solo where there is no server to play online with)
  let first: Tab='multi';
  try { const t=localStorage.getItem(TAB_KEY) as Tab | null; if (t && TABS.includes(t) && t!=='codex') first=t; else if (serverless()) first='solo'; } catch { /* no storage */ }
  showTab(first);
  setInterval(() => {
    const up=client.state==='intro';
    $('topnav').hidden=!up; document.body.classList.toggle('titleup',up);
    if (!up) return;
    if (tab==='codex' && $('units').hidden) light(page);   // (the codex closed: the tab of the page under it is lit again)
    meChip();
    if (page==='designer') designer();
    if (page==='solo') solo();
  },250);
}
