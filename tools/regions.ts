/* Draws the regions (provinces) of the real-world maps from Natural Earth's first-level
   administrative divisions (ne_10m_admin_1_states_provinces, public domain), into
   src/sim/regiondata.ts. Download that GeoJSON file from github.com/nvkelso/natural-earth-vector
   (geojson/) into a folder, then run:  node tools/regions.ts <that folder> [map ids]
   Each division is laid on the map's land, tile by tile. The divisions are very uneven (Slovenia
   has two hundred, Russia a few dozen the size of countries), so they are merged and split to a
   balanced size: small ones join their neighbours, the country's own first and those of the same
   historical region before others (so Italy's provinces gather into Tuscany, Lombardy, ...); big
   ones are cut into compact pieces named by their compass point. Desert and high mountains count
   for less, so the empty lands make bigger regions. Islands too small to be a region of their own
   belong to none. Each region gets a flag: on the tile furthest from its edge. The regions are
   stored per map: a run-length list of the region of each land tile, row by row (water tiles are
   skipped), then their names and the tiles of their flags. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { VIEWS, colOf, rowOf, tileXY, type MapView } from '../src/sim/mapview.ts';
import { BALKANS, EUROPE, WORLD, BRITAIN, BALKAN, FRANCE, ITALY, JAPAN, RUSSIA } from '../src/sim/maps.ts';

type Ring = number[][];
type Props = Record<string, unknown>;
type Geo = { features: { properties: Props; geometry: { type: string; coordinates: unknown } | null }[] };
const dir = process.argv[2];
if (!dir){ console.error('usage: node tools/regions.ts <natural-earth geojson folder> [map ids]'); process.exit(1); }
const geo=JSON.parse(readFileSync(`${dir}/ne_10m_admin_1_states_provinces.geojson`,'utf8')) as Geo;
const DATA: Record<string, string> = { balkans: BALKANS, europe: EUROPE, world: WORLD, britain: BRITAIN, balkan: BALKAN, france: FRANCE, italy: ITALY, japan: JAPAN, russia: RUSSIA };
// how many regions each map is cut into (about: merging and splitting land near it)
// the maps whose count of regions is part of their design (the 1v1 and 2v2 maps): any over it are joined to a neighbour
const EXACT: Record<string, number> = { britain: 44, france: 44, balkan: 88, italy: 88, japan: 88 };
const TARGET: Record<string, number> = { europe: 560, balkans: 90, world: 240, britain: 41, balkan: 82.6, france: 41, italy: 82, japan: 92.6, russia: 585 };   // (each a little over its EXACT count, if it has one)
const C_RANGE=3, C_HIGH=4, C_DESERT=5;
// how much a tile counts for at a latitude, on maps where the far north is emptier than the south (so its regions are bigger)
const LAT_WEIGHT: Record<string, (lat: number) => number> = { russia: (lat) => Math.max(0.45, Math.min(1.2, 1.3-(lat-50)*0.04)) };

function decodeRaw(s: string, n0: number){
  const code=new Uint8Array(n0); let t=0;
  for (const m of s.matchAll(/([A-P])([0-9a-z]+)/g)){ const k=m[1].charCodeAt(0)-65, n=parseInt(m[2],36); code.fill(k,t,t+n); t+=n; }
  return code;
}
function polygons(g: { type: string; coordinates: unknown } | null): Ring[][] {
  if (!g) return [];
  if (g.type==='Polygon') return [g.coordinates as Ring[]];
  if (g.type==='MultiPolygon') return g.coordinates as Ring[][];
  return [];
}
function bboxOf(g: { type: string; coordinates: unknown } | null){
  let x0=1e9, x1=-1e9, y0=1e9, y1=-1e9;
  for (const p of polygons(g)) for (const r of p) for (const [x,y] of r){ if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y; }
  return [x0,y0,x1,y1];
}
function fillPolygon(v: MapView, TW: number, TH: number, rings: Ring[], put: (t: number) => void){
  const wrap=v.lon1-v.lon0>=359.9, rows=new Map<number, number[]>();
  for (const ring of rings){
    const sh=!wrap && v.lon1>180 && ring.every(p => p[0]<0) ? 360 : 0;   // (across the date line: Chukotka's west longitudes a turn east)
    for (let i=0;i+1<ring.length;i++){
      let l1=ring[i][0]+sh, l2=ring[i+1][0]+sh;
      if (wrap){ while (l1<v.lon0) l1+=360; while (l2<v.lon0) l2+=360; if (Math.abs(l2-l1)>180){ if (l2>l1) l2-=360; else l2+=360; } }
      const x1=colOf(v,l1,TW), y1=rowOf(v,ring[i][1],TH), x2=colOf(v,l2,TW), y2=rowOf(v,ring[i+1][1],TH);
      if (y1===y2) continue;
      const lo=Math.min(y1,y2), hi=Math.max(y1,y2);
      for (let r=Math.max(0,Math.ceil(lo-0.5));r<=Math.min(TH-1,Math.floor(hi-0.5));r++){
        const yc=r+0.5; if (yc<lo || yc>=hi) continue;
        const x=x1+(yc-y1)/(y2-y1)*(x2-x1);
        let a=rows.get(r); if (!a){ a=[]; rows.set(r,a); } a.push(x);
      }
    }
  }
  for (const [r,xs] of rows){
    xs.sort((a,b) => a-b);
    for (const shift of wrap ? [-TW,0,TW] : [0]) for (let i=0;i+1<xs.length;i+=2){
      const a=xs[i]+shift, b=xs[i+1]+shift;
      for (let c=Math.max(0,Math.ceil(a-0.5));c<=Math.min(TW-1,Math.ceil(b-0.5)-1);c++) put(r*TW+c);
    }
  }
}
/** A division's name made short: no 'Voivodeship', 'Oblast', 'Republic of' and the like. */
const tidy = (n: string) => n.replace(/^(Republic of|Autonomous Republic of) /,'').replace(/ (Voivodeship|Oblast|Krai|Autonomous Okrug|Republic|Province|County|Governorate|Region|District|Canton)$/,'').trim() || n;
const COMPASS: [number, number, string][] = [[0,-1,'Northern'],[0,1,'Southern'],[1,0,'Eastern'],[-1,0,'Western'],[0.7,-0.7,'North-eastern'],[-0.7,-0.7,'North-western'],[0.7,0.7,'South-eastern'],[-0.7,0.7,'South-western']];

