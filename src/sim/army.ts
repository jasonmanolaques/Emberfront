/* ---------- armies: each barracks keeps an army of its own ----------
   Barracks plots side by side join into one barracks; each plot of it (a module) houses 5
   soldiers and has 5 armour racks. The soldiers a barracks has room for are its army: they wait
   in front of it and march out together, one army per barracks, so a kingdom with two barracks
   in different places has two armies, and four modules joined together make one army of 20.
   Its room is all the trained soldiers a kingdom can have: those it raises beyond it are militia,
   trained at the castle (sim/population.ts), who patrol the city, guard watchtowers, and go to war
   only when called up as reserves (sim/war.ts). Militia are weaker: 5 hit points and 1 a blow, and no armour.
   Soldiers come in three tiers: archaic (tier 1, everyone starts there), reinforced (tier 2)
   and heavy armour (tier 3). The blacksmith forges armour once infantry research allows it and
   carries it to the barracks in reach; a soldier of that barracks who comes home takes the best piece on the
   racks that beats what he wears, and hangs his old one there. The smiths fill the racks with the best they forge,
   then replace the outdated pieces there, the nearest barracks first (since v133).
   Archer barracks (barracks plots marked in pArch) join the others like any barracks: each of their modules makes 5 of the army's places
   archers' places. A soldier takes a spearman's or an archer's place as he joins his army, whichever it is shorter of; archers have half a
   spearman's hit points and blows, wear no armour, and stand at the back of the phalanx, shooting (sim/war.ts). */
import { PW, PH, B_BARRACKS, B_SMITHY } from '../core/constants';
import { W, occ, pType, pOwner, pBurn, pCenter, pArmor, pArch, pElite, type Human, type Nation } from './state';
import { ELITES } from './elite';
import { on } from './events';
import { R_INFANTRY } from './research';
import { bldsOfKind, K_BARRACKS } from './buildings';

export const UNIT_SIZE = 5;                         // soldiers and armour racks per barracks module
export const MAX_ARMY = 100;                        // men in one army at most: a barracks of more than 20 modules side by side is two armies
export const SOLDIER_HP = [0, 100, 160, 200];        // a spearman's or an archer's hit points, by his armour's tier (since v131)
export const PAD_HP = 20;                            // padded armour (a leather helmet), the blacksmith's before infantry research (since v115): +20 to a tier-1 man
export const SOLDIER_DMG = [0, 20, 20, 20];         // a spearman's blow, whatever his armour
export const VILLAGER_HP = 100;
export const MILITIA_HP = 100, MILITIA_HIT = 8;           // a militiaman's hit points, and his blow
export const TIER_NAME = ['', 'I', 'II', 'III'];
const H_SOLDIER = 1;                                // (population.ts; repeated here to keep this module standalone)
const RACK_R = 14;                                  // pixels from a barracks door a soldier picks up armour
export const SMITH_RANGE = 200;                     // pixels: a blacksmith supplies the barracks this near his forge (since v133)

/* ---------- order groups: armies merged under one name, like the armies of a field marshal ----------
   Merged armies stay what they are (each barracks keeps its own soldiers and recruits its own): they are only given orders together. A group has up to a lead and
   MAX_MERGES others. */
