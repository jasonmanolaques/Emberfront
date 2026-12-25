export const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** Writes that touch the page only when the value changes (since v182: the panels rewrote dozens of elements five times a second, the same
    text each time, and the browser laid the page out again for it). */
export const txt = (el: HTMLElement, s: string) => {
  // (an element of one text: its text set in place, since v189; textContent put a new text node in the old one's place, and the page laid
  // out a new piece of text for it: an object or two for the collector every change, for every number on the panels. And by the words last
  // given it, not by what the page holds: in a language other than English the page holds them translated, never the same as given, and
  // each look wrote every one of them again, to be translated again)
  const f=el.firstChild;
  if (f!==null && f===el.lastChild && f.nodeType===3 && s!==''){ if (said.get(f as Text)===s) return; said.set(f as Text,s); if ((f as Text).data!==s) (f as Text).data=s; return; }
  if (el.textContent!==s){ el.textContent=s; const n=el.firstChild; if (n!==null && n.nodeType===3) said.set(n as Text,s); }
};
const said=new WeakMap<Text, string>();   // (each text node txt wrote: the words it was given, before any translation)
const tips=new WeakMap<HTMLElement, string>();
/** el.title=v when v is not what was given last (by the words given: in another language the page holds them translated). */
export const tip = (el: HTMLElement, v: string) => { if (tips.get(el)===v) return; tips.set(el,v); el.title=v; };
export const htm = (el: HTMLElement, s: string) => setHTML(el,s);   // (since v189 by setHTML: before, the HTML kept in a data-h attribute and parsed afresh whenever it changed)
export const hide = (el: HTMLElement, h: boolean) => { if (el.hidden!==h) el.hidden=h; };
export const sty = (el: HTMLElement, k: 'width'|'left'|'top'|'maxHeight', v: string) => { const key='s'+k; if (el.dataset[key]!==v || el.style[k]===''){ el.dataset[key]=v; el.style[k]=v; } };   // (by the value last written: the browser rewrites a calc() its own way)
export const attr = (el: HTMLElement, k: string, v: string) => { if (el.getAttribute(k)!==v) el.setAttribute(k,v); };
/** An element's offsetTop+offsetHeight as of the last layout, kept up by a ResizeObserver (since v187: read straight after the panels were
    written, every frame, it made the browser lay the page out there and then). Its first call reads it at once. */
const bottoms=new WeakMap<HTMLElement, number>(); let bottomRO: ResizeObserver | null=null;
export function bottomOf(el: HTMLElement){
  let v=bottoms.get(el);
  if (v===undefined){
    v=el.offsetTop+el.offsetHeight; bottoms.set(el,v);
    if (typeof ResizeObserver!=='undefined'){
      bottomRO ??= new ResizeObserver(es => { for (const e of es){ const t=e.target as HTMLElement; bottoms.set(t,t.offsetTop+t.offsetHeight); } });   // (after the layout: no layout of its own)
      bottomRO.observe(el,{ box:'border-box' });
    } else bottoms.delete(el);   // (no observer: read every time, as before)
  }
  return v;
}

/* ---------- panels written again in place (since v189) ----------
   A panel written again is most often the same tags in the same order with some words or attribute values changed: a count, a timer, the
   width of a bar, a title. Then its nodes are kept and only what changed is set on them; anything else (another tag, a tag more or less, a
   comment, a character reference not known here, a form field) is parsed afresh, as innerHTML always did. What the page shows is the same
   either way: the parser is left out only where the nodes it would make would be the very ones there, with what changed set on them. Before,
   the panels were parsed again several times a second, every node of them made, styled, laid out and left for the collector: most of the
   garbage it had to clear in the late game. (A node kept may differ from a new one only in what nothing reads: the order of its attributes,
   and that it is the same node, so hover and focus stay on it.) */
const XHTML='http://www.w3.org/1999/xhtml';
/** What a piece of HTML is made of, in order: sig, its shape (each start tag's name, self-closing or not, each end tag's, and '#' for each
    run of text); each start tag's name and the text of its attributes; each run of text as written. */
interface Tokens { sig: string; tags: string[]; attrs: string[]; texts: string[] }
/** A panel as last written: its HTML and tokens, and the elements and text nodes the parser made for them (ok: they matched the tokens one
    to one when it did, so they may be written in place) with the parent of each (els' then tx'), and its first child and number of
    children then (anything else written into it since, by other code, and it is parsed afresh; inside it, the nodes of its HTML must
    still be where the parser put them: code may fill an element the HTML leaves empty, as the armies list's badges are filled, but then
    after every write of the panel). */
interface Shape { html: string; sig: string; attrs: string[]; texts: string[]; els: Element[]; tx: Text[]; par: (Node | null)[]; ok: boolean; first: Node | null; n: number }
const shapes=new WeakMap<HTMLElement, Shape>();
/** Tags whose content or state the parser treats in its own way (raw text, tables, forms and their fields, templates, the elements that
    take the parser out of an svg): HTML with any of them is always parsed afresh. */
