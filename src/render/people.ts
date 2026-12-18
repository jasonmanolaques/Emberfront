/* ---------- people: outlined 4×8 pixel figures, made once per look and stamped each frame ----------
   Villagers wear their kingdom's colour. Soldiers come in three tiers: archaic (bare-headed, a
   tunic in the kingdom's colour and a wooden spear with a flint head), reinforced (mail under a
   tabard and a crested helmet) and heavy armour (plate, a closed helm with a plume, a kite shield
   in the kingdom's colours). Militia wear homespun with a sash in the kingdom's colour and carry a
   pitchfork. They carry their spear upright and thrust it as they strike. Beggars hunch in grey rags. Everyone faces the way they walk, and is outlined
   in a dark shade of their kingdom's colour, so mixed crowds stay apart. */
import { rows, sprite, flipped, type Pal } from './pixel';
import { styleOf } from './style';
import { ELITES } from '../sim/elite';
import { resetHires } from './hires';
import { spriteNo, coatIndex } from './spritekey';

const SKIN = ['#f1c9a5','#d9a679','#a8744f','#7a5236'];
const SKIN_D = ['#d8a988','#bb875d','#8a5c3b','#5e3e28'];
const HAIR = ['#3b2a1e','#7a4a24','#c9a060','#26262c'];

// the body: 4 wide, 8 tall (head 3, body 3, legs 2), facing right. Frames: standing, mid-step.
const VILLAGER = [
  ['.hh.','hhse','hss.','tttt','tttT','abbT','.ll.','.ff.'],
  ['.hh.','hhse','hss.','tttt','tttT','abbT','l..l','f..f'],
];
// soldiers by tier; near death (the second pair), the head sunk onto the chest
const ARCHAIC = [
  ['.hh.','hhse','.ss.','ttta','tttT','bbbT','.aa.','.ff.'],
  ['.hh.','hhse','.ss.','ttta','tttT','bbbT','a..a','f..f'],
  ['....','.hh.','hhse','ttta','tttT','bbbT','.aa.','.ff.'],
  ['....','.hh.','hhse','ttta','tttT','bbbT','a..a','f..f'],
];
const SOLDIER = [
  ['.mm.','mMse','.ss.','cttc','cttC','cbbC','.ll.','.ff.'],
  ['.mm.','mMse','.ss.','cttc','cttC','cbbC','l..l','f..f'],
  ['....','.mm.','mMse','cttc','cttC','cbbC','.ll.','.ff.'],
  ['....','.mm.','mMse','cttc','cttC','cbbC','l..l','f..f'],
];
const HEAVY = [
  ['.PP.','PPeQ','QPPQ','PttQ','PttQ','PPPQ','.PQ.','.ff.'],
  ['.PP.','PPeQ','QPPQ','PttQ','PttQ','PPPQ','P..Q','f..f'],
  ['....','.PP.','PPeQ','PttQ','PttQ','PPPQ','.PQ.','.ff.'],
  ['....','.PP.','PPeQ','PttQ','PttQ','PPPQ','P..Q','f..f'],
];
// militia: a homespun shirt with a sash across it in the kingdom's colour
const MILITIA = [
  ['.hh.','hhse','hss.','tlll','ltll','bbtT','.ll.','.ff.'],
  ['.hh.','hhse','hss.','tlll','ltll','bbtT','l..l','f..f'],
  ['....','.hh.','hhse','tlll','ltll','bbtT','.ll.','.ff.'],
  ['....','.hh.','hhse','tlll','ltll','bbtT','l..l','f..f'],
];
// archers: a hood of green wool over a leather jerkin, a quiver on the back (drawn below)
const ARCHER = [
  ['.kk.','kkse','.ss.','jjja','jjjK','bbbK','.aa.','.ff.'],
  ['.kk.','kkse','.ss.','jjja','jjjK','bbbK','a..a','f..f'],
  ['....','.kk.','kkse','jjja','jjjK','bbbK','.aa.','.ff.'],
  ['....','.kk.','kkse','jjja','jjjK','bbbK','a..a','f..f'],
];
// padded armour (since v131): a leather helmet, over the archaic spearman or the archer
const PADDED = ARCHAIC.map((f,i) => i<2 ? ['.LL.','LNse',...f.slice(2)] : ['....','.LL.','LNse',...f.slice(3)]);
const ARCHER_PAD = ARCHER.map((f,i) => i<2 ? ['.LL.','LNse',...f.slice(2)] : ['....','.LL.','LNse',...f.slice(3)]);
// armoured archers (since v131): a mail coif and mail under the jerkin; a kettle hat and plate
const ARCHER_MAIL = [
  ['.mm.','mMse','.ss.','cjjc','cjjC','bbbC','.ll.','.ff.'],
  ['.mm.','mMse','.ss.','cjjc','cjjC','bbbC','l..l','f..f'],
  ['....','.mm.','mMse','cjjc','cjjC','bbbC','.ll.','.ff.'],
  ['....','.mm.','mMse','cjjc','cjjC','bbbC','l..l','f..f'],
];
const ARCHER_PLATE = [
  ['PPPQ','hhse','.ss.','PjjQ','PjjQ','PPPQ','.PQ.','.ff.'],
  ['PPPQ','hhse','.ss.','PjjQ','PjjQ','PPPQ','P..Q','f..f'],
  ['....','PPPQ','hhse','PjjQ','PjjQ','PPPQ','.PQ.','.ff.'],
  ['....','PPPQ','hhse','PjjQ','PjjQ','PPPQ','P..Q','f..f'],
];
/** The looks by code: 0 militia, 1 archaic, 2 reinforced, 3 heavy, 4 an archer, 5 a padded spearman, 6 a padded archer, 7 an archer in mail,
    8 an archer in plate (spriteTier in render/render.ts picks it). */
