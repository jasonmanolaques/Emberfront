/* ---------- the Grand Ducat's clock, its sides and its world war (since v200; the rules: sim/grand.ts) ----------
   Each tick (sim.ts tickSteps) after the diplomacy: a claim that has stood its 4 minutes wins, one whose claimant fell lapses; while the world
   takes sides the bots choose theirs (each when its time comes: a coalition's member after its leader), and when the 2 minutes are up the
   rest are put where they even the sides out, the wars within a side end, the sides become two coalitions, and every kingdom of one is at
   war with every kingdom of the other. The world war ends when a side's leader falls or yields; then the wars across the sides end a few a
   tick, the winners keeping what they occupy (the losers' gains go back). Once a second the bots that can claim, or rise against a claim, do. */
import { GAME_SPEED } from '../core/constants';
import { W } from './state';
import { on } from './events';
import { colourGap } from '../core/countries';
import { allied, atWar, makePeaceSteps, forceWar } from './war';
import { sever, formSides, protectoratesOf, coalLeadOf } from './pacts';
import { GD_NONE, GD_CLAIM, GD_RALLY, GD_WAR, GD_WON, GD_CLAIM_TICKS, GD_RALLY_TICKS, S_DUCAT, S_RIVAL, grandOn, sideLand, claimProblem, rivalProblem,
  sideProblem, yieldProblem, sideStrength, otherSide, boundTo, hush, type GrandHow } from './grand';

const SEC = 10*GAME_SPEED;
const BOT_FIRST = 8*SEC, BOT_SPREAD = 62*SEC;   // a bot takes its side 8 to 70 s into the 2 minutes...
const FOLLOW = 3*SEC, OWN_WAY = 95*SEC;         // ...a coalition's member 3 s after its leader, or on its own after 95 s if the leader hasn't
const PEACE_A_TICK = 4;                         // the wars across the sides ended a tick, after the win
const YIELD_EVERY = 5*SEC, YIELD_AT = 0.35;     // a bot leading a side yields with its castle besieged and its side under 35% of the other's might
/** War weariness (a bot leading a side): it yields too once its side, the weaker, has lost this much of its share of the two sides' land since
    the world war began: 15 points at first, half a point less each minute, 4 at the least. (In a 64-kingdom bot match the even sides fought
    35 minutes and more with neither castle falling; with this the weaker yields some 15 to 20 minutes in.) */
const WEARY_START = 0.15, WEARY_PER_MIN = 0.005, WEARY_MIN = 0.04;
export const weariness = (minutes: number) => Math.max(WEARY_MIN, WEARY_START-WEARY_PER_MIN*minutes);
/** The Crown's share of the two sides' land (a half while neither holds any). */
export function crownShare(){ const a=sideLand(S_DUCAT), b=sideLand(S_RIVAL); return a+b ? a/(a+b) : 0.5; }

/* ---------- what the kingdoms do (commands, and the bots) ---------- */
/** o claims the Grand Ducat: the clock of 4 minutes starts, and the world sees it. */
export function claimGrand(o: number){
  if (claimProblem(o)) return false;
  const g=W.gd; g.phase=GD_CLAIM; g.ducat=o; g.rival=0; g.at=W.tickN; g.side.fill(0); g.chose.fill(0);
  on.grandClaimed(o);
  return true;
}
/** o rises as the Grand Rival: every tie between it and the claimant is cut, each leads a side (its protectorates on it), and the world
    takes sides for 2 minutes. */
export function riseRival(o: number){
  if (rivalProblem(o)) return false;
  const g=W.gd, D=g.ducat, N=W.nations;
  sever(o,D);
  g.phase=GD_RALLY; g.rival=o; g.at=W.tickN;
  g.side.fill(0); g.chose.fill(0); g.botAt.fill(0);
  leadersApart(D,o);
  setSide(D,S_DUCAT); setSide(o,S_RIVAL);
  for (let k=1;k<W.M;k++){ const n=N[k]; if (n?.alive && !n.isPlayer && !g.side[k]) g.botAt[k]=W.tickN+BOT_FIRST+((W.srand()*BOT_SPREAD)|0); }
  on.grandRival(o,D);
  return true;
}
/** o (and its protectorates) on side s, each in a shade of its leader's colour (the leaders keep their own). */
function setSide(o: number, s: number, auto=false){
  const g=W.gd, at=auto ? -1 : W.tickN;
  g.side[o]=s; g.chose[o]=at; paintSide(o);
  const ps=protectoratesOf(o); for (let i=0;i<ps.length;i++){ const p=ps[i]; if (!g.side[p]){ g.side[p]=s; g.chose[p]=at; paintSide(p); } }
}

