/* ---------- people in finer detail (since v154): 8×16 figures in the same place on the map as the 4×8 ones ----------
   A figure here is drawn at twice the detail and shown at half the size, so it stands exactly where its 4×8 self stood (the same feet,
   the same footprint, the same ranks): close up, every unit shows its helmet, its armour and its weapon as they were; further out, where
   the finer pixels would only flicker, the 4×8 figure is drawn instead (render.ts: HI_ZOOM). Each figure is put together from layers of
   text grids, facing right: what is behind him (a shield on the far arm, wings, a quiver), the legs (standing or mid-step), the body, the
   head, and the weapon (held, or striking). The body's box is 8 wide and 16 tall, its top-left at (0,0), the soles on row 15.
   Letters stand for colours: each unit has its own; k K are the skin and its shade, y the hair, e the eyes, @ the kingdom's colour. */
import { rows, sprite, flipped, type Pal } from './pixel';
import { styleOf } from './style';

/** The sprite canvas: twice the 13×15 of a 4×8 figure (and 4 pixels more to the front) plus HI_TOP of its pixels more above (room for
    lances, crests and wings); the body's box starts at (OX,OY). Placed by hiX. Drawn at 13×(15+HI_TOP), HI_TOP higher than the 4×8 sprite would be. */
export const HI_TOP = 3;
export const HCW = 30, HCH = 30+2*HI_TOP;   // (4 more to the front than the 4×8 figure's 13 since v159: room for a pike's full thrust)
const OX = 8, OY = 8+2*HI_TOP;
export const HI_OX = OX, HI_OY = OY;
/** Where the canvas of a figure whose body's left column is bx (render pixels) starts: its body where the 4×8 figure's would be, facing either way. */
export const hiX = (bx: number, left: boolean) => left ? bx-(HCW-OX-8)/2 : bx-OX/2;

const SKIN = ['#f1c9a5','#d9a679','#a8744f','#7a5236'];
const SKIN_D = ['#d8a988','#bb875d','#8a5c3b','#5e3e28'];
const HAIR = ['#3b2a1e','#7a4a24','#c9a060','#26262c'];
const BLOOD = '#9a1a14', BLOOD_D = '#6a0f0c';

interface Layer { x: number; y: number; g: string[] }
/** One figure. `rest` and `strike` are the weapon (and the hands on it); `wounds` where blood shows (x,y in the box). */
interface Art {
  pal: Pal;
  back?: Layer[];
  legs: [Layer, Layer];
  seat?: Layer;       // the legs astride a horse (SEAT if not given)
  body: Layer;
  head: Layer;
  rest: Layer[];
  strike: Layer[];
  wind?: Layer[];     // the weapon drawn back before the blow (frame 3; since v158), else held as at rest
  wounds?: [number, number][];
  skin?: number;      // a fixed skin (0-3) instead of the one the look gives
}
const L = (x: number, y: number, ...g: string[]): Layer => ({ x, y, g });
/** A straight run of one colour letter: n long, across (dx 1) or down (dy 1). */
const run = (x: number, y: number, n: number, ch: string, down=true): Layer => ({ x, y, g: down ? Array(n).fill(ch) : [ch.repeat(n)] });
const col = (x: number, y: number, n: number, ch: string): Layer => run(x,y,n,ch);
const line = (x: number, y: number, s: string): Layer => ({ x, y, g: [s] });
const hand = (x: number, y: number): Layer => line(x,y,'k');
/** A head: its last row on the box's row 4 (the body starts on row 5). */
const HEAD = (...g: string[]) => L(0,5-g.length,...g);
/** A body: rows 5 to 10. */
const BODY = (...g: string[]) => L(0,5,...g);
/** Legs: rows 11 to 15, standing and mid-step. */
const LEGS = (stand: string[], step: string[]): [Layer, Layer] => [L(0,11,...stand), L(0,11,...step)];

/* ---------- shared parts: legs, weapons, shields ---------- */
// colours every figure may use (each figure's own palette goes over them): wood and steel, a bow and its string, gold, a musket's
// flash, a sling stone, fletching, belt leather, and plain hose and shoes
const SHARED: Pal = { s:'#7a5634', p:'#e6eaee', n:'#4a4f55', w:'#9a6a34', Z:'#e8e0c8', G:'#d8b04a', O:'#ffb030', U:'#fff0a0', o:'#8a8a8a',
  A:'#f0ece0', a:'#c0302a', X:'#5a3c22', x:'#3a2614', L:'#5a4636', l:'#3f3126', F:'#3a2a1c', f:'#241a10' };
