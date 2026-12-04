/* ---------- houses in a kingdom's culture (since v119) ----------
   A house is a 16×16 sprite of three tiers: a home (1), a bigger house (2) and a grand one (3). The Western cottage, stone house and manor
   are drawn in sprites.ts; every other culture builds its houses here, in one of a dozen forms (a pitched-roof house, a stepped-gable
   townhouse, a longhouse, a log izba, a flat-roofed house, a domed one, round huts or gers, East Asian eaves, slender spires, mushrooms,
   tree houses, hill holds, spiked towers), in the culture's own colours. Each kingdom's colour is on its doors. Purely the look: a house
   of any culture works the same. An abandoned house is the same drawing gone grey, with holes in it. */
import type { NationStyle } from './style';

type Pal3 = [string, string, string];   // fill, lit side, shaded side
interface HP { wall: Pal3; roof: Pal3; trim: string; acc: string; win: string; }
interface Look { form: Form; p: HP; opt?: string; }
type Form = 'gable' | 'step' | 'long' | 'izba' | 'flat' | 'domed' | 'round' | 'eave' | 'spire' | 'mush' | 'tree' | 'hill' | 'spiked';

const shade = (hex: string, f: number) => '#'+[1,3,5].map(i => Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*f))).toString(16).padStart(2,'0')).join('');
const pal = (hex: string): Pal3 => [hex, shade(hex,1.16), shade(hex,0.76)];
const hp = (wall: string, roof: string, trim: string, acc: string, win='#ffd86b'): HP => ({ wall:pal(wall), roof:pal(roof), trim, acc, win });
const L = (form: Form, p: HP, opt?: string): Look => ({ form, p, opt });

/** Every culture's houses: their form and colours (west: sprites.ts). */
const LOOKS: Record<string, Look> = {
  west:      L('gable', hp('#e9dcc0','#cfa24c','#4a3424','#c8a050','#ffcf6a'), 'west'),   // half-timbered under thatch, then under tiles in the kingdom's colour
  central:   L('gable', hp('#e3c78a','#a5452e','#f6efe0','#5fa58a')),
  med:       L('gable', hp('#e2d2a8','#c0603a','#f2e8d0','#6a8a4a'), 'low'),
  parliament:L('gable', hp('#cdbb90','#4b5260','#f0e6cc','#5fa58a'), 'steep'),
  colonial:  L('gable', hp('#f2ede0','#b85a3a','#e8c45a','#3a7ab0'), 'low'),
  capitol:   L('gable', hp('#eef0f2','#5a626e','#ffffff','#3a5a8a')),
  gothic:    L('gable', hp('#a9a39a','#3e4450','#d8d2c6','#30407a'), 'steep'),
  roman:     L('gable', hp('#eadfc8','#b5553a','#f6f0e0','#c98a5c'), 'low'),
  inca:      L('gable', hp('#9a948a','#c9a050','#b8b0a2','#6a5a3a'), 'steep'),
  hansa:     L('step',  hp('#a8503a','#4d5866','#e7d9c4','#5aa58a')),
  nordic:    L('long',  hp('#6b4a2c','#3d3329','#c9a76a','#5c9b84')),
  kremlin:   L('izba',  hp('#8a5a34','#4f8a5a','#f2ece0','#d04040')),
  orthodox:  L('izba',  hp('#e8dcc4','#5f8a78','#a65a3c','#e8c45a')),
  ottoman:   L('domed', hp('#f0ebe0','#8a949c','#d8d0c0','#e8c45a'), 'minaret'),
  byzantine: L('domed', hp('#d8b898','#9aa8b0','#b8735a','#e8c45a'), 'cross'),
  greek:     L('domed', hp('#f4f2ec','#2f6fd6','#ffffff','#2f6fd6')),
  mughal:    L('domed', hp('#c0644a','#f2eee6','#f2eee6','#e8c45a'), 'minaret'),
  maghreb:   L('flat',  hp('#d9a066','#2f8a5a','#f0d8b0','#2f8a5a')),
  arab:      L('flat',  hp('#c9a170','#a8804f','#e0c49a','#8a6a44'), 'merlon'),
  ziggurat:  L('flat',  hp('#b98b5a','#8a5a3a','#d8b080','#8a5a3a'), 'step'),
  egypt:     L('flat',  hp('#e2c890','#c0a060','#f4e6c0','#3a6ab0')),
  persian:   L('flat',  hp('#d8c4a0','#2aa0b0','#f0e4cc','#2aa0b0'), 'dome'),
  sahel:     L('flat',  hp('#b07a48','#8a5a34','#c99060','#5a3a22'), 'beams'),
  meso:      L('flat',  hp('#ece4d0','#b83a2a','#ffffff','#b83a2a'), 'step'),
  babylon:   L('flat',  hp('#2c5fb0','#1f4a8a','#e8c45a','#e8c45a'), 'merlon'),
  crusader:  L('flat',  hp('#cfae7a','#a8885a','#e6cc9c','#c8102e'), 'merlon'),
  tibetan:   L('flat',  hp('#efeae0','#7a2020','#7a2020','#e8c45a'), 'batter'),
  gondar:    L('round', hp('#8a6a4a','#7a5a3a','#a8885a','#e8c45a'), 'tower'),
  zimbabwe:  L('round', hp('#a0704a','#c09a50','#c08a5a','#5a3a22')),
  celtic:    L('round', hp('#8f8a80','#b08a4a','#a8a298','#3a6a3a')),
  steppe:    L('round', hp('#f0ece0','#e8e2d0','#c84a3a','#2a5aa8'), 'ger'),
  chinese:   L('eave',  hp('#b8b0a0','#4a5058','#b8302a','#e8c45a')),
  japanese:  L('eave',  hp('#f0ece4','#3a4048','#4a3a2a','#c8302a')),
  siam:      L('eave',  hp('#e8d8b0','#b83a2a','#3a8a4a','#e8c45a'), 'steep'),
  candi:     L('eave',  hp('#8a8478','#6a6458','#a8a090','#c8a050'), 'steep'),
  elven:     L('spire', hp('#f0f2ee','#4aa86a','#d8e8d8','#e8d07a','#bff0c8')),
  crystal:   L('spire', hp('#7fd8ec','#b08cff','#e8fbff','#ffffff','#e0f8ff')),
  celestial: L('spire', hp('#f6f4ff','#e8c45a','#ffffff','#9fd0ff','#fff6c0')),
  frost:     L('spire', hp('#bfe6f5','#7cc0e0','#ffffff','#ffffff','#e8f8ff')),
  mushroom:  L('mush',  hp('#efe2c8','#d23a3a','#fff6e8','#5aa04a')),
  sylvan:    L('tree',  hp('#6b4a2c','#3f8f3a','#5aaa4a','#c2915c')),
  dwarven:   L('hill',  hp('#9a948a','#5f7a3a','#6e6a66','#ff9a3c','#ff9a3c')),
  infernal:  L('spiked',hp('#2a2430','#3a3240','#4a4250','#ff5a1a','#ff7a2a')),
};
/** Is this culture's house drawn here (every one but the Western)? */
export const hasCultureHouse = (style: string) => !!LOOKS[style];

