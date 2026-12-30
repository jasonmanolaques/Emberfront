/* ---------- the tutorial's match (since v161): two kingdoms on the tutorial map, and Varn's moves on cue ----------
   The player's kingdom is founded in Hearthmoor (the kingdom of Hearthmoor itself, unless a nation was chosen in the menu: since v162), Varn
   in Varnholt with Marchfield beside it; a third kingdom, Lysmark, waits unborn and is founded beside Varnholt once Varn has fallen, for
   the lessons in diplomacy (since v162). Varn is a kingdom like any other but thinks
   nothing for itself: it never expands, builds, offers treaties or goes to war (its next thought is never due). What it does, the guide
   (ui/tutorial.ts) asks of it here: it raises a small army when war is near, and counter-attacks when Marchfield falls. The helpers below
   also let the guide top up the player's treasury and stores, and stand in for a step the player skips (a building put up, research done). */
import { PW, PH, NP, TW, B_EMBASSY, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_FARM, B_PLANTATION, B_QUARRY, B_COPPERMINE } from '../core/constants';
import { W, pType, pOwner, pCenter, pElite, pArch, pBuild, owner, type Nation } from './state';
import { makeNation, placeCastle, findBlock, tellApart } from './sim';
import { resetWar, armyOrder, armyOf, orderFor, A_HOME } from './war';
import { warmWays } from './roads';
import { resetStories } from './story';
import { allocIsles } from './naval';
import { RG, region, resetRegions, cedeRegion } from './regions';
import { setOwner, settleRegion, bids, freeIn } from './territory';
import { scanContacts, census } from './census';
import { build, placeProblem, structureOf, costFor, eliteStructure } from './buildings';
import { units, unitAt } from './army';
import { COUNTRIES, FANTASY, countryByCode, colourGap, type Country } from '../core/countries';
import { TUT_SPOTS, TUT_HOME, TUT_ENEMY, TUT_BORDER, TUT_FIRST, TUT_BID, TUT_FRIEND, TUT_FRIEND_AT } from './tutmap';

export const TUT_PLAYER = 1, TUT_RIVAL = 2;
export { TUT_FRIEND };
export const RIVAL_NAME = 'Varn', FRIEND_NAME = 'Lysmark';
/** Is the player the generic kingdom of Hearthmoor (no nation chosen in the menu: since v162)? */
export let tutGeneric = true;
export const TUT_ELITE = 1;            // the Hoplites: Hearthmoor and Oakmere stand in for their key provinces (sim/tutmap.ts)

/** The id of the tutorial region with this name (0 if there is none: another map). */
export const tutRegion = (name: string) => Math.max(0,RG.names.indexOf(name));
export const homeRegion = () => tutRegion(TUT_HOME), firstRegion = () => tutRegion(TUT_FIRST), borderRegion = () => tutRegion(TUT_BORDER), enemyRegion = () => tutRegion(TUT_ENEMY), bidRegion = () => tutRegion(TUT_BID);

/** Founds the two kingdoms on the tutorial map (just made by newWorld): the player's with flag `me`, named `nick` if given, building in
    `style` (with no flag chosen, the kingdom of Hearthmoor: since v162); Varn in a flag that tells it apart; and Lysmark, unborn till the
    end. Returns false if a castle had no room. */
export function startTutorial(me: Country | undefined, nick: string, style: string){
  tutGeneric=!me;
  const mine=me ?? countryByCode.get('GRF') ?? COUNTRIES[0];
  const rivalK=['DRG','RAV','STM','NIG','BLD'].map(c => countryByCode.get(c)).find(k => k && k.code!==mine.code && colourGap(k.hex,mine.hex)>=0.3) ?? FANTASY[0];
  const friendK=['OWL','SUN','ELK','LYN','FOX'].map(c => countryByCode.get(c)).find(k => k && k.code!==mine.code && k.code!==rivalK.code && colourGap(k.hex,mine.hex)>=0.25 && colourGap(k.hex,rivalK.hex)>=0.25)
    ?? COUNTRIES.find(k => k.code!==mine.code && k.code!==rivalK.code && colourGap(k.hex,mine.hex)>=0.3 && colourGap(k.hex,rivalK.hex)>=0.3) ?? FANTASY[1];
  const P=makeNation(TUT_PLAYER,mine,true), R=makeNation(TUT_RIVAL,rivalK,false), F=makeNation(TUT_FRIEND,friendK,false);
  if (tutGeneric){ P.name=TUT_HOME; P.nick=TUT_HOME; }
  else if (nick){ P.name=nick; P.nick=nick; }
  if (style) P.style=style;
  R.name=RIVAL_NAME; R.nextThink=1e12; R.nextWar=1e12; R.nextOffer=1e12; R.nextSea=1e12; R.soldierShare=0; R.gold=5000;
  F.name=FRIEND_NAME; F.nextThink=1e12; F.nextWar=1e12; F.nextOffer=1e12; F.nextSea=1e12; F.soldierShare=0; F.alive=false;   // (unborn: founded by foundFriend)
  P.gold=400;
  W.nations.push(P,R,F); tellApart(W.nations);
  W.M=W.nations.length; W.contact=new Int32Array(W.M*W.M);
  resetWar(W.M); resetStories(W.M); allocIsles(); resetRegions(W.M); warmWays();
  for (let $i=0, $L=[[P,TUT_HOME],[R,TUT_ENEMY]] as const; $i<$L.length; $i++){ const $e=$L[$i], n=$e[0], name=$e[1];
    const s=TUT_SPOTS.find(p => p.name===name)!, r=tutRegion(name);
    const b=findBlock(s.x,s.y,8); if (!b || !r) return false;
    placeCastle(n,b[0],b[1]);
    cedeRegion(r,n.id);
  }
  cedeRegion(borderRegion(),TUT_RIVAL);
  scanContacts(true); census();
  return true;
}

