/* ---------- buildings: villagers build their own houses; farms, barracks, watchtowers and coin
   minters are placed by each kingdom and paid for from its stockpile. Also roads, fire & ruins.
   Plantations, quarries and copper mines are placed one plot at a time. With resource gathering
   research at tier 2, two of a kind side by side join into one building of 2×1 plots (tier 2), and
   at tier 3 four of a kind in a square join into one of 2×2 (tier 3); a joined building makes far
   more than its parts did apart. ---------- */
import { plannedWall } from './fort';
import { TW, PW, PH, NP, T_FOREST, B_WORKS, B_EMPTY, B_HOUSE, B_FARM, B_TOWER, B_CASTLE, B_CPART, B_RUINS, B_BARRACKS, B_MINTER, B_SITE, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_PART, B_RESEARCH, B_GUILD, B_SMITHY, B_HOSPITAL, B_NAVAL, B_ARCHERY, TH, isStructure, NAVAL, B_EMBASSY, B_ELITE } from '../core/constants';
import { W, owner, occ, terr, isLand, isle, road, pType, pOwner, pVar, pBuild, pCenter, pBurn, pTimer, pAband, pMain, pHp, pTier, pSpan, pArmor, pIn, pArch, type Nation, pEmb, pEmbT, pElite } from './state';
import { counted } from './census';
import { R_GATHER, hasMedics } from './research';
import { on } from './events';
import { deliver, isTraitor } from './goods';
import { ELITES, unlocked } from './elite';
import { RG, region } from './regions';
import { teamsOn, buildScale } from './modes';

function igniteOne(q: number){ if (pBurn[q]>0) return; pBurn[q]=2.5+W.srand()*2.5; W.burning.push(q); on.plotIgnited(q); }
/** Sets plot q on fire; a building that covers several plots goes up in flames all together. */
export function ignite(q: number){
  const main = pType[q]===B_PART ? pMain[q] : q;
  for (let $i=0, $L=cover(main); $i<$L.length; $i++) { const k=$L[$i]; igniteOne(k); }
}
/** A building of the ground ceded in a peace deal goes with it to its new owner, as it stands (a house with nobody resting in it, a tower with no guard):
    the whole building, whichever of its plots the border ran across. */
/** What sim/pacts.ts is told of (it fills it in): an embassy of o's serving p was taken by another kingdom. */
export const buildingHooks = { embassyLost: (_o: number, _p: number, _kind: number) => {} };
export function captureBuilding(q: number, o: number){
  const main=pType[q]===B_PART ? pMain[q] : q, prev=pOwner[main]; if (prev===o || !prev) return;
  const P=W.nations[prev], N=W.nations[o];
  for (let $i=0, $L=cover(main); $i<$L.length; $i++){ const k=$L[$i]; pOwner[k]=o; pIn[k]=0; on.plotChanged(k); }
  const lost=pType[main]===B_EMBASSY ? pEmb[main] : 0, kind=pEmbT[main];
  pEmb[main]=0; pEmbT[main]=0;   // (an embassy taken is a new, empty one for its new owner: it serves nobody till they make a treaty)
  const i=P.blds.indexOf(main); if (i>=0) P.blds.splice(i,1);
  if (!N.blds.includes(main)) N.blds.push(main);
  bldsChanged(prev); bldsChanged(o);
  if (lost) buildingHooks.embassyLost(prev,lost,kind);   // (the treaty it held lapses)
  for (let $i=0, $L=W.humans; $i<$L.length; $i++) { const h=$L[$i]; if (h.o===prev){ if (h.rest===main) h.rest=-1; if (h.home===main) h.home=-1; if (h.work===main) h.work=-1; if (h.site===main) h.site=-1; if (h.post===main) h.post=-1; } }
}
export function toRuins(q: number){ pSpan[q]=0; pArch[q]=0; pEmb[q]=0; pEmbT[q]=0; pElite[q]=0; pType[q]=B_RUINS; pOwner[q]=0; pVar[q]=(W.srand()*8)|0; pBurn[q]=0; pTimer[q]=35+W.srand()*30; pAband[q]=0; pHp[q]=0; pTier[q]=0; pArmor[1][q]=pArmor[2][q]=pArmor[3][q]=0; on.plotChanged(q); }

export function isBld(ty: number){ return BLD[ty]===1; }
/** isBld by plot type (since v189 a table: the same answers). */
const BLD=new Uint8Array(256);
for (let ty=0;ty<256;ty++) BLD[ty]=isStructure(ty) || ty===B_CASTLE || ty===B_CPART ? 1 : 0;
function nbBuildings(q: number, id: number){
  const px=q%PW, py=(q/PW)|0; let c=0;
  for (let y=py-1;y<=py+1;y++) for (let x=px-1;x<=px+1;x++){
    if ((x===px&&y===py)||x<0||y<0||x>=PW||y>=PH) continue;
    const k=y*PW+x; if (isBld(pType[k]) && pOwner[k]===id && pBurn[k]<=0) c++;
  }
  return c;
}
function anyWithin(q: number, id: number, r: number, pred: (k: number, id: number) => boolean){
  const px=q%PW, py=(q/PW)|0;
  for (let y=Math.max(0,py-r);y<=Math.min(PH-1,py+r);y++) for (let x=Math.max(0,px-r);x<=Math.min(PW-1,px+r);x++){
    const k=y*PW+x; if (k!==q && pred(k,id)) return true; }
  return false;
}
const isOwnBld = (k: number, id: number) => isBld(pType[k]) && pOwner[k]===id;
export const isEnemyLand = (k: number, id: number) => { const o=owner[pCenter[k]]; return o!==0 && o!==id; };
export { anyWithin };

