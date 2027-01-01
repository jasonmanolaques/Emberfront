/* ---------- how a man falls (since v210): death animations, drawn only ----------
   The simulation only says that someone died, where, and (a moment before: deathcause.ts, which also picks the death) what last hit him: a blow, a missile (an arrow, a bolt, a
   javelin, a stone) or a bullet. Close to the camera he then falls the way that suits it, instead of turning into a body at once:
     a blow:     CUT    knocked back, a stagger, down on his knees, onto his face
                 SPUN   spun round by the blow, a stumble or two, down headlong
     a missile:  CLUTCH jolted, he sways with the arrow in him, kneels and slumps forward
                 PLANK  thrown back, arms flung out, he falls stiff as a plank
     a bullet:   BLOWN  blown off his feet and thrown back, a spray of blood behind him
                 SPIN   spun round twice by the shot, he crumples where he stands
     and, whatever hit him, now and then (12 in 100):
                 HEAD   his head flies off and rolls; the body stands a moment, the neck spurting, then buckles
                 LAUNCH thrown through the air, turning head over heels, he lands with a bounce and a cloud of dust
                 STAND  he staggers back, sinks to his knees, rises on them with his weapon held high one last time, and falls
     those who die of want: SLUMP, swaying, they sink down without a sound.
   Each plays at its own pace (give or take a tenth), falls his own way (from the blow, his facing), and a rider's horse bolts from under
   him. A missile he is still waiting for (in the air) keeps him on his feet until it lands; its shaft stays in him, and in his body after.
   The last pose is a quarter turn of the figure as it stood: the body on the ground (effects.ts: Laid) is that same figure turned, drawn
   from a turned copy, so there is no jump between the last frame and the body.
   Cheap by design: only for deaths on screen close up (where people are drawn), one figure drawn a frame each, 16 at most at once (10
   when frames come slower than 50 a second, 6 below 35; beyond that a body at once, as before): a falling man costs a rotated drawing,
   about 0.045 ms a frame in software (a 178-man battle close up has 2 to 4 falling at a time, 10 at most); nothing with less motion asked
   for (prefers-reduced-motion). Cosmetic only: Math.random is free
   to use here, nothing goes back into the simulation. */
import { K } from '../core/constants';
import { reduceMotion } from '../client';
import { hiresSprite, hiresPart, hiresKey, horseHires, hiX, HCW, HCH, HI_TOP, HI_SEAT, HI_OY } from './hires';
import { personSprite, eliteSprite, horseSprite, BODY_X, FEET_Y, HORSE_BACK } from './people';
import { addCorpse, landDust, PJ_STONE, PJ_JAVELIN, PJ_BOLT, type Laid } from './effects';
import { throwDrops, dropsSeen } from './blood';
import { C_MISSILE, C_NONE, CUT, SPUN, CLUTCH, PLANK, BLOWN, SPIN, HEAD, LAUNCH, STAND, SLUMP, hurtOf, pickDeath, pruneHurts, clearHurts } from './deathcause';

/* ---------- the dying ---------- */
const DUR=[850, 900, 1060, 680, 420, 840, 880, 680, 1580, 980];
const MAX=16, Q=Math.PI/2, DROP=2;   // DROP: how far a kneeling man sinks (render pixels: the legs below his knees)
interface Dying {
  id: number; o: number; kind: number; look: number; tier: number; elite: number; wound: number; clean: boolean;
  bx: number; fy: number; left: boolean;   // where he stood (render pixels: his body's left column, his feet's row) and which way he faced
  t0: number; sp: number; anim: number; dur: number; s: number; dir: number; j: number; cue: number;
  proj: number; mounted: boolean; coat: string | undefined; z0: number;
  // a head in flight (HEAD): speeds (render pixels a second), spin, and the times of its flight, bounce and roll (seconds)
  hvx: number; hvz: number; hw: number; hh: number; t1: number; vz2: number; t2: number; t3: number; vr: number; hend: number; hfix: number;
}
const live: Dying[]=[];
export function resetDeaths(){ live.length=0; clearHurts(); }
/** One death to play for every death from now on, whatever felled him (the preview; -1: as they come). */
let forced=-1;
export function forceDeath(anim: number){ forced=anim; }

export interface DeathIn { id: number; o: number; kind: number; look: number; tier: number; elite: number; clean: boolean; bx: number; fy: number; left: boolean; mounted: boolean; coat: string | undefined; hi: boolean }
/** A death to play, as render.ts found him (on screen, close up, on land). False if none is played (too many at once, or less motion asked
    for): the body is then laid at once, as before. */
