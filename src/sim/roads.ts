/* ---------- the ways armies march ----------
   An army's way: the regions it goes through are picked by a search over the region map (a third
   kingdom's regions dearer), then the way is found over the tiles of those regions and their
   neighbours only, and pulled straight (no zigzag from flag to flag, no going back). Water is never a wall: it is dear to cross, and soldiers cross
   it in small boats (a strait, a bay in the way, a way home from an island), so every way exists and
   no army is ever stuck on a shore. */
import { TW, TH, NT, TMULT } from '../core/constants';
import { W, owner, terr, isLand, waste } from './state';
import { hypot } from '../core/dmath';
import { RG, region } from './regions';
import { atOnce } from './steps';

const WATER_COST = 7;            // a tile of water costs this much (soldiers row across)
const THIRD_COST = 3;            // a third kingdom's ground (neither ours, an ally's nor an enemy's) costs this much more
const WASTE_COST = 60;           // a tile of the wasteland (since v175): land in no region, gone round by any other way there is, the sea too

let gCost=new Float32Array(0), gSeen=new Int32Array(0), gFrom=new Int32Array(0), gSeq=0;
let heap=new Int32Array(0), heapK=new Float32Array(0);
// the blocks the coarse search has gone on from (each tile's cost: from the ground's table below, since v184)
let cShut=new Int32Array(0);
// the cost a tile (block) was gone on from at, this search (since v182): a heap entry left behind by a better way found later is passed over,
// not gone on from again at the same cost, which changed nothing (every neighbour already as cheap); it still counts as a step, so the caps
// stop the searches where they did. (Below 32000 only: there a neighbour's cost, kept in single precision, is always within the 1e-3 the
// search allows; above it, rounding could let the same step through again, as it did.)
let xSeen=new Int32Array(0), xCost=new Float32Array(0);
function fit(){ if (gCost.length!==NT){ gCost=new Float32Array(NT); gSeen=new Int32Array(NT); gFrom=new Int32Array(NT); heap=new Int32Array(NT); heapK=new Float32Array(NT); cShut=new Int32Array(NT); xSeen=new Int32Array(NT); xCost=new Float32Array(NT); } }

/* Each tile's ground cost (water, the waste, or its terrain's), and whether it is plain land a third kingdom's ownership makes dearer: worked
   out once a match (since v184; as the blocks' are, below), the ground being the same all match. The search adds only the owners. */
let groundCost=new Float64Array(0), plainLand=new Uint8Array(0), groundFor: unknown=null;
function ground(){
  if (groundFor===W.nations && groundCost.length===NT) return;
  groundFor=W.nations; groundCost=new Float64Array(NT); plainLand=new Uint8Array(NT);
  for (let t=0;t<NT;t++){ if (!isLand[t]) groundCost[t]=WATER_COST; else if (waste[t]) groundCost[t]=WASTE_COST; else { groundCost[t]=TMULT[terr[t]] || 1; plainLand[t]=1; } }
}
let third=new Uint8Array(0);   // (by kingdom: is its ground dearer to the searching kingdom, a third kingdom's, neither at war with it nor allied)
/* ---------- a search a slice at a time (since v185) ----------
   A search that looks far (one that fails has looked at tens of thousands of tiles first; a way round a sea, at most of the map's blocks)
   took tens of milliseconds at once late in a game: a hitch in the picture. So the searches below go on SLICE steps at a time and stop
   between (generators: yield), and a tick worked through in parts (sim.ts tickSteps) stops in the middle of one as anywhere else, a frame
   is drawn, and it goes on where it was. The same steps in the same order: the same ways. (findWay and rideWay work one through at once.)
   Only one search is under way at a time (they share the tables below): nothing else runs while one waits but the drawing. */
