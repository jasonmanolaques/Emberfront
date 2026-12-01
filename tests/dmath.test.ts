// The simulation's deterministic maths (since v112): built from + - * / and sqrt only, the same in every browser, and close to the built-ins.
import { describe, it, expect } from 'vitest';
import { hypot, dsin, dcos, dtan, datan, datan2, dexp, dlog } from '../src/core/dmath';

const near = (a: number, b: number, rel=1e-13) => expect(Math.abs(a-b)).toBeLessThanOrEqual(rel*Math.max(1,Math.abs(b)));
describe('deterministic maths', () => {
  it('match the built-ins closely over their ranges', () => {
    for (let i=-2000;i<=2000;i++){
      const x=i*0.0137;
      near(dsin(x),Math.sin(x)); near(dcos(x),Math.cos(x));
      if (Math.abs(Math.cos(x))>1e-3) near(dtan(x),Math.tan(x),1e-11);
      near(datan(x),Math.atan(x)); near(datan2(x,0.7-x*0.3),Math.atan2(x,0.7-x*0.3));
      near(dexp(x*0.1),Math.exp(x*0.1)); if (x>0) near(dlog(x),Math.log(x));
      near(hypot(x,3-x),Math.hypot(x,3-x));
    }
    expect(dlog(1)).toBe(0); expect(dexp(0)).toBe(1); expect(dsin(0)).toBe(0); expect(dcos(0)).toBe(1); expect(datan2(0,0)).toBe(0);
    expect(hypot(3,4)).toBe(5);
  });
});
