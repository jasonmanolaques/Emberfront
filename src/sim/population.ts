/* ---------- population: humans leave the capital, work as villagers or serve as soldiers ----------
   A lived-in house releases a new villager every 10 seconds (5 on the clock), sooner with each farm.
   Soldiers need a barracks: it trains them and is where they wait. Each kingdom keeps a requested
   share of its people under arms. The barracks' room is all the trained soldiers it can have: when it
   wants more, newcomers are born soldiers at a barracks with room and the nearest villagers walk there
   to train, and once the barracks are full the rest train at the castle as militia instead. Militia
   patrol the kingdom and guard its watchtowers; they pay no tax and draw no wages until they are
   called up to a front (sim/war.ts). Room in a barracks goes to militia first: all together, they
   walk over and train as soldiers. With too many under arms, the militia go back to work first.
   Every person needs a home. While the kingdom has fewer houses than people, a villager's next
   job is to pick a plot, walk there and build a hovel; once everyone is housed, villagers are the
   kingdom's people at home: no wild resources lie on the map (the stockpile comes from the gathering
   buildings alone), so a villager with nothing to build rests in his house until something is wanted
   of him. Houses nobody needs for a while stand
   empty, the outermost first, and fill again from the centre as the kingdom grows.
   A villager with a home and nothing to gather goes home to rest: into the nearest house with room (one a bed),
   out of sight, smoke rising from its chimney. Resting, he looks for work (things to gather, houses
   to build) every 10 to 12 seconds,
   and new land with something on it wakes the villagers resting nearest it, one for each thing to
   gather. An enemy who finds a house with people inside breaks it open: they come out of the
   rubble and fight.
   The people who have lived in the kingdom longest get the houses. A villager left homeless for a
   minute turns beggar: he crawls about town, does no work, pays no tax and can't be recruited,
   until a home comes free for him.
   A builders guild takes one villager as its builder. Once housing research allows it, he walks
   from house to house, the castle's first, and rebuilds hovels as stone houses (room for 2) and
   then manors (room for 3), the manors in the old heart of town and stone houses further out.
   Each improvement costs 3 wood and 3 stone. He runs or fights like any villager, and if he
   falls another villager takes up his tools 5 seconds later.
   A blacksmith also takes one villager as its smith. Once infantry research allows it, he walks
   to the castle for a piece of copper, forges armour at his smithy for 5 seconds, and carries it
   to the barracks that needs it most nearly (sim/army.ts says which armour each one wants).
   Soldiers never gather. They wait at their barracks, or guard a watchtower that calls for
   them, until the kingdom sends them to war (sim/war.ts). */
import { NP, FIELD_FARMS, STR_VILLAGER, STR_MILITIA, STR_SOLDIER, TW, TH, PW, PH, TICK, GAME_SPEED, UNPAID_TICKS, DESERT_TICKS, SCRAP_GOLD, B_CASTLE, B_CPART, B_BARRACKS, B_TOWER, B_HOUSE, B_SITE, B_GUILD, B_SMITHY, B_HOSPITAL, B_RESEARCH } from '../core/constants';
import { sortById, sortPlotsBy } from './sorts';
import { W, landVer, owner, occ, isLand, ferry, pType, pOwner, pBurn, pAband, pIn, pSleep, pSleepO, pCenter, pTimer, pTier, pHp, pArmor, pSpan, type Human, type Nation, pElite } from './state';
import { homeScore, startSite, cancelSite, finishHouse, plotProblem, bldsOfKind, K_WORKSHOP } from './buildings';
import { on } from './events';
import { IdMap, Counts } from '../core/util';
import { Field } from './field';
import { medicStep, updateMedics, wound, isDoctorTask, hospitalStands, TASK_DOC_BACK, TASK_DOC_WAIT, TASK_DOC_HEAL } from './medics';
import { warSteps, peopleById, byIdFresh, wageOf, guardStep, alarmStep, mayStand, inField, warringNow, inPhalanx, defendersNear } from './war';
import { FERRY_PACE, laneBox } from './naval';
import { HOUSE_BEDS, R_HOUSING, R_TOWERS, R_INFANTRY, MAX_TIER } from './research';
import { ELITES, ELITE_TRAIN_TICKS } from './elite';
import { PERKS } from './perks';
import { hypot } from '../core/dmath';
import { SOLDIER_HP, VILLAGER_HP, MILITIA_HP, maxHp, buildUnits, settleUnits, station, stationed, armUp, armorWanted, armorOf, bestArmor, takesArmor, rackArmor, smithReaches, units, unitAt, UNIT_SIZE, type Unit } from './army';
import { unitCostScale, baseBirth } from './modes';
export { SOLDIER_HP, VILLAGER_HP, MILITIA_HP, maxHp };

export const H_VILLAGER = 0, H_SOLDIER = 1;
// what someone switching role comes out as (Human.to)
export const T_VILLAGER = 0, T_SOLDIER = 1, T_MILITIA = 2;
const SPEED_UP = [0, 1, 0.5];    // walking speed added by each (villagers 3 to 5 pixels a second)
export const TASK_ROAM = 0,      // between jobs: villagers think or stroll between buildings, soldiers patrol
             TASK_TO_TRAIN = 1,  // walking to a barracks to switch role
             TASK_INSIDE = 2,    // inside the barracks, switching role
             TASK_HOME_GO = 7,   // walking to the plot of the house they will build
             TASK_HOME_BUILD = 8,// building it
             TASK_FIX_GO = 9,    // builders: walking to the house they will improve
             TASK_FIX = 10,      // improving it
             TASK_SMITH_FETCH = 11,  // (no longer used: a smith pays his copper from the stockpile at once and goes to work at his forge)
             TASK_SMITH_BACK = 12,   // carrying it to the smithy
             TASK_FORGE = 13,        // forging armour
             TASK_SMITH_DELIVER = 14,// carrying the armour to a barracks
             TASK_REST_GO = 15,      // villagers with nothing to do: walking home to rest
             TASK_REST = 16,         // resting inside a house, out of sight
             TASK_BOAT = 17,         // a soldier of a naval invasion aboard a ship (out of sight), or on his way home by sea
             TASK_SUPPLY = 22,       // a builder walking back to his workshop for materials after a job
             TASK_STUDY = 23,        // a scholar at his research station's door (while he is there, the station earns its points)
             TASK_KEEP_GO = 24,      // militia walking back to the castle's gate (since v104)
             TASK_KEEP = 25;         // militia inside the castle, out of sight: the capital's defenders, counted but not on the map
export const HUMAN_EVERY = 170;  // progress per new human: 170 ticks (17 s, 8.5 s on the clock; since v103), each farm adds 3% speed
export const FARM_BONUS = 0.03;
/** Beds in n's houses that nobody needs: its capacity less its people (none when everyone is housed or more). */
export const spareBeds = (n: Nation, people: number) => Math.max(0,n.beds-people);
/** The bonus to raising humans that homes give: from 0 to 100% by the share of the kingdom's beds that stand empty (with 10 hovels and 1 person, 90%; with
    everyone housed, nothing), plus 0.2% for every bed it has, empty or not. A kingdom that has lost many people recovers quickly, small ones and early game included. */
export const houseBonus = (n: Nation, people: number) => n.beds>0 ? HOUSE_MAX*spareBeds(n,people)/n.beds + BED_BONUS*n.beds : 0;
export const HOUSE_MAX = 1;      // the bonus of a kingdom whose houses all stand empty: +100% (+200% before v114)
export const BED_BONUS = 0.002; // and every bed it has, empty or full, adds 0.2% (100 beds: +20%; since v103)
/** How many of n's people work at a trade: builders, smiths, doctors and scholars. */
export const professionals = (n: Nation) => n.jobs[0]+n.jobs[1]+n.jobs[2]+n.jobs[3]+n.jobs[4];
/** The largest share of its people the soldier slider may ask for: all but the professionals, whom recruiting would take from their work (unless the lock is on). */
export function soldierMax(n: Nation){
  const people=n.villagers+n.soldiers; if (people<=0) return 1;
  return Math.max(0,Math.min(1,(people-professionals(n))/people));
}
/** How fast kingdom n's capital raises humans: 1 a tick, and a bonus for each farm and for the empty homes, `people` being everyone it has. */
export const FOUND_BONUS = 1;                    // a new settlement raises people twice as fast (100% faster; 50% in v115-v117)...
export const FOUND_TICKS = 90*GAME_SPEED*10;     // ...for the first minute and a half on the clock (a minute before v119) after its castle is placed (since v115), to speed the early game
/** The new settlement's bonus to raising people: FOUND_BONUS in its first minute, then nothing. */
export const foundRule = { on: true };          // (tests that count births switch it off)
export const foundBonus = (n: Nation) => foundRule.on && n.capTile>=0 && W.tickN-n.foundAt<FOUND_TICKS ? FOUND_BONUS : 0;
export const humanRate = (n: Nation, people: number) => (baseBirth()+FARM_BONUS*(n.farms+FIELD_FARMS*n.fields)+houseBonus(n,people)+foundBonus(n));   // (each region of farmland held: 4 farms more, since v111)   // (a besieged capital raises its people at the usual rate: they come out as militia)
const TRAIN_TICKS = 30;          // ticks inside the barracks to switch role (3 s)
const PATROL_R = 36;             // pixels around the capital door soldiers patrol when there is no barracks
export const HOME_PACE = 1.15;   // soldiers on their own kingdom's land move 15% faster
export const FIGHT_PACE = 1.15;  // and every soldier and militiaman 15% faster than before (since v115)
export const REGEN = 0.01;        // hit points everyone heals a tick (0.1 a second)
export const TOWER_RANGE = 32;   // pixels a watchtower can shoot
const WALK_EVERY = 100;          // ticks at least between a kingdom's walking fields being worked out again (10 s), when its land has changed
const WALK_PER_TICK = 2;         // ...and at most this many kingdoms' a tick (the rest wait their turn: no long ticks; since v112)
let walkTick=-1, walkBudget=0;
const WALK_MAX = 1200;           // ...and at most (2 minutes), whatever
/** Ticks between a kingdom's bookkeeping (who has a bed, who trains, who staffs a workshop): every half second on the clock, the kingdoms taking turns. */
export const BOOK = 5;
const LOOK_TICKS = 100;          // a villager with nothing to do looks for work again every 10 to 12 seconds
const lookAgain = () => (LOOK_TICKS+W.prand()*20)|0;
export const BUILD_TICKS = 15*GAME_SPEED*10;   // ticks a spawned villager takes to put up his own home: 15 seconds on the clock
export const BEG_TICKS = 600;    // ticks homeless before a villager turns beggar (60 s)
export const STARVE_TICKS = 900; // ticks homeless before a beggar dies of want (90 s)
export const ABANDON_TICKS = 200;// ticks with more houses than people before the extra ones stand empty (20 s)
export const FIX_SECONDS = [0,20,40];   // seconds a builder works to raise a house or a watchtower from tier t to t+1 (nothing to pay: the guild itself is the investment)
export const FIX_TICKS = (tier: number) => FIX_SECONDS[tier]*GAME_SPEED*10;
export const REHIRE_TICKS = 50;  // ticks after a builder or smith falls before another villager takes his place (5 s)
export const FORGE_TICKS = 20*GAME_SPEED*10;   // ticks a smith works on a piece of armour: 20 seconds on the clock
export const ARMOR_COPPER = 1;   // copper each piece of reinforced or heavy armour takes (5 before v115); padded armour is free
/** What a piece of armour costs in this match: ARMOR_COPPER, twice it in 1v1 and 2v2 (sim/modes.ts). */
export const armorPrice = () => ARMOR_COPPER*unitCostScale();

/** Switching role: walking to a barracks (or the castle) for it, or inside training. */
export const switching = (h: Human) => h.task===TASK_TO_TRAIN || h.task===TASK_INSIDE;
/** Out of sight inside the capital or a barracks. */
/** A trained soldier at home: inside his barracks, out of sight (since v108). He comes out with his army when it is given an order, and goes
    back in when it comes home. (Drawing only: his army still counts him, and keeps his place.) */
export const inBarracks = (h: Human) => h.kind===H_SOLDIER && !h.militia && !h.gar && h.war<0 && h.base>=0 && h.post<0 && h.boat<0 && !switching(h);
export const indoors = (h: Human) => h.task===TASK_INSIDE || h.task===TASK_REST || h.task===TASK_KEEP || h.task===TASK_BOAT || h.task===TASK_DOC_WAIT || h.task===TASK_DOC_HEAL;

/** Pixel position just outside the capital's door. */
export function doorOf(n: Nation): [number, number] { const q=n.capPlot; return [(q%PW)*8+8, ((q/PW)|0)*8+15]; }
export const tileOf = (x: number, y: number) => ((y/2)|0)*TW+((x/2)|0);
/** True if pixel (x,y) is kingdom o's own land, not occupied by an enemy. */
const ownFree = (o: number, x: number, y: number) => { const t=tileOf(x,y); return owner[t]===o && !occ[t]; };
/** Pixel position at the front of building plot q (barracks door, foot of a watchtower). */
export const frontOf = (q: number): [number, number] => [(q%PW)*8+4, ((q/PW)|0)*8+7.5];
/** frontOf and doorOf one number at a time, with no pair made (since v187: a new pair at every look, the walkers' most common garbage). */
export const frontX = (q: number) => (q%PW)*8+4, frontY = (q: number) => ((q/PW)|0)*8+7.5;
export const doorX = (n: Nation) => (n.capPlot%PW)*8+8, doorY = (n: Nation) => ((n.capPlot/PW)|0)*8+15;
/** How fast h walks, pixels a second: soldiers are quicker at home, so defenders can catch invaders. */
export const pace = (h: Human) => { const t=tileOf(h.x,h.y), f=h.elite ? PERKS[h.elite].pace : 1; return (!isLand[t] ? h.sp*FERRY_PACE : h.kind===H_SOLDIER && owner[t]===h.o ? h.sp*HOME_PACE : h.sp)*f*(h.kind===H_SOLDIER ? FIGHT_PACE : 1); };   // (a villager on a sea lane is in a boat: quicker; a fast elite, 40% quicker)   // (a villager on a sea lane is in a boat: quicker)
const standing = (q: number, type: number, id: number) => pType[q]===type && pOwner[q]===id && pBurn[q]<=0;
/** Does the barracks (or castle) h is training at still stand? */
const siteStands = (h: Human) => { const n=W.nations[h.o]; return h.site>=0 && ((standing(h.site,B_BARRACKS,h.o) && !occ[pCenter[h.site]]) || (h.site===n.capPlot && n.capTile>=0)); };
/** Is h a militiaman at home, free to be called up or to train as a soldier? */
/** Militia at home (resting in their houses, or out and about): those a call-up would send. */
export const homeMilitia = (h: Human) => h.kind===H_SOLDIER && h.militia && h.war<0 && h.hp>0 && !switching(h);
/** The kingdom's barracks, by plot. */
export const barracksOf = (n: Nation) => n.blds.filter(q => standing(q,B_BARRACKS,n.id) && !occ[pCenter[q]]);   // (one on ground the enemy occupies works no more: its soldiers are stationed in the next, or serve as militia, and recruits go to the next barracks or the castle)
function nearestPlot(plots: number[], x: number, y: number){
  let best=-1, bd=Infinity;
  for (let i=0;i<plots.length;i++){ const q=plots[i], fx=(q%PW)*8+4, fy=((q/PW)|0)*8+7.5, d=(fx-x)**2+(fy-y)**2; if (d<bd || (d===bd && q<best)){ bd=d; best=q; } }   // (frontOf worked out in place: since v185)
  return best;
}
/** Where a villager stands to work the resource on tile t. */
export const workSpot = (t: number): [number, number] => [(t%TW)*2+1.5, ((t/TW)|0)*2+1.5];

