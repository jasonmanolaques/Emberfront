/* ---------- diplomacy: treaties, calls to arms, the faction traitor and the federation ----------
   Through embassies (one on each side) a kingdom may propose four treaties to another:
     - a trade agreement: every 60 s (on the clock) each side gets, free, 15% of the wood, stone and copper the other made in that
       time (nothing is taken from the maker: it is a bonus to both, so the bigger producer gives the bigger gift). Either side may
       cancel it at any time.
     - a non-aggression pact: for 3 minutes neither may claim on the other.
     - an alliance: no claims on each other, and calls to arms. When a kingdom's claims make a crisis its allies are called to join
       it (an offensive call, which they may decline freely); when a kingdom is claimed on its allies are called to defend it (a
       defensive call: declining it, or letting it run out, makes the ally a faction traitor for 2 minutes). An ally that joins adds
       30 s to the crisis, to lay claims of its own on the enemy (regions beside its own, as any claim), and fights its own war with
       the enemy beside the main one, ending when that one ends (each side getting the claimed regions it holds). With no claims of
       its own it may march on its ally's war goals and take them for the ally, and its armies join its ally's battles against the
       common enemy.
     - a federation: the proposer is the federation leader, the one who accepts its protectorate. They are allies; the protectorate
       pays its leader a quarter of every good it makes, as it makes it, and a tenth of its income. The leader's wars, offensive or
       defensive, are the protectorate's (it joins them, it can't decline); the leader must defend its protectorate (declining makes
       it a faction traitor, and the protectorate is independent at once). A protectorate's claims wait for its leader's approval:
       30 s, and silence is a refusal.
   A faction traitor (2 minutes) makes its goods half as fast, gets half its taxes, and its men's blows and arrows do a quarter less;
   its name is red on the map for all to see.
   Bots answer at once: a trade agreement gladly with a kingdom strong in the good they make least of, warily with one far weaker
   (it brings little and gets much); a pact unless they are much the stronger; an alliance as before; a federation, as the
   protectorate, only facing very bad odds. They propose treaties too, now and then, the player among those they ask. */
import { GAME_SPEED } from '../core/constants';
import { W, type Nation, type Call } from './state';
import { on } from './events';
import { allied, alliesOf, allyProblem, allyAnswer, atWar, inCrisis, claimable, claimsOf, claim, linkWar, makePeace, napLeft, warHooks, warringNow, MAX_ALLIES } from './war';
import { isTraitor } from './goods';
import { RG } from './regions';
export { isTraitor };

const SEC = 10*GAME_SPEED;                   // ticks a second on the clock
export const TRADE_TICKS = 60*SEC;           // a trade agreement's exchange: every 60 s
export const TRADE_SHARE = 0.15;             // ...of what the other made in that time
export const NAP_TICKS = 180*SEC;            // a non-aggression pact: 3 minutes
export const CALL_TICKS = 30*SEC;            // a call to arms stands 30 s
export const JOIN_TIME = 30*SEC;             // an ally that joins a crisis adds 30 s to it
export const TRAITOR_TICKS = 120*SEC;        // a faction traitor: 2 minutes
export const APPROVE_TICKS = 30*SEC;         // a federation leader's time to approve its protectorate's claims
export const PROPOSAL_TICKS = 30*SEC;        // a treaty proposed to the player stands 30 s
const BOT_WAIT = 2*SEC;                      // a bot answers a call or an approval within 2 s
export const T_TRADE = 1, T_NAP = 2, T_ALLY = 3, T_FED = 4;
export const TREATY_NAMES = ['', 'trade agreement', 'non-aggression pact', 'alliance', 'federation'];

/* ---------- what stands between kingdoms ---------- */
/** How many trade agreements o has. */
export const tradesOf = (o: number) => { let k=0; for (const t of W.trades) if (t.a===o || t.b===o) k++; return k; };
export const tradeOf = (a: number, b: number) => W.trades.find(t => (t.a===a && t.b===b) || (t.a===b && t.b===a));
/** The federation leader o is a protectorate of (0: none). */
export const leaderOf = (o: number) => { const l=W.leader[o] ?? 0; return l && W.nations[l]?.alive ? l : 0; };
export const protectoratesOf = (o: number) => { const out: number[]=[]; for (let p=1;p<W.M;p++) if (leaderOf(p)===o) out.push(p); return out; };
export const traitorLeft = (o: number) => Math.max(0,(W.traitorUntil[o] ?? 0)-W.tickN);

