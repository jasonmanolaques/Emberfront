/* ---------- the flags of the kingdoms of the past and of legend, drawn at full size (v139) ----------
   Run:  node --experimental-strip-types tools/flags/legend.ts <out.json> [small.json]
   Each flag is drawn in shapes in 36×24 flag units, rendered 12 times finer (432×288), then each of its 36×24 pixels takes the colour
   covering most of its 12×12 block; a design that is mirror-symmetric (left-right or top-bottom) at full size is made exactly symmetric
   in pixels. tools/flags/scan.cjs does the same for the countries of today from real flags; tools/flags/emit.py writes src/core/flagdata.ts. */
export const HI_W = 36, HI_H = 24;
type Pred = (x: number, y: number) => boolean;
type Pt = [number, number];
const SS = 12;   // render pixels per flag pixel, each side
const RW = HI_W*SS, RH = HI_H*SS;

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
  px: string[] = new Array(RW*RH).fill('#ffffff');   // the fine render, RW×RH
  /** Paints colour c on every fine pixel inside the shape (only looking within the box given, in flag units). */
  shape(c: string, inside: Pred, x0=0, y0=0, x1=HI_W, y1=HI_H){
    const X0=Math.max(0,Math.floor(x0*SS)), Y0=Math.max(0,Math.floor(y0*SS)), X1=Math.min(RW,Math.ceil(x1*SS)), Y1=Math.min(RH,Math.ceil(y1*SS));
    for (let y=Y0;y<Y1;y++) for (let x=X0;x<X1;x++) if (inside((x+0.5)/SS,(y+0.5)/SS)) this.px[y*RW+x]=c;
    return this;
  }
  /** A one-unit square at (x,y) (fractions allowed: a picture can be centred between pixels). */
  dot(c: string, x: number, y: number){ return this.shape(c,(px,py) => px>=x && px<x+1 && py>=y && py<y+1, x,y,x+1,y+1); }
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
  PLC: g => { g.h(['#dc143c',Wh,'#1e4bb5'],[3,2,3]); g.shield(Au,15.5,7,5,9).shield('#dc143c',16.3,7.8,3.4,7.2).rect(Wh,17.6,9,0.8,4.4); },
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
  EMB: g => { g.fill('#141414'); flame(g,'#c2381f',18,22,15,20); flame(g,'#e8601c',18,21.6,12,16.6); flame(g,'#ffb13b',18,21.2,7.6,10.6); flame(g,'#fff1b0',18,20.8,3.6,5.2); },
  TID: g => { g.fill('#147a80'); const w=Wh;
    g.poly(Au,[[12,7.4],[12,2.6],[14.6,5],[18,1.4],[21.4,5],[24,2.6],[24,7.4]]).dot('#c8102e',18,4.6);
    for (const yc of [12.6,18.6]) g.shape(w,(x,y) => Math.abs(y-yc-Math.cos((x-18)*0.62)*1.6)<1.1,0,yc-3,36,yc+3); },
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
    g.line('#5a2aa0',14.2,8.4,18,22.6,0.6).line('#5a2aa0',21.8,8.4,18,22.6,0.6); },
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
    g.line('#5fd0e8',18,4,18,20,0.6).line('#5fd0e8',14.8,12,21.2,12,0.6); for (const [x,y] of [[7,6],[29,6],[7,18],[29,18]] as Pt[]) g.star(Wh,x,y,1.6,0.5,4); },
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

/* ---------- the hundred flags of v197: helpers ----------
   Turned draws through a transform: a beast is drawn once, in its own units around its middle (facing the hoist), and placed, scaled,
   turned or mirrored where a flag wants it. */
