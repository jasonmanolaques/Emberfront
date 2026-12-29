// The Grand Ducat claim (since v200: sim/grand.ts, sim/worldwar.ts): 50,000 ducats to claim it, 4 minutes for a rival to rise, 2 minutes for the
// world to take sides, then a world war until a side's leader falls or yields. The map is all grass cut into square regions, as in pacts.test.ts.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { TW, TH, NT, T_GRASS, GAME_SPEED } from '../src/core/constants';
import { W, isLand, terr, pBuild } from '../src/sim/state';
import { newWorld, startMatch, tick, queueCommand } from '../src/sim/sim';
import { labelWorld, allocIsles } from '../src/sim/naval';
import { census } from '../src/sim/census';
import { setRegions, cedeRegion, region, RG } from '../src/sim/regions';
import { declareWar, declareProblem, offerPeace, makePeace, atWar, allied, annex, P_WHITE } from '../src/sim/war';
import { proposeTreaty, treatyProblem, cutProblem, coalitions, coalLeadOf, leaderOf, T_ALLY, T_FED, T_TRADE } from '../src/sim/pacts';
import { GD, GD_GOLD, GD_CLAIM_TICKS, GD_RALLY_TICKS, GD_NONE, GD_CLAIM, GD_RALLY, GD_WAR, GD_WON, S_DUCAT, S_RIVAL, claimProblem, rivalProblem,
  sideProblem, yieldProblem, sideOf, worldWar, phaseLeft, hoarding, tally, contribution, sideDeaths, capitulated } from '../src/sim/grand';
import { outcome } from '../src/sim/victory';
import { weariness, crownShare, sideShades } from '../src/sim/worldwar';
import { colourGap } from '../src/core/countries';
import { listen } from '../src/sim/events';
import { setMode } from '../src/sim/modes';
import { TUT_MAP } from '../src/sim/tutmap';

const N = (i: number) => W.nations[i];
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const SEC = 10*GAME_SPEED;
const S = 40;
const regionAt = (bx: number, by: number) => by*10+bx+1;
const grand = (o: number, act: 'claim' | 'rival' | 'side' | 'yield', side?: number) => { queueCommand({ type:'grand', nation:o, act, ...(side ? { side } : {}) }); run(1); };

/** A flat grass map cut into square regions: the player and `rivals` bots that never think of their own, all poor (no claims) but o's given. */
function world(rivals=5){
  newWorld(7);
  isLand.fill(1); terr.fill(T_GRASS); pBuild.fill(1);
  W.landTiles=Int32Array.from({ length: NT }, (_, i) => i); W.landCount=NT;
  labelWorld();
  if (!startMatch((TH/2)*TW+TW/2, rivals)) throw new Error('no spawn');
  allocIsles();
  const names: string[]=[]; for (let by=0;by<7;by++) for (let bx=0;bx<10;bx++) names.push(`R${bx}.${by}`);
  setRegions(t => regionAt(((t%TW)/S)|0, (((t/TW)|0)/S)|0), names);
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; n.humanProg=-1e9; n.gold=1000; n.stock=[500,500,500]; }
  for (const n of W.nations.slice(1)) cedeRegion(region[n.capTile],n.id);
  census();
  W.dipNext.fill(1e9);
}
const rich = (o: number) => { N(o).gold=GD_GOLD+500; };

beforeEach(() => { GD.on=true; });
afterEach(() => { GD.on=false; });

