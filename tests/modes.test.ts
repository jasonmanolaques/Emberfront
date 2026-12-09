// Game modes (since v172): 1v1 and 2v2 play by quicker rules (gold ×2, soldiers ×2 dearer, villagers born four times as fast at base);
// Grand Ducat as ever. The teams of a 2v2 are in pacts.test.ts.
import { describe, it, expect } from 'vitest';
import { W } from '../src/sim/state';
import { newWorld } from '../src/sim/sim';
import { incomeParts } from '../src/sim/sim';
import { beginPick } from '../src/sim/pick';
import { humanRate, armorPrice, ARMOR_COPPER } from '../src/sim/population';
import { setMode, teamsOn } from '../src/sim/modes';

describe('game modes (v172)', () => {
  it('1v1 and 2v2: gold twice as fast, soldiers and armour twice as dear, four times the base births; Grand Ducat unchanged', () => {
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
});
