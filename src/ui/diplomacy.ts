/* ---------- diplomacy: click another kingdom to propose an alliance or lay claims on its regions; the
   war bar at the top: each crisis (claims waiting for an answer) and each war, with its regions and
   what can be done about it ---------- */
import { PLAYER, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W } from '../sim/state';
import { client } from '../client';
import { queueCommand } from '../sim/sim';
import { allied, atWar, napLeft, warProblem, claimProblem, claimsProblem, claimable, inCrisis, crisisWait, claimsOf, attackerIn, began, claimsCapital, menAgainst, OFFER_TICKS, MAX_CLAIMS, P_GOALS } from '../sim/war';
import { RG, region, regionName } from '../sim/regions';
import { toast } from './hud';
import { flagCSS } from '../render/flags';
import { $ } from './dom';
import { treatyProblem, cancelProblem, tradeFor, leaderOf, traitorLeft, joinEnemy, joinClaimProblem, callsTo, approvalsFor, T_TRADE, T_NAP, T_ALLY, T_FED, TREATY_NAMES, PROPOSAL_TICKS, CALL_TICKS, APPROVE_TICKS, TRAITOR_TICKS, TRADE_SHARE } from '../sim/pacts';

const panel=$('diplo'), wars=$('wars'), bar=$('claimBar');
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
  if (client.claiming) refreshClaimBar();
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
  rel.textContent = ally ? 'Your ally' : war ? 'At war with you' : inCrisis(PLAYER,target) ? 'Your claims are on the table' : inCrisis(target,PLAYER) ? 'They have claims on you' : border ? 'Neutral · shares a border with you' : 'Neutral · no shared border';
  rel.className='drel'+(ally?' ally':war?' war':'');
  rel.textContent+=leaderOf(target)===PLAYER ? ' · your protectorate' : leaderOf(PLAYER)===target ? ' · your federation leader' : '';
  if (traitorLeft(target)) rel.textContent+=' · faction traitor';
  refreshTreaties();
  const claimBtn=$('dWar') as HTMLButtonElement, why=warProblem(PLAYER,target) ?? (W.aggr[PLAYER*W.M+target] ? 'Your claims on them are already on the table' : W.aggr[target*W.M+PLAYER] ? 'They have claims on you: answer them first' : null);
  claimBtn.textContent = 'Claim regions…';
  claimBtn.disabled=!!why; claimBtn.title=why ?? 'Pick regions of theirs on the map, each beside the last: they give them up, or it is war';
  $('dNote').textContent = why && why!=='You are already at war' ? why : '';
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
    return `<div class="treaty${on ? ' on' : ''}"><h4>${title}</h4>${act}<p>${text}${!on && no ? ` <i>(${esc(no)})</i>` : ''}</p>${extra}</div>`;
  };
  const t=tradeFor(PLAYER,o), nap=napLeft(PLAYER,o), ally=allied(PLAYER,o), mine=leaderOf(o)===PLAYER, theirs=leaderOf(PLAYER)===o;
  const pct=Math.round(TRADE_SHARE*100);
  const html=[
    row(T_TRADE,!!t,'Trade agreement', t ? `Every 60 s each of you gets ${pct}% of the goods the other made, free. Next exchange in ${secs(t.left)} s.` : `Every 60 s each side gets ${pct}% of what the other made, as a gift: nothing is taken from the maker.`,
      t ? `<div class="tgoods"><span>You get</span><b>${goods(t.get)}</b><span>They get</span><b>${goods(t.give)}</b></div>` : ''),
    row(T_NAP,!!nap,'Non-aggression pact', nap ? `Neither of you may claim on the other for another ${mmss(nap)}.` : 'For 3 minutes neither of you may claim on the other.'),
    row(T_ALLY,ally && !mine && !theirs,'Alliance', ally ? 'Allies never claim on each other, and call each other to arms: join an offensive war if you like; refuse to defend an ally and you are a faction traitor for 2 minutes.' : 'No claims on each other, and calls to arms: when one is claimed on, the other defends it (or is a faction traitor); when one claims, the other may join.'),
    row(T_FED,mine || theirs,'Federation', mine ? `${esc(N.name)} is your protectorate: it pays you 25% of its goods as it makes them and 10% of its income, joins all your wars, and must have your approval for its own. Fail to defend it and it is free.`
      : theirs ? `You are ${esc(N.name)}'s protectorate: you pay it 25% of your goods and 10% of your income, you join its wars, and your claims need its approval.`
      : 'You lead, they become your protectorate: 25% of their goods and 10% of their income are yours; you must defend them. Kingdoms accept only facing ruin.'),
  ].join('');
  if (html!==lastTreaties){ lastTreaties=html; box.innerHTML=html; }
}

