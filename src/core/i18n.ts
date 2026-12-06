/* ---------- the game's language (since v151) ----------
   Each player picks the language the game speaks to him (the title's EN / RU switch, ui/lang.ts); it is his own, kept in this browser,
   and changes nothing for anyone else. The game is written in English; another language is a dictionary from the English (i18n/ru.ts):
   - exact texts ("Declare war") and names (countries, regions, units, styles);
   - templates for texts with something put in them: "{} declares war on {}" matches "Peru declares war on Chile", and its Russian
     "{0} объявляет войну: {1}" is filled with the pieces, each a name translated in its turn. A piece may choose a word by the number in
     another: "{0} {0|солдат|солдата|солдат}" (one, few, many);
   - a text found nowhere is tried in parts, cut at " · ", ": ", " — " and the like, and what is left stays English (a name a player typed).
   The page is translated as it changes (ui/lang.ts watches it), so the code that writes it stays in English; the map's own lettering on
   the canvas asks tr() where it is drawn. */
import { RU_TEXT, RU_NAMES } from '../i18n/ru';

export type Lang = 'en' | 'ru';
export const LANGS: { id: Lang; name: string; short: string }[] = [
  { id:'en', name:'English', short:'EN' },
  { id:'ru', name:'Русский', short:'RU' },
];
export const LANG_KEY='emberfront.lang';

function initial(): Lang {
  try {
    const s=localStorage.getItem(LANG_KEY); if (s==='en' || s==='ru') return s;
    if (typeof navigator!=='undefined' && /^ru\b/i.test(navigator.language || '')) return 'ru';   // (a Russian browser: Russian until he says otherwise)
  } catch { /* no storage */ }
  return 'en';
}
export let lang: Lang = typeof window==='undefined' ? 'en' : initial();
/** For the tests: speak `l` from now on (the page itself changes language by reloading: ui/lang.ts). */
export function useLang(l: Lang){ lang=l; cache.clear(); }

interface Tpl { re: RegExp; to: string }
let exact: Map<string, string> | null = null, tpls: Tpl[] = [];
const cache=new Map<string, string>();

function build(){
  exact=new Map();
  const all: [string, string][]=[...Object.entries(RU_NAMES), ...Object.entries(RU_TEXT)];
  const t: (Tpl & { lit: number })[]=[];
  for (const [en,ru] of all){
    if (!en.includes('{}')){ exact.set(en,ru); continue; }
    const parts=en.split('{}'), lit=parts.join('').length;
    const re=new RegExp('^'+parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('((?:(?! · ).)+?)')+'$','s');   // (a piece never spans a " · ": a line of such parts is split up instead)
    t.push({ re, to: ru, lit });
  }
  t.sort((a,b) => b.lit-a.lit);   // (the most particular first: "{} declares war on {}" before "{} on {}")
  tpls=t;
}

/** The form of a Russian word for the number n: one (1, 21), few (2-4, 22-24), many (5-20, 25-30, ...). */
export function ruForm(n: number, one: string, few: string, many: string){
  const a=Math.abs(Math.trunc(n)), m10=a%10, m100=a%100;
  if (m10===1 && m100!==11) return one;
  if (m10>=2 && m10<=4 && (m100<12 || m100>14)) return few;
  return many;
}
const numOf = (s: string) => { const m=s.replace(/\s/g,'').match(/-?\d+(?:[.,]\d+)?/); if (!m) return 5; const v=parseFloat(m[0].replace(',','.')); return /[.,]/.test(m[0]) || /\d[kM]/.test(s) ? 5 : v; };

function fill(to: string, got: string[], depth: number): string {
  return to.replace(/\{(\d+)(?:\|([^|}]*)\|([^|}]*)\|([^|}]*))?\}/g,(_,i: string,one?: string,few?: string,many?: string) => {
    const v=got[+i] ?? '';
    if (one!==undefined) return ruForm(numOf(v),one,few!,many!);
    return piece(v,depth+1);
  });
}
/** A piece put into a template: a name, a number, or a smaller text of its own. */
function piece(s: string, depth: number): string {
  if (!/[A-Za-z]/.test(s)) return s;
  const e=exact!.get(s); if (e!==undefined) return e;
  return depth>2 ? s : find(s,depth) ?? s;
}
/** A number with its unit alone ("60s", "+5.5/s"). */
const UNIT=/^([+\-−]?[\d.,]+\s?)(s|\/s|\/min|min|k)$/, RU_UNIT: Record<string, string> = { 's':' с', '/s':'/с', '/min':'/мин', 'min':' мин', 'k':'k' };
const CUTS=[' · ',' — ',': ','; ',' / ',' | ',', '];
function find(s: string, depth: number): string | null {
  const e=exact!.get(s); if (e!==undefined) return e;
  for (const t of tpls){ const m=t.re.exec(s); if (m) return fill(t.to,m.slice(1),depth); }
  const u=UNIT.exec(s); if (u) return u[1]+(RU_UNIT[u[2]] ?? u[2]);
  for (const c of CUTS) if (s.includes(c)){
    const parts=s.split(c); let any=false;
    const out=parts.map(p => { const lead=p.match(/^\s*/)![0], tail=p.match(/\s*$/)![0], core=p.trim(); if (!core) return p; const r=find(core,depth+1); if (r!==null){ any=true; return lead+r+tail; } return p; });
    if (any) return out.join(c);
  }
  return null;
}

/** The text in the player's language (English as it is). Leading and trailing spaces, and text with no letters, are kept. */
export function tr(s: string): string {
  if (lang==='en' || !s || !/[A-Za-z]/.test(s)) return s;
  const hit=cache.get(s); if (hit!==undefined) return hit;
  if (!exact) build();
  const lead=s.match(/^\s*/)![0], tail=s.length>lead.length ? s.match(/\s*$/)![0] : '', core=s.slice(lead.length,s.length-tail.length);
  const u=UNIT.exec(core), r=u ? u[1]+(RU_UNIT[u[2]] ?? u[2]) : find(core,0), out=r===null ? s : lead+r+tail;
  if (r===null) missed(core);
  if (cache.size>5000) cache.clear();
  cache.set(s,out);
  return out;
}
/** Texts asked for that no dictionary entry covered (the coverage check reads them: window.emberfront.i18nMissing). */
export const missing=new Set<string>();
function missed(s: string){ if (missing.size<4000) missing.add(s); }
/** A name (a country's, a region's, a unit's) in the player's language: only an exact entry, never a part (a player's own name stays as typed). */
export function trName(s: string): string {
  if (lang==='en' || !s) return s;
  if (!exact) build();
  return exact!.get(s) ?? s;
}
