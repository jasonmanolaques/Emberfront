/* ---------- the Grand Ducat: how a Grand Ducat match is won (since v200) ----------
   A kingdom with GD_GOLD ducats in its treasury may claim the Grand Ducat. Every kingdom sees it (its land ringed in gold, a crown over its
   name), and a clock of GD_CLAIM_TICKS (4 minutes) runs: if it runs out with no rival risen, the claimant is the Grand Ducat and wins the
   match alone. Meanwhile any other kingdom with GD_GOLD in its treasury may rise as the Grand Rival. Then the world takes sides for
   GD_RALLY_TICKS (2 minutes): every other kingdom chooses the Grand Ducat's side or the Grand Rival's (a protectorate goes with its overlord),
   and those that have not chosen when the time is up are put where they even the two sides out, by strength. Then it is a world war: each side
   one coalition, every kingdom of one side at war with every kingdom of the other, with no peace and nothing to declare, until the Grand
   Ducat or the Grand Rival capitulates (its castle falls, or it yields). The other is the Grand Ducat, and its side wins with it.
   The claim costs nothing: the treasury is only shown. A claimant that falls before its time is up has claimed nothing.
   This module holds the state and the rules anyone may ask about; sim/worldwar.ts runs the clock, the sides and the war. */
import { GAME_SPEED } from '../core/constants';
import { W, newGrand, type Nation } from './state';
export type { Grand, GrandHow } from './state';
import { TUT_MAP } from './tutmap';

export const GD_GOLD = 50_000;                    // ducats in the treasury to claim the Grand Ducat, or to rise against a claim
const SEC = 10*GAME_SPEED;                        // ticks a second on the clock
export const GD_CLAIM_TICKS = 240*SEC;            // a claim stands 4 minutes: then, with no rival, it wins
export const GD_RALLY_TICKS = 120*SEC;            // the world takes sides for 2 minutes, then the world war
export const GD_NONE = 0, GD_CLAIM = 1, GD_RALLY = 2, GD_WAR = 3, GD_WON = 4;
export const S_DUCAT = 1, S_RIVAL = 2;            // the two sides
import type { GrandHow } from './state';

/** a has killed a soldier of b's (k -1: one counted wounded instead, medics.ts): W.kills, and in the world war across the sides the kills
    and deaths each kingdom has (since v201: the sides' tables). Every kill in the game is counted here. */
export function tally(a: number, b: number, k=1){
  const i=a*W.M+b; W.kills[i]=Math.max(0,W.kills[i]+k);
  const g=W.gd; if (g.phase!==GD_WAR || !g.side[a] || !g.side[b] || g.side[a]===g.side[b] || g.kills.length<=Math.max(a,b)) return;
  g.kills[a]=Math.max(0,g.kills[a]+k); g.deaths[b]=Math.max(0,g.deaths[b]+k);
}
/** What kingdom o has given to the world war: a death a point, a kill three (the order of the sides' tables; shown nowhere). */
export const contribution = (o: number) => W.gd.deaths[o]+3*W.gd.kills[o];
/** Has o capitulated: fallen, or the leader that yielded? */
export const capitulated = (o: number) => !W.nations[o]?.alive || (W.gd.phase===GD_WON && W.gd.how==='yield' && o===W.gd.loser);
/** The soldiers side s has lost in the world war. */
export function sideDeaths(s: number){ let k=0; const g=W.gd; for (let o=1;o<W.M;o++) if (g.side[o]===s) k+=g.deaths[o]; return k; }
/** ...and killed. */
export function sideKills(s: number){ let k=0; const g=W.gd; for (let o=1;o<W.M;o++) if (g.side[o]===s) k+=g.kills[o]; return k; }

/** A new match: nothing claimed (war.ts resetWar). */
export function resetGrand(M: number){ W.gd=newGrand(M); }

/** Is the Grand Ducat to be claimed in this match? Grand Ducat mode, not the tutorial. (The tests of everything else turn it off: tests/setup.ts.) */
export const GD = { on: true };
export const grandOn = () => GD.on && W.mode==='grand' && W.map!==TUT_MAP;
/** While the world war's peace is made after the win (many wars at once), the interface tells of it once, not war by war. */
export const hush = { on: false };

export const gdPhase = () => W.gd.phase;
export const sideOf = (o: number) => W.gd.side[o] ?? 0;
export const sideLead = (s: number) => s===S_DUCAT ? W.gd.ducat : s===S_RIVAL ? W.gd.rival : 0;
export const otherSide = (s: number) => s===S_DUCAT ? S_RIVAL : s===S_RIVAL ? S_DUCAT : 0;
/** Is o the claimant (the Grand Ducat to be), or the Grand Rival? */
export const isDucat = (o: number) => !!o && W.gd.ducat===o && W.gd.phase>=GD_CLAIM;
export const isRival = (o: number) => !!o && W.gd.rival===o && W.gd.phase>=GD_RALLY;
/** Is the world at war, the two sides set? */
export const worldWar = () => W.gd.phase===GD_WAR;
/** Are a and b on the two sides of the world war (no peace, nothing to declare)? */
export const acrossSides = (a: number, b: number) => W.gd.phase===GD_WAR && !!W.gd.side[a] && !!W.gd.side[b] && W.gd.side[a]!==W.gd.side[b];
/** Are a and b the Grand Ducat and the Grand Rival, from the rival's rising until the end? */
export const theTwo = (a: number, b: number) => W.gd.phase>=GD_RALLY && W.gd.phase<=GD_WAR && ((a===W.gd.ducat && b===W.gd.rival) || (a===W.gd.rival && b===W.gd.ducat));
/** Ticks left on the clock of the phase (the claim's, or the taking of sides), 0 in the others. */
export function phaseLeft(){
  const g=W.gd, span=g.phase===GD_CLAIM ? GD_CLAIM_TICKS : g.phase===GD_RALLY ? GD_RALLY_TICKS : 0;
  return span ? Math.max(0,span-(W.tickN-g.at)) : 0;
}
/** The living kingdoms of side s, its leader first, then the strongest. */
export function sideMembers(s: number): number[] {
  const out: number[]=[], g=W.gd, N=W.nations, L=sideLead(s);
  for (let o=1;o<W.M;o++) if (g.side[o]===s && N[o]?.alive) out.push(o);
  return out.sort((p,q) => +(q===L)-+(p===L) || N[q].strength-N[p].strength || p-q);
}
/** Side s's might: its living kingdoms' strength, summed. */
export function sideStrength(s: number){ let k=0; const g=W.gd, N=W.nations; for (let o=1;o<W.M;o++) if (g.side[o]===s && N[o]?.alive) k+=N[o].strength; return k; }
/** Side s's land: its living kingdoms' tiles, summed. */
export function sideLand(s: number){ let k=0; const g=W.gd, N=W.nations; for (let o=1;o<W.M;o++) if (g.side[o]===s && N[o]?.alive) k+=N[o].tiles; return k; }