const TIERS = [MILITIA, ARCHAIC, SOLDIER, HEAVY, ARCHER, PADDED, ARCHER_PAD, ARCHER_MAIL, ARCHER_PLATE];
const BEGGAR = [
  ['....','.hh.','hse.','gggs','gGgg','gGg.','.l..','.ff.'],
  ['....','.hh.','hse.','gggs','gGgg','gGg.','.l.l','f..f'],
];
// sprite canvas: the body sits at columns 4..7, rows 4..11; the spear and crest rise above it
export const BODY_X = 4, FEET_Y = 11;
const CW = 13, CH = 15;

const cache = new Map<string, HTMLCanvasElement>();
const BLOOD='#9a1a14', BLOOD_D='#6a0f0c';
/** How badly hurt someone looks, by the share of their hit points left: soldiers 0 (two thirds
    and more), 1 hurt, 2 near death (under a third); villagers 0 or 1 (under 60%). */
export function woundStage(kind: number, hp: number, max: number){ const f=hp/max; return kind===1 ? (f>=0.67 ? 0 : f>=0.32 ? 1 : 2) : (f>=0.58 ? 0 : 1); }
/** The sprite for a person of kingdom o: kind 0 villager, 1 soldier, 2 beggar; frame 0 stand, 1 step, 2 strike;
    wound from woundStage; tier 1-3 for soldiers. */
