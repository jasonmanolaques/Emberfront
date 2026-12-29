/* ---------- bots ---------- */
import { B_EMPTY, B_RUINS, B_PART, B_FARM, B_TOWER, B_BARRACKS, B_MINTER, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_RESEARCH, B_EMBASSY, B_GUILD, B_SMITHY, B_HOSPITAL, B_HOUSE, B_ARCHERY, B_ELITE, PW, PH, NP, TW, WAGE, WAGE_IDLE, NAVAL, GAME_SPEED } from '../core/constants';
import { W, owner, isle, pType, pOwner, pAband, pMain, type Nation, pElite } from './state';
import { settleRegion, freeIn, settleProblem, touchesOpen } from './territory';
import { grossIncome, incomeParts } from './sim';
import { R_HOUSING, R_TAXES, R_INFANTRY, R_TOWERS, R_CASTLE, R_GATHER, R_MEDICS, TOPICS, MAX_TIER, setStudy, maxed, hasMedics } from './research';
import { UNIT_SIZE, units, maxHp, type Unit } from './army';
import { eliteStructure, GATHERERS, dimsInto, DIMS, canAfford, costFor, placeProblem, build, anyWithin, isEnemyLand, structureOf, fortSlots, towersOf, towerProblem, buildTower, capitalIn, type Over } from './buildings';
import { plannedWall, wallPlots, townRing, ringOf, wallNeighbours, standingTower, WALL_MIN, WALL_MAX } from './fort';
import { waiting, FORT_UPKEEP, contested, neutralIn, blowOf, arrowOf, garrisonOf, humanById, O_RETURN, enemyIn, keptCount, occupiedCount } from './war';
import { ARMY_SP, WIDTH, warringNow, allied, atWar, ready, endWar, refusePeace, acceptPeaceSteps, P_GOALS, P_WHITE, P_INDEP, P_SUBJ, risingOf, wantsPeace, outlook, warAge, declareWar, declareProblem, neighboursOf, began, besideHeld, armyOrderSteps, armyProblem, armyMembers, armyOf, A_HOME, A_HOLD, A_BATTLE, O_ATTACK, O_DEFEND, O_NONE, O_RETREAT } from './war';
import { RG, flagXY, holdsRegion, region } from './regions';
import { tileOf, H_SOLDIER } from './population';
import type { Army, Human } from './state';

const WALL = -1;   // a tower of the town wall, in a wishlist
const STALE = 1800;   // ticks a war's border may stand still (3 minutes) before a bot thinks of ending it
const STUCK = 600;   // ticks an attack may make no headway (a minute) before a bot pulls back to the border to mass a second wave
const MASS_WAIT = 1500;   // ...and the longest it waits there for the recruits
const LOPSIDED = 2;   // ...when one side has lost this many times the other's dead (and enough have died to tell)
/** Is n losing people to homelessness: a tenth of them or more without a home (on their way to
    begging, and to dying of want)? */
export function beggarProblem(n: Nation){
  const people=n.villagers+n.soldiers+n.beggars;
  return people>=8 && n.homeless>=3 && n.homeless>=people*0.1;
}
/** A beggar problem with no peaceful way out: no open land to settle, and its houses as good as its
    research and builders make them (or two minutes of trying). */
export const stuck = (n: Nation) => beggarProblem(n) && !W.contact[n.id*W.M] && ((maxed(n,R_HOUSING) && n.guilds>0) || W.simTime-n.hungry>120);
/** More homes than people: a house may come down for something the kingdom needs. */
const spareHomes = (n: Nation) => !beggarProblem(n) && (n.abandoned>0 || n.beds>=n.villagers+n.soldiers+n.beggars+3);
/** How many of n's plots stand empty. */
const emptyPlots = (n: Nation) => { let k=0; for (let $i=0, $L=n.plots; $i<$L.length; $i++) { const q=$L[$i]; if (pType[q]===B_EMPTY || pType[q]===B_RUINS) k++; } return k; };
const TOWN = [B_BARRACKS, B_ARCHERY, B_MINTER, B_RESEARCH, B_EMBASSY, B_GUILD, B_SMITHY, B_HOSPITAL];   // workshops: inside the wall
/** What a bot builds before anything else, while it has too few: the stockpile only comes from the
    gathering buildings, so wood first (a plantation pays for itself in 2 and a half minutes), then
    stone and copper, and a research station to join them into bigger ones. It saves up for these. */
/* (since v185 what a bot wants is written into lists kept for the purpose, with a count, in the same order: the lists of tuples, their sorts,
   filters and copies, made two or three times at every look, were garbage) */
const GW_T=new Int32Array(3), GW_H=new Int32Array(3), GW_K=new Float64Array(3), GW_O=new Int32Array(3);
/** groundwork's list into out (from 0); how many. */
function groundworkInto(n: Nation, out: Int32Array): number {
  // the gatherers still short of their goal, the one whose good the stockpile is lowest in first (wood is what most is built of), so that
  // none is left for ever behind the others by the goods they take
  let m=0;
  if (n.plantations<5+(n.tiles/900|0)){ GW_T[m]=B_PLANTATION; GW_H[m]=n.plantations; GW_K[m]=n.stock[0]*0.5; m++; }
  if (n.quarries<3+(n.tiles/700|0)){ GW_T[m]=B_QUARRY; GW_H[m]=n.quarries; GW_K[m]=n.stock[1]*0.25; m++; }
  if (n.copperMines<1+(n.tiles/1400|0)){ GW_T[m]=B_COPPERMINE; GW_H[m]=n.copperMines; GW_K[m]=n.stock[2]; m++; }
  // (one that stands in an unfinished square of four goes on with it: they are built side by side, so research can join them)
  // (in order: one still in a square first, then the good the stockpile has least of, then by type: the sort of them as it was)
  for (let i=0;i<m;i++) GW_O[i]=i;
  for (let i=1;i<m;i++){
    const v=GW_O[i]; let j=i-1;
    while (j>=0){ const u=GW_O[j]; if (!(((GW_H[u]%4===0 ? 1 : 0)-(GW_H[v]%4===0 ? 1 : 0) || GW_K[u]-GW_K[v] || GW_T[u]-GW_T[v])>0)) break; GW_O[j+1]=u; j--; }
    GW_O[j+1]=v;
  }
  for (let i=0;i<m;i++) out[i]=GW_T[GW_O[i]];
  if (!n.labs && n.plantations+n.quarries+n.copperMines>=3 && n.tier[R_GATHER]<MAX_TIER) out[m++]=B_RESEARCH;
  return m;
}
/** Has the kingdom the footing to build towers: a few plantations and quarries bringing in wood and stone? (At war it builds them regardless.) */
const footing = (n: Nation) => n.plantations>=3 && n.quarries>=2;
/** What comes before everything else, in order: the first plantation and the first quarry (wood and stone are what everything is built of, and nothing brings
    them in without one: a kingdom that spends its starting goods on farms first sits for ever with the rest too dear), then a farm while one is wanted, then
    the other gatherers. */
const GWL=new Int32Array(4);
/** foundations' list into out (from 0); how many. */
function foundationsInto(n: Nation, out: Int32Array): number {
  const ng=groundworkInto(n,GWL); let k=0;
  for (let i=0;i<ng;i++) if (mustFirst(n,GWL[i])) out[k++]=GWL[i];
  if (earlyFarm(n)) out[k++]=B_FARM;
  for (let i=0;i<ng;i++) if (!mustFirst(n,GWL[i])) out[k++]=GWL[i];
  return k;
}
/** The first plantation and the first quarry come before anything. */
const mustFirst = (n: Nation, t: number) => (t===B_PLANTATION && n.plantations<1) || (t===B_QUARRY && n.quarries<1);
function earlyFarm(n: Nation){
  if (beggarProblem(n) || n.capTile<0) return false;
  return n.farms<Math.min(2+Math.ceil((n.plantations+n.quarries+n.copperMines)*0.25),3+(n.tiles/60|0));
}
/** What a bot would build next, most wanted first. */
const WISH=new Int32Array(64);
/** What a bot would build next, most wanted first: into WISH; how many. */
function wishlistInto(n: Nation, exposed: boolean): number {
  const w=WISH; let k=foundationsInto(n,w); const hungry=beggarProblem(n);
  // beggars in the streets: better houses before anything else (a guild's builders raise them, once
  // housing research allows it; a research station to get there)
  if (hungry){
    if (n.tier[R_HOUSING]>=2 && n.guilds<1+(n.tiles/1500|0)) w[k++]=B_GUILD;
    else if (n.tier[R_HOUSING]<2 && !n.labs && n.tiles>=150) w[k++]=B_RESEARCH;
  }
  // (soldiers left without room in a barracks guarding the wall's openings: the count of its lone towers made for it is gone with the
  // towers, since v185)
  if (!n.barracks && n.soldierShare>0) w[k++]=B_BARRACKS;
  // room in the barracks for the army it keeps (new modules join the old, making one bigger army): since v129 the cheap levy is the
  // bulk around the elites' professional core, so it grows with the kingdom's manpower (a levy module for every 35 people)
  else if (n.soldiers>n.barracks*UNIT_SIZE-2 && levyOf(n)<levyCap(n)) w[k++]=n.archeries*3<levyOf(n)-1 ? B_ARCHERY : B_BARRACKS;   // (about one module in three for archers, beside the spearmen's)
  // the capital is the heart of a kingdom: its wall of watchtowers comes first, and only once that
  // stands (adequately) does a bot spread towers to its borders, as lone outposts facing its neighbours
  // (watchtowers are off for now: no wall, no outposts)
  void wallDue; void capitalSafe; void wallNeighbours;
  // farms bring people faster: none while beggars crowd the streets; with land lying empty, more,
  // grown together into one big farmland
  // (farms are the foundation: more people, more taxes. Each is 5% dearer than the last, so the want is a steady one)
  if (!hungry && n.farms < 3+(n.tiles/250|0)) w[k++]=B_FARM;
  else if (!n.homeless && n.beds>=n.villagers+n.soldiers && n.plots.length>=12 && n.farms<3+(n.tiles/120|0) && emptyPlots(n)>n.plots.length*0.3) w[k++]=B_FARM;   // (only while everyone has a home)
  if (n.minters < 1+(n.tiles/1500|0)) w[k++]=B_MINTER;
  // learning once the kingdom has found its feet, and a guild to build on what it learns
  if (n.farms && n.tiles>=300 && !allMaxed(n) && n.labs < 1+(n.tiles/2500|0)) w[k++]=B_RESEARCH;
  if (!teamsOn() && n.farms>=2 && n.tiles>=150 && freeEmbassy(n.id)<0 && n.embassies<1+(n.tiles/1200|0)) w[k++]=B_EMBASSY;   // (diplomats: an embassy serves one country, so one more when all serve others)
  if (n.tier[R_HOUSING]>=2 && n.guilds < 1+(n.tiles/4000|0)) w[k++]=B_GUILD;
  if (n.tier[R_INFANTRY]>=2 && n.barracks && n.smithies < 1+(n.barracks/6|0)) w[k++]=B_SMITHY;
  // a hospital (more with a bigger army and a bigger land) once field medics are learned: fewer soldiers lost for good
  if (hasMedics(n) && n.soldiers>=10 && n.hospitals < Math.min(1+(n.soldiers/30|0),1+(n.tiles/800|0))) w[k++]=B_HOSPITAL;
  // a steady supply of whatever the land is poorest in
  const st=n.stock, wood=st[0], stone=st[1], copper=st[2], few=Math.min(wood,stone,copper);
  // one plot each, set side by side (pickPlot) so research can join them into bigger ones
  const enough=2+(n.tiles/700|0);
  if (copper===few && n.copperMines < enough) w[k++]=B_COPPERMINE;
  if (stone===few && n.quarries < enough) w[k++]=B_QUARRY;
  if (wood===few && n.plantations < enough) w[k++]=B_PLANTATION;
  // short of homes and of room to build them: the free plots are kept for houses (but for what improves them)
  if (hungry && emptyPlots(n)<n.homeless*2){ let j=0; for (let i=0;i<k;i++){ const t=w[i]; if (t===B_GUILD || t===B_RESEARCH) w[j++]=t; } k=j; }
  return k;
}
/** Is every topic of research learned as far as it goes? */
const allMaxed = (n: Nation) => { for (let i=0;i<TOPICS.length;i++) if (!maxed(n,TOPICS[i])) return false; return true; };
/** How much danger a bot sees: 0 nobody next door, 1 neighbours, 2 at war, 3 at war and outnumbered. */
function danger(n: Nation, exposed: boolean){
  let war=false; for (let o=1;o<W.M;o++) if (o!==n.id && atWar(n.id,o)){ war=true; break; }
  return war ? (outnumbered(n) ? 3 : 2) : exposed ? 1 : 0;
}
/** Is the capital adequately guarded: its town wall planned and at least 70% of it standing? */
export function capitalSafe(n: Nation){
  if (!n.wallR || n.capTile<0) return false;
  for (let R=WALL_MIN;R<=n.wallR;R++){   // (a ring the town has outgrown, standing as an inner wall, counts)
    const ring=wallPlots(n,R); if (!ring.length) continue;
    if (ring.filter(q => standingTower(q,n.id)).length >= ring.length*0.7) return true;
  }
  return false;
}
const WALL_GAP = [45, 24, 10, 6];   // seconds between towers of the wall, by danger
/** Is it time for another tower of the town wall? Planning it first, once the town is worth guarding. */
function wallDue(n: Nation, exposed: boolean){
  if (n.capTile<0 || !n.farms || W.simTime<n.nextWall) return false;
  if (!n.wallR){
    if (n.tiles<(exposed ? 250 : 450) || n.bCount<6) return false;
    n.wallR=planRing(n,townRing(n));
  }
  return true;
}
/** Picks the ring for a town wall, from `from` out: the first where at least 60% of the line can
    hold a tower (free ground of ours, or a tower already), else the one where most can. */
