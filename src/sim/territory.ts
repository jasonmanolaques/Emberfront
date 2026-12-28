/* ---------- territory & combat ---------- */
import { GAME_SPEED, TW, TH, NT, PW, PH, TMULT, B_TOWER, B_CASTLE, B_CPART, B_BARRACKS, GOLD_PER_TILE, isStructure } from '../core/constants';
import { W, owner, occ, terr, isLand, waste, isle, frontMark, pType, pOwner, pBurn, landChanged, tickState, type Attack } from './state';
import { on } from './events';
import { ignite, captureBuilding } from './buildings';
import { hypot } from '../core/dmath';
import { regionTile, regionHooks, region, RG } from './regions';
import { smallRules } from './modes';

export function touches(t: number, a: number){ const x=t%TW; return (x>0&&owner[t-1]===a)||(x<TW-1&&owner[t+1]===a)||(t>=TW&&owner[t-TW]===a)||(t<NT-TW&&owner[t+TW]===a); }
function nCount(t: number, a: number){ const x=t%TW; return +(x>0&&owner[t-1]===a)+ +(x<TW-1&&owner[t+1]===a)+ +(t>=TW&&owner[t-TW]===a)+ +(t<NT-TW&&owner[t+TW]===a); }

export function towerCover(d: number, t: number){
  const px=(t%TW)>>2, py=((t/TW)|0)>>2;
  for (let y=Math.max(0,py-2);y<=Math.min(PH-1,py+2);y++) for (let x=Math.max(0,px-2);x<=Math.min(PW-1,px+2);x++){
    const q=y*PW+x; if (pType[q]===B_TOWER && pOwner[q]===d && pBurn[q]<=0) return true; }
  return false;
}
/** Gold it costs nation a to take tile t from d. Unclaimed land is a flat price; another
    kingdom's land is dearer the stronger that kingdom is for its size, and near its watchtowers. */
export function tileCost(a: number, d: number, t: number){
  if (!d) return W.rRight[region[t]*W.M+a]>W.tickN ? GOLD_PER_TILE/2 : GOLD_PER_TILE;   // (a rightful claim settles at half price: since v123)
  const D=W.nations[d], dens=D.strength/Math.max(1,D.tiles);
  let c=TMULT[terr[t]]*(1+0.5*dens);
  if (towerCover(d,t)) c*=1.5;
  return c;
}

/** Keeps the shared border counts (W.contact) up to date as tile t goes from prev to o: each land
    edge to a neighbour of another owner counts once for that pair. */
function recountEdges(t: number, prev: number, o: number){
  const M=W.M, C=W.contact, x=t%TW;
  const edge=(k: number) => {
    if (!isLand[k]) return; const n=owner[k];
    if (n!==prev){ C[prev*M+n]--; C[n*M+prev]--; }
    if (n!==o){ C[o*M+n]++; C[n*M+o]++; }
  };
  if (!isLand[t]) return;
  if (x>0) edge(t-1); if (x<TW-1) edge(t+1); if (t>=TW) edge(t-TW); if (t<NT-TW) edge(t+TW);
}
/** Counts tile t (of o's, occupied by b) on its landmass: W.occIsle, by ((isle*M+o)*M+b). */
export function occIsleAdd(t: number, o: number, b: number, n: number){
  const k=(isle[t]*W.M+o)*W.M+b, v=(W.occIsle.get(k) ?? 0)+n;
  if (v>0) W.occIsle.set(k,v); else W.occIsle.delete(k);
}
/** Tile t becomes o's. A building on it burns, unless `keep` (the ground is ceded in a peace deal): then it stays, and is o's. */
export function setOwner(t: number, o: number, keep=false){
  const prev=owner[t]; if (prev===o || (o && waste[t])) return;   // (the waste is no one's, ever: since v175)
  if (occ[t]){ W.occCount[prev*W.M+occ[t]]--; occIsleAdd(t,prev,occ[t],-1); occ[t]=0; }   // changing hands ends any occupation
  recountEdges(t,prev,o);
  owner[t]=o; landChanged(prev); landChanged(o);
  regionTile(t,prev,o);
  if (W.isleOwn.length && isLand[t]){ const i=isle[t]*W.M; W.isleOwn[i+prev]--; W.isleOwn[i+o]++; }   // (the tiles each kingdom has on each landmass)
  const x=t%TW, y=(t/TW)|0;
  if (prev){ const P=W.nations[prev]; P.tiles--; P.sumX-=x; P.sumY-=y; }
  if (o){ const n=W.nations[o]; n.tiles++; n.sumX+=x; n.sumY+=y; if (x<n.x0) n.x0=x; if (x>n.x1) n.x1=x; if (y<n.y0) n.y0=y; if (y>n.y1) n.y1=y;  }   // (contacts and sums are kept exact as tiles change: no scan of the map)
  on.tileChanged(t,o);
  if ((x&3)===2 && (y&3)===2){
    const q=(y>>2)*PW+(x>>2), ty=pType[q];
    if (isStructure(ty) && pOwner[q]!==o && pBurn[q]<=0){ if (keep && o && (ty!==B_BARRACKS || smallRules())) captureBuilding(q,o); else ignite(q); }   // (barracks never change hands: they burn, so a kingdom's army is only what its own barracks raise; but in a 1v1 or 2v2, where a region is taken whole with all it holds, since v199, they do, empty: their men find room at their kingdom's other barracks)
  }
  if (prev){ const Pn=W.nations[prev]; if (t===Pn.capTile) capitalFalls(prev,o); if (Pn.tiles<=0 && Pn.alive) eliminate(prev,o); }
}