/** Varn's barracks modules (plots), counted on the map. */
export const rivalModules = () => (W.nations[TUT_RIVAL]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===TUT_RIVAL).length;
/** Each second or so (the guide calls it): Varn keeps a treasury and as many people under arms as fill its barracks, no more. */
export function rivalUpkeep(){
  const R=W.nations[TUT_RIVAL]; if (!R?.alive) return;
  R.gold=Math.max(R.gold,2000);
  const people=R.villagers+R.soldiers, room=rivalModules()*5;
  R.soldierShare=room && people ? Math.min(0.6,room/Math.max(room,people)) : 0;
}
/** Varn raises its army: `k` barracks modules side by side near its castle (once: 5 men each). Returns true if it has them. */
export function rivalArms(k=2){
  const R=W.nations[TUT_RIVAL]; if (!R?.alive) return false;
  if (rivalModules()) return true;
  R.stock=[Math.max(R.stock[0],200),Math.max(R.stock[1],200),Math.max(R.stock[2],200)];
  const c=R.capPlot, cx=c%PW, cy=(c/PW)|0;
  for (let rad=2;rad<9;rad++) for (let dy=-rad;dy<=rad;dy++) for (let dx=-rad;dx<=rad;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==rad) continue;
    const x=cx+dx, y=cy+dy; if (x<0 || y<0 || x+1>=PW || y>=PH) continue;
    const q=y*PW+x;
    if (placeProblem(R,q,B_BARRACKS) || (k>1 && placeProblem(R,q+1,B_BARRACKS))) continue;
    build(R,q,B_BARRACKS); if (k>1) build(R,q+1,B_BARRACKS);
    rivalUpkeep();
    return true;
  }
  return false;
}
/** Varn's army in the field or at home (the one of its barracks), if it has one. */
export const rivalArmy = () => W.armies.find(x => x.o===TUT_RIVAL && !x.garrison);
/** Varn's army marches on region r: to take it back if it is Varn's own and occupied, else to attack it. */
export function rivalAttack(r: number){
  const x=rivalArmy(); if (!x) return false;
  return armyOrder(TUT_RIVAL,x.id,orderFor(TUT_RIVAL,x.id,r),r);
}
/** How many soldiers kingdom o has in its barracks' armies, at home or away. */
export function menOf(o: number){ let k=0; for (let $i=0, $L=units[o] ?? []; $i<$L.length; $i++) { const u=$L[$i]; k+=u.members.length; } return k; }
export const rivalHome = () => { const x=rivalArmy(); return !x || x.mode===A_HOME; };

/** Varn's castle garrison thinned to k men (some of them marched with its army): it grows back one man in 30 s. */
export function thinGarrison(k=4){ const g=W.garHp[TUT_RIVAL]; if (g && g.length>k) g.length=k; }
/** The player's treasury and stores brought up to at least these (the guide's gifts: so a lesson never waits on the economy). */
export function topUp(n: Nation, gold: number, goods: number[]=[0,0,0]){
  n.gold=Math.max(n.gold,gold);
  for (let g=0;g<3;g++) n.stock[g]=Math.max(n.stock[g],goods[g] ?? 0);
}
/** Enough of each good to build one `type` (an elite's barracks: `elite`'s), plus a little. */
export function priceOf(n: Nation, type: number, elite=0){
  const s=type===B_ELITE ? eliteStructure(elite) : structureOf(type); if (!s) return [0,0,0];
  return costFor(n,s).map(c => c ? c+2 : 0);
}

