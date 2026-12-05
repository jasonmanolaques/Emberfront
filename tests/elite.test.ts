// Elite units: unlocked by holding key provinces, trained in their own barracks (30 s a man), no armour, traits in battle.
import { describe, it, expect } from 'vitest';
import { NP, B_ELITE, B_BARRACKS, B_ARCHERY, GAME_SPEED } from '../src/core/constants';
import { botThink, eliteDue, eliteWant, levyCap, keyWorth } from '../src/sim/bots';
import type { Nation } from '../src/sim/state';
import { W, pType, pElite, owner } from '../src/sim/state';
import { settleProblem, settleRegion, touchesFree } from '../src/sim/territory';
import { newWorld, tick } from '../src/sim/sim';
import { RG, region, cedeRegion, occupyRegion, freeRegion } from '../src/sim/regions';
import { beginPick, claimRegion, endPick, picking } from '../src/sim/pick';
import { census } from '../src/sim/census';
import { build, placeProblem, structureOf, eliteStructure, costFor } from '../src/sim/buildings';
import { ELITES, regionsOf, unlocked, unlockedOf, ELITE_HP, ELITE_R_HP, ELITE_BLOW, ELITE_TRAIN_TICKS, T_HEAVY, T_SHIELD } from '../src/sim/elite';
import { maxHp, units } from '../src/sim/army';
import { blowOf, arrowOf } from '../src/sim/war';
import { H_SOLDIER } from '../src/sim/population';

const N = (i: number) => W.nations[i];
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const byName = (name: string) => { for (let r=1;r<RG.n;r++) if (RG.names[r]===name) return r; return 0; };

/** Europe: the player starts in `home` (a region by name), the bots wherever they choose, none of them thinking. */
function europe(home: string){
  newWorld(5,'europe-s'); beginPick('GR',3);
  const r=byName(home); expect(r).toBeGreaterThan(0);
  expect(claimRegion(1,r)).toBe(true);
  while (picking && picking.t<10) { picking.t++; }
  endPick();
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; }
  census();
}

describe('elite units', () => {
  it('are 33, each tied to provinces that are all on the Europe map; the Roman Legionaries to Perugia (Rome) and L\'Aquila', () => {
    newWorld(5,'europe-s');
    expect(ELITES.length-1).toBe(33);
    for (let e=1;e<ELITES.length;e++) expect(regionsOf(e).length).toBe(ELITES[e].regions.length);
    const all=ELITES.slice(1).flatMap(E => E.regions); expect(new Set(all).size).toBe(all.length);   // (no province serves two)
    expect(ELITES[3].name).toBe('Roman Legionaries'); expect(ELITES[3].regions).toEqual(['Perugia',"L'Aquila"]);
    expect(ELITES.filter(E => E.ranged).length).toBe(13);   // (and 20 melee)
  });

  it('unlock when every key province is held (owned, nobody occupying it); the barracks costs 10 wood, 10 stone, 20 copper (20, 10, 20 for ranged)', () => {
    europe('Peloponnisos');
    expect(unlocked(1,1)).toBe(false);   // (Hoplites: Central Greece too)
    const cg=byName('Central Greece'); cedeRegion(cg,1); census();
    expect(unlocked(1,1)).toBe(true); expect(unlockedOf(1)).toContain(1);
    occupyRegion(cg,2); expect(unlocked(1,1)).toBe(false); freeRegion(cg);
    expect(eliteStructure(1).cost).toEqual([10,10,20]);   // (since v107, doubled in v108)
    expect(eliteStructure(21).cost).toEqual([20,10,20]);
    void costFor;
  });

  it('train in their barracks, 30 s a villager; are stronger than heavy armour, and take none', () => {
    europe('Peloponnisos'); cedeRegion(byName('Central Greece'),1); census();
    const n=N(1); n.stock=[500,500,500]; n.gold=1e5;
    let q=0; while (q<NP && placeProblem(n,q,B_ELITE)) q++;
    expect(build(n,q,B_ELITE,'none',1)).toBe(true);
    expect(pType[q]).toBe(B_BARRACKS); expect(pElite[q]).toBe(1); expect(n.elites).toBe(1);
    expect(ELITE_TRAIN_TICKS).toBe(30*GAME_SPEED*10);
    n.soldierShare=1; census(); run(5);
    expect((units[1] ?? []).some(u => u.eliteCap===5)).toBe(true);
    let t=0; while (t<4000 && !W.humans.some(h => h.o===1 && h.elite===1)){ tick(); t++; }
    expect(t).toBeGreaterThan(ELITE_TRAIN_TICKS);   // (the walk there, then 30 s inside)
    const h=W.humans.find(h => h.o===1 && h.elite===1)!;
    expect(h.kind).toBe(H_SOLDIER); expect(h.tier).toBe(1);
    expect(maxHp(h)).toBe(ELITE_HP); expect(ELITE_HP).toBe(18);   // (a tier III's, since v102: the trait is the edge)
    expect(blowOf(h)).toBe(ELITE_BLOW); expect(ELITES[1].trait).toBe(T_HEAVY);
    expect(ELITE_R_HP).toBe(18); expect(arrowOf(h)).toBe(0.5);
    void T_SHIELD;
  });
});