function buildRoad(a: number, b: number){
  let x0=a%TW, y0=(a/TW)|0; const x1=b%TW, y1=(b/TW)|0;
  const dx=Math.abs(x1-x0), dy=-Math.abs(y1-y0), sx=x0<x1?1:-1, sy=y0<y1?1:-1;
  let err=dx+dy; const path: number[]=[];
  for (let guard=0;guard<400;guard++){
    const t=y0*TW+x0; if (!isLand[t]) return; path.push(t);
    if (x0===x1 && y0===y1) break;
    const e2=2*err; if (e2>=dy){ err+=dy; x0+=sx; } if (e2<=dx){ err+=dx; y0+=sy; }
  }
  for (let $i=0, $L=path; $i<$L.length; $i++) { const t=$L[$i]; if (!road[t]){ road[t]=1; on.roadBuilt(t); } }
}
function connectRoad(q: number, id: number, far: boolean){
  const n=W.nations[id], px=q%PW, py=(q/PW)|0; let best=-1, bd=1e9;
  for (let $i=0, $L=n.blds; $i<$L.length; $i++){ const k=$L[$i];
    if (k===q) continue; const ty=pType[k]; if (ty===B_FARM || pOwner[k]!==id) continue;
    const d=Math.max(Math.abs(k%PW-px),Math.abs(((k/PW)|0)-py));
    if (d<bd){ bd=d; best=k; }
  }
  if (best<0 || bd>(far?16:3)) return;
  const target = (pType[best]===B_CASTLE||pType[best]===B_CPART) && n.capTile>=0 ? n.capTile : pCenter[best];
  buildRoad(pCenter[q], target);
}
function placeBuilding(q: number, id: number, type: number, isNew: boolean){
  if (type===B_EMPTY) return;
  pType[q]=type; pOwner[q]=id; pVar[q]=(W.srand()*(type===B_HOUSE ? 18 : 3))|0;   // (a house: one of 3 shapes, in one of 3 colourings)
   pTimer[q]=0; pAband[q]=0; pHp[q]=0; pTier[q]=type===B_HOUSE || type===B_TOWER ? 1 : 0; pSpan[q]=0; pArmor[1][q]=pArmor[2][q]=pArmor[3][q]=0; pArch[q]=0; pEmb[q]=0; pEmbT[q]=0;
  on.plotChanged(q);
  const n=W.nations[id]; n.bCount++;
  if (type!==B_FARM) connectRoad(q,id,isNew);
  n.blds.push(q); bldsChanged(id); counted(q);
  on.buildingPlaced(q,id,isNew);
}
/* ---------- houses: each villager builds one when the kingdom is short of homes ---------- */
/** How well plot q suits a new house: towns grow outward from their edges and along their roads,
    dense cores fill slowly, and open countryside now and then seeds a new village. 0 = unsuitable. */
/** How many buildings kingdom o has on landmass I, looked at every 10 seconds. */
const isleBuildings=new Map<number, [number, number]>();
function buildingsOnIsle(n: Nation, I: number){
  const key=n.id*65536+I; let c=isleBuildings.get(key);
  if (!c || W.tickN<c[0] || W.tickN-c[0]>=100){ c=[W.tickN, n.blds.reduce((k,q) => k+(isle[pCenter[q]]===I ? 1 : 0),0)]; isleBuildings.set(key,c); }
  return c[1];
}
export function resetHomes(){ isleBuildings.clear(); }
export function homeScore(n: Nation, q: number){
  if (plotProblem(n,q) || plannedWall(n,q)) return 0;   // a bot's houses keep off the line of its wall
  const nb=nbBuildings(q,n.id);
  let w = nb>0 ? (nb<=3 ? 1+nb*1.4 : nb<=5 ? 1.6 : 0.35) : n.bCount<2 ? 0.3 : (!anyWithin(q,n.id,5,isOwnBld) ? 0.9 : 0.03);
  // a colony with no building on its island yet: the people go over by boat to found its first village
  const I=isle[pCenter[q]];
  if (n.navals>0 && I && n.capTile>=0 && I!==isle[n.capTile] && buildingsOnIsle(n,I)===0) w=Math.max(w,3.5);
  if (pType[q]===B_RUINS) w*=1.8;   // rebuilding on the ashes
  if (terr[pCenter[q]]===T_FOREST) w*=0.5;
  // beside a road
  const px=(q%PW)*4, py=((q/PW)|0)*4;
  for (let i=-1;i<=4;i++) if (road[(py-1)*TW+px+i] || road[(py+4)*TW+px+i] || road[(py+i)*TW+px-1] || road[(py+i)*TW+px+4]){ w*=1.4; break; }
  return w;
}
/** Marks plot q as a house site: the frame goes up while a villager works on it. */
export function startSite(q: number, id: number){ pType[q]=B_SITE; pOwner[q]=id; pVar[q]=(W.srand()*3)|0; pAband[q]=0; on.plotChanged(q); }
export function cancelSite(q: number){ if (pType[q]!==B_SITE) return; pType[q]=B_EMPTY; pOwner[q]=0; on.plotChanged(q); }
export function finishHouse(q: number, id: number){
  const isNew=nbBuildings(q,id)===0;
  pType[q]=B_EMPTY;
  placeBuilding(q,id,B_HOUSE,isNew);
  W.nations[id].houses++; W.nations[id].beds++;   // count it right away rather than at the next census
}

