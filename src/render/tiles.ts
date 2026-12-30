/* ---------- the map's picture in tiles ----------
   The ground (terrain and territory), the nature on it (trees, rocks) and the buildings are drawn
   into square tiles of the map, CH render pixels a side, each with three small canvases. A tile
   is made, and painted from the simulation's state, only when it comes into view, and the tiles
   seen longest ago are let go once there are more than MAX_TILES, so a map of any size costs
   about what the screen shows. Changes (a tile changing hands, a tree felled, a house built) are
   painted into the tiles that exist; a tile made later is painted as things are then.
   (render/terrain.ts, render/nature.ts and render/sprites.ts paint them; render/render.ts draws them.) */
import { RW, RH, RS, PS } from '../core/constants';

export const CH = 256;             // render pixels a side of a tile (64 map tiles, 16 plots)
let MAX_TILES = 100;               // tiles kept before the least recently seen are let go (more on a big screen: setTileCap)
export const MAKE_PER_FRAME = 4;   // tiles made a frame at most (the rest show the overview until their turn)
/** Keeps at least n tiles (since v160: what a big screen shows at the switch from the overview, and some around it; fewer and the tiles on
    screen would be let go and made again every frame). */
export function setTileCap(n: number){ MAX_TILES=Math.max(100,Math.ceil(n)); }
export const tileCap = () => MAX_TILES, tileCount = () => count;
/** How many tiles were made, and the milliseconds that took (ground, nature, buildings): for the zoom benchmark. */
export const tileStats = { made: 0, ground: 0, nature: 0, objects: 0, worst: 0 };

export interface Tile {
  cx: number; cy: number;          // its place in the grid of tiles
  x0: number; y0: number;          // its top-left corner, in render pixels
  ground: HTMLCanvasElement; gctx: CanvasRenderingContext2D;
  img: ImageData; buf: Uint32Array;   // the ground's pixels, uploaded when dirty
  base: Uint32Array;               // the terrain and roads, before the territory's tint
  dirty: boolean;
  dx0: number; dy0: number; dx1: number; dy1: number;   // the part of its ground still to upload (render pixels in the tile; empty while dx1<dx0)
  nature: HTMLCanvasElement | null; nctx: CanvasRenderingContext2D | null;   // made when something stands there
  objects: HTMLCanvasElement | null; octx: CanvasRenderingContext2D | null;
  seen: number;                    // the frame it was last drawn
  step: number;                    // how far it is made (since v193 over frames: buildTile); STEPS once it is ready to draw
  v: number;                       // its ground's version, one up each time its pixels go up (since v204: render.ts keeps the ground on screen while nothing under it changes)
  spent?: number;                  // the milliseconds making it took (tileStats)
}

let cols = 0, rows = 0, grid: (Tile | undefined)[] = [], count = 0;
export let frame = 0;
/** What paints a new tile: its ground, its nature and its buildings (set by the modules that draw them). */
export const painters = { ground: (_t: Tile, _r0?: number, _r1?: number) => {}, nature: (_t: Tile) => {}, objects: (_t: Tile, _r0?: number, _r1?: number) => {} };

/** Lets every tile go and fits the grid to the map's size (a new map). */
export function resetTiles(){
  for (const t of grid) if (t) recycle(t);
  cols=Math.ceil(RW/CH); rows=Math.ceil(RH/CH); grid=new Array(cols*rows); count=0;
  for (const f of farGrid) if (f) farPool.push(f);
  farGrid=new Array(cols*rows); farStale=new Uint8Array(cols*rows); farDirty=new Int16Array(cols*rows*4); farSince=new Float64Array(cols*rows); farCount=0; farJob=null;
  for (let i=0;i<cols*rows;i++) cleanDirty(i);
}
export const tileCols = () => cols, tileRows = () => rows;
/** The tile at (cx,cy), if it has been made. */
export const tileAt = (cx: number, cy: number) => cx<0 || cy<0 || cx>=cols || cy>=rows ? undefined : grid[cy*cols+cx];
/** Every tile made that overlaps the rectangle (render pixels). */
export function tilesIn(x: number, y: number, w: number, h: number): Tile[] {
  const out: Tile[]=[];
  const cx0=Math.max(0,Math.floor(x/CH)), cy0=Math.max(0,Math.floor(y/CH)), cx1=Math.min(cols-1,Math.floor((x+w-1)/CH)), cy1=Math.min(rows-1,Math.floor((y+h-1)/CH));
  for (let cy=cy0;cy<=cy1;cy++) for (let cx=cx0;cx<=cx1;cx++){ const t=grid[cy*cols+cx]; if (t) out.push(t); }
  return out;
}
/** The tile holding render pixel (x,y), if it has been made. */
export const tileOfPx = (x: number, y: number) => tileAt(Math.floor(x/CH), Math.floor(y/CH));

