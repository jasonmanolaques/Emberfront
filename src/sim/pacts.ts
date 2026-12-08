/* ---------- diplomacy: treaties, calls to arms, the faction traitor and the federation ----------
   Through embassies a kingdom may propose four treaties to another. Since v162 each embassy (2×1 plots) holds one treaty: the proposer's
   free embassy takes it, and the other country's flag flies over it; the kingdom that accepts needs no embassy, and none of its own is
   taken. Closing the treaty (the X on the embassy) frees the embassy. A federation between two allies ends their alliance as a treaty of
   its own (the federation is an alliance too), freeing the embassy that held it. Cutting diplomatic ties (from the embassy) ends every treaty between the two, lawfully: no faction
   traitor, the embassies free again; but a hostile act on the other within a minute of it (a war declared, or joined against it) makes
   the one who cut them a faction traitor. The four treaties:
     - a trade agreement: every 60 s (on the clock) each side gets, free, 15% of the wood, stone and copper the other made in that
       time (nothing is taken from the maker: it is a bonus to both, so the bigger producer gives the bigger gift). Either side may
       cancel it at any time.
     - a non-aggression pact: for 3 minutes neither may declare war on the other.
     - an alliance: no wars on each other, and calls to arms. When a kingdom declares war its allies are called to join it (an
       offensive call, which they may decline freely); when war is declared on a kingdom its allies are called to defend it (a
       defensive call: declining it, or letting it run out, makes the ally a faction traitor for 2 minutes). An ally that joins adds
       30 s to the crisis, and fights its own war with the enemy beside the main one (attacking any region of the enemy's), ending
       when that one ends and as it ends (white peace, or each side keeping what it occupies). Its armies join its ally's battles
       against the common enemy.
     - a federation: the proposer is the federation leader, the one who accepts its protectorate. They are allies; the protectorate
       pays its leader a quarter of every good it makes, as it makes it, and a tenth of its income. The leader's wars, offensive or
       defensive, are the protectorate's (it joins them, it can't decline); the leader must defend its protectorate (declining makes
       it a faction traitor, and the protectorate is independent at once). A protectorate's declarations of war wait for its
       leader's approval: 30 s, and silence is a refusal.
   A faction traitor (2 minutes) makes its goods half as fast, gets half its taxes, and its men's blows and arrows do a quarter less;
   its name is red on the map for all to see.
   Bots answer at once: a trade agreement gladly with a kingdom strong in the good they make least of, warily with one far weaker
   (it brings little and gets much); a pact unless they are much the stronger; an alliance as before; a federation, as the
   protectorate, only facing very bad odds. They propose treaties too, now and then, the player among those they ask. */
import { TUT_MAP, TUT_FRIEND } from './tutmap';
import { GAME_SPEED } from '../core/constants';
import { W, pType, pOwner, pBurn, pEmb, pEmbT, type Nation, type Call } from './state';
import { B_EMBASSY } from '../core/constants';
import { buildingHooks } from './buildings';
import { on } from './events';
import { declareIndependence, bordering, allied, alliesOf, allyProblem, allyAnswer, atWar, inCrisis, declareWar, linkWar, makePeace, napLeft, warHooks, warringNow, MAX_ALLIES } from './war';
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
export const APPROVE_TICKS = 30*SEC;         // a federation leader's time to approve its protectorate's declaration of war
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

