/* ---------- world state ----------
   Everything the simulation decides lives here. Rendering and UI may read it but never write it. */
import { NT, NP, PW, TW, TH, setGrid } from '../core/constants';
import type { Rng } from '../core/rng';
import type { Field } from './field';
import type { GameMode } from './modes';

/** A trade agreement between a and b: every TRADE_TICKS each gets a share of what the other made since the last exchange (sa, sb: what each
    had made in all, then). */
export interface Trade { a: number; b: number; at: number; sa: number[]; sb: number[] }
/** A call to arms: `to` is asked by its ally `from` to join the quarrel of a (the claimant) with d, on from's side; `defend` when from is d. */
export interface Call { to: number; from: number; a: number; d: number; defend: boolean; at: number }
/** `who` joined the quarrel of a with d, on the side of `side` (a or d). */
export interface Join { who: number; side: number; a: number; d: number; started: boolean }   // (started: its own war with the other side is on)
/** A treaty `from` proposed to the player, waiting for an answer (T_* in sim/pacts.ts). */
export interface Proposal { from: number; to: number; kind: number; at: number; name?: string }   // (name: an alliance's coalition name, since v125)
/** Protectorate p wants to declare war on d: its federation leader must approve first. */
export interface Approval { p: number; d: number; at: number }
export interface Nation {
  id: number; name: string; hex: string; isPlayer: boolean;
  style: string;                     // the culture it builds in (core/cultures.ts; purely its look; since v119)
  nick: string;                      // the name a player gave his kingdom (also its `name`; '' for a bot, or a player who gave none)
  left: boolean;                     // an online player who has left the match: his kingdom stays, doing nothing (since v116)
  code: string;                      // the real country it is (core/countries.ts): its name, flag and colour
  made: number[];                    // wood, stone and copper it has made in all (its buildings and its regions' works): trade agreements share it out
  gold: number; income: number;      // treasury and gold per second
  strength: number;                  // military might: villagers and militia 100 each, soldiers 200 / 300 / 500 by tier (STR_* in constants)
  might: number;                     // that, summed over its people once a tick (sim/population.ts)
  tiles: number; alive: boolean; capTile: number; capPlot: number;
  plots: number[]; blds: number[]; bCount: number;
  houses: number; farms: number; fields: number; markets: number; sleepers: number; towers: number; mines: number; barracks: number; minters: number;
  elites: number;                    // of its barracks plots, the elite barracks (pElite)
  archeries: number;                 // of its barracks plots, those that are archer barracks (pArch)
  plantations: number; quarries: number; copperMines: number; labs: number; embassies: number; guilds: number; smithies: number; hospitals: number; navals: number; jobs: number[]; studying: number; unhoused: number; draftAll: boolean;   // labs: research stations; navals: naval bases
  fleet: number;                     // ships docked and ready (any naval base's: they are the kingdom's)
  beds: number;                      // people the houses can hold: a hovel 1, a stone house 2, a manor 3
  sumX: number; sumY: number; ltx: number; lty: number; peak: number;   // ltx/lty: where the kingdom's label sits
  expandAt: number; attackAt: number; ratio: number; nextThink: number;  // bot personality
  foundAt: number;                   // tick its castle was placed: the first minute and a half after it raises people twice as fast (FOUND_TICKS; since v115)
  nextCall: number;                  // bots: sim time before which they don't call up their militia again (so that a call is no spam)
  nextWar: number; nextOffer: number;   // bots: sim time before which they start no campaign, offer no peace
  mass: Map<number, { t: number; men: number }>;   // bots: the fronts they hold at the border to mass a second wave (by enemy): when, and the men left
  waved: Map<number, number>;        // bots: when the last second wave went in (by enemy)
  nextSea: number;                   // bots: sim time before which they don't look to the sea again (sim/botsea.ts)
  nextWave: number;                  // bots: sim time before which they send no more armies to a war under way
  hungry: number;                    // bots: sim time their beggar problem began (0: none)
  x0: number; y0: number; x1: number; y1: number;   // a box round every tile it has ever held (so its borders are found without searching the whole map)
  wallR: number; nextWall: number;   // bots: the ring of their town wall, in plots from the castle (0: none planned yet), and sim time of its next tower (sim/fort.ts)
  unpaid: number;                    // ticks the treasury has been below zero, soldiers unpaid
  soldierShare: number;              // share of the population the kingdom wants as soldiers (0..1)
  humanProg: number;                 // progress toward the next human; one arrives at HUMAN_EVERY (farms speed it up)
  villagers: number; soldiers: number; training: number;   // headcount, updated every tick; soldiers: everyone under arms (militia too); training = switching role
  wageS: number; wageM: number;      // what its soldiers and its called-up militia cost a second (by what each is doing: sim/war.ts wageOf)
  militia: number; called: number;   // of the soldiers, the militia, and of them those called up to a front (who are paid)
  beggars: number; homeless: number; taxpayers: number;     // villagers turned beggar; people without a home; housed working villagers
  stock: number[];                   // goods stored in the capital: [wood, stone, copper]
  abandoned: number;                 // houses standing empty
  surplusTicks: number;              // how long the kingdom has had more houses than people
  study: number;                     // research topic being studied (R_* in research.ts), -1 for none
  tier: number[];                    // tier reached in each topic, 1..3: [housing, taxation]
  xp: number[];                      // research toward each topic's next tier, in tenths of a point
}
/** A person walking the map. Positions are in detail pixels (2 per tile). */
export interface Human {
  id: number; o: number;             // owning nation
  idg: number;                       // the round in which he was last listed among the people by id (sim/war.ts PeopleById; since v187)
  led: number;                       // the round in which his army last moved him (sim/war.ts inPhalanx; since v190)
  kind: number;                      // H_VILLAGER | H_SOLDIER
  militia: boolean;                  // soldiers: militia, trained at the capital beyond the barracks' room: unpaid at home, they patrol and guard watchtowers
  to: number;                        // switching role: what they come out as (T_* in population.ts)
  task: number;                      // TASK_* in population.ts
  x: number; y: number; tx: number; ty: number;
  path: number[];                    // waypoints before (tx,ty), flat x,y pairs: the way around the castle
  wait: number;                      // ticks left to idle, harvest, or spend inside the capital
  sp: number;                        // walking speed, pixels per second
  hp: number;                        // soldiers: hit points, lost to enemy watchtowers
  post: number;                      // soldiers: plot of the watchtower they guard, or -1 (waiting at a barracks)
  site: number;                      // plot of the barracks (or, for militia, the castle) they are heading to or training in, or -1
  home: number;                      // villagers: plot of the house they are building, or -1
  rest: number;                      // villagers: plot of the house they rest in (or are walking into), or -1
  duel: number;                      // the man he is fighting one to one (and who fights him), or -1
  housed: boolean;                   // has a home this tick (the longest-standing people get the houses)
  homeless: number;                  // ticks spent without a home
  beggar: boolean;                   // a villager homeless too long: idle, unrecruitable, pays no tax
  war: number;                       // soldiers: id of the campaign they march with, or -1
  foe: number;                       // soldiers: id of the enemy they are fighting, or -1
  aim: number;                       // soldiers: plot of the enemy building they are attacking, or -1
  cool: number;                      // ticks until they can strike again
  slot: number;                      // place in the campaign's formation, or the home guard's line
  by: number;                        // the kingdom whose blow last struck him (so a kill is counted for it only if he really dies: a wounded man is no kill)
  fury: boolean;                     // spawned in a siege, in the besieged capital: 25% more hit points and damage until the siege is over
  brave: number;                     // villagers with enemies near: -1 not yet decided, 0 running away, 1 fighting
  calm: number;                      // ticks since an enemy was last near
  work: number;                      // builders and blacksmiths: plot of the builders guild or smithy they work at, or -1
  fix: number;                       // builders: plot of the house they are improving, or -1
  tier: number;                      // soldiers: 1 archaic, 2 reinforced, 3 heavy armour (villagers 0)
  pad: boolean;                      // a tier-1 spearman in padded armour from the blacksmith (since v115): +1 hit point
  base: number;                      // soldiers: a plot of the barracks whose army they belong to, or -1 (patrolling the city)
  load: number;                      // blacksmiths: carrying 1 copper, or armour of tier 2 or 3 (0 = nothing)
  make: number;                      // blacksmiths: tier of the armour the current job is for (0 = no job)
  dest: number;                      // blacksmiths: plot of the barracks the armour is for, or -1
  gar: boolean;                      // soldiers: one of a castle's garrison (out of the castle in a siege; not counted with the kingdom's people)
  elite: number;                     // soldiers: the elite he is (sim/elite.ts; 0: none)
  arch: boolean;                     // soldiers: an archer (half the hit points and blows of a spearman, shoots from the ranks behind in a battle)
  lead: number;                      // soldiers leading an army: their rank (RANKS in war.ts), doubling their hit points each rank; 0 otherwise
  fk: number;                        // soldiers on a front (sim/front.ts): the offensive it belongs to (attacker*M+defender), or -1
  venom?: number;                    // the tick until which he can't heal: poisoned by a professional's arrow (since v181)
  line: number;                      // ...their rank there: 0 the front rank, 1 the rank behind it, …
  fx: number; fy: number;            // ...and where they stand, in pixels (slot: how far along the line)
  boat: number;                      // soldiers of a naval invasion: the ship that carries them (they are out of sight while aboard), or -1
}
/** A field marshal's command: armies merged into one order group. Each member is the barracks plots of one army as last seen; the first is the lead, whose name the group takes. */
export interface Group { o: number; members: number[][]; }
/** A soldier who fell wounded, not dead: he lies where he fell until a doctor carries him to a hospital (sim/medics.ts), or he bleeds out. */
export interface Wounded { id: number; o: number; h: Human; x: number; y: number; left: number; medic: number; carried: boolean; hosp: number; bed: number; heal: number; }
/** An army: the soldiers of a barracks (or of an order group of barracks) in one phalanx (sim/war.ts). At home it stands in
    front of its barracks; sent out, it marches to a region's flag, holds it, and fights any enemy army that comes at it. */
