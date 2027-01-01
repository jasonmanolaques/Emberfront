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
import { $, txt, htm, hide, sty, bottomOf, setHTML, isPhone } from './dom';
import { paid, incomeParts } from '../sim/sim';
import { isTraitor } from '../sim/goods';
import { coalitions } from '../sim/pacts';
import { needsFocus } from '../sim/research';
import { outcome, type Outcome } from '../sim/victory';
import { baseBirth } from '../sim/modes';
import { updateGrand, boardMark, sidesBoard } from './grand';
import { buzz } from './haptics';

export const ui={ meGold:$('meGold'), meRate:$('meRate'), meLand:$('meLand'), meHouses:$('meHouses'), meStrength:$('meStrength'),
  meVillagers:$('meVillagers'), meWages:$('meWages'), meHomeless:$('meHomeless'), meSoldiers:$('meSoldiers'), meMilitia:$('meMilitia'), meMilitiaRow:$('meMilitiaRow'), meTraining:$('meTraining'), 
  soldiers:$('soldiers') as HTMLInputElement, soldiersHint:$('soldiersHint'),
  clock:$('clock'), board:$('board'), boardList:$('boardList'), coalHead:$('coalHead'), coalList:$('coalList'), attacks:$('attacks'), log:$('log'), toast:$('toast'), tip:$('tip'), banner:$('banner') };

