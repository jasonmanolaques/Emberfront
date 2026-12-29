// War for regions: declared (a crisis, then war), phalanxes and their orders, battles man to man, flags, and peace by what is occupied.
// The map is all grass, cut into square regions 40 tiles a side (10 across, 7 down), so who holds what is easy to set up.
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, PW, T_GRASS, TMULT, B_BARRACKS, GAME_SPEED, GOLD_PER_TILE } from '../src/core/constants';
import { W, owner, occ, isLand, terr, pBuild, pType, pOwner, pBurn, pCenter, type Human, type Army } from '../src/sim/state';
import { newWorld, startMatch, queueCommand, tick } from '../src/sim/sim';
import { listen } from '../src/sim/events';
import { tileCost, setOwner, touches, settleRegion, touchesFree } from '../src/sim/territory';
import { census } from '../src/sim/census';
import { build, placeProblem } from '../src/sim/buildings';
import { labelWorld, allocIsles } from '../src/sim/naval';
import { H_SOLDIER, makeHuman, doorOf, HUMAN_EVERY, BOOK, TASK_KEEP, humanRate, FARM_BONUS, tileOf, inBarracks } from '../src/sim/population';
import { maxHp, occupiedUnit, qualityOf } from '../src/sim/army';
import { RG, region, setRegions, cedeRegion, updateRegions, occupyRegion, freeRegion, CONTROL } from '../src/sim/regions';
import { declareWar, declareProblem, deescalate, bordering, updateLegal, transferable, inCrisis, armyProblem, armyOrder, armyOf, orderFor, makePeace, offerPeace, acceptPeace, wageOf, diceFactor, CRISIS_TICKS, CAPTURE_TICKS, ROLL_TICKS, P_GOALS, A_HOME, A_MARCH, A_HOLD, A_BATTLE, O_DEFEND, O_NONE, O_RETREAT, partner } from '../src/sim/war';
import { WAGE, WAGE_IDLE, B_TOWER, B_ARCHERY } from '../src/core/constants';
import { buildTower, towerProblem, fortTier, fortSlots, towersOf, costFor, structureOf, towerRule } from '../src/sim/buildings';
towerRule.on=true;   // (watchtowers are out of the game since v166: their rules are still tested here)
import { pTier } from '../src/sim/state';
import { newGrand } from '../src/sim/state';
import { GD_WAR } from '../src/sim/grand';
import { towerRate, TOWER_REACH } from '../src/sim/war';
import { taxRate, FOUND_TAX } from '../src/sim/sim';
import { frontRegions, deployTarget, crisisFoes } from '../src/sim/war';
import { FOUND_TICKS } from '../src/sim/population';
import { coalitions, coalitionName } from '../src/sim/pacts';
import { room, roomy } from '../src/sim/bots';
import { siegeTarget, attackPos, defencePos, CLAIM_TICKS, annex, besideHeld, riderPace, RIDE_SP, ARMY_SP, moveArmy, contested, RECAPTURE } from '../src/sim/war';
import { capitalIn } from '../src/sim/buildings';
import { flagXY } from '../src/sim/regions';
import { settleProblem } from '../src/sim/territory';
import { pace } from '../src/sim/population';
import { capitalsOn } from '../src/sim/realmap';
import { isle } from '../src/sim/state';
import { NP, B_NAVAL, B_EMBASSY } from '../src/core/constants';
import { allyProblem } from '../src/sim/war';
import { treatyProblem, T_ALLY } from '../src/sim/pacts';
import { HEAL_RATE } from '../src/sim/war';
import { waiting, fortUpkeep, FORT_DMG, began, outlook, ARROW_DMG, ARCHER_WAGE, siteOf, castleArchers, blowOf, garrisonOf, GARRISON, GARRISON_TICKS, WORKS_YIELD } from '../src/sim/war';
import { B_WORKS, B_PLANTATION } from '../src/core/constants';
import { pMain } from '../src/sim/state';
import { PRODUCE_TICKS } from '../src/sim/buildings';
import { CASTLE_ARROW } from '../src/sim/defense';
import { R_CASTLE } from '../src/sim/research';
import { MILITIA_HP } from '../src/sim/army';
import { pHp } from '../src/sim/state';
import { WIDTH, PH_FIRE, PH_MELEE, PHASE_TICKS, BATTLE_TICK, ARROW_HIT, ARCHER_ROWS } from '../src/sim/war';
import { bldHp } from '../src/sim/defense';
import { unitAt, SOLDIER_HP, SOLDIER_DMG } from '../src/sim/army';
import { pArch, pArmor } from '../src/sim/state';
import { incomeParts } from '../src/sim/sim';
import { goalsOpen, P_WHITE } from '../src/sim/war';
import { RES_MARKET } from '../src/sim/regions';
import { MARKET_BONUS } from '../src/core/constants';
import { bids } from '../src/sim/territory';

const N = (i: number) => W.nations[i];
const M = () => W.M;
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
function until(ok: () => boolean, max: number){ for (let i=0;i<max;i++){ if (ok()) return i; tick(); } throw new Error('timed out'); }
const S = 40;   // a region's side in tiles
const regionAt = (bx: number, by: number) => by*10+bx+1;
const blockOf = (t: number) => [((t%TW)/S)|0, (((t/TW)|0)/S)|0];

/** A flat grass map cut into square regions, the player and one bot that never thinks of its own. */
function world(rivals=1){
  newWorld(7);
  isLand.fill(1); terr.fill(T_GRASS); pBuild.fill(1);
  W.landTiles=Int32Array.from({ length: NT }, (_, i) => i); W.landCount=NT;
  labelWorld();
  if (!startMatch((TH/2)*TW+TW/2, rivals)) throw new Error('no spawn');
  allocIsles();
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; n.humanProg=-1e9; }
  const names: string[]=[]; for (let by=0;by<7;by++) for (let bx=0;bx<10;bx++) names.push(`R${bx}.${by}`);
  setRegions(t => regionAt(((t%TW)/S)|0, (((t/TW)|0)/S)|0), names);
  census();
}
/** The player's castle region, and regions east of it given to the bot (none with its castle). */
function lands(east=2){
  const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by);
  cedeRegion(home,1);
  const theirs: number[]=[];
  for (let k=1;k<=east;k++){ const r=regionAt(bx+k,by); if (region[N(2).capTile]===r) throw new Error('bot castle in the way'); cedeRegion(r,2); theirs.push(r); }
  census();
  return { home, theirs };
}
/** k soldiers for kingdom o in an army of their own: barracks modules (5 men each) built side by side in region r; `archers` of them archers
    (archer barracks modules after the spearmen's, in the same row: one barracks, one army). */
function army(o: number, k: number, r: number, spot=0, archers=0): Army {
  const n=N(o), spearMods=Math.ceil((k-archers)/5), mods=spearMods+Math.ceil(archers/5), cx=RG.tiles[RG.start[r]+((RG.start[r+1]-RG.start[r])>>1)];
  const q0=((((cx/TW)|0)>>2))*PW+((cx%TW)>>2)+spot*3*PW;
  n.gold=1e6;   // (wages paid: unpaid soldiers lay down their arms)
  const plots: number[]=[];
  for (let i=0;plots.length<mods && i<40;i++){ const q=q0+(i%6)+((i/6)|0)*PW; n.stock=[100,100,100]; if (!placeProblem(n,q,B_BARRACKS) && build(n,q,plots.length<spearMods ? B_BARRACKS : B_ARCHERY)) plots.push(q); }
  if (plots.length<mods) throw new Error('no room for barracks');
  const [x,y]=[(plots[0]%PW)*8+4, ((plots[0]/PW)|0)*8+9];
  for (let i=0;i<k;i++){ const h=makeHuman(n,H_SOLDIER,x+(i%5)-2,y+((i/5)|0)); W.humans.push(h); }
  n.soldierShare=1;
  census(); run(3);   // (a full count: the census counted a slice at a time, maybe before these barracks stood)
  const a=W.armies.find(a => a.o===o && a.plots.includes(plots[0]));
  if (!a) throw new Error('no army');
  return a;
}
/** a declares war on d, and the crisis runs out: war. (The regions are only for the reader: no claims are made.) */
function war(a: number, d: number, _regs: number[]=[]){
  expect(declareWar(a,d)).toBe(true);
  W.crisisAt[a*M()+d]=W.tickN-CRISIS_TICKS; tick();
  expect(W.wars[a*M()+d]).toBe(1);
}

describe('regions', () => {
  it('are the real provinces on Europe, each with its flag inside it and its neighbours both ways', () => {
    newWorld(1,'europe');
    expect(RG.n-1).toBeGreaterThan(500);
    expect(RG.n-1).toBeLessThan(700);
    const names=new Set(RG.names.slice(1)); expect(names.size).toBe(RG.n-1);
    for (const n of ['Tuscany','Crete','Sicily','Thessaly','Peloponnese']) expect(names.has(n)).toBe(true);
    for (let r=1;r<RG.n;r++){
      expect(region[RG.flag[r]]).toBe(r);
      for (const q of RG.adj[r]) expect(RG.adj[q]).toContain(r);
    }
    let none=0, land=0; for (let t=0;t<NT;t++) if (isLand[t]){ land++; if (!region[t]) none++; }
    expect(none).toBe(0);   // (every land tile is a region's: since v113 the specks no region reached are sea)
  });

  it('are controlled only whole (since v107): with another kingdom still holding a tenth, or free land left beside its border, a region is nobody\'s', () => {
    world();
    const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+2,by);
    expect(region[N(2).capTile]).not.toBe(r);
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    for (let i=0;i<tiles.length*0.1;i++) setOwner(tiles[i],2);   // (the bot holds a tenth)
    let k=Math.ceil(tiles.length*0.1);
    for (;k<tiles.length-3;k++) setOwner(tiles[k],1);   // (the player all but three tiles)
    updateRegions(); expect(W.rOwner[r]).toBe(0);
    for (;k<tiles.length;k++) setOwner(tiles[k],1);
    updateRegions(); expect(W.rOwner[r]).toBe(0);   // (the bot's tenth: still nobody's)
    for (let i=0;i<tiles.length*0.1;i++) setOwner(tiles[i],1);
    updateRegions(); expect(W.rOwner[r]).toBe(1); expect(W.rFlag[r]).toBe(1);   // (all of it)
    expect(settleProblem(2,r)).toMatch(/Owned by/);
  });

  it('may be outbid (since v107): settling a region nobody controls pushes into another kingdom\'s ground there, until one holds it all', () => {
    world();
    const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by), r=regionAt(bx+1,by); cedeRegion(home,1);
    if (region[N(2).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    for (const t of tiles) setOwner(t,2);
    for (const t of tiles) if (touches(t,1)) setOwner(t,0);   // (the bot holds it all but the edge by the player)
    census(); updateRegions(); expect(W.rOwner[r]).toBe(0);
    expect(settleProblem(1,r)).toBeNull();
    N(1).gold=1e5; expect(settleRegion(1,r,5e4)).toBe(true);
    until(() => !W.attacks.some(A => !A.done && A.att===1), 20000);
    expect(W.rOwner[r]).toBe(1);   // (it outbid the bot for every tile: the region is the player's)
    expect(tiles.every(t => owner[t]===1)).toBe(true);
  });

  it('outbidding goes free land first, the other\'s only once none is left beside the border, and leaves no pockets of theirs (since v108)', () => {
    world();
    const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by), r=regionAt(bx+1,by); cedeRegion(home,1);
    if (region[N(2).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    tiles.forEach((t,i) => { if (i%3) setOwner(t,2); });   // (the bot holds two thirds, in streaks; the rest is free)
    for (const t of tiles) if (touches(t,1)) setOwner(t,0);
    census(); updateRegions(); expect(W.rOwner[r]).toBe(0);
    N(1).gold=1e5; expect(settleRegion(1,r,5e4)).toBe(true);
    const theirs=() => tiles.filter(t => owner[t]===2).length;
    let ate=0;
    for (let i=0;i<30000 && W.attacks.some(A => !A.done && A.att===1);i++){
      const was=theirs(), freeBeside=touchesFree(1,r);
      tick();
      if (theirs()<was){ expect(freeBeside).toBe(false); ate++; }   // (never while free land lay beside its border)
      for (const t of tiles) if (owner[t]===2){ const x=t%TW; expect([x>0 ? t-1 : -1, x<TW-1 ? t+1 : -1, t-TW, t+TW].some(u => u>=0 && owner[u]===2)).toBe(true); }   // (no lone tile of theirs left)
    }
    expect(ate).toBeGreaterThan(0); expect(W.rOwner[r]).toBe(1);
  });

  it('with another kingdom\'s castle in it can\'t be taken from that kingdom', () => {
    world();
    const r=region[N(2).capTile], tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    for (const t of tiles) if (!owner[t]) setOwner(t,1);
    updateRegions();
    expect(W.rOwner[r]).not.toBe(1);
    expect(owner[N(2).capTile]).toBe(2);
  });
});

describe('settling', () => {
  it('goes a region at a time: one beside the kingdom\'s land, spreading over that region only; what is left comes back once it is full', () => {
    world();
    const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by); cedeRegion(home,1); census();
    const east=regionAt(bx+1,by), far=regionAt(bx+3,by);
    if (region[N(2).capTile]===east || region[N(2).capTile]===far) return;
    expect(settleProblem(1,far)).toMatch(/Not next to your land/);
    expect(settleProblem(1,east)).toBeNull();
    const me=N(1); me.gold=5000; const before=me.tiles, had=new Uint8Array(NT); for (let t=0;t<NT;t++) if (owner[t]===1) had[t]=1;
    queueCommand({ type:'attack', nation:1, tile:RG.tiles[RG.start[east]+5], ratio:1 }); tick();
    expect(W.attacks.some(A => A.reg===east)).toBe(true);
    until(() => !W.attacks.some(A => !A.done && A.att===1), 6000);
    let mine=0, outside=0; for (let i=RG.start[east];i<RG.start[east+1];i++) if (owner[RG.tiles[i]]===1) mine++;
    for (let t=0;t<NT;t++) if (owner[t]===1 && !had[t] && region[t]!==east) outside++;
    expect(mine).toBe(RG.land[east]);   // (all of it)
    expect(outside).toBe(0);            // (and nothing beyond it)
    expect(me.tiles-before).toBe(RG.land[east]);
    expect(me.gold).toBeGreaterThan(5000-RG.land[east]*1.5);   // (the rest came back)
    expect(settleProblem(1,east)).toMatch(/full|yours/);
  });
});

