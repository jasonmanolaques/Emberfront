/* ---------- the performance overlay (?perf) and the benchmark (?bench), since v203 ----------
   Fetched only when the address asks for one of them (main.ts imports this file then): without, the game carries none of it, and a frame
   pays one test of a null.
   ?perf: a small box in a corner, live, once a second: the frames (how many a second, how long, the slowest), where their time goes (the
   simulation and a tick's own time, the drawing, the panels, the rest the browser's own work or idle), the game's clock against real
   time, the picture's resolution, online the turns waiting. For each view (the overview, the normal far picture, close up, the tactical
   view) the same since the last reset, copied as a short report with one click: what a player sends to tell how the game runs for him.
   ?bench: the same match on every machine (Europe from a fixed seed, every kingdom a bot's, the player's too), played fast to its world
   war, then each view measured for ten seconds as the game runs at its speed, and a sweep of the camera; the results in a card, to be
   copied. The match's fingerprint as the measuring begins shows two machines measured the same game. */
import { W } from '../sim/state';
import { client } from '../client';
import { cam, view, flyTo } from '../render/camera';
import { renderDpr } from '../render/quality';
import { DETAIL_CSS, FAR_CSS } from '../render/render';
import { RS, K, TICK, RW, RH } from '../core/constants';
import { TURN_MS, TICKS_PER_TURN, PROTOCOL } from '../net/protocol';
import { step, tickHook, startBench, MAPS } from '../game';
import { toggleBuildPanel } from './build';
import { behind } from './online';
import { stateHash } from '../sim/match';
import { A_BATTLE, A_HOME } from '../sim/war';
import { GD_WAR } from '../sim/grand';

export interface PerfHook {
  /** The benchmark's fast run to the world war is under way: main.ts calls ff() in a frame instead of the game's own ticks. */
  busy: boolean;
  /** The fast run's ticks for this frame (as many as fit in FF_MS); how many it ran. */
  ff(): number;
  /** A frame went by: its time since the last, and of it the simulation's, the drawing's, the panels' and the rest of the frame's code. */
  frame(frameMs: number, simMs: number, drawMs: number, restMs: number, ff: boolean): void;
}

/* ---------- counting ---------- */
const FB = 0.5, FN = 1000;   // frame times in half-millisecond steps, up to 500 ms
const TB = 0.1, TN = 1000;   // tick times in tenth-millisecond steps, up to 100 ms
class Stat {
  n=0; real=0; sim=0; draw=0; rest=0; max=0; o50=0; o100=0; ticks=0; due=0; qMax=0; dLo=9; dHi=0;
  tn=0; tms=0; tmax=0;
  readonly fr=new Uint32Array(FN+1); readonly tk=new Uint32Array(TN+1);
  reset(){
    this.n=this.real=this.sim=this.draw=this.rest=this.max=this.o50=this.o100=this.ticks=this.due=this.qMax=0; this.dLo=9; this.dHi=0;
    this.tn=this.tms=this.tmax=0; this.fr.fill(0); this.tk.fill(0);
  }
  frame(ms: number, sim: number, draw: number, rest: number, ticks: number, due: number, q: number, dpr: number){
    this.n++; this.real+=ms; this.sim+=sim; this.draw+=draw; this.rest+=rest; this.ticks+=ticks; this.due+=due;
    if (ms>this.max) this.max=ms;
    if (ms>50) this.o50++;
    if (ms>100) this.o100++;
    this.fr[Math.min(FN,(ms/FB)|0)]++;
    if (q>this.qMax) this.qMax=q;
    if (dpr<this.dLo) this.dLo=dpr;
    if (dpr>this.dHi) this.dHi=dpr;
  }
  tick(ms: number){ this.tn++; this.tms+=ms; if (ms>this.tmax) this.tmax=ms; this.tk[Math.min(TN,(ms/TB)|0)]++; }
}
/** The q-th share (0.5 the middle, 0.95 ...) of what histogram h counted (n in all), in its units (b a step). */
function pct(h: Uint32Array, n: number, q: number, b: number){
  if (!n) return 0;
  const k=Math.max(1,Math.ceil(n*q)); let s=0;
  for (let i=0;i<h.length;i++){ s+=h[i]; if (s>=k) return (i+0.5)*b; }
  return h.length*b;
}
interface Row { fps: number; p50: number; p95: number; p99: number; max: number; o50: number; o100: number; tick: number; tp95: number; tmax: number;
  simPct: number; draw: number; rest: number; browser: number; speed: number; qMax: number; dLo: number; dHi: number; secs: number }
