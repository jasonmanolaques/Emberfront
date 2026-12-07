/* ---------- people in finer detail (since v154): 8×16 figures in the same place on the map as the 4×8 ones ----------
   A figure here is drawn at twice the detail and shown at half the size, so it stands exactly where its 4×8 self stood (the same feet,
   the same footprint, the same ranks): close up, every unit shows its helmet, its armour and its weapon as they were; further out, where
   the finer pixels would only flicker, the 4×8 figure is drawn instead (render.ts: HI_ZOOM). Each figure is put together from layers of
   text grids, facing right: what is behind him (a shield on the far arm, wings, a quiver), the legs (standing or mid-step), the body, the
   head, and the weapon (held, or striking). The body's box is 8 wide and 16 tall, its top-left at (0,0), the soles on row 15.
   Letters stand for colours: each unit has its own; k K are the skin and its shade, y the hair, e the eyes, @ the kingdom's colour. */
import { rows, sprite, flipped, type Pal } from './pixel';
import { styleOf } from './style';

/** The sprite canvas: twice the 13×15 of a 4×8 figure plus HI_TOP of its pixels more above (room for lances, crests and wings);
    the body's box starts at (OX,OY). Drawn at 13×(15+HI_TOP), HI_TOP higher than the 4×8 sprite would be. */
export const HI_TOP = 3;
export const HCW = 26, HCH = 30+2*HI_TOP;
const OX = 8, OY = 8+2*HI_TOP;

const SKIN = ['#f1c9a5','#d9a679','#a8744f','#7a5236'];
const SKIN_D = ['#d8a988','#bb875d','#8a5c3b','#5e3e28'];
const HAIR = ['#3b2a1e','#7a4a24','#c9a060','#26262c'];
const BLOOD = '#9a1a14', BLOOD_D = '#6a0f0c';

interface Layer { x: number; y: number; g: string[] }
/** One unit's figure. `rest` and `strike` are the weapon (and the hands on it); `wounds` where blood shows (x,y in the box). */
interface Art {
  pal: Pal;
  back?: Layer[];
  legs: [Layer, Layer];
  body: Layer;
  head: Layer;
  rest: Layer[];
  strike: Layer[];
  wounds: [number, number][];
}
const L = (x: number, y: number, ...g: string[]): Layer => ({ x, y, g });
/** A straight run of one colour letter: n long, across (dx 1) or down (dy 1). */
const run = (x: number, y: number, n: number, ch: string, down=true): Layer => ({ x, y, g: down ? Array(n).fill(ch) : [ch.repeat(n)] });

/* ---------- the units ---------- */
const ART: Record<number, Art> = {};

// Hoplites (Sparta): a bronze Corinthian helm under a tall red crest, a white linen cuirass over a red tunic, bronze greaves, sandals;
// the great round hoplon with its red lambda on the far arm, the long spear in the near hand
ART[1] = {
  pal: { H:'#c9a24a', h:'#ecd07e', d:'#8a6a2a', R:'#b8392e', r:'#7a2018', w:'#efe9dc', W:'#efe9dc', V:'#c9c0aa', C:'#a8281e', c:'#741a14',
         G:'#c9a24a', g:'#8a6a2a', S:'#6a4424', s:'#8a6a3c', p:'#e6eaee', P:'#9aa2a8', B:'#b08a3a', b:'#f4f1e8', Λ:'#a8281e' },
  back: [
    L(-5,3, '...BBBB...', '.BBbbbbBB.', '.BbbΛΛbbB.', 'BbbΛΛΛΛbbB', 'BbbΛbbΛbbB', 'BbΛΛbbΛΛbB', 'BbΛbbbbΛbB', '.BΛbbbbΛB.', '.BBbbbbBB.', '...BBBB...'),
    L(-1,11, 'C', 'Cc', 'c'),   // the red cloak, below the shield
  ],
  legs: [
    L(2,10, '.kkk.', '.kKk.', '.GGg.', '.Ggg.', '.GGg.', 'SSSSS'),
    L(1,10, '.kk.kk', 'kK..kK', 'GG..Gg', 'Gg...Gg', 'Gg...Gg', 'SS...SSS'),
  ],
  body: L(1,4, '.WWWWW.', 'WVWWWWk', 'WVWWWWk', 'CC@@CCk', '.wcwcw.', '.CCCCC.'),
  head: L(0,-6, '...RRRR..', '..RRrRRR.', '.rRRRRRRr', 'r.rhHHHh.', '..dHHHHHh', '..dHHkeeH', '..dHHHkkH', '..dHHHkKH', '...dHHdH.', '....yy...'),
  rest: [ run(8,-10,1,'p'), run(8,-9,1,'p'), run(8,-8,22,'s'), run(8,14,2,'P'), L(7,5,'k','k') ],
  strike: [ L(1,5, 'ssssssssssssss'), L(15,5,'pp'), L(16,4,'p'), L(16,6,'p'), L(7,5,'k','k') ],
  wounds: [[5,6],[4,7],[3,11]],
};