/* ---------- picking the regions to claim ---------- */
/** Begins picking regions of `o`'s to claim, on the map. */
export function startClaim(o: number){
  if (!o || warProblem(PLAYER,o)) return;
  client.claiming={ target:o, regions:[] };
  closeDiplomacy();
  bar.hidden=false; refreshClaimBar();
}
/** At war (attacking or defending), begins changing the player's claims on `o`: the regions claimed now are picked, and any of theirs can be added
    or let go (the war needs one claim on one side at least). */
export function editClaims(o: number){
  if (!W.wars[PLAYER*W.M+o]) return;
  client.claiming={ target:o, regions:claimsOf(PLAYER,o).slice(), war:true };
  closeDiplomacy();
  bar.hidden=false; refreshClaimBar();
}
/** In a crisis the player joined on an ally's side, begins picking its own claims on `o` (the enemy). */
export function joinClaims(o: number){
  client.claiming={ target:o, regions:claimsOf(PLAYER,o).slice(), join:true };
  closeDiplomacy();
  bar.hidden=false; refreshClaimBar();
}
export function cancelClaim(){ client.claiming=null; bar.hidden=true; }
/** A click on map tile t while picking: the region there is added (or, if it is picked already, it and those after it are let go). */
export function claimClick(t: number){
  const C=client.claiming; if (!C) return;
  const r=t>=0 ? region[t] : 0;
  if (!r){ toast('That land is in no region'); return; }
  const i=C.regions.indexOf(r);
  if (C.war){   // (at war: any region of theirs, added or let go one by one; one at least stays)
    if (i>=0){ if (C.regions.length<=1 && !claimsOf(C.target,PLAYER).length){ toast('Keep at least one claim: the war needs one'); return; } C.regions.splice(i,1); }
    else { if (W.rOwner[r]!==C.target){ toast(`${regionName(r)} is not ${W.nations[C.target].name}'s`); return; } C.regions.push(r); }
    refreshClaimBar(); return;
  }
  if (i>=0){ C.regions.splice(i); refreshClaimBar(); return; }
  const next=[...C.regions,r], why=C.join ? joinClaimProblem(PLAYER,C.target,next) : claimProblem(PLAYER,C.target,next);
  if (why){ toast(W.rOwner[r]!==C.target ? `${regionName(r)} is not ${W.nations[C.target].name}'s` : why); return; }
  C.regions=next; refreshClaimBar();
}
export function confirmClaim(){
  const C=client.claiming; if (!C || (!C.regions.length && !C.war)) return;
  if (C.war){ const why=claimsProblem(PLAYER,C.target,C.regions); if (why){ toast(why); return; } queueCommand({ type:'claims', nation:PLAYER, target:C.target, regions:C.regions.slice() }); cancelClaim(); return; }
  if (C.join){ const no=joinClaimProblem(PLAYER,C.target,C.regions); if (no){ toast(no); return; } queueCommand({ type:'joinClaims', nation:PLAYER, target:C.target, regions:C.regions.slice() }); cancelClaim(); return; }
  const why=claimProblem(PLAYER,C.target,C.regions); if (why){ toast(why); return; }
  if (allied(PLAYER,C.target)) return;
  queueCommand({ type:'claim', nation:PLAYER, target:C.target, regions:C.regions.slice() });
  cancelClaim();
}
function refreshClaimBar(){
  const C=client.claiming; if (!C){ bar.hidden=true; return; }
  const n=W.nations[C.target]; if (!n?.alive){ cancelClaim(); return; }
  const first=claimable(PLAYER,C.target).length;
  if (C.war){
    $('cbText').innerHTML=`War goals against ${esc(n.name)}: <b>${C.regions.map(r => esc(regionName(r))).join(', ') || 'none'}</b> · click any region of theirs to add it, a claimed one to let it go`;
    ($('cbGo') as HTMLButtonElement).textContent='Set war goals'; ($('cbGo') as HTMLButtonElement).disabled=!C.regions.length && !claimsOf(C.target,PLAYER).length; return;
  }
  ($('cbGo') as HTMLButtonElement).textContent=C.join ? 'Set your claims' : 'Claim';
  $('cbText').innerHTML = C.regions.length
    ? `Claim of ${esc(n.name)}: <b>${C.regions.map(r => esc(regionName(r))).join(', ')}</b>${C.regions.length<MAX_CLAIMS ? ' · click a region beside these to add it' : ''}`
    : first ? `Click a region of ${esc(n.name)}'s beside one of yours (lit in gold) to claim it` : `${esc(n.name)} has no region beside one you control`;
  ($('cbGo') as HTMLButtonElement).disabled=!C.regions.length;
}

