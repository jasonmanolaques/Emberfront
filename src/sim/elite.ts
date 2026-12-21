/* ---------- elite units: unlocked by holding key provinces ----------
   Each elite is tied to the provinces it comes from (two, or one for an island). A kingdom that controls every one of them (owns it,
   nobody occupying it) may build that elite's barracks: one module, 5 places, at twice the cost of a barracks (or of an archer barracks,
   for a ranged elite). It joins any barracks beside it into one army, its men standing in the lines by their kind (melee in front,
   ranged at the back). A villager takes 20 seconds (on the clock; 30 before v193) to train there. If the provinces are lost, the barracks already
   standing go on training (since v140): new ones cannot be built until they are held again. Elites wear no armour from the blacksmith (they are stronger than heavy armour as they are), and each has a
   trait of its own, worked in the battle (sim/war.ts). Any kingdom may have as many kinds as it holds the provinces for. The 1v1 and 2v2
   maps (since v174) have their own: the elites of that land, old and new, with key provinces of their own there (MAP_KEYS). */
import { GAME_SPEED } from '../core/constants';
import { W, type Human } from './state';
import { RG } from './regions';
import { TUT_MAP, TUT_KEYS } from './tutmap';

import { PERKS, type Perk } from './perks';
/** Each elite's trait (since v181 its own: sim/perks.ts), by elite id: its name, and what it does in a line. */
export const TRAIT_NAMES = PERKS.map(p => p.name);
export const TRAIT_INFO = PERKS.map(p => p.info);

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
  perk: Perk;                                 // its trait (sim/perks.ts; `trait` is its index there, its own id since v181)
}
/** Each elite's hit points, melee blow and missile damage (since v131), by id; the fourth column, its v131 trait, is history (since v181 each
    has its own: sim/perks.ts). Since v181 the stats are set against the trait, measured in battle: a professional beats the best levy (tier III)
    man for man, and the less its trait does in an ordinary battle the stronger its base (a plain trait, a strong body; a trait that wins
    battles, a leaner one); the pikes are lighter for their reach. */