const canvas = (w: number, h: number) => { const c=document.createElement('canvas'); c.width=w; c.height=h; return c; };
/* A tile is made in steps (since v193; all at once before, 3 to 20 ms, which a slow machine felt as a stutter on every zoom or jump): its
   ground GROUND_ROWS rows of map tiles a step, then its nature, then its buildings OBJ_STEP rows of plots a step. It is in the grid from
   the start, so whatever changes meanwhile is painted into it like into any other (a row not yet made is made from the state as it then is);
   it is drawn once ready (step===STEPS), what is under it shown meanwhile. */
const GROUND_ROWS = 4, OBJ_STEP = 2;
const G_STEPS = CH/4/GROUND_ROWS, O_STEPS = Math.ceil((CH/16+1)/OBJ_STEP);   // (CH/4 map rows of RS=4, CH/16+1 plot rows of PS=16)
export const STEPS = G_STEPS+1+O_STEPS;
/** Does one step of making tile t. */
function stepTile(t: Tile){
  const s=t.step, a=performance.now();
  if (s<G_STEPS){ painters.ground(t,s*GROUND_ROWS,(s+1)*GROUND_ROWS); tileStats.ground+=performance.now()-a; }
  else if (s===G_STEPS){ painters.nature(t); tileStats.nature+=performance.now()-a; }
  else { const k=s-G_STEPS-1; painters.objects(t,k*OBJ_STEP,(k+1)*OBJ_STEP); tileStats.objects+=performance.now()-a; }
  t.step++;
}
/* The parts of the tiles let go, kept to be used again (since v196): a tile is some 1.3 MB of canvases and pixels, and zooming or panning
   made and dropped dozens a second, each a canvas for the graphics card to set up and memory for the collector. */
