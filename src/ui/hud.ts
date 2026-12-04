/* ---------- HUD: kingdom card, leaderboard, attack chips, log, toasts, end card ---------- */
import { FIELD_FARMS, PLAYER, TICK, UNPAID_TICKS, GAME_SPEED } from '../core/constants';
import { fmt, fmtTime } from '../core/util';
import { HUMAN_EVERY, FARM_BONUS, BED_BONUS, FOUND_TICKS, foundBonus, humanRate, houseBonus, professionals, soldierMax } from '../sim/population';
import { setSoldierShare } from '../game';
import { W, pType, pOwner, pBurn, occ, pCenter, type Nation } from '../sim/state';
import { PRODUCES, PRODUCE_TICKS, gatherTier } from '../sim/buildings';
import { RG } from '../sim/regions';
import { allied, atWar, WORKS_YIELD } from '../sim/war';
import { client } from '../client';
import { updateWarChips, refreshDiplomacy } from './diplomacy';
import { refreshResearch } from './research';
import { refreshArmy } from './army';
import { units } from '../sim/army';
import { refreshNaval } from './naval';
import { refreshCommand } from './command';
import { flagCSS } from '../render/flags';
import { $ } from './dom';
import { paid, incomeParts } from '../sim/sim';
import { coalitions } from '../sim/pacts';

export const ui={ meGold:$('meGold'), meRate:$('meRate'), meLand:$('meLand'), meHouses:$('meHouses'), meStrength:$('meStrength'),
  meVillagers:$('meVillagers'), meTax:$('meTax'), meLandTax:$('meLandTax'), meBoost:$('meBoost'), meBoostRow:$('meBoostRow'), meSoldCost:$('meSoldCost'), meMilCost:$('meMilCost'), meMilCostRow:$('meMilCostRow'), meWages:$('meWages'), meHomeless:$('meHomeless'), meSoldiers:$('meSoldiers'), meMilitia:$('meMilitia'), meMilitiaRow:$('meMilitiaRow'), meTraining:$('meTraining'), 
  soldiers:$('soldiers') as HTMLInputElement, soldiersHint:$('soldiersHint'),
  clock:$('clock'), board:$('board'), boardList:$('boardList'), coalHead:$('coalHead'), coalList:$('coalList'), attacks:$('attacks'), log:$('log'), toast:$('toast'), tip:$('tip'), banner:$('banner') };

