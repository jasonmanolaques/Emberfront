// Game modes (since v172): 1v1 and 2v2 play by quicker rules (gold ×2, soldiers ×2 dearer, villagers born four times as fast at base);
// Grand Ducat (since v179): gold ×1.5, wages ×1.5, buildings 10% cheaper. The teams of a 2v2 are in pacts.test.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { W } from '../src/sim/state';
import { newWorld } from '../src/sim/sim';
import { incomeParts } from '../src/sim/sim';
import { beginPick, endPick } from '../src/sim/pick';
import { humanRate, armorPrice, ARMOR_COPPER } from '../src/sim/population';
import { setMode, teamsOn, GRAND, GRAND_RULES } from '../src/sim/modes';
import { wageOf, declareProblem, offerPeace, endWar, began, P_GOALS } from '../src/sim/war';
import { costFor, structureOf, STRUCTURES } from '../src/sim/buildings';
import { B_BARRACKS } from '../src/core/constants';

describe('game modes (v172)', () => {
  it('1v1 and 2v2: gold twice as fast, soldiers and armour twice as dear, four times the base births (against the base numbers)', () => {
    newWorld(5,'britain');
    expect(beginPick('GB',1,[],[],{ mode:'duel' })).toBe(true);
    expect(W.mode).toBe('duel'); expect(teamsOn()).toBe(false);
    const n=W.nations[1]; n.taxpayers=50; n.tiles=400; n.capTile=0;
    const small={ ...incomeParts(n) }, born=humanRate(n,10), armour=armorPrice();
    W.mode='grand';
    const big=incomeParts(n);
    expect(small.tax).toBeCloseTo(big.tax*2); expect(small.land).toBeCloseTo(big.land*2);
    expect(born-humanRate(n,10)).toBeCloseTo(3);
    expect(armour).toBe(ARMOR_COPPER*2); expect(armorPrice()).toBe(ARMOR_COPPER);
  });

  it('a new match is Grand Ducat with no teams unless its rules say otherwise', () => {
    newWorld(5,'balkan');
    beginPick(['GR','RS','BG','RO'],0,[],[],{ mode:'skirmish', teams:[3,3,7,7] });
    expect([...W.team]).toEqual([0,3,3,7,7]);
    newWorld(5,'balkan'); beginPick('GR',3);
    expect(W.mode).toBe('grand'); expect(teamsOn()).toBe(false);
    setMode('duel'); expect(teamsOn()).toBe(false);   // (teams only in a 2v2)
  });

  it('a 1v1 or 2v2 is one war from the start (v199): every kingdom at war with every one not on its team, nothing to declare, no peace', () => {
    newWorld(5,'britain'); beginPick('GB',1,[],[],{ mode:'duel' }); endPick();
    const M=W.M;
    expect(W.wars[1*M+2]).toBe(1); expect(W.wars[2*M+1]).toBe(1); expect(W.atWar[1*M+2]).toBe(1);
    expect(began(1,2) && began(2,1)).toBe(true);   // (each side counts as having begun it)
    expect(declareProblem(1,2)).not.toBeNull();
    offerPeace(1,2); endWar(2,1,P_GOALS); expect(W.offers[1*M+2]).toBe(0); expect(W.offers[2*M+1]).toBe(0);
    newWorld(5,'balkan'); beginPick(['GR','RS','BG','RO'],0,[],[],{ mode:'skirmish', teams:[3,3,7,7] }); endPick();
    const M4=W.M, at=(a: number, b: number) => W.wars[a*M4+b]===1;
    expect(at(1,2) || at(3,4)).toBe(false);   // (teammates: allies to the end)
    expect(at(1,3) && at(1,4) && at(2,3) && at(2,4)).toBe(true);
    newWorld(5,'balkan'); beginPick('GR',3); endPick();
    let any=false; for (let i=0;i<W.wars.length;i++) if (W.wars[i]) any=true;
    expect(any).toBe(false);   // (Grand Ducat: peace until someone declares war)
  });

  describe('Grand Ducat economy (v179)', () => {
    afterEach(() => { Object.assign(GRAND, { income: 1, wages: 1, build: 1 }); });
    it('gold income and soldiers\' wages ×1.5, every building 10% cheaper (to a tenth); armour as ever; the small modes unchanged', () => {
      newWorld(5,'britain'); beginPick('GB',1);
      const n=W.nations[1]; n.taxpayers=50; n.tiles=400; n.capTile=0;
      const h={ elite:0, arch:false } as any;
      const base={ ...incomeParts(n) }, wage=wageOf(h), cost=STRUCTURES.map(s => costFor(n,s)), armour=armorPrice();
      Object.assign(GRAND, GRAND_RULES);
      expect(W.mode).toBe('grand');
      const now=incomeParts(n);
      expect(now.tax).toBeCloseTo(base.tax*1.5); expect(now.land).toBeCloseTo(base.land*1.5);
      expect(wageOf(h)).toBeCloseTo(wage*1.5);
      expect(armorPrice()).toBe(armour);
      STRUCTURES.forEach((s,i) => costFor(n,s).forEach((c,g) => expect(c).toBeCloseTo(Math.round(cost[i][g]*0.9*10)/10)));
      expect(costFor(n,structureOf(B_BARRACKS)!)).toEqual([2.7,1.8,4.5]);   // (3 wood, 2 stone, 5 copper before)
      setMode('duel');
      expect(incomeParts(n).tax).toBeCloseTo(base.tax*2); expect(wageOf(h)).toBeCloseTo(wage*2);
      expect(costFor(n,structureOf(B_BARRACKS)!)).toEqual([3,2,5]);
    });
  });
});