describe('claiming the Grand Ducat', () => {
  it('needs 50,000 ducats in the treasury, in Grand Ducat mode, once; the world sees the 4 minutes run', () => {
    world();
    expect(claimProblem(1)).toMatch(/50,000/);
    rich(1); expect(claimProblem(1)).toBe(null);
    grand(1,'claim');
    expect(W.gd.phase).toBe(GD_CLAIM); expect(W.gd.ducat).toBe(1);
    expect(phaseLeft()).toBeGreaterThan(GD_CLAIM_TICKS-3);
    expect(N(1).gold).toBeGreaterThan(GD_GOLD);   // (the claim costs nothing)
    rich(2); expect(claimProblem(2)).toMatch(/claims it/);
    expect(claimProblem(1)).toMatch(/already/);
    expect(rivalProblem(1)).toMatch(/You claim it/);
    expect(rivalProblem(3)).toMatch(/50,000/);
    expect(rivalProblem(2)).toBe(null);
  });
  it('a claim that stands its 4 minutes with no rival wins the match alone', () => {
    world(); rich(1); grand(1,'claim');
    run(GD_CLAIM_TICKS-5); expect(W.gd.phase).toBe(GD_CLAIM); expect(outcome(1)).toBe(null);
    run(6);
    expect(W.gd.phase).toBe(GD_WON); expect(W.gd.winner).toBe(1); expect(W.gd.how).toBe('time');
    const o=outcome(3)!; expect(o.kind).toBe('grand'); expect(o.winners).toEqual([1]);
    expect(outcome(1)!.winners).toContain(1);
    expect(claimProblem(2)).toMatch(/decided/);
  });
  it('a claimant that falls has claimed nothing: another may claim', () => {
    world(); rich(1); grand(1,'claim');
    annex(1,2);
    run(1);
    expect(W.gd.phase).toBe(GD_NONE);
    rich(3); expect(claimProblem(3)).toBe(null);
  });
  it('not in a 1v1 or 2v2, nor in the tutorial', () => {
    world(1); setMode('duel'); rich(1);
    expect(claimProblem(1)).toMatch(/Only in Grand Ducat/);
    world(); W.map=TUT_MAP; rich(1);
    expect(claimProblem(1)).toMatch(/Only in Grand Ducat/);
  });
});

describe('the Grand Rival and the taking of sides', () => {
  it('the rival cuts every tie with the claimant; each leads a side; 2 minutes to choose, for good; a protectorate goes with its overlord', () => {
    world(); rich(1);
    proposeTreaty(2,1,T_ALLY); W.proposals=[];   // (2 and 1 allies first: the player is asked, so ally them directly below)
    grand(1,'claim');
    rich(2); grand(2,'rival');
    expect(W.gd.phase).toBe(GD_RALLY); expect(W.gd.rival).toBe(2);
    expect(sideOf(1)).toBe(S_DUCAT); expect(sideOf(2)).toBe(S_RIVAL);
    expect(allied(1,2)).toBe(false);
    expect(treatyProblem(1,2,T_ALLY)).toMatch(/world war is coming/);
    expect(declareProblem(1,2)).toMatch(/world war is coming/);
    expect(sideProblem(1,S_RIVAL)).toMatch(/You lead a side/);
    expect(sideProblem(3,S_RIVAL)).toBe(null);
    grand(3,'side',S_RIVAL);
    expect(sideOf(3)).toBe(S_RIVAL);
    expect(sideProblem(3,S_DUCAT)).toMatch(/You have chosen/);
    W.leader[5]=4;   // (5 a protectorate of 4)
    expect(sideProblem(5,S_DUCAT)).toMatch(/overlord/);
    grand(4,'side',S_DUCAT);
    expect(sideOf(4)).toBe(S_DUCAT); expect(sideOf(5)).toBe(S_DUCAT);
    expect(rivalProblem(6)).toMatch(/risen/);
  });
  it('when the time is up the rest even the sides out, the wars within a side end, and every kingdom of one side is at war with every one of the other', () => {
    world(); rich(1); grand(1,'claim'); rich(2); grand(2,'rival');
    for (const n of W.nations.slice(1)) n.nextThink=1e9;
    for (let o=3;o<=6;o++) W.gd.botAt[o]=1e9;   // (the bots wait: the time runs out on them)
    declareWar(3,4); expect(atWar(3,4) || W.aggr[3*W.M+4]).toBeTruthy();
    grand(3,'side',S_DUCAT); grand(4,'side',S_DUCAT);   // (two kingdoms in a quarrel choose the same side)
    run(GD_RALLY_TICKS);
    expect(W.gd.phase).toBe(GD_WAR); expect(worldWar()).toBe(true);
    for (let o=1;o<W.M;o++) if (N(o).alive) expect(sideOf(o)).toBeGreaterThan(0);
    expect(sideOf(5)===S_RIVAL || sideOf(6)===S_RIVAL).toBe(true);   // (the undecided go to the weaker side: the rival's, three against one)
    expect(W.gd.chose[5]).toBe(-1);
    for (let a=1;a<W.M;a++) for (let b=a+1;b<W.M;b++){
      if (!N(a).alive || !N(b).alive) continue;
      if (sideOf(a)===sideOf(b)){ expect(atWar(a,b)).toBe(false); expect(allied(a,b)).toBe(true); }
      else { expect(atWar(a,b)).toBe(true); expect(allied(a,b)).toBe(false); }
    }
    expect(coalLeadOf(3)).toBe(1); expect(coalLeadOf(2)).toBe(2);
    const cs=coalitions(); expect(cs.map(c => c.name).sort()).toEqual([`Crown of ${N(1).name}`, `League of ${N(2).name}`].sort());
    // (nothing to declare, no peace, no treaty but trade within a side, no ties to cut)
    expect(declareProblem(1,3)).toMatch(/world war/);
    offerPeace(1,2,P_WHITE); expect(W.offers[1*W.M+2]).toBe(0);
    expect(treatyProblem(1,3,T_FED)).toMatch(/world war/);
    expect(cutProblem(1,3)).toMatch(/world war/);
    run(SEC*5); expect(W.gd.phase).toBe(GD_WAR);   // (endless, until a leader capitulates)
  });
});