class Turned extends HiFlag {
  base: HiFlag; ox: number; oy: number; co: number; si: number; k: number; m: number;
  constructor(base: HiFlag, ox: number, oy: number, k=1, ang=0, mirror=false){
    super(); this.px=base.px; this.base=base; this.ox=ox; this.oy=oy; this.k=k; this.m=mirror ? -1 : 1;
    const a=ang*Math.PI/180; this.co=Math.cos(a); this.si=Math.sin(a);
  }
  shape(c: string, inside: Pred){
    const { ox, oy, co, si, k, m }=this;
    this.base.shape(c,(x,y) => { const dx=x-ox, dy=y-oy; return inside((dx*co+dy*si)/k*m, (-dx*si+dy*co)/k); });
    return this;
  }
}
const at = (g: HiFlag, ox: number, oy: number, k=1, ang=0, mirror=false) => new Turned(g,ox,oy,k,ang,mirror);
/** An ellipse turned by ang degrees. */
const rell = (g: HiFlag, c: string, cx: number, cy: number, rx: number, ry: number, ang: number) => {
  const a=ang*Math.PI/180, co=Math.cos(a), si=Math.sin(a), R=Math.max(rx,ry);
  return g.shape(c,(x,y) => { const dx=x-cx, dy=y-cy, u=dx*co+dy*si, v=-dx*si+dy*co; return (u/rx)**2+(v/ry)**2<=1; }, cx-R,cy-R,cx+R,cy+R);
};
/** A smooth curve through the points (Catmull-Rom), its width going from w0 to w1. */
function curve(g: HiFlag, c: string, pts: Pt[], w0: number, w1=w0){
  const P=[pts[0], ...pts, pts[pts.length-1]], out: Pt[]=[];
  for (let i=1;i<P.length-2;i++) for (let k=0;k<8;k++){
    const t=k/8, [p0,p1,p2,p3]=[P[i-1],P[i],P[i+1],P[i+2]], t2=t*t, t3=t2*t;
    const f=(j: 0 | 1) => 0.5*((2*p1[j])+(-p0[j]+p2[j])*t+(2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2+(-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3);
    out.push([f(0),f(1)]);
  }
  out.push(pts[pts.length-1]);
  for (let i=0;i<out.length-1;i++){ const w=w0+(w1-w0)*i/(out.length-1); g.line(c,out[i][0],out[i][1],out[i+1][0],out[i+1][1],w); }
  return g;
}
/** Straight segments through the points. */
const path = (g: HiFlag, c: string, pts: Pt[], w: number) => { for (let i=0;i<pts.length-1;i++) g.line(c,pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1],w); return g; };
/** A lens (a leaf, a petal, a feather's vane): pointed at both ends, from a to b, w at its widest. */
const lens = (g: HiFlag, c: string, ax: number, ay: number, bx: number, by: number, w: number) => {
  const L=Math.hypot(bx-ax,by-ay), ux=(bx-ax)/L, uy=(by-ay)/L, pts: Pt[]=[];
  for (let i=0;i<=16;i++){ const t=i/16, h=Math.sin(t*Math.PI)*w/2; pts.push([ax+ux*L*t-uy*h, ay+uy*L*t+ux*h]); }
  for (let i=15;i>0;i--){ const t=i/16, h=Math.sin(t*Math.PI)*w/2; pts.push([ax+ux*L*t+uy*h, ay+uy*L*t-ux*h]); }
  return g.poly(c,pts);
};
/** A crown: a band and five points, its box (x,y,w,h). */
const crown = (g: HiFlag, c: string, x: number, y: number, w: number, h: number, gem?: string) => {
  g.rect(c,x,y+h*0.62,w,h*0.38);
  g.poly(c,[[x,y+h*0.66],[x,y+h*0.14],[x+w*0.25,y+h*0.42],[x+w*0.5,y],[x+w*0.75,y+h*0.42],[x+w,y+h*0.14],[x+w,y+h*0.66]]);
  if (gem) g.dot(gem,x+w/2-0.5,y+h*0.62);
  return g;
};
/** A hexagon (pointy top) of radius R; a ring of it if w is given. */
const hexIn = (x: number, y: number, R: number) => Math.max(Math.abs(x)*0.866+Math.abs(y)*0.5, Math.abs(y)) <= R;
const hex = (g: HiFlag, c: string, cx: number, cy: number, R: number, w?: number) =>
  g.shape(c,(x,y) => hexIn(x-cx,y-cy,R) && (w===undefined || !hexIn(x-cx,y-cy,R-w)), cx-R,cy-R,cx+R,cy+R);
/** A pixel font for a motto. */
const FONT: Record<string, string[]> = {   // (3×7)
  L:['#..','#..','#..','#..','#..','#..','###'], I:['###','.#.','.#.','.#.','.#.','.#.','###'], B:['##.','#.#','#.#','##.','#.#','#.#','##.'],
  E:['###','#..','#..','##.','#..','#..','###'], R:['##.','#.#','#.#','##.','#.#','#.#','#.#'], T:['###','.#.','.#.','.#.','.#.','.#.','.#.'],
  A:['.#.','#.#','#.#','###','#.#','#.#','#.#'], S:['.##','#..','#..','.#.','..#','..#','##.'],
};
const motto = (g: HiFlag, c: string, text: string, x: number, y: number) => { [...text].forEach((ch,i) => g.art({ '#':c },FONT[ch],x+i*4,y)); return g; };

/* the beasts, each in its own units around its middle, facing the hoist (left) */
/** A lion rampant: about 15 wide and 19 tall. */
function lionR(g: HiFlag, c: string, opt: { tongue?: string; crown?: string; tails?: 1 | 2; eye?: string } = {}){
  g.disc(c,-0.6,-4.4,3.3).disc(c,-2.6,-5.2,2.4).ellipse(c,-4.8,-4.6,1.7,1.25).ellipse(c,-4.3,-3.1,1.3,0.8).poly(c,[[-1.8,-7.6],[-1,-9.6],[0.2,-7.4]]);
  g.line(c,0,-2.2,1.6,3.4,4.6).line(c,1.6,3.4,2,4.6,3.4);
  g.line(c,-1.2,-2.6,-5,-2.4,2).disc(c,-5.6,-2.8,1.25).line(c,-6.4,-3.6,-7,-4.2,0.7).line(c,-6.6,-2.8,-7.4,-2.8,0.7);
  g.line(c,-0.6,0,-4.6,1.4,2).disc(c,-5.2,1,1.25).line(c,-6,0.4,-6.8,0,0.7).line(c,-6.2,1.4,-7,1.6,0.7);
  g.ellipse(c,2.2,4.8,2.7,3);
  g.line(c,2.6,6,1.8,8.8,2.2).line(c,1.8,8.8,-1.4,9.4,1.6).line(c,-1.4,9.4,-2.2,8.8,0.7);
  g.line(c,0.8,5.4,-2.6,7.2,2).line(c,-2.6,7.2,-3.8,6.2,1.6).line(c,-3.8,6.2,-4.4,5.2,0.7);
  curve(g,c,[[3.8,3.4],[5.8,1.4],[5.4,-1.6],[6.6,-4.6]],1.4,1.1).disc(c,6.8,-5.4,1.5);
  if (opt.tails===2) curve(g,c,[[5.4,-1.6],[4.2,-4],[3.6,-6.2]],1.1,1).disc(c,3.4,-6.8,1.3);
  if (opt.eye) g.dot(opt.eye,-3.5,-6.2);
  if (opt.tongue) g.line(opt.tongue,-5.6,-3.2,-6.8,-2.6,0.8);
  if (opt.crown) crown(g,opt.crown,-4.2,-11.8,4.2,3);
  return g;
}
/** A horse, rearing (pose 'rear') or at the gallop: about 18 wide. */
function horse(g: HiFlag, c: string, pose: 'rear' | 'gallop', mane=c){
  if (pose==='rear'){
    rell(g,c,1.2,1,5.6,2.9,-32); g.disc(c,-2.2,-0.8,2.7); g.line(c,-2.4,-1.8,-4.4,-6.2,3.2);
    rell(g,c,-6.1,-5.6,3.1,1.45,58); g.disc(c,-7.4,-3.6,1.2); g.poly(c,[[-4.8,-8.2],[-4.8,-10.4],[-3.6,-7.8]]);
    curve(g,mane,[[-3.4,-8.2],[-2,-5.8],[-0.4,-3.2]],1.7,1.2);
    g.line(c,-2.8,0,-5.8,0.4,1.7).line(c,-5.8,0.4,-6.6,-1.8,1.5).line(c,-1.6,1.4,-4.2,3.6,1.7).line(c,-4.2,3.6,-6,3,1.5);
    g.line(c,3.8,2.6,4.8,6.2,2.2).line(c,4.8,6.2,3.8,9.6,1.7).line(c,2,3,1.6,6.6,2.2).line(c,1.6,6.6,0.2,9.6,1.7);
    curve(g,mane,[[5.6,-0.2],[8,0.8],[8.8,4.4],[8,8]],2.2,1.3);
  } else {
    g.ellipse(c,0.4,0,6,2.8).disc(c,-3.6,-0.4,2.6); g.line(c,-4,-1.2,-6.2,-4.8,3);
    rell(g,c,-8,-4.4,3,1.4,28); g.disc(c,-9.8,-3.4,1.15); g.poly(c,[[-6.2,-6.4],[-6,-8.6],[-5,-6.2]]);
    curve(g,mane,[[-5.4,-5.8],[-3.4,-4.4],[-1.4,-3.2]],1.5,1);
    g.line(c,-4,1.4,-7,2.2,1.6).line(c,-7,2.2,-9.4,1.4,1.4).line(c,-2.8,1.8,-5,4.4,1.6).line(c,-5,4.4,-7.2,5,1.4);
    g.line(c,4,1.2,7,3.4,1.9).line(c,7,3.4,9.6,3,1.5).line(c,2.8,1.8,4.8,4.8,1.9).line(c,4.8,4.8,7,6.2,1.5);
    curve(g,mane,[[5.8,-1],[8.6,-2],[11,-1.2]],2,1.2);
  }
  return g;
}
/** A bear on all fours: about 16 wide. */
function bear(g: HiFlag, c: string, tongue?: string){
  g.ellipse(c,0.8,0,6,3.4).disc(c,-1.8,-1.4,2.8).disc(c,-5.4,-1.4,2.2).ellipse(c,-7.4,-0.8,1.5,1.05).disc(c,-4.6,-3.4,0.95);
  g.line(c,-3.4,1.4,-3.8,5.4,2).line(c,-1.2,1.8,-0.8,5.4,2).line(c,3.6,1.4,3.4,5.4,2.2).line(c,5.6,1,6,5.4,2);
  for (const x of [-3.8,-0.8,3.4,6]) g.line(c,x-0.6,5.6,x-1.6,5.8,0.6);
  if (tongue) g.line(tongue,-8.4,-0.2,-9.2,0.4,0.7);
  return g;
}
/** A boar: about 18 wide, its crest of bristles up. */
function boar(g: HiFlag, c: string, tusk: string){
  g.ellipse(c,1,0,7,3.8).poly(c,[[-5.4,-2.6],[-11.4,0],[-11.4,1.8],[-5.4,3.2]]).disc(c,-11.6,1,1);
  g.poly(c,[[-5.6,-2.8],[-4.6,-5],[-3.6,-2.6]]);
  for (let x=-5;x<7;x+=2) g.poly(c,[[x,-3],[x+1,-5.6],[x+2,-3]]);
  for (const x of [-4.6,-2,3.4,5.8]) g.rect(c,x,2,1.8,5.4);
  curve(g,c,[[7.6,-1],[9.4,-2.4],[9,-0.4]],0.7);
  curve(g,tusk,[[-9.6,1.8],[-10.4,0],[-9.4,-1.4]],0.8);
  g.dot('#161616',-7.6,-1.4);
  return g;
}
/** An elephant: about 20 wide. */
function elephant(g: HiFlag, c: string, eye: string){
  g.ellipse(c,1.6,0,7,4.4).disc(c,-6,-1.2,3.4);
  curve(g,c,[[-8.4,-0.4],[-9.6,3],[-9.4,6.4],[-8.2,7.4]],2,1.2);
  for (const x of [-4.4,-1,3.8,7]) g.rect(c,x,2.6,2.4,5.6);
  g.line(c,8.6,-1,9.8,4,0.7).dot(eye,-7.4,-2.4);
  g.shape(eye,(x,y) => { const d=Math.hypot(x+4.6,y+0.2); return d>=1.8 && d<=2.3 && x>-4.6; }, -7,-3,-2,3);   // (the ear's edge)
  return g;
}
/** A bird of prey with wings spread level (the Achaemenid falcon): about 30 wide. */
function falcon(g: HiFlag, c: string, line: string){
  const wing: Pt[]=[[-2,-3],[-13,-6],[-14.6,-3.8],[-12.6,-3],[-14.4,-1.4],[-11.8,-0.6],[-13.2,1],[-10,1.4],[-2,1.4]];
  g.poly(c,wing).poly(c,mir(wing,0)).ellipse(c,0,0.6,2.4,5).disc(c,0,-5.4,1.9).poly(c,[[-1.4,-5],[-3,-4.2],[-1.4,-3.8]]);
  g.poly(c,[[-2.2,4.4],[2.2,4.4],[4.2,8.6],[-4.2,8.6]]);
  for (const x of [-11,-8,-5]){ g.line(line,x,-1.6,x+2.2,-3.4,0.55); g.line(line,-x,-1.6,-x-2.2,-3.4,0.55); }
  g.line(line,-1.1,5.4,-2,8.4,0.5).line(line,1.1,5.4,2,8.4,0.5);
  return g;
}

/** The hundred realms of v197: fifty of the past, fifty of legend. */
const HI197: Record<string, (g: HiFlag) => void> = {
  // ----- kingdoms of the past -----
  POR: g => { g.fill(Wh); g.shield('#c8102e',11.4,3.8,13.2,17.4).shield(Wh,13.4,5.8,9.2,13.2);
    for (const [x,y] of [[18,8.2],[18,11.4],[18,14.6],[14.9,11.4],[21.1,11.4]] as Pt[]) g.shield('#0b3f9e',x-1.1,y-1.4,2.2,2.8);
    for (const [x,y] of [[12.3,4.1],[17.3,4.1],[22.3,4.1],[11.7,8.6],[22.9,8.6],[11.9,12.8],[22.7,12.8]] as Pt[]) g.rect(Au,x,y,1.4,1.4);
    crown(g,Au,13.6,0,8.8,3.8,'#c8102e'); },
  NAV: g => { g.fill('#c8102e'); const y=Au;
    path(g,y,[[3,2],[33,2],[33,22],[3,22],[3,2]],1.5).line(y,18,2,18,22,1.5).line(y,3,12,33,12,1.5).line(y,3,2,33,22,1.6).line(y,33,2,3,22,1.6);
    for (const [x,yy] of [[10.5,2],[25.5,2],[10.5,22],[25.5,22],[3,7],[33,7],[3,17],[33,17],[18,7],[18,17],[10.5,12],[25.5,12]] as Pt[]) g.disc('#8a0a18',x,yy,0.42);
    g.disc(y,18,12,2.8).disc('#1e8c3a',18,12,1.9).dot('#7fe08f',17.2,11.2); },
  LEO: g => { g.fill(Wh); lionR(at(g,17.8,12.6,1.05),'#7b2d8e',{ tongue:'#c8102e', crown:Au, eye:Wh }); },
  BOH: g => { g.fill('#d7141a'); lionR(at(g,17.8,12.6,1.05),Wh,{ tongue:Au, crown:Au, tails:2, eye:'#d7141a' }); },
  HUN: g => { g.fill('#ce2939'); const gr='#477050';
    g.disc(gr,12.6,22.6,3.6).disc(gr,23.4,22.6,3.6).disc(gr,18,20.6,4.2).rect(gr,9,22,18,2);
    g.rect(Wh,17,2.4,2,13.4).rect(Wh,14.4,5,7.2,1.8).rect(Wh,12.6,9.4,10.8,2);
    crown(g,Au,14.8,13.4,6.4,3.4,'#c8102e'); },
  LIT: g => { g.fill('#c1272d'); const y='#f2c12e';
    g.rect(y,9.4,15.2,17.2,2.8).rect(y,9.4,8.6,3.6,9).rect(y,23,8.6,3.6,9).rect(y,16.4,5.6,3.2,12);
    for (const x of [9.4,11.8,23,25.4]) g.rect(y,x,7,1.2,1.8);
    g.rect(y,14.6,3.4,6.8,2.8); for (const x of [14.6,17.4,20.2]) g.rect(y,x,1.8,1.2,1.8);
    g.rect('#c1272d',17.2,18,1.6,0.01).rect(y,16.4,18,3.2,3.6); },
  KRU: g => { g.fill('#9e1b1b'); const y=Au;
    g.line(y,18,2.8,18,18,1.9).poly(y,[[18,1.6],[19.4,3.4],[18,5],[16.6,3.4]]);
    curve(g,y,[[12,3.4],[12.2,11],[14,15.6],[18,17.8]],1.8,1.8); curve(g,y,[[24,3.4],[23.8,11],[22,15.6],[18,17.8]],1.8,1.8);
    g.poly(y,[[12,1.8],[13.2,3.6],[10.8,3.6]]).poly(y,[[24,1.8],[25.2,3.6],[22.8,3.6]]);
    g.line(y,18,17.8,18,21.8,2.4).rect(y,15,19.4,6,1.4).poly(y,[[16.4,21.6],[19.6,21.6],[18,23.2]]); },
  PAP: g => { g.v(['#ffe000',Wh]); const go='#e0b021', si='#aeb4be', dk='#b8860b';
    const key=(c: string, bx: number, by: number, tx: number, ty: number, side: number) => {
      const L=Math.hypot(tx-bx,ty-by), ux=(tx-bx)/L, uy=(ty-by)/L, px=-uy*side, py=ux*side;
      g.line(c,bx+ux*2,by+uy*2,tx,ty,1.5).ring(c,bx,by,1,2.4);
      g.poly(c,[[tx-ux*0.4,ty-uy*0.4],[tx-ux*3.4,ty-uy*3.4],[tx-ux*3.4+px*2.8,ty-uy*3.4+py*2.8],[tx-ux*0.4+px*2.8,ty-uy*0.4+py*2.8]]);
      g.line(Wh,tx-ux*1.9+px*1.2,ty-uy*1.9+py*1.2,tx-ux*1.9+px*2.9,ty-uy*1.9+py*2.9,0.7); };
    key(si,32.2,20.8,21.4,9.2,-1); key(go,21.2,20.8,32,9.2,1);
    g.ellipse(go,26.7,4.4,2.6,3.4).rect(go,24,6.6,5.4,1.4).rect(dk,24.4,3,4.6,0.7).rect(dk,24.2,5.1,5,0.7).disc(go,26.7,0.9,0.8); },
  FLO: g => { g.fill(Wh); const r='#d0021b';
    g.poly(r,[[18,1.2],[20.9,5.4],[20,12.8],[16,12.8],[15.1,5.4]]);
    for (const sg of [-1,1]){ const X=(x: number) => 18+sg*(x-18);
      curve(g,r,[[X(16.2),13],[X(12.6),12],[X(10.2),9],[X(10.4),5.4]],3.2,2.2); curve(g,r,[[X(10.4),5.6],[X(9),4.2],[X(7.6),5]],1.8,1.3);
      g.line(r,X(16.8),11,X(14.2),6.8,1.2).disc(r,X(13.8),6,1.3);
      curve(g,r,[[X(17),15.6],[X(14.4),17.2],[X(13),19.8]],2.4,1.8).disc(r,X(12.8),20.4,1.5); }
    g.rect(r,12.8,12.6,10.4,2.6).rect(r,16.8,15,2.4,3.6).poly(r,[[16.2,18.2],[19.8,18.2],[18,22.6]]); },
  MIL: g => { g.fill(Wh); const b='#1f4f9c';
    const pts: Pt[]=[]; for (let i=0;i<=10;i++){ const t=i/10; pts.push([18.4+Math.sin(t*Math.PI*2.4+0.3)*4.6*(0.45+t*0.55), 22-t*14.6]); }
    curve(g,b,pts,2.2,4.2);
    rell(g,b,14.6,6.2,3.6,2.3,-12).poly(b,[[11.6,6.6],[9.6,9],[12.8,8.4]]).dot(Wh,14.8,5.2);
    g.ellipse('#c8102e',10.2,9.2,1.5,1.9).line('#c8102e',9,8.4,7.4,7.2,1.1).line('#c8102e',11.4,8.2,12.4,6.6,1.1);
    crown(g,Au,12.4,0.4,5.2,3.2); },
  PIS: g => { g.fill('#c8102e'); const w=Wh;
    g.rect(w,16.7,4.2,2.6,15.6).rect(w,10.2,10.7,15.6,2.6);
    for (const [x,y,ux,uy] of [[18,4.2,0,-1],[18,19.8,0,1],[10.2,12,-1,0],[25.8,12,1,0]] as number[][]){
      g.poly(w,[[x-uy*2.6,y-ux*2.6],[x+uy*2.6,y+ux*2.6],[x-ux*1.4,y-uy*1.4]]);
      g.disc(w,x+ux*1.6-uy*1.7,y+uy*1.6-ux*1.7,1).disc(w,x+ux*1.6+uy*1.7,y+uy*1.6+ux*1.7,1).disc(w,x+ux*2.4,y+uy*2.4,1); } },
  RAG: g => { g.fill(Wh); const r='#c8102e'; motto(g,r,'LIBERTAS',2,8); g.rect(r,0,0,HI_W,2).rect(r,0,22,HI_W,2); },
  BAV: g => { g.fill(Wh); const b='#1f8fdc';
    for (let j=-1;j<5;j++) for (let i=-1;i<8;i++){ const cx=i*6+(j%2 ? 3 : 0)+1.5, cy=j*6+1; g.poly(b,[[cx,cy-3.2],[cx+3,cy],[cx,cy+3.2],[cx-3,cy]]); } },
  SAX: g => { for (let i=0;i<10;i++) g.rect(i%2 ? '#161616' : '#f2c12e',0,i*2.4,HI_W,2.4);
    const gr='#2e8b3a', a=Math.atan2(26,40); g.line(gr,-2,-1,38,25,3.2);
    for (let t=0.05;t<1;t+=0.1){ const x=-2+40*t, y=-1+26*t, nx=Math.sin(a), ny=-Math.cos(a), cx=Math.cos(a), cy=Math.sin(a);
      g.poly(gr,[[x-cx*1.6,y-cy*1.6],[x+cx*1.6,y+cy*1.6],[x+nx*4+cx*0.6,y+ny*4+cy*0.6]]); } },
  HNV: g => { g.fill('#c8102e'); horse(at(g,18,11.6,1.08),Wh,'rear'); },
  BRI: g => { g.fill(Wh); const k='#161616', SP=['.#.','###','.#.','.#.','#.#'];
    for (let r=0;r<4;r++) for (let c=-1;c<7;c++){ const x=1+c*6+(r%2)*3, y=1+r*6; g.art({ '#':k },SP,x,y); } },
  FLA: g => { g.fill('#fcd116'); lionR(at(g,17.8,12,1.08),'#161616',{ tongue:'#c8102e', eye:'#fcd116' }); },
  IRL: g => { g.fill('#0e4c92'); const y=Au, s='#dfe4ea';
    for (let x=14.5;x<23;x+=1.6){ const top=4.4+(x-13)*0.32, bot=19.4-(x-13)*1.3; if (bot>top+1) g.line(s,x,top,x,bot,0.7); }
    curve(g,y,[[12.6,4.2],[15.6,2.6],[19.6,3.4],[24,6.8]],1.7,1.4); g.line(y,24,6.8,14.2,20.2,2.4).line(y,12.8,4,13.6,20.6,1.9).rect(y,12.6,19.6,4,1.6);
    g.disc(y,12.4,3.6,1.4); },
  MAN: g => { g.fill('#cf142b'); const w=Wh, y=Au;
    for (let k=0;k<3;k++){ const a=(-90+k*120)*Math.PI/180, b=a+Math.PI/3, kx=18+Math.cos(a)*5.6, ky=12+Math.sin(a)*5.6, fx=kx+Math.cos(b)*5, fy=ky+Math.sin(b)*5;
      g.line(w,18,12,kx,ky,3).line(w,kx,ky,fx,fy,2.5).line(w,fx,fy,fx+Math.cos(b+Math.PI/2)*2.2,fy+Math.sin(b+Math.PI/2)*2.2,1.8);
      g.disc(y,kx,ky,1).disc(y,fx-Math.cos(b)*1.2,fy-Math.sin(b)*1.2,0.8); }
    g.disc(w,18,12,2.2); },
  NTH: g => { g.v(['#f2c12e','#6a1b8a','#f2c12e','#6a1b8a','#f2c12e','#6a1b8a','#f2c12e','#6a1b8a','#f2c12e']); },
  ISL: g => { g.fill('#f2c12e'); const k='#161616', r='#c8102e';
    g.poly(k,[[6,14.6],[30,14.6],[27,18.8],[9,18.8]]); curve(g,k,[[7,15.4],[5,13],[4.6,9.6]],1.6,1.2); curve(g,k,[[29,15.4],[31,13],[31.4,9.6]],1.6,1.2);
    g.rect(k,17.4,3.4,1.2,11.4).rect(k,10.6,5.6,14.8,1.8).ellipse(k,18,6.6,7.4,1.2);
    g.poly(r,[[18.6,2.4],[23,3.2],[18.6,4.2]]).poly(r,[[4.6,8.2],[1.6,9],[4.6,9.8]]).poly(r,[[31.4,8.2],[34.4,9],[31.4,9.8]]);
    for (let x=10;x<27;x+=3.4) g.line(k,x,18.6,x-1.6,22.4,0.8); },
  SWE: g => { g.fill('#005293'); for (const [x,y] of [[10.4,3.4],[21.6,3.4],[16,13.6]] as Pt[]) crown(g,'#fecb00',x,y,7.6,5.8,'#c8102e'); },
  TIM: g => { g.fill('#1c2f6b'); for (const [x,y] of [[18,7.2],[13.4,15.4],[22.6,15.4]] as Pt[]) g.ring(Au,x,y,2.1,3.4); },
  SAF: g => { g.fill('#1b8a3a'); const sun='#f6d24a';
    g.star('#f08a24',18.6,6.4,6,3.4,14).disc(sun,18.6,6.4,3.5).dot('#c86a12',17.4,5.4).dot('#c86a12',19.2,5.4);
    lion(g,Au,7.6,9.4,1.45); g.line('#dfe4ea',10.6,13.4,6.4,4.2,1).line('#dfe4ea',8.4,10.4,11,9.2,0.8); },
  CHO: g => { g.fill('#c8102e'); const o='#f2a623', k='#161616';
    lion(g,o,5.6,6.2,1.7); for (let x=11.6;x<24;x+=2.3) g.line(k,x,8.8,x-0.8,12.6,0.9);
    g.line(k,8.6,8.4,9.8,9.8,0.7).line(k,10.6,7.6,11.2,9.2,0.7).line(k,24.6,8.6,25.8,7.4,0.7); },
  SIA: g => { g.fill('#c8102e'); elephant(at(g,18.4,11.6,1.1),Wh,'#c8102e'); },
  RYU: g => { g.fill(Wh); const r='#c8102e'; g.disc(r,18,12,7.8);
    for (let k=0;k<3;k++){ const a=k*Math.PI*2/3, pts: Pt[]=[]; for (let i=0;i<=10;i++){ const t=i/10, rr=0.6+7.6*t, th=a+t*2.5; pts.push([18+Math.cos(th)*rr,12+Math.sin(th)*rr]); }
      curve(g,Wh,pts,0.6,1.6); g.disc(Wh,18+Math.cos(a+1.1)*3.8,12+Math.sin(a+1.1)*3.8,0.01); } },
  TOK: g => { g.fill(Wh); const k='#161616';
    g.ring(k,18,12,8.4,9.6);
    for (let i=0;i<3;i++){ const a=(-90+i*120)*Math.PI/180, px=-Math.sin(a), py=Math.cos(a), lx=18+Math.cos(a)*4.4, ly=12+Math.sin(a)*4.4;
      g.disc(k,lx+px*1.5,ly+py*1.5,2.1).disc(k,lx-px*1.5,ly-py*1.5,2.1).poly(k,[[18+Math.cos(a)*0.4,12+Math.sin(a)*0.4],[lx+px*3.3,ly+py*3.3],[lx-px*3.3,ly-py*3.3]]);
      g.line(Wh,18+Math.cos(a)*1.4,12+Math.sin(a)*1.4,18+Math.cos(a)*5.6,12+Math.sin(a)*5.6,0.6); }
    g.disc(k,18,12,1.2); },
  INC: g => { g.fill('#2d6fc2'); const y=Au, d='#b07a0a';
    for (let i=0;i<16;i++){ const a=i*Math.PI/8, L=i%2 ? 9.6 : 10.8; g.line(y,18+Math.cos(a)*5,12+Math.sin(a)*5,18+Math.cos(a)*L,12+Math.sin(a)*L,i%2 ? 1.1 : 1.6); }
    g.disc(y,18,12,5.6).ring(d,18,12,4.6,5.2);
    g.rect(d,15,10.2,2,0.9).rect(d,19,10.2,2,0.9).line(d,18,11,18,13.4,0.8).line(d,16,15,20,15,0.9); },
  ETH: g => { g.h(['#078930','#fcdd09','#da121a']); const k='#1a1a1a', y='#f2c12e';
    for (const [dx,dy] of [[-0.5,0],[0.5,0],[0,-0.5],[0,0.5]] as Pt[]){ lion(g,k,8.6+dx,7.8+dy,1.45); g.line(k,11.4+dx,13+dy,7.4+dx,2.6+dy,1.8); }
    lion(g,y,8.6,7.8,1.45); g.line(y,11.4,13,7.4,2.6,0.9).plus(y,7.4,2.4,1.6,0.8).poly('#da121a',[[7.8,3.4],[11.8,4.6],[8.2,5.8]]);
    crown(g,y,10.4,5.2,3.8,2.8); },
  CAR: g => { g.fill('#5b2a86'); const y=Au;
    g.poly(y,[[18,10.4],[23.2,21],[12.8,21]]).line(y,12.2,11.2,23.8,11.2,1.4).line(y,12.6,11.2,12.6,8.6,1.2).line(y,23.4,11.2,23.4,8.6,1.2).disc(y,18,7.2,2.4);
    g.crescent(y,18,2.6,2,0,-1,1.7); },
  SPA: g => { g.fill('#b5121b'); const y=Au; g.line(y,18,3.4,10.2,20.8,3.4).line(y,18,3.4,25.8,20.8,3.4); },
  ATH: g => { g.fill('#3d5a3a'); const s='#cfd3d8', d='#8c939c', o='#c8a83a';
    g.ellipse(s,18,14.2,4.8,6.2).disc(s,18,8,4.2).poly(s,[[14.2,5.4],[14.4,2.4],[16.4,4.6]]).poly(s,[[21.8,5.4],[21.6,2.4],[19.6,4.6]]);
    g.ellipse(d,14.4,15,1.6,4).ellipse(d,21.6,15,1.6,4);
    g.disc(Wh,16.2,8,1.6).disc(Wh,19.8,8,1.6).disc('#161616',16.2,8,0.75).disc('#161616',19.8,8,0.75).poly(o,[[17.3,9.4],[18.7,9.4],[18,11]]);
    g.line(o,15.6,20.4,15.2,21.6,0.8).line(o,20.4,20.4,20.8,21.6,0.8);
    curve(g,'#7fa35a',[[4,6],[7,5],[10,6.4]],0.7); for (const x of [5,7,9]) lens(g,'#7fa35a',x,5.6,x+1.2,3.6,1.1);
    g.crescent(s,30,5,2.4,1,0,2); },
  ACH: g => { g.fill('#b5121b'); falcon(at(g,18,11.8,1.05),Au,'#8a5a0a'); },
  EGY: g => { g.fill('#1d3f8f'); const y=Au, k='#161616';
    g.rect(y,0,0,HI_W,2).rect(y,0,22,HI_W,2); for (let x=1;x<36;x+=3){ g.rect('#c8102e',x,0.5,1,1).rect('#c8102e',x,22.5,1,1); }
    curve(g,y,[[10.6,7.6],[18,5.8],[26,7]],1.4,1.2);
    g.shape(y,(x,yy) => { const u=(x-18)/6.6, v=(yy-11)/2.8; return Math.abs(u)<=1 && Math.abs(v)<=1-u*u && !(Math.abs(u)<=0.86 && Math.abs(v)<=(1-u*u)*0.62); }, 10,7,26,15);
    g.disc(k,18,11,1.8).line(y,24.4,11,29.6,11,1.2).line(y,16.4,13.6,15.6,18.4,1.2);
    curve(g,y,[[20,13.4],[23.4,16],[22.6,18.8],[20.6,18]],1.1,0.9); },
  ARM: g => { g.fill('#9e1b25'); const y=Au;
    g.star(y,18,7,4.4,2.2,8).disc('#9e1b25',18,7,1).disc(y,18,7,0.5);
    for (const m of [false,true]){ const bb=at(g,m ? 24.4 : 11.6,13,1,0,m);
      bb.ellipse(y,0,1,3.6,2.1).disc(y,2.6,-1.4,1.4).poly(y,[[3.6,-1.8],[5.4,-1],[3.8,-0.6]]).poly(y,[[-1.6,0],[-3,-5],[1.4,-0.4]]);
      bb.poly(y,[[-3.2,1.4],[-6,3.6],[-2.6,2.8]]).line(y,0,2.6,-0.4,5.4,0.8).line(y,1.4,2.6,1.8,5.4,0.8); }
    g.rect(y,7,19.4,22,1.2); },
  WAL: g => { g.fill('#1c3d99'); const y=Au;
    eagle(g,y,18,12.2,0.86); g.plus(y,13.2,6.4,1.8,0.9).line(y,13.2,8.2,14.6,8.6,0.7);
    g.star('#f6d24a',30.4,4.6,2.6,1.4,12).disc('#f6d24a',30.4,4.6,1.6).crescent('#e8e8e8',5.6,4.8,2.4,1,-0.2,2); },
  MOL: g => { g.fill('#b5121b'); const y=Au, d='#7a1010';
    g.poly(y,[[13.4,8],[22.6,8],[21.6,14],[20.6,19],[15.4,19],[14.4,14]]).ellipse(y,18,18.6,3.4,2.2);
    g.poly(y,[[13.8,9],[10.6,10],[13.8,11.6]]).poly(y,[[22.2,9],[25.4,10],[22.2,11.6]]);
    curve(g,y,[[14.2,8.2],[11.4,6.6],[10.6,3.4],[12.4,1.4]],1.6,0.9); curve(g,y,[[21.8,8.2],[24.6,6.6],[25.4,3.4],[23.6,1.4]],1.6,0.9);
    g.disc(d,16,11.6,0.8).disc(d,20,11.6,0.8).disc(d,16.6,19,0.6).disc(d,19.4,19,0.6);
    g.star(y,18,4.6,2.2,0.9,5).star(y,6.4,14,2,1,5).disc(d,6.4,14,0.6).crescent(y,29.6,14,2.4,1.1,0,2); },
  ALM: g => { g.fill('#c8102e'); for (let j=0;j<6;j++) for (let i=0;i<6;i++) g.rect((i+j)%2 ? Wh : '#161616',12+i*2,6+j*2,2,2); },
  NAS: g => { g.fill('#b5121b'); const y=Au, d='#8a0f14';
    g.line(y,-1,1,37,23,5.2); for (let t=0.08;t<0.95;t+=0.07){ const x=-1+38*t, yy=1+22*t; g.line(d,x-0.6,yy-0.8,x+0.4,yy+0.8,0.6); if ((t*100|0)%2) g.dot(d,x+0.6,yy-0.4); }
    g.line('#f6d24a',-1,-1.6,37,20.4,0.6).line('#f6d24a',-1,3.6,37,25.6,0.6); },
  MAM: g => { g.fill('#e2a812'); g.crescent('#b07e0a',16.4,12,7.4,2.8,0,6.4).crescent('#f6f6f2',16.4,12,6.8,2.8,0,6.2); },
  HAW: g => { g.h([Wh,'#c8102e','#012169',Wh,'#c8102e','#012169',Wh,'#c8102e']); g.union(0,0,16.8,12); },
  BER: g => { g.fill('#d7141a'); g.line('#f2c12e',-2,-1.4,38,25.4,9.4); bear(at(g,18,12.2,1.05,33.7),'#161616','#d7141a'); },
  LOR: g => { g.fill('#f2c12e'); g.line('#c8102e',-2,-1.4,38,25.4,7.4);
    for (const t of [0.24,0.5,0.76]){ const x=-2+40*t, y=-1.4+26.8*t; eagle(at(g,x,y,1,33.7),Wh,0,0,0.36); } },
  DAC: g => { g.fill('#3a1a4a'); const s='#c8ccd2', r='#c8102e';
    g.line(Au,9,13,9,23.6,1.2);
    const pts: Pt[]=[]; for (let i=0;i<=10;i++){ const t=i/10; pts.push([12+t*22, 10.6+Math.sin(t*Math.PI*2.2)*3.2]); } curve(g,s,pts,3.6,1);
    g.ellipse(s,9.4,10,3.6,2.6).poly(s,[[6,8.4],[2.4,9.6],[6,10.6]]).poly(s,[[6.4,11.2],[3,13.6],[7.2,12.6]]).poly(s,[[9.6,7.8],[11,4.4],[12.2,8]]);
    g.line(r,5.4,10.8,3,11.8,0.7).dot('#161616',8.4,8.6);
    for (let t=0.15;t<0.9;t+=0.15){ const x=12+t*22, y=10.6+Math.sin(t*Math.PI*2.2)*3.2; g.line('#8c939c',x,y-1.4*(1.1-t),x,y+1.4*(1.1-t),0.5); } },
  GAU: g => { g.fill('#2d5a27'); boar(at(g,19,11.6,1.15),'#c98b3a','#f3ead2'); g.line('#c98b3a',19.4,19.6,19.4,24,1.2).rect('#c98b3a',13,19.4,13,1.2); },
  SAS: g => { g.fill('#9e1b25'); const p='#4b1e66', y=Au;
    g.poly(p,[[0,0],[36,0],[18,12]]).poly(p,[[0,24],[36,24],[18,12]]);
    g.star(y,18,12,10,2.6,4).ring(y,18,12,3.2,4.2).disc('#9e1b25',18,12,3.2).disc(y,18,12,1.4);
    for (const x of [2,34]) g.line(y,x,3,x,21,1); },
  ASY: g => { g.fill('#24418c'); const y=Au, d='#16285a';
    const wing: Pt[]=[[15,8.4],[3.4,7],[2.4,8.6],[4.6,9.4],[3,10.8],[5.6,11.4],[4.6,12.6],[15,12]];
    g.poly(y,wing).poly(y,mir(wing,18)).poly(y,[[15.6,12.4],[20.4,12.4],[22,18.6],[14,18.6]]);
    for (const x of [7,10,13]){ g.line(d,x,8.6,x,11.6,0.5); g.line(d,36-x,8.6,36-x,11.6,0.5); }
    for (const x of [16.6,18,19.4]) g.line(d,x,13.4,x+(x-18)*0.5,18.4,0.5);
    g.disc(y,18,9.6,3.4).ring(d,18,9.6,2.2,2.8);
    curve(g,y,[[15.4,12.6],[11.6,15.6],[10.2,18.6]],0.9,0.8); curve(g,y,[[20.6,12.6],[24.4,15.6],[25.8,18.6]],0.9,0.8); },
  MNG: g => { g.fill('#c8102e'); g.disc('#f2c12e',12.4,11,4.6).crescent('#e8e8ee',24.4,11,4.4,1.8,-0.6,3.8); g.rect('#f2c12e',0,20.6,HI_W,1.2); },
  AST: g => { g.fill('#0a3d91'); const y=Au;
    g.rect(y,16.8,3.6,2.4,17.4).rect(y,10.4,7.8,15.2,2.4);
    g.poly(y,[[15.8,2.2],[20.2,2.2],[18,4.6]]).poly(y,[[15.8,22.4],[20.2,22.4],[18,19.8]]).poly(y,[[9,6.8],[9,11.2],[11.4,9]]).poly(y,[[27,6.8],[27,11.2],[24.6,9]]);
    g.line(y,12,10,12,12.4,0.5).line(y,24,10,24,12.4,0.5);
    g.art({ '#':y },['.#.','#.#','###','#.#','#.#'],10.5,12.6).art({ '#':y },['.#.','#.#','#.#','#.#','#.#'],22.5,12.6);
    g.disc(y,18,9,1.6).disc('#c8102e',18,9,0.8); },
  // ----- kingdoms of legend -----
  KRK: g => { g.fill('#0f4c5c'); const p='#7a3e9d', l='#a868c8';
    for (let i=0;i<6;i++){ const x0=13.4+i*1.85, side=x0<18 ? -1 : 1, spread=(i-2.5)*2.6;
      curve(g,p,[[x0,9],[x0+spread*0.6,13.6],[x0+spread*1.2+side*1.4,17.6],[x0+spread*1.5,20.6],[x0+spread*1.5-side*1.6,22]],1.9,0.7); }
    g.ellipse(p,18,6.4,4.6,4.8).ellipse(l,16.6,4.6,1.4,2).disc('#ffd23f',16.2,8.2,0.9).disc('#ffd23f',19.8,8.2,0.9).dot('#161616',15.7,7.7).dot('#161616',19.3,7.7); },
  PHX: g => { g.fill('#4a0c12'); const o='#ff8a1f', y='#ffd23f';
    const wing: Pt[]=[[16.6,10],[7.4,1.6],[8.8,5.4],[4.6,4.6],[8,8.4],[3.8,9],[9.4,12.2],[16.6,13.6]];
    g.poly(o,wing).poly(o,mir(wing,18)).poly(o,[[16.4,14.4],[12,22.6],[15.4,19.6],[18,23.6],[20.6,19.6],[24,22.6],[19.6,14.4]]);
    g.ellipse(o,18,11.6,2.3,4).disc(o,18,6.6,1.8).poly(o,[[17,5.2],[18,1.6],[19,5.2]]).poly(o,[[16.4,5.8],[14.8,3],[17.4,5]]).poly(o,[[19.6,5.8],[21.2,3],[18.6,5]]);
    const inner: Pt[]=[[16.6,11],[10.6,5.4],[11.4,8],[9,8.4],[11.6,11],[16.6,12.6]];
    g.poly(y,inner).poly(y,mir(inner,18)).ellipse(y,18,12,1.2,2.6).poly(y,[[17,15],[18,20.6],[19,15]]).dot('#4a0c12',17.4,6); },
  HYD: g => { g.fill('#1f3a2a'); const c='#58b06a', r='#d0213c';
    g.ellipse(c,18,21.6,8,4); curve(g,c,[[14.6,19],[11.6,13],[10.6,7.4]],2.4,1.6); curve(g,c,[[18,18.4],[18.8,11],[17.8,4.8]],2.6,1.7); curve(g,c,[[21.4,19],[24.4,13],[25.4,7.4]],2.4,1.6);
    for (const [x,y,d] of [[10.6,6.8,-1],[17.8,4.2,-1],[25.4,6.8,1]] as number[][]){ rell(g,c,x+d*0.8,y,2.2,1.3,d*-12); g.dot(r,x+d*0.6-0.5,y-1); g.line(r,x+d*2.8,y+0.2,x+d*4,y+0.8,0.5); }
    for (let x=12;x<25;x+=2.6) g.poly('#3e8a50',[[x,18.6],[x+1.2,17],[x+2.4,18.6]]); },
  UNI: g => { g.fill('#2a4d9a'); const w=Wh, m='#c9b8f0';
    g.poly(w,[[17.4,24],[27,24],[24.4,13],[21.6,6.6],[16.4,6.8],[14.4,9.6]]);
    rell(g,w,13.6,10.4,4.8,2.4,32).disc(w,10.4,12.8,1.7).poly(w,[[17.4,5.6],[18.4,2.6],[19.6,6]]);
    g.poly(Au,[[15.2,6.4],[16.8,5.6],[11,0.4]]); for (const t of [0.3,0.55,0.8]) g.line('#b8860b',16-t*4.6,6-t*4.4,15.4-t*4.6,5-t*4.6,0.4);
    curve(g,m,[[19.6,4.6],[22.4,7.6],[24.6,12.4],[26.2,17],[27.8,23]],1.8,1.4); curve(g,m,[[20.4,6],[23.2,10.4],[25,15.4]],1,0.8);
    g.dot('#1a1a3a',13.6,8.6).dot('#8a90b0',9.6,13); },
  BEA: g => { g.fill('#d9cfb8'); const b='#3b2416';
    g.ellipse(b,18,15.4,5.6,4.4).ellipse(b,18,18,4,2.6);
    for (const [x,y,r] of [[11.4,9.8,1.9],[15.2,6.8,2.1],[20.8,6.8,2.1],[24.6,9.8,1.9]] as number[][]){ g.disc(b,x,y,r); g.poly(b,[[x-0.8,y-r+0.4],[x+(x-18)*0.08,y-r-2],[x+0.8,y-r+0.4]]); }
    g.rect('#8a1a14',0,22.6,HI_W,1.4).rect('#8a1a14',0,0,HI_W,1.4); },
  TSK: g => { g.fill('#9fb6c8'); const b='#4a3a2e', iv='#f3ead2';
    g.rect(Wh,0,20.6,HI_W,3.4);
    g.ellipse(b,20,12.6,7.6,5).disc(b,15.6,8.4,3.6).disc(b,12.2,9.2,3.2);
    curve(g,b,[[9.8,10.8],[8.4,15],[9,19.4]],2,1.2);
    for (const x of [14.6,17.6,22.6,25.4]) g.rect(b,x,15,2.4,6);
    for (let x=13;x<28;x+=1.6) g.poly(b,[[x,16.4],[x+0.8,18.6],[x+1.6,16.4]]);
    curve(g,iv,[[11,13.6],[8.6,16.6],[9.6,18.8],[12.2,17.8]],1.1,0.8); g.dot('#161616',11.4,8.4); },
  SWN: g => { g.fill('#1f7a8c'); const w=Wh, l='#4fb0c0';
    g.ellipse(w,19.6,15.6,6.6,3.2).poly(w,[[16,14],[27.4,7.4],[27.4,14],[22,16.6]]).poly(w,[[25.6,14.4],[29.6,12.4],[26.8,15.6]]);
    curve(g,w,[[14.6,15],[12.2,11],[12.8,7.2],[14.4,5.6]],1.7,1.5); g.disc(w,14,5.4,1.4).poly('#f08a24',[[13,4.8],[10.4,5.9],[13,6.4]]).dot('#161616',14.1,4.6);
    for (const y of [20.4,22.6]) g.shape(l,(x,yy) => Math.abs(yy-y-Math.sin(x*0.9)*0.5)<0.45, 0,y-1,36,y+1); },
  FOX: g => { g.fill('#2e5a2e'); const o='#e0712a', w='#f6efe2', k='#161616';
    curve(g,o,[[21.6,19.6],[26.4,19],[29,15],[27.8,10.6]],2.6,3.6); g.disc(w,27.6,10,1.9);
    g.ellipse(o,19,15.6,4,5.2).disc(o,15,7.8,2.8).line(o,16.4,9.4,18.4,12,2.6).poly(o,[[13,7.2],[9.6,8.8],[13,9.8]]);
    g.poly(o,[[13.6,5.8],[14.2,2.2],[16.2,5.4]]).poly(o,[[16,6],[18.2,3],[18.2,6.8]]).dot(k,14,2.8).dot(k,17.4,3.6);
    g.ellipse(w,16.4,12.6,1.5,2.6).poly(w,[[12.6,8.8],[10,9],[13.4,10]]).dot(k,9.4,8.4).dot(k,14.2,7);
    g.line(o,16.4,18.4,16,22.6,1.3).line(o,18.6,19,18.8,22.6,1.3).line(k,15.4,22.6,16.8,22.6,0.6); },
  SCR: g => { g.fill('#1f3f8f'); const y=Au, l='#16306a';
    g.disc('#d9531e',18,3.8,2.6);
    const wing: Pt[]=[[15,10.6],[4.6,8],[3.6,10.2],[5.8,11.8],[4.2,13.6],[6.6,14.6],[15,14.6]];
    g.poly(y,wing).poly(y,mir(wing,18)); for (const x of [6.6,9.4,12.2]){ g.line(l,x,10,x+1,14,0.5); g.line(l,36-x,10,35-x,14,0.5); }
    g.ellipse(y,18,8,2.1,1.4).ellipse(y,18,10.6,3.2,1.8).ellipse(y,18,15.6,3.8,4.2).line(l,18,11.6,18,19.6,0.6);
    for (const [a,b] of [[16,18.6],[20,18.6]] as Pt[]) g.line(y,a,b,a+(a-18)*1.4,b+2.6,0.9);
    g.line(y,16.4,7.4,15.4,5.6,0.7).line(y,19.6,7.4,20.6,5.6,0.7); },
  SCP: g => { g.fill('#d9b26a'); const k='#1a1208';
    g.ellipse(k,18,13.4,2.6,3.8).ellipse(k,18,8.8,2.3,1.6);
    for (const s of [-1,1]){ const X=(x: number) => 18+s*x;
      g.line(k,X(1.6),8.4,X(4.6),6,1.2).line(k,X(4.6),6,X(6.4),3.4,1.1).poly(k,[[X(5.4),2.6],[X(8.6),1.2],[X(7.8),3.6]]).poly(k,[[X(6.6),4],[X(9),3.8],[X(7.4),5.2]]);
      for (let i=0;i<4;i++){ const y=10.6+i*1.6; path(g,k,[[X(2),y],[X(5),y-0.8+i*0.4],[X(6.6),y+1.4+i*0.5]],0.75); } }
    curve(g,k,[[18,17],[18.4,20],[21.4,21.8],[24.6,20.4],[25,17.2],[23.4,15.4]],1.8,1.1).poly(k,[[22.4,14.2],[24.6,14.6],[23,16.4]]);
    g.dot('#c8102e',17,8).dot('#c8102e',18.4,8); },
  SPI: g => { g.fill('#0d0d12'); const w='#c9cbd4', r='#c41a2a';
    for (let i=0;i<8;i++){ const a=i*Math.PI/4+0.2; g.line(w,18,12,18+Math.cos(a)*20,12+Math.sin(a)*14,0.9); }
    for (const R of [3.6,6.8,10.4]) for (let i=0;i<8;i++){ const a=i*Math.PI/4+0.2, b=a+Math.PI/4;
      g.line(w,18+Math.cos(a)*R*1.25,12+Math.sin(a)*R*0.9,18+Math.cos(b)*R*1.25,12+Math.sin(b)*R*0.9,0.8); }
    for (const s of [-1,1]) for (let i=0;i<4;i++){ const y=10.4+i*1.2; path(g,r,[[18+s*1.2,y],[18+s*3.6,y-2+i*0.8],[18+s*5,y+0.6+i*0.8]],0.85); }
    g.ellipse(r,18,13,1.9,2.6).disc(r,18,9.8,1.3).dot('#ffd23f',17.5,14); },
  BNE: g => { g.fill('#1b1622'); const b='#e8e0c8', k='#1b1622';
    g.disc(b,18,11.4,5.8).rect(b,14.6,14.4,6.8,4.4).disc(b,15.4,18.2,0.9).disc(b,20.6,18.2,0.9);
    g.ellipse(k,15.6,11.8,1.6,1.8).ellipse(k,20.4,11.8,1.6,1.8).poly(k,[[18,13.4],[17,15.4],[19,15.4]]);
    for (const x of [15.8,17.4,19,20.6]) g.rect(k,x-0.3,16.6,0.6,2.2);
    crown(g,Au,12.6,1.6,10.8,4.6,'#7a2fb8'); },
  SPR: g => { g.fill('#2f4a2a'); const r='#c8202a', w='#efe6cf';
    g.rect('#4a7a3a',0,20.6,HI_W,3.4);
    g.poly(w,[[15.6,11],[20.4,11],[21.4,21],[14.6,21]]);
    g.shape(r,(x,y) => y<=11.4 && ((x-18)/9.2)**2+((y-11.4)/7.6)**2<=1, 8,3,28,12);
    for (const [x,y,rr] of [[14,7.4,1.3],[19.6,5.6,1.2],[23,8.6,1],[16.6,10,0.8],[11.4,10,0.8]] as number[][]) g.disc(w,x,y,rr);
    g.rect('#b8a98a',11,11.2,14,0.7);
    g.poly(w,[[6.6,17],[8.4,17],[8.6,21],[6.4,21]]).shape(r,(x,y) => y<=17.2 && ((x-7.5)/3)**2+((y-17.2)/2.6)**2<=1, 4,14,11,18);
    g.poly(w,[[27.4,16.4],[29.2,16.4],[29.4,21],[27.2,21]]).shape(r,(x,y) => y<=16.6 && ((x-28.3)/3.4)**2+((y-16.6)/3)**2<=1, 24,13,32,17); },
  ANV: g => { g.fill('#6e1a14'); const s='#c0c4ca', d='#8a8f98', h='#e2b41e';
    g.line(h,9.4,22,25.4,5,1.9).line(h,26.6,22,10.6,5,1.9);
    for (const [x,y,a] of [[24.6,5.8,43.3],[11.4,5.8,-43.3]] as number[][]){ const t=at(g,x,y,1,a); t.rect(s,-4,-1.8,8,3.6); t.rect(d,-4,1,8,0.8); t.rect(d,-4,-1.8,1.2,3.6); }
    g.disc(h,9.4,22,1.3).disc(h,26.6,22,1.3).disc('#c8102e',18,13.4,1.7).ring(h,18,13.4,1.7,2.5); },
  TRE: g => { g.fill('#e9d9a6'); const gr='#2e5e2a', br='#6b4a22';
    g.ring(gr,18,12,9.2,10.4);
    g.rect(br,17,8.6,2,6.8);
    for (const [x,y] of [[11.4,8.4],[14,5],[18,3.6],[22,5],[24.6,8.4],[14.6,9.4],[21.4,9.4],[18,7.4]] as Pt[]) g.disc(gr,x,y,2.6);
    for (const s of [-1,1]){ curve(g,br,[[18,15],[18+s*3,17.4],[18+s*6,19.6]],1.2,0.6); curve(g,br,[[18,15.4],[18+s*1.6,18.4],[18+s*2.6,21.2]],1,0.6); curve(g,br,[[17.6+s*0.4,9.4],[18+s*3.4,7.4]],0.9,0.6); }
    for (const [x,y] of [[13.4,6.4],[22.4,6.6],[17.4,4.6],[11.8,9.6],[23.8,9.8]] as Pt[]) g.dot('#c8102e',x,y); },
  HRG: g => { g.fill('#1b2450'); const y=Au, gl='#bfe3f2';
    g.poly(gl,[[13.6,4.6],[22.4,4.6],[18.6,12],[17.4,12]]).poly(gl,[[13.6,19.4],[22.4,19.4],[18.6,12],[17.4,12]]);
    g.poly('#f2c12e',[[15.4,7.4],[20.6,7.4],[18.4,11.6],[17.6,11.6]]).poly('#f2c12e',[[14.4,19.4],[21.6,19.4],[18,15.4]]).line('#f2c12e',18,11.6,18,19,0.6);
    g.rect(y,11.2,2.4,13.6,2.2).rect(y,11.2,19.4,13.6,2.2).line(y,12.6,4.4,12.6,19.6,1.1).line(y,23.4,4.4,23.4,19.6,1.1);
    for (const [x,yy] of [[5,5],[31,5],[5,19],[31,19]] as Pt[]) g.star(Wh,x,yy,1.6,0.5,4); },
  THS: g => { g.fill('#efe9da'); const p='#7b3fa0', gr='#4a7a3a', d='#2e5a28';
    g.line(gr,18,13.6,18,22.6,1.4);
    for (const s of [-1,1]) g.poly(gr,[[18,18.6],[18+s*7,14.4],[18+s*5,16.6],[18+s*8,17],[18+s*5.4,18.8],[18+s*6.8,20.4],[18,20.6]]);
    g.poly(p,[[14.4,8.8],[14.6,3.4],[16.2,6.4],[18,2.4],[19.8,6.4],[21.4,3.4],[21.6,8.8]]);
    g.ellipse(gr,18,11.4,3.6,2.9);
    for (let x=15.4;x<21;x+=1.6) g.line(d,x,9.4,x+1.6,13.6,0.45).line(d,x+1.6,9.4,x,13.6,0.45); },
  LHT: g => { g.fill('#1d3557'); const w=Wh, r='#c8102e', b='#f6e27a';
    g.poly(b,[[16.2,6.2],[1.6,3],[1.6,9.6]]).poly(b,[[19.8,6.2],[34.4,3],[34.4,9.6]]);
    g.poly(w,[[15.4,8.4],[20.6,8.4],[21.8,20.4],[14.2,20.4]]);
    g.shape(r,(x,y) => ((y>=10.6 && y<12.8) || (y>=15.2 && y<17.6)), 14,10,22,18).poly('#1d3557',[[15.4,8.4],[14.2,20.4],[0,20.4],[0,8.4]]).poly('#1d3557',[[20.6,8.4],[21.8,20.4],[36,20.4],[36,8.4]]);
    g.rect('#f2c12e',16.2,4.6,3.6,3.6).rect('#161616',15.4,8,5.2,0.8).poly(r,[[15.6,4.8],[18,1.8],[20.4,4.8]]);
    g.rect('#2a6fa8',0,20.4,HI_W,3.6); g.shape(w,(x,y) => Math.abs(y-21.6-Math.sin(x*0.8)*0.6)<0.5, 0,20,36,23); },
  CMP: g => { g.fill('#13294b'); const go='#e2b41e', dk='#a67c12', s='#c9ced6', sd='#8c939c';
    g.ring(go,18,12,6.2,7);
    for (let i=0;i<4;i++){ const a=(-45+i*90)*Math.PI/180, tx=18+Math.cos(a)*8.2, ty=12+Math.sin(a)*8.2;
      for (const [d,c] of [[-1,s],[1,sd]] as [number,string][]){ const b=a+d*Math.PI/4; g.poly(c,[[tx,ty],[18,12],[18+Math.cos(b)*2.8,12+Math.sin(b)*2.8]]); } }
    for (let i=0;i<4;i++){ const a=(-90+i*90)*Math.PI/180, L=i%2 ? 13 : 11.4, tx=18+Math.cos(a)*L, ty=12+Math.sin(a)*L;
      for (const [d,c] of [[-1,go],[1,dk]] as [number,string][]){ const b=a+d*Math.PI/4; g.poly(c,[[tx,ty],[18,12],[18+Math.cos(b)*3.4,12+Math.sin(b)*3.4]]); } }
    g.disc('#13294b',18,12,1.1).disc(go,18,12,0.6); },
  WHT: g => { g.fill('#3d6b35'); const y='#e8b923', d='#b8860b';
    for (let i=-3;i<=3;i++){ const tx=18+i*2.6, ty=5.6+Math.abs(i)*0.9; g.line(y,18,15,tx,ty,0.8); lens(g,y,tx-i*0.2,ty+2.4,tx+i*0.12,ty-2.2,1.8); }
    for (let i=-3;i<=3;i++) g.line(y,18,15.6,18+i*1.4,22.4,0.8);
    g.rect(d,15.2,14.2,5.6,1.8); },
  BEE: g => { g.fill('#f2a51a'); const d='#d18a0c', k='#161616', w='#eaf6ff';
    for (let j=0;j<5;j++) for (let i=0;i<8;i++){ const cx=i*5.2+(j%2)*2.6, cy=j*4.5; hex(g,d,cx,cy,3,0.7); }
    rell(g,w,13.6,8.4,3.8,2,-20); rell(g,w,22.4,8.4,3.8,2,20);
    g.ellipse('#ffd23f',18,15,3.6,4.8); for (const y of [13,15.6,18.2]) g.rect(k,14,y,8,1.2);
    g.disc(k,18,9.4,2.4).disc(k,18,6.2,1.7).poly(k,[[17.2,19.6],[18.8,19.6],[18,21.8]]).line(k,17.2,5,15.6,2.6,0.5).line(k,18.8,5,20.4,2.6,0.5); },
  HRS: g => { g.fill('#5fa8d3'); for (const y of [18,20.4]) g.line('#e6f2fa',2,y,12,y-0.6,0.9); horse(at(g,19,11.4,1.12),Wh,'gallop','#dfe8f0'); },
  BLA: g => { g.fill('#7a1018'); const s='#dfe4ea', sd='#9aa3ad', y=Au, w='#f4f1e8', wd='#c9c2b0';
    for (const sg of [-1,1]){ const X=(x: number) => 18+sg*x;
      g.poly(w,[[X(1.6),16.4],[X(5),11.6],[X(9.6),7],[X(14.6),4.4],[X(13.2),7.6],[X(15),8.4],[X(12.2),10.8],[X(13.6),12],[X(10),14],[X(10.6),15.4],[X(6),16.6]]);
      g.line(wd,X(4.4),14.4,X(11.6),8.4,0.6).line(wd,X(6.4),15.2,X(11.4),12.2,0.6); }
    g.poly(s,[[16.9,4.4],[18,1.2],[19.1,4.4],[19.1,16],[16.9,16]]).line(sd,18,4.4,18,15.4,0.6);
    g.rect(y,12.4,16,11.2,1.7).disc(y,12.4,16.85,1.1).disc(y,23.6,16.85,1.1).rect('#6b4a22',17.1,17.7,1.8,3.4).disc(y,18,21.9,1.4); },
  AXE: g => { g.fill('#2a2a2e'); const h='#8a5a2b', s='#c0c4ca', d='#8a8f98', r='#c8102e';
    g.line(h,9,22.4,25.4,4.4,1.7).line(h,27,22.4,10.6,4.4,1.7);
    const blade: Pt[]=[[0,-2],[2.6,-3.8],[5,-4.2],[5.8,-1],[5.2,3.4],[3.4,2.2],[1.6,0.6],[0,0.6]];
    for (const [x,y,a,m] of [[24.4,5.6,42.4,false],[11.6,5.6,-42.4,true]] as [number,number,number,boolean][]){ const t=at(g,x,y,1,a,m); t.poly(s,blade); t.line(d,5,-3.6,5.4,2.4,0.7); }
    g.disc(r,18,13.6,1.7).ring(Au,18,13.6,1.7,2.4); },
  BOW: g => { g.fill('#2d5a27'); const b='#c99a5b', s='#efe6cf', m='#c0c4ca', w=Wh, sh='#8a5a2b';
    g.ring(b,25.6,12,10.2,12.4,(x) => x<17.6); g.line(s,16.2,2.2,25,12,0.7).line(s,16.2,21.8,25,12,0.7);
    g.line(sh,25,12,7.4,12,1.3).poly(m,[[8.4,9.8],[3.6,12],[8.4,14.2]]);
    for (const dx of [0,2.2]){ g.poly(w,[[25-dx,12],[28.4-dx,9.4],[27.4-dx,12]]).poly(w,[[25-dx,12],[28.4-dx,14.6],[27.4-dx,12]]); } },
  GRL: g => { g.fill('#1d3c7a'); const y=Au, w=Wh;
    for (let i=0;i<12;i++){ const a=i*Math.PI/6; g.line('#f6e6a8',18+Math.cos(a)*3,4.4+Math.sin(a)*3,18+Math.cos(a)*4.6,4.4+Math.sin(a)*4.6,0.6); }
    g.disc(w,18,4.4,2.2);
    g.poly(y,[[12.4,7.4],[23.6,7.4],[21.2,12.4],[19,13.6],[17,13.6],[14.8,12.4]]).rect(y,17.2,13.4,1.6,5).ellipse(y,18,15.6,1.6,0.9).poly(y,[[13.4,20.6],[22.6,20.6],[20.2,18.2],[15.8,18.2]]);
    g.dot('#c8102e',15.4,8.6).dot('#c8102e',19.6,8.6).dot('#2e9a4a',17.5,9.6); },
  RUN: g => { g.fill('#4a5560'); const c='#7fd4ff', d='#2e3a44';
    g.ring(c,18,12,7.4,9);
    for (let i=0;i<8;i++){ const a=i*Math.PI/4, x=18+Math.cos(a)*8.2, y=12+Math.sin(a)*8.2;
      g.line(d,x-Math.sin(a)*0.1,y-0.7,x,y+0.7,0.45); if (i%2) g.line(d,x-0.6,y-0.2,x+0.6,y+0.4,0.45); }
    g.line(c,18,6.8,18,17.4,1.5).line(c,18,11,14.4,7.2,1.4).line(c,18,11,21.6,7.2,1.4); },
  TRI: g => { g.fill('#0f6b6b'); const y=Au;
    for (let k=0;k<3;k++){ const a=(-90+k*120)*Math.PI/180, cx=18+Math.cos(a)*5, cy=12+Math.sin(a)*5, pts: Pt[]=[];
      for (let i=0;i<=24;i++){ const t=i/24, r=4.2-t*3.4, th=a+Math.PI+t*Math.PI*2.3; pts.push([cx+Math.cos(th)*r, cy+Math.sin(th)*r]); }
      curve(g,y,pts,1.5,1.1); }
    g.disc(y,18,12,1.4); },
  SVN: g => { g.fill('#0d2b5c'); for (let i=0;i<7;i++){ const a=(-90+i*360/7)*Math.PI/180; g.star(Wh,18+Math.cos(a)*11,12+Math.sin(a)*8.2,2.8,0.9,4); }
    g.star(Au,18,12,5.2,2.4,7); },
  MTN: g => { g.fill('#3a6ea5'); const m='#6b7a8c', d='#4f5d6e', w=Wh;
    g.poly(d,[[-2,22],[8,9.6],[18,22]]).poly(d,[[18,22],[28,8.6],[38,22]]).poly(m,[[5,22],[18,3.6],[31,22]]);
    g.poly(w,[[14.3,9],[18,3.6],[21.7,9],[19.8,8],[18,9.6],[16.2,8]]).poly(w,[[6.1,12.2],[8,9.6],[9.9,12.2],[8,11.2]]).poly(w,[[25.8,11.6],[28,8.6],[30.2,11.6],[28,10.6]]);
    g.rect('#2e6b3a',0,21.6,HI_W,2.4).star(Au,31,4,1.8,0.75); },
  VOL: g => { g.fill('#1a1214'); const c='#4a3a36', o='#ff6a1a', y='#ffd23f';
    g.disc('#3a3034',11,5,2.4).disc('#3a3034',24.6,4.4,2.6).disc('#3a3034',20,2.4,2);
    flame(g,o,18,10,6,9); flame(g,y,18,9.6,3,5);
    g.poly(c,[[3,24],[14.6,9.4],[21.4,9.4],[33,24]]).rect(o,14.6,9.4,6.8,0.9);
    curve(g,o,[[16,10],[14.4,14],[12.6,18.4],[11.6,23.6]],1,0.7); curve(g,o,[[20.4,10],[21.6,15],[23.8,19],[24.6,23.6]],1,0.7); },
  CMT: g => { g.fill('#14143a'); for (const [x,y] of [[4,4],[9,15],[30,19],[33,12],[13,3],[22,22],[28,3]] as Pt[]) g.dot('#e6e6ff',x,y);
    g.poly('#2f4fa8',[[25.6,4.4],[27.8,9.6],[4,23],[2,19]]).poly('#7fb4ff',[[25.4,5.4],[27,8.8],[9,19.8],[7.4,17.8]]).poly('#eaf4ff',[[25.4,6],[26.4,8.4],[15,15.4],[14.2,14.2]]);
    g.disc('#fff6c8',26,7,2.6).disc(Wh,26,7,1.6); },
  LOT: g => { g.fill('#1f7a5a'); const p='#f2a0c0', d='#d9608c', y=Au;
    lens(g,d,18,18,7.4,12.6,4); lens(g,d,18,18,28.6,12.6,4);
    lens(g,p,18,18.4,18,3.4,5.4); lens(g,p,18,18,10.6,7.6,4.4); lens(g,p,18,18,25.4,7.6,4.4);
    g.ellipse(d,18,18.4,5.8,1.9);
    for (const yy of [20.8,22.6]) g.line(y,18-(yy-18)*3,yy,18+(yy-18)*3,yy,0.7); },
  TGR: g => { g.fill('#e07a1a'); const k='#161616', d='#8a2a0a';
    for (const o of [-6,0,6]){ lens(g,d,23.4+o+0.6,2.6+0.6,12.6+o+0.6,21.4+0.6,2.8); lens(g,k,23.4+o,2.6,12.6+o,21.4,2.6); } },
  FTH: g => { g.fill('#20304a'); const C=['#eef2f6','#c9dff0','#eef2f6'], q='#7c8794';
    [-34,0,34].forEach((a,i) => { const t=a*Math.PI/180, bx=18, by=22.8, tx=18+Math.sin(t)*17.4, ty=22.8-Math.cos(t)*17.4;
      lens(g,C[i],bx+(tx-bx)*0.3,by+(ty-by)*0.3,tx,ty,4.2); g.line(q,bx,by,tx-(tx-bx)*0.06,ty-(ty-by)*0.06,0.7);
      const mx=bx+(tx-bx)*0.62, my=by+(ty-by)*0.62, nx=Math.cos(t), ny=Math.sin(t); g.line('#20304a',mx+nx*0.7,my+ny*0.7,mx+nx*2.6+Math.sin(t)*0.8,my+ny*2.6-Math.cos(t)*0.8,0.6); }); },
  WHL: g => { g.fill('#0b2545'); const c='#8da9c4', l='#c9d8e6', w=Wh;
    g.ellipse(c,16,13,11,4.4).line(c,25,12,30,8,3).poly(c,[[28.4,6],[33.6,3.2],[32,7],[34.6,9],[30.6,9]]);
    g.ellipse(l,13,15.4,7.6,1.6).dot('#0b2545',8.4,12);
    for (const dx of [-1.2,0,1.2]) g.line(w,9.6,8.2,9.6+dx*1.6,4.4,0.6);
    g.shape('#1e4a7a',(x,y) => Math.abs(y-21.4-Math.sin(x*0.7)*0.8)<0.7, 0,19,36,24); },
  FSH: g => { g.fill('#1b3f73'); const s='#c9d3dc', d='#1b3f73';
    for (const m of [false,true]){ const f=at(g,m ? 15.4 : 20.6,m ? 16 : 8,1,0,m);
      f.ellipse(s,0,0,5.2,2.4).poly(s,[[5.6,0],[9,-3.2],[8.2,0],[9,3.2]]).poly(s,[[-1.6,-2],[1,-4.2],[2.4,-2]]).poly(s,[[0,2],[1.6,3.6],[2.2,2]]).dot(d,-3.8,-0.9);
      f.line(d,-2.4,-1.8,-2.4,1.8,0.6); } },
  CRL: g => { g.fill('#13607c'); const c='#ff7f6a', d='#e05a48';
    const br=(x: number, y: number, a: number, L: number, w: number, n: number) => { const t=a*Math.PI/180, ex=x+Math.sin(t)*L, ey=y-Math.cos(t)*L; g.line(n%2 ? c : d,x,y,ex,ey,w);
      if (n>0){ br(ex,ey,a-28,L*0.72,w*0.75,n-1); br(ex,ey,a+24,L*0.68,w*0.75,n-1); } else g.disc(c,ex,ey,w*0.7); };
    br(18,23,0,6,2.2,3); br(9,23,-12,4.6,1.6,2); br(27,23,14,4.6,1.6,2);
    crown(g,Au,14.2,1.2,7.6,4.2,'#13607c'); g.rect('#e8d5a0',0,22.6,HI_W,1.4); },
  ELM: g => { g.rect('#c8102e',0,0,18,12).rect('#1f5fd0',18,0,18,12).rect('#3d7a35',0,12,18,12).rect('#dfe8f0',18,12,18,12); const w=Wh, k='#20304a';
    const tri=(c: string, x: number, y: number, up: boolean, bar: boolean) => { const s=up ? 1 : -1; path(g,c,[[x,y-s*3.4],[x+3.4,y+s*2.4],[x-3.4,y+s*2.4],[x,y-s*3.4]],1);
      if (bar) g.line(c,x-2.4,y+s*0.4,x+2.4,y+s*0.4,0.9); };
    tri(w,9,6,true,false); tri(w,27,6,false,false); tri(w,9,18,false,true); tri(k,27,18,true,true);
    g.disc(Au,18,12,2.4).disc('#20304a',18,12,1.2); },
  DUN: g => { g.fill('#e9a23b'); const a='#c97a2b', b='#a65a1f';
    g.disc('#fff1c2',25,7,3.4);
    g.shape(a,(x,y) => y>15-Math.sin(x*0.22+0.6)*2.6, 0,9,36,24).shape(b,(x,y) => y>19.4-Math.sin(x*0.3+2)*2, 0,14,36,24);
    for (const [x,y,L] of [[3,9,9],[8,12.4,7],[24,13,8]] as number[][]) g.line('#f6d6a0',x,y,x+L,y-0.4,0.6); },
  RKH: g => { g.fill('#1b2b4a'); const w='#eef0f2', d='#9aa3ad';
    for (let i=0;i<12;i++) g.rect(i%2 ? '#0e1830' : w,i*3,21.6,3,2.4);
    g.rect(w,12,18.6,12,3).rect(w,13.4,16.6,9.2,2).poly(w,[[14.6,9.4],[21.4,9.4],[22.2,16.6],[13.8,16.6]]).rect(w,13,6.8,10,2.8);
    for (const x of [13,16.8,20.6]) g.rect(w,x,4.2,2.4,2.8);
    g.rect(d,13.8,16,8.4,0.6).rect(d,13,9,10,0.6).rect(Au,12,18.6,12,0.7); },
  SCL: g => { g.fill('#1d3c7a'); const y=Au;
    g.rect(y,17.2,4,1.6,15).poly(y,[[12.6,21],[23.4,21],[20,18.6],[16,18.6]]).rect(y,7.4,5.4,21.2,1.4).disc(y,18,3.6,1.3);
    for (const x of [8.6,27.4]){ g.line(y,x,6.2,x-2.4,13.4,0.55).line(y,x,6.2,x+2.4,13.4,0.55);
      g.shape(y,(px,py) => py>=13.2 && ((px-x)/3.6)**2+((py-13.2)/1.9)**2<=1, x-4,13,x+4,16); } },
  OAK: g => { g.fill('#e7d7a7'); const gr='#3d6b2a', l='#8ab060', b='#7a4b22', c='#4a2e14';
    for (let i=0;i<5;i++){ const t=(i+0.5)/5, x=8+t*14, y=20-t*14, s=i%2 ? 1 : -1; g.disc(gr,x+s*2.2,y+s*1.6,2.8-i*0.2).disc(gr,x-s*1.6,y-s*2.2,2.4-i*0.2); }
    g.disc(gr,22.4,5.6,2).line(gr,9,19.4,22,6,3.4).line(l,7,21.6,22.6,5.4,0.6);
    g.ellipse(b,27.4,17,2.6,3.4).ellipse(c,27.4,13.6,3.1,1.8).line(c,27.4,12,28.2,10.2,0.7);
    for (const x of [25.6,27.4,29.2]) g.dot('#6b4a2a',x-0.5,13); },
  ECL: g => { g.fill('#3a0d12'); g.star(Au,18,12,9.4,4.6,16).star('#f6d24a',18,12,7.2,5,16,-78.75).disc('#0a0a0a',18,12,5.2).ring('#ffe9a8',18,12,5.2,5.7).disc(Wh,21.6,8.4,1); },
  GLS: g => { g.fill('#151a2e'); const C=['#c8102e','#1f5fd0','#e2b41e','#2e9a4a'], k='#151a2e';
    g.shape(k,(x,y) => Math.hypot(x-18,y-12)<=10.2, 7,1,29,23);
    for (let i=0;i<8;i++){ const a0=i*Math.PI/4, a1=a0+Math.PI/4;
      g.shape(C[i%4],(x,y) => { const d=Math.hypot(x-18,y-12); let th=Math.atan2(y-12,x-18); if (th<0) th+=Math.PI*2; return d>=3.4 && d<=9.4 && th>=a0 && th<a1; }, 7,1,29,23); }
    for (let i=0;i<8;i++){ const a=i*Math.PI/4; g.line(k,18+Math.cos(a)*3,12+Math.sin(a)*3,18+Math.cos(a)*9.6,12+Math.sin(a)*9.6,0.8); }
    g.ring(k,18,12,6,6.7).ring('#8c939c',18,12,9.4,10.4).disc(Au,18,12,2.6).disc(k,18,12,1); },
  TWR: g => { g.fill('#2a1f5a'); const t='#b9b0d8', d='#8a80b0', r='#5a3fa0';
    for (const [x,y] of [[5,5],[9,14],[30,6],[27,16],[4,20],[32,21]] as Pt[]) g.star('#f6e6a8',x,y,1.3,0.45,4);
    g.poly(t,[[15.6,9.4],[20.4,9.4],[21.4,22.4],[14.6,22.4]]).rect(t,14.6,8.2,6.8,1.4).poly(r,[[14.2,8.4],[21.8,8.4],[18,1.6]]);
    g.line(d,16.2,11,15.8,22,0.5).rect('#ffd23f',17.2,12.4,1.6,2.2).rect('#ffd23f',17.2,17,1.6,2).star(Au,18,1.4,1.6,0.6,5); },
  BAT: g => { g.fill('#4a1f5c'); const m='#e8e2d0', k='#120c14';
    g.disc(m,18,12,7);
    const wing: Pt[]=[[17,10],[11,6.4],[4,7.6],[6,9.6],[5,12],[8.4,11.4],[9.4,14.4],[12,12.6],[14.2,15.4],[17,13.4]];
    g.poly(k,wing).poly(k,mir(wing,18)).ellipse(k,18,12,1.8,3.2).disc(k,18,8.8,1.6).poly(k,[[16.8,8],[16.8,5.8],[17.8,7.6]]).poly(k,[[19.2,8],[19.2,5.8],[18.2,7.6]]);
    g.dot('#d0213c',16.9,8.4).dot('#d0213c',18.1,8.4); },
  MSK: g => { g.fill('#6a1b3a'); const go=Au, si='#cfd3d8', bg='#6a1b3a';
    const mask=(c: string, cx: number, cy: number, smile: boolean, tilt: number) => { const t=at(g,cx,cy,1,tilt);
      t.shape(c,(x,y) => (x/4.6)**2+((y+0.6)/5.6)**2<=1 && y>-4.8);
      t.ellipse(bg,-1.9,-1.4,1.3,0.8).ellipse(bg,1.9,-1.4,1.3,0.8);
      t.shape(bg,(x,y) => { const yy=smile ? 1.6+(x*x)/7 : 3.2-(x*x)/7; return Math.abs(x)<2.6 && Math.abs(y-yy)<0.5; }); };
    mask(si,22.4,12.6,false,14); mask(go,13.6,11,true,-14);
    curve(g,'#c8102e',[[9,6],[6,4],[4,6.6]],0.8); curve(g,'#c8102e',[[27,7.6],[30,6],[32,8.4]],0.8); },
  TRT: g => { g.fill('#1f5fa0'); const sh='#2e6b3a', pl='#5a9a4a', sk='#8ab060';
    for (const [x,y,a] of [[12.4,7.6,-40],[23.6,7.6,40],[13,16.6,30],[23,16.6,-30]] as number[][]) rell(g,sk,x,y,3.6,1.5,a);
    g.ellipse(sk,18,4.4,1.8,2).ellipse(sk,18,19.6,0.9,1.6);
    g.ellipse(sh,18,12,6,7); hex(g,pl,18,12,2.2); for (let i=0;i<6;i++){ const a=(i*60+30)*Math.PI/180; hex(g,pl,18+Math.cos(a)*4,12+Math.sin(a)*4.6,1.6); }
    g.dot('#161616',17,3.6).dot('#161616',18.4,3.6); },
  VIN: g => { g.fill('#f0e6cf'); const p='#5a2a6a', dk='#2e1238', l='#9a5aaa', gr='#4a7a2e';
    curve(g,gr,[[3,5.4],[9,3.6],[16,4.8],[23,3.4],[31,5.2]],1); curve(g,gr,[[27,4.6],[29,7.2],[27.6,9],[26,8]],0.7);
    g.poly(gr,[[19,4.6],[24.4,5.6],[26,10.6],[21.8,11.4],[19.6,8.4]]).line('#3a5a22',19,4.6,24.4,10,0.6);
    const rows=[4,4,3,2,1]; rows.forEach((n,j) => { for (let i=0;i<n;i++){ const x=18-(n-1)*1.7+i*3.4, y=8.6+j*2.9; g.disc(dk,x,y,1.75).disc(p,x,y,1.4).dot(l,x-1,y-1); } });
    g.line(gr,18,4.8,18,7,0.9); },
};


/* ---------- from the fine render to pixels ---------- */
type Out = { w: number; h: number; pal: string[]; rows: string[]; symH: boolean; symV: boolean };
function toPixels(px: string[]): Out {
  const N=RW*RH, tot=new Map<string, number>();
  for (const c of px) tot.set(c,(tot.get(c) ?? 0)+1);
  let hs=0, vs=0;
  for (let y=0;y<RH;y++) for (let x=0;x<RW;x++){ const c=px[y*RW+x]; if (c===px[y*RW+RW-1-x]) hs++; if (c===px[(RH-1-y)*RW+x]) vs++; }
  const symH=hs/N>0.992, symV=vs/N>0.992, w=HI_W, h=HI_H, cell: string[]=new Array(w*h);
  for (let cy=0;cy<h;cy++) for (let cx=0;cx<w;cx++){
    const n=new Map<string, number>();
    for (let y=0;y<SS;y++) for (let x=0;x<SS;x++){ const c=px[(cy*SS+y)*RW+cx*SS+x]; n.set(c,(n.get(c) ?? 0)+1); }
    let best='', bn=-1; for (const [c,k] of n) if (k>bn || (k===bn && tot.get(c)! < tot.get(best)!)){ best=c; bn=k; }
    cell[cy*w+cx]=best;
  }
  if (symH) for (let y=0;y<h;y++) for (let x=0;x<w/2;x++) cell[y*w+w-1-x]=cell[y*w+x];
  if (symV) for (let y=0;y<h/2;y++) for (let x=0;x<w;x++) cell[(h-1-y)*w+x]=cell[y*w+x];
  const pal=[...new Set(cell)], key='abcdefghijklmnop', rows: string[]=[];
  for (let y=0;y<h;y++){ let r=''; for (let x=0;x<w;x++) r+=key[pal.indexOf(cell[y*w+x])]; rows.push(r); }
  return { w, h, pal, rows, symH, symV };
}
/** The 12×8 flag of a v197 realm, from the same drawing: each pixel the colour covering most of its 36×36 block, except that an emblem
    covering at least 30% of a block of the field wins it (so a thin charge does not vanish), symmetric where the big one is. */
function toSmall(px: string[], big: Out): string[] {
  const B=RW/12, tot=new Map<string, number>(); for (const c of px) tot.set(c,(tot.get(c) ?? 0)+1);
  let field='', fn=-1; for (const [c,k] of tot) if (k>fn){ field=c; fn=k; }
  const cell: string[]=new Array(96);
  for (let cy=0;cy<8;cy++) for (let cx=0;cx<12;cx++){
    const n=new Map<string, number>();
    for (let y=0;y<B;y++) for (let x=0;x<B;x++){ const c=px[(cy*B+y)*RW+cx*B+x]; n.set(c,(n.get(c) ?? 0)+1); }
    const by=[...n].sort((a,b) => b[1]-a[1] || tot.get(a[0])!-tot.get(b[0])!);
    cell[cy*12+cx]=by[0][0]===field && by[1] && by[1][1]>=B*B*0.3 ? by[1][0] : by[0][0];
  }
  if (big.symH) for (let y=0;y<8;y++) for (let x=0;x<6;x++) cell[y*12+11-x]=cell[y*12+x];
  if (big.symV) for (let y=0;y<4;y++) for (let x=0;x<12;x++) cell[(7-y)*12+x]=cell[y*12+x];
  return cell;
}
const out: Record<string, Out> = {}, small: Record<string, string[]> = {};
for (const [code,f] of Object.entries({ ...HI, ...HI197 })){ const g=new HiFlag(); f(g); out[code]=toPixels(g.px); if (code in HI197) small[code]=toSmall(g.px,out[code]); }
const fs = await import('node:fs');
fs.writeFileSync(process.argv[2],JSON.stringify(out));
if (process.argv[3]) fs.writeFileSync(process.argv[3],JSON.stringify(small));   // (the v197 realms' 12×8 flags, for core/countries.ts)
console.log(Object.keys(out).length,'flags');