let lastBoard=0;
export function updateHUD(now: number){
  const me=W.nations[PLAYER]; if (!me) return;
  const landCount=W.landCount, pros=professionals(me);
  txt(ui.meGold,fmt(me.gold)); const inc=me.alive?me.income:0;
  txt(ui.meRate,(inc<0?'':'+')+(inc*GAME_SPEED).toFixed(1)+'/s'); ui.meRate.classList.toggle('neg',inc<0); ui.meGold.classList.toggle('neg',me.gold<0);
  // soldiers' wages, and what happens when they go unpaid
  hide(ui.meWages,!paid(me) || me.gold>=0);
  txt(ui.meWages, me.unpaid<UNPAID_TICKS ? `No ducats! Desertion in ${Math.ceil((UNPAID_TICKS-me.unpaid)*TICK/GAME_SPEED)}s` : 'Soldiers are deserting!');
  money(me);
  txt(ui.meLand,(me.tiles/landCount*100).toFixed(1)+'%');
  { const hs=String(me.houses);
  const sub=[me.beds>me.houses ? `room for ${me.beds}` : '', me.abandoned ? `${me.abandoned} empty` : ''].filter(Boolean).join(' · ');
  htm(ui.meHouses,hs+(sub ? `<small>${sub}</small>` : '')); }   // (the count, and under it the room and the empty houses)
  txt(ui.meStrength,fmt(me.strength));
  topBar(me);
  hide(ui.meHomeless,!me.unhoused && !me.beggars);   // (only those who have been without a home for a while, and are not off to build one)
  txt(ui.meHomeless,`${me.unhoused} homeless${me.beggars?` · ${me.beggars} begging`:''} · homeless villagers pay no tax`);
  { const open=$('meJobsCell').getAttribute('aria-expanded')==='true', box=$('meJobs'); hide(box,!open);
    if (open){ const rows: [string, number][]=[['Builders',me.jobs[0]],['Blacksmiths',me.jobs[1]],['Doctors',me.jobs[2]],['Scholars',me.jobs[4]]].filter(r => (r[1] as number)>0) as [string, number][];
      const html=rows.length ? rows.map(r => `<span>${r[0]}<b>${r[1]}</b></span>`).join('') : '<span class="none">No villager has a trade yet: build a builders guild, blacksmith, hospital or research station</span>';
      setHTML(box,html); } }
  txt(ui.meVillagers,String(Math.max(0,me.villagers-pros))); txt($('meJobsN'),String(pros)); txt(ui.meSoldiers,String(me.soldiers-me.militia));
  txt(ui.meMilitia,me.called ? `${me.militia} (${me.called} called up)` : String(me.militia)); hide(ui.meMilitiaRow,!me.militia); txt(ui.meTraining,String(me.training));
  const people=me.villagers+me.soldiers+me.beggars, perTick=humanRate(me,people), bedsB=BED_BONUS*me.beds, empty=houseBonus(me,people)-bedsB;
  void perTick; void empty;
  // without a barracks nobody can be trained: the hint says so
  if (ui.soldiers.disabled!==!me.alive) ui.soldiers.disabled=!me.alive; hide(ui.soldiersHint,!me.alive || me.barracks>0);
  // the slider stops short of the professionals (the blue part)
  { const people=me.villagers+me.soldiers, cap=Math.floor(soldierMax(me)*100)/100;
    const blk=$('soldierBlock'), lock=$('soldierLock');
    sty(blk,'width',people ? `calc((100% - 14px) * ${(pros/people).toFixed(4)} + 7px)` : '0px'); hide(blk,!pros);
    // the mark: the share of the people that would fill every place in the barracks
    const fill=$('soldierFill'), room=(units[PLAYER] ?? []).reduce((k,u) => k+u.cap,0), pct=people ? Math.min(1,room/people) : 0;
    hide(fill,!me.alive || !room);
    if (room){ sty(fill,'left',`calc((100% - 14px) * ${pct.toFixed(4)} + 7px)`); const t=`${Math.round(pct*100)}%`; if (fill.dataset.pct!==t){ fill.dataset.pct=t; fill.title=`Barracks full at ${t}`; } }
    // the purple mark (since v162): the share that would fill only the professionals' barracks (they are recruited and trained first)
    const pro=$('proFill'), proLock=$('proLock'), proRoom=(units[PLAYER] ?? []).reduce((k,u) => k+u.eliteCap,0), ppct=people ? Math.min(1,proRoom/people) : 0;
    hide(pro,!me.alive || !proRoom);
    if (proRoom){ sty(pro,'left',`calc((100% - 14px) * ${ppct.toFixed(4)} + 7px)`); const t=`${Math.round(ppct*100)}%`; if (pro.dataset.pct!==t){ pro.dataset.pct=t; pro.title=`Professionals full at ${t}`; } }
    // the locks (since v141; the professionals' since v162, one at a time): on, the slider sits on its mark (rounded up, so the last place is
    // filled too) and follows it as it moves
    const auto=client.autoDraft && me.alive, autoP=client.autoPro && me.alive;
    if (lock.getAttribute('aria-pressed')!==String(auto)) lock.setAttribute('aria-pressed',String(auto)); txt(lock,auto ? '🔒' : '🔓'); ui.soldiers.classList.toggle('auto',auto || autoP);
    if (proLock.getAttribute('aria-pressed')!==String(autoP)) proLock.setAttribute('aria-pressed',String(autoP)); txt(proLock,autoP ? '🔒' : '🔓');
    if (auto || autoP){ const want=Math.min(cap,Math.ceil((auto ? pct : ppct)*100-1e-6)/100); if (Math.round(want*100)!==+ui.soldiers.value) setSoldierShare(want); }
    else if (me.alive && +ui.soldiers.value/100>cap+0.004) setSoldierShare(cap); }
  // no research focus while topics are left (since v162 none is chosen for the player): the research button and the Society tab say so
  { const nf=me.alive && me.labs>0 && needsFocus(me);
    hide($('rFocus'),!nf); $('openResearch').classList.toggle('focus',nf);
    document.querySelector('.qbuild .cat[data-cat=society]')?.classList.toggle('focus',nf); }
  txt(ui.clock,fmtTime(W.simTime/GAME_SPEED));
  try { updateGrand(now); } catch (e){ if (!failed.has(updateGrand as never)){ failed.add(updateGrand as never); console.error(e); } }   // (the Grand Ducat: since v200)
  if (now-lastBoard>450){
    lastBoard=now;
    const list=W.nations.slice(1).sort((a,b)=>(+b.alive - +a.alive)||(b.tiles-a.tiles));
    placeChip(list);
    // (since v125 the overview map widens the board: more kingdoms, by land, and the coalitions)
    const wide=client.overview>=0.5 && client.state==='play', top=wide ? 10 : 6;
    ui.board.classList.toggle('wide',wide);
    let html='', shown=0;
    for (const n of list){
      const you=n.id===PLAYER;
      if (shown>=top && !you) continue; if (!n.alive && !you) continue;
      shown++;
      const rel=allied(PLAYER,n.id) ? ' ally' : atWar(PLAYER,n.id) ? ' war' : '';
      html+=`<li class="${you?'you':''}${n.alive?'':' dead'}${rel}"><i class="flag" style="${flagCSS(n.code)}"></i><span class="nm">${boardMark(n.id)}${n.name}${you ? ' (you)' : ''}</span><span class="tr">${fmt(n.strength)}</span><span class="pc">${(n.tiles/landCount*100).toFixed(1)}%</span></li>`;
    }
    // (in the world war, since v201: the two sides' tables, a slide each, in place of the kingdoms by land)
    const ws=sidesBoard(wide), sb=$('gdSides');
    hide($('boardHead'),!!ws); hide(ui.boardList,!!ws); hide(sb,!ws); ui.board.classList.toggle('ww',!!ws);
    if (ws) setHTML(sb,ws); else htm(ui.boardList,html);
    let ch='';
    if (wide){
      const C=coalitions();
      if (client.coalView>0 && !C.some(c => c.key===client.coalView)) client.coalView=0;
      for (const c of C){
        const on=c.key===client.coalView, mine=c.members.includes(PLAYER);
        const flags=c.members.slice(0,8).map(o => `<i class="flag" style="${flagCSS(W.nations[o].code)}" title="${esc(W.nations[o].name)}"></i>`).join('')+(c.members.length>8 ? `<em>+${c.members.length-8}</em>` : '');
        ch+=`<li><button type="button" class="coal${on ? ' on' : ''}${mine ? ' you' : ''}" data-coal="${c.key}" aria-pressed="${on}" title="${on ? 'Back to the map' : 'Show this coalition on the map'}"><span class="cn">${esc(c.name)}</span><span class="cf">${flags}</span><span class="tr">⚔ ${fmt(c.strength)}</span></button></li>`;
      }
      if (!ch) ch='<li class="none">No alliances yet</li>';
    }
    hide(ui.coalHead,!wide); hide(ui.coalList,!wide);
    setHTML(ui.coalList,ch);
    // (the armies panel below the board moves down while the board is wide, on a wide screen; on a phone both sit elsewhere)
    const cmd=$('command'), deskTop=!isPhone();
    if (wide && deskTop && !ui.board.hidden){ const top=bottomOf(ui.board)+10; sty(cmd,'top',`${top}px`); sty(cmd,'maxHeight',`calc(100% - ${top}px - 220px)`); }
    else if (cmd.style.top){ cmd.style.top=''; cmd.style.maxHeight=''; }
    let ah='';
    for (const A of W.attacks){ if (A.done || A.att!==PLAYER) continue; const d=W.nations[A.def];
      ah+=`<span class="chip"><i ${A.def ? `class="flag" style="${flagCSS(d.code)}"` : 'style="background:#cfc6a8"'}></i>${A.def?d.name:A.reg ? `Settling ${RG.names[A.reg]}` : 'Unclaimed land'} · ${fmt(A.gold)} ducats</span>`; }
    for (const b of W.boats){ if (b.o!==PLAYER) continue; ah+=`<span class="chip"><i style="background:#cfc6a8"></i>⛵ Sailing to ${RG.names[b.r]} · ${fmt(b.gold)} ducats</span>`; }
    htm(ui.attacks,ah);
  }
  // each panel on its own: one that fails can't leave the others (the war chips, say) frozen as they were
  for (const f of [updateWarChips, refreshDiplomacy, refreshResearch, refreshArmy, refreshNaval, refreshCommand]){
    try { f(); } catch (e){ if (!failed.has(f)){ failed.add(f); console.error(e); } }
  }
}
const failed=new Set<() => void>();