export function startDeath(a: DeathIn): boolean {
  if (reduceMotion || live.length>=(frameMs>28 ? 6 : frameMs>20 ? 10 : MAX)) return false;   // (fewer at once on a machine already slow: each costs a rotated drawing a frame)
  const now=performance.now(), h=hurtOf(a.id);
  const cause=h ? h.cause : C_NONE;
  const t0=h && h.t>now ? Math.min(h.t,now+900) : now;   // (a missile still in the air: he stands until it lands)
  const s=h && h.dx>0.05 ? 1 : h && h.dx<-0.05 ? -1 : Math.random()<0.5 ? 1 : -1;   // which way the blow drives him
  const anim=forced>=0 ? forced : pickDeath(cause,a.mounted,a.clean);
  // which way he falls: from the blow (PLANK, BLOWN, SPUN, LAUNCH), toward the one who struck him (on his face), or either way
  const dir=anim===PLANK || anim===BLOWN || anim===SPUN || anim===LAUNCH ? s : anim===SPIN || anim===SLUMP ? (Math.random()<0.5 ? 1 : -1) : -s;
  const sp=0.9+Math.random()*0.22;
  const e: Dying={ id:a.id, o:a.o, kind:a.kind, look:a.look, tier:a.tier, elite:a.elite, wound:a.clean ? 0 : a.kind===1 ? 2 : 1, clean:a.clean,
    bx:a.bx, fy:a.fy, left:a.left, t0, sp, anim, dur:DUR[anim], s, dir, j:Math.random(), cue:0,
    proj:cause===C_MISSILE && h && h.proj!==PJ_STONE ? h.proj : -1, mounted:a.mounted, coat:a.coat, z0:a.mounted ? (a.hi ? HI_SEAT : HORSE_BACK) : 0,
    hvx:0, hvz:0, hw:0, hh:0, t1:0, vz2:0, t2:0, t3:0, vr:0, hend:0, hfix:0 };
  if (anim===HEAD){   // the head's flight, worked out once: up and away from the blow, a bounce, a roll to rest on a quarter turn
    const G=95;
    e.hvx=s*(10+Math.random()*9); e.hvz=22+Math.random()*16; e.hw=s*(9+Math.random()*8); e.hh=4.5+Math.random()*2;
    e.t1=(e.hvz+Math.sqrt(e.hvz*e.hvz+2*G*e.hh))/G;
    e.vz2=0.32*(G*e.t1-e.hvz); e.t2=2*e.vz2/G; e.t3=0.4; e.vr=0.45*e.hvx;
    const raw=e.hw*e.t1+0.5*e.hw*e.t2+(e.vr*e.t3/2)/1.5*Math.sign(e.hw);
    e.hfix=Math.round(raw/Q)*Q-raw;
    e.hend=e.t1+e.t2+e.t3;
    e.dur=Math.max(e.dur,e.hend*1000);
  }
  // (kept in order of the row he stood on: drawn among the living, those behind first)
  let i=live.length; live.push(e); while (i>0 && live[i-1].fy>e.fy){ live[i]=live[i-1]; i--; } live[i]=e;
  return true;
}

/* ---------- the poses ---------- */
interface Pose { ang: number; tx: number; ty: number; z: number; crop: boolean; frame: number; flip: boolean; legs: boolean; head: boolean; mid: number }
const PZ: Pose={ ang:0, tx:0, ty:0, z:0, crop:false, frame:0, flip:false, legs:false, head:false, mid:0 };
const cl=(v: number) => v<0 ? 0 : v>1 ? 1 : v;
const seg=(u: number, a: number, b: number) => cl((u-a)/(b-a));
const eO=(t: number) => 1-(1-t)*(1-t), eI=(t: number) => t*t, eI3=(t: number) => t*t*t;
const lerp=(a: number, b: number, t: number) => a+(b-a)*t;
const bump=(t: number) => Math.sin(Math.PI*cl(t));
/** The pose of e at u ms of its own time (u>=0): the figure turned by ang (clockwise: the head toward +x) about its pivot (the ground under
    his middle, a pixel up), moved by (tx, ty) and lifted by z; cropped at the knees (kneeling); frame 0 stand, 1 step, 2 strike, 3 wind-up;
    facing the other way (flip); headless (head). */