const T_SHIELD = 1, T_PIKE = 2, T_CHARGE = 3, T_HEAVY = 4, T_PIERCE = 5, T_FAST = 6, T_FURY = 7, T_VOLLEY = 8, T_ACCURATE = 9, T_SKIRMISH = 10, T_ALLROUND = 11, T_LOYAL = 12;
const STATS: [number, number, number, number][] = [
  [0,0,0,0],
  [200,20,0,T_HEAVY], [175,17,0,T_PIKE], [195,22,0,T_SHIELD], [185,23,0,T_CHARGE], [205,21,0,T_HEAVY],          // Hoplites, Phalangites, Legionaries, Hussars, Teutonic Knights
  [170,16,0,T_PIKE], [180,25,0,T_PIERCE], [150,18,0,T_PIKE], [175,23,0,T_FAST], [185,25,0,T_CHARGE],            // Swiss, Landsknechts, Tercios, Almogavars, Highlanders
  [210,21,0,T_PIERCE], [200,23,0,T_FURY], [155,28,0,T_FURY], [180,23,0,T_SKIRMISH], [185,22,0,T_FAST],          // Gallowglass, Huscarls, Berserkers, Caroleans, Hakkapeliitta
  [190,26,0,T_FAST], [210,21,0,T_CHARGE], [195,24,0,T_HEAVY], [220,22,0,T_CHARGE], [210,20,0,T_HEAVY],          // Cossacks, Norman Knights, Condottieri, Sipahi, Mamluks
  [110,11,21,T_ACCURATE], [130,11,19,T_ACCURATE], [100,9,24,T_VOLLEY], [120,12,22,T_PIERCE], [110,12,23,T_PIERCE], // Longbowmen, Cretans, Balearics, Genoese, Hussites
  [135,18,21,T_ALLROUND], [120,17,22,T_VOLLEY], [130,12,23,T_LOYAL], [120,11,23,T_FAST], [120,13,24,T_FAST],    // Janissaries, Streltsy, Black Guard, Magyars, Tatars
  [130,12,23,T_FAST], [140,17,20,T_ALLROUND], [135,9,20,T_LOYAL],                                               // Numidians, Jinetes, Immortals
  // the small maps' own (since v174): Britain
  [120,12,24,T_SKIRMISH], [200,25,0,T_FAST], [165,16,0,T_PIKE], [195,22,0,T_CHARGE], [125,15,17,T_VOLLEY],     // Kerns, Reivers, Schiltron, Ironsides, Redcoats
  // France
  [195,22,0,T_CHARGE], [125,16,20,T_PIERCE], [175,27,0,T_FURY], [210,21,0,T_HEAVY], [120,13,24,T_SKIRMISH], [140,18,19,T_ALLROUND],   // Gendarmes, Musketeers, Gauls, Templars, Camisards, Old Guard
  // the Balkans
  [195,22,0,T_LOYAL], [210,20,0,T_HEAVY], [185,21,0,T_CHARGE], [120,13,22,T_SKIRMISH], [190,24,0,T_FAST], [130,17,21,T_ALLROUND],   // Varangians, Cataphracts, Thessalians, Peltasts, Stradioti, Evzones
  [205,22,0,T_CHARGE], [195,25,0,T_FAST], [125,16,20,T_SKIRMISH], [125,12,22,T_ACCURATE], [185,27,0,T_FURY], [175,25,0,T_FURY],      // Serbian Knights, Hajduks, Uskoks, Grenzers, Montenegrins, Delis
  // Italy and North Africa
  [125,14,23,T_FAST], [200,25,0,T_FAST], [125,11,21,T_LOYAL], [135,18,21,T_ALLROUND], [210,21,0,T_HEAVY],                          // Bersaglieri, Samnites, Saracens, Redshirts, Sacred Band
  [175,28,0,T_FURY], [125,15,22,T_SKIRMISH], [190,26,0,T_FAST], [210,21,0,T_SHIELD],                                              // Corsairs, Zouaves, Tuareg, Lombard League
  // Japan
  [195,22,0,T_HEAVY], [195,22,0,T_CHARGE], [115,10,17,T_VOLLEY], [120,10,22,T_ACCURATE], [150,20,0,T_PIKE], [170,29,0,T_FAST],     // Hatamoto, Takeda, Oda, Saika, Sōhei, Shinobi
  [195,23,0,T_FURY], [180,24,0,T_CHARGE], [130,13,21,T_SKIRMISH], [175,27,0,T_FAST], [115,12,22,T_PIERCE], [120,12,24,T_SKIRMISH], // Ikkō-ikki, Satsuma, Date, Wakō, Ainu, Murakami
  [115,12,24,T_LOYAL], [120,12,21,T_PIERCE], [205,24,0,T_LOYAL], [135,12,20,T_ACCURATE], [190,23,0,T_PIERCE], [145,15,0,T_PIKE],   // Byakkotai, Kiheitai, Chōsokabe, Kamakura, Uesugi, Yari Ashigaru
  [205,24,0,T_FAST],                                                                                             // Nanbu
  // Russia (since v176)
  [210,23,0,T_SHIELD], [180,28,0,T_FURY], [120,11,23,T_ACCURATE], [140,18,22,T_ALLROUND], [170,23,0,T_CHARGE], [120,12,24,T_SKIRMISH],  // Khanty, Yukaghirs, Pomors, Transbaikal, Nanai, Itelmens
  [110,10,23,T_VOLLEY], [185,25,0,T_PIERCE], [190,26,0,T_FAST], [205,24,0,T_LOYAL], [205,21,0,T_HEAVY], [125,12,22,T_FAST],           // Evens, Yermak, Siberian Tatars, Nenets, Kirghiz, Oirats
  [115,11,24,T_PIERCE], [205,24,0,T_CHARGE], [165,16,0,T_PIKE], [190,24,0,T_FAST], [130,12,23,T_LOYAL], [210,21,0,T_HEAVY],          // Evenks, Buryats, Sakha, Daurs, Albazin, Jurchens
  [120,13,24,T_SKIRMISH], [200,22,0,T_SHIELD], [170,28,0,T_FURY],                                                                     // Promyshlenniki, Koryaks, Chukchi
  // European Russia's own (since v178), in place of the old roster's from lands that are waste there
  [200,22,0,T_SHIELD], [180,28,0,T_FURY], [185,25,0,T_FAST], [120,12,22,T_SKIRMISH], [190,23,0,T_CHARGE], [125,12,22,T_ACCURATE],   // Druzhina, Ushkuiniki, Don, Bashkirs, Kalmyks, Dagestanis
  [210,21,0,T_HEAVY],                                                                                                                 // Circassians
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
  // the small maps' own (since v174): no key provinces on Europe; theirs are in MAP_KEYS below
  { id:34, name:'Irish Kerns', regions:[], ranged:R, trait:0, skin:{ helm:'bare', weapon:'javelin', shield:'none', body:'#d8b04a', trim:'#4a6a3a', helmCol:'#2a2a2a' } },
  { id:35, name:'Border Reivers', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'lance', shield:'none', body:'#6a5a3a', trim:'#3a3a3a', helmCol:'#9aa2a8', horse:'#5a4030' } },
  { id:36, name:'Schiltron Spearmen', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'pike', shield:'none', body:'#3a4a8a', trim:'#f0ece2', helmCol:'#8a929a' } },
  { id:37, name:'Ironsides', regions:[], ranged:M, trait:0, skin:{ helm:'morion', weapon:'sword', shield:'none', body:'#c8a46a', trim:'#d8782a', helmCol:'#3a3e44', horse:'#3a2a20' } },
  { id:38, name:'Redcoats', regions:[], ranged:R, trait:0, skin:{ helm:'tall', weapon:'musket', shield:'none', body:'#c4202a', trim:'#f0ece2', helmCol:'#1c1c22' } },
  { id:39, name:'Gendarmes', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'lance', shield:'none', body:'#2a4a9a', trim:'#e0c040', helmCol:'#d0d6da', plume:'#f0ece2', horse:'#e2dccc' } },
  { id:40, name:'Musketeers', regions:[], ranged:R, trait:0, skin:{ helm:'feather', weapon:'musket', shield:'none', body:'#2a5aa8', trim:'#f0ece2', helmCol:'#1c1c22', plume:'#f0ece2' } },
  { id:41, name:'Gallic Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'bare', weapon:'sword', shield:'scutum', body:'#3a7a3a', trim:'#c8a040', helmCol:'#e0c070' } },
  { id:42, name:'Knights Templar', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'sword', shield:'kite', body:'#f0ece2', trim:'#c4202a', helmCol:'#b9c0c6', horse:'#ece8de' } },
  { id:43, name:'Camisards', regions:[], ranged:R, trait:0, skin:{ helm:'bonnet', weapon:'musket', shield:'none', body:'#f0ece2', trim:'#6a4a2a', helmCol:'#3a3a44' } },
  { id:44, name:'Old Guard', regions:[], ranged:R, trait:0, skin:{ helm:'tall', weapon:'musket', shield:'none', body:'#2a3a7a', trim:'#f0ece2', helmCol:'#1c1c22' } },
  { id:45, name:'Varangian Guard', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'axe', shield:'round', body:'#b8262a', trim:'#d8b04a', helmCol:'#c8ccd0' } },
  { id:46, name:'Cataphracts', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'lance', shield:'none', body:'#8f979e', trim:'#5a2a8a', helmCol:'#c8ccd0', horse:'#6a5a4a' } },
  { id:47, name:'Thessalian Cavalry', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'lance', shield:'none', body:'#e8e0cc', trim:'#5d3f8a', helmCol:'#c9a24a', horse:'#8a5a2a' } },
  { id:48, name:'Thracian Peltasts', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'javelin', shield:'buckler', body:'#a8382a', trim:'#e8e0cc', helmCol:'#c87a3a' } },
  { id:49, name:'Stradioti', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'lance', shield:'round', body:'#d8c8a0', trim:'#b8262a', helmCol:'#2a2a2a', horse:'#5a4030' } },
  { id:50, name:'Evzones', regions:[], ranged:R, trait:0, skin:{ helm:'cap', weapon:'musket', shield:'none', body:'#f2f0ea', trim:'#2a3a6a', helmCol:'#b8262a' } },
  { id:51, name:'Serbian Knights', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'lance', shield:'kite', body:'#b8262a', trim:'#f0ece2', helmCol:'#c8ccd0', horse:'#e2dccc' } },
  { id:52, name:'Hajduks', regions:[], ranged:M, trait:0, skin:{ helm:'fur', weapon:'sabre', shield:'none', body:'#5a3a2a', trim:'#b8262a', helmCol:'#2a2a2a' } },
  { id:53, name:'Uskoks', regions:[], ranged:R, trait:0, skin:{ helm:'cap', weapon:'musket', shield:'none', body:'#8a2a2a', trim:'#2a2a2a', helmCol:'#c4202a' } },
  { id:54, name:'Grenzers', regions:[], ranged:R, trait:0, skin:{ helm:'tall', weapon:'musket', shield:'none', body:'#6a4a2a', trim:'#c42a26', helmCol:'#1c1c22' } },
  { id:55, name:'Montenegrin Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'sabre', shield:'none', body:'#f0ece2', trim:'#b8262a', helmCol:'#1c1c22' } },
  { id:56, name:'Delis', regions:[], ranged:M, trait:0, skin:{ helm:'fur', weapon:'lance', shield:'round', body:'#8a5a2a', trim:'#d8b04a', helmCol:'#d9a04a', horse:'#2a2a2a' } },
  { id:57, name:'Bersaglieri', regions:[], ranged:R, trait:0, skin:{ helm:'feather', weapon:'musket', shield:'none', body:'#2a3a5a', trim:'#c4202a', helmCol:'#1c1c22', plume:'#2a4a2a' } },
  { id:58, name:'Samnite Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'galea', weapon:'spear', shield:'scutum', body:'#e8e0cc', trim:'#c9a24a', helmCol:'#c9a24a', plume:'#f0ece2' } },
  { id:59, name:'Saracens of Lucera', regions:[], ranged:R, trait:0, skin:{ helm:'turban', weapon:'bow', shield:'none', body:'#3a6a3a', trim:'#c8a040', helmCol:'#f2efe6' } },
  { id:60, name:'Redshirts', regions:[], ranged:R, trait:0, skin:{ helm:'cap', weapon:'musket', shield:'none', body:'#c4202a', trim:'#2a2a44', helmCol:'#2a2a44' } },
  { id:61, name:'Carthaginian Sacred Band', regions:[], ranged:M, trait:0, skin:{ helm:'corinth', weapon:'spear', shield:'hoplon', body:'#f0ece2', trim:'#5a2a8a', helmCol:'#c9a24a', plume:'#5a2a8a' } },
  { id:62, name:'Barbary Corsairs', regions:[], ranged:M, trait:0, skin:{ helm:'turban', weapon:'sabre', shield:'none', body:'#b8262a', trim:'#e0c040', helmCol:'#f2efe6' } },
  { id:63, name:'Zouaves', regions:[], ranged:R, trait:0, skin:{ helm:'cap', weapon:'musket', shield:'none', body:'#2a3a7a', trim:'#c4202a', helmCol:'#c4202a' } },
  { id:64, name:'Tuareg Raiders', regions:[], ranged:M, trait:0, skin:{ helm:'turban', weapon:'sword', shield:'round', body:'#2a3a7a', trim:'#e8e0cc', helmCol:'#2a3060', horse:'#d8c8a0' } },
  { id:65, name:'Lombard League', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'spear', shield:'kite', body:'#f0ece2', trim:'#c4202a', helmCol:'#a8b0b6' } },
  { id:66, name:'Hatamoto Samurai', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'sabre', shield:'none', body:'#3a2a1e', trim:'#d8b04a', helmCol:'#2a2a2e', plume:'#d8b04a' } },
  { id:67, name:'Takeda Cavalry', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'lance', shield:'none', body:'#b8262a', trim:'#2a2a2a', helmCol:'#b8262a', plume:'#d8b04a', horse:'#5a3a22' } },
  { id:68, name:'Oda Arquebusiers', regions:[], ranged:R, trait:0, skin:{ helm:'kettle', weapon:'musket', shield:'none', body:'#3a3a44', trim:'#d8b04a', helmCol:'#2a2a2e' } },
  { id:69, name:'Saika Gunners', regions:[], ranged:R, trait:0, skin:{ helm:'kettle', weapon:'musket', shield:'none', body:'#5a4a3a', trim:'#e8e0cc', helmCol:'#b8984a' } },
  { id:70, name:'Sōhei', regions:[], ranged:M, trait:0, skin:{ helm:'hood', weapon:'pike', shield:'none', body:'#2a2a34', trim:'#d8b04a', helmCol:'#f0ece2' } },
  { id:71, name:'Iga Shinobi', regions:[], ranged:M, trait:0, skin:{ helm:'hood', weapon:'sword', shield:'none', body:'#1c1c2a', trim:'#2e2e40', helmCol:'#1c1c2a' } },
  { id:72, name:'Ikkō-ikki', regions:[], ranged:M, trait:0, skin:{ helm:'bare', weapon:'spear', shield:'none', body:'#8a7a5a', trim:'#f0ece2', helmCol:'#2a2a2a' } },
  { id:73, name:'Satsuma Samurai', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'sabre', shield:'none', body:'#1c1c22', trim:'#f0ece2', helmCol:'#1c1c22', plume:'#d8b04a' } },
  { id:74, name:'Date Horse Gunners', regions:[], ranged:R, trait:0, skin:{ helm:'great', weapon:'musket', shield:'none', body:'#1c1c22', trim:'#d8b04a', helmCol:'#1c1c22', plume:'#e0c040', horse:'#3a2a20' } },
  { id:75, name:'Wakō Pirates', regions:[], ranged:M, trait:0, skin:{ helm:'bare', weapon:'sabre', shield:'none', body:'#8a6a4a', trim:'#b8262a', helmCol:'#1c1c22' } },
  { id:76, name:'Ainu Hunters', regions:[], ranged:R, trait:0, skin:{ helm:'bare', weapon:'bow', shield:'none', body:'#3a3a6a', trim:'#e8e0cc', helmCol:'#2a2a2a' } },
  { id:77, name:'Murakami Pirates', regions:[], ranged:R, trait:0, skin:{ helm:'kettle', weapon:'bow', shield:'none', body:'#2a4a6a', trim:'#e8e0cc', helmCol:'#3a3a3a' } },
  { id:78, name:'Byakkotai', regions:[], ranged:R, trait:0, skin:{ helm:'bare', weapon:'musket', shield:'none', body:'#2a2a3a', trim:'#f0ece2', helmCol:'#2a2a2a' } },
  { id:79, name:'Kiheitai', regions:[], ranged:R, trait:0, skin:{ helm:'kettle', weapon:'musket', shield:'none', body:'#2a2a2a', trim:'#c4202a', helmCol:'#1c1c22' } },
  { id:80, name:'Ichiryō Gusoku', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'spear', shield:'none', body:'#6a5a3a', trim:'#2a4a2a', helmCol:'#b8984a' } },
  { id:81, name:'Kamakura Horse Archers', regions:[], ranged:R, trait:0, skin:{ helm:'great', weapon:'bow', shield:'none', body:'#2a4a8a', trim:'#c4202a', helmCol:'#3a3a3a', plume:'#d8b04a', horse:'#8a5a2a' } },
  { id:82, name:'Uesugi Samurai', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'sabre', shield:'none', body:'#1c2a40', trim:'#6aa0d8', helmCol:'#1c2a40', plume:'#d8b04a' } },
  { id:83, name:'Yari Ashigaru', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'pike', shield:'none', body:'#2a3a5a', trim:'#e8e0cc', helmCol:'#2a2a2e' } },
  { id:84, name:'Nanbu Horsemen', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'lance', shield:'none', body:'#5a3a6a', trim:'#e8e0cc', helmCol:'#3a3a3a', plume:'#e6eaee', horse:'#2a2a2a' } },
  // Russia's own (since v176): all beyond the Urals, where the old roster has but one, from West Siberia to Kamchatka
  { id:85, name:'Khanty Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'sword', shield:'round', body:'#8f979e', trim:'#3a5a3a', helmCol:'#c8ccd0' } },
  { id:86, name:'Yukaghir Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'fur', weapon:'axe', shield:'round', body:'#5a3a2a', trim:'#c4202a', helmCol:'#8a6a4a' } },
  { id:87, name:'Pomor Hunters', regions:[], ranged:R, trait:0, skin:{ helm:'hood', weapon:'musket', shield:'none', body:'#5a6a7a', trim:'#e8e0cc', helmCol:'#3a3a44' } },
  { id:88, name:'Transbaikal Cossacks', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'musket', shield:'none', body:'#2a4a3a', trim:'#e0c040', helmCol:'#1c1c22' } },
  { id:89, name:'Nanai Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'bare', weapon:'spear', shield:'none', body:'#c8c0a8', trim:'#2a3a5a', helmCol:'#1c1c22' } },
  { id:90, name:'Itelmen Archers', regions:[], ranged:R, trait:0, skin:{ helm:'hood', weapon:'bow', shield:'none', body:'#a8845a', trim:'#c4202a', helmCol:'#5a3a22' } },
  { id:91, name:'Even Archers', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'bow', shield:'none', body:'#6a4a3a', trim:'#3a6a8a', helmCol:'#d8ccb0' } },
  { id:92, name:"Yermak's Cossacks", regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'axe', shield:'none', body:'#8a2a2a', trim:'#8f979e', helmCol:'#c8ccd0' } },
  { id:93, name:'Siberian Tatars', regions:[], ranged:M, trait:0, skin:{ helm:'fur', weapon:'sabre', shield:'none', body:'#6a4a8a', trim:'#e0c040', helmCol:'#5a3a1a', horse:'#5a4030' } },
  { id:94, name:'Nenets Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'hood', weapon:'axe', shield:'none', body:'#e8dcc0', trim:'#c4202a', helmCol:'#e8dcc0' } },
  { id:95, name:'Yenisei Kirghiz', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'lance', shield:'none', body:'#8f979e', trim:'#b8262a', helmCol:'#c8ccd0', plume:'#b8262a', horse:'#2a2a2a' } },
  { id:96, name:'Oirat Horse Archers', regions:[], ranged:R, trait:0, skin:{ helm:'cap', weapon:'bow', shield:'none', body:'#b8262a', trim:'#e0c040', helmCol:'#3a2a1a', horse:'#8a5a2a' } },
  { id:97, name:'Evenk Hunters', regions:[], ranged:R, trait:0, skin:{ helm:'hood', weapon:'bow', shield:'none', body:'#a8845a', trim:'#3a6a8a', helmCol:'#6a4a2a' } },
  { id:98, name:'Buryat Riders', regions:[], ranged:M, trait:0, skin:{ helm:'fur', weapon:'lance', shield:'none', body:'#2a4a8a', trim:'#e0c040', helmCol:'#5a3a1a', horse:'#6b4a2a' } },
  { id:99, name:'Sakha Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'kettle', weapon:'pike', shield:'none', body:'#6a6a72', trim:'#e8e0cc', helmCol:'#8a929a' } },
  { id:100, name:'Daur Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'sabre', shield:'none', body:'#3a5a8a', trim:'#e8e0cc', helmCol:'#2a2a2a' } },
  { id:101, name:'Albazin Defenders', regions:[], ranged:R, trait:0, skin:{ helm:'kettle', weapon:'musket', shield:'none', body:'#6a2a2a', trim:'#d8b04a', helmCol:'#8a929a' } },
  { id:102, name:'Jurchen Cavalry', regions:[], ranged:M, trait:0, skin:{ helm:'great', weapon:'lance', shield:'none', body:'#4a4a52', trim:'#c4202a', helmCol:'#3a3a40', plume:'#c4202a', horse:'#3a3a3a' } },
  { id:103, name:'Promyshlenniki', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'musket', shield:'none', body:'#6a5a3a', trim:'#c8b08a', helmCol:'#5a3a1a' } },
  { id:104, name:'Koryak Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'hood', weapon:'spear', shield:'targe', body:'#e0d8c0', trim:'#7a6a4a', helmCol:'#6a5a3a' } },
  { id:105, name:'Chukchi Warriors', regions:[], ranged:M, trait:0, skin:{ helm:'hood', weapon:'spear', shield:'none', body:'#a8946a', trim:'#5a3a2a', helmCol:'#e8dcc0' } },
  // European Russia's own (since v178): where the old roster's men came from lands that are waste on the Russia map
  { id:106, name:'Druzhina', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'sword', shield:'kite', body:'#8f979e', trim:'#b8262a', helmCol:'#c8ccd0', cape:'#b8262a' } },
  { id:107, name:'Ushkuiniki', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'axe', shield:'round', body:'#4a5a6a', trim:'#3a6a8a', helmCol:'#6a4a2a' } },
  { id:108, name:'Don Cossacks', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'lance', shield:'none', body:'#2a3a6a', trim:'#c4202a', helmCol:'#1c1c22', horse:'#6b4a2a' } },
  { id:109, name:'Bashkir Archers', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'bow', shield:'none', body:'#2a5a3a', trim:'#e0c040', helmCol:'#5a3a1a', horse:'#c8b08a' } },
  { id:110, name:'Kalmyk Horsemen', regions:[], ranged:M, trait:0, skin:{ helm:'cap', weapon:'sabre', shield:'none', body:'#c8902a', trim:'#c4202a', helmCol:'#e0c040', horse:'#8a5a2a' } },
  { id:111, name:'Dagestani Riflemen', regions:[], ranged:R, trait:0, skin:{ helm:'fur', weapon:'musket', shield:'none', body:'#2e2e34', trim:'#c8ccd0', helmCol:'#6a6a6a' } },
  { id:112, name:'Circassian Horsemen', regions:[], ranged:M, trait:0, skin:{ helm:'spike', weapon:'sabre', shield:'none', body:'#8f979e', trim:'#3a3a3a', helmCol:'#c8ccd0', horse:'#e2dccc' } },
] as Omit<Elite,'hp'|'blow'|'arrow'|'perk'>[]).map((E,i) => ({ ...E, trait: i, perk: PERKS[i], hp: STATS[i][0], blow: STATS[i][1], arrow: STATS[i][2] }));