function draw(id: string){
  const v=VIEWS[id], TW=v.w, TH=v.h, NT=TW*TH, code=decodeRaw(DATA[id],NT);
  // (waste, the land of a map's neighbours, is in no region: from here on it counts as water)
  for (let t=0;t<NT;t++) if (code[t]>=8) code[t]=0;
  const lw=LAT_WEIGHT[id], rowW=Float64Array.from({ length:TH }, (_,y) => lw ? lw(v.lat0-(y+0.5)/TH*(v.lat0-v.lat1)) : 1);
  const wOf=(t: number) => (code[t]===C_DESERT ? 0.3 : code[t]===C_HIGH ? 0.8 : 1)*rowW[(t/TW)|0];
  let land=0, weight=0; for (let t=0;t<NT;t++) if (code[t]){ land++; weight+=wOf(t); }
  const A=weight/TARGET[id];
  // 1. every land tile to the division it lies in (the nearest one for coast tiles the outlines miss)
  const unit=new Int32Array(NT).fill(-1), feats=geo.features;
  const wrap=v.lon1-v.lon0>=359.9;
  feats.forEach((f,fi) => {
    const [x0,y0,x1,y1]=bboxOf(f.geometry);
    if (!wrap && (x1<v.lon0 || x0>v.lon1)) return;
    if (y1<v.lat1 || y0>v.lat0) return;
    for (const poly of polygons(f.geometry)) fillPolygon(v,TW,TH,poly,(t) => { if (code[t] && unit[t]<0) unit[t]=fi; });
  });
  {
    const q=new Int32Array(NT); let h=0, n=0;
    for (let t=0;t<NT;t++) if (unit[t]>=0) q[n++]=t;
    while (h<n){ const c=q[h++], x=c%TW;
      for (const k of [x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]) if (k>=0 && k<NT && code[k] && unit[k]<0){ unit[k]=unit[c]; q[n++]=k; } }
  }
  // 2. the pieces: each division's 4-connected parts
  const part=new Int32Array(NT).fill(-1), pUnit: number[]=[], pW: number[]=[], pN: number[]=[], pSX: number[]=[], pSY: number[]=[];
  {
    const q=new Int32Array(NT);
    for (let s=0;s<NT;s++){
      if (unit[s]<0 || part[s]>=0) continue;
      const pid=pUnit.length, u=unit[s]; let h=0, n=0, w=0, sx=0, sy=0; q[n++]=s; part[s]=pid;
      while (h<n){ const c=q[h++], x=c%TW; w+=wOf(c); sx+=x; sy+=(c/TW)|0;
        for (const k of [x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]) if (k>=0 && k<NT && unit[k]===u && part[k]<0){ part[k]=pid; q[n++]=k; } }
      pUnit.push(u); pW.push(w); pN.push(n); pSX.push(sx); pSY.push(sy);
    }
  }
  const P=pUnit.length;
  // shared edges between pieces
  const adj: Map<number, number>[]=Array.from({ length:P }, () => new Map());
  for (let t=0;t<NT;t++){
    const a=part[t]; if (a<0) continue; const x=t%TW;
    for (const k of [x<TW-1 ? t+1 : -1, t+TW<NT ? t+TW : -1]){ if (k<0) continue; const b=part[k]; if (b<0 || b===a) continue; adj[a].set(b,(adj[a].get(b) ?? 0)+1); adj[b].set(a,(adj[b].get(a) ?? 0)+1); }
  }
  // 3. merging: union-find over pieces, the smallest group first into its best neighbour
  const up=Int32Array.from({ length:P }, (_,i) => i), gW=pW.slice(), gAdj=adj.map(m => new Map(m)), alive=new Uint8Array(P).fill(1);
  const find=(i: number): number => { while (up[i]!==i){ up[i]=up[up[i]]; i=up[i]; } return i; };
  const props=(i: number) => feats[pUnit[i]].properties;
  const country=(i: number) => String(props(i).adm0_a3 ?? '');
  const histo=(i: number) => String(props(i).region ?? '');
  const gCountry: string[]=Array.from({ length:P }, (_,i) => country(i)), gRegion: string[]=Array.from({ length:P }, (_,i) => histo(i));
  for (;;){
    let s=-1, sw=Infinity;
    for (let i=0;i<P;i++) if (alive[i] && gW[i]<A*0.55 && gAdj[i].size && gW[i]<sw){ sw=gW[i]; s=i; }
    if (s<0) break;
    let best=-1, bs=Infinity, per=0; for (const e of gAdj[s].values()) per+=e;
    for (const [b,e] of gAdj[s]){
      const same=gCountry[b]===gCountry[s], reg=same && gRegion[b]!=='' && gRegion[b]===gRegion[s];
      const sc=(gW[s]+gW[b])/A+(same ? 0 : 3)+(reg ? -0.4 : 0)-0.6*e/per;
      if (sc<bs){ bs=sc; best=b; }
    }
    // join s into best
    const b=best; up[s]=b; alive[s]=0; gW[b]+=gW[s];
    if (gRegion[b]!==gRegion[s]) gRegion[b]='';
    for (const [k,e] of gAdj[s]){ if (k===b) continue; gAdj[b].set(k,(gAdj[b].get(k) ?? 0)+e); const m=gAdj[k]; m.delete(s); m.set(b,(m.get(b) ?? 0)+e); }
    gAdj[b].delete(s); gAdj[s].clear();
  }
  // islands too small to be a region belong to none
  const dropped=new Uint8Array(P);
  for (let i=0;i<P;i++) if (alive[i] && !gAdj[i].size && gW[i]<A*0.09) dropped[i]=1;
  // 4. the groups' tiles, and the big ones cut into pieces about A each
  const gTiles=new Map<number, number[]>();
  for (let t=0;t<NT;t++){ if (part[t]<0) continue; const g=find(part[t]); if (dropped[g]) continue; let a=gTiles.get(g); if (!a){ a=[]; gTiles.set(g,a); } a.push(t); }
  const regionOf=new Int32Array(NT).fill(0), names: string[]=[''];
  const nameOfGroup=(g: number) => {
    // the members' divisions: the heaviest one names it, unless all share a historical region
    const w=new Map<number, number>(); for (let i=0;i<P;i++) if (find(i)===g) w.set(pUnit[i],(w.get(pUnit[i]) ?? 0)+pW[i]);
    const us=[...w.keys()];
    const regs=new Set(us.map(u => String(feats[u].properties.region ?? '')));
    if (us.length>2 && regs.size===1 && [...regs][0]) return tidy([...regs][0]);
    let bu=us[0]; for (const u of us) if ((w.get(u) ?? 0)>(w.get(bu) ?? 0)) bu=u;
    const p=feats[bu].properties; return tidy(String(p.name_en || p.name || p.gn_name || 'Region'));
  };
  const seq=[...gTiles.keys()].sort((a,b) => gTiles.get(a)![0]-gTiles.get(b)![0]);
  for (const g of seq){
    const T=gTiles.get(g)!, base=nameOfGroup(g);
    let W=0; for (const t of T) W+=wOf(t);
    const k=W>A*1.7 ? Math.round(W/A) : 1;
    if (k<=1){ names.push(base); const r=names.length-1; for (const t of T) regionOf[t]=r; continue; }
    // seeds by farthest-point sampling, then a few rounds of weighted k-means, then grown over the land from them (so each piece is all of a piece)
    const xs=T.map(t => t%TW), ys=T.map(t => (t/TW)|0);
    let cx=0, cy=0; for (let i=0;i<T.length;i++){ cx+=xs[i]; cy+=ys[i]; } cx/=T.length; cy/=T.length;
    const seeds: [number, number][]=[]; { let bi=0, bd=-1; for (let i=0;i<T.length;i++){ const d=(xs[i]-cx)**2+(ys[i]-cy)**2; if (d>bd){ bd=d; bi=i; } } seeds.push([xs[bi],ys[bi]]); }
    const dmin=new Float64Array(T.length).fill(Infinity);
    while (seeds.length<k){ const [sx,sy]=seeds[seeds.length-1]; let bi=0, bd=-1; for (let i=0;i<T.length;i++){ const d=(xs[i]-sx)**2+(ys[i]-sy)**2; if (d<dmin[i]) dmin[i]=d; if (dmin[i]>bd){ bd=dmin[i]; bi=i; } } seeds.push([xs[bi],ys[bi]]); }
    const lab=new Int32Array(T.length);
    for (let it=0;it<10;it++){
      const sx=new Float64Array(k), sy=new Float64Array(k), sw=new Float64Array(k);
      for (let i=0;i<T.length;i++){ let bj=0, bd=Infinity; for (let j=0;j<k;j++){ const d=(xs[i]-seeds[j][0])**2+(ys[i]-seeds[j][1])**2; if (d<bd){ bd=d; bj=j; } } lab[i]=bj; const w=wOf(T[i]); sx[bj]+=xs[i]*w; sy[bj]+=ys[i]*w; sw[bj]+=w; }
      for (let j=0;j<k;j++) if (sw[j]>0) seeds[j]=[sx[j]/sw[j],sy[j]/sw[j]];
    }
    // grow from the tile of the group nearest each centre
    const inG=new Map<number, number>(); T.forEach((t,i) => inG.set(t,i));
    const got=new Int32Array(T.length).fill(-1), q: number[]=[];
    for (let j=0;j<k;j++){ let bi=-1, bd=Infinity; for (let i=0;i<T.length;i++){ if (got[i]>=0) continue; const d=(xs[i]-seeds[j][0])**2+(ys[i]-seeds[j][1])**2; if (d<bd){ bd=d; bi=i; } } if (bi>=0){ got[bi]=j; q.push(bi); } }
    for (let h=0;h<q.length;h++){ const i=q[h], t=T[i], x=t%TW;
      for (const n of [x>0?t-1:-1, x<TW-1?t+1:-1, t-TW, t+TW]){ const m=inG.get(n); if (m!==undefined && got[m]<0){ got[m]=got[i]; q.push(m); } } }
    const first=names.length;
    for (let j=0;j<k;j++){
      let dx=seeds[j][0]-cx, dy=seeds[j][1]-cy; const L=Math.hypot(dx,dy)||1; dx/=L; dy/=L;
      let bn='Central', bd=-2; if (L>3) for (const [ux,uy,nm] of COMPASS){ const d=dx*ux+dy*uy; if (d>bd){ bd=d; bn=nm; } }
      names.push(`${bn} ${base}`);
    }
    for (let i=0;i<T.length;i++) regionOf[T[i]]=got[i]>=0 ? first+got[i] : first;
  }
  // a piece of a cut region that came out tiny (a sliver the growing missed) joins the neighbour it touches most
  // a map that must have an exact count: the lightest region joins the neighbour it borders most, until the count is met
  while (EXACT[id] && names.length-1>EXACT[id]){
    const Rn=names.length, rw=new Float64Array(Rn), nb: Map<number, number>[]=Array.from({ length:Rn }, () => new Map());
    for (let t=0;t<NT;t++){ const r=regionOf[t]; if (!r) continue; rw[r]+=wOf(t); const x=t%TW;
      for (const k of [x<TW-1 ? t+1 : -1, t+TW<NT ? t+TW : -1]){ if (k<0) continue; const o=regionOf[k]; if (!o || o===r) continue; nb[r].set(o,(nb[r].get(o) ?? 0)+1); nb[o].set(r,(nb[o].get(r) ?? 0)+1); } }
    let s=-1; for (let r=1;r<Rn;r++) if (nb[r].size && (s<0 || rw[r]<rw[s])) s=r;
    if (s<0) break;
    let b=-1, be=-1; for (const [o,e] of nb[s]) if (e>be){ be=e; b=o; }
    for (let t=0;t<NT;t++){ const r=regionOf[t]; if (r===s) regionOf[t]=b>s ? b-1 : b; else if (r>s) regionOf[t]=r-1; }
    names.splice(s,1);
  }
  if (PLACES[id]) nameByPlaces(id, v, regionOf, names);
  // names made unique
  const seen=new Map<string, number>();
  for (let r=1;r<names.length;r++){ const n=names[r]; const c=(seen.get(n) ?? 0)+1; seen.set(n,c); if (c>1) names[r]=`${n} ${['','','II','III','IV','V','VI','VII','VIII'][c] ?? c}`; }
  const R=names.length;
  // 5. flags: the tile of each region furthest from its edge (water or another region), ties to the one nearest its middle
  const dist=new Int32Array(NT).fill(-1), q=new Int32Array(NT); let h=0, n=0;
  for (let t=0;t<NT;t++){
    const r=regionOf[t]; if (!r) continue; const x=t%TW;
    let edge=false; for (const k of [x>0?t-1:-1, x<TW-1?t+1:-1, t-TW, t+TW]) if (k<0 || k>=NT || regionOf[k]!==r){ edge=true; break; }
    if (edge){ dist[t]=0; q[n++]=t; }
  }
  while (h<n){ const c=q[h++], x=c%TW; for (const k of [x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]) if (k>=0 && k<NT && regionOf[k]===regionOf[c] && dist[k]<0){ dist[k]=dist[c]+1; q[n++]=k; } }
  const sx=new Float64Array(R), sy=new Float64Array(R), sn=new Float64Array(R), size=new Int32Array(R);
  for (let t=0;t<NT;t++){ const r=regionOf[t]; if (r){ sx[r]+=t%TW; sy[r]+=(t/TW)|0; sn[r]++; size[r]++; } }
  const flag=new Int32Array(R).fill(-1), fs=new Float64Array(R).fill(-1);
  for (let t=0;t<NT;t++){ const r=regionOf[t]; if (!r) continue; const s=dist[t]*4-Math.hypot(t%TW-sx[r]/sn[r],((t/TW)|0)-sy[r]/sn[r])*0.15; if (s>fs[r]){ fs[r]=s; flag[r]=t; } }
  // 6. stored: runs over the land tiles in reading order
  const runs: string[]=[]; let cur=-1, len=0, all=decodeRaw(DATA[id],NT);
  for (let t=0;t<NT;t++){ if (!all[t]) continue; const r=regionOf[t]; if (r===cur){ len++; continue; } if (len) runs.push(len>1 ? `${cur.toString(36)}*${len.toString(36)}` : cur.toString(36)); cur=r; len=1; }
  if (len) runs.push(len>1 ? `${cur.toString(36)}*${len.toString(36)}` : cur.toString(36));
  const sizes=[...size.slice(1)].sort((a,b) => a-b);
  console.log(`${id}: ${R-1} regions over ${land} land tiles (A ${A.toFixed(0)}); sizes min ${sizes[0]} median ${sizes[sizes.length>>1]} max ${sizes[sizes.length-1]}; ${runs.join(',').length} chars`);
  return { grid: runs.join(','), names: names.slice(1).join('|'), flags: [...flag.slice(1)].map(f => f.toString(36)).join(',') };
}

