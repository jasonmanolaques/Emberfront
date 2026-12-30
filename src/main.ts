/* ---------- Ducat: boot & main loop ---------- */
import { setOwner } from './sim/territory';
import { annex } from './sim/war';
import { TW, TH, RW, RH, RS, NP, TICK, K } from './core/constants';
import { RG, region, cedeRegion } from './sim/regions';
import { W, owner, isLand, terr, road, pType, pOwner, pVar, pBurn, pTimer, pHp, pMain, pSpan } from './sim/state';
import { findBlock, queueCommand } from './sim/sim';
import { plotProblem, navalSite } from './sim/buildings';
import { client } from './client';
import { view, camMoving, resize, cam, flyTo } from './render/camera';
import { qualityFrame, renderDpr } from './render/quality';
import { ovBuf, recoverTerrain } from './render/terrain';
import { drawPlotAndNeighbours } from './render/sprites';
import { render, resetGhosts, noteSplat, drawnPerson } from './render/render';
import { on as simOn } from './sim/events';
import { resetPeople } from './render/people';
import { shots, fx } from './render/effects';
import { tileStats, resetTiles, makeTile, CH } from './render/tiles';
import { updateHUD } from './ui/hud';
import { updateTutorial, tutorialFrame } from './ui/tutorial';
import { setupTitle } from './ui/title';
import { bindInput } from './ui/input';
import { refreshBuildPanel } from './ui/build';
import { $ } from './ui/dom';
import { openArmy } from './ui/army';
import { newGame, step, stepSlices, sliceBudget, tickUnderWay, finishTick, trySpawn, playerAttack, setSoldierShare, pickBanner, finishPick } from './game';
import { openDiplomacy } from './ui/diplomacy';
import { ELITES } from './sim/elite';
import { elitePortrait } from './render/hires';
import { setupPhone } from './ui/phone';
import { setupUnits } from './ui/units';
import { advance, stateHash } from './sim/match';
import { setupOnline, playTurns, behind, net } from './ui/online';
import { setupLang } from './ui/lang';
import { setupQualityButton } from './ui/qualitybtn';
import { setupMenu } from './ui/menu';
import { missing as i18nMissing } from './core/i18n';
import { pulseTick } from './ui/pulse';
import { units, UNIT_SIZE } from './sim/army';   // (the barracks, for the stress tests: window.emberfront.units)
import type { PerfHook } from './ui/perf';

let acc=0, last=performance.now(), hudAt=0;
const STEP_BUDGET = 10;   // milliseconds of each frame the simulation may take (a frame is 16.7)
/* A fault anywhere in a frame must not stop the game: the loop goes on, the fault is shown (once for each kind) in a bar at the foot of the screen with the
   details to copy, and the other parts of the frame still run (the map is still drawn if the simulation or the HUD failed). */
const crash=$('crash'), crashText=$('crashText');
let lastFault='';
function fault(where: string, e: unknown){
  const err=e instanceof Error ? e : new Error(String(e)), msg=`${where}: ${err.message}`;
  console.error(where,e);
  if (msg===lastFault) return;
  lastFault=msg; crashText.textContent=`Something broke (${msg}). The game carries on.`;
  crash.dataset.detail=`${msg}\n${err.stack ?? ''}\ntick ${W.tickN} · ${new Date().toISOString()}`; crash.hidden=false;
}
$('crashCopy').addEventListener('click',() => { try { navigator.clipboard.writeText(crash.dataset.detail ?? ''); } catch { /* no clipboard */ } });
$('crashX').addEventListener('click',() => { crash.hidden=true; });
window.addEventListener('error',e => fault('script',e.error ?? e.message));
window.addEventListener('unhandledrejection',e => fault('promise',e.reason));
/* While the camera moves (a zoom, a glide, a pan: camera.ts camMoving), the simulation's slices in a frame are held to what the frame has
   left after drawing it (drawMs: the drawing's own time, smoothed), CAM_FRAME_MS in all, MOVE_SIM_MIN at least (since v196): zooming on a
   slow machine was a frame of up to 12 ms of the game's ticks, then the drawing on top, two or three times the 16.7 a frame has. Alone, the
   game's clock runs that much slower while the camera moves; online, the turns pile up meanwhile and are caught up once it rests (behind
   by more than ONLINE_BEHIND turns, they go at their own pace whatever the camera does). */
const CAM_FRAME_MS = 13, MOVE_SIM_MIN = 2, ONLINE_BEHIND = 8;
let drawMs = 6;
/** The performance overlay (?perf) or the benchmark (?bench) when the address asks for one (ui/perf.ts, since v203; loaded only then):
    told of every frame's times. Without, this is all of it a frame pays for. */
