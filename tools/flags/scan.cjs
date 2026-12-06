/* ---------- the flags of the countries of today, scanned from real flags (v139) ----------
   Run:  node tools/flags/scan.cjs <dir of 3:2 flag SVGs> <realms.json> <out.json>
   The SVGs are country-flag-icons' 3x2 set (MIT; npm pack country-flag-icons). realms.json lists each realm's code, kind and the colours
   of its 12×8 flag (the game's official colours). Each flag is rendered 12 times finer than its pixel grid with no blending (crisp
   edges), its colours reduced to those covering a real share of it, and each pixel given the colour covering most of its 12×12 block
   (a tie goes to the rarer colour, so details survive). A flag mirror-symmetric at full size (left-right, top-bottom) is made exactly
   symmetric in pixels, and its colours are matched to the game's own. Flags whose stripes cannot share 24 rows evenly get a grid of
   their own, scaled to the same 3:2 box when shown. A few small emblems that cannot survive the reduction are drawn on top, centred
   on the grid (OVERLAYS). */
const { chromium } = require('playwright'); const fs=require('fs');
const [dir, realmsPath, outPath]=process.argv.slice(2), realms=JSON.parse(fs.readFileSync(realmsPath,'utf8'));
const SIZE={ US:[58,39], GR:[40,27], CU:[38,25], LV:[38,25] };   // 13 stripes of 3 pixels, 9 of 3, 5 of 5
// symmetric in life, but drawn a little off in the source: mirrored all the same (left-right, top-bottom)
const FORCE_H=new Set(['LB','KG','KE','MA','ET']), FORCE_V=new Set(['TR','DK','KG']);
const rgb=h => [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const dist=(a,b) => { const A=rgb(a), B=rgb(b), rm=(A[0]+B[0])/2; return (2+rm/256)*(A[0]-B[0])**2+4*(A[1]-B[1])**2+(3-rm/256)*(A[2]-B[2])**2; };

/** Paints a shape onto the grid g (w×h hex strings): a pixel takes colour c when most of it is inside. */
function paint(g, w, h, c, inside){
  for (let y=0;y<h;y++) for (let x=0;x<w;x++){ let n=0; for (let j=0;j<8;j++) for (let i=0;i<8;i++) if (inside(x+(i+0.5)/8,y+(j+0.5)/8)) n++; if (n>=32) g[y*w+x]=c; }
}
/** A picture in letters at (x0,y0): each letter a colour of pal (any other leaves the pixel). */
function art(g, w, x0, y0, pal, rows){ rows.forEach((r,y) => { for (let x=0;x<r.length;x++) if (pal[r[x]]) g[(y0+y)*w+x0+x]=pal[r[x]]; }); }
const segD=(x,y,x1,y1,x2,y2) => { const dx=x2-x1, dy=y2-y1, t=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy))); return Math.hypot(x-x1-t*dx,y-y1-t*dy); };
/** A five-pointed star drawn in lines (a pentagram), point up, centred on (cx,cy). */
function pentagram(g, w, h, c, cx, cy, R, lw){
  const p=[0,1,2,3,4].map(i => { const a=(-90+i*72)*Math.PI/180; return [cx+Math.cos(a)*R, cy+Math.sin(a)*R]; });
  paint(g,w,h,c,(x,y) => [0,1,2,3,4].some(i => { const a=p[i], b=p[(i+2)%5]; return segD(x,y,a[0],a[1],b[0],b[1])<=lw/2; }));
}
const STAR5=['....#....','....#....','...###...','#########','.#######.','..#####..','..##.##..','.##...##.','.#.....#.'];   // a five-pointed star, 9×9
const PLUS=['.#.','###','.#.'];
const STAR7=['...#...','.#.#.#.','..###..','#######','..###..','.#.#.#.','...#...'];
const OVERLAYS={
  // the arms: the crown, the shield of Castile, León, Aragon and Navarre, the Pillars of Hercules
  ES: (g,w) => art(g,w,7,7,{ k:'#ad8a00', r:'#aa151b', w:'#ffffff', v:'#7a2e8e', y:'#f1bf00', p:'#d0d0d0' },
    ['...k.kk.k...','...kkkkkk...','kk.rrrwww.kk','.p.rkrwvw.p.','.p.rrrwww.p.','.p.yryrrr.p.','.p.yryrkr.p.','kk..yryr..kk','.....rr.....']),
  // the great star and the four small ones
  CN: (g,w) => { const Y={ '#':'#ffde00' }; for (let y=0;y<16;y++) for (let x=0;x<22;x++) g[y*w+x]='#de2910';
    art(g,w,2,2,Y,STAR5); for (const [x,y] of [[12,1],[15,4],[15,8],[12,11]]) art(g,w,x,y,Y,PLUS); },
  // the Commonwealth star and the Southern Cross
  AU: (g,w) => { const B='#012169', Wt={ '#':'#ffffff' };
    for (let y=12;y<24;y++) for (let x=0;x<18;x++) g[y*w+x]=B; for (let y=0;y<24;y++) for (let x=18;x<36;x++) g[y*w+x]=B;
    art(g,w,6,15,Wt,STAR7); for (const [x,y] of [[26,19],[21,10],[26,3],[30,9]]) art(g,w,x,y,Wt,PLUS); g[13*w+28]='#ffffff'; },
  // the crown and its arc of seven stars
  TJ: (g,w) => { const Y={ '#':'#f8c300' }; art(g,w,14,12,Y,['..#..#..','.#.##.#.','########','########']);
    for (const [x,y] of [[12,13],[12,11],[14,9],[21,9],[23,11],[23,13]]) g[y*w+x]='#f8c300'; g[8*w+17]=g[8*w+18]='#f8c300'; },
  // three red stars on the white, at a quarter, a half and three quarters of the way
  SY: (g,w) => { for (let y=8;y<16;y++) for (let x=0;x<w;x++) g[y*w+x]='#ffffff';
    for (const x of [6,15,24]) art(g,w,x,9,{ '#':'#ce1126' },['..##..','..##..','######','.####.','.####.','##..##']); },
  // the lone star, centred in its square
  CL: (g,w) => { for (let y=0;y<12;y++) for (let x=0;x<w;x++) g[y*w+x]=x<12 ? '#0039a6' : '#ffffff';
    art(g,w,1,1,{ '#':'#ffffff' },['....##....','....##....','...####...','##########','.########.','..######..','..######..','.###..###.','.##....##.','.#......#.']); },
  // the green interlaced star
  MA: (g,w,h) => { paint(g,w,h,'#c1272d',(x,y) => Math.hypot(x-18,y-12.4)<8); pentagram(g,w,h,'#006233',18,12.4,6.6,1.2); },
  // the yellow star on the blue disc
  ET: (g,w,h) => { paint(g,w,h,'#0f47af',(x,y) => Math.hypot(x-18,y-12)<5.6); pentagram(g,w,h,'#fcdd09',18,12.3,4.6,1); },
  // the cedar
  LB: (g,w) => { for (let y=6;y<18;y++) for (let x=0;x<w;x++) g[y*w+x]='#ffffff';
    art(g,w,13,7,{ '#':'#00a651' },['....##....','...####...','..######..','...####...','.########.','..######..','##########','....##....','....##....','....##....']); },
  // the sun's middle: the red roof-ring of a yurt, crossed by its laths
  KG: (g,w,h) => { paint(g,w,h,'#e8112d',(x,y) => Math.hypot(x-18,y-12)<3.4);
    paint(g,w,h,'#ffef00',(x,y) => Math.hypot(x-18,y-12)<3 && (Math.abs(x-16.5)<0.5 || Math.abs(x-19.5)<0.5 || Math.abs(y-10.5)<0.5 || Math.abs(y-13.5)<0.5)); },
  // the civil flag: red, white, red (the arms do not survive this size)
  PE: (g,w,h) => { for (let y=0;y<h;y++) for (let x=0;x<w;x++) g[y*w+x]=x>=12 && x<24 ? '#ffffff' : '#d91023'; },
  // 50 stars, single pixels in 9 rows (6 and 5 by turns), centred in a canton of 29×21: 7 stripes of 3
  US: (g,w,h) => { const B='#3c3b6e', Wt='#ffffff'; for (let y=0;y<21;y++) for (let x=0;x<29;x++) g[y*w+x]=B;
    for (let r=0;r<9;r++) for (let k=r%2;k<11;k+=2) g[(2+r*2)*w+14+(k-5)*2]=Wt; },
  // the Ashoka wheel: a navy ring with its hub, on the middle of the white stripe
  IN: (g,w,h) => { const N='#000080'; paint(g,w,h,N,(x,y) => { const d=Math.hypot(x-18,y-12); return d<=3.7 && d>=2.75; }); paint(g,w,h,N,(x,y) => Math.abs(x-18)<1 && Math.abs(y-12)<1);
    for (const [x,y] of [[17,9],[18,9],[17,14],[18,14],[15,11],[15,12],[20,11],[20,12]]) g[y*w+x]=N; },
  // the crescent and twelve stars (rows of 3, 4 and 5) in the blue stripe
  UZ: (g,w,h) => { const Wt='#ffffff'; paint(g,w,h,Wt,(x,y) => Math.hypot(x-5,y-4)<=3 && Math.hypot(x-6.3,y-4)>2.45);
    for (const [y,xs] of [[1,[14,16,18]],[3,[12,14,16,18]],[5,[10,12,14,16,18]]]) for (const x of xs) g[y*w+x]=Wt; },
  // the Southern Cross: four red stars, white-edged
  NZ: (g,w,h) => { for (const [cx,cy] of [[27,19],[24,11],[31,10],[27,5]]){
    for (const [dx,dy] of [[0,-2],[-1,-1],[0,-1],[1,-1],[-2,0],[-1,0],[0,0],[1,0],[2,0],[-1,1],[0,1],[1,1],[0,2]]) g[(cy+dy)*w+cx+dx]='#ffffff';
    for (const [dx,dy] of [[0,-1],[-1,0],[0,0],[1,0],[0,1]]) g[(cy+dy)*w+cx+dx]='#c8102e'; } },
};

