import { GAME_SPEED } from './core/constants';
/* ---------- client state: this browser's view of the match, not part of the simulation ---------- */
export type Phase = 'intro' | 'spawn' | 'pick' | 'play';   // (pick: the 15 seconds of choosing a starting region)

export const client = {
  state: 'intro' as Phase,
  tutorial: false,       // the guided tutorial match is being played (ui/tutorial.ts): never online, no end card of its own
  online: false,         // in an online match: the game moves by the server's turns, nobody can pause it (ui/online.ts)
  speed: GAME_SPEED,
  overShown: '',                     // the end cards shown this match: w (won), l (lost), d (decided while he watched)
  autoDraft: false,      // the lock on the soldier slider: it follows the share that keeps every barracks full (since v141)
  holo: [] as { type: number; q: number }[],   // the tutorial's holograms (since v162): where it wants a building put; a building of such a type goes only there
  reserved: [] as number[],   // plots the tutorial keeps free for later holograms (nothing else may be built on them)
  autoPro: false,        // the second lock (since v162): it follows the share that keeps only the professionals' barracks full (one lock at a time)
  lastVillageLog: -99,
  block: false,          // the building being placed goes four at a time (a 2 by 2 block of plots)
  elite: 0,              // the elite whose barracks is being placed (with placing B_ELITE)
  placing: 0,            // building type being placed from the buildings panel, 0 when not placing
  selected: -1,          // the army (its id) the player has in hand
  photo: false,          // photo mode (the title's scenes are shot in it): the world only, no names, numbers, flags or stripes over it (since v137)
  barracks: -1,          // a plot of the barracks whose panel is open (-1 none): lines to its blacksmiths are drawn (since v133)
  coalView: 0,           // the coalition shown on the overview map (its key: its oldest member's id; 0 none): the map grey, its members blue (since v125)
  tactical: false,       // the tactical view (the Armies panel's button, or T): the map plain grey, no buildings, only the armies, ours green, allies' blue, enemies' red (since v196)
  overview: 0,           // how far the map is into its overview (0 close up .. 1 the overview), as last drawn (since v125)
  settling: 0,           // a naval settlement is chosen (1; 0 when not choosing): the next click on land picks where the ship lands
  mapIndex: 0,           // which of MAPS (game.ts) is being played
  me: '',                // the country the player chose (core/countries.ts code): his flag
  style: '',             // the culture he builds in ('' for his flag's; core/cultures.ts; since v119)
  name: '',              // the name he gives his kingdom ('' keeps the country's; since v117)
  font: '',              // the lettering of his kingdom's name on the map ('' the game's own; core/fonts.ts; since v150)
  fonts: [] as string[], // [kingdom] the lettering of each kingdom's name in this match: the players' choices, '' for the rest (bots)
  placement: 'real' as 'real' | 'random' | 'near',   // where the rivals are founded on a real map: at their capitals, at random, or at random but near each other
  rivals: [] as string[],   // the countries chosen to play against
  soloMode: 'grand' as 'grand' | 'skirmish' | 'duel',   // the game mode of a Solo match, on any map (since v172: sim/modes.ts)
  soloTeam: 1,              // the player's team colour in a Solo 2v2 (1..10)
  choices: {} as Record<number, { me: string; rivals: string[]; hand?: boolean }>,   // what was chosen on each map (by MAPS index)          // the army (campaign id) the player has taken in hand with a right-click, or -1
};
/** The simulation's beat as this browser sees it (since v184): when the last tick was finished (performance.now()) and the real time between
    ticks lately (milliseconds; 50 at the game's speed when the machine keeps up). The screen glides the people over that time (render.ts). */
export const tickClock = { at: 0, gap: 50 };
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