/* ---------- embassies: one a country ---------- */
export const CUT_TICKS = 60*SEC;             // a hostile act within a minute of cutting ties: a faction traitor
/** Kingdom o's standing embassies (their main plots). */
export function embassiesOf(o: number){ const n=W.nations[o], out: number[]=[]; if (n) for (const q of n.blds) if (pType[q]===B_EMBASSY && pOwner[q]===o && pBurn[q]<=0) out.push(q); return out; }
/** o's embassy serving country p, or -1. */
export const embassyFor = (o: number, p: number) => embassiesOf(o).find(q => pEmb[q]===p) ?? -1;
/** An embassy of o's holding no treaty (or one with a kingdom fallen), or -1. */
export const freeEmbassy = (o: number) => embassiesOf(o).find(q => !pEmb[q] || !pEmbT[q] || !W.nations[pEmb[q]]?.alive) ?? -1;
/** Has o an embassy free to hold a treaty with p? */
export const canHost = (o: number, _p: number) => freeEmbassy(o)>=0;
/** o's embassy that holds its treaty of this kind with p, or -1. */
export const embassyOf = (o: number, p: number, kind: number) => embassiesOf(o).find(q => pEmb[q]===p && pEmbT[q]===kind) ?? -1;
/** The embassy (of either side) that holds the treaty of this kind between a and b, or -1. */
export const holderOf = (a: number, b: number, kind: number) => { const q=embassyOf(a,b,kind); return q>=0 ? q : embassyOf(b,a,kind); };
/** a's free embassy takes its new treaty with b (since v162: the proposer's embassy holds it, flying b's flag). */
function tie(a: number, b: number, kind: number){ const q=freeEmbassy(a); if (q>=0){ pEmb[q]=b; pEmbT[q]=kind; on.plotChanged(q); } }
/** Frees embassy q (its treaty is over). */
function untie(q: number){ if (q<0) return; pEmb[q]=0; pEmbT[q]=0; on.plotChanged(q); }
/** Why a can't propose a treaty to b for want of an embassy, or null (b needs none). */
export function embassyProblem(a: number, _b: number): string | null {
  if (!embassiesOf(a).length) return 'Build an embassy first';
  if (freeEmbassy(a)<0) return 'Every embassy holds a treaty';
  return null;
}
/** Does the treaty embassy q holds still stand? */
function holds(q: number){
  const o=pOwner[q], p=pEmb[q], k=pEmbT[q];
  if (!p || !k || !W.nations[p]?.alive) return false;
  if (k===T_TRADE) return !!tradeOf(o,p);
  if (k===T_NAP) return napLeft(o,p)>0;
  if (k===T_FED) return leaderOf(p)===o || leaderOf(o)===p;
  if (k===T_ALLY) return allied(o,p) && leaderOf(p)!==o && leaderOf(o)!==p;   // (a federation between them ends the alliance as a treaty of its own)
  return false;
}
/** Any treaty or tie between a and b to cut? */
export function cutProblem(a: number, b: number): string | null {
  const any=tradeOf(a,b) || napLeft(a,b) || allied(a,b) || leaderOf(a)===b || leaderOf(b)===a || embassyFor(a,b)>=0 || embassyFor(b,a)>=0;
  return any ? null : 'There are no ties with them to cut';
}
/** a cuts its diplomatic ties with b: every treaty between them ends (trade, pact, alliance, federation either way), lawfully, with no faction
    traitor; their embassies for each other are free again. For a minute after, a hostile act of a's on b makes a a faction traitor. */
export function cutTies(a: number, b: number){
  if (cutProblem(a,b)) return false;
  if (leaderOf(a)===b) return declareIndependence(a,b);   // (a protectorate cutting its ties with its overlord: that is a rising, a war)
  const M=W.M;
  W.trades=W.trades.filter(t => !((t.a===a && t.b===b) || (t.a===b && t.b===a)));
  W.napUntil[a*M+b]=W.napUntil[b*M+a]=0;
  W.ally[a*M+b]=W.ally[b*M+a]=0;
  if (W.leader[a]===b) W.leader[a]=0; if (W.leader[b]===a) W.leader[b]=0;
  W.calls=W.calls.filter(c => !((c.to===a && c.from===b) || (c.to===b && c.from===a)));
  W.proposals=W.proposals.filter(p => !((p.from===a && p.to===b) || (p.from===b && p.to===a)));
  for (const [o,p] of [[a,b],[b,a]]) for (const q of embassiesOf(o)) if (pEmb[q]===p) untie(q);
  W.cutAt[a*M+b]=W.tickN;
  on.tiesCut(a,b);
  return true;
}
/** o lost its embassy holding a treaty of `kind` with p (taken by another kingdom): the treaty moves to an embassy of o's that holds none, if
    it has one; with none, it lapses (trade, pact, alliance: lawfully, no faction traitor; a federation stands, it is not a building's to end). */