export const MAX_MERGES = 5;
/** One barracks (joined modules) and its army. */
export interface Unit {
  key: number;           // its first plot: names it while its modules stay the same
  o: number; plots: number[]; cap: number;
  x: number; y: number;  // where its army gathers: in front of its middle module, in pixels
  members: Human[];      // soldiers of its army, home or away
  home: number;          // of them, at the barracks (not out on campaign)
  tiers: number[];       // members by tier [_, I, II, III] (archers by their armour too, since v131)
  archCap: number;       // of its room, the archers' places (5 for each archer barracks module)
  archers: number;       // of its members, archers (not elites)
  eliteCap: number;      // of its room, the elites' places (5 for each elite barracks module; sim/elite.ts)
  elites: number;        // of its members, elites
  stored: number[];      // armour on the racks by tier [_, padded, II, III]
}
export let units: Unit[][] = [];                    // per kingdom, rebuilt every tick
/** Barracks plot -> its unit: an array by plot (since v182, a Map), emptied only for a new match. */
class PlotUnits {
  private a: (Unit | undefined)[]=[];
  get(q: number){ return q>=0 ? this.a[q] : undefined; }
  has(q: number){ return q>=0 && this.a[q]!==undefined; }
  set(q: number, u: Unit){ const a=this.a; if (q>=a.length) for (let k=a.length;k<=q;k++) a.push(undefined); a[q]=u; }   // (grown densely, as IdMap)
  delete(q: number){ if (q>=0 && q<this.a.length) this.a[q]=undefined; }
  clear(){ this.a.length=0; }
}
const unitOf = new PlotUnits();
export const unitAt = (q: number) => unitOf.get(q);
export const ARCHER_HIT = 8;                         // an archer's blow hand to hand (his arrows: ARROW_DMG in sim/war.ts); his hit points are a spearman's, by his armour (since v131)
export const maxHp = (h: Human) => h.kind!==H_SOLDIER ? VILLAGER_HP : h.militia ? MILITIA_HP : h.elite ? (ELITES[h.elite]?.hp ?? SOLDIER_HP[3]) : SOLDIER_HP[h.tier]+(h.pad && h.tier===1 ? PAD_HP : 0);   // an army's leader: doubled for each rank; one spawned in a siege, a quarter more
const frontOf = (q: number): [number, number] => [(q%PW)*8+4, ((q/PW)|0)*8+7.5];
/** Does o's barracks q stand: not burning. (On ground the enemy occupies it still keeps its army, which fights on for its kingdom; nobody new
    trains there: sim/population.ts.) */
const standing = (q: number, o: number) => pType[q]===B_BARRACKS && pOwner[q]===o && pBurn[q]<=0;
/** Is all of barracks u on ground the enemy occupies? Its army fights on, but no recruit can reach it. */
export const occupiedUnit = (u: Unit) => u.plots.every(q => occ[pCenter[q]]>0);

/** "4/5 · 3 I · 1 II · 1 III": the army's living soldiers (at home or away) over its room, then the army by tier. */
export function unitLabel(u: Unit){
  const t=[1,2,3].map(k => u.members.filter(h => !h.arch && !h.elite && h.tier===k).length).map((c,i) => c>0 ? `${c} ${TIER_NAME[i+1]}` : '').filter(Boolean);   // (the spearmen: archers wear armour too since v131)
  // the elites by kind, each kind once with its men and room summed over its modules (since v111: no "5/5 Hoplites · 5/5 Hoplites")
  const by=new Map<number, [number, number]>();
  for (const q of u.plots) if (pElite[q]){ const e=pElite[q], c=by.get(e) ?? [0,0]; c[0]+=u.members.filter(h => h.elite && h.base===q).length; c[1]+=UNIT_SIZE; by.set(e,c); }
  const el=[...by].map(([e,[k,cap]]) => `${k}/${cap} ${ELITES[e].name}`);
  return [`${u.members.length}/${u.cap}`, ...t, ...(u.archCap ? [`${u.archers}/${u.archCap} archers`] : []), ...el].join(' · ');
}

/** Joins every kingdom's standing barracks plots into barracks (4-neighbours). */
/* (since v112 a kingdom's barracks are joined into armies again only when they change: their plots, kinds and owner are fingerprinted every tick,
   and with the same fingerprint the armies of last tick stand, their members counted afresh) */
