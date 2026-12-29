/* ---------- the overview map's kingdom names (since v124) ----------
   Zoomed out, each kingdom's name is written across its land, as on a painted map (or a grand strategy game): along the long axis of the
   biggest block of its land, over land or a narrow sea, on a gentle curve, its letters spread from one side of it to the other, the
   kingdom's flag above. Every kingdom has one, however small (since v157: before, only kingdoms holding whole regions, laid over those alone).
   Its land is its own for good: in a region partly settled, the tiles it owns there; ground occupied in a war is still its owner's. The lay of
   each name is worked out again only when that land changes (a region gained or lost, or a tenth more of one settled; at most two kingdoms
   a frame), from moments of each region's tiles taken once per map: never a look over the tiles while playing. */
import { TW, TH } from '../core/constants';
import { W, owner, isLand, landVer } from '../sim/state';
import { coalitions } from '../sim/pacts';
import { RG } from '../sim/regions';
import { trName } from '../core/i18n';
import { GD_RALLY, GD_WON } from '../sim/grand';

export interface NameLay {
  name: string; code: string;
  mx: number; my: number;        // the middle of the block (tiles)
  ux: number; uy: number;        // its long axis (the way the name reads)
  a0: number; a1: number;        // where the name begins and ends along it (tiles from the middle)
  c0: number; c1: number; c2: number;   // the curve: offset across the axis at a, c0 + c1·a + c2·a²
  h: number;                     // the letters' height (tiles)
}

// each region's tile moments (count, sums, squared sums), taken once per map
let mapTiles: Int32Array | null=null;
let rc=new Float64Array(0), rx=new Float64Array(0), ry=new Float64Array(0), rxx=new Float64Array(0), ryy=new Float64Array(0), rxy=new Float64Array(0);
function moments(){
  if (mapTiles===RG.tiles && rc.length===RG.n) return;
  mapTiles=RG.tiles; const n=RG.n;
  rc=new Float64Array(n); rx=new Float64Array(n); ry=new Float64Array(n); rxx=new Float64Array(n); ryy=new Float64Array(n); rxy=new Float64Array(n);
  for (let r=1;r<n;r++){
    let c=0, sx=0, sy=0, sxx=0, syy=0, sxy=0;
    for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i], x=t%TW, y=(t/TW)|0; c++; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y; }
    rc[r]=c; rx[r]=sx; ry[r]=sy; rxx[r]=sxx; ryy[r]=syy; rxy[r]=sxy;
  }
  sig=new Int32Array(0); lays.clear();
}

let sig=new Int32Array(0);                 // per kingdom: a hash of its share of each region, to see when its land changes
const lays=new Map<number, NameLay | null>();
const dirty=new Set<number>();
let sigAt=-1e9;
/** How much of region r kingdom o owns, 0 to 1 (all of it once it controls the region; occupation by an enemy changes nothing). */
const share = (r: number, o: number) => W.rOwner[r]===o ? 1 : rc[r] ? Math.min(1,W.rCount[r*W.M+o]/rc[r]) : 0;

/** Brings the names' lay up to date: cheap (a pass over the regions, four times a second), the work only for kingdoms whose land changed. */
export function updateNames(){
  moments();
  const M=W.M, now=performance.now();
  if (now-sigAt>=250 || sig.length!==M){
    sigAt=now; const next=new Int32Array(M);
    for (let r=1;r<RG.n;r++){ const ro=W.rOwner[r];
      if (ro) next[ro]=(Math.imul(next[ro],31)+r*2654435761+10)|0;
      else for (let o=1;o<M;o++){ const c=W.rCount[r*M+o]; if (c) next[o]=(Math.imul(next[o],31)+r*2654435761+Math.floor(c/Math.max(1,rc[r])*10))|0; }
    }
    for (let o=1;o<M;o++) if (next[o]!==(sig[o] ?? 0)) dirty.add(o);
    sig=next;
  }
  for (let o=1;o<M;o++) if (!lays.has(o) && W.nations[o]?.alive) dirty.add(o);
  for (const o of lays.keys()) if (o>=M || !W.nations[o]?.alive) lays.delete(o);
  let k=0; for (const o of dirty){ dirty.delete(o); lays.set(o,W.nations[o]?.alive ? lay(o) : null); if (++k>=2) break; }
}
export const nameLay = (o: number) => lays.get(o) ?? null;