/* ---------- buildings a kingdom places ---------- */
export interface Structure { type: number; name: string; cost: number[]; info: string; }   // cost: [wood, stone, copper]
// buildings placed bigger than one plot: [width, height] in plots
export const SIZE: Record<number, [number, number]> = { [B_EMBASSY]: [2,1], [B_GUILD]: [2,1], [B_HOSPITAL]: [2,1], [B_MINTER]: [2,1], [B_RESEARCH]: [2,1], [B_PLANTATION]: [2,2], [B_QUARRY]: [2,2], [B_COPPERMINE]: [2,2], [B_NAVAL]: [4,2] };
/** The plots a building of `type` placed with its top-left on plot q covers (a naval base is 4×2, or, turned, 2×4). */
export function footprint(q: number, type: number, orient=0){ return rect(q, type===B_NAVAL && orient ? [2,4] : SIZE[type] ?? [1,1]); }
const rect = (q: number, [w,h]: number[]) => { const out: number[]=[]; for (let y=0;y<h;y++) for (let x=0;x<w;x++) out.push(q+y*PW+x); return out; };
// plantations, quarries and copper mines: their size (pSpan) is their tier
export const GATHERERS = [B_PLANTATION, B_QUARRY, B_COPPERMINE];
export const isGatherer = (ty: number) => ty===B_PLANTATION || ty===B_QUARRY || ty===B_COPPERMINE;
/** Buildings that join up with their own kind (the gatherers as far as research allows, and blacksmiths always, for looks alone). */
const joinsUp = (ty: number) => isGatherer(ty) || ty===B_SMITHY;
const SPANS = [[1,1],[2,1],[2,2]];   // a blacksmith: one plot, two side by side, a square of four
const GSPANS = [[2,2],[4,2],[4,4]];  // a plantation, quarry or copper mine: 2×2 plots, two side by side (4×2), four in a square (4×4)
/** The spans a building that joins up can have, by its kind. */
const spansOf = (ty: number) => isGatherer(ty) ? GSPANS : SPANS;
/** dims(q) into DIMS (width, height), with no pair made (since v185). */
export const DIMS=new Int32Array(2);
export function dimsInto(q: number){
  const ty=pType[q];
  if (ty===B_CASTLE){ DIMS[0]=2; DIMS[1]=2; return; }
  if (ty===B_NAVAL){ if (pSpan[q]===1){ DIMS[0]=2; DIMS[1]=4; } else { DIMS[0]=4; DIMS[1]=2; } return; }
  const S=joinsUp(ty) ? spansOf(ty)[pSpan[q]] : SIZE[ty] ?? ONE_PLOT; DIMS[0]=S[0]; DIMS[1]=S[1];
}
/** [width, height] in plots of the building whose main plot is q. */
export function dims(q: number): [number, number] {
  const ty=pType[q];
  if (ty===B_CASTLE) return [2,2];
  if (ty===B_NAVAL) return pSpan[q]===1 ? [2,4] : [4,2];
  if (joinsUp(ty)){ const [w,h]=spansOf(ty)[pSpan[q]]; return [w,h]; }
  return SIZE[ty] ?? [1,1];
}
/** The plots the building whose main plot is q covers. */
export const cover = (q: number) => rect(q, dims(q));
/** A plantation, quarry or copper mine's tier: 1 alone, 2 two joined, 3 four joined. */
export const gatherTier = (q: number) => pSpan[q]+1;
// production buildings: what they make every PRODUCE_TICKS, by type: [good, amount by tier]
export const PRODUCE_TICKS = 300;   // 30 s
export const PRODUCES: Record<number, [number, number[]]> = { [B_PLANTATION]: [0,[0,1,3,8]], [B_QUARRY]: [1,[0,1,3,8]], [B_COPPERMINE]: [2,[0,1,3,8]] };   // (one alone 1, two joined 3, four 8: since v108)

/* ---------- a kingdom's buildings of a few kinds (since v180) ----------
   n.blds narrowed to the producers, the barracks or the workshops, in n.blds' order (duplicates and all), so the loops that want only those
   (production, the barracks' armies, the workshops' hands: every tick or every bookkeeping) don't look through every house. Kept until
   n.blds changes: a new array (a census pass), another length, or a building placed, taken or pulled down (bldsChanged). A plot only becomes
   one of these kinds by being placed, so a list never misses one; the callers still check each plot (its owner, whether it burns). */
export const K_PRODUCER = 0, K_BARRACKS = 1, K_WORKSHOP = 2;
const KIND_TEST: ((ty: number) => boolean)[] = [
  ty => !!PRODUCES[ty],
  ty => ty===B_BARRACKS,
  ty => ty===B_GUILD || ty===B_SMITHY || ty===B_RESEARCH || ty===B_HOSPITAL,
];
const bver: number[] = [];
/** Kingdom o's buildings changed (one placed, taken or pulled down). */
export function bldsChanged(o: number){ bver[o]=(bver[o] ?? 0)+1; }
interface KindList { src: number[] | null; len: number; ver: number; out: number[] }
const kindLists: KindList[][] = [[],[],[]];
export function bldsOfKind(n: Nation, kind: number): number[] {
  const c=kindLists[kind][n.id] ??= { src:null, len:-1, ver:-1, out:[] }, ver=bver[n.id] ?? 0;
  if (c.src!==n.blds || c.len!==n.blds.length || c.ver!==ver){
    c.src=n.blds; c.len=n.blds.length; c.ver=ver; c.out.length=0;
    const test=KIND_TEST[kind]; for (let $i=0, $L=n.blds; $i<$L.length; $i++) { const q=$L[$i]; if (test(pType[q])) c.out.push(q); }
  }
  return c.out;
}
export const STRUCTURES: Structure[] = [
  { type: B_FARM,     name: 'Farm',        cost: [5,1.5,0], info: '+3% growth.' },
  { type: B_BARRACKS, name: 'Barracks',    cost: [1.5,1,2.5], info: 'Cheap levy: 5 spearmen.' },   // (half price since v129: the levy is the bulk, the elites the core)
  { type: B_ELITE,    name: 'Professional barracks', cost: [2.5,5,10], info: '5 professional soldiers.' },
  { type: B_ARCHERY,  name: 'Archer barracks', cost: [2.5,1,2.5], info: 'Cheap levy: 5 archers.' },
  { type: B_TOWER,    name: 'Watchtower',  cost: [5,25,15], info: 'Shoots invaders. +40% capture time. Lost if occupied. Up to 4 per region.' },
  { type: B_MINTER,   name: 'Coin minter', cost: [10,25,5], info: '2×1. +5% ducats.' },
  { type: B_PLANTATION, name: 'Plantation', cost: [10,0,0], info: '2×2. Wood.' },
  { type: B_QUARRY,     name: 'Stone quarry', cost: [5,10,0], info: '2×2. Stone.' },
  { type: B_COPPERMINE, name: 'Copper mine', cost: [10,10,0], info: '2×2. Copper.' },
  { type: B_EMBASSY,    name: 'Embassy', cost: [7.5,25,0], info: '2×1. Needed for treaties.' },
  { type: B_RESEARCH,   name: 'Research station', cost: [10,20,2.5], info: '2×1. Research.' },
  { type: B_GUILD,      name: 'Builders guild', cost: [25,37.5,0], info: 'Upgrades houses.' },
  { type: B_SMITHY,     name: 'Blacksmith', cost: [5,15,15], info: 'Forges armour.' },
];
export const HOSPITAL_STRUCTURE: Structure = { type: B_HOSPITAL, name: 'Hospital', cost: [15,37.5,0], info: 'Saves the wounded.' };
STRUCTURES.push(HOSPITAL_STRUCTURE);
/** Every building costs twice the price in the table above (since v108: the map filled with buildings too fast, and they cost time). */
export const COST_SCALE = 2;
for (let $i=0, $L=STRUCTURES; $i<$L.length; $i++) { const s=$L[$i]; s.cost=s.cost.map(c => c*COST_SCALE); }
export const structureOf = (type: number) => { for (let i=0;i<STRUCTURES.length;i++) if (STRUCTURES[i].type===type) return STRUCTURES[i]; return undefined; };   // (the first of its type, looked for without a closure: since v185)
const countOf = (n: Nation, ty: number) => ty===B_PLANTATION ? n.plantations : ty===B_QUARRY ? n.quarries : ty===B_COPPERMINE ? n.copperMines : 0;   // (any other kind: counted by its buildings, ownedFor)
/** How much dearer each building of a kind its kingdom already has makes the next one (a share of the base price). */
export const RISE: Record<number, number> = { [B_FARM]: 0.05, [B_TOWER]: 0.15, [B_MINTER]: 0.2, [B_GUILD]: 0.1, [B_RESEARCH]: 0.2, [B_BARRACKS]: 0.05, [B_ARCHERY]: 0.05, [B_ELITE]: 0.1, [B_SMITHY]: 0.15, [B_HOSPITAL]: 0.1, [B_PLANTATION]: 0.1, [B_QUARRY]: 0.1, [B_COPPERMINE]: 0.1 };
const SPAN_PLOTS=[1,2,4];   // the plots a gathering building covers, by its span
/** How many of kingdom n's buildings of `type` there are for pricing: gathering buildings count by the plots they cover (four joined are four). */
function ownedFor(n: Nation, type: number){
  if (type===B_FARM) return n.farms;
  if (type===B_MINTER) return n.minters;
  if (type===B_TOWER) return n.towers/4;   // (15% dearer for every four towers, as for every fort of four before v121)
  if (type===B_GUILD) return n.guilds;
  if (type===B_NAVAL) return n.navals;
  if (type===B_BARRACKS) return n.barracks-n.archeries-n.elites;
  if (type===B_ELITE) return n.elites;
  if (type===B_ARCHERY) return n.archeries;
  let k=0; const B=n.blds; for (let i=0;i<B.length;i++){ const q=B[i]; if (pType[q]===type) k+=SPAN_PLOTS[pSpan[q]] ?? 1; }   // (a list kept for it: since v185 one made at every building)
  return Math.max(k,countOf(n,type));
}
/** The first plantation, quarry and copper mine a kingdom builds cost nothing, so that every kingdom can start its stockpile.
    (Since v107 copper pays mostly for the military, wood and stone for the rest.) */