let sigs: number[]=[], sigWorld: unknown=null;
function barracksSig(n: Nation){
  let h=n.id*2654435761>>>0, k=0;
  for (const q of bldsOfKind(n,K_BARRACKS)) if (standing(q,n.id)){ k++; h=(Math.imul(h^q,16777619)+pArch[q]*7+pElite[q]*131)>>>0; }   // (its barracks only: since v180, every building before)
  return (h+k*1000003)>>>0;
}
/** Bumped whenever any kingdom's barracks are joined into armies anew (since v183: the armies' sync is skipped while it stands). */
export let unitsGen=0;
export function buildUnits(){
  if (sigWorld!==W.nations){ sigWorld=W.nations; sigs=[]; units=[]; unitOf.clear(); unitsGen++; }   // (a new match)
  while (units.length<W.nations.length) units.push([]);
  units.length=W.nations.length;
  const again: Nation[]=[];
  for (const n of W.nations){   // (first every kingdom whose barracks changed lets go of its plots, then those are joined anew)
    const sig=n.alive ? barracksSig(n) : -1;
    if (sig===sigs[n.id] && units[n.id]){   // (the same barracks: last tick's armies, their men to be counted again)
      for (const u of units[n.id]){ u.members.length=0; u.archers=0; u.elites=0; u.stored[1]=0; u.stored[2]=0; u.stored[3]=0; for (const k of u.plots){ u.stored[1]+=pArmor[1][k]; u.stored[2]+=pArmor[2][k]; u.stored[3]+=pArmor[3][k]; } }
      continue;
    }
    sigs[n.id]=sig; unitsGen++;
    for (const u of units[n.id] ?? []) for (const k of u.plots) if (unitOf.get(k)===u) unitOf.delete(k);
    units[n.id]=[];
    if (n.alive) again.push(n);
  }
  for (const n of again){
    const plots=bldsOfKind(n,K_BARRACKS).filter(q => standing(q,n.id)).sort((a,b) => a-b);
    for (const q0 of plots){
      if (unitOf.has(q0)) continue;
      const u: Unit={ key:q0, o:n.id, plots:[], cap:0, x:0, y:0, members:[], home:0, tiers:[0,0,0,0], stored:[0,0,0,0], archCap:0, archers:0, eliteCap:0, elites:0 };
      const todo=[q0]; unitOf.set(q0,u);
      // (an army is at most MAX_ARMY men: the modules beyond that, side by side or not, make a new army)
      while (todo.length){
        const q=todo.shift()!; u.plots.push(q);
        const x=q%PW, y=(q/PW)|0;
        for (const k of [y>0?q-PW:-1, x<PW-1?q+1:-1, y<PH-1?q+PW:-1, x>0?q-1:-1]) if (k>=0 && !unitOf.has(k) && standing(k,n.id) && u.plots.length+todo.length<MAX_ARMY/UNIT_SIZE){ unitOf.set(k,u); todo.push(k); }
      }
      u.plots.sort((a,b) => a-b); u.key=u.plots[0]; u.cap=UNIT_SIZE*u.plots.length; u.archCap=UNIT_SIZE*u.plots.filter(k => pArch[k] && !pElite[k]).length; u.eliteCap=UNIT_SIZE*u.plots.filter(k => pElite[k]).length;
      [u.x,u.y]=frontOf(u.plots[(u.plots.length/2)|0]);
      for (const k of u.plots){ u.stored[1]+=pArmor[1][k]; u.stored[2]+=pArmor[2][k]; u.stored[3]+=pArmor[3][k]; }
      units[n.id].push(u);
    }
  }
  tidyGroups();
}

/** The unit keys of the order group army `key` of kingdom o belongs to, the lead first; just [key] if it has none. */
export function groupKeys(o: number, key: number): number[] {
  const u=unitOf.get(key); if (!u) return [key];
  for (const g of W.groups){
    if (g.o!==o || !g.members.some(m => m.some(q => u.plots.includes(q)))) continue;
    const keys: number[]=[]; for (const m of g.members){ const k=m.map(q => unitOf.get(q)).find(x => x && x.o===o); if (k && !keys.includes(k.key)) keys.push(k.key); }
    return keys.length ? keys : [key];
  }
  return [key];
}
/** The lead of army `key`'s group: the key of the army that carries its name. */
export const groupLead = (o: number, key: number) => groupKeys(o,key)[0];
/** Joins army b to army a's group (a leads, or a's group's lead does): false if either is gone, they are one group already, b is in another, or the group is full. */
export function mergeArmies(o: number, a: number, b: number){
  const ua=unitOf.get(a), ub=unitOf.get(b); if (!ua || !ub || ua.o!==o || ub.o!==o || ua===ub) return false;
  const ka=groupKeys(o,a), kb=groupKeys(o,b);
  if (kb.length>1 || ka.includes(ub.key) || ka.length>MAX_MERGES) return false;
  if (ka.reduce((k,key) => k+(unitOf.get(key)?.cap ?? 0),0)+ub.cap>MAX_ARMY) return false;   // (a merged army is at most MAX_ARMY men too)
  let g=W.groups.find(g => g.o===o && g.members.some(m => m.some(q => ua.plots.includes(q))));
  if (!g){ g={ o, members:[ua.plots.slice()] }; W.groups.push(g); }
  g.members.push(ub.plots.slice());
  return true;
}
/** Dissolves the order group army `key` belongs to: every army in it is on its own again. */
export function unmergeArmies(o: number, key: number){
  const u=unitOf.get(key); if (!u) return false;
  const i=W.groups.findIndex(g => g.o===o && g.members.some(m => m.some(q => u.plots.includes(q))));
  if (i<0) return false;
  W.groups.splice(i,1); return true;
}
/** Groups follow their armies: a member is found again by any of its plots (barracks modules come and go); one whose barracks is gone leaves; a group of one is no group. */
function tidyGroups(){
  for (let i=W.groups.length-1;i>=0;i--){
    const g=W.groups[i], seen=new Set<Unit>(), members: number[][]=[];
    for (const m of g.members){ const u=m.map(q => unitOf.get(q)).find(x => x && x.o===g.o); if (u && !seen.has(u)){ seen.add(u); members.push(u.plots.slice()); } }
    if (members.length<2) W.groups.splice(i,1); else g.members=members;
  }
}