function planRing(n: Nation, from: number){
  let best=from, bf=-1;
  for (let R=from;R<=WALL_MAX;R++){
    const ring=wallPlots(n,R); if (!ring.length) continue;
    const fit=ring.filter(q => standingTower(q,n.id) || !placeProblem(n,q,B_TOWER,'houses')).length/ring.length;
    if (fit>=0.6) return R;
    if (fit>bf){ bf=fit; best=R; }
  }
  return best;
}
/** Where the next tower of the wall goes: on the planned ring, beside one already standing where it
    can, facing the neighbours first. -1 if the ring has nowhere left to build. */
function wallPlot(n: Nation){
  const cx=n.capPlot%PW+1, cy=((n.capPlot/PW)|0)+1, M=W.M;   // (the castle's middle, in plots)
  let tx=0, ty=0;
  for (let o=1;o<M;o++){
    const D=W.nations[o]; if (o===n.id || !D.alive || D.capTile<0 || !W.contact[n.id*M+o] || allied(n.id,o)) continue;
    const dx=D.capPlot%PW-cx, dy=((D.capPlot/PW)|0)-cy, L=hypot(dx,dy)||1, k=(atWar(n.id,o) ? 3 : 1)*(D.strength+1)/(n.strength+1);
    tx+=dx/L*k; ty+=dy/L*k;
  }
  const T=hypot(tx,ty)||1;
  let best=-1, bs=-Infinity;
  for (let $i=0, $L=wallPlots(n); $i<$L.length; $i++){ const q=$L[$i];
    if (placeProblem(n,q,B_TOWER,'houses')) continue;   // a house in the way of the wall comes down
    const dx=q%PW+0.5-cx, dy=((q/PW)|0)+0.5-cy, L=hypot(dx,dy)||1;
    const s=(wallNeighbours(q,n.id) ? 10 : 0)+8*(dx*tx+dy*ty)/(L*T)-(pType[q]===B_EMPTY || pType[q]===B_RUINS ? 0 : 3)+W.srand()*2;
    if (s>bs){ bs=s; best=q; }
  }
  return best;
}
const sameNeighbour = (q: number, type: number, id: number) => {
  for (let e=0;e<4;e++){ const k = e===0 ? q-1 : e===1 ? q+1 : e===2 ? q-PW : q+PW; if (k>=0 && pType[k]===type && pOwner[k]===id) return true; }   // (no list of four made: since v185)
  return false;
};
/** Does plot (px,py) hold a gathering building of `type` of id's (any part of it)? */
const gathererAt = (px: number, py: number, type: number, id: number) => {
  if (px<0 || py<0 || px>=PW || py>=PH) return false;
  const k=py*PW+px, m=pType[k]===B_PART ? pMain[k] : k; return pType[m]===type && pOwner[m]===id;
};
/** For a gathering building (2×2 plots) with its top-left at q: how many of the other three 2×2 places of the 4×4 square round it already hold
    one of `type` of id's (three means it completes a square: four join into one with research), and whether one stands just left or right
    of it (two side by side join into one). */
function gathererFit(q: number, type: number, id: number): number {
  // (as a number: twice the count, and one more for one beside it; the places worked out in turn: since v185 a list of lists and a pair at
  // every look, hundreds of looks a pick)
  const x=q%PW, y=(q/PW)|0; let best=0;
  for (let s=0;s<4;s++){
    const sx=s&1 ? 0 : -2, sy=s&2 ? 0 : -2; let k=0;
    for (let d=0;d<4;d++){ const px=x+sx+(d&1 ? 2 : 0), py=y+sy+(d&2 ? 2 : 0); if ((px===x && py===y) || !gathererAt(px,py,type,id)) continue; k++; }
    if (k>best) best=k;
  }
  return best*2+(gathererAt(x-2,y,type,id) || gathererAt(x+2,y,type,id) ? 1 : 0);
}

/** Where a new barracks module goes: beside the biggest barracks, so its army grows (the free
    plot nearest the castle); if it has no room, or there is none yet, anywhere. */
const BP_U: Unit[]=[];
function barracksPlot(n: Nation){
  // (its barracks the biggest first, ties by key, in a list kept for the purpose; the four plots round each worked out in turn, and each
  // one's distance from the castle once: since v185 a copy of the list, a list of four at every plot and a closure at every look)
  const src=units[n.id], cap=n.capPlot, cx=cap%PW, cy=(cap/PW)|0, U=BP_U; let nu=0;
  if (src) for (let i=0;i<src.length;i++){
    const u=src[i]; let j=nu++;
    while (j>0){ const v=U[j-1]; if (!((u.plots.length-v.plots.length || v.key-u.key)>0)) break; U[j]=v; j--; }
    U[j]=u;
  }
  for (let i=0;i<nu;i++){
    const P=U[i].plots; let best=-1, bd=0;
    for (let a=0;a<P.length;a++){
      const p=P[a];
      for (let e=0;e<4;e++){
        const q = e===0 ? p-PW : e===1 ? p+1 : e===2 ? p+PW : p-1;
        if (q>=0 && q<NP && Math.abs(q%PW-p%PW)<=1 && !placeProblem(n,q,B_BARRACKS,'houses')){
          const d=(q%PW-cx)**2+((q/PW|0)-cy)**2;
          if (best<0 || d<bd || (d===bd && q<best)){ best=q; bd=d; }
        }
      }
    }
    if (best>=0) return best;
  }
  return -1;
}
/** What a bot's new building of `type` may go over: workshops and towers a house, and anything a
    house while the kingdom has more homes than people; otherwise only bare ground. */
const over = (n: Nation, type: number): Over => TOWN.includes(type) || type===B_TOWER || spareHomes(n) || (type!==B_HOUSE && houseBound(n)) ? 'houses' : 'none';
/** Hemmed in by its own houses (since v125): next to no bare ground left and most of its plots houses, so a building worth having may go
    over a house (its people find room elsewhere, or the kingdom looks for more land, by war if need be). Worked out once a tick. */
const hbTick=new Int32Array(256).fill(-1), hbVal=new Uint8Array(256);
function houseBound(n: Nation){
  if (hbTick[n.id]===W.tickN) return hbVal[n.id]===1;
  let houses=0, bare=0; for (let $i=0, $L=n.plots; $i<$L.length; $i++){ const q=$L[$i]; const t=pType[q]; if (t===B_HOUSE) houses++; else if (t===B_EMPTY || t===B_RUINS) bare++; }
  const v=bare<=2 && houses>n.plots.length*0.55 && n.plots.length>=20;
  hbTick[n.id]=W.tickN; hbVal[n.id]=v ? 1 : 0; return v;
}
/** How many of plot q's neighbours (corners counting less) are farms of n's: fields grow together. */
function fieldNeighbours(q: number, id: number){
  const x=q%PW, y=(q/PW)|0; let s=0;
  for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++){
    if ((!dx && !dy) || x+dx<0 || y+dy<0 || x+dx>=PW || y+dy>=PH) continue;
    const k=q+dy*PW+dx; if (pType[k]===B_FARM && pOwner[k]===id) s+=dx && dy ? 1 : 3;
  }
  return s;
}
/** Picks a plot for `type`: towers go toward enemies; barracks join the biggest barracks; the rest
    gather next to their own kind, near the capital. */