const HOSE = LEGS(['..LLLL..', '..Ll.Ll.', '..Ll.Ll.', '..Ll.Ll.', '..FF.FFF'], ['..LLLL..', '.Ll..Ll.', '.Ll...Ll', 'Ll....Ll', 'FF....FF']);
const BOOTS = LEGS(['..LLLL..', '..Ll.Ll.', '..Ll.Ll.', '..FF.FF.', '..FF.FFF'], ['..LLLL..', '.Ll..Ll.', '.Ll...Ll', 'FF....FF', 'FF....FF']);
const BARE = LEGS(['..LLLL..', '..kK.kK.', '..kK.kK.', '..kK.kK.', '..FF.FFF'], ['..LLLL..', '.kK..kK.', '.kK...kK', 'kK....kK', 'FF....FF']);
const ROBE = LEGS(['.LLLLLL.', '.LlLLlL.', '..Ll.Ll.', '..FF.FF.', '..FF.FFF'], ['.LLLLLL.', '.LlLLlLL', '.Ll...Ll', 'FF....FF', 'FF....FF']);
/** Astride a horse: the thigh along its back, the shin down its side. */
const SEAT = L(0,11, '.LLLLL..', '.lLLLLL.', '.....Ll.', '.....Ll.', '.....FF.', '.....FFF');
const SEAT_BARE = L(0,11, '.LLLLL..', '.kKkkkk.', '.....kK.', '.....kK.', '.....kK.', '.....FFF');
/** Weapons, held at rest, drawn back (wind) and striking: the near hand on them. */
interface Weapon { rest: Layer[]; strike: Layer[]; wind?: Layer[] }
const W: Record<string, Weapon> = {
  spear: { rest: [col(7,-5,21,'s'), L(6,-8, '.p.', 'ppp', 'ppp'), hand(7,8)], strike: [line(-2,7,'ssssssssssssss'), L(12,6, 'pp', 'ppp', 'pp'), hand(6,7)] },
  pike: { rest: [col(7,-11,27,'s'), L(6,-14, '.p.', 'ppp', 'ppp'), hand(7,8)], strike: [line(-3,7,'sssssssssssssssssssss'), L(18,6, 'pp', 'ppp', 'pp'), hand(6,7), hand(2,7)] },   // (thrust its full length: from the second row it reaches past the first to the enemy, v159)
  sword: { rest: [col(7,0,6,'p'), line(6,6,'GGG'), hand(7,7), line(7,8,'G')], strike: [line(9,7,'pppppp'), col(8,6,3,'G'), hand(7,7)] },
  sabre: { rest: [L(7,0, '.p', '.p', 'p.', 'p.', 'p.', 'p.'), line(6,6,'GGG'), hand(7,7)], strike: [L(9,6, '....pp', 'pppp..'), col(8,6,3,'G'), hand(7,7)] },
  axe: { rest: [col(7,-3,17,'s'), L(8,-3, 'pp', 'ppp', 'ppp', 'pp'), hand(7,8)], strike: [line(1,7,'sssssssssss'), L(11,4, 'pp', 'ppp', 'ppp', 'ppp', 'pp'), hand(6,7), hand(3,7)] },
  zwei: { rest: [col(7,-9,13,'p'), line(5,4,'GGGGG'), col(7,5,3,'n'), hand(7,6), line(7,8,'G')], strike: [line(10,7,'pppppppp'), col(9,5,5,'G'), line(6,7,'nnn'), hand(6,7), hand(8,7)] },
  lance: { rest: [col(7,-11,27,'s'), L(6,-14, '.p.', 'ppp', 'ppp'), L(2,-10, '@@@@@', '.@@@@', '.%%%%', '%%%%%'), hand(7,8)],
           strike: [line(-6,7,'sssssssssssssssssss'), L(13,6, 'pp', 'ppp', 'pp'), L(0,4, '@@@@', '.%%%'), hand(6,7)] },
  bow: { rest: [L(8,0, 'w.', '.w', 'Zw', 'Zw', 'Zw', 'Zw', 'Zw', 'Zw', 'Zw', 'Zw', 'Zw', '.w', 'w.'), line(8,6,'kk')],
         strike: [ ...Array.from({ length: 6 }, (_, i) => line(10-i, 1+i, 'Z')), ...Array.from({ length: 6 }, (_, i) => line(5+i, 6+i, 'Z')),
                   L(11,0, 'w.', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', 'w.'), line(3,6,'aAssssssssp'), hand(11,6), hand(5,6)] },
  crossbow: { rest: [line(2,8,'ssssss'), col(8,6,5,'n'), hand(5,8)], strike: [line(3,5,'ssssssss'), col(11,3,5,'n'), line(12,5,'p'), hand(5,6), hand(9,6)] },
  musket: { rest: [col(7,-6,10,'n'), col(7,4,5,'s'), line(6,9,'ss'), hand(7,5)], strike: [line(2,6,'ssssss'), line(8,6,'nnnnnnn'), L(15,5, '.O', 'OUO', '.O'), hand(5,7), hand(9,7)] },
  sling: { rest: [hand(7,8), col(7,9,3,'Z'), line(7,12,'o')], strike: [col(6,1,4,'k'), L(2,-4, '.ZZZ.', 'Z...Z', 'Z...Z', '.Z.Z.', '..Z..'), line(1,-3,'o')] },
  javelin: { rest: [col(7,-4,16,'s'), col(8,-2,14,'s'), col(7,-6,2,'p'), col(8,-4,2,'p'), hand(7,8)], strike: [col(6,1,4,'k'), line(-2,1,'sssssssssss'), L(9,0, 'p.', 'ppp', 'p.'), hand(6,1)] },
};
// the wind-ups (since v158): the spear pulled back to thrust, the blade raised over the shoulder, the bow half drawn, the gun levelled,
// the sling whirled, the javelin drawn back to throw
/** The string of a bow whose grip is at x=bx, drawn back to x=sx at row 6: its top at row 1, its foot at row 11. */
const STRING = (bx: number, sx: number) => Array.from({ length: 11 }, (_, i) => line(Math.round(sx+(bx-sx)*Math.abs(i-5)/5),1+i,'Z'));
W.spear.wind = [line(-6,6,'ssssssssssssss'), L(8,5, 'pp', 'ppp', 'pp'), hand(3,6)];
W.pike.wind = [line(-11,7,'sssssssssssssssssssss'), L(10,6, 'pp', 'ppp', 'pp'), hand(3,7), hand(-1,7)];
W.sword.wind = [col(8,-3,7,'p'), line(7,4,'GGG'), hand(8,5), hand(7,6)];   // (raised before the face, to cut)
W.sabre.wind = [L(8,-3, 'p.', '.p', '.p', '.p', 'p.', 'p.', 'p.'), line(7,4,'GGG'), hand(8,5), hand(7,6)];
W.axe.wind = [L(1,-3, 's......', '.s.....', '..s....', '...s...', '....s..', '.....s.', '......k', '......k'), L(-1,-6, '.pp', 'ppp', 'ppp', 'pp.')];
W.zwei.wind = [L(0,-9, 'p......', '.p.....', '..p....', '...p...', '....p..', '.....p.'), L(4,-3, 'G....', '.G...', '..G..', '...nk', '....k')];
W.lance.wind = [line(-9,7,'sssssssssssssssssss'), L(10,6, 'pp', 'ppp', 'pp'), L(-3,4, '@@@@', '.%%%'), hand(4,7)];
W.bow.wind = [...STRING(10,7), L(10,0, 'w.', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', '.w', 'w.'), line(5,6,'aAssssssp'), hand(10,6), hand(7,6)];
W.crossbow.wind = [line(3,5,'ssssssss'), col(11,3,5,'n'), hand(5,6), hand(9,6)];   // (levelled, the bolt yet to fly)
W.musket.wind = [line(2,6,'ssssss'), line(8,6,'nnnnnnn'), hand(5,7), hand(9,7)];   // (levelled, before the flash)
W.sling.wind = [col(6,1,4,'k'), L(5,-6, '..Z..', '.Z.Z.', 'Z...Z', 'Z...Z', '.ZZZ.'), line(9,-5,'o')];
W.javelin.wind = [col(5,0,5,'k'), line(-6,0,'sssssssssss'), L(5,-1, 'p.', 'ppp', 'p.')];

/** Arrows on the back. */
const QUIVER = L(-1,5, 'Aa', 'XX', 'XX', 'XX', 'X.');
/** Shields on the far arm (R rim, S face, G boss or emblem). */
const ROUND = L(-3,5, '.RRRR.', 'RSSSSR', 'RSSGSR', 'RSGGSR', 'RSSSSR', '.RRRR.');
const KITE = (...emblem: Layer[]) => [L(-3,5, 'RRRRR', 'RSSSR', 'RSSSR', 'RSSSR', 'RSSSR', '.RSR.', '.RSR.', '..R..'), ...emblem];
const BUCKLER = L(-2,7, '.pp.', 'pnnp', 'pnnp', '.pp.');

/* ---------- the units ---------- */
const ART: Record<string, Art> = {};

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
  wind: [ L(-4,4, 'ssssssssssssss'), L(10,4,'pp'), L(11,3,'p'), L(11,5,'p'), L(4,4,'k','k') ],   // (the spear drawn back over the shield)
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
  wind: [   // half drawn
    L(4,6, 'kkMMMMk'),
    L(11,-1, '.w', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', 'w.', '.w'),
    ...Array.from({ length: 15 }, (_, i) => line(Math.round(8+3*Math.abs(i-7)/7),i,'Z')),
    L(6,6, 'aAvvvvvvp'),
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
  wind: [ L(-5,5, 'ssssssssssssssssss'), L(13,5,'pp'), L(-2,2, '@@@@', '.FFF'), L(3,5,'kk') ],   // (the lance levelled, drawn back)
  wounds: [[4,6],[5,7],[3,12]],
};

ART[4].seat = L(0,11, '.RRRRR..', '.rRRRRR.', '.....Rr.', '.....Rr.', '.....BB.', '.....BBB');

/* ---------- the common people and the line: villagers, beggars, militia, spearmen and archers in each armour ---------- */
const BARE_HEAD = HEAD('..yyyy..', '.yyyykk.', '.yykkek.', '.yykkkkk', '..yKkkK.');
const MAIL_HEAD = HEAD('...%@...', '..hHHh..', '.dHHHHHh', '.MMMkkk.', '.MMkkek.', '.MMkkkkk', '..MMkkK.');   // a crested steel cap over a mail coif
const LEATHER_CAP = (h: Layer) => ({ ...h, g: ['..NNNN..', '.NNNNNN.', 'nnnn'+h.g[2].slice(4), ...h.g.slice(3)], y: h.y });
// a villager: a tunic in the kingdom's colour, belted, over brown trousers
ART.v = {
  pal: { L:'#6a4a30', l:'#4d3522', F:'#2e241c', X:'#5a3c22' },
  legs: HOSE, body: BODY('..@@@@..', '.#@@@@%.', '.#@@@@%.', '.#XXXX%.', '.#@@@@k.', '..@@@@..'), head: BARE_HEAD,
  rest: [], strike: [line(6,7,'%%k')], wounds: [[4,7],[3,2],[2,9]],
};
// a beggar: bent under grey rags, barefoot
ART.b = {
  pal: { g:'#8a8476', G:'#6a645a', L:'#8a8476', l:'#6a645a', F:'#6a5a48' },
  legs: LEGS(['..gGgg..', '..gG.g..', '..kK.k..', '..kK.kK.', '.FF..FF.'], ['..gGgg..', '.gG..g..', '.kK...k.', 'kK....kK', 'FF....FF']),
  body: L(0,6, '..gggg..', '.gGggk..', '.gGggg..', '.ggGgg..', '..gGg...'), head: L(1,1, '..yyyy..', '.yyyykk.', '.yykkek.', '.yykkkk.', '..yKkK..'),
  rest: [], strike: [], wounds: [[4,8],[3,3],[2,10]],
};
// militia: a homespun shirt with a sash across it in the kingdom's colour, a pitchfork
const FORK: Weapon = { wind: [line(-6,6,'ssssssssssssss'), L(8,4, 'ppp', '..p', 'ppp', '..p', 'ppp'), hand(3,6)], rest: [col(7,-4,20,'s'), L(5,-7, 'p.p.p', 'p.p.p', 'ppppp'), hand(7,8)], strike: [line(-2,7,'ssssssssssssss'), L(12,5, 'ppp', '..p', 'ppp', '..p', 'ppp'), hand(6,7)] };
ART.t0 = {
  pal: { T:'#a08a62', t:'#7a6648', L:'#6a4a30', l:'#4d3522' },
  legs: HOSE, body: BODY('..TTTT..', '.t@TTTT.', '.tT@TTT.', '.tTT@TT.', '.XXXX@k.', '..TTTT..'), head: BARE_HEAD, ...FORK,
};
// spearmen: archaic (bare-headed, a tunic in the kingdom's colour, bare legs, a wooden spear with a knapped stone head)
const STONE_SPEAR: Weapon = { wind: [line(-6,6,'ssssssssssssss'), L(8,5, 'qq', 'qqq', 'qq'), hand(3,6)], rest: [col(7,-5,21,'s'), L(6,-8, '.q.', 'qqq', 'qqq'), hand(7,8)], strike: [line(-2,7,'ssssssssssssss'), L(12,6, 'qq', 'qqq', 'qq'), hand(6,7)] };
ART.t1 = {
  pal: { q:'#a3988a', L:'#c0302a', F:'#6a4424' },
  legs: BARE, body: BODY('..@@@@..', '.#@@@@%.', '.#@@@@%.', '.#XXXX%.', '.#@@@@k.', '.#@@@@@.'), head: BARE_HEAD, ...STONE_SPEAR,
};
ART.t1.legs = LEGS(['..#@#@..', '..kK.kK.', '..kK.kK.', '..kK.kK.', '..FF.FFF'], ['..#@#@..', '.kK..kK.', '.kK...kK', 'kK....kK', 'FF....FF']);
// padded: the same in a leather cap
ART.t5 = { ...ART.t1, pal: { ...ART.t1.pal, N:'#b08a52', n:'#5a3a22' }, head: LEATHER_CAP(BARE_HEAD) };
// reinforced: a crested steel cap over a mail coif, a tabard in the kingdom's colour over mail, hose and boots, a steel spear
ART.t2 = {
  pal: { H:'#c4ccd2', h:'#eef1f3', d:'#7d878f', M:'#8d949b', m:'#6c737a' },
  legs: BOOTS, body: BODY('..MMMM..', '.M@@@@M.', '.m@%@@M.', '.mXXXXM.', '.m@@@@k.', '.m#@@@m.'), head: MAIL_HEAD, ...W.spear,
};
// heavy: plate, a closed helm with a plume, a tabard in the kingdom's colours, the kite shield on the far arm
ART.t3 = {
  pal: { P:'#d4dbe1', Q:'#8e99a4', R:'#d8b04a', S:'#c8ccd0' },
  back: KITE(L(-2,6, '@@@', '%%%', '@@@', '#@#'), L(-1,11,'@')),
  legs: LEGS(['..PPPP..', '..PQ.PQ.', '..PQ.PQ.', '..PQ.PQ.', '..QQ.QQQ'], ['..PPPP..', '.PQ..PQ.', '.PQ...PQ', 'PQ....PQ', 'QQ....QQ']),
  body: BODY('..QPPQ..', '.QP@@PQ.', '.QP%@PQ.', '.QXXXXQ.', '.QP@@PP.', '.QP#@PQ.'),
  head: HEAD('..%@....', '.@@@....', '..PPPP..', '.QPPPPP.', '.QPPeeeP', '.QPPPPPP', '..QPPPQ.'),
  ...W.spear, wounds: [[4,8],[2,8],[3,13]],
};
// archers: a hood of green wool, a leather jerkin, arrows on the back, a bow; padded (a leather cap), in mail (a steel cap over a mail
// coif and mail under the jerkin), in plate (a kettle hat and plate)
const HOOD = HEAD('..cccc..', '.cccccc.', '.cCckkk.', '.cCkkek.', '.cCkkkkk', '..cckkK.');
const ARCHER_BODY = BODY('.ccccc..', '.Jjjjjj.', '.Jjjjjj.', '.JXXXXX.', '.Jj@jjk.', '..jjjj..');
ART.t4 = {
  pal: { c:'#4f6b34', C:'#3a5226', j:'#8a6238', J:'#6a4a2a' },
  back: [QUIVER], legs: BOOTS, body: ARCHER_BODY, head: HOOD, ...W.bow,
};
ART.t6 = { ...ART.t4, pal: { ...ART.t4.pal, N:'#b08a52', n:'#5a3a22' }, head: LEATHER_CAP(HOOD) };
ART.t7 = { ...ART.t4, pal: { ...ART.t4.pal, H:'#c4ccd2', h:'#eef1f3', d:'#7d878f', M:'#8d949b', m:'#6c737a' },
  head: HEAD('..hHHh..', '.dHHHHHh', '.MMMkkk.', '.MMkkek.', '.MMkkkkk', '..MMkkK.'),
  body: BODY('..MMMM..', '.MJjjjM.', '.mJjjjM.', '.mXXXXX.', '.mj@jjk.', '.mjjjjm.') };
ART.t8 = { ...ART.t4, pal: { ...ART.t4.pal, P:'#d4dbe1', Q:'#8e99a4' },
  head: HEAD('...PP...', '..PPPP..', 'QPPPPPPP', '.yykkek.', '.yykkkkk', '..yKkkK.'),
  body: BODY('..QPPQ..', '.QPjjPQ.', '.QPjjPQ.', '.QXXXXX.', '.QP@jPk.', '.QPPPPQ.'),
  legs: LEGS(['..PPPP..', '..PQ.PQ.', '..PQ.PQ.', '..FF.FF.', '..FF.FFF'], ['..PPPP..', '.PQ..PQ.', '.PQ...PQ', 'FF....FF', 'FF....FF']) };

/* ---------- the elites, from pictures of the real troops ---------- */
// Phalangites (Macedon): a bronze Phrygian helmet curling forward, a linen cuirass of green and white scales, purple pteruges, bronze
// greaves; the small bronze shield with its star hung at the shoulder, the long sarissa
ART[2] = {
  pal: { H:'#c9a24a', h:'#ecd07e', d:'#8a6a2a', W:'#ece6d2', V:'#9ab884', T:'#5d3f8a', t:'#3e2a5e', R:'#8a6a2a', S:'#c9a24a', L:'#5d3f8a', F:'#6a4424' },
  back: [ROUND],
  legs: LEGS(['..TtTt..', '..kK.kK.', '..Hd.Hd.', '..Hd.Hd.', '..FF.FFF'], ['..TtTt..', '.kK..kK.', '.Hd...Hd', 'Hd....Hd', 'FF....FF']),
  body: BODY('..VWWV..', '.VWVWWk.', '.WVWVWk.', '.GGGGGG.', '.TtTtTk.', '.tTtTtT.'),
  head: HEAD('...hHH..', '..hHHHHh', '.dHHHHH.', '.dHHkkkk', '.dHkkek.', '.dHHkkkk', '..dHkkK.'),
  ...W.pike,
};
// Roman Legionaries: an Imperial Gallic helmet with its red transverse crest and cheek guards, the segmented lorica over a red tunic,
// caligae; the curved red scutum with its gold thunderbolts, the gladius
ART[3] = {
  pal: { H:'#c4c9cc', h:'#eef1f3', d:'#7d878f', C:'#c0241e', c:'#8a1a14', T:'#a8221e', t:'#741812', M:'#b8bec4', m:'#7d878f', S:'#a8221e', R:'#e0c25a', L:'#a8221e', F:'#6a4424' },
  back: [L(-3,4, 'RRRRR', 'RSSSR', 'RSGSR', 'RGSGR', 'RSGSR', 'RGGGR', 'RSGSR', 'RGSGR', 'RSSSR', 'RRRRR')],
  legs: BARE,
  body: BODY('..MMMM..', '.mMMMMk.', '.MmmmMk.', '.mMMMMk.', '.XGXGXk.', '.TtTtTT.'),
  head: HEAD('..CCCC..', '.cCCCCc.', '..hHHh..', '.dHHHHHh', '.dHHkkkh', '.dHkkekH', '.dHkkkkk', '.d.HkkK.'),
  ...W.sword,
};
// Teutonic Knights: the great helm, mail head to foot, the white surcoat and mantle with the black cross, the white kite shield with its
// black cross, a sword
ART[5] = {
  pal: { H:'#b9c0c6', h:'#e8ecef', d:'#6e767c', W:'#f0ece2', V:'#c8c2b4', K:'#1c1c1c', M:'#8f979e', m:'#60686f', S:'#f0ece2', R:'#c8c2b4', C:'#f0ece2', c:'#c8c2b4', B:'#1c1c1c' },
  back: [L(-2,5, 'C', 'CC', 'CC', 'CC', 'Cc', 'Cc', 'cc', 'c.'), ...KITE(L(-2,6, '.B.', 'BBB', '.B.', '.B.'))],
  legs: LEGS(['..WVWV..', '..Mm.Mm.', '..Mm.Mm.', '..Mm.Mm.', '..mm.mmm'], ['..WVWV..', '.Mm..Mm.', '.Mm...Mm', 'Mm....Mm', 'mm....mm']),
  body: BODY('..MMMM..', '.WWBWWM.', '.WBBBWM.', '.WWBWWM.', '.WWBWWM.', '.WWBWWW.'),
  head: HEAD('..hHHh..', '.dHHHHh.', '.dHHHHHh', '.dHBBBBH', '.dHHHHHH', '.dHHHHHd'),
  ...W.sword, wounds: [[4,7],[2,8],[3,13]],
};
// Swiss Pikemen: a steel sallet, a breastplate over red sleeves slashed with white, hose of red and white, the long pike
ART[6] = {
  pal: { H:'#b8bec4', h:'#e8ecef', d:'#6e767c', P:'#d4dbe1', Q:'#8e99a4', T:'#c42a26', t:'#8a1a14', W:'#f2f0ea', V:'#c8c2b4' },
  legs: LEGS(['..TTWW..', '..Tt.WV.', '..Tt.WV.', '..Tt.WV.', '..FF.FFF'], ['..TTWW..', '.Tt..WV.', '.Tt...WV', 'Tt....WV', 'FF....FF']),
  body: BODY('..PPPP..', '.TPhPPW.', '.WPPPPT.', '.TQPPPW.', '.XXXXXk.', '.TWTWTW.'),
  head: HEAD('..hHHh..', '.hHHHHh.', 'dHHHHHHh', '.yykkek.', '.yykkkkk', '..yKkkK.'),
  ...W.pike,
};
// Landsknechts: a great slashed beret with a white plume, a doublet and breeches slashed and puffed in yellow and blue, a beard; the
// two-handed sword
ART[7] = {
  pal: { B:'#8a2a5a', b:'#5e1c3e', W:'#f2f0ea', T:'#d9a320', t:'#a87a18', V:'#3a5fb0', v:'#24407a' },
  legs: LEGS(['..VTVT..', '..Tv.TV.', '..Vv.Vv.', '..Vv.Vv.', '..FF.FFF'], ['..VTVT..', '.Tv..TV.', '.Vv...Vv', 'Vv....Vv', 'FF....FF']),
  body: BODY('..VTTV..', '.VTVTVk.', '.TVTVTk.', '.VTVTVk.', '.XXXXXk.', '.TVTVTV.'),
  head: HEAD('.WW.....', 'WWWWbB..', '.WbBBBBB', 'bBBBBBBB', '.yykkek.', '.yykkkkk', '..yyyyK.'),
  ...W.zwei,
};
// Tercios: a crested morion with a gold plume, a steel cuirass over maroon sleeves, the red sash, brown breeches and tall boots; the pike
ART[8] = {
  pal: { H:'#cfd4d8', h:'#f1f3f5', d:'#7d878f', P:'#d4dbe1', Q:'#8e99a4', T:'#7a1f24', C:'#c42a26', B:'#6a4a2a', b:'#4a3220', L:'#6a4a2a', l:'#4a3220', F:'#4a3426' },
  legs: BOOTS,
  body: BODY('..PPPP..', '.TPPPPT.', '.TPhPPT.', '.TQPPPT.', '.CCCCCk.', '.BBBBBB.'),
  head: HEAD('...GG...', '..hHHh..', '.hHHHHh.', 'dHHHHHHh', 'd.yykkkd', '.yykkek.', '.yyykkkk', '..yyyK..'),
  ...W.pike,
};
// Almogavars: a round steel cap over a mail coif, a quilted tunic, a red belt, leather leggings; a sheaf of javelins
ART[9] = {
  pal: { H:'#a8b0b6', h:'#e0e4e8', d:'#6e767c', M:'#8f979e', m:'#60686f', T:'#d8b24a', t:'#a8862a', R:'#b8262a', L:'#8a6a42', l:'#6a4a2a', F:'#4a3426' },
  legs: HOSE,
  body: BODY('.MMMMM..', '.TtTTTk.', '.TtTTTk.', '.TtTTTk.', '.RRRRRk.', '.TtTtTT.'),
  head: HEAD('..hHHh..', '.dHHHHHh', '.Mykkek.', '.Mykkkkk', '.MMyyyK.'),
  ...W.javelin,
};
// Highlanders: a blue bonnet with its red toorie, a beard, the plaid over the shoulder and the kilt of green tartan, bare knees, the
// round targe studded with brass, the broadsword
ART[10] = {
  pal: { B:'#1f3a6b', b:'#142848', r:'#b8262a', T:'#2f6b3e', t:'#1e4a2a', V:'#2a2a44', W:'#e8e0c8', R:'#2a1c14', S:'#3a2a1a', L:'#8a3a2a', l:'#6a2a1e', F:'#3a2a1a' },
  back: [L(-3,5, '.RRRR.', 'RGRRGR', 'RRGGRR', 'RRGGRR', 'RGRRGR', '.RRRR.')],
  legs: LEGS(['..VTVT..', '..kK.kK.', '..Ll.Ll.', '..Ll.Ll.', '..FF.FFF'], ['..VTVT..', '.kK..kK.', '.Ll...Ll', 'Ll....Ll', 'FF....FF']),
  body: BODY('..TTTT..', '.TVTWWk.', '.VTVWWk.', '.TVTWWk.', '.XXXXXk.', '.TVTVTV.'),
  head: HEAD('...r....', '.bBBBB..', 'bBBBBBBb', '.yykkek.', '.yyykkkk', '..yyyy..'),
  ...W.sword,
};
// Gallowglass: a conical helm, a long mail shirt, a cloak of olive wool over the shoulder, a beard; the long Dane axe
ART[11] = {
  pal: { H:'#9aa2a8', h:'#e0e4e8', d:'#5e666c', M:'#8f979e', m:'#60686f', T:'#5c6a3a', t:'#3e4a26', L:'#8a6a42', l:'#6a4a2a', F:'#4a3426' },
  legs: LEGS(['..MmMm..', '..Ll.Ll.', '..Ll.Ll.', '..Ll.Ll.', '..FF.FFF'], ['..MmMm..', '.Ll..Ll.', '.Ll...Ll', 'Ll....Ll', 'FF....FF']),
  body: BODY('.TTMMM..', '.TTMMMk.', '.TMMmMk.', '.TMMMMk.', '.XXXXXk.', '.MmMmMM.'),
  head: HEAD('....h...', '...hH...', '..dHHh..', '.dHHHHh.', '.dHHHHHh', '.yykkek.', '.yyykkkk', '..yyyy..'),
  ...W.axe,
};
// Huscarls: a spangenhelm with a mail veil over the face, a bearskin over the shoulders, blue scale armour, the round shield, the axe
ART[12] = {
  pal: { H:'#aab2b8', h:'#e0e4e8', d:'#6e767c', M:'#8f979e', m:'#60686f', V:'#6a5a46', T:'#2a4c8a', t:'#1c3466', S:'#d8c06a', R:'#5a3a22', L:'#5a4a3a', l:'#3a2e24' },
  back: [ROUND],
  legs: BOOTS,
  body: BODY('.VVVVV..', '.VTTTTk.', '.TtTtTk.', '.TTtTTk.', '.XXXXXk.', '.TtTtTt.'),
  head: HEAD('....h...', '...hHh..', '..dHHHh.', '.dHHHHHh', '.dHHHeHh', '.MMMMMMM', '.MmMmMMM', '..MmMmM.'),
  ...W.axe,
};
// Berserkers: a bear's head and pelt over the head and back, bare-chested, a beard, a leather belt; the round shield, the axe
ART[13] = {
  pal: { V:'#6a4a2a', v:'#4a321c', S:'#8a3a1e', R:'#3a2a1a', L:'#5a4636', l:'#3f3126' },
  back: [L(-2,3, 'VV', 'VV', 'Vv', 'Vv', 'Vv', 'v.'), ROUND],
  legs: BOOTS,
  body: BODY('VVkkkk..', 'Vkkkkkk.', 'VkKkkKk.', 'Vkkkkkk.', 'VXXXXXk.', 'vLLLLLL.'),
  head: HEAD('.vVVV...', 'vVVVVV..', 'VVVVVVV.', 'VVVkkkV.', 'VVykkek.', 'VVykkkkk', 'VVyyyyK.'),
  ...W.axe,
};
// Caroleans: a black tricorne, a blue coat with yellow cuffs and buttons, yellow breeches, blue stockings, black shoes; the sword
ART[14] = {
  pal: { B:'#1c1c22', b:'#3a3a44', T:'#2b55a3', t:'#1c3a76', V:'#e9c33a', v:'#b8962a', X:'#8a6a3a', L:'#2b55a3', F:'#1c1c22' },
  legs: LEGS(['..VVVV..', '..Vv.Vv.', '..LL.LL.', '..LL.LL.', '..FF.FFF'], ['..VVVV..', '.Vv..Vv.', '.LL...LL', 'LL....LL', 'FF....FF']),
  body: BODY('..TTTT..', '.TTVTTt.', '.TTVTTt.', '.TTVTTV.', '.XXXXXk.', '.TTVTTT.'),
  head: HEAD('..BBBB..', '.BBBBBB.', 'BbBBBBBb', '.yykkek.', '.yykkkkk', '..yKkkK.'),
  ...W.sword,
};
// Hakkapeliitta (Finnish horsemen): a steel kettle helmet, a green coat with a lace collar and a blue sash, buff breeches, tall boots; the
// sabre, on a pale horse
ART[15] = {
  pal: { H:'#9aa2a8', h:'#e0e4e8', d:'#5e666c', W:'#f2f0ea', T:'#4a7a3a', t:'#2e5226', V:'#c8a46a', B:'#3a5fb0', L:'#c8a46a', l:'#9a7a48', F:'#3a2a1a' },
  legs: BOOTS,
  body: BODY('..WWWW..', '.TTTTTk.', '.TtVTTk.', '.TTTTTk.', '.BBBBBk.', '.TTTTTT.'),
  head: HEAD('..hHHh..', '.hHHHHh.', 'dHHHHHHd', '.yykkek.', '.yyykkkk', '..yyyK..'),
  ...W.sabre,
};
// Zaporozhian Cossacks: a tall black fur cap with its red top, the great moustache, a red żupan with gold frogging, a sash, wide blue
// trousers and red boots; the sabre
ART[16] = {
  pal: { B:'#1c1c22', b:'#3a3a44', r:'#c42a26', T:'#b8262a', t:'#8a1a14', V:'#2a6bb0', L:'#2a6bb0', l:'#1c4a80', F:'#8a1a14' },
  legs: BOOTS,
  body: BODY('..TTTT..', '.TGTGTk.', '.TGTGTk.', '.TGTGTk.', '.VVVVVk.', '.TtTtTT.'),
  head: HEAD('..rr....', '.BBBBr..', '.BBBBB..', 'BbBBBBB.', 'BBBBBBB.', '.ykkkek.', '.ykkkkkk', '..yyyyy.'),
  ...W.sabre,
};
// Norman Knights: a conical helm with its nasal over a mail coif, a surcoat chequered red and gold, mail; the red kite shield with a gold
// lion, the lance, on a white horse
ART[17] = {
  pal: { H:'#a8b0b6', h:'#e0e4e8', d:'#5e666c', M:'#8f979e', m:'#60686f', V:'#c4202a', T:'#e0c040', S:'#c4202a', R:'#8a1a14', L:'#8f979e', l:'#60686f', F:'#60686f' },
  back: KITE(L(-2,7, 'G.G', '.G.', 'GGG')),
  legs: LEGS(['..VTVT..', '..Ll.Ll.', '..Ll.Ll.', '..Ll.Ll.', '..FF.FFF'], ['..VTVT..', '.Ll..Ll.', '.Ll...Ll', 'Ll....Ll', 'FF....FF']),
  body: BODY('..MMMM..', '.VTVTVM.', '.TVTVTM.', '.VTVTVM.', '.XXXXXk.', '.TVTVTV.'),
  head: HEAD('....h...', '...hHh..', '..dHHHh.', '.dHHHHHh', '.MMHHHHH', '.MMkkeH.', '.MMkkkHk', '..MMMMM.'),
  ...W.lance,
};
// Condottieri: an armet with its visor and a purple plume, full plate over a purple doublet, the white shield with the red lily of
// Florence; the sword, on a black horse
ART[18] = {
  pal: { H:'#d0d6da', h:'#f1f3f5', d:'#7d878f', V:'#5a2a8a', T:'#3a2a52', t:'#261a38', S:'#f0ece2', R:'#c8c2b4', C:'#c4202a', L:'#d0d6da', l:'#7d878f', F:'#7d878f' },
  back: KITE(L(-2,6, 'C.C', 'CCC', '.C.', '.C.')),
  legs: LEGS(['..HHHH..', '..Hd.Hd.', '..Hd.Hd.', '..Hd.Hd.', '..dd.ddd'], ['..HHHH..', '.Hd..Hd.', '.Hd...Hd', 'Hd....Hd', 'dd....dd']),
  body: BODY('..HHHH..', '.dHTTHH.', '.dTTTTH.', '.dHTTHH.', '.GGGGGk.', '.dHHHHH.'),
  head: HEAD('..VV....', '.VVV....', '..hHHh..', '.dHHHHh.', '.dHHHHHh', '.dHHHnnH', '.dHHHHHH', '..dHHHd.'),
  ...W.sword, wounds: [[4,7],[2,8],[3,13]],
};
// Sipahi: a spiked chichak helmet over a mail coif, mail and plates over a red kaftan, the round shield; the lance, on a bay horse
ART[19] = {
  pal: { H:'#c8ccd0', h:'#f1f3f5', d:'#7d878f', M:'#8f979e', m:'#60686f', P:'#c8ccd0', T:'#b02a2a', t:'#7a1a1a', S:'#c9a24a', R:'#8a6a2a', L:'#2a4a8a', l:'#1c3466', F:'#c8a040' },
  back: [ROUND],
  legs: BOOTS,
  body: BODY('..MMMM..', '.TTPTTk.', '.TPPPTk.', '.TTPTTk.', '.GGGGGk.', '.TtTtTT.'),
  head: HEAD('....p...', '...hHh..', '..hHHHh.', '.dHHHHHh', '.dHHHHHH', '.MMykkk.', '.MMkkek.', '.MMkkkkk', '.MMMyyK.'),
  ...W.lance,
};
// Mamluks: a spiked helm wound with a white turban over a mail coif, a yellow kaftan over mail with a green sash, the round shield, the
// sabre, on a pale horse
ART[20] = {
  pal: { H:'#c8ccd0', h:'#f1f3f5', d:'#7d878f', W:'#f2efe6', V:'#c8c2b4', M:'#8f979e', m:'#60686f', T:'#e6c86a', t:'#b89a40', E:'#3a6a3a', S:'#3a6a3a', R:'#c8a040', L:'#e8e0d0', l:'#b8b0a0', F:'#8a3a1e' },
  back: [ROUND],
  legs: BOOTS,
  body: BODY('..MMMM..', '.TTTTTk.', '.TtMTTk.', '.TTTTTk.', '.EEEEEk.', '.TtTtTT.'),
  head: HEAD('....p...', '...hHh..', '..WWWWW.', '.WVWVWWW', '.MMykkk.', '.MMkkek.', '.MMykkkk', '.MMyyyK.'),
  ...W.sabre,
};
// Cretan Archers: a bronze Attic helmet with a red crest, a linen cuirass checked white and red, a blue tunic, sandals; the bow, a
// small bronze buckler
ART[22] = {
  pal: { H:'#c9a24a', h:'#ecd07e', d:'#8a6a2a', C:'#c03030', W:'#f0ece0', R:'#c03030', B:'#2a5aa0', b:'#1c3e70', L:'#2a5aa0', F:'#6a4424', p:'#d8b45a', n:'#8a6a2a' },
  back: [QUIVER, BUCKLER],
  legs: BARE,
  body: BODY('..WWWW..', '.WRWRWk.', '.RWRWRk.', '.WWWWWk.', '.BBBBBk.', '.BbBbBb.'),
  head: HEAD('..CCC...', '.hHHHh..', '.dHHHHh.', '.dHHHHHh', '.dHykkkk', '.dHkkek.', '..Hkkkkk', '..dkkK..'),
  ...W.bow,
};
// Balearic Slingers: bare-headed, long dark hair and a beard, a white tunic with a red strap and border, a bag of stones; the sling
ART[23] = {
  pal: { W:'#e8e0cc', V:'#c0b8a4', R:'#a04a2a', L:'#a04a2a', F:'#6a4424' },
  back: [L(-1,8, 'XX', 'Xx', 'xx')],
  legs: BARE,
  body: BODY('..WWWW..', '.WRWWWk.', '.WWRWWk.', '.WWWRWk.', '.XXXXXk.', '.WVWVWW.'),
  head: HEAD('..yyyy..', '.yyyyyy.', '.yyykkk.', '.yykkek.', '.yyykkkk', '..yyyyK.'),
  ...W.sling,
};
// Genoese Crossbowmen: a steel chapel-de-fer, a mail collar, a white gambeson with the red cross of Genoa, maroon hose; the crossbow
ART[24] = {
  pal: { H:'#a8b0b6', h:'#e0e4e8', d:'#6e767c', M:'#8f979e', W:'#f0ece2', V:'#c8c2b4', R:'#c4202a', L:'#6a1e2a', l:'#4a141e', F:'#4a3426' },
  back: [L(-1,7, 'pp', 'XX', 'XX', 'X.')],
  legs: LEGS(['..WVWV..', '..Ll.Ll.', '..Ll.Ll.', '..Ll.Ll.', '..FF.FFF'], ['..WVWV..', '.Ll..Ll.', '.Ll...Ll', 'Ll....Ll', 'FF....FF']),
  body: BODY('..MMMM..', '.WWRWWM.', '.WRRRWM.', '.WWRWWM.', '.XXXXXk.', '.WVWVWW.'),
  head: HEAD('..hHHh..', '.hHHHHh.', 'dHHHHHHd', '.yykkek.', '.yykkkkk', '..yKkkK.'),
  ...W.crossbow,
};
// Hussite Handgunners: an iron kettle hat, a mail collar, a quilted jacket of olive and brown, odd hose of green and blue; the handgun
ART[25] = {
  pal: { H:'#8a929a', h:'#c8ced2', d:'#5a6268', M:'#8f979e', T:'#7a8a3a', t:'#5a6a2a', J:'#4a7a3a', j:'#2e5226', V:'#3a4a8a', v:'#243466', F:'#5a3a22' },
  legs: LEGS(['..TtTt..', '..Jj.Vv.', '..Jj.Vv.', '..Jj.Vv.', '..FF.FFF'], ['..TtTt..', '.Jj..Vv.', '.Jj...Vv', 'Jj....Vv', 'FF....FF']),
  body: BODY('..MMMM..', '.TTTTTk.', '.TtTtTk.', '.TTTTTk.', '.XXXXXk.', '.TtTtTt.'),
  head: HEAD('..hHHh..', '.hHHHHh.', 'dHHHHHHd', '.yykkek.', '.yyykkkk', '..yyyK..'),
  ...W.musket,
};
// Janissaries: the tall white börk with its gold band falling behind, a moustache, a red coat over a blue kaftan, yellow trousers; the
// musket
ART[26] = {
  pal: { W:'#f2efe6', V:'#c8c2b4', T:'#b8262a', t:'#8a1a14', B:'#2a4a9a', L:'#d8b45a', l:'#a8862a', F:'#d8b45a' },
  legs: HOSE,
  body: BODY('..TTTT..', '.TBBTTk.', '.TBBTTk.', '.TBBTTk.', '.XXXXXk.', '.TTBBTT.'),
  head: HEAD('.WW.....', '.WWW....', '.WWWV...', '.WWWWV..', '.WWWWWV.', '..GGGGG.', '.yykkek.', '.yykkkkk', '..yyyyK.'),
  ...W.musket,
};
// Streltsy: a cap trimmed with brown fur, a beard, the long ochre kaftan with its frogging, red boots; the musket
ART[27] = {
  pal: { r:'#b8262a', B:'#6a3a2a', b:'#4a2a1e', T:'#d8a830', t:'#a87a18', V:'#8a5a1a', L:'#d8a830', l:'#a87a18', F:'#a8262a' },
  legs: ROBE,
  body: BODY('..TTTT..', '.TtVTTk.', '.TtVTTk.', '.TtVTTk.', '.XXXXXk.', '.TtTTTT.'),
  head: HEAD('..rrrr..', '.BBBBBB.', 'BbBBBBBb', '.yykkek.', '.yyykkkk', '..yyyy..'),
  ...W.musket,
};
// Moroccan Black Guard: a white turban about a red fez, a white robe under an ochre burnous with red cords, red slippers; the musket
ART[28] = {
  pal: { r:'#c4202a', W:'#e8e4da', V:'#c0b8aa', B:'#c89a3a', b:'#9a7426', L:'#e8e4da', l:'#c0b8aa', F:'#a8262a' },
  legs: ROBE, skin: 3,
  body: BODY('.BBWWB..', '.BWrWWk.', '.BWWrWk.', '.BWWWrk.', '.BWWWWk.', '.BBWWWB.'),
  head: HEAD('...rr...', '..WWWW..', '.WVWVWW.', '..kkkkk.', '..kkkek.', '..kkkkkk', '...kkK..'),
  ...W.musket,
};
// Magyar Horse Archers: a black fur cap, an orange kaftan with a leather lamellar vest, a sabre at the belt, arrows on the back; the
// recurve bow, on a brown horse
ART[29] = {
  pal: { B:'#2a2a2a', b:'#4a4a4a', T:'#c87a3a', t:'#9a5a28', Q:'#6a4a3a', q:'#4a3226', L:'#4a3a2a', l:'#2e241a', F:'#3a2a1a' },
  back: [QUIVER],
  legs: BOOTS,
  body: BODY('..TTTT..', '.TQQQTk.', '.TQqQTk.', '.TQQQTk.', '.XXXXXk.', '.TTTTTT.'),
  head: HEAD('..BBBB..', '.BBBBBB.', 'BbBBBBBB', '.yykkek.', '.yyykkkk', '..yyyy..'),
  ...W.bow,
};
// Crimean Tatars: a pointed steel helm with a mail aventail, a quilted coat of tan, boots; the bow, on a dun horse
ART[30] = {
  pal: { H:'#a8b0b6', h:'#e0e4e8', d:'#6e767c', M:'#8f979e', m:'#60686f', T:'#c8a46a', t:'#9a7a48', L:'#6a4a2a', l:'#4a3220', F:'#3a2a1a' },
  back: [QUIVER],
  legs: BOOTS,
  body: BODY('..TTTT..', '.TtTtTk.', '.tTtTtk.', '.TtTtTk.', '.XXXXXk.', '.TtTtTt.'),
  head: HEAD('....p...', '...hH...', '..hHHh..', '.dHHHHh.', '.dHHHHHh', '.MMkkek.', '.MMykkkk', '.MMMyyy.'),
  ...W.bow,
};
// Numidian Riders: bare-headed with black curls and a beard, a short white tunic, bare legs, the round leather shield; javelins, on a
// dark horse without a saddle
ART[31] = {
  pal: { W:'#e6d8b0', V:'#b8a880', S:'#c8a46a', R:'#6a4a2a', L:'#e6d8b0', F:'#6a4424' },
  back: [ROUND],
  legs: BARE, seat: SEAT_BARE,
  body: BODY('..WWWW..', '.WWWWWk.', '.WVWWWk.', '.WWWWWk.', '.XXXXXk.', '.WWWWWW.'),
  head: HEAD('..yyyy..', '.yyyyyy.', '.yyykkk.', '.yykkek.', '.yyykkkk', '..yyyyK.'),
  ...W.javelin,
};
// Jinetes: a steel helmet, a green cloak over a quilted white jacket; the heart-shaped leather adarga, javelins, on a bay horse
ART[32] = {
  pal: { H:'#a8b0b6', h:'#e0e4e8', d:'#6e767c', C:'#2a6a3a', c:'#1c4a28', W:'#ece6d6', V:'#c0b8a4', S:'#b8864a', R:'#6a4a2a', L:'#6a4a2a', l:'#4a3220', F:'#8a6a3a' },
  back: [L(-3,5, 'RR.RR', 'RSRSR', 'RSSSR', 'RSSSR', '.RSR.', '..R..')],
  legs: BOOTS,
  body: BODY('.CCWWW..', '.CWWWWk.', '.CWVWWk.', '.CWWWWk.', '.XXXXXk.', '.CWWWWW.'),
  head: HEAD('..hHHh..', '.dHHHHh.', '.dHHHHHh', '.yykkek.', '.yyykkkk', '..yyyK..'),
  ...W.javelin,
};
// Immortals (Persia): a yellow cloth wound about the head and face, gold scale armour over a purple robe, embroidered trousers; the bow
ART[33] = {
  pal: { B:'#e0c040', b:'#b8962a', Q:'#c8a040', q:'#8a6a2a', T:'#5a3a8a', t:'#3e2860', L:'#5a3a8a', l:'#3e2860', F:'#c8a040' },
  back: [QUIVER],
  legs: HOSE,
  body: BODY('..QQQQ..', '.TQqQTk.', '.TqQqTk.', '.TQqQTk.', '.BBBBBk.', '.TtTtTt.'),
  head: HEAD('..BBBB..', '.BBBBBB.', '.BbBBBB.', '.BbkkeB.', '.BBBBBBB', '..BbBB..'),
  ...W.bow,
};

/** Whether there is a figure in finer detail for this key: an elite's number, 'v' a villager, 'b' a beggar, 't0'-'t8' a soldier by
    his look (spriteTier in render.ts). */
export const hasHires = (k: string | number) => !!ART[k];
/** The key of a person's figure: kind 0 villager, 1 soldier (elite e, or look tier), 2 beggar. */
export const hiresKey = (kind: number, elite: number, tier: number): string | number => kind===1 ? (elite || 't'+tier) : kind===2 ? 'b' : 'v';

const cache = new Map<string, HTMLCanvasElement>();
export function resetHires(){ cache.clear(); }
/** Figure k of kingdom o in finer detail (HCW×HCH, the body's box at (OX,OY)): frame 0 stand, 1 step, 2 strike; wound 0-2 for soldiers
    (pale, blood, the head sunk near death), 0-1 for others; mounted, his legs astride (the horse is horseHires). Undefined if there is
    no such figure. */
export function hiresSprite(o: number, k: string | number, look: number, frame: number, left: boolean, wound=0, mounted=false): HTMLCanvasElement | undefined {
  const A=ART[k]; if (!A) return undefined;
  const key=o+'|'+k+'|'+look+'|'+frame+'|'+(+left)+'|'+wound+'|'+(+mounted);
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(hiresSprite(o,k,look,frame,false,wound,mounted)!); cache.set(key,c); return c; }
  const soldier=typeof k==='number' || k[0]==='t', dying=soldier ? wound===2 : wound>=1, sk=A.skin ?? look&3;
  const n=styleOf(o), pal: Pal={ ...SHARED, ...A.pal, k:dying ? '#d8b8a0' : SKIN[sk], K:SKIN_D[sk], y:HAIR[(look>>2)&3], e:'#1c1410', '@':n.roof, '#':n.roofD, '%':n.roofL };
  if (k==='b'){ pal.k='#c7c49a'; pal.e='#4a4a3a'; }
  const sunk=soldier && wound===2 ? 2 : 0, wounds=A.wounds ?? [[4,7],[2,8],[3,13]];
  c=sprite(HCW,HCH,ctx => {
    const put=(l: Layer, dy=0) => rows(ctx,OX+l.x,OY+l.y+dy,l.g,pal);
    for (const l of A.back ?? []) put(l);
    put(mounted ? A.seat ?? SEAT : A.legs[frame===1 ? 1 : 0]);
    put(A.body);
    put(A.head,sunk);
    for (const l of frame===2 ? A.strike : frame===3 ? A.wind ?? A.rest : A.rest) put(l);
    if (mounted) ctx.clearRect(0,OY+17,HCW,HCH);   // (nothing hangs below his boots: a spear's butt rests on the stirrup)
    if (wound>=1){ const [x,y]=wounds[0]; ctx.fillStyle=BLOOD; ctx.fillRect(OX+x,OY+y,1,2); ctx.fillStyle=BLOOD_D; ctx.fillRect(OX+x,OY+y+2,1,1); }
    if (dying){ ctx.fillStyle=BLOOD; for (const [x,y] of wounds.slice(1)) ctx.fillRect(OX+x,OY+y,1,2); ctx.fillRect(OX+4,OY+sunk+2,1,1); }
  }, n.outline);
  if (!mounted){   // a soft shadow behind the feet (a rider's horse casts his)
    const ctx=c.getContext('2d')!;
    ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
    ctx.fillRect(OX-2,OY+16,12,2); ctx.fillRect(OX,OY+18,8,1);
    ctx.globalCompositeOperation='source-over';
  }
  cache.set(key,c); return c;
}

/** Someone who fell, in finer detail: the figure on its side (HCH×HCW), drawn at half size HI_CORPSE_X/Y map pixels from where the 4×8
    corpse's canvas would start. */
export const HI_CORPSE_X = 1, HI_CORPSE_Y = 0;
export function corpseHires(o: number, k: string | number, look: number, clean=false): HTMLCanvasElement | undefined {
  const key='dead|'+o+'|'+k+'|'+look+'|'+(+clean);
  let c=cache.get(key); if (c) return c;
  const soldier=typeof k==='number' || (typeof k==='string' && k[0]==='t');
  const s=hiresSprite(o,k,look,0,false,clean ? 0 : soldier ? 2 : 1); if (!s) return undefined;
  c=document.createElement('canvas'); c.width=s.height; c.height=s.width;
  const ctx=c.getContext('2d')!; ctx.translate(c.width,0); ctx.rotate(Math.PI/2); ctx.drawImage(s,0,0);
  cache.set(key,c); return c;
}

/* ---------- the horse: 20×14, facing right, in a 24×18 canvas drawn at half size where the 12×9 horse was ---------- */
const HORSE_TOP = [
  '...............mb.b.', '..............mmbbb.', '.............mmbbebb', '............mmbbbbbb',
  't...hh@@@@@hmbbbb.lb', 'tthbbb@%@@@bbbbbr...', 'ttbbbb#@@@#bbbbl....', 't.bbbbb###bbbbbl....', 't.lbbbbbbbbbbbl.....', 't..lbbllllllbbl.....',
];
const HORSE_LEGS = [
  ['..L.bl....L.bl......', '..L.bl....L.bl......', '..L.bl....L.bl......', '..f.ff....f.ff......'],
  ['..L..bl..L...bl.....', '.L....bl.L....bl....', '.L....bl.L.....bl...', '.f....ff.f.....ff...'],
];
/** How far above the hooves' row a rider in finer detail has his soles (astride; the 4×8 rider stood on the horse's back, HORSE_BACK). */
export const HI_SEAT = 3;
function shade(hex: string, k: number){
  const v=parseInt(hex.slice(1),16), ch=[(v>>16)&255,(v>>8)&255,v&255].map(c => Math.round(k>0 ? c+(255-c)*k : c*(1+k)));
  return '#'+ch.map(c => c.toString(16).padStart(2,'0')).join('');
}
export function horseHires(o: number, frame: number, left: boolean, coat='#8a5630'): HTMLCanvasElement {
  const key='horse|'+o+'|'+frame+'|'+(+left)+'|'+coat;
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(horseHires(o,frame,false,coat)); cache.set(key,c); return c; }
  const n=styleOf(o);
  const pal: Pal={ b:coat, h:shade(coat,0.22), l:shade(coat,-0.25), L:shade(coat,-0.42), m:'#2a1c14', t:'#2a1c14', f:'#1e1610', e:'#120c08',
    r:'#3a2416', '@':n.roof, '#':n.roofD, '%':n.roofL };
  c=sprite(24,18,ctx => { rows(ctx,2,2,HORSE_TOP,pal); rows(ctx,2,12,HORSE_LEGS[frame&1],pal); }, n.outline);
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(3,16,18,1); ctx.fillRect(5,17,14,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c); return c;
}

/** An elite's picture for the interface: w×h of his pixels, each s canvas pixels across, framed close round him (a spear's head or a
    wing may be cut off by the top); the man facing right (frame 0 stand, 2 strike), on his horse for a rider. */
export function elitePortrait(o: number, e: number, coat: string | undefined, s: number, frame=0, w=20, h=25): HTMLCanvasElement {
  const all=document.createElement('canvas'); all.width=36; all.height=42;   // (the whole of him, at one pixel each)
  const a=all.getContext('2d')!, look=(e*7)&15, man=hiresSprite(o,e,look,frame,false,0,!!coat)!;
  if (coat){ a.drawImage(horseHires(o,0,false,coat),3,20); a.drawImage(man,3,2); } else a.drawImage(man,3,3);
  const c=document.createElement('canvas'); c.width=w*s; c.height=h*s;
  const g=c.getContext('2d')!; g.imageSmoothingEnabled=false;
  const x0=15-(w>>1), y1=coat ? 39 : 37;   // (centred on his body; the bottom at his shadow, or his horse's hooves)
  g.drawImage(all,x0,y1-h,w,h,0,0,w*s,h*s);
  return c;
}
