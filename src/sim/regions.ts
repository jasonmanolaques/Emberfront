/* ---------- regions: the provinces the land is divided into ----------
   Every land tile belongs to a region (a real province on the real maps, from tools/regions.ts; a
   region grown at random on a generated map), or to none (islands too small to matter). A kingdom
   that owns more than 60% of a region's land takes it all: the other kingdoms' ground there is
   pushed out (their buildings on it burn), its flag goes up in the region's middle, and nobody else
   can settle any of it. A region with another kingdom's castle in it can't be taken from that kingdom.
   Wars are fought for regions (sim/war.ts): an army that stands in an enemy region alone lowers its
   flag, and once the flag is down the region is occupied (its ground stays its owner's, held by the
   occupier); a peace hands occupied regions over.
   The static map of the regions lives here; what changes in a match (who controls each region, how
   high its flag stands, who occupies it, and how much of it each kingdom owns) lives in W. */
import { TW, TH, NT, PW, PH, NP, B_EMPTY, B_WORKS, T_FOREST, T_HILLS, T_MOUNT, T_SNOW, T_SHALLOW } from '../core/constants';
import { mulberry32 } from '../core/rng';
import { W, owner, occ, isLand, waste, isle, pType, pMain, pBuild, pCenter, terr, elev, landChanged } from './state';
import { VIEWS, tileXY } from './mapview';
import { SEAS, GEN_SEAS } from './seas';
import { DATA, decodeRaw, capitalsOn } from './realmap';
import { REGION_DATA } from './regiondata';
import { NAME_FIX } from './regionnames';
import { on } from './events';
import { TUT_MAP, TUT_RES, tutorialRegions } from './tutmap';

/** A region's works that make no good: farmland (since v111), and the market (since v122: its holder's gold income 7.5% higher). The others
    make wood (0), stone (1) or copper (2). */
export const RES_FARM = 3, RES_MARKET = 4;
export const CONTROL = 0.51;   // share of a castle's region its kingdom must own (more than this) to take the whole of it (any other region: all of it, since v107)

export let region = new Uint16Array(NT);   // the region of each tile (0: none)
/** The regions of the map: index 0 is "none". */
export const RG = {
  n: 1,                                   // regions, plus one for "none"
  names: [''] as string[],
  flag: new Int32Array(1),                // the tile of each region's flag
  land: new Int32Array(1),                // land tiles in each region
  start: new Int32Array(2),               // each region's tiles are tiles[start[r] .. start[r+1])
  tiles: new Int32Array(0),
  adj: [[]] as number[][],                // the regions each one borders on land
  near: [[]] as number[][],               // ...and over the sea too: those on one stretch of it (claims and attacks reach them; see seaZones)
  coast: new Uint8Array(1),               // 1 if the region has a coast on the open sea (not only on a lake)
  sea: new Int32Array(0),                 // the sea of each water tile (0 on land, and on a pond): since v173 a few big named seas (sim/seas.ts), only crossed
  seaN: 0,                                // how many seas there are (1..seaN)
  seaMid: new Int32Array(0),              // [sea] its middle: the tile of it furthest from its shores and the other seas
  seaRoom: new Int32Array(0),             // [sea] how far (tiles) its middle is from them
  seaName: [''] as string[],              // [sea] its name ('Mediterranean Sea'), or a lake's ('Waters by Ōmi')
  isle: new Int32Array(1),                // the landmass each region's flag stands on
  res: new Uint8Array(1),                 // the good each region's works make: 0 wood (a sawmill), 1 stone (a quarry), 2 copper (a copper mine)
  site: new Int32Array(1),                // the top-left plot of each region's works (2×2 plots round its flag), -1 if it has no room for them
};

