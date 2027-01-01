import { quitMatch } from './online';
/* ---------- input: pointer, wheel, keys, buttons, tooltip ---------- */
import { TNAME, TMULT, PLAYER } from '../core/constants';
import { countryByCode } from '../core/countries';
import { fmt } from '../core/util';
import { W, owner, occ, terr, isLand, waste } from '../sim/state';
import { allied, atWar, armyProblem, orderFor } from '../sim/war';
import { queueCommand } from '../sim/sim';
import { client } from '../client';
import { view, cam, clampCam, zoomAt, zoomSmooth, tileAt } from '../render/camera';
import { hover } from '../render/render';
import { ui, showHUD, toast } from './hud';
import { $, uiScale } from './dom';
import { tr } from '../core/i18n';
import { newGame, nextMap, startGame, startTutorialGame, trySpawn, pickClick, setSoldierShare, centerHome } from '../game';
import { openExpand, closeExpand, expandOpen } from './expand';
import { placeAt, clickOwnBuilding, stopPlacing, toggleBuildPanel } from './build';
import { openDiplomacy, closeDiplomacy, diplomacyOpen, closePop } from './diplomacy';
import { researchOpen, closeResearch } from './research';
import { armyOpen, closeArmy } from './army';
import { navalOpen, closeNaval } from './naval';
import { hasLandOn } from '../sim/naval';
import { navalSettleAt, cancelNavalSettle } from '../game';
import { rightClick, deselect, armyAt, selectArmy, selectedArmy, toggleTactical } from './command';
import { nationsOpen, closeNations } from './nations';
import { region, regionName, RG } from '../sim/regions';
const regionLand = (r: number) => RG.land[r];
import { transferable } from '../sim/war';
import { settleProblem, touchesOpen } from '../sim/territory';
import { towersOf, fortSlots, capitalIn, PRODUCE_TICKS } from '../sim/buildings';
import { garrisonOf, WORKS_YIELD } from '../sim/war';
import { GAME_SPEED } from '../core/constants';
import { isTraitor } from '../sim/goods';
import { embassyAt, openEmbassy } from './embassy';
/** Is tile t the player's, in a region nobody controls yet that the player may settle on (its free land, or outbidding another kingdom there)? */
const openOwn = (t: number) => { const r=region[t]; return owner[t]===PLAYER && !!r && !W.rOwner[r] && !W.rOcc[r] && !settleProblem(PLAYER,r); };
import { picking, pickProblem } from '../sim/pick';

interface Drag { sx: number; sy: number; lx: number; ly: number; moved: boolean; button: number; }
const pointers=new Map<number,{x: number; y: number}>(); let drag: Drag | null=null, pinch: {d: number; mx: number; my: number} | null=null;
function devXY(e: MouseEvent): [number, number] { const r=view.getBoundingClientRect(); return [(e.clientX-r.left)*cam.dpr,(e.clientY-r.top)*cam.dpr]; }