/* ---------- drawing: a 16×16 plot at (X,Y) ----------
   Since v120 every house is symmetric about the plot's middle (x ↔ 15−x) and each tier is the same building grown: tier 1 is 8 wide,
   tier 2 is 10 wide and taller, tier 3 is 12 wide and crowned (a dormer, a cupola, a dome, a pagoda roof, corner turrets ...). The
   helpers below centre everything on x 7.5, so nothing sits a pixel off. */
let g: CanvasRenderingContext2D, X=0, Y=0;
const R = (x: number, y: number, w: number, h: number, c: string) => { if (w<=0 || h<=0) return; g.fillStyle=c; g.fillRect(X+x,Y+y,w,h); };
const P = (x: number, y: number, c: string) => R(x,y,1,1,c);
/** A rectangle and its mirror image across the middle of the plot. */
const M = (x: number, y: number, w: number, h: number, c: string) => { R(x,y,w,h,c); if (x+w<=8 || x>=8) R(16-x-w,y,w,h,c); };
const SH='rgba(14,24,8,.3)', DARK='#2a1e18';
/** A lit block: light on its left, shade on its right. */
function block(x: number, y: number, w: number, h: number, [c,l,d]: Pal3){ R(x,y,w,h,c); R(x,y,1,h,l); R(x+w-1,y,1,h,d); }
/** A centred block w wide from row `top` down to row `bot`. */
const body = (w: number, top: number, p: Pal3, bot=13) => block(8-w/2,top,w,bot-top+1,p);
/** A centred pitched roof w wide at row `base`: slope 0 low, 1 even, 2 steep; at most `max` rows (a flat ridge if it stops early). Returns its top row. */
function roof(w: number, base: number, s: 0|1|2, [c,l,d]: Pal3, max=99, cx=8): number {
  const x0=cx-w/2, alt=shade(c,0.9); let top=base;
  for (let i=0;i<max;i++){
    const k=s===0 ? 2*i : s===1 ? i : Math.floor(i*2/3), ww=w-2*k, y=base-i;
    if (ww<2 || y<0) break;
    R(x0+k,y,ww,1,i&1 ? alt : c); P(x0+k,y,l); P(x0+k+ww-1,y,d); top=y;
  }
  return top;
}
/** A dome r high on row `base`, centred on cx (8 = the plot's middle). */
function dome(cx: number, base: number, r: number, [c,l,d]: Pal3){
  for (let dy=0;dy<=r;dy++){ const h=Math.round(Math.sqrt(r*r-dy*dy)); if (!h) continue; R(cx-h,base-dy,h*2,1,c); P(cx-h,base-dy,l); P(cx+h-1,base-dy,d); }
}
/** A centred East Asian roof with upturned eaves, w wide at row y (4 rows tall). */
function eave(w: number, y: number, [c,l,d]: Pal3){ const x=8-w/2; R(x,y,w,1,d); P(x,y-1,c); P(x+w-1,y-1,c); R(x+1,y-1,w-2,1,c); R(x+2,y-2,w-4,1,c); R(x+3,y-3,w-6,1,l); }
/** A centred door in the kingdom's colour, w wide and h tall, its sill on row 13. */
const door = (w: number, h: number, n: NationStyle) => { const x=8-w/2; R(x,14-h,w,h,n.roofD); R(x,14-h,w,1,n.roof); if (w>=4) R(7,15-h,2,h-1,DARK); };
const ground = (w=12) => R(8-w/2,14,w,1,SH);