/** Gives kingdom n's soldiers their places: each keeps his barracks while it has room for him,
    and free places (a soldier fell, or a new barracks) go to new recruits: the newest soldiers
    without one, never a watchtower's guards (militia train for them: sim/population.ts).
    Returns the soldiers who just joined an army, so they can walk over. */
/** Counts by plot, emptied in no time (a new round): the elites at each elite barracks plot (since v182, a Map emptied for every kingdom every tick). */
class PlotCount {
  private n=new Uint16Array(0); private at=new Uint32Array(0); private round=1;
  get(k: number){ return k>=0 && k<this.at.length && this.at[k]===this.round ? this.n[k] : 0; }
  inc(k: number){ if (k>=this.at.length){ const s=Math.max(k+1,this.at.length*2,1024), n=new Uint16Array(s), a=new Uint32Array(s); n.set(this.n); a.set(this.at); this.n=n; this.at=a; }
    if (this.at[k]!==this.round){ this.at[k]=this.round; this.n[k]=0; } this.n[k]++; }
  clear(){ if (++this.round===0xffffffff){ this.at.fill(0); this.round=1; } }
}
const ON_PLOT=new PlotCount();
/** How many of the kingdom's soldiers had no place at the start of the last station() (since v182: none, and no soldier is left without a
    barracks, so the look for men to demote is skipped). */