/* ---------- standing in for the player (a skipped step) ---------- */
const ring = (c: number, rad: number, f: (q: number) => boolean) => {
  const cx=c%PW, cy=(c/PW)|0;
  for (let r=1;r<=rad;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    const x=cx+dx, y=cy+dy; if (x<0 || y<0 || x>=PW || y>=PH) continue;
    if (f(y*PW+x)) return true;
  }
  return false;
};
/** Puts up a `type` for kingdom n on the nearest free plot to its castle (or, with `beside`, to a plot beside one of these plots), paying
    for it from the guide's gift. Returns true if it stands. */
export function autoBuild(n: Nation, type: number, beside: number[]=[], elite=0){
  topUp(n,n.gold,priceOf(n,type,elite).map((c,g) => c+n.stock[g]));
  const put=(q: number) => !placeProblem(n,q,type,'houses') && build(n,q,type,'houses',elite);   // (over its own houses, as the player may; never over another building)
  if (beside.length){
    const w=type===B_PLANTATION || type===B_QUARRY || type===B_COPPERMINE ? 2 : 1;   // (a gatherer is 2×2 plots: the one beside it starts two plots along)
    for (let $i=0, $L=beside; $i<$L.length; $i++) { const b=$L[$i]; for (let $i=0, $L=w===2 ? [b+2, b-2] : [b+1, b-1, b-PW, b+PW]; $i<$L.length; $i++){ const q=$L[$i];
      if (q<0 || q>=NP || Math.abs((q%PW)-(b%PW))>w) continue;
      if (put(q)) return true;
    } }
  }
  return ring(n.capPlot,14,q => !placeProblem(n,q,type) && build(n,q,type,'none',elite));
}
/** The player's main army: the barracks with the most modules, if any. */
export function mainUnit(o=TUT_PLAYER){
  let best: (typeof units)[number][number] | undefined;
  for (let $i=0, $L=units[o] ?? []; $i<$L.length; $i++) { const u=$L[$i]; if (!best || u.plots.length>best.plots.length) best=u; }
  return best;
}
/** Region of the plot q. */
export const plotRegion = (q: number) => region[pCenter[q]];
/** Is there a building of `type` (its main plot) of kingdom o standing in region r? */
export function standsIn(o: number, type: number, r: number){
  for (let $i=0, $L=W.nations[o]?.blds ?? []; $i<$L.length; $i++) { const q=$L[$i]; if (pType[q]===type && pOwner[q]===o && plotRegion(q)===r) return true; }
  return false;
}
/** The plots of o's barracks that are elite (or archer) barracks. */
export const eliteBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && pElite[q]);
export const archerBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && pArch[q]);
export const plainBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && !pArch[q] && !pElite[q]);
export { unitAt, armyOf, TW };
export const KINDS = { B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_FARM, B_PLANTATION, B_QUARRY };

/* ---------- Brightwell: Varn's bid for it, and its answers to the player's (since v162) ---------- */
/** Varn's settlers take a share of Brightwell, a little at a time from its border (the guide calls it until it holds `share` of it).
    Returns true once it does. */
export function rivalSettles(share=0.25, step=40){
  const r=bidRegion(); if (!r) return true;
  const M=W.M, want=Math.round(RG.land[r]*share);
  let have=W.rCount[r*M+TUT_RIVAL]; if (have>=want) return true;
  // the free tiles of Brightwell beside Varn's land, then beside those: a front that moves in from Marchfield
  for (let k=0;k<step && have<want;k++){
    let best=-1;
    for (let i=RG.start[r];i<RG.start[r+1] && best<0;i++){
      const t=RG.tiles[i]; if (owner[t]) continue;
      const x=t%TW; if ((x>0 && owner[t-1]===TUT_RIVAL) || (x<TW-1 && owner[t+1]===TUT_RIVAL) || owner[t-TW]===TUT_RIVAL || owner[t+TW]===TUT_RIVAL) best=t;
    }
    if (best<0) break;
    setOwner(best,TUT_RIVAL); have++;
  }
  census();
  return have>=want;
}
/** Varn answers the player's push into its ground in Brightwell with a smaller purse of its own (a little resistance: the player wins the
    tug-of-war). Returns true if it answered. */
export function rivalAnswers(part=0.45, most=160){
  const r=bidRegion(), R=W.nations[TUT_RIVAL]; if (!r || !R?.alive || W.rOwner[r] || freeIn(r)>0) return false;
  if (!W.rCount[r*W.M+TUT_RIVAL]) return false;
  const b=bids().find(x => x.o===TUT_PLAYER && x.r===r); if (!b || b.gold<20) return false;
  if (W.attacks.some(A => !A.done && A.att===TUT_RIVAL && A.reg===r)) return false;
  R.gold=Math.max(R.gold,2000);
  return settleRegion(TUT_RIVAL,r,Math.min(most,Math.floor(b.gold*part)));
}