/** Where a new plantation, quarry or copper mine goes: next to the ones it has of its kind, the spot
    that completes (or most fills) a 2×2 square; -1 if it has none or no room beside them. */
const GPLOTS=new Int32Array(40);
function gathererPlot(n: Nation, type: number){
  let best=-1, bs=0;
  // (the first 40 of its kind, in a list kept for the purpose, and the eight places round each worked out in turn: since v185, every building
  // sifted into a new list, cut to 40, and the places made as a list of new pairs, at every look)
  const mine=GPLOTS, cap=n.capPlot; let nm=0;
  for (let $i=0, $L=n.blds; $i<$L.length; $i++){ const q=$L[$i]; if (pType[q]===type && pOwner[q]===n.id){ mine[nm++]=q; if (nm===40) break; } }
  for (let i=0;i<nm;i++){
    const p=mine[i];
    // the 2×2 places round it, in step with it (so that two side by side, and four in a square, can join)
    dimsInto(p); const w=DIMS[0], h=DIMS[1], x0=p%PW, y0=(p/PW)|0;
    for (let e=0;e<8;e++){
      const dx=e===0 || e===6 ? -2 : e===1 || e===7 ? w : e===2 || e===3 ? 0 : w-2, dy=e===0 || e===1 ? 0 : e===2 || e===4 ? -2 : e===3 || e===5 ? h : h-2;
      const x=x0+dx, y=y0+dy; if (x<0 || y<0 || x+1>=PW || y+1>=PH) continue;
      const q=y*PW+x;
      if (placeProblem(n,q,type,over(n,type)) || plannedWall(n,q)) continue;   // (the line of the wall is kept clear; over a house only when hemmed in by them)
      const fit=gathererFit(q,type,n.id), sq=fit>>1, pair=(fit&1)===1;
      const s=sq*10 + (pair ? 6 : 0) - hypot(x-cap%PW,y-((cap/PW)|0))*0.05;
      if (s>bs){ bs=s; best=q; }
    }
  }
  return best;
}
/** A gathering building's score at q, d from the castle: side by side, then in squares (gathererFit, looked at once). */
const gatherScore = (q: number, type: number, id: number, d: number) => { const fit=gathererFit(q,type,id); return -d*0.3 + ((fit&1)===1 ? 12 : 0) + 8*(fit>>1); };
function pickPlot(n: Nation, type: number){
  if (type===B_BARRACKS || type===B_ARCHERY){ const q=barracksPlot(n); if (q>=0) return q; }
  if (GATHERERS.includes(type)){ const q=gathererPlot(n,type); if (q>=0) return q; }
  const srand=W.srand, cap=n.capPlot; let best=-1, bs=-Infinity;
  for (let k=0;k<24 && n.plots.length;k++){
    const q=n.plots[(srand()*n.plots.length)|0];
    // workshops and towers may go over a house where they are wanted (its people build another)
    if (placeProblem(n,q,type,over(n,type)) || plannedWall(n,q)) continue;   // the line of the wall is kept clear
    const d=hypot(q%PW-cap%PW, ((q/PW)|0)-((cap/PW)|0));
    // bare ground first, then an empty house, and a lived-in one last
    let s = (pType[q]===B_EMPTY || pType[q]===B_RUINS ? 0 : pType[q]===B_HOUSE && pAband[q] ? -1 : -6)
      + (type===B_TOWER ? (anyWithin(q,n.id,2,isEnemyLand) ? 20 : 0) - d*0.2
        : type===B_FARM ? -d*0.4 + 4*fieldNeighbours(q,n.id)   // fields together, in one big farmland
        : GATHERERS.includes(type) ? gatherScore(q,type,n.id,d)   // side by side, then in squares: research joins them
        : -d + (sameNeighbour(q,type,n.id) ? 12 : 0));
    // with a wall planned, a proper town: fields outside it, workshops inside
    if (n.wallR && type!==B_TOWER){ const inside=ringOf(n,q)<n.wallR; s += type===B_FARM ? (inside ? -8 : 6) : TOWN.includes(type) ? (inside ? 8 : -4) : 0; }
    s += srand()*3;
    if (s>bs){ bs=s; best=q; }
  }
  return best;
}

/** Bots study whichever topic is furthest behind: housing first, then infantry, the watchtowers,
    the castle and taxation; a kingdom with enemies on its border puts its towers before its houses. */
function botStudy(n: Nation, exposed: boolean){
  if (beggarProblem(n) && !maxed(n,R_HOUSING)){ setStudy(n,R_HOUSING); return; }   // room for the beggars first
  // with two or more gathering buildings, joining them is the next thing to learn (but for towers, on the border)
  if (n.plantations+n.quarries+n.copperMines>=2 && n.tier[R_GATHER]<MAX_TIER){ setStudy(n,R_GATHER); return; }
  // a kingdom with an army and the means to spare learns field medics, to keep its soldiers alive
  if (!hasMedics(n) && n.soldiers>=12 && n.gold>500 && n.tier[R_INFANTRY]>=2 && !beggarProblem(n)){ setStudy(n,R_MEDICS); return; }
  if (hasMedics(n) && !maxed(n,R_MEDICS) && n.hospitals>0 && n.soldiers>=20 && n.gold>800 && !beggarProblem(n)){ setStudy(n,R_MEDICS); return; }   // better care, once the hospitals stand and the army is big
  const order=exposed ? [R_INFANTRY, R_GATHER, R_HOUSING, R_TAXES] : [R_GATHER, R_HOUSING, R_INFANTRY, R_TAXES];   // (watchtowers and the castle's guns are off for now)
  void R_TOWERS; void R_CASTLE;
  let best=order[0]; for (let $i=0, $L=order; $i<$L.length; $i++) { const t=$L[$i]; if (n.tier[t]<n.tier[best]) best=t; }
  setStudy(n,best);
}

/** The levy barracks n has (plain and archer modules: not the elites'). */
const levyOf = (n: Nation) => n.barracks-n.elites;
/** How many levy modules a bot keeps (since v129): one, and one more for every 35 people (villagers and soldiers), as far as its land allows. */
export const levyCap = (n: Nation) => Math.min(2+(n.tiles/400|0), 1+((n.villagers+n.soldiers)/35|0));
/** How many barracks a bot wants of each elite it has unlocked (since v129): one, and one more for every 800 tiles, up to 3. */
export const eliteWant = (n: Nation) => Math.min(3,1+(n.tiles/800|0));
/** The unlocked elite a bot should build a barracks for next (fewest of its own first), or 0. */
export function eliteDue(n: Nation){
  // (the unlocked looked at in turn, as unlockedOf lists them, the buildings by index: since v185 without the list, and the loop over the
  // buildings inside the loop over them made garbage at every building)
  let best=0, bk=-1; const B=n.blds, id=n.id;
  for (let e=1;e<ELITES.length;e++){
    if (!unlocked(id,e)) continue;
    if (bk<0) bk=eliteWant(n);
    let k=0; for (let i=0;i<B.length;i++){ const q=B[i]; if (pElite[q]===e && pOwner[q]===id) k++; }
    if (k<bk){ bk=k; best=e; }
  }
  return best;
}
const FIRST=new Int32Array(8), HOLD=new Uint8Array(4);
function botBuild(n: Nation, exposed: boolean){
  botStudy(n,exposed);
  // the professional core first (since v129): an elite barracks for every elite unlocked (its key provinces all held), more as the kingdom
  // grows, beside the others, before anything else; while one is due the levy barracks wait, so the goods go to it
  const due=eliteDue(n);
  let levyWaits=false;
  if (due){
    const q=n.barracks ? barracksPlot(n) : pickPlot(n,B_BARRACKS);
    if (q>=0){ levyWaits=true; if (canAfford(n,eliteStructure(due)) && build(n,q,B_ELITE,over(n,B_BARRACKS),due)) return; }
  }
  let saving=false;   // threatened and short of a wall tower: lesser works don't get its stone
  const nf=foundationsInto(n,FIRST), hold=HOLD; hold.fill(0);   // (short of a gathering building: lesser works don't get the goods it needs)
  const nw=wishlistInto(n,exposed);
  for (let i=0;i<nw;i++){
    const type=WISH[i], s=structureOf(type===WALL ? B_TOWER : type)!, C=s.cost;
    if (saving && C[1]>0) continue;
    if (levyWaits && (type===B_BARRACKS || type===B_ARCHERY)) continue;
    if (type!==B_BARRACKS && type!==B_ARCHERY && type!==WALL && type!==B_EMBASSY){ let held=false; for (let g=0;g<C.length;g++) if (C[g]>0 && hold[g]){ held=true; break; } if (held) continue; }   // (barracks, the capital's wall and an embassy are never put off for the gatherers: they are cheap; any gatherer waits for the one before it)
    if (!canAfford(n,s)){
      if (type===WALL && danger(n,exposed)) saving=true;
      let first=false; for (let j=0;j<nf;j++) if (FIRST[j]===type){ first=true; break; }
      if (first){ const c=costFor(n,s); for (let g=0;g<c.length;g++) if (c[g]>0) hold[g]=1; }
      continue;
    }
    if (type===WALL){
      const q=wallPlot(n);
      if (q>=0 && build(n,q,B_TOWER,'houses')){ n.nextWall=W.simTime+(WALL_GAP[danger(n,exposed)]+W.srand()*5)*(n.stock[1]>40 ? 0.5 : 1); return; }   // faster with stone to spare
      // the ring is done (or can't be built further): a new one further out once the town outgrows it,
      // or sooner if this one could hardly be built at all
      const R=townRing(n), ring=wallPlots(n), built=ring.filter(k => standingTower(k,n.id)).length;
      if (q<0 && (R>n.wallR+1 || built<ring.length*0.6) && n.wallR<WALL_MAX) n.wallR=planRing(n,Math.max(R,n.wallR+1));
      else n.nextWall=W.simTime+30;
      continue;
    }
    const q=pickPlot(n,type);
    if (q>=0 && build(n,q,type,over(n,type))) return;
  }
}

/** How much free land n could still settle (since v125): the free tiles of the regions it has land in and of those beside them on land, where
    it may settle. A kingdom with room to grow has no need of a war. */