// the castle covers a 16x16 pixel block; people walk around its walls, not across its roof.
// The row just below the walls, where the gate opens, stays walkable.
const wallX0=-0.5, wallX1=16.5, wallY0=-0.25, wallY1=14.5;   // the top edge stays clear of the doorstep of a building on the plot above
export function onCastle(n: Nation, x: number, y: number){
  if (n.capTile<0) return false;
  const q=n.capPlot, ox=(q%PW)*8, oy=((q/PW)|0)*8;
  return x>=ox+wallX0 && x<=ox+wallX1 && y>=oy+wallY0 && y<=oy+wallY1;
}
// does the segment a→b pass through the castle walls? (Liang–Barsky clip; the four edges in turn, written out: since v185, no arrays made for
// them on every walk planned)
function crossesCastle(ox: number, oy: number, ax: number, ay: number, bx: number, by: number){
  const x0=ox+wallX0, x1=ox+wallX1, y0=oy+wallY0, y1=oy+wallY1, dx=bx-ax, dy=by-ay;
  let t0=0, t1=1;
  for (let e=0;e<4;e++){
    const p=e===0 ? -dx : e===1 ? dx : e===2 ? -dy : dy, q=e===0 ? ax-x0 : e===1 ? x1-ax : e===2 ? ay-y0 : y1-ay;
    if (p===0){ if (q<0) return false; continue; }
    const r=q/p;
    if (p<0){ if (r>t1) return false; if (r>t0) t0=r; } else { if (r<t0) return false; if (r<t1) t1=r; }
  }
  return t1-t0>1e-9;
}
/** True if walking a→b stays inside kingdom o's borders. People never leave their own land:
    unclaimed ground can be taken by a neighbour at any moment, and anyone on it would die. */
function safeWalk(o: number, ax: number, ay: number, bx: number, by: number){
  // visit every tile the line touches, so a diagonal can't clip the corner of foreign ground
  const x0=ax/2, y0=ay/2, x1=bx/2, y1=by/2, dx=x1-x0, dy=y1-y0, sx=dx>0?1:-1, sy=dy>0?1:-1;
  let tx=Math.floor(x0), ty=Math.floor(y0); const ex=Math.floor(x1), ey=Math.floor(y1);
  const tdx=dx ? Math.abs(1/dx) : Infinity, tdy=dy ? Math.abs(1/dy) : Infinity;
  let tmx=dx ? (sx>0 ? tx+1-x0 : x0-tx)*tdx : Infinity, tmy=dy ? (sy>0 ? ty+1-y0 : y0-ty)*tdy : Infinity;
  for (let guard=0;guard<2000;guard++){
    const t=ty*TW+tx; if ((owner[t]!==o && ferry[t]!==o) || occ[t]) return false;   // occupied land is no place for daily life (a sea lane is: the boats)
    if (tx===ex && ty===ey) return true;
    if (tmx<tmy){ tmx+=tdx; tx+=sx; } else { tmy+=tdy; ty+=sy; }
  }
  return true;
}
/** Plans the walk to (tx,ty): straight if the castle isn't in the way, otherwise round its corners.
    A detour is only taken if it is safe; cutting across the walls beats walking into an enemy.
    Returns whether the walk stays inside the borders. With `picky`, a walk that could only cut
    across the walls also counts as failed, so a villager choosing a job can pick another one. */
const RPX=new Float64Array(6), RPY=new Float64Array(6), RDIST=new Float64Array(6), RPREV=new Int32Array(6), RDONE=new Uint8Array(6);
function route(h: Human, picky=false){
  if (h.path.length) h.path=[];   // (an empty way kept as it is: since v187, a new empty list at every look, and goImprove looks at up to 80)
  const n=W.nations[h.o], o=h.o, direct=safeWalk(o,h.x,h.y,h.tx,h.ty);
  const q=n.capPlot, ox=(q%PW)*8, oy=((q/PW)|0)*8;
  if (n.capTile>=0 && crossesCastle(ox,oy,h.x,h.y,h.tx,h.ty)){
    // (the six points, from where he is round the castle's corners to the goal, in lists of numbers kept for the purpose: since v185, new
    // pairs and lists at every look)
    const PX=RPX, PY=RPY, dist=RDIST, prev=RPREV, done=RDONE;
    PX[0]=h.x; PY[0]=h.y; PX[1]=ox-2; PY[1]=oy-2; PX[2]=ox+18; PY[2]=oy-2; PX[3]=ox+18; PY[3]=oy+16; PX[4]=ox-2; PY[4]=oy+16; PX[5]=h.tx; PY[5]=h.ty;
    dist.fill(Infinity); prev.fill(-1); done.fill(0); dist[0]=0;
    for (;;){
      let u=-1; for (let i=0;i<6;i++) if (!done[i] && dist[i]<Infinity && (u<0||dist[i]<dist[u])) u=i;
      if (u<0 || u===5) break; done[u]=1;
      for (let v=0;v<6;v++){
        if (done[v] || crossesCastle(ox,oy,PX[u],PY[u],PX[v],PY[v]) || !safeWalk(o,PX[u],PY[u],PX[v],PY[v])) continue;
        const d=dist[u]+Math.sqrt((PX[v]-PX[u])**2+(PY[v]-PY[u])**2);
        if (d<dist[v]){ dist[v]=d; prev[v]=u; }
      }
    }
    if (prev[5]>=0){ const way: number[]=[]; for (let i=prev[5];i>0;i=prev[i]) way.unshift(PX[i],PY[i]); h.path=way; return true; }
    if (picky) return false;
    // a stroll is optional: rather than climb the castle, go round by the walking field, or stay put
    if (h.task===TASK_ROAM){ if (routeField(h,h.tx,h.ty)) return true; h.tx=h.x; h.ty=h.y; return false; }
  }
  // likewise rather than step outside the borders
  if (!direct && h.task===TASK_ROAM){ if (routeField(h,h.tx,h.ty)) return true; h.tx=h.x; h.ty=h.y; }
  return direct;
}

function roamTarget(h: Human){
  const n=W.nations[h.o], r=W.prand;
  if (h.kind===H_SOLDIER){
    // militia (and soldiers with no barracks) with no post are the capital's defenders: they wait inside the castle, out of sight
    // (since v104), and come out only for the siege battle (their capital besieged with no army of theirs left to defend it)
    if (h.base<0 && h.post<0 && h.war<0 && !siegeBattle(h.o)){ if (goKeep(h)) return; if (h.housed && goRest(h)) return; }
    // on guard round a watchtower, waiting in front of his army's barracks, or (with neither) patrolling the city
    const b = h.post>=0 ? -1 : h.base>=0 && standing(h.base,B_BARRACKS,h.o) ? h.base : -1;
    const fq = h.post>=0 ? h.post : b, cx = fq>=0 ? frontX(fq) : n.capTile>=0 ? doorX(n) : h.x, cy = fq>=0 ? frontY(fq) : n.capTile>=0 ? doorY(n) : h.y;
    const rx = h.post>=0 ? 10 : b>=0 ? 9 : PATROL_R, ry = h.post>=0 ? 8 : b>=0 ? 3 : PATROL_R*0.6, dy = b>=0 ? 3 : 0;
    h.tx=h.x; h.ty=h.y;
    for (let k=0;k<4;k++){
      const x=cx+(r()*2-1)*rx, y=cy+dy+(r()*2-1)*ry;
      if (ownFree(h.o,x,y) && !onCastle(n,x,y)){ h.tx=x; h.ty=y; break; }
    }
    h.wait=(b>=0 ? 3+r()*5 : 1+r()*3)/TICK; route(h); return;
  }
  // villagers with nothing to do: stroll to a nearby building of their own kingdom (builders wait by their guild)
  let bx=h.x, by=h.y, bd=1e9, gate=false;
  h.tx=h.x; h.ty=h.y;
  if (h.work>=0){ const q=h.work+(pType[h.work]===B_GUILD && r()<0.5 ? 1 : 0); bx=frontX(q); by=frontY(q); bd=0; }
  for (let k=0;k<6 && bd>0;k++){ if (!n.blds.length) break; const q=n.blds[(r()*n.blds.length)|0];
    const castle=pType[q]===B_CASTLE||pType[q]===B_CPART;
    if (castle && n.capTile<0) continue;
    const x = castle ? doorX(n) : (q%PW)*8+4, y = castle ? doorY(n) : ((q/PW)|0)*8+7, d=Math.abs(x-h.x)+Math.abs(y-h.y);
    if (d>4 && d<60 && d<bd && ownFree(h.o,x,y)){ bd=d; bx=x; by=y; gate=castle; } }   // a house on the border may stand half on enemy ground
  // with no building in reach they just take a step or two where they stand
  const tx=bx+(r()*4-2), ty=by+(gate ? r()*1.5 : r()*2-1);   // at the gate, stand in front of it
  if (ownFree(h.o,tx,ty) && !onCastle(n,tx,ty)){ h.tx=tx; h.ty=ty; }
  h.wait=(0.5+r()*2.5)/TICK; route(h);
}

export function release(h: Human){
  unrest(h);
  if (h.home>=0){ cancelSite(h.home); h.home=-1; }   // an unfinished house is given up
  setFix(h,-1);
}
/* Who is mending what (since v183): each kingdom's builders by the house they mend, counted from everyone once a tick when first asked, and
   kept up to date as builders take a house or drop one (setFix), for goImprove (which looked at everyone each time a builder looked for work). */
const fixers=new Counts(); let fixTick=-1, fixWorld: unknown=null;   // (counts in typed arrays: since v187, a Map emptied and grown anew every tick)
function fixersNow(){
  if (fixTick===W.tickN && fixWorld===W.nations) return fixers;
  fixers.clear(); fixTick=W.tickN; fixWorld=W.nations;
  for (let $i=0, $L=W.humans; $i<$L.length; $i++) { const o=$L[$i]; if (o.fix>=0) fixers.add(o.o*NP+o.fix,1); }
  return fixers;
}
function setFix(h: Human, q: number){
  if (h.fix===q) return;
  if (fixTick===W.tickN && fixWorld===W.nations){
    if (h.fix>=0){ const k=h.o*NP+h.fix; if (fixers.get(k)>0) fixers.add(k,-1); }   // (never below none)
    if (q>=0) fixers.add(h.o*NP+q,1);
  }
  h.fix=q;
}
const housing: { people: number; builders: number }[]=[];   // per nation, updated each tick

/** Short of homes: more people than houses (houses, not beds: since v108 a bigger house adds room, but everyone still wants a house of
    his own), counting the ones being built; and no empty house to move into. */
function needsHome(n: Nation){ const k=housing[n.id]; return !!k && n.abandoned<=0 && k.people > n.houses + k.builders; }
/** Newcomer h moves into the empty house of n's nearest him, and it comes back to life (since v108: no new house while one stands empty). */
function reviveHouse(n: Nation, h: Human){
  if (n.abandoned<=0) return false;
  let best=-1, bd=Infinity;
  for (let $i=0, $L=n.blds; $i<$L.length; $i++){ const q=$L[$i]; if (!pAband[q] || pType[q]!==B_HOUSE || pBurn[q]>0 || pOwner[q]!==n.id) continue; const x=frontX(q), y=frontY(q), d=(x-h.x)**2+(y-h.y)**2; if (d<bd){ bd=d; best=q; } }
  if (best<0) return false;
  pAband[best]=0; n.abandoned--; on.plotChanged(best);
  return goRest(h,best) || goRest(h);
}

/** Picks a plot for a new house and sets off to build it. Returns false if there is nowhere suitable. */
function goBuildHome(h: Human){
  const n=W.nations[h.o], r=W.prand; if (!n.plots.length) return false;
  const cands: [number, number][]=[];
  for (let k=0;k<20;k++){
    const q=n.plots[(r()*n.plots.length)|0], w=homeScore(n,q)*(0.5+r());
    if (w>0 && !cands.some(c=>c[1]===q)) cands.push([w,q]);
  }
  cands.sort((a,b)=>b[0]-a[0] || a[1]-b[1]);
  // the best he can walk to round the castle; failing that, a roof matters more than looks: a builder
  // may cut across the castle, but never leaves the kingdom's land
  for (let $i=0, $L=[true,false]; $i<$L.length; $i++) { const picky=$L[$i]; for (let $i=0, $L=cands.slice(0,8); $i<$L.length; $i++){ const $e=$L[$i], q0=$e[1];
    const q=q0|0, x=frontX(q), y=frontY(q);   // (|0: a plot read back from a list of [score, plot] pairs, a list of doubles, comes back as a boxed double; stored
                                    // in a person it would turn his field into a double for everyone, slower to read: since v185)
    h.tx=x; h.ty=y; h.task=TASK_HOME_GO;
    if (route(h,picky) || routeField(h,x,y)){ startSite(q,h.o); h.home=q; h.wait=0; housing[h.o].builders++; return true; }
  } }
  // no plot fit for a house among those looked at: no room for one as far as anyone looks, for the next 5 seconds (since v164: before, sleepers
  // were woken to look again every few ticks, and late in a game nearly all of them found nothing and went back to bed)
  if (!cands.length) roomAt.set(h.o,[W.tickN,false]);
  h.task=TASK_ROAM;
  return false;
}