/** Are regions a and b near enough over the water for one name to span them (their middles within SEA_HOP tiles)? */
const SEA_HOP = 50;
const hop = (a: number, b: number) => (rx[a]/rc[a]-rx[b]/rc[b])**2+(ry[a]/rc[a]-ry[b]/rc[b])**2<=SEA_HOP*SEA_HOP;
/** Kingdom o's name laid over the biggest block of its land, or null when it has none. */
function lay(o: number): NameLay | null {
  const n=W.nations[o]; if (!n) return null;
  // its land in each region: the region's moments where it holds it all, else those of the tiles it owns there, counted (a few regions)
  const mine=new Uint8Array(RG.n), mc=new Float64Array(RG.n), mx_=new Float64Array(RG.n), my_=new Float64Array(RG.n), mxx=new Float64Array(RG.n), myy=new Float64Array(RG.n), mxy=new Float64Array(RG.n);
  let any=false;
  for (let r=1;r<RG.n;r++){
    if (!rc[r] || share(r,o)<=0) continue;
    mine[r]=1; any=true;
    if (W.rOwner[r]===o){ mc[r]=rc[r]; mx_[r]=rx[r]; my_[r]=ry[r]; mxx[r]=rxx[r]; myy[r]=ryy[r]; mxy[r]=rxy[r]; continue; }
    let c=0, sx=0, sy=0, sxx=0, syy=0, sxy=0;
    for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (owner[t]!==o) continue; const x=t%TW, y=(t/TW)|0; c++; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y; }
    if (!c){ mine[r]=0; continue; }
    mc[r]=c; mx_[r]=sx; my_[r]=sy; mxx[r]=sxx; myy[r]=syy; mxy[r]=sxy;
  }
  if (!any) return null;
  // (a few stray tiles in a region it barely touches don't stretch its name over it: kept only if nothing more is there)
  let top=0; for (let r=1;r<RG.n;r++) if (mine[r] && mc[r]>mc[top]) top=r;
  for (let r=1;r<RG.n;r++) if (mine[r] && r!==top && W.rOwner[r]!==o && mc[r]<Math.min(30,rc[r]*0.25)) mine[r]=0;
  // the biggest block of them that touch over land
  const seen=new Uint8Array(RG.n); let best: number[]=[], bestN=0;
  for (let r=1;r<RG.n;r++){
    if (!mine[r] || seen[r]) continue;
    const part=[r]; seen[r]=1; let tiles=0;
    for (let i=0;i<part.length;i++){
      const q=part[i]; tiles+=mc[q];
      for (const a of RG.adj[q]) if (mine[a] && !seen[a]){ seen[a]=1; part.push(a); }
      // (since v125 over a narrow sea too: the name may float over the water between a kingdom's shores, not across a whole sea)
      for (const a of RG.near[q]) if (mine[a] && !seen[a] && hop(q,a)){ seen[a]=1; part.push(a); }
    }
    if (tiles>bestN){ bestN=tiles; best=part; }
  }
  // its middle and its spread: the long axis
  let c=0, sx=0, sy=0, sxx=0, syy=0, sxy=0;
  for (const r of best){ c+=mc[r]; sx+=mx_[r]; sy+=my_[r]; sxx+=mxx[r]; syy+=myy[r]; sxy+=mxy[r]; }
  const mx=sx/c, my=sy/c, cxx=sxx/c-mx*mx, cyy=syy/c-my*my, cxy=sxy/c-mx*my;
  let th=0.5*Math.atan2(2*cxy,cxx-cyy);
  const lim=Math.PI*0.28; th=Math.max(-lim,Math.min(lim,th));   // (never steeper than about 50°: it reads left to right)
  const ux=Math.cos(th), uy=Math.sin(th), vx=-uy, vy=ux;
  // how far it reaches along the axis, and the curve through the regions' middles across it
  let amin=Infinity, amax=-Infinity, s0=0, s1=0, s2=0, s3=0, s4=0, t0=0, t1=0, t2=0, across=0;
  for (const r of best){
    const w=mc[r], px=mx_[r]/w, py=my_[r]/w, a=(px-mx)*ux+(py-my)*uy, b=(px-mx)*vx+(py-my)*vy;
    const vxx=mxx[r]/w-px*px, vyy=myy[r]/w-py*py, vxy=mxy[r]/w-px*py, along=Math.sqrt(Math.max(0,ux*ux*vxx+2*ux*uy*vxy+uy*uy*vyy)), side=vx*vx*vxx+2*vx*vy*vxy+vy*vy*vyy;
    amin=Math.min(amin,a-along*1.6); amax=Math.max(amax,a+along*1.6);
    s0+=w; s1+=w*a; s2+=w*a*a; s3+=w*a*a*a; s4+=w*a*a*a*a; t0+=w*b; t1+=w*a*b; t2+=w*a*a*b;
    across+=w*(Math.max(0,side)+b*b);
  }
  const L=Math.max(1,amax-amin), half=L/2, mid=(amin+amax)/2;
  // the least-squares quadratic b(a) (solved by Cramer's rule), its bend kept gentle
  const det=(a: number[]) => a[0]*(a[4]*a[8]-a[5]*a[7])-a[1]*(a[3]*a[8]-a[5]*a[6])+a[2]*(a[3]*a[7]-a[4]*a[6]);
  const A=[s0,s1,s2,s1,s2,s3,s2,s3,s4], D=det(A);
  let c0=0, c1=0, c2=0;
  if (Math.abs(D)>1e-9 && best.length>=3){
    c0=det([t0,s1,s2,t1,s2,s3,t2,s3,s4])/D; c1=det([s0,t0,s2,s1,t1,s3,s2,t2,s4])/D; c2=det([s0,s1,t0,s1,s2,t1,s2,s3,t2])/D;
  }
  const bend=Math.max(-0.18,Math.min(0.18,c2*half*half/half));   // (the sag over half the length, as a share of it)
  c2=bend*half/(half*half); c1=Math.max(-0.25,Math.min(0.25,c1)); c0=Math.max(-half*0.25,Math.min(half*0.25,c0));
  // the letters: as tall as the land is thick, no taller than the length allows; spread over most of the length
  const thick=Math.sqrt(across/c), name=trName(n.name).toUpperCase(), chars=Math.max(3,name.length);
  const h=Math.max(0.6,Math.min(thick*1.25,L*0.84/(chars*0.62)));
  const natural=h*chars*0.62, span=Math.max(natural,L*0.84);   // (from one side of its land to the other: since v157, no longer held to 2.2 times the name's own length)
  return { name, code:n.code, mx, my, ux, uy, a0:mid-span/2, a1:mid+span/2, c0, c1, c2, h };
}

