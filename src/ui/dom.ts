export const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** Writes that touch the page only when the value changes (since v182: the panels rewrote dozens of elements five times a second, the same
    text each time, and the browser laid the page out again for it). */
export const txt = (el: HTMLElement, s: string) => { if (el.textContent!==s) el.textContent=s; };
export const htm = (el: HTMLElement, s: string) => { if (el.dataset.h!==s){ el.dataset.h=s; el.innerHTML=s; } };
export const hide = (el: HTMLElement, h: boolean) => { if (el.hidden!==h) el.hidden=h; };
export const sty = (el: HTMLElement, k: 'width'|'left'|'top'|'maxHeight', v: string) => { const key='s'+k; if (el.dataset[key]!==v || el.style[k]===''){ el.dataset[key]=v; el.style[k]=v; } };   // (by the value last written: the browser rewrites a calc() its own way)
export const attr = (el: HTMLElement, k: string, v: string) => { if (el.getAttribute(k)!==v) el.setAttribute(k,v); };
