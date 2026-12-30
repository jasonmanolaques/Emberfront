/* ---------- frame rendering: reads the simulation, never changes it ----------
   The world is drawn in render pixels (RS per tile, K per simulation pixel); the camera's zoom
   is screen pixels per render pixel. Close in, the map is drawn from the tiles of its picture
   (render/tiles.ts), a few made each frame, those nearest the middle of the screen first; far
   out (a map tile under DETAIL_CSS screen pixels), from the overview, one pixel a map tile. */
import { TW, TH, RW, RH, PW, PH, PS, RS, K, PLAYER, PLAYER_COL, B_TOWER, B_GUILD, B_SMITHY, B_HOSPITAL, B_RESEARCH, B_NAVAL, B_WORKS, B_EMBASSY, B_ELITE, B_ARCHERY, B_BARRACKS, GAME_SPEED } from '../core/constants';
import { clamp, fmt, hexRGB, StampSet } from '../core/util';
import { flagPixels, FLAG_W, FLAG_H } from '../core/countries';
import { W, owner, landVer, isLand, sea, pType, pOwner, pTimer, pBurn, pHp, pMain, pCenter, pEmb, pElite, type Human, type Army } from '../sim/state';
import { findBlock } from '../sim/sim';
import { placeProblem, structureOf, canAfford, navalSite, blockPlan, towerProblem, slotNear, fortSlots, SIZE, PRODUCE_TICKS, dims, dimsInto, DIMS } from '../sim/buildings';
import { bldHp } from '../sim/defense';
import { client, reduceMotion } from '../client';
import { view, ctx as mainCtx, cam, stepCamAnim, camMoving, viewTop, topCtx, setOverviewDpr, overviewDpr, topDpr } from './camera';
import { overviewMapDpr } from './quality';
import { ovC, ovVer, flushWorld, flushRepaints, SEA, tacticalMap } from './terrain';
import { drawIcon, drawWorking, drawWorksLive, BIG, flushPlots } from './sprites';
import { flushRecolours } from './recolour';
import './nature';   // (it paints the trees into the picture's tiles)
import { CH, tileAt, startTile, buildTile, isReady, nextFrame, tileCols, tileRows, frame, setTileCap, tileCap, tileCount, FC, farAt, buildFar, refreshFar, farIsStale, seeFar, setFarCap, farCap, farCount_, type Tile, type Far } from './tiles';
import { styleOf } from './style';
import { eliteSprite, personSprite, corpseSprite, woundStage, horseSprite, HORSE_BACK, BODY_X, FEET_Y, spriteTier } from './people';
import { hiresSprite, hiresKey, corpseHires, horseHires, HI_TOP, HI_SEAT, HI_CORPSE_X, HI_CORPSE_Y, HI_OX, HI_OY, HCW, hiX } from './hires';
import { FL, flT, flO, flTime, flashLast, fx, ppx, ppy, plife, pmax, pkind, psize, floats, glints, shots, hits, PJ_ARROW, PJ_BULLET, PJ_STONE, PJ_JAVELIN, PJ_BOLT, gunSmoke, muzzle, corpses, drips, addDrip, CORPSE_MS, DRIP_MS, updateEffects } from './effects';
import { shipSprite, drawBoat, resetShips, SHIP_W, SHIP_H } from './ships';
import { landingZone, offshore, dockTile, settlePlan, type Zone, type SettlePlan } from '../sim/naval';
import { H_SOLDIER, TASK_HOME_GO, TASK_HOME_BUILD, TASK_FIX_GO, TASK_FIX, TASK_FORGE, indoors, inBarracks, maxHp } from '../sim/population';
import { units, unitLabel, occupiedUnit, smithsOf, upgradesWaiting, type Unit } from '../sim/army';
import { chatter, drawSpeech } from './speech';
import { paintSmallFlag, flagImage, drawFlag } from './flags';
import { humanById, allied, atWar, inCrisis, HIT_TICKS, armyOf, A_HOME, A_BATTLE, PH_FIRE, PHASE_TICKS, BATTLE_TICK } from '../sim/war';
import { isTraitor } from '../sim/goods';
import { settleProblem, bids } from '../sim/territory';
import { ELITES } from '../sim/elite';
import { RG, region } from '../sim/regions';
import { updateNames, nameLay, coalitionMap, type NameLay } from './overview';
import { fontById, fontCss, fontReady, type NameFont } from '../core/fonts';
import { tr, trName, lang } from '../core/i18n';
import { unitAt } from '../sim/army';
import { Glide, glideFrame } from './glide';
import { GD_CLAIM, GD_RALLY, GD_WAR, GD_WON, worldWar, grandOn } from '../sim/grand';
import { SW, L as LY } from './switches';
/** What is drawn on: the view, or over the overview the sharp layer above it (since v206: drawScreen). */
let ctx = mainCtx;
/** The screen the screen-space layers are drawn for (since v206): the view's pixels, or the sharp layer's (drawLandNames, drawArmyFlags). */
const SV = { w: 1, h: 1, zoom: 1, dpr: 1 };
const RANKS = ['', 'Leader', 'General', 'Captain', 'Commander', 'Grand Marshal'];
/** Labels drawn every frame, kept by a number that says all they say (since v187: each one joined, formatted and translated anew, every frame).
    Emptied when the language changes, or when it holds too many. */
class LabelCache {
  private m=new Map<number, string>(); private l=lang;
  get(k: number){ if (this.l!==lang){ this.m.clear(); this.l=lang; } return this.m.get(k); }
  set(k: number, s: string){ if (this.m.size>512) this.m.clear(); this.m.set(k,s); return s; }
}
const armyText=new LabelCache(), diceText=new LabelCache(), bidText=new LabelCache(), fluxText=new LabelCache();
const strengthText: string[]=[], strengthOf: number[]=[];   // (each kingdom's strength as last written, and the number it was written from)
/** Milliseconds within which two flashes side by side, of one kingdom, are drawn as one (a region's tiles change in one step of the game). */
const FLASH_JOIN = 5;
const rankFor = (size: number) => size<=5 ? 0 : size<=15 ? 1 : size<=30 ? 2 : size<=50 ? 3 : size<=80 ? 4 : 5;

const PLANK='#d09a58';
const INK='rgba(30,20,14,0.9)';

export const hover = { sx: -1, sy: -1, tile: -1, mouse: false };

// ghost previews of buildings while placing, in the player's colours
const ghosts = new Map<number, HTMLCanvasElement>();
function ghostOf(type: number, orient=0){
  const key=type+orient*100;
  let c=ghosts.get(key);
  if (!c){ const [w,h]=type===B_NAVAL && orient ? [2,4] : SIZE[type] ?? [1,1]; c=document.createElement('canvas'); c.width=w*PS; c.height=h*PS; drawIcon(c.getContext('2d')!,type,styleOf(PLAYER),orient); ghosts.set(key,c); }
  return c;
}
export function resetGhosts(){ ghosts.clear(); resetShips(); }

// smoothed label positions per nation (they glide toward the census anchor)
const labX = new Float64Array(256).fill(-1), labY = new Float64Array(256);
/** Where person `id` is drawn now (map units), for tests: see glide.ts. */
export const drawnPerson = (id: number) => walkers.peek(id,performance.now());
export function resetLabels(){ labX.fill(-1); walkers.clear(); sailing.clear(); facing.clear(); bleeding.clear(); spT0.fill(0); spLive=0; aimed.clear(); }

// where each person and ship is drawn, gliding between the simulation's steps (glide.ts; since v184): walking or standing, which way they face
const walkers = new Glide(), sailing = new Glide();
/** A map position (render pixels) on the screen's own pixel grid: close up, a figure moves by the screen's pixels, not the map's (whole map
    pixels, several screen pixels each, made the glide hop again). */
const onGrid = (v: number, c: number) => Math.round((v-c)*cam.zoom)/cam.zoom+c;
const onGridX = (v: number) => onGrid(v,cam.x), onGridY = (v: number) => Math.floor((v-cam.y)*cam.zoom)/cam.zoom+cam.y;
let ridingTick=-1, ridingWorld: unknown=null;   // (the tick RIDING was marked for, and its world)
const RIDING = new StampSet();   // (the reinforcements riding up to their army, this frame: marked by id, emptied in no time; since v187 a Set made again every frame)
let frameN = 0;   // (frames drawn: for what is worked out once a frame)
const facing = new Map<number, boolean>();   // true = facing left
// the badly wounded leave a short trail of blood: when it started, and when the last drop fell
const bleeding = new Map<number, [number, number]>();
const TRAIL_MS=3500, DROP_MS=260;
// blows: who was hit and when (and by whom, or from where an arrow came), and who swung when
const blows = new Map<number, { t: number; from: number; dx: number; dy: number }>();
const swings = new Map<number, number>();
// whom each man last struck at, and when: for a pikeman of the second row, who strikes past the front rank and has no enemy of his own in the
// fight, so he turns to the man he thrusts at, lunges at him and draws back between thrusts (since v159)
const aimed = new Map<number, { foe: number; t: number }>();
const BLOW_MS=220, SWING_MS=240, AIM_MS=2500;
/** Every couple of seconds the per-person notes above are let go for those no longer about (since v152): blows and swings are noted for fights
    all over the map, but only those drawn were ever cleared, so late in a game they had grown by every blow of the match. */
let prunedAt=0;
function pruneNotes(now: number){
  if (now-prunedAt<2000) return; prunedAt=now;
  // (forEach, not for-of over the entries: no pair made for each one; since v191)
  pruneNow=now; blows.forEach(pruneBlow); swings.forEach(pruneSwing); aimed.forEach(pruneAim); facing.forEach(pruneFacing); bleeding.forEach(pruneBleeding);
}
let pruneNow=0;
const pruneBlow=(b: { t: number }, id: number) => { if (pruneNow-b.t>BLOW_MS) blows.delete(id); };
const pruneSwing=(t: number, id: number) => { if (pruneNow-t>SWING_MS) swings.delete(id); };
const pruneAim=(a: { t: number }, id: number) => { if (pruneNow-a.t>AIM_MS) aimed.delete(id); };
const pruneFacing=(_: unknown, id: number) => { if (!humanById(id)) facing.delete(id); };
const pruneBleeding=(_: unknown, id: number) => { if (!humanById(id)) bleeding.delete(id); };
// (a person's note written over when there is one: since v191, a new one for every blow before)
export function noteBlow(victim: number, attacker: number){ const t=performance.now(), b=blows.get(victim); if (b){ b.t=t; b.from=attacker; b.dx=0; b.dy=0; } else blows.set(victim,{ t, from:attacker, dx:0, dy:0 }); }
export function noteSwing(attacker: number, victim=-1){ const t=performance.now(); swings.set(attacker,t); if (victim>=0){ const a=aimed.get(attacker); if (a){ a.foe=victim; a.t=t; } else aimed.set(attacker,{ foe:victim, t }); } }
/** A missile (PJ_*) from (x0,y0) to (x1,y1) (simulation pixels) hits `victim` when it lands. */
export function noteArrow(victim: number, x0: number, y0: number, x1: number, y1: number, proj=PJ_ARROW){
  const t=performance.now()+arrowMs(x0,y0,x1,y1,proj), b=blows.get(victim); if (b){ b.t=t; b.from=-1; b.dx=x1-x0; b.dy=y1-y0; } else blows.set(victim,{ t, from:-1, dx:x1-x0, dy:y1-y0 });
}
/** How long a missile from (x0,y0) to (x1,y1) is in the air, ms (as drawn): an arrow, stone or javelin on its arc; a crossbow bolt flatter and
    quicker; a bullet all but at once. */
export const arrowMs = (x0: number, y0: number, x1: number, y1: number, proj=PJ_ARROW) => {
  const L=Math.sqrt((x1-x0)*(x1-x0)+(y1-y0)*(y1-y0))*K;   // (not Math.hypot, which makes a list for its arguments every call)
  return proj===PJ_BULLET ? Math.min(140,40+L) : proj===PJ_BOLT ? Math.min(500,160+L*4) : Math.min(700,220+L*6);
};
/** A handgun fired from (x0,y0) toward (x1,y1) (simulation pixels): smoke from its muzzle, if on screen. */
export function noteGun(x0: number, y0: number, x1: number, y1: number){
  const rx=x0*K, ry=y0*K, vw=view.width/cam.zoom, vh=view.height/cam.zoom;
  if (rx<cam.x-24 || ry<cam.y-24 || rx>cam.x+vw+24 || ry>cam.y+vh+24) return;
  const [mx,my]=muzzle(rx,ry,x1*K); gunSmoke(mx,my,x1*K,y1*K);
}
// a white copy of each sprite, for the flash of a blow landing
const flashes = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function flashOf(src: HTMLCanvasElement){
  let c=flashes.get(src);
  if (!c){ c=document.createElement('canvas'); c.width=src.width; c.height=src.height; const x=c.getContext('2d')!; x.drawImage(src,0,0); x.globalCompositeOperation='source-in'; x.fillStyle='#fff1e6'; x.fillRect(0,0,c.width,c.height); flashes.set(src,c); }
  return c;
}

/** A box with a dark edge: loads, bags and planks carried above the head. */
function box(x: number, y: number, w: number, h: number, c: string){ ctx.fillStyle=INK; ctx.fillRect(x-1,y-1,w+2,h+2); ctx.fillStyle=c; ctx.fillRect(x,y,w,h); }

/** Each army's leader (person id) and his rank. */
/** Each army in the field's standard bearer (the man at the back of its middle file) and the rank its size gives him. */
const lead=new Map<number, Army>(); let leadFrame=-1;
const LEAD_ID: number[]=[], LEAD_ARMY: Army[]=[]; let nLead=0;   // (this frame's leaders in order: the map made again only when they change, since v187)
function leaders(){
  if (leadFrame===frameN) return lead;   // (once a frame: the standards and the labels under them)
  leadFrame=frameN;
  const A=W.armies; let n=0, same=true;
  for (let i=0;i<A.length;i++){
    const x=A[i]; if (x.mode===A_HOME || x.men<3 || !x.rows.length) continue;
    const row=x.rows[x.rows.length-1]; let k=0;
    for (let j=0;j<row.length;j++) if (row[j]) k++;
    if (!k) continue;
    let m=k>>1, id=0; for (let j=0;j<row.length;j++) if (row[j] && m--===0){ id=row[j]; break; }   // (the middle man of its last row)
    if (n>=nLead || LEAD_ID[n]!==id || LEAD_ARMY[n]!==x){ same=false; LEAD_ID[n]=id; LEAD_ARMY[n]=x; }
    n++;
  }
  if (n!==nLead) same=false;
  nLead=n;
  if (!same){ lead.clear(); for (let i=0;i<n;i++) lead.set(LEAD_ID[i],LEAD_ARMY[i]); }
  return lead;
}
const rankOf = (x: Army) => Math.max(1,rankFor(x.men));
/** The leader's standard on his back, his country's flag, and his rank in gold pips above it. */
function drawStandard(o: number, rank: number, bx: number, fy: number, left: boolean, now: number){
  const x=left ? bx+4 : bx-1, wave=reduceMotion ? 0 : ((now/300)|0)&1;
  ctx.fillStyle=INK; ctx.fillRect(x-1,fy-17,3,14);
  ctx.fillStyle='#6a4a2c'; ctx.fillRect(x,fy-16,1,13);
  ctx.fillStyle='#e8c860'; ctx.fillRect(x,fy-17,1,1);   // the finial
  const fx=left ? x+1 : x-6;                              // the flag streams behind him, its hoist at the pole
  ctx.fillStyle=INK; ctx.fillRect(fx-1,fy-17,8,6);
  paintSmallFlag(ctx,W.nations[o].code,fx,fy-16,!left);
  ctx.fillStyle=INK; ctx.globalAlpha=0.35; ctx.fillRect(left ? fx+5 : fx,fy-15+wave,1,2); ctx.globalAlpha=1;   // a ripple at the fly
  const w=rank*2+1, px=Math.round(bx+2-w/2);
  ctx.fillStyle=INK; ctx.fillRect(px,fy-21,w,3);
  ctx.fillStyle='#ffd23f'; for (let i=0;i<rank;i++) ctx.fillRect(px+1+i*2,fy-20,1,1);
}