function row(s: Stat): Row {
  const n=Math.max(1,s.n);
  return { fps:s.real ? s.n/(s.real/1000) : 0, p50:pct(s.fr,s.n,0.5,FB), p95:pct(s.fr,s.n,0.95,FB), p99:pct(s.fr,s.n,0.99,FB), max:s.max, o50:s.o50, o100:s.o100,
    tick:s.tn ? s.tms/s.tn : 0, tp95:pct(s.tk,s.tn,0.95,TB), tmax:s.tmax, simPct:s.real ? s.sim/s.real*100 : 0,
    draw:s.draw/n, rest:s.rest/n, browser:Math.max(0,(s.real-s.sim-s.draw-s.rest)/n), speed:s.due ? Math.min(100,s.ticks/s.due*100) : 0,
    qMax:s.qMax, dLo:s.dLo, dHi:s.dHi, secs:s.real/1000 };
}

const VIEWS = ['overview', 'normal', 'close-up', 'tactical'];
/** The view the screen shows now: the overview, the far picture (the normal view), close up, or the tactical view. */
function viewOf(){
  if (client.tactical) return 3;
  const css=cam.zoom*RS/cam.dpr;
  return css<FAR_CSS ? 0 : css<DETAIL_CSS ? 1 : 2;
}
const byView=VIEWS.map(() => new Stat()), all=new Stat(), live=new Stat();
let cur=0, counting=false, seenTick=-1, liveAt=0;
/** The game's ticks a frame of `ms` calls for at the game's speed (online the server's turns: 20 a second as alone). */
const dueIn = (ms: number) => ms/1000*(client.online ? 1000/TURN_MS*TICKS_PER_TURN : client.speed/TICK);

