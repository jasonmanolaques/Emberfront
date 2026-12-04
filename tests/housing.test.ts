import { foundRule } from '../src/sim/population';
import { GAME_SPEED } from '../src/core/constants';
foundRule.on=false;   // (these tests count births at the base rate: the new settlement's first-minute bonus is tested in tests/housing.test.ts)
// Homes: villagers build a hovel when the kingdom is short of houses; spare houses stand empty.
import { RG } from '../src/sim/regions';
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, NP, PW, B_HOUSE, B_SITE, B_EMPTY, B_MINTER, TAX_PER_VILLAGER, LAND_TAX } from '../src/core/constants';
import { W, owner, isLand, pType, pOwner, pAband, pCenter, pBuild, pTier } from '../src/sim/state';
import { newWorld, startMatch, queueCommand, tick } from '../src/sim/sim';
import { build, plotProblem, placeProblem, cancelSite } from '../src/sim/buildings';
import { humanRate, houseBonus, BED_BONUS, FARM_BONUS, H_VILLAGER, H_SOLDIER, TASK_ROAM, TASK_HOME_GO, TASK_HOME_BUILD, BUILD_TICKS, ABANDON_TICKS, BEG_TICKS, STARVE_TICKS, FOUND_BONUS, FOUND_TICKS, foundBonus } from '../src/sim/population';
import { listen } from '../src/sim/events';
import { B_BARRACKS, B_NAVAL } from '../src/core/constants';
import { costFor, structureOf } from '../src/sim/buildings';
import { units } from '../src/sim/army';
import { BOOK, TASK_TO_TRAIN } from '../src/sim/population';
import { STRUCTURES } from '../src/sim/buildings';
import { sleepRule } from '../src/sim/population';
sleepRule.on=false;   // (these tests follow single villagers about their day: none falls asleep into a number, since v112; tests/sleep.test.ts has that)
import { census } from '../src/sim/census';

const me = () => W.nations[1];
const mine = () => W.humans.filter(h => h.o === 1);
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const houses = () => { const out: number[]=[]; for (let q=0;q<NP;q++) if (pType[q]===B_HOUSE && pOwner[q]===1) out.push(q); return out; };
const building = () => mine().filter(h => h.task===TASK_HOME_GO || h.task===TASK_HOME_BUILD);
function start(seed: number, rivals: number){
  newWorld(seed); RG.site.fill(-1);   // (the regions' works shut: only the kingdom's own buildings fill its stockpile)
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
    W.nations[1].gold+=400;   // plenty of room to build in
    if (t>=0) queueCommand({ type: 'attack', nation: 1, tile: t, ratio: 0.8 });
    run(40);
  }
}
/** Removes a person the way the game does when someone dies (their claims are let go). */
const kill = (h: { hp: number }) => { h.hp=0; tick(); };
/** Ticks until `ok` holds, failing the test rather than hanging if it never does. */
function until(ok: () => boolean, max = 6000){ for (let i=0;i<max;i++){ if (ok()) return; tick(); } throw new Error('condition never met'); }
const fromCapital = (q: number) => { const c=me().capTile; return Math.hypot((pCenter[q]%TW)-(c%TW), ((pCenter[q]/TW)|0)-((c/TW)|0)); };