let lastBoard=0;
export function updateHUD(now: number){
  const me=W.nations[PLAYER]; if (!me) return;
  const landCount=W.landCount, pros=professionals(me);
  ui.meGold.textContent=fmt(me.gold); const inc=me.alive?me.income:0;
  ui.meRate.textContent=(inc<0?'':'+')+(inc*GAME_SPEED).toFixed(1)+'/s'; ui.meRate.classList.toggle('neg',inc<0); ui.meGold.classList.toggle('neg',me.gold<0);
  // soldiers' wages, and what happens when they go unpaid
  ui.meWages.hidden=!paid(me) || me.gold>=0;
  ui.meWages.textContent = me.unpaid<UNPAID_TICKS ? `No gold for wages: soldiers desert in ${Math.ceil((UNPAID_TICKS-me.unpaid)*TICK/GAME_SPEED)}s` : `Unpaid soldiers are deserting, one every ${+(3/GAME_SPEED).toFixed(1)} s`;
  // what the income is made of
  const parts=incomeParts(me), signed=(v: number) => (v<0 ? '−' : '+')+Math.abs(v*GAME_SPEED).toFixed(1);   // (per real second)
  ui.meTax.textContent=signed(parts.tax); ui.meLandTax.textContent=signed(parts.land);
  ui.meBoostRow.hidden=!me.minters && !me.markets; ui.meBoost.textContent=signed(parts.boost);
  { const nm=document.getElementById('meBoostName'); if (nm) nm.textContent=me.minters && me.markets ? 'Minters, markets' : me.markets ? `Markets (${me.markets})` : 'Minters'; }
  ui.meSoldCost.textContent=signed(-parts.soldiers); ui.meSoldCost.classList.toggle('neg',parts.soldiers>0);
  { const row=document.getElementById('meDraftRow'), dd=document.getElementById('meDraft'); if (row && dd){ row.hidden=parts.draft<=0; dd.textContent=signed(-parts.draft); dd.classList.toggle('neg',parts.draft>0); } }
  { const row=document.getElementById('meTowerCostRow'), dd=document.getElementById('meTowerCost'); if (row && dd){ row.hidden=!parts.towers; dd.textContent=signed(-parts.towers); dd.classList.toggle('neg',parts.towers>0); } }
  ui.meMilCostRow.hidden=!me.called; ui.meMilCost.textContent=signed(-parts.militia); ui.meMilCost.classList.toggle('neg',parts.militia>0);
  ui.meLand.textContent=(me.tiles/landCount*100).toFixed(1)+'%';
  ui.meHouses.textContent=String(me.houses);
  const sub=[me.beds>me.houses ? `room for ${me.beds}` : '', me.abandoned ? `${me.abandoned} empty` : ''].filter(Boolean).join(' · ');
  if (sub){ const sp=document.createElement('small'); sp.textContent=sub; ui.meHouses.append(sp); } ui.meStrength.textContent=fmt(me.strength);
  topBar(me);
  ui.meHomeless.hidden=!me.unhoused && !me.beggars;   // (only those who have been without a home for a while, and are not off to build one)
  ui.meHomeless.textContent=`${me.unhoused} homeless${me.beggars?` · ${me.beggars} begging`:''} · homeless villagers pay no tax`;
  { const open=$('meJobsCell').getAttribute('aria-expanded')==='true', box=$('meJobs'); box.hidden=!open;
    if (open){ const rows: [string, number][]=[['Builders',me.jobs[0]],['Blacksmiths',me.jobs[1]],['Doctors',me.jobs[2]],['Scholars',me.jobs[4]]].filter(r => (r[1] as number)>0) as [string, number][];
      const html=rows.length ? rows.map(r => `<span>${r[0]}<b>${r[1]}</b></span>`).join('') : '<span class="none">No villager has a trade yet: build a builders guild, blacksmith, hospital or research station</span>';
      if (box.dataset.h!==html){ box.dataset.h=html; box.innerHTML=html; } } }
  ui.meVillagers.textContent=String(Math.max(0,me.villagers-pros)); $('meJobsN').textContent=String(pros); ui.meSoldiers.textContent=String(me.soldiers-me.militia);
  ui.meMilitia.textContent=me.called ? `${me.militia} (${me.called} called up)` : String(me.militia); ui.meMilitiaRow.hidden=!me.militia; ui.meTraining.textContent=String(me.training);
  const people=me.villagers+me.soldiers+me.beggars, perTick=humanRate(me,people), bedsB=BED_BONUS*me.beds, empty=houseBonus(me,people)-bedsB;
  void perTick; void empty;
  // without a barracks nobody can be trained: the hint says so
  ui.soldiers.disabled=!me.alive; ui.soldiersHint.hidden=!me.alive || me.barracks>0;
  // the slider stops short of the professionals (the blue part), unless the lock is open
  { const people=me.villagers+me.soldiers, cap=me.draftAll ? 1 : Math.floor(soldierMax(me)*100)/100;
    const blk=$('soldierBlock'), lock=$('soldierLock');
    blk.style.width=people ? `calc((100% - 14px) * ${(pros/people).toFixed(4)} + 7px)` : '0'; blk.hidden=!pros;
    lock.setAttribute('aria-pressed',String(me.draftAll)); lock.textContent=me.draftAll ? '🔓' : '🔒';
    if (me.alive && +ui.soldiers.value/100>cap+0.004) setSoldierShare(cap);
    // the mark: the share of the people that would fill every place in the barracks
    const fill=$('soldierFill'), room=(units[PLAYER] ?? []).reduce((k,u) => k+u.cap,0), pct=people ? Math.min(1,room/people) : 0;
    fill.hidden=!me.alive || !room;
    if (room){ fill.style.left=`calc((100% - 14px) * ${pct.toFixed(4)} + 7px)`; fill.dataset.pct=`${Math.round(pct*100)}%`; fill.title=`${Math.round(pct*100)}% of your people would fill every place in your barracks (${room} soldiers)${pct>=1 ? ': more than all of them' : ''}`; } }
  ui.clock.textContent=fmtTime(W.simTime/GAME_SPEED);
  if (now-lastBoard>450){
    lastBoard=now;
    const list=W.nations.slice(1).sort((a,b)=>(+b.alive - +a.alive)||(b.tiles-a.tiles));
    // (since v125 the overview map widens the board: more kingdoms, by land, and the coalitions)
    const wide=client.overview>=0.5 && client.state==='play', top=wide ? 10 : 6;
    ui.board.classList.toggle('wide',wide);
    let html='', shown=0;
    for (const n of list){
      const you=n.id===PLAYER;
      if (shown>=top && !you) continue; if (!n.alive && !you) continue;
      shown++;
      const rel=allied(PLAYER,n.id) ? ' ally' : atWar(PLAYER,n.id) ? ' war' : '';
      html+=`<li class="${you?'you':''}${n.alive?'':' dead'}${rel}"><i class="flag" style="${flagCSS(n.code)}"></i><span class="nm">${n.name}${you ? ' (you)' : ''}</span><span class="tr">${fmt(n.strength)}</span><span class="pc">${(n.tiles/landCount*100).toFixed(1)}%</span></li>`;
    }
    ui.boardList.innerHTML=html;
    let ch='';
    if (wide){
      const C=coalitions();
      if (client.coalView && !C.some(c => c.key===client.coalView)) client.coalView=0;
      for (const c of C){
        const on=c.key===client.coalView, mine=c.members.includes(PLAYER);
        const flags=c.members.slice(0,8).map(o => `<i class="flag" style="${flagCSS(W.nations[o].code)}" title="${esc(W.nations[o].name)}"></i>`).join('')+(c.members.length>8 ? `<em>+${c.members.length-8}</em>` : '');
        ch+=`<li><button type="button" class="coal${on ? ' on' : ''}${mine ? ' you' : ''}" data-coal="${c.key}" aria-pressed="${on}" title="${on ? 'Back to the map' : 'Show this coalition on the map'}"><span class="cn">${esc(c.name)}</span><span class="cf">${flags}</span><span class="tr">⚔ ${fmt(c.strength)}</span></button></li>`;
      }
      if (!ch) ch='<li class="none">No alliances yet</li>';
    }
    ui.coalHead.hidden=!wide; ui.coalList.hidden=!wide;
    if (ui.coalList.dataset.h!==ch){ ui.coalList.dataset.h=ch; ui.coalList.innerHTML=ch; }
    // (the armies panel below the board moves down while the board is wide, on a wide screen; on a phone both sit elsewhere)
    const cmd=$('command'), deskTop=!matchMedia('(max-width:640px)').matches && !document.body.classList.contains('phone');
    if (wide && deskTop && !ui.board.hidden){ const top=ui.board.offsetTop+ui.board.offsetHeight+10; cmd.style.top=`${top}px`; cmd.style.maxHeight=`calc(100% - ${top}px - 220px)`; }
    else if (cmd.style.top){ cmd.style.top=''; cmd.style.maxHeight=''; }
    let ah='';
    for (const A of W.attacks){ if (A.done || A.att!==PLAYER) continue; const d=W.nations[A.def];
      ah+=`<span class="chip"><i ${A.def ? `class="flag" style="${flagCSS(d.code)}"` : 'style="background:#cfc6a8"'}></i>${A.def?d.name:A.reg ? `Settling ${RG.names[A.reg]}` : 'Unclaimed land'} · ${fmt(A.gold)} gold</span>`; }
    for (const b of W.boats){ if (b.o!==PLAYER) continue; ah+=`<span class="chip"><i style="background:#cfc6a8"></i>⛵ Sailing to ${RG.names[b.r]} · ${fmt(b.gold)} gold</span>`; }
    ui.attacks.innerHTML=ah;
  }
  // each panel on its own: one that fails can't leave the others (the war chips, say) frozen as they were
  for (const f of [updateWarChips, refreshDiplomacy, refreshResearch, refreshArmy, refreshNaval, refreshCommand]){
    try { f(); } catch (e){ if (!failed.has(f)){ failed.add(f); console.error(e); } }
  }
}
const failed=new Set<() => void>();