/* ---------- the box ---------- */
const CSS=`
#pf{position:fixed;left:8px;bottom:8px;z-index:60;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#e6eedc;
  background:rgba(10,18,26,.86);border:1px solid #34485c;border-radius:6px;padding:6px 8px;min-width:270px;pointer-events:auto}
#pf .t{white-space:pre}
#pf .h{display:flex;gap:6px;align-items:center;margin-bottom:3px;color:#ffd23f;font-weight:600;letter-spacing:.04em}
#pf .h span{flex:1}
#pf button,#pfCard button{font:inherit;color:#f1e7cc;background:#1c2a37;border:1px solid #5a7690;border-radius:4px;padding:1px 7px;cursor:pointer}
#pf button:hover,#pfCard button:hover{background:#2a3e52}
#pf.min{min-width:0;padding:2px}
#pf.min .t,#pf.min .h span,#pf.min .h .rp{display:none}
#pf.min .h{margin:0}
@media (max-width:700px){#pf{bottom:auto;top:42%;left:4px;font-size:9.5px;min-width:0;padding:4px 6px}}
#pfCard{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:61;width:min(860px,calc(100% - 20px));max-height:calc(100% - 20px);
  overflow:auto;background:rgba(15,24,34,.97);border:1px solid #5a7690;border-radius:8px;padding:12px 14px;color:#f1e7cc;
  font:13px/1.4 "Barlow Semi Condensed","Segoe UI",system-ui,sans-serif;box-shadow:0 8px 40px rgba(0,0,0,.6)}
#pfCard h3{margin:0 0 6px;font-size:17px;color:#ffd23f}
#pfCard p{margin:4px 0 8px;color:#a4b4c3}
#pfCard textarea{width:100%;height:240px;resize:vertical;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#e6eedc;
  background:#0a121a;border:1px solid #34485c;border-radius:4px;padding:6px;white-space:pre;overflow:auto}
#pfCard .b{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
#pfCard .bar{height:8px;background:#0a121a;border:1px solid #34485c;border-radius:4px;overflow:hidden;margin:8px 0}
#pfCard .bar i{display:block;height:100%;width:0;background:#ffd23f}
`;
let box: HTMLElement | null=null, boxText: HTMLElement | null=null;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, kids: (Node | string)[] = []){
  const e=document.createElement(tag); Object.assign(e,props); for (const k of kids) e.append(k); return e;
}
function button(label: string, onClick: () => void){ const b=el('button',{ type:'button', textContent:label }); b.addEventListener('click',onClick); return b; }
function makeBox(){
  const st=el('style',{ textContent:CSS }); document.head.append(st);
  boxText=el('div',{ className:'t', textContent:'waiting for a game…' });
  const min=button('–',() => { const m=box!.classList.toggle('min'); min.textContent=m ? 'PERF' : '–'; });   // (folded: this button alone)
  const rep=button('Report',() => showCard('Performance report','Copy this and send it. It counts every frame since the page opened or the last reset, for each view you played in.',report(),false));
  const res=button('Reset',() => { for (const s of byView) s.reset(); all.reset(); });
  rep.className=res.className='rp';
  box=el('div',{ id:'pf' },[el('div',{ className:'h' },[el('span',{ textContent:'PERF' }),rep,res,min]), boxText]);
  box.dataset.notr='';
  document.body.append(box);
}
const f1 = (v: number) => v.toFixed(1), f0 = (v: number) => v.toFixed(0);
const resText = () => `${renderDpr()}× ${view.width}×${view.height}`;
function liveText(){
  const r=row(live), q=client.online ? `\nonline: ${behind()} turns waiting (most ${r.qMax})` : '';
  return `${f0(r.fps)} fps · frame ${f1(r.p50)} ms (p95 ${f1(r.p95)}, max ${f1(r.max)})\n`
    + `sim ${r.tick.toFixed(2)} ms a tick (max ${f1(r.tmax)}) · ${f0(r.simPct)}% of the time\n`
    + `draw ${f1(r.draw)} · panels ${f1(r.rest)} · browser ${f1(r.browser)} ms\n`
    + `speed ${f0(r.speed)}% · res ${resText()} · ${VIEWS[cur]}${q}`;
}

