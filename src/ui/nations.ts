/* ---------- choosing your country and your rivals, on the start card ----------
   A window lists every country. None is chosen for you: click one to play it; tick the ones you will
   face, or let the standard match draw them at random. Nobody starts at a real capital: when the game
   begins every kingdom has 15 seconds to choose the region it starts in (sim/pick.ts). Quick picks draw
   5, 10 or 20 at random, the standard match, a full game, or none. */
import { VIEWS } from '../sim/mapview';
import { TW, kingdomLimit, isEurope, standardKingdoms, soloKingdoms, GRAND_ON_SMALL } from '../core/constants';
import { REALMS, countryByCode, type Country } from '../core/countries';
import { W } from '../sim/state';
import { capitalsOn } from '../sim/realmap';
import { client } from '../client';
import { flagCSS } from '../render/flags';
import { toast } from './hud';
import { fantasyLocked } from './account';
import { $ } from './dom';

const win=$('nations'), list=$('nList'), search=$('nSearch') as HTMLInputElement;
const real = () => W.map!=='gen' && !!VIEWS[W.map];   // (the tutorial's map has no real countries on it)

/** The countries that can play on this map: all of them, with their capital's tile where it lies on a real-world map (-1 for those with none there, and on a generated map: they are founded at random places). */
export function available(){
  const caps=real() ? new Map(capitalsOn(W.map).map(a => [a.country.code,a.tile])) : null;
  return REALMS.map(country => ({ country, tile: caps?.get(country.code) ?? -1 }));
}

/** The microstates (and Malta), whose capitals lie on the small maps but who make poor first rivals there. */
const MICRO=new Set(['VA','SM','MC','AD','LI','LU','MT']);
const maxKingdoms = () => soloKingdoms(W.map,client.soloMode);   // (64 on Europe; 2 in a 1v1, 4 in a 2v2: since v172)
const maxRivals = () => maxKingdoms()-1;
/** A standard match's kingdoms: the map's own number; a Grand Ducat on a 1v1 or 2v2 map all the room it has (since v172). */
const stdKingdoms = () => client.soloMode==='grand' && GRAND_ON_SMALL[W.map] ? GRAND_ON_SMALL[W.map] : Math.min(standardKingdoms(W.map),maxKingdoms());
/** The rivals a quick pick chooses: the k capitals nearest yours (at random on a generated map), a
    full game (63, or 29 on Europe, at random if more could play), or none. */
function quick(kind: string, k=0): string[] {
  const all=shuffle(available().filter(a => a.country.code!==client.me));
  // (on a 1v1 or 2v2 map the countries whose capitals lie on it first: Ireland against Britain, Tunisia, Algeria or Libya against Italy)
  const home=(a: { tile: number; country: { code: string } }) => a.tile>=0 && !MICRO.has(a.country.code);
  const av=(kingdomLimit(W.map)<=4 ? [...all.filter(home), ...all.filter(a => !home(a))] : all).map(a => a.country.code);
  if (kind==='none') return [];
  if (kind==='full') return av.slice(0,maxRivals());
  if (kind==='standard') return av.slice(0,Math.min(stdKingdoms(),maxKingdoms())-1);   // (64 kingdoms on Europe, 24 elsewhere, the rivals drawn at random from every flag)
  return av.slice(0,k);
}
/** A fair shuffle (Fisher–Yates; sorting by a random comparison favours the head of the list, and the kingdoms of the past and of legend
    are at its tail). The title's draw only: the browser's own randomness, not the game's. */
