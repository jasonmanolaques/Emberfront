/* ---------- phones (since v109; redone in v194) ----------
   On a phone (style.css: narrow, or held on its side, PHONE_Q) the kingdom card is a strip that opens on a tap, the goods a row under it,
   the bottom bar the four building menus and the Armies tab with the conscription slider, and every panel a sheet over the map: one sheet
   at a time (opening one folds whatever else was open, so they never pile up). The leaderboard is there only over the overview, a tap on it
   for more of it. Nothing here changes the desktop: the classes it toggles only mean something inside the phone query, and the sheets close
   one another only on a phone.
   Since v209, for a thumb and for a phone player up against mice and keyboards:
   - one row along the top: the place among the kingdoms (hud.ts), the treasury, the goods, and a menu (☰) that holds what is seldom wanted
     and costly to hit by mistake (leaving the match, the picture's quality, vibration);
   - the bottom bar one row: the conscription row comes only with the sheets it belongs to (Military, Armies) or the tutorial's lesson on
     it, and the Military tab shows the share drafted;
   - thumb buttons on the right, over the bar: the capital (the desktop's Space), the overview and back to where you were (the desktop's
     wheel, in one tap), and the crown, lit when the Grand Ducat can be claimed (its button is otherwise in the folded kingdom card);
   - the way to the Grand Ducat as a gold line along the top row;
   - the player's own news one line at a time (hud.ts log), a tap on it takes the camera where it happened. */
import { $, isPhone, PHONE_Q } from './dom';
import { toggleBuildPanel, stopPlacing } from './build';
import { cancelNavalSettle } from '../game';
import { client } from '../client';
import { toggleArmies, armiesOpen } from './command';
import { closeDiplomacy, closeWarPreview } from './diplomacy';
import { closeEmbassy } from './embassy';
import { closeArmy } from './army';
import { closeNaval } from './naval';
import { closeResearch } from './research';
import { W } from '../sim/state';
import { PLAYER, RS, RH, TW } from '../core/constants';
import { GD_GOLD } from '../sim/grand';
import { cam, view, flyTo, focusOn } from '../render/camera';
import { FAR_CSS } from '../render/render';
import { qualityChoice, setQuality, QUALITIES } from '../render/quality';
import { QUALITY_LABEL, showQuality } from './qualitybtn';
import { buzzOn, setBuzz, buzz } from './haptics';
import { tr } from '../core/i18n';

export { isPhone };

interface Sheet { el: HTMLElement; open: () => boolean; close: () => void; was: boolean }

