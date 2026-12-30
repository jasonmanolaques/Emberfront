/* ---------- the drawing's resolution, fitted to the machine (since v202) ----------
   Every pixel of the screen is drawn every frame, and a sharp screen has many: a Retina or 4K one four times an ordinary one's. Late in a
   big game (the world war: every border lit, thousands of men) a machine that keeps up on an ordinary screen draws a sharp one at half the
   frames or less. So while the frames come too slowly, and the drawing (not the simulation) is what takes their time, the picture is drawn
   at fewer pixels (the screen's 2 to 1.5, to 1, to 0.75 at the least), a step down after SLOW_FOR ms too slow, and stretched to the screen:
   a little softer, the frames back. Each step down is tried: if the frames are not at least a tenth quicker over TRY_MS (a machine whose
   browser stretches the picture slowly, without the graphics card, gains nothing), it goes back and no step down is tried again for a
   while (BAN_MS, twice as long after each try that failed, BAN_MAX at most). Since v204 the trial compares like with like: only frames
   with the camera at rest count, before the step and after it (a fly-to or a pan meanwhile made every frame slower, and a step that
   helped was undone and barred for five minutes: at 4× slower, 14 frames a second at 1× where 0.75× gave 18). The frames before are those
   since the camera last moved, and the trial ends early if it moves: one place on the map against the same place. With too few frames to
   go by, the step is kept (the frames are what matter more).
   Once the frames come quickly for FAST_FOR ms it goes back up a step; if that was too much (slow again within BACK_MS), it stays down for
   BAN_MS. `?res=full` in the address keeps the screen's own resolution.

   The player's choice (since v206: the title's quality button, kept in this browser): 'auto' is all the above; 'high' is always the
   screen's own resolution; 'low' always half of it, at most 1 and at least 0.75 (a Retina or 4K screen at 1, an ordinary one at 0.75): the
   most frames, a softer picture. `?res=` in the address goes before the choice. */
import { screenDpr, setRenderDpr, overviewDpr, cam, view } from './camera';

const LEVELS = [2, 1.5, 1, 0.75];
const SLOW_MS = 26, SLOW_DRAW_MS = 20, SLOW_FOR = 2000;   // (frames slower than ~38 a second, at least SLOW_DRAW_MS of each not the simulation's)
const FAST_MS = 18, FAST_FOR = 8000, BACK_MS = 15000, BAN_MS = 60000, BAN_MAX = 300000, AFTER_DOWN_MS = 20000;
const TRY_SETTLE = 800, TRY_MS = 3000, TRY_GAIN = 0.9;   // (a tenth quicker at least: since v204, a sixth before; 1× to 0.75× gained 11.5% at 4× slower on a 2× screen)
const fixed = typeof location!=='undefined' && /[?&]res=(full|[\d.]+)\b/.test(location.search);
/** `?res=0.75` (or 1, 1.5, 2): that resolution and no other, for measuring one against another (since v204). */
const pinned = typeof location!=='undefined' ? Number(location.search.match(/[?&]res=([\d.]+)\b/)?.[1] ?? 0) : 0;
export type Quality = 'auto' | 'high' | 'low';
export const QUALITIES: Quality[] = ['auto','high','low'];
const QUALITY_KEY = 'emberfront.quality';
let quality: Quality = (() => { try { const q=localStorage.getItem(QUALITY_KEY); return q==='high' || q==='low' ? q : 'auto'; } catch { return 'auto'; } })();
let qualitySet = '';   // (the choice and screen last put in place: 'high' or 'low' with the screen's resolution)
/** The player's choice of picture quality. */
export const qualityChoice = () => quality;
/** The player chooses: kept in this browser, in place from the next frame. */
export function setQuality(q: Quality){
  quality=q; qualitySet=''; try { localStorage.setItem(QUALITY_KEY,q); } catch { /* no storage */ }
  if (q==='auto'){ setLevel(0); slowFor=fastFor=0; tryFrom=-1; }
}
/** 'low': half the screen's resolution, at most 1, at least 0.75. */
const lowDpr = () => Math.max(0.75,Math.min(1,screenDpr()/2));
/** The overview's map resolution (since v206: render.ts draws the overview in two layers, the map at this, the names and numbers over it
    at the drawing's own resolution, as the frames allow): half the screen's, 1 at least (a Retina or 4K screen's map at 1, an ordinary
    one's as it is); 'low': its own (one layer); 'high' or a resolution in the address: none (0). Each step of the drawing's resolution
    still changes the overview (its names' layer), so a step down is tried there as anywhere (a slow machine comes down to one layer);
    a step up is not, the overview's quick frames being the low map's. */
export const overviewMapDpr = () => fixed || quality==='high' ? 0 : quality==='low' ? lowDpr() : Math.max(1,screenDpr()/2);
let pinDone = false;
let level=0, fi=16.7, drawPart=12, slowFor=0, fastFor=0, downAt=-1e9, upAt=-1e9, upBan=0, downBan=0, seenDpr=0;
let tryFrom=-1, tryBefore=0, tryAt=0, trySum=0, tryN=0, fails=0, tryMoved=false;
/* The camera at rest: its middle and its scale (zoom to a CSS pixel), which a change of resolution alone leaves as they were. The last
   RING frames, each its length, whether the camera was at rest, and when. */