const fastP=new Map<number, HTMLCanvasElement>(), fastE=new Map<number, HTMLCanvasElement>(), fastH=new Map<number, HTMLCanvasElement>();
export function personSprite(o: number, kind: number, look: number, frame: number, left: boolean, wound=0, tier=1){
  const fk=spriteNo(o,kind,look,frame,left,wound,tier); if (fk<0) return personSpriteByName(o,kind,look,frame,left,wound,tier);
  let c=fastP.get(fk); if (!c){ c=personSpriteByName(o,kind,look,frame,left,wound,tier); fastP.set(fk,c); }
  return c;
}
function personSpriteByName(o: number, kind: number, look: number, frame: number, left: boolean, wound=0, tier=1){
  const key=o+'|'+kind+'|'+look+'|'+frame+'|'+(+left)+'|'+wound+'|'+tier;
  let c=cache.get(key);
  if (c) return c;
  if (left){ c=flipped(personSprite(o,kind,look,frame,false,wound,tier)); cache.set(key,c); return c; }
  const n=styleOf(o), skin=look&3, hair=(look>>2)&3;
  const pal: Pal = { h:HAIR[hair], s:SKIN[skin], a:SKIN_D[skin], e:'#2a1c14', t:n.roof, T:n.roofD, b:'#5a3c22', l:'#6a4a30', f:'#2e241c',
    m:'#aeb7c0', M:'#7d8790', L:'#7a5230', N:'#553820', c:'#8d949b', C:'#6c737a', g:'#8a8476', G:'#6a645a', P:'#d4dbe1', Q:'#8e99a4', k:'#4f6b34', j:'#8a6238', K:n.roofD };
  if (kind===2){ pal.s='#c7c49a'; pal.e='#4a4a3a'; pal.l='#5a5348'; }
  if ((kind===1 && wound===2) || (kind!==1 && wound>0)){ pal.s='#d8b8a0'; }   // pale from losing blood
  const top = kind===1 && wound===2 ? 1 : 0;   // the dying soldier's head has sunk a row
  const body = kind===1 ? TIERS[tier] ?? ARCHAIC : kind===2 ? BEGGAR : VILLAGER;
  const bow = kind===1 && (tier===4 || tier>=6);   // an archer (in any armour)
  if (kind===1 && !bow && tier===5) tier=1;        // (a padded spearman carries the archaic spear: only his helmet differs)
  c=sprite(CW,CH,ctx=>{
    const P=(x: number, y: number, w: number, h: number, col: string) => { ctx.fillStyle=col; ctx.fillRect(BODY_X+x,FEET_Y-7+y,w,h); };
    if (bow){   // the quiver on his back, its fletchings showing
      P(-1,2+top,1,4,'#6a4424'); P(-1,1+top,1,1,'#f0ece0'); P(-2,1+top,1,1,'#c0302a');
    }
    if (kind===1 && !bow && tier===3){   // the kite shield, slung on the far arm
      P(-2,3+top,2,3,n.roof); P(-2,3+top,2,1,n.roofL); P(-1,6+top,1,1,n.roofD); P(-2,4+top,1,1,'#e8d27a');
    }
    rows(ctx,BODY_X,FEET_Y-7,body[Math.min(frame,1)+(top ? 2 : 0)],pal);
    const B=(x: number, y: number, col=BLOOD) => { ctx.fillStyle=col; ctx.fillRect(BODY_X+x,FEET_Y-7+y,1,1); };
    // on the grey mail, the face and bare skin, where blood shows whatever the kingdom's colour
    if (kind===1 && wound>=1){ B(3,4); B(3,5,BLOOD_D); B(1,top,'#5d656c'); B(0,3+top,pal.a); }   // a wound in the side, a dented helmet, torn mail
    if (kind===1 && wound===2){ B(0,4); B(0,5,BLOOD_D); B(2,2+top); B(1,6); B(2,7); }           // blood down the mail, on the face and legs
    if (kind!==1 && wound>=1){ B(2,2); B(1,1); B(0,5,BLOOD_D); B(3,4); B(1,6); }                  // a cut face, a bloody hand and shirt
    if (bow){
      const wood='#8a5a2c', str='#e8e0c8';
      if (frame===2){   // in the melee: a short knife thrust forward, the bow slung
        ctx.fillStyle='#c9cdd1'; ctx.fillRect(BODY_X+4,FEET_Y-4,2,1); ctx.fillStyle=pal.s; ctx.fillRect(BODY_X+3,FEET_Y-4,1,1);
        ctx.fillStyle=wood; ctx.fillRect(BODY_X-1,FEET_Y-6,1,5);
      } else {          // the bow held before him, strung
        ctx.fillStyle=wood; ctx.fillRect(BODY_X+6,FEET_Y-8,1,6); ctx.fillRect(BODY_X+5,FEET_Y-9,1,1); ctx.fillRect(BODY_X+5,FEET_Y-2,1,1);
        ctx.fillStyle=str; ctx.fillRect(BODY_X+5,FEET_Y-8,1,6);
        ctx.fillStyle=pal.s; ctx.fillRect(BODY_X+4,FEET_Y-5,2,1);   // his hand on the grip
      }
    } else if (kind===1){
      // a crest on the helmet; the heavy helm's plume stands taller
      if (tier===2){ ctx.fillStyle=n.roof; ctx.fillRect(BODY_X+1,FEET_Y-8+top,2,1); }
      if (tier===3){ ctx.fillStyle=n.roof; ctx.fillRect(BODY_X+1,FEET_Y-9+top,2,2); ctx.fillStyle=n.roofL; ctx.fillRect(BODY_X+1,FEET_Y-9+top,1,1); }
      // archaic spears are a stick with a flint head; armoured ones carry steel
      const shaft=tier<=1 ? '#8f6a3c' : '#7a5634', head=tier===0 ? '#c9cdd1' : tier===1 ? '#a3988a' : tier===3 ? '#f4f6f8' : '#e6e2d6';
      if (frame===2){
        // spear thrust forward at shoulder height
        ctx.fillStyle=shaft; ctx.fillRect(BODY_X+3,FEET_Y-4,5,1);
        ctx.fillStyle=head; ctx.fillRect(BODY_X+8,FEET_Y-4,tier===3 ? 2 : 1,1);
        if (tier===0){ ctx.fillRect(BODY_X+8,FEET_Y-5,2,1); ctx.fillRect(BODY_X+8,FEET_Y-3,2,1); }   // the pitchfork's tines
        ctx.fillStyle=tier===3 ? pal.Q : pal.s; ctx.fillRect(BODY_X+3,FEET_Y-3,1,1);
      } else {
        // spear held upright
        ctx.fillStyle=shaft; ctx.fillRect(BODY_X+4,FEET_Y-9,1,9);
        ctx.fillStyle=head;
        if (tier===0){ ctx.fillRect(BODY_X+3,FEET_Y-10,3,1); ctx.fillRect(BODY_X+3,FEET_Y-12,1,2); ctx.fillRect(BODY_X+5,FEET_Y-12,1,2); }   // a pitchfork
        else ctx.fillRect(BODY_X+4,FEET_Y-11,1,2);
        if (tier===1){ ctx.fillStyle=head; ctx.fillRect(BODY_X+4,FEET_Y-12,1,1); }   // a long knapped point
        ctx.fillStyle=tier===3 ? pal.Q : pal.s; ctx.fillRect(BODY_X+4,FEET_Y-3,1,1);   // the hand (a gauntlet in plate)
        if (wound===2){ ctx.fillStyle=BLOOD; ctx.fillRect(BODY_X+4,FEET_Y-8,1,1); }
      }
    }
  }, n.outline);
  // a soft shadow behind the feet
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(BODY_X-1,FEET_Y+1,6,1); ctx.fillRect(BODY_X,FEET_Y+2,4,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c);
  return c;
}
/** Someone who fell: the figure on its side, eyes to the sky. */
const fastC=new Map<number, HTMLCanvasElement>();
export function corpseSprite(o: number, kind: number, look: number, tier=1, clean=false){
  const fk=spriteNo(o,kind,look,0,clean,0,tier); if (fk<0) return corpseSpriteByName(o,kind,look,tier,clean);
  let c=fastC.get(fk); if (!c){ c=corpseSpriteByName(o,kind,look,tier,clean); fastC.set(fk,c); }
  return c;
}
function corpseSpriteByName(o: number, kind: number, look: number, tier=1, clean=false){
  const key='dead|'+o+'|'+kind+'|'+look+'|'+tier+'|'+(+clean);
  let c=cache.get(key);
  if (c) return c;
  const s=personSprite(o,kind,look,0,false,clean ? 0 : kind===1 ? 2 : 1,tier);   // (dead of want: no wound)
  c=document.createElement('canvas'); c.width=s.height; c.height=s.width;
  const ctx=c.getContext('2d')!; ctx.translate(c.width,0); ctx.rotate(Math.PI/2); ctx.drawImage(s,0,0);
  cache.set(key,c);
  return c;
}
/** A horse for a rider (reinforcements ride up to their army): bay, with a dark mane and tail and a saddle cloth in the kingdom's colour;
    frame 0 or 1 for its stride. Its back (where the rider's feet go) is HORSE_BACK rows above its hooves. */
