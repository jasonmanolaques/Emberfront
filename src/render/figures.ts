/* ---------- people at 12×24 (prototype): three times the detail of the 4×8 figures, shown half again as big ----------
   Each figure is put together from layers of text grids, facing right: what is behind him (a shield on the far arm, wings, arrows), the
   legs (standing, mid-step, or astride a horse), the body, the head, then the weapon (held, or striking) and anything in front. The body's
   box is 12 wide and 24 tall, its top-left at (0,0), the soles on row 23; a pixel here is half a map pixel, so the body stands 6×12 map
   pixels (the 4×8 figure stood 4×8). Letters stand for colours: each figure has its own; k K are the skin and its shade, y Y the hair,
   e the eyes, @ # % the kingdom's colour, its dark and its light. */
import { rows, sprite, flipped, type Pal } from './pixel';
import { styleOf } from './style';

/** The sprite canvas, in figure pixels (half a map pixel each), and where the body's box sits in it. */
export const FW = 40, FH = 48;
const OX = 14, OY = 18;
/** Drawn at FW/2 × FH/2 map pixels: from the body's centre column (the 4×8 figure's bx+2), FIG_CX map pixels to the canvas's left edge;
    from the soles' row (the 4×8 figure's fy), FIG_FEET map pixels up to its top. */
export const FIG_CX = 10, FIG_FEET = 20;

const SKIN = ['#f1c9a5','#d9a679','#a8744f','#7a5236'];
const SKIN_D = ['#d8a988','#bb875d','#8a5c3b','#5e3e28'];
const HAIR = ['#3b2a1e','#7a4a24','#c9a060','#26262c'];
const HAIR_D = ['#241910','#55331a','#9c7a44','#151518'];
const BLOOD = '#9a1a14', BLOOD_D = '#6a0f0c';

interface Layer { x: number; y: number; g: string[] }
interface Fig {
  pal: Pal;
  back?: Layer[];
  backStrike?: Layer[];   // behind him while striking, if not the same as at rest (the hoplon brought round in front)
  legs?: [Layer, Layer];
  seat?: Layer;           // the legs astride a horse
  body: Layer;
  head: Layer;
  rest: Layer[];
  strike: Layer[];
  front?: Layer[];        // over everything, at rest
  strikeFront?: Layer[];  // over everything, striking (drawn before the strike's weapon)
  wounds: [number, number][];
}
const L = (x: number, y: number, ...g: string[]): Layer => ({ x, y, g });
const col = (x: number, y: number, n: number, ch: string): Layer => ({ x, y, g: Array(n).fill(ch) });
const line = (x: number, y: number, s: string): Layer => ({ x, y, g: [s] });

/* ---------- shared parts ---------- */
/** Plain legs: trousers l L, shoes f; standing and mid-step. */
const LEGS: [Layer, Layer] = [
  L(1,15, '...lllllll..', '....lLl.lL..', '....lL..lL..', '....lL..lL..', '....lL..lL..', '....lL..lL..', '....lL..lL..', '....ff..fff.', '...fff..ffff'),
  L(1,15, '...lllllll..', '...llL..lLl.', '..llL....lL.', '..lL.....lL.', '.llL.....llL', '.lL.......lL', '.lL.......lL', 'fff.......fff', 'ff........fff'),
].map(l => ({ ...l, x: 0 })) as [Layer, Layer];
/** Astride a horse: the thigh along the horse's back, the shin down its side. */
const SEAT = L(0,15, '...lllllll..', '...LllllllL.', '........llL.', '........llL.', '........ffL.', '........fff.', '........ffff');
/** A bare head, hair at the back, facing right. */
const BARE = L(0,0, '....yyyy....', '...yyyyyyy..', '..Yyyyyykkk.', '..YyyKkkkek.', '..YyykKkkkkk', '...YykkkkkK.', '....YKkkkK..');

/* ---------- the figures ---------- */
const FIG: Record<string, Fig> = {};