describe('declaring war', () => {
  it('needs a border with them (on land, or across the sea); never on an ally, never twice', () => {
    world(); lands(1);
    expect(bordering(1,2)).toBe(true);
    expect(declareProblem(1,2)).toBeNull();
    W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    expect(declareProblem(1,2)).toMatch(/allies/);
    W.ally[1*M()+2]=W.ally[2*M()+1]=0;
    expect(declareWar(1,2)).toBe(true);
    expect(declareProblem(1,2)).toMatch(/War already declared/);
    expect(declareProblem(2,1)).toMatch(/declared war on you/);
  });

  it('is a crisis of 30 seconds (since v128), with no claims and no answer, and then war; it may be taken back before', () => {
    expect(CRISIS_TICKS).toBe(30*GAME_SPEED*10);
    world(); lands(1);
    queueCommand({ type:'declare', nation:1, target:2 }); tick();
    expect(inCrisis(1,2)).toBe(true);
    run(CRISIS_TICKS-5); expect(inCrisis(1,2)).toBe(true); expect(W.wars[1*M()+2]).toBe(0);
    run(10);
    expect(W.wars[1*M()+2]).toBe(1); expect(began(1,2)).toBe(true);
    world(); lands(1);
    expect(declareWar(2,1)).toBe(true);
    deescalate(2,1);
    run(CRISIS_TICKS+5);
    expect(W.wars[2*M()+1]).toBe(0);
  });
});

describe('armies', () => {
  it('stand at home in a phalanx in front of their barracks, and heal there', () => {
    world(); const { home }=lands(1);
    const a=army(1,20,home);
    run(200);
    expect(a.mode).toBe(A_HOME);
    expect(a.rows.map(r => r.length)).toEqual([WIDTH,WIDTH]);   // (rows of ten)
    const men=W.humans.filter(h => h.o===1 && h.kind===H_SOLDIER);
    const cx=men.reduce((s,h) => s+h.x,0)/men.length, cy=men.reduce((s,h) => s+h.y,0)/men.length;
    for (const h of men) expect(Math.hypot(h.x-cx,h.y-cy)).toBeLessThan(20);
    for (const h of men) h.hp=1;
    run(70*GAME_SPEED*10+5);   // (3 a second since v132: 100 hit points in a little over 33 s, 200 in 67)
    for (const h of men) expect(h.hp).toBeCloseTo(maxHp(h),5);
  });

  it('attack any region of a kingdom at war with us, near or far; are stationed in any region of ours; several may go for one region', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,10,home), b=army(1,10,home,-3);
    expect(armyProblem(1,a.id,'attack',theirs[0])).toMatch(/at war with/);
    expect(armyProblem(1,a.id,'station',theirs[0])).toMatch(/Not your region/);   // (a kingdom we are not at war with: not to be gone into)
    war(1,2,theirs);
    expect(armyProblem(1,a.id,'attack',theirs[1])).toBeNull();   // (not beside anything we hold: it may still be attacked)
    expect(armyProblem(1,a.id,'station',home)).toBeNull();                  // (a region of our own: always)
    expect(armyProblem(1,a.id,'station',theirs[0])).toBeNull();   // (since v157 any region of a party to the war may be gone to)
    expect(orderFor(1,a.id,theirs[0])).toBe('attack'); expect(orderFor(1,a.id,home)).toBe('station');   // (a right-click: the enemy's attacked, ours held)
    expect(armyProblem(1,a.id,'attack',theirs[0])).toBeNull();
    expect(armyOrder(1,a.id,'attack',theirs[0])).toBe(true);
    expect(armyProblem(1,b.id,'attack',theirs[0])).toBeNull();   // (a second army may follow it there: in a battle there it joins the first's ranks)
    expect(a.mode).toBe(A_MARCH);
  });

  it('lower an undefended region\'s flag, occupy it, go on to the next; the war goes on till peace is made', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,16,home);
    war(1,2,theirs);
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_HOLD, 3000);
    const down: number[]=[]; listen({ regionTaken: (r,by) => { if (by===1) down.push(r); } });
    const t0=W.tickN;
    until(() => W.rOcc[theirs[0]]===1, CAPTURE_TICKS*3);
    expect(W.tickN-t0).toBeGreaterThan(CAPTURE_TICKS*0.5);   // (16 men: about the time an army of CAPTURE_MEN takes)
    expect(W.rFlag[theirs[0]]).toBe(0);
    const t=RG.tiles[RG.start[theirs[0]]+10]; expect(owner[t]).toBe(2); expect(occ[t]).toBe(1);
    expect(armyProblem(1,a.id,'attack',theirs[1])).toBeNull();   // the next one is beside ground we hold now
    armyOrder(1,a.id,'attack',theirs[1]);
    until(() => W.rOcc[theirs[1]]===1, CAPTURE_TICKS*4);
    expect(W.wars[1*M()+2]).toBe(1);
    expect(theirs.every(r => W.rOwner[r]===2 && W.rOcc[r]===1)).toBe(true);
    expect(down).toEqual(theirs);
    listen({ regionTaken: () => {} });
  });

  it('fight row against row (since v108): through a melee phase the fighting row takes nobody new; between melee phases it is filled to the combat width from the rows behind', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home), d=army(2,20,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    expect(d.mode).toBe(A_BATTLE);
    const spears=(m: Army) => m.rows.slice(0,m.spearRows).reduce((k,r) => k+r.filter(id => id).length,0);
    let full=0, held=0, gaps=0;
    for (let i=0;i<3000 && a.mode===A_BATTLE && d.mode===A_BATTLE;i++){
      const was=new Map([a,d].map(m => [m,{ ph:m.phase, row:new Set((m.rows[0] ?? []).filter(id => id)) }]));
      tick();
      if (a.mode!==A_BATTLE || d.mode!==A_BATTLE) break;
      for (const m of [a,d]){
        const w=was.get(m)!, row=(m.rows[0] ?? []).filter(id => id); if (!m.spearRows) continue;
        if (w.ph===PH_MELEE && m.phase===PH_MELEE){ expect(row.every(id => w.row.has(id))).toBe(true); held++; if (m.rows[0].some(id => !id)) gaps++; }   // (in the melee: its men, and gaps where they fall)
        else if (w.ph===PH_FIRE){ expect(row.length).toBe(Math.min(WIDTH,spears(m))); full++; }   // (between the melees: a full front)
      }
      expect(W.rFlag[theirs[0]]).toBe(1);   // (no flag moves while they fight)
    }
    expect(full).toBeGreaterThan(0); expect(held).toBeGreaterThan(0); expect(gaps).toBeGreaterThan(0);
  });

  it('heals 3 hit points a second in the field (since v132), and not at all in a battle', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home), d=army(2,10,theirs[0]);
    expect(armyOrder(1,a.id,'station',home)).toBe(true); until(() => a.mode===A_HOLD, 3000);
    const h=W.humans.find(h => h.war===a.id)!, full=maxHp(h);
    h.hp=full/2; run(200); const field=h.hp-full/2;
    expect(field).toBeCloseTo(3*200/(GAME_SPEED*10),5);   // (10 s on the clock: 30)
    war(1,2,theirs); armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    const ws=W.humans.filter(h => h.war===a.id && h.hp>0), before=new Map(ws.map(h => [h.id,h.hp]));
    tick(); for (const m of ws) expect(m.hp).toBeLessThanOrEqual(before.get(m.id)!);   // (nobody heals in a battle)
  });

  it('the winner holds where it fought (since v111): an army caught on its way does not march on after the battle', () => {
    world(); const { home, theirs }=lands(3);
    const a=army(1,30,home), d=army(2,8,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); until(() => d.mode===A_HOLD, 3000);
    expect(armyOrder(1,a.id,'attack',theirs[2])).toBe(true);   // (its way runs through the defended region)
    until(() => a.mode===A_BATTLE, 4000);
    const at=region[((a.y/2)|0)*TW+((a.x/2)|0)];
    until(() => a.mode!==A_BATTLE, 6000);
    expect(d.men).toBe(0);
    run(60);
    expect(a.mode).toBe(A_HOLD); expect(a.path).toHaveLength(0);
    expect(region[((a.y/2)|0)*TW+((a.x/2)|0)]).toBe(at); expect(a.goal).toBe(at);   // (where it fought, that region now its goal)
  });

  it('the player\'s armies go only where they are sent (since v111): no second wave into a region beside the one they hold', () => {
    world(); const { home, theirs }=lands(2);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1); cedeRegion(other,1); census();
    const p=army(1,10,other), e=army(2,15,theirs[0]);
    expect(armyOrder(1,p.id,'station',other)).toBe(true); until(() => p.mode===A_HOLD, 3000);
    war(2,1); expect(armyOrder(2,e.id,'attack',home)).toBe(true);   // (an attack on the region beside it)
    run(400);
    expect(p.goal).toBe(other); expect(region[((p.y/2)|0)*TW+((p.x/2)|0)]).toBe(other);
  });

  it('two enemy armies holding apart in one region go for each other (since v111)', () => {
    world(); const { theirs }=lands(1); const r=theirs[0];
    const [bx,by]=blockOf(N(1).capTile), mine=regionAt(bx,by); cedeRegion(mine,1); census();
    const a=army(1,10,mine), d=army(2,10,r);
    war(1,2,theirs);
    const T=RG.tiles.slice(RG.start[r],RG.start[r+1]), far=T[0], near=T[T.length-1];
    expect(moveArmy(2,d.id,(far%TW)*2+1,((far/TW)|0)*2+1)).toBe(true); until(() => d.mode===A_HOLD, 3000);
    expect(moveArmy(1,a.id,(near%TW)*2+1,((near/TW)|0)*2+1)).toBe(true);
    until(() => a.mode===A_BATTLE && d.mode===A_BATTLE, 4000);
    expect(a.foe).toBe(d.id);
  });

  it('no retreat (since v108): an army in a battle takes no order but reinforcements, and fights until one side is down', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,15,home), d=army(2,15,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    for (const o of ['station','return','attack','defend']) expect(armyProblem(1,a.id,o,home)).toMatch(/no retreat/);
    expect(armyOrder(1,a.id,'station',home)).toBe(false); expect(a.mode).toBe(A_BATTLE);
    until(() => a.mode!==A_BATTLE || d.mode!==A_BATTLE, 6000);
    expect(Math.min(a.men,d.men)).toBe(0);   // (it ended when one side was down)
    if (a.men) expect(armyOrder(1,a.id,'return')).toBe(true);   // (after it, orders again)
  });

  it('defending a region beside one under attack with nobody there march in to defend it (the second wave)', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,15,home), d=army(2,15,theirs[1]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[1]);
    until(() => d.mode===A_HOLD, 3000);
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => d.goal===theirs[0], 200);
    expect(d.order).toBe(O_DEFEND);
  });
});

describe('armies in peace and war', () => {
  it('are stationed in any region of their own in peace, paid the field wage there; home garrisons them for less', () => {
    world(); const { home }=lands(1);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1); cedeRegion(other,1); census();
    const a=army(1,10,home);
    expect(armyOrder(1,a.id,'station',other)).toBe(true);
    until(() => a.mode===A_HOLD, 3000);
    expect(region[(((a.y/2)|0)*TW+((a.x/2)|0))]).toBe(other);
    const man=W.humans.find(h => h.war===a.id)!; expect(wageOf(man)).toBe(WAGE);
    armyOrder(1,a.id,'return'); until(() => a.mode===A_HOME, 3000);
    expect(wageOf(man)).toBe(WAGE_IDLE);
  });

  it('bring a flag down in 10 seconds sitting in the region, whatever their size; the owner raises it again as fast', () => {
    expect(CAPTURE_TICKS).toBe(10*GAME_SPEED*10);
    for (const k of [5, 40]){
      world(); const { home, theirs }=lands(1);
      const a=army(1,k,home);
      war(1,2,theirs);
      armyOrder(1,a.id,'attack',theirs[0]);
      until(() => a.mode===A_HOLD, 3000);
      const t=until(() => W.rOcc[theirs[0]]===1 || W.rOwner[theirs[0]]===1, CAPTURE_TICKS*2);   // (occupied)
      expect(t).toBeGreaterThan(CAPTURE_TICKS*0.9); expect(t).toBeLessThan(CAPTURE_TICKS*1.1);
    }
  });

  it('attack two regions at once with two armies', () => {
    world(); const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by); cedeRegion(home,1);
    const e=regionAt(bx+1,by), s2=regionAt(bx,by+1);
    for (const r of [e,s2]){ if (region[N(2).capTile]===r) return; cedeRegion(r,2); }
    census();
    const a=army(1,10,home), b=army(1,10,home,-3);
    war(1,2);
    expect(armyOrder(1,a.id,'attack',e)).toBe(true);
    expect(armyOrder(1,b.id,'attack',s2)).toBe(true);
    until(() => W.rOcc[e]===1 && W.rOcc[s2]===1, CAPTURE_TICKS*4);
  });

  it('fight with the whole fighting row at once: each man the one opposite him, and men with nobody opposite go for the nearest, three on one at most', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home), d=army(2,3,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    run(50);   // (the lines close, in the first fire phase)
    const foes=new Map<number, number>(); let fighting=0;
    for (const id of a.rows[0]){ const h=W.humans.find(h => h.id===id)!; if (h.foe>=0){ fighting++; foes.set(h.foe,(foes.get(h.foe) ?? 0)+1); } }
    expect(fighting).toBe(9);                                   // (three of ours on each of their three)
    expect([...foes.values()].every(k => k<=3)).toBe(true);
    expect(a.rows[1].every(id => W.humans.find(h => h.id===id)!.foe<0)).toBe(true);   // (the row behind waits)
    // equal rows: every man has the man opposite him
    world(); const l2=lands(1);
    const a2=army(1,10,l2.home), d2=army(2,10,l2.theirs[0]);
    war(1,2,l2.theirs);
    armyOrder(2,d2.id,'defend',l2.theirs[0]); armyOrder(1,a2.id,'attack',l2.theirs[0]);
    until(() => a2.mode===A_BATTLE, 4000);
    run(50);
    const pairs=a2.rows[0].map(id => W.humans.find(h => h.id===id)!.foe);
    expect(new Set(pairs).size).toBe(10); expect(pairs.every(f => d2.rows[0].includes(f))).toBe(true);
  });

  it('a battle goes by phases of three ticks, fire then melee: blows land only in the melee phases, arrows fly only in the fire phases, one a tick a man', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home,0,10), d=army(2,20,theirs[0],0,10);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    expect(a.phase).toBe(PH_FIRE);   // (it begins with fire)
    const swings: number[]=[], arrows: number[]=[], seen: number[]=[];
    listen({ swing: () => { swings.push(a.phase); }, arrowShot: () => { arrows.push(a.phase); } });
    const archers0=W.humans.filter(h => h.arch && h.hp>0 && h.war>=0).length;
    for (let i=0;i<PHASE_TICKS*4-1;i++){ tick(); if (i%PHASE_TICKS===5) seen.push(a.phase); }
    listen({ swing: () => {}, arrowShot: () => {} });
    expect(seen).toEqual([PH_FIRE,PH_MELEE,PH_FIRE,PH_MELEE]);
    expect(swings.length).toBeGreaterThan(40);   // (two rows of ten, three blows each a melee phase, two phases)
    expect(swings.every(p => p===PH_MELEE)).toBe(true);
    expect(arrows.every(p => p===PH_FIRE)).toBe(true);
    expect(arrows.length).toBeGreaterThan(archers0*3*2*0.8); expect(arrows.length).toBeLessThanOrEqual(archers0*3*2);   // (an arrow a tick each, three ticks a phase, two fire phases)
    expect(PHASE_TICKS).toBe(3*BATTLE_TICK); expect(BATTLE_TICK).toBe(GAME_SPEED*7.5);
  });

  it('roll a die for each line every phase (3 battle ticks): 1 is -20%, 3 even, 6 is +20%', () => {
    expect(diceFactor(1)).toBeCloseTo(0.8); expect(diceFactor(3)).toBe(1); expect(diceFactor(6)).toBeCloseTo(1.2); expect(diceFactor(2)).toBeCloseTo(0.9);
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home), d=army(2,20,theirs[0]);
    war(1,2,theirs);
    const rolls: { id: number; t: number; r: number }[]=[];
    listen({ battleRoll: (_o,id,r) => rolls.push({ id, t:W.tickN, r }) });
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    run(ROLL_TICKS*6);
    listen({ battleRoll: () => {} });
    const mine=rolls.filter(r => r.id===a.id), theirsR=rolls.filter(r => r.id===d.id);
    expect(mine.length).toBeGreaterThanOrEqual(5); expect(theirsR.length).toBeGreaterThanOrEqual(5);
    for (let i=1;i<mine.length;i++) expect(mine[i].t-mine[i-1].t).toBe(PHASE_TICKS);
    expect(rolls.every(r => r.r>=1 && r.r<=6)).toBe(true);
  });
});

