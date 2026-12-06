/* ---------- the page in the player's language (since v151) ----------
   In a language other than English the whole page is translated as it changes: every text written into it (panels, toasts, the log,
   tooltips, button labels, placeholders) goes through tr() (core/i18n.ts) the moment it appears, so the code writing the page stays in
   English. The title's switch (EN / RU) keeps his choice in this browser and loads the page again in it. */
import { $ } from './dom';
import { lang, LANGS, LANG_KEY, tr, type Lang } from '../core/i18n';

const ATTRS=['title','aria-label','placeholder','alt'];
const SKIP=new Set(['SCRIPT','STYLE','TEXTAREA','INPUT','CODE']);
const keep = (el: Element | null) => !!el && (SKIP.has(el.tagName) || !!el.closest('[data-notr]'));

function text(n: Text){
  const v=n.data; if (!/[A-Za-z]/.test(v) || keep(n.parentElement)) return;
  const r=tr(v); if (r!==v) n.data=r;
}
function attrs(el: Element){
  if (el.closest('[data-notr]')) return;   // (a field's placeholder and label are translated, though not what is typed in it)
  for (const a of ATTRS){ const v=el.getAttribute(a); if (v && /[A-Za-z]/.test(v)){ const r=tr(v); if (r!==v) el.setAttribute(a,r); } }
}
function walk(root: Node){
  if (root.nodeType===3){ text(root as Text); return; }
  if (root.nodeType!==1 && root.nodeType!==11) return;
  if (root.nodeType===1){ attrs(root as Element); if (keep(root as Element)) return; }
  const it=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,{ acceptNode: n => n.nodeType===3 && keep(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let n=it.nextNode(); n; n=it.nextNode()){ if (n.nodeType===3) text(n as Text); else attrs(n as Element); }
}

/** Translates the page now and from then on (in English: nothing to do). Called first thing at boot (main.ts). */
export function setupLang(){
  document.documentElement.lang=lang;
  if (lang!=='en'){
    document.title=tr(document.title);
    walk(document.body);
    new MutationObserver(list => {
      for (const m of list){
        if (m.type==='characterData') text(m.target as Text);
        else if (m.type==='attributes') attrs(m.target as Element);
        else for (const n of m.addedNodes) walk(n);
      }
    }).observe(document.body,{ subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:ATTRS });
  }
  const b=document.getElementById('langBtn');
  if (b){
    const cur=LANGS.find(l => l.id===lang)!, next=LANGS[(LANGS.indexOf(cur)+1)%LANGS.length];
    b.dataset.notr='';
    $('langCur').textContent=cur.short;
    b.title=b.ariaLabel=`${cur.name} · ${next.id==='en' ? 'Switch to English' : 'Переключить на русский'}`;
    b.onclick=() => setLang(next.id);
  }
}
/** Speaks `l` from now on: kept in this browser, the page loaded again in it. */
export function setLang(l: Lang){
  try { localStorage.setItem(LANG_KEY,l); } catch { /* no storage */ }
  location.reload();
}