/* ---------- the map of the regions ---------- */
function decodeGrid(id: string, w: number, h: number){
  const code=decodeRaw(DATA[id],w*h), out=new Uint16Array(w*h), d=REGION_DATA[id];
  if (!d) return { code, out, flags: [] as number[], names: [] as string[] };
  const runs=d.grid.split(','); let ri=0, left=0, cur=0;
  for (let t=0;t<w*h;t++){
    if (!code[t]) continue;
    if (!left){ const s=runs[ri++] ?? '0'; const k=s.indexOf('*'); cur=parseInt(k<0 ? s : s.slice(0,k),36); left=k<0 ? 1 : parseInt(s.slice(k+1),36); }
    out[t]=cur; left--;
  }
  const fix=NAME_FIX[id] ?? {};   // (better names for regions named only by their side of a province: regionnames.ts)
  return { code, out, flags: d.flags.split(',').map(s => parseInt(s,36)), names: d.names.split('|').map(n => fix[n] ?? n) };
}
/** The regions of a real-world map, drawn from its stored grid (a smaller drawing of another map samples that one's). */
function realRegions(id: string){
  const v=VIEWS[id], of=v.of ?? id, big=VIEWS[of], g=decodeGrid(of,big.w,big.h);
  const flags=new Int32Array(g.names.length+1).fill(-1);
  if (!v.of){ region.set(g.out); g.flags.forEach((f,i) => flags[i+1]=f); return { names: g.names, flags }; }
  const sw=big.w, sh=big.h;
  for (let y=0;y<TH;y++) for (let x=0;x<TW;x++){
    const x0=Math.floor(x*sw/TW), x1=Math.max(x0,Math.ceil((x+1)*sw/TW)-1), y0=Math.floor(y*sh/TH), y1=Math.max(y0,Math.ceil((y+1)*sh/TH)-1);
    let r=g.out[((y0+y1)>>1)*sw+((x0+x1)>>1)];
    if (!r) for (let yy=y0;yy<=y1 && !r;yy++) for (let xx=x0;xx<=x1 && !r;xx++) r=g.out[yy*sw+xx];
    region[y*TW+x]=r;
  }
  g.flags.forEach((f,i) => { const x=Math.floor((f%sw)*TW/sw), y=Math.floor(((f/sw)|0)*TH/sh); flags[i+1]=y*TW+x; });
  return { names: g.names, flags };
}
const SYL = ['ar','bel','cor','dan','el','fen','gar','hal','ist','kar','lor','mar','nor','or','pel','quen','ros','sar','tal','ul','var','wen','yr','zan','bre','cal','dor','eth','fal','gil','hen','ith','jor','kel','lun','mer','nal','oss','pra','rin','sel','tor','und','vel'];
const END = ['ia','or','en','um','ar','is','os','ea','an','ys'];
/** Regions grown on a generated map: seeds about one region's size apart on each landmass big enough, each grown out over the land at random. */
function genRegions(seed: number){
  const r=mulberry32(seed^0x51ed270b), A=1100, lt=W.landTiles;
  region.fill(0);
  // the landmasses and their sizes
  const sizes=new Map<number, number>(); for (let $i=0, $L=lt; $i<$L.length; $i++) { const t=$L[$i]; sizes.set(isle[t],(sizes.get(isle[t]) ?? 0)+1); }
  const seeds: number[]=[];
  for (const [i,n] of sizes){
    if (n<A*0.25) continue;
    const k=Math.max(1,Math.round(n/A)), on: number[]=[]; for (let $i=0, $L=lt; $i<$L.length; $i++) { const t=$L[$i]; if (isle[t]===i) on.push(t); }
    // farthest-point seeds: spread out over the landmass
    let s=on[(r()*on.length)|0]; const dmin=new Float64Array(on.length).fill(Infinity), picked=[s];
    while (picked.length<k){ const sx=s%TW, sy=(s/TW)|0; let bi=0, bd=-1; for (let j=0;j<on.length;j++){ const t=on[j], d=(t%TW-sx)**2+(((t/TW)|0)-sy)**2; if (d<dmin[j]) dmin[j]=d; const v=dmin[j]*(0.7+0.6*r()); if (v>bd){ bd=v; bi=j; } } s=on[bi]; picked.push(s); }
    seeds.push(...picked);
  }
  const front: number[]=[];
  seeds.forEach((s,i) => { region[s]=i+1; front.push(s); });
  while (front.length){
    const i=(r()*front.length)|0, t=front[i], x=t%TW, rg=region[t];
    let grew=false;
    for (let $i=0, $L=nb4(t,x); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && isLand[k] && !region[k]){ region[k]=rg; front.push(k); grew=true; break; } }
    if (!grew){ front[i]=front[front.length-1]; front.pop(); }
  }
  const names: string[]=[], used=new Set<string>();
  for (let i=0;i<seeds.length;i++){
    let n='';
    for (let tries=0;tries<20;tries++){ const a=SYL[(r()*SYL.length)|0], b=SYL[(r()*SYL.length)|0], e=END[(r()*END.length)|0]; n=(a+b+e); n=n[0].toUpperCase()+n.slice(1); if (!used.has(n)) break; }
    used.add(n); names.push(n);
  }
  return { names, flags: new Int32Array(seeds.length+1).fill(-1) };
}

/* (since v208, the world's setup without an array made for each tile it looks at: the same tiles in the same order)
   A tile's four neighbours, left, right, up and down: in NB4 as the loops had them (-1 off the map's sides; up and down not checked, the
   loops check them), and in AR as seaZones and bigSeas had them (-1 off every edge). Each buffer is filled again for the next tile, so a
   loop over one never looks at another tile's neighbours inside it. */
const NB4=new Int32Array(4), AR=new Int32Array(4);
function nb4(t: number, x: number){ NB4[0]=x>0 ? t-1 : -1; NB4[1]=x<TW-1 ? t+1 : -1; NB4[2]=t-TW; NB4[3]=t+TW; return NB4; }
function around(t: number){ const x=t%TW; AR[0]=x>0 ? t-1 : -1; AR[1]=x<TW-1 ? t+1 : -1; AR[2]=t>=TW ? t-TW : -1; AR[3]=t<NT-TW ? t+TW : -1; return AR; }
/** The 2×2 block of plots at q (q, q+1, q+PW, q+PW+1): all of region r's, buildable, on land (pruneRegions); or empty (finishRegions). */
function fitsAt(q: number, r: number){ for (let i=0;i<4;i++){ const k=q+(i&1)+(i>>1)*PW; if (!(pBuild[k] && isLand[pCenter[k]] && region[pCenter[k]]===r)) return false; } return true; }
function freeAt(q: number, r: number){ for (let i=0;i<4;i++){ const k=q+(i&1)+(i>>1)*PW; if (!(pBuild[k] && region[pCenter[k]]===r && pType[k]===B_EMPTY)) return false; } return true; }

/** Draws the regions of the map just made (sim.ts newWorld): `map` a real-world map's id, or 'gen'. */
export function buildRegions(map: string, seed: number){
  if (region.length!==NT) region=new Uint16Array(NT);
  const g=map===TUT_MAP ? tutorialRegions(region) : map==='gen' || !VIEWS[map] ? genRegions(seed) : realRegions(map);
  const caps=map!=='gen' && VIEWS[map] ? capitalsOn(map) : [];
  drowned=tidyLand(g,caps);
  drowned+=pruneRegions(g,caps.map(c => [(c.tile%TW)>>2, ((c.tile/TW)|0)>>2]));
  if (drowned) landHooks.relabel();   // (the land and water labelled again before the regions are finished: they take their landmasses from it)
  finishRegions(g.names,g.flags,seed);
  if (map===TUT_MAP) for (let r=1;r<RG.n;r++){ const v=TUT_RES[RG.names[r]]; if (v!==undefined) RG.res[r]=v; }   // (the tutorial's goods lie where its guide says)
}
/** Every land tile is a region's (since v113): land the map's regions don't cover joins the nearest region on its landmass, over the land
    however far; a landmass no region reaches at all (a speck of an island) is made sea. Returns how many tiles were made sea (the land and
    the water are labelled again then: sim.ts). */