describe('battle lines', () => {
  it('two lines that meet fight all along: in a melee phase the whole of both fighting rows strikes at once, three times', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,40,home), d=army(2,40,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    until(() => a.phase===PH_FIRE, PHASE_TICKS*2);
    const at=new Map<number, number>(); listen({ swing: () => { at.set(W.tickN,(at.get(W.tickN) ?? 0)+1); } });
    until(() => a.phase===PH_MELEE, PHASE_TICKS+5); run(PHASE_TICKS-1);   // (a whole melee phase)
    listen({ swing: () => {} });
    const swings=[...at.values()].reduce((x,y) => x+y,0);
    expect(at.size).toBe(3);                              // three blows, each struck by the whole row on one tick
    expect(Math.min(...at.values())).toBeGreaterThanOrEqual(17);   // (twenty men in the two fighting rows, nearly all of them at each)
    expect(swings).toBeLessThanOrEqual(20*3);
  });

  it('are reinforced from the barracks: the men waiting there march up and join the back of the phalanx, in a fight too', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home), d=army(2,30,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    expect(armyProblem(1,a.id,'reinforce')).toMatch(/Nobody/);
    // ten new recruits at its barracks
    const q=a.plots[0], n=N(1); n.stock=[100,100,100];
    for (const k of [q+2,q+3]) build(n,k,B_BARRACKS);
    for (let i=0;i<10;i++){ const h=makeHuman(n,H_SOLDIER,(q%PW)*8+4+i%5,((q/PW)|0)*8+10); W.humans.push(h); }
    run(5);
    const x=armyOf(a.id)!;
    expect(waiting(x)).toBeGreaterThanOrEqual(5);
    const before=x.men+x.coming.length;
    expect(armyOrder(1,x.id,'reinforce')).toBe(true);
    expect(x.coming.length).toBeGreaterThan(0);
    until(() => x.coming.length===0 || x.mode===A_HOME, 3000);
    expect(x.mode===A_HOME || x.men>=before-10).toBe(true);   // (they joined its ranks: it may have lost men meanwhile)
  });
});

describe('archers', () => {
  it('train in archer barracks, which join any barracks beside them into one army: 2 of spearmen and 1 of archers make 15 men, 5 of them archers', () => {
    world(); const { home }=lands(1);
    const a=army(1,15,home,0,5), u=unitAt(a.id)!;
    expect(u.cap).toBe(15); expect(u.archCap).toBe(5);
    expect(W.armies.filter(x => x.o===1)).toHaveLength(1);
    const men=u.members, archers=men.filter(h => h.arch);
    expect(archers).toHaveLength(5);
    expect(u.plots.filter(q => pArch[q])).toHaveLength(1);
    // a spearman's hit points (by his armour), weaker blows, the same pay (since v131)
    const s=men.find(h => !h.arch)!, b=archers[0];
    expect(maxHp(b)).toBe(SOLDIER_HP[b.tier]+(b.pad && b.tier===1 ? 20 : 0)); expect(maxHp(s)).toBe(SOLDIER_HP[s.tier]+(s.pad && s.tier===1 ? 20 : 0));   // (an archer's hit points are a spearman's, by his armour: since v131)
    expect(blowOf(b)).toBe(8); expect(blowOf(s)).toBe(20); expect(ARROW_DMG).toBe(15);   // (since v131)
    expect(wageOf(b)).toBeCloseTo(wageOf(s)*ARCHER_WAGE,9);
    // armour on the racks goes to the archers too (since v131): every man of the 15 puts on a piece
    pArmor[2][u.plots[0]]+=15; run(30);
    expect(men.every(h => h.tier===2)).toBe(true);
    expect(maxHp(b)).toBe(160);
    void SOLDIER_DMG;
  });

  it('any mix makes one army: 6 archer barracks beside 2 of spearmen give 30 archers and 10 spearmen', () => {
    world(); const { home }=lands(1);
    const a=army(1,40,home,0,30), u=unitAt(a.id)!;
    expect(u.cap).toBe(40); expect(u.archers).toBe(30); expect(u.members.length-u.archers).toBe(10);
  });

  it('stand at the back: rows of ten, the spearmen\'s first, then an empty row, then the archers\'', () => {
    const shape=(x: Army) => [x.rows.slice(0,x.spearRows).map(r => r.length), x.rows.slice(x.spearRows).map(r => r.length)];
    const arch=(id: number) => W.humans.find(h => h.id===id)!.arch;
    world(); const { home, theirs }=lands(1);
    const a=army(1,25,home,0,5), d=army(2,25,theirs[0],0,15);
    expect(shape(a)).toEqual([[10,10],[5]]);     // 20 spearmen and 5 archers
    expect(shape(d)).toEqual([[10],[10,5]]);     // 10 spearmen and 15 archers
    expect(a.rows.slice(0,2).flat().some(arch)).toBe(false); expect(a.rows[2].every(arch)).toBe(true);
    // the empty row: the archers stand two rows behind the last of the spearmen, the spearmen's rows one behind the other (out in the field:
    // at home they are inside their barracks since v112, where nobody stands in rows)
    expect(armyOrder(1,a.id,'station',home)).toBe(true); expect(armyOrder(2,d.id,'station',theirs[0])).toBe(true);
    until(() => a.mode===A_HOLD && d.mode===A_HOLD, 3000);
    run(150);
    const along=(x: Army, r: number) => { let s=0, k=0; for (const id of x.rows[r]){ const h=W.humans.find(h => h.id===id)!; s+=(h.x-x.x)*x.fx+(h.y-x.y)*x.fy; k++; } return s/k; };
    expect(along(a,0)-along(a,1)).toBeCloseTo(2.6,0); expect(along(a,1)-along(a,2)).toBeCloseTo(5.2,0);
    expect(along(d,0)-along(d,1)).toBeCloseTo(5.2,0); expect(along(d,1)-along(d,2)).toBeCloseTo(2.6,0);
    // out of a battle the rows close up: a fallen man's place is taken from the last row of his kind
    const dead=a.rows[0].slice(0,3); for (const id of dead) W.humans.find(h => h.id===id)!.hp=0;
    run(BOOK+2);   // (an army at home is counted afresh every BOOK ticks)
    expect(shape(a)).toEqual([[10,7],[5]]);
    // with the spearmen gone the archers are the front
    for (const id of a.rows.slice(0,2).flat()) W.humans.find(h => h.id===id)!.hp=0;
    run(BOOK+2);
    expect(shape(a)).toEqual([[],[5]]);
  });

  it('shoot from the two archer rows nearest the front only (twenty at most), and half their arrows miss', () => {
    expect([ARROW_HIT, ARCHER_ROWS]).toEqual([0.5, 2]);
    world(); const { home, theirs }=lands(1);
    const a=army(1,50,home,0,40), d=army(2,30,theirs[0]);
    for (const h of W.humans) if (h.war===d.id) h.hp=1e6;   // (nobody falls: the volleys are what is counted)
    war(1,2,theirs);
    let shots=0; listen({ arrowShot: () => { shots++; } });
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    until(() => (W.tickN-a.since)%(PHASE_TICKS*2)===PHASE_TICKS*2-1, PHASE_TICKS*2+1);
    const hp=W.humans.filter(h => h.war===d.id).reduce((t,h) => t+h.hp,0);
    shots=0; run(PHASE_TICKS);
    listen({ arrowShot: () => {} });
    expect(shots).toBe(20*3);   // (forty archers in four rows: the front two shoot, three volleys)
    const lost=hp-W.humans.filter(h => h.war===d.id).reduce((t,h) => t+h.hp,0);
    expect(lost/(shots*ARROW_DMG)).toBeGreaterThan(0.3); expect(lost/(shots*ARROW_DMG)).toBeLessThan(0.75);   // (about half land, by the line's die)
  });

  it('shoot only in the fire phases, a volley a tick, from the two archer rows nearest the front; no arrows without a fight', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,25,home,0,15), d=army(2,15,theirs[0]);
    war(1,2,theirs);
    let shots=0; listen({ arrowShot: () => { shots++; } });
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    until(() => (W.tickN-a.since)%(PHASE_TICKS*2)===PHASE_TICKS*2-1, PHASE_TICKS*2+1);   // (the last tick before a fire phase)
    shots=0; run(PHASE_TICKS);
    expect(shots).toBeGreaterThanOrEqual(15*3-3); expect(shots).toBeLessThanOrEqual(15*3);   // (fifteen archers, three volleys)
    shots=0; run(PHASE_TICKS); expect(shots).toBe(0);                                           // (the melee phase: no arrows)
    expect(ARROW_DMG).toBe(15);
    world(); const l2=lands(1); army(1,15,l2.home,0,10);
    shots=0; run(PHASE_TICKS*3); expect(shots).toBe(0);
    listen({ arrowShot: () => {} });
  });

  it('with the enemy upon them fight hand to hand and do not shoot, while the archers\' rows behind shoot on; the enemy comes to them', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home), d=army(2,20,theirs[0],0,20);   // spearmen against archers alone
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    const [dx0,dy0]=[d.x,d.y];
    until(() => a.phase===PH_MELEE, PHASE_TICKS+5); until(() => a.phase===PH_FIRE, PHASE_TICKS+5);
    expect(Math.hypot(d.x-dx0,d.y-dy0)).toBeLessThan(0.5);        // (the archers held their ground: the spearmen came up)
    expect(Math.hypot(a.x-d.x,a.y-d.y)).toBeLessThan(4);
    const front=new Set(d.rows[0]), by=new Map<number, number>();
    listen({ arrowShot: (x0,y0) => { let b=-1, bd=9; for (const h of W.humans) if (h.o===2 && h.arch && h.hp>0){ const dd=Math.hypot(h.x-x0,h.y-3-y0); if (dd<bd){ bd=dd; b=h.id; } } by.set(b,(by.get(b) ?? 0)+1); } });
    run(PHASE_TICKS-1);
    listen({ arrowShot: () => {} });
    expect([...by.keys()].some(id => front.has(id))).toBe(false);   // (the row in the melee looses nothing)
    expect(by.size).toBeGreaterThan(5);                              // (the row behind it shoots)
  });

  it('archers against archers stay where they are and shoot: nobody closes, nobody strikes', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,20,home,0,20), d=army(2,20,theirs[0],0,20);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    const gap=Math.hypot(a.x-d.x,a.y-d.y); let swings=0, shots=0;
    listen({ swing: () => { swings++; }, arrowShot: () => { shots++; } });
    run(PHASE_TICKS*2);
    listen({ swing: () => {}, arrowShot: () => {} });
    expect(Math.hypot(a.x-d.x,a.y-d.y)).toBeCloseTo(gap,3);
    expect(swings).toBe(0); expect(shots).toBeGreaterThan(60);
  });
});

