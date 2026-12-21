/* ---------- pixel sprites for buildings (drawn into the buildings canvas of the picture's tiles) ----------
   A plot is PS×PS (16×16) pixels. Each building is drawn into a scratch canvas, outlined
   where it meets open ground, and stamped onto every tile of the picture it falls in
   (render/tiles.ts); a tile made later stamps the buildings standing in it then.
   Farms, barracks, watchtowers and coin minters are modular: each plot looks at its four
   neighbours, and plots of the same kind and owner join up, so fields merge into one farmland,
   barracks into one long hall, minters into one workshop, and towers link with walls. */
import { PW, PH, NP, PS, B_HOUSE, B_FARM, B_TOWER, B_MINE, B_CASTLE, B_CPART, B_RUINS, B_BARRACKS, B_MINTER, B_SITE, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_PART, B_RESEARCH, B_GUILD, B_SMITHY, B_HOSPITAL, B_NAVAL, B_ARCHERY, B_WORKS, B_EMBASSY, TW } from '../core/constants';
import { W, isLand, pType, pOwner, pVar, pMain, pAband, pTier, pBurn, pArch, pCenter, pElite } from '../sim/state';
import { region, RG } from '../sim/regions';
import { paintSmallFlag } from './flags';
import { drawCapital, wearCapital } from './capitals';
import { drawCultureHouse, cultureChimney } from './houses';
import { styleOf, makeStyle, type NationStyle } from './style';
import { towerTier, castleTier, wear } from '../sim/defense';
import { dims } from '../sim/buildings';
import { outline } from './pixel';
import { CH, painters, tilesIn, objectsCtx, markFar, type Tile } from './tiles';
import { ELITES } from '../sim/elite';
import { ovPlot } from './terrain';
import { StampSet } from '../core/util';

let only: Tile | null = null;   // while a new tile is painted, the only one buildings are stamped on
/** The tiles of the picture the rectangle (render pixels) falls in: those made, or just the new one. */
const targets = (x: number, y: number, w: number, h: number) => only ? (only.x0<x+w && x<only.x0+CH && only.y0<y+h && y<only.y0+CH ? [only] : []) : tilesIn(x,y,w,h);
/** Clears a rectangle of the buildings, wherever it has been drawn. */
function clearAt(x: number, y: number, w: number, h: number){ if (!only) markFar(x,y,x+w-1,y+h-1); for (const c of targets(x,y,w,h)) c.octx?.clearRect(x-c.x0,y-c.y0,w,h); }   // (the far picture there is stale: since v193)
/** Paints the buildings of a new tile of the picture: every building with a plot in it (each from
    its main plot, its top-left: those up to a plot above and left of the tile too). */
function objectsOf(c: Tile, r0=0, r1=OBJ_ROWS){
  const px0=Math.max(0,c.x0/PS-1), py0=Math.max(0,c.y0/PS-1), px1=Math.min(PW-1,(c.x0+CH)/PS-1), py1=Math.min(PH-1,(c.y0+CH)/PS-1, py0+r1-1);
  only=c;
  try { for (let y=py0+r0;y<=py1;y++) for (let x=px0;x<=px1;x++){ const q=y*PW+x, ty=pType[q]; if (ty && ty!==B_PART && ty!==B_CPART) drawPlot(q); } }
  finally { only=null; }
}
/** Rows of plots objectsOf goes through for a tile (one above it, and its own): since v193 a few at a time, a tile made over frames. */
const OBJ_ROWS = CH/PS+1;
painters.objects=objectsOf;
const tmp = document.createElement('canvas'); tmp.width = 4*PS; tmp.height = 4*PS;   // (room for a naval base: 4×2 plots, or 2×4)
const tctx = tmp.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
let G = tctx;   // where P and R draw: the scratch canvas, or an icon

function P(x: number, y: number, c: string){ G.fillStyle=c; G.fillRect(x,y,1,1); }
function R(x: number, y: number, w: number, h: number, c: string){ G.fillStyle=c; G.fillRect(x,y,w,h); }
const EDGE = 'rgba(30,20,14,0.9)';

/** Draws a w×h building at plot pixel (ox,oy) on the map: on scratch first, outlined, then stamped. */
function stamp(ox: number, oy: number, w: number, h: number, draw: () => void){
  if (!only) markFar(ox,oy,ox+w-1,oy+h-1);   // (the far picture there is stale, made or not the picture's tiles: since v193)
  const to=targets(ox,oy,w,h); if (!to.length) return;   // (nowhere it can be seen yet)
  G=tctx; tctx.clearRect(0,0,w,h); draw(); outline(tctx,0,0,w,h,EDGE);
  for (const c of to){ const o=objectsCtx(c); o.clearRect(ox-c.x0,oy-c.y0,w,h); o.drawImage(tmp,0,0,w,h,ox-c.x0,oy-c.y0,w,h); }
}

export const MODULAR = [B_FARM, B_BARRACKS, B_TOWER];
const N_=1, E_=2, S_=4, W_=8;
/** Which neighbours of plot q are the same kind of building with the same owner (N/E/S/W bits). */
function joins(q: number){
  const ty=pType[q], o=pOwner[q], x=q%PW, y=(q/PW)|0;
  const same=(k: number)=>pType[k]===ty && pOwner[k]===o && !(ty===B_TOWER && (pBurn[k]>0 || pBurn[q]>0));   // a fallen tower brings its walls down
  return (y>0&&same(q-PW)?N_:0) | (x<PW-1&&same(q+1)?E_:0) | (y<PH-1&&same(q+PW)?S_:0) | (x>0&&same(q-1)?W_:0);
}
const SH = 'rgba(14,24,8,.3)';
const C = {
  mud:'#957049', mudD:'#73543a', mudL:'#b38a5c', th:'#cfa24c', thD:'#a17a32', thL:'#e6c473', thS:'#86622a',
  post:'#5c432c', door:'#33241a', glow:'#ffcf6a', beam:'#4a3424',
  st:'#b7b1a4', stD:'#837d72', stL:'#d9d3c6', stS:'#6a655d',
  wood:'#9a6e42', woodD:'#6c4a2c', woodL:'#c2915c',
  slate:'#4f5a68', slateL:'#6a7685', slateD:'#38404b',
};

/* ---------- houses ----------
   Since v120 every culture's houses, the Western ones too, are drawn in render/houses.ts: symmetric, each tier the one before grown. */
/** Where smoke rises from a house of `tier` and variant v, in plot pixels. */
const CHIMNEY_WEST: readonly [number, number] = [8,3];
export function chimneyOf(tier: number, v: number, style='west'): readonly [number, number] { return cultureChimney(style,tier,v) ?? CHIMNEY_WEST; }
function drawHouse(ox: number, oy: number, n: NationStyle, v: number, empty: boolean, tier=1, style='west'){ drawCultureHouse(G,ox,oy,style,n,v,empty,tier); }
/** A house going up: corner posts, a braced frame, sticks and a plank on the ground. */
function drawSite(ox: number, oy: number, n: NationStyle){
  R(ox+4,oy+5,1,9,C.woodD); R(ox+11,oy+5,1,9,C.woodD);
  R(ox+4,oy+5,8,1,C.wood); R(ox+5,oy+4,6,1,C.woodL);
  for (let i=0;i<5;i++){ P(ox+5+i,oy+6+i,C.wood); P(ox+10-i,oy+6+i,C.woodD); }   // cross braces
  R(ox+2,oy+14,4,1,C.woodL); R(ox+9,oy+14,5,1,C.wood); P(ox+3,oy+13,C.wood);
  R(ox+12,oy+4,2,2,n.roof); P(ox+12,oy+6,C.post);   // a marker in the kingdom's colour
  R(ox+3,oy+15,10,1,SH);
}

/* ---------- farms ---------- */
const CROPS = [['#d8b948','#f2db7c','#a88a2c'], ['#8dc24a','#b8e276','#5f9632'], ['#c8cf63','#e8ee98','#97a03c']];
function drawFarm(ox: number, oy: number, n: NationStyle, v: number, m: number){
  const [crop,tip,stem]=CROPS[v], rail=C.woodL, post=C.woodD;
  R(ox,oy,16,16,'#86643a');                                     // tilled soil
  const x0=m&W_?0:1, x1=m&E_?16:15;
  for (let y=2;y<16;y+=3){
    if (y>13 && !(m&S_)) break;
    R(ox+x0,oy+y+1,x1-x0,1,'#6f5230');                          // furrow
    for (let x=x0;x<x1;x++){ const k=(x+y+(ox>>4))%3; P(ox+x,oy+y,k===0?tip:crop); if (k!==1) P(ox+x,oy+y-1,k===0?crop:stem); }
  }
  // a fence only where the farmland ends
  if (!(m&N_)) R(ox,oy,16,1,rail);
  if (!(m&S_)) R(ox,oy+15,16,1,rail);
  if (!(m&W_)) R(ox,oy,1,16,rail);
  if (!(m&E_)) R(ox+15,oy,1,16,rail);
  for (const [px,py,a,b] of [[0,0,N_,W_],[15,0,N_,E_],[0,15,S_,W_],[15,15,S_,E_]]) if (!(m&a) || !(m&b)) P(ox+px,oy+py,post);
  if (!(m&N_)) for (const px of [5,10]) P(ox+px,oy,post);
  if (!(m&S_)) for (const px of [5,10]) P(ox+px,oy+15,post);
  // a scarecrow in the kingdom's colours where the field begins
  if (!(m&N_) && !(m&W_)){
    R(ox+4,oy+1,3,1,'#5a3c22'); P(ox+5,oy+2,'#e9d7a0');          // hat and face
    R(ox+3,oy+3,5,1,n.roof); R(ox+4,oy+4,3,2,n.roofD);           // coat, arms out
    R(ox+5,oy+6,1,3,post);
  }
}

/* ---------- barracks ---------- */
/** A barracks module; an archer barracks (`arch`) is the same hall, with bows and quivers on its wall instead of shields, a green trim under
    its eaves, and straw targets at its east end instead of the spears (modules of both kinds join into one long hall). */
function drawBarracks(ox: number, oy: number, n: NationStyle, m: number, arch=false){
  const x0=m&W_?0:1, x1=m&E_?16:15, w=x1-x0;
  R(ox+x0,oy+14,w,1,SH);
  R(ox+x0,oy+8,w,6,'#b39771'); R(ox+x0,oy+13,w,1,'#8c7452');      // timber hall, one long building when joined
  for (let x=x0+1;x<x1;x+=4) R(ox+x,oy+8,1,6,'#7e6646');           // posts
  R(ox+x0,oy+10,w,1,'#9a8060');                                    // rail
  if (!(m&W_)) R(ox+x0,oy+8,1,6,'#6e5638');
  if (!(m&E_)) R(ox+x1-1,oy+8,1,6,'#6e5638');
  // the roof in the kingdom's colours, tiled
  const r0=m&W_?0:1, r1=m&E_?0:1;
  R(ox+x0,oy+7,w,1,'#3b2a1e');
  R(ox+x0,oy+5,w,2,n.roofD); R(ox+x0,oy+4,w,1,n.roof); R(ox+x0+r0,oy+3,w-r0-r1,1,n.roof); R(ox+x0+r0+1-(m&W_?1:0),oy+2,w-r0-r1-2+(m&W_?1:0)+(m&E_?1:0),1,n.roofL);
  for (let x=x0+1;x<x1;x+=3) P(ox+x,oy+5,n.roof);
  R(ox+7,oy+10,2,4,C.door); P(ox+7,oy+10,'#4a3424');               // door
  if (arch){
    R(ox+x0,oy+7,w,1,'#3f6a2e');                                    // a green trim under the eaves
    for (const sx of [3,11]){ P(ox+sx,oy+9,'#7a5232'); P(ox+sx+1,oy+10,'#7a5232'); P(ox+sx,oy+11,'#7a5232'); R(ox+sx+1,oy+9,1,1,'#d8d0b8'); P(ox+sx+2,oy+10,'#d8d0b8'); P(ox+sx+1,oy+11,'#d8d0b8'); }   // bows hung on the wall, strung
    if (!(m&E_)){ R(ox+12,oy+8,3,3,'#e0c878'); P(ox+13,oy+9,'#c0302a'); P(ox+12,oy+8,'#f0dc98'); R(ox+13,oy+11,1,3,C.woodD); }   // a straw target at the east end
  } else {
    for (const sx of [3,11]){ R(ox+sx,oy+9,2,2,n.roof); P(ox+sx,oy+9,n.roofL); P(ox+sx+1,oy+10,'#e8e0c8'); }   // shields on the wall
    if (!(m&E_)){ for (const sx of [13,14]){ R(ox+sx,oy+9,1,5,C.woodD); P(ox+sx,oy+8,'#dcdcd0'); } }   // spears at the east end
  }
  if (!(m&W_)){ R(ox+1,oy,1,3,'#5a4030'); R(ox+2,oy,3,2,n.roof); P(ox+4,oy+1,n.roofD); }   // banner at the west end
}

/* ---------- watchtowers ----------
   Tier 1 a plain stone tower; tier 2 taller, with a timber gallery and a pointed roof in the
   kingdom's colours; tier 3 a broad pale keep with a spire, banners and braziers. From half its
   blows a tower looks battered: battlements and roof knocked off, cracks, soot and rubble. */