// a villager: a tunic in the kingdom's colour, belted, over brown trousers
FIG.villager = {
  pal: { l:'#6a4a30', L:'#4d3522', f:'#2e241c', b:'#5a3c22' },
  body: L(0,7, '.....KkK....', '...#@@@@@...', '..#@@@@@@%..', '..#@@@@@@%%.', '..#@@@@@@%%.', '..#bbbbbb%%.', '..#@@@@@@kk.', '...#@@@@@@..'),
  head: BARE,
  rest: [], strike: [ L(8,10, '%%%kk') ],
  wounds: [[5,10],[4,3],[7,13]],
};

// a soldier in mail (tier 2): a steel cap with a crest in the kingdom's colour over a mail coif, a tabard over mail, a spear
FIG.mail = {
  pal: { m:'#d4dbe1', M:'#9aa4ad', c:'#8d949b', C:'#6c737a', b:'#5a3c22', l:'#5a4636', L:'#3f3126', f:'#2e241c', s:'#7a5634', p:'#e6e2d6' },
  body: L(0,7, '....cccc....', '...c@@@@@c..', '..cc@@@@@cc.', '..cC@@%@@Cc.', '..cC@@%@@kk.', '..cbbbbbbbk.', '..C@@@@@@@C.', '..C#@@@@@@C.'),
  head: L(0,-2, '.....%@@....', '....@@@#....', '...mmmmMm...', '..mmmmmmMm..', '..ccccckkk..', '..ccckkkek..', '..ccckkkkkk.', '..cccckkkK..', '...ccccKK...'),
  rest: [ col(10,-6,30,'s'), L(10,-9, 'p', 'p', 'p'), L(9,11, 'k.k') ],
  strike: [ line(-4,10,'ssssssssssssssssssss'), L(16,9, '.pp', 'pppp', '.pp'), L(8,10,'kk') ],
  wounds: [[6,10],[3,9],[5,19]],
};

// Hoplites (Sparta): a bronze Corinthian helm under a tall red crest, a white linen cuirass with its strips over a red tunic, bronze
// greaves, sandals; the great round hoplon with its red lambda on the far arm (brought round in front to fight), the long spear
const HOPLON = ['....BBBB....', '..BBbbbbBB..', '.BbbbbbbbbB.', '.BbbbΛΛbbbB.', 'BbbbΛΛΛΛbbbB', 'BbbbΛbbΛbbbB', 'BbbΛΛbbΛΛbbB', 'BbbΛbbbbΛbbB', '.BΛΛbbbbΛΛB.', '.BbbbbbbbbB.', '..BBbbbbBB..', '....BBBB....'];
FIG[1] = {
  pal: { H:'#c9a24a', h:'#ecd07e', d:'#8a6a2a', R:'#c0392e', r:'#7a2018', W:'#f1ece0', V:'#c9c0aa', C:'#a8281e', c:'#741a14',
         G:'#c9a24a', g:'#8a6a2a', S:'#6a4424', s:'#8a6a3c', p:'#e6eaee', B:'#b08a3a', b:'#f4f1e8', Λ:'#a8281e' },
  back: [ L(-6,6, ...HOPLON), L(-2,17, 'C', 'Cc', 'cC', 'c') ],
  backStrike: [ L(-2,10, 'C', 'Cc', 'cC', 'Cc', 'cC', 'c') ],
  legs: [
    L(0,15, '....CcCcC...', '....kk.kk...', '....kK.kK...', '....GG.GG...', '....Gg.Gh...', '....Gg.Gg...', '....Gg.Gg...', '....SS.SSS..', '...SSS.SSSS.'),
    L(0,15, '...CcCcCc...', '...kkK.kkK..', '..kkK...kK..', '..GG.....GG.', '.GGg.....Gh.', '.Gg......Gg.', '.Gg......Gg.', 'SSS......SSS', 'SS.......SSSS'),
  ],
  body: L(0,7, '.....kKk....', '...VWWWWW...', '..VWWWWWWWh.', '..VWWWWWWhh.', '..VWWWWWWkk.', '..CCCCCCCkk.', '..VWcWcWcW..', '..WcWcWcWc..'),
  head: L(0,-4, '...rRRRRr...', '..rRRRRRRRr.', '.rRRrRRRRRRr', 'rR.dhhhhhh.R', 'r..dHhhhhhh.', '...dHHHHHHh.', '...dHHHHHHHh', '...dHHHHeekH', '...dHHHHHkkH', '...dHHHHHkKH', '....ddHHHkyH'),
  rest: [ col(10,-8,32,'s'), L(9,-12, '.p.', 'ppp', 'ppp', '.p.'), L(9,11, 'k.k') ],
  strikeFront: [ L(-1,6, ...HOPLON) ],
  strike: [ line(-5,8,'sssssssssssssssssssss'), L(16,7, '.pp.', 'ppppp', '.pp.'), L(8,8,'kk') ],
  wounds: [[6,10],[4,9],[5,17]],
};