export const HORSE_BACK = 5;
const HORSE = [
  ['.......hh.','t.....mhhe','tbbkkbbhh.','.bbbbbbbh.','.bbbbbbb..','.l.l..l.l.','.f.f..f.f.'],
  ['.......hh.','t.....mhhe','tbbkkbbhh.','.bbbbbbbh.','.bbbbbbb..','..l.l.l..l','..f.f.f..f'],
];
export function horseSprite(o: number, frame: number, left: boolean, coat='#8a5630'): HTMLCanvasElement {
  const fk=spriteNo(o,coatIndex(coat),0,frame,left,0,0); if (fk<0) return horseSpriteByName(o,frame,left,coat);
  let c=fastH.get(fk); if (!c){ c=horseSpriteByName(o,frame,left,coat); fastH.set(fk,c); }
  return c;
}
function horseSpriteByName(o: number, frame: number, left: boolean, coat='#8a5630'): HTMLCanvasElement {
  const key='horse|'+o+'|'+frame+'|'+(+left)+'|'+coat;
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(horseSprite(o,frame,false,coat)); cache.set(key,c); return c; }
  const n=styleOf(o);
  const pal: Pal={ b:coat, h:coat, e:'#1c140e', m:'#3a2416', t:'#3a2416', l:shade(coat,-0.25), f:'#2a1c14', k:n.roof };
  c=sprite(12,9,ctx => rows(ctx,1,1,HORSE[frame&1],pal), n.outline);
  cache.set(key,c); return c;
}
/** The look of a soldier (personSprite's code, since v131): militia 0; a spearman by his armour 1-3, padded 5; an archer 4, padded 6, in mail 7, in plate 8. */
export const spriteTier = (h: { militia: boolean; arch: boolean; tier: number; pad: boolean }) =>
  h.militia ? 0 : h.arch ? (h.tier>=3 ? 8 : h.tier===2 ? 7 : h.pad ? 6 : 4) : (h.tier===1 && h.pad ? 5 : h.tier || 1);
