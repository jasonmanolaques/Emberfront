// Diplomacy: trade agreements, coalitions (led by their founder, since v163), calls to arms, the faction traitor, and the federation.
// The map is all grass cut into square regions 40 tiles a side (10 across, 7 down), as in war.test.ts.
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, NP, PW, T_GRASS, GAME_SPEED, B_EMBASSY } from '../src/core/constants';
import { build, placeProblem, toRuins, SIZE, captureBuilding } from '../src/sim/buildings';
import { W, isLand, terr, pBuild, pEmb, pEmbT, pOwner } from '../src/sim/state';
import { newWorld, startMatch, tick, queueCommand } from '../src/sim/sim';
import { labelWorld, allocIsles } from '../src/sim/naval';
import { census } from '../src/sim/census';
import { RG, region, setRegions, cedeRegion } from '../src/sim/regions';
import { offerPeace, acceptPeace, risingOf, P_WHITE, P_INDEP, P_SUBJ, declareWar, declareProblem, inCrisis, crisisWait, makePeace, allied, armyProblem, dmgMul, occupiedBy, CRISIS_TICKS, P_GOALS, lockWars } from '../src/sim/war';
import { occupyRegion } from '../src/sim/regions';
import { deliver, isTraitor, PROTECT_GOODS, PROTECT_GOLD } from '../src/sim/goods';
import { embassiesOf, embassyFor, embassyOf, freeEmbassy, cutTies, cutProblem, cutLeft, CUT_TICKS, proposeTreaty, treatyProblem, treatyAnswer, answerTreaty, cancelTreaty, cancelProblem, tradeOf, tradeFor, answerCall, approveWar, leaderOf, callsTo,
  T_TRADE, T_ALLY, T_FED, TRADE_TICKS, TRADE_SHARE, CALL_TICKS, TRAITOR_TICKS, APPROVE_TICKS, coalitions, coalLeadOf, coalMembers, COALITION_MAX } from '../src/sim/pacts';

import { setMode, teamsOn, TEAM_COLORS } from '../src/sim/modes';

const N = (i: number) => W.nations[i];
const M = () => W.M;
const run = (n: number) => { for (let i=0;i<n;i++) tick(); };
const SEC = 10*GAME_SPEED;
const S = 40;
const regionAt = (bx: number, by: number) => by*10+bx+1;

/** A flat grass map cut into square regions: the player and `rivals` bots that never think of their own, every one with an embassy. */
function world(rivals=3){
  newWorld(7);
  isLand.fill(1); terr.fill(T_GRASS); pBuild.fill(1);
  W.landTiles=Int32Array.from({ length: NT }, (_, i) => i); W.landCount=NT;
  labelWorld();
  if (!startMatch((TH/2)*TW+TW/2, rivals)) throw new Error('no spawn');
  allocIsles();
  const names: string[]=[]; for (let by=0;by<7;by++) for (let bx=0;bx<10;bx++) names.push(`R${bx}.${by}`);
  setRegions(t => regionAt(((t%TW)/S)|0, (((t/TW)|0)/S)|0), names);
  for (const n of W.nations.slice(1)){ n.nextThink=1e9; n.nextWar=1e9; n.humanProg=-1e9; n.gold=1e5; }
  census();
  for (const n of W.nations.slice(1)) embassies(n.id,3);
  W.dipNext.fill(1e9);   // (the bots propose nothing of their own here)
}
/** k embassies for kingdom o (2×1 plots each), on free plots nearest its castle. */
function embassies(o: number, k: number){
  const n=N(o), cq=n.capPlot, cx=cq%PW, cy=(cq/PW)|0;
  cedeRegion(region[n.capTile],o); census();   // (room round its castle: the whole region)
  const order=Array.from({ length: NP }, (_,q) => q).sort((p,q) => Math.hypot(p%PW-cx,((p/PW)|0)-cy)-Math.hypot(q%PW-cx,((q/PW)|0)-cy));
  let built=0;
  for (const q of order){ if (built>=k) break; n.stock=[100,100,100]; if (!placeProblem(n,q,B_EMBASSY) && build(n,q,B_EMBASSY)) built++; }
  if (built<k) throw new Error('no room for embassies');
}
const castleFree = (r: number) => !W.nations.slice(1).some(n => n.alive && n.capTile>=0 && region[n.capTile]===r);
/** Two side-by-side regions, neither with a castle: the first given to a, the second to d (so they border). Returns d's. */
function border(a: number, d: number, row: number){
  for (let bx=0;bx<9;bx++){
    const p=regionAt(bx,row), q=regionAt(bx+1,row);
    if (!castleFree(p) || !castleFree(q) || W.rOwner[p] || W.rOwner[q]) continue;
    cedeRegion(p,a); cedeRegion(q,d); census();
    return q;
  }
  throw new Error('no room');
}