/** The army the player has in hand: a gold ring at each of its soldiers' feet, and a dotted line along its way. */
function drawSelection(now: number){
  const x=client.selected>=0 ? armyOf(client.selected) : undefined; if (!x) return;
  const pulse=reduceMotion ? 0 : ((now/300)|0)&1;
  { // a soft glow under it, so it is found at a glance (since v124)
    const [ax,ay]=armyWhere(x), gx=ax*K, gy=(ay+(x.mode===A_HOME ? 0 : -1))*K, men=Math.max(1,x.mode===A_HOME ? 10 : x.men);
    const r=(9+Math.sqrt(men)*2.4)*K*(reduceMotion ? 1 : 1+0.06*Math.sin(now/260));
    const g=ctx.createRadialGradient(gx,gy,0,gx,gy,r); g.addColorStop(0,'rgba(255,226,122,.42)'); g.addColorStop(0.55,'rgba(255,210,63,.18)'); g.addColorStop(1,'rgba(255,210,63,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(gx,gy,r,r*0.72,0,0,Math.PI*2); ctx.fill();
  }
  for (const row of x.rows) for (const id of row){   // (its men by id: not a look at everyone; since v112)
    const p=id ? humanById(id) : undefined;
    if (!p || indoors(p) || inBarracks(p)) continue;
    walkers.at(p.id,p.x,p.y,now);
    const px=onGridX(walkers.x*K), py=onGridY(walkers.y*K)+1, w=4;
    ctx.fillStyle=INK; ctx.fillRect(px-w-1,py-1,w*2+3,3); ctx.fillRect(px-w,py-2,w*2+1,5);
    ctx.fillStyle=pulse ? '#ffe27a' : '#ffd23f'; ctx.fillRect(px-w,py-1,w*2+1,1); ctx.fillRect(px-w,py+1,w*2+1,1); ctx.fillRect(px-w,py,1,1); ctx.fillRect(px+w,py,1,1);
  }
  if (x.path.length){
    const lw=wayWidth(), d=Math.max(4,lw*2);   // (as thick as before close up; zoomed out, never thinner than a screen pixel and a half: since v196)
    ctx.strokeStyle='rgba(255,226,122,.85)'; ctx.lineWidth=lw; ctx.setLineDash([d,d]); ctx.beginPath(); ctx.moveTo(x.x*K,x.y*K);
    for (let i=0;i<x.path.length;i+=2) ctx.lineTo(x.path[i]*K,x.path[i+1]*K);
    ctx.stroke(); ctx.setLineDash([]);
  }
}
/** A way's line width (render pixels): 2 close up, at least 2.4 screen pixels zoomed out. */
const wayWidth = () => Math.max(2,2.4*cam.dpr/cam.zoom);
/* ---------- the armies' ways, and the tactical view (since v196) ---------- */
const SIDE_COL = ['#46e070','#4fa9ff','#ff4b3e','#bdbdb6'];                                                  // ours, an ally's, an enemy's, anyone else's
const SIDE_WAY = ['rgba(70,224,112,.85)','rgba(79,169,255,.85)','rgba(255,92,72,.9)','rgba(200,200,192,.5)'];
/** An army's side for the player: 0 ours, 1 an ally's, 2 an enemy's (at war with us, or in a crisis with us), 3 anyone else's. */
const sideOf = (o: number) => { const k=flagKind(o); return k<0 ? 3 : k; };
/** Where the armies of the sides in `mask` (bit 1<<side) are going: a dashed line along the way each has still to go, as the army in
    hand's (drawSelection), in its side's colour, a ring at its end. Enemies' in the plain view too: where one is headed is seen, not guessed. */
function drawWays(mask: number, vx0: number, vy0: number, vx1: number, vy1: number){
  const A=W.armies, lw=wayWidth(), d=Math.max(4,lw*2), m=40*K;
  for (let side=0;side<4;side++){
    if (!((mask>>side)&1)) continue;
    let any=false;
    for (let j=0;j<A.length;j++){
      const x=A[j]; if (x.mode===A_HOME || x.host>=0 || x.id===client.selected) continue;
      const P=x.path, G=x.pend; if (!P.length && G.length<2) continue;
      if (sideOf(x.o)!==side) continue;
      const ex=(P.length ? P[P.length-2] : G[0])*K, ey=(P.length ? P[P.length-1] : G[1])*K, sx=x.x*K, sy=x.y*K;
      if (Math.max(sx,ex)<vx0-m || Math.min(sx,ex)>vx1+m || Math.max(sy,ey)<vy0-m || Math.min(sy,ey)>vy1+m){   // (both ends off one side: the middle too, nearly always)
        let seen=false; for (let i=0;i<P.length && !seen;i+=2){ const px=P[i]*K, py=P[i+1]*K; seen=px>=vx0-m && px<=vx1+m && py>=vy0-m && py<=vy1+m; }
        if (!seen) continue;
      }
      if (!any){ ctx.beginPath(); any=true; }
      ctx.moveTo(sx,sy);
      if (P.length) for (let i=0;i<P.length;i+=2) ctx.lineTo(P[i]*K,P[i+1]*K); else ctx.lineTo(ex,ey);
      ctx.moveTo(ex+lw*2.2,ey); ctx.arc(ex,ey,lw*2.2,0,Math.PI*2);   // (where it is going)
    }
    if (!any) continue;
    ctx.setLineDash([]); ctx.strokeStyle='rgba(10,12,16,.6)'; ctx.lineWidth=lw*2.2; ctx.stroke();   // (a dark edge under it, to be seen on any ground)
    ctx.setLineDash([d,d]); ctx.strokeStyle=SIDE_WAY[side]; ctx.lineWidth=lw; ctx.stroke();
  }
  ctx.setLineDash([]);
}
/** The tactical view's men (render pixels), close enough to tell them apart: each a square in its side's colour on a dark edge, one shape a
    side (their places worked out once, into TM). */
let TM=new Float32Array(2048);
function drawTacMen(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  const A=W.armies, m=60*K;
  for (let side=0;side<4;side++){
    let n=0;
    for (let j=0;j<A.length;j++){
      const x=A[j]; if (x.mode===A_HOME || x.x*K<vx0-m || x.y*K<vy0-m || x.x*K>vx1+m || x.y*K>vy1+m || sideOf(x.o)!==side) continue;
      const R=x.rows;
      for (let r=0;r<R.length;r++){ const row=R[r]; for (let i=0;i<row.length;i++){
        const id=row[i]; if (!id) continue;
        const p=humanById(id); if (!p || p.hp<=0 || indoors(p) || inBarracks(p)) continue;
        walkers.at(p.id,p.x,p.y,now); const px=walkers.x*K, py=walkers.y*K;
        if (px<vx0-4 || py<vy0-6 || px>vx1+4 || py>vy1+4) continue;
        if (n+2>TM.length){ const g=new Float32Array(TM.length*2); g.set(TM); TM=g; }
        TM[n++]=px; TM[n++]=py;
      } }
    }
    if (!n) continue;
    ctx.beginPath(); for (let i=0;i<n;i+=2) ctx.rect(TM[i]-2.5,TM[i+1]-5,5,5);
    ctx.fillStyle='rgba(10,12,16,.75)'; ctx.fill();
    ctx.beginPath(); for (let i=0;i<n;i+=2) ctx.rect(TM[i]-1.5,TM[i+1]-4,3,3);
    ctx.fillStyle=SIDE_COL[side]; ctx.fill();
  }
}
const tacText=new LabelCache();
/** The tactical view's armies (screen pixels): each one in the field a disc in its side's colour, as big as it is strong, with its men's
    number; one at home a ring at its barracks; close up (men) only the number, over it. The one in hand ringed in gold; one fighting, in white. */
function drawTacArmies(now: number, close: boolean){
  const A=W.armies, w=view.width, h=view.height, zoom=cam.zoom, camX=cam.x, camY=cam.y, dpr=cam.dpr, fs=Math.round(12*dpr);
  ctx.font=armyFlagFont[fs] ??= `700 ${fs}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.lineJoin='round';
  const blink=reduceMotion ? 1 : ((now/250)|0)&1;
  for (let pass=0;pass<2;pass++) for (let j=0;j<A.length;j++){   // (those at home first, under those in the field)
    const x=A[j]; if (x.host>=0 || (x.mode===A_HOME ? 0 : 1)!==pass) continue;
    const side=sideOf(x.o); if (side===3 && x.mode===A_HOME) continue;   // (others' at home: not ours to see)
    let men=x.men;
    if (x.mode===A_HOME){ men=0; const P=x.plots; for (let k=0;k<P.length;k++){ const u=unitAt(P[k]); if (u){ const M=u.members; for (let q=0;q<M.length;q++){ const mm=M[q]; if (mm.hp>0 && mm.war<0) men++; } } } }
    if (men<=0) continue;
    armyWhereInto(x); const sx=(AWX*K-camX)*zoom, sy=(AWY*K-camY)*zoom;
    if (sx<-60*dpr || sy<-60*dpr || sx>w+60*dpr || sy>h+60*dpr) continue;
    const col=SIDE_COL[side], r=Math.min(22,4+Math.sqrt(men)*0.9)*dpr, sel=x.id===client.selected;
    if (!close || x.mode===A_HOME){
      ctx.beginPath(); ctx.arc(sx,sy,r,0,Math.PI*2);
      if (x.mode===A_HOME){ ctx.fillStyle='rgba(10,12,16,.55)'; ctx.fill(); ctx.lineWidth=2.5*dpr; ctx.strokeStyle=col; ctx.stroke(); }
      else { ctx.fillStyle=col; ctx.globalAlpha=side===3 ? 0.6 : 0.9; ctx.fill(); ctx.globalAlpha=1; ctx.lineWidth=1.5*dpr; ctx.strokeStyle='rgba(10,12,16,.85)'; ctx.stroke(); }
    }
    if (sel || (x.mode===A_BATTLE && blink)){ ctx.beginPath(); ctx.arc(sx,sy,r+3.5*dpr,0,Math.PI*2); ctx.lineWidth=2*dpr; ctx.strokeStyle=sel ? '#ffe27a' : '#ffffff'; ctx.stroke(); }
    const t=tacText.get(men) ?? tacText.set(men,String(men)), tx=sx+r+4*dpr, ty=close && x.mode!==A_HOME ? sy-12*dpr : sy;
    ctx.lineWidth=Math.max(2,fs*0.28); ctx.strokeStyle='rgba(8,10,14,.92)'; ctx.fillStyle=side===3 ? '#d8d8d0' : col;
    ctx.strokeText(t,tx,ty); ctx.fillText(t,tx,ty);
  }
  ctx.textAlign='center';
}

let spKey=-2, sp: SettlePlan | string | null=null;
function drawSettlePreview(){
  const me=W.nations[PLAYER]; if (!me || hover.tile<0 || !isLand[hover.tile] || W.nations[PLAYER].gold<0) return;
  if (hover.tile!==spKey){ spKey=hover.tile; sp=owner[hover.tile] ? null : settlePlan(me,hover.tile); }
  const t=hover.tile;
  if (sp===null) return;
  if (typeof sp==='string'){ ctx.fillStyle='rgba(255,90,70,.45)'; ctx.fillRect((t%TW)*RS-RS,((t/TW)|0)*RS-RS,RS*3,RS*3); return; }
  ctx.fillStyle='rgba(143,227,155,.55)'; const l=sp.lands; ctx.fillRect((l%TW)*RS-RS,((l/TW)|0)*RS-RS,RS*3,RS*3);
  ctx.strokeStyle='rgba(143,227,155,.8)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo((t%TW)*RS+RS/2,((t/TW)|0)*RS+RS/2); ctx.lineTo((l%TW)*RS+RS/2,((l/TW)|0)*RS+RS/2); ctx.stroke();
}
const SHIP_CREW = 5;
function drawZone(z: { zone: number[]; coast: number[] }, inland: string, coast: string){
  ctx.fillStyle=inland; for (const t of z.zone) ctx.fillRect((t%TW)*RS,((t/TW)|0)*RS,RS,RS);
  ctx.fillStyle=coast; for (const t of z.coast) ctx.fillRect((t%TW)*RS,((t/TW)|0)*RS,RS,RS);
}
/** Landings on their way: the zone they will land on, for both sides to see. */
function drawInvasions(){
  for (const inv of W.invasions) if (inv.stage<2) drawZone(inv,'rgba(255,90,60,.16)','rgba(255,214,90,.45)');
}
/** Ships at sea: each a longship under its sail, bobbing; a faint wake behind one that is moving. */
// (the ships on screen in order of y, then id, by insertion into a kept list: since v188; a list filtered and sorted every frame before. No two
// have the same id, so the order is the one any sort gives)
const SHIPS: (typeof W.ships)[number][]=[];
function drawShips(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  let n=0;
  for (let i=0;i<W.ships.length;i++){
    const s=W.ships[i]; if (!(s.x*K>=vx0-SHIP_W && s.y*K>=vy0-SHIP_H && s.x*K<=vx1+SHIP_W && s.y*K<=vy1+SHIP_H)) continue;
    let k=n++; while (k>0 && (SHIPS[k-1].y-s.y || SHIPS[k-1].id-s.id)>0){ SHIPS[k]=SHIPS[k-1]; k--; }
    SHIPS[k]=s;
  }
  for (let i=0;i<n;i++){ const s=SHIPS[i];
    sailing.at(s.id,s.x,s.y,now);
    const bob=reduceMotion ? 0 : ((now/600+s.id)|0)&1, x=onGridX(sailing.x*K), y=onGrid(sailing.y*K,cam.y);
    const spr=shipSprite(s.o,s.face,s.crew,s.colony>=0,bob);
    if (s.mode!==1 && !reduceMotion){ ctx.fillStyle='rgba(235,245,250,.45)'; for (let i=1;i<=4;i++) ctx.fillRect(x-s.face*(SHIP_W/2+i*3),y+2+(i&1),2,1); }
    ctx.drawImage(spr,x-SHIP_W/2,y-SHIP_H+3);
  }
}
/** Screen pixels a map pixel must cover for people to be drawn in finer detail (hires.ts): each of their pixels is then half a map
    pixel, at least 1.5 screen pixels across; further out they would only flicker, and the 4×8 figure is drawn instead (since v154; every
    villager, beggar and soldier since v156). */
const HI_ZOOM = 3;
/** Where a wounded man's blood shows (x, y in his 8×16 box, and whether it runs down a pixel): torso, arms, a thigh. */
const WOUND_AT: [number, number, boolean][] = [[3,6,true],[5,8,false],[2,9,true],[4,10,false],[6,7,true],[3,12,true]];
let hiNow = false;
/** The people on screen this frame, and the merge's second array: kept from frame to frame (since v187: a new list, and the sort's copy of it,
    every frame). */
const VIS: Human[] = [], VTMP: Human[] = [];
/** The first n of a in order of y, then id (as a.y-b.y || a.id-b.id: no two have the same id, so the order is the one any sort gives): runs of 16
    by insertion, then merged, in the kept arrays. */
function sortByY(a: Human[], n: number){
  const RUN=16;
  for (let lo=0;lo<n;lo+=RUN){
    const hi=Math.min(n,lo+RUN);
    for (let i=lo+1;i<hi;i++){
      const v=a[i], vy=v.y, vid=v.id; let j=i-1;
      while (j>=lo){ const u=a[j]; if (u.y<vy || (u.y===vy && u.id<vid)) break; a[j+1]=u; j--; }
      a[j+1]=v;
    }
  }
  let src=a, dst=VTMP;
  for (let w=RUN;w<n;w*=2){
    for (let lo=0;lo<n;lo+=2*w){
      const mid=Math.min(n,lo+w), hi=Math.min(n,lo+2*w); let i=lo, j=mid, k=lo;
      while (i<mid && j<hi){ const u=src[i], v=src[j]; if (v.y<u.y || (v.y===u.y && v.id<u.id)){ dst[k++]=v; j++; } else { dst[k++]=u; i++; } }
      while (i<mid) dst[k++]=src[i++];
      while (j<hi) dst[k++]=src[j++];
    }
    const t=src; src=dst; dst=t;
  }
  if (src!==a) for (let i=0;i<n;i++) a[i]=src[i];
}
function drawPeople(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  const byId = { get: humanById };   // (the war's index of people: no Map of everyone rebuilt every frame)
  const lead = leaders();
  const step = reduceMotion ? 0 : ((now/170)|0)&1;
  // draw from the back row forward, so people nearer the bottom of the screen stand in front
  const riding = RIDING;
  if (ridingTick!==W.tickN || ridingWorld!==W.nations){   // (marked again once a tick, not every frame: the lists change only as the game moves; since v193)
    riding.clear(); ridingTick=W.tickN; ridingWorld=W.nations;
    const A=W.armies; for (let i=0;i<A.length;i++){ const c=A[i].coming; for (let j=0;j<c.length;j++) riding.add(c[j]); }   // (reinforcements ride up to their army)
  }
  const list = VIS, H = W.humans; let nVis = 0;
  for (let i=0;i<H.length;i++){ const p=H[i]; if (p.x*K>=vx0-8 && p.y*K>=vy0-4 && p.x*K<=vx1+8 && p.y*K<=vy1+16 && !indoors(p) && !inBarracks(p)) list[nVis++]=p; }   // (on screen first: the cheaper look)
  sortByY(list,nVis);
  for (let li=0;li<nVis;li++){ const p=list[li];
    walkers.at(p.id,p.x,p.y,now);   // (drawn gliding to where the simulation has him: walking, not hopping a step each tick)
    const rx=walkers.x*K, ry=walkers.y*K, dx=walkers.dx*K, moving=walkers.moving;
    let left = facing.get(p.id) ?? (p.id&1)===1;
    let foe = p.foe>=0 ? byId.get(p.foe) : undefined;
    if (!foe && p.kind===H_SOLDIER){ const a=aimed.get(p.id); if (a){ const f=now-a.t<=AIM_MS ? byId.get(a.foe) : undefined; if (f && f.hp>0) foe=f; else aimed.delete(p.id); } }   // (a second-row pike: the man he thrusts at)
    if (foe) left = foe.x<p.x;               // fighters face their enemy
    else if (moving && Math.abs(dx)>0.02) left = dx<0;
    facing.set(p.id,left);
    const kind = p.beggar ? 2 : p.kind===H_SOLDIER ? 1 : 0;
    // a blow landing knocks him back a little and flashes him white; swinging, he lunges at his enemy
    let px=0, py=0, flash=0;
    const bl=blows.get(p.id);
    if (bl){
      const age=now-bl.t;
      if (age>BLOW_MS) blows.delete(p.id);
      else if (age>=0){
        const at=bl.from>=0 ? byId.get(bl.from) : undefined, dx=at ? p.x-at.x : bl.dx, dy=at ? p.y-at.y : bl.dy, L=Math.sqrt(dx*dx+dy*dy)||1, k=(1-age/BLOW_MS)*1.8;
        px+=dx/L*k; py+=dy/L*k*0.6; flash=age<120 ? 1-age/120 : 0;
      }
    }
    const sw=swings.get(p.id), swAge=sw===undefined ? 1e9 : now-sw;
    if (swAge>SWING_MS) swings.delete(p.id);
    else if (foe && !p.arch){ const dx=foe.x-p.x, dy=foe.y-p.y, L=Math.sqrt(dx*dx+dy*dy)||1, k=Math.sin(swAge/SWING_MS*Math.PI)*Math.min(3,Math.max(1.8,L*K-7)); px+=dx/L*k; py+=dy/L*k*0.6; }   // (further for a pike thrust past the front rank)
    const striking = swAge<SWING_MS*0.8 || (kind===1 && p.cool>HIT_TICKS-3 && p.aim>=0);
    // just before a blow or a shot (its cooldown nearly run out, an enemy in hand), standing: the weapon drawn back (since v158; close up only)
    const winding = !striking && kind===1 && !moving && p.cool<=2 && (!!foe || p.aim>=0);
    const frame = striking && kind===1 ? 2 : winding ? 3 : moving ? (step ^ (p.id&1)) : 0;
    const look = ((p.id*7)&3) | (((p.id*13)%4)<<2);
    const wound = woundStage(kind===1 ? 1 : 0, p.hp, maxHp(p));
    // near death, a trail of blood for a few seconds as they stagger on
    if (wound===(kind===1 ? 2 : 1)){
      let b=bleeding.get(p.id); if (!b){ b=[now,0]; bleeding.set(p.id,b); }
      if (moving && now-b[0]<TRAIL_MS && now-b[1]>DROP_MS){ b[1]=now; addDrip(p.x+(Math.random()-0.5)*0.8,p.y); }
    } else bleeding.delete(p.id);
    const f4 = frame===3 ? 0 : frame;   // (the 4×8 figures have no wind-up)
    const spr = kind===1 && p.elite ? eliteSprite(p.o,p.elite,look,f4,left,wound) : personSprite(p.o,kind,look,f4,left,wound,spriteTier(p));
    const coat = kind===1 && p.elite ? ELITES[p.elite].skin.horse : undefined;   // (a mounted elite rides always, on a horse of its own coat)
    const bx = onGridX(rx+px)-2;
    let fy = onGridY(ry+py)+1;   // body's left column, and its feet row (on the screen's pixels: see onGridX)
    const mounted = (riding.has(p.id) || !!coat) && !!isLand[((p.y/2)|0)*TW+((p.x/2)|0)];
    // close up, in finer detail: twice the pixels at half the size, standing exactly where the 4×8 figure would (hires.ts)
    const hi = hiNow ? hiresSprite(p.o,hiresKey(kind,p.elite,spriteTier(p)),look,frame,left,wound,mounted) : undefined;
    if (mounted){   // on horseback: the horse beneath him, his feet on its back (close up, astride it)
      const hf=reduceMotion || (coat && !moving) ? 0 : ((now/120+p.id)|0)&1;
      if (hi){ ctx.drawImage(horseHires(p.o,hf,left,coat),bx+2-6,fy-8,12,9); fy-=HI_SEAT; }
      else { const hs=horseSprite(p.o,hf,left,coat); ctx.drawImage(hs,bx+2-6,fy-hs.height+1); fy-=HORSE_BACK; }
    }
    if (!isLand[((p.y/2)|0)*TW+((p.x/2)|0)]) drawBoat(ctx,bx+2,fy+1,left ? -1 : 1,reduceMotion ? 0 : ((now/500+p.id)|0)&1);   // on a sea lane: in a small boat
    const img = hi ?? spr, ix = hi ? hiX(bx,left) : left ? bx-(spr.width-BODY_X-4) : bx-BODY_X, top = hi ? fy-FEET_Y-HI_TOP : fy-FEET_Y;
    const dw = hi ? hi.width/2 : spr.width, dh = hi ? hi.height/2 : spr.height;
    ctx.drawImage(img, ix, top, dw, dh);
    // close up, a soldier's wounds as he loses his hit points: a mark of blood for each fifth gone (four at most), where depends on the man (since v158:
    // drawn over his figure, a few half-pixels, so no figure is made again for them)
    if (hi && kind===1 && p.hp<maxHp(p)){
      const k=Math.min(4,Math.floor((1-Math.max(0,p.hp)/maxHp(p))*5)); if (k>0){
        ctx.fillStyle='#8e1610';
        for (let j=0;j<k;j++){
          const [mx,my,tall]=WOUND_AT[(p.id+j*2)%WOUND_AT.length], cx=HI_OX+mx, X=left ? HCW-1-cx : cx;
          ctx.fillRect(ix+X/2,top+(HI_OY+my)/2,0.5,tall ? 1 : 0.5);
        }
      }
    }
    if (flash>0){ ctx.globalAlpha=flash*0.9; ctx.drawImage(flashOf(img), ix, top, dw, dh); ctx.globalAlpha=1; }
    if (kind!==0) { const x=lead.get(p.id); if (x) drawStandard(p.o,rankOf(x),bx,fy,left,now); continue; }
    if (p.brave>=1){   // up in arms: a pitchfork
      const tx=left ? bx-1 : bx+4; ctx.fillStyle=INK; ctx.fillRect(tx-1,fy-9,3,9);
      ctx.fillStyle='#8a6a40'; ctx.fillRect(tx,fy-7,1,7); ctx.fillStyle='#c9cdd1'; ctx.fillRect(tx,fy-8,1,1); ctx.fillRect(tx-1,fy-9,1,1); ctx.fillRect(tx+1,fy-9,1,1);
      continue;
    }
    // smiths wear a dark apron; at the forge the hammer rings on the anvil and sparks fly; they
    // carry a lump of copper there, and the finished armour to the barracks
    if (p.work>=0 && pType[p.work]===B_SMITHY){
      ctx.fillStyle='#2f2a27'; ctx.fillRect(bx+1,fy-4,2,3);
      if (p.task===TASK_FORGE){
        const up=reduceMotion ? 0 : ((now/200+p.id)|0)&1, tx=left ? bx-2 : bx+4;
        ctx.fillStyle=INK; ctx.fillRect(tx-1,fy-7+up*2,3,5);
        ctx.fillStyle='#7a5634'; ctx.fillRect(tx,fy-5+up*2,1,3);
        ctx.fillStyle='#5d656c'; ctx.fillRect(left ? tx-1 : tx,fy-6+up*2,2,1);
        if (up && !reduceMotion){ ctx.fillStyle='#ffd27a'; ctx.fillRect(tx+(left?-2:2),fy-3,1,1); ctx.fillStyle='#ff8a3c'; ctx.fillRect(tx+(left?-3:3),fy-4,1,1); }
        continue;
      }
      if (p.load===1){ box(bx,fy-11,4,3,'#a88a5e'); ctx.fillStyle='#7d6442'; ctx.fillRect(bx+1,fy-10,2,1); continue; }   // padded armour: quilted cloth (since v115)
      if (p.load>=2){ const steel=p.load===3 ? '#d4dbe1' : '#8d949b'; box(bx,fy-11,4,3,steel); ctx.fillStyle=styleOf(p.o).roof; ctx.fillRect(bx+1,fy-10,2,2); continue; }   // armour with the kingdom's colours
    }
    // doctors wear a white coat with a red cross on the chest (and run, bent forward, to a wounded man)
    if (p.work>=0 && pType[p.work]===B_HOSPITAL){
      ctx.fillStyle='#f4f1ea'; ctx.fillRect(bx,fy-5,4,4); ctx.fillStyle='#d8d4c8'; ctx.fillRect(bx,fy-2,4,1);
      ctx.fillStyle='#c0302a'; ctx.fillRect(bx+1,fy-4,2,1); ctx.fillRect(bx+(left ? 1 : 2),fy-5,1,3);
      continue;
    }
    // builders wear a leather cap; at work, a hammer rises and falls on the house
    if (p.work>=0 && pType[p.work]===B_GUILD){
      ctx.fillStyle=INK; ctx.fillRect(bx-1,fy-8,6,2);
      ctx.fillStyle='#d99a3e'; ctx.fillRect(bx,fy-8,4,1); ctx.fillRect(left ? bx-1 : bx+4,fy-7,1,1); ctx.fillStyle='#a8702a'; ctx.fillRect(bx,fy-7,4,1);
      if (p.task===TASK_FIX){
        const up=reduceMotion ? 0 : ((now/260+p.id)|0)&1, tx=left ? bx-2 : bx+4;
        ctx.fillStyle=INK; ctx.fillRect(tx-1,fy-8+up*2,3,5);
        ctx.fillStyle='#7a5634'; ctx.fillRect(tx,fy-6+up*2,1,3);
        ctx.fillStyle='#9aa0a6'; ctx.fillRect(left ? tx-1 : tx,fy-7+up*2,2,1);
        continue;
      }
      if (p.task===TASK_FIX_GO){ box(bx,fy-11,4,2,'#bdb6aa'); ctx.fillStyle='#d6d1c5'; ctx.fillRect(bx,fy-11,4,1); continue; }   // a dressed stone for the job
    }
    // scholars are wizards: a pointed hat with a star, a long purple robe and a white beard, a staff with a glowing orb at the station
    if (p.work>=0 && pType[p.work]===B_RESEARCH){
      ctx.fillStyle=INK; ctx.fillRect(bx-1,fy-9,6,2);
      ctx.fillStyle='#3a2c78'; ctx.fillRect(bx-1,fy-8,6,1); ctx.fillRect(bx,fy-10,4,1); ctx.fillRect(bx+1,fy-11,2,1); ctx.fillRect(bx+1,fy-12,1,1);
      ctx.fillStyle='#f2d27a'; ctx.fillRect(bx+2,fy-10,1,1);
      ctx.fillStyle='#4b3a8f'; ctx.fillRect(bx,fy-5,4,4); ctx.fillStyle='#34276a'; ctx.fillRect(bx,fy-2,4,1);
      ctx.fillStyle='#e8e6df'; ctx.fillRect(bx+1,fy-6,2,2);
      const tx=left ? bx-2 : bx+4, glow=reduceMotion ? 0 : ((now/400+p.id)|0)&1;
      ctx.fillStyle=INK; ctx.fillRect(tx-1,fy-10,3,10);
      ctx.fillStyle='#7a5634'; ctx.fillRect(tx,fy-8,1,8);
      ctx.fillStyle=glow ? '#d8f2ff' : '#7fd0ff'; ctx.fillRect(tx,fy-10,1,2);
      continue;
    }
    // working: a tool swings beside them
    if (p.task===TASK_HOME_BUILD){
      const up=reduceMotion ? 0 : ((now/220+p.id)|0)&1, tx=left ? bx-2 : bx+4;
      ctx.fillStyle=INK; ctx.fillRect(tx-1,fy-6+up,3,5);
      ctx.fillStyle='#7a5634'; ctx.fillRect(tx,fy-5+up,1,3);
      ctx.fillStyle='#c9cdd1'; ctx.fillRect(tx,fy-6+up,1,1); ctx.fillRect(left ? tx-1 : tx+1,fy-6+up,1,1);
    }
    // builders on their way to a house carry a plank
    if (p.task===TASK_HOME_GO){ box(bx-1,fy-10,6,1,PLANK); }
  }
}
/** Pools of blood under the fallen and the drops the wounded left, then the bodies themselves. */
/** Wounded soldiers: lying where they fell, no blood, and a cross over them: grey while nobody is coming, green once a doctor is on his way (the clock stops).
    Those in a hospital bed are drawn on the building. */
function drawWounded(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  for (const w of W.wounded){
    if (w.bed>=0) continue;
    const x=Math.round(w.x*K), y=Math.floor(w.y*K)+1; if (x<vx0-10||y<vy0-16||x>vx1+10||y>vy1+8) continue;
    const look=((w.id*7)&3) | (((w.id*13)%4)<<2);
    const hc=hiNow ? corpseHires(w.o,hiresKey(1,w.h.elite,spriteTier(w.h)),look,true) : undefined;
    if (hc) ctx.drawImage(hc,x-7+HI_CORPSE_X,y-7+HI_CORPSE_Y,hc.width/2,hc.height/2); else ctx.drawImage(corpseSprite(w.o,1,look,spriteTier(w.h),true),x-7,y-7);
    const green=w.medic>=0 || w.carried, c=green ? '#46c260' : '#a4a9ad', bob=green && !reduceMotion ? (((now/300)|0)&1) : 0;
    ctx.fillStyle=INK; ctx.fillRect(x-3,y-13-bob,7,3); ctx.fillRect(x-1,y-15-bob,3,7);
    ctx.fillStyle=c; ctx.fillRect(x-2,y-12-bob,5,1); ctx.fillRect(x,y-14-bob,1,5);
  }
}
/* ---------- blood (since v158): a hit close up throws a few drops, which fly, fall and stay a while as stains ----------
   Kept in a ring of SPL drops in typed arrays (no objects, nothing to collect); each drop's flight is worked out once when it is thrown
   (where and when it lands), so drawing it needs no step each frame, just its age. Only thrown for a hit on screen while zoomed in
   (SPLAT_ZOOM), so a great battle seen from afar costs nothing; the oldest drop gives way when the ring is full. */
const SPL=1024, SPLAT_ZOOM=2, G_SPL=70, STAIN_MS=9000;
const spX=new Float32Array(SPL), spY=new Float32Array(SPL), spVX=new Float32Array(SPL), spVY=new Float32Array(SPL), spVZ=new Float32Array(SPL), spH=new Float32Array(SPL);
const spT0=new Float64Array(SPL), spTL=new Float32Array(SPL), spLX=new Float32Array(SPL), spLY=new Float32Array(SPL);
let spHead=0, spLive=0;
/** A hit at (x,y) (simulation pixels, the victim's chest) from (fx,fy), landing `delay` ms from now (an arrow in flight): drops thrown away
    from the blow, more for a kill. */
export function noteSplat(x: number, y: number, kill: boolean, fx: number, fy: number, delay=0){
  if (cam.zoom<SPLAT_ZOOM) return;
  const rx=x*K, ry=y*K, vw=view.width/cam.zoom, vh=view.height/cam.zoom;
  if (rx<cam.x-16 || ry<cam.y-16 || rx>cam.x+vw+16 || ry>cam.y+vh+16) return;
  let dx=x-fx, dy=y-fy; const L=Math.sqrt(dx*dx+dy*dy); if (L<1e-6 || !isFinite(L)){ const a=Math.random()*Math.PI*2; dx=Math.cos(a); dy=Math.sin(a); } else { dx/=L; dy/=L; }
  const n=kill ? 9 : 4, t=performance.now()+delay;
  for (let k=0;k<n;k++){
    const i=spHead; spHead=(spHead+1)%SPL; if (spLive<SPL) spLive++;
    const a=Math.atan2(dy,dx)+(Math.random()-0.5)*1.4, sp=6+Math.random()*(kill ? 16 : 10), vz=8+Math.random()*14, h=2.5*K+Math.random()*K;
    const tl=(vz+Math.sqrt(vz*vz+2*G_SPL*h))/G_SPL;   // (when it lands, seconds)
    spX[i]=rx; spY[i]=ry+2*K; spVX[i]=Math.cos(a)*sp; spVY[i]=Math.sin(a)*sp*0.5; spVZ[i]=vz; spH[i]=h; spTL[i]=tl;
    spLX[i]=rx+spVX[i]*tl; spLY[i]=ry+2*K+spVY[i]*tl;
    spT0[i]=reduceMotion ? t-tl*1000 : t;   // (with less motion: only the stains)
  }
}
/** The drops: on the ground (stains, drawn under the people) or in the air (over them). Render pixels; a drop is half a map pixel, as
    fine as the people close up. */
function drawSplats(now: number, air: boolean, vx0: number, vy0: number, vx1: number, vy1: number){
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
function drawFallen(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  while (drips.length && now-drips[0].t0>DRIP_MS) drips.shift();
  while (corpses.length && now-corpses[0].t0>CORPSE_MS) corpses.shift();
  for (let i=0;i<drips.length;i++){ const d=drips[i];
    const x=Math.floor(d.x*K), y=Math.floor(d.y*K)+1; if (x<vx0||y<vy0||x>vx1||y>vy1) continue;
    const age=(now-d.t0)/DRIP_MS; ctx.globalAlpha=age<0.6 ? 0.85 : 0.85*(1-age)/0.4;
    ctx.fillStyle='#7e1410'; ctx.fillRect(x,y,1,1); if ((x+y)&1) ctx.fillRect(x+1,y,1,1);
  }
  for (let i=0;i<corpses.length;i++){ const c=corpses[i];
    const x=Math.round(c.x*K), y=Math.floor(c.y*K)+1; if (x<vx0-10||y<vy0-8||x>vx1+10||y>vy1+8) continue;
    const age=now-c.t0, fade=age>CORPSE_MS-5000 ? (CORPSE_MS-age)/5000 : 1, grow=Math.min(1,age/1600);
    // the pool spreads for a moment and then stays, dark and wide (no blood for those who died of want)
    if (!c.clean){
      ctx.globalAlpha=0.8*fade; ctx.fillStyle='#6e100c';
      const rx=Math.round(2+grow*4), ry=Math.round(1+grow*2);
      for (let j=-ry;j<=ry;j++){ const w=Math.round(rx*Math.sqrt(1-(j/(ry+0.5))**2)); ctx.fillRect(x-w,y+j,w*2+1,1); }
      ctx.fillStyle='#9a1a14'; ctx.fillRect(x-Math.max(1,rx-2),y-Math.max(0,ry-1),Math.max(1,rx-2)*2,1);
    }
    ctx.globalAlpha=fade;
    const hc=hiNow ? corpseHires(c.o,hiresKey(c.kind,c.elite,c.tier),c.look,c.clean) : undefined;
    if (hc) ctx.drawImage(hc,x-7+HI_CORPSE_X,y-7+HI_CORPSE_Y,hc.width/2,hc.height/2); else ctx.drawImage(corpseSprite(c.o,c.kind,c.look,c.tier,c.clean),x-7,y-7);
  }
  ctx.globalAlpha=1;
}

/* ---------- regions: their flags, and the regions of a claim or a war lit up ---------- */
const edges=new Map<number, number[]>(); let edgesFor: Int32Array | null=null;
/** The tiles on the edge of region r (cached for the map). */
function edgeOf(r: number){
  if (edgesFor!==RG.tiles){ edges.clear(); edgesFor=RG.tiles; }
  let e=edges.get(r); if (e) return e;
  e=[];
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW; if ((x>0 && region[t-1]!==r) || (x<TW-1 && region[t+1]!==r) || (t>=TW && region[t-TW]!==r) || (t+TW<TW*TH && region[t+TW]!==r)) e.push(t); }
  edges.set(r,e); return e;
}
/* Border lines as runs (since v202): of a border's tiles, those side by side in a row are one piece, the rest those one above another in a
   column. The squares drawn round the tiles of a run, each widened alike, make up exactly the run's own rectangle widened, so the lines are
   just the same (the Grand Ducat's line, its squares a little narrower than a tile close up, now without the hairline gaps between them),
   of a fraction of the pieces. Before, a square for every tile: a big kingdom's border thousands of them, each crossing
   every row of pixels it spans, the most of a frame's drawing over the overview of a world war (the Grand Ducat's glow, eight tiles wide,
   most of all). Each run four numbers: x0, y0, x1, y1 in tiles, inclusive; kept for the list of tiles it was made from. */
const runsKept=new WeakMap<object, Int32Array>();
function runsOf(e: Int32Array | number[]): Int32Array {
  let R=runsKept.get(e); if (R) return R;
  const s=Int32Array.from(e).sort(), n=s.length, out: number[]=[], single: number[]=[];
  for (let i=0;i<n;){
    let j=i; while (j+1<n && s[j+1]===s[j]+1 && s[j+1]%TW!==0) j++;
    if (j>i){ const y=(s[i]/TW)|0; out.push(s[i]%TW,y,s[j]%TW,y); } else single.push(s[i]);
    i=j+1;
  }
  single.sort((a,b) => a%TW-b%TW || a-b);
  for (let i=0;i<single.length;){
    let j=i; while (j+1<single.length && single[j+1]===single[j]+TW) j++;
    const x=single[i]%TW; out.push(x,(single[i]/TW)|0,x,(single[j]/TW)|0);
    i=j+1;
  }
  R=Int32Array.from(out); runsKept.set(e,R); return R;
}
/** Lights the edge of region r: a dark rim and a coloured line. */
function lightRegion(r: number, col: string, alpha: number, vx0: number, vy0: number, vx1: number, vy1: number){
  // (each a shape of all its squares, filled once: since v196; a drawing call a square before, two for every tile of the edge)
  const e=runsOf(edgeOf(r)); let n=0;   // (in runs: since v202)
  ctx.beginPath();
  for (let i=0;i<e.length;i+=4){ const x=e[i]*RS, y=e[i+1]*RS, x2=(e[i+2]+1)*RS, y2=(e[i+3]+1)*RS; if (x2<vx0||y2<vy0||x>vx1||y>vy1) continue; ctx.rect(x-1,y-1,x2-x+2,y2-y+2); n++; }
  if (!n) return;
  ctx.globalAlpha=alpha; ctx.fillStyle='rgba(14,10,8,0.7)'; ctx.fill();   // (a little darker than each square's was: overlapping, they darkened each other)
  ctx.beginPath();
  for (let i=0;i<e.length;i+=4){ const x=e[i]*RS, y=e[i+1]*RS, x2=(e[i+2]+1)*RS, y2=(e[i+3]+1)*RS; if (x2<vx0||y2<vy0||x>vx1||y>vy1) continue; ctx.rect(x,y,x2-x,y2-y); }
  ctx.fillStyle=col; ctx.fill();
  ctx.globalAlpha=1;
}
/* The player's rightful claims (since v123: the free land of a kingdom whose castle his side broke, half price to settle for a minute), as one
   picture, one pixel a map tile, over the claimed regions only: their edges green (since v196; since v201 the edges only, no tint over the
   land, which hid what was on it). It is made again
   only when land changes hands, at most every CLAIM_REDRAW_MS, and drawn as one image. Before, a square was drawn for every free tile of every
   claimed region and two for every tile of its edge, every frame: after a big kingdom fell, tens of thousands of calls a frame, for the whole
   minute, the most of each frame's time. */
const CLAIM_REDRAW_MS = 300;
let clC: HTMLCanvasElement | null=null, clG: CanvasRenderingContext2D | null=null, clKey=0, clVer=-1, clAt=-1e9, clX0=0, clY0=0, clW=0, clH=0;
const CL_EDGE=(245<<24)|(0x5a<<16)|(0xd8<<8)|0x4c;   // (a pixel as the canvas keeps it, alpha blue green red: #4cd85a at .96)
function claimLayer(now: number): boolean {
  if (W.rRight.length<=1) return false;
  const M=W.M; let key=0, n=0;
  for (let r=1;r<RG.n;r++) if (W.rRight[r*M+PLAYER]>W.tickN){ key=(key*31+r)|0; n++; }
  if (!n) return false;
  let ver=0; for (let o=1;o<M;o++) ver+=landVer[o];
  if (clC && key===clKey && (ver===clVer || now-clAt<CLAIM_REDRAW_MS)) return true;
  clKey=key; clVer=ver; clAt=now;
  let x0=TW, y0=TH, x1=-1, y1=-1;
  for (let r=1;r<RG.n;r++){ if (W.rRight[r*M+PLAYER]<=W.tickN) continue; for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW, y=(t/TW)|0; if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y; } }
  if (x1<x0) return false;
  clX0=x0; clY0=y0; clW=x1-x0+1; clH=y1-y0+1;
  if (!clC){ clC=document.createElement('canvas'); }
  if (clC.width<clW || clC.height<clH){ clC.width=Math.max(clC.width,clW); clC.height=Math.max(clC.height,clH); clG=null; }
  clG??=clC.getContext('2d')!;
  const img=clG.createImageData(clW,clH), b=new Uint32Array(img.data.buffer);
  for (let r=1;r<RG.n;r++){
    if (W.rRight[r*M+PLAYER]<=W.tickN) continue;
    const e=edgeOf(r); for (let i=0;i<e.length;i++){ const t=e[i]; b[(((t/TW)|0)-y0)*clW+(t%TW)-x0]=CL_EDGE; }
  }
  clG.clearRect(0,0,clC.width,clC.height); clG.putImageData(img,0,0);
  return true;
}
/** The regions the player has a stake in, lit: in its wars, its regions occupied by the enemy (red, pulsing) and the enemy's it occupies (gold);
    and, pointing at free land, the region a click would settle (white if it can be settled, faint red if it can't). */
function drawStakes(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  const pulse=reduceMotion ? 0.7 : 0.55+0.35*Math.sin(now/240), M=W.M;
  for (let r=1;r<RG.n;r++){
    const o=W.rOcc[r]; if (!o) continue; const w=W.rOwner[r];
    if (w===PLAYER && W.wars[PLAYER*M+o]) lightRegion(r,'#ff5a46',pulse,vx0,vy0,vx1,vy1);
    else if (o===PLAYER) lightRegion(r,W.rLegal[r] ? '#ffd23f' : '#c9c9c9',0.7,vx0,vy0,vx1,vy1);
  }
  // the player's rightful claims (since v123): the free land of a kingdom whose castle his side broke, its edges green while it is half price to settle
  if (claimLayer(now) && clC){
    const ix0=Math.max(clX0,Math.floor(vx0/RS)-1), iy0=Math.max(clY0,Math.floor(vy0/RS)-1), ix1=Math.min(clX0+clW,Math.ceil(vx1/RS)+1), iy1=Math.min(clY0+clH,Math.ceil(vy1/RS)+1);
    if (ix1>ix0 && iy1>iy0) ctx.drawImage(clC,ix0-clX0,iy0-clY0,ix1-ix0,iy1-iy0,ix0*RS,iy0*RS,(ix1-ix0)*RS,(iy1-iy0)*RS);
  }
  const t=hover.tile; if (t<0 || owner[t] || !isLand[t] || client.settling || client.placing) return;
  const r=region[t]; if (!r) return;
  lightRegion(r, settleProblem(PLAYER,r) ? '#ff8a7a' : '#ffffff', settleProblem(PLAYER,r) ? 0.35 : 0.75, vx0,vy0,vx1,vy1);
}
/* ---------- the kingdoms you have dealings with, outlined (since v103) ----------
   Allies' borders are green at all times; a kingdom in a crisis with you (either side's declaration, its 40 s running) has its borders
   flash red, and once the war is on they stay red. Each kingdom's border tiles are kept and worked out again only when its land changes. */
/* A kingdom's border tiles (for the lines of a war or an alliance), by region (since v187): each region's part kept, and worked out again only
   when a tile in it or beside it has changed hands (regVer, from the tiles' changes: noteOwnerChange); the whole border, the parts in order of
   region, is the same list as one pass over all its regions gave, and is a new list (so its lines are made again) only when a part changed.
   Before, any change to its land (an occupation, a ferry lane too) went over every tile of every region it held. */
let regVer=new Uint32Array(0);
/** Tile t changed hands: its region's and its neighbours' regions' borders may have changed. */
export function noteOwnerChange(t: number){
  if (regVer.length!==RG.n) regVer=new Uint32Array(RG.n);
  const x=t%TW; regVer[region[t]]++;
  if (x>0) regVer[region[t-1]]++; if (x<TW-1) regVer[region[t+1]]++; if (t>=TW) regVer[region[t-TW]]++; if (t+TW<TW*TH) regVer[region[t+TW]]++;
}
type KEdge = { v: number; t: Int32Array; parts: (Int32Array | null)[]; pv: Uint32Array; world: unknown; tiles: Int32Array };
const kEdge=new Map<number, KEdge>(), EBUF: number[]=[];
function kingdomEdge(o: number){
  let c=kEdge.get(o); if (c && c.v===landVer[o] && c.world===W.nations && c.tiles===RG.tiles) return c.t;
  if (regVer.length!==RG.n) regVer=new Uint32Array(RG.n);
  if (!c || c.world!==W.nations || c.tiles!==RG.tiles || c.pv.length!==RG.n){ c={ v:-1, t:new Int32Array(0), parts:new Array<Int32Array | null>(RG.n).fill(null), pv:new Uint32Array(RG.n), world:W.nations, tiles:RG.tiles }; kEdge.set(o,c); }
  let changed=c.v===-1, total=0;
  for (let r=1;r<RG.n;r++){
    if (W.rCount[r*W.M+o]<=0){ if (c.parts[r]){ c.parts[r]=null; changed=true; } continue; }   // (every region it has land in, settled or still settling)
    let p=c.parts[r];
    if (!p || c.pv[r]!==regVer[r]){
      let n=0;
      for (let i=RG.start[r];i<RG.start[r+1];i++){
        const t=RG.tiles[i]; if (owner[t]!==o) continue; const x=t%TW;
        if ((x>0 && owner[t-1]!==o) || (x<TW-1 && owner[t+1]!==o) || (t>=TW && owner[t-TW]!==o) || (t+TW<TW*TH && owner[t+TW]!==o)) EBUF[n++]=t;
      }
      let same=!!p && p.length===n; if (same) for (let k=0;k<n;k++) if (p![k]!==EBUF[k]){ same=false; break; }
      if (!same){ p=new Int32Array(n); for (let k=0;k<n;k++) p[k]=EBUF[k]; c.parts[r]=p; changed=true; }
      c.pv[r]=regVer[r];
    }
    total+=p!.length;
  }
  if (changed){ const t=new Int32Array(total); let k=0; for (let r=1;r<RG.n;r++){ const p=c.parts[r]; if (p){ t.set(p,k); k+=p.length; } } c.t=t; }
  c.v=landVer[o]; return c.t;
}
/** How kingdom o stands with the player, for its border and its name: 'ally', 'war', 'crisis' or null. */
export function standing0(o: number): 'ally' | 'war' | 'crisis' | null {
  if (o===PLAYER || !W.nations[o]?.alive || !W.nations[PLAYER]) return null;
  if (atWar(PLAYER,o)) return 'war';
  if (inCrisis(PLAYER,o) || inCrisis(o,PLAYER)) return 'crisis';
  if (allied(PLAYER,o)) return 'ally';
  return null;
}
/** The sign by a kingdom's name: crossed swords on red for a war (flashing while it is a crisis), two linked rings on green for an ally. */
function relationSign(st: 'ally' | 'war' | 'crisis', x: number, y: number, r: number, now: number){
  // (what it changes, put back after: since v189, no save and restore, each an object for the collector; the path is not part of either)
  const ga=ctx.globalAlpha, fs=ctx.fillStyle, ss=ctx.strokeStyle, lw=ctx.lineWidth, lc=ctx.lineCap;
  if (st==='crisis' && !reduceMotion && Math.sin(now/180)<=0) ctx.globalAlpha=0.35;
  ctx.fillStyle=st==='ally' ? '#2f9e47' : '#c8281e'; ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.lineWidth=Math.max(1.5,r*0.22);
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle='#ffffff'; ctx.lineCap='round'; ctx.lineWidth=Math.max(1.2,r*0.2);
  if (st==='ally'){ const k=r*0.34; ctx.beginPath(); ctx.arc(x-k*0.75,y,k,0,Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.arc(x+k*0.75,y,k,0,Math.PI*2); ctx.stroke(); }
  else {
    const k=r*0.55; ctx.beginPath(); ctx.moveTo(x-k,y-k); ctx.lineTo(x+k,y+k); ctx.moveTo(x+k,y-k); ctx.lineTo(x-k,y+k); ctx.stroke();   // the blades
    const g=r*0.28; ctx.beginPath(); ctx.moveTo(x+k-g,y+k+g*0.2); ctx.lineTo(x+k+g*0.2,y+k-g); ctx.moveTo(x-k+g,y+k+g*0.2); ctx.lineTo(x-k-g*0.2,y+k-g); ctx.stroke();   // the guards
  }
  ctx.globalAlpha=ga; ctx.fillStyle=fs; ctx.strokeStyle=ss; ctx.lineWidth=lw; ctx.lineCap=lc;
}
let relZoom=0;
function drawRelations(now: number, zoom: number, vx0: number, vy0: number, vx1: number, vy1: number){
  if (kEdge.size>256) kEdge.clear();
  const zooming=zoom!==relZoom; relZoom=zoom;
  const flash=reduceMotion ? 0.8 : Math.sin(now/180)>0 ? 0.95 : 0.25;
  const w=Math.max(RS,2.2/zoom), pad=(w-RS)/2;   // (a line that stays a couple of screen pixels wide however far out)
  const wide=worldWar() || (W.gd.phase===GD_WON && !!W.gd.side[PLAYER]), M=W.M;   // (and after it: the two sides are still each one coalition)
  for (let o=1;o<W.nations.length;o++){
    const st=standing0(o); if (!st) continue;
    if (wide && !W.contact[PLAYER*M+o]) continue;   // (a world war: only the kingdoms at the player's borders, not half the map in lines; since v200)
    const col=st==='ally' ? '#4fe06a' : '#ff3b2f', a=st==='crisis' ? flash : 0.9;
    const e=kingdomEdge(o);
    // (the border's squares as two paths, made again only when the border or the zoom changes, and each filled with one call: since v182,
    // two calls for every square of it every frame, thousands for a big kingdom)
    let P=relPaths.get(o);
    // (while the zoom is moving, lines made for a zoom within 8% of it are kept: a few hundredths of a pixel off, and made again exactly once it
    // rests; since v187, made again every frame of a zoom, thousands of squares)
    if (!P || P.e!==e || (P.zoom!==zoom && (!zooming || Math.abs(P.zoom-zoom)>zoom*0.08))){
      const dark=new Path2D(), lit=new Path2D();
      const R=runsOf(e);   // (in runs: since v202)
      for (let i=0;i<R.length;i+=4){ const x=R[i]*RS, y=R[i+1]*RS, rw=(R[i+2]-R[i])*RS+w, rh=(R[i+3]-R[i+1])*RS+w; dark.rect(x-pad-1/zoom,y-pad-1/zoom,rw+2/zoom,rh+2/zoom); lit.rect(x-pad,y-pad,rw,rh); }
      P={ e, zoom, dark, lit }; relPaths.set(o,P);
    }
    void vx0; void vy0; void vx1; void vy1;   // (the canvas leaves out what is off screen itself)
    ctx.globalAlpha=a*0.7; ctx.fillStyle='rgba(10,8,6,1)'; ctx.fill(P.dark);
    ctx.globalAlpha=a; ctx.fillStyle=col; ctx.fill(P.lit);
  }
  ctx.globalAlpha=1;
}
const relPaths=new Map<number, { e: Int32Array; zoom: number; dark: Path2D; lit: Path2D }>();
/* ---------- the Grand Ducat on the map (since v200) ----------
   The claimant's land ringed in gold, the Grand Ducat's for good; from the rising, the Grand Rival's in crimson: a wide soft glow that
   breathes, and a bright line on it. The two paths are made as the relations' are, again only when the border or the zoom changes. */
const gdPaths=new Map<number, { e: Int32Array; zoom: number; glow: Path2D; line: Path2D }>();
function drawGrandEdges(now: number, zoom: number){
  const g=W.gd; if (!grandOn() || g.phase<GD_CLAIM) return;
  const zooming=zoom!==gdZoom; gdZoom=zoom;
  const breathe=reduceMotion ? 0.7 : 0.55+0.45*Math.sin(now/520);
  const leads=g.phase===GD_WON ? [g.winner] : g.phase>=GD_RALLY ? [g.ducat, g.rival] : [g.ducat];
  for (let i=0;i<leads.length;i++){
    const o=leads[i]; if (!o || !W.nations[o]?.alive) continue;
    const e=kingdomEdge(o), gold=o===g.ducat || (g.phase===GD_WON && o===g.winner);
    let P=gdPaths.get(o);
    if (!P || P.e!==e || (P.zoom!==zoom && (!zooming || Math.abs(P.zoom-zoom)>zoom*0.08))){
      const wg=Math.max(RS*2.2,7/zoom), pg=(wg-RS)/2, wl=Math.max(RS*0.9,2.6/zoom), pl=(wl-RS)/2, glow=new Path2D(), line=new Path2D();
      const R=runsOf(e);   // (in runs: since v202)
      for (let i=0;i<R.length;i+=4){ const x=R[i]*RS, y=R[i+1]*RS, dx=(R[i+2]-R[i])*RS, dy=(R[i+3]-R[i+1])*RS; glow.rect(x-pg,y-pg,dx+wg,dy+wg); line.rect(x-pl,y-pl,dx+wl,dy+wl); }
      P={ e, zoom, glow, line }; gdPaths.set(o,P);
    }
    ctx.globalAlpha=0.28*breathe; ctx.fillStyle=gold ? '#ffcf3a' : '#ff3048'; ctx.fill(P.glow);
    ctx.globalAlpha=0.6+0.35*breathe; ctx.fillStyle=gold ? '#ffe680' : '#ff7084'; ctx.fill(P.line);
  }
  if (gdPaths.size>8) for (const k of [...gdPaths.keys()]) if (!leads.includes(k)) gdPaths.delete(k);
  ctx.globalAlpha=1;
}
let gdZoom=0;
/** The crown over the claimant's (the Grand Ducat's) name, the crossed swords on crimson over the Grand Rival's: s the size. */
function grandBadge(o: number, x: number, y: number, s: number, now: number){
  const g=W.gd, crown=o===g.ducat || (g.phase===GD_WON && o===g.winner);
  const ga=ctx.globalAlpha, fs=ctx.fillStyle, ss=ctx.strokeStyle, lw=ctx.lineWidth, lj=ctx.lineJoin, lc=ctx.lineCap;
  const lift=reduceMotion ? 0 : Math.sin(now/600)*s*0.06;
  y+=lift;
  if (crown){
    const w=s*1.375, h=s, x0=x-w/2, y0=y-h/2, X=(k: number) => x0+w*k/22, Y=(k: number) => y0+h*k/16;
    ctx.lineJoin='round'; ctx.lineWidth=Math.max(1.5,s*0.1); ctx.strokeStyle='rgba(30,18,2,.95)';
    ctx.beginPath(); ctx.moveTo(X(1),Y(4.5)); ctx.lineTo(X(6),Y(9.5)); ctx.lineTo(X(11),Y(1.5)); ctx.lineTo(X(16),Y(9.5)); ctx.lineTo(X(21),Y(4.5)); ctx.lineTo(X(19),Y(14)); ctx.lineTo(X(3),Y(14)); ctx.closePath();
    ctx.rect(X(3),Y(14),X(19)-X(3),Y(16)-Y(14));
    ctx.stroke(); ctx.fillStyle='#ffd23f'; ctx.fill();
    ctx.fillStyle='#fff3b0'; ctx.beginPath(); ctx.arc(X(1.6),Y(3.6),s*0.1,0,Math.PI*2); ctx.arc(X(11),Y(1.6),s*0.1,0,Math.PI*2); ctx.arc(X(20.4),Y(3.6),s*0.1,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#c2273d'; ctx.beginPath(); ctx.arc(X(11),Y(10.5),s*0.09,0,Math.PI*2); ctx.fill();
  } else {
    const r=s*0.55;
    ctx.fillStyle='#b8182e'; ctx.strokeStyle='rgba(30,4,8,.95)'; ctx.lineWidth=Math.max(1.5,r*0.2);
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle='#ffe0a0'; ctx.lineCap='round'; ctx.lineWidth=Math.max(1.2,r*0.2);
    const k=r*0.55, q=r*0.28;
    ctx.beginPath(); ctx.moveTo(x-k,y-k); ctx.lineTo(x+k,y+k); ctx.moveTo(x+k,y-k); ctx.lineTo(x-k,y+k);
    ctx.moveTo(x+k-q,y+k+q*0.2); ctx.lineTo(x+k+q*0.2,y+k-q); ctx.moveTo(x-k+q,y+k+q*0.2); ctx.lineTo(x-k-q*0.2,y+k-q); ctx.stroke();
  }
  ctx.globalAlpha=ga; ctx.fillStyle=fs; ctx.strokeStyle=ss; ctx.lineWidth=lw; ctx.lineJoin=lj; ctx.lineCap=lc;
}
/** Does kingdom o wear a badge on the map? */
function badged(o: number){ const g=W.gd; if (!grandOn() || g.phase<GD_CLAIM) return false; return g.phase===GD_WON ? o===g.winner : o===g.ducat || (g.phase>=GD_RALLY && o===g.rival); }
/** Every region's flag on its pole, in its kingdom's colours, as high as it stands (a region being taken has it half down; an occupied one, none). */
/* ---------- regions in a flag: occupations ----------
   A region occupied is crossed with diagonal bands of its occupier's flag (as in Victoria 3), over the hatching in its colour. One that is
   cut off from its occupier (landlocked: it would go back to its owner whatever the peace, war.ts updateLegal) is drawn otherwise: its
   flag greyed and broken into a checker of crossed bands, so it reads at a glance as held but not to be kept; it turns into the plain
   bands as soon as it is joined to ground the occupier can keep. Each is drawn once into a small canvas, a pixel a tile (the flag
   repeating every 12 by 8 tiles), and kept; on the map it is stretched over the region's box. */
const regionBox=new Map<number, [number, number, number, number]>();
const regionArt=new Map<number, HTMLCanvasElement>(), artCode=new Map<string, number>();   // (by a number made of region, flag and look: since v190, a string made for every region drawn every frame before)
let artFor: Int32Array | null=null;
function boxOf(r: number){
  let b=regionBox.get(r);
  if (!b){ let x0=TW, y0=TH, x1=-1, y1=-1; for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW, y=(t/TW)|0; if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y; } b=[x0,y0,x1,y1]; regionBox.set(r,b); }
  return b;
}
function regionArtOf(r: number, code: string, bands: boolean, cut=false){
  if (artFor!==RG.tiles){ regionBox.clear(); regionArt.clear(); artFor=RG.tiles; }
  let ci=artCode.get(code); if (ci===undefined){ ci=artCode.size; artCode.set(code,ci); }
  const key=((ci*RG.n+r)*2+(bands ? 1 : 0))*2+(cut ? 1 : 0); let c=regionArt.get(key);
  if (c) return c;
  const [x0,y0,x1,y1]=boxOf(r), w=x1-x0+1, h=y1-y0+1;
  c=document.createElement('canvas'); c.width=Math.max(1,w); c.height=Math.max(1,h);
  const g=c.getContext('2d')!, img=g.createImageData(c.width,c.height), px=flagPixels(code).map(hex => hexRGB(hex));
  for (let i=RG.start[r];i<RG.start[r+1];i++){
    const t=RG.tiles[i], x=t%TW, y=(t/TW)|0;
    if (cut){ if ((((x+y)>>2)&1)===(((x-y+4096)>>2)&1)) continue; }   // (cut off: a checker of crossed bands, four tiles a side)
    else if (bands && ((x+y)>>3)&1) continue;   // (the bands: eight tiles wide, eight apart)
    let [cr,cg,cb]=px[(y%FLAG_H)*FLAG_W+(x%FLAG_W)]; const o=((y-y0)*c.width+(x-x0))*4;
    if (cut){ const l=(cr*0.3+cg*0.59+cb*0.11)*0.55+40; cr=cg=cb=l; }   // (greyed: held, but not to be kept)
    img.data[o]=cr; img.data[o+1]=cg; img.data[o+2]=cb; img.data[o+3]=255;
  }
  g.putImageData(img,0,0); regionArt.set(key,c);
  return c;
}
function drawRegionFlags(vx0: number, vy0: number, vx1: number, vy1: number){
  const draw=(r: number, code: string, bands: boolean, alpha: number, cut: boolean) => {
    const [x0,y0,x1,y1]=boxOf(r); if ((x1+1)*RS<vx0 || (y1+1)*RS<vy0 || x0*RS>vx1 || y0*RS>vy1) return;
    ctx.globalAlpha=alpha; ctx.imageSmoothingEnabled=false;
    ctx.drawImage(regionArtOf(r,code,bands,cut),x0*RS,y0*RS,(x1-x0+1)*RS,(y1-y0+1)*RS);
  };
  for (let r=1;r<RG.n;r++){ const o=W.rOcc[r]; if (o && W.nations[o]){ const cut=!W.rLegal[r]; draw(r,W.nations[o].code,true,cut ? 0.6 : 0.5,cut); } }
  ctx.globalAlpha=1;
}
/** The settlers' boats on their way to an island (sim/territory.ts): a small boat, its kingdom's flag flying over it. */
function drawSettlerBoats(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  for (const b of W.boats){
    const x=b.x*K, y=b.y*K; if (x<vx0-20 || y<vy0-20 || x>vx1+20 || y>vy1+20) continue;
    const face=b.path.length>=2 ? Math.sign(b.path[0]-b.x) || 1 : 1;
    drawBoat(ctx,x,y,face,reduceMotion ? 0 : ((now/500)|0)&1);
    const n=W.nations[b.o]; if (n){ ctx.fillStyle=INK; ctx.fillRect(x,y-14,1,9); ctx.imageSmoothingEnabled=false; ctx.drawImage(flagImage(n.code),x+1,y-14,8,5); }
  }
}
const embList: number[]=[]; let embAt=-1e9, embWorld: unknown=null;
const embWave=(now: number) => reduceMotion ? 0 : ((now/400)|0)&1;   // (with the regions' flags, since v191: 450 ms before, the flags' layer drawn again at each of two flutters)
/** The embassies on screen that fly a flag, into embShown; how many. */
function embCollect(vx0: number, vy0: number, vx1: number, vy1: number){
  // (the embassies only, since v182: their plots found again every half second of the game, or as soon as the match changes; since v164 every
  // plot in view was looked at every frame, the whole map's at the overview; before, every building of every kingdom)
  if (W.tickN<embAt || W.tickN-embAt>=10 || embWorld!==W.nations){ embAt=W.tickN; embWorld=W.nations; embList.length=0; for (let q=0;q<pType.length;q++) if (pType[q]===B_EMBASSY) embList.push(q); }
  const qx0=Math.max(0,Math.floor((vx0-20-29*(PS/16))/PS)), qy0=Math.max(0,Math.floor((vy0-20)/PS)), qx1=Math.min(PW-1,Math.floor((vx1+20)/PS)), qy1=Math.min(PH-1,Math.floor((vy1+20)/PS));
  let ne=0;
  for (let k=0;k<embList.length;k++){
    const q=embList[k], qx=q%PW, qy=(q/PW)|0; if (qx<qx0 || qx>qx1 || qy<qy0 || qy>qy1) continue;
    if (pType[q]!==B_EMBASSY || pBurn[q]>0 || !W.nations[pOwner[q]]?.alive) continue;
    const p=pEmb[q], P=p ? W.nations[p] : undefined; if (!P) continue;
    const x=(q%PW)*PS+29*(PS/16), y=((q/PW)|0)*PS;
    if (x<vx0-20 || y<vy0-20 || x>vx1+20 || y>vy1+20) continue;
    embShown[ne++]=q;
  }
  return ne;
}
/** The first ne embassies of embShown, their flags flying with flutter `wave`, onto g. */
function embDraw(g: CanvasRenderingContext2D, ne: number, wave: number){
  if (!ne) return;
  // (the dark frames all one shape, filled once, then the flags: since v186, two drawing calls an embassy before, some two hundred and forty a
  // frame over the overview; no two embassies' flags come near enough to overlap, so it looks the same)
  g.imageSmoothingEnabled=false;
  g.fillStyle=INK; g.beginPath();
  for (let k=0;k<ne;k++){ const q=embShown[k]; g.rect((q%PW)*PS+29*(PS/16)+1,((q/PW)|0)*PS-1+wave,12,9); }
  g.fill(); g.beginPath();
  for (let k=0;k<ne;k++){ const q=embShown[k]; g.drawImage(flagImage(W.nations[pEmb[q]].code),(q%PW)*PS+29*(PS/16)+2,((q/PW)|0)*PS+wave,10,7); }
}
/** Over each embassy, on its pole, the flag of the country it serves (an embassy serving nobody yet: a bare pole). */
function drawEmbassyFlags(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  if (flEmb){ if (flEmbN>0){ ctx.imageSmoothingEnabled=false; ctx.fillStyle=INK; } return; }   // (drawn in the flags' layer: drawFlags; the drawing state as drawing them leaves it)
  embDraw(ctx,embCollect(vx0,vy0,vx1,vy1),embWave(now));
}
const embShown: number[]=[];   // (the embassies drawn this frame)
/** A region's flag pole, 10×20 pixels from a corner one left of the pole and 19 above the ground: with the flag `code` (none: bare, the
    region occupied) flying `dy` pixels above the ground, `wave` its flutter. Kept once made. */
const poles=new Map<number, HTMLCanvasElement>(), codeNo=new Map<string, number>();
function flagPole(code: string, dy: number, wave: number){
  let ci=codeNo.get(code); if (ci===undefined){ ci=codeNo.size; codeNo.set(code,ci); }
  const key=(ci*64+dy+32)*2+wave; let c=poles.get(key);   // (a number, since v185: a string made for every pole every frame before)
  if (!c){
    c=document.createElement('canvas'); c.width=10; c.height=20; const g=c.getContext('2d')!; g.imageSmoothingEnabled=false;
    g.fillStyle=INK; g.fillRect(0,0,3,20);
    g.fillStyle='#7a5634'; g.fillRect(1,1,1,18);
    g.fillStyle='#e8c860'; g.fillRect(1,0,1,1);
    if (code){
      const t=dy+19;
      g.fillStyle=INK; g.fillRect(2,t-1,8,6);
      paintSmallFlag(g,code,3,t,false);
      g.fillStyle=INK; g.globalAlpha=0.3; g.fillRect(8,t+1+wave,1,2); g.globalAlpha=1;
    }
    if (poles.size>4000) poles.clear();
    poles.set(key,c);
  }
  return c;
}
let capR=new Uint8Array(0);
// each region's pole as last drawn, and what it showed (its kingdom, the flag's height, its flutter): looked up again only when that changes
let poleAt: (HTMLCanvasElement | undefined)[]=[], poleLook=new Float64Array(0), poleNations: unknown=null;
/* ---------- the flags as one picture while the camera rests (since v189) ----------
   Zoomed out, every region's flag is on screen: some six hundred small pictures drawn every frame, the biggest part of drawing the overview.
   While the camera rests they are drawn into a layer the size of the screen, with the same transform, and the layer is drawn instead: one
   picture a frame. The layer is drawn again when anything in it would change: a flag's look (kingdom, height, flutter) or place, a bar or
   its seconds, which flags are shown, the camera; and once a second whatever happens. The same pixels as drawing each flag on the map. */
/* (since v192 two layers, one for each of the flags' two flutters: with one, every flag changed at each flutter, and the whole layer was drawn
   again two or three times a second. Each keeps what it shows, per region the pole's look and tile, and the embassies' flags; where a few
   flags changed, it is drawn again there alone: the pixels they cover cleared, and whatever touches them drawn again in the same order,
   clipped to them. The same pixels as drawing it all) */
type FlagLayer={ c: HTMLCanvasElement; g: CanvasRenderingContext2D; ok: boolean; at: number; look: Float64Array; tile: Int32Array; en: number; eq: number[]; ec: number[] };
const flL: FlagLayer[]=[];
const flStale=() => { for (let k=0;k<flL.length;k++) flL[k].ok=false; };
/** Flags changed in a layer beyond which it is drawn again whole. */
const FL_PATCH_MAX=24;
let flDirty=new Int32Array(FL_PATCH_MAX*2+4), flAt=0;
let flCamZ=NaN, flCamX=NaN, flCamY=NaN, flW=0, flH=0, flStill=0;
let flLook=new Float64Array(0), flTile=new Int32Array(0);
/** Flags on screen from which the layer is used: fewer are drawn on the map one by one, fewer pixels than the layer's picture the size of the
    screen (where the canvas is drawn without a graphics card, every one of them by the processor). */
const FL_LAYER_MIN=160;
let flEmb=false, flEmbN=-1;   // (the embassies' flags in the layer: drawn there this frame; how many)
const FLAG_FONT='600 6px "Barlow Semi Condensed", sans-serif', FLAG_EDGE='rgba(8,14,22,.9)';
/** Region r's flag on its pole at (x,gy), and the bar over it while it goes down or up, drawn on g. */
function flagAt(g: CanvasRenderingContext2D, r: number, x: number, gy: number, pc: HTMLCanvasElement){
  g.drawImage(pc,x-1,gy-19);
  flagBar(g,r,x,gy);
}
/** Region r's bar over its flag at (x,gy) while the flag goes down or up, drawn on g (since v191 apart from the flag: the layer below keeps the
    flags, the bars, changing many times a second, are drawn over it). */
function flagBar(g: CanvasRenderingContext2D, r: number, x: number, gy: number){
  const v=W.rFlagV[r];
  if (v){   // the flag going down (an invader sits in the region) or up (its owner takes it back): a bar of how far it has gone, and the time left
    const f=W.rOcc[r] && v<0 ? 1-W.rTake[r] : W.rFlag[r], left=(v<0 ? f/-v : (1-f)/v)/(GAME_SPEED*10), bw=22, bx=x-bw/2+1, by=gy-27;
    g.fillStyle=INK; g.fillRect(bx-1,by-1,bw+2,5);
    g.fillStyle='#2a1d14'; g.fillRect(bx,by,bw,3);
    g.fillStyle=v<0 ? '#ff6a4a' : '#7fd06a'; g.fillRect(bx,by,Math.round(bw*(v<0 ? 1-f : f)),3);
    g.font=FLAG_FONT; g.textAlign='center'; g.textBaseline='bottom';
    const secs=Math.ceil(left), fk=v<0 ? -1-secs : 1+secs, txt=fluxText.get(fk) ?? fluxText.set(fk,tr(`${v<0 ? '▼' : '▲'} ${secs} s`)); g.lineWidth=2; g.strokeStyle=FLAG_EDGE; g.strokeText(txt,x+1,by-1); g.fillStyle=v<0 ? '#ffb3a0' : '#c8f0b8'; g.fillText(txt,x+1,by-1);   // (the outline and the letters in one language: v151 filled them in English)
  }
}
/** Every region's flag (see flagAt), each on the map or all through the layer, onto g. */
function drawRegionPoles(g: CanvasRenderingContext2D){
  for (let r=1;r<RG.n;r++){ if (flLook[r]<0) continue; const f=flTile[r]; flagAt(g,r,(f%TW)*RS+2,((f/TW)|0)*RS+RS,poleAt[r]!); }
}
/** The flags alone (into the layer), or the bars alone (over it). */
function drawRegionPolesOnly(g: CanvasRenderingContext2D){
  for (let r=1;r<RG.n;r++){ if (flLook[r]<0) continue; const f=flTile[r]; g.drawImage(poleAt[r]!,(f%TW)*RS+2-1,((f/TW)|0)*RS+RS-19); }
}
function drawRegionBars(g: CanvasRenderingContext2D){
  for (let r=1;r<RG.n;r++){ if (flLook[r]<0 || !W.rFlagV[r]) continue; const f=flTile[r]; flagBar(g,r,(f%TW)*RS+2,((f/TW)|0)*RS+RS); }
}
/** The layer g drawn again where the map's rectangle (wx0,wy0)-(wx1,wy1) falls: those pixels (and one more round them) cleared, and every
    flag and embassy whose pixels touch them drawn again, clipped to them, in the order of drawing the whole layer. */
function flPatch(g: CanvasRenderingContext2D, zoom: number, vx0: number, vy0: number, wx0: number, wy0: number, wx1: number, wy1: number, ne: number, wave: number){
  const X0=Math.floor((wx0-vx0)*zoom)-1, Y0=Math.floor((wy0-vy0)*zoom)-1, X1=Math.ceil((wx1-vx0)*zoom)+1, Y1=Math.ceil((wy1-vy0)*zoom)+1;
  const hit=(ax0: number, ay0: number, ax1: number, ay1: number) => Math.ceil((ax1-vx0)*zoom)+1>X0 && Math.floor((ax0-vx0)*zoom)-1<X1 && Math.ceil((ay1-vy0)*zoom)+1>Y0 && Math.floor((ay0-vy0)*zoom)-1<Y1;
  g.save();
  g.setTransform(1,0,0,1,0,0); g.clearRect(X0,Y0,X1-X0,Y1-Y0); g.beginPath(); g.rect(X0,Y0,X1-X0,Y1-Y0); g.clip();
  g.setTransform(zoom,0,0,zoom,-vx0*zoom,-vy0*zoom); g.imageSmoothingEnabled=false; g.globalAlpha=1;
  for (let r=1;r<RG.n;r++){ if (flLook[r]<0) continue; const f=flTile[r], x=(f%TW)*RS+2, gy=((f/TW)|0)*RS+RS; if (hit(x-1,gy-19,x+9,gy+1)) g.drawImage(poleAt[r]!,x-1,gy-19); }
  if (ne){
    let any=false; g.fillStyle=INK; g.beginPath();
    for (let k=0;k<ne;k++){ const q=embShown[k], ex=(q%PW)*PS+29*(PS/16)+1, ey=((q/PW)|0)*PS-1+wave; if (hit(ex,ey,ex+12,ey+9)){ g.rect(ex,ey,12,9); any=true; } }
    if (any){ g.fill(); g.beginPath(); for (let k=0;k<ne;k++){ const q=embShown[k], ex=(q%PW)*PS+29*(PS/16)+1, ey=((q/PW)|0)*PS-1+wave; if (hit(ex,ey,ex+12,ey+9)) g.drawImage(flagImage(W.nations[pEmb[q]].code),ex+1,ey+1,10,7); } }
  }
  g.restore();
}
function drawFlags(now: number, zoom: number, vx0: number, vy0: number, vx1: number, vy1: number){
  const wave=reduceMotion ? 0 : ((now/400)|0)&1;
  ctx.imageSmoothingEnabled=false;
  if (poleLook.length!==RG.n || poleNations!==W.nations){ poleAt=new Array(RG.n); poleLook=new Float64Array(RG.n).fill(-1); poleNations=W.nations; flStale(); }   // (a new match)
  if (flLook.length!==RG.n){ flLook=new Float64Array(RG.n); flTile=new Int32Array(RG.n); flStale(); }
  if (capR.length!==RG.n) capR=new Uint8Array(RG.n); else capR.fill(0);   // (the capitals' regions, once a frame: since v164, a look at every kingdom for each region)
  for (let i=1;i<W.nations.length;i++){ const n=W.nations[i]; if (n.alive && n.capTile>=0) capR[region[n.capTile]]=1; }
  const w=view.width, h=view.height;
  if (zoom!==flCamZ || vx0!==flCamX || vy0!==flCamY || w!==flW || h!==flH){ flCamZ=zoom; flCamX=vx0; flCamY=vy0; flW=w; flH=h; flStill=0; flStale(); }
  else if (flStill<9) flStill++;
  // what each region shows: its pole's look and tile (none: -1), and whether any bar is shown
  let shown=0, lastBar='';
  for (let r=1;r<RG.n;r++){
    const o=W.rOwner[r], f=RG.flag[r];
    let look=-1;
    if (o && f>=0 && !capR[r]){   // (a capital's region has no flag: its castle stands for it)
      const x=(f%TW)*RS+2, gy=((f/TW)|0)*RS+RS;
      if (!(x<vx0-12||gy<vy0||x>vx1+12||gy-20>vy1)){
        // the pole and its flag as one picture, made once for each flag, height and flutter (since v152: the same pixels, from six drawing calls
        // a flag every frame before, over every region on screen)
        const up=!W.rOcc[r], dy=up ? Math.round(gy-17+(1-W.rFlag[r])*12)-gy : 0; look=up ? ((o*64+dy+32)*2+wave)*2+1 : wave*2;
        let pc=poleAt[r]; if (poleLook[r]!==look || !pc){ pc=flagPole(up ? W.nations[o].code : '',dy,wave); poleAt[r]=pc; poleLook[r]=look; }
        shown++;
        if (W.rFlagV[r]) lastBar='y';
      }
    }
    flLook[r]=look; flTile[r]=f;
  }
  flEmb=false;
  if (flStill<2 || shown<FL_LAYER_MIN){ drawRegionPoles(ctx); flStale(); }   // (the camera moving, or few flags: each drawn on the map, cheaper than the layer's picture the size of the screen)
  else {
    // (the embassies' flags in the layer too, since v191: drawn next, over the regions' flags, the layer keeps them in the same order)
    const ne=embCollect(vx0,vy0,vx1,vy1), ew=embWave(now);
    let L=flL[ew];   // (the flutter of the embassies' flags and of the regions': the same)
    if (!L){ const c=document.createElement('canvas'); L={ c, g:c.getContext('2d')!, ok:false, at:0, look:new Float64Array(0), tile:new Int32Array(0), en:-1, eq:[], ec:[] }; flL[ew]=L; }
    if (L.c.width!==w || L.c.height!==h){ L.c.width=w; L.c.height=h; L.ok=false; }
    if (L.look.length!==RG.n){ L.look=new Float64Array(RG.n); L.tile=new Int32Array(RG.n); L.ok=false; }
    let full=!L.ok || now-L.at>4000 || ne!==L.en, nd=0;
    if (!full) for (let k=0;k<ne;k++){ const q=embShown[k]; if (L.eq[k]!==q || L.ec[k]!==pEmb[q]){ full=true; break; } }
    if (!full) for (let r=1;r<RG.n;r++){
      if (L.look[r]===flLook[r] && L.tile[r]===flTile[r]) continue;
      if (nd>=FL_PATCH_MAX*2){ full=true; break; }
      if (L.look[r]>=0) flDirty[nd++]=L.tile[r];   // (where it was, and where it is)
      if (flLook[r]>=0) flDirty[nd++]=flTile[r];
    }
    const g=L.g;
    L.look.set(flLook); L.tile.set(flTile);
    if (full){
      L.en=ne; for (let k=0;k<ne;k++){ const q=embShown[k]; L.eq[k]=q; L.ec[k]=pEmb[q]; }
      g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,w,h);
      g.setTransform(zoom,0,0,zoom,-vx0*zoom,-vy0*zoom); g.imageSmoothingEnabled=false; g.globalAlpha=1;
      g.lineJoin=ctx.lineJoin; g.lineCap=ctx.lineCap; g.miterLimit=ctx.miterLimit;
      drawRegionPolesOnly(g); embDraw(g,ne,ew); L.ok=true; L.at=now; flAt++;
    } else for (let k=0;k<nd;k++){ const f=flDirty[k], x=(f%TW)*RS+2, gy=((f/TW)|0)*RS+RS; flPatch(g,zoom,vx0,vy0,x-1,gy-19,x+9,gy+1,ne,ew); }
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(L.c,0,0); ctx.setTransform(zoom,0,0,zoom,-vx0*zoom,-vy0*zoom);   // (the map's transform again, as render set it: no save and restore, each an object for the collector)
    if (lastBar) drawRegionBars(ctx);   // (the bars and their seconds over the flags, each frame)
    flEmb=true; flEmbN=ne;
  }
  // a castle under siege: how much of it still stands, in a bar over its keep
  for (let i=1;i<W.nations.length;i++){
    const n=W.nations[i]; if (!n.alive || n.capTile<0 || !W.siege[i]) continue;
    const q=n.capPlot, x=(q%PW)*8*K, y=((q/PW)|0)*8*K-6; if (x<vx0-40||y<vy0-10||x>vx1+40||y>vy1+10) continue;
    // its two archers on the walls, bows drawn, facing the besiegers
    let foe: import('../sim/state').Army | undefined; { const A=W.armies, b=W.siege[i]; for (let j=0;j<A.length;j++) if (A[j].o===b && A[j].mode!==A_HOME){ foe=A[j]; break; } }
    // (its two archers where castleArchers puts them, without the lists: since v191)
    const ccx=(q%PW)*8+8, ccy=((q/PW)|0)*8+8;
    for (let k=0;k<2;k++){ const ax=k ? ccx+5.5 : ccx-5.5, ay=ccy-3;
      const left=foe ? foe.x<ax : k===0, frame=((W.tickN-W.siegeFrom[i])/PHASE_TICKS|0)%2===0 && !reduceMotion && ((now/400)|0)%2===k ? 2 : 0;
      const spr=personSprite(i,1,(i*5+k)&15,frame,left,0,4), bx=Math.round(ax*K)-2, fy=Math.floor(ay*K)+1, ix=left ? bx-(spr.width-BODY_X-4) : bx-BODY_X;
      const hi=cam.zoom>=HI_ZOOM ? hiresSprite(i,'t4',(i*5+k)&15,frame || 3,left) : undefined;   // (close up, the bow always drawn: half between shots)
      if (hi) ctx.drawImage(hi,hiX(bx,left),fy-FEET_Y-HI_TOP,hi.width/2,hi.height/2); else ctx.drawImage(spr,ix,fy-FEET_Y);
    }
    const w=Math.round(16*K), left=Math.max(0,1-pHp[q]/bldHp(q));
    ctx.fillStyle=INK; ctx.fillRect(x-1,y-1,w+2,5);
    ctx.fillStyle='#5a1a14'; ctx.fillRect(x,y,w,3);
    ctx.fillStyle=left>0.5 ? '#7fd06a' : left>0.25 ? '#ffd23f' : '#ff5a3c'; ctx.fillRect(x,y,Math.round(w*left),3);
  }
}

/** Screen (CSS) pixels a map tile must cover for the picture's tiles to be drawn (since v160 4, a pixel of the picture to a pixel of the
    screen at least: 2.5 before, where the picture was shrunk, its pixel art shimmering as the zoom moved, and a big screen needed so many tiles
    at the switch that they were made and let go again frame after frame). */
export const DETAIL_CSS = 4;
/** ...and below DETAIL_CSS, down to FAR_CSS, the far picture: the picture's copy made half as big (render/tiles.ts, since v193), so the map
    keeps its look twice as far out as before; below it the overview (which began at DETAIL_CSS before v193: a zoom out of a little over a
    half from the view a match begins at, and the map turned into its overview). */
export const FAR_CSS = 2;
/** Milliseconds a frame may spend making tiles, of the picture and far, those on screen first (since v160). Since v193 a tile is made in
    steps of a millisecond or less (render/tiles.ts), over as many frames as it takes, what is under it shown meanwhile: before, a tile was
    made whole, 3 to 20 ms (four times that on a slow machine), and the first one missing was always made, the frame late however long it
    took. AHEAD_MS: what a frame on time may spend on tiles ahead of the view, none of them on screen. */
const TILE_MS = 5, AHEAD_MS = 3, TILE_MOVING_MS = 3, AHEAD_MOVING_MS = 1.5;   // (the MOVING ones: while the camera moves, since v196)
let lastRenderAt = 0, workUntil = 0, built = false;   // (when the last frame was drawn; the time this frame's tile work must end by; a tile got made this frame)
/** The tiles of the picture on screen, made if need be (nearest the middle first, until workUntil), into SH_CX/SH_CY/SH_T (nShown of
    them; SH_T undefined where one isn't ready yet), and shownAll: none missing. (Kept from frame to frame since v188: a list of pairs and of
    objects was made, and sorted with a function, every frame before; the same order, a stable sort by the same distance.) */
const SH_CX: number[]=[], SH_CY: number[]=[], SH_D: number[]=[], SH_T: (Tile | undefined)[]=[];
let nShown=0, shownAll=true;
/** The chunks (tiles' places) in the view, nearest its middle first, into SH_CX/SH_CY; how many. */
function chunksOnScreen(vx0: number, vy0: number, vx1: number, vy1: number){
  const cx0=Math.max(0,Math.floor(vx0/CH)), cy0=Math.max(0,Math.floor(vy0/CH)), cx1=Math.min(tileCols()-1,Math.floor(vx1/CH)), cy1=Math.min(tileRows()-1,Math.floor(vy1/CH));
  const mx=(vx0+vx1)/2/CH-0.5, my=(vy0+vy1)/2/CH-0.5;
  let n=0;
  for (let cy=cy0;cy<=cy1;cy++) for (let cx=cx0;cx<=cx1;cx++){
    const d=(cx-mx)**2+(cy-my)**2; let k=n++;
    while (k>0 && SH_D[k-1]>d){ SH_D[k]=SH_D[k-1]; SH_CX[k]=SH_CX[k-1]; SH_CY[k]=SH_CY[k-1]; k--; }   // (after any as near: stable)
    SH_D[k]=d; SH_CX[k]=cx; SH_CY[k]=cy;
  }
  return n;
}
function tilesOnScreen(vx0: number, vy0: number, vx1: number, vy1: number){
  const n=chunksOnScreen(vx0,vy0,vx1,vy1);
  let all=true;
  for (let k=0;k<n;k++){
    const cx=SH_CX[k], cy=SH_CY[k];
    let t=tileAt(cx,cy);
    if (performance.now()<workUntil){
      if (!t) t=startTile(cx,cy);
      if (!isReady(t) && buildTile(t,workUntil)) built=true;
    }
    if (t) t.seen=frame;
    if (t && isReady(t)) SH_T[k]=t; else { SH_T[k]=undefined; all=false; }
  }
  for (let k=n;k<nShown;k++) SH_T[k]=undefined;   // (no tile let go is held on to here)
  nShown=n; shownAll=all;
}
/** The far tiles on screen (since v193), made if need be, nearest the middle first, until workUntil, into SH_CX/SH_CY and FA_T (nFar of
    them; undefined where one isn't made yet: the overview shows there meanwhile); then, with time left, those stale made again (shown as
    they were till then). farAll: none missing. */
const FA_T: (Far | undefined)[]=[];
let nFar=0, farAll=true;
function farOnScreen(vx0: number, vy0: number, vx1: number, vy1: number){
  const n=chunksOnScreen(vx0,vy0,vx1,vy1);
  let all=true;
  for (let k=0;k<n;k++){
    const cx=SH_CX[k], cy=SH_CY[k];
    let f=farAt(cx,cy);
    if (!f && performance.now()<workUntil) f=buildFar(cx,cy,workUntil);
    if (f) seeFar(f); else all=false;
    FA_T[k]=f;
  }
  // the stale ones, nearest first, each only where it changed and at most once a second (since v196: each made again whole before, frame
  // after frame, late in a game the biggest part of the far picture's cost)
  for (let k=0;k<n && performance.now()<workUntil;k++) if (FA_T[k] && farIsStale(SH_CX[k],SH_CY[k])) refreshFar(SH_CX[k],SH_CY[k],workUntil);
  for (let k=n;k<nFar;k++) FA_T[k]=undefined;
  nFar=n; farAll=all;
}
/** Close up (the picture's tiles on screen), the far copies of those tiles kept fresh, a quick copy each, a millisecond's worth a frame:
    zooming out, the far picture is there at once (since v193). */
function farFromShown(){
  const until=Math.min(workUntil,performance.now()+1);
  for (let k=0;k<nShown;k++){
    const t=SH_T[k]; if (!t) continue;
    const f=farAt(t.cx,t.cy);
    if (f && !farIsStale(t.cx,t.cy)){ seeFar(f); continue; }
    if (performance.now()>=until) break;
    if (f){ refreshFar(t.cx,t.cy,until); seeFar(f); } else buildFar(t.cx,t.cy,until);   // (stale: the part that changed copied, since v196)
  }
}
/** The rectangle (render pixels) work ahead is done in, and the point it is done nearest first from: close up (or over the far picture),
    the view and half a view more each way, at most the view at the switch below (zs: zoom there); over the overview, or over the far
    picture toward the picture close up, the view at the switch above (zs) round the point zoomed about, the pointer, or the middle. */
let AX0=0, AY0=0, AX1=0, AY1=0, AFX=0, AFY=0;
function aheadRect(ring: boolean, w: number, h: number, zoom: number, zs: number){
  if (ring){
    const mx=Math.max(CH*0.75,Math.min(w/zoom/2,w/zs/2-w/zoom/2)), my=Math.max(CH*0.75,Math.min(h/zoom/2,h/zs/2-h/zoom/2));
    AX0=cam.x-mx; AX1=cam.x+w/zoom+mx; AY0=cam.y-my; AY1=cam.y+h/zoom+my; AFX=cam.x+w/zoom/2; AFY=cam.y+h/zoom/2;
  } else {
    const ax=cam.zt ? cam.zsx : hover.mouse ? hover.sx : w/2, ay=cam.zt ? cam.zsy : hover.mouse ? hover.sy : h/2;
    const wx=cam.x+ax/zoom, wy=cam.y+ay/zoom; AFX=wx; AFY=wy;   // (the point zoomed about stays put: the view at the switch is round it)
    AX0=wx-ax/zs; AX1=AX0+w/zs; AY0=wy-ay/zs; AY1=AY0+h/zs;
  }
}
/** The chunk in the ahead rectangle nearest its point for which want(cx,cy) holds, as cy*cols+cx; -1 if none. */
function nearestAhead(want: (cx: number, cy: number) => boolean){
  const cx0=Math.max(0,Math.floor(AX0/CH)), cy0=Math.max(0,Math.floor(AY0/CH)), cx1=Math.min(tileCols()-1,Math.floor(AX1/CH)), cy1=Math.min(tileRows()-1,Math.floor(AY1/CH));
  let best=-1, bd=Infinity;
  for (let cy=cy0;cy<=cy1;cy++) for (let cx=cx0;cx<=cx1;cx++){ if (!want(cx,cy)) continue; const d=((cx+0.5)*CH-AFX)**2+((cy+0.5)*CH-AFY)**2; if (d<bd){ bd=d; best=cy*tileCols()+cx; } }
  return best;
}
const farWanted = (cx: number, cy: number) => !farAt(cx,cy);   // (missing only, since v196: a stale one is brought up to date once it is on screen)
const tileWanted = (cx: number, cy: number) => { const t=tileAt(cx,cy); return !t || !isReady(t); };
/** Far tiles ahead (since v193), until `until`: over the overview those on screen once the far picture begins; over the far picture a ring
    round the view. Kept within three quarters of the far tiles kept. */
function farAhead(ring: boolean, w: number, h: number, zoom: number, dpr: number, until: number){
  if (farCount_()>=farCap()*0.75) return;
  aheadRect(ring,w,h,zoom,FAR_CSS*dpr/RS);
  for (let k=0;k<4 && performance.now()<until;k++){
    const best=nearestAhead(farWanted); if (best<0) return;
    const f=buildFar(best%tileCols(),(best/tileCols())|0,until); if (f) seeFar(f); else return;
  }
}
/** Tiles of the picture ahead (since v160), until `until`: close up a ring round the view; over the far picture, once near enough the
    switch, those on screen when it is passed. Kept within three quarters of the tiles kept, so none made ahead is let go for another. */
function tilesAhead(ring: boolean, w: number, h: number, zoom: number, dpr: number, until: number){
  if (tileCount()>=tileCap()*0.75) return;
  const zd=DETAIL_CSS*dpr/RS;
  if (!ring && zoom<zd/2.5) return;
  aheadRect(ring,w,h,zoom,zd);
  for (let k=0;k<4 && performance.now()<until;k++){
    const best=nearestAhead(tileWanted); if (best<0) return;
    const cx=best%tileCols(), cy=(best/tileCols())|0, t=tileAt(cx,cy) ?? startTile(cx,cy);
    t.seen=frame;
    if (buildTile(t,until)) built=true; else return;
  }
}

/** Where each outbid counter stands, by region (since v124): moved to its border's middle every BID_MOVE_MS. */
const bidAt=new Map<number, { x: number; y: number; fx: number; fy: number; tx: number; ty: number; t: number }>();
const BID_MOVE_MS = 3000;
const OV_BLEND = 0.5;   // screen pixels a map tile covers over the switch to the overview, through which the two fade into each other (1.5 over 4 before v193)
const NAME_FADE = 0.75;  // ...and below the switch, over which the overview's names fade out
const ARMY_FADE = 1.5;  // screen pixels a map tile covers over the picture close up through which the armies' flags fade in (the men too small to make out)

/** The lettering of kingdom i's name at about `px` pixels (since v150): a player's chosen face (core/fonts.ts), sized so the name runs as
    wide as in the game's own lettering (a wide face smaller, a narrow one a little bigger); the game's own for bots, and while a face loads. */
const fontFit=new Map<string, number>();
const nfF: (NameFont | undefined)[]=[], nfPx: number[]=[], nfName: string[]=[], nfW: number[]=[], nfOut: string[]=[];
/** nameFont's last answer for each kingdom, while its lettering, size and name stay (since v191: before, a few new strings for each name every frame) */
function nameFont(i: number, px: number, name: string, weight: number): string {
  const f=fontById(client.fonts[i]);
  if (nfF[i]===f && nfPx[i]===px && nfName[i]===name && nfW[i]===weight) return nfOut[i];
  const out=nameFont0(f,px,name,weight);
  if (!f.id || fontReady(f)){ nfF[i]=f; nfPx[i]=px; nfName[i]=name; nfW[i]=weight; nfOut[i]=out; }   // (not kept while the face loads: asked again)
  return out;
}
function nameFont0(f: NameFont, px: number, name: string, weight: number): string {
  if (!f.id || !fontReady(f)) return `${weight} ${px|0}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`;
  const key=f.id+'|'+name;
  let r=fontFit.get(key);
  if (r===undefined){
    ctx.font=`${weight} 100px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; const a=ctx.measureText(name).width;
    ctx.font=fontCss(f,100); const b=ctx.measureText(name).width;
    r=b>0 ? clamp(a/b,0.62,1.2) : 1; fontFit.set(key,r);
  }
  return fontCss(f,Math.max(1,(px*r)|0));
}