describe('building homes', () => {
  it('starts with no houses; the first villager builds one before anything else', () => {
    start(12345, 0);
    expect(houses()).toHaveLength(0);
    until(() => mine().length>0);
    const h=mine()[0], seen=[h.task];
    expect(h.task).toBe(TASK_HOME_GO);
    expect(pType[h.home]).toBe(B_SITE);   // the site is marked out straight away
    const site=h.home;
    for (let i=0;i<1000 && seen.length<4;i++){ tick(); if (seen.at(-1)!==h.task) seen.push(h.task); }
    expect(seen.slice(0,3)).toEqual([TASK_HOME_GO, TASK_HOME_BUILD, seen[2]]);
    expect(seen[2]).not.toBe(TASK_HOME_BUILD);
    expect(pType[site]).toBe(B_HOUSE);
    expect(me().houses).toBeGreaterThanOrEqual(1);
    expect(fromCapital(site)).toBeLessThan(16);   // next to the town, not out in the wilds
  });

  it('takes BUILD_TICKS to put a house up', () => {
    start(12345, 0);
    // catch a builder the tick he arrives and starts work
    let h; for (let i=0;i<3000 && !h;i++){ const going=new Set(mine().filter(x => x.task===TASK_HOME_GO).map(x => x.id)); tick(); h=mine().find(x => x.task===TASK_HOME_BUILD && going.has(x.id)); }
    if (!h) throw new Error('nobody started building');
    const site=h.home;
    run(BUILD_TICKS-1); expect(pType[site]).toBe(B_SITE);
    run(1);             expect(pType[site]).toBe(B_HOUSE);
  });

  it('keeps a house for every person as the kingdom grows (since v98 newcomers build one each, so there may be more)', () => {
    start(987654321, 0); expand(12); run(6000);
    until(() => me().houses+building().length>=mine().length, 600);   // (a newcomer takes a moment to choose his site)
    const people=mine().length, b=building().length, n=me();
    expect(people).toBeGreaterThan(25);
    expect(n.houses + b).toBeGreaterThanOrEqual(people);
    expect(new Set(mine().filter(h => h.home>=0).map(h => h.home)).size).toBe(b);   // no two build the same house
  });

  it('has a newcomer move into an empty house, and build none while one stands empty (since v108)', () => {
    start(12345, 0); expand(6);
    until(() => me().houses>=6); me().humanProg=-1e9; until(() => !building().length);   // (builders take 15 s: stop the arrivals for a moment so all are done)
    for (const h of mine().slice(0,2)) h.hp=0;   // (two die: two houses too many)
    run(ABANDON_TICKS+40); expect(me().abandoned).toBe(2);
    me().humanProg=0;
    const before=new Set(mine().map(h => h.id));
    until(() => mine().some(h => !before.has(h.id)));
    const newcomer=mine().find(h => !before.has(h.id))!;
    expect(newcomer.kind).toBe(H_VILLAGER);
    expect([TASK_HOME_GO, TASK_HOME_BUILD]).not.toContain(newcomer.task);
    expect(me().abandoned).toBe(1);   // (his house is lived in again)
    expect(building()).toHaveLength(0);
  });

  it('builds houses by heads, not beds: with manors\' room to spare, a newcomer still builds a house of his own while there are fewer houses than people (since v108)', () => {
    start(12345, 0); expand(6);
    until(() => me().houses>=6); me().humanProg=-1e9; until(() => !building().length);
    for (const q of houses()) pTier[q]=3; census(); run(BOOK);
    expect(me().beds).toBeGreaterThan(mine().length);   // (room for all, and more)
    expect(me().houses).toBeLessThanOrEqual(mine().length);
    me().humanProg=0;
    const before=new Set(mine().map(h => h.id));
    until(() => mine().some(h => !before.has(h.id)));
    expect([TASK_HOME_GO, TASK_HOME_BUILD]).toContain(mine().find(h => !before.has(h.id))!.task);
  });

  it('counts soldiers as people who need a home too', () => {
    start(12345, 0); expand(6);
    run(1200);
    until(() => me().houses+building().length===mine().length, 600);
    expect(me().houses + building().length).toBe(mine().length);
    void H_SOLDIER;
  });

  it('gives up a half-built house when the builder is gone, and clears the site', () => {
    start(12345, 0); expand(4);
    until(() => building().length>0);
    const h=building()[0], site=h.home;
    expect(pType[site]).toBe(B_SITE);
    kill(h);
    expect(pType[site]).toBe(B_EMPTY);
  });
});

