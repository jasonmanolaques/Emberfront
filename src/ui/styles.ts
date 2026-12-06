/* ---------- the kingdom's style, on the title screen (since v119) ----------
   Beside the flag, a second slot chooses the culture the player's kingdom builds in: its capital and its houses (core/cultures.ts,
   render/capitals.ts, render/houses.ts). A window shows every culture's grand capital over its three tiers of house, in the colours of the
   player's flag, with the same Historical / Fantasy switch as the flags. "As my flag" (the default) builds in the flag's own culture.
   Purely the look; online it goes to every player with the match's start. */
import { $ } from './dom';
import { client } from '../client';
import { countryByCode } from '../core/countries';
import { STYLE_LIST, STYLE_IDS, cultureOf } from '../core/cultures';
import { drawStylePreview } from '../render/sprites';
import { fantasyLocked } from './account';
import { toast } from './hud';

const KEY='emberfront.style';
const win=$('styles'), list=$('sList');
let shown: 'historical' | 'fantasy' = 'historical', onChange: () => void = () => {};
const nameOf = (id: string) => STYLE_LIST.find(s => s.id===id)?.name ?? id;
/** The culture the player builds in: the chosen one, else his flag's. */
const current = () => client.style || cultureOf(client.me);
const colours = () => { const k=countryByCode.get(client.me); return { code:k?.code ?? '', hex:k?.hex ?? '#c8a040' }; };

function preview(c: HTMLCanvasElement, id: string){ const { code, hex }=colours(); drawStylePreview(c.getContext('2d')!,id,code,hex); }

function render(){
  const cur=client.style;
  const cards=[{ id:'', name:`As my flag · ${nameOf(cultureOf(client.me))}` }, ...STYLE_LIST.filter(s => s.kind===shown)];
  list.textContent='';
  for (const s of cards){
    if (s.id==='' && shown==='fantasy') continue;
    const shut=s.id!=='' && STYLE_LIST.find(x => x.id===s.id)?.kind==='fantasy' && fantasyLocked();
    const b=document.createElement('button'); b.className='scard'+(s.id===cur ? ' on' : '')+(shut ? ' locked' : ''); b.dataset.id=s.id; b.type='button';
    const c=document.createElement('canvas'); c.width=64; c.height=48; preview(c,s.id || cultureOf(client.me));
    const t=document.createElement('span'); t.textContent=s.name;
    b.append(c,t); list.append(b);
  }
  for (const b of $('sKind').querySelectorAll<HTMLButtonElement>('button')){ const on=b.dataset.kind===shown; b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on)); }
}
export function openStyles(){ shown=STYLE_LIST.find(s => s.id===current())?.kind ?? 'historical'; win.hidden=false; $('intro').hidden=true; render(); }
function closeStyles(){ win.hidden=true; if (client.state==='intro') $('intro').hidden=false; styleSlot(); }
/** Shut at once, nothing else (a match begins: online.ts). */
export function shutStyles(){ win.hidden=true; }
/** The slot on the title: the chosen culture's capital and its name. */
export function styleSlot(){
  const c=$('olStyleImg') as HTMLCanvasElement, id=current(), key=id+'|'+client.me;
  if (c.dataset.k!==key){ c.dataset.k=key; const t=document.createElement('canvas'); t.width=64; t.height=48; preview(t,id); const x=c.getContext('2d')!; x.clearRect(0,0,32,32); x.drawImage(t,16,0,32,32,0,0,32,32); }
  $('olStyleName').textContent=nameOf(id);
}

/** Puts a saved style in place (an account's, at login). */
export function setStyle(id: string){
  client.style=STYLE_IDS.has(id) ? id : '';
  try { localStorage.setItem(KEY,client.style); } catch { /* no storage */ }
  styleSlot();
}
export function setupStyles(changed: () => void){
  onChange=changed;
  try { const s=localStorage.getItem(KEY) ?? ''; client.style=STYLE_IDS.has(s) ? s : ''; } catch { /* no storage */ }
  $('olStyle').onclick=openStyles;
  list.addEventListener('click',e => {
    const b=(e.target as HTMLElement).closest('button.scard') as HTMLButtonElement | null; if (!b) return;
    if (client.state!=='intro'){ shutStyles(); return; }   // (a match began while it was open)
    if (b.classList.contains('locked')){ toast('Log in with Discord to build in a fantasy style'); return; }
    client.style=b.dataset.id ?? '';
    try { localStorage.setItem(KEY,client.style); } catch { /* no storage */ }
    closeStyles(); onChange();
  });
  $('sKind').addEventListener('click',e => { const b=(e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; shown=b.dataset.kind==='fantasy' ? 'fantasy' : 'historical'; render(); });
  $('sClose').addEventListener('click',closeStyles);
  styleSlot();
}
export const stylesOpen = () => !win.hidden;