export function resetPeople(){ cache.clear(); fastP.clear(); fastE.clear(); fastH.clear(); fastC.clear(); resetHires(); }
/** A colour made lighter (k>0) or darker (k<0) by k of the way to white or black. */
function shade(hex: string, k: number){
  const v=parseInt(hex.slice(1),16), ch=[v>>16&255, v>>8&255, v&255].map(c => Math.round(k>0 ? c+(255-c)*k : c*(1+k)));
  return '#'+ch.map(c => c.toString(16).padStart(2,'0')).join('');
}

/* ---------- the elites: each its own look (sim/elite.ts: skin) ----------
   The same 4×8 body as any soldier, drawn from its parts: the helmet (a Corinthian helm with its crest, a Roman galea, a kettle hat, a
   turban, a Highland bonnet, a hood, a spiked or great helm, a tall börk, a fur-trimmed cap, a wolf's pelt, a crested morion, a plumed
   beret), the uniform and its trim, the shield on the far arm (hoplon, scutum, kite, round, targe, buckler), hussar wings or a knight's
   cape behind, and the weapon (spear, pike, sword, axe, lance, bow, longbow, crossbow, musket, sling, javelin, two-handed sword, sabre),
   held up or, striking, thrust forward. A pixel of the kingdom's colour at the shoulder tells whose they are. Mounted elites ride a horse of
   their own coat (render.ts). */
