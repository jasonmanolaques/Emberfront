/* ---------- diplomacy: click another kingdom for its treaties, or to declare war on it; the war bar at the
   top: each crisis (a declaration of war, counting down to the fighting) and each war, with what each side
   occupies and the peace that can be made ---------- */
import { PLAYER, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W } from '../sim/state';
import { client } from '../client';
import { queueCommand } from '../sim/sim';
import { risingOf, P_INDEP, P_SUBJ, P_WHITE, allied, atWar, declareProblem, inCrisis, crisisWait, occupiedBy, goalsOpen, began, menAgainst, OFFER_TICKS, CRISIS_TICKS, P_GOALS } from '../sim/war';
import { RG } from '../sim/regions';
import { smallRules } from '../sim/modes';
import { grandPlate, inWorldWar } from './grand';
import { toast } from './hud';
import { flagCSS } from '../render/flags';
import { $, bottomOf, setHTML, forgetHTML, txt, tip, isPhone } from './dom';
import { refreshEmbassy, setupEmbassy, closeEmbassy } from './embassy';
import { coalLeadOf, joinersFor, treatyProblem, cancelProblem, tradeFor, leaderOf, traitorLeft, joinEnemy, callsTo, approvalsFor, T_TRADE, T_ALLY, T_FED, TREATY_NAMES, PROPOSAL_TICKS, CALL_TICKS, APPROVE_TICKS, TRAITOR_TICKS, TRADE_SHARE } from '../sim/pacts';

const panel=$('diplo'), wars=$('wars');
let target=0;
const nameOf = (id: number) => id===PLAYER ? 'You' : W.nations[id].name;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
const secs = (ticks: number) => Math.ceil(ticks/10/GAME_SPEED);

/** Opens diplomacy with kingdom o. */
export function openDiplomacy(o: number){
  const n=W.nations[o]; if (!n || !n.alive || o===PLAYER) return;
  target=o; panel.hidden=false;
  refreshDiplomacy();
}
export function closeDiplomacy(){ panel.hidden=true; target=0; $('dTreaties').hidden=true; }
export const diplomacyOpen = () => !panel.hidden;

/** Keeps the open panel in step with the match. */
export function refreshDiplomacy(){
  refreshWarPreview(); refreshEmbassy();
  if (panel.hidden) return;
  const me=W.nations[PLAYER], n=W.nations[target];
  if (!me || !n || !n.alive || !me.alive){ closeDiplomacy(); return; }
  $('dCrest').style.cssText=flagCSS(n.code);
  txt($('dName'),n.name);
  txt($('dStrength'),fmt(n.strength));
  txt($('dSoldiers'),String(n.soldiers));
  let regs=0; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===target) regs++;
  txt($('dLand'),`${regs} region${regs===1 ? '' : 's'}`);
  const ally=allied(PLAYER,target), war=atWar(PLAYER,target), border=W.contact[PLAYER*W.M+target]>0;
  const rel=$('dRel');
  rel.textContent = ally ? 'Your ally' : war ? 'At war with you' : inCrisis(PLAYER,target) ? 'War declared' : inCrisis(target,PLAYER) ? 'They declared war' : border ? 'Neutral · neighbour' : 'Neutral';
  rel.className='drel'+(ally?' ally':war?' war':'');
  rel.textContent+=leaderOf(target)===PLAYER ? ' · your protectorate' : leaderOf(PLAYER)===target ? ' · your federation leader' : '';
  if (traitorLeft(target)) rel.textContent+=' · faction traitor';
  refreshTreaties();
  const warBtn=$('dWar') as HTMLButtonElement, why=declareProblem(PLAYER,target), locked=smallRules();
  warBtn.textContent = '⚔ Declare war';
  warBtn.hidden=locked;   // (a 1v1 or 2v2 is one war from start to end: nothing to declare, since v199)
  warBtn.disabled=!!why; tip(warBtn,why ?? `War in ${secs(CRISIS_TICKS)} s`);
  txt($('dNote'),locked ? (war ? 'At war to the end: provinces you take are yours at once' : '') : why && why!=='You are already at war' ? why : '');
}

