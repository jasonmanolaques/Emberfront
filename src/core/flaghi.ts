/* ---------- the flags at full size: 36×24 (since v138) ----------
   The 12×8 flags (core/countries.ts) stay for what is tiny: an army's standard, a boat's, a capital's, a province's pattern.
   Wherever a flag is shown big (the panels, the lists, the names on the map) it is this one: three times the detail, painted with
   true shapes (stars, crescents, discs, diagonals, emblems) each pixel taken by the colour covering most of it, so the edges stay crisp.
   A realm with no drawing of its own here (the pixel-art banners of the past and of legend) has its 12×8 flag enlarged by Scale3x,
   which rounds its steps into smooth lines instead of blocks. */
import { flagPixels, FLAG_W, FLAG_H } from './countries';

export const HI_W = 36, HI_H = 24;
type Pred = (x: number, y: number) => boolean;
type Pt = [number, number];
const SS = 4;   // samples per pixel side: a pixel is painted when at least half of its 16 samples are inside

const inPoly = (pts: Pt[], x: number, y: number) => {
  let c=false;
  for (let i=0,j=pts.length-1;i<pts.length;j=i++){ const [xi,yi]=pts[i], [xj,yj]=pts[j]; if ((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) c=!c; }
  return c;
};
const segDist = (x: number, y: number, x1: number, y1: number, x2: number, y2: number) => {
  const dx=x2-x1, dy=y2-y1, L=dx*dx+dy*dy, t=L ? Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/L)) : 0;
  return Math.hypot(x-x1-t*dx, y-y1-t*dy);
};
/** The points of a star: n points of radius R, inner radius r, the first pointing at angle rot (degrees; -90 is up). */
export const starPts = (cx: number, cy: number, R: number, r=R*0.382, n=5, rot=-90): Pt[] => {
  const out: Pt[]=[];
  for (let i=0;i<n*2;i++){ const a=(rot+i*180/n)*Math.PI/180, d=i%2 ? r : R; out.push([cx+Math.cos(a)*d, cy+Math.sin(a)*d]); }
  return out;
};
/** A heater shield's outline: straight sides for the top 55%, then curving to a point. */
export const shieldPts = (x: number, y: number, w: number, h: number): Pt[] => {
  const out: Pt[]=[[x,y],[x+w,y],[x+w,y+h*0.55]];
  for (let i=1;i<8;i++){ const t=i/8; out.push([x+w-(w/2)*Math.sin(t*Math.PI/2), y+h*0.55+h*0.45*(1-Math.cos(t*Math.PI/2))]); }
  out.push([x+w/2,y+h]);
  for (let i=7;i>=1;i--){ const t=i/8; out.push([x+(w/2)*Math.sin(t*Math.PI/2), y+h*0.55+h*0.45*(1-Math.cos(t*Math.PI/2))]); }
  out.push([x,y+h*0.55]);
  return out;
};

/** A flag being painted, 36×24. */
export class HiFlag {
  px: string[] = new Array(HI_W*HI_H).fill('#ffffff');
  /** Paints colour c on every pixel mostly inside the shape (only looking within the box given). */
  shape(c: string, inside: Pred, x0=0, y0=0, x1=HI_W, y1=HI_H){
    const X0=Math.max(0,Math.floor(x0)), Y0=Math.max(0,Math.floor(y0)), X1=Math.min(HI_W,Math.ceil(x1)), Y1=Math.min(HI_H,Math.ceil(y1));
    for (let y=Y0;y<Y1;y++) for (let x=X0;x<X1;x++){
      let n=0; for (let j=0;j<SS;j++) for (let i=0;i<SS;i++) if (inside(x+(i+0.5)/SS,y+(j+0.5)/SS)) n++;
      if (n*2>=SS*SS) this.px[y*HI_W+x]=c;
    }
    return this;
  }
  dot(c: string, x: number, y: number){ x=Math.floor(x); y=Math.floor(y); if (x>=0 && y>=0 && x<HI_W && y<HI_H) this.px[y*HI_W+x]=c; return this; }
  fill(c: string){ this.px.fill(c); return this; }
  rect(c: string, x: number, y: number, w: number, h: number){ return this.shape(c,(px,py) => px>=x && px<x+w && py>=y && py<y+h, x,y,x+w,y+h); }
  /** Horizontal stripes, top to bottom (weighted, for unequal ones). */
  h(cols: string[], w: number[]=cols.map(() => 1)){ const W=w.reduce((a,b) => a+b,0); let acc=0; cols.forEach((c,i) => { const y0=acc/W*HI_H; acc+=w[i]; this.rect(c,0,y0,HI_W,acc/W*HI_H-y0); }); return this; }
  /** Vertical stripes, hoist to fly. */
  v(cols: string[], w: number[]=cols.map(() => 1)){ const W=w.reduce((a,b) => a+b,0); let acc=0; cols.forEach((c,i) => { const x0=acc/W*HI_W; acc+=w[i]; this.rect(c,x0,0,acc/W*HI_W-x0,HI_H); }); return this; }
  disc(c: string, cx: number, cy: number, r: number){ return this.shape(c,(x,y) => (x-cx)**2+(y-cy)**2<=r*r, cx-r,cy-r,cx+r,cy+r); }
  ellipse(c: string, cx: number, cy: number, rx: number, ry: number){ return this.shape(c,(x,y) => ((x-cx)/rx)**2+((y-cy)/ry)**2<=1, cx-rx,cy-ry,cx+rx,cy+ry); }
  ring(c: string, cx: number, cy: number, r0: number, r1: number, keep: Pred=() => true){ return this.shape(c,(x,y) => { const d=Math.hypot(x-cx,y-cy); return d>=r0 && d<=r1 && keep(x,y); }, cx-r1,cy-r1,cx+r1,cy+r1); }
  poly(c: string, pts: Pt[]){ const xs=pts.map(p => p[0]), ys=pts.map(p => p[1]); return this.shape(c,(x,y) => inPoly(pts,x,y), Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)); }
  star(c: string, cx: number, cy: number, R: number, r=R*0.382, n=5, rot=-90){ return this.poly(c,starPts(cx,cy,R,r,n,rot)); }
  line(c: string, x1: number, y1: number, x2: number, y2: number, w: number){ const m=w/2+1; return this.shape(c,(x,y) => segDist(x,y,x1,y1,x2,y2)<=w/2, Math.min(x1,x2)-m,Math.min(y1,y2)-m,Math.max(x1,x2)+m,Math.max(y1,y2)+m); }
  /** A crescent: the disc (cx,cy,r) less the disc moved by (ox,oy) of radius r2. */
  crescent(c: string, cx: number, cy: number, r: number, ox: number, oy: number, r2: number){ return this.shape(c,(x,y) => (x-cx)**2+(y-cy)**2<=r*r && (x-cx-ox)**2+(y-cy-oy)**2>r2*r2, cx-r,cy-r,cx+r,cy+r); }
  /** A triangle from the hoist, reaching d in. */
  tri(c: string, d: number){ return this.poly(c,[[0,0],[d,HI_H/2],[0,HI_H]]); }
  /** A Scandinavian cross of width w (centred 12 in from the hoist), with an inner one of width wi. */
  nordic(bg: string, cross: string, inner?: string, w=4, wi=2){
    this.fill(bg); this.rect(cross,12-w/2,0,w,HI_H); this.rect(cross,0,12-w/2,HI_W,w);
    if (inner){ this.rect(inner,12-wi/2,0,wi,HI_H); this.rect(inner,0,12-wi/2,HI_W,wi); }
    return this;
  }
  /** A full cross through (cx,cy), w wide. */
  cross(c: string, w: number, cx=HI_W/2, cy=HI_H/2){ this.rect(c,cx-w/2,0,w,HI_H); return this.rect(c,0,cy-w/2,HI_W,w); }
  /** A short cross centred on (cx,cy): arms reaching a from the centre, t thick. */
  plus(c: string, cx: number, cy: number, a: number, t: number){ this.rect(c,cx-t/2,cy-a,t,a*2); return this.rect(c,cx-a,cy-t/2,a*2,t); }
  saltire(c: string, w: number){ this.line(c,0,0,HI_W,HI_H,w*1.2); return this.line(c,HI_W,0,0,HI_H,w*1.2); }
  /** A five-pointed star drawn in lines (a pentagram). */
  pentagram(c: string, cx: number, cy: number, R: number, w: number){
    const p=starPts(cx,cy,R,R,5).filter((_,i) => i%2===0);
    for (let i=0;i<5;i++){ const a=p[i], b=p[(i+2)%5]; this.line(c,a[0],a[1],b[0],b[1],w); }
    return this;
  }
  shield(c: string, x: number, y: number, w: number, h: number){ return this.poly(c,shieldPts(x,y,w,h)); }
  /** A picture in letters at (x0,y0), each letter a colour of pal (any other leaves the pixel); mirrored if asked. */
  art(pal: Record<string, string>, rows: string[], x0=0, y0=0, mirror=false){
    rows.forEach((r,y) => { for (let x=0;x<r.length;x++){ const c=pal[r[mirror ? r.length-1-x : x]]; if (c) this.dot(c,x0+x,y0+y); } });
    return this;
  }
  /** The Union Jack in the box (x0,y0,w,h): the red saltire counterchanged, as on the real one. */
  union(x0=0, y0=0, w=HI_W, h=HI_H){
    const B='#012169', Wt='#ffffff', R='#c8102e', u=h/30;
    const ws=Math.max(1.6,3*u), rs=Math.max(1,2*u), wc=Math.max(2.4,5*u), rc=Math.max(1.4,3*u);
    const L=Math.hypot(w,h), cx=x0+w/2, cy=y0+h/2, X1=x0+w, Y1=y0+h;
    const s1=(x: number, y: number) => ((x-x0)*h-(y-y0)*w)/L, s2=(x: number, y: number) => ((x-x0)*h+(y-y0)*w-w*h)/L;
    this.rect(B,x0,y0,w,h);
    this.shape(Wt,(x,y) => Math.abs(s1(x,y))<ws || Math.abs(s2(x,y))<ws, x0,y0,X1,Y1);
    this.shape(R,(x,y) => { const a=s1(x,y), b=s2(x,y);
      return (x<cx && y<cy && a>-rs && a<0) || (x>=cx && y>=cy && a>0 && a<rs) || (x>=cx && y<cy && b>-rs && b<0) || (x<cx && y>=cy && b>0 && b<rs); }, x0,y0,X1,Y1);
    this.rect(Wt,cx-wc,y0,wc*2,h); this.rect(Wt,x0,cy-wc,w,wc*2);
    this.rect(R,cx-rc,y0,rc*2,h); this.rect(R,x0,cy-rc,w,rc*2);
    return this;
  }
}