let perf: PerfHook | null = null;
function frame(now: number){
  requestAnimationFrame(frame);   // (first: whatever fails below, the next frame comes)
  const frameMs=now-last, dt=Math.min(0.25,frameMs/1000); last=now;
  const simT0=performance.now();
  const running = client.state==='play';
  // (while the camera moves, since v202 also a fifth of the frame's time: where the frames come slowly anyway, 2 ms of each let the game
  // crawl for as long as the map was dragged)
  const simCap = camMoving(now) ? Math.max(MOVE_SIM_MIN,CAM_FRAME_MS-drawMs,dt*1000*0.2) : Infinity;
  let ran=0;   // (ticks this frame: the panels are brought up to date on a frame without one, when they can wait; since v182)
  const ff=!!perf?.busy;   // (the benchmark playing its match fast to the world war: its own ticks, as many as fit in the frame)
  if (ff && perf){ try { ran=perf.ff(); } catch (e){ fault('simulation',e); } }
  else if (client.online){
    // online: the game moves only by the server's turns (ui/online.ts), a tick at a time in slices like the game alone (below): each frame
    // the share of the turns' ticks its own time calls for (20 a second), more when turns pile up, much more when far behind
    try { const q=behind(); ran=playTurns(q>20 ? 40 : Math.min(sliceBudget(dt*20+Math.max(0,q-1)*net.ticksPerTurn*0.5,dt*1000),q>ONLINE_BEHIND ? Infinity : simCap)); if (client.state==='pick') pickBanner(); } catch (e){ fault('simulation',e); }
  } else if (running){
    acc+=dt*client.speed;
    if (client.tutorial){
      // the tutorial (its guide changes the world as it goes, between ticks): whole ticks, at most STEP_BUDGET ms of them in a frame
      const t0=performance.now(); let n=0;
      try { while (acc>=TICK && n<12 && (n===0 || performance.now()-t0<STEP_BUDGET)){ step(); acc-=TICK; n++; } } catch (e){ acc=0; fault('simulation',e); }
      ran=n;
    } else {
      // the game's clock runs on as fast as the machine allows, each tick worked through in slices over the frames until the next is due
      // (game.ts stepSlices, since v184): a frame gets the share of a tick its own time calls for, a little more to catch up when behind (12 ms
      // at most, or SIM_SHARE of a long frame's time: since v202); a backlog the machine can't catch up on is let go, so a heavy late game runs slower rather than freezing the picture
      const due=dt*client.speed/TICK+Math.max(0,acc/TICK-1)*0.5;
      try { ran=stepSlices(performance.now()+Math.min(sliceBudget(due,dt*1000),simCap),() => { if (acc>=TICK){ acc-=TICK; return true; } return false; }); } catch (e){ acc=0; fault('simulation',e); }
    }
    if (acc>=TICK*2) acc=TICK*2;
  } else if (client.state==='pick'){
    // the regions are being chosen: the bots look again as the seconds run (the game's own clock has not started)
    acc+=dt*client.speed;
    try { while (acc>=TICK){ acc-=TICK; if (advance()){ acc=0; finishPick(); break; } } pickBanner(); } catch (e){ acc=0; fault('choosing',e); }
  }
  const t0=performance.now();
  try { render(now, running ? dt*client.speed : (client.state==='play' ? 0 : dt)); } catch (e){ fault('drawing',e); }
  const t1=performance.now();
  drawMs+=(Math.min(40,t1-t0)-drawMs)*0.1;
  qualityFrame(now,frameMs,t0-simT0,client.state==='play' && !ff);   // (the picture's resolution fitted to how fast the frames come: since v202)
  if (client.tutorial) tutorialFrame();
  pulseTick(now);
  // (a frame that ran the simulation leaves the panels to the next, up to 150 ms late: since v182)
  if (now>hudAt && client.state==='play' && (!ran || now>hudAt+150)){ try { updateHUD(now); refreshBuildPanel(); if (client.tutorial) updateTutorial(); } catch (e){ fault('panels',e); } hudAt=now+200; }
  if (perf) perf.frame(frameMs,t0-simT0,t1-t0,performance.now()-t1,ff);
}

/* The browser may take the drawing surface away (a graphics process reset: the page goes on, but every canvas comes back blank, and a map drawn once would stay
   blank). When it gives it back, everything drawn is thrown away and drawn again from the game's state. */
function recoverCanvases(){ recoverTerrain(); resetPeople(); resetGhosts(); resize(); }
view.addEventListener('contextlost',e => { e.preventDefault(); });
view.addEventListener('contextrestored',recoverCanvases);
setupLang(); setupQualityButton(); bindInput(); setupTitle(); setupPhone(); setupOnline(); setupUnits(); setupMenu();
new ResizeObserver(() => resize()).observe(view);   // (not resize itself: it would be handed the entries as its dprOnly)
resize();
newGame();
requestAnimationFrame(frame);
// the performance overlay and the benchmark (since v203): fetched and set up only when the address asks for them
if (/[?&](perf|bench)\b/.test(location.search)) import('./ui/perf').then(m => { perf=m.setupPerf(); }).catch(e => fault('perf',e));