function drawTower(ox: number, oy: number, n: NationStyle, m: number, tier=1, worn=0){
  const st=tier===3 ? '#cfc8ba' : C.st, sd=tier===3 ? '#9a9387' : C.stD, sl=tier===3 ? '#ebe5d8' : C.stL;
  // walls toward neighbouring towers, with battlements
  if (m&E_){ R(ox+10,oy+8,6,6,st); R(ox+10,oy+12,6,2,sd); for (let x=11;x<16;x+=2) R(ox+x,oy+6,1,2,st); R(ox+10,oy+8,6,1,sl); }
  if (m&W_){ R(ox,oy+8,6,6,st); R(ox,oy+12,6,2,sd); for (let x=0;x<5;x+=2) R(ox+x,oy+6,1,2,st); R(ox,oy+8,6,1,sl); }
  if (m&N_){ R(ox+6,oy,4,6,st); R(ox+9,oy,1,6,sd); }
  if (m&S_){ R(ox+6,oy+14,4,2,st); R(ox+9,oy+14,1,2,sd); }
  if (tier===1){
    R(ox+5,oy+14,7,1,SH);
    R(ox+5,oy+5,6,10,st); R(ox+5,oy+5,1,10,sl); R(ox+10,oy+5,1,10,sd);   // the tower, lit from the left
    for (let y=7;y<15;y+=3) R(ox+6,oy+y,4,1,'#a7a194');                    // courses of stone
    R(ox+4,oy+4,8,1,sd); R(ox+4,oy+3,8,1,st);                              // the platform
    for (const x of [4,6,9,11]) R(ox+x,oy+1,1,2,st);                       // battlements
    R(ox+7,oy+7,2,2,'#2a211b');                                            // arrow slit
    R(ox+7,oy+11,2,4,C.door);
    R(ox+8,oy-0,1,3,'#4a3a2a'); R(ox+9,oy,3,2,n.roof); P(ox+11,oy+1,n.roofD);   // flag
  } else if (tier===2){
    R(ox+4,oy+14,9,1,SH);
    R(ox+4,oy+6,8,9,st); R(ox+4,oy+6,1,9,sl); R(ox+11,oy+6,1,9,sd);
    for (let y=8;y<15;y+=3) R(ox+5,oy+y,6,1,'#a7a194');
    R(ox+3,oy+4,10,2,C.wood); for (let x=4;x<13;x+=2) P(ox+x,oy+5,C.woodD); R(ox+3,oy+4,10,1,C.woodL);   // the timber gallery
    R(ox+3,oy+3,10,1,n.roofD); R(ox+4,oy+2,8,1,n.roof); R(ox+5,oy+1,6,1,n.roof); R(ox+6,oy,4,1,n.roofL);   // a pointed roof
    P(ox+4,oy+2,n.roofL); P(ox+11,oy+3,'#3b2a1e');
    R(ox+6,oy+8,1,2,'#2a211b'); R(ox+9,oy+8,1,2,'#2a211b');                // two arrow slits
    R(ox+7,oy+11,2,4,C.door); P(ox+7,oy+11,'#4a3424');
  } else {
    R(ox+3,oy+14,11,1,SH);
    R(ox+3,oy+6,10,9,st); R(ox+3,oy+6,1,9,sl); R(ox+12,oy+6,1,9,sd);
    for (let y=9;y<15;y+=3) R(ox+4,oy+y,8,1,'#b9b2a4');
    R(ox+2,oy+5,12,1,sd); for (let x=2;x<14;x+=2) R(ox+x,oy+4,1,1,st);   // the corbelled walk and its battlements
    R(ox+5,oy+3,6,1,n.roofD); R(ox+6,oy+2,4,1,n.roof); R(ox+6,oy+1,4,1,n.roof); R(ox+7,oy,2,1,n.roofL); P(ox+6,oy+1,n.roofL);   // the spire
    P(ox+2,oy+3,'#ff9a3c'); P(ox+13,oy+3,'#ff9a3c');                       // braziers burning on the walk
    R(ox+4,oy+7,1,3,n.roof); P(ox+4,oy+10,n.roofD); R(ox+11,oy+7,1,3,n.roof); P(ox+11,oy+10,n.roofD);   // banners
    R(ox+7,oy+7,2,2,'#ffd86b'); P(ox+7,oy+7,'#fff1b0');                    // a lit window
    R(ox+6,oy+10,1,2,'#2a211b'); R(ox+9,oy+10,1,2,'#2a211b');
    R(ox+7,oy+11,2,4,C.door); R(ox+7,oy+11,2,1,'#e8c45a');                 // a gilded lintel
  }
  if (worn) batter(ox,oy,TOWER_SCARS[tier],[[6,9]],[[tier===3 ? 9 : 8,12-tier,2,2]]);
}
// what a battered tower has lost: [pixels knocked out], [crack], [rubble]
const TOWER_SCARS: number[][][][] = [[], 
  [[[4,1],[11,1],[11,2],[9,1],[10,4]], [[6,6],[7,7],[6,8],[7,9],[8,10]], [[3,14],[4,13],[12,14],[13,13]]],
  [[[10,1],[11,2],[10,2],[12,3],[9,0],[3,4]], [[5,7],[6,8],[5,9],[6,10],[9,10],[10,11]], [[2,14],[3,13],[13,14],[14,13]]],
  [[[11,4],[12,4],[13,4],[8,1],[9,2],[2,3]], [[4,8],[5,9],[4,10],[10,9],[11,10],[10,11],[11,12]], [[1,14],[2,13],[14,14],[15,13],[13,13]]],
];
/** Battle damage on a building drawn at (ox,oy): pixels knocked out of it, a crack, soot, rubble at
    its foot, and breaches [x, y, w, h] smashed into its walls. */
function batter(ox: number, oy: number, [gone, crack, rubble]: number[][][], soot: number[][]=[], breach: number[][]=[]){
  for (const [x,y] of gone) G.clearRect(ox+x,oy+y,1,1);
  for (const [x,y,w,h] of breach){ R(ox+x,oy+y,w,h,'#3a2e26'); R(ox+x,oy+y+h-1,w,1,'#241b16'); P(ox+x+w,oy+y+1,'#6f695f'); }
  for (const [x,y] of soot){ G.fillStyle='rgba(30,24,20,.4)'; G.fillRect(ox+x,oy+y,3,2); G.fillRect(ox+x+1,oy+y-1,1,1); }
  for (const [x,y] of crack){ P(ox+x,oy+y,'#5a5048'); }
  for (const [x,y] of rubble){ P(ox+x,oy+y,'#8d867b'); P(ox+x+1,oy+y,'#6f695f'); P(ox+x,oy+y-1,'#a49d90'); }
}

/* ---------- the coin minter (2×1 plots): a stone mint house with the kingdom's treasury door, and its yard of furnace and coin press ---------- */
function drawMinter(ox: number, oy: number, n: NationStyle){
  const st='#b3ada2', stD='#8a8479', stL='#cfc9bd', gold='#ffd23f', goldD='#b8860b', goldL='#fff0a0';
  R(ox+1,oy+14,30,1,SH);
  // the mint house: dressed stone, a stepped gable, a slate roof with a ridge in the kingdom's colour
  R(ox+1,oy+6,17,8,st); R(ox+1,oy+13,17,1,stD); R(ox+1,oy+6,1,8,stL);
  for (let y=7;y<13;y+=2) for (let x=2+((y>>1)&1)*2;x<18;x+=4) R(ox+x,oy+y,2,1,stD);   // the coursing of the stone
  R(ox+1,oy+5,17,1,C.slateD); R(ox+2,oy+3,15,2,C.slate); R(ox+3,oy+2,13,1,C.slateL); R(ox+4,oy+1,11,1,n.roof);
  R(ox+1,oy+3,2,3,st); R(ox+1,oy+2,1,1,st); R(ox+16,oy+3,2,3,st); R(ox+17,oy+2,1,1,st);   // the stepped gable ends
  // the treasury door, banded with iron, under the kingdom's banner, and two barred windows
  R(ox+8,oy+9,4,5,'#4a3020'); R(ox+8,oy+10,4,1,'#2a2a2a'); R(ox+8,oy+12,4,1,'#2a2a2a'); P(ox+11,oy+11,gold); R(ox+7,oy+8,6,1,stD);
  R(ox+8,oy+6,4,2,n.roof); P(ox+9,oy+6,n.roofL);
  for (const x of [3,14]){ R(ox+x,oy+8,2,3,'#2c2622'); P(ox+x,oy+9,'#ffcf6a'); R(ox+x,oy+8,2,1,stD); }
  // the coin over the door
  R(ox+9,oy+3,2,2,gold); P(ox+9,oy+3,goldL); P(ox+10,oy+4,goldD);
  // the yard: a brick furnace with its chimney
  R(ox+19,oy+8,6,6,'#9a5a3c'); R(ox+19,oy+8,6,1,'#b8704c'); R(ox+19,oy+13,6,1,'#6e3e28');
  for (let x=20;x<25;x+=2) P(ox+x,oy+10,'#7a4430');
  R(ox+20,oy+11,3,3,'#2a1810');                                      // the furnace mouth (its fire is drawn live)
  R(ox+22,oy+1,3,7,'#8a4e34'); R(ox+22,oy+1,3,1,'#5a3424'); P(ox+23,oy+3,'#6e3e28');
  // the coin press under a timber lean-to: a frame, its screw and the bar that turns it (drawn live)
  R(ox+25,oy+5,6,1,C.woodD); R(ox+25,oy+4,6,1,C.wood); R(ox+30,oy+5,1,9,C.woodD);
  R(ox+26,oy+8,4,1,C.woodD); R(ox+26,oy+8,1,6,C.woodD); R(ox+29,oy+8,1,6,C.woodD); R(ox+26,oy+12,4,2,'#6f695f'); R(ox+26,oy+12,4,1,'#8d867b');
  // a chest of new coins by the door
  R(ox+13,oy+12,3,2,C.woodD); R(ox+13,oy+11,3,1,gold); P(ox+14,oy+11,goldL);
}
function drawMine(ox: number, oy: number, n: NationStyle){
  R(ox+2,oy+9,12,5,'#9a958b'); R(ox+4,oy+7,8,2,'#aca79c'); R(ox+2,oy+14,12,1,SH);
  R(ox+6,oy+9,4,5,'#2c231d'); R(ox+5,oy+8,6,1,C.woodD); R(ox+5,oy+9,1,5,C.woodD); R(ox+10,oy+9,1,5,C.woodD);
  P(ox+12,oy+12,'#f2d14b'); P(ox+3,oy+12,'#e0c04a');
  R(ox+13,oy+3,1,5,'#4a3a2a'); R(ox+14,oy+3,2,2,n.roof);
}

/** The embassy: a white stone house of diplomats under a slate mansard roof with the kingdom's colours on its ridge, a pedimented door with a
    gilt crest, tall lamplit windows, and the kingdom's banner on a flagpole at its corner. */
function drawEmbassy(ox: number, oy: number, n: NationStyle){
  const wall='#ece6d8', wallD='#c8bfa8', wallL='#fbf8f0', gold='#d6ad4c';
  R(ox+1,oy+15,14,1,SH);
  R(ox+2,oy+7,11,8,wall); R(ox+2,oy+7,1,8,wallL); R(ox+12,oy+7,1,8,wallD); R(ox+2,oy+14,11,1,wallD);   // the house
  for (const x of [5,10]) R(ox+x,oy+7,1,7,wallD);   // pilasters
  R(ox+2,oy+4,11,3,C.slate); R(ox+3,oy+3,9,1,C.slateL); R(ox+2,oy+6,11,1,C.slateD); R(ox+4,oy+2,7,1,n.roof); P(ox+7,oy+1,gold);   // the mansard, its ridge in the kingdom's colours
  P(ox+4,oy+5,'#ffd86b'); P(ox+10,oy+5,'#ffd86b');   // dormer lights
  R(ox+3,oy+8,2,4,'#3a4a5c'); R(ox+3,oy+8,2,1,wallD); P(ox+3,oy+9,'#ffd86b'); P(ox+4,oy+10,'#ffe9a0');   // tall windows, lamplit
  R(ox+11,oy+8,1,4,'#3a4a5c'); P(ox+11,oy+9,'#ffd86b');
  R(ox+6,oy+8,4,1,wallD); R(ox+7,oy+7,2,1,wallD); P(ox+7,oy+7,gold); P(ox+8,oy+7,gold);   // the pediment and its crest
  R(ox+6,oy+9,4,5,'#5a3a22'); R(ox+7,oy+10,2,4,'#3e2614'); P(ox+8,oy+12,gold);   // the door
  R(ox+5,oy+14,6,1,wallL);   // the step
  R(ox+14,oy,1,15,C.woodD); P(ox+14,oy,gold);   // the flagpole
  R(ox+10,oy+1,4,3,n.roof); R(ox+10,oy+1,4,1,n.roofL); R(ox+10,oy+3,4,1,n.roofD);   // the banner
  P(ox+1,oy+14,'#5f8f3e'); P(ox+13,oy+14,'#5f8f3e');   // box hedges
}
/** An elite barracks: the barracks, its roof ridge gilded, and before its door the elite's standard: a gilt pole with a banner in the elite's
    colours and trim (sim/elite.ts). */
function drawEliteMark(ox: number, oy: number, e: number){
  const k=ELITES[e]?.skin; if (!k) return;
  R(ox+2,oy+2,12,1,'#d9b24a');                                  // the gilded ridge
  R(ox+12,oy+3,1,11,'#7a5a2a'); P(ox+12,oy+2,'#f2d87a');        // the standard's pole and finial
  R(ox+8,oy+3,4,4,k.body); R(ox+8,oy+3,4,1,k.trim); R(ox+8,oy+6,4,1,k.trim); P(ox+9,oy+4,k.helmCol); P(ox+10,oy+5,k.helmCol);   // the banner
}
/** The embassy (2×1 plots, since v98): the white stone house of diplomats (above) on the left; on the right its walled court, a fountain
    playing in it under clipped trees, a gate in its wall, and at the corner a tall flagpole for the flag of the country the embassy serves
    (that flag is painted over it on the map, render.ts: it changes with the country). */