export function room(n: Nation){
  const id=n.id, M=W.M, seen=new Uint8Array(RG.n); let k=0;
  const look=(r: number) => { if (seen[r]) return; seen[r]=1; const f=freeIn(r); if (f>0 && !settleProblem(id,r)) k+=f; };
  for (let r=1;r<RG.n;r++){ if (!W.rCount[r*M+id]) continue; look(r); for (let $i=0, $L=RG.adj[r]; $i<$L.length; $i++) { const q=$L[$i]; look(q); } }
  return k;
}
/** Room enough to grow by settling: a war for land would make little sense. */
export const roomy = (n: Nation) => room(n)>=Math.max(120,n.tiles*0.15);
/** Out of room and crowded: its people want land it can only take (homeless, beggars, or houses over everything). */
const cramped = (n: Nation) => n.homeless>2 || beggarProblem(n) || houseBound(n);
/** What stands against an army: soldiers (some of them away or elsewhere), and watchtowers that shoot. */
const defence = (D: Nation) => 0.7*D.soldiers + 2*D.towers + 2;

/** In a 1v1 or 2v2 (since v199: at war from the start), does bot n go for o's land? When it would declare war in Grand Ducat, more or less:
    out of room to grow by settling (or stuck, or with gold piling up that it can't spend on land), with an army ready; or with an army far
    stronger than o's. Until then it grows, and defends. */
function offensive(n: Nation, o: number){
  const D=W.nations[o]; if (!D?.alive) return false;
  if (n.soldiers>1.6*D.soldiers+8) return true;
  return n.soldiers>=8 && (stuck(n) || !roomy(n) || n.gold>Math.max(1500,2*warChest(n)));   // (its armies at home or out: in a war from the start they are mostly out)   // (gold piling up it does not spend on land: the land left is out of its reach)
}
/** The share of its people a bot wants under arms: few in peace, so it grows; more with a much
    stronger army next door; many at war, and nearly everyone when an enemy far outnumbers it. */
function armyShare(n: Nation){ const want=wantedShare(n); return Math.min(want, affordable(n, want>=0.45)); }
const WAR_CHEST = 90;   // seconds a bot at war spreads its treasury over, paying wages beyond its tax
const WAR_PLAN = 120;   // seconds of a war's extra wages a bot saves up before it starts one
const PLAN_AHEAD = 60;  // seconds before it means to go to war that a bot starts saving (settling less)
/** The treasury a bot wants before it starts a war: two minutes of what an army for it would cost
    beyond its tax (60% of its people under arms, and the tax of the villagers who take them up lost). */
export function warChest(n: Nation){
  const people=n.villagers+n.soldiers; if (!people) return 0;
  const armed=Math.max(n.soldiers, 0.6*people), recruits=armed-n.soldiers;
  const tax=grossIncome(n)*Math.max(0,1-recruits/Math.max(1,n.villagers));
  return Math.max(0,WAGE*armed-tax)*WAR_PLAN;
}
/** Is bot n saving up for a war it means to start soon? Only with an army ready to send, and
    everyone housed: room for its people comes first. */
const saving = (n: Nation) => W.simTime>=n.nextWar-PLAN_AHEAD && n.homeless<=2 && !beggarProblem(n) && ready(n)>=5;
/** The share of its people a bot can pay as soldiers: wages up to 85% of its tax (more while its
    treasury is full, none to spare while it is empty), and at war the treasury too, spent down
    over a minute and a half (tax alone keeps only about a third of a kingdom under arms). */
function affordable(n: Nation, war: boolean){
  const people=n.villagers+n.soldiers+n.beggars; if (!people) return 1;
  // (since v113 what conscription costs too: at share s the income is base·(1−0.5s), and soldiers in the field draw more than the WAGE at
  // home; solving base·k·(1−0.5s) + chest = s·people·wage for s. Before, bots raised more than they could pay, and went bankrupt)
  const p=incomeParts(n), base=p.tax+p.land+p.found+p.boost, k=n.gold<0 ? 0.6 : n.gold>400 ? 1.3 : 0.85, chest=war && n.gold>0 && !hoarding(n) ? n.gold/WAR_CHEST : 0;   // (saving for the Grand Ducat: the treasury is not spent on wages; since v200)
  const wage=war ? WAGE : WAGE_IDLE;
  return (base*k+chest)/(people*wage+0.5*base*k);
}
function wantedShare(n: Nation){
  const M=W.M, id=n.id, peace=0.12+(n.attackAt-0.5)*0.5;   // 12% to 27% by temper
  let enemies=0, war=false, incoming=0;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.enemy===id && x.mode!==A_HOME) incoming+=x.men; }
  for (let o=1;o<M;o++) if (o!==id && (atWar(id,o) || W.aggr[id*M+o] || W.aggr[o*M+id]) && W.nations[o].alive && (!smallRules() || incoming>0 || offensive(n,o)) && (!worldWar() || FRONT[o]===1)){ war=true; enemies+=W.nations[o].soldiers; }   // (a crisis counts)   // (in a world war, only the enemies at its front: since v200)   // (a 1v1 or 2v2 is a war from the start: there, only once an enemy army comes or it means to attack, since v199)
  if (!war){
    let worst=0; for (let o=1;o<M;o++) if (o!==id && W.contact[id*M+o] && !allied(id,o) && W.nations[o].alive) worst=Math.max(worst,W.nations[o].soldiers);
    const rich=n.gold>warChest(n)*2 ? 0.1 : 0;   // (a treasury to spare: a bigger army in peace too)
    return worst>n.soldiers*1.5+5 ? Math.max(peace+rich,0.35) : peace+rich;
  }
  const odds=(enemies+incoming)/(n.soldiers+2);
  return Math.min(0.85,0.45+0.2*Math.min(2,odds));
}
/** True when the enemies n is at war with field far more soldiers than it does: time to stay on the defensive. */
function outnumbered(n: Nation){
  let enemies=0; for (let o=1;o<W.M;o++) if (o!==n.id && atWar(n.id,o)) enemies+=W.nations[o].soldiers;
  return enemies>1.8*(n.soldiers+2);
}

const MIN_ARMY = 3;   // bots don't send out an army smaller than this
/** The share of army x's men still standing in the field, of all its men. */
const strengthOf = (x: Army) => x.men/Math.max(1,armyMembers(x).length);
/** Men at home in army x. */
const homeMen = (x: Army) => armyMembers(x).filter(h => h.war<0 && h.hp>0).length;
/** An army of n's free for an order: at home with enough men, or holding in the field with nothing to do. */
function idle(x: Army){
  if (x.mode===A_HOME) return homeMen(x)>=MIN_ARMY;
  return x.mode===A_HOLD && (x.order===O_NONE || (x.order===O_ATTACK && goalDone(x)) || (x.order===O_DEFEND && !x.enemy));   // (stationed in a region of its own, with no war to defend it in)
}
/** Has army x (attacking) done with its goal: occupied it, or a friend did meanwhile; or (a 1v1 or 2v2, where a region taken is the taker's at
    once: since v199) it is its kingdom's now, or no enemy holds ground there any more (a contested region, whose enemy ground it took)? */
function goalDone(x: Army){
  const r=x.goal, k=W.rOcc[r];
  if (k===x.o || (k && !atWar(x.o,k))) return true;
  if (!conquest()) return false;
  return W.rOwner[r]===x.o || (!W.rOwner[r] && !enemyIn(r,x.o));
}
const distTo = (x: Army, r: number) => { const [fx,fy]=flagXY(r); return hypot(fx-x.x,fy-x.y); };
/** Ticks for army x's men waiting at its barracks to ride up to it (from the nearest of them; riders go 1.8 times the march's pace), or
    Infinity if nobody waits. */
function etaOf(x: Army){
  let d=Infinity; for (let $i=0, $L=armyMembers(x); $i<$L.length; $i++) { const h=$L[$i]; if (h.war<0 && h.hp>0) d=Math.min(d,hypot(h.x-x.x,h.y-x.y)); }
  return d/(ARMY_SP*0.1*1.8);
}
/** About how long army x's line holds against an army of `foe` men: a row of ten takes some 15 s on the clock to break, the fewer against
    the more the quicker. */
const holdsFor = (x: Army, foe: number) => Math.ceil(x.men/WIDTH)*15*GAME_SPEED*10*Math.min(1.5,x.men/Math.max(1,foe));
/** In a fight, a bot sends for its army's men waiting at the barracks whenever they would ride up before its line breaks, and holds on while
    they are coming; losing badly with no help in time, it falls back. Worn down in the field with nothing to do, an army goes home to heal.
    At war, an army out in the field sends for the men waiting at its barracks as soon as two or more wait. */
function* husband(id: number): Generator<void, void, void> {
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.o!==id || x.mode===A_HOME) continue;
    if (x.host>=0){ if (waiting(x)>=2 && !x.coming.length && W.armies.some(y => y.id===x.host && y.mode===A_BATTLE)) yield* armyOrderSteps(id,x.id,'reinforce'); continue; }   // (merged into another's ranks: its reinforcements go there)
    if (x.mode===A_BATTLE){
      const f=x.foe>=0 ? armyOf(x.foe) : undefined, w=waiting(x);
      const inTime=!!f && w>0 && !x.coming.length && etaOf(x)<holdsFor(x,f.men);
      if (inTime) yield* armyOrderSteps(id,x.id,'reinforce');
      const help=x.coming.length+(inTime ? w : 0);
      if (f && f.men>=4 && x.men<f.men*0.45 && !(help && x.men+help>=f.men*0.7)){   // losing badly, no help in time: it falls back to the nearest region it holds (an order elsewhere breaks off the fight)
        const here=region[tileOf(x.x,x.y)]; let best=0, bd=Infinity;
        for (let r=1;r<RG.n;r++){ if (W.rOwner[r]!==id || W.rOcc[r] || r===here || RG.flag[r]<0) continue; const d=distTo(x,r); if (d<bd){ bd=d; best=r; } }
        if (best) yield* armyOrderSteps(id,x.id,'station',best); else yield* armyOrderSteps(id,x.id,'return');
      }
      continue;
    }
    if (x.mode===A_HOLD && strengthOf(x)<0.35 && (x.order!==O_DEFEND || x.men<MIN_ARMY) && waiting(x)<MIN_ARMY) yield* armyOrderSteps(id,x.id,'return');
    else if ((x.enemy || warringNow(id)) && waiting(x)>=2 && !x.coming.length) yield* armyOrderSteps(id,x.id,'reinforce');   // (at war: the men waiting at the barracks go up to it)
    if (x.mode===A_HOLD && x.order===O_NONE && x.enemy===0 && !W.armies.some(y => y.o===id && y.enemy) ) yield* armyOrderSteps(id,x.id,'return');
  }
}
/** How much more a kingdom a wants war on o for the elites' key provinces: o holds the last of a set a holds the rest of (half as much again),
    or some key province at all (a little). */
