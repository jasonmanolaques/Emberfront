#!/usr/bin/env node
/* The simulation's own speed and exactness, in plain node (milestone 2 of docs/perf.md).
   Plays the in-game benchmark's match (ui/perf.ts startBench: Europe, 64 kingdoms, every one a bot's) for each seed, from the start to
   --war minutes into its world war, each seed in a process of its own, one after another (two at once would share the machine's time):
   every tick timed, the match's fingerprint (sim/match.ts stateHash) taken every game minute.

     node tools/perf/simbench.mjs [--seeds 5,11,23] [--war 20] [--code FR] [--out run.json] [--compare base.json] [--bundle sim.mjs]
                                  [--prof 2] [--cap 70] [--spikes 12] [--at TICK]

   --compare base.json: the fingerprints must be the same minute for minute (an exact change: the game plays as it did), and the times
   are set side by side. --bundle: a simulation built elsewhere (another checkout: `node tools/perf/simbench.mjs --build-only out.mjs`
   there) instead of this checkout's. --prof N: a CPU profile of N minutes of the world war of the first seed, written beside --out.
   --spikes N: the N slowest ticks of each seed, by number, and the N longest parts of ticks (a tick is worked through a part at a time, as
   the game's frames do: its longest part is the most a frame waits for the simulation). --at TICK: the first seed's game played to that
   tick, and that one tick profiled finely (every 25 µs), with its longest parts listed; --part K as well: that part of it profiled alone.
   Not under vitest: its transform runs the simulation about 3.5 times slower than the game's own build does. */
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profSummary } from './profile.mjs';

const HERE=dirname(fileURLToPath(import.meta.url)), ROOT=resolve(HERE,'../..');
const arg=(k, d) => { const i=process.argv.indexOf('--'+k); return i>=0 ? process.argv[i+1] : d; };
const has=(k) => process.argv.includes('--'+k);

/** The simulation bundled for node as the game's build bundles the page (rolldown: vite's own bundler). */
async function bundle(out){
  const { rolldown }=await import(join(ROOT,'node_modules/rolldown/dist/index.mjs')).catch(() => import('rolldown'));
  const b=await rolldown({ input: join(HERE,'sim-entry.ts'), platform: 'node', logLevel: 'silent', cwd: ROOT });
  await b.write({ file: out, format: 'esm' }); await b.close();
  return out;
}

