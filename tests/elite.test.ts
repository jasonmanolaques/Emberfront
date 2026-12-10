// Elite units: unlocked by holding key provinces, trained in their own barracks (30 s a man), no armour, traits in battle.
import { describe, it, expect } from 'vitest';
import { NP, B_ELITE, B_BARRACKS, B_ARCHERY, GAME_SPEED, TW } from '../src/core/constants';
import { botThink, eliteDue, eliteWant, levyCap, keyWorth } from '../src/sim/bots';
import type { Nation } from '../src/sim/state';
import { W, pType, pElite, pOwner, pCenter, owner } from '../src/sim/state';
import { settleProblem, settleRegion, touchesFree } from '../src/sim/territory';
import { newWorld, tick, incomeParts, grossIncome, FOUND_TAX, FOUND_LAND } from '../src/sim/sim';
import { FOUND_TICKS } from '../src/sim/population';
import { LAND_TAX } from '../src/core/constants';
import { RG, region, cedeRegion, occupyRegion, freeRegion } from '../src/sim/regions';
import { beginPick, claimRegion, endPick, picking } from '../src/sim/pick';
import { census } from '../src/sim/census';
import { build, placeProblem, structureOf, eliteStructure, costFor } from '../src/sim/buildings';
import { ELITES, regionsOf, unlocked, unlockedOf, ELITE_TRAIN_TICKS, T_HEAVY, T_SHIELD, MAP_KEYS } from '../src/sim/elite';
import { artGaps, artKeys } from '../src/render/hires';
import { maxHp, units } from '../src/sim/army';
import { blowOf, arrowOf, meleeMul, arrowMul, fastPace, wageOf, lineOf, LINE_SPEAR, LINE_PIKE, LINE_ARCHER, HIT_CHANCE } from '../src/sim/war';
import { T_FURY, T_SKIRMISH, T_VOLLEY, T_PIERCE, T_ALLROUND, T_LOYAL, T_FAST, T_PIKE, TRAIT_INFO } from '../src/sim/elite';
import type { Human, Army } from '../src/sim/state';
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
  it('are 33 on Europe, each tied to provinces that are all on the Europe map; the Roman Legionaries to Umbria and L\'Aquila', () => {
    newWorld(5,'europe-s');
    expect(ELITES.length-1).toBe(112);
    for (let e=1;e<=33;e++) expect(regionsOf(e).length).toBe(ELITES[e].regions.length);
    for (let e=34;e<ELITES.length;e++){ expect(ELITES[e].regions).toEqual([]); expect(regionsOf(e)).toEqual([]); }   // (the small maps' own: since v174)
    const all=ELITES.slice(1).flatMap(E => E.regions); expect(new Set(all).size).toBe(all.length);   // (no province serves two)
    expect(ELITES[3].name).toBe('Roman Legionaries'); expect(ELITES[3].regions).toEqual(['Umbria',"L'Aquila"]);
    expect(ELITES.slice(1,34).filter(E => E.ranged).length).toBe(13);   // (and 20 melee)
  });

  it('on the 1v1 maps are at least 10, on the 2v2 maps at least 18, on Russia as many as on Europe, each from provinces of its own on that map (since v174)', () => {
    for (const [m,least] of [['britain',10],['france',10],['balkan',18],['italy',18],['japan',18],['russia',33]] as [string,number][]){
      newWorld(5,m);
      const here=Object.keys(MAP_KEYS[m]);
      expect(here.length).toBeGreaterThanOrEqual(least);
      for (const name of here){ const e=ELITES.findIndex(E => E.name===name); expect(e,name).toBeGreaterThan(0); expect(regionsOf(e).length,name).toBe(MAP_KEYS[m][name].length); }
      const live=ELITES.slice(1).filter(E => regionsOf(E.id).length);
      expect(live.map(E => E.name).sort()).toEqual([...here].sort());   // (only the map's own: none of Europe's by chance)
      const used=live.flatMap(E => regionsOf(E.id)); expect(new Set(used).size).toBe(used.length);   // (no province serves two)
      expect(live.some(E => E.ranged) && live.some(E => !E.ranged)).toBe(true);
    }
    newWorld(5,'britain'); expect(regionsOf(ELITES.findIndex(E => E.name==='Highlanders')).map(r => RG.names[r])).toEqual(['Inverness','Lochaber']);
    newWorld(5,'italy'); expect(regionsOf(1).map(r => RG.names[r])).toEqual(['Catania','Agrigento']);   // (the Hoplites of Magna Graecia)
    newWorld(5,'japan'); expect(unlockedOf(1)).toEqual([]);
    newWorld(5,'russia'); expect(Object.keys(MAP_KEYS.russia).length).toBe(33);   // (as many as Europe's: since v176)
    for (const name of ['Hakkapeliitta','Zaporozhian Cossacks','Magyar Horse Archers','Caroleans','Mamluks','Immortals','Cataphracts'])
      expect(MAP_KEYS.russia[name],name).toBeUndefined();   // (none from the lands that are waste on this map: since v178)
    expect(ELITES.filter(E => MAP_KEYS.russia[E.name]).filter(E => E.ranged).length).toBe(13);   // (20 melee, 13 ranged, as on Europe)
    { const xs=ELITES.slice(1).filter(E => regionsOf(E.id).length).map(E => RG.flag[regionsOf(E.id)[0]]%TW), w=TW/4, bands=[0,0,0,0];
      for (const x of xs) bands[Math.min(3,(x/w)|0)]++;
      for (const b of bands) expect(b).toBeGreaterThanOrEqual(4); }   // (spread from the Baltic to the Bering Sea, each quarter of the map with some)
    for (const k of Object.values(MAP_KEYS)) for (const name of Object.keys(k)) expect(ELITES.some(E => E.name===name),name).toBe(true);
    const anywhere=ELITES.slice(1).filter(E => !E.regions.length && !Object.values(MAP_KEYS).some(k => k[E.name]));
    expect(anywhere).toEqual([]);   // (every elite is had somewhere)
  });

  it('each has a figure in finer detail, its every colour in its palette', () => {
    expect(artGaps()).toEqual([]);
    for (let e=1;e<ELITES.length;e++) expect(artKeys(),ELITES[e].name).toContain(String(e));
  });

  it('unlock when every key province is held (owned, nobody occupying it); the barracks costs 5 wood, 10 stone, 20 copper (10, 5, 20 for ranged)', () => {
    europe('Peloponnese');
    expect(unlocked(1,1)).toBe(false);   // (Hoplites: Central Greece too)
    const cg=byName('Central Greece'); cedeRegion(cg,1); census();
    expect(unlocked(1,1)).toBe(true); expect(unlockedOf(1)).toContain(1);
    occupyRegion(cg,2); expect(unlocked(1,1)).toBe(false); freeRegion(cg);
    expect(eliteStructure(1).cost).toEqual([5,10,20]);   // (since v130)
    expect(eliteStructure(21).cost).toEqual([10,5,20]);
    void costFor;
  });

  it('train in their barracks, 30 s a villager; are stronger than heavy armour, and take none', () => {
    europe('Peloponnese'); cedeRegion(byName('Central Greece'),1); census();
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
    expect(maxHp(h)).toBe(200); expect(blowOf(h)).toBe(20); expect(ELITES[1].trait).toBe(T_HEAVY);   // (Hoplites: since v131 each elite has its own)
    expect(arrowOf(h)).toBe(0);
    void T_SHIELD;
  });
});