/* ---------- the sides' colours (since v201) ----------
   A kingdom that takes a side takes a shade of its leader's colour: on the map the world war is two colours, the two leaders and round each
   its allies, each a little lighter or darker, warmer or cooler, so that one can still be told from the next. Of the shades below each
   takes one that stands out from the kingdoms beside it, its side's shades spread among them (paintSide). Worked out with + - * / alone: the same in
   every browser. */
const SHADES: readonly (readonly [number, number, number])[] = [   // [hue turned (degrees), lightness added, saturation times]
  [0,-0.11,1], [0,0.11,0.92], [12,-0.04,1], [-12,0.04,1], [0,-0.2,1.05], [0,0.2,0.85],
  [20,-0.12,0.95], [-20,0.12,0.95], [8,0.17,0.8], [-8,-0.17,1.05], [26,0.03,0.9], [-26,-0.03,0.9],
];
/** A colour's hue (degrees), saturation and lightness. */
function hsl(hex: string): [number, number, number] {
  const r=parseInt(hex.slice(1,3),16)/255, g=parseInt(hex.slice(3,5),16)/255, b=parseInt(hex.slice(5,7),16)/255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, d=mx-mn;
  if (!d) return [0,0,l];
  const s=l>0.5 ? d/(2-mx-mn) : d/(mx+mn), h=mx===r ? (g-b)/d+(g<b ? 6 : 0) : mx===g ? (b-r)/d+2 : (r-g)/d+4;
  return [h*60,s,l];
}
/** The colour of hue h (degrees), saturation s and lightness l, as #rrggbb. */
export function hslHex(h: number, s: number, l: number){
  const H=(((h%360)+360)%360)/360, q=l<0.5 ? l*(1+s) : l+s-l*s, p=2*l-q;
  const f=(t: number) => { if (t<0) t+=1; if (t>1) t-=1; return t<1/6 ? p+(q-p)*6*t : t<1/2 ? q : t<2/3 ? p+(q-p)*(2/3-t)*6 : p; };
  const ch=(v: number) => Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0');
  return '#'+ch(f(H+1/3))+ch(f(H))+ch(f(H-1/3));
}
/** The shades of a leader's colour a member of its side may take (sideShades(hex)[i] for SHADES[i]). */
export function sideShades(hex: string){
  const [h,s,l0]=hsl(hex), l=Math.max(0.2,Math.min(0.8,l0)), out: string[]=[];   // (from a white or a black a little toward the middle: room for shades)
  for (let i=0;i<SHADES.length;i++){
    const v=SHADES[i]; let dl=v[1];
    if (l+dl>0.84) dl=-dl*0.6-0.06; else if (l+dl<0.16) dl=-dl*0.6+0.06;   // (a leader near white goes darker instead, one near black lighter)
    out.push(hslHex(h+v[0],Math.min(1,s*v[2]),Math.max(0.16,Math.min(0.84,l+dl))));
  }
  return out;
}
/** Side member o takes a shade of its leader's colour: one that stands out from the kingdoms beside it on the map (and from its leader), up
    to NEAR_ENOUGH apart; of those, one fewer of its side have, and one nearer its leader's own (a slight variant, not the darkest or the
    palest of them all). */
