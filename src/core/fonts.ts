/* ---------- the lettering of a kingdom's name (since v150) ----------
   A logged-in player may choose how his kingdom's name is written on the map: over his land up close, and in the big curved name over his
   regions in the overview. Bots, and a player who has not chosen, keep the game's own lettering. Purely the look: online the choice goes
   to every player with the match's start. The faces come from Google Fonts (index.html loads their stylesheet; a face is fetched the first
   time it is used: fontReady below). The map sizes a name so it runs as wide as in the game's own lettering (render.ts). */
export interface NameFont { id: string; name: string; family: string; weight: number; lower?: boolean }   // lower: blackletter, whose capitals
// alone are hard to read: the overview writes the name as typed instead of in capitals

export const DEFAULT_FONT: NameFont = { id:'', name:'Classic', family:'Barlow Semi Condensed', weight:700 };
export const FONT_LIST: NameFont[] = [
  { id:'imperial',  name:'Imperial',  family:'Cinzel',               weight:700 },
  { id:'regal',     name:'Regal',     family:'Cinzel Decorative',    weight:700 },
  { id:'senate',    name:'Senate',    family:'Marcellus SC',         weight:400 },
  { id:'celtic',    name:'Celtic',    family:'Uncial Antiqua',       weight:400 },
  { id:'fraktur',   name:'Fraktur',   family:'UnifrakturMaguntia',   weight:400, lower:true },
  { id:'gothic',    name:'Gothic',    family:'Grenze Gotisch',       weight:700 },
  { id:'corsair',   name:'Corsair',   family:'Pirata One',           weight:400, lower:true },
  { id:'chronicle', name:'Chronicle', family:'MedievalSharp',        weight:400 },
  { id:'oldprint',  name:'Old Print', family:'IM Fell English SC',   weight:400 },
  { id:'arcane',    name:'Arcane',    family:'Metamorphous',         weight:400 },
  { id:'swash',     name:'Swash',     family:'Berkshire Swash',      weight:400 },
  { id:'quill',     name:'Quill',     family:'Fondamento',           weight:400 },
  { id:'iron',      name:'Iron',      family:'Germania One',         weight:400 },
  { id:'frontier',  name:'Frontier',  family:'Rye',                  weight:400 },
  { id:'pixel',     name:'Pixel',     family:'Pixelify Sans',        weight:700 },
];
export const FONT_IDS = new Set(FONT_LIST.map(f => f.id));
const BY_ID = new Map(FONT_LIST.map(f => [f.id, f] as const));
export const fontById = (id: string | undefined): NameFont => (id!==undefined ? BY_ID.get(id) : undefined) ?? DEFAULT_FONT;   // (a lookup, not a search: asked for each name every frame)
/** The canvas font for `f` at `px` pixels (the game's own as the fallback while a face loads). */
export const fontCss = (f: NameFont, px: number) => `${f.weight} ${px}px "${f.family}", "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`;

const asked=new Set<string>(), ready=new Set<NameFont>();
/** Fetches a face the first time it is wanted (a canvas does not ask for one by itself); true once it can be drawn. */
export function fontReady(f: NameFont): boolean {
  if (typeof document==='undefined' || !document.fonts) return true;
  if (ready.has(f)) return true;   // (a face once loaded stays: asked for each name every frame, so not checked again)
  const spec=`${f.weight} 20px "${f.family}"`;
  if (document.fonts.check(spec)){ ready.add(f); return true; }
  if (!asked.has(f.id)){ asked.add(f.id); document.fonts.load(spec).catch(() => {}); }
  return false;
}