type GroundParts = { ground: HTMLCanvasElement; gctx: CanvasRenderingContext2D; img: ImageData; buf: Uint32Array; base: Uint32Array };
type LayerParts = { c: HTMLCanvasElement; g: CanvasRenderingContext2D };
const POOL_MAX = 24;
const groundPool: GroundParts[] = [], layerPool: LayerParts[] = [];
function groundParts(): GroundParts {
  const p=groundPool.pop();
  if (p){ p.buf.fill(0); p.base.fill(0); p.gctx.setTransform(1,0,0,1,0,0); p.gctx.clearRect(0,0,CH,CH); return p; }   // (past the map's edge nothing is painted: nothing of its last place may show)
  const ground=canvas(CH,CH), gctx=ground.getContext('2d') as CanvasRenderingContext2D, img=gctx.createImageData(CH,CH);
  return { ground, gctx, img, buf:new Uint32Array(img.data.buffer), base:new Uint32Array(CH*CH) };
}
function layerParts(): LayerParts {
  const p=layerPool.pop();
  if (p){ p.g.setTransform(1,0,0,1,0,0); p.g.globalAlpha=1; p.g.clearRect(0,0,CH,CH); return p; }
  const c=canvas(CH,CH); return { c, g:c.getContext('2d') as CanvasRenderingContext2D };
}
/** Tile t let go: its canvases and pixels kept for the next (as many as the pools hold). */
function recycle(t: Tile){
  if (groundPool.length<POOL_MAX) groundPool.push({ ground:t.ground, gctx:t.gctx, img:t.img, buf:t.buf, base:t.base });
  if (t.nature && t.nctx && layerPool.length<POOL_MAX*2) layerPool.push({ c:t.nature, g:t.nctx });
  if (t.objects && t.octx && layerPool.length<POOL_MAX*2) layerPool.push({ c:t.objects, g:t.octx });
  t.dx0=CH; t.dy0=CH; t.dx1=-1; t.dy1=-1;   // (an upload still waiting for it does nothing)
}
const blank = (cx: number, cy: number): Tile => {
  const { ground, gctx, img, buf, base }=groundParts();
  return { cx, cy, x0:cx*CH, y0:cy*CH, ground, gctx, img, buf, base, dirty:true, dx0:CH, dy0:CH, dx1:-1, dy1:-1,
    nature:null, nctx:null, objects:null, octx:null, seen:frame, step:0, v:0 };
};
/** Begins tile (cx,cy): in the grid at once, made by buildTile. */
export function startTile(cx: number, cy: number): Tile {
  const t=blank(cx,cy);
  grid[cy*cols+cx]=t; count++;
  if (count>MAX_TILES) letGo();
  return t;
}
/** Works on tile t until the clock reaches `until` (one step at least): true once it is ready to draw. */
export function buildTile(t: Tile, until: number): boolean {
  if (t.step>=STEPS) return true;
  const a=performance.now();
  do stepTile(t); while (t.step<STEPS && performance.now()<until);
  t.spent=(t.spent ?? 0)+performance.now()-a;
  if (t.step>=STEPS){ tileStats.made++; tileStats.worst=Math.max(tileStats.worst,t.spent); }
  return t.step>=STEPS;
}
/** Makes tile (cx,cy) and paints it, all at once. */
export function makeTile(cx: number, cy: number): Tile { const t=startTile(cx,cy); buildTile(t,Infinity); return t; }
/** Is tile t made, ready to draw? */
export const isReady = (t: Tile) => t.step>=STEPS;
/** A tile's nature or buildings canvas, made the first time something is drawn there. */
export function natureCtx(t: Tile){
  if (!t.nctx){ const p=layerParts(); t.nature=p.c; t.nctx=p.g; }
  return t.nctx;
}
export function objectsCtx(t: Tile){
  if (!t.octx){ const p=layerParts(); t.objects=p.c; t.octx=p.g; }
  return t.octx;
}
/** Lets the tiles seen longest ago go, down to three quarters of MAX_TILES (never one seen this frame). */
function letGo(){
  const made=grid.filter((t): t is Tile => !!t && t.seen<frame).sort((a,b) => a.seen-b.seen);
  for (const t of made){ if (count<=MAX_TILES*0.75) break; grid[t.cy*cols+t.cx]=undefined; count--; recycle(t); }
}
/** A new frame: tiles drawn from now on count as seen in it. */
export function nextFrame(){ frame++; }

/* ---------- the far picture (since v193) ----------
   Between the overview and the picture close up (render.ts: from FAR_CSS to DETAIL_CSS screen pixels a map tile) the map is drawn from a
   copy of the picture FAR times smaller: one small canvas a tile, its ground, nature and buildings in one, a sixteenth of what a tile of the
   picture holds. So the map keeps its look much further out than the picture's tiles could be kept for (a screen of them there would be four
   times as many, each four times the memory), and drawing it is one small image a tile. A far tile is made from the tile of the picture
   where that is made (a quick copy), else painted afresh in a scratch tile kept for it (as long as a tile of the picture takes). Whatever
   changes under a far tile (the ground, its owner, a building: markFar) marks it stale; it is shown as it was until it is made again. */
export const FAR = 2;
/** Pixels a side of a far tile. */
export const FC = CH/FAR;
export interface Far { c: HTMLCanvasElement; g: CanvasRenderingContext2D; seen: number; v: number }   // (v: its version, one up each time it is painted)
let farGrid: (Far | undefined)[] = [], farStale = new Uint8Array(0), farCount = 0, FAR_MAX = 120;
/* (since v196) What of a far tile is stale: the box round every change under it since it was made, [x0,y0,x1,y1] in render pixels of its
   tile (inclusive), and when it was last made: a stale far tile is made again only where it changed, at most every FAR_REFRESH_MS. Before,
   any change under it (late in a game, a border or a building somewhere in it every second or two) had the whole far tile painted again,
   as long as a tile of the picture takes: frame after frame of it, out at the far picture and over the overview, all of it thrown away. */