function drawEmbassyBig(ox: number, oy: number, n: NationStyle){
  drawEmbassy(ox,oy,n);
  R(ox+14,oy,1,15,'#ece6d8'); R(ox+14,oy+7,1,8,'#c8bfa8');   // (the house's own pole gone: a wall joins the court)
  const wall='#d9d0bc', wallD='#b3a88e', cob='#8f8676';
  R(ox+16,oy+15,15,1,SH);
  R(ox+16,oy+8,15,7,'#7da45a'); R(ox+17,oy+9,13,5,'#8db868');   // the court's lawn
  R(ox+16,oy+8,15,1,wall); R(ox+16,oy+14,15,1,wall); R(ox+30,oy+8,1,7,wall); R(ox+16,oy+15,15,0,wallD);   // its low wall
  R(ox+22,oy+14,3,1,cob); P(ox+22,oy+13,wallD); P(ox+24,oy+13,wallD);   // the gate
  R(ox+21,oy+10,5,3,cob); R(ox+22,oy+11,3,1,'#6fb4e0'); P(ox+23,oy+10,'#bfe6ff'); P(ox+23,oy+9,'#dff4ff');   // the fountain
  for (const [x,y] of [[18,9],[28,9],[18,12],[28,12]] as [number,number][]){ R(ox+x,oy+y,2,2,'#4f7f34'); P(ox+x,oy+y,'#6a9c48'); }   // clipped trees
  R(ox+29,oy+1,1,13,C.woodD); P(ox+29,oy,'#d6ad4c'); R(ox+28,oy+14,3,1,wallD);   // the flagpole for the served country's flag
  R(ox+16,oy+4,8,1,n.roof); R(ox+16,oy+5,8,3,'#ece6d8'); R(ox+16,oy+5,8,1,'#fbf8f0'); P(ox+19,oy+6,'#3a4a5c'); P(ox+21,oy+6,'#3a4a5c');   // the chancery wing
  R(ox+16,oy+3,8,1,C.slate);
}
/** The research station (2×1 plots): an academy. A library wing with lit windows over its shelves, a portico of four columns under a pediment
    in the kingdom's colours (the scholars' door), and a round observatory tower whose copper dome stands open to the sky, a brass telescope
    looking out; a sundial in the garden. (The light in the dome's slit and the windows flicker: drawWorking.) */
function drawAcademy(ox: number, oy: number, n: NationStyle){
  const st=C.st, sd=C.stD, sl=C.stL, plaster='#e6dcc4', plasterD='#bfb194', dome='#5c9e93', domeL='#8cc8bc', domeD='#3c6f68', brass='#d6ad4c', marble='#f2eee4', marbleD='#c9c2b2';
  R(ox+1,oy+14,30,1,SH);
  // the library wing: plastered walls on a stone plinth, a hipped roof in the kingdom's colours
  R(ox+1,oy+8,10,6,plaster); R(ox+1,oy+13,10,1,plasterD); R(ox+1,oy+8,1,6,'#f4ecda'); R(ox+1,oy+12,10,1,sd);
  R(ox+1,oy+7,10,1,'#3b2a1e'); R(ox+1,oy+5,10,2,n.roofD); R(ox+2,oy+4,8,1,n.roof); R(ox+3,oy+3,6,1,n.roofL);
  for (const wx of [2,5,8]){ R(ox+wx,oy+9,2,2,'#ffd86b'); P(ox+wx,oy+9,'#fff1b0'); R(ox+wx,oy+8,2,1,sd); }   // arched windows, lamplit
  for (let x=2;x<10;x++) P(ox+x,oy+11,['#c0503a','#3d6fb0','#5f8f3e','#8a5a32'][x%4]);   // the shelves of books seen through them
  // the portico: a pediment in the kingdom's colours over four marble columns, steps up to the door
  R(ox+11,oy+5,10,1,marbleD); R(ox+12,oy+4,8,1,n.roof); R(ox+13,oy+3,6,1,n.roof); R(ox+14,oy+2,4,1,n.roofL); R(ox+15,oy+1,2,1,n.roofL);
  P(ox+16,oy+3,brass);   // a gilt boss in the pediment
  R(ox+11,oy+6,10,1,marble);
  R(ox+12,oy+7,8,6,'#4a3a2c'); R(ox+15,oy+8,2,5,'#2a1d14'); P(ox+16,oy+10,brass);   // the hall behind, its door
  for (const cx of [12,14,17,19]){ R(ox+cx,oy+7,1,6,marble); P(ox+cx,oy+7,'#ffffff'); P(ox+cx,oy+12,marbleD); }
  R(ox+11,oy+13,10,1,marbleD); R(ox+12,oy+12,8,1,marble);   // the steps
  // the observatory: a round stone tower, banded, a copper dome open along its slit
  R(ox+22,oy+5,8,9,st); R(ox+22,oy+5,1,9,sl); R(ox+29,oy+5,1,9,sd);
  for (let y=7;y<14;y+=3) R(ox+23,oy+y,6,1,'#a7a194');
  R(ox+24,oy+9,2,3,'#7fd0ff'); P(ox+24,oy+9,'#d8f2ff'); R(ox+24,oy+8,2,1,sd);
  R(ox+22,oy+4,8,1,sd);
  R(ox+23,oy+1,6,3,dome); R(ox+22,oy+2,8,2,dome); R(ox+24,oy,4,1,dome); R(ox+23,oy+1,2,1,domeL); P(ox+22,oy+2,domeL); R(ox+28,oy+2,1,2,domeD); P(ox+29,oy+3,domeD);
  R(ox+26,oy,1,4,'#2a2420');   // the slit
  P(ox+27,oy,brass); P(ox+28,oy,brass); P(ox+29,oy,'#f2d27a'); P(ox+30,oy+1,brass);   // the telescope, out over the dome
  // the garden: a sundial on its pillar
  R(ox+2,oy+13,1,1,marbleD); P(ox+3,oy+13,'#5f8f3e'); P(ox+10,oy+13,'#5f8f3e');
}

/* ---------- blacksmith: a stone forge open at the front, its hearth glowing, an anvil outside ---------- */
function drawSmithy(ox: number, oy: number, n: NationStyle){
  const st=C.st, sd=C.stD, sl=C.stL;
  R(ox+1,oy+14,14,1,SH);
  R(ox+1,oy+7,10,7,st); R(ox+1,oy+7,1,7,sl); R(ox+10,oy+7,1,7,sd);       // stone walls
  for (let y=9;y<14;y+=2) R(ox+2,oy+y,8,1,'#a7a194');
  R(ox+1,oy+6,10,1,'#3b2a1e'); R(ox+1,oy+4,10,2,n.roofD); R(ox+2,oy+3,8,1,n.roof); R(ox+3,oy+2,6,1,n.roofL);   // the roof
  R(ox+8,oy,2,4,sd); R(ox+8,oy,2,1,'#4a4740');                            // the chimney
  R(ox+3,oy+9,5,5,'#2a1d16'); R(ox+4,oy+11,3,2,'#ff8a2b'); R(ox+4,oy+11,3,1,'#ffd27a'); P(ox+5,oy+10,'#ff6a1c');   // the hearth
  R(ox+12,oy+11,3,1,'#4a4f55'); R(ox+13,oy+12,1,2,'#3a3e43'); R(ox+11,oy+11,1,1,'#6c737a');   // the anvil
  R(ox+12,oy+8,2,1,'#8d949b'); P(ox+12,oy+9,'#6c737a'); P(ox+13,oy+9,n.roof);               // a helm hung up, in the kingdom's colours
}


/** Blacksmiths joined side by side (2×1) or four together (2×2): the forges in a row, their roofs bridged over the seams. Looks only. */
function drawSmithyBig(ox: number, oy: number, n: NationStyle, w: number, h: number){
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) drawSmithy(ox+c*16,oy+r*16,n);
  for (let r=0;r<h-1;r++){   // a trodden yard between the rows of forges
    const y=oy+r*16+14; R(ox+1,y,w*16-2,2,'#7d6a4a'); R(ox+1,y,w*16-2,1,'#8d7a58');
    for (let x=2;x<w*16-2;x+=5) P(ox+x,y+1,'#6a5a3e');
  }
  for (let r=0;r<h;r++) for (let c=0;c<w-1;c++){
    const x=ox+c*16+11, y=oy+r*16;
    R(x,y+6,6,1,'#3b2a1e'); R(x,y+4,6,2,n.roofD); R(x+1,y+3,4,1,n.roof); R(x+2,y+2,2,1,n.roofL);   // the roof carried across
  }
}

/* ---------- builders guild (2×1 plots): a workshop and its yard of timber and stone ---------- */
const woundedList = () => W.wounded;   // (drawWorking has a W of its own)
/* ---------- the hospital (2×1 plots): a medieval infirmary with an open ward, two beds, and a red cross over the door ---------- */
/** Where the two beds' heads lie in the 32×16 picture. */
export const HOSPITAL_BEDS = [[7,10],[21,10]];
function drawHospital(ox: number, oy: number, n: NationStyle){
  R(ox+1,oy+14,30,1,SH);
  // the hall: pale plaster with a timber frame, a steep tiled roof in the kingdom's colour and a little bell turret
  R(ox+1,oy+6,30,8,'#efe6d0'); R(ox+1,oy+13,30,1,'#c9bd9f');
  for (const x of [1,10,15,16,21,30]) R(ox+x,oy+6,1,8,'#5a3e28');
  R(ox+1,oy+6,30,1,'#5a3e28');
  R(ox,oy+4,32,2,n.roofD); R(ox+1,oy+3,30,1,n.roof); R(ox+3,oy+2,26,1,n.roof); R(ox+5,oy+1,22,1,n.roofL);
  for (let x=2;x<30;x+=3) P(ox+x,oy+4,n.roof);
  R(ox+14,oy-1,4,3,'#d8cdb0'); R(ox+15,oy,2,2,'#3b2a1e'); R(ox+15,oy-2,2,1,'#6b4a2c');   // the bell turret
  // two open arched wards: a bed in each (a white sheet, a pillow, a wooden frame)
  for (const [bx] of HOSPITAL_BEDS){
    R(ox+bx-4,oy+7,9,6,'#3a2a1c'); R(ox+bx-3,oy+7,7,1,'#4a382a');       // the alcove
    R(ox+bx-4,oy+11,9,1,C.woodL); R(ox+bx-4,oy+12,1,2,C.woodD); R(ox+bx+4,oy+12,1,2,C.woodD);   // the bed frame and its legs
    R(ox+bx-3,oy+10,7,1,'#f4f1ea'); R(ox+bx-3,oy+9,3,1,'#fbfaf5');       // the sheet and the pillow
    P(ox+bx-4,oy+7,'#5a3e28'); P(ox+bx+4,oy+7,'#5a3e28');
  }
  R(ox+13,oy+9,6,5,'#3a2a1c'); R(ox+16,oy+9,1,5,'#5a4030');            // the door between them
  R(ox+13,oy+8,6,1,'#5a3e28');
  // the red cross on a white board over the door
  R(ox+13,oy+5,6,3,'#fbfaf5'); R(ox+15,oy+5,2,3,'#c0302a'); R(ox+14,oy+6,4,1,'#c0302a');
  R(ox+29,oy,1,4,'#4a3a2a'); R(ox+30,oy,2,2,n.roof);                     // the pennant
}
function drawGuild(ox: number, oy: number, n: NationStyle){
  R(ox+1,oy+14,30,1,SH);
  // the workshop, half-timbered, with a wide door and the guild's hammer sign
  R(ox+1,oy+8,16,6,'#e6dabd'); R(ox+1,oy+13,16,1,'#b9ab8c');
  for (const x of [1,6,11,16]) R(ox+x,oy+8,1,6,'#5a3e28');
  R(ox+1,oy+10,16,1,'#5a3e28');
  R(ox+1,oy+7,16,1,'#3b2a1e'); R(ox+1,oy+5,16,2,n.roofD); R(ox+2,oy+4,14,1,n.roof); R(ox+3,oy+3,12,1,n.roof); R(ox+4,oy+2,10,1,n.roofL);
  for (let x=3;x<16;x+=3) P(ox+x,oy+5,n.roof);
  R(ox+7,oy+11,4,3,'#3a2a1c'); R(ox+9,oy+11,1,3,'#5a4030');   // the open door
  R(ox+2,oy+11,3,2,'#ffcf6a'); P(ox+2,oy+11,'#fff0b0');       // a lit window
  R(ox+12,oy+11,4,2,'#d8c9a4'); R(ox+13,oy+11,1,2,'#6b4a2c'); R(ox+12,oy+11,3,1,'#9aa0a6');   // the sign: a hammer
  R(ox+14,oy,2,3,C.stD); R(ox+14,oy,2,1,'#4a4740');           // the forge chimney
  // the yard: a stack of planks, a pile of cut stone, and a crane
  R(ox+18,oy+11,6,3,C.wood); R(ox+18,oy+11,6,1,C.woodL); R(ox+18,oy+13,6,1,C.woodD); P(ox+18,oy+12,C.woodD); P(ox+23,oy+12,C.woodD);
  R(ox+25,oy+11,5,3,C.st); R(ox+25,oy+11,5,1,C.stL); R(ox+27,oy+12,1,2,C.stD); R(ox+26,oy+9,3,2,C.st); R(ox+26,oy+9,3,1,C.stL);
  R(ox+20,oy+1,1,10,C.woodD); R(ox+20,oy+1,9,1,C.wood); P(ox+21,oy+2,C.woodD); P(ox+22,oy+3,C.woodD);   // the crane's mast, jib and brace
  R(ox+29,oy,1,3,'#4a3a2a'); R(ox+30,oy,2,2,n.roof);         // the guild's pennant
}

/* ---------- the naval base (4×2 plots, or 2×4): a yard on the shore and piers over the water ----------
   Drawn tile by tile (4×4 pixels each): flagstones where there is land, a plank quay along the
   shore, piers running out from it, a warehouse on the yard, a crane and a pennant. */
