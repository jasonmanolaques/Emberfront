/* ---------- war: declared, a crisis, then fought region by region; phalanxes, battles, flags, and peace ----------
   A war is fought for regions (sim/regions.ts). Kingdom a declares war on d (a kingdom it borders, on land or across the sea): no
   claims are made. A crisis of CRISIS_TICKS follows (both make ready, their allies are called to arms; a may take it back), then war.
   At war nothing moves on its own. Each army is a phalanx (the soldiers of a barracks, or of an
   order group of barracks, sim/army.ts) and is given orders one at a time:
     - attack: march to the flag of any region of the enemy's, and hold it. Standing there alone, it
       lowers the flag; once the flag is down the region is occupied. Both sides attack: the defender
       may march into the attacker's land just the same.
     - station / defend: march to a region of its own (or an ally's, or one it occupies) and hold it.
       Standing there alone in a region of its own the enemy occupies, it raises the flag again (the
       region is won back when the flag is all the way up).
     - return: go home to the barracks, where the men heal and are paid less.
   A defender's army holding a region whose neighbour is under attack with nobody of its own there
   marches in to defend it (the second wave). While two armies fight in a region its flag does not move.
   The war ends by peace: white peace (every occupied region goes back), or the war goals (each side gets
   the regions it occupies, but those cut off from it: landlocked, with no coast on the open sea and no
   border with its own land, alone or through its other occupied regions). A kingdom whose castle is
   stormed falls to the stormer. */
import { TW, TH, NT, NP, PW, TMULT, GAME_SPEED, WAGE, B_CASTLE, B_CPART, B_BARRACKS, B_TOWER, isStructure } from '../core/constants';
import { StampSet, IdMap } from '../core/util';
import { R_CASTLE } from './research';
import { W, owner, occ, terr, isLand, isle, pType, pOwner, pTier, pCenter, pHp, pMain, pBurn, type Human, type Nation, type Army, pEmb } from './state';
import { wear, bldHp, castleTier, CASTLE_MEND, CASTLE_ARROW } from './defense';
import { on } from './events';
import { wakeAll, takeSleeper, H_SOLDIER, indoors, switching, tileOf, pace, release, doorOf, makeHuman, TASK_ROAM, BOOK } from './population';
import { units, unitsGen, unitAt, groupKeys, groupLead, maxHp, SOLDIER_DMG, SOLDIER_HP, MILITIA_HIT, ARCHER_HIT, UNIT_SIZE, type Unit } from './army';
import { RES_FARM, RES_MARKET, RG, region, holdsRegion, cedeRegion, occupyRegion, conquerRegion, freeRegion, recheckRegion, flagXY, CONTROL, regionEpoch, regionsChanged } from './regions';
import { ignite, fortTier, towersOf, capitalIn, PRODUCE_TICKS, fortSlots, toRuins } from './buildings';
import { findWay, findWaySteps, rideWaySteps, resetWays } from './roads';
import { atOnce } from './steps';
export { findWay };
import { census } from './census';
import { deliver, isTraitor } from './goods';
import { ELITES, ELITE_WAGE, perkOf, isPike, isMounted } from './elite';
import { PERKS, G_WATER, C_A, C_HORSE, C_FOOT, C_SHOT, C_PRO, C_LEVY, C_MIL, C_SPEAR, C_VHURT, C_VWHOLE, C_VLEAD, C_TOWER, C_HURT, C_WHOLE, C_HOME,
  C_AWAY, C_CAPITAL, C_GROUND, C_CLASH, C_RECHARGE, C_FIRST, C_EARLY, C_PRE, C_LATE, C_FEW, C_MANY, C_STAND, C_ATTACK, C_SIEGE, C_ALLY, C_LEADER, C_FLEE,
  hasAura, type Rule } from './perks';
import { dlog, hypot } from '../core/dmath';
import { setOwner } from './territory';
import { wageScale, smallRules, conquest, teammates } from './modes';
import { resetGrand, worldWar, acrossSides, theTwo, tally } from './grand';

export const MELEE_R = 2.6;           // pixels: close enough to strike
export const HIT_TICKS = 10;          // ticks between blows (one a second)
const DUEL_R = 8;                     // pixels apart a duel holds: further, one has run and it is over
export const HIT_CHANCE = 0.8;       // a blow lands 8 times in 10 (7 before v131)
export const MILITIA_DMG = 7.5;       // a villager with a pitchfork
/** What a man's blow does (since v131): a spearman 20 (whatever his armour), an archer hand to hand 8, a militiaman 8, a villager 7.5, an elite
    his own (ELITES). */
export const blowOf = (h: Human) => h.kind!==H_SOLDIER ? MILITIA_DMG : h.militia ? MILITIA_HIT : h.elite ? ELITES[h.elite].blow : h.arch ? ARCHER_HIT : SOLDIER_DMG[h.tier];   // (army.ts's table read at the blow, not copied when this module loads: an import order that loads this one first left a copy empty)
/** What a blow or a missile does to a building or a castle's walls: a tenth of a blow, a thirtieth of a missile (since v131, when the men's
    numbers went up tenfold and more: the buildings stand as long as before). */
const BLD_BLOW = 0.1, BLD_ARROW = 1/30;
/* ---------- the professionals' traits in a battle (sim/perks.ts, since v181) ---------- */
/** The army h fights in, if any. */
const armyIn = (h: Human) => h.war>=0 ? armyById.get(h.war) : undefined;
/** The ground bit of the tile at (x,y), as sim/perks.ts's GROUND. */
const groundAt = (x: number, y: number) => { const t=tileOf(x,y); return isLand[t] ? 1<<terr[t] : G_WATER; };
/** Does rule r's condition hold, for s (the man whose rule it is) and o (the other: the target of his blow, or who strikes him; null: a
    tower or the castle), sA and oA their armies? */
function holds(r: Rule, s: Human, o: Human | null, sA: Army | undefined, oA: Army | undefined): boolean {
  switch (r.cond){
    case C_A: return true;
    case C_HORSE: return !!o && !!o.elite && isMounted(o.elite);
    case C_FOOT: return !!o && o.kind===H_SOLDIER && !o.arch && !(o.elite && isMounted(o.elite));
    case C_SHOT: return !!o && o.arch;
    case C_PRO: return !!o && !!o.elite;
    case C_LEVY: return !!o && !o.elite;
    case C_MIL: return !!o && (o.militia || o.kind!==H_SOLDIER);
    case C_SPEAR: return !!o && o.kind===H_SOLDIER && !o.arch && !o.militia && (!o.elite || /^(spear|pike)$/.test(ELITES[o.elite].skin.weapon));
    case C_VHURT: return !!o && o.hp<maxHp(o)/2;
    case C_VWHOLE: return !!o && o.hp>=maxHp(o)*0.75;
    case C_VLEAD: return !!o && o.lead>0;
    case C_TOWER: return !o;
    case C_HURT: return s.hp<maxHp(s)/2;
    case C_WHOLE: return s.hp>=maxHp(s)*0.75;
    case C_HOME: return owner[tileOf(s.x,s.y)]===s.o;
    case C_AWAY: { const w=owner[tileOf(s.x,s.y)]; return !!w && w!==s.o; }
    case C_CAPITAL: { const n=W.nations[s.o]; return !!n && n.capTile>=0 && region[tileOf(s.x,s.y)]===region[n.capTile]; }
    case C_GROUND: return (r.ground & groundAt(s.x,s.y))!==0;
  }
  if (!sA) return false;
  const t=W.tickN-sA.since, battle=sA.mode===A_BATTLE, met=sA.clash!==undefined && sA.clash>=0;
  switch (r.cond){
    case C_CLASH: return met && W.tickN-sA.clash!<PHASE_TICKS;
    case C_RECHARGE: { const d=W.tickN-sA.clash!; return met && d>=2*PHASE_TICKS && d<3*PHASE_TICKS; }
    case C_FIRST: return battle && ((t/PHASE_TICKS)|0)%2===1 && t%PHASE_TICKS<BATTLE_TICK;
    case C_EARLY: return battle && t<PHASE_TICKS;
    case C_PRE: return battle && !met;
    case C_LATE: return battle && t>=4*PHASE_TICKS;
    case C_FEW: return battle && !!sA.pkFew;
    case C_MANY: return battle && !!sA.pkMany;
    case C_STAND: return battle && (sA.stand || !!sA.pkHold);   // (or defending the region it holds: since v198, as an army holding a region marches out to meet the enemy in it)
    case C_ATTACK: return battle && !sA.stand;
    case C_SIEGE: return (battle && !!sA.pkSiege) || besieging(sA);
    case C_ALLY: return sA.guests.length>0 || sA.host>=0;
    case C_LEADER: return sA.leader>=0 && (byId.get(sA.leader)?.hp ?? 0)>0;
    case C_FLEE: return !!oA && (oA.order===O_RETREAT || oA.order===O_RETURN);
  }
  return false;
}
/** What h's blow or missile on e is multiplied by, by their traits and their armies' (since v181; v131's twelve before): h's damage rules,
    e's damage-taken rules (unless h's pierce them), and the guards of their armies. h null: a tower or the castle shooting at e. hA and eA are
    their armies if the caller has them (else they are looked for, only when a rule needs them). */
export function perkMul(h: Human | null, e: Human, shot: boolean, hA?: Army, eA?: Army): number {
  let k=1;
  const P=h && h.elite ? PERKS[h.elite] : undefined, Q=e.elite ? PERKS[e.elite] : undefined;
  if (h && !hA) hA=armyIn(h);
  if (hA && hA.aDeal!==undefined){ k*=hA.aDeal*(shot ? hA.aShot! : hA.aBlow!); }
  if (P) for (let $i=0, $L=P.dealt; $i<$L.length; $i++){ const r=$L[$i];
    if (r.kind && (r.kind===2)!==shot) continue;
    if (r.cond===C_FLEE && !eA) eA=armyIn(e);
    if (holds(r,h!,e,hA,eA)) k*=r.k;
  }
  const pierce=!!P && P.pierce;
  if (!eA && (e.war>=0)) eA=armyIn(e);
  if (eA && eA.aTake!==undefined && !(pierce && eA.aTake<1)) k*=eA.aTake;
  if (Q) for (let $i=0, $L=Q.taken; $i<$L.length; $i++){ const r=$L[$i];
    if (r.kind && (r.kind===2)!==shot) continue;
    if (pierce && r.k<1) continue;
    if (holds(r,e,h,eA,hA)) k*=r.k;
  }
  return k;
}
/** v131's names for the two ways in: a blow of h's on e in his line's battle, and a missile. */
export const meleeMul = (h: Human, e: Human, line: Army | null) => perkMul(h,e,false,line ?? undefined);
export const arrowMul = (h: Human, e: Human) => perkMul(h,e,true);
/** What a missile (arrow, bolt, shot, stone, javelin) of h's does (since v131): an archer's 15, a professional's his own (ELITES), three times
    that for a volley (every other one). */
export const arrowOf = (h: Human) => h.elite ? ELITES[h.elite].arrow*(PERKS[h.elite].volley ? 3 : 1) : ARROW_DMG;
const hitOf = (h: Human) => (h.elite && PERKS[h.elite].hit) || ARROW_HIT;
/** The chance a blow of h's lands: 8 in 10, a professional's with a strike of his own more. */
const strikeOf = (h: Human) => (h.elite && PERKS[h.elite].strike) || HIT_CHANCE;
/** The die h's line rolled, as it counts for him: a steady man's below 3 is 3. */
const rollOf = (h: Human, roll: number) => h.elite && PERKS[h.elite].steady ? Math.max(3,roll) : roll;
export const VENOM_TICKS = 60*GAME_SPEED*10;   // a poisoned man doesn't heal for 60 s on the clock
/** What h heals a tick, at home or not (the war's HEAL, by his trait; nothing while poisoned). */
export function healOf(h: Human, home: boolean){
  if (h.venom!==undefined){ if (h.venom>W.tickN) return 0; h.venom=undefined; }
  const P=h.elite ? PERKS[h.elite] : undefined;
  return P ? HEAL*P.heal*(home ? P.healHome : 1) : HEAL;
}
/** A hit of h's on e has landed (blow or missile): a venomous man's poisons him. */
const stung = (h: Human | undefined, e: Human) => { if (h && h.elite && PERKS[h.elite].venom) e.venom=W.tickN+VENOM_TICKS; };
/** e has fallen to h: a looter's kingdom gets his gold. */
/** The damage h does to a castle's walls ×, by his trait. */
const wallsOf = (h: Human) => h.elite ? PERKS[h.elite].walls : 1;
const looted = (h: Human | undefined) => { if (h && h.elite){ const g=PERKS[h.elite].loot; if (g){ const n=W.nations[h.o]; if (n) n.gold+=g; } } };
export const STRIKE_SWING = 0.15;
export const CLOSE_K = 0.5;          // a melee skirmisher's throw up close does half his blow (since v181)     // a blow that lands is -15%, 0 or +15% of its damage, at random
export const A_HOME = 0, A_MARCH = 1, A_HOLD = 2, A_BATTLE = 3;   // an army: at its barracks, marching, holding where it stands, fighting
export const O_NONE = 0, O_ATTACK = 1, O_DEFEND = 2, O_RETURN = 3, O_RETREAT = 4;
export const CRISIS_TICKS = 30*GAME_SPEED*10;     // a declaration of war is a crisis for 30 s on the clock (40 s before v128), then it is war
export const RECAPTURE = 1.3;                     // an owner (or its ally) takes back its occupied region this much faster (since v111)
export const CAPTURE_TICKS = 10*GAME_SPEED*10;    // an invader sitting alone in a region brings its flag down in 10 s on the clock; its owner's army raises it as fast (a capital's region has no flag: it is besieged)
export const ROLL_TICKS = 3*GAME_SPEED*10;        // every 3 s on the clock each watchtower of a region shoots (a battle's dice are rolled each phase, PHASE_TICKS)
export const ROLL_MOD = 0.2;                      // a 6 is +20% to the blows of its line, a 1 is -20%, a 3 even
export const FORT_SLOW = 0.4;                     // each watchtower of a region makes its capture 40% longer (since v132: four, 160% longer; a fort of four counted 40% before)
export const FORT_DMG = [0, 25, 50, 100];            // what a watchtower's shot does, by its tier (one every ROLL_TICKS, at a man of an army invading the region)
export const FORT_UPKEEP = 0;                     // gold a second a watchtower costs, a tier (since v121; a fort of four cost 2 a tier)
export const P_WHITE = 1, P_GOALS = 2, P_INDEP = 3, P_SUBJ = 4;   // (an independence war's own terms: the protectorate's demand for independence, the overlord's subjugation)
// (P_WHITE, P_GOALS: peace offers: white peace (all back as it was), or the war goals (each side gets the regions it occupies that are not cut off from it))
export const OFFER_TICKS = 300;                   // a peace offer stands 30 s
export const COALITION_MAX = 4;                   // kingdoms in one coalition, its leader among them (since v163; each ally had at most 3 before)
const GRUDGE_TICKS = 900;                         // a kingdom war was declared on in the last 90 s won't ally with the one that declared it
const FILE_GAP = 2.8, RANK_GAP = 2.6;             // pixels between the men of a row, and between the rows
export const WIDTH = 10;                          // the combat width: a row is at most 10 men, the rest in rows behind
export const MARCH_FILES = WIDTH;                 // (a marching column is as wide)
const MARCH_GAP = 2.4;                            // pixels between the men of a row of a marching column
export const LINE_SPEAR = 1, LINE_PIKE = 2, LINE_ARCHER = 4;     // the priority lines of a formation, front to back: 1 the spearmen, 2 the pikes (since v131), 3 kept for units to come (an empty row stands for it), 4 the archers (5 is a capital's castle, the last to be fought)
export const BATTLE_TICK = GAME_SPEED*15/2;       // a battle's tick: 0.75 s on the clock (1 s before v114); every man acts once in each (at his own beat of it)
export const PHASE_TICKS = 3*BATTLE_TICK;         // a battle goes by phases of three ticks: fire (archers shoot), then melee (the front rows strike), and so on; each side rolls a die for each phase
export const PH_FIRE = 1, PH_MELEE = 2;
const FLANKERS = 3;                               // men who can strike one man at once: the one before him and one on each side
const REACH = 3.9;                                // pixels a man in the fighting row strikes across (a flanker stands a little aside)
const ENGAGE_R = 26;                              // pixels between two hostile armies' front ranks at which they fight
const SEA_SEEK = ENGAGE_R*3;                      // pixels within which an army holding at sea goes for an enemy on the same sea (since v173)
const GAP = 2.2;                                  // pixels between the two front ranks in a fight
export const MARCH_UP = 1.25;                     // armies march, and their reinforcements ride, 25% faster than before (since v166)
export const ARMY_SP = 6*1.15*MARCH_UP;           // pixels a second an army marches (on open ground): 8.6 (6.9 in v115-v165, 6 before)
export const RIDE_SP = ARMY_SP*1.5;               // reinforcements ride half as fast again as an army marches, on land or water (since v115): 12.9
const SAFE_TICKS = 40*GAME_SPEED*10;              // an army retreating or going home is let go for 40 s
export const HEAL_RATE = 3;                       // hit points a wounded man heals a second on the clock, at home or in the field (since v132)
const HEAL = HEAL_RATE/(GAME_SPEED*10);           // ...a tick; nobody heals in a battle, nor while his army occupies a province (or stands in an enemy's)
export const ARROW_HIT = 0.5;                     // an arrow lands one time in two (a blow hand to hand: HIT_CHANCE)
export const PIKE_BACK = 0.5;                     // a pike striking over the front row's shoulders (from the 2nd or 3rd row) does half a blow (since v198: in the front line, a full one)
export const ARCHER_ROWS = 2;                     // the archer rows that can shoot: the two nearest the front (20 archers; those behind can't see the enemy)
export const STRIKE_BEAT = 0;                     // the beat of each battle tick on which the fighting rows strike, all at once, and the archers loose their volley
export const ARROW_DMG = 15;                      // what an archer's arrow does (by his line's die, in a battle; since v131)
export const ARCHER_WAGE = 1;                     // an archer is paid as a spearman (a tenth more before v131)
export const GARRISON = [0, 10, 20, 30];          // a castle's garrison by its tier: tier I spearmen, who come out to fight a siege
export const GARRISON_TICKS = [0, 30, 25, 20].map(s => s*GAME_SPEED*10);   // ...and how long (on the clock: 30, 25, 20 s) it takes to raise one more after losses
export const WORKS_YIELD = 1;                     // what a region's works deliver each PRODUCE_TICKS: 1 wood, stone or copper
const GARRISON_ID = 10_000_000;                   // a garrison's army id: this plus its kingdom's (barracks armies are named by a plot)

export const allied = (a: number, b: number) => a!==b && W.ally[a*W.M+b]===1;
/** The leader of o's coalition (o itself when it leads one), or 0 (since v163 every coalition has a leader: the kingdom that proposed its
    first alliance, and only it may invite more). */
export const coalLeadOf = (o: number) => { const l=W.coalLead[o] ?? 0; return l && W.nations[l]?.alive && W.nations[o]?.alive && W.coalLead[l]===l ? l : 0; };
/** The living kingdoms of the coalition l leads, l among them (none if l leads none). */
export function coalMembers(l: number){ const out: number[]=[]; if (!l) return out; for (let o=1;o<W.M;o++) if (W.coalLead[o]===l && W.nations[o]?.alive) out.push(o); return out; }
/** What sim/pacts.ts is told of (it fills these in): a crisis begun, so the allies on both sides are called to arms; a protectorate's
    declaration, which waits for its federation leader's approval; a peace, which ends the wars joined beside it the same way. */
export const warHooks = {
  crisis: (_a: number, _d: number) => {},
  askLeader: (_p: number, _d: number) => {},
  leave: (_o: number) => {},                  // (o leaves its coalition: a protectorate rising)
  rejoin: (_l: number, _p: number) => {},     // (p is l's protectorate again, back in its coalition)
  peace: function* (_a: number, _b: number, _goals: boolean): Generator<void, void, void> {},   // (in parts: since v186)
};
export const atWar = (a: number, b: number) => W.atWar[a*W.M+b]===1;
export function alliesOf(a: number){ let k=0; for (let o=1;o<W.M;o++) if (allied(a,o)) k++; return k; }

/* ---------- per-tick lookups ---------- */
/* The people by id (since v187): a list by id, each man in it marked (Human.idg) with the round he was last put in. The pass over everyone each tick
   (sim/population.ts regroup) marks each man again, in a field of his own that the pass has at hand, rather than writing him into tables by id
   (two places in tables hundreds of thousands long, a write far from the last each time: since v183); his place in the list is written only when
   he is new to it, or after it is wiped (every 256 rounds, so that nobody gone is held on to). An entry is live while his mark is this round's,
   as in an IdMap (core/util), which this was. */
class PeopleById {
  private a: (Human | undefined)[]=[]; private gen=1; private base=2;
  get(id: number){ if (id<0 || id>=this.a.length) return undefined; const h=this.a[id]; return h!==undefined && h.idg===this.gen*2+1 ? h : undefined; }
  has(id: number){ return this.get(id)!==undefined; }
  /** Is h listed this round (get(h.id)===h, without the look into the list by id: a read far from the last, for every man of every army,
      every tick; since v195)? Ids are never given twice, and a man is listed under his own id only. */
  live(h: Human){ return h.idg===this.gen*2+1; }
  set(id: number, h: Human){   // (id is h's own)
    if (!(h.idg>=this.base)){ const a=this.a; if (id>=a.length) for (let k=a.length;k<=id;k++) a.push(undefined); a[id]=h; }   // (new to it since it was wiped: listed)
    h.idg=this.gen*2+1; return this;
  }
  delete(id: number){ const h=this.get(id); if (h) h.idg=this.gen*2; }   // (still in his place: only not live)
  clear(){ this.gen++; if ((this.gen&255)===0){ const a=this.a; for (let i=0;i<a.length;i++) a[i]=undefined; this.gen++; this.base=this.gen*2; } }   // (wiped by a loop, not a.fill: see IdMap)
  reset(){   // (a new match: its rounds counted from the start, the same in every run of it; anyone about already is unlisted, to be listed anew)
    this.a.length=0; this.gen=1; this.base=2;
    for (let i=0;i<W.humans.length;i++) W.humans[i].idg=0;
    for (let i=0;i<W.wounded.length;i++) W.wounded[i].h.idg=0;
  }
}
const byId = new PeopleById();   // (people by id: filled from W.humans each tick, emptied again in no time)
/** The person with this id, as of this tick's start of the war (render and interface look people up with it). */
export const humanById = (id: number) => byId.get(id);
/** The people by id, filled by the population's pass over everyone each tick (sim/population.ts: since v183, a pass of its own here). */
export const peopleById = byId;
export const byIdFresh = () => byId.clear();
/** The armies by id (since v189): those named by a plot in an IdMap, the castles' garrisons (GARRISON_ID and up) in a list by kingdom. A Map
    before, looked up for nearly every man every tick (inField); used as the Map was: get, has, set, delete and clear, never listed. */
class ArmyIndex {
  private plain=new IdMap<Army>(); private gar: (Army | undefined)[]=[];
  get(id: number): Army | undefined { if (id>=GARRISON_ID){ const k=id-GARRISON_ID; return k<this.gar.length ? this.gar[k] : undefined; } return this.plain.get(id); }
  has(id: number){ return this.get(id)!==undefined; }
  set(id: number, x: Army){ if (id>=GARRISON_ID){ const g=this.gar, k=id-GARRISON_ID; while (g.length<=k) g.push(undefined); g[k]=x; } else this.plain.set(id,x); }
  delete(id: number){ if (id>=GARRISON_ID){ const k=id-GARRISON_ID; if (k<this.gar.length) this.gar[k]=undefined; } else this.plain.delete(id); }
  clear(){ this.plain.clear(); const g=this.gar; for (let i=0;i<g.length;i++) g[i]=undefined; }
}
const armyById = new ArmyIndex();
let warring = new Uint8Array(1);                // per nation: at war with anyone
// soldiers moved by their army this tick: marked on the man himself, with the round (since v190; before, a StampSet by id, whose list as long as
// the highest id was looked into at random for everyone every tick). A new round each tick empties it.
let ledRound=1;
let soldiersOf: Human[][] = [];                 // per nation: soldiers out of doors and alive
let soCount=new Int32Array(0);
export const armyOf = (id: number) => armyById.get(id);
let upkeep=new Float64Array(1);                 // per nation: what its forts cost a second (worked out every 10 ticks)
/** What kingdom o's watchtowers cost it a second: FORT_UPKEEP a tier, each. */
export const fortUpkeep = (o: number) => upkeep[o] ?? 0;
function countForts(){
  if (upkeep.length!==W.M) upkeep=new Float64Array(W.M); else upkeep.fill(0);
  for (let r=1;r<RG.n;r++) for (let $i=0, $L=towersOf(r); $i<$L.length; $i++) { const q=$L[$i]; upkeep[pOwner[q]]+=FORT_UPKEEP*(pTier[q] || 1); }   // (a capital's defence costs nothing)
}
/** Is h moved by his army (in its phalanx), not on his own? */
export const inPhalanx = (h: Human) => h.led===ledRound;
/** Kingdom n's soldiers out of doors and alive, as of this tick. */
export const armiesOf = (n: number): readonly Human[] => soldiersOf[n] ?? [];
/** Is kingdom o at war with anyone? */
export const warringNow = (o: number) => warring[o]===1;

export function resetWar(M: number){
  const MM=M*M;
  resetWays();
  W.ally=new Uint8Array(MM); W.allyAt=new Int32Array(MM); W.allyName={}; W.atWar=new Uint8Array(MM); W.grudge=new Int32Array(MM).fill(-1e9); W.offers=new Int32Array(MM); W.offerKind=new Uint8Array(MM);
  W.wars=new Uint8Array(MM); W.aggr=new Uint8Array(MM); W.warSince=new Int32Array(MM); W.began=new Uint8Array(MM); W.occCount=new Int32Array(MM); W.lost=new Uint8Array(MM); W.ready=new Int32Array(MM);
  W.siege=new Int32Array(M); W.siegeBy=new Uint8Array(M); W.siegeFrom=new Int32Array(M); W.garHp=[]; W.garTimer=new Int32Array(M); W.garCap=new Int32Array(M); W.offensive=new Uint8Array(MM); W.kills=new Int32Array(MM); W.stall=new Int32Array(MM); W.lastNet=new Int32Array(MM); W.crisisAt=new Int32Array(MM);
  W.occIsle=new Map(); W.armies=[]; W.coalLead=new Int32Array(M); W.mode='grand'; W.team=new Uint8Array(M); W.cutAt=new Int32Array(MM).fill(-1e9); W.leader=new Int32Array(M); W.indep=new Int32Array(M); W.traitorUntil=new Int32Array(M); W.trades=[]; W.calls=[]; W.joins=[]; W.declines=[]; W.approvals=[]; W.proposals=[]; W.dipNext=new Int32Array(M);
  resetGrand(M);
  warring=new Uint8Array(M); towerCharge=new Float64Array(M); soldiersOf=[]; byId.reset(); armyById.clear(); settled.clear();
  // (the phalanx marks start again with each match, so a person's mark is the same in every game played from the same start: none left over)
  for (let $i=0, $L=W.humans ?? []; $i<$L.length; $i++) $L[$i].led=0; ledRound=1;
}