let farDirty = new Int16Array(0), farSince = new Float64Array(0);
const FAR_REFRESH_MS = 1000;
const farPool: Far[] = [];   // far tiles let go, kept to be used again (a canvas made and dropped is work for the collector)
export const farCount_ = () => farCount, farCap = () => FAR_MAX;
/** Keeps at least n far tiles (what the screen shows at the switch to the overview, and a ring round it). */
export function setFarCap(n: number){ FAR_MAX=Math.max(60,Math.ceil(n)); }
/** The far tile at (cx,cy), if made. */
export const farAt = (cx: number, cy: number) => cx<0 || cy<0 || cx>=cols || cy>=rows ? undefined : farGrid[cy*cols+cx];
/** Has something changed under far tile (cx,cy) since it was made? */
export const farIsStale = (cx: number, cy: number) => farStale[cy*cols+cx]===1;
/** Something changed in the rectangle (render pixels, inclusive): the far tiles over it are stale. */
export function markFar(x0: number, y0: number, x1: number, y1: number){
  if (!farCount && !farJob) return;
  const cx0=Math.max(0,Math.floor(x0/CH)), cy0=Math.max(0,Math.floor(y0/CH)), cx1=Math.min(cols-1,Math.floor(x1/CH)), cy1=Math.min(rows-1,Math.floor(y1/CH));
  for (let cy=cy0;cy<=cy1;cy++) for (let cx=cx0;cx<=cx1;cx++){
    const i=cy*cols+cx, job=farJob?.i===i;
    if (!farGrid[i] && !job) continue;
    if (farGrid[i]) farStale[i]=1;
    if (job) farJob!.hit=true;
    const d=i*4, bx0=Math.max(0,x0-cx*CH), by0=Math.max(0,y0-cy*CH), bx1=Math.min(CH-1,x1-cx*CH), by1=Math.min(CH-1,y1-cy*CH);
    if (farDirty[d+2]<farDirty[d]){ farDirty[d]=bx0; farDirty[d+1]=by0; farDirty[d+2]=bx1; farDirty[d+3]=by1; }
    else { if (bx0<farDirty[d]) farDirty[d]=bx0; if (by0<farDirty[d+1]) farDirty[d+1]=by0; if (bx1>farDirty[d+2]) farDirty[d+2]=bx1; if (by1>farDirty[d+3]) farDirty[d+3]=by1; }
  }
}
const cleanDirty = (i: number) => { const d=i*4; farDirty[d]=CH; farDirty[d+1]=CH; farDirty[d+2]=-1; farDirty[d+3]=-1; };
/* A far tile with no tile of the picture to copy is painted in the scratch tile, over frames like any (farJob: one at a time). It is in no
   grid, so a change under it meanwhile is noted (farJob.hit: markFar) and the far tile made from it counts as stale. */
let scratch: Tile | null = null, farJob: { i: number; hit: boolean } | null = null;
function scratchFor(cx: number, cy: number): Tile {
  if (!scratch) scratch=blank(cx,cy);
  const t=scratch;
  t.cx=cx; t.cy=cy; t.x0=cx*CH; t.y0=cy*CH; t.step=0; t.spent=0; t.buf.fill(0); t.base.fill(0);
  t.gctx.clearRect(0,0,CH,CH); t.dx0=CH; t.dy0=CH; t.dx1=-1; t.dy1=-1;   // (past the map's edge nothing is painted: the last far tile made here must not show through)
  if (t.nctx){ t.nctx.setTransform(1,0,0,1,0,0); t.nctx.clearRect(0,0,CH,CH); }
  if (t.octx){ t.octx.setTransform(1,0,0,1,0,0); t.octx.clearRect(0,0,CH,CH); }
  return t;
}
/** Works on far tile (cx,cy) until the clock reaches `until` (one step at least): made at once from the picture's tile if that is ready,
    else painted in steps. Returns it once made (again, if it was stale), else undefined (not yet: call again). */