const SLICE = 4096;
let waiting=false;   // (a search stopped between slices: another begun now would spoil it)
function begin(){ if (waiting) throw new Error('a route search begun while another waits'); waiting=true; }
// the tile search under way: its goal (the tile, and where it is), its box, its lane, how far it may look, its stamp, the heap's size, the steps taken
let sGoal=0, sGx=0, sGy=0, sX0=0, sY0=0, sX1=0, sY1=0, sLane: Uint8Array | null=null, sCap=0, sStamp=0, sN=0, sSteps=0;
/** The best way over tiles from s to g (A*, a little greedy), within the box, only over the regions of `lane` (water always) if given;
    the ground of a kingdom `o` is neither at war with nor allied to costs more (o 0: no one's ground is dearer). Tiles from s to g, or null.
    (Since v184 the same search worked through faster: each tile's cost from the ground's table and the kingdoms' (third), the heap's steps
    and the distance to the goal written out in the loop, the eight neighbours in the same order; the same ways, step for step. Since v185
    a slice at a time.) */
function* search(o: number, s: number, g: number, x0: number, y0: number, x1: number, y1: number, lane: Uint8Array | null, cap=300000): Generator<void, number[] | null, void> {
  begin();
  fit(); ground();
  const stamp=++gSeq, gx=g%TW, gy=(g/TW)|0, M=W.M, atWar=W.atWar, ally=W.ally;
  if (third.length<M) third=new Uint8Array(Math.max(M,64));
  for (let w=0;w<M;w++) third[w]=o && w && w!==o && !atWar[o*M+w] && !ally[o*M+w] ? 1 : 0;
  let n=0;
  // the start, pushed
  { const dx=Math.abs(s%TW-gx), dy=Math.abs(((s/TW)|0)-gy), k=(dx+dy-0.59*Math.min(dx,dy))*1.3;
    gSeen[s]=stamp; gCost[s]=0; gFrom[s]=-1; if (n<heap.length){ heap[0]=s; heapK[0]=k; n=1; } }
  sGoal=g; sGx=gx; sGy=gy; sX0=x0; sY0=y0; sX1=x1; sY1=y1; sLane=lane; sCap=cap; sStamp=stamp; sN=n; sSteps=0;
  let r: number;
  while ((r=searchOn(SLICE))===0) yield;
  waiting=false; sLane=null;
  if (r<0) return null;
  const tiles: number[]=[]; for (let t=g; t>=0; t=gFrom[t]) tiles.push(t);
  return tiles.reverse();
}
/** The tile search under way, `budget` steps further at most: 1 when it has come to the goal, -1 when it gives up (it has looked as far as it
    may, or there is nowhere left to look), 0 when it is not done yet. */
function searchOn(budget: number): number {
  const g=sGoal, gx=sGx, gy=sGy, x0=sX0, y0=sY0, x1=sX1, y1=sY1, lane=sLane, cap=sCap, stamp=sStamp, stop=sSteps+budget;
  const GC=groundCost, PL=plainLand, OW=owner, LAND=isLand, REG=region, gS=gSeen, gC=gCost, gF=gFrom, xS=xSeen, xC=xCost, HP=heap, HK=heapK, HL=heap.length;
  let n=sN, steps=sSteps, out=-1;
  while (n>0 && steps<cap){
    if (steps>=stop){ out=0; break; }
    steps++;
    // pop
    const c=HP[0]; n--;
    if (n>0){ const lt=HP[n], lk=HK[n]; let i=0; for (;;){ let ch=2*i+1; if (ch>=n) break; if (ch+1<n && HK[ch+1]<HK[ch]) ch++; if (HK[ch]>=lk) break; HP[i]=HP[ch]; HK[i]=HK[ch]; i=ch; } HP[i]=lt; HK[i]=lk; }
    if (c===g){ out=1; break; }
    const base=gC[c];
    if (xS[c]===stamp && xC[c]===base && base<32000) continue;   // (gone on from already, at this cost)
    xS[c]=stamp; xC[c]=base;
    const cx=c%TW, cy=(c/TW)|0, lc=LAND[c], cc=PL[c] && third[OW[c]] ? GC[c]*THIRD_COST : GC[c];
    for (let dy=-1;dy<=1;dy++){
      const ny=cy+dy; if (ny<y0 || ny>y1) continue;
      for (let dx=-1;dx<=1;dx++){
        if (!dx && !dy) continue;
        const nx=cx+dx; if (nx<x0 || nx>x1) continue;
        const k=ny*TW+nx, lk=LAND[k];
        if (lane && lk && !lane[REG[k]] && k!==g) continue;
        if (dx && dy && lc!==lk && (LAND[cy*TW+nx]!==lk || LAND[ny*TW+cx]!==lk)) continue;   // (no slipping between land and sea across a corner)
        const ck=PL[k] && third[OW[k]] ? GC[k]*THIRD_COST : GC[k];
        const ng=base+(ck+cc)*0.5*(dx && dy ? 1.414 : 1);
        if (gS[k]===stamp && gC[k]<=ng+1e-3) continue;   // (costs are kept in single precision: a way no better than the one known is no better)
        gS[k]=stamp; gC[k]=ng; gF[k]=c;
        // push, keyed by the cost so far and the distance to the goal
        if (n<HL){
          const ex=Math.abs(nx-gx), ey=Math.abs(ny-gy), key=ng+(ex+ey-0.59*Math.min(ex,ey))*1.3;
          let i=n++; while (i>0){ const p=(i-1)>>1; if (HK[p]<=key) break; HP[i]=HP[p]; HK[i]=HK[p]; i=p; } HP[i]=k; HK[i]=key;
        }
      }
    }
  }
  sN=n; sSteps=steps;
  return out;
}
/** A way from tile s to tile g over the regions of `lane` (and the water), else in the box round the two; a long way the box search can't
    find quickly (across a sea, round a great bay) is found on a coarse grid of 4×4 tiles over the whole map, which always finds one. */
