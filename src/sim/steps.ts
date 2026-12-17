/* ---------- work in parts (since v184) ----------
   Long pieces of the simulation are generators that stop (yield) between parts: a tick (sim.ts tickSteps), and since v185 the route searches
   (roads.ts) and the orders that wait on them (war.ts, bots.ts). Driven by game.ts a part at a time, a frame drawn between parts; driven by
   atOnce, worked through whole. Either way the same work in the same order. */
/** The generator `g` worked through at once; what it returns. */
export function atOnce<T>(g: Generator<void, T, void>): T {
  for (;;){ const r=g.next(); if (r.done) return r.value; }
}
