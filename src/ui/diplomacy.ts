/* ---------- diplomacy: click another kingdom for its treaties, or to declare war on it; the war bar at the
   top: each crisis (a declaration of war, counting down to the fighting) and each war, with what each side
   occupies and the peace that can be made ---------- */
import { PLAYER, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W } from '../sim/state';
import { client } from '../client';
import { queueCommand } from '../sim/sim';
import { risingOf, P_INDEP, P_SUBJ, P_WHITE, allied, atWar, napLeft, declareProblem, inCrisis, crisisWait, occupiedBy, goalsOpen, began, menAgainst, OFFER_TICKS, CRISIS_TICKS, P_GOALS } from '../sim/war';
import { RG } from '../sim/regions';
import { toast } from './hud';
import { flagCSS } from '../render/flags';
import { $ } from './dom';
import { refreshEmbassy, setupEmbassy, closeEmbassy } from './embassy';
import { joinersFor, treatyProblem, cancelProblem, tradeFor, leaderOf, traitorLeft, joinEnemy, callsTo, approvalsFor, T_TRADE, T_NAP, T_ALLY, T_FED, TREATY_NAMES, PROPOSAL_TICKS, CALL_TICKS, APPROVE_TICKS, TRAITOR_TICKS, TRADE_SHARE } from '../sim/pacts';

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
  $('dName').textContent=n.name;
  $('dStrength').textContent=fmt(n.strength);
  $('dSoldiers').textContent=String(n.soldiers);
  let regs=0; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===target) regs++;
  $('dLand').textContent=`${regs} region${regs===1 ? '' : 's'}`;
  const ally=allied(PLAYER,target), war=atWar(PLAYER,target), border=W.contact[PLAYER*W.M+target]>0;
  const rel=$('dRel');
  rel.textContent = ally ? 'Your ally' : war ? 'At war with you' : inCrisis(PLAYER,target) ? 'You have declared war on them' : inCrisis(target,PLAYER) ? 'They have declared war on you' : border ? 'Neutral · shares a border with you' : 'Neutral · no shared border';
  rel.className='drel'+(ally?' ally':war?' war':'');
  rel.textContent+=leaderOf(target)===PLAYER ? ' · your protectorate' : leaderOf(PLAYER)===target ? ' · your federation leader' : '';
  if (traitorLeft(target)) rel.textContent+=' · faction traitor';
  refreshTreaties();
  const warBtn=$('dWar') as HTMLButtonElement, why=declareProblem(PLAYER,target);
  warBtn.textContent = '⚔ Declare war';
  warBtn.disabled=!!why; warBtn.title=why ?? `Declare war on ${n.name}: ${secs(CRISIS_TICKS)} s to make ready, then any of their regions may be attacked (and yours by them)`;
  $('dNote').textContent = why && why!=='You are already at war' ? why : '';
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
  $('wpName').textContent=T.name;
  const side=(cls: string, title: string, lead: number, joiners: { who: number; forced: boolean }[]) => {
    const L=W.nations[lead]; let sure=L.strength, most=L.strength;
    const row=(n: number, tag: string) => `<div class="wprow"><i class="flag" style="${flagCSS(W.nations[n].code)}"></i><span class="n">${esc(n===PLAYER ? 'You' : W.nations[n].name)}${tag ? ` <small>${tag}</small>` : ''}</span><span class="s">${fmt(W.nations[n].strength)}</span></div>`;
    let rows=row(lead,'');
    for (const j of joiners){ const s2=W.nations[j.who].strength; most+=s2; if (j.forced) sure+=s2; rows+=row(j.who,j.forced ? 'protectorate: will join' : 'ally: may join'); }
    return `<div class="wpside ${cls}"><h4>${title}</h4>${rows}<div class="wptot"><span>Total</span><span>${fmt(sure)}${most>sure ? ` <small>to ${fmt(most)}</small>` : ''}</span></div></div>`;
  };
  const ours=joinersFor(PLAYER,o), theirs=joinersFor(o,PLAYER);
  const html=side('us','Your side',PLAYER,ours)+side('them','Their side',o,theirs);
  if ($('wpGrid').innerHTML!==html) $('wpGrid').innerHTML=html;
  const why=declareProblem(PLAYER,o), many=theirs.length;
  $('wpNote').textContent = why ?? (many ? `Up to ${many+1} kingdoms against you. War in ${secs(CRISIS_TICKS)} s.` : `No allies on their side. War in ${secs(CRISIS_TICKS)} s.`);
  ($('wpGo') as HTMLButtonElement).disabled=!!why;
}