(async () => {
  const b=await chromium.launch(), p=await b.newPage(), out={};
  for (const k of realms){
    if (k.kind!=='country') continue;
    const svg=fs.readFileSync(`${dir}/${k.code}.svg`,'utf8').replace('<svg ','<svg shape-rendering="crispEdges" preserveAspectRatio="none" ');
    const [w,h]=SIZE[k.code] ?? [36,24];
    const r=await p.evaluate(async ({ svg, w, h }) => {
      const B=12, W=w*B, H=h*B;
      const img=new Image(); img.src='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg))); await img.decode();
      const c=document.createElement('canvas'); c.width=W; c.height=H; const g=c.getContext('2d'); g.drawImage(img,0,0,W,H);
      const d=g.getImageData(0,0,W,H).data, N=W*H, cnt=new Map(), px=new Int32Array(N);
      for (let i=0;i<N;i++){ const v=(d[i*4]<<16)|(d[i*4+1]<<8)|d[i*4+2]; px[i]=v; cnt.set(v,(cnt.get(v)||0)+1); }
      const pal=[...cnt.entries()].filter(([,n]) => n>=N*0.0015).sort((a,b) => b[1]-a[1]).slice(0,12).map(e => e[0]);
      const rgb=v => [v>>16&255,v>>8&255,v&255];
      const dist=(a,b) => { const A=rgb(a), Bc=rgb(b), rm=(A[0]+Bc[0])/2; return (2+rm/256)*(A[0]-Bc[0])**2+4*(A[1]-Bc[1])**2+(3-rm/256)*(A[2]-Bc[2])**2; };
      const near=new Map(), map=v => { let r=near.get(v); if (r===undefined){ let bd=Infinity; for (let j=0;j<pal.length;j++){ const dd=dist(v,pal[j]); if (dd<bd){ bd=dd; r=j; } } near.set(v,r); } return r; };
      const q=new Uint8Array(N); for (let i=0;i<N;i++) q[i]=map(px[i]);
      const tot=new Array(pal.length).fill(0); for (let i=0;i<N;i++) tot[q[i]]++;
      let hs=0, vs=0; for (let y=0;y<H;y++) for (let x=0;x<W;x++){ const i=y*W+x; if (q[i]===q[y*W+W-1-x]) hs++; if (q[i]===q[(H-1-y)*W+x]) vs++; }
      const cell=[];
      for (let cy=0;cy<h;cy++) for (let cx=0;cx<w;cx++){
        const n=new Array(pal.length).fill(0);
        for (let y=0;y<B;y++) for (let x=0;x<B;x++) n[q[(cy*B+y)*W+cx*B+x]]++;
        let best=0; for (let j=1;j<n.length;j++) if (n[j]>n[best] || (n[j]===n[best] && tot[j]<tot[best])) best=j;
        cell.push(best);
      }
      return { pal:pal.map(v => '#'+v.toString(16).padStart(6,'0')), cell, symH:hs/N>0.992, symV:vs/N>0.992, hsc:hs/N, vsc:vs/N };
    }, { svg, w, h });
    // the colours: each matched to the nearest of the game's own for this flag, two never to the same one
    const used=[...new Set(r.cell)], refs=k.ref, colour={}, taken=new Map();
    for (const j of used){ let bd=Infinity, best=null; for (const c of refs){ const dd=dist(r.pal[j],c); if (dd<bd){ bd=dd; best=c; } }
      if (best && bd<30000 && (!taken.has(best) || taken.get(best).d>bd)){ if (taken.has(best)) colour[taken.get(best).j]=r.pal[taken.get(best).j]; taken.set(best,{ j, d:bd }); colour[j]=best; } else colour[j]=r.pal[j]; }
    let g=r.cell.map(j => colour[j]);
    r.symH ||= FORCE_H.has(k.code); r.symV ||= FORCE_V.has(k.code);
    if (r.symH) for (let y=0;y<h;y++) for (let x=0;x<w/2;x++) g[y*w+w-1-x]=g[y*w+x];
    if (r.symV) for (let y=0;y<h/2;y++) for (let x=0;x<w;x++) g[(h-1-y)*w+x]=g[y*w+x];
    if (OVERLAYS[k.code]) OVERLAYS[k.code](g,w,h);
    const pal=[...new Set(g)], key='abcdefghijklmnop', rows=[];
    for (let y=0;y<h;y++){ let s=''; for (let x=0;x<w;x++) s+=key[pal.indexOf(g[y*w+x])]; rows.push(s); }
    out[k.code]={ w, h, pal, rows, symH:r.symH, symV:r.symV };
  }
  fs.writeFileSync(outPath,JSON.stringify(out)); console.log(Object.keys(out).length,'flags'); await b.close();
})();
