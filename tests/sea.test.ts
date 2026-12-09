// The seas (since v173 a few big named ones, sim/seas.ts): an army sails to a spot on one and holds there; two enemies on one fight only
// when they come close (the blockade of a sea region, v113, is gone).
import { describe, it, expect } from 'vitest';
import { NP, NT, PW, TW, B_BARRACKS } from '../src/core/constants';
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
/** The sea off a region's coast. */
function seaOff(r: number){ for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW; for (const k of [t-1,t+1,t-TW,t+TW]) if (k>=0 && !isLand[k] && RG.sea[k] && Math.abs(k%TW-x)<=1) return RG.sea[k]; } return 0; }
const dist = (a: number, b: number) => Math.hypot(a%TW-b%TW, ((a/TW)|0)-((b/TW)|0));
/** A tile of sea z between lo and hi tiles from tile t0, out in the open (nothing but sea z within 4 tiles). */
function spot(z: number, t0: number, lo: number, hi: number){
  for (let t=0;t<NT;t++){
    if (RG.sea[t]!==z) continue; const d=dist(t,t0); if (d<lo || d>hi) continue;
    let open=true; for (let dy=-4;dy<=4 && open;dy++) for (let dx=-4;dx<=4;dx++){ const k=t+dy*TW+dx; if (k<0 || k>=NT || RG.sea[k]!==z){ open=false; break; } }
    if (open) return t;
  }
  return -1;
}
const px = (t: number) => [(t%TW)*2+1, ((t/TW)|0)*2+1];
function start(){
  newWorld(5,'europe-s'); beginPick('GR',3);
  const home=byName('Peloponnese'); expect(claimRegion(1,home)).toBe(true);
  while (picking && picking.t<10) picking.t++; endPick();
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; }
  return home;
}
function atWar(){ const cg=byName('Central Greece'); cedeRegion(cg,2); census(); }

describe('the seas (since v173)', () => {
  it('are few, big and named: Europe\'s are the Atlantic, the Mediterranean, the Baltic and the rest, the lakes on their own', () => {
    newWorld(5,'europe-s');
    const big=RG.seaName.filter((_,z) => z>0 && RG.seaRoom[z]>=8);
    for (const n of ['Atlantic Ocean','North Sea','Baltic Sea','Mediterranean Sea','Adriatic Sea','Aegean Sea','Black Sea']) expect(big).toContain(n);
    expect(big.length).toBeLessThan(20); expect(RG.seaN).toBeLessThan(80);   // (a dozen seas, and the bigger lakes)
    expect(['Mediterranean Sea','Aegean Sea']).toContain(RG.seaName[seaOff(byName('Peloponnese'))]);
    for (let z=1;z<=RG.seaN;z++){ expect(RG.sea[RG.seaMid[z]]).toBe(z); expect(RG.seaName[z]).toBeTruthy(); }
  });

  it('the 1v1 and 2v2 maps have theirs too: Britain the Atlantic, the North Sea, the Channel and the Irish Sea', () => {
    newWorld(5,'britain');
    expect(RG.seaName.slice(1).filter(n => !n.startsWith('Waters by'))).toEqual(['Atlantic Ocean','North Sea','English Channel','Irish Sea']);
    newWorld(5,'japan'); expect(RG.seaName).toContain('Sea of Japan'); expect(RG.seaName).toContain('Pacific Ocean');
  });

  it('an army sent to a spot on a sea sails there and holds it', () => {
    const home=start();
    const z=seaOff(home); expect(z).toBeGreaterThan(0);
    const a=army(1,5), t=spot(z,RG.flag[home],18,30); expect(t).toBeGreaterThanOrEqual(0);
    expect(armyProblem(1,a.id,'sail',0)).toBeTruthy();
    expect(armyProblem(1,a.id,'sail',0,RG.flag[home])).toBeTruthy();   // (land is no sea)
    expect(armyOrder(1,a.id,'sail',0,t)).toBe(true);
    until(() => a.mode===A_HOLD, 6000);
    const [gx,gy]=px(t); expect(Math.hypot(a.x-gx,a.y-gy)).toBeLessThan(6);   // (there)
    run(100); expect(a.mode).toBe(A_HOLD);   // (and holds it)
  });

  it('two enemy armies on one sea fight only when they come close', () => {
    const home=start(); atWar();
    const z=seaOff(home), A=spot(z,RG.flag[home],18,30), B=spot(z,A,60,80);
    expect(A).toBeGreaterThanOrEqual(0); expect(B).toBeGreaterThanOrEqual(0);
    const a=army(1,10), b=army(2,10);
    expect(declareWar(1,2)).toBe(true); W.crisisAt[1*W.M+2]=W.tickN-1e6; tick();
    expect(armyOrder(1,a.id,'sail',0,A)).toBe(true); until(() => a.mode===A_HOLD, 6000);
    expect(armyOrder(2,b.id,'sail',0,B)).toBe(true); until(() => b.mode===A_HOLD, 6000);
    run(200); expect(a.mode).toBe(A_HOLD); expect(b.mode).toBe(A_HOLD);   // (far apart on one sea: no fight, no blockade)
    expect(RG.sea[((a.y/2)|0)*TW+((a.x/2)|0)]).toBe(RG.sea[((b.y/2)|0)*TW+((b.x/2)|0)]);
    const C=spot(z,A,4,7); expect(C).toBeGreaterThanOrEqual(0);
    expect(armyOrder(2,b.id,'sail',0,C)).toBe(true);   // (sailing up to it)
    until(() => a.mode===A_BATTLE && b.mode===A_BATTLE, 6000);
    expect(a.foe).toBe(b.id);
    expect(RG.sea[((a.y/2)|0)*TW+((a.x/2)|0)]).toBeGreaterThan(0);   // (out at sea)
  });

  it('a bot\'s army that wins out at sea with nowhere to go does not stay on the water: it goes home', () => {
    const home=start(); atWar();
    const z=seaOff(home), A=spot(z,RG.flag[home],18,30), C=spot(z,A,4,7);
    const a=army(1,5), b=army(2,10);
    expect(declareWar(1,2)).toBe(true); W.crisisAt[1*W.M+2]=W.tickN-1e6; tick();
    expect(armyOrder(1,a.id,'sail',0,A)).toBe(true); until(() => a.mode===A_HOLD, 6000);
    expect(armyOrder(2,b.id,'sail',0,C)).toBe(true);
    until(() => b.mode===A_BATTLE, 6000); until(() => b.mode!==A_BATTLE, 6000);
    expect(a.men).toBe(0); expect(b.men).toBeGreaterThan(0);
    expect(b.order).toBe(O_RETURN);   // (homeward, not holding out at sea)
  });
});