export let drowned=0;
export const landHooks: { relabel: () => void } = { relabel: () => {} };   // (set by sim.ts, which has the labelling: no import of naval.ts here)
function tidyLand(g: { names: string[]; flags: Int32Array }, caps: { tile: number; country: { name: string } }[]){
  const q: number[]=[]; for (let t=0;t<NT;t++) if (isLand[t] && region[t]) q.push(t);
  const grow=(from: number) => { for (let h=from;h<q.length;h++){ const t=q[h], x=t%TW;
    for (let $i=0, $L=nb4(t,x); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && isLand[k] && !region[k] && !waste[k]){ region[k]=region[t]; q.push(k); } } } };
  grow(0);
  // an island no region reached with a country's capital on it (Malta) is a region of its own, named after the country
  const extra: number[]=[];
  for (let $i=0, $L=caps; $i<$L.length; $i++){ const c=$L[$i]; const t=c.tile; if (t<0 || t>=NT || !isLand[t] || region[t] || waste[t]) continue;
    const r=g.names.length+1; g.names.push(c.country.name); extra.push(-1); region[t]=r; const at=q.length; q.push(t); grow(at); }
  if (extra.length){ const f=new Int32Array(g.names.length+1).fill(-1); f.set(g.flags.subarray(0,Math.min(g.flags.length,f.length))); g.flags=f; }
  let n=0;
  for (let t=0;t<NT;t++) if (isLand[t] && !region[t] && !waste[t]){ isLand[t]=0; terr[t]=T_SHALLOW; n++; }   // (the waste stays: grey land, in no region)
  return n;
}
/** Is the 2×2 block at (bx,by) on, or right beside, the castle of a capital at plot (cx,cy) (its castle's block: findBlock in sim.ts)? */
const nearCastle = (caps: number[][], bx: number, by: number) => caps.some(([cx,cy]) => Math.max(Math.abs(cx-1-bx),Math.abs(cy-1-by))<3);
/** Since v122 every region has room for its works, the 2×2 plots of its resource point: one that hasn't (a thin strip of coast, a speck of
    an island) joins the region beside it it shares most border with (one that has room, if it can), and an island with no region beside it
    (Malta, the Outer Hebrides) is made sea. Again until every region has room; the regions are then numbered afresh, their names and flags
    with them (one that joined another takes its name). Returns how many tiles were made sea. */