function embassyLost(o: number, p: number, kind: number){
  if (!W.nations[o]?.alive || !W.nations[p]?.alive || !kind) return;
  const q=freeEmbassy(o);
  if (q>=0){ pEmb[q]=p; pEmbT[q]=kind; on.plotChanged(q); on.embassyMoved(o,p); return; }
  const M=W.M;
  if (kind===T_FED) return;
  if (kind===T_TRADE) W.trades=W.trades.filter(t => !((t.a===o && t.b===p) || (t.a===p && t.b===o)));
  else if (kind===T_NAP) W.napUntil[o*M+p]=W.napUntil[p*M+o]=0;
  else if (kind===T_ALLY){
    if (leaderOf(o)===p || leaderOf(p)===o) return;
    W.ally[o*M+p]=W.ally[p*M+o]=0;
    W.calls=W.calls.filter(c => !((c.to===o && c.from===p) || (c.to===p && c.from===o)));
  }
  on.tiesLapsed(o,p);
}
/** Ticks left of a's minute after cutting its ties with b (0: none). */
export const cutLeft = (a: number, b: number) => Math.max(0,CUT_TICKS-(W.tickN-(W.cutAt[a*W.M+b] ?? -1e9)));
/** a acts against b (declares war on it, or joins a war against it): within a minute of cutting its ties with b, a is a faction traitor. */
function hostile(a: number, b: number){
  if (!cutLeft(a,b)) return;
  W.traitorUntil[a]=W.tickN+TRAITOR_TICKS;
  on.traitor(a,b,true);
}
/** Who would join a war of `side` against `enemy` if called (allies not bound to the enemy too), and whether each is bound to (a protectorate
    of `side`'s). For the war's preview, and the bots' reckoning. */
export function joinersFor(side: number, enemy: number): { who: number; forced: boolean }[] {
  const out: { who: number; forced: boolean }[]=[], M=W.M;
  for (let o=1;o<M;o++){
    if (o===side || o===enemy || !allied(side,o) || !W.nations[o]?.alive) continue;
    if (allied(o,enemy) || napLeft(o,enemy) || W.wars[o*M+enemy]) continue;
    out.push({ who:o, forced:leaderOf(o)===side });
  }
  return out;
}