/** Is h with an army in the field (one that stands): such a man may stand anywhere (mayStand), and is never sheltered (shelter). */
export const inField = (h: Human) => h.war>=0 && armyById.has(h.war);
/** May h stand on ground owned by o? People keep to their own land and unclaimed ground; an army in the field goes anywhere. */
export function mayStand(h: Human, o: number){
  if (o===0 || o===h.o) return true;
  return h.war>=0 && armyById.has(h.war);
}
/** A professional's wage, by his trait (since v181): its own factor, at home (not on campaign), outside his kingdom's land, or earned in an
    enemy's (a blackmailer's: his wage the other way). */
function eliteWage(h: Human){
  const P=PERKS[h.elite]; let k=P.wage;
  if (P.wageHome!==1 && h.war<0) k*=P.wageHome;
  if (P.wageAway!==1 || P.blackmail){ const w=owner[tileOf(h.x,h.y)]; if (w && w!==h.o){ k*=P.wageAway; if (P.blackmail && W.atWar[h.o*W.M+w]) k=-k; } }
  return k;
}
/** What soldier h costs a second: a flat 0.22 wherever he is and whatever he does (since v115), an archer a tenth more; militia nothing. */
export function wageOf(h: Human){
  if (h.kind!==H_SOLDIER || h.militia || h.gar) return 0;   // (militia and a castle's garrison are unpaid)
  return (h.elite ? ELITE_WAGE*eliteWage(h) : WAGE*(h.arch ? ARCHER_WAGE : 1))*wageScale();   // (×2 in 1v1 and 2v2, ×1.5 in Grand Ducat since v179: sim/modes.ts)   // (an elite is a professional: since v131)
}

/* ---------- war: declared, a crisis, then fought ---------- */
/** Is a's declaration of war on d still a crisis (the time before the fighting)? */
export const inCrisis = (a: number, d: number) => !!W.aggr[a*W.M+d] && !W.wars[a*W.M+d];
/** Ticks left before a's crisis with d turns to war. */
export const crisisWait = (a: number, d: number) => Math.max(0,CRISIS_TICKS-(W.tickN-W.crisisAt[a*W.M+d]));
/** Did a begin its war with d (it declared it)? */
export const began = (a: number, d: number) => !!W.began[a*W.M+d];
/** Does region r border ground o holds (controls and nobody occupies, or occupies)? */
export const besideHeld = (o: number, r: number) => RG.near[r]?.some(q => holdsRegion(o,q)) ?? false;   // (beside it on land, or across the sea: RG.near)
/** The kingdoms a borders: a region of theirs beside one a controls, on land or across the sea. */
export function neighboursOf(a: number){
  const out=new Set<number>();
  for (let r=1;r<RG.n;r++){ if (W.rOwner[r]!==a) continue; for (let $i=0, $L=RG.near[r]; $i<$L.length; $i++){ const q=$L[$i]; const o=W.rOwner[q]; if (o && o!==a) out.add(o); } }
  return [...out];
}
/** Do a and d border each other (on land or across the sea)? */
export function bordering(a: number, d: number){
  // (since v107 a region is controlled only whole: land in one nobody controls counts too, and two kingdoms in the same contested region border)
  const M=W.M, has=(o: number, r: number) => W.rOwner[r]===o || (!W.rOwner[r] && W.rCount[r*M+o]>0);
  for (let r=1;r<RG.n;r++) if (has(d,r) && (has(a,r) || RG.near[r].some(q => has(a,q)))) return true;
  return false;
}
/** Why a can't declare war on d, or null. */
export function declareProblem(a: number, d: number): string | null {
  const A=W.nations[a], D=W.nations[d], M=W.M;
  if (!A?.alive || !D?.alive || !d || a===d) return 'That kingdom is gone';
  if (smallRules()) return 'No declarations in this mode';   // (a 1v1 or 2v2 is at war from the start: since v199)
  if (worldWar()) return 'The world war has set the sides';   // (every kingdom on one side or the other: since v200)
  if (theTwo(a,d)) return 'The world war is coming';   // (the Grand Ducat and the Grand Rival, while the world takes sides)
  if (allied(a,d)) return 'You are allies';
  if (W.approvals.some(q => q.p===a)) return 'Waiting for your overlord';
  if (W.wars[a*M+d] || W.wars[d*M+a]) return 'You are already at war';
  if (W.aggr[a*M+d]) return 'War already declared';
  if (W.aggr[d*M+a]) return 'They declared war on you';
  if (!bordering(a,d)) return 'No shared border';
  return null;
}
/** a declares war on d: a crisis of CRISIS_TICKS (both sides make ready, the allies are called), then war. A protectorate's declaration waits
    for its federation leader's approval. */
export function declareWar(a: number, d: number, approved=false){
  if (declareProblem(a,d)) return false;
  const M=W.M, l=W.leader[a];
  if (l && !approved && W.nations[l]?.alive){ warHooks.askLeader(a,d); return false; }
  W.aggr[a*M+d]=1; W.crisisAt[a*M+d]=W.tickN; W.grudge[d*M+a]=W.tickN;
  W.offers[a*M+d]=W.offers[d*M+a]=0;
  on.crisis(a,d);
  warHooks.crisis(a,d);
  return true;
}
/** a takes its declaration back before the fighting starts. */
export function deescalate(a: number, d: number){
  if (!inCrisis(a,d)) return;
  W.aggr[a*W.M+d]=0;
  if (W.indep[a]===d) restoreFederation(a,d);   // (a protectorate that takes its rising back is a protectorate again)
  on.deescalated(a,d);
}

/* ---------- the independence war ----------
   A protectorate that cuts its ties with its overlord (at its embassy, sim/pacts.ts) rises against it: an independence war. It begins as a
   crisis, as any war, the federation suspended (no tribute, no alliance) while it lasts, and ends in one of three ways:
     - white peace (either side): the rising fails; the protectorate is a protectorate again, the borders as they were.
     - independence (P_INDEP, the protectorate's demand, if the overlord agrees): every occupied region goes to its occupier (the landlock
       rule holds, as for war goals) and the protectorate is free.
     - subjugation (P_SUBJ, the overlord's ultimatum, if the protectorate agrees): the protectorate is a protectorate again, and the overlord
       keeps the regions of its it occupies as a punishment; whatever the protectorate occupies of the overlord's goes back: a pure loss. */
/** Is the war (or crisis) between a and b a protectorate's rising? The protectorate, or 0. */
export const risingOf = (a: number, b: number) => W.indep[a]===b && b ? a : W.indep[b]===a && a ? b : 0;
/** Protectorate p rises against its overlord l: the federation is suspended and a crisis begins (no border needed, no approval asked). */
export function declareIndependence(p: number, l: number){
  const M=W.M; if (W.leader[p]!==l || !W.nations[p]?.alive || !W.nations[l]?.alive) return false;
  W.leader[p]=0; warHooks.leave(p); W.ally[p*M+l]=W.ally[l*M+p]=0; W.indep[p]=l;
  W.aggr[p*M+l]=1; W.crisisAt[p*M+l]=W.tickN; W.grudge[l*M+p]=W.tickN; W.offers[p*M+l]=W.offers[l*M+p]=0;
  on.independence(p,l);
  on.crisis(p,l);
  warHooks.crisis(p,l);
  return true;
}
function restoreFederation(p: number, l: number){
  const M=W.M; W.indep[p]=0;
  if (!W.nations[p]?.alive || !W.nations[l]?.alive) return;
  W.leader[p]=l; warHooks.rejoin(l,p);
}
export const deescalateProblem = (a: number, d: number) => inCrisis(a,d) ? null : W.wars[a*W.M+d] ? 'Already at war' : 'No declaration to take back';
/** x and y are at war, beside a war their allies fight (x joined it on the side that began it, or y on the other): a war of their own, which
    ends when that one does. */
export function linkWar(x: number, y: number){
  if (W.wars[x*W.M+y] || !W.nations[x]?.alive || !W.nations[y]?.alive) return;
  startWar(x,y);
}
function startWar(a: number, d: number){
  const M=W.M;
  for (let $i=0, $L=[a*M+d, d*M+a]; $i<$L.length; $i++){ const k=$L[$i]; W.wars[k]=1; W.atWar[k]=1; W.warSince[k]=W.tickN; W.kills[k]=0; W.offers[k]=0; }
  W.aggr[a*M+d]=0; W.began[a*M+d]=1;
  warring[a]=warring[d]=1;
  on.escalated(a,d);
}
/** a and d at war as the two sides of the world war (sim/worldwar.ts, since v200): no crisis, each counting as having begun it, and told to
    nobody (the world war is told of once). A war they fight already goes on as it is. */
export function forceWar(a: number, d: number){
  const M=W.M;
  if (!W.wars[a*M+d]) for (let $i=0, $L=[a*M+d, d*M+a]; $i<$L.length; $i++){ const k=$L[$i]; W.wars[k]=1; W.atWar[k]=1; W.warSince[k]=W.tickN; W.kills[k]=0; }
  for (let $i=0, $L=[a*M+d, d*M+a]; $i<$L.length; $i++){ const k=$L[$i]; W.offers[k]=0; W.offerKind[k]=0; W.aggr[k]=0; W.began[k]=1; }
  warring[a]=warring[d]=1;
}
/** A 1v1 or 2v2 (since v199) is one war from its first second to its last: when the kingdoms have their regions, every one is at war with every
    one not on its team, and each side counts as having begun it (no crisis first, nothing to declare, no peace to make; sim/modes.ts). */
export function lockWars(){
  if (!smallRules()) return;
  const M=W.M, N=W.nations;
  for (let a=1;a<M;a++) for (let d=a+1;d<M;d++){
    if (!N[a]?.alive || !N[d]?.alive || teammates(a,d) || allied(a,d) || W.wars[a*M+d]) continue;
    startWar(a,d); W.began[d*M+a]=1;
  }
}

/* ---------- occupation, and what a peace hands over ---------- */
/** The regions of d's that a occupies. */
/** Has either of a and b occupied anything of the other's (or of a region they both hold land in) in their war? Until one has, there is nothing for
    war goals to hand over, and only white peace is on offer (since v122). */
export function goalsOpen(a: number, b: number){
  const M=W.M;
  for (let r=1;r<RG.n;r++){ const o=W.rOcc[r]; if (o!==a && o!==b) continue; const w=W.rOwner[r], e=o===a ? b : a; if (w===e || (!w && W.rCount[r*M+e]>0)) return true; }
  return false;
}
export function occupiedBy(a: number, d: number){ const out: number[]=[]; for (let r=1;r<RG.n;r++) if (W.rOcc[r]===a && W.rOwner[r]===d) out.push(r); return out; }
/* (since v202) How many of d's regions each kingdom a occupies (OCC_N[a*M+d]), and how many of those it could keep in a peace (KEPT_N), worked
   out in one look at the regions and kept until a region changes hands or is occupied or freed, or the occupations that could be kept are
   worked out again (regions.ts regionEpoch): a bot thinking over its wars asked it of every enemy, with a look at every region each time. */
let occAt=-1, occFor: Uint8Array | null=null, OCC_N=new Int32Array(0), KEPT_N=new Int32Array(0);
function occCounts(){
  const M=W.M;
  if (occAt===regionEpoch && occFor===W.rOcc && OCC_N.length===M*M) return;
  occAt=regionEpoch; occFor=W.rOcc;
  if (OCC_N.length!==M*M){ OCC_N=new Int32Array(M*M); KEPT_N=new Int32Array(M*M); } else { OCC_N.fill(0); KEPT_N.fill(0); }
  for (let r=1;r<RG.n;r++){ const a=W.rOcc[r]; if (!a) continue; const k=a*M+W.rOwner[r]; OCC_N[k]++; if (W.rLegal[r]) KEPT_N[k]++; }
}
/** How many of d's regions a occupies (occupiedBy(a,d).length). */
export function occupiedCount(a: number, d: number){ occCounts(); return OCC_N[a*W.M+d]; }
/** How many of d's regions a occupies that it could keep in a peace (not cut off from it). */
export function keptCount(a: number, d: number){ occCounts(); return KEPT_N[a*W.M+d]; }
/** Which occupied regions could change hands in a peace (W.rLegal[r]=1), worked out afresh: a region occupied by a is handed over only if it
    is not landlocked from a, that is if it borders a region a controls, or has a coast on the open sea, or is joined (over land, through other
    regions a occupies) to one that does. The others are cut off: they go back to their owner whatever the peace. */
export function updateLegal(){
  const n=RG.n; if (W.rLegal.length!==n) W.rLegal=new Uint8Array(n); else W.rLegal.fill(0);
  regionsChanged();
  const q: number[]=[];
  for (let r=1;r<n;r++){
    const a=W.rOcc[r]; if (!a) continue;
    if (RG.coast[r] || RG.adj[r].some(k => W.rOwner[k]===a && !W.rOcc[k])){ W.rLegal[r]=1; q.push(r); }
  }
  while (q.length){ const r=q.pop()!, a=W.rOcc[r]; for (let $i=0, $L=RG.adj[r]; $i<$L.length; $i++) { const k=$L[$i]; if (W.rOcc[k]===a && !W.rLegal[k]){ W.rLegal[k]=1; q.push(k); } } }
}
/** Can region r (occupied) change hands in a peace? */
export const transferable = (r: number) => !!W.rOcc[r] && W.rLegal[r]===1;

/* ---------- peace and alliances ---------- */
/** Kingdom `from` offers `to` peace: white peace (P_WHITE: every occupied region back to its owner), or the war goals (P_GOALS: each side gets
    the regions of the other's it occupies, but those cut off from it). Bots answer when they next think; the player from the war bar. */
export function offerPeace(from: number, to: number, kind=P_WHITE){
  const M=W.M; if (!W.wars[from*M+to] || smallRules() || acrossSides(from,to) || theTwo(from,to)) return;   // (no peace in a 1v1 or 2v2: since v199; nor across the world war's sides, since v200)
  const p=risingOf(from,to);
  if (kind!==P_WHITE) kind=p ? (from===p ? P_INDEP : P_SUBJ) : P_GOALS;   // (a rising's terms: independence for the protectorate, subjugation for the overlord)
  if (kind===P_GOALS && !goalsOpen(from,to)) kind=P_WHITE;   // (nothing occupied on either side yet: the war goals would hand over nothing; since v122)
  if (W.offers[from*M+to] && W.offerKind[from*M+to]===kind) return;
  W.offers[from*M+to]=Math.max(1,W.tickN); W.offerKind[from*M+to]=kind; on.peaceOffered(from,to);
}
export function refusePeace(from: number, to: number){ W.offers[from*W.M+to]=0; W.offerKind[from*W.M+to]=0; on.peaceRefused(from,to); }
/** `to` accepts the peace `from` offered (white peace, or the war goals). */
export function acceptPeace(to: number, from: number){
  const M=W.M; if (!W.wars[from*M+to] || !W.offers[from*M+to] || smallRules() || acrossSides(from,to) || theTwo(from,to)) return false;
  atOnce(acceptPeaceSteps(to,from));
  return true;
}
/** ...in parts (since v186: the armies sent home one at a time, each one's way a slice of the search at a time). */
export function* acceptPeaceSteps(to: number, from: number): Generator<void, void, void> {
  const M=W.M; if (!W.wars[from*M+to] || !W.offers[from*M+to]) return;
  const k=W.offerKind[from*M+to];
  if (k===P_SUBJ) yield* makePeaceSteps(from,to,true,from);   // (the overlord keeps what it occupies; the protectorate's gains go back)
  else yield* makePeaceSteps(from,to,k===P_GOALS || k===P_INDEP);
}
/** Peace between a and b. With `goals`, each side gets the regions of the other's it occupies that can change hands (not cut off from it:
    `transferable`); otherwise (white peace) nothing changes hands. Every other occupied region between them is free again. Their armies
    go home, and the wars their allies joined beside this one end the same way. */
export function makePeace(a: number, b: number, goals=false, only=0){ atOnce(makePeaceSteps(a,b,goals,only)); }
/** ...in parts (since v186). */
export function* makePeaceSteps(a: number, b: number, goals=false, only=0): Generator<void, void, void> {
  updateLegal();
  const gains: [number, number][]=[];
  const p=risingOf(a,b), l=p ? W.indep[p] : 0;
  if (goals) for (let r=1;r<RG.n;r++){
    const o=W.rOcc[r], w=W.rOwner[r];
    if (only && o!==only) continue;   // (a subjugation: the overlord's occupations alone change hands)
    if (((o===a && w===b) || (o===b && w===a)) && W.rLegal[r] && !capitalIn(r)) gains.push([r,o]);   // (a castle's region is never handed over: only stormed)
  }
  for (let $i=0, $L=gains; $i<$L.length; $i++) { const $e=$L[$i], r=$e[0]; freeRegion(r); }
  for (let $i=0, $L=gains; $i<$L.length; $i++) { const $e=$L[$i], r=$e[0], o=$e[1]; cedeRegion(r,o); }
  // a contested region one of them occupies goes whole to it, whatever the peace (since v107)
  for (let r=1;r<RG.n;r++){ const o=W.rOcc[r]; if (!W.rOwner[r] && (o===a || o===b) && W.rCount[r*W.M+(o===a ? b : a)]>0){ freeRegion(r); cedeRegion(r,o); } }
  for (let r=1;r<RG.n;r++) if ((W.rOcc[r]===a && W.rOwner[r]===b) || (W.rOcc[r]===b && W.rOwner[r]===a)) freeRegion(r);
  yield* endWarStateSteps(a,b);
  if (p){ const free=goals && !only; if (free) W.indep[p]=0; else restoreFederation(p,l); on.independenceEnded(p,l,free); }   // (a rising: free, or a protectorate again)
  on.peaceMade(a,b);
  yield* warHooks.peace(a,b,goals);
}
function* endWarStateSteps(a: number, b: number): Generator<void, void, void> {
  const M=W.M;
  for (let $i=0, $L=[a*M+b, b*M+a]; $i<$L.length; $i++){ const i=$L[$i]; W.offers[i]=0; W.offerKind[i]=0; W.atWar[i]=0; W.wars[i]=0; W.aggr[i]=0; W.began[i]=0; W.stall[i]=0; W.lost[i]=0; W.ready[i]=0; }
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if ((x.o===a && x.enemy===b) || (x.o===b && x.enemy===a)) yield* standDownSteps(x); }
  for (let $i=0, $L=[a,b]; $i<$L.length; $i++){ const o=$L[$i]; let any=0; for (let k=1;k<M;k++) if (W.wars[o*M+k]) any=1; warring[o]=any; }
}
/** n wants the fighting with t to end: a war gets a peace offer. */
export function endWar(n: number, t: number, kind=P_WHITE){ if (W.wars[n*W.M+t]) offerPeace(n,t,kind); }
/** Men of o's armies out against `vs` (or all of them in the field). */
export function menAgainst(o: number, vs?: number){ let k=0; for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const a=$L[$i]; if (a.o===o && a.mode!==A_HOME && (vs===undefined || a.enemy===vs)) k+=a.men; } return k; }
/** How the fighting with o is going for n: above 0 winning, below 0 losing. */
export function outlook(n: Nation, o: number){
  const M=W.M, mine=occupiedCount(n.id,o), theirs=occupiedCount(o,n.id);
  const field=menAgainst(n.id,o), other=menAgainst(o,n.id);
  return 0.6*dlog((n.soldiers+1)/(W.nations[o].soldiers+1)) + (mine-theirs)/Math.max(2,mine+theirs) + (field-other)/(field+other+5) - (W.kills[o*M+n.id]-W.kills[n.id*M+o])/(W.kills[o*M+n.id]+W.kills[n.id*M+o]+10);
}
/** Ticks since the war between a and b began (0 at peace). */
export const warAge = (a: number, b: number) => W.wars[a*W.M+b] ? W.tickN-W.warSince[a*W.M+b] : 0;
/** A bot weighing peace with o: it holds out while it thinks it can win, and gives in when it is in trouble; a long war wears it down. */
export function wantsPeace(n: Nation, o: number){
  return outlook(n,o) + (W.srand()-0.5)*0.5 - Math.min(1,warAge(n.id,o)/6000) < 0;
}
/** Why a can't propose an alliance to b, or null. Since v163 an alliance brings b into a's coalition: only the coalition's leader (or a kingdom
    in none, which then founds one and leads it) may invite, and only a kingdom in no coalition, not quarrelling with any member. */
export function allyProblem(a: number, b: number): string | null {
  const A=W.nations[a], B=W.nations[b];
  if (!A?.alive || !B?.alive || !b || a===b) return 'That kingdom is gone';
  if (allied(a,b)) return 'You are already allies';
  if (atWar(a,b) || inCrisis(a,b) || inCrisis(b,a)) return 'Settle your quarrel first';
  const L=coalLeadOf(a);
  if (L && L!==a) return `Only ${W.nations[L].name} can invite`;
  if (coalLeadOf(b)) return `${B.name} is in another coalition`;
  const ms=coalMembers(L);
  if (ms.length>=COALITION_MAX) return `Coalition full (${COALITION_MAX} kingdoms)`;
  for (let $i=0, $L=ms; $i<$L.length; $i++) { const m=$L[$i]; if (m!==a && (atWar(m,b) || inCrisis(m,b) || inCrisis(b,m))) return `${B.name} quarrels with ${W.nations[m].name}`; }
  return null;
}
/** What b says to joining a's coalition: null if it agrees, otherwise why not. */
export function allyAnswer(a: number, b: number): string | null {
  const B=W.nations[b], L=coalLeadOf(a), side=L ? coalMembers(L) : [a];
  if (W.tickN-W.grudge[b*W.M+a] < GRUDGE_TICKS) return `${B.name} holds a grudge`;
  if (side.reduce((k,o) => k+W.nations[o].strength,0) < B.strength*0.4) return `${B.name} thinks you're too weak`;
  return null;
}

/* ---------- a kingdom falls ---------- */
/** The loser's castle is lost: its land, buildings and people go to the winner; its gold and goods are lost. */
/** How long the winners of a war that broke a kingdom's castle hold their rightful claim to its unoccupied land: a real minute (since v123). */
export const CLAIM_TICKS=60*GAME_SPEED*10;
/** Kingdom `loser`'s castle is broken by `winner` (since v123): every kingdom at war with it wins with it. Each takes at once the regions it
    occupies (a contested one too, whole, as in a peace: since v201); the rest of its land goes free, its castle's region with it (since v201:
    before, that went to the winner), its buildings there burn, and for CLAIM_TICKS the winning side (the winner and its allies at war with
    the loser: since v196) holds a rightful claim to it: half price to settle. Its people on a winner's ground are that winner's; the rest are gone. */
export function annex(loser: number, winner: number){
  const L=W.nations[loser], M=W.M, cap=L.capTile>=0 ? L.capPlot : -1;
  const winners=[winner]; for (let o=1;o<M;o++) if (o!==winner && W.nations[o]?.alive && (W.wars[loser*M+o] || W.wars[o*M+loser])) winners.push(o);
  L.capTile=-1;   // so taking the ground below doesn't count as an ordinary sack
  W.humans=W.humans.filter(h => !(h.o===loser && h.gar)); W.garHp[loser]=[];   // (its castle's garrison is no more)
  wakeAll(loser);   // (its sleepers wake: they change hands as people, with the rest)
  for (let q=0;q<NP;q++) if (pOwner[q]===loser && pType[q]===B_BARRACKS) ignite(q);   // (its barracks burn: a kingdom's army is only what its own barracks raise)
  if (cap>=0) for (let $i=0, $L=[cap,cap+1,cap+PW,cap+PW+1]; $i<$L.length; $i++) { const k=$L[$i]; ignite(k); }
  W.armies=W.armies.filter(x => x.o!==loser);
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.enemy===loser) standDown(x); }
  W.ships=W.ships.filter(s => s.o!==loser); W.invasions=W.invasions.filter(i => i.a!==loser);
  L.gold=0; L.stock=[0,0,0];
  for (let r=1;r<RG.n;r++) if (W.rOcc[r]===loser) freeRegion(r);
  // the winners take what they occupy; the rest is free land (the castle's region too, since v201), rightfully theirs to settle for a while
  const held=new Set<number>();
  for (let r=1;r<RG.n;r++){
    const x=W.rOcc[r]; if (!x || !winners.includes(x)) continue;
    if (W.rOwner[r]===loser){ cedeRegion(r,x); held.add(r); continue; }
    if (W.rOwner[r] || W.rCount[r*M+loser]<=0) continue;
    // a contested region it occupies, with the loser's land in it (since v201; before, that stayed occupied for ever, the loser gone): as in a
    // peace, it goes whole to its occupier; while another enemy of the occupier's has land there too, the loser's ground alone, the rest held on
    let other=0; for (let k=1;k<M;k++) if (k!==x && k!==loser && W.rCount[r*M+k]>0){ other=k; break; }
    if (!other){ freeRegion(r); cedeRegion(r,x); held.add(r); continue; }
    for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (owner[t]===loser) setOwner(t,x,true); }
  }
  for (let o=1;o<M;o++){ const i=loser*M+o, j=o*M+loser; W.ally[i]=W.ally[j]=W.offers[i]=W.offers[j]=W.atWar[i]=W.atWar[j]=W.wars[i]=W.wars[j]=W.aggr[i]=W.aggr[j]=W.lost[i]=W.lost[j]=W.ready[i]=W.ready[j]=0; }
  // its people: on a winner's ground they are that winner's, the rest are gone
  W.humans=W.humans.filter(h => {
    if (h.o!==loser) return true;
    const o=owner[tileOf(h.x,h.y)]; if (!winners.includes(o)) return false;
    release(h); h.o=o; h.post=-1; h.site=-1; h.war=-1; h.boat=-1; h.foe=-1; h.aim=-1; h.brave=-1; h.calm=0; h.work=-1; h.base=-1; h.duel=-1;
    h.task=TASK_ROAM; h.path=[]; h.wait=0; h.tx=h.x; h.ty=h.y;
    return true;
  });
  if (L.alive){ L.alive=false; for (let $i=0, $L=W.attacks; $i<$L.length; $i++) { const A=$L[$i]; if (A.att===loser) A.done=true; } on.eliminated(loser,winner); }
  const freed=new Set<number>();
  // (since v205 only the box round every tile it ever held, row by row: the same tiles in the same order as the whole map's 1.2 million, which
  // were a 10-20 ms tick part when a kingdom fell)
  if (L.x1>=L.x0) for (let y=L.y0;y<=L.y1;y++) for (let t=y*TW+L.x0, e=y*TW+L.x1;t<=e;t++) if (owner[t]===loser){ if (region[t]) freed.add(region[t]); setOwner(t,0); }
  // the rightful claim (half price, shown green) is the winning side's alone (since v196): the castle's stormer, and its allies in the war. A
  // kingdom at war with the loser on its own, in another war, takes what it occupies (above), but has no claim to the rest
  const until=W.tickN+CLAIM_TICKS, side=winners.filter(o => o===winner || allied(o,winner));
  for (const r of freed) if (!held.has(r)) for (let $i=0, $L=side; $i<$L.length; $i++) { const w=$L[$i]; W.rRight[r*M+w]=until; }
  staleOccupations();
  for (let o=1;o<M;o++){ let any=0; for (let k=1;k<M;k++) if (W.wars[o*M+k]) any=1; warring[o]=any; }
  census();
  on.annexed(loser,winner);
  for (let $i=0, $L=winners; $i<$L.length; $i++) { const w=$L[$i]; if (w!==winner) on.annexed(loser,w); }
}
/** Occupations that no longer stand for anything are lifted (since v201): of a controlled region whose owner its occupier is not at war with,
    of a contested one with no ground left in it held by its occupier. A kingdom's fall is where they came from. */