/** A scholar goes to the door of his research station and stays there: that is where the station's points are earned. */
function goStudy(h: Human){
  const x=frontX(h.work), y=frontY(h.work);
  if (hypot(x-h.x,y-h.y)<2){ h.task=TASK_STUDY; h.path=[]; h.wait=lookAgain(); return true; }
  h.tx=x; h.ty=y; h.task=TASK_STUDY; h.wait=0;
  if (!(route(h,true) || routeField(h,x,y))) route(h);   // (no safe way: he walks the straight one, as a villager called to the barracks does)
  return true;
}
/** Is villager h a scholar at his station, studying? */
export const studying = (h: Human) => h.kind===H_VILLAGER && !h.beggar && h.work>=0 && pType[h.work]===B_RESEARCH && h.task===TASK_STUDY && hypot((h.work%PW)*8+4-h.x,((h.work/PW)|0)*8+7.5-h.y)<2;   // (frontOf, without the pairs: since v187)
/** A builder who has finished a job walks back to his workshop for the materials of the next one: the further he worked from it, the longer the wait. */
function resupply(h: Human){
  const w=h.work;
  if (w>=0 && h.kind===H_VILLAGER && pType[w]===B_GUILD && workshop(w,h.o)){
    const x=frontX(w), y=frontY(w);
    if (hypot(x-h.x,y-h.y)>2){
      release(h); h.home=-1; h.tx=x; h.ty=y; h.task=TASK_SUPPLY; h.wait=0;
      if (route(h,true) || routeField(h,x,y)) return;
    }
  }
  think(h);
}
/** A villager between jobs decides what to do next: first a roof over everyone's head, then work. */
function think(h: Human){
  const n=W.nations[h.o], was=h.rest;
  release(h); h.task=TASK_ROAM;
  if (h.beggar){ roamTarget(h); return; }   // beggars just drift about town
  if (h.work>=0 && h.kind===H_VILLAGER && pType[h.work]===B_HOSPITAL){ h.dest=-1; h.task=TASK_DOC_BACK; h.path=[]; h.wait=0; return; }   // a doctor: to the hospital, and inside
  if (h.work>=0 && h.kind===H_VILLAGER){ if (!(pType[h.work]===B_SMITHY ? goForge(h) : pType[h.work]===B_RESEARCH ? goStudy(h) : goImprove(h))) roamTarget(h); return; }   // builders and smiths work, or wait at their workshop
  if (h.kind===H_VILLAGER && needsHome(n) && roomForHome(n) && goBuildHome(h)) return;
  if (h.kind!==H_VILLAGER){ roamTarget(h); return; }
  if (h.housed && goRest(h,was)) return;   // nothing to do: home to rest (if he has one)
  roamTarget(h);
  h.wait=Math.max(h.wait,lookAgain());   // (nowhere to rest: idle a while before looking again)
}
/* ---------- the way round the kingdom: a walking field from the gate ----------
   Straight lines and a detour round the castle's corners are all a villager's route knows, and in a
   big kingdom (bays, borders, occupied ground) the straight way is often shut. So each kingdom has a
   field of steps from its castle's gate over its own free land, worked out again every 10 seconds
   for everyone at once: a place it reaches is reached by following the field to the gate and out
   again, pulled straight where it can be. */
interface Walk { f: Field; at: number; ver: number; }
const walks=new Map<number, Walk>();
export function resetWalks(){ walks.clear(); homes.clear(); }
let queue=new Int32Array(0);
const NB: [number, number][]=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const NBX=Int8Array.from(NB.map(v => v[0])), NBY=Int8Array.from(NB.map(v => v[1]));
export function walkOf(n: Nation){
  let w=walks.get(n.id);
  if (!w){ w={ f:new Field(), at:-1e9, ver:-1 }; walks.set(n.id,w); }
  const age=W.tickN-w.at;
  if (walkTick!==W.tickN){ walkTick=W.tickN; walkBudget=WALK_PER_TICK; }
  const must=W.tickN<w.at || w.at<0;   // (none yet, or a new match: at once)
  if (must || ((age>=WALK_EVERY && w.ver!==landVer[n.id]) || age>=WALK_MAX) && walkBudget>0){ if (!must) walkBudget--; w.ver=landVer[n.id]; fillWalk(n,w); }   // (since v112 at most WALK_PER_TICK a tick: the others wait a tick or two, so no tick works out a dozen)   // (again only once its land has changed: a kingdom at peace keeps its field)
  return w;
}
function fillWalk(n: Nation, w: Walk){
  const f=w.f; w.at=W.tickN;
  if (n.capTile<0 || n.x1<n.x0){ f.fit(0,0,-1,-1); return; }
  f.fit(n.x0-1,n.y0-1,n.x1+1,n.y1+1);
  const lane=laneBox.get(n.id); if (lane) f.fit(Math.min(n.x0,lane[0])-1,Math.min(n.y0,lane[1])-1,Math.max(n.x1,lane[2])+1,Math.max(n.y1,lane[3])+1);   // (the sea lanes may leave the box)
  const me=n.id, mine=(t: number) => (owner[t]===me || ferry[t]===me) && !occ[t];
  // the castle's walls as a box of tiles, worked out once (onCastle for a tile's middle, in whole tiles: since v112, a sum for every tile before)
  const cq=n.capPlot, cox=(cq%PW)*8, coy=((cq/PW)|0)*8;
  const wx0=Math.ceil((cox+wallX0-1)/2), wx1=Math.floor((cox+wallX1-1)/2), wy0=Math.ceil((coy+wallY0-1)/2), wy1=Math.floor((coy+wallY1-1)/2);
  const wall=(t: number) => { const x=t%TW, y=(t/TW)|0; return x>=wx0 && x<=wx1 && y>=wy0 && y<=wy1; };
  let through=false;   // (second round: the castle itself may be crossed)
  const open=(t: number) => mine(t) && (through || !wall(t));
  const openXY=(t: number, x: number, y: number) => (owner[t]===me || ferry[t]===me) && !occ[t] && (through || x<wx0 || x>wx1 || y<wy0 || y>wy1);
  const dx=doorX(n), dy=doorY(n), s=((dy/2)|0)*TW+((dx/2)|0);
  if (!open(s)) return;
  if (queue.length<f.w*f.h) queue=new Int32Array(f.w*f.h);
  let head=0, tail=0; f.d[f.idx(s)]=0; queue[tail++]=s;
  const X0=f.x0, Y0=f.y0, X1=f.x0+f.w, Y1=f.y0+f.h, FW=f.w, D=f.d;
  const flood=()=>{   // (the box's own indices, no closures a neighbour: since v112)
    while (head<tail){
      const t=queue[head++], x=t%TW, y=(t/TW)|0, d=D[(y-Y0)*FW+x-X0]+1;
      for (let j=0;j<8;j++){
        const ox=NBX[j], oy=NBY[j], nx=x+ox, ny=y+oy; if (nx<X0||ny<Y0||nx>=X1||ny>=Y1) continue;
        const i=(ny-Y0)*FW+nx-X0; if (D[i]>=0) continue;
        const k=ny*TW+nx; if (!openXY(k,nx,ny)) continue;
        if (ox && oy && !(openXY(y*TW+nx,nx,y) && openXY(ny*TW+x,x,ny))) continue;   // (no cutting a corner)
        D[i]=d; queue[tail++]=k;
      }
    }
  };
  flood();
  // a capital on a neck of land (sea either side of its walls) leaves its gate and the rest of the kingdom
  // apart: then, and only for ground the first round could not reach, people pass through the castle
  // (its back gate), rather than a smith or a builder being cut off from half the town
  through=true;
  const from=tail, q=n.capPlot, cx0=((q%PW)*8/2|0)-1, cy0=(((q/PW)|0)*8/2|0)-1;
  for (let ty=cy0;ty<=cy0+10;ty++) for (let tx=cx0;tx<=cx0+10;tx++){   // (the wall tiles with ground the first round reached beside them)
    const k=ty*TW+tx, i=f.idx(k); if (i<0 || f.d[i]>=0 || !wall(k) || !mine(k)) continue;
    let best=-1;
    for (let $i=0, $L=NB; $i<$L.length; $i++){ const $e=$L[$i], ox=$e[0], oy=$e[1]; const j=f.idx((ty+oy)*TW+tx+ox); if (j>=0 && f.d[j]>=0 && (best<0 || f.d[j]<best) && (!ox || !oy || (f.at(ty*TW+tx+ox)>=0 && f.at((ty+oy)*TW+tx)>=0))) best=f.d[j]; }
    if (best>=0){ f.d[i]=best+1; queue[tail++]=k; }
  }
  flood();
  // (only a real stretch of the kingdom cut off by the castle is worth it: a few stray tiles beside the walls are not, and nobody crosses the castle for them)
  let beyond=0; for (let i=from;i<tail;i++) if (!wall(queue[i])) beyond++;
  if (beyond<30) for (let i=from;i<tail;i++) f.d[f.idx(queue[i])]=-1;
}
/** The tiles from t down the field to the gate, or null if the field doesn't reach t. */
/* (since v185 the two ways down are written into two lists of tiles kept for the purpose, and the walk's points worked out one at a time as they
   are looked at: lists of tiles, a map, and a pair for every point made at every walk planned before) */
let DA=new Int32Array(1024), DB=new Int32Array(1024);
/** The way down the walking field from tile t to the gate, a tile a step (each step one lower), into DA (`b` false) or DB: how many tiles,
    -1 if the field does not reach t or the way breaks off. */
function descent(f: Field, t: number, b: boolean){
  const top=f.at(t); if (top<0) return -1;
  let out=b ? DB : DA; if (out.length<top+1){ out=new Int32Array(Math.max(top+1,out.length*2)); if (b) DB=out; else DA=out; }
  let n=0; out[n++]=t;
  for (let d=top; d>0; d--){
    const x=t%TW, y=(t/TW)|0; let next=-1;
    for (let e=0;e<8;e++){ const ox=NBX[e], oy=NBY[e], k=(y+oy)*TW+x+ox; if (f.at(k)===d-1 && (!ox || !oy || (f.at(y*TW+x+ox)>=0 && f.at((y+oy)*TW+x)>=0))){ next=k; break; } }
    if (next<0) return -1;
    t=next; out[n++]=t;
  }
  return n;
}
/** Plans h's walk to (tx,ty) over the walking field: from where he stands down to the gate and out
    to the goal, the two ways joined where they meet, and pulled straight wherever the line is clear.
    False if the field doesn't reach one end. */
function routeField(h: Human, tx: number, ty: number){
  const n=W.nations[h.o], f=walkOf(n).f, o=h.o;
  const la=descent(f,tileOf(h.x,h.y),false); if (la<0) return false;
  const lb=descent(f,tileOf(tx,ty),true); if (lb<0) return false;
  const A=DA, B=DB, top=f.at(B[0]);
  // where the ways meet: the first of A's tiles on B's (B's tile k is the one k steps down, a step lower each: where a tile of A could be on it)
  let i=0, j=lb-1; for (;i<la;i++){ const k=top-f.at(A[i]); if (k>=0 && k<lb && B[k]===A[i]){ j=k; break; } }
  // the points: A's tiles up to the meeting, B's back up from below it, and the goal
  const ea=Math.min(i,la-1), np=ea+1+j+1;
  const q=n.capPlot, ox=(q%PW)*8, oy=((q/PW)|0)*8, castle=n.capTile>=0;
  const way: number[]=[]; let ax=h.x, ay=h.y, has=false, lx=0, ly=0;
  for (let m=0;m<np;m++){
    let px: number, py: number;
    if (m<=ea){ const t=A[m]; px=(t%TW)*2+1; py=((t/TW)|0)*2+1; }
    else if (m<np-1){ const t=B[j-(m-ea)]; px=(t%TW)*2+1; py=((t/TW)|0)*2+1; }
    else { px=tx; py=ty; }
    if (has && !(safeWalk(o,ax,ay,px,py) && !(castle && crossesCastle(ox,oy,ax,ay,px,py)))){ way.push(lx,ly); ax=lx; ay=ly; }
    has=true; lx=px; ly=py;
  }
  h.path=way; h.tx=tx; h.ty=ty;
  return true;
}
/** Can people of kingdom o rest in plot q: a house of theirs, standing and lived in? */
const restsIn = (q: number, o: number) => q>=0 && pType[q]===B_HOUSE && pOwner[q]===o && pBurn[q]<=0 && !pAband[q];
const room = (q: number) => HOUSE_BEDS[pTier[q]]-pIn[q];
/** No longer resting (or on the way to): his place in the house is free. */
function unrest(h: Human){ if (h.rest>=0){ if (pIn[h.rest]>0) pIn[h.rest]--; h.rest=-1; } }   // (never below 0: a house that changed hands starts empty)
/** Kingdom n's houses people can rest in and walk to, as [plot, door x, door y, ...]: worked out once a tick (who is in them is looked at live). */
const homes=new Map<number, { at: number; list: number[]; off: number[]; ver: number; nb: number }>();
function homesCache(n: Nation){
  let c=homes.get(n.id);
  if (c && W.tickN>=c.at && W.tickN-c.at<BOOK && c.ver===landVer[n.id] && c.nb===n.blds.length) return c;   // (worked out every BOOK ticks, or when its land or buildings change: since v112)
  if (!c){ c={ at:-1, list:[], off:[], ver:-1, nb:-1 }; homes.set(n.id,c); }
  const list=c.list, off=c.off; c.at=W.tickN; c.ver=landVer[n.id]; c.nb=n.blds.length;
  const f=walkOf(n).f;
  let nl=0, no=0;   // (the lists written over in place, their length set at the end: emptied first, they were made anew; since v185)
  for (let $i=0, $L=n.blds; $i<$L.length; $i++){ const q=$L[$i];
    if (!restsIn(q,n.id)) continue;
    const x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5;   // (its door: frontOf, without the pair)
    if (f.at(tileOf(x,y))<0){ off[no++]=q; off[no++]=x; off[no++]=y; } else { list[nl++]=q; list[nl++]=x; list[nl++]=y; }   // (a door the walking field doesn't reach: only for those cut off from the capital with it)
  }
  list.length=nl; off.length=no;
  return c;
}
const homesOf = (n: Nation) => homesCache(n).list;
/** Is kingdom o's siege battle on: its capital besieged and no field army of its own left by it? Then its militia come out. */
export const siegeBattle = (o: number) => !!W.siege[o] && !defendersNear(o);
/** Militiaman h goes into the castle: at its gate already, in he goes (out of sight); else he walks there. False with no castle. */
function goKeep(h: Human){
  const n=W.nations[h.o]; if (n.capTile<0) return false;
  const x=doorX(n), y=doorY(n);
  if ((x-h.x)**2+(y-h.y)**2<2){ release(h); h.x=x; h.y=y; h.tx=x; h.ty=y; h.path=[]; h.task=TASK_KEEP; h.wait=lookAgain(); return true; }
  release(h); h.tx=x; h.ty=y; h.task=TASK_KEEP_GO; h.wait=0;
  if (route(h,true) || routeField(h,x,y)) return true;
  h.task=TASK_ROAM; h.path=[]; return false;
}
/** Villager h goes home to rest: into house `at` if he stands at its door and there is room,
    else the nearest house with room. False if there is none (or no way there). */