function updateTip(e: PointerEvent){
  if (client.state==='pick' && hover.mouse && hover.tile>=0 && isLand[hover.tile] && !drag?.moved){   // choosing a region: what it is, and whose
    const r=region[hover.tile], P=picking; if (!r || !P){ ui.tip.hidden=true; return; }
    const o=P.holder[r], why=pickProblem(PLAYER,r);
    const l1=RG.names[r] ?? 'A region', l2=o ? (o===PLAYER ? 'Your start' : `Taken by ${W.nations[o].name}`) : why ?? 'Click to claim', l3=RG.res[r]===4 ? 'Market: +7.5% ducats' : RG.res[r]===3 ? 'Farmland: more people' : ['Wood','Stone','Copper'][RG.res[r]];
    ui.tip.innerHTML=`<span class="t1"></span><span class="t2"></span><span class="t2"></span>`;
    ui.tip.children[0].textContent=l1; ui.tip.children[1].textContent=l2; ui.tip.children[2].textContent=l3; ui.tip.hidden=false;
    const gr=$('game').getBoundingClientRect(), tipR=ui.tip.getBoundingClientRect();
    let x=e.clientX-gr.left+16, y=e.clientY-gr.top+16;
    if (x+tipR.width>gr.width-8) x=e.clientX-gr.left-tipR.width-12; if (y+tipR.height>gr.height-8) y=e.clientY-gr.top-tipR.height-12;
    ui.tip.style.left=x/uiScale()+'px'; ui.tip.style.top=y/uiScale()+'px';
    return;
  }
  if (hover.mouse && client.state==='play' && hover.tile>=0 && !isLand[hover.tile] && !drag?.moved && RG.sea[hover.tile]){   // (a sea region: its name; since v113)
    const z=RG.sea[hover.tile], armed=selectedArmy();
    ui.tip.innerHTML=`<span class="t1"></span><span class="t2"></span>`;
    ui.tip.children[0].textContent=RG.seaName[z]; ui.tip.children[1].textContent=armed ? 'Right-click to sail here' : 'Sea';
    ui.tip.hidden=false;
    const gr=$('game').getBoundingClientRect(), tipR=ui.tip.getBoundingClientRect();
    let x=e.clientX-gr.left+16, y=e.clientY-gr.top+16;
    if (x+tipR.width>gr.width-8) x=e.clientX-gr.left-tipR.width-12; if (y+tipR.height>gr.height-8) y=e.clientY-gr.top-tipR.height-12;
    ui.tip.style.left=x/uiScale()+'px'; ui.tip.style.top=y/uiScale()+'px';
    return;
  }
  if (!hover.mouse || client.state!=='play' || hover.tile<0 || !isLand[hover.tile] || drag?.moved){ ui.tip.hidden=true; return; }
  if (waste[hover.tile]){   // (the neighbours' land, grey: since v175)
    ui.tip.innerHTML=`<span class="t1"></span><span class="t2"></span>`;
    ui.tip.children[0].textContent='Wasteland'; ui.tip.children[1].textContent='Beyond the borders: no one may hold it'; ui.tip.hidden=false;
    const gr=$('game').getBoundingClientRect(), tipR=ui.tip.getBoundingClientRect();
    let x=e.clientX-gr.left+16, y=e.clientY-gr.top+16;
    if (x+tipR.width>gr.width-8) x=e.clientX-gr.left-tipR.width-12; if (y+tipR.height>gr.height-8) y=e.clientY-gr.top-tipR.height-12;
    ui.tip.style.left=x/uiScale()+'px'; ui.tip.style.top=y/uiScale()+'px';
    return;
  }
  const t=hover.tile, o=owner[t], tr=terr[t], landCount=W.landCount;
  let l1, l2, l3: string;
  if (o){ const n=W.nations[o]; l1=n.name+(o===PLAYER ? ' (you)' : n.nick ? ` (${countryByCode.get(n.code)?.name ?? 'player'})` : ''); l2=`⚔ ${fmt(n.strength)} · ${(n.tiles/landCount*100).toFixed(1)}%`; }
  else { l1='Unclaimed'; l2=''; }
  // the line of hints: what a click does, and what matters here
  const bits: string[]=[];
  if (!o){ const rr=region[t], why=rr ? settleProblem(PLAYER,rr) : hasLandOn(PLAYER,t) ? null : 'Not reachable';
    if (rr && W.rRight[rr*W.M+PLAYER]>W.tickN) bits.push(`Your claim: half price (${Math.ceil((W.rRight[rr*W.M+PLAYER]-W.tickN)/(GAME_SPEED*10))}s)`);
    bits.push(why ?? (rr && !touchesOpen(PLAYER,rr) ? 'Click to settle by boat' : 'Click to settle'));
    if (TMULT[tr]>1.05) bits.push(`${TNAME[tr]}: slow`); }
  else if (openOwn(t)){ const rr=region[t], rival=W.nations.some((n,k) => k && k!==PLAYER && W.rCount[rr*W.M+k]>0); bits.push(rival ? 'Contested: click to outbid' : 'Click to settle'); }
  if (o && o!==PLAYER) bits.push(allied(PLAYER,o) ? 'Ally' : atWar(PLAYER,o) ? 'At war' : 'Click for diplomacy');
  if (o && isTraitor(o)) bits.push('Traitor');
  if (occ[t]) bits.push(`Occupied by ${occ[t]===PLAYER ? 'you' : W.nations[occ[t]].name}`);
  const r=region[t];
  if (r){
    const c=W.rOwner[r], ft=towersOf(r).length, cap=capitalIn(r), gar=cap ? garrisonOf(cap) : null;
    const good=['wood','stone','copper'][RG.res[r]];
    const res=RG.res[r]===4 ? 'Market +7.5% ducats' : RG.site[r]<0 ? '' : RG.res[r]===3 ? 'Farmland' : `+${WORKS_YIELD} ${good}`;
    const parts=[regionName(r)];
    if (!c) parts.push(`${Math.round(W.rCount[r*W.M+(o||0)]/Math.max(1,regionLand(r))*100)}% settled`);
    if (res) parts.push(res+(W.rBusy[r] ? ' (fighting)' : ''));
    if (cap) parts.push(`Garrison ${gar!.men}/${gar!.cap}`); else if (ft) parts.push(`${ft} tower${ft>1 ? 's' : ''}`);
    l2=parts.join(' · ')+(l2 ? ` · ${l2}` : '');
  }
  l3=bits.join(' · ');
  ui.tip.innerHTML=`<span class="t1"></span><span class="t2"></span><span class="t2"></span>`;
  ui.tip.children[0].textContent=l1; ui.tip.children[1].textContent=l2; ui.tip.children[2].textContent=l3;
  ui.tip.hidden=false;
  const gr=$('game').getBoundingClientRect(), tipR=ui.tip.getBoundingClientRect(), tw=tipR.width, th=tipR.height;
  let x=e.clientX-gr.left+16, y=e.clientY-gr.top+16;
  if (x+tw>gr.width-8) x=e.clientX-gr.left-tw-12; if (y+th>gr.height-8) y=e.clientY-gr.top-th-12;
  ui.tip.style.left=x/uiScale()+'px'; ui.tip.style.top=y/uiScale()+'px';
}