/* ---------- stats ---------- */
export const ELITE_TRAIN_TICKS = 20*GAME_SPEED*10;                 // 20 s on the clock to train a villager into one (30 s before v193)
export const ELITE_WAGE = 0.35;                                    // its wage, gold a second (since v131: a professional; a levy soldier 0.2; 0.5 before v193), by its trait (Perk.wage...)
export const eliteOf = (h: Human) => h.elite ? ELITES[h.elite] : undefined;
/** h's trait, if a professional. */
export const perkOf = (h: Human): Perk | undefined => h.elite ? PERKS[h.elite] : undefined;
/** Does h carry a pike (a professional's, since v181 the weapon's: he stands behind the front row and strikes over it)? */
export const isPike = (h: Human) => !!h.elite && ELITES[h.elite]?.skin.weapon==='pike';
export const isMounted = (e: number) => !!ELITES[e]?.skin.horse;

/* ---------- the key provinces ---------- */
/** The 1v1 and 2v2 maps' professionals (since v174): on each, the elites of that land, by name, with their key provinces there (two, or
    one for an island or a great city). An elite may serve on several maps, from other provinces on each (the Norman Knights hold
    Normandy in France, Kent and Essex in Britain, Palermo and Messina in Italy); on these maps only the elites listed here are had. */
