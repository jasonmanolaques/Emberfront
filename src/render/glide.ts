import { tickClock, reduceMotion } from '../client';
/* ---------- smooth motion (since v184) ----------
   The simulation moves everyone a step a tick, 20 times a second, while the screen is drawn 60 times a second or more: drawn just where the
   simulation has them, people and ships hopped a step every third frame. Now each is drawn gliding from where it was last drawn to its new
   place over the time between ticks (tickClock.gap), so it walks rather than hops. Only the picture: the game knows nothing of it, and what
   is drawn is never more than a tick behind. A jump no walk could make (put somewhere new), or one into view, is shown at once. */
class Track { fx=0; fy=0; tx=0; ty=0; t0=0; seen=0; }
/** A step longer than this (map units, across and down together) is no walk: shown at once. */
const SNAP = 8;
let frameNo = 0;
const all: Glide[] = [];
/** A new frame is being drawn (render.ts, before anything is drawn). Now and then the things not drawn for a while are let go. */
export function glideFrame(){
  frameNo++;
  if ((frameNo&127)===0) for (const g of all) g.sweep();
}
export class Glide {
  private m = new Map<number, Track>();
  /** Where to draw it (map units), set by at(). */
  x = 0; y = 0;
  /** Whether it is walking (gliding to where the simulation has it, or got there only just), set by at(). */
  moving = false;
  /** Which way across it last moved (map units of its step: below 0 to the left), set by at(). */
  dx = 0;
  constructor(){ all.push(this); }
  /** Thing `id`, which the simulation has at (x, y): where to draw it at time `now` (this.x, this.y, this.moving, this.dx). The same in
      one frame however often it is asked. */
  at(id: number, x: number, y: number, now: number){
    let t=this.m.get(id);
    const gap=tickClock.gap;
    if (!t){ t=new Track(); t.fx=t.tx=x; t.fy=t.ty=y; t.t0=now-gap*4; this.m.set(id,t); }
    else if (t.tx!==x || t.ty!==y){
      if (reduceMotion || t.seen<frameNo-1){ t.fx=x; t.fy=y; }   // (not drawn last frame: drawn where it is now)
      else {
        const a=Math.min(1,(now-t.t0)/gap), cx=t.fx+(t.tx-t.fx)*a, cy=t.fy+(t.ty-t.fy)*a;
        if (Math.abs(x-cx)+Math.abs(y-cy)>SNAP){ t.fx=x; t.fy=y; } else { t.fx=cx; t.fy=cy; }
      }
      t.tx=x; t.ty=y; t.t0=now;
    }
    t.seen=frameNo;
    const a=Math.min(1,Math.max(0,(now-t.t0)/gap));
    this.x=t.fx+(t.tx-t.fx)*a; this.y=t.fy+(t.ty-t.fy)*a;
    this.dx=t.tx-t.fx;
    this.moving=(t.tx!==t.fx || t.ty!==t.fy) && now-t.t0<gap*1.6;
  }
  /** Where thing `id` was last drawn (for tests): [x, y], or undefined. */
  peek(id: number, now: number): [number, number] | undefined { const t=this.m.get(id); if (!t) return undefined; const a=Math.min(1,Math.max(0,(now-t.t0)/tickClock.gap)); return [t.fx+(t.tx-t.fx)*a, t.fy+(t.ty-t.fy)*a]; }
  /** Lets go of the things not drawn for a while. */
  sweep(){ for (const [id,t] of this.m) if (t.seen<frameNo-120) this.m.delete(id); }
  clear(){ this.m.clear(); }
}