export function staleOccupations(){
  const M=W.M;
  for (let r=1;r<RG.n;r++){
    const a=W.rOcc[r]; if (!a) continue;
    const d=W.rOwner[r];
    if (d){ if (!W.atWar[a*M+d] || !W.nations[a]?.alive) freeRegion(r); continue; }
    let any=false; for (let i=RG.start[r];i<RG.start[r+1];i++) if (occ[RG.tiles[i]]===a){ any=true; break; }
    if (!any || !W.nations[a]?.alive){ freeRegion(r); recheckRegion(r); }
  }
}
/** Has kingdom a a rightful claim to region r (it broke the castle of the kingdom that held it, under a minute ago)? */
export const rightful=(r: number, a: number) => W.rRight.length>1 && W.rRight[r*W.M+a]>W.tickN;

/* ---------- the armies ---------- */
/** Where army x stands at home, and the way it faces: beside its lead barracks, on the first side (south, north, east, west) where the
    whole phalanx stands on open ground of its own (not on the castle or another building); in front of it if none is clear.
    [front-rank middle x, y, facing x, y]. */
function homeSpot(x: Army): [number, number, number, number] { homeSpotAt(x); return [HS[0],HS[1],HS[2],HS[3]]; }
/** homeSpot left in HS (since v185 worked out with no lists made: the modules' corners, the four sides and the points looked at on each were
    lists, made for every army at home every BOOK ticks). */
const HS=new Float64Array(4);
function homeSpotAt(x: Army){
  let u=unitAt(x.id); if (!u) for (let $i=0, $L=x.plots; $i<$L.length; $i++){ const q=$L[$i]; const v=unitAt(q); if (v){ u=v; break; } }
  if (!u){ HS[0]=x.x; HS[1]=x.y; HS[2]=0; HS[3]=1; return; }
  let F=1; for (let $i=0, $L=x.rows; $i<$L.length; $i++) { const r=$L[$i]; if (r.length>F) F=r.length; }
  const half=(F-1)/2*FILE_GAP+1.5, deep=Math.max(0,depthAll(x)-1)*RANK_GAP;
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for (let $i=0, $L=u.plots; $i<$L.length; $i++){ const q=$L[$i]; const px=(q%PW)*8, py=((q/PW)|0)*8; if (px<left) left=px; if (px>right) right=px; if (py<top) top=py; if (py>bottom) bottom=py; }
  right+=8; bottom+=8;
  const mx=(left+right)/2, my=(top+bottom)/2;
  // the sides in turn: [mx, bottom+3+deep, 0, 1], [mx, top-3-deep, 0, -1], [right+3+deep, my, 1, 0], [left-3-deep, my, -1, 0]; the ranks stand
  // behind the front, toward the barracks; a side is clear if each of its six points is open ground of x's own
  let pick=0;
  sides: for (let s=0;s<4;s++){
    const fx=s<2 ? mx : s===2 ? right+3+deep : left-3-deep, fy=s===0 ? bottom+3+deep : s===1 ? top-3-deep : my, dx=s<2 ? 0 : s===2 ? 1 : -1, dy=s===0 ? 1 : s===1 ? -1 : 0, rx=-dy, ry=dx;
    for (let ai=0;ai<3;ai++){
      const a=ai===0 ? -half : ai===1 ? 0 : half;
      for (let bi=0;bi<2;bi++){
        const b=bi===0 ? 0 : deep, px=fx+rx*a-dx*b, py=fy+ry*a-dy*b, t=tileOf(px,py);
        if (px<0 || py<0 || px>=TW*2 || py>=TH*2 || !isLand[t] || owner[t]!==x.o) continue sides;
        const q=((py/8)|0)*PW+((px/8)|0), ty=pType[q]; if (ty===B_CASTLE || ty===B_CPART || (isStructure(ty) && !u.plots.includes(q))) continue sides;
      }
    }
    pick=s; break;
  }
  HS[0]=pick<2 ? mx : pick===2 ? right+3+deep : left-3-deep; HS[1]=pick===0 ? bottom+3+deep : pick===1 ? top-3-deep : my;
  HS[2]=pick<2 ? 0 : pick===2 ? 1 : -1; HS[3]=pick===0 ? 1 : pick===1 ? -1 : 0;
}
/** The armies follow the barracks: one for each order group (or barracks on its own), found again by any of its plots. */
const plotArmy: (Army | undefined)[]=[], plotArmyK: number[]=[];   // (army by plot, filled and emptied every tick: since v152, a new Map every tick before)
let syncKey: { armies: Army[] | null, n: number, gen: number, groups: number }={ armies:null, n:-1, gen:-1, groups:-1 };
/** A fingerprint of the order groups (kingdom and plots of each member). */
function groupsSig(){
  let h=W.groups.length;
  for (let $i=0, $L=W.groups; $i<$L.length; $i++){ const g=$L[$i]; h=(Math.imul(h^g.o,16777619)+g.members.length)>>>0; for (let $i=0, $L=g.members; $i<$L.length; $i++) { const m=$L[$i]; for (let $i=0, $L=m; $i<$L.length; $i++) { const q=$L[$i]; h=(Math.imul(h^q,16777619))>>>0; } } }
  return h;
}
function syncArmies(){
  // (since v183 skipped while nothing it reads has changed: the same armies, the same barracks armies, the same order groups; it was done in
  // full every tick, and its result is the same)
  const gs=groupsSig();
  if (syncKey.armies===W.armies && syncKey.n===W.armies.length && syncKey.gen===unitsGen && syncKey.groups===gs) return;
  for (let $i=0, $L=plotArmyK; $i<$L.length; $i++) { const q=$L[$i]; plotArmy[q]=undefined; } plotArmyK.length=0;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; for (let $i=0, $L=x.plots; $i<$L.length; $i++){ const q=$L[$i]; if (plotArmy[q]===undefined) plotArmyK.push(q); plotArmy[q]=x; } }
  const byPlot={ get: (q: number) => plotArmy[q] };
  const seen=new Set<Army>(), seenIds=new Set<number>(), keep: Army[]=[];
  for (let $i=0, $L=W.nations; $i<$L.length; $i++){ const n=$L[$i];
    if (!n.alive) continue;
    for (let $i=0, $L=units[n.id] ?? []; $i<$L.length; $i++){ const u=$L[$i];
      if (groupLead(n.id,u.key)!==u.key) continue;
      const plots: number[]=[]; for (let $i=0, $L=groupKeys(n.id,u.key); $i<$L.length; $i++){ const k=$L[$i]; const v=unitAt(k); if (v) for (let $i=0, $L=v.plots; $i<$L.length; $i++) { const p=$L[$i]; plots.push(p); } }
      let x: Army | undefined;
      for (let $i=0, $L=u.plots; $i<$L.length; $i++){ const q=$L[$i]; const y=byPlot.get(q); if (y && !seen.has(y) && y.o===n.id){ x=y; break; } }
      if (!x) for (let $i=0, $L=plots; $i<$L.length; $i++){ const q=$L[$i]; const y=byPlot.get(q); if (y && !seen.has(y) && y.o===n.id){ x=y; break; } }
      if (!x){ x={ id:u.key, o:n.id, plots, x:u.x, y:u.y+4, fx:0, fy:1, mode:A_HOME, order:O_NONE, goal:0, enemy:0, path:[], foe:-1, rows:[], spearRows:0, phase:0, since:0, men:0, safe:0, stand:false, hitAt:-1e9, leader:-1, trail:[], stuck:0, near:Infinity, roll:0, rollAt:0, coming:[], via:[], viaAt:-1e9, next:null, lastFoe:-1, garrison:false, crew:[], host:-1, guests:[], lent:[], mn:[], pend:[], clash:undefined, aDeal:undefined, aBlow:undefined, aShot:undefined, aTake:undefined, pkTake:undefined, pkBack:undefined, pkRegen:undefined, pkForage:undefined, pkDeep:undefined, pkFew:undefined, pkMany:undefined, pkSiege:undefined, pkHold:undefined }; }
      if (seenIds.has(x.id)) x.id=u.key;   // (two with one name: the new one takes its lead's; the ids of those kept so far, since v152: a search of every army before)
      x.plots=plots; seen.add(x); seenIds.add(x.id); keep.push(x);
    }
  }
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.garrison && W.nations[x.o]?.alive){ seen.add(x); keep.push(x); } }   // (a castle's garrison has no barracks: it is kept while it is out)
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (!seen.has(x)){ for (let $i=0, $L=W.humans; $i<$L.length; $i++) { const h=$L[$i]; if (h.war===x.id && h.o===x.o) h.war=-1; } } }   // (its barracks are gone: its men are on their own)
  W.armies=keep.sort((a,b) => a.o-b.o || a.id-b.id);
  armyById.clear(); for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; armyById.set(x.id,x); }
  syncKey={ armies:W.armies, n:W.armies.length, gen:unitsGen, groups:gs };
}
/** Soldiers out with an army that is no longer theirs (since v153): an army's barracks change while it is out (a module built or lost moves
    the barracks' name, a group of barracks is split up), and the men of a barracks that left it went on bearing its name. No army led
    them, and their own barracks' army, at home, never called them in: they stood outside for good, and Home did nothing ('It is at home').
    Now each rides back to his own barracks' army, home or in the field, as reinforcements do. One whose barracks place was lost while he
    was out (the barracks burnt or shrank) is on his own, as when an army's barracks are all gone, and is given a place again like any
    soldier without one (brought in to the castle first if he stands on an enemy's ground, where a man without an army can't stand). */
function strays(){
  for (let o=0;o<soldiersOf.length;o++){ const S=soldiersOf[o]; for (let i=0;i<S.length;i++){ const h=S[i];   // (by index: the lists within the list made garbage at every man; since v185)
    if (h.war<0 || h.militia || h.gar) continue;
    const x=armyById.get(h.war);
    if (x && (x.garrison || (h.base>=0 && x.plots.includes(h.base)))) continue;   // (his own army's: all is well)
    if (x && x.guests.some(g => armyById.get(g)?.lent.includes(h.id))) continue;   // (lent to the battle of the army x, with his own army)
    if (h.base>=0){
      let y: Army | undefined; for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const a=$L[$i]; if (a.o===h.o && !a.garrison && a.plots.includes(h.base)){ y=a; break; } }
      if (!y) continue;   // (his barracks gone this tick: he loses his place there, and is seen to then)
      h.war=y.id; h.foe=-1; if (h.duel>=0) unbind(h); h.path=[];
      if (!y.coming.includes(h.id)) y.coming.push(h.id);
      continue;
    }
    const t=tileOf(h.x,h.y), o=owner[t], n=W.nations[h.o];
    if (o && o!==h.o && W.atWar[o*W.M+h.o] && n.capTile>=0){ const [dx,dy]=doorOf(n); h.x=dx; h.y=dy; h.tx=dx; h.ty=dy; }
    h.war=-1; h.foe=-1; if (h.duel>=0) unbind(h); h.path=[]; h.task=TASK_ROAM;
  } }
}
/** The units of army x's barracks, each once, in the order of its plots (a garrison has none: its crew are its men). */
const UNITS_OF: Unit[]=[];
function unitsOf(x: Army): Unit[] {
  const out=UNITS_OF; let n=0;   // (written over in place, its length set at the end: since v185; emptied first, it let go of its room every army, every tick)
  if (!x.garrison) for (let j=0;j<x.plots.length;j++){ const u=unitAt(x.plots[j]); if (u && !seenIn(out,n,u)) out[n++]=u; }
  if (out.length!==n) out.length=n;
  return out;
}
const COMING=new StampSet();
/** The soldiers of army x: everyone of its barracks. */
function membersOf(x: Army): Human[] {
  if (x.garrison){ const out: Human[]=[]; for (let $i=0, $L=x.crew; $i<$L.length; $i++){ const id=$L[$i]; const h=byId.get(id); if (h) out.push(h); } return out; }
  // (each barracks once, in the order of the plots; by index, with no set made for it: since v185)
  const out: Human[]=[], done=MEMBERS_SEEN; let nd=0;
  for (let j=0;j<x.plots.length;j++){ const u=unitAt(x.plots[j]); if (!u || seenIn(done,nd,u)) continue; done[nd++]=u; const M=u.members; for (let i=0;i<M.length;i++) out.push(M[i]); }
  return out;
}
const MEMBERS_SEEN: Unit[]=[];
/** Is u among the first n of list L (a list kept for the purpose, written over in place: its length means nothing)? */
function seenIn(L: Unit[], n: number, u: Unit){ for (let k=0;k<n;k++) if (L[k]===u) return true; return false; }
const fit = (h: Human) => h.hp>0 && !indoors(h) && !switching(h) && h.boat<0;
/** How many files a phalanx of n men has: wide and shallow. */
/** The priority line of a man: spearmen fight in front, pikes behind them (since v131), archers stand at the back. */
export const lineOf = (h: Human) => h.arch ? LINE_ARCHER : isPike(h) ? LINE_PIKE : LINE_SPEAR;
/** The kind of rows a man stands in: 0 the spearmen's, 1 the pikes', 2 the archers'. */
const kindOf = (h: Human) => h.arch ? 2 : isPike(h) ? 1 : 0;
/** The kind of a row: its men's (every row holds men of one kind, tidyRows sees to it: since v195; it went by its first man before, and a man
    whose kind changed in the ranks stayed in his row, so spearmen could stand among the archers, an archer in the front line). */
function rowKind(row: number[]){ for (let $i=0, $L=row; $i<$L.length; $i++) { const id=$L[$i]; if (id){ const h=byId.get(id); return h ? kindOf(h) : 0; } } return 0; }
/** Keeps x's rows to its men. A formation is rows of at most WIDTH men, each row of one kind, in the order of the priority lines:
    the front line, a row of spearmen (line 1); right behind it the pikes' rows (line 2: a pike strikes from the second row, over the front
    line's shoulders); then the rest of the spearmen's rows, the front line's reserve; then one empty row (kept for line 3), then the archers'
    rows (line 4). (Since v195 the pikes stand second: they stood behind every spearmen's row, and with more than ten spearmen they stood in
    the fourth row or further back, where no pike reaches the enemy.) An army without spearmen has its pikes in front, one without either
    its archers. Rows are kept full from the back: a gap in a row is filled by the nearest man of the last row of his kind (he steps forward),
    and the last row closes up; newcomers join the last row of their kind. In a battle the front row is the fighting row and is left as it is
    in a melee phase: its fallen leave gaps, and only when every man of it is down does the next row move up into the fighting zone. When the
    last row of spearmen and pikes falls the archers stay where they are (the enemy comes to them): the army's front falls back to their row. */
/** Moves the professionals (elites) of a line's rows (the rows of one kind, in their order) to its front, the levy behind them, keeping
    each row's length and every man's order otherwise (since v162: the professionals are the first to fight). Does nothing when no elite
    stands behind a levy man. Whether it moved anyone. */
function elitesFirst(rows: number[][]): boolean {   // (since v186 no lists made: a list kept, and no copy of the rows)
  let levy=false, due=false;
  for (let r=0;r<rows.length && !due;r++){ const row=rows[r]; for (let i=0;i<row.length;i++){ const id=row[i]; if (!id) continue; const e=(byId.get(id)?.elite ?? 0)>0; if (!e) levy=true; else if (levy){ due=true; break; } } }
  if (!due) return false;
  const all=EIDS; let n=0;   // (the professionals in their order, then the rest in theirs)
  for (let r=0;r<rows.length;r++){ const row=rows[r]; for (let i=0;i<row.length;i++){ const id=row[i]; if (id && (byId.get(id)?.elite ?? 0)>0) all[n++]=id; } }
  for (let r=0;r<rows.length;r++){ const row=rows[r]; for (let i=0;i<row.length;i++){ const id=row[i]; if (id && !((byId.get(id)?.elite ?? 0)>0)) all[n++]=id; } }
  let j=0; for (let r=0;r<rows.length;r++){ const row=rows[r]; for (let i=0;i<row.length;i++) if (row[i]) row[i]=all[j++]; }
  return true;
}
/** Rows by kind (S the spearmen's, P the pikes', A the archers', each in its order) into R in the order of the lines, front (a fighting row
    kept in its place: a spearmen's or pikes' row leads, an archers' row stays at the head of the archers) first: the front line, the pikes,
    the spearmen behind them, the archers. How many melee rows (spearmen's and pikes') that makes. */
function lineUp(R: number[][], front: number[] | null, fk: number, S: number[][], P: number[][], A: number[][]){
  let n=0, s0=0;
  if (front && fk<2) R[n++]=front;   // (the fighting row, as it stands)
  else if (S.length){ R[n++]=S[0]; s0=1; }   // (the front line)
  for (let r=0;r<P.length;r++) R[n++]=P[r];
  for (let r=s0;r<S.length;r++) R[n++]=S[r];
  const melee=n;
  if (front && fk===2) R[n++]=front;
  for (let r=0;r<A.length;r++) R[n++]=A[r];
  if (n<R.length) R.length=n;
  return melee;
}
const KROW: number[]=[];   // (the kind of each man of a row, as tidyRows goes)
const EIDS: number[]=[];
/** Is any man in row (a place not 0)? */
function anyMan(row: number[]){ for (let i=0;i<row.length;i++) if (row[i]) return true; return false; }
/** Row closed up in place: its men in their order, the empty places gone (as row.filter(id => id), but no new list). */
function closeUp(row: number[]){ let j=0; for (let i=0;i<row.length;i++){ const id=row[i]; if (id) row[j++]=id; } if (j<row.length) row.length=j; }
const KINDS: number[][][]=[[],[],[]], LOOSE: number[][]=[[],[],[]];   // (tidyRows's lists, reused every call)
const ALIVE=new StampSet(), PLACED=new StampSet(), LEFT=new StampSet();   // (LEFT: men taken out of a row not of their kind, since v195)   // (reused every call: no garbage; since v112; StampSets since v152)
function tidyRows(x: Army, men: Human[]){
  TIDY_HIT=null;
  if (x.mode!==A_BATTLE && sameAsLast(x,men)){ x.spearRows=TIDY.get(x)!.spear; x.men=men.length; TIDY_HIT=x; return; }   // (as tidyAlready found it last: it would find the same)
  const alive=ALIVE; alive.clear(); for (let $i=0, $L=men; $i<$L.length; $i++) { const h=$L[$i]; alive.add(h.id); }
  if (x.mode!==A_BATTLE && tidyAlready(x,men)){ keepTidy(x,men); TIDY_HIT=x; return; }   // (as they stand, its professionals put first: each row is of one kind, so that changes no row's kind; since v195 kept at once, as rows it changed were not before)
  // the fighting row holds its men through a melee phase (gaps stay gaps); between the melee phases every row closes up and the front row is
  // filled to the combat width from the rows behind (since v108: no melee of one or two men with whole rows idle behind them)
  const placed=PLACED, frozen=x.mode===A_BATTLE && x.phase===PH_MELEE, hadSpears=x.spearRows; placed.clear();
  // each man of the rows one of its men, in them once, and of his row's kind: the kind most of its men are (ties to the line nearer the
  // front); one of another kind (a soldier placed anew as an archer, say) leaves it, to join his own kind's rows as a newcomer (since v195)
  const KR=KROW;
  for (let $i=0, $L=x.rows; $i<$L.length; $i++){ const row=$L[$i];
    let c0=0, c1=0, c2=0;
    for (let i=0;i<row.length;i++){ const id=row[i]; if (!id) continue; if (!alive.has(id) || placed.has(id)){ row[i]=0; continue; } const h=byId.get(id), k=h ? kindOf(h) : 0; KR[i]=k; if (k===0) c0++; else if (k===1) c1++; else c2++; placed.add(id); }
    if ((c0>0 ? 1 : 0)+(c1>0 ? 1 : 0)+(c2>0 ? 1 : 0)<2) continue;
    const rk=c0>=c1 && c0>=c2 ? 0 : c1>=c2 ? 1 : 2;
    for (let i=0;i<row.length;i++) if (row[i] && KR[i]!==rk){ LEFT.add(row[i]); row[i]=0; }
  }
  const front=frozen && x.rows.length && anyMan(x.rows[0]) ? x.rows[0] : null;   // the fighting row, while a man of it stands
  const kinds=KINDS; kinds[0].length=0; kinds[1].length=0; kinds[2].length=0;   // the rows behind it: spearmen's, pikes', archers'
  for (let $i=0, $L=x.rows; $i<$L.length; $i++){ const row=$L[$i]; if (row===front) continue; if (anyMan(row)) kinds[rowKind(row)].push(row); }
  const loose=LOOSE; loose[0].length=0; loose[1].length=0; loose[2].length=0; for (let $i=0, $L=men; $i<$L.length; $i++) { const h=$L[$i]; if (!placed.has(h.id) || LEFT.has(h.id)) loose[kindOf(h)].push(h.id); }
  LEFT.clear();
  for (let k=0;k<3;k++){
    const rows=kinds[k];
    // gaps are filled from the last row, by its man nearest across; the last row closes up
    for (let r=0;r<rows.length;r++){
      const row=rows[r];
      for (let i=0;i<row.length;i++){
        if (row[i]) continue;
        while (rows.length-1>r && !anyMan(rows[rows.length-1])) rows.pop();
        if (rows.length-1<=r) break;
        const last=rows[rows.length-1], at=i-(row.length-1)/2; let bj=-1, bd=Infinity;
        for (let j=0;j<last.length;j++){ if (!last[j]) continue; const d=Math.abs(j-(last.length-1)/2-at); if (d<bd){ bd=d; bj=j; } }
        row[i]=last[bj]; last[bj]=0;
      }
    }
    while (rows.length && !anyMan(rows[rows.length-1])) rows.pop();
    if (rows.length) closeUp(rows[rows.length-1]);
    for (let r=0;r<rows.length-1;r++) if (rows[r].length<WIDTH){ closeUp(rows[r]); while (rows[r].length<WIDTH && rows[rows.length-1].length && rows.length-1>r){ rows[r].push(rows[rows.length-1].pop()!); if (!rows[rows.length-1].length) rows.pop(); } }
    for (let $i=0, $L=loose[k]; $i<$L.length; $i++){ const id=$L[$i]; if (!rows.length || rows[rows.length-1].length>=WIDTH) rows.push([]); rows[rows.length-1].push(id); }
  }
  if (x.mode!==A_BATTLE) for (let k=0;k<3;k++) elitesFirst(kinds[k]);   // (since v162: outside a battle the professionals take the front of their line)
  // (x.rows set afresh in place, in the order of the lines: all its rows are in kinds or front by now)
  x.spearRows=lineUp(x.rows,front,front ? rowKind(front) : -1,kinds[0],kinds[1],kinds[2]);   // (the melee rows: spearmen's and pikes')
  // the spearmen and pikes are gone: the archers hold their ground, and the front is theirs (in any phase of the battle: since v195; when
  // the last of them fell between the melees, to arrows, the archers walked up to where they had stood, into the enemy)
  if (x.mode===A_BATTLE && hadSpears>0 && !x.spearRows && x.rows.length){ const back=(hadSpears+1)*RANK_GAP; x.x-=x.fx*back; x.y-=x.fy*back; }
  x.men=men.length;
}
/* What tidyAlready last found in order, by army (since v193): its rows (the ids, row by row), its men in their order, each man's archer's
   mark and elite, and the counts it set. tidyAlready reads nothing else (the kind of a row is its first man's, by his archer's mark and
   elite; the professionals first by elite; each man as the people by id have him), so with all of them the same at the next look, and each man
   still the one of his id, it would find the rows in order again and change nothing: the look is skipped, the counts set as before. Every man of an army on the march looked up four or five times a tick by id before,
   in tables as long as the ids (the ids of everyone ever born: far longer than the people alive). The men in the order of the rows are kept
   too, for armyLast (the man of each place, without a look by id: the place's id checked against the one kept, as it goes). */
interface TidySnap { ids: Int32Array; lens: Int32Array; nr: number; men: Human[]; arch: Uint8Array; elite: Int32Array; refs: Human[]; spear: number; }
const TIDY=new WeakMap<Army, TidySnap>();
/** The army whose rows tidyRows found in order this time (its TidySnap describes them as they stand): armyLast may take its men from it. */
let TIDY_HIT: Army | null=null;
function sameAsLast(x: Army, men: Human[]){
  const s=TIDY.get(x); if (!s) return false;
  const R=x.rows; if (R.length!==s.nr || men.length!==s.men.length) return false;
  const ids=s.ids, lens=s.lens; let k=0;
  for (let r=0;r<R.length;r++){ const row=R[r]; if (row.length!==lens[r]) return false; for (let i=0;i<row.length;i++) if (row[i]!==ids[k++]) return false; }
  const M=s.men, A=s.arch, E=s.elite;
  for (let i=0;i<men.length;i++){ const h=men[i]; if (h!==M[i] || (h.arch ? 1 : 0)!==A[i] || h.elite!==E[i] || !byId.live(h)) return false; }   // (and each still the one of his id: a man let go of without leaving his barracks' list is not, and tidyAlready finds his row's kind without him)
  return true;
}
function keepTidy(x: Army, men: Human[]){
  const R=x.rows; let n=0; for (let r=0;r<R.length;r++) n+=R[r].length;
  let s=TIDY.get(x);
  if (!s){ s={ ids:new Int32Array(Math.max(16,n)), lens:new Int32Array(Math.max(4,R.length)), nr:0, men:[], arch:new Uint8Array(Math.max(16,men.length)), elite:new Int32Array(Math.max(16,men.length)), refs:[], spear:0 }; TIDY.set(x,s); }
  if (s.ids.length<n) s.ids=new Int32Array(n*2);
  if (s.lens.length<R.length) s.lens=new Int32Array(R.length*2);
  if (s.arch.length<men.length){ s.arch=new Uint8Array(men.length*2); s.elite=new Int32Array(men.length*2); }
  const ids=s.ids, refs=s.refs; let k=0;
  for (let r=0;r<R.length;r++){ const row=R[r]; s.lens[r]=row.length; for (let i=0;i<row.length;i++){ const id=row[i]; ids[k]=id; refs[k]=byId.get(id) as Human; k++; } }   // (never missing: every id of the rows is one of its men's)
  if (refs.length!==k) refs.length=k;
  s.nr=R.length;
  const M=s.men; for (let i=0;i<men.length;i++){ const h=men[i]; M[i]=h; s.arch[i]=h.arch ? 1 : 0; s.elite[i]=h.elite; }
  if (M.length!==men.length) M.length=men.length;
  s.spear=x.spearRows;
}
/** Out of a battle, are x's rows already as tidyRows leaves them: every man of them one of its men (ALIVE) and in them once, every one of its
    men in them, no gaps, each row of one kind, the rows in the order of the lines (lineUp), and each full but the last of its kind? Then all
    tidying would do is put its professionals first: that is done, and its counts set, and it is true (since v182: a settled formation was
    taken apart and put together again every tick). */
