// The tutorial's match (since v161): its hand-made map, its two kingdoms, and the story the guide tells on it, played out with the guide's own
// stand-ins for the player (sim/tutorial.ts), so that every lesson can be done and the war is the player's to win.
import { describe, it, expect } from 'vitest';
import { W, pType, pSpan } from '../src/sim/state';
import { newWorld, tick, queueCommand } from '../src/sim/sim';
import { RG, region } from '../src/sim/regions';
import * as T from '../src/sim/tutorial';
import { TUT_SEED, TUT_MAP, TUT_SPOTS } from '../src/sim/tutmap';
import { TW, TH, B_PLANTATION, B_QUARRY, B_FARM, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD } from '../src/core/constants';
import { unlocked } from '../src/sim/elite';
import { setStudy, R_GATHER, R_HOUSING } from '../src/sim/research';
import { units } from '../src/sim/army';
import { inCrisis, A_BATTLE } from '../src/sim/war';

const P = () => W.nations[1], R = () => W.nations[2];
const mine = () => W.armies.filter(x => x.o===1 && !x.garrison);
/** Ticks until ok() (the guide's war chest and Varn's upkeep kept as the guide keeps them); false if it never comes. */
function until(ok: () => boolean, max: number, each?: (i: number) => void){
  for (let i=0;i<max;i++){ if (ok()) return true; if (i%20===0){ T.topUp(P(),150); } each?.(i); tick(); }
  return ok();
}

describe('the tutorial', () => {
  it('has its twelve regions, the player in Hearthmoor and Varn in Varnholt with Marchfield', () => {
    newWorld(TUT_SEED,TUT_MAP);
    expect(T.startTutorial(undefined,'Tester','')).toBe(true);
    expect(W.M).toBe(3);
    for (const s of TUT_SPOTS) expect(T.tutRegion(s.name)).toBeGreaterThan(0);
    const size=new Array(RG.n).fill(0); for (let t=0;t<TW*TH;t++) if (region[t]) size[region[t]]++;
    for (const s of TUT_SPOTS) expect(size[T.tutRegion(s.name)]).toBeGreaterThan(800);   // (big enough to build in, small enough to settle quickly)
    const oak=T.firstRegion(), adj=(a: number, b: number) => [...RG.adj[a]].includes(b);
    expect(adj(T.homeRegion(),oak)).toBe(true);
    expect(adj(oak,T.borderRegion())).toBe(true);
    expect(adj(T.borderRegion(),T.enemyRegion())).toBe(true);
    expect(W.rOwner[T.homeRegion()]).toBe(1);
    expect(W.rOwner[T.enemyRegion()]).toBe(2);
    expect(W.rOwner[T.borderRegion()]).toBe(2);
    expect(W.rOwner[oak]).toBe(0);
    expect(P().name).toBe('Tester'); expect(R().name).toBe(T.RIVAL_NAME);
  });

  it('can be played through: every lesson, then a war the player wins', () => {
    newWorld(TUT_SEED,TUT_MAP); T.startTutorial(undefined,'Tester','');
    const oak=T.firstRegion(), march=T.borderRegion(), varn=T.enemyRegion();
    // land: Oakmere settled whole unlocks the Hoplites
    let t0=-1; for (let t=0;t<TW*TH;t++) if (region[t]===oak){ t0=t; break; }
    T.topUp(P(),900);
    expect(until(() => W.rOwner[oak]===1,4000,i => { if (i%50===0) queueCommand({ type:'attack', nation:1, tile:t0, ratio:1 }); })).toBe(true);
    expect(unlocked(1,T.TUT_ELITE)).toBe(true);
    // buildings, soldiers
    for (const b of [B_PLANTATION, B_QUARRY, B_FARM, B_FARM, B_BARRACKS]) expect(T.autoBuild(P(),b)).toBe(true);
    expect(T.autoBuild(P(),B_ELITE,T.plainBarracks(1),T.TUT_ELITE)).toBe(true);
    queueCommand({ type:'soldiers', nation:1, share:0.5 });
    expect(until(() => (units[1] ?? []).some(u => u.elites>=1 && u.members.length-u.elites>=4),3000)).toBe(true);
    expect(T.autoBuild(P(),B_SMITHY,T.mainUnit()!.plots)).toBe(true);
    expect(until(() => W.humans.some(h => h.o===1 && h.pad),4000)).toBe(true);
    // research, joined plantations, one army of modules
    expect(T.autoBuild(P(),B_RESEARCH)).toBe(true); setStudy(P(),R_GATHER);
    expect(until(() => P().tier[R_GATHER]>=2,3000)).toBe(true);
    expect(T.autoBuild(P(),B_PLANTATION,P().blds.filter(q => pType[q]===B_PLANTATION))).toBe(true);
    expect(P().blds.some(q => pType[q]===B_PLANTATION && pSpan[q]>=1)).toBe(true);
    expect(T.autoBuild(P(),B_BARRACKS,T.mainUnit()!.plots)).toBe(true);
    expect(T.autoBuild(P(),B_ARCHERY,T.mainUnit()!.plots)).toBe(true);
    tick();   // (barracks are joined into armies each tick)
    expect(T.mainUnit()!.plots.length).toBeGreaterThanOrEqual(4);
    expect(T.mainUnit()!.archCap).toBe(5);
    setStudy(P(),R_HOUSING); expect(until(() => P().tier[R_HOUSING]>=2,3000)).toBe(true);
    expect(T.autoBuild(P(),B_GUILD)).toBe(true);
    expect(until(() => T.menOf(1)>=15,4000)).toBe(true);
    // war: the crisis, Varn's army about half of the player's, Marchfield taken and held, then the siege
    queueCommand({ type:'declare', nation:1, target:2 }); tick();
    expect(inCrisis(1,2)).toBe(true);
    expect(T.rivalArms(T.menOf(1)>=18 ? 2 : 1)).toBe(true);
    for (const x of mine()) queueCommand({ type:'army', nation:1, army:x.id, order:'station', region:oak });
    expect(until(() => !!W.wars[1*W.M+2],2000,i => { if (i%20===0) T.rivalUpkeep(); })).toBe(true);
    for (const x of mine()) queueCommand({ type:'army', nation:1, army:x.id, order:'attack', region:march });
    expect(until(() => W.rOcc[march]===1,4000)).toBe(true);
    expect(T.rivalAttack(march)).toBe(true);
    R().soldierShare=0;
    let fought=false;
    expect(until(() => { const b=W.armies.some(x => x.mode===A_BATTLE); if (b) fought=true; return fought && !b; },6000)).toBe(true);
    expect(T.rivalArmy()?.men ?? 0).toBe(0);
    expect(W.rOcc[march]).toBe(1);
    T.thinGarrison(4);
    for (const x of mine()) queueCommand({ type:'army', nation:1, army:x.id, order:'attack', region:varn });
    expect(until(() => !R().alive,12000)).toBe(true);
  });
});