describe('trade agreements', () => {
  it('every 60 s each side gets 15% of what the other made, nothing taken from it; either side may cancel', () => {
    world();
    expect(proposeTreaty(1,2,T_TRADE)).toBe(true);   // (equal kingdoms: the bot agrees)
    expect(tradeOf(1,2)).toBeTruthy();
    expect(treatyProblem(1,2,T_TRADE)).toMatch(/Already trading/);
    const s1=N(1).stock.slice(), s2=N(2).stock.slice();
    deliver(N(1),0,100); deliver(N(2),2,40);   // (the player makes 100 wood, the bot 40 copper)
    const e=tradeFor(1,2)!;
    expect(e.get[2]).toBeCloseTo(40*TRADE_SHARE); expect(e.give[0]).toBeCloseTo(100*TRADE_SHARE);
    expect(TRADE_TICKS).toBe(60*SEC);
    N(1).stock=[...s1]; N(1).stock[0]+=100; N(2).stock=[...s2]; N(2).stock[2]+=40;
    const before1=N(1).stock.slice(), before2=N(2).stock.slice();
    W.trades[0].at=W.tickN-TRADE_TICKS+1; run(1);
    // (both still have what they made, and each has its share of the other's on top; a tick's own production may add a little)
    expect(N(1).stock[2]-before1[2]).toBeGreaterThanOrEqual(40*TRADE_SHARE-1e-9);
    expect(N(2).stock[0]-before2[0]).toBeGreaterThanOrEqual(100*TRADE_SHARE-1e-9);
    expect(N(1).stock[0]).toBeGreaterThanOrEqual(before1[0]-1e-9);
    expect(tradeFor(1,2)!.get.every(k => k<1)).toBe(true);   // (the count starts again)
    expect(cancelProblem(2,1,T_TRADE)).toBeNull();
    expect(cancelTreaty(2,1,T_TRADE)).toBe(true);
    expect(tradeOf(1,2)).toBeUndefined();
  });

  it('a bot trades gladly with a kingdom strong in what it lacks, and turns down one that makes far less', () => {
    world();
    W.tickN=10000;
    N(2).made=[2000,2000,100];   // (the bot is short of copper)
    N(1).made=[200,200,1500];    // (the player makes plenty of it, less in all)
    let yes=0; for (let i=0;i<40;i++) if (treatyAnswer(1,2,T_TRADE)===null) yes++;
    expect(yes).toBeGreaterThan(30);
    N(1).made=[150,150,20];      // (little of anything)
    let no=0; for (let i=0;i<40;i++) if (treatyAnswer(1,2,T_TRADE)!==null) no++;
    expect(no).toBe(40);
    expect(treatyAnswer(1,2,T_TRADE)).toMatch(/too little/);
  });

  it('each embassy holds one treaty, the proposer\'s; the other side needs none (since v162)', () => {
    world(); N(2).strength=N(1).strength;
    const mine=embassiesOf(1), theirs=embassiesOf(2);
    expect(mine.length).toBe(3); expect(SIZE[B_EMBASSY]).toEqual([2,1]);
    expect(mine.every(q => !pEmb[q])).toBe(true);   // (holding nothing yet)
    for (const q of theirs) toRuins(q);             // (the other side has no embassy: it doesn't need one)
    expect(proposeTreaty(1,2,T_TRADE)).toBe(true);
    const e=embassyOf(1,2,T_TRADE); expect(e).toBeGreaterThanOrEqual(0); expect(pEmb[e]).toBe(2); expect(pEmbT[e]).toBe(T_TRADE);
    N(2).strength=N(1).strength;
    expect(proposeTreaty(1,2,T_ALLY)).toBe(true);
    const f=embassyOf(1,2,T_ALLY); expect(f).toBeGreaterThanOrEqual(0); expect(f).not.toBe(e);   // (a second treaty takes a second embassy)
    expect(mine.filter(q => pEmb[q]).length).toBe(2);
    // every embassy holding a treaty: no more till one is freed
    for (const q of mine) if (!pEmb[q]){ pEmb[q]=4; pEmbT[q]=T_TRADE; W.trades.push({ a:1, b:4, at:W.tickN, sa:[0,0,0], sb:[0,0,0] }); }
    expect(treatyProblem(1,3,T_TRADE)).toMatch(/Every embassy holds a treaty/);
    // ending the trade frees its embassy
    expect(cancelTreaty(1,2,T_TRADE)).toBe(true);
    expect(pEmb[e]).toBe(0); expect(pEmbT[e]).toBe(0);
    expect(treatyProblem(1,3,T_TRADE)).toBeNull();
  });

  it('a federation between allies ends their alliance as a treaty: the embassy that held it is free', () => {
    world(); W.leader.fill(0);
    // the bot (2) asks the player (1) for an alliance: 2's embassy holds it, none of the player's
    expect(proposeTreaty(2,1,T_ALLY)).toBe(true); expect(answerTreaty(1,2,T_ALLY,true)).toBe(true);
    const a=embassyOf(2,1,T_ALLY); expect(a).toBeGreaterThanOrEqual(0);
    expect(embassiesOf(1).every(q => !pEmb[q])).toBe(true);
    // the player makes 2 its protectorate from its own embassy: the alliance's embassy is free again
    N(1).strength=1000; N(2).strength=10; N(3).strength=900; W.contact[2*M()+3]=W.contact[3*M()+2]=1;
    expect(treatyProblem(1,2,T_FED)).toBeNull();
    expect(proposeTreaty(1,2,T_FED)).toBe(true);
    expect(leaderOf(2)).toBe(1); expect(allied(1,2)).toBe(true);
    expect(embassyOf(1,2,T_FED)).toBeGreaterThanOrEqual(0);
    expect(pEmb[a]).toBe(0); expect(pEmbT[a]).toBe(0);
  });

  it('cutting diplomatic ties ends every treaty lawfully; a hostile act within a minute makes a faction traitor', () => {
    world();
    W.leader.fill(0);
    expect(proposeTreaty(1,2,T_TRADE)).toBe(true);
    W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    expect(cutProblem(1,2)).toBeNull();
    queueCommand({ type:'cutTies', nation:1, target:2 }); tick();
    expect(tradeOf(1,2)).toBeUndefined(); expect(allied(1,2)).toBe(false);
    expect(embassyFor(1,2)).toBe(-1); expect(embassyFor(2,1)).toBe(-1);   // (the embassies free again)
    expect(isTraitor(1)).toBe(false);   // (lawful)
    expect(cutLeft(1,2)).toBeGreaterThan(0); expect(CUT_TICKS).toBe(60*SEC);
    border(1,2,0);
    expect(declareWar(1,2)).toBe(true);   // (within the minute)
    expect(isTraitor(1)).toBe(true);
    // after the minute: no penalty
    world(); proposeTreaty(1,2,T_TRADE); cutTies(1,2); W.tickN+=CUT_TICKS+1; border(1,2,0);
    expect(declareWar(1,2)).toBe(true); expect(isTraitor(1)).toBe(false);
  });
});