function* wayTiles(o: number, s: number, g: number, lane: Uint8Array | null, effort=1): Generator<void, number[], void> {
  const sx=s%TW, sy=(s/TW)|0, gx=g%TW, gy=(g/TW)|0, key0=(regionNear(s)*RG.n+regionNear(g))*4+(effort<1 ? 2 : 0);
  for (let $i=0, $L=[[40, true, 120000], [40, false, 60000]] as [number, boolean, number][]; $i<$L.length; $i++){ const $e=$L[$i], m=$e[0], useLane=$e[1], cap=$e[2];
    if (useLane && !lane) continue;
    const key=key0+(useLane ? 1 : 0), at=failed.get(key);
    if (at!==undefined && W.tickN>=at && W.tickN-at<FAIL_TICKS) continue;   // (it failed between these two regions a little while ago: it would again)
    const t=yield* search(o,s,g,Math.max(0,Math.min(sx,gx)-m),Math.max(0,Math.min(sy,gy)-m),Math.min(TW-1,Math.max(sx,gx)+m),Math.min(TH-1,Math.max(sy,gy)+m),useLane ? lane : null,(cap*effort)|0);
    if (t) return t;
    failed.set(key,W.tickN);
  }
  return yield* coarse(s,g);
}
/* A tile search that fails has looked as far as it may (tens of thousands of tiles) before the coarse way is taken: late in a game, with
   armies sent far and often, those failures were four fifths of all the searching. So a failure between two regions is remembered for two
   minutes, and the searches between them go straight to the coarse way meanwhile (since v164). */
const FAIL_TICKS = 2400;
const failed=new Map<number, number>();   // (the regions from and to, the effort and the stage → the tick it last failed)
/** The searches' tables, the ground's costs and the blocks' (each the size of the map, and the ground the same all match) made ready as a
    match is set up (since v205), not by the first search, an army's first order a minute or two in: tens of megabytes made in one tick,
    and the collector's pass after them, a tick of 60 to 80 ms. The same tables and costs as the first search would have made. */
export function warmWays(){
  fit(); ground();
  const BW=Math.ceil(TW/4), BH=Math.ceil(TH/4);
  blockCosts(BW,BH,(b: number) => Math.min(TH-1,((b/BW)|0)*4+2)*TW+Math.min(TW-1,(b%BW)*4+2));
}
export const resetWays = () => { failed.clear(); blockFor=null; groundFor=null; roads.clear(); waiting=false; sLane=null; coarseWays.clear(); coarseFor=null; };
/* Each block's cost (the coarse grid's), worked out once a match (since v182): it is the ground's alone, and the ground does not change in a
   match. Before, each search worked it out again, block by block (a way across the map looked at nearly every block of it, tens of ms). */