describe('orders', () => {
  it('a reinforcement rides half as fast again as an army marches, as fast over the water as over open land (since v115)', () => {
    world(); const { home }=lands(1); army(1,10,home);
    const h=W.humans.find(m => m.o===1 && m.kind===1)!, t=((h.y/2)|0)*TW+((h.x/2)|0);
    const was=terr[t]; terr[t]=T_GRASS; const onLand=riderPace(h);
    isLand[t]=0; const atSea=riderPace(h); isLand[t]=1; terr[t]=was;
    expect(RIDE_SP).toBeCloseTo(ARMY_SP*1.5,9); expect(ARMY_SP).toBeCloseTo(6*1.15*1.25,9);   // (25% quicker since v166)
    expect(onLand).toBeCloseTo(RIDE_SP/Math.sqrt(TMULT[T_GRASS] || 1),9); expect(atSea).toBeCloseTo(RIDE_SP,9);
  });



  it('a second army sent where one of ours is fighting joins the battle: its men take places in the first one\'s lines, by the priority law; it stays merged while they share the region, and leaves when given an order', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,10,home), b=army(1,10,home,1,5), d=army(2,40,theirs[0]);
    for (const h of W.humans) if (h.war===d.id) h.hp=1e6;   // (the battle goes on until the test ends it)
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    for (const h of W.humans) if (h.war===a.id) h.hp=1e6;   // (nor is the first army beaten meanwhile)
    expect(armyProblem(1,b.id,'attack',theirs[0])).toBeNull();
    expect(armyOrder(1,b.id,'attack',theirs[0])).toBe(true);
    until(() => b.host===a.id, 6000);
    expect(a.guests).toContain(b.id); expect(b.men).toBe(0);
    expect(armyProblem(1,b.id,'return')).toMatch(/no retreat/);   // (merged into a battle: it fights to the end with it, since v108)
    until(() => b.lent.length===10, 600);   // (the stragglers ride up and fall in too)
    const lent=new Set(b.lent);
    for (const id of lent) expect(W.humans.find(h => h.id===id)!.war).toBe(a.id);
    run(5);
    const rows=a.rows.map(r => r.filter(id => id).map(id => W.humans.find(h => h.id===id)!));
    expect(rows.flat().filter(h => lent.has(h.id)).length).toBe(10);   // all in the host's lines
    rows.forEach((r,i) => { for (const h of r) expect(!!h.arch).toBe(i>=a.spearRows); });   // spearmen in the front rows (line 1), archers behind them (line 4)
    // the fight is over: the two hold the region they were sent to, still as one
    for (const h of W.humans) if (h.war===d.id) h.hp=0;
    until(() => a.mode===A_HOLD, 300); run(20);
    expect(b.host).toBe(a.id);
    // an order for the guest: it takes its men back and goes (nobody else is moved)
    expect(armyOrder(1,b.id,'station',home)).toBe(true);
    expect(b.host).toBe(-1); expect(a.guests).toHaveLength(0);
    for (const id of lent) expect(W.humans.find(h => h.id===id)!.war).toBe(b.id);
    expect(b.goal).toBe(home); expect(a.goal).toBe(theirs[0]);
  });

  it('two armies holding one region merge for as long as they share it; the host moving on leaves the guest holding where it stands', () => {
    world(); const { home }=lands(1);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1); cedeRegion(other,1); census();
    const a=army(1,10,home), b=army(1,10,home,-3);
    armyOrder(1,a.id,'station',other); until(() => a.mode===A_HOLD, 3000);
    armyOrder(1,b.id,'station',other);
    until(() => b.host===a.id || a.host===b.id, 3000);
    const [H,G]=b.host===a.id ? [a,b] : [b,a];   // (the older army hosts)
    expect(G.men).toBe(0); run(10); expect(H.men).toBe(20);   // (one phalanx of twenty)
    armyOrder(1,H.id,'return');
    run(10);
    expect(G.host).toBe(-1); expect(G.mode).toBe(A_HOLD); expect(G.goal).toBe(other);   // (not rerouted: it holds the region it was sent to)
    expect(G.men).toBe(10);
  });

  it('Reinforce all: every army out sends for the men waiting at its barracks, none of them rerouted', () => {
    world(); const { home, theirs }=lands(2);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1); cedeRegion(other,1); census();
    const a=army(1,10,home), b=army(1,10,home,-3);
    armyOrder(1,a.id,'station',other); armyOrder(1,b.id,'station',home);
    until(() => a.mode===A_HOLD && b.mode===A_HOLD, 3000);
    for (const x of [a,b]) for (let i=0;i<3;i++){ const u=W.humans.find(h => h.o===1 && h.war===x.id)!; u.war=-1; }   // (three of each wait at the barracks, as the newly trained and the healed do)
    expect(waiting(a)).toBe(3); expect(waiting(b)).toBe(3);
    const goals=[a.goal,b.goal];
    queueCommand({ type:'reinforceAll', nation:1 }); tick();
    for (const x of [a,b]) expect(W.humans.filter(h => h.o===1 && h.war===x.id).length).toBe(10);   // (all called up: they stood beside it, so they are in its ranks at once)
    expect(waiting(a)+waiting(b)).toBe(0);
    expect([a.goal,b.goal]).toEqual(goals);
    void theirs;
  });

  it('a bot at war sends for the men waiting at an army\'s barracks', () => {
    world(); const { theirs }=lands(2);
    const d=army(2,10,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); until(() => d.mode===A_HOLD, 3000);
    for (let i=0;i<3;i++){ const u=W.humans.find(h => h.o===2 && h.war===d.id)!; u.war=-1; }
    const B=N(2); B.nextThink=0; B.nextWar=1e9; B.nextOffer=1e9; B.gold=1e6;
    tick();
    expect(W.humans.filter(h => h.o===2 && h.war===d.id).length).toBe(10);
  });

  it('the defender\'s armies reinforce one another in a battle the same way', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,30,home), d1=army(2,5,theirs[0]), d2=army(2,15,theirs[1]);
    for (const h of W.humans) if (h.war===a.id) h.hp=1e6;
    war(1,2,theirs);
    armyOrder(2,d1.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => d1.mode===A_BATTLE, 4000);
    for (const h of W.humans) if (h.war===d1.id) h.hp=1e6;
    expect(armyOrder(2,d2.id,'defend',theirs[0])).toBe(true);
    until(() => d2.host===d1.id, 6000);
    expect(d1.guests).toContain(d2.id);
  });

  it('an attacker is stationed in a region it occupies, to keep it: the owner can\'t raise the flag while it stands there', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,15,home);
    war(1,2,[theirs[0],theirs[1]]);
    occupyRegion(theirs[0],1);
    expect(armyProblem(1,a.id,'station',theirs[0])).toBeNull();
    expect(armyProblem(1,a.id,'attack',theirs[0])).toMatch(/Already yours/);
    expect(armyOrder(1,a.id,'station',theirs[0])).toBe(true);
    expect(a.enemy).toBe(2);
    until(() => a.mode===A_HOLD, 4000);
    expect(W.rOcc[theirs[0]]).toBe(1);
  });
});

describe('watchtowers (since v121: four places a region, built one at a time)', () => {
  it('stand at four places round a region\'s works, one at a time for 10 wood, 50 stone and 30 copper (15% dearer every four), no upkeep (since v132)', () => {
    world(); const { home: castle }=lands(1);
    const n=N(1); n.stock=[10,50,30];
    expect(towerProblem(n,fortSlots(castle).find(k => k>=0) ?? -1)).toBeTruthy();   // (a capital's region defends itself: its castle)
    const [bx,by]=blockOf(n.capTile), home=regionAt(bx,by+1); cedeRegion(home,1); census();
    const slots=fortSlots(home).filter(k => k>=0);
    expect(slots.length).toBeGreaterThanOrEqual(2); expect(new Set(slots).size).toBe(slots.length);
    const site=RG.site[home];
    if (site>=0) for (const q of slots){ const sx=site%PW, sy=(site/PW)|0, x=q%PW, y=(q/PW)|0; expect(x<sx || x>sx+1 || y<sy || y>sy+1).toBe(true); expect(Math.max(Math.abs(x-sx-0.5),Math.abs(y-sy-0.5))).toBeLessThan(5); }   // (round the works, never on them)
    expect(buildTower(n,slots[0])).toBe(true);
    expect(n.stock).toEqual([0,0,0]);
    expect(pType[slots[0]]).toBe(B_TOWER); expect(towersOf(home)).toEqual([slots[0]]); expect(fortTier(home)).toBe(1);   // (each tower counts one: since v132)
    n.stock=[100,100,100];
    expect(buildTower(n,slots[0])).toBe(false);   // (one a place)
    const off=slots[0]+PW*6; if (!slots.includes(off)) expect(buildTower(n,off)).toBe(false);   // (only at the four places)
    census(); expect(costFor(n,structureOf(B_TOWER)!)[1]).toBeGreaterThan(50);
    expect(buildTower(n,slots[1])).toBe(true); expect(towersOf(home).length).toBe(2);
    run(12); expect(fortUpkeep(1)).toBe(0); expect(incomeParts(n).towers).toBe(0);
    expect(fortTier(home)).toBe(2);
  });

  it('slow the capture of their region by 40% each, shoot an invader for 25 every 3 seconds, and are torn down when it is occupied (since v132)', () => {
    for (const tier of [1]){
      world(); const { home, theirs }=lands(1);
      const n2=N(2), slots=fortSlots(theirs[0]).filter(k => k>=0);
      for (const q of slots){ n2.stock=[100,100,100]; expect(buildTower(n2,q)).toBe(true); pTier[q]=tier; }
      const ft=fortTier(theirs[0]); expect(ft).toBe(slots.length);
      const a=army(1,30,home);
      for (const h of W.humans) if (h.war===a.id || h.o===1) h.hp=1e6;   // (they don't die of the shots: the time is what is measured)
      war(1,2,theirs);
      const shots: number[]=[]; listen({ towerShot: () => shots.push(W.tickN) });
      armyOrder(1,a.id,'attack',theirs[0]);
      until(() => a.mode===A_HOLD, 3000);
      const t=until(() => W.rOcc[theirs[0]]===1 || W.rOwner[theirs[0]]===1, CAPTURE_TICKS*4);
      listen({ towerShot: () => {} });
      expect(t).toBeGreaterThan(CAPTURE_TICKS*(1+0.4*ft)*0.9); expect(t).toBeLessThan(CAPTURE_TICKS*(1+0.4*ft)*1.1);
      const volleys=[...new Set(shots)];
      expect(volleys.length).toBeGreaterThan(3);
      for (const v of volleys) expect(shots.filter(s => s===v).length).toBe(slots.length);   // (every tower by itself)
      for (let i=1;i<volleys.length;i++) expect(volleys[i]-volleys[i-1]).toBe(ROLL_TICKS);
      expect(FORT_DMG[tier]).toBe(25);   // (×12.5 since v131, with the men's hit points)
      if (W.rOcc[theirs[0]]===1) expect(slots.every(q => pType[q]!==B_TOWER)).toBe(true);   // (occupied: its towers are gone)
    }
  });
});

describe('v132', () => {
  it('a wounded man heals 3 hit points a second at home and on the march, but not while his army occupies a province', () => {
    expect(HEAL_RATE).toBe(3);
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home); run(20);
    const h=W.humans.find(m => m.war<0 && m.o===1 && m.kind===1 && !m.militia && W.armies.some(x => x.id===a.id))!;
    const men=W.humans.filter(m => m.o===1 && m.kind===1 && !m.militia);
    for (const m of men) m.hp=50;
    run(GAME_SPEED*10*2);   // (2 s on the clock)
    expect(h.hp).toBeGreaterThan(55); expect(h.hp).toBeLessThan(57.5);
    for (const m of men) m.hp=1e6;
    war(1,2,theirs); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOcc[theirs[0]]===1, CAPTURE_TICKS*4);
    const out=W.humans.filter(m => m.war===a.id); for (const m of out) m.hp=50;
    run(GAME_SPEED*10*2);
    expect(out.every(m => m.hp===50 || m.hp<=0)).toBe(true);   // (occupying: no healing)
  });
});

describe('watchtowers of an occupied region', () => {
  it('neither shoot its occupier nor slow its owner who comes to take it back', () => {
    world(); const { home, theirs }=lands(2);
    const n2=N(2); for (const q of fortSlots(theirs[0]).filter(k => k>=0)){ n2.stock=[100,100,100]; expect(buildTower(n2,q)).toBe(true); pTier[q]=2; }
    const a=army(1,30,home), d=army(2,20,theirs[1]);
    for (const h of W.humans) if (h.o===1 || h.o===2) h.hp=1e6;
    war(1,2,theirs);
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOcc[theirs[0]]===1, CAPTURE_TICKS*5);
    armyOrder(1,a.id,'return'); until(() => a.mode===A_HOME, 4000);
    const shots: number[]=[]; listen({ towerShot: () => shots.push(W.tickN) });
    armyOrder(2,d.id,'defend',theirs[0]);
    until(() => d.mode===A_HOLD, 3000);
    const t=until(() => !W.rOcc[theirs[0]], CAPTURE_TICKS*5);
    listen({ towerShot: () => {} });
    expect(t).toBeLessThan(CAPTURE_TICKS/RECAPTURE*1.1);   // (no fort against its owner: 30% faster, as any retaking)
    expect(shots.length).toBe(0);
  });
});

describe('1v1 and 2v2: one war, and a region taken is the taker\'s at once (v199)', () => {
  it('a region an army takes in a 1v1 is its kingdom\'s there and then, whole: nothing occupied, nothing burnt, its works and barracks with it', () => {
    world(); const { home, theirs }=lands(1);
    const D=N(2); D.gold=1e6;
    let pq=-1, bq=-1;
    for (let q=0;q<NP && (pq<0 || bq<0);q++){ if (region[pCenter[q]]!==theirs[0]) continue; D.stock=[100,100,100];
      if (pq<0 && !placeProblem(D,q,B_PLANTATION) && build(D,q,B_PLANTATION)) pq=q; else if (bq<0 && !placeProblem(D,q,B_BARRACKS) && build(D,q,B_BARRACKS)) bq=q; }
    expect(pq).toBeGreaterThanOrEqual(0); expect(bq).toBeGreaterThanOrEqual(0);
    const a=army(1,10,home);
    war(1,2,theirs); W.mode='duel';
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOwner[theirs[0]]===1, CAPTURE_TICKS*4);
    expect(W.rOcc[theirs[0]]).toBe(0); expect(W.rFlag[theirs[0]]).toBe(1);
    expect(pOwner[pq]).toBe(1); expect(pType[pq]).toBe(B_PLANTATION); expect(pBurn[pq]).toBeLessThanOrEqual(0);
    expect(pOwner[bq]).toBe(1); expect(pType[bq]).toBe(B_BARRACKS); expect(pBurn[bq]).toBeLessThanOrEqual(0);   // (the barracks too: empty, for its new owner)
    run(5); expect(W.armies.some(x => x.o===1 && x.plots.includes(bq))).toBe(true);
  });

  it('in the Grand Ducat\'s world war too (v200): a region taken across the sides is the taker\'s at once', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home);
    war(1,2,theirs);
    W.gd=newGrand(W.M); W.gd.phase=GD_WAR; W.gd.side[1]=1; W.gd.side[2]=2;
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOwner[theirs[0]]===1, CAPTURE_TICKS*4);
    expect(W.rOwner[theirs[0]]).toBe(1); expect(W.rOcc[theirs[0]]).toBe(0);
  });

  it('an army at home in the barracks of a region an enemy is taking comes out to fight for it, before it is lost', () => {
    world(); const { home, theirs }=lands(1);
    const b=army(2,5,theirs[0]);
    const a=army(1,15,home);
    war(1,2,theirs); W.mode='duel';
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => b.mode!==A_HOME || W.rOwner[theirs[0]]===1, CAPTURE_TICKS*4);
    expect(W.rOwner[theirs[0]]).toBe(2);
    expect(b.mode).not.toBe(A_HOME);
  });
});

describe('taking regions', () => {
  it('a region occupied loses nothing (since v102): its barracks stand and keep their army for the owner, but no recruit trains there; what it makes goes to the occupier', () => {
    world(); const { home, theirs }=lands(1);
    const b=army(2,5,theirs[0]), bq=b.plots[0];
    const D=N(2); D.stock=[100,100,100];
    let pq=-1; for (let q=0;q<NP && pq<0;q++) if (region[pCenter[q]]===theirs[0] && !placeProblem(D,q,B_PLANTATION) && build(D,q,B_PLANTATION)) pq=q;
    const a=army(1,20,home);
    war(1,2,theirs);
    occupyRegion(theirs[0],1); run(5);
    expect(pType[bq]).toBe(B_BARRACKS); expect(pBurn[bq]).toBeLessThanOrEqual(0); expect(pOwner[bq]).toBe(2);   // (nothing burns)
    const u=unitAt(bq)!; expect(u).toBeDefined(); expect(occupiedUnit(u)).toBe(true);           // (its army still stands, for kingdom 2)
    expect(armyOf(b.id)).toBeDefined();
    D.soldierShare=1; D.gold=1e5; run(200);
    expect(W.humans.some(h => h.o===2 && h.site===bq && h.task!==0 && h.kind===0)).toBe(false);   // (nobody walks there to train)
    if (pq>=0){ const w1=N(1).stock[0]; let toOwner=0; listen({ produced: (q,o) => { if (q===pq && o===2 && W.rOcc[theirs[0]]===1) toOwner++; } }); run(PRODUCE_TICKS+5); listen({ produced: () => {} }); expect(N(1).stock[0]).toBeGreaterThan(w1); expect(toOwner).toBe(0); }   // (its plantation works for the occupier, never its owner)
    void a;
  });

  it('an army\'s quality is the average tier of its men (an elite counts as tier 4); its strength their worth', () => {
    const man=(tier: number, elite=0, arch=false) => ({ tier, elite, arch, hp:1, kind:1, militia:false, pad:false }) as unknown as Human;
    expect(qualityOf(Array(5).fill(0).map(() => man(1,4))).level).toBe(3);   // (five elites: elite)
    const mix=[...Array(5).fill(0).map(() => man(1,4)), ...Array(5).fill(0).map(() => man(1))];
    expect(qualityOf(mix).avg).toBe(2.5); expect(qualityOf(mix).level).toBe(2);
    expect(qualityOf([man(1),man(1),man(2),man(2)]).level).toBe(0);   // (1.5: low)
    expect(qualityOf([man(2),man(2)]).level).toBe(1);                 // (2: medium)
    expect(qualityOf([man(3),man(1),man(1,0,true)]).str).toBe(200+100+100);   // (their hit points: since v131)
    expect(qualityOf([]).level).toBe(-1);
  });

  it('a region given up in a peace hands over its buildings, but not its barracks: they burn', () => {
    world(); const { theirs }=lands(1);
    const b=army(2,5,theirs[0]), bq=b.plots[0];
    war(1,2,theirs);
    occupyRegion(theirs[0],1); makePeace(1,2,true);
    expect(W.rOwner[theirs[0]]).toBe(1);
    expect(pType[bq]===B_BARRACKS && pOwner[bq]===1 && pBurn[bq]<=0).toBe(false);
  });

  it('a capital\'s region is never handed over in a peace, only stormed; it defends itself as a fort of tier 4, for nothing', () => {
    world();
    const [bx,by]=blockOf(N(2).capTile), bh=regionAt(bx,by); cedeRegion(bh,2);
    const mine=RG.adj[bh][0]; cedeRegion(mine,1); census();
    const other=RG.adj[bh].find(r => r!==mine && !RG.adj[mine].includes(r) && r!==region[N(1).capTile])!; cedeRegion(other,2); census();
    expect(fortTier(bh)).toBe(4); expect(CASTLE_ARROW).toEqual([0,15,22.5,30]); void FORT_DMG;
    run(12); expect(fortUpkeep(2)).toBe(0);
    war(1,2);
    occupyRegion(bh,1); occupyRegion(other,1);
    makePeace(1,2,true);
    expect(W.rOwner[bh]).toBe(2); expect(W.rOcc[bh]).toBe(0);
    expect(N(2).alive).toBe(true);
  });

  it('a bot that loses one battle doesn\'t give up a chain of regions: a peace hands over only what was occupied', () => {
    world(); const { home, theirs }=lands(3);
    const a=army(1,40,home), d=army(2,8,theirs[0]);
    const B=N(2); B.nextThink=0; B.nextWar=1e9; B.nextOffer=0;
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOcc[theirs[0]]===1 || !W.wars[1*M()+2], CAPTURE_TICKS*6);
    run(1200);
    expect(W.rOwner[theirs[1]]).toBe(2); expect(W.rOwner[theirs[2]]).toBe(2);   // (whatever it offered: the rest are still its)
  });
});

