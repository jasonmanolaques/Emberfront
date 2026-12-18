/* ---------- map & simulation constants ---------- */
// The map's size changes with the map (the real-world ones are bigger): these are live bindings,
// set by setGrid (sim/state.ts resizeGrid reallocates everything sized by them).
export let TW = 400, TH = 248;            // map size in tiles (multiples of 4: building plots are 4x4)
export const GEN_W = 400, GEN_H = 248;    // the generated maps' size
export const S = 2;                       // simulation pixels per tile: where people stand, in sim units
export let DW = TW * S, DH = TH * S;
// rendering draws everything at twice that detail: 4 screen-art pixels per tile, 16 per building plot
export const K = 2;                       // render pixels per simulation pixel
export const RS = S * K, PS = 4 * RS;     // render pixels per tile, per building plot
export let RW = TW * RS, RH = TH * RS;    // size of the rendered world
export let PW = TW >> 2, PH = TH >> 2;    // building plots are 4x4 tiles
export let NT = TW * TH, NP = PW * PH;
/** Sets the map's size in tiles (multiples of 4). */
export function setGrid(w: number, h: number){
  TW=w; TH=h; DW=TW*S; DH=TH*S; RW=TW*RS; RH=TH*RS; PW=TW>>2; PH=TH>>2; NT=TW*TH; NP=PW*PH;
}
export const GAME_SPEED = 2;               // sim seconds that pass in a real second: the game's one speed. Everything the player is shown in time (the clock, countdowns, rates) is in real seconds, i.e. divided by this; the simulation itself knows nothing of it
export const TICK = 0.1;                  // simulation step in seconds

export const T_DEEP=0,T_WATER=1,T_SHALLOW=2,T_BEACH=3,T_GRASS=4,T_DRY=5,T_FOREST=6,T_DESERT=7,T_HILLS=8,T_MOUNT=9,T_SNOW=10;
export const TNAME = ['Deep sea','Sea','Shallows','Beach','Grassland','Savanna','Forest','Desert','Hills','Mountains','Snowfield'];
// how much harder rough ground is to settle, by terrain: a fifth of what it once was (beach 1.1, forest 1.4,
// desert 1.2, hills 1.8, mountains 3, snow 2.4), so every kind of ground is worth settling
export const TMULT = [0,0,0,1.1,1,1,1.4,1.2,1.8,3,2.4].map(m => m && +(1+(m-1)*0.2).toFixed(3));
export const B_EMPTY=0,B_HOUSE=1,B_FARM=2,B_TOWER=3,B_MINE=4,B_CASTLE=5,B_CPART=6,B_RUINS=7,B_BARRACKS=8,B_MINTER=9,B_SITE=10;   // B_SITE: a house being built
// buildings bigger than one plot: the top-left plot holds the type, the others are B_PART pointing at it (pMain)
export const B_PLANTATION=11, B_QUARRY=12, B_COPPERMINE=13, B_PART=14;
export const B_RESEARCH=15, B_GUILD=16, B_SMITHY=17;   // research station, builders guild, blacksmith
export const B_HOSPITAL=19;   // hospital: 2 plots; two doctors fetch the wounded (sim/medics.ts)
// (20 was the carpenters, gone since v98: every newcomer builds his own hovel)
export const B_WORKS=22;   // a region's works (sawmill, quarry or copper mine) round its flag: 2×2 plots, the main one top-left (pMain), nobody's; it works for whoever holds the region (sim/war.ts)
export const B_EMBASSY=23;   // embassy: holds one treaty, proposed from it (sim/pacts.ts)
export const B_ELITE=24;   // an elite barracks: what the build menu places; on the map a barracks plot marked in pElite with the elite it trains (sim/elite.ts)
export const B_ARCHERY=21;   // archer barracks: what the build menu places; on the map it is a barracks plot marked in pArch (it joins the others into one army)
/** Ports (naval bases, ships, settling and invading by sea) are switched off: armies cross the water on their own (they row), and claims
    reach across the sea (RG.near in sim/regions.ts). The code stays, for a later return. */
export const NAVAL = false;
export const B_NAVAL=18;   // naval base: 8 plots (4×2 or 2×4), at least a third of it on the water
/** Anything standing on a plot that a kingdom owns and that burns when the ground is taken. */
export const isStructure = (ty: number) => STRUCTURE[ty]===1;
/** isStructure by plot type (since v189 a table: the same answers, one look instead of up to sixteen comparisons, most plots being empty). */
const STRUCTURE = new Uint8Array(256);
for (const ty of [B_HOUSE, B_FARM, B_TOWER, B_MINE, B_BARRACKS, B_MINTER, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_PART, B_RESEARCH, B_GUILD, B_SMITHY, B_NAVAL, B_HOSPITAL, B_EMBASSY]) STRUCTURE[ty]=1;

