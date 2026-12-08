/* ---------- research: stations earn points, the kingdom studies one topic at a time ----------
   Each research station earns 1 research point a second, all of them going to the one topic the
   kingdom is studying (none until it picks one; after each tier it picks again). Every topic starts at tier 1 and goes up
   to tier 3: every topic takes 400 points to reach tier 2 and 800 more for tier 3 (field medics 400, 800, 1200). What is learned stays
   learned, even if every station burns.
   Housing lets the builders guild turn hovels into stone houses (tier 2) and manors (tier 3);
   taxation raises each villager's tax by 0.5 gold a second per tier; infantry lets the
   blacksmith forge reinforced (tier 2) and then heavy (tier 3) armour for the barracks;
   watchtowers lets the builders guild rebuild watchtowers a tier up (sim/defense.ts); the castle
   is rebuilt at once; resource gathering lets plantations, quarries and copper mines side by side
   join into bigger, better ones (sim/buildings.ts). */
import { TICK } from '../core/constants';
import { W, type Nation } from './state';
import { on } from './events';
import { TUT_MAP, TUT_RESEARCH } from './tutmap';

export const R_HOUSING = 0, R_TAXES = 1, R_INFANTRY = 2, R_TOWERS = 3, R_CASTLE = 4, R_GATHER = 5, R_MEDICS = 6;
export const TOPICS = [R_HOUSING, R_TAXES, R_INFANTRY, R_CASTLE, R_GATHER, R_MEDICS];   // (R_TOWERS is no topic since v125: the castle's research makes the watchtowers shoot faster)
export const TOPIC_NAME = ['Housing', 'Taxation', 'Armor smithing', 'Watchtowers', 'Castle', 'Resource gathering', 'Field medics'];
export const MAX_TIER = 3;
export const TOPIC_MAX = [3, 3, 3, 3, 3, 3, 4];   // the top tier of each topic: field medics has three steps (tiers 2 to 4: learned, better, best)
export const TIER_XP = [[0, 400, 800], [0, 400, 800], [0, 400, 800], [0, 400, 800], [0, 400, 800], [0, 400, 800], [0, 400, 800, 1200]];   // by topic: points to go from tier t to t+1, by t: 400 for the first step, 800 for the next, and so on, the same for every topic
export const XP_PER_STATION = 1;      // points a second each research station earns
/** People a house of each tier holds, and how many blows it takes compared with a hovel. */
export const HOUSE_BEDS = [1, 1, 2, 3], HOUSE_TOUGH = [1, 1, 3, 6];

export const maxed = (n: Nation, topic: number) => n.tier[topic]>=TOPIC_MAX[topic];
/** Has kingdom n learned field medics: its fallen soldiers may be wounded, and it may build hospitals? */
export const hasMedics = (n: Nation) => n.tier[R_MEDICS]>=2;
/** Of the soldiers who fall, the share that are only wounded: 8% with field medics, 12% with the second step, 20% with the third. */
export const woundChance = (n: Nation) => WOUND_BY_TIER[n.tier[R_MEDICS]] ?? 0;
const WOUND_BY_TIER = [0, 0, 0.08, 0.12, 0.20];
/** Points still needed for the topic's next tier (0 once it is at the top). */
export const xpNeeded = (n: Nation, topic: number) => maxed(n,topic) ? 0 : TIER_XP[topic][n.tier[topic]];

/** Does kingdom n have no topic to study while some are left to learn? (the research button asks for a new focus) */
export const needsFocus = (n: Nation) => (n.study<0 || maxed(n,n.study)) && TOPICS.some(k => !maxed(n,k));

/** Switches what kingdom n studies; progress made on the other topic is kept. */
export function setStudy(n: Nation, topic: number){
  if (!TOPICS.includes(topic)) return;
  if (!maxed(n,topic)) n.study=topic;
}

export function updateResearch(){
  const N=W.nations;
  for (let i=1;i<N.length;i++){
    const n=N[i]; if (!n.alive || !n.labs) continue;
    // nothing is studied until the kingdom picks a topic (since v162: no topic is chosen for it, and a finished tier leaves it to choose again)
    if (n.study<0 || maxed(n,n.study)){ n.study=-1; continue; }
    if (!n.studying) continue;   // (a station earns only while its scholar is at its door)
    const t=n.study, need=TIER_XP[t][n.tier[t]]*10;
    n.xp[t]+=Math.round(Math.min(n.labs,n.studying)*XP_PER_STATION*TICK*10*(W.map===TUT_MAP ? TUT_RESEARCH : 1));   // (the tutorial learns faster)   // tenths of a point, so the sums stay exact
    if (n.xp[t]>=need){
      n.xp[t]-=need; n.tier[t]++;
      if (maxed(n,t)) n.xp[t]=0;
      n.study=-1;   // the kingdom picks its next focus itself
      on.researched(n.id,t,n.tier[t]);
    }
  }
}
