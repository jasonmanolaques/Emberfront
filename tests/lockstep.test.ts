import { describe, it, expect } from 'vitest';
import { W } from '../src/sim/state';
import { newWorld } from '../src/sim/sim';
import { beginPick, picking, PICK_TICKS } from '../src/sim/pick';
import { advance, stateHash } from '../src/sim/match';
import { RG } from '../src/sim/regions';
import type { Command } from '../src/sim/state';

/* Online matches are played in lockstep (since v116): every browser runs the same simulation on the same commands. These tests play one
   match of three players twice from the same seed and the same commands and check that the two runs agree to the last bit. */

/** Plays a match of three people and 61 bots on the small Europe, as the server's turns would: the commands of each turn are put in the
    queue, then the turn's two steps run. Returns the state's fingerprint every 50 steps. */
function play(turns: number, script: (turn: number) => Command[]){
  newWorld(77,'europe-s');
  expect(beginPick(['FR','FR','XX'],61,['ana','ben','cy'])).toBe(true);
  const prints: number[]=[];
  for (let t=0;t<turns;t++){
    W.commands.push(...script(t));
    advance(); advance();
    if (t%25===0) prints.push(stateHash());
  }
  return prints;
}
/** A script: the players claim regions while choosing, then settle, draft and one of them leaves. */
const script = (t: number): Command[] => {
  const out: Command[]=[];
  if (t===10){ for (let o=1;o<=3;o++){ let r=0; for (let k=1;k<RG.n && !r;k++) if (RG.land[k]>200 && (k*7+o*131)%97===0) r=k; if (r) out.push({ type:'pick', nation:o, region:r }); } }
  if (t===PICK_TICKS/2+20){ out.push({ type:'soldiers', nation:1, share:0.3 }); out.push({ type:'soldiers', nation:2, share:0.1 }); }
  if (t>PICK_TICKS/2+40 && t%40===0) for (let o=1;o<=3;o++) out.push({ type:'attack', nation:o, tile:W.landTiles[(t*131+o*977)%W.landTiles.length], ratio:0.3 });   // (the simulation turns down what it can't do)
  if (t===PICK_TICKS/2+300) out.push({ type:'leave', nation:3 });
  return out;
};

describe('lockstep (online matches, since v116)', () => {
  it('makes a kingdom for each player, the bots after them; two players asking for one country get one each', () => {
    newWorld(77,'europe-s');
    expect(beginPick(['FR','FR','XX'],61,['ana','ben','cy'])).toBe(true);
    const N=W.nations;
    expect(N.length).toBe(65);
    expect(N.slice(1,4).every(n => n.isPlayer)).toBe(true); expect(N.slice(4).some(n => n.isPlayer)).toBe(false);
    expect(N[1].code).toBe('FR'); expect(N[2].code).not.toBe('FR'); expect(N[3].code).not.toBe('');
    expect(new Set(N.slice(1).map(n => n.code)).size).toBe(64);
    expect([N[1].nick,N[2].nick,N[3].nick]).toEqual(['ana','ben','cy']);
    expect([N[1].name,N[2].name,N[3].name]).toEqual(['ana','ben','cy']);   // (a player's name is his kingdom's, since v117)
    newWorld(77,'europe-s'); beginPick(['FR','DE'],10,['','Rhine']);
    expect(W.nations[1].name).toBe('France'); expect(W.nations[2].name).toBe('Rhine');   // (no name given: the country's)
  });

  it('plays the same match twice to the last bit from the same seed and commands', () => {
    const a=play(900,script), b=play(900,script);
    expect(a.length).toBeGreaterThan(30);
    expect(b).toEqual(a);
    expect(W.nations[3].left).toBe(true);
    expect(W.nations.slice(1,4).filter(n => n.alive).length).toBeGreaterThan(0);
  });

  it('tells two matches apart when one command differs', () => {
    const a=play(400,script), b=play(400,t => t===PICK_TICKS/2+25 ? [...script(t), { type:'soldiers', nation:1, share:0.9 }] : script(t));
    expect(b.slice(0,6)).toEqual(a.slice(0,6));
    expect(b[b.length-1]).not.toBe(a[a.length-1]);
  });

  it('takes a pick in the choosing, and a player who left gives no more orders', () => {
    newWorld(77,'europe-s'); beginPick(['DE','PL'],10);
    let r=0; for (let k=1;k<RG.n && !r;k++) if (picking!.spot.has(k)) r=k;
    W.commands.push({ type:'pick', nation:2, region:r }); advance();
    expect(picking!.of[2]).toBe(r);
    W.commands.push({ type:'leave', nation:2 }); advance();
    expect(W.nations[2].left).toBe(true);
    let r2=0; for (let k=r+1;k<RG.n && !r2;k++) if (picking!.spot.has(k) && !picking!.holder[k]) r2=k;
    W.commands.push({ type:'pick', nation:2, region:r2 }); advance();
    expect(picking!.of[2]).toBe(r);   // (ignored)
  });
});