/* ---------- emblems drawn in letters, shared by several flags ---------- */
const EAGLE2 = [   // a double-headed eagle, 17×15
  '....##.....##....',
  '...###.....###...',
  '##..##.....##..##',
  '###..##...##..###',
  '####..#####..####',
  '.####.#####.####.',
  '.###############.',
  '..#############..',
  '..#############..',
  '...###########...',
  '....#########....',
  '.....#######.....',
  '....##.###.##....',
  '...##..###..##...',
  '......#####......',
];
const FLEUR = [   // a fleur-de-lis, 7×9
  '...#...',
  '..###..',
  '..###..',
  '#.###.#',
  '##.#.##',
  '.#####.',
  '#######',
  '..#.#..',
  '.##.##.',
];
const CROWN = [   // a small crown, 7×5
  '#..#..#',
  '##.#.##',
  '#######',
  '#.#.#.#',
  '#######',
];
const BETA = [   // a Byzantine fire-steel (a B), 5×7
  '####.',
  '#...#',
  '#..#.',
  '###..',
  '#..#.',
  '#...#',
  '####.',
];

const R='#d52b1e', Wh='#ffffff', K='#1a1a1a', Au='#f2c12e';

/* ---------- beasts and things drawn in shapes, shared by several flags ---------- */
const mir = (pts: Pt[], cx: number): Pt[] => pts.map(([x,y]) => [2*cx-x,y] as Pt).reverse();
/** A lion walking toward the hoist, its box from (x,y), s the scale (about 13s wide, 7s tall). */
function lion(g: HiFlag, c: string, x: number, y: number, s: number){
  g.ellipse(c,x+6.4*s,y+3.2*s,4.6*s,1.9*s).disc(c,x+2.6*s,y+2.4*s,2.1*s).disc(c,x+1.4*s,y+1.8*s,1.5*s);
  for (const lx of [2.4,3.9,8.2,9.6]) g.rect(c,x+lx*s,y+4*s,0.95*s,2.8*s);
  g.line(c,x+10.8*s,y+2.6*s,x+12.4*s,y+0.4*s,0.8*s).disc(c,x+12.5*s,y+0.4*s,0.8*s);
}
/** A single-headed eagle, wings raised, looking to the hoist, centred (cx,cy), s the scale (about 19s wide, 15s tall). */
function eagle(g: HiFlag, c: string, cx: number, cy: number, s: number){
  const wing: Pt[]=[[cx-1.4*s,cy-2*s],[cx-9.4*s,cy-7*s],[cx-8.2*s,cy-3.6*s],[cx-9.6*s,cy-2.4*s],[cx-7.6*s,cy-0.6*s],[cx-8.6*s,cy+1*s],[cx-1.8*s,cy+2.4*s]];
  g.poly(c,wing).poly(c,mir(wing,cx)).ellipse(c,cx,cy+0.6*s,2.4*s,4.2*s).disc(c,cx-0.4*s,cy-4.4*s,1.7*s);
  g.poly(c,[[cx-1.8*s,cy-4.8*s],[cx-3.6*s,cy-3.9*s],[cx-1.8*s,cy-3.4*s]]).poly(c,[[cx-2*s,cy+4*s],[cx+2*s,cy+4*s],[cx+3.2*s,cy+7.4*s],[cx-3.2*s,cy+7.4*s]]);
  g.line(c,cx-1.4*s,cy+3.6*s,cx-3*s,cy+5.6*s,0.8*s).line(c,cx+1.4*s,cy+3.6*s,cx+3*s,cy+5.6*s,0.8*s);
}
/** A dragon or wyvern, wings spread, head up, centred (cx,cy), s the scale. */
function dragon(g: HiFlag, c: string, cx: number, cy: number, s: number){
  const wing: Pt[]=[[cx-0.5*s,cy-1*s],[cx-11*s,cy-8*s],[cx-9*s,cy-4*s],[cx-12.4*s,cy-3*s],[cx-8.6*s,cy-0.4*s],[cx-11*s,cy+1.4*s],[cx-6*s,cy+2*s],[cx-1*s,cy+2*s]];
  g.poly(c,wing).poly(c,mir(wing,cx)).ellipse(c,cx,cy+1.4*s,2.6*s,4*s).line(c,cx,cy,cx+0.6*s,cy-5.6*s,1.8*s).ellipse(c,cx+1.2*s,cy-6.4*s,2*s,1.2*s);
  g.line(c,cx-0.4*s,cy-7*s,cx-1.6*s,cy-8.6*s,0.6*s).line(c,cx+0.6*s,cy+5*s,cx+4*s,cy+8*s,1.4*s).line(c,cx+4*s,cy+8*s,cx+8*s,cy+7*s,1*s).poly(c,[[cx+8*s,cy+5.8*s],[cx+10*s,cy+7*s],[cx+8*s,cy+8.2*s]]);
}
/** A flame: a disc at the bottom drawn up to a point, leaning by `lean` at the tip. */
function flame(g: HiFlag, c: string, cx: number, base: number, w: number, h: number, lean=0){
  const r=w/2, cy=base-r, top=base-h;
  g.shape(c,(x,y) => { if (y>=cy) return (x-cx)**2+(y-cy)**2<=r*r; if (y<top) return false; const t=(y-top)/(cy-top); return Math.abs(x-cx-lean*(1-t))<=r*Math.pow(t,1.25); }, cx-r-Math.abs(lean),top,cx+r+Math.abs(lean),base);
}
/** A castle: three towers with battlements and a gate, its box (x,y,w,h). */
function castle(g: HiFlag, c: string, gate: string, x: number, y: number, w: number, h: number){
  const tw=w/3.4;
  g.rect(c,x,y+h*0.35,w,h*0.65);
  for (const tx of [x, x+w/2-tw/2, x+w-tw]){ const ty=tx===x+w/2-tw/2 ? y : y+h*0.15; g.rect(c,tx,ty+h*0.08,tw,h); for (let k=0;k<3;k+=2) g.rect(c,tx+k*tw/3,ty,tw/3,h*0.1); }
  g.rect(gate,x+w/2-w*0.1,y+h*0.68,w*0.2,h*0.32);
}