describe('occupations shared (since v105)', () => {
  it('a region one attacker occupies is not taken by another, unless the two are at war: then it is taken as a flag is', () => {
    world(2); const { theirs }=lands(2); const r=theirs[0];
    const [bx,by]=blockOf(N(1).capTile), h3=regionAt(bx,by+1), h4=regionAt(bx+1,by+1); expect(capitalIn(h3)+capitalIn(h4)).toBe(0); cedeRegion(h3,3); cedeRegion(h4,3); census();   // (beside the player's home and the bot's region both)
    const a3=army(3,10,h3);
    war(1,2); war(3,2);
    occupyRegion(r,1); expect(W.rOcc[r]).toBe(1);
    expect(armyProblem(3,a3.id,'attack',r)).toMatch(/Held by/);   // (no order for it)
    const [fx,fy]=flagXY(r); expect(moveArmy(3,a3.id,fx,fy)).toBe(true);
    until(() => a3.mode===A_HOLD && region[((a3.y/2)|0)*TW+((a3.x/2)|0)]===r, 4000);
    run(CAPTURE_TICKS*3);
    expect(W.rOcc[r]).toBe(1);   // (co-belligerents: it stays the first one's)
    war(3,1);
    until(() => W.rOcc[r]===3, CAPTURE_TICKS*2);   // (at war with its occupier: taken)
    expect(W.rTake[r]).toBe(0);
  });
  it('a big army sent home after the peace brings every man home, the tail of its column too, over foreign ground (since v106)', () => {
    world(); const { home, theirs }=lands(3);
    const a=army(1,30,home); war(1,2);
    const far=theirs[2]; expect(armyOrder(1,a.id,'attack',far)).toBe(true);
    until(() => a.mode===A_HOLD, 6000);
    makePeace(1,2);
    expect(a.order).toBe(O_RETREAT);   // (since v124 on their ground at the peace: it falls back to the nearest of its own, and waits there)
    until(() => a.mode===A_HOLD, 4000);
    expect(owner[tileOf(a.x,a.y)]).toBe(1); expect(a.order).toBe(O_NONE);
    expect(armyOrder(1,a.id,'return')).toBe(true);   // (the Home order)
    until(() => a.mode===A_HOME, 4000);
    const men=W.humans.filter(h => h.o===1 && h.kind===H_SOLDIER && h.hp>0);
    expect(men.length).toBe(30);
    run(400);
    for (const h of men){ expect(h.war).toBe(-1); expect(owner[((h.y/2)|0)*TW+((h.x/2)|0)]).toBe(1); }   // (all of them home, on their own ground)
  });
  it('a contested region (since v107) is nobody\'s, but in a war an army alone there occupies it, and at the peace it goes whole to the occupier', () => {
    world(); const { home }=lands(0);
    const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+1,by); if (region[N(2).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    tiles.forEach((t,i) => setOwner(t,i%2 ? 1 : 2)); census(); updateRegions();
    expect(W.rOwner[r]).toBe(0); expect(contested(r)).toBe(true);
    const a=army(1,10,home); war(1,2);
    expect(armyOrder(1,a.id,'attack',r)).toBe(true);
    until(() => W.rOcc[r]===1, 6000);
    expect(tiles.filter(t => owner[t]===2).every(t => occ[t]===1)).toBe(true);   // (the enemy's ground there held)
    makePeace(1,2);   // (white peace: it goes all the same)
    expect(W.rOwner[r]).toBe(1); expect(tiles.every(t => owner[t]===1)).toBe(true);
  });
  it('a contested region is open to both sides (since v157): a right-click sends the player\'s army there, to hold his ground or take the enemy\'s', () => {
    world(); const { home }=lands(0);
    const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+1,by); if (region[N(2).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    tiles.forEach((t,i) => setOwner(t,i%2 ? 1 : 2)); census(); updateRegions();
    const a=army(1,10,home);
    expect(orderFor(1,a.id,r)).toBe('station'); expect(armyProblem(1,a.id,'station',r)).toBeNull();   // (in peace: his own ground there, to hold)
    war(1,2);
    expect(orderFor(1,a.id,r)).toBe('attack');   // (before v157 the player's right-click asked 'station' here, refused as an unclaimed region)
    expect(armyOrder(1,a.id,orderFor(1,a.id,r),r)).toBe(true);
    until(() => W.rOcc[r]===1, 6000);
    makePeace(1,2);
    expect(W.rOwner[r]).toBe(1);   // (the whole region his)
  });
  it('a contested region with any of the enemy\'s land in it is occupied whatever their shares; one with a neutral\'s land too is not (since v196)', () => {
    world(2); const { home }=lands(0);
    const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+1,by); if (region[N(2).capTile]===r || region[N(3).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    // a tenth each to us and the enemy, the rest free: both of us can take it, and at the peace it is the taker's, whole
    tiles.forEach((t,i) => setOwner(t,i%10===0 ? 1 : i%10===1 ? 2 : 0)); census(); updateRegions();
    expect(W.rOwner[r]).toBe(0); expect(contested(r)).toBe(true);
    const a=army(1,10,home); war(1,2);
    expect(orderFor(1,a.id,r)).toBe('attack'); expect(armyProblem(1,a.id,'attack',r)).toBeNull();
    // a neutral's land there as well: not ours to occupy (in the peace it would go whole to us, theirs with it); sent, the army only holds there
    const nt=tiles.find(t => !owner[t])!; setOwner(nt,3); census(); updateRegions();
    expect(armyProblem(1,a.id,'attack',r)).toMatch(/has land there/);
    expect(orderFor(1,a.id,r)).toBe('station');
    expect(armyOrder(1,a.id,'station',r)).toBe(true);
    until(() => a.mode===A_HOLD, 6000); run(CAPTURE_TICKS*3);
    expect(W.rOcc[r]).toBe(0);
    // the neutral gone from it: it is taken, and goes whole to us at the peace
    setOwner(nt,0); census(); updateRegions();
    expect(armyProblem(1,a.id,'attack',r)).toBeNull();
    until(() => W.rOcc[r]===1, CAPTURE_TICKS*4);
    makePeace(1,2);
    expect(W.rOwner[r]).toBe(1); expect(tiles.every(t => owner[t]===1)).toBe(true);
  });
  it('a capital on the shore is held from dry ground of its region, never from the sea', () => {
    newWorld(5,'europe-s'); 
    for (const n of W.nations.slice(1)){ if (n.capTile<0) continue; const r=region[n.capTile], [x,y]=siteOf(r), t=((y/2)|0)*TW+((x/2)|0); expect(isLand[t]).toBe(1); expect(region[t]).toBe(r); }
  });
});

describe('sieges', () => {
  /** The bot's castle region, a region of the player's beside it, an army of k there, and war for the castle region. */
  const siege = (k: number) => {
    world();
    const [bx,by]=blockOf(N(2).capTile), bh=regionAt(bx,by); cedeRegion(bh,2);
    const mine=RG.adj[bh][0]; cedeRegion(mine,1); census();
    const a=army(1,k,mine);
    war(1,2,[bh]);
    return { a, bh, q:N(2).capPlot };
  };
  it('the two-way siege (since v108): an army before the castle fights first, alone, the garrison staying in; then the garrison sallies', () => {
    const { a, bh, q }=siege(30);
    N(2).humanProg=-1e9;
    const d=army(2,10,bh); expect(armyOrder(2,d.id,'defend',bh)).toBe(true);
    until(() => d.mode===A_HOLD, 3000);
    armyOrder(1,a.id,'attack',bh);
    until(() => a.mode===A_BATTLE, 3000); expect(a.foe).toBe(d.id);
    while (d.men>0){ tick(); expect(W.armies.some(x => x.o===2 && x.garrison)).toBe(false); expect(d.host).toBe(-1); }   // (the garrison stays in)
    void q;
    until(() => W.armies.some(x => x.o===2 && x.garrison && x.mode===A_BATTLE), 600);   // (the field army gone: the siege battle)
  });

  it('the two-way siege (since v108): an army coming to the castle\'s help pauses the siege battle: the garrison goes back in to heal, the newcomers fight alone, and the garrison sallies again once they are gone', () => {
    const { a, bh, q }=siege(30);
    N(2).humanProg=-1e9;
    const other=RG.adj[bh].find(r => W.rOwner[r]!==1)!; cedeRegion(other,2); census();
    const d=army(2,10,other);
    armyOrder(1,a.id,'attack',bh);
    const G=() => W.armies.find(x => x.o===2 && x.garrison);
    until(() => G()?.mode===A_BATTLE, 3000);
    run(40); expect(armyOrder(2,d.id,'defend',bh)).toBe(true);
    until(() => !G() && (W.garHp[2]?.length ?? 0)>0, 2000);   // (back in through the gate)
    until(() => d.mode===A_BATTLE, 2000); expect(d.foe).toBe(a.id); expect(d.host).toBe(-1);   // (the newcomers fight on their own)
    while (d.men>0){ tick(); expect(G()).toBeUndefined(); }
    void q;
    until(() => G()?.mode===A_BATTLE, 600);   // (out again)
    expect(G()!.men).toBeGreaterThan(0);
  });

  it('the militia wait inside the castle, out of sight, and come out only for the siege battle (since v104)', () => {
    const { a, bh }=siege(30);
    const n=N(2); n.humanProg=-1e9; n.soldierShare=1;
    const [dx,dy]=doorOf(n);
    for (let i=0;i<3;i++){ const h=makeHuman(n,H_SOLDIER,dx+3+i,dy+3); h.militia=true; h.hp=MILITIA_HP; W.humans.push(h); }
    const mil=() => W.humans.filter(h => h.o===2 && h.kind===H_SOLDIER && h.militia);
    until(() => mil().length===3 && mil().every(h => h.task===TASK_KEEP), 400);
    armyOrder(1,a.id,'attack',bh);
    until(() => !!W.siege[2], 4000);
    until(() => mil().every(h => h.task!==TASK_KEEP), 2*BOOK+2);   // (the siege battle: out of the gate)
  });
  it('a capital\'s region has no flag: an army attacking it marches to the castle; the garrison comes out and forms its line, and only once it is beaten is the castle stormed, ten men at the walls, by fire and melee phases; the castle falls with its kingdom', () => {
    const { a, bh, q }=siege(40);
    const [gx,gy]=siteOf(bh), [fx,fy]=[(RG.flag[bh]%TW)*2, ((RG.flag[bh]/TW)|0)*2];
    expect(Math.hypot(gx-fx,gy-fy)).toBeGreaterThan(0);   // (to the gate, not to a flag)
    N(2).humanProg=-1e9;
    expect(bldHp(q)).toBe(100);
    armyOrder(1,a.id,'attack',bh);
    until(() => W.siege[2]===1, 4000);
    expect(W.rFlag[bh]).toBe(1);   // (the flag never moves)
    // the garrison: ten tier I spearmen out of the gate, an army of the castle's, that forms its line and fights the besiegers as a battle
    const G=W.armies.find(x => x.o===2 && x.garrison)!;
    expect(G).toBeDefined();
    const crew=W.humans.filter(h => h.o===2 && h.gar);
    expect(crew).toHaveLength(10);
    expect(crew.every(h => h.tier===1 && h.war===G.id && maxHp(h)===SOLDIER_HP[1])).toBe(true);
    until(() => G.mode===A_BATTLE && a.mode===A_BATTLE, 600);
    expect(G.rows[0].filter(id => id).length).toBe(10);   // (one line of ten)
    // the walls take blows only through the breach (since v123): where the garrison's line of ten has a gap; then the army storms them in formation
    let early=0; listen({ swing: (_id,e) => { if (e===-1){ early++; expect(W.humans.filter(h => h.o===2 && h.gar && h.hp>0).length).toBeLessThan(10); } } });
    until(() => !W.humans.some(h => h.o===2 && h.gar && h.hp>0), 4000);
    listen({ swing: () => {} });
    void early;
    const strikers=new Set<number>(), when: number[]=[];
    listen({ swing: (id,e) => { if (e===-1){ strikers.add(id); when.push(W.tickN-W.siegeFrom[2]); } } });
    run(PHASE_TICKS*4);
    listen({ swing: () => {} });
    expect(when.length).toBeGreaterThan(0);
    expect(when.every(t => ((t/PHASE_TICKS)|0)%2===1)).toBe(true);   // (in the melee phases only)
    expect(strikers.size).toBeGreaterThan(5); expect(strikers.size).toBeLessThanOrEqual(10);
    until(() => !N(2).alive, 6000);
    expect(N(2).alive).toBe(false);
    expect(W.wars[1*M()+2]).toBe(0);
  });

  it('a besieged castle\'s two archers shoot the besiegers in the fire phases, 0.5, 0.75 or 1 by its tier', () => {
    for (const tier of [1,3]){
      const { a, bh }=siege(20);
      N(2).humanProg=-1e9; N(2).tier[R_CASTLE]=tier;
      armyOrder(1,a.id,'attack',bh);
      until(() => W.siege[2]===1 && a.mode===A_BATTLE, 4000);   // (the garrison out, the battle begun: its phases are the castle's)
      until(() => (W.tickN-W.siegeFrom[2])%(PHASE_TICKS*2)===0, PHASE_TICKS*2+1);   // (from the start of a fire phase)
      const walls=castleArchers(N(2)), hits: number[]=[];
      listen({ arrowShot: (x0,y0,_x1,_y1,_k,v) => { if (walls.some(([x,y]) => x===x0 && y===y0)){ const h=W.humans.find(h => h.id===v); if (h) hits.push(W.tickN-W.siegeFrom[2]); } } });
      const hp=new Map(W.humans.filter(h => h.o===1).map(h => [h.id,h.hp]));
      run(PHASE_TICKS*2);
      listen({ arrowShot: () => {} });
      expect(hits.length).toBe(6);   // (two archers, one arrow a tick each, three ticks of fire)
      expect(hits.every(t => ((t/PHASE_TICKS)|0)%2===0)).toBe(true);
      let lost=0; for (const h of W.humans) if (h.o===1 && hp.has(h.id)) lost+=hp.get(h.id)!-h.hp;
      expect(lost).toBeGreaterThanOrEqual(6*CASTLE_ARROW[tier]-1e-6);   // (the castle's arrows, and nothing else hurts them yet)
    }
  });

  it('a castle keeps a garrison of 10 (20 and 30 with its castle researched); while besieged its newcomers are born as ever and stay villagers, and the castle does not mend', () => {
    expect(GARRISON).toEqual([0,10,20,30]);
    expect(GARRISON_TICKS.map(t => t/(GAME_SPEED*10))).toEqual([0,30,25,20]);
    const { a, bh, q }=siege(30);
    run(2); expect(garrisonOf(2)).toEqual({ men:10, cap:10, next:0 });
    N(2).tier[R_CASTLE]=2; run(2); expect(garrisonOf(2)).toEqual({ men:20, cap:20, next:0 });   // (20/20 at once)
    N(2).tier[R_CASTLE]=3; run(2); expect(garrisonOf(2)).toEqual({ men:30, cap:30, next:0 });
    N(2).tier[R_CASTLE]=1; delete W.garHp[2]; W.garCap[2]=0; run(2);
    armyOrder(1,a.id,'attack',bh);
    until(() => W.siege[2]===1, 4000);
    pHp[q]=40;   // (the walls knocked about before)
    const was=new Set(W.humans.map(h => h.id));
    for (let i=0;i<200;i++){ N(2).humanProg=Math.max(N(2).humanProg,HUMAN_EVERY); tick(); }
    const fresh=W.humans.filter(h => h.o===2 && !was.has(h.id));
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every(h => h.kind!==H_SOLDIER && !h.militia)).toBe(true);   // (no militia now: the garrison fights)
    expect(pHp[q]).toBeGreaterThanOrEqual(40);   // (no mending under siege)
  });

  it('the garrison\'s dead come back one at a time once the siege is over: 30 s each (25 and 20 s with castle research), each one a villager of the kingdom\'s (since v103)', () => {
    const { a, bh }=siege(30);
    N(2).humanProg=-1e9;
    { const [x,y]=doorOf(N(2)); for (let i=0;i<4;i++) W.humans.push(makeHuman(N(2),0,x+i,y+2)); }   // (villagers to raise them from)
    armyOrder(1,a.id,'attack',bh);
    until(() => W.siege[2]===1, 4000);
    const crew=W.humans.filter(h => h.o===2 && h.gar);
    expect(crew).toHaveLength(10);
    for (const h of crew.slice(0,5)) h.hp=0;   // five fall
    run(3); expect(garrisonOf(2).men).toBe(5);
    makePeace(1,2);
    until(() => !W.siege[2], 400); const t0=W.tickN;
    until(() => !W.armies.some(x => x.o===2 && x.garrison), 3000);   // (the rest go back in)
    expect(garrisonOf(2).men).toBe(5);
    const vill=() => W.humans.filter(h => h.o===2 && h.kind===0).length+N(2).sleepers, v0=vill();   // (with the sleepers in their houses: since v112)
    until(() => garrisonOf(2).men===6, GARRISON_TICKS[1]+5);
    expect(W.tickN-t0).toBeGreaterThanOrEqual(GARRISON_TICKS[1]-1);
    expect(vill()).toBe(v0-1);   // (a villager went into the castle)
    until(() => garrisonOf(2).men===7, GARRISON_TICKS[1]+5);
    void a;
  });
});

describe('region works', () => {
  it('farmland (since v111): a region of it held counts as 4 farms for the spawn rate, and makes no goods', () => {
    world(); const { theirs }=lands(1); const r=theirs[0];
    RG.res[r]=3; if (RG.site[r]<0) return;
    const keep=RG.site[r]; RG.site.fill(-1); RG.site[r]=keep;   // (no other works: only what the farmland does)
    const n=N(1), base=humanRate(n,10);
    cedeRegion(r,1); run(6);
    expect(n.fields).toBe(1);
    expect(humanRate(n,10)).toBeCloseTo(base+4*FARM_BONUS,9);
    const st=[...n.stock], t0=W.tickN; run(PRODUCE_TICKS+5);
    expect(n.stock).toEqual(st.map(k => k+Math.floor(W.tickN/300)-Math.floor(t0/300)));   // (no goods from it: only the kingdom's own)
  });
  it('stand round each region\'s flag, 2×2 plots of nobody\'s; on Europe 30% make wood, 30% stone, 20% copper, 10% are farmland and 10% markets (since v122)', () => {
    newWorld(1,'europe');
    const share=[0,0,0,0,0]; let land=0, sites=0;
    for (let r=1;r<RG.n;r++){
      if (!RG.land[r]) continue;
      land++; share[RG.res[r]]++;
      const q=RG.site[r]; if (q<0) continue;
      sites++;
      expect([q,q+1,q+PW,q+PW+1].every(k => pType[k]===B_WORKS && pMain[k]===q && !pOwner[k])).toBe(true);
      const f=RG.flag[r], [fx,fy]=[f%TW,(f/TW)|0], [mx,my]=[(q%PW)*4+4,((q/PW)|0)*4+4];
      expect(Math.max(Math.abs(fx-mx),Math.abs(fy-my))).toBeLessThanOrEqual(1);   // (the flag in their middle)
    }
    expect(sites).toBe(land);   // (every region: since v122 one with no room is gone)
    expect(share.map(k => Math.round(k/land*100))).toEqual([30,30,20,10,10]);   // (wood, stone, copper, farmland, markets: since v122)
    // well mixed (since v107): next to no region has only its own good about it, and three in four or more have all three goods within one step
    let all3=0, alone=0;
    for (let r=1;r<RG.n;r++){ if (!RG.land[r] || RG.adj[r].length<2) continue; const g=new Set([RG.res[r], ...RG.adj[r].map(q => RG.res[q])]); if (g.has(0) && g.has(1) && g.has(2)) all3++; if (g.size===1) alone++; }
    expect(alone).toBeLessThanOrEqual(3); expect(all3/land).toBeGreaterThan(0.75);   // (the sweep is greedy: almost none, of about 590)
  });

  it('make 1 of their good every 30 s for whoever holds the region; stop while there is fighting there; an occupier gets what they make', () => {
    expect(WORKS_YIELD).toBe(1);
    world(); const { home, theirs }=lands(2);
    for (const r of [home,...theirs]) expect(RG.site[r]).toBeGreaterThanOrEqual(0);
    for (const r of [home,...theirs]) if (RG.res[r]>2) RG.res[r]=0;   // (a sawmill where there was farmland or a market: they make nothing)
    const made: [number, number, number][]=[]; listen({ produced: (q,o,g,k) => { if (pType[q]===B_WORKS) made.push([q,o,g*100+k]); } });
    W.rProd.fill(0);
    run(PRODUCE_TICKS+4);
    expect(made.filter(m => m[1]===1)).toEqual([[RG.site[home],1,RG.res[home]*100+1]]);   // (the player holds its home region alone)
    // a battle in a region of the bot's: its works stop
    const a=army(1,20,home), d=army(2,20,theirs[0]);
    war(1,2,theirs);
    armyOrder(2,d.id,'defend',theirs[0]); armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 4000);
    run(5); expect(W.rBusy[theirs[0]]).toBe(1);
    const p=W.rProd[theirs[0]]; run(60); expect(W.rProd[theirs[0]]).toBe(p);
    // taken: they work on, for the occupier
    for (const h of W.humans) if (h.war===d.id) h.hp=0;
    until(() => W.rOcc[theirs[0]]===1, CAPTURE_TICKS*4);
    made.length=0; run(PRODUCE_TICKS+10);
    listen({ produced: () => {} });
    expect(made.filter(m => m[0]===RG.site[theirs[0]]).map(m => m[1])).toEqual([1]);
  });
});

describe('v93', () => {
  it('a kingdom that falls (since v123): a region a winner occupies to that winner, the rest free land, its castle\'s region too (since v201)', () => {
    world(2); const { home, theirs }=lands(2);
    if (region[N(3).capTile]===theirs[1]) return;   // (a layout this test can't use)
    W.wars[3*M()+2]=W.wars[2*M()+3]=1; occupyRegion(theirs[1],3);
    const capR=region[N(2).capTile];
    annex(2,1); run(10);   // (region control recounted)
    expect(N(2).alive).toBe(false);
    expect(W.rOwner[capR]).toBe(0);   // (before v201 its stormer's)
    for (let i=RG.start[capR];i<RG.start[capR+1];i++) expect(owner[RG.tiles[i]]).toBe(0);
    expect(W.rRight[capR*M()+1]).toBeGreaterThan(W.tickN);   // (rightfully the stormer's to settle, at half price)
    expect(W.rOwner[theirs[0]]).toBe(0);   // (free land: nobody's)
    for (let i=RG.start[theirs[0]];i<RG.start[theirs[0]+1];i++) expect(owner[RG.tiles[i]]).toBe(0);
    expect(W.rOwner[theirs[1]]).toBe(3);   // (it keeps what it took)
    expect(W.rOcc[theirs[1]]).toBe(0);
    for (let i=RG.start[theirs[1]];i<RG.start[theirs[1]+1];i++) expect(owner[RG.tiles[i]]).toBe(3);
    void home;
  });

  it('ports are closed: no naval base can be built', () => {
    world(); lands(1);
    const n=N(1); n.stock=[100,100,100];
    let q=0; while (q<NP && pType[q]!==0) q++;
    expect(placeProblem(n,q,B_NAVAL)).toBe('Ports are closed');
  });

  it('on Europe the sea is cut into zones, and a kingdom across the sea from one of yours (England from France) borders you: war may be declared on it', () => {
    newWorld(5,'europe-s');
    const caps=capitalsOn('europe-s'), at=(c: string) => caps.find(k => k.country.code===c)!.tile;
    expect(RG.sea.length).toBe(NT);
    for (let r=1;r<RG.n;r++) for (const q of RG.adj[r]) expect(RG.near[r]).toContain(q);   // (land neighbours are near too)
    const gb=isle[at('GB')], fr=isle[at('FR')];
    expect(gb).not.toBe(fr);
    let pair: [number, number] | null=null;
    for (let r=1;r<RG.n && !pair;r++) if (RG.land[r] && RG.isle[r]===gb) for (const q of RG.near[r]) if (RG.isle[q]===fr){ pair=[r,q]; break; }
    expect(pair).not.toBeNull();   // (some region of Britain faces one of the mainland across the sea)
    const [england,coast]=pair!;
    expect(startMatch(at('FR'),['GB'],'FR')).toBe(true);
    cedeRegion(coast,1); cedeRegion(england,2); census();
    expect(bordering(1,2)).toBe(true); expect(declareProblem(1,2)).toBeNull();
    expect(RG.coast[england]).toBe(1); expect(RG.coast[coast]).toBe(1);   // (both on the open sea: an occupation of either can always be kept)
    expect(besideHeld(1,england)).toBe(true);
  });
});

describe('v95', () => {
  it('an alliance needs an embassy of the proposer\'s only (2×1 plots since v99; one treaty each since v162)', () => {
    world(); lands(1);
    expect(treatyProblem(1,2,T_ALLY)).toMatch(/Build an embassy/);
    const n=N(1); n.stock=[100,100,100];
    let q=0; while (q<NP && placeProblem(n,q,B_EMBASSY)) q++;
    expect(build(n,q,B_EMBASSY)).toBe(true); expect(n.embassies).toBe(1);
    expect(N(2).embassies).toBe(0);
    expect(treatyProblem(1,2,T_ALLY)).toBeNull();   // (the other side needs none)
    void allyProblem;
  });

  it('a flag coming down tells how fast: the map shows its bar and the time left', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home);
    war(1,2,theirs);
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_HOLD, 3000); run(10);
    const v=W.rFlagV[theirs[0]];
    expect(v).toBeLessThan(0);
    expect(-1/v).toBeCloseTo(CAPTURE_TICKS,-1);   // (all the way down in CAPTURE_TICKS)
    until(() => W.rOcc[theirs[0]]===1 || W.rOwner[theirs[0]]===1, CAPTURE_TICKS*2);
  });
});

