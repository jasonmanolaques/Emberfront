/* ---------- terrain & territory: the ground of the map's tiles, and the overview ----------
   Each map tile is RS×RS (4×4) pixels. The look: a warm, slightly muted palette lit from the
   top-left, sea with wave dashes and a foam line, and kingdoms outlined by a triple border:
   a dark rim, their colour, and a softer line just inside. The ground is painted into the tiles of
   the picture that exist (render/tiles.ts), a map tile at a time as it changes; the overview, one
   pixel a map tile, shows the whole map when it is zoomed too far out for the detail: the ground's
   colours, the kingdoms and their borders, occupied land, roads and towns. */
import { client } from '../client';
import { TW, TH, NT, RS, PW, PLAYER, T_DEEP, T_WATER, T_SHALLOW, T_GRASS, T_DRY, T_FOREST, T_DESERT, T_HILLS, T_MOUNT, T_BEACH, T_SNOW, B_EMPTY, B_HOUSE, B_FARM, B_TOWER, B_CASTLE, B_CPART, B_RUINS, B_PART, B_SITE, B_WORKS } from '../core/constants';
import { clamp, hexRGB, mixc, pack, type RGB } from '../core/util';
import { W, owner, occ, terr, isLand, waste, elev, road, pType, pMain, pOwner, pCenter } from '../sim/state';
import { styleOf } from './style';
import { region, RG } from '../sim/regions';
import { CH, painters, resetTiles, tileOfPx, markFar, type Tile } from './tiles';

export const SEA = '#173a57';   // the deep sea, also the colour behind the map
const PAL = {
  deep:hexRGB(SEA), water:hexRGB('#1f5175'), shallow:hexRGB('#2c7896'), foam:hexRGB('#d6ece4'), surf:hexRGB('#5fa9b8'),
  beach:hexRGB('#e0c98c'), grass:hexRGB('#679c3f'), dry:hexRGB('#b0ad57'), forest:hexRGB('#3a6e33'), desert:hexRGB('#d6a95f'),
  hills:hexRGB('#849550'), mount:hexRGB('#8a8176'), snow:hexRGB('#e6edf0'), road:hexRGB('#b38a56'), roadD:hexRGB('#8d6a3f'), wetsand:hexRGB('#b19a68')
};
const TCOL = [PAL.deep,PAL.water,PAL.shallow,PAL.beach,PAL.grass,PAL.dry,PAL.forest,PAL.desert,PAL.hills,PAL.mount,PAL.snow];
const FLOWERS: RGB[] = [[250,246,232],[255,214,92],[232,128,170],[170,150,240]];