/* ---------- the money boxes (since v141): income and expenses, each opening to a list of what it is made of, and the net ----------
   All in gold a second on the clock. The net is the kingdom's income as the treasury gets it, so income less expenses always equals it:
   what a faction traitor loses (half its taxes) and what a protectorate pays its federation leader are expenses too. */
const signed=(v: number, minus=v<0) => (minus ? '−' : '+')+Math.abs(v*GAME_SPEED).toFixed(1);   // (an expense is shown with its minus even at nothing)
function money(me: Nation){
  const p=incomeParts(me), alive=me.alive, net=alive ? me.income : 0;
  const inc: [string, number, string?][]=[['Villager tax',p.tax,`${me.taxpayers} paying`],['Land tax',p.land]];
  if (p.found>0) inc.push([`Founding bonus · ${Math.ceil((FOUND_TICKS-(W.tickN-me.foundAt))*TICK/GAME_SPEED)} s`,p.found,'tax +100%, land +200%']);
  if (me.minters || me.markets) inc.push([me.minters && me.markets ? 'Minters & markets' : me.markets ? 'Markets' : 'Coin minters',p.boost,[me.minters ? `${me.minters} minter${me.minters===1 ? '' : 's'}` : '',me.markets ? `${me.markets} market${me.markets===1 ? '' : 's'}` : ''].filter(Boolean).join(', ')]);
  const gross=p.tax+p.land+p.found+p.boost;
  const exp: [string, number, string?][]=[['Soldiers\' wages',p.soldiers,`${me.soldiers-me.militia} soldiers`]];
  if (p.draft>0) exp.push(['Conscription',p.draft,`${Math.round(me.soldierShare*100)}% of hands lost to work`]);
  if (p.militia>0) exp.push(['Militia wages',p.militia,`${me.called} called up`]);
  if (p.towers>0) exp.push(['Watchtowers',p.towers,'upkeep']);
  const known=p.draft+p.soldiers+p.militia+p.towers, rest=alive ? gross-known-net : 0;
  if (rest>1e-6) exp.push([isTraitor(PLAYER) ? 'Traitor\'s penalty' : 'Tribute to your leader',rest,isTraitor(PLAYER) ? 'taxes halved' : '10% of income']);
  const total=alive ? gross : 0, spent=alive ? gross-net : 0;
  set('meInc',signed(total)); set('meExp',signed(-spent,true));
  const nb=$('meNetBox'), nv=$('meNet'); set('meNet',signed(net)); set('meNetName',net<0 ? 'Net loss' : 'Net profit');
  nv.classList.toggle('neg',net<0); nb.classList.toggle('neg',net<0); nb.classList.toggle('pos',net>0);
  list('meIncBtn','meIncList',inc,1); list('meExpBtn','meExpList',exp,-1);
}
const set=(id: string, t: string) => txt($(id),t);
function list(btn: string, box: string, rows: [string, number, string?][], sign: number){
  const b=$(btn), el=$(box), open=b.getAttribute('aria-expanded')==='true'; hide(el,!open);
  txt(b.querySelector('i')!,open ? '▾' : '▸');
  if (!open) return;
  const html=rows.map(([name,v,note]) => `<div class="mrow"><span>${name}${note ? `<small>${note}</small>` : ''}</span><b class="${sign<0 && v>0 ? 'neg' : ''}">${signed(sign*v,sign<0)}</b></div>`).join('');
  setHTML(el,html);
}