function tidyAlready(x: Army, men: Human[]){
  const placed=PLACED; placed.clear();
  const R=x.rows, K=KINDS; K[0].length=0; K[1].length=0; K[2].length=0;
  for (let r=0;r<R.length;r++){
    const row=R[r]; if (!row.length || row.length>WIDTH) return false;
    let rk=-1;
    for (let i=0;i<row.length;i++){
      const id=row[i]; if (!id || !ALIVE.has(id) || placed.has(id)) return false; placed.add(id);
      const h=byId.get(id), k=h ? kindOf(h) : 0; if (rk<0) rk=k; else if (k!==rk) return false;   // (a row of two kinds)
    }
    const L=K[rk]; if (L.length && L[L.length-1].length<WIDTH) return false;   // (a row short of the width with another of its kind behind it)
    L.push(row);
  }
  for (let $i=0, $L=men; $i<$L.length; $i++) { const h=$L[$i]; if (!placed.has(h.id)) return false; }
  // the order of the lines: the front line (the spearmen's first row), the pikes, the rest of the spearmen, the archers
  const S=K[0], P=K[1], A=K[2]; let r=0;
  if (S.length && R[r++]!==S[0]) return false;
  for (let j=0;j<P.length;j++) if (R[r++]!==P[j]) return false;
  for (let j=1;j<S.length;j++) if (R[r++]!==S[j]) return false;
  for (let j=0;j<A.length;j++) if (R[r++]!==A[j]) return false;
  for (let k=0;k<3;k++) elitesFirst(K[k]);
  x.spearRows=S.length+P.length; x.men=men.length;
  return true;
}
/** How many rows behind the front row r of x stands: the archers' rows stand one empty row behind the spearmen's. */
const depthOf = (x: Army, r: number) => r<x.spearRows || !x.spearRows ? r : r+1;
/** How deep x's formation is, in rows (the empty one too). */
const depthAll = (x: Army) => x.rows.length ? depthOf(x,x.rows.length-1)+1 : 0;
/** The place of the man in row r, place i of army x, in pixels: a formation standing square, or a marching column whose rows follow the trail of its head. */
function slotOf(x: Army, r: number, i: number): [number, number] { slotAt(x,r,i); return [SXY[0],SXY[1]]; }
/** slotOf without the pair: the place left in SXY (for the walk of every man of every army, every tick: no garbage; since v182; since v185
    in an array of doubles, as a pair of numbers kept outside a function each made a new number every time). */
const SXY=new Float64Array(2);
function slotAt(x: Army, r: number, i: number){
  const L=x.rows[r]?.length ?? 1, j=depthOf(x,r);
  if (x.mode===A_MARCH && nRanks>j){
    const b=j*4, px=RANKS[b], py=RANKS[b+1], dx=RANKS[b+2], dy=RANKS[b+3], s=(i-(L-1)/2)*MARCH_GAP;
    SXY[0]=px-dy*s; SXY[1]=py+dx*s; return;
  }
  const rx=-x.fy, ry=x.fx, s=(i-(L-1)/2)*FILE_GAP, b=j*RANK_GAP;
  SXY[0]=x.x+rx*s-x.fx*b; SXY[1]=x.y+ry*s-x.fy*b;
}
/** Where each rank of a marching column stands, and the way it faces: along the trail its head has left, a rank every RANK_GAP behind. (Worked out once a tick for the army being moved.)
    Rank j at RANKS[4j..4j+3]: x, y and the way it faces (since v185 in one array of doubles kept, a new list of new quadruples each time before). */
let RANKS=new Float64Array(256), nRanks=0;
function columnRanks(x: Army, ranks: number){
  nRanks=0; if (RANKS.length<ranks*4) RANKS=new Float64Array(Math.max(ranks*4,RANKS.length*2));
  const T=x.trail; let px=x.x, py=x.y, dx=x.fx, dy=x.fy, i=0, left=0;
  for (let j=0;j<ranks;j++){
    let need=j===0 ? 0 : RANK_GAP;
    // walk back along the trail `need` pixels
    while (need>1e-6){
      if (left<=1e-6){
        if (i+1>=T.length){ px-=dx*need; py-=dy*need; need=0; break; }   // (the trail runs out: straight back)
        const qx=T[i], qy=T[i+1]; i+=2;
        const L=hypot(px-qx,py-qy); if (L<1e-6) continue;
        dx=(px-qx)/L; dy=(py-qy)/L; left=L;
      }
      const st=Math.min(left,need); px-=dx*st; py-=dy*st; left-=st; need-=st;
    }
    const k=nRanks*4; RANKS[k]=px; RANKS[k+1]=py; RANKS[k+2]=dx; RANKS[k+3]=dy; nRanks++;
  }
}
/** Is pixel (x,y) on a castle (its walls: nobody walks across them)? */
function onCastle(x: number, y: number){
  if (x<0 || y<0 || x>=TW*2 || y>=TH*2) return false;
  const q=((y/8)|0)*PW+((x/8)|0), ty=pType[q]; return ty===B_CASTLE || ty===B_CPART;
}
/** A man walks to (gx,gy) at his pace (quicker if he has fallen behind), over land and water (he rows), and round a castle's walls: when they
    stand in his way he heads for the corner of the castle that makes the shortest way round, so he never dithers along a wall. */
/** Does the segment a→b pass into the rectangle (x0,y0)-(x1,y1)? (Liang–Barsky; touching an edge is not passing in.) */
function segBox(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number){
  let t0=0, t1=1; const dx=bx-ax, dy=by-ay;
  for (let e=0;e<4;e++){   // (the four edges in turn, written out: since v185, no arrays made for them at every call)
    const p=e===0 ? -dx : e===1 ? dx : e===2 ? -dy : dy, q=e===0 ? ax-x0 : e===1 ? x1-ax : e===2 ? ay-y0 : y1-ay;
    if (p===0){ if (q<=0) return false; continue; }
    const r=q/p; if (p<0){ if (r>t1) return false; if (r>t0) t0=r; } else { if (r<t0) return false; if (r<t1) t1=r; }
  }
  return t1-t0>1e-6;
}
/** A reinforcement's pace, pixels a second: RIDE_SP, slowed by rough ground as an army's march is (so half as fast again as an army there),
    as quick at sea as on open land; a professional by his trait (since v181: his pace, his ride, his ground). */
export const riderPace = (h: Human) => {
  const t=tileOf(h.x,h.y), tm=isLand[t] ? TMULT[terr[t]] || 1 : 1, P=h.elite ? PERKS[h.elite] : undefined;
  if (!P) return RIDE_SP/Math.sqrt(tm);
  const g=isLand[t] ? 1<<terr[t] : G_WATER, rough=(P.rough & g)!==0;
  return RIDE_SP/(rough && P.roughK===1 ? 1 : Math.sqrt(tm))*P.pace*P.ride*(rough ? P.roughK : 1);
};
/** The step a share f of an army's men gets of their trait's speed-up (since v131): all of them all of it, over half two thirds, 30% to half
    two fifths, fewer a fifth. */
const share = (f: number) => f>=1 ? 1 : f>0.5 ? 0.66 : f>=0.3 ? 0.4 : 0.2;
/** How much faster an army marches for its men's traits, on tile t (since v131; since v181 each its own): its quick men's pace, and its men
    at home on the ground there (a rough-ground k, or not slowed by it at all: k 1), each by the share of such men. */
export function fastPace(men: Human[], t=-1){
  if (!men.length) return 1;
  const g=t<0 ? 0 : isLand[t] ? 1<<terr[t] : G_WATER, tm=t<0 ? 1 : isLand[t] ? TMULT[terr[t]] || 1 : 1.6;
  let n=0, best=1, r=0, rk=0;
  for (let $i=0, $L=men; $i<$L.length; $i++){ const h=$L[$i];
    if (!h.elite) continue;
    const P=PERKS[h.elite];
    if (P.pace>1){ n++; if (P.pace>best) best=P.pace; }
    if (P.rough & g){ r++; rk=Math.max(rk,P.roughK===1 ? Math.sqrt(tm) : P.roughK); }
  }
  let k=1;
  if (n) k*=1+(best-1)*share(n/men.length);
  if (r && rk>1) k*=1+(rk-1)*share(r/men.length);
  return k;
}
/** A reinforcement rides a step toward (gx,gy). */
function ride(h: Human, gx: number, gy: number){
  const dx=gx-h.x, dy=gy-h.y, d=hypot(dx,dy); if (d<0.05) return;
  const st=Math.min(d,riderPace(h)*0.1); h.x+=dx/d*st; h.y+=dy/d*st;
}
/** A man walks a step toward (gx,gy), `quick` times his pace (the work in walkG: the goal handed over in an array of doubles, WG, since v185;
    as arguments of a call the compiler does not take in, they were made into new numbers each time, for every man of every army, every tick). */
const WG=new Float64Array(3);
function walk(h: Human, gx: number, gy: number, quick=1){ WG[0]=gx; WG[1]=gy; WG[2]=quick; walkG(h); }
function walkG(h: Human){
  const gx=WG[0], gy=WG[1], quick=WG[2];
  let dx=gx-h.x, dy=gy-h.y, d=hypot(dx,dy); if (d<0.05) return;
  const sp=pace(h)*(d>6 ? 1.6 : 1.1)*quick, st=Math.min(d,sp*0.1);
  let nx=h.x+dx/d*st, ny=h.y+dy/d*st;
  if (h.war<0 && onCastle(nx,ny) && !onCastle(h.x,h.y)){   // (men with an army go through a castle where they must, since v106: a battle by it is no siege, and nobody sticks at its walls)
    // round the walls: to the corner he can see that makes the shortest way on (from a corner whose way to the goal still crosses the
    // castle, on round by the next corner)
    const q=((ny/8)|0)*PW+((nx/8)|0), main=pType[q]===B_CASTLE ? q : pMain[q], e=1.2;
    const bx0=(main%PW)*8, by0=((main/PW)|0)*8, bx1=bx0+16, by1=by0+16;
    // (the corners worked out where wanted, no arrays or closures made at every step: since v185)
    let cx=NaN, cy=NaN, best=Infinity;
    for (let k=0;k<4;k++){
      const x=k===0 || k===3 ? bx0-e : bx1+e, y=k<2 ? by0-e : by1+e, to=hypot(x-h.x,y-h.y);
      if (to<0.3 || segBox(h.x,h.y,x,y,bx0,by0,bx1,by1)) continue;
      let on: number;
      if (!segBox(x,y,gx,gy,bx0,by0,bx1,by1)) on=hypot(gx-x,gy-y);
      else {
        on=Infinity;
        for (let i=0;i<2;i++){ const j=i===0 ? (k+1)%4 : (k+3)%4, x2=j===0 || j===3 ? bx0-e : bx1+e, y2=j<2 ? by0-e : by1+e; on=Math.min(on,hypot(x2-x,y2-y)+hypot(gx-x2,gy-y2)); }
      }
      const c=to+on; if (c<best){ best=c; cx=x; cy=y; }
    }
    if (!(best<Infinity)) return;
    dx=cx-h.x; dy=cy-h.y; d=hypot(dx,dy);
    if (d<0.05) return;
    const s2=Math.min(d,st); nx=h.x+dx/d*s2; ny=h.y+dy/d*s2;
    if (onCastle(nx,ny)) return;
  }
  if (!inField(h) && !mayStand(h,owner[tileOf(nx,ny)])) return;   // (a man of an army in the field may stand anywhere: the ground not looked up)
  h.x=nx; h.y=ny;
}

/* ---------- orders ---------- */
/** Where an army sent to region r goes: its flag, or in a capital's region (which has none) before the castle's gate. */
export function siteOf(r: number): [number, number] {
  const c=capitalIn(r); if (!c) return flagXY(r);
  const [gx,gy]=doorOf(W.nations[c]), px=gx, py=gy+6;
  if (isLand[tileOf(px,py)] && region[tileOf(px,py)]===r) return [px,py];
  // before the gate is the sea (a castle on the shore): the nearest dry ground of the region, clear of the castle (since v105: armies were
  // sent into the water there and stranded)
  const [cx,cy]=castleXY(W.nations[c]), tx=(px/2)|0, ty=(py/2)|0;
  let bx=px, by=py, bd=Infinity;
  for (let dy=-24;dy<=24;dy++) for (let dx=-24;dx<=24;dx++){
    const X=tx+dx, Y=ty+dy; if (X<0 || Y<0 || X>=TW || Y>=TH) continue;
    const t=Y*TW+X; if (!isLand[t] || region[t]!==r) continue;
    const qx=X*2+1, qy=Y*2+1; if (Math.abs(qx-cx)<12 && Math.abs(qy-cy)<12) continue;
    const d=(qx-px)**2+(qy-py)**2; if (d<bd){ bd=d; bx=qx; by=qy; }
  }
  return [bx,by];
}
/** Why army `id` of kingdom o can't take this order, or null. */
export function armyProblem(o: number, id: number, order: string, r=0, tile=-1): string | null {
  const x=armyById.get(id); if (!x || x.o!==o || x.garrison) return 'That army is gone';
  { const H=x.host>=0 ? armyById.get(x.host) : undefined;   // (in a battle, or merged into an army in one: it fights to the end, since v108)
    if ((x.mode===A_BATTLE || H?.mode===A_BATTLE) && order!=='reinforce') return 'In battle: no retreat'; }
  if (order==='return'){ if (x.mode===A_HOME && !x.men) return 'It is at home'; return null; }
  if (order==='reinforce'){ if (x.mode===A_HOME) return 'Already home'; if (!waiting(x)) return 'Nobody waiting'; if (x.coming.length) return 'Already on the way'; return null; }
  if (x.mode===A_HOME && !membersOf(x).some(fit)) return 'Nobody home';
  if (order==='sail') return tile>=0 && tile<NT && !isLand[tile] && RG.sea[tile] ? null : 'Pick a stretch of sea';   // (since v173: to a spot on one of the seas)
  if (!r || r>=RG.n) return 'Pick a region';
  const M=W.M, d=W.rOwner[r];
  if (order==='attack'){
    if (!d && contested(r) && (W.rOcc[r] ? W.rOcc[r]!==o && W.wars[o*M+W.rOcc[r]] : enemyIn(r,o))){   // (a contested region with an enemy's land in it, since v107: any of it)
      const k=neutralIn(r,o); return k ? `${W.nations[k].name} has land there` : null;   // (but none of a neutral's, since v196)
    }
    if (!d || d===o || !W.wars[o*M+d]) return 'Not at war with them';
    if (W.rOcc[r]===o) return 'Already yours';
    { const k=W.rOcc[r]; if (k && !W.atWar[o*M+k]) return `Held by ${W.nations[k].name}`; }   // (since v105)
    return null;
  }
  if (order==='defend' || order==='station'){
    // (since v157 any region of a party to the war may be gone to: one's own and one's allies', the enemy's, and a contested region where
    // any of them holds land; before, a contested region was 'unclaimed' to the player's armies, though bots could attack into it)
    if (d ? party(o,d) : W.rOcc[r] ? party(o,W.rOcc[r]) : false) return null;
    if (!d){ for (let k=1;k<M;k++) if (W.rCount[r*M+k]>0 && party(o,k)) return null; return contested(r) ? 'Not your war' : 'Unclaimed region'; }
    return 'Not your region';
  }
  return 'Unknown order';
}
/** Is kingdom k o itself, an ally of o's, or at war with o: a party whose land o's armies may go into? */
const party = (o: number, k: number) => k===o || allied(o,k) || !!W.atWar[o*W.M+k];
/** The order a player's army gets for region r (a right-click there): an attack where there is an enemy's land to take (its region, or
    land of its in a contested one, or an enemy holding it), else it is stationed there (its own, an ally's, or ground it occupies). */
export function orderFor(o: number, id: number, r: number): 'attack' | 'station' {
  const M=W.M, d=W.rOwner[r], k=W.rOcc[r];
  const foe=k ? k!==o && !!W.atWar[o*M+k] && d!==o : d ? d!==o && !!W.wars[o*M+d] : contested(r) && !!enemyIn(r,o) && !neutralIn(r,o);
  return foe && !armyProblem(o,id,'attack',r) ? 'attack' : 'station';
}
/** Gives army `id` of kingdom o an order (see the top of this file), at once. */
export function armyOrder(o: number, id: number, order: string, r=0, tile=-1){ return atOnce(armyOrderSteps(o,id,order,r,tile)); }
/** ...the order given in parts (since v185: its way, if it is worked out now, a slice of the search at a time; roads.ts). */
export function* armyOrderSteps(o: number, id: number, order: string, r=0, tile=-1): Generator<void, boolean, void> {
  if (armyProblem(o,id,order,r,tile)) return false;
  const x=armyById.get(id)!;
  if (x.host>=0 && order!=='reinforce') releaseGuest(x,armyById.get(x.host));   // (merged into another: it takes its men back first, and goes its own way)
  if (order==='return'){ yield* sendHomeSteps(x); return true; }
  if (order==='reinforce'){ reinforce(x); return true; }
  if (order==='sail'){   // (to that spot on the sea, and holds there: since v113 to a sea region's middle, since v173 where it was sent)
    if (x.mode===A_HOME){ let k=0; for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (fit(h) && h.war<0){ h.war=x.id; h.foe=-1; h.duel=-1; h.path=[]; h.task=TASK_ROAM; k++; } } x.men=k; }
    x.next=null; x.order=O_NONE; x.goal=0; x.enemy=0; x.foe=-1; x.safe=0;
    yield* planWaySteps(x,(tile%TW)*2+1,((tile/TW)|0)*2+1); startMarch(x); on.armyOrdered(o,x.id,'sail',RG.sea[tile]);
    return true;
  }
  x.next=null;
  const fighting=x.mode===A_BATTLE;
  if (fighting) breakOff(x);   // (sent elsewhere from a battle: it breaks off and goes, which is how an army retreats)
  const M=W.M, d=W.rOwner[r];
  let enemy=0;
  if (order==='attack' && !d) enemy=W.rOcc[r] || enemyIn(r,o);   // (a contested region)
  else if (order==='attack' || W.rOcc[r]===o) enemy=d;   // (stationed in a region it occupies: it keeps it from its owner)
  else if (W.rOcc[r] && W.wars[W.rOcc[r]*M+o]) enemy=W.rOcc[r];   // (its own region, occupied: it is won back)
  else for (let a=1;a<M;a++) if (W.wars[a*M+d] && W.armies.some(y => y.o===a && y.goal===r && y.men>0)){ enemy=a; break; }
  yield* sendOutSteps(x,r,order==='attack' ? O_ATTACK : O_DEFEND,enemy);
  if (fighting){ x.safe=W.tickN+SAFE_TICKS; on.armyOrdered(o,x.id,'retreat',r); }   // (left alone a while: it gets away)
  else on.armyOrdered(o,x.id,order==='attack' ? 'attack' : 'defend',r);
  return true;
}
/** The battle x fought is over and it stands (since v111): it holds where it fought, whatever its way was; in the capital region of a kingdom
    it is at war with, it goes on for the castle, so the siege begins at once. One sent home goes on home. */
function afterBattle(x: Army){
  x.foe=-1; x.phase=0; x.roll=0;
  if (x.order===O_RETURN || x.order===O_RETREAT || x.garrison){ x.mode=x.path.length ? A_MARCH : A_HOLD; return; }
  const r=region[tileOf(x.x,x.y)], c=r ? capitalIn(r) : 0, M=W.M;
  if (c && c!==x.o && W.atWar[x.o*M+c]){ x.order=O_ATTACK; x.goal=r; x.enemy=c; const [cx,cy]=castleXY(W.nations[c]); if (hypot(x.x-cx,x.y-cy)<SIEGE_R){ x.path=[]; x.pend.length=0; x.mode=A_HOLD; return; } const [gx,gy]=attackPos(c); planWay(x,gx,gy); startMarch(x); return; }   // (before the castle: it storms the walls from where it stands)
  if (!W.nations[x.o]?.isPlayer){   // (a bot's army carries on where it was going, so it keeps pushing; with nowhere to go, out at sea, home: since v113)
    if (x.goal && x.goal!==r && (x.order===O_ATTACK || x.order===O_DEFEND)){ const [gx,gy]=siteOf(x.goal); planWay(x,gx,gy); startMarch(x); return; }
    if (!r){ sendHome(x); return; }
  }
  x.path=[]; x.pend.length=0; x.mode=A_HOLD;
  if (r && r!==x.goal){   // (it was on its way elsewhere: it stays here, its goal now this region)
    const d=W.rOwner[r], foe=d && d!==x.o && W.atWar[x.o*M+d] ? d : !d && contested(r) ? enemyIn(r,x.o) : 0;
    x.goal=r; x.order=foe ? O_ATTACK : O_DEFEND; x.enemy=foe || (W.rOcc[r] && W.atWar[x.o*M+W.rOcc[r]] ? W.rOcc[r] : 0);
  }
}
/** Where an army stands, for meeting enemies there: its region on land, minus its sea region at sea (since v113: the sea is cut into regions). */
const placeAt = (x: number, y: number) => { const t=tileOf(x,y); return region[t] || (RG.sea[t] ? -RG.sea[t] : 0); };
/** Does army x hold its ground as a battle begins, for the traits (sim/perks.ts's STAND; since v198): it stands holding, or it is defending
    the region it is in (on its way to its place there, or gone out from it to meet an enemy there: seekFoes). */
const holdsGround = (x: Army) => x.mode===A_HOLD || (x.order===O_DEFEND && x.goal>0 && placeAt(x.x,x.y)===x.goal) || undefined;
/** Every 5 ticks: an army holding a region with an enemy army in it (not fighting, nor a garrison kept in) goes for it, so two enemies in one
    region always meet (since v111: a defender holding at its barracks in its capital's region, and a besieger at the castle, stood apart).
    At sea only one close by (since v173): a sea is big, and only crossed; the blockade of a sea region (v113) is gone. */
function seekFoes(){
  const M=W.M;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.mode!==A_HOLD || x.garrison || x.host>=0 || !x.men || x.order===O_RETURN) continue;
    const r=placeAt(x.x,x.y); if (!r) continue;
    let best: Army | undefined, bd=r<0 ? SEA_SEEK*SEA_SEEK : Infinity;
    for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const y=$L[$i];
      if (y===x || y.mode===A_HOME || y.mode===A_BATTLE || !y.men || y.host>=0 || !W.atWar[x.o*M+y.o] || keptIn(y) || placeAt(y.x,y.y)!==r || !mayFight(x,y)) continue;
      if ((x.safe>W.tickN && x.lastFoe===y.id) || (y.safe>W.tickN && y.lastFoe===x.id)) continue;
      const d=(x.x-y.x)**2+(x.y-y.y)**2; if (d<bd){ bd=d; best=y; }
    }
    if (!best || bd<=ENGAGE_R*ENGAGE_R) continue;
    x.path=[best.x,best.y]; x.pend.length=0; startMarch(x);
  }
}
/* (a route over the tiles can take tens of milliseconds, a failed one more: since v112 the bots' armies take at most PATHS_PER_TICK of them a
   tick between them, the rest waiting a tick or two where they stand, so no tick does a dozen; the player's orders are routed at once) */
const PATHS_PER_TICK = 1, RIDE_STRAIGHT = 120;
let pathTick=-1, pathBudget=0;
function wayNow(x: Army){
  if (W.nations[x.o]?.isPlayer) return true;
  if (pathTick!==W.tickN){ pathTick=W.tickN; pathBudget=PATHS_PER_TICK; }
  if (pathBudget>0){ pathBudget--; return true; }
  return false;
}
const effortOf = (x: Army) => W.nations[x.o]?.isPlayer ? 1 : 0.25;
/** x's way to pixel (gx,gy): worked out now, or kept to be worked out when its turn comes (x.pend). */
function planWay(x: Army, gx: number, gy: number){ atOnce(planWaySteps(x,gx,gy)); }
/** ...in parts (since v185: the search a slice at a time). */
function* planWaySteps(x: Army, gx: number, gy: number): Generator<void, void, void> {
  if (wayNow(x)){ x.path=yield* findWaySteps(x.o,x.x,x.y,gx,gy,effortOf(x)); x.pend.length=0; }
  else { x.path=[]; x.pend=[gx,gy]; }
}
/** x marches for region r's flag. */
function sendOut(x: Army, r: number, order: number, enemy: number){ atOnce(sendOutSteps(x,r,order,enemy)); }
/** ...in parts (since v185). */
function* sendOutSteps(x: Army, r: number, order: number, enemy: number): Generator<void, void, void> {
  if (x.mode===A_HOME){
    let k=0;
    for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (fit(h) && h.war<0){ h.war=x.id; h.foe=-1; h.duel=-1; h.path=[]; h.task=TASK_ROAM; k++; } }
    x.men=k;
  }
  x.order=order; x.goal=r; x.enemy=enemy; x.foe=-1; x.safe=0;
  const c=capitalIn(r);
  const [fx,fy]=siegeOf(x.o,order,r) ? attackPos(c) : c && order===O_DEFEND && (c===x.o || allied(x.o,c)) ? defencePos(c) : siteOf(r);   // (a siege: its attacking position; a capital's defence: its defensive position; since v123)
  yield* planWaySteps(x,fx,fy); startMarch(x);
}
/** x sets off along its new way: a column, its trail begun where it stands. */
function startMarch(x: Army){ x.mode=A_MARCH; x.stuck=0; x.near=Infinity; if (!x.trail.length) x.trail=[x.x,x.y]; }
/** Army `id` of kingdom o marches to pixel (x,y) and holds there, at peace or at war (tests, and the debug hook: no order of the game's does this). */
export function moveArmy(o: number, id: number, px: number, py: number){
  const x=armyById.get(id); if (!x || x.o!==o) return false;
  if (x.mode===A_HOME){ let k=0; for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (fit(h) && h.war<0){ h.war=x.id; h.foe=-1; h.duel=-1; h.path=[]; h.task=TASK_ROAM; k++; } } x.men=k; }
  breakOff(x);
  x.order=O_RETREAT; x.goal=0; x.enemy=0; planWay(x,px,py); startMarch(x);
  return true;
}
/** x goes home to its barracks. */
/** The war army x was out in is over (since v124): it stays where it stands, waiting for orders (only the Home order takes it home), unless
    it stands on another kingdom's ground (not an ally's) or at sea: then it falls back to the nearest ground of its own or an ally's. */
function standDown(x: Army){ atOnce(standDownSteps(x)); }
/** ...in parts (since v186: the search for its way a slice at a time). */
function* standDownSteps(x: Army): Generator<void, void, void> {
  if (x.mode===A_HOME || x.garrison || x.order===O_RETURN) return;
  breakOff(x);
  x.enemy=0; x.safe=W.tickN+SAFE_TICKS;
  const t=tileOf(x.x,x.y), o=owner[t], ok=friendsOf(x.o);   // (its own land or an ally's: a table of the kingdoms, since v186)
  if (isLand[t] && (!o || ok[o])){ x.path=[]; x.pend.length=0; x.mode=A_HOLD; x.order=O_NONE; x.goal=0; return; }
  const to=nearestOwn(t,ok); if (to<0){ yield* sendHomeSteps(x); return; }
  x.order=O_RETREAT; x.goal=region[to];
  yield* planWaySteps(x,(to%TW)*2+1,((to/TW)|0)*2+1); startMarch(x);
}
/** Which kingdoms' land is o's to stand on (o's own and its allies'), by kingdom: OKO, written over (since v186). */
let OKO=new Uint8Array(256);
function friendsOf(o: number){
  const ok=OKO; for (let k=0;k<ok.length;k++) ok[k]=k===o || (k!==0 && allied(o,k)) ? 1 : 0;
  return ok;
}
/** The nearest tile to t (in steps over the map, land or sea) that is land of a kingdom `ok` marks, or -1: the first a search outward from t
    would come to, a step at a time (from each tile in turn: left, right, up, down). Since v186 without the search, which looked at every tile
    nearer (up to the whole map) with a list and marks of its own: the tiles d steps away, d=1, 2, ..., in the order the search comes to
    them, which is fixed: those to the left (farthest left first, above before below), then those to the right (farthest right first), then
    those straight above and below; the map's edges only leave some out. */