export interface Army {
  id: number;                        // the key of its lead barracks when it was formed (it keeps it)
  o: number;
  plots: number[];                   // the barracks plots of its armies, as last seen (it is found again by any of them)
  x: number; y: number;              // the middle of its front rank, in pixels
  fx: number; fy: number;            // the way it faces (a unit vector)
  mode: number;                      // A_HOME, A_MARCH, A_HOLD, A_BATTLE (sim/war.ts)
  order: number;                     // what it was told: O_NONE, O_ATTACK, O_DEFEND, O_RETURN, O_RETREAT (sim/war.ts)
  goal: number;                      // the region it was sent to (0 none)
  lastFoe: number;
  pend: number[];                   // a way still to be worked out (its goal pixel), waiting its turn: since v112                   // the army it last broke off a fight with (its `safe` time is from that one alone; -1 none)
  enemy: number;                     // the kingdom its order is against (0 none)
  path: number[];                    // its way, waypoints in pixels (x,y pairs)
  foe: number;                       // the army it is fighting (id), or -1
  rows: number[][];                  // its men in the field by row, the front row first: each at most WIDTH men (ids; 0 a place left empty by a man fallen in the fighting row); the spearmen's rows first, then the archers'
  spearRows: number;                 // how many of its rows (the first ones) are spearmen's: the archers' stand an empty row behind them
  phase: number;                     // in a battle: its phase, PH_FIRE or PH_MELEE (sim/war.ts), 0 none
  since: number;                     // tick its battle began (the phases count from it)
  clash?: number;                    // tick the melee phase began in which its lines first met in this battle (-1 or absent: not yet): a charge's (since v131)
  men: number;                       // men in the field
  safe: number;                      // tick before which no enemy army takes it on (it is retreating, or going home)
  stand: boolean;                    // in a fight: it was holding its ground when it began (it stays; the other comes up to it)
  hitAt: number;                     // tick it last lost a man
  leader: number;                    // the id of the man who leads it, or -1
  trail: number[];                   // marching: where the head of the column has been, newest first (pixels, x,y pairs): the ranks behind follow it
  stuck: number;                     // marching: ticks without getting nearer the next waypoint (a way is looked for again after a while)
  near: number;                      // marching: the least distance to the next waypoint so far
  roll: number;                      // in a battle: the die its line rolled last (1 to 6, 3 even), 0 none
  rollAt: number;                    // tick of that roll
  coming: number[];                  // reinforcements on their way to it from its barracks (ids): they join its ranks at the back on arrival
  via: number[];                     // the way the reinforcements take (pixels), and the tick it was worked out
  viaAt: number;
  next: { order: string; r: number } | null;   // (unused: armies now join a battle of their own side's in the region they are sent to)
  garrison: boolean;                 // a castle's garrison come out to fight a siege (sim/war.ts): its men are `crew`
  crew: number[];                    // the garrison's men (ids)
  host: number;                      // the army of its kingdom's whose battle it has joined (its men fight in that one's ranks till the battle is over), -1 none
  guests: number[];                  // the armies that have joined its battle
  lent: number[];                    // its men lent to its host's ranks
  mn: Human[];                       // its men this tick (sim/war.ts armyFirst): a list of its own, written over in place each tick, that keeps its room (since v187)
  // its men's traits, summed up every BOOK ticks (since v181, sim/perks.ts; absent: none), and its battle's numbers, every tick of one
  aDeal?: number; aBlow?: number; aShot?: number; aTake?: number;   // its guard's army-wide damage dealt, blows, missiles, damage taken ×
  pkTake?: number; pkBack?: number;  // enemy regions taken ×, its own won back ×
  pkRegen?: boolean; pkForage?: boolean; pkDeep?: boolean;   // men who heal in battle, or in enemy land, or shoot from every row, are among them
  pkFew?: boolean; pkMany?: boolean; pkSiege?: boolean;   // in its battle: fewer men than its foe, more, a battle before a castle's walls
  pkHold?: boolean;                  // it held its ground as its battle began (holding, or defending the region it is in: since v198)
}
/** A boat carrying settlers (and their gold) over the sea to an island region beside a province of its kingdom's: it lands on the region's
    shore at `seed` and the border spreads from there (sim/territory.ts). x, y: pixels; path: the way still to go, pixel pairs. */
