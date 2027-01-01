// Death animations (since v210, render/deathcause.ts chooses, render/deaths.ts plays): how a man falls follows what felled him, two ways for
// each kind of weapon, now and then a rarer death whatever the cause; those who die of want slump. Drawing only: nothing in the simulation.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { pickDeath, noteHurt, hurtOf, clearHurts, C_NONE, C_MELEE, C_MISSILE, C_GUN, CUT, SPUN, CLUTCH, PLANK, BLOWN, SPIN, HEAD, LAUNCH, STAND, SLUMP,
  P_HEAD, P_LAUNCH, P_STAND } from '../src/render/deathcause';

const dice = (seed: number) => () => { seed=(seed+0x6D2B79F5)|0; let t=Math.imul(seed^(seed>>>15),1|seed); t^=t+Math.imul(t^(t>>>7),61|t); return ((t^(t>>>14))>>>0)/4294967296; };   // (mulberry32)
const RARE = [HEAD, LAUNCH, STAND];
function shares(cause: number, mounted: boolean, n=40000){
  const rnd=dice(7+cause*31+(mounted ? 5 : 0)), c=new Map<number, number>();
  for (let i=0;i<n;i++){ const a=pickDeath(cause,mounted,false,rnd); c.set(a,(c.get(a) ?? 0)+1); }
  return new Map([...c].map(([a,k]) => [a,k/n]));
}

describe('which death', () => {
  it('two of its own for each weapon, and the rare ones whatever the cause', () => {
    for (const [cause, own] of [[C_MELEE,[CUT,SPUN]],[C_NONE,[CUT,SPUN]],[C_MISSILE,[CLUTCH,PLANK]],[C_GUN,[BLOWN,SPIN]]] as [number, number[]][]){
      const s=shares(cause,false);
      expect([...s.keys()].sort()).toEqual([...own,...RARE].sort());   // (nothing of another weapon's)
      const common=(1-P_HEAD-P_LAUNCH-P_STAND)/2;
      for (const a of own) expect(s.get(a)).toBeCloseTo(common,1);      // (the two in even measure)
      expect(s.get(HEAD)).toBeCloseTo(P_HEAD,2); expect(s.get(LAUNCH)).toBeCloseTo(P_LAUNCH,2); expect(s.get(STAND)).toBeCloseTo(P_STAND,2);
    }
    expect(P_HEAD+P_LAUNCH+P_STAND).toBeCloseTo(0.12);   // (rarer: about one in eight)
  });
  it('a rider is thrown from the saddle; the starved slump', () => {
    const s=shares(C_MELEE,true), g=shares(C_GUN,true);
    expect([...s.keys()].sort()).toEqual([PLANK,BLOWN,HEAD,LAUNCH].sort());   // (no last stand on his knees from horseback)
    expect([...g.keys()].sort()).toEqual([BLOWN,HEAD,LAUNCH].sort());
    const rnd=dice(3); for (let i=0;i<200;i++) expect(pickDeath(i%4,i%2===0,true,rnd)).toBe(SLUMP);
  });
});

describe('what felled him', () => {
  afterEach(() => { vi.restoreAllMocks(); clearHurts(); });
  it('a blow, a missile after it, and forgetting', () => {
    let t=1000; vi.spyOn(performance,'now').mockImplementation(() => t);
    noteHurt(5,C_MELEE,-1,t,2,0);
    t+=100; noteHurt(5,C_MISSILE,0,t+300,-3,0);   // (loosed in the same moment as the blow: the blow is what is seen)
    expect(hurtOf(5)?.cause).toBe(C_MELEE); expect(hurtOf(5)?.dx).toBe(2);
    t+=200; noteHurt(5,C_GUN,1,t+40,-3,1);        // (later: it takes the blow's place, with its own way and landing time)
    expect(hurtOf(5)).toMatchObject({ cause:C_GUN, proj:1, t:t+40, dx:-3, dy:1 });
    t+=1499; expect(hurtOf(5)).toBeDefined();
    t+=2; expect(hurtOf(5)).toBeUndefined();       // (long ago: not what felled him)
    expect(hurtOf(6)).toBeUndefined();
  });
});
