import { foundRule } from '../src/sim/population';
foundRule.on=false;   // (these tests count births at the base rate: the new settlement's first-minute bonus is tested in tests/housing.test.ts)
// Barracks armies, soldier tiers, armour and the blacksmith.
import { RG } from '../src/sim/regions';
import { describe, it, expect } from 'vitest';
import { listen } from '../src/sim/events';
import { TW, TH, NT, PW, B_BARRACKS, B_SMITHY, B_TOWER, GAME_SPEED } from '../src/core/constants';
import { W, owner, isLand, pArmor, pType, pOwner, pTimer, type Human } from '../src/sim/state';
import { newWorld, startMatch, queueCommand, tick } from '../src/sim/sim';
import { build, placeProblem } from '../src/sim/buildings';
import { H_SOLDIER, H_VILLAGER, REHIRE_TICKS, FORGE_TICKS, TASK_SMITH_FETCH, ARMOR_COPPER, makeHuman, doorOf, frontOf } from '../src/sim/population';
import { units, unitAt, UNIT_SIZE, SOLDIER_HP, PAD_HP, SMITH_RANGE, maxHp, armUp, armorWanted, armorOf, racksOf, rackArmor, takesArmor, upgradesWaiting, smithReaches, type Unit } from '../src/sim/army';
import { R_INFANTRY } from '../src/sim/research';
import { sleepRule } from '../src/sim/population';
sleepRule.on=false;   // (these tests follow single villagers about their day: none falls asleep into a number, since v112; tests/sleep.test.ts has that)
import { armiesOfNation } from '../src/sim/war';

const me = () => W.nations[1];
const mine = () => W.humans.filter(h => h.o === 1);
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
function until(ok: () => boolean, max = 6000){ for (let i=0;i<max;i++){ if (ok()) return; tick(); } throw new Error('condition never met'); }
function start(seed: number){
  newWorld(seed); RG.site.fill(-1);   // (the regions' works shut: only the kingdom's own buildings fill its stockpile)
  for (let r=0;r<60;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if (startMatch((TH/2+dy*3)*TW + TW/2+dx*3, 0)) return;
  }
  throw new Error('no spawn spot');
}
function expand(rounds: number){
  for (let r=0;r<rounds;r++){
    let t=-1;
    for (let i=0;i<NT && t<0;i++) if (!owner[i] && isLand[i] && [i-1,i+1,i-TW,i+TW].some(k => owner[k]===1)) t=i;
    me().gold+=400;
    if (t>=0) queueCommand({ type: 'attack', nation: 1, tile: t, ratio: 0.8 });
    run(40);
  }
}
const cap = (q: number) => { const c=me().capPlot; return (q%PW-c%PW)**2+((q/PW|0)-(c/PW|0))**2; };
/** Builds `type` on the free plot nearest the capital (or the one given). */
function place(type: number, q?: number){
  me().stock=[100,100,100];
  q ??= me().plots.filter(k => !placeProblem(me(),k,type)).sort((a,b) => cap(a)-cap(b) || a-b)[0];
  if (!build(me(),q,type)) throw new Error('could not build');
  return q;
}
/** k soldiers standing at the castle gate. */
function soldiers(k: number){
  const [x,y]=doorOf(me()), out: Human[]=[];
  for (let i=0;i<k;i++){ const h=makeHuman(me(),H_SOLDIER,x+(i%5)-2,y+1); W.humans.push(h); out.push(h); }
  me().soldierShare=mine().filter(h => h.kind===H_SOLDIER).length/mine().length; me().humanProg=-1e9;   // keep them soldiers, and nobody new arrives
  return out;
}

