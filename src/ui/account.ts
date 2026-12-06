/* ---------- the player's account (since v146) ----------
   The title screen's top right corner: "Log in with Discord", or, logged in, his Discord name and avatar with a menu (feedback, privacy,
   log out, delete account). Logged in, his settings (kingdom name, flag, style) live on the server too: at login the saved ones are put
   in place (or, on a first login, this browser's are saved), and every change is saved. All of it only where the page comes from Ducat's
   server with accounts on (/api/me says so); elsewhere (a file, the preview on claude.ai, a dev server) the corner stays hidden. */
import { $ } from './dom';
import { toast } from './hud';

export interface Settings { name: string; flag: string; style: string }
interface Me { name: string; avatar: string; settings: Settings }

let me: Me | null = null;
let getLocal: () => Settings = () => ({ name:'', flag:'', style:'' });
let saveTimer = 0;

async function api(path: string, method='POST', body: unknown={}): Promise<Response>{
  return fetch(path,{ method, credentials:'same-origin', headers:{ 'content-type':'application/json' }, body: JSON.stringify(body) });
}
const empty = (s: Settings) => !s.name && !s.flag && !s.style;

/** A setting changed here: saved to the account a moment later (several changes at once go as one). */
export function settingsChanged(){
  if (!me) return;
  clearTimeout(saveTimer);
  saveTimer=window.setTimeout(() => { if (me) api('/api/settings','PUT',getLocal()).catch(() => {}); },600);
}

function render(){
  $('acLogin').hidden=!!me;
  $('acMe').hidden=!me;
  if (me){ ($('acAvatar') as HTMLImageElement).src=me.avatar; $('acName').textContent=me.name; }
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

/** Asks the server who this is; `get` reads this browser's settings, `apply` puts saved ones in place. */
export async function setupAccount(get: () => Settings, apply: (s: Settings) => void){
  getLocal=get;
  if (location.protocol!=='http:' && location.protocol!=='https:') return;
  let r: { enabled?: boolean; user?: Me | null };
  try { const res=await fetch('/api/me',{ credentials:'same-origin' }); if (!res.ok) return; r=await res.json(); } catch { return; }
  if (!r.enabled) return;
  me=r.user ?? null;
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
    me=null; render(); toast('Logged out');
  };
  $('acDelete').onclick=async () => {
    menu(false);
    if (!confirm('Delete your Ducat account?\n\nYour saved settings and feedback are deleted for good. This browser keeps its own settings.')) return;
    try {
      const res=await api('/api/delete'); if (!res.ok) throw new Error();
      me=null; render(); toast('Your account was deleted');
    } catch { toast('Could not delete it: try again'); }
  };
}
