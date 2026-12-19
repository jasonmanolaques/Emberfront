/* ---------- barracks panel: opened by clicking a barracks ----------
   Its army (at the barracks over its room, and away), the army by tier, and the armour: worn by
   its soldiers and waiting on the racks, and what the blacksmith is doing about it. */
import { PLAYER, PS, B_BARRACKS, GAME_SPEED } from '../core/constants';
import { W, pType, pOwner } from '../sim/state';
import { unitAt, armorWanted, armorOf, racksOf, storedOf, bestArmor, smithsOf, TIER_NAME, UNIT_SIZE } from '../sim/army';
import { client } from '../client';
import { A_HOME, A_MARCH, A_HOLD, A_BATTLE, O_ATTACK, O_DEFEND, O_RETURN, O_RETREAT } from '../sim/war';
import { regionName } from '../sim/regions';
import { drawIcon } from '../render/sprites';
import { styleOf } from '../render/style';
import { armyName } from './armies';
import { closeDiplomacy, diplomacyOpen } from './diplomacy';
import { closeResearch } from './research';
import { $, txt } from './dom';

const panel=$('army');
let plot=-1;   // a plot of the barracks shown

export const armyOpen = () => !panel.hidden;
export function openArmy(q: number){
  const c=$('aIcon') as HTMLCanvasElement; c.width=PS; c.height=PS; drawIcon(c.getContext('2d')!,B_BARRACKS,styleOf(PLAYER));
  if (diplomacyOpen()) closeDiplomacy();
  closeResearch();
  plot=q; client.barracks=q; panel.hidden=false; refreshArmy();
}
export function closeArmy(){ panel.hidden=true; plot=-1; client.barracks=-1; }
$('aClose').addEventListener('click', closeArmy);

/** What this barracks' army is doing out there. */
function fieldReport(key: number){
  const x=W.armies.find(x => x.o===PLAYER && x.plots.includes(key));
  return x ? armyStatus(x) : 'At home';
}
/** A line on what army x is doing. */
export function armyStatus(x: import('../sim/state').Army){
  const r=x.goal ? regionName(x.goal) : '', men=`${x.men} men`;
  const wait='';
  if (x.host>=0){ const H=W.armies.find(a => a.id===x.host); return `${x.lent.length} men · with another army${H && H.mode===A_BATTLE ? ' in battle' : ''}`; }
  return armyLine(x,r,men)+wait;
}
function armyLine(x: import('../sim/state').Army, r: string, men: string){
  if (x.mode===A_HOME) return 'At home';
  if (x.mode===A_BATTLE) return `${men} · in battle${r ? ` for ${r}` : ''}`;
  if (x.order===O_RETURN) return `${men} · going home`;
  if (x.order===O_RETREAT) return `${men} · ${x.enemy ? 'retreating' : 'falling back'}${r ? ` to ${r}` : ''}`;
  if (x.mode===A_MARCH) return `${men} · ${x.order===O_ATTACK ? 'attacking' : x.order===O_DEFEND && x.enemy ? 'defending' : 'marching to'} ${r}`;
  if (x.mode===A_HOLD) return x.order===O_ATTACK ? `${men} · taking ${r}` : x.order===O_DEFEND ? `${men} · holding ${r}` : `${men} · idle`;
  return men;
}
const ARMOR_NAME = ['', 'padded', 'reinforced', 'heavy'];
const pieces = (n: number[]) => [3,2,1].filter(t => n[t]).map(t => `${n[t]} ${ARMOR_NAME[t]}`).join(' · ') || 'none';

/** Brings the panel up to date (cheap; skipped while it is closed). */
export function refreshArmy(){
  if (panel.hidden) return;
  const me=W.nations[PLAYER], u=unitAt(plot);
  if (!me || !u || pType[plot]!==B_BARRACKS || pOwner[plot]!==PLAYER){ closeArmy(); return; }
  txt($('aName'),armyName(me,u));
  txt($('aHome'),`${u.home}/${u.cap}`);
  txt($('aAway'),String(u.members.length-u.home));
  txt($('aMods'),String(u.plots.length));
  txt($('aField'),fieldReport(u.key));
  txt($('aTiers'),[1,2,3].map(t => `${t===1 ? u.tiers[1]-u.archers : u.tiers[t]} ${TIER_NAME[t]}`).join(' · ')+(u.archCap ? ` · ${u.archers}/${u.archCap} archers` : ''));
  const worn=[0,0,0,0]; for (const h of u.members) worn[armorOf(h)]++;
  txt($('aWorn'),pieces(worn));
  txt($('aRacks'),`${storedOf(u)}/${racksOf(u)}`+(storedOf(u) ? ` · ${pieces(u.stored)}` : ''));
  txt($('aFree'),String(Math.max(0,racksOf(u)-storedOf(u))));
  const want=armorWanted(me,u,[0,0,0,0]), smiths=smithsOf(u).length, full=storedOf(u)>=racksOf(u);
  txt($('aSmith'), !me.smithies ? 'Build a blacksmith for armour.'
    : !smiths ? 'No blacksmith in range.'
    : want ? `${smiths} blacksmith${smiths>1 ? 's' : ''} ${full ? 'replacing old armour with' : 'forging'} ${ARMOR_NAME[want]} armour.`
    : bestArmor(me)<3 ? 'Racks full. Research infantry for better armour.'
    : 'Racks full of the best armour.');
  let patrol=0; for (let i=0, H=W.humans; i<H.length; i++){ const h=H[i]; if (h.o===PLAYER && h.kind===1 && h.base<0) patrol++; }   // (counted: a list of them made five times a second before)
  txt($('aNote'),(patrol ? `${patrol} without barracks. ` : '')+`Build barracks next to it to grow this army (+${UNIT_SIZE} each).`);
}
