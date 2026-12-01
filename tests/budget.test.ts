// The frame budget (since v112): a fixed game of 64 bot kingdoms on Europe, 5 minutes on the clock, must stay well inside the 50 ms a tick
// real time allows (in lockstep multiplayer every player runs the whole world, and the slowest machine sets the pace). The limits are loose:
// a slower machine than the one they were set on passes; a change that makes the simulation several times dearer, or brings back long ticks,
// fails.
import { describe, it, expect } from 'vitest';
import { W } from '../src/sim/state';
import { newWorld, tick } from '../src/sim/sim';
import { beginPick, endPick, picking } from '../src/sim/pick';

describe('frame budget', () => {
  it('64 kingdoms on Europe, 5 minutes: under 4 ms a tick on average, no tick over 150 ms', () => {
    newWorld(5,'europe-s'); beginPick('GR',63); while (picking && picking.t<10) picking.t++; endPick(); W.nations[1].isPlayer=false;
    for (let i=0;i<200;i++) tick();   // (warmed up)
    let sum=0, worst=0; const N=6000;
    for (let i=0;i<N;i++){ const a=performance.now(); tick(); const d=performance.now()-a; sum+=d; if (d>worst) worst=d; }
    console.log(`budget: ${(sum/N).toFixed(2)} ms a tick on average, worst ${worst.toFixed(0)} ms (${W.humans.length} people on the map)`);
    expect(sum/N).toBeLessThan(4);
    expect(worst).toBeLessThan(150);
  }, 120000);
});
