/* ---------- the tutorial's match (since v161): two kingdoms on the tutorial map, and Varn's moves on cue ----------
   The player's kingdom is founded in Hearthmoor, Varn in Varnholt with Marchfield beside it. Varn is a kingdom like any other but thinks
   nothing for itself: it never expands, builds, offers treaties or goes to war (its next thought is never due). What it does, the guide
   (ui/tutorial.ts) asks of it here: it raises a small army when war is near, and counter-attacks when Marchfield falls. The helpers below
   also let the guide top up the player's treasury and stores, and stand in for a step the player skips (a building put up, research done). */
import { PW, PH, NP, TW, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_FARM, B_PLANTATION, B_QUARRY, B_COPPERMINE } from '../core/constants';
import { W, pType, pOwner, pCenter, pElite, pArch, type Nation } from './state';
import { makeNation, placeCastle, findBlock, tellApart } from './sim';
import { resetWar, armyOrder, armyOf, orderFor, A_HOME } from './war';
import { resetStories } from './story';
import { allocIsles } from './naval';
import { RG, region, resetRegions, cedeRegion } from './regions';
import { scanContacts, census } from './census';
import { build, placeProblem, structureOf, costFor, eliteStructure } from './buildings';
import { units, unitAt } from './army';
import { COUNTRIES, FANTASY, countryByCode, colourGap, type Country } from '../core/countries';
import { TUT_SPOTS, TUT_HOME, TUT_ENEMY, TUT_BORDER, TUT_FIRST } from './tutmap';

export const TUT_PLAYER = 1, TUT_RIVAL = 2;
export const RIVAL_NAME = 'Varn';
export const TUT_ELITE = 1;            // the Hoplites: Hearthmoor and Oakmere stand in for their key provinces (sim/tutmap.ts)

/** The id of the tutorial region with this name (0 if there is none: another map). */
export const tutRegion = (name: string) => Math.max(0,RG.names.indexOf(name));
export const homeRegion = () => tutRegion(TUT_HOME), firstRegion = () => tutRegion(TUT_FIRST), borderRegion = () => tutRegion(TUT_BORDER), enemyRegion = () => tutRegion(TUT_ENEMY);

/** Founds the two kingdoms on the tutorial map (just made by newWorld): the player's with flag `me` (any country: one is chosen if none),
    named `nick` if given, building in `style`; Varn in a flag that tells it apart. Returns false if a castle had no room. */
export function startTutorial(me: Country | undefined, nick: string, style: string){
  const mine=me ?? countryByCode.get('GRF') ?? COUNTRIES[0];
  const rivalK=['DRG','RAV','STM','NIG','BLD'].map(c => countryByCode.get(c)).find(k => k && k.code!==mine.code && colourGap(k.hex,mine.hex)>=0.3) ?? FANTASY[0];
  const P=makeNation(TUT_PLAYER,mine,true), R=makeNation(TUT_RIVAL,rivalK,false);
  if (nick){ P.name=nick; P.nick=nick; }
  if (style) P.style=style;
  R.name=RIVAL_NAME; R.nextThink=1e12; R.nextWar=1e12; R.nextOffer=1e12; R.nextSea=1e12; R.soldierShare=0; R.gold=5000;
  P.gold=400;
  W.nations.push(P,R); tellApart(W.nations);
  W.M=W.nations.length; W.contact=new Int32Array(W.M*W.M);
  resetWar(W.M); resetStories(W.M); allocIsles(); resetRegions(W.M);
  for (const [n,name] of [[P,TUT_HOME],[R,TUT_ENEMY]] as const){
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
export function menOf(o: number){ let k=0; for (const u of units[o] ?? []) k+=u.members.length; return k; }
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
    for (const b of beside) for (const q of w===2 ? [b+2, b-2] : [b+1, b-1, b-PW, b+PW]){
      if (q<0 || q>=NP || Math.abs((q%PW)-(b%PW))>w) continue;
      if (put(q)) return true;
    }
  }
  return ring(n.capPlot,14,q => !placeProblem(n,q,type) && build(n,q,type,'none',elite));
}
/** The player's main army: the barracks with the most modules, if any. */
export function mainUnit(o=TUT_PLAYER){
  let best: (typeof units)[number][number] | undefined;
  for (const u of units[o] ?? []) if (!best || u.plots.length>best.plots.length) best=u;
  return best;
}
/** Region of the plot q. */
export const plotRegion = (q: number) => region[pCenter[q]];
/** Is there a building of `type` (its main plot) of kingdom o standing in region r? */
export function standsIn(o: number, type: number, r: number){
  for (const q of W.nations[o]?.blds ?? []) if (pType[q]===type && pOwner[q]===o && plotRegion(q)===r) return true;
  return false;
}
/** The plots of o's barracks that are elite (or archer) barracks. */
export const eliteBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && pElite[q]);
export const archerBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && pArch[q]);
export const plainBarracks = (o: number) => (W.nations[o]?.blds ?? []).filter(q => pType[q]===B_BARRACKS && pOwner[q]===o && !pArch[q] && !pElite[q]);
export { unitAt, armyOf, TW };
export const KINDS = { B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_FARM, B_PLANTATION, B_QUARRY };
