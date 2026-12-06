/* ---------- flags: each kingdom's banner, from its country (core/countries.ts) ----------
   Tiny ones are the 12×8 flags drawn as pixels on the map (a boat's, an embassy's; a standard's 6×4). Big ones are the 36×24 flags
   (core/flaghi.ts, since v138): in the panels (`flagURL`, for a CSS background) and beside the names on the map (`drawFlag`). */
import { FLAG_W, FLAG_H, flagPixels, flagSmall } from '../core/countries';
import { HI_W, HI_H, flagHiPixels } from '../core/flaghi';

const BIG = 4;   // the big flag is kept at 4 canvas pixels a flag pixel, so scaling it down or up keeps its edges clean
const bigs = new Map<string, HTMLCanvasElement>();
/** The full-size flag as a canvas (144×96: its 36×24 pixels, each 4×4). */
export function flagBig(code: string){
  let c=bigs.get(code);
  if (!c){
    c=document.createElement('canvas'); c.width=HI_W*BIG; c.height=HI_H*BIG;
    const x=c.getContext('2d')!, p=flagHiPixels(code);
    for (let i=0;i<p.length;i++){ x.fillStyle=p[i]; x.fillRect((i%HI_W)*BIG,((i/HI_W)|0)*BIG,BIG,BIG); }
    bigs.set(code,c);
  }
  return c;
}
/** Draws the full-size flag into (x,y,w,h), smoothly scaled (the canvas left as it was: no smoothing). */
export function drawFlag(ctx: CanvasRenderingContext2D, code: string, x: number, y: number, w: number, h: number){
  ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
  ctx.drawImage(flagBig(code),x,y,w,h);
  ctx.imageSmoothingEnabled=false;
}
const urls = new Map<string, string>();
/** A data URL of the country's full-size flag, for the panels. */
export function flagURL(code: string){
  let u=urls.get(code);
  if (!u){ u=flagBig(code).toDataURL(); urls.set(code,u); }
  return u;
}
/** CSS for an element showing the flag. */
export const flagCSS = (code: string) => `background:url(${flagURL(code)}) center/100% 100% no-repeat;image-rendering:auto`;

/** Paints the flag 6×4 at (x,y) on a canvas, mirrored if it flies to the left of its pole. */
export function paintSmallFlag(ctx: CanvasRenderingContext2D, code: string, x: number, y: number, mirror=false){
  const p=flagSmall(code);
  for (let j=0;j<4;j++) for (let i=0;i<6;i++){ ctx.fillStyle=p[j*6+(mirror ? 5-i : i)]; ctx.fillRect(x+i,y+j,1,1); }
}
const imgs = new Map<string, HTMLCanvasElement>();
/** The small flag as a 12×8 canvas, for the tiny flags on the map (a boat's, an embassy's). */
export function flagImage(code: string){
  let c=imgs.get(code);
  if (!c){ c=document.createElement('canvas'); c.width=FLAG_W; c.height=FLAG_H; const x=c.getContext('2d')!, p=flagPixels(code); for (let i=0;i<p.length;i++){ x.fillStyle=p[i]; x.fillRect(i%FLAG_W,(i/FLAG_W)|0,1,1); } imgs.set(code,c); }
  return c;
}