function pose(e: Dying, u: number, p: Pose){
  p.ang=0; p.tx=0; p.ty=0; p.z=0; p.crop=false; p.frame=0; p.flip=false; p.legs=false; p.head=false; p.mid=0;
  const s=e.s, dir=e.dir, j=e.j, soldier=e.kind===1;
  switch (e.anim){
    case CUT: {
      const a1=0.2+0.08*j;
      if (u<110){ const r=eO(seg(u,0,110)); p.tx=s*1.6*r; p.ang=s*a1*r; }
      else if (u<380){ const r=seg(u,110,380); p.tx=s*(1.6+1.0*eO(r)); p.ang=s*(a1-(a1+0.12)*r); p.frame=u>170 && u<300 ? 1 : 0; }
      else if (u<500){ p.tx=s*2.6; p.ang=-s*(0.12+0.1*seg(u,380,470)); p.crop=u>=415; }
      else if (u<760){ p.tx=s*2.6; p.crop=true; p.ang=lerp(-s*0.22,dir*Q,eI(seg(u,500,760))); }
      else { const r=seg(u,760,850); p.tx=s*2.6; p.legs=true; p.ang=dir*(Q-0.12*bump(r)); p.z=0.7*bump(r); }
      break;
    }
    case SPUN: {
      p.flip=true;
      if (u<220){ const r=seg(u,0,220); p.flip=u<210 ? (((u/70)|0)&1)===1 : true; p.tx=s*2*eO(r); p.ang=s*0.12*bump(r); }
      else if (u<560){ const r=seg(u,220,560); p.tx=s*(2+2.2*eO(r)); p.frame=(((u-220)/85)|0)&1; p.ang=s*(0.06+0.14*r); }
      else if (u<820){ const r=seg(u,560,820); p.tx=s*(4.2+0.6*r); p.ang=lerp(s*0.2,dir*Q,eI(r)); }
      else { const r=seg(u,820,900); p.tx=s*4.8; p.ang=dir*(Q-0.1*bump(r)); p.z=0.5*bump(r); }
      break;
    }
    case CLUTCH: {
      if (u<90){ const r=eO(seg(u,0,90)); p.tx=s*r; p.ang=s*0.16*r; }
      else if (u<480){ const r=seg(u,90,480); p.tx=s*(1+0.6*eO(seg(u,200,330))); p.ang=s*0.16*(1-r)+0.07*Math.sin(r*Math.PI*2)*(1-r*0.5); p.frame=u>200 && u<330 ? 1 : 0; }
      else if (u<700){ p.tx=s*1.6; p.crop=u>=520; p.ang=-s*(0.12*seg(u,480,600)+0.06*seg(u,600,700)); }
      else if (u<980){ p.tx=s*1.6; p.crop=true; p.ang=lerp(-s*0.18,dir*Q,eI3(seg(u,700,980))); }
      else { const r=seg(u,980,1060); p.tx=s*1.6; p.legs=true; p.ang=dir*(Q-0.1*bump(r)); p.z=0.5*bump(r); }
      break;
    }
    case PLANK: {
      if (u<80){ const r=eO(seg(u,0,80)); p.tx=s*1.4*r; p.ang=s*0.2*r; p.frame=soldier ? 2 : 0; }
      else if (u<200){ p.tx=s*1.4; p.ang=s*(0.2+0.1*seg(u,80,200)); p.frame=soldier ? 2 : 0; }
      else if (u<560){ const r=seg(u,200,560); p.tx=s*(1.4+0.6*r); p.ang=lerp(s*0.3,dir*Q,eI(r)); p.frame=u<380 && soldier ? 2 : 0; }
      else { const r=seg(u,560,680); p.tx=s*2; p.ang=dir*(Q-0.2*bump(r)*(1-r*0.3)); p.z=bump(r); }
      break;
    }
    case BLOWN: {
      if (u<60){ const r=seg(u,0,60); p.tx=s*1.2*eO(r); p.z=1.2*eO(r); p.ang=s*0.35*r; p.frame=soldier ? 2 : 0; }
      else if (u<300){ const r=seg(u,60,300); p.tx=s*(1.2+2.8*eO(r)); p.z=1.2*(1-r)+1.4*bump(r); p.ang=lerp(s*0.35,dir*Q,eO(r)); p.frame=r<0.5 && soldier ? 2 : 0; }
      else { const r=seg(u,300,420); p.tx=s*(4+0.8*eO(r)); p.z=0.5*bump(seg(u,300,380)); p.ang=dir*(Q-0.08*bump(r)); }
      break;
    }
    case SPIN: {
      if (u<240){ const r=seg(u,0,240); p.flip=(((u/60)|0)&1)===1; p.tx=s*eO(r); p.ang=0.06*Math.sin(r*Math.PI*3); }
      else if (u<520){ p.tx=s; p.crop=u>=300; p.ang=dir*0.1*seg(u,240,340); }
      else if (u<760){ p.tx=s; p.crop=true; p.ang=lerp(dir*0.1,dir*Q,eI(seg(u,520,760))); }
      else { const r=seg(u,760,840); p.tx=s; p.legs=true; p.ang=dir*(Q-0.1*bump(r)); p.z=0.4*bump(r); }
      break;
    }
    case HEAD: {
      p.head=true;
      if (u<420){ p.tx=s*0.4*eO(seg(u,0,80)); p.ang=s*0.06*Math.sin(seg(u,0,420)*Math.PI*2)+s*0.04*eO(seg(u,0,80)); }
      else if (u<540){ p.tx=s*0.4; p.crop=u>=460; p.ang=dir*0.1*seg(u,420,520); }
      else if (u<800){ p.tx=s*0.4; p.crop=true; p.ang=lerp(dir*0.1,dir*Q,eI(seg(u,540,800))); }
      else { const r=seg(u,800,880); p.tx=s*0.4; p.legs=true; p.ang=dir*(Q-0.1*bump(r)); p.z=0.5*bump(r); }
      break;
    }
    case LAUNCH: {
      const D=7+3*j, H=5+2*((j*7)%1), T=520;
      if (u<T){ const r=seg(u,0,T), rr=r*(1.15-0.15*r); p.tx=s*D*r; p.z=H*4*r*(1-r); p.ang=s*(2*Math.PI+Q)*rr; p.frame=soldier ? 2 : 0; p.mid=1; }
      else if (u<T+90){ const r=seg(u,T,T+90); p.tx=s*(D+r); p.z=1.3*bump(r); p.ang=s*(Q+0.3*bump(r)); p.mid=1-0.6*r; }
      else { const r=seg(u,T+90,T+160); p.tx=s*(D+1+0.4*r); p.z=0.4*bump(r); p.ang=s*(Q+0.08*bump(r)); p.mid=0.4*(1-r); }
      break;
    }
    case STAND: {
      if (u<120){ const r=eO(seg(u,0,120)); p.tx=s*1.2*r; p.ang=s*0.2*r; }
      else if (u<560){ const r=seg(u,120,560); p.tx=s*(1.2+2*r); p.frame=(((u-120)/110)|0)&1; p.ang=s*0.2*(1-r)+s*0.12*Math.sin(r*Math.PI*3); }
      else if (u<700){ p.tx=s*3.2; p.crop=u>=600; p.ang=-s*0.05*seg(u,560,660); }
      else if (u<1150){ const r=eO(seg(u,700,800)); p.tx=s*3.2; p.crop=true; p.z=0.7*r; p.ang=lerp(-s*0.05,s*0.2,r)+0.025*Math.sin(u/35); }   // (up on his knees, leaning back, his weapon held high, trembling)
      else if (u<1250){ const r=eO(seg(u,1150,1250)); p.tx=s*3.2; p.crop=true; p.z=0.7*(1-r); p.ang=lerp(s*0.2,-s*0.15,r); }
      else if (u<1500){ p.tx=s*3.2; p.crop=true; p.ang=lerp(-s*0.15,dir*Q,eI(seg(u,1250,1500))); }
      else { const r=seg(u,1500,1580); p.tx=s*3.2; p.legs=true; p.ang=dir*(Q-0.1*bump(r)); p.z=0.5*bump(r); }
      break;
    }
    default: {   // SLUMP
      if (u<420){ const r=seg(u,0,420); p.ang=0.08*Math.sin(r*Math.PI*2)*(1-r*0.5); }
      else if (u<540){ p.crop=u>=460; p.ang=dir*0.08*seg(u,420,520); }
      else if (u<920){ p.crop=true; p.ang=lerp(dir*0.08,dir*Q,eI3(seg(u,540,920))); }
      else { p.legs=true; p.ang=dir*(Q-0.06*bump(seg(u,920,980))); }
    }
  }
  if (e.mounted){ const f=seg(u,0,240); p.z+=e.z0*(1-eI(f)); if (u<240) p.crop=false; }   // (from the saddle to the ground)
  if (p.legs && !p.crop){ p.tx-=DROP*Math.sin(p.ang); p.ty+=DROP*Math.cos(p.ang); }   // (up from his knees: his legs out behind him)
  if (p.mid){ const c=Math.cos(p.ang), sn=Math.sin(p.ang), m=-2.5*p.mid; p.tx+=m*sn; p.ty+=m-(m*c); }   // (turning about his middle, not his feet)
}
/** Where e's figure turns: the ground under the middle of his body, a pixel up (render pixels). */
const pivX=(e: Dying) => e.bx+2, pivY=(e: Dying) => e.fy-1;
/** (x, y) of e's figure as it stood (render pixels; as if kneeling if crop) moved by pose p: into OUT. */
const OUT=new Float64Array(2);
function place(e: Dying, p: Pose, x: number, y: number){
  const px=pivX(e), py=pivY(e), c=Math.cos(p.ang), sn=Math.sin(p.ang), dx=x-px, dy=y+(p.crop ? DROP : 0)-py;
  OUT[0]=px+dx*c-dy*sn+p.tx; OUT[1]=py+dx*sn+dy*c+p.ty-p.z;
}

