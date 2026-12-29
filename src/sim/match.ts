/* ---------- a match, step by step (since v116) ----------
   One step of whichever phase the match is in: the choosing of starting regions (sim/pick.ts), then the game itself (sim.ts tick). Alone
   the browser takes these steps by the clock; online it takes them as the server's turns arrive, every player's browser the same steps with
   the same commands, so every browser computes the same game (lockstep). `stateHash` is what browsers compare to be sure of it. */
import { W, owner, occ, pType, pOwner } from './state';
import { tick } from './sim';
import { picking, pickTick, endPick, claimRegion } from './pick';

/** The commands the choosing can take ('pick' and 'leave'); the others wait in the queue for the first tick of the game. */
function applyPicks(){
  if (!W.commands.length) return;
  const keep=[];
  for (let $i=0, $L=W.commands; $i<$L.length; $i++){ const c=$L[$i];
    if (c.type==='pick'){ if (W.nations[c.nation]?.isPlayer && !W.nations[c.nation].left) claimRegion(c.nation,c.region); }
    else if (c.type==='leave'){ const n=W.nations[c.nation]; if (n && n.isPlayer) n.left=true; }
    else keep.push(c);
  }
  W.commands.length=0; W.commands.push(...keep);
}

/** One step of the match. Returns true on the step the choosing ends (every kingdom founded: the game begins). */
export function advance(): boolean {
  if (picking){ applyPicks(); if (pickTick()){ endPick(); return true; } return false; }
  tick(); return false;
}

/* ---------- the state's fingerprint ---------- */
const F64=new Float64Array(1), U32=new Uint32Array(F64.buffer);
let h=0;
const mix = (v: number) => { h=Math.imul(h^(v>>>0),0x01000193)>>>0; };
/** A number's exact bits, so two browsers that differ in the last bit of anything are told apart. */
const mixF = (v: number) => { F64[0]=v; mix(U32[0]); mix(U32[1]); };
/** A fingerprint of the game: the tick, the map's owners, the buildings, every kingdom's treasury, goods and people, every person's place
    and health, every army's place, the Grand Ducat's claim and sides. Two browsers playing the same match must get the same number at the same tick. */
export function stateHash(): number {
  h=0x811c9dc5;
  mix(W.tickN);
  for (let t=0;t<owner.length;t++) if (owner[t] || occ[t]){ mix(t); mix(owner[t]); mix(occ[t]); }
  for (let q=0;q<pType.length;q++) if (pType[q]){ mix(q); mix(pType[q]); mix(pOwner[q]); }
  for (let $i=0, $L=W.nations; $i<$L.length; $i++){ const n=$L[$i]; mix(n.alive ? 1 : 0); mixF(n.gold); mixF(n.stock[0]); mixF(n.stock[1]); mixF(n.stock[2]); mix(n.tiles); mix(n.villagers); mix(n.soldiers); mix(n.sleepers ?? 0); }
  for (let $i=0, $L=W.humans; $i<$L.length; $i++){ const p=$L[$i]; mix(p.id); mixF(p.x); mixF(p.y); mixF(p.hp); }
  for (let $i=0, $L=W.armies; $i<$L.length; $i++){ const a=$L[$i]; mix(a.id); mixF(a.x); mixF(a.y); mix(a.mode); }
  const g=W.gd; mix(g.phase); mix(g.ducat); mix(g.rival); mix(g.at); for (let o=0;o<g.side.length;o++){ mix(g.side[o]); mix(g.kills[o] ?? 0); mix(g.deaths[o] ?? 0); }   // (the Grand Ducat: since v200; its tables since v201)
  return h>>>0;
}