function nearestOwn(t: number, ok: Uint8Array){
  const sx=t%TW, sy=(t/TW)|0;
  if (isLand[t] && ok[owner[t]]) return t;
  const up=sy, down=TH-1-sy, KY=up>down ? up : down, left=sx, right=TW-1-sx;
  const maxD=(left>right ? left : right)+KY;
  for (let d=1;d<=maxD;d++){
    const lo=d-KY>1 ? d-KY : 1;   // (nearer the middle column than that, both rows are off the map)
    for (let m=d<left ? d : left;m>=lo;m--){
      const k=d-m, x=sx-m;
      if (k===0){ const u=sy*TW+x; if (isLand[u] && ok[owner[u]]) return u; continue; }
      if (k<=up){ const u=(sy-k)*TW+x; if (isLand[u] && ok[owner[u]]) return u; }
      if (k<=down){ const u=(sy+k)*TW+x; if (isLand[u] && ok[owner[u]]) return u; }
    }
    for (let m=d<right ? d : right;m>=lo;m--){
      const k=d-m, x=sx+m;
      if (k===0){ const u=sy*TW+x; if (isLand[u] && ok[owner[u]]) return u; continue; }
      if (k<=up){ const u=(sy-k)*TW+x; if (isLand[u] && ok[owner[u]]) return u; }
      if (k<=down){ const u=(sy+k)*TW+x; if (isLand[u] && ok[owner[u]]) return u; }
    }
    if (d<=up){ const u=(sy-d)*TW+sx; if (isLand[u] && ok[owner[u]]) return u; }
    if (d<=down){ const u=(sy+d)*TW+sx; if (isLand[u] && ok[owner[u]]) return u; }
  }
  return -1;
}
function sendHome(x: Army){ atOnce(sendHomeSteps(x)); }
/** ...in parts (since v185). */
function* sendHomeSteps(x: Army): Generator<void, void, void> {
  if (x.mode===A_HOME) return;
  breakOff(x);
  const [hx,hy]=homeSpot(x);
  x.order=O_RETURN; x.goal=0; x.enemy=0; x.safe=W.tickN+SAFE_TICKS;
  yield* planWaySteps(x,hx,hy); startMarch(x);
}
/** x's fight is over for it: its foe goes back to what it was doing. */
function breakOff(x: Army, beaten=false){
  const f=x.foe>=0 ? armyById.get(x.foe) : undefined;
  if (f){ x.lastFoe=f.id; f.lastFoe=x.id; }   // (the two let each other be a while: x.safe)
  if (f && f.foe===x.id){ if (beaten && f.mode===A_BATTLE) afterBattle(f); else { f.foe=-1; f.mode=f.path.length ? A_MARCH : f.mode===A_BATTLE ? A_HOLD : f.mode; } }   // (x beaten: the winner holds where it fought, or goes for the castle; since v111)
  x.foe=-1;
  if (x.mode===A_BATTLE) x.mode=x.path.length ? A_MARCH : A_HOLD;
  x.phase=0; x.roll=0;
  for (let $i=0, $L=x.rows; $i<$L.length; $i++) { const row=$L[$i]; for (let $i=0, $L=row; $i<$L.length; $i++){ const id=$L[$i]; const h=id ? byId.get(id) : undefined; if (h){ h.duel=-1; h.foe=-1; } } }
}

/* ---------- each tick ---------- */
/** A tick of the armies. `sold`: each kingdom's soldiers in the order of the people, as the population's pass found them, and `seen` how many
    people there were then (byId has them all; those come since are added here, the soldiers among them too). */
export function* warSteps(sold: Human[][], seen: number): Generator<void, void, void> {   // (in parts since v184: sim.ts tickSteps; the work in plain functions)
  warStart(sold, seen);
  yield;
  ledRound++;
  // a few armies at a time (the list as it stands as they go: one made on the way is stepped too); an army that may look for a way, in parts
  const A=W.armies; for (let k=0, c=0; k<A.length; k++){ const x=A[k]; if (!stepQuick(x)){ if (mayLook(x)) yield* stepArmySteps(x); else stepArmy(x); } if (++c===4 && k+1<A.length){ c=0; yield; } }
  yield;
  if (W.tickN%5===0){ homeDefence(); seekFoes(); engage(); joinBattles(); }
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.mode===A_BATTLE && x.foe>=0 && x.id<x.foe){ const y=armyById.get(x.foe); if (y){ fight(x,y); yield; } } }   // (a battle at a time)
  warEnd();
}
/** The armies' turn begins: the people by id and the soldiers out of doors brought up to date, crises that run out, castles mending, the
    armies synced with their barracks, sieges and garrisons. */
function warStart(sold: Human[][], seen: number){
  const N=W.nations, M=W.M, H=W.humans;
  for (let i=seen;i<H.length;i++) byId.set(H[i].id,H[i]);
  while (soldiersOf.length<N.length) soldiersOf.push([]);
  soldiersOf.length=N.length;   // (the same arrays every tick: since v152; written over in place, their lengths set at the end, since v185: emptied first, they let go of their room)
  if (soCount.length<N.length) soCount=new Int32Array(N.length+8); else soCount.fill(0);
  const sc=soCount;
  for (let o=0;o<N.length;o++){ const S=sold[o], out=soldiersOf[o]; if (S) for (let $i=0, $L=S; $i<$L.length; $i++) { const h=$L[$i]; if (h.kind===H_SOLDIER && h.hp>0 && !indoors(h)) out[sc[o]++]=h; } }   // (since v183 from the soldiers alone, not everyone)
  for (let i=seen;i<H.length;i++){ const h=H[i]; if (h.kind===H_SOLDIER && h.hp>0 && !indoors(h)) soldiersOf[h.o][sc[h.o]++]=h; }
  for (let o=0;o<N.length;o++){ const s=soldiersOf[o]; if (s.length!==sc[o]) s.length=sc[o]; }
  warring.fill(0); for (let a=1;a<M;a++) for (let b=1;b<M;b++) if (W.wars[a*M+b]){ warring[a]=1; break; }
  // crises: when the time is up, it is war
  for (let a=1;a<M;a++) for (let d=1;d<M;d++){ const k=a*M+d; if (W.aggr[k] && !W.wars[k] && W.tickN-W.crisisAt[k]>=CRISIS_TICKS){ if (N[a].alive && N[d].alive) startWar(a,d); else W.aggr[k]=0; } }
  // each castle mends itself, 1 a second on the clock, but never while it is besieged, nor while an enemy army stands in its region (since v108)
  for (let i=1;i<N.length;i++){ const n=N[i], q=n.capPlot; if (!n.alive || n.capTile<0 || pHp[q]<=0 || W.siege[i] || enemyAtCastle(i)) continue; const was=wear(q); pHp[q]=Math.max(0,pHp[q]-CASTLE_MEND); if (wear(q)!==was) on.plotChanged(q); }
  if (W.tickN%10===1) countForts();
  syncArmies();
  if (W.tickN%BOOK===2) strays();
  findSieges();
  garrisons();
}
/** The armies' turn ends: castles stormed, battles over, guests sent back, flags and the forts' fire. */
function warEnd(){
  if (fallen.length){ const f=fallen; fallen=[]; for (let $i=0, $L=f; $i<$L.length; $i++) { const $e=$L[$i], c=$e[0], a=$e[1]; if (W.nations[c].alive && W.nations[c].capTile>=0) castleFalls(c,a); } }   // (stormed through the breach)
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.mode===A_BATTLE && (x.foe<0 || !armyById.has(x.foe))) afterBattle(x); }
  releaseGuests();
  if (W.tickN%5===0){ flags(); updateLegal(); }
  if (W.tickN%5===1) fortsFire();
  castleFire();
  if (W.tickN%20===7) secondWave();
}
/** Is army x occupying a province: standing in a region its kingdom occupies, or in one of a kingdom it is at war with (since v132: no healing there)? */
function occupying(x: Army){
  const r=region[tileOf(x.x,x.y)]; if (!r) return false;
  if (W.rOcc[r]===x.o) return true;
  const d=W.rOwner[r]; return !!d && !W.rOcc[r] && W.atWar[x.o*W.M+d]===1;
}
/** A tick of an army at home between its countings: its men (those still fit and at home) go on to their places and heal; who is in it is
    looked at again at the next counting. */
/** The man of id, place k of an army's rows: the one the last tidying of them listed there (sid, sref: its TidySnap's ids and men) if he
    still is listed (byId.live), as byId.get(id) would find him without a look by id (since v195: ids are never given twice). */
function manAt(sid: Int32Array | null, sref: Human[] | null, k: number, id: number): Human | undefined {
  if (sid && k<sref!.length && sid[k]===id){ const h=sref![k]; if (h) return byId.live(h) ? h : undefined; }
  return byId.get(id);
}
function homeStep(x: Army){
  const snap=TIDY.get(x), sid=snap ? snap.ids : null, sref=snap ? snap.refs : null; let k=0;   // (each man as the last tidying had him: since v195)
  for (let r=0;r<x.rows.length;r++){
    const row=x.rows[r];
    for (let i=0;i<row.length;i++,k++){
      const h=row[i] ? manAt(sid,sref,k,row[i]) : undefined; if (!h || h.o!==x.o || h.war>=0 || !fit(h)) continue;
      h.led=ledRound;
      if (h.cool>0) h.cool--;
      if (h.hp<maxHp(h)) h.hp=Math.min(maxHp(h),h.hp+healOf(h,true));
      if (h.duel>=0) unbind(h);
      if (h.foe>=0) h.foe=-1;
    }   // (no walk to his place: at home he is inside the barracks, out of sight; since v112)
  }
}
/** What army x's men's traits do for it as a whole (since v181), counted every BOOK ticks: its guards' army-wide factors (each full with
    UNIT_SIZE of them, less with fewer), how much faster it takes regions and wins its own back (by the share of such men, as the pace), and
    whether healers, foragers or deep-shooting men are among them. */
function armyPerks(x: Army, men: Human[]){
  let aura: Map<number, number> | null=null, take=1, nt=0, back=1, nb=0, regen=false, forage=false, deep=false;
  for (let $i=0, $L=men; $i<$L.length; $i++){ const h=$L[$i];
    if (!h.elite) continue;
    const P=PERKS[h.elite];
    if (hasAura(P)){ aura ??= new Map(); aura.set(h.elite,(aura.get(h.elite) ?? 0)+1); }
    if (P.take>1){ nt++; take=Math.max(take,P.take); }
    if (P.retake>1){ nb++; back=Math.max(back,P.retake); }
    if (P.regen) regen=true; if (P.forage) forage=true; if (P.deep) deep=true;
  }
  if (aura){
    let d=1, b=1, s=1, t=1;
    for (const [e,n] of aura){ const P=PERKS[e], f=Math.min(1,n/UNIT_SIZE); d*=1+(P.aDeal-1)*f; b*=1+(P.aBlow-1)*f; s*=1+(P.aShot-1)*f; t*=1+(P.aTake-1)*f; }
    x.aDeal=d; x.aBlow=b; x.aShot=s; x.aTake=t;
  } else if (x.aDeal!==undefined){ x.aDeal=x.aBlow=x.aShot=x.aTake=undefined; }
  x.pkTake=nt ? 1+(take-1)*share(nt/men.length) : undefined;
  x.pkBack=nb ? 1+(back-1)*share(nb/men.length) : undefined;
  x.pkRegen=regen || undefined; x.pkForage=forage || undefined; x.pkDeep=deep || undefined;
}
/** How near a barracks module a man of an army going home must come to go in (pixels beyond the module's edge; since v183). */
const ENTER_R = 10;
/** Is h by a module of his own barracks: within ENTER_R of its square (a module is a plot, 8 pixels a side)? A box test per module, nothing more. */
function byBarracks(h: Human){
  const u=h.base>=0 ? unitAt(h.base) : undefined; if (!u || u.o!==h.o) return false;
  for (let $i=0, $L=u.plots; $i<$L.length; $i++){ const q=$L[$i]; const x0=(q%PW)*8, y0=((q/PW)|0)*8; if (h.x>x0-ENTER_R && h.x<x0+8+ENTER_R && h.y>y0-ENTER_R && h.y<y0+8+ENTER_R) return true; }
  return false;
}
/** h goes in to his barracks: he is no longer out with the army, and out of sight (inBarracks) till it is sent out again. */
function goIn(h: Human){ h.war=-1; h.foe=-1; if (h.duel>=0) unbind(h); h.duel=-1; h.path=[]; }
/** Army x is home: every man of it in his barracks, and it stands at home again (any riding up to it ride on to the barracks: bringUp). */
function homeNow(x: Army){
  x.mode=A_HOME; x.order=O_NONE; x.goal=0; x.enemy=0; x.foe=-1; x.safe=0; x.path=[]; x.pend.length=0; x.stuck=0;
  const coming=new Set(x.coming);
  for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (h.war===x.id && !coming.has(h.id)) goIn(h); }
}
/** The tick of army x, if it is one of the quick ones: in another's ranks with nobody riding up to it, at home between its countings, holding
    with its men in their places. Whether that was all (else stepArmySteps, since v185: the rest of the tick, which may look for a way). */
function stepQuick(x: Army){
  if (x.pend.length && x.mode===A_HOLD) x.mode=A_MARCH;   // (a way waiting its turn: it is on the march, waiting where it stands)
  if (x.host>=0){   // (its men fight in another army's ranks: it goes where that one goes, and its reinforcements join them there)
    if (x.coming.length) return false;
    const H=armyById.get(x.host); if (H){ x.x=H.x; x.y=H.y; x.fx=H.fx; x.fy=H.fy; }
    x.men=0; return true;
  }
  if (x.mode===A_HOME && !x.garrison && !x.coming.length && x.rows.length && (W.tickN+x.id)%BOOK!==0){ homeStep(x); return true; }   // (an army at home is counted afresh every BOOK ticks: in between its men keep their places)
  if ((W.tickN+x.id)%BOOK!==0 && settled.has(x.id) && x.mode===A_HOLD && !x.garrison && !x.coming.length && !x.guests.length && !x.pend.length && !(x.order===O_ATTACK && capitalIn(x.goal))){ if (holdStep(x)) return true; }   // (likewise one holding in the field, its men all in their places)
  return false;
}
/** One tick of army x: the men of its phalanx to their places, and the phalanx on its way (after stepQuick; in parts since v185). An army that
    may look for a way this tick goes in parts (stepArmySteps, a generator); the rest, most armies most ticks, in one go with no generator
    made for them (stepArmy, since v185: a generator was made for every army stepped, every tick). The two do the same work in the same order:
    the parts below, the way looked for in between. */
/** Is h one of army x's men this tick (stepArmySteps; `coming`, the reinforcements on their way, or null)? */
const takes = (x: Army, h: Human, coming: StampSet | null) =>
  x.mode===A_HOME ? fit(h) && h.war<0 : h.war===x.id && h.hp>0 && !indoors(h) && !(coming && coming.has(h.id));
/** Might army x look for a way this tick: reinforcements riding up (their way), a way waiting its turn, or stuck long enough to look again
    (march)? Such an army is stepped in parts (stepArmySteps); one that might not, in one go (stepArmy, which would look all the same). */
const mayLook = (x: Army) => x.host>=0 || x.coming.length>0 || x.pend.length>0 || x.stuck>=119;
/** Is army x on its way home (each man goes in as he comes by his barracks; since v183)? */
const goingHome = (x: Army) => x.order===O_RETURN && !x.garrison && x.mode!==A_HOME && x.mode!==A_BATTLE;
/** The first part of army x's tick, after its reinforcements have moved: its men gathered (x.mn), its rows kept to them, an army at home set in
    its place. True if that was all for this tick (a garrison fallen or going back in, an army all home, or lost). */
function armyFirst(x: Army, units: Unit[], going: boolean): boolean {
  const coming=x.coming.length ? COMING : null;   // (no reinforcements on their way, no set: since v152)
  if (coming){ coming.clear(); for (let $i=0, $L=x.coming; $i<$L.length; $i++) { const id=$L[$i]; coming.add(id); } }
  // (its men, straight from its members: since v182, the members gathered in a list of their own and then sifted before; since v185 into one
  // list kept for the purpose, written over in place, with no function made for the sifting: a new list and a new function every army, every tick)
  const men=x.mn; let nm=0, wentIn=0;   // (each army's own list, since v187: one list for all of them was cut down to each army's size and grown again for the next, anew every army, every tick)
  // (by index: a loop over each barracks' men within the loop over the barracks made garbage at every man; since v185)
  if (x.garrison){ const C=x.crew; for (let i=0;i<C.length;i++){ const h=byId.get(C[i]); if (h && takes(x,h,coming)){ if (going && byBarracks(h)){ goIn(h); wentIn++; } else men[nm++]=h; } } }
  else for (let j=0;j<units.length;j++){ const M=units[j].members; for (let i=0;i<M.length;i++){ const h=M[i]; if (takes(x,h,coming)){ if (going && byBarracks(h)){ goIn(h); wentIn++; } else men[nm++]=h; } } }
  for (let g=0;g<x.guests.length;g++){ const G=armyById.get(x.guests[g]); if (G){ const L=G.lent; for (let i=0;i<L.length;i++){ const h=byId.get(L[i]); if (h && h.war===x.id && h.hp>0 && !indoors(h)) men[nm++]=h; } } }   // (the men of the armies that joined its battle)
  if (men.length!==nm) men.length=nm;
  if (x.garrison){
    if (!men.length){ breakOff(x); x.mode=A_HOME; x.men=0; x.rows=[]; return true; }   // (all fallen: the castle fights on alone)
    if (x.order===O_RETURN){ const [gx,gy]=doorOf(W.nations[x.o]); for (let $i=0, $L=men; $i<$L.length; $i++){ const h=$L[$i]; h.led=ledRound; if (h.cool>0) h.cool--; walk(h,gx,gy); } x.men=men.length; return true; }   // (back in through the gate)
  }
  tidyRows(x,men);
  if ((W.tickN+x.id)%BOOK===0) armyPerks(x,men);
  if (going && !men.length && (wentIn || anyAlive(x))){ homeNow(x); return true; }   // (all in: it is home)
  if (x.mode!==A_HOME && !men.length){ lost(x); return true; }   // (nobody left in the ranks: it has lost, and any on their way to it ride back to its barracks; since v126 it no longer waits for them where it fell)
  if (x.mode===A_HOME){
    homeSpotAt(x); x.x=HS[0]; x.y=HS[1]; x.fx=HS[2]; x.fy=HS[3]; x.trail.length=0;
    for (let $i=0, $L=men; $i<$L.length; $i++){ const h=$L[$i]; if (h.hp<maxHp(h)) h.hp=Math.min(maxHp(h),h.hp+healOf(h,true)); }
  }
  return false;
}
/** Is any man of army x's barracks alive (membersOf(x).some(h => h.hp>0), without the list)? */
function anyAlive(x: Army){
  if (x.garrison){ for (let $i=0, $L=x.crew; $i<$L.length; $i++){ const id=$L[$i]; const h=byId.get(id); if (h && h.hp>0) return true; } return false; }
  const done=UNITS_SEEN; let nd=0;
  for (let j=0;j<x.plots.length;j++){ const u=unitAt(x.plots[j]); if (!u || seenIn(done,nd,u)) continue; done[nd++]=u; const M=u.members; for (let i=0;i<M.length;i++) if (M[i].hp>0) return true; }
  return false;
}
const UNITS_SEEN: Unit[]=[];
/** The last part of army x's tick, once it has marched: the men healed, and each to his place (in a battle, the fighting row's are moved by
    the fight); a siege's step. */
function armyLast(x: Army, going: boolean){
  const men=x.mn;
  if ((x.mode===A_MARCH || x.mode===A_HOLD) && (x.pkForage || !occupying(x))){ const occ=!!x.pkForage && occupying(x); for (let $i=0, $L=men; $i<$L.length; $i++){ const h=$L[$i]; if (h.hp<maxHp(h) && (!occ || (h.elite && PERKS[h.elite].forage))) h.hp=Math.min(maxHp(h),h.hp+healOf(h,false)); } }
  if (x.mode===A_BATTLE && x.pkRegen) for (let $i=0, $L=men; $i<$L.length; $i++) { const h=$L[$i]; if (h.elite && PERKS[h.elite].regen && h.hp>0 && h.hp<maxHp(h)) h.hp=Math.min(maxHp(h),h.hp+healOf(h,false)); }   // (a healer's men heal in battle too: since v181)   // (out of battle in the field, as at home; in a battle, or occupying, not at all)
  if (x.mode===A_MARCH) columnRanks(x,depthAll(x));
  if (besieging(x)){ for (let $i=0, $L=x.rows; $i<$L.length; $i++) { const row=$L[$i]; for (let $i=0, $L=row; $i<$L.length; $i++){ const id=$L[$i]; const h=byId.get(id); if (h){ h.led=ledRound; if (h.cool>0) h.cool--; } } } siegeStep(x); return; }
  // the men to their places (in a battle, the men of the fighting row are moved by the fight)
  const busy=x.mode===A_BATTLE; let still=x.mode===A_HOLD;
  const snap=TIDY_HIT===x ? TIDY.get(x) : undefined, sid=snap ? snap.ids : null, sref=snap ? snap.refs : null; let k=0;   // (the men of the places as tidyRows found them: since v193)
  for (let r=0;r<x.rows.length;r++){
    const row=x.rows[r];
    for (let i=0;i<row.length;i++,k++){
      const id=row[i], c=sid && k<sref!.length && sid[k]===id ? sref![k] : undefined, h=!id ? undefined : c ?? byId.get(id); if (!h) continue;
      h.led=ledRound;
      if (h.cool>0) h.cool--;
      if (busy && r===0) continue;
      if (h.duel>=0) unbind(h);
      if (h.foe>=0) h.foe=-1;
      if (x.mode===A_HOME) continue;   // (at home inside the barracks: he keeps where he is; since v112)
      if (going && x.mode===A_MARCH && !x.path.length && !x.pend.length){ const u=unitAt(h.base); if (u){ walk(h,u.x,u.y); still=false; continue; } }   // (the way home done: the rest straight to their barracks' door, in through it)
      slotAt(x,r,i); const sx=SXY[0], sy=SXY[1];
      walk(h,sx,sy,x.mode===A_MARCH ? MARCH_UP : 1);   // (on the march, as much quicker as the column: since v166)
      if (still && hypot(h.x-sx,h.y-sy)>=0.05) still=false;   // (one still on his way: no settled army yet)
    }
  }
  if (still && x.mode===A_HOLD) settled.add(x.id);
}
function* stepArmySteps(x: Army): Generator<void, void, void> {
  if (x.host>=0){   // (in another army's ranks, reinforcements riding up: stepQuick)
    const H=armyById.get(x.host); if (H){ x.x=H.x; x.y=H.y; x.fx=H.fx; x.fy=H.fy; }
    if (x.coming.length) yield* bringUpSteps(x);
    x.men=0; return;
  }
  settled.delete(x.id);
  const units=unitsOf(x);   // (its barracks' units, looked up before the reinforcements move: as its members were)
  if (x.coming.length) yield* bringUpSteps(x);
  const going=goingHome(x);
  if (armyFirst(x,units,going)) return;
  if (x.mode===A_MARCH){
    columnRanks(x,depthAll(x));
    if (x.pend.length && wayNow(x)){ x.path=yield* findWaySteps(x.o,x.x,x.y,x.pend[0],x.pend[1],effortOf(x)); x.pend.length=0; }
    if (!x.pend.length && march(x,x.mn)){ const fx=x.path[x.path.length-2], fy=x.path[x.path.length-1]; yield* planWaySteps(x,fx,fy); x.stuck=0; x.near=Infinity; }   // (its way not worked out yet: it waits where it stands; stuck: its way looked for again)
  }
  armyLast(x,going);
}
/** stepArmySteps in one go, for an army that will look for no way this tick (mayLook: none of it in parts, and no generator made for it). It
    would look all the same, at once, if it came to that. */
function stepArmy(x: Army){
  if (x.host>=0 || x.coming.length){ atOnce(stepArmySteps(x)); return; }   // (not taken here: mayLook)
  settled.delete(x.id);
  const units=unitsOf(x);
  const going=goingHome(x);
  if (armyFirst(x,units,going)) return;
  if (x.mode===A_MARCH){
    columnRanks(x,depthAll(x));
    if (x.pend.length && wayNow(x)){ x.path=atOnce(findWaySteps(x.o,x.x,x.y,x.pend[0],x.pend[1],effortOf(x))); x.pend.length=0; }
    if (!x.pend.length && march(x,x.mn)){ const fx=x.path[x.path.length-2], fy=x.path[x.path.length-1]; atOnce(planWaySteps(x,fx,fy)); x.stuck=0; x.near=Infinity; }
  }
  armyLast(x,going);
}
/** Armies holding in the field whose men all stood in their places at the last counting (since v164). Between countings, every BOOK ticks,
    such an army's men keep their places as an army at home does (holdStep): nobody walks, the ranks are not looked at again. An order, a
    battle, a reinforcement or a guest makes it count afresh at once. */
const settled=new Set<number>();
const HOLDING: Human[]=[];
function holdStep(x: Army){
  const men=HOLDING; let nm=0;   // (each man looked up once: since v183, twice; the list written over in place, since v185: emptied, it let go of its room)
  const snap=TIDY.get(x), sid=snap ? snap.ids : null, sref=snap ? snap.refs : null; let k=0;   // (each man as the last tidying of its rows had him, if still listed: since v195)
  for (let r=0;r<x.rows.length;r++){ const row=x.rows[r]; for (let i=0;i<row.length;i++,k++){ const id=row[i], h=!id ? undefined : manAt(sid,sref,k,id); if (!h || h.war!==x.id || h.hp<=0 || indoors(h)) return false; men[nm++]=h; } }   // (one fallen, gone in, or now another army's: looked at in full this tick)
  // (its first nm, the rest left as they are: cut down to each army's size, the list was grown again for the next, anew every army, every tick)
  const heal=!occupying(x), forage=!!x.pkForage;
  for (let i=0;i<nm;i++){ const h=men[i];
    h.led=ledRound;
    if (h.cool>0) h.cool--;
    if ((heal || (forage && h.elite && PERKS[h.elite].forage)) && h.hp<maxHp(h)) h.hp=Math.min(maxHp(h),h.hp+healOf(h,false));
    if (h.duel>=0) unbind(h);
    if (h.foe>=0) h.foe=-1;
  }
  return true;
}
/** The reinforcements of army x on their way: each follows the way from the barracks to the army (worked out again, for all of them, every few
    seconds once a man has come to its end with the army moved on); one who reaches it joins its ranks at the back, a fight or not. */
