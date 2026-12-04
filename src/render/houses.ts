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

/* ---------- drawing: a 16×16 plot at (X,Y), mirrored for odd variants ---------- */
let g: CanvasRenderingContext2D, X=0, Y=0, FL=false;
const R = (x: number, y: number, w: number, h: number, c: string) => { if (w<=0 || h<=0) return; g.fillStyle=c; g.fillRect(X+(FL ? 16-x-w : x),Y+y,w,h); };
const P = (x: number, y: number, c: string) => R(x,y,1,1,c);
const SH='rgba(14,24,8,.3)', DOOR='#33241a';
/** A lit block: light on its left, shade on its right. */
function block(x: number, y: number, w: number, h: number, [c,l,d]: Pal3){ R(x,y,w,h,c); R(x,y,1,h,l); R(x+w-1,y,1,h,d); }
/** A pitched roof w wide at row `base`, rising h rows. */
function tri(x: number, w: number, base: number, h: number, [c,l,d]: Pal3){
  for (let i=0;i<h;i++){ const k=Math.round(i*(w/2)/h), ww=w-2*k; if (ww<=0) break; R(x+k,base-i,ww,1,c); P(x+k,base-i,l); P(x+k+ww-1,base-i,d); }
}
function dome(cx: number, base: number, r: number, [c,l,d]: Pal3){
  for (let dy=0;dy<=r;dy++){ const h=Math.round(Math.sqrt(r*r-dy*dy)); if (!h) continue; R(cx-h,base-dy,h*2,1,c); P(cx-h,base-dy,l); P(cx+h-1,base-dy,d); }
}
/** An East Asian roof with upturned eaves, w wide at row y. */
function eave(x: number, w: number, y: number, [c,l,d]: Pal3){ R(x,y,w,1,d); P(x,y-1,c); P(x+w-1,y-1,c); R(x+1,y-1,w-2,1,c); R(x+2,y-2,w-4,1,c); R(x+3,y-3,w-6,1,l); }
/** A door in the kingdom's colour, its sill on row 13. */
const door = (x: number, w: number, h: number, n: NationStyle) => { R(x,14-h,w,h,n.roofD); R(x,14-h,w,1,n.roof); R(x+(w>>1),13-(h>>1),1,1,DOOR); };
const win = (x: number, y: number, c: string, h=1) => R(x,y,1,h,c);
const ground = (x0=2, x1=14) => R(x0,14,x1-x0,1,SH);