// test hook
function toSpawn(){ if (client.state!=='spawn'){ $('intro').hidden=true; $('scrim').hidden=true; client.state='spawn'; } }
(window as any).emberfront = { get TW(){return TW;}, get TH(){return TH;}, RS, get state(){return client.state;}, get client(){return client;}, get pType(){return pType;}, get owner(){return owner;}, get nations(){return W.nations;}, get simTime(){return W.simTime;}, get landCount(){return W.landCount;},
  spawnAt:(tx: number,ty: number)=>{ if (client.state==="play") return; toSpawn(); trySpawn(ty*TW+tx); },   // (once a match is under way, no second founding)
  randomSpawn:()=>{ toSpawn(); for (let i=0;i<500 && client.state==='spawn';i++){ const t=W.landTiles[(Math.random()*W.landTiles.length)|0]; const b=findBlock(t%TW,(t/TW)|0,0); if (b) trySpawn(t); } },
  run:(n: number)=>{ for (let i=0;i<n;i++) step(); }, attack:(t: number, r?: number)=>playerAttack(t,r), setSoldierShare, command:(c: unknown)=>queueCommand(c as never), get humans(){return W.humans;}, get cam(){return cam;},
  get armies(){return W.armies;}, get units(){return units;}, UNIT_SIZE, get W(){return W;}, i18nMissing, get RG(){return RG;}, get region(){return region;}, cede:(r: number, o: number)=>{ finishTick(); cedeRegion(r,o); }, own:(t: number, o: number)=>{ finishTick(); setOwner(t,o); }, annex:(l: number, w: number)=>{ finishTick(); annex(l,w); },   // (a tick half done finished first: these change the world)
  get shots(){return shots;}, get particles(){return fx.pcount;}, get tileStats(){return tileStats;},
  /** (the zoom benchmark) Every tile of the picture let go, then n made afresh round the middle of the player's land, all at once: the
      milliseconds that took, for the ground, the nature and the buildings. */
  collapseBench:(o: number, w: number)=>{ const t0=performance.now(); annex(o,w); return +(performance.now()-t0).toFixed(1); },
  tileBench:(n: number)=>{ const me=W.nations[1], cx=Math.floor((me ? me.sumX/Math.max(1,me.tiles) : TW/2)*RS/CH), cy=Math.floor((me ? me.sumY/Math.max(1,me.tiles) : TH/2)*RS/CH);
    resetTiles(); const s0={ ...tileStats }, t0=performance.now(); let k=0;
    for (let r=0;k<n && r<8;r++) for (let y=cy-r;y<=cy+r && k<n;y++) for (let x=cx-r;x<=cx+r && k<n;x++){ if (Math.max(Math.abs(x-cx),Math.abs(y-cy))!==r || x<0 || y<0 || x>=Math.ceil(TW*RS/CH) || y>=Math.ceil(TH*RS/CH)) continue; makeTile(x,y); k++; }
    const ms=performance.now()-t0; resetTiles();
    return { tiles:k, ms:+ms.toFixed(1), ground:+(tileStats.ground-s0.ground).toFixed(1), nature:+(tileStats.nature-s0.nature).toFixed(1), objects:+(tileStats.objects-s0.objects).toFixed(1) }; },
  setHp:(q: number, v: number)=>{ pHp[q]=v; }, redraw:(q: number)=>drawPlotAndNeighbours(q), openArmy, openDiplomacy,
  splat:noteSplat, get on(){ return simOn; }, renderMs:(n: number)=>{ const t=performance.now(); for (let i=0;i<n;i++) render(performance.now(),0); return (performance.now()-t)/n; },
  eliteSheet:()=>{ const c=document.createElement('canvas'), s=2, cols=11; c.width=cols*32*s; c.height=Math.ceil((ELITES.length-1)/cols)*40*s; const g=c.getContext('2d')!; g.imageSmoothingEnabled=false; g.fillStyle='#4a6a3a'; g.fillRect(0,0,c.width,c.height);
    for (let e=1;e<ELITES.length;e++){ const i=e-1; g.drawImage(elitePortrait(W.nations[1] ? 1 : 0,e,ELITES[e].skin.horse,s,e%3===0 ? 2 : 0),(i%cols)*32*s,((i/cols)|0)*40*s); }
    return c.toDataURL(); },
  flyTo:(x: number, y: number, z: number)=>flyTo(x*K,y*K,z), get K(){ return K; }, get renderDpr(){ return renderDpr(); },   // (perf runs: the camera on a spot of the map, in sim pixels)
  hash:()=>stateHash(), get tickBusy(){ return tickUnderWay(); }, drawnPerson,
  get net(){return net;}, newWorld:(seed?: number)=>newGame(seed), loadMap:(i: number)=>{ client.mapIndex=i; newGame(); },
  navalSites:()=>{ const n=W.nations[1], out: number[]=[]; if (n) for (let q=0;q<NP;q++) if (navalSite(n,q).orient>=0) out.push(q); return out; },
  freePlots:()=>{ const n=W.nations[1], out: number[]=[]; if (n) for (let q=0;q<NP;q++) if (!plotProblem(n,q)) out.push(q); return out; },
  dump:()=>({ owner, isLand, terr, road, pType, pOwner, pVar, pBurn, pTimer, pMain, pSpan, overview:ovBuf, attacks:W.attacks, armies:W.armies, tickN:W.tickN }) };