export const stationed = { unplaced: 0 };
export function station(n: Nation, soldiers: Human[], switching: (h: Human) => boolean){   // (since v183 its soldiers only, a castle's garrison skipped; everyone before)
  const U=units[n.id] ?? [], joined: Human[]=[];
  const onPlot=ON_PLOT; onPlot.clear();   // elites at each elite barracks plot (one count, reused: since v112)
  let unplaced=0;   // (soldiers with no place: when none, the searches for places below are skipped; since v112)
  for (const h of soldiers){
    if (h.kind!==H_SOLDIER || h.gar) continue;
    if (h.base<0){ unplaced++; continue; }
    const u=unitOf.get(h.base);
    if (!u || u.o!==n.id || u.members.length>=u.cap){ h.base=-1; unplaced++; continue; }   // his barracks is gone or has shrunk
    if (h.elite){   // an elite keeps a place at an elite barracks of his kind, 5 a module
      if (pElite[h.base]!==h.elite || onPlot.get(h.base)>=UNIT_SIZE){ h.base=-1; unplaced++; continue; }
      onPlot.inc(h.base); u.members.push(h); u.elites++; continue;
    }
    if (pElite[h.base]){ if (h.war<0){ h.base=-1; unplaced++; continue; } }   // (an elite's place is no ordinary soldier's)
    const reg=u.members.length-u.elites;
    if (h.arch ? u.archers>=u.archCap : reg-u.archers>=u.cap-u.archCap-u.eliteCap){ if (h.war<0){ h.base=-1; unplaced++; continue; } }   // (no place of his kind left: he joins anew, as what is wanted; one away with the army stays till he is back)
    u.members.push(h); if (h.arch) u.archers++;
  }
  stationed.unplaced=unplaced;
  // elites without a place: one at an elite barracks of their kind with room
  if (unplaced) for (const h of soldiers){
    if (h.kind!==H_SOLDIER || h.gar || !h.elite || h.base>=0 || h.war>=0 || h.hp<=0 || switching(h)) continue;
    for (const u of U){ const q=u.plots.find(k => pElite[k]===h.elite && onPlot.get(k)<UNIT_SIZE); if (q===undefined) continue; h.base=q; onPlot.inc(q); u.members.push(h); u.elites++; joined.push(h); break; }
  }
  // new recruits go to the army that has lost the most compared to its size (its free places over its room), one at a time,
  // so the armies are made up evenly and the one bled hardest first
  const free=unplaced ? soldiers.filter(h => h.kind===H_SOLDIER && !h.gar && !h.militia && !h.elite && h.base<0 && h.post<0 && h.war<0 && h.hp>0 && !switching(h)) : [];
  free.sort((a,b) => b.id-a.id);   // the newest recruits first
  for (const h of free){
    let best: Unit | undefined, bs=0;
    for (const u of U){ const reg=u.cap-u.eliteCap; if (!reg || occupiedUnit(u)) continue; /* (an occupied barracks takes nobody new) */ const s=(reg-(u.members.length-u.elites))/reg; if (s>bs+1e-9){ bs=s; best=u; } }
    if (!best) break;
    const plain=best.plots.filter(k => !pElite[k]);
    h.base=plain[(best.members.length-best.elites)%plain.length];   // spread along the modules (an elite barracks' places are its own)
    // a spearman's place or an archer's, whichever the army is shorter of (for its size)
    const archGap=best.archCap ? (best.archCap-best.archers)/best.archCap : 0, infCap=best.cap-best.archCap-best.eliteCap, infGap=infCap ? (infCap-(best.members.length-best.elites-best.archers))/infCap : 0;
    const arch=archGap>infGap;
    if (arch!==h.arch) h.arch=arch;   // (an archer wears armour as a spearman does, since v131: he keeps his)
    best.members.push(h); if (h.arch) best.archers++; joined.push(h);
  }
  for (const u of U){
    u.home=0; u.tiers[0]=u.tiers[1]=u.tiers[2]=u.tiers[3]=0;
    for (const h of u.members){ u.tiers[h.tier]++; if (h.war<0) u.home++; }
  }
  return joined;
}

/** The armour h wears: 0 none, 1 padded, 2 reinforced, 3 heavy (elites and militia none of the smith's). */
export const armorOf = (h: Human) => h.elite || h.militia ? 0 : h.tier>=2 ? h.tier : h.pad ? 1 : 0;
/** Barracks u's armour racks: 5 for each module (the elites' modules have none: since v133). */
export const racksOf = (u: Unit) => u.cap-u.eliteCap;
/** The armour on u's racks. */
export const storedOf = (u: Unit) => u.stored[1]+u.stored[2]+u.stored[3];
/** The best armour kingdom n's blacksmiths forge: padded before infantry research, then reinforced, then heavy. */
export const bestArmor = (n: Nation) => Math.max(1, Math.min(3, n.tier[R_INFANTRY]));
/** Does barracks u take a piece of tier t on its racks: a free rack, or a worse piece there for it to replace. */
export const takesArmor = (u: Unit, t: number) => storedOf(u)<racksOf(u) || [1,2,3].some(k => k<t && u.stored[k]>0);
/** Puts a piece of tier t on u's racks (since v133): on a free rack (the module with the fewest pieces), or, the racks full, in place of
    the most outdated piece there, which is thrown away. False if it has no place (the racks full of as good or better). */