/** How fast n makes each good, a tick (its buildings and works, over the match so far). */
export const productionOf = (n: Nation) => n.made.map(k => k/Math.max(1,W.tickN));

/** What each side of trade agreement t will get at its next exchange so far: [what a gets, what b gets], and the ticks till it. */
export function tradeExpect(t: { a: number; b: number; at: number; sa: number[]; sb: number[] }){
  const A=W.nations[t.a], B=W.nations[t.b];
  const toA=B.made.map((k,g) => (k-t.sb[g])*TRADE_SHARE), toB=A.made.map((k,g) => (k-t.sa[g])*TRADE_SHARE);
  return { toA, toB, left: Math.max(0,TRADE_TICKS-(W.tickN-t.at)) };
}
/** What o gets and gives at its next exchange with p (o's side of the agreement), or null if they don't trade. */
export function tradeFor(o: number, p: number){
  const t=tradeOf(o,p); if (!t) return null;
  const e=tradeExpect(t);
  return t.a===o ? { get:e.toA, give:e.toB, left:e.left } : { get:e.toB, give:e.toA, left:e.left };
}

/** Why a can't propose this treaty to b, or null. */
export function treatyProblem(a: number, b: number, kind: number): string | null {
  const A=W.nations[a], B=W.nations[b];
  if (!A?.alive || !B?.alive || !b || a===b) return 'That kingdom is gone';
  if (kind===T_ALLY) return allyProblem(a,b);
  if (atWar(a,b) || inCrisis(a,b) || inCrisis(b,a)) return 'Settle your quarrel first';
  if (!A.embassies) return 'Build an embassy first: treaties are made through embassies, one on each side';
  if (!B.embassies) return `${B.name} has no embassy: a treaty needs one on each side`;
  if (W.proposals.some(p => p.from===a && p.to===b && p.kind===kind)) return 'Proposed already: waiting for their answer';
  if (kind===T_TRADE) return tradeOf(a,b) ? 'You trade with them already' : null;
  if (kind===T_NAP){
    if (allied(a,b)) return 'Allies never claim on each other: no pact is needed';
    if (napLeft(a,b)) return 'Your pact with them still runs';
    return null;
  }
  if (kind===T_FED){
    if (leaderOf(b)===a) return 'They are your protectorate already';
    if (leaderOf(a)) return 'A protectorate can\'t lead a federation';
    if (leaderOf(b)) return `${B.name} is the protectorate of ${W.nations[leaderOf(b)].name}`;
    if (protectoratesOf(b).length) return `${B.name} leads a federation of its own`;
    if (!allied(a,b) && (alliesOf(a)>=MAX_ALLIES || alliesOf(b)>=MAX_ALLIES)) return `A federation is an alliance too: at most ${MAX_ALLIES} allies each`;
    return null;
  }
  return 'Unknown treaty';
}
/** What b says to a's treaty: null if it agrees, otherwise why not (a bot's answer). */
export function treatyAnswer(a: number, b: number, kind: number): string | null {
  const A=W.nations[a], B=W.nations[b], r=W.srand();
  if (kind===T_ALLY) return allyAnswer(a,b);
  if (kind===T_TRADE){
    // what b makes least of, and how much of it a makes; and how much a makes in all against b
    const pa=productionOf(A), pb=productionOf(B), tot=(p: number[]) => p[0]+p[1]+p[2];
    let weak=0; for (let g=1;g<3;g++) if (pb[g]<pb[weak]) weak=g;
    const eps=0.002, fill=Math.min(1.5,(pa[weak]+eps)/(pb[weak]+eps)), size=(tot(pa)+eps*3)/(tot(pb)+eps*3);
    const had=tradesOf(b);   // (each agreement it has makes the next one worth less to it)
    const score=0.5+0.6*Math.min(1,fill)+0.4*Math.min(1.5,size)-(size<0.4 ? 0.6 : 0)-0.15*had+(r-0.5)*0.4;
    if (score>=0.95) return null;
    if (had>=3 && size>=0.6) return `${B.name} has trade partners enough`;
    return size<0.6 ? `${B.name} thinks you make too little to be worth it` : `${B.name} has no need of what you make`;
  }
  if (kind===T_NAP){
    if (W.tickN-W.grudge[b*W.M+a] < 900) return `${B.name} has not forgotten your claims`;
    if (B.strength>A.strength*1.6 && r>0.25) return `${B.name} is the stronger and wants its hands free`;
    return null;
  }
  if (kind===T_FED){
    // b becomes a protectorate only facing very bad odds: a far stronger enemy beside it (or at war with it), and a leader strong enough to shield it
    let worst=0; for (let o=1;o<W.M;o++){ const O=W.nations[o]; if (o===b || o===a || !O.alive || allied(b,o)) continue; if (W.contact[b*W.M+o] || atWar(b,o) || inCrisis(o,b)) worst=Math.max(worst,O.strength); }
    if (A.strength<B.strength*2) return `${B.name} won't bow to a kingdom no stronger than twice its own`;
    if (B.strength>worst*0.35) return `${B.name} is not in danger enough to give up its freedom`;
    return null;
  }
  return 'Unknown treaty';
}
/** a proposes a treaty to b: a bot answers at once; the player is asked (W.proposals). */
export function proposeTreaty(a: number, b: number, kind: number){
  if (treatyProblem(a,b,kind)) return false;
  if (W.nations[b].isPlayer){ W.proposals.push({ from:a, to:b, kind, at:W.tickN }); on.treatyProposed(a,b,kind); return true; }
  const no=treatyAnswer(a,b,kind);
  if (no){ on.treatyRefused(a,b,kind,no); return false; }
  makeTreaty(a,b,kind); return true;
}
/** The player answers a treaty `from` proposed. */
export function answerTreaty(to: number, from: number, kind: number, accept: boolean){
  const i=W.proposals.findIndex(p => p.from===from && p.to===to && p.kind===kind); if (i<0) return false;
  W.proposals.splice(i,1);
  if (!accept || treatyProblem(from,to,kind)){ on.treatyRefused(from,to,kind,`${W.nations[to].name} declined`); return false; }
  makeTreaty(from,to,kind); return true;
}
function makeTreaty(a: number, b: number, kind: number){
  const M=W.M, A=W.nations[a], B=W.nations[b];
  if (kind===T_TRADE) W.trades.push({ a, b, at:W.tickN, sa:A.made.slice(), sb:B.made.slice() });
  else if (kind===T_NAP){ W.napUntil[a*M+b]=W.napUntil[b*M+a]=W.tickN+NAP_TICKS; }
  else if (kind===T_ALLY || kind===T_FED){
    W.ally[a*M+b]=W.ally[b*M+a]=1;
    if (kind===T_FED) W.leader[b]=a;
  }
  on.treatyMade(a,b,kind);
  if (kind===T_ALLY) on.allied(a,b);
}
/** a ends a treaty with b: a trade agreement (either side), an alliance (either side; a federation's protectorate can't leave it, its
    leader may let it go). A pact can't be broken. */