/* ---------- what may be done, and why not ---------- */
const goldText = () => `Needs ${GD_GOLD.toLocaleString('en-US')} ducats`;
/** Why o can't claim the Grand Ducat now, or null. */
export function claimProblem(o: number): string | null {
  const n=W.nations[o], g=W.gd;
  if (!grandOn()) return 'Only in Grand Ducat';
  if (!n?.alive) return 'Your kingdom has fallen';
  if (g.phase===GD_WON) return 'The Grand Ducat is decided';
  if (g.phase!==GD_NONE) return g.ducat===o ? 'You claim it already' : `${W.nations[g.ducat]?.name ?? 'Another kingdom'} claims it`;
  if (n.gold<GD_GOLD) return goldText();
  return null;
}
/** Why o can't rise as the Grand Rival now, or null. */
export function rivalProblem(o: number): string | null {
  const n=W.nations[o], g=W.gd;
  if (!grandOn()) return 'Only in Grand Ducat';
  if (!n?.alive) return 'Your kingdom has fallen';
  if (g.phase!==GD_CLAIM) return g.phase>GD_CLAIM ? 'The Grand Rival has risen' : 'Nobody claims the Grand Ducat';
  if (g.ducat===o) return 'You claim it';
  if (n.gold<GD_GOLD) return goldText();
  return null;
}
/** The federation leader that chooses o's side for it (a protectorate goes with its overlord), or 0. */
export const boundTo = (o: number) => { const l=W.leader[o] ?? 0; return l && W.nations[l]?.alive ? l : 0; };
/** Why o can't take side s now, or null. */
export function sideProblem(o: number, s: number): string | null {
  const g=W.gd;
  if (g.phase!==GD_RALLY) return 'The sides are not being taken';
  if (s!==S_DUCAT && s!==S_RIVAL) return 'No such side';
  if (!W.nations[o]?.alive) return 'Your kingdom has fallen';
  if (o===g.ducat || o===g.rival) return 'You lead a side';
  if (g.side[o]) return 'You have chosen';
  if (boundTo(o)) return 'Your overlord chooses for you';
  return null;
}
/** Why o can't capitulate, or null: only a side's leader may, once the rival has risen. */
export function yieldProblem(o: number): string | null {
  const g=W.gd;
  if (g.phase!==GD_RALLY && g.phase!==GD_WAR) return 'No world war';
  if (o!==g.ducat && o!==g.rival) return 'Only a side\u2019s leader can';
  return null;
}

/* ---------- the bots ---------- */
/** Should bot n keep its treasury rather than spend it (on land, buildings, a war's wages)? Close to the claim, with nobody claiming (three
    fifths of the way there); or while a claim stands, if it could still rise against it in time on its income. */
export function hoarding(n: Nation): boolean {
  const g=W.gd;
  if (!grandOn() || !n.alive || n.isPlayer) return false;
  if (g.phase===GD_NONE) return n.gold>=GD_GOLD*0.6;
  if (g.phase!==GD_CLAIM || g.ducat===n.id) return false;
  const left=phaseLeft()*0.1;   // (sim seconds: the income is a sim second's)
  return n.gold+Math.max(0,n.income)*left*0.9>=GD_GOLD;
}

/* ---------- the end ---------- */
export interface GrandEnd { winner: number; loser: number; how: GrandHow; winners: number[] }
/** How the match ended by the Grand Ducat, if it has: the winner, the side it led (alive), how; a leader fallen meanwhile counts at once
    (before sim/worldwar.ts has seen it, at the end of the tick). */
export function grandEnd(): GrandEnd | null {
  const g=W.gd, N=W.nations;
  if (g.phase===GD_WON){
    const s=g.side[g.winner], winners=g.how==='time' || !s ? [g.winner] : sideMembers(s);
    if (!winners.includes(g.winner) && N[g.winner]?.alive) winners.unshift(g.winner);
    return { winner: g.winner, loser: g.loser, how: g.how, winners };
  }
  if (g.phase===GD_RALLY || g.phase===GD_WAR){
    const d=N[g.ducat]?.alive, r=N[g.rival]?.alive;
    if (d && r) return null;
    if (!d && !r) return null;
    const w=d ? g.ducat : g.rival, s=g.side[w];
    return { winner: w, loser: d ? g.rival : g.ducat, how: 'fall', winners: s ? sideMembers(s) : [w] };
  }
  return null;
}