function pruneRegions(g: { names: string[]; flags: Int32Array }, caps: number[][]){
  let sunk=0;
  for (let pass=0;pass<30;pass++){
    const n=g.names.length+1, fit=new Uint8Array(n), has=new Uint8Array(n);
    for (let t=0;t<NT;t++) if (isLand[t] && region[t]) has[region[t]]=1;
    for (let by=0;by+1<PH;by++) for (let bx=0;bx+1<PW;bx++){
      const q=by*PW+bx, r=region[pCenter[q]]; if (!r || fit[r] || !isLand[pCenter[q]] || nearCastle(caps,bx,by)) continue;   // (not where a capital's castle will stand)
      if (fitsAt(q,r)) fit[r]=1;
    }
    const bad: number[]=[]; for (let r=1;r<n;r++) if (has[r] && !fit[r]) bad.push(r);
    if (!bad.length) break;
    const isBad=new Uint8Array(n); for (let $i=0, $L=bad; $i<$L.length; $i++) { const r=$L[$i]; isBad[r]=1; }
    const border=new Map<number, number>();
    for (let t=0;t<NT;t++){ const a=region[t]; if (!a || !isLand[t] || !isBad[a]) continue; const x=t%TW;
      for (let $i=0, $L=nb4(t,x); $i<$L.length; $i++){ const k=$L[$i]; if (k<0 || k>=NT || !isLand[k]) continue; const b=region[k]; if (b && b!==a) border.set(a*n+b,(border.get(a*n+b) ?? 0)+1); } }
    const into=new Int32Array(n);
    for (let $i=0, $L=bad; $i<$L.length; $i++){ const r=$L[$i]; let best=0, bs=0; for (const [key,l] of border){ if (((key/n)|0)!==r) continue; const o=key%n, sc=l+(isBad[o] ? 0 : 1e6); if (sc>bs){ bs=sc; best=o; } } into[r]=best; }
    const touched=new Set<number>(), go=new Uint8Array(n);
    for (let $i=0, $L=bad; $i<$L.length; $i++){ const r=$L[$i]; const o=into[r]; if (!(o && isBad[o] && into[o]===r && r<o)) go[r]=1; }   // (two with no room, each the other's best: the higher joins the lower)
    for (let t=0;t<NT;t++){ const r=region[t]; if (!r || !go[r] || !isLand[t]) continue; const o=into[r];
      if (o) region[t]=o; else { region[t]=0; isLand[t]=0; terr[t]=T_SHALLOW; sunk++; touched.add((((t/TW)|0)>>2)*PW+((t%TW)>>2)); } }
    for (const q of touched){ const px=q%PW, py=(q/PW)|0; let k=0; for (let y=py*4;y<py*4+4;y++) for (let x=px*4;x<px*4+4;x++) k+=isLand[y*TW+x]; pBuild[q]=k>=12 && isLand[pCenter[q]] ? 1 : 0; }
  }
  // number the regions left afresh
  const n=g.names.length+1, has=new Uint8Array(n); for (let t=0;t<NT;t++) if (isLand[t] && region[t]) has[region[t]]=1;
  const map=new Int32Array(n), names: string[]=[], flags: number[]=[-1];
  for (let r=1;r<n;r++) if (has[r]){ map[r]=names.length+1; names.push(g.names[r-1]); flags.push(g.flags[r] ?? -1); }
  if (names.length<n-1){ for (let t=0;t<NT;t++) if (region[t]) region[t]=map[region[t]]; g.names.length=0; g.names.push(...names); g.flags=Int32Array.from(flags); }
  return sunk;
}
/** Lays regions out by hand (tests): `of(t)` the region of each land tile (0 none), named by `names` (region 1 first). */
export function setRegions(of: (t: number) => number, names: string[]){
  if (region.length!==NT) region=new Uint16Array(NT);
  for (let t=0;t<NT;t++) region[t]=isLand[t] ? of(t) : 0;
  finishRegions(names,new Int32Array(names.length+1).fill(-1));
  resetRegions(W.M);
  for (let t=0;t<NT;t++) if (owner[t]) regionTile(t,0,owner[t]);
}
function finishRegions(names: string[], flags: Int32Array, seed=0){
  const g={ names, flags };
  const n=g.names.length+1;
  // land the stored grid knew as water (a capital's harbour) joins the region beside it; land tiles that lost theirs (a smaller drawing) too, a step or two out
  { const q: number[]=[]; for (let t=0;t<NT;t++) if (isLand[t] && region[t]) q.push(t);
    const dist=new Uint8Array(NT);
    for (let h=0;h<q.length;h++){ const t=q[h], x=t%TW; if (dist[t]>=3) continue;
      for (let $i=0, $L=nb4(t,x); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && isLand[k] && !region[k] && !waste[k]){ region[k]=region[t]; dist[k]=dist[t]+1; q.push(k); } } } }
  for (let t=0;t<NT;t++) if (!isLand[t]) region[t]=0;
  // the tiles of each region, together
  const land=new Int32Array(n); for (let t=0;t<NT;t++) if (region[t]) land[region[t]]++;
  const start=new Int32Array(n+1); for (let r=1;r<n;r++) start[r+1]=start[r]+land[r];
  const tiles=new Int32Array(start[n]), at=start.slice(0,n);
  for (let t=0;t<NT;t++){ const r=region[t]; if (r) tiles[at[r]++]=t; }
  // neighbours on land
  const adj: Set<number>[]=Array.from({ length:n }, () => new Set());
  for (let t=0;t<NT;t++){
    const a=region[t]; if (!a) continue; const x=t%TW;
    for (let $i=0, $L=[x<TW-1 ? t+1 : -1, t+TW<NT ? t+TW : -1]; $i<$L.length; $i++){ const k=$L[$i]; if (k<0) continue; const b=region[k]; if (b && b!==a){ adj[a].add(b); adj[b].add(a); } }
  }
  // the flags: the stored one if it lies in the region, else the tile of the region furthest from its edge
  const flag=new Int32Array(n).fill(-1);
  const need: number[]=[];
  for (let r=1;r<n;r++){ const f=g.flags[r] ?? -1; if (f>=0 && f<NT && region[f]===r) flag[r]=f; else if (land[r]) need.push(r); }
  if (need.length){
    const want=new Uint8Array(n); for (let $i=0, $L=need; $i<$L.length; $i++) { const r=$L[$i]; want[r]=1; }
    const dist=new Int32Array(NT).fill(-1), q=new Int32Array(NT); let h=0, m=0;
    for (let t=0;t<NT;t++){ const r=region[t]; if (!r || !want[r]) continue; const x=t%TW;
      let edge=false; for (let $i=0, $L=nb4(t,x); $i<$L.length; $i++) { const k=$L[$i]; if (k<0 || k>=NT || region[k]!==r){ edge=true; break; } }
      if (edge){ dist[t]=0; q[m++]=t; } }
    while (h<m){ const c=q[h++], x=c%TW; for (let $i=0, $L=nb4(c,x); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && region[k]===region[c] && dist[k]<0){ dist[k]=dist[c]+1; q[m++]=k; } } }
    const best=new Int32Array(n).fill(-1);
    for (let t=0;t<NT;t++){ const r=region[t]; if (r && want[r] && dist[t]>best[r]){ best[r]=dist[t]; flag[r]=t; } }
  }
  // the works: a 2×2 block of plots of the region's own buildable ground, empty, nearest its flag; the flag then stands in their middle
  for (let q=0;q<NP;q++) if (pType[q]===B_WORKS){ pType[q]=B_EMPTY; pMain[q]=0; }
  const site=new Int32Array(n).fill(-1);
  // (kept off the real capitals of a real map, where a kingdom's castle will stand: a small island's may have room for no more than that)
  const caps=W.map!=='gen' && VIEWS[W.map] ? capitalsOn(W.map).map(c => [(c.tile%TW)>>2, ((c.tile/TW)|0)>>2]) : [];
  for (let r=1;r<n;r++){
    const f=flag[r]; if (f<0) continue;
    const bx0=Math.round((f%TW)/4)-1, by0=Math.round(((f/TW)|0)/4)-1; let best=-1, bd=Infinity;
    for (let dy=-3;dy<=3;dy++) for (let dx=-3;dx<=3;dx++){
      const bx=bx0+dx, by=by0+dy; if (bx<0 || by<0 || bx+1>=PW || by+1>=PH) continue;
      const q=by*PW+bx, d=dx*dx+dy*dy; if (d>=bd || caps.some(([cx,cy]) => Math.max(Math.abs(cx-bx-0.5),Math.abs(cy-by-0.5))<4)) continue;
      if (freeAt(q,r)){ bd=d; best=q; }
    }
    if (best<0){   // (nothing near its flag: anywhere in the region, the nearest first, so that every region has its works; since v111)
      for (let i=start[r];i<start[r+1];i++){ const t=tiles[i]; if ((t%TW)&3 || (((t/TW)|0)&3)) continue;
        const bx=(t%TW)>>2, by=((t/TW)|0)>>2; if (bx+1>=PW || by+1>=PH) continue; const q=by*PW+bx;
        const d=(bx-bx0)**2+(by-by0)**2; if (d>=bd || caps.some(([cx,cy]) => Math.max(Math.abs(cx-bx-0.5),Math.abs(cy-by-0.5))<4)) continue;
        if (freeAt(q,r)){ bd=d; best=q; } }
    }
    if (best<0){   // (room only near a capital: kept clear of its castle by a plot all round, no more; since v122)
      for (let i=start[r];i<start[r+1];i++){ const t=tiles[i];   // (every block with a plot of the region at its top-left, as pruneRegions looked)
        const bx=(t%TW)>>2, by=((t/TW)|0)>>2; if (bx+1>=PW || by+1>=PH) continue; const q=by*PW+bx;
        const d=(bx-bx0)**2+(by-by0)**2; if (d>=bd || nearCastle(caps,bx,by)) continue;
        if (freeAt(q,r)){ bd=d; best=q; } }
    }
    if (best<0) continue;
    site[r]=best;
    for (let $i=0, $L=[best,best+1,best+PW,best+PW+1]; $i<$L.length; $i++){ const k=$L[$i]; pType[k]=B_WORKS; pMain[k]=best; }
    const mx=(best%PW)*4+4, my=((best/PW)|0)*4+4;
    for (let $i=0, $L=[[0,0],[-1,0],[0,-1],[-1,-1]]; $i<$L.length; $i++){ const $e=$L[$i], ox=$e[0], oy=$e[1]; const t=(my+oy)*TW+mx+ox; if (region[t]===r){ flag[r]=t; break; } }
  }
  // what each region's works make: a fifth of the regions copper, two in five wood, two in five stone, well mixed (below)
  const res=new Uint8Array(n), wood=new Float64Array(n), rough=new Float64Array(n), high=new Float64Array(n), done=new Uint8Array(n);
  let lo=Infinity, hi=-Infinity;
  for (let r=1;r<n;r++){
    for (let i=start[r];i<start[r+1];i++){ const t=tiles[i], ty=terr[t]; if (ty===T_FOREST) wood[r]++; else if (ty===T_HILLS) rough[r]+=1; else if (ty===T_MOUNT || ty===T_SNOW) rough[r]+=2; high[r]+=elev[t]; }
    const L=Math.max(1,land[r]); wood[r]/=L; rough[r]/=L; high[r]/=L; if (land[r]){ lo=Math.min(lo,high[r]); hi=Math.max(hi,high[r]); }
  }
  const ids: number[]=[]; for (let r=1;r<n;r++) if (land[r]) ids.push(r);
  const lift=(r: number) => hi>lo ? (high[r]-lo)/(hi-lo) : 0;
  // since v107 mixed everywhere, not in pockets: the regions are taken in a sweep across the map, and each makes the good its neighbours
  // (those already given theirs) have least of, while the totals stay 40% wood, 40% stone, 20% copper; the ground only breaks the ties
  // (copper likelier where it is rugged and high, wood where it is wooded), so every corner of the map has all three within reach
  // since v126 new with every game (from its seed): the sweep starts from a corner of its own, its bands at an offset of their own, and a
  // roll of the dice weighs in with the ground, so the goods lie differently each time, as evenly mixed and in the same shares
  const rnd=mulberry32((seed^0x3c6ef372)>>>0), flipX=rnd()<0.5, flipY=rnd()<0.5, across=rnd()<0.5, shift=(rnd()*16)|0;
  const spot=(r: number) => flag[r]>=0 ? flag[r] : tiles[start[r]];
  const sx=(r: number) => { const x=spot(r)%TW, y=(spot(r)/TW)|0, u=flipX ? TW-1-x : x, v=flipY ? TH-1-y : y; return across ? v : u; };
  const sy=(r: number) => { const x=spot(r)%TW, y=(spot(r)/TW)|0, u=flipX ? TW-1-x : x, v=flipY ? TH-1-y : y; return across ? u : v; };
  const band=(r: number) => (sy(r)+shift)>>4;
  const order=ids.slice().sort((a,b) => band(a)-band(b) || (band(a)&1 ? sx(b)-sx(a) : sx(a)-sx(b)) || a-b);   // (bands 16 tiles high, back and forth)
  const dice=new Float64Array(n*5); for (let i=0;i<dice.length;i++) dice[i]=rnd();
  // since v111 some are farmland (a farm of four plots: its holder's people come faster, as with 4 farms), and since v122 a tenth a market
  // (its holder's gold income 7.5% higher); the goods 30/30/20, farmland the rest
  const nm=Math.round(ids.length*0.1), nw=Math.round(ids.length*0.3), ns=Math.round(ids.length*0.3), nc=Math.round(ids.length*0.2);
  const want=[nw, ns, nc, ids.length-nm-nw-ns-nc, nm], got=[0,0,0,0,0];
  for (let $i=0, $L=order; $i<$L.length; $i++){ const r=$L[$i];
    const nb=[0,0,0,0,0];
    for (const q of adj[r]) if (done[q]){ nb[res[q]]+=2; for (const q2 of adj[q]) if (done[q2] && q2!==r) nb[res[q2]]+=0.5; }   // (its neighbours, and theirs a little)
    let best=0, bs=Infinity;
    for (let g=0;g<5;g++){
      if (got[g]>=want[g]) continue;
      const lean=g===2 ? rough[r]+0.5*lift(r) : g===0 ? wood[r] : g===3 ? Math.max(0,0.5-rough[r]-wood[r]) : g===4 ? Math.max(0,0.4-rough[r]) : 0.25;   // (farmland likelier on open lowland, a market off the mountains)
      const sc=nb[g]/(want[g]/ids.length*1.5)+got[g]/Math.max(1,want[g])*2-lean*0.5+dice[r*5+g]*0.9;
      if (sc<bs){ bs=sc; best=g; }
    }
    res[r]=best; got[best]++; done[r]=1;
  }
  RG.n=n; RG.names=['',...g.names]; RG.flag=flag; RG.land=land; RG.start=start; RG.tiles=tiles; RG.res=res; RG.site=site;
  RG.adj=adj.map(s => [...s].sort((a,b) => a-b));
  RG.isle=new Int32Array(n); for (let r=1;r<n;r++) if (flag[r]>=0) RG.isle[r]=isle[flag[r]];
  seaZones();
}
/** The sea cut into big zones (about a twelfth of the map's width across), each the water nearest one of a grid of seeds, so the coasts on
    either side of a strait or a stretch of sea share a zone; a lake no seed reaches is a zone of its own. Two regions with coast on one zone
    are near each other over the sea (RG.near): one may be claimed, and attacked, from the other, as if they bordered on land (England from
    across the Channel). Since v149 the grid is redrawn where it fails the play:
    - a landmass (or group of them) no zone links to the rest (Iceland, far out in the Atlantic) gets a way out: the zones along the
      shortest stretch of water to another coast become one, so it is near the coasts across it;
    - a zone of open ocean that touches no coast joins the coastal zone beside it it shares most water with, so the oceans are split
      among the coasts on them rather than into empty squares.
    Since v173 these zones only say which regions are near which: the seas armies sail on are the few big ones of bigSeas, below. */