export function cancelProblem(a: number, b: number, kind: number): string | null {
  if (kind===T_TRADE) return tradeOf(a,b) ? null : 'You don\'t trade with them';
  if (kind===T_NAP) return 'A non-aggression pact can\'t be broken: it runs its time';
  if (kind===T_ALLY){ if (!allied(a,b)) return 'You are not allies'; if (leaderOf(a)===b || leaderOf(b)===a) return 'You are in a federation'; return null; }
  if (kind===T_FED){ if (leaderOf(a)===b) return 'A protectorate can\'t leave its federation: only its leader can let it go'; if (leaderOf(b)!==a) return 'They are not your protectorate'; return null; }
  return 'Unknown treaty';
}
export function cancelTreaty(a: number, b: number, kind: number){
  if (cancelProblem(a,b,kind)) return false;
  const M=W.M;
  if (kind===T_TRADE) W.trades=W.trades.filter(t => t!==tradeOf(a,b));
  else if (kind===T_ALLY) W.ally[a*M+b]=W.ally[b*M+a]=0;
  else if (kind===T_FED){ W.leader[b]=0; W.ally[a*M+b]=W.ally[b*M+a]=0; }
  W.calls=W.calls.filter(c => !((c.to===a && c.from===b) || (c.to===b && c.from===a)));
  on.treatyEnded(a,b,kind);
  return true;
}

