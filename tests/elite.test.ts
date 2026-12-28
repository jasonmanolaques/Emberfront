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
import { ELITES, regionsOf, unlocked, unlockedOf, ELITE_TRAIN_TICKS, MAP_KEYS } from '../src/sim/elite';
import { artGaps, artKeys } from '../src/render/hires';
import { maxHp, units } from '../src/sim/army';
import { blowOf, arrowOf, meleeMul, arrowMul, perkMul, fastPace, wageOf, lineOf, LINE_SPEAR, LINE_PIKE, LINE_ARCHER, HIT_CHANCE, PIKE_BACK, O_RETREAT } from '../src/sim/war';
import { TRAIT_INFO, TRAIT_NAMES } from '../src/sim/elite';
import { PERKS, hasAura } from '../src/sim/perks';
import { isLand, terr } from '../src/sim/state';
import { T_BEACH } from '../src/core/constants';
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

  it('train in their barracks, 20 s a villager; are stronger than heavy armour, and take none', () => {
    europe('Peloponnese'); cedeRegion(byName('Central Greece'),1); census();
    const n=N(1); n.stock=[500,500,500]; n.gold=1e5;
    let q=0; while (q<NP && placeProblem(n,q,B_ELITE)) q++;
    expect(build(n,q,B_ELITE,'none',1)).toBe(true);
    expect(pType[q]).toBe(B_BARRACKS); expect(pElite[q]).toBe(1); expect(n.elites).toBe(1);
    expect(ELITE_TRAIN_TICKS).toBe(20*GAME_SPEED*10);
    n.soldierShare=1; census(); run(5);
    expect((units[1] ?? []).some(u => u.eliteCap===5)).toBe(true);
    let t=0; while (t<4000 && !W.humans.some(h => h.o===1 && h.elite===1)){ tick(); t++; }
    expect(t).toBeGreaterThan(ELITE_TRAIN_TICKS);   // (the walk there, then 20 s inside)
    const h=W.humans.find(h => h.o===1 && h.elite===1)!;
    expect(h.kind).toBe(H_SOLDIER); expect(h.tier).toBe(1);
    expect(maxHp(h)).toBe(200); expect(blowOf(h)).toBe(20); expect(ELITES[1].trait).toBe(1);   // (Hoplites: since v181 each elite's trait is its own)
    expect(arrowOf(h)).toBe(0);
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

  it('every elite has its own hit points, blow and missile damage', () => {
    expect([ELITES[by('Hoplites')].hp, ELITES[by('Hoplites')].blow]).toEqual([200,20]);
    expect([ELITES[by('Teutonic Knights')].hp, ELITES[by('Berserkers')].blow]).toEqual([205,28]);
    const lb=ELITES[by('English Longbowmen')]; expect([lb.hp,lb.blow,lb.arrow]).toEqual([110,11,21]);
    expect(maxHp(el('Teutonic Knights'))).toBe(205); expect(blowOf(el('Berserkers'))).toBe(28);
    expect(arrowOf(el('English Longbowmen'))).toBe(21); expect(arrowOf(el('Streltsy'))).toBe(22);
    expect(HIT_CHANCE).toBe(0.8);
  });

  it('normal units: 100 hit points (120 padded, 160, 200), blows of 20, archers 8 and arrows of 15, everyone 0.2 gold a second; elites 0.35 by their trait', () => {
    expect(maxHp(fake({}))).toBe(100); expect(maxHp(fake({ pad:true }))).toBe(120); expect(maxHp(fake({ tier:2 }))).toBe(160); expect(maxHp(fake({ tier:3 }))).toBe(200);
    expect(maxHp(fake({ arch:true, tier:3 }))).toBe(200); expect(maxHp(fake({ arch:true, pad:true }))).toBe(120);
    expect(blowOf(fake({}))).toBe(20); expect(blowOf(fake({ arch:true }))).toBe(8); expect(arrowOf(fake({ arch:true }))).toBe(15);
    expect(wageOf(fake({}))).toBeCloseTo(0.2,9); expect(wageOf(fake({ arch:true }))).toBeCloseTo(0.2,9);
    expect(wageOf(el('Hoplites'))).toBeCloseTo(0.35,9); expect(wageOf(el('Moroccan Black Guard'))).toBeCloseTo(0.35*0.6,9);
  });
});

