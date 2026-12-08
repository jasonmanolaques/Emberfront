import { foundRule } from '../src/sim/population';
foundRule.on=false;   // (these tests count births at the base rate: the new settlement's first-minute bonus is tested in tests/housing.test.ts)
// Buildings a kingdom places, and the gold economy.
import { describe, it, expect } from 'vitest';
import { MINTER_BONUS, TW, TH, NP, PW, NT, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_RESEARCH, B_GUILD, B_SMITHY, B_ELITE, B_FARM, B_BARRACKS, B_NAVAL, B_HOSPITAL, B_TOWER, B_MINTER, B_HOUSE, B_CASTLE, B_CPART, B_EMPTY, B_RUINS, B_SITE, B_WORKS, B_EMBASSY, B_ARCHERY, GOLD_START, WAGE, WAGE_IDLE, GOLD_PER_TILE, TAX_PER_VILLAGER, LAND_TAX, STR_VILLAGER, STR_MILITIA, STR_SOLDIER } from '../src/core/constants';
import { FORT_UPKEEP } from '../src/sim/war';
import { COST_SCALE } from '../src/sim/buildings';
import { W, owner, isLand, pType, pCenter, pBuild, type Human } from '../src/sim/state';
import { newWorld, startMatch, queueCommand, tick, incomeParts } from '../src/sim/sim';
import { listen } from '../src/sim/events';
import { setOwner, tileCost } from '../src/sim/territory';
import { RISE, STRUCTURES, structureOf, costFor, build, buildBlock, blockPlan, blockPlots, plotProblem, placeProblem, towerRule, towerProblem, buildTower, fortSlots } from '../src/sim/buildings';
import { RG } from '../src/sim/regions';
import { sleepRule } from '../src/sim/population';
sleepRule.on=false;   // (these tests follow single villagers about their day: none falls asleep into a number, since v112; tests/sleep.test.ts has that)
import { humanRate, houseBonus, HUMAN_EVERY as E, H_SOLDIER, H_VILLAGER, SOLDIER_HP, frontOf, doorOf, switching, makeHuman } from '../src/sim/population';

const me = () => W.nations[1];
const mine = () => W.humans.filter(h => h.o === 1);
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
function start(seed: number, rivals: number){
  newWorld(seed);
  for (let r=0;r<60;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if (startMatch((TH/2+dy*3)*TW + TW/2+dx*3, rivals)) return;
  }
  throw new Error('no spawn spot');
}
function expand(rounds: number){
  for (let r=0;r<rounds;r++){
    let t=-1;
    for (let i=0;i<NT && t<0;i++) if (!owner[i] && isLand[i] && [i-1,i+1,i-TW,i+TW].some(k => owner[k]===1)) t=i;
    if (t>=0) queueCommand({ type: 'attack', nation: 1, tile: t, ratio: 0.8 });
    run(40);
  }
}
/** Free plots of the player's, nearest the capital first. */
function freePlots(){
  const n=me(), cap=n.capPlot, out: number[]=[];
  for (let q=0;q<NP;q++) if (!plotProblem(n,q)) out.push(q);
  return out.sort((a,b)=>((a%PW-cap%PW)**2+((a/PW|0)-(cap/PW|0))**2)-((b%PW-cap%PW)**2+((b/PW|0)-(cap/PW|0))**2));
}
/** The free plot nearest the capital where a `type` building fits (a coin minter needs two side by side). */
const freeFor = (type: number) => freePlots().find(q => !placeProblem(me(),q,type)) ?? -1;
function place(type: number, q = freePlots()[0]){
  me().stock=[...costFor(me(),structureOf(type)!)];
  if (!build(me(), q, type)) throw new Error('could not build');
  return q;
}