type Draw = (t: number, p: HP, n: NationStyle, opt?: string) => void;
const FORMS: Record<Form, Draw> = {
  // a house under a pitched roof: a cottage; two storeys; three bays with a dormer, twin chimneys and a porch
  gable(t,p,n,opt){
    const s=opt==='steep' ? 2 : opt==='low' ? 0 : 1;
    if (opt==='west' && t>=2) p={ ...p, roof:[n.roof,n.roofL,n.roofD] };   // (thatch on the cottage; tiles in the kingdom's colour above it)
    const body=(w: number, top: number, q: Pal3) => { block(8-w/2,top,w,14-top,q); if (opt==='west'){ M(8-w/2,top,1,14-top,p.trim); R(8-w/2,top,w,1,p.trim); } };   // (Western: timber posts and a beam)
    if (t===1){ body(8,9,p.wall); roof(10,8,s,p.roof); door(2,3,n); M(5,10,1,2,p.win); ground(10); return; }
    if (t===2){ body(10,7,p.wall); R(3,10,10,1,p.trim); const top=roof(12,6,s,p.roof); R(7,top,2,1,p.trim); door(2,3,n); M(5,8,1,1,p.win); R(7,8,2,1,p.win); M(5,11,1,2,p.win); ground(); return; }
    const ch=pal('#8a5a44'); block(3,1,2,3,ch); block(11,1,2,3,ch); M(3,0,2,1,'#4a3a32');   // twin chimneys behind the roof
    body(12,7,p.wall); R(2,10,12,1,p.trim); const top=roof(14,6,s,p.roof); R(7,top,2,1,p.acc);
    R(6,3,4,2,p.trim); R(7,3,2,2,p.win);   // a dormer
    M(4,8,1,1,p.win); M(6,8,1,1,p.win); M(4,11,1,2,p.win);
    R(5,10,6,1,p.roof[2]); M(5,11,1,3,p.trim); door(2,3,n);   // a porch on two posts
    ground(14);
  },
  // a brick townhouse under a stepped gable: taller, then broader with pinnacles
  step(t,p,n){
    const w=6+2*t, top=t===1 ? 9 : 7, x=8-w/2;
    body(w,top,p.wall); R(x,top,w,1,p.trim);
    for (let i=1;i<=3;i++){ const ww=w-2*i, y=top-2*i; R(8-ww/2,y,ww,2,p.wall[0]); M(8-ww/2,y,1,1,p.trim); }
    if (t===1){ R(7,7,2,1,p.win); door(2,3,n); M(5,10,1,2,p.win); }
    else if (t===2){ R(7,3,2,2,p.win); R(3,10,10,1,p.trim); M(4,8,1,1,p.win); M(6,8,1,1,p.win); M(4,11,1,2,p.win); door(2,3,n); R(7,0,2,1,p.acc); }
    else { R(7,3,2,2,p.win); M(5,5,1,1,p.win); M(2,5,1,2,p.trim); R(2,10,12,1,p.trim); M(3,8,1,1,p.win); M(5,8,1,1,p.win); R(7,8,2,1,p.win); M(4,11,1,2,p.win); door(4,3,n); R(7,0,2,1,p.acc); }
    ground(w+2);
  },
  // a timber longhouse under a long roof, dragon heads at the ridge; a stave cupola on the grand one
  long(t,p,n){
    const w=t===1 ? 10 : 12, top=t===1 ? 10 : 9;
    body(w,top,p.wall); M(8-w/2+2,top,1,14-top,p.wall[2]);
    const r=roof(w+2,top-1,1,p.roof,t===1 ? 4 : 5);
    M(5,r-1,1,1,p.trim); M(4,r-2,1,1,p.trim);   // carved heads
    if (t>=2) M(5,11,1,1,p.win);
    if (t===3){ block(6,r-2,4,3,p.wall); R(7,r-1,2,1,p.acc); roof(6,r-3,1,p.roof); M(3,10,1,1,p.acc); }
    door(2,3,n); ground(w+2);
  },
  // a log izba with carved boards on its gable; a broad hall under an onion cupola on the grand one
  izba(t,p,n){
    const logs=(w: number, y: number) => { body(w,y,p.wall); for (let j=y+1;j<14;j+=2) R(8-w/2+1,j,w-2,1,p.wall[2]); };
    const edge: Pal3=[p.roof[0],p.trim,p.trim];
    if (t===1){ logs(8,9); roof(10,8,1,edge); R(7,6,2,1,p.trim); M(5,11,1,2,p.win); M(5,10,1,1,p.trim); }
    else if (t===2){ logs(10,7); roof(12,6,1,edge); R(6,2,4,1,p.trim); R(7,3,2,2,p.win); M(4,9,2,2,p.win); M(4,8,2,1,p.trim); }
    else {
      logs(12,8); roof(14,7,1,edge,3); R(3,5,10,1,p.trim);
      const o=pal(p.acc); block(6,3,4,2,p.wall); R(7,4,2,1,p.win); R(5,2,6,1,o[0]); P(5,2,o[1]); P(10,2,o[2]); R(6,1,4,1,o[0]); P(6,1,o[1]); R(7,0,2,1,p.trim);   // the onion on its drum
      M(4,10,2,2,p.win); M(4,9,2,1,p.trim);
    }
    door(2,3,n); ground(6+2*t);
  },
  // a flat-roofed house: one storey; a second storey above; a crown (a dome, a gilded roof or a tower) on the grand one
  flat(t,p,n,opt){
    const box=(w: number, y: number, bot: number) => {
      const x=8-w/2;
      if (opt==='batter'){ for (let j=y;j<=bot;j++){ const k=(j-y)>>2; R(x-k,j,w+2*k,1,p.wall[0]); P(x-k,j,p.wall[1]); P(x+w+k-1,j,p.wall[2]); } R(x,y,w,2,p.roof[0]); }
      else block(x,y,w,bot-y+1,p.wall);
      R(x,y,w,1,p.trim); R(x,y+1,w,1,p.acc);
      if (opt==='merlon') for (let i=0;i<w/2;i+=2) M(x+i,y-1,1,1,p.trim);
      if (opt==='step'){ R(x+1,y-1,w-2,1,p.trim); if (w>4) R(x+2,y-2,w-4,1,p.wall[0]); }
      if (opt==='beams'){ M(x-1,y+3,1,1,'#5a3a22'); for (let i=2;i<w/2;i+=3) M(x+i,y+3,1,1,'#5a3a22'); M(x,y-2,1,2,p.trim); }
    };
    if (t===1){ box(8,8,13); door(2,4,n); M(5,11,1,1,DARK); ground(10); return; }
    if (t===2){ box(10,9,13); box(6,4,8); M(6,6,1,2,DARK); M(4,11,1,1,DARK); M(5,11,1,1,DARK); door(2,3,n); ground(); return; }
    box(12,9,13); box(8,5,8);
    if (opt==='dome'){ dome(8,4,3,p.roof); R(7,0,2,2,p.acc); }
    else if (opt==='batter'){ roof(8,4,1,pal(p.acc),3); R(7,1,2,1,p.acc); }
    else { block(6,1,4,4,p.wall); R(6,1,4,1,p.trim); R(7,2,2,1,DARK); if (opt==='merlon' || opt==='step') M(6,0,1,1,p.trim); }
    M(5,6,1,2,DARK); M(3,11,1,1,DARK); M(5,11,1,1,DARK); door(2,3,n); ground(14);
  },
  // a white house under a dome: a dome on a drum with an arcade; side domes (or twin minarets) on the grand one
  domed(t,p,n,opt){
    const fin=(y: number) => { if (opt==='cross' && y>=2){ R(7,y-2,2,3,p.acc); M(6,y-1,1,1,p.acc); } else R(7,Math.max(0,y-1),2,y>=1 ? 2 : 1,p.acc); };
    const blue='#2a3a5a';
    if (t===1){ body(8,9,p.wall); R(4,9,8,1,p.trim); dome(8,8,3,p.roof); fin(5); door(2,3,n); M(5,11,1,2,blue); ground(10); return; }
    if (t===2){ body(10,8,p.wall); R(3,8,10,1,p.trim); dome(8,7,4,p.roof); fin(3); M(4,10,1,2,blue); M(6,10,1,1,blue); M(3,7,1,1,p.acc); door(2,3,n); ground(); return; }
    if (opt==='minaret'){ for (const x of [1,13]){ block(x,2,2,12,p.wall); R(x,6,2,1,p.trim); R(x,1,2,1,p.roof[0]); } M(1,0,1,1,p.acc); }
    body(12,8,p.wall); R(2,8,12,1,p.trim);
    if (opt!=='minaret'){ dome(4,7,2,p.roof); dome(12,7,2,p.roof); }
    block(5,5,6,3,p.wall); R(5,5,6,1,p.trim); M(6,6,1,1,blue); dome(8,4,4,p.roof); fin(1);
    M(4,10,1,2,blue); M(6,10,1,1,blue); door(2,3,n); ground(14);
  },
  // round houses: thatched huts (a double roof on the grand one), white gers, stone round towers with domes
  round(t,p,n,opt){
    if (opt==='ger'){
      const w=6+2*t; body(w,10-(t>>1),p.wall); R(8-w/2,11-(t>>1),w,1,p.trim);
      const top=roof(w+2,9-(t>>1),1,p.roof,3+(t>>1)); R(7,top-1,2,1,p.acc);
      if (t===3) M(4,12,1,1,p.acc);
      door(2,3,n); ground(w+2); return;
    }
    if (opt==='tower'){
      if (t===1){ body(6,8,p.wall); dome(8,7,3,p.roof); R(7,4,2,1,p.acc); R(7,9,2,1,DARK); }
      else {
        if (t===3){ block(2,8,2,6,p.wall); block(12,8,2,6,p.wall); dome(3,7,1,p.roof); dome(13,7,1,p.roof); }
        const top=t===2 ? 6 : 5; body(8,top,p.wall); R(4,top,8,1,p.trim); M(4,top-1,1,1,p.trim); M(6,top-1,1,1,p.trim);
        dome(8,top-1,t===2 ? 3 : 4,p.roof); R(7,t===2 ? 1 : 0,2,1,p.acc); M(5,top+3,1,2,DARK);
      }
      door(2,3,n); ground(4+2*t+(t===3 ? 2 : 0)); return;
    }
    if (t===1){ body(6,10,p.wall); roof(10,9,1,p.roof); }
    else if (t===2){ body(8,9,p.wall); R(4,10,8,1,p.acc); roof(12,8,1,p.roof); M(5,11,1,1,DARK); }
    else { body(10,9,p.wall); R(3,10,10,1,p.acc); roof(14,8,1,p.roof,3); block(5,4,6,2,p.wall); R(7,4,2,1,DARK); roof(8,3,1,p.roof); M(4,11,1,1,DARK); }
    door(2,3,n); ground(4+2*t);
  },
  // walls between posts under upturned eaves: one roof, two, then a three-roofed pagoda
  eave(t,p,n,opt){
    const tier=(w: number, top: number, bot: number) => { const x=8-w/2; block(x,top,w,bot-top+1,p.wall); R(x,top,1,bot-top+1,p.trim); R(x+w-1,top,1,bot-top+1,p.trim); eave(w+4,top-1,p.roof); };
    if (t===1){ tier(8,9,13); M(5,11,1,1,p.win); if (opt==='steep'){ R(6,4,4,1,p.roof[1]); R(7,3,2,1,p.acc); } }
    else if (t===2){ tier(10,10,13); M(5,11,1,1,p.win); tier(6,5,7); R(7,6,2,1,p.win); R(7,0,2,1,p.acc); }
    else { tier(12,11,13); M(4,12,1,1,p.win); tier(8,7,9); M(5,8,1,1,p.win); tier(4,3,5); R(7,4,2,1,p.win); R(7,0,2,1,p.acc); }
    door(2,3,n); ground(8+2*t);
  },
  // a hall with one slender spire: taller; then corner turrets joined to the spire by bridges
  spire(t,p,n){
    const w=6+2*t, top=t===1 ? 10 : 9;
    if (t===3){ for (const x of [2,12]) block(x,7,2,7,p.wall); roof(4,6,2,p.roof,99,3); roof(4,6,2,p.roof,99,13); M(4,8,2,1,p.trim); }
    body(w,top,p.wall); roof(w+2,top-1,1,p.roof,2);
    if (t===2) M(3,top-2,1,1,p.trim);
    const tt=t===1 ? 5 : 4; block(6,tt,4,14-tt,p.wall); R(6,tt,4,1,p.trim); roof(6,tt-1,2,p.roof); R(7,tt+2,2,2,p.win);
    M(5,11,1,1,p.win); if (t>=2) M(4,11,1,1,p.win);
    door(2,3,n); ground(w+2);
  },
  // a mushroom house: a door in the stem under a spotted cap; a broader cap; a frilled giant
  mush(t,p,n){
    const sw=2+2*t, r=4+t;
    body(sw,9,p.wall); dome(8,8,r,p.roof); R(8-r,8,2*r,1,p.roof[2]);
    R(7,9-r+1,2,1,p.trim); M(8-r+2,6,1,1,p.trim); if (t>=2) M(5,9-r+2,1,1,p.trim);
    if (t===3){ R(3,10,10,1,p.trim); M(3,11,1,1,p.trim); M(5,12,1,1,p.win); M(2,11,1,1,'#ffe27a'); }
    else if (t===2) M(6,10,1,1,p.win);
    else R(7,10,2,1,p.win);
    door(2,3,n); ground(sw+4);
  },
  // a house in a tree: a door in the trunk; a broader tree; a deck with rails and lanterns around it
  tree(t,p,n){
    const leaf=p.roof, leaf2=pal(p.trim), tw=t===1 ? 4 : 6, r=4+t;
    body(tw,8,p.wall); M(8-tw/2-1,13,1,1,p.wall[2]);
    dome(8,7,r,leaf); R(8-r,7,2*r,1,leaf[2]); M(5,4,1,1,leaf2[1]); R(7,8-r,2,1,leaf2[1]); if (t>=2) M(3,5,1,1,leaf2[1]);
    if (t===1) R(7,9,2,1,p.win); else M(6,9,1,1,p.win);
    if (t===3){ R(1,10,14,1,'#8a6a42'); M(1,8,1,2,'#8a6a42'); M(3,8,1,2,'#8a6a42'); M(1,8,3,1,'#a8845a'); M(2,11,1,1,'#ffe27a'); }
    door(2,3,n); ground(tw+6);
  },
  // a hill hold: a round door in a grassy mound; a stone face; columns, a gilt lintel and twin chimneys
  hill(t,p,n){
    const grass=p.roof, stone=p.wall;
    if (t===3) M(4,4,1,4,stone[0]); else R(7,t===1 ? 7 : 5,2,3,stone[0]);
    dome(8,13,4+t,grass); R(8-4-t,13,8+2*t,1,grass[2]);
    if (t===1){ R(6,10,4,4,stone[2]); door(2,3,n); M(4,11,1,1,p.win); }
    else if (t===2){ block(4,9,8,5,stone); R(4,9,8,1,stone[1]); door(2,4,n); M(5,11,1,2,p.win); }
    else { block(3,8,10,6,stone); R(3,8,10,1,'#e8c45a'); M(4,9,1,5,stone[2]); door(4,5,n); M(5,11,1,1,p.win); M(4,3,1,1,p.acc); }
    ground(10+2*t);
  },
  // black stone, spiked: a spiked hall; broader with horns; a central spiked tower over it
  spiked(t,p,n){
    const spikes=(x: number, y: number, w: number) => { for (let i=0;i<w/2;i+=2){ M(x+i,y-1,1,1,p.trim); M(x+i,y-2,1,1,p.roof[1]); } };
    const w=6+2*t, top=t===3 ? 9 : 8;
    body(w,top,p.wall); spikes(8-w/2,top,w);
    if (t===1){ M(5,10,1,1,p.win); }
    else if (t===2){ M(2,6,1,2,p.trim); M(1,5,1,1,p.trim); M(5,10,1,1,p.win); R(7,9,2,1,p.win); }
    else { block(5,3,6,11,p.wall); roof(8,2,1,p.roof); M(4,4,1,1,p.trim); M(3,3,1,1,p.trim); R(7,5,2,2,p.win); M(3,11,1,1,p.win); R(2,13,12,1,p.acc); }
    door(2,3,n); ground(w+2);
  },
};