/** May a settling of region r by kingdom a take tile t? Free land; or, in a region nobody controls yet, another kingdom's land there (it is
    outbid: since v107 two kingdoms settling one region push into each other's ground, paying for every tile, until one holds all of it), not
    ground under an occupation, nor in the region of another's castle. */
export function openTo(a: number, r: number, t: number){
  const o=owner[t]; if (!isLand[t] || region[t]!==r || o===a) return false;
  if (!o) return true;
  return !W.rOwner[r] && !occ[t] && !castleOf(r,a);
}
/** The kingdom other than a whose castle stands in region r, or 0. (A table of the castles by region, made once a tick: since v112, it was
    a look at every kingdom for every tile a settling push weighed.) */
let castleAt=new Int32Array(0), castleTick=-1;
function castleOf(r: number, a: number){
  if (tickState.open){   // (looked at from the screen with a tick half done: worked out on the spot, the tick's table left as the tick made it)
    for (let o=1;o<W.nations.length;o++){ const n=W.nations[o]; if (n?.alive && n.capTile>=0){ const cr=region[n.capTile]; if (cr && cr===r) return o!==a ? o : 0; } }
    return 0;
  }
  if (castleTick!==W.tickN || castleAt.length!==RG.n){
    if (castleAt.length!==RG.n) castleAt=new Int32Array(RG.n); else castleAt.fill(0);
    for (let o=1;o<W.nations.length;o++){ const n=W.nations[o]; if (n?.alive && n.capTile>=0){ const cr=region[n.capTile]; if (cr && !castleAt[cr]) castleAt[cr]=o; } }
    castleTick=W.tickN;
  }
  const c=castleAt[r]; return c && c!==a ? c : 0;
}
const takes = (A: Attack, t: number) => A.reg ? openTo(A.att,A.reg,t) : owner[t]===A.def && isLand[t];
function startAttack(a: number, d: number, gold: number, onIsle=0, seed=-1, reg=0){
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++) { const A=$L[$i]; if (!A.done && A.att===a && A.def===d && (A.isle ?? 0)===onIsle && (A.seed ?? -1)===seed && (A.reg ?? 0)===reg){ A.gold+=gold; return A; } }
  const id=++W.attackSeq, F: number[]=[], A0=W.nations[a];
  if (reg){   // (settling one region: its free land touching a's, or round the tile a boat landed on, and from there through that region only)
    if (seed>=0){ const x=seed%TW; for (let $i=0, $L=[x>0 ? seed-1 : -1, x<TW-1 ? seed+1 : -1, seed>=TW ? seed-TW : -1, seed<NT-TW ? seed+TW : -1]; $i<$L.length; $i++) { const t=$L[$i]; if (t>=0 && openTo(a,reg,t)){ F.push(t); frontMark[t]=id; } } }
    else for (let i=RG.start[reg];i<RG.start[reg+1];i++){ const t=RG.tiles[i]; if (openTo(a,reg,t) && touches(t,a)){ F.push(t); frontMark[t]=id; } }
    const A: Attack={ id, att:a, def:d, gold, front:F, done:false, reg };
    W.attacks.push(A); return A;
  }
  // the front: d's land touching a's, looked for only round a's land
  const x0=Math.max(0,A0.x0-1), x1=Math.min(TW-1,A0.x1+1), y0=Math.max(0,A0.y0-1), y1=Math.min(TH-1,A0.y1+1);
  if (seed>=0){ const x=seed%TW; for (let $i=0, $L=[x>0 ? seed-1 : -1, x<TW-1 ? seed+1 : -1, seed>=TW ? seed-TW : -1, seed<NT-TW ? seed+TW : -1]; $i<$L.length; $i++) { const t=$L[$i]; if (t>=0 && owner[t]===d && isLand[t]){ F.push(t); frontMark[t]=id; } } }   // (a landing: it spreads from that tile only)
  else for (let y=y0;y<=y1;y++) for (let t=y*TW+x0, e=y*TW+x1;t<=e;t++){ if (owner[t]!==d || !isLand[t] || (onIsle && isle[t]!==onIsle)) continue; if (touches(t,a)){ F.push(t); frontMark[t]=id; } }
  const A: Attack={ id, att:a, def:d, gold, front:F, done:false }; if (onIsle) A.isle=onIsle; if (seed>=0) A.seed=seed;
  W.attacks.push(A); return A;
}
function finishAttack(A: Attack){ if (A.done) return; const n=W.nations[A.att]; if (n.alive) n.gold+=A.gold; A.gold=0; A.done=true; }   // unspent gold goes back
function pushF(A: Attack, t: number){ if (takes(A,t) && frontMark[t]!==A.id && (!A.isle || isle[t]===A.isle) && (!A.reg || region[t]===A.reg)){ frontMark[t]=A.id; A.front.push(t); } }