describe('barracks armies', () => {
  it('joins barracks side by side into one army of 5 per module; barracks apart are separate armies', () => {
    start(12345); expand(6);
    const a=place(B_BARRACKS), b=place(B_BARRACKS, [a+1,a-1,a+PW,a-PW].find(k => !placeProblem(me(),k,B_BARRACKS))!);
    const far=me().plots.filter(k => !placeProblem(me(),k,B_BARRACKS)).sort((x,y) => cap(y)-cap(x))[0];
    place(B_BARRACKS, far);
    tick();
    const U=units[1];
    expect(U.map(u => u.cap).sort()).toEqual([10, 5].map(k => k*1).sort());
    expect(unitAt(a)).toBe(unitAt(b));
    expect(unitAt(a)!.plots).toHaveLength(2);
    expect(UNIT_SIZE).toBe(5);
  });

  it('stations as many soldiers as the barracks hold; the rest patrol the city and only defend', () => {
    start(12345); expand(6);
    const b=place(B_BARRACKS);
    const men=soldiers(8); run(2);
    expect(men.filter(h => h.base>=0)).toHaveLength(5);
    expect(armiesOfNation(1).map(a => a.home)).toEqual([5]);   // only they can march
    run(300);
    const [bx,by]=frontOf(b);
    for (const h of men.filter(h => h.base>=0)) expect(Math.hypot(h.x-bx,h.y-by)).toBeLessThan(24);   // (in its phalanx beside the barracks)
  });
});

describe('filling the ranks', () => {
  it('gives a fallen soldier\'s place to a new recruit, not to one of the patrol', () => {
    start(12345); expand(6);
    place(B_BARRACKS);
    const men=soldiers(8); run(2);
    const army=men.filter(h => h.base>=0), patrol=men.filter(h => h.base<0);
    expect([army.length, patrol.length]).toEqual([5, 3]);
    army[0].hp=0; run(5);
    expect(patrol.every(h => h.base<0)).toBe(true);   // the patrol stays what it is
    expect(units[1][0].members).toHaveLength(4);
    const [x,y]=doorOf(me()), recruit=makeHuman(me(),H_SOLDIER,x,y+1); W.humans.push(recruit); run(2);
    expect(recruit.base).toBeGreaterThanOrEqual(0);                    // the new recruit takes the place
    expect(units[1][0].members).toHaveLength(5);
  });
});