/* ---------- the regions of a map with too few provinces for its regions (Russia's 83 cut into 589) named after what is in them ----------
   The biggest town in each (Natural Earth's populated places); then, for the empty lands, the island, peninsula, upland or range
   that holds most of it, the cape on its coast, or the river through it (upper, middle or lower, by the height of its banks).
   Their Russian names go into src/i18n/ru-map-names.ts. */
const PLACES: Record<string, string> = { russia: 'RUS' };
// more places in the empty lands, for the regions Natural Earth has no town in: [English, Russian, latitude, longitude]
const EXTRA: Record<string, [string, string, number, number][]> = { russia: [
  // Taymyr and the far north of Krasnoyarsk
  ['Dikson','Диксон',73.51,80.55], ['Khatanga','Хатанга',71.98,102.47], ['Karaul','Караул',70.07,83.17], ['Ust-Port','Усть-Порт',69.66,84.41], ['Volochanka','Волочанка',70.97,94.53],
  ['Novorybnoye','Новорыбное',72.82,105.8], ['Popigay','Попигай',71.92,110.73], ['Syndassko','Сындасско',73.2,109.0], ['Lake Taymyr','Озеро Таймыр',74.5,101.5],
  ['Byrranga Mountains','Горы Бырранга',75.0,104.0], ['Cape Sterlegov','Мыс Стерлегова',75.4,88.9], ['Nordenskiöld Archipelago','Архипелаг Норденшёльда',76.2,96.5],
  ['Taymyr Bay','Таймырский залив',76.0,98.5], ['Faddey Bay','Залив Фаддея',76.6,107.5], ['Pronchishcheva Bay','Бухта Прончищевой',75.5,113.4], ['Cape Chelyuskin','Мыс Челюскин',77.7,104.3],
  ['Sopochnaya Karga','Сопочная Карга',71.87,82.7], ['Ust-Tareya','Усть-Тарея',73.25,90.6], ['Pyasino','Пясино',69.7,87.8], ['Lake Lama','Озеро Лама',69.53,90.4], ['Lake Kheta','Озеро Хета',69.4,92.5],
  ['Yessey','Ессей',68.47,102.17], ['Kayak','Каяк',71.55,103.35], ['Kotuy','Котуй',69.5,103.0], ['Lake Vivi','Озеро Виви',66.3,93.6], ['Ekonda','Эконда',65.78,105.28],
  // Evenkia and the Yenisey
  ['Tura','Тура',64.27,100.22], ['Baykit','Байкит',61.67,96.37], ['Vanavara','Ванавара',60.34,102.28], ['Tutonchany','Тутончаны',64.2,93.8], ['Poligus','Полигус',61.98,94.67],
  ['Kuyumba','Куюмба',61.0,97.0], ['Strelka-Chunya','Стрелка-Чуня',61.7,102.8], ['Uchami','Учами',63.9,96.6], ['Severo-Yeniseysky','Северо-Енисейский',60.37,93.03],
  ['Motygino','Мотыгино',58.18,94.69], ['Boguchany','Богучаны',58.38,97.45], ['Kodinsk','Кодинск',58.6,99.18], ['Kezhma','Кежма',58.97,101.1], ['Taseyevo','Тасеево',57.2,94.9],
  ['Bor','Бор',61.6,90.0], ['Vorogovo','Ворогово',61.0,89.6], ['Verkhneimbatsk','Верхнеимбатск',63.15,87.95], ['Svetlogorsk','Светлогорск',66.93,88.35], ['Snezhnogorsk','Снежногорск',68.1,87.75],
  ['Kureyka','Курейка',66.4,87.2], ['Lake Khantayskoye','Хантайское озеро',68.4,91.5], ['Turukhansk','Туруханск',65.8,87.98],
  // the north of Irkutsk
  ['Kirensk','Киренск',57.77,108.1], ['Ust-Kut','Усть-Кут',56.79,105.76], ['Mama','Мама',58.31,112.9], ['Yerbogachen','Ербогачён',61.27,108.0], ['Preobrazhenka','Преображенка',60.05,108.1],
  ['Nepa','Непа',59.27,108.3], ['Zhigalovo','Жигалово',54.8,105.17], ['Kazachinskoye','Казачинское',56.3,107.6], ['Zheleznogorsk-Ilimsky','Железногорск-Илимский',56.58,104.12],
  ['Kachug','Качуг',53.96,105.88], ['Olkhon','Ольхон',53.15,107.4], ['Chunsky','Чунский',56.08,99.6], ['Vitimsky','Витимский',58.2,113.6], ['Ust-Ilimsk','Усть-Илимск',58.0,102.66],
  // Yakutia
  ['Zhigansk','Жиганск',66.77,123.37], ['Verkhoyansk','Верхоянск',67.55,133.38], ['Batagay','Батагай',67.65,134.63], ['Batagay-Alyta','Батагай-Алыта',67.8,130.4],
  ['Chokurdakh','Чокурдах',70.62,147.9], ['Belaya Gora','Белая Гора',68.53,146.18], ['Deputatsky','Депутатский',69.3,139.9], ['Ust-Kuyga','Усть-Куйга',70.0,135.6], ['Kazachye','Казачье',70.75,136.22],
  ['Nizhneyansk','Нижнеянск',71.43,136.07], ['Kular','Кулар',70.6,134.6], ['Saskylakh','Саскылах',71.95,114.08], ['Olenyok','Оленёк',68.5,112.45], ['Uryung-Khaya','Юрюнг-Хая',72.8,113.2],
  ['Olenyok Bay','Оленёкский залив',73.3,119.5], ['Kyusyur','Кюсюр',70.68,127.37], ['Dzhardzhan','Джарджан',68.73,124.0], ['Cape Svyatoy Nos','Мыс Святой Нос',72.85,140.75],
  ['Khroma','Хрома',71.3,144.0], ['Russkoye Ustye','Русское Устье',71.0,149.3], ['Andryushkino','Андрюшкино',69.17,154.47], ['Kolymskoye','Колымское',68.73,158.7], ['Pokhodsk','Походск',69.07,160.97],
  ['Chersky','Черский',68.75,161.33], ['Zyryanka','Зырянка',65.73,150.9], ['Verkhnekolymsk','Верхнеколымск',65.83,153.0], ['Yukagir Plateau','Юкагирское плоскогорье',66.0,157.0],
  ['Khonuu','Хонуу',66.45,143.23], ['Ust-Nera','Усть-Нера',64.57,143.2], ['Oymyakon','Оймякон',63.46,142.79], ['Khandyga','Хандыга',62.65,135.57], ['Teply Klyuch','Тёплый Ключ',62.8,136.8],
  ['Ust-Maya','Усть-Мая',60.42,134.53], ['Amga','Амга',60.9,131.97], ['Churapcha','Чурапча',61.99,132.43], ['Ytyk-Kyuyol','Ытык-Кюёль',62.36,133.55], ['Borogontsy','Борогонцы',62.67,131.17],
  ['Namtsy','Намцы',62.72,129.66], ['Sangar','Сангар',63.92,127.47], ['Vilyuysk','Вилюйск',63.75,121.63], ['Verkhnevilyuysk','Верхневилюйск',63.45,120.3], ['Nyurba','Нюрба',63.28,118.33],
  ['Suntar','Сунтар',62.15,117.63], ['Olyokminsk','Олёкминск',60.37,120.42], ['Udachny','Удачный',66.4,112.3], ['Aykhal','Айхал',65.94,111.5], ['Chernyshevsky','Чернышевский',63.0,112.47],
  ['Tommot','Томмот',58.96,126.29], ['Chulman','Чульман',56.85,124.9], ['Peleduy','Пеледуй',59.63,112.74], ['Vitim','Витим',59.45,112.57], ['Tokko','Токко',59.97,119.85],
  ['Kharyyalakh','Харыялах',66.1,113.6], ['Zhilinda','Жилинда',70.1,113.95], ['Gonam','Гонам',57.27,131.3], ['Ugoyan','Угоян',58.4,128.6], ['Kyllakh','Кыллах',61.5,124.5],
  // Magadan, Chukotka and the north of Kamchatka
  ['Susuman','Сусуман',62.78,148.15], ['Yagodnoye','Ягодное',62.55,149.62], ['Seymchan','Сеймчан',62.93,152.42], ['Omsukchan','Омсукчан',62.53,155.8], ['Ola','Ола',59.58,151.3],
  ['Palatka','Палатка',60.1,150.9], ['Ust-Omchug','Усть-Омчуг',61.13,149.63], ['Orotukan','Оротукан',62.27,150.75], ['Gizhiga','Гижига',62.05,160.5], ['Yamsk','Ямск',59.6,154.2],
  ['Atka','Атка',60.85,151.8], ['Omolon','Омолон',65.25,160.5],
  ['Bilibino','Билибино',68.05,166.45], ['Pevek','Певек',69.7,170.3], ['Egvekinot','Эгвекинот',66.32,-179.12], ['Lavrentiya','Лаврентия',65.58,-171.0], ['Provideniya','Провидения',64.42,-173.23],
  ['Uelen','Уэлен',66.16,-169.8], ['Markovo','Марково',64.68,170.42], ['Beringovsky','Беринговский',63.06,179.31], ['Ilirney','Илирней',67.37,168.3], ['Amguema','Амгуэма',67.75,-178.7],
  ['Vankarem','Ванкарем',67.84,-175.83], ['Mys Shmidta','Мыс Шмидта',68.87,-179.37], ['Ust-Belaya','Усть-Белая',65.5,173.3], ['Meynypilgyno','Мейныпильгыно',62.54,177.05],
  ['Rauchua','Раучуа',69.5,166.6], ['Khatyrka','Хатырка',62.06,175.25],
  ['Palana','Палана',59.08,159.95], ['Tilichiki','Тиличики',60.43,166.05], ['Ossora','Оссора',59.25,163.07], ['Kamenskoye','Каменское',62.47,166.2], ['Manily','Манилы',62.5,165.33],
  ['Apuka','Апука',60.45,169.6], ['Khailino','Хаилино',60.95,166.85], ['Esso','Эссо',55.93,158.7], ['Milkovo','Мильково',54.7,158.62], ['Ust-Kamchatsk','Усть-Камчатск',56.22,162.48],
  ['Ust-Bolsheretsk','Усть-Большерецк',52.83,156.28], ['Tigil','Тигиль',57.8,158.67], ['Sobolevo','Соболево',54.3,155.95],
  // Khabarovsk, Amur, Transbaikalia, Buryatia and Tuva
  ['Okhotsk','Охотск',59.36,143.2], ['Ayan','Аян',56.45,138.17], ['Chumikan','Чумикан',54.72,135.3], ['Nelkan','Нелькан',57.65,136.2], ['Tugur','Тугур',53.78,136.8], ['Arka','Арка',60.08,142.3],
  ['Inya','Иня',59.38,144.77], ['Polina Osipenko','Полины Осипенко',52.42,136.5], ['Bogorodskoye','Богородское',52.38,140.45], ['Chegdomyn','Чегдомын',51.12,133.02], ['Udskoye','Удское',54.5,134.4],
  ['Troitskoye','Троицкое',49.45,136.55], ['Obluchye','Облучье',49.0,131.07], ['Khor','Хор',47.88,134.95], ['Gvasyugi','Гвасюги',47.67,136.6], ['Svetlaya','Светлая',46.54,138.33], ['Yedinka','Единка',47.18,138.6],
  ['Zeya','Зея',53.73,127.27], ['Tynda','Тында',55.15,124.73], ['Skovorodino','Сковородино',53.98,123.92], ['Ekimchan','Экимчан',53.07,132.97], ['Fevralsk','Февральск',52.48,131.1], ['Bomnak','Бомнак',54.71,128.87],
  ['Ust-Nyukzha','Усть-Нюкжа',56.55,121.6], ['Novaya Chara','Новая Чара',56.8,118.3], ['Kalakan','Калакан',55.1,116.77], ['Tupik','Тупик',54.43,119.95], ['Mogocha','Могоча',53.73,119.77],
  ['Gazimursky Zavod','Газимурский Завод',51.55,118.33], ['Nerchinsk','Нерчинск',51.98,116.58], ['Romanovka','Романовка',53.23,112.78], ['Tungokochen','Тунгокочен',53.55,115.6],
  ['Taksimo','Таксимо',56.33,114.88], ['Ust-Barguzin','Усть-Баргузин',53.42,109.02], ['Kurumkan','Курумкан',54.33,110.3], ['Kyren','Кырен',51.68,102.13], ['Orlik','Орлик',52.5,99.82],
  ['Zakamensk','Закаменск',50.38,103.28], ['Gusinoozyorsk','Гусиноозёрск',51.28,106.5], ['Khorinsk','Хоринск',52.17,109.78], ['Bichura','Бичура',50.6,107.6],
  ['Mugur-Aksy','Мугур-Аксы',50.38,90.43], ['Toora-Khem','Тоора-Хем',52.47,96.1], ['Erzin','Эрзин',50.26,95.16], ['Samagaltay','Самагалтай',50.6,95.0], ['Saryg-Sep','Сарыг-Сеп',51.5,95.6], ['Teeli','Тээли',51.0,90.2],
  // West Siberia
  ['Parabel','Парабель',58.7,81.48], ['Kargasok','Каргасок',59.06,80.86], ['Aleksandrovskoye','Александровское',60.43,77.87], ['Bakchar','Бакчар',57.02,82.07], ['Molchanovo','Молчаново',57.58,83.77],
  ['Teguldet','Тегульдет',57.3,88.17], ['Bely Yar','Белый Яр',58.45,85.03], ['Ust-Ozyornoye','Усть-Озёрное',58.9,87.8], ['Krivosheino','Кривошеино',57.34,83.92], ['Napas','Напас',59.8,81.9],
  ['Ust-Tym','Усть-Тым',59.43,80.0], ['Kyshtovka','Кыштовка',56.56,76.62], ['Severnoye','Северное',56.35,78.36], ['Bolotnoye','Болотное',55.67,84.39], ['Kolyvan','Колывань',55.31,82.74],
  ['Vengerovo','Венгерово',55.68,76.75], ['Tevriz','Тевриз',57.51,72.4], ['Ust-Ishim','Усть-Ишим',57.69,71.17], ['Muromtsevo','Муромцево',56.37,75.24], ['Uvat','Уват',59.15,68.9],
  ['Vagay','Вагай',57.94,69.02], ['Demyanskoye','Демьянское',59.6,69.3], ['Berezovo','Берёзово',63.93,65.05], ['Oktyabrskoye','Октябрьское',62.45,66.05], ['Sovetsky','Советский',61.37,63.58],
  ['Uray','Урай',60.13,64.78], ['Nyagan','Нягань',62.14,65.39], ['Kogalym','Когалым',62.27,74.48], ['Raduzhny','Радужный',62.1,77.47], ['Saranpaul','Саранпауль',64.26,60.9], ['Laryak','Ларьяк',61.1,80.25],
  ['Korliki','Корлики',61.5,82.4], ['Beloyarsky','Белоярский',63.71,66.67], ['Tarko-Sale','Тарко-Сале',64.92,77.78], ['Krasnoselkup','Красноселькуп',65.7,82.47], ['Gubkinsky','Губкинский',64.43,76.5],
  ['Muravlenko','Муравленко',63.79,74.5], ['Tazovsky','Тазовский',67.47,78.7], ['Gyda','Гыда',70.88,78.47], ['Antipayuta','Антипаюта',69.1,76.87], ['Yar-Sale','Яр-Сале',66.86,70.84],
  ['Seyakha','Сеяха',70.17,72.5], ['Mys Kamenny','Мыс Каменный',68.47,73.6], ['Labytnangi','Лабытнанги',66.66,66.4], ['Aksarka','Аксарка',66.56,67.8], ['Muzhi','Мужи',65.37,64.68],
  ['Pangody','Пангоды',65.85,74.48], ['Urengoy','Уренгой',65.96,78.37], ['Sabetta','Сабетта',71.27,72.07], ['Tolka','Толька',64.0,82.0],
  // the Urals and the north of European Russia
  ['Ivdel','Ивдель',60.69,60.42], ['Gari','Гари',59.43,62.35], ['Cherdyn','Чердынь',60.4,56.48], ['Krasnovishersk','Красновишерск',60.4,57.08], ['Gainy','Гайны',60.3,54.33], ['Nyrob','Ныроб',60.73,56.72],
  ['Oparino','Опарино',59.85,48.28], ['Podosinovets','Подосиновец',60.27,47.07], ['Vytegra','Вытегра',61.0,36.45], ['Belozersk','Белозерск',60.03,37.79], ['Kirillov','Кириллов',59.86,38.38],
  ['Kharovsk','Харовск',59.95,40.2], ['Nikolsk','Никольск',59.53,45.45], ['Tarnogsky Gorodok','Тарногский Городок',60.5,43.58], ['Totma','Тотьма',59.97,42.76], ['Vozhega','Вожега',60.47,40.2],
  ['Babayevo','Бабаево',59.39,35.94], ['Pudozh','Пудож',61.8,36.53], ['Kargopol','Каргополь',61.5,38.95], ['Nyandoma','Няндома',61.66,40.2], ['Konosha','Коноша',60.97,40.25],
  ['Leshukonskoye','Лешуконское',64.9,45.76], ['Verkhnyaya Toyma','Верхняя Тойма',62.24,45.0], ['Krasnoborsk','Красноборск',61.56,45.93], ['Yarensk','Яренск',62.17,49.08], ['Shenkursk','Шенкурск',62.1,42.9],
  ['Bereznik','Березник',62.85,42.72], ['Karpogory','Карпогоры',64.0,44.45], ['Ust-Tsilma','Усть-Цильма',65.44,52.15], ['Izhma','Ижма',65.0,53.92], ['Troitsko-Pechorsk','Троицко-Печорск',62.7,56.2],
  ['Ust-Kulom','Усть-Кулом',61.69,53.69], ['Koygorodok','Койгородок',60.45,50.8], ['Usogorsk','Усогорск',63.41,48.69], ['Koslan','Кослан',63.46,48.9], ['Vuktyl','Вуктыл',63.86,57.31],
  ['Yemva','Емва',62.6,50.87], ['Shakhunya','Шахунья',57.67,46.6], ['Vetluga','Ветлуга',57.85,45.78], ['Mesyagutovo','Месягутово',55.53,58.25],
  ['Kislokan','Кислокан',63.58,103.95], ['Anabar Plateau','Анабарское плато',70.5,106.0], ['Sym','Сым',60.33,88.36], ['Yartsevo','Ярцево',60.25,90.23],
  ['Chelyuskin Peninsula','Полуостров Челюскин',77.2,104.0], ['Khatanga Gulf','Хатангский залив',73.8,110.0], ['Linde','Линде',65.2,122.5], ['Tomtor','Томтор',63.25,143.25],
  ['Lake Dyupkun','Озеро Дюпкун',67.6,93.2], ['Nidym','Нидым',64.15,100.4], ['Chona','Чона',61.5,111.0], ['Korkodon','Коркодон',64.7,154.0],
  ['Lena-Angara Plateau','Лено-Ангарское плато',59.0,106.0], ['Yudoma','Юдома',60.0,138.5],
] };
   // the map, and the country whose places name it
