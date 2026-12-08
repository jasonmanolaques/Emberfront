// How a match is won (since v145): one kingdom left, one coalition holding the world, or (online) every other player gone.
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, T_GRASS } from '../src/core/constants';
import { W, isLand, terr, pBuild } from '../src/sim/state';
import { newWorld, startMatch } from '../src/sim/sim';
import { labelWorld, allocIsles } from '../src/sim/naval';
import { census } from '../src/sim/census';
import { outcome } from '../src/sim/victory';

const N = (i: number) => W.nations[i];
const ally = (a: number, b: number) => { const M=W.M; W.ally[a*M+b]=W.ally[b*M+a]=1; };

function world(rivals=3){
  newWorld(7);
  isLand.fill(1); terr.fill(T_GRASS); pBuild.fill(1);
  W.landTiles=Int32Array.from({ length: NT }, (_, i) => i); W.landCount=NT;
  labelWorld();
  if (!startMatch((TH/2)*TW+TW/2, rivals)) throw new Error('no spawn');
  allocIsles(); census();
}

describe('victory (v145)', () => {
  it('is decided by the last kingdom standing, and by no share of the land', () => {
    world(3);
    expect(outcome(1)).toBeNull();
    N(1).tiles=Math.ceil(W.landCount*0.9);   // (most of the world is not all of it: v144 called 75% a win)
    expect(outcome(1)).toBeNull();
    N(2).alive=N(3).alive=false;
    expect(outcome(1)).toBeNull();
    N(4).alive=false;
    expect(outcome(1)).toEqual({ kind:'last', winners:[1], name:N(1).name });
    N(1).alive=false; N(4).alive=true;   // (a bot's win, as a fallen player sees it)
    expect(outcome(1)?.winners).toEqual([4]);
  });
  it('is won together when every kingdom left is in one coalition', () => {
    world(3);
    ally(1,2); ally(2,3); ally(1,3); W.coalLead[1]=W.coalLead[2]=W.coalLead[3]=1;   // (one coalition, led by 1: since v163)
    expect(outcome(1)).toBeNull();   // (kingdom 4 still stands outside it)
    N(4).alive=false;
    const o=outcome(1);
    expect(o?.kind).toBe('coalition');
    expect([...o!.winners].sort()).toEqual([1,2,3]);
    expect(outcome(2)?.kind).toBe('coalition');
  });
  it('online, is won by the leading player once every other player has left', () => {
    world(3);
    N(3).isPlayer=true;
    for (const n of W.nations.slice(1)) n.tiles=100;
    N(1).tiles=200;
    expect(outcome(1)).toBeNull();   // (the other player is still here)
    N(3).left=true;
    expect(outcome(1)).toEqual({ kind:'abandoned', winners:[1], name:N(1).name });
    expect(outcome(3)).toBeNull();   // (only for the one who stayed)
    N(2).tiles=300;
    expect(outcome(1)).toBeNull();   // (not while a bot holds more land)
    N(2).tiles=150; N(3).alive=false;
    expect(outcome(1)?.kind).toBe('abandoned');   // (a player who fell and left is gone too)
  });
  it('is never won that way by a lone player', () => {
    world(3);
    N(1).tiles=1e4;
    expect(outcome(1)).toBeNull();
  });
});
