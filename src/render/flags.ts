/* ---------- flags: each kingdom's banner, from its country (core/countries.ts) ----------
   Tiny ones are the 12×8 flags drawn as pixels on the map (a boat's, an embassy's; a standard's 6×4). Big ones are the 36×24 flags
   (core/flaghi.ts, since v138): in the panels (`flagURL`, for a CSS background) and beside the names on the map (`drawFlag`). */
import { FLAG_W, FLAG_H, flagPixels, flagSmall } from '../core/countries';
import { flagHi } from '../core/flaghi';

const BIG = 4;   // the big flag is kept at 4 canvas pixels a flag pixel, so scaling it down or up keeps its edges clean
const bigs = new Map<string, HTMLCanvasElement>();
/** The full-size flag as a canvas (its pixels, each 4×4: 144×96 for most). */
export function flagBig(code: string){
  let c=bigs.get(code);
  if (!c){
    const { w, h, px }=flagHi(code);
    c=document.createElement('canvas'); c.width=w*BIG; c.height=h*BIG;
    const x=c.getContext('2d')!;
    for (let i=0;i<px.length;i++){ x.fillStyle=px[i]; x.fillRect((i%w)*BIG,((i/w)|0)*BIG,BIG,BIG); }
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
/** A URL of the country's full-size flag, for the panels: since v187 a short blob: URL of the same picture (its data URL, kilobytes long, was
    written into the markup of every list with a flag in it, the kingdoms' board among them, and compared and parsed again at every refresh). */
export function flagURL(code: string){
  let u=urls.get(code);
  if (!u){
    const d=flagBig(code).toDataURL();
    try { const b=atob(d.slice(d.indexOf(',')+1)), a=new Uint8Array(b.length); for (let i=0;i<b.length;i++) a[i]=b.charCodeAt(i); u=URL.createObjectURL(new Blob([a],{ type:'image/png' })); }
    catch { u=d; }   // (no blob URLs here: the data URL as before)
    urls.set(code,u);
  }
  return u;
}
/** CSS for an element showing the flag. */
export const flagCSS = (code: string) => `background:url(${flagURL(code)}) center/100% 100% no-repeat;image-rendering:auto`;

const smalls = new Map<string, HTMLCanvasElement>();
/** Paints the flag 6×4 at (x,y) on a canvas, mirrored if it flies to the left of its pole. Since v152 from a 6×4 canvas made once a flag
    (the same pixels; before, 24 rectangles for each flag every frame: some 15,000 a frame over a map whose every region is held). */
export function paintSmallFlag(ctx: CanvasRenderingContext2D, code: string, x: number, y: number, mirror=false){
  const key=mirror ? code+'|m' : code;
  let c=smalls.get(key);
  if (!c){
    const p=flagSmall(code); c=document.createElement('canvas'); c.width=6; c.height=4; const g=c.getContext('2d')!;
    for (let j=0;j<4;j++) for (let i=0;i<6;i++){ g.fillStyle=p[j*6+(mirror ? 5-i : i)]; g.fillRect(i,j,1,1); }
    smalls.set(key,c);
  }
  const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false; ctx.drawImage(c,x,y); ctx.imageSmoothingEnabled=sm;
}
const imgs = new Map<string, HTMLCanvasElement>();
/** The small flag as a 12×8 canvas, for the tiny flags on the map (a boat's, an embassy's). */
export function flagImage(code: string){
  let c=imgs.get(code);
  if (!c){ c=document.createElement('canvas'); c.width=FLAG_W; c.height=FLAG_H; const x=c.getContext('2d')!, p=flagPixels(code); for (let i=0;i<p.length;i++){ x.fillStyle=p[i]; x.fillRect(i%FLAG_W,(i/FLAG_W)|0,1,1); } imgs.set(code,c); }
  return c;
}
