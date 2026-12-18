/* ---------- sprite keys by numbers (since v187) ----------
   The sprites of the people are kept by their arguments; the caches looked them up by a string made of them, a new string for every person
   drawn, every frame. In front of those caches, caches by one number made of the same arguments. */
/** A figure's sprite arguments as one number below 2^30 (a small integer to the engine: no number made for it on the heap, looked up as an
    integer), for the caches in front of the sprites made by name; -1 if one is out of the ranges it packs (kingdom o under 256, a under 512,
    look b under 16, frame under 4, wound under 4, t under 16): that sprite is looked up by its name as before. */
export function spriteNo(o: number, a: number, b: number, frame: number, left: boolean, wound: number, t: number){
  if (!(o>=0 && o<256 && a>=0 && a<512 && b>=0 && b<16 && frame>=0 && frame<4 && wound>=0 && wound<4 && t>=0 && t<16) || (o|0)!==o || (a|0)!==a || (b|0)!==b || (frame|0)!==frame || (wound|0)!==wound || (t|0)!==t) return -1;
  return (((((o*512+a)*16+b)*4+frame)*2+(left ? 1 : 0))*64+wound*16+t)|0;
}
/** Each horse's coat by a number, for the caches by numbers. */
const coatNo=new Map<string, number>();
export function coatIndex(coat: string){ let k=coatNo.get(coat); if (k===undefined){ k=coatNo.size; coatNo.set(coat,k); } return k; }