/** Why a can't propose this treaty to b, or null. */
export function treatyProblem(a: number, b: number, kind: number): string | null {
  const A=W.nations[a], B=W.nations[b];
  if (!A?.alive || !B?.alive || !b || a===b) return 'That kingdom is gone';
  if (atWar(a,b) || inCrisis(a,b) || inCrisis(b,a)) return 'Settle your quarrel first';
  const emb=embassyProblem(a,b); if (emb) return emb;
  if (kind===T_ALLY) return allyProblem(a,b);
  if (W.proposals.some(p => p.from===a && p.to===b && p.kind===kind)) return 'Already proposed';
  if (kind===T_TRADE) return tradeOf(a,b) ? 'Already trading' : null;
  if (kind===T_NAP){
    if (allied(a,b)) return 'Already allies';
    if (napLeft(a,b)) return 'Pact still running';
    return null;
  }
  if (kind===T_FED){
    if (leaderOf(b)===a) return 'Already your protectorate';
    if (leaderOf(a)) return 'A protectorate can\'t lead a federation';
    if (leaderOf(b)) return `Protected by ${W.nations[leaderOf(b)].name}`;
    if (protectoratesOf(b).length) return `${B.name} has its own protectorates`;
    if (!allied(a,b) && (alliesOf(a)>=MAX_ALLIES || alliesOf(b)>=MAX_ALLIES)) return `Max ${MAX_ALLIES} allies`;
    return null;
  }
  return 'Unknown treaty';
}
/** What b says to a's treaty: null if it agrees, otherwise why not (a bot's answer). */
export function treatyAnswer(a: number, b: number, kind: number): string | null {
  if (W.map===TUT_MAP && b===TUT_FRIEND) return null;   // (the tutorial's friendly kingdom says yes to whatever it is taught with)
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
    if (W.tickN-W.grudge[b*W.M+a] < 900) return `${B.name} holds a grudge`;
    if (B.strength>A.strength*1.6 && r>0.25) return `${B.name} prefers to stay free`;
    return null;
  }
  if (kind===T_FED){
    // b becomes a protectorate only facing very bad odds: a far stronger enemy beside it (or at war with it), and a leader strong enough to shield it
    let worst=0; for (let o=1;o<W.M;o++){ const O=W.nations[o]; if (o===b || o===a || !O.alive || allied(b,o)) continue; if (W.contact[b*W.M+o] || atWar(b,o) || inCrisis(o,b)) worst=Math.max(worst,O.strength); }
    if (!worst || B.strength>worst*0.35) return `${B.name} is not in danger`;   // (no army about it at all: no danger)
    if (A.strength<Math.max(1,B.strength)*2) return `${B.name} won't bow to you`;
    return null;
  }
  return 'Unknown treaty';
}
/** a proposes a treaty to b: a bot answers at once; the player is asked (W.proposals). */
export function proposeTreaty(a: number, b: number, kind: number, name?: string){
  if (treatyProblem(a,b,kind)) return false;
  const nm=kind===T_ALLY ? coalitionName(name) : '';
  if (W.nations[b].isPlayer){ W.proposals.push({ from:a, to:b, kind, at:W.tickN, ...(nm ? { name:nm } : {}) }); on.treatyProposed(a,b,kind); return true; }
  const no=treatyAnswer(a,b,kind);
  if (no){ on.treatyRefused(a,b,kind,no); return false; }
  makeTreaty(a,b,kind,nm); return true;
}
/** A coalition name as given (since v125): trimmed, no control characters, 28 characters at most; '' for none. */
export function coalitionName(s?: string){ return (s ?? '').replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,28); }
/** The player answers a treaty `from` proposed. */
export function answerTreaty(to: number, from: number, kind: number, accept: boolean){
  const i=W.proposals.findIndex(p => p.from===from && p.to===to && p.kind===kind); if (i<0) return false;
  const p=W.proposals[i]; W.proposals.splice(i,1);
  if (!accept || treatyProblem(from,to,kind)){ on.treatyRefused(from,to,kind,`${W.nations[to].name} declined`); return false; }
  makeTreaty(from,to,kind,p.name ?? ''); return true;
}
function makeTreaty(a: number, b: number, kind: number, name=''){
  const M=W.M, A=W.nations[a], B=W.nations[b];
  tie(a,b,kind);   // (the proposer's embassy holds it)
  if (kind===T_FED){ untie(embassyOf(a,b,T_ALLY)); untie(embassyOf(b,a,T_ALLY)); }   // (their alliance is part of the federation now)
  if (kind===T_TRADE) W.trades.push({ a, b, at:W.tickN, sa:A.made.slice(), sb:B.made.slice() });
  else if (kind===T_NAP){ W.napUntil[a*M+b]=W.napUntil[b*M+a]=W.tickN+NAP_TICKS; }
  else if (kind===T_ALLY || kind===T_FED){
    if (!W.ally[a*M+b]){
      W.allyAt[a*M+b]=W.allyAt[b*M+a]=W.tickN;
      const key=Math.min(a,b)*M+Math.max(a,b); if (name) W.allyName[key]=name; else delete W.allyName[key];
    }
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
  if (kind===T_NAP) return 'Pacts can\'t be broken';
  if (kind===T_ALLY){ if (!allied(a,b)) return 'You are not allies'; if (leaderOf(a)===b || leaderOf(b)===a) return 'You are in a federation'; return null; }
  if (kind===T_FED){ if (leaderOf(a)===b) return 'Only your overlord can free you'; if (leaderOf(b)!==a) return 'They are not your protectorate'; return null; }
  return 'Unknown treaty';
}
export function cancelTreaty(a: number, b: number, kind: number){
  if (cancelProblem(a,b,kind)) return false;
  const M=W.M;
  if (kind===T_TRADE) W.trades=W.trades.filter(t => t!==tradeOf(a,b));
  else if (kind===T_ALLY) W.ally[a*M+b]=W.ally[b*M+a]=0;
  else if (kind===T_FED){ W.leader[b]=0; W.ally[a*M+b]=W.ally[b*M+a]=0; }
  if (kind===T_ALLY || kind===T_FED) delete W.allyName[Math.min(a,b)*M+Math.max(a,b)];
  untie(holderOf(a,b,kind));   // (the embassy that held it is free)
  W.calls=W.calls.filter(c => !((c.to===a && c.from===b) || (c.to===b && c.from===a)));
  on.treatyEnded(a,b,kind);
  return true;
}

/* ---------- calls to arms ---------- */
/** a declared war on d (a crisis): a's allies are called to join it, d's to defend d (a protectorate joins its leader's quarrels at once). */
function callAllies(a: number, d: number){
  const M=W.M;
  hostile(a,d);
  for (const [side,enemy,defend] of [[a,d,false],[d,a,true]] as [number, number, boolean][]){
    for (let o=1;o<M;o++){
      if (o===side || o===enemy || !allied(side,o) || !W.nations[o].alive) continue;
      if (allied(o,enemy) || napLeft(o,enemy) || W.wars[o*M+enemy] || W.joins.some(j => j.who===o && j.a===a && j.d===d)) continue;   // (bound to the other side too, or in that war already)
      if (leaderOf(o)===side){ join(o,side,a,d,true); continue; }   // (a protectorate has no choice)
      W.calls.push({ to:o, from:side, a, d, defend, at:W.tickN });
      on.called(o,side,a,d,defend);
    }
  }
}
/** o joins the quarrel of a with d on the side of `side`: 30 s more to the crisis, and its own war with the enemy
    once the war is on. */
function join(o: number, side: number, a: number, d: number, forced=false){
  const M=W.M, k=a*M+d;
  if (!forced) hostile(o,side===a ? d : a);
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
  on.traitor(o,from,false);
  if (leaderOf(from)===o){ W.leader[from]=0; W.ally[o*W.M+from]=W.ally[from*W.M+o]=0; on.independent(from,o); }
}
/** The enemy of a kingdom that joined the quarrel j. */
export const joinEnemy = (j: { side: number; a: number; d: number }) => j.side===j.a ? j.d : j.a;
/** The quarrels o joined. */
export const joinsOf = (o: number) => W.joins.filter(j => j.who===o);
/** A peace between a and b: the wars joined beside theirs end too, the same way. */
function peaceJoined(a: number, b: number, goals: boolean){
  const M=W.M, ends: [number, number][]=[];
  W.joins=W.joins.filter(j => { if (!((j.a===a && j.d===b) || (j.a===b && j.d===a))) return true; if (j.started) ends.push([j.who,joinEnemy(j)]); return false; });
  for (const [x,y] of ends) if (W.wars[x*M+y]) makePeace(x,y,goals);
}

/* ---------- a protectorate's wars ---------- */
function askLeader(p: number, d: number){
  if (W.approvals.some(q => q.p===p)) return;
  W.approvals.push({ p, d, at:W.tickN });
  on.approvalAsked(leaderOf(p),p,d);
}
export const approvalsFor = (l: number) => W.approvals.filter(q => leaderOf(q.p)===l);
/** Federation leader l approves (or refuses) its protectorate p's declaration of war: approved, it goes ahead (a crisis). */
export function approveWar(l: number, p: number, yes: boolean){
  const i=W.approvals.findIndex(q => q.p===p && leaderOf(p)===l); if (i<0) return false;
  const q=W.approvals[i]; W.approvals.splice(i,1);
  on.approvalAnswered(l,p,q.d,yes);
  if (yes) declareWar(p,q.d,true);
  return true;
}
/** A bot leader approves a protectorate's war if it is not on the enemy's side, and the two of them are well the stronger. */
function botApproves(l: number, p: number, d: number){
  const L=W.nations[l], P=W.nations[p], D=W.nations[d];
  if (allied(l,d) || napLeft(l,d)) return false;
  return L.strength+P.strength>D.strength*1.3;
}

/* ---------- bots ---------- */
/** A bot answers a call to arms: an offensive call if it borders the enemy (or is strong) and isn't busy with another
    war; a defensive one nearly always, the more so the less it fears the enemy. */
function botAnswerCall(c: Call){
  const O=W.nations[c.to], E=W.nations[c.defend ? c.a : c.d], r=W.srand();
  if (c.defend){ const fear=E.strength/Math.max(1,O.strength); return r<(fear>3 ? 0.45 : fear>1.5 ? 0.8 : 0.95); }
  if (warringNow(c.to)) return r<0.2;   // (busy with a war already)
  return (bordering(c.to,c.d) || O.strength>E.strength*0.5) && r<0.75;
}
/** Now and then a bot looks for a treaty: trade with a kingdom it borders (or any it can reach), a pact with a stronger neighbour, an
    alliance against a common danger, a federation when its odds are hopeless. */
function botDiplomacy(n: Nation){
  const id=n.id, M=W.M;
  // a protectorate grown strong (seven tenths of its overlord's might) and at peace may rise for its independence
  const lord=leaderOf(id);
  if (lord && !warringNow(id) && n.strength>0 && n.strength>=W.nations[lord].strength*0.7 && W.srand()<0.3){ cutTies(id,lord); return; }
  if (!n.embassies) return;
  const pool: number[]=[];
  if (freeEmbassy(id)<0) return;   // (every embassy holds a treaty)
  for (let o=1;o<M;o++){ const O=W.nations[o]; if (o!==id && O.alive && !atWar(id,o)) pool.push(o); }
  if (!pool.length) return;
  const near=pool.filter(o => W.contact[id*M+o]), from=near.length && W.srand()<0.75 ? near : pool;
  const o=from[(W.srand()*from.length)|0], O=W.nations[o];
  const toPlayer=O.isPlayer;
  if (toPlayer && W.proposals.some(p => p.to===o)) return;   // (one question at a time for the player)
  // bots ask each other only what they'd say yes to (no noise); the player is asked anything but a federation it has no need of
  const ask=(kind: number, sure=!toPlayer) => !treatyProblem(id,o,kind) && (!sure || !treatyAnswer(id,o,kind)) && proposeTreaty(id,o,kind);
  if (n.strength>0 && n.strength>O.strength*2 && ask(T_FED,true)) return;   // (a strong kingdom offers its shield to one facing ruin)
  if (!tradeOf(id,o) && tradesOf(id)<4 && ask(T_TRADE)) return;
  if (W.contact[id*M+o] && O.strength>n.strength*1.2 && ask(T_NAP)) return;
  if (W.contact[id*M+o] && alliesOf(id)<2 && W.srand()<0.4) ask(T_ALLY);
}

/* ---------- each tick ---------- */
export function updatePacts(){
  const N=W.nations, M=W.M, now=W.tickN;
  // an embassy whose treaty is over (run out, broken by war, a kingdom fallen) is free again (once a second)
  if (now%SEC===0) for (let i=1;i<M;i++){ const n=N[i]; if (n?.alive) for (const q of n.blds) if (pType[q]===B_EMBASSY && pOwner[q]===i && pEmb[q] && !holds(q)) untie(q); }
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
  // a rising whose protectorate or overlord has fallen is over
  for (let p=1;p<M;p++){ const l=W.indep[p]; if (l && (!N[p]?.alive || !N[l]?.alive || !(W.aggr[p*M+l] || W.wars[p*M+l]))) W.indep[p]=0; }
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
      if (!main && !crisis){ if (j.started && W.wars[j.who*M+e]) ended.push([j.who,e]); continue; }   // (it is over, its own way (a kingdom fallen): white peace for them)
      if (main && !j.started){
        j.started=true;
        if (!W.wars[j.who*M+e]){
          if (j.side===j.a) linkWar(j.who,e); else linkWar(e,j.who);
          on.joinedWar(j.who,e);
        }
      } else if (main && j.started && !W.wars[j.who*M+e]) continue;   // (it made its own peace)
      keep.push(j);
    }
    W.joins=keep;
    for (const [x,y] of ended) if (W.wars[x*M+y]) makePeace(x,y,false);
  }
  // a protectorate's declaration of war: a bot leader answers, silence is a refusal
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
    const n=N[i]; if (!n.alive || n.isPlayer || W.map===TUT_MAP) continue;   // (the tutorial's rival offers no treaties)
    if (!W.dipNext[i]){ W.dipNext[i]=now+((W.srand()*40*SEC)|0)+20*SEC; continue; }
    if (now<W.dipNext[i]) continue;
    W.dipNext[i]=now+30*SEC+((W.srand()*20*SEC)|0);
    botDiplomacy(n);
  }
}
warHooks.crisis=callAllies;
warHooks.askLeader=askLeader;
buildingHooks.embassyLost=embassyLost;
warHooks.peace=peaceJoined;