function* bringUpSteps(x: Army): Generator<void, void, void> {
  // the army is home, or was lost before they came up with it (since v126): they ride back to its barracks and wait there with the others
  // for its next march, rather than stand where it fell (and make up the next army out there, a handful at a time)
  const home=x.mode===A_HOME; let gx=x.x, gy=x.y; if (home){ homeSpotAt(x); gx=HS[0]; gy=HS[1]; }
  const keep: number[]=[];
  for (let $i=0, $L=x.coming; $i<$L.length; $i++){ const id=$L[$i];
    const h=byId.get(id); if (!h || h.hp<=0 || h.war!==x.id || indoors(h)) continue;
    h.led=ledRound; if (h.cool>0) h.cool--;
    if (home && (hypot(h.x-gx,h.y-gy)<12 || byBarracks(h))){ h.war=-1; h.foe=-1; h.duel=-1; h.path=[]; continue; }   // (back at the barracks: in he goes, by any module of it)
    if (!home && hypot(h.x-gx,h.y-gy)<18){ h.path=[]; if (x.host>=0){ h.war=x.host; x.lent.push(h.id); } continue; }   // (there: into the ranks; into its host's, if its army fights in another's battle)
    if (h.path.length && hypot(h.path[h.path.length-2]-gx,h.path[h.path.length-1]-gy)>40) h.path=[];   // (bound elsewhere: the army fell, or set out again)
    if (!h.path.length){
      if (hypot(h.x-gx,h.y-gy)<RIDE_STRAIGHT){ h.path=[gx,gy]; }   // (near: straight to it, over land or water; since v112)
      else {
        if (!x.via.length || W.tickN-x.viaAt>150 || hypot(x.via[x.via.length-2]-gx,x.via[x.via.length-1]-gy)>40){ x.via=yield* rideWaySteps(h.x,h.y,gx,gy); x.viaAt=W.tickN; }   // (a rider's way: over the blocks, cheap)
        h.path=x.via.length ? x.via.slice() : [gx,gy];
      }
    }
    const tx=h.path[0], ty=h.path[1];
    if (hypot(tx-h.x,ty-h.y)<1.2) h.path.splice(0,2); else ride(h,tx,ty);   // (on horseback: half as fast again as the march, wherever the march goes)
    keep.push(id);
  }
  x.coming=keep;
}
/** Every army of kingdom o out in the field sends for the men waiting at its barracks (the 'Reinforce all' button): none of them is moved or
    given another order, the men ride to each where it is. Returns how many armies sent for them. */
export function reinforceAll(o: number){
  let k=0;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.o===o && !x.garrison && !armyProblem(o,x.id,'reinforce')){ reinforce(x); k++; } }
  return k;
}
/** Army x's men waiting at its barracks set out to join it where it is. */
function reinforce(x: Army){
  for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (fit(h) && h.war<0){ h.war=x.id; h.foe=-1; h.duel=-1; h.path=[]; h.task=TASK_ROAM; x.coming.push(h.id); } }
  x.via=[]; x.viaAt=-1e9;
  on.armyOrdered(x.o,x.id,'reinforce',x.goal);
}
/** How many of army x's men wait at its barracks (they would answer a reinforce order). */
export const waiting = (x: Army) => x.mode===A_HOME ? 0 : membersOf(x).filter(h => fit(h) && h.war<0).length;
/** The column marches along its way, as fast as its men keep up; its head leaves a trail the ranks behind follow. A column that gets no nearer
    its next waypoint for a while looks for its way again from where it stands: true then (stepArmySteps looks, since v185). */
function march(x: Army, men: Human[]): boolean {
  if (!x.path.length){ arrive(x); return false; }
  const gx=x.path[0], gy=x.path[1], dx=gx-x.x, dy=gy-x.y, d=hypot(dx,dy);
  // how far the heads of its files are from their places: a column waits a little for its stragglers, never stops for them
  let lag=0, k=0; const head=x.rows[0] ?? []; for (let i=0;i<head.length;i++){ const h=byId.get(head[i]); if (h && nRanks){ slotAt(x,0,i); lag+=hypot(h.x-SXY[0],h.y-SXY[1]); k++; } }
  lag/=Math.max(1,k);
  const t=tileOf(x.x,x.y), tm=isLand[t] ? TMULT[terr[t]] || 1 : 1.6, sp=ARMY_SP/Math.sqrt(tm)*(lag>16 ? 0.5 : lag>8 ? 0.75 : 1)*0.1*fastPace(men,t);
  if (d<x.near-0.02){ x.near=d; x.stuck=0; } else if (++x.stuck>120) return true;   // (no nearer for 12 s: the way is looked for again)
  if (d<=sp || d<0.01){ x.x=gx; x.y=gy; x.path.splice(0,2); x.near=Infinity; x.stuck=0; trail(x); if (!x.path.length) arrive(x); return false; }
  const ux=dx/d, uy=dy/d;
  x.x+=ux*sp; x.y+=uy*sp;
  x.fx=ux; x.fy=uy;
  trail(x);
  void men;
  return false;
}
/** The head of x's column marks where it has been (a point every pixel), as far back as its last rank needs. */
function trail(x: Army){
  const T=x.trail;
  if (!T.length || hypot(T[0]-x.x,T[1]-x.y)>=1){ T.unshift(x.x,x.y); }
  const ranks=depthAll(x);
  const keep=Math.ceil(ranks*RANK_GAP+8)*2+4; if (T.length>keep) T.length=keep;
}
/** x has reached the end of its way. */
function arrive(x: Army){
  if (x.order===O_RETURN){
    // home once its men are in: each goes in as he comes by a module of his barracks (stepArmy, since v183; before, the whole army had to
    // stand within 12 pixels of its middle, which a column of more than a few men never did, and it stood outside for a minute). Those still out
    // walk straight in; any held up (over the water, on foreign ground) are brought in after 30 seconds.
    if (++x.stuck<300) return;
    for (let $i=0, $L=membersOf(x); $i<$L.length; $i++) { const h=$L[$i]; if (h.war===x.id && h.hp>0){ const u=unitAt(h.base); if (u){ h.x=u.x; h.y=u.y; } } }
    homeNow(x);
    return;
  }
  x.mode=A_HOLD;
  if (x.order===O_RETREAT){ x.order=O_NONE; x.goal=0; }
  const c=x.goal ? capitalIn(x.goal) : 0;   // (at a castle: the besiegers face it, its defenders face out from it)
  if (c && (siegeTarget(x) || atDefence(x,c))){ const [ux,uy]=siegeSide(c), k=siegeTarget(x) ? -1 : 1; x.fx=ux*k; x.fy=uy*k; }
}
/** An army with nobody left in the field: it has lost (its men at home stay its depot). */
function lost(x: Army){
  breakOff(x,true);
  const was=x.goal;
  x.mode=A_HOME; x.order=O_NONE; x.goal=0; x.enemy=0; x.path=[]; x.pend.length=0; x.rows=[]; x.spearRows=0; x.men=0; x.safe=0;
  on.armyLost(x.o,x.id,was);
}
/* ---------- armies together: a battle reinforced, a province shared ----------
   Any number of a kingdom's armies may be sent to one region. One that comes to a battle of its kingdom's there (or stands in that region
   when the battle begins near it) joins it: its men take their places in the fighting army's ranks by the priority lines (spearmen in the
   spearmen's rows, archers in the archers'), and fight as one army. Two of a kingdom's armies holding the same region merge the same way
   (since v98), the older one's ranks taking the other's men, so they stand and fight as one. The merge is for as long as they share the
   region: when the host moves on, or the guest is given an order, the guest takes its men back. Nobody is rerouted: a guest whose goal was
   another region (it joined a battle on its way) goes on there once the battle is over; one whose goal was this region holds it, where it
   stands (a castle's garrison goes back in). */
function joinBattles(){
  const now=W.tickN;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const g=$L[$i];
    if (g.mode===A_HOME || g.mode===A_BATTLE || g.host>=0 || !g.men || g.safe>now || g.order===O_RETURN || g.order===O_RETREAT || g.garrison) continue;   // (a garrison joins nobody's battle)
    const rg=region[tileOf(g.x,g.y)];
    let best: Army | undefined, bd=(ENGAGE_R*1.6)**2;
    if (g.mode===A_HOLD && !g.garrison && !g.guests.length && rg){   // (holding a region another of its kingdom's holds: the two stand as one)
      for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const h=$L[$i];
        if (h===g || h.o!==g.o || h.mode!==A_HOLD || h.host>=0 || h.garrison || h.id>g.id || !h.men || region[tileOf(h.x,h.y)]!==rg) continue;
        best=h; break;
      }
      if (best){ joinBattle(g,best); continue; }
    }
    for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const h=$L[$i];
      if (h===g || h.mode!==A_BATTLE || h.host>=0 || h.garrison) continue;   // (and nobody joins the garrison's: the siege battle is the castle's alone, since v108)
      if (h.o!==g.o){ const f=armyById.get(h.foe); if (!allied(g.o,h.o) || !f || !W.atWar[g.o*W.M+f.o]) continue; }   // (an ally's battle with an enemy of both: its ranks take them in for the battle)
      const rh=region[tileOf(h.x,h.y)]; if (!(g.garrison || g.goal===rh || rg===rh)) continue;
      { const sg=siegeTarget(g), dc=toCastle(g); if (sg && siegeTarget(h)!==sg) continue; if (dc && !atDefence(h,dc)) continue; }   // (a besieger joins only its siege's battle, a capital's defence only the battle at the castle)
      const d=(g.x-h.x)**2+(g.y-h.y)**2; if (d<bd){ bd=d; best=h; }
    }
    if (best) joinBattle(g,best);
  }
}
function joinBattle(g: Army, h: Army){
  g.lent=[];
  for (let $i=0, $L=g.rows; $i<$L.length; $i++) { const row=$L[$i]; for (let $i=0, $L=row; $i<$L.length; $i++){ const id=$L[$i]; const m=id ? byId.get(id) : undefined; if (m && m.hp>0){ m.war=h.id; m.foe=-1; if (m.duel>=0) unbind(m); g.lent.push(m.id); } } }
  g.host=h.id; g.rows=[]; g.spearRows=0; g.men=0; g.path=[]; g.mode=A_HOLD; g.foe=-1;
  h.guests.push(g.id);
  on.armyOrdered(g.o,g.id,'join',region[tileOf(h.x,h.y)]);
}
/** The armies merged into another take their men back once it is no longer fighting or holding the region they share (it has moved on,
    or is gone), or once a battle they joined on their way elsewhere is over. */
function releaseGuests(){
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const g=$L[$i];
    if (g.host<0) continue;
    const H=armyById.get(g.host);
    if (H && H.mode===A_BATTLE) continue;
    if (H && H.mode===A_HOLD) continue;   // (the battle won, it stays merged with the army it fought with, where they fought: since v111)
    releaseGuest(g,H);
  }
}
function releaseGuest(g: Army, H: Army | undefined){
  let alive=0;
  for (let $i=0, $L=g.lent; $i<$L.length; $i++){ const id=$L[$i]; const m=byId.get(id); if (m && m.hp>0 && (!H || m.war===H.id)){ m.war=g.id; m.foe=-1; alive++; } }
  if (H) H.guests=H.guests.filter(k => k!==g.id);
  g.host=-1; g.lent=[]; g.rows=[]; g.trail=[]; g.mode=A_HOLD; g.men=alive;
  if (H){ g.x=H.x; g.y=H.y; g.fx=H.fx; g.fy=H.fy; }
  if (!alive || g.garrison) return;   // (nobody left: it is lost; a garrison goes back in by itself)
  const here=region[tileOf(g.x,g.y)];
  if (here && g.goal!==here && (g.order===O_ATTACK || g.order===O_DEFEND)) g.goal=here;   // (since v111 it goes nowhere by itself: it holds where it stands)
  g.path=[]; g.pend.length=0; g.mode=A_HOLD;
}

/* ---------- a castle's garrison ----------
   Every castle keeps a garrison of tier I spearmen, 10, 20 or 30 by its tier, inside its walls (out of sight, not counted with the kingdom's
   people, unpaid). When an enemy army comes before the castle they march out and form up before it, facing the enemy, as an army of the
   castle's (priority line 1; the castle itself is the last line, 5, shooting from its walls), and fight the siege as any battle is fought.
   Once the siege is over the survivors go back in, where they heal at the usual rate; the castle raises one more man every 30, 25 or 20
   seconds (by its tier) while it is short of its garrison and not besieged. */
function garrisons(){
  const N=W.nations, gone=new Set<number>();
  const grow=(a: Int32Array) => { const t=new Int32Array(N.length); t.set(a.subarray(0,Math.min(t.length,a.length))); return t; };
  if (W.garTimer.length!==N.length) W.garTimer=grow(W.garTimer);
  if (W.garCap.length!==N.length) W.garCap=grow(W.garCap);
  for (let c=1;c<N.length;c++){
    const C=N[c], G=armyById.get(GARRISON_ID+c);
    if (!C.alive || C.capTile<0){ W.garHp[c]=[]; if (G) dropGarrison(G); continue; }
    const tier=castleTier(c), cap=GARRISON[tier] ?? GARRISON[1], full=SOLDIER_HP[1];
    const inside=W.garHp[c] ??= Array.from({ length:cap }, () => full);   // (a new castle's garrison is full)
    if (W.garCap[c] && cap>W.garCap[c]) for (let k=W.garCap[c];k<cap;k++) inside.push(full);   // (its castle researched: 20/20, then 30/30)
    W.garCap[c]=cap;
    for (let k=0;k<inside.length;k++) if (inside[k]<full) inside[k]=Math.min(full,inside[k]+HEAL);
    if (G) G.crew=G.crew.filter(id => { const h=byId.get(id); return !!h && h.hp>0; });
    // the castle is the last line of its kingdom's: its garrison comes out only once no army of its kingdom's stands before it, and goes back in
    // (to heal) when one comes
    const sally=W.siege[c] && !defendersAt(c);
    if (sally){
      W.garTimer[c]=0;
      if (!G && inside.length) deployGarrison(c);
      if (!G || G.order!==O_RETURN) continue;
    }
    if (G && G.host<0 && G.order!==O_RETURN && (!sally)){ if (G.mode===A_BATTLE) breakOff(G); G.order=O_RETURN; G.path=[]; if (G.mode!==A_HOME) G.mode=A_HOLD; }   // (the siege is over, or an army of theirs has come: back in)
    if (G && G.order===O_RETURN){
      const [gx,gy]=doorOf(C);
      G.crew=G.crew.filter(id => { const h=byId.get(id)!; if (hypot(h.x-gx,h.y-gy)>2.5) return true; inside.push(h.hp); gone.add(h.id); return false; });
    }
    if (G && !G.crew.length) dropGarrison(G);
    if (W.siege[c]) W.garTimer[c]=0;   // (no new man while besieged)
    else if (inside.length+(G ? G.crew.length : 0)<cap){ if (++W.garTimer[c]>=GARRISON_TICKS[tier]){ if (takeSleeper(C)) inside.push(full); else { const v=recruitFor(c,gone); if (v){ inside.push(full); gone.add(v.id); release(v); } } W.garTimer[c]=0; } }   // (each new man of the garrison is a villager of the kingdom's)   // (a sleeper first, straight from his bed: since v112)
    else W.garTimer[c]=0;
  }
  if (gone.size){ W.humans=W.humans.filter(h => !gone.has(h.id)); for (const id of gone) byId.delete(id); }
}
/** A villager of kingdom c's to join its castle's garrison: one with nothing to do first (no trade, not building), else any but a beggar. */
function recruitFor(c: number, gone: Set<number>){
  let any: Human | undefined;
  for (let $i=0, $L=W.humans; $i<$L.length; $i++){ const h=$L[$i];
    if (h.o!==c || h.kind===H_SOLDIER || h.beggar || h.hp<=0 || gone.has(h.id) || switching(h)) continue;
    if (h.work<0 && h.home<0) return h;
    any ??= h;
  }
  return any;
}
/** Is an army at war with kingdom c in the field in c's capital region? */
function enemyAtCastle(c: number){
  const r=region[W.nations[c].capTile];
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.o!==c && x.mode!==A_HOME && x.men>0 && W.atWar[x.o*W.M+c] && region[tileOf(x.x,x.y)]===r) return true; }
  return false;
}
/** Is an army of kingdom c's (not its garrison) in the field before its castle: in the castle's region, or within reach of it? */
export function defendersNear(c: number){
  const C=W.nations[c]; if (!C?.alive || C.capTile<0) return false;
  const [cx,cy]=castleXY(C), cr=region[C.capTile];
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.o!==c || x.garrison || x.mode===A_HOME || x.host>=0 || !x.men) continue;
    if (hypot(x.x-cx,x.y-cy)<SIEGE_R*2 || region[tileOf(x.x,x.y)]===cr) return true;
  }
  return false;
}
/** Is kingdom c's garrison out before its castle, fighting (not going back in)? */
const garrisonOut = (c: number) => { const G=armyById.get(GARRISON_ID+c); return !!G && G.order!==O_RETURN && G.crew.length>0; };
/** Kingdom c's garrison marches out of its castle's gate and forms up before the castle, facing the enemy. */
function deployGarrison(c: number){
  const C=W.nations[c], a=W.siege[c], [cx,cy]=castleXY(C), [gx,gy]=doorOf(C);
  let foe: Army | undefined, bd=Infinity;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i]; if (x.o!==a || x.mode===A_HOME || !x.men) continue; const d=(x.x-cx)**2+(x.y-cy)**2; if (d<bd){ bd=d; foe=x; } }
  void foe; const [fx,fy]=siegeSide(c), [px,py]=defencePos(c);   // (at the defensive position, facing out: since v123)
  void cx; void cy;
  const G: Army={ id:GARRISON_ID+c, o:c, plots:[], x:px, y:py, fx, fy, mode:A_HOLD, order:O_DEFEND, goal:region[C.capTile], enemy:a, path:[], foe:-1, rows:[], spearRows:0, phase:0, since:0, men:0, safe:0, stand:true, hitAt:-1e9, leader:-1, trail:[], stuck:0, near:Infinity, roll:0, rollAt:0, coming:[], via:[], viaAt:-1e9, next:null, lastFoe:-1, garrison:true, crew:[], host:-1, guests:[], lent:[], mn:[], pend:[], clash:undefined, aDeal:undefined, aBlow:undefined, aShot:undefined, aTake:undefined, pkTake:undefined, pkBack:undefined, pkRegen:undefined, pkForage:undefined, pkDeep:undefined, pkFew:undefined, pkMany:undefined, pkSiege:undefined, pkHold:undefined };
  for (let $i=0, $L=W.garHp[c]; $i<$L.length; $i++){ const hp=$L[$i];
    const h=makeHuman(C,H_SOLDIER,gx+(W.prand()-0.5)*3,gy+0.5); h.gar=true; h.hp=hp; h.tier=1; h.war=G.id; h.task=TASK_ROAM;
    W.humans.push(h); byId.set(h.id,h); (soldiersOf[c] ??= []).push(h); G.crew.push(h.id);
  }
  W.garHp[c]=[]; G.men=G.crew.length;
  W.armies.push(G); armyById.set(G.id,G);
  on.armyOrdered(c,G.id,'garrison',G.goal);
}
function dropGarrison(G: Army){
  if (G.host>=0) releaseGuest(G,armyById.get(G.host));
  for (let $i=0, $L=G.guests; $i<$L.length; $i++){ const gid=$L[$i]; const g=armyById.get(gid); if (g) releaseGuest(g,G); }
  W.armies=W.armies.filter(x => x!==G); armyById.delete(G.id);
}
/** Kingdom c's castle garrison: how many men it has (in and out) and how many it can have. */
export function garrisonOf(c: number): { men: number; cap: number; next: number } {
  const G=armyById.get(GARRISON_ID+c), cap=GARRISON[castleTier(c)] ?? GARRISON[1];
  const men=(W.garHp[c]?.length ?? cap)+(G ? G.crew.length : 0);
  return { men, cap, next: men<cap ? Math.max(0,GARRISON_TICKS[castleTier(c)]-(W.garTimer[c] ?? 0)) : 0 };
}

/** An army at home stays in its barracks (since v125), its new recruits too, whatever enemy comes near (they came out one by one and were cut
    down): it comes out only when ordered, or when the region of its barracks is occupied by an enemy, which forces it out to fight for it. */
function homeDefence(){
  const M=W.M, small=conquest();
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.mode!==A_HOME || x.garrison || x.host>=0 || !membersOf(x).some(h => fit(h) && h.war<0)) continue;
    const r=region[tileOf(x.x,x.y)], k=r ? (small ? takerOf(r,x.o) : W.rOcc[r]) : 0; if (!k || !W.atWar[x.o*M+k]) continue;
    sendOut(x,r,O_DEFEND,k); x.mode=A_HOLD; x.path=[]; on.armyOrdered(x.o,x.id,'defend',r);
  }
}
/** In a 1v1 or 2v2, where a region taken is lost at once (since v199): the kingdom an army of which is taking region r from o (holding there,
    o's flag going down), or 0. The army at home in its barracks there comes out to fight for it before it is lost. */
function takerOf(r: number, o: number){
  if (W.rOwner[r]!==o || W.rFlag[r]>=1) return 0;
  for (let i=0;i<W.armies.length;i++){ const y=W.armies[i]; if (y.o!==o && y.mode===A_HOLD && y.men>0 && W.atWar[y.o*W.M+o] && region[tileOf(y.x,y.y)]===r) return y.o; }
  return 0;
}
/** Hostile armies close enough take each other on (one fight each: an army already fighting is left to it). */
/** A garrison that takes no part in a fight: on its way back in, or with an army of its kingdom's before the castle (a field battle is the
    armies' own; the siege battle comes after it, since v108). */
const keptIn = (x: Army) => x.garrison && (x.order===O_RETURN || defendersAt(x.o));
/** May armies x and y, close together, fight (since v126)? Only in the same region (or sea region): an army isn't pulled into a fight over a
    border; or, on their way, when both are bound for the same region and meet. */
const sameField = (x: Army, y: Army) => placeAt(x.x,x.y)===placeAt(y.x,y.y) || (x.goal>0 && x.goal===y.goal);
function engage(){
  const A=W.armies, M=W.M, now=W.tickN;
  for (let i=0;i<A.length;i++){
    const x=A[i]; if (x.mode===A_HOME || x.mode===A_BATTLE || !x.men || keptIn(x)) continue;
    let best: Army | undefined, bd=ENGAGE_R*ENGAGE_R;
    for (let j=0;j<A.length;j++){
      const y=A[j]; if (y===x || y.mode===A_HOME || y.mode===A_BATTLE || !y.men || !W.atWar[x.o*M+y.o] || keptIn(y)) continue;
      if ((x.safe>now && x.lastFoe===y.id) || (y.safe>now && y.lastFoe===x.id)) continue;   // (an army that broke off is let go by that enemy a while; any other takes it on)
      const d=(x.x-y.x)**2+(x.y-y.y)**2; if (!(d<bd)) continue;   // (the nearness first, the cheap test: since v202, the siege tests first for every pair)
      if (!mayFight(x,y)) continue;   // (a siege, and a capital's defence on its way: since v123)
      if (!sameField(x,y)) continue;   // (never across a border: since v126)
      bd=d; best=y;
    }
    if (!best) continue;
    const y=best;
    x.stand=x.mode===A_HOLD; y.stand=y.mode===A_HOLD;
    x.pkHold=holdsGround(x); y.pkHold=holdsGround(y);
    x.mode=y.mode=A_BATTLE; x.foe=y.id; y.foe=x.id; x.roll=y.roll=0; x.phase=y.phase=0; x.since=y.since=now; x.clash=y.clash=-1;   // (the battle begins with a fire phase; each line rolls its die as each phase begins)
    const c=capitalIn(region[tileOf((x.x+y.x)/2,(x.y+y.y)/2)]); if (c && (x.o===c || y.o===c)) W.siegeFrom[c]=now;   // (a battle before a castle: its phases count from now; the castle's archers shoot only in the siege battle, its garrison against the besiegers)
    on.battle(x.o,y.o,(x.x+y.x)/2,(x.y+y.y)/2);
  }
}
/** One tick of the battle between x and y.
    The lines. Each army's front row is its fighting row. Spearmen close with the enemy: the army that was holding its ground stays and the
    other comes up to it (both, if both or neither held); an army whose front row is archers never advances (the enemy's spearmen come to
    it), and two armies of archers alone stay where they are and shoot.
    The phases. A battle is fire, melee, fire, melee…, three ticks each (a tick a second on the clock), and each side rolls a die as each phase
    begins, for all its blows or arrows of that phase. In a fire phase every archer who is not in the melee looses one arrow a tick, at a man
    of the enemy army picked at random (its front rows likelier); nobody strikes, but the lines close and men take their places. In a melee
    phase every man of the two fighting rows strikes once a tick: the man opposite him, or with nobody opposite the nearest man of the enemy's
    fighting row with room about him (a man can be struck by three at once: from the front and from each side). The rows behind wait; archers
    whose row is the fighting row, with the enemy upon them, fight hand to hand and do not shoot. A fighting row fights until its last man is
    down; only then does the next row move up (tidyRows). */
interface Fighter { h: Human; px: number; py: number; s: number; own: Army; foe: Army; to: Fighter | null; gx: number; gy: number; set: boolean; front: boolean; load: number; side0: number; side1: number; wall: boolean; d: number }
/** The castles whose walls fell in a siege battle this tick: [kingdom, stormer] (their fall is dealt with once the fights are over). */
let fallen: [number, number][]=[];
/* (since v187 a battle's tick makes no garbage: its fighters are kept and used again from one fight to the next, its two front rows, the men
   with nobody opposite, the blows dealt and the archers' targets are lists kept for the purpose, written over each time; the same order of
   everything, every die and every event. Before, a new man of a front row, a pair for his flanks, a list of the blows and a group of five for
   each, the rows spread out into new lists twice, at every battle, every tick) */