export interface Boat { o: number; r: number; gold: number; seed: number; x: number; y: number; path: number[] }
export interface Attack { id: number; att: number; def: number; gold: number; front: number[]; done: boolean; isle?: number; seed?: number; reg?: number; eat?: number; next?: number[]; }   // (eat: 1 while it pushes into another kingdom's ground, its front a layer of it, `next` the layer behind; since v122)   // (reg: settling that region only)   // gold still to spend on this front (isle: a colony's, spent on that island's land only)
/** A ship at sea (sim/naval.ts): sailing out, waiting off a coast, or sailing home to its naval base. */
export interface Ship {
  id: number; o: number; base: number;   // its kingdom, and the main plot of the naval base it sails from and returns to
  x: number; y: number;                  // where it is, in pixels
  path: number[]; pi: number;            // waypoints (x,y pairs, pixels) and the next one
  mode: number;                          // SHIP_* in naval.ts
  inv: number;                           // the invasion it carries (-1 for a colony's ship)
  row: number; slot: number;             // in a landing: which row of ships, and its place along it
  face: number;                          // -1 heading west, 1 east
  colony: number;                        // a colony's ship: the island it settles (isle id), else -1
  gold: number;                          // a colony's ship: the gold it carries to spend settling
  lands: number;                         // a colony's ship: the tile it lands on
  back: number[];                        // the way home
  crew: number;                          // soldiers aboard (an invasion's ship)
  convoy: number;                        // a transport carrying an army's men across the sea: that army (campaign id), else -1
  fleet: boolean;                        // one of the kingdom's fleet (counted again when it docks), not a colony's
}
/** A naval base's yard: ships being built. */
export interface Dock { q: number; queued: number; prog: number; }
/** A landing from the sea, planned and under way. */
export interface Invasion {
  id: number; a: number; d: number; base: number;
  ships: number[]; camps: number[];      // the ships (ids) and the armies aboard them (campaign ids)
  zone: number[]; coast: number[];       // the landing zone (tiles of d's, coast first) and its coast tiles in order along it
  rows: number[];                        // ships in each row
  stage: number;                         // INV_* in naval.ts
  safe: boolean;                         // the coast is already held by a: no defence, no crisis
  landAt: number;                        // tick the next row lands
  row: number;                           // rows landed so far
}