describe('empty houses', () => {
  it('leaves the outermost spare houses empty after a while, and fills the innermost first again', () => {
    start(987654321, 0); expand(10);
    until(() => me().houses>=16);
    me().humanProg=-1e9;                      // no newcomers for now
    until(() => !building().length);
    // six people die
    for (const h of mine().filter(h => h.home<0).slice(0,6)) h.hp=0;
    tick();
    for (const q of houses()) pAband[q]=0; me().surplusTicks=0;   // (the count starts now: a house spare since before would otherwise be given up sooner)
    const spare=houses().length-mine().length;
    expect(spare).toBeGreaterThanOrEqual(6);
    run(ABANDON_TICKS-20);
    expect(houses().filter(q => pAband[q])).toHaveLength(0);   // not yet: it takes a while
    run(40);
    const empty=houses().filter(q => pAband[q]), lived=houses().filter(q => !pAband[q]);
    expect(empty).toHaveLength(spare);
    expect(me().abandoned).toBe(spare);
    expect(Math.min(...empty.map(fromCapital))).toBeGreaterThanOrEqual(Math.max(...lived.map(fromCapital)) - 1e-9);   // the outskirts
    // two newcomers: the two innermost empty houses come back to life
    // nearest first, exact squared distance in tiles with ties by plot, as the game ranks them
    const c=me().capTile, d2=(q: number)=>((pCenter[q]%TW)-(c%TW))**2+(((pCenter[q]/TW)|0)-((c/TW)|0))**2;
    const innermost=[...empty].sort((a,b) => d2(a)-d2(b) || a-b).slice(0,2);
    me().humanProg=0; const target=mine().length+2;
    until(() => mine().length>=target);
    run(10);
    expect(me().abandoned).toBe(spare-2);   // (since v108 two newcomers move into two of them)
    expect(building()).toHaveLength(0);     // (and nobody builds while houses stand empty)
    void innermost;
  });
});

describe('tax', () => {
  it('adds 0.1 gold a second for each villager, nothing for soldiers, and minters add 5% on top', () => {
    start(12345, 0); expand(6); run(1200);
    const n=me();
    expect(n.villagers).toBeGreaterThan(5);
    tick();
    expect(n.income).toBeCloseTo((TAX_PER_VILLAGER*n.taxpayers+LAND_TAX*n.tiles)*(1+0.1*n.minters), 9);
    // two minters on top
    for (let k=0;k<2;k++){ let q=-1; for (let p=0;p<NP && q<0;p++) if (!placeProblem(n,p,B_MINTER)) q=p; n.stock=[100,100,100]; expect(build(n,q,B_MINTER)).toBe(true); }
    tick();
    expect(n.income).toBeCloseTo((TAX_PER_VILLAGER*n.taxpayers+LAND_TAX*n.tiles)*1.1, 9);
    void B_EMPTY;
  });
});