/* ---------- economy ---------- */
export const GOLD_START = 300;            // gold each kingdom starts with (since v111)
export const GOODS_START = [10, 10, 10];  // wood, stone and copper each kingdom starts with
export const BASE_GOODS = 1;              // and each kingdom makes 1 of each every 30 s by itself, buildings or not (since v111)
export const FIELD_FARMS = 4;             // a region of farmland held counts as this many farms (since v111)
export const MINTER_BONUS = 0.05;         // each coin minter adds this share to the taxes
export const MARKET_BONUS = 0.075;        // each region market its holder holds adds this share to them (since v122)
export const WAGE = 0.2;                  // gold a second each soldier is paid: a flat fee, at home, on the march or in a battle (since v115; it rose to 0.3 and 0.4 in the field before)
export const WAGE_IDLE = WAGE;            // (the same: kept for the bots' sums)
export const MIL_WAGE = 0.1;              // a militiaman called up and out on a border or defending (at home he is unpaid)
export const MIL_ATTACK = 0.2;            // ...on the offensive
export const UNPAID_TICKS = 100;          // ticks below zero gold before unpaid soldiers start to desert (10 s)
export const DESERT_TICKS = 30;           // then one deserts every 3 s, the least armoured first
export const SCRAP_GOLD = 30;             // gold back per tier of a deserter's armour, scrapped
export const TAX_PER_VILLAGER = 0.1;      // gold a second each villager pays at taxation tier 1 (soldiers pay none); each coin minter adds 10% to the taxes
export const TAX_PER_TIER = 0.15;         // and what each taxation tier above the first adds to that: 15% of it (since v108; was a flat 0.5)
export const DRAFT_LOSS = 0.5;            // the share of its income a kingdom loses at 100% conscription, rising evenly from nothing at 0% (since v108)
export const LAND_TAX = 0.0004;           // gold a second a kingdom earns for each tile of land it holds (a flat boost for its size: 4 a second for 10,000 tiles)
export const GOLD_PER_TILE = 0.36;        // cost of settling one unclaimed tile
// kingdom strength: what the leaderboard and labels show, and what makes land costly to take
/* A kingdom's strength is its military might alone: each villager and each militiaman counts 100, a soldier 200, 300 or 500 by his armour tier (sim/population.ts). */
export const STR_VILLAGER = 0, STR_MILITIA = 100, STR_SOLDIER = [0, 100, 160, 200];   // (since v131 a man's strength is his hit points: maxHp in sim/army.ts)

export let PLAYER = 1;                    // nation id of this browser's player (online, the server gives each player his: setPlayer)
export function setPlayer(id: number){ PLAYER=id; }
export const UI_SCALE = 0.8;             // the interface is drawn at this share of its first size (CSS zoom on every panel: see --ui in style.css)
export const MAX_KINGDOMS = 64;           // kingdoms in one game at most, the player's included (a full game)
export const EUROPE_KINGDOMS = 64;        // ...on the Europe map: you and 63 rivals (every country with a capital on it, then others at random places), a size the late game runs smoothly at
/** The most kingdoms a game on that map holds. */
export const EUROPE_S_KINGDOMS = 64;      // ...and on the small Europe (two thirds the size in each direction)
/** The standard match on a generated map: you and 23 rivals. */
export const STANDARD_KINGDOMS = 24;
/** The standard match on a map: on Europe a full one, you and 63 rivals (measured: the late game keeps up with it); elsewhere STANDARD_KINGDOMS. */
/** The 1v1 and 2v2 maps (since v169): two kingdoms on Britain & Ireland and on France (44 regions), four on the Balkans, Italy & North
    Africa and Japan (88 regions); a full game there is all the room the map has. */
export const SMALL_MAPS: Record<string, number> = { britain:2, france:2, balkan:4, italy:4, japan:4 };
export const standardKingdoms = (map: string | null | undefined) => (map && SMALL_MAPS[map]) || (isEurope(map) ? 64 : STANDARD_KINGDOMS);
export const kingdomLimit = (map: string | null | undefined) => (map && SMALL_MAPS[map]) || (map==='europe' ? EUROPE_KINGDOMS : map==='europe-s' || map==='russia' ? EUROPE_S_KINGDOMS : MAX_KINGDOMS);
/** A Grand Ducat played alone on a 1v1 or 2v2 map (since v172): room for this many kingdoms (about one for every five or six regions). */
export const GRAND_ON_SMALL: Record<string, number> = { britain:8, france:8, balkan:16, italy:16, japan:16 };
/** How many kingdoms a Solo match of this mode has room for on this map: 2 in a 1v1, 4 in a 2v2, else as many as the map has room for. */
export const soloKingdoms = (map: string | null | undefined, mode: string) =>
  mode==='duel' ? 2 : mode==='skirmish' ? 4 : (map && GRAND_ON_SMALL[map]) || kingdomLimit(map);
/** Is this one of Grand Ducat's big maps, the Europe maps or (since v175) Russia, as big, with as many regions: a full match there is 64 kingdoms,
    their rivals drawn at random? */
export function isEurope(map: string | null | undefined){ return map==='europe' || map==='europe-s' || map==='russia'; }
export const PLAYER_COL = '#ffd23f';     // the player's highlight (kingdoms take their colours from their flags: core/countries.ts)
