/* ---------- elite units: unlocked by holding key provinces ----------
   Each elite is tied to the provinces it comes from (two, or one for an island). A kingdom that controls every one of them (owns it,
   nobody occupying it) may build that elite's barracks: one module, 5 places, at twice the cost of a barracks (or of an archer barracks,
   for a ranged elite). It joins any barracks beside it into one army, its men standing in the lines by their kind (melee in front,
   ranged at the back). A villager takes 30 seconds (on the clock) to train there. If the provinces are lost, the barracks already
   standing go on training (since v140): new ones cannot be built until they are held again. Elites wear no armour from the blacksmith (they are stronger than heavy armour as they are), and each has a
   trait of its own, worked in the battle (sim/war.ts). Any kingdom may have as many kinds as it holds the provinces for. */
import { GAME_SPEED } from '../core/constants';
import { W, type Human } from './state';
import { RG } from './regions';
import { TUT_MAP, TUT_KEYS } from './tutmap';

export const T_SHIELD = 1, T_PIKE = 2, T_CHARGE = 3, T_HEAVY = 4, T_PIERCE = 5, T_FAST = 6, T_FURY = 7, T_VOLLEY = 8, T_ACCURATE = 9, T_SKIRMISH = 10, T_ALLROUND = 11, T_LOYAL = 12;
export const TRAIT_NAMES = ['', 'Shield wall', 'Pike', 'Charge', 'Heavy', 'Armour-piercing', 'Fast', 'Fury', 'Volley', 'Accurate', 'Skirmish', 'All-round', 'Loyal'];
export const TRAIT_INFO = ['',
  '-65% arrow damage',
  'stands behind the infantry, strikes from the second row',
  'double damage in the first clash',
  '-20% damage taken',
  '+15% damage',
  'marching speed scales with fast units',
  '+50% damage when wounded',
  'triple shot, every other volley',
  'hits 80%, shoots from any row',
  'fires up close in the ranged phase',
  'good in melee too',
  '-40% upkeep'];