function keyPull(a: number, o: number){
  let k=1;
  for (let e=1;e<ELITES.length;e++){
    const regs=regionsOf(e); if (!regs.length) continue;
    const theirs=regs.filter(r => W.rOwner[r]===o).length; if (!theirs) continue;
    const mine=regs.filter(r => W.rOwner[r]===a).length;
    k=Math.max(k, mine+theirs===regs.length && mine ? 2 : 1.3);   // (stronger since v129: the elites are what a war is for)
  }
  return k;
}
/** How much bot `a` wants to fight o's land: o's regions beside ground a holds (an elite's key province counting double), more if o is
    fighting another war too, less the more soldiers o has. */
function warInterest(a: number, o: number){
  let k=0; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===o && W.rOcc[r]!==a && besideHeld(a,r)) k+=eliteOfRegion(r) ? 3 : 1;
  let busy=0; for (let x=1;x<W.M;x++) if (x!==a && W.wars[o*W.M+x]) busy++;
  return k*(busy>1 ? 1.3 : 1)/Math.sqrt(W.nations[o].soldiers+5);
}
/** The enemies at a kingdom's front in a world war (since v200): FRONT[o] 1 for a kingdom with a region beside one of its own (on land or
    over the sea), an army out against it, or a region of its occupied. The rest are its allies' to fight. */
let FRONT=new Uint8Array(0);
function markFront(id: number){
  const M=W.M; if (FRONT.length!==M) FRONT=new Uint8Array(M); else FRONT.fill(0);
  for (let r=1;r<RG.n;r++){
    if (W.rOwner[r]!==id) continue;
    const k=W.rOcc[r]; if (k) FRONT[k]=1;
    const nr=RG.near[r]; for (let i=0;i<nr.length;i++){ const o=W.rOwner[nr[i]]; if (o) FRONT[o]=1; const q=W.rOcc[nr[i]]; if (q) FRONT[q]=1; }
  }
  for (let i=0;i<W.armies.length;i++){ const x=W.armies[i]; if (x.enemy===id && x.mode!==A_HOME && x.men>0) FRONT[x.o]=1; }
  FRONT[id]=0;
}
/** What share of o's regions beside ground `a` holds another kingdom occupies (in a war of its own with o): those would be the other's in a
    peace, so a war for them is likely pointless. */
function takenByOthers(a: number, o: number){
  let all=0, taken=0;
  for (let r=1;r<RG.n;r++){ if (W.rOwner[r]!==o || !besideHeld(a,r)) continue; all++; if (W.rOcc[r] && W.rOcc[r]!==a) taken++; }
  return all ? taken/all : 0;
}
/** How many regions of d's a occupies that it could keep in a peace (not cut off from it). */
const kept = (a: number, d: number) => keptCount(a,d);   // (counted once until the regions change: since v202, a look at every region each time)
/** How many regions of d's a occupies. */
const taken = (a: number, d: number) => occupiedCount(a,d);
/** The regions of d's a bot n would attack: those beside ground it holds (or, with none, all of them); d's castle region only once there is
    nothing else beside it to take, and it is winning (or d has nothing else). */
function targetsOf(n: Nation, d: number){
  const id=n.id, D=W.nations[d], cap=D.capTile>=0 ? region[D.capTile] : -1;
  const all: number[]=[]; let regs=0;
  for (let r=1;r<RG.n;r++){ if (W.rOwner[r]!==d && !(contested(r) && W.rCount[r*W.M+d]>0 && !neutralIn(r,id))) continue; regs++; const k=W.rOcc[r]; if (k!==id && (!k || atWar(id,k)) && RG.flag[r]>=0) all.push(r); }   // (what a co-belligerent holds is left to it: take what else there is)   // (its regions, and contested ones it has land in: since v107)
  const rest=all.filter(r => r!==cap), near=rest.filter(r => besideHeld(id,r));
  if (worldWar() && d===sideLead(otherSide(sideOf(id))) && all.includes(cap) && besideHeld(id,cap)) near.push(cap);   // (the world war's other leader: its castle whenever it is beside it; since v200)
  if (near.length) return near;
  if (all.includes(cap) && (regs<=1 || outlook(n,d)>0.2)) return [cap];   // (its castle once there is nothing else near to take)
  return rest;
}
/** Attacking d: the bot's free armies go for d's regions, the best first (the nearest, a region whose works make the good it is short of, an
    elite's key province, and one an enemy army it can beat holds, counting as nearer), one army a region. A defender striking back (`counter`)
    also sends the armies holding its regions while none of d's is in the field against it. Since v199 it weighs what it would meet, and
    sends as many armies together as it takes (those near enough, the nearest first; one much nearer than the rest waits for them): to beat
    an enemy army holding the region, to keep it against one near enough to take it back at once (the armies already on their way there
    counting), to storm d's castle. With none enough, it goes elsewhere. An army holding a region it took, with an enemy army near that it can
    beat, stays to fight for it. With an enemy army it can't face on its own land (`raid`), up to half its free armies go for d's regions that
    army is not near, the enemy armies on its land not counting as near (to take them back they must leave it). */
function* attackOrders(n: Nation, d: number, counter=false, raid=false): Generator<void, void, void> {
  const id=n.id, regs=targetsOf(n,d); if (!regs.length) return;
  const low=n.stock.indexOf(Math.min(...n.stock)), D=W.nations[d], cap=D.capTile>=0 ? region[D.capTile] : -1;
  const lead=worldWar() && d===sideLead(otherSide(sideOf(id)));   // (the world war's other leader: its fall ends the war; since v200)
  const quiet=counter && !W.armies.some(y => y.o===d && y.mode!==A_HOME && y.men>0 && y.enemy===id);
  const free: Army[]=[];
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.o!==id || committed.has(x.id) || !(idle(x) || (quiet && x.mode===A_HOLD && x.order===O_DEFEND && x.enemy===d))) continue;
    if (x.mode!==A_HOME && strengthOf(x)<0.35) continue;
    const here=hereOf(x);
    if (x.mode===A_HOLD && ours(id,here) && (W.rOcc[here]===id || conquest())){ const p=powerOf(x), dg=menace(here); if (dg>=0.5*p && dg*EDGE_MEET<=p) continue; }   // (it holds what it took against an enemy near that it can beat)
    free.push(x);
  }
  if (!free.length) return;
  const limit=raid ? Math.max(1,free.length>>1) : free.length;
  // the targets, best first: by the weighed distance of the nearest free army
  const score=new Map<number, number>();
  for (let $i=0, $L=regs; $i<$L.length; $i++){ const r=$L[$i]; if (noGo.has(r)) continue;
    const w=(RG.site[r]>=0 && RG.res[r]===low ? 0.7 : 1)*(eliteOfRegion(r) ? 0.45 : 1)*(foePower[r] ? 0.5 : 1)*(lead ? (r===cap ? 0.45 : 0.65) : 1);
    let bd=Infinity; for (let i=0;i<free.length;i++){ const dd=distTo(free[i],r); if (dd<bd) bd=dd; }
    score.set(r,bd*w);
  }
  const order=[...score.keys()].sort((p,q) => score.get(p)!-score.get(q)! || p-q);
  let sent=0;
  for (let $i=0;$i<order.length && sent<limit;$i++){ const r=order[$i];
    let bound=0, any=false, fight=false;
    for (let j=0;j<W.armies.length;j++){ const y=W.armies[j]; if (y.o!==id || y.goal!==r || y.order!==O_ATTACK || y.men<=0 || free.includes(y)) continue; any=true; bound+=powerOf(y); if (y.mode===A_BATTLE) fight=true; }
    const fp=foePower[r], need=Math.max(fp*EDGE_HOLD, menace(r,raid ? id : 0)/1.1, r===cap ? stormPower(d) : 0);
    if (any && !fight && bound>=need) continue;   // (enough on their way there: one army a region, unless more are needed)
    const cand: Army[]=[]; for (let i=0;i<free.length;i++){ const x=free[i]; if (!committed.has(x.id) && !armyProblem(id,x.id,'attack',r)) cand.push(x); }
    if (!cand.length) continue;
    cand.sort((a,b) => distTo(a,r)-distTo(b,r) || a.id-b.id);
    const go: Army[]=[]; let sum=bound;
    for (let i=0;i<cand.length && (sum<need || !go.length) && sent+go.length<limit;i++){ if (go.length && distTo(cand[i],r)>REACH) break; go.push(cand[i]); sum+=powerOf(cand[i]); }
    if (sum<need) continue;   // (all of them together could not: elsewhere)
    const far=distTo(go[go.length-1],r);
    for (let i=0;i<go.length;i++){ const x=go[i]; committed.add(x.id); sent++;
      if (go.length>1 && far-distTo(x,r)>RALLY_GAP && (x.mode===A_HOME || x.mode===A_HOLD)) continue;   // (it waits where it is for the others)
      yield* armyOrderSteps(id,x.id,'attack',r);
    }
  }
}
/** The regions of kingdom k's that a threatens: occupied by a, an army of a's marching on them, or beside ground a holds (the most threatened
    first). */
/* (since v185 the regions sorted out by how hard they are pressed as they come, each kind in the order of the regions, and the armies' goals
   marked once: the same list as a sort of pairs by kind then region gave, with every army looked at for every region) */
let goalMark=new Uint32Array(0), goalStamp=0;
const T3: number[]=[], T2: number[]=[], T1: number[]=[];
function threatened(k: number, a: number){
  if (goalMark.length<RG.n){ goalMark=new Uint32Array(RG.n); goalStamp=0; }
  const st=++goalStamp;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.o===a && x.mode!==A_HOME && x.men>0 && x.goal>=1 && x.goal<RG.n) goalMark[x.goal]=st; }
  let n3=0, n2=0, n1=0;
  for (let r=1;r<RG.n;r++){
    if (W.rOwner[r]!==k) continue;
    if (goalMark[r]===st) T3[n3++]=r; else if (W.rOcc[r]===a) T2[n2++]=r; else if (besideHeld(a,r)) T1[n1++]=r;
  }
  const out: number[]=new Array(n3+n2+n1); let j=0;
  for (let i=0;i<n3;i++) out[j++]=T3[i];
  for (let i=0;i<n2;i++) out[j++]=T2[i];
  for (let i=0;i<n1;i++) out[j++]=T1[i];
  return out;
}
/** Defending against a: one army in each threatened region (`regsIn`, or n's own), the ones under attack or taken first. Since v199 a region
    with an enemy army on it or coming is the general's (generalship), and a region taken from n is won back only where no stronger enemy army
    is near to take it again; a quiet border region gets an army from home, never one holding another (a lone army went back and forth
    between two); an ally's region with an enemy army on it, only one that can beat it. */