// the overview: one pixel a map tile
export const ovC = document.createElement('canvas'); ovC.width = TW; ovC.height = TH;
const ovctx = ovC.getContext('2d') as CanvasRenderingContext2D;
let ovImg = ovctx.createImageData(TW, TH);
export let ovBuf = new Uint32Array(ovImg.data.buffer);
let ovBase = new Uint32Array(NT);      // its ground, before the territory
// the part of it still to upload: by blocks of OB×OB map tiles, the box changed in each (since v185; one box round every change before,
// which late in a game, with land changing hands all over the map, took in most of the map, uploaded again frame after frame)
const OB=32;
let obW=0, obN=0, obFor=-1, obX0=new Int32Array(0), obY0=new Int32Array(0), obX1=new Int32Array(0), obY1=new Int32Array(0), ovAll=false;
const obDirty: number[]=[];
function ovBlocks(){
  obW=Math.ceil(TW/OB); obN=obW*Math.ceil(TH/OB); obFor=NT;
  obX0=new Int32Array(obN); obY0=new Int32Array(obN); obX1=new Int32Array(obN).fill(-1); obY1=new Int32Array(obN); obDirty.length=0;
}
/** Overview pixel (x,y) changed: its block is to be uploaded, as far as the box of what changed in it. */
function ovDirty(x: number, y: number){
  if (obFor!==NT) ovBlocks();
  const b=((y/OB)|0)*obW+((x/OB)|0);
  if (obX1[b]<0){ obX0[b]=x; obX1[b]=x; obY0[b]=y; obY1[b]=y; obDirty.push(b); return; }
  if (x<obX0[b]) obX0[b]=x; if (x>obX1[b]) obX1[b]=x; if (y<obY0[b]) obY0[b]=y; if (y>obY1[b]) obY1[b]=y;
}
const dirtyTiles = new Set<Tile>();    // tiles of the picture whose ground is still to upload
/** The browser lost the drawing surface (a graphics reset: the canvases came back blank): the tiles are let go, to be painted again from the map, and the whole overview is uploaded again. */
export function recoverTerrain(){
  resetTiles(); dirtyTiles.clear();
  ovAll=true; tacLive=false;
}
/** A new map: lets the picture's tiles go, and fits the overview to the map's size. */
export function sizeTerrain(){
  resetTiles(); dirtyTiles.clear(); tacLive=false; ovVer.n++;
  if (ovC.width===TW && ovC.height===TH) return;
  ovC.width=TW; ovC.height=TH;
  ovImg=ovctx.createImageData(TW,TH); ovBuf=new Uint32Array(ovImg.data.buffer); ovBase=new Uint32Array(NT);
}
/* ---------- the tactical map (since v196) ----------
   The Armies panel's tactical view: the map plain grey, one pixel a map tile, the player's own land a shade lighter, every kingdom's border
   darker, the regions' lines faint, and nothing on it but the armies (render.ts). Kept up to date only while it is shown: painted whole
   when it is turned on (tacticalMap), then tile by tile as the overview is (ovPaint), and uploaded with it (flushWorld). */
export const tacC = document.createElement('canvas'); tacC.width = 1; tacC.height = 1;
const tacctx = tacC.getContext('2d') as CanvasRenderingContext2D;
let tacImg: ImageData | null = null, tacBuf = new Uint32Array(0), tacLive = false;
const TAC_SEA=pack(38,43,50), TAC_FREE=pack(150,150,146), TAC_HELD=pack(124,125,123), TAC_MINE=pack(158,162,156), TAC_EDGE=pack(70,72,74), TAC_LINE=pack(96,98,98);
function tacPaint(t: number){
  if (!isLand[t]){ tacBuf[t]=TAC_SEA; return; }
  const x=t%TW, y=(t/TW)|0, o=owner[t];
  let c=!o ? TAC_FREE : o===PLAYER ? TAC_MINE : TAC_HELD;
  if (o){ const edge=(xx: number, yy: number) => xx<0 || yy<0 || xx>=TW || yy>=TH || owner[yy*TW+xx]!==o; if (edge(x-1,y) || edge(x+1,y) || edge(x,y-1) || edge(x,y+1)) c=TAC_EDGE; }
  if (c!==TAC_EDGE){ const rg=region[t]; if (rg && ((x>0 && isLand[t-1] && region[t-1]!==rg) || (y>0 && isLand[t-TW] && region[t-TW]!==rg))) c=mixP(c,TAC_LINE,0.6); }
  tacBuf[t]=c;
}
/** The tactical map, kept up to date from now on (on), or no longer (off: it is painted whole again the next time it is wanted). */
export function tacticalMap(on: boolean): HTMLCanvasElement | null {
  if (!on){ tacLive=false; return null; }
  if (!tacLive){
    if (tacC.width!==TW || tacC.height!==TH || !tacImg){ tacC.width=TW; tacC.height=TH; tacImg=tacctx.createImageData(TW,TH); tacBuf=new Uint32Array(tacImg.data.buffer); }
    for (let t=0;t<NT;t++) tacPaint(t);
    tacctx.putImageData(tacImg,0,0); tacLive=true;
  }
  return tacC;
}

/** Stable per-pixel hash for the current map (texture variation, tree placement). */
export function hash2(x: number, y: number){ let h=Math.imul(x,374761393)^Math.imul(y,668265263)^W.mapSeed; h=Math.imul(h^(h>>>13),1274126177); h^=h>>>16; return (h>>>0)/4294967296; }