function shuffle<T>(a: T[]){ for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

/** A new random draw of the rivals: k of them (the Solo page's count), or for a standard game 63 of the countries that could play on Europe,
    23 elsewhere. */
export function randomRivals(k?: number){ return k===undefined ? quick('standard') : quick('random',Math.max(1,Math.min(maxRivals(),k))); }
/** How many rivals the map has room for. */
export const rivalRoom = () => maxRivals();
/** A standard match's rivals on this map in the Solo mode chosen (1 in a 1v1, 3 in a 2v2). */
export const standardRivals = () => stdKingdoms()-1;
/** The Solo page's slider (since v167): k rivals, those already chosen kept as far as they go and the rest drawn at random; a random draw,
    made afresh for each game. */
export function setRivalCount(k: number){
  k=Math.max(1,Math.min(maxRivals(),Math.round(k)));
  const have=client.rivals.filter(c => c!==client.me).slice(0,k);
  if (have.length<k) have.push(...quick('random',maxRivals()).filter(c => !have.includes(c)).slice(0,k-have.length));
  client.rivals=have; keep(false); summary();
}
/** Is the choice of rivals the player's own (made in the window)? Otherwise a map with a limit draws them afresh for each game. */
export const handPicked = () => !!client.choices[client.mapIndex]?.hand;

/** After the map changes: what was chosen on this map before, or (the first time) your country
    if it can play here, else one of the bigger ones, against the 9 nearest (or 9 at random). */
export function fitChoice(){
  const av=available(), codes=new Set(av.map(a => a.country.code)), saved=client.choices[client.mapIndex];
  if (saved){ client.me=saved.me; client.rivals=[...saved.rivals]; }
  else client.rivals=[];
  if (!codes.has(client.me)) client.me='';   // (no country chosen for you: you choose one)
  client.rivals=client.rivals.filter(c => codes.has(c) && c!==client.me);
  if (!saved) client.rivals = quick('standard');   // (the standard match: 64 kingdoms on Europe, 24 on the other maps)
  keep();
  summary();
}
/** Remembers the choice for this map. */
const keep = (hand?: boolean) => { client.choices[client.mapIndex]={ me:client.me, rivals:[...client.rivals], hand:hand ?? client.choices[client.mapIndex]?.hand ?? false }; };

/** The start card's line: your flag and country, and how many rivals. */
function summary(){
  const k=countryByCode.get(client.me);
  $('pcFlag').style.cssText=k ? flagCSS(k.code) : '';
  $('pcName').textContent=k?.name ?? 'Choose your country';
  $('pcRivals').textContent=client.soloMode==='skirmish' && client.rivals.length===3 ? '1 ally · 2 rivals' : `${client.rivals.length} rival${client.rivals.length===1?'':'s'}`;   // (2v2: the first is your teammate)
  const start=$('start') as HTMLButtonElement;
  start.textContent = k ? `Start as ${k.name}` : 'Choose your country';
  start.disabled=!k || !client.rivals.length;
}

export const nationsOpen = () => !win.hidden;
export function openNations(){ win.hidden=false; search.value=''; shown=countryByCode.get(client.me)?.kind==='fantasy' ? 'fantasy' : 'real'; render(); $('intro').hidden=true; search.focus({ preventScroll:true }); }
export function closeNations(){ onFlag=null; win.classList.remove('flags'); win.hidden=true; if (client.state==='intro') $('intro').hidden=false; keep(); summary(); }
/** Shut at once, nothing else: no flag chosen, the title not shown again (a match begins: online.ts). */
export function shutNations(){ onFlag=null; win.classList.remove('flags'); win.hidden=true; }

/* The same window choosing only a flag (since v117: the title's flag slot, beside the player's name): a click on a country is the choice. */
let onFlag: ((code: string) => void) | null = null;
export function openFlags(chosen: (code: string) => void){ openNations(); onFlag=chosen; win.classList.add('flags'); render(); }
/** The player's flag: his country online, and the one he plays alone (the rivals keep clear of it). */
export function chooseFlag(code: string){
  if (!countryByCode.get(code)) return;
  playAs(code); keep(); summary();
}
/** You play `code`: if it was one of the rivals, another takes its place, so the count stays (on a 1v1 map the one rival may be the
    country you then choose: Ireland comes in for Britain). */
function playAs(code: string){
  const k=client.rivals.length;
  client.me=code; client.rivals=client.rivals.filter(c => c!==code);
  if (client.rivals.length<k) client.rivals.push(...quick('random',maxRivals()).filter(c => !client.rivals.includes(c)).slice(0,k-client.rivals.length));
}

/* The list shows one kind of flag at a time (since v118): Historical (the countries of today and the kingdoms of the past) or Fantasy. */
let shown: 'real' | 'fantasy' = 'real';
const ofShown = (k: Country) => (k.kind==='fantasy')===(shown==='fantasy');
/** The line under a kingdom's name in the list: a historical one's years, or that it is of legend. */
const era = (k: Country) => k.kind==='historical' ? `<em class="era">${k.era}</em>` : k.kind==='fantasy' ? '<em class="era">legend</em>' : '';
function render(){
  const q=search.value.trim().toLowerCase(), picked=new Set(client.rivals);
  const rows=available().slice().filter(a => ofShown(a.country)).sort((a,b) => a.country.name.localeCompare(b.country.name))
    .filter(a => !q || a.country.name.toLowerCase().includes(q));
  for (const b of $('nKind').querySelectorAll<HTMLButtonElement>('button')){ const on=b.dataset.kind===shown; b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on)); }
  if (onFlag){
    const shut=shown==='fantasy' && fantasyLocked();
    list.innerHTML=rows.map(({ country:k }) => `<li class="${k.code===client.me ? 'me' : shut ? 'locked' : ''}" data-code="${k.code}"><button class="play" title="${k.name}"><i class="flag" style="${flagCSS(k.code)}"></i><span>${k.name}</span>${era(k)}</button>${k.code===client.me ? '<span class="you">Yours</span>' : ''}</li>`).join('')
      || '<li class="none">No flag by that name</li>';
    $('nHint').textContent=shut ? 'Log in with Discord (top right of the title) to fly a fantasy flag.' : 'Choose the flag your kingdom flies.';
    $('nHint').classList.toggle('lockhint',shut);
    return;
  }
  list.innerHTML=rows.map(({ country:k }) => {
    const me=k.code===client.me;
    return `<li class="${me ? 'me' : picked.has(k.code) ? 'on' : ''}" data-code="${k.code}">`
      +`<button class="play" title="Play as ${k.name}"><i class="flag" style="${flagCSS(k.code)}"></i><span>${k.name}</span>${era(k)}</button>`
      +(me ? `<span class="you">You</span>` : `<label class="riv"><input type="checkbox" ${picked.has(k.code) ? 'checked' : ''}>Rival</label>`)+`</li>`;
  }).join('') || '<li class="none">No flag by that name</li>';
  $('nCount').textContent=`${client.rivals.length} rival${client.rivals.length===1?'':'s'} · ${client.rivals.length+1} of ${maxKingdoms()} kingdoms`;
  $('nHint').textContent='Pick your country. Tick rivals, or leave them random.';
  $('nHint').classList.remove('lockhint');
  const full=win.querySelector<HTMLButtonElement>('.nquick button[data-q="full"]')!, n=Math.min(maxKingdoms(), available().length);
  full.hidden = n<=stdKingdoms();   // (on Europe the standard match is all the room there is)
  full.textContent = isEurope(W.map) ? `Random ${n-1}` : n<maxKingdoms() ? `All · ${n}` : `Full game · ${maxKingdoms()}`;
  const std=win.querySelector<HTMLButtonElement>('.nquick button[data-q="standard"]')!, k=Math.min(stdKingdoms(),n);
  std.textContent=`Standard · ${k}`;
  std.title=`${k-1} random rivals`;
  full.title = isEurope(W.map) ? `${n-1} random rivals` : `${maxKingdoms()-1} rivals`;
}