/* ---------- the war bar: one chip per crisis or war ---------- */
interface Row { o: number; a: number; d: number; war: boolean; crisis: boolean; theyOffer: boolean; iOffer: boolean; theyGoals: boolean; myGoals: boolean; }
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
  return out;
}
let lastChips='';
const dismissed=new Set<number>();
export function updateWarChips(){
  const all=rows();
  for (const o of [...dismissed]) if (!all.some(f => f.o===o)) dismissed.delete(o);
  const html=all.filter(f => !dismissed.has(f.o)).map(f => {
    const regs=claimsOf(f.a,f.d), names=regs.map(r => esc(regionName(r))).join(', ');
    let line: string, acts: string;
    if (f.crisis && f.a===PLAYER){
      line=`You claim ${names} of ${esc(nameOf(f.d))} · they answer within ${secs(crisisWait(f.a,f.d))} s`;
      acts=`<button class="fword" data-o="${f.o}" data-act="calm" title="Take your claims back">Take back</button>`;
    } else if (f.crisis){
      line=`${esc(nameOf(f.a))} claims your ${names} · ${secs(crisisWait(f.a,f.d))} s to answer`;
      const capital=claimsCapital(f.a,f.d);
      acts=(capital ? `<button class="fword" disabled title="They claim your capital's region: it can't be given up, only fought for">Give up</button>` : `<button class="fword" data-o="${f.o}" data-act="give" title="Give the regions up: they are theirs at once, with no blood shed">Give up</button>`)+`<button class="fword go" data-o="${f.o}" data-act="refuse" title="Refuse: it is war for these regions">Refuse · war</button>`;
    } else {
      // both sides may have war goals: the player's on them, and theirs on the player
      const mine=claimsOf(PLAYER,f.o), theirs=claimsOf(f.o,PLAYER), held=(o: number, regs: number[]) => regs.filter(r => W.rOcc[r]===o).length;
      const goals=(o: number, regs: number[]) => regs.length ? `${regs.map(r => esc(regionName(r))).join(', ')} (${held(o,regs)}/${regs.length} taken)` : 'none';
      line=`War with ${esc(nameOf(f.o))} · your goals: ${goals(PLAYER,mine)} · theirs: ${goals(f.o,theirs)} · ${menAgainst(PLAYER,f.o)} of yours in the field, ${menAgainst(f.o,PLAYER)} of theirs`;
      const b=(act: string, label: string, title: string, cls='') => `<button class="fword ${cls}" data-o="${f.o}" data-act="${act}" title="${title}">${label}</button>`;
      const split='each side gets the claimed regions it holds now';
      const offer=f.theyOffer ? (f.theyGoals ? b('peace','Accept their war goals',`Peace: ${split} (you ${held(PLAYER,mine)}, they ${held(f.o,theirs)})`,'go') : b('peace','Accept white peace','Peace as it was before the war: every occupied region is free again, nothing changes hands','go')) : '';
      const offered=f.iOffer ? `<button class="fword" disabled>${f.myGoals ? 'War goals demanded…' : 'White peace offered…'}</button>` : '';
      acts=offer+b('claims','✎ War goals',mine.length ? 'Add claims on any of their regions to attack them, or let claims go' : 'Claim regions of theirs: then your armies can attack them (whether or not they hold regions of yours)')
        +(offered || ((mine.length ? b('goals','Demand war goals',`Peace: ${split}`) : '')
        +(theirs.length ? b('givegoals','Give war goals',`Peace: ${esc(nameOf(f.o))} gets every region it claims${mine.length ? ', you keep the claimed regions you hold' : ''}`) : '')
        +b('white','Offer white peace','Peace as it was before the war: every occupied region is free again')));
    }
    return `<div class="front" data-o="${f.o}"><div class="fhead"><span class="chip war${f.theyOffer || (f.crisis && f.d===PLAYER) ? ' offer' : ''}"><i class="flag" style="${flagCSS(W.nations[f.a].code)}"></i>${line}</span><button class="x fclose" data-o="${f.o}" aria-label="Close this bar" title="Close this bar (it comes back with the next war or crisis)">×</button></div><div class="fwords">${acts}</div></div>`;
  }).join('');
  const all2=asks()+html;
  if (all2!==lastChips){ lastChips=all2; wars.innerHTML=all2; }
}
/** What waits on the player's word, over the war bar: treaties proposed to it, calls to arms, its protectorates' claims; the crises it joined
    (its own claims laid there); and its time as a faction traitor. */
