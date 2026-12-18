export type RGB = number[];

export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
export const hexRGB = (h: string): RGB => [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
export const shade = (c: RGB, f: number) => f >= 0 ? mixc(c,[255,255,255],f) : mixc(c,[0,0,0],-f);
export const css = (c: RGB) => `rgb(${c[0]|0},${c[1]|0},${c[2]|0})`;
export const pack = (r: number, g: number, b: number) => (255<<24 | clamp(b|0,0,255)<<16 | clamp(g|0,0,255)<<8 | clamp(r|0,0,255)) >>> 0;
export const fmt = (n: number): string => { if (n<0) return '-'+fmt(-n); return n >= 1e6 ? (n/1e6).toFixed(n >= 1e7 ? 0 : 1)+'M' : n >= 1e4 ? Math.round(n/1e3)+'k' : n >= 1e3 ? (n/1e3).toFixed(1)+'k' : String(Math.round(n)); };
export const fmtTime = (s: number) => { s = Math.floor(s); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };

/** Counts by whole-number key (since v187): keys and counts in typed arrays (open addressing), emptied in no time (a new round), for the counts
    a tick makes and lets go again (a Map was made, or emptied and grown, anew each time: garbage every tick). A key never counted reads 0. */
export class Counts {
  private key: Int32Array; private cnt: Int32Array; private st: Uint32Array; private round=1; private n=0; private bits: number;
  constructor(bits=10){ this.bits=bits; const s=1<<bits; this.key=new Int32Array(s); this.cnt=new Int32Array(s); this.st=new Uint32Array(s); }
  private at(k: number){ const m=(1<<this.bits)-1, st=this.st, key=this.key, r=this.round; let i=Math.imul(k,0x9E3779B1)>>>(32-this.bits); while (st[i]===r && key[i]!==k) i=(i+1)&m; return i; }
  get(k: number){ const i=this.at(k); return this.st[i]===this.round ? this.cnt[i] : 0; }
  add(k: number, d: number){
    let i=this.at(k);
    if (this.st[i]!==this.round){ if ((this.n+1)*2>(1<<this.bits)){ this.grow(); i=this.at(k); } this.st[i]=this.round; this.key[i]=k; this.cnt[i]=0; this.n++; }
    this.cnt[i]+=d;
  }
  clear(){ this.n=0; if (++this.round===0xffffffff){ this.st.fill(0); this.round=1; } }
  private grow(){
    const ok=this.key, oc=this.cnt, os=this.st, r=this.round;
    this.bits++; const s=1<<this.bits; this.key=new Int32Array(s); this.cnt=new Int32Array(s); this.st=new Uint32Array(s); this.round=1; this.n=0;
    for (let i=0;i<os.length;i++) if (os[i]===r){ const j=this.at(ok[i]); this.st[j]=1; this.key[j]=ok[i]; this.cnt[j]=oc[i]; this.n++; }
  }
}
/** Things by small whole-number id: an array indexed by id, which is filled and emptied again cheaply (emptied in no time), far cheaper than
    a Map of thousands rebuilt every tick (moved here from sim/war.ts in v182). */
export class IdMap<T> {
  // (since v182 an entry is live while its stamp is this round's: clear() is a new round, not a write to every entry. Every 256 rounds the
  // entries are wiped for good, so people gone from the game are not held on to)
  private a: (T | undefined)[]=[]; private g=new Uint32Array(1024); private gen=1;
  get(id: number){ return id>=0 && id<this.g.length && this.g[id]===this.gen ? this.a[id] : undefined; }
  has(id: number){ return id>=0 && id<this.g.length && this.g[id]===this.gen; }
  set(id: number, h: T){
    const a=this.a; if (id>=a.length) for (let k=a.length;k<=id;k++) a.push(undefined);   // (grown densely: a write far past its end would turn the array into a slow dictionary; since v164)
    if (id>=this.g.length){ const g=new Uint32Array(Math.max(id+1,this.g.length*2)); g.set(this.g); this.g=g; }
    a[id]=h; this.g[id]=this.gen; return this;
  }
  delete(id: number){ if (id>=0 && id<this.g.length && this.g[id]===this.gen){ this.g[id]=0; this.a[id]=undefined; } }
  clear(){ this.gen++; if ((this.gen&255)===0){ const a=this.a; for (let i=0;i<a.length;i++) a[i]=undefined; this.g.fill(0); this.gen++; } }
  // (wiped by a loop: since v187; Chrome's a.fill(undefined) made the whole list again as a list of numbers, and the next person written into it
  // made it again as a list of people: two lists hundreds of thousands long made and thrown away every 256 rounds, for the collector to clear)
}
/** A set of small non-negative whole numbers (people's ids, plots) that is emptied in no time: each member is marked with the set's current
    round, and emptying it starts a new round (since v152, for the sets the simulation fills and empties every tick: no hashing, no garbage).
    Only add, has and clear: it cannot be listed. */
export class StampSet {
  private m: Uint32Array; private round=1;
  constructor(size=1024){ this.m=new Uint32Array(size); }
  add(k: number){ if (k>=this.m.length){ const g=new Uint32Array(Math.max(k+1,this.m.length*2)); g.set(this.m); this.m=g; } this.m[k]=this.round; return this; }
  has(k: number){ return k>=0 && k<this.m.length && this.m[k]===this.round; }
  clear(){ if (++this.round===0xffffffff){ this.m.fill(0); this.round=1; } }
}
