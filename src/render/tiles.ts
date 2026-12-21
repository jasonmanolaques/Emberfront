/* ---------- the map's picture in tiles ----------
   The ground (terrain and territory), the nature on it (trees, rocks) and the buildings are drawn
   into square tiles of the map, CH render pixels a side, each with three small canvases. A tile
   is made, and painted from the simulation's state, only when it comes into view, and the tiles
   seen longest ago are let go once there are more than MAX_TILES, so a map of any size costs
   about what the screen shows. Changes (a tile changing hands, a tree felled, a house built) are
   painted into the tiles that exist; a tile made later is painted as things are then.
   (render/terrain.ts, render/nature.ts and render/sprites.ts paint them; render/render.ts draws them.) */
import { RW, RH } from '../core/constants';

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
  spent?: number;                  // the milliseconds making it took (tileStats)
}

let cols = 0, rows = 0, grid: (Tile | undefined)[] = [], count = 0;
export let frame = 0;
/** What paints a new tile: its ground, its nature and its buildings (set by the modules that draw them). */
export const painters = { ground: (_t: Tile, _r0?: number, _r1?: number) => {}, nature: (_t: Tile) => {}, objects: (_t: Tile, _r0?: number, _r1?: number) => {} };

/** Lets every tile go and fits the grid to the map's size (a new map). */
export function resetTiles(){
  cols=Math.ceil(RW/CH); rows=Math.ceil(RH/CH); grid=new Array(cols*rows); count=0;
  for (const f of farGrid) if (f) farPool.push(f);
  farGrid=new Array(cols*rows); farStale=new Uint8Array(cols*rows); farCount=0; farJob=null;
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
const blank = (cx: number, cy: number): Tile => {
  const ground=canvas(CH,CH), gctx=ground.getContext('2d') as CanvasRenderingContext2D, img=gctx.createImageData(CH,CH);
  return { cx, cy, x0:cx*CH, y0:cy*CH, ground, gctx, img, buf:new Uint32Array(img.data.buffer), base:new Uint32Array(CH*CH), dirty:true, dx0:CH, dy0:CH, dx1:-1, dy1:-1,
    nature:null, nctx:null, objects:null, octx:null, seen:frame, step:0 };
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
  if (!t.nctx){ t.nature=canvas(CH,CH); t.nctx=t.nature.getContext('2d') as CanvasRenderingContext2D; }
  return t.nctx;
}
export function objectsCtx(t: Tile){
  if (!t.octx){ t.objects=canvas(CH,CH); t.octx=t.objects.getContext('2d') as CanvasRenderingContext2D; }
  return t.octx;
}
/** Lets the tiles seen longest ago go, down to three quarters of MAX_TILES (never one seen this frame). */
function letGo(){
  const made=grid.filter((t): t is Tile => !!t && t.seen<frame).sort((a,b) => a.seen-b.seen);
  for (const t of made){ if (count<=MAX_TILES*0.75) break; grid[t.cy*cols+t.cx]=undefined; count--; }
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
export interface Far { c: HTMLCanvasElement; g: CanvasRenderingContext2D; seen: number }
let farGrid: (Far | undefined)[] = [], farStale = new Uint8Array(0), farCount = 0, FAR_MAX = 120;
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
  for (let cy=cy0;cy<=cy1;cy++) for (let cx=cx0;cx<=cx1;cx++){ const i=cy*cols+cx; if (farGrid[i]) farStale[i]=1; if (farJob?.i===i) farJob.hit=true; }
}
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
  if (!farJob || farJob.i!==i){ farJob={ i, hit:false }; scratchFor(cx,cy); }   // (another one under way is dropped: this is wanted now)
  const s=scratch!;
  do stepTile(s); while (s.step<STEPS && performance.now()<until);
  if (s.step<STEPS) return undefined;
  const hit=farJob.hit; farJob=null;
  const f=makeFar(cx,cy,s);
  if (hit) farStale[i]=1;
  return f;
}
/** Is far tile (cx,cy) being painted in the scratch tile? */
export const farUnderWay = (cx: number, cy: number) => farJob?.i===cy*cols+cx;
/** Makes far tile (cx,cy), or makes it again (stale), from a made tile of the picture (or the scratch tile). */
function makeFar(cx: number, cy: number, src: Tile): Far {
  const i=cy*cols+cx;
  let f=farGrid[i];
  if (!f){
    f=farPool.pop();
    if (!f){ const c=canvas(FC,FC), g=c.getContext('2d') as CanvasRenderingContext2D; f={ c, g, seen:frame }; }
    farGrid[i]=f; farCount++;
  }
  // its ground's pixels not yet uploaded (made or changed this frame: terrain.ts uploads them in flushWorld) go up first, or the copy is
  // missing them (a far tile blank, or blank in part, till something changed under it again)
  if (src.dx1>=src.dx0){ src.gctx.putImageData(src.img,0,0,src.dx0,src.dy0,src.dx1-src.dx0+1,src.dy1-src.dy0+1); src.dx0=CH; src.dy0=CH; src.dx1=-1; src.dy1=-1; }
  const g=f.g;
  g.clearRect(0,0,FC,FC); g.imageSmoothingEnabled=true; g.imageSmoothingQuality='medium';
  g.drawImage(src.ground,0,0,CH,CH,0,0,FC,FC);
  if (src.nature) g.drawImage(src.nature,0,0,CH,CH,0,0,FC,FC);
  if (src.objects) g.drawImage(src.objects,0,0,CH,CH,0,0,FC,FC);
  farStale[i]=0; f.seen=frame;
  if (farCount>FAR_MAX) letGoFar();
  return f;
}
/** Lets the far tiles seen longest ago go, down to three quarters of FAR_MAX (never one seen this frame). */
function letGoFar(){
  const old: number[]=[];
  for (let i=0;i<farGrid.length;i++){ const f=farGrid[i]; if (f && f.seen<frame) old.push(i); }
  old.sort((a,b) => farGrid[a]!.seen-farGrid[b]!.seen);
  for (let k=0;k<old.length && farCount>FAR_MAX*0.75;k++){ const i=old[k]; farPool.push(farGrid[i]!); farGrid[i]=undefined; farStale[i]=0; farCount--; }
}
/** Marks far tile f seen this frame. */
export function seeFar(f: Far){ f.seen=frame; }