type Draw = (t: number, p: HP, n: NationStyle, opt?: string) => void;
const FORMS: Record<Form, Draw> = {
  // a house under a pitched roof: a cottage, a two-storey house, a house with a tower
  gable(t,p,n,opt){
    const steep=opt==='steep' ? 1 : opt==='low' ? -1 : 0;
    if (t===1){ block(3,9,10,5,p.wall); tri(2,12,8,5+steep,p.roof); R(10,4-steep,1,3,p.roof[2]); door(7,2,3,n); win(4,10,p.win); win(11,10,p.win); }
    else if (t===2){ block(2,7,12,7,p.wall); R(2,10,12,1,p.trim); tri(1,14,6,6+steep,p.roof); R(11,1,1,3,p.roof[2]); door(7,2,3,n); for (const x of [4,11]){ win(x,8,p.win); win(x,11,p.win); } }
    else { block(10,4,5,10,p.wall); tri(9,7,3,4+steep,p.roof); win(12,6,p.win); win(12,9,p.win); block(1,7,10,7,p.wall); R(1,10,10,1,p.trim); tri(0,12,6,5+steep,p.roof); door(5,2,3,n); for (const x of [3,8]){ win(x,8,p.win); win(x,11,p.win); } P(12,3-(4+steep),p.acc); }
    ground();
  },
  // brick townhouses under stepped gables
  step(t,p,n){
    const house=(x: number, w: number, y: number) => { block(x,y,w,14-y,p.wall); for (let i=0;i<3 && w-2*i>1;i++) R(x+i,y-2-i*2,w-2*i,2,p.wall[0]); R(x,y,w,1,p.trim); };
    if (t===1){ house(4,8,7); door(7,2,3,n); win(5,9,p.win,2); win(10,9,p.win,2); win(7,5,p.win); }
    else if (t===2){ house(1,7,7); house(8,7,6); door(3,2,3,n); door(10,2,3,n); for (const x of [2,6,9,13]) win(x,9,p.win,2); }
    else { house(1,14,5); R(6,0,4,1,p.wall[0]); for (const x of [3,6,9,12]){ win(x,7,p.win,2); win(x,10,p.win,2); } door(7,2,3,n); P(7,0,p.acc); P(8,0,p.acc); }
    ground(1,15);
  },
  // a timber longhouse under a steep roof, carved heads at the gables
  long(t,p,n){
    const roof=(x0: number, x1: number, base: number, h: number) => { for (let i=0;i<h;i++){ R(x0+i,base-i,x1-x0-2*i,1,i===h-1 ? p.roof[1] : p.roof[0]); P(x0+i,base-i,p.roof[1]); P(x1-i-1,base-i,p.roof[2]); } };
    if (t===1){ block(2,10,12,4,p.wall); for (let x=4;x<13;x+=3) R(x,10,1,4,p.wall[2]); roof(1,15,9,5); P(1,8,p.trim); P(14,8,p.trim); door(7,2,3,n); }
    else if (t===2){ block(1,9,14,5,p.wall); for (let x=3;x<14;x+=3) R(x,9,1,5,p.wall[2]); roof(0,16,8,6); P(0,6,p.trim); P(15,6,p.trim); door(7,2,3,n); win(3,11,p.win); win(12,11,p.win); }
    else { block(1,9,14,5,p.wall); roof(0,16,8,5); block(10,3,4,6,p.wall); tri(9,6,2,3,p.roof); P(11,0,p.trim); R(10,4,4,1,p.acc); door(6,2,3,n); win(3,11,p.win); win(12,6,p.win); P(0,7,p.trim); }
    ground(1,15);
  },
  // a log izba with a carved gable; an onion dome on the grand one
  izba(t,p,n){
    const logs=(x: number, y: number, w: number, h: number) => { block(x,y,w,h,p.wall); for (let j=y+1;j<y+h;j+=2) R(x,j,w,1,p.wall[2]); };
    if (t===1){ logs(3,9,10,5); tri(2,12,8,5,p.roof); P(7,4,p.trim); P(8,4,p.trim); R(6,6,4,1,p.trim); door(7,2,3,n); R(4,10,2,2,p.win); R(4,10,2,1,p.trim); }
    else if (t===2){ logs(2,7,12,7); tri(1,14,6,6,p.roof); R(6,4,4,1,p.trim); P(7,2,p.trim); P(8,2,p.trim); door(7,2,3,n); for (const x of [3,11]){ R(x,8,2,2,p.win); R(x,8,2,1,p.trim); } }
    else {
      logs(1,8,14,6); tri(0,16,7,4,p.roof); block(6,4,4,4,p.wall);
      const o=pal(p.acc); R(6,2,4,2,o[0]); R(5,3,6,1,o[0]); P(5,3,o[1]); R(7,1,2,1,o[0]); P(7,0,p.trim); P(8,0,p.trim);
      door(7,2,3,n); for (const x of [3,11]){ R(x,9,2,2,p.win); R(x,9,2,1,p.trim); }
    }
    ground(1,15);
  },
  // a flat-roofed house: plastered, mud or glazed; parapets, merlons, beams, stepped tops, a little dome
  flat(t,p,n,opt){
    const top=(x: number, y: number, w: number) => {
      R(x,y,w,1,p.trim);
      if (opt==='merlon') for (let i=0;i<w;i+=2) P(x+i,y-1,p.trim);
      if (opt==='step'){ R(x+1,y-1,w-2,1,p.trim); R(x+2,y-2,w-4,1,p.wall[0]); }
      if (opt==='beams'){ for (let i=1;i<w;i+=3) P(x+i,y+3,'#5a3a22'); P(x-1,y+4,'#5a3a22'); P(x+w,y+4,'#5a3a22'); }
    };
    const box=(x: number, y: number, w: number, h: number) => {
      if (opt==='batter'){ for (let j=0;j<h;j++){ const k=j>>2; R(x-k,y+j,w+2*k,1,p.wall[0]); P(x-k,y+j,p.wall[1]); P(x+w+k-1,y+j,p.wall[2]); } R(x,y,w,2,p.roof[0]); }
      else block(x,y,w,h,p.wall);
      top(x,y,w); R(x,y+2,w,1,p.acc);
    };
    if (t===1){ box(3,8,10,6); door(7,2,4,n); win(4,10,'#2a1e18'); win(11,10,'#2a1e18'); }
    else if (t===2){ box(2,9,12,5); box(6,4,7,5); for (let i=0;i<4;i++) P(3+i,8-i,p.trim); door(4,2,3,n); win(10,6,'#2a1e18'); win(11,11,'#2a1e18'); }
    else {
      box(1,7,14,7); if (opt==='dome' || opt==='batter'){ dome(8,6,4,opt==='dome' ? p.roof : pal(p.acc)); P(8,1,p.acc); } else { box(10,2,4,5); win(12,4,'#2a1e18'); }
      door(7,2,4,n); for (const x of [3,12]) win(x,10,'#2a1e18');
    }
    ground(1,15);
  },
  // a white house under a dome; a minaret or a cross on the grand one
  domed(t,p,n,opt){
    const fin=(x: number, y: number) => { if (opt==='cross'){ R(x,y-2,1,3,p.acc); P(x-1,y-1,p.acc); P(x+1,y-1,p.acc); } else { P(x,y,p.acc); P(x,y-1,p.acc); } };
    if (t===1){ block(4,9,8,5,p.wall); R(4,9,8,1,p.trim); dome(8,8,3,p.roof); fin(8,4); door(7,2,3,n); win(5,11,'#2a3a5a'); win(10,11,'#2a3a5a'); }
    else if (t===2){ block(2,8,12,6,p.wall); R(2,8,12,1,p.trim); dome(8,7,4,p.roof); fin(8,2); dome(12,7,2,p.roof); door(7,2,3,n); for (const x of [4,11]) win(x,10,'#2a3a5a',2); }
    else {
      if (opt==='minaret'){ block(13,1,2,13,p.wall); R(12,4,4,1,p.trim); tri(13,2,0,2,p.roof); }
      block(1,8,12,6,p.wall); R(1,8,12,1,p.trim); dome(7,7,5,p.roof); fin(7,1); dome(2,7,1,p.roof);
      door(6,2,3,n); for (const x of [3,10]) win(x,10,'#2a3a5a',2);
    }
    ground(1,15);
  },
  // round huts under conical thatch; white gers; stone round towers with domes
  round(t,p,n,opt){
    const hut=(cx: number, w: number, h: number) => {
      const x=cx-(w>>1);
      block(x,14-h,w,h,p.wall);
      if (opt==='ger'){ dome(cx,14-h,(w>>1)+1,p.roof); R(x,14-h,w,1,p.trim); P(cx,14-h-(w>>1)-1,p.acc); }
      else if (opt==='tower'){ dome(cx,14-h,w>>1,p.roof); P(cx,14-h-(w>>1)-1,p.acc); }
      else tri(x-1,w+2,13-h,(w>>1)+2,p.roof);
    };
    if (t===1){ hut(8,8,4); door(7,2,3,n); }
    else if (t===2){ hut(5,6,4); hut(11,7,5); door(10,2,3,n); }
    else { R(0,11,16,3,p.trim); R(0,11,16,1,shade(p.trim,1.15)); hut(4,6,4); hut(12,6,4); hut(8,8,7); door(7,2,3,n); }
    ground(1,15);
  },
  // walls between red or dark posts under upturned eaves; two roofs, then a pagoda
  eave(t,p,n,opt){
    const steep=opt==='steep';
    const tier=(x: number, w: number, y: number, h: number) => { block(x,y,w,h,p.wall); R(x,y,1,h,p.trim); R(x+w-1,y,1,h,p.trim); eave(x-2,w+4,y-1,p.roof); if (steep) R(x+1,y-4,w-2,1,p.roof[1]); };
    if (t===1){ tier(3,10,9,5); door(7,2,3,n); win(5,11,p.win); win(10,11,p.win); }
    else if (t===2){ tier(3,10,10,4); tier(5,6,5,3); door(7,2,3,n); }
    else { tier(3,10,11,3); tier(4,8,7,2); tier(5,6,3,2); R(7,0,2,1,p.acc); door(7,2,3,n); }
    ground(1,15);
  },
  // slender spires: a tower and an annex, then more
  spire(t,p,n){
    const sp=(x: number, top: number, w: number) => { block(x,top,w,14-top,p.wall); tri(x-1,w+2,top-1,w+2,p.roof); R(x+1,top+1,1,Math.max(1,13-top-2),p.trim); };
    if (t===1){ sp(9,9,3); sp(4,5,4); door(5,2,3,n); win(6,7,p.win); }
    else if (t===2){ sp(1,9,3); sp(12,8,3); sp(6,3,4); door(7,2,3,n); win(7,6,p.win); }
    else { sp(1,8,3); sp(12,8,3); sp(4,4,3); sp(9,3,3); R(7,6,2,1,p.acc); door(7,2,3,n); P(10,0,p.acc); }
    ground(1,15);
  },
  // a mushroom house: a door in the stem under a spotted cap
  mush(t,p,n){
    const m=(cx: number, base: number, w: number, r: number, h: number) => { block(cx-(w>>1),base,w,14-base,p.wall); dome(cx,base,r,p.roof); R(cx-r,base,r*2,1,p.roof[2]); P(cx-(r>>1),base-(r>>1),p.trim); P(cx+(r>>1),base-r+1,p.trim); P(cx,base-r+(h>0 ? 1 : 2),p.trim); };
    if (t===1){ m(8,9,4,5,0); door(7,2,3,n); win(9,10,'#ffd86b'); }
    else if (t===2){ m(12,10,3,3,0); m(7,8,5,6,0); door(6,2,3,n); win(8,9,'#ffd86b'); }
    else { m(13,11,2,3,0); m(3,11,2,3,0); m(8,9,5,6,1); block(7,1,3,3,p.wall); dome(8,2,3,p.roof); P(7,0,p.trim); door(7,2,3,n); }
    ground(1,15);
  },
  // a house in a tree: a door in the trunk, lanterns, platforms among the leaves
  tree(t,p,n){
    const leaf=p.roof, leaf2=pal(p.trim);
    if (t===1){ block(7,8,3,6,p.wall); dome(8,8,6,leaf); dome(5,6,3,leaf2); door(7,2,3,n); win(9,10,'#ffd86b'); }
    else if (t===2){ block(6,7,4,7,p.wall); dome(8,8,7,leaf); dome(11,4,3,leaf2); R(1,10,5,1,'#8a6a42'); block(2,8,3,2,pal(p.acc)); R(1,7,5,1,n.roof); door(7,2,3,n); }
    else { block(6,6,4,8,p.wall); dome(8,7,7,leaf); dome(4,4,3,leaf2); dome(12,3,3,leaf2); R(3,9,10,1,'#8a6a42'); block(4,6,3,3,pal(p.acc)); block(10,6,3,3,pal(p.acc)); R(3,5,5,1,n.roof); R(9,5,5,1,n.roof); door(7,2,3,n); P(2,8,'#ffe27a'); P(13,8,'#ffe27a'); }
    ground(1,15);
  },
  // a hill hold: a round door in a grassy mound, a stone face with glowing windows, a forge's chimney
  hill(t,p,n){
    const grass=p.roof, stone=p.wall;
    if (t===1){ dome(8,13,6,grass); R(2,13,12,1,grass[2]); R(6,9,4,5,stone[2]); door(7,2,4,n); win(4,11,p.win); win(11,11,p.win); R(12,5,2,3,stone[0]); P(12,4,p.acc); }
    else if (t===2){ dome(8,13,7,grass); block(3,8,10,6,stone); R(3,8,10,1,stone[1]); door(7,2,4,n); for (const x of [4,11]) win(x,10,p.win,2); R(12,2,2,4,stone[0]); P(12,1,p.acc); }
    else { R(0,6,16,8,shade(p.trim,1)); dome(8,8,7,grass); block(2,6,12,8,stone); R(3,7,2,7,stone[2]); R(11,7,2,7,stone[2]); R(2,6,12,1,'#e8c45a'); door(6,4,5,n); for (const x of [6,9]) win(x,13,p.acc); R(13,0,2,5,stone[0]); P(13,0,p.acc); }
    ground(1,15);
  },
  // a spiked tower of black stone, windows aglow
  spiked(t,p,n){
    const spikes=(x: number, y: number, w: number) => { for (let i=0;i<w;i+=2){ P(x+i,y-1,p.trim); P(x+i,y-2,p.roof[1]); } };
    if (t===1){ block(4,8,8,6,p.wall); spikes(4,8,8); door(7,2,3,n); win(5,10,p.win); win(10,10,p.win); }
    else if (t===2){ block(2,9,12,5,p.wall); spikes(2,9,12); block(5,4,6,5,p.wall); spikes(5,4,6); P(4,3,p.trim); P(11,3,p.trim); door(7,2,3,n); win(7,6,p.win); win(8,6,p.win); }
    else { block(1,9,14,5,p.wall); spikes(1,9,14); block(5,2,6,7,p.wall); tri(4,8,1,4,p.roof); P(4,3,p.trim); P(3,2,p.trim); P(11,3,p.trim); P(12,2,p.trim); door(7,2,3,n); win(7,5,p.win,2); win(8,5,p.win,2); R(1,13,14,1,p.acc); }
    ground(1,15);
  },
};