export function log(text: string, kind?: string){
  const d=document.createElement('div'); d.className='entry'+(kind?' '+kind:''); d.textContent=text;
  ui.log.prepend(d); const es=ui.log.querySelectorAll('.entry'); if (es.length>4) es[es.length-1].remove();
  setTimeout(()=>d.remove(),9500);
}
let toastTimer=0;
export function toast(text: string){ ui.toast.textContent=text; ui.toast.hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>ui.toast.hidden=true,2200); }

export function showHUD(on: boolean){ for (const id of ['me','board','bar','topbar']) $(id).hidden=!on; if (!on){ $('tbPopMenu').hidden=true; $('tbPop').setAttribute('aria-expanded','false'); } }
/** The top bar: your people and how much faster than the base rate new villagers come (its menu: each thing that speeds them up), and the
    three goods, each with what your buildings and works make of it in a minute on the clock. */
function topBar(me: Nation){
  const people=me.villagers+me.soldiers+me.beggars, farms=FARM_BONUS*(me.farms+FIELD_FARMS*me.fields), beds=BED_BONUS*me.beds, empty=houseBonus(me,people)-beds, found=foundBonus(me), total=farms+beds+empty+found;
  $('tbPopN').textContent=fmt(people); $('tbPopR').textContent=`+${Math.round(total*100)}%`; $('tbPopR').classList.toggle('zero',total<0.005);
  const made=[0,0,0];
  for (const q of me.blds){ const out=PRODUCES[pType[q]]; if (out && pOwner[q]===me.id && pBurn[q]<=0 && !occ[pCenter[q]]) made[out[0]]+=out[1][gatherTier(q)]; }
  for (let r=1;r<RG.n;r++) if (RG.site[r]>=0 && RG.res[r]<3 && (W.rOcc[r] || W.rOwner[r])===me.id) made[RG.res[r]]+=WORKS_YIELD;
  for (let g=0;g<3;g++) made[g]+=1;   // (the kingdom's own 1 of each every 30 s, since v111)
  const perMin=60/(PRODUCE_TICKS*TICK/GAME_SPEED);   // (cycles in a minute on the clock)
  ['tbWood','tbStone','tbCopper'].forEach((id,g) => { $(id).textContent=fmt(me.stock[g]); const r=$(id+'R'); r.textContent=`+${fmt(made[g]*perMin)}/min`; r.classList.toggle('zero',!made[g]); });
  const menu=$('tbPopMenu'); if (menu.hidden) return;
  const pct=(v: number) => `+${+(v*100).toFixed(1)}%`, every=HUMAN_EVERY*TICK/GAME_SPEED, next=me.capTile>=0 ? Math.max(0,(HUMAN_EVERY-me.humanProg)/humanRate(me,people)*TICK/GAME_SPEED) : -1;
  const html=`<div class="row"><span>People</span><b style="color:#e9eef3">${fmt(people)}</b></div>`
    +`<div class="note">Base rate: a new villager every ${every} s. What speeds it up:</div>`
    +`<div class="row"><span>Farms (${me.farms}${me.fields ? ` + ${me.fields} farmland × 4` : ""} × 3%)</span><b>${pct(farms)}</b></div>`
    +`<div class="row"><span>Empty homes (beds nobody uses)</span><b>${pct(empty)}</b></div>`
    +`<div class="row"><span>Home capacity (${me.beds} beds × ${+(BED_BONUS*100).toFixed(1)}%)</span><b>${pct(beds)}</b></div>`
    +(found ? `<div class="row"><span>New settlement (${Math.ceil((FOUND_TICKS-(W.tickN-me.foundAt))*TICK/GAME_SPEED)} s left)</span><b>${pct(found)}</b></div>` : '')
    +`<div class="row tot"><span>Total</span><b>${pct(total)}</b></div>`
    +`<div class="note">${next<0 ? 'No capital: no new villagers' : `Next villager in ${next.toFixed(1)} s (one every ${(every/(1+total)).toFixed(1)} s)`}</div>`;
  if (menu.dataset.h!==html){ menu.dataset.h=html; menu.innerHTML=html; }
}
$('tbPop').addEventListener('click', () => { const m=$('tbPopMenu'); m.hidden=!m.hidden; $('tbPop').setAttribute('aria-expanded',String(!m.hidden)); const me=W.nations[PLAYER]; if (me) topBar(me); });
function showOver(win: boolean){
  client.overShown=true;
  const me=W.nations[PLAYER], landCount=W.landCount, simTime=W.simTime;
  let leader=null; for (let i=1;i<W.nations.length;i++){ const n=W.nations[i]; if (n.alive && (!leader || n.tiles>leader.tiles)) leader=n; }
  $('overTitle').textContent = win ? 'Victory' : 'Your kingdom has fallen';
  $('overText').textContent = win
    ? `${me.name} holds ${(me.tiles/landCount*100).toFixed(0)}% of the land after ${fmtTime(simTime/GAME_SPEED)}.`
    : `You lasted ${fmtTime(simTime/GAME_SPEED)} and peaked at ${(me.peak*100).toFixed(0)}% of the land.${leader?` ${leader.name} now holds ${(leader.tiles/landCount*100).toFixed(0)}%.`:''}`;
  $('watch').textContent = win ? 'Keep playing' : 'Keep watching';
  $('over').hidden=false; $('scrim').hidden=false;
}
export function checkEnd(){
  if (client.overShown) return; const me=W.nations[PLAYER]; if (!me) return;
  if (!me.alive){ showOver(false); return; }
  let others=0; for (let i=1;i<W.nations.length;i++) if (i!==PLAYER && W.nations[i].alive) others++;
  if (me.tiles>=W.landCount*0.75 || others===0) showOver(true);
}

/* ---------- messages for simulation events ---------- */
export function onEliminated(id: number, by: number){
  const n=W.nations[id];
  if (id===PLAYER) log('Your kingdom has been wiped from the map','bad');
  else log(`${n.name} has fallen${by?' to '+W.nations[by].name:''}`, by===PLAYER?'good':'');
}
export function onCapitalFell(id: number, by: number){
  const n=W.nations[id];
  if (id===PLAYER){ log('Your capital burned and a quarter of your gold was lost','bad'); toast('Your capital has fallen'); }
  else log(`${by?W.nations[by].name:'Someone'} sacked the capital of ${n.name}`, by===PLAYER?'good':'');
}
export function onBuildingPlaced(_q: number, id: number, isNew: boolean){
  const n=W.nations[id];
  if (isNew && id===PLAYER && n.bCount>4 && W.simTime-client.lastVillageLog>25){ client.lastVillageLog=W.simTime; log('Your people founded a new village','good'); }
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
/** A coalition on the board clicked: shown on the map, or let go if it was (since v125). */
$('coalList').addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('button[data-coal]') as HTMLButtonElement | null; if (!b) return;
  const k=+b.dataset.coal!; client.coalView=client.coalView===k ? 0 : k; lastBoard=0;
});