const R1=RS-1;
/** Distance in pixels from (sx,sy) inside a tile to the nearest side or corner whose neighbour differs. */
function edgeDist(sx: number, sy: number, l: boolean, r: boolean, u: boolean, d: boolean, ul: boolean, ur: boolean, dl: boolean, dr: boolean){
  let e=9;
  if (l) e=Math.min(e,sx); if (r) e=Math.min(e,R1-sx); if (u) e=Math.min(e,sy); if (d) e=Math.min(e,R1-sy);
  if (ul) e=Math.min(e,Math.max(sx,sy)); if (ur) e=Math.min(e,Math.max(R1-sx,sy));
  if (dl) e=Math.min(e,Math.max(sx,R1-sy)); if (dr) e=Math.min(e,Math.max(R1-sx,R1-sy));
  return e;
}
const landAt = (x: number, y: number) => x<0||y<0||x>=TW||y>=TH ? 0 : isLand[y*TW+x];

const px: RGB[] = Array.from({ length: RS*RS }, () => [0,0,0]);
/** Paints the ground of tile (x,y), without roads, into px. */
function terrainOf(x: number, y: number){
    const k = 1/W.heightRange;
    const t=y*TW+x, tr=terr[t], land=isLand[t], c=TCOL[tr], h=hash2(x*5+3,y*7+11);
    let s=0;
    if (land){
      const a=elev[x>0&&y>0?t-TW-1:t], b=elev[x<TW-1&&y<TH-1?t+TW+1:t];
      const K = tr>=T_HILLS ? 7 : 3.5;
      s = Math.round(clamp((a-b)*k*K,-0.3,0.3)*24)/24;
      if (tr<T_HILLS) s += (elev[t]-W.seaLevel)*k*0.08;
    }
    // neighbours of the other kind (land beside water, water beside land), for coasts
    const o=(dx: number, dy: number) => landAt(x+dx,y+dy)!==land;
    const L=o(-1,0), Rt=o(1,0), U=o(0,-1), D=o(0,1), UL=o(-1,-1), UR=o(1,-1), DL=o(-1,1), DR=o(1,1);
    const patch=(hash2(x>>1,y>>1)-0.5)*0.05;   // slow variation across a few tiles
    for (let sy=0;sy<RS;sy++) for (let sx=0;sx<RS;sx++){
      const X=x*RS+sx, Y=y*RS+sy, j=hash2(X,Y), e=edgeDist(sx,sy,L,Rt,U,D,UL,UR,DL,DR);
      let col=c, f=1+s+patch+(j-0.5)*0.06;
      if (!land){
        if (e===0) { col=PAL.foam; f=1+(j-0.5)*0.05; }
        else if (e===1) col=mixc(c,PAL.surf,0.55);
        else if (e===2 && tr!==T_DEEP) col=mixc(c,PAL.surf,0.2);
        else if ((tr===T_DEEP || tr===T_WATER) && hash2((X>>1)*3+((Y*5)&15),Y)<0.016) col=mixc(c,PAL.surf,tr===T_DEEP?0.4:0.5);   // wave dashes
      } else {
        if (e===0 && (tr===T_BEACH||tr===T_DESERT||tr===T_GRASS||tr===T_DRY)) col=mixc(c,PAL.wetsand,0.6);
        else if (e===0) col=mixc(c,[60,56,50],0.25);
        else if (tr===T_GRASS || tr===T_FOREST){ if (j<0.05) col=mixc(c,[150,200,96],0.45); else if (j>0.93) col=mixc(c,[30,52,24],0.35); }
        else if (tr===T_DRY && j<0.06) col=mixc(c,[214,196,110],0.5);
        else if (tr===T_DESERT){ if (((X+((Y*3)>>1)+((h*8)|0))%9)===0) col=mixc(c,[184,138,72],0.35); else if (j<0.05) col=mixc(c,[244,214,150],0.6); }
        else if (tr===T_HILLS && j>0.94) col=mixc(c,[80,90,50],0.45);
        else if (tr===T_MOUNT){ f+= (sx===0||sy===0 ? 0.05 : sx===R1||sy===R1 ? -0.05 : 0) + (j-0.5)*0.08; }
        else if (tr===T_SNOW){ if (j<0.06) col=[255,255,255]; else if (j>0.95) col=[196,212,222]; }
      }
      const p=px[sy*RS+sx]; p[0]=col[0]*f; p[1]=col[1]*f; p[2]=col[2]*f;
    }
    if (land && tr<T_HILLS && tr!==T_BEACH && !waste[t]){
      // a tuft of grass or a flower here and there, two pixels tall
      if ((tr===T_GRASS || tr===T_DRY || tr===T_FOREST) && h<0.22){
        const tx=1+((h*97|0)&1)+((h*31|0)%2), ty=2;
        const dk=mixc(c,[24,46,20],0.4), lt=mixc(c,[176,214,110],0.35);
        px[ty*RS+tx]=dk; px[(ty-1)*RS+tx]=lt;
      } else if (tr===T_GRASS && h>0.985){ px[RS+1+((h*1e5|0)&1)]=FLOWERS[(h*1e6|0)%FLOWERS.length]; }
    }
    if (land && waste[t]) for (const p of px) greyed(p);   // (the waste: its ground, grey; since v175)
}
/** A colour made the waste's grey: its lightness kept, a little flattened, faintly cold. */
function greyed(p: RGB){ const g=p[0]*0.3+p[1]*0.59+p[2]*0.11, v=g*0.55+44; p[0]=v; p[1]=v; p[2]=v+5; }
/** The overview's colour for the ground of tile t: its terrain lit by its slope, the sea paler by
    the coast, a road its road. */