/** A line of the log (kind 'good' or 'bad' for news of the player's own kingdom; `at`, a tile, where it happened: on a phone a tap on the
    line takes the camera there, since v209). On a phone only the player's own news is shown, and lines with a place (the rest would be
    clutter on a small screen, and is seen on the overview), one line at a time, with a buzz (haptics.ts). */
export function log(text: string, kind?: string, at=-1){
  const phone=isPhone();
  if (phone && !kind && at<0) return;   // (news of others, with no place to show: not on a phone)
  lastLogAt=performance.now();
  if (phone) buzz(kind==='bad' ? 'bad' : kind==='good' ? 'good' : 'tap');
  const d=document.createElement('div'); d.className='entry'+(kind?' '+kind:'')+(at>=0 ? ' at' : ''); d.textContent=text;
  if (at>=0) d.dataset.at=String(at);
  ui.log.prepend(d); const es=ui.log.querySelectorAll('.entry'); if (es.length>4) es[es.length-1].remove();
  setTimeout(()=>d.classList.add('out'),7200);   // (its fade over the last 1.8 s: a transition since v189, a 9 s animation before)
  setTimeout(()=>d.remove(),9500);
}
let toastTimer=0, lastLogAt=-1e9;
export function toast(text: string){
  if (isPhone() && performance.now()-lastLogAt<120) return;   // (on a phone the log's line just written says it already: since v209)
  ui.toast.textContent=text; ui.toast.hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>ui.toast.hidden=true,2200); }