export function buildFar(cx: number, cy: number, until: number): Far | undefined {
  const i=cy*cols+cx, t=grid[i];
  if (t && t.step>=STEPS){ if (farJob?.i===i) farJob=null; return makeFar(cx,cy,t); }
  if (!farJob || farJob.i!==i){   // (another one under way is dropped: this is wanted now; if it was made before, it is stale all over)
    if (farJob && farGrid[farJob.i]){ const o=farJob.i, d=o*4; farStale[o]=1; farDirty[d]=0; farDirty[d+1]=0; farDirty[d+2]=CH-1; farDirty[d+3]=CH-1; }
    farJob={ i, hit:false }; scratchFor(cx,cy); cleanDirty(i);   // (what changes from now on is what it will miss)
  }
  const s=scratch!;
  do stepTile(s); while (s.step<STEPS && performance.now()<until);
  if (s.step<STEPS) return undefined;
  const hit=farJob.hit; farJob=null;
  const f=makeFar(cx,cy,s,hit);
  if (hit) farStale[i]=1;   // (stale where it changed while it was painted)
  return f;
}
/** Is far tile (cx,cy) being painted in the scratch tile? */
export const farUnderWay = (cx: number, cy: number) => farJob?.i===cy*cols+cx;
/** Makes far tile (cx,cy), or makes it again (stale), from a made tile of the picture (or the scratch tile). */
function makeFar(cx: number, cy: number, src: Tile, keepDirty=false): Far {
  const i=cy*cols+cx;
  let f=farGrid[i];
  if (!f){
    f=farPool.pop();
    if (!f){ const c=canvas(FC,FC), g=c.getContext('2d') as CanvasRenderingContext2D; f={ c, g, seen:frame, v:0 }; }
    farGrid[i]=f; farCount++;
  }
  // its ground's pixels not yet uploaded (made or changed this frame: terrain.ts uploads them in flushWorld) go up first, or the copy is
  // missing them (a far tile blank, or blank in part, till something changed under it again)
  uploadGround(src);
  const g=f.g; f.v++;
  g.clearRect(0,0,FC,FC); g.imageSmoothingEnabled=true; g.imageSmoothingQuality='medium';
  g.drawImage(src.ground,0,0,CH,CH,0,0,FC,FC);
  if (src.nature) g.drawImage(src.nature,0,0,CH,CH,0,0,FC,FC);
  if (src.objects) g.drawImage(src.objects,0,0,CH,CH,0,0,FC,FC);
  farStale[i]=0; f.seen=frame; farSince[i]=performance.now(); if (!keepDirty) cleanDirty(i);
  if (farCount>FAR_MAX) letGoFar();
  return f;
}
/** Uploads what of tile t's ground is still to go up (made or changed this frame: terrain.ts uploads it in flushWorld), before it is copied. */
function uploadGround(t: Tile){ if (t.dx1>=t.dx0){ t.v++; t.gctx.putImageData(t.img,0,0,t.dx0,t.dy0,t.dx1-t.dx0+1,t.dy1-t.dy0+1); t.dx0=CH; t.dy0=CH; t.dx1=-1; t.dy1=-1; } }
/** The box (render pixels of a tile) X0,Y0 to X1,Y1 (exclusive) copied into far tile f from tile (or scratch) src, made smaller. */
function copyBox(f: Far, src: Tile, X0: number, Y0: number, X1: number, Y1: number){
  uploadGround(src);
  const g=f.g, w=X1-X0, h=Y1-Y0, fx=X0/FAR, fy=Y0/FAR, fw=w/FAR, fh=h/FAR; f.v++;
  g.clearRect(fx,fy,fw,fh); g.imageSmoothingEnabled=true; g.imageSmoothingQuality='medium';
  g.drawImage(src.ground,X0,Y0,w,h,fx,fy,fw,fh);
  if (src.nature) g.drawImage(src.nature,X0,Y0,w,h,fx,fy,fw,fh);
  if (src.objects) g.drawImage(src.objects,X0,Y0,w,h,fx,fy,fw,fh);
}
/* The stale part of a far tile with no tile of the picture to copy is painted in a scratch tile of its own (patch), only the rows of map
   tiles and of plots over it (with the plots up to four rows above and two below whose buildings reach into it), then copied. */
