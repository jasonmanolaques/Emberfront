// The sea's regions (since v113): an army sails to the middle of one and holds it; an enemy that sails in must fight it there.
import { describe, it, expect } from 'vitest';
import { NP, PW, TW, B_BARRACKS } from '../src/core/constants';
import { W, isLand, type Army } from '../src/sim/state';
import { newWorld, tick } from '../src/sim/sim';
import { RG, cedeRegion } from '../src/sim/regions';
import { beginPick, claimRegion, endPick, picking } from '../src/sim/pick';
import { census } from '../src/sim/census';
import { build, placeProblem } from '../src/sim/buildings';
import { armyOrder, armyProblem, A_HOLD, A_BATTLE, O_RETURN } from '../src/sim/war';
import { makeHuman, H_SOLDIER } from '../src/sim/population';
import { declareWar } from '../src/sim/war';

const N = (i: number) => W.nations[i];
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const until = (ok: () => boolean, max: number) => { for (let i=0;i<max;i++){ if (ok()) return; tick(); } throw new Error('timed out'); };
const byName = (name: string) => { for (let r=1;r<RG.n;r++) if (RG.names[r]===name) return r; return 0; };
function army(o: number, k: number): Army {
  const n=N(o); n.stock=[500,500,500]; n.gold=1e6;
  let q=0; while (q<NP && placeProblem(n,q,B_BARRACKS)) q++;
  expect(build(n,q,B_BARRACKS)).toBe(true); if (k>5){ const q2=q+1; if (!placeProblem(n,q2,B_BARRACKS)) build(n,q2,B_BARRACKS); }
  const [x,y]=[(q%PW)*8+4, ((q/PW)|0)*8+9];
  for (let i=0;i<k;i++) W.humans.push(makeHuman(n,H_SOLDIER,x+(i%5)-2,y+((i/5)|0)));
  n.soldierShare=1; census(); run(3);
  return W.armies.find(a => a.o===o && a.plots.includes(q))!;
}
/** The sea region off a region's coast. */
function seaOff(r: number){ for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW; for (const k of [t-1,t+1,t-TW,t+TW]) if (k>=0 && !isLand[k] && RG.sea[k] && Math.abs(k%TW-x)<=1) return RG.sea[k]; } return 0; }

describe('the sea\'s regions (since v113)', () => {
  it('each has a middle and a name; an army sent there sails to the middle and holds it', () => {
    newWorld(5,'europe-s'); beginPick('GR',3);
    const home=byName('Peloponnisos'); expect(claimRegion(1,home)).toBe(true);
    while (picking && picking.t<10) picking.t++; endPick();
    for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; }
    const z=seaOff(home); expect(z).toBeGreaterThan(0);
    expect(RG.seaMid[z]).toBeGreaterThanOrEqual(0); expect(RG.sea[RG.seaMid[z]]).toBe(z); expect(RG.seaName[z]).toMatch(/off|by/);
    const a=army(1,5);
    expect(armyProblem(1,a.id,'sail',0)).toBeTruthy();
    expect(armyOrder(1,a.id,'sail',z)).toBe(true);
    until(() => a.mode===A_HOLD, 6000);
    const t=((a.y/2)|0)*TW+((a.x/2)|0), m=RG.seaMid[z];
    expect(RG.sea[t]).toBe(z);
    expect(Math.hypot(a.x-((m%TW)*2+1),a.y-(((m/TW)|0)*2+1))).toBeLessThan(6);   // (at its middle)
    run(100); expect(a.mode).toBe(A_HOLD);   // (and holds it)
  });

  it('an enemy army sailing into a sea region an army holds stops there, and they fight', () => {
    newWorld(5,'europe-s'); beginPick('GR',3);
    const home=byName('Peloponnisos'); expect(claimRegion(1,home)).toBe(true);
    while (picking && picking.t<10) picking.t++; endPick();
    for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; }
    const cg=byName('Central Greece'); cedeRegion(cg,2); census();
    const z=seaOff(home);
    const a=army(1,10), b=army(2,10);
    expect(declareWar(1,2)).toBe(true); W.crisisAt[1*W.M+2]=W.tickN-1e6; tick();
    expect(armyOrder(1,a.id,'sail',z)).toBe(true); until(() => a.mode===A_HOLD, 6000);
    expect(armyOrder(2,b.id,'sail',z)).toBe(true);
    until(() => a.mode===A_BATTLE && b.mode===A_BATTLE, 6000);
    expect(a.foe).toBe(b.id);
    expect(RG.sea[((a.y/2)|0)*TW+((a.x/2)|0)]).toBe(z);   // (out at sea)
  });

  it('a bot\'s army that wins out at sea with nowhere to go does not stay on the water: it goes home', () => {
    newWorld(5,'europe-s'); beginPick('GR',3);
    const home=byName('Peloponnisos'); expect(claimRegion(1,home)).toBe(true);
    while (picking && picking.t<10) picking.t++; endPick();
    for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; }
    const cg=byName('Central Greece'); cedeRegion(cg,2); census();
    const z=seaOff(home);
    const a=army(1,5), b=army(2,10);
    expect(declareWar(1,2)).toBe(true); W.crisisAt[1*W.M+2]=W.tickN-1e6; tick();
    expect(armyOrder(1,a.id,'sail',z)).toBe(true); until(() => a.mode===A_HOLD, 6000);
    expect(armyOrder(2,b.id,'sail',z)).toBe(true);
    until(() => b.mode===A_BATTLE, 6000); until(() => b.mode!==A_BATTLE, 6000);
    expect(a.men).toBe(0); expect(b.men).toBeGreaterThan(0);
    expect(b.order).toBe(O_RETURN);   // (homeward, not holding out at sea)
  });
});