/** Draws a house of culture `style` (not the Western: sprites.ts) of tier t, variant v, at (ox,oy) on ctx; abandoned, grey and holed. */
export function drawCultureHouse(ctx: CanvasRenderingContext2D, ox: number, oy: number, style: string, n: NationStyle, v: number, empty: boolean, t: number){
  const look=LOOKS[style]; if (!look) return;
  g=ctx; X=ox; Y=oy;
  const f=[1,0.9,1.08][v%3], p: HP={ ...look.p, roof:f===1 ? look.p.roof : pal(shade(look.p.roof[0],f)) };   // (neighbours differ a little in roof tone)
  if (style==='west') p.wall=pal(['#e9dcc0','#c9a77a','#f4eee0'][((v/3)|0)%3]);   // (and Western walls in daub, ochre or lime)
  FORMS[look.form](Math.max(1,Math.min(3,t)),p,n,look.opt);
  if (empty) forsake(ox,oy,v);
}
/** An abandoned house: its colours faded to grey, holes in its roof. */
function forsake(ox: number, oy: number, v: number){
  const img=g.getImageData(ox,oy,16,16), d=img.data;
  for (let i=0;i<d.length;i+=4){ if (d[i+3]<200) continue; const m=(d[i]+d[i+1]+d[i+2])/3; d[i]=(d[i]*0.3+m*0.7)*0.78; d[i+1]=(d[i+1]*0.3+m*0.7)*0.74; d[i+2]=(d[i+2]*0.3+m*0.7)*0.7; }
  g.putImageData(img,ox,oy);
  const tops: number[]=[]; for (let x=0;x<16;x++){ let y=0; while (y<13 && d[(y*16+x)*4+3]<200) y++; tops.push(y); }
  g.fillStyle='#3a3028'; g.fillRect(ox+6,oy+11,4,1); g.fillRect(ox+6,oy+13,4,1);   // boards across the door
  let h=(v*2654435761+7)>>>0;
  for (let k=0;k<3;k++){ h=(Math.imul(h^(h>>>13),1103515245)+12345)>>>0; const x=2+(h>>>8)%12, y=tops[x]+1+((h>>>4)%2); if (y<12){ g.fillStyle='#2a2420'; g.fillRect(ox+x,oy+y,1,1); } }
}
/** Where cooking smoke rises from a house of culture `style`, tier t, variant v, in plot pixels; null for a Western one (sprites.ts). */
export function cultureChimney(style: string, t: number, _v: number): [number, number] | null {
  const look=LOOKS[style]; if (!look) return null;
  const at: Record<Form, [number, number][]> = {
    gable:[[8,3],[8,0],[11,0]], step:[[8,2],[8,0],[8,0]], long:[[8,5],[8,3],[8,0]], izba:[[8,3],[8,0],[4,4]], flat:[[8,7],[8,3],[8,0]],
    domed:[[8,4],[8,1],[8,0]], round:[[8,4],[8,2],[8,0]], eave:[[8,4],[8,0],[8,0]], spire:[[8,0],[8,0],[8,0]], mush:[[8,3],[8,2],[8,1]],
    tree:[[8,2],[8,1],[8,0]], hill:[[8,6],[8,4],[11,3]], spiked:[[8,6],[8,5],[8,0]],
  };
  return at[look.form][Math.max(1,Math.min(3,t))-1];
}

