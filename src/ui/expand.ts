/* ---------- settling land: a click on unclaimed ground opens a small menu right there ----------
   25%, 50%, 75% or 100% of the treasury goes into settling the region clicked (since v97 a region at a time: it must border the
   kingdom's land; the border spreads over that region only, and what is left comes back once it is full). Below, the
   a single ⚓ button for a naval settlement: it asks for the coast to land on, and then the same choice of how
   much gold the ship carries over the sea; the border begins where it lands. */
import { W } from '../sim/state';
import { PLAYER, NAVAL } from '../core/constants';
import { fmt } from '../core/util';
import { playerAttack, startNavalSettle, settleBySea } from '../game';
import { hasLandOn, basesOf } from '../sim/naval';
import { $, tip, uiScale, isPhone } from './dom';
import { region, RG } from '../sim/regions';
import { settleProblem, touchesOpen } from '../sim/territory';

const menu=$('expand'), land=$('exLand'), seaBtn=$('exSeaBtn') as HTMLButtonElement;
let tile=-1, sea=false;   // the tile clicked, and whether the menu is the naval settlement's (the coast chosen) or the land's

export const expandOpen = () => !menu.hidden;
function place(x: number, y: number){
  const g=$('game').getBoundingClientRect(), m=menu.getBoundingClientRect();   // (on screen: the panel is drawn at uiScale(), so its left and top are set in its own units)
  menu.style.left=Math.max(8,Math.min(g.width-m.width-8,x-g.left-m.width/2))/uiScale()+'px';
  let top=y-g.top-m.height-12;   // (over the finger)
  if (isPhone()){ const tb=$('topbar'), under=tb.hidden ? 8 : tb.getBoundingClientRect().bottom-g.top+6; if (top<under) top=y-g.top+30; }   // (on a phone, no room there under the goods: under the finger; since v194)
  menu.style.top=Math.max(8,Math.min(g.height-m.height-8,top))/uiScale()+'px';
}
/** Opens the menu for unclaimed tile t at (x, y): page pixels where the player clicked. */
export function openExpand(t: number, x: number, y: number){
  const me=W.nations[PLAYER]; if (!me) return;
  tile=t; sea=false; menu.hidden=false; seaBtn.hidden=!NAVAL;
  // the border settles land it touches: land on a landmass where the kingdom has none can only be settled by sea
  const r=region[t], here=hasLandOn(PLAYER,t), why=r ? settleProblem(PLAYER,r) : !here ? 'Not reachable' : null, byBoat=!!r && !why && !touchesOpen(PLAYER,r);
  for (const b of land.querySelectorAll<HTMLButtonElement>('button[data-r]')){ const g=me.gold*+b.dataset.r!; tip(b,why ?? `${fmt(g)} ducats`); b.disabled=g<2 || !!why; }
  // by sea: a naval base, and a ship of the fleet; the one button asks for the coast to land on, and the gold after it
  const noSea = !basesOf(me).length ? 'Needs a naval base' : me.fleet<1 ? 'Needs a ship' : null;
  seaBtn.disabled=me.gold<2 || !!noSea; tip(seaBtn,noSea ?? 'Settle by sea');
  $('exTitle').textContent = me.gold<2 ? 'Not enough ducats' : why ?? (byBoat ? `⛵ Settle ${RG.names[r]}` : `Settle ${r ? RG.names[r] : 'here'}`);
  land.classList.toggle('off',!!why);
  place(x,y);
}
/** The coast a ship is to land on is chosen (tile t): how much of the gold goes with it. */
export function openExpandSea(t: number, x: number, y: number){
  const me=W.nations[PLAYER]; if (!me) return;
  tile=t; sea=true; menu.hidden=false; seaBtn.hidden=true;
  for (const b of land.querySelectorAll<HTMLButtonElement>('button[data-r]')){ const g=me.gold*+b.dataset.r!; tip(b,`Send a ship with ${fmt(g)} ducats`); b.disabled=g<2; }
  $('exTitle').textContent='⚓ Naval settlement: spend of your ducats'; land.classList.remove('off');
  place(x,y);
}
export function closeExpand(){ menu.hidden=true; tile=-1; sea=false; }
menu.addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return;
  if (b===seaBtn){ closeExpand(); startNavalSettle(); return; }
  const ratio=+b.dataset.r!;
  if (sea && tile>=0) settleBySea(tile,ratio);
  else if (tile>=0) playerAttack(tile,ratio);
  closeExpand();
});