const FIRST_FREE: number[] = [];   // (none since v111: every kingdom makes 1 of each good every 30 s by itself instead)
/** What a structure costs kingdom n: the first plantation and quarry it builds are
    free (the map has nothing to gather, so they start its stockpile), and each building of a kind it
    owns makes the next one dearer (RISE: 5% of the base price for farms and watchtowers, 10% for the others). */
export function costFor(n: Nation, s: Structure): number[] {
  if (FIRST_FREE.includes(s.type) && countOf(n,s.type)===0) return [0,0,0];
  const rise=RISE[s.type], f=buildScale(), k=rise ? ownedFor(n,s.type) : 0;
  if (f!==1) return s.cost.map(c => c ? tenths(c*f*(1+(rise ?? 0)*k)) : 0);   // (Grand Ducat, since v179: 10% off, to a tenth)
  if (rise) return s.cost.map(c => c ? Math.round(c*(1+rise*k)) : 0);
  return s.cost;
}
/** A price to the nearest tenth (Grand Ducat's 10% off would round away on the cheap buildings: 3 wood is 2.7). */
export const tenths = (x: number) => Math.round(x*10)/10;
/** Has kingdom n the goods for structure s: every one of costFor(n,s) in stock. (Each price worked out in turn, as costFor does, with no list
    made: since v185.) */
export function canAfford(n: Nation, s: Structure){
  const st=n.stock, C=s.cost;
  if (FIRST_FREE.includes(s.type) && countOf(n,s.type)===0){ for (let g=0;g<3;g++) if (!(st[g]>=0)) return false; return true; }
  const rise=RISE[s.type], f=buildScale(), k=rise ? ownedFor(n,s.type) : 0;
  for (let g=0;g<C.length;g++){
    const c=C[g], v = f!==1 ? (c ? tenths(c*f*(1+(rise ?? 0)*k)) : 0) : rise ? (c ? Math.round(c*(1+rise*k)) : 0) : c;
    if (!(st[g]>=v)) return false;
  }
  return true;
}

/** What a new building may replace: nothing ('none'), a house or the frame of one ('houses': what bots
    clear for a wall tower or a workshop), or any building of the kingdom's but its castle ('any': the player). */
export type Over = 'none' | 'houses' | 'any';
const mainOf = (q: number) => pType[q]===B_PART ? pMain[q] : q;
/** Could a new building go over what stands on plot q (as far as `over` allows)? */
function replaceable(n: Nation, q: number, over: Over){
  const ty=pType[q], m=mainOf(q);
  if (over==='none' || pOwner[m]!==n.id || pBurn[m]>0 || ty===B_CASTLE || ty===B_CPART) return false;
  return over==='any' ? isStructure(pType[m]) || ty===B_SITE : ty===B_HOUSE || ty===B_SITE;
}
/** Why kingdom n can't build on plot q, or null if it can. */
export function plotProblem(n: Nation, q: number, over: Over='none'): string | null {
  if (q<0 || q>=NP || !pBuild[q]) return 'There is no room to build there';
  if (owner[pCenter[q]]!==n.id) return 'Build on your own land';
  if (occ[pCenter[q]]) return 'The enemy holds that ground';
  if (((pType[q]!==B_EMPTY && pType[q]!==B_RUINS) || pBurn[q]>0) && !replaceable(n,q,over)) return 'Something already stands there';
  const px=(q%PW)*4, py=((q/PW)|0)*4;
  for (let y=py;y<py+4;y++) for (let x=px;x<px+4;x++){ const o=owner[y*TW+x]; if (o && o!==n.id) return 'Too close to the border'; }
  return null;
}