describe('building costs and placement', () => {
  it('costs what the design says (every price doubled in v108: COST_SCALE)', () => {
    expect(COST_SCALE).toBe(2);
    expect(structureOf(B_FARM)!.cost).toEqual([10,3,0]);
    // since v107 copper pays mostly for the military, wood and stone for the rest
    expect(structureOf(B_BARRACKS)!.cost).toEqual([3,2,5]);
    expect(structureOf(B_ARCHERY)!.cost).toEqual([5,2,5]);
    expect(structureOf(B_TOWER)!.cost).toEqual([10,50,30]);   // (one watchtower since v121: half of what the four of a fort cost)
    expect(RISE[B_TOWER]).toBe(0.15); expect(FORT_UPKEEP).toBe(0);   // (no upkeep since v132)
    expect(structureOf(B_MINTER)!.cost).toEqual([20,50,10]);
    expect(RISE[B_MINTER]).toBe(0.2);   // (each one 20% dearer than the last: 10% before v98)
    expect(structureOf(B_PLANTATION)!.cost).toEqual([20,0,0]);
    expect(structureOf(B_QUARRY)!.cost).toEqual([10,20,0]);
    expect(structureOf(B_COPPERMINE)!.cost).toEqual([20,20,0]);
    expect(structureOf(B_RESEARCH)!.cost).toEqual([20,40,5]);
    expect(structureOf(B_GUILD)!.cost).toEqual([50,75,0]);
    expect(structureOf(B_SMITHY)!.cost).toEqual([10,30,30]); expect(RISE[B_SMITHY]).toBe(0.15);
    expect(structureOf(B_NAVAL)).toBeUndefined();   // (removed in v130)
    expect(structureOf(B_HOSPITAL)!.cost).toEqual([30,75,0]); expect(RISE[B_HOSPITAL]).toBe(0.1);
    expect(structureOf(B_EMBASSY)!.cost).toEqual([15,50,0]);
    expect(STRUCTURES).toHaveLength(14);   // (the carpenters gone; the elite barracks since v101; the naval base gone in v130)
    expect(structureOf(B_ELITE)!.cost).toEqual([5,10,20]); expect(RISE[B_ELITE]).toBe(0.1);
  });

  it('takes the resources and places the building, but only if they are all there', () => {
    start(12345, 0);
    const q=freePlots()[0];
    me().stock=[3,2,4];
    expect(build(me(), q, B_BARRACKS)).toBe(false);   // one copper short
    expect(pType[q]).toBe(B_EMPTY);
    me().stock=[10,8,11];
    expect(build(me(), q, B_BARRACKS)).toBe(true);
    expect(pType[q]).toBe(B_BARRACKS);
    expect(me().stock).toEqual([7,6,6]);
    expect(me().barracks).toBe(1);
  });

  it('refuses plots that are taken, outside the kingdom, or under the castle', () => {
    start(12345, 0);
    const q=place(B_FARM);
    me().stock=[50,50,50];
    expect(plotProblem(me(), q)).toBeTruthy();
    expect(plotProblem(me(), me().capPlot)).toBeTruthy();
    const outside = Array.from({ length: NP }, (_, k) => k).find(k => pBuild[k] && owner[pCenter[k]]===0)!;
    expect(plotProblem(me(), outside)).toBe('Build on your own land');
    expect(build(me(), outside, B_FARM)).toBe(false);
  });

  it('places buildings through the command queue, as a player click does', () => {
    start(12345, 0);
    const q=freePlots()[0];
    me().stock=[10,4,0];
    queueCommand({ type: 'build', nation: 1, plot: q, kind: B_FARM });
    expect(pType[q]).toBe(B_EMPTY);   // nothing happens until the next tick
    tick();
    expect(pType[q]).toBe(B_FARM);
  });

  it('places four farms at once on a square of 2 by 2 plots: each dearer than the last, all or none', () => {
    start(12345, 0); expand(6);
    const blocks=freePlots().filter(q => blockPlots(q).every(k => k===q || freePlots().includes(k)) && q%PW<PW-1);
    expect(blocks.length).toBeGreaterThan(1);
    const q=blocks[0];
    // the price is that of four single farms placed one after the other
    me().stock=[500,500,500];
    const one=costFor(me(),structureOf(B_FARM)!), plan=blockPlan(me(),q,B_FARM);
    me().farms=0; let sum=[0,0,0]; for (let k=0;k<4;k++){ const c=costFor(me(),structureOf(B_FARM)!); sum=sum.map((v,g) => v+c[g]); me().farms++; } me().farms=0;
    expect(plan.cost).toEqual(sum); expect(plan.cost[0]).toBeGreaterThan(4*one[0]-1);
    expect(plan.problem).toBeNull();
    // too poor for four: nothing is built
    me().stock=[plan.cost[0]-1,plan.cost[1],plan.cost[2]];
    expect(blockPlan(me(),q,B_FARM).problem).toMatch(/Not enough/);
    expect(buildBlock(me(),q,B_FARM)).toBe(false);
    expect(blockPlots(q).every(k => pType[k]===B_EMPTY)).toBe(true);
    expect(me().farms).toBe(0);
    // with the means: four farms, the stock down by the price, the count up by four
    me().stock=[plan.cost[0],plan.cost[1],plan.cost[2]];
    queueCommand({ type: 'build', nation: 1, plot: q, kind: B_FARM, block: true }); tick();
    expect(blockPlots(q).every(k => pType[k]===B_FARM)).toBe(true);
    expect(me().farms).toBe(4);
    expect(me().stock).toEqual([0,0,0]);
    // and four towers the same way, on another block
    const q2=freePlots().find(k => blockPlots(k).every(j => !plotProblem(me(),j)) && k%PW<PW-1)!;
    me().stock=[500,500,500]; expect(buildBlock(me(),q2,B_TOWER)).toBe(false);   // (watchtowers are out of use for now)
    expect(me().towers).toBe(0);
    expect(buildBlock(me(),q2,B_MINTER)).toBe(false);   // (only farms and towers)
  });
  it('has no watchtowers: nobody may build one, by any way (since v166)', () => {
    expect(towerRule.on).toBe(false);
    me().stock=[500,500,500];
    let tried=0;
    for (let r=1;r<RG.n;r++) for (const q of fortSlots(r)) if (q>=0){ tried++; expect(towerProblem(me(),q)).toBe('Watchtowers are gone'); expect(buildTower(me(),q)).toBe(false); }
    const q=freePlots()[0]; expect(build(me(),q,B_TOWER)).toBe(false);
    queueCommand({ type: 'build', nation: 1, plot: q, kind: B_TOWER }); tick();
    expect(me().towers).toBe(0); expect(pType.includes(B_TOWER)).toBe(false);
    expect(tried).toBeGreaterThan(0);
  });

  it('only gets houses without asking (its villagers build them); everything else is built on purpose', () => {
    start(987654321, 0); expand(10); run(2000);
    const types = new Set<number>();
    for (let q=0;q<NP;q++) if (owner[pCenter[q]]===1) types.add(pType[q]);
    expect(types.has(B_HOUSE)).toBe(true);
    for (const t of types) expect([B_EMPTY, B_HOUSE, B_SITE, B_CASTLE, B_CPART, B_RUINS, B_WORKS]).toContain(t);   // (a house going up; a region's works, there from the start)
  });
});