let blockCost=new Float64Array(0), blockFor: unknown=null;
function blockCosts(BW: number, BH: number, mid: (b: number) => number){
  if (blockFor===W.nations && blockCost.length===BW*BH) return blockCost;
  blockFor=W.nations; blockCost=new Float64Array(BW*BH);
  for (let b=0;b<BW*BH;b++){ const t=mid(b); blockCost[b]=waste[t] ? WASTE_COST : isLand[t] ? TMULT[terr[t]] || 1 : WATER_COST; }
  return blockCost;
}
/** A rider's way from pixel (sx,sy) to (gx,gy), as waypoints in pixels: from flag to flag of the regions on the way (since v182), else over the
    blocks (coarse), land or water alike, as a man on horseback rides (since v112: a reinforcement riding to its army; the tile by tile search
    took tens of milliseconds, a failed one more). */
export function* rideWaySteps(sx: number, sy: number, gx: number, gy: number): Generator<void, number[], void> {
  const s=tileOf(sx,sy), g=tileOf(gx,gy), a=regionNear(s), b=regionNear(g), out: number[]=[];
  // (since v182 by the regions' flags, a rider's road: the regions on the way, a search over the region map, not the blocks of the whole map; unless that goes far round)
  const chain=a && b && a!==b ? regionsBetween(0,a,b) : [];
  if (chain.length>=3 && chain.every(r => RG.flag[r]>=0) && flagLength(s,chain,g)<=ROAD_DETOUR*Math.max(8,tileDist(s,g))){
    for (let i=1;i<chain.length-1;i++){ const f=RG.flag[chain[i]]; out.push((f%TW)*2+1, ((f/TW)|0)*2+1); }
    out.push(gx,gy); return out;
  }
  const tiles=yield* coarse(s,g);
  for (let i=1;i<tiles.length-1;i++) out.push((tiles[i]%TW)*2+1, ((tiles[i]/TW)|0)*2+1);
  out.push(gx,gy);
  return out;
}
/** rideWay's way, worked out at once. */
export const rideWay = (sx: number, sy: number, gx: number, gy: number) => atOnce(rideWaySteps(sx,sy,gx,gy));
const REOPEN = 10000;
// the coarse search under way: the grid's width and height, the goal block (and where it is), the blocks' costs, its stamp, the heap's size, the steps taken
let cBW=0, cBH=0, cGoal=0, cGx=0, cGy=0, cCost=new Float64Array(0), cStamp=0, cN=0, cIt=0;
/** The way from tile s to tile g on blocks of 4×4 tiles (land or water by the tile in the middle of each), as the tiles in the middle of the blocks. */
function* coarse(s: number, g: number): Generator<void, number[], void> {
  const BW=Math.ceil(TW/4), BH=Math.ceil(TH/4), mid=(b: number) => Math.min(TH-1,((b/BW)|0)*4+2)*TW+Math.min(TW-1,(b%BW)*4+2);
  const bs=(((s/TW)|0)>>2)*BW+((s%TW)>>2), bg=(((g/TW)|0)>>2)*BW+((g%TW)>>2), gx=bg%BW, gy=(bg/BW)|0;
  const bc=blockCosts(BW,BH,mid);
  if (coarseFor!==bc){ coarseWays.clear(); coarseFor=bc; }
  const key=bs*BW*BH+bg;
  coarseStats.asked++;
  let blocks=coarseWays.get(key);
  if (blocks!==undefined) coarseStats.kept++;
  else {
    begin();
    fit();
    const stamp=++gSeq;
    cBW=BW; cBH=BH; cGoal=bg; cGx=gx; cGy=gy; cCost=bc; cStamp=stamp; cN=0; cIt=0;
    gSeen[bs]=stamp; gCost[bs]=0; gFrom[bs]=-1; coarsePush(bs,coarseH(bs));
    let r: number;
    while ((r=coarseOn(SLICE))===0) yield;
    waiting=false;
    if (r<0) blocks=null;
    else { let n=0; for (let b=bg; b>=0; b=gFrom[b]) n++; blocks=new Int32Array(n); for (let b=bg; b>=0; b=gFrom[b]) blocks[--n]=b; }
    if (coarseWays.size>=COARSE_KEEP) coarseWays.delete(coarseWays.keys().next().value!);
    coarseWays.set(key,blocks);
  }
  if (!blocks) return [s,g];
  const out=[s]; for (let i=1;i<blocks.length-1;i++) out.push(mid(blocks[i])); out.push(g);
  return out;
}
/* The coarse ways found, by the blocks they run from and to (since v205). The search over the blocks goes by the blocks' costs alone
   (blockCosts: the ground's, the same all match), from a fresh start each time (its tables stamped anew): the way between two blocks it
   finds is the same every time it is asked. So a way asked for again (an army sent to the same place from the same barracks, a rider on the
   same road: late in a world war, the same few dozen ways over and over, each up to tens of milliseconds) is the one found before, block
   for block, not a search again. The oldest go first past COARSE_KEEP; the whole lot when the blocks' costs are worked out again. */