function asks(){
  const M=W.M, now=W.tickN, out: string[]=[];
  const chip=(cls: string, flag: string, line: string, acts: string) => `<div class="front"><div class="fhead"><span class="chip war ${cls}"><i class="flag" style="${flagCSS(flag)}"></i>${line}</span></div><div class="fwords">${acts}</div></div>`;
  const b=(act: string, label: string, data: string, title: string, cls='') => `<button class="fword ${cls}" data-act="${act}" ${data} title="${esc(title)}">${label}</button>`;
  const tl=traitorLeft(PLAYER);
  if (tl) out.push(chip('traitor',W.nations[PLAYER].code,`You are a faction traitor for another ${secs(tl)} s: goods made half as fast, half the taxes, your men's blows a quarter weaker`,''));
  for (const p of W.proposals){
    if (p.to!==PLAYER || !W.nations[p.from]?.alive) continue;
    const n=esc(W.nations[p.from].name), left=secs(PROPOSAL_TICKS-(now-p.at));
    const what = p.kind===T_FED ? `${n} offers to lead you in a federation: you would pay it 25% of your goods and 10% of your income, join its wars and need its approval for yours; it must defend you`
      : p.kind===T_TRADE ? `${n} proposes a trade agreement: every 60 s each of you gets ${Math.round(TRADE_SHARE*100)}% of what the other made`
      : p.kind===T_NAP ? `${n} proposes a non-aggression pact: no claims on each other for 3 minutes` : `${n} proposes an alliance`;
    const d=`data-o="${p.from}" data-k="${p.kind}"`;
    out.push(chip('ask',W.nations[p.from].code,`${what} · ${left} s`,b('taccept','Accept',d,'Accept the treaty','go')+b('tdecline','Decline',d,'Decline it')));
  }
  for (const c of callsTo(PLAYER)){
    const from=esc(W.nations[c.from].name), enemy=c.defend ? c.a : c.d, left=secs(CALL_TICKS-(now-c.at));
    const line=c.defend ? `${from} is claimed on by ${esc(W.nations[c.a].name)} and calls you to defend it · declining makes you a faction traitor for ${secs(TRAITOR_TICKS)/60|0} min · ${left} s`
      : `${from} claims on ${esc(W.nations[c.d].name)} and calls you to join · declining costs nothing · ${left} s`;
    const d=`data-a="${c.a}" data-d="${c.d}"`;
    out.push(chip(c.defend ? 'threat' : 'ask',W.nations[c.from].code,line,b('join','Join the war',d,`At war with ${W.nations[enemy].name} beside your ally: 30 s more to the crisis, to lay claims of your own`,'go')+b('nojoin','Decline',d,c.defend ? 'Leave your ally to it: a faction traitor for 2 minutes' : 'Stay out of it')));
  }
  for (const q of approvalsFor(PLAYER)){
    const p=esc(W.nations[q.p].name), left=secs(APPROVE_TICKS-(now-q.at)), names=q.regions.map(r => esc(regionName(r))).join(', ');
    const d=`data-o="${q.p}"`;
    out.push(chip('ask',W.nations[q.p].code,`Your protectorate ${p} asks to claim ${names} of ${esc(W.nations[q.d].name)} · ${left} s, then it is refused`,b('approve','Approve',d,'Its claims go ahead: a crisis (and you will be called to join)','go')+b('noapprove','Refuse',d,'No war for it')));
  }
  for (const j of W.joins){
    if (j.who!==PLAYER || !inCrisis(j.a,j.d)) continue;
    const e=joinEnemy(j), mine=claimsOf(PLAYER,e).map(r => esc(regionName(r))).join(', ');
    out.push(chip('',W.nations[j.side].code,`You joined ${esc(W.nations[j.side].name)} against ${esc(W.nations[e].name)} · war in ${secs(crisisWait(j.a,j.d))} s · your claims: ${mine || 'none (you may fight for your ally\'s)'}`,b('jclaims','✎ Your claims',`data-o="${e}"`,'Claim regions of theirs beside your own, to fight for them')));
  }
  void M;
  return out.join('');
}
export function closePop(){}
/** (The fallen are counted by the simulation: W.kills.) */
export function noteDeath(_id: number, _o: number, _kind: number){}
export function setupDiplomacy(){
  $('dClose').onclick=closeDiplomacy;
  $('dAlly').onclick=()=>{ const box=$('dTreaties'); box.hidden=!box.hidden; lastTreaties=''; refreshTreaties(); };
  $('dTreaties').addEventListener('click',e=>{
    const b=(e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null; if (!b || b.disabled || !target) return;
    const kind=+b.dataset.k!;
    if (b.dataset.act==='propose') queueCommand({ type:'treaty', nation:PLAYER, target, kind });
    else queueCommand({ type:'treatyCancel', nation:PLAYER, target, kind });
    b.disabled=true; lastTreaties='';
  });
  $('dWar').onclick=()=>{ if (target) startClaim(target); };
  $('cbGo').onclick=confirmClaim;
  $('cbCancel').onclick=cancelClaim;
  wars.addEventListener('click',e=>{
    const x=(e.target as HTMLElement).closest('button.fclose') as HTMLButtonElement | null;
    if (x){ dismissed.add(+x.dataset.o!); lastChips='\0'; updateWarChips(); return; }
    const b=(e.target as HTMLElement).closest('button.fword') as HTMLButtonElement | null; if (!b || b.disabled) return;
    const o=+b.dataset.o!, act=b.dataset.act;
    if (act==='taccept' || act==='tdecline') queueCommand({ type:'treatyAnswer', nation:PLAYER, target:o, kind:+b.dataset.k!, accept:act==='taccept' });
    else if (act==='join' || act==='nojoin') queueCommand({ type:'call', nation:PLAYER, a:+b.dataset.a!, d:+b.dataset.d!, accept:act==='join' });
    else if (act==='approve' || act==='noapprove') queueCommand({ type:'approve', nation:PLAYER, target:o, accept:act==='approve' });
    else if (act==='jclaims'){ joinClaims(o); return; }
    else if (act==='calm') queueCommand({ type:'deescalate', nation:PLAYER, target:o });
    else if (act==='give') queueCommand({ type:'answer', nation:PLAYER, target:o, accept:true });
    else if (act==='refuse') queueCommand({ type:'answer', nation:PLAYER, target:o, accept:false });
    else if (act==='peace') queueCommand({ type:'peace', nation:PLAYER, target:o });
    else if (act==='white') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'white' });
    else if (act==='goals') queueCommand({ type:'endWar', nation:PLAYER, target:o, kind:'goals' });
    else if (act==='givegoals') queueCommand({ type:'giveGoals', nation:PLAYER, target:o });
    else if (act==='claims'){ editClaims(o); return; }
    lastChips=''; b.disabled=true;
  });
}
export function resetDiplomacy(){ dismissed.clear(); closeDiplomacy(); cancelClaim(); wars.innerHTML=''; lastChips=''; }