const NEAR_ENOUGH = 0.2, PER_USE = 0.025, FROM_LEADER = 0.12;
function paintSide(o: number){
  const g=W.gd, N=W.nations, M=W.M, s=g.side[o], L=s===S_DUCAT ? g.ducat : s===S_RIVAL ? g.rival : 0, F=s===S_DUCAT ? g.rival : g.ducat, n=N[o];
  if (!n || !L || o===L || !N[L]) return;
  const shades=sideShades(N[L].hex);
  let best=shades[0], bs=-1e9;
  for (let i=0;i<shades.length;i++){
    const c=shades[i], lead=colourGap(c,N[L].hex);
    let near=Math.min(NEAR_ENOUGH,lead);
    if (F && N[F]) near=Math.min(near,colourGap(c,N[F].hex));
    let uses=0;
    for (let k=1;k<M;k++){
      if (k===o || !N[k]?.alive) continue;
      if (W.contact[o*M+k]) near=Math.min(near,colourGap(c,N[k].hex));
      if (g.side[k]===s && N[k].hex===c) uses++;
    }
    const sc=near-PER_USE*uses-FROM_LEADER*lead;
    if (sc>bs+1e-9){ bs=sc; best=c; }
  }
  if (best!==n.hex){ n.hex=best; on.kingdomRecoloured(o); }
}
/** The two leaders' colours too alike to tell the sides apart (since v201): the rival's is turned to the other side of the colour wheel. */
const LEADS_APART = 0.3;
function leadersApart(d: number, r: number){
  const N=W.nations; if (!N[d] || !N[r] || colourGap(N[d].hex,N[r].hex)>=LEADS_APART) return;
  const [h,s,l]=hsl(N[r].hex);
  N[r].hex=hslHex(h+180,Math.max(0.45,s),Math.max(0.35,Math.min(0.6,l))); on.kingdomRecoloured(r);
}
/** o takes side s (for good). */
export function chooseSide(o: number, s: number){
  if (sideProblem(o,s)) return false;
  setSide(o,s); on.grandSide(o,s,false);
  return true;
}
/** o, a side's leader, capitulates: the other leader is the Grand Ducat. */
export function capitulate(o: number){
  if (yieldProblem(o)) return false;
  const g=W.gd; win(o===g.ducat ? g.rival : g.ducat,'yield');
  return true;
}
/** w is the Grand Ducat (how: its claim stood its time, the other leader fell, or yielded). A world war under way ends: every war across the
    sides is queued for peace. */
function win(w: number, how: GrandHow){
  const g=W.gd, M=W.M, N=W.nations, war=g.phase===GD_WAR;
  g.phase=GD_WON; g.winner=w; g.loser=how==='time' ? 0 : w===g.ducat ? g.rival : g.ducat; g.how=how; g.wonAt=W.tickN; g.peace=[]; g.ended=0;
  if (war){
    const ws=g.side[w];
    for (let a=1;a<M;a++){ if (!N[a]?.alive || !g.side[a]) continue; for (let b=a+1;b<M;b++){
      if (!N[b]?.alive || !g.side[b] || g.side[a]===g.side[b] || !W.wars[a*M+b]) continue;
      g.peace.push(g.side[a]===ws ? a*M+b : b*M+a);   // (the winner's side first: its occupations are what change hands)
    } }
  }
  on.grandWon(w,how,g.loser);
}

/* ---------- the bots ---------- */
/** The side bot o takes: with its friends and against its foes (the two leaders' allies and enemies, its neighbours' and coalition's choices),
    toward the weaker side, and a little at random; 0 if it has no reason to prefer either (then it waits, and is put where it evens the sides
    out when the time is up). */
