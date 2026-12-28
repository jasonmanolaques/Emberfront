// The formation (since v195): every row of one kind, in the order of the priority lines (the front line of spearmen, the pikes right
// behind it, the rest of the spearmen, an empty row, the archers), kept so through marches, holds and battles; the archers holding their
// ground when the last of the melee falls, in any phase; the pikes striking from the second row.
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, PW, T_GRASS, B_BARRACKS, B_ARCHERY } from '../src/core/constants';
import { W, pElite, isLand, terr, pBuild, type Army, type Human } from '../src/sim/state';
import { newWorld, startMatch, tick } from '../src/sim/sim';
import { census } from '../src/sim/census';
import { build, placeProblem } from '../src/sim/buildings';
import { labelWorld, allocIsles } from '../src/sim/naval';
import { H_SOLDIER, makeHuman, BOOK } from '../src/sim/population';
import { maxHp } from '../src/sim/army';
import { RG, region, setRegions, cedeRegion } from '../src/sim/regions';
import { armyOrder, declareWar, CRISIS_TICKS, A_BATTLE, A_HOLD, A_MARCH, PH_FIRE, WIDTH, lineOf, LINE_PIKE } from '../src/sim/war';
import { ELITES, isPike } from '../src/sim/elite';
import { on } from '../src/sim/events';

const N = (i: number) => W.nations[i];
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const S=40, regionAt=(bx: number, by: number) => by*10+bx+1, blockOf=(t: number) => [((t%TW)/S)|0, (((t/TW)|0)/S)|0];
let home=0, theirs=0;
/** A flat grass world of 70 square regions, two kingdoms side by side, each holding its own. */
function world(seed: number){
  newWorld(seed);
  isLand.fill(1); terr.fill(T_GRASS); pBuild.fill(1);
  W.landTiles=Int32Array.from({ length: NT }, (_, i) => i); W.landCount=NT;
  labelWorld();
  if (!startMatch((TH/2)*TW+TW/2, 1)) throw new Error('no spawn');
  allocIsles();
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; n.humanProg=-1e9; }
  const names: string[]=[]; for (let by=0;by<7;by++) for (let bx=0;bx<10;bx++) names.push(`R${bx}.${by}`);
  setRegions(t => regionAt(((t%TW)/S)|0, (((t/TW)|0)/S)|0), names);
  census();
  const [bx,by]=blockOf(N(1).capTile); home=regionAt(bx,by); cedeRegion(home,1);
  theirs=regionAt(bx+1,by); if (region[N(2).capTile]===theirs) throw new Error('castle in the way'); cedeRegion(theirs,2); census();
}
/** Soldiers by spec: 'sp' a spearman, 'ar' an archer, 'e:N' elite N (one barracks module of 5 places for every 5 of a kind). */
const ranged=(s: string) => s==='ar' || (s.startsWith('e:') && ELITES[+s.slice(2)].ranged);
function army(o: number, specs: string[], r: number): Army {
  const n=N(o), kinds: string[]=[], cnt=new Map<string, number>();
  for (const s of specs){ const k=s.startsWith('e:') ? s : ranged(s) ? 'ar' : 'sp'; cnt.set(k,(cnt.get(k) ?? 0)+1); }
  const order=[...cnt.keys()].sort((x,y) => (x==='sp' ? 0 : x==='ar' ? 1 : 2)-(y==='sp' ? 0 : y==='ar' ? 1 : 2));   // (the spearmen's modules, the archers', the elites': side by side, one army)
  for (const k of order) for (let i=0;i<Math.ceil(cnt.get(k)!/5);i++) kinds.push(k);
  const cx=RG.tiles[RG.start[r]+((RG.start[r+1]-RG.start[r])>>1)], q0=((((cx/TW)|0)>>2))*PW+((cx%TW)>>2);
  n.gold=1e7; const plots: number[]=[];
  for (let i=0;plots.length<kinds.length && i<80;i++){ const q=q0+(i%8)+((i/8)|0)*PW, k=kinds[plots.length]; n.stock=[100,100,100];
    if (!placeProblem(n,q,B_BARRACKS) && build(n,q,k==='ar' ? B_ARCHERY : B_BARRACKS)){ plots.push(q); if (k.startsWith('e:')){ pElite[q]=+k.slice(2); n.elites++; } } }
  if (plots.length<kinds.length) throw new Error('no room');
  const [x,y]=[(plots[0]%PW)*8+4, ((plots[0]/PW)|0)*8+9];
  specs.forEach((s,i) => { const h=makeHuman(n,H_SOLDIER,x+(i%5)-2,y+((i/5)|0)); h.elite=0; h.pad=false; h.tier=2;
    if (s.startsWith('e:')){ h.elite=+s.slice(2); h.arch=ELITES[h.elite].ranged; h.tier=3; } else h.arch=s==='ar';
    h.hp=maxHp(h); W.humans.push(h); });
  n.soldierShare=1; census(); run(3);
  const a=W.armies.find(a => a.o===o && a.plots.includes(plots[0])); if (!a) throw new Error('no army');
  return a;
}
const of=(n: number, s: string) => Array<string>(n).fill(s);
const man=(id: number) => W.humans.find(h => h.id===id)!;
const kind=(h: Human) => h.arch ? 'A' : isPike(h) ? 'P' : 'S';
/** The kinds of x's rows, a letter a row ('?' for a row of two kinds). */
const kinds=(x: Army) => x.rows.map(r => { const k=new Set(r.filter(id => id && man(id)?.hp>0).map(id => kind(man(id)))); return k.size===1 ? [...k][0] : k.size ? '?' : '.'; }).join('');
function fight(a: Army, d: Army){
  declareWar(1,2); W.crisisAt[1*W.M+2]=W.tickN-CRISIS_TICKS; tick();
  armyOrder(2,d.id,'defend',theirs); armyOrder(1,a.id,'attack',theirs);
  for (let t=0;t<3000 && a.mode!==A_BATTLE;t++) tick();
  expect(a.mode).toBe(A_BATTLE);
}
/** What must hold of x's rows at any tick: men of one kind a row, each man once, rows no wider than the combat width, the melee rows
    (spearRows) first and the archers' behind them, and out of a battle the exact order of the lines. */