const FPOOL: Fighter[]=[]; let fpN=0;
function fighter(h: Human, px: number, py: number, s: number, own: Army, foe: Army): Fighter {
  let f=FPOOL[fpN];
  if (!f){ f={ h, px, py, s, own, foe, to:null, gx:px, gy:py, set:false, front:false, load:0, side0:0, side1:0, wall:false, d:0 }; FPOOL[fpN]=f; }
  else { f.h=h; f.px=px; f.py=py; f.s=s; f.own=own; f.foe=foe; f.to=null; f.gx=px; f.gy=py; f.set=false; f.front=false; f.load=0; f.side0=0; f.side1=0; f.wall=false; f.d=0; }
  fpN++; return f;
}
// (the lists below are used up to a count, the rest left as it is: a list cut down to a shorter length lets go of its room, and is grown anew)
const FA: Fighter[]=[], FB: Fighter[]=[], FREE: Fighter[]=[];
/** Army m's front row, facing foe, into out: its men alive, at their places in the row (s: along the line through the battle's middle). How many. */
function rowInto(out: Fighter[], m: Army, foe: Army, mx: number, my: number, rx: number, ry: number){
  const row=m.rows[0]; if (!row) return 0; let n=0;
  for (let i=0;i<row.length;i++){ const h=row[i] ? byId.get(row[i]) : undefined; if (!h || h.hp<=0) continue; slotAt(m,0,i); const px=SXY[0], py=SXY[1]; out[n++]=fighter(h,px,py,(px-mx)*rx+(py-my)*ry,m,foe); }
  return n;
}
let NEAR_D=0;
/** The man of the first nE of E nearest f along the line with room about him (NEAR_D: how far along). */
function nearOf(f: Fighter, E: Fighter[], nE: number): Fighter | null { let b: Fighter | null=null, bd=Infinity; for (let i=0;i<nE;i++){ const e=E[i]; if (e.load>=FLANKERS) continue; const dd=Math.abs(e.s-f.s); if (dd<bd){ bd=dd; b=e; } } NEAR_D=bd; return b; }
/** The blows and arrows of a battle's tick, dealt as it goes and landing at its end: target, damage, by kingdom, his army, who. */
const DT: Human[]=[], DK: number[]=[], DO: number[]=[], DF: Army[]=[], DH: Human[]=[]; let nDealt=0;
function deal(e: Human, k: number, o: number, foe: Army, h: Human){ DT[nDealt]=e; DK[nDealt]=k; DO[nDealt]=o; DF[nDealt]=foe; DH[nDealt]=h; nDealt++; }
const APOOL: Human[]=[], AWEIGHT: number[]=[];   // (the archers' targets and their weights)
function closeIn(m: Army, tx: number, ty: number, step: number){ const ex=tx-m.x, ey=ty-m.y, e=hypot(ex,ey); if (e<=step){ m.x=tx; m.y=ty; } else { m.x+=ex/e*step; m.y+=ey/e*step; } }
function fight(x: Army, y: Army){
  // a siege battle (since v123): the besieger and the castle's defenders, square before its walls on the side of its siege
  const sc=siegeTarget(x) || siegeTarget(y), S=sc ? (siegeTarget(x)===sc ? x : y) : null, Dn=S ? (S===x ? y : x) : null;
  const siege=!!S && !!Dn && (Dn.o===sc || allied(Dn.o,sc)), [ux,uy]=siege ? siegeSide(sc) : [0,0];
  let dx=y.x-x.x, dy=y.y-x.y; const d=hypot(dx,dy)||1; dx/=d; dy/=d;
  if (siege){ dx=Dn===x ? ux : -ux; dy=Dn===x ? uy : -uy; }   // (x to y: out from the castle, or in to it)
  x.fx=dx; x.fy=dy; y.fx=-dx; y.fy=-dy;
  const ax=x.rows.length>0 && !x.spearRows, ay=y.rows.length>0 && !y.spearRows;   // its front row is archers
  const step=ARMY_SP*0.1;
  if (siege){ const [px,py]=defencePos(sc); closeIn(Dn!,px,py,step); closeIn(S!,Dn!.x+ux*GAP,Dn!.y+uy*GAP,step); }   // (the defenders hold before the walls, the besiegers come up to them)
  else if (!(ax && ay)){
    const hx=ax || (!ay && x.stand), hy=ay || (!ax && y.stand);
    if (hx && !hy) closeIn(y,x.x+dx*GAP,x.y+dy*GAP,step);
    else if (hy && !hx) closeIn(x,y.x-dx*GAP,y.y-dy*GAP,step);
    else { const mx=(x.x+y.x)/2, my=(x.y+y.y)/2; closeIn(x,mx-dx*GAP/2,my-dy*GAP/2,step); closeIn(y,mx+dx*GAP/2,my+dy*GAP/2,step); }
  }
  const contact=(siege || !(ax && ay)) && hypot(y.x-x.x,y.y-x.y)<=GAP+0.9;
  // the phase, and each side's die for it
  const t=W.tickN-x.since, ph=((t/PHASE_TICKS)|0)%2===0 ? PH_FIRE : PH_MELEE, beat=t%BATTLE_TICK;
  if (t%PHASE_TICKS===0 || !x.roll || !y.roll) for (let s=0;s<2;s++){ const m=s ? y : x; m.roll=1+((W.prand()*6)|0); m.rollAt=W.tickN; m.phase=ph; on.battleRoll(m.o,m.id,m.roll); }
  x.phase=y.phase=ph;
  x.pkFew=x.men<y.men; x.pkMany=x.men>y.men; y.pkFew=!x.pkFew && y.men<x.men; y.pkMany=x.pkFew; x.pkSiege=y.pkSiege=siege;   // (for the traits' conditions: sim/perks.ts)
  // the clash (since v131): the first melee phase in which the lines meet, whenever in the battle that is (a charge lasts through it)
  if (contact && ph===PH_MELEE) for (let s=0;s<2;s++){ const m=s ? y : x; if (m.clash===undefined || m.clash<0) m.clash=W.tickN-t%PHASE_TICKS; }
  // the fighting rows: who each man goes for
  const rx=-dy, ry=dx, mx=(x.x+y.x)/2, my=(x.y+y.y)/2;
  fpN=0;
  const A=FA, B=FB, nA=rowInto(FA,x,y,mx,my,rx,ry), nB=rowInto(FB,y,x,mx,my,rx,ry);
  // a tick is simultaneous: everyone alive as it begins acts in it, whoever is hit first (the blows and arrows are dealt, then they land)
  nDealt=0;
  if (contact){
    // first the men with an enemy opposite: each holds his place and fights him
    for (let s=0;s<2;s++){ const own=s ? B : A, no=s ? nB : nA, E=s ? A : B, nE=s ? nA : nB; for (let i=0;i<no;i++){ const f=own[i]; const e=nearOf(f,E,nE); if (e && NEAR_D<=FILE_GAP*0.51){ f.to=e; f.set=true; e.load++; e.front=true; } } }
    // then the men with nobody opposite, the nearest to an enemy first: each goes for the nearest enemy with room about him. That man holds
    // his place (and takes him on, if he had nobody); the one who comes stands before him, or at his side if another is there already
    // a besieger with no defender opposite is in the breach: past the end of their line, to the wall (since v123)
    if (siege){ const [cx,cy]=castleXY(W.nations[sc]); const L=S===x ? A : B, nL=S===x ? nA : nB; for (let i=0;i<nL;i++) { const f=L[i]; if (!f.to){ const along=(f.px-cx)*ux+(f.py-cy)*uy; f.wall=true; f.set=true; f.gx=f.px-ux*(along-WALL_AT); f.gy=f.py-uy*(along-WALL_AT); } } }
    // (in order of how near each is to an enemy, ties by man: put in place one by one, the order a sort gives)
    const free=FREE; let nf=0;
    for (let s=0;s<2;s++){ const L=s ? B : A, nL=s ? nB : nA; for (let i=0;i<nL;i++){ const f=L[i]; if (f.to || f.wall) continue; if (f.own===x) nearOf(f,B,nB); else nearOf(f,A,nA); f.d=NEAR_D;
      let j=nf++; while (j>0){ const p=free[j-1]; if ((p.d-f.d || p.h.id-f.h.id)>0){ free[j]=p; j--; } else break; } free[j]=f; } }
    for (let i=0;i<nf;i++){ const f=free[i];
      if (f.to) continue;   // (taken on meanwhile by a man who came for him: he holds his place)
      const e=f.own===x ? nearOf(f,B,nB) : nearOf(f,A,nA); if (!e) continue;
      f.to=e; e.load++;
      if (!e.to){ e.to=f; e.set=true; f.load++; f.front=true; }
      const away=f.own===x ? -1 : 1;
      if (!e.front){ e.front=true; f.gx=e.gx+away*dx*GAP; f.gy=e.gy+away*dy*GAP; }
      else { const sg=f.s>=e.s ? 1 : -1, k=sg>0 ? ++e.side1 : ++e.side0; f.gx=e.gx+away*dx*GAP+rx*sg*1.5*k; f.gy=e.gy+away*dy*GAP+ry*sg*1.5*k; }
      f.s=(f.gx-mx)*rx+(f.gy-my)*ry; f.set=true;
    }
  }
  for (let s=0;s<2;s++){ const L=s ? B : A, nL=s ? nB : nA; for (let j=0;j<nL;j++){ const f=L[j];
    const h=f.h, e=f.to; h.led=ledRound;
    if (h.duel>=0) unbind(h);
    h.foe=e ? e.h.id : -1;
    walk(h,f.gx,f.gy,f.gx!==f.px || f.gy!==f.py ? 1.4 : 1);
    if (e && ph===PH_MELEE && beat===STRIKE_BEAT && hypot(e.h.x-h.x,e.h.y-h.y)<=REACH){ const k=blow(h,e.h,f.own,f.foe); if (k) deal(e.h,k,h.o,f.foe,h); }
    else if (e && ph===PH_FIRE && h.elite && PERKS[h.elite].close && !h.arch && beat===STRIKE_BEAT && hypot(e.h.x-h.x,e.h.y-h.y)<=REACH){   // (a melee skirmisher fires up close in the fire phases: the man before him, for his blow, as a missile; since v131)
      on.arrowShot(h.x,h.y-3,e.h.x,e.h.y-2,false,e.h.id,h.id);
      if (W.prand()<HIT_CHANCE) deal(e.h,blowOf(h)*CLOSE_K*(1+((W.prand()*3|0)-1)*STRIKE_SWING)*perkMul(h,e.h,true,f.own,f.foe)*diceFactor(rollOf(h,f.own.roll || 3))*dmgMul(h.o),h.o,f.foe,h);
    }
    else if (f.wall && !h.arch && ph===PH_MELEE && beat===STRIKE_BEAT && hypot(f.gx-h.x,f.gy-h.y)<2.5){   // (in the breach: he strikes the wall)
      const q=W.nations[sc].capPlot; on.swing(h.id,-1);
      if (W.prand()<HIT_CHANCE){ pHp[q]+=blowOf(h)*BLD_BLOW*(1+((W.prand()*3|0)-1)*STRIKE_SWING)*dmgMul(h.o)*wallsOf(h); on.hit(h.x-ux*2,h.y-uy*2-2,false,-1,h.id); if (W.tickN%10===0) on.plotChanged(q); if (pHp[q]>=bldHp(q) && !fallen.some(([k]) => k===sc)) fallen.push([sc,S!.o]); }
    }
  } }
  // the pikes: in a melee phase the men of the second row who carry pikes strike over the front row's shoulders, at the enemy before it
  if (contact && ph===PH_MELEE && beat===STRIKE_BEAT) for (let s=0;s<2;s++){ const m=s ? y : x, foeRow=s ? A : B, nRow=s ? nA : nB, foe=s ? x : y;
    if (m.spearRows<2 || !nRow) continue;
    for (let r=1;r<Math.min(3,m.spearRows);r++){ const R=m.rows[r]; for (let j=0;j<R.length;j++){ const id=R[j];   // (the third row: a sarissa's, since v181)
      const h=id ? byId.get(id) : undefined; if (!h || h.hp<=0 || !isPike(h) || (r===2 && !PERKS[h.elite].pike3)) continue;
      const s2=(h.x-mx)*rx+(h.y-my)*ry; let e: Fighter | undefined, bd=Infinity; for (let i=0;i<nRow;i++){ const f=foeRow[i]; const dd=Math.abs(f.s-s2); if (dd<bd){ bd=dd; e=f; } }
      if (e && bd<=FILE_GAP*1.6 && (e.h.x-h.x)*m.fx+(e.h.y-h.y)*m.fy<=REACH+r*RANK_GAP){ const k=blow(h,e.h,m,foe); if (k) deal(e.h,k*PIKE_BACK,h.o,foe,h); }   // (in his place: since v195 no pike strikes from further back, on his way up to it; at half a blow since v198)
    } }
  }
  // the archers: one arrow a tick each in a fire phase, but for those in the melee (skirmishers shoot in the melee phases too; a volley of
  // handguns every other tick; the accurate shoot from the third row as well)
  for (let s=0;s<2;s++){ const m=s ? y : x, foe=s ? x : y;
    let pooled=false, np=0, total=0; const pool=APOOL, weight=AWEIGHT;
    if (beat!==STRIKE_BEAT) continue;   // (a volley: every archer who can shoot looses at once)
    const volleyTurn=((W.tickN-m.since)/BATTLE_TICK|0)%2===0;
    const last=m.pkDeep ? m.rows.length : Math.min(m.rows.length,m.spearRows+ARCHER_ROWS);   // (only the archer rows nearest the front see the enemy; a deep-shooting man sees over them all)
    for (let r=m.spearRows;r<last;r++){
      const upon=r===0 && contact;   // (the enemy is upon this row: it fights hand to hand, but for a point-blank shot's men)
      const R=m.rows[r];
      for (let j=0;j<R.length;j++){ const id=R[j];
        const h=id ? byId.get(id) : undefined; if (!h || !h.arch || h.hp<=0) continue;
        const P=h.elite ? PERKS[h.elite] : undefined;
        if (upon && !(P && P.pointblank && ph===PH_FIRE)) continue;
        if (ph!==PH_FIRE && !(P && P.loose)) continue;
        if (r>=m.spearRows+ARCHER_ROWS && !(P && P.deep)) continue;
        if (P && P.volley && !volleyTurn) continue;
        if (!pooled){
          pooled=true;
          for (let k=0;k<foe.rows.length;k++){ const FR=foe.rows[k]; for (let i=0;i<FR.length;i++){ const eid=FR[i]; const e=eid ? byId.get(eid) : undefined; if (!e || e.hp<=0) continue; const w=k===0 ? 3 : k===1 ? 2 : 1; pool[np]=e; weight[np]=w; np++; total+=w; } }
        }
        if (!total) break;
        let p=W.prand()*total, i=0; while (i<np-1 && p>=weight[i]){ p-=weight[i]; i++; }
        const e=pool[i];
        if (W.prand()<hitOf(h)) deal(e,arrowOf(h)*perkMul(h,e,true,m,foe)*diceFactor(rollOf(h,m.roll || 3))*dmgMul(m.o)*(P && P.crit && W.prand()<0.25 ? 2 : 1),m.o,foe,h);   // (an arrow may miss)
        on.arrowShot(h.x,h.y-3,e.x,e.y-2,false,e.id,h.id);
      }
    }
  }
  for (let i=0;i<nDealt;i++){ const e=DT[i], k=DK[i], o=DO[i], foe=DF[i], h=DH[i];
    if (e.hp<=0) continue;
    e.hp-=k; e.by=o; stung(h,e);
    if (e.hp<=0){ tally(o,e.o); foe.hitAt=W.tickN; on.hit(e.x,e.y-2,true,e.id,-1); looted(h); }
  }
}
/** A blow in a battle line: h strikes e (it lands 8 times in 10), for his damage by his kind, the swing of the blow, and his line's die. Returns the
    damage it does (0 if it misses); it lands at the end of the tick. */
function blow(h: Human, e: Human, line: Army, foe?: Army){
  if (e.hp<=0) return 0;
  on.swing(h.id,e.id);
  if (W.prand()>=strikeOf(h)) return 0;
  on.hit(e.x,e.y-2,false,e.id,h.id);
  return blowOf(h)*(1+((W.prand()*3|0)-1)*STRIKE_SWING)*diceFactor(rollOf(h,line.roll || 3))*dmgMul(h.o)*perkMul(h,e,false,line,foe);
}
/** The fight pairs h with e, one on one: any duel either was in with somebody else is over (the pairing of the lines is what counts, so nobody
    stands idle held by a duel that has moved on). */
function bind(h: Human, e: Human){
  for (let $i=0, $L=[[h,e],[e,h]] as [Human, Human][]; $i<$L.length; $i++){ const $e=$L[$i], m=$e[0], o=$e[1]; if (m.duel>=0 && m.duel!==o.id){ const p=byId.get(m.duel); if (p && p.duel===m.id) p.duel=-1; } m.duel=o.id; }
}
function unbind(h: Human){ if (h.duel<0) return; const p=byId.get(h.duel); if (p && p.duel===h.id) p.duel=-1; h.duel=-1; }
/** Two men fight: each steps up to the other (a man taken on in the ranks behind holds his place) and strikes when he can reach. */
function duelStep(h: Human, e: Human, both=true){
  const d=hypot(e.x-h.x,e.y-h.y);
  if (d>MELEE_R*0.85){ walk(h,e.x,e.y,1.4); if (both) walk(e,h.x,h.y,1.4); }
  if (hypot(e.x-h.x,e.y-h.y)<=MELEE_R){ strike(h,e); strike(e,h); }
}

/* ---------- the flags ---------- */
/** Is region r contested: nobody controls it, and kingdoms hold land in it (since v107)? */
export function contested(r: number){ if (W.rOwner[r] || capitalIn(r)) return false; const M=W.M; for (let o=1;o<M;o++) if (W.rCount[r*M+o]>0) return true; return false; }
/** A kingdom with land in region r that is neither a nor at war with a (a neutral, or an ally), or 0 (since v196). A contested region with one
    is not a's to occupy: in a peace an occupied contested region goes whole to its occupier, their land with it. */
export function neutralIn(r: number, a: number){ const M=W.M; for (let o=1;o<M;o++) if (o!==a && W.rCount[r*M+o]>0 && !W.atWar[a*M+o]) return o; return 0; }
/** Does a kingdom at war with a hold land in region r? */
function enemyGround(r: number, a: number){ const M=W.M; for (let o=1;o<M;o++) if (o!==a && W.rCount[r*M+o]>0 && W.atWar[a*M+o]) return true; return false; }
/** The kingdom at war with o holding the most land in region r, or 0. */
export function enemyIn(r: number, o: number){ const M=W.M; let best=0, bk=0; for (let k=1;k<M;k++) if (k!==o && W.atWar[o*M+k] && W.rCount[r*M+k]>bk){ bk=W.rCount[r*M+k]; best=k; } return best; }
/** How much faster the armies of `side` in L (-1: any) take a region's flag (back: win one of their own back), by their men's traits. */
function takeK(L: Army[], side: number, back: boolean){ let k=1; for (let $i=0, $L=L; $i<$L.length; $i++) { const x=$L[$i]; if (side<0 || x.o===side){ const v=back ? x.pkBack : x.pkTake; if (v && v>k) k=v; } } return k; }
/** Every 5 ticks: an army alone at a region's flag lowers it (an enemy's) or raises it (its own); a fight there stops it. */
function flags(){
  const at=new Map<number, Army[]>(), fighting=new Set<number>(), taking=new Set<number>();
  W.rFlagV.fill(0);   // (how fast each flag moves, a tick: up or down; the map shows it as a bar with the time left)
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.mode===A_HOME || !x.men) continue;
    const r=region[tileOf(x.x,x.y)]; if (!r) continue;
    if (x.mode===A_BATTLE){ fighting.add(r); continue; }
    if (x.mode!==A_HOLD) continue;   // (an army sitting anywhere in the region)
    let a=at.get(r); if (!a){ a=[]; at.set(r,a); } a.push(x);
  }
  for (const [r,list] of at){
    if (fighting.has(r) || capitalIn(r)) continue;   // (a capital's region has no flag: it is taken by a siege of its castle)
    const d=W.rOwner[r];
    if (!d){   // a contested region (since v107): nobody controls it, but in a war it is occupied as any other, by whoever stands there alone
      if (!contested(r)) continue;
      if (list.some(x => list.some(y => W.atWar[x.o*W.M+y.o]))) continue;   // (enemies both there: a fight, not a capture)
      const a=list[0].o, held=W.rOcc[r]; if (held===a) continue;
      if (held ? !W.atWar[a*W.M+held] : !enemyGround(r,a)) continue;   // (nothing of an enemy's to take)
      if (neutralIn(r,a)) continue;   // (a neutral's land there, or an ally's: not a's to occupy, since v196)
      let men=0; for (let $i=0, $L=list; $i<$L.length; $i++) { const x=$L[$i]; if (x.o===a) men+=x.men; }
      const k=5/CAPTURE_TICKS*takeK(list,a,false); taking.add(r); W.rTake[r]+=k; W.rFlagV[r]=-k/5;
      if (W.rTake[r]>=1){ W.rTake[r]=0; occupy(r,a); on.regionTaken(r,a,held); }
      continue;
    }
    const held0=W.rOcc[r], own=list.filter(x => x.o===d || (held0 && allied(x.o,d) && W.atWar[x.o*W.M+held0])), foes=list.filter(x => x.o!==d && W.atWar[x.o*W.M+d]);   // (an ally at war with the occupier helps take it back)
    if (own.length && foes.length) continue;
    const tier=W.rOcc[r] ? 0 : fortTier(r);   // (since v121 the towers work only while the region is in its owner's hands: not for an occupier, nor against the owner taking it back)
    const rate=(_men: number, side=0) => 5/CAPTURE_TICKS/(side!==d ? 1+FORT_SLOW*tier : 1)*(side!==d ? takeK(list,side,false) : takeK(list,-1,true));   // (by the traits of the armies there: since v181)
    const held=W.rOcc[r];
    if (foes.length && held){
      // occupied already: nobody else takes it from its occupier unless at war with it (since v105: co-belligerents share the land, they
      // don't swap it back and forth); one that is takes it as it would a flag, while no army of the occupier's stands there
      if (foes.some(x => x.o===held)) continue;
      const rivals=foes.filter(x => W.atWar[x.o*W.M+held]); if (!rivals.length) continue;
      const a=rivals[0].o; let men=0; for (let $i=0, $L=rivals; $i<$L.length; $i++) { const x=$L[$i]; if (x.o===a) men+=x.men; }
      taking.add(r); W.rTake[r]+=rate(men,a); W.rFlagV[r]=-rate(men,a)/5;
      if (W.rTake[r]>=1){ W.rTake[r]=0; occupy(r,a); on.regionTaken(r,a,held); }
      continue;
    }
    if (foes.length){
      const a=foes[0].o; if (W.rOcc[r]===a) continue;
      let men=0; for (let $i=0, $L=foes; $i<$L.length; $i++) { const x=$L[$i]; men+=x.men; }
      W.rFlag[r]-=rate(men,a); W.rFlagV[r]=-rate(men,a)/5;
      if (W.rFlag[r]<=0){ W.rFlag[r]=0; occupy(r,a); on.regionTaken(r,a,d); }   // (since v102 nothing is destroyed by an occupation but the watchtowers, since v132)
    } else if (own.length){
      let men=0; for (let $i=0, $L=own; $i<$L.length; $i++) { const x=$L[$i]; men+=x.men; }
      const back=held0 ? RECAPTURE : 1;   // (taking back ground of one's own or an ally's: 30% faster, since v111)
      W.rFlag[r]=Math.min(1,W.rFlag[r]+rate(men,d)*back); if (W.rFlag[r]<1) W.rFlagV[r]=rate(men,d)*back/5;
      if (W.rFlag[r]>=1 && W.rOcc[r]){ const a=W.rOcc[r]; freeRegion(r); W.rFlag[r]=1; on.regionTaken(r,d,a); }
    }
  }
  for (let r=1;r<RG.n;r++) if (W.rTake[r] && !taking.has(r)) W.rTake[r]=0;   // (a taking broken off starts again)
  // a flag nobody stands at, half lowered, slowly goes back up
  for (let r=1;r<RG.n;r++) if (!W.rOcc[r] && W.rOwner[r] && W.rFlag[r]<1 && !at.has(r) && !fighting.has(r)){ W.rFlag[r]=Math.min(1,W.rFlag[r]+1/CAPTURE_TICKS); if (W.rFlag[r]<1) W.rFlagV[r]=1/CAPTURE_TICKS/5; }
  works(at,fighting);
}
/** Every 5 ticks: each region's works (a sawmill, a quarry or a copper mine round its flag) work for whoever holds the region, its controller
    (flag up) or its occupier, and deliver WORKS_YIELD of their good to that kingdom every PRODUCE_TICKS of work. They stand idle while a
    battle is fought in the region, an army at war with its holder stands in it (taking its flag, or retaking it), or its castle is besieged. */
function works(at: Map<number, Army[]>, fighting: Set<number>){
  const M=W.M, besieged=new Set<number>();
  for (let c=1;c<W.nations.length;c++){ const n=W.nations[c]; if (W.siege[c] && n.alive && n.capTile>=0) besieged.add(region[n.capTile]); }
  for (let $i=0, $L=W.nations; $i<$L.length; $i++) { const n=$L[$i]; if (n){ n.fields=0; n.markets=0; } }
  for (let r=1;r<RG.n;r++){
    const p=W.rOcc[r] || W.rOwner[r];
    if (p && RG.res[r]===RES_MARKET){ W.nations[p].markets++; W.rBusy[r]=0; W.rProd[r]=0; continue; }   // (a market makes no goods: its holder's gold income is 7.5% higher; since v122)
    if (!p || RG.site[r]<0){ W.rBusy[r]=0; continue; }   // (nobody's, or a region with no room for works)
    if (RG.res[r]===RES_FARM){ W.nations[p].fields++; W.rBusy[r]=0; W.rProd[r]=0; continue; }   // (farmland makes no goods: its holder's people come faster, as with 4 farms; since v111)
    let busy=fighting.has(r) || besieged.has(r);
    if (!busy){ const l=at.get(r); if (l) for (let $i=0, $L=l; $i<$L.length; $i++) { const x=$L[$i]; if (W.atWar[x.o*M+p]){ busy=true; break; } } }
    W.rBusy[r]=busy ? 1 : 0;
    if (busy) continue;
    W.rProd[r]+=isTraitor(p) ? 2.5 : 5;   // (a faction traitor's works at half speed)
    if (W.rProd[r]>=PRODUCE_TICKS){
      W.rProd[r]-=PRODUCE_TICKS;
      const g=RG.res[r];
      deliver(W.nations[p],g,WORKS_YIELD);
      on.produced(RG.site[r],p,g,WORKS_YIELD);
    }
  }
}
/** Kingdom a occupies region r: every watchtower there not of a's (or an ally's) is torn down (since v132: an occupied region loses its towers).
    In a 1v1 or 2v2 (since v199), and in the world war (since v200), nothing is occupied: a region taken is the taker's there and then, whole,
    with everything built on it (modes.ts conquest). */
function occupy(r: number, a: number){
  if (conquest()){ conquerRegion(r,a); return; }
  occupyRegion(r,a);
  for (let $i=0, $L=fortSlots(r); $i<$L.length; $i++) { const q=$L[$i]; if (q>=0 && pType[q]===B_TOWER && pOwner[q]!==a && !allied(pOwner[q],a)) toRuins(q); }
}
/** How much faster kingdom d's watchtowers shoot (since v125): 40% more for each tier of the castle's research past the first. */
export const towerRate = (d: number) => 1+TOWER_RATE_UP*Math.max(0,(W.nations[d]?.tier[R_CASTLE] ?? 1)-1);
export const TOWER_RATE_UP = 0.4;
/** How far a watchtower reaches a battle of its kingdom's (or an ally's) beyond its region, in pixels (since v125). */
export const TOWER_REACH = 48;
let towerCharge=new Float64Array(1);   // per kingdom: its towers' next volley, building up in tenths of a tick's share (a volley at ROLL_TICKS*10)
/** Each watchtower of a region in its owner's hands (not occupied) shoots a man, picked at random, of the armies inside the region at war
    with that owner, once every ROLL_TICKS (since v125 faster with the castle's research: towerRate); with none there, one of an enemy army
    fighting a battle against the owner's or an ally's army within TOWER_REACH of it, in support (since v125). Since v121 each tower by
    itself; a capital's castle has its own archers: castleFire. Called every 5 ticks. */