function* defendOrders(n: Nation, a: number, regsIn?: number[]): Generator<void, void, void> {
  const id=n.id, order=(regsIn ?? threatened(id,a)).slice(0,8);
  for (let $i=0, $L=order; $i<$L.length; $i++){ const r=$L[$i];
    if (noGo.has(r) || (ours(id,r) && foePower[r]>0)) continue;
    if (W.armies.some(x => x.o===id && x.goal===r && x.order===O_DEFEND && (x.men>0 || x.mode!==A_HOME))) continue;
    const taken=!!W.rOcc[r] && W.rOcc[r]!==id, quiet=!taken && !foePower[r];
    let best: Army | undefined, bd=Infinity;
    for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
      if (x.o!==id || committed.has(x.id) || !idle(x) || armyProblem(id,x.id,'defend',r)) continue;
      if (quiet && x.mode!==A_HOME) continue;
      if (foePower[r]>0 && powerOf(x)<foePower[r]*EDGE_HOLD) continue;
      if (taken && menace(r)>powerOf(x)*1.1) continue;
      const dd=distTo(x,r); if (dd<bd){ bd=dd; best=x; }
    }
    if (best){ committed.add(best.id); yield* armyOrderSteps(id,best.id,'defend',r); }
  }
}

/* ---------- generalship (since v199) ----------
   A bot weighs the armies on both sides before it sends one. Before v199 it sent its armies to regions, one army a region, and never looked
   at the enemy's: it fed them one at a time into a bigger one, marched a lone army back and forth between two quiet border regions it was told
   to hold in turn (so it never struck back), attacked an army as strong as its own where that one held its ground, and left each conquest as
   soon as it had it, so the two sides took the same regions from each other over and over. Now, each time it thinks, every enemy army in the
   field on its ground (its own regions and those it occupies) is answered: by as many of its armies as it takes to beat it, gathered so they
   come up together; by none if all of them together could not (those in its way get out of it, and the bot hits back elsewhere). An army
   holding a conquest stays to fight an enemy that comes to take it back, if it can win; and a bot attacks no region an enemy army it can't
   beat holds, or stands near enough to take back at once, and goes first for the enemy armies it can beat. */
const EDGE_HOLD = 1.25;          // the power a bot wants over an enemy army holding its ground (or there first) to go at it
const EDGE_HOME = 1.1;           // ...holding a region of its own: it wants it back, and takes a closer fight for it
const EDGE_MEET = 0.9;           // ...over one coming to a region it holds, or will hold first: it stands and fights an even fight there
const FLEE = 0.8;                // an army holding a region an enemy it can't answer is coming to gets out of its way, unless it has this much of its power
const HURT = 0.75;               // ...home to heal, with less than this share of its men's full health left (else to the nearest safe region)
const REACH = ARMY_SP*120;       // pixels: a bot's armies this near (two minutes' march on the clock) go to meet a threat
const RALLY_GAP = ARMY_SP*8;     // pixels: armies going for an enemy together set out so they get there within 8 s of one another
const DANGER_R = ARMY_SP*30;     // pixels: an enemy army this near a region would come and take it back (half a minute's march)
const WAIT_K = 0.7;              // a man waiting at an army's barracks counts for this much of one in the field (he rides up when sent for)
const committed=new Set<number>();   // the thinking bot's armies its general gave a task this think: the other orders leave them be
const noGo=new Set<number>();        // regions an enemy army too strong for it holds or makes for: it sends no army there
let foePower=new Float64Array(0);    // the power of its enemies' armies holding each region or making for it, this think
let foeHold=new Uint8Array(0);       // ...1 where one of them holds its ground (or fights) in the region
const enemyArmies: Army[]=[];        // its enemies' armies in the field, this think
const POWER=new Map<number, number>();   // army id → power, this think
/** What a man is worth in a fight, in tier-I spearmen at full health (100 hit points, a blow of 20): his hit points left times his blow, an
    archer's arrow counting as his blow. */
const manPower = (h: Human) => Math.max(0,h.hp)*(h.kind===H_SOLDIER && h.arch && !h.militia ? arrowOf(h) : blowOf(h))/2000;
/** What army x is worth in a fight: its men in the field (with those lent to its battle by the armies that joined it), and WAIT_K of each
    man waiting at its barracks; an army at home, all its men. */
export function powerOf(x: Army){
  const k=POWER.get(x.id); if (k!==undefined) return k;
  let p=0; const L=armyMembers(x);
  for (let i=0;i<L.length;i++){ const h=L[i]; if (h.hp<=0) continue; if (x.mode===A_HOME ? h.war<0 : h.war===x.id) p+=manPower(h); else if (h.war<0) p+=WAIT_K*manPower(h); }
  for (let g=0;g<x.guests.length;g++){ const G=armyOf(x.guests[g]); if (!G) continue; for (let i=0;i<G.lent.length;i++){ const h=humanById(G.lent[i]); if (h && h.hp>0 && h.war===x.id) p+=manPower(h); } }
  POWER.set(x.id,p); return p;
}
/** The share of their full health its men in the field have left (1 at home). */
function health(x: Army){
  if (x.mode===A_HOME) return 1;
  let hp=0, full=0; const L=armyMembers(x);
  for (let i=0;i<L.length;i++){ const h=L[i]; if (h.hp<=0 || h.war!==x.id) continue; hp+=h.hp; full+=maxHp(h); }
  return full ? hp/full : 1;
}
/** Bot n looks over the field before it gives its orders: its enemies' armies out, and the power holding or making for each region. */
function survey(n: Nation){
  const id=n.id, M=W.M;
  committed.clear(); noGo.clear(); POWER.clear(); enemyArmies.length=0;
  if (foePower.length<RG.n){ foePower=new Float64Array(RG.n); foeHold=new Uint8Array(RG.n); } else { foePower.fill(0); foeHold.fill(0); }
  for (let i=0;i<W.armies.length;i++){ const E=W.armies[i];
    if (E.o===id || !W.atWar[id*M+E.o] || E.mode===A_HOME || E.men<=0 || E.garrison || E.host>=0) continue;
    enemyArmies.push(E);
    const here=region[tileOf(E.x,E.y)], p=powerOf(E);
    if (here && (E.mode===A_HOLD || E.mode===A_BATTLE)){ foePower[here]+=p; foeHold[here]=1; }
    else if (E.goal>0 && E.goal<RG.n) foePower[E.goal]+=p;
  }
}
/** The menace to region r: the power of the thinking bot's enemies' armies in the field within DANGER_R of region r's flag: they would come and take it back. */
function menace(r: number, but=0){
  if (!enemyArmies.length) return 0;
  const [fx,fy]=flagXY(r); let p=0;
  for (let i=0;i<enemyArmies.length;i++){ const E=enemyArmies[i]; if (but && ours(but,hereOf(E))) continue; if (hypot(E.x-fx,E.y-fy)<=DANGER_R) p+=powerOf(E); }
  return p;
}
/** Region r is kingdom id's own, or one it occupies. */
const ours = (id: number, r: number) => r>0 && (W.rOwner[r]===id || W.rOcc[r]===id);
const hereOf = (x: Army) => region[tileOf(x.x,x.y)];
/** May army x be sent to meet a threat: not fighting, nor in another's battle, nor a garrison, nor going home to heal, nor given a task this
    think; at home with enough men, or out and not worn down. */
const fieldable = (x: Army) => !x.garrison && x.host<0 && x.mode!==A_BATTLE && x.order!==O_RETURN && x.order!==O_RETREAT && !committed.has(x.id) && (x.mode===A_HOME ? homeMen(x)>=MIN_ARMY : strengthOf(x)>=0.35);
/** The nearest region of id's own a threatened army x can get out of the way to: held, no enemy on it or near it stronger than x; 0 if none. */
function refuge(id: number, x: Army){
  const here=hereOf(x); let best=0, bd=Infinity;
  for (let r=1;r<RG.n;r++){
    if (W.rOwner[r]!==id || W.rOcc[r] || r===here || RG.flag[r]<0 || foePower[r]>0) continue;
    const d=distTo(x,r); if (d>=bd || menace(r)>powerOf(x)) continue;
    bd=d; best=r;
  }
  return best;
}
/** The power it takes to storm kingdom d's castle: its garrison, and its archers on the walls. */
const stormPower = (d: number) => 4+1.5*garrisonOf(d).men;
/** Bot n answers each enemy army on its ground (its castle's region first, then its own regions, then what it occupies; where the enemy holds
    already, then where it is coming): with its armies within reach, the nearest first, as many as it takes to beat it (EDGE_MEET of its power
    where they will hold first, EDGE_HOLD where it does); those that would get there well before the rest wait where they are, so they all come
    up together. If all of them could not, none goes (the region is noGo), and its armies holding there get out of the way before it comes. */