export function stepAttack(A: Attack){
  if (!W.nations[A.att].alive){ A.done=true; return; }
  if (A.def && !W.nations[A.def].alive){ finishAttack(A); return; }
  const F=A.front, srand=W.srand;
  if (A.reg && !W.rOwner[A.reg]){ stepOutbid(A); return; }   // (a contested region: its own rules, since v108)
  let tries=Math.ceil(2+F.length*0.07);
  while (tries-- > 0){
    if (!F.length){ finishAttack(A); return; }
    // the front takes a tile at random, those with more of the border about them a little sooner: ground the border has wound round fills in as it goes, rather than staying empty
    let i=(srand()*F.length)|0, k=nCount(F[i],A.att);
    for (let r=0;r<4;r++){ const j=(srand()*F.length)|0, kj=nCount(F[j],A.att); if (kj>k){ i=j; k=kj; } }
    const t=F[i];
    if (!takes(A,t) || !touches(t,A.att)){ F[i]=F[F.length-1]; F.pop(); frontMark[t]=0; continue; }
    const tm=TMULT[terr[t]];
    if (tm>1.05 && srand()>1.15/tm) continue;           // rough terrain slows the front
    if (nCount(t,A.att)===1 && srand()<0.45) continue;   // keeps fronts rounded instead of spiky
    const c=tileCost(A.att,A.def,t);
    if (A.gold<c){ finishAttack(A); return; }
    A.gold-=c;
    if (A.def){ const D=W.nations[A.def]; D.gold=Math.max(0,D.gold-c*0.35); }   // war drains the defender's treasury too
    F[i]=F[F.length-1]; F.pop();
    setOwner(t,A.att);
    if (A.done) return;
    const x=t%TW;
    if (x>0) pushF(A,t-1); if (x<TW-1) pushF(A,t+1); if (t>=TW) pushF(A,t-TW); if (t<NT-TW) pushF(A,t+TW);
  }
}

/** Settling a region nobody controls (since v108): its free land first, as ever; only once none of it is left beside the border does the push
    eat into the other kingdoms' ground there, at half the pace (time for them to answer) and the same price. Since v122 it eats it a layer at
    a time: every tile of theirs along the whole border before any behind them, so the border moves over as one even line, its own width,
    and doesn't wind in; and an enemy tile it cuts off goes too, so it leaves no pockets. (An answer in gold meets it head on: stepBids.) */
