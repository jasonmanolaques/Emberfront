// Goods: nothing lies on the map to gather, the gathering buildings make it all, the first of each free.
import { describe, it, expect } from 'vitest';
import { TW, TH, NP, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_FARM, B_TOWER, B_MINTER, B_GUILD } from '../src/core/constants';
import { RG, region, cedeRegion } from '../src/sim/regions';
import { W, pType } from '../src/sim/state';
import { newWorld, startMatch, tick } from '../src/sim/sim';
import { build, placeProblem, structureOf, costFor, canAfford, RISE } from '../src/sim/buildings';
import { TASK_REST } from '../src/sim/population';

const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const me = () => W.nations[1];
function start(seed: number, rivals: number){
  newWorld(seed);
  for (let r=0;r<60;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if (startMatch((TH/2+dy*3)*TW + TW/2+dx*3, rivals)) return;
  }
  throw new Error('no spawn spot');
}
/** Builds `type` on the first free plot, whatever it costs, and returns what the stockpile lost. */
function place(type: number){
  const before=[...me().stock];
  if (W.rOwner[region[me().capTile]]!==1) cedeRegion(region[me().capTile],1);   // (room for a 2×2 yard: the home region)
  for (let q=0;q<NP;q++) if (!placeProblem(me(),q,type) && build(me(),q,type)) return before.map((b,g) => b-me().stock[g]);   // (a gathering building takes 2×2 plots)
  throw new Error('nowhere to build');
}

describe('goods with nothing on the map to gather', () => {
  it('start a kingdom with 10 wood, 10 stone and 10 copper, and add only its own 1 of each every 30 s without a gathering building (since v111)', () => {
    start(12345, 0);
    expect(me().stock).toEqual([10,10,10]);
    run(3000);
    expect(me().stock).toEqual([20,20,20]);   // nobody goes out to gather: there is nothing out there; the kingdom makes 1 of each every 30 s
    expect(W.humans.filter(h => h.o===1 && h.task===TASK_REST).length+me().sleepers).toBeGreaterThan(0);   // they are at home (asleep there, since v112: numbers in their houses)
  });
  it('cost from the first (since v111: none is free), each one 10% dearer than the last', () => {
    start(12345, 0);
    for (const type of [B_PLANTATION, B_QUARRY, B_COPPERMINE]){
      me().stock=[0,0,0];
      expect(canAfford(me(),structureOf(type)!)).toBe(false);   // (not with an empty stockpile)
      const base=structureOf(type)!.cost;
      expect(costFor(me(),structureOf(type)!)).toEqual(base);
      me().stock=[...base]; expect(place(type)).toEqual(base);
      expect(costFor(me(),structureOf(type)!)).toEqual(base.map(c => c ? Math.round(c*1.1) : 0));   // the second costs a tenth more
      expect(canAfford(me(),structureOf(type)!)).toBe(false);   // and is paid for
    }
  });
  it('fill the stockpile through the buildings alone', () => {
    start(12345, 0); RG.site.fill(-1);   // (no region's works either)
    me().stock=[100,100,100]; place(B_PLANTATION); const w0=me().stock[0], t0=W.tickN;
    run(305);
    expect(me().stock[0]).toBe(w0+1+Math.floor(W.tickN/300)-Math.floor(t0/300));   // 1 wood every 30 seconds (since v108), and the kingdom's own
  });
  it('make each farm 5% dearer to the next one, and others 10%, rounded up', () => {
    start(12345, 0);
    const base=structureOf(B_FARM)!.cost;
    expect(RISE[B_FARM]).toBe(0.05);
    expect(costFor(me(),structureOf(B_FARM)!)).toEqual(base);
    me().farms=10;
    expect(costFor(me(),structureOf(B_FARM)!)).toEqual(base.map(c => c ? Math.round(c*1.5) : 0));   // 10 farms: half as much again
    me().farms=20;
    expect(costFor(me(),structureOf(B_FARM)!)).toEqual(base.map(c => c*2));   // 20 farms: double
    me().minters=5; me().guilds=3;
    expect(costFor(me(),structureOf(B_MINTER)!)).toEqual(structureOf(B_MINTER)!.cost.map(c => Math.round(c*2)));   // (5 minters: twice as dear, 20% each since v98)
    expect(costFor(me(),structureOf(B_GUILD)!)).toEqual(structureOf(B_GUILD)!.cost.map(c => Math.round(c*1.3)));
    me().towers=0; expect(costFor(me(),structureOf(B_TOWER)!)).toEqual(structureOf(B_TOWER)!.cost);   // each fort makes the next 15% dearer (since v107)
    me().towers=40; expect(costFor(me(),structureOf(B_TOWER)!)).toEqual(structureOf(B_TOWER)!.cost.map(c => c ? Math.round(c*2.5) : 0));   // (40 towers: ten forts of four)
  });
});
