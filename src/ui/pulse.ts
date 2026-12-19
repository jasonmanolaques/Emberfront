/* ---------- the pulses of a border (since v189) ----------
   The war bar's offers and the answers to them, a threat's box and the banner pulse their border (an answer its whole face) in four steps a
   cycle: the colour, half way, the other colour, half way again. The step is an attribute on what holds them, set here from the frame when it
   changes (style.css picks the colours by it): four times a cycle. They were CSS animations before, and an animation, stepped or not, run by the
   compositor or not, has the page work out its element's style again every frame it runs: sixty times a second for as long as an offer stood. */
import { $ } from './dom';

const wars=$('wars'), banner=$('banner');
let p10=-1, p12=-1, p16=-1;
/** The steps at the time `now` (ms): a 1 s cycle (an answer), 1.2 s (an offer, a threat), 1.6 s (the banner). */
export function pulseTick(now: number){
  const a=Math.floor(now/250)&3, b=Math.floor(now/300)&3, c=Math.floor(now/400)&3;
  if (a!==p10 && wars.firstChild){ p10=a; wars.dataset.p10=String(a); }
  if (b!==p12 && wars.firstChild){ p12=b; wars.dataset.p12=String(b); }
  if (c!==p16 && !banner.hidden){ p16=c; banner.dataset.p16=String(c); }
}