/* ---------- the war's preview: before war is declared, the strength of both sides, with the allies each may call ---------- */
let preview=0;
/** Opens the preview of a war on o: the player and the allies it would call, against o and the allies o would call (its protectorates surely,
    the others if they answer), with their strength, and each side's total, sure and at most. */
export function openWarPreview(o: number){
  if (!W.nations[o]?.alive || o===PLAYER) return;
  preview=o; $('warPrev').hidden=false; refreshWarPreview();
}
export function closeWarPreview(){ preview=0; $('warPrev').hidden=true; }
function refreshWarPreview(){
  if (!preview) return;
  const o=preview, me=W.nations[PLAYER], T=W.nations[o];
  if (!me?.alive || !T?.alive){ closeWarPreview(); return; }
  txt($('wpName'),T.name);
  const side=(cls: string, title: string, lead: number, joiners: { who: number; forced: boolean }[]) => {
    const L=W.nations[lead]; let sure=L.strength, most=L.strength;
    const row=(n: number, tag: string) => `<div class="wprow"><i class="flag" style="${flagCSS(W.nations[n].code)}"></i><span class="n">${esc(n===PLAYER ? 'You' : W.nations[n].name)}${tag ? ` <small>${tag}</small>` : ''}</span><span class="s">${fmt(W.nations[n].strength)}</span></div>`;
    let rows=row(lead,'');
    for (const j of joiners){ const s2=W.nations[j.who].strength; most+=s2; if (j.forced) sure+=s2; rows+=row(j.who,j.forced ? 'protectorate: will join' : 'ally: may join'); }
    return `<div class="wpside ${cls}"><h4>${title}</h4>${rows}<div class="wptot"><span>Total</span><span>${fmt(sure)}${most>sure ? ` <small>to ${fmt(most)}</small>` : ''}</span></div></div>`;
  };
  const ours=joinersFor(PLAYER,o), theirs=joinersFor(o,PLAYER);
  const html=side('us','Your side',PLAYER,ours)+side('them','Their side',o,theirs);
  setHTML($('wpGrid'),html);   // (since v189 by what was written last: the page's HTML read back every time before, and in Russian never the same)
  const why=declareProblem(PLAYER,o), many=theirs.length;
  txt($('wpNote'),why ?? (many ? `Up to ${many+1} against you · war in ${secs(CRISIS_TICKS)} s` : `War in ${secs(CRISIS_TICKS)} s`));
  ($('wpGo') as HTMLButtonElement).disabled=!!why;
}

