#!/usr/bin/env node
/* ---------- tools/perf/browserbench.mjs: the in-game benchmark (?bench) run in Chromium, on this machine ----------
   Serves a build of the game (dist/: `npm run build` first) on a port of its own, opens it in Playwright's Chromium with the screen asked
   for, and reads the benchmark's results when they come (window.__bench, ui/perf.ts). Only localhost is opened: the page's server
   connection finds nobody (online play is off in these runs) and nothing goes out.

   node tools/perf/browserbench.mjs [options]
     --size 1440x900    the window, in CSS pixels
     --dpr 1            screen pixels to a CSS pixel (2: a Retina screen)
     --rate 1           the CPU this many times slower while measuring (Chrome's throttling); --rate-all: in the fast run too
     --gpu              ask for the canvas on the graphics card (flags for SwiftShader, an emulated one). On a machine without a graphics card
                        current Chromium draws the canvas in software all the same (SwiftShader serves WebGL only now): the run says so
     --mode bench       bench | layers (each layer of the drawing left out in turn) | ab (SW.b off and on: a change under trial)
                        | load: the first visit over a 10 Mbit link (--mbit), served by the game's own server (compressed as in production,
                        started here on localhost with accounts off): the time to the first playable frame, and what came over the wire
                        | soak: the match played as it comes for --minutes (60), the camera moved each minute: each minute's frames,
                        clock and heap (?bench&soak=N), and the garbage collector's pauses in 10 s traces at minutes 5, 20, 35 and 50
     --minutes 60       the soak's length (real minutes: the run takes as long)
     --rounds N         rounds of the states, for layers and ab
     --res auto         auto: the game's resolution fitting itself to the frames; full: the screen's own; 0.75, 1, 1.5 or 2: that one (layers and ab: full unless asked)
     --trace normal     a trace of 5 s of that view's measuring: where the browser's time went, thread by thread, and its GC pauses
     --views a,b        only those views (normal, close-up, overview, moving)
     --check            the kept ground checked against one drawn afresh, every 20th frame it is used (?bench&check)
     --profile normal   a CPU profile of 5 s of that view's measuring: the functions the page's own thread spent its time in (build
                        with `npx vite build --minify false --outDir <dir>` and pass --dist <dir> for the functions' names)
     --matrix           the standard runs one after another: 1440x900 at 1x and 2x and 1920x1080 at 1x, each at full speed and 4x slower
     --out file.json    every run's results, as JSON
     --dist dir         another build (default: dist/)
     --timeout 900      seconds a run may take */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { profSummary } from './profile.mjs';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, extname, normalize, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i=argv.indexOf('--'+k); return i>=0 && argv[i+1] && !argv[i+1].startsWith('--') ? argv[i+1] : d; };
const has = k => argv.includes('--'+k);
const flag = k => argv.includes('--'+k);
const DIST = resolve(opt('dist', join(import.meta.dirname, '..', '..', 'dist')));
const TIMEOUT = Number(opt('timeout', 900))*1000;