const COARSE_KEEP = 2048;
const coarseWays=new Map<number, Int32Array | null>();   // (first block × blocks + last block → the blocks of the way, null: none found)
let coarseFor: Float64Array | null=null;
/** How many coarse ways were asked for, and how many of them came from those kept (for the benches). */
export const coarseStats = { asked: 0, kept: 0 };
/** How far block b is from the coarse search's goal (a little more than the way there could cost: a little greedy). */
function coarseH(b: number){ const BW=cBW, dx=Math.abs(b%BW-cGx), dy=Math.abs(((b/BW)|0)-cGy); return (dx+dy-0.59*Math.min(dx,dy))*1.2; }
function coarsePush(t: number, k: number){ if (cN>=heap.length) return; let i=cN++; while (i>0){ const p=(i-1)>>1; if (heapK[p]<=k) break; heap[i]=heap[p]; heapK[i]=heapK[p]; i=p; } heap[i]=t; heapK[i]=k; }
/** The coarse search under way, `budget` steps further at most: 1 when it has come to the goal, -1 when it gives up, 0 when it is not done yet. */
function coarseOn(budget: number): number {
  // (since v205 worked through as the tile search is, searchOn: the tables in locals, the heap's steps and the distance to the goal written
  // out in the loop, the eight neighbours in the same order; the same steps in the same order, the same ways. Before, coarsePop, coarseH and
  // coarsePush were called for every block, on the module's own variables: a long way round a sea took 20 to 30 ms at once)
  const BW=cBW, BH=cBH, bg=cGoal, bc=cCost, stamp=cStamp, stop=cIt+budget, gx=cGx, gy=cGy;
  const HP=heap, HK=heapK, HL=heap.length, gS=gSeen, gC=gCost, gF=gFrom, cS=cShut, xC=xCost;
  let n=cN, it=cIt, out=-1;
  while (n>0 && it<2000000){
    if (it>=stop){ out=0; break; }
    it++;
    const c=HP[0];
    { const lt=HP[--n], lk=HK[n]; let i=0; for (;;){ let ch=2*i+1; if (ch>=n) break; if (ch+1<n && HK[ch+1]<HK[ch]) ch++; if (HK[ch]>=lk) break; HP[i]=HP[ch]; HK[i]=HK[ch]; i=ch; } HP[i]=lt; HK[i]=lk; }   // (pop)
    if (c===bg){ out=1; break; }
    // (a little greedy, the search may come back to a block it has done, by a way a little shorter, and go on from it again: on a long
    // way round a sea that came to a million and more, half a second at a time. Past REOPEN steps each block is gone on from once only
    // (since v153); a way as good, give or take, and the ways found within REOPEN steps, nearly all of them, are what they were)
    if (it>REOPEN && cS[c]===stamp) continue;
    const base=gC[c];
    if (cS[c]===stamp && xC[c]===base && base<32000) continue;   // (gone on from already, at this cost)
    cS[c]=stamp; xC[c]=base;
    const cx=c%BW, cy=(c/BW)|0, cc=bc[c];
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++){
      if (!dx && !dy) continue;
      const nx=cx+dx, ny=cy+dy; if (nx<0 || ny<0 || nx>=BW || ny>=BH) continue;
      const k=ny*BW+nx, ng=base+(bc[k]+cc)*0.5*(dx && dy ? 1.414 : 1);
      if (gS[k]===stamp && gC[k]<=ng+1e-3) continue;   // (costs are kept in single precision: a way no better than the one known is no better)
      gS[k]=stamp; gC[k]=ng; gF[k]=c;
      if (n<HL){   // (push, keyed by the cost so far and coarseH's distance to the goal)
        const ex=Math.abs(nx-gx), ey=Math.abs(ny-gy), key=ng+(ex+ey-0.59*Math.min(ex,ey))*1.2;
        let i=n++; while (i>0){ const p=(i-1)>>1; if (HK[p]<=key) break; HP[i]=HP[p]; HK[i]=HK[p]; i=p; } HP[i]=k; HK[i]=key;
      }
    }
  }
  cN=n; cIt=it;
  return out;
}