/* ---------- the treaties: trade, a non-aggression pact, an alliance, a federation ---------- */
const GOODS=['wood','stone','copper'];
const goods = (k: number[]) => k.map((v,g) => `${fmt(Math.floor(v))} ${GOODS[g]}`).join(' · ');
const mmss = (ticks: number) => { const t=secs(ticks); return `${(t/60)|0}:${String(t%60).padStart(2,'0')}`; };
let lastTreaties='';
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
  const t=tradeFor(PLAYER,o), nap=napLeft(PLAYER,o), ally=allied(PLAYER,o), mine=leaderOf(o)===PLAYER, theirs=leaderOf(PLAYER)===o;
  const pct=Math.round(TRADE_SHARE*100);
  const html=[
    row(T_TRADE,!!t,'Trade agreement', t ? `Next exchange in ${secs(t.left)} s.` : `Each gets ${pct}% of the other's goods every 60 s.`,
      t ? `<div class="tgoods"><span>You get</span><b>${goods(t.get)}</b><span>They get</span><b>${goods(t.give)}</b></div>` : ''),
    row(T_NAP,!!nap,'Non-aggression pact', nap ? `${mmss(nap)} left.` : 'No war on each other for 3 min.'),
    row(T_ALLY,ally && !mine && !theirs,'Alliance', 'No wars on each other. Calls to arms: refusing to defend makes a traitor.',
      !ally && !treatyProblem(PLAYER,o,T_ALLY) ? `<input id="dCoalName" class="cname" maxlength="28" placeholder="Coalition name (optional)" aria-label="Name of the coalition this alliance founds" title="Shown on the overview map's board. Left empty: ${esc(W.nations[PLAYER].name)}–${esc(N.name)} Coalition">` : ''),
    row(T_FED,mine || theirs,'Federation', mine ? 'Your protectorate: 25% of its goods, 10% of its income. Defend it.'
      : theirs ? 'You are their protectorate. Cut ties at your embassy to rise.'
      : 'You lead, they pay: 25% goods, 10% income. Only the desperate accept.'),
  ].join('');
  if (html!==lastTreaties){
    // (the coalition name being typed survives the panel being drawn again: since v125)
    const was=$('dCoalName') as HTMLInputElement | null, val=was?.value ?? '', focus=!!was && document.activeElement===was, at=was?.selectionStart ?? null;
    lastTreaties=html; box.innerHTML=html;
    const now=$('dCoalName') as HTMLInputElement | null;
    if (now && val){ now.value=val; } if (now && focus){ now.focus(); if (at!==null) now.setSelectionRange(at,at); }
  }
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
export function updateWarChips(){
  const all=rows();
  for (const o of [...dismissed]) if (!all.some(f => f.o===o)) dismissed.delete(o);
  const b=(o: number, act: string, label: string, title: string, cls='') => `<button class="fword ${cls}" data-o="${o}" data-act="${act}" title="${esc(title)}">${label}</button>`;
  const x=(o: number) => `<button class="x fclose" data-o="${o}" aria-label="Close this bar" title="Close this bar (it comes back with the next war or crisis)">×</button>`;
  const shown=all.filter(f => !dismissed.has(f.o));
  const crises=shown.filter(f => f.crisis).map(f => {
    const N=W.nations[f.o], flag=`<i class="bigflag" style="${flagCSS(N.code)}"></i>`;
    // a crisis: who, a big flag, and the time left before the fighting, as a bar
    const left=crisisWait(f.a,f.d), pct=Math.max(0,Math.min(100,left/CRISIS_TICKS*100)), mine=f.a===PLAYER;
    const rising=risingOf(f.a,f.d);
    const head=rising ? (mine ? `You rise against <b>${esc(N.name)}</b>: an independence war` : `<b>${esc(N.name)}</b> rises against you for its independence!`)
      : mine ? `You declared war on <b>${esc(N.name)}</b>` : `<b>${esc(N.name)}</b> declares war on you!`;
    const sub=mine ? 'Station your armies on the border.' : 'Station your armies on your border.';
    const acts=mine ? b(f.o,'calm','Take it back','Call the war off before it starts') : '';
    return `<div class="front crisis${mine ? '' : ' threat'}" data-o="${f.o}"><div class="cbox">${flag}<div class="ctext"><div class="chead">${head}</div><div class="csub">${sub}</div></div><div class="ctime"><span class="cnum">${secs(left)}</span><span class="cunit">s to war</span></div>${x(f.o)}</div><div class="cbar"><i style="width:${pct.toFixed(1)}%"></i></div>${acts ? `<div class="fwords">${acts}</div>` : ''}</div>`;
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
      const goals=`each side gets the regions it occupies (you ${keep(mine)}, they ${keep(theirs)}); those cut off go back`;
      const rising=risingOf(PLAYER,f.o), iRise=rising===PLAYER, theyKind=W.offerKind[f.o*M+PLAYER];
      let acts: string;
      if (rising){   // an independence war: its own terms
        const indep=`Independence: you are free, and each side gets the regions it occupies (you ${keep(mine)}, they ${keep(theirs)})`, subj=`Subjugation: they stay your protectorate, and you keep the ${keep(mine)} regions of theirs you occupy; what they occupy of yours comes back`;
        const offer=f.theyOffer ? (theyKind===P_INDEP ? b(f.o,'peace','Accept: grant independence',`They demand it: they are free, and each side gets the regions it occupies (you ${keep(mine)}, they ${keep(theirs)})`,'go')
          : theyKind===P_SUBJ ? b(f.o,'peace','Accept: submit',`Their ultimatum: you stay their protectorate, they keep the ${keep(theirs)} regions of yours they occupy, and what you occupy of theirs goes back`,'go')
          : b(f.o,'peace','Accept: white peace',iRise ? 'The rising fails: you are their protectorate again, the borders as they were' : 'The rising fails: they are your protectorate again, the borders as they were','go')) : '';
        const offered=f.iOffer ? `<button class="fword" disabled>${W.offerKind[PLAYER*M+f.o]===P_WHITE ? 'White peace offered…' : iRise ? 'Independence demanded…' : 'Subjugation demanded…'}</button>` : '';
        acts=offer+(offered || (iRise ? b(f.o,'goals','Demand independence',indep) : b(f.o,'goals','Subjugate',subj))
          +b(f.o,'white','White peace',iRise ? 'Give up the rising: you are their protectorate again, the borders as they were' : 'End it as it was: they are your protectorate again, the borders as they were'));
      } else {
        const offer=f.theyOffer ? (f.theyGoals ? b(f.o,'peace','Accept: war goals',`Peace: ${goals}`,'go') : b(f.o,'peace','Accept: white peace','Peace as it was before the war: every occupied region goes back','go')) : '';
        const offered=f.iOffer ? `<button class="fword" disabled>${f.myGoals ? 'War goals demanded…' : 'White peace offered…'}</button>` : '';
        const open=goalsOpen(PLAYER,f.o), demand=open ? b(f.o,'goals','Demand war goals',`Peace with ${N.name}: ${goals}`) : `<button class="fword" disabled title="Nobody has occupied anything yet: there is nothing for war goals to hand over, only white peace">Demand war goals</button>`;
        acts=offer+(offered || (demand+b(f.o,'white','White peace',`Peace with ${N.name} as it was before the war: every occupied region goes back`)));
      }
      return `<div class="wfront"><span class="wfl"><i class="flag" style="${flagCSS(N.code)}"></i><span class="wn">${esc(N.name)}</span> · held ${sum(mine)} : ${sum(theirs)}</span><div class="fwords">${acts}</div></div>`;
    }).join('');
    const offerAny=g.rows.some(f => f.theyOffer);
    const title=g.rows.some(f => risingOf(PLAYER,f.o)) ? 'Independence war with' : 'War with';
    return `<div class="front war" data-o="${g.rows[0].o}"><div class="fhead"><span class="chip war${offerAny ? ' offer' : ''}"><i class="bigflag" style="${flagCSS(lead.code)}"></i><span>${title} <span class="wn">${names}</span></span></span><button class="x fclose" data-os="${g.rows.map(f => f.o).join(',')}" aria-label="Close this bar" title="Close this bar (it comes back with the next war or crisis)">×</button></div><div class="coal">${side('Your side',g.us,g.them)}${side('Their side',g.them,g.us)}</div>${fronts}</div>`;
  });
  const html=crises.join('')+plates.join('');
  // (the bar stands on the left under the kingdom card, down to the log: it scrolls when it is long)
  const me=$('me'); if (!me.hidden && innerWidth>1100){ const top=me.offsetTop+me.offsetHeight+12; wars.style.top=top+'px'; wars.style.maxHeight=`calc(100% - ${top+190}px)`; } else { wars.style.top=''; wars.style.maxHeight=''; }
  const all2=asks()+html;
  if (all2!==lastChips){ lastChips=all2; wars.innerHTML=all2; }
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
  if (tl) out.push(chip('traitor',W.nations[PLAYER].code,`Faction traitor · ${secs(tl)} s (−50% goods and tax, −25% damage)`,''));
  for (const p of W.proposals){
    if (p.to!==PLAYER || !W.nations[p.from]?.alive) continue;
    const n=esc(W.nations[p.from].name), left=secs(PROPOSAL_TICKS-(now-p.at));
    const what = p.kind===T_FED ? `${n} offers to lead you (federation: you pay 25% goods, 10% income)`
      : p.kind===T_TRADE ? `${n}: trade agreement (${Math.round(TRADE_SHARE*100)}% each way)`
      : p.kind===T_NAP ? `${n}: non-aggression pact (3 min)` : `${n}: alliance`;
    const d=`data-o="${p.from}" data-k="${p.kind}"`;
    out.push(chip('ask',W.nations[p.from].code,`${what} · ${left} s`,b('taccept','Accept',d,'Accept the treaty','go')+b('tdecline','Decline',d,'Decline it')));
  }
  for (const c of callsTo(PLAYER)){
    const from=esc(W.nations[c.from].name), enemy=c.defend ? c.a : c.d, left=secs(CALL_TICKS-(now-c.at));
    const line=c.defend ? `${from} needs you against ${esc(W.nations[c.a].name)} · refusing: traitor · ${left} s`
      : `${from} asks you to join against ${esc(W.nations[c.d].name)} · ${left} s`;
    const d=`data-a="${c.a}" data-d="${c.d}"`;
    out.push(chip(c.defend ? 'threat' : 'ask',W.nations[c.from].code,line,b('join','Join the war',d,`At war with ${W.nations[enemy].name} beside your ally: 30 s more to make ready`,'go')+b('nojoin','Decline',d,c.defend ? 'Leave your ally to it: a faction traitor for 2 minutes' : 'Stay out of it')));
  }
  for (const q of approvalsFor(PLAYER)){
    const p=esc(W.nations[q.p].name), left=secs(APPROVE_TICKS-(now-q.at));
    const d=`data-o="${q.p}"`;
    out.push(chip('ask',W.nations[q.p].code,`${p} asks to attack ${esc(W.nations[q.d].name)} · ${left} s`,b('approve','Approve',d,'Its war goes ahead: a crisis (and you will be called to join)','go')+b('noapprove','Refuse',d,'No war for it')));
  }
  for (const j of W.joins){
    if (j.who!==PLAYER || !inCrisis(j.a,j.d)) continue;
    const e=joinEnemy(j);
    out.push(chip('',W.nations[j.side].code,`You joined ${esc(W.nations[j.side].name)} against ${esc(W.nations[e].name)} · war in ${secs(crisisWait(j.a,j.d))} s`,''));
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
    if (x){ for (const o of (x.dataset.os ?? x.dataset.o!).split(',')) dismissed.add(+o); lastChips='\0'; updateWarChips(); return; }
    const b=(e.target as HTMLElement).closest('button.fword') as HTMLButtonElement | null; if (!b || b.disabled) return;
    const o=+b.dataset.o!, act=b.dataset.act;
    if (act==='taccept' || act==='tdecline') queueCommand({ type:'treatyAnswer', nation:PLAYER, target:o, kind:+b.dataset.k!, accept:act==='taccept' });
    else if (act==='join' || act==='nojoin') queueCommand({ type:'call', nation:PLAYER, a:+b.dataset.a!, d:+b.dataset.d!, accept:act==='join' });
    else if (act==='approve' || act==='noapprove') queueCommand({ type:'approve', nation:PLAYER, target:o, accept:act==='approve' });
    else if (act==='calm') queueCommand({ type:'deescalate', nation:PLAYER, target:o });
    else if (act==='peace') queueCommand({ type:'peace', nation:PLAYER, target:o });
    else if (act==='white') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'white' });
    else if (act==='goals') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'goals' });
    lastChips=''; b.disabled=true;
  });
}
export function resetDiplomacy(){ dismissed.clear(); closeDiplomacy(); closeWarPreview(); closeEmbassy(); wars.innerHTML=''; lastChips=''; }