// English Longbowmen: a bright kettle hat over a mail coif, a red tabard with gold lions over mail, a mail skirt, dark hose and boots;
// a sheaf of arrows at the belt, the longbow as tall as himself, drawn to the cheek
FIG[21] = {
  pal: { H:'#9aaab8', h:'#d4dee6', d:'#5f6c78', M:'#8f979e', m:'#60686f', T:'#d8281e', t:'#9c1a12', Y:'#e8c030', X:'#5a3a22',
         O:'#4a3426', o:'#2f2119', F:'#6a4424', f:'#4a2f18', w:'#b07e46', v:'#7a5630', Z:'#e8e0c8', A:'#f0ece0', a:'#c0302a', p:'#dfe4e8' },
  back: [ L(0,9, 'A.A.', 'aAaA', '.XX.', '.XX.', '.XX.', '.XX.', '..X.') ],
  legs: [
    L(0,15, '...TtTTTTt..', '....OO.Oo...', '....Oo.Oo...', '....Oo.Oo...', '....Oo.Oo...', '....FF.FF...', '....Ff.Ff...', '....FF.FFF..', '...FFF.FFFF.'),
    L(0,15, '...TtTTTTt..', '...OOo.OOo..', '..OOo...Oo..', '..Oo.....Oo.', '.OOo.....Oo.', '.FF.......FF', '.Ff.......Ff', 'FFF.......FF', 'FF........FFF'),
  ],
  body: L(0,7, '....MMMM....', '...MTTTTTM..', '..MMTTYTTMM.', '..MmTYYYTmM.', '..MmTTYTTkk.', '..XXXXXXXkk.', '..mTTTTTTTm.', '..mTtTTTtTm.'),
  head: L(0,-2, '....hHHh....', '...hHHHHHh..', '..dHHHHHHHHh', '...MMMkkkk..', '...MMkkkek..', '...MMkkkkkk.', '...MMMkkkK..', '....MMMKK...'),
  rest: [ L(10,-5, '.w', 'w.', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'w.', '.w'), L(9,11,'k.') ],
  strike: [
    L(6,8, 'MMMMMMMkk'),
    L(15,-4, '.w', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', '.w'),
    ...Array.from({ length: 12 }, (_, i) => line(16-Math.round((i+1)*10/12), -3+i, 'Z')),
    ...Array.from({ length: 12 }, (_, i) => line(6+Math.round(i*10/12), 9+i, 'Z')),
    L(5,8, 'kk'),
    line(4,8,'aA'), line(6,8,'vvvvvvvvvvvvvv'), L(20,7, 'p', 'pp', 'p'),
  ],
  wounds: [[6,10],[3,9],[5,18]],
};

// Winged Hussars: a steel szyszak with its spike, nasal bar and lobster-tail, a breastplate banded in gold, a leopard's pelt over the
// shoulder, a red żupan and trousers, yellow boots; the feathered wing on its red frame rising behind, the long lance with its pennon
FIG[4] = {
  pal: { H:'#c9ced2', h:'#f1f3f5', d:'#7d878f', G:'#d8b04a', R:'#b3262c', r:'#7a161b', P:'#d9a04a', q:'#5a3a1a', F:'#f6f4ee', f:'#c9c4b8',
         W:'#8a1c1c', B:'#e0b040', u:'#a87a20', s:'#c8a46a', p:'#e6eaee' },
  back: [ L(-7,-14,   // the wing: a red frame from his back arching over his head, the feathers fanned out behind it
    '.....FF....', '....FFFW...', '...ffffW...', '..FFFFW....', '..ffffW....', '.FFFFW.....', '.ffffW.....', 'FFFFFW.....', 'fffffW.....', 'FFFFW......', 'ffffW......',
    'FFFFW......', 'ffffW......', '.FFFW......', '.fffW......', '.FFFFW.....', '.ffffW.....', '..FFFW.....', '..fffW.....', '...FFW.....', '...ffW.....', '....FW.....', '....fW.....',
    '.....W.....', '.....W.....', '......WW...', '.......WW..') ],
  legs: [
    L(0,15, '...rRRRRRr..', '....RR.Rr...', '....Rr.Rr...', '....Rr.Rr...', '....BB.BB...', '....Bu.Bu...', '....Bu.Bu...', '....BB.BBB..', '...BBB.BBBB.'),
    L(0,15, '...rRRRRRr..', '...RRr.RRr..', '..RRr...Rr..', '..Rr.....Rr.', '.BBu.....Bu.', '.Bu.......Bu', '.Bu.......Bu', 'BBB.......BB', 'BB........BBB'),
  ],
  seat: L(0,15, '...rRRRRRR..', '...rRRRRRRR.', '........RRr.', '........RRr.', '........BBu.', '........BBu.', '........BBBB'),
  body: L(0,7, '.....KkK....', '..PPHHhhR...', '.PqPHGHHRR..', '.PPqHHHhRR..', '.PqPGHHHRkk.', '..PPGGGGRkk.', '..PqRRRRRR..', '...PRRRRRR..'),
  head: L(0,-3, '.....h......', '....hHh.....', '...dHHHHh...', '..dHHHHHHh..', '..dHHHHHHHh.', '.ddykkkekHh.', '.ddykkkkkHk.', '.dd.KkkyyHk.', '..d..KkkkK..'),
  rest: [ col(11,-18,42,'s'), L(10,-22, '.p.', 'ppp', 'ppp', 'ppp', '.p.'), L(5,-17, '@@@@@@', '.@@@@@', '.FFFFF', 'FFFFFF'), L(10,11,'k.k') ],
  strike: [ line(-3,10,'sssssssssssssssssssssss'), L(20,9, '.pp.', 'ppppp', '.pp.'), L(3,7, '@@@@@', '.FFFF'), L(9,10,'kk') ],
  wounds: [[6,10],[5,9],[5,18]],
};

/** Whether there is a 12×24 figure for this key ('villager', 'mail', or an elite's number). */
export const hasFigure = (k: string | number) => !!FIG[k];

const cache = new Map<string, HTMLCanvasElement>();
export function resetFigures(){ cache.clear(); }
/** Figure k of kingdom o (FW×FH; the body's box at (OX,OY)): frame 0 stand, 1 step, 2 strike; wound 0-2 (pale, blood, the head sunk
    near death). Undefined if there is no such figure yet. */
export function figureSprite(o: number, k: string | number, look: number, frame: number, left: boolean, wound=0, mounted=false): HTMLCanvasElement | undefined {
  const A=FIG[k]; if (!A) return undefined;
  const key=o+'|'+k+'|'+look+'|'+frame+'|'+(+left)+'|'+wound+'|'+(+mounted);
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(figureSprite(o,k,look,frame,false,wound,mounted)!); cache.set(key,c); return c; }
  const n=styleOf(o), h=(look>>2)&3;
  const pal: Pal={ ...A.pal, k:wound===2 ? '#d8b8a0' : SKIN[look&3], K:SKIN_D[look&3], y:HAIR[h], Y:HAIR_D[h], e:'#1c1410', '@':n.roof, '#':n.roofD, '%':n.roofL };
  const sunk=wound===2 ? 2 : 0;
  c=sprite(FW,FH,ctx => {
    const put=(l: Layer, dy=0) => rows(ctx,OX+l.x,OY+l.y+dy,l.g,pal);
    for (const l of (frame===2 && A.backStrike) || A.back || []) put(l);
    put(mounted ? A.seat ?? SEAT : (A.legs ?? LEGS)[frame===1 ? 1 : 0]);
    put(A.body);
    put(A.head,sunk);
    if (frame===2) for (const l of A.strikeFront ?? []) put(l);
    for (const l of frame===2 ? A.strike : A.rest) put(l);
    if (frame!==2) for (const l of A.front ?? []) put(l);
    if (mounted) ctx.clearRect(0,OY+22,FW,FH);   // (on horseback nothing hangs below his boots: the lance's butt rests on the stirrup)
    if (wound>=1){ const [x,y]=A.wounds[0]; ctx.fillStyle=BLOOD; ctx.fillRect(OX+x,OY+y,1,2); ctx.fillStyle=BLOOD_D; ctx.fillRect(OX+x,OY+y+2,1,1); }
    if (wound===2){ ctx.fillStyle=BLOOD; for (const [x,y] of A.wounds.slice(1)) ctx.fillRect(OX+x,OY+y,1,2); ctx.fillRect(OX+7,OY+sunk+4,1,1); }
  }, n.outline);
  if (mounted){ cache.set(key,c); return c; }   // (the horse casts the shadow)
  // a soft shadow under the feet
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(OX-2,OY+23,16,2); ctx.fillRect(OX,OY+25,12,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c); return c;
}