/** A player action. Actions are queued and applied at the start of the next tick, so every
    client that receives the same actions in the same ticks runs the same game. */
export type Command =
  | { type: 'attack'; nation: number; tile: number; ratio: number }   // settle the region of this tile with this share of the treasury
  | { type: 'soldiers'; nation: number; share: number }
  | { type: 'draftAll'; nation: number; on: boolean }               // the lock on the soldier slider: also call up the professionals
  | { type: 'build'; nation: number; plot: number; kind: number; block?: boolean; elite?: number }     // kind: B_FARM, B_BARRACKS, B_TOWER or B_MINTER; block: four farms or towers on the 2 by 2 plots from `plot`
  | { type: 'colonize'; nation: number; tile: number; ratio: number }   // send a ship to colonize the landmass of this unclaimed tile, with this share of the treasury
  | { type: 'ship'; nation: number; plot: number }                   // build a ship at this naval base
  | { type: 'ally'; nation: number; target: number }                  // propose an alliance
  | { type: 'treaty'; nation: number; target: number; kind: number; name?: string }   // propose a treaty (T_* in sim/pacts.ts); name: an alliance's coalition name (since v125)
  | { type: 'treatyCancel'; nation: number; target: number; kind: number }
  | { type: 'treatyAnswer'; nation: number; target: number; kind: number; accept: boolean }   // the answer to a treaty target proposed
  | { type: 'call'; nation: number; a: number; d: number; accept: boolean }   // the answer to a call to arms in the quarrel of a with d
  | { type: 'approve'; nation: number; target: number; accept: boolean }    // a federation leader's word on its protectorate target's claims
  | { type: 'declare'; nation: number; target: number }               // declare war on target: a crisis, then war
  | { type: 'endWar'; nation: number; target: number; kind?: 'white' | 'goals' }   // offer peace: white, or the war goals (each side keeps what it occupies)
  | { type: 'peace'; nation: number; target: number }                 // accept the target's peace offer
  | { type: 'research'; nation: number; topic: number }               // study this topic next (R_* in research.ts)
  | { type: 'deescalate'; nation: number; target: number }            // withdraw our claims on target before it answers
  | { type: 'merge'; nation: number; a: number; b: number }   // army b (a barracks' key) joins army a's order group; a leads and gives it its name
  | { type: 'unmerge'; nation: number; key: number }          // army key's order group is dissolved
  | { type: 'cutTies'; nation: number; target: number }               // cut every diplomatic tie with target
  | { type: 'reinforceAll'; nation: number }                         // every army in the field sends for the men waiting at its barracks
  | { type: 'pick'; nation: number; region: number }                  // the choosing at the start: claim this region (sim/pick.ts)
  | { type: 'leave'; nation: number }                                 // an online player left the match (the server sends it)
  | { type: 'grand'; nation: number; act: 'claim' | 'rival' | 'side' | 'yield'; side?: number }   // the Grand Ducat (sim/grand.ts): claim it, rise against a claim, take a side, capitulate
  | { type: 'army'; nation: number; army: number; order: 'attack' | 'defend' | 'station' | 'return' | 'retreat' | 'reinforce' | 'sail'; region?: number; tile?: number };   // an order to an army (by id): 'station' and 'defend' are one order (to a region of its own); 'sail' to a water tile