describe('soldier tiers and the blacksmith', () => {
  function armoury(k: number){
    start(12345); expand(8); run(320);   // (three villagers by now: one to be the smith)
    const b=place(B_BARRACKS), men=soldiers(k); run(5); me().gold=1e6;   // (wages for a long wait)
    const s=place(B_SMITHY);
    for (let i=0;i<300 && !mine().some(h => h.work===s);i++) run(1);   // a villager takes the job
    const smith=mine().find(h => h.work===s)!;
    return { b, s, men, smith };
  }

  it('takes a villager as its smith, who before infantry research forges padded armour for free: +20 hit points (since v115; +1 before v131)', () => {
    const { b, smith, men }=armoury(5);
    expect(smith.kind).toBe(H_VILLAGER);
    me().stock=[0,0,20]; const t0=W.tickN;
    until(() => men.every(h => h.pad), (FORGE_TICKS+600)*6);
    expect(me().stock[2]).toBe(20+Math.floor(W.tickN/300)-Math.floor(t0/300));   // (padding costs nothing; the kingdom's own copper comes in, since v111)
    expect(men.every(h => h.tier===1 && h.pad && maxHp(h)===SOLDIER_HP[1]+PAD_HP && h.hp===SOLDIER_HP[1]+PAD_HP)).toBe(true);
    expect(PAD_HP).toBe(20);   // (since v131)
    until(() => unitAt(b)!.stored[1]===5, (FORGE_TICKS+600)*6);   // then the racks filled too: 5 a module (since v133)
    run(600); expect(smith.make).toBe(0);   // (every spearman padded, every rack full: he rests)
  });

  it('pays 1 copper at once (5 before v115), forges 20 seconds at his own forge (no trip to the castle), and brings the armour to the barracks, where a soldier puts it on', () => {
    const { b, smith, men }=armoury(5);
    me().tier[R_INFANTRY]=2; me().stock=[0,0,5]; const t0=W.tickN;   // copper for 5 suits
    until(() => smith.make>=2, 2000);
    expect(me().stock[2]).toBe(4+Math.floor(W.tickN/300)-Math.floor(t0/300)); expect(ARMOR_COPPER).toBe(1);   // (and the kingdom's own copper coming in)   // 1 copper taken from the store, upfront
    let trips=0; for (let i=0;i<FORGE_TICKS+600 && smith.load<2;i++){ tick(); if (smith.task===TASK_SMITH_FETCH) trips++; }
    expect(trips).toBe(0);                          // (he never goes to the castle for it)
    expect(smith.load).toBeGreaterThanOrEqual(2);   // forged
    until(() => men.some(h => h.tier===2), 1500);   // delivered, and worn
    const t2=men.find(h => h.tier===2)!;
    expect(SOLDIER_HP[2]).toBe(160);
    until(() => t2.hp>=160, 800);
    expect(FORGE_TICKS).toBe(20*GAME_SPEED*10);
    // reinforced armour for every man, then for every rack (since v133), then no more
    until(() => men.every(h => h.tier===2), 8000);
    me().stock[2]+=10;
    until(() => unitAt(b)!.stored[2]===5, 8000);
    let made=0; listen({ forged: () => { made++; } });
    run(1500);
    expect(made).toBe(0);                            // nothing more to make
    expect([pArmor[1][b], pArmor[2][b], pArmor[3][b]]).toEqual([0,5,0]);
    listen({ forged: () => {} });
  });

  it('with heavy armour researched, forges heavy: the men in reinforced swap it, hang theirs on the racks, and the smith then replaces those (since v133)', () => {
    const { b, men }=armoury(5);
    for (const h of men){ h.tier=2; h.hp=SOLDIER_HP[2]; }
    me().tier[R_INFANTRY]=3; me().stock=[0,0,50];   // copper for 10 heavy suits
    until(() => men.every(h => h.tier===3), 9000);
    expect(unitAt(b)!.stored[2]).toBeGreaterThan(0);   // their reinforced armour on the racks, not thrown away
    until(() => unitAt(b)!.stored[3]===5, 9000);       // then replaced by heavy, piece by piece
    expect(unitAt(b)!.stored[2]).toBe(0);
    expect(men[0].hp).toBeLessThanOrEqual(SOLDIER_HP[3]);
    expect(SOLDIER_HP[3]).toBe(200);
  });

  it('a soldier who goes back to work leaves his armour on the racks', () => {
    const { b, men }=armoury(5);
    for (const h of men) h.tier=2;
    me().soldierShare=0; until(() => mine().filter(h => h.kind===H_SOLDIER).length===0, 3000);
    expect(pArmor[2][b]).toBe(5);
  });

  it('finds a new smith 5 seconds after the old one falls', () => {
    const { s, smith }=armoury(5);
    smith.hp=0; run(1);
    expect(pTimer[s]).toBeGreaterThan(0);
    run(REHIRE_TICKS-5); expect(mine().filter(h => h.work===s)).toHaveLength(0);
    until(() => mine().some(h => h.work===s), 600);   // the first villager free after that (not one building his house)
    expect(mine().filter(h => h.work===s)).toHaveLength(1);
    expect([pType[s], pOwner[s]]).toEqual([B_SMITHY, 1]);
  });
});