describe('v129', () => {
  it('levy barracks cost half (3, 2, 5 and 5, 2, 5); an elite barracks stays the dear professional core', () => {
    newWorld(5,'europe-s');
    expect(structureOf(B_BARRACKS)!.cost).toEqual([3,2,5]);
    expect(structureOf(B_ARCHERY)!.cost).toEqual([5,2,5]);
    expect(eliteStructure(1).cost).toEqual([10,10,20]);
  });

  it('a bot builds an elite barracks it unlocks before any levy barracks; it wants more as it grows, and its levy grows with its manpower', () => {
    europe('Peloponnisos'); cedeRegion(byName('Central Greece'),1); census();
    const n=N(1); n.soldierShare=0.3; n.barracks=0;
    expect(eliteDue(n)).toBe(1);
    n.stock=[500,500,500]; n.gold=1e5; W.simTime+=60; n.nextThink=0; n.nextWar=1e9; botThink(n); census();
    expect(n.elites).toBe(1); expect(n.barracks).toBe(1);   // (the elite's, and no levy yet)
    expect(eliteDue(n)).toBe(eliteWant(n)>1 ? 1 : 0);   // (one is enough for a small kingdom; a bigger one wants another)
    const fake = (tiles: number, people: number) => ({ tiles, villagers: people, soldiers: 0 }) as Nation;
    expect(eliteWant(fake(500,0))).toBe(1); expect(eliteWant(fake(1600,0))).toBe(3); expect(eliteWant(fake(9000,0))).toBe(3);
    expect(levyCap(fake(4000,20))).toBe(1); expect(levyCap(fake(4000,140))).toBe(5); expect(levyCap(fake(400,140))).toBe(3);
  });

  it('key provinces draw a bot\'s settling: twice another, three times the one that would unlock its elite', () => {
    europe('Peloponnisos');
    expect(keyWorth(1,byName('Central Greece'))).toBe(3);
    expect(keyWorth(1,byName('Perugia'))).toBe(2);
    let plain=1; while (plain<RG.n && ELITES.some(E => E.regions.includes(RG.names[plain]))) plain++;
    expect(keyWorth(1,plain)).toBe(1);
  });
});

describe('islands', () => {
  it('beside a province of yours over the water are settled by boat: it sails, lands on the shore, and only then the border spreads', () => {
    europe('Peloponnisos');
    const crete=byName('Crete'), n=N(1);
    expect(touchesFree(1,crete)).toBe(false);
    expect(settleProblem(1,crete)).toBeNull();   // (across the sea from the Peloponnese)
    n.gold=2000;
    expect(settleRegion(1,crete,1000)).toBe(true);
    expect(W.boats.length).toBe(1);
    const owned=() => { let k=0; for (let i=RG.start[crete];i<RG.start[crete+1];i++) if (owner[RG.tiles[i]]===1) k++; return k; };
    expect(owned()).toBe(0);
    let t=0; while (W.boats.length && t<6000){ tick(); t++; }
    expect(W.boats.length).toBe(0); expect(t).toBeGreaterThan(20);   // (it took a while to get there)
    expect(owned()).toBeGreaterThan(0);
    run(600);
    expect(owned()).toBeGreaterThan(RG.land[crete]*0.5);   // (spreading over the island from the landing)
    let off=0; for (let t2=0;t2<owner.length;t2++) if (owner[t2]===1 && region[t2]!==crete && region[t2]!==byName('Peloponnisos')) off++;
    expect(off).toBe(0);   // (and nowhere else)
  });
});
