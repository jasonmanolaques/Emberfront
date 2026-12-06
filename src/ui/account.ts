/* ---------- the player's account (since v146) ----------
   The title screen's top right corner: "Log in with Discord", or, logged in, his Discord name and avatar with a menu (feedback, privacy,
   log out, delete account). Logged in, his settings (kingdom name, flag, style) live on the server too: at login the saved ones are put
   in place (or, on a first login, this browser's are saved), and every change is saved. All of it only where the page comes from Ducat's
   server with accounts on (/api/me says so); elsewhere (a file, the preview on claude.ai, a dev server) the corner stays hidden.
   Since v147 an account also has a level (XP from online matches, given by the server: protocol.ts matchXp), shown beside his name and in
   the menu, and only a logged-in player may use the fantasy flags and styles (where accounts are on: elsewhere everyone may). */
import { $ } from './dom';
import { tr } from '../core/i18n';
import { toast } from './hud';
import { xpForLevel } from '../net/protocol';

export interface Settings { name: string; flag: string; style: string; font?: string }
interface Me { name: string; avatar: string; settings: Settings; xp: number; level: number; matches: number; wins: number }

let me: Me | null = null;
let enabled = false;
const FLASH='emberfront.flash';
/** The fantasy flags and styles, and the letterings of names, are shut: accounts are on here and he is not logged in. */
export const fantasyLocked = () => enabled && !me;
/** Back from the server after a match: his XP for it, and his totals. */
export function gainedXp(r: { gained: number; xp: number; level: number }){
  if (!me) return;
  const up=r.level>me.level; me.xp=r.xp; me.level=r.level; me.matches++; render();
  toast(up ? `Level ${r.level}! (+${r.gained} XP)` : `+${r.gained} XP`);
}
let getLocal: () => Settings = () => ({ name:'', flag:'', style:'', font:'' });
let saveTimer = 0;

async function api(path: string, method='POST', body: unknown={}): Promise<Response>{
  return fetch(path,{ method, credentials:'same-origin', headers:{ 'content-type':'application/json' }, body: JSON.stringify(body) });
}
const empty = (s: Settings) => !s.name && !s.flag && !s.style && !s.font;

/** A setting changed here: saved to the account a moment later (several changes at once go as one). */
export function settingsChanged(){
  if (!me) return;
  clearTimeout(saveTimer);
  saveTimer=window.setTimeout(() => { if (me) api('/api/settings','PUT',getLocal()).catch(() => {}); },600);
}

function render(){
  $('acLogin').hidden=!!me;
  $('acMe').hidden=!me;
  if (me){
    ($('acAvatar') as HTMLImageElement).src=me.avatar; $('acName').textContent=me.name; $('acLv').textContent=String(me.level);
    const from=xpForLevel(me.level), to=xpForLevel(me.level+1);
    $('acLevel').textContent=`Level ${me.level}`;
    $('acXp').textContent=`${me.xp-from} / ${to-from} XP`;
    $('acBar').style.width=`${Math.max(0,Math.min(100,(me.xp-from)/(to-from)*100))}%`;
    $('acGames').textContent=`${me.matches} match${me.matches===1 ? '' : 'es'} · ${me.wins} win${me.wins===1 ? '' : 's'}`;
  }
  if (!me) menu(false);
}
function menu(open: boolean){
  $('acMenu').hidden=!open;
  $('acMe').setAttribute('aria-expanded',String(open));
}
function feedback(open: boolean){
  $('fb').hidden=!open;
  if (open){ menu(false); ($('fbText') as HTMLTextAreaElement).focus(); }
}

/** The page again, as a guest (the server learns who plays when the page connects), the message shown once it has loaded. */
function reloadWith(text: string){ try { sessionStorage.setItem(FLASH,text); } catch { /* no storage */ } location.reload(); }

/** Shut the menu and the feedback card (a match begins: online.ts); feedback being written stays in its box. */
export function shutAccount(){ menu(false); $('fb').hidden=true; }

/** Asks the server who this is; `get` reads this browser's settings, `apply` puts saved ones in place. */
export async function setupAccount(get: () => Settings, apply: (s: Settings) => void, locked: () => void){
  getLocal=get;
  if (location.protocol!=='http:' && location.protocol!=='https:') return;
  let r: { enabled?: boolean; user?: Me | null };
  try { const res=await fetch('/api/me',{ credentials:'same-origin' }); if (!res.ok) return; r=await res.json(); } catch { return; }
  if (!r.enabled) return;
  enabled=true; me=r.user ?? null;
  if (!me) locked();   // (a guest: no fantasy flag or style, even one this browser kept)
  $('acct').hidden=false; $('privLink').hidden=false;
  render();

  const q=new URLSearchParams(location.search), login=q.get('login');
  if (login){ q.delete('login'); history.replaceState(null,'',location.pathname+(q.toString() ? `?${q}` : '')+location.hash); }
  if (login==='failed') toast('Discord login failed: try again');
  if (me){
    if (empty(me.settings)) settingsChanged();   // (a first login: this browser's settings become the account's)
    else apply(me.settings);
    if (login==='ok') toast(`Logged in as ${me.name}`);
  }

  $('acMe').onclick=e => { e.stopPropagation(); menu($('acMenu').hidden===true); };
  document.addEventListener('click',e => { if (!$('acMenu').hidden && !(e.target as HTMLElement).closest('#acMenu')) menu(false); });
  document.addEventListener('keydown',e => { if (e.key==='Escape'){ menu(false); if (!$('fb').hidden) feedback(false); } });
  $('acFeedback').onclick=() => feedback(true);
  $('fbCancel').onclick=() => feedback(false);
  $('fbSend').onclick=async () => {
    const t=$('fbText') as HTMLTextAreaElement, text=t.value.trim(); if (!text) return;
    const b=$('fbSend') as HTMLButtonElement; b.disabled=true;
    try {
      const res=await api('/api/feedback','POST',{ text });
      if (res.ok){ t.value=''; feedback(false); toast('Thanks! Your feedback was sent'); }
      else toast(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not send it: try again');
    } catch { toast('Could not send it: try again'); }
    b.disabled=false;
  };
  $('acLogout').onclick=async () => {
    menu(false);
    try { await api('/api/logout'); } catch { /* the cookie goes anyway at expiry */ }
    reloadWith('Logged out');
  };
  $('acDelete').onclick=async () => {
    menu(false);
    if (!confirm(tr('Delete your Ducat account?\n\nYour saved settings and feedback are deleted for good. This browser keeps its own settings.'))) return;
    try {
      const res=await api('/api/delete'); if (!res.ok) throw new Error();
      reloadWith('Your account was deleted');
    } catch { toast('Could not delete it: try again'); }
  };
}
