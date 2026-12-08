// The tutorial's match (since v161): its hand-made map, its two kingdoms, and the story the guide tells on it, played out with the guide's own
// stand-ins for the player (sim/tutorial.ts), so that every lesson can be done and the war is the player's to win.
import { describe, it, expect } from 'vitest';
import { W, pType, pSpan, pEmb, pEmbT } from '../src/sim/state';
import { newWorld, tick, queueCommand } from '../src/sim/sim';
import { RG, region } from '../src/sim/regions';
import * as T from '../src/sim/tutorial';
import { TUT_SEED, TUT_MAP, TUT_SPOTS } from '../src/sim/tutmap';
import { TW, TH, PW, B_PLANTATION, B_QUARRY, B_FARM, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_EMBASSY } from '../src/core/constants';
import { countryByCode } from '../src/core/countries';
import { tradeOf, leaderOf, proposeTreaty, answerTreaty, cancelTreaty, embassyOf, T_TRADE, T_ALLY, T_FED } from '../src/sim/pacts';
import { allied } from '../src/sim/war';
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
    expect(W.M).toBe(4);
    expect(W.nations[T.TUT_FRIEND].alive).toBe(false);   // (Lysmark: unborn till the end)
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
    expect(adj(T.bidRegion(),T.homeRegion())).toBe(true); expect(adj(T.bidRegion(),T.borderRegion())).toBe(true);
    expect(P().name).toBe('Hearthmoor'); expect(T.tutGeneric).toBe(true);   // (no nation chosen: the kingdom of Hearthmoor, whatever the nick)
    expect(R().name).toBe(T.RIVAL_NAME);
  });

  it('plays the nation chosen in the menu, under the name given', () => {
    newWorld(TUT_SEED,TUT_MAP);
    const k=countryByCode.get('FRA') ?? [...countryByCode.values()][5];
    expect(T.startTutorial(k,'','')).toBe(true);
    expect(T.tutGeneric).toBe(false); expect(P().name).toBe(k.name); expect(P().code).toBe(k.code);
    newWorld(TUT_SEED,TUT_MAP); T.startTutorial(k,'Tester','');
    expect(P().name).toBe('Tester');
  });

  it('can be played through: every lesson, then a war the player wins', () => {
    newWorld(TUT_SEED,TUT_MAP); T.startTutorial(undefined,'Tester','');
    const oak=T.firstRegion(), march=T.borderRegion(), varn=T.enemyRegion();
    // land: Oakmere settled whole unlocks the Hoplites
    let t0=-1; for (let t=0;t<TW*TH;t++) if (region[t]===oak){ t0=t; break; }
    T.topUp(P(),900);
    expect(until(() => W.rOwner[oak]===1,4000,i => { if (i%50===0) queueCommand({ type:'attack', nation:1, tile:t0, ratio:1 }); })).toBe(true);
    expect(unlocked(1,T.TUT_ELITE)).toBe(true);
    // Brightwell: Varn settles a quarter of it, answers the player's push twice with less, and the player wins it whole
    const bw=T.bidRegion();
    for (let i=0;i<200 && !T.rivalSettles(0.25,30);i++) tick();
    expect(W.rCount[bw*W.M+2]).toBeGreaterThanOrEqual(Math.round(RG.land[bw]*0.25));
    let bt=-1; for (let t=0;t<TW*TH;t++) if (region[t]===bw && !W.nations[0]){ bt=t; break; }
    for (let t=0;t<TW*TH && bt<0;t++) if (region[t]===bw){ bt=t; break; }
    let answers=0;
    expect(until(() => W.rOwner[bw]===1,8000,i => {
      if (i%60===0){ T.topUp(P(),600); queueCommand({ type:'attack', nation:1, tile:bt, ratio:1 }); }
      if (answers<2 && i%40===0 && T.rivalAnswers(answers ? 0.3 : 0.45)) answers++;
    })).toBe(true);
    expect(answers).toBeGreaterThanOrEqual(1);
    // the resource buildings on the guide's spots, kept clear for a square of four
    const plant=T.gatherBlock(1), quarry=T.gatherBlock(1,T.blockPlots(plant));
    expect(plant).toBeGreaterThanOrEqual(0); expect(quarry).toBeGreaterThanOrEqual(0);
    expect(T.blockPlots(plant).some(q => T.blockPlots(quarry).includes(q))).toBe(false);
    expect(T.buildAt(P(),plant,B_PLANTATION)).toBe(true); expect(T.buildAt(P(),quarry,B_QUARRY)).toBe(true);
    // farms, then barracks: the professionals' joined on a side of the levy's
    for (const b of [B_FARM, B_FARM, B_FARM, B_FARM, B_BARRACKS]) expect(T.autoBuild(P(),b)).toBe(true);
    const sides=T.besideBarracks(1,T.plainBarracks(1));
    expect(sides.length).toBeGreaterThanOrEqual(2);
    expect(T.buildAt(P(),sides[0],B_ELITE,T.TUT_ELITE)).toBe(true);
    tick(); expect(T.mainUnit()!.plots.length).toBe(2);
    queueCommand({ type:'soldiers', nation:1, share:0.5 });
    expect(until(() => (units[1] ?? []).some(u => u.elites>=1 && u.members.length-u.elites>=4),3000)).toBe(true);
    expect(T.autoBuild(P(),B_SMITHY,T.mainUnit()!.plots)).toBe(true);
    expect(until(() => W.humans.some(h => h.o===1 && h.pad),4000)).toBe(true);
    // research, joined plantations, one army of modules
    expect(T.autoBuild(P(),B_RESEARCH)).toBe(true); setStudy(P(),R_GATHER);
    expect(until(() => P().tier[R_GATHER]>=2,3000)).toBe(true);
    expect(T.buildAt(P(),plant+2,B_PLANTATION)).toBe(true);
    expect(P().blds.some(q => pType[q]===B_PLANTATION && pSpan[q]>=1)).toBe(true);
    expect(T.buildAt(P(),T.besideBarracks(1,T.mainUnit()!.plots)[0],B_BARRACKS)).toBe(true); tick();
    expect(T.buildAt(P(),T.besideBarracks(1,T.mainUnit()!.plots)[0],B_ARCHERY)).toBe(true);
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
    // diplomacy: Lysmark founded beside Varnholt, with an embassy; trade from the player's embassy, the alliance from Lysmark's, the trade
    // ended to free the embassy, then the protectorate, which frees Lysmark's
    expect(T.foundFriend()).toBe(true);
    const F=W.nations[T.TUT_FRIEND]; expect(F.alive).toBe(true); expect(F.embassies).toBe(1);
    expect(T.autoBuild(P(),B_EMBASSY)).toBe(true); tick();
    expect(proposeTreaty(1,T.TUT_FRIEND,T_TRADE)).toBe(true);
    const e=embassyOf(1,T.TUT_FRIEND,T_TRADE); expect(e).toBeGreaterThanOrEqual(0); expect(tradeOf(1,T.TUT_FRIEND)).toBeTruthy();
    expect(proposeTreaty(T.TUT_FRIEND,1,T_ALLY)).toBe(true); expect(answerTreaty(1,T.TUT_FRIEND,T_ALLY,true)).toBe(true);
    const a=embassyOf(T.TUT_FRIEND,1,T_ALLY); expect(a).toBeGreaterThanOrEqual(0); expect(allied(1,T.TUT_FRIEND)).toBe(true);
    expect(cancelTreaty(1,T.TUT_FRIEND,T_TRADE)).toBe(true); expect(pEmb[e]).toBe(0);
    expect(proposeTreaty(1,T.TUT_FRIEND,T_FED)).toBe(true);
    expect(leaderOf(T.TUT_FRIEND)).toBe(1); expect(pEmbT[e]).toBe(T_FED); expect(pEmb[a]).toBe(0);
    void PW;
  });
});