describe('v181', () => {
  const by = (name: string) => ELITES.findIndex(E => E.name===name);
  const fake = (o: Partial<Human>) => ({ kind:1, militia:false, arch:false, elite:0, tier:1, pad:false, hp:100, war:-1, x:0, y:0, lead:0, ...o }) as Human;
  const el = (name: string, o: Partial<Human>={}) => { const e=by(name); return fake({ elite:e, arch:ELITES[e].ranged, hp:ELITES[e].hp, ...o }); };

  it('every professional has a trait of its own: 112 names, 112 codes, each read without fault', () => {
    expect(ELITES.length).toBe(113); expect(PERKS.length).toBe(ELITES.length);
    for (let e=1;e<ELITES.length;e++){ expect(ELITES[e].trait).toBe(e); expect(ELITES[e].perk).toBe(PERKS[e]); expect(TRAIT_NAMES[e]).toBeTruthy(); expect(TRAIT_INFO[e]).toBeTruthy(); }
    const names=new Set(TRAIT_NAMES.slice(1)), codes=new Set(PERKS.slice(1).map(p => p.code));
    expect(names.size).toBe(112); expect(codes.size).toBe(112);
  });

  it('damage rules: dealt by the striker, taken by the target, pierced by an arbalest; conditions on the target, the man and his army', () => {
    const plain=fake({}), archer=fake({ arch:true });
    expect(meleeMul(plain,el('Hoplites'),null)).toBeCloseTo(0.75,9); expect(arrowMul(archer,el('Hoplites'))).toBe(1);   // (a shield against blows)
    expect(arrowMul(archer,el('Roman Legionaries'))).toBeCloseTo(0.4,9); expect(meleeMul(plain,el('Roman Legionaries'),null)).toBe(1);
    expect(meleeMul(plain,el('Teutonic Knights'),null)).toBeCloseTo(0.8,9); expect(arrowMul(archer,el('Teutonic Knights'))).toBeCloseTo(0.8,9);
    expect(arrowMul(el('Genoese Crossbowmen'),el('Roman Legionaries'))).toBe(1);   // (bolts through the testudo)
    expect(meleeMul(el('Swiss Pikemen'),el('Winged Hussars'),null)).toBeCloseTo(1.8,9); expect(meleeMul(el('Swiss Pikemen'),plain,null)).toBe(1);
    expect(meleeMul(el('Berserkers',{ hp:70 }),plain,null)).toBeCloseTo(1.6,9); expect(meleeMul(el('Berserkers'),plain,null)).toBe(1);
    expect(meleeMul(el('Gallowglass'),el('Hoplites'),null)).toBeCloseTo(1.8*0.75,9);   // (both traits at once)
    expect(meleeMul(el('Streltsy'),plain,null)).toBeCloseTo(1.6,9); expect(arrowMul(el('Streltsy'),plain)).toBe(1);   // (the berdysh: blows only)
    expect(perkMul(null,el('Transbaikal Cossacks'),true)).toBeCloseTo(0.4,9); expect(arrowMul(archer,el('Transbaikal Cossacks'))).toBe(1);   // (towers only)
    expect(arrowMul(el('Saika Gunners'),el('Hoplites'))).toBeCloseTo(1.5,9); expect(arrowMul(el('Saika Gunners'),plain)).toBe(1);   // (against professionals: since v198, leaders before)
    newWorld(5,'europe-s');
    const line={ clash:-1, mode:3, since:W.tickN, stand:false, guests:[], host:-1, leader:-1 } as unknown as Army, hussar=el('Winged Hussars');
    expect(meleeMul(hussar,plain,line)).toBe(1);   // (the lines haven't met yet)
    line.clash=W.tickN; expect(meleeMul(hussar,plain,line)).toBe(2.5);   // (the clash: through the whole melee phase)
    line.clash=W.tickN-1000; expect(meleeMul(hussar,plain,line)).toBe(1);
    expect(meleeMul(el('Caroleans'),plain,line)).toBeCloseTo(1.3,9); line.stand=true; expect(meleeMul(el('Caroleans'),plain,line)).toBe(1);
  });

  it('quick men speed their army by their share as v131: all of it, over half two thirds, 30% to half two fifths, fewer a fifth; pikes stand behind by their weapon', () => {
    const f=() => el('Magyar Horse Archers'), s=() => fake({});
    expect(fastPace([f(),f()])).toBe(1.5); expect(fastPace([f(),f(),s()])).toBe(1.33);
    expect(fastPace([f(),s()])).toBe(1.2); expect(fastPace([f(),f(),f(),s(),s(),s(),s(),s(),s(),s()])).toBe(1.2);
    expect(fastPace([f(),s(),s(),s(),s()])).toBe(1.1); expect(fastPace([s()])).toBe(1);
    for (const n of ['Phalangites','Swiss Pikemen','Tercios','Schiltron Spearmen','Sakha Warriors']) expect(lineOf(el(n))).toBe(LINE_PIKE);
    expect(lineOf(el('Hoplites'))).toBe(LINE_SPEAR); expect(lineOf(fake({}))).toBe(LINE_SPEAR); expect(lineOf(fake({ arch:true }))).toBe(LINE_ARCHER);
  });

  it('upkeep, volleys and training by trait: a timar at home, the Black Guard, Oda\'s volley, one set of armour', () => {
    expect(wageOf(el('Sipahi'))).toBeCloseTo(0.35*0.1,9); expect(wageOf(el('Sipahi',{ war:7 }))).toBeCloseTo(0.35,9);   // (home: not on campaign)
    expect(arrowOf(el('Oda Arquebusiers'))).toBe(17*3);
    expect(PERKS[by('Ichiryō Gusoku')].train).toBe(0.4);
    expect(PERKS[by('English Longbowmen')].deep).toBe(true); expect(PERKS[by('Cretan Archers')].hit).toBe(0.8);
  });
});