export function showHUD(on: boolean){ for (const id of ['me','board','bar','topbar','thumbs']) $(id).hidden=!on; if (!on) best=0; if (!on){ $('tbPopMenu').hidden=true; $('tbPop').setAttribute('aria-expanded','false'); } }
/** The top bar: your people and how much faster than the base rate new villagers come (its menu: each thing that speeds them up), and the
    three goods, each with what your buildings and works make of it in a minute on the clock. */
function topBar(me: Nation){
  const people=me.villagers+me.soldiers+me.beggars, farms=FARM_BONUS*(me.farms+FIELD_FARMS*me.fields), beds=BED_BONUS*me.beds, empty=houseBonus(me,people)-beds, found=foundBonus(me), total=farms+beds+empty+found;
  txt($('tbPopN'),fmt(people)); txt($('tbPopR'),`+${Math.round(total*100)}%`); $('tbPopR').classList.toggle('zero',total<0.005);
  const made=[0,0,0];
  for (const q of me.blds){ const out=PRODUCES[pType[q]]; if (out && pOwner[q]===me.id && pBurn[q]<=0 && !occ[pCenter[q]]) made[out[0]]+=out[1][gatherTier(q)]; }
  for (let r=1;r<RG.n;r++) if (RG.site[r]>=0 && RG.res[r]<3 && (W.rOcc[r] || W.rOwner[r])===me.id) made[RG.res[r]]+=WORKS_YIELD;
  for (let g=0;g<3;g++) made[g]+=1;   // (the kingdom's own 1 of each every 30 s, since v111)
  const perMin=60/(PRODUCE_TICKS*TICK/GAME_SPEED);   // (cycles in a minute on the clock)
  ['tbWood','tbStone','tbCopper'].forEach((id,g) => { txt($(id),fmt(me.stock[g])); const r=$(id+'R'); txt(r,`+${fmt(made[g]*perMin)}/min`); r.classList.toggle('zero',!made[g]); });
  const menu=$('tbPopMenu'); if (menu.hidden) return;
  const pct=(v: number) => `+${+(v*100).toFixed(1)}%`, every=HUMAN_EVERY/baseBirth()*TICK/GAME_SPEED, next=me.capTile>=0 ? Math.max(0,(HUMAN_EVERY-me.humanProg)/humanRate(me,people)*TICK/GAME_SPEED) : -1;
  const html=`<div class="row"><span>People</span><b style="color:#e9eef3">${fmt(people)}</b></div>`
    +`<div class="note">Growth bonuses</div>`
    +`<div class="row"><span>Farms</span><b>${pct(farms)}</b></div>`
    +`<div class="row"><span>Empty homes</span><b>${pct(empty)}</b></div>`
    +`<div class="row"><span>Beds</span><b>${pct(beds)}</b></div>`
    +(found ? `<div class="row"><span>Founding (${Math.ceil((FOUND_TICKS-(W.tickN-me.foundAt))*TICK/GAME_SPEED)} s)</span><b>${pct(found)}</b></div>` : '')
    +`<div class="row tot"><span>Total</span><b>${pct(total)}</b></div>`
    +`<div class="note">${next<0 ? 'No capital' : `Next villager in ${next.toFixed(0)} s`}</div>`;
  setHTML(menu,html);
}
$('tbPop').addEventListener('click', () => { const m=$('tbPopMenu'); m.hidden=!m.hidden; $('tbPop').setAttribute('aria-expanded',String(!m.hidden)); const me=W.nations[PLAYER]; if (me) topBar(me); });
/** The end card (since v145 the match is won only as `outcome` says, and the card never ends anything: a winner keeps playing, a fallen
    kingdom's player watches on). It comes once for each turn of the story: the fall of the player's kingdom, then (if he watches on)
    the end of the match; or his win, then his fall, if a lone winner's kingdom falls after all. */
