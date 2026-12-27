/* ---------- cultures: the look a kingdom builds in (since v119; the table was render/capitals.ts's before) ----------
   A culture is purely what a kingdom looks like: its capital (render/capitals.ts, or the Western keep) and its houses (render/houses.ts).
   Every flag has one it builds in by default (CULTURE); a player may choose another on the title screen (STYLE_LIST), and online it is
   sent to everyone with the match's start, so every browser draws a kingdom the same way. Nothing in the game depends on it. */

/** Which tradition each country builds in by default (west: the Western keep, for any flag not listed). */
export const CULTURE: Record<string, string> = {
  // the kingdoms of the past and of legend (since v118)
  BYZ:'byzantine', HRE:'central', VEN:'med', GEN:'med', CAS:'med', ARA:'med', TEU:'hansa', HOS:'crusader', MGL:'steppe', OTT:'ottoman', FRA:'gothic', ENG:'gothic',
  SCO:'celtic', BUR:'gothic', KAL:'nordic', PRU:'central', PLC:'central', JER:'crusader', WES:'nordic', ROM:'roman', MAC:'greek', QIN:'chinese', USR:'kremlin',
  YUG:'orthodox', AUH:'central',
  ASH:'elven', DRG:'infernal', FRS:'frost', SUN:'babylon', NIG:'elven', IRN:'dwarven', EMB:'infernal', TID:'colonial', STG:'sylvan', RAV:'nordic',
  GRF:'west', SRP:'arab', STM:'nordic', ROS:'west', OBS:'infernal', WLF:'frost', AMB:'mushroom', SKY:'celestial', BLD:'zimbabwe', CRY:'crystal', THR:'sylvan',
  GLD:'tibetan', VOI:'crystal', LIO:'gothic', SAL:'maghreb',
  POR:'med', NAV:'med', LEO:'med', BOH:'central', HUN:'central', LIT:'hansa', KRU:'orthodox', PAP:'med', FLO:'med', MIL:'med',   // (the v197 realms)
  PIS:'med', RAG:'med', BAV:'central', SAX:'central', HNV:'hansa', BRI:'celtic', FLA:'hansa', IRL:'celtic', MAN:'celtic', NTH:'nordic',
  ISL:'celtic', SWE:'nordic', TIM:'persian', SAF:'persian', CHO:'candi', SIA:'siam', RYU:'japanese', TOK:'japanese', INC:'inca', ETH:'gondar',
  CAR:'maghreb', SPA:'greek', ATH:'greek', ACH:'persian', EGY:'egypt', ARM:'orthodox', WAL:'orthodox', MOL:'orthodox', ALM:'maghreb', NAS:'maghreb',
  MAM:'arab', HAW:'colonial', BER:'central', LOR:'gothic', DAC:'west', GAU:'celtic', SAS:'persian', ASY:'ziggurat', MNG:'chinese', AST:'med',
  KRK:'nordic', PHX:'infernal', HYD:'sylvan', UNI:'elven', BEA:'nordic', TSK:'steppe', SWN:'elven', FOX:'sylvan', SCR:'egypt', SCP:'arab',
  SPI:'infernal', BNE:'infernal', SPR:'mushroom', ANV:'dwarven', TRE:'sylvan', HRG:'celestial', THS:'celtic', LHT:'hansa', CMP:'colonial', WHT:'west',
  BEE:'sylvan', HRS:'steppe', BLA:'gothic', AXE:'dwarven', BOW:'elven', GRL:'crusader', RUN:'nordic', TRI:'celtic', SVN:'greek', MTN:'frost',
  VOL:'infernal', CMT:'celestial', LOT:'chinese', TGR:'mughal', FTH:'celestial', WHL:'frost', FSH:'med', CRL:'candi', ELM:'crystal', DUN:'maghreb',
  RKH:'gothic', SCL:'roman', OAK:'sylvan', ECL:'babylon', GLS:'gothic', TWR:'crystal', BAT:'gothic', MSK:'med', TRT:'siam', VIN:'med',
  GB:'parliament', FR:'gothic', DE:'west', BE:'hansa', LU:'central', IE:'celtic', CH:'central',   // (since v121 each its own: Westminster, Notre-Dame, Flemish gables, Irish round towers, Alpine baroque)
  AT:'central', CZ:'central', SK:'central', HU:'central', PL:'central', SI:'central', HR:'central',
  NL:'hansa', EE:'hansa', LV:'hansa', LT:'hansa', LI:'central',
  AD:'med', MC:'med', SM:'med', VA:'med', LY:'maghreb', IL:'arab', PS:'arab', JO:'arab', KW:'arab',
  TM:'persian', UZ:'persian', TJ:'persian', KG:'steppe',
  NO:'nordic', SE:'nordic', FI:'nordic', IS:'nordic', DK:'nordic',
  ES:'med', PT:'med', IT:'med', MT:'med',
  BG:'orthodox', RS:'orthodox', ME:'orthodox', MK:'orthodox', RO:'orthodox', MD:'orthodox', GE:'orthodox', AM:'orthodox',
  GR:'greek', CY:'greek',
  RU:'kremlin', UA:'kremlin', BY:'kremlin',
  TR:'ottoman', AL:'ottoman', XK:'ottoman', BA:'ottoman', AZ:'ottoman',
  MA:'maghreb', DZ:'maghreb', TN:'maghreb',
  SA:'arab', SY:'arab', LB:'arab', IQ:'ziggurat',
  EG:'egypt', SD:'egypt',
  IR:'persian', AF:'persian', KZ:'steppe', MN:'steppe',
  IN:'mughal', PK:'mughal',
  ML:'sahel', NG:'sahel', ET:'gondar',
  ZA:'zimbabwe', KE:'zimbabwe', CD:'zimbabwe', AO:'zimbabwe',
  CN:'chinese', VN:'chinese', KR:'chinese', JP:'japanese',
  TH:'siam', MM:'siam', ID:'candi', PH:'colonial',
  MX:'meso', PE:'inca', BO:'inca',
  CO:'colonial', VE:'colonial', CU:'colonial', AR:'colonial', CL:'colonial', BR:'colonial',
  US:'capitol', CA:'parliament', AU:'parliament', NZ:'parliament',
};
/** The culture a kingdom of flag `code` builds in, bots and players alike (the Western keep for a flag with none listed: every flag is). */
export const cultureOf = (code: string) => CULTURE[code] ?? 'west';