/* ---------- the way of an army ---------- */
/** The region of tile t, or (in none: on the water, a small island) the nearest region within a few tiles. */
function regionNear(t: number){
  if (region[t]) return region[t];
  const x0=t%TW, y0=(t/TW)|0;
  for (let r=1;r<=8;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    const x=x0+dx, y=y0+dy; if (x<0||y<0||x>=TW||y>=TH) continue;
    const k=region[y*TW+x]; if (k) return k;
  }
  return 0;
}
/** The regions kingdom o's army goes through from region a to region b: a search over the region map between flags, a third kingdom's regions dearer; [] if there is no way by land. */
function regionsBetween(o: number, a: number, b: number): number[] {
  const n=RG.n, M=W.M, dist=new Float64Array(n).fill(Infinity), from=new Int32Array(n).fill(-1), done=new Uint8Array(n);
  const fx=(r: number) => RG.flag[r]%TW, fy=(r: number) => (RG.flag[r]/TW)|0;
  dist[a]=0;
  // the nearest region not yet done, lowest number first among equals: from a heap of (distance, region) since v152 (a look over every
  // region for each, before: the same order, the same way)
  let hn=0; const hd: number[]=[], hr: number[]=[];
  const less=(d1: number, r1: number, d2: number, r2: number) => d1<d2 || (d1===d2 && r1<r2);
  const push=(d: number, r: number) => { let i=hn++; while (i>0){ const p=(i-1)>>1; if (!less(d,r,hd[p],hr[p])) break; hd[i]=hd[p]; hr[i]=hr[p]; i=p; } hd[i]=d; hr[i]=r; };
  const pop=() => { const top=hr[0], ld=hd[--hn], lr=hr[hn]; let i=0; for (;;){ let c=2*i+1; if (c>=hn) break; if (c+1<hn && less(hd[c+1],hr[c+1],hd[c],hr[c])) c++; if (!less(hd[c],hr[c],ld,lr)) break; hd[i]=hd[c]; hr[i]=hr[c]; i=c; } hd[i]=ld; hr[i]=lr; return top; };
  if (a>=1 && a<n) push(0,a);
  for (;;){
    let u=-1; while (hn>0){ const r=pop(); if (!done[r]){ u=r; break; } }
    if (u<0 || u===b) break;
    done[u]=1;
    for (let $i=0, $L=RG.adj[u]; $i<$L.length; $i++){ const v=$L[$i];
      const w=W.rOwner[v], third=o && w && w!==o && !W.atWar[o*M+w] && !W.ally[o*M+w] ? THIRD_COST : 1;
      const nd=dist[u]+hypot(fx(u)-fx(v),fy(u)-fy(v))*third;
      if (nd<dist[v]){ dist[v]=nd; from[v]=u; if (v>=1 && !done[v]) push(nd,v); }
    }
  }
  if (!isFinite(dist[b])) return [];
  const out: number[]=[]; for (let r=b; r>=0; r=from[r]){ out.push(r); if (r===a) break; }
  return out.reverse();
}
/* ---------- the roads (since v182) ----------
   Between the flags of every two regions that border each other runs a road: the way over the ground (anyone's: a road is the land's, not a
   kingdom's) from one flag to the other, worked out the first time an army needs it and kept for the match (it is the ground's alone, and the
   ground does not change). An army sent further than its neighbouring regions marches to the flag of the next region on its route, along the
   roads from flag to flag, and from the last flag to where it goes; which regions it goes through is still chosen as before (a third kingdom's
   dearer). Before, each march was a search over all the tiles of the regions on the way (tens of thousands), tens of milliseconds at a time. */