/** Why a naval base can't stand with its top-left on plot q turned `orient` (0: 4×2, 1: 2×4), or null. Its plots may lie
    on the water, but every bit of land in it must be the kingdom's own; a third of it at least is water, and some is land. */
export function navalProblem(n: Nation, q: number, orient: number, over: Over='none'): string | null {
  const [w,h]=orient ? [2,4] : [4,2];
  if (q<0 || q%PW+w>PW || ((q/PW)|0)+h>PH) return 'There is no room to build there';
  let water=0, land=0;
  for (let $i=0, $L=rect(q,[w,h]); $i<$L.length; $i++){ const k=$L[$i];
    if (((pType[k]!==B_EMPTY && pType[k]!==B_RUINS) || pBurn[k]>0) && !replaceable(n,k,over)) return 'Something already stands there';
    const px=(k%PW)*4, py=((k/PW)|0)*4;
    for (let y=py;y<py+4;y++) for (let x=px;x<px+4;x++){
      const t=y*TW+x;
      if (!isLand[t]){ water++; continue; }
      land++;
      if (owner[t]!==n.id) return owner[t] ? 'Too close to the border' : 'Build on your own land';
      if (occ[t]) return 'The enemy holds that ground';
    }
  }
  if (water*3<w*h*16) return 'Must be on the water';
  if (land<16) return 'Needs your land by the water';
  return null;
}
/** How a naval base goes with its top-left on plot q: the way it is turned (-1 if it can't stand there), and why not. */
export function navalSite(n: Nation, q: number, over: Over='none'): { orient: number; problem: string | null } {
  const p0=navalProblem(n,q,0,over); if (!p0) return { orient:0, problem:null };
  const p1=navalProblem(n,q,1,over); if (!p1) return { orient:1, problem:null };
  return { orient:-1, problem: p0==='There is no room to build there' ? p1 : p0 };
}

const ONE_PLOT: [number, number]=[1,1];
/** "Needs w×h free plots", made once for each size (since v185: a new string at every look, the bots looking at hundreds). */
const NEEDS=new Map<number, string>();
const needsFree = (w: number, h: number) => { const k=w*64+h; let m=NEEDS.get(k); if (m===undefined){ m=`Needs ${w}×${h} free plots`; NEEDS.set(k,m); } return m; };
/** Why kingdom n can't put a `type` building with its top-left on plot q, or null if it can. With
    `over`, it may go over buildings of the kingdom's (they are pulled down), but not over one just like it. */
export function placeProblem(n: Nation, q: number, type: number, over: Over='none'): string | null {
  if (type===B_ARCHERY || type===B_ELITE) type=B_BARRACKS;   // (an archer or elite barracks stands like any barracks)
  if (type===B_TOWER) return 'Pick a region';
  if (type===B_NAVAL) return NAVAL ? navalSite(n,q,over).problem : 'Ports are closed';
  if (type===B_HOSPITAL && !hasMedics(n)) return 'Research field medics first';
  if (type===B_EMBASSY && teamsOn()) return 'No embassies in a team match';   // (2v2: the teams are set, there are no treaties: since v172)
  const S=SIZE[type] ?? ONE_PLOT, w=S[0], h=S[1];   // (read from the table: since v185 a pair made for what has no size there)
  if (q<0 || q%PW+w>PW || ((q/PW)|0)+h>PH) return 'There is no room to build there';
  for (let y=0;y<h;y++) for (let x=0;x<w;x++){ const p=plotProblem(n,q+y*PW+x,over); if (p) return w*h>1 && p==='Something already stands there' ? needsFree(w,h) : p; }   // (its footprint, row by row: since v185 without the list made of it)
  if (w*h===1 && pType[q]===type) return 'One already stands there';
  return null;
}
/** The buildings a `type` building placed on plot q would pull down (main plots). */
export function underneath(q: number, type: number, orient=0){
  const out: number[]=[];
  for (let $i=0, $L=footprint(q,type,orient); $i<$L.length; $i++){ const k=$L[$i]; const ty=pType[k]; if ((isStructure(ty) || ty===B_SITE) && !out.includes(mainOf(k))) out.push(mainOf(k)); }
  return out;
}
/** Pulls down the building on plot q (all of it, if it covers several plots): its plots are left bare. */
export function demolish(q: number){
  const m=mainOf(q), ty=pType[m], o=pOwner[m], n=W.nations[o];
  const plots=ty===B_SITE ? [m] : cover(m);
  for (let $i=0, $L=plots; $i<$L.length; $i++){ const k=$L[$i];
    if (ty===B_BARRACKS && pArch[k] && n) n.archeries=Math.max(0,n.archeries-1);
    if (ty===B_BARRACKS && pElite[k] && n) n.elites=Math.max(0,n.elites-1);
    pType[k]=B_EMPTY; pOwner[k]=0; pMain[k]=0; pTimer[k]=0; pAband[k]=0; pHp[k]=0; pTier[k]=0; pSpan[k]=0; pArmor[1][k]=pArmor[2][k]=pArmor[3][k]=0; pArch[k]=0; pEmb[k]=0; pEmbT[k]=0; pElite[k]=0;
    on.plotChanged(k);
  }
  if (!n) return;
  if (!isStructure(ty)) return;   // (a house frame isn't counted)
  const i=n.blds.indexOf(m); if (i>=0){ n.blds.splice(i,1); bldsChanged(n.id); }
  n.bCount=Math.max(0,n.bCount-1);
  countDown(n,ty);
}

/** Pays for and places a building, pulling down what it goes over (as far as `over` allows).
    Returns false if it can't be afforded or placed. */
