/* ---------- the professionals' traits (since v181) ----------
   Each professional has a trait of its own, replacing the twelve shared ones of v131: what it does is written as a short code, read once
   here into a Perk (so a battle only reads numbers, at the cost of a field or two a blow). A code is one or more parts joined by '+':
     D cond k     damage dealt ×k when cond holds (blows and missiles alike); DB: blows only, DS: missiles only (since v198)
     T cond k     damage taken ×k when cond holds (anything: blows, missiles, towers); TB: blows only, TS: missiles only
     word [k]     a special: see the Perk fields below
   The conditions, for D about the target, for T about the one who strikes (A: always):
     HORSE cavalry, FOOT foot soldiers (not archers), SHOT ranged troops, PRO professionals, LEVY anyone not one, MIL militia and villagers,
     SPEAR spearmen (levy or spear and pike professionals), VHURT the other below half health, VWHOLE the other at full strength (75%+),
     VLEAD the other an army's leader, TOWER (T only) a tower or the castle shooting.
   ...and about the man himself and his army:
     HURT below half health, WHOLE above 75% health, HOME in his kingdom's land, AWAY in another's, CAPITAL in his capital's region,
     F forest, H hills or mountains, S snow, D desert, O open ground (grass, dry grass), W water or beach,
     CLASH the first melee phase in which the lines meet, RECHARGE the second melee phase after it, FIRST the first battle tick of each melee
     phase, EARLY the battle's first fire phase, PRE before the lines meet, LATE four phases on, FEW his army has fewer men than its foe,
     MANY more, STAND it was holding its ground when the battle began, ATTACK it was not, SIEGE a battle before a castle's walls, ALLY
     another army has joined its battle, LEADER its leader lives, FLEE (D only) the foe's army is retreating or going home.
   The pike's place in the second row is the weapon's (every pike-armed professional has it), not a trait. */
import { T_FOREST, T_HILLS, T_MOUNT, T_SNOW, T_DESERT, T_GRASS, T_DRY, T_BEACH } from '../core/constants';

export const C_A = 0, C_HORSE = 1, C_FOOT = 2, C_SHOT = 3, C_PRO = 4, C_LEVY = 5, C_MIL = 6, C_SPEAR = 7, C_VHURT = 8, C_VWHOLE = 9, C_VLEAD = 10,
  C_TOWER = 11, C_HURT = 12, C_WHOLE = 13, C_HOME = 14, C_AWAY = 15, C_CAPITAL = 16, C_GROUND = 17, C_CLASH = 18, C_RECHARGE = 19, C_FIRST = 20,
  C_EARLY = 21, C_PRE = 22, C_LATE = 23, C_FEW = 24, C_MANY = 25, C_STAND = 26, C_ATTACK = 27, C_SIEGE = 28, C_ALLY = 29, C_LEADER = 30, C_FLEE = 31;
const CONDS: Record<string, number> = { A:C_A, HORSE:C_HORSE, FOOT:C_FOOT, SHOT:C_SHOT, PRO:C_PRO, LEVY:C_LEVY, MIL:C_MIL, SPEAR:C_SPEAR, VHURT:C_VHURT,
  VWHOLE:C_VWHOLE, VLEAD:C_VLEAD, TOWER:C_TOWER, HURT:C_HURT, WHOLE:C_WHOLE, HOME:C_HOME, AWAY:C_AWAY, CAPITAL:C_CAPITAL, CLASH:C_CLASH,
  RECHARGE:C_RECHARGE, FIRST:C_FIRST, EARLY:C_EARLY, PRE:C_PRE, LATE:C_LATE, FEW:C_FEW, MANY:C_MANY, STAND:C_STAND, ATTACK:C_ATTACK, SIEGE:C_SIEGE,
  ALLY:C_ALLY, LEADER:C_LEADER, FLEE:C_FLEE };
/** The ground of the terrain letters, as bits of terrain types (W: water and beach, its own bit). */
export const G_WATER = 1<<15;
const GROUND: Record<string, number> = { F:1<<T_FOREST, H:(1<<T_HILLS)|(1<<T_MOUNT), S:1<<T_SNOW, D:1<<T_DESERT, O:(1<<T_GRASS)|(1<<T_DRY), W:G_WATER|(1<<T_BEACH), A:0x7fff|G_WATER };
/** Conditions that need the man's army, or the other's (found once a blow, and only for them). */
export const ARMY_CONDS = new Set([C_CLASH, C_RECHARGE, C_FIRST, C_EARLY, C_PRE, C_LATE, C_FEW, C_MANY, C_STAND, C_ATTACK, C_SIEGE, C_ALLY, C_LEADER, C_FLEE]);