/* ---------- one seed (a child process): the match, timed ---------- */
async function child(){
  const S=await import(resolve(arg('bundle'))), seed=+arg('seed'), war=+arg('war',20), cap=+arg('cap',70), code=arg('code','FR'), prof=+arg('prof',0);
  const { W, newWorld, tick, beginPick, advance, stateHash, GD_WAR, A_BATTLE }=S;
  newWorld(seed,'europe-s'); beginPick(code,63,[''],[''],{ mode:'grand' });
  while (!advance()){ /* the 15 seconds of choosing */ }
  W.nations[1].isPlayer=false;   // (a bot plays the player's kingdom too, as in the benchmark)
  const at=+arg('at',0);
  if (at){   // one tick looked at closely: the game played to just before it (the same game: it is exact), then that tick under the profiler
    while (W.tickN<at-1) tick();
    const { Session }=await import('node:inspector/promises');
    const s=new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval',{ interval:25 });
    const want=arg('part')!==undefined ? +arg('part') : -1, parts=[];
    if (want<0) await s.post('Profiler.start');
    const t0=performance.now(); let a=t0;
    if (S.tickSteps){   // (a part at a time, as the frames do: --part k profiles the k-th alone; the same parts every time, the game being exact)
      const g=S.tickSteps();
      for (let k=0;;k++){
        if (k===want){ await s.post('Profiler.start'); a=performance.now(); }
        const d=g.next().done, b=performance.now(); parts.push(b-a);
        if (k===want) break;
        a=b; if (d) break;
      }
    } else tick();
    const ms=performance.now()-t0;
    const { profile }=await s.post('Profiler.stop');
    process.stdout.write('\n@@'+JSON.stringify({ at:W.tickN+(want>=0 ? 1 : 0), ms, profile, parts:want>=0 ? null : parts, part:want>=0 ? { k:want, ms:parts[want] } : null })+'\n'); return;
  }
  const ms=new Float64Array(cap*1200+10), part=new Float64Array(cap*1200+10), hashes=[], t0=performance.now(), start0=W.tickN;
  let warAt=-1, n=0;
  // (each tick worked through as the game's frames do, sim.ts tickSteps a part at a time: the tick's time, and its longest part, the most a
  // frame can be made to wait by the simulation; the same work in the same order as tick())
  const steps=S.tickSteps;
  for (;;){
    let a=performance.now(); const t1=a;
    if (steps){ const g=steps(); let most=0; for (;;){ const d=g.next().done, b=performance.now(); if (b-a>most) most=b-a; a=b; if (d) break; } part[n]=most; }
    else tick();
    ms[n++]=performance.now()-t1;
    if (warAt<0 && W.gd.phase>=GD_WAR) warAt=W.tickN;
    if (W.tickN%1200===0) hashes.push((stateHash()>>>0).toString(16));
    if (warAt>=0 && W.tickN>=warAt+war*1200) break;
    if (W.tickN>=cap*1200) break;
  }
  const secs=(performance.now()-t0)/1000;
  const stats=(a) => { const s=Float64Array.from(a).sort(), q=(p) => s.length ? s[Math.min(s.length-1,Math.floor(p*s.length))] : 0;
    return { n:s.length, avg:s.length ? s.reduce((x,y) => x+y,0)/s.length : 0, p50:q(0.5), p95:q(0.95), p99:q(0.99), max:s.length ? s[s.length-1] : 0 }; };
  const start=W.tickN-n, wi=warAt>=0 ? warAt-start : n;
  let fighting=0; for (const x of W.armies) if (x.mode===A_BATTLE) fighting++;
  const top=[]; for (let i=0;i<n;i++) if (ms[i]>4) top.push([start0+i+1,ms[i]]); top.sort((a,b) => b[1]-a[1]);   // (the slowest ticks, by number)
  const topPart=[]; if (steps) for (let i=0;i<n;i++) if (part[i]>4) topPart.push([start0+i+1,part[i]]); topPart.sort((a,b) => b[1]-a[1]);
  const r={ seed, code, warAt, end:W.tickN, endHash:(stateHash()>>>0).toString(16), secs, peace:stats(ms.subarray(0,wi)), war:stats(ms.subarray(wi,n)), hashes,
    parts:steps ? { peace:stats(part.subarray(0,wi)), war:stats(part.subarray(wi,n)) } : undefined, slowest:top.slice(0,+arg('spikes',12)), slowestParts:topPart.slice(0,+arg('spikes',12)),
    end_state:{ people:W.humans.length, armies:W.armies.length, fighting, kingdoms:W.nations.filter((k,i) => i && k.alive).length },
    coarse:S.coarseStats ? { ...S.coarseStats } : undefined };
  if (prof && warAt>=0){
    const { Session }=await import('node:inspector/promises');
    const s=new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval',{ interval:200 }); await s.post('Profiler.start');
    const a=performance.now(); for (let i=0;i<prof*1200;i++) tick();
    const { profile }=await s.post('Profiler.stop'); writeFileSync(arg('profout'),JSON.stringify(profile));
    r.prof={ minutes:prof, msPerTick:(performance.now()-a)/(prof*1200), file:arg('profout') };
  }
  process.stdout.write('\n@@'+JSON.stringify(r)+'\n');
}