/* ---------- the report ---------- */
const build = () => (document.querySelector('script[type="module"][src]') as HTMLScriptElement | null)?.src.match(/index-([\w-]+)\.js/)?.[1] ?? 'dev';
function browserName(ua: string){
  const m=(re: RegExp) => ua.match(re)?.[1];
  const b=m(/Edg\/(\d+)/) ? `Edge ${m(/Edg\/(\d+)/)}` : m(/OPR\/(\d+)/) ? `Opera ${m(/OPR\/(\d+)/)}` : m(/Firefox\/(\d+)/) ? `Firefox ${m(/Firefox\/(\d+)/)}`
    : m(/CriOS\/(\d+)/) ? `Chrome ${m(/CriOS\/(\d+)/)} (iOS)` : m(/Chrome\/(\d+)/) ? `Chrome ${m(/Chrome\/(\d+)/)}` : m(/Version\/([\d.]+).*Safari/) ? `Safari ${m(/Version\/([\d.]+).*Safari/)}` : 'a browser';
  const os=/iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'ChromeOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? (navigator.maxTouchPoints>1 ? 'iPad' : 'macOS') : /Linux/.test(ua) ? 'Linux' : '?';
  return `${b} on ${os}`;
}
/** The graphics chip the browser draws with, as WebGL names it (a software renderer, SwiftShader or llvmpipe, means none is in use). */
function gpuName(){
  try {
    const c=document.createElement('canvas'), g=c.getContext('webgl') as WebGLRenderingContext | null;
    if (!g) return 'none (WebGL off)';
    const e=g.getExtension('WEBGL_debug_renderer_info');
    const r=String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return r;
  } catch { return '?'; }
}
let hz=0, power='';
/** The screen's refresh, from the frames of the first second on the title (light frames, each as soon as the screen allows). */
function probeHz(done?: () => void){
  const t: number[]=[]; let last=0;
  const f=(now: number) => { if (last) t.push(now-last); last=now; if (t.length<40) requestAnimationFrame(f); else { t.sort((a,b) => a-b); hz=Math.round(1000/t[t.length>>2]); done?.(); } };
  requestAnimationFrame(f);
}
function device(){
  const n=navigator as Navigator & { deviceMemory?: number };
  const mem=(performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return `Device: ${browserName(n.userAgent)} · ${n.hardwareConcurrency ?? '?'} cores${n.deviceMemory ? ` · ${n.deviceMemory} GB` : ''} · screen ${screen.width}×${screen.height} at ${devicePixelRatio}× · window ${innerWidth}×${innerHeight} · ~${hz || '?'} Hz${power ? ` · ${power}` : ''}\n`
    + `Graphics: ${gpuName()}${mem ? ` · JS memory ${f0(mem.usedJSHeapSize/1048576)} MB` : ''}`;
}
function match(){
  if (client.state!=='play' && client.state!=='pick') return 'Match: none';
  let men=0, fights=0; for (let i=0;i<W.armies.length;i++){ const a=W.armies[i]; if (a.mode===A_BATTLE){ fights++; men+=a.men; } }
  let alive=0; for (let i=1;i<W.nations.length;i++) if (W.nations[i]?.alive) alive++;
  return `Match: ${client.online ? 'online' : client.tutorial ? 'tutorial' : 'solo'} · ${MAPS[client.mapIndex]?.name ?? W.map} · minute ${f1(W.tickN/1200)}${W.gd.phase>=GD_WAR ? ' · world war' : ''} · ${W.humans.length} people · ${W.armies.length} armies (${fights} fighting, ${men} men) · ${alive} kingdoms`;
}
const HEAD = 'view        secs  fps  frame ms p50/p95/max  >50ms  tick ms avg/p95/max  sim  draw panels browser  speed  res';
const pad = (s: string | number, w: number) => String(s).padStart(w);
function line(name: string, s: Stat, note=''){
  const r=row(s);
  return `${name.padEnd(10)}${pad(f0(r.secs),6)}${pad(f0(r.fps),5)}  ${pad(`${f1(r.p50)}/${f1(r.p95)}/${f0(r.max)}`,19)}  ${pad(r.o50,5)}  ${pad(`${r.tick.toFixed(2)}/${f1(r.tp95)}/${f1(r.tmax)}`,19)}`
    + `${pad(f0(r.simPct)+'%',5)}${pad(f1(r.draw),6)}${pad(f1(r.rest),7)}${pad(f1(r.browser),8)}${pad(f0(r.speed)+'%',7)}  ${r.dLo===r.dHi ? r.dLo : `${r.dLo}–${r.dHi}`}×`
    + `${client.online && r.qMax ? ` · ${r.qMax} turns waiting at most` : ''}${note ? ` · ${note}` : ''}`;
}
function report(){
  const rows=VIEWS.map((v,i) => byView[i].n>=30 ? line(v,byView[i]) : '').filter(Boolean);
  return `Ducat performance · build ${build()} · protocol ${PROTOCOL} · ${new Date().toISOString().slice(0,16).replace('T',' ')}\n${device()}\n${match()}\n`
    + `res now ${resText()}\n\n${HEAD}\n${rows.length ? rows.join('\n') : '(no frames of a game yet)'}${all.n>=30 ? `\n${line('all',all)}` : ''}\n\nUA: ${navigator.userAgent}`;
}

/* ---------- the card (a report, the benchmark's progress and results) ---------- */
let card: HTMLElement | null=null;
function closeCard(){ card?.remove(); card=null; }
function showCard(title: string, text: string, body: string, bench: boolean){
  closeCard();
  const ta=el('textarea',{ readOnly:true, value:body, spellcheck:false });
  const copy=button('Copy',() => {
    const ok=() => { copy.textContent='Copied'; setTimeout(() => { copy.textContent='Copy'; },1500); };
    ta.select();
    if (navigator.clipboard) navigator.clipboard.writeText(body).then(ok,() => { if (document.execCommand('copy')) ok(); });
    else if (document.execCommand('copy')) ok();
  });
  const btns: HTMLElement[]=[copy];
  if (bench){ btns.push(button('Run again',() => location.reload()), button('Back to the game',() => { location.search=''; })); }
  else btns.push(button('Close',closeCard));
  card=el('div',{ id:'pfCard' },[el('h3',{ textContent:title }),el('p',{ textContent:text }),ta,el('div',{ className:'b' },btns)]);
  card.dataset.notr='';
  document.body.append(card);
}

/* ---------- the benchmark ---------- */
const BENCH_SEED = 23, BENCH_CODE = 'FR';      // the match: Europe from seed 23, France against 63 rivals (tools/perf/simbench.mjs plays the same):
                                               // its world war at minute 35.5, a minute later eight armies fighting, the biggest battle 178 men
const FF_MS = 150;                             // the fast run's ticks in a frame, in milliseconds (the map drawn in between, as it plays out)
const AFTER_WAR = 1200;                        // ...on for a minute of the world war, its armies out
const FF_CAP = 20*60*50;                       // ...to minute 50 at the most (a match that has no world war by then is measured as it is)
const SETTLE_MS = 2500, WARM_MS = 3000, MEASURE_MS = 10000, MOVE_MS = 1250;
interface Spot { x: number; y: number; men: number }
const B = { st:'' as ''|'probe'|'ff'|'settle'|'warm'|'measure'|'done', at:0, i:0, t0:0, move:0, warAt:-1, minMs:0, minMax:0, accMs:0, accN:0, accMax:0,
  hash:0, from:0, ffSecs:0, a:{ x:0, y:0, men:0 } as Spot, b:{ x:0, y:0, men:0 } as Spot, ph:new Stat(), rows:[] as string[], bar:null as HTMLElement | null, info:null as HTMLElement | null };
const zAt = (css: number) => css*cam.dpr/RS;
const over = () => flyTo(RW/2,RH/2,cam.fitZ*1.02);
const near = (s: Spot, css: number) => flyTo(s.x,s.y,zAt(css));
const PHASES: { name: string; go: () => void; warm: number }[] = [   // (the battle first, while it lasts)
  { name:'normal', go:() => near(B.a,3), warm:WARM_MS },
  { name:'close-up', go:() => near(B.a,8), warm:WARM_MS },
  { name:'overview', go:over, warm:WARM_MS },
  { name:'moving', go:() => {}, warm:500 },   // (a sweep of the camera: in and out, from one front to the other)
];
const MOVES = [over, () => near(B.a,3), () => near(B.a,8), () => near(B.b,3), over, () => near(B.b,3), () => near(B.b,8), () => near(B.a,3)];
/** The two biggest battles (their armies' men; failing a battle, the biggest armies out), the second well away from the first: where the
    camera goes, the same on every machine since the match is. In render pixels. */
function fronts(){
  const A=W.armies.filter(a => a.mode===A_BATTLE).sort((p,q) => q.men-p.men);
  const out=A.length ? A : W.armies.filter(a => a.mode!==A_HOME).sort((p,q) => q.men-p.men);
  const a=out[0], b=out.find(x => a && Math.hypot(x.x-a.x,x.y-a.y)>80) ?? out[1] ?? a;   // (armies' places are in simulation pixels: K render pixels each)
  const men=(x: typeof a) => x ? x.men+(W.armies.find(f => f.id===x.foe)?.men ?? 0) : 0;   // (both sides of the battle)
  B.a=a ? { x:a.x*K, y:a.y*K, men:men(a) } : { x:RW/2, y:RH/2, men:0 };
  B.b=b ? { x:b.x*K, y:b.y*K, men:men(b) } : B.a;
}
function benchCard(){
  closeCard();
  B.bar=el('i'); B.info=el('p',{ textContent:'Starting…' });
  card=el('div',{ id:'pfCard' },[el('h3',{ textContent:'Benchmark' }),
    el('p',{ textContent:'A 64-kingdom match is played fast to its world war (1 to 2 minutes on a laptop, up to 10 on a slow phone), then the overview, the normal view, a battle close up and a camera sweep are measured for 10 seconds each. Leave the window alone until the results show.' }),
    el('div',{ className:'bar' },[B.bar]), B.info, el('div',{ className:'b' },[button('Cancel',() => { location.search=''; })])]);
  card.dataset.notr='';
  document.body.append(card);
}
function benchStart(){
  benchCard();
  startBench(BENCH_SEED,BENCH_CODE);
  toggleBuildPanel(false);
  over();
  B.st='ff'; B.t0=performance.now(); hook.busy=true;
}
function ffTicks(): number {
  const until=performance.now()+FF_MS; let n=0;
  for (;;){
    const a=performance.now(); step(); const d=performance.now()-a; n++;
    B.accMs+=d; B.accN++; if (d>B.accMax) B.accMax=d;
    if (W.tickN%1200===0){ B.minMs=B.accMs/B.accN; B.minMax=B.accMax; B.accMs=B.accN=B.accMax=0; }   // (the last whole game minute's)
    if (B.warAt<0 && W.gd.phase>=GD_WAR) B.warAt=W.tickN;
    if ((B.warAt>=0 && W.tickN>=B.warAt+AFTER_WAR) || W.tickN>=FF_CAP){ ffDone(); return n; }
    if (performance.now()>=until) break;
  }
  if (B.bar) B.bar.style.width=`${Math.min(100,W.tickN/(B.warAt>=0 ? B.warAt+AFTER_WAR : 36*1200)*100)}%`;
  if (B.info) B.info.textContent=`Minute ${f1(W.tickN/1200)} of the match${B.warAt>=0 ? ` · the world war began at minute ${f1(B.warAt/1200)}` : ' · the world war comes at about minute 35'} · ${f0((performance.now()-B.t0)/1000)} s`;
  return n;
}
function ffDone(){
  hook.busy=false;
  B.ffSecs=(performance.now()-B.t0)/1000; B.hash=stateHash(); B.from=W.tickN;
  fronts();
  B.st='settle'; B.at=performance.now();
  if (B.info) B.info.textContent=`Measuring… (the match from minute ${f1(W.tickN/1200)})`;
  if (B.bar) B.bar.style.width='0%';
  if (card){ card.style.top='auto'; card.style.bottom='12px'; card.style.transform='translateX(-50%)'; }   // (out of the way of the map)
}
function benchFrame(){
  const now=performance.now(), t=now-B.at, P=PHASES[B.i];
  if (B.st==='settle' && t>=SETTLE_MS){ B.st='warm'; B.at=now; P.go(); }
  else if (B.st==='warm' && t>=P.warm){ B.st='measure'; B.at=now; B.ph.reset(); B.move=0; }
  else if (B.st==='measure'){
    if (P.name==='moving' && B.move<MOVES.length && t>=B.move*MOVE_MS) MOVES[B.move++]();   // (the next glide of the sweep once its time comes)
    if (t>=MEASURE_MS){
      const note=P.name==='normal' || P.name==='close-up' ? `a battle of ${B.a.men} men` : '';
      B.rows.push(line(P.name,B.ph,note));
      B.i++;
      if (B.i<PHASES.length){ B.st='warm'; B.at=now; PHASES[B.i].go(); }
      else { B.st='done'; benchResults(); }
    }
  }
  if (B.st==='warm' || B.st==='measure'){
    const k=B.st==='measure' ? Math.min(1,(now-B.at)/MEASURE_MS) : 0, Q=PHASES[Math.min(B.i,PHASES.length-1)];
    if (B.bar) B.bar.style.width=`${Math.min(100,(B.i+k)/PHASES.length*100)}%`;
    if (B.info) B.info.textContent=`Measuring ${B.i+1} of ${PHASES.length}: ${Q.name==='moving' ? 'the camera moving' : `the ${Q.name} view`}${B.st==='warm' ? ' (settling)' : ''} · the match at minute ${f1(W.tickN/1200)}`;
  }
}
function benchResults(){
  const text=`Ducat benchmark · build ${build()} · protocol ${PROTOCOL} · ${new Date().toISOString().slice(0,16).replace('T',' ')}\n${device()}\n`
    + `Match: Europe, seed ${BENCH_SEED}, 64 kingdoms · ${B.warAt>=0 ? `world war from minute ${f1(B.warAt/1200)}` : 'no world war by minute 50'} · measured from minute ${f1(B.from/1200)} · fingerprint ${B.hash.toString(16)}\n`
    + `Fast run: ${f1(B.from/1200)} game minutes in ${f0(B.ffSecs)} s · the last game minute ${B.minMs.toFixed(2)} ms a tick (slowest ${f1(B.minMax)})\n`
    + `Now: ${match().replace(/^Match: /,'')} · res ${resText()}\n\n${HEAD}\n${B.rows.join('\n')}\n\nUA: ${navigator.userAgent}`;
  showCard('Benchmark results','Copy this and send it. To compare two machines, run each on the same version of the game.',text,true);
}

/* ---------- the hook main.ts calls ---------- */
const hook: PerfHook = {
  busy: false,
  ff: ffTicks,
  frame(ms, sim, draw, rest, ff){
    const ticksNow=W.tickN, dTicks=seenTick>=0 && ticksNow>=seenTick && ticksNow-seenTick<1000 ? ticksNow-seenTick : 0; seenTick=ticksNow;
    counting=!ff && client.state==='play' && !document.hidden && ms<1000;
    if (counting){
      const v=viewOf(), due=dueIn(ms), q=client.online ? behind() : 0, d=renderDpr(); cur=v;
      byView[v].frame(ms,sim,draw,rest,dTicks,due,q,d); all.frame(ms,sim,draw,rest,dTicks,due,q,d); live.frame(ms,sim,draw,rest,dTicks,due,q,d);
      if (B.st==='measure') B.ph.frame(ms,sim,draw,rest,dTicks,due,q,d);
    }
    if (B.st && B.st!=='ff' && B.st!=='done' && B.st!=='probe') benchFrame();
    const now=performance.now();
    if (now-liveAt>=1000 && boxText){ liveAt=now; boxText.textContent=live.n ? liveText() : (ff ? 'benchmark: the fast run…' : 'no game on screen'); live.reset(); }
  },
};
tickHook.done=(ms: number) => { if (!counting) return; byView[cur].tick(ms); all.tick(ms); live.tick(ms); if (B.st==='measure') B.ph.tick(ms); };

/** Sets up the overlay, and the benchmark if the address asks for it; main.ts keeps the hook. */
export function setupPerf(): PerfHook {
  makeBox();
  const nav=navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean; level: number }> };
  nav.getBattery?.().then(b => { power=b.charging ? 'plugged in' : `on battery ${f0(b.level*100)}%`; },() => {});
  if (/[?&]bench\b/.test(location.search)){ B.st='probe'; probeHz(benchStart); }
  else probeHz();
  return hook;
}