export function setupPhone(){
  const me=$('me'), board=$('board');
  me.addEventListener('click', e => {
    if (!isPhone()) return;
    const t=e.target as HTMLElement;
    if (t.closest('#meJobsCell, button, a, input')) return;   // (its own controls keep their clicks)
    me.classList.toggle('open');
  });
  board.addEventListener('click', e => {   // (the board over the overview: a tap for the whole of it, another for the short one)
    if (!isPhone() || (e.target as HTMLElement).closest('button.coal')) return;
    board.classList.toggle('open');
  });
  // (the words for a finger: the buildings sheet's hint; on its own line since the phone can turn into a desktop window and back)
  const hint=$('buildHint'), mq=matchMedia(PHONE_Q), say=() => { hint.textContent=mq.matches ? 'Pick one, then tap your land' : 'Pick one, then click your land'; };
  say(); mq.addEventListener('change',say);
  // (the banner along the top while placing a building or choosing a ship's landing: a tap on it stops, as Esc does)
  $('banner').addEventListener('click',() => { if (!isPhone()) return; if (client.settling) cancelNavalSettle(); else if (client.placing) stopPlacing(); });
  const shown=(id: string) => () => !$(id).hidden;
  const sheets: Sheet[]=[
    { el:$('buildPanel'), open:shown('buildPanel'), close:() => toggleBuildPanel(false), was:false },
    { el:$('diplo'), open:shown('diplo'), close:closeDiplomacy, was:false },
    { el:$('embassy'), open:shown('embassy'), close:closeEmbassy, was:false },
    { el:$('warPrev'), open:shown('warPrev'), close:closeWarPreview, was:false },
    { el:$('army'), open:shown('army'), close:closeArmy, was:false },
    { el:$('naval'), open:shown('naval'), close:closeNaval, was:false },
    { el:$('research'), open:shown('research'), close:closeResearch, was:false },
    { el:$('command'), open:armiesOpen, close:() => toggleArmies(false), was:false },
    { el:me, open:() => me.classList.contains('open'), close:() => me.classList.remove('open'), was:false },
    // (the last three are small, at the top: no reason for the news or the thumb buttons to step aside)
    { el:$('tbPopMenu'), open:shown('tbPopMenu'), close:() => $('tbPop').click(), was:false },
    { el:board, open:() => board.classList.contains('open'), close:() => board.classList.remove('open'), was:false },
    { el:$('phMenu'), open:shown('phMenu'), close:() => openMenu(false), was:false },
  ];
  let busy=false;
  const look=() => {
    if (busy) return;
    busy=true;
    try {
      if (board.classList.contains('open') && !board.classList.contains('wide')) board.classList.remove('open');   // (out of the overview: short again for the next time)
      const now=sheets.map(s => s.open());
      const opened=isPhone() ? sheets.findIndex((s,i) => now[i] && !s.was) : -1;
      if (opened>=0) for (let i=0;i<sheets.length;i++) if (i!==opened && now[i]){ sheets[i].close(); now[i]=sheets[i].open(); }
      for (let i=0;i<sheets.length;i++) sheets[i].was=now[i];
      // (a sheet up: the news line and the thumb buttons step out of its way, rather than show through its foot)
      const up=isPhone() && now.some((v,i) => v && i<sheets.length-3) || board.classList.contains('open');
      if (document.body.classList.contains('sheet')!==up) document.body.classList.toggle('sheet',up);
    } finally { busy=false; }
  };
  const mo=new MutationObserver(() => { look(); draftRow(); });
  for (const s of sheets) mo.observe(s.el,{ attributes:true, attributeFilter:['hidden','class'] });
  for (const c of document.querySelectorAll('.qbuild .cat, #armiesTab')) mo.observe(c,{ attributes:true, attributeFilter:['aria-expanded'] });
  setupMenu(); setupThumbs();
  // (the news: a tap on a line with a place takes the camera there)
  $('log').addEventListener('click', e => {
    const d=(e.target as HTMLElement).closest<HTMLElement>('.entry[data-at]'); if (!d || !isPhone()) return;
    const t=+d.dataset.at!; if (t>=0){ focusOn(t,playZ()); buzz('tap'); d.classList.add('out'); }
  });
  setInterval(tick,250);
}

/* ---------- the menu (☰) ---------- */
function openMenu(on: boolean){
  const m=$('phMenu'), b=$('phMenuBtn');
  if (on){ txt('phQualCur',QUALITY_LABEL[qualityChoice()]); txt('phBuzzCur',buzzOn() ? 'On' : 'Off'); $('phBuzz').setAttribute('aria-pressed',String(buzzOn())); }
  m.hidden=!on; b.setAttribute('aria-expanded',String(on));
}
const txt = (id: string, v: string) => { const e=$(id); if (e.textContent!==v) e.textContent=v; };
function setupMenu(){
  $('phMenuBtn').addEventListener('click', () => openMenu($('phMenu').hidden===true));
  $('phQual').addEventListener('click', () => { const q=qualityChoice(); setQuality(QUALITIES[(QUALITIES.indexOf(q)+1)%QUALITIES.length]); showQuality(); openMenu(true); });
  $('phBuzz').addEventListener('click', () => { setBuzz(!buzzOn()); openMenu(true); buzz('good'); });
  $('phLeave').addEventListener('click', () => { openMenu(false); $('leaveMatch').click(); });
  document.addEventListener('pointerdown', e => { if (!$('phMenu').hidden && !(e.target as HTMLElement).closest('#phMenu, #phMenuBtn')) openMenu(false); }, true);
}

/* ---------- the thumb buttons ---------- */
let back: { x: number; y: number; z: number } | null = null;   // (where the camera was before the overview button took it out)
/** The zoom the overview button takes the map to: the whole map, as the game starts (camera.ts resize: on a phone held upright, as tall as
    the screen), and always far enough out to be the overview. */