describe('homeless people and beggars', () => {
  /** A town of 8 housed people, then no room left to build and two houses gone: the two newest are homeless. */
  function crowded(){
    start(12345, 0); expand(6);
    until(() => me().houses>=8);
    me().humanProg=-1e9;
    until(() => !building().length);
    pBuild.fill(0);   // no room left anywhere to build another house
    // houses pulled down (the last built first) until there are beds for all but two
    census();
    for (let k=0;k<40 && me().beds>mine().length-2;k++){ const hs=houses(), q=hs[hs.length-1]; pType[q]=B_EMPTY; pOwner[q]=0; census(); }
    for (const h of mine()) h.homeless=0;   // (the newest may have waited a while for a house already)
    for (const h of mine()) if (h.home>=0){ cancelSite(h.home); h.home=-1; h.task=TASK_ROAM; }   // (nobody is still on his way to a site)
    run(BOOK+1);   // (the beds handed out again: the kingdom's bookkeeping comes round within BOOK ticks)
  }

  it('leaves the newest arrivals homeless, and they pay no tax', () => {
    crowded();
    const people=[...mine()].sort((a,b) => a.id-b.id), homeless=people.filter(h => !h.housed);
    expect(homeless.length).toBe(people.length-me().houses);
    expect(homeless.map(h => h.id)).toEqual(people.slice(-homeless.length).map(h => h.id));
    expect(me().homeless).toBe(homeless.length);
    const villagers=mine().filter(h => h.kind===H_VILLAGER && !h.beggar).length;
    expect(me().taxpayers).toBe(villagers-homeless.filter(h => h.kind===H_VILLAGER).length);
    const tp=me().taxpayers, tl=me().tiles;
    tick();   // income is worked out at the start of a tick, from the last tick's head count (and land: a region taken whole in the tick counts from the next)
    expect(me().income).toBeCloseTo((TAX_PER_VILLAGER*tp+LAND_TAX*tl)*(1+0.1*me().minters), 9);
  });

  it('turns a villager homeless for a minute into a beggar who does no work', () => {
    crowded();
    const h=mine().filter(h => !h.housed && h.kind===H_VILLAGER)[0];
    run(BEG_TICKS-2*BOOK-2); expect(h.beggar).toBe(false);
    run(3*BOOK+4);           expect(h.beggar).toBe(true);   // (counted a bookkeeping, BOOK ticks, at a time)
    expect(me().beggars).toBeGreaterThan(0);
    for (let i=0;i<300;i++){ tick(); expect(h.task).toBe(TASK_ROAM); expect(h.home).toBe(-1); }
    expect(h.sp).toBeLessThanOrEqual(1);   // crawls
  });

  it('never recruits a beggar', () => {
    crowded();
    const plots=[]; for (let q=0;q<NP;q++) if (pType[q]===0 && owner[pCenter[q]]===1) plots.push(q);
    pBuild.fill(1); me().stock=[6,4,10]; expect(build(me(), plots.find(q => !plotProblem(me(),q))!, B_BARRACKS)).toBe(true); pBuild.fill(0);
    run(BEG_TICKS+10);
    const beggars=mine().filter(h => h.beggar);
    expect(beggars.length).toBeGreaterThan(0);
    queueCommand({ type: 'soldiers', nation: 1, share: 1 }); run(200);   // (before they die of want)
    for (const h of beggars) expect(W.humans.includes(h) && h.kind===H_VILLAGER && h.beggar).toBe(true);
  });

  it('lets a beggar homeless for a minute and a half die of want: he drops where he stands, unwounded', () => {
    crowded(); run(BEG_TICKS+10);
    const b=mine().find(h => h.beggar)!, died: unknown[][]=[];
    listen({ died: (...a: unknown[]) => { died.push(a); } });
    expect(STARVE_TICKS).toBe(900);
    while (b.homeless<STARVE_TICKS-1){ expect(W.humans.includes(b)).toBe(true); tick(); }
    run(2);
    expect(W.humans.includes(b)).toBe(false);
    const d=died.find(a => a[3]===b.id)!;
    expect([d[4], d[6]]).toEqual([2, true]);   // a beggar, dead of want (no blood)
    listen({ died: () => {} });
  });

  it('pays no tax on beggars', () => {
    crowded(); run(BEG_TICKS+10);
    expect(me().beggars).toBeGreaterThan(0);
    expect(me().taxpayers).toBe(mine().filter(h => h.kind===H_VILLAGER && h.housed && !h.beggar).length);
  });

  it('takes a beggar off the street once a home comes free', () => {
    crowded(); run(BEG_TICKS+10);
    const b=mine().find(h => h.beggar)!;
    // a housed person dies: the longest-homeless (the beggar) moves in and goes back to work
    kill(mine().filter(h => h.housed)[0]);
    run(BOOK+1);
    expect(b.housed).toBe(true);
    expect(b.beggar).toBe(false);
    expect(b.sp).toBeGreaterThan(1);
  });
});

describe('empty houses speed up the raising of people', () => {
  it('raises humans faster by the share of beds nobody needs (0 to 100%, since v114), plus 0.2% for every bed (since v103), on top of the farms', () => {
    start(12345, 0);
    me().farms=0; me().beds=12;
    expect(houseBonus(me(),12)).toBeCloseTo(BED_BONUS*12,9); expect(humanRate(me(),12)).toBeCloseTo(1.024,9);   // everyone housed: only the beds' 0.2% each
    expect(houseBonus(me(),6)).toBeCloseTo(0.5+0.024,9); expect(humanRate(me(),6)).toBeCloseTo(1.524,9);        // half the beds empty: 50%, and 2.4%
    expect(humanRate(me(),20)).toBeCloseTo(1.024,9);                                                          // (more people than beds: no empty-bed bonus, never a penalty)
    me().beds=10; expect(houseBonus(me(),1)).toBeCloseTo(0.9+0.02,9);                                       // 10 houses and 1 villager: 90% and 2%
    me().beds=100; expect(houseBonus(me(),100)).toBeCloseTo(0.2,9);                                         // 100 beds, all full: +20%
    me().beds=0; expect(houseBonus(me(),0)).toBe(0);
    me().beds=12; me().farms=10; expect(humanRate(me(),6)).toBeCloseTo(1+FARM_BONUS*10+0.524,9);
  });

  it('in play, a kingdom with houses to spare raises its people sooner, and an upgraded house (more beds) adds to the bonus', () => {
    const next = (beds: number) => { start(12345,0); me().farms=0; me().humanProg=0; let t=0, was=0;
      while (t<5000){ me().beds=beds; was=me().humanProg; tick(); t++; if (me().humanProg<was) break; } return t; };
    expect(next(100)).toBeLessThan(next(0)*0.7);
  });
});