let lcx=NaN, lcy=NaN, lzs=NaN;
const RING=256, rDt=new Float64Array(RING), rAt=new Float64Array(RING), rStill=new Uint8Array(RING); let rN=0;
function atRest(){
  const cx=cam.x+view.width/cam.zoom/2, cy=cam.y+view.height/cam.zoom/2, zs=cam.zoom/cam.dpr;
  const s=!cam.anim && !cam.zt && Math.abs(cx-lcx)<2 && Math.abs(cy-lcy)<2 && Math.abs(zs-lzs)<=zs*1e-3;
  lcx=cx; lcy=cy; lzs=zs; return s;
}
/** The frames since the camera last moved, over the last `ms` at most: their mean length, or NaN with fewer than 8. */
function restMean(now: number, ms: number){
  let sum=0, n=0;
  for (let k=1;k<=Math.min(rN,RING);k++){ const i=(rN-k)%RING; if (now-rAt[i]>ms || !rStill[i]) break; sum+=rDt[i]; n++; }
  return n>=8 ? sum/n : NaN;
}
/** What it did, the last few steps (for ?perf): when, from and to which resolution, the frames before and on trial (ms), and why. */
export const qualityLog: { t: number; from: number; to: number; before: number; after: number; why: string }[] = [];
const note = (t: number, from: number, to: number, before: number, after: number, why: string) => { qualityLog.push({ t:Math.round(t), from, to, before:Math.round(before*10)/10, after:Math.round(after*10)/10, why }); if (qualityLog.length>40) qualityLog.shift(); };

/** The levels for this screen: its own resolution first, then each lower one. */
function levels(){ const d=screenDpr(); return [d, ...LEVELS.filter(l => l<d-0.01)]; }
const setLevel = (l: number) => { level=l; setRenderDpr(l ? levels()[l] : 0); };
/** The resolution the picture is drawn at now (screen pixels to a CSS pixel). */
export const renderDpr = () => pinned>0 ? Math.min(pinned,screenDpr()) : fixed ? screenDpr() : quality==='high' ? screenDpr() : quality==='low' ? Math.min(lowDpr(),screenDpr()) : levels()[Math.min(level,levels().length-1)];
/** Lets the frame go by: `dtMs` since the last, `simMs` of it the simulation's; `playing`: a game on screen (the menus are never cut). */
export function qualityFrame(now: number, dtMs: number, simMs: number, playing: boolean){
  if (fixed){ if (pinned>0 && !pinDone){ pinDone=true; setRenderDpr(pinned); } return; }
  if (quality!=='auto'){   // (the player's choice: one resolution, whatever the frames; put in place again on another screen)
    const want=quality==='high' ? 0 : lowDpr(), key=quality+screenDpr();
    if (qualitySet!==key){ qualitySet=key; setRenderDpr(want); }
    return;
  }
  if (qualitySet){ qualitySet=''; setRenderDpr(0); level=0; }
  const d=screenDpr(); if (d!==seenDpr){ seenDpr=d; setLevel(0); slowFor=fastFor=0; tryFrom=-1; }   // (another screen: its own levels)
  const still=atRest();
  if (!playing || dtMs>250 || document.hidden){ slowFor=fastFor=0; return; }   // (a hitch, a hidden tab: not counted)
  { const i=rN%RING; rDt[i]=dtMs; rAt[i]=now; rStill[i]=still ? 1 : 0; rN++; }
  const k=1-Math.exp(-dtMs/700); fi+=(dtMs-fi)*k; drawPart+=(Math.max(0,dtMs-simMs)-drawPart)*k;
  if (tryFrom>=0){   // a step down on trial: the frames at rest over TRY_MS, once it has settled (at most four times that long)
    const t=now-tryAt;
    if (!still) tryMoved=true;
    else if (t>=TRY_SETTLE){ trySum+=dtMs; tryN++; }
    if (!tryMoved && trySum<TRY_MS) return;
    const L0=levels(), got=!tryMoved && tryN>=8 ? trySum/tryN : NaN;
    if (got>tryBefore*TRY_GAIN){   // (no quicker: back, and no step down for a while)
      note(now,L0[level],L0[tryFrom],tryBefore,got,'no gain: back'); setLevel(tryFrom); downBan=now+Math.min(BAN_MAX,BAN_MS*2**fails); fails++;
    }
    else { note(now,L0[tryFrom],L0[level],tryBefore,got,got===got && tryBefore===tryBefore ? 'kept' : 'kept: the camera moved, no telling'); fails=0; }
    tryFrom=-1; slowFor=fastFor=0; return;
  }
  // (over the overview, whose map is drawn at its own lower resolution, quick frames say nothing of the near view's: no step up is
  // counted there, or it would go up over the map and down again at each zoom in, every name made again both ways; a slow frame still
  // counts, since v207)
  const ov=overviewDpr()>0;
  if (fi>SLOW_MS && drawPart>SLOW_DRAW_MS){ slowFor+=dtMs; fastFor=0; }
  else if (fi<FAST_MS && !ov){ fastFor+=dtMs; slowFor=0; }
  else { slowFor=0; fastFor=0; }
  const L=levels();
  if (slowFor>SLOW_FOR && level<L.length-1 && now>downBan){
    if (now-upAt<BACK_MS) upBan=now+BAN_MS;   // (it went up and could not keep up: it stays down a while)
    tryFrom=level; tryBefore=restMean(now,TRY_MS); tryAt=now; trySum=0; tryN=0; tryMoved=false;
    note(now,L[level],L[level+1],tryBefore,fi,'slow: down, on trial');
    setLevel(level+1); downAt=now; slowFor=0;
  } else if (fastFor>FAST_FOR && level>0 && now>upBan && now-downAt>AFTER_DOWN_MS){
    note(now,L[level],L[level-1],fi,drawPart,'fast: up'); setLevel(level-1); upAt=now; fastFor=0;
  }
}