const RU_OUT: Record<string, string> = {};
// rivers' Russian names (Natural Earth has none)
const RIVER_RU: Record<string, string> = {
  Adycha:'Адыча', Aldan:'Алдан', Amgun:'Амгунь', Anadyr:'Анадырь', Angara:'Ангара', Argun:'Аргунь', Bikin:'Бикин', 'Bolshaya Kuonamka':'Большая Куонамка',
  'Bolshoy Anyuy':'Большой Анюй', 'Great Yenisey':'Большой Енисей', 'Bolshoy Yugan':'Большой Юган', Bytantay:'Бытантай', Chara:'Чара', Chuna:'Чуна', Don:'Дон',
  Indigirka:'Индигирка', Irtysh:'Иртыш', Kama:'Кама', Katanga:'Катанга', Kheta:'Хета', Kolyma:'Колыма', Kotuy:'Котуй', Kureyka:'Курейка', 'Kyzyl-Khem':'Кызыл-Хем',
  Lena:'Лена', Luza:'Луза', 'Little Ob':'Малая Обь', Markha:'Марха', Maya:'Мая', Mezen:'Мезень', Moma:'Мома', Nadym:'Надым', 'Lower Taymyra':'Нижняя Таймыра',
  'Lower Tunguska':'Нижняя Тунгуска', Ob:'Обь', Olenyok:'Оленёк', Oloy:'Олой', Olyokma:'Олёкма', Omolon:'Омолон', Onega:'Онега', Onon:'Онон', Ozhogina:'Ожогина',
  Pechora:'Печора', Penzhina:'Пенжина', Pinega:'Пинега', 'Stony Tunguska':'Подкаменная Тунгуска', Popigay:'Попигай', Pur:'Пур', Pyasina:'Пясина', Sartang:'Сартанг',
  Selemdzha:'Селемджа', Selennyakh:'Селеннях', 'Northern Dvina':'Северная Двина', 'Severnaya Sosva':'Северная Сосьва', Suda:'Суда', Sukhona:'Сухона', Svir:'Свирь',
  Taymura:'Таймура', Taz:'Таз', Tura:'Тура', Tyung:'Тюнг', Uchur:'Учур', Uda:'Уда', Udzha:'Уджа', Vakh:'Вах', Vasyugan:'Васюган', 'Upper Taymyra':'Верхняя Таймыра',
  Vilyuy:'Вилюй', Vishera:'Вишера', Vitim:'Витим', Vychegda:'Вычегда', Yenisey:'Енисей', Zeya:'Зея', Volga:'Волга', Ural:'Урал', Tobol:'Тобол', Ishim:'Ишим',
  Belaya:'Белая', Vyatka:'Вятка', Unzha:'Унжа', Sheksna:'Шексна', Vym:'Вымь', Usa:'Уса', Tsna:'Цна', Seym:'Сейм', Amur:'Амур', Shilka:'Шилка', Ussuri:'Уссури',
  Bureya:'Бурея', Selenga:'Селенга', Chulym:'Чулым', Ket:'Кеть', Tym:'Тым', Konda:'Конда', Kazym:'Казым', Anabar:'Анабар', Yana:'Яна', Alazeya:'Алазея', Oka:'Ока',
};
// Natural Earth's spellings swapped for the usual English name
const RIVER_EN: Record<string, string> = { Ergun:'Argun', 'Nizhnyaya Tunguska':'Lower Tunguska', 'Podkamennaya Tunguska':'Stony Tunguska', 'Severnaya Dvina':'Northern Dvina',
  'Verkhnyaya Taymyra':'Upper Taymyra', 'Nizhnyaya Taymyra':'Lower Taymyra', 'Malaya Ob':'Little Ob', 'Bolshoy Yenisey':'Great Yenisey' };