/* ---------- the treaties: trade, an alliance (into a coalition), a federation ---------- */
const GOODS=['wood','stone','copper'];
const goods = (k: number[]) => k.map((v,g) => `${fmt(Math.floor(v))} ${GOODS[g]}`).join(' · ');
let lastTreaties='';
/** The alliance row's words (since v163 an alliance is a place in a coalition, and its leader invites). */
function allyText(o: number){
  const L=coalLeadOf(PLAYER), Lo=coalLeadOf(o);
  if (allied(PLAYER,o)) return L===PLAYER ? 'In your coalition: you lead it.' : L===o ? 'You are in their coalition: they lead it.' : `Both in ${esc(W.nations[L].name)}'s coalition.`;
  return L ? 'Invite them into your coalition.' : Lo ? 'They are in a coalition.' : 'Found a coalition: you lead it, and only you invite.';
}
function refreshTreaties(){
  const box=$('dTreaties'), btn=$('dAlly');
  btn.setAttribute('aria-expanded',String(!box.hidden));
  if (box.hidden) return;
  const o=target, N=W.nations[o];
  const row=(kind: number, on: boolean, title: string, text: string, extra='') => {
    const no=on ? cancelProblem(PLAYER,o,kind) : treatyProblem(PLAYER,o,kind);
    const act = on ? (no ? '' : `<button class="x tx" data-k="${kind}" data-act="cancel" aria-label="End the ${TREATY_NAMES[kind]}" title="End the ${TREATY_NAMES[kind]}">✕</button>`)
      : `<button class="tbtn" data-k="${kind}" data-act="propose" ${no ? `disabled title="${esc(no)}"` : `title="Propose a ${TREATY_NAMES[kind]} to ${esc(N.name)}"`}>Propose</button>`;
    return `<div class="treaty${on ? ' on' : ''}"><h4>${title}</h4>${act}<p>${!on && no ? `<i>${esc(no)}</i>` : text}</p>${extra}</div>`;
  };
  const t=tradeFor(PLAYER,o), ally=allied(PLAYER,o), mine=leaderOf(o)===PLAYER, theirs=leaderOf(PLAYER)===o;
  const pct=Math.round(TRADE_SHARE*100);
  const html=[
    row(T_TRADE,!!t,'Trade agreement', t ? `Next exchange in ${secs(t.left)} s.` : `${pct}% of each other's goods every 60 s.`,
      t ? `<div class="tgoods"><span>You get</span><b>${goods(t.get)}</b><span>They get</span><b>${goods(t.give)}</b></div>` : ''),
    row(T_ALLY,ally && !mine && !theirs,'Alliance', allyText(o),
      !ally && !treatyProblem(PLAYER,o,T_ALLY) ? `<input id="dCoalName" class="cname" maxlength="28" placeholder="Coalition name (optional)" aria-label="Coalition name">` : ''),
    row(T_FED,mine || theirs,'Federation', mine ? 'Your protectorate: pays you 25% goods, 10% ducats.'
      : theirs ? 'You are their protectorate.'
      : 'They pay you 25% goods, 10% ducats.'),
  ].join('');
  if (html!==lastTreaties){
    // (the coalition name being typed survives the panel being drawn again: since v125)
    const was=$('dCoalName') as HTMLInputElement | null, val=was?.value ?? '', focus=!!was && document.activeElement===was, at=was?.selectionStart ?? null;
    lastTreaties=html; box.innerHTML=html;
    const now=$('dCoalName') as HTMLInputElement | null;
    if (now && val){ now.value=val; } if (now && focus){ now.focus(); if (at!==null) now.setSelectionRange(at,at); }
  }
}

/* ---------- who takes part in a crisis (since v163) ---------- */
/** Both sides of the crisis of a with d, the player's first: each kingdom with its flag and a mark (✓ joined, ✗ declined, … still to answer),
    and each side's combined strength (the pending ones apart). */
function crisisSides(a: number, d: number){
  const M=W.M;
  const side=(s: number) => {
    const list: [number, string][]=[[s,'lead']];
    for (const j of W.joins) if (j.a===a && j.d===d && j.side===s && !list.some(x => x[0]===j.who)) list.push([j.who,'ok']);
    for (const c of W.calls) if (c.a===a && c.d===d && c.from===s && !list.some(x => x[0]===c.to)) list.push([c.to,'wait']);
    for (const x of W.declines) if (x.a===a && x.d===d && x.side===s && !list.some(y => y[0]===x.who)) list.push([x.who,'no']);
    const alive=list.filter(([o]) => W.nations[o]?.alive);
    let str=0, pend=0; for (const [o,k] of alive){ const v=W.nations[o].strength; if (k==='lead' || k==='ok') str+=v; else if (k==='wait') pend+=v; }
    return { alive, str, pend };
  };
  const mark: Record<string, string>={ lead:'', ok:'<b class="cs ok" title="Joined">✓</b>', no:'<b class="cs no" title="Declined">✗</b>', wait:'<b class="cs wait" title="Still to answer">…</b>' };
  const col=(title: string, x: ReturnType<typeof side>) => `<div class="cside"><div class="ch">${title}<span>≈ ${fmt(Math.round(x.str))}${x.pend ? ` <em>+${fmt(Math.round(x.pend))}?</em>` : ''}</span></div>${x.alive.map(([o,k]) =>
    `<div class="cm${k==='no' ? ' gone' : ''}"><i class="flag" style="${flagCSS(W.nations[o].code)}"></i><span class="cn">${esc(o===PLAYER ? 'You' : W.nations[o].name)}</span>${mark[k]}</div>`).join('')}</div>`;
  const mineA=a===PLAYER || W.joins.some(j => j.who===PLAYER && j.a===a && j.d===d && j.side===a) || W.calls.some(c => c.to===PLAYER && c.a===a && c.d===d && c.from===a);
  const A=side(a), D=side(d);
  void M;
  return `<div class="coal ccrisis">${mineA ? col('Your side',A)+col('Their side',D) : col('Your side',D)+col('Their side',A)}</div>`;
}