describe('v140', () => {
  it('an elite barracks goes on training after its key provinces are lost; only new ones need them held', () => {
    europe('Peloponnese'); const cg=byName('Central Greece'); cedeRegion(cg,1); census();
    const n=N(1); n.stock=[500,500,500]; n.gold=1e5;
    let q=0; while (q<NP && (placeProblem(n,q,B_ELITE) || region[pCenter[q]]===cg)) q++;   // (one in Peloponnisos, which is kept)
    expect(build(n,q,B_ELITE,'none',1)).toBe(true);
    cedeRegion(cg,2); census();
    expect(unlocked(1,1)).toBe(false);
    let q2=q+1; while (q2<NP && placeProblem(n,q2,B_ELITE)) q2++;
    expect(build(n,q2,B_ELITE,'none',1)).toBe(false);   // (no new one)
    n.soldierShare=1; census();
    let t=0; while (t<4000 && !W.humans.some(h => h.o===1 && h.elite===1)){ tick(); t++; }
    expect(W.humans.some(h => h.o===1 && h.elite===1)).toBe(true);   // (but the one standing trains on)
    expect(pElite[q]).toBe(1); expect(pOwner[q]).toBe(1);
  });
});

describe('v141', () => {
  it('recruits fill the elite barracks before the ordinary ones', () => {
    europe('Peloponnese'); cedeRegion(byName('Central Greece'),1); census();
    const n=N(1); n.stock=[500,500,500]; n.gold=1e5;
    let q=0; while (q<NP && placeProblem(n,q,B_BARRACKS)) q++;
    expect(build(n,q,B_BARRACKS,'none')).toBe(true);   // (the ordinary one first, nearest the castle)
    let e=q+1; while (e<NP && placeProblem(n,e,B_ELITE)) e++;
    expect(build(n,e,B_ELITE,'none',1)).toBe(true);
    census(); let w=0; while (w<3000 && W.humans.filter(h => h.o===1).length<20){ tick(); w++; }
    const people=W.humans.filter(h => h.o===1).length+n.sleepers; expect(people).toBeGreaterThanOrEqual(20);
    n.soldierShare=2.4/people; census();   // (two or three recruits: fewer than the elite barracks' five places)
    let t=0; while (t<4000 && !W.humans.some(h => h.o===1 && h.elite===1)){ tick(); t++; }
    const sol=W.humans.filter(h => h.o===1 && h.kind===H_SOLDIER && !h.militia);
    expect(sol.length).toBeGreaterThan(0);
    expect(sol.every(h => h.elite===1)).toBe(true);   // (none went to the ordinary barracks while the elite one had room)
  });

  it('the founding bonus is its own income line: +100% on the villagers\' tax and +200% on the land tax', () => {
    europe('Peloponnese'); const n=N(1);
    n.foundAt=W.tickN; const p=incomeParts(n);
    expect(p.land).toBeCloseTo(LAND_TAX*n.tiles,9);
    expect(p.found).toBeCloseTo(p.tax*FOUND_TAX+p.land*FOUND_LAND,9);
    expect(FOUND_LAND).toBe(2);
    expect(grossIncome(n)).toBeCloseTo(p.tax+p.land+p.found+p.boost-p.draft,9);
    n.foundAt=W.tickN-FOUND_TICKS; expect(incomeParts(n).found).toBe(0);
  });
});