function* generalship(n: Nation): Generator<void, void, void> {
  const id=n.id; if (!enemyArmies.length) return;
  const cap=n.capTile>=0 ? region[n.capTile] : 0;
  const stakes: number[]=[];
  for (let r=1;r<RG.n;r++) if (foePower[r]>0 && ours(id,r)) stakes.push(r);
  if (!stakes.length) return;
  const rank=(r: number) => (r===cap ? 0 : 4)+(W.rOwner[r]===id ? 0 : 2)+(foeHold[r] ? 0 : 1);
  stakes.sort((p,q) => rank(p)-rank(q) || foePower[q]-foePower[p] || p-q);
  const mine: Army[]=[]; for (let i=0;i<W.armies.length;i++){ const x=W.armies[i]; if (x.o===id) mine.push(x); }
  for (let $i=0;$i<stakes.length;$i++){ const s=stakes[$i];
    // its armies there already, holding it or fighting for it
    let have=0; const there: Army[]=[];
    for (let i=0;i<mine.length;i++){ const y=mine[i]; if (y.garrison || y.host>=0 || !y.men || (y.mode!==A_HOLD && y.mode!==A_BATTLE) || hereOf(y)!==s) continue; have+=powerOf(y); there.push(y); committed.add(y.id); }
    let eta=Infinity; if (!foeHold[s]) for (let i=0;i<enemyArmies.length;i++){ const E=enemyArmies[i]; if (E.goal===s) eta=Math.min(eta,distTo(E,s)); }
    const near: Army[]=[]; for (let i=0;i<mine.length;i++){ const x=mine[i]; if (fieldable(x) && distTo(x,s)<=REACH) near.push(x); }
    near.sort((a,b) => distTo(a,s)-distTo(b,s) || a.id-b.id);
    const first=have>0 || (near.length>0 && distTo(near[0],s)<eta);
    const need=foePower[s]*(foeHold[s] || !first ? (W.rOwner[s]===id ? EDGE_HOME : EDGE_HOLD) : EDGE_MEET);
    const go: Army[]=[]; let sum=have;
    for (let i=0;i<near.length && sum<need;i++){ go.push(near[i]); sum+=powerOf(near[i]); }
    if (sum<need){
      noGo.add(s);
      // too strong to face: those of its there get out of the way before it comes (not from a fight: there is no retreat from one)
      if (!foeHold[s] && have<foePower[s]*FLEE && s!==cap) for (let i=0;i<there.length;i++){ const y=there[i]; if (y.mode!==A_HOLD) continue; const to=health(y)<HURT ? 0 : refuge(id,y); yield* (to ? armyOrderSteps(id,y.id,'station',to) : armyOrderSteps(id,y.id,'return')); }
      continue;
    }
    for (let i=0;i<go.length;i++) committed.add(go[i].id);
    const far=go.length ? distTo(go[go.length-1],s) : 0, order=W.rOwner[s]===id ? 'defend' : 'station';
    for (let i=0;i<go.length;i++){ const x=go[i];
      if (foeHold[s] && !have && far-distTo(x,s)>RALLY_GAP && (x.mode===A_HOME || (x.mode===A_HOLD && !foePower[hereOf(x)]))) continue;   // (it waits where it is for the others)
      if (x.goal===s && x.mode!==A_HOME && x.mode!==A_HOLD) continue;   // (on its way there already)
      if (x.goal===s && x.mode===A_HOLD && hereOf(x)===s) continue;
      if (!armyProblem(id,x.id,order,s)) yield* armyOrderSteps(id,x.id,order,s);
    }
  }
}

/** War for a bot: answer peace offers, give its armies their orders in the wars it fights (attacking the enemy's regions, defending its own,
    a region an army), bring beaten armies home to heal, end wars that go badly or have been won, and now and then declare war on the weakest
    neighbour: its temper (attackAt) sets how big an edge it wants. */
let WI=new Float64Array(0);   // (each foe's war interest, this think)
function* botWar(n: Nation): Generator<void, void, void> {
  const srand=W.srand, M=W.M, id=n.id, wide=worldWar(), foeLead=wide ? sideLead(otherSide(sideOf(id))) : 0;
  if (wide) markFront(id);
  // raise or stand down the army as the times demand (quickly up, slowly down)
  const want=armyShare(n), d=want-n.soldierShare;
  n.soldierShare=Math.min(1,Math.max(0,n.soldierShare+Math.max(-0.04,Math.min(0.1,d))));
  // broke and losing money (since v113): cut the costs before the soldiers desert. Fewer under arms, and every army that is not defending its
  // own land goes home, where it costs less; it comes out again if it is attacked (it defends at its barracks, and the bot defends its regions)
  if (n.gold<60 && n.income<0){
    n.soldierShare=Math.max(0,n.soldierShare-0.08);
    for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
      if (x.o!==id || x.garrison || x.host>=0 || x.mode===A_HOME || x.mode===A_BATTLE) continue;
      const r=region[tileOf(x.x,x.y)];
      if (x.order===O_DEFEND && x.enemy && r && W.rOwner[r]===id) continue;   // (holding its own ground against an enemy: it stays)
      yield* armyOrderSteps(id,x.id,'return');
    }
  }
  // peace offered: the war goals (each side keeps what it occupies) are taken by one losing badly, or one that keeps at least as much as it
  // gives; white peace (all back) by one that has lost more than it took, or anyone who wants the war over
  for (let o=1;o<M;o++){
    if (!W.offers[o*M+id] || !W.wars[id*M+o]) continue;
    const kind=W.offerKind[o*M+id], goals=kind===P_GOALS, look=outlook(n,o), mine=kept(id,o), theirs=kept(o,id);
    // a rising's terms: an overlord grants independence only when it is losing (or the war has dragged on going nowhere); a protectorate
    // submits only when it is losing badly, or the overlord holds a good piece of it
    const yes = kind===P_INDEP ? look<-0.5 || (warAge(id,o)>2400 && look<0.1)
      : kind===P_SUBJ ? look<-0.6 || (taken(o,id)>=2 && look<-0.2)
      : goals ? look<-0.6 || mine>=theirs || (look<0 && theirs<=1)
      : taken(o,id)>taken(id,o) || wantsPeace(n,o);
    if (yes) yield* acceptPeaceSteps(id,o); else refusePeace(o,id);   // (the armies sent home one at a time: since v186)
  }
  yield* husband(id);
  yield* deploy(n);
  fortify(n);
  survey(n);
  yield* generalship(n);   // (the enemy armies on its ground answered first: since v199)
  let busy=false;
  const foes: number[]=[];
  for (let o=1;o<M;o++){
    if (o===id || !W.nations[o].alive) continue;
    if (W.aggr[id*M+o] || W.aggr[o*M+id]) busy=true;
    if (!W.wars[id*M+o]) continue;
    busy=true;
    if (wide && FRONT[o]!==1) continue;   // (a world war: the enemies far away are its allies' to fight; since v200)
    foes.push(o);
    // the defence first, against every enemy: (the side that began holds what it took; a defender its threatened regions, and its allies')
    if (began(id,o)) yield* defendOrders(n,o,threatened(id,o).filter(r => W.rOcc[r]===o || W.armies.some(x => x.o===o && x.goal===r && x.men>0)));
    else {
      yield* defendOrders(n,o);
      const help: number[]=[]; for (let k=1;k<M;k++) if (k!==id && allied(id,k) && W.wars[o*M+k]) for (let $i=0, $L=threatened(k,o); $i<$L.length; $i++) { const r=$L[$i]; if (!help.includes(r)) help.push(r); }
      if (help.length) yield* defendOrders(n,o,help);   // (an ally that joined the defence holds its allies' threatened regions too)
    }
  }
  // then the attacks, the enemy of most interest first (the main enemy or any of its allies alike): the regions of its beside ground the bot
  // holds (an elite's key province counting double), the more for an enemy busy with another war, the less for one well armed
  // (each foe's interest worked out once, before the sort: since v202 the comparison worked it out again for both foes, every time)
  if (WI.length<M) WI=new Float64Array(M);
  for (let $i=0;$i<foes.length;$i++) WI[foes[$i]]=warInterest(id,foes[$i]);
  foes.sort((p,q) => +(q===foeLead)-+(p===foeLead) || WI[q]-WI[p] || p-q);   // (a world war: the other side's leader first, whose fall ends it)
  for (let $i=0, $L=foes; $i<$L.length; $i++){ const o=$L[$i];
    if (smallRules() && !offensive(n,o)){ if ([...noGo].some(r => W.rOwner[r]===id)) yield* attackOrders(n,o,true,true); continue; }   // (a 1v1 or 2v2 before it means to attack: it defends, and hits back)
    if (began(id,o)) yield* attackOrders(n,o);
    else { const raid=[...noGo].some(r => W.rOwner[r]===id); if (raid || outlook(n,o)>-0.1 || !threatened(id,o).length) yield* attackOrders(n,o,true,raid); }   // (an enemy army it can't face on its land: it hits back elsewhere, since v199)
  }
  // ending a war (at most every 30 s): a side that keeps enough of what it took demands the war goals; one losing badly gives them; a long
  // war going nowhere is offered white peace
  if (W.simTime>=n.nextOffer) for (let o=1;o<M;o++){
    if (o===id || !atWar(id,o) || W.offers[id*M+o]) continue;
    const look=outlook(n,o), age=warAge(id,o), mine=kept(id,o), theirs=kept(o,id), enough=1+Math.round(n.attackAt*3);
    if (mine>=enough && mine>theirs && look>-0.2){ endWar(id,o,P_GOALS); n.nextOffer=W.simTime+30; }
    else if (look<-0.9 && theirs>0 && age>=400){ endWar(id,o,risingOf(id,o) ? P_WHITE : P_GOALS); n.nextOffer=W.simTime+30; }   // (in a rising, the loser's offer is white peace: the other side's terms are its own to demand)
    else if (age>=900 && look<-0.3 && taken(o,id)<=taken(id,o)){ endWar(id,o,P_WHITE); n.nextOffer=W.simTime+30; }
    else if (age>=2400 && srand()<0.3){ endWar(id,o,mine>theirs ? P_GOALS : P_WHITE); n.nextOffer=W.simTime+30; }
  }
  // after a war it rests a while (the bold less), so a winner digests its gains first
  const desperate=stuck(n);
  if (busy){ n.nextWar=Math.max(n.nextWar, W.simTime+(desperate ? 20 : 50+(0.8-n.attackAt)*150)); return; }
  if (W.simTime<n.nextWar || outnumbered(n)) return;
  // (since v125) a war only for room to grow: with free land to settle round it, it settles that instead and looks again later
  if (!desperate && roomy(n)){ n.nextWar=W.simTime+30+srand()*30; return; }
  const tight=desperate || cramped(n);   // (out of room and crowded: it wants land the more)
  const pool=ready(n); if (pool<5) return;
  if (n.gold<warChest(n)*(desperate ? 0.5 : tight ? 0.75 : 1)) return;   // not before there is money to pay for it
  const need=(1.4-(n.attackAt-0.5)*2)*(desperate ? 0.6 : tight ? 0.8 : 1);   // 1.4 for the cautious, 0.8 for the bold
  const near=neighboursOf(id);
  // where it would grow (since v125): toward a neighbour it shares much border with and that lies near, so it grows round its middle with a
  // compact border rather than out in a long arm; the edge in strength decides first (which it would fight at all, and an easy win draws it)
  let edge=0; for (let $i=0, $L=near; $i<$L.length; $i++) { const o=$L[$i]; edge=Math.max(edge,W.contact[id*M+o]); }
  const [mx,my]=n.capTile>=0 ? [n.capTile%TW,(n.capTile/TW)|0] : [n.ltx,n.lty];
  let best=0, bs=0;
  for (let $i=0, $L=near; $i<$L.length; $i++){ const o=$L[$i];
    const D=W.nations[o]; if (!D.alive || allied(id,o) || declareProblem(id,o)) continue;
    // the whole of what it would face: the target and the allies it would call (its protectorates surely, the others likely), against its own and its allies'
    let them=defence(D), us=pool;
    for (let $i=0, $L=joinersFor(o,id); $i<$L.length; $i++) { const j=$L[$i]; them+=defence(W.nations[j.who])*(j.forced ? 1 : 0.7); }
    for (let $i=0, $L=joinersFor(id,o); $i<$L.length; $i++) { const j=$L[$i]; us+=0.7*W.nations[j.who].soldiers*(j.forced ? 1 : 0.6); }
    // much of the border already in another's hands (it would go to them in a peace): little point; but a kingdom bled by another war, with
    // ground still free to take, is worth jumping on
    const taken=takenByOthers(id,o), bled=warringNow(o) && taken<0.8 ? 1.35 : 1;
    const s=us/them*(0.95+srand()*0.1)*keyPull(id,o)*(1-0.8*taken)*bled; if (s<need) continue;
    const O=W.nations[o], [ox,oy]=O.capTile>=0 ? [O.capTile%TW,(O.capTile/TW)|0] : [O.ltx,O.lty];
    const share=edge ? W.contact[id*M+o]/edge : 0, far=hypot(ox-mx,oy-my);
    const g=s*(0.7+0.3*share)*(1/Math.sqrt(1+far/80));   // (a long shared border and a near middle: a compact kingdom)
    if (g>bs){ bs=g; best=o; }
  }
  if (!best){ n.nextWar=W.simTime+60+srand()*60; return; }
  if (declareWar(id,best)) n.nextWar=W.simTime+120;
  else if (W.approvals.some(q => q.p===id)) n.nextWar=W.simTime+60;   // (a protectorate: its leader must approve first)
}
void O_NONE;
/** A bot fortifies its border: now and then, with the stone and the income for it, a watchtower in a region of its own beside a neighbour that
    is not its ally (one facing an enemy first, then those facing the strongest neighbour). Two towers a region, all four in one facing an enemy
    at war; it finishes a region it began before it starts another, and fortifies one region in four at most (since v121, a tower at a time). */
