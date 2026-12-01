// Villagers asleep at home are numbers in their houses, not people (since v112): they wake whenever they are wanted.
import { describe, it, expect } from 'vitest';
import { TW, TH, NP, B_BARRACKS, B_GUILD } from '../src/core/constants';
import { W, owner, isLand, pIn, pSleep, pSleepO, pBurn } from '../src/sim/state';
import { build, placeProblem, ignite } from '../src/sim/buildings';
import { newWorld, startMatch, queueCommand, tick } from '../src/sim/sim';
import { setOwner } from '../src/sim/territory';
import { H_VILLAGER, H_SOLDIER } from '../src/sim/population';
import { beginPick, endPick, picking } from '../src/sim/pick';

const me = () => W.nations[1];
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const up = () => W.humans.filter(h => h.o===1 && h.kind===H_VILLAGER);
function start(){
  newWorld(12345);
  for (let r=0;r<60;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if (startMatch((TH/2+dy*3)*TW + TW/2+dx*3, 0)){
      const c=me().capTile, cx=c%TW, cy=(c/TW)|0;
      for (let y=Math.max(0,cy-24);y<=Math.min(TH-1,cy+24);y++) for (let x=Math.max(0,cx-24);x<=Math.min(TW-1,cx+24);x++){ const t=y*TW+x; if (!owner[t] && isLand[t]) setOwner(t,1); }
      return;
    }
  }
  throw new Error('no spawn spot');
}
const sleepingIn = () => { let k=0; for (let q=0;q<NP;q++) k+=pSleep[q]; return k; };

describe('villagers asleep (since v112)', () => {
  it('fall asleep at home: numbers in their houses, still people, villagers and taxpayers, their beds taken', () => {
    start(); run(4000);
    const n=me();
    expect(n.sleepers).toBeGreaterThan(5);
    expect(sleepingIn()).toBe(n.sleepers);
    expect(up().length).toBeLessThan(n.villagers);   // (most of the villagers are not on the map's list)
    expect(n.villagers).toBe(up().filter(h => !h.beggar).length+n.sleepers);
    let inside=0; for (let q=0;q<NP;q++) inside+=pIn[q]; expect(inside).toBeGreaterThanOrEqual(n.sleepers);
    expect(n.taxpayers).toBeGreaterThanOrEqual(n.sleepers);
  });

  it('wake to train when the kingdom wants soldiers', () => {
    start(); run(4000);
    const n=me(); expect(n.sleepers).toBeGreaterThan(5);
    let q=-1; for (let p=0;p<NP && q<0;p++) if (!placeProblem(n,p,B_BARRACKS)) q=p;
    n.stock=[100,100,100]; expect(build(n,q,B_BARRACKS)).toBe(true);
    queueCommand({ type:'soldiers', nation:1, share:0.5 });
    run(1500);
    expect(W.humans.filter(h => h.o===1 && h.kind===H_SOLDIER).length).toBeGreaterThanOrEqual(5);   // (the barracks filled)
  });

  it('wake to take a trade', () => {
    start(); run(4000);
    const n=me(); expect(n.sleepers).toBeGreaterThan(5);
    let q=-1; for (let p=0;p<NP && q<0;p++) if (!placeProblem(n,p,B_GUILD)) q=p;
    n.stock=[500,500,500]; expect(build(n,q,B_GUILD)).toBe(true);
    run(200);
    expect(W.humans.some(h => h.o===1 && h.work===q)).toBe(true);
  });

  it('wake when their house burns, and go elsewhere: nobody is lost', () => {
    start(); run(4000); me().humanProg=-1e9; run(5);   // (no newcomers from here on)
    const n=me(), people=n.villagers+n.soldiers+n.beggars;
    let q=-1; for (let p=0;p<NP && q<0;p++) if (pSleep[p]) q=p;
    expect(q).toBeGreaterThanOrEqual(0);
    const k=pSleep[q]; ignite(q); run(10);
    expect(pSleep[q]).toBe(0); expect(pBurn[q]).toBeGreaterThan(0);
    run(20);
    expect(k).toBeGreaterThan(0);
    expect(n.villagers+n.soldiers+n.beggars).toBe(people);   // (they woke and went elsewhere: nobody lost)
  });

  it('keep exact counts in a long game with bots: each kingdom\'s sleepers are the sleepers in its houses, and the people what was born', () => {
    newWorld(5,'europe-s'); beginPick('GR',23); while (picking && picking.t<10) picking.t++; endPick(); W.nations[1].isPlayer=false;   // (24 bots on Europe)
    let born=0;
    for (let i=0;i<2500;i++){
      const b=W.nations.map(n => n.humanProg); tick(); W.nations.forEach((n,k) => { if (n.humanProg<b[k]) born++; });
      if (W.tickN%5===0){ const by=new Array(W.nations.length).fill(0); for (let q=0;q<NP;q++) if (pSleep[q]) by[pSleepO[q]]+=pSleep[q]; W.nations.forEach((n,k) => { if (n.alive) expect(n.sleepers).toBe(by[k]); }); }
    }
    let people=W.humans.filter(h => !h.gar).length; for (let q=0;q<NP;q++) people+=pSleep[q];
    expect(people).toBeLessThanOrEqual(born+W.nations.length*5);   // (nobody made out of nothing: before v112 shipped, a house counted twice did)
  });
});

