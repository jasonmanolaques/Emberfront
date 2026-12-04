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
import { $ } from './dom';

const panel=$('research'), rate=$('rRate');
// what each tier brings, by topic and tier
const NEXT = [
  ['', '', 'Stone houses: room for 2 people, 3× as hard to burn. Needs a builders guild.', 'Manors: room for 3 people, 6× as hard to burn as a hovel.'],
  ['', '', 'Villagers pay 15% more tax.', 'Villagers pay 30% more tax.'],
  ['', '', 'Reinforced soldiers: 10 hit points, 1.5 damage. Needs a blacksmith.', 'Heavy armour: 15 hit points, 2 damage.'],
  ['', '', 'Builders can rebuild watchtowers to shoot every 3.5 s for 3 damage and take 30 blows (20 stone, 8 wood).', 'Builders can rebuild them to shoot every 3 s for 4 damage and take 40 blows (40 stone, 16 wood).'],
  ['', '', 'The castle shoots twice every 3.5 s for 3 damage and takes 400 blows; every watchtower of yours shoots 40% faster.', 'The castle shoots twice every 3 s for 4 damage and takes 600 blows; every watchtower of yours shoots 40% faster again.'],
  ['', '', 'Plantations, quarries and copper mines side by side join in pairs: 3 a 30 s instead of 2 apart.', 'Four in a square join into one: 8 a 30 s instead of 4 apart.'],
  ['', '', 'Hospitals (urban development): 8% of the soldiers who fall are only wounded, and doctors carry them to a bed and heal them.', 'Better care: 12% of the soldiers who fall are only wounded.', 'Best care: 20% of the soldiers who fall are only wounded.'],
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
  rate.textContent = me.labs ? `${me.labs} station${me.labs>1?'s':''} · ${pts} point${pts>1?'s':''} a second` : 'No research station standing: research has stopped';
  for (const o of topics){
    const done=maxed(me,o.t), need=xpNeeded(me,o.t), have=me.xp[o.t]/10, on=me.study===o.t && !done;
    o.root.classList.toggle('on', on); o.root.classList.toggle('done', done);
    o.button.setAttribute('aria-pressed', String(on)); o.button.disabled=done;
    o.button.querySelector('.tname')!.textContent=TOPIC_NAME[o.t];
    const med=o.t===R_MEDICS, step=me.tier[o.t]-1;   // (field medics counts from its first step: tier 2 is its tier 1)
    o.tier.textContent = med ? (step<1 ? (on ? 'Studying' : 'Not learned') : 'Tier '+step+(done ? ' · complete' : on ? ' · studying' : '')) : 'Tier '+me.tier[o.t]+(done ? ' · complete' : on ? ' · studying' : '');
    o.bar.style.width=(done ? 100 : Math.min(100,have/need*100))+'%';
    o.count.textContent = done ? `Tier ${med ? TOPIC_MAX[o.t]-1 : TOPIC_MAX[o.t]} reached` : `${Math.floor(have)} / ${need}`;
    o.note.textContent = done ? 'Fully researched.' : `${med ? 'Brings' : 'Next'}: ${NEXT[o.t][me.tier[o.t]+1]}`;
  }
}