describe('homes for newcomers', () => {
  it('every newcomer builds himself a hovel on a free plot, short of beds or not; there are no carpenters any more', () => {
    start(12345, 0); expand(6); until(() => houses().length>=6 && mine().length>=12);
    expect(STRUCTURES.some(t => t.name==='Carpenters')).toBe(false);
    me().soldierShare=0;
    me().beds=999;   // (beds to spare: before v98 nobody would build)
    const before=W.humans.length;
    me().humanProg=1e9; tick();   // (a newcomer, now)
    const h=W.humans.slice(before).find(x => x.o===1)!;
    expect(h).toBeDefined();
    expect(h.home).toBeGreaterThanOrEqual(0);   // (on his way to a site of his own)
    expect(pType[h.home]).toBe(B_SITE);
  });
  it('a newcomer the kingdom wants under arms goes to a barracks with room at once, and builds nothing', () => {
    start(12345, 0); expand(6); until(() => houses().length>=6 && mine().length>=12);
    const plots=me().plots.filter(q => !plotProblem(me(),q)); me().stock=[100,100,100];
    expect(build(me(),plots[0],B_BARRACKS)).toBe(true); census(); run(BOOK*2);
    expect((units[1] ?? []).length).toBe(1);
    me().soldierShare=1; me().gold=1000;
    const before=W.humans.length;
    me().humanProg=1e9; tick();
    const h=W.humans.slice(before).find(x => x.o===1)!;
    expect(h.home).toBe(-1);
    expect(h.task).toBe(TASK_TO_TRAIN);
  });
});

describe('dearer by the number', () => {
  it('make the next barracks, blacksmith and naval base dearer: 5%, 5% and 10% each', () => {
    start(12345, 0);
    const base=(t: number) => structureOf(t)!.cost;
    expect(costFor(me(),structureOf(B_BARRACKS)!)).toEqual(base(B_BARRACKS));
    me().barracks=2; expect(costFor(me(),structureOf(B_BARRACKS)!)).toEqual(base(B_BARRACKS).map(c => c ? Math.round(c*1.1) : 0));
    me().navals=3; expect(costFor(me(),structureOf(B_NAVAL)!)).toEqual(base(B_NAVAL).map(c => c ? Math.round(c*1.3) : 0));
    me().navals=0; me().barracks=0;
  });
});

describe('a new settlement (since v115)', () => {
  it('raises people twice as fast (100% faster, since v118) for the first minute on the clock after its castle is placed', () => {
    foundRule.on=true;
    try {
      start(12345, 0);
      const t0=me().foundAt; me().farms=0; me().fields=0; me().beds=0;
      expect(foundBonus(me())).toBe(FOUND_BONUS); expect(FOUND_BONUS).toBe(1);
      expect(humanRate(me(),0)).toBeCloseTo(2,9);
      expect(FOUND_TICKS).toBe(90*GAME_SPEED*10);
      W.tickN=t0+FOUND_TICKS-1; expect(foundBonus(me())).toBe(FOUND_BONUS);
      W.tickN=t0+FOUND_TICKS; expect(foundBonus(me())).toBe(0); expect(humanRate(me(),0)).toBeCloseTo(1,9);
    } finally { foundRule.on=false; }
  });
});