export function eliteSprite(o: number, e: number, look: number, frame: number, left: boolean, wound=0): HTMLCanvasElement {
  const fk=spriteNo(o,e,look,frame,left,wound,0); if (fk<0) return eliteSpriteByName(o,e,look,frame,left,wound);
  let c=fastE.get(fk); if (!c){ c=eliteSpriteByName(o,e,look,frame,left,wound); fastE.set(fk,c); }
  return c;
}
function eliteSpriteByName(o: number, e: number, look: number, frame: number, left: boolean, wound=0): HTMLCanvasElement {
  const key='el|'+o+'|'+e+'|'+look+'|'+frame+'|'+(+left)+'|'+wound;
  let c=cache.get(key); if (c) return c;
  if (left){ c=flipped(eliteSprite(o,e,look,frame,false,wound)); cache.set(key,c); return c; }
  const n=styleOf(o), S=ELITES[e].skin, skin=SKIN[look&3], skinD=SKIN_D[look&3], hair=HAIR[(look>>2)&3];
  const H=S.helmCol, B=S.body, T=S.trim, BD=shade(B,-0.3), HL=shade(H,0.3), HD=shade(H,-0.3), wood='#8a5a2c', steel='#dfe4e8', steelD='#9aa2a8';
  const top=wound===2 ? 1 : 0, strike=frame===2, step=frame===1;
  c=sprite(CW,CH,ctx => {
    const P=(x: number, y: number, w: number, h: number, col: string) => { ctx.fillStyle=col; ctx.fillRect(BODY_X+x,FEET_Y-7+y,w,h); };
    // behind: wings, cape, shield on the far arm
    if (S.wings){ P(-1,-3,1,7,'#f4f2ec'); P(-2,-2,1,5,'#e2ded4'); P(-1,-4,1,1,'#c9c4b8'); P(0,-2,1,1,'#7a5634'); }
    if (S.cape){ P(-1,3+top,1,4,S.cape); P(-1,6+top,1,1,shade(S.cape,-0.2)); }
    const sh=S.shield;
    if (sh==='hoplon'){ P(-2,3+top,3,3,'#c9a24a'); P(-1,4+top,1,1,'#8a3a1e'); P(-2,3+top,1,1,'#e0c070'); }
    else if (sh==='scutum'){ P(-2,2+top,2,5,B); P(-2,2+top,2,1,T); P(-2,6+top,2,1,T); P(-1,4+top,1,1,T); }
    else if (sh==='kite'){ P(-2,3+top,2,3,'#f0ece2'); P(-1,6+top,1,1,'#f0ece2'); P(-2,4+top,2,1,T); }
    else if (sh==='round'){ P(-2,3+top,2,3,shade(T,-0.1)); P(-2,4+top,1,1,'#3a2a1a'); }
    else if (sh==='targe'){ P(-2,4+top,2,2,'#4a3020'); P(-2,4+top,1,1,'#c9cdd1'); }
    else if (sh==='buckler'){ P(-1,4+top,1,2,'#c9cdd1'); }
    // the body: legs, the uniform with its trim, the hands
    if (step){ P(0,6,1,1,BD); P(3,6,1,1,BD); P(0,7,1,1,'#2e241c'); P(3,7,1,1,'#2e241c'); }
    else { P(1,6,2,1,BD); P(1,7,2,1,'#2e241c'); }
    P(0,3+top,4,3-top,B); P(0,5,4,1,T); P(3,3+top,1,2,BD); P(0,3+top,1,1,n.roof);   // (the kingdom's pixel at the shoulder)
    if (top) P(0,3,4,1,B);
    // the head and the helmet
    const hy=top;
    P(1,hy+1,2,2,skin); P(3,hy+1,1,1,'#2a1c14'); P(1,hy+2,1,1,skinD);
    switch (S.helm){
      case 'corinth': P(0,hy,4,2,H); P(0,hy+2,2,1,H); P(3,hy+1,1,1,'#2a1c14'); P(0,hy-1,3,1,S.plume ?? T); P(1,hy-2,1,1,S.plume ?? T); P(0,hy,1,1,HL); break;
      case 'galea': P(0,hy,4,1,H); P(0,hy+1,1,2,H); P(1,hy-1,3,1,S.plume ?? T); P(0,hy,1,1,HL); break;
      case 'kettle': P(0,hy,4,1,H); P(-1,hy+1,6,1,H); P(1,hy-1,2,1,HL); break;
      case 'turban': P(0,hy-1,4,2,H); P(1,hy-2,2,1,H); P(3,hy-1,1,1,shade(H,-0.15)); P(2,hy-2,1,1,T); break;
      case 'bonnet': P(-1,hy,5,1,H); P(0,hy-1,4,1,H); P(1,hy-2,1,1,T); P(0,hy+1,1,1,hair); break;
      case 'hood': P(0,hy,4,1,H); P(0,hy+1,1,3,H); P(1,hy-1,2,1,H); break;
      case 'bare': P(0,hy,4,1,hair); P(0,hy+1,1,1,hair); P(1,hy,1,1,H); break;
      case 'spike': P(0,hy,4,1,H); P(1,hy-1,2,1,H); P(2,hy-2,1,1,HL); P(0,hy+1,1,1,HD); break;
      case 'tall': P(0,hy,4,1,T); P(0,hy-3,3,3,H); P(-1,hy-2,1,4,H); P(1,hy-3,1,1,HL); break;
      case 'cap': P(0,hy-1,4,2,H); P(-1,hy,1,1,'#3a2a1a'); P(1,hy-2,2,1,T); P(0,hy,4,1,'#3a2a1a'); break;
      case 'fur': P(-1,hy-1,5,2,H); P(-1,hy+1,1,3,H); P(0,hy-2,1,1,HD); P(3,hy-2,1,1,HD); break;
      case 'great': P(0,hy,4,3,H); P(3,hy+1,1,1,'#1c1c1c'); P(0,hy,4,1,HL); P(1,hy+2,2,1,HD); if (S.plume) P(1,hy-2,2,2,S.plume); break;
      case 'morion': P(-1,hy+1,6,1,H); P(0,hy,4,1,H); P(1,hy-1,2,1,H); P(1,hy-2,2,1,HL); if (S.plume) P(0,hy-2,1,1,S.plume); break;
      case 'feather': P(-1,hy,5,1,H); P(0,hy-1,4,1,H); P(-1,hy-3,2,2,S.plume ?? '#fff'); P(0,hy-4,1,1,S.plume ?? '#fff'); break;
    }
    if (wound>=1){ P(3,4,1,1,'#9a1a14'); }
    if (wound===2){ P(0,4,1,1,'#9a1a14'); P(2,2+top,1,1,'#9a1a14'); }
    // the weapon
    const hand=(x: number, y: number) => P(x,y,1,1,skin);
    const W=S.weapon;
    if (W==='bow' || W==='longbow'){
      const tall=W==='longbow' ? 8 : 6, y0=W==='longbow' ? -2 : -1;
      if (strike){ P(4,4,2,1,steel); hand(3,4); P(-1,1,1,5,wood); }
      else { P(6,y0,1,tall,wood); P(5,y0-1,1,1,wood); P(5,y0+tall,1,1,wood); P(5,y0,1,tall,'#e8e0c8'); hand(4,3); hand(5,3); }
      P(-1,2+top,1,4,'#6a4424'); P(-1,1+top,1,1,'#f0ece0');   // the quiver
    } else if (W==='crossbow'){
      if (strike){ P(4,4,2,1,steel); hand(3,4); } else { P(3,3,4,1,wood); P(6,2,1,3,steelD); hand(3,4); }
    } else if (W==='musket'){
      if (strike){ P(3,3,6,1,'#5a3a22'); P(9,3,1,1,steelD); hand(3,4); }   // the bayonet's thrust
      else { P(4,-3,1,9,'#5a3a22'); P(4,-4,1,1,steelD); P(4,-3,1,1,'#3a3a3a'); hand(4,3); }
    } else if (W==='sling'){
      if (strike){ P(4,2,2,1,'#c8b48a'); P(6,1,1,1,'#8a8a8a'); } else { P(4,4,1,3,'#c8b48a'); P(4,7,1,1,'#8a8a8a'); }
      hand(4,4);
    } else if (W==='pike' || W==='spear' || W==='lance' || W==='javelin'){
      const long=W==='pike' ? 13 : W==='lance' ? 11 : W==='javelin' ? 7 : 9, sh=W==='lance' ? '#e8e0c8' : '#7a5634';
      if (strike){ P(3,4,Math.min(long-2,8),1,sh); P(3+Math.min(long-2,8),4,1,1,steel); hand(3,5); }
      else { const y0=8-long; P(4,y0+1,1,long-1,sh); P(4,y0,1,1,steel); if (W==='lance'){ P(5,y0+1,1,1,T); } hand(4,4); if (W==='javelin'){ P(5,y0+2,1,long-3,sh); P(5,y0+1,1,1,steel); } }
    } else if (W==='zwei'){
      if (strike){ P(3,3,6,1,steel); P(3,2,1,3,'#c9a24a'); } else { P(4,-2,1,7,steel); P(3,4,3,1,'#c9a24a'); P(4,5,1,1,'#5a3a22'); }
      hand(4,4);
    } else if (W==='axe'){
      if (strike){ P(3,3,4,1,wood); P(6,2,2,3,steelD); } else { P(4,0,1,6,wood); P(5,0,2,2,steelD); P(5,0,1,1,steel); }
      hand(4,4);
    } else {   // sword, sabre
      if (strike){ P(4,3,W==='sabre' ? 3 : 4,1,steel); if (W==='sabre') P(7,2,1,1,steel); P(3,3,1,1,'#c9a24a'); }
      else { P(4,0,1,4,steel); if (W==='sabre') P(5,0,1,1,steel); P(3,3,3,1,'#c9a24a'); }
      hand(4,4);
    }
  }, n.outline);
  const ctx=c.getContext('2d')!;
  ctx.globalCompositeOperation='destination-over'; ctx.fillStyle='rgba(12,22,6,0.32)';
  ctx.fillRect(BODY_X-1,FEET_Y+1,6,1); ctx.fillRect(BODY_X,FEET_Y+2,4,1);
  ctx.globalCompositeOperation='source-over';
  cache.set(key,c); return c;
}