function overviewGround(t: number){
  const x=t%TW, y=(t/TW)|0, tr=terr[t];
  if (road[t]===1) return pack(PAL.road[0],PAL.road[1],PAL.road[2]);
  let c=TCOL[tr], f=1;
  if (isLand[t]){
    const a=elev[x>0&&y>0?t-TW-1:t], b=elev[x<TW-1&&y<TH-1?t+TW+1:t];
    f+=clamp((a-b)/W.heightRange*(tr>=T_HILLS ? 7 : 0.8),-0.3,0.3);   // (lowland barely: at a pixel a tile its gentle slope only streaks)
  } else if (landAt(x-1,y) || landAt(x+1,y) || landAt(x,y-1) || landAt(x,y+1)) c=mixc(c,PAL.surf,0.5);
  else if (tr===T_SHALLOW) c=mixc(c,PAL.surf,0.15);
  if (waste[t]){ const p: RGB=[c[0]*f,c[1]*f,c[2]*f]; greyed(p); return pack(p[0],p[1],p[2]); }
  return pack(c[0]*f,c[1]*f,c[2]*f);
}
/** Works out the overview's ground for the whole map (a new map). */
/** The overview's ground, tile by tile, before any kingdom's colour (packed as the overview's pixels): the unit browser's still map (ui/units.ts). */
export const groundColours = () => ovBase;
export function buildBase(){ for (let t=0;t<NT;t++) ovBase[t]=overviewGround(t); }
/** The ground of picture tile c, terrain and roads, then the territory over them: painted map tile by map tile, rows r0 to r1 of its map
    tiles (all of them by default; since v193 a tile is made a few rows a frame: each row's ground needs nothing from the rows not yet made). */