describe('peace', () => {
  it('white peace: every occupied region is free again, nothing changes hands', () => {
    world(); const { home, theirs }=lands(2);
    const a=army(1,16,home);
    war(1,2,theirs);
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => W.rOcc[theirs[0]]===1, CAPTURE_TICKS*4);
    offerPeace(2,1); expect(acceptPeace(1,2)).toBe(true);
    expect(W.wars[1*M()+2]).toBe(0);
    expect(theirs.every(r => W.rOwner[r]===2 && !W.rOcc[r])).toBe(true);
    run(5); expect([A_MARCH, A_HOME]).toContain(armyOf(a.id)!.mode);   // (going home)
  });

  /** A region of the player's beside its castle region (south of it, or south-east of it beside the bot's first region), ceded to it. */
  const ours = (dx=0) => { const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+dx,by+1); if (region[N(2).capTile]===r) throw new Error('bot castle in the way'); cedeRegion(r,1); census(); return r; };

  it('war goals: each side gets the regions of the other\'s it occupies, but one cut off from it (landlocked) goes back', () => {
    world(); const { theirs }=lands(3), se=ours(1);   // (theirs: three in a row east of the player's castle region; se: the player's, below the first)
    war(1,2,theirs);
    expect(began(1,2)).toBe(true); expect(began(2,1)).toBe(false);
    occupyRegion(theirs[0],1); occupyRegion(theirs[2],1); occupyRegion(se,2);
    updateLegal();
    expect(transferable(theirs[0])).toBe(true);    // (beside the player's own land)
    expect(transferable(theirs[2])).toBe(false);   // (cut off: the region between is not the player's)
    expect(transferable(se)).toBe(false);          // (its only way to the bot's land is through a region the player occupies)
    // the occupation joined up: the one cut off can be kept now
    occupyRegion(theirs[1],1); updateLegal();
    expect(transferable(theirs[2])).toBe(true);
    freeRegion(theirs[1]); updateLegal();
    expect(transferable(theirs[2])).toBe(false);
    offerPeace(1,2,P_GOALS); expect(W.offerKind[1*M()+2]).toBe(P_GOALS);
    expect(acceptPeace(2,1)).toBe(true);
    expect(W.wars[1*M()+2]).toBe(0);
    expect(W.rOwner[theirs[0]]).toBe(1);   // occupied, joined to the player's land: its
    expect(W.rOwner[theirs[2]]).toBe(2);   // occupied but cut off: goes back
    expect(W.rOwner[se]).toBe(1);          // occupied by the defender, but cut off: back to the player
    for (const r of [...theirs,se]) expect(W.rOcc[r]).toBe(0);
  });

  it('a region with a coast on the open sea can always be kept: it is reached by sea', () => {
    world(); const { theirs }=lands(3);
    war(1,2,theirs);
    occupyRegion(theirs[2],1); updateLegal();
    expect(transferable(theirs[2])).toBe(false);
    const was=RG.coast[theirs[2]]; RG.coast[theirs[2]]=1; updateLegal();
    expect(transferable(theirs[2])).toBe(true);
    makePeace(1,2,true);
    expect(W.rOwner[theirs[2]]).toBe(1);
    RG.coast[theirs[2]]=was;
  });

  it('the defender attacks the attacker\'s regions just the same, and occupies them', () => {
    world(); const { home, theirs }=lands(2), se=ours(1);   // (se: the player's, beside the bot's first region)
    army(1,6,home); const d=army(2,16,theirs[0]);
    expect(armyProblem(2,d.id,'attack',se)).toMatch(/at war with/);
    war(1,2,theirs);
    expect(armyProblem(2,d.id,'attack',se)).toBeNull();
    expect(armyOrder(2,d.id,'attack',se)).toBe(true);
    until(() => W.rOcc[se]===2, CAPTURE_TICKS*6);
    expect(W.wars[1*M()+2]).toBe(1);   // (nothing ends a war but a peace, or a castle stormed)
  });

  it('a defending bot whose defence holds strikes back into the attacker\'s land, and offers peace for the war goals', () => {
    world(); const { home, theirs }=lands(2), se=ours(1);
    army(1,5,home); army(2,30,theirs[0]);
    const B=N(2); B.attackAt=0; B.nextThink=0; B.nextWar=1e9; B.nextOffer=0; B.gold=1e6;
    war(1,2,theirs);
    until(() => W.rOcc[se]===2, 12000);   // (its castle region is not the bot's first goal while there is another beside it)
    until(() => W.offerKind[2*M()+1]===P_GOALS, 4000);
    expect(acceptPeace(1,2)).toBe(true);
    expect(W.rOwner[se]).toBe(2);
    expect(W.wars[1*M()+2]).toBe(0);
  });

  it('a kingdom whose castle region is won falls to the winner', () => {
    world();
    const [bx,by]=blockOf(N(2).capTile), bh=regionAt(bx,by); cedeRegion(bh,2);
    const mine=RG.adj[bh][0]; cedeRegion(mine,1); census();
    const a=army(1,60,mine);   // (a capital holds out like a fort of tier 4: 2.6 times as long, and its arrows do 16)
    war(1,2,[bh]);
    armyOrder(1,a.id,'attack',bh);
    until(() => !N(2).alive || !W.wars[1*M()+2], CAPTURE_TICKS*8);
    expect(N(2).alive).toBe(false);
    expect(owner[N(2).capTile]===1 || N(2).capTile<0).toBe(true);
    void pType; void (null as unknown as Human);
  });
});