function drawNaval(ox: number, oy: number, n: NationStyle, w: number, h: number, q: number){
  const TX=w*4, TY=h*4, px0=q>=0 ? (q%PW)*4 : 0, py0=q>=0 ? ((q/PW)|0)*4 : 0;
  const wet=(tx: number, ty: number) => tx<0||ty<0||tx>=TX||ty>=TY ? false : q>=0 ? !isLand[(py0+ty)*TW+px0+tx] : (w>=h ? tx>=Math.round(TX*0.62) : ty>=Math.round(TY*0.62));
  // how far each water tile is from the yard, and which way the shore runs (a horizontal or vertical step away from it)
  const dist=new Int8Array(TX*TY).fill(-1), axis=new Int8Array(TX*TY), Q: number[]=[];
  for (let ty=0;ty<TY;ty++) for (let tx=0;tx<TX;tx++) if (!wet(tx,ty)){ dist[ty*TX+tx]=0; Q.push(ty*TX+tx); }
  for (let i=0;i<Q.length;i++){
    const k=Q[i], tx=k%TX, ty=(k/TX)|0;
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const x=tx+dx, y=ty+dy; if (x<0||y<0||x>=TX||y>=TY||dist[y*TX+x]>=0) continue;
      dist[y*TX+x]=dist[k]+1; axis[y*TX+x]=dist[k]===0 ? (dx ? 0 : 1) : axis[k]; Q.push(y*TX+x);
    }
  }
  for (let ty=0;ty<TY;ty++) for (let tx=0;tx<TX;tx++){
    const k=ty*TX+tx, x=ox+tx*4, y=oy+ty*4, d=dist[k];
    if (d===0){   // the yard: flagstones
      R(x,y,4,4,'#b3ab98'); R(x,y+3,4,1,'#9b937f'); R(x+((tx+ty)&1 ? 2 : 0),y,1,3,'#9b937f'); P(x+1,y+1,'#c6bfae');
    } else if (d>0){
      const lateral=axis[k]===0 ? ty : tx;
      if (d===1 || (d<=6 && lateral%6===2)){   // the quay along the shore, and piers out from it
        R(x,y,4,4,'#9b6b3f');
        if (axis[k]===0){ R(x,y,4,1,'#b98650'); R(x,y+2,4,1,'#7d5430'); } else { R(x,y,1,4,'#b98650'); R(x+2,y,1,4,'#7d5430'); }
        if (d===1 && lateral%6===2) P(x+1,y+1,'#4a3220');   // a mooring post
      } else if (d<=5 && ((tx+ty)%7===3)){ P(x+1,y+1,'#4a3220'); P(x+1,y+2,'#7a5634'); }   // a pile standing in the water
    }
  }
  // the warehouse: on the yard where a 3×2 block of land lies nearest its middle
  let best=-1, bd=1e9;
  for (let ty=0;ty<=TY-2;ty++) for (let tx=0;tx<=TX-3;tx++){
    let ok=true; for (let j=0;j<2 && ok;j++) for (let i=0;i<3;i++) if (dist[(ty+j)*TX+tx+i]!==0){ ok=false; break; }
    if (!ok) continue;
    const dd=(tx+1.5-TX/2)**2+(ty+1-TY/2)**2; if (dd<bd){ bd=dd; best=ty*TX+tx; }
  }
  if (best>=0){
    const bx=ox+(best%TX)*4, by=oy+((best/TX)|0)*4;
    R(bx,by+3,12,5,'#e6dabd'); R(bx,by+7,12,1,'#b9ab8c'); R(bx+3,by+3,1,5,'#5a3e28'); R(bx+8,by+3,1,5,'#5a3e28');
    R(bx-1,by+2,14,1,'#3b2a1e'); R(bx-1,by,14,2,n.roofD); R(bx,by-1,12,1,n.roof); R(bx+2,by-2,8,1,n.roofL);
    R(bx+4,by+4,4,4,'#3a2a1c'); R(bx+6,by+4,1,4,'#5a4030');
    R(bx+10,by-1,1,2,'#4a3a2a'); R(bx+11,by-2,2,2,n.roof);   // a pennant
    // crates and a barrel by the door
    R(bx-4,by+5,3,3,C.wood); R(bx-4,by+5,3,1,C.woodL); P(bx-3,by+6,C.woodD);
    R(bx+13,by+4,3,4,'#7a5634'); R(bx+13,by+5,3,1,'#4a3220'); R(bx+13,by+7,3,1,'#4a3220');
  }
  // a crane at the quay: a mast on the yard, a jib over the water
  for (let ty=0;ty<TY;ty++) for (let tx=0;tx<TX;tx++){
    if (dist[ty*TX+tx]!==0) continue;
    const e=dist[ty*TX+tx+1]===1 && tx+1<TX ? 0 : dist[(ty+1)*TX+tx]===1 && ty+1<TY ? 1 : -1;
    if (e<0 || (tx+ty)%6!==1) continue;
    const x=ox+tx*4, y=oy+ty*4;
    R(x+1,y-6,1,9,C.woodD); if (e===0){ R(x+1,y-6,7,1,C.wood); P(x+7,y-5,'#c9b48a'); R(x+7,y-4,1,3,'#c9b48a'); } else { R(x-5,y-6,7,1,C.wood); P(x-4,y-5,'#c9b48a'); R(x-4,y-4,1,3,'#c9b48a'); }
    break;
  }
}

/* ---------- the castle (2×2 plots) ----------
   Tier 1 a keep within a curtain wall; tier 2 a fortress, its corner towers taller and roofed,
   a turret rising from the keep; tier 3 a pale citadel trimmed in gold, a spire on the keep and
   banners on every tower. Damaged, it loses battlements and cracks; badly damaged, its roofs are
   broken, fires burn in it and rubble lies at its feet. */
function drawCastle(ox: number, oy: number, n: NationStyle, tier=1, worn=0){
  const pale=tier===3, st=pale ? '#d8d1c3' : C.st, sd=pale ? '#a39c8f' : C.stD, sl=pale ? '#f1ebdf' : C.stL, course=pale ? '#c4bdaf' : '#a7a194';
  const dk='#2e241c', gold='#e8c45a', lit='#ffd86b';
  R(ox+2,oy+30,28,1,SH);
  // curtain wall with battlements (a gilded string course on the citadel)
  const wallTop=tier===1 ? 18 : 17;
  R(ox+4,oy+wallTop,24,30-wallTop,st); R(ox+4,oy+28,24,2,sd); R(ox+4,oy+wallTop,24,1,sl);
  for (let x=5;x<27;x+=2) R(ox+x,oy+wallTop-2,1,2,st);
  for (let y=wallTop+3;y<28;y+=3) R(ox+6,oy+y,20,1,course);
  if (pale) R(ox+4,oy+wallTop+1,24,1,gold);
  // corner towers: pointed roofs; taller and crenellated for a fortress; flags on the citadel's
  const tTop=tier===1 ? 11 : 9;
  for (const tx of [0,25]){
    R(ox+tx,oy+tTop,7,30-tTop,st); R(ox+tx,oy+tTop,1,30-tTop,sl); R(ox+tx+6,oy+tTop,1,30-tTop,sd);
    R(ox+tx,oy+tTop-1,7,1,sd);
    if (tier===1){ R(ox+tx+1,oy+8,5,2,n.roofD); R(ox+tx+2,oy+6,3,2,n.roof); P(ox+tx+3,oy+5,n.roofL); P(ox+tx+3,oy+4,'#4a3a2a'); }
    else {
      R(ox+tx,oy+6,7,1,n.roofD); R(ox+tx+1,oy+4,5,2,n.roofD); R(ox+tx+2,oy+2,3,2,n.roof); P(ox+tx+3,oy+1,n.roofL); P(ox+tx+2,oy+3,n.roofL);
      for (const bx of [0,2,4,6]) P(ox+tx+bx,oy+tTop-2,st);
      if (pale){ R(ox+tx,oy+7,7,1,gold); P(ox+tx+3,oy,gold); }
    }
    R(ox+tx+3,oy+14,1,2,dk); R(ox+tx+3,oy+22,1,2,dk);
  }
  // the keep
  const kTop=tier===1 ? 6 : 8;
  R(ox+10,oy+kTop,12,22-kTop,sl); R(ox+10,oy+kTop,1,22-kTop,pale ? '#fbf8f1' : '#ece7dc'); R(ox+21,oy+kTop,1,22-kTop,sd);
  for (let y=kTop+4;y<22;y+=4) R(ox+11,oy+y,10,1,pale ? '#ddd6c8' : '#c8c2b6');
  R(ox+9,oy+kTop-1,14,1,sd);
  if (tier===1){
    R(ox+10,oy+3,12,2,n.roofD); R(ox+11,oy+2,10,1,n.roof); R(ox+12,oy+1,8,1,n.roof); R(ox+13,oy,6,1,n.roofL);
    for (const [x,y] of [[13,8],[18,8],[13,13],[18,13]]){ R(ox+x,oy+y,2,3,lit); P(ox+x,oy+y,'#fff1b0'); }
  } else {
    for (let x=9;x<23;x+=2) P(ox+x,oy+kTop-2,sl);                         // the keep's battlements
    // a turret rising from the keep, roofed (a spire on the citadel)
    R(ox+13,oy+3,6,kTop-3,sl); R(ox+18,oy+3,1,kTop-3,sd); R(ox+15,oy+4,2,2,lit);
    R(ox+12,oy+2,8,1,n.roofD); R(ox+13,oy+1,6,1,n.roof); R(ox+14,oy,4,1,n.roofL);
    if (pale){ R(ox+12,oy+3,8,1,gold); P(ox+15,oy,gold); P(ox+16,oy,gold); }
    for (const [x,y] of [[12,10],[18,10],[12,15],[18,15]]){ R(ox+x,oy+y,2,3,lit); P(ox+x,oy+y,'#fff1b0'); }
    if (pale) for (const [x,y] of [[15,11],[15,16]]){ R(ox+x,oy+y,2,2,lit); }
  }
  // gate
  R(ox+13,oy+22,6,8,dk); R(ox+14,oy+21,4,1,dk);
  for (let x=14;x<18;x+=2) R(ox+x,oy+22,1,7,tier===1 ? '#5a4a3a' : '#6a5a42');
  R(ox+13,oy+25,6,1,'#5a4a3a');
  if (tier>=2){ R(ox+12,oy+21,1,9,sd); R(ox+19,oy+21,1,9,sd); }
  if (pale) R(ox+13,oy+20,6,1,gold);
  // hanging banners
  const bh=tier===1 ? 5 : 7;
  for (const bx of [7,23]){ R(ox+bx,oy+19,2,bh,n.roof); P(ox+bx,oy+19+bh,n.roofD); P(ox+bx+1,oy+19+bh,n.roofD); P(ox+bx,oy+19,n.roofL); if (pale) R(ox+bx,oy+18,2,1,gold); }
  if (worn===1) batter(ox,oy,CASTLE_SCARS[tier][0],[[19,12],[6,22]],[[24,21,2,2]]);
  if (worn===2){
    batter(ox,oy,CASTLE_SCARS[tier][1],[[12,12],[20,18],[5,22],[24,24],[15,7]],[[24,20,3,3],[5,23,2,3],[19,13,2,2]]);
    G.clearRect(ox+25,oy+1,4,4); G.clearRect(ox+20,oy+kTop-2,3,2);   // a tower's roof and part of the keep's top gone
    for (const [x,y] of [[11,8],[26,11],[3,20],[20,kTop]]){ P(ox+x,oy+y,'#ff9a3c'); P(ox+x,oy+y-1,'#ffd27a'); P(ox+x+1,oy+y,'#e0602a'); P(ox+x,oy+y-2,'#fff0a0'); }   // fires burning in the breaches
  }
}
// damaged and badly damaged, by tier: [pixels knocked out], [cracks], [rubble]
const CASTLE_SCARS: number[][][][][] = [[],
  [ [[[6,16],[9,16],[25,16],[27,11],[16,1]], [[14,9],[15,10],[14,11],[15,12],[7,20],[8,21],[7,22]], [[1,30],[29,30]]],
    [[[6,16],[9,16],[13,16],[21,16],[25,16],[27,11],[1,8],[2,9],[3,10],[16,0],[17,1],[18,2],[19,3],[20,3]], [[14,9],[15,10],[14,11],[15,12],[14,13],[7,20],[8,21],[7,22],[8,23],[24,21],[23,22],[24,23],[19,14],[20,15]], [[1,30],[3,29],[28,30],[29,29],[10,30],[21,30]]] ],
  [ [[[5,15],[9,15],[27,7],[16,0],[1,7]], [[13,11],[14,12],[13,13],[7,19],[8,20],[7,21]], [[1,30],[29,30]]],
    [[[5,15],[9,15],[13,15],[21,15],[25,15],[27,7],[29,4],[28,5],[1,7],[2,6],[16,0],[17,0],[18,1],[19,2],[13,3]], [[13,11],[14,12],[13,13],[14,14],[7,19],[8,20],[7,21],[8,22],[24,20],[23,21],[24,22],[19,16],[20,17]], [[1,30],[3,29],[28,30],[29,29],[10,30],[21,30]]] ],
  [ [[[5,15],[9,15],[27,7],[15,0],[1,7]], [[13,11],[14,12],[13,13],[7,19],[8,20],[7,21]], [[1,30],[29,30]]],
    [[[5,15],[9,15],[13,15],[21,15],[25,15],[27,7],[29,4],[28,5],[1,7],[2,6],[15,0],[16,0],[18,1],[19,2],[13,3],[12,2]], [[13,11],[14,12],[13,13],[14,14],[7,19],[8,20],[7,21],[8,22],[24,20],[23,21],[24,22],[19,16],[20,17]], [[1,30],[3,29],[28,30],[29,29],[10,30],[21,30]]] ],
];

/* ---------- ruins ---------- */
function drawRuins(ox: number, oy: number, v: number){
  const cols=['#3b3430','#57504a','#7b746c','#2a2422','#4a3a2c'];
  let h=(v*97+13+ox*7+oy*13)>>>0;
  const rnd=()=>{ h=(Math.imul(h,1103515245)+12345)>>>0; return h>>>8; };
  R(ox+2,oy+13,12,2,'rgba(40,34,30,.35)');                         // ash
  for (let k=0;k<9;k++){ const x=2+rnd()%11, y=5+rnd()%9, c=cols[rnd()%5]; R(ox+x,oy+y,1+rnd()%2,1+rnd()%2,c); }
  for (let k=0;k<2;k++){ const x=3+rnd()%8, y=6+rnd()%5; for (let i=0;i<4;i++) P(ox+x+i,oy+y+(i>>1),'#2a1e16'); }   // charred beams
}

/** The culture kingdom o builds in (its look only: core/cultures.ts). */
export const styleAt = (o: number) => W.nations[o]?.style ?? 'west';

