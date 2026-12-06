/* ---------- the flags at full size (since v138; scanned and redrawn in v139) ----------
   The 12×8 flags (core/countries.ts) stay for what is tiny: an army's standard, a boat's, a capital's, a province's pattern.
   Wherever a flag is shown big (the panels, the lists, the names on the map) it is this one, 36×24 for most (a flag whose stripes
   cannot share 24 rows evenly has its own grid, as the United States' 13 stripes of 3 pixels: it is scaled to the same 3:2 box).
   The pixels are generated (core/flagdata.ts, by tools/flags): the countries scanned from real flags, the realms of the past and of
   legend drawn in shapes, each made exactly symmetric where the design is. A realm missing there has its 12×8 flag enlarged by Scale3x. */
import { flagPixels, FLAG_W, FLAG_H } from './countries';
import { FLAG_DATA } from './flagdata';

export const HI_W = 36, HI_H = 24;
export interface HiFlag { w: number; h: number; px: string[] }

/** Scale3x: a pixel picture three times as big, its diagonal steps rounded off instead of copied as blocks. */
export function scale3x(p: string[], w: number, h: number): string[] {
  const at=(x: number, y: number) => p[Math.min(h-1,Math.max(0,y))*w+Math.min(w-1,Math.max(0,x))], W=w*3, out: string[]=new Array(W*h*3);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++){
    const A=at(x-1,y-1), B=at(x,y-1), C=at(x+1,y-1), D=at(x-1,y), E=at(x,y), F=at(x+1,y), G=at(x-1,y+1), H=at(x,y+1), I=at(x+1,y+1);
    let e=[E,E,E,E,E,E,E,E,E];
    if (B!==H && D!==F){
      e=[ D===B ? D : E,
        (D===B && E!==C) || (B===F && E!==A) ? B : E,
        B===F ? F : E,
        (D===B && E!==G) || (D===H && E!==A) ? D : E,
        E,
        (B===F && E!==I) || (H===F && E!==C) ? F : E,
        D===H ? D : E,
        (D===H && E!==I) || (H===F && E!==G) ? H : E,
        H===F ? F : E ];
    }
    for (let j=0;j<3;j++) for (let i=0;i<3;i++) out[(y*3+j)*W+x*3+i]=e[j*3+i];
  }
  return out;
}

/** Whether a realm has a full-size flag of its own (the rest are their small flag, enlarged). */
export const hiDrawn = (code: string) => code in FLAG_DATA;
const KEY = 'abcdefghijklmnop';
const cache = new Map<string, HiFlag>();
/** A realm's full-size flag: its size and its pixels (colours, row by row). */
export function flagHi(code: string): HiFlag {
  let f=cache.get(code);
  if (!f){
    const d=FLAG_DATA[code];
    if (d){
      const px: string[]=[];
      for (const row of d.rows) for (const m of row.matchAll(/([a-p])(\d*)/g)){ const c=d.pal[KEY.indexOf(m[1])], n=m[2] ? +m[2] : 1; for (let i=0;i<n;i++) px.push(c); }
      f={ w:d.w, h:d.h, px };
    }
    else f={ w:FLAG_W*3, h:FLAG_H*3, px:scale3x(flagPixels(code),FLAG_W,FLAG_H) };
    cache.set(code,f);
  }
  return f;
}