/* ---------- Lysmark, the kingdom met at the end (since v162) ---------- */
/** Founds Lysmark in a region beside Varnholt (the first of TUT_FRIEND_AT not the player's; with all of them the player's, the first is
    taken from it): its castle, an embassy, a plantation and a quarry. Returns true if it stands. */
export function foundFriend(){
  const F=W.nations[TUT_FRIEND]; if (!F) return false;
  if (F.alive) return true;
  const name=TUT_FRIEND_AT.find(n => W.rOwner[tutRegion(n)]!==TUT_PLAYER) ?? TUT_FRIEND_AT[0], r=tutRegion(name), s=TUT_SPOTS.find(p => p.name===name)!;
  if (!r || !s) return false;
  F.alive=true; F.gold=3000; F.stock=[300,300,300];
  cedeRegion(r,TUT_FRIEND);
  const b=findBlock(s.x,s.y,10); if (!b){ F.alive=false; return false; }
  placeCastle(F,b[0],b[1]);
  cedeRegion(r,TUT_FRIEND);
  census();
  for (let $i=0, $L=[B_EMBASSY, B_PLANTATION, B_QUARRY]; $i<$L.length; $i++) { const type=$L[$i]; autoBuild(F,type); }
  scanContacts(true); census();
  return true;
}

/* ---------- the places the guide shows for a building (holograms: since v162) ---------- */
/** A square of 4×4 plots of kingdom o's own land, every 2×2 of it free for a resource building, away from its castle and from every
    region's works (where a resource building could never join its neighbours), nearest the castle; avoiding the plots in `skip`. Its
    top-left plot, or -1. */
export function gatherBlock(o: number, skip: number[]=[]){
  const n=W.nations[o]; if (!n?.alive) return -1;
  const cx=n.capPlot%PW, cy=(n.capPlot/PW)|0;
  // the works of every region, and the castle, each with a plot of margin round it: no square may come that close
  const keep: [number, number][]=[[cx,cy]];
  for (let r=1;r<RG.n;r++){ const site=RG.site[r]; if (site>=0) keep.push([site%PW,(site/PW)|0]); }
  const near=(x: number, y: number) => keep.some(([kx,ky]) => x+3>=kx-1 && x<=kx+2 && y+3>=ky-1 && y<=ky+2);
  let best=-1, bd=Infinity;
  for (let y=Math.max(0,cy-16);y<=Math.min(PH-4,cy+16);y++) for (let x=Math.max(0,cx-16);x<=Math.min(PW-4,cx+16);x++){
    const d=Math.hypot(x+1.5-cx-0.5,y+1.5-cy-0.5); if (d>=bd || near(x,y)) continue;
    const q=y*PW+x;
    let ok=true;
    for (let dy=0;dy<4 && ok;dy++) for (let dx=0;dx<4 && ok;dx++){ const k=q+dy*PW+dx; if (!pBuild[k] || owner[pCenter[k]]!==o || skip.includes(k)) ok=false; }
    for (let $i=0, $L=[[0,0],[2,0],[0,2],[2,2]]; $i<$L.length; $i++) { const $e=$L[$i], dx=$e[0], dy=$e[1]; if (ok && placeProblem(n,q+dy*PW+dx,B_PLANTATION,'houses')) ok=false; }
    if (ok){ bd=d; best=q; }
  }
  return best;
}
/** The plots of a 4×4 square from its top-left plot. */
export const blockPlots = (q: number) => q<0 ? [] : [0,1,2,3].flatMap(dy => [0,1,2,3].map(dx => q+dy*PW+dx));
/** The free places beside these barracks plots (left, right, above, below) where another module would join them. */
export function besideBarracks(o: number, plots: number[]){
  const n=W.nations[o], out: number[]=[];
  if (!n) return out;
  for (let $i=0, $L=plots; $i<$L.length; $i++) { const b=$L[$i]; for (let $i=0, $L=[b-1, b+1, b-PW, b+PW]; $i<$L.length; $i++){ const q=$L[$i];
    if (q<0 || q>=NP || Math.abs((q%PW)-(b%PW))>1 || plots.includes(q) || out.includes(q)) continue;
    if (!placeProblem(n,q,B_BARRACKS,'any')) out.push(q);
  } }
  return out;
}
/** Puts up a `type` for kingdom n on plot q (over its houses if need be), paying for it from the guide's gift. Returns true if it stands. */
export function buildAt(n: Nation, q: number, type: number, elite=0){
  if (q<0) return false;
  topUp(n,n.gold,priceOf(n,type,elite).map((c,g) => c+n.stock[g]));
  return !placeProblem(n,q,type,'any') && build(n,q,type,'any',elite);
}
