/* ---------- phones (since v109; redone in v194) ----------
   On a phone (style.css: narrow, or held on its side, PHONE_Q) the kingdom card is a strip that opens on a tap, the goods a row under it,
   the bottom bar the four building menus and the Armies tab with the conscription slider, and every panel a sheet over the map: one sheet
   at a time (opening one folds whatever else was open, so they never pile up). The leaderboard is there only over the overview, a tap on it
   for more of it. Nothing here changes the desktop: the classes it toggles only mean something inside the phone query, and the sheets close
   one another only on a phone. */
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
    { el:$('tbPopMenu'), open:shown('tbPopMenu'), close:() => $('tbPop').click(), was:false },
    { el:board, open:() => board.classList.contains('open'), close:() => board.classList.remove('open'), was:false },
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
    } finally { busy=false; }
  };
  const mo=new MutationObserver(look);
  for (const s of sheets) mo.observe(s.el,{ attributes:true, attributeFilter:['hidden','class'] });
}