const NEAR_D=new Float64Array(4), NEAR_Q=new Int32Array(4);
function goRest(h: Human, at=-1){
  const n=W.nations[h.o];
  if (restsIn(at,h.o) && room(at)>0){ const x=frontX(at), y=frontY(at); if ((x-h.x)**2+(y-h.y)**2<1){ h.rest=at; pIn[at]++; h.x=x; h.y=y; h.tx=x; h.ty=y; h.task=TASK_REST; h.wait=lookAgain(); return true; } }   // already at its door
  // the nearest houses with room, nearest first (the four nearest): the first he can walk to. One standing where the walking field doesn't
  // reach (ground of his kingdom cut off from its capital) looks at the houses there too, and only goes by a straight way: the field's way
  // can't start from where he stands (since v164: before, he tried and failed at every house every few seconds, for good)
  const c=homesCache(n), cut=walkOf(n).f.at(tileOf(h.x,h.y))<0;
  const nd=NEAR_D, nq=NEAR_Q; let k=0;   // (the four nearest, distance and house, nearest first; since v183 in two arrays of four, no pairs made)
  for (let pass=0;pass<(cut ? 2 : 1);pass++){ const H=pass ? c.off : c.list; for (let i=0;i<H.length;i+=3){
    const q=H[i]; if (room(q)<=0) continue;
    const d=(H[i+1]-h.x)**2+(H[i+2]-h.y)**2;
    if (k<4 || d<nd[3] || (d===nd[3] && q<nq[3])){   // (put in its place: since v182, the four sorted afresh every time before)
      let j=k<4 ? k : 3; while (j>0 && (nd[j-1]>d || (nd[j-1]===d && nq[j-1]>q))){ nd[j]=nd[j-1]; nq[j]=nq[j-1]; j--; }
      nd[j]=d; nq[j]=q; if (k<4) k++;
    }
  } }
  for (let i=0;i<k;i++){ const d=nd[i], q=nq[i];   // (planning a walk never looks for a home: the four stay as they are)
    const x=frontX(q), y=frontY(q);
    h.rest=q; pIn[q]++; h.tx=x; h.ty=y; h.wait=0;
    if (d<1){ h.x=x; h.y=y; h.task=TASK_REST; h.wait=lookAgain(); return true; }   // already there
    h.task=TASK_REST_GO;
    if (route(h,true) || (!cut && routeField(h,x,y))) return true;
    unrest(h); h.task=TASK_ROAM; h.path=[];
  }
  return false;
}
/** A new person of kingdom n standing at (x,y), with nothing to do yet. */
/* ---------- villagers asleep: numbers, not people (since v112) ----------
   A villager resting at home with nothing to do falls asleep: he leaves the map's people and is counted in his house instead (pSleep, with
   his kingdom in pSleepO; his bed stays taken, in pIn). Most of a kingdom's people at any time are asleep, so most of them now cost nothing
   a tick. He wakes, a villager at its door again, whenever he is wanted: recruited, hired for a trade, to build a house, or when his house
   is lost (burnt, run down, taken); one wanted for the castle's garrison goes straight from his bed. The counts (people, villagers, taxpayers)
   take the sleepers in. */
/** The rule itself (on in the game). The tests that follow single villagers about their day turn it off. */
export const sleepRule = { on: true };
function canSleep(h: Human){
  return sleepRule.on && h.kind===H_VILLAGER && h.task===TASK_REST && h.hp>0 && !h.beggar && !h.gar && h.work<0 && h.home<0 && h.housed && h.brave<0 && W.nations[h.o].alive && restsIn(h.rest,h.o);
}
function fallAsleep(h: Human){   // (the caller takes him off W.humans)
  const q=h.rest; if (!pSleep[q]){ const f=listed(); if (!f[q]){ f[q]=1; W.sleepQ.push(q); } }   // (a house still listed, emptied and slept in again, is not listed twice: since v187)
  pSleep[q]++; pSleepO[q]=h.o; W.nations[h.o].sleepers++;
  if (sleepIdxQ===W.sleepQ && sleepIdxVer===sleepVer) (sleepIdx[h.o] ??= []).push(q);   // (the index of them by kingdom kept up to date)
}
function wakeAt(q: number){
  const n=W.nations[pSleepO[q]], x=frontX(q), y=frontY(q), h=makeHuman(n,H_VILLAGER,x,y);
  h.housed=true; h.rest=q; h.task=TASK_REST; h.wait=lookAgain();
  pSleep[q]--; n.sleepers--; W.humans.push(h);
  return h;
}
/* The houses with sleepers by kingdom (since v152): W.sleepQ sorted out by kingdom once a tick, when first wanted, and kept up to date as people
   fall asleep in that tick. A kingdom's list may hold houses no longer its or emptied (the caller looks again); never misses one. Before, every
   call looked through the sleeping houses of every kingdom. */
let sleepIdx: number[][]=[], sleepIdxQ: number[] | null=null, sleepIdxVer=-1;
let sleepVer=0;   // (W.sleepQ looked through again, in place, by checkSleepers: since v185, a new list each time before, which its identity told)
const sleepCnt=new Int32Array(256);   // (by kingdom: pSleepO is a byte)
/* (since v180 kept until W.sleepQ is replaced, every BOOK ticks, rather than made again every tick: its one user, wakeNear, takes the nearest
   house, ties by plot, so houses listed twice or no longer slept in change nothing) */
function sleepHouses(o: number): number[] {
  if (sleepIdxQ!==W.sleepQ || sleepIdxVer!==sleepVer){
    sleepIdxQ=W.sleepQ; sleepIdxVer=sleepVer;
    // (each kingdom's list written over in place, its length set at the end: emptied first, they were made anew; since v185)
    const cnt=sleepCnt; cnt.fill(0);
    for (let $i=0, $L=W.sleepQ; $i<$L.length; $i++){ const q=$L[$i]; const o=pSleepO[q], a=sleepIdx[o] ??= []; a[cnt[o]++]=q; }
    for (let o=0;o<sleepIdx.length;o++){ const a=sleepIdx[o]; if (a) a.length=cnt[o]; }
  }
  return sleepIdx[o] ?? [];
}
let WCS=new Int32Array(256), WDS=new Float64Array(256);
/** Up to k of kingdom n's sleepers wake, those in the houses nearest (x,y) first (ties by plot). */
export function wakeNear(n: Nation, k: number, x: number, y: number): Human[] {
  const out: Human[]=[]; if (k<=0 || n.sleepers<=0) return out;
  const qs=sleepHouses(n.id);
  // (the houses and their distances in lists kept for the purpose: since v185, two new lists and a pair for every house each time before)
  if (WCS.length<qs.length){ WCS=new Int32Array(qs.length*2); WDS=new Float64Array(qs.length*2); }
  const cs=WCS, ds=WDS; let nc=0;
  for (let $i=0, $L=qs; $i<$L.length; $i++){ const q=$L[$i]; if (!pSleep[q] || pSleepO[q]!==n.id) continue; const fx=(q%PW)*8+4, fy=((q/PW)|0)*8+7.5; cs[nc]=q; ds[nc]=(fx-x)**2+(fy-y)**2; nc++; }
  // (the nearest house picked out at a time, ties by plot, the order a sort gives: since v164, the whole list sorted before, a distance at every comparison)
  while (out.length<k){
    let b=-1; for (let i=0;i<nc;i++) if (pSleep[cs[i]] && (b<0 || ds[i]<ds[b] || (ds[i]===ds[b] && cs[i]<cs[b]))) b=i;
    if (b<0) break;
    const q=cs[b]; while (pSleep[q] && out.length<k) out.push(wakeAt(q));
  }
  return out;
}
/** Every sleeper of kingdom o wakes (its kingdom falls to another: they change hands as people). */
export function wakeAll(o: number){ for (let $i=0, $L=W.sleepQ; $i<$L.length; $i++) { const q=$L[$i]; if (pSleepO[q]===o) while (pSleep[q]) wakeAt(q); } }
/** A sleeper of kingdom n's goes into its castle's garrison, straight from his bed. False if it has none. */
export function takeSleeper(n: Nation){
  for (let $i=0, $L=W.sleepQ; $i<$L.length; $i++){ const q=$L[$i]; if (!pSleep[q] || pSleepO[q]!==n.id) continue; pSleep[q]--; if (pIn[q]>0) pIn[q]--; n.sleepers--; return true; }
  return false;
}
/** Every BOOK ticks: the houses with sleepers looked at. A house lost (burnt, run down, taken, gone) wakes them (they go elsewhere, or die on
    the enemy's ground); a fallen kingdom's are gone. The counts are made exact again. */
/* The houses in W.sleepQ, marked (since v187): a house emptied and slept in again before the list is next looked through keeps its place in it,
   rather than being listed again at its end. Its first place was the one that counted before (every look at the list takes the first), so the
   order is the same; and the look every BOOK ticks needs no set of the houses seen. */
let LISTED=new Uint8Array(0), listedQ: number[] | null=null;
function listed(){
  if (listedQ!==W.sleepQ || LISTED.length!==NP){   // (a new match: a new list)
    listedQ=W.sleepQ; if (LISTED.length!==NP) LISTED=new Uint8Array(NP); else LISTED.fill(0);
    for (let i=0;i<listedQ.length;i++) LISTED[listedQ[i]]=1;
  }
  return LISTED;
}
function checkSleepers(){
  const N=W.nations; for (let $i=0, $L=N; $i<$L.length; $i++) { const n=$L[$i]; n.sleepers=0; }
  const Q=W.sleepQ, f=listed();
  let j=0;   // (the houses kept, written over the list in place, in order: since v185, a new list each time before)
  for (let i=0;i<Q.length;i++){
    const q=Q[i];
    if (!pSleep[q]){ f[q]=0; continue; }
    const o=pSleepO[q], n=N[o];
    if (!n?.alive){ pIn[q]=Math.max(0,pIn[q]-pSleep[q]); pSleep[q]=0; f[q]=0; continue; }
    if (!restsIn(q,o)){ n.sleepers+=pSleep[q]; while (pSleep[q]) wakeAt(q); f[q]=0; continue; }
    n.sleepers+=pSleep[q]; Q[j++]=q;
  }
  Q.length=j; sleepVer++;
}
export function makeHuman(n: Nation, kind: number, x: number, y: number): Human {
  // (the fields every pass over the people reads come first, together at the front of the object: since v182; the same values)
  return { id:++W.humanSeq, idg:0, led:0, o:n.id, kind, task:TASK_ROAM, hp:kind===H_SOLDIER?SOLDIER_HP[1]:VILLAGER_HP, war:-1, work:-1, gar:false, home:-1, base:-1, elite:0,
    militia:false, beggar:false, housed:false, rest:-1, tier:kind===H_SOLDIER?1:0, arch:false, x, y, wait:0, pad:false, homeless:0, fix:-1, post:-1,
    to:0, tx:x, ty:y, path:[], sp:(kind===H_SOLDIER?4:3)+W.prand()*2, site:-1, duel:-1,
    by:0, boat:-1, foe:-1, aim:-1, cool:0, slot:0, brave:-1, fury:false, calm:0, lead:0, fk:-1, line:-1, fx:x, fy:y,
    load:0, make:0, dest:-1, venom:undefined };   // (every field from the start, venom too: one shape for everyone, since v182)
}
/** Where kingdom n's newcomer comes out: a new villager is the offspring of a village house, out of the door of one of its houses picked at random
    (a lived-in one: not run down, not burning, not on ground the enemy holds); with none, out of the castle's gate. A militiaman raised in a
    siege comes out of the castle's gate, into the fight. */
function birthplace(n: Nation, militia: boolean): [number, number] {
  if (!militia){
    // (counted, then the one drawn found by its place among them: since v187, a list of them made at every birth)
    const B=n.blds; let k=0; for (let i=0;i<B.length;i++){ const q=B[i]; if (restsIn(q,n.id) && !occ[pCenter[q]]) k++; }
    if (k){ let j=(W.prand()*k)|0; for (let i=0;i<B.length;i++){ const q=B[i]; if (restsIn(q,n.id) && !occ[pCenter[q]] && j--===0) return frontOf(q); } }
  }
  return doorOf(n);
}
/** A newcomer of n's: a villager, who (since v98) is called up at once if the kingdom wants more under arms and a barracks has room for him,
    and otherwise sets off to build himself a hovel on a free plot (whether or not the kingdom is short of beds: its housing grows with its
    people; the builders guild's stone houses and manors are what make more room in the same plots). With no plot free he goes about as
    any villager does. */
function spawnHuman(n: Nation, kind: number, militia=false, mine?: Human[]){
  const [x,y]=birthplace(n,militia);
  const h=makeHuman(n,kind,x,y);
  if (militia){ h.militia=true; h.hp=MILITIA_HP; h.sp-=SPEED_UP[T_SOLDIER]-SPEED_UP[T_MILITIA]; }
  W.humans.push(h);
  if (housing[n.id]) housing[n.id].people++;   // counts himself before deciding whether he needs a home
  if (kind===H_VILLAGER && !militia && mine){
    if (recruitNow(n,h,mine)) return;
    if (reviveHouse(n,h)){ h.wait=0; return; }   // an empty house first
    if (needsHome(n) && roomForHome(n) && goBuildHome(h)){ h.wait=0; return; }   // else a house of his own, while there are fewer houses than people
  }
  think(h); h.wait=0;
}
/* ---------- who a recruit goes to: the most elite place first (since v141) ----------
   A villager is worth most where he becomes the best soldier: an elite barracks first, the strongest elite first (its hit points times its
   blows and arrows); then an ordinary barracks with armour waiting on its racks, the best armour first; then the rest. Ties: the nearest. */
const eliteWorth = (q: number) => { const E=ELITES[pElite[q]]; return E ? 1e6+E.hp*(E.blow+E.arrow) : 0; };
const kitOf = (u: Unit) => u.stored[3]>0 ? 3 : u.stored[2]>0 ? 2 : u.stored[1]>0 ? 1 : 0;
/** Does the kingdom want newcomer h under arms now (its soldier share not met, gold for wages, room in a barracks)? Then he walks to the
    barracks with room that ranks first (above), the nearest of those, to train. */