/** The overview's kingdom names (since v124): each over the biggest block of its land (overview.ts), along its length on a gentle curve,
    its letters spread out, its flag above. Screen space. */
type NameCell = { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number };
const nameArt=new Map<number, { L: NameLay; fv: number; font: string; text: string; stroke: string; fill: string; z: number; c: HTMLCanvasElement; cells: NameCell[]; code: string; dpr: number; flag: boolean }>();
/** Do two layouts of a name put its letters in the same places (its look, as drawn: since v187 compared field by field, instead of a string
    made of them all for every name, every frame)? */
const same = (a: number, b: number) => a===b || (a!==a && b!==b);
const sameLay = (A: NameLay, B: NameLay) => A===B || (same(A.a0,B.a0) && same(A.a1,B.a1) && same(A.c0,B.c0) && same(A.c1,B.c1) && same(A.c2,B.c2) && same(A.mx,B.mx) && same(A.my,B.my) && same(A.ux,B.ux) && same(A.uy,B.uy) && same(A.h,B.h));
/** The screen point of a name's axis at a, at zoom z, into LXY (no pair, no function made: since v187). */
const LXY=new Float64Array(2);
function layAt(L: NameLay, a: number, z: number, camX: number, camY: number){ const b=L.c0+L.c1*a+L.c2*a*a; LXY[0]=((L.mx+L.ux*a-L.uy*b)*RS+RS/2-camX)*z; LXY[1]=((L.my+L.uy*a+L.ux*b)*RS+RS/2-camY)*z; }
let fontsVer=0; try { document.fonts.addEventListener('loadingdone',() => { fontsVer++; }); } catch { /* no font loading events */ }   // (a face that came in late: the names are drawn again in it)
// (since v160 a name's canvas is drawn for one zoom and scaled to the zoom shown: zooming, every name was drawn again letter by letter every
// frame, most of the work of a frame of zooming over the overview. While the zoom moves, a name keeps the canvas it has as long as it is
// within NAME_SLACK of the size shown, and is drawn again at one of a few zooms, a step of 2^(1/4) apart; once the zoom has stopped, at
// the zoom itself, so a name at rest is sharp. At most NAME_BUILDS are drawn again in a frame)
const NAME_STEPS = 4, NAME_SLACK = 1.45, NAME_BUILDS = 3, NAME_REST_MS = 180, NAME_ROW = 4096;
/** Names drawn again (for ?perf): how many, how many because their look or lay changed, and their pixels. */
export const nameStats = { builds: 0, stale: 0, px: 0 };
let zoomSeen = 0, zoomMovedAt = 0;
/** How many letters s has, as [...s].length counts them (a pair of surrogates one), without making the list: since v191. */
function cpLen(s: string){ let n=0; for (let k=0;k<s.length;k++){ const c=s.charCodeAt(k); if (c>=0xDC00 && c<=0xDFFF && k>0){ const p=s.charCodeAt(k-1); if (p>=0xD800 && p<=0xDBFF) continue; } n++; } return n; }
function drawLandNames(alpha: number, now: number){
  if (nameArt.size>W.nations.length+8) nameArt.clear();
  const w=SV.w, h=SV.h, zoom=SV.zoom, camX=cam.x, camY=cam.y, dpr=SV.dpr, N=W.nations;
  if (zoom!==zoomSeen){ zoomSeen=zoom; zoomMovedAt=now; }
  const moving=now-zoomMovedAt<NAME_REST_MS, zt=moving ? Math.pow(2,Math.round(Math.log2(zoom)*NAME_STEPS)/NAME_STEPS) : zoom;
  let builds=0; ctx.globalAlpha=alpha; nFlags=0;
  for (let i=1;i<N.length;i++){
    const n=N[i]; if (!n?.alive) continue; const L=nameLay(i); if (!L) continue;
    const fs=L.h*RS*zoom; if (fs<2*dpr) continue;   // (every kingdom's, however small: since v157 a small one's may be too small to read)
    layAt(L,L.a0,zoom,camX,camY); const x0=LXY[0], y0=LXY[1]; layAt(L,L.a1,zoom,camX,camY); const x1=LXY[0], y1=LXY[1]; layAt(L,(L.a0+L.a1)/2,zoom,camX,camY); const xm=LXY[0], ym=LXY[1], pad=fs*2;
    if (Math.max(x0,x1,xm)<-pad || Math.min(x0,x1,xm)>w+pad || Math.max(y0,y1,ym)<-pad || Math.min(y0,y1,ym)>h+pad) continue;
    const st=client.state==='play' ? standing0(i) : null, traitor=isTraitor(i);
    const own=trName(n.name), text=own===L.name || (fontById(client.fonts[i]).lower && cpLen(own)===cpLen(L.name)) ? own : L.name;   // (blackletter as typed)
    const stroke=traitor ? 'rgba(70,0,0,.9)' : 'rgba(8,14,22,.72)', fill=traitor ? '#ff5a4a' : i===PLAYER ? '#ffe27a' : st==='ally' ? '#a6efb0' : st ? '#ffb2a4' : '#f4f1e8';
    // the name's letters, drawn once into a canvas of their own and kept while nothing about them changes (since v152): moving the map only
    // moves the name, so a frame draws it with one image; before, every frame measured, stroked and filled each letter of every name
    const font=client.fonts[i];
    let art=nameArt.get(i);
    const stale=!art || art.fv!==fontsVer || art.font!==font || art.text!==text || art.stroke!==stroke || art.fill!==fill || art.code!==n.code || art.dpr!==dpr || !sameLay(art.L,L), off=art ? zoom/art.z : 1;
    if (art && !stale) art.L=L;   // (the same look laid out again: kept, and compared with the newest from now on)
    if (stale || (art!.z!==zt && (!moving || off>NAME_SLACK || off<1/NAME_SLACK) && builds<NAME_BUILDS)){
      builds++;
      const atZ=(a: number, z: number): [number, number] => { const b=L.c0+L.c1*a+L.c2*a*a; return [((L.mx+L.ux*a-L.uy*b)*RS+RS/2-camX)*z, ((L.my+L.uy*a+L.ux*b)*RS+RS/2-camY)*z]; };
      const zb=zt, fb=L.h*RS*zb, lettering=nameFont(i,fb,text,700), atB=(a: number) => atZ(a,zb), [bxm,bym]=atB((L.a0+L.a1)/2);
      ctx.font=lettering;
      const cs=[...text], ws=cs.map(c => ctx.measureText(c).width), tot=ws.reduce((p,q) => p+q,0) || 1, lw=Math.max(2,fb*0.14), gh=fb*1.3+2*lw+4;
      // each letter's place on the curve, its angle, and the box round it turned that way
      const P: [number, number, number, number, number][]=[]; let cum=0, bx0=Infinity, by0=Infinity, bx1=-Infinity, by1=-Infinity, cellArea=0;
      for (let k=0;k<ws.length;k++){
        const a=L.a0+(L.a1-L.a0)*(cum+ws[k]/2)/tot; cum+=ws[k];
        const [px,py]=atB(a), [qx,qy]=atB(a+0.5), ang=Math.atan2(qy-py,qx-px);
        const gw=ws[k]+2*lw+4, ca=Math.abs(Math.cos(ang)), sa=Math.abs(Math.sin(ang)), bw=Math.ceil(gw*ca+gh*sa)+2, bh=Math.ceil(gw*sa+gh*ca)+2;
        P.push([px,py,ang,bw,bh]);
        if (!cs[k].trim()) continue;
        bx0=Math.min(bx0,px-bw/2); by0=Math.min(by0,py-bh/2); bx1=Math.max(bx1,px+bw/2); by1=Math.max(by1,py+bh/2); cellArea+=bw*bh;
      }
      if (bx0>bx1){ bx0=bx1=bxm; by0=by1=bym; }
      // (since v160 a name that runs aslant or bends is kept letter by letter, each in a box of its own in a strip, and drawn letter by
      // letter where it goes: the one box round the whole of such a name was mostly empty, and scaled while zooming, every pixel of it was
      // blended, many times the work of the letters. A name that runs straight and level is kept whole, one image to draw)
      const whole=(Math.ceil(bx1)+2-Math.floor(bx0))*(Math.ceil(by1)+2-Math.floor(by0))<=cellArea*1.5;
      // (since v192 a name kept whole keeps its flag too, over its middle, framed, as it is drawn on the map: the two one image. A name kept
      // letter by letter has its flag drawn apart, after all the names, as before)
      const ffh=clamp(fb*0.7,Math.min(10*dpr,fb*1.2),52*dpr), ffw=Math.round(ffh*1.5), ffx=bxm-ffw/2, ffy=bym-fb*0.62-ffh, ffm=1.5*dpr;
      if (whole){ bx0=Math.min(bx0,ffx-ffm); by0=Math.min(by0,ffy-ffm); bx1=Math.max(bx1,ffx+ffw+ffm); by1=Math.max(by1,ffy+ffh+ffm); }
      const ox=Math.floor(bx0)-1, oy=Math.floor(by0)-1, cw=Math.ceil(bx1)+1-ox, chh=Math.ceil(by1)+1-oy;
      const c=art?.c ?? document.createElement('canvas'), cells: NameCell[]=[];
      const put: [number, number][]=[];   // where each letter's middle goes in the canvas
      if (whole){ c.width=Math.max(1,cw); c.height=Math.max(1,chh); cells.push({ sx:0, sy:0, sw:c.width, sh:c.height, dx:Math.round(ox-bxm), dy:Math.round(oy-bym) }); for (const q of P) put.push([q[0]-ox,q[1]-oy]); }
      else {
        // (since v192 the letters next to each other that fit in one box not much emptier than their own, a run of them, kept and drawn as
        // one: a bending name drawn with a few images, not one a letter; the letters keep their places in it)
        let X=0, Y=0, rowH=0, maxW=0;   // (rows of at most NAME_ROW pixels: no canvas wider than a graphics card takes)
        for (let k=0;k<cs.length;k++) put.push([0,0]);
        let k=0;
        while (k<cs.length){
          if (!cs[k].trim()){ k++; continue; }
          let rx0=P[k][0]-P[k][3]/2, ry0=P[k][1]-P[k][4]/2, rx1=P[k][0]+P[k][3]/2, ry1=P[k][1]+P[k][4]/2, area=P[k][3]*P[k][4], e=k+1;
          for (let j=k+1;j<cs.length;j++){
            if (!cs[j].trim()) continue;
            const [px,py,,bw,bh]=P[j];
            const ux0=Math.min(rx0,px-bw/2), uy0=Math.min(ry0,py-bh/2), ux1=Math.max(rx1,px+bw/2), uy1=Math.max(ry1,py+bh/2), ua=area+bw*bh;
            if ((ux1-ux0)*(uy1-uy0)>ua*1.5 || ux1-ux0>NAME_ROW-8) break;
            rx0=ux0; ry0=uy0; rx1=ux1; ry1=uy1; area=ua; e=j+1;
          }
          const qx=Math.floor(rx0)-1, qy=Math.floor(ry0)-1, bw=Math.ceil(rx1)+1-qx, bh=Math.ceil(ry1)+1-qy;
          if (X>0 && X+bw>NAME_ROW){ Y+=rowH; X=0; rowH=0; }
          for (let m=k;m<e;m++) if (cs[m].trim()) put[m]=[X+P[m][0]-qx,Y+P[m][1]-qy];
          cells.push({ sx:X, sy:Y, sw:bw, sh:bh, dx:Math.round(qx-bxm), dy:Math.round(qy-bym) });   // (whole pixels: the letters keep together as the map moves)
          X+=bw; rowH=Math.max(rowH,bh); maxW=Math.max(maxW,X);
          k=e;
        }
        c.width=Math.max(1,maxW); c.height=Math.max(1,Y+rowH);
      }
      const g=c.getContext('2d')!;
      g.font=lettering; g.textAlign='center'; g.textBaseline='middle'; g.globalAlpha=0.92; g.lineWidth=lw; g.lineJoin='round'; g.strokeStyle=stroke; g.fillStyle=fill;
      for (let k=0;k<cs.length;k++){ if (!cs[k].trim()) continue; g.save(); g.translate(put[k][0],put[k][1]); g.rotate(P[k][2]); g.strokeText(cs[k],0,0); g.fillText(cs[k],0,0); g.restore(); }
      if (whole){ g.globalAlpha=1; g.fillStyle='rgba(8,14,22,.8)'; g.fillRect(ffx-ox-ffm,ffy-oy-ffm,ffw+2*ffm,ffh+2*ffm); drawFlag(g,n.code,ffx-ox,ffy-oy,ffw,ffh); }
      art={ L, fv:fontsVer, font, text, stroke, fill, z:zb, c, cells, code:n.code, dpr, flag:whole }; nameArt.set(i,art);
      nameStats.builds++; nameStats.px+=c.width*c.height; if (stale) nameStats.stale++;
    }
    const A=art!, s=zoom/A.z;
    const C=A.cells;
    if (s===1){ ctx.imageSmoothingEnabled=false; const rx=Math.round(xm), ry=Math.round(ym); for (let k=0;k<C.length;k++){ const q=C[k]; ctx.drawImage(A.c,q.sx,q.sy,q.sw,q.sh,rx+q.dx,ry+q.dy,q.sw,q.sh); } }
    else { ctx.imageSmoothingEnabled=true; for (let k=0;k<C.length;k++){ const q=C[k]; ctx.drawImage(A.c,q.sx,q.sy,q.sw,q.sh,xm+q.dx*s,ym+q.dy*s,q.sw*s,q.sh*s); } }
    // the Grand Ducat's crown, or the rival's swords, over the name's flag (since v200)
    if (badged(i)){ const fh=clamp(fs*0.7,Math.min(10*dpr,fs*1.2),52*dpr), bs=clamp(fh*0.95,12*dpr,40*dpr), j=nBadges++; badgeO[j]=i; badgeXY[j*3]=xm; badgeXY[j*3+1]=ym-fs*0.62-fh-bs*0.75; badgeXY[j*3+2]=bs; }
    // the flag over the middle of the name, drawn once all the names are (since v160: one kind of drawing after another, not the two in turn)
    if (A.flag) continue;
    const fh=clamp(fs*0.7,Math.min(10*dpr,fs*1.2),52*dpr), fw=Math.round(fh*1.5);
    { const j=nFlags++; flagCodes[j]=n.code; flagBox[j*4]=xm-fw/2; flagBox[j*4+1]=ym-fs*0.62-fh; flagBox[j*4+2]=fw; flagBox[j*4+3]=fh; }
  }
  ctx.imageSmoothingEnabled=false; ctx.globalAlpha=alpha; ctx.fillStyle='rgba(8,14,22,.8)';
  ctx.beginPath();   // (the dark frames one shape, filled once: since v186)
  for (let j=0;j<nFlags;j++){ const x=flagBox[j*4], y=flagBox[j*4+1], fw=flagBox[j*4+2], fh=flagBox[j*4+3]; ctx.rect(x-1.5*dpr,y-1.5*dpr,fw+3*dpr,fh+3*dpr); }
  if (nFlags) ctx.fill();
  ctx.beginPath();
  for (let j=0;j<nFlags;j++) drawFlag(ctx,flagCodes[j],flagBox[j*4],flagBox[j*4+1],flagBox[j*4+2],flagBox[j*4+3]);
  nFlags=0;
  ctx.imageSmoothingEnabled=true;
  for (let j=0;j<nBadges;j++) grandBadge(badgeO[j],badgeXY[j*3],badgeXY[j*3+1],badgeXY[j*3+2],now);
  nBadges=0;
  ctx.globalAlpha=1;
}
const flagCodes: string[]=[], flagBox: number[]=[]; let nFlags=0;   // (the names' flags of this frame, to draw after the names: the first nFlags; since v187 by count, the lists kept at their size)
const badgeO: number[]=[], badgeXY: number[]=[]; let nBadges=0;   // (the crowns and swords over the names of this frame: since v200)
/** Where army x is, in the simulation's pixels: its men in the field, or its barracks at home. */
export function armyWhere(x: import('../sim/state').Army): [number, number] {
  if (x.mode!==A_HOME) return [x.x,x.y];
  const u=unitAt(x.id) ?? x.plots.map(q => unitAt(q)).find(v => !!v);
  return u ? [u.x,u.y] : [x.x,x.y];
}
/** The overview's army flags (since v124): over each army, a big flag of its kingdom's on a pole whose foot is where the army stands, its men
    beside it: in the field, or at home in its barracks (an army that is home). The player's own, its allies' and (since v164) its enemies' (at
    war, or in a crisis with it), each told apart by its frame and its number: light for its own, green for an ally's, red for an enemy's. The
    enemies' are drawn first, the player's own last, on top. Other kingdoms' are not shown. */
