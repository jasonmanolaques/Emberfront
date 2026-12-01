/* ---------- phones (since v109) ----------
   On a narrow screen (style.css, max-width 640px) the kingdom card is a strip that opens on a tap, and the leaderboard sits behind a
   button. Nothing here changes the desktop: the classes it toggles only mean something inside the phone query. */
import { $ } from './dom';

export const isPhone = () => typeof matchMedia==='function' && matchMedia('(max-width:640px)').matches;

export function setupPhone(){
  const me=$('me'), board=$('board'), btn=$('boardBtn');
  me.addEventListener('click', e => {
    if (!isPhone()) return;
    const t=e.target as HTMLElement;
    if (t.closest('#meJobsCell, button, a, input')) return;   // (its own controls keep their clicks)
    me.classList.toggle('open');
  });
  btn.addEventListener('click', () => { const open=board.classList.toggle('open'); btn.setAttribute('aria-expanded',String(open)); });
}