function recruitNow(n: Nation, h: Human, mine: Human[]){
  if (n.gold<0 || Math.round(n.soldierShare*(mine.length+n.sleepers+1))-armed(mine)<=0) return false;
  // (the places looked through in the lists eliteRoomIn and roomIn fill, with no maps, pairs or lists made: since v185)
  let bq=-1, bu: Unit | undefined, bd=Infinity, bw=-1;
  const ne=eliteRoomIn(n,mine);
  for (let j=0;j<ne;j++){ const q=EQ[j], k=EK[j]; if (k<=0) continue; const w=eliteWorth(q), x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5, d=(x-h.x)**2+(y-h.y)**2; if (w>bw || (w===bw && d<bd)){ bw=w; bd=d; bq=q; } }   // (an elite place first)
  if (bq<0){ const nr=roomIn(n,mine); for (let j=0;j<nr;j++){ const u=RU[j], k=RK[j]; if (k<=0) continue; const w=kitOf(u), d=(u.x-h.x)**2+(u.y-h.y)**2; if (w>bw || (w===bw && d<bd)){ bw=w; bd=d; bu=u; } } }
  if (bq>=0) return sendToTrain(h,bq,T_SOLDIER);
  return !!bu && sendToTrain(h,nearestPlain(bu,h.x,h.y),T_SOLDIER);
}

/** Sends h to plot b (a barracks, or the castle for militia) to come out as `to` (T_*). A soldier who
    can't get there without leaving the kingdom or climbing the castle stays where he is (returns false). */
function sendToTrain(h: Human, b: number, to: number){
  const n=W.nations[h.o], cas=pType[b]===B_CASTLE, x=cas ? doorX(n) : frontX(b), y=cas ? doorY(n) : frontY(b), wasTask=h.task, wasTx=h.tx, wasTy=h.ty, wasWait=h.wait, path=h.path;   // (one by one: a list of them, of doubles, gave the task back boxed)
  h.task=TASK_TO_TRAIN; h.tx=x; h.ty=y;
  const picky=h.kind===H_SOLDIER && !h.militia;   // (militia go the way villagers do)
  if (!(route(h,true) || routeField(h,x,y))){   // (round the walls by the way that is clear, else by the walking field; only then, for a villager, across them)
    if (picky){ h.task=wasTask; h.tx=wasTx; h.ty=wasTy; h.wait=wasWait; h.path=path; return false; }   // a soldier out on patrol can wait for a better moment
    route(h);
  }
  release(h); h.post=-1; h.site=b; h.to=to; h.wait=0;
  return true;
}
/** Back out into the world: soldiers resume their patrol, villagers pause a moment and think. */
export { think };
export function backToRoam(h: Human){
  release(h); h.task=TASK_ROAM; h.path=[]; h.site=-1;
  if (h.kind===H_SOLDIER){ roamTarget(h); h.wait=0; }
  else { h.tx=h.x; h.ty=h.y; h.wait=(0.3+W.prand()*0.7)/TICK; }
}

// nearest candidates first, ties by id, so every client picks the same people
function nearest(list: Human[], cx: number, cy: number){
  return list.sort((a,b)=>((a.x-cx)**2+(a.y-cy)**2)-((b.x-cx)**2+(b.y-cy)**2) || a.id-b.id);
}

/** Under arms: soldiers and militia, counting those on their way to switch as what they will be. */
const armed = (mine: Human[]) => { let k=0; for (let i=0;i<mine.length;i++){ const h=mine[i]; k += switching(h) ? +(h.to!==T_VILLAGER) : +(h.kind===H_SOLDIER); } return k; };
/* (since v185 the free places are counted into lists kept for the purpose, by index, rather than into a new map every time, with a new list of
   each barracks' plots made to see if it had any to train in: the people's lists looked through by index, as a loop over them in these long
   functions made garbage at every man) */
/** Has barracks u an ordinary plot (where its spearmen and archers train) on ground nobody occupies? */
const hasPlain = (u: Unit) => { const P=u.plots; for (let i=0;i<P.length;i++){ const k=P[i]; if (!pElite[k] && !occ[pCenter[k]]) return true; } return false; };
/** The ordinary plot of u (as hasPlain) whose front is nearest (x,y), ties by plot: nearestPlot of those plots. */
function nearestPlain(u: Unit, x: number, y: number){
  let best=-1, bd=Infinity; const P=u.plots;
  for (let i=0;i<P.length;i++){ const q=P[i]; if (pElite[q] || occ[pCenter[q]]) continue; const fx=(q%PW)*8+4, fy=((q/PW)|0)*8+7.5, d=(fx-x)**2+(fy-y)**2; if (d<bd || (d===bd && q<best)){ bd=d; best=q; } }
  return best;
}
/** Free places in each of n's barracks that has an ordinary plot to train in: its room, less its soldiers and those on their way to train
    there. (Counted from the soldiers themselves: the barracks are only told who is theirs later in the tick.) Left in RU (the barracks, in the
    order of n's) and RK (the places: below 0 if it has too many); how many. */
const RU: Unit[]=[]; let RK=new Int32Array(64);
function roomIn(n: Nation, mine: Human[]): number {
  const U=units[n.id]; let nr=0;
  if (U) for (let j=0;j<U.length;j++){ const u=U[j]; if (!hasPlain(u)) continue; if (nr>=RK.length){ const g=new Int32Array(RK.length*2); g.set(RK); RK=g; } RU[nr]=u; RK[nr]=u.cap-u.eliteCap; nr++; }   // (the ordinary places: an elite barracks' are its own, eliteRoomIn; a barracks the enemy occupies takes nobody)
  if (!nr) return 0;
  for (let i=0;i<mine.length;i++){
    const h=mine[i], q = h.kind===H_SOLDIER && !h.militia && h.base>=0 ? h.base : switching(h) && h.to===T_SOLDIER ? h.site : -1;
    if (q<0 || pElite[q]) continue;
    const u=unitAt(q); if (!u) continue;
    const j=roomIdx(u,nr); if (j>=0) RK[j]--;
  }
  return nr;
}
/** Barracks u's place in RU (of the first nr), or -1. */
const roomIdx = (u: Unit, nr: number) => { for (let j=0;j<nr;j++) if (RU[j]===u) return j; return -1; };
/** Free places at each of n's elite barracks, by plot: left in EQ (the plots, in the order of n's barracks and their plots) and EK (the
    places); how many plots. A barracks standing goes on training its elite even once the key provinces are lost (since v140): holding them
    is what it takes to build one, not to keep one. */
let EQ=new Int32Array(64), EK=new Int32Array(64), EORD=new Int32Array(64);
function eliteRoomIn(n: Nation, mine: Human[]): number {
  const U=units[n.id]; let ne=0;
  if (U) for (let j=0;j<U.length;j++){ const P=U[j].plots; for (let i=0;i<P.length;i++){ const q=P[i]; if (!pElite[q] || occ[pCenter[q]]) continue; if (ne>=EQ.length){ const a=new Int32Array(EQ.length*2), b=new Int32Array(EQ.length*2); a.set(EQ); b.set(EK); EQ=a; EK=b; EORD=new Int32Array(EQ.length); } EQ[ne]=q; EK[ne]=UNIT_SIZE; ne++; } }
  if (!ne) return 0;
  for (let i=0;i<mine.length;i++){
    const h=mine[i], q = h.kind===H_SOLDIER && h.elite && h.base>=0 ? h.base : switching(h) && h.to===T_SOLDIER ? h.site : -1;
    if (q<0) continue;
    for (let j=0;j<ne;j++) if (EQ[j]===q){ EK[j]--; break; }
  }
  return ne;
}
/** How many elite barracks plots n has on ground nobody occupies (eliteRoomIn's count, without the places). */
function eliteCount(n: Nation){
  const U=units[n.id]; let ne=0;
  if (U) for (let j=0;j<U.length;j++){ const P=U[j].plots; for (let i=0;i<P.length;i++){ const q=P[i]; if (pElite[q] && !occ[pCenter[q]]) ne++; } }
  return ne;
}
/** Not busy: free to be called up or to stand down (balance). */
const freeHand = (h: Human) => !switching(h) && !h.beggar && h.home<0 && h.war<0 && h.work<0;
/** The one of list (not empty) nearest (cx,cy), ties by id: nearest(list,cx,cy)[0], without sorting the list (since v185). */
function nearestOf(list: Human[], cx: number, cy: number): Human {
  let best=list[0], bd=(best.x-cx)**2+(best.y-cy)**2;
  for (let i=1;i<list.length;i++){ const h=list[i], d=(h.x-cx)**2+(h.y-cy)**2; if (d<bd || (d===bd && h.id<best.id)){ bd=d; best=h; } }
  return best;
}
/** True while all n's militia are called up to a front: they fight as they are, and nobody fills the barracks from them. */
const reservesOut = (_n: Nation) => false;   // (militia stay at home: wars are fought by the armies)

/** Moves the kingdom's headcount toward its requested share under arms. Free places in the barracks
    go to militia first, all of them at once to each barracks; then to villagers; once the barracks are
    full (or with no barracks at all), villagers train at the castle as militia. With too many under
    arms, militia stand down first. */
function balance(n: Nation, mine: Human[], barracks: number[]){
  const nr=roomIn(n,mine);   // (the free places by barracks: RU, RK)
  // militia at home (not on guard at a watchtower) take the free places, one walking to each barracks at a time
  const militia=reservesOut(n) ? [] : mine.filter(h => homeMilitia(h) && h.post<0);
  let forMilitia=0;
  if (militia.length){
    // every free place of every barracks gets its militiaman at once, the nearest first
    let left=militia.length;
    const free=militia.filter(h => !switching(h));
    for (let j=0;j<nr;j++){
      const u=RU[j], k=RK[j];
      if (k<=0) continue;
      forMilitia+=Math.min(k,left); left=Math.max(0,left-k);
      for (let i=0;i<k && free.length;i++){
        const pick=nearestOf(free,u.x,u.y);
        free.splice(free.indexOf(pick),1);
        if (sendToTrain(pick,nearestPlain(u,pick.x,pick.y),T_SOLDIER)) RK[j]--;
      }
    }
  }
  let spare=0; for (let j=0;j<nr;j++) spare+=Math.max(0,RK[j]);
  spare=Math.max(0,spare-forMilitia);   // what is left once the militia have their places
  // militia are raised only to defend a besieged capital: once the siege is over, those the barracks have no room for stay round the castle
  // while the kingdom is at war (to fight the next siege), and in peace go back to work
  if (!W.siege[n.id] && !warringNow(n.id) && n.capTile>=0){
    let left=militia.length-forMilitia;
    for (let i=0;i<militia.length;i++){ const h=militia[i]; if (left<=0) break; if (switching(h)) continue; if (sendToTrain(h,n.capPlot,T_VILLAGER)) left--; }
  }
  let diff=Math.round(n.soldierShare*(mine.length+n.sleepers))-armed(mine);
  if (!diff) return;
  if (diff>0 && n.gold<0) return;   // nobody signs up while there is no money for wages
  // first turn back anyone still walking to switch the other way
  for (let i=0;i<mine.length;i++){ const h=mine[i]; if (!diff) return; if (h.task===TASK_TO_TRAIN && (diff>0 ? h.to===T_VILLAGER : h.kind===H_VILLAGER)){ backToRoam(h); diff+=diff>0 ? -1 : 1; } }
  const cq=n.capPlot, gx=(cq%PW)*8+8, gy=((cq/PW)|0)*8+15;   // (doorOf n)
  if (diff>0){
    // sleepers wake for it, those nearest a barracks, as many as the villagers up and about fall short (since v112)
    if (n.sleepers>0 && spare+eliteCount(n)>0){
      let up=0; for (let i=0;i<mine.length;i++){ const h=mine[i]; if (h.kind===H_VILLAGER && freeHand(h)) up++; }
      const b0=barracks.length ? barracks[0] : -1, bx=b0>=0 ? (b0%PW)*8+4 : gx, by=b0>=0 ? ((b0/PW)|0)*8+7.5 : gy;   // (frontOf the first barracks, or the door)
      const woke=wakeNear(n,Math.min(diff,spare+UNIT_SIZE)-up,bx,by); for (let i=0;i<woke.length;i++) mine.push(woke[i]);
    }
    // the elite barracks first, the strongest elite first: a villager each, the nearest, for 30 s of training (they are the army's best)
    const ne=eliteRoomIn(n,mine);
    if (ne){
      // (the plots in the order of their worth, the strongest first, ties by plot: the order the sort of the pairs gave)
      const ord=EORD; for (let j=0;j<ne;j++) ord[j]=j;
      for (let a=1;a<ne;a++){ const v=ord[a], wv=eliteWorth(EQ[v]); let b=a-1; while (b>=0){ const u=ord[b]; if (!((wv-eliteWorth(EQ[u]) || EQ[u]-EQ[v])>0)) break; ord[b+1]=u; b--; } ord[b+1]=v; }
      for (let t=0;t<ne;t++){
        const j=ord[t], q=EQ[j], k=EK[j], x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5;
        for (let i=0;i<k && diff>0;i++){
          let best: Human | undefined, bd=Infinity;
          for (let m=0;m<mine.length;m++){ const h=mine[m]; if (h.kind!==H_VILLAGER || !freeHand(h)) continue; const e=(h.x-x)**2+(h.y-y)**2; if (e<bd || (e===bd && best && h.id<best.id)){ bd=e; best=h; } }
          if (!best || !sendToTrain(best,q,T_SOLDIER)) break;
          diff--;
        }
      }
    }
    if (diff<=0 || spare<=0) return;   // (no room in any barracks: nobody is trained, so nobody need be sorted)
    hireVillagers(n,mine,barracks,nr,diff,spare,gx,gy);
    return;
  }
  shedSoldiers(n,mine,barracks,-diff,gx,gy);
}
/** How far h is from the front of the nearest of the barracks (or from the castle's door (gx,gy), with none), squared. */
function awayFrom(h: Human, barracks: number[], gx: number, gy: number){
  let x=gx, y=gy; if (barracks.length){ const q=nearestPlot(barracks,h.x,h.y); x=(q%PW)*8+4; y=((q/PW)|0)*8+7.5; }
  return (h.x-x)**2+(h.y-y)**2;
}
/** balance, wanting more under arms with room in the barracks: villagers nearest a barracks go into its free places while there are any (a
    barracks with armour waiting first); with the lock on, the professionals after them. (Seldom reached: a function of its own, since v185.) */