list.addEventListener('click', e => {
  const li=(e.target as HTMLElement).closest('li[data-code]') as HTMLElement | null; if (!li) return;
  const code=li.dataset.code!;
  if (li.classList.contains('locked') || (countryByCode.get(code)?.kind==='fantasy' && fantasyLocked())){ toast('Log in with Discord to use fantasy flags'); return; }
  if (onFlag && client.state!=='intro'){ shutNations(); return; }   // (a match began while it was open: the choice comes too late)
  if (onFlag && (e.target as HTMLElement).closest('.play')){ const f=onFlag; chooseFlag(code); closeNations(); f(code); return; }
  if ((e.target as HTMLElement).closest('.play')){ playAs(code); render(); return; }
  if ((e.target as HTMLElement).closest('input')){
    const box=(e.target as HTMLInputElement);
    if (box.checked && client.rivals.length>=maxRivals()){ box.checked=false; toast(`Max ${maxKingdoms()} kingdoms`); return; }
    client.rivals = box.checked ? [...client.rivals.filter(c => c!==code), code] : client.rivals.filter(c => c!==code);
    keep(true); render();
  }
});
search.addEventListener('input', render);
$('nKind').addEventListener('click', e => { const b=(e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; shown=b.dataset.kind==='fantasy' ? 'fantasy' : 'real'; render(); });
win.querySelector('.nquick')!.addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return;
  client.rivals = b.dataset.k ? quick('near',+b.dataset.k) : quick(b.dataset.q!);
  keep(!!b.dataset.k);   // (a random draw stays a random draw: it is made afresh for each game)
  render();
});
$('nDone').addEventListener('click', closeNations);
$('nClose').addEventListener('click', closeNations);
$('pickCountry').addEventListener('click', openNations);
