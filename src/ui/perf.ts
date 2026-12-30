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
import { qualityLog } from '../render/quality';
import { DETAIL_CSS, FAR_CSS, groundStats, groundCheck, nameStats } from '../render/render';
import { RS, K, TICK, RW, RH } from '../core/constants';
import { TURN_MS, TICKS_PER_TURN, PROTOCOL } from '../net/protocol';
import { step, tickHook, startBench, MAPS } from '../game';
import { toggleBuildPanel } from './build';
import { behind } from './online';
import { stateHash } from '../sim/match';
import { A_BATTLE, A_HOME } from '../sim/war';
import { GD_WAR } from '../sim/grand';
import { SW, L, LAYERS } from '../render/switches';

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
  tn=0; tms=0; tmax=0; paint=0; pn=0;
  readonly fr=new Uint32Array(FN+1); readonly tk=new Uint32Array(TN+1);
  reset(){
    this.n=this.real=this.sim=this.draw=this.rest=this.max=this.o50=this.o100=this.ticks=this.due=this.qMax=0; this.dLo=9; this.dHi=0;
    this.tn=this.tms=this.tmax=this.paint=this.pn=0; this.fr.fill(0); this.tk.fill(0);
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
interface Row { fps: number; frame: number; p50: number; p95: number; p99: number; max: number; o50: number; o100: number; tick: number; tp95: number; tmax: number;
  simPct: number; sim: number; draw: number; rest: number; paint: number; wait: number; speed: number; qMax: number; dLo: number; dHi: number; secs: number; n: number }
function row(s: Stat): Row {
  const n=Math.max(1,s.n), paint=s.pn ? s.paint/s.pn : 0;
  return { fps:s.real ? s.n/(s.real/1000) : 0, frame:s.real/n, p50:pct(s.fr,s.n,0.5,FB), p95:pct(s.fr,s.n,0.95,FB), p99:pct(s.fr,s.n,0.99,FB), max:s.max, o50:s.o50, o100:s.o100,
    tick:s.tn ? s.tms/s.tn : 0, tp95:pct(s.tk,s.tn,0.95,TB), tmax:s.tmax, simPct:s.real ? s.sim/s.real*100 : 0, sim:s.sim/n,
    draw:s.draw/n, rest:s.rest/n, paint, wait:Math.max(0,(s.real-s.sim-s.draw-s.rest)/n-paint), speed:s.due ? Math.min(100,s.ticks/s.due*100) : 0,
    qMax:s.qMax, dLo:s.dLo, dHi:s.dHi, secs:s.real/1000, n:s.n };
}
/* The browser's own work after each frame's code (its styles and layout, painting the page, and when it draws without the graphics card the
   map's canvas itself): from the end of the frame's code to a message posted then, which comes once the frame is done with. The rest of a
   frame ('wait') is the graphics card's work and the wait for the screen's next refresh. */
const mc = typeof MessageChannel!=='undefined' ? new MessageChannel() : null;
const paintTo: Stat[] = []; let paintN=0, postAt=0;
if (mc) mc.port1.onmessage=() => { const d=performance.now()-postAt; for (let i=0;i<paintN;i++){ paintTo[i].paint+=d; paintTo[i].pn++; } paintN=0; };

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
const resText = () => `${cam.dpr}× ${view.width}×${view.height}`;   // (in force: the overview's own lower one too, since v206)
function liveText(){
  const r=row(live), q=client.online ? `\nonline: ${behind()} turns waiting (most ${r.qMax})` : '';
  return `${f0(r.fps)} fps · frame ${f1(r.p50)} ms (p95 ${f1(r.p95)}, max ${f1(r.max)})\n`
    + `sim ${r.tick.toFixed(2)} ms a tick (max ${f1(r.tmax)}) · ${f0(r.simPct)}% of the time\n`
    + `draw ${f1(r.draw)} · panels ${f1(r.rest)} · paint ${f1(r.paint)} · wait ${f1(r.wait)} ms\n`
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
const HEAD = 'view        secs  fps  frame ms p50/p95/max  >50ms  tick ms avg/p95/max  sim  draw panels paint  wait  speed  res';
const pad = (s: string | number, w: number) => String(s).padStart(w);
function line(name: string, s: Stat, note=''){
  const r=row(s);
  return `${name.padEnd(10)}${pad(f0(r.secs),6)}${pad(f0(r.fps),5)}  ${pad(`${f1(r.p50)}/${f1(r.p95)}/${f0(r.max)}`,19)}  ${pad(r.o50,5)}  ${pad(`${r.tick.toFixed(2)}/${f1(r.tp95)}/${f1(r.tmax)}`,19)}`
    + `${pad(f0(r.simPct)+'%',5)}${pad(f1(r.draw),6)}${pad(f1(r.rest),7)}${pad(f1(r.paint),6)}${pad(f1(r.wait),6)}${pad(f0(r.speed)+'%',7)}  ${r.dLo===r.dHi ? r.dLo : `${r.dLo}–${r.dHi}`}×`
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
/* The tools' runs (tools/perf/browserbench.mjs: nothing a player is asked to do). ?bench&layers leaves each layer of the drawing out in turn
   (render/switches.ts); ?bench&ab puts the B side of a change under trial on and off (SW.b). Both measure the same views of the same match,
   each state held HOLD frames at a time (the first SKIP not counted: a layer back has its caches to fill) and all the states taken in turn
   ROUNDS times over, so the match moving on weighs on each alike. &rounds=N for more or fewer. */
const QS = typeof location!=='undefined' ? location.search : '';
const MODE: 'bench' | 'layers' | 'ab' = /[?&]layers\b/.test(QS) ? 'layers' : /[?&]ab\b/.test(QS) ? 'ab' : 'bench';
const ROUNDS = Math.max(1,Number(QS.match(/[?&]rounds=(\d+)/)?.[1] ?? (MODE==='layers' ? 4 : 8)));
const HOLD = 40, SKIP = 15;
/* ?bench&soak=N (since v206; tools/perf/browserbench.mjs --mode soak): the same match played as it comes, at its own speed, for N minutes,
   the camera moved each minute (the overview, the biggest battle in the normal view, close up, normal again); each minute's frames (a
   second, the slowest, how many over 50 and 100 ms), the game's clock, and the heap, lowest and highest. Whether the memory stays flat
   over an hour and the frames with it. */
const SOAK = Number(QS.match(/[?&]soak=(\d+)/)?.[1] ?? 0);
const SOAK_VIEWS = ['overview','normal','close-up','normal'];
interface SoakRow { min: number; game: number; view: string; fps: number; max: number; o50: number; o100: number; clock: number; heapLo: number; heapHi: number; people: number; armies: number }
const SK = { at:0, tick0:0, n:0, max:0, o50:0, o100:0, lo:Infinity, hi:0, view:0, rows:[] as SoakRow[] };
const heapMB = () => { const m=(performance as Performance & { memory?: { usedJSHeapSize: number } }).memory; return m ? m.usedJSHeapSize/1048576 : 0; };
const ALL_OFF = LAYERS.reduce((m,l) => m|L[l],0);
const STATES: { name: string; off: number; b: boolean }[] = MODE==='layers'
  ? [{ name:'all on', off:0, b:false }, ...LAYERS.map(l => ({ name:l, off:L[l], b:false })), { name:'all off', off:ALL_OFF, b:false }]
  : MODE==='ab' ? [{ name:'A', off:0, b:false }, { name:'B', off:0, b:true }] : [{ name:'run', off:0, b:false }];
/** A round of the states, in turn (k: which; c: counted). A layer run measures all of them drawn between every two others, so each state
    is set beside its own match of them (the 'saved' column), and once more, uncounted, after all were left out (their caches to refill). */
const SEQ: { k: number; c: boolean }[] = MODE==='layers'
  ? [...STATES.slice(1).flatMap((_,k) => [{ k:0, c:true }, { k:k+1, c:true }]), { k:0, c:false }]
  : STATES.map((_,k) => ({ k, c:true }));
interface Spot { x: number; y: number; men: number }
const B = { st:'' as ''|'probe'|'ff'|'settle'|'warm'|'measure'|'cycle'|'soak'|'done', at:0, i:0, t0:0, move:0, warAt:-1, minMs:0, minMax:0, accMs:0, accN:0, accMax:0,
  hash:0, from:0, ffSecs:0, a:{ x:0, y:0, men:0 } as Spot, b:{ x:0, y:0, men:0 } as Spot, ph:new Stat(), rows:[] as string[], bar:null as HTMLElement | null, info:null as HTMLElement | null,
  si:0, round:0, hold:0, text:'', json:null as unknown };
const zAt = (css: number) => css*cam.dpr/RS;
const over = () => flyTo(RW/2,RH/2,cam.fitZ*1.02);
const near = (s: Spot, css: number) => flyTo(s.x,s.y,zAt(css));
const ONLY = QS.match(/[?&]views=([a-z,-]+)/)?.[1].split(',') ?? null;   // (?bench&views=overview,normal: only those)
const PHASES: { name: string; go: () => void; warm: number }[] = [   // (the battle first, while it lasts)
  { name:'normal', go:() => near(B.a,3), warm:WARM_MS },
  { name:'close-up', go:() => near(B.a,8), warm:WARM_MS },
  { name:'overview', go:over, warm:WARM_MS },
  ...(MODE==='bench' ? [{ name:'moving', go:() => {}, warm:500 }] : []),   // (a sweep of the camera: in and out, from one front to the other)
].filter(P => !ONLY || ONLY.includes(P.name));
const CS = PHASES.map(() => STATES.map(() => new Stat()));   // (the layers' and the A/B runs' frames: a view's, a state's)
const notes: string[] = PHASES.map(() => '');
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
  card=el('div',{ id:'pfCard' },[el('h3',{ textContent:MODE==='bench' ? 'Benchmark' : MODE==='layers' ? 'Benchmark: the drawing, layer by layer' : 'Benchmark: A against B' }),
    el('p',{ textContent:'A 64-kingdom match is played fast to its world war (1 to 2 minutes on a laptop, up to 10 on a slow phone), then the overview, the normal view, a battle close up and a camera sweep are measured for 10 seconds each. Leave the window alone until the results show.' }),
    el('div',{ className:'bar' },[B.bar]), B.info, el('div',{ className:'b' },[button('Cancel',() => { location.search=''; })])]);
  card.dataset.notr='';
  document.body.append(card);
}
function benchStart(){
  benchCard();
  if (SOAK){   // (the match as it comes: no fast run)
    startBench(BENCH_SEED,BENCH_CODE); toggleBuildPanel(false); over();
    B.st='soak'; B.t0=SK.at=performance.now(); SK.tick0=W.tickN;
    if (card){ card.style.top='auto'; card.style.bottom='12px'; card.style.transform='translateX(-50%)'; }
    return;
  }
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
const setState = (k: number) => { SW.off=STATES[k].off; SW.b=STATES[k].b; };
let N0 = { ...nameStats, t: 0 };
/** The names drawn again over the view's measuring, a second. */
const nameNote = (now: number) => { const s=Math.max(0.001,(now-N0.t)/1000); return `names drawn again ${f1((nameStats.builds-N0.builds)/s)}/s (${f1((nameStats.stale-N0.stale)/s)} changed), ${f1((nameStats.px-N0.px)/s/1e6)} Mpx/s`; };
let G0 = { ...groundStats };
if (/[?&]check\b/.test(QS)) groundCheck.on=true;   // (?bench&check: the kept ground checked against one drawn afresh, now and then)
/** The views measured in turn (the state machine of the benchmark, a frame at a time). `counted`: this frame went into the figures. */
function benchFrame(counted: boolean){
  const now=performance.now(), t=now-B.at, P=PHASES[B.i];
  if (B.st==='settle' && t>=SETTLE_MS){ B.st='warm'; B.at=now; P.go(); }
  else if (B.st==='warm' && t>=P.warm){
    B.at=now; B.ph.reset(); B.move=0; N0={ ...nameStats, t:now };
    if (MODE==='bench') B.st='measure';
    else { B.st='cycle'; B.si=B.round=B.hold=0; setState(SEQ[0].k); G0={ ...groundStats }; }
  }
  else if (B.st==='measure'){
    if (P.name==='moving' && B.move<MOVES.length && t>=B.move*MOVE_MS) MOVES[B.move++]();   // (the next glide of the sweep once its time comes)
    if (t>=MEASURE_MS){
      notes[B.i]=(P.name==='normal' || P.name==='close-up' ? `a battle of ${B.a.men} men · ` : '')+nameNote(now);
      B.rows.push(line(P.name,B.ph,notes[B.i]));
      CS[B.i][0]=B.ph; B.ph=new Stat();
      nextPhase(now);
    }
  }
  else if (B.st==='cycle' && counted && ++B.hold>=HOLD){   // (a state held its frames: the next, and after the last a round more)
    B.hold=0;
    if (++B.si>=SEQ.length){ B.si=0; B.round++; }
    if (B.round>=ROUNDS){
      notes[B.i]=(P.name==='normal' || P.name==='close-up' ? `a battle of ${B.a.men} men · ` : '')+nameNote(now);
      if (MODE==='ab'){ const k=groundStats.kept-G0.kept, m=groundStats.made-G0.made, s=groundStats.straight-G0.straight, all=Math.max(1,k+m+s);
        notes[B.i]+=`${notes[B.i] ? ' · ' : ''}ground under B: kept ${f0(k/all*100)}% of frames, made again ${f0(m/all*100)}%, straight ${f0(s/all*100)}%`; }
      setState(0); nextPhase(now);
    }
    else setState(SEQ[B.si].k);
  }
  if (B.st==='warm' || B.st==='measure' || B.st==='cycle'){
    const k=B.st==='measure' ? Math.min(1,(now-B.at)/MEASURE_MS) : B.st==='cycle' ? (B.round*SEQ.length+B.si)/(ROUNDS*SEQ.length) : 0, Q=PHASES[Math.min(B.i,PHASES.length-1)];
    if (B.bar) B.bar.style.width=`${Math.min(100,(B.i+k)/PHASES.length*100)}%`;
    if (B.info) B.info.textContent=`Measuring ${B.i+1} of ${PHASES.length}: ${Q.name==='moving' ? 'the camera moving' : `the ${Q.name} view`}${B.st==='warm' ? ' (settling)' : B.st==='cycle' ? ` · round ${B.round+1} of ${ROUNDS}, ${STATES[SEQ[B.si].k].name}` : ''} · the match at minute ${f1(W.tickN/1200)}`;
  }
}
/** A frame of the soak: counted into its minute; at the minute's end a row, and the camera to the next view. */
function soakFrame(ms: number){
  const now=performance.now();
  if (client.state==='play' && !document.hidden){
    SK.n++; if (ms>SK.max) SK.max=ms; if (ms>50) SK.o50++; if (ms>100) SK.o100++;
    const hm=heapMB(); if (hm<SK.lo) SK.lo=hm; if (hm>SK.hi) SK.hi=hm;
  }
  if (now-SK.at<60000) return;
  const secs=(now-SK.at)/1000;
  SK.rows.push({ min:SK.rows.length+1, game:W.tickN/1200, view:SOAK_VIEWS[SK.view], fps:SK.n/secs, max:SK.max, o50:SK.o50, o100:SK.o100, clock:(W.tickN-SK.tick0)/(secs*20)*100,
    heapLo:SK.lo===Infinity ? 0 : SK.lo, heapHi:SK.hi, people:W.humans.length, armies:W.armies.length });
  SK.at=now; SK.tick0=W.tickN; SK.n=SK.max=SK.o50=SK.o100=SK.hi=0; SK.lo=Infinity;
  if (B.bar) B.bar.style.width=`${Math.min(100,SK.rows.length/SOAK*100)}%`;
  if (B.info) B.info.textContent=`The match as it comes: ${SK.rows.length} of ${SOAK} minutes · game minute ${f1(W.tickN/1200)}`;
  if (SK.rows.length>=SOAK){ B.st='done'; soakResults(); return; }
  SK.view=(SK.view+1)%SOAK_VIEWS.length; fronts();
  const v=SOAK_VIEWS[SK.view]; if (v==='overview') over(); else near(B.a,v==='close-up' ? 8 : 3);
}
function soakResults(){
  const R=SK.rows, q=(k: keyof SoakRow) => R.map(r => r[k] as number);
  const sum=(a: number[]) => a.reduce((x,y) => x+y,0), first=R.slice(0,Math.min(5,R.length)), last=R.slice(-Math.min(5,R.length));
  const lo=(a: SoakRow[]) => Math.min(...a.map(r => r.heapLo || Infinity));
  const head=`Ducat soak · build ${build()} · protocol ${PROTOCOL} · ${new Date().toISOString().slice(0,16).replace('T',' ')}\n${device()}\n`
    + `Match: Europe, seed ${BENCH_SEED}, 64 kingdoms, played as it comes for ${R.length} minutes · res ${resText()}\n`
    + `Frames: ${f0(sum(q('fps'))/R.length)} a second on average, the slowest ${f0(Math.max(...q('max')))} ms; over 50 ms ${sum(q('o50'))}, over 100 ms ${sum(q('o100'))} · clock ${f0(Math.min(...q('clock')))}% at the least\n`
    + `Heap (lowest in a minute, i.e. after its collections): ${f1(lo(first))} MB in the first 5 minutes, ${f1(lo(last))} MB in the last 5; the highest ${f1(Math.max(...q('heapHi')))} MB\n\n`;
  const rows=['  min  game view       fps  max ms  >50 >100 clock  heap lo-hi MB  people armies',
    ...R.map(r => `${pad(String(r.min),5)}${pad(f1(r.game),6)} ${r.view.padEnd(9)}${pad(f0(r.fps),5)}${pad(f0(r.max),8)}${pad(String(r.o50),5)}${pad(String(r.o100),5)}${pad(f0(r.clock),5)}%  ${pad(f1(r.heapLo),6)}-${f1(r.heapHi).padEnd(6)}${pad(String(r.people),7)}${pad(String(r.armies),7)}`)];
  B.text=`${head}${rows.join('\n')}\n\nUA: ${navigator.userAgent}`;
  B.json={ mode:'soak', build:build(), protocol:PROTOCOL, seed:BENCH_SEED, res:resText(), device:device(), rows:R, quality:qualityLog.slice() };
  showCard('Soak results','Copy this and send it.',B.text,true);
}
function nextPhase(now: number){
  B.i++;
  if (B.i<PHASES.length){ B.st='warm'; B.at=now; PHASES[B.i].go(); }
  else { B.st='done'; SW.off=0; SW.b=false; benchResults(); }
}
/** A layer run's table for a view: each state's frames, and what leaving each layer out saved against all of them drawn. */
function stateTable(v: number){
  const base=row(CS[v][0]);
  const head='state       fps  frame   sim  draw panels paint  wait   saved: draw paint  both  frame';
  return [head, ...STATES.map((st,k) => {
    const r=row(CS[v][k]), sv=(x: number, y: number) => pad((x-y>=0 ? ' ' : '')+(x-y).toFixed(2),6);
    return `${st.name.padEnd(10)}${pad(f0(r.fps),5)}${pad(f1(r.frame),7)}${pad(f1(r.sim),6)}${pad(f1(r.draw),6)}${pad(f1(r.rest),7)}${pad(f1(r.paint),6)}${pad(f1(r.wait),6)}`
      + (k ? `        ${sv(base.draw,r.draw)}${sv(base.paint,r.paint)}${sv(base.draw+base.paint,r.draw+r.paint)}${sv(base.frame,r.frame)}` : '');
  })].join('\n');
}
function benchResults(){
  const head=`Ducat benchmark${MODE==='bench' ? '' : ` (${MODE==='layers' ? 'the drawing, layer by layer' : 'A against B'})`} · build ${build()} · protocol ${PROTOCOL} · ${new Date().toISOString().slice(0,16).replace('T',' ')}\n${device()}\n`
    + `Match: Europe, seed ${BENCH_SEED}, 64 kingdoms · ${B.warAt>=0 ? `world war from minute ${f1(B.warAt/1200)}` : 'no world war by minute 50'} · measured from minute ${f1(B.from/1200)} · fingerprint ${B.hash.toString(16)}\n`
    + `Fast run: ${f1(B.from/1200)} game minutes in ${f0(B.ffSecs)} s · the last game minute ${B.minMs.toFixed(2)} ms a tick (slowest ${f1(B.minMax)})\n`
    + `Now: ${match().replace(/^Match: /,'')} · res ${resText()}\n\n`;
  let body: string;
  if (MODE==='bench') body=`${HEAD}\n${B.rows.join('\n')}`;
  else if (MODE==='layers') body=`Each layer of the drawing left out in turn: ${ROUNDS} rounds of ${HOLD-SKIP} frames a state (ms a frame; saved: what a frame saves without the layer)\n\n`
    + PHASES.map((P,v) => `${P.name} view${notes[v] ? ` · ${notes[v]}` : ''}\n${stateTable(v)}`).join('\n\n');
  else body=`A and B in turn: ${ROUNDS} rounds of ${HOLD-SKIP} frames each\n\n${HEAD}\n`
    + PHASES.map((P,v) => { const a=row(CS[v][0]), b=row(CS[v][1]);
      return `${line(P.name+' A',CS[v][0],notes[v])}\n${line(P.name+' B',CS[v][1])}\n${'  B−A'.padEnd(10)} frame ${(b.frame-a.frame).toFixed(2)} ms · draw ${(b.draw-a.draw).toFixed(2)} · paint ${(b.paint-a.paint).toFixed(2)} · sim ${(b.sim-a.sim).toFixed(2)}`; }).join('\n');
  if (groundCheck.on) body+=`\n\nGround check: ${groundCheck.n} frames compared, ${groundCheck.bad} different${groundCheck.bad ? ` (at most ${groundCheck.worst} pixels)` : ''}`;
  B.text=`${head}${body}\n\nUA: ${navigator.userAgent}`;
  B.json={ mode:MODE, build:build(), protocol:PROTOCOL, seed:BENCH_SEED, hash:B.hash.toString(16), warAt:B.warAt, from:B.from, ffSecs:B.ffSecs, minMs:B.minMs, minMax:B.minMax,
    res:resText(), device:device(), rounds:ROUNDS, frames:HOLD-SKIP, ground:{ ...groundStats }, check:groundCheck.on ? { ...groundCheck } : null, quality:qualityLog.slice(),
    views:Object.fromEntries(PHASES.map((P,v) => [P.name,{ note:notes[v], rows:Object.fromEntries(STATES.map((st,k) => [st.name,row(CS[v][k])])) }])) };
  showCard('Benchmark results','Copy this and send it. To compare two machines, run each on the same version of the game.',B.text,true);
}

/* ---------- the hook main.ts calls ---------- */
const hook: PerfHook = {
  busy: false,
  ff: ffTicks,
  frame(ms, sim, draw, rest, ff){
    const ticksNow=W.tickN, dTicks=seenTick>=0 && ticksNow>=seenTick && ticksNow-seenTick<1000 ? ticksNow-seenTick : 0; seenTick=ticksNow;
    counting=!ff && client.state==='play' && !document.hidden && ms<1000;
    paintN=0;
    if (counting){
      const v=viewOf(), due=dueIn(ms), q=client.online ? behind() : 0, d=cam.dpr; cur=v;   // (the map's resolution in force: the overview's own lower one too, since v206)
      byView[v].frame(ms,sim,draw,rest,dTicks,due,q,d); all.frame(ms,sim,draw,rest,dTicks,due,q,d); live.frame(ms,sim,draw,rest,dTicks,due,q,d);
      paintTo[0]=byView[v]; paintTo[1]=all; paintTo[2]=live; paintN=3;
      if (B.st==='measure'){ B.ph.frame(ms,sim,draw,rest,dTicks,due,q,d); paintTo[paintN++]=B.ph; }
      else if (B.st==='cycle' && B.hold>=SKIP && SEQ[B.si].c){ const c=CS[B.i][SEQ[B.si].k]; c.frame(ms,sim,draw,rest,dTicks,due,q,d); paintTo[paintN++]=c; }
    }
    if (B.st==='soak') soakFrame(ms);
    else if (B.st && B.st!=='ff' && B.st!=='done' && B.st!=='probe') benchFrame(counting);
    const now=performance.now();
    if (now-liveAt>=1000 && boxText){ liveAt=now; boxText.textContent=live.n ? liveText() : (ff ? 'benchmark: the fast run…' : 'no game on screen'); live.reset(); }
    if (mc && paintN){ postAt=performance.now(); mc.port2.postMessage(0); }
  },
};
tickHook.done=(ms: number) => {
  if (!counting) return;
  byView[cur].tick(ms); all.tick(ms); live.tick(ms);
  if (B.st==='measure') B.ph.tick(ms); else if (B.st==='cycle' && B.hold>=SKIP && SEQ[B.si].c) CS[B.i][SEQ[B.si].k].tick(ms);
};

/** Sets up the overlay, and the benchmark if the address asks for it; main.ts keeps the hook. */
export function setupPerf(): PerfHook {
  makeBox();
  const nav=navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean; level: number }> };
  nav.getBattery?.().then(b => { power=b.charging ? 'plugged in' : `on battery ${f0(b.level*100)}%`; },() => {});
  if (/[?&]bench\b/.test(location.search)){
    B.st='probe'; probeHz(benchStart);
    // (for the tools that drive the benchmark: where it is, and its results once done)
    (window as unknown as { __bench: () => unknown }).__bench=() => ({ st:B.st, phase:PHASES[Math.min(B.i,PHASES.length-1)].name, state:STATES[SEQ[B.si]?.k ?? 0]?.name, minute:W.tickN/1200,
      round:B.round, done:B.st==='done', text:B.text, json:B.json });
  }
  else probeHz();
  return hook;
}