function stepOutbid(A: Attack){
  const F=A.front, srand=W.srand, a=A.att, nx=A.next ?? (A.next=[]);
  for (let i=F.length-1;i>=0;i--){ const t=F[i]; if (!takes(A,t) || !touches(t,a)){ F[i]=F[F.length-1]; F.pop(); frontMark[t]=0; } }
  if (!F.length && nx.length){ for (let $i=0, $L=nx; $i<$L.length; $i++) { const t=$L[$i]; if (takes(A,t) && touches(t,a)) F.push(t); else frontMark[t]=0; } nx.length=0; }   // (the next layer)
  if (!F.length){ finishAttack(A); return; }
  const free=F.some(t => !owner[t]);
  A.eat=free ? 0 : 1;
  if (!free && (W.tickN+A.id)%2) return;   // (eating into another's ground: half the pace)
  let tries=Math.ceil(2+F.length*0.07);
  while (tries-- > 0 && F.length){
    let bi=-1, bk=-1;
    for (let r=0;r<10;r++){ const j=(srand()*F.length)|0, t=F[j]; if (free && owner[t]) continue; const k=nCount(t,a); if (k>bk){ bk=k; bi=j; } }
    if (bi<0){ for (let j=0;j<F.length;j++){ const t=F[j]; if (free && owner[t]) continue; const k=nCount(t,a); if (k>bk){ bk=k; bi=j; } } }
    if (bi<0) break;
    const t=F[bi];
    const tm=TMULT[terr[t]]; if (tm>1.05 && srand()>1.15/tm) continue;   // (rough ground slows it, as ever)
    if (!grab(A,t,bi,!free)) return;
    // an enemy tile it cut off (none of its own kind beside it) goes with it: no pockets
    const x=t%TW;
    for (let $i=0, $L=[x>0 ? t-1 : -1, x<TW-1 ? t+1 : -1, t>=TW ? t-TW : -1, t<NT-TW ? t+TW : -1]; $i<$L.length; $i++){ const u=$L[$i];
      if (u<0 || !owner[u] || owner[u]===a || !openTo(a,A.reg!,u)) continue;
      const o=owner[u], ux=u%TW;
      const kin=+(ux>0 && owner[u-1]===o)+ +(ux<TW-1 && owner[u+1]===o)+ +(u>=TW && owner[u-TW]===o)+ +(u<NT-TW && owner[u+TW]===o);
      if (!kin){ const j=F.indexOf(u); if (j<0){ const k=nx.indexOf(u); if (k>=0){ nx[k]=nx[nx.length-1]; nx.pop(); } } if (!grab(A,u,j,!free)) return; }
    }
  }
  if (!free && !F.length && nx.length){ for (let $i=0, $L=nx; $i<$L.length; $i++) { const t=$L[$i]; F.push(t); } nx.length=0; }
}
/** The push takes tile t (at F[i], or -1 if it is not on the front) for what it costs; false once the gold has run out. The ground it opens
    joins the front, or with `layer` another kingdom's joins the next layer (A.next). */
function grab(A: Attack, t: number, i: number, layer=false){
  const c=tileCost(A.att,A.def,t);
  if (A.gold<c){ finishAttack(A); return false; }
  A.gold-=c;
  const F=A.front; if (i>=0){ F[i]=F[F.length-1]; F.pop(); }
  setOwner(t,A.att);
  if (A.done) return false;
  const x=t%TW;
  for (let $i=0, $L=[x>0 ? t-1 : -1, x<TW-1 ? t+1 : -1, t>=TW ? t-TW : -1, t<NT-TW ? t+TW : -1]; $i<$L.length; $i++) { const u=$L[$i]; if (u>=0 && takes(A,u) && frontMark[u]!==A.id && region[u]===A.reg){ frontMark[u]=A.id; (layer && owner[u] ? A.next! : F).push(u); } }   // (free land it opens is taken first, whatever the layer)
  return true;
}
/** Does settling A push into kingdom b's ground now? */
const pushesOn = (A: Attack, b: number) => !!A.eat && A.front.some(t => owner[t]===b);
/** Gold against gold (since v122), as armies meet in the field: where two kingdoms both spend on one region nobody controls and either is
    pushing into the other's ground there, their purses cancel out, the smaller wholly and as much of the larger, at once. What is left of the
    larger goes on pushing (into the other's ground, if it is the one that answered); the smaller is spent. So a push of 500 gold met with
    400 goes on with 100; met with 600, it stops, and the answer pushes back with 100. Every tick, before the pushes move. */