/* ---------- the war bar: one chip per crisis or war ---------- */
interface Row { o: number; a: number; d: number; war: boolean; crisis: boolean; theyOffer: boolean; iOffer: boolean; theyGoals: boolean; myGoals: boolean; }
/** One row a crisis or war of the player's (the most urgent first: crises declared on it, then wars, then its own declarations). */
function rows(){
  const M=W.M, out: Row[]=[];
  for (let o=1;o<M;o++){
    if (o===PLAYER || !W.nations[o].alive) continue;
    const war=!!W.wars[PLAYER*M+o];
    let a=0, d=0;
    if (war){ if (began(PLAYER,o)){ a=PLAYER; d=o; } else { a=o; d=PLAYER; } }
    else if (inCrisis(PLAYER,o)){ a=PLAYER; d=o; }
    else if (inCrisis(o,PLAYER)){ a=o; d=PLAYER; }
    else continue;
    const at=W.offers[o*M+PLAYER];
    out.push({ o, a, d, war, crisis:!war, theyOffer:!!at && W.tickN-at<=OFFER_TICKS, iOffer:!!W.offers[PLAYER*M+o], theyGoals:W.offerKind[o*M+PLAYER]===P_GOALS, myGoals:W.offerKind[PLAYER*M+o]===P_GOALS });
  }
  const rank=(f: Row) => f.crisis && f.d===PLAYER ? 0 : f.war ? 1 : 2;
  return out.sort((p,q) => rank(p)-rank(q) || p.o-q.o);
}
let lastChips='';
const dismissed=new Set<number>();
const unfolded=new Set<number>();   // (the plates opened on a phone, by their first enemy: there each is a line until tapped; since v194)
/** The window's width, kept from its resize events (since v187: read every frame, which on a phone lays the page out first). */
let viewW=typeof innerWidth==='number' ? innerWidth : 0;
if (typeof addEventListener==='function') addEventListener('resize',() => { viewW=innerWidth; });
export function updateWarChips(){
  const all=rows();
  for (const o of [...dismissed]) if (!all.some(f => f.o===o)) dismissed.delete(o);
  for (const o of [...unfolded]) if (!all.some(f => f.o===o)) unfolded.delete(o);
  const b=(o: number, act: string, label: string, title: string, cls='') => `<button class="fword ${cls}" data-o="${o}" data-act="${act}" title="${esc(title)}">${label}</button>`;
  const x=(o: number) => `<button class="x fclose" data-o="${o}" aria-label="Close this bar" title="Close">×</button>`;
  const shown=all.filter(f => !dismissed.has(f.o) && !inWorldWar(f.o));   // (the world war's wars: one plate of their own, since v200)
  const crises=shown.filter(f => f.crisis).map(f => {
    const N=W.nations[f.o], flag=`<i class="bigflag" style="${flagCSS(N.code)}"></i>`;
    // a crisis: who, a big flag, and the time left before the fighting, as a bar
    const left=crisisWait(f.a,f.d), pct=Math.max(0,Math.min(100,left/CRISIS_TICKS*100)), mine=f.a===PLAYER;
    const rising=risingOf(f.a,f.d);
    const head=rising ? (mine ? `You rise against <b>${esc(N.name)}</b>` : `<b>${esc(N.name)}</b> rises against you!`)
      : mine ? `You declared war on <b>${esc(N.name)}</b>` : `<b>${esc(N.name)}</b> declares war on you!`;
    const sub=crisisSides(f.a,f.d);
    const acts=mine ? b(f.o,'calm','Take it back','Call off the war') : '';
    return `<div class="front crisis${mine ? '' : ' threat'}${unfolded.has(f.o) ? ' unf' : ''}" data-o="${f.o}"><div class="cbox">${flag}<div class="ctext"><div class="chead">${head}</div><div class="csub">Prepare your armies.</div></div><div class="ctime"><span class="cnum">${secs(left)}</span><span class="cunit">s to war</span></div>${x(f.o)}</div><div class="cbar"><i style="transform:scaleX(${(pct/100).toFixed(3)})"></i></div>${sub}${acts ? `<div class="fwords">${acts}</div>` : ''}</div>`;
  });
  // the wars, one plate a quarrel: everyone in it once, with their dead; then each enemy the player fights in it, with its peace
  const groups=new Map<string, { us: number[]; them: number[]; rows: Row[] }>();
  for (const f of shown){ if (!f.war) continue; const c=coalitions(f.o); let g=groups.get(c.key); if (!g){ g={ us:c.us, them:c.them, rows:[] }; groups.set(c.key,g); } g.rows.push(f); }
  const M=W.M, deadOf=(m: number, foes: number[]) => { let k=0; for (const e of foes) k+=W.kills[e*M+m] ?? 0; return k; };
  const keep=(regs: number[]) => regs.filter(r => W.rLegal[r]).length;
  const sum=(regs: number[]) => { const k=keep(regs), cut=regs.length-k; return `${regs.length}${cut ? ` (${cut} cut off)` : ''}`; };
  const plates=[...groups.values()].map(g => {
    const side=(title: string, list: number[], foes: number[]) => { const total=list.reduce((t,m) => t+deadOf(m,foes),0);
      return `<div class="cside"><div class="ch">${title}<span>${total} dead</span></div>${list.map(m => `<div class="cm"><i class="flag" style="${flagCSS(W.nations[m].code)}"></i><span class="cn">${esc(m===PLAYER ? 'You' : W.nations[m].name)}</span><span class="cd">${deadOf(m,foes)} dead</span></div>`).join('')}</div>`; };
    const lead=W.nations[g.them[0]], names=g.them.map(o => esc(W.nations[o].name)).join(', ');
    const fronts=g.rows.map(f => {
      const N=W.nations[f.o], mine=occupiedBy(PLAYER,f.o), theirs=occupiedBy(f.o,PLAYER);
      const goals=`keep what you hold (you ${keep(mine)}, they ${keep(theirs)})`;
      const rising=risingOf(PLAYER,f.o), iRise=rising===PLAYER, theyKind=W.offerKind[f.o*M+PLAYER];
      let acts: string;
      if (rising){   // an independence war: its own terms
        const indep=`Freedom, and keep what you hold`, subj=`They stay your protectorate; you keep ${keep(mine)}`;
        const offer=f.theyOffer ? (theyKind===P_INDEP ? b(f.o,'peace','Accept: grant independence',`They go free`,'go')
          : theyKind===P_SUBJ ? b(f.o,'peace','Accept: submit',`You submit; they keep ${keep(theirs)}`,'go')
          : b(f.o,'peace','Accept: white peace',iRise ? 'Back as it was' : 'Back as it was','go')) : '';
        const offered=f.iOffer ? `<button class="fword" disabled>${W.offerKind[PLAYER*M+f.o]===P_WHITE ? 'White peace offered…' : iRise ? 'Independence demanded…' : 'Subjugation demanded…'}</button>` : '';
        acts=offer+(offered || (iRise ? b(f.o,'goals','Demand independence',indep) : b(f.o,'goals','Subjugate',subj))
          +b(f.o,'white','White peace',iRise ? 'Back as it was' : 'Back as it was'));
      } else {
        const offer=f.theyOffer ? (f.theyGoals ? b(f.o,'peace','Accept: war goals',`Peace: ${goals}`,'go') : b(f.o,'peace','Accept: white peace','Peace, borders as before','go')) : '';
        const offered=f.iOffer ? `<button class="fword" disabled>${f.myGoals ? 'War goals demanded…' : 'White peace offered…'}</button>` : '';
        const open=goalsOpen(PLAYER,f.o), demand=open ? b(f.o,'goals','Demand war goals',`Peace with ${N.name}: ${goals}`) : `<button class="fword" disabled title="Occupy something first">Demand war goals</button>`;
        acts=offer+(offered || (demand+b(f.o,'white','White peace','Peace, borders as before')));
      }
      if (smallRules()){   // (a 1v1 or 2v2: no peace, nothing occupied; what is taken is kept at once. The regions each side has: since v199)
        let a=0, z=0; for (let r=1;r<RG.n;r++){ if (W.rOwner[r]===PLAYER) a++; else if (W.rOwner[r]===f.o) z++; }
        return `<div class="wfront"><span class="wfl"><i class="flag" style="${flagCSS(N.code)}"></i><span class="wn">${esc(N.name)}</span> · regions ${a} : ${z}</span></div>`;
      }
      return `<div class="wfront"><span class="wfl"><i class="flag" style="${flagCSS(N.code)}"></i><span class="wn">${esc(N.name)}</span> · held ${sum(mine)} : ${sum(theirs)}</span><div class="fwords">${acts}</div></div>`;
    }).join('');
    const offerAny=g.rows.some(f => f.theyOffer);
    const title=g.rows.some(f => risingOf(PLAYER,f.o)) ? 'Independence war with' : 'War with';
    return `<div class="front war${unfolded.has(g.rows[0].o) ? ' unf' : ''}" data-o="${g.rows[0].o}"><div class="fhead"><span class="chip war${offerAny ? ' offer' : ''}"><i class="bigflag" style="${flagCSS(lead.code)}"></i><span>${title} <span class="wn">${names}</span></span></span><button class="x fclose" data-os="${g.rows.map(f => f.o).join(',')}" aria-label="Close this bar" title="Close">×</button></div><div class="coal">${side('Your side',g.us,g.them)}${side('Their side',g.them,g.us)}</div>${fronts}</div>`;
  });
  const html=grandPlate()+crises.join('')+plates.join('');
  // (the bar stands on the left under the kingdom card, down to the log: it scrolls when it is long)
  const me=$('me'); if (!me.hidden && viewW>1100 && !isPhone()){ const top=bottomOf(me)+12; wars.style.top=top+'px'; wars.style.maxHeight=`calc(100% - ${top+190}px)`; } else { wars.style.top=''; wars.style.maxHeight=''; }
  const all2=asks()+html;
  if (all2!==lastChips){ lastChips=all2; setHTML(wars,all2); }
}
/** The two coalitions of the player's war with o, each its leader first and then those who joined it, one under another: the quarrel is the one
    the player joined against o, or o joined against the player, or their own. */