const clean = (n: string) => n.normalize('NFC').replace(/\u0301/g,'').replace(/[’']/g,'').replace(/ë/g,'yo').replace(/\b([A-Z])([A-Z]+)\b/g,(_,a: string,b: string) => a+b.toLowerCase())
  .replace(/ Pen\.$/,' Peninsula').replace(/ Is\.$/,' Islands').replace(/ I\.$/,' Island').replace(/ Ra\.$/,' Range').replace(/ Mts\.$/,' Mountains').replace(/^Pt\. /,'Point ').trim();
/** A Russian adjective (stem + hard or soft ending) agreeing with a name: by its leading adjective if it has one, else by its noun's ending. */
function ruAgree(stem: string, soft: boolean, name: string){
  const w=name.split(' '), a=w[0], e: Record<string, string>=soft ? { m:'ий', f:'яя', n:'ее', p:'ие' } : { m:'ый', f:'ая', n:'ое', p:'ые' };
  let g='m';
  if (w.length>1 && /(ий|ый|ой)$/.test(a)) g='m'; else if (w.length>1 && /(ая|яя)$/.test(a)) g='f'; else if (w.length>1 && /(ое|ее)$/.test(a)) g='n'; else if (w.length>1 && /(ие|ые)$/.test(a)) g='p';
  else if (/(а|я|ь)$/.test(a) && !['Анадырь','Иртыш','Сихотэ-Алинь'].includes(a)) g='f'; else if (/(о|е|ё)$/.test(a)) g='n';
  return stem+e[g]+' '+name;
}
const RU_DIR: Record<string, string> = { Northern:'Северн', Southern:'Южн', Eastern:'Восточн', Western:'Западн', Central:'Центральн' };
const RU_LEVEL: Record<string, string> = { Upper:'Верхн', Middle:'Средн', Lower:'Нижн' };
function nameByPlaces(id: string, v: MapView, regionOf: Int32Array, names: string[]){
  const TW=v.w, TH=v.h, NT=TW*TH, R=names.length, land=geoLoad('ne_10m_admin_0_countries') && 0;
  void land;
  const size=new Int32Array(R), cx=new Float64Array(R), cy=new Float64Array(R);
  for (let t=0;t<NT;t++){ const r=regionOf[t]; if (r){ size[r]++; cx[r]+=t%TW; cy[r]+=(t/TW)|0; } }
  for (let r=1;r<R;r++){ cx[r]/=size[r]||1; cy[r]/=size[r]||1; }
  const fixed: ({ en: string; ru: string } | null)[]=new Array(R).fill(null), used=new Set<string>();
  const give=(r: number, en: string, ru: string) => { if (!r || fixed[r] || used.has(en) || !en || !ru) return false; fixed[r]={ en, ru }; used.add(en); return true; };
  // the region at a place, or the one most of the tiles within 3 of it are in (a coastal town the outline puts in the sea)
  const at=(lat: number, lon: number) => {
    const p=tileXY(v,lat,lon,TW,TH); if (!p) return 0;
    const r0=regionOf[p[1]*TW+p[0]]; if (r0) return r0;
    const c=new Map<number, number>();
    for (let dy=-3;dy<=3;dy++) for (let dx=-3;dx<=3;dx++){ const X=p[0]+dx, Y=p[1]+dy; if (X<0 || Y<0 || X>=TW || Y>=TH) continue; const r=regionOf[Y*TW+X]; if (r) c.set(r,(c.get(r) ?? 0)+1); }
    let b=0, bn=0; for (const [r,n] of c) if (n>bn){ bn=n; b=r; } return b;
  };
  // 1. towns, the biggest first
  const towns=geoLoad('ne_10m_populated_places').features.map(f => f.properties).filter(p => p.ADM0_A3===PLACES[id]).sort((a,b) => (b.POP_MAX as number)-(a.POP_MAX as number));
  for (const p of towns) give(at(p.LATITUDE as number,p.LONGITUDE as number), clean(String(p.NAME_EN || p.NAME)), String(p.NAME_RU ?? '').replace(/́/g,''));
  const byTown=fixed.filter(Boolean).length;
  // 2. islands, peninsulas, uplands, ranges, lowlands: a region most of which lies in one (smallest first); one cut over 2-4 regions gives each its side
  const geo=geoLoad('ne_10m_geography_regions_polys').features.filter(f => /^(Island|Island group|Pen\/cape|Delta|Tundra|Plateau|Lowland|Range\/mtn|Geoarea)$/.test(String(f.properties.FEATURECLA)) && (f.properties.SCALERANK as number)>=2);
  const feats=geo.map(f => { const T: number[]=[]; for (const poly of polygons(f.geometry)) fillPolygon(v,TW,TH,poly,(t) => { T.push(t); }); return { f, T }; }).filter(x => x.T.length).sort((a,b) => a.T.length-b.T.length);
  for (const { f, T } of feats){
    const c=new Map<number, number>(); for (const t of T){ const r=regionOf[t]; if (r && !fixed[r]) c.set(r,(c.get(r) ?? 0)+1); }
    const cand=[...c].filter(([r,n]) => n>=size[r]*0.5).map(([r]) => r);
    if (!cand.length || cand.length>4) continue;
    const en=clean(String(f.properties.NAME_EN || f.properties.NAME)), ru=clean(String(f.properties.NAME_RU ?? ''));
    // (one already named for a side, like the Eastern Sayan, is not cut again: the region most in it takes it)
    if (cand.length===1 || /^(Northern|Southern|Eastern|Western|Central|North|South|East|West) /.test(en)){ give(cand.sort((a,b) => c.get(b)!/size[b]-c.get(a)!/size[a])[0],en,ru); continue; }
    const short=en.replace(/ Peninsula$/,'');
    let mx=0, my=0; for (const r of cand){ mx+=cx[r]; my+=cy[r]; } mx/=cand.length; my/=cand.length;
    for (const r of cand){
      const dx=cx[r]-mx, dy=cy[r]-my, L=Math.hypot(dx,dy);
      const d=L<4 ? 'Central' : Math.abs(dx)>Math.abs(dy) ? (dx>0 ? 'Eastern' : 'Western') : (dy>0 ? 'Southern' : 'Northern');
      give(r,`${d} ${short}`,ruAgree(RU_DIR[d],false,ru));
    }
  }
  const byLand=fixed.filter(Boolean).length-byTown;
  // 3. capes
  for (const f of geoLoad('ne_10m_geography_regions_points').features){
    const p=f.properties; if (p.featurecla!=='cape') continue; const [lon,lat]=(f.geometry as unknown as { coordinates: number[] }).coordinates;
    const ru=String(p.name_ru ?? ''); give(at(lat,lon), clean(String(p.name_en || p.name)), /^мыс /i.test(ru) ? 'М'+ru.slice(1) : 'Мыс '+ru);
  }
  // 4. rivers: the one longest in the region, then upper, middle and lower by the height of the land along it
  const demFile=`${dir}/${id}-dem.bin`; const dem=existsSync(demFile) ? new Int16Array(readFileSync(demFile).buffer.slice(0)) : null;
  const along=new Map<number, Map<string, { n: number; h: number }>>();
  for (const f of geoLoad('ne_10m_rivers_lake_centerlines').features){
    const n0=clean(String(f.properties.name_en || f.properties.name || '')); if (!n0 || n0==='Null') continue;
    const name=RIVER_EN[n0] ?? n0;
    const g=f.geometry; if (!g) continue;
    const lines=(g.type==='LineString' ? [g.coordinates] : g.type==='MultiLineString' ? g.coordinates : []) as number[][][];
    const seen=new Set<number>();
    for (const L of lines) for (let i=0;i+1<L.length;i++){
      const sh=v.lon1>180 && L[i][0]<0 ? 360 : 0;
      const x1=colOf(v,L[i][0]+sh,TW), y1=rowOf(v,L[i][1],TH), x2=colOf(v,L[i+1][0]+sh,TW), y2=rowOf(v,L[i+1][1],TH);
      const n=Math.ceil(Math.hypot(x2-x1,y2-y1)*2)+1;
      for (let k=0;k<=n;k++){ const X=Math.floor(x1+(x2-x1)*k/n), Y=Math.floor(y1+(y2-y1)*k/n); if (X<0 || Y<0 || X>=TW || Y>=TH) continue; const t=Y*TW+X; if (seen.has(t)) continue; seen.add(t);
        const r=regionOf[t]; if (!r || fixed[r]) continue; let m=along.get(r); if (!m){ m=new Map(); along.set(r,m); } const e=m.get(name) ?? { n:0, h:0 }; e.n++; e.h+=dem ? Math.max(0,dem[t]) : 0; m.set(name,e); }
    }
  }
  const byRiver=new Map<string, { r: number; n: number; h: number }[]>();
  for (const [r,m] of along){ let bn='', be={ n:0, h:0 }; for (const [nm,e] of m) if (e.n>be.n){ be=e; bn=nm; } if (be.n>=6){ let a=byRiver.get(bn); if (!a){ a=[]; byRiver.set(bn,a); } a.push({ r, n:be.n, h:be.h/be.n }); } }
  const missingRu=new Set<string>();
  for (const [nm,list] of byRiver){
    const ru=RIVER_RU[nm]; if (!ru){ missingRu.add(nm); continue; }
    // (a name of two words, like the Lower Tunguska, is not cut into upper and lower: only the region it runs through longest takes it)
    const top=list.sort((a,b) => b.n-a.n).slice(0,nm.includes(' ') ? 1 : 3).sort((a,b) => b.h-a.h);
    const lv=top.length===1 ? [''] : top.length===2 ? ['Upper','Lower'] : ['Upper','Middle','Lower'];
    top.forEach((e,i) => give(e.r, lv[i] ? `${lv[i]} ${nm}` : nm, lv[i] ? ruAgree(RU_LEVEL[lv[i]],true,ru) : ru));
  }
  if (missingRu.size) console.log('rivers without a Russian name:', [...missingRu].sort().join(', '));
  // 5. the places listed by hand: in the region they lie in, then, for a region still without a name, the nearest within 45 tiles of its middle
  const ex=EXTRA[id] ?? [];
  for (const [en,ru,lat,lon] of ex) give(at(lat,lon),en,ru);
  for (let r=1;r<R;r++){
    if (fixed[r]) continue;
    let best=-1, bd=45*45;
    ex.forEach(([en,,lat,lon],i) => { if (used.has(en)) return; const p=tileXY(v,lat,lon,TW,TH); if (!p) return; const d=(p[0]-cx[r])**2+(p[1]-cy[r])**2; if (d<bd){ bd=d; best=i; } });
    if (best>=0) give(r,ex[best][0],ex[best][1]);
  }
  for (let r=1;r<R;r++) if (fixed[r]){ const { en, ru }=fixed[r]!; names[r]=en.replace(/ mountains$/,' Mountains'); RU_OUT[names[r]]=ru[0].toUpperCase()+ru.slice(1); }
  const left: string[]=[]; for (let r=1;r<R;r++) if (!fixed[r]){ const lat=v.lat0-(cy[r]+0.5)/TH*(v.lat0-v.lat1), lon=v.lon0+(cx[r]+0.5)/TW*(v.lon1-v.lon0); left.push(`${names[r]} @${lat.toFixed(1)},${lon.toFixed(1)}`); }
  console.log(`${id}: named by town ${byTown}, by land ${byLand}, then capes and rivers to ${fixed.filter(Boolean).length} of ${R-1}; left ${left.length}:\n${left.join('\n')}`);
}
const geoCache=new Map<string, Geo>();
const geoLoad=(name: string) => { let g=geoCache.get(name); if (!g){ g=JSON.parse(readFileSync(`${dir}/${name}.geojson`,'utf8')) as Geo; geoCache.set(name,g); } return g; };

const want=process.argv.slice(3);
const out='src/sim/regiondata.ts';
const old: Record<string, { grid: string; names: string; flags: string }> = {};
if (existsSync(out)){ const m=readFileSync(out,'utf8').match(/export const REGION_DATA[^=]*= (\{[\s\S]*\});/); if (m) Object.assign(old,JSON.parse(m[1])); }
for (const id of Object.keys(TARGET)) if (!want.length || want.includes(id)) old[id]=draw(id);
// the Russian names of the regions named here after their places (kept for the maps not drawn again)
const ruFile='src/i18n/ru-russia.ts';
if (Object.keys(RU_OUT).length){
  writeFileSync(ruFile,`/* ---------- the Russian names of the Russia map's regions, written by tools/regions.ts with their English ones ----------
   From Natural Earth's names of its towns and lands, and the tool's own lists of rivers and far-off places. Generated: do not edit. */
export const RU_RUSSIA: Record<string, string> = ${JSON.stringify(RU_OUT,null,0).replace(/","/g,'",\n  "')};
`);
}
writeFileSync(out,`/* ---------- the regions of the real-world maps, drawn by tools/regions.ts from Natural Earth's provinces (public domain) ----------
   Per map: grid, the region of each land tile in reading order (water skipped), as runs "region*count" (base 36, a lone
   region for a run of one); names, the regions' names (region 1 first); flags, the tile of each region's flag (base 36).
   Generated: do not edit. */
export const REGION_DATA: Record<string, { grid: string; names: string; flags: string }> = ${JSON.stringify(old)};
`);