export let elev = new Float32Array(NT), moist = new Float32Array(NT);
// resources: at most one per tile (R_* in resources.ts), harvests left, claimed by a villager
export let terr = new Uint8Array(NT), isLand = new Uint8Array(NT), owner = new Uint8Array(NT), road = new Uint8Array(NT);
export let frontMark = new Int32Array(NT);
// waste (since v175, the Russia map): the neighbours' land, grey; land to look at, but no one's and in no region: never held, built on or crossed
export let waste = new Uint8Array(NT);
export let isle = new Uint16Array(NT);   // each landmass (4-connected land) has an id from 1; 0 for water
export let sea = new Uint16Array(NT);    // each body of water has an id from 1; 0 for land
export let ferry = new Uint8Array(NT);   // sea lanes a kingdom's villagers cross by boat: the kingdom's id, or 0
export let pType = new Uint8Array(NP), pOwner = new Uint8Array(NP), pVar = new Uint8Array(NP), pBuild = new Uint8Array(NP);
export let pMain = new Int32Array(NP), pCenter = new Int32Array(NP), pBurn = new Float32Array(NP), pTimer = new Float32Array(NP);
export let pAband = new Uint8Array(NP);   // houses standing empty, run down
/** A count per kingdom (by id) bumped whenever its land changes: tiles won or lost, occupied or freed, sea lanes marked. What is worked out from a
    kingdom's land (its walking field) need only be worked out again when this has moved. */