export function stepBids(){
  let by: Map<number, Attack[]> | null=null;
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++){ const A=$L[$i]; if (A.done || !A.reg || W.rOwner[A.reg]) continue; by??=new Map(); const l=by.get(A.reg); if (l) l.push(A); else by.set(A.reg,[A]); }
  if (!by) return;
  for (const l of by.values()){
    if (l.length<2) continue;
    for (let i=0;i<l.length;i++) for (let j=i+1;j<l.length;j++){
      const X=l[i], Y=l[j]; if (X.done || Y.done || X.att===Y.att) continue;
      if (!pushesOn(X,Y.att) && !pushesOn(Y,X.att)) continue;
      const m=Math.min(X.gold,Y.gold); X.gold-=m; Y.gold-=m;
      for (let $i=0, $L=[X,Y]; $i<$L.length; $i++) { const Z=$L[$i]; if (Z.gold<=1e-9){ Z.gold=0; Z.done=true; } }
      on.bidsMet(X.att,Y.att,X.reg!,m);
    }
  }
}
/** The pushes into another kingdom's ground under way (since v122): who pushes, the gold it has left, and the middle of its front (tiles),
    for the counter the map shows over each. */
export function bids(viewer=0){
  const out: { o: number; gold: number; x: number; y: number; r: number }[]=[];
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++){ const A=$L[$i];
    if (A.done || !A.reg || !A.eat || !A.front.length || W.rOwner[A.reg]) continue;
    if (viewer && A.att!==viewer && !pushesOn(A,viewer)) continue;   // (for one kingdom's eyes, since v196: only the pushes it makes, or that eat into its own ground)
    let sx=0, sy=0; for (let $i=0, $L=A.front; $i<$L.length; $i++){ const t=$L[$i]; sx+=t%TW; sy+=(t/TW)|0; }
    out.push({ o:A.att, gold:A.gold, x:sx/A.front.length, y:sy/A.front.length, r:A.reg });
  }
  return out;
}

/** A landing's gold, already paid, spent spreading the border from tile `seed` of landmass `onIsle`. */
export function launchOn(a: number, gold: number, onIsle: number, seed: number){ startAttack(a,0,gold,onIsle,seed); }
/** Free (unclaimed) land tiles left in region r. */
export function freeIn(r: number){ let k=RG.land[r]; const M=W.M; for (let o=1;o<M;o++) k-=W.rCount[r*M+o]; return k; }
/** Does a's land touch free land of region r (so it can settle there)? */
export function touchesFree(a: number, r: number){
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (!owner[t] && isLand[t] && touches(t,a)) return true; }
  return false;
}
/** Does a's land touch land of region r its settling may take: free, or outbid from another kingdom in a region nobody controls (since v107)? */
export function touchesOpen(a: number, r: number){
  for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; if (openTo(a,r,t) && touches(t,a)) return true; }
  return false;
}
/** A free tile of region r on its shore (land beside the water, on the landmass its flag stands on), the one nearest pixel (px,py); -1 if it has none. */
function freeShore(r: number, px: number, py: number){
  let best=-1, bd=Infinity;
  for (let i=RG.start[r];i<RG.start[r+1];i++){
    const t=RG.tiles[i]; if (owner[t] || !isLand[t] || (RG.isle[r] && isle[t]!==RG.isle[r])) continue;   // (on the region's own landmass, not an islet off it)
    const x=t%TW; if (!((x>0 && !isLand[t-1]) || (x<TW-1 && !isLand[t+1]) || (t>=TW && !isLand[t-TW]) || (t<NT-TW && !isLand[t+TW]))) continue;
    const d=(x*2+1-px)**2+(((t/TW)|0)*2+1-py)**2; if (d<bd){ bd=d; best=t; }
  }
  return best;
}
/** Can kingdom a reach region r by boat: r lies across the water from a province of a's (RG.near: on the same sea zone), with free shore? */
export function seaReach(a: number, r: number){
  if (!RG.near[r]?.some(q => W.rOwner[q]===a)) return false;
  const n=W.nations[a]; return freeShore(r,n.ltx*2,n.lty*2)>=0;
}
/** Why kingdom a can't settle region r now, or null: the region must have free land beside a's own, or across the water from a province of
    a's (an island: a boat takes the settlers over). */
export function settleProblem(a: number, r: number): string | null {
  if (!r || r>=RG.n || !RG.land[r]) return 'That land is in no region';
  if (W.rOwner[r]===a) return `${RG.names[r]} is yours already`;
  if (W.rOwner[r]) return `Owned by ${W.nations[W.rOwner[r]].name}`;
  if (W.rOcc[r]) return 'Occupied';
  const open=touchesOpen(a,r);
  if (freeIn(r)<=0 && !open) return 'Full';
  if (!open && !seaReach(a,r)) return 'Not next to your land';
  return null;
}
/** Kingdom a spends `gold` settling region r: its border spreads over the free land of that region only, from where it touches a's land;
    what is not spent when the region is full comes back to the treasury. A region over the water is reached by boat first (launchBoat). */
