// Since v184 a tick is worked through a slice at a time (sim.ts tickSteps): game.ts spreads it over the frames, the map drawn and the panels
// looked at in between. The game must come out exactly as it does with whole ticks, whatever looks at the world between the slices (with
// tickState.open set, as game.ts sets it: territory.ts castleOf then leaves the tick's own table alone).
import { describe, it, expect } from 'vitest';
import { W, tickState } from '../src/sim/state';
import { newWorld, tick, tickSteps } from '../src/sim/sim';
import { beginPick, endPick, picking } from '../src/sim/pick';
import { stateHash } from '../src/sim/match';
import { openTo, settleProblem, bids } from '../src/sim/territory';
import { RG } from '../src/sim/regions';

function start(){ newWorld(7,'europe-s'); beginPick('GR',31); while (picking && picking.t<10) picking.t++; endPick(); W.nations[1].isPlayer=false; }
const AT = [300, 1200, 2400, 3600];

describe('a tick in slices', () => {
  it('comes out as whole ticks do, the world looked at between the slices', () => {
    start();
    const whole: number[]=[];
    for (const c of AT){ while (W.tickN<c) tick(); whole.push(stateHash()); }
    start();
    const sliced: number[]=[]; let slices=0, looks=0;
    for (const c of AT){
      while (W.tickN<c){
        const g=tickSteps();
        while (!g.next().done){
          slices++;
          // what the screen asks between slices (a settling's tooltip, the bids over the map): territory.ts castleOf among it
          tickState.open=true;
          for (let k=0;k<2;k++){ const r=1+((slices*7+k*13)%(RG.n-1)), t=RG.tiles[RG.start[r]]; openTo(1+(slices%8),r,t); if (settleProblem(1,r)===null) looks++; looks++; }
          bids();
          tickState.open=false;
        }
      }
      sliced.push(stateHash());
    }
    expect(sliced).toEqual(whole);
    expect(slices).toBeGreaterThan(AT[AT.length-1]*10);   // (many slices a tick)
    expect(looks).toBeGreaterThan(slices);
  }, 180000);
});