export const landVer = new Int32Array(256);
export const landChanged = (o: number) => { if (o>0 && o<256) landVer[o]++; };
export let pIn = new Uint8Array(NP);      // houses: villagers resting inside, or on their way in (smoke rises from the chimney)
/** Houses: villagers asleep inside, kept as a number rather than as people (since v112: most of a kingdom's people at any time are resting
    at home, and they cost every tick as people), and the kingdom they are of. They are in pIn too: their beds are taken. */
export let pSleep = new Uint8Array(NP), pSleepO = new Uint8Array(NP);
export let occ = new Uint8Array(NT);      // a kingdom's land held by an enemy at war: the occupier (0 = free); the owner stays
export let pHp = new Float32Array(NP);     // damage a building has taken (multi-plot buildings keep theirs on the main plot)
export let pArmor = [new Uint8Array(0), new Uint8Array(NP), new Uint8Array(NP), new Uint8Array(NP)];   // barracks: armour stored there: [_, padded (since v115), tier 2, tier 3]
export let pTier = new Uint8Array(NP);   // houses: 1 hovel, 2 stone house, 3 manor; watchtowers 1-3 (0 for anything else)
export let pArch = new Uint8Array(NP);   // barracks plots that are archer barracks (1)
export let pElite = new Uint8Array(NP);  // a barracks plot that is an elite barracks: the elite it trains (sim/elite.ts; 0: none)
export let pEmb = new Uint8Array(NP);    // an embassy's main plot: the country it serves (0: none yet; sim/pacts.ts)
export let pEmbT = new Uint8Array(NP);   // an embassy's main plot: the treaty it holds with that country (T_* in sim/pacts.ts; 0: none; since v162)
export let pSpan = new Uint8Array(NP);   // plantations, quarries, copper mines (main plot): 0 one plot, 1 two side by side, 2 a 2×2 block
function placeCentres(){ for (let q=0;q<NP;q++){ const px=q%PW, py=(q/PW)|0; pCenter[q]=(py*4+2)*TW+px*4+2; } }
placeCentres();
/** Makes the map w×h tiles: every array sized by the map is made anew (empty). */
export function resizeGrid(w: number, h: number){
  if (w===TW && h===TH) return;
  setGrid(w,h);
  elev=new Float32Array(NT); moist=new Float32Array(NT);

  terr=new Uint8Array(NT); isLand=new Uint8Array(NT); owner=new Uint8Array(NT); road=new Uint8Array(NT); frontMark=new Int32Array(NT); waste=new Uint8Array(NT); occ=new Uint8Array(NT); isle=new Uint16Array(NT); sea=new Uint16Array(NT); ferry=new Uint8Array(NT);
  pType=new Uint8Array(NP); pOwner=new Uint8Array(NP); pVar=new Uint8Array(NP); pBuild=new Uint8Array(NP);
  pMain=new Int32Array(NP); pCenter=new Int32Array(NP); pBurn=new Float32Array(NP); pTimer=new Float32Array(NP);
  pAband=new Uint8Array(NP); pIn=new Uint8Array(NP); pSleep=new Uint8Array(NP); pSleepO=new Uint8Array(NP); pHp=new Float32Array(NP); pArmor=[new Uint8Array(0), new Uint8Array(NP), new Uint8Array(NP), new Uint8Array(NP)];
  pTier=new Uint8Array(NP); pSpan=new Uint8Array(NP); pArch=new Uint8Array(NP); pEmb=new Uint8Array(NP); pEmbT=new Uint8Array(NP); pElite=new Uint8Array(NP);
  placeCentres();
}

/** A tick worked through in parts (since v184: game.ts runs a tick a slice at a time, the screen drawn between slices): `open` while one is
    left half done. Whatever looks at the world from outside the simulation at that moment (the map drawn, a tooltip, a panel) must leave the
    tick's own tables alone (territory.ts castleOf): the tick goes on exactly as it would have in one go. */
export const tickState = { open: false };

