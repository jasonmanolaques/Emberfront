/* ---------- countries: the kingdoms are real countries, each with its flag and capital ----------
   A flag is painted on a 12×8 grid of pixels by a few strokes (stripes, a cross, a disc...);
   its kingdom colour is taken from the flag. The capital (latitude, longitude) is where the
   kingdom is founded on the real-world maps (sim/realmap.ts). */

export const FLAG_W = 12, FLAG_H = 8;

/** A flag being painted: 12×8 colours, row by row. */
export class FlagGrid {
  px: string[] = new Array(FLAG_W*FLAG_H).fill('#ffffff');
  set(c: string, x: number, y: number){ if (x>=0 && y>=0 && x<FLAG_W && y<FLAG_H) this.px[y*FLAG_W+x]=c; }
  rect(c: string, x: number, y: number, w: number, h: number){ for (let j=y;j<y+h;j++) for (let i=x;i<x+w;i++) this.set(c,i,j); }
  fill(c: string){ this.rect(c,0,0,FLAG_W,FLAG_H); return this; }
  /** Horizontal stripes, top to bottom (with weights, unequal ones). */
  h(cols: string[], w: number[]=cols.map(() => 1)){ const W=w.reduce((a,b) => a+b,0); let acc=0;
    cols.forEach((c,i) => { const y0=Math.round(acc/W*FLAG_H); acc+=w[i]; this.rect(c,0,y0,FLAG_W,Math.round(acc/W*FLAG_H)-y0); }); return this; }
  /** Vertical stripes, hoist to fly. */
  v(cols: string[], w: number[]=cols.map(() => 1)){ const W=w.reduce((a,b) => a+b,0); let acc=0;
    cols.forEach((c,i) => { const x0=Math.round(acc/W*FLAG_W); acc+=w[i]; this.rect(c,x0,0,Math.round(acc/W*FLAG_W)-x0,FLAG_H); }); return this; }
  /** A Scandinavian cross (with a narrower one of another colour inside). */
  nordic(bg: string, cross: string, inner?: string){
    this.fill(bg); this.rect(cross,3,0,3,FLAG_H); this.rect(cross,0,2,FLAG_W,3);
    if (inner){ this.rect(inner,4,0,1,FLAG_H); this.rect(inner,0,3,FLAG_W,1); }
    return this;
  }
  disc(c: string, cx: number, cy: number, r: number){ for (let y=0;y<FLAG_H;y++) for (let x=0;x<FLAG_W;x++) if ((x+0.5-cx)**2+(y+0.5-cy)**2<=r*r) this.set(c,x,y); return this; }
  /** A triangle from the hoist, reaching `w` pixels in. */
  tri(c: string, w: number){ for (let y=0;y<FLAG_H;y++){ const d=Math.min(y+0.5,FLAG_H-y-0.5)/(FLAG_H/2); this.rect(c,0,y,Math.round(w*d),1); } return this; }
  /** A centred cross (the Swiss kind). */
  plus(c: string, cx=6, cy=4, a=2){ this.rect(c,cx-1,cy-a,2,a*2); this.rect(c,cx-a,cy-1,a*2,2); return this; }
  /** A diagonal cross, corner to corner. */
  saltire(c: string){ for (let x=0;x<FLAG_W;x++){ const y=Math.floor(x*FLAG_H/FLAG_W); this.set(c,x,y); this.set(c,x,FLAG_H-1-y); } return this; }
  /** A small star: a dot with arms. */
  star(c: string, x: number, y: number, big=false){ this.set(c,x,y); if (big){ this.set(c,x+1,y); this.set(c,x,y+1); this.set(c,x+1,y+1); } return this; }
  /** The crescent and star of the Turkish kind, centred at (cx,cy). */
  crescent(c: string, bg: string, cx: number, cy: number, star=true){
    this.disc(c,cx,cy,2.4); this.disc(bg,cx+0.9,cy,1.9);
    if (star){ this.set(c,cx+2,cy-1); this.set(c,cx+2,cy); this.set(c,cx+3,cy-1); this.set(c,cx+3,cy); }
    return this;
  }
  /** A picture drawn in letters, a row of 12 for each of the 8 rows: each letter a colour of `pal` (any other leaves the pixel as it is). */
  art(pal: Record<string, string>, rows: string[]){ rows.forEach((r,y) => { for (let x=0;x<r.length;x++){ const c=pal[r[x]]; if (c) this.set(c,x,y); } }); return this; }
  /** The Union Jack, in a canton w×h (the whole flag by default). */
  union(w=FLAG_W, h=FLAG_H){
    const B='#012169', Wt='#ffffff', R='#c8102e';
    this.rect(B,0,0,w,h);
    for (let x=0;x<w;x++){ const y=Math.floor(x*h/w); this.set(Wt,x,y); this.set(Wt,x,h-1-y); }
    for (let x=0;x<w;x+=2){ const y=Math.floor(x*h/w); this.set(R,x,y); this.set(R,x,h-1-y); }
    const cx=Math.floor(w/2), cy=Math.floor(h/2);
    this.rect(Wt,cx-2,0,4,h); this.rect(Wt,0,cy-2,w,4);
    this.rect(R,cx-1,0,2,h); this.rect(R,0,cy-1,w,2);
    return this;
  }
}

export interface Country {
  code: string; name: string;
  kind?: 'historical' | 'fantasy';    // (since v118) a kingdom of the past, or of no world at all; none: a country of today
  era?: string;                       // a historical one's years
  hex: string;                        // the kingdom's colour, from its flag
  cap: [number, number];              // its capital: latitude, longitude
  flag: (g: FlagGrid) => void;
}

const R='#d52b1e', Wh='#ffffff', B='#0039a6', G='#009246', Y='#fcd116', K='#1a1a1a', N='#012169';
const c = (code: string, name: string, hex: string, lat: number, lon: number, flag: (g: FlagGrid) => void): Country => ({ code, name, hex, cap:[lat,lon], flag });