// English Longbowmen: a bright steel cap, a red tabard with gold lions edged in gold over mail sleeves, a mail skirt, dark hose and
// boots; arrows at the belt, the longbow as tall as himself, drawn to shoot
ART[21] = {
  pal: { H:'#4d6ea8', h:'#8eaee0', d:'#2a3d66', T:'#d8281e', t:'#9c1a12', Y:'#e8c030', M:'#8f979e', m:'#60686f', X:'#5a3a22',
         O:'#4a3426', o:'#2f2119', F:'#6a4424', f:'#4a2f18', w:'#b07e46', v:'#7a5630', Z:'#e8e0c8', A:'#f0ece0', a:'#c0302a', p:'#dfe4e8' },
  back: [ L(-1,7, 'A.A', 'aAa', '.X.', '.X.', '.X.') ],   // the arrows at his belt
  legs: [
    L(2,11, '.OOo.', '.OOo.', '.OOo.', '.FFf.', '.FFFF'),
    L(1,11, '.OO.Oo', 'OOo..Oo', 'Oo...Oo', 'FF...Ff', 'FFf...FFF'),
  ],
  body: L(0,5, '.MMTTTTM', 'mMTTYTTM', 'mMTYYTTk', '.XXX@XX.', '..TTYTT.', '..YmMmY.'),
  head: L(1,-1, '..hHH..', '.dHHHHh', '.dHHHHHh', '.ykkkek', '.ykkkkK', '..KkkK.'),
  rest: [ L(8,-3, '.w', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'kZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', 'wZ', '.w'), L(7,6,'k') ],
  strike: [   // the bow drawn: the bow hand out at arm's length, the string back at the cheek, the arrow nocked
    L(4,6, 'kkMMMMkk'),
    L(12,-1, '.w', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', '.w'),
    L(5,0, '.......Z', '......Z.', '.....Z..', '....Z...', '...Z....', '..Z.....', '.Z......', '........', '.Z......', '..Z.....', '...Z....', '....Z...', '.....Z..', '......Z.', '.......Z'),
    L(5,6, 'aAvvvvvvvvp'),
  ],
  wounds: [[4,7],[3,6],[3,13]],
};

// Winged Hussars: a steel szyszak with its nasal bar and lobster-tail, a breastplate banded in gold, a leopard's pelt over the shoulder,
// a red żupan and red trousers, yellow boots; the feathered wings on their red frame rising behind, the long lance with its pennon
ART[4] = {
  pal: { H:'#c9ced2', h:'#f1f3f5', d:'#7d878f', G:'#d8b04a', R:'#b3262c', r:'#7a161b', P:'#d9a04a', q:'#5a3a1a', F:'#f6f4ee', f:'#c9c4b8',
         W:'#8a1c1c', B:'#e0b040', b:'#a87a20', s:'#c8a46a', p:'#e6eaee' },
  back: [ L(-5,-12,   // the wing: a red frame from his back arching up over his head, the feathers fanned out behind it
    '...FF..', '..FFFW.', '.fffW..', '.FFFW..', 'ffffW..', 'FFFW...', 'fffW...', 'FFFW...', '.ffW...', '.FFW...',
    '.fffW..', '..FFW..', '..ffW..', '...FW..', '...fW..', '....W..', '....W..', '.....WW') ],
  legs: [
    L(2,11, '.RRr.', '.RRr.', '.BBb.', '.BBb.', '.BBBB'),
    L(1,11, '.RR.Rr', 'RRr..Rr', 'BBb..Bb', 'Bb...Bb', 'BBb..BBB'),
  ],
  body: L(0,5, '.PPHHhR.', 'PqPHGHR.', 'PPqHHHk.', '.PRGGG@.', '..RRRRR.', '..RrRrR.'),
  head: L(0,-2, '....h...', '...dHh..', '..dHHHh.', '.dHHHHHh', '.ddykeHk', 'dddykkK.', 'dd..KK..'),
  rest: [ run(11,-12,27,'s'), run(11,-14,2,'p'), L(6,-11, '@@@@@', '.@@@@', '.FFFF', 'FFFFF'), L(10,6,'kk') ],
  strike: [ L(-1,6, 'ssssssssssssssssss'), L(17,6,'pp'), L(2,3, '@@@@', '.FFF'), L(7,6,'kk') ],
  wounds: [[4,6],[5,7],[3,12]],
};

/** Whether unit e has a figure in finer detail. */
export const hasHires = (e: number) => !!ART[e];

const cache = new Map<string, HTMLCanvasElement>();
export function resetHires(){ cache.clear(); }
/** Elite e of kingdom o in finer detail (HCW×HCH, the body's box at (OX,OY)): frame 0 stand, 1 step, 2 strike; wound 0-2 as for any
    soldier (pale, blood, the head sunk near death). Undefined if the unit has no such figure yet. */
export function eliteHires(o: number, e: number, look: number, frame: number, left: boolean, wound=0): HTMLCanvasElement | undefined {
  const A=ART[e]; if (!A) return undefined;
  const key=o+'|'+e+'|'+look+'|'+frame+'|'+(+left)+'|'+wound;
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(eliteHires(o,e,look,frame,false,wound)!); cache.set(key,c); return c; }
  const n=styleOf(o), pal: Pal={ ...A.pal, k:wound===2 ? '#d8b8a0' : SKIN[look&3], K:SKIN_D[look&3], y:HAIR[(look>>2)&3], e:'#1c1410', '@':n.roof };
  const sunk=wound===2 ? 2 : 0;
  c=sprite(HCW,HCH,ctx => {
    const put=(l: Layer, dy=0) => rows(ctx,OX+l.x,OY+l.y+dy,l.g,pal);
    for (const l of A.back ?? []) put(l);
    put(A.legs[frame===1 ? 1 : 0]);
    put(A.body);
    put(A.head,sunk);
    for (const l of frame===2 ? A.strike : A.rest) put(l);
    if (wound>=1){ ctx.fillStyle=BLOOD; const [x,y]=A.wounds[0]; ctx.fillRect(OX+x,OY+y,1,2); ctx.fillStyle=BLOOD_D; ctx.fillRect(OX+x,OY+y+2,1,1); }
    if (wound===2){ ctx.fillStyle=BLOOD; for (const [x,y] of A.wounds.slice(1)) ctx.fillRect(OX+x,OY+y,1,2); ctx.fillRect(OX+4,OY+sunk+1,1,1); }
  }, n.outline);
  // a soft shadow behind the feet
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(OX-2,OY+16,12,2); ctx.fillRect(OX,OY+18,8,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c); return c;
}