function groundOf(c: Tile, r0=0, r1=CH/RS){
  const tx0=c.x0/RS, tx1=Math.min(TW,tx0+CH/RS), ty0=Math.min(TH,c.y0/RS+r0), ty1=Math.min(TH,c.y0/RS+r1);
  for (let y=ty0;y<ty1;y++) for (let x=tx0;x<tx1;x++){
    const t=y*TW+x;
    if (road[t]===1){ roadBase(c,t); continue; }
    terrainOf(x,y);
    const i0=(y*RS-c.y0)*CH+x*RS-c.x0;
    for (let sy=0;sy<RS;sy++) for (let sx=0;sx<RS;sx++){ const p=px[sy*RS+sx]; c.base[i0+sy*CH+sx]=pack(p[0],p[1],p[2]); }
  }
  for (let y=ty0;y<ty1;y++) for (let x=tx0;x<tx1;x++) paintIn(c,y*TW+x);
}
painters.ground=groundOf;

/** A road tile, in picture tile c: a two-pixel track of packed earth from the tile's middle toward
    each road tile around it (diagonals too, so slanting roads stay joined), with a worn verge either side. */
function roadBase(pic: Tile, t: number){
  const base=pic.base, x=t%TW, y=(t/TW)|0, c=PAL.road;
  const r=(dx: number, dy: number) => { const xx=x+dx, yy=y+dy; return xx>=0 && yy>=0 && xx<TW && yy<TH && road[yy*TW+xx]===1; };
  const N=r(0,-1), S=r(0,1), Wd=r(-1,0), E=r(1,0), NE=r(1,-1), NW=r(-1,-1), SE=r(1,1), SW=r(-1,1);
  const on=(sx: number, sy: number) => {
    if (sx<0||sy<0||sx>R1||sy>R1) return false;
    const mx=sx>=1&&sx<=2, my=sy>=1&&sy<=2;
    return (mx&&my) || (E&&my&&sx>=1) || (Wd&&my&&sx<=2) || (N&&mx&&sy<=2) || (S&&mx&&sy>=1)
      || (NE&&sx>=2&&sy<=1) || (NW&&sx<=1&&sy<=1) || (SE&&sx>=2&&sy>=2) || (SW&&sx<=1&&sy>=2);
  };
  terrainOf(x,y);   // the ground under the road
  const soil=(sx: number, sy: number) => { const p=px[sy*RS+sx]; return pack(p[0],p[1],p[2]); };
  for (let sy=0;sy<RS;sy++) for (let sx=0;sx<RS;sx++){
    const X=x*RS+sx, Y=y*RS+sy, i=(Y-pic.y0)*CH+X-pic.x0, j=hash2(X+911,Y+37);
    if (on(sx,sy)){ const col=j<0.08 ? [206,182,142] : c, f=0.93+j*0.12; base[i]=pack(col[0]*f,col[1]*f,col[2]*f); }
    else if (on(sx-1,sy)||on(sx+1,sy)||on(sx,sy-1)||on(sx,sy+1)){ const g=soil(sx,sy), d=PAL.roadD; base[i]=pack((g&255)*0.6+d[0]*0.4, ((g>>>8)&255)*0.6+d[1]*0.4, ((g>>>16)&255)*0.6+d[2]*0.4); }
    else base[i]=soil(sx,sy);
  }
}
/** Lays road on tile t, and redraws the road tiles around it so the tracks join. */
export function paintRoad(t: number){
  const x=t%TW, y=(t/TW)|0;
  for (let yy=Math.max(0,y-1);yy<=Math.min(TH-1,y+1);yy++) for (let xx=Math.max(0,x-1);xx<=Math.min(TW-1,x+1);xx++){
    const k=yy*TW+xx; if (!road[k]) continue;
    ovBase[k]=overviewGround(k);
    const c=tileOfPx(xx*RS,yy*RS); if (c) roadBase(c,k);
    paintTile(k);
  }
}

function tint(c: number, ia: number, fr: number, fg: number, fb: number){ const r=c&255, g=(c>>>8)&255, b=(c>>>16)&255; return pack(r*ia+fr, g*ia+fg, b*ia+fb); }
function mixP(a: number, b: number, t: number){
  const u=1-t; return pack((a&255)*u+(b&255)*t, ((a>>>8)&255)*u+((b>>>8)&255)*t, ((a>>>16)&255)*u+((b>>>16)&255)*t);
}
/** Paints tile t's ground, in the overview and in its picture tile if that has been made. */
export function paintTile(t: number){
  ovPaint(t);
  const c=tileOfPx((t%TW)*RS,((t/TW)|0)*RS); if (c) paintIn(c,t);
}
/** The overview's colour for a building on plot q: a house its kingdom's roof, a field its crop,
    stone its stone. */