/** Redraws whatever stands on building plot q. */
export function drawPlot(q: number){
  if (flushing){ if (DRAWN.has(q)) return; DRAWN.add(q); }   // (drawn already in this flush, from the same state)
  if (!only) ovPlot(q);   // (the overview shows towns too)
  const ox=(q%PW)*PS, oy=((q/PW)|0)*PS, ty=pType[q];
  if (ty===B_CPART){ const m=pMain[q]; if (pType[m]===B_CASTLE){ drawPlot(m); return; } }
  if (ty===B_WORKS){ const m=pMain[q]; if (m!==q){ if (!only) drawPlot(m); return; } stamp(ox,oy,2*PS,2*PS,()=>drawWorks(0,0,RG.res[region[pCenter[q]]])); return; }   // (a tile being painted draws it from its main plot, which its loop takes in)
  if (ty===B_PART){ const m=pMain[q]; if (BIG[pType[m]] || pType[m]===B_NAVAL || pType[m]===B_SMITHY){ drawPlot(m); return; } clearAt(ox,oy,PS,PS); return; }
  const n=styleOf(pOwner[q]);
  if (ty===B_NAVAL){ const [w,h]=dims(q); stamp(ox,oy,w*PS,h*PS,()=>drawNaval(0,0,n,w,h,q)); return; }
  if (BIG[ty]){ const [w,h]=dims(q); stamp(ox,oy,w*PS,h*PS,()=>drawBig(0,0,ty,n,w,h)); return; }
  if (ty===B_SMITHY){ const [w,h]=dims(q); stamp(ox,oy,w*PS,h*PS,()=>drawSmithyBig(0,0,n,w,h)); return; }
  if (ty===B_CASTLE){
    // each country builds its capital in its own tradition (render/capitals.ts); the West, a keep
    const t=castleTier(pOwner[q]), w=wear(q), code=W.nations[pOwner[q]]?.code ?? '', st=styleAt(pOwner[q]);
    if (st==='west') stamp(ox,oy,2*PS,2*PS,()=>drawCastle(0,0,n,t,w));
    else stamp(ox,oy,2*PS,2*PS,()=>{ drawCapital(G,0,0,n,code,t,st); wearCapital(G,0,0,w,q+t*7); });
    return;
  }
  const v=pVar[q]%3;
  if (ty===B_HOUSE){ const t=pTier[q], st=styleAt(pOwner[q]); stamp(ox,oy,PS,PS,()=>{ drawHouse(0,0,n,pVar[q],!!pAband[q],t,st); }); }   // (since v157 no village drawn between homes)
  else if (ty===B_SITE) stamp(ox,oy,PS,PS,()=>drawSite(0,0,n));
  else if (ty===B_FARM){ const m=joins(q); stamp(ox,oy,PS,PS,()=>drawFarm(0,0,n,pOwner[q]%3,m)); }   // one crop per kingdom, so joined fields match
  else if (ty===B_TOWER){ const m=joins(q), t=towerTier(q), w=wear(q); stamp(ox,oy,PS,PS,()=>drawTower(0,0,n,m,t,w)); }
  else if (ty===B_BARRACKS){ const m=joins(q), a=!!pArch[q], el=pElite[q]; stamp(ox,oy,PS,PS,()=>{ drawBarracks(0,0,n,m,a); if (el) drawEliteMark(0,0,el); }); }
  else if (ty===B_MINE) stamp(ox,oy,PS,PS,()=>drawMine(0,0,n));
  else if (ty===B_RUINS) stamp(ox,oy,PS,PS,()=>drawRuins(0,0,pVar[q]));
  else if (ty===B_CPART){ /* part of a burned castle still standing: leave */ }
  else clearAt(ox,oy,PS,PS);
}

/** Redraws plot q and any neighbours whose joins it may have changed: modular buildings, and the homes whose village it borders. */
export function drawPlotAndNeighbours(q: number){
  drawPlot(q);
  const x=q%PW;
  let k=q-PW; if (k>=0 && k<NP && MODULAR.includes(pType[k])) drawPlot(k);
  k=x<PW-1 ? q+1 : -1; if (k>=0 && k<NP && MODULAR.includes(pType[k])) drawPlot(k);
  k=q+PW; if (k>=0 && k<NP && MODULAR.includes(pType[k])) drawPlot(k);
  k=x>0 ? q-1 : -1; if (k>=0 && k<NP && MODULAR.includes(pType[k])) drawPlot(k);
}
/* ---------- redraws put off to the frame (since v187) ----------
   A building that changes is redrawn with its neighbours. Inside the tick that was done at once for every plot changed: a gatherer's 4×4
   joining up redrew its whole picture for each of its sixteen plots, and each plot's neighbours too. Now each plot is marked, once however
   often, and drawn when the frame is (flushPlots), each building at most once a flush (the state does not change within one), within a
   budget: what is left over is drawn in the next frame. The same pictures, from the same state. */
let pqMark=new Uint8Array(0), pqRing=new Int32Array(0), pqN=0, pqHead=0, flushing=false;
const DRAWN=new StampSet();
/** Plot q and its neighbours to be redrawn with the next frame. */
export function queuePlot(q: number){
  if (pqMark.length!==NP){ pqMark=new Uint8Array(NP); pqRing=new Int32Array(NP); pqN=0; pqHead=0; }
  if (!pqMark[q]){ pqMark[q]=1; let i=pqHead+pqN; if (i>=NP) i-=NP; pqRing[i]=q; pqN++; }
}
/** Redraws the plots marked, those marked first first, for some `ms` milliseconds at most (8 plots at least); the rest wait for the next frame. */
export function flushPlots(ms: number){
  if (!pqN) return;
  if (pqMark.length!==NP){ pqMark=new Uint8Array(NP); pqRing=new Int32Array(NP); pqN=0; pqHead=0; return; }
  const t0=performance.now(); let k=0;
  DRAWN.clear(); flushing=true;
  try {
    while (pqN>0){
      const q=pqRing[pqHead]; if (++pqHead>=NP) pqHead=0; pqN--;
      pqMark[q]=0; drawPlotAndNeighbours(q);
      if ((++k&7)===0 && performance.now()-t0>ms) break;
    }
  } finally { flushing=false; }
}

/** Draws a building's sprite into an icon (one plot is 16×16, unjoined) in the given kingdom colours. */
export function drawIcon(ctx: CanvasRenderingContext2D, type: number, n: NationStyle, orient=0, style='west'){
  const prev=G; G=ctx; ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  if (type===B_FARM) drawFarm(0,0,n,1,0); else if (type===B_BARRACKS) drawBarracks(0,0,n,0); else if (type===B_ARCHERY) drawBarracks(0,0,n,0,true);
  else if (type===B_TOWER) drawTower(0,0,n,0);
  else if (type===B_HOUSE) drawHouse(0,0,n,0,false,1,style);
  else if (type===B_SMITHY) drawSmithy(0,0,n);
  else if (type===B_NAVAL) drawNaval(0,0,n,orient ? 2 : 4,orient ? 4 : 2,-1);
  else if (BIG[type]){ drawBig(0,0,type,n); drawWorking(ctx,type,0,0,0.99,0); }
  outline(ctx,0,0,ctx.canvas.width,ctx.canvas.height,EDGE);
  G=prev;
}

/* ---------- production buildings: a static base here plus live work drawn each frame ----------
   Sawmills (plantations), quarries and copper mines are 2×2 plots (tier 1), 4×2 (tier 2: two side by side) or 4×4 (tier 3: four in a
   square), each size drawn in its own detail; the builders guild, the hospital and the coin minter are 2×1. A region's works (its own
   sawmill, quarry or copper mine round its flag: nobody's, working for whoever holds the region) are drawn apart (drawWorks), older
   and weathered, in stone and grey slate rather than a kingdom's colours. */
export const BIG: Record<number, [number, number]> = { [B_EMBASSY]: [2,1], [B_PLANTATION]: [2,2], [B_QUARRY]: [2,2], [B_COPPERMINE]: [2,2], [B_GUILD]: [2,1], [B_HOSPITAL]: [2,1], [B_MINTER]: [2,1], [B_RESEARCH]: [2,1] };
/** A cheap fixed 0..1 scatter from two numbers, so the dirt of a yard is speckled the same way every time. */
const speck = (a: number, b: number) => { let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+1013904223)|0; h=Math.imul(h^(h>>>15),2246822519); h=Math.imul(h^(h>>>13),3266489917); h^=h>>>16; return (h>>>0)/4294967296; };

/* the pieces they are built of */
/** Trodden ground w×h, speckled lighter and darker. */
function ground(x: number, y: number, w: number, h: number, base: string, light: string, dark: string, seed: number){
  R(x,y,w,h,base);
  for (let i=0;i<w*h/6;i++) P(x+((speck(i,seed+1)*w)|0),y+((speck(i,seed+2)*h)|0),speck(i,seed)<0.65 ? light : dark);
}
/** Tufts of grass round the edges of a yard. */
function tufts(x: number, y: number, w: number, h: number, seed: number, k: number){
  for (let i=0;i<k;i++){
    const e=(speck(i,seed)*4)|0, f=speck(i,seed+1);
    const tx=e===1 ? w-3 : e===3 ? 0 : (f*(w-3))|0, ty=e===0 ? 0 : e===2 ? h-2 : (f*(h-2))|0;
    P(x+tx,y+ty+1,'#4f7a32'); P(x+tx+1,y+ty,'#7fb34c'); P(x+tx+2,y+ty+1,'#5f8a3a');
  }
}
/** A log's sawn end, 4×4. */
function logEnd(x: number, y: number){ R(x+1,y,2,4,'#6e4a2c'); R(x,y+1,4,2,'#6e4a2c'); R(x+1,y+1,2,2,'#d9b27a'); P(x+1,y+1,'#ecd2a0'); }
/** A pile of logs seen end on: n along the bottom (its top at y), one fewer in each row above. */
function logPile(x: number, y: number, n: number){ for (let r=0;r<n;r++) for (let i=0;i<n-r;i++) logEnd(x+i*4+r*2,y-r*3); }
/** A log lying along, len long, its sawn end to the right. */
function logLong(x: number, y: number, len: number){
  R(x,y,len,3,'#8a5a32'); R(x,y,len,1,'#a8784a'); R(x,y+2,len,1,'#5e3e24'); R(x+len-1,y,1,3,'#d9b27a');
  for (let i=3;i<len-2;i+=5) P(x+i,y+1,'#6c4a2c');
}
/** A log on two trestles. */
function trestle(x: number, y: number, len: number){
  for (const lx of [x+2,x+len-3]){ R(lx,y+3,1,2,C.woodD); P(lx-1,y+4,C.woodD); P(lx+1,y+4,C.woodD); }
  logLong(x,y,len);
}
/** A stack of sawn planks, w×h, seen from the front. */
function planks(x: number, y: number, w: number, h: number){
  R(x,y,w,h,'#d0a670'); for (let j=0;j<h;j+=2) R(x,y+j,w,1,'#ecd2a0');
  R(x,y+h-1,w,1,'#a8824e'); R(x+w-1,y,1,h,'#b08850'); P(x+2,y+1,'#c49a62'); P(x+w-4,y+h-2,'#c49a62');
}
/** A cut block of stone. */
function block(x: number, y: number, w: number, h: number){ R(x,y,w,h,'#bdb6aa'); R(x,y,w,1,'#dcd6ca'); R(x+w-1,y,1,h,'#8d867b'); R(x,y+h-1,w,1,'#9a9387'); }
/** A heap of copper ore: rust-red and green stone. */
function oreHeap(x: number, y: number, w: number){
  R(x+2,y,w-4,1,'#b8642e'); R(x+1,y+1,w-2,1,'#d07a3a'); R(x,y+2,w,3,'#a0562a'); R(x,y+4,w,1,'#7e4422');
  for (let i=0;i<w;i+=3){ P(x+i,y+2+(i%2),'#f2a35e'); P(x+i+1,y+3,'#5aa37e'); }
}
/** A hand cart, 8 wide, with what it carries on top (logs, stone or ore). */
function cart(x: number, y: number, load: 'logs' | 'stone' | 'ore'){
  if (load==='logs'){ logLong(x,y-2,8); logLong(x+1,y-4,6); }
  else if (load==='stone'){ block(x+1,y-3,3,3); block(x+4,y-3,3,3); block(x+2,y-5,4,2); }
  else { R(x+1,y-2,6,2,'#a0562a'); P(x+2,y-2,'#f2a35e'); P(x+5,y-2,'#5aa37e'); R(x+3,y-3,2,1,'#d07a3a'); }
  R(x,y,8,3,C.wood); R(x,y,8,1,C.woodL); R(x+8,y+1,3,1,C.woodD);
  R(x+1,y+3,2,2,'#3b2a1e'); R(x+5,y+3,2,2,'#3b2a1e');
}
/** The kingdom's marker post: a little pennant in its colour. */
function post(x: number, y: number, n: NationStyle){ R(x,y,1,6,C.woodD); R(x+1,y,3,2,n.roof); P(x+1,y+2,n.roofD); }
/** A shed of the kingdom's: a shingled roof in its colours over a plank wall, open at the front at each door [from x, wide]. */
function shed(x: number, y: number, w: number, h: number, n: NationStyle, doors: [number, number][]){
  R(x,y+4,w,h-4,'#8a5a32'); for (let i=x+2;i<x+w-1;i+=3) R(i,y+4,1,h-4,'#7a4e2c');
  R(x,y+4,1,h-4,C.woodD); R(x+w-1,y+4,1,h-4,C.woodD);
  for (const [d,dw] of doors){ R(x+d,y+6,dw,h-6,'#2a1a10'); R(x+d-1,y+6,1,h-6,C.woodD); R(x+d+dw,y+6,1,h-6,C.woodD); }
  R(x-1,y,w+2,5,n.roof); R(x-1,y,w+2,1,n.roofL); R(x-1,y+4,w+2,1,n.roofD);
  for (let j=1;j<4;j+=2) for (let i=x+(j&2 ? 1 : 3);i<x+w;i+=4) P(i,y+j,n.roofD);   // shingles
  R(x,y+5,w,1,'rgba(20,12,6,.45)');   // the eave's shadow
}
/** A circular saw blade, its hub at (x,y). */
function sawBlade(x: number, y: number){ R(x-2,y-1,5,3,'#bfc6cc'); R(x-1,y-2,3,5,'#bfc6cc'); P(x,y,'#4a4a4a'); P(x-2,y-1,'#8a9399'); P(x+2,y+1,'#8a9399'); }
/** A stepped pit cut into the ground (levels deep), each step's wall the darker band at its top, rubble on the steps. */
function pit(x: number, y: number, w: number, h: number, levels: number, seed: number){
  const top=['#b3ac9f','#9d968a','#878075','#6f695f','#57524a'], face=['#8a8378','#767066','#625c53','#4c4841','#3a3732'];
  for (let i=0;i<levels;i++){
    const x0=x+i*3, y0=y+i*3, w0=w-i*6, h0=h-i*6; if (w0<4 || h0<4) break;
    R(x0,y0,w0,h0,top[i]);
    if (i>0){ R(x0,y0,w0,2,face[i]); R(x0,y0+2,1,h0-2,face[i]); R(x0+w0-1,y0+2,1,h0-2,face[i]); R(x0,y0-1,w0,1,'#c4beb4'); for (const [cx,cy] of [[x0,y0],[x0+w0-1,y0],[x0,y0+h0-1],[x0+w0-1,y0+h0-1]]) P(cx,cy,top[i-1]); }
    for (let k=0;k<w0*h0/40;k++){ const px=x0+1+((speck(k,seed+i)*(w0-2))|0), py=y0+3+((speck(k,seed+i+9)*Math.max(1,h0-4))|0); P(px,py,speck(k,seed)<0.5 ? '#c4beb4' : face[i]); }
  }
  R(x,y+h,w,1,SH);
}
/** The pulley frame over a pit: posts at x1 and x2 from y down to y+ph, the beam across the top and the wheel in its middle. */
function pulley(x1: number, x2: number, y: number, ph: number){
  R(x1,y,2,ph,C.woodD); R(x2,y,2,ph,C.woodD); R(x1-1,y+ph-1,4,1,C.woodD); R(x2-1,y+ph-1,4,1,C.woodD);
  R(x1,y,x2-x1+2,2,C.wood); R(x1,y,x2-x1+2,1,C.woodL);
  const m=(x1+x2+2)>>1; R(m-1,y+2,3,3,'#3b2a1e'); P(m,y+3,C.woodL);
}
/** A rocky hill, round at the top and lit from the upper left, with copper (rust and green) in its veins. */
function mound(x: number, y: number, w: number, h: number, seed: number){
  for (let j=0;j<h;j++){
    const t=j/h, ins=Math.round(Math.pow(Math.max(0,1-t*2.4),0.8)*w*0.32);
    R(x+ins,y+j,w-2*ins,1,j<2 ? '#a49d90' : '#8d867b');
    P(x+ins,y+j,'#b3ac9f'); R(x+w-ins-2,y+j,2,1,'#6f695f');
  }
  for (let k=0;k<w*h/14;k++){
    const px=x+((speck(k,seed)*w)|0), py=y+3+((speck(k,seed+1)*(h-4))|0), s=speck(k,seed+2);
    if (s<0.15) R(px,py,2,1,'#c8743a'); else if (s<0.27) P(px,py,'#5aa37e'); else if (s<0.6) P(px,py,'#a49d90'); else P(px,py,'#76705f');
  }
}
/** A timbered entrance into a hill: dark inside, posts each side and a lintel over it. */
function adit(x: number, y: number, w: number, h: number){
  R(x,y,w,h,'#1c1410'); R(x-2,y,2,h,C.woodD); R(x+w,y,2,h,C.woodD); R(x-2,y-2,w+4,2,C.wood); R(x-2,y-2,w+4,1,C.woodL);
}
/** Mine rails: down from (x,y0) to y1 (two rails 4 apart), then along to x1 at y1 if given. */
function rails(x: number, y0: number, y1: number, x1=x){
  if (y1>y0){ for (let y=y0;y<=y1;y+=3) R(x-1,y,6,1,C.woodD); R(x,y0,1,y1-y0+1,'#5a5048'); R(x+3,y0,1,Math.max(1,y1-y0-2),'#5a5048'); }
  if (x1!==x){ const a=Math.min(x,x1), b=Math.max(x,x1); for (let i=a;i<=b;i+=3) R(i,y1-1,1,5,C.woodD); R(a,y1,b-a+4,1,'#5a5048'); R(a+3,y1+3,b-a+1,1,'#5a5048'); }
}
/** A stone smelting furnace with its chimney: the body from (x,y), w wide and h high. */
function smelter(x: number, y: number, w: number, h: number){
  R(x,y,w,h,C.stD); R(x,y,w,1,C.stL); R(x+w-1,y,1,h,C.stS);
  for (let j=2;j<h;j+=3) for (let i=(j&1)*2;i<w-1;i+=4) R(x+i,y+j,3,1,'#9c968a');
  const mx=x+(w>>1)-2; R(mx,y+h-5,4,4,'#2a1a10'); R(mx-1,y+h-6,6,1,C.stS);   // the mouth
  R(x+w-5,y-7,3,8,C.stS); R(x+w-5,y-7,3,1,'#4a4740'); R(x+w-6,y-7,1,8,C.stD);   // the chimney
}