describe('v122', () => {
  it('war goals are on offer only once one side has occupied something: before that, white peace alone', () => {
    world(); const { theirs }=lands(1);
    war(1,2,theirs);
    expect(goalsOpen(1,2)).toBe(false);
    offerPeace(1,2,P_GOALS); expect(W.offerKind[1*M()+2]).toBe(P_WHITE);   // (asked for the war goals: it is white peace that is offered)
    W.offers[1*M()+2]=0; W.offerKind[1*M()+2]=0;
    occupyRegion(theirs[0],1);
    expect(goalsOpen(1,2)).toBe(true); expect(goalsOpen(2,1)).toBe(true);   // (either side may now ask: what it occupies, or what is occupied of its)
    offerPeace(1,2,P_GOALS); expect(W.offerKind[1*M()+2]).toBe(P_GOALS);
  });

  it('every region has room for its works, 2×2 plots (since v122): one too small joined its neighbour or, an island alone, sank; a tenth are markets (+7.5% gold)', () => {
    newWorld(1,'europe-s');
    let land=0, mk=0;
    for (let r=1;r<RG.n;r++){
      if (!RG.land[r]) continue; land++;
      expect(RG.res[r]).toBeLessThanOrEqual(RES_MARKET);
      if (RG.res[r]===RES_MARKET) mk++;
      const q=RG.site[r]; expect(q).toBeGreaterThanOrEqual(0);
      expect([q,q+1,q+PW,q+PW+1].every(k => pType[k]===B_WORKS && pMain[k]===q)).toBe(true);
    }
    expect(RG.n-1).toBe(land);   // (no region left with no land: they are numbered afresh)
    const names=new Set(RG.names.slice(1));
    for (const gone of ['Malta','Outer Hebrides','Saare','Senja','Vesterålen']) expect(names.has(gone)).toBe(false);
    for (const kept of ['Carniola','Shkodër','Northern Cyprus','Sicily','Crete']) expect(names.has(kept)).toBe(true);   // (room beside a capital's castle: the works keep a plot clear of it)
    expect(capitalsOn('europe-s').some(c => c.country.code==='MT')).toBe(false);   // (Malta is sea: it has no capital here)
    expect(Math.round(mk/land*100)).toBe(10);
    expect(MARKET_BONUS).toBe(0.075);
    world(); const { theirs }=lands(1); const r=theirs[0];
    RG.res.fill(0); RG.res[r]=RES_MARKET; N(1).minters=0; run(6);   // (no other market about)
    const before=incomeParts(N(1));
    cedeRegion(r,1); run(6);
    expect(N(1).markets).toBe(1);
    const after=incomeParts(N(1)); expect(after.boost).toBeCloseTo((after.tax+after.land+after.found)*MARKET_BONUS,9); expect(before.boost).toBe(0);
  });

  /** Region r east of the player's home: the player holds the strip along its side, the bot all the rest. */
  function split(){
    world();
    const [bx,by]=blockOf(N(1).capTile), home=regionAt(bx,by), r=regionAt(bx+1,by); cedeRegion(home,1);
    if (region[N(2).capTile]===r) throw new Error('bot castle in the way');
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    for (const t of tiles) setOwner(t,2);
    for (const t of tiles.filter(t => touches(t,1))) setOwner(t,1);
    census(); updateRegions(); expect(W.rOwner[r]).toBe(0);
    N(1).gold=N(2).gold=1e5;
    return { r, tiles };
  }
  const push = (o: number) => W.attacks.find(A => !A.done && A.att===o);

  it('gold meets gold: a push of 500 answered with 400 goes on with 100; answered with 600 more, it stops and the answer pushes back', () => {
    const { r }=split(), met: number[]=[]; listen({ bidsMet: (_a,_b,_r,g) => met.push(g) });
    expect(settleRegion(1,r,500)).toBe(true);
    until(() => !!push(1)?.eat, 50);
    expect(bids().map(b => b.o)).toEqual([1]);   // (the counter over the border: the player's push)
    const g1=push(1)!.gold;
    expect(settleRegion(2,r,400)).toBe(true); tick();
    expect(met).toEqual([400]); expect(push(2)).toBeUndefined();
    expect(push(1)!.gold).toBeGreaterThan(g1-400-5); expect(push(1)!.gold).toBeLessThanOrEqual(g1-400);   // (100, less what it bought this tick)
    const g2=push(1)!.gold;
    expect(settleRegion(2,r,600)).toBe(true); tick();
    expect(push(1)).toBeUndefined();
    const b=push(2)!; expect(b.gold).toBeGreaterThan(600-g2-5);
    until(() => !!push(2)?.eat, 50);
    expect(b.front.some(t => owner[t]===1)).toBe(true);   // (now it eats into the player's ground)
    expect(bids().map(x => x.o)).toEqual([2]);
    listen({ bidsMet: () => {} });
  });

  it('the border moves over as one even line: every tile of theirs along it goes before any behind it', () => {
    const { r, tiles }=split();
    // how far each of the bot's tiles lies from the player's strip, in steps through the bot's ground
    const dist=new Map<number, number>(), q: number[]=[];
    for (const t of tiles) if (owner[t]===2 && touches(t,1)){ dist.set(t,1); q.push(t); }
    for (let i=0;i<q.length;i++){ const t=q[i], x=t%TW; for (const u of [x>0 ? t-1 : -1, x<TW-1 ? t+1 : -1, t-TW, t+TW]) if (u>=0 && region[u]===r && owner[u]===2 && !dist.has(u)){ dist.set(u,dist.get(t)!+1); q.push(u); } }
    expect(settleRegion(1,r,150)).toBe(true);
    let taken=0, worst=0;
    for (let i=0;i<4000 && push(1);i++){
      tick();
      let maxT=0, minL=Infinity; for (const [t,d] of dist){ if (owner[t]===1) maxT=Math.max(maxT,d); else minL=Math.min(minL,d); }
      if (minL<Infinity) worst=Math.max(worst,maxT-minL);
    }
    for (const [t] of dist) if (owner[t]===1) taken++;
    expect(taken).toBeGreaterThan(200);
    expect(worst).toBeLessThanOrEqual(1);   // (never more than one row ahead of the last tile left behind it)
  });
});

describe('v123', () => {
  const siege2 = (k: number) => {
    world();
    const [bx,by]=blockOf(N(2).capTile), bh=regionAt(bx,by); cedeRegion(bh,2);
    const mine=RG.adj[bh][0]; cedeRegion(mine,1); census();
    const a=army(1,k,mine);
    war(1,2,[bh]);
    return { a, bh, q:N(2).capPlot };
  };
  it('an army ordered to take a capital fights nobody on the way: the siege begins at its attacking position, and the defenders already there wait for it, then stand before the walls', () => {
    const { a, bh }=siege2(30);
    N(2).humanProg=-1e9;
    const d=army(2,10,bh); expect(armyOrder(2,d.id,'defend',bh)).toBe(true);
    until(() => d.mode===A_HOLD, 3000);
    expect(siegeTarget(d)).toBe(0);
    armyOrder(1,a.id,'attack',bh); expect(siegeTarget(a)).toBe(2);
    while (!W.siege[2]){ tick(); expect(a.mode).not.toBe(A_BATTLE); expect(d.mode).not.toBe(A_BATTLE); if (W.tickN>1e6) break; }
    const [px,py]=attackPos(2); expect(Math.hypot(a.x-px,a.y-py)).toBeLessThan(6);   // (at its attacking position)
    until(() => a.mode===A_BATTLE, 2000); expect(a.foe).toBe(d.id);
    const [qx,qy]=defencePos(2); expect(Math.hypot(d.x-qx,d.y-qy)).toBeLessThan(10);   // (before the walls)
    expect(armyProblem(2,d.id,'retreat',bh)).toBeTruthy();   // (to the death)
  });
  it('a defending army sent to the castle fights nobody before it reaches the defensive position', () => {
    const { a, bh }=siege2(30);
    N(2).humanProg=-1e9;
    const other=RG.adj[bh].find(r => W.rOwner[r]!==1)!; cedeRegion(other,2); census();
    const d=army(2,10,other);
    armyOrder(1,a.id,'attack',bh);
    until(() => !!W.siege[2], 4000);
    expect(armyOrder(2,d.id,'defend',bh)).toBe(true);
    const [qx,qy]=defencePos(2);
    until(() => d.mode===A_BATTLE || d.men<=0, 3000);
    expect(Math.hypot(d.x-qx,d.y-qy)).toBeLessThan(10);
  });
  it('the breach: a line narrower than the castle\'s ten leaves a gap, and the besiegers in it strike the walls while the defenders still stand', () => {
    const { a, bh, q }=siege2(30);
    N(2).humanProg=-1e9;
    const d=army(2,5,bh); expect(armyOrder(2,d.id,'defend',bh)).toBe(true);
    until(() => d.mode===A_HOLD, 3000);
    armyOrder(1,a.id,'attack',bh);
    until(() => a.mode===A_BATTLE, 4000);
    until(() => pHp[q]>0 || d.men<=0, 1500);
    expect(d.men).toBeGreaterThan(0); expect(pHp[q]).toBeGreaterThan(0);
  });
  it('rightful claims: the fallen kingdom\'s free land is half price to its conqueror for a minute', () => {
    world(2); const { theirs }=lands(2);
    annex(2,1); run(2);
    const r=theirs[0], t=RG.tiles[RG.start[r]];
    expect(owner[t]).toBe(0);
    expect(W.rRight[r*M()+1]).toBe(W.tickN-2+CLAIM_TICKS);
    expect(tileCost(1,0,t)).toBeCloseTo(GOLD_PER_TILE/2);
    expect(tileCost(3,0,t)).toBeCloseTo(GOLD_PER_TILE);   // (not to a bystander)
    expect(CLAIM_TICKS).toBe(60*GAME_SPEED*10);
    run(CLAIM_TICKS);
    expect(tileCost(1,0,t)).toBeCloseTo(GOLD_PER_TILE);
  });
  it('the claim is the winning side\'s alone (since v196): the castle\'s stormer and its allies at war, not a kingdom at war with the loser on its own', () => {
    world(3); const { theirs }=lands(2); expect(W.nations[4]?.alive).toBe(true);
    const M_=M(), at=(a: number, b: number) => { for (const i of [a*M_+b, b*M_+a]){ W.atWar[i]=1; W.wars[i]=1; } };
    at(1,2); at(3,2); at(4,2); W.ally[1*M_+3]=W.ally[3*M_+1]=1;   // (3 our ally in the war; 4 at war with 2 apart from us)
    annex(2,1); run(2);
    const r=theirs[0], t=RG.tiles[RG.start[r]];
    expect(owner[t]).toBe(0);
    expect(tileCost(1,0,t)).toBeCloseTo(GOLD_PER_TILE/2);
    expect(tileCost(3,0,t)).toBeCloseTo(GOLD_PER_TILE/2);   // (the ally that fought beside us)
    expect(tileCost(4,0,t)).toBeCloseTo(GOLD_PER_TILE);     // (at war with the loser, but not on our side)
  });
});

describe('v124', () => {
  it('an army on its own ground at the peace stays where it stands, waiting for orders', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home); war(1,2);
    expect(armyOrder(1,a.id,'defend',home)).toBe(true);
    until(() => a.mode===A_HOLD, 3000);
    a.enemy=2;   // (out in this war)
    const [x0,y0]=[a.x,a.y];
    makePeace(1,2); run(100);
    expect(a.mode).toBe(A_HOLD); expect(a.order).toBe(O_NONE);
    expect(Math.hypot(a.x-x0,a.y-y0)).toBeLessThan(1);
    void theirs;
  });
});

