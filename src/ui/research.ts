/* ---------- research panel: opened by clicking a research station ----------
   One button per topic with its tier and a progress bar below; the topic being studied is lit.
   Clicking the other topic switches to it (progress made on each is kept). */
import { PLAYER, PS, B_RESEARCH, GAME_SPEED } from '../core/constants';
import { W } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { R_HOUSING, R_TAXES, R_INFANTRY, R_TOWERS, R_CASTLE, R_GATHER, R_MEDICS, TOPIC_NAME, TOPIC_MAX, XP_PER_STATION, xpNeeded, maxed } from '../sim/research';
import { drawIcon } from '../render/sprites';
import { styleOf } from '../render/style';
import { closeDiplomacy, diplomacyOpen } from './diplomacy';
import { $, txt } from './dom';

const panel=$('research'), rate=$('rRate');
// what each tier brings, by topic and tier
const NEXT = [
  ['', '', 'Stone houses: 2 beds. Needs a guild.', 'Manors: 3 beds.'],
  ['', '', '+15% tax.', '+30% tax.'],
  ['', '', 'Blacksmiths forge reinforced armour.', 'Blacksmiths forge heavy armour.'],
  ['', '', '', ''],
  ['', '', 'Fortress: 200 HP, garrison 20.', 'Citadel: 300 HP, garrison 30.'],
  ['', '', 'Resource buildings join in pairs.', 'Resource buildings join in fours.'],
  ['', '', 'Hospitals: save 8% of the fallen.', 'Save 12% of the fallen.', 'Save 20% of the fallen.'],
];
const ROWS: Record<number, string> = { [R_HOUSING]:'rHousing', [R_INFANTRY]:'rInfantry', [R_TOWERS]:'rTowers', [R_CASTLE]:'rCastle', [R_GATHER]:'rGather', [R_TAXES]:'rTaxes', [R_MEDICS]:'rMedics' };
const topics=[R_HOUSING, R_INFANTRY, R_CASTLE, R_GATHER, R_TAXES, R_MEDICS].map(   // (no watchtowers topic since v125: the castle's research speeds them)
  t => {
  const root=$(ROWS[t]);
  const button=root.querySelector('button')!, tier=root.querySelector('.ttier') as HTMLElement, bar=root.querySelector('.tbar i') as HTMLElement,
    count=root.querySelector('.tbar span') as HTMLElement, note=root.querySelector('.tnote') as HTMLElement;
  button.addEventListener('click', () => { queueCommand({ type:'research', nation:PLAYER, topic:t }); });
  return { t, root, button, tier, bar, count, note };
});

export const researchOpen = () => !panel.hidden;
export function openResearch(){
  const c=$('rIcon') as HTMLCanvasElement; c.width=2*PS; c.height=PS; drawIcon(c.getContext('2d')!,B_RESEARCH,styleOf(PLAYER));
  if (diplomacyOpen()) closeDiplomacy();
  $('army').hidden=true;
  panel.hidden=false; refreshResearch();
}
export function closeResearch(){ panel.hidden=true; }
$('rClose').addEventListener('click', closeResearch);

/** Brings the panel up to date with the player's research (cheap; skipped while it is closed). */
export function refreshResearch(){
  const me=W.nations[PLAYER]; if (panel.hidden || !me) return;
  const pts=me.labs*XP_PER_STATION*GAME_SPEED;   // (per real second)
  txt(rate,me.labs ? `${pts}/s` : 'Build a research station');   // (the words in place, since v189: each written anew every look before, five times a second)
  for (const o of topics){
    const done=maxed(me,o.t), need=xpNeeded(me,o.t), have=me.xp[o.t]/10, on=me.study===o.t && !done;
    o.root.classList.toggle('on', on); o.root.classList.toggle('done', done);
    o.button.setAttribute('aria-pressed', String(on)); o.button.disabled=done;
    txt(o.button.querySelector('.tname')!,TOPIC_NAME[o.t]);
    const med=o.t===R_MEDICS, step=me.tier[o.t]-1;   // (field medics counts from its first step: tier 2 is its tier 1)
    txt(o.tier,med ? (step<1 ? (on ? 'Studying' : 'Not learned') : 'Tier '+step+(done ? ' · complete' : on ? ' · studying' : '')) : 'Tier '+me.tier[o.t]+(done ? ' · complete' : on ? ' · studying' : ''));
    const sx=`scaleX(${Math.round((done ? 1 : Math.min(1,have/need))*1000)/1000})`; if (o.bar.style.transform!==sx) o.bar.style.transform=sx;   // (a scale since v189: a width before, laid out again every step it moved)
    txt(o.count,done ? `Tier ${med ? TOPIC_MAX[o.t]-1 : TOPIC_MAX[o.t]} reached` : `${Math.floor(have)} / ${need}`);
    txt(o.note,done ? 'Fully researched.' : `${med ? 'Brings' : 'Next'}: ${NEXT[o.t][me.tier[o.t]+1]}`);
  }
}