/* where the moving parts are, for each size (the static drawing and the live one share them) */
// (the layouts made once, read only: since v187 they were made anew for every works drawn, every frame)
const SAW_SMALL = { saws: [[13,10]], trees: [[26,16],[28,24]] }, SAW_WIDE = { saws: [[25,10]], trees: [[44,13],[52,12],[60,14],[48,25],[57,27]] },
  SAW_LARGE = { saws: [[27,11],[11,11]], trees: [[47,14],[56,12],[52,27],[60,25],[46,40],[56,41],[50,55],[59,57]] };
const sawLayout = (w: number, h: number) => w===2 ? SAW_SMALL : h===2 ? SAW_WIDE : SAW_LARGE;
/** A quarry's ropes: [x, the top (under its wheel), the lowest the block goes]. */
const QUARRY_SMALL = [[15,8,17]], QUARRY_WIDE = [[21,7,17]], QUARRY_LARGE = [[23,8,40],[35,35,50]];
const quarryLayout = (w: number, h: number) => w===2 ? QUARRY_SMALL : h===2 ? QUARRY_WIDE : QUARRY_LARGE;
type MineLay = { adits: number[][]; track: number[][]; smelt: null | [number, number, number, number]; wheel: null | [number, number]; cart: number[][] };
/** (cart: the cart's way, out of the first shaft and along the track: made once with the layout, since v187 every frame) */
const mineLay = (adits: number[][], track: number[][], smelt: null | [number, number, number, number], wheel: null | [number, number], H: number): MineLay => {
  const [ax,ay,aw,ah]=adits[0], cart=[[ax+aw/2,ay+ah-2],...track.slice(1).map(([x,y]) => [x,y])];
  if (cart.length<2) cart.push([ax+aw/2,H-2]);
  return { adits, track, smelt, wheel, cart };
};
const MINE_SMALL = mineLay([[12,12,7,8]], [[15,20],[15,30]], null, null, 16), MINE_WIDE = mineLay([[10,12,7,8],[30,12,7,8]], [[13,20],[13,27],[46,27]], [48,12,14,17], null, 32),
  MINE_LARGE = mineLay([[24,22,7,8],[44,22,7,8]], [[27,30],[27,50],[44,50]], [46,36,16,24], [10,34], 64);
const mineLayout = (w: number, h: number) => w===2 ? MINE_SMALL : h===2 ? MINE_WIDE : MINE_LARGE;

function drawSawmill(ox: number, oy: number, n: NationStyle, W: number, H: number){
  ground(ox,oy,W,H,'#8a6f45','#9b8052','#78603c',3); tufts(ox,oy,W,H,7,(W*H/80)|0);
  const L=sawLayout(W/16,H/16);
  if (W===32){
    shed(ox+2,oy+1,19,13,n,[[9,8]]);
    trestle(ox+2,oy+16,14); logPile(ox+2,oy+27,4);
    planks(ox+18,oy+25,9,4); R(ox+19,oy+20,4,2,'#9a6e42'); R(ox+19,oy+20,4,1,'#d9b27a');   // planks, a stump
    post(ox+24,oy+1,n);
  } else if (H===32){
    shed(ox+2,oy+1,34,13,n,[[5,8],[19,9]]); logEnd(ox+8,oy+9);
    trestle(ox+2,oy+16,22); logPile(ox+2,oy+27,3); logPile(ox+15,oy+27,3);
    cart(ox+28,oy+17,'logs'); planks(ox+28,oy+25,10,4); planks(ox+29,oy+23,8,2);
    post(ox+38,oy+1,n);
  } else {
    shed(ox+2,oy+1,38,15,n,[[5,9],[21,10]]);
    trestle(ox+2,oy+19,26);
    // the open drying shed for planks: a roof on four posts
    for (const px of [3,10,17,23]) R(ox+px,oy+30,1,9,C.woodD);
    R(ox+1,oy+26,25,4,n.roof); R(ox+1,oy+26,25,1,n.roofL); R(ox+1,oy+29,25,1,n.roofD);
    planks(ox+4,oy+33,18,6);
    logPile(ox+2,oy+59,5); logPile(ox+24,oy+59,3);
    cart(ox+30,oy+26,'logs'); planks(ox+28,oy+36,12,6); planks(ox+29,oy+44,10,4);
    post(ox+41,oy+20,n);
  }
  for (const [x,y] of L.saws) sawBlade(ox+x,oy+y);
  for (const [x,y] of L.trees){ R(ox+x-1,oy+y,3,1,'#6e5a36'); P(ox+x,oy+y+1,'#5e4a2c'); }   // the patch each tree grows from
}
function drawQuarry(ox: number, oy: number, n: NationStyle, W: number, H: number){
  ground(ox,oy,W,H,'#a39a86','#b3ab98','#8c846f',11); tufts(ox,oy,W,H,13,(W*H/120)|0);
  if (W===32){
    pit(ox+2,oy+8,28,22,4,5); pulley(ox+6,ox+23,oy+3,16);
    block(ox+1,oy+3,5,4); block(ox+2,oy+1,3,2); post(ox+27,oy+1,n);
    block(ox+9,oy+22,3,2); block(ox+19,oy+19,2,2);
  } else if (H===32){
    pit(ox+2,oy+7,40,23,4,5); pulley(ox+8,ox+33,oy+2,17);
    shed(ox+46,oy+1,16,11,n,[[9,5]]);
    block(ox+46,oy+16,6,4); block(ox+53,oy+16,6,4); block(ox+49,oy+13,6,3); block(ox+45,oy+23,5,4);
    cart(ox+52,oy+25,'stone'); post(ox+43,oy+1,n);
    block(ox+12,oy+22,3,2); block(ox+28,oy+20,2,2);
  } else {
    pit(ox+2,oy+8,44,54,5,5); pulley(ox+9,ox+36,oy+3,22);
    R(ox+33,oy+33,10,2,C.wood); R(ox+33,oy+33,10,1,C.woodL); R(ox+41,oy+33,2,10,C.woodD);   // a second hoist's arm, over the lower steps
    shed(ox+48,oy+1,15,12,n,[[8,5]]);
    block(ox+48,oy+17,6,4); block(ox+55,oy+17,6,4); block(ox+51,oy+14,6,3); block(ox+48,oy+25,6,4); block(ox+55,oy+25,6,4);
    block(ox+49,oy+33,5,4); block(ox+56,oy+33,5,4);
    cart(ox+50,oy+46,'stone'); cart(ox+52,oy+56,'stone'); post(ox+60,oy+40,n);
    block(ox+14,oy+44,3,2); block(ox+30,oy+26,2,2); block(ox+20,oy+50,2,2);
  }
}
function drawCopperMine(ox: number, oy: number, n: NationStyle, W: number, H: number){
  ground(ox,oy,W,H,'#8f8676','#a0978a','#7a7264',17); tufts(ox,oy,W,H,19,(W*H/120)|0);
  const L=mineLayout(W/16,H/16);
  if (W===32){ mound(ox+1,oy+1,30,20,3); oreHeap(ox+2,oy+25,10); post(ox+27,oy+22,n); R(ox+22,oy+26,4,3,C.wood); R(ox+22,oy+26,4,1,C.woodL); }
  else if (H===32){ mound(ox+1,oy+1,44,20,3); oreHeap(ox+2,oy+22,8); oreHeap(ox+17,oy+21,8); post(ox+38,oy+20,n); }
  else {
    mound(ox+1,oy+1,62,30,3);
    shed(ox+2,oy+53,17,10,n,[[11,5]]); oreHeap(ox+33,oy+38,9); oreHeap(ox+30,oy+55,10); post(ox+42,oy+55,n);
    // the headframe over a shaft: two legs, the wheel at the top
    const [hx,hy]=L.wheel!; R(ox+hx-5,oy+hy+4,2,12,C.woodD); R(ox+hx+4,oy+hy+4,2,12,C.woodD); R(ox+hx-4,oy+hy+9,9,1,C.wood);
    R(ox+hx-3,oy+hy+15,8,3,'#1c1410'); R(ox+hx-4,oy+hy+18,10,1,C.woodD);
    R(ox+hx-3,oy+hy-3,7,7,'#3b2a1e'); R(ox+hx-2,oy+hy-2,5,5,'#5c432c'); P(ox+hx,oy+hy,'#c2915c');
  }
  for (const [x,y,w,h] of L.adits) adit(ox+x,oy+y,w,h);
  const T=L.track; for (let i=0;i+1<T.length;i++){ const [x0,y0]=T[i], [x1,y1]=T[i+1]; if (x0===x1) rails(ox+x0-2,oy+y0,oy+y1); else rails(ox+x0-2,oy+y0,oy+y0,ox+x1-2); }
  if (W>32){ const [x,y,,h]=L.adits[1]; rails(ox+x+1,oy+y+h,oy+(H===32 ? T[1][1] : 34)); }
  if (L.smelt){ const [x,y,w,h]=L.smelt; smelter(ox+x,oy+y,w,h); }
  R(ox,oy+H-1,W,1,SH);
}
function drawBig(ox: number, oy: number, type: number, n: NationStyle, w=BIG[type][0], h=BIG[type][1]){
  if (type===B_GUILD){ drawGuild(ox,oy,n); return; }
  if (type===B_HOSPITAL){ drawHospital(ox,oy,n); return; }
  if (type===B_MINTER){ drawMinter(ox,oy,n); return; }
  if (type===B_EMBASSY){ drawEmbassyBig(ox,oy,n); return; }
  if (type===B_RESEARCH){ drawAcademy(ox,oy,n); return; }
  if (type===B_PLANTATION) drawSawmill(ox,oy,n,w*16,h*16);
  else if (type===B_QUARRY) drawQuarry(ox,oy,n,w*16,h*16);
  else if (type===B_COPPERMINE) drawCopperMine(ox,oy,n,w*16,h*16);
}
/** A sapling at the foot (x,y) growing to a full tree over the 30-second cycle (k from 0 to 1). */
function growTree(x: number, y: number, k: number){
  if (k<0.2){ P(x,y,'#7fb34c'); P(x,y-1,'#b2d86c'); }
  else if (k<0.45){ R(x,y-2,1,3,'#6e4b2c'); R(x-1,y-3,3,1,'#7fb34c'); P(x+1,y-2,'#4f8a37'); P(x,y-4,'#b2d86c'); }
  else if (k<0.75){ R(x,y-3,1,4,'#6b4a2c'); R(x-2,y-6,5,3,'#4f8a37'); R(x-1,y-7,3,1,'#7fb34c'); P(x-2,y-6,'#7fb34c'); P(x+2,y-4,'#2e5b2a'); }
  else { R(x,y-3,1,4,'#6b4a2c'); R(x-3,y-8,7,5,'#4f8a37'); R(x-2,y-9,5,1,'#7fb34c'); R(x-3,y-8,2,2,'#7fb34c'); P(x-1,y-9,'#b2d86c'); R(x+2,y-6,2,3,'#2e5b2a'); R(x-2,y-4,5,1,'#2e5b2a'); }
}
/** Where along a path of points a thing a fraction f of the way stands, into AT (along's arithmetic, step for step: since v187 no list of
    lengths, nor a pair, made for it every frame). */