export function rackArmor(u: Unit, t: number){
  const on = (k: number) => pArmor[1][k]+pArmor[2][k]+pArmor[3][k];
  if (storedOf(u)<racksOf(u)){
    let q=u.plots[0]; for (const k of u.plots) if (on(k)<on(q)) q=k;
    pArmor[t][q]++; u.stored[t]++; return true;
  }
  for (let w=1;w<t;w++){
    if (u.stored[w]<=0) continue;
    const q=u.plots.find(k => pArmor[w][k]>0); if (q===undefined) continue;
    pArmor[w][q]--; u.stored[w]--; pArmor[t][q]++; u.stored[t]++; return true;
  }
  return false;
}
/** h puts on armour of level L (0..3): his hit points rise (or fall) with it. */
function wear(h: Human, L: number){
  const was=maxHp(h); h.tier=L>=2 ? L : 1; h.pad=L===1;
  h.hp=Math.max(1,Math.min(maxHp(h),h.hp+maxHp(h)-was));   // the new armour takes the blows his old didn't
}
/** Is h at his barracks: his army stands in front of it. */
const atRacks = (u: Unit, h: Human) => h.war<0 && u.plots.some(q => { const [x,y]=frontOf(q); return (h.x-x)**2+(h.y-y)**2<RACK_R*RACK_R*4; });
/** Soldiers at their barracks (a recruit just trained, an army come home) look at the racks (since v133): whoever wears worse armour
    than the best piece there takes it, the worst-armoured first (then the oldest hands), and hangs his own on the rack in its place, for
    the next man; padded armour, reinforced and heavy alike, spearmen and archers alike; elites none. */
export function armUp(n: Nation, switching: (h: Human) => boolean){
  for (const u of units[n.id] ?? []){
    if (!storedOf(u)) continue;
    for (let t=3;t>=1;t--){
      while (u.stored[t]>0){
        let best: Human | undefined, bl=t;
        for (const h of u.members){
          if (h.elite || h.militia || h.hp<=0) continue;
          const L=armorOf(h); if (L>=t || (best && (L>bl || (L===bl && h.id>best.id)))) continue;
          if (!atRacks(u,h) || switching(h)) continue;
          best=h; bl=L;
        }
        if (!best) break;
        const q=u.plots.find(k => pArmor[t][k]>0)!; pArmor[t][q]--; u.stored[t]--;
        u.tiers[best.tier]--; wear(best,t); u.tiers[best.tier]++;
        if (bl>0){ pArmor[bl][q]++; u.stored[bl]++; }   // his old armour on the rack, not thrown away
        on.armored(best.id,best.x,best.y,t);
      }
    }
  }
}
/** Could some of u's army away wear better armour than they do, from its racks, once home (the "+" by the barracks; since v133). */
export function upgradesWaiting(u: Unit){
  const top=u.stored[3] ? 3 : u.stored[2] ? 2 : u.stored[1] ? 1 : 0; if (!top) return false;
  for (const h of u.members) if (h.war>=0 && h.hp>0 && !h.elite && !h.militia && armorOf(h)<top) return true;
  return false;
}

/** The armour barracks u wants from the smiths (since v133): the best they forge, while its racks are not full, then to replace the
    outdated pieces on them, padded first; `pending` counts the pieces already being made for it. Returns 0, 1, 2 or 3. */
export function armorWanted(n: Nation, u: Unit, pending: number[]){
  const top=bestArmor(n), coming=pending[1]+pending[2]+pending[3];
  let worse=0; for (let t=1;t<top;t++) worse+=u.stored[t];
  return coming<Math.max(0,racksOf(u)-storedOf(u))+worse ? top : 0;
}
/** Is barracks u within reach of the blacksmith whose forge stands at (x,y) (pixels). */
export const smithReaches = (u: Unit, x: number, y: number) => (u.x-x)**2+(u.y-y)**2<=SMITH_RANGE*SMITH_RANGE;
/** The blacksmiths (their plots) whose smiths supply barracks u: its kingdom's, standing, within reach. */
export function smithsOf(u: Unit){
  const n=W.nations[u.o]; if (!n) return [];
  return n.blds.filter(q => pType[q]===B_SMITHY && pOwner[q]===u.o && pBurn[q]<=0 && smithReaches(u,...frontOf(q)));
}

/** An army's quality and strength (the armies panel): the average tier of its soldiers (by their armour, archers too; an elite tier 4), as a
    level, 0 low (under 1.75), 1 medium (under 2.5), 2 high (under 3.25), 3 elite; and its strength, the sum of its men's hit points (whole:
    maxHp; since v131). -1 with nobody. */
export function qualityOf(men: Human[]){
  if (!men.length) return { level:-1, avg:0, str:0 };
  let t=0, str=0; for (const h of men){ t+=h.elite ? 4 : h.tier || 1; str+=maxHp(h); }
  const avg=t/men.length; return { level: avg<1.75 ? 0 : avg<2.5 ? 1 : avg<3.25 ? 2 : 3, avg, str };
}