describe('what the buildings do', () => {
  it('farms bring new humans 3% sooner each', () => {
    start(12345, 0); run(10*E);
    expect(W.humanSeq).toBe(10);   // (born: the last may have no house yet, and some may end up beggars)
    start(12345, 0); expand(3);
    const plots=freePlots();
    for (let k=0;k<4;k++) place(B_FARM, plots[k]);
    const before=mine().length, t0=W.tickN, p0=me().humanProg, rate=humanRate(me(),mine().length);   // (4 farms: 12% faster, and the share of beds nobody needs)
    expect(rate).toBeCloseTo(1.12+houseBonus(me(),mine().length),9);
    run(10*E);
    expect(Math.abs((mine().length-before) - (Math.floor((p0+10*E*rate)/E) - Math.floor(p0/E)))).toBeLessThanOrEqual(1);   // (houses finished meanwhile speed it up a little)
    expect(W.tickN-t0).toBe(10*E);
  });

  it('earns only tax on its people and its land, and coin minters add 5% to it', () => {
    start(12345, 0);
    me().humanProg=-1e9;   // nobody arrives, so there is nobody to pay tax
    const g0=me().gold; run(100);
    expect(me().gold-g0).toBeCloseTo(LAND_TAX*me().tiles*10, 6);   // no income but the land's: 10 seconds of it
    start(12345, 0); expand(3); run(10*E);   // (room for the minters beside the houses)
    const n=me(); n.humanProg=-1e9; run(10);   // (the counts settle: nobody new)
    expect(n.taxpayers).toBeGreaterThan(0);
    expect(n.income).toBeCloseTo(TAX_PER_VILLAGER*n.taxpayers+LAND_TAX*n.tiles, 9);
    place(B_MINTER, freeFor(B_MINTER)); place(B_MINTER, freeFor(B_MINTER)); tick();   // (2×1 plots each)
    expect(n.income).toBeCloseTo((TAX_PER_VILLAGER*n.taxpayers+LAND_TAX*n.tiles)*1.1, 9);
  });

  it('keeps its army of 5 waiting at the barracks; nobody is trained beyond its room', () => {
    start(12345, 0); expand(4);
    const b=place(B_BARRACKS);
    run(10*E); queueCommand({ type: 'soldiers', nation: 1, share: 0.6 }); run(600);
    const [bx, by]=frontOf(b), soldiers=mine().filter(h => h.kind===H_SOLDIER && !switching(h));
    expect(soldiers.length).toBe(5);
    run(100);
    const army=soldiers.filter(h => h.base>=0);
    expect(army).toHaveLength(5);
    for (const h of army) expect(Math.hypot(h.x-bx, h.y-by)).toBeLessThan(20);
    void doorOf;
  });

  it.skip('holds its fire at peace; at war it shoots enemy soldiers on its own land, 2 damage every 8 seconds, and not those outside (watchtowers are out of use for now)', () => {
    start(12345, 1); expand(3);
    W.nations[2].nextThink=1e9;   // the bot stays out of it
    const tower=place(B_TOWER), [tx, ty]=frontOf(tower), ox=(tower%PW)*8+4;
    const near=(want: (t: number) => boolean) => { let spot=-1, best=Infinity;
      for (let t=0;t<NT;t++){ if (!isLand[t] || !want(t)) continue; const d=Math.hypot((t%TW)*2+1-tx, ((t/TW)|0)*2+1-ty); if (d<best){ best=d; spot=t; } } return [spot, best]; };
    const [inside]=near(t => owner[t]===1 && Math.hypot((t%TW)*2+1-tx, ((t/TW)|0)*2+1-ty)>6), [outside, out]=near(t => !owner[t]);
    expect(out).toBeLessThan(26);
    const mk=(t: number): Human => { const h=makeHuman(W.nations[2], H_SOLDIER, (t%TW)*2+1, ((t/TW)|0)*2+1.5); h.sp=0; h.wait=1e9; W.humans.push(h); return h; };
    const soldier=mk(outside), raider=mk(outside);
    // they are the army of a barracks of the bot's, so they can be sent
    const bq=W.nations[2].plots.find(q => !placeProblem(W.nations[2],q,B_BARRACKS))!; W.nations[2].stock=[50,50,50]; build(W.nations[2],bq,B_BARRACKS);
    soldier.base=raider.base=bq; W.nations[2].soldierShare=1;
    const shots: { from: number; tick: number; x: number }[]=[];
    listen({ towerShot: (x0,_y0,x1) => { shots.push({ from:x0, tick:W.tickN, x:x1 }); } });
    run(100);
    expect(shots).toHaveLength(0);
    // the enemy is at war with us, with both in the field; one comes onto our land, the other stays outside
    W.contact[2*W.M+1]=W.contact[1*W.M+2]=1;   // (neighbours, for the purpose)
    raider.x=(inside%TW)*2+1; raider.y=((inside/TW)|0)*2+1.5; raider.hp=100;   // tough, so the castle's shots don't end the count
    run(340);
    const fromTower=shots.filter(s => s.from===ox);
    expect(fromTower.length).toBeGreaterThanOrEqual(3);
    for (let k=1;k<fromTower.length;k++) expect(fromTower[k].tick-fromTower[k-1].tick).toBe(80);   // once every 8 seconds
    expect(shots.every(s => s.x===raider.x)).toBe(true);           // nobody shoots past the border
    expect(soldier.hp).toBe(SOLDIER_HP[1]);
    expect(100-raider.hp).toBeGreaterThanOrEqual(2*shots.length-1e-6);   // 2 damage a shot (villagers with pitchforks may add some)
    listen({ towerShot: () => {} });
  });
});