/** The Grand Ducat's state (sim/grand.ts, since v200). */
export type GrandHow = '' | 'time' | 'fall' | 'yield';
export interface Grand {
  phase: number;                  // GD_NONE, GD_CLAIM, GD_RALLY, GD_WAR or GD_WON (sim/grand.ts)
  ducat: number; rival: number;   // the claimant, and the kingdom that rose against it (0: none yet)
  at: number;                     // the tick the phase began
  side: Uint8Array;               // [o] the side o is on (S_DUCAT 1, S_RIVAL 2), or 0
  chose: Int32Array;              // [o] the tick o took its side (0: not yet; -1: put there when the time was up)
  botAt: Int32Array;              // [o] a bot: the tick it means to choose its side
  winner: number; loser: number; how: GrandHow; wonAt: number;
  peace: number[];                // after the win: the wars across the sides still to end (a*M+b), a few a tick
  ended: number;                  // how many of them are over
  share0: number;                 // the Crown's share of the two sides' land when the world war began (a bot leader's war weariness: worldwar.ts)
  kills: Int32Array;              // [o] the soldiers o has killed of the other side's in the world war (since v201: grand.ts tally)
  deaths: Int32Array;             // [o] o's soldiers the other side has killed in the world war
}
export const newGrand = (M: number): Grand => ({ phase: 0, ducat: 0, rival: 0, at: 0, side: new Uint8Array(M), chose: new Int32Array(M), botAt: new Int32Array(M),
  winner: 0, loser: 0, how: '', wonAt: 0, peace: [], ended: 0, share0: 0.5, kills: new Int32Array(M), deaths: new Int32Array(M) });