/* ---------- the village between houses (since v120) ----------
   Houses of one kingdom side by side are joined by a little village: an alley between east–west neighbours with village life in it
   (hens, ducks, sheep, goats, a pig, a dog or cat, flowers, a bench, a cart, pots, barrels ...; since v121, no fences), a garden bed
   and a footpath before a house with another below it, and where four homes meet in a square, something in the middle of them (a well,
   a tree, a lantern, a fountain, a brazier ...), each in the culture's own kind. Purely the look; it is drawn only when a plot is redrawn
   (behind the houses, inside their 16×16 plots), so it costs nothing per frame. Break the square and the piece goes. */
export const Y_E=1, Y_W=2, Y_S=4, Y_CE=8, Y_CW=16;   // a house east, west, south; the four-house square to the south-east, south-west
type Piece = { rows: string[]; c: Record<string, string> };
const PIECES: Record<string, Piece> = {
  well:    { rows:['rRRr','p..p','p..p','sbbs','SssS','SSSS'], c:{ r:'#6a4228', R:'#8a5a34', p:'#5a3a22', s:'#b8b2a8', S:'#8f8a80', b:'#3d6fa0' } },
  oak:     { rows:['.gG.','gGgg','gggd','dggd','.tt.','.tt.'], c:{ g:'#4f8f3a', G:'#6fb04a', d:'#3a6a2a', t:'#6b4a2c' } },
  pine:    { rows:['.gg.','.Gg.','gGgd','Gggd','gggd','.tt.'], c:{ g:'#2f6a3a', G:'#4a8a4a', d:'#24502c', t:'#5a3a22' } },
  palm:    { rows:['G..G','gGGg','g..g','.tt.','.tt.','.TT.'], c:{ g:'#3f8a3a', G:'#6ab04a', t:'#9a7444', T:'#7a5634' } },
  haystack:{ rows:['.hh.','hHhh','hhhH','hhhh','dddd'], c:{ h:'#c9a35a', H:'#e0bf72', d:'#8a6a34' } },
  lamp:    { rows:['.kk.','.yy.','.kk.','.kk.','.kk.','kkkk'], c:{ y:'#ffd86b', k:'#3a3a44' } },
  lantern: { rows:['SSSS','.yy.','.ss.','.ss.','ssss'], c:{ S:'#c8c2b8', s:'#a8a298', y:'#ffd86b' } },
  fountain:{ rows:['.bb.','.Bb.','.ss.','sbbs','SSSS'], c:{ b:'#6ab0e0', B:'#bfe4ff', s:'#e0dcd2', S:'#a8a298' } },
  urn:     { rows:['.oo.','oOoo','.oo.','.oo.','oooo'], c:{ o:'#c0603a', O:'#e08a5a' } },
  brazier: { rows:['.FF.','fFFf','kkkk','.kk.','kkkk'], c:{ f:'#ff7a2a', F:'#ffd86b', k:'#3a3036' } },
  crystal: { rows:['.cc.','.Cc.','cCcc','cCcc','.cc.'], c:{ c:'#7fd8ec', C:'#e0f8ff' } },
  shroom:  { rows:['rrrr','rWrr','.ss.','.ss.'], c:{ r:'#d23a3a', W:'#fff6e8', s:'#efe2c8' } },
  statue:  { rows:['.ww.','.ww.','wwww','.ww.','SSSS','SSSS'], c:{ w:'#ecebe6', S:'#a8a298' } },
  barrel:  { rows:['bBBb','kkkk','bBBb','bBBb','kkkk'], c:{ b:'#8a5a34', B:'#a87444', k:'#3a2a1a' } },
  stupa:   { rows:['.yy.','.ww.','wwww','wwww','SSSS'], c:{ y:'#e8c45a', w:'#f2eee6', S:'#a8a298' } },
};
/** What stands in the alley between two homes side by side: 6 wide (the left home draws its 3 columns, the right one its 3), on row 14. */
const ITEMS: Record<string, Piece> = {
  chickens:{ rows:['r...r.','ww..ww','.y...y'], c:{ r:'#d23a3a', w:'#f4f0e6', y:'#e8a030' } },
  ducks:   { rows:['o...o.','yy..yy','.yy..y'], c:{ o:'#e88a2a', y:'#f0d050' } },
  sheep:   { rows:['.www..','kwwww.','.wwww.','.k..k.'], c:{ w:'#f2f0ea', k:'#3a3230' } },
  goat:    { rows:['h.....','kbbbb.','.bbbb.','.k..k.'], c:{ h:'#d8d0c0', b:'#a8845a', k:'#4a3426' } },
  pig:     { rows:['.ppp..','Spppp.','.k..k.'], c:{ p:'#f0b0b8', S:'#e08890', k:'#9a5a5a' } },
  dog:     { rows:['dd...d','ddddd.','.d..d.'], c:{ d:'#8a5a34' } },
  cat:     { rows:['c.c...','cccc.c','.cccc.'], c:{ c:'#5a5a5e' } },
  rabbit:  { rows:['w.w...','www...','wwww..'], c:{ w:'#e8e2d8' } },
  flowers: { rows:['p.y.p.','gggggg','.gggg.'], c:{ p:'#e86a9a', y:'#f0d050', g:'#4f8f3a' } },
  bench:   { rows:['BBBBBB','bbbbbb','k....k'], c:{ B:'#6a4428', b:'#8a5a34', k:'#4a3020' } },
  cart:    { rows:['.hhhh.','hHhhhh','wwwwww','.o..o.'], c:{ h:'#d8b060', H:'#f0d080', w:'#7a5a34', o:'#3a2a1a' } },
  pots:    { rows:['g....g','oo..oo','OO..OO'], c:{ g:'#4f8f3a', o:'#c0603a', O:'#9a4a2a' } },
  barrels: { rows:['bb..bb','kk..kk','bb..bb'], c:{ b:'#8a5a34', k:'#3a2a1a' } },
  shrooms: { rows:['rr..rr','rW..Wr','.s..s.'], c:{ r:'#d23a3a', W:'#fff6e8', s:'#efe2c8' } },
  crystals:{ rows:['.c..c.','cC..Cc','cc..cc'], c:{ c:'#7fd8ec', C:'#e0f8ff' } },
  rocks:   { rows:['..ss..','.sSss.','ssssss'], c:{ s:'#6e6a66', S:'#9a948a' } },
  embers:  { rows:['f....f','F....F','kk..kk'], c:{ f:'#ff7a2a', F:'#ffd86b', k:'#3a3036' } },
};
interface Kit { lane: [string, string]; flowers: string[]; pieces: string[]; items: string[]; }
const KIT = (lane: [string, string], flowers: string[], pieces: string[], items: string[]): Kit => ({ lane, flowers, pieces, items });
const COBBLE: [string, string]=['#b8ac90','#9a8e74'], SAND: [string, string]=['#dcc492','#c2a674'], EARTH: [string, string]=['#a8885a','#8a6c44'], MOSS: [string, string]=['#8aa86a','#6e8c52'], ASH: [string, string]=['#4a4250','#3a3440'];
const KITS: Record<Form | 'west', Kit> = {
  west:  KIT(COBBLE,['#e04a4a','#f0d050'], ['well','oak','haystack'],   ['chickens','sheep','pig','flowers','cart','dog']),
  gable: KIT(COBBLE,['#e04a4a','#f0d050','#c070e0'], ['well','oak','lamp'], ['chickens','flowers','bench','cat','pig','cart']),
  step:  KIT(COBBLE,['#e04a4a','#f0f0f0'], ['lamp','oak','well'],      ['flowers','bench','barrels','cat','ducks']),
  long:  KIT(EARTH, ['#f0d050','#8ac0ff'], ['pine','haystack','well'],  ['sheep','goat','barrels','chickens','dog']),
  izba:  KIT(EARTH, ['#e04a4a','#ffffff'], ['well','pine','haystack'],  ['chickens','goat','cart','dog','flowers']),
  flat:  KIT(SAND,  ['#e08ac0','#f0d050'], ['palm','urn','fountain'],   ['goat','pots','chickens','cat']),
  domed: KIT(SAND,  ['#e04a4a','#ffffff'], ['fountain','palm','urn'],   ['pots','cat','flowers','chickens']),
  round: KIT(EARTH, ['#f0d050','#e08a3a'], ['oak','haystack','urn'],    ['goat','chickens','pots','dog']),
  eave:  KIT(COBBLE,['#f0a0c0','#ffffff'], ['lantern','pine','stupa'],  ['ducks','flowers','bench','cat']),
  spire: KIT(MOSS,  ['#bfe8ff','#f0f0ff'], ['crystal','statue','lamp'], ['flowers','crystals','bench','rabbit']),
  mush:  KIT(MOSS,  ['#d23a3a','#fff6e8'], ['shroom','oak','shroom'],   ['shrooms','flowers','ducks','rabbit']),
  tree:  KIT(MOSS,  ['#f0d050','#c070e0'], ['oak','lantern','pine'],    ['flowers','rabbit','shrooms','bench']),
  hill:  KIT(EARTH, ['#f0d050','#e08a3a'], ['barrel','brazier','pine'], ['barrels','rocks','goat','cart']),
  spiked:KIT(ASH,   ['#ff7a2a','#8a3a3a'], ['brazier','crystal','brazier'], ['rocks','embers','cat']),
};
/** A culture's yard kit (west for the Western houses). */
function kitOf(style: string){ const l=LOOKS[style]; const k=l ? KITS[l.form] : KITS.west;
  return style==='crystal' || style==='frost' ? { ...k, pieces:['crystal','statue','crystal'] } : style==='babylon' || style==='egypt' || style==='persian' ? { ...k, pieces:['palm','fountain','palm'] } : k; }