function fortsFire(){
  const M=W.M, targets=new Map<number, Human[]>();
  if (towerCharge.length!==M) towerCharge=new Float64Array(M);
  const due=new Uint8Array(M);
  for (let d=1;d<M;d++){ if (!W.nations[d]?.alive) continue; towerCharge[d]+=Math.round(50*towerRate(d)); if (towerCharge[d]>=ROLL_TICKS*10){ towerCharge[d]-=ROLL_TICKS*10; due[d]=1; } }   // (in whole tenths: exact)
  // the battles a tower may help: an enemy army fighting one of the owner's or an ally's
  const fights: Army[]=[];
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i]; if (x.mode!==A_BATTLE || !x.men || x.foe<0) continue; const y=armyById.get(x.foe); if (y) fights.push(x); }
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.mode===A_HOME || !x.men) continue;
    const r=region[tileOf(x.x,x.y)]; if (!r || W.rOcc[r] || capitalIn(r)) continue;
    const d=W.rOwner[r]; if (!d || !W.atWar[x.o*M+d]) continue;
    let t=targets.get(r); if (!t){ t=[]; targets.set(r,t); }
    for (let k=0;k<x.rows.length;k++){ const row=x.rows[k]; for (let i=0;i<row.length;i++){ const id=row[i], h=id ? byId.get(id) : undefined; if (h && h.hp>0) t.push(h); } }
  }
  const shot=new Set<number>();
  for (const [r,t] of targets){
    const d=W.rOwner[r]; if (!due[d]) continue;
    for (let $i=0, $L=towersOf(r); $i<$L.length; $i++){ const q=$L[$i];
      const live=t.filter(h => h.hp>0); if (!live.length) break;
      shot.add(q);
      const e=live[(W.prand()*live.length)|0], was=e.hp;
      e.hp-=(FORT_DMG[pTier[q] || 1] ?? 2)*(e.elite ? perkMul(null,e,true) : 1); e.by=d;
      if (was>0 && e.hp<=0) tally(d,e.o);
      on.towerShot((q%PW)*8+4,((q/PW)|0)*8+2,e.x,e.y-2,e.hp<=0,e.id);
    }
  }
  if (!fights.length) return;
  for (let r=1;r<RG.n;r++){
    const d=W.rOwner[r]; if (!d || !due[d] || W.rOcc[r] || capitalIn(r)) continue;
    for (let $i=0, $L=towersOf(r); $i<$L.length; $i++){ const q=$L[$i];
      if (shot.has(q) || pType[q]!==B_TOWER || pOwner[q]!==d || pBurn[q]>0) continue;
      const tx=(q%PW)*8+4, ty=((q/PW)|0)*8+4;
      let best: Army | undefined;
      for (let $i=0, $L=fights; $i<$L.length; $i++){ const x=$L[$i];
        if (!W.atWar[x.o*M+d] || hypot(x.x-tx,x.y-ty)>TOWER_REACH) continue;
        const y=armyById.get(x.foe)!; if (y.o!==d && !allied(d,y.o)) continue;
        best=x; break;
      }
      if (!best) continue;
      const live: Human[]=[]; for (let $i=0, $L=best.rows; $i<$L.length; $i++) { const row=$L[$i]; for (let $i=0, $L=row; $i<$L.length; $i++){ const id=$L[$i]; const h=id ? byId.get(id) : undefined; if (h && h.hp>0) live.push(h); } }
      if (!live.length) continue;
      const e=live[(W.prand()*live.length)|0], was=e.hp;
      e.hp-=(FORT_DMG[pTier[q] || 1] ?? 2)*(e.elite ? perkMul(null,e,true) : 1); e.by=d;
      if (was>0 && e.hp<=0) tally(d,e.o);
      on.towerShot(tx,ty-2,e.x,e.y-2,e.hp<=0,e.id);
    }
  }
}
/* ---------- sieges: a capital's region has no flag; its castle is stormed ----------
   An army attacking a capital's region marches to the castle's gate and, standing there with no battle on, storms it: its spearmen
   spread round the walls and strike them all at once (the castle is the one enemy many men fight together, not one on one), its
   archers shoot the castle's defenders, or the walls. The castle shoots back as a fort of tier 4, and mends 2 blows a second.
   While a capital is besieged every newcomer comes out of its gate as a militiaman, to fight the besiegers (sim/population.ts);
   the militia kept round the castle at war fight too (guardStep). When its blows are spent the castle falls, and the kingdom
   with it, to the besieger. */
export const SIEGE_R = 30;   // pixels from the castle's middle within which an attacker counts as besieging it
const castleXY = (n: Nation): [number, number] => { const q=n.capPlot; return [(q%PW)*8+8, ((q/PW)|0)*8+8]; };
/* Since v123 a siege is an order of its own. An army sent to attack a capital's region marches for the castle's attacking position and
   heeds nobody on the way: it fights only the defenders who stand at the castle's defensive position, and only once it has come to the
   attacking position (the siege has begun). An army sent to defend its capital marches for the defensive position and fights nobody before
   it stands there either, so no handful of reinforcements breaks into the siege on the way. When the siege begins the armies of the castle's
   kingdom holding in its region go to the defensive position, before the castle, where the castle's archers shoot for them; there they fight
   to the end (no army in battle can be called off). The siege battle is fought ten wide, the castle's width: the besiegers' front row facing
   no defender (a gap in a narrower line) goes past to the wall and strikes it, so a thin line of defenders leaves a breach, and once the
   defenders are down the whole row strikes the walls. */
const ATTACK_AT = 26, DEFEND_AT = 14, WALL_AT = 9.6;   // pixels from the castle's middle: the besiegers' place, the defenders' front row, the wall
/** The side of kingdom c's castle its siege is fought on: a step along an axis from the castle's middle toward where armies sent to its region
    stand (before the gate, unless that is the sea). */
export function siegeSide(c: number): [number, number] {
  const C=W.nations[c], [cx,cy]=castleXY(C), [sx,sy]=siteOf(region[C.capTile]), dx=sx-cx, dy=sy-cy;
  return Math.abs(dx)>Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
}
/** Where an army besieging kingdom c's castle stands (the attacking position), or its defenders (the defensive position: their front row). */
function posAt(c: number, k: number): [number, number] {
  const C=W.nations[c], [cx,cy]=castleXY(C), [ux,uy]=siegeSide(c), px=cx+ux*k, py=cy+uy*k, t=tileOf(px,py);
  return isLand[t] && region[t]===region[C.capTile] ? [px,py] : siteOf(region[C.capTile]);
}
export const attackPos = (c: number) => posAt(c,ATTACK_AT);
export const defencePos = (c: number) => posAt(c,DEFEND_AT);
/** The kingdom whose castle army x is sent to storm, or 0: an attack on a capital's region, at war with its kingdom, is a siege. */
export function siegeTarget(x: Army){
  if (x.mode===A_HOME || x.garrison) return 0;
  return siegeOf(x.o,x.order,x.goal);
}
/** The kingdom whose castle an army of o's sent to region r with `order` would besiege, or 0. */
function siegeOf(o: number, order: number, r: number){
  if (order!==O_ATTACK || !r) return 0;
  const c=capitalIn(r); return c && c!==o && (W.atWar[o*W.M+c] || W.wars[o*W.M+c] || W.wars[c*W.M+o]) && W.nations[c]?.alive && W.nations[c].capTile>=0 ? c : 0;
}
/** The kingdom whose capital army x is on its way to defend (its own, or an ally's), or 0. */
function toCastle(x: Army){ if (x.mode!==A_MARCH || x.order!==O_DEFEND || !x.goal) return 0; const c=capitalIn(x.goal); return c && (c===x.o || allied(x.o,c)) ? c : 0; }
/** Does army x (of kingdom c's, or an ally's) stand at the defensive position of c's castle, holding or fighting there? A garrison out does. */
function atDefence(x: Army, c: number){
  if (x.garrison) return x.o===c && x.order!==O_RETURN && x.crew.length>0;
  if (x.mode===A_HOME || x.mode===A_MARCH || !x.men || x.host>=0 || (x.o!==c && !allied(x.o,c))) return false;
  const [dx,dy]=defencePos(c); return hypot(x.x-dx,x.y-dy)<10;
}
/** Is an army of c's (or an ally's), not its garrison, at the defensive position of c's castle? */
function defendersAt(c: number){ for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (!x.garrison && atDefence(x,c)) return true; } return false; }
/** May x and y begin a battle? A besieger only with the castle's defenders at its defensive position, the siege begun; an army on its way to
    defend a capital with nobody. */
function mayFight(x: Army, y: Army){
  const sx=siegeTarget(x), sy=siegeTarget(y);
  if (sx || sy){
    if (sx && sy) return false;
    const c=sx || sy, D=sx ? y : x;
    return !!W.siege[c] && atDefence(D,c);
  }
  return !toCastle(x) && !toCastle(y);
}
/** Army x of kingdom c's (or an ally's) goes to the defensive position of c's castle. */
function toDefence(x: Army, c: number){
  const [dx,dy]=defencePos(c);
  x.order=O_DEFEND; x.goal=region[W.nations[c].capTile]; x.enemy=W.siege[c]; x.foe=-1; x.safe=0;
  planWay(x,dx,dy); startMarch(x); on.armyOrdered(x.o,x.id,'defend',x.goal);
}
/** Is army x storming a castle: attacking a capital's region, standing before its castle, with no battle on? */
function besieging(x: Army){
  if (x.mode!==A_HOLD || x.order!==O_ATTACK || !x.men) return false;
  const c=capitalIn(x.goal); if (!c || !W.atWar[x.o*W.M+c]) return false;
  if (defendersAt(c) || garrisonOut(c)) return false;   // (its walls are struck from here only once no defender stands before it: in the siege battle, through the breach)
  const [cx,cy]=castleXY(W.nations[c]); return hypot(x.x-cx,x.y-cy)<SIEGE_R;
}
/** Which kingdoms' capitals are under siege this tick, and by whom (W.siege: the besieger's id, 0 none): an army at war with a kingdom,
    in its capital's region and near its castle, fighting or storming. */
function findSieges(){
  const was=W.siege.slice(); W.siege.fill(0);
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    if (x.mode===A_HOME || x.mode===A_MARCH || !x.men || x.host>=0) continue;
    const c=siegeTarget(x); if (!c) continue;   // (since v123 only an army sent to besiege it: one sent there with that order)
    const [cx,cy]=castleXY(W.nations[c]); if (hypot(x.x-cx,x.y-cy)<SIEGE_R*1.5) W.siege[c]=x.o;
  }
  for (let c=1;c<W.siege.length;c++) if (W.siege[c] && !was[c]){ W.siegeFrom[c]=W.tickN; on.siege(W.siege[c],c,true); }   // (a siege begins: its phases count from now, fire first)
  // the armies of the castle's kingdom holding in its region go before it, to the defensive position (since v123)
  if (W.tickN%5===0) for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
    const c=x.o; if (!W.siege[c] || x.garrison || x.host>=0 || x.mode!==A_HOLD || !x.men || x.order===O_RETURN) continue;
    if (region[tileOf(x.x,x.y)]!==region[W.nations[c].capTile] || atDefence(x,c)) continue;
    toDefence(x,c);
  }
}
/** The phase of the siege of kingdom c's castle (fire or melee, three ticks each, from the siege's start, as in a battle), and the beat of the tick. */
function siegePhase(c: number): [number, number] {
  const t=W.tickN-W.siegeFrom[c];
  return [((t/PHASE_TICKS)|0)%2===0 ? PH_FIRE : PH_MELEE, t%BATTLE_TICK];
}
/** A blow in a siege (at the walls, or between a militiaman and a besieger): lands 8 times in 10, for the man's blow and its swing. */
function siegeBlow(h: Human, e: Human){
  if (h.hp<=0 || e.hp<=0) return;
  on.swing(h.id,e.id);
  if (W.prand()>=strikeOf(h)) return;
  e.hp-=blowOf(h)*(1+((W.prand()*3|0)-1)*STRIKE_SWING)*dmgMul(h.o)*perkMul(h,e,false); e.by=h.o; stung(h,e);
  if (e.hp<=0){ looted(h); tally(h.o,e.o); const x=e.war>=0 ? armyById.get(e.war) : undefined; if (x) x.hitAt=W.tickN; }
  on.hit(e.x,e.y-2,e.hp<=0,e.id,h.id);
}
/** One tick of army x storming the castle (priority line 5: its garrison has fallen, or there was none), by phases like a battle. The army
    faces the side of the castle before it and keeps its formation: its front row (ten at most, the combat width) stands at that wall and, if
    spearmen, strikes it once a tick in the melee phases; its archers shoot once a tick in the fire phases from their rows, at a militiaman
    near the castle if there is one, else at the walls. A man a militiaman has taken on fights him instead. */
function siegeStep(x: Army){
  const c=capitalIn(x.goal), C=W.nations[c], q=C.capPlot, [cx,cy]=castleXY(C), [ph,beat]=siegePhase(c);
  const [ux,uy]=siegeSide(c), fx=-ux, fy=-uy;   // (on its siege's side, facing the wall: since v123)
  x.fx=fx; x.fy=fy;
  const tx=cx-fx*WALL_AT, ty=cy-fy*WALL_AT, step=ARMY_SP*0.1, e=hypot(tx-x.x,ty-x.y);
  if (e<=step){ x.x=tx; x.y=ty; } else { x.x+=(tx-x.x)/e*step; x.y+=(ty-x.y)/e*step; }
  const foes=(soldiersOf[c] ?? []).filter(m => m.hp>0 && m.war<0 && hypot(m.x-cx,m.y-cy)<SIEGE_R*1.5);
  for (let r=0;r<x.rows.length;r++){
    const row=x.rows[r];
    for (let i=0;i<row.length;i++){
      const h=row[i] ? byId.get(row[i]) : undefined; if (!h || h.hp<=0) continue;
      const p=h.duel>=0 ? byId.get(h.duel) : undefined;
      if (p && p.hp>0 && p.duel===h.id && hypot(p.x-h.x,p.y-h.y)<DUEL_R){   // (a defender has taken him on: one on one)
        if (hypot(p.x-h.x,p.y-h.y)>MELEE_R*0.85) walk(h,p.x,p.y,1.4);
        else if (ph===PH_MELEE && beat===(h.id*7)%BATTLE_TICK) siegeBlow(h,p);
        continue;
      }
      if (h.duel>=0) unbind(h);
      slotAt(x,r,i); const sx=SXY[0], sy=SXY[1]; walk(h,sx,sy);
      if (h.arch){
        if (ph!==PH_FIRE || beat!==STRIKE_BEAT) continue;
        const e=foes.length ? foes[(W.prand()*foes.length)|0] : undefined;
        if (e){ if (W.prand()>=ARROW_HIT){ on.arrowShot(h.x,h.y-3,e.x,e.y-2,false,e.id,h.id); continue; } e.hp-=arrowOf(h)*perkMul(h,e,true,x)*dmgMul(x.o); e.by=x.o; stung(h,e); if (e.hp<=0) looted(h); if (e.hp<=0) tally(x.o,e.o); on.arrowShot(h.x,h.y-3,e.x,e.y-2,e.hp<=0,e.id,h.id); }
        else { pHp[q]+=arrowOf(h)*BLD_ARROW*dmgMul(x.o)*wallsOf(h); on.arrowShot(h.x,h.y-3,cx+(W.prand()-0.5)*10,cy-4,false,-1,h.id); }
      } else if (r===0 && ph===PH_MELEE && beat===STRIKE_BEAT && hypot(sx-h.x,sy-h.y)<2.5){
        on.swing(h.id,-1);
        if (W.prand()<HIT_CHANCE){ pHp[q]+=blowOf(h)*BLD_BLOW*(1+((W.prand()*3|0)-1)*STRIKE_SWING)*dmgMul(h.o)*wallsOf(h); on.hit(h.x+fx*2,h.y+fy*2-2,false,-1,h.id); }
      }
    }
  }
  if (W.tickN%10===0) on.plotChanged(q);
  if (pHp[q]>=bldHp(q)) castleFalls(c,x.o);
}
/** Where the castle's two archers stand on its walls (pixels): over the front corners of its curtain wall. */
export const castleArchers = (n: Nation): [number, number][] => { const [cx,cy]=castleXY(n); return [[cx-5.5,cy-3],[cx+5.5,cy-3]]; };
/** The two archers on the walls of every besieged castle: each shoots once a tick in the siege's fire phases, at a besieger near the castle picked
    at random, for 0.5, 0.75 or 1 by the castle's tier. */
const POOL: Human[]=[];   // (castleFire's besiegers in reach: a list kept for the purpose, since v185)
function castleFire(){
  const M=W.M;
  for (let c=1;c<W.nations.length;c++){
    const a=W.siege[c], C=W.nations[c]; if (!a || !C.alive || C.capTile<0) continue;
    // (since v123 they shoot all through the siege, for the defenders before the walls too)
    const t=W.tickN-W.siegeFrom[c], ph=((t/PHASE_TICKS)|0)%2===0 ? PH_FIRE : PH_MELEE, beat=t%BATTLE_TICK; if (ph!==PH_FIRE) continue;   // (siegePhase)
    const q=C.capPlot, cx=(q%PW)*8+8, cy=((q/PW)|0)*8+8, dmg=CASTLE_ARROW[castleTier(c)] ?? CASTLE_ARROW[1];   // (castleXY)
    let np=-1;   // (the besiegers in reach, looked for when the first archer shoots)
    for (let k=0;k<2;k++){   // (castleArchers: one each side of the gate; since v185 without the lists of them and the closure)
      const wx=k ? cx+5.5 : cx-5.5, wy=cy-3;
      if (beat!==(k*9+3)%BATTLE_TICK) continue;
      if (np<0){ np=0; for (let o=1;o<M;o++) if (W.atWar[o*M+c]){ const L=soldiersOf[o]; if (L) for (let i=0;i<L.length;i++){ const e=L[i]; if (e.hp>0 && e.war>=0 && hypot(e.x-cx,e.y-cy)<SIEGE_R*1.5) POOL[np++]=e; } } }
      if (!np) continue;
      const e=POOL[(W.prand()*np)|0]; if (e.hp<=0) continue;
      e.hp-=dmg*(e.elite ? perkMul(null,e,true) : 1); e.by=c;
      if (e.hp<=0){ tally(c,e.o); const x=armyById.get(e.war); if (x) x.hitAt=W.tickN; }
      on.arrowShot(wx,wy,e.x,e.y-2,e.hp<=0,e.id);
    }
  }
}
/** The castle of kingdom d is stormed by a: the war is won, and the kingdom falls to a. */
function castleFalls(d: number, a: number){
  on.warWon(a,d);
  annex(d,a);
  on.peaceMade(a,d);
}
/** Kingdom o's soldiers outside an army (militia): with its capital besieged, each goes for the nearest besieger nobody of his is fighting
    (one on one) and fights him, striking in the siege's melee phases; at war otherwise, they keep round the castle (their roaming does).
    True while he is busy with it. */
export function guardStep(h: Human): boolean {
  const a=W.siege[h.o]; if (!a || h.war>=0 || h.hp<=0) return false;
  const n=W.nations[h.o]; if (n.capTile<0) return false;
  const [cx,cy]=castleXY(n);
  let e=h.duel>=0 ? byId.get(h.duel) : undefined;
  if (!e || e.hp<=0 || e.duel!==h.id){
    if (h.duel>=0) unbind(h);
    e=undefined; let bd=Infinity;
    for (let $i=0, $L=soldiersOf[a] ?? []; $i<$L.length; $i++){ const c=$L[$i];
      if (c.hp<=0 || c.war<0 || hypot(c.x-cx,c.y-cy)>SIEGE_R*1.6) continue;
      const p=partner(c); if (p && p!==h) continue;
      const d=(c.x-h.x)**2+(c.y-h.y)**2; if (d<bd){ bd=d; e=c; }
    }
    if (!e) return false;
    bind(h,e);
  }
  const [ph,beat]=siegePhase(h.o);
  if (hypot(e.x-h.x,e.y-h.y)>MELEE_R*0.85) walk(h,e.x,e.y,1.4);
  else if (ph===PH_MELEE && beat===(h.id*7)%BATTLE_TICK) siegeBlow(h,e);
  return true;
}
/** The barracks of o's in region r burn (a region taken: its barracks are lost, so nobody's army grows from what it captures). */
export function razeBarracks(r: number, o: number){
  const seen=new Set<number>();
  for (let i=RG.start[r];i<RG.start[r+1];i++){
    const t=RG.tiles[i], x=t%TW, y=(t/TW)|0, q=(y>>2)*PW+(x>>2);
    if (seen.has(q)) continue; seen.add(q);
    if (pType[q]===B_BARRACKS && pOwner[q]===o && pBurn[q]<=0 && region[pCenter[q]]===r) ignite(q);
  }
}
/** The second wave: an army holding a region of its kingdom's, with a region of its kingdom's beside it under attack and nobody of its own
    there, marches in to defend it. */
function secondWave(){
  const M=W.M;
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const ax=$L[$i];
    if (ax.order!==O_ATTACK || !ax.men || ax.mode===A_HOME) continue;
    const r=ax.goal, a=ax.o, d=r ? W.rOwner[r] : 0; if (!d || !W.wars[a*M+d] || W.rOcc[r]===a) continue;
    {
      if (W.armies.some(x => x.o===d && x.goal===r && x.men>0 && (x.order===O_DEFEND))) continue;
      let best: Army | undefined, bd=Infinity; const [fx,fy]=flagXY(r);
      for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const x=$L[$i];
        if (x.o!==d || x.order!==O_DEFEND || x.mode!==A_HOLD || !x.men || !x.goal || x.goal===r || !RG.adj[r].includes(x.goal)) continue;
        if (W.nations[d]?.isPlayer) continue;   // (the player's armies go only where they are sent: since v111)
        if (W.armies.some(y => y.o===a && y.goal===x.goal && y.men>0 && y.mode!==A_HOME)) continue;   // (its own region is under attack too)
        const dd=(x.x-fx)**2+(x.y-fy)**2; if (dd<bd){ bd=dd; best=x; }
      }
      if (best){ sendOut(best,r,O_DEFEND,a); on.armyOrdered(d,best.id,'defend',r); }
    }
  }
}

/* ---------- soldiers ---------- */
/** The man h is in a duel with, while it lasts: both alive, still close, each the other's. */
export function partner(h: Human): Human | undefined {
  if (h.duel<0) return undefined;
  const p=byId.get(h.duel);
  if (!p || p.hp<=0 || p.duel!==h.id || (p.x-h.x)**2+(p.y-h.y)**2>DUEL_R*DUEL_R || indoors(p)){ if (p && p.duel===h.id) p.duel=-1; h.duel=-1; return undefined; }
  return p;
}
/** Is the fight between h and e not for them: one of them is in a duel with somebody else? */
function locked(h: Human, e: Human){
  const pe=partner(e); if (pe && pe!==h) return true;
  const ph=partner(h); return !!ph && ph!==e;
}
/** What a line's roll of the die does to its blows: 1 -20%, 2 -10%, 3 even, 4 +6.7%, 5 +13.3%, 6 +20%. */
/** What a kingdom's men's blows and arrows do: a faction traitor's a quarter less. */
export const dmgMul = (o: number) => isTraitor(o) ? 0.75 : 1;
export const diceFactor = (roll: number) => 1+(roll<=3 ? (roll-3)*ROLL_MOD/2 : (roll-3)*ROLL_MOD/3);
export function strike(h: Human, e: Human){
  if (h.cool>0 || h.beggar || h.hp<=0 || e.hp<=0) return;
  if (locked(h,e)) return;            // (a duel is one on one)
  h.duel=e.id; e.duel=h.id;
  h.cool=HIT_TICKS;
  on.swing(h.id,e.id);
  if (W.prand()<strikeOf(h)){
    const was=e.hp;
    const roll=1+((W.prand()*3|0)-1)*STRIKE_SWING;
    const line=h.war>=0 ? armyById.get(h.war) : undefined, fighting=line && line.mode===A_BATTLE;
    const dice=fighting && line.roll ? diceFactor(rollOf(h,line.roll)) : 1;
    e.hp-=blowOf(h)*roll*dice*perkMul(h,e,false,line); stung(h,e);   // (the traits: since v181)
    e.by=h.o; if (was>0 && e.hp<=0){ looted(h); tally(h.o,e.o); const x=e.war>=0 ? armyById.get(e.war) : undefined; if (x) x.hitAt=W.tickN; }
    on.hit(e.x,e.y-2,e.hp<=0,e.id,h.id);
  }
}
/** The villagers of kingdom o near (x,y) rising as a mob: there are no mobs in this war (sim/story.ts asks). */
export function raiseMob(_o: number, _x: number, _y: number, _r: number, _dry=false){ return 0; }
/** A soldier not in a phalanx (militia) or a villager: nothing to do in a war of armies. */
export function alarmStep(_h: Human): boolean { return false; }
/** How many of o's soldiers would answer a call: none (militia stay at home). */
export const callableCount = (_n: number) => 0;
/** Soldiers ready to march: the men at home in o's armies. */
export function ready(n: Nation){ let k=0; for (let j=0;j<W.armies.length;j++){ const x=W.armies[j]; if (x.o!==n.id) continue; const M=membersOf(x); for (let i=0;i<M.length;i++){ const h=M[i]; if (h.war<0 && h.hp>0) k++; } } return k; }
/** n's armies, each with its men at home and in the field. */
export function armiesOfNation(o: number){ return W.armies.filter(x => x.o===o).map(x => ({ army:x, home: membersOf(x).filter(h => h.war<0 && h.hp>0).length })); }
export { membersOf as armyMembers };
void CONTROL;

/* ---------- quick deployment (since v128) ----------
   With a war coming, an army is sent with one click to the border it is coming over: to a region of its kingdom's facing the enemy, the
   nearest to the enemy first (where the blow will likely fall). Armies sent the same way spread along the border, each to the facing region
   with the fewest of its kingdom's armies bound for it (the nearest first among them), so together they make a line covering every opening. */
/** Kingdom o's regions facing kingdom e (bordering e's land, or across a narrow sea when none borders it), nearest to e first. */
export function frontRegions(o: number, e: number): number[] {
  const E=W.nations[e]; if (!E) return [];
  const [ex,ey]=E.capTile>=0 ? [E.capTile%TW,(E.capTile/TW)|0] : [E.ltx,E.lty];
  const theirs=(q: number) => W.rOwner[q]===e || W.rOcc[q]===e;
  const mine: number[]=[]; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===o && !W.rOcc[r]) mine.push(r);
  let out=mine.filter(r => [...RG.adj[r]].some(theirs));
  if (!out.length) out=mine.filter(r => [...RG.near[r]].some(theirs));
  const at=(r: number) => { const t=RG.flag[r]>=0 ? RG.flag[r] : RG.tiles[RG.start[r]]; return hypot(t%TW-ex,((t/TW)|0)-ey); };
  return out.map(r => [r,at(r)] as const).sort((a,b) => a[1]-b[1] || a[0]-b[0]).map(v => v[0]);
}
/** Where army `id` of kingdom o deploys against e: the facing region fewest of o's other armies are bound for, the nearest to e among them;
    0 if there is none (no border with e). */
export function deployTarget(o: number, id: number, e: number): number {
  const F=frontRegions(o,e); if (!F.length) return 0;
  const busy=new Map<number, number>();
  for (let $i=0, $L=W.armies; $i<$L.length; $i++) { const x=$L[$i]; if (x.o===o && x.id!==id && !x.garrison && x.mode!==A_HOME && x.goal) busy.set(x.goal,(busy.get(x.goal) ?? 0)+1); }
  let best=F[0], bk=Infinity; for (let $i=0, $L=F; $i<$L.length; $i++){ const r=$L[$i]; const k=busy.get(r) ?? 0; if (k<bk){ bk=k; best=r; } }
  return best;
}
/** The kingdoms in a crisis with o (either side declared): the wars a quick deployment can be made against. */
export function crisisFoes(o: number): number[] {
  const out: number[]=[]; for (let e=1;e<W.M;e++) if (e!==o && W.nations[e]?.alive && (inCrisis(o,e) || inCrisis(e,o))) out.push(e);
  return out;
}