/** What an elite barracks for elite e is, cost and all (since v130): 5 wood, 10 stone, 20 copper for a melee elite, 10, 5, 20 for a ranged one. */
export function eliteStructure(e: number): Structure {
  const base=structureOf(B_ELITE)!, E=ELITES[e];
  return { ...base, name:`${E?.name ?? 'Professional'} barracks`, cost: (E?.ranged ? [5,2.5,10] : [2.5,5,10]).map(c => c*COST_SCALE) };
}
export function build(n: Nation, q: number, type: number, over: Over='none', elite=0){
  if (type===B_ELITE && (!elite || !unlocked(n.id,elite))) return false;   // (only while its key provinces are held)
  const s=type===B_ELITE ? eliteStructure(elite) : structureOf(type);
  if (!s || !n.alive || !canAfford(n,s) || placeProblem(n,q,type,over)) return false;
  costFor(n,s).forEach((c,g) => n.stock[g]-=c);
  if (type===B_ELITE){   // an elite barracks: a barracks plot marked with the elite it trains
    for (let $i=0, $L=underneath(q,B_BARRACKS); $i<$L.length; $i++) { const m=$L[$i]; demolish(m); }
    placeBuilding(q,n.id,B_BARRACKS,false); pElite[q]=elite; on.plotChanged(q);
    countUp(n,B_BARRACKS); n.elites++;
    return true;
  }
  if (type===B_ARCHERY){   // an archer barracks: a barracks plot marked for archers
    for (let $i=0, $L=underneath(q,B_BARRACKS); $i<$L.length; $i++) { const m=$L[$i]; demolish(m); }
    placeBuilding(q,n.id,B_BARRACKS,false); pArch[q]=1; on.plotChanged(q);
    countUp(n,B_BARRACKS); n.archeries++;
    return true;
  }
  const orient=type===B_NAVAL ? navalSite(n,q,over).orient : 0;
  for (let $i=0, $L=underneath(q,type,orient); $i<$L.length; $i++) { const m=$L[$i]; demolish(m); }
  for (let $i=0, $L=footprint(q,type,orient).slice(1); $i<$L.length; $i++){ const k=$L[$i]; pType[k]=B_PART; pOwner[k]=n.id; pMain[k]=q; pBurn[k]=0; pAband[k]=0; }
  placeBuilding(q,n.id,type,false);
  if (type===B_NAVAL) pSpan[q]=orient;
  // count it right away rather than at the next census, so its effect starts now
  countUp(n,type);
  if (joinsUp(type)) joinGatherers(n);
  return true;
}
/* ---------- four at a time ----------
   A farm or a watchtower can be placed as a block of four: a square of 2 by 2 plots, built as four single ones in turn (each dearer than the last by
   the usual rise), all or none. */
export const BLOCKABLE=[B_FARM];   // (watchtowers go only at their region's four places: buildTower)
export const blockPlots = (q: number) => [q, q+1, q+PW, q+PW+1];
/** What four of `type` cost one after the other (each farm or tower owned makes the next dearer), and why not, if they can't go on the block of plots at q. */
export function blockPlan(n: Nation, q: number, type: number, over: Over='any'): { cost: number[]; problem: string | null } {
  const s=structureOf(type), cost=[0,0,0];
  if (!s || !BLOCKABLE.includes(type)) return { cost, problem:'Not a building that goes four at a time' };
  const stock=n.stock.slice(); let problem: string | null=null, k=0;
  const plots = q%PW>=PW-1 || q+PW>=NP ? [] : blockPlots(q);
  if (!plots.length) problem='No room for four here';
  for (let $i=0, $L=plots; $i<$L.length; $i++){ const p=$L[$i];
    const w=placeProblem(n,p,type,over); if (w && !problem) problem=w;
    const c=costFor(n,s); c.forEach((v,g) => { cost[g]+=v; stock[g]-=v; });
    countUp(n,type); k++;
  }
  for (;k>0;k--) countDown(n,type);
  if (!problem && stock.some(v => v<0)) problem='Not enough materials for four';
  return { cost, problem };
}
/** Four of `type` on the block of plots at q, as if placed one by one; all or none. */
export function buildBlock(n: Nation, q: number, type: number, over: Over='any'){
  if (!n.alive || blockPlan(n,q,type,over).problem) return false;
  for (let $i=0, $L=blockPlots(q); $i<$L.length; $i++) { const p=$L[$i]; build(n,p,type,over); }
  return true;
}
function countDown(n: Nation, type: number){
  if (type===B_HOUSE){ n.houses=Math.max(0,n.houses-1); n.beds=Math.max(0,n.beds-1); }   // (the census counts beds exactly, once a second)
  else if (type===B_FARM) n.farms--; else if (type===B_BARRACKS) n.barracks--; else if (type===B_TOWER) n.towers--; else if (type===B_MINTER) n.minters--;
  else if (type===B_PLANTATION) n.plantations--; else if (type===B_QUARRY) n.quarries--; else if (type===B_COPPERMINE) n.copperMines--;
  else if (type===B_RESEARCH) n.labs--; else if (type===B_EMBASSY) n.embassies--; else if (type===B_GUILD) n.guilds--; else if (type===B_SMITHY) n.smithies--; else if (type===B_HOSPITAL) n.hospitals--; else if (type===B_NAVAL) n.navals--;
}
export function countUp(n: Nation, type: number){
  if (type===B_FARM) n.farms++; else if (type===B_BARRACKS) n.barracks++; else if (type===B_TOWER) n.towers++; else if (type===B_MINTER) n.minters++;
  else if (type===B_PLANTATION) n.plantations++; else if (type===B_QUARRY) n.quarries++; else if (type===B_COPPERMINE) n.copperMines++;
  else if (type===B_RESEARCH) n.labs++; else if (type===B_EMBASSY) n.embassies++; else if (type===B_GUILD) n.guilds++; else if (type===B_SMITHY) n.smithies++; else if (type===B_HOSPITAL) n.hospitals++; else if (type===B_NAVAL) n.navals++;
}

/** Production buildings fill the stockpile every 30 seconds by their tier; pTimer counts their
    progress. One standing on ground the enemy holds makes nothing. */