describe('coalitions (since v163)', () => {
  it('the proposer founds and leads the coalition; only it invites, only kingdoms in none, up to COALITION_MAX; every member allied', () => {
    world(5); W.leader.fill(0);
    for (const n of W.nations.slice(1)) n.strength=1000;
    expect(proposeTreaty(2,3,T_ALLY)).toBe(true);
    expect(coalLeadOf(2)).toBe(2); expect(coalLeadOf(3)).toBe(2);
    expect(treatyProblem(3,4,T_ALLY)).toMatch(/Only .* can invite/);   // (a member can't bring anyone in)
    expect(treatyProblem(4,3,T_ALLY)).toMatch(/another coalition/);   // (nor be taken into a second one)
    expect(proposeTreaty(2,4,T_ALLY)).toBe(true);
    expect(allied(3,4)).toBe(true);                                      // (every member the ally of every other)
    expect(proposeTreaty(2,5,T_ALLY)).toBe(true);
    expect(coalMembers(2).length).toBe(COALITION_MAX);
    expect(treatyProblem(2,6,T_ALLY)).toMatch(/full/);
    const c=coalitions(); expect(c.length).toBe(1); expect(c[0].leader).toBe(2); expect(c[0].members[0]).toBe(2);
    // a member that ends its alliance leaves; the leader sends one out
    expect(cancelTreaty(4,3,T_ALLY)).toBe(true);
    expect(coalLeadOf(4)).toBe(0); expect(allied(4,2)).toBe(false); expect(allied(4,3)).toBe(false); expect(allied(3,5)).toBe(true);
    expect(cancelTreaty(2,5,T_ALLY)).toBe(true);
    expect(coalLeadOf(5)).toBe(0); expect(coalMembers(2)).toEqual([2,3]);
    expect(cancelTreaty(2,3,T_ALLY)).toBe(true);   // (the last one gone: no coalition at all)
    expect(coalLeadOf(2)).toBe(0); expect(coalitions().length).toBe(0);
  });

  it('a fallen leader ends its coalition; a protectorate hands its lead to its overlord', () => {
    world(5); W.leader.fill(0);
    for (const n of W.nations.slice(1)) n.strength=1000;
    proposeTreaty(2,3,T_ALLY); proposeTreaty(2,4,T_ALLY);
    N(2).alive=false; run(1);
    expect(coalLeadOf(3)).toBe(0); expect(allied(3,4)).toBe(false);
    // 1 is invited by 5 (5 leads), then makes 5 its protectorate: 1 leads now
    N(2).alive=true;
    expect(proposeTreaty(5,1,T_ALLY)).toBe(true); expect(answerTreaty(1,5,T_ALLY,true)).toBe(true);
    expect(coalLeadOf(1)).toBe(5);
    N(1).strength=1e5; N(5).strength=10; N(3).strength=900; W.contact[5*M()+3]=W.contact[3*M()+5]=1;
    expect(proposeTreaty(1,5,T_FED)).toBe(true);
    expect(leaderOf(5)).toBe(1); expect(coalLeadOf(5)).toBe(1); expect(coalLeadOf(1)).toBe(1);
  });
});