function bldColour(q: number){
  const m=pType[q]===B_PART || pType[q]===B_CPART ? pMain[q] : q, ty=pType[m];
  if (ty===B_FARM) return pack(201,180,82);
  if (ty===B_TOWER || ty===B_CASTLE) return pack(207,200,187);
  if (ty===B_RUINS) return pack(74,64,56);
  if (ty===B_SITE) return pack(154,122,80);
  if (ty===B_WORKS){ const g=RG.res[region[pCenter[m]]]; return g===0 ? pack(120,88,52) : g===1 ? pack(182,178,168) : g===3 ? pack(196,170,72) : g===4 ? pack(176,120,150) : pack(200,112,58); }   // a region's works: by what it makes
  const n=styleOf(pOwner[m]), r=hexRGB(ty===B_HOUSE ? n.roof : n.roofD);
  return pack(r[0],r[1],r[2]);
}
/** Paints tile t's pixel of the overview: the ground, tinted by its kingdom, its border, the
    occupier's colour over occupied land, and the middle of each plot a building stands on. */
function ovPaint(t: number){
  const x=t%TW, y=(t/TW)|0, o=owner[t];
  let c=ovBase[t];
  const q=(y>>2)*PW+(x>>2), inner=(x&3)>=1 && (x&3)<=2 && (y&3)>=1 && (y&3)<=2;
  if (inner && pType[q]!==B_EMPTY) c=bldColour(q);
  else if (o){
    const n=styleOf(o), f=(dx: number, dy: number) => { const xx=x+dx, yy=y+dy; return xx<0||yy<0||xx>=TW||yy>=TH || owner[yy*TW+xx]!==o; };
    if (f(-1,0) || f(1,0) || f(0,-1) || f(0,1)) c=n.bp;
    else { c=tint(c,n.ia,n.fr,n.fg,n.fb); if (occ[t]) c=mixP(c,styleOf(occ[t]).bp,0.45); }
  }
  const rg=client.photo ? 0 : region[t]; if (rg && ((x>0 && isLand[t-1] && region[t-1]!==rg) || (y>0 && isLand[t-TW] && region[t-TW]!==rg))) c=mixP(c,REGION_LINE,0.28);   // (the regions' lines, faint)
  const sz=RG.sea.length && !client.photo ? RG.sea[t] : 0; if (sz && ((x>0 && RG.sea[t-1] && RG.sea[t-1]!==sz) || (y>0 && RG.sea[t-TW] && RG.sea[t-TW]!==sz))) c=mixP(c,SEA_LINE,0.18);   // (and where one sea ends and the next begins, fainter)
  ovBuf[t]=c;
  if (tacLive) tacPaint(t);
  ovDirty(x,y);
  markFar(x*RS,y*RS,x*RS+RS-1,y*RS+RS-1);   // (every change to the ground comes this way: the far picture over it is stale; since v193)
}
/** Repaints the overview pixels of building plot q (a building went up or came down). */
export function ovPlot(q: number){
  const x0=(q%PW)*4, y0=((q/PW)|0)*4;
  for (let y=y0;y<y0+4 && y<TH;y++) for (let x=x0;x<x0+4 && x<TW;x++) ovPaint(y*TW+x);
}
/** Paints tile t's ground into picture tile c. */
function paintIn(c: Tile, t: number){
  const x=t%TW, y=(t/TW)|0, o=owner[t], i0=(y*RS-c.y0)*CH+x*RS-c.x0, base=c.base, wbuf=c.buf, RW=CH;
  dirtyTiles.add(c);
  const px=x*RS-c.x0, py=y*RS-c.y0;   // (only the part that changed is uploaded: since v152, the whole tile for every changed map tile before)
  if (px<c.dx0) c.dx0=px; if (py<c.dy0) c.dy0=py; if (px+RS-1>c.dx1) c.dx1=px+RS-1; if (py+RS-1>c.dy1) c.dy1=py+RS-1;
  // the thin line between two regions: on the tile's left and top edges where the region changes (land on both sides)
  const rg=region[t], rl=rg && x>0 && isLand[t-1] && region[t-1]!==rg, ru=rg && y>0 && isLand[t-TW] && region[t-TW]!==rg;
  if (!o){ for (let sy=0;sy<RS;sy++){ const i=i0+sy*RW; for (let sx=0;sx<RS;sx++) wbuf[i+sx]=base[i+sx]; } }
  else {
    const n=styleOf(o);
    const f=(dx: number, dy: number) => { const xx=x+dx, yy=y+dy; return xx<0||yy<0||xx>=TW||yy>=TH || owner[yy*TW+xx]!==o; };
    const L=f(-1,0), Rt=f(1,0), U=f(0,-1), D=f(0,1), UL=f(-1,-1), UR=f(1,-1), DL=f(-1,1), DR=f(1,1);
    // occupied by an enemy: hatched with "/" lines in the occupier's colour
    const oc=occ[t], hatch=oc ? styleOf(oc).bp : 0;
    for (let sy=0;sy<RS;sy++){
      const i=i0+sy*RW, Y=y*RS+sy;
      for (let sx=0;sx<RS;sx++){
        const e=edgeDist(sx,sy,L,Rt,U,D,UL,UR,DL,DR); let c=tint(base[i+sx],n.ia,n.fr,n.fg,n.fb);
        if (oc && !client.photo){ c = ((x*RS+sx+Y)&3)===0 ? mixP(c,hatch,0.8) : mixP(c,0xff000000,0.12); }
        wbuf[i+sx] = e===0 ? n.bpD : e===1 ? n.bp : e===2 ? mixP(c,n.bpIn,0.45) : c;   // (a dark rim, the kingdom's colour, a paler line: a border that reads on any ground, since v103)
      }
    }
  }
  if ((rl || ru) && !client.photo){   // (photo mode: no lines, since v137)
    for (let sy=0;sy<RS;sy++){ const i=i0+sy*RW; for (let sx=0;sx<RS;sx++) if ((rl && sx===0) || (ru && sy===0)) wbuf[i+sx]=mixP(wbuf[i+sx],REGION_LINE,0.5); }
  }
  // where one sea ends and the next begins: a thin faint line (since v173 the seas are few and big, so the lines are few too)
  const sz=RG.sea.length ? RG.sea[t] : 0;
  if (sz && !client.photo){
    const sl=x>0 && RG.sea[t-1] && RG.sea[t-1]!==sz, su=y>0 && RG.sea[t-TW] && RG.sea[t-TW]!==sz;
    if (sl || su) for (let sy=0;sy<RS;sy++){ const i=i0+sy*RW; for (let sx=0;sx<RS;sx++) if ((sl && sx===0) || (su && sy===0)) wbuf[i+sx]=mixP(wbuf[i+sx],SEA_LINE,0.2); }
  }
}
const SEA_LINE=pack(196,226,238);
const REGION_LINE=pack(26,18,12);
/* ---------- repaints put off to the frame (since v187) ----------
   A map tile whose owner changes is repainted with its eight neighbours (their borders depend on it). A region changing hands did that for
   each of its tiles inside the tick: most tiles painted up to nine times, hundreds of tiles at once, all in the one tick. Now each tile is
   marked, once however often, and painted when the frame is drawn (flushRepaints, before the picture is uploaded), within a budget: what is
   left over is painted in the next frame. The same pixels, from the same state. */
