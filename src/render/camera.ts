/* ---------- view canvas & camera ---------- */
import { TW, TH, RW, RH, RS } from '../core/constants';
import { clamp } from '../core/util';
import { client, reduceMotion } from '../client';

export const view = document.getElementById('view') as HTMLCanvasElement;
export const ctx = view.getContext('2d') as CanvasRenderingContext2D;
/** The overview's sharp layer over the map (since v206: render.ts): its names, army flags and numbers at the drawing's own resolution
    (topDpr: the screen's, or less where the frames want it) while the map under them is drawn at less still. Its size in screen pixels
    is kept in `cam.topW`, `cam.topH` (worked out with the view's). */
export const viewTop = document.getElementById('viewTop') as HTMLCanvasElement | null;
export const topCtx = viewTop ? viewTop.getContext('2d') as CanvasRenderingContext2D : null;

interface CamAnim { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; t0: number; d: number; }
export const cam = { dpr: 1, x: 0, y: 0, zoom: 1, fitZ: 1, anim: null as CamAnim | null,
  zt: 0, zsx: 0, zsy: 0, zat: 0, topW: 1, topH: 1 };   // (a zoom being eased to: the zoom it goes to (0 none), the screen point that stays put, when it last stepped)

// the camera works in render pixels (RS per tile); zoom is screen pixels per render pixel
export function fitCam(){
  const w=view.width, h=view.height; cam.fitZ=Math.min(w/RW,h/RH); cam.zoom=cam.fitZ*1.02;
  if (h>w*1.3) cam.zoom=Math.max(cam.zoom,Math.min(h/RH*0.8,cam.fitZ*2.4));   // (a phone held upright: the map fills its height, panned sideways, not a thin band; since v109)
  cam.x=(RW-w/cam.zoom)/2; cam.y=(RH-h/cam.zoom)/2;
}
function maxZ(){ return 8*cam.dpr; }
/** Keeps the map on screen: little sea past its edges, and centred along a side it doesn't fill. */
export function clampCam(){
  const w=view.width/cam.zoom, h=view.height/cam.zoom, mx=w*0.06, my=h*0.06;
  cam.x = w>=RW ? (RW-w)/2 : clamp(cam.x,-mx,RW-w+mx);
  cam.y = h>=RH ? (RH-h)/2 : clamp(cam.y,-my,RH-h+my);
}
export function zoomAt(f: number, sx: number, sy: number){ const nz=clamp(cam.zoom*f,cam.fitZ,maxZ()); const wx=cam.x+sx/cam.zoom, wy=cam.y+sy/cam.zoom; cam.zoom=nz; cam.x=wx-sx/cam.zoom; cam.y=wy-sy/cam.zoom; cam.anim=null; cam.zt=0; clampCam(); }
/** Zooms by f about screen point (sx,sy), eased over a few frames (the wheel, the keys; since v160): a notch of the wheel glides rather than
    jumps, and notches in quick succession add up into one steady glide. */
export function zoomSmooth(f: number, sx: number, sy: number){
  if (reduceMotion){ zoomAt(f,sx,sy); return; }
  const from=cam.zt || cam.zoom;
  if (!cam.zt) cam.zat=performance.now();
  cam.zt=clamp(from*f,cam.fitZ,maxZ()); cam.zsx=sx; cam.zsy=sy; cam.anim=null;
}
const ZOOM_EASE_MS = 90;   // (the glide's time constant: two thirds of the way in this time, all but done in three)
export function focusOn(t: number, z: number){
  z=clamp(z,cam.fitZ,maxZ());
  const tx=(t%TW)*RS+RS/2, ty=((t/TW)|0)*RS+RS/2, x1=tx-view.width/z/2, y1=ty-view.height/z/2;
  if (reduceMotion){ cam.zoom=z; cam.x=x1; cam.y=y1; return; }
  cam.zt=0; cam.anim={x0:cam.x,y0:cam.y,z0:cam.zoom,x1,y1,z1:z,t0:performance.now(),d:750};
}
/** The camera glides to render pixel (wx,wy) in the middle of the screen, at zoom z. */
export function flyTo(wx: number, wy: number, z: number){
  z=clamp(z,cam.fitZ,maxZ());
  const x1=wx-view.width/z/2, y1=wy-view.height/z/2;
  cam.zt=0;
  if (reduceMotion){ cam.zoom=z; cam.x=x1; cam.y=y1; cam.anim=null; return; }
  cam.anim={x0:cam.x,y0:cam.y,z0:cam.zoom,x1,y1,z1:z,t0:performance.now(),d:750};
}
export function stepCamAnim(now: number){
  if (cam.zt){
    const dt=Math.min(100,Math.max(0,now-cam.zat)); cam.zat=now;
    const k=1-Math.exp(-dt/ZOOM_EASE_MS), r=cam.zt/cam.zoom;
    const nz=Math.abs(Math.log(r))<0.003 ? cam.zt : cam.zoom*Math.pow(r,k);
    const wx=cam.x+cam.zsx/cam.zoom, wy=cam.y+cam.zsy/cam.zoom;
    cam.zoom=nz; cam.x=wx-cam.zsx/nz; cam.y=wy-cam.zsy/nz; clampCam();
    if (nz===cam.zt) cam.zt=0;
  }
  const a=cam.anim; if (!a) return;
  const k=clamp((now-a.t0)/a.d,0,1), e=k<0.5?2*k*k:1-Math.pow(-2*k+2,2)/2, w=view.width, h=view.height;
  const c0x=a.x0+w/a.z0/2, c0y=a.y0+h/a.z0/2, c1x=a.x1+w/a.z1/2, c1y=a.y1+h/a.z1/2;
  cam.zoom=a.z0*Math.pow(a.z1/a.z0,e); cam.x=c0x+(c1x-c0x)*e-w/cam.zoom/2; cam.y=c0y+(c1y-c0y)*e-h/cam.zoom/2;
  if (k>=1) cam.anim=null;
}
/* Is the camera on the move (since v196)? A zoom or a glide under way, or the view moved in the last CAM_REST_MS: while it is, a frame gives
   the drawing the time first (main.ts: the simulation's share of it smaller; render.ts: no work ahead of the view), so a zoom or a pan
   stays smooth on a slow machine, and the game's clock catches up once the camera rests. */