function sound(x: Army){
  const ids=x.rows.flat().filter(id => id), k=kinds(x).replace(/\./g,'');
  expect(new Set(ids).size).toBe(ids.length);
  expect(x.rows.every(r => r.length<=WIDTH)).toBe(true);
  expect(k).not.toContain('?');
  const melee=x.rows.slice(0,x.spearRows).map(r => r.some(id => id && man(id)?.hp>0 && man(id).arch)).some(Boolean), back=x.rows.slice(x.spearRows).some(r => r.some(id => id && man(id)?.hp>0 && !man(id).arch));
  expect(melee || back).toBe(false);
  if (x.mode!==A_BATTLE) expect(k).toMatch(k.includes('S') && k.includes('P') ? /^SP+S*A*$/ : /^S*P*A*$/);
}

describe('formation', () => {
  it('the lines: the front line of spearmen, the pikes right behind it, the rest of the spearmen, then the archers', () => {
    world(7);
    const a=army(1,[...of(25,'sp'),...of(15,'e:6'),...of(15,'ar')],home);
    const men=a.rows.flat().map(man), nS=men.filter(h => kind(h)==='S').length, nP=men.filter(h => kind(h)==='P').length, nA=men.filter(h => h.arch).length;
    expect(nS).toBeGreaterThan(WIDTH); expect(nP).toBeGreaterThan(0);   // (more spearmen than one row: the pikes stood behind them all before v195)
    const want='S'+'P'.repeat(Math.ceil(nP/WIDTH))+'S'.repeat(Math.ceil(nS/WIDTH)-1)+'A'.repeat(Math.ceil(nA/WIDTH));
    expect(kinds(a)).toBe(want);   // (e.g. SPPSA for 20, 15 and 10: SSPPA before)
    expect(lineOf(man(a.rows[1][0]))).toBe(LINE_PIKE);
    expect(a.spearRows).toBe(Math.ceil(nS/WIDTH)+Math.ceil(nP/WIDTH));
    expect(a.rows.slice(0,-1).every((r,i) => r.length===WIDTH || kinds(a)[i]!==kinds(a)[i+1] && !kinds(a).slice(i+1).includes(kinds(a)[i]))).toBe(true);   // (full but the last of each kind)
    expect(armyOrder(1,a.id,'station',home)).toBe(true);
    for (let t=0;t<600 && a.mode!==A_HOLD;t++){ tick(); if (a.mode===A_MARCH) sound(a); }
    expect(kinds(a)).toBe(want);
  });

  it('pikes strike over the front line from the second row (with more spearmen than one row: they stood behind them all before v195)', () => {
    world(7);
    const a=army(1,[...of(25,'sp'),...of(15,'e:6')],home), d=army(2,of(40,'sp'),theirs);
    const pikes=new Set(a.rows.flat().filter(id => isPike(man(id))));
    let over=0; const was=on.swing;
    on.swing=(h: number, e: number) => { if (pikes.has(h) && a.rows[1]?.includes(h) && /^SP+S/.test(kinds(a))) over++; was(h,e); };   // (from the second row, with spearmen still in reserve behind them)
    try { fight(a,d); for (let t=0;t<600 && a.mode===A_BATTLE;t++){ tick(); sound(a); } }
    finally { on.swing=was; }
    expect(over).toBeGreaterThan(20);
  });

  it('every row holds one kind: a man whose kind changes in the ranks joins his own kind\'s rows', () => {
    world(7);
    const a=army(1,[...of(20,'sp'),...of(10,'ar')],home);
    expect(armyOrder(1,a.id,'station',home)).toBe(true);
    for (let t=0;t<600 && a.mode!==A_HOLD;t++) tick();
    const lead=man(a.rows[0][0]), mid=man(a.rows[1][4]);
    lead.arch=true; mid.arch=true;   // (as a soldier placed anew can be: sim/army.ts)
    run(BOOK*2+2);
    sound(a);
    expect(a.rows.slice(a.spearRows).flat()).toEqual(expect.arrayContaining([lead.id, mid.id]));
    expect(a.rows.slice(0,a.spearRows).flat().filter(id => id).length).toBe(18);
  });

  it('the archers hold their ground when the last of their spearmen falls in a fire phase', () => {
    world(5);
    const a=army(1,[...of(10,'sp'),...of(20,'ar')],home), d=army(2,of(30,'sp'),theirs);
    fight(a,d);
    for (let t=0;t<400 && !(a.phase===PH_FIRE && W.tickN-a.since>40);t++) tick();
    expect(a.phase).toBe(PH_FIRE);
    const along=() => { const A=a.rows.flat().map(man).filter(h => h && h.hp>0 && h.arch); return A.reduce((s,h) => s+h.x*a.fx+h.y*a.fy,0)/A.length; };
    const at=along();
    for (const id of a.rows.slice(0,a.spearRows).flat()) if (id) man(id).hp=0;   // (as arrows would)
    run(40);
    expect(a.mode).toBe(A_BATTLE); expect(a.spearRows).toBe(0);
    expect(Math.abs(along()-at)).toBeLessThan(0.5);   // (they walked two rows up, into the enemy, before v195)
  });

  it('mixed armies stay sound through marches, holds and battles (random makes, several seeds)', () => {
    const specs=['sp','ar','e:1','e:2','e:6','e:21'];
    for (const seed of [3,5,7,11]){
      world(seed);
      let r=seed*7919; const rnd=() => { r=(r*16807)%2147483647; return r/2147483647; };
      const pick=(n: number) => Array.from({ length: n }, () => specs[(rnd()*specs.length)|0]);
      const a=army(1,pick(30+((rnd()*25)|0)),home), d=army(2,pick(30+((rnd()*25)|0)),theirs);
      sound(a); sound(d);
      fight(a,d);
      for (let t=0;t<3000 && a.mode===A_BATTLE;t++){ tick(); sound(a); sound(d); }
    }
  });
});

describe('v198', () => {
  it('the defender holds its ground for the traits as the battle begins, though it marched out to meet the enemy; the attacker does not', () => {
    world(7);
    const a=army(1,of(20,'sp'),home), d=army(2,of(20,'sp'),theirs);
    fight(a,d);
    expect(d.pkHold).toBe(true); expect(a.pkHold).toBeFalsy();
  });

  it('Prince\'s retinue: an army with a full unit of Druzhina takes 9% less damage, fewer of them less', () => {
    world(7);
    const a=army(1,[...of(10,'sp'),...of(5,'e:106')],home), b=army(2,[...of(10,'sp'),...of(2,'e:106')],theirs);
    run(BOOK*2+2);
    expect(a.aTake).toBeCloseTo(0.91,9); expect(b.aTake).toBeCloseTo(1-0.09*2/5,9);
  });
});