export const COUNTRIES: Country[] = [
  // the Balkans, Anatolia and their neighbours
  c('TR','Turkey','#e0262e',39.93,32.86, g => g.fill('#e30a17').crescent(Wh,'#e30a17',4,4)),
  c('GR','Greece','#3d8ee0',37.98,23.73, g => { for (let y=0;y<8;y++) g.rect(y%2 ? Wh : '#0d5eaf',0,y,12,1); g.rect('#0d5eaf',0,0,5,5); g.rect(Wh,2,0,1,5); g.rect(Wh,0,2,5,1); }),
  c('BG','Bulgaria','#1f9d6b',42.70,23.32, g => g.h([Wh,'#00966e','#d62612'])),
  c('RS','Serbia','#2f4fa0',44.82,20.46, g => { g.h(['#c6363c','#0c4076',Wh]); g.rect('#c6363c',2,2,3,4); g.rect(Wh,3,3,1,2); g.set('#e6b422',3,2); }),
  c('RO','Romania','#f2c81f',44.43,26.10, g => g.v(['#002b7f','#fcd116','#ce1126'])),
  c('HU','Hungary','#3f8a45',47.50,19.04, g => g.h(['#ce2939',Wh,'#477050'])),
  c('HR','Croatia','#2f55b8',45.81,15.98, g => { g.h(['#ff0000',Wh,'#171796']); for (let y=2;y<6;y++) for (let x=5;x<7;x++) g.set((x+y)%2 ? Wh : '#ff0000',x,y); }),
  c('SI','Slovenia','#4f9be0',46.05,14.51, g => { g.h([Wh,'#005ce5','#ed1c24']); g.rect('#005ce5',2,1,3,4); g.set(Wh,3,3); g.set('#ed1c24',2,4); g.set('#ed1c24',4,4); g.set('#fcd116',3,1); }),
  c('BA','Bosnia and Herzegovina','#2b4fbf',43.86,18.41, g => { g.fill('#002395'); for (let y=0;y<8;y++){ const x0=3+Math.round(y*0.75); g.rect('#fecb00',x0,y,10-x0,1); if (y%2===0) g.set(Wh,x0-1,y); } }),
  c('ME','Montenegro','#d4a12a',42.44,19.26, g => { g.fill('#d4af37'); g.rect('#c40308',1,1,10,6); g.rect('#d4af37',5,2,2,4); g.set('#d4af37',4,2); g.set('#d4af37',7,2); }),
  c('AL','Albania','#b0182a',41.33,19.82, g => { g.fill('#e41e20'); g.rect(K,5,1,2,6); g.rect(K,3,2,6,2); g.set(K,2,1); g.set(K,9,1); g.set(K,4,6); g.set(K,7,6); }),
  c('MK','North Macedonia','#f0a81a',42.00,21.43, g => { g.fill('#d20000'); g.saltire('#ffe600'); g.rect('#ffe600',5,0,2,8); g.rect('#ffe600',0,3,12,2); g.disc('#ffe600',6,4,2); }),
  c('XK','Kosovo','#3a64c8',42.67,21.17, g => { g.fill('#244aa5'); g.rect('#d0a650',4,3,4,3); g.set('#d0a650',8,4); for (let k=0;k<6;k++) g.set(Wh,3+k,1); }),
  c('MD','Moldova','#3a6cc9',47.01,28.86, g => { g.v(['#0046ae','#ffd200','#cc092f']); g.rect('#8a5a2b',5,3,2,2); }),
  c('AT','Austria','#e04848',48.21,16.37, g => g.h(['#ed2939',Wh,'#ed2939'])),
  c('SK','Slovakia','#3a63c4',48.15,17.11, g => { g.h([Wh,'#0b4ea2','#ee1c25']); g.rect('#ee1c25',2,2,3,4); g.rect(Wh,3,2,1,3); g.rect(Wh,2,3,3,1); g.rect('#0b4ea2',2,5,3,1); }),
  c('IT','Italy','#2a9a4a',41.90,12.50, g => g.v(['#009246',Wh,'#ce2b37'])),
  c('GE','Georgia','#ece6dc',41.72,44.79, g => { g.fill(Wh); g.rect('#ff0000',5,0,2,8); g.rect('#ff0000',0,3,12,2); for (const [x,y] of [[2,1],[9,1],[2,6],[9,6]]) g.plus('#ff0000',x,y,1); }),
  c('AM','Armenia','#f08a2c',40.18,44.51, g => g.h(['#d90012','#0033a0','#f2a800'])),
  c('SY','Syria','#3c3c44',33.51,36.29, g => { g.h(['#007a3d',Wh,K]); g.set('#ce1126',3,3); g.set('#ce1126',6,3); g.set('#ce1126',9,3); }),
  c('LB','Lebanon','#2d9a4e',33.89,35.50, g => { g.h(['#ed1c24',Wh,'#ed1c24'],[1,2,1]); g.rect('#00a651',5,2,2,4); g.rect('#00a651',4,3,4,2); }),
  c('CY','Cyprus','#d6823a',35.17,33.36, g => { g.fill(Wh); g.rect('#d57800',3,2,6,2); g.rect('#d57800',2,3,3,1); g.set('#4e5b31',4,6); g.set('#4e5b31',7,6); g.set('#4e5b31',5,5); g.set('#4e5b31',6,5); }),
  c('IQ','Iraq','#4c9a40',33.31,44.37, g => { g.h(['#ce1126',Wh,K]); g.rect('#007a3d',3,3,6,1); g.set('#007a3d',4,4); g.set('#007a3d',8,4); }),
  c('UA','Ukraine','#2e6fd1',50.45,30.52, g => g.h(['#0057b7','#ffd700'])),
  c('AZ','Azerbaijan','#22a6c9',40.41,49.87, g => { g.h(['#0092bc','#e4002b','#00af66']); g.crescent(Wh,'#e4002b',5,4,true); }),
  // the rest of Europe
  c('PT','Portugal','#1f7a3a',38.72,-9.14, g => { g.v(['#006600','#ff0000'],[2,3]); g.disc('#ffe900',5,4,2); g.disc('#ff0000',5,4,1.2); g.set(Wh,5,4); }),
  c('ES','Spain','#e8b51a',40.42,-3.70, g => { g.h(['#aa151b','#f1bf00','#aa151b'],[1,2,1]); g.rect('#aa151b',3,3,1,2); g.set('#ad8a00',2,3); g.set('#ad8a00',4,3); }),
  c('FR','France','#2f5fc0',48.86,2.35, g => g.v(['#002395',Wh,'#ed2939'])),
  c('GB','United Kingdom','#24408f',51.51,-0.13, g => g.union()),
  c('IE','Ireland','#2aa65e',53.35,-6.26, g => g.v(['#169b62',Wh,'#ff883e'])),
  c('BE','Belgium','#3a3a3e',50.85,4.35, g => g.v([K,'#fae042','#ed2939'])),
  c('NL','Netherlands','#c0392b',52.37,4.90, g => g.h(['#ae1c28',Wh,'#21468b'])),
  c('LU','Luxembourg','#33a8dd',49.61,6.13, g => g.h(['#ed2939',Wh,'#00a1de'])),
  c('DE','Germany','#d4302c',52.52,13.40, g => g.h([K,'#dd0000','#ffce00'])),
  c('DK','Denmark','#c8102e',55.68,12.57, g => g.nordic('#c8102e',Wh)),
  c('NO','Norway','#b3243a',59.91,10.75, g => g.nordic('#ba0c2f',Wh,'#00205b')),
  c('SE','Sweden','#2a72b5',59.33,18.07, g => g.nordic('#006aa7','#fecc00')),
  c('FI','Finland','#2c5ba8',60.17,24.94, g => g.nordic(Wh,'#003580')),
  c('IS','Iceland','#2e5fb5',64.15,-21.94, g => g.nordic('#02529c',Wh,'#dc1e35')),
  c('EE','Estonia','#2d82d4',59.44,24.75, g => g.h(['#0072ce',K,Wh])),
  c('LV','Latvia','#9e3039',56.95,24.11, g => g.h(['#9e3039',Wh,'#9e3039'],[2,1,2])),
  c('LT','Lithuania','#e3a818',54.69,25.28, g => g.h(['#fdb913','#006a44','#c1272d'])),
  c('PL','Poland','#dc3c4c',52.23,21.01, g => g.h([Wh,'#dc143c'])),
  c('CZ','Czechia','#2d55a0',50.08,14.44, g => { g.h([Wh,'#d7141a']); g.tri('#11457e',6); }),
  c('CH','Switzerland','#d8382a',46.95,7.45, g => { g.fill('#d52b1e'); g.plus(Wh); }),
  c('BY','Belarus','#c8313e',53.90,27.57, g => { g.h(['#c8313e','#4aa657'],[2,1]); g.rect(Wh,0,0,2,8); for (let y=0;y<8;y+=2) g.set('#c8313e',1,y); }),
  c('RU','Russia','#4a6cc4',55.76,37.62, g => g.h([Wh,'#0039a6','#d52b1e'])),
  c('DZ','Algeria','#1f7d45',36.75,3.06, g => { g.v(['#006233',Wh]); g.crescent('#d21034',Wh,6,4); }),
  c('TN','Tunisia','#d7262f',36.81,10.18, g => { g.fill('#e70013'); g.disc(Wh,6,4,2.8); g.crescent('#e70013',Wh,6,4); }),
  c('MA','Morocco','#b0242d',34.02,-6.84, g => { g.fill('#c1272d'); g.rect('#006233',5,2,2,4); g.rect('#006233',4,3,4,1); g.set('#006233',4,5); g.set('#006233',7,5); }),
  c('MT','Malta','#e9e3d8',35.90,14.51, g => { g.v([Wh,'#cf142b']); g.set('#a7a7a7',1,1); }),
  c('AD','Andorra','#2a3fa0',42.51,1.52, g => { g.v(['#10069f','#fedf00','#d50032'],[1,1.2,1]); g.rect('#c7a35a',5,3,2,2); }),
  c('MC','Monaco','#d43a4a',43.73,7.42, g => g.h(['#ce1126',Wh])),
  c('LI','Liechtenstein','#2c4aa6',47.14,9.52, g => { g.h(['#002b7f','#ce1126']); g.rect('#ffd83d',2,1,2,2); g.set('#ffd83d',1,1); g.set('#ffd83d',4,1); }),
  c('SM','San Marino','#69b8e2',43.94,12.45, g => { g.h([Wh,'#5eb6e4']); g.rect('#c8a020',5,3,2,2); g.set('#4a8a3a',5,5); g.set('#4a8a3a',6,5); }),
  c('VA','Vatican City','#f2d23c',41.90,12.45, g => { g.v(['#ffe000',Wh]); g.set('#c9a227',7,3); g.set('#c9a227',8,4); g.set('#a7a7a7',9,3); g.set('#a7a7a7',8,4); g.set('#a7a7a7',9,5); g.set('#c9a227',7,5); g.rect('#c9a227',8,1,1,2); }),
  c('LY','Libya','#25a04c',32.89,13.19, g => { g.h(['#e70013',K,'#239e46'],[1,2,1]); g.crescent(Wh,K,5,4); }),
  c('IL','Israel','#3a6fd8',31.77,35.21, g => { g.fill(Wh); g.rect('#0038b8',0,1,12,1); g.rect('#0038b8',0,6,12,1); for (const [x,y] of [[6,2],[5,3],[7,3],[4,4],[8,4],[5,4],[7,4],[6,5],[4,3],[8,3]]) g.set('#0038b8',x,y); }),
  c('PS','Palestine','#1f8a3c',31.90,35.20, g => { g.h([K,Wh,'#149954']); g.tri('#e4312b',5); }),
  c('JO','Jordan','#3a3a3c',31.95,35.93, g => { g.h([K,Wh,'#007a3d']); g.tri('#ce1126',6); g.set(Wh,1,4); }),
  c('KW','Kuwait','#20a05e',29.37,47.98, g => { g.h(['#007a3d',Wh,'#ce1126']); g.rect(K,0,0,2,8); g.rect(K,2,1,1,6); g.rect(K,3,3,1,2); }),
  c('TM','Turkmenistan','#38a862',37.95,58.38, g => { g.fill('#00843d'); g.rect('#d22630',1,0,3,8); for (let y=0;y<8;y+=2) g.set('#f2a900',2,y); g.crescent(Wh,'#00843d',7,3,false); g.set(Wh,9,2); g.set(Wh,9,4); }),
  c('UZ','Uzbekistan','#3ab0d8',41.30,69.24, g => { g.h(['#0099b5',Wh,'#1eb53a']); g.rect('#ce1126',0,3,12,1); g.rect('#ce1126',0,5,12,1); g.set(Wh,1,1); g.set(Wh,2,0); g.set(Wh,2,2); g.set(Wh,4,1); g.set(Wh,6,1); }),
  c('TJ','Tajikistan','#ebe2cf',38.56,68.79, g => { g.h(['#cc0000',Wh,'#006600'],[2,3,2]); g.rect('#f8c300',5,3,2,1); g.set('#f8c300',4,2); g.set('#f8c300',7,2); g.set('#f8c300',6,2); }),
  c('KG','Kyrgyzstan','#e22a30',42.87,74.59, g => { g.fill('#e8112d'); g.disc('#ffef00',6,4,2.4); g.disc('#e8112d',6,4,1.2); g.set('#ffef00',6,4); }),
  // the world
  c('US','United States','#b23a48',38.90,-77.04, g => { for (let y=0;y<8;y++) g.rect(y%2 ? Wh : '#b22234',0,y,12,1); g.rect('#3c3b6e',0,0,5,4); for (let y=0;y<4;y++) for (let x=y%2;x<5;x+=2) g.set(Wh,x,y); }),
  c('CA','Canada','#d23434',45.42,-75.70, g => { g.v(['#d52b1e',Wh,'#d52b1e'],[1,2,1]); g.rect('#d52b1e',5,2,2,4); g.rect('#d52b1e',4,3,4,1); g.set('#d52b1e',4,2); g.set('#d52b1e',7,2); }),
  c('MX','Mexico','#1f8a4f',19.43,-99.13, g => { g.v(['#006847',Wh,'#ce1126']); g.rect('#8c5a2b',5,3,2,2); g.set('#006847',5,5); g.set('#006847',6,5); }),
  c('BR','Brazil','#2ea24a',-15.79,-47.88, g => { g.fill('#009c3b'); for (let y=0;y<8;y++){ const w=Math.round((1-Math.abs(y+0.5-4)/4)*10); g.rect('#ffdf00',6-w/2|0,y,w,1); } g.disc('#002776',6,4,2); }),
  c('AR','Argentina','#6fa8dc',-34.60,-58.38, g => { g.h(['#74acdf',Wh,'#74acdf']); g.disc('#f6b40e',6,4,1.2); }),
  c('CO','Colombia','#f0c419',4.71,-74.07, g => g.h(['#fcd116','#003893','#ce1126'],[2,1,1])),
  c('PE','Peru','#d22030',-12.05,-77.04, g => g.v(['#d91023',Wh,'#d91023'])),
  c('CL','Chile','#2b50a8',-33.45,-70.67, g => { g.h([Wh,'#d52b1e']); g.rect('#0039a6',0,0,4,4); g.set(Wh,2,2); }),
  c('VE','Venezuela','#f4c51a',10.48,-66.90, g => { g.h(['#ffcc00','#00247d','#cf142b']); for (const x of [3,4,5,6,7,8]) g.set(Wh,x,x===3||x===8 ? 4 : 3); }),
  c('CU','Cuba','#2c58b0',23.11,-82.37, g => { for (let y=0;y<8;y++) g.rect(Math.floor(y/1.6)%2 ? Wh : '#002a8f',0,y,12,1); g.tri('#cf142b',5); g.set(Wh,1,3); g.set(Wh,1,4); }),
  c('NG','Nigeria','#1e8a52',9.08,7.40, g => g.v(['#008751',Wh,'#008751'])),
  c('ET','Ethiopia','#3a9440',9.03,38.74, g => { g.h(['#078930','#fcdd09','#da121a']); g.disc('#0f47af',6,4,1.8); g.set('#fcdd09',6,4); }),
  c('ZA','South Africa','#1a8a5a',-25.75,28.19, g => { g.h(['#e03c31','#001489']); for (const [x,y] of [[0,0],[1,1],[2,2],[0,7],[1,6],[2,5],[0,1],[1,2],[0,6],[1,5]]) g.set('#007749',x,y); g.rect('#007749',2,3,10,2); g.tri('#ffb612',4); g.tri(K,3); }),
  c('KE','Kenya','#a52a2a',-1.29,36.82, g => { g.h([K,Wh,'#bb0000',Wh,'#006600'],[3,1,4,1,3]); g.rect('#bb0000',5,1,2,6); g.rect(K,5,3,2,2); }),
  c('CD','DR Congo','#2a8ff0',-4.32,15.31, g => { g.fill('#007fff'); for (let x=0;x<12;x++){ const y=7-Math.floor(x*8/12); g.set('#f7d618',x,y-1); g.set('#ce1021',x,y); g.set('#f7d618',x,y+1); } g.set('#f7d618',1,1); g.set('#f7d618',2,1); }),
  c('EG','Egypt','#c9a23a',30.04,31.24, g => { g.h(['#ce1126',Wh,K]); g.rect('#c09300',5,3,2,2); }),
  c('SA','Saudi Arabia','#1f7f42',24.71,46.68, g => { g.fill('#006c35'); g.rect(Wh,2,2,8,2); g.rect(Wh,3,5,6,1); }),
  c('IR','Iran','#2aa046',35.69,51.39, g => { g.h(['#239f40',Wh,'#da0000']); g.rect('#da0000',5,3,2,2); }),
  c('PK','Pakistan','#1d6b3a',33.69,73.06, g => { g.v([Wh,'#01411c'],[1,3]); g.crescent(Wh,'#01411c',7,4); }),
  c('IN','India','#ff9933',28.61,77.21, g => { g.h(['#ff9933',Wh,'#138808']); g.disc('#000080',6,4,1.2); g.set(Wh,6,4); }),
  c('CN','China','#de2910',39.90,116.41, g => { g.fill('#de2910'); g.star('#ffde00',2,2,true); g.set('#ffde00',5,1); g.set('#ffde00',6,2); g.set('#ffde00',6,4); g.set('#ffde00',5,5); }),
  c('MN','Mongolia','#c4272f',47.92,106.92, g => { g.v(['#c4272f','#015197','#c4272f']); g.rect('#f9cf02',1,2,2,4); g.set('#f9cf02',1,1); }),
  c('JP','Japan','#f2ece2',35.68,139.69, g => g.fill(Wh).disc('#bc002d',6,4,2.4)),
  c('KR','South Korea','#cd2e3a',37.57,126.98, g => { g.fill(Wh); g.disc('#cd2e3a',6,4,2.2); g.rect('#0047a0',4,4,5,2); g.set('#0047a0',5,6); g.set(K,1,1); g.set(K,10,1); g.set(K,1,6); g.set(K,10,6); g.set(K,2,1); g.set(K,9,6); }),
  c('ID','Indonesia','#d22a2a',-6.21,106.85, g => g.h(['#ce1126',Wh])),
  c('PH','Philippines','#2c4fb0',14.60,120.98, g => { g.h(['#0038a8','#ce1126']); g.tri(Wh,6); g.disc('#fcd116',2,4,1); }),
  c('VN','Vietnam','#da3a2a',21.03,105.85, g => { g.fill('#da251d'); g.rect('#ffff00',5,3,2,2); g.set('#ffff00',6,2); g.set('#ffff00',4,4); g.set('#ffff00',7,4); g.set('#ffff00',5,5); g.set('#ffff00',6,5); }),
  c('TH','Thailand','#2d3a8c',13.76,100.50, g => g.h(['#a51931',Wh,'#2d2a4a',Wh,'#a51931'],[1,1,2,1,1])),
  c('KZ','Kazakhstan','#1fb2c8',51.17,71.45, g => { g.fill('#00afca'); g.disc('#fec50c',6,3.5,1.6); g.rect('#fec50c',0,0,1,8); }),
  c('AU','Australia','#22409a',-35.28,149.13, g => { g.fill('#012169'); g.union(6,4); g.set(Wh,2,6); g.set(Wh,9,1); g.set(Wh,10,4); g.set(Wh,8,3); g.set(Wh,9,6); }),
  c('AF','Afghanistan','#2b2b2b',34.53,69.17, g => g.v([K,'#be0000','#009900'])),
  c('MM','Myanmar','#f0c61e',19.76,96.08, g => { g.h(['#fecb00','#34b233','#ea2839']); g.disc(Wh,6,4,1.6); }),
  c('NZ','New Zealand','#1f3a85',-41.29,174.78, g => { g.fill('#012169'); g.union(6,4); for (const [x,y] of [[9,2],[8,4],[10,4],[9,6]]) g.set('#c8102e',x,y); }),
  c('SD','Sudan','#c03a3a',15.50,32.56, g => { g.h(['#d21034',Wh,K]); g.tri('#007229',5); }),
  c('AO','Angola','#c41e30',-8.84,13.23, g => { g.h(['#cc092f',K]); g.rect('#ffcb00',5,3,2,2); }),
  c('ML','Mali','#14b53a',12.64,-8.00, g => g.v(['#14b53a','#fcd116','#ce1126'])),
  c('BO','Bolivia','#d8a51a',-16.49,-68.12, g => g.h(['#d52b1e','#f9e300','#007934'])),
];