export function produce(){
  const N=W.nations;
  for (let i=1;i<N.length;i++){
    const n=N[i]; if (!n.alive) continue;
    if (isTraitor(n.id) && W.tickN&1) continue;   // (a faction traitor works at half speed)
    for (let $i=0, $L=bldsOfKind(n,K_PRODUCER); $i<$L.length; $i++){ const q=$L[$i];
      const out=PRODUCES[pType[q]]; if (!out || pOwner[q]!==n.id || pBurn[q]>0) continue;
      if (++pTimer[q]>=PRODUCE_TICKS){ const k=out[1][gatherTier(q)], oc=occ[pCenter[q]], to=oc && N[oc]?.alive ? N[oc] : n; pTimer[q]=0; deliver(to,out[0],k); on.produced(q,to.id,out[0],k); }   // (on occupied ground it works for the occupier)
    }
  }
}

/** Plantations, quarries and copper mines of kingdom n join up as far as its research allows:
    at tier 3 any four of a kind filling a 2×2 square (whatever they were before) become one; at
    tier 2 two single ones of a kind side by side become one. The joined building keeps the most
    advanced of its parts' work in progress. */
/* (since v185 with no closures, no list of the square's plots and none of each building's in it: the plots in a list kept for the purpose,
   sorted in place, and a plot of a building found inside the square or not by its row and column, which is the same as looking for it in the
   list of the square's, as the square does not run off the map's edge) */
let JOINING=new Int32Array(64);
const mainAt = (k: number) => pType[k]===B_PART ? pMain[k] : k;
/** The kind of building of kingdom id's that joins up covering plot k, or -1. */
const joinKind = (k: number, id: number) => { const m=mainAt(k); return pOwner[m]===id && pBurn[m]<=0 && joinsUp(pType[m]) ? pType[m] : -1; };
/** Plot q of kingdom id's becomes the main plot of a `ty` joined to span `span`, keeping the most advanced work in progress of its parts. */
function joinAt(q: number, span: number, ty: number, id: number){
  const cells=rect(q,spansOf(ty)[span]); let timer=0, hp=0;
  for (let $i=0, $L=cells; $i<$L.length; $i++){ const k=$L[$i]; const m=mainAt(k); timer=Math.max(timer,pTimer[m]); hp=Math.max(hp,pHp[m]); }
  for (let $i=0, $L=cells; $i<$L.length; $i++){ const k=$L[$i]; pType[k]=B_PART; pMain[k]=q; pOwner[k]=id; pSpan[k]=0; pTimer[k]=0; pHp[k]=0; }
  pType[q]=ty; pSpan[q]=span; pTimer[q]=timer; pHp[q]=hp;
  for (let $i=0, $L=cells; $i<$L.length; $i++) { const k=$L[$i]; on.plotChanged(k); }
}
/** Is the w×h square at q (not running off the map) all of `ty` of id's, every building in it wholly inside it? */
function wholeSquare(q: number, w: number, h: number, ty: number, id: number){
  const x0=q%PW, y0=(q/PW)|0;
  for (let y=0;y<h;y++) for (let x=0;x<w;x++){
    const k=q+y*PW+x; if (joinKind(k,id)!==ty) return false;
    const m=mainAt(k), d=spansOf(ty)[pSpan[m]], dw=d[0], dh=d[1];   // (dims(m): a building that joins up, without the pair made)
    for (let cy=0;cy<dh;cy++) for (let cx=0;cx<dw;cx++){ const c=m+cy*PW+cx, px=c%PW, py=(c/PW)|0; if (px<x0 || px>=x0+w || py<y0 || py>=y0+h) return false; }   // (cover(m): each of its plots one of the square's)
  }
  return true;
}
export function joinGatherers(n: Nation){
  const id=n.id, gather=n.tier[R_GATHER];   // (blacksmiths join up whatever is researched: they are only prettier for it)
  if (gather<2 && !n.smithies) return;
  // main plots, top-left first: only those that join up (since v185; every building before, copied and sorted, at every count). No plot comes to
  // join up in the loops below (a join turns plots into parts), and each plot is looked at again there, so it is the same.
  const B=n.blds; if (JOINING.length<B.length) JOINING=new Int32Array(B.length*2);
  const plots=JOINING; let np=0;
  for (let i=0;i<B.length;i++){ const q=B[i]; if (joinsUp(pType[q])) plots[np++]=q; }
  for (let i=1;i<np;i++){ const v=plots[i]; let j=i-1; while (j>=0 && plots[j]>v){ plots[j+1]=plots[j]; j--; } plots[j+1]=v; }   // (in order of plot, as the sort of them)
  // four of a kind in a square (a gatherer's 4×4, a blacksmith's 2×2), whatever they were joined as before
  for (let i=0;i<np;i++){
    const q=plots[i], ty=pType[q]; if (!joinsUp(ty) || (ty===B_SMITHY ? 3 : gather)<3 || pOwner[q]!==id || pSpan[q]===2 || mainAt(q)!==q) continue;
    const S=spansOf(ty)[2], w=S[0], h=S[1];
    if (q%PW+w>PW || ((q/PW)|0)+h>PH) continue;
    const hw=w>>1, hh=h>>1; if (joinKind(q+hw,id)!==ty || joinKind(q+hh*PW,id)!==ty || joinKind(q+hh*PW+hw,id)!==ty) continue;   // (the other three quarters of a kind first, as the square needs: since v182, the square's every plot looked at before)
    if (!wholeSquare(q,w,h,ty,id)) continue;
    joinAt(q,2,ty,id);
  }
  // two of a kind side by side, the left one's top-left with the right one's
  for (let i=0;i<np;i++){
    const q=plots[i], ty=pType[q]; if (!joinsUp(ty) || (ty===B_SMITHY ? 3 : gather)<2 || pOwner[q]!==id || pSpan[q]!==0 || mainAt(q)!==q) continue;
    const w=spansOf(ty)[0][0]; if (q%PW+2*w>PW) continue;
    const r=q+w; if (pType[r]!==ty || pOwner[r]!==id || pSpan[r]!==0 || pBurn[r]>0) continue;
    joinAt(q,1,ty,id);
  }
}