const AT=[0,0];
const hyp=(x: number, y: number) => Math.sqrt(x*x+y*y);   // (Math.hypot makes a list for its arguments every call)
function alongInto(pts: number[][], f: number){
  let len=0; for (let i=0;i+1<pts.length;i++) len+=hyp(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);
  let d=f*len; const last=pts.length-2;
  for (let i=0;i<=last;i++){
    const seg=hyp(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);
    if (d<=seg || i===last){ const t=seg ? Math.min(1,d/seg) : 0; AT[0]=pts[i][0]+(pts[i+1][0]-pts[i][0])*t; AT[1]=pts[i][1]+(pts[i+1][1]-pts[i][1])*t; return; }
    d-=seg;
  }
  AT[0]=pts[0][0]; AT[1]=pts[0][1];
}
function along(pts: number[][], f: number): [number, number] {
  let len=0; const seg: number[]=[]; for (let i=0;i+1<pts.length;i++){ const d=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]); seg.push(d); len+=d; }
  let d=f*len; for (let i=0;i<seg.length;i++){ if (d<=seg[i] || i===seg.length-1){ const t=seg[i] ? Math.min(1,d/seg[i]) : 0; return [pts[i][0]+(pts[i+1][0]-pts[i][0])*t, pts[i][1]+(pts[i+1][1]-pts[i][1])*t]; } d-=seg[i]; }
  return [pts[0][0],pts[0][1]];
}
/** A mine cart on the rails, full of ore or empty. */
function mineCart(x: number, y: number, full: boolean){
  R(x-3,y-3,7,4,'#5a5048'); R(x-3,y-3,7,1,'#7a7064'); R(x-2,y+1,2,1,'#2a2420'); R(x+1,y+1,2,1,'#2a2420');
  if (full){ R(x-2,y-4,5,1,'#d07a3a'); P(x-1,y-5,'#f2a35e'); P(x+1,y-4,'#5aa37e'); }
}
/** Smoke rising from a chimney's top at (x,y). */
function smoke(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, c='#d8d2c8'){
  for (let i=0;i<3;i++){ const t=((now/1400+i/3)%1); ctx.globalAlpha=0.45*(1-t); R(x+Math.round(Math.sin(t*5+i)*1.5),y-Math.round(t*9),2,2,c); }
  ctx.globalAlpha=1;
}
/** The moving part of a production building, drawn over its base each frame. k = progress through
    the 30-second cycle (0..1), now = milliseconds for the looping bits. */
export function drawWorking(ctx: CanvasRenderingContext2D, type: number, ox: number, oy: number, k: number, now: number, w=BIG[type][0], h=BIG[type][1], q=-1){
  const prev=G; G=ctx;
  const W=w*16, H=h*16;
  if (type===B_HOSPITAL){   // a wounded soldier lies in each bed that has one: a head on the pillow, a blanket over him
    if (q>=0) for (const wd of woundedList()) if (wd.hosp===q && wd.bed>=0){
      const [bx]=HOSPITAL_BEDS[wd.bed];
      R(ox+bx-3,oy+9,3,2,'#e0b894'); R(ox+bx-3,oy+8,3,1,'#6b4a2c');                      // head and hair
      R(ox+bx,oy+10,4,1,styleOf(wd.o).roof); R(ox+bx,oy+9,3,1,styleOf(wd.o).roofL);       // the blanket, in his kingdom's colour
    }
  }
  if (type===B_PLANTATION){
    const L=sawLayout(w,h), f=((now/110)|0)&1;
    for (let i=0;i<L.saws.length;i++){ const x=L.saws[i][0], y=L.saws[i][1]; P(ox+x-2+f*4,oy+y-1,'#eef2f5'); P(ox+x+2-f*4,oy+y+1,'#eef2f5'); }   // the saw's teeth flicker round
    // each tree by the yard grows from a sprout to a full tree, one after another round the cycle
    for (let i=0;i<L.trees.length;i++) growTree(ox+L.trees[i][0],oy+L.trees[i][1],(k+i*0.29)%1);
  } else if (type===B_QUARRY){
    // a block rides each rope up from the pit floor and back, ten times a cycle
    const Q=quarryLayout(w,h);
    for (let i=0;i<Q.length;i++){
      const x=Q[i][0], top=Q[i][1], low=Q[i][2];
      const f=(k*10+i*0.5)%1, up=f<0.5 ? f*2 : 2-f*2, by=oy+low-Math.round(up*(low-top-1));
      R(ox+x,oy+top,1,Math.max(0,by-oy-top),'#c9b48a');
      R(ox+x-2,by,5,3,'#bdb6aa'); R(ox+x-2,by,5,1,'#d6d1c5'); R(ox+x+2,by,1,3,'#8d867b');
    }
  } else if (type===B_MINTER){
    // the furnace burns, the press's bar swings round and its screw goes down and up, and a new coin glints on the chest
    const fl=0.6+0.4*Math.sin(now/130)*Math.sin(now/53+2);
    ctx.globalAlpha=0.6+0.4*fl; R(ox+20,oy+12,3,2,'#ff8a2b'); ctx.globalAlpha=0.4+0.4*fl; P(ox+21,oy+11,'#ffd86b'); ctx.globalAlpha=1;
    const f=(now/900)%1, dn=f<0.5 ? 0 : 1, sw=Math.round(Math.sin(f*Math.PI*2)*2);
    R(ox+27,oy+6,2,2+dn,'#5a5048'); R(ox+28+sw-1,oy+6,3,1,'#3b3530');   // the screw and its bar
    R(ox+27,oy+8+dn,2,1,'#9aa0a6');
    if (((now/600)|0)%3===0) P(ox+15,oy+11,'#fffbe0');
    if (((now/1400)|0)%2===0){ ctx.globalAlpha=0.35; R(ox+22,oy-1,2,1,'#d8d2c8'); R(ox+23,oy-2,1,1,'#d8d2c8'); ctx.globalAlpha=1; }   // smoke
  } else if (type===B_RESEARCH){
    // lamplight flickers in the library, and the light in the dome's slit comes and goes as the scholars work the telescope
    const fl=0.6+0.4*Math.sin(now/170)*Math.sin(now/61+1);
    ctx.globalAlpha=0.35+0.5*fl; P(ox+3,oy+10,'#ffe9a0'); P(ox+6,oy+10,'#ffe9a0'); P(ox+9,oy+10,'#ffe9a0');   // (the windows at 2, 5 and 8)
    ctx.globalAlpha=0.4+0.5*fl; P(ox+26,oy+1,'#ffd86b'); P(ox+26,oy+2,'#ffb24a');
    ctx.globalAlpha=1;
    if (((now/700)|0)%4===0) P(ox+30,oy+1,'#fffbe0');   // a glint off the telescope's lens
  } else if (type===B_GUILD){
    // a block of stone swings gently on the crane's rope
    const sway=Math.round(Math.sin(now/700)), x=ox+27+sway;
    R(x,oy+2,1,4,'#c9b48a'); R(x-1,oy+6,3,2,'#bdb6aa'); R(x-1,oy+6,3,1,'#d6d1c5');
  } else if (type===B_COPPERMINE){
    const L=mineLayout(w,h), glow=0.55+0.45*Math.sin(now/180)*Math.sin(now/67+1);
    for (let i=0;i<L.adits.length;i++){ const [x,y,aw,ah]=L.adits[i]; ctx.globalAlpha=0.45+0.4*glow; R(ox+x+1,oy+y+ah-5,aw-2,4,'#ff8a2b'); ctx.globalAlpha=0.3+0.3*glow; R(ox+x+2,oy+y+2,aw-4,3,'#ffb24a'); }
    ctx.globalAlpha=1;
    // a cart runs out of the first shaft full of ore and back empty, three times a cycle (its way made with the layout: the same as made here)
    const f=(k*3)%1; alongInto(L.cart,f<0.5 ? f*2 : 2-f*2); mineCart(ox+Math.round(AT[0]),oy+Math.round(AT[1]),f<0.5);
    if (L.smelt){ const [x,y,sw,sh]=L.smelt; ctx.globalAlpha=0.55+0.4*glow; R(ox+x+(sw>>1)-1,oy+y+sh-4,2,2,'#ffb24a'); ctx.globalAlpha=1; smoke(ctx,ox+x+sw-5,oy+y-9,now); }
    if (L.wheel){ const hx=L.wheel[0], hy=L.wheel[1], a=now/260; R(ox+hx-2,oy+hy-2,5,5,'#5c432c'); for (let di=0;di<2;di++){ const d=di ? Math.PI/2 : 0; P(ox+hx+Math.round(Math.cos(a+d)*2),oy+hy+Math.round(Math.sin(a+d)*2),'#c2915c'); } P(ox+hx,oy+hy,'#c2915c'); }
  }
  G=prev;
}

/* ---------- a region's works ----------
   2×2 plots round the region's flag (sim/regions.ts): a water sawmill, a cliff quarry or the old copper workings, by what the region
   yields. Built long before any of the kingdoms, of grey stone, weathered timber and slate, they belong to nobody and work for whoever
   holds the region; the flag stands on the flagstones in their middle. */
const WK = { st:'#7f817b', stL:'#a6a8a0', stD:'#5c5e59', stS:'#464843', tim:'#5e4c3a', timL:'#7c6852', timD:'#3e3226', sl:'#4d5966', slL:'#6b7886', slD:'#36404a', moss:'#5f7a3a', mossL:'#86a050' };
/** The flagstones round the foot of the region's flag, (cx,cy) its foot. */
function plaza(cx: number, cy: number){
  for (let j=-3;j<=3;j++){ const hw=Math.round(6*Math.sqrt(Math.max(0,1-(j/3.6)**2))); R(cx-hw,cy+j,hw*2+1,1,j===-3 ? '#b8b3a8' : '#a29d92'); P(cx-hw,cy+j,'#86817a'); P(cx+hw,cy+j,'#86817a'); }
  for (let j=-2;j<=2;j+=2) for (let i=-5+(j&2 ? 2 : 0);i<=5;i+=4) P(cx+i,cy+j,'#86817a');
  R(cx-6,cy+4,13,1,'rgba(20,16,10,.35)');
  P(cx-4,cy+2,WK.moss); P(cx+5,cy-1,WK.moss); P(cx+3,cy+3,WK.mossL);
  R(cx-1,cy-1,3,2,'#625e57');   // the socket the flagpole stands in
}
/** A wheel (a water wheel or a treadwheel) of radius r at (cx,cy): its rim, and its spokes turned by angle a. */
/** The works' turning wheels, kept as pictures (since v152): a wheel's look only changes as a spoke moves on a pixel, so its turn is cut into
    WHEEL_STEPS steps of a quarter turn (its look repeats every quarter turn), each made once; every frame then draws one picture rather than
    some sixty pixels a wheel. */
