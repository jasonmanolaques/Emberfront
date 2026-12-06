/* ---------- the flags of the kingdoms of the past and of legend, drawn at full size (v139) ----------
   Run:  node --experimental-strip-types tools/flags/legend.ts <out.json>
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
const out: Record<string, Out> = {};
for (const [code,f] of Object.entries(HI)){ const g=new HiFlag(); f(g); out[code]=toPixels(g.px); }
const fs = await import('node:fs');
fs.writeFileSync(process.argv[2],JSON.stringify(out));
console.log(Object.keys(out).length,'flags');