/* ---------- coalitions (since v125): kingdoms joined by alliances, each group one coalition ---------- */
export interface Coalition { key: number; name: string; members: number[]; strength: number }
/** Every coalition: the kingdoms linked by alliances (a federation is an alliance too), strongest first. Its name is the one given with its
    oldest named alliance; with none, its two founders' names ("Greece–Turkey Coalition"). Its key is its oldest member's id. */
export function coalitions(): Coalition[] {
  const M=W.M, seen=new Uint8Array(M), out: Coalition[]=[];
  for (let s=1;s<M;s++){
    if (seen[s] || !W.nations[s]?.alive) continue;
    const g=[s]; seen[s]=1;
    for (let i=0;i<g.length;i++){ const a=g[i]; for (let b=1;b<M;b++) if (!seen[b] && W.ally[a*M+b] && W.nations[b]?.alive){ seen[b]=1; g.push(b); } }
    if (g.length<2) continue;
    let named='', namedAt=Infinity, fa=0, fb=0, firstAt=Infinity;
    for (const a of g) for (const b of g){
      if (a>=b || !W.ally[a*M+b]) continue;
      const at=W.allyAt[a*M+b], nm=W.allyName[a*M+b];
      if (at<firstAt || (at===firstAt && a*M+b<fa*M+fb)){ firstAt=at; fa=a; fb=b; }
      if (nm && at<namedAt){ namedAt=at; named=nm; }
    }
    g.sort((p,q) => W.nations[q].strength-W.nations[p].strength || p-q);
    const strength=g.reduce((k,o) => k+W.nations[o].strength,0);
    out.push({ key:Math.min(...g), name:named || `${W.nations[fa].name}–${W.nations[fb].name} Coalition`, members:g, strength });
  }
  return out.sort((p,q) => q.strength-p.strength || p.key-q.key);
}