/* ---------- calls to arms ---------- */
/** a's claims on d made a crisis: a's allies are called to join it, d's to defend d (a protectorate joins its leader's quarrels at once). */
function callAllies(a: number, d: number){
  const M=W.M;
  for (const [side,enemy,defend] of [[a,d,false],[d,a,true]] as [number, number, boolean][]){
    for (let o=1;o<M;o++){
      if (o===side || o===enemy || !allied(side,o) || !W.nations[o].alive) continue;
      if (allied(o,enemy) || napLeft(o,enemy) || W.wars[o*M+enemy] || W.joins.some(j => j.who===o && j.a===a && j.d===d)) continue;   // (bound to the other side too, or in that war already)
      if (leaderOf(o)===side){ join(o,side,a,d); continue; }   // (a protectorate has no choice)
      W.calls.push({ to:o, from:side, a, d, defend, at:W.tickN });
      on.called(o,side,a,d,defend);
    }
  }
}
/** o joins the quarrel of a with d on the side of `side`: 30 s more to the crisis (to lay its own claims), and its own war with the enemy
    once the war is on. */
function join(o: number, side: number, a: number, d: number){
  const M=W.M, k=a*M+d;
  W.joins.push({ who:o, side, a, d, started:false });
  if (inCrisis(a,d)) W.crisisAt[k]=Math.min(W.crisisAt[k]+JOIN_TIME, W.tickN+JOIN_TIME);
  on.joined(o,side,a,d);
}
export const callsTo = (o: number) => W.calls.filter(c => c.to===o);
/** o answers its ally's call to arms in the quarrel of a with d: joins it, or declines (a defensive call declined: a faction traitor). */
export function answerCall(o: number, a: number, d: number, accept: boolean){
  const i=W.calls.findIndex(c => c.to===o && c.a===a && c.d===d); if (i<0) return false;
  const c=W.calls[i]; W.calls.splice(i,1);
  if (accept && allied(o,c.from)){ join(o,c.from,a,d); on.callAnswered(o,c.from,true); return true; }
  on.callAnswered(o,c.from,false);
  if (c.defend) betray(o,c.from);
  return true;
}
/** o let down its ally `from` in a defensive war: a faction traitor; a federation leader that won't defend its protectorate loses it. */
function betray(o: number, from: number){
  W.traitorUntil[o]=W.tickN+TRAITOR_TICKS;
  on.traitor(o,from);
  if (leaderOf(from)===o){ W.leader[from]=0; W.ally[o*W.M+from]=W.ally[from*W.M+o]=0; on.independent(from,o); }
}
/** Does joined kingdom `who` still have ground to claim from the enemy (regions beside its own)? */
export const joinEnemy = (j: { side: number; a: number; d: number }) => j.side===j.a ? j.d : j.a;
/** The quarrels o joined that are still crises: o may lay claims of its own on the enemy in them. */
export const joinsOf = (o: number) => W.joins.filter(j => j.who===o);
/** Why o can't claim these regions of the enemy's in a crisis it joined, or null. */
export function joinClaimProblem(o: number, enemy: number, regions: number[]): string | null {
  const j=W.joins.find(j => j.who===o && joinEnemy(j)===enemy && inCrisis(j.a,j.d));
  if (!j) return 'You have joined no crisis against them';
  if (regions.length>4) return 'At most 4 regions';
  if (new Set(regions).size!==regions.length) return 'A region is picked twice';
  for (const r of regions) if (!r || r>=RG.n || W.rOwner[r]!==enemy) return 'Only regions they control can be claimed';
  if (regions.length && !RG.near[regions[0]].some(q => W.rOwner[q]===o && !W.rOcc[q])) return 'The first region must border a region you control (on land, or across the sea)';
  for (let i=1;i<regions.length;i++) if (!regions.slice(0,i).some(p => RG.near[p].includes(regions[i]))) return 'Each region must border one already claimed';
  return null;
}
/** o's own claims on the enemy, in a crisis it joined (none: it fights for its ally's war goals). */
export function joinClaim(o: number, enemy: number, regions: number[]){
  if (joinClaimProblem(o,enemy,regions)) return false;
  if (regions.length) W.claims.set(o*W.M+enemy,regions.slice()); else W.claims.delete(o*W.M+enemy);
  on.claimsChanged(o,enemy);
  return true;
}