/* ---------- the figures: as drawn for the living (hires.ts close up, people.ts further out), their parts, and turned copies ---------- */
interface Fig { img: HTMLCanvasElement; ix: number; top: number; dw: number; dh: number; k: number; knee: number }
const FG: Fig={ img:undefined as unknown as HTMLCanvasElement, ix:0, top:0, dw:0, dh:0, k:1, knee:0 };
const LOW_NECK=7;   // (the 4×8 figure's first row below the head)
const lowCut=new WeakMap<HTMLCanvasElement, HTMLCanvasElement[]>();
/** A 4×8 figure split at the neck: 1 all but the head (a drop of blood at the neck), 2 the head. */
function lowPart(src: HTMLCanvasElement, part: 1 | 2){
  let a=lowCut.get(src); if (!a){ a=[]; lowCut.set(src,a); }
  let c=a[part]; if (c) return c;
  c=document.createElement('canvas'); c.width=src.width; c.height=src.height;
  const x=c.getContext('2d')!;
  if (part===1){ x.drawImage(src,0,LOW_NECK,src.width,src.height-LOW_NECK,0,LOW_NECK,src.width,src.height-LOW_NECK); x.fillStyle='#9a1a14'; x.fillRect(BODY_X+1,LOW_NECK,2,1); }
  else { x.drawImage(src,0,0,src.width,LOW_NECK,0,0,src.width,LOW_NECK); x.fillStyle='#9a1a14'; x.fillRect(BODY_X+1,LOW_NECK-1,2,1); }
  a[part]=c; return c;
}
/** e's figure (frame, facing, part: 0 whole, 1 headless, 2 the head), close up (hi) or not: into FG. */
function fig(e: { o: number; kind: number; look: number; tier: number; elite: number; wound: number; bx: number; fy: number }, frame: number, left: boolean, hi: boolean, part: 0 | 1 | 2): Fig {
  if (e.kind!==1 && frame>=2) frame=0;   // (only soldiers strike)
  if (hi){
    const key=hiresKey(e.kind,e.elite,e.tier);
    const img=part ? hiresPart(e.o,key,e.look,frame,left,e.wound,part) : hiresSprite(e.o,key,e.look,frame,left,e.wound,false);
    if (img){ FG.img=img; FG.ix=hiX(e.bx,left); FG.top=e.fy-FEET_Y-HI_TOP; FG.dw=HCW/2; FG.dh=HCH/2; FG.k=0.5; FG.knee=HI_OY+12; return FG; }
  }
  const f4=frame===3 ? 2 : frame;   // (the 4×8 figures have no wind-up)
  const sp=e.kind===1 && e.elite ? eliteSprite(e.o,e.elite,e.look,f4,left,e.wound) : personSprite(e.o,e.kind,e.look,f4,left,e.wound,e.tier);
  FG.img=part ? lowPart(sp,part) : sp; FG.ix=left ? e.bx-(sp.width-BODY_X-4) : e.bx-BODY_X; FG.top=e.fy-FEET_Y; FG.dw=sp.width; FG.dh=sp.height; FG.k=1; FG.knee=FEET_Y-1;
  return FG;
}
const rotC=new WeakMap<HTMLCanvasElement, HTMLCanvasElement[]>();
/** src turned q quarter turns clockwise (1, 2, 3). */
function turned(src: HTMLCanvasElement, q: number){
  let a=rotC.get(src); if (!a){ a=[]; rotC.set(src,a); }
  let c=a[q]; if (c) return c;
  const w=src.width, h=src.height; c=document.createElement('canvas');
  if (q===2){ c.width=w; c.height=h; } else { c.width=h; c.height=w; }
  const x=c.getContext('2d')!;
  if (q===1){ x.translate(h,0); x.rotate(Q); } else if (q===2){ x.translate(w,h); x.rotate(Math.PI); } else { x.translate(0,w); x.rotate(-Q); }
  x.drawImage(src,0,0); a[q]=c; return c;
}
/** The image rect (ix, top, dw, dh) turned q quarter turns clockwise about (px, py) and moved by (tx, ty): its new rect, into PL. */
const PL=new Float64Array(4);
function placeQ(q: number, ix: number, top: number, dw: number, dh: number, px: number, py: number, tx: number, ty: number){
  if (q===1){ PL[0]=px-(top+dh-py)+tx; PL[1]=py+(ix-px)+ty; PL[2]=dh; PL[3]=dw; }
  else if (q===2){ PL[0]=2*px-(ix+dw)+tx; PL[1]=2*py-(top+dh)+ty; PL[2]=dw; PL[3]=dh; }
  else if (q===3){ PL[0]=px+(top-py)+tx; PL[1]=py-(ix+dw-px)+ty; PL[2]=dh; PL[3]=dw; }
  else { PL[0]=ix+tx; PL[1]=top+ty; PL[2]=dw; PL[3]=dh; }
}