let patch: Tile | null = null;
const MARGIN = 4;
/** Far tile (cx,cy) made again where it is stale, if it is and FAR_REFRESH_MS have gone by since it was last made: its stale part copied
    from the picture's tile if that is made (quick), else painted afresh, or (stale over most of it) the whole of it made again in steps
    until `until`, shown as it was till then. Returns it (undefined if it isn't made). */
export function refreshFar(cx: number, cy: number, until: number): Far | undefined {
  const i=cy*cols+cx, f=farGrid[i];
  if (!f || !farStale[i]) return f;
  if (performance.now()-farSince[i]<FAR_REFRESH_MS) return f;
  const d=i*4; if (farDirty[d+2]<farDirty[d]){ farStale[i]=0; return f; }
  // the stale box, a little bigger (the copy made smaller blends each pixel with its neighbours), on even pixels (FAR to one)
  const X0=Math.max(0,((farDirty[d]-MARGIN)>>1)<<1), Y0=Math.max(0,((farDirty[d+1]-MARGIN)>>1)<<1);
  const X1=Math.min(CH,((farDirty[d+2]+1+MARGIN+1)>>1)<<1), Y1=Math.min(CH,((farDirty[d+3]+1+MARGIN+1)>>1)<<1);
  const t=grid[i];
  if (t && t.step>=STEPS) copyBox(f,t,X0,Y0,X1,Y1);
  else if (Y1-Y0>CH/2 || farJob?.i===i) return buildFar(cx,cy,until) ?? f;   // (most of it: all of it again, over frames)
  else {
    if (!patch){ patch=blank(cx,cy); natureCtx(patch); objectsCtx(patch); }
    const s=patch; s.cx=cx; s.cy=cy; s.x0=cx*CH; s.y0=cy*CH; s.dx0=CH; s.dy0=CH; s.dx1=-1; s.dy1=-1;
    const r0=Math.floor(Y0/RS), r1=Math.ceil(Y1/RS);   // (rows of map tiles)
    s.buf.fill(0,r0*RS*CH,Math.min(CH,r1*RS)*CH);
    painters.ground(s,r0,r1);
    s.nctx!.setTransform(1,0,0,1,0,0); s.nctx!.clearRect(0,0,CH,CH); painters.nature(s);
    const py0=Math.max(0,s.y0/PS-1), k0=Math.max(0,Math.floor((s.y0+Y0)/PS)-py0-4), k1=Math.floor((s.y0+Y1-1)/PS)-py0+3;   // (rows of plots, from the one above the tile)
    s.octx!.setTransform(1,0,0,1,0,0); s.octx!.clearRect(0,0,CH,CH); painters.objects(s,k0,k1);
    copyBox(f,s,X0,Y0,X1,Y1);
  }
  farStale[i]=0; cleanDirty(i); farSince[i]=performance.now(); f.seen=frame;
  return f;
}
/** Lets the far tiles seen longest ago go, down to three quarters of FAR_MAX (never one seen this frame). */
function letGoFar(){
  const old: number[]=[];
  for (let i=0;i<farGrid.length;i++){ const f=farGrid[i]; if (f && f.seen<frame) old.push(i); }
  old.sort((a,b) => farGrid[a]!.seen-farGrid[b]!.seen);
  for (let k=0;k<old.length && farCount>FAR_MAX*0.75;k++){ const i=old[k]; farPool.push(farGrid[i]!); farGrid[i]=undefined; farStale[i]=0; cleanDirty(i); farCount--; }
}
/** Marks far tile f seen this frame. */
export function seeFar(f: Far){ f.seen=frame; }