const CAM_REST_MS = 250;
let seenZ=NaN, seenX=NaN, seenY=NaN, movedAt=-1e9;
export function camMoving(now: number){
  if (cam.zoom!==seenZ || cam.x!==seenX || cam.y!==seenY){ seenZ=cam.zoom; seenX=cam.x; seenY=cam.y; movedAt=now; }
  return !!cam.zt || !!cam.anim || now-movedAt<CAM_REST_MS;
}
/** The screen's own pixels to a CSS pixel, 2 at most (a sharper screen is drawn as a 2 one). */
export const screenDpr = () => Math.min(2,window.devicePixelRatio||1);
/* The drawing's resolution (since v202, render/quality.ts): the screen's own, or less where the frames come too slowly to keep up with it
   (a 4K or Retina screen has four times the pixels of an ordinary one, and every one of them is drawn every frame). 0: the screen's. */
let dprWanted=0, ovDpr=0;
export function setRenderDpr(d: number){ if (d===dprWanted) return; dprWanted=d; resize(true); }
/* The overview's map at a resolution of its own (since v206, render.ts): its picture is a map pixel to a tile, stretched, and its borders
   and flags gain little from a sharp screen's every pixel, so over the overview the map is drawn at less (the names, the army flags and
   the numbers over it stay sharp, in a layer of their own: viewTop). 0: none; the lower of it and the drawing's own (setRenderDpr). */
export function setOverviewDpr(d: number){ if (d===ovDpr) return; ovDpr=d; resize(true); }
/** The overview's map resolution in force (0: none). */
export const overviewDpr = () => ovDpr;
/** The resolution of the overview's sharp layer: the drawing's own, as the frames allow (render/quality.ts), not the overview map's. */
export const topDpr = () => dprWanted>0 ? Math.min(dprWanted,screenDpr()) : screenDpr();
/** The view fitted to its place on the page, at the resolution wanted. `dprOnly`: only the resolution changed (the same part of the map
    shown, a zoom under way kept going: since v206, the overview's switch comes in the middle of a zoom). */
export function resize(dprOnly=false){
  const oldW=view.width, oldH=view.height, oldDpr=cam.dpr;
  let d=screenDpr(); if (dprWanted>0) d=Math.min(d,dprWanted); if (ovDpr>0) d=Math.min(d,ovDpr);
  cam.dpr=d;
  const r=view.getBoundingClientRect();
  view.width=Math.max(1,Math.round(r.width*cam.dpr)); view.height=Math.max(1,Math.round(r.height*cam.dpr));
  cam.topW=Math.max(1,Math.round(r.width*topDpr())); cam.topH=Math.max(1,Math.round(r.height*topDpr()));
  const cx=cam.x+oldW/cam.zoom/2, cy=cam.y+oldH/cam.zoom/2;
  cam.fitZ=Math.min(view.width/RW,view.height/RH);
  if (oldW<=1 || (!dprOnly && (client.state==='intro' || client.state==='spawn' || client.state==='pick'))) fitCam();
  else {
    // (the resolution changed: the zoom with it, so the screen shows the same part of the map; since v202, before which a window taken to a
    // sharper screen showed twice as much of the map)
    const f=cam.dpr/oldDpr;
    if (f!==1){ cam.zoom*=f; if (cam.anim){ cam.anim.z0*=f; cam.anim.z1*=f; } if (dprOnly && cam.zt){ cam.zt*=f; cam.zsx*=f; cam.zsy*=f; } }
    if (!dprOnly) cam.zt=0;
    cam.zoom=clamp(cam.zoom,cam.fitZ,maxZ()); cam.x=cx-view.width/cam.zoom/2; cam.y=cy-view.height/cam.zoom/2; clampCam();
  }
}
/** Map tile under a point in device pixels, or -1. */
export function tileAt(sx: number, sy: number){ const X=Math.floor((cam.x+sx/cam.zoom)/RS), Y=Math.floor((cam.y+sy/cam.zoom)/RS); if (X<0||Y<0||X>=TW||Y>=TH) return -1; return Y*TW+X; }
