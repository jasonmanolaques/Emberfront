/* ---------- the embassy panel: click any kingdom's embassy ----------
   An embassy serves one country, whose flag flies over it (sim/pacts.ts). Clicking one, the player's or another kingdom's, shows whom it
   serves and the relations between its kingdom and that country: war or a crisis, a trade agreement (with what each gets, for the
   player's own), a non-aggression pact and its time, an alliance, a federation and who leads it, ties lately cut, a faction traitor. On
   the player's own embassy: Diplomacy… (the treaties with that country) and Cut diplomatic ties (twice to be sure): every treaty between
   them ends lawfully, with no faction traitor, but a hostile act on them within a minute makes the player one. */
import { PLAYER, TW, PW, B_PART, B_EMBASSY, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W, pType, pOwner, pMain, pBurn, pEmb } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { atWar, inCrisis, crisisWait, napLeft, allied, risingOf } from '../sim/war';
import { tradeFor, leaderOf, traitorLeft, cutLeft, cutProblem, embassyFor } from '../sim/pacts';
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
  const rise=risingOf(a,b); if (rise) out.push([`${rise===a ? nm(a) : B.name} ${rise===PLAYER ? 'rise' : 'rises'} against ${rise===a ? B.name : nm(a)}: an independence war`,'bad']);
  if (atWar(a,b)) out.push([`${nm(a)} and ${B.name} are at war`,'bad']);
  if (inCrisis(a,b)) out.push([`${nm(a)} declared war on ${B.name}: the fighting starts in ${secs(crisisWait(a,b))} s`,'bad']);
  if (inCrisis(b,a)) out.push([`${B.name} declared war on ${nm(a)}: the fighting starts in ${secs(crisisWait(b,a))} s`,'bad']);
  const t=tradeFor(a,b);
  if (t) out.push([`Trade agreement: next exchange in ${secs(t.left)} s${a===PLAYER ? ` · you get ${t.get.map((k,g) => `${fmt(Math.floor(k))} ${GOODS[g]}`).join(', ')}; they get ${t.give.map((k,g) => `${fmt(Math.floor(k))} ${GOODS[g]}`).join(', ')}` : ''}`,'good']);
  const nap=napLeft(a,b); if (nap) out.push([`Non-aggression pact: ${mmss(nap)} left`,'good']);
  if (leaderOf(b)===a) out.push([`Federation: ${B.name} is ${a===PLAYER ? 'your' : A.name+'\'s'} protectorate (25% of its goods, 10% of its income)`,'good']);
  else if (leaderOf(a)===b) out.push([`Federation: ${nm(a)} ${a===PLAYER ? 'are' : 'is'} ${B.name}'s protectorate`,'good']);
  else if (allied(a,b)) out.push(['Allies: no wars on each other, and calls to arms','good']);
  for (const [x,y] of [[a,b],[b,a]]){ const c=cutLeft(x,y); if (c) out.push([`${nm(x)} cut ${x===PLAYER ? 'your' : 'its'} ties with ${y===PLAYER ? 'you' : W.nations[y].name}: a hostile act of ${x===PLAYER ? 'yours' : 'its'} on them in the next ${secs(c)} s makes ${x===PLAYER ? 'you' : 'it'} a faction traitor`,'bad']); }
  for (const o of [a,b]){ const l=traitorLeft(o); if (l) out.push([`${nm(o)} ${o===PLAYER ? 'are' : 'is'} a faction traitor for ${secs(l)} s more`,'bad']); }
  if (!out.length) out.push(['No treaties between them','none']);
  out.push([embassyFor(b,a)>=0 ? `${B.name} has an embassy for ${a===PLAYER ? 'you' : A.name}` : `${B.name} has no embassy for ${a===PLAYER ? 'you' : A.name}`,'none']);
  return out;
}

export function refreshEmbassy(){
  if (panel.hidden) return;
  const q=at; if (q<0 || pType[q]!==B_EMBASSY || pBurn[q]>0 || !pOwner[q]){ closeEmbassy(); return; }
  const o=pOwner[q], O=W.nations[o], p=pEmb[q], P=p && W.nations[p]?.alive ? W.nations[p] : undefined, mine=o===PLAYER;
  $('emCrest').style.cssText=flagCSS(O.code);
  $('emName').textContent=mine ? 'Your embassy' : `${O.name}'s embassy`;
  const serves=P ? `<i class="bigflag" style="${flagCSS(P.code)}"></i><span>Serves <b>${esc(P.name)}</b>${p===PLAYER ? ' (you)' : ''}</span>` : `<span>Serves no country yet: ${mine ? 'it will serve the next one you make a treaty with' : 'it will serve the next one they make a treaty with'}</span>`;
  const rel=P ? relations(o,p).map(([t,m]) => `<li class="${m}">${esc(t)}</li>`).join('') : '';
  const html=serves+'|'+rel;
  if (html!==last){ last=html; $('emServes').innerHTML=serves; $('emRel').innerHTML=rel; $('emRel').hidden=!P; }
  const acts=$('emActs'), talk=$('emTalk') as HTMLButtonElement, cut=$('emCut') as HTMLButtonElement;
  acts.hidden=!mine;
  if (mine){
    talk.disabled=!P;
    const why=P ? cutProblem(PLAYER,p) : 'It serves no country yet', rise=!!P && leaderOf(PLAYER)===p;
    cut.disabled=!!why;
    cut.title=why ?? (rise ? `You are ${P!.name}'s protectorate: cutting your ties is a rising, an independence war. White peace makes you their protectorate again; won, you are free` : `End every treaty with ${P!.name}, lawfully: no faction traitor. Act against them within a minute and you are one`);
    cut.textContent=rise ? (armed ? 'Sure? Rise: independence war' : 'Declare independence') : armed && !why ? 'Sure? Cut every tie' : 'Cut diplomatic ties';
  }
  $('emNote').textContent = mine ? (P ? 'One embassy serves one country; every treaty with it goes through this one.' : '') : `The relations between ${O.name} and the country its embassy serves.`;
}

export function setupEmbassy(talkTo: (o: number) => void){
  $('emClose').onclick=closeEmbassy;
  $('emTalk').onclick=()=>{ const p=at>=0 ? pEmb[at] : 0; if (!p) return; closeEmbassy(); talkTo(p); };
  $('emCut').onclick=()=>{
    const p=at>=0 ? pEmb[at] : 0; if (!p || cutProblem(PLAYER,p)) return;
    if (!armed){ armed=true; refreshEmbassy(); return; }
    queueCommand({ type:'cutTies', nation:PLAYER, target:p }); armed=false; closeEmbassy();
  };
}