const FLAG_KIND = [{ frame:'#efe6cf', text:'#ffe27a' }, { frame:'#8fdc9c', text:'#a6efb0' }, { frame:'#f0877a', text:'#ff9d8f' }];   // (own, ally, enemy)
const flagKind=(o: number) => o===PLAYER ? 0 : allied(PLAYER,o) ? 1 : (atWar(PLAYER,o) || inCrisis(PLAYER,o) || inCrisis(o,PLAYER)) ? 2 : -1;
const armyFlagFont: string[]=[], armyFlagText=new LabelCache();
let afKind=new Int8Array(64), afMen=new Int32Array(64);
/** Where army x is, as armyWhere has it, into AWX and AWY (since v191: no list for each army each frame). */
let AWX=0, AWY=0;
function armyWhereInto(x: import('../sim/state').Army){
  AWX=x.x; AWY=x.y; if (x.mode!==A_HOME) return;
  let u=unitAt(x.id); if (!u){ const P=x.plots; for (let k=0;k<P.length;k++){ u=unitAt(P[k]); if (u) break; } }
  if (u){ AWX=u.x; AWY=u.y; }
}
const afSprites=new Map<string, { c: HTMLCanvasElement; ox: number; oy: number }>();
/** An army's standard as one picture, its foot at (-ox,-oy): the shadow, the pole, the flag in its coloured frame (an army's flag, not a
    kingdom's), the finial. */