function coalitions(o: number): { key: string; us: number[]; them: number[] } {
  let qa: number, qd: number, mySide: number;
  const j=W.joins.find(j => j.who===PLAYER && joinEnemy(j)===o), k=W.joins.find(j => j.who===o && joinEnemy(j)===PLAYER);
  if (j){ qa=j.a; qd=j.d; mySide=j.side; }
  else if (k){ qa=k.a; qd=k.d; mySide=k.side===k.a ? k.d : k.a; }
  else { qa=began(PLAYER,o) ? PLAYER : o; qd=qa===PLAYER ? o : PLAYER; mySide=PLAYER; }
  const other=mySide===qa ? qd : qa;
  const members=(lead: number) => { const out=[lead]; for (const x of W.joins) if (x.a===qa && x.d===qd && x.side===lead && W.nations[x.who]?.alive && !out.includes(x.who)) out.push(x.who); return out; };
  const us=members(mySide), them=members(other);
  if (!us.includes(PLAYER)) us.splice(1,0,PLAYER);   // (the player, in its ally's quarrel: under the ally it joined)
  return { key:`${qa}-${qd}`, us, them };
}
/** What waits on the player's word, over the war bar: treaties proposed to it, calls to arms, its protectorates' claims; the crises it joined
    (its own claims laid there); and its time as a faction traitor. */