export function settleRegion(a: number, r: number, gold: number){
  const n=W.nations[a]; gold=Math.min(gold,n.gold);
  if (gold<GOLD_PER_TILE*2 || settleProblem(a,r)) return false;
  n.gold-=gold;
  if (touchesOpen(a,r)) startAttack(a,0,gold,0,-1,r); else launchBoat(a,r,gold);
  return true;
}

/* ---------- settlers by boat ----------
   An island region (or one across a strait) beside a province of the kingdom's over the water is settled by boat: a small boat sets out from
   the kingdom's shore nearest it, sails round the land to the region's free shore nearest, and lands there; only then does the border
   spread, from the landing, over that region (its gold is what the boat carries). Nothing is settled before it lands. */
export const BOAT_SP = 0.4;   // pixels a tick a settlers' boat sails (8 a second on the clock)
function launchBoat(a: number, r: number, gold: number){
  const n=W.nations[a];
  // the landing: the region's free shore nearest the kingdom; the start: the kingdom's own shore nearest that, in its provinces near r
  const seed=freeShore(r,n.ltx*2,n.lty*2); if (seed<0){ n.gold+=gold; return; }
  const sx=(seed%TW), sy=(seed/TW)|0;
  let start=-1, bd=Infinity;
  for (let $i=0, $L=RG.near[r]; $i<$L.length; $i++){ const q=$L[$i];
    if (W.rOwner[q]!==a) continue;
    for (let i=RG.start[q];i<RG.start[q+1];i++){
      const t=RG.tiles[i]; if (owner[t]!==a) continue;
      const x=t%TW; if (!((x>0 && !isLand[t-1]) || (x<TW-1 && !isLand[t+1]) || (t>=TW && !isLand[t-TW]) || (t<NT-TW && !isLand[t+TW]))) continue;
      const d=(x-sx)**2+(((t/TW)|0)-sy)**2; if (d<bd){ bd=d; start=t; }
    }
  }
  if (start<0){ n.gold+=gold; return; }
  W.boats.push({ o:a, r, gold, seed, x:(start%TW)*2+1, y:((start/TW)|0)*2+1, path:seaPath(start,seed) });
  on.boatSails(a,r);
}
/** The way over the water from land tile `from` to land tile `to`: a search over the water tiles in a box round both (4-neighbours), every
    third tile kept, as pixel pairs ending on `to`; a straight line if the water doesn't join them there. */