/* ---------- drawing ---------- */
const HORSE_V=30;   // (a bolting horse, render pixels a second)
const SHAFT=['#6b4a2a','#6b4a2a','#6b4a2a','#8a6a40','#4a4f55'];   // by PJ_*: an arrow's shaft, (a bullet's: none), (a stone's: none), a javelin's, a bolt's
const shaftLen=(proj: number) => proj===PJ_JAVELIN ? 5.5 : proj===PJ_BOLT ? 2.4 : 3.2;
/** The missile standing out of e (its shaft from where it went in, back toward whoever loosed it): ends into SH (render pixels). */
const SH=new Float64Array(4);
function shaft(e: Dying, p: Pose){
  const side=-e.s, L=shaftLen(e.proj), x0=e.bx+2+side*1.2, y0=e.fy-3.8;
  place(e,p,x0,y0); SH[0]=OUT[0]; SH[1]=OUT[1];
  place(e,p,x0+side*0.78*L,y0-0.62*L); SH[2]=OUT[0]; SH[3]=OUT[1];
}
function drawShaft(ctx: CanvasRenderingContext2D, proj: number, x0: number, y0: number, x1: number, y1: number, hi: boolean){
  ctx.lineWidth=hi ? 0.5 : 1; ctx.strokeStyle=SHAFT[proj] ?? SHAFT[0];
  ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.stroke();
  if (proj!==PJ_JAVELIN){ ctx.strokeStyle='#e8e0c8'; ctx.beginPath(); ctx.moveTo(x0+(x1-x0)*0.72,y0+(y1-y0)*0.72); ctx.lineTo(x1,y1); ctx.stroke(); }   // (the fletching)
}
/** The head of a beheading at t seconds of e's time: its centre's offset from where it sat, and its turn, into HD. */
const HD=new Float64Array(3);
function headAt(e: Dying, t: number){
  const G=95;
  if (t<e.t1){ HD[0]=e.hvx*t; HD[1]=-(e.hvz*t-G*t*t/2); HD[2]=e.hw*t; }
  else if (t<e.t1+e.t2){ const b=t-e.t1; HD[0]=e.hvx*e.t1+0.6*e.hvx*b; HD[1]=e.hh-(e.vz2*b-G*b*b/2); HD[2]=e.hw*e.t1+0.5*e.hw*b; }
  else {
    const r=Math.min(t-e.t1-e.t2,e.t3), f=r/e.t3, d=e.vr*(r-r*r/(2*e.t3));
    HD[0]=e.hvx*e.t1+0.6*e.hvx*e.t2+d; HD[1]=e.hh; HD[2]=e.hw*e.t1+0.5*e.hw*e.t2+d/1.5*Math.sign(e.hw)+e.hfix*f;
  }
}
const headY=(e: { fy: number }) => e.fy-6;   // (where the head's middle sits on a standing figure)
function drawFigure(ctx: CanvasRenderingContext2D, e: Dying, p: Pose, f: Fig){
  const px=pivX(e), py=pivY(e), img=f.img, sh=p.crop ? f.knee : img.height;
  ctx.save();
  ctx.translate(px+p.tx,py+p.ty-p.z); if (p.ang) ctx.rotate(p.ang); ctx.translate(-px,-py);
  ctx.drawImage(img,0,0,img.width,sh,f.ix,f.top+(p.crop ? DROP : 0),f.dw,sh*f.k);
  ctx.restore();
}
function drawOne(ctx: CanvasRenderingContext2D, e: Dying, now: number, hi: boolean){
  const u=(now-e.t0)*e.sp;
  if (e.mounted && u<900){   // his horse, bolting from under him
    const hu=Math.max(0,u), hd=e.left ? -1 : 1, hx=e.bx+2+hd*HORSE_V*eI(Math.min(1,hu/900))*0.9, hf=((hu/70)|0)&1;
    ctx.globalAlpha=1-seg(hu,600,900);
    if (hi) ctx.drawImage(horseHires(e.o,hf,e.left,e.coat),hx-6,e.fy-8,12,9);
    else { const hs=horseSprite(e.o,hf,e.left,e.coat); ctx.drawImage(hs,hx-6,e.fy-hs.height+1); }
    ctx.globalAlpha=1;
  }
  if (u<0){   // the missile on its way: still on his feet
    const f=fig(e,0,e.left,hi,0); ctx.drawImage(f.img,f.ix,f.top-e.z0,f.dw,f.dh); return;
  }
  pose(e,u,PZ);
  drawFigure(ctx,e,PZ,fig(e,PZ.frame,PZ.flip ? !e.left : e.left,hi,PZ.head ? 1 : 0));
  if (e.proj>=0){ shaft(e,PZ); drawShaft(ctx,e.proj,SH[0],SH[1],SH[2],SH[3],hi); }
  if (PZ.head){
    const h=fig(e,0,e.left,hi,2), t=Math.min(u/1000,e.hend); headAt(e,t);
    const hx=e.bx+2, hy=headY(e);
    ctx.save(); ctx.translate(hx+HD[0],hy+HD[1]); ctx.rotate(HD[2]); ctx.translate(-hx,-hy);
    ctx.drawImage(h.img,h.ix,h.top,h.dw,h.dh); ctx.restore();
  }
}
/** The dying drawn among the living, row by row (render.ts: drawPeople): begin, then drawTo(y) before each living man whose feet are at
    row y, and drawTo(Infinity) at the end. */
