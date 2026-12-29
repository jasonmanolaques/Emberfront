/* ---------- game modes and teams (since v172) ----------
   A match is played as one of three modes, online (the queue: src/net/protocol.ts) or alone (the Solo page, on any map):
   - Grand Ducat: the usual rules, with (since v179) gold income and soldiers' wages half as much again (×1.5) and every building 10% cheaper,
     for quicker expansion.
   - 2v2 (skirmish) and 1v1 (duel), the small modes, for a quicker start: gold comes in twice as fast and soldiers cost twice as much
     (their wages and the copper for their armour), and the base rate of new villagers is four times the usual. None of this is
     written anywhere in the game: it is how these modes are played.
   - 2v2 is played in teams. Each player chose a team before the match (one of TEAM_COLORS); teammates are allies from the start and stay
     allies to the end, in one coalition no one can leave; a war on one is a war on both (the call to arms is answered at once); and no
     kingdom builds an embassy (there are no treaties to make). Each team's kingdoms wear its colour, the second a shade darker.
   W.mode and W.team are set by beginPick (sim/pick.ts) and kept for the whole match; resetWar puts them back to Grand Ducat, no teams. */
import { W } from './state';
import { worldWar } from './grand';

export type GameMode = 'grand' | 'skirmish' | 'duel';
export const GAME_MODES: GameMode[] = ['grand', 'skirmish', 'duel'];
/** How many kingdoms a mode's match has (0: as many as chosen). */
export const MODE_KINGDOMS: Record<GameMode, number> = { grand: 0, skirmish: 4, duel: 2 };

/** The small modes' rules (1v1 and 2v2). */
export const SMALL_INCOME = 2;   // gold income ×2
export const SMALL_COST = 2;     // soldiers' wages and armour ×2
export const SMALL_BIRTH = 4;    // the base rate of new villagers: 4 (1 in Grand Ducat), the bonuses of farms and houses on top

/** Grand Ducat's economy (since v179): gold income ×1.5, the soldiers' wages (the running costs) ×1.5, every building 10% cheaper.
    (The game never changes GRAND: the tests of the base numbers set it to 1s, tests/setup.ts.) */
export const GRAND_RULES = Object.freeze({ income: 1.5, wages: 1.5, build: 0.9 });
export const GRAND = { ...GRAND_RULES };

/** Is this match played by the small modes' rules? */
export const smallRules = () => W.mode!=='grand';
/** Is a region taken in war the taker's there and then (nothing occupied, no peace to hand it over)? In the wars that have no peace: a 1v1 or
    2v2's (since v199) and the Grand Ducat's world war (since v200: with no peace across its sides an occupation would never change hands, and
    two even sides fought on with the map frozen). */
export const conquest = () => smallRules() || worldWar();
export const incomeScale = () => smallRules() ? SMALL_INCOME : GRAND.income;
/** Soldiers' armour (copper): twice the price in the small modes. */
export const unitCostScale = () => smallRules() ? SMALL_COST : 1;
/** Soldiers' wages: twice in the small modes, half as much again in Grand Ducat. */
export const wageScale = () => smallRules() ? SMALL_COST : GRAND.wages;
/** Buildings' prices: 10% off in Grand Ducat. */
export const buildScale = () => smallRules() ? 1 : GRAND.build;
export const baseBirth = () => smallRules() ? SMALL_BIRTH : 1;

/** The ten team colours a player may choose from (index+1 is the team's number: 0 is no team). */
export const TEAM_COLORS: { name: string; hex: string }[] = [
  { name: 'Red', hex: '#d0433c' }, { name: 'Blue', hex: '#3a72d6' }, { name: 'Green', hex: '#3e9e4f' }, { name: 'Gold', hex: '#e0b432' },
  { name: 'Purple', hex: '#8a55c4' }, { name: 'Orange', hex: '#e07a2c' }, { name: 'Teal', hex: '#2aa79c' }, { name: 'Pink', hex: '#d9629f' },
  { name: 'White', hex: '#e6e2d8' }, { name: 'Black', hex: '#3a3a40' },
];
export const TEAMS = TEAM_COLORS.length;

/** Is this match played in teams? */
export const teamsOn = () => { for (let o=1;o<W.team.length;o++) if (W.team[o]) return true; return false; };
/** Are a and b on the same team? */
export const teammates = (a: number, b: number) => a!==b && !!W.team[a] && W.team[a]===W.team[b];
/** The team colour of kingdom o, if it is on a team. */
export const teamOf = (o: number) => W.team[o] ? TEAM_COLORS[W.team[o]-1] : null;

const shade = (hex: string, f: number) => '#'+[1,3,5].map(i => Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*f))).toString(16).padStart(2,'0')).join('');

/** The match's mode and teams (team[o]: kingdom o's team, 1..TEAMS, or 0), after resetWar: teammates allied in one coalition led by the
    first of them, in the team's colour. */
export function setMode(mode: GameMode, team: number[] = []){
  W.mode=mode;
  const M=W.M; W.team=new Uint8Array(M);
  if (mode!=='skirmish') return;
  for (let o=1;o<M;o++) W.team[o]=Math.max(0,Math.min(TEAMS,team[o] ?? 0));
  const seen=new Map<number, number[]>();
  for (let o=1;o<M;o++) if (W.team[o]) (seen.get(W.team[o]) ?? seen.set(W.team[o],[]).get(W.team[o])!).push(o);
  for (const [t,members] of seen){
    const lead=members[0], col=TEAM_COLORS[t-1];
    members.forEach((o,i) => {
      const n=W.nations[o]; if (n) n.hex=i===0 ? col.hex : shade(col.hex,i===1 ? 0.7 : 1.25);
      if (members.length<2) return;
      W.coalLead[o]=lead;
      for (let $i=0, $L=members; $i<$L.length; $i++) { const p=$L[$i]; if (p!==o){ W.ally[o*M+p]=1; W.allyAt[o*M+p]=0; } }
    });
    if (members.length>1) W.allyName[Math.min(lead,members[1])*M+Math.max(lead,members[1])]=`${col.name} team`;
  }
}