function asks(){
  const M=W.M, now=W.tickN, out: string[]=[];
  const chip=(cls: string, flag: string, line: string, acts: string) => `<div class="front"><div class="fhead"><span class="chip war ${cls}"><i class="flag" style="${flagCSS(flag)}"></i>${line}</span></div><div class="fwords">${acts}</div></div>`;
  const b=(act: string, label: string, data: string, title: string, cls='') => `<button class="fword ${cls}" data-act="${act}" ${data} title="${esc(title)}">${label}</button>`;
  const tl=traitorLeft(PLAYER);
  if (tl) out.push(chip('traitor',W.nations[PLAYER].code,`Traitor · ${secs(tl)} s`,''));
  for (const p of W.proposals){
    if (p.to!==PLAYER || !W.nations[p.from]?.alive) continue;
    const n=esc(W.nations[p.from].name), left=secs(PROPOSAL_TICKS-(now-p.at));
    const what = p.kind===T_FED ? `${n} offers to protect you`
      : p.kind===T_TRADE ? `${n}: trade`
      : W.coalLead[p.from]===p.from ? `${n} invites you into its coalition` : `${n}: alliance`;
    const d=`data-o="${p.from}" data-k="${p.kind}"`;
    out.push(chip('ask',W.nations[p.from].code,`${what} · ${left} s`,b('taccept','Accept',d,'Accept the treaty','go')+b('tdecline','Decline',d,'Decline it')));
  }
  for (const c of callsTo(PLAYER)){
    const from=esc(W.nations[c.from].name), enemy=c.defend ? c.a : c.d, left=secs(CALL_TICKS-(now-c.at));
    const line=c.defend ? `${from} needs help vs ${esc(W.nations[c.a].name)} · ${left} s`
      : `${from} calls you vs ${esc(W.nations[c.d].name)} · ${left} s`;
    const d=`data-a="${c.a}" data-d="${c.d}"`;
    out.push(chip(c.defend ? 'threat' : 'ask',W.nations[c.from].code,line,b('join','Join the war',d,`War with ${W.nations[enemy].name}`,'go')+b('nojoin','Decline',d,c.defend ? 'You become a traitor' : 'Stay out of it')));
  }
  for (const q of approvalsFor(PLAYER)){
    const p=esc(W.nations[q.p].name), left=secs(APPROVE_TICKS-(now-q.at));
    const d=`data-o="${q.p}"`;
    out.push(chip('ask',W.nations[q.p].code,`${p} wants war on ${esc(W.nations[q.d].name)} · ${left} s`,b('approve','Approve',d,'Allow the war','go')+b('noapprove','Refuse',d,'No war for it')));
  }
  for (const j of W.joins){
    if (j.who!==PLAYER || !inCrisis(j.a,j.d)) continue;
    const e=joinEnemy(j);
    out.push(chip('',W.nations[j.side].code,`With ${esc(W.nations[j.side].name)} vs ${esc(W.nations[e].name)} · ${secs(crisisWait(j.a,j.d))} s`,''));
  }
  void M;
  return out.join('');
}
export function closePop(){}
/** (The fallen are counted by the simulation: W.kills.) */
export function noteDeath(_id: number, _o: number, _kind: number){}
export function setupDiplomacy(){
  setupEmbassy(openDiplomacy);
  $('dClose').onclick=closeDiplomacy;
  $('dAlly').onclick=()=>{ const box=$('dTreaties'); box.hidden=!box.hidden; lastTreaties=''; refreshTreaties(); };
  $('dTreaties').addEventListener('click',e=>{
    const b=(e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null; if (!b || b.disabled || !target) return;
    const kind=+b.dataset.k!;
    if (b.dataset.act==='propose'){
      const nm=kind===T_ALLY ? (($('dCoalName') as HTMLInputElement | null)?.value ?? '').trim() : '';
      queueCommand({ type:'treaty', nation:PLAYER, target, kind, ...(nm ? { name:nm } : {}) });
    }
    else queueCommand({ type:'treatyCancel', nation:PLAYER, target, kind });
    b.disabled=true; lastTreaties='';
  });
  $('dWar').onclick=()=>{ if (!target) return; const o=target; closeDiplomacy(); openWarPreview(o); };
  $('wpGo').onclick=()=>{ if (preview && !declareProblem(PLAYER,preview)) queueCommand({ type:'declare', nation:PLAYER, target:preview }); closeWarPreview(); };
  $('wpCancel').onclick=closeWarPreview; $('wpClose').onclick=closeWarPreview;
  wars.addEventListener('click',e=>{
    const x=(e.target as HTMLElement).closest('button.fclose') as HTMLButtonElement | null;
    if (x){ for (const o of (x.dataset.os ?? x.dataset.o!).split(',')) dismissed.add(+o); lastChips='\0'; forgetHTML(wars); updateWarChips(); return; }
    // (on a phone a plate is one line, its head: a tap on it opens the plate, or folds it again)
    const fold=isPhone() && !(e.target as HTMLElement).closest('button') ? (e.target as HTMLElement).closest('.front.war > .fhead, .front.crisis > .cbox') : null;
    if (fold){ const o=+(fold.parentElement as HTMLElement).dataset.o!; if (unfolded.has(o)) unfolded.delete(o); else unfolded.add(o); lastChips='\0'; forgetHTML(wars); updateWarChips(); return; }
    const b=(e.target as HTMLElement).closest('button.fword') as HTMLButtonElement | null; if (!b || b.disabled) return;
    const o=+b.dataset.o!, act=b.dataset.act;
    if (act==='taccept' || act==='tdecline') queueCommand({ type:'treatyAnswer', nation:PLAYER, target:o, kind:+b.dataset.k!, accept:act==='taccept' });
    else if (act==='join' || act==='nojoin') queueCommand({ type:'call', nation:PLAYER, a:+b.dataset.a!, d:+b.dataset.d!, accept:act==='join' });
    else if (act==='approve' || act==='noapprove') queueCommand({ type:'approve', nation:PLAYER, target:o, accept:act==='approve' });
    else if (act==='calm') queueCommand({ type:'deescalate', nation:PLAYER, target:o });
    else if (act==='peace') queueCommand({ type:'peace', nation:PLAYER, target:o });
    else if (act==='white') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'white' });
    else if (act==='goals') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'goals' });
    lastChips='\0'; forgetHTML(wars); b.disabled=true;   // (made again from its HTML at the next look, the button with it: as it says, not as clicked)
  });
}
export function resetDiplomacy(){ dismissed.clear(); unfolded.clear(); closeDiplomacy(); closeWarPreview(); closeEmbassy(); forgetHTML(wars); wars.innerHTML=''; lastChips=''; }
