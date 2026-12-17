/* ---------- the tutorial's map (since v161): a small hand-laid land, the same every time ----------
   One continent of twelve named regions. The player's kingdom starts in Hearthmoor, in the west; the kingdom of Varn holds Varnholt and
   Marchfield in the east. Each region's resource is fixed (TUT_RES), so the guide (ui/tutorial.ts) can point at the right one, and
   Hearthmoor and Oakmere stand in for the Hoplites' key provinces (TUT_KEYS), so the first region settled unlocks their professional
   barracks. Nothing here depends on the match: the ground and the regions come from fixed numbers. */
import { TW, TH, NT, NP, PW, T_DEEP, T_WATER, T_SHALLOW, T_BEACH, T_GRASS, T_DRY, T_FOREST, T_HILLS, T_MOUNT, T_SNOW } from '../core/constants';
import { makeNoise, fbm } from '../core/rng';
import { W, elev, moist, terr, isLand, pBuild, pCenter } from './state';

export const TUT_MAP = 'tutorial';
export const TUT_W = 224, TUT_H = 144;
export const TUT_SEED = 1611;
/** Research runs this many times faster in the tutorial (a tier in about 20 s instead of over 3 minutes). */
export const TUT_RESEARCH = 10;

/** The regions: name, where they grow from (tiles), and what their works make (0 wood, 1 stone, 2 copper, 3 farmland, 4 market). */
export const TUT_SPOTS: { name: string; x: number; y: number; res: number }[] = [
  { name:'Hearthmoor', x:52,  y:80,  res:1 },   // the player's capital
  { name:'Oakmere',    x:88,  y:56,  res:0 },   // the first region settled: wood (and, with Hearthmoor, the Hoplites')
  { name:'Fernwick',   x:34,  y:46,  res:3 },
  { name:'Greywater',  x:40,  y:114, res:2 },
  { name:'Brightwell', x:88,  y:106, res:4 },
  { name:'Highcrag',   x:120, y:30,  res:2 },
  { name:'Saltmarsh',  x:126, y:116, res:0 },
  { name:'Marchfield', x:128, y:74,  res:3 },   // Varn's border region
  { name:'Varnholt',   x:176, y:82,  res:1 },   // Varn's capital
  { name:'Thornbury',  x:156, y:38,  res:1 },
  { name:'Eastreach',  x:196, y:46,  res:0 },
  { name:'Duskvale',   x:186, y:118, res:2 },
];
export const TUT_RES: Record<string, number> = Object.fromEntries(TUT_SPOTS.map(s => [s.name, s.res]));
/** Regions of the tutorial that count as an elite's key provinces (the name it is known by in sim/elite.ts). */
export const TUT_KEYS: Record<string, string> = { Hearthmoor:'Peloponnese', Oakmere:'Central Greece' };
export const TUT_HOME = 'Hearthmoor', TUT_FIRST = 'Oakmere', TUT_BORDER = 'Marchfield', TUT_ENEMY = 'Varnholt', TUT_BID = 'Brightwell';
/** Where the kingdom met at the end (since v162) may be founded, in this order; the first not the player's (or the first, taken from it). */
export const TUT_FRIEND_AT = ['Eastreach', 'Duskvale', 'Thornbury'];
/** The kingdom met at the end of the tutorial (since v162): it says yes to the player's treaties. */
export const TUT_FRIEND = 3;

const bump = (x: number, y: number, cx: number, cy: number, r: number) => Math.exp(-((x-cx)**2+(y-cy)**2)/(r*r));