/* ---------- the build, served ---------- */
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.ico':'image/x-icon', '.webp':'image/webp', '.txt':'text/plain' };
function serve(){
  const srv=createServer(async (req,res) => {
    const u=new URL(req.url ?? '/','http://x');
    let p=normalize(join(DIST,decodeURIComponent(u.pathname)));
    if (!p.startsWith(DIST)){ res.writeHead(403); res.end(); return; }
    try { if ((await stat(p)).isDirectory()) p=join(p,'index.html'); } catch { p=join(DIST,'index.html'); }
    try { const b=await readFile(p); res.writeHead(200,{ 'content-type':TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(b); }
    catch { res.writeHead(404); res.end(); }
  });
  return new Promise(ok => srv.listen(0,'127.0.0.1',() => ok(srv)));
}

/* ---------- a trace's summary ---------- */
const TOP = new Set(['ThreadControllerImpl::RunTask','RunTask','ThreadPool_RunTask','TaskQueueManager::ProcessTaskFromWorkQueue']);
function summarize(buf, secs){
  const ev=JSON.parse(buf.toString()).traceEvents ?? [];
  const names=new Map();   // pid:tid -> thread name
  for (const e of ev) if (e.ph==='M' && e.name==='thread_name') names.set(`${e.pid}:${e.tid}`,e.args?.name ?? '?');
  const tops=new Map(), byName=new Map(), gc=[];
  let t0=Infinity, t1=0;
  for (const e of ev){
    if (e.ph!=='X' || !e.dur) continue;
    const th=names.get(`${e.pid}:${e.tid}`) ?? '?', d=e.dur/1000;
    if (e.ts<t0) t0=e.ts; if (e.ts+e.dur>t1) t1=e.ts+e.dur;
    if (TOP.has(e.name)){ const k=`${th} ${e.pid}`; (tops.get(k) ?? tops.set(k,[]).get(k)).push([e.ts,e.ts+e.dur]); continue; }
    if (th==='CrRendererMain'){
      const k=`${e.pid}|${e.name}`; const o=byName.get(k) ?? { n:0, ms:0, max:0 }; o.n++; o.ms+=d; if (d>o.max) o.max=d; byName.set(k,o);
      if (/^(MajorGC|MinorGC|V8\.GC_(SCAVENGER|MARK_COMPACTOR|MINOR_MARK_SWEEPER|MC_INCREMENTAL_FINALIZE|HEAP_EMBEDDER_TRACING))$/.test(e.name)) gc.push({ name:e.name, ms:d });
    }
  }
  const span=Math.max(0.001,(t1-t0)/1e6 || secs);
  // a thread's busy time: the union of its tasks (one runs inside another's slot at times: they would count twice)
  const busy=new Map([...tops].map(([k,iv]) => { iv.sort((a,b) => a[0]-b[0]); let ms=0, a=-1, b=-1; for (const [x,y] of iv){ if (x>b){ if (b>a) ms+=b-a; a=x; b=y; } else if (y>b) b=y; } if (b>a) ms+=b-a; return [k,ms/1000]; }));
  // the page's renderer: the one whose main thread was busiest
  const mains=[...busy].filter(([k]) => k.startsWith('CrRendererMain ')).sort((a,b) => b[1]-a[1]);
  const pid=mains[0]?.[0].split(' ')[1];
  const threads=[...busy].filter(([k]) => !k.startsWith('CrRendererMain ') || k.endsWith(' '+pid)).map(([k,ms]) => ({ thread:k.replace(/ \d+$/,''), msPerSec:ms/span }))
    .filter(t => t.msPerSec>=5).sort((a,b) => b.msPerSec-a.msPerSec).slice(0,8);
  const main=[...byName].filter(([k]) => k.startsWith(pid+'|')).map(([k,o]) => ({ name:k.split('|')[1], msPerSec:o.ms/span, n:o.n, max:o.max }))
    .sort((a,b) => b.msPerSec-a.msPerSec).slice(0,14);
  const g={ n:gc.length, msPerSec:gc.reduce((s,x) => s+x.ms,0)/span, max:gc.reduce((m,x) => Math.max(m,x.ms),0), byName:{} };
  for (const x of gc){ const o=g.byName[x.name] ?? (g.byName[x.name]={ n:0, max:0 }); o.n++; if (x.ms>o.max) o.max=x.ms; }
  return { secs:span, threads, main, gc:g };
}
function traceText(t){
  return `trace of ${t.secs.toFixed(1)} s (ms a second):\n  threads: ${t.threads.map(x => `${x.thread} ${x.msPerSec.toFixed(0)}`).join(' · ')}\n`
    + `  renderer main: ${t.main.map(x => `${x.name} ${x.msPerSec.toFixed(1)}${x.max>=16 ? ` (max ${x.max.toFixed(0)})` : ''}`).join(' · ')}\n`
    + `  GC: ${t.gc.n} pauses, ${t.gc.msPerSec.toFixed(1)} ms a second, the longest ${t.gc.max.toFixed(1)} ms ${JSON.stringify(t.gc.byName)}`;
}

/* ---------- one run ---------- */
const GPU_ARGS = ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-gpu-rasterization','--enable-accelerated-2d-canvas'];
const SOFT_ARGS = ['--disable-accelerated-2d-canvas','--disable-gpu-rasterization'];
async function run(port, c){
  const [w,h]=c.size.split('x').map(Number);
  const tag=`${c.size} ${c.dpr}x${c.rate>1 ? ` cpu/${c.rate}${c.rateAll ? ' throughout' : ''}` : ''}${c.gpu ? ' gpu' : ' soft'} ${c.mode}`;
  const browser=await chromium.launch({ args:[...(c.gpu ? GPU_ARGS : SOFT_ARGS), ...(c.mode==='soak' ? ['--enable-precise-memory-info'] : [])] });
  const t0=Date.now(), errors=[], limit=c.mode==='soak' ? Math.max(TIMEOUT,(c.minutes*60+900)*1000) : TIMEOUT;
  const soakAt=[5,20,35,50].filter(m => m<c.minutes), soakTraces=[]; let soakTracing=0;
  try {
    const bc=await browser.newBrowserCDPSession();
    const gpu=(await bc.send('SystemInfo.getInfo').catch(() => null))?.gpu?.featureStatus ?? {};
    const ctx=await browser.newContext({ viewport:{ width:w, height:h }, deviceScaleFactor:c.dpr });
    const page=await ctx.newPage();
    page.on('pageerror',e => errors.push(String(e).slice(0,200)));
    page.on('console',m => { if (m.type()==='error' && !/WebSocket|ERR_CONNECTION|404/.test(m.text())) errors.push('console: '+m.text().slice(0,200)); });
    const cdp=await ctx.newCDPSession(page);
    const throttle=r => cdp.send('Emulation.setCPUThrottlingRate',{ rate:r });
    if (c.rate>1 && c.rateAll) await throttle(c.rate);
    const qs=['bench', c.mode==='soak' ? `soak=${c.minutes}` : c.mode!=='bench' ? c.mode : '', c.rounds ? `rounds=${c.rounds}` : '', c.views ? `views=${c.views}` : '', c.check ? 'check' : '', (c.res ?? (c.mode==='bench' ? 'auto' : 'full'))!=='auto' ? `res=${c.res ?? 'full'}` : ''].filter(Boolean).join('&');
    await page.goto(`http://127.0.0.1:${port}/?${qs}`);
    let throttled=c.rateAll, trace=null, tracing=0, said=0, st=null, prof=null, profiling=0;
    for (;;){
      await page.waitForTimeout(1000);
      st=await page.evaluate(() => window.__bench?.() ?? null).catch(() => null);
      if (!st) continue;
      const secs=(Date.now()-t0)/1000;
      if (secs-said>=(c.mode==='soak' ? 300 : 15)){ said=secs; console.log(`  ${secs.toFixed(0)} s · ${st.st} ${st.st==='ff' || st.st==='soak' ? `minute ${st.minute.toFixed(1)}` : `${st.phase}${st.state && c.mode!=='bench' ? ` ${st.state} round ${st.round+1}` : ''}`}`); }
      if (c.rate>1 && !throttled && st.st!=='probe' && st.st!=='ff'){ throttled=true; await throttle(c.rate); }
      if (c.trace && !tracing && st.phase===c.trace && (st.st==='measure' || st.st==='cycle')){
        tracing=Date.now();
        await browser.startTracing(page,{ categories:['toplevel','devtools.timeline','disabled-by-default-devtools.timeline','v8','disabled-by-default-v8.gc','gpu'] });
      }
      if (c.profile && !profiling && st.phase===c.profile && (st.st==='measure' || st.st==='cycle')){
        profiling=Date.now(); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval',{ interval:250 }); await cdp.send('Profiler.start');
      }
      if (profiling>0 && Date.now()-profiling>=5000){ const { profile }=await cdp.send('Profiler.stop'); prof=profSummary(profile); profiling=-1; }
      if (tracing>0 && Date.now()-tracing>=5000){ const buf=await browser.stopTracing(); trace=summarize(buf,(Date.now()-tracing)/1000); tracing=-1; }
      if (c.mode==='soak' && st.st==='soak' && !soakTracing && soakTraces.length<soakAt.length && st.minute>=soakAt[soakTraces.length]){
        soakTracing=Date.now(); await browser.startTracing(page,{ categories:['toplevel','devtools.timeline','v8','disabled-by-default-v8.gc'] });
      }
      if (soakTracing && Date.now()-soakTracing>=10000){ const buf=await browser.stopTracing(); soakTraces.push({ minute:st.minute, trace:summarize(buf,(Date.now()-soakTracing)/1000) }); soakTracing=0; }
      if (st.done || Date.now()-t0>limit) break;
    }
    if (tracing>0){ const buf=await browser.stopTracing(); trace=summarize(buf,(Date.now()-tracing)/1000); }
    if (soakTracing){ const buf=await browser.stopTracing(); soakTraces.push({ minute:st?.minute ?? 0, trace:summarize(buf,(Date.now()-soakTracing)/1000) }); }
    if (!st?.done) errors.push(`timed out after ${limit/1000} s (${st?.st} ${st?.phase})`);
    return { tag, cfg:c, secs:(Date.now()-t0)/1000, canvas:gpu['2d_canvas'] ?? '?', raster:gpu['rasterization'] ?? '?', json:st?.json ?? null, text:st?.text ?? '', trace, prof, soakTraces, errors };
  } finally { await browser.close(); }
}

/* ---------- a first visit (--mode load) ---------- */
async function load(c){
  const port=await new Promise(ok => { const t=createServer().listen(0,'127.0.0.1',() => { const p=t.address().port; t.close(() => ok(p)); }); });
  const env={ ...process.env, PORT:String(port) };
  for (const k of ['DATABASE_URL','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','FEEDBACK_WEBHOOK','PUBLIC_URL']) delete env[k];
  const srv=spawn(process.execPath,[join(import.meta.dirname,'..','..','server','server.ts')],{ env, stdio:['ignore','pipe','pipe'] });
  let log=''; srv.stdout.on('data',d => { log+=d; }); srv.stderr.on('data',d => { log+=d; });
  try {
    for (let i=0;i<100 && !/ducat server on/.test(log);i++) await new Promise(ok => setTimeout(ok,100));
    await new Promise(ok => setTimeout(ok,8000));   // (it compresses the site's files as it starts, brotli at its best: let it finish)
    const mbit=Number(opt('mbit',10)), [w,h]=c.size.split('x').map(Number), out=[];
    for (let k=0;k<2;k++){   // (twice, each a first visit: nothing cached)
      const browser=await chromium.launch({ args:SOFT_ARGS });
      const ctx=await browser.newContext({ viewport:{ width:w, height:h }, deviceScaleFactor:c.dpr }), page=await ctx.newPage(), cdp=await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{ offline:false, latency:40, downloadThroughput:mbit*1e6/8, uploadThroughput:mbit*1e6/16 });
      if (c.rate>1) await cdp.send('Emulation.setCPUThrottlingRate',{ rate:c.rate });
      const got=new Map(); let bytes=0;
      cdp.on('Network.responseReceived',e => got.set(e.requestId,{ url:e.response.url, type:e.type, enc:e.response.headers['content-encoding'] ?? e.response.headers['Content-Encoding'] ?? '' }));
      cdp.on('Network.loadingFinished',e => { const r=got.get(e.requestId); if (r){ r.bytes=e.encodedDataLength; bytes+=e.encodedDataLength; } });
      const t0=Date.now();
      await page.goto(`http://127.0.0.1:${port}/`,{ waitUntil:'commit' });
      // the first playable frame: the game's script run (window.emberfront is its last word) and two frames drawn after it
      await page.waitForFunction(() => !!window.emberfront,null,{ timeout:120000, polling:50 });
      await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const ready=(Date.now()-t0)/1000;
      await page.waitForLoadState('networkidle',{ timeout:60000 }).catch(() => {});
      const all=(Date.now()-t0)/1000;
      const files=[...got.values()].filter(r => r.bytes).sort((a,b) => b.bytes-a.bytes);
      out.push({ ready, all, bytes, files:files.slice(0,8).map(f => ({ file:f.url.replace(/^.*\/\/[^/]+/,''), kb:f.bytes/1024, enc:f.enc })) });
      await browser.close();
    }
    return out;
  } finally { srv.kill('SIGTERM'); }
}

/* ---------- the runs ---------- */
const base={ size:opt('size','1440x900'), dpr:Number(opt('dpr',1)), rate:Number(opt('rate',1)), rateAll:flag('rate-all'), gpu:flag('gpu'),
  mode:opt('mode','bench'), minutes:Number(opt('minutes',60)), rounds:opt('rounds') ? Number(opt('rounds')) : 0, res:opt('res'), trace:opt('trace'), profile:opt('profile'), views:opt('views'), check:has('check') };
const runs=flag('matrix')
  ? [1,4].flatMap(rate => [['1440x900',1],['1440x900',2],['1920x1080',1]].map(([size,dpr]) => ({ ...base, size, dpr, rate })))
  : [base];
if (base.mode==='load'){
  const r=await load(base);
  for (const x of r) console.log(`first visit over ${opt('mbit',10)} Mbit${base.rate>1 ? `, cpu ${base.rate}x slower` : ''}: playable after ${x.ready.toFixed(2)} s, everything in after ${x.all.toFixed(2)} s, ${(x.bytes/1024).toFixed(0)} KB over the wire\n`
    + x.files.map(f => `  ${f.kb.toFixed(0).padStart(6)} KB ${f.enc.padEnd(3)} ${f.file}`).join('\n'));
  const file=opt('out'); if (file) await writeFile(file,JSON.stringify(r,null,1));
  process.exit(0);
}
const srv=await serve(), port=srv.address().port, out=[];
console.log(`serving ${DIST} on 127.0.0.1:${port} · ${runs.length} run(s)`);
for (const c of runs){
  console.log(`run: ${c.size} at ${c.dpr}x${c.rate>1 ? `, cpu ${c.rate}x slower${c.rateAll ? ' throughout' : ' while measuring'}` : ''}, ${c.gpu ? 'gpu (SwiftShader)' : 'software'} canvas, ${c.mode}`);
  const r=await run(port,c); out.push(r);
  console.log(r.text || '(no results)');
  console.log(`canvas ${r.canvas} · rasterization ${r.raster} · ${r.secs.toFixed(0)} s · errors ${r.errors.length}${r.errors.length ? ': '+r.errors.slice(0,3).join(' | ') : ''}`);
  if (c.gpu && !/^enabled/.test(r.canvas)) console.log('NOTE: --gpu asked for, but this Chromium drew the canvas in software all the same (no graphics card here, and SwiftShader now serves WebGL only): this run is a software one');
  if (r.trace) console.log(traceText(r.trace));
  for (const t of r.soakTraces ?? []) console.log(`at minute ${t.minute.toFixed(1)}: ${traceText(t.trace)}`);
  if (r.prof) console.log(r.prof);
  console.log('');
}
if (runs.length>1){
  const views=['normal','close-up','overview','moving'];
  console.log(`run${' '.repeat(30)}${views.map(v => v.padStart(10)).join('')}   (fps · game speed % · frames over 50 ms)`);
  for (const r of out){
    const v=r.json?.views ?? {};
    console.log(r.tag.padEnd(33)+views.map(n => { const x=v[n]?.rows?.run; return (x ? `${x.fps.toFixed(0)}·${x.speed.toFixed(0)}·${x.o50}` : '-').padStart(10); }).join('')+`   ${r.json?.hash ?? ''}`);
  }
}
const file=opt('out');
if (file){ await writeFile(file,JSON.stringify(out,null,1)); console.log(`results: ${file}`); }
srv.close();
process.exit(out.some(r => !r.json) ? 1 : 0);