export interface StyleInfo { id: string; name: string; kind: 'historical' | 'fantasy'; }
const h = (id: string, name: string): StyleInfo => ({ id, name, kind:'historical' }), f = (id: string, name: string): StyleInfo => ({ id, name, kind:'fantasy' });
/** Every culture a kingdom can build in, as the title's style menu lists them. */
export const STYLE_LIST: StyleInfo[] = [
  h('west','Western keep'), h('central','Central European baroque'), h('hansa','Hanseatic brick'), h('nordic','Nordic timber'), h('med','Mediterranean'),
  h('orthodox','Orthodox domes'), h('greek','Greek whitewash'), h('kremlin','Russian kremlin'), h('ottoman','Ottoman'), h('maghreb','Maghreb kasbah'),
  h('arab','Arabian mud fort'), h('ziggurat','Mesopotamian'), h('egypt','Egyptian'), h('persian','Persian tilework'), h('mughal','Mughal'),
  h('sahel','Sahel mud mosque'), h('gondar','Ethiopian Gondar'), h('zimbabwe','Great Zimbabwe'), h('chinese','Chinese'), h('japanese','Japanese'),
  h('siam','Siamese'), h('candi','Javanese candi'), h('steppe','Steppe gers'), h('meso','Mesoamerican'), h('inca','Inca stonework'),
  h('colonial','Colonial baroque'), h('capitol','Capitol'), h('parliament','Gothic parliament'),
  // new in v119
  h('roman','Imperial Roman'), h('gothic','High Gothic'), h('byzantine','Byzantine'), h('babylon','Babylonian'), h('crusader','Crusader castle'),
  h('tibetan','Tibetan palace'), h('celtic','Celtic'),
  f('elven','Elven spires'), f('dwarven','Dwarven hold'), f('crystal','Crystal citadel'), f('infernal','Infernal fortress'), f('frost','Frost palace'),
  f('mushroom','Mushroom grove'), f('sylvan','Sylvan tree'), f('celestial','Celestial sanctum'),
];
export const STYLE_IDS = new Set(STYLE_LIST.map(s => s.id));
/** The culture a kingdom builds in: the one chosen, if it is one, else its flag's. */
export const styleFor = (chosen: string | undefined, code: string) => chosen && STYLE_IDS.has(chosen) ? chosen : cultureOf(code);
