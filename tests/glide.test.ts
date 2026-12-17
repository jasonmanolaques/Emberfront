// Smooth motion (since v184, render/glide.ts): a figure is drawn gliding from where it was last drawn to where the simulation has it, over
// the time between ticks; a jump no walk could make, or a figure not drawn last frame, is drawn where it is at once.
import { describe, it, expect } from 'vitest';
(globalThis as { matchMedia?: unknown }).matchMedia ??= () => ({ matches: false });   // (client.ts asks the browser about reduced motion)

describe('glide', () => {
  it('walks between ticks, starts from where it is drawn, shows jumps at once', async () => {
    const { Glide, glideFrame } = await import('../src/render/glide');
    const { tickClock } = await import('../src/client');
    tickClock.gap=50;
    const g=new Glide();
    const at=(x: number, y: number, now: number) => { glideFrame(); g.at(1,x,y,now); return g.x; };
    expect(at(10,10,1000)).toBe(10); expect(g.moving).toBe(false);          // first seen: drawn where it is, standing
    expect(at(11,10,1016)).toBeCloseTo(10); expect(g.moving).toBe(true);    // a step: the glide starts where it was drawn
    expect(at(11,10,1041)).toBeCloseTo(10.5); expect(g.dx).toBeCloseTo(1);  // half the tick's time: half way
    expect(at(11,10,1066)).toBeCloseTo(11);                                 // the tick's time: there
    expect(at(12,10,1080)).toBeCloseTo(11);                                 // the next step
    expect(at(13,10,1105)).toBeCloseTo(11.5);                               // and another, half way through it: on from where it is drawn
    expect(at(13,10,1130)).toBeCloseTo(12.25);
    expect(at(13,10,1300)).toBeCloseTo(13); expect(g.moving).toBe(false);   // long stood still: standing
    expect(at(40,10,1316)).toBe(40);                                        // a jump no walk makes: at once
    glideFrame();                                                           // a frame it is not drawn in
    expect(at(41,10,1400)).toBe(41);                                        // then drawn where it is
    expect(g.peek(1,1400)).toEqual([41,10]);
  });
});