describe('alliances: calls to arms', () => {
  it('an ally that joins a crisis does not make it longer (since v163), and is at war beside its ally until that war ends, and as it ends', () => {
    world();
    border(3,2,0);   // (bot 3 will declare war on bot 2)
    W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    const mine=border(1,3,2);   // (a region of 3's beside one of the player's)
    expect(declareWar(3,2)).toBe(true);
    const call=callsTo(1); expect(call.length).toBe(1); expect(call[0].defend).toBe(true);
    const wait=crisisWait(3,2);
    expect(answerCall(1,3,2,true)).toBe(true);
    expect(crisisWait(3,2)).toBe(wait);
    run(5); expect(inCrisis(3,2)).toBe(true);
    W.crisisAt[3*M()+2]=W.tickN-CRISIS_TICKS; run(2);
    expect(W.wars[3*M()+2]).toBe(1);
    expect(W.wars[1*M()+3]).toBe(1);   // (the player's own war with 3, beside its ally's)
    expect(armyProblem(1,-1,'attack',mine)).toMatch(/gone/);   // (no army here: just the rules)
    occupyRegion(mine,1);
    makePeace(3,2,true); run(1);
    expect(W.wars[1*M()+3]).toBe(0);   // (the main war over: the joined war is over too, the same way)
    expect(W.rOwner[mine]).toBe(1);    // (war goals: what the player occupied, beside its land, is its)
    void occupiedBy; void P_GOALS;
  });

  it('declining to defend an ally makes a faction traitor for 2 minutes: half the goods, half the taxes, a quarter less damage', () => {
    world();
    const t=border(3,2,0);
    W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    declareWar(3,2); void t;
    expect(callsTo(1).length).toBe(1);
    queueCommand({ type:'call', nation:1, a:3, d:2, accept:false }); run(1);
    expect(isTraitor(1)).toBe(true);
    expect(dmgMul(1)).toBe(0.75); expect(dmgMul(2)).toBe(1);
    expect(TRAITOR_TICKS).toBe(120*SEC);
    // its taxes are halved
    const g0=N(1).gold; run(1); const traitorIncome=N(1).income;
    W.traitorUntil[1]=0; run(1);
    expect(traitorIncome).toBeLessThan(N(1).income);
    W.traitorUntil[1]=W.tickN+TRAITOR_TICKS; void g0;
    W.tickN+=TRAITOR_TICKS;
    expect(isTraitor(1)).toBe(false);
  });

  it('declining an offensive call costs nothing; a call not answered in 30 s is declined', () => {
    world();
    const t=border(1,2,0);
    W.ally[1*M()+3]=W.ally[3*M()+1]=1;
    N(3).isPlayer=true;   // (so it waits for an answer)
    declareWar(1,2); void t;
    expect(callsTo(3).length).toBe(1); expect(callsTo(3)[0].defend).toBe(false);
    answerCall(3,1,2,false);
    expect(isTraitor(3)).toBe(false);
    // a defensive call left to run out
    const u=border(2,1,3);
    W.aggr.fill(0); W.calls=[];
    declareWar(2,1); void u;
    expect(callsTo(3).length).toBe(1);
    run(CALL_TICKS+1);
    expect(callsTo(3).length).toBe(0);
    expect(isTraitor(3)).toBe(true);
  });
});