const roads=new Map<number, number[]>();   // (regions a,b → the road's tiles from a's flag to b's, pulled straight)
const ROAD_MIN = 4, ROAD_DETOUR = 1.4;   // (routes through fewer regions are found as before, short and cheap; and so are those where flag to flag goes far round)
function* road(a: number, b: number): Generator<void, number[], void> {
  const key=a*RG.n+b, had=roads.get(key); if (had) return had;
  const back=roads.get(b*RG.n+a); if (back){ const t=back.slice().reverse(); roads.set(key,t); return t; }
  const s=RG.flag[a], g=RG.flag[b], sx=s%TW, sy=(s/TW)|0, gx=g%TW, gy=(g/TW)|0, m=40;
  const x0=Math.max(0,Math.min(sx,gx)-m), y0=Math.max(0,Math.min(sy,gy)-m), x1=Math.min(TW-1,Math.max(sx,gx)+m), y1=Math.min(TH-1,Math.max(sy,gy)+m);
  const t=straighten((yield* search(0,s,g,x0,y0,x1,y1,laneOf([a,b]),120000)) ?? (yield* search(0,s,g,x0,y0,x1,y1,null,60000)) ?? (yield* coarse(s,g)));   // (the ground's way: nobody's land dearer)
  roads.set(key,t); return t;
}
const tileDist=(a: number, b: number) => hypot(a%TW-b%TW,((a/TW)|0)-((b/TW)|0));
/** How far it is from s through the flags of the chain's middle regions to g (in tiles, as the crow flies leg by leg). */
function flagLength(s: number, chain: number[], g: number){
  let L=0, p=s;
  for (let i=1;i<chain.length-1;i++){ const f=RG.flag[chain[i]]; L+=tileDist(p,f); p=f; }
  return L+tileDist(p,g);
}
let laneBuf=new Uint8Array(0);
function laneOf(chain: number[]): Uint8Array {   // (the regions of the chain and their neighbours; water always)
  if (laneBuf.length!==RG.n) laneBuf=new Uint8Array(RG.n); else laneBuf.fill(0);
  for (let $i=0, $L=chain; $i<$L.length; $i++){ const r=$L[$i]; laneBuf[r]=1; for (let $i=0, $L=RG.adj[r]; $i<$L.length; $i++) { const q=$L[$i]; laneBuf[q]=1; } }
  return laneBuf;
}
/** The way for kingdom o's army from pixel (sx,sy) to (gx,gy): to the flag of the next region on its route, along the roads from flag to flag, and on to (gx,gy).
    Waypoints in pixels, ending at (gx,gy). Water is crossed where it must be (by boat). */
export function* findWaySteps(o: number, sx: number, sy: number, gx: number, gy: number, effort=1): Generator<void, number[], void> {
  const s=tileOf(sx,sy), g=tileOf(gx,gy), a=regionNear(s), b=regionNear(g);
  // the regions on the way (a search over the region map)
  const chain=a && b && a!==b ? regionsBetween(o,a,b) : a && a===b ? [a] : [];
  let tiles: number[];
  if (chain.length>=ROAD_MIN && chain.every(r => RG.flag[r]>=0) && flagLength(s,chain,g)<=ROAD_DETOUR*Math.max(8,tileDist(s,g))){
    // far: to the next region's flag, the roads on from flag to flag, and from the last flag but one to the goal
    const n=chain.length, f1=RG.flag[chain[1]], fz=RG.flag[chain[n-2]];
    const head=straighten(yield* wayTiles(o,s,f1,new Uint8Array(laneOf(chain.slice(0,2))),effort));
    tiles=head.slice();
    for (let i=1;i<n-2;i++){ const r=yield* road(chain[i],chain[i+1]); for (let k=1;k<r.length;k++) tiles.push(r[k]); }
    const tail=straighten(yield* wayTiles(o,fz,g,new Uint8Array(laneOf(chain.slice(n-2))),effort));
    for (let k=1;k<tail.length;k++) tiles.push(tail[k]);
    tiles=straightenLegs(tiles);   // (and pulled straight once more across the flags, so it cuts the corners at them)
  } else {
    // near (or no way by land): one search over the tiles of the regions on the way and their neighbours', from where it stands to where it goes
    const lane=chain.length ? new Uint8Array(laneOf(chain)) : null;
    tiles=straighten(yield* wayTiles(o,s,g,lane,effort));   // (effort: how far the tile search may look before the coarse way; a bot's looks a quarter as far, since v112)
  }
  const out: number[]=[];
  for (let i=1;i<tiles.length;i++) out.push((tiles[i]%TW)*2+1, ((tiles[i]/TW)|0)*2+1);
  if (out.length) out.length-=2;   // (the last tile's middle: the goal itself instead)
  out.push(gx,gy);
  return out;
}
/** findWay's way, worked out at once. */
export const findWay = (o: number, sx: number, sy: number, gx: number, gy: number, effort=1) => atOnce(findWaySteps(o,sx,sy,gx,gy,effort));
/** A way of straight legs pulled straight once more (as `straighten` does a way over tiles, each leg standing for the ground it crosses):
    from each point on to the furthest point after it that a straight line reaches over ground no worse than the legs between. */