describe('v133 armour racks', () => {
  /** A barracks of cap/5 modules, all on plot q, with `stored` pieces on its racks. */
  function rack(cap: number, stored: number[], q=200): Unit {
    for (const t of [1,2,3]) pArmor[t][q]=stored[t];
    return { key:q, o:1, plots:[q], cap, x:0, y:0, members:[], nm:0, home:0, tiers:[0,0,0,0], archCap:0, archers:0, eliteCap:0, elites:0, stored:[...stored] };
  }
  it('5 racks a module: 34 padded on 40 racks wants 6 more, before infantry research', () => {
    start(12345); me().tier[R_INFANTRY]=1;
    const u=rack(40,[0,34,0,0]);
    expect(racksOf(u)).toBe(40);
    expect(armorWanted(me(),u,[0,0,0,0])).toBe(1);
    expect(armorWanted(me(),u,[0,5,0,0])).toBe(1);
    expect(armorWanted(me(),u,[0,6,0,0])).toBe(0);   // 6 being made: enough
    u.eliteCap=10; expect(racksOf(u)).toBe(30);   // (an elite module has no racks)
  });
  it('after research: fills the racks with the new armour, then replaces the most outdated, padded first', () => {
    start(12345); me().tier[R_INFANTRY]=2;
    const u=rack(40,[0,27,0,0]);
    expect(armorWanted(me(),u,[0,0,0,0])).toBe(2);
    for (let i=0;i<13;i++) expect(rackArmor(u,2)).toBe(true);
    expect(u.stored).toEqual([0,27,13,0]);           // full now
    expect(armorWanted(me(),u,[0,0,0,0])).toBe(2);   // its 27 padded to replace
    expect(armorWanted(me(),u,[0,0,27,0])).toBe(0);
    rackArmor(u,2); expect(u.stored).toEqual([0,26,14,0]);
    me().tier[R_INFANTRY]=3;
    expect(armorWanted(me(),u,[0,0,0,0])).toBe(3);
    rackArmor(u,3); expect(u.stored).toEqual([0,25,14,1]);   // the padded first
    const v=rack(40,[0,0,39,1],201); rackArmor(v,3); expect(v.stored).toEqual([0,0,38,2]);   // then the reinforced
    const w=rack(40,[0,0,0,40],202);
    expect(armorWanted(me(),w,[0,0,0,0])).toBe(0); expect(takesArmor(w,3)).toBe(false); expect(rackArmor(w,3)).toBe(false);
    expect(pArmor[3][202]).toBe(40);
  });
  it('a man at the barracks takes the best piece better than his, the worst-armoured first, and hangs his old one on the rack', () => {
    start(12345);
    const q=me().plots[0], u=rack(10,[0,0,1,1],q), [x,y]=frontOf(q);
    const b=makeHuman(me(),H_SOLDIER,x,y), c=makeHuman(me(),H_SOLDIER,x,y), d=makeHuman(me(),H_SOLDIER,x,y), e=makeHuman(me(),H_SOLDIER,x,y);
    b.tier=2; c.pad=true; e.elite=1;
    u.members.push(b,c,d,e); units[1].push(u);
    armUp(me(),() => false);
    units[1].pop();
    expect([armorOf(b),armorOf(c),armorOf(d),armorOf(e)]).toEqual([2,2,3,0]);   // heavy to the man in none, reinforced to the padded one; elites none
    expect(u.stored).toEqual([0,1,0,0]);              // the padded armour back on the rack
    expect(pArmor[1][q]+pArmor[2][q]+pArmor[3][q]).toBe(1);
    expect(maxHp(d)).toBe(SOLDIER_HP[3]);
  });
  it('the army away takes nothing, but a "+" tells there is better armour waiting; smiths reach barracks within SMITH_RANGE', () => {
    start(12345);
    const q=me().plots[0], u=rack(10,[0,3,0,0],q), [x,y]=frontOf(q);
    const a=makeHuman(me(),H_SOLDIER,x,y); a.war=7; u.members.push(a); units[1].push(u);
    expect(upgradesWaiting(u)).toBe(true);
    armUp(me(),() => false);
    expect(armorOf(a)).toBe(0); expect(u.stored[1]).toBe(3);
    a.war=-1; armUp(me(),() => false); units[1].pop();
    expect(armorOf(a)).toBe(1); expect(u.stored[1]).toBe(2);   // home: he takes one
    expect(upgradesWaiting(u)).toBe(false);
    expect(smithReaches(u,u.x+SMITH_RANGE,u.y)).toBe(true); expect(smithReaches(u,u.x+SMITH_RANGE+1,u.y)).toBe(false);
  });
});
