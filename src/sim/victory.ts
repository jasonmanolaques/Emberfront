// How a match is won (since v145). Read-only: the sim never ends a match, each browser only asks this to show its end card.
import { W } from './state';
import { coalitions } from './pacts';
import { grandEnd } from './grand';

export type Outcome =
  | { kind: 'last'; winners: number[]; name: string }        // one kingdom is left: it holds the world
  | { kind: 'coalition'; winners: number[]; name: string }   // every kingdom left is in one coalition: they hold it together
  | { kind: 'abandoned'; winners: number[]; name: string }    // online: every other player left, and `me` leads the world
  | { kind: 'grand'; winners: number[]; name: string; winner: number; loser: number; how: string };   // the Grand Ducat (sim/grand.ts, since v200): its claim stood, or its rival capitulated

/** Whether the match is decided, as kingdom `me` sees it: one kingdom left, or every kingdom left in one coalition (a win for all of
    them, whoever asks); or, for `me` alone, in a match more than one player joined, every other player has left it (alive or not)
    and `me` holds the most land of the kingdoms still standing. A kingdom whose player left still stands until it is taken. */
export function outcome(me: number): Outcome | null {
  const gd=grandEnd(); if (gd) return { kind:'grand', winners:gd.winners, name:W.nations[gd.winner].name, winner:gd.winner, loser:gd.loser, how:gd.how };   // (first: it decides the match for everyone)
  const alive: number[]=[]; for (let i=1;i<W.nations.length;i++) if (W.nations[i]?.alive) alive.push(i);
  if (alive.length===1) return { kind:'last', winners:alive, name:W.nations[alive[0]].name };
  if (alive.length>1){ const c=coalitions().find(c => c.members.length===alive.length); if (c) return { kind:'coalition', winners:c.members, name:c.name }; }
  const m=W.nations[me];
  if (!m?.alive || !m.isPlayer) return null;
  let others=0; for (let i=1;i<W.nations.length;i++){ const n=W.nations[i]; if (i===me || !n.isPlayer) continue; if (!n.left) return null; others++; }
  if (!others) return null;
  return alive.every(o => W.nations[o].tiles<=m.tiles) ? { kind:'abandoned', winners:[me], name:m.name } : null;
}
