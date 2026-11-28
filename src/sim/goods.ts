/* ---------- goods made, and where they go ----------
   Every good a kingdom's buildings or its regions' works make passes through deliver: a protectorate hands a quarter of it to its
   federation leader on the spot (sim/pacts.ts), and what each kingdom made in all is counted (trade agreements share a part of it out).
   A faction traitor works at half speed (its buildings and works: see produce in sim/buildings.ts, works in sim/war.ts). */
import { W, type Nation } from './state';

export const PROTECT_GOODS = 0.25;   // a protectorate's share of every good it makes that goes to its federation leader
export const PROTECT_GOLD = 0.1;     // ...and of its gold income
/** Is kingdom o a faction traitor (it declined to defend an ally), for now? */
export const isTraitor = (o: number) => (W.traitorUntil[o] ?? 0)>W.tickN;
/** Kingdom n made k of good g: into its stockpile, less a protectorate's share to its leader. */
export function deliver(n: Nation, g: number, k: number){
  n.made[g]+=k;
  const l=W.leader[n.id] ?? 0, L=l ? W.nations[l] : undefined;
  if (L?.alive){ const cut=k*PROTECT_GOODS; L.stock[g]+=cut; k-=cut; }
  n.stock[g]+=k;
}