/* ---------- the runs, the table ---------- */
const f2 = (v) => v.toFixed(2), f1 = (v) => v.toFixed(1), clock = (t) => `${(t/1200).toFixed(1)}`;
async function main(){
  if (has('build-only')){ console.log(await bundle(resolve(arg('build-only')))); return; }
  const seeds=arg('seeds','5,11,23').split(',').map(Number), war=+arg('war',20), out=arg('out'), prof=+arg('prof',0);
  const dir=mkdtempSync(join(tmpdir(),'ducat-simbench-'));
  const sim=arg('bundle') ? resolve(arg('bundle')) : await bundle(join(dir,'sim.mjs'));
  const runs=[];
  if (arg('at')){   // the one tick, closely: node tools/perf/simbench.mjs --seeds 23 --at 41234
    const p=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child','--bundle',sim,'--seed',String(seeds[0]),'--at',arg('at'),'--code',arg('code','FR'),...(arg('part')!==undefined ? ['--part',arg('part')] : [])],{ encoding:'utf8', maxBuffer:1<<28 });
    const m=p.stdout.match(/@@(.*)/); if (!m){ console.error(p.stdout,p.stderr); process.exit(1); }
    const r=JSON.parse(m[1]);
    if (r.part) console.log(`seed ${seeds[0]}, tick ${r.at} (${clock(r.at)} min), part ${r.part.k}: ${f1(r.part.ms)} ms (profiled alone)`);
    else {
      console.log(`seed ${seeds[0]}, tick ${r.at} (${clock(r.at)} min): ${f1(r.ms)} ms`);
      if (r.parts) console.log(`  ${r.parts.length} parts; the longest: ${r.parts.map((v,k) => [k,v]).sort((x,y) => y[1]-x[1]).slice(0,6).map(([k,v]) => `#${k} ${f1(v)} ms`).join(', ')} (see one alone: --part k)`);
    }
    console.log(profSummary(r.profile,+arg('top',30)));
    if (out){ writeFileSync(out.replace(/\.json$/,'')+`-tick${r.at}.cpuprofile`,JSON.stringify(r.profile)); }
    return;
  }
  for (let k=0;k<seeds.length;k++){
    const seed=seeds[k], extra=['--prof',String(k===0 ? prof : 0),'--profout',out ? out.replace(/\.json$/,'')+`-seed${seed}.cpuprofile` : join(dir,`seed${seed}.cpuprofile`)];
    const p=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child','--bundle',sim,'--seed',String(seed),'--war',String(war),'--cap',arg('cap','70'),'--code',arg('code','FR'),...extra],{ encoding:'utf8', maxBuffer:1<<26 });
    const m=p.stdout.match(/@@(.*)/); if (!m){ console.error(p.stdout,p.stderr); process.exit(1); }
    const r=JSON.parse(m[1]); runs.push(r);
    console.log(`seed ${seed}: world war at ${r.warAt>=0 ? clock(r.warAt) : 'none'} min, to ${clock(r.end)} min in ${f1(r.secs)} s | war ticks avg ${f2(r.war.avg)} p50 ${f2(r.war.p50)} p95 ${f2(r.war.p95)} p99 ${f2(r.war.p99)} max ${f1(r.war.max)} ms | before ${f2(r.peace.avg)} avg, ${f1(r.peace.max)} max | ${r.end_state.people} people, ${r.end_state.armies} armies (${r.end_state.fighting} fighting) | fingerprint ${r.endHash} at ${clock(r.end)} min`
      + (r.prof ? ` | profile ${r.prof.file} (${f2(r.prof.msPerTick)} ms a tick)` : ''));
    if (r.prof) console.log(profSummary(JSON.parse(readFileSync(r.prof.file,'utf8')),30));
    if (r.parts) console.log(`  a tick's longest part (the most a frame waits for the simulation): before the war p99 ${f2(r.parts.peace.p99)} max ${f1(r.parts.peace.max)} ms; in the war avg ${f2(r.parts.war.avg)} p99 ${f2(r.parts.war.p99)} max ${f1(r.parts.war.max)} ms`);
    if (r.coarse) console.log(`  coarse ways asked for ${r.coarse.asked}, ${r.coarse.kept} of them kept from before`);
    if (has('spikes')) console.log(`  slowest ticks: ${r.slowest.map(([t,v]) => `${t} (${clock(t)} min) ${f1(v)} ms`).join(', ')}`);
    if (has('spikes') && r.slowestParts?.length) console.log(`  longest parts: ${r.slowestParts.map(([t,v]) => `tick ${t} (${clock(t)} min) ${f1(v)} ms`).join(', ')}`);
  }
  const allWar=runs.map(r => r.war);
  console.log(`all seeds: war avg ${f2(allWar.reduce((s,w) => s+w.avg*w.n,0)/Math.max(1,allWar.reduce((s,w) => s+w.n,0)))} ms, worst p99 ${f2(Math.max(...allWar.map(w => w.p99)))}, worst max ${f1(Math.max(...allWar.map(w => w.max)))} ms`);
  const res={ when:new Date().toISOString(), node:process.version, war, runs };
  if (out){ writeFileSync(out,JSON.stringify(res,null,1)); console.log(`written ${out}`); }
  const cmp=arg('compare');
  if (cmp && existsSync(cmp)){
    const base=JSON.parse(readFileSync(cmp,'utf8')); let same=true;
    for (const r of runs){
      const b=base.runs.find(x => x.seed===r.seed && x.code===r.code); if (!b){ console.log(`seed ${r.seed}: not in ${cmp}`); continue; }
      const n=Math.min(b.hashes.length,r.hashes.length); let diff=-1;
      for (let i=0;i<n;i++) if (b.hashes[i]!==r.hashes[i]){ diff=i; break; }
      if (diff>=0 || b.hashes.length!==r.hashes.length) same=false;
      console.log(`seed ${r.seed}: ${diff<0 && b.hashes.length===r.hashes.length ? `the same game, all ${n} minutes` : diff>=0 ? `DIFFERENT from minute ${diff+1}` : `same for ${n} minutes, then one ran longer`} | war avg ${f2(b.war.avg)} → ${f2(r.war.avg)} ms (${f1((r.war.avg/b.war.avg-1)*100)}%), p99 ${f2(b.war.p99)} → ${f2(r.war.p99)}, max ${f1(b.war.max)} → ${f1(r.war.max)}`);
    }
    if (!same) process.exitCode=2;
  }
}
if (has('child')) await child(); else await main();