function fortify(n: Nation){
  const id=n.id, M=W.M;
  if (W.tickN%300!==(id*11)%300) return;
  const s=structureOf(B_TOWER)!, cost=costFor(n,s);
  if (!canAfford(n,s) || n.stock[1]<cost[1]+10 || n.income<FORT_UPKEEP*2) return;
  let mine=0, forts=0; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===id){ mine++; if (towersOf(r).length) forts++; }
  const foes=new Set<number>(); for (let o=1;o<M;o++) if (W.wars[id*M+o] || W.aggr[o*M+id]) foes.add(o);
  let best=-1, bs=-1;
  for (let r=1;r<RG.n;r++){
    if (W.rOwner[r]!==id || W.rOcc[r] || capitalIn(r)) continue;
    let s2=0; for (let $i=0, $L=RG.adj[r]; $i<$L.length; $i++){ const q=$L[$i]; const o=W.rOwner[q]; if (o && o!==id && !allied(id,o)) s2=Math.max(s2,1+W.nations[o].strength/Math.max(1,n.strength)); }
    if (!s2) continue;
    const front=RG.adj[r].some(q => foes.has(W.rOwner[q])), have=towersOf(r).length;
    if (have>=(front ? 4 : 2)) continue;
    if (!have && forts>=Math.max(1,Math.floor(mine/4))) continue;
    if (front) s2+=10;   // (facing an enemy at war, or one that declared war)
    if (have) s2+=5;     // (finish the region begun)
    if (s2<=bs) continue;
    const q=fortSlots(r).find(k => k>=0 && !towerProblem(n,k)); if (q===undefined) continue;
    bs=s2; best=q;
  }
  if (best>=0) buildTower(n,best);
}
/** In peace a bot with two armies or more stations those beyond the first in its regions on the border with the strongest neighbour, a region each, for a quick answer
    to a war there (they march in as a second wave when a region beside them is attacked). */
function* deploy(n: Nation): Generator<void, void, void> {
  const id=n.id, M=W.M;
  if (W.tickN%150!==(id*7)%150) return;
  for (let o=1;o<M;o++) if (W.wars[id*M+o]) return;
  const home=W.armies.filter(x => x.o===id && x.mode===A_HOME && homeMen(x)>=MIN_ARMY).sort((a,b) => a.id-b.id);
  const all=W.armies.filter(x => x.o===id).length; if (all<2 || !home.length) return;
  if (home.length===all) home.shift();   // (one stays at home)
  // the neighbour to watch: the strongest kingdom with a region beside one of ours
  let foe=0, fs=-1;
  for (let o=1;o<M;o++){ const D=W.nations[o]; if (o===id || !D.alive || allied(id,o) || !W.contact[id*M+o]) continue; if (D.strength>fs){ fs=D.strength; foe=o; } }
  if (!foe) return;
  const border: number[]=[]; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===id && RG.near[r].some(q => W.rOwner[q]===foe)) border.push(r);
  for (let $i=0, $L=home; $i<$L.length; $i++){ const x=$L[$i];
    const r=border.find(r => !armyProblem(id,x.id,'station',r)); if (!r) return;
    yield* armyOrderSteps(id,x.id,'station',r);
  }
}

import { botSea } from './botsea';
import { atOnce } from './steps';
import { ELITES, regionsOf, unlocked, eliteOfRegion } from './elite';
import { hypot } from '../core/dmath';
import { freeEmbassy, joinersFor } from './pacts';
import { teamsOn, smallRules, conquest } from './modes';
import { hoarding, worldWar, sideOf, sideLead, otherSide } from './grand';
/** What an elite's key province is worth to kingdom o when settling (since v129): twice another, three times when o already holds (owns) the
    rest of its elite's set, so it would unlock the elite. */
export function keyWorth(o: number, r: number){
  const e=eliteOfRegion(r); if (!e) return 1;
  return regionsOf(e).every(q => q===r || W.rOwner[q]===o) ? 3 : 2;
}
/** The region a bot settles next: one with free land beside its own, the more free land the better (a region whose works make the good it is
    shortest of counting extra), nearer its castle better, a little at random; 0 if there is none. */
function settleChoice(n: Nation){
  const id=n.id, M=W.M, seen=new Uint8Array(RG.n), low=n.stock.indexOf(Math.min(...n.stock));
  const [cx,cy]=n.capTile>=0 ? [n.capTile%TW,(n.capTile/TW)|0] : [n.ltx,n.lty];
  let best=0, bs=-Infinity;
  const look=(r: number) => {
    if (seen[r]) return; seen[r]=1;
    // free land, and (since v107) in a region nobody controls where it has a footing, the ground of others there it may outbid
    let theirs=0; if (!W.rOwner[r] && W.rCount[r*M+id]>0) for (let o=1;o<M;o++) if (o!==id) theirs+=W.rCount[r*M+o];
    const free=freeIn(r)+theirs*0.8; if (free<=0) return;
    const f=RG.flag[r], d=f>=0 ? hypot(f%TW-cx,((f/TW)|0)-cy) : 999;
    const s2=Math.min(free,1500)*(RG.site[r]>=0 && RG.res[r]===low ? 1.4 : 1)*keyWorth(id,r)*(W.rRight[r*M+id]>W.tickN ? 2 : 1)-d*6+W.srand()*200;   // (a rightful claim is half price: worth twice)   // (an elite's key province is worth more)
    if (s2>bs && !settleProblem(id,r)){ const s3=touchesOpen(id,r) ? s2 : s2*0.6-150; if (s3>bs){ bs=s3; best=r; } }   // (beside its land, or over the water by boat: that one counts for less, it is slower)
  };
  for (let r=1;r<RG.n;r++){ if (!W.rCount[r*M+id]) continue; look(r); for (let $i=0, $L=RG.near[r]; $i<$L.length; $i++) { const q=$L[$i]; look(q); } }   // (RG.near: over the sea too)
  return best;
}
/** A bot's turn to think, at once (the tests). */
export function botThink(n: Nation){ atOnce(botThinkSteps(n)); }
/** A bot's turn to think, in parts (sim.ts tickSteps; since v185: the ways its armies' orders look for, a slice of the search at a time). */
export function* botThinkSteps(n: Nation): Generator<void, void, void> {
  const srand=W.srand, M=W.M, contact=W.contact;
  n.nextThink=W.simTime+1.1+srand()*2.4;
  const b=n.id*M;
  let exposed=false; for (let o=1;o<M;o++) if (o!==n.id && contact[b+o] && W.nations[o].alive){ exposed=true; break; }
  const hungry=beggarProblem(n);
  if (!hungry) n.hungry=0; else if (!n.hungry) n.hungry=W.simTime;
  const hoard=hoarding(n);   // (saving for the Grand Ducat, or to rise against a claim: no land, no buildings but houses for the homeless; since v200)
  if (!hoard || n.homeless>5) botBuild(n,exposed);
  yield* botWar(n);
  if (NAVAL) botSea(n);
  // a rival's gold pushing into its ground in a region nobody controls is answered with more (since v122: the purses cancel, stepBids), if it
  // can spare it and thinks it worth it
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++){ const X=$L[$i];
    if (hoard || X.done || !X.reg || !X.eat || X.att===n.id || W.rOwner[X.reg] || !X.front.some(t => owner[t]===n.id)) continue;
    const want=X.gold*1.25+10, spare=n.gold-(saving(n) ? warChest(n)*0.5 : 0);
    if (spare>=want && srand()<0.5){ settleRegion(n.id,X.reg,want); break; }
  }
  let active=0; for (let $i=0, $L=W.attacks; $i<$L.length; $i++) { const A=$L[$i]; if (!A.done && A.att===n.id) active++; }
  if (active>=2 || hoard) return;
  // personality: how much gold it lets pile up before settling more land (little, with beggars to find room for)
  // (saving for a war: only what is beyond the war chest)
  const g=n.gold-(saving(n) ? warChest(n) : 0), expandAt=hungry ? 20 : 20+n.expandAt*200;
  if (g>expandAt && (contact[b]>0 || W.tickN%100===(n.id*13)%100)){ const r=settleChoice(n); if (r) settleRegion(n.id,r,g*(hungry ? Math.max(n.ratio,0.6) : n.ratio)); }   // (with no free land at its border, it looks over the water now and then)
}