/** On a touch screen, would a tap on tile t give the army in hand an order (a region it may be sent to)? Else the tap does what it always does. */
function tapOrders(t: number){
  const r=t>=0 ? region[t] : 0, id=client.selected;
  return !!r && !armyProblem(PLAYER,id,orderFor(PLAYER,id,r),r);
}
function endPointer(e: PointerEvent){
  pointers.delete(e.pointerId);
  if (pointers.size<2) pinch=null;
  if (pointers.size===1){ const p=[...pointers.values()][0]; drag={sx:p.x,sy:p.y,lx:p.x,ly:p.y,moved:true,button:0}; }
  if (pointers.size===0){
    if (drag && !drag.moved && drag.button===2 && e.type==='pointerup' && client.state==='play'){ const [sx,sy]=devXY(e); rightClick(sx,sy); }
    else if (drag && !drag.moved && drag.button===0 && e.type==='pointerup' && client.coalView){ client.coalView=0; }   // (a click on the map lets go of the coalition shown: since v125)
    else if (drag && !drag.moved && drag.button===0 && e.type==='pointerup'){
      const [sx,sy]=devXY(e), t=tileAt(sx,sy);
      if (client.state==='spawn') trySpawn(t);
      else if (client.state==='pick') pickClick(t);
      else if (client.state==='play'){
        const o=t>=0 ? owner[t] : 0;
        const wasOpen=expandOpen(); closeExpand();
        const pick=!client.settling && !client.placing ? armyAt(sx,sy,e.pointerType!=='mouse') : undefined;
        if (client.settling){ if (t>=0) navalSettleAt(t,e.clientX,e.clientY); }
        else if (client.placing) placeAt(t);
        else if (pick) selectArmy(pick.id);   // a soldier of ours: his army in hand
        else if (embassyAt(t)>=0){ closeResearch(); closeArmy(); closeNaval(); closeDiplomacy(); openEmbassy(embassyAt(t)); }   // an embassy, ours or another kingdom's: whom it serves, and the relations (before a tap's order: since v162)
        else if (e.pointerType!=='mouse' && client.selected>=0 && tapOrders(t)) rightClick(sx,sy);   // (a touch screen has no right button: with an army in hand, a tap where it may go is its order; since v161)
        else if (o && o!==PLAYER){ closeResearch(); closeArmy(); closeNaval(); openDiplomacy(o); }   // another kingdom: talk first
        else if (!clickOwnBuilding(t)){
          if (armyOpen()) closeArmy(); else if (navalOpen()) closeNaval(); else if (researchOpen()) closeResearch(); else if (diplomacyOpen()) closeDiplomacy();
          else if (t>=0 && (!o || openOwn(t)) && isLand[t] && !waste[t] && !wasOpen) openExpand(t,e.clientX,e.clientY);   // unclaimed land (or your side of a region nobody controls yet, since v108): how much to spend settling it
        }
      }
    }
    drag=null; view.classList.remove('dragging');
  }
}