function armyFlagSprite(code: string, frame: string, dpr: number, fw: number, fh: number, pole: number){
  const key=code+'|'+frame+'|'+fw+'|'+fh+'|'+pole;
  let sp=afSprites.get(key); if (sp) return sp;
  if (afSprites.size>=256) afSprites.clear();
  const x0=Math.floor(-5*dpr)-1, x1=Math.ceil(fw+3*dpr)+1, y0=Math.floor(-pole-3*dpr)-1, y1=Math.ceil(2.2*dpr)+1;
  const c=document.createElement('canvas'); c.width=x1-x0; c.height=y1-y0;
  const g=c.getContext('2d')!; g.translate(-x0,-y0);
  g.fillStyle='rgba(8,14,22,.55)'; g.beginPath(); g.ellipse(0,0,5*dpr,2.2*dpr,0,0,Math.PI*2); g.fill();   // (its foot's shadow)
  g.fillStyle='#2a1c10'; g.fillRect(-1*dpr,-pole,2*dpr,pole);   // the pole
  g.fillStyle='rgba(8,14,22,.9)'; g.fillRect(-2*dpr,-pole-2.5*dpr,fw+5*dpr,fh+5*dpr); g.fillStyle=frame; g.fillRect(-1*dpr,-pole-1.5*dpr,fw+3*dpr,fh+3*dpr);
  drawFlag(g,code,1*dpr,-pole,fw,fh);
  g.fillStyle='#d9b45a'; g.fillRect(-2*dpr,-pole-3*dpr,4*dpr,3*dpr);   // (the finial)
  sp={ c, ox:x0, oy:y0 }; afSprites.set(key,sp); return sp;
}
function drawArmyFlags(alpha: number){
  const w=SV.w, h=SV.h, zoom=SV.zoom, camX=cam.x, camY=cam.y, dpr=SV.dpr;
  const fh=Math.round(16*dpr), fw=Math.round(fh*1.5), pole=Math.round(30*dpr), fs=Math.round(12*dpr);
  ctx.font=armyFlagFont[fs] ??= `700 ${fs}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; ctx.textAlign='left'; ctx.textBaseline='middle';
  const A=W.armies;
  if (afKind.length<A.length){ afKind=new Int8Array(A.length*2); afMen=new Int32Array(A.length*2); }
  // (each army's kind and men worked out once a frame, not once for each of the three passes: since v191)
  for (let j=0;j<A.length;j++){ const x=A[j];
    if (x.garrison || x.host>=0){ afKind[j]=-1; continue; }
    const kd=flagKind(x.o); afKind[j]=kd; if (kd<0) continue;
    let men=x.men;
    if (x.mode===A_HOME){ men=0; const P=x.plots; for (let k=0;k<P.length;k++){ const u=unitAt(P[k]); if (u){ const M=u.members; for (let q=0;q<M.length;q++){ const m=M[q]; if (m.hp>0 && m.war<0) men++; } } } }
    afMen[j]=men;
  }
  for (let pass=2;pass>=0;pass--) for (let j=0;j<A.length;j++){
    if (afKind[j]!==pass) continue;
    const x=A[j], men=afMen[j];
    if (men<=0) continue;
    armyWhereInto(x); const sx=(AWX*K-camX)*zoom, sy=(AWY*K-camY)*zoom;
    if (sx<-fw*2||sy<-10||sx>w+fw*2||sy>h+pole+fh) continue;
    const sel=x.id===client.selected, look=FLAG_KIND[pass];
    ctx.globalAlpha=alpha;
    // (the shadow, the pole, the framed flag and the finial, one picture made once for each flag, frame and size: since v202; drawn piece by
    // piece every frame before, the flag itself shrunk from its big picture at the best quality each time)
    const sp=armyFlagSprite(W.nations[x.o].code,sel ? '#ffe27a' : look.frame,dpr,fw,fh,pole);
    ctx.drawImage(sp.c,Math.round(sx)+sp.ox,Math.round(sy)+sp.oy);
    const tk=x.mode===A_HOME ? -men : men, t=armyFlagText.get(tk) ?? armyFlagText.set(tk,x.mode===A_HOME ? tr(`${men} · home`) : String(men)), tx=sx+fw+5*dpr, ty=sy-pole+fh/2;
    ctx.lineWidth=Math.max(2,fs*0.25); ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.fillStyle=look.text;
    ctx.strokeText(t,tx,ty); ctx.fillText(t,tx,ty);
  }
  ctx.globalAlpha=1; ctx.textAlign='center';
}
/** The open barracks' blacksmiths (since v133): a thin brown line from the barracks to each blacksmith that supplies it. */
function drawSmithLinks(zoom: number, dpr: number){
  const u=unitAt(client.barracks); if (!u) return;
  const S=smithsOf(u); if (!S.length) return;
  ctx.strokeStyle='rgba(120,72,30,.95)'; ctx.lineWidth=2*dpr/zoom; ctx.setLineDash([]);
  ctx.beginPath();
  for (const q of S){ const [bw,bh]=dims(q); ctx.moveTo(u.x*K,u.y*K); ctx.lineTo((q%PW)*PS+bw*PS/2,((q/PW)|0)*PS+bh*PS/2); }
  ctx.stroke();
}
/** The part of the overview (or a picture of the map as big: the coalition view) in the view, drawn over it (since v193: the whole map
    before, the browser left to cut it to the screen; one map pixel more each way, so the edges stay put as the view moves). */
function ovPart(src: CanvasImageSource, vx0: number, vy0: number, vx1: number, vy1: number){
  const x0=Math.max(0,Math.floor(vx0/RS)-1), y0=Math.max(0,Math.floor(vy0/RS)-1), x1=Math.min(TW,Math.ceil(vx1/RS)+1), y1=Math.min(TH,Math.ceil(vy1/RS)+1);
  if (x1>x0 && y1>y0) ctx.drawImage(src,x0,y0,x1-x0,y1-y0,x0*RS,y0*RS,(x1-x0)*RS,(y1-y0)*RS);
}
export function render(now: number, dt: number){
  const off=SW.off;   // (layers left out: only ever set by the benchmark's ablation, render/switches.ts)
  frameN++; glideFrame(); const flashSeen=flashLast();
  stepCamAnim(now);
  // the overview in two layers (since v206): its map at less than the screen's resolution, its names, army flags and numbers sharp over it
  // (the switch on the zoom alone, which a change of resolution leaves as it is: no flicker across it)
  { const css0=cam.zoom*RS/cam.dpr, tac0=client.tactical && client.state==='play';
    setOverviewDpr(css0<FAR_CSS && !tac0 && !client.photo ? overviewMapDpr() : 0); }   // (v206's A/B, overview at 2×: 49 fps one layer, 56 two)
  const two=!!viewTop && !!topCtx && overviewDpr()>0 && cam.dpr<topDpr()-0.01;   // (the sharp layer at the drawing's own resolution: where the frames have taken that down to the map's, one layer)
  if (two!==topShown){ topShown=two; viewTop!.hidden=!two; }   // (hidden when not used: no layer to blend)
  if (two) topAt=now; else if (viewTop && viewTop.width>1 && now-topAt>TOP_KEEP_MS) viewTop.width=viewTop.height=1;   // (kept a while hidden: zooming back out finds it made; then let go)
  if (two){ if (viewTop!.width!==cam.topW || viewTop!.height!==cam.topH){ viewTop!.width=cam.topW; viewTop!.height=cam.topH; } else { topCtx!.setTransform(1,0,0,1,0,0); topCtx!.clearRect(0,0,cam.topW,cam.topH); } }
  pruneNotes(now);
  flushRecolours(); flushRepaints(4); flushPlots(4);   // (the ground and buildings changed since the last frame, each once: since v187 painted in the tick, many times over)
  flushWorld();
  const w=view.width, h=view.height, zoom=cam.zoom, camX=cam.x, camY=cam.y, dpr=cam.dpr, zs=zoom*K/dpr;
  const vx0=camX, vy0=camY, vx1=camX+w/zoom, vy1=camY+h/zoom;
  const css=zoom*RS/dpr, detail=css>=DETAIL_CSS, near=css>=FAR_CSS;   // (near: the picture, close up or far; else the overview)
  // the overview's share (since v124): from a little above the switch to the overview the map fades into it, and the names and army flags
  // of the overview fade in, so the switch itself shows nothing new (and zooming in, the other way round)
  const ov=near ? clamp((FAR_CSS+OV_BLEND-css)/OV_BLEND,0,1) : 1;
  // the overview's names fade out before the switch (since v160): closer in they are too big to read, and drawn that big they were half the
  // work of a frame; the names of the closer view fade in as they go
  const nameA=clamp((FAR_CSS-css)/NAME_FADE,0,1);
  updateEffects(dt, vx0,vy0,vx1,vy1, zs);
  if (client.state!=='intro') updateNames();
  client.overview=ov;
  if (near && client.coalView) client.coalView=0;   // (zoomed in to the map close up: the coalition view is let go; since v125)
  const tac=client.tactical && client.state==='play' && !client.photo;   // the tactical view (since v196): the plain grey map and the armies, nothing else
  const tacMap=tacticalMap(tac);

  const pic=near && !tacMap;   // (the picture, close up or far: its sea is drawn with its ground below, kept with it: groundOnScreen)
  if (pic) picAt=now; else if (gC && now-picAt>3000) dropGround();   // (out of the picture a while: its kept ground let go)
  ctx.setTransform(1,0,0,1,0,0);
  if (!pic && !(off&LY.sea)) drawSeaRound(ctx,w,h,camX,camY,zoom);
  ctx.imageSmoothingEnabled=false;
  ctx.setTransform(zoom,0,0,zoom,-camX*zoom,-camY*zoom);
  { const zd=DETAIL_CSS*dpr/RS; setTileCap((Math.ceil(w/zd/CH)+3)*(Math.ceil(h/zd/CH)+3)*1.4); }   // (what the screen shows at the switch, and a ring round it)
  { const zf=FAR_CSS*dpr/RS; setFarCap((Math.ceil(w/zf/CH)+3)*(Math.ceil(h/zf/CH)+3)*1.4); }   // (the same for the far picture, at its switch)
  nextFrame();   // (every frame since v193: it moved only close up before, and over the overview the work ahead stopped after its first tile)
  const t0=performance.now(), moving=camMoving(now); workUntil=t0+(moving ? TILE_MOVING_MS : TILE_MS); built=false;   // (less while the camera moves: since v196; what isn't made yet shows its far copy, or the overview, meanwhile)
  if (detail && !tacMap) tilesOnScreen(vx0,vy0,vx1,vy1); else { for (let k=0;k<nShown;k++) SH_T[k]=undefined; nShown=0; shownAll=true; }
  if (near && !detail && !tacMap) farOnScreen(vx0,vy0,vx1,vy1); else { for (let k=0;k<nFar;k++) FA_T[k]=undefined; nFar=0; farAll=true; }
  const gap=now-lastRenderAt; lastRenderAt=now;
  if (tacMap){ ovPart(tacMap,vx0,vy0,vx1,vy1); drawTactical(now,dt,zs,detail,vx0,vy0,vx1,vy1,w,h,zoom,camX,camY,dpr,nameA); return; }   // (none of the map's picture made or drawn meanwhile)
  if (gap<18 && !(off&LY.ahead)){   // (work ahead only in a frame on time, and in what is left of its tile time: one running late is not made later still)
    const until=Math.min(workUntil,performance.now()+(moving ? AHEAD_MOVING_MS : AHEAD_MS));
    if (detail){ if (shownAll){ if (css<DETAIL_CSS*2) farFromShown(); tilesAhead(true,w,h,zoom,dpr,until); } }
    else if (near){ if (farAll){ if (css>=(FAR_CSS+DETAIL_CSS)/2){ tilesAhead(false,w,h,zoom,dpr,until); farAhead(true,w,h,zoom,dpr,until); } else { farAhead(true,w,h,zoom,dpr,until); tilesAhead(false,w,h,zoom,dpr,until); } } }   // (the switch nearer first)
    else if (css>=FAR_CSS*0.55 || cam.zt>cam.zoom) farAhead(false,w,h,zoom,dpr,until);   // (over the overview only near the far picture, or zooming toward it: since v196 always, a far tile or more made every frame for nobody to see)
  }
  if (built) flushWorld();   // (a tile made this frame: its ground goes up at once)
  if (pic) groundOnScreen(w,h,camX,camY,zoom,detail,off);
  else if (off&LY.ground){ /* (left out) */ }
  else if (!near){
    const cm=client.coalView ? coalitionMap(client.coalView,now) : null; if (client.coalView && !cm) client.coalView=0;   // (a coalition shown: the map grey, its members blue)
    ovPart(cm ?? ovC,vx0,vy0,vx1,vy1);
  }

  // sea glints: a short sparkle on the waves
  if (!(off&LY.sea)) drawGlints(now,vx0,vy0,vx1,vy1);
  // conquest flashes: since v185 a row of tiles that went to one kingdom together (within FLASH_JOIN ms) as one rectangle; a region taken
  // whole flashed as hundreds of squares before, each its own drawing call. The flashes are looked at only while one may still be lit
  if (now-flashSeen<=420 && !(off&LY.sea)) drawFlashes(now,vx0,vy0,vx1,vy1);
  ctx.globalAlpha=1;
  if (!(off&LY.ground)){
    for (let k=0;k<nShown;k++){ const t=SH_T[k]; if (t?.nature) ctx.drawImage(t.nature,t.x0,t.y0); }
    for (let k=0;k<nShown;k++){ const t=SH_T[k]; if (t?.objects) ctx.drawImage(t.objects,t.x0,t.y0); }
  }

  // production buildings at work: saplings growing, the quarry pulley, the mine's glow
  if (detail && !(off&LY.work)) drawAtWork(now,vx0,vy0,vx1,vy1);

  if (near && ov>0 && !(off&LY.ground)){ ctx.globalAlpha=ov; ovPart(ovC,vx0,vy0,vx1,vy1); ctx.globalAlpha=1; }   // (fading into the overview)
  if (client.state==='play' && !client.photo && !(off&LY.borders)){
    drawRegionFlags(vx0,vy0,vx1,vy1);   // enemy claims on your regions, and every occupation, in the flag of whoever claims or holds them
    drawRelations(now,zoom,vx0,vy0,vx1,vy1);   // allies green, crises flashing red, wars red
    drawStakes(now,vx0,vy0,vx1,vy1);
    drawGrandEdges(now,zoom);   // the Grand Ducat's claimant in gold, its rival in crimson
  }
  if (!client.photo && !(off&LY.flags)){ drawFlags(now,zoom,vx0,vy0,vx1,vy1); drawEmbassyFlags(now,vx0,vy0,vx1,vy1); }
  if (!(off&LY.boats)){
    if (W.boats.length) drawSettlerBoats(now,vx0,vy0,vx1,vy1);
    drawInvasions();
    if (client.barracks>=0) drawSmithLinks(zoom,dpr);
    // the ships, and the people and armies once close enough to tell them apart
    if (zs>=0.8) drawShips(now,vx0,vy0,vx1,vy1);
  }
  if (off&LY.people){ /* (left out) */ }
  else if (zs>=1.5 && detail){ hiNow=zoom>=HI_ZOOM; drawFallen(now,vx0,vy0,vx1,vy1); drawSplats(now,false,vx0,vy0,vx1,vy1); drawWounded(now,vx0,vy0,vx1,vy1); drawSelection(now); drawPeople(now,vx0,vy0,vx1,vy1); drawSplats(now,true,vx0,vy0,vx1,vy1); }
  else if (client.selected>=0) drawSelection(now);
  if (client.state==='play' && !(off&LY.ways)) drawWays(1<<2,vx0,vy0,vx1,vy1);   // where the enemies' armies are going (since v196)

  if (!(off&LY.effects)){
  // particles (those off screen, since v185, not drawn: smoke drifts on for seconds after its fire has scrolled away)
  drawParticles(vx0,vy0,vx1,vy1,zoom);
  // arrows from watchtowers and castles: a flash on the battlements, a bright bolt arcing over
  // with a fading streak behind it, and a burst where it hits
  drawShots(now,vx0,vy0,vx1,vy1);
  // blows landing in a fight: a white spark, red when it kills
  drawHits(now,vx0,vy0,vx1,vy1);
  }
  // the tutorial's holograms (since v162): where it wants a building put, glowing
  if (client.holo.length && client.state==='play') drawHolos(zoom,dpr);
  // hover marker / spawn ghost / building preview
  if (hover.tile>=0 && hover.mouse) drawHover(zoom,dpr);

  // labels and floating numbers (screen space)
  ctx.setTransform(1,0,0,1,0,0);
  if (client.photo) return;   // (photo mode: none)
  if (two){   // (over the overview at less than the screen's resolution: on the sharp layer above it, in its pixels)
    const s=cam.topW/w; ctx=topCtx!;
    try { drawScreen(now,dt,cam.topW,cam.topH,zoom*s,camX,camY,dpr*s,zs,css,nameA,off); } finally { ctx=mainCtx; }
  } else drawScreen(now,dt,w,h,zoom,camX,camY,dpr,zs,css,nameA,off);
}
let topShown = false, topAt = -1e9;
const TOP_KEEP_MS = 10000;
/** The labels and the floating numbers, in screen space: the kingdoms' and lands' names, the armies' flags, the outbids' gold, the barracks'
    and armies' labels, the battles' dice, the regions' names, the people's speech, the floats (since v206 a function of its own: over the
    overview drawn on the sharp layer, its pixels in w, h, zoom and dpr). */
function drawScreen(now: number, dt: number, w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, zs: number, css: number, nameA: number, off: number){
  SV.w=w; SV.h=h; SV.zoom=zoom; SV.dpr=dpr;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round';
  if (!(off&LY.names)){
    drawKingdomNames(now,dt,w,h,zoom,camX,camY,dpr,nameA);
    ctx.globalAlpha=1;
    if (nameA>0) drawLandNames(nameA,now);
  }
  { const fa=clamp((DETAIL_CSS+ARMY_FADE-css)/ARMY_FADE,0,1); if (fa>0 && client.state==='play' && !(off&LY.armies)) drawArmyFlags(fa); }   // (the armies' flags: from a little above the picture close up all the way out, as before v193; the far picture between shows no men)
  // since v122 over each push into another kingdom's ground in a contested region: the gold it has left, trickling down as it buys, with the
  // flag of who is winning the outbid; in green if it is yours, dark orange if a rival's (each player sees it from his own side; since v196
  // only the pushes he is in: his, and those into his ground)
  if (client.state==='play' && !(off&LY.text)) drawBids(now,w,h,zoom,camX,camY,dpr,zs);
  if (!(off&LY.armies)){
  // each barracks' army over its roof: soldiers there over its room, and the army by tier
  if (zs>=1.5) drawUnitLabels(w,h,zoom,camX,camY,dpr,zs);
  // each army in the field, its men under its standard, once close enough
  if (zs>=2.5) drawArmyLabels(now,w,h,zoom,camX,camY,dpr);
  // each line in a battle shows the battle's phase (fire: a bow; melee: crossed swords; three pips for its three ticks) and its die for it, behind its rows
  if (zs>=0.8) drawBattleDice(w,h,zoom,camX,camY,dpr,zs);
  }
  // the names of the regions occupied in the player's wars (those cut off from their occupier marked so), and the free region pointed at
  if (zs>=0.35 && !(off&LY.names)) drawRegionNames(w,h,zoom,camX,camY,dpr,zs);
  // people talking, once close enough to see who
  if (!(off&LY.text)){
    if (zs>=1.5){ chatter(now); drawSpeech(ctx,now,camX,camY,zoom,dpr,w,h); }
    drawFloats(now,zoom,camX,camY,dpr);
  }
  ctx.globalAlpha=1;
}
/** The rest of a frame of the tactical view (since v196), over its map: every side's ways, the men close up, the fights' sparks, the
    pointer, then the kingdoms' and regions' names and the armies. */
function drawTactical(now: number, dt: number, zs: number, detail: boolean, vx0: number, vy0: number, vx1: number, vy1: number, w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, nameA: number){
  SV.w=w; SV.h=h; SV.zoom=zoom; SV.dpr=dpr;   // (drawLandNames: the view's own pixels)
  const close=zs>=1.2 && detail;
  if (client.selected>=0) drawSelection(now);
  drawWays(15,vx0,vy0,vx1,vy1);
  if (close) drawTacMen(now,vx0,vy0,vx1,vy1);
  drawHits(now,vx0,vy0,vx1,vy1);
  if (hover.tile>=0 && hover.mouse) drawHover(zoom,dpr);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round';
  drawKingdomNames(now,dt,w,h,zoom,camX,camY,dpr,nameA);
  ctx.globalAlpha=1;
  if (nameA>0) drawLandNames(nameA*0.55,now);   // (fainter: the armies are what this view is for)
  if (zs>=0.35) drawRegionNames(w,h,zoom,camX,camY,dpr,zs);
  drawTacArmies(now,close);
  ctx.globalAlpha=1;
}
/** (render, since v187 in parts: in one piece it was too big for the browser's optimising compiler, and ran unoptimised) */
/* ---------- the ground, kept while it stays the same (since v204) ----------
   Close up and far, the bottom of the picture is the sea round the map and the map's tiles: some forty scaled copies, a screen of pixels,
   and with the camera still the same picture frame after frame. It is drawn once into a canvas of the screen's size (gC) and that is
   copied in whole, one unscaled copy of opaque pixels, for as long as nothing under it changes: the camera, the screen's size, which
   tiles are shown, and each one's pixels (a version on each: tiles.ts and terrain.ts put it up wherever their pixels are written). The
   same pixels on the screen, the ground being the bottom of the picture and opaque. While the camera moves (its key not the last frame's)
   it is drawn straight onto the screen as before: kept then, it would be one more screen of pixels each frame for nothing. Software
   drawing in Chromium (a machine whose graphics card it won't use) turns every scaled copy into pixels on the page's own thread. */
let gC: HTMLCanvasElement | null = null, gG: CanvasRenderingContext2D | null = null, gHeld = false, gN = 0, picAt = 0;
let gKa: unknown[] = [], gKb: unknown[] = [];   // (what the ground of this frame and of the last is made of)
/** How often the ground was copied from what was kept, drawn and kept, or drawn straight (for ?perf). */
export const groundStats = { kept: 0, made: 0, straight: 0 };
function groundKey(K: unknown[], w: number, h: number, camX: number, camY: number, zoom: number, detail: boolean){
  let n=0;
  K[n++]=w; K[n++]=h; K[n++]=camX; K[n++]=camY; K[n++]=zoom; K[n++]=detail;
  const m=detail ? nShown : nFar; K[n++]=m;
  for (let k=0;k<m;k++){
    const cx=SH_CX[k], cy=SH_CY[k]; K[n++]=cx; K[n++]=cy;
    const t=detail ? SH_T[k] : undefined, f=detail ? (t ? undefined : farAt(cx,cy)) : FA_T[k];
    if (t){ K[n++]=t; K[n++]=t.v; } else if (f){ K[n++]=f; K[n++]=f.v; } else { K[n++]=ovC; K[n++]=ovVer.n; }
  }
  return n;
}
function groundOnScreen(w: number, h: number, camX: number, camY: number, zoom: number, detail: boolean, off: number){
  if (off&(LY.sea|LY.ground)){ gHeld=false; gN=0; drawGround(ctx,w,h,camX,camY,zoom,detail,off); return; }
  const n=groundKey(gKa,w,h,camX,camY,zoom,detail);
  let same=n===gN;
  for (let i=0;i<n && same;i++) if (gKa[i]!==gKb[i]) same=false;
  const k=gKb; gKb=gKa; gKa=k; gN=n;
  if (!same){ gHeld=false; groundStats.straight++; drawGround(ctx,w,h,camX,camY,zoom,detail,off); return; }
  if (!gHeld){
    if (!gC){ gC=document.createElement('canvas'); gG=gC.getContext('2d')!; }
    if (gC.width!==w || gC.height!==h){ gC.width=w; gC.height=h; }
    gG!.setTransform(1,0,0,1,0,0); gG!.clearRect(0,0,w,h);
    drawGround(gG!,w,h,camX,camY,zoom,detail,off);
    gHeld=true; groundStats.made++;
  }
  else { groundStats.kept++; if (groundCheck.on && ++groundCheck.k%20===0) checkGround(w,h,camX,camY,zoom,detail,off); }
  ctx.setTransform(1,0,0,1,0,0); ctx.imageSmoothingEnabled=false;
  ctx.drawImage(gC!,0,0);
  ctx.setTransform(zoom,0,0,zoom,-camX*zoom,-camY*zoom);
}
/** The check (?bench&check): every 20th frame the kept ground is used, the ground drawn afresh beside it and the two compared pixel for
    pixel. A difference would be something that changed under it unseen (a version not put up where pixels were written). */
export const groundCheck = { on: false, k: 0, n: 0, bad: 0, worst: 0 };
let gX: HTMLCanvasElement | null = null;
function checkGround(w: number, h: number, camX: number, camY: number, zoom: number, detail: boolean, off: number){
  gX??=document.createElement('canvas');
  if (gX.width!==w || gX.height!==h){ gX.width=w; gX.height=h; }
  const g=gX.getContext('2d',{ willReadFrequently:true })!;
  g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,w,h);
  drawGround(g,w,h,camX,camY,zoom,detail,off);
  const a=g.getImageData(0,0,w,h).data, b=gG!.getImageData(0,0,w,h).data;
  let n=0; for (let i=0;i<a.length;i++) if (a[i]!==b[i]) n++;
  groundCheck.n++; if (n){ groundCheck.bad++; groundCheck.worst=Math.max(groundCheck.worst,n/4); }
}
/** Lets the kept ground go (its canvas a screen of memory): the overview and the tactical view need none. */
function dropGround(){ if (gC){ gC.width=0; gC.height=0; gC=null; gG=null; } gHeld=false; gN=0; gKa.length=0; gKb.length=0; }
/** The sea round the map and the map's tiles (close up: their ground; far: the far tiles), onto g. */
function drawGround(g: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, zoom: number, detail: boolean, off: number){
  g.setTransform(1,0,0,1,0,0);
  if (!(off&LY.sea)) drawSeaRound(g,w,h,camX,camY,zoom);
  g.imageSmoothingEnabled=false;
  g.setTransform(zoom,0,0,zoom,-camX*zoom,-camY*zoom);
  if (off&LY.ground) return;
  if (!detail){   // the far picture (since v193); where a far tile isn't made yet, the overview meanwhile
    for (let k=0;k<nFar;k++){
      const f=FA_T[k], cx=SH_CX[k], cy=SH_CY[k];
      if (f) g.drawImage(f.c,0,0,FC,FC,cx*CH,cy*CH,CH,CH);
      else { const n=CH/RS, sx=cx*n, sy=cy*n, sw=Math.min(n,TW-sx), sh=Math.min(n,TH-sy); g.drawImage(ovC,sx,sy,sw,sh,cx*CH,cy*CH,sw*RS,sh*RS); }
    }
  }
  else for (let k=0;k<nShown;k++){
    const t=SH_T[k];
    if (t) g.drawImage(t.ground,t.x0,t.y0);
    else {   // not made yet: its far tile meanwhile if there is one (since v193), else the overview
      const cx=SH_CX[k], cy=SH_CY[k], f=farAt(cx,cy);
      if (f) g.drawImage(f.c,0,0,FC,FC,cx*CH,cy*CH,CH,CH);
      else { const n=CH/RS, sx=cx*n, sy=cy*n, sw=Math.min(n,TW-sx), sh=Math.min(n,TH-sy); g.drawImage(ovC,sx,sy,sw,sh,cx*CH,cy*CH,sw*RS,sh*RS); }
    }
  }
}

function drawSeaRound(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, zoom: number){
  { // the sea round the map: only where the map's picture (opaque, drawn over it next) leaves the screen uncovered (since v185 not under it
    // as well: a whole screen of fill every frame, under a map that covers it all once zoomed in). A pixel short of the map's edge, which
    // is drawn smoothed
    const ix0=Math.max(0,Math.ceil(-camX*zoom)+1), iy0=Math.max(0,Math.ceil(-camY*zoom)+1), ix1=Math.min(w,Math.floor((RW-camX)*zoom)-1), iy1=Math.min(h,Math.floor((RH-camY)*zoom)-1);
    ctx.fillStyle=SEA;
    if (ix0>=ix1 || iy0>=iy1) ctx.fillRect(0,0,w,h);
    else {
      if (iy0>0) ctx.fillRect(0,0,w,iy0);
      if (iy1<h) ctx.fillRect(0,iy1,w,h-iy1);
      if (ix0>0) ctx.fillRect(0,iy0,ix0,iy1-iy0);
      if (ix1<w) ctx.fillRect(ix1,iy0,w-ix1,iy1-iy0);
    }
  }
}

function drawGlints(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  if (!reduceMotion){
    // (all of them one shape, filled once: since v186; a drawing call each before, some six hundred a frame over the overview's seas)
    ctx.fillStyle='rgba(225,245,240,.8)'; const tt=now*0.0017, spX=glints.x, spY=glints.y, spPh=glints.ph; let lit=0;
    ctx.beginPath();
    for (let i=0;i<spX.length;i++){ const x=spX[i], y=spY[i]; if (x<vx0||y<vy0||x>vx1||y>vy1) continue; const s=Math.sin(tt*(0.7+(i%5)*0.15)+spPh[i]); if (s>0.93){ ctx.rect(x,y,s>0.975?3:2,1); lit++; } }
    if (lit) ctx.fill();
    ctx.beginPath();
  }
}

function drawFlashes(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  for (let i=0;i<FL;i++){
    const t0=flTime[i]; if (!t0) continue;
    const age=Math.max(0,now-t0); if (age>420) continue;
    const o=flO[i], t=flT[i];
    let n=1; while (i+n<FL && flO[i+n]===o && flT[i+n]===t+n && (t+n)%TW!==0 && Math.abs(flTime[i+n]-t0)<FLASH_JOIN) n++;
    i+=n-1;
    const x=(t%TW)*RS, y=((t/TW)|0)*RS; if (x+(n-1)*RS<vx0-RS||y<vy0-RS||x>vx1||y>vy1) continue;
    if (!W.nations[o]) continue;
    ctx.globalAlpha=0.8*(1-age/420); ctx.fillStyle=o?styleOf(o).light:'#ffffff'; ctx.fillRect(x,y,RS*n,RS);
  }
}

function drawAtWork(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  {
    const qx0=Math.max(0,Math.floor(vx0/PS)-3), qy0=Math.max(0,Math.floor(vy0/PS)-3), qx1=Math.min(PW-1,Math.floor(vx1/PS)), qy1=Math.min(PH-1,Math.floor(vy1/PS));   // (from up to 3 plots before the view: a 4×4 yard's top-left)
    for (let y=qy0;y<=qy1;y++) for (let x=qx0;x<=qx1;x++){
      const q=y*PW+x, ty=pType[q];
      if (ty===B_WORKS){   // a region's works: at work while somebody holds the region and nobody fights there
        if (pMain[q]!==q) continue;
        const r=region[pCenter[q]], p=W.rOcc[r] || W.rOwner[r];
        drawWorksLive(ctx,RG.res[r],x*PS,y*PS,W.rProd[r]/PRODUCE_TICKS,reduceMotion ? 0 : now,!!p && !W.rBusy[r],W.rOcc[r]);
        continue;
      }
      if (!BIG[ty] || pBurn[q]>0) continue;
      dimsInto(q); drawWorking(ctx,ty,x*PS,y*PS,pTimer[q]/PRODUCE_TICKS,reduceMotion?0:now,DIMS[0],DIMS[1],q);   // (its size into DIMS: no pair made a building a frame)
    }
  }
}

/* The particles' colours (fire, smoke, dust, gun smoke), each by how far through its life it is: P_STYLE[pStyle(i)]. */
const P_STYLE = ['#fff4c0','#ffc845','#ff6e2e','#a8341c', 'rgba(58,52,50,.72)','rgba(84,78,76,.5)','rgba(112,106,104,.26)', 'rgba(200,215,230,.85)','rgba(200,215,230,.4)',
  'rgba(242,240,234,.8)','rgba(236,234,228,.5)','rgba(230,228,222,.25)', 'rgba(235,232,224,.55)','rgba(235,232,224,.25)'];
function pStyle(i: number){
  const f=plife[i]/pmax[i], k=pkind[i];
  if (k===0) return f>0.7 ? 0 : f>0.45 ? 1 : f>0.22 ? 2 : 3;
  if (k===1) return f>0.6 ? 4 : f>0.3 ? 5 : 6;
  if (k===3) return f>0.5 ? 7 : 8;   // gate dust, soldier out
  if (k===4) return f>0.6 ? 9 : f>0.3 ? 10 : 11;   // gun smoke
  return f>0.5 ? 12 : 13;
}
const P_OF = new Uint8Array(5000), P_N = new Int32Array(14);
function drawParticles(vx0: number, vy0: number, vx1: number, vy1: number, zoom: number){
  if (zoom<0.6){
    // far out, each about a pixel of the screen or less (the overview: up to thousands at once, all of them on it): one shape of each colour,
    // filled once, in place of a fill of its own for each (since v193: those were most of the overview's drawing late in a game)
    const n=Math.min(fx.pcount,P_OF.length); P_N.fill(0);
    for (let i=0;i<n;i++){ const X=ppx[i], Y=ppy[i]; if (X<vx0-4 || Y<vy0-4 || X>vx1+1 || Y>vy1+1){ P_OF[i]=255; continue; } const c=pStyle(i); P_OF[i]=c; P_N[c]++; }
    for (let c=0;c<P_STYLE.length;c++){
      if (!P_N[c]) continue;
      ctx.beginPath();
      for (let i=0;i<n;i++) if (P_OF[i]===c){ const sz=c===2 && plife[i]/pmax[i]<0.4 || c===3 ? 1 : psize[i]; ctx.rect(Math.floor(ppx[i]),Math.floor(ppy[i]),sz,sz); }
      ctx.fillStyle=P_STYLE[c]; ctx.fill();
    }
    ctx.beginPath();
    return;
  }
  for (let i=0;i<fx.pcount;i++){
    const X=ppx[i], Y=ppy[i]; if (X<vx0-4 || Y<vy0-4 || X>vx1+1 || Y>vy1+1) continue;
    const f=plife[i]/pmax[i], k=pkind[i];
    ctx.fillStyle=P_STYLE[pStyle(i)];
    const sz = k===0 && f<0.4 ? 1 : psize[i];
    ctx.fillRect(Math.floor(X),Math.floor(Y),sz,sz);
  }
}

function drawShots(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  for (let i=shots.length-1;i>=0;i--){
    // (the frame's clock can lag the moment a shot was made by a few milliseconds: count that as just made)
    const s=shots[i], age=Math.max(0,now-s.t0);
    const x0=s.x0*K, y0=s.y0*K, x1=s.x1*K, y1=s.y1*K, L=Math.sqrt((x1-x0)*(x1-x0)+(y1-y0)*(y1-y0))||1, fly=s.small ? arrowMs(s.x0,s.y0,s.x1,s.y1,s.proj) : Math.min(700,220+L*6);
    if (age>fly+260){ shots.splice(i,1); continue; }
    if (Math.max(x0,x1)<vx0-24 || Math.min(x0,x1)>vx1+24 || Math.max(y0,y1)<vy0-24 || Math.min(y0,y1)>vy1+24) continue;   // (off screen: nothing to draw; late in a game most of the map's arrows fly elsewhere)
    if (s.small && s.proj===PJ_BULLET){   // a bullet: a flash at the muzzle, a bright streak straight to its mark, a puff of dust where it strikes (since v159)
      const mx=x0+(x1>=x0 ? 5.5 : -5.5), my=y0+1.5, ML=Math.sqrt((x1-mx)*(x1-mx)+(y1-my)*(y1-my))||1;   // (muzzle's, in place: no pair made for every bullet every frame)
      if (age<70){ ctx.globalAlpha=1-age/70; ctx.fillStyle='#fff3b8'; ctx.fillRect(Math.floor(mx),Math.floor(my)-1,2,2); ctx.fillStyle='#ff9a3c'; ctx.fillRect(Math.floor(mx)+(x1>=x0 ? 2 : -1),Math.floor(my)-1,1,1); ctx.globalAlpha=1; }
      if (age<fly){
        const k=age/fly, tk=Math.max(0,k-3/ML), x=mx+(x1-mx)*k, y=my+(y1-my)*k;
        ctx.fillStyle='rgba(240,214,140,.55)'; ctx.fillRect(Math.floor(mx+(x1-mx)*tk),Math.floor(my+(y1-my)*tk),1,1);
        ctx.fillStyle='#fff8e0'; ctx.fillRect(Math.floor(x),Math.floor(y),1,1);
      } else if (age<fly+180){ const a=(age-fly)/180; ctx.globalAlpha=1-a; ctx.fillStyle=s.kill ? '#ff3b2b' : '#cbbf9e'; const r=a<0.5 ? 1 : 2, cx=Math.floor(x1), cy=Math.floor(y1); ctx.fillRect(cx,cy,1,1); ctx.fillRect(cx-r,cy-1,1,1); ctx.fillRect(cx+r,cy-1,1,1); ctx.globalAlpha=1; }
      continue;
    }
    if (s.small && s.proj!==PJ_ARROW){   // a sling stone (a dark pellet on a high arc), a javelin (a long shaft on a high arc), a crossbow bolt (short, flat and quick)
      if (age<fly){
        // (the point on the arc worked out in place, since v190: a function and a pair made for every missile every frame before)
        const p=s.proj, lift=Math.min(p===PJ_BOLT ? 2 : 9, L*(p===PJ_BOLT ? 0.06 : 0.25));
        const k=age/fly, x=x0+(x1-x0)*k, y=y0+(y1-y0)*k-Math.sin(k*Math.PI)*lift;
        if (p===PJ_STONE){ ctx.fillStyle='#3e3a36'; ctx.fillRect(Math.floor(x),Math.floor(y),1,1); }
        else {
          const back=p===PJ_JAVELIN ? 4.5 : 2, kb=Math.max(0,k-back/L), bx=x0+(x1-x0)*kb, by=y0+(y1-y0)*kb-Math.sin(kb*Math.PI)*lift;
          ctx.fillStyle=p===PJ_JAVELIN ? '#7a5a34' : '#2e241a';
          for (let j=1;j<=3;j++) ctx.fillRect(Math.floor(x+(bx-x)*j/3),Math.floor(y+(by-y)*j/3),1,1);
          ctx.fillStyle='#e6e8ea'; ctx.fillRect(Math.floor(x),Math.floor(y),1,1);
        }
      } else if (age<fly+160){ ctx.globalAlpha=1-(age-fly)/160; ctx.fillStyle=s.kill ? '#ff3b2b' : '#d8d0c0'; ctx.fillRect(Math.floor(x1),Math.floor(y1),1,1); ctx.globalAlpha=1; }
      continue;
    }
    if (s.small){   // an archer's arrow: a thin dark shaft with a pale head, on a low arc; a tiny fleck where it lands
      if (age<fly){
        const lift=Math.min(6,L*0.18), k=age/fly, kp=Math.max(0,k-0.06);
        const x=x0+(x1-x0)*k, y=y0+(y1-y0)*k-Math.sin(k*Math.PI)*lift, px=x0+(x1-x0)*kp, py=y0+(y1-y0)*kp-Math.sin(kp*Math.PI)*lift, X=Math.floor(x), Y=Math.floor(y);
        ctx.fillStyle='#3a2a1c'; ctx.fillRect(Math.floor(px),Math.floor(py),1,1); ctx.fillRect(Math.floor((px+x)/2),Math.floor((py+y)/2),1,1);
        ctx.fillStyle='#e8e4d8'; ctx.fillRect(X,Y,1,1);
      } else if (age<fly+160){ ctx.globalAlpha=1-(age-fly)/160; ctx.fillStyle=s.kill ? '#ff3b2b' : '#d8d0c0'; ctx.fillRect(Math.floor(x1),Math.floor(y1),1,1); ctx.globalAlpha=1; }
      continue;
    }
    if (age<120){ ctx.globalAlpha=1-age/120; ctx.fillStyle='#fff2b0'; ctx.fillRect(Math.floor(x0)-1,Math.floor(y0)-1,3,3); ctx.globalAlpha=1; }
    if (age<fly){
      const lift=Math.min(14,L*0.25), k=age/fly;
      for (let j=9;j>=1;j--){ const kk=k-j*0.03; if (kk<0) continue; const tx=x0+(x1-x0)*kk, ty=y0+(y1-y0)*kk-Math.sin(kk*Math.PI)*lift; ctx.globalAlpha=0.75*(1-j/10); ctx.fillStyle=j<4 ? '#ffe08a' : '#ff9a3c'; ctx.fillRect(Math.floor(tx),Math.floor(ty),2,2); }
      ctx.globalAlpha=1;
      const x=x0+(x1-x0)*k, y=y0+(y1-y0)*k-Math.sin(k*Math.PI)*lift, X=Math.floor(x)-1, Y=Math.floor(y)-1;
      ctx.fillStyle=INK; ctx.fillRect(X-1,Y-1,5,5);
      ctx.fillStyle='#ffd45a'; ctx.fillRect(X,Y,3,3);
      ctx.fillStyle='#fffbe8'; ctx.fillRect(X+1,Y+1,1,1);
    } else {
      const a=(age-fly)/260; ctx.globalAlpha=1-a; ctx.fillStyle=s.kill?'#ff3b2b':'#ffb07a';
      const r=Math.round(1+a*3)+(s.kill?1:0), cx=Math.floor(x1), cy=Math.floor(y1);
      ctx.fillRect(cx-r,cy,1,1); ctx.fillRect(cx+r,cy,1,1); ctx.fillRect(cx,cy-r,1,1); ctx.fillRect(cx,cy+r,1,1); ctx.fillRect(cx,cy,1,1);
      ctx.globalAlpha=1;
    }
  }
}

function drawHits(now: number, vx0: number, vy0: number, vx1: number, vy1: number){
  for (let i=hits.length-1;i>=0;i--){
    const s=hits[i], age=Math.max(0,now-s.t0); if (age>280){ hits.splice(i,1); continue; }
    if (s.x*K<vx0-4 || s.y*K<vy0-4 || s.x*K>vx1+4 || s.y*K>vy1+4) continue;   // (off screen)
    ctx.globalAlpha=1-age/280; ctx.fillStyle=s.kill?'#ff3b2b':'#fff4d0';
    const x=Math.floor(s.x*K), y=Math.floor(s.y*K), r=age<140 ? 2 : 1;
    ctx.fillRect(x,y,1,1); ctx.fillRect(x-r,y-r,1,1); ctx.fillRect(x+r,y-r,1,1); ctx.fillRect(x-r,y+r,1,1); ctx.fillRect(x+r,y+r,1,1);
    if (s.kill && age<140){ ctx.fillRect(x-1,y,3,1); ctx.fillRect(x,y-1,1,3); }
    ctx.globalAlpha=1;
  }
}

function drawHolos(zoom: number, dpr: number){
  {
    const pulse=0.72+0.2*Math.sin(performance.now()/260);
    ctx.lineWidth=2*dpr/zoom; ctx.setLineDash([4*dpr/zoom,3*dpr/zoom]);
    const drawn: number[]=[];
    for (const h of client.holo){
      if (drawn.includes(h.q)) continue; drawn.push(h.q);   // (one hologram a place: the first kind wanted there)
      const [w,hh]=SIZE[h.type] ?? [1,1], px=(h.q%PW)*PS, py=((h.q/PW)|0)*PS;
      ctx.fillStyle=`rgba(255,214,90,${(0.18+0.12*Math.sin(performance.now()/260)).toFixed(3)})`; ctx.fillRect(px,py,w*PS,hh*PS);
      ctx.globalAlpha=pulse; ctx.drawImage(ghostOf(h.type===B_ELITE || h.type===B_ARCHERY ? B_BARRACKS : h.type),px,py); ctx.globalAlpha=1;
      ctx.strokeStyle='rgba(255,226,122,.95)'; ctx.strokeRect(px+1,py+1,w*PS-2,hh*PS-2);
    }
    ctx.setLineDash([]);
  }
}

function drawHover(zoom: number, dpr: number){
  {
    const hx=hover.tile%TW, hy=(hover.tile/TW)|0;
    if (client.state==='play' && client.placing){
      const q=(hy>>2)*PW+(hx>>2), me=W.nations[PLAYER], s=structureOf(client.placing);
      const ok=!!me && !!s && canAfford(me,s) && !placeProblem(me,q,client.placing,'any');
      const turned=client.placing===B_NAVAL && !!me && navalSite(me,q,'any').orient===1, [fw,fh]=turned ? [2,4] : SIZE[client.placing] ?? [1,1];   // (a naval base turns to fit)
      if (client.placing===B_TOWER && me){   // a watchtower: the four places round the works of the region under the pointer, the nearest free one snapped to
        const r=region[hover.tile], slots=r ? fortSlots(r) : [], fq=r ? slotNear(r,hover.tile) : -1, good=fq>=0 && !towerProblem(me,fq);
        ctx.lineWidth=1.5*dpr/zoom; ctx.setLineDash([3*dpr/zoom,2*dpr/zoom]);
        for (const k of slots){ if (k<0 || k===fq) continue; ctx.strokeStyle=pType[k]===B_TOWER ? 'rgba(255,255,255,.35)' : 'rgba(255,236,170,.8)'; ctx.strokeRect((k%PW)*PS+1,((k/PW)|0)*PS+1,PS-2,PS-2); }
        ctx.setLineDash([]);
        if (fq>=0){
          const px=(fq%PW)*PS, py=((fq/PW)|0)*PS;
          ctx.globalAlpha=0.75; ctx.drawImage(ghostOf(B_TOWER),px,py); ctx.globalAlpha=1;
          ctx.strokeStyle=good?'rgba(143,227,155,.95)':'rgba(255,90,70,.9)'; ctx.lineWidth=2*dpr/zoom; ctx.strokeRect(px,py,PS,PS);
        }
      } else if (client.block && me){   // four at a time: a square of 2 by 2 plots
        const plan=blockPlan(me,q,client.placing,'any'), good=!plan.problem;
        ctx.globalAlpha=0.7; for (let i=0;i<4;i++) ctx.drawImage(ghostOf(client.placing),((hx>>2)+(i%2))*PS,((hy>>2)+((i/2)|0))*PS); ctx.globalAlpha=1;
        ctx.strokeStyle=good?'rgba(143,227,155,.95)':'rgba(255,90,70,.9)'; ctx.lineWidth=2*dpr/zoom;
        ctx.strokeRect((hx>>2)*PS,(hy>>2)*PS,2*PS,2*PS);
      } else {
      // in the tutorial a building with holograms goes only on one of them: near one, the preview snaps to it (since v162)
      const hs=client.tutorial ? client.holo.filter(h => h.type===client.placing) : [];
      let gq=q, good=ok;
      if (hs.length){ let bd=2.6; gq=-1; for (const h of hs){ const d=Math.hypot((h.q%PW)-(q%PW),((h.q/PW)|0)-((q/PW)|0)); if (d<bd){ bd=d; gq=h.q; } } good=gq>=0 && !!me && !!s && canAfford(me,s) && !placeProblem(me,gq,client.placing,'any'); if (gq<0) gq=q; }
      ctx.globalAlpha=0.7; ctx.drawImage(ghostOf(client.placing,turned ? 1 : 0),(gq%PW)*PS,((gq/PW)|0)*PS); ctx.globalAlpha=1;
      ctx.strokeStyle=good?'rgba(143,227,155,.95)':'rgba(255,90,70,.9)'; ctx.lineWidth=2*dpr/zoom;
      ctx.strokeRect((gq%PW)*PS,((gq/PW)|0)*PS,fw*PS,fh*PS);
      }
    } else if (client.state==='play' && client.settling){
      drawSettlePreview();
    } else if (client.state==='spawn'){
      const b=findBlock(hx,hy,0), bx=Math.round(hx/4)-1, by=Math.round(hy/4)-1;
      ctx.strokeStyle=b?'rgba(255,230,120,.95)':'rgba(255,90,70,.9)'; ctx.lineWidth=2*dpr/zoom;
      ctx.strokeRect(bx*PS,by*PS,2*PS,2*PS);
      if (b){ ctx.globalAlpha=0.25; ctx.fillStyle=PLAYER_COL; ctx.beginPath(); ctx.arc(bx*PS+PS,by*PS+PS,26,0,Math.PI*2); ctx.fill(); ctx.globalAlpha=1; }
    } else if (isLand[hover.tile]){ ctx.fillStyle='rgba(255,255,255,.35)'; ctx.fillRect(hx*RS,hy*RS,RS,RS); }
  }
}

const nwW: number[]=[], nwV: number[]=[], nwFont: string[]=[], nwLabel: string[]=[];   // each kingdom's name as last measured: its width, the fonts' version, its lettering and words
const strengthFont: string[]=[];   // (the strength's lettering for each size, made once: since v191)
function drawKingdomNames(now: number, dt: number, w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, nameA: number){
  const N=W.nations;
  for (let i=1;i<N.length;i++){
    const n=N[i]; if (!n.alive || n.tiles<10) continue;
    const fade=nameLay(i) ? 1-nameA : 1; if (fade<=0.01) continue;   // (in the overview, a kingdom holding whole regions has its name over its land instead)
    ctx.globalAlpha=fade;
    if (labX[i]<0){ labX[i]=n.ltx; labY[i]=n.lty; } else { const k=Math.min(1,dt*2.5); labX[i]+=(n.ltx-labX[i])*k; labY[i]+=(n.lty-labY[i])*k; }
    const lx=labX[i], ly=labY[i];
    const size=clamp(Math.sqrt(n.tiles)*0.5,3.2,20)*zoom*K; if (size<7*dpr) continue;
    const fs=Math.min(size,30*dpr);
    // lift the label off the castle while the kingdom is still small
    const nearCap = n.capTile>=0 && Math.abs(lx-n.capTile%TW)<7 && Math.abs(ly-((n.capTile/TW)|0))<7;
    const sx=((lx*RS+RS/2)-camX)*zoom, sy=((ly*RS+RS/2)-camY)*zoom-(nearCap?13*K*zoom:0);
    if (sx<-100||sy<-50||sx>w+100||sy>h+50) continue;
    const label=trName(n.name);   // (a player's kingdom carries the name he gave it, since v117; a country's in the player's language)
    const font=nameFont(i,fs,label,600); ctx.font=font;   // (in the lettering he chose, since v150)
    // your name in gold, allies in green, kingdoms at war with you in red
    const st=client.state==='play' ? standing0(i) : null, rel=st==='ally' ? '#8fe39b' : st ? '#ff9a8a' : null;
    const traitor=isTraitor(i);   // (a faction traitor: its name red for all to see)
    ctx.lineWidth=Math.max(2,fs*0.2); ctx.strokeStyle=traitor ? 'rgba(70,0,0,.95)' : 'rgba(8,14,22,.85)'; ctx.fillStyle=traitor ? '#ff4040' : i===PLAYER?'#ffe27a':rel ?? '#ffffff';
    ctx.strokeText(label,sx,sy-fs*0.35); ctx.fillText(label,sx,sy-fs*0.35);
    // (the name's width kept while its lettering, size and words stay the same, since v189: measured every frame before, an object for the
    // garbage collector each time)
    let nw=nwW[i]; if (nwV[i]!==fontsVer || nwFont[i]!==font || nwLabel[i]!==label){ nw=ctx.measureText(label).width; nwW[i]=nw; nwV[i]=fontsVer; nwFont[i]=font; nwLabel[i]=label; }
    { const fh=Math.max(9,Math.round(fs*0.7)), fw=Math.round(fh*1.5);   // the kingdom's flag, to the left of its name
      drawFlag(ctx,n.code,sx-nw/2-fw-Math.round(fs*0.2),sy-fs*0.35-fh/2,fw,fh);
      if (st) relationSign(st,sx+nw/2+fh*0.95,sy-fs*0.35,fh*0.62,now);   // (a war sign by an enemy's name, an ally sign by a friend's)
      if (badged(i)) grandBadge(i,sx,sy-fs*0.35-fh*1.35,Math.max(12,fh*1.25),now); }   // (the crown, or the rival's swords, over the name)
    if (client.state==='play'){ const j=nKS++; ksI[j]=i; ksX[j]=sx; ksY[j]=sy+fs*0.55; ksT[j]=(fs*0.72)|0; ksA[j]=fade; ksC[j]=i===PLAYER?'#ffe27a':rel ?? '#e9eef3'; }   // (while the regions are chosen, the names alone)
  }
  // the strengths under the names, after all of them (since v191: one lettering after the other, not the two in turn: a change of lettering
  // is an object for the collector, the same one again is not)
  for (let j=0;j<nKS;j++){
    const i=ksI[j], n=N[i], ts=ksT[j];
    ctx.globalAlpha=ksA[j]; ctx.font=strengthFont[ts] ??= `500 ${ts}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; ctx.lineWidth=Math.max(2,ts*0.22);
    ctx.fillStyle=ksC[j]; ctx.strokeStyle='rgba(8,14,22,.85)';
    if (strengthOf[i]!==n.strength || strengthText[i]===undefined){ strengthOf[i]=n.strength; strengthText[i]=fmt(n.strength); }
    const st2=strengthText[i]; ctx.strokeText(st2,ksX[j],ksY[j]); ctx.fillText(st2,ksX[j],ksY[j]);
  }
  nKS=0;
}
let nKS=0; const ksI: number[]=[], ksX: number[]=[], ksY: number[]=[], ksT: number[]=[], ksA: number[]=[], ksC: string[]=[];   // (this frame's strengths to draw, the first nKS)