/* ---------- a coalition shown on the overview map (since v125) ----------
   The map turns grey (the sea darker) and the coalition's members blue, each a shade of its own, their borders drawn; one pixel a map tile,
   drawn over the overview in its place. Made again when the coalition, or anyone's land, changes, a second apart at most. */
let coalC: HTMLCanvasElement | null=null, coalKey='', coalAt=0;
const BLUES: [number, number, number][]=[[58,120,216],[40,94,180],[86,146,232],[30,76,156],[110,164,240],[52,108,196]];
/** The coalition picture for the coalition with key `key`, or null if there is none such any more. */
export function coalitionMap(key: number, now: number): HTMLCanvasElement | null {
  const gd=W.gd, sides=gd.phase>=GD_RALLY && gd.phase<=GD_WON;
  if (key===-1) return sides ? sidesMap(now) : null;   // (the Grand Ducat's two sides: since v200)
  const c=coalitions().find(x => x.key===key); if (!c) return null;
  if (sides && (c.leader===gd.ducat || c.leader===gd.rival)) return sidesMap(now);   // (a side of the world war: both sides shown)
  let v=0; for (const o of c.members) v+=landVer[o]*31+o; for (let o=1;o<W.M;o++) v+=landVer[o];
  const want=`${key}:${c.members.join(',')}:${v}`;
  if (coalC && (want===coalKey || now-coalAt<1000)) return coalC;
  coalKey=want; coalAt=now;
  if (!coalC){ coalC=document.createElement('canvas'); }
  if (coalC.width!==TW || coalC.height!==TH){ coalC.width=TW; coalC.height=TH; }
  const g=coalC.getContext('2d')!, img=g.createImageData(TW,TH), d=img.data, shade=new Int16Array(W.M).fill(-1);
  c.members.forEach((o,i) => { shade[o]=i%BLUES.length; });
  for (let t=0;t<TW*TH;t++){
    const i=t*4; let r: number, gg: number, b: number;
    if (!isLand[t]){ r=46; gg=50; b=56; }
    else {
      const o=owner[t], s=o ? shade[o] : -1;
      if (s>=0){ [r,gg,b]=BLUES[s]; }
      else if (o){ r=gg=b=128; } else { r=gg=b=150; }
      const x=t%TW;   // (a kingdom's border a little darker)
      if ((x>0 && isLand[t-1] && owner[t-1]!==o) || (t>=TW && isLand[t-TW] && owner[t-TW]!==o)){ r*=0.72; gg*=0.72; b*=0.72; }
    }
    d[i]=r; d[i+1]=gg; d[i+2]=b; d[i+3]=255;
  }
  g.putImageData(img,0,0);
  return coalC;
}