/** Lays out the ground (sim.ts newWorld, for map TUT_MAP). */
export function genTutorialMap(){
  const nC=makeNoise(7101), nE=makeNoise(7202), nM=makeNoise(7303);
  const SEA=0.5, cx=112, cy=74, hx=99, hy=61;
  const mount=new Float32Array(NT), keep=new Uint8Array(NT);
  for (let y=0;y<TH;y++) for (let x=0;x<TW;x++){
    const t=y*TW+x;
    let s=((x-cx)/hx)**4+((y-cy)/hy)**4+(fbm(nC,x*0.04,y*0.04,4)-0.5)*0.8;
    for (let $i=0, $L=TUT_SPOTS; $i<$L.length; $i++) { const p=$L[$i]; if ((x-p.x)**2+(y-p.y)**2<14*14) s=Math.min(s,0.6); }   // (every region's heart is land)
    const land=s<1 && x>2 && y>2 && x<TW-3 && y<TH-3;
    isLand[t]=land ? 1 : 0;
    // high ground: the peaks of Highcrag, hills round Greywater, Thornbury and Duskvale
    let m=0.95*bump(x,y,118,24,13)+0.4*bump(x,y,30,120,11)+0.35*bump(x,y,160,32,9)+0.38*bump(x,y,196,126,11)+0.18*bump(x,y,204,40,10);
    m+=(fbm(nE,x*0.09,y*0.09,3)-0.5)*0.25;
    const calm=Math.max(bump(x,y,52,80,13),bump(x,y,176,82,13),bump(x,y,128,74,9));   // (open ground round the castles and the border)
    m*=1-calm; mount[t]=m;
    if (calm>0.4) keep[t]=1;
    moist[t]=fbm(nM,x*0.05,y*0.05,4)*0.7+0.55*bump(x,y,90,52,16)+0.45*bump(x,y,128,118,13)+0.5*bump(x,y,196,48,14)+0.2*bump(x,y,34,44,10)-0.35*calm;
    elev[t]=land ? SEA+0.03+0.18*Math.max(0,1-s)+Math.max(0,m)*0.45+(fbm(nE,x*0.03,y*0.03,3)-0.5)*0.05 : SEA-0.01-Math.max(0,s-1)*0.3;
  }
  // only the largest landmass (so every region can be walked to)
  const comp=new Int32Array(NT).fill(-1), q=new Int32Array(NT); let best=-1, bestN=0;
  for (let s=0;s<NT;s++){
    if (!isLand[s] || comp[s]!==-1) continue;
    let h=0, n=0; q[n++]=s; comp[s]=s;
    while (h<n){ const c=q[h++], x=c%TW; for (let $i=0, $L=[x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]; $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && isLand[k] && comp[k]===-1){ comp[k]=s; q[n++]=k; } } }
    if (n>bestN){ bestN=n; best=s; }
  }
  for (let t=0;t<NT;t++) if (isLand[t] && comp[t]!==best){ isLand[t]=0; elev[t]=SEA-0.01; }
  // how far each water tile is from the shore: shallows, sea, deep sea
  const dist=new Int16Array(NT).fill(-1); let h=0, n=0;
  for (let t=0;t<NT;t++) if (isLand[t]){ dist[t]=0; q[n++]=t; }
  while (h<n){ const c=q[h++], x=c%TW; for (let $i=0, $L=[x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]; $i<$L.length; $i++) { const k=$L[$i]; if (k>=0 && k<NT && dist[k]<0){ dist[k]=dist[c]+1; q[n++]=k; } } }
  const lt: number[]=[]; let top=SEA+0.1;
  for (let t=0;t<NT;t++){
    if (!isLand[t]){ const d=dist[t]; terr[t]=d<=3 ? T_SHALLOW : d<=9 ? T_WATER : T_DEEP; elev[t]=Math.min(elev[t],SEA-0.004*d); continue; }
    lt.push(t); top=Math.max(top,elev[t]);
    const m=mount[t], wet=moist[t], x=t%TW, y=(t/TW)|0;
    let coast=false; for (let dy=-1;dy<=1 && !coast;dy++) for (let dx=-1;dx<=1;dx++){ const k=(y+dy)*TW+x+dx; if (k>=0 && k<NT && !isLand[k]){ coast=true; break; } }
    terr[t]= m>0.62 ? T_SNOW : m>0.4 ? T_MOUNT : m>0.2 ? T_HILLS : coast && !keep[t] ? T_BEACH : wet>0.7 ? T_FOREST : wet<0.22 ? T_DRY : T_GRASS;
  }
  W.landTiles=Int32Array.from(lt); W.landCount=lt.length;
  W.seaLevel=SEA; W.heightRange=Math.max(1e-4,top-SEA);
  for (let p=0;p<NP;p++){
    const px=p%PW, py=(p/PW)|0; let k=0;
    for (let y=py*4;y<py*4+4;y++) for (let x=px*4;x<px*4+4;x++) k+=isLand[y*TW+x];
    pBuild[p]=k>=12 && isLand[pCenter[p]] ? 1 : 0;
  }
}

/** The regions of the tutorial map (sim/regions.ts buildRegions): every land tile goes to the spot nearest it, the distance bent by noise so
    the borders wind. Returns the names (region 1 first) and no stored flags (each is put at its region's heart). */
export function tutorialRegions(region: Uint16Array){
  const nX=makeNoise(7404), nY=makeNoise(7505);
  region.fill(0);
  for (let t=0;t<NT;t++){
    if (!isLand[t]) continue;
    const x=t%TW, y=(t/TW)|0, px=x+(fbm(nX,x*0.05,y*0.05,3)-0.5)*22, py=y+(fbm(nY,x*0.05,y*0.05,3)-0.5)*22;
    let bi=0, bd=Infinity;
    TUT_SPOTS.forEach((s,i) => { const d=(px-s.x)**2+(py-s.y)**2; if (d<bd){ bd=d; bi=i; } });
    region[t]=bi+1;
  }
  return { names: TUT_SPOTS.map(s => s.name), flags: new Int32Array(TUT_SPOTS.length+1).fill(-1) };
}