function hireVillagers(n: Nation, mine: Human[], barracks: number[], nr: number, diff: number, spare: number, gx: number, gy: number){
  const awayOf=new Map<number, number>();
  const away=(h: Human)=>{ let d=awayOf.get(h.id); if (d===undefined){ d=awayFrom(h,barracks,gx,gy); awayOf.set(h.id,d); } return d; };   // (worked out once a man, not at every comparison of a sort)
  const cands=mine.filter(h => freeHand(h) && h.kind===H_VILLAGER).sort((a,b) => away(a)-away(b) || a.id-b.id);
  for (let $i=0, $L=cands; $i<$L.length; $i++){ const h=$L[$i];
    if (!diff) return;
    let plot=-1;
    if (spare>0){ let bd=Infinity, bw=-1; for (let j=0;j<nr;j++){ const u=RU[j]; if (RK[j]>0){ const w=kitOf(u), q=nearestPlain(u,h.x,h.y), x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5, e=(h.x-x)**2+(h.y-y)**2; if (w>bw || (w===bw && e<bd)){ bw=w; bd=e; plot=q; } } } }
    if (plot<0) break;   // (no room left in any barracks: soldiers are trained only there)
    if (sendToTrain(h,plot,T_SOLDIER)){ const j=roomIdx(unitAt(plot)!,nr); if (j>=0) RK[j]--; spare--; diff--; }
  }
  // the lock is on and the free villagers are used up: the professionals leave their work to train too, while the barracks have room
  if (diff>0 && n.draftAll && spare>0){
    const pros=mine.filter(h => h.kind===H_VILLAGER && !h.beggar && h.work>=0 && !switching(h) && h.war<0).sort((a,b) => away(a)-away(b) || a.id-b.id);
    for (let $i=0, $L=pros; $i<$L.length; $i++){ const h=$L[$i];
      if (diff<=0 || spare<=0) break;
      let plot=-1, bd=Infinity; for (let j=0;j<nr;j++){ const u=RU[j]; if (RK[j]>0){ const q=nearestPlain(u,h.x,h.y), x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5, e=(h.x-x)**2+(h.y-y)**2; if (e<bd){ bd=e; plot=q; } } }
      if (plot<0) break;
      h.work=-1; h.load=0; h.make=0; h.dest=-1; setFix(h,-1);
      if (sendToTrain(h,plot,T_SOLDIER)){ const j=roomIdx(unitAt(plot)!,nr); if (j>=0) RK[j]--; spare--; diff--; }
    }
  }
}
/** balance, with too many under arms (`diff` of them): militia go back to work first (at the castle), then the levy (at a barracks), the
    least armoured first; the professionals last (since v162). */
function shedSoldiers(n: Nation, mine: Human[], barracks: number[], diff: number, gx: number, gy: number){
  const awayOf=new Map<number, number>();
  const away=(h: Human)=>{ let d=awayOf.get(h.id); if (d===undefined){ d=awayFrom(h,barracks,gx,gy); awayOf.set(h.id,d); } return d; };
  const cands=mine.filter(h => freeHand(h) && h.kind===H_SOLDIER).sort((a,b)=>(+b.militia - +a.militia) || (+(a.elite>0) - +(b.elite>0)) || a.tier-b.tier || away(a)-away(b) || a.id-b.id);
  for (let $i=0, $L=cands; $i<$L.length; $i++){ const h=$L[$i]; if (!diff) return; if (h.militia || !barracks.length ? n.capTile>=0 && sendToTrain(h,n.capPlot,T_VILLAGER) : sendToTrain(h,nearestPlot(barracks,h.x,h.y),T_VILLAGER)) diff--; }
}
/** Trained soldiers at home with no place in a barracks (theirs fell, or shrank) serve on as militia. */
function demote(soldiers: Human[]){
  for (let $i=0, $L=soldiers; $i<$L.length; $i++){ const h=$L[$i];
    if (h.kind!==H_SOLDIER || h.gar || h.militia || h.base>=0 || h.war>=0 || h.hp<=0 || switching(h)) continue;
    h.militia=true; h.tier=1; h.pad=false; h.elite=0; h.arch=false; h.sp-=SPEED_UP[T_SOLDIER]-SPEED_UP[T_MILITIA]; h.hp=Math.min(h.hp,maxHp(h));   // (his armour is lost with his barracks; an elite with no elite barracks left is a militiaman)
  }
}

const roomAt=new Map<number, [number, boolean]>();
export const resetRooms = () => roomAt.clear();
/** Has kingdom n a plot a house could be built on? (looked at every 5 seconds) */
function roomForHome(n: Nation){
  const c=roomAt.get(n.id);
  if (c && W.tickN>=c[0] && W.tickN-c[0]<50) return c[1];
  let ok=false; for (let $i=0, $L=n.plots; $i<$L.length; $i++) { const q=$L[$i]; if (!plotProblem(n,q)){ ok=true; break; } }
  roomAt.set(n.id,[W.tickN,ok]);
  return ok;
}
/** Hands out the houses, longest-standing people first, turns long-homeless villagers into beggars,
    and lets beggars homeless for 90 seconds die of want. */
const BY_ID: Human[]=[];   // (house's people by id, when they come out of order: a list kept for the purpose, since v185)
function house(n: Nation, mine: Human[]){
  let free=n.beds-n.sleepers;   // (the sleepers' beds are taken)
  let sorted=true; for (let i=1;i<mine.length;i++) if (mine[i].id<mine[i-1].id){ sorted=false; break; }
  // (by id, the longest-standing first: mine nearly always is in that order already, so it is sorted only when not, a copy of it in BY_ID)
  let L=mine, m=0;
  if (!sorted){ m=mine.length; L=BY_ID; for (let i=0;i<m;i++) L[i]=mine[i]; sortById(L,m); }
  for (let i=0; i<(sorted ? mine.length : m); i++){
    const h=L[i];
    h.housed = free>0; if (h.housed) free--;
    if (h.housed){
      h.homeless=0;
      if (h.beggar){ h.beggar=false; h.sp=3+W.prand()*2; think(h); }   // a home at last: back to work
    } else if (h.kind===H_VILLAGER){
      h.homeless+=BOOK;
      // Beggars are for a kingdom too crammed to build in. A villager on his way to build himself a home, or building it, is never turned beggar (in a big
      // kingdom the walk alone takes more than a minute), nor one between jobs while the kingdom has room for a house: he is on his way to one. (Not for ever.)
      const onRoute=h.home>=0 && (h.task===TASK_HOME_GO || h.task===TASK_HOME_BUILD);
      const spared=onRoute || (h.homeless<BEG_TICKS*10 && roomForHome(n));
      if (!h.beggar && h.homeless>=BEG_TICKS && !spared){
        // a minute without a roof and nowhere to build one: he gives up work, drops what he carries, and begs
        release(h); h.beggar=true; h.sp=1; h.task=TASK_ROAM; h.path=[]; roamTarget(h);
      } else if (h.beggar && h.homeless>=STARVE_TICKS) h.hp=0;   // half a minute more, and he dies where he stands
    }
  }
}

/** Houses beyond what the people need stand empty after a while, the outermost first; as the
    kingdom grows again, the innermost empty ones are lived in first. */
let AWAY=new Float64Array(0);   // (a house's distance by plot, for the sort below: grown to the map's plots)
let HOUSES=new Int32Array(256);   // (the kingdom's houses: a list kept for the purpose, sorted in place, since v185)
function upkeepHouses(n: Nation, people: number){
  const B=n.blds; if (HOUSES.length<B.length) HOUSES=new Int32Array(B.length*2);
  const houses=HOUSES; let nh=0;
  for (let i=0;i<B.length;i++){ const q=B[i]; if (standing(q,B_HOUSE,n.id)) houses[nh++]=q; }
  const c = n.capTile>=0 ? n.capTile : n.lty*TW+n.ltx, cx=c%TW, cy=(c/TW)|0;
  if (AWAY.length<NP) AWAY=new Float64Array(NP);
  const K=AWAY; for (let i=0;i<nh;i++){ const q=houses[i]; K[q]=((pCenter[q]%TW)-cx)**2+(((pCenter[q]/TW)|0)-cy)**2; }   // (each house's distance worked out once: since v180, at every comparison before)
  sortPlotsBy(houses,nh,K);   // innermost first (ties by plot)
  // the innermost houses, one for each person, are lived in; the rest are spare (since v108 by houses, not beds: a bigger house is more
  // room, and the people still keep a house each)
  const lived=Math.min(nh,people);
  const excess=nh-lived;
  let empty=0; for (let i=0;i<nh;i++) if (pAband[houses[i]]) empty++;
  // someone moved in: the innermost empty houses come back to life
  for (let i=0;i<nh;i++){ const q=houses[i]; if (empty<=excess) break; if (pAband[q]){ pAband[q]=0; empty--; on.plotChanged(q); } }
  if (excess>empty){
    n.surplusTicks+=30;
    if (n.surplusTicks>=ABANDON_TICKS)
      for (let i=nh-1;i>=0 && empty<excess;i--){ const q=houses[i]; if (!pAband[q]){ pAband[q]=1; empty++; on.plotChanged(q); } }
  } else n.surplusTicks=0;
  n.abandoned=empty;
}

/* ---------- builders ---------- */
const jitter = (q: number) => 0.8+0.4*((Math.imul(q,2654435761)>>>0)%1000)/1000;   // a fixed wobble per plot
/** True if the house on plot q can still be raised a tier by kingdom n's builders. */
function improvable(n: Nation, q: number){
  if (q<0 || occ[pCenter[q]]) return false;
  if (standing(q,B_HOUSE,n.id)) return pTier[q]<Math.min(n.tier[R_HOUSING],MAX_TIER);
  return false;
}
/** The buildings kingdom n's builders can still raise a tier: its watchtowers and houses short of
    what its research allows. Nothing to pay: the builders guilds are the investment. */
export function improvements(n: Nation){
  const top=Math.min(n.tier[R_HOUSING],MAX_TIER);
  return n.blds.filter(q => improvable(n,q) && (pType[q]===B_TOWER || (top>=2 && !pAband[q])));
}
/** A builder takes the building that costs the kingdom the least time: the walk there and the work
    itself (20 seconds from tier 1 to 2, 40 from 2 to 3). So he raises the lowest buildings first and
    goes for a tier 2 only when the nearest tier 1 is far enough away to cost more time, or none is left. */
/* (since v185 the houses to raise go into lists kept for the purpose, with how long each would take him, and are taken out the nearest first
   one at a time, as the first is mostly the one he takes: a list of them, a list of pairs and the sort of it each time made garbage, the sort's
   comparisons of doubles most of it. The same order: the time, then the plot) */
let IMP_K=new Float64Array(256), IMP_Q=new Int32Array(256);
/** Is house q one of kingdom n's improvements (top: its housing tier, capped)? */
const toImprove = (n: Nation, q: number, top: number) => improvable(n,q) && (pType[q]===B_TOWER || (top>=2 && !pAband[q]));
function goImprove(h: Human){
  const n=W.nations[h.o];
  const f=walkOf(n).f, sp=pace(h)*TICK, top=Math.min(n.tier[R_HOUSING],MAX_TIER), B=n.blds;
  let first=-1; for (let i=0;i<B.length;i++) if (toImprove(n,B[i],top)){ first=i; break; }   // (is there any: improvements(n), without the list)
  if (first<0){ h.task=TASK_ROAM; return false; }   // (nothing to raise: the look at who is on what is skipped; since v182)
  const fx=fixersNow(), base=h.o*NP, hx=h.x, hy=h.y;   // (who mends what: since v183 counted once a tick, a look at everyone each time before)
  if (IMP_K.length<B.length){ IMP_K=new Float64Array(B.length*2); IMP_Q=new Int32Array(B.length*2); }
  const K=IMP_K, Q=IMP_Q; let m=0, odd=false;
  for (let i=first;i<B.length;i++){
    const q=B[i]; if (!toImprove(n,q,top) || fx.get(base+q)>0) continue;
    const k=hypot((q%PW)*8+4-hx,((q/PW)|0)*8+7.5-hy)/sp+FIX_TICKS(pTier[q]);   // (the walk there, frontOf, and the work)
    if (k!==k) odd=true;
    K[m]=k; Q[m]=q; m++;
  }
  if (odd) return goImproveSorted(h,n,f,sp,fx,base);   // (a time that is no number, standing still where he stands: the sort as it was, for its order)
  for (let looked=0; looked<80 && m>0; looked++){
    let bi=0, bk=K[0], q=Q[0];
    for (let i=1;i<m;i++){ const k=K[i]; if (k<bk || (k===bk && Q[i]<q)){ bi=i; bk=k; q=Q[i]; } }
    m--; K[bi]=K[m]; Q[bi]=Q[m];
    const x=(q%PW)*8+4, y=((q/PW)|0)*8+7.5; h.tx=x; h.ty=y; h.task=TASK_FIX_GO;
    // a building he cannot walk to (across the water, behind the enemy's lines) is passed over for the next, not given up on for good
    if (route(h,true) || (f.at(tileOf(x,y))>=0 && routeField(h,x,y))){ setFix(h,q); h.wait=0; return true; }   // (round by the field where the straight way is shut: a coast, a cove)
  }
  h.task=TASK_ROAM;
  return false;
}
/** goImprove as it was before v185: by the sort of them all. */
function goImproveSorted(h: Human, n: Nation, f: { at(t: number): number }, sp: number, fx: Counts, base: number){
  const imp=improvements(n), taken={ has: (q: number) => fx.get(base+q)>0 };
  const near=(q: number)=>hypot(frontX(q)-h.x,frontY(q)-h.y)/sp+FIX_TICKS(pTier[q]);
  const list=imp.filter(q => !taken.has(q)).map(q => [near(q),q] as [number,number]).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  let looked=0;
  for (let $i=0, $L=list; $i<$L.length; $i++){ const $e=$L[$i], q0=$e[1];
    const q=q0|0;   // (a whole number again, not a boxed double: see goBuildHome)
    if (++looked>80) break;
    const x=frontX(q), y=frontY(q); h.tx=x; h.ty=y; h.task=TASK_FIX_GO;
    // a building he cannot walk to (across the water, behind the enemy's lines) is passed over for the next, not given up on for good
    if (route(h,true) || (f.at(tileOf(x,y))>=0 && routeField(h,x,y))){ setFix(h,q); h.wait=0; return true; }   // (round by the field where the straight way is shut: a coast, a cove)
  }
  h.task=TASK_ROAM;
  return false;
}
/** The builder finishes: the building goes up a tier, as good as new. */
function improve(n: Nation, q: number){
  pTier[q]++; pHp[q]=0;
  if (pType[q]===B_HOUSE) n.beds+=HOUSE_BEDS[pTier[q]]-HOUSE_BEDS[pTier[q]-1];
  on.plotChanged(q); on.upgraded(q,n.id,pTier[q]);
}
/** Every builders guild has one builder and every blacksmith one smith. A workshop without its
    worker takes the villager nearest it, straight away when it is new, a while after he fell. */