const WHEEL_STEPS=48, wheels=new Map<string, HTMLCanvasElement>();
function wheel(cx: number, cy: number, r: number, a: number, rim: string, spoke: string, fill: string){
  const q=Math.PI/2, st=((Math.round(((a%q)+q)%q/q*WHEEL_STEPS))%WHEEL_STEPS), key=`${r}|${rim}|${spoke}|${fill}|${st}`;
  let c=wheels.get(key);
  if (!c){
    c=document.createElement('canvas'); c.width=c.height=2*r+1;
    const g=G; G=c.getContext('2d')!; wheelPx(r,r,r,st/WHEEL_STEPS*q,rim,spoke,fill); G=g;
    wheels.set(key,c);
  }
  const sm=G.imageSmoothingEnabled; G.imageSmoothingEnabled=false; G.drawImage(c,cx-r,cy-r); G.imageSmoothingEnabled=sm;
}
function wheelPx(cx: number, cy: number, r: number, a: number, rim: string, spoke: string, fill: string){
  for (let j=-r+1;j<r;j++){ const hw=Math.floor(Math.sqrt((r-0.5)**2-j*j)); R(cx-hw,cy+j,hw*2+1,1,fill); }
  for (let t=0;t<24;t++){ const u=t/24*Math.PI*2; P(cx+Math.round(Math.cos(u)*r),cy+Math.round(Math.sin(u)*r),rim); }
  for (let s=0;s<4;s++){ const u=a+s*Math.PI/4; for (let d=1;d<r;d++){ P(cx+Math.round(Math.cos(u)*d),cy+Math.round(Math.sin(u)*d),spoke); P(cx-Math.round(Math.cos(u)*d),cy-Math.round(Math.sin(u)*d),spoke); } }
  P(cx,cy,WK.timD);
}
function drawWorks(ox: number, oy: number, res: number){
  if (res===0){   // the water sawmill
    ground(ox,oy,32,32,'#6a683e','#7b784a','#57552f',23); tufts(ox,oy,32,32,41,10);
    R(ox,oy+2,7,3,WK.timD); R(ox,oy+3,7,1,'#5a8ab0'); R(ox+2,oy+5,1,3,WK.timD);   // the flume bringing water onto the wheel
    R(ox+2,oy+14,9,2,'#4a7aa0'); R(ox+3,oy+14,7,1,'#7aa8c8');                      // the pool under it
    R(ox+8,oy+1,24,5,WK.sl); R(ox+8,oy+1,24,1,WK.slL); R(ox+8,oy+5,24,1,WK.slD);    // the hall's slate roof
    for (let i=ox+9;i<ox+31;i+=3) P(i,oy+3,WK.slD);
    for (let j=6;j<12;j+=2){ R(ox+9,oy+j,22,2,'#6b4c30'); R(ox+9,oy+j,22,1,'#80603e'); P(ox+9,oy+j,'#c9a46a'); P(ox+30,oy+j,'#c9a46a'); }   // its log walls
    R(ox+9,oy+12,22,1,WK.stD); R(ox+21,oy+8,4,4,'#24180f'); R(ox+12,oy+8,3,2,'#24180f'); P(ox+13,oy+8,'#e8b860');
    wheel(ox+6,oy+9,4,0,WK.timD,WK.timL,'#3a3226');
    trestle(ox+1,oy+16,12); R(ox+6,oy+13,1,6,'#9aa0a6');                              // the sawpit and its frame saw
    R(ox+1,oy+29,11,1,WK.timD); planks(ox+2,oy+26,9,3);                              // planks on their bearers
    logPile(ox+20,oy+28,3);
    plaza(ox+18,oy+20);
  } else if (res===1){   // the cliff quarry
    ground(ox,oy,32,32,'#9b9484','#aca595','#88816f',29);
    R(ox,oy,32,3,'#6f8a46'); R(ox,oy,32,1,'#86a050');                               // the turf along the cliff's top
    R(ox,oy+3,32,9,'#c9c3b6'); R(ox,oy+7,32,1,'#a39d90'); R(ox,oy+8,32,1,'#ddd8cc');  // its cut faces, stepped
    for (let i=0;i<32;i+=3){ P(ox+i,oy+4+(i%3),'#b0aa9c'); P(ox+i+1,oy+9+(i%2),'#b0aa9c'); }
    for (const [x,y] of [[4,4],[13,3],[22,4],[8,9],[19,9],[27,8]]){ R(ox+x,oy+y,5,1,'#8f897d'); R(ox+x,oy+y,1,3,'#8f897d'); }   // blocks half cut out
    R(ox,oy+12,32,1,'#6e6a60');
    for (const x of [0,27]){ R(ox+x,oy+12,5,12,'#b9b3a6'); R(ox+x,oy+12,5,1,'#cfc9bc'); R(ox+(x ? x : 4),oy+13,1,11,'#8a8478'); R(ox+x,oy+24,5,1,'#6e6a60'); }   // the arms of the cliff
    wheel(ox+9,oy+19,5,0,WK.tim,WK.timL,'#857d6d'); R(ox+8,oy+24,3,2,WK.timD);                  // the treadwheel crane
    for (let i=0;i<7;i++) P(ox+9+i,oy+18-Math.round(i*1.6),WK.timD);                  // its jib, out over the face
    block(ox+21,oy+26,4,3); block(ox+25,oy+26,4,3); block(ox+23,oy+23,4,3); R(ox+20,oy+29,11,1,WK.timD);   // cut stone on a sledge
    plaza(ox+18,oy+20);
  } else if (res===3){   // farmland (since v111): four fields of nobody's, their crops ripening in turn, the flag on its flagstones in the middle
    const none={ roof:'#8a7350', roofD:'#6a5636' } as NationStyle;
    drawFarm(ox,oy,none,0,E_|S_); drawFarm(ox+16,oy,none,1,W_|S_); drawFarm(ox,oy+16,none,2,E_|N_); drawFarm(ox+16,oy+16,none,0,W_|N_);
    plaza(ox+18,oy+20);
  } else if (res===4){   // the market (since v122): a cobbled square of striped stalls, a bazaar tent, spice sacks and crates, the flag in the middle
    ground(ox,oy,32,32,'#a49c8c','#b6ae9e','#8a8374',47);
    for (let j=1;j<32;j+=4) for (let i=(j>>2)&1 ? 0 : 2;i<32;i+=4) P(ox+i,oy+j,'#958e7e');   // the joints of the cobbles
    stall(ox+2,oy+1,12,'#c8423a','#efe6d2',['#c83a2a','#e0b040','#6aa040']);   // fruit
    stall(ox+18,oy+1,12,'#3f6fb0','#e8d24a',['#d8a860','#c89048','#e8d8b0']);   // bread
    tent(ox+1,oy+12,11,'#8a3fa0','#d8b04a');                                    // the bazaar tent, cloth and carpets
    stall(ox+1,oy+23,10,'#4f8a3a','#efe6d2',['#e08a30','#6aa040','#a04060']);   // vegetables
    for (const [x,y,c] of [[26,13,'#d06a2a'],[29,14,'#e8c040'],[26,17,'#9a3a2a']] as [number,number,string][]){ R(ox+x,oy+y,3,3,'#c8b088'); R(ox+x,oy+y,3,1,c); P(ox+x+1,oy+y-1,c); }   // sacks of spice
    for (const [x,y] of [[23,27],[27,27],[25,24]]){ R(ox+x,oy+y,4,3,'#8a6238'); R(ox+x,oy+y,4,1,'#a87a48'); P(ox+x+1,oy+y+1,'#6a4828'); }   // crates
    plaza(ox+18,oy+20);
  } else {   // the old copper workings
    ground(ox,oy,32,32,'#867d6c','#968d7c','#726a5a',31);
    for (let j=0;j<13;j++){ const ins=j<3 ? 3-j : 0; R(ox+ins,oy+j,32-2*ins,1,j<2 ? '#9a9a90' : j>10 ? '#5f5e57' : '#706f67'); }   // the outcrop over the workings
    for (let k=0;k<56;k++){ const x=(speck(k,51)*31)|0, y=2+((speck(k,52)*9)|0), s=speck(k,53); if (s<0.3) R(ox+x,oy+y,2,1,'#4fa07a'); else if (s<0.45) R(ox+x,oy+y,2,1,'#c8743a'); else P(ox+x,oy+y,s<0.75 ? '#8e8d84' : '#4f4e48'); }
    R(ox,oy+12,32,1,'#55544d');
    R(ox+3,oy+6,7,7,'#140e0a'); R(ox+2,oy+4,9,2,WK.stD); R(ox+2,oy+4,9,1,WK.stL); R(ox+2,oy+6,1,7,WK.stD); R(ox+10,oy+6,1,7,WK.stD);   // the stone-lined adit
    rails(ox+5,oy+13,oy+28,ox+11);
    for (let j=0;j<14;j++){ const hw=Math.round(5*Math.sqrt(Math.max(0,1-((j-9)/9)**2))); R(ox+26-hw,oy+10+j,hw*2+1,1,j<2 ? '#b07a58' : '#8c5a42'); P(ox+26+hw,oy+10+j,'#64402e'); P(ox+26-hw,oy+10+j,'#a06a4c'); }   // the kiln's dome, of fired brick
    for (let j=12;j<24;j+=2) for (let i=22+((j>>1)&1)*2;i<30;i+=4) P(ox+i,oy+j,'#6a4434');
    R(ox+24,oy+20,4,4,'#2a1a10'); R(ox+25,oy+5,3,6,WK.stS); R(ox+25,oy+5,3,1,'#2e2f2b');   // its mouth and chimney
    oreHeap(ox+14,oy+26,9);
    plaza(ox+18,oy+20);
  }
}
/** A market stall w wide: a striped awning (c1, c2) on two posts over a counter, the goods on it. */
function stall(x: number, y: number, w: number, c1: string, c2: string, goods: string[]){
  R(x+1,y+9,w-1,1,'rgba(20,16,10,.3)');
  R(x,y+4,1,5,WK.timD); R(x+w-1,y+4,1,5,WK.timD);
  R(x,y+6,w,3,'#7a5634'); R(x,y+6,w,1,'#9a7046');
  for (let i=1;i<w-1;i++) P(x+i,y+5,goods[((i-1)/2|0)%goods.length]);
  for (let i=0;i<w;i++){ R(x+i,y,1,3,(i>>1)&1 ? c1 : c2); if (i%2===0) P(x+i,y+3,(i>>1)&1 ? c1 : c2); }
  R(x,y,w,1,'rgba(255,255,255,.25)');
}
/** A bazaar tent w wide: a peaked roof of striped cloth (c1, trimmed with c2) over an open front, carpets rolled out before it. */
function tent(x: number, y: number, w: number, c1: string, c2: string){
  const h=Math.ceil(w/2);
  for (let j=0;j<h;j++){ const hw=Math.min(h-1,j+1); R(x+h-1-hw,y+j,hw*2+1,1,j&1 ? c2 : c1); }
  R(x,y+h,w,4,c1); R(x+2,y+h+1,w-4,3,'#2a1a20'); R(x,y+h+4,w,1,c2);
  R(x+1,y+h+5,4,2,'#b0403a'); R(x+1,y+h+5,4,1,'#d8a040'); R(x+w-5,y+h+5,4,2,'#3a5a90'); R(x+w-5,y+h+5,4,1,'#e0d0a0');   // carpets
}
/** A region's works at work (active: held by somebody, no fighting there), k through the 30-second cycle; occ: its occupier, whose
    banner flies over it (the region's own flag is down). */
export function drawWorksLive(ctx: CanvasRenderingContext2D, res: number, ox: number, oy: number, k: number, now: number, active: boolean, occ: number){
  const prev=G; G=ctx;
  if (active){
    if (res===0){
      wheel(ox+6,oy+9,4,now/500,WK.timD,WK.timL,'#3a3226');
      for (let i=0;i<3;i++){ const t=((now/300+i/3)%1); P(ox+Math.round(t*6),oy+3,'#bfe0f0'); }   // water down the flume
      if (((now/250)|0)&1){ P(ox+4,oy+13,'#d8eef8'); P(ox+8,oy+13,'#d8eef8'); }
      const s=Math.round(Math.sin(now/120)*1.5); R(ox+6,oy+13+s,1,6,'#9aa0a6'); P(ox+6,oy+13+s,'#d0d6da');   // the frame saw
      const layers=1+Math.min(2,(k*3)|0); planks(ox+2,oy+29-3-layers*2,9,3+layers*2);                       // the planks pile up
    } else if (res===1){
      wheel(ox+9,oy+19,5,now/600,WK.tim,WK.timL,'#857d6d');
      const f=(k*8)%1, up=f<0.5 ? f*2 : 2-f*2, by=oy+21-Math.round(up*10);
      R(ox+15,oy+8,1,Math.max(0,by-oy-8),'#c9b48a'); block(ox+13,by,4,3);
      if (((now/180)|0)%5===0){ const x=4+(((now/900)|0)*7)%24; P(ox+x,oy+6,'#fffbe8'); P(ox+x+1,oy+5,'#e8e2d4'); }   // chips flying from the face
    } else if (res===4){   // shoppers going from stall to stall, and a coin changing hands now and then
      for (let i=0;i<3;i++){
        const path: [number, number][]=i===0 ? [[4,11],[14,11],[22,11]] : i===1 ? [[20,12],[24,20],[14,22]] : [[6,21],[13,26],[20,26]];
        const f=((now/(5200+i*1300)+i*0.37)%1), [cx,cy]=along(path,f<0.5 ? f*2 : 2-f*2);
        const x=ox+Math.round(cx), y=oy+Math.round(cy), c=['#3a5a90','#a04040','#4f7a3a'][i];
        P(x,y-2,'#e8c8a0'); R(x,y-1,1,2,c); P(x,y+1,'#3a2a1a');
      }
      if (((now/700)|0)%4===0){ const x=8+(((now/2800)|0)*11)%20; P(ox+x,oy+5,'#ffe27a'); P(ox+x+1,oy+4,'#fff4c0'); }
    } else if (res===2){
      const glow=0.55+0.45*Math.sin(now/170)*Math.sin(now/61+1);
      ctx.globalAlpha=0.55+0.4*glow; R(ox+24,oy+21,4,3,'#ff8a2b'); ctx.globalAlpha=0.35+0.4*glow; R(ox+25,oy+20,2,1,'#ffd86b'); ctx.globalAlpha=0.4+0.3*glow; R(ox+5,oy+9,3,3,'#ffb24a'); ctx.globalAlpha=1;
      smoke(ctx,ox+25,oy+3,now);
      const f=(k*3)%1, [cx,cy]=along([[6.5,13],[6.5,28],[13,28]],f<0.5 ? f*2 : 2-f*2); mineCart(ox+Math.round(cx),oy+Math.round(cy),f<0.5);
    }
  }
  if (occ && W.nations[occ]){   // the occupier's banner, on a pole at the corner of the works
    const x=ox+30, y=oy+1; ctx.fillStyle=EDGE; ctx.fillRect(x-1,y-8,3,10); ctx.fillStyle='#7a5634'; ctx.fillRect(x,y-7,1,9);
    ctx.fillStyle=EDGE; ctx.fillRect(x-7,y-8,7,6); paintSmallFlag(ctx,W.nations[occ].code,x-6,y-7,true);
  }
  G=prev;
}

/** A culture's look, for the title's style menu (since v119): its grand capital above its three tiers of house, on a 64×48 canvas, in the
    colours of the flag `code` (hex). */
export function drawStylePreview(ctx: CanvasRenderingContext2D, style: string, code: string, hex: string){
  const prev=G, n=makeStyle(hex); G=ctx; ctx.clearRect(0,0,64,48);
  if (style==='west') drawCastle(16,0,n,3,0); else drawCapital(ctx,16,0,n,code,3,style);
  for (let t=1;t<=3;t++) drawHouse(8+(t-1)*16,32,n,0,false,t,style);
  outline(ctx,0,0,64,48,EDGE);
  G=prev;
}
