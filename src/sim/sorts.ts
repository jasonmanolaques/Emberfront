// Sorts with no garbage (since v185). Array.prototype.sort copies what it sorts into a list of its own every time, and a comparator that
// returns a double can box it at every comparison: in a tick's hot loops (every kingdom's houses, its people by id) that was a steady stream
// of garbage. These sort in place, a merge sort (runs of 16 by insertion, then merged by doubling) through a list kept for the purpose.
// Every order here is a total one (plots and ids are never equal), so the result is the same as any sort's, the browser's included.
import type { Human } from './state';

let TMP=new Int32Array(256);
/** Sorts L[0..n) (plots) in place by K[plot] ascending, ties by plot. */
export function sortPlotsBy(L: Int32Array, n: number, K: Float64Array){
  for (let s=0;s<n;s+=16){
    const e=Math.min(n,s+16);
    for (let i=s+1;i<e;i++){ const v=L[i], kv=K[v]; let j=i-1; while (j>=s){ const u=L[j], ku=K[u]; if (ku<kv || (ku===kv && u<v)) break; L[j+1]=u; j--; } L[j+1]=v; }
  }
  if (n<=16) return;
  if (TMP.length<n) TMP=new Int32Array(n*2);
  let src: Int32Array=L, dst: Int32Array=TMP;
  for (let w=16;w<n;w*=2){
    for (let lo=0;lo<n;lo+=2*w){
      const mid=Math.min(n,lo+w), hi=Math.min(n,lo+2*w); let i=lo, j=mid, k=lo;
      while (i<mid && j<hi){ const a=src[i], b=src[j], ka=K[a], kb=K[b]; if (kb<ka || (kb===ka && b<a)){ dst[k++]=b; j++; } else { dst[k++]=a; i++; } }
      while (i<mid) dst[k++]=src[i++];
      while (j<hi) dst[k++]=src[j++];
    }
    const t=src; src=dst; dst=t;
  }
  if (src!==L) for (let i=0;i<n;i++) L[i]=src[i];
}

const TMPH: Human[]=[], OUTH: Human[]=[], TMPM: Human[]=[];
/** Sorts L[0..n) (people) in place by id. Mostly they come nearly in order (a kingdom's people in the order of everyone, where each one gone
    was replaced by the newest): walked from the end, those that keep the order stay, the few that break it are set aside, sorted, and merged
    back in, in a single pass. */
export function sortById(L: Human[], n: number){
  if (n<2) return;
  // from the end: the run kept falls in id; one above the last kept is out of place
  let nk=0, no=0, last=Infinity;
  while (TMPH.length<n) TMPH.push(L[0]);   // (grown with people, so the lists keep one kind of element)
  for (let i=n-1;i>=0;i--){ const h=L[i]; if (h.id<last){ TMPH[nk++]=h; last=h.id; } else OUTH[no++]=h; }
  if (!no) return;   // (in order already)
  if (no*4>n){ mergeSortById(L,n); return; }   // (much out of order: sorted whole)
  // the kept, in TMPH from the highest id down; the others sorted, then the two merged into L from the front
  if (no>1) mergeSortById(OUTH,no);
  let i=nk-1, j=0, k=0;
  while (i>=0 && j<no){ const a=TMPH[i], b=OUTH[j]; if (b.id<a.id){ L[k++]=b; j++; } else { L[k++]=a; i--; } }
  while (i>=0) L[k++]=TMPH[i--];
  while (j<no) L[k++]=OUTH[j++];
}
let KEYS=new Float64Array(256);
const IDX=65536;   // (a list's places packed under its ids, one number each: exact, far below 2^53; no kingdom has that many people)
/** Sorts L[0..n) by id: since v186 each one's id and place packed in one number, and those numbers sorted by the engine's own numeric sort
    (no comparator to call, no person looked at again); a merge sort comparing the people before, looking up two ids at every step. */
function mergeSortById(L: Human[], n: number){
  if (n<2) return;
  if (n>=IDX){ mergeSortByIdSlow(L,n); return; }
  if (KEYS.length<n) KEYS=new Float64Array(Math.max(n,KEYS.length*2));
  while (TMPM.length<n) TMPM.push(L[0]);   // (a list of its own: sortById's kept run is in TMPH)
  const K=KEYS;
  for (let i=0;i<n;i++){ const h=L[i]; TMPM[i]=h; K[i]=h.id*IDX+i; }
  const S=K.subarray(0,n); S.sort();
  for (let i=0;i<n;i++) L[i]=TMPM[S[i]%IDX];
}
function mergeSortByIdSlow(L: Human[], n: number){
  for (let s=0;s<n;s+=16){
    const e=Math.min(n,s+16);
    for (let i=s+1;i<e;i++){ const v=L[i], id=v.id; let j=i-1; while (j>=s){ const u=L[j]; if (u.id<id) break; L[j+1]=u; j--; } L[j+1]=v; }
  }
  if (n<=16) return;
  while (TMPM.length<n) TMPM.push(L[0]);   // (a list of its own: sortById's kept run is in TMPH)
  let src=L, dst=TMPM;
  for (let w=16;w<n;w*=2){
    for (let lo=0;lo<n;lo+=2*w){
      const mid=Math.min(n,lo+w), hi=Math.min(n,lo+2*w); let i=lo, j=mid, k=lo;
      while (i<mid && j<hi){ const a=src[i], b=src[j]; if (b.id<a.id){ dst[k++]=b; j++; } else { dst[k++]=a; i++; } }
      while (i<mid) dst[k++]=src[i++];
      while (j<hi) dst[k++]=src[j++];
    }
    const t=src; src=dst; dst=t;
  }
  if (src!==L) for (let i=0;i<n;i++) L[i]=src[i];
}