let next=0, nextY=Infinity, vX0=0, vY0=0, vX1=0, vY1=0, dNow=0, dHi=false;
export const dyingRow = () => nextY;
export function beginDeaths(now: number, hi: boolean, vx0: number, vy0: number, vx1: number, vy1: number){
  next=0; nextY=live.length ? live[0].fy : Infinity; dNow=now; dHi=hi; vX0=vx0-24; vY0=vy0-24; vX1=vx1+24; vY1=vy1+24;
}
export function drawDeathsTo(ctx: CanvasRenderingContext2D, y: number){
  while (next<live.length && live[next].fy<=y){
    const e=live[next++];
    if (e.bx>=vX0 && e.bx<=vX1 && e.fy>=vY0 && e.fy<=vY1) drawOne(ctx,e,dNow,dHi);
  }
  nextY=next<live.length ? live[next].fy : Infinity;
}

/* ---------- each frame: dust and blood on cue, and the finished laid down ---------- */
function once(e: Dying, i: number, at: number, u: number){ if (u<at || (e.cue&(1<<i))) return false; e.cue|=1<<i; return true; }
function dust(e: Dying, n: number){ landDust(pivX(e)+PZ.tx+e.dir*2.5,e.fy+PZ.ty+0.5,n); }
function cues(e: Dying, u: number){
  const seen=dropsSeen(e.bx,e.fy);
  pose(e,u,PZ);
  const chestY=e.fy-3.5, gx=pivX(e)+PZ.tx, gy=e.fy+PZ.ty+0.5, back=e.s>0 ? 0 : Math.PI;
  switch (e.anim){
    case CUT: if (once(e,0,760,u)) dust(e,6); break;
    case SPUN: if (once(e,0,0,u) && seen) throwDrops(gx,gy,gy-chestY,6,back,2.2,8,22,6,14); if (once(e,1,820,u)) dust(e,6); break;
    case CLUTCH: if (once(e,0,980,u)) dust(e,5); break;
    case PLANK: if (once(e,0,560,u)) dust(e,7); break;
    case BLOWN: if (once(e,0,0,u) && seen) throwDrops(gx,gy,gy-chestY,11,back,0.8,16,38,4,14); if (once(e,1,300,u)) dust(e,8); break;
    case SPIN: if (once(e,0,0,u) && seen){ throwDrops(gx,gy,gy-chestY,4,back+Q,1.6,6,18,6,14); throwDrops(gx,gy,gy-chestY,3,back-Q,1.6,6,18,6,14); } if (once(e,1,760,u)) dust(e,5); break;
    case HEAD: {
      for (let i=0;i<7;i++) if (once(e,i,i*70,u) && seen && !PZ.crop){   // the neck, spurting with each beat of his heart
        place(e,PZ,e.bx+2,e.fy-5.5); throwDrops(OUT[0],gy,gy-OUT[1],7-i,Math.random()*Math.PI*2,Math.PI*2,1,8+i,24+14*(1-i/7),40-i*2);
      }
      if (once(e,7,800,u)) dust(e,6);
      if (once(e,8,e.t1*1000,u)){ headAt(e,e.t1); landDust(e.bx+2+HD[0],headY(e)+HD[1]+1.5,3); if (seen) throwDrops(e.bx+2+HD[0],headY(e)+HD[1]+1.5,0.5,3,0,Math.PI*2,3,9,4,9); }
      break;
    }
    case LAUNCH:
      if (once(e,0,520,u)){ dust(e,9); if (seen) throwDrops(gx,gy,1,5,back,2,6,16,6,12); }
      if (once(e,1,610,u)) dust(e,4);
      break;
    case STAND: if (once(e,0,1500,u)) dust(e,6); break;
    default: if (once(e,0,920,u)) dust(e,3);
  }
}
/** Steps every death (render.ts calls it each frame, drawn or not): its cues, and the finished laid on the ground as bodies. */
let lastStep=0, frameMs=16.7;   // (the frames' pace, smoothed: how many may fall at once)
export function stepDeaths(now: number){
  const d=now-lastStep; lastStep=now; if (d>0 && d<250) frameMs+=(d-frameMs)*0.05;
  pruneHurts(now);
  for (let i=0;i<live.length;i++){
    const e=live[i], u=(now-e.t0)*e.sp;
    if (u<0) continue;
    if (u<e.dur){ cues(e,u); continue; }
    cues(e,e.dur); lay(e);
    live.splice(i,1); i--;
  }
}
/** e, finished, laid on the ground as a body: his last pose (a quarter turn exactly), the missile in him, his head where it rolled. */
function lay(e: Dying){
  pose(e,e.dur,PZ); PZ.ang=e.dir*Q; PZ.z=0; PZ.crop=false;
  const d: Laid={ left:PZ.flip ? !e.left : e.left, frame:PZ.frame, headless:e.anim===HEAD, wound:e.wound, bx:e.bx, fy:e.fy, px:pivX(e), py:pivY(e), dir:e.dir, tx:PZ.tx, ty:PZ.ty,
    hx:0, hy:0, hq:-1, proj:e.proj, ax0:0, ay0:0, ax1:0, ay1:0 };
  if (e.proj>=0){ shaft(e,PZ); d.ax0=SH[0]; d.ay0=SH[1]; d.ax1=SH[2]; d.ay1=SH[3]; }
  if (e.anim===HEAD){ headAt(e,e.hend); d.hx=e.bx+2+HD[0]; d.hy=headY(e)+HD[1]; d.hq=(((Math.round(HD[2]/Q)%4)+4)%4); }
  const poolX=d.px+d.tx+e.dir*2.5, poolY=d.py+d.ty+1;
  addCorpse(poolX/K,(poolY-1)/K,e.o,e.id,e.kind,e.tier,e.clean,e.elite,d);
}
const LO={ o:0, kind:0, look:0, tier:0, elite:0, wound:0, bx:0, fy:0 };   // (one reused: nothing made for each body each frame)
/** A body laid by lay() (render.ts: drawFallen, its pool drawn): the figure turned, the head apart, the shaft. */
export function drawLaid(ctx: CanvasRenderingContext2D, c: { o: number; kind: number; look: number; tier: number; elite: number; laid?: Laid }, hi: boolean){
  const d=c.laid!, q=d.dir>0 ? 1 : 3, o=LO;
  o.o=c.o; o.kind=c.kind; o.look=c.look; o.tier=c.tier; o.elite=c.elite; o.wound=d.wound; o.bx=d.bx; o.fy=d.fy;
  const f=fig(o,d.frame,d.left,hi,d.headless ? 1 : 0);
  placeQ(q,f.ix,f.top,f.dw,f.dh,d.px,d.py,d.tx,d.ty);
  ctx.drawImage(turned(f.img,q),PL[0],PL[1],PL[2],PL[3]);
  if (d.hq>=0){
    const h=fig(o,0,d.left,hi,2), hx=d.bx+2, hy=headY(d);
    if (d.hq===0) ctx.drawImage(h.img,h.ix+d.hx-hx,h.top+d.hy-hy,h.dw,h.dh);
    else { placeQ(d.hq,h.ix,h.top,h.dw,h.dh,hx,hy,d.hx-hx,d.hy-hy); ctx.drawImage(turned(h.img,d.hq),PL[0],PL[1],PL[2],PL[3]); }
  }
  if (d.proj>=0) drawShaft(ctx,d.proj,d.ax0,d.ay0,d.ax1,d.ay1,hi);
}
/** How many are falling now (for tests and the benchmark). */
export const dyingCount = () => live.length;