const INDIFFERENT = 1;
function botSide(o: number){
  const g=W.gd, M=W.M, N=W.nations, sc=[0,0,0];
  for (let s=S_DUCAT;s<=S_RIVAL;s++){
    const L=s===S_DUCAT ? g.ducat : g.rival;
    if (allied(o,L)) sc[s]+=3;
    if (atWar(o,L) || W.aggr[o*M+L] || W.aggr[L*M+o]) sc[s]-=3;
    if (W.tickN-W.grudge[o*M+L]<3000) sc[s]-=1;   // (L went to war against it in the last 2.5 minutes)
    if (W.contact[o*M+L]) sc[s]+=0.8;              // (its neighbour: safer at its side than at its throat)
  }
  let near=0; const by=[0,0,0];
  for (let k=1;k<M;k++){
    if (k===o || !N[k]?.alive || !g.side[k]) continue;
    if (W.contact[o*M+k]){ near++; by[g.side[k]]++; }
    if (allied(o,k)) sc[g.side[k]]+=1.2;
    else if (atWar(o,k)) sc[g.side[k]]-=1.2;
  }
  if (near){ sc[S_DUCAT]+=1.5*by[S_DUCAT]/near; sc[S_RIVAL]+=1.5*by[S_RIVAL]/near; }
  const a=sideStrength(S_DUCAT), b=sideStrength(S_RIVAL), t=a+b+1;
  sc[S_DUCAT]+=2*(b-a)/t+(W.srand()-0.5)*0.8; sc[S_RIVAL]+=2*(a-b)/t+(W.srand()-0.5)*0.8;
  if (Math.abs(sc[S_DUCAT]-sc[S_RIVAL])<INDIFFERENT) return 0;
  return sc[S_DUCAT]>sc[S_RIVAL] ? S_DUCAT : S_RIVAL;
}
/** The bots whose time to choose has come choose. */
function botsChoose(){
  const g=W.gd, N=W.nations, now=W.tickN;
  for (let o=1;o<W.M;o++){
    const n=N[o]; if (!n?.alive || n.isPlayer || g.side[o] || !g.botAt[o] || now<g.botAt[o] || boundTo(o)) continue;
    const L=coalLeadOf(o);
    if (L && L!==o){   // (a coalition's member goes with its leader, once the leader has chosen)
      if (g.side[L]){ chooseSide(o,g.side[L]); continue; }
      if (now-g.at<OWN_WAY){ g.botAt[o]=now+FOLLOW; continue; }   // (its leader has not chosen yet: a look again in 3 s)
    }
    const s=botSide(o);
    if (s) chooseSide(o,s); else g.botAt[o]=0;   // (no reason either way: it waits for the time to run out)
  }
}
/** Once a second: a bot with the ducats claims the Grand Ducat, or rises against the claim. */
function botsClaim(){
  const g=W.gd, N=W.nations;
  for (let o=1;o<W.M;o++){
    const n=N[o]; if (!n?.alive || n.isPlayer) continue;
    if (g.phase===GD_NONE && !claimProblem(o)){ claimGrand(o); continue; }
    if (g.phase===GD_CLAIM && !rivalProblem(o)){ riseRival(o); return; }
  }
}
/** A bot leading a side with its castle besieged and its side hopeless yields (checked every 5 s). */
function botsYield(){
  const g=W.gd, N=W.nations;
  for (const L of [g.ducat, g.rival]){
    const n=N[L]; if (!n?.alive || n.isPlayer || g.phase!==GD_WAR) continue;
    const s=g.side[L], mine=sideStrength(s), theirs=sideStrength(otherSide(s));
    if (W.siege[L] && mine<YIELD_AT*theirs){ capitulate(L); return; }
    const share=s===S_DUCAT ? crownShare() : 1-crownShare(), share0=s===S_DUCAT ? g.share0 : 1-g.share0;
    if (mine<=theirs && share0-share>=weariness((W.tickN-g.at)/(60*SEC))){ capitulate(L); return; }   // (worn out: since v200)
  }
}

