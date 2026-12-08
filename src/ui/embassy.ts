/* ---------- the embassy panel: click any kingdom's embassy ----------
   An embassy holds one treaty with one country, whose flag flies over it (sim/pacts.ts; since v162). On the player's own, the ✕ beside the
   treaty ends it and frees the embassy for another. Clicking one, the player's or another kingdom's, shows whom it
   serves and the relations between its kingdom and that country: war or a crisis, a trade agreement (with what each gets, for the
   player's own), a non-aggression pact and its time, an alliance, a federation and who leads it, ties lately cut, a faction traitor. On
   the player's own embassy: Diplomacy… (the treaties with that country) and Cut diplomatic ties (twice to be sure): every treaty between
   them ends lawfully, with no faction traitor, but a hostile act on them within a minute makes the player one. */
import { PLAYER, TW, PW, B_PART, B_EMBASSY, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W, pType, pOwner, pMain, pBurn, pEmb, pEmbT } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { atWar, inCrisis, crisisWait, napLeft, allied, risingOf } from '../sim/war';
import { tradeFor, leaderOf, traitorLeft, cutLeft, cutProblem, cancelProblem, TREATY_NAMES, T_FED } from '../sim/pacts';
import { flagCSS } from '../render/flags';
import { $ } from './dom';

const panel=$('embassy');
let at=-1, armed=false, last='';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
const secs = (t: number) => Math.ceil(t/10/GAME_SPEED);
const mmss = (t: number) => { const s=secs(t); return `${(s/60)|0}:${String(s%60).padStart(2,'0')}`; };
const GOODS=['wood','stone','copper'];

/** The main plot of the embassy standing on map tile t, or -1. */
export function embassyAt(t: number){
  if (t<0) return -1;
  let q=((t/TW|0)>>2)*PW+((t%TW)>>2);
  if (pType[q]===B_PART) q=pMain[q];
  return pType[q]===B_EMBASSY && pBurn[q]<=0 && pOwner[q] ? q : -1;
}
export function openEmbassy(q: number){ at=q; armed=false; last=''; panel.hidden=false; refreshEmbassy(); }
export function closeEmbassy(){ at=-1; armed=false; panel.hidden=true; }
export const embassyOpen = () => !panel.hidden;

/** What stands between kingdoms a and b, a line each: [text, mood]. */
export function relations(a: number, b: number): [string, string][] {
  const A=W.nations[a], B=W.nations[b], out: [string, string][]=[], nm=(o: number) => o===PLAYER ? 'You' : W.nations[o].name;
  const rise=risingOf(a,b); if (rise) out.push(['Independence war','bad']);
  if (atWar(a,b)) out.push(['At war','bad']);
  if (inCrisis(a,b)) out.push([`War in ${secs(crisisWait(a,b))} s`,'bad']);
  if (inCrisis(b,a)) out.push([`War in ${secs(crisisWait(b,a))} s`,'bad']);
  const t=tradeFor(a,b);
  if (t) out.push([`Trade · next in ${secs(t.left)} s`,'good']);
  const nap=napLeft(a,b); if (nap) out.push([`Pact · ${mmss(nap)}`,'good']);
  if (leaderOf(b)===a) out.push(['Protectorate','good']);
  else if (leaderOf(a)===b) out.push(['Overlord','good']);
  else if (allied(a,b)) out.push(['Allies','good']);
  for (const [x,y] of [[a,b],[b,a]]){ const c=cutLeft(x,y); if (c) out.push([`Ties cut · ${secs(c)} s truce`,'bad']); }
  for (const o of [a,b]){ const l=traitorLeft(o); if (l) out.push([`${nm(o)}: traitor · ${secs(l)} s`,'bad']); }
  if (!out.length) out.push(['No treaties','none']);
  return out;
}

export function refreshEmbassy(){
  if (panel.hidden) return;
  const q=at; if (q<0 || pType[q]!==B_EMBASSY || pBurn[q]>0 || !pOwner[q]){ closeEmbassy(); return; }
  const o=pOwner[q], O=W.nations[o], p=pEmb[q], P=p && W.nations[p]?.alive ? W.nations[p] : undefined, mine=o===PLAYER;
  $('emCrest').style.cssText=flagCSS(O.code);
  $('emName').textContent=mine ? 'Your embassy' : `${O.name}'s embassy`;
  const serves=P ? `<i class="bigflag" style="${flagCSS(P.code)}"></i><span>Serves <b>${esc(P.name)}</b>${p===PLAYER ? ' (you)' : ''}</span>` : `<span>Unassigned</span>`;
  const rel=P ? relations(o,p).map(([t,m]) => `<li class="${m}">${esc(t)}</li>`).join('') : '';
  const html=serves+'|'+rel;
  if (html!==last){ last=html; $('emServes').innerHTML=serves; $('emRel').innerHTML=rel; $('emRel').hidden=!P; }
  // the one treaty it holds (since v162), and on the player's own the ✕ that ends it
  const k=P ? pEmbT[q] : 0, slot=$('emSlot'), drop=$('emDrop') as HTMLButtonElement;
  slot.hidden=false; slot.classList.toggle('free',!k);
  const name=k ? (k===T_FED ? 'Federation (protectorate)' : TREATY_NAMES[k][0].toUpperCase()+TREATY_NAMES[k].slice(1)) : '';
  const txt=k ? `Holds: ${name}` : 'Free: holds no treaty';
  if ($('emSlotTxt').textContent!==txt) $('emSlotTxt').textContent=txt;
  const no=k && mine ? cancelProblem(PLAYER,p,k) : 'Nothing to end';
  drop.hidden=!mine || !k; drop.disabled=!!no; drop.title=no ?? 'End this treaty (frees the embassy)';
  const acts=$('emActs'), talk=$('emTalk') as HTMLButtonElement, cut=$('emCut') as HTMLButtonElement;
  acts.hidden=!mine;
  if (mine){
    talk.disabled=!P;
    const why=P ? cutProblem(PLAYER,p) : 'Unassigned', rise=!!P && leaderOf(PLAYER)===p;
    cut.disabled=!!why;
    cut.title=why ?? (rise ? 'Starts an independence war' : 'Ends all treaties');
    cut.textContent=rise ? (armed ? 'Sure? Rise up' : 'Declare independence') : armed && !why ? 'Sure? Cut ties' : 'Cut ties';
  }
  $('emNote').textContent = mine ? '' : `${O.name}'s relations with it.`;
}

export function setupEmbassy(talkTo: (o: number) => void){
  $('emClose').onclick=closeEmbassy;
  $('emDrop').onclick=()=>{ if (at<0) return; const p=pEmb[at], k=pEmbT[at]; if (!p || !k || cancelProblem(PLAYER,p,k)) return; queueCommand({ type:'treatyCancel', nation:PLAYER, target:p, kind:k }); };
  $('emTalk').onclick=()=>{ const p=at>=0 ? pEmb[at] : 0; if (!p) return; closeEmbassy(); talkTo(p); };
  $('emCut').onclick=()=>{
    const p=at>=0 ? pEmb[at] : 0; if (!p || cutProblem(PLAYER,p)) return;
    if (!armed){ armed=true; refreshEmbassy(); return; }
    queueCommand({ type:'cutTies', nation:PLAYER, target:p }); armed=false; closeEmbassy();
  };
}
