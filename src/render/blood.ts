/* ---------- blood (since v158; its own module since v210): drops that fly, fall and stay a while as stains ----------
   A hit close up throws a few drops; a death (render/deaths.ts) throws more: a neck's fountain, a shot's spray out of the back.
   Kept in a ring of SPL drops in typed arrays (no objects, nothing to collect); each drop's flight is worked out once when it is thrown
   (where and when it lands), so drawing it needs no step each frame, just its age. Only thrown for a hit on screen while zoomed in
   (SPLAT_ZOOM), so a great battle seen from afar costs nothing; the oldest drop gives way when the ring is full.
   Cosmetic only: Math.random is free to use here, nothing goes back into the simulation. */
import { K } from '../core/constants';
import { reduceMotion } from '../client';
import { view, cam } from './camera';

const SPL=1024, SPLAT_ZOOM=2, G_SPL=70, STAIN_MS=9000;
const spX=new Float32Array(SPL), spY=new Float32Array(SPL), spVX=new Float32Array(SPL), spVY=new Float32Array(SPL), spVZ=new Float32Array(SPL), spH=new Float32Array(SPL);
const spT0=new Float64Array(SPL), spTL=new Float32Array(SPL), spLX=new Float32Array(SPL), spLY=new Float32Array(SPL);
let spHead=0, spLive=0;
export function resetBlood(){ spT0.fill(0); spLive=0; }
/** Whether (rx, ry) (render pixels) is on screen, or nearly, and the camera close enough for drops to be seen. */
export function dropsSeen(rx: number, ry: number){
  if (cam.zoom<SPLAT_ZOOM) return false;
  const vw=view.width/cam.zoom, vh=view.height/cam.zoom;
  return !(rx<cam.x-16 || ry<cam.y-16 || rx>cam.x+vw+16 || ry>cam.y+vh+16);
}
/** n drops thrown from (rx, ry) (render pixels: the ground under the spot), h render pixels above it, `delay` ms from now: across the ground at
    `ang` (radians, screen: 0 to the right) give or take spread/2, sp0..sp1 render pixels a second, and up at vz0..vz1. */
export function throwDrops(rx: number, ry: number, h: number, n: number, ang: number, spread: number, sp0: number, sp1: number, vz0: number, vz1: number, delay=0){
  const t=performance.now()+delay;
  for (let k=0;k<n;k++){
    const i=spHead; spHead=(spHead+1)%SPL; if (spLive<SPL) spLive++;
    const a=ang+(Math.random()-0.5)*spread, sp=sp0+Math.random()*(sp1-sp0), vz=vz0+Math.random()*(vz1-vz0), hh=h+(Math.random()-0.5)*K;
    const tl=(vz+Math.sqrt(vz*vz+2*G_SPL*Math.max(0,hh)))/G_SPL;   // (when it lands, seconds)
    spX[i]=rx; spY[i]=ry; spVX[i]=Math.cos(a)*sp; spVY[i]=Math.sin(a)*sp*0.5; spVZ[i]=vz; spH[i]=hh; spTL[i]=tl;
    spLX[i]=rx+spVX[i]*tl; spLY[i]=ry+spVY[i]*tl;
    spT0[i]=reduceMotion ? t-tl*1000 : t;   // (with less motion: only the stains)
  }
}
/** A hit at (x,y) (simulation pixels, the victim's chest) from (fx,fy), landing `delay` ms from now (an arrow in flight): drops thrown away
    from the blow, more for a kill. */
export function noteSplat(x: number, y: number, kill: boolean, fx: number, fy: number, delay=0){
  const rx=x*K, ry=y*K; if (!dropsSeen(rx,ry)) return;
  let dx=x-fx, dy=y-fy; const L=Math.sqrt(dx*dx+dy*dy); if (L<1e-6 || !isFinite(L)){ const a=Math.random()*Math.PI*2; dx=Math.cos(a); dy=Math.sin(a); } else { dx/=L; dy/=L; }
  throwDrops(rx,ry+2*K,2.5*K+K*0.5,kill ? 9 : 4,Math.atan2(dy,dx),1.4,6,kill ? 22 : 16,8,22,delay);
}
/** The drops: on the ground (stains, drawn under the people) or in the air (over them). Render pixels; a drop is half a map pixel, as
    fine as the people close up. */
export function drawSplats(ctx: CanvasRenderingContext2D, now: number, air: boolean, vx0: number, vy0: number, vx1: number, vy1: number){
  if (!spLive) return;
  let live=0;
  ctx.fillStyle=air ? '#a51a12' : '#741410';
  for (let i=0;i<SPL;i++){
    const t0=spT0[i]; if (!t0) continue;
    const age=(now-t0)/1000; if (age*1000>STAIN_MS+spTL[i]*1000){ spT0[i]=0; continue; }
    live++;
    if (age<0) continue;
    if (age<spTL[i]){
      if (!air) continue;
      const x=spX[i]+spVX[i]*age, y=spY[i]+spVY[i]*age-(spH[i]+spVZ[i]*age-G_SPL*age*age/2);
      if (x<vx0 || y<vy0 || x>vx1 || y>vy1) continue;
      ctx.fillRect(x,y,0.5,0.5);
    } else if (!air){
      const x=spLX[i], y=spLY[i]; if (x<vx0 || y<vy0 || x>vx1 || y>vy1) continue;
      const left=STAIN_MS/1000-(age-spTL[i]); ctx.globalAlpha=left<3 ? Math.max(0,left/3)*0.9 : 0.9;
      ctx.fillRect(x,y,i&1 ? 1 : 0.5,0.5);
    }
  }
  ctx.globalAlpha=1; spLive=live;
}
