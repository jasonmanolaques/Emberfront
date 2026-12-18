export const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** Writes that touch the page only when the value changes (since v182: the panels rewrote dozens of elements five times a second, the same
    text each time, and the browser laid the page out again for it). */
export const txt = (el: HTMLElement, s: string) => { if (el.textContent!==s) el.textContent=s; };
export const htm = (el: HTMLElement, s: string) => { if (el.dataset.h!==s){ el.dataset.h=s; el.innerHTML=s; } };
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