function seaZones(){
  const n=RG.n, sea=new Int32Array(NT), step=Math.max(24,Math.round(Math.max(TW,TH)/12));
  const q=new Int32Array(NT); let head=0, tail=0, zones=0;
  for (let y=step>>1;y<TH;y+=step) for (let x=step>>1;x<TW;x+=step){ const t=y*TW+x; if (!isLand[t] && !sea[t]){ sea[t]=++zones; q[tail++]=t; } }
  const flood=() => { while (head<tail){ const t=q[head++], z=sea[t]; for (let $i=0, $L=around(t); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && !isLand[k] && !sea[k]){ sea[k]=z; q[tail++]=k; } } } };
  flood();
  const open=zones;   // (the zones seeded so far are the open sea)
  for (let t=0;t<NT;t++) if (!isLand[t] && !sea[t]){ sea[t]=++zones; q[tail++]=t; flood(); }   // (lakes and bays no seed reached)

  /** The regions with coast on each zone. */
  const coasts=() => {
    const c: Set<number>[]=Array.from({ length: zones+1 }, () => new Set<number>());
    for (let t=0;t<NT;t++){ const r=region[t]; if (!r || !isLand[t]) continue; for (let $i=0, $L=around(t); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && sea[k]) c[sea[k]].add(r); } }
    return c;
  };
  const merge = (into: number, from: Iterable<number>) => { const f=new Set(from); f.delete(into); if (f.size) for (let t=0;t<NT;t++) if (f.has(sea[t])) sea[t]=into; };

  // 1. every group of regions linked to the rest: the smallest cut-off group's way out, the zones on the shortest water to another coast
  const comp=new Int32Array(n), prev=new Int32Array(NT);
  for (let guard=0;guard<64;guard++){
    const c=coasts(), link: number[][]=Array.from({ length: n }, (_,r) => [...(RG.adj[r] ?? [])]);
    for (let z=1;z<=open;z++){ const L=[...c[z]]; for (let $i=0, $L=L; $i<$L.length; $i++) { const a=$L[$i]; for (let $i=0, $L=L; $i<$L.length; $i++) { const b=$L[$i]; if (a!==b) link[a].push(b); } } }
    comp.fill(0); const size=[0], onSea=[false]; let k=0;
    for (let r=1;r<n;r++){
      if (comp[r] || !RG.land[r]) continue;
      k++; size.push(0); onSea.push(false); const st=[r]; comp[r]=k;
      while (st.length){ const a=st.pop()!; size[k]++; for (let $i=0, $L=link[a]; $i<$L.length; $i++) { const b=$L[$i]; if (!comp[b]){ comp[b]=k; st.push(b); } } }
    }
    for (let z=1;z<=open;z++) for (const r of c[z]) onSea[comp[r]]=true;
    const groups=[]; for (let g=1;g<=k;g++) if (onSea[g]) groups.push(g);
    if (groups.length<2) break;
    const g=groups.reduce((a,b) => size[b]<size[a] ? b : a);
    // from its shore, through the open sea, to the first water by another group's coast
    head=0; tail=0; prev.fill(-2);
    for (let t=0;t<NT;t++){ if (!sea[t] || sea[t]>open) continue; if (around(t).some(j => j>=0 && isLand[j] && comp[region[j]]===g)){ prev[t]=-1; q[tail++]=t; } }
    let end=-1;
    while (head<tail && end<0){
      const t=q[head++];
      for (let $i=0, $L=around(t); $i<$L.length; $i++){ const j=$L[$i];
        if (j<0) continue;
        if (isLand[j]){ const o=comp[region[j]]; if (region[j] && o && o!==g && onSea[o]){ end=t; break; } continue; }
        if (prev[j]!==-2 || !sea[j] || sea[j]>open) continue;
        prev[j]=t; q[tail++]=j;
      }
    }
    if (end<0) break;   // (no water leads anywhere: it stays alone)
    const path=new Set<number>(); for (let t=end;t>=0;t=prev[t]) path.add(sea[t]);
    merge(Math.min(...path),path);
  }

  // 2. open ocean touching no coast: into the coastal zone beside it it shares the longest border with (again, as zones grow)
  for (let changed=true;changed;){
    changed=false;
    const c=coasts(), border=new Map<number, number>();
    for (let t=0;t<NT;t++){
      const z=sea[t]; if (!z || z>open || c[z].size) continue;
      for (let $i=0, $L=around(t); $i<$L.length; $i++){ const j=$L[$i]; const y=j>=0 ? sea[j] : 0; if (y && y!==z && y<=open && c[y].size){ const key=z*(zones+1)+y; border.set(key,(border.get(key) ?? 0)+1); } }
    }
    const best=new Map<number, [number, number]>();
    for (let $i=0, $L=[...border].sort((a,b) => a[0]-b[0]); $i<$L.length; $i++){ const $e=$L[$i], key=$e[0], v=$e[1]; const z=Math.floor(key/(zones+1)), y=key%(zones+1), b=best.get(z); if (!b || v>b[1]) best.set(z,[y,v]); }
    const to=new Int32Array(zones+1); for (const [z,[y]] of best) to[z]=y;
    if (best.size){ changed=true; for (let t=0;t<NT;t++){ const y=to[sea[t]]; if (y) sea[t]=y; } }
  }

  // the zones numbered afresh (the open sea first, then the lakes), with no gaps where some were merged
  const renum=new Int32Array(zones+1); let m=0, openN=0;
  const used=new Uint8Array(zones+1); for (let t=0;t<NT;t++) used[sea[t]]=1;
  for (let z=1;z<=zones;z++) if (used[z]){ renum[z]=++m; if (z<=open) openN=m; }
  for (let t=0;t<NT;t++) if (sea[t]) sea[t]=renum[sea[t]];
  zones=m;

  // which regions are near which over the water (those on one zone), and which have a coast on the open sea
  const coastal=new Uint8Array(n);
  const coast: Set<number>[]=Array.from({ length: zones+1 }, () => new Set<number>());
  for (let t=0;t<NT;t++){
    const r=region[t]; if (!r || !isLand[t]) continue;
    for (let $i=0, $L=around(t); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && sea[k]){ coast[sea[k]].add(r); if (sea[k]<=openN) coastal[r]=1; } }
  }
  const near: Set<number>[]=Array.from({ length: n }, (_,r) => new Set(RG.adj[r] ?? []));
  for (let $i=0, $L=coast; $i<$L.length; $i++){ const c=$L[$i]; const L=[...c]; for (let $i=0, $L=L; $i<$L.length; $i++) { const a=$L[$i]; for (let $i=0, $L=L; $i<$L.length; $i++) { const b=$L[$i]; if (a!==b) near[a].add(b); } } }
  RG.coast=coastal; RG.near=near.map(s => [...s].sort((a,b) => a-b));
  bigSeas();
}
/** The seas armies sail on (since v173): a few big named waters (sim/seas.ts), each grown over the water from points of its own, so
    every water tile is on the sea of the point nearest it by sea; water no point reaches (a lake) is a sea of its own, named after the
    province with most shore on it. A thin faint line shows where one ends (render/terrain.ts); a sea is only crossed, and two hostile
    armies on one fight only when they come close (sim/war.ts). Each sea's middle (RG.seaMid) is the tile of it furthest from its shores
    and its neighbours. */