/** Draws a house of culture `style` (not the Western: sprites.ts) of tier t, variant v, at (ox,oy) on ctx; abandoned, grey and holed. */
export function drawCultureHouse(ctx: CanvasRenderingContext2D, ox: number, oy: number, style: string, n: NationStyle, v: number, empty: boolean, t: number){
  const look=LOOKS[style]; if (!look) return;
  g=ctx; X=ox; Y=oy; FL=!!(v&1);
  FORMS[look.form](Math.max(1,Math.min(3,t)),look.p,n,look.opt);
  FL=false;
  if (empty) forsake(ox,oy,v);
}
/** An abandoned house: its colours faded to grey, holes in its roof. */
function forsake(ox: number, oy: number, v: number){
  const img=g.getImageData(ox,oy,16,16), d=img.data;
  for (let i=0;i<d.length;i+=4){ if (d[i+3]<200) continue; const m=(d[i]+d[i+1]+d[i+2])/3; d[i]=(d[i]*0.3+m*0.7)*0.78; d[i+1]=(d[i+1]*0.3+m*0.7)*0.74; d[i+2]=(d[i+2]*0.3+m*0.7)*0.7; }
  g.putImageData(img,ox,oy);
  const tops: number[]=[]; for (let x=0;x<16;x++){ let y=0; while (y<13 && d[(y*16+x)*4+3]<200) y++; tops.push(y); }
  let h=(v*2654435761+7)>>>0;
  for (let k=0;k<3;k++){ h=(Math.imul(h^(h>>>13),1103515245)+12345)>>>0; const x=2+(h>>>8)%12, y=tops[x]+1+((h>>>4)%2); if (y<12){ g.fillStyle='#2a2420'; g.fillRect(ox+x,oy+y,1,1); } }
}
/** Where cooking smoke rises from a house of culture `style`, tier t, variant v, in plot pixels; null for a Western one (sprites.ts). */
export function cultureChimney(style: string, t: number, v: number): [number, number] | null {
  const look=LOOKS[style]; if (!look) return null;
  const at: Record<Form, [number, number][]> = {
    gable:[[10,3],[11,1],[12,1]], step:[[7,3],[11,2],[8,0]], long:[[8,4],[8,2],[11,0]], izba:[[8,4],[8,2],[8,0]], flat:[[10,6],[9,2],[12,1]],
    domed:[[8,4],[8,2],[7,1]], round:[[8,7],[11,6],[8,4]], eave:[[8,6],[8,2],[8,0]], spire:[[6,1],[8,0],[10,0]], mush:[[8,4],[7,2],[8,0]],
    tree:[[8,2],[8,1],[8,0]], hill:[[12,4],[12,1],[13,0]], spiked:[[8,6],[8,3],[8,1]],
  };
  const [x,y]=at[look.form][Math.max(1,Math.min(3,t))-1];
  return v&1 ? [15-x,y] : [x,y];
}