export const MAP_KEYS: Record<string, Record<string, string[]>> = {
  // Russia (Grand Ducat's second map, since v175): as many as Europe, 33 (since v176), spread as its regions are, and every one of them
  // a people of the land it holds (since v178): none from the lands that are grey waste there (Finland, Ukraine, the Caucasus beyond the
  // border, Persia, Egypt...). Five of the old roster whose homes are in Russia's own provinces, and 28 of its own
  russia: {
    'Streltsy':['Moscow','Vladimir'], 'Varangian Guard':['Veliky Novgorod','Pskov'], 'Teutonic Knights':['Kaliningrad'],
    'Crimean Tatars':['Sevastopol','Yeysk'], 'Ainu Hunters':['Yuzhno-Sakhalinsk','Poronaysk'],
    'Druzhina':['Saint Petersburg','Tikhvin'], 'Ushkuiniki':['Petrozavodsk','Segezha'], 'Don Cossacks':['Rostov-on-Don','Volgodonsk'],
    'Bashkir Archers':['Ufa','Sterlitamak'], 'Kalmyk Horsemen':['Astrakhan','Elista'], 'Dagestani Riflemen':['Makhachkala'],
    'Circassian Horsemen':['Vladikavkaz','Nalchik'],
    'Khanty Warriors':['Surgut','Khanty-Mansiysk'], 'Nenets Warriors':['Salekhard','Labytnangi'], 'Pomor Hunters':['Lower Taz','Krasnoselkup'],
    "Yermak's Cossacks":['Tobolsk','Tyumen'], 'Siberian Tatars':['Omsk','Tara'], 'Oirat Horse Archers':['Gorno-Altaysk','Biysk'],
    'Yenisei Kirghiz':['Abakan','Kyzyl'], 'Evenk Hunters':['Tura','Nidym'], 'Buryat Riders':['Ulan-Ude','Gusinoozyorsk'],
    'Transbaikal Cossacks':['Chita','Nerchinsk'], 'Sakha Warriors':['Yakutsk','Pokrovsk'], 'Even Archers':['Verkhoyansk','Batagay'],
    'Albazin Defenders':['Skovorodino','Tynda'], 'Daur Warriors':['Blagoveshchensk','Svobodny'], 'Nanai Warriors':['Khabarovsk','Amursk'],
    'Jurchen Cavalry':['Vladivostok','Spassk-Dalny'], 'Promyshlenniki':['Okhotsk','Arka'], 'Yukaghir Warriors':['Srednekolymsk','Yukagir Plateau'],
    'Koryak Warriors':['Palana','Utkholok'], 'Itelmen Archers':['Petropavlovsk-Kamchatsky','Southern Kamchatka'], 'Chukchi Warriors':['Anadyr','Beringovsky'],
  },
  britain: {
    'Highlanders':['Inverness','Lochaber'], 'Schiltron Spearmen':['Lothian','Perthshire'], 'Gallowglass':['Tyrone','Donegal'],
    'Irish Kerns':['Kerry','Cork'], 'Border Reivers':['Northumbria','Cumbria'], 'Huscarls':['York','Lincolnshire'],
    'English Longbowmen':['Welsh Marches','Gwynedd'], 'Ironsides':['Cambridgeshire','Norfolk'], 'Norman Knights':['Kent','Essex'],
    'Redcoats':['London','Wiltshire'],
  },
  france: {
    'Norman Knights':['Upper Normandy','Lower Normandy'], 'Old Guard':['Île-de-France','Beauce'], 'Knights Templar':['Champagne','Troyes'],
    'Landsknechts':['Alsace','Lorraine'], 'Swiss Pikemen':['Franche-Comté','Savoy'], 'Gendarmes':['Orléanais','Touraine'],
    'Gallic Warriors':['Auvergne','Bourbonnais'], 'Camisards':['Cévennes','Vivarais'], 'Genoese Crossbowmen':['Provence','Haute-Provence'],
    'Almogavars':['Roussillon','Languedoc'], 'Musketeers':['Béarn','Landes'],
  },
  balkan: {
    'Hoplites':['Laconia','Arcadia'], 'Evzones':['Aetolia','Achaea'], 'Thessalian Cavalry':['Larissa','Trikala'],
    'Phalangites':['West Macedonia','Bitola'], 'Cataphracts':['Thessaloniki','Chalkidiki'], 'Cretan Archers':['Crete'],
    'Varangian Guard':['Istanbul'], 'Janissaries':['Edirne','Kırklareli'], 'Thracian Peltasts':['Kardzhali','Haskovo'],
    'Sipahi':['Plovdiv','Pazardzhik'], 'Crimean Tatars':['Dobrich','Silistra'], 'Hajduks':['Veliko Tarnovo','Lovech'],
    'Stradioti':['Gjirokastër','Epirus'], 'Montenegrin Warriors':['Podgorica','Nikšić'], 'Serbian Knights':['Raška','Rasina'],
    'Delis':['Sarajevo','Vlasenica'], 'Uskoks':['Lika-Senj','Primorje-Gorski'], 'Grenzers':['Osijek-Baranja','Požega-Slavonia'],
    'Magyar Horse Archers':['West Bačka','South Bačka'],
  },
  italy: {
    'Landsknechts':['South Tyrol','Trentino'], 'Stradioti':['Venice','Friuli'], 'Lombard League':['Milan','Brescia'],
    'Bersaglieri':['Turin','Cuneo'], 'Genoese Crossbowmen':['Genoa','Alessandria'], 'Condottieri':['Florence','Siena'],
    'Roman Legionaries':['Rome','Viterbo'], 'Samnite Warriors':['Molise','Abruzzo'], 'Saracens of Lucera':['Foggia','Bari'],
    'Redshirts':['Naples','Salerno'], 'Almogavars':['Sassari','Nuoro'], 'Norman Knights':['Palermo','Messina'],
    'Hoplites':['Catania','Agrigento'], 'Carthaginian Sacred Band':['Tunis','Bizerte'], 'Numidian Riders':['Le Kef','Kasserine'],
    'Barbary Corsairs':['Algiers','Béjaïa'], 'Zouaves':['Bouïra','Sétif'], 'Tuareg Raiders':['Ouargla','El Oued'],
  },
  japan: {
    'Ainu Hunters':['Hidaka','Tokachi'], 'Nanbu Horsemen':['Morioka','Hachinohe'], 'Date Horse Gunners':['Sendai','Ishinomaki'],
    'Byakkotai':['Aizu','Fukushima'], 'Uesugi Samurai':['Niigata','Jōetsu'], 'Hatamoto Samurai':['Tokyo','Saitama'],
    'Takeda Cavalry':['Kai','Nagano'], 'Kamakura Horse Archers':['Izu','Shizuoka'], 'Ikkō-ikki':['Kaga','Toyama'],
    'Oda Arquebusiers':['Nagoya','Gifu'], 'Iga Shinobi':['Ise','Ōmi'], 'Sōhei':['Kyoto','Echizen'], 'Saika Gunners':['Kii','Osaka'],
    'Kiheitai':['Nagato','Hiroshima'], 'Murakami Pirates':['Iyo','Fukuyama'], 'Ichiryō Gusoku':['Tosa','Shimanto'],
    'Yari Ashigaru':['Fukuoka','Bungo'], 'Wakō Pirates':['Nagasaki','Saga'], 'Satsuma Samurai':['Satsuma','Miyazaki'],
  },
};
/** Elite e's key provinces by name on map m: its own on Europe (and elsewhere), the map's in MAP_KEYS on a 1v1 or 2v2 map. */
export const keysOn = (m: string, e: number) => MAP_KEYS[m] ? MAP_KEYS[m][ELITES[e].name] ?? [] : ELITES[e].regions;
let resolved: number[][] = [], resolvedFor: Int32Array | null=null;
/** The province ids of elite e on the map played (empty if any of its provinces is not on this map: it can't be had here). */
export function regionsOf(e: number){
  if (resolvedFor!==RG.tiles){
    resolvedFor=RG.tiles;
    const byName=new Map<string, number>(); for (let r=1;r<RG.n;r++) if (RG.land[r] && RG.names[r]){ byName.set(RG.names[r],r); const aka=W.map===TUT_MAP ? TUT_KEYS[RG.names[r]] : undefined; if (aka) byName.set(aka,r); }   // (on the tutorial's map two of its regions stand in for the Hoplites')
    resolved=ELITES.map((_,e) => { const ids=keysOn(W.map,e).map(n => byName.get(n) ?? 0); return ids.length && ids.every(r => r>0) ? ids : []; });
  }
  return resolved[e] ?? [];
}
/** Does kingdom o control every key province of elite e (owns it, nobody occupying it)? */
export function unlocked(o: number, e: number){
  const regs=regionsOf(e); if (!regs.length) return false;
  for (let $i=0, $L=regs; $i<$L.length; $i++) { const r=$L[$i]; if (W.rOwner[r]!==o || W.rOcc[r]) return false; }
  return true;
}
/** The elites kingdom o may train now. */
export function unlockedOf(o: number){ const out: number[]=[]; for (let e=1;e<ELITES.length;e++) if (unlocked(o,e)) out.push(e); return out; }
/** The elite (if any) whose key provinces region r is among. */
export function eliteOfRegion(r: number){ for (let e=1;e<ELITES.length;e++) if (regionsOf(e).includes(r)) return e; return 0; }