function straightenLegs(pts: number[]): number[] {
  if (pts.length<3) return pts;
  const legWet: boolean[]=[false], legRough=[1];
  for (let i=1;i<pts.length;i++){
    const a=pts[i-1], b=pts[i], ax=a%TW+0.5, ay=((a/TW)|0)+0.5, bx=b%TW+0.5, by=((b/TW)|0)+0.5, n=Math.ceil(hypot(bx-ax,by-ay)*2);
    let wet=false, rough=1;
    for (let k=1;k<=n;k++){ const t=k===n ? b : ((ay+(by-ay)*k/n)|0)*TW+((ax+(bx-ax)*k/n)|0); if (!isLand[t]) wet=true; else rough=Math.max(rough,waste[t] ? WASTE_COST : TMULT[terr[t]] || 1); }
    legWet.push(wet); legRough.push(rough);
  }
  const out=[pts[0]];
  let i=0;
  while (i<pts.length-1){
    let best=i+1, wet=false, rough=1;
    for (let j=i+1;j<pts.length;j++){
      if (legWet[j]) wet=true; rough=Math.max(rough,legRough[j]);
      if (clear(pts[i],pts[j],wet,rough)) best=j;
    }
    out.push(pts[best]); i=best;
  }
  return out;
}
/** A way over tiles pulled straight: from each point it goes on to the furthest point after it that a straight line reaches over ground no worse
    (no water where the way had none, nothing rougher than the way crossed there), looking up to 160 tiles ahead: no zigzags, no going back. */
function straighten(tiles: number[]): number[] {
  if (tiles.length<3) return tiles;
  const out=[tiles[0]];
  let i=0;
  while (i<tiles.length-1){
    let best=i+1;
    let wet=false, rough=1;
    for (let j=i+1;j<tiles.length && j<=i+160;j++){
      const t=tiles[j]; if (!isLand[t]) wet=true; else rough=Math.max(rough,waste[t] ? WASTE_COST : TMULT[terr[t]] || 1);
      if (clear(tiles[i],t,wet,rough)) best=j;
    }
    out.push(tiles[best]); i=best;
  }
  return out;
}
/** Does a straight line from tile a to tile b cross only ground the way allows (water only if `wet`, nothing rougher than `rough`)? */
function clear(a: number, b: number, wet: boolean, rough: number){
  const ax=a%TW+0.5, ay=((a/TW)|0)+0.5, bx=b%TW+0.5, by=((b/TW)|0)+0.5, n=Math.ceil(hypot(bx-ax,by-ay)*2);
  for (let k=1;k<n;k++){
    const t=((ay+(by-ay)*k/n)|0)*TW+((ax+(bx-ax)*k/n)|0);
    if (!isLand[t]){ if (!wet) return false; continue; }
    if ((waste[t] ? WASTE_COST : TMULT[terr[t]] || 1)>rough+1e-6) return false;
  }
  return true;
}
const tileOf = (x: number, y: number) => Math.max(0,Math.min(NT-1,((y/2)|0)*TW+((x/2)|0)));