const UI_FONTS: string[]=[];
/** The labels' lettering at fs pixels, weight w (0: 600, 1: 700, 2: 600 italic), made once a size (since v192: a string made for each kind
    of label every frame before). Set only once something is drawn in it: a change of lettering costs the canvas, and most frames most kinds
    of label have nothing to show. */
function uiFont(w: number, fs: number){ return UI_FONTS[fs*3+w] ??= `${w===2 ? '600 italic' : w ? '700' : '600'} ${fs}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; }
function drawBids(now: number, w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, zs: number){
  {
    const fs=Math.round(Math.min(18,Math.max(12,zs*3.2))*dpr);
    ctx.lineWidth=Math.max(2,fs*0.22);
    const live=bids(PLAYER); let set=false;   // (since v196 only those the player is in: his own pushes, and those into his ground; every push on the map before)
    if (bidAt.size) for (const r of bidAt.keys()){ let on=false; for (let i=0;i<live.length;i++) if (live[i].r===r){ on=true; break; } if (!on) bidAt.delete(r); }
    for (let bi=0;bi<live.length;bi++){ const b=live[bi];
      // (since v124 it keeps its place, moving to the border's new middle only every 3 seconds, with a short glide: not with every tile bought)
      let p=bidAt.get(b.r); if (!p){ p={ x:b.x, y:b.y, fx:b.x, fy:b.y, tx:b.x, ty:b.y, t:now }; bidAt.set(b.r,p); }
      if (now-p.t>=BID_MOVE_MS){ p.fx=p.x; p.fy=p.y; p.tx=b.x; p.ty=b.y; p.t=now; }
      const g=reduceMotion ? 1 : Math.min(1,(now-p.t)/400), e=g*g*(3-2*g); p.x=p.fx+(p.tx-p.fx)*e; p.y=p.fy+(p.ty-p.fy)*e;
      const sx=((p.x*RS+RS/2)-camX)*zoom, sy=((p.y*RS+RS/2)-camY)*zoom-fs*1.4;
      if (sx<-100||sy<-40||sx>w+100||sy>h+40) continue;
      if (!set){ set=true; ctx.font=uiFont(1,fs); }
      const text=bidText.get(b.gold) ?? bidText.set(b.gold,tr(`${fmt(b.gold)} ducats`)), tw=ctx.measureText(text).width, fh=Math.round(fs*0.72), fw=Math.round(fh*1.5), pad=Math.round(fs*0.35);
      const bw=fw+pad*3+tw, x0=sx-bw/2, y0=sy-fs*0.6;
      ctx.fillStyle='rgba(8,14,22,.78)'; ctx.fillRect(x0,y0,bw,fs*1.2);
      ctx.fillStyle=b.o===PLAYER ? '#5fd36a' : '#d0661c'; ctx.fillRect(x0,y0+fs*1.2-2*dpr,bw,2*dpr);
      drawFlag(ctx,W.nations[b.o].code,x0+pad,sy-fh/2,fw,fh);
      ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.fillStyle=b.o===PLAYER ? '#6fe07a' : '#e0761f';
      const tx=x0+pad*2+fw+tw/2; ctx.strokeText(text,tx,sy); ctx.fillText(text,tx,sy);
      // a little arrow under it, pointing down at the border
      ctx.fillStyle='rgba(8,14,22,.78)'; ctx.beginPath(); ctx.moveTo(sx-5*dpr,y0+fs*1.2); ctx.lineTo(sx+5*dpr,y0+fs*1.2); ctx.lineTo(sx,y0+fs*1.2+6*dpr); ctx.fill();
    }
  }
}

function drawUnitLabels(w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, zs: number){
  const N=W.nations;
  {
    const fs=Math.round(Math.min(15,Math.max(11,zs*2.8))*dpr);
    const font=uiFont(0,fs); let set=false; ctx.lineWidth=Math.max(2,fs*0.25); ctx.strokeStyle='rgba(8,14,22,.9)';
    for (let i=1;i<N.length;i++){ const U=units[i]; if (!U) continue; for (let j=0;j<U.length;j++){ const u=U[j];
      const sx=(u.x*K-camX)*zoom; if (sx<-80||sx>w+80) continue;   // (off screen across: nothing more looked at)
      let row=Infinity; const P=u.plots; for (let k=0;k<P.length;k++){ const r=(P[k]/PW)|0; if (r<row) row=r; }
      const top=row*PS, sy=(top-camY)*zoom-fs*0.7;
      if (sy<-20||sy>h+20) continue;
      if (!set){ set=true; ctx.font=font; }
      const L=labelOf(u,font), text=L.text, tw=L.w, sq=Math.round(fs*0.55);
      ctx.fillStyle='rgba(8,14,22,.9)'; ctx.fillRect(sx-tw/2-sq-5*dpr,sy-sq/2-1*dpr,sq+2*dpr,sq+2*dpr);
      drawFlag(ctx,N[i].code,sx-tw/2-sq*1.5-4*dpr,sy-sq/2,sq*1.5,sq);   // the kingdom's flag
      ctx.fillStyle=occupiedUnit(u) ? '#ffa04a' : i===PLAYER ? '#ffe27a' : '#f2f5f8'; ctx.strokeText(text,sx,sy); ctx.fillText(text,sx,sy);   // (orange: its barracks occupied, no recruits reach it)
      if (i===PLAYER && upgradesWaiting(u)){ ctx.fillStyle='#8fe39b'; const t='+'; ctx.strokeText(t,sx+tw/2+fs*0.45,sy); ctx.fillText(t,sx+tw/2+fs*0.45,sy); }   // better armour on its racks for some of its army away (since v133)
    } }
  }
}
/** A barracks' label (unitLabel, in the player's language) and its width in `font`, made again only when what it says may have changed
    (since v187: for every barracks on screen, every frame, its soldiers were sifted into lists, its label joined, translated and measured
    anew). What the label is made of is read into USIG, a list of numbers, and compared with what it was. */
const uLabel=new WeakMap<Unit, { sig: number[]; lang: string; text: string; font: string; w: number }>();
const USIG: number[]=[];
function labelOf(u: Unit, font: string){
  const M=u.members; let n=0, t1=0, t2=0, t3=0;
  for (let i=0;i<M.length;i++){ const h=M[i]; if (!h.arch && !h.elite){ const t=h.tier; if (t===1) t1++; else if (t===2) t2++; else if (t===3) t3++; } }   // (the spearmen by tier)
  USIG[n++]=M.length; USIG[n++]=u.cap; USIG[n++]=t1; USIG[n++]=t2; USIG[n++]=t3; USIG[n++]=u.archCap; USIG[n++]=u.archers;
  const P=u.plots; USIG[n++]=P.length;
  for (let j=0;j<P.length;j++){ const q=P[j], e=pElite[q]; USIG[n++]=q; USIG[n++]=e; if (e){ let k=0; for (let i=0;i<M.length;i++){ const h=M[i]; if (h.elite && h.base===q) k++; } USIG[n++]=k; } }   // (each elite barracks' men)
  let L=uLabel.get(u);
  let same=!!L && L.sig.length===n && L.lang===lang;
  if (same){ const S=L!.sig; for (let k=0;k<n;k++) if (S[k]!==USIG[k]){ same=false; break; } }
  if (!same){ const text=tr(unitLabel(u)); L={ sig:USIG.slice(0,n), lang, text, font:'', w:0 }; uLabel.set(u,L); }
  if (L!.font!==font){ L!.font=font; L!.w=ctx.measureText(L!.text).width; }
  return L!;
}

function drawArmyLabels(now: number, w: number, h: number, zoom: number, camX: number, camY: number, dpr: number){
  {
    const fs=Math.round(11*dpr); ctx.font=uiFont(0,fs); ctx.lineWidth=Math.max(2,fs*0.25);
    for (const [id,x] of leaders()){
      const p=humanById(id); if (!p || p.hp<=0 || indoors(p) || inBarracks(p)) continue;
      const rank=rankOf(x); walkers.at(p.id,p.x,p.y,now);   // (its army known: since v184 every army's ranks were searched for him, every frame)
      const sx=(walkers.x*K-camX)*zoom, sy=(walkers.y*K-camY)*zoom+3*zoom+fs*0.6;
      if (sx<-60||sy<-20||sx>w+60||sy>h+20) continue;
      ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.fillStyle=x.o===PLAYER ? '#ffe27a' : '#f2f5f8';
      const lk=x.men*8+rank, t=armyText.get(lk) ?? armyText.set(lk,tr(`${RANKS[rank]} · ${x.men}`)); ctx.strokeText(t,sx,sy); ctx.fillText(t,sx,sy);
    }
  }
}

/** A die's pips, x and y in turn, by its roll (1-6). */
const PIPS: readonly (readonly number[])[]=[[],[0,0],[-1,-1,1,1],[-1,-1,0,0,1,1],[-1,-1,1,-1,-1,1,1,1],[-1,-1,1,-1,0,0,-1,1,1,1],[-1,-1,1,-1,-1,0,1,0,-1,1,1,1]];
function drawBattleDice(w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, zs: number){
  {
    const fs=Math.round(Math.max(11,Math.min(15,zs*3))*dpr);
    for (const x of W.armies){
      if (x.mode!==3 || !x.roll) continue;
      const back=14+Math.max(0,x.rows.length-3)*2.6;
      const px=(x.x-x.fx*back)*K, py=(x.y-x.fy*back)*K-10, sx=(px-camX)*zoom+fs*0.95, sy=(py-camY)*zoom;
      if (sx<-40||sy<-40||sx>w+40||sy>h+40) continue;
      const s2=fs*1.5, good=x.roll>3, bad=x.roll<3, pct=x.roll<=3 ? (x.roll-3)*10 : Math.round((x.roll-3)*20/3);
      ctx.fillStyle='rgba(8,14,22,.9)'; ctx.fillRect(sx-s2/2-2*dpr,sy-s2/2-2*dpr,s2+4*dpr,s2+4*dpr);
      ctx.fillStyle=good ? '#bfe9a0' : bad ? '#ffb0a0' : '#f2f0e6'; ctx.fillRect(sx-s2/2,sy-s2/2,s2,s2);
      // the pips
      ctx.fillStyle='#2a1c10'; const p=s2*0.13, o=s2*0.27;
      const pips=PIPS[x.roll>=1 && x.roll<=5 ? x.roll : 6];
      for (let k=0;k<pips.length;k+=2) ctx.fillRect(sx+pips[k]*o-p/2,sy+pips[k+1]*o-p/2,p,p);
      // the phase's icon, in a plate left of the die
      const fire=x.phase===PH_FIRE, ix=sx-s2*1.12, u=s2/10;
      ctx.fillStyle='rgba(8,14,22,.9)'; ctx.fillRect(ix-s2/2-2*dpr,sy-s2/2-2*dpr,s2+4*dpr,s2+4*dpr);
      ctx.fillStyle=fire ? '#3a2c1c' : '#2a2f38'; ctx.fillRect(ix-s2/2,sy-s2/2,s2,s2);
      ctx.lineCap='round'; ctx.lineWidth=Math.max(1.5,u*1.1);
      if (fire){   // a drawn bow and its arrow
        ctx.strokeStyle='#c9925a'; ctx.beginPath(); ctx.arc(ix-u*1.5,sy,u*3.6,-Math.PI*0.42,Math.PI*0.42); ctx.stroke();
        ctx.strokeStyle='#e8e0c8'; ctx.lineWidth=Math.max(1,u*0.6); ctx.beginPath(); ctx.moveTo(ix-u*0.1,sy-u*3.3); ctx.lineTo(ix-u*2.6,sy); ctx.lineTo(ix-u*0.1,sy+u*3.3); ctx.stroke();
        ctx.strokeStyle='#f2f0e6'; ctx.lineWidth=Math.max(1.5,u*0.9); ctx.beginPath(); ctx.moveTo(ix-u*2.6,sy); ctx.lineTo(ix+u*3.6,sy); ctx.moveTo(ix+u*2.2,sy-u*1.3); ctx.lineTo(ix+u*3.6,sy); ctx.lineTo(ix+u*2.2,sy+u*1.3); ctx.stroke();
      } else {      // crossed swords
        for (let sg=-1;sg<=1;sg+=2){
          ctx.strokeStyle='#dfe5ea'; ctx.lineWidth=Math.max(1.5,u*1.1); ctx.beginPath(); ctx.moveTo(ix-sg*u*3.2,sy+u*3.2); ctx.lineTo(ix+sg*u*3.2,sy-u*3.2); ctx.stroke();
          ctx.strokeStyle='#c9925a'; ctx.lineWidth=Math.max(1.5,u*1.2); ctx.beginPath(); ctx.moveTo(ix-sg*u*3.0,sy+u*1.2); ctx.lineTo(ix-sg*u*1.2,sy+u*3.0); ctx.stroke();
        }
      }
      // the phase's three ticks: one pip lit for each begun
      const done=Math.min(3,1+(((W.tickN-x.since)%PHASE_TICKS)/BATTLE_TICK|0));
      for (let k=0;k<3;k++){ ctx.fillStyle=k<done ? (fire ? '#ffb24a' : '#dfe5ea') : 'rgba(255,255,255,.22)'; ctx.fillRect(ix-s2/2+k*(s2/3)+1*dpr,sy+s2/2+3*dpr,s2/3-2*dpr,2.5*dpr); }
      ctx.font=uiFont(1,fs); ctx.lineWidth=Math.max(2,fs*0.25); ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.textAlign='center';
      ctx.fillStyle=good ? '#bfe9a0' : bad ? '#ffb0a0' : '#f2f0e6'; const dk=(fire ? 1 : 0)*100000+pct+50000, t=diceText.get(dk) ?? diceText.set(dk,tr(`${fire ? 'Fire' : 'Melee'} ${pct>0 ? '+' : ''}${pct}%`));
      ctx.strokeText(t,sx-s2*0.56,sy+s2*1.12); ctx.fillText(t,sx-s2*0.56,sy+s2*1.12);
    }
  }
}

function drawRegionNames(w: number, h: number, zoom: number, camX: number, camY: number, dpr: number, zs: number){
  {
    const fs=Math.round(Math.min(16,Math.max(11,zs*5))*dpr); ctx.lineWidth=Math.max(2,fs*0.25); let set=false;
    // (the occupied regions of the player's, or held by the player, in order, then the free one under the pointer if it is not one of them:
    // the same as a set of them made every frame before, since v188 looked at in place)
    const ht=hover.tile, hr=ht>=0 && !owner[ht] && isLand[ht] && region[ht] ? region[ht] : 0;
    const shown=(r: number) => { const o=W.rOcc[r]; return !!o && (o===PLAYER || W.rOwner[r]===PLAYER); };
    for (let k=1, last=RG.n+(hr && !shown(hr) ? 1 : 0);k<last;k++){
      const r=k<RG.n ? k : hr; if (k<RG.n && !shown(r)) continue;
      const f=RG.flag[r]; if (f<0) continue;
      const sx=(((f%TW)*RS+2)-camX)*zoom, sy=((((f/TW)|0)*RS+RS)-camY)*zoom+fs*0.9;
      if (sx<-120||sy<-20||sx>w+120||sy>h+20) continue;
      if (!set){ set=true; ctx.font=uiFont(2,fs); }
      const cut=!!W.rOcc[r] && !W.rLegal[r], name=tr(cut ? `${RG.names[r]} · cut off` : RG.names[r]);
      ctx.strokeStyle='rgba(8,14,22,.9)'; ctx.fillStyle=cut ? '#d8d8d8' : '#ffe9a8'; ctx.strokeText(name,sx,sy); ctx.fillText(name,sx,sy);
    }
  }
}

let floatFont='', floatFs=-1;   // (the floats' font, made once for its size: since v189 set once a frame, not once a float)
function drawFloats(now: number, zoom: number, camX: number, camY: number, dpr: number){
  let set=false;
  for (let i=floats.length-1;i>=0;i--){
    const f=floats[i], age=(now-f.t0)/1000; if (age>1.3){ floats.splice(i,1); continue; }
    const sx=(f.x*K-camX)*zoom, sy=(f.y*K-camY)*zoom-age*36*dpr;
    if (!set){ set=true; const fs=(16*dpr)|0;
      if (fs!==floatFs){ floatFs=fs; floatFont=`700 ${fs}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; }
      ctx.font=floatFont; ctx.lineWidth=3*dpr; ctx.strokeStyle='rgba(8,14,22,.9)'; }
    ctx.globalAlpha=1-age/1.3; ctx.fillStyle=f.c;
    { const ft=tr(f.text); ctx.strokeText(ft,sx,sy); ctx.fillText(ft,sx,sy); }
  }
}