/* ---------- when the time is up: the world war ---------- */
/** The kingdoms that have not chosen go where they even the sides out (the strongest first, each to the weaker side; a federation as one). */
function balance(){
  const g=W.gd, N=W.nations, M=W.M;
  for (let o=1;o<M;o++){ const l=boundTo(o); if (N[o]?.alive && !g.side[o] && l && g.side[l]){ g.side[o]=g.side[l]; g.chose[o]=-1; paintSide(o); } }   // (an overlord's side, chosen before it became one)
  const units: { ms: number[]; str: number; id: number }[]=[];
  for (let o=1;o<M;o++){
    if (!N[o]?.alive || g.side[o] || boundTo(o)) continue;
    const ms=[o, ...protectoratesOf(o).filter(p => !g.side[p])];
    units.push({ ms, str: ms.reduce((k,m) => k+N[m].strength,0), id: o });
  }
  for (let o=1;o<M;o++) if (N[o]?.alive && !g.side[o] && !units.some(u => u.ms.includes(o))) units.push({ ms:[o], str:N[o].strength, id:o });   // (a protectorate whose overlord is somehow sided elsewhere: on its own)
  units.sort((p,q) => q.str-p.str || p.id-q.id);
  let a=sideStrength(S_DUCAT), b=sideStrength(S_RIVAL), ca=0, cb=0;
  for (let o=1;o<M;o++) if (N[o]?.alive){ if (g.side[o]===S_DUCAT) ca++; else if (g.side[o]===S_RIVAL) cb++; }
  for (let i=0;i<units.length;i++){
    const u=units[i], s=a<b ? S_DUCAT : b<a ? S_RIVAL : ca<=cb ? S_DUCAT : S_RIVAL;
    for (let j=0;j<u.ms.length;j++){ const m=u.ms[j]; g.side[m]=s; g.chose[m]=-1; paintSide(m); on.grandSide(m,s,true); }
    if (s===S_DUCAT){ a+=u.str; ca+=u.ms.length; } else { b+=u.str; cb+=u.ms.length; }
  }
}
/** The world war begins: the sides evened out, the wars within a side over, two coalitions, and war across them. */
function* worldWarSteps(): Generator<void, void, void> {
  const g=W.gd, N=W.nations, M=W.M, D=g.ducat, R=g.rival;
  balance();
  hush.on=true;
  try {
    for (let a=1;a<M;a++) for (let b=a+1;b<M;b++){
      if (!N[a]?.alive || !N[b]?.alive || g.side[a]!==g.side[b]) continue;
      W.aggr[a*M+b]=W.aggr[b*M+a]=0;   // (a quarrel within a side is called off)
      if (W.wars[a*M+b]){ yield* makePeaceSteps(a,b,false); yield; }   // (a war within a side ends: white peace)
    }
  } finally { hush.on=false; }
  if (!N[D]?.alive || !N[R]?.alive) return;   // (a leader fell meanwhile: decided at the next tick)
  formSides(D,R,`Crown of ${N[D].name}`,`League of ${N[R].name}`);
  for (let a=1;a<M;a++) for (let b=a+1;b<M;b++) if (N[a]?.alive && N[b]?.alive && g.side[a] && g.side[b] && g.side[a]!==g.side[b]) forceWar(a,b);
  g.phase=GD_WAR; g.at=W.tickN; g.share0=crownShare();
  on.grandWar(D,R);
}

/* ---------- each tick ---------- */
export function* grandSteps(): Generator<void, void, void> {
  if (!grandOn()) return;
  const g=W.gd, N=W.nations, now=W.tickN;
  if (now%SEC===0 && (g.phase===GD_NONE || g.phase===GD_CLAIM)) botsClaim();
  switch (g.phase){
    case GD_CLAIM:
      if (!N[g.ducat]?.alive){ const o=g.ducat; g.phase=GD_NONE; g.ducat=0; g.at=now; on.grandLapsed(o); break; }   // (a claimant fallen has claimed nothing)
      if (now-g.at>=GD_CLAIM_TICKS) win(g.ducat,'time');
      break;
    case GD_RALLY:
      if (!N[g.ducat]?.alive || !N[g.rival]?.alive){ win(N[g.ducat]?.alive ? g.ducat : g.rival,'fall'); break; }
      botsChoose();
      if (now-g.at>=GD_RALLY_TICKS) yield* worldWarSteps();
      break;
    case GD_WAR:
      if (!N[g.ducat]?.alive || !N[g.rival]?.alive){ win(N[g.ducat]?.alive ? g.ducat : g.rival,'fall'); break; }
      if (now%YIELD_EVERY===0) botsYield();
      break;
    case GD_WON:
      if (g.peace.length){
        hush.on=true;
        try {
          for (let k=0;k<PEACE_A_TICK && g.peace.length;k++){
            const p=g.peace.shift()!, a=(p/W.M)|0, b=p%W.M;
            if (W.wars[p] && N[a]?.alive && N[b]?.alive) yield* makePeaceSteps(a,b,true,a);   // (a of the winning side keeps what it occupies; b's gains go back)
            g.ended++;
          }
        } finally { hush.on=false; }
        if (!g.peace.length) on.grandPeace(g.winner);
      }
      break;
  }
}
