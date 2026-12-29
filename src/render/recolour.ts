/* ---------- a kingdom's colour changed (since v201: a side's member in the world war takes a shade of its leader's) ----------
   Its colours are made again, and what is painted in them is painted again: its ground (and what it occupies), in the overview and in the
   picture, and its buildings, by the queues that spread the work over frames (terrain.ts queuePaint, sprites.ts queuePlot); its people's
   figures are drawn afresh as they are next seen. The kingdoms recoloured in one frame are taken together, in one look over the map. */
import { NT, NP, B_PART, B_CPART } from '../core/constants';
import { W, owner, occ, pType, pOwner } from '../sim/state';
import { restyle } from './style';
import { queuePaint } from './terrain';
import { queuePlot } from './sprites';
import { resetPeople } from './people';

const waiting: number[]=[];
/** Kingdom o's colour changed: repainted from the next frame on. */
export function recolour(o: number){ if (o>0 && !waiting.includes(o)) waiting.push(o); }
/** Each frame, before the repaints: the kingdoms recoloured since the last. */
export function flushRecolours(){
  if (!waiting.length) return;
  const mark=new Uint8Array(W.M);
  for (let i=0;i<waiting.length;i++){ const o=waiting[i]; if (o<W.M){ mark[o]=1; restyle(o); } }
  waiting.length=0;
  for (let t=0;t<NT;t++){ const o=owner[t], k=occ[t]; if ((o && mark[o]) || (k && mark[k])) queuePaint(t); }
  for (let q=0;q<NP;q++){ const ty=pType[q]; if (ty && ty!==B_PART && ty!==B_CPART && mark[pOwner[q]]) queuePlot(q); }
  resetPeople();
}