describe('v198', () => {
  const by = (name: string) => ELITES.findIndex(E => E.name===name);
  const fake = (o: Partial<Human>) => ({ kind:1, militia:false, arch:false, elite:0, tier:1, pad:false, hp:100, war:-1, x:0, y:0, lead:0, o:1, ...o }) as Human;
  const el = (name: string, o: Partial<Human>={}) => { const e=by(name); return fake({ elite:e, arch:ELITES[e].ranged, hp:ELITES[e].hp, ...o }); };
  const battleLine = (o: Partial<Army>={}) => ({ clash:-1, mode:3, since:W.tickN, stand:false, pkHold:false, pkFew:false, guests:[], host:-1, leader:-1, ...o }) as unknown as Army;

  it('a pike striking from behind the front line does half a blow (in the front line a full one)', () => {
    expect(PIKE_BACK).toBe(0.5);
  });

  it('holding their ground: their army stood holding, or was defending the region it is in, as the battle began', () => {
    newWorld(5,'europe-s');
    const plain=fake({}), archer=fake({ arch:true });
    expect(perkMul(plain,el('Hussite Handgunners'),false,undefined,battleLine())).toBe(1);
    expect(perkMul(plain,el('Hussite Handgunners'),false,undefined,battleLine({ pkHold:true }))).toBeCloseTo(0.65,9);
    expect(perkMul(archer,el('Immortals'),true,undefined,battleLine({ pkHold:true }))).toBeCloseTo(0.5,9);
    expect(meleeMul(el('Evzones'),plain,battleLine({ pkHold:true }))).toBeCloseTo(1.3,9); expect(meleeMul(el('Evzones'),plain,battleLine())).toBe(1);
  });

  it('no trait asks for an army leader (armies have none): Kosovo oath when outnumbered, Prince\'s retinue guards the army, Sniper against professionals', () => {
    newWorld(5,'europe-s');
    expect(PERKS.some(p => /LEADER|VLEAD/.test(p.code))).toBe(false);
    const plain=fake({});
    expect(meleeMul(el('Serbian Knights'),plain,battleLine())).toBe(1); expect(meleeMul(el('Serbian Knights'),plain,battleLine({ pkFew:true }))).toBeCloseTo(2.5,9);
    const P=PERKS[by('Druzhina')]; expect(hasAura(P)).toBe(true); expect(P.aTake).toBeCloseTo(0.91,9);
    expect(arrowMul(el('Saika Gunners'),el('Roman Legionaries'))).toBeCloseTo(1.5*0.4,9);   // (+50% on a professional, through his testudo)
  });

  it('boosted traits do what they say: arrow storm, daredevils, the anti-professional ones, pursuit, league, coastal raids', () => {
    newWorld(5,'europe-s');
    const plain=fake({}), archer=fake({ arch:true }), pro=el('Hoplites');
    expect(arrowMul(el('English Longbowmen'),plain)).toBeCloseTo(1.15,9); expect(meleeMul(el('English Longbowmen'),plain,null)).toBe(1);   // (missiles only)
    expect(PERKS[by('English Longbowmen')].deep).toBe(true);
    expect(meleeMul(el('Delis'),plain,null)).toBeCloseTo(1.5,9); expect(meleeMul(plain,el('Delis'),null)).toBeCloseTo(1.2,9);
    expect(meleeMul(plain,el('Circassian Horsemen'),null)).toBe(1); expect(meleeMul(pro,el('Circassian Horsemen'),null)).toBeCloseTo(0.6,9);
    expect(meleeMul(el('Gallowglass'),plain,null)).toBe(1);
    expect(perkMul(el('Don Cossacks'),plain,false,battleLine(),battleLine({ order:O_RETREAT }))).toBeCloseTo(3,9);
    expect(meleeMul(el('Ikkō-ikki'),plain,battleLine({ guests:[1] }))).toBeCloseTo(1.6,9); expect(meleeMul(el('Ikkō-ikki'),plain,battleLine())).toBe(1);
    expect(meleeMul(el('Wakō Pirates'),fake({ militia:true }),null)).toBeCloseTo(2,9); expect(meleeMul(el('Wakō Pirates'),plain,null)).toBe(1);
    expect(meleeMul(el('Landsknechts'),plain,battleLine({ pkMany:true }))).toBeCloseTo(1.5,9);
    expect(perkMul(plain,el('Huscarls'),false,undefined,battleLine({ pkFew:true }))).toBeCloseTo(0.6,9);
    expect(perkMul(archer,el('Highlanders'),true,undefined,battleLine())).toBeCloseTo(0.3,9);   // (the lines haven't met)
    expect(perkMul(plain,el('Yari Ashigaru'),false)).toBeCloseTo(0.6,9);
    expect(PERKS[by('Mamluks')].strike).toBe(1);
    expect(PERKS[by('Hatamoto Samurai')].aBlow).toBeCloseTo(1.15,9); expect(PERKS[by('Tercios')].aShot).toBeCloseTo(1.25,9);
  });

  it('boosted traits off the battlefield work and stay sound: upkeep cut at home and away (never below nothing), blackmail, river boats', () => {
    newWorld(5,'europe-s');
    let mine=-1, theirs=-1, water=-1;
    for (let t=0;t<isLand.length && (mine<0 || theirs<0 || water<0);t++){ if (!isLand[t]){ if (water<0) water=t; continue; } if (mine<0 && terr[t]!==T_BEACH){ mine=t; owner[t]=1; } else if (theirs<0 && t!==mine && mine>=0){ theirs=t; owner[t]=2; } }
    const at=(t: number) => ({ x:(t%TW)*2+1, y:((t/TW)|0)*2+1 });
    const base=wageOf(el('Hoplites',{ war:7, ...at(mine) }));   // (a professional of no upkeep trait, on campaign in his own land)
    expect(base).toBeGreaterThan(0);
    expect(wageOf(el('Sipahi',{ ...at(mine) }))/base).toBeCloseTo(0.1,9); expect(wageOf(el('Sipahi',{ war:7, ...at(mine) }))/base).toBeCloseTo(1,9);
    expect(wageOf(el('Zaporozhian Cossacks',{ war:7, ...at(theirs) }))/base).toBeCloseTo(0.1,9); expect(wageOf(el('Zaporozhian Cossacks',{ war:7, ...at(mine) }))/base).toBeCloseTo(1,9);
    for (const e of [by('Sipahi'),by('Zaporozhian Cossacks'),by('Moroccan Black Guard')]){ const P=PERKS[e]; expect(Math.min(P.wage,P.wageHome,P.wageAway)).toBeGreaterThan(0); }
    const u=() => el('Ushkuiniki'); expect(fastPace([u(),u()],water)).toBeCloseTo(2,9); expect(fastPace([u(),u()],mine)).toBe(1);
    expect(PERKS[by('Barbary Corsairs')].loot).toBe(6); expect(PERKS[by('Iga Shinobi')].walls).toBe(5); expect(PERKS[by('Siberian Tatars')].retake).toBe(3);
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