/* ---------- a protectorate's claims ---------- */
function askLeader(p: number, d: number, regions: number[]){
  if (W.approvals.some(q => q.p===p)) return;
  W.approvals.push({ p, d, regions:regions.slice(), at:W.tickN });
  on.approvalAsked(leaderOf(p),p,d);
}
export const approvalsFor = (l: number) => W.approvals.filter(q => leaderOf(q.p)===l);
/** Federation leader l approves (or refuses) its protectorate p's claims: approved, they go ahead as a crisis. */
export function approveWar(l: number, p: number, yes: boolean){
  const i=W.approvals.findIndex(q => q.p===p && leaderOf(p)===l); if (i<0) return false;
  const q=W.approvals[i]; W.approvals.splice(i,1);
  on.approvalAnswered(l,p,q.d,yes);
  if (yes) claim(p,q.d,q.regions,true);
  return true;
}
/** A bot leader approves a protectorate's war if it is not on the enemy's side, and the two of them are well the stronger. */
function botApproves(l: number, p: number, d: number){
  const L=W.nations[l], P=W.nations[p], D=W.nations[d];
  if (allied(l,d) || napLeft(l,d)) return false;
  return L.strength+P.strength>D.strength*1.3;
}

/* ---------- bots ---------- */
/** A bot answers a call to arms: an offensive call if it can claim something of the enemy's (or is strong) and isn't busy with another
    war; a defensive one nearly always, the more so the less it fears the enemy. */
function botAnswerCall(c: Call){
  const O=W.nations[c.to], E=W.nations[c.defend ? c.a : c.d], r=W.srand();
  if (c.defend){ const fear=E.strength/Math.max(1,O.strength); return r<(fear>3 ? 0.45 : fear>1.5 ? 0.8 : 0.95); }
  if (warringNow(c.to)) return r<0.2;   // (busy with a war already)
  return (claimable(c.to,c.d).length>0 || O.strength>E.strength*0.5) && r<0.75;
}
/** Now and then a bot looks for a treaty: trade with a kingdom it borders (or any it can reach), a pact with a stronger neighbour, an
    alliance against a common danger, a federation when its odds are hopeless. */
function botDiplomacy(n: Nation){
  const id=n.id, M=W.M;
  if (!n.embassies) return;
  const pool: number[]=[];
  for (let o=1;o<M;o++){ const O=W.nations[o]; if (o!==id && O.alive && O.embassies && !atWar(id,o)) pool.push(o); }
  if (!pool.length) return;
  const near=pool.filter(o => W.contact[id*M+o]), from=near.length && W.srand()<0.75 ? near : pool;
  const o=from[(W.srand()*from.length)|0], O=W.nations[o];
  const toPlayer=O.isPlayer;
  if (toPlayer && W.proposals.some(p => p.to===o)) return;   // (one question at a time for the player)
  // bots ask each other only what they'd say yes to (no noise); the player is asked anything but a federation it has no need of
  const ask=(kind: number, sure=!toPlayer) => !treatyProblem(id,o,kind) && (!sure || !treatyAnswer(id,o,kind)) && proposeTreaty(id,o,kind);
  if (n.strength>O.strength*2 && ask(T_FED,true)) return;   // (a strong kingdom offers its shield to one facing ruin)
  if (!tradeOf(id,o) && tradesOf(id)<4 && ask(T_TRADE)) return;
  if (W.contact[id*M+o] && O.strength>n.strength*1.2 && ask(T_NAP)) return;
  if (W.contact[id*M+o] && alliesOf(id)<2 && W.srand()<0.4) ask(T_ALLY);
}

