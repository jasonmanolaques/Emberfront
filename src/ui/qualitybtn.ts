/* ---------- the picture's quality, the player's choice (since v206) ----------
   The title's button beside the language's: Auto (the resolution fitted to the machine as the frames go: render/quality.ts), High (always
   the screen's own, the sharpest), Low (half of it: the most frames). Each click the next; kept in this browser. */
import { $ } from './dom';
import { QUALITIES, qualityChoice, setQuality, type Quality } from '../render/quality';

const LABEL: Record<Quality, string> = { auto:'Auto', high:'High', low:'Low' };
const ABOUT: Record<Quality, string> = {
  auto:'Picture quality: Auto. Sharp while the frames keep up, softer when they don\'t',
  high:'Picture quality: High. Always the screen\'s own sharpness, whatever the frames',
  low:'Picture quality: Low. Fewer pixels, more frames a second',
};
function show(){
  const q=qualityChoice(), b=$('qualBtn');
  $('qualCur').textContent=LABEL[q];
  b.title=ABOUT[q]; b.setAttribute('aria-label',ABOUT[q]);
}
export function setupQualityButton(){
  const b=document.getElementById('qualBtn'); if (!b) return;
  show();
  b.onclick=() => { const q=qualityChoice(); setQuality(QUALITIES[(QUALITIES.indexOf(q)+1)%QUALITIES.length]); show(); };
}
