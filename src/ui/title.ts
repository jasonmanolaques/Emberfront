/* ---------- the title screen: ten cinematic scenes from the game, one every 10 seconds (since v136) ----------
   Two layers cross-fade, each scene drifting slowly in its own direction; a caption names it, ten bars along the bottom show
   the slideshow's progress (click one to jump to it), and embers rise over it all. It only runs while the title screen is up. */
import { client, reduceMotion } from '../client';
import w01 from '../assets/wall/01.webp?inline';
import w02 from '../assets/wall/02.webp?inline';
import w03 from '../assets/wall/03.webp?inline';
import w04 from '../assets/wall/04.webp?inline';
import w05 from '../assets/wall/05.webp?inline';
import w06 from '../assets/wall/06.webp?inline';
import w07 from '../assets/wall/07.webp?inline';
import w08 from '../assets/wall/08.webp?inline';
import w09 from '../assets/wall/09.webp?inline';
import w10 from '../assets/wall/10.webp?inline';
import { $ } from './dom';

/** The scenes: the picture, its title and a line under it. */
export const WALLPAPERS: { src: string; title: string; line: string }[] = [
  { src:w01, title:'Steel at the Border',  line:'Winged Hussars crash into the Kingdom of France.' },
  { src:w06, title:'Sixty-Four Crowns',    line:'One continent. Sixty-four kingdoms. Only one will rule it.' },
  { src:w02, title:'War in the Pines',     line:'Armies grind through the frozen forests of the north.' },
  { src:w08, title:'A Capital Rises',      line:'Farms, workshops and homes grow into a city worth defending.' },
  { src:w04, title:'The Professionals',    line:'Hold the key provinces and raise the legendary units of Europe.' },
  { src:w03, title:'Across the Strait',    line:'Carry your armies over the sea to unclaimed shores.' },
  { src:w05, title:'Under the Walls',      line:'The castle burns as two armies meet at its gates.' },
  { src:w07, title:'The Great Powers',     line:'Borders shift with every war, every treaty, every betrayal.' },
  { src:w10, title:'March to War',         line:'Your banners advance. The frontier will not hold for long.' },
  { src:w09, title:'Hold the Coast',       line:'Every shore is a battlefront. Guard yours.' },
];
export const WALL_EVERY = 10000;   // milliseconds each scene stays
const MOVES = 4;                    // the drift directions the scenes take in turn (CSS: .m0 to .m3)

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

export function setupTitle(){
  const wall=$('wall'), layers=[...wall.querySelectorAll<HTMLElement>('.wp')];
  const cap=$('wallCap'), capN=$('wallN'), capT=$('wallT'), capL=$('wallL'), bars=$('wallBars');
  for (let i=0;i<WALLPAPERS.length;i++){
    const b=document.createElement('button'); b.type='button'; b.setAttribute('aria-label',`Scene ${i+1}: ${WALLPAPERS[i].title}`); b.append(document.createElement('i'));
    b.onclick=() => show(i); bars.append(b);
  }
  const roman=['I','II','III','IV','V','VI','VII','VIII','IX','X'];
  let shown=-1, front=0, at=0;
  const show=(i: number) => {
    const next=layers[1-front], old=layers[front], W=WALLPAPERS[i];
    next.style.backgroundImage=`url("${W.src}")`;
    next.className='wp m'+(i%MOVES); void next.offsetWidth; next.classList.add('on');   // (the drift starts over)
    old.classList.remove('on');
    front=1-front; shown=i; at=performance.now();
    cap.classList.remove('in'); void cap.offsetWidth;
    capN.textContent=`${roman[i] ?? i+1} / ${roman[WALLPAPERS.length-1] ?? WALLPAPERS.length}`; capT.textContent=W.title; capL.textContent=W.line;
    cap.classList.add('in');
    [...bars.children].forEach((b,k) => { b.classList.toggle('on',k===i); b.classList.toggle('done',k<i); });
  };
  embers($('embers') as HTMLCanvasElement);
  setInterval(() => {
    const up=client.state==='intro';
    wall.hidden=!up;
    if (!up) return;
    if (shown<0) show(0);
    else if (performance.now()-at>=WALL_EVERY-50) show((shown+1)%WALLPAPERS.length);
  },250);
}