describe('v129', () => {
  it('levy barracks cost half (3, 2, 5 and 5, 2, 5); an elite barracks is the dear professional core', () => {
    newWorld(5,'europe-s');
    expect(structureOf(B_BARRACKS)!.cost).toEqual([3,2,5]);
    expect(structureOf(B_ARCHERY)!.cost).toEqual([5,2,5]);
    expect(eliteStructure(1).cost).toEqual([5,10,20]);
  });

  it('a bot builds an elite barracks it unlocks before any levy barracks; it wants more as it grows, and its levy grows with its manpower', () => {
    europe('Peloponnese'); cedeRegion(byName('Central Greece'),1); census();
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
    europe('Peloponnese');
    expect(keyWorth(1,byName('Central Greece'))).toBe(3);
    expect(keyWorth(1,byName('Umbria'))).toBe(2);
    let plain=1; while (plain<RG.n && ELITES.some(E => E.regions.includes(RG.names[plain]))) plain++;
    expect(keyWorth(1,plain)).toBe(1);
  });
});

describe('v131', () => {
  const by = (name: string) => ELITES.findIndex(E => E.name===name);
  const fake = (o: Partial<Human>) => ({ kind:1, militia:false, arch:false, elite:0, tier:1, pad:false, hp:100, ...o }) as Human;
  const el = (name: string, hp?: number) => { const e=by(name); return fake({ elite:e, arch:ELITES[e].ranged, hp: hp ?? ELITES[e].hp }); };

  it('every elite has its own hit points, blow and missile damage, and the new traits', () => {
    expect([ELITES[by('Hoplites')].hp, ELITES[by('Hoplites')].blow]).toEqual([200,20]);
    expect([ELITES[by('Teutonic Knights')].hp, ELITES[by('Berserkers')].blow]).toEqual([220,27]);
    const lb=ELITES[by('English Longbowmen')]; expect([lb.hp,lb.blow,lb.arrow]).toEqual([120,11,25]);
    expect(ELITES[by('Huscarls')].trait).toBe(T_FURY); expect(ELITES[by('Caroleans')].trait).toBe(T_SKIRMISH);
    expect(ELITES[by('Balearic Slingers')].trait).toBe(T_VOLLEY); expect(ELITES[by('Hussite Handgunners')].trait).toBe(T_PIERCE);
    expect(ELITES[by('Janissaries')].trait).toBe(T_ALLROUND); expect(ELITES[by('Jinetes')].trait).toBe(T_ALLROUND);
    expect(ELITES[by('Moroccan Black Guard')].trait).toBe(T_LOYAL); expect(ELITES[by('Immortals')].trait).toBe(T_LOYAL);
    for (const n of ['Magyar Horse Archers','Crimean Tatars','Numidian Riders']) expect(ELITES[by(n)].trait).toBe(T_FAST);
    expect(maxHp(el('Teutonic Knights'))).toBe(220); expect(blowOf(el('Berserkers'))).toBe(27);
    expect(arrowOf(el('English Longbowmen'))).toBe(25); expect(arrowOf(el('Streltsy'))).toBe(17*3);   // (a volley: three shots, every other time)
    expect(TRAIT_INFO[T_FAST]).toBe('marching speed scales with fast units');
    expect(HIT_CHANCE).toBe(0.8);
  });

  it('normal units: 100 hit points (120 padded, 160, 200), blows of 20, archers 8 and arrows of 15, everyone 0.2 gold a second; elites 0.5, Loyal 40% less', () => {
    expect(maxHp(fake({}))).toBe(100); expect(maxHp(fake({ pad:true }))).toBe(120); expect(maxHp(fake({ tier:2 }))).toBe(160); expect(maxHp(fake({ tier:3 }))).toBe(200);
    expect(maxHp(fake({ arch:true, tier:3 }))).toBe(200); expect(maxHp(fake({ arch:true, pad:true }))).toBe(120);
    expect(blowOf(fake({}))).toBe(20); expect(blowOf(fake({ arch:true }))).toBe(8); expect(arrowOf(fake({ arch:true }))).toBe(15);
    expect(wageOf(fake({}))).toBeCloseTo(0.2,9); expect(wageOf(fake({ arch:true }))).toBeCloseTo(0.2,9);
    expect(wageOf(el('Hoplites'))).toBeCloseTo(0.5,9); expect(wageOf(el('Immortals'))).toBeCloseTo(0.3,9);
  });

  it('traits: heavy takes 20% less of everything, a shield wall 65% less from missiles, armour-piercing 15% more on anyone; a charge doubles the blows of the clash', () => {
    const plain=fake({}), armoured=fake({ tier:2 });
    expect(meleeMul(plain,el('Hoplites'),null)).toBeCloseTo(0.8,9); expect(arrowMul(plain,el('Hoplites'))).toBeCloseTo(0.8,9);
    expect(arrowMul(plain,el('Roman Legionaries'))).toBeCloseTo(0.35,9);
    expect(meleeMul(el('Landsknechts'),armoured,null)).toBeCloseTo(1.15,9); expect(meleeMul(el('Landsknechts'),plain,null)).toBeCloseTo(1.15,9);   // (against anyone)
    expect(arrowMul(el('Hussite Handgunners'),armoured)).toBeCloseTo(1.15,9); expect(arrowMul(el('Hussite Handgunners'),plain)).toBeCloseTo(1.15,9);
    expect(ELITES[by('Caroleans')].ranged).toBe(false); expect(TRAIT_INFO[T_SKIRMISH]).toBe('fires up close in the ranged phase');
    expect(meleeMul(el('Phalangites'),el('Winged Hussars'),null)).toBe(1);   // (no more bonus against cavalry)
    newWorld(5,'europe-s');
    const line={ clash:-1 } as Army, hussar=el('Winged Hussars');
    expect(meleeMul(hussar,plain,line)).toBe(1);   // (the lines haven't met yet)
    line.clash=W.tickN; expect(meleeMul(hussar,plain,line)).toBe(2);   // (the clash: through the whole melee phase)
    line.clash=W.tickN-1000; expect(meleeMul(hussar,plain,line)).toBe(1);
  });

  it('fast men speed their army by their share: all 50%, over half 33%, 30% to half 20%, fewer 10%; pikes stand in their own line behind the spearmen', () => {
    const f=() => el('Almogavars'), s=() => fake({});
    expect(fastPace([f(),f()])).toBe(1.5); expect(fastPace([f(),f(),s()])).toBe(1.33);
    expect(fastPace([f(),s()])).toBe(1.2); expect(fastPace([f(),f(),f(),s(),s(),s(),s(),s(),s(),s()])).toBe(1.2);
    expect(fastPace([f(),s(),s(),s(),s()])).toBe(1.1); expect(fastPace([s()])).toBe(1);
    expect(ELITES[by('Phalangites')].trait).toBe(T_PIKE);
    expect(lineOf(el('Phalangites'))).toBe(LINE_PIKE); expect(lineOf(fake({}))).toBe(LINE_SPEAR); expect(lineOf(fake({ arch:true }))).toBe(LINE_ARCHER);
  });
});

describe('islands', () => {
  it('beside a province of yours over the water are settled by boat: it sails, lands on the shore, and only then the border spreads', () => {
    europe('Peloponnese');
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
    let off=0; for (let t2=0;t2<owner.length;t2++) if (owner[t2]===1 && region[t2]!==crete && region[t2]!==byName('Peloponnese')) off++;
    expect(off).toBe(0);   // (and nowhere else)
  });
});