let rpMark=new Uint8Array(0), rpRing=new Int32Array(0), rpN=0, rpHead=0;
function rpFit(){ if (rpMark.length!==NT){ rpMark=new Uint8Array(NT); rpRing=new Int32Array(NT); rpN=0; rpHead=0; } }
function rpAdd(t: number){ if (!rpMark[t]){ rpMark[t]=1; let i=rpHead+rpN; if (i>=NT) i-=NT; rpRing[i]=t; rpN++; } }   // (a ring: no more than NT marked at once)
/** Tile t and its eight neighbours to be repainted with the next frame. */
export function queueRepaint(t: number){
  rpFit(); const x=t%TW, y=(t/TW)|0;
  for (let yy=Math.max(0,y-1);yy<=Math.min(TH-1,y+1);yy++) for (let xx=Math.max(0,x-1);xx<=Math.min(TW-1,x+1);xx++) rpAdd(yy*TW+xx);
}
/** Tile t to be repainted with the next frame. */
export function queuePaint(t: number){ rpFit(); rpAdd(t); }
/** Paints the tiles marked, those marked first first, for some `ms` milliseconds at most (64 tiles at least); the rest wait for the next frame. */
export function flushRepaints(ms: number){
  if (!rpN) return;
  if (rpMark.length!==NT){ rpFit(); return; }
  const t0=performance.now(); let k=0;
  while (rpN>0){
    const t=rpRing[rpHead]; if (++rpHead>=NT) rpHead=0; rpN--;
    rpMark[t]=0; paintTile(t);
    if ((++k&63)===0 && performance.now()-t0>ms) break;
  }
}
/** Repaints tile t and its eight neighbours (their borders depend on it). */
export function repaint(t: number){
  const x=t%TW, y=(t/TW)|0;
  for (let yy=Math.max(0,y-1);yy<=Math.min(TH-1,y+1);yy++) for (let xx=Math.max(0,x-1);xx<=Math.min(TW-1,x+1);xx++) paintTile(yy*TW+xx);
}
/** The overview's version, one up each time its pixels go up (since v204: render.ts keeps the ground while nothing under it changes). */
export const ovVer = { n: 0 };
/** Paints the whole overview (a new map: the picture's tiles are painted as they are made). */
export function paintAll(){ for (let t=0;t<NT;t++) ovPaint(t); }
/** Uploads what changed: the overview's changed part, and the ground of each tile that changed. */
export function flushWorld(){
  if (ovAll || obDirty.length) ovVer.n++;
  if (ovAll || obDirty.length*OB*OB*2>NT){   // (the whole map, or most of it: one upload)
    let x0=TW, y0=TH, x1=-1, y1=-1;
    if (ovAll){ x0=0; y0=0; x1=TW-1; y1=TH-1; }
    else for (const b of obDirty){ if (obX0[b]<x0) x0=obX0[b]; if (obY0[b]<y0) y0=obY0[b]; if (obX1[b]>x1) x1=obX1[b]; if (obY1[b]>y1) y1=obY1[b]; }
    ovctx.putImageData(ovImg,0,0,x0,y0,x1-x0+1,y1-y0+1);
    if (tacLive && tacImg) tacctx.putImageData(tacImg,0,0,x0,y0,x1-x0+1,y1-y0+1);
  }
  else for (const b of obDirty){
    ovctx.putImageData(ovImg,0,0,obX0[b],obY0[b],obX1[b]-obX0[b]+1,obY1[b]-obY0[b]+1);
    if (tacLive && tacImg) tacctx.putImageData(tacImg,0,0,obX0[b],obY0[b],obX1[b]-obX0[b]+1,obY1[b]-obY0[b]+1);
  }
  for (const b of obDirty) obX1[b]=-1;
  obDirty.length=0; ovAll=false;
  for (const c of dirtyTiles){
    if (c.dx1>=c.dx0){ c.v++; c.gctx.putImageData(c.img,0,0,c.dx0,c.dy0,c.dx1-c.dx0+1,c.dy1-c.dy0+1); }
    c.dx0=CH; c.dy0=CH; c.dx1=-1; c.dy1=-1;
  }
  dirtyTiles.clear();
}