export interface Rule { take: boolean; kind: number; cond: number; ground: number; k: number }   // kind: 0 anything, 1 blows, 2 missiles
export interface Perk {
  name: string; info: string; code: string;
  dealt: Rule[]; taken: Rule[];      // the damage rules, dealt and taken
  pike3: boolean;      // pikes strike from the third row as well as the second
  close: boolean;      // a melee man hurls his blow as a missile up close in the fire phases
  loose: boolean;      // a ranged man shoots in the melee phases too
  deep: boolean;       // shoots from every row (not only the two nearest the front)
  volley: boolean;     // triple shot, every other volley
  pierce: boolean;     // his blows and missiles ignore the target's protection (its damage-taken rules below 1, and its army's guard)
  steady: boolean;     // a die below 3 counts as 3 for him
  pointblank: boolean; // a ranged man in the front row shoots in the fire phases with the enemy upon him
  venom: boolean;      // a man he hurts doesn't heal for VENOM_TICKS
  forage: boolean;     // heals in enemy and occupied land too
  regen: boolean;      // heals in battle too
  crit: boolean;       // one missile in four does double
  blackmail: boolean;  // in an enemy's land he earns his wage instead of costing it
  hit: number;         // missile hit chance (0: the usual)
  strike: number;      // blow hit chance (0: the usual)
  wage: number; wageHome: number; wageAway: number;   // upkeep ×, anywhere / at home (not on campaign) / outside his kingdom's land
  pace: number;        // his army marches up to this much faster (by the share of such men, as v131's Fast)
  rough: number; roughK: number;   // on this ground (bits, as GROUND) his army marches ×roughK (k 1: not slowed by it at all)
  heal: number; healHome: number;  // healing ×, anywhere / at home
  train: number;       // training time ×
  ride: number;        // reinforcement's ride ×
  walls: number;       // damage to a castle's walls ×
  take: number;        // enemy regions taken ×
  retake: number;      // own regions won back ×
  loot: number;        // gold for each man he kills
  aDeal: number; aBlow: number; aShot: number; aTake: number;   // his army's: damage dealt, blows, missiles, damage taken × (full with UNIT_SIZE such men)
}
/** The 112 professionals' traits, by elite id (sim/elite.ts): name, code, what the game says it does. */
const ROWS: [string, string, string][] = [
  ['', '', ''],
  ["Aspis", "TB A .75", "-25% damage from blows"],   // 1 Hoplites
  ["Sarissa", "pike3", "pikes strike from the 2nd and 3rd rows"],   // 2 Phalangites
  ["Testudo", "TS A .4", "-60% missile damage"],   // 3 Roman Legionaries
  ["Kopia", "D CLASH 2.5", "x2.5 damage in the first clash"],   // 4 Winged Hussars
  ["Full plate", "T A .8", "-20% damage from everything"],   // 5 Teutonic Knights
  ["Hedgehog", "D HORSE 1.8", "+80% damage against cavalry"],   // 6 Swiss Pikemen
  ["Gewalthaufen", "D MANY 1.5", "+50% damage when their army outnumbers the enemy"],   // 7 Landsknechts
  ["Pike and shot", "auraShot 1.25", "their army's missiles +25%"],   // 8 Tercios
  ["Azcona", "close", "hurl javelins up close in the ranged phase (half a blow)"],   // 9 Almogavars
  ["Highland charge", "TS PRE .3", "-70% missile damage until the lines meet"],   // 10 Highlanders
  ["Sparth axe", "D PRO 1.8", "+80% damage against professionals"],   // 11 Gallowglass
  ["Shield-burg", "T FEW .6", "-40% damage when their army is outnumbered"],   // 12 Huscarls
  ["Berserkergang", "D HURT 1.6", "+60% damage when wounded"],   // 13 Berserkers
  ["Gå-på", "D ATTACK 1.3", "+30% damage when their army attacks"],   // 14 Caroleans
  ["Hakkaa päälle!", "D FOOT 1.3", "+30% damage against foot soldiers"],   // 15 Hakkapeliitta
  ["Booty", "wageAway .1", "-90% upkeep outside their own land"],   // 16 Zaporozhian Cossacks
  ["Feigned retreat", "D LATE 1.4", "+40% damage once a battle has gone on"],   // 17 Norman Knights
  ["Careful captains", "T WHOLE .75", "-25% damage while above 75% health"],   // 18 Condottieri
  ["Timar", "wageHome .1", "-90% upkeep while at home"],   // 19 Sipahi
  ["Furusiyya", "strike 1", "blows always land (80% normally)"],   // 20 Mamluks
  ["Arrow storm", "deep+DS A 1.15", "shoot from every row, missiles +15%"],   // 21 English Longbowmen
  ["Cretan bow", "hit .8", "missiles hit 80% (50% normally)"],   // 22 Cretan Archers
  ["Lead shot", "D SHOT 1.4", "+40% damage against ranged troops"],   // 23 Balearic Slingers
  ["Arbalest", "pierce", "missiles ignore armour and shields"],   // 24 Genoese Crossbowmen
  ["Wagenburg", "T STAND .65", "-35% damage when holding their ground"],   // 25 Hussite Handgunners
  ["Siege masters", "D SIEGE 1.4", "+40% damage in sieges"],   // 26 Janissaries
  ["Berdysh", "DB A 1.6", "+60% damage in melee"],   // 27 Streltsy
  ["Sultan's slaves", "wage .6", "-40% upkeep"],   // 28 Moroccan Black Guard
  ["Raid", "pace 1.5", "army marches up to 50% faster"],   // 29 Magyar Horse Archers
  ["Living off the land", "forage", "heal in enemy and occupied land"],   // 30 Crimean Tatars
  ["Desert riders", "rough D 1.4", "army marches 40% faster in deserts"],   // 31 Numidian Riders
  ["Tornafuye", "T CLASH .6", "-40% damage in the first clash"],   // 32 Jinetes
  ["Sparabara", "TS STAND .5", "-50% missile damage when holding their ground"],   // 33 Immortals
  ["Woods and bogs", "T F .7", "-30% damage in forests"],   // 34 Irish Kerns
  ["Debatable Lands", "take 1.6", "take enemy regions up to 60% faster"],   // 35 Border Reivers
  ["Schiltron", "T HORSE .5", "-50% damage from cavalry"],   // 36 Schiltron Spearmen
  ["Rally", "D RECHARGE 1.8", "x1.8 damage in the second melee after the clash"],   // 37 Ironsides
  ["Platoon fire", "loose", "shoot in the melee phases too"],   // 38 Redcoats
  ["Lances d'ordonnance", "D LEVY 1.25", "+25% damage against levy troops"],   // 39 Gendarmes
  ["King's muskets", "D A 1.15", "+15% damage"],   // 40 Musketeers
  ["Furor", "D WHOLE 1.4", "+40% damage while above 75% health"],   // 41 Gallic Warriors
  ["Crusaders", "D AWAY 1.25", "+25% damage in others' land"],   // 42 Knights Templar
  ["Cevennes", "T H .7", "-30% damage on hills and mountains"],   // 43 Camisards
  ["The Guard", "auraDeal 1.08", "their army deals +8% damage"],   // 44 Old Guard
  ["Emperor's axes", "auraTake .92", "their army takes -8% damage"],   // 45 Varangian Guard
  ["Clibanarii", "T LEVY .75", "-25% damage from levy troops"],   // 46 Cataphracts
  ["Thessalian plain", "D O 1.4", "+40% damage on open ground"],   // 47 Thessalian Cavalry
  ["Lechaeum", "D SPEAR 1.4", "+40% damage against spearmen"],   // 48 Thracian Peltasts
  ["Head money", "D VHURT 1.4", "+40% damage against wounded men"],   // 49 Stradioti
  ["Hold the pass", "D STAND 1.3", "+30% damage when holding their ground"],   // 50 Evzones
  ["Kosovo oath", "D FEW 2.5", "x2.5 damage when their army is outnumbered"],   // 51 Serbian Knights
  ["Forest outlaws", "D F 1.4", "+40% damage in forests"],   // 52 Hajduks
  ["Ambush", "D EARLY 2", "x2 damage in the battle's first ranged phase"],   // 53 Uskoks
  ["Frontier watch", "D HOME 1.3", "+30% damage in their own land"],   // 54 Grenzers
  ["Mountain wolves", "D H 1.4", "+40% damage on hills and mountains"],   // 55 Montenegrin Warriors
  ["Daredevils", "D A 1.5+T A 1.2", "+50% damage, but +20% damage taken"],   // 56 Delis
  ["At the run", "ride 2", "their reinforcements reach the army twice as fast"],   // 57 Bersaglieri
  ["Apennine", "rough H 1.4", "army marches 40% faster on hills and mountains"],   // 58 Samnite Warriors
  ["Unswayed", "steady", "a bad die doesn't weaken them"],   // 59 Saracens of Lucera
  ["The Thousand", "D FEW 1.35", "+35% damage when their army is outnumbered"],   // 60 Redshirts
  ["Sacred oath", "T HURT .75", "-25% damage when wounded"],   // 61 Carthaginian Sacred Band
  ["Captives", "loot 6", "+6 gold for each kill"],   // 62 Barbary Corsairs
  ["Zouave rush", "TS ATTACK .65", "-35% missile damage when their army attacks"],   // 63 Zouaves
  ["Lords of the desert", "D D 1.4", "+40% damage in deserts"],   // 64 Tuareg Raiders
  ["Carroccio", "T HOME .75", "-25% damage in their own land"],   // 65 Lombard League
  ["Lord's banner", "auraBlow 1.15", "their army's blows +15%"],   // 66 Hatamoto Samurai
  ["Furinkazan", "pace 1.2+D CLASH 1.5", "army marches up to 20% faster; x1.5 damage in the first clash"],   // 67 Takeda Cavalry
  ["Nagashino volley", "volley", "triple shot every other volley"],   // 68 Oda Arquebusiers
  ["Sniper", "D PRO 1.5", "+50% damage against professionals"],   // 69 Saika Gunners
  ["Temple physicians", "heal 3", "heal 3x as fast"],   // 70 Sōhei
  ["Infiltrators", "walls 5", "x5 damage to castle walls"],   // 71 Iga Shinobi
  ["League", "D ALLY 1.6", "+60% damage when another army fights beside theirs"],   // 72 Ikkō-ikki
  ["Ichi no tachi", "D FIRST 2", "x2 damage with the first blow of each melee phase"],   // 73 Satsuma Samurai
  ["Kiba teppo", "pointblank", "keep shooting when the enemy is upon them"],   // 74 Date Horse Gunners
  ["Coastal raids", "D MIL 2", "x2 damage against militia and villagers"],   // 75 Wakō Pirates
  ["Surku", "venom", "a man they hit can't heal for 60 s"],   // 76 Ainu Hunters
  ["Inland Sea", "D W 1.4", "+40% damage on coasts and at sea"],   // 77 Murakami Pirates
  ["White Tigers", "D CAPITAL 1.5", "+50% damage in their capital's region"],   // 78 Byakkotai
  ["Minie rifles", "hit .65+deep", "missiles hit 65%, shoot from every row"],   // 79 Kiheitai
  ["One set of armour", "train .4", "trained in 40% of the time"],   // 80 Ichiryō Gusoku
  ["Yabusame", "crit", "one shot in four hits twice as hard"],   // 81 Kamakura Horse Archers
  ["Kuruma gakari", "T LATE .75", "-25% damage once a battle has gone on"],   // 82 Uesugi Samurai
  ["Yari fusuma", "T FOOT .6", "-40% damage from foot soldiers"],   // 83 Yari Ashigaru
  ["Nanbu horses", "rough S 1.4", "army marches 40% faster in snow"],   // 84 Nanbu Horsemen
  ["Taiga trails", "rough F 1.4", "army marches 40% faster in forests"],   // 85 Khanty Warriors
  ["Snow hunters", "D S 1.35", "+35% damage in snow"],   // 86 Yukaghir Warriors
  ["Ice hunters", "TS S .5", "-50% missile damage in snow"],   // 87 Pomor Hunters
  ["Fort stormers", "T TOWER .4", "-60% damage from towers and castle archers"],   // 88 Transbaikal Cossacks
  ["Shaman healers", "regen", "heal even in battle"],   // 89 Nanai Warriors
  ["Volcano country", "TS H .6", "-40% missile damage on hills and mountains"],   // 90 Itelmen Archers
  ["First arrow", "D VWHOLE 1.3", "+30% damage against unwounded men"],   // 91 Even Archers
  ["Far from home", "T AWAY .75", "-25% damage in others' land"],   // 92 Yermak's Cossacks
  ["Kuchum's raids", "retake 3", "win back their own regions up to 3x as fast"],   // 93 Siberian Tatars
  ["Tundra-hardened", "T S .7", "-30% damage in snow"],   // 94 Nenets Warriors
  ["Iron Kirghiz", "T ATTACK .75", "-25% damage when their army attacks"],   // 95 Yenisei Kirghiz
  ["Keep the distance", "T EARLY .5", "-50% damage in the battle's first ranged phase"],   // 96 Oirat Horse Archers
  ["Reindeer riders", "rough A 1", "no ground or water slows their army"],   // 97 Evenk Hunters
  ["Herders' camps", "healHome 3", "heal 3x as fast at home"],   // 98 Buryat Riders
  ["Batyya hedge", "TB CLASH .6", "-40% damage from blows in the first clash"],   // 99 Sakha Warriors
  ["Fortified villages", "TB HOME .7", "-30% damage from blows in their own land"],   // 100 Daur Warriors
  ["Siege of Albazin", "T SIEGE .65", "-35% damage in sieges"],   // 101 Albazin Defenders
  ["Iron Pagoda", "TS O .6", "-40% missile damage on open ground"],   // 102 Jurchen Cavalry
  ["Yasak", "blackmail", "earn gold in enemy land instead of costing upkeep"],   // 103 Promyshlenniki
  ["Never surrender", "TB HURT .7", "-30% damage from blows when wounded"],   // 104 Koryak Warriors
  ["Arrow dodgers", "TS WHOLE .5", "-50% missile damage while above 75% health"],   // 105 Chukchi Warriors
  ["Prince's retinue", "auraTake .91", "their army takes -9% damage"],   // 106 Druzhina
  ["River boats", "rough W 2", "army moves twice as fast on water"],   // 107 Ushkuiniki
  ["Pursuit", "D FLEE 3", "x3 damage against a retreating army"],   // 108 Don Cossacks
  ["Northern Cupids", "D PRE 1.25", "+25% damage before the lines meet"],   // 109 Bashkir Archers
  ["Volga steppe", "T O .75", "-25% damage on open ground"],   // 110 Kalmyk Horsemen
  ["Stone auls", "TS HOME .6", "-40% missile damage in their own land"],   // 111 Dagestani Riflemen
  ["Mail and shashka", "T PRO .6", "-40% damage from professionals"],   // 112 Circassian Horsemen
];
function parse([name, code, info]: [string, string, string]): Perk {
  const p: Perk = { name, info, code, dealt:[], taken:[], pike3:false, close:false, loose:false, deep:false, volley:false, pierce:false, steady:false,
    pointblank:false, venom:false, forage:false, regen:false, crit:false, blackmail:false, hit:0, strike:0, wage:1, wageHome:1, wageAway:1, pace:1,
    rough:0, roughK:1, heal:1, healHome:1, train:1, ride:1, walls:1, take:1, retake:1, loot:0, aDeal:1, aBlow:1, aShot:1, aTake:1 };
  for (let $i=0, $L=code ? code.split('+') : []; $i<$L.length; $i++){ const part=$L[$i];
    const w=part.trim().split(/\s+/), k=w.length>1 ? +w[w.length-1] : 1;
    if (/^(D|DB|DS|T|TB|TS)$/.test(w[0])){
      const take=w[0][0]==='T', kind=w[0].length>1 ? (w[0][1]==='S' ? 2 : 1) : 0, g=GROUND[w[1]];
      const r: Rule={ take, kind, cond:g!==undefined && w[1]!=='A' ? C_GROUND : CONDS[w[1]], ground:g ?? 0, k:+w[2] };
      if (r.cond===undefined || !(r.k>0)) throw new Error(`perk ${name}: bad rule ${part}`);
      (take ? p.taken : p.dealt).push(r);
    } else switch (w[0]){
      case 'pike3': case 'close': case 'loose': case 'deep': case 'volley': case 'pierce': case 'steady': case 'pointblank': case 'venom':
      case 'forage': case 'regen': case 'crit': case 'blackmail': p[w[0]]=true; break;
      case 'hit': case 'strike': case 'wage': case 'wageHome': case 'wageAway': case 'pace': case 'heal': case 'healHome': case 'train': case 'ride':
      case 'walls': case 'take': case 'retake': case 'loot': p[w[0]]=k; break;
      case 'rough': p.rough=GROUND[w[1]]; p.roughK=k; break;
      case 'auraDeal': p.aDeal=k; break; case 'auraBlow': p.aBlow=k; break; case 'auraShot': p.aShot=k; break; case 'auraTake': p.aTake=k; break;
      default: throw new Error(`perk ${name}: bad part ${part}`);
    }
  }
  return p;
}
export const PERKS: Perk[] = ROWS.map(parse);
/** Has elite e's army-wide effect (its men raise their army's damage, or guard it)? */
export const hasAura = (p: Perk) => p.aDeal!==1 || p.aBlow!==1 || p.aShot!==1 || p.aTake!==1;