/* ---------- the Grand Ducat's two sides on the overview map (since v200) ----------
   As a coalition is shown: the map grey, the Crown's kingdoms gold (each a shade of its own), the League's crimson, the claimant's and the
   rival's own land the brightest, the borders darker. Made again a second apart at most, when the sides or anyone's land change. */
let sideC: HTMLCanvasElement | null=null, sideKey='', sideAt=0;
const GOLDS: [number, number, number][]=[[224,176,48],[196,150,36],[240,196,84],[180,132,30],[232,186,64]];
const REDS: [number, number, number][]=[[200,56,76],[168,40,60],[220,84,100],[148,32,52],[188,64,84]];
export function sidesMap(now: number): HTMLCanvasElement {
  const g=W.gd; let v=g.phase*7+g.ducat*131+g.rival*17; for (let o=1;o<W.M;o++) v+=landVer[o]*31+g.side[o]*(o+3);
  const want=String(v);
  if (sideC && (want===sideKey || now-sideAt<1000)) return sideC;
  sideKey=want; sideAt=now;
  if (!sideC) sideC=document.createElement('canvas');
  if (sideC.width!==TW || sideC.height!==TH){ sideC.width=TW; sideC.height=TH; }
  const c=sideC.getContext('2d')!, img=c.createImageData(TW,TH), d=img.data, col: ([number, number, number] | null)[]=[null];
  for (let o=1;o<W.M;o++){ const s=g.side[o]; col.push(o===g.ducat ? [255,222,96] : o===g.rival ? [248,96,112] : s===1 ? GOLDS[o%GOLDS.length] : s===2 ? REDS[o%REDS.length] : null); }
  for (let t=0;t<TW*TH;t++){
    const i=t*4; let r: number, gg: number, b: number;
    if (!isLand[t]){ r=40; gg=46; b=56; }
    else {
      const o=owner[t], k=o ? col[o] : null;
      if (k){ r=k[0]; gg=k[1]; b=k[2]; } else if (o){ r=gg=b=120; } else { r=gg=b=146; }
      const x=t%TW;
      if ((x>0 && isLand[t-1] && owner[t-1]!==o) || (t>=TW && isLand[t-TW] && owner[t-TW]!==o)){ r*=0.66; gg*=0.66; b*=0.66; }
    }
    d[i]=r; d[i+1]=gg; d[i+2]=b; d[i+3]=255;
  }
  c.putImageData(img,0,0);
  return sideC;
}