describe('the sides\' colours (v201)', () => {
  it('a kingdom that takes a side takes a shade of its leader\'s colour, the leaders keeping theirs; those put on a side at the end too', () => {
    world(); rich(1); grand(1,'claim');
    N(1).hex='#d0433c'; N(2).hex='#3a72d6';   // (a red claimant, a blue rival: far apart)
    const d0=N(1).hex, r0=N(2).hex, six=N(6).hex, recoloured: number[]=[];
    listen({ kingdomRecoloured: o => recoloured.push(o) });
    rich(2); grand(2,'rival');
    for (let o=3;o<=6;o++) W.gd.botAt[o]=1e9;
    expect(N(1).hex).toBe(d0); expect(N(2).hex).toBe(r0);
    grand(3,'side',S_DUCAT); grand(4,'side',S_RIVAL);
    expect(sideShades(d0)).toContain(N(3).hex); expect(sideShades(r0)).toContain(N(4).hex);
    expect(N(3).hex).not.toBe(d0); expect(N(4).hex).not.toBe(r0);
    expect(colourGap(N(3).hex,d0)).toBeLessThan(colourGap(N(3).hex,r0));   // (the Crown's family, not the League's)
    expect(N(6).hex).toBe(six);   // (not chosen yet)
    run(GD_RALLY_TICKS);
    for (const o of [5,6]){ const L=sideOf(o)===S_DUCAT ? d0 : r0; expect(sideShades(L)).toContain(N(o).hex); }
    expect(recoloured).toEqual(expect.arrayContaining([3,4,5,6])); expect(recoloured).not.toContain(1); expect(recoloured).not.toContain(2);
  });
  it('leaders\' colours too alike to tell the sides apart: the rival\'s turns to the other side of the wheel', () => {
    world(); rich(1); grand(1,'claim');
    N(1).hex='#d0433c'; N(2).hex='#c8463a';
    rich(2); grand(2,'rival');
    expect(N(1).hex).toBe('#d0433c');
    expect(colourGap(N(1).hex,N(2).hex)).toBeGreaterThan(0.3);
  });
  it('the shades stay in the family, and are worked out the same way every time', () => {
    for (const hex of ['#d0433c','#3a72d6','#e0b432','#3a3a40','#e6e2d8']){
      const sh=sideShades(hex); expect(new Set(sh).size).toBeGreaterThan(6);
      for (const c of sh){ expect(c).toMatch(/^#[0-9a-f]{6}$/); expect(colourGap(c,hex)).toBeLessThan(0.5); expect(colourGap(c,hex)).toBeGreaterThan(0.03); }
      expect(sideShades(hex)).toEqual(sh);
    }
  });
});

describe('the world war\'s tables (v201)', () => {
  it('count each kingdom\'s kills of the other side and its deaths, from the world war on; a wounded man counts back; the order: a death a point, a kill three', () => {
    world(); rich(1); grand(1,'claim'); rich(2); grand(2,'rival');
    for (let o=3;o<=6;o++) W.gd.botAt[o]=1e9;
    grand(3,'side',S_DUCAT); grand(4,'side',S_RIVAL);
    tally(3,4); expect(W.gd.kills[3]).toBe(0);   // (before the world war: in W.kills only)
    expect(W.kills[3*W.M+4]).toBe(1);
    run(GD_RALLY_TICKS); expect(W.gd.phase).toBe(GD_WAR);
    const k0=W.kills[3*W.M+4];
    tally(3,4); tally(3,4); tally(3,2); tally(4,3); tally(4,3,-1); tally(4,1);
    expect(W.kills[3*W.M+4]).toBe(k0+2);
    expect(W.gd.kills[3]).toBe(3); expect(W.gd.deaths[4]).toBe(2); expect(W.gd.deaths[2]).toBe(1);
    expect(W.gd.kills[4]).toBe(1); expect(W.gd.deaths[3]).toBe(0); expect(W.gd.deaths[1]).toBe(1);
    const mate=[5,6].find(o => sideOf(o)===S_DUCAT) ?? 1; const before=W.gd.kills[3]; tally(3,mate);
    if (mate!==3) expect(W.gd.kills[3]).toBe(before);   // (a side's own: not counted)
    expect(contribution(3)).toBe(W.gd.deaths[3]+3*W.gd.kills[3]);
    expect(sideDeaths(S_RIVAL)).toBe(W.gd.deaths[2]+W.gd.deaths[4]+[5,6].filter(o => sideOf(o)===S_RIVAL).reduce((k,o) => k+W.gd.deaths[o],0));
    expect(capitulated(3)).toBe(false); annex(3,2); expect(capitulated(3)).toBe(true);
  });
});

describe('the end of the world war', () => {
  function toWar(){
    world(); rich(1); grand(1,'claim'); rich(2); grand(2,'rival');
    grand(3,'side',S_DUCAT); grand(4,'side',S_RIVAL); grand(5,'side',S_RIVAL); grand(6,'side',S_DUCAT);
    run(GD_RALLY_TICKS);
    expect(W.gd.phase).toBe(GD_WAR);
  }
  it('a leader yields: the other is the Grand Ducat, its side wins with it, and the wars across the sides end', () => {
    toWar();
    expect(yieldProblem(3)).toMatch(/leader/);
    grand(2,'yield');
    expect(W.gd.phase).toBe(GD_WON); expect(W.gd.winner).toBe(1); expect(W.gd.loser).toBe(2); expect(W.gd.how).toBe('yield');
    const o=outcome(4)!; expect(o.kind).toBe('grand'); expect([...o.winners].sort()).toEqual([1,3,6]);
    run(SEC*2);
    expect(W.gd.peace.length).toBe(0);
    for (let a=1;a<W.M;a++) for (let b=1;b<W.M;b++) expect(atWar(a,b)).toBe(false);
  });
  it('a bot leader worn out yields: its side, not the stronger, lost ground enough since the war began', () => {
    toWar();
    expect(weariness(0)).toBeCloseTo(0.15); expect(weariness(10)).toBeCloseTo(0.1); expect(weariness(60)).toBeCloseTo(0.04);
    run(10*SEC); expect(W.gd.phase).toBe(GD_WAR);   // (nothing lost: the war goes on)
    let k=0; for (let r=1;r<RG.n && k<6;r++) if (!W.rOwner[r]){ cedeRegion(r,3); k++; }   // (the Crown takes much land)
    expect(crownShare()-W.gd.share0).toBeGreaterThan(0.15);
    run(6*SEC);
    expect(W.gd.phase).toBe(GD_WON); expect(W.gd.winner).toBe(1); expect(W.gd.loser).toBe(2); expect(W.gd.how).toBe('yield');   // (the rival, a bot, yields)
  });
  it('a leader whose castle falls loses at once', () => {
    toWar();
    annex(1,4);
    const o=outcome(3)!; expect(o.kind).toBe('grand'); expect(o.winners).toContain(2); expect(o.winners).not.toContain(3);
    run(1);
    expect(W.gd.phase).toBe(GD_WON); expect(W.gd.winner).toBe(2); expect(W.gd.how).toBe('fall');
  });
});

describe('the bots', () => {
  it('claim with the ducats, rise against a claim, and take their sides within the 2 minutes', () => {
    world(); rich(3);
    run(SEC+1);
    expect(W.gd.phase).toBe(GD_CLAIM); expect(W.gd.ducat).toBe(3);
    rich(5); run(SEC+1);
    expect(W.gd.phase).toBe(GD_RALLY); expect(W.gd.rival).toBe(5);
    run(75*SEC);
    expect(sideOf(1)).toBe(0);   // (the player has not chosen; a bot with no reason to prefer a side waits to be placed where the sides are even)
    for (let o=2;o<W.M;o++) if (N(o).alive && W.gd.chose[o]>0) expect(sideOf(o)).toBeGreaterThan(0);
    run(GD_RALLY_TICKS);
    expect(W.gd.phase).toBe(GD_WAR);
    for (let o=1;o<W.M;o++) if (N(o).alive) expect(sideOf(o)).toBeGreaterThan(0);   // (at the end of the 2 minutes everyone has a side)
  });
  it('save their treasury close to the claim, and while they could still rise against one', () => {
    world();
    N(2).gold=GD_GOLD*0.7; expect(hoarding(N(2))).toBe(true);
    N(2).gold=GD_GOLD*0.3; expect(hoarding(N(2))).toBe(false);
    rich(3); run(SEC+1); expect(W.gd.ducat).toBe(3);
    N(2).gold=GD_GOLD*0.3; N(2).income=200; expect(hoarding(N(2))).toBe(true);   // (it would have the ducats within the 4 minutes)
    N(2).income=1; expect(hoarding(N(2))).toBe(false);
    expect(hoarding(N(3))).toBe(false);   // (the claimant need not)
    void makePeace; void leaderOf; void T_TRADE;
  });
});

describe('online', () => {
  it('the relay server passes on every command the sim takes (the Grand Ducat\'s too), but the leave it makes itself', () => {
    const sim=readFileSync(new URL('../src/sim/sim.ts', import.meta.url),'utf8'), srv=readFileSync(new URL('../server/server.ts', import.meta.url),'utf8');
    const takes=new Set([...sim.matchAll(/c\.type==='(\w+)'/g)].map(m => m[1])); takes.delete('leave');
    const list=/const COMMANDS = new Set\(\[([^\]]*)\]\)/.exec(srv)![1], passes=new Set([...list.matchAll(/'(\w+)'/g)].map(m => m[1]));
    expect(takes.has('grand')).toBe(true);
    for (const t of takes) expect(passes.has(t),t).toBe(true);
  });
});

