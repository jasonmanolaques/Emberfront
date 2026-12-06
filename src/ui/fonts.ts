/* ---------- the lettering of the kingdom's name, on the title screen (since v150) ----------
   Beside the name, a slot chooses how it is written on the map (core/fonts.ts): a window shows the player's own kingdom name in each
   lettering. Only a logged-in player may choose one (where accounts are on: elsewhere everyone may); "Classic", the game's own, is for
   all. Bots always keep the Classic. Purely the look; online it goes to every player with the match's start. */
import { $ } from './dom';
import { client } from '../client';
import { countryByCode } from '../core/countries';
import { FONT_LIST, FONT_IDS, DEFAULT_FONT, fontById, type NameFont } from '../core/fonts';
import { fantasyLocked } from './account';
import { toast } from './hud';

const KEY='emberfront.font';
const win=$('fonts'), list=$('fList');
let onChange: () => void = () => {};
/** The name shown in the window: the one he typed, else his country's. */
const sample = () => client.name || countryByCode.get(client.me)?.name || 'My Kingdom';
const css = (f: NameFont) => `"${f.family}", "Barlow Semi Condensed", "Roboto Condensed", system-ui, sans-serif`;

function render(){
  const cur=client.font, name=sample();
  list.textContent='';
  for (const f of [DEFAULT_FONT, ...FONT_LIST]){
    const shut=f.id!=='' && fantasyLocked();
    const b=document.createElement('button'); b.type='button'; b.className='fcard'+(f.id===cur ? ' on' : '')+(shut ? ' locked' : ''); b.dataset.id=f.id;
    const s=document.createElement('span'); s.className='fsample'; s.textContent=name; s.style.fontFamily=css(f); s.style.fontWeight=String(f.weight);
    const t=document.createElement('span'); t.className='fname'; t.textContent=f.name;
    b.append(s,t); list.append(b);
  }
}
export function openFonts(){ win.hidden=false; $('intro').hidden=true; render(); }
function closeFonts(){ win.hidden=true; if (client.state==='intro') $('intro').hidden=false; fontSlot(); }
/** Shut at once, nothing else (a match begins: online.ts). */
export function shutFonts(){ win.hidden=true; }
/** The slot on the title: "Aa" in the chosen lettering, and its name. */
export function fontSlot(){
  const f=fontById(client.font), a=$('olFontImg');
  a.style.fontFamily=css(f); a.style.fontWeight=String(f.weight);
  $('olFontName').textContent=f.name;
}
/** Puts a saved lettering in place (an account's, at login), or takes it away (a guest where accounts are on: ''). */
export function setFont(id: string){
  client.font=FONT_IDS.has(id) ? id : '';
  try { localStorage.setItem(KEY,client.font); } catch { /* no storage */ }
  fontSlot();
}
export function setupFonts(changed: () => void){
  onChange=changed;
  try { const s=localStorage.getItem(KEY) ?? ''; client.font=FONT_IDS.has(s) ? s : ''; } catch { /* no storage */ }
  $('olFont').onclick=openFonts;
  list.addEventListener('click',e => {
    const b=(e.target as HTMLElement).closest('button.fcard') as HTMLButtonElement | null; if (!b) return;
    if (client.state!=='intro'){ shutFonts(); return; }   // (a match began while it was open)
    if (b.classList.contains('locked')){ toast('Log in with Discord to choose a lettering'); return; }
    setFont(b.dataset.id ?? '');
    closeFonts(); onChange();
  });
  $('fClose').addEventListener('click',closeFonts);
  win.addEventListener('keydown',ev => { if (ev.key==='Escape'){ ev.stopPropagation(); closeFonts(); } });
  fontSlot();
}
export const fontsOpen = () => !win.hidden;