export function bindInput(){
  view.addEventListener('contextmenu',e=>e.preventDefault());
  view.addEventListener('pointerdown',e=>{
    if (e.button===2 && client.placing){ stopPlacing(); return; }   // right-click stops placing
    if (e.button===2 && client.settling){ cancelNavalSettle(); return; }
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pointers.size===1) drag={sx:e.clientX,sy:e.clientY,lx:e.clientX,ly:e.clientY,moved:false,button:e.button};
    else if (pointers.size===2){
      const [a,b]=[...pointers.values()];
      pinch={d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2}; if (drag) drag.moved=true;
    }
  });
  view.addEventListener('pointermove',e=>{
    hover.mouse = e.pointerType==='mouse';
    const [sx,sy]=devXY(e); hover.sx=sx; hover.sy=sy; hover.tile=tileAt(sx,sy);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pinch && pointers.size>=2){
      const [a,b]=[...pointers.values()], d=Math.hypot(a.x-b.x,a.y-b.y), mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
      const r=view.getBoundingClientRect();
      cam.x-=(mx-pinch.mx)*cam.dpr/cam.zoom; cam.y-=(my-pinch.my)*cam.dpr/cam.zoom;
      zoomAt(d/Math.max(1,pinch.d),(mx-r.left)*cam.dpr,(my-r.top)*cam.dpr);
      pinch.d=d; pinch.mx=mx; pinch.my=my;
    } else if (drag){
      if (!drag.moved && Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>6){ drag.moved=true; view.classList.add('dragging'); }
      if (drag.moved){ cam.x-=(e.clientX-drag.lx)*cam.dpr/cam.zoom; cam.y-=(e.clientY-drag.ly)*cam.dpr/cam.zoom; cam.anim=null; clampCam(); }
      drag.lx=e.clientX; drag.ly=e.clientY;
    }
    updateTip(e);
  });
  view.addEventListener('pointerup',endPointer);
  view.addEventListener('pointercancel',endPointer);
  view.addEventListener('pointerleave',()=>{ hover.tile=-1; ui.tip.hidden=true; });
  view.addEventListener('wheel',e=>{ e.preventDefault(); const [sx,sy]=devXY(e); const dy=e.deltaMode===1 ? e.deltaY*33 : e.deltaMode===2 ? e.deltaY*300 : e.deltaY; zoomSmooth(Math.exp(-dy*0.0018),sx,sy); },{passive:false});   // (eased: a glide, not a jump, since v160; lines and pages counted in pixels)

  const soldiersEl=$('soldiers') as HTMLInputElement;
  soldiersEl.addEventListener('input',()=>{ client.autoDraft=false; client.autoPro=false; setSoldierShare(+soldiersEl.value/100); });   // (sliding by hand lets go of the lock)
  { const cell=$('meJobsCell'), tog=()=>cell.setAttribute('aria-expanded',String(cell.getAttribute('aria-expanded')!=='true')); cell.addEventListener('click',tog); cell.addEventListener('keydown',e => { if (e.key==='Enter' || e.key===' '){ e.preventDefault(); tog(); } }); }
  $('soldierLock').addEventListener('click',()=>{ client.autoDraft=!client.autoDraft; client.autoPro=false; toast(client.autoDraft ? 'Conscription locked to keep every barracks full' : 'Conscription unlocked'); });
  $('proLock').addEventListener('click',()=>{ client.autoPro=!client.autoPro; client.autoDraft=false; toast(client.autoPro ? 'Conscription locked to keep only the professionals full' : 'Conscription unlocked'); });   // (since v162: the purple mark; one lock at a time)   // (since v141: snaps to the barracks mark and follows it)
  for (const [b,l] of [['meIncBtn','meIncList'],['meExpBtn','meExpList']] as const) $(b).addEventListener('click',()=>{ const on=$(b).getAttribute('aria-expanded')!=='true'; $(b).setAttribute('aria-expanded',String(on)); $(l).hidden=!on; });

  for (const b of document.querySelectorAll<HTMLButtonElement>('.qbuild .cat')) b.onclick=()=>toggleBuildPanel(undefined,b.dataset.cat);
  $('start').onclick=startGame;
  $('tutorial').onclick=startTutorialGame;
  $('again').onclick=()=>{ if (client.online){ quitMatch(); return; } $('over').hidden=true; showHUD(false); client.state='intro'; nextMap(); $('intro').hidden=false; };   // (online: out of the match, for good)
  // the exit button, in every mode (since v171): online out of the match for good; solo and the tutorial back to the main menu
  $('leaveMatch').onclick=()=>{
    if (client.online){ if (confirm(tr('Leave the match for good?'))) quitMatch(); return; }
    if (confirm(tr(client.tutorial ? 'Leave the tutorial?' : 'Leave this game?'))) location.reload();   // (the simplest clean slate, as the tutorial's own × does)
  };
  $('watch').onclick=()=>{ $('over').hidden=true; $('scrim').hidden=true; };
  window.addEventListener('keydown',e=>{
    const tag=(e.target as HTMLElement).tagName;
    if (tag==='SELECT' || (tag==='INPUT' && e.key!=='Escape') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (expandOpen() && e.key>='1' && e.key<='4'){ (document.querySelectorAll<HTMLButtonElement>('#expand button')[+e.key-1])?.click(); }   // 1-4: 25% to 100%
    else if (e.key===' ' && client.state==='play'){ e.preventDefault(); centerHome(); }
    else if (e.key==='b' || e.key==='B'){ if (client.state==='play') toggleBuildPanel(); }
    else if (e.key==='t' || e.key==='T'){ if (client.state==='play') toggleTactical(); }
    else if (e.key==='Escape' && client.settling) cancelNavalSettle();
    else if (e.key==='Escape' && nationsOpen()) closeNations();
    else if (e.key==='Escape' && client.coalView) client.coalView=0;   // (the coalition shown on the map let go: since v125)
    else if (e.key==='Escape' && client.selected>=0) deselect();   // let go of the army first
    else if (e.key==='Escape'){ closePop(); closeExpand(); if (client.placing) stopPlacing(); else if (researchOpen()) closeResearch(); else if (diplomacyOpen()) closeDiplomacy(); else toggleBuildPanel(false); }
    else if (e.key==='+' || e.key==='='){ zoomSmooth(1.3,view.width/2,view.height/2); }
    else if (e.key==='-'){ zoomSmooth(1/1.3,view.width/2,view.height/2); }
  });
}