/** The drawings, by realm code. */
const HI: Record<string, (g: HiFlag) => void> = {
  // the Balkans, Anatolia and their neighbours
  TR: g => { g.fill('#e30a17').crescent(Wh,12.5,12,6,1.6,0,4.8).star(Wh,20.4,12,3.6,1.5,5,180); },
  GR: g => { for (let i=0;i<9;i++) g.rect(i%2 ? Wh : '#0d5eaf',0,i*24/9,HI_W,24/9); g.rect('#0d5eaf',0,0,13.33,13.33); g.rect(Wh,5.33,0,2.67,13.33); g.rect(Wh,0,5.33,13.33,2.67); },
  BG: g => { g.h([Wh,'#00966e','#d62612']); },
  RS: g => { g.h(['#c6363c','#0c4076',Wh]);
    g.shield('#e6b422',8.6,6.6,8.8,10.6).shield('#c6363c',9.4,7.4,7.2,9); g.plus(Wh,13,11.4,3.2,1.4); g.art({ '#':'#e6b422' },CROWN,9.5,2.2); },
  RO: g => { g.v(['#002b7f','#fcd116','#ce1126']); },
  HU: g => { g.h(['#ce2939',Wh,'#477050']); },
  HR: g => { g.h(['#ff0000',Wh,'#171796']);
    const sp=shieldPts(13,7,10,12); g.shape(Wh,(x,y) => inPoly(sp,x,y),12,7,24,19);
    g.shape('#ff0000',(x,y) => inPoly(sp,x,y) && ((Math.floor((x-13)/2)+Math.floor((y-7)/2))%2===0),12,7,24,19);
    for (let i=0;i<5;i++) g.rect(i%2 ? '#2d8fd6' : '#171796',13+i*2,4,2,3).dot(i%2 ? '#2d8fd6' : '#171796',13+i*2+0.5,3); },
  SI: g => { g.h([Wh,'#005ce5','#ed1c24']);
    g.shield('#ed1c24',6.4,3,7.6,10).shield('#005ce5',7.2,3.8,6,8.5);
    g.poly(Wh,[[7.4,10.6],[9.4,7],[10.2,8.2],[11,6.6],[13,10.6]]); g.line('#005ce5',7.6,10.3,12.8,10.3,0.7);
    g.dot('#fcd116',8.5,4.2).dot('#fcd116',11.5,4.2).dot('#fcd116',10,5); },
  BA: g => { g.fill('#002395').poly('#fecb00',[[9,0],[27,0],[27,24]]);
    for (let k=0;k<7;k++){ const y=1.6+k*3.5; g.star(Wh,9+(y/24)*18-3.6,y,1.5,0.6); } },
  ME: g => { g.fill('#d4af37').rect('#c40308',1.5,1.5,33,21).art({ e:'#d4af37' },EAGLE2.map(r => r.replace(/#/g,'e')),9.5,4.5); g.ellipse('#1d5aa8',18,13,1.6,2); },
  AL: g => { g.fill('#e41e20').art({ k:K },EAGLE2.map(r => r.replace(/#/g,'k')),9.5,4.5); },
  MK: g => { g.fill('#d20000');
    for (const [x,y] of [[0,0],[36,0],[0,24],[36,24],[18,0],[18,24],[0,12],[36,12]] as Pt[]){ const a=Math.atan2(y-12,x-18), px=-Math.sin(a), py=Math.cos(a), b=x===18||y===12 ? 2.4 : 3;
      g.poly('#ffe600',[[18,12],[x+px*b,y+py*b],[x-px*b,y-py*b]]); }
    g.disc('#d20000',18,12,4.2).disc('#ffe600',18,12,3.4); },
  XK: g => { g.fill('#244aa5').poly('#d0a650',[[12,10.5],[14.5,8],[18,7.5],[21.5,8.5],[24,10.5],[23,14],[20.5,17.5],[17,17],[14.5,15],[12.5,13.5]]);
    for (let k=0;k<6;k++){ const a=(-150+k*24)*Math.PI/180; g.star(Wh,18+Math.cos(a)*10.5,10+Math.sin(a)*7,1.3,0.55); } },
  MD: g => { g.v(['#0046ae','#ffd200','#cc092f']);
    g.poly('#8a5a2b',[[18,6],[16,8],[13,7],[14,11],[16,12],[16,16],[20,16],[20,12],[22,11],[23,7],[20,8]]); g.shield('#cc092f',16.4,10,3.2,4.4); g.rect('#0046ae',16.4,12.2,3.2,1); },
  AT: g => { g.h(['#ed2939',Wh,'#ed2939']); },
  SK: g => { g.h([Wh,'#0b4ea2','#ee1c25']);
    g.shield(Wh,7.4,5,9.2,13).shield('#ee1c25',8.2,5.8,7.6,11.4);
    const sp=shieldPts(8.2,5.8,7.6,11.4); g.shape('#0b4ea2',(x,y) => inPoly(sp,x,y) && (Math.hypot(x-9.6,y-16.6)<2 || Math.hypot(x-14.4,y-16.6)<2 || Math.hypot(x-12,y-15.4)<2.1),7,12,17,18);
    g.rect(Wh,11.3,7,1.4,8).rect(Wh,9.6,8.6,4.8,1.2).rect(Wh,9,11,6,1.3); },
  IT: g => { g.v(['#009246',Wh,'#ce2b37']); },
  GE: g => { g.fill(Wh).cross('#ff0000',4);
    for (const [x,y] of [[7.5,5],[28.5,5],[7.5,19],[28.5,19]] as Pt[]) g.plus('#ff0000',x,y,2.4,1.4); },
  AM: g => { g.h(['#d90012','#0033a0','#f2a800']); },
  SY: g => { g.h(['#ce1126',Wh,K]).star('#007a3d',12.5,12.2,3.4).star('#007a3d',23.5,12.2,3.4); },
  LB: g => { g.h(['#ed1c24',Wh,'#ed1c24'],[1,2,1]);
    g.poly('#00a651',[[18,5.6],[14.4,9.6],[21.6,9.6]]).poly('#00a651',[[18,7.6],[12.6,12.6],[23.4,12.6]]).poly('#00a651',[[18,10],[11,16],[25,16]]).rect('#00a651',17.2,15.6,1.6,2.4); },
  CY: g => { g.fill(Wh).poly('#d57800',[[8.5,10],[12,8.6],[16,8.2],[20,7],[24.5,5.6],[27.5,4.6],[25.4,7],[23.6,9.6],[21,11.6],[17,12.4],[13,12],[9.6,11.4]]);
    for (let i=0;i<4;i++){ g.ellipse('#4e5b31',12.4+i*1.4,15+i*0.6,0.9,0.5); g.ellipse('#4e5b31',23.6-i*1.4,15+i*0.6,0.9,0.5); } },
  IQ: g => { g.h(['#ce1126',Wh,K]).art({ g:'#007a3d' },['g..g.ggg.g.g..g','g.gg.g.g.g.gg.g','ggggggg.ggggggg'],11,10); },
  UA: g => { g.h(['#0057b7','#ffd700']); },
  AZ: g => { g.h(['#0092bc','#e4002b','#00af66']).crescent(Wh,16.6,12,3.4,0.9,0,2.8).star(Wh,20.8,12,2.2,1,8); },
  // the rest of Europe
  PT: g => { g.v(['#006600','#ff0000'],[2,3]); g.ring('#ffe900',14.4,12,3.6,5); g.line('#ffe900',9.8,10,19,14,0.9); g.line('#ffe900',9.8,14,19,10,0.9);
    g.shield('#ff0000',12.2,8.8,4.4,6).shield(Wh,12.9,9.6,3,4.2); for (const [x,y] of [[14.4,10.4],[13.6,11.6],[15.2,11.6],[14.4,12.8]] as Pt[]) g.dot('#003399',x,y); },
  ES: g => { g.h(['#aa151b','#f1bf00','#aa151b'],[1,2,1]);
    const sp=shieldPts(9.8,8.4,6.4,8), mx=13, my=11.6;
    g.shape('#aa151b',(x,y) => inPoly(sp,x,y),9,8,17,17); g.shape('#e8e8e8',(x,y) => inPoly(sp,x,y) && x>=mx && y<my,9,8,17,17);
    g.shape('#f1bf00',(x,y) => inPoly(sp,x,y) && x<mx && y>=my && Math.floor(x*1.4)%2===0,9,8,17,17);
    g.dot('#f1bf00',11,9.6).dot('#7a2e8e',14.4,9.6).art({ '#':'#c8a020' },CROWN,9.6,4.4);
    g.rect('#d9d9d9',7,8.6,1.4,7.4).rect('#d9d9d9',17.6,8.6,1.4,7.4).rect('#aa151b',7,11,1.4,0.9).rect('#aa151b',17.6,11,1.4,0.9); },
  FR: g => { g.v(['#002395',Wh,'#ed2939']); },
  GB: g => { g.union(); },
  IE: g => { g.v(['#169b62',Wh,'#ff883e']); },
  BE: g => { g.v([K,'#fae042','#ed2939']); },
  NL: g => { g.h(['#ae1c28',Wh,'#21468b']); },
  LU: g => { g.h(['#ed2939',Wh,'#00a1de']); },
  DE: g => { g.h([K,'#dd0000','#ffce00']); },
  DK: g => { g.nordic('#c8102e',Wh); },
  NO: g => { g.nordic('#ba0c2f',Wh,'#00205b',6,3); },
  SE: g => { g.nordic('#006aa7','#fecc00',undefined,4.4); },
  FI: g => { g.nordic(Wh,'#003580',undefined,6); },
  IS: g => { g.nordic('#02529c',Wh,'#dc1e35',6,3); },
  EE: g => { g.h(['#0072ce',K,Wh]); },
  LV: g => { g.h(['#9e3039',Wh,'#9e3039'],[2,1,2]); },
  LT: g => { g.h(['#fdb913','#006a44','#c1272d']); },
  PL: g => { g.h([Wh,'#dc143c']); },
  CZ: g => { g.h([Wh,'#d7141a']).tri('#11457e',18); },
  CH: g => { g.fill('#d52b1e').plus(Wh,18,12,7.4,4.6); },
  BY: g => { g.h(['#c8313e','#4aa657'],[2,1]); g.rect(Wh,0,0,4.5,HI_H);
    for (let y=0;y<24;y+=6) g.poly('#c8313e',[[2.25,y+0.6],[3.9,y+3],[2.25,y+5.4],[0.6,y+3]]).dot(Wh,2.25,y+3); },
  RU: g => { g.h([Wh,'#0039a6','#d52b1e']); },
  DZ: g => { g.v(['#006233',Wh]).crescent('#d21034',18.6,12,6,1.6,0,4.8).star('#d21034',21.4,12,2.6,1.05,5,180); },
  TN: g => { g.fill('#e70013').disc(Wh,18,12,7).crescent('#e70013',16.8,12,5,1.5,0,4).star('#e70013',20,12,3,1.25,5,180); },
  MA: g => { g.fill('#c1272d').pentagram('#006233',18,12.6,6.4,1.2); },
  MT: g => { g.v([Wh,'#cf142b']); g.plus('#cf142b',5,5,3.4,2.2).plus('#a7a7a7',5,5,3,1.5); },
  AD: g => { g.v(['#10069f','#fedf00','#d50032'],[1,1.2,1]);
    const sp=shieldPts(15,7.6,6,7.6); g.shape('#c7a35a',(x,y) => inPoly(sp,x,y),14,7,22,16);
    g.shape('#d50032',(x,y) => inPoly(sp,x,y) && ((x<18) !== (y<11.2)),14,7,22,16); g.rect('#c7a35a',17.6,7.6,0.8,7); },
  MC: g => { g.h(['#ce1126',Wh]); },
  LI: g => { g.h(['#002b7f','#ce1126']).art({ '#':'#ffd83d' },CROWN,5.5,3.5); },
  SM: g => { g.h([Wh,'#5eb6e4']).shield('#c8a020',14.6,6.4,6.8,10).shield('#5eb6e4',15.4,7.2,5.2,8.2);
    for (const x of [16,17.6,19.2]) g.rect(Wh,x,9.4,1,3.2).rect(Wh,x,8.6,1,0.6); g.art({ '#':'#c8a020' },CROWN,14.5,3); },
  VA: g => { g.v(['#ffe000',Wh]);
    g.line('#c9a227',21.5,7,30,18,1.4).line('#a7a7a7',30,7,21.5,18,1.4); g.rect('#c9a227',29,16.6,2.4,1.4).rect('#a7a7a7',20.4,16.6,2.4,1.4);
    g.ellipse('#e8e0c8',25.75,5,2,2.2).rect('#c9a227',23.8,4.2,3.9,0.7).rect('#c9a227',23.8,5.8,3.9,0.7); },
  LY: g => { g.h(['#e70013',K,'#239e46'],[1,2,1]).crescent(Wh,16.8,12,4,1.2,0,3.3).star(Wh,20.4,12,1.9,0.8,5,180); },
  IL: g => { g.fill(Wh).rect('#0038b8',0,2.2,HI_W,2.6).rect('#0038b8',0,19.2,HI_W,2.6);
    const up=starPts(18,12,5,5,3,-90), dn=starPts(18,12,5,5,3,90);
    for (const p of [up,dn]) for (let i=0;i<p.length;i+=2){ const a=p[i], b=p[(i+2)%p.length]; g.line('#0038b8',a[0],a[1],b[0],b[1],1.1); } },
  PS: g => { g.h([K,Wh,'#149954']).tri('#e4312b',13); },
  JO: g => { g.h([K,Wh,'#007a3d']).tri('#ce1126',18).star(Wh,6.4,12,1.9,0.85,7); },
  KW: g => { g.h(['#007a3d',Wh,'#ce1126']).poly(K,[[0,0],[9,8],[9,16],[0,24]]); },
  TM: g => { g.fill('#00843d').rect('#d22630',3.5,0,8,HI_H);
    for (let k=0;k<5;k++){ const y=2.4+k*4.8; g.poly('#f2a900',[[7.5,y-1.8],[9.6,y],[7.5,y+1.8],[5.4,y]]).dot(Wh,7.5,y); }
    g.crescent(Wh,16.4,6,3.4,1.3,0,2.8); for (const [x,y] of [[20,3.4],[22.4,3.4],[19.6,6],[22,6],[20.8,8.6]] as Pt[]) g.dot(Wh,x,y); },
  UZ: g => { g.h(['#0099b5','#ce1126',Wh,'#ce1126','#1eb53a'],[9.5,1,9,1,9.5]).crescent(Wh,5.4,4.2,2.8,1.1,0,2.3);
    for (const [y,xs] of [[1.6,[13,15.5,18]],[4,[10.5,13,15.5,18]],[6.4,[8,10.5,13,15.5,18]]] as [number,number[]][]) for (const x of xs) g.dot(Wh,x,y); },
  TJ: g => { g.h(['#cc0000',Wh,'#006600'],[2,3,2]).art({ '#':'#f8c300' },CROWN,14.5,11);
    for (let k=0;k<7;k++){ const a=(-162+k*24)*Math.PI/180; g.dot('#f8c300',18+Math.cos(a)*5.4,13.2+Math.sin(a)*5); } },
  KG: g => { g.fill('#e8112d').star('#ffef00',18,12,7.6,4.6,12).disc('#ffef00',18,12,4.8).disc('#e8112d',18,12,3.5);
    const ins=(x: number, y: number) => Math.hypot(x-18,y-12)<3.5;
    for (const d of [-1.4,1.4]){ g.shape('#ffef00',(x,y) => ins(x,y) && Math.abs(x-18-d)<0.45,14,8,22,16); g.shape('#ffef00',(x,y) => ins(x,y) && Math.abs(y-12-d)<0.45,14,8,22,16); } },
  // the world
  US: g => { for (let i=0;i<13;i++) g.rect(i%2 ? Wh : '#b22234',0,i*24/13,HI_W,24/13); g.rect('#3c3b6e',0,0,14.4,7*24/13);
    for (let y=1;y<12;y+=2) for (let x=1+((y>>1)&1);x<14;x+=2) g.dot(Wh,x,y); },
  CA: g => { g.v(['#d52b1e',Wh,'#d52b1e'],[1,2,1]);
    const L: Pt[]=[[0,-1],[0.18,-0.62],[0.38,-0.72],[0.32,-0.2],[0.62,-0.45],[0.7,-0.3],[0.95,-0.35],[0.82,0],[0.9,0.08],[0.5,0.42],[0.58,0.58],[0.08,0.52],[0.08,1],[-0.08,1],[-0.08,0.52],[-0.58,0.58],[-0.5,0.42],[-0.9,0.08],[-0.82,0],[-0.95,-0.35],[-0.7,-0.3],[-0.62,-0.45],[-0.32,-0.2],[-0.38,-0.72],[-0.18,-0.62]];
    g.poly('#d52b1e',L.map(([x,y]) => [18+x*7.4,11.6+y*7.4] as Pt)); },
  MX: g => { g.v(['#006847',Wh,'#ce1126']).ring('#006847',18,12,4.2,5.2,(x,y) => y>12.5);
    g.art({ b:'#8c5a2b', g:'#4a7a2a' },['...bb....','..bbbb..b','b.bbbb.bb','bbbbbbbb.','.bbbbbb..','..bbbb...','..b..b...','.ggggggg.'],13.5,7.5); },
  BR: g => { g.fill('#009c3b').poly('#ffdf00',[[2.8,12],[18,2.2],[33.2,12],[18,21.8]]).disc('#002776',18,12,6);
    g.shape(Wh,(x,y) => Math.hypot(x-18,y-12)<6 && Math.abs(Math.hypot(x-22,y-36)-25.3)<0.75,11,5,25,19);
    for (const [x,y] of [[15,15],[17,16.4],[20,15.4],[19,17.6],[21.6,14]] as Pt[]) g.dot(Wh,x,y); },
  AR: g => { g.h(['#74acdf',Wh,'#74acdf']).star('#f6b40e',18,12,4.4,2.6,16).disc('#f6b40e',18,12,2.4).dot('#a0701a',17.3,11.6).dot('#a0701a',18.7,11.6); },
  CO: g => { g.h(['#fcd116','#003893','#ce1126'],[2,1,1]); },
  PE: g => { g.v(['#d91023',Wh,'#d91023']); },
  CL: g => { g.h([Wh,'#d52b1e']).rect('#0039a6',0,0,12,12).star(Wh,6,6,3.2); },
  VE: g => { g.h(['#ffcc00','#00247d','#cf142b']); for (let k=0;k<8;k++){ const a=(200+k*20)*Math.PI/180; g.star(Wh,18+Math.cos(a)*7,15.4+Math.sin(a)*6,0.95,0.45); } },
  CU: g => { for (let i=0;i<5;i++) g.rect(i%2 ? Wh : '#002a8f',0,i*4.8,HI_W,4.8); g.tri('#cf142b',19).star(Wh,6.6,12,3); },
  NG: g => { g.v(['#008751',Wh,'#008751']); },
  ET: g => { g.h(['#078930','#fcdd09','#da121a']).disc('#0f47af',18,12,5.6).pentagram('#fcdd09',18,12.3,4,0.8);
    for (let k=0;k<5;k++){ const a=(-54+k*72)*Math.PI/180; g.line('#fcdd09',18+Math.cos(a)*1.8,12.3+Math.sin(a)*1.8,18+Math.cos(a)*4.6,12.3+Math.sin(a)*4.6,0.6); } },
  ZA: g => { g.h(['#e03c31','#001489']);
    g.line(Wh,0,0,13.5,12,7.6).line(Wh,0,24,13.5,12,7.6).rect(Wh,13.5,8.2,22.5,7.6);
    g.line('#007749',0,0,13.5,12,4.6).line('#007749',0,24,13.5,12,4.6).rect('#007749',13.5,9.7,22.5,4.6);
    g.poly('#ffb612',[[0,2.2],[11.2,12],[0,21.8]]).poly(K,[[0,4.4],[8.6,12],[0,19.6]]); },
  KE: g => { g.h([K,Wh,'#bb0000',Wh,'#006600'],[6,1,6,1,6]);
    g.line(Wh,12.5,2.6,23.5,21.4,0.9).line(Wh,23.5,2.6,12.5,21.4,0.9);
    g.ellipse(K,18,12,3.8,8.4).ellipse('#bb0000',18,12,2.4,8.4).ellipse(Wh,18,12,0.6,2).dot(Wh,18,7).dot(Wh,18,16.6); },
  CD: g => { g.fill('#007fff').line('#f7d618',-1,25,37,-1,8).line('#ce1021',-1,25,37,-1,5).star('#f7d618',6.4,5.4,3.6); },
  EG: g => { g.h(['#ce1126',Wh,K]).art({ '#':'#c09300' },['...#...','..###..','#.###.#','#######','.#####.','..###..','..#.#..','.#####.'],14.5,8); },
  SA: g => { g.fill('#006c35').art({ w:Wh },['#..#.##.#..#..#.##.#.#','#.##.#..##.#.##.#..###','###########.##########'].map(r => r.replace(/#/g,'w')),7,6);
    g.rect(Wh,8.6,15.2,18.6,1.3).rect(Wh,25.6,13.8,1.2,4.2).poly(Wh,[[8.6,15.2],[6.6,15.8],[8.6,16.5]]); },
  IR: g => { g.h(['#239f40',Wh,'#da0000']);
    for (let x=0.5;x<HI_W;x+=3){ g.rect('#239f40',x,8,2,0.8); g.rect('#da0000',x,15.2,2,0.8); }
    g.crescent('#da0000',17,12,3,0.9,0,2.4).crescent('#da0000',19,12,3,-0.9,0,2.4).rect('#da0000',17.5,9,1,6); },
  PK: g => { g.v([Wh,'#01411c'],[1,3]).crescent(Wh,22.4,12.4,6.4,1.7,-1.4,5.3).star(Wh,25.4,9,2.4,1,5,-60); },
  IN: g => { g.h(['#ff9933',Wh,'#138808']).ring('#000080',18,12,2.9,3.7).disc('#000080',18,12,0.8);
    for (let k=0;k<12;k++){ const a=k*Math.PI/6; g.line('#000080',18,12,18+Math.cos(a)*3.2,12+Math.sin(a)*3.2,0.55); } },
  CN: g => { g.fill('#de2910').star('#ffde00',6,6,3.6);
    for (const [x,y] of [[12,2.4],[14.4,4.8],[14.4,8.4],[12,10.8]] as Pt[]) g.star('#ffde00',x,y,1.7,0.7,5,Math.atan2(6-y,6-x)*180/Math.PI); },
  MN: g => { g.v(['#c4272f','#015197','#c4272f']); const Y='#f9cf02', c=6;
    g.poly(Y,[[c,1.4],[c+1.2,3.6],[c-1.2,3.6]]).disc(Y,c,5.6,1.4).crescent(Y,c,8.2,1.6,0,-0.9,1.4);
    g.poly(Y,[[c-2,10.2],[c+2,10.2],[c,11.6]]).rect(Y,c-2,12.2,4,0.8).disc(Y,c,15,1.7).rect(Y,c-2,17.6,4,0.8).poly(Y,[[c-2,19.8],[c+2,19.8],[c,18.4]]);
    g.rect(Y,c-3.6,10.2,1,10).rect(Y,c+2.6,10.2,1,10); g.shape('#c4272f',(x,y) => Math.hypot(x-c,y-15)<1.7 && (x<c ? Math.hypot(x-c,y-14.15)>0.85 : Math.hypot(x-c,y-15.85)<0.85),c-2,13,c+2,17); },
  JP: g => { g.fill(Wh).disc('#bc002d',18,12,7.2); },
  KR: g => { g.fill(Wh); const a=Math.atan2(24,36), ca=Math.cos(a), sa=Math.sin(a);
    const uv=(x: number, y: number) => [(x-18)*ca+(y-12)*sa, -(x-18)*sa+(y-12)*ca];
    g.shape('#0047a0',(x,y) => Math.hypot(x-18,y-12)<=6,11,5,25,19);
    g.shape('#cd2e3a',(x,y) => { if (Math.hypot(x-18,y-12)>6) return false; const [u,v]=uv(x,y); if ((u-3)**2+v*v<9) return false; return (u+3)**2+v*v<9 || v<0; },11,5,25,19);
    const tri=(dx: number, dy: number, lines: boolean[]) => { const L=Math.hypot(dx,dy), ux=dx/L, uy=dy/L, px=-uy, py=ux, cx=18+ux*11.8, cy=12+uy*11.8;
      lines.forEach((solid,i) => { const ox=cx+ux*(i-1)*2.1, oy=cy+uy*(i-1)*2.1;
        if (solid) g.line(K,ox-px*2.8,oy-py*2.8,ox+px*2.8,oy+py*2.8,1);
        else { g.line(K,ox-px*2.8,oy-py*2.8,ox-px*0.7,oy-py*0.7,1); g.line(K,ox+px*0.7,oy+py*0.7,ox+px*2.8,oy+py*2.8,1); } }); };
    tri(-36,-24,[true,true,true]); tri(36,24,[false,false,false]); tri(36,-24,[false,true,false]); tri(-36,24,[true,false,true]); },
  ID: g => { g.h(['#ce1126',Wh]); },
  PH: g => { g.h(['#0038a8','#ce1126']).tri(Wh,19).star('#fcd116',6.4,12,3.4,1.6,8).disc('#fcd116',6.4,12,1.6);
    for (const [x,y] of [[1.8,2.6],[1.8,21.4],[15.6,12]] as Pt[]) g.star('#fcd116',x,y,1.2,0.5); },
  VN: g => { g.fill('#da251d').star('#ffff00',18,12.6,7); },
  TH: g => { g.h(['#a51931',Wh,'#2d2a4a',Wh,'#a51931'],[1,1,2,1,1]); },
  KZ: g => { g.fill('#00afca').star('#fec50c',19,9.6,5.6,4.2,28).disc('#fec50c',19,9.6,3.6);
    g.poly('#fec50c',[[19,15.2],[12.4,13.6],[14.6,16],[17,16.6],[19,18],[21,16.6],[23.4,16],[25.6,13.6]]);
    for (let y=0;y<24;y+=4) g.poly('#fec50c',[[2.4,y+0.4],[3.8,y+2],[2.4,y+3.6],[1,y+2]]).dot('#00afca',2.4,y+2); },
  AU: g => { g.fill('#012169').union(0,0,18,12).star(Wh,9,18,3.4,1.5,7);
    for (const [x,y,r] of [[27,20,2.1],[21.6,10.4,1.9],[27,3.8,1.8],[31.6,9.2,1.8]] as number[][]) g.star(Wh,x,y,r,r*0.45,7); g.star(Wh,29,13.4,1.1,0.45); },
  AF: g => { g.v([K,'#be0000','#009900']).ring(Wh,18,12,4,5,(x,y) => y>10.5).rect(Wh,16.2,10.6,3.6,3.4).disc(Wh,18,10.4,1.6).rect('#be0000',17.5,12,1,2); },
  MM: g => { g.h(['#fecb00','#34b233','#ea2839']).star(Wh,18,12.8,8.6); },
  NZ: g => { g.fill('#012169').union(0,0,18,12);
    for (const [x,y,r] of [[27.6,19.6,2.1],[24.4,11.6,1.8],[30.8,10.2,1.7],[27.6,5,1.6]] as number[][]){ g.star(Wh,x,y,r+0.7); g.star('#c8102e',x,y,r); } },
  SD: g => { g.h(['#d21034',Wh,K]).tri('#007229',13); },
  AO: g => { g.h(['#cc092f',K]).ring('#ffcb00',17,12.4,3.6,5,(x,y) => !(x>17 && y<12.4));
    g.line('#ffcb00',13.4,16.6,23.4,7.4,1.4).star('#ffcb00',21.2,7.2,1.8,0.75); },
  ML: g => { g.v(['#14b53a','#fcd116','#ce1126']); },
  BO: g => { g.h(['#d52b1e','#f9e300','#007934']); },
  // kingdoms of the past that are shapes, not pictures
  BYZ: g => { g.fill('#a4122c').cross(Au,4);
    g.art({ '#':Au },BETA,4,2.5,true).art({ '#':Au },BETA,27,2.5).art({ '#':Au },BETA,4,14.5,true).art({ '#':Au },BETA,27,14.5); },
  HRE: g => { g.fill('#f6c900').art({ k:'#161616' },EAGLE2.map(r => r.replace(/#/g,'k')),9.5,4.5);
    g.dot('#c8102e',13,5).dot('#c8102e',22,5).dot('#c8102e',15,18).dot('#c8102e',20,18); },
  GEN: g => { g.fill(Wh).cross('#ce1126',4.4); },
  ARA: g => { for (let i=0;i<9;i++) g.rect(i%2 ? '#da121a' : '#fcdd09',0,i*24/9,HI_W,24/9); },
  TEU: g => { g.fill('#f4f1e8'); const k='#161616';
    g.poly(k,[[16.6,12],[14.6,2.4],[21.4,2.4],[19.4,12]]).poly(k,[[16.6,12],[14.6,21.6],[21.4,21.6],[19.4,12]]);
    g.poly(k,[[18,10.6],[7,7.8],[7,16.2],[18,13.4]]).poly(k,[[18,10.6],[29,7.8],[29,16.2],[18,13.4]]); },
  HOS: g => { g.fill('#c8102e').cross(Wh,4.4); },
  OTT: g => { g.fill('#b5121b').crescent(Wh,13,12,6,1.8,0,4.9).star(Wh,21,12,3,1.2,5,180); },
  FRA: g => { g.fill('#1c3d99'); for (const [x,y] of [[6,3],[23,3],[14.5,13]] as Pt[]) g.art({ '#':Au },FLEUR,x,y); },
  SCO: g => { g.fill('#005eb8').saltire(Wh,4.4); },
  BUR: g => { g.fill(Wh).saltire('#c8102e',2.4);
    for (let t=0.12;t<0.95;t+=0.19){ g.disc('#c8102e',t*36,t*24,1.3); g.disc('#c8102e',36-t*36,t*24,1.3); } },
  KAL: g => { g.nordic('#fecb00','#c8102e',undefined,5); },
  JER: g => { g.fill(Wh); const y='#e8b923';
    g.rect(y,16.5,4,3,16).rect(y,10,10.5,16,3).rect(y,14.5,4,7,1.6).rect(y,14.5,18.4,7,1.6).rect(y,10,8.5,1.6,7).rect(y,24.4,8.5,1.6,7);
    for (const [x,yy] of [[5,5],[31,5],[5,19],[31,19]] as Pt[]) g.plus(y,x,yy,2.4,1.4); },
  MAC: g => { g.fill('#c8102e').star(Au,18,12,10.4,4.2,8).star(Au,18,12,7.6,4.2,8,-67.5).disc(Au,18,12,3.4).disc('#c8102e',18,12,1.2).disc(Au,18,12,0.6); },
  USR: g => { g.fill('#cc0000'); const y='#ffd700';
    g.ring(y,8,9.4,2.8,3.9,(x,yy) => !(x>8 && yy<9.4)); g.line(y,4.6,13.6,6.4,11.8,1.3);
    g.line(y,5.4,13.2,11,7.6,1.2).line(y,9.6,6,12.2,8.6,1.6); g.pentagram(y,8.6,2.4,1.9,0.6); },
  YUG: g => { g.h(['#0c4076',Wh,'#de0000']).star(Au,18,12.4,7.4).star('#de0000',18,12.4,6); },
  AUH: g => { g.h(['#c8102e',Wh,'#c8102e']).rect('#477050',18,16,18,8); },
  VEN: g => { g.fill('#a3142a'); lion(g,Au,10,9,1.25); g.poly(Au,[[20,10.6],[23,3],[24.6,5.6],[26.6,3.6],[26.4,7],[24,11]]); g.disc('#fff3b0',12.6,10.2,1.3); for (let x=0;x<36;x+=4) g.poly(Au,[[x,24],[x+2,21],[x+4,24]]); },
  CAS: g => { const p='#7b2d8e', r='#c60b1e';
    g.rect(r,0,0,18,12).rect(Wh,18,0,18,12).rect(Wh,0,12,18,12).rect(r,18,12,18,12);
    castle(g,Au,'#1c3d99',3.5,2.2,11,8.4); castle(g,Au,'#1c3d99',21.5,14.2,11,8.4); lion(g,p,21,3,1); lion(g,p,3,15,1); },
  MGL: g => { g.fill('#2f6fb8'); const Y=Au, c=18;
    flame(g,Y,c,7,4,5.4); g.disc(Y,c,9.6,1.8).crescent(Y,c,12.6,2.2,0,-1.2,1.9);
    g.poly(Y,[[c-3,14.6],[c+3,14.6],[c,16.6]]).rect(Y,c-3,17.2,6,1).rect(Y,c-3,20.6,6,1).rect(Y,c-5,14.6,1.2,7).rect(Y,c+3.8,14.6,1.2,7); },
  ENG: g => { g.fill('#cf142b'); for (const y of [1.6,9.1,16.6]) lion(g,Au,10,y,0.95); },
  PRU: g => { g.fill(Wh).rect('#161616',0,0,HI_W,2.4).rect('#161616',0,21.6,HI_W,2.4); eagle(g,'#161616',18,11.4,1.05); g.dot(Au,15.6,6.6); },
  WES: g => { g.fill('#b8261d'); dragon(g,Au,17,11.6,1.1); },
  ROM: g => { g.fill('#8e1b1b'); eagle(g,Au,18,9.8,1.08); g.rect(Au,10,18.6,16,1.2); for (let x=1;x<36;x+=3) g.dot(Au,x,22.4); },
  QIN: g => { g.fill('#f5c400'); const b='#1d4f9c';
    for (let t=0;t<1;t+=0.01){ const x=8+t*22, y=13+Math.sin(t*Math.PI*2.4)*4.2; g.disc(b,x,y,1.9-t*1.1); }
    g.ellipse(b,7.6,12.4,2.8,2).line(b,6,10.8,4,8.4,0.7).line(b,7.4,10.6,6.6,7.8,0.7).disc('#f5c400',7,11.8,0.6);
    g.disc('#d0201c',4.6,5,2.2); for (const [x,y] of [[12,10],[18,17.6],[25,9.6]] as Pt[]) g.line(b,x,y,x+1.6,y+2.6,0.7); },
  // kingdoms of legend
  ASH: g => { g.fill('#1f4d2b'); const s='#d8dde2';
    g.ellipse(s,18,9.6,8,4.4).ellipse(s,18,6.4,5.6,3.4).ellipse(s,18,3.8,3,2).rect(s,16.8,12,2.4,8).poly(s,[[12.4,21.4],[16.8,17.6],[19.2,17.6],[23.6,21.4]]);
    g.ellipse('#1f4d2b',14,10.6,1.2,0.6).ellipse('#1f4d2b',22,10.6,1.2,0.6).ellipse('#1f4d2b',18,7.6,1.2,0.6); },
  DRG: g => { g.fill('#141414'); dragon(g,'#c41a1a',17,11.6,1.1); g.dot('#ffd23f',19,4.6); },
  FRS: g => { g.fill('#8fd0f0'); const w=Wh;
    for (let k=0;k<6;k++){ const a=k*Math.PI/3, ex=18+Math.cos(a)*10, ey=12+Math.sin(a)*10;
      g.line(w,18,12,ex,ey,1.7);
      for (const f of [0.5,0.78]){ const bx=18+Math.cos(a)*10*f, by=12+Math.sin(a)*10*f, l=f<0.6 ? 3.2 : 2.2;
        for (const d of [-0.8,0.8]) g.line(w,bx,by,bx+Math.cos(a+d)*l,by+Math.sin(a+d)*l,1.1); } }
    g.disc(w,18,12,2.6).disc('#8fd0f0',18,12,1); },
  SUN: g => { g.fill('#f4c430').star('#e8601c',18,12,10.5,5.2,12).disc('#e8601c',18,12,5.4).disc('#ffe27a',18,12,3.4); },
  NIG: g => { g.fill('#3a1f5c').crescent('#dfe4ff',11.4,11,6.4,2.6,-1.4,5.4);
    for (const [x,y,r] of [[22,5,1.6],[28,9,1.2],[25,15,1.9],[31,18,1.1],[20,20,1.1],[31,3.6,1]] as number[][]) g.star('#dfe4ff',x,y,r,r*0.35,4); },
  IRN: g => { g.fill('#6b7078'); const k='#1d1f24';
    g.poly(k,[[4.6,8.6],[9,8],[27.4,8],[27.4,10.6],[23,12],[21.4,13.4],[21.4,15.4],[24.6,17.6],[24.6,19.8],[11.4,19.8],[11.4,17.6],[14.6,15.4],[14.6,13.4],[12.4,12],[9,10.6]]);
    g.rect('#8a9098',9.4,8,17.6,0.8); for (const [x,y,r] of [[14,4.6,1],[18,3,1.2],[22.4,5,0.9],[25.6,3,0.7]] as number[][]) g.disc('#ff8a2b',x,y,r); },
  EMB: g => { g.fill('#141414'); flame(g,'#c2381f',18,22,15,20,-1.4); flame(g,'#e8601c',18,21.6,12,16.6,-1); flame(g,'#ffb13b',18,21.2,7.6,10.6,-0.6); flame(g,'#fff1b0',18,20.8,3.6,5.2); },
  TID: g => { g.fill('#147a80'); const w=Wh;
    g.poly(Au,[[12,7.4],[12,2.6],[14.6,5],[18,1.4],[21.4,5],[24,2.6],[24,7.4]]).dot('#c8102e',18,4.6);
    for (const yc of [12.6,18.6]) g.shape(w,(x,y) => Math.abs(y-yc-Math.sin(x*0.62)*1.6)<1.1,0,yc-3,36,yc+3); },
  STG: g => { g.fill('#2d5a27'); const c='#efe3c2';
    for (const sgn of [-1,1]){ const X=(x: number) => 18+sgn*x;
      g.line(c,X(1.6),16,X(5.6),10,1.4).line(c,X(5.6),10,X(7.6),2.4,1.3).line(c,X(5.6),10,X(10.6),8.6,1.1).line(c,X(6.8),5.6,X(10.4),3.6,1.1).line(c,X(4.2),12.2,X(2.6),6.8,1); }
    g.poly(c,[[15,14.6],[21,14.6],[19.6,21.6],[16.4,21.6]]).dot('#2d5a27',16.6,16.4).dot('#2d5a27',19.4,16.4); },
  RAV: g => { g.fill('#9aa0a8'); const k='#15161a';
    g.disc(k,10.6,9,2.6).poly(k,[[6.4,9.4],[9,8],[9,10.6]]).ellipse(k,17.4,12.6,7,3.6).poly(k,[[22,10.6],[31,13.2],[30,15.6],[22,15.4]]);
    g.poly(k,[[13,11],[19,5.6],[24,6.6],[21,11]]).line(k,16,15.4,15,20,0.9).line(k,19.4,15.4,19.4,20,0.9).dot('#d8dde2',10,8.4); },
  GRF: g => { g.fill('#22488f'); const y=Au, cx=17;
    const wing: Pt[]=[[cx-1,11],[cx-9.4,3.4],[cx-8.4,7],[cx-11,7.6],[cx-8.2,10.4],[cx-10,12.4],[cx-2,14]];
    g.poly(y,wing).poly(y,mir(wing,cx+2)).ellipse(y,cx+1,14.4,4.6,3.6).disc(y,cx-1.6,8,2.2).poly(y,[[cx-3.4,7.4],[cx-5.8,8.6],[cx-3.4,9.4]]);
    for (const lx of [-2.4,-0.4,3,4.8]) g.rect(y,cx+lx,16.6,1,4.4); g.line(y,cx+5.4,13.6,cx+9.4,17.6,0.9).disc(y,cx+9.6,18,1); },
  SRP: g => { g.fill('#0e6b4a'); const y=Au;
    g.ring(y,18,8.6,2.8,4.6,(x,yy) => x<18.2 || yy<8.6).ring(y,18,15.4,2.8,4.6,(x,yy) => x>17.8 || yy>15.4);
    g.ellipse(y,22.2,7.8,2,1.5).dot('#0e6b4a',22.6,7.4).line('#c8102e',24,8,25.6,8.6,0.5); g.poly(y,[[13.6,15],[10.6,17.6],[13.6,16.6]]); },
  STM: g => { g.fill('#18204a').poly('#ffe14a',[[21.6,0.6],[12.6,13.2],[17.6,13.2],[13.2,23.4],[25.2,9],[19.8,9],[24.8,0.6]]); },
  ROS: g => { g.fill(Wh); const gr='#3c8a3a';
    g.line(gr,18,12,18,22.4,1.4).poly(gr,[[18,17],[13,14.6],[14.6,17.6]]).poly(gr,[[18,19],[23,16.6],[21.6,19.8]]);
    g.disc('#d0213c',18,8.4,5).disc('#8a0f24',18,8,2.8).ring('#d0213c',18,8,1,1.6).disc('#d0213c',14.6,10.6,2).disc('#d0213c',21.4,10.6,2); },
  OBS: g => { g.fill('#0e0b14').poly('#7d3ad6',[[18,1.6],[25.6,8.4],[18,22.6],[10.4,8.4]]).poly('#c79bff',[[18,1.6],[25.6,8.4],[10.4,8.4]]);
    g.line('#5a2aa0',14.2,8.4,18,22.6,0.6).line('#5a2aa0',21.8,8.4,18,22.6,0.6).line('#e8d8ff',18,1.6,14.2,8.4,0.5); },
  WLF: g => { g.fill('#e8eef2'); const gr='#5b6470', k='#111111';
    g.poly(gr,[[9,2.6],[13.4,8],[22.6,8],[27,2.6],[27.4,11],[22.4,17.6],[18,21.4],[13.6,17.6],[8.6,11]]);
    g.poly('#9aa3ad',[[14.6,14],[21.4,14],[18,21]]).rect(k,12.4,11,2.4,1.4).rect(k,21.2,11,2.4,1.4).ellipse(k,18,19,1.6,1.1); },
  AMB: g => { g.fill('#d98a1e'); const b='#6b3a12', a=-0.62, pts: Pt[]=[];
    for (let i=0;i<32;i++){ const t=i/32*Math.PI*2, px=Math.cos(t)*11, py=Math.sin(t)*5*Math.pow(Math.abs(Math.cos(t*0.5)),0.15); pts.push([18+px*Math.cos(a)-py*Math.sin(a), 12+px*Math.sin(a)+py*Math.cos(a)]); }
    g.poly(b,pts).line('#d98a1e',9.6,18,26.4,6,0.7).line(b,9.6,18,6.6,21,1);
    for (const f of [0.3,0.5,0.7]){ const x=9.6+16.8*f, y=18-12*f; g.line('#d98a1e',x,y,x-1,y-3,0.5).line('#d98a1e',x,y,x+2.6,y+1.6,0.5); } },
  SKY: g => { g.fill('#6fb7ff'); const w=Wh, wing: Pt[]=[[18,16.6],[1,4],[4.4,4.6],[5,3],[8.6,6],[9.4,4.4],[12.4,8],[13.4,6.6],[18,11]];
    g.poly(w,wing).poly(w,mir(wing,18)).disc(w,18,13,2.4); },
  BLD: g => { g.fill('#3a0a0a').disc('#d4202a',18,10.4,7.4).disc('#a8141e',15,8,1.6).disc('#a8141e',20.6,12.4,1.2).disc('#a8141e',21,7.4,0.9);
    g.poly('#0c0404',[[0,24],[0,18],[5,15.6],[9,18],[14,14.6],[19,18.4],[24,15],[29,18],[36,15.6],[36,24]]); },
  CRY: g => { g.fill('#c9b8f0').poly('#5fd0e8',[[18,1],[23.6,12],[18,23],[12.4,12]]).poly(Wh,[[18,4],[21.2,12],[18,20],[14.8,12]]);
    g.line('#5fd0e8',18,4,18,20,0.6).line('#5fd0e8',14.8,12,21.2,12,0.6); for (const [x,y] of [[8,6],[28,18],[29,5],[7,18]] as Pt[]) g.star(Wh,x,y,1.6,0.5,4); },
  THR: g => { g.fill('#5a3b1f'); const gr='#4fa83a', P=(t: number): Pt => [t*36, 2+t*20+Math.sin(t*Math.PI*3)*2.6];
    for (let t=0;t<1;t+=0.01){ const [x,y]=P(t); g.disc(gr,x,y,1.2); }
    for (let t=0.08;t<1;t+=0.12){ const [x,y]=P(t), up=(Math.round(t*100/12))%2 ? -1 : 1; g.poly(gr,[[x-1,y],[x+1,y],[x+0.6,y+up*3]]); } },
  GLD: g => { g.fill('#f6f2e6'); const y='#e2b41e', k='#3a2a10';
    g.poly(y,[[18,1.2],[25.4,22.4],[10.6,22.4]]).rect('#c99a10',13.2,13.6,9.6,0.9).rect('#c99a10',15.4,8,5.2,0.8).rect(k,16.6,18,2.8,4.4).disc(k,18,18,1.4);
    g.line(y,18,1.2,18,-1,0.6).poly('#c8102e',[[18.4,0],[21.6,0.9],[18.4,1.8]]); },
  VOI: g => { g.fill('#0a0810'); g.shape('#f0f0f0',(x,y) => Math.abs(y-12)<=5.4*(1-((x-18)/11)**2),7,6,29,18);
    g.disc('#8a3ad6',18,12,3.4).disc('#0a0810',18,12,1.5).dot('#f0f0f0',19,10.6); },
  LIO: g => { g.fill(Wh); const r='#c8102e';
    g.disc(r,15,10.4,3.8).disc(r,21,10.4,3.8).poly(r,[[11.4,11.8],[24.6,11.8],[18,20.4]]).poly(Au,[[13,6],[13,2],[15.4,4],[18,1],[20.6,4],[23,2],[23,6]]).rect(Au,0,22,HI_W,2); },
  SAL: g => { g.fill('#e8d6a8'); const b='#1f4f8f';
    g.ring(b,18,3.8,1.2,2.2).rect(b,17,5.8,2,13.6).rect(b,13,7.6,10,1.6).ring(b,18,13.4,5.2,6.6,(x,y) => y>13.4);
    g.poly(b,[[10.4,13.4],[11.4,16.4],[13,13.4]]).poly(b,[[25.6,13.4],[24.6,16.4],[23,13.4]]).poly(b,[[16,19.4],[20,19.4],[18,21.4]]); },
};

/** Scale3x: a pixel picture three times as big, its diagonal steps rounded off instead of copied as blocks. */
export function scale3x(p: string[], w: number, h: number): string[] {
  const at=(x: number, y: number) => p[Math.min(h-1,Math.max(0,y))*w+Math.min(w-1,Math.max(0,x))], W=w*3, out: string[]=new Array(W*h*3);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++){
    const A=at(x-1,y-1), B=at(x,y-1), C=at(x+1,y-1), D=at(x-1,y), E=at(x,y), F=at(x+1,y), G=at(x-1,y+1), H=at(x,y+1), I=at(x+1,y+1);
    let e=[E,E,E,E,E,E,E,E,E];
    if (B!==H && D!==F){
      e=[ D===B ? D : E,
        (D===B && E!==C) || (B===F && E!==A) ? B : E,
        B===F ? F : E,
        (D===B && E!==G) || (D===H && E!==A) ? D : E,
        E,
        (B===F && E!==I) || (H===F && E!==C) ? F : E,
        D===H ? D : E,
        (D===H && E!==I) || (H===F && E!==G) ? H : E,
        H===F ? F : E ];
    }
    for (let j=0;j<3;j++) for (let i=0;i<3;i++) out[(y*3+j)*W+x*3+i]=e[j*3+i];
  }
  return out;
}

/** Which realms have a drawing of their own at full size (the rest are their small flag, enlarged). */
export const hiDrawn = (code: string) => code in HI;
const cache = new Map<string, string[]>();
/** The 36×24 pixels of a realm's flag (colours, row by row). */
export function flagHiPixels(code: string): string[] {
  let p=cache.get(code);
  if (!p){
    const f=HI[code];
    if (f){ const g=new HiFlag(); f(g); p=g.px; }
    else p=scale3x(flagPixels(code),FLAG_W,FLAG_H);
    cache.set(code,p);
  }
  return p;
}