describe('federations', () => {
  it('the protectorate pays its leader a quarter of its goods as it makes them, and a tenth of its income', () => {
    world();
    N(2).strength=100; N(1).strength=1000;
    W.leader[2]=1; W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    const a=N(1).stock[1], b=N(2).stock[1];
    deliver(N(2),1,8);
    expect(N(1).stock[1]-a).toBeCloseTo(8*PROTECT_GOODS);
    expect(N(2).stock[1]-b).toBeCloseTo(8*(1-PROTECT_GOODS));
    expect(N(2).made[1]).toBe(8);
    N(2).gold=0; N(1).gold=0; run(1);
    // (its income is what is left after the tenth, and the leader got the tenth)
    if (N(2).income>0) expect(N(1).gold).toBeGreaterThan(0);
    expect(PROTECT_GOLD).toBe(0.1);
  });

  it('a bot becomes a protectorate only facing very bad odds, and only of a far stronger kingdom', () => {
    world();
    N(1).strength=5000; N(2).strength=1000; N(3).strength=1500;
    W.contact[2*M()+3]=1;
    expect(treatyAnswer(1,2,T_FED)).toMatch(/not in danger/);
    N(3).strength=8000;
    expect(treatyAnswer(1,2,T_FED)).toBeNull();
    N(1).strength=1500;
    expect(treatyAnswer(1,2,T_FED)).toMatch(/won't bow/);
  });

  it('the leader\'s wars are its protectorate\'s; a protectorate\'s declarations of war wait for the leader\'s approval, silence a refusal', () => {
    world();
    W.leader[2]=1; W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    const t=border(1,3,0);
    declareWar(1,3); void t;
    expect(W.joins.some(j => j.who===2 && j.side===1)).toBe(true);   // (joined at once: no call)
    expect(callsTo(2).length).toBe(0);
    W.aggr.fill(0); W.joins=[];
    border(2,4,2);
    expect(declareWar(2,4)).toBe(false);   // (waiting for the leader)
    expect(W.approvals.length).toBe(1);
    expect(declareProblem(2,4)).toMatch(/Waiting for your overlord/);
    expect(approveWar(1,2,true)).toBe(true);
    expect(inCrisis(2,4)).toBe(true);
    W.aggr.fill(0); W.joins=[]; W.calls=[];
    declareWar(2,4);
    run(APPROVE_TICKS+1);
    expect(W.approvals.length).toBe(0);
    expect(inCrisis(2,4)).toBe(false);   // (no word from the leader: refused)
  });

  it('a leader that won\'t defend its protectorate is a traitor, and the protectorate is free at once', () => {
    world();
    W.leader[2]=1; W.ally[1*M()+2]=W.ally[2*M()+1]=1;
    const t=border(3,2,0);
    declareWar(3,2); void t;
    expect(callsTo(1).length).toBe(1);
    answerCall(1,3,2,false);
    expect(isTraitor(1)).toBe(true);
    expect(leaderOf(2)).toBe(0);
    expect(allied(1,2)).toBe(false);
  });

  it('the player is asked: a bot\'s proposal waits for its answer', () => {
    world();
    N(2).strength=N(1).strength;
    expect(proposeTreaty(2,1,T_ALLY)).toBe(true);
    expect(W.proposals.length).toBe(1);
    expect(answerTreaty(1,2,T_ALLY,true)).toBe(true);
    expect(coalLeadOf(1)).toBe(2);
    expect(proposeTreaty(2,1,T_FED)).toBe(true);
    answerTreaty(1,2,T_FED,true);
    expect(leaderOf(1)).toBe(2);
    expect(cancelProblem(1,2,T_FED)).toMatch(/Only your overlord/);
    expect(cancelTreaty(2,1,T_FED)).toBe(true);
    expect(leaderOf(1)).toBe(0);
    void CRISIS_TICKS; void RG;
  });
});

describe('v100: embassies taken, and the independence war', () => {
  it('an embassy taken is an empty one for its taker; its loser moves the treaty to a free embassy, or the treaty lapses', () => {
    world();
    expect(proposeTreaty(1,2,T_TRADE)).toBe(true);
    const e=embassyOf(1,2,T_TRADE);
    captureBuilding(e,3);
    expect(pOwner[e]).toBe(3); expect(pEmb[e]).toBe(0); expect(pEmbT[e]).toBe(0);   // (the taker's, holding nothing)
    expect(embassyOf(1,2,T_TRADE)).toBeGreaterThanOrEqual(0); expect(embassyOf(1,2,T_TRADE)).not.toBe(e);   // (another of the player's took it on)
    expect(tradeOf(1,2)).toBeTruthy();
    for (const q of embassiesOf(1)) if (!pEmb[q]){ pEmb[q]=4; pEmbT[q]=T_TRADE; }      // (none free now)
    captureBuilding(embassyOf(1,2,T_TRADE),3);
    expect(tradeOf(1,2)).toBeUndefined();                          // (the treaty lapses)
    expect(embassyOf(1,2,T_TRADE)).toBe(-1);
    expect(isTraitor(1)).toBe(false);
  });

  /** Kingdom 2 the protectorate of 1, their embassies serving each other. */
  const federate = () => { W.leader.fill(0); expect(proposeTreaty(1,2,T_TRADE)).toBe(true); W.leader[2]=1; W.ally[1*M()+2]=W.ally[2*M()+1]=1; };
  const toWar = () => { W.crisisAt[2*M()+1]=W.tickN-CRISIS_TICKS; tick(); expect(W.wars[2*M()+1]).toBe(1); };

  it('a protectorate cutting its ties with its overlord rises: an independence war, the federation suspended; white peace makes it a protectorate again', () => {
    world(); federate();
    expect(cutProblem(2,1)).toBeNull();
    expect(cutTies(2,1)).toBe(true);
    expect(inCrisis(2,1)).toBe(true); expect(risingOf(2,1)).toBe(2);
    expect(leaderOf(2)).toBe(0); expect(allied(1,2)).toBe(false);   // (no tribute, no alliance while it lasts)
    expect(isTraitor(2)).toBe(false);
    toWar();
    offerPeace(2,1,P_WHITE); expect(acceptPeace(1,2)).toBe(true);
    expect(leaderOf(2)).toBe(1); expect(allied(1,2)).toBe(true); expect(W.indep[2]).toBe(0);
    // taken back in its crisis: a protectorate again too
    cutTies(2,1); expect(inCrisis(2,1)).toBe(true);
    queueCommand({ type:'deescalate', nation:2, target:1 }); tick();
    expect(leaderOf(2)).toBe(1); expect(inCrisis(2,1)).toBe(false);
  });

  it('independence granted: the protectorate is free and every side gets what it occupies', () => {
    world(); federate();
    const theirs=border(2,1,0);   // (a region of the overlord's beside one of the protectorate's)
    cutTies(2,1); toWar();
    occupyRegion(theirs,2);
    offerPeace(2,1,P_GOALS); expect(W.offerKind[2*M()+1]).toBe(P_INDEP);   // (the protectorate's terms)
    expect(acceptPeace(1,2)).toBe(true);
    expect(leaderOf(2)).toBe(0); expect(W.indep[2]).toBe(0);
    expect(W.rOwner[theirs]).toBe(2);
  });

  it('subjugated: a protectorate again, the overlord keeping what it occupies; what the protectorate took goes back, a pure loss', () => {
    world(); federate();
    const ofLord=border(2,1,0), ofProt=border(1,2,2);   // (one of the overlord's beside the protectorate's land; one of the protectorate's beside the overlord's)
    cutTies(2,1); toWar();
    occupyRegion(ofLord,2); occupyRegion(ofProt,1);
    offerPeace(1,2,P_GOALS); expect(W.offerKind[1*M()+2]).toBe(P_SUBJ);   // (the overlord's ultimatum)
    expect(acceptPeace(2,1)).toBe(true);
    expect(leaderOf(2)).toBe(1); expect(allied(1,2)).toBe(true);
    expect(W.rOwner[ofProt]).toBe(1);                              // (the overlord keeps it)
    expect(W.rOwner[ofLord]).toBe(1); expect(W.rOcc[ofLord]).toBe(0);   // (the protectorate's gain goes back)
  });
});

describe('2v2 teams (v172)', () => {
  it('teammates are allies from the start, in one coalition, for good; at war with the other team from the start, nothing to declare (v199); no treaties, no embassies', () => {
    world();
    setMode('skirmish',[0,1,1,2,2]);
    expect(teamsOn()).toBe(true);
    expect(allied(1,2) && allied(3,4)).toBe(true);
    expect(allied(1,3) || allied(2,4)).toBe(false);
    expect(coalLeadOf(2)).toBe(1); expect(coalLeadOf(4)).toBe(3);
    expect(coalitions().find(c => c.leader===1)?.name).toBe('Red team');
    expect(N(1).hex).toBe(TEAM_COLORS[0].hex); expect(N(3).hex).toBe(TEAM_COLORS[1].hex);
    expect(cancelProblem(1,2,T_ALLY)).toMatch(/Teammates/);
    expect(cutProblem(2,1)).toMatch(/Teammates/);
    expect(treatyProblem(1,3,T_TRADE)).toMatch(/team match/);
    expect(placeProblem(N(1),0,B_EMBASSY)).toMatch(/embassies/);
    run(SEC*3); expect(allied(1,2)).toBe(true);   // (no embassy holds it: it stands all the same)
    lockWars();   // (as when the kingdoms have their regions: sim/pick.ts endPick)
    const M=W.M, at=(a: number, b: number) => W.wars[a*M+b]===1 && W.wars[b*M+a]===1;
    expect(at(1,3) && at(1,4) && at(2,3) && at(2,4)).toBe(true);
    expect(W.wars[1*M+2] || W.wars[3*M+4]).toBe(0);   // (teammates: allies to the end)
    expect(declareWar(3,2)).toBe(false); expect(callsTo(1).length).toBe(0);
    run(SEC); expect(at(1,3)).toBe(true);
  });
});