describe('v125', () => {
  it('the castle\'s research makes every watchtower shoot 40% faster a tier, those built before too', () => {
    const count=(tier: number) => {
      world(); const { home, theirs }=lands(1);
      const n2=N(2), slots=fortSlots(theirs[0]).filter(k => k>=0).slice(0,1);
      for (const q of slots){ n2.stock=[100,100,100]; expect(buildTower(n2,q)).toBe(true); }   // (built before the research)
      n2.tier[R_CASTLE]=tier;
      const a=army(1,30,home);
      for (const h of W.humans) if (h.war===a.id || h.o===1) h.hp=1e6;
      war(1,2,theirs);
      armyOrder(1,a.id,'attack',theirs[0]);
      until(() => a.mode===A_HOLD, 3000);
      const at: number[]=[]; listen({ towerShot: () => { if (!W.rOcc[theirs[0]]) at.push(W.tickN); } }); run(ROLL_TICKS*3); listen({ towerShot: () => {} });
      expect(at.length).toBeGreaterThanOrEqual(2);
      return Math.min(...at.slice(1).map((t,i) => t-at[i]));   // (the shortest gap between two volleys)
    };
    expect(towerRate(2)).toBeGreaterThan(0);
    const one=count(1); expect(towerRate(2)).toBeCloseTo(1);
    const two=count(2); expect(towerRate(2)).toBeCloseTo(1.4);
    const three=count(3); expect(towerRate(2)).toBeCloseTo(1.8);
    expect(one).toBe(ROLL_TICKS);
    expect(two).toBeLessThanOrEqual(Math.ceil(ROLL_TICKS/1.4/5)*5); expect(two).toBeGreaterThanOrEqual(Math.floor(ROLL_TICKS/1.4/5)*5);
    expect(three).toBeLessThanOrEqual(Math.ceil(ROLL_TICKS/1.8/5)*5); expect(three).toBeGreaterThanOrEqual(Math.floor(ROLL_TICKS/1.8/5)*5);
  });
  it('a watchtower shoots, in support, the enemy of a battle its kingdom fights nearby, even outside its region', () => {
    world(); const { home, theirs }=lands(1);
    const n2=N(2), at=(q: number) => [(q%PW)*8+4,((q/PW)|0)*8+4];
    // a tower of kingdom 2's by the border, and the spot across it, in kingdom 1's region, where the battle will be
    let best=-1, bx=0, by=0, bd=Infinity;
    for (const q of fortSlots(theirs[0]).filter(k => k>=0)){ const [tx,ty]=at(q);
      for (let i=RG.start[home];i<RG.start[home+1];i++){ const t=RG.tiles[i], x=(t%TW)*2+1, y=((t/TW)|0)*2+1, e=Math.hypot(x-tx,y-ty); if (e>=16 && e<bd){ bd=e; best=q; bx=x; by=y; } } }
    expect(bd).toBeLessThan(TOWER_REACH*0.75);
    n2.stock=[100,100,100]; expect(buildTower(n2,best)).toBe(true);
    const a=army(1,20,home), d=army(2,20,theirs[0]);
    for (const h of W.humans) if (h.o===1 || h.o===2) h.hp=1e6;
    expect(moveArmy(1,a.id,bx,by)).toBe(true); until(() => a.mode===A_HOLD, 3000);   // (kingdom 1's army waits by the border)
    war(1,2,theirs);
    expect(moveArmy(2,d.id,a.x,a.y)).toBe(true);
    until(() => a.mode===A_BATTLE && d.mode===A_BATTLE, 4000);
    expect(region[tileOf(a.x,a.y)]).not.toBe(theirs[0]);   // (the battle is outside the tower's region)
    const [tx,ty]=at(best); expect(Math.hypot(a.x-tx,a.y-ty)).toBeLessThanOrEqual(TOWER_REACH);
    let hits=0, wrong=0; const mine=new Set(W.humans.filter(h => h.o===1).map(h => h.id));
    listen({ towerShot: (_x0,_y0,_x1,_y1,_k,v) => { if (mine.has(v)) hits++; else wrong++; } });
    run(ROLL_TICKS*3);
    listen({ towerShot: () => {} });
    expect(hits).toBeGreaterThanOrEqual(2); expect(wrong).toBe(0);
  });
  it('recruits stay in their barracks with an enemy near, and come out only when their region is occupied', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home), d=army(2,20,theirs[0]);
    for (const h of W.humans) if (h.o===1 || h.o===2) h.hp=1e6;
    war(1,2,theirs);
    expect(moveArmy(2,d.id,a.x+6,a.y+6)).toBe(true);
    until(() => d.mode===A_HOLD, 3000);
    run(60);
    expect(a.mode).toBe(A_HOME);   // (with an enemy upon its barracks: it stays in)
    occupyRegion(home,2); run(10);
    expect(a.mode).not.toBe(A_HOME);   // (its region occupied: forced out)
  });
  it('coalitions: led by their founder (since v163), under the name given at the founding, or the leader\'s name', () => {
    world(3);
    const M=W.M, ally=(a: number, b: number, at: number, name='') => { W.ally[a*M+b]=W.ally[b*M+a]=1; W.allyAt[a*M+b]=W.allyAt[b*M+a]=at; if (name) W.allyName[Math.min(a,b)*M+Math.max(a,b)]=name; W.coalLead[a]=a; W.coalLead[b]=a; };
    ally(1,2,10);
    let C=coalitions(); expect(C).toHaveLength(1); expect(C[0].members).toEqual([1,2]); expect(C[0].leader).toBe(1);
    expect(C[0].name).toBe(`${N(1).name} Coalition`);
    expect(C[0].strength).toBe(N(1).strength+N(2).strength);
    ally(1,3,20,'The Killers'); W.ally[2*M+3]=W.ally[3*M+2]=1;
    C=coalitions(); expect(C).toHaveLength(1); expect(C[0].members.slice().sort()).toEqual([1,2,3]); expect(C[0].name).toBe('The Killers');
    expect(coalitionName('  <b>The\u0007  Killers</b>  ')).toBe('bThe Killers/b');
    expect(coalitionName('x'.repeat(40))).toHaveLength(28);
  });
  it('a bot with free land round it to settle has room to grow, and wants no war for land', () => {
    world();
    const n=N(2); expect(room(n)).toBeGreaterThan(0); expect(roomy(n)).toBe(true);
  });
});

describe('v126', () => {
  it('reinforcements on their way to an army that falls ride back to its barracks, and wait there for its next march', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home);
    const [bx,by]=[a.x,a.y];
    expect(moveArmy(1,a.id,(blockOf(N(1).capTile)[0]*S+S-10)*2,a.y)).toBe(true);
    until(() => a.mode===A_HOLD, 3000);
    // four of its men are back at its barracks; sent for, they ride out
    const all=W.humans.filter(h => h.war===a.id), back=all.slice(0,4), ranks=all.slice(4);
    for (const h of back){ h.war=-1; h.x=bx; h.y=by; h.path=[]; }
    expect(waiting(a)).toBe(4);
    expect(armyOrder(1,a.id,'reinforce')).toBe(true);
    run(10);
    const far=Math.max(...back.map(h => Math.hypot(h.x-bx,h.y-by))); expect(far).toBeGreaterThan(3);
    // its ranks fall before they come up: it has lost, there and then
    for (const h of ranks) h.hp=0;
    until(() => a.mode===A_HOME, 50);
    for (const h of back) expect(h.war).toBe(a.id);   // (still riding: back home)
    until(() => back.every(h => h.war<0), 3000);
    for (const h of back) expect(Math.hypot(h.x-bx,h.y-by)).toBeLessThan(16);   // (at its barracks, not where it fell)
    expect(a.coming.length).toBe(0);
    void theirs;
  });
  it('enemy armies close together over a border don\'t fight: a battle is fought in one region', () => {
    world(); const { home, theirs }=lands(1);
    const a=army(1,10,home), d=army(2,10,theirs[0]);
    const [bx,by]=blockOf(N(1).capTile), edge=(bx+1)*S*2, y=(by*S+S/2)*2;
    expect(moveArmy(1,a.id,edge-8,y)).toBe(true); expect(moveArmy(2,d.id,edge+8,y)).toBe(true);
    until(() => a.mode===A_HOLD && d.mode===A_HOLD, 3000);
    expect(region[tileOf(a.x,a.y)]).toBe(home); expect(region[tileOf(d.x,d.y)]).toBe(theirs[0]);
    war(1,2,theirs);
    run(100);
    expect(a.mode).toBe(A_HOLD); expect(d.mode).toBe(A_HOLD);   // (16 pixels apart, within reach, but across the border)
    // bound for the same region and meeting on the way, they do
    armyOrder(1,a.id,'attack',theirs[0]);
    until(() => a.mode===A_BATTLE, 2000);
    expect(d.mode).toBe(A_BATTLE);
  });
  it('a new settlement\'s villagers pay 30% more tax while its founding bonus lasts, then the usual', () => {
    world(); const n=N(1);
    n.foundAt=W.tickN; const boosted=taxRate(n);
    n.foundAt=W.tickN-FOUND_TICKS; const usual=taxRate(n);
    expect(boosted/usual).toBeCloseTo(1+FOUND_TAX);
  });
  it('the regions\' goods are dealt afresh each game, in the same shares, well mixed', () => {
    const deal=(seed: number) => { newWorld(seed,'europe-s'); const c=[0,0,0,0,0]; let same=0, pairs=0;
      for (let r=1;r<RG.n;r++){ c[RG.res[r]]++; for (const q of RG.adj[r]) if (q>r){ pairs++; if (RG.res[q]===RG.res[r]) same++; } }
      return { res:RG.res.slice(), c, same:same/pairs }; };
    const A=deal(11), B=deal(12), A2=deal(11);
    expect(B.c).toEqual(A.c); expect(A2.res).toEqual(A.res);   // (the same shares; the same seed, the same deal: online every player sees one)
    let k=0; for (let r=1;r<A.res.length;r++) if (A.res[r]!==B.res[r]) k++;
    expect(k/(A.res.length-1)).toBeGreaterThan(0.4);
    expect(A.same).toBeLessThan(0.2); expect(B.same).toBeLessThan(0.2);   // (few neighbours make the same good)
  });
});

describe('v128', () => {
  it('quick deployment: armies go to the regions facing the kingdom in a crisis with us, the nearest first, each to a different one', () => {
    world(2);
    // kingdom 1 holds a row of three regions; kingdom 2 the three below them; kingdom 3 far off
    const [bx,by]=blockOf(N(1).capTile), row=[0,1,2].map(k => regionAt(bx+k,by)), below=[0,1,2].map(k => regionAt(bx+k,by+1));
    for (const r of row) cedeRegion(r,1); for (const r of below) cedeRegion(r,2); census();
    expect(crisisFoes(1)).toEqual([]);
    expect(declareWar(2,1)).toBe(true);
    expect(crisisFoes(1)).toEqual([2]);
    const F=frontRegions(1,2); expect(F.sort()).toEqual(row.slice().sort());   // (all three face it)
    const near=frontRegions(1,2)[0], cap2=N(2).capTile, d=(r: number) => Math.hypot(RG.flag[r]%TW-cap2%TW,((RG.flag[r]/TW)|0)-((cap2/TW)|0));
    for (const r of F) expect(d(near)).toBeLessThanOrEqual(d(r));   // (the nearest to the enemy first)
    // three armies sent one after the other: three different regions, a line along the border
    const xs=[army(1,5,row[0],0),army(1,5,row[1],0),army(1,5,row[2],0)], went: number[]=[];
    for (const x of xs){ const r=deployTarget(1,x.id,2); expect(r).toBeGreaterThan(0); expect(armyOrder(1,x.id,'station',r)).toBe(true); went.push(r); }
    expect(new Set(went).size).toBe(3);
    expect(went[0]).toBe(near);
  });
});

describe('soldiers out with an army that is not theirs (since v153)', () => {
  it('ride back to their own barracks: none is left outside, and Home brings everyone in', () => {
    world(); const { home }=lands(1);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1), third=regionAt(bx,by-1); cedeRegion(other,1); cedeRegion(third,1); census();
    const a=army(1,10,home,0), b=army(1,10,home,1);
    expect(a.id).not.toBe(b.id);
    expect(armyOrder(1,a.id,'station',other)).toBe(true); expect(armyOrder(1,b.id,'station',third)).toBe(true);
    until(() => a.mode===A_HOLD && b.mode===A_HOLD, 3000);
    // b's barracks drop out of the army its men bear the name of (as when an army's barracks change while it is out)
    const bMen=W.humans.filter(h => h.war===b.id);
    expect(bMen.length).toBe(10);
    for (const h of bMen) h.war=a.id;
    expect(armyOrder(1,a.id,'return')).toBe(true);
    // each goes back to his own barracks' army: at home if it has gone home by then, else in its ranks in the field (which turn comes first
    // depends on the tick; since v166 the test takes either)
    until(() => a.mode===A_HOME && bMen.every(h => h.hp<=0 || inBarracks(h) || (h.war===b.id && b.rows.flat().includes(h.id))), 4000);
    if (b.mode!==A_HOME){ expect(armyOrder(1,b.id,'return')).toBe(true); until(() => b.mode===A_HOME && bMen.every(h => h.hp<=0 || inBarracks(h)), 4000); }
    for (const h of W.humans.filter(h => h.o===1 && h.kind===H_SOLDIER)) expect(h.war<0 && inBarracks(h)).toBe(true);
  });

  it('one who lost his barracks place while out is on his own again, and given a place like any soldier', () => {
    world(); const { home }=lands(1);
    const [bx,by]=blockOf(N(1).capTile), other=regionAt(bx,by+1); cedeRegion(other,1); census();
    const a=army(1,10,home);
    expect(armyOrder(1,a.id,'station',other)).toBe(true);
    until(() => a.mode===A_HOLD, 3000);
    const h=W.humans.find(h => h.war===a.id)!;
    h.base=-1; run(1); h.base=-1;   // (no place: as when his barracks shrank)
    until(() => h.war<0, 2*BOOK+2);
    expect(armyOrder(1,a.id,'return')).toBe(true);
    until(() => a.mode===A_HOME && inBarracks(h), 4000);
  });
});

describe('v201: a kingdom that falls', () => {
  it('leaves no occupation behind: a contested region we occupy goes whole to us when its other holder falls (the v200 bug: it stayed occupied for ever)', () => {
    world(); const { home }=lands(0);
    const [bx,by]=blockOf(N(1).capTile), r=regionAt(bx+1,by); if (region[N(2).capTile]===r) return;
    const tiles=RG.tiles.slice(RG.start[r],RG.start[r+1]);
    tiles.forEach((t,i) => setOwner(t,i%2 ? 1 : 2)); census(); updateRegions();
    expect(W.rOwner[r]).toBe(0); expect(contested(r)).toBe(true);
    const a=army(1,10,home); war(1,2);
    expect(armyOrder(1,a.id,'attack',r)).toBe(true);
    until(() => W.rOcc[r]===1, 6000);
    annex(2,1); run(10);
    expect(N(2).alive).toBe(false);
    expect(W.rOcc[r]).toBe(0);
    expect(W.rOwner[r]).toBe(1); expect(tiles.every(t => owner[t]===1 && !occ[t])).toBe(true);
  });
});
