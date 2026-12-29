/* ---------- the drawing's resolution, fitted to the machine (since v202) ----------
   Every pixel of the screen is drawn every frame, and a sharp screen has many: a Retina or 4K one four times an ordinary one's. Late in a
   big game (the world war: every border lit, thousands of men) a machine that keeps up on an ordinary screen draws a sharp one at half the
   frames or less. So while the frames come too slowly, and the drawing (not the simulation) is what takes their time, the picture is drawn
   at fewer pixels (the screen's 2 to 1.5, to 1, to 0.75 at the least), a step down after SLOW_FOR ms too slow, and stretched to the screen:
   a little softer, the frames back. Each step down is tried: if the frames are not at least a sixth quicker over TRY_MS (a machine whose
   browser stretches the picture slowly, without the graphics card, gains nothing), it goes back and no step down is tried again for BAN_MS.
   Once the frames come quickly for FAST_FOR ms it goes back up a step; if that was too much (slow again within BACK_MS), it stays down for
   BAN_MS. `?res=full` in the address keeps the screen's own resolution. */
import { screenDpr, setRenderDpr } from './camera';

const LEVELS = [2, 1.5, 1, 0.75];
const SLOW_MS = 26, SLOW_DRAW_MS = 20, SLOW_FOR = 2000;   // (frames slower than ~38 a second, at least SLOW_DRAW_MS of each not the simulation's)
const FAST_MS = 18, FAST_FOR = 8000, BACK_MS = 15000, BAN_MS = 300000, AFTER_DOWN_MS = 20000;
const TRY_SETTLE = 800, TRY_MS = 3000, TRY_GAIN = 0.85;
const fixed = typeof location!=='undefined' && /[?&]res=full\b/.test(location.search);
let level=0, fi=16.7, drawPart=12, slowFor=0, fastFor=0, downAt=-1e9, upAt=-1e9, upBan=0, downBan=0, seenDpr=0;
let tryFrom=-1, tryBefore=0, tryAt=0, trySum=0, tryN=0;

/** The levels for this screen: its own resolution first, then each lower one. */
function levels(){ const d=screenDpr(); return [d, ...LEVELS.filter(l => l<d-0.01)]; }
const setLevel = (l: number) => { level=l; setRenderDpr(l ? levels()[l] : 0); };
/** The resolution the picture is drawn at now (screen pixels to a CSS pixel). */
export const renderDpr = () => levels()[Math.min(level,levels().length-1)];
/** Lets the frame go by: `dtMs` since the last, `simMs` of it the simulation's; `playing`: a game on screen (the menus are never cut). */
export function qualityFrame(now: number, dtMs: number, simMs: number, playing: boolean){
  if (fixed) return;
  const d=screenDpr(); if (d!==seenDpr){ seenDpr=d; setLevel(0); slowFor=fastFor=0; tryFrom=-1; }   // (another screen: its own levels)
  if (!playing || dtMs>250 || document.hidden){ slowFor=fastFor=0; return; }   // (a hitch, a hidden tab: not counted)
  const k=1-Math.exp(-dtMs/700); fi+=(dtMs-fi)*k; drawPart+=(Math.max(0,dtMs-simMs)-drawPart)*k;
  if (tryFrom>=0){   // a step down on trial: the frames over TRY_MS, once it has settled
    const t=now-tryAt;
    if (t>=TRY_SETTLE){ trySum+=dtMs; tryN++; }
    if (t<TRY_SETTLE+TRY_MS) return;
    if (trySum/Math.max(1,tryN)>tryBefore*TRY_GAIN){ setLevel(tryFrom); downBan=now+BAN_MS; }   // (no quicker: back, and left so)
    tryFrom=-1; slowFor=fastFor=0; return;
  }
  if (fi>SLOW_MS && drawPart>SLOW_DRAW_MS){ slowFor+=dtMs; fastFor=0; }
  else if (fi<FAST_MS){ fastFor+=dtMs; slowFor=0; }
  else { slowFor=0; fastFor=0; }
  const L=levels();
  if (slowFor>SLOW_FOR && level<L.length-1 && now>downBan){
    if (now-upAt<BACK_MS) upBan=now+BAN_MS;   // (it went up and could not keep up: it stays down a while)
    tryFrom=level; tryBefore=fi; tryAt=now; trySum=0; tryN=0;
    setLevel(level+1); downAt=now; slowFor=0;
  } else if (fastFor>FAST_FOR && level>0 && now>upBan && now-downAt>AFTER_DOWN_MS){
    setLevel(level-1); upAt=now; fastFor=0;
  }
}