/* ---------- the horse: 36×24, facing right; the rider's seat on row 8 ---------- */
const HORSE_TOP = [
  '...........................m.b', '..........................mmbb', '.........................mmbbbb', '........................mmbbbbbh',
  '.......................mmbbbbebbh', '......................mmbbbbbbbbbh', '.....................mmbbbbbrbbbbbb', '....................mmbbbbbbr.lbbbbl',
  '....hhhhh@@@@@@@@hhmmbbbbbb...rlllll', '...thbbbb@ssssss@bbbbbbbbbb', '..ttbbbbb@ssssss@bbbbbbbbbb', '.tttbbbbb@@@@@@@@bbbbbbbbbl',
  '.tt.bbbbb#@@%@@@#bbbbbbbbbl', '.tt.lbbbbb######bbbbbbbbbl', '.t..lbbbbbbbbbbbbbbbbbbbbl', '.t...lbbbbbbbbbbbbbbbbbbl', '.t....lbbblllllllllllbbl',
];
const HORSE_LEGS = [
  ['....LLbbl.........LLbbl', '....LLbl..........LL.bl', '....LLbl..........LL.bl', '...LL.bl..........LL.bl', '...LL.bl..........LL.bl', '...LL.bl..........LL.bl', '...ff.ff..........ff.ff'],
  ['....LbbbL........LbbbL', '...LL..bl.......LL..bl', '..LL....bl.....LL....bl', '.LL......bl...LL.....bl', '.L.......bl...L.......bl', '.L.......bl...L.......bl', 'ff.......ff..ff.......ff'],
];
const HX = 2, HY = 4;
/** The horse's canvas, in figure pixels; drawn at half size with its centre column HORSE_CX map pixels from the left edge and its
    hooves' bottom HORSE_H map pixels below the top. The rider's soles go HORSE_SEAT map pixels above the hooves' row, his centre
    HORSE_BACKX map pixels back from the horse's (on the saddle). */