const AFRESH=new Set(['script','style','textarea','title','pre','listing','xmp','iframe','noembed','noframes','noscript','plaintext','template',
  'select','option','optgroup','input','form','table','caption','colgroup','col','tbody','thead','tfoot','tr','td','th','font','math','annotation-xml','foreignobject','image',
  'html','head','body','frameset','frame']);
const ENT: Record<string, string>={ amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:'\u00a0' };
const isSpace = (c: number) => c===32 || c===9 || c===10 || c===12 || c===13;
const ANAME=/^[a-z_:][-a-z0-9_:.]*$/;
/** Text or an attribute value as the parser would make it, or null where that is not certain here (an unknown or odd character reference,
    a carriage return, a NUL). */
function decode(s: string): string | null {
  if (s.indexOf('\r')>=0 || s.indexOf('\0')>=0) return null;
  if (s.indexOf('&')<0) return s;
  let out='', i=0;
  for (;;){
    const j=s.indexOf('&',i); if (j<0){ out+=s.slice(i); return out; }
    out+=s.slice(i,j);
    const k=s.indexOf(';',j); if (k<0 || k-j>9) return null;
    const name=s.slice(j+1,k); let c: string | undefined;
    if (name.charCodeAt(0)===35){   // a number
      const hex=name.charCodeAt(1)===120 || name.charCodeAt(1)===88, digits=name.slice(hex ? 2 : 1);
      if (!digits || !(hex ? /^[0-9a-fA-F]+$/ : /^[0-9]+$/).test(digits)) return null;
      const code=parseInt(digits,hex ? 16 : 10);
      if (code<32 || (code>=0x7f && code<=0x9f) || (code>=0xd800 && code<=0xdfff) || code>0x10ffff) return null;
      c=String.fromCodePoint(code);
    } else c=ENT[name];
    if (c===undefined) return null;
    out+=c; i=k+1;
  }
}
let selfClosing=false;
/** Where the tag whose attributes start at k ends (its '>'), quoted values passed over; -1 if it doesn't. Sets selfClosing. */
function tagEnd(s: string, k: number){
  const L=s.length; selfClosing=false;
  while (k<L){
    const ch=s.charCodeAt(k);
    if (ch===62) return k;
    if (ch===47){ selfClosing=s.charCodeAt(k+1)===62; k++; continue; }
    if (ch===61){   // a value
      k++; while (k<L && isSpace(s.charCodeAt(k))) k++;
      const q=s.charCodeAt(k);
      if (q===34 || q===39){ const e=s.indexOf(q===34 ? '"' : "'",k+1); if (e<0) return -1; k=e+1; continue; }
      while (k<L && !isSpace(s.charCodeAt(k)) && s.charCodeAt(k)!==62) k++;
      continue;
    }
    k++;
  }
  return -1;
}
/** The tokens of a piece of HTML, or null if it is not of the plain kind written in place (see AFRESH; a comment or a doctype). */
function tokens(html: string): Tokens | null {
  const tags: string[]=[], attrs: string[]=[], texts: string[]=[], L=html.length; let sig='', i=0;
  while (i<L){
    const lt=html.indexOf('<',i);
    if (lt!==i){ const end=lt<0 ? L : lt; texts.push(html.slice(i,end)); sig+='#'; i=end; if (lt<0) break; }
    const c=html.charCodeAt(i+1);
    if (c===47){   // an end tag
      const gt=html.indexOf('>',i+2); if (gt<0) return null;
      sig+='</'+html.slice(i+2,gt).trim().toLowerCase()+'>'; i=gt+1; continue;
    }
    if (!((c>=65 && c<=90) || (c>=97 && c<=122))) return null;   // a comment, a doctype, a lone '<'
    let j=i+2; while (j<L){ const d=html.charCodeAt(j); if (isSpace(d) || d===47 || d===62) break; j++; }
    const name=html.slice(i+1,j).toLowerCase(); if (AFRESH.has(name)) return null;
    const gt=tagEnd(html,j); if (gt<0) return null;
    tags.push(name); attrs.push(html.slice(j,gt)); sig+='<'+name+(selfClosing ? '/>' : '>');
    i=gt+1;
  }
  return { sig, tags, attrs, texts };
}
/** A tag's attributes as [name, value, name, value…], values as the parser makes them, the first of a name only; null if not certain. */
function attrList(raw: string): string[] | null {
  const out: string[]=[], L=raw.length; let k=0;
  while (k<L){
    const ch=raw.charCodeAt(k); if (isSpace(ch) || ch===47){ k++; continue; }
    let e=k+1; while (e<L){ const d=raw.charCodeAt(e); if (isSpace(d) || d===61 || d===47) break; e++; }
    const name=raw.slice(k,e).toLowerCase(); k=e; if (!ANAME.test(name)) return null;   // (a name setAttribute would refuse: the parser's to make)
    while (k<L && isSpace(raw.charCodeAt(k))) k++;
    let value='';
    if (raw.charCodeAt(k)===61){
      k++; while (k<L && isSpace(raw.charCodeAt(k))) k++;
      const q=raw.charCodeAt(k); let v: string | null;
      if (q===34 || q===39){ const end=raw.indexOf(q===34 ? '"' : "'",k+1); if (end<0) return null; v=decode(raw.slice(k+1,end)); k=end+1; }
      else { let end=k; while (end<L && !isSpace(raw.charCodeAt(end))) end++; v=decode(raw.slice(k,end)); k=end; }
      if (v===null) return null; value=v;
    }
    let seen=false; for (let m=0;m<out.length;m+=2) if (out[m]===name){ seen=true; break; }
    if (!seen) out.push(name,value);
  }
  return out;
}
/** The panel as the parser has just made it from html: are its elements and text nodes the tokens', one to one, in order? */
function settle(el: HTMLElement, html: string, t: Tokens | null): Shape {
  const s: Shape={ html, sig:t ? t.sig : '', attrs:t ? t.attrs : [], texts:t ? t.texts : [], els:[], tx:[], par:[], ok:false, first:el.firstChild, n:el.childNodes.length };
  if (!t) return s;
  const all=el.getElementsByTagName('*'); if (all.length!==t.tags.length) return s;
  for (let k=0;k<all.length;k++){ const e=all[k]; if (e.localName.toLowerCase()!==t.tags[k]) return s; s.els.push(e); s.par.push(e.parentNode); }
  const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT); let k=0;
  for (let n=w.nextNode(); n; n=w.nextNode(), k++){ if (k>=t.texts.length || (n as Text).data!==decode(t.texts[k])) return s; s.tx.push(n as Text); s.par.push(n.parentNode); }
  if (k!==t.texts.length) return s;
  s.ok=true; return s;
}
/** The changes from the panel as last written (s) to t, set on its nodes: false (and nothing set) if one of them can't be set in place. */
function patch(s: Shape, t: Tokens): boolean {
  const E=s.els.length;   // (each node still where the parser put it: else something else wrote into the panel, and it is parsed afresh)
  for (let k=0;k<E;k++) if (s.els[k].parentNode!==s.par[k]) return false;
  for (let k=0;k<s.tx.length;k++) if (s.tx[k].parentNode!==s.par[E+k]) return false;
  const ops: (Element | string | null)[]=[];   // (element, name, value or null to remove; checked first, then set together)
  for (let k=0;k<t.attrs.length;k++){
    if (t.attrs[k]===s.attrs[k]) continue;
    const e=s.els[k]; if (e.namespaceURI!==XHTML) return false;   // (an svg's attributes: their names are the parser's to adjust)
    const a=attrList(s.attrs[k]), b=attrList(t.attrs[k]); if (!a || !b) return false;
    for (let m=0;m<b.length;m+=2){ let old: string | null=null; for (let n=0;n<a.length;n+=2) if (a[n]===b[m]){ old=a[n+1]; break; } if (old!==b[m+1]) ops.push(e,b[m],b[m+1]); }
    for (let n=0;n<a.length;n+=2){ let kept=false; for (let m=0;m<b.length;m+=2) if (b[m]===a[n]){ kept=true; break; } if (!kept) ops.push(e,a[n],null); }
  }
  const tx: (Text | string)[]=[];
  for (let k=0;k<t.texts.length;k++){ if (t.texts[k]===s.texts[k]) continue; const v=decode(t.texts[k]); if (v===null) return false; tx.push(s.tx[k],v); }
  for (let i=0;i<ops.length;i+=3){ const e=ops[i] as Element, v=ops[i+2] as string | null; if (v===null) e.removeAttribute(ops[i+1] as string); else e.setAttribute(ops[i+1] as string,v); }
  for (let i=0;i<tx.length;i+=2){ const n=tx[i] as Text, v=tx[i+1] as string; said.delete(n); if (n.data!==v) n.data=v; }
  return true;
}
/** el.innerHTML=html, written in place where it can be (see above). Writing the same HTML again does nothing. */
export function setHTML(el: HTMLElement, html: string){
  const s=shapes.get(el), same=!!s && el.firstChild===s.first && el.childNodes.length===s.n;
  if (s && same && s.html===html) return;
  const t=tokens(html);
  if (s && same && s.ok && t && t.sig===s.sig && patch(s,t)){ s.html=html; s.attrs=t.attrs; s.texts=t.texts; return; }
  el.innerHTML=html;
  shapes.set(el,settle(el,html,t));
}
/** The next setHTML of el parses afresh (for a panel some of whose nodes were changed by hand, to be as the HTML says again). */
export const forgetHTML = (el: HTMLElement) => { shapes.delete(el); };
/** A phone (since v194): narrow, or held on its side (short). The same query as the phone layout of style.css. */
export const PHONE_Q = '(max-width:640px), (max-height:500px)';
let phoneMQ: MediaQueryList | null = null;
export const isPhone = () => typeof matchMedia==='function' && (phoneMQ ??= matchMedia(PHONE_Q)).matches;
/** The share of its first size the interface is drawn at (--ui in style.css: 0.8, more on a phone; since v194 by the page's own rules,
    a constant before), kept from resize to resize. */
let uiK = 0;
if (typeof addEventListener==='function') addEventListener('resize',() => { uiK=0; });
export function uiScale(){
  if (!uiK){ const v=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')); uiK=v>0 ? v : 0.8; }
  return uiK;
}