describe('gold and strength', () => {
  it('starts every kingdom with gold, and counts its strength as military might alone: villagers nothing (since v102), militia 100, soldiers their hit points (100, 160 or 200 by tier, since v131)', () => {
    start(987654321, 9); run(1500);
    for (const n of W.nations.slice(1)){
      if (!n.alive) continue;
      const might=W.humans.filter(h => h.o===n.id && !h.beggar).reduce((k,h) => k+(h.kind===H_SOLDIER ? (h.militia ? STR_MILITIA : STR_SOLDIER[h.tier]) : STR_VILLAGER),0);
      expect(n.strength).toBe(might);
    }
    expect(STR_VILLAGER).toBe(0); expect(STR_MILITIA).toBe(100); expect(STR_SOLDIER).toEqual([0,100,160,200]);   // (since v131: a man's hit points)
    start(12345, 0);
    expect(me().gold).toBe(GOLD_START);
    me().tiles+=1000; me().gold+=5000; run(2);   // (land and gold are no strength)
    expect(me().strength).toBe(0);   // (no soldiers yet: no strength)
  });

  it('shows its income as villager tax, land tax, minters, and the soldiers\' and militia\'s pay', () => {
    start(12345, 0); expand(3); run(10*E);
    const n=me(); n.humanProg=-1e9;
    const [dx,dy]=doorOf(n);
    for (let i=0;i<9;i++){ const h=makeHuman(n,H_SOLDIER,dx,dy+2); h.militia=i<4; W.humans.push(h); }   // 5 trained soldiers and 4 militia
    place(B_MINTER, freeFor(B_MINTER)); run(3+5);   // (the counts catch up: heads are counted every 5 ticks)
    const p=incomeParts(n);
    expect(p.tax).toBeCloseTo(TAX_PER_VILLAGER*n.taxpayers, 9);
    expect(p.land).toBeCloseTo(LAND_TAX*n.tiles, 9);
    expect(p.boost).toBeCloseTo((p.tax+p.land)*MINTER_BONUS*n.minters, 9);
    expect(p.soldiers).toBeCloseTo((n.soldiers-n.militia)*WAGE_IDLE, 9);
    expect(n.soldiers).toBe(9);   // (all nine under arms: with no barracks the trained ones serve as militia, or are on their way back to work)
    expect(p.militia).toBe(0);   // (militia are paid only while called up)
    expect(n.income).toBeCloseTo(p.tax+p.land+p.boost-p.soldiers-p.militia, 9);
  });

  it('settles unclaimed land at 0.5 gold a tile, and gives back what it did not spend', () => {
    start(12345, 0);
    me().humanProg=-1e9;   // nobody arrives, so no tax comes in meanwhile
    const g0=me().gold, tiles0=me().tiles;
    queueCommand({ type: 'attack', nation: 1, tile: (() => { for (let i=0;i<NT;i++) if (!owner[i] && isLand[i] && [i-1,i+1,i-TW,i+TW].some(k => owner[k]===1)) return i; return -1; })(), ratio: 0.5 });
    let ticks=0; tick(); ticks++;
    while (W.attacks.some(A => !A.done)){ tick(); ticks++; }
    const gained=me().tiles-tiles0;
    expect(gained).toBeGreaterThan(100);
    const land=ticks*0.1*LAND_TAX*me().tiles;   // (the land tax paid meanwhile, on the most land it held)
    expect(g0 - me().gold).toBeGreaterThan(gained*GOLD_PER_TILE-land-1e-6);
    expect(g0 - me().gold).toBeLessThanOrEqual(gained*GOLD_PER_TILE+1e-6);
  });

  it('charges more for enemy land the stronger the defender is for its size, and more near its watchtowers', () => {
    start(987654321, 9); run(1200);
    const a=1;
    for (let t=0;t<NT;t++){
      const d=owner[t]; if (!d || d===a) continue;
      const c=tileCost(a,d,t);
      expect(c).toBeGreaterThanOrEqual(1);
      const D=W.nations[d], g=D.gold;
      D.strength+=D.tiles*4;                       // as if it were far stronger
      expect(tileCost(a,d,t)).toBeGreaterThan(c);
      D.strength-=D.tiles*4; D.gold=g;
      break;
    }
  });

  it('loses a quarter of its gold when its capital falls', () => {
    start(12345, 0);
    const g=me().gold;
    setOwner(me().capTile, 0);
    expect(me().gold).toBeCloseTo(g*0.75, 6);
  });
});