function overZ(){
  const w=view.width, h=view.height; let z=cam.fitZ*1.02;
  if (h>w*1.3) z=Math.max(z,Math.min(h/RH*0.8,cam.fitZ*2.4));
  return Math.min(z,FAR_CSS*cam.dpr/RS*0.8);
}
const centre = () => ({ x:cam.x+view.width/cam.zoom/2, y:cam.y+view.height/cam.zoom/2, z:cam.zoom });
/** The zoom a jump to a place takes: as it is, unless that is the overview, then the one a match starts at (game.ts: on a phone the
    desktop's Space key zoom, the whole map ×2.2, can still be the overview). */
const playZ = () => client.overview>0 ? Math.max(cam.fitZ*2.2,1.8*cam.dpr) : Math.max(cam.zoom,cam.fitZ*2.2);
function goHome(){ const me=W.nations[PLAYER]; if (!me) return; const t=me.capTile>=0 ? me.capTile : me.lty*TW+me.ltx; focusOn(t,playZ()); }
function setupThumbs(){
  $('thHome').addEventListener('click', () => { back=null; goHome(); buzz('tap'); });
  $('thView').addEventListener('click', () => {
    buzz('tap');
    if (client.overview>=0.5){ const b=back; back=null; if (b && b.z*RS/cam.dpr>=FAR_CSS) flyTo(b.x,b.y,b.z); else goHome(); return; }
    back=centre(); flyTo(back.x,back.y,overZ());
  });
  $('thCrown').addEventListener('click', () => { buzz('good'); ($('gdClaim') as HTMLButtonElement).click(); });
}

/* ---------- four times a second: what the buttons and lines show ---------- */
function tick(){
  if (!isPhone() || client.state!=='play') return;
  const me=W.nations[PLAYER]; if (!me) return;
  // the overview button says which way it goes
  const over=client.overview>=0.5, v=$('thView');
  if (v.classList.contains('out')!==over){ v.classList.toggle('out',over); const l=tr(over ? 'Back to the map' : 'Overview'); v.setAttribute('aria-label',l); v.title=l; }
  // the crown: lit while the claim (or the rising) is there to be made
  const crown=$('gdCrown'), ready=!crown.hidden && crown.classList.contains('ready') && me.alive, c=$('thCrown');
  if (c.hidden===ready){ c.hidden=!ready; if (ready) buzz('good'); }
  if (ready){ const l=($('gdClaim').textContent ?? '').trim(); if (c.title!==l){ c.title=l; c.setAttribute('aria-label',l); } }
  // the way to the Grand Ducat, along the top row
  const line=$('gdLine'), fill=$('gdLineFill'), on=!crown.hidden && me.alive;
  if (line.hidden===on) line.hidden=!on;
  if (on){ const k=Math.min(1,Math.max(0,me.gold)/GD_GOLD).toFixed(3); if (fill.dataset.k!==k){ fill.dataset.k=k; fill.style.transform=`scaleX(${k})`; } line.classList.toggle('full',+k>=1); }
  // the share drafted, on the Military tab
  const pct=+($('soldiers') as HTMLInputElement).value, badge=milBadge();
  const bt=pct>0 ? `${pct}%` : ''; if (badge.textContent!==bt) badge.textContent=bt;
  draftRow();
  // (the news line sits above the chips of the attacks under way, whatever their number)
  const ah=$('attacks').offsetHeight, att=ah ? `${ah+8}px` : '0px';
  if (att!==lastAtt){ lastAtt=att; document.documentElement.style.setProperty('--att',att); }
}
let lastAtt='', badgeEl: HTMLElement | null = null;
function milBadge(){
  if (!badgeEl){ badgeEl=document.createElement('b'); badgeEl.className='tabn pct'; badgeEl.setAttribute('aria-hidden','true'); document.querySelector('.qbuild .cat[data-cat=military]')!.append(badgeEl); }
  return badgeEl;
}
/** The conscription row, on a phone, only while the sheets it goes with are open (Military's buildings, the Armies), or the tutorial's
    lesson on it is. */
function draftRow(){
  const mil=!$('buildPanel').hidden && document.querySelector('.qbuild .cat[data-cat=military]')?.getAttribute('aria-expanded')==='true';
  const want=isPhone() && client.state==='play' && (mil || armiesOpen() || document.body.classList.contains('tut-draft'));
  if (document.body.classList.contains('draft')!==want) document.body.classList.toggle('draft',want);
}