function seaPath(from: number, to: number): number[] {
  const fx=from%TW, fy=(from/TW)|0, tx=to%TW, ty=(to/TW)|0, m=60;
  const x0=Math.max(0,Math.min(fx,tx)-m), x1=Math.min(TW-1,Math.max(fx,tx)+m), y0=Math.max(0,Math.min(fy,ty)-m), y1=Math.min(TH-1,Math.max(fy,ty)+m);
  // (since v187 the search in arrays kept for it, with each tile's 4 neighbours looked at in place: a new list of them for every tile reached
  // before, and a set for the goal; the same tiles in the same order)
  const w=x1-x0+1, h=y1-y0+1, N=w*h;
  if (SEA_PREV.length<N){ SEA_PREV=new Int32Array(N); SEA_Q=new Int32Array(N); }
  const prev=SEA_PREV, q=SEA_Q; prev.fill(-2,0,N); let qn=0;
  const idx=(t: number) => ((t/TW|0)-y0)*w+(t%TW-x0);
  if (fx>x0 && !isLand[from-1]){ prev[idx(from-1)]=-1; q[qn++]=from-1; }
  if (fx<x1 && !isLand[from+1]){ prev[idx(from+1)]=-1; q[qn++]=from+1; }
  if (fy>y0 && !isLand[from-TW]){ prev[idx(from-TW)]=-1; q[qn++]=from-TW; }
  if (fy<y1 && !isLand[from+TW]){ prev[idx(from+TW)]=-1; q[qn++]=from+TW; }
  // the goal: the water tiles next to `to` (-1: none; no tile is -1)
  const G0=tx>x0 && !isLand[to-1] ? to-1 : -1, G1=tx<x1 && !isLand[to+1] ? to+1 : -1, G2=ty>y0 && !isLand[to-TW] ? to-TW : -1, G3=ty<y1 && !isLand[to+TW] ? to+TW : -1;
  let end=-1;
  for (let i=0;i<qn;i++){ const t=q[i]; if (t===G0 || t===G1 || t===G2 || t===G3){ end=t; break; }
    const x=t%TW, y=(t/TW)|0;
    if (x>x0){ const k=t-1; if (!isLand[k] && prev[idx(k)]===-2){ prev[idx(k)]=t; q[qn++]=k; } }
    if (x<x1){ const k=t+1; if (!isLand[k] && prev[idx(k)]===-2){ prev[idx(k)]=t; q[qn++]=k; } }
    if (y>y0){ const k=t-TW; if (!isLand[k] && prev[idx(k)]===-2){ prev[idx(k)]=t; q[qn++]=k; } }
    if (y<y1){ const k=t+TW; if (!isLand[k] && prev[idx(k)]===-2){ prev[idx(k)]=t; q[qn++]=k; } }
  }
  if (end<0) return [(to%TW)*2+1, ((to/TW)|0)*2+1];
  const way: number[]=[]; for (let t=end;t>=0;t=prev[idx(t)]) way.push(t);
  way.reverse();
  const out: number[]=[]; for (let i=0;i<way.length;i+=3){ const t=way[i]; out.push((t%TW)*2+1, ((t/TW)|0)*2+1); }
  { const t=way[way.length-1]; out.push((t%TW)*2+1, ((t/TW)|0)*2+1, (to%TW)*2+1, ((to/TW)|0)*2+1); }
  return out;
}
let SEA_PREV=new Int32Array(0), SEA_Q=new Int32Array(0);   // (seaPath's search: each tile's way back, and the tiles to look at next)
/** Every tick: the boats sail on; one that has come to its landing puts its settlers ashore (the landing tile is the kingdom's, and the border
    spreads from it over the region with the gold it carries), or, the shore taken meanwhile, lands at the next free shore, or turns back
    (its gold returns) if the region is full. */
export function stepBoats(){
  const keep: typeof W.boats=[];
  for (let $i=0, $L=W.boats; $i<$L.length; $i++){ const b=$L[$i];
    const n=W.nations[b.o]; if (!n?.alive) continue;
    let left=BOAT_SP;
    while (left>0 && b.path.length){
      const gx=b.path[0], gy=b.path[1], d=hypot(gx-b.x,gy-b.y);
      if (d<=left){ b.x=gx; b.y=gy; b.path.splice(0,2); left-=d; } else { b.x+=(gx-b.x)/d*left; b.y+=(gy-b.y)/d*left; left=0; }
    }
    if (b.path.length){ keep.push(b); continue; }
    let seed=b.seed;
    if (owner[seed] || !isLand[seed]) seed=freeShore(b.r,b.x,b.y);
    if (seed<0){ n.gold+=b.gold; on.boatLanded(b.o,b.r,false); continue; }
    if (b.gold<GOLD_PER_TILE){ n.gold+=b.gold; continue; }
    b.gold-=GOLD_PER_TILE; setOwner(seed,b.o);
    startAttack(b.o,0,b.gold,0,seed,b.r);
    on.boatLanded(b.o,b.r,true);
  }
  W.boats=keep;
}
/** Sends `gold` from nation a's treasury to push its border into d's land (0 = unclaimed). */
export function launch(a: number, d: number, gold: number){ const n=W.nations[a]; gold=Math.min(gold,n.gold); if (gold<GOLD_PER_TILE*2) return false; n.gold-=gold; startAttack(a,d,gold); return true; }

function eliminate(id: number, by: number){
  const n=W.nations[id]; n.alive=false; n.gold=0;
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++) { const A=$L[$i]; if (A.att===id) A.done=true; }
  on.eliminated(id,by);
}
function capitalFalls(id: number, by: number){
  const n=W.nations[id]; n.capTile=-1; n.gold*=0.75; const q=n.capPlot;   // the treasury is plundered
  for (let $i=0, $L=[q,q+1,q+PW,q+PW+1]; $i<$L.length; $i++) { const k=$L[$i]; if (pType[k]===B_CASTLE||pType[k]===B_CPART) ignite(k); }
  on.capitalFell(id,by);
}

regionHooks.setOwner=setOwner;