const workshop = (q: number, id: number) => standing(q,B_GUILD,id) || standing(q,B_SMITHY,id) || standing(q,B_RESEARCH,id) || hospitalStands(q,id);
const slots = (q: number) => pType[q]===B_HOSPITAL ? 2 : pType[q]===B_SMITHY ? [1,2,4][pSpan[q]] ?? 1 : 1;   // a hospital has two doctors; blacksmiths side by side join into one that is only drawn bigger: each plot of it has its own smith
const STAFFED=new Counts();   // (by workshop: since v187, a new Map every look)
function staffGuilds(n: Nation, mine: Human[]){
  const staffed=STAFFED; staffed.clear();
  let filled=0;   // (the places filled, counted on the way: the sum of the counts)
  for (let $i=0, $L=mine; $i<$L.length; $i++){ const h=$L[$i];
    if (h.work<0) continue;
    if (!workshop(h.work,n.id) || h.kind!==H_VILLAGER || h.beggar || staffed.get(h.work)>=slots(h.work)){
      const busy=h.fix>=0 || h.make>0 || h.load>0 || h.home>=0 || isDoctorTask(h.task);
      h.work=-1; h.load=0; h.make=0; h.dest=-1; if (busy) backToRoam(h); continue;   // whatever he carried is lost
    }
    staffed.add(h.work,1); filled++;
  }
  const shops=bldsOfKind(n,K_WORKSHOP);   // (its workshops only: since v180, every building before)
  let wanted=0; for (let $i=0, $L=shops; $i<$L.length; $i++) { const q=$L[$i]; if (workshop(q,n.id)) wanted+=slots(q); }
  if (filled===wanted) return;
  let free: Human[] | null=null;
  for (let $i=0, $L=shops; $i<$L.length; $i++){ const q=$L[$i];
    if (!workshop(q,n.id)) continue;
    let need=slots(q)-staffed.get(q); if (need<=0) continue;
    if (pTimer[q]>1){ pTimer[q]=Math.max(1,pTimer[q]-BOOK); continue; }   // his replacement is on the way (counted down a bookkeeping at a time)
    free ??= mine.filter(h => h.kind===H_VILLAGER && h.work<0 && !h.beggar && !switching(h) && h.brave<0 && h.home<0);
    if (free.length<need && n.sleepers>0){ const x=frontX(q), y=frontY(q); for (let $i=0, $L=wakeNear(n,need-free.length,x,y); $i<$L.length; $i++){ const h=$L[$i]; free.push(h); mine.push(h); } }   // (sleepers wake to take the trade)
    const replaced=pTimer[q]===1; pTimer[q]=0;
    for (;need>0;need--){
      const x=frontX(q), y=frontY(q), h=nearest(free,x,y).shift(); if (!h) return;
      release(h); h.work=q; think(h); h.wait=0;
      on.builderHired(q,n.id,replaced);
    }
  }
}

/* ---------- wages ---------- */
/** With the treasury below zero for 10 seconds, unpaid soldiers start laying down their arms where
    they stand, one every 3 seconds: the least armoured first, those at home before those away.
    A deserter's armour is scrapped, and the kingdom gets 30 gold for each tier of it. */
function payroll(n: Nation, soldiers: Human[]){   // (its soldiers, a castle's garrison among them, skipped)
  if (n.gold>=0){ n.unpaid=0; return; }
  if (++n.unpaid<UNPAID_TICKS || (n.unpaid-UNPAID_TICKS)%DESERT_TICKS) return;
  const home=(h: Human) => owner[tileOf(h.x,h.y)]===h.o ? 0 : 1;
  const h=soldiers.filter(h => h.kind===H_SOLDIER && !h.gar && (!h.militia || h.war>=0) && h.hp>0 && !indoors(h)).sort((a,b) => a.tier-b.tier || home(a)-home(b) || a.id-b.id)[0];
  if (!h) return;
  const tier=h.tier, gold=tier>=2 ? SCRAP_GOLD*tier : 0, f=h.hp/maxHp(h);
  n.gold+=gold;
  release(h); h.sp-=SPEED_UP[h.militia ? T_MILITIA : T_SOLDIER]; h.kind=H_VILLAGER; h.militia=false; h.tier=0; h.pad=false; h.base=-1; h.post=-1; h.site=-1; h.war=-1; h.foe=-1; h.aim=-1; h.slot=0; h.brave=-1; h.calm=0;
  h.hp=Math.max(0.5,VILLAGER_HP*f);
  backToRoam(h);
  on.deserted(n.id,h.x,h.y,tier,gold);
}

/* ---------- blacksmiths ---------- */
/** Pieces of armour kingdom n's smiths are already making, per barracks: [_, padded, tier 2, tier 3]. */
function forging(n: Nation){
  const out=new Map<Unit, number[]>();
  for (let $i=0, $L=W.humans; $i<$L.length; $i++){ const s=$L[$i];
    if (s.o!==n.id || s.make<1) continue;
    const u=unitAt(s.dest); if (!u) continue;
    let p=out.get(u); if (!p){ p=[0,0,0,0]; out.set(u,p); } p[s.make]++;
  }
  return out;
}
/** A smith between jobs: carries on with what he holds, or takes the next piece the barracks want. */
function goForge(h: Human){
  const n=W.nations[h.o];
  if (h.load>=1){    // armour in hand: to the barracks it was made for, or the nearest one left that has a place for it
    let u=unitAt(h.dest);
    if (!u || u.o!==h.o || !takesArmor(u,h.load)){ const U=(units[h.o] ?? []).filter(v => takesArmor(v,h.load)); u=U.sort((a,b)=>((a.x-h.x)**2+(a.y-h.y)**2)-((b.x-h.x)**2+(b.y-h.y)**2) || a.key-b.key)[0]; }
    if (!u){ if ((units[h.o] ?? []).length) { h.load=0; h.make=0; h.dest=-1; } return false; }   // racks full everywhere: the piece is scrapped (no barracks at all: he waits with it)
    if (unitAt(h.dest)!==u) h.dest=nearestPlot(u.plots,h.x,h.y);
    const x=frontX(h.dest), y=frontY(h.dest); h.tx=x; h.ty=y; h.task=TASK_SMITH_DELIVER; walkTo(h,x,y); h.wait=0; return true;
  }
  const price=bestArmor(n)>=2 ? armorPrice() : 0;   // (padded armour, before infantry research, costs nothing)
  if (n.capTile<0 || n.stock[2]<price) return false;
  // the barracks nearest the smithy that still wants armour (racks to fill, or outdated pieces to replace), within his reach, and that he can walk to
  // (one across the water or behind the enemy's lines is passed over): the nearest is made full and up to date before the next (since v133)
  let made: Map<Unit, number[]> | null=null;   // (looked at only when a barracks is in question: since v182)
  const sx=frontX(h.work), sy=frontY(h.work), f=walkOf(n).f;
  let best: Unit | undefined, tier=0, bd=Infinity;
  for (let $i=0, $L=units[h.o] ?? []; $i<$L.length; $i++){ const u=$L[$i];
    const d=(u.x-sx)**2+(u.y-sy)**2; if (d>=bd || !smithReaches(u,sx,sy)) continue;
    const t=armorWanted(n,u,(made ??= forging(n)).get(u) ?? [0,0,0,0]); if (!t) continue;
    const bq=nearestPlot(u.plots,sx,sy), bx=frontX(bq), by=frontY(bq);
    if (f.at(tileOf(bx,by))<0 && !safeWalk(h.o,sx,sy,bx,by)) continue;
    bd=d; best=u; tier=t;
  }
  if (!best) return false;
  // the copper is paid from the stockpile at once, and he starts at his own forge (walking there first if he is away from it): no trip to the castle
  h.make=tier; h.dest=nearestPlot(best.plots,sx,sy); n.stock[2]-=price;
  if (hypot(sx-h.x,sy-h.y)<2){ h.task=TASK_FORGE; h.path=[]; h.wait=FORGE_TICKS; return true; }
  h.tx=sx; h.ty=sy; h.task=TASK_SMITH_BACK; h.wait=0;
  if (!walkTo(h,sx,sy)){ n.stock[2]+=price; h.make=0; h.dest=-1; h.task=TASK_ROAM; return false; }
  return true;
}
/** Plans h's walk to (x,y): the straight way (round the castle) if it is safe, else round by the
    kingdom's walking field. False if there is no safe way (he then walks the straight way anyway). */
function walkTo(h: Human, x: number, y: number){
  if (route(h,true) || routeField(h,x,y)) return true;
  route(h); return false;
}

function step(h: Human){
  const n=W.nations[h.o];
  if (switching(h) && !siteStands(h)){ backToRoam(h); return; }   // the barracks was lost
  if (isDoctorTask(h.task)){ medicStep(h); return; }   // a doctor: waits, runs out, carries, tends
  if (h.task===TASK_INSIDE){
    if (--h.wait<=0){
      const to=h.to, was=h.kind!==H_SOLDIER ? T_VILLAGER : h.militia ? T_MILITIA : T_SOLDIER;
      h.sp+=SPEED_UP[to]-SPEED_UP[was];
      if (to===T_VILLAGER){ const L=was===T_SOLDIER ? armorOf(h) : 0, u=unitAt(h.site); if (L && u) rackArmor(u,L); h.pad=false; h.kind=H_VILLAGER; h.militia=false; h.tier=0; h.base=-1; h.elite=0; h.arch=false; }   // his armour goes back on the racks
      else { h.kind=H_SOLDIER; h.militia=to===T_MILITIA; h.tier=1; h.base=to===T_SOLDIER ? h.site : -1; const e=to===T_SOLDIER ? pElite[h.site] : 0; h.elite=e; if (e) h.arch=ELITES[e].ranged; }   // a new soldier takes the place he trained for (an elite barracks: he is that elite)
      h.to=T_VILLAGER; h.hp=maxHp(h); backToRoam(h); on.roleChanged(h.x,h.y,h.kind);
    }
    return;
  }
  if (h.task===TASK_KEEP || h.task===TASK_KEEP_GO){
    if (h.kind!==H_SOLDIER || h.post>=0 || h.base>=0 || h.war>=0 || siegeBattle(h.o) || W.nations[h.o].capTile<0){ backToRoam(h); return; }   // out of the gate: to the siege battle, to a post or a barracks
    if (h.task===TASK_KEEP) return;   // (inside, waiting)
  }
  if ((h.task===TASK_REST || h.task===TASK_REST_GO) && h.kind===H_SOLDIER && ((h.base<0 && W.nations[h.o].capTile>=0) || W.siege[h.o] || h.post>=0 || h.base>=0 || !h.housed || !restsIn(h.rest,h.o))){ backToRoam(h); return; }   // militia: out, to a siege of their capital or to a post
  if (h.task===TASK_REST){
    if (!restsIn(h.rest,h.o) || !h.housed){ think(h); return; }   // the house is gone or lost, or he has lost his home: out he comes
    if ((h.wait-=h.kind===H_VILLAGER ? BOOK : 1)<=0){ h.wait=lookAgain(); if (needsHome(n) && roomForHome(n)) think(h); }   // houses to build, and room for one? (else he rests on)
    return;
  }
  if (h.task===TASK_REST_GO && !restsIn(h.rest,h.o)){ think(h); return; }
  if (h.kind===H_SOLDIER ? guardStep(h) : alarmStep(h)) return;   // at war: soldiers defend, villagers run or fight
  if ((h.task===TASK_HOME_GO || h.task===TASK_HOME_BUILD) && (pType[h.home]!==B_SITE || owner[pCenter[h.home]]!==h.o)){ think(h); return; }   // the site was lost
  if (h.task===TASK_HOME_BUILD){
    if (--h.wait<=0){ const q=h.home; h.home=-1; finishHouse(q,h.o); resupply(h); }
    return;
  }
  if (h.task===TASK_FORGE){
    if (--h.wait<=0){ h.load=h.make; think(h); }   // the armour is done: off to the barracks with it
    return;
  }
  if ((h.task===TASK_FIX_GO || h.task===TASK_FIX) && !improvable(n,h.fix)){ think(h); return; }   // the house burned, was lost or is done
  if (h.task===TASK_FIX){
    if (--h.wait<=0){ improve(n,h.fix); resupply(h); }
    return;
  }
  if (h.wait>0){ h.wait--; return; }
  const way=h.path.length>0, gx=way?h.path[0]:h.tx, gy=way?h.path[1]:h.ty;
  const dx=gx-h.x, dy=gy-h.y, d=Math.sqrt(dx*dx+dy*dy);
  // on arrival, step exactly onto the spot: every leg was checked from there
  if (d<0.6 && way){ h.x=gx; h.y=gy; h.path.splice(0,2); return; }
  if (d<0.6){
    h.x=gx; h.y=gy;
    if (h.task===TASK_TO_TRAIN){ h.task=TASK_INSIDE; h.wait=h.to===T_SOLDIER && pElite[h.site] ? Math.round(ELITE_TRAIN_TICKS*(PERKS[pElite[h.site]]?.train ?? 1)) : TRAIN_TICKS; return; }   // (an elite takes 30 s to train)
    if (h.task===TASK_HOME_GO){ h.task=TASK_HOME_BUILD; h.wait=BUILD_TICKS; return; }
    if (h.task===TASK_FIX_GO){ h.task=TASK_FIX; h.wait=FIX_TICKS(pTier[h.fix]); return; }
    if (h.task===TASK_SMITH_FETCH){
      h.make=0;   // (no longer used: the job is off)
      think(h); return;
    }
    if (h.task===TASK_SMITH_BACK){ h.task=TASK_FORGE; h.wait=FORGE_TICKS; return; }
    if (h.task===TASK_SMITH_DELIVER){
      const u=standing(h.dest,B_BARRACKS,h.o) ? unitAt(h.dest) : undefined;
      if (u && rackArmor(u,h.load)){ on.forged(h.dest,h.o,h.load); h.load=0; h.make=0; h.dest=-1; }   // on the racks at once (on a free rack, or in place of an outdated piece), so the next job counts it
      else h.dest=-1;   // (no place for it there any more: to another barracks, or scrapped)
      think(h); return;
    }
    if (h.task===TASK_REST_GO){ h.task=TASK_REST; h.wait=lookAgain(); return; }   // home: in he goes
    if (h.task===TASK_KEEP_GO){ h.task=TASK_KEEP; h.path=[]; h.wait=lookAgain(); return; }   // at the castle's gate: in he goes
    think(h); return;
  }
  const sp=pace(h);
  const st=Math.min(d,sp*TICK), nx=h.x+dx/d*st, ny=h.y+dy/d*st;
  if (h.kind===H_VILLAGER){   // a villager never steps onto another kingdom's ground (the border may have moved since his walk was planned): he plans again
    const k=tileOf(nx,ny), o=owner[k];
    if (o!==0 && o!==h.o && ferry[k]!==h.o){ h.path=[]; if (h.beggar) roamTarget(h); else think(h); return; }
  }
  h.x=nx; h.y=ny;
}