function showOver(kind: 'won'|'lost'|'decided', o: Outcome|null){
  client.overShown+=kind[0];
  const me=W.nations[PLAYER], time=fmtTime(W.simTime/GAME_SPEED), pct=(t: number) => `${(t/W.landCount*100).toFixed(0)}%`;
  const others=(o?.winners ?? []).filter(i => i!==PLAYER).map(i => W.nations[i].name), list=others.length>1 ? `${others.slice(0,-1).join(', ')} and ${others[others.length-1]}` : others[0];
  const gd=o?.kind==='grand' ? o : null, gw=gd ? W.nations[gd.winner].name : '', gl=gd?.loser ? (gd.loser===PLAYER ? 'You' : W.nations[gd.loser].name) : '';
  $('overTitle').textContent = kind==='won' && gd ? (gd.winner===PLAYER ? 'You are the Grand Ducat' : 'Victory') : kind==='won' ? 'Victory' : kind==='lost' ? 'Your kingdom has fallen' : gd ? `${gw} is the Grand Ducat` : 'The match is decided';
  $('over').classList.toggle('gdover',!!gd && kind!=='lost');
  $('overText').textContent =
      kind==='lost' ? `You lasted ${time}, peaking at ${(me.peak*100).toFixed(0)}% of the land.`
    : gd && gd.how==='time' ? (gd.winner===PLAYER ? `No rival rose against your claim: the Grand Ducat is yours, after ${time}.` : `No rival rose against ${gw}'s claim: the Grand Ducat is ${gw}'s, after ${time}.`)
    : gd && kind==='won' ? (gd.winner===PLAYER ? `${gl} ${gd.how==='yield' ? 'capitulated' : 'has fallen'}: the world war is won, and the Grand Ducat is yours, after ${time}.` : `${gl} ${gd.how==='yield' ? 'capitulated' : 'has fallen'}: you won the world war beside ${gw}, the Grand Ducat, after ${time}.`)
    : gd ? `${gl ? `${gl} ${gd.how==='yield' ? 'capitulated' : gl==='You' ? 'have fallen' : 'has fallen'}: ` : ''}${gw} is the Grand Ducat, after ${time}.`
    : kind==='won' && o?.kind==='last' ? `Every other kingdom has fallen: the world is yours, after ${time}.`
    : kind==='won' && o?.kind==='coalition' ? `The ${o.name} holds the world, after ${time}: you won it together with ${list}.`
    : kind==='won' ? `Every other player has left, and ${me.name} leads the world with ${pct(me.tiles)} of the land.`
    : o?.kind==='coalition' ? `The ${o.name} holds the world, after ${time}.`
    : `${o?.name} holds the world, after ${time}.`;
  $('watch').textContent = kind==='won' ? 'Keep playing' : kind==='lost' ? 'Spectate' : 'Keep watching';
  $('again').textContent = client.online ? 'Leave the match' : 'Play a new map';
  $('overXp').hidden=true;
  if (kind!=='decided') window.dispatchEvent(new CustomEvent('ducat:result',{ detail:{ won: kind==='won', peak: me.peak } }));   // (online.ts: his XP)
  $('over').hidden=false; $('scrim').hidden=false;
}
export function checkEnd(){
  const me=W.nations[PLAYER]; if (!me) return;
  const seen=client.overShown;
  if (!me.alive){
    if (!seen.includes('l')){ showOver('lost',null); return; }
    const o=seen.includes('d') ? null : outcome(PLAYER); if (o) showOver('decided',o);
    return;
  }
  if (seen.includes('w')) return;
  const o=outcome(PLAYER); if (o && o.winners.includes(PLAYER)) showOver('won',o);
  else if (o?.kind==='grand' && !seen.includes('d')) showOver('decided',o);   // (the Grand Ducat decides the match for the kingdoms still standing too: since v200)
}