const LAKE_MIN = 40;   // water tiles a lake needs to be a sea (to sail on, with a name)
function bigSeas(){
  const sea=new Int32Array(NT), q=new Int32Array(NT), names: string[]=[''];
  const v=VIEWS[W.map], spec=W.map!=='gen' && v ? SEAS[W.map] : undefined;
  const seeds: [number, number][]=[];   // [tile, sea]
  if (spec) spec.forEach(([name,...pts]) => { names.push(name); for (let $i=0, $L=pts; $i<$L.length; $i++){ const $e=$L[$i], la=$e[0], lo=$e[1]; const p=tileXY(v,la,lo,TW,TH); if (p) seeds.push([p[1]*TW+p[0],names.length-1]); } });
  else for (let $i=0, $L=GEN_SEAS; $i<$L.length; $i++){ const $e=$L[$i], name=$e[0], fx=$e[1], fy=$e[2]; names.push(name); seeds.push([Math.min(TH-1,(fy*TH)|0)*TW+Math.min(TW-1,(fx*TW)|0),names.length-1]); }
  // each point onto the water nearest it (within a few dozen tiles), the first point to a tile keeping it
  let head=0, tail=0;
  const seen=new Int32Array(NT).fill(-1), w=new Int32Array(NT);
  seeds.forEach(([t0,z],i) => {
    if (!isLand[t0]){ if (!sea[t0]){ sea[t0]=z; q[tail++]=t0; } return; }
    let h=0, m=0; w[m++]=t0; seen[t0]=i;
    while (h<m && h<4000){ const c=w[h++]; for (let $i=0, $L=around(c); $i<$L.length; $i++){ const k=$L[$i]; if (k<0 || seen[k]===i) continue; seen[k]=i; if (!isLand[k]){ if (!sea[k]){ sea[k]=z; q[tail++]=k; } return; } w[m++]=k; } }
  });
  while (head<tail){ const t=q[head++], z=sea[t]; for (let $i=0, $L=around(t); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && !isLand[k] && !sea[k]){ sea[k]=z; q[tail++]=k; } } }
  // the water no point reached: a sea of its own each, named after its shore
  for (let t0=0;t0<NT;t0++){
    if (isLand[t0] || sea[t0]) continue;
    const z=names.length; names.push(''); sea[t0]=z; head=0; tail=0; q[tail++]=t0;
    const shore=new Map<number, number>();
    while (head<tail){ const t=q[head++]; for (let $i=0, $L=around(t); $i<$L.length; $i++){ const k=$L[$i]; if (k<0) continue; if (isLand[k]){ const r=region[k]; if (r) shore.set(r,(shore.get(r) ?? 0)+1); } else if (!sea[k]){ sea[k]=z; q[tail++]=k; } } }
    let br=0, bk=0; for (const [r,k] of shore) if (k>bk || (k===bk && r<br)){ bk=k; br=r; }
    names[z]=br ? `Waters by ${RG.names[br]}` : 'Open sea';
    if (tail<LAKE_MIN) for (let i=0;i<tail;i++) sea[q[i]]=-1;   // (a pond, or a pool the coast cut off: no sea at all)
  }
  for (let t=0;t<NT;t++) if (sea[t]<0) sea[t]=0;
  // numbered afresh, without the seas that got no water
  const used=new Uint8Array(names.length); for (let t=0;t<NT;t++) used[sea[t]]=1;
  const renum=new Int32Array(names.length), out=[''];
  for (let z=1;z<names.length;z++) if (used[z]){ out.push(names[z]); renum[z]=out.length-1; }
  for (let t=0;t<NT;t++) if (sea[t]) sea[t]=renum[sea[t]];
  const N=out.length-1;
  // each sea's middle: the tile furthest from land, the map's edge and the other seas
  const dist=new Int32Array(NT).fill(-1); head=0; tail=0;
  for (let t=0;t<NT;t++){ if (!sea[t]) continue; const x=t%TW, y=(t/TW)|0;
    if (x===0 || y===0 || x===TW-1 || y===TH-1 || around(t).some(k => k>=0 && sea[k]!==sea[t])){ dist[t]=0; q[tail++]=t; } }
  while (head<tail){ const t=q[head++]; for (let $i=0, $L=around(t); $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && sea[k]===sea[t] && dist[k]<0){ dist[k]=dist[t]+1; q[tail++]=k; } } }
  const mid=new Int32Array(N+1).fill(-1), md=new Int32Array(N+1).fill(-1);
  for (let t=0;t<NT;t++){ const z=sea[t]; if (z && dist[t]>md[z]){ md[z]=dist[t]; mid[z]=t; } }
  RG.sea=sea; RG.seaN=N; RG.seaMid=mid; RG.seaRoom=md; RG.seaName=out;
}