/* ---------- watchtowers: four places round a region's works (since v121) ----------
   A region has four places for watchtowers, one at each corner round its works (its resource point: the sawmill, quarry, copper mine or
   farmland round its flag; round the flag itself if it has none). A kingdom builds them one at a time, in a region of its own (flag up, not
   occupied): one, two, or all four, as it thinks fit. Each tower shoots by itself, at a man of an army inside the region at war with its
   owner, and each slows the region's capture by a quarter of a fort of its tier (sim/war.ts). They work only while the region is in their
   owner's hands: an occupied region's towers neither shoot its occupier nor its owner come to take it back. A watchtower is never burned
   down by an army and stands in nobody's way. (Before v121 the four were built together, as one fort of a region.) */
const slotsOf=new Map<number, number[]>(); let slotsFor: Int32Array | null=null;
/** The four watchtower places of region r (plots: north-west, north-east, south-west, south-east of its works; -1 where none fits). */
export function fortSlots(r: number): number[] {
  if (slotsFor!==RG.tiles){ slotsOf.clear(); slotsFor=RG.tiles; }
  const known=slotsOf.get(r); if (known) return known;
  const out=[-1,-1,-1,-1];
  if (r>0 && r<RG.n){
    const site=RG.site[r], f=RG.flag[r];
    let x0: number, y0: number, w: number;   // the block the towers stand round: the 2×2 works, else the flag's plot
    if (site>=0){ x0=site%PW; y0=(site/PW)|0; w=2; }
    else if (f>=0){ x0=(f%TW)>>2; y0=((f/TW)|0)>>2; w=1; }
    else { slotsOf.set(r,out); return out; }
    const inside=(x: number, y: number) => x>=x0 && x<x0+w && y>=y0 && y<y0+w;
    const fits=(x: number, y: number) => { if (x<0 || y<0 || x>=PW || y>=PH || inside(x,y)) return false; const k=y*PW+x; return !!pBuild[k] && region[pCenter[k]]===r && !out.includes(k); };
    const corners: [number, number, number, number][] = [[x0-1,y0-1,-1,-1],[x0+w,y0-1,1,-1],[x0-1,y0+w,-1,1],[x0+w,y0+w,1,1]];
    corners.forEach(([cx,cy,sx,sy],i) => {
      // the corner itself, else the nearest place on its side of the works (no further than 3 plots)
      let best=-1, bd=Infinity;
      for (let dy=-3;dy<=3;dy++) for (let dx=-3;dx<=3;dx++){
        const x=cx+dx, y=cy+dy; if ((x-x0-(w-1)/2)*sx<0 || (y-y0-(w-1)/2)*sy<0 || !fits(x,y)) continue;
        const d=dx*dx+dy*dy; if (d<bd){ bd=d; best=y*PW+x; }
      }
      out[i]=best;
    });
  }
  slotsOf.set(r,out); return out;
}
/** The kingdom whose castle stands in region r (its capital's region), or 0. */
export function capitalIn(r: number){
  if (!r) return 0;
  for (let i=1;i<W.nations.length;i++){ const n=W.nations[i]; if (n.alive && n.capTile>=0 && region[n.capTile]===r) return i; }
  return 0;
}
export const CAPITAL_TIER = 4;   // a capital's region counts as four watchtowers (the castle is its fort; it is stormed, not occupied)
/** The watchtowers standing in region r's places that belong to its owner (none while nobody owns it). */
export function towersOf(r: number): number[] {
  const o=W.rOwner[r]; if (!o) return [];
  return fortSlots(r).filter(q => q>=0 && pType[q]===B_TOWER && pOwner[q]===o && pBurn[q]<=0);
}
/** How strongly region r defends itself, as a fort of that tier: a capital's 4; else its towers' tiers over 4 (four of tier 1: 1). */
export const fortTier = (r: number) => capitalIn(r) ? CAPITAL_TIER : builtTier(r);
/** Region r's watchtowers, as a fort: how many stand (since v132; each slows its capture by 40%: FORT_SLOW). */
export function builtTier(r: number){ return towersOf(r).length; }
/** The free place of region r nearest tile t (or -1 if all four are built or none fits); `any`: the nearest place, built or not. */
export function slotNear(r: number, t: number, any=false){
  const tx=(t%TW)>>2, ty=((t/TW)|0)>>2; let best=-1, bd=Infinity;
  for (let $i=0, $L=fortSlots(r); $i<$L.length; $i++){ const q=$L[$i];
    if (q<0 || (!any && pType[q]===B_TOWER)) continue;
    const d=(q%PW-tx)**2+(((q/PW)|0)-ty)**2; if (d<bd){ bd=d; best=q; }
  }
  return best;
}
/** Why kingdom n can't build a watchtower on plot q (one of its region's four places), or null. */
export function towerProblem(n: Nation, q: number): string | null {
  if (!towerRule.on) return 'Watchtowers are gone';
  if (q<0 || q>=NP) return 'Pick a region';
  const r=region[pCenter[q]];
  if (!r) return 'Pick a region';
  if (W.rOwner[r]!==n.id || W.rOcc[r]) return 'Only in your regions';
  if (capitalIn(r)) return 'The castle defends here';
  if (!fortSlots(r).includes(q)) return 'Place by the region\'s works';
  if (pType[q]===B_TOWER) return 'A watchtower stands there';
  const m=pType[q]===B_PART ? pMain[q] : q;
  if (pType[m]===B_CASTLE || pType[q]===B_CPART) return 'The castle stands there';
  if (owner[pCenter[q]]!==n.id) return 'The ground there is not yours';
  const s=structureOf(B_TOWER)!; if (!canAfford(n,s)) return 'Not enough materials';
  return null;
}
/** Watchtowers are out of the game since v166: nobody builds them, player or bot (tests of the tower rules switch them on). */
export const towerRule = { on: false };
/** Kingdom n builds a watchtower on plot q, one of its region's four places, over whatever of its own stands there. */
export function buildTower(n: Nation, q: number){
  if (towerProblem(n,q)) return false;
  const s=structureOf(B_TOWER)!;
  costFor(n,s).forEach((c,g) => n.stock[g]-=c);
  for (let $i=0, $L=underneath(q,B_TOWER); $i<$L.length; $i++) { const m=$L[$i]; demolish(m); }
  placeBuilding(q,n.id,B_TOWER,false);
  countUp(n,B_TOWER);
  return true;
}