/* ---------- messages for simulation events ---------- */
export function onEliminated(id: number, by: number){
  const n=W.nations[id];
  if (id===PLAYER) log('Your kingdom has fallen','bad');
  else log(`${n.name} has fallen${by?' to '+W.nations[by].name:''}`, by===PLAYER?'good':'');
}
export function onCapitalFell(id: number, by: number){
  const n=W.nations[id];
  if (id===PLAYER){ log('Your capital was sacked!','bad'); toast('Your capital has fallen'); }
  else log(`${n.name}'s capital sacked`, by===PLAYER?'good':'');
}
export function onBuildingPlaced(_q: number, id: number, isNew: boolean){
  const n=W.nations[id];
  if (isNew && id===PLAYER && n.bCount>4 && W.simTime-client.lastVillageLog>25){ client.lastVillageLog=W.simTime; log('Your people founded a new village','good'); }
}
/* ---------- the player's place (since v209) ----------
   Among the kingdoms still standing, by land, as the board has them: on a phone it is the strip's chip (the board itself is there only over
   the overview), lit a moment gold when the place goes up and red when it goes down, and reaching the top ten, five, three, two or the
   lead for the first time in the match is news. */
let place=0, best=0, placeT=0, placeAt=-1e9;
const MILESTONES = [10,5,3,2,1];   // (the places worth a word when first reached: not every step up, which early on comes every few seconds)
function placeChip(list: Nation[]){
  const chip=$('meRank'), me=W.nations[PLAYER];
  if (!me?.alive || client.state!=='play'){ hide(chip,true); return; }
  let k=0, of=0;
  for (const n of list){ if (!n.alive) continue; of++; if (n.id===PLAYER) k=of; }
  hide(chip,false); txt(chip,`#${k}`); chip.title=`Your place: ${k} of ${of} kingdoms, by land`;
  const now=performance.now();
  if (place && k!==place && now-placeAt>4000){   // (a flash at most every 4 s: early on the places change every few seconds, and a chip that never stops blinking says nothing)
    placeAt=now; chip.classList.remove('up','down'); void chip.offsetWidth; chip.classList.add(k<place ? 'up' : 'down'); clearTimeout(placeT); placeT=window.setTimeout(() => chip.classList.remove('up','down'),1600); }
  if (isPhone() && best && k<best && MILESTONES.some(m => k<=m && best>m)) log(k===1 ? `You lead the world: #1 of ${of}` : `You rise to #${k} of ${of}`,'good');
  place=k; best=best ? Math.min(best,k) : k;
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
/** A coalition on the board clicked: shown on the map, or let go if it was (since v125). */
$('coalList').addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('button[data-coal]') as HTMLButtonElement | null; if (!b) return;
  const k=+b.dataset.coal!; client.coalView=client.coalView===k ? 0 : k; lastBoard=0;
});