/** (since v202) Goes up whenever a region's owner or occupier changes, or which occupations could change hands in a peace (war.ts
    updateLegal): what is worked out from those alone (war.ts occupiedCount, keptCount) is kept until it does. */
export let regionEpoch=0;
export const regionsChanged = () => { regionEpoch++; };
/** Clears who holds what (a new match, or the kingdoms counted again: sim.ts). */
export function resetRegions(M: number){
  const n=RG.n; regionEpoch++;
  W.rOwner=new Uint8Array(n); W.rFlag=new Float32Array(n); W.rOcc=new Uint8Array(n); W.rCount=new Int32Array(n*M); W.rProd=new Float32Array(n); W.rBusy=new Uint8Array(n); W.rFlagV=new Float32Array(n); W.rTake=new Float32Array(n); W.rRight=new Int32Array(n*M);
  dirty=new Uint8Array(n); dirtyList=[];
}
let dirty=new Uint8Array(1), dirtyList: number[]=[];

/** Tile t went from prev to o (territory.ts setOwner): the counts follow, and its region is looked at again. */
export function regionTile(t: number, prev: number, o: number){
  const r=region[t]; if (!r || !W.rCount.length) return;
  const M=W.M;
  if (prev) W.rCount[r*M+prev]--;
  if (o) W.rCount[r*M+o]++;
  if (!dirty[r]){ dirty[r]=1; dirtyList.push(r); }
}
/** Region r is looked at again at the next updateRegions (since v201: one freed of an occupation with no ground changing hands). */
export function recheckRegion(r: number){ if (r>0 && r<dirty.length && !dirty[r]){ dirty[r]=1; dirtyList.push(r); } }
export const regionName = (r: number) => RG.names[r] ?? '';
/** The kingdom whose castle stands in region r, or 0. */
function castleIn(r: number){
  for (let o=1;o<W.M;o++){ const n=W.nations[o]; if (n?.alive && n.capTile>=0 && region[n.capTile]===r) return o; }
  return 0;
}
/** Each tick: the regions whose ground changed hands are looked at again. One a kingdom now owns more than 60% of is its (the others pushed out). */
export function updateRegions(){
  if (!dirtyList.length) return;
  const list=dirtyList; dirtyList=[];
  for (let $i=0, $L=list; $i<$L.length; $i++){ const r=$L[$i]; dirty[r]=0; check(r); }
}
function check(r: number){
  const M=W.M, base=r*M, cur=W.rOwner[r];
  if (cur && W.rCount[base+cur]<=0){ W.rOwner[r]=0; W.rFlag[r]=0; W.rOcc[r]=0; regionEpoch++; on.regionChanged(r,0,cur); }
  if (W.rOwner[r] || W.rOcc[r]) return;   // (a region controlled stays so: it changes hands only whole, by a war, or when its kingdom falls; one occupied waits for the peace)
  const c=castleIn(r);
  if (c){ if (W.rCount[base+c]>RG.land[r]*CONTROL) take(r,c); return; }   // (a castle's region is its kingdom's once it holds most of it, as ever)
  // anywhere else control is all of it (since v107): one kingdom alone holds land there, and none of the region's free land is left beside its
  // border (what is left then is cut off by the water: it comes with the rest). Until then two kingdoms may outbid each other for it.
  let only=0; for (let o=1;o<M;o++) if (W.rCount[base+o]>0){ if (only) return; only=o; }
  if (!only) return;
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (!owner[t] && isLand[t] && touchesOwn(t,only)) return; }
  take(r,only);
}
const touchesOwn = (t: number, a: number) => { const x=t%TW; return (x>0 && owner[t-1]===a) || (x<TW-1 && owner[t+1]===a) || (t>=TW && owner[t-TW]===a) || (t+TW<TW*TH && owner[t+TW]===a); };
/** Kingdom o takes region r: all its land is o's (anyone else's there is pushed out, their buildings burn), its flag goes up. */
function take(r: number, o: number){
  const prev=W.rOwner[r];
  W.rOwner[r]=o; W.rFlag[r]=1; W.rOcc[r]=0; regionEpoch++;
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (owner[t]!==o) setOwnerHook(t,o,false); }
  on.regionChanged(r,o,prev);
}
/** Region r goes over to o whole (a peace, or claims given up): its ground is o's, the buildings on it too. */
export function cedeRegion(r: number, o: number){
  freeRegion(r);
  const prev=W.rOwner[r];
  W.rOwner[r]=o; W.rFlag[r]=1; W.rOcc[r]=0; regionEpoch++;
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (owner[t]!==o) setOwnerHook(t,o,true); }
  on.regionChanged(r,o,prev);
}
/** Kingdom a takes region r in a war of a 1v1 or 2v2 (since v199: nothing is occupied there): a controlled region goes over to it whole, its
    buildings, works and towers with it (cedeRegion); in a contested one (nobody controls it) the ground of each kingdom a is at war with is
    a's, with what stands on it, and the region is a's as soon as a holds it all (as when settling). */
