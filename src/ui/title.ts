/* ---------- the title screen: ten scenes from the game, one every 10 seconds ----------
   Two layers cross-fade, the pictures standing still; a warm glow rises from below with embers drifting up through it (since v137).
   It only runs while the title screen is up. Since v180 the scenes are files of their own (cached for good), not written into the game's
   script: the first is fetched at once, each shown once it has loaded, and the next fetched while one is up. */
import { client, reduceMotion } from '../client';
import w01 from '../assets/wall/01.webp';
import w02 from '../assets/wall/02.webp';
import w03 from '../assets/wall/03.webp';
import w04 from '../assets/wall/04.webp';
import w05 from '../assets/wall/05.webp';
import w06 from '../assets/wall/06.webp';
import w07 from '../assets/wall/07.webp';
import w08 from '../assets/wall/08.webp';
import w09 from '../assets/wall/09.webp';
import w10 from '../assets/wall/10.webp';
import { $, hide } from './dom';

/** The scenes, in the order shown. */
export const WALLPAPERS = [w01, w02, w03, w04, w05, w06, w07, w08, w09, w10];
export const WALL_EVERY = 10000;   // milliseconds each scene stays

/** Embers rising over the scenes: a few dozen sparks, drifting and flickering out (none with reduced motion). */
function embers(c: HTMLCanvasElement){
  const g=c.getContext('2d')!; type P={ x: number; y: number; vx: number; vy: number; life: number; max: number; s: number };
  const ps: P[]=[]; let last=performance.now();
  const spawn=(w: number, h: number, any=false): P => ({ x:Math.random()*w, y:any ? Math.random()*h : h+10, vx:(Math.random()-0.5)*14, vy:-(18+Math.random()*42), life:0, max:5+Math.random()*7, s:1+Math.random()*2.2 });
  const frame=(now: number) => {
    requestAnimationFrame(frame);
    if (client.state!=='intro' || reduceMotion) { if (c.width) { c.width=0; ps.length=0; } return; }
    const dpr=Math.min(2,devicePixelRatio||1), w=c.clientWidth, h=c.clientHeight;
    if (c.width!==Math.round(w*dpr)){ c.width=Math.round(w*dpr); c.height=Math.round(h*dpr); }
    const dt=Math.min(0.05,(now-last)/1000); last=now;
    const want=Math.round(Math.min(90,w*h/22000));
    while (ps.length<want) ps.push(spawn(w,h,ps.length<want/2));
    g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,w,h); g.globalCompositeOperation='lighter';
    for (let i=ps.length-1;i>=0;i--){
      const p=ps[i]; p.life+=dt; p.x+=(p.vx+Math.sin(now/700+i)*8)*dt; p.y+=p.vy*dt;
      if (p.life>=p.max || p.y<-20){ ps[i]=spawn(w,h); continue; }
      const f=p.life/p.max, a=(f<0.15 ? f/0.15 : 1-(f-0.15)/0.85)*(0.55+0.45*Math.sin(now/90+i*3));
      g.fillStyle=`rgba(255,${150+Math.round(80*(1-f))},${60*(1-f)|0},${Math.max(0,a)*0.85})`;
      g.fillRect(p.x,p.y,p.s,p.s);
      g.fillStyle=`rgba(255,120,40,${Math.max(0,a)*0.12})`; g.fillRect(p.x-p.s*1.5,p.y-p.s*1.5,p.s*4,p.s*4);   // its glow
    }
    g.globalCompositeOperation='source-over';
  };
  requestAnimationFrame(frame);
}

/** Scene i fetched (once): resolves when it has loaded, or failed (then it is shown all the same, as before). */
const loads=new Map<number, Promise<void>>();
const fetchScene=(i: number) => {
  let p=loads.get(i);
  if (!p){ p=new Promise<void>(ok => { const im=new Image(); im.onload=im.onerror=() => ok(); im.src=WALLPAPERS[i]; }); loads.set(i,p); }
  return p;
};
export function setupTitle(){
  const wall=$('wall'), layers=[...wall.querySelectorAll<HTMLElement>('.wp')];
  let shown=-1, front=0, at=0, waiting=false;
  void fetchScene(0);
  const show=(i: number) => {
    waiting=true;
    void fetchScene(i).then(() => {
      waiting=false;
      const next=layers[1-front], old=layers[front];
      next.style.backgroundImage=`url("${WALLPAPERS[i]}")`;
      next.classList.add('on'); old.classList.remove('on');
      front=1-front; shown=i; at=performance.now();
      void fetchScene((i+1)%WALLPAPERS.length);   // (the next, ahead of its turn)
    });
  };
  embers($('embers') as HTMLCanvasElement);
  setInterval(() => {
    const up=client.state==='intro';
    hide(wall,!up);
    if (!up) return;
    if (waiting) return;
    if (shown<0) show(0);
    else if (performance.now()-at>=WALL_EVERY-50) show((shown+1)%WALLPAPERS.length);
  },250);
}