/** An elite's look: drawn by render/people.ts (eliteSprite). */
export interface Skin {
  helm: 'corinth' | 'galea' | 'kettle' | 'turban' | 'bonnet' | 'hood' | 'bare' | 'spike' | 'tall' | 'cap' | 'fur' | 'great' | 'morion' | 'feather';
  weapon: 'spear' | 'pike' | 'sword' | 'axe' | 'lance' | 'bow' | 'longbow' | 'crossbow' | 'musket' | 'sling' | 'javelin' | 'zwei' | 'sabre' | 'falx';
  shield: 'none' | 'hoplon' | 'scutum' | 'kite' | 'round' | 'targe' | 'buckler';
  body: string; trim: string; helmCol: string; plume?: string;
  horse?: string; wings?: boolean; cape?: string;
}
export interface Elite {
  id: number; name: string; regions: string[]; ranged: boolean; trait: number; skin: Skin;
  hp: number; blow: number; arrow: number;   // hit points, melee blow, missile damage (0: none); set from STATS below (since v131)
}
/** Each elite's hit points, melee blow, missile damage and trait (since v131), by id. */
const STATS: [number, number, number, number][] = [
  [0,0,0,0],
  [200,20,0,T_HEAVY], [180,17,0,T_PIKE], [200,23,0,T_SHIELD], [200,25,0,T_CHARGE], [220,22,0,T_HEAVY],          // Hoplites, Phalangites, Legionaries, Hussars, Teutonic Knights
  [180,17,0,T_PIKE], [180,25,0,T_PIERCE], [170,20,0,T_PIKE], [150,20,0,T_FAST], [170,23,0,T_CHARGE],            // Swiss, Landsknechts, Tercios, Almogavars, Highlanders
  [200,20,0,T_PIERCE], [190,22,0,T_FURY], [150,27,0,T_FURY], [160,20,0,T_SKIRMISH], [170,20,0,T_FAST],          // Gallowglass, Huscarls, Berserkers, Caroleans, Hakkapeliitta
  [170,23,0,T_FAST], [200,20,0,T_CHARGE], [180,22,0,T_HEAVY], [200,20,0,T_CHARGE], [210,20,0,T_HEAVY],          // Cossacks, Norman Knights, Condottieri, Sipahi, Mamluks
  [120,11,25,T_ACCURATE], [130,11,23,T_ACCURATE], [100,9,20,T_VOLLEY], [150,12,25,T_PIERCE], [125,12,30,T_PIERCE], // Longbowmen, Cretans, Balearics, Genoese, Hussites
  [135,18,22,T_ALLROUND], [120,17,17,T_VOLLEY], [130,12,15,T_LOYAL], [120,11,21,T_FAST], [120,13,20,T_FAST],    // Janissaries, Streltsy, Black Guard, Magyars, Tatars
  [130,12,18,T_FAST], [140,17,18,T_ALLROUND], [135,9,20,T_LOYAL],                                               // Numidians, Jinetes, Immortals
];
const M = false, R = true;
export const ELITES: Elite[] = ([
  { id:0, name:'', regions:[], ranged:M, trait:0, skin:{ helm:'bare', weapon:'spear', shield:'none', body:'#000', trim:'#000', helmCol:'#000' } },
  { id:1, name:'Hoplites', regions:['Peloponnese','Central Greece'], ranged:M, trait:T_HEAVY, skin:{ helm:'corinth', weapon:'spear', shield:'hoplon', body:'#b8392e', trim:'#d9b45a', helmCol:'#c9a24a', plume:'#b8392e' } },
  { id:2, name:'Phalangites', regions:['Central Macedonia','Thessaly'], ranged:M, trait:T_PIKE, skin:{ helm:'kettle', weapon:'pike', shield:'round', body:'#5d3f8a', trim:'#d9b45a', helmCol:'#b9a074' } },
  { id:3, name:'Roman Legionaries', regions:['Umbria',"L'Aquila"], ranged:M, trait:T_SHIELD, skin:{ helm:'galea', weapon:'sword', shield:'scutum', body:'#a8221e', trim:'#e0c25a', helmCol:'#c4c9cc', plume:'#c0241e' } },
  { id:4, name:'Winged Hussars', regions:['Masovian','Lesser Poland'], ranged:M, trait:T_CHARGE, skin:{ helm:'spike', weapon:'lance', shield:'none', body:'#b3262c', trim:'#e8e4da', helmCol:'#c9ced2', horse:'#6b3f22', wings:true } },
  { id:5, name:'Teutonic Knights', regions:['Warmian-Masurian','Pomeranian'], ranged:M, trait:T_HEAVY, skin:{ helm:'great', weapon:'sword', shield:'kite', body:'#f0ece2', trim:'#1c1c1c', helmCol:'#b9c0c6', cape:'#f0ece2' } },
  { id:6, name:'Swiss Pikemen', regions:['Bern','Grisons'], ranged:M, trait:T_PIKE, skin:{ helm:'morion', weapon:'pike', shield:'none', body:'#c42a26', trim:'#f2f0ea', helmCol:'#b8bec4' } },
  { id:7, name:'Landsknechts', regions:['Upper Bavaria','Baden-Württemberg'], ranged:M, trait:T_PIERCE, skin:{ helm:'feather', weapon:'zwei', shield:'none', body:'#d9a320', trim:'#3a5fb0', helmCol:'#8a2a5a', plume:'#f2f0ea' } },
  { id:8, name:'Tercios', regions:['Castilla y León','Madrid'], ranged:M, trait:T_PIKE, skin:{ helm:'morion', weapon:'pike', shield:'none', body:'#7a1f24', trim:'#e2c55c', helmCol:'#cfd4d8', plume:'#e2c55c' } },
  { id:9, name:'Almogavars', regions:['Catalonia','Zaragoza'], ranged:M, trait:T_FAST, skin:{ helm:'cap', weapon:'javelin', shield:'none', body:'#d8b24a', trim:'#b8262a', helmCol:'#7a5a3a' } },
  { id:10, name:'Highlanders', regions:['Highland','Aberdeenshire'], ranged:M, trait:T_CHARGE, skin:{ helm:'bonnet', weapon:'sword', shield:'targe', body:'#2f6b3e', trim:'#b8262a', helmCol:'#1f3a6b' } },
  { id:11, name:'Gallowglass', regions:['Leinster','Clare'], ranged:M, trait:T_PIERCE, skin:{ helm:'spike', weapon:'axe', shield:'none', body:'#5c6a3a', trim:'#c8b06a', helmCol:'#9aa2a8' } },
  { id:12, name:'Huscarls', regions:['Zealand','Central Denmark'], ranged:M, trait:T_SHIELD, skin:{ helm:'spike', weapon:'axe', shield:'round', body:'#2a4c8a', trim:'#d8c06a', helmCol:'#aab2b8' } },
  { id:13, name:'Berserkers', regions:['Hordaland','Sogn og Fjordane'], ranged:M, trait:T_FURY, skin:{ helm:'fur', weapon:'axe', shield:'round', body:'#6a4a2a', trim:'#3a2a1a', helmCol:'#8a6a4a' } },
  { id:14, name:'Caroleans', regions:['Uppsala','Östergötland'], ranged:M, trait:T_CHARGE, skin:{ helm:'tall', weapon:'sword', shield:'none', body:'#2b55a3', trim:'#e9c33a', helmCol:'#1c1c22' } },
  { id:15, name:'Hakkapeliitta', regions:['Finland Proper','Pirkanmaa'], ranged:M, trait:T_FAST, skin:{ helm:'kettle', weapon:'sabre', shield:'none', body:'#3d4f6b', trim:'#e8e4da', helmCol:'#9aa2a8', horse:'#d8d2c4' } },
  { id:16, name:'Zaporozhian Cossacks', regions:['Zaporizhzhia','Dnipropetrovsk'], ranged:M, trait:T_FAST, skin:{ helm:'cap', weapon:'sabre', shield:'none', body:'#2a6bb0', trim:'#e9c33a', helmCol:'#3a2a1a', horse:'#4a3a2a' } },
  { id:17, name:'Norman Knights', regions:['Normandy','Brittany'], ranged:M, trait:T_CHARGE, skin:{ helm:'spike', weapon:'lance', shield:'kite', body:'#7a6a4a', trim:'#c4202a', helmCol:'#a8b0b6', horse:'#e2dccc' } },
  { id:18, name:'Condottieri', regions:['Tuscany','Bologna'], ranged:M, trait:T_HEAVY, skin:{ helm:'great', weapon:'sword', shield:'none', body:'#3a2a52', trim:'#d8b45a', helmCol:'#d0d6da', plume:'#5a2a8a', horse:'#2a2a2a' } },
  { id:19, name:'Sipahi', regions:['Ankara','Konya'], ranged:M, trait:T_CHARGE, skin:{ helm:'spike', weapon:'lance', shield:'round', body:'#b02a2a', trim:'#e0c25a', helmCol:'#c8ccd0', horse:'#8a5a2a' } },
  { id:20, name:'Mamluks', regions:['Nile Delta','Cairo'], ranged:M, trait:T_HEAVY, skin:{ helm:'turban', weapon:'sabre', shield:'round', body:'#e6c86a', trim:'#3a6a3a', helmCol:'#f2efe6', horse:'#c8b08a' } },
  { id:21, name:'English Longbowmen', regions:['Powys','West Midlands'], ranged:R, trait:T_ACCURATE, skin:{ helm:'hood', weapon:'longbow', shield:'none', body:'#6a7a3a', trim:'#c42a26', helmCol:'#4a5a2a' } },
  { id:22, name:'Cretan Archers', regions:['Crete'], ranged:R, trait:T_ACCURATE, skin:{ helm:'bare', weapon:'bow', shield:'buckler', body:'#e8e0cc', trim:'#2a5aa0', helmCol:'#2a2a2a' } },
  { id:23, name:'Balearic Slingers', regions:['Balearic Islands','Valencia'], ranged:R, trait:T_PIERCE, skin:{ helm:'bare', weapon:'sling', shield:'none', body:'#d8c8a0', trim:'#a04a2a', helmCol:'#3a2a1a' } },
  { id:24, name:'Genoese Crossbowmen', regions:['Turin','Cuneo'], ranged:R, trait:T_PIERCE, skin:{ helm:'kettle', weapon:'crossbow', shield:'none', body:'#f0ece2', trim:'#c4202a', helmCol:'#a8b0b6' } },
  { id:25, name:'Hussite Handgunners', regions:['Central Bohemian','South Bohemian'], ranged:R, trait:T_VOLLEY, skin:{ helm:'kettle', weapon:'musket', shield:'none', body:'#4a4a52', trim:'#c42a26', helmCol:'#8a929a' } },
  { id:26, name:'Janissaries', regions:['Kırklareli','Bursa'], ranged:R, trait:T_VOLLEY, skin:{ helm:'tall', weapon:'musket', shield:'none', body:'#2a4a9a', trim:'#e0c25a', helmCol:'#f2efe6' } },
  { id:27, name:'Streltsy', regions:['Moscow','Kolomna'], ranged:R, trait:T_VOLLEY, skin:{ helm:'cap', weapon:'musket', shield:'none', body:'#b8262a', trim:'#e0c25a', helmCol:'#6a3a2a' } },
  { id:28, name:'Moroccan Black Guard', regions:['Fès','Marrakesh'], ranged:R, trait:T_VOLLEY, skin:{ helm:'turban', weapon:'musket', shield:'none', body:'#1e1e24', trim:'#c4202a', helmCol:'#e8e4da' } },
  { id:29, name:'Magyar Horse Archers', regions:['Bács-Kiskun','Southern Transdanubia'], ranged:R, trait:T_SKIRMISH, skin:{ helm:'spike', weapon:'bow', shield:'none', body:'#2f6b3e', trim:'#c4202a', helmCol:'#8a6a4a', horse:'#6b4a2a' } },
  { id:30, name:'Crimean Tatars', regions:['Crimea','Kherson'], ranged:R, trait:T_SKIRMISH, skin:{ helm:'fur', weapon:'bow', shield:'none', body:'#8a5a2a', trim:'#e0c25a', helmCol:'#5a3a1a', horse:'#c8b08a' } },
  { id:31, name:'Numidian Riders', regions:['Kef','Kasserine'], ranged:R, trait:T_SKIRMISH, skin:{ helm:'bare', weapon:'javelin', shield:'buckler', body:'#e6d8b0', trim:'#8a3a2a', helmCol:'#1a1a1a', horse:'#2a2a2a' } },
  { id:32, name:'Jinetes', regions:['Andalusia','Granada'], ranged:R, trait:T_SKIRMISH, skin:{ helm:'kettle', weapon:'javelin', shield:'targe', body:'#c8a04a', trim:'#2a6a3a', helmCol:'#a8b0b6', horse:'#8a5a2a' } },
  { id:33, name:'Immortals', regions:['Isfahan','Hamadan'], ranged:R, trait:T_ACCURATE, skin:{ helm:'turban', weapon:'bow', shield:'none', body:'#d8b04a', trim:'#3a3a8a', helmCol:'#f0ece2' } },
] as Omit<Elite,'hp'|'blow'|'arrow'>[]).map((E,i) => ({ ...E, trait: STATS[i][3], hp: STATS[i][0], blow: STATS[i][1], arrow: STATS[i][2] }));

