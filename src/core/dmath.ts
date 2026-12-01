/* ---------- deterministic maths (since v112) ----------
   In lockstep multiplayer every player's browser runs the same simulation and must reach the same numbers to the last bit. JavaScript
   promises that only for + - * / and Math.sqrt (correctly rounded, IEEE 754); Math.hypot, sin, cos, atan2, exp, log and the rest may differ
   in their last bits from one browser to another. The simulation uses these instead, built from the safe operations alone: range reduction
   and short series, good to about 1e-15 relative (more than the game needs), the same on every machine. */

const PI = 3.141592653589793, HALF_PI = 1.5707963267948966, LN2 = 0.6931471805599453;
const PIO2_HI = 1.5707963267341256, PIO2_LO = 6.077100506506192e-11;   // π/2 in two parts, so the reduction keeps its digits (Cody-Waite)

/** √(x² + y²), the same everywhere (Math.hypot may round differently between browsers). */
export const hypot = (x: number, y: number) => Math.sqrt(x*x+y*y);

/** sin of x on |x| ≤ π/4 (Taylor to x^15). */
function sinK(x: number){ const z=x*x; return x*(1+z*(-1/6+z*(1/120+z*(-1/5040+z*(1/362880+z*(-1/39916800+z*(1/6227020800+z*(-1/1307674368000)))))))); }
/** cos of x on |x| ≤ π/4 (Taylor to x^16). */
function cosK(x: number){ const z=x*x; return 1+z*(-1/2+z*(1/24+z*(-1/720+z*(1/40320+z*(-1/3628800+z*(1/479001600+z*(-1/87178291200+z*(1/20922789888000)))))))); }
/** x less n·π/2, and n mod 4: which quarter turn x is in. */
function reduce(x: number): [number, number] {
  const n=Math.round(x/HALF_PI), r=(x-n*PIO2_HI)-n*PIO2_LO;
  return [r, ((n%4)+4)%4];
}
export function dsin(x: number){ const [r,q]=reduce(x); return q===0 ? sinK(r) : q===1 ? cosK(r) : q===2 ? -sinK(r) : -cosK(r); }
export function dcos(x: number){ const [r,q]=reduce(x); return q===0 ? cosK(r) : q===1 ? -sinK(r) : q===2 ? -cosK(r) : sinK(r); }
export const dtan = (x: number) => dsin(x)/dcos(x);

const TAN15 = 0.2679491924311227, SQRT3 = 1.7320508075688772;
/** atan of x on |x| ≤ tan 15° (Taylor to x^21). */
function atanK(x: number){ const z=x*x; let s=0; for (let k=21;k>=3;k-=2) s=z*(((k-1)/2)%2 ? -1/k : 1/k)+z*s; return x*(1+s); }
export function datan(x: number): number {
  if (x!==x) return x;
  if (x<0) return -datan(-x);
  if (x>1) return HALF_PI-datan(1/x);
  if (x>TAN15) return PI/6+atanK((x*SQRT3-1)/(x+SQRT3));   // (atan x = 30° + atan((x√3-1)/(x+√3)))
  return atanK(x);
}
export function datan2(y: number, x: number): number {
  if (x>0) return datan(y/x);
  if (x<0) return y>=0 ? datan(y/x)+PI : datan(y/x)-PI;
  return y>0 ? HALF_PI : y<0 ? -HALF_PI : 0;
}

/** 2^n for a whole n, exactly (by halving or doubling: Math.pow and ** need not be exact everywhere). */
function pow2(n: number){ let p=1; if (n>0) for (let i=0;i<n;i++) p*=2; else for (let i=0;i<-n;i++) p*=0.5; return p; }
export function dexp(x: number){
  if (x!==x) return x;
  if (x>709) return Infinity; if (x<-745) return 0;
  const n=Math.round(x/LN2), r=x-n*LN2;   // (|r| ≤ ln2/2)
  let s=1, t=1; for (let k=1;k<=18;k++){ t*=r/k; s+=t; }
  return s*pow2(n);
}
export function dlog(x: number){
  if (x!==x || x<0) return NaN; if (x===0) return -Infinity; if (x===Infinity) return x;
  let e=0, m=x; while (m>1.4142135623730951){ m*=0.5; e++; } while (m<0.7071067811865476){ m*=2; e--; }   // (x = m·2^e, √½ ≤ m ≤ √2)
  const s=(m-1)/(m+1), z=s*s; let sum=0, p=s;
  for (let k=1;k<=29;k+=2){ sum+=p/k; p*=z; }
  return e*LN2+2*sum;
}