/** A man found standing on another kingdom's ground, which is not at war with his: he is set down on the nearest ground of his own, and thinks again.
    Returns true if he was moved. (People should never get there: their walks are checked tile by tile; but ground changes hands under a walker.) */
function shelter(h: Human){
  const t=tileOf(h.x,h.y), o=owner[t];
  // a soldier with no army about him, out on the water or on another's ground (the tail of a column home, left behind): he can't walk his
  // kingdom's ways from there, so he is brought in to his barracks, or the castle (since v106: such men were stranded at sea for good)
  if (h.kind===H_SOLDIER && h.war<0 && h.boat<0 && !h.gar && o!==h.o && ferry[t]!==h.o && (!isLand[t] || (o!==0 && !W.atWar[o*W.M+h.o]))){
    const n=W.nations[h.o], b=h.base>=0 && standing(h.base,B_BARRACKS,h.o) ? h.base : -1;
    if (b>=0 || n.capTile>=0){
      const x=b>=0 ? frontX(b) : doorX(n), y=b>=0 ? frontY(b) : doorY(n);
      h.x=x; h.y=y; h.tx=x; h.ty=y; h.path=[]; h.foe=-1; h.aim=-1; backToRoam(h); return true;
    }
  }
  if (o===0 || o===h.o || ferry[t]===h.o || W.atWar[o*W.M+h.o] || mayStand(h,o)) return false;
  const cx=t%TW, cy=(t/TW)|0;
  for (let r=1;r<=24;r++){
    for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
      if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
      const x=cx+dx, y=cy+dy; if (x<0||y<0||x>=TW||y>=TH) continue;
      const k=y*TW+x; if (owner[k]!==h.o || !isLand[k] || occ[k]) continue;
      h.x=x*2+1; h.y=y*2+1; h.path=[]; h.wait=0; if (h.home>=0){ cancelSite(h.home); h.home=-1; } if (h.kind===H_SOLDIER){ h.foe=-1; h.aim=-1; } else if (h.beggar) roamTarget(h); else think(h);
      return true;
    }
  }
  return false;
}
/** A healed soldier stands up at the hospital door and goes back to his duty (his barracks and army take him again). */
function reviveWounded(h: Human, x: number, y: number){
  h.x=x; h.y=y; h.fx=x; h.fy=y; h.path=[]; h.wait=0; h.war=-1; h.foe=-1; h.aim=-1; h.fk=-1; h.line=-1; h.slot=-1; h.post=-1; h.site=-1; h.duel=-1; h.cool=0; h.lead=0; h.fury=false; h.calm=0;
  h.hp=maxHp(h);
  W.humans.push(h); backToRoam(h);
}
const groups: Human[][]=[];   // each kingdom's people, this tick
const SOLD: Human[][]=[];   // (per kingdom, its soldiers this tick, in the order of the people)
const WORKERS=new IdMap<Human>();
let countNow=true;   // (the next tick counts heads whatever: a new match, or a test that needs the counts)
/** The next tick counts every kingdom's people, soldiers and the rest, rather than waiting its turn. */
export const countHeads = () => { countNow=true; };
let builders=new Int32Array(0), gCount=new Int32Array(0), sCount=new Int32Array(0);
/** The people's part of a tick (sim.ts tickSteps), in parts: it stops (yield) every so many people, after each kingdom's bookkeeping and
    in the armies' turn (war.ts warSteps), never inside a pass that builds a table the screen reads (the people by id). The work itself is
    done by plain functions over a stretch of the people at a time (a long loop in a generator runs a good deal slower). */
export function* populationSteps(): Generator<void, void, void> {
  const N=W.nations, H=W.humans;
  // people die when their kingdom falls, the ground under them is taken, or they fall in battle
  WORKERS.clear();   // (the villagers with a workplace, by id, gathered on the way for the medics: since v182, a pass of its own before)
  for (let i=H.length-1;i>=0;){ i=sortOut(H,i,1024); if (i>=0) yield; }
  if (W.tickN%BOOK===0) checkSleepers();
  updateMedics(reviveWounded, WORKERS);   // the wounded bleed, or heal in their beds
  buildUnits();  // which barracks stand, and their armies
  const seen=regroup(H);
  yield;
  for (let i=1;i<N.length;i++){ if (!N[i].alive) continue; if (i>1) yield; books(i,H); }   // (a kingdom's bookkeeping at a time)
  settleUnits();
  yield* warSteps(SOLD, seen);   // the armies: crises, orders, marches, battles, flags (after the soldiers are stationed in their barracks' armies)
  yield;
  for (let i=0;i<H.length;){ i=walkOn(H,i,256); if (i<H.length) yield; }
  // headcount after everyone has moved, so it matches what is on the map (every BOOK ticks: the counts move slowly; and at once after a full count of the map)
  if (W.tickN%BOOK!==0 && !countNow) return;
  countNow=false;
  headcount(H);
}
/** The first look at the people, from H[i] down, `n` of them at most: who dies, falls asleep or is set back on his own ground; the villagers
    with a workplace gathered for the medics (WORKERS). Where it stopped (-1: all done). */
function sortOut(H: Human[], i: number, n: number){
  const N=W.nations, workers=WORKERS;
  for (let c=0;c<n && i>=0;c++, i--){
    const h=H[i];
    if (((h.task===TASK_REST && h.kind===H_VILLAGER) || h.task===TASK_KEEP) && h.hp>0 && (W.tickN+h.id)%BOOK!==0 && N[h.o].alive){ if (h.work>=0 && h.kind===H_VILLAGER) workers.set(h.id,h); continue; }   // (one resting at home is looked at every BOOK ticks)
    if (canSleep(h)){ fallAsleep(h); H[i]=H[H.length-1]; H.pop(); continue; }   // (and then falls asleep: a number in his house)
    if (h.hp>0 && inField(h) && N[h.o].alive){ if (h.work>=0 && h.kind===H_VILLAGER) workers.set(h.id,h); continue; }   // (a man of an army in the field may stand anywhere and is never sheltered: his ground not looked up; since v182)
    const doc=isDoctorTask(h.task);   // (a doctor out for a wounded man goes where the fighting is)
    const ot=owner[tileOf(h.x,h.y)];
    if (!doc && ot!==h.o && h.hp>0 && N[h.o].alive && shelter(h)){ if (h.work>=0 && h.kind===H_VILLAGER) workers.set(h.id,h); continue; }   // (only off his own ground: since v112, a look at everyone every tick before)   // (a man on ground that is another's, not at war: set back on his own, not lost)
    if (!N[h.o].alive || (!doc && !mayStand(h,ot)) || h.hp<=0){
      const hurt=h.hp<=0 && N[h.o].alive && wound(h);   // (with field medics, some who fall are only wounded: no blood, and a cross)
      if (h.hp<=0 && N[h.o].alive && !hurt) on.died(h.x,h.y,h.o,h.id,h.kind===H_SOLDIER ? 1 : h.beggar ? 2 : 0,h.militia ? 0 : h.tier,h.beggar && h.homeless>=STARVE_TICKS,h);   // they drop where they fell
      if (h.work>=0 && (pType[h.work]===B_GUILD || pType[h.work]===B_SMITHY || pType[h.work]===B_RESEARCH || pType[h.work]===B_HOSPITAL)) pTimer[h.work]=REHIRE_TICKS+1;   // the workshop waits a while for a new hand
      release(h); H[i]=H[H.length-1]; H.pop();
    } else if (h.work>=0 && h.kind===H_VILLAGER) workers.set(h.id,h);
  }
  return i;
}
/** Each kingdom's people, soldiers and home builders this tick, and the people by id (for the armies): one pass. How many people there were. */
function regroup(H: Human[]){
  const N=W.nations;
  while (groups.length<N.length) groups.push([]);
  if (builders.length<N.length){ builders=new Int32Array(N.length+8); gCount=new Int32Array(N.length+8); sCount=new Int32Array(N.length+8); } else { builders.fill(0); gCount.fill(0); sCount.fill(0); }
  while (SOLD.length<N.length) SOLD.push([]);
  // (the same arrays every tick, written over in place and their lengths set at the end: since v185; emptied first, as before, they let go
  // of their room and were made anew every tick)
  const gc=gCount, sc=sCount;
  byIdFresh();   // (the people by id for the armies, filled on the way: since v183, a pass of its own in updateWar)
  for (let $i=0, $L=H; $i<$L.length; $i++){ const h=$L[$i];
    peopleById.set(h.id,h);
    if (h.kind===H_SOLDIER) SOLD[h.o][sc[h.o]++]=h;   // (each kingdom's soldiers, its garrisons' too, in the order of the people: since v183, station, demote,
                                                     // payroll and the armies' roll each looked at everyone)
    if (!h.gar){ groups[h.o][gc[h.o]++]=h; if (h.home>=0) builders[h.o]++; }   // (a castle's garrison is the castle's: not the kingdom's people, soldiers or homeless)   // (and those building a home of their own, counted on the way: since v152)
  }
  for (let i=0;i<N.length;i++){ const g=groups[i], d=SOLD[i]; if (g.length!==gc[i]) g.length=gc[i]; if (d.length!==sc[i]) d.length=sc[i]; }
  return H.length;
}
/** Kingdom i's bookkeeping for the tick: its houses, newcomers, wages, recruits, barracks and workshops. */
function books(i: number, H: Human[]){
  const N=W.nations, n=N[i], mine=groups[i];
  const k=housing[i] ??= { people:0, builders:0 };
  const people=mine.length+n.sleepers;   // (the sleepers are people too: numbers in their houses)
  k.people=people; k.builders=builders[i];
  if ((W.tickN+i)%30===3) upkeepHouses(n, people);   // (every 3 s, the kingdoms taking turns: since v112, every second)
  const turn=(W.tickN+i)%BOOK===0;   // (the kingdom's bookkeeping, every BOOK ticks, the kingdoms taking turns)
  if (turn) house(n, mine);
  if (turn && n.sleepers>0 && needsHome(n) && roomForHome(n)){   // (houses to build: sleepers wake to build them, as resting villagers did)
    const cx=n.capTile>=0 ? doorX(n) : n.ltx*2, cy=n.capTile>=0 ? doorY(n) : n.lty*2;
    for (let $i=0, $L=wakeNear(n,Math.min(2,people-n.houses-k.builders),cx,cy); $i<$L.length; $i++){ const h=$L[$i]; mine.push(h); think(h); h.wait=0; }
  }
  if (n.capTile>=0 && (n.humanProg+=humanRate(n,mine.length+n.sleepers))>=HUMAN_EVERY){
    n.humanProg-=HUMAN_EVERY;
    // every newcomer is a villager, out of a house's door, who trains at a barracks to be a soldier (balance); a siege changes nothing: the
    // castle's garrison fights it (sim/war.ts)
    spawnHuman(n, H_VILLAGER, false, mine);
    mine.push(H[H.length-1]);
  }
  payroll(n, SOLD[i]);
  if (turn) balance(n, mine, barracksOf(n));   // (its barracks looked up only on its turn: since v164, every tick before)
  for (let $i=0, $L=station(n, SOLD[i], switching); $i<$L.length; $i++) { const h=$L[$i]; if (!indoors(h) && !switching(h) && h.task===TASK_ROAM) backToRoam(h); }   // off to his barracks
  if (stationed.unplaced) demote(SOLD[i]);   // (every soldier with a barracks: nobody to demote; since v182, a look at everyone every tick before)
  armUp(n, switching);
  if (turn) staffGuilds(n, mine);
}
/** Everyone not in an army's phalanx takes his step, from H[i] on, `n` of them at most (those resting at home only every BOOK ticks). Where it
    stopped. */
function walkOn(H: Human[], i: number, n: number){
  for (let c=0;c<n && i<H.length;c++, i++){ const h=H[i]; if (((h.task===TASK_REST && h.kind===H_VILLAGER) || h.task===TASK_KEEP) && (W.tickN+h.id)%BOOK!==0) continue; if (!inPhalanx(h)) step(h); }   // (resting at home: looked at every BOOK ticks)   // (the soldiers of an army stand in its phalanx: sim/war.ts moves them)
  return i;
}
/** Each kingdom's headcount, wages and strength, from everyone (and the sleepers). */
function headcount(H: Human[]){
  const N=W.nations;
  for (let $i=0, $L=N; $i<$L.length; $i++){ const n=$L[$i]; n.villagers=0; n.soldiers=0; n.militia=0; n.called=0; n.wageS=0; n.wageM=0; n.training=0; n.beggars=0; n.homeless=0; n.unhoused=0; n.taxpayers=0; n.might=0; n.jobs[0]=n.jobs[1]=n.jobs[2]=n.jobs[3]=n.jobs[4]=0; n.studying=0; }
  for (let $i=0, $L=N; $i<$L.length; $i++){ const n=$L[$i]; n.villagers+=n.sleepers; n.taxpayers+=n.sleepers; }   // (asleep at home: housed villagers, who pay their tax)
  // (since v131 a kingdom's strength is its soldiers' hit points, whole: summed here with the headcount, every BOOK ticks, at no extra cost)
  for (let $i=0, $L=H; $i<$L.length; $i++){ const h=$L[$i];
    const n=N[h.o]; if (h.gar) continue;
    if (h.kind===H_SOLDIER){ n.soldiers++; if (h.militia){ n.militia++; n.might+=maxHp(h); if (h.war>=0) n.called++; n.wageM+=wageOf(h); } else { n.wageS+=wageOf(h); n.might+=maxHp(h); } } else if (h.beggar) n.beggars++; else { n.villagers++; n.might+=STR_VILLAGER; if (h.housed) n.taxpayers++; }
    if (!h.housed && !(h.home>=0 && h.kind===H_VILLAGER && !h.beggar)){ n.homeless++; if (h.homeless>=100) n.unhoused++; }   // (one on his way to build himself a home is not homeless yet; the screen counts only those without one for 10 seconds)
    if (h.kind===H_VILLAGER && !h.beggar && h.work>=0){ const t=pType[h.work]; n.jobs[t===B_GUILD ? 0 : t===B_SMITHY ? 1 : t===B_HOSPITAL ? 2 : t===B_RESEARCH ? 4 : 3]++; }
    if (studying(h)) n.studying++;
    if (switching(h)) n.training++;
  }
}