/* ---------- kingdoms of the past and of legend (since v118) ----------
   Flags to fly beside the countries of today: realms that were, and realms that never were. They have no capital on the real-world maps
   (those are the countries': COUNTRIES), but they play like any country: a player may take one's flag, a bot may be one. */
const x = (code: string, name: string, hex: string, kind: 'historical' | 'fantasy', era: string, flag: (g: FlagGrid) => void): Country => ({ code, name, hex, cap:[0,0], flag, kind, era });
const H = (code: string, name: string, era: string, hex: string, pal: Record<string, string>, rows: string[]) => x(code,name,hex,'historical',era,g => g.art(pal,rows));
const F = (code: string, name: string, hex: string, pal: Record<string, string>, rows: string[]) => x(code,name,hex,'fantasy','',g => g.art(pal,rows));
const Au='#f2c12e', Rd='#c8102e', Wt='#ffffff', Bk='#161616';

export const HISTORICAL: Country[] = [
  H('BYZ','Byzantine Empire','330–1453','#9b2a4a',{ r:'#a4122c', y:Au },['rrrrryyrrrrr','ryyrryyrryyr','ryrrryyrrryr','yyyyyyyyyyyy','yyyyyyyyyyyy','ryrrryyrrryr','ryyrryyrryyr','rrrrryyrrrrr']),
  H('HRE','Holy Roman Empire','962–1806','#e3b622',{ y:'#f6c900', k:Bk, r:Rd },['yyykyyyykyyy','yykkkyykkkyy','kyykkkkkkyyk','kkkkkkkkkkkk','ykkkkkkkkkky','yyykkkkkkyyy','yyyykyykyyyy','yyykryyrkyyy']),
  H('VEN','Republic of Venice','697–1797','#a3142a',{ r:'#a3142a', y:Au },['rrrrrrrrrrrr','rryyrrrryrrr','ryyyyrryyyrr','rryyyyyyyrrr','rrryyyyyyyrr','rrryrryrryrr','rrryrryrryrr','ryryryryryry']),
  H('GEN','Republic of Genoa','1005–1797','#d0404a',{ w:Wt, r:'#ce1126' },['wwwwwrrwwwww','wwwwwrrwwwww','wwwwwrrwwwww','rrrrrrrrrrrr','rrrrrrrrrrrr','wwwwwrrwwwww','wwwwwrrwwwww','wwwwwrrwwwww']),
  H('CAS','Crown of Castile','1230–1715','#8e2a7e',{ r:'#c60b1e', y:Au, w:Wt, p:'#7b2d8e' },['rrrrrrwwwwww','ryryrrwwppww','ryyyrrwpppww','ryyyrrwwpwww','wwwwwwrrrrrr','wwppwwryryrr','wpppwwryyyrr','wwpwwwryyyrr']),
  H('ARA','Crown of Aragon','1162–1716','#e9b416',{ y:'#fcdd09', r:'#da121a' },['yyyyyyyyyyyy','rrrrrrrrrrrr','yyyyyyyyyyyy','rrrrrrrrrrrr','yyyyyyyyyyyy','rrrrrrrrrrrr','yyyyyyyyyyyy','rrrrrrrrrrrr']),
  H('TEU','Teutonic Order','1190–1525','#d9d4c7',{ w:'#f4f1e8', k:Bk },['wwwwwwwwwwww','wwwwkkkkwwww','wwwwwkkwwwww','wkkwwkkwwkkw','wkkkkkkkkkkw','wkkwwkkwwkkw','wwwwkkkkwwww','wwwwwwwwwwww']),
  H('HOS','Knights Hospitaller','1099–1798','#b0202a',{ r:'#c8102e', w:Wt },['rrrrrwwrrrrr','rrrrrwwrrrrr','rrrrrwwrrrrr','wwwwwwwwwwww','wwwwwwwwwwww','rrrrrwwrrrrr','rrrrrwwrrrrr','rrrrrwwrrrrr']),
  H('MGL','Mongol Empire','1206–1368','#2f6fb8',{ b:'#2f6fb8', y:Au },['bbbbbbbbbbbb','bbbbbyybbbbb','bbbbyyyybbbb','bbbbbyybbbbb','bbbyyyyyybbb','bbbbbyybbbbb','bbbbyyyybbbb','bbbbbbbbbbbb']),
  H('OTT','Ottoman Empire','1299–1922','#9e1b25',{ r:'#b5121b', w:Wt },['rrrrrrrrrrrr','rrrwwwrrrrrr','rrwwrrrrrwrr','rrwwrrrrwwwr','rrwwrrrrrwrr','rrwwrrrrrrrr','rrrwwwrrrrrr','rrrrrrrrrrrr']),
  H('FRA','Kingdom of France','987–1792','#2148a8',{ b:'#1c3d99', y:Au },['bbbbbbbbbbbb','bbybbbbbbybb','byyybbbbyyyb','bbybbbbbbybb','bbbbbybbbbbb','bbbbyyybbbbb','bbbbbybbbbbb','bbbbbbbbbbbb']),
  H('ENG','Kingdom of England','927–1707','#cf142b',{ r:'#cf142b', y:Au },['ryyryyyyyyrr','rryrryrryrrr','rrrrrrrrrrrr','ryyryyyyyyrr','rryrryrryrrr','rrrrrrrrrrrr','ryyryyyyyyrr','rryrryrryrrr']),
  H('SCO','Kingdom of Scotland','843–1707','#1f62b5',{ b:'#005eb8', w:Wt },['wwbbbbbbbbww','bwwbbbbbbwwb','bbbwwbbwwbbb','bbbbwwwwbbbb','bbbbwwwwbbbb','bbbwwbbwwbbb','bwwbbbbbbwwb','wwbbbbbbbbww']),
  H('BUR','Duchy of Burgundy','1032–1482','#c23b3b',{ w:Wt, r:'#c8102e' },['rrwwwwwwwwrr','wrrwwwwwwrrw','wwrrrwwrrrww','wwwwrrrrwwww','wwwwrrrrwwww','wwrrrwwrrrww','wrrwwwwwwrrw','rrwwwwwwwwrr']),
  H('KAL','Kalmar Union','1397–1523','#d8a417',{ y:'#fecb00', r:'#c8102e' },['yyyrrryyyyyy','yyyrrryyyyyy','rrrrrrrrrrrr','rrrrrrrrrrrr','rrrrrrrrrrrr','yyyrrryyyyyy','yyyrrryyyyyy','yyyrrryyyyyy']),
  H('PRU','Kingdom of Prussia','1701–1918','#244a75',{ w:Wt, k:Bk },['kkkkkkkkkkkk','wwwwwkkwwwww','wkkwkkkkwkkw','wwkkkkkkkkww','wwwkkkkkkwww','wwwwkwwkwwww','wwwkkwwkkwww','kkkkkkkkkkkk']),
  H('PLC','Polish–Lithuanian Commonwealth','1569–1795','#c8213f',{ r:'#dc143c', w:Wt, b:'#1e4bb5', y:Au },['rrrrrrrrrrrr','rrrrrrrrrrrr','rrrrrrrrrrrr','wwwwwyywwwww','wwwwwyywwwww','bbbbbbbbbbbb','bbbbbbbbbbbb','bbbbbbbbbbbb']),
  H('JER','Kingdom of Jerusalem','1099–1291','#e0c25a',{ w:Wt, y:'#e8b923' },['wywwwyywwwyw','yyywwyywwyyy','wywwwyywwwyw','wyyyyyyyyyyw','wyyyyyyyyyyw','wywwwyywwwyw','yyywwyywwyyy','wywwwyywwwyw']),
  H('WES','Kingdom of Wessex','519–927','#b8261d',{ r:'#b8261d', y:Au },['rrrrrrrrrrrr','ryyrrrrryyrr','rryyrrryyyyr','rrryyyyyyyrr','rrrryyyyyrrr','rrrryrryyyrr','rrryyrrrryyr','rrrrrrrrrrrr']),
  H('ROM','Roman Empire','27 BC–476','#8e1b1b',{ r:'#8e1b1b', y:Au },['rrrrrrrrrrrr','ryyrrrrrryyr','ryyyryyryyyr','rryyyyyyyyrr','rrrryyyyrrrr','rrrrryyrrrrr','rrrryyyyrrrr','yryryryryryr']),
  H('MAC','Kingdom of Macedon','808–168 BC','#c94f1e',{ r:'#c8102e', y:Au },['rrrryrryrrrr','rryrryyrryrr','rrryyyyyyrrr','ryyyyrryyyyr','ryyyyrryyyyr','rrryyyyyyrrr','rryrryyrryrr','rrrryrryrrrr']),
  H('QIN','Qing Dynasty','1644–1912','#e8c41c',{ y:'#f5c400', b:'#1d4f9c', r:'#d0201c' },['yyyyyyyyyyyy','yrryyyybbyyy','yrryybbbbbyy','yyyybbyybbby','yybbbyyyybby','ybbyyybbbbyy','yyyybbbyyyyy','yyyyyyyyyyyy']),
  H('USR','Soviet Union','1922–1991','#c00000',{ r:'#cc0000', y:'#ffd700' },['rrryrrrrrrrr','rrrrrrrrrrrr','rrryrrryrrrr','rryrrryyyrrr','ryrrrryyrrrr','ryrrryrryrrr','rryyyrrrrrrr','ryrrrrrrrrrr']),
  H('YUG','Yugoslavia','1918–1992','#2f56a0',{ b:'#0c4076', w:Wt, r:'#de0000', y:Au },['bbbbbbbbbbbb','bbbbbyybbbbb','bbbbyrrybbbb','wwwwyrrywwww','wwwwyrrywwww','rrrrryyrrrrr','rrrrrrrrrrrr','rrrrrrrrrrrr']),
  H('AUH','Austria-Hungary','1867–1918','#e0b43a',{ r:'#c8102e', w:Wt, g:'#477050' },['rrrrrrrrrrrr','rrrrrrrrrrrr','rrrrrrrrrrrr','wwwwwwwwwwww','wwwwwwwwwwww','rrrrrrgggggg','rrrrrrgggggg','rrrrrrgggggg']),
  // (since v197: fifty more)
  H('POR','Kingdom of Portugal','1139–1910','#4a78c8',{ a:'#ffffff', b:'#f2c12e', c:'#c8102e', d:'#0b3f9e' },['aaaabbbbaaaa','aaaaccccaaaa','aaaacaacaaaa','aaaacddcaaaa','aaaacaacaaaa','aaaaaccaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('NAV','Kingdom of Navarre','824–1841','#c23a2a',{ a:'#c8102e', b:'#f2c12e' },['abbbbbbbbbba','abbaaaaaabba','aaabbaabbaaa','abaabbbbaaba','abaabbbbaaba','aaabbaabbaaa','abbaaaaaabba','abbbbbbbbbba']),
  H('LEO','Kingdom of León','910–1230','#8a3aa0',{ a:'#ffffff', b:'#f2c12e', c:'#7b2d8e' },['aaaabbaaaaaa','aaaaacaaaaaa','aaaccccacaaa','aaaaccccaaaa','aaacccccaaaa','aaaaacccaaaa','aaaaccccaaaa','aaaaaccaaaaa']),
  H('BOH','Kingdom of Bohemia','1198–1918','#d84040',{ a:'#d7141a', b:'#f2c12e', c:'#ffffff' },['aaaabbaaaaaa','aaaaacccaaaa','aaaccccccaaa','aaaaccccaaaa','aaacccccaaaa','aaaaacccaaaa','aaaaccccaaaa','aaaaaccaaaaa']),
  H('HUN','Kingdom of Hungary','1000–1918','#5f8f5a',{ a:'#ce2939', b:'#ffffff', c:'#f2c12e', d:'#477050' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaaaaaaaaaa','aaaaaccaaaaa','aaaddddddaaa','aaaddddddaaa']),
  H('LIT','Grand Duchy of Lithuania','1236–1795','#b8862a',{ a:'#c1272d', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaababbabaaa','aaabbbbbbaaa','aaabbbbbbaaa','aaabbbbbbaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  H('KRU','Kievan Rus\'','882–1240','#a8322e',{ a:'#9e1b1b', b:'#f2c12e' },['aaaaaaaaaaaa','aaabbbbbbaaa','aaabbbbbbaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  H('PAP','Papal States','754–1870','#e8c840',{ a:'#ffe000', b:'#ffffff', c:'#e0b021', d:'#aeb4be' },['aaaaaabbcbbb','aaaaaabbccbb','aaaaaabbccbb','aaaaaabdbbcb','aaaaaabbdcbb','aaaaaabbcdbb','aaaaaabcbbdb','aaaaaabbbbdb']),
  H('FLO','Republic of Florence','1115–1532','#d85a6a',{ a:'#ffffff', b:'#d0021b' },['aaaaaaaaaaaa','aabbabbabbaa','aaabbbbbbaaa','aaabbbbbbaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaaaaaaaaaa']),
  H('MIL','Duchy of Milan','1395–1797','#2f5aa8',{ a:'#ffffff', b:'#f2c12e', c:'#1f4f9c', d:'#c8102e' },['aaaabbaaaaaa','aaaaccaaaaaa','aaadccccaaaa','aaadacccaaaa','aaaaccaaaaaa','aaaaaccaaaaa','aaaaaaccaaaa','aaaaaacaaaaa']),
  H('PIS','Republic of Pisa','1085–1406','#b8343e',{ a:'#c8102e', b:'#ffffff' },['aaaaabbaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aabbbbbbbbaa','aabbbbbbbbaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaaabbaaaaa']),
  H('RAG','Republic of Ragusa','1358–1808','#d6b0b0',{ w:'#ffffff', r:'#c8102e' },['rrrrrrrrrrrr','wwwwwwwwwwww','wrwrwrrwrrrw','wrwrwrrwrrww','wrrrwrrwrwrw','wwwwwwwwwwww','wwwwwwwwwwww','rrrrrrrrrrrr']),
  H('BAV','Kingdom of Bavaria','1806–1918','#3a9ae0',{ a:'#1f8fdc', b:'#ffffff' },['abababababab','bbbbbbbbbbbb','babababababa','bbbbbbbbbbbb','abababababab','bbbbbbbbbbbb','babababababa','bbbbbbbbbbbb']),
  H('SAX','Kingdom of Saxony','1806–1918','#3c9a48',{ a:'#2e8b3a', b:'#f2c12e', c:'#161616' },['aabbbbbbbbbb','baaabbbbbbbb','bbaaabbbbbbb','bbbbaabbbbbb','cccccaaaaccc','bbbbbbbaaabb','bbbbbbbbbaab','ccccccccccaa']),
  H('HNV','Kingdom of Hanover','1814–1866','#e05a3a',{ a:'#c8102e', b:'#ffffff' },['aaaabaaaaaaa','aaabbbaaaaaa','aaabbbaaaaaa','aaabbbbbbaaa','aaaabbbbbbaa','aaaabbbbabaa','aaaaaabbbaaa','aaaaaaabaaaa']),
  H('BRI','Duchy of Brittany','939–1547','#6a6a78',{ w:'#ffffff', k:'#161616' },['wkwwwkwwwkww','wkwwwkwwwkww','wwwwwwwwwwww','wwwkwwwkwwwk','wwwkwwwkwwwk','wwwwwwwwwwww','wkwwwkwwwkww','wkwwwkwwwkww']),
  H('FLA','County of Flanders','862–1795','#e8c020',{ a:'#fcd116', b:'#161616' },['aaaaaaaaaaaa','aaaabbbabaaa','aaabbbbabaaa','aaaabbbbaaaa','aaabbbbbaaaa','aaaaabbbaaaa','aaaabbbbaaaa','aaaaabbaaaaa']),
  H('IRL','Kingdom of Ireland','1542–1800','#2f6ab0',{ a:'#0e4c92', b:'#f2c12e', c:'#dfe4ea' },['aaaaabaaaaaa','aaaababbaaaa','aaaabccbaaaa','aaaabcbbaaaa','aaaabcbaaaaa','aaaabbaaaaaa','aaaabbaaaaaa','aaaaaaaaaaaa']),
  H('MAN','Kingdom of Mann and the Isles','1079–1265','#d0303c',{ a:'#cf142b', b:'#ffffff' },['aaaaaaaaaaaa','aaaaaabbaaaa','aaaaabbaaaaa','aaababbaaaaa','aaabbbbbaaaa','aaaaaaabaaaa','aaaaaaabaaaa','aaaaaaaaaaaa']),
  H('NTH','Kingdom of Northumbria','654–954','#a85ac0',{ a:'#f2c12e', b:'#6a1b8a' },['abbabbbbabba','abbabbbbabba','abbabbbbabba','abbabbbbabba','abbabbbbabba','abbabbbbabba','abbabbbbabba','abbabbbbabba']),
  H('ISL','Lordship of the Isles','1336–1493','#d8a830',{ a:'#f2c12e', b:'#161616' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','abaaaaaaaaba','abaaabbaaaba','aabbbbbbbbaa','aaabbbbbbaaa','aaaaaaaaaaaa']),
  H('SWE','Swedish Empire','1611–1721','#2a6aa8',{ a:'#005293', b:'#fecb00' },['aaaaaaaaaaaa','aaaabbaabaaa','aaabbbabbbaa','aaaaaaaaaaaa','aaaaaaaaaaaa','aaaaabbbaaaa','aaaaabbbaaaa','aaaaaaaaaaaa']),
  H('TIM','Timurid Empire','1370–1507','#3a52a0',{ a:'#1c2f6b', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaababbabaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('SAF','Safavid Empire','1501–1736','#2a9a4a',{ a:'#1b8a3a', b:'#f08a24', c:'#f6d24a', d:'#dfe4ea', e:'#f2c12e' },['aaaaaabaaaaa','aaaaaccbaaaa','aadaaccaaaaa','aaaeeabaeaaa','aaaeeeeeaaaa','aaaeeeeeaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('CHO','Chola Empire','848–1279','#e08a2a',{ a:'#c8102e', b:'#f2a623' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aabbaaaabaaa','aabbbbbbbaaa','aaabbbbbaaaa','aaabbabbaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('SIA','Kingdom of Siam','1782–1932','#d84a4a',{ a:'#c8102e', b:'#ffffff' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaabbbbbaaaa','aabbbbbbbbaa','aabbbbbbbbaa','aababbbbbbaa','aababbbbbbaa','aaaaaaaaaaaa']),
  H('RYU','Ryukyu Kingdom','1429–1879','#e05a6a',{ a:'#ffffff', b:'#c8102e' },['aaaaaaaaaaaa','aaaaaabaaaaa','aaaabbbbaaaa','aaabbbbbaaaa','aaabbbbbaaaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  H('TOK','Tokugawa Shogunate','1603–1868','#4a4a52',{ a:'#ffffff', b:'#161616' },['aaaaaaaaaaaa','aaaabbbbaaaa','aaababbabaaa','aaaabbbbaaaa','aaabbbbbbaaa','aaabbbbbbaaa','aaaabaabaaaa','aaaaaaaaaaaa']),
  H('INC','Inca Empire','1438–1533','#e0b030',{ b:'#2d6fc2', y:'#f2c12e', d:'#b07a0a' },['bbbbbyybbbbb','bbybyyyybybb','bbbydyydybbb','byyyyyyyyyyb','byyyyddyyyyb','bbbyyyyyybbb','bbybyyyybybb','bbbbbyybbbbb']),
  H('ETH','Ethiopian Empire','1270–1974','#3a9a4a',{ a:'#078930', b:'#1a1a1a', c:'#f2c12e', d:'#fcdd09', e:'#da121a' },['aaaaaaaaaaaa','aabaaaaaaaaa','aaaccaaaaaaa','dddccccccddd','dddcccccdddd','dddeceeceddd','eeeeeeeeeeee','eeeeeeeeeeee']),
  H('CAR','Carthage','814–146 BC','#7a3aa8',{ a:'#5b2a86', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaaaaaaaaaa']),
  H('SPA','Sparta','900–192 BC','#b8303a',{ a:'#b5121b', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaabaabaaaa','aaabbaabbaaa','aaabaaaabaaa','aaabaaaabaaa']),
  H('ATH','Athens','508–322 BC','#5a7a5a',{ a:'#3d5a3a', b:'#7fa35a', c:'#cfd3d8', d:'#ffffff', e:'#8c939c' },['aaaaaaaaaaaa','aabaaccaacaa','aaaaaddaaaaa','aaaaaccaaaaa','aaaaecceaaaa','aaaaecceaaaa','aaaaaccaaaaa','aaaaaaaaaaaa']),
  H('ACH','Achaemenid Empire','550–330 BC','#c8902a',{ a:'#b5121b', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','abbbabbabbba','abbbbbbbbbba','aabbbbbbbbaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  H('EGY','New Kingdom of Egypt','1550–1070 BC','#2f58b0',{ a:'#f2c12e', b:'#1d3f8f', c:'#161616' },['aaaaaaaaaaaa','bbbbbbbbbbbb','bbbaaaaaabbb','bbbbbccbaabb','bbbbbaaabbbb','bbbbbababbbb','bbbbbbbbbbbb','aaaaaaaaaaaa']),
  H('ARM','Kingdom of Armenia','331 BC–428','#b03a3a',{ a:'#9e1b25', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaabbaabbaaa','aaabbaabbaaa','aaabbbbbbaaa','aaaaaaaaaaaa']),
  H('WAL','Principality of Wallachia','1330–1859','#2f50b0',{ a:'#1c3d99', b:'#e8e8e8', c:'#f6d24a', d:'#f2c12e' },['aaaaaaaaaaaa','abaaaaaaacca','aaadddaadaaa','aaaddddddaaa','aaaaddddaaaa','aaaaaddaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('MOL','Principality of Moldavia','1346–1859','#c83a30',{ a:'#b5121b', b:'#f2c12e' },['aaaaaaaaaaaa','aaababbabaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaaabbaabaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  H('ALM','Almohad Caliphate','1121–1269','#d84050',{ a:'#c8102e', b:'#161616', c:'#ffffff' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaabbccaaaa','aaaabbccaaaa','aaaaccbbaaaa','aaaaccbbaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('NAS','Emirate of Granada','1230–1492','#c8902a',{ a:'#f2c12e', b:'#b5121b' },['aabbbbbbbbbb','aaabbbbbbbbb','bbaaabbbbbbb','bbbaaaabbbbb','bbbbbaaaabbb','bbbbbbbaaabb','bbbbbbbbbaaa','bbbbbbbbbbaa']),
  H('MAM','Mamluk Sultanate','1250–1517','#e0b020',{ a:'#e2a812', b:'#f6f6f2' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaabaaaaaaa','aaabbaaaaaaa','aaabbaaaaaaa','aaaabaaaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('HAW','Kingdom of Hawaii','1795–1893','#3a5ab0',{ a:'#ffffff', b:'#c8102e', c:'#012169' },['aaaaaaaaaaaa','aabaabbbbbbb','aabaaccccccc','acaaaaaaaaaa','bbbbbbbbbbbb','cccccccccccc','aaaaaaaaaaaa','bbbbbbbbbbbb']),
  H('BER','Republic of Bern','1191–1798','#e05030',{ a:'#f2c12e', b:'#d7141a', c:'#161616' },['aaaabbbbbbbb','aaaaabbbbbbb','baaaccbbbbbb','bbaacccabbbb','bbbcccccaabb','bbbbccccaaab','bbbbbccaaaaa','bbbbbbbbaaaa']),
  H('LOR','Duchy of Lorraine','959–1766','#e0b828',{ a:'#c8102e', b:'#f2c12e', c:'#ffffff' },['aaabbbbbbbbb','aacaabbbbbbb','baaaaabbbbbb','bbbaacaabbbb','bbbbaacaabbb','bbbbbbaaaaab','bbbbbbbaacaa','bbbbbbbbbaaa']),
  H('DAC','Kingdom of Dacia','82 BC–106','#7a4a8a',{ a:'#3a1a4a', b:'#c8ccd2' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aabbaaaabbaa','abbbbaabaaba','aaaabbbaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('GAU','Gallic Confederation','58–51 BC','#5a8a3a',{ a:'#2d5a27', b:'#c98b3a' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaabbbbbaaa','aaabbbbbbbaa','aabbbbbbbaaa','aaaabbbbbaaa','aaaabbbbbaaa','aaaaaabaaaaa']),
  H('SAS','Sasanian Empire','224–651','#8a3a8a',{ a:'#4b1e66', b:'#f2c12e', c:'#9e1b25' },['aaaaaaaaaaaa','bcaaaaaaaacb','bccaaaaaaccb','bcccbbbbcccb','bcccbbbbcccb','bccaaaaaaccb','bcaaaaaaaacb','aaaaaaaaaaaa']),
  H('ASY','Assyrian Empire','2025–609 BC','#3a5ab8',{ a:'#24418c', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaaaaaaaaa','abbbabbabbba','abbbbbbbbbba','aaaabbbbaaaa','aaaaabbaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('MNG','Ming Dynasty','1368–1644','#d8303a',{ a:'#c8102e', b:'#f2c12e', c:'#e8e8ee' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaabbaacaaaa','aabbbbacaaaa','aaabbbaccaaa','aaaaaaaaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  H('AST','Kingdom of Asturias','718–924','#2f5ab8',{ a:'#0a3d91', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaabbbbbbaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
];

export const FANTASY: Country[] = [
  F('ASH','Ashenvale Dominion','#2e6b3c',{ g:'#1f4d2b', s:'#d8dde2' },['gggggssggggg','ggggssssgggg','gggssssssggg','ggssssssssgg','gggggssggggg','gggggssggggg','gggssssssggg','gggggggggggg']),
  F('DRG','Dragonspire Throne','#8b1010',{ k:'#141414', r:'#c41a1a' },['kkkkkkkkkkkk','krrkkkkkrrrk','kkrrkkkrrrkk','kkkrrrrrrkkk','kkrrrrrrkkkk','krrkkrrrrkkk','kkkkrrkkrrkk','kkkkkkkkkkkk']),
  F('FRS','Frosthold','#7cc4e8',{ b:'#8fd0f0', w:Wt },['bbwbbwwbbwbb','bbbwbwwbwbbb','bbbbwwwwbbbb','bwwwwwwwwwwb','bwwwwwwwwwwb','bbbbwwwwbbbb','bbbwbwwbwbbb','bbwbbwwbbwbb']),
  F('SUN','Solmere Sun Court','#f0a020',{ y:'#f4c430', o:'#e8601c' },['yyyyyooyyyyy','yyoyyooyyoyy','yyyooooooyyy','oooooooooooo','oooooooooooo','yyyooooooyyy','yyoyyooyyoyy','yyyyyooyyyyy']),
  F('NIG','Nightveil Covenant','#5a2f8c',{ p:'#3a1f5c', s:'#dfe4ff' },['pppppppppspp','ppsssppppppp','psspppppppsp','pssppppspppp','psspppppppps','ppsssppppppp','pppppppsppsp','pppppppppppp']),
  F('IRN','Ironmarch','#7d8590',{ g:'#6b7078', k:'#1d1f24', o:'#ff8a2b' },['gggggggggggg','gggggoggoggg','gkkkkkkkkkkg','ggkkkkkkkkgg','ggggkkkkgggg','ggggkkkkgggg','ggkkkkkkkkgg','gggggggggggg']),
  F('EMB','Emberreach','#e0661a',{ k:'#141414', o:'#e8601c', y:'#ffd23f' },['kkkkkokkkkkk','kkkkookkkkkk','kkkoookokkkk','kkooyooookkk','kkoyyyyookkk','kkooyyyookkk','kkkoooookkkk','kkkkkkkkkkkk']),
  F('TID','Tidecrown Isles','#1f9aa0',{ t:'#147a80', w:Wt, y:Au },['ttttytytyttt','ttttyyyyyttt','tttttttttttt','twwttwwttwwt','wttwwttwwttw','tttttttttttt','twwttwwttwwt','wttwwttwwttw']),
  F('STG','Stagwood','#3f7a35',{ g:'#2d5a27', c:'#efe3c2' },['gcgcggggcgcg','gcgcggggcgcg','ggccggggccgg','gggccggccggg','ggggccccgggg','ggggccccgggg','gggggccggggg','gggggggggggg']),
  F('RAV','Ravenhold','#4a4e57',{ s:'#9aa0a8', k:'#15161a' },['ssssssssssss','sskkssssssss','skkkksssssss','sskkkkkkkkss','sssskkkkkkks','sssskkkkssss','sssskskkssss','ssssssssssss']),
  F('GRF','Griffon Vale','#2f5fb0',{ b:'#22488f', y:Au },['bbbbbbbbbbbb','bbyybbbyyybb','byyybbyyyybb','bbyyyyyyybbb','bbbyyyyyybbb','bbbyybbyybbb','bbyybbbbyybb','bbbbbbbbbbbb']),
  F('SRP','Serpent Coil Sultanate','#13875c',{ g:'#0e6b4a', y:Au },['gggggggggggg','gggyyyyyyggg','ggyygggggggg','gggyyyyyyggg','ggggggggyygg','gggyyyyyyggg','gyyggggggggg','gggggggggggg']),
  F('STM','Stormgard','#2b3a7a',{ n:'#18204a', y:'#ffe14a' },['nnnnnnnyynnn','nnnnnnyynnnn','nnnnnyynnnnn','nnnnyyyyynnn','nnnnnnyynnnn','nnnnnyynnnnn','nnnnyynnnnnn','nnnyynnnnnnn']),
  F('ROS','Rosemarch','#d23a5a',{ w:Wt, r:'#d0213c', d:'#8a0f24', g:'#3c8a3a' },['wwwwwwwwwwww','wwwwrrrrwwww','wwwrrddrrwww','wwwrrrrrrwww','wwwwrrrrwwww','wwwgwggwwwww','wwwwwggggwww','wwwwwggwwwww']),
  F('OBS','Obsidian Pact','#6a2fb8',{ k:'#0e0b14', p:'#7d3ad6', l:'#c79bff' },['kkkkkppkkkkk','kkkkpllpkkkk','kkkpllllpkkk','kkpllllllpkk','kkppppppppkk','kkkppppppkkk','kkkkppppkkkk','kkkkkppkkkkk']),
  F('WLF','Wolfmark','#8a94a0',{ w:'#e8eef2', g:'#5b6470', k:'#111111' },['wgwwwwwwwwgw','wggwwwwwwggw','wggggggggggw','wgkggggggkgw','wwggggggggww','wwwggggggwww','wwwwgkkgwwww','wwwwwggwwwww']),
  F('AMB','Amberfall','#c87a1a',{ a:'#d98a1e', b:'#6b3a12' },['aaaaaaaaabaa','aaaaaabbbaaa','aaaabbbbbaaa','aaabbbabbaaa','aabbbabbbaaa','aabbabbbaaaa','abbbbbaaaaaa','baaaaaaaaaaa']),
  F('SKY','Skyreach Concord','#5aa8f0',{ s:'#6fb7ff', w:Wt },['ssssssssssss','wwssssssssww','swwwsssswwws','sswwwwwwwwss','ssswwwwwwsss','sssswwwwssss','ssssswwsssss','ssssssssssss']),
  F('BLD','Bloodmoon Clans','#7a1018',{ d:'#3a0a0a', r:'#d4202a', k:'#0c0404' },['dddddddddddd','ddddrrrrdddd','dddrrrrrrddd','ddrrrrrrrrdd','ddrrrrrrrrdd','dddrrrrrrddd','ddddrrrrdddd','kkkkkkkkkkkk']),
  F('CRY','Crystal Throne of Lumen','#a890e0',{ l:'#c9b8f0', c:'#5fd0e8', w:Wt },['lllllcclllll','llllcwwcllll','llllcwwcllll','lllcwwwwclll','lllcwwwwclll','llllcwwcllll','llllcwwcllll','lllllcclllll']),
  F('THR','Thornwild','#6b8a2a',{ b:'#5a3b1f', g:'#4fa83a' },['ggbbgbbbbbbb','bgggbbbbbbbb','bbbgggbbgbbb','bgbbbgggbbbb','bbbbbbbgggbb','bbbbbgbbbggg','bbbbbbbbbbgg','bbbbbbbbgbbg']),
  F('GLD','Goldspire','#d9b13a',{ w:'#f6f2e6', y:'#e2b41e', k:'#3a2a10' },['wwwwwyywwwww','wwwwwyywwwww','wwwwyyyywwww','wwwwyyyywwww','wwwyyyyyywww','wwwyyyyyywww','wwyyyyyyyyww','wwyyykkyyyww']),
  F('VOI','Voidborn Reach','#2a1a3a',{ k:'#0a0810', w:'#f0f0f0', p:'#8a3ad6' },['kkkkkkkkkkkk','kkkkkkkkkkkk','kkkwwwwwwkkk','kkwwwppwwwkk','kkwwwppwwwkk','kkkwwwwwwkkk','kkkkkkkkkkkk','kkkkkkkkkkkk']),
  F('LIO','Lionheart Realm','#e04050',{ w:Wt, r:'#c8102e', y:Au },['wwwwwwwwwwww','wwwrrwwwwwww','wwrrrrwwwwww','wwwrrrrrwwww','wwwwrrrrrwrw','wwwwrrrwwwrw','wwwrrwrrwrrw','yyyyyyyyyyyy']),
  F('SAL','Saltmere League','#d8c08a',{ s:'#e8d6a8', b:'#1f4f8f' },['sssssbbsssss','ssssbssbssss','sssssbbsssss','sssbbbbbbsss','sssssbbsssss','sbsssbbsssbs','ssbbsbbsbbss','ssssbbbbssss']),
  // (since v197: fifty more)
  F('KRK','Krakenmoor','#7a4aa0',{ a:'#0f4c5c', b:'#7a3e9d', c:'#a868c8' },['aaaaaabaaaaa','aaaabcbbaaaa','aaaabbbbaaaa','aaabbbbbbaaa','aaabbbbbbaaa','abbbbaabbbba','abaabaabaaba','aaaaaaaaaaaa']),
  F('PHX','Phoenix Ascendancy','#ff8a2a',{ a:'#4a0c12', b:'#ff8a1f', c:'#ffd23f' },['aaaaaaaaaaaa','aabbabbabbaa','aabbcbbcbbaa','aabbccccbbaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaaaaaaaaaa']),
  F('HYD','Hydra Fens','#4aa060',{ a:'#1f3a2a', b:'#58b06a' },['aaaaaaaaaaaa','aaaaabaaaaaa','aaabaababaaa','aaabaababaaa','aaabbabbbaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaabbbbbbaaa']),
  F('UNI','Silverhorn Vale','#4a6ac0',{ a:'#2a4d9a', b:'#c9b8f0', c:'#ffffff' },['aaaaaaaaaaaa','aaaaaabaaaaa','aaaccccbaaaa','aaacccccaaaa','aaacccccbaaa','aaaaacccbaaa','aaaaaccccaaa','aaaaaccccbaa']),
  F('BEA','Bearclaw Hold','#6a4a32',{ a:'#8a1a14', b:'#d9cfb8', c:'#3b2416' },['aaaaaaaaaaaa','bbbbbccbbbbb','bbbccccccbbb','bbbccbbccbbb','bbbbccccbbbb','bbbbccccbbbb','bbbbbccbbbbb','aaaaaaaaaaaa']),
  F('TSK','Tuskara Steppe','#8a7a6a',{ a:'#9fb6c8', b:'#4a3a2e', c:'#ffffff' },['aaaaaaaaaaaa','aaaaabaaaaaa','aaabbbbbaaaa','aaabbbbbbaaa','aababbbbbaaa','aaaabbbbbbaa','aaaaabbbbaaa','cccccccccccc']),
  F('SWN','Swanmere','#3a9aac',{ a:'#1f7a8c', b:'#ffffff', c:'#4fb0c0' },['aaaaaaaaaaaa','aaaabaaaaaaa','aaaabaaaaaaa','aaaabaabbaaa','aaaabbbbbbaa','aaaabbbbbaaa','aaaaaacaaaaa','cccccccccccc']),
  F('FOX','Foxglen Marches','#e07a32',{ a:'#2e5a2e', b:'#e0712a', c:'#f6efe2' },['aaaaaaaaaaaa','aaaabbaaaaaa','aaaabbaaaaaa','aaaaabbaccaa','aaaaacbbabaa','aaaaabbbabaa','aaaaabbbbbaa','aaaaaabaaaaa']),
  F('SCR','Scarab Throne','#d8a830',{ a:'#1f3f8f', b:'#d9531e', c:'#f2c12e' },['aaaaabbaaaaa','aaaaabbaaaaa','aaaaaccaaaaa','acccccccccca','aaccccccccaa','aaaaaccaaaaa','aaaaaccaaaaa','aaaaaaaaaaaa']),
  F('SCP','Scorpion Wastes','#c89a50',{ a:'#d9b26a', b:'#1a1208' },['aaaaaaaaaaaa','aaabbaabbaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaabbbbbaaa','aaaaaababaaa','aaaaaaabaaaa']),
  F('SPI','Court of the Weaver Queen','#a82a3a',{ a:'#0d0d12', b:'#c9cbd4', c:'#c41a2a' },['aabaaaaaaaaa','aaabbabaaaaa','aababbbbbbaa','bbbbccccbaaa','aaabccccbbbb','aabbabbbabaa','aaaaababbaaa','aaaaaaaaabaa']),
  F('BNE','Bonecrown Necropolis','#cfc6ae',{ a:'#1b1622', b:'#f2c12e', c:'#e8e0c8' },['aaaaaaaaaaaa','aaaabbbbaaaa','aaaaccccaaaa','aaaaccccaaaa','aaaaccccaaaa','aaaaaccaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('SPR','Sporeholt','#c8402a',{ a:'#2f4a2a', b:'#c8202a', c:'#efe6cf', d:'#4a7a3a' },['aaaaaaaaaaaa','aaaabbcbaaaa','aaabcbbbbaaa','aaabbbbbbaaa','aaaaaccaabaa','aabaaccabbaa','aacaaccaacaa','dddddddddddd']),
  F('ANV','Hammerdeep','#9aa0a8',{ a:'#6e1a14', b:'#c0c4ca', c:'#e2b41e', d:'#c8102e' },['aaaaaaaaaaaa','aaabbaabbaaa','aaabcaacbbaa','aaaaaccaaaaa','aaaaaddaaaaa','aaaaccccaaaa','aaaccaaccaaa','aaacaaaacaaa']),
  F('TRE','Eldertree Sanctum','#3e7a3a',{ a:'#e9d9a6', b:'#2e5e2a', c:'#6b4a22' },['aaaaabbaaaaa','aaabbbbbbaaa','aaabbbbbbaaa','aabbbbbbbbaa','aabaaccaabaa','aaabaccabaaa','aaabaaaabaaa','aaaaabbaaaaa']),
  F('HRG','Hourglass Chronarchy','#d8b030',{ a:'#1b2450', b:'#f2c12e', c:'#bfe3f2' },['aaaaaaaaaaaa','aaaabbbbaaaa','aaaabccbaaaa','aaaabbbbaaaa','aaaabccbaaaa','aaaabccbaaaa','aaaabbbbaaaa','aaaaaaaaaaaa']),
  F('THS','Thistlemoor','#8a4ab0',{ a:'#efe9da', b:'#7b3fa0', c:'#4a7a3a' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaaaccaaaaa','aaaaaccaaaaa','aaaaccccaaaa','aaaaccccaaaa','aaaaaaaaaaaa']),
  F('LHT','Beaconhaven','#e0c860',{ a:'#1d3557', b:'#f6e27a', c:'#c8102e', d:'#f2c12e', e:'#ffffff', f:'#2a6fa8' },['aaaaaaaaaaaa','bbbbaccabbbb','bbbbaddabbbb','aaaaaeeaaaaa','aaaaaeeaaaaa','aaaaaccaaaaa','aaaaeeeaaaaa','ffffffffffff']),
  F('CMP','Compass Accord','#c8a030',{ a:'#13294b', b:'#e2b41e', c:'#a67c12' },['aaaaaaaaaaaa','aaaaabcaaaaa','aaaaabcaaaaa','aaaccbbbbaaa','aaabbbbccaaa','aaaaacbaaaaa','aaaaacbaaaaa','aaaaaaaaaaaa']),
  F('WHT','Harvest League','#d8b030',{ a:'#3d6b35', b:'#e8b923', c:'#b8860b' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaaaccaaaaa','aaaaabbaaaaa','aaaaabbaaaaa']),
  F('BEE','Hivecrown','#f0a020',{ a:'#d18a0c', b:'#f2a51a', c:'#161616', d:'#eaf6ff', e:'#ffd23f' },['aaaaaaaaaaaa','bababccbabab','aaaadccdaaaa','aaaadccdaaaa','bababeebabab','aaaaaeeaaaaa','ababaccababa','bbbbbbbbbbbb']),
  F('HRS','Galewind Khaganate','#7ab8e0',{ a:'#5fa8d3', b:'#ffffff', c:'#dfe8f0', d:'#e6f2fa' },['aaaaaaaaaaaa','aabbcaaaaaaa','aabbbcaaaaaa','aaaabbbbccca','aaabbbbbbbaa','aaaabaabbbaa','adddaaaaaaaa','aaaaaaaaaaaa']),
  F('BLA','Bladeguard','#a82030',{ a:'#7a1018', b:'#f4f1e8', c:'#f2c12e' },['aaaaaaaaaaaa','aaaaaaaaaaaa','abbaaaaaabba','abbbaaaabbba','aabbbaabbbaa','aaabccccbaaa','aaaaaaaaaaaa','aaaaaccaaaaa']),
  F('AXE','Grimaxe Clans','#6a6a72',{ a:'#2a2a2e', b:'#c0c4ca', c:'#8a5a2b', d:'#c8102e' },['aaaaaaaaaaaa','aabbaaaabbaa','aabbcaacbbaa','aaabaccabaaa','aaaaaddaaaaa','aaaacaacaaaa','aaacaaaacaaa','aaacaaaacaaa']),
  F('BOW','Longbow Wardens','#4a7a3a',{ a:'#2d5a27', b:'#c99a5b', c:'#c0c4ca', d:'#ffffff' },['aaaaaaaaaaaa','aaaaabaaaaaa','aaaabbaaaaaa','aacabaaadaaa','aacabaaadaaa','aaaabbaaaaaa','aaaaabaaaaaa','aaaaaaaaaaaa']),
  F('GRL','Order of the Grail','#e0b830',{ a:'#1d3c7a', b:'#ffffff', c:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaccccaaaa','aaaaccccaaaa','aaaaaccaaaaa','aaaaaccaaaaa','aaaaaccaaaaa','aaaaaaaaaaaa']),
  F('RUN','Runestone Circle','#7fc8f0',{ a:'#4a5560', b:'#7fd4ff' },['aaaaaaaaaaaa','aaaabbbbaaaa','aaababbabaaa','aaababbabaaa','aaabaaaabaaa','aaabaaaabaaa','aaaabbbbaaaa','aaaaaaaaaaaa']),
  F('TRI','Triskel Isles','#2a8a8a',{ a:'#0f6b6b', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaabbbaaaaa','aaaaabbbaaaa','aaabbbbabaaa','aaabbbabaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('SVN','Sevenstar Thalassocracy','#2a4a8a',{ a:'#0d2b5c', b:'#ffffff', c:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaabaaaabaaa','aaaaaccaaaaa','aabaaccaabaa','aaaaaaaaaaaa','aaaabaabaaaa','aaaaaaaaaaaa']),
  F('MTN','Highpeak Dominion','#6a7a8c',{ a:'#3a6ea5', b:'#f2c12e', c:'#ffffff', d:'#6b7a8c', e:'#4f5d6e', f:'#2e6b3a' },['aaaaaaaaaaaa','aaaaaaaaaaba','aaaaaccaaaaa','aaaaddddacaa','aeeeddddeeea','aeeddddddeee','eeddddddddee','ffffffffffff']),
  F('VOL','Cinderpeak','#ff6a2a',{ a:'#1a1214', b:'#3a3034', c:'#ff6a1a', d:'#4a3a36' },['aaaaaabbaaaa','aaabbccbbaaa','aaabaccaaaaa','aaaadccdaaaa','aaaaddddaaaa','aaaddddddaaa','aaddddddddaa','adddddddddda']),
  F('CMT','Cometfall','#5a8ae0',{ a:'#14143a', b:'#fff6c8', c:'#2f4fa8', d:'#ffffff', e:'#eaf4ff', f:'#7fb4ff' },['aaaaaaaaaaaa','aaaaaaaabaaa','aaaaaaacdbaa','aaaaaceecaaa','aaaccecaaaaa','aacffaaaaaaa','accaaaaaaaaa','acaaaaaaaaaa']),
  F('LOT','Jade Lotus Empire','#f2a0c0',{ a:'#1f7a5a', b:'#f2a0c0', c:'#d9608c' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaaabbaaaaa','aaabbbbbbaaa','aaacbbbbcaaa','aaaccbbccaaa','aaaaccccaaaa','aaaaaaaaaaaa']),
  F('TGR','Tigerclaw Sultanate','#e07a1a',{ a:'#e07a1a', b:'#161616', c:'#8a2a0a' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaabababaaa','aaaabababaaa','aaabcbcbcaaa','aaabababaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('FTH','Featherfall Aerie','#c9dff0',{ a:'#20304a', b:'#eef2f6', c:'#c9dff0', d:'#7c8794' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa','aaabaccabaaa','aaabbccbbaaa','aaaabaabaaaa','aaaaaddaaaaa','aaaaaaaaaaaa']),
  F('WHL','Leviathan Reach','#5a7aa0',{ a:'#0b2545', b:'#8da9c4', c:'#ffffff', d:'#c9d8e6', e:'#1e4a7a' },['aaaaaaaaaaaa','aaaaaaaaaaba','aaacaaaaabba','aabbbbbbbbaa','aabbbbbbbaaa','aaddddbbaaaa','aaaaaaaaaaaa','eeaeeaeeaeea']),
  F('FSH','Silverscale League','#9ab0c8',{ a:'#1b3f73', b:'#c9d3dc' },['aaaaaaaaaaaa','aaaaaaabaaaa','aaaaabbbbbaa','aaaaaabbaaaa','aaaabbaaaaaa','aabbbbbaaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('CRL','Coral Throne','#ff7f6a',{ a:'#13607c', b:'#f2c12e', c:'#e05a48', d:'#ff7f6a', e:'#e8d5a0' },['aaaaaaaaaaaa','aaaaabbaaaaa','aaaaaaaaaaaa','aaaacaadaaaa','aaaaacdaaaaa','aadaaccaadaa','aacaaddaacaa','eeeeeeeeeeee']),
  F('ELM','Elemental Concord','#4a8a6a',{ a:'#c8102e', b:'#1f5fd0', c:'#ffffff', d:'#f2c12e', e:'#3d7a35', f:'#dfe8f0', g:'#20304a' },['aaaaaabbbbbb','aaccaabbccbb','aaccaabbbbbb','aaaaadbbbbbb','eeeeeeffffff','eecceeffffff','eeeeeeffggff','eeeeeeffffff']),
  F('DUN','Sandstorm Caliphate','#e0a040',{ a:'#e9a23b', b:'#fff1c2', c:'#c97a2b', d:'#a65a1f' },['aaaaaaaaaaaa','aaaaaaabbaaa','aaaaaaabbbaa','aaaaaaaabaaa','cccaaaaaaccc','cccccaaccccc','dccccdddcccc','dddddddddddd']),
  F('RKH','Rookhaven','#3a4a6a',{ a:'#1b2b4a', b:'#eef0f2', c:'#0e1830' },['aaaaaaaaaaaa','aaaabbbbaaaa','aaaabbbbaaaa','aaaaabbaaaaa','aaaaabbaaaaa','aaaabbbbaaaa','aaaabbbbaaaa','bcbcbcbcbcbc']),
  F('SCL','Libran Republic','#2a4a9a',{ a:'#1d3c7a', b:'#f2c12e' },['aaaaaaaaaaaa','aaaaabbaaaaa','aabbabbabbaa','aaaaaaaaaaaa','aabbaaaabbaa','aaaaaaaaaaaa','aaaaabbaaaaa','aaaaaaaaaaaa']),
  F('OAK','Acornmarch','#5a8a3a',{ a:'#e7d7a7', b:'#3d6b2a', c:'#4a2e14', d:'#7a4b22' },['aaaaaaaaaaaa','aaaaaabbaaaa','aaaaabbbaaaa','aaabbbbbaaaa','aabbbbbaccaa','abbbbbaaddaa','aabbbaaaddaa','aaabaaaaaaaa']),
  F('ECL','Eclipse Throne','#8a1a24',{ d:'#3a0d12', y:'#f2c12e', k:'#0a0a0a' },['dddddyyddddd','dddyyyyyyddd','ddyykkkkyydd','dyykkkkkkyyd','dyykkkkkkyyd','ddyykkkkyydd','dddyyyyyyddd','dddddyyddddd']),
  F('GLS','Glassmere','#3a6ad0',{ a:'#151a2e', b:'#8c939c', c:'#1f5fd0', d:'#e2b41e', e:'#c8102e', f:'#2e9a4a', g:'#f2c12e' },['aaaaabbaaaaa','aaaaccddaaaa','aaaeacdafaaa','aabeeggffbaa','aabffggeebaa','aaafadcaeaaa','aaaaddccaaaa','aaaaabbaaaaa']),
  F('TWR','Tower of the Magi','#6a50b0',{ p:'#2a1f5a', s:'#f2c12e', r:'#5a3fa0', t:'#b9b0d8', y:'#ffd23f' },['pppppsspppsp','psppprrppppp','ppprrrrrrppp','pppptttppspp','ppppytyppppp','psppttttpppp','ppppytyppppp','ppptttttpppp']),
  F('BAT','Duskwing Duchy','#5a2a6a',{ a:'#4a1f5c', b:'#120c14', c:'#e8e2d0' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aabbccccbbaa','aabbbbbbbbaa','aaabbbbbbaaa','aaaaccccaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('MSK','Masquerade Republic','#a02a5a',{ a:'#6a1b3a', b:'#c8102e', c:'#f2c12e', d:'#cfd3d8' },['aaaaaaaaaaaa','aabaaaaaaaaa','aaacccadaaaa','aaacccdddaaa','aaacccdddaaa','aaaaaaddaaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('TRT','Tortoise Isles','#3a8a4a',{ a:'#1f5fa0', b:'#8ab060', c:'#5a9a4a' },['aaaaaaaaaaaa','aaaaaaaaaaaa','aaabbccbbaaa','aaaaccccaaaa','aaaaccccaaaa','aaabbccbbaaa','aaaaaaaaaaaa','aaaaaaaaaaaa']),
  F('VIN','Vinehaven','#7a3a8a',{ a:'#f0e6cf', b:'#4a7a2e', c:'#5a2a6a' },['aaaaaaaaaaaa','abbbbbbbbbaa','aaaacccbbbaa','aaaaccccaaaa','aaaaccccaaaa','aaaaaccaaaaa','aaaaaccaaaaa','aaaaaaaaaaaa']),
];

/** Every flag there is: the countries of today, then the kingdoms of the past and of legend (all of them can be played and drawn as bots). */
export const REALMS: Country[] = [...COUNTRIES, ...HISTORICAL, ...FANTASY];
export const countryByCode = new Map(REALMS.map(c => [c.code, c]));
/** The great powers and the biggest countries of each continent: on the world map, bots are these first. */
export const MAJOR = new Set(['US','CA','MX','BR','AR','CO','PE','CL','VE','GB','FR','ES','DE','IT','PL','SE','RU','UA','TR','EG','NG','ET','ZA','KE','CD','DZ','SA','IR','PK','IN','CN','MN','JP','KR','ID','AU','VN','TH','KZ','AF','SD','AO']);
const flagCache = new Map<string, string[]>();
/** The 12×8 pixels of a country's flag (colours, row by row). */
export function flagPixels(code: string): string[] {
  let p=flagCache.get(code);
  if (!p){ const g=new FlagGrid(), k=countryByCode.get(code); if (k) k.flag(g); p=g.px; flagCache.set(code,p); }
  return p;
}
/** The flag at half size, 6×4: each pixel the commonest of the 2×2 it stands for (top-left on a tie). */
const smallCache=new Map<string, string[]>();
export function flagSmall(code: string): string[] {
  const hit=smallCache.get(code); if (hit) return hit;   // (worked out once a flag: since v152, again for every flag drawn every frame before)
  const p=flagPixels(code), out: string[]=[];
  for (let y=0;y<4;y++) for (let x=0;x<6;x++){
    const q=[p[(2*y)*12+2*x], p[(2*y)*12+2*x+1], p[(2*y+1)*12+2*x], p[(2*y+1)*12+2*x+1]];
    let best=q[0], bc=0; for (const v of q){ const k=q.filter(u => u===v).length; if (k>bc){ bc=k; best=v; } }
    out.push(best);
  }
  smallCache.set(code,out);
  return out;
}

/** How far apart two colours look (0 the same, about 1.7 black to white). */
export function colourGap(a: string, b: string){
  const p=(h: string, i: number) => parseInt(h.slice(1+i*2,3+i*2),16)/255;
  const dr=p(a,0)-p(b,0), dg=p(a,1)-p(b,1), db=p(a,2)-p(b,2), rm=(p(a,0)+p(b,0))/2;
  return Math.sqrt((2+rm)*dr*dr+4*dg*dg+(3-rm)*db*db)/1.73;
}