export const W = {
  map: 'gen',   // 'gen' for a generated map, else a real-world one (sim/realmap.ts)
  mapSeed: 1, srand: Math.random as Rng, seaLevel: 0, heightRange: 1, landCount: 1, landTiles: new Int32Array(0),
  nations: [] as Nation[], M: 1, contact: new Int32Array(1), attacks: [] as Attack[], boats: [] as Boat[], burning: [] as number[], attackSeq: 0,
  commands: [] as Command[], simTime: 0, tickN: 0,
  prand: Math.random as Rng,         // separate stream for people, so they never shift the territory game's randomness
  humans: [] as Human[], humanSeq: 0,
  sleepQ: [] as number[],           // the houses with villagers asleep in them (pSleep), in the order they were first slept in
  armies: [] as Army[],              // every kingdom's armies (sim/war.ts)
  mode: 'grand' as GameMode,         // the match's game mode (sim/modes.ts: since v172)
  team: new Uint8Array(1),           // [o] kingdom o's team in a 2v2 (1..10, a colour of TEAM_COLORS), or 0
  coalLead: new Int32Array(1),       // [o] the leader of the coalition o is in (o itself if it leads one; 0: none). Since v163 only a coalition's leader invites
  indep: new Int32Array(1),          // [p] while protectorate p fights its independence war (or its crisis), the overlord it rose against (0: none)
  leader: new Int32Array(1),         // [o] the federation leader o is a protectorate of (0: none)
  cutAt: new Int32Array(1),          // [a*M+b] the tick a cut its diplomatic ties with b (hostility within a minute of it: a faction traitor)
  traitorUntil: new Int32Array(1),   // [o] the tick o stops being a faction traitor (it declined to defend an ally)
  trades: [] as Trade[],             // trade agreements
  calls: [] as Call[],               // calls to arms not yet answered
  joins: [] as Join[],               // who joined whose crisis or war, and on which side
  declines: [] as Join[],            // who declined (or let run out) a call to arms in a crisis still on, and on which side it was called (since v163: shown on the crisis)
  approvals: [] as Approval[],       // a protectorate's declarations of war waiting for its federation leader's approval
  proposals: [] as Proposal[],       // treaties proposed to the player, waiting for its answer
  dipNext: new Int32Array(1),        // [o] the tick bot o next looks for a treaty to propose
  ally: new Uint8Array(1),           // [a*M+b] 1 if allied (both ways)
  allyAt: new Int32Array(1),         // [a*M+b] the tick their alliance was made (since v125: the oldest named one names a coalition)
  allyName: {} as Record<number, string>,   // [min*M+max] the coalition name given when that alliance was made (since v125), if any
  atWar: new Uint8Array(1),          // [a*M+b] 1 while any campaign runs between them, rebuilt each tick
  grudge: new Int32Array(1),         // [a*M+b] tick b last went to war against a
  offers: new Int32Array(1),         // [a*M+b] tick a offered b peace (0 = none)
  offerKind: new Uint8Array(1),      // [a*M+b] what a offered: P_WHITE (white peace) or P_GOALS (the claimed regions to the attacker) (sim/war.ts)
  wars: new Uint8Array(1),           // [a*M+b] 1 while a and b are at war: from the first attack until peace, whatever the armies do
  aggr: new Uint8Array(1),           // [a*M+b] a has massed an attack on b's border: a crisis until a attacks (then a war), or calls it off
  warSince: new Int32Array(1),       // [a*M+b] tick that war began
  began: new Uint8Array(1),          // [a*M+b] a began its war with b (its claims made the crisis that became the war)
  occCount: new Int32Array(1),       // [o*M+b] tiles of o's that b occupies
  lost: new Uint8Array(1),           // [o*M+b] b has occupied some of o's land in this war (cleared when o has it all back)
  ready: new Int32Array(1),          // [o*M+b] tick o's army took all its land back from b and stands ready to counter-attack (0 = not)
  siege: new Int32Array(1),          // [d] the tick d's capital was encircled (the siege is on), or 0
  siegeBy: new Uint8Array(1),        // [d] the kingdom that besieges it
  siegeFrom: new Int32Array(1),      // [d] tick its castle's siege began (its fire and melee phases count from it)
  garHp: [] as number[][],           // [d] the hit points of each man of its castle's garrison inside the castle (those out fighting are people)
  garTimer: new Int32Array(1),       // [d] ticks toward its garrison's next man
  garCap: new Int32Array(1),         // [d] the size its garrison was last counted for (castle research raises it: the new places fill at once)
  rProd: new Float32Array(1),        // [region] ticks of work toward its works' next delivery
  rBusy: new Uint8Array(1),          // [region] its works stand idle: a battle there, an enemy army in it, or its castle besieged
  rTake: new Float32Array(1),        // [region] how far a second attacker, at war with its occupier, has got taking it from them (0..1; since v105)
  rRight: new Int32Array(1),         // [region*M+kingdom] the tick until which that kingdom has a rightful claim to the region (it broke its castle: half price to settle; since v123)
  rFlagV: new Float32Array(1),       // [region] how far its flag moved in a tick at the last count (down below 0, up above; 0 still)
  rLegal: new Uint8Array(1),           // [r] 1 if the region's occupier could have it in a peace (not cut off from it: war.ts updateLegal)
  offensive: new Uint8Array(1),      // [a*M+d] a's offensive against d: gathering at the border, ready, attacking or holding (F_* in war.ts)
  kills: new Int32Array(1),          // [a*M+b] people of b's that a has killed in their war (since it began)
  stall: new Int32Array(1),          // [a*M+b] ticks their war has gone without the border between them moving much (both ways)
  lastNet: new Int32Array(1),        // [a*M+b] land a held of b's, less b's of a's, when it was last looked at
  crisisAt: new Int32Array(1),       // [a*M+d] tick a's crisis against d began (the word to attack comes CRISIS_TICKS after it)
  occIsle: new Map<number, number>(),   // ((isle*M+o)*M+b) → tiles of o's on that landmass that b occupies
  ships: [] as Ship[], shipSeq: 0,   // ships at sea
  docks: new Map<number, Dock>(),    // naval base (main plot) → its yard
  invasions: [] as Invasion[], invSeq: 0,
  wounded: [] as Wounded[],         // soldiers lying wounded, waiting for a doctor, carried, or healing in a bed
  groups: [] as Group[],             // armies merged into order groups (sim/army.ts)
  isleOwn: new Int32Array(0),        // [isle*M+o] tiles of o's on that island (and every landmass: sim/naval.ts)
  isleCount: 0,
  rOwner: new Uint8Array(1),         // [region] the kingdom that controls it (sim/regions.ts), 0 none
  rFlag: new Float32Array(1),        // [region] how high its flag stands, 0 to 1 (down: occupied)
  rOcc: new Uint8Array(1),           // [region] the kingdom that occupies it in a war, 0 none
  rCount: new Int32Array(1),         // [region*M+o] its land tiles o owns
  gd: newGrand(1),                   // the Grand Ducat: claimed, contested, the world war (sim/grand.ts: since v200)
};
