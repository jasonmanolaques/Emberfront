/* ---------- what felled a man, and how he falls for it (since v210: render/deaths.ts plays it) ----------
   The simulation says only that someone died; a moment before, the renderer saw what hit him (render.ts noteBlow, noteArrow): a blow, a
   missile or a bullet, which way it drove him, and when a missile in the air will land. Kept here for a short while per man, and the
   death chosen from it: two of each kind, now and then a rarer one whatever the cause, and a quiet one for those who died of want.
   No drawing here (and nothing from the page), so the choice can be tested alone. Cosmetic only: Math.random is free to use, nothing goes
   back into the simulation. */

export const C_NONE = 0, C_MELEE = 1, C_MISSILE = 2, C_GUN = 3;
/** The deaths (render/deaths.ts draws each): cut down, spun round (a blow); clutching the arrow, thrown back (a missile); blown off his
    feet, spun by the shot (a bullet); beheaded, hurled, a last stand (rare, any cause); slumping (want). */
export const CUT=0, SPUN=1, CLUTCH=2, PLANK=3, BLOWN=4, SPIN=5, HEAD=6, LAUNCH=7, STAND=8, SLUMP=9;
export const DEATHS = ['cut','spun','clutch','plank','blown','spin','head','launch','stand','slump'] as const;
/** The rare deaths' shares, of all but the starved: beheaded, hurled, a last stand (none for a rider: he is thrown from the saddle). */
export const P_HEAD = 0.05, P_LAUNCH = 0.04, P_STAND = 0.03;

interface Hurt { cause: number; proj: number; t: number; noted: number; dx: number; dy: number }   // t: when it lands (ms); dx, dy: which way it drove him
const hurt = new Map<number, Hurt>();
/** `victim` is struck (cause C_*; a missile of kind proj, landing at time t) in the direction (dx, dy). A missile loosed in the same moment
    as a blow does not take the blow's place: in a battle line the blows of a tick land together, and the blow is what is seen. */
export function noteHurt(victim: number, cause: number, proj: number, t: number, dx: number, dy: number){
  const now=performance.now(); let h=hurt.get(victim);
  if (!h){ h={ cause, proj, t, noted:now, dx, dy }; hurt.set(victim,h); return; }
  if (cause!==C_MELEE && h.cause===C_MELEE && now-h.noted<250) return;
  h.cause=cause; h.proj=proj; h.t=t; h.noted=now; h.dx=dx; h.dy=dy;
}
/** What last hit `victim`, if lately (1.5 s). */
export const hurtOf = (victim: number) => { const h=hurt.get(victim); return h && performance.now()-h.noted<1500 ? h : undefined; };
let prunedAt=0;
/** Forgets the old (every 2 s at most: those noted over 3 s ago). */
export function pruneHurts(now: number){ if (now-prunedAt<2000) return; prunedAt=now; hurt.forEach(pruneHurt); }
const pruneHurt=(h: Hurt, id: number) => { if (prunedAt-h.noted>3000) hurt.delete(id); };
export function clearHurts(){ hurt.clear(); }

/** The death for a man felled by `cause` (C_*), riding or not, starved (`clean`) or not; rnd: the dice. */
export function pickDeath(cause: number, mounted: boolean, clean: boolean, rnd: () => number = Math.random): number {
  if (clean) return SLUMP;
  const r=rnd();
  if (r<P_HEAD) return HEAD;
  if (r<P_HEAD+P_LAUNCH) return LAUNCH;
  if (r<P_HEAD+P_LAUNCH+P_STAND && !mounted) return STAND;
  if (mounted) return cause===C_GUN || rnd()<0.5 ? BLOWN : PLANK;   // (thrown from the saddle)
  if (cause===C_GUN) return rnd()<0.5 ? BLOWN : SPIN;
  if (cause===C_MISSILE) return rnd()<0.5 ? CLUTCH : PLANK;
  return rnd()<0.5 ? CUT : SPUN;   // (a blow, or nothing seen: a blow in the press)
}