export const HORSE_W = 40, HORSE_HT = 30, HORSE_CX = 10, HORSE_H = 14, HORSE_SEAT = 3, HORSE_BACKX = 3;
function shade(hex: string, k: number){
  const v=parseInt(hex.slice(1),16), ch=[(v>>16)&255,(v>>8)&255,v&255].map(c => Math.round(k>0 ? c+(255-c)*k : c*(1+k)));
  return '#'+ch.map(c => c.toString(16).padStart(2,'0')).join('');
}
export function horseFigure(o: number, frame: number, left: boolean, coat='#8a5630'): HTMLCanvasElement {
  const key='horse|'+o+'|'+frame+'|'+(+left)+'|'+coat;
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(horseFigure(o,frame,false,coat)); cache.set(key,c); return c; }
  const n=styleOf(o);
  const pal: Pal={ b:coat, h:shade(coat,0.22), l:shade(coat,-0.25), L:shade(coat,-0.42), m:'#2a1c14', t:'#2a1c14', f:'#1e1610', e:'#120c08',
    r:'#3a2416', s:'#5a3a22', '@':n.roof, '#':n.roofD, '%':n.roofL };
  c=sprite(HORSE_W,HORSE_HT,ctx => { rows(ctx,HX,HY,HORSE_TOP,pal); rows(ctx,HX,HY+17,HORSE_LEGS[frame&1],pal); }, n.outline);
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(HX+2,HY+24,30,2); ctx.fillRect(HX+5,HY+26,24,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c); return c;
}