export function conquerRegion(r: number, a: number){
  if (W.rOwner[r]){ cedeRegion(r,a); return; }
  freeRegion(r);
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], o=owner[t]; if (o && o!==a && W.atWar[o*W.M+a]) setOwnerHook(t,a,true); }
  check(r);
  W.rFlag[r]=W.rOwner[r]===a ? 1 : 0;
  on.regionChanged(r,W.rOwner[r],0);
}
/** Region r is occupied by a: its owner's ground there is held by a (it pays its owner no tax). */
export function occupyRegion(r: number, a: number){
  const d=W.rOwner[r];
  if (!d){   // a contested region (nobody controls it, since v107): a takes the ground there of every kingdom it is at war with
    freeRegion(r); W.rOcc[r]=a; W.rFlag[r]=0; regionEpoch++;
    for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], o=owner[t]; if (o && o!==a && W.atWar[o*W.M+a]){ occ[t]=a; W.occCount[o*W.M+a]++; landChanged(o); on.occupied(t); } }
    on.regionChanged(r,0,0); return;
  }
  W.rOcc[r]=a; W.rFlag[r]=0; regionEpoch++;
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (owner[t]===d && occ[t]!==a){ if (occ[t]) W.occCount[d*W.M+occ[t]]--; occ[t]=a; W.occCount[d*W.M+a]++; on.occupied(t); } }
  landChanged(d);
  on.regionChanged(r,d,d);
}
/** Region r is free of its occupier again. */
export function freeRegion(r: number){
  const a=W.rOcc[r]; if (!a) return;
  W.rOcc[r]=0; regionEpoch++;
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (occ[t]){ landChanged(owner[t]); W.occCount[owner[t]*W.M+occ[t]]--; occ[t]=0; on.occupied(t); } }
  on.regionChanged(r,W.rOwner[r],W.rOwner[r]);
}
/** Set by territory.ts (it owns setOwner): kept as a hook so this module needs nothing of it. */
export const regionHooks: { setOwner: (t: number, o: number, keep: boolean) => void } = { setOwner: () => {} };
const setOwnerHook = (t: number, o: number, keep: boolean) => regionHooks.setOwner(t,o,keep);

/** Does o hold region r for a war's purposes: controls it and it is not occupied, or occupies it? */
export const holdsRegion = (o: number, r: number) => (W.rOwner[r]===o && !W.rOcc[r]) || W.rOcc[r]===o;
/** The regions o controls. */
export function regionsOf(o: number){ const out: number[]=[]; for (let r=1;r<RG.n;r++) if (W.rOwner[r]===o) out.push(r); return out; }
/** The pixel the flag of region r stands on. */
export const flagXY = (r: number): [number, number] => { const f=RG.flag[r]; return [(f%TW)*2+1, ((f/TW)|0)*2+1]; };