/** The alley between two homes side by side, as the left one (x 13–15) or the right one (x 0–2) draws its half: a lane of the culture's
    ground running between them, and in it, unless the square's piece stands there, something of village life (h picks which). */
function alley(left: boolean, k: Kit, h: number, piece: boolean){
  const [c,d]=k.lane, x=left ? 14 : 0;
  R(x,10,2,6,c); for (let y=11;y<16;y+=2) P(left ? 15 : 0,y,d); P(left ? 14 : 1,12+(h&1)*2,d);   // (cobbles, the same pattern from both sides)
  if (piece) return;
  const it=ITEMS[k.items[(h>>3)%k.items.length]], top=15-it.rows.length;
  it.rows.forEach((row,j) => { for (let i=0;i<3;i++){ const ch=row[left ? i : i+3]; if (ch!=='.') P(left ? 13+i : i,top+j,it.c[ch]); } });
}
/** Draws the yard of a house at (ox,oy) on ctx, of culture `style`, with neighbour mask m (Y_* bits) and a hash per neighbour (hE for the
    one to its east and the square to its south-east, hW for the west and south-west: the two houses that share them pass the same). */
export function drawYard(ctx: CanvasRenderingContext2D, ox: number, oy: number, style: string, m: number, hE: number, hW: number){
  if (!m) return;
  g=ctx; X=ox; Y=oy; const k=kitOf(style);
  if (m&Y_E) alley(true,k,hE,!!(m&Y_CE));
  if (m&Y_W) alley(false,k,hW,!!(m&Y_CW));
  if (m&Y_S){
    for (let x=3;x<=12;x++){ if (x===7 || x===8) continue; P(x,15,'#3f7f32'); }
    M(3,15,1,1,k.flowers[0]); M(5,15,1,1,k.flowers[1%k.flowers.length]); M(4,14,1,1,'#3f7f32'); M(6,14,1,1,'#3f7f32');
    R(7,14,2,2,k.lane[0]); P(7,15,k.lane[1]);   // the footpath from the door
  }
  const piece=(h: number, left: boolean) => {
    const pc=PIECES[k.pieces[h%k.pieces.length]], top=16-pc.rows.length;
    pc.rows.forEach((row,j) => { for (let i=0;i<2;i++){ const ch=row[left ? i : i+2]; if (ch!=='.') P(left ? 14+i : i,top+j,pc.c[ch]); } });
  };
  if (m&Y_CE) piece(hE,true);
  if (m&Y_CW) piece(hW,false);
}