/* ---------- stats ---------- */
export const ELITE_TRAIN_TICKS = 30*GAME_SPEED*10;                 // 30 s on the clock to train a villager into one
export const ELITE_WAGE = 0.5;                                     // its wage, gold a second (since v131: a professional; a levy soldier 0.2), 40% less when Loyal
export const LOYAL_WAGE = 0.6;
export const eliteOf = (h: Human) => h.elite ? ELITES[h.elite] : undefined;
export const hasTrait = (h: Human, t: number) => !!h.elite && ELITES[h.elite]?.trait===t;
export const isMounted = (e: number) => !!ELITES[e]?.skin.horse;

/* ---------- the key provinces ---------- */
let resolved: number[][] = [], resolvedFor: Int32Array | null=null;
/** The province ids of elite e on the map played (empty if any of its provinces is not on this map: it can't be had here). */
export function regionsOf(e: number){
  if (resolvedFor!==RG.tiles){
    resolvedFor=RG.tiles;
    const byName=new Map<string, number>(); for (let r=1;r<RG.n;r++) if (RG.land[r] && RG.names[r]){ byName.set(RG.names[r],r); const aka=W.map===TUT_MAP ? TUT_KEYS[RG.names[r]] : undefined; if (aka) byName.set(aka,r); }   // (on the tutorial's map two of its regions stand in for the Hoplites')
    resolved=ELITES.map(E => { const ids=E.regions.map(n => byName.get(n) ?? 0); return ids.length && ids.every(r => r>0) ? ids : []; });
  }
  return resolved[e] ?? [];
}
/** Does kingdom o control every key province of elite e (owns it, nobody occupying it)? */
export function unlocked(o: number, e: number){
  const regs=regionsOf(e); if (!regs.length) return false;
  for (const r of regs) if (W.rOwner[r]!==o || W.rOcc[r]) return false;
  return true;
}
/** The elites kingdom o may train now. */
export function unlockedOf(o: number){ const out: number[]=[]; for (let e=1;e<ELITES.length;e++) if (unlocked(o,e)) out.push(e); return out; }
/** The elite (if any) whose key provinces region r is among. */
export function eliteOfRegion(r: number){ for (let e=1;e<ELITES.length;e++) if (regionsOf(e).includes(r)) return e; return 0; }