/* ---------- each tick ---------- */
export function updatePacts(){
  const N=W.nations, M=W.M, now=W.tickN;
  // trade agreements: the exchange every TRADE_TICKS
  if (W.trades.length){
    W.trades=W.trades.filter(t => N[t.a]?.alive && N[t.b]?.alive && !atWar(t.a,t.b));
    for (const t of W.trades){
      if (now-t.at<TRADE_TICKS) continue;
      const { toA, toB }=tradeExpect(t), A=N[t.a], B=N[t.b];
      for (let g=0;g<3;g++){ A.stock[g]+=toA[g]; B.stock[g]+=toB[g]; }
      t.at=now; t.sa=A.made.slice(); t.sb=B.made.slice();
      on.traded(t.a,t.b,toA,toB);
    }
  }
  // a dead leader's protectorates are free
  for (let p=1;p<M;p++){ const l=W.leader[p]; if (l && (!N[l]?.alive || !N[p]?.alive)) W.leader[p]=0; }
  // calls to arms: bots answer, silence is declining; a quarrel over, its calls are dropped
  if (W.calls.length){
    const keep: Call[]=[], due: [Call, boolean][]=[];
    for (const c of W.calls){
      const on2=inCrisis(c.a,c.d) || !!W.wars[c.a*M+c.d];
      if (!on2 || !N[c.to]?.alive || !N[c.from]?.alive || !allied(c.to,c.from)) continue;
      if (!N[c.to].isPlayer && now-c.at>=BOT_WAIT) due.push([c,botAnswerCall(c)]);
      else if (now-c.at>=CALL_TICKS) due.push([c,false]);
      keep.push(c);
    }
    W.calls=keep;
    for (const [c,yes] of due) answerCall(c.to,c.a,c.d,yes);
  }
  // the joined: their own wars begin with the main one and end with it
  if (W.joins.length){
    const keep=[] as typeof W.joins, ended: [number, number][]=[];
    for (const j of W.joins){
      const e=joinEnemy(j), main=!!W.wars[j.a*M+j.d], crisis=inCrisis(j.a,j.d);
      if (!N[j.who]?.alive || !N[e]?.alive){ continue; }
      if (!main && !crisis){ if (j.started && W.wars[j.who*M+e]) ended.push([j.who,e]); else W.claims.delete(j.who*M+e); continue; }   // (it is over: peace for them too; a crisis given up: their claims dropped)
      if (main && !j.started){
        j.started=true;
        if (!W.wars[j.who*M+e]){
          if (!N[j.who].isPlayer && !claimsOf(j.who,e).length){ const c=claimable(j.who,e); if (c.length) W.claims.set(j.who*M+e,[c[(W.srand()*c.length)|0]]); }
          if (j.side===j.a) linkWar(j.who,e); else linkWar(e,j.who);
          on.joinedWar(j.who,e);
        }
      } else if (main && j.started && !W.wars[j.who*M+e]) continue;   // (it made its own peace)
      keep.push(j);
    }
    W.joins=keep;
    for (const [x,y] of ended) if (W.wars[x*M+y]) makePeace(x,y,true);
  }
  // a protectorate's claims: a bot leader answers, silence is a refusal
  if (W.approvals.length){
    for (const q of W.approvals.slice()){
      const l=leaderOf(q.p);
      if (!l || !N[q.p]?.alive){ W.approvals=W.approvals.filter(x => x!==q); continue; }
      if (!N[l].isPlayer && now-q.at>=BOT_WAIT) approveWar(l,q.p,botApproves(l,q.p,q.d));
      else if (now-q.at>=APPROVE_TICKS) approveWar(l,q.p,false);
    }
  }
  // treaties proposed to the player run out
  if (W.proposals.length) W.proposals=W.proposals.filter(p => { if (now-p.at<PROPOSAL_TICKS && N[p.from]?.alive) return true; on.treatyRefused(p.from,p.to,p.kind,'No answer'); return false; });
  // the bots look for treaties, each every 30 to 50 s
  if (W.dipNext.length!==M){ const t=new Int32Array(M); t.set(W.dipNext.subarray(0,Math.min(M,W.dipNext.length))); W.dipNext=t; }
  for (let i=1;i<M;i++){
    const n=N[i]; if (!n.alive || n.isPlayer) continue;
    if (!W.dipNext[i]){ W.dipNext[i]=now+((W.srand()*40*SEC)|0)+20*SEC; continue; }
    if (now<W.dipNext[i]) continue;
    W.dipNext[i]=now+30*SEC+((W.srand()*20*SEC)|0);
    botDiplomacy(n);
  }
}
warHooks.crisis=callAllies;
warHooks.askLeader=askLeader;
