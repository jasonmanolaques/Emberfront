/* ---------- the tutorial's guide (since v161): a card that walks a new player through the whole game, one step at a time ----------
   The match is the tutorial map's (sim/tutmap.ts, set up by sim/tutorial.ts): the player in Hearthmoor, Varn beyond Marchfield. Each step
   says what to do and why, lights up the buttons that do it, points at the place on the map, and moves on when the thing is done (or the
   player reads on, for a step that only explains). The guide gives what a step needs (ducats, goods) so that no lesson waits on the economy,
   and moves Varn when the story wants it to. A step can be skipped: the guide then does it itself. All of it runs on this client alone: the
   tutorial is never online, so the guide may change the world between ticks. */
import { PLAYER, RS, TW, B_FARM, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_PLANTATION, B_QUARRY, B_EMBASSY } from '../core/constants';
import { W, pType, pSpan, pOwner, pCenter } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { RG, region, cedeRegion } from '../sim/regions';
import { units } from '../sim/army';
import { inCrisis, armyProblem, allied, A_HOME, A_BATTLE } from '../sim/war';
import { tradeOf, leaderOf, proposeTreaty, T_TRADE, T_ALLY, T_FED } from '../sim/pacts';
import { R_GATHER, R_HOUSING, setStudy } from '../sim/research';
import { ELITES } from '../sim/elite';
import * as T from '../sim/tutorial';
import { client } from '../client';
import { cam, view, focusOn } from '../render/camera';
import { toggleBuildPanel } from './build';
import { deselect } from './command';
import { tr } from '../core/i18n';
import { txt, isPhone } from './dom';

interface Step {
  title: string;
  text: () => string;                 // what it is about (HTML)
  task?: string;                      // what to do: a step with no task only explains (Next)
  done?: () => boolean;               // the task is done
  after?: string;                     // said once it is
  enter?: () => void;                 // when the step begins: the guide's gifts, Varn's moves
  tick?: () => void;                  // every fifth of a second while it runs
  glow?: () => string[];              // the buttons to light up
  mark?: () => number;                // the tile to point at on the map (-1 none)
  holo?: () => { type: number; q: number }[];
  label?: () => string;               // the marker's words (the region's name if none)   // where the step wants a building put (holograms; a building of such a type goes only there: since v162)
  skip?: () => void;                  // stands in for the player
}

const P = () => W.nations[PLAYER];
const R = () => W.nations[T.TUT_RIVAL];
const M = () => W.M;
const flagTile = (r: number) => r ? RG.flag[r] : -1;
const cat = (c: string) => `.qbuild .cat[data-cat="${c}"]`;
const bld = (type: number) => `#buildList .bld[data-type="${type}"]:not(.elite)`;
const eliteBtn = (e: number) => `#buildList .bld.elite[data-elite="${e}"]`;
const orders = window.matchMedia?.('(pointer: coarse)').matches ? 'tap' : 'right-click';
const armyProblemFree = (id: number) => armyProblem(PLAYER,id,'reinforce');   // (null when Reinforce would send someone)
const ARMIES_TAB='#armiesTab[aria-expanded="false"]:not(:disabled)';   // (on a phone the armies panel is a sheet behind this tab of the bottom bar: since v194)
const inArmies = (...s: string[]) => [...s, ARMIES_TAB];
const pickArmy = () => client.selected>=0 ? [] : ['#cmFold[aria-expanded="false"]', '#cmList button.ahead[data-act="sel"]', ARMIES_TAB];   // (on a phone the panel starts folded: its ▸ first)
const mine = () => W.armies.filter(x => x.o===PLAYER && !x.garrison);
const out = () => mine().filter(x => x.mode!==A_HOME);
const counts = () => { let levy=0, elite=0, arch=0; for (const u of units[PLAYER] ?? []){ elite+=u.elites; arch+=u.archers; levy+=u.members.length-u.elites-u.archers; } return { levy, elite, arch }; };
const hoplites = () => ELITES[T.TUT_ELITE]?.name ?? 'Hoplites';   // (an elite's name is its men's: plural)
const hoplite = () => hoplites().replace(/s$/,'');
const gift = (type: number, k=1, elite=0) => { const p=T.priceOf(P(),type,elite); T.topUp(P(),P().gold,p.map((c,g) => P().stock[g]+c*k)); };
const plotTile = (q: number) => pCenter[q] ?? -1;
const firstOf = (type: number) => P()?.blds.find(q => pType[q]===type && pOwner[q]===PLAYER) ?? -1;
const order = (o: 'station' | 'attack' | 'return', r=0) => { for (const x of mine()) queueCommand({ type:'army', nation:PLAYER, army:x.id, order:o, region:r }); };
const anyTile = (r: number) => { const f=RG.flag[r]; if (f>=0 && region[f]===r) return f; for (let t=0;t<region.length;t++) if (region[t]===r) return t; return -1; };

/* ---------- Varn's part, kept by the steps below ---------- */
const story = { attacked: false, attackAt: 0, fought: false, recruit: true, lost: false, went: false, failed: false, answers: 0, answerAt: 0, settled: false };
/** Where the guide keeps room for the resource buildings (since v162): a 4×4 square of plots each for the plantations and the quarries, away
    from the castle and from every region's works, so that they can join, up to four in a square at tier III. */
const spot = { plant: -1, quarry: -1 };
const F = () => W.nations[T.TUT_FRIEND];
const you = () => T.tutGeneric ? 'Hearthmoor' : P().name;
const hearth = () => T.tutGeneric ? `the kingdom of <b>Hearthmoor</b>` : `<b>${P().name}</b>`;
const holo = (type: number, q: number) => q>=0 && !(pType[q]===type || (type===B_ELITE || type===B_ARCHERY) && pType[q]===B_BARRACKS) ? [{ type, q }] : [];
const embassyOf = () => P()?.blds.find(q => pType[q]===B_EMBASSY && pOwner[q]===PLAYER) ?? -1;
const treatyBtn = (k: number) => `#dTreaties button[data-act="propose"][data-k="${k}"]`;
/** The buttons that open the treaties with Lysmark: its land on the map first (the marker), then Treaties, then the treaty's Propose. */
const talks = (k: number) => document.querySelector('#diplo:not([hidden])') ? (document.querySelector('#dTreaties:not([hidden])') ? [treatyBtn(k)] : ['#dAlly']) : [];
const pending = (k: number) => W.proposals.some(p => p.from===T.TUT_FRIEND && p.to===PLAYER && p.kind===k);

const STEPS: Step[] = [
  { title: 'Welcome to Ducat',
    text: () => T.tutGeneric
      ? `<p>You rule ${hearth()}, a young kingdom in the west. To the east lies <b>Varn</b>.</p>
      <p>This guided match teaches the whole game: land, goods, people, soldiers, research, war and diplomacy. The game runs while you read. Nothing here can be lost, and <i>Skip step</i> does a step for you.</p>`
      : `<p>You rule ${hearth()}, a young kingdom whose castle stands in the region of <b>Hearthmoor</b>. To the east lies <b>Varn</b>.</p>
      <p>This guided match teaches the whole game: land, goods, people, soldiers, research, war and diplomacy. The game runs while you read. Nothing here can be lost, and <i>Skip step</i> does a step for you.</p>`,
    mark: () => flagTile(T.homeRegion()) },

  { title: 'Expand into new land',
    text: () => `<p>Land is bought with <b>ducats</b>. Click inside <b>Oakmere</b>, north-east of your castle, and choose how much of your treasury to send. Settlers take the land tile by tile: the more you send, the more they take.</p>
      <p class="tgWarn">Careful not to overspend: ducats spent on land are gone from your reserves, and an empty treasury leaves ${you()} unable to pay soldiers if war comes.</p>`,
    task: 'Send settlers into Oakmere',
    enter: () => T.topUp(P(),900),
    done: () => W.rCount[T.firstRegion()*M()+PLAYER]>0,
    mark: () => flagTile(T.firstRegion()),
    skip: () => queueCommand({ type:'attack', nation:PLAYER, tile:anyTile(T.firstRegion()), ratio:1 }) },

  { title: 'Complete the region',
    text: () => `<p>A region is yours only once <b>all</b> of it is settled. Keep clicking Oakmere and sending ducats until its flag is yours.</p>
      <p>Every region has a <b>regional resource</b>. Oakmere has a sawmill: whoever holds Oakmere gets its wood every 30 s.</p>`,
    task: 'Own all of Oakmere',
    tick: () => { if (P().gold<60) T.topUp(P(),400); },
    done: () => W.rOwner[T.firstRegion()]===PLAYER,
    after: 'Oakmere is yours, sawmill and all. The bar at the top shows your goods: wood, stone and copper. Buildings cost goods; ducats buy land and pay soldiers.',
    mark: () => flagTile(T.firstRegion()),
    skip: () => cedeRegion(T.firstRegion(),PLAYER) },

  { title: 'Outbidding',
    text: () => `<p><b>Varn</b> is settling <b>Brightwell</b>, south-east of your castle. A region nobody fully controls is open to all: send settlers there too.</p>
      <p>Once the free land is gone your settlers <b>buy out</b> Varn's ground, tile by tile. If Varn answers with ducats of its own, the two purses cancel out, and the bigger one goes on pushing. Keep sending ducats until all of Brightwell is yours.</p>`,
    task: 'Take full control of Brightwell',
    enter: () => { story.settled=false; story.answers=0; story.answerAt=W.simTime+4; T.topUp(P(),700); },
    tick: () => {
      if (!story.settled) story.settled=T.rivalSettles(0.25,30);   // (Varn's settlers spread in from Marchfield, a little each time)
      if (P().gold<120) T.topUp(P(),500);
      // Varn answers the player's push twice, with less each time, then gives up: the tug-of-war is the player's to win
      if (story.answers<2 && W.simTime>=story.answerAt && T.rivalAnswers(story.answers ? 0.3 : 0.45)){ story.answers++; story.answerAt=W.simTime+6; }
    },
    done: () => W.rOwner[T.bidRegion()]===PLAYER,
    after: 'Brightwell is yours. Once a kingdom controls a whole region it can no longer be outbid there: from now on that region changes hands only through war.',
    mark: () => flagTile(T.bidRegion()),
    skip: () => cedeRegion(T.bidRegion(),PLAYER) },

  { title: 'Resource buildings',
    text: () => `<p>Your kingdom makes 1 wood, 1 stone and 1 copper every 30 s by itself. Resource buildings make more.</p>
      <p>Open <b>Resources</b> in the build bar and place a <b>Plantation</b> (wood) and a <b>Stone quarry</b> (stone) on the glowing spots. Resource buildings of a kind can later <b>join</b> their neighbours, so they need open ground around them, away from your castle and from a region's own works.</p>`,
    task: 'Build a plantation and a stone quarry',
    enter: () => {
      gift(B_PLANTATION); gift(B_QUARRY);
      if (spot.plant<0) spot.plant=T.gatherBlock(PLAYER);
      if (spot.quarry<0) spot.quarry=T.gatherBlock(PLAYER,T.blockPlots(spot.plant));
      client.reserved=[...T.blockPlots(spot.plant), ...T.blockPlots(spot.quarry)];   // (kept free for the joins to come)
    },
    done: () => P().plantations>=1 && P().quarries>=1,
    holo: () => [...(P().plantations ? [] : holo(B_PLANTATION,spot.plant)), ...(P().quarries ? [] : holo(B_QUARRY,spot.quarry))],
    glow: () => [cat('resources'), ...(P().plantations ? [] : [bld(B_PLANTATION)]), ...(P().quarries ? [] : [bld(B_QUARRY)])],
    mark: () => plotTile(P().plantations ? spot.quarry : spot.plant),
    label: () => P().plantations ? 'Stone quarry' : 'Plantation',
    skip: () => { if (!P().plantations && !T.buildAt(P(),spot.plant,B_PLANTATION)) T.autoBuild(P(),B_PLANTATION); if (!P().quarries && !T.buildAt(P(),spot.quarry,B_QUARRY)) T.autoBuild(P(),B_QUARRY); } },

  { title: 'Villagers and farms',
    text: () => `<p>Your people are <b>villagers</b>. They pay taxes, carry goods and build their own houses. A new villager arrives every few seconds while there is room, and each <b>farm</b> makes them come 3% faster.</p>
      <p>Open <b>Urban</b> and place <b>4 farms</b>: four small ones, or one big farm (the 2×2 button), as you like.</p>
      <p>Click the <b>villager count</b> in the bar at the top to see everything that speeds up or slows down your new villagers.</p>`,
    task: 'Build 4 farms',
    enter: () => gift(B_FARM,5),
    done: () => P().farms>=4,
    glow: () => [cat('urban'), bld(B_FARM), '#tbPop'],
    after: 'More villagers mean more taxes, and more people who can become soldiers.',
    skip: () => { for (let i=P().farms;i<4;i++) T.autoBuild(P(),B_FARM); } },

  { title: 'Barracks',
    text: () => `<p>Soldiers are villagers who have been drafted. Open <b>Military</b> and place a <b>Barracks</b>. It holds 5 levy spearmen: cheap, trained in a moment, 100 HP and paid 0.2 ducats a second.</p>`,
    task: 'Build a barracks',
    enter: () => gift(B_BARRACKS),
    done: () => T.plainBarracks(PLAYER).length>=1,
    glow: () => [cat('military'), bld(B_BARRACKS)],
    skip: () => T.autoBuild(P(),B_BARRACKS) },

  { title: 'Professional soldiers',
    text: () => `<p>Scattered around the world are <b>professional soldiers</b>, each tied to a few regions. Control those regions and you may recruit them. Holding <b>Hearthmoor</b> and <b>Oakmere</b> together unlocks the <b>${hoplites()}</b>, heavy infantry.</p>
      <p>A ${hoplite()} costs more than a levy spearman: he trains in <b>20 s</b> and is paid 0.35 a second. In return he has <b>200 HP</b> and a heavier blow.</p>
      <p>Every soldier is a villager who no longer works or pays taxes. A few good soldiers cost your economy far less than a crowd of poor ones: <b>quality saves population</b>.</p>
      <p>So a kingdom first keeps a <b>small but strong professional retinue</b>, and only later bulks up its army with cheaper levies, once its population is large enough to spare them.</p>` },

  { title: 'One army from many barracks',
    text: () => `<p>Barracks are <b>modular</b>: modules that touch, left, right, above or below, are one barracks with <b>one army</b>. Each module adds 5 places, and an army can mix any kinds of soldiers, up to <b>100</b> men.</p>
      <p>One big army is far better than many small ones: it fights as one, and is much easier to command and keep supplied. Always <b>join your barracks</b>.</p>
      <p>Open <b>Military</b> and place a <b>${hoplites()} barracks</b> on any of the glowing spots around your barracks: any side will join them.</p>`,
    task: `Join a ${hoplites()} barracks to your barracks`,
    enter: () => gift(B_ELITE,1,T.TUT_ELITE),
    done: () => T.eliteBarracks(PLAYER).length>=1,
    holo: () => T.eliteBarracks(PLAYER).length ? [] : T.besideBarracks(PLAYER,T.plainBarracks(PLAYER).slice(0,1)).map(q => ({ type:B_ELITE, q })),
    glow: () => [cat('military'), eliteBtn(T.TUT_ELITE)],
    mark: () => plotTile(T.plainBarracks(PLAYER)[0] ?? -1),
    label: () => 'Your barracks',
    after: `Your barracks and the ${hoplites()} barracks are one army now. Watch it in the Armies panel.`,
    skip: () => { const at=T.besideBarracks(PLAYER,T.plainBarracks(PLAYER).slice(0,1)); if (!at.length || !T.buildAt(P(),at[0],B_ELITE,T.TUT_ELITE)) T.autoBuild(P(),B_ELITE,T.plainBarracks(PLAYER),T.TUT_ELITE); } },

  { title: 'Conscription',
    text: () => `<p>Barracks stay empty until you draft people, with the <b>Conscription</b> slider in the bottom bar.</p>
      <p>The <b style="color:#cfa8ff">purple</b> mark is the share that fills only your <b>professionals</b>; the <b style="color:#ffd84a">gold</b> mark fills every barracks. Each 🔒 snaps the slider to its mark and keeps it there; press it again to slide freely. Professionals are always recruited and trained first.</p>
      <p class="tgWarn">Mind the total cost: soldiers stop working and paying taxes, and draw wages. Draft more than your income can pay and you go bankrupt, unless you have a war chest saved.</p>`,
    task: `Lock on the professionals (purple 🔒), then fill every barracks (gold 🔒)`,
    done: () => { const c=counts(); return c.levy>=4 && c.elite>=1; },
    glow: () => counts().elite<1 ? (client.autoPro || client.autoDraft ? [] : ['#proLock']) : (client.autoDraft ? [] : ['#soldierLock']),
    after: 'Your first soldiers stand ready. While they are at home, they rest inside their barracks.',
    skip: () => { client.autoPro=false; client.autoDraft=true; } },

  { title: 'Moving an army',
    text: () => `<p>Each barracks is an <b>army</b>. Select yours by clicking its <b>portrait</b> in the <b>Armies</b> panel, then ${orders} inside <b>Oakmere</b> to station it there.</p>
      <p>${orders==='tap' ? 'Tap' : 'Right-click'} your own land to station an army, or an enemy region to attack it.</p>`,
    task: 'Station an army in Oakmere',
    done: () => mine().some(x => x.goal===T.firstRegion() && x.mode!==A_HOME),
    enter: () => { if (isPhone()) toggleBuildPanel(false); },   // (on a phone the buildings sheet lies over the Armies panel)
    glow: pickArmy,
    mark: () => flagTile(T.firstRegion()),
    skip: () => order('station',T.firstRegion()) },

  { title: 'The blacksmith',
    text: () => `<p>A <b>Blacksmith</b> (Military) arms your ordinary levy: he forges armour piece by piece and hangs it in the barracks near him, so your spearmen live through more of a battle. Professionals come with their own armour and never need him.</p>
      <p>Each piece takes a while, so a large levy army wants <b>more than one</b> blacksmith. Research <b>Armor smithing</b> and he learns better designs.</p>
      <p>Place a blacksmith <b>close to your barracks</b>. Soldiers put armour on at home: the little <b style="color:#8fe39b">+</b> by an army's name means upgrades wait for it there, so press <b>Home</b>.</p>`,
    task: 'Get padded armour onto a spearman',
    enter: () => gift(B_SMITHY),
    done: () => W.humans.some(h => h.o===PLAYER && h.pad && h.hp>0),
    glow: () => P().smithies ? (out().length ? inArmies('#cmList button[data-act="home"]') : []) : [cat('military'), bld(B_SMITHY)],
    after: 'Better gear keeps your soldiers alive, and every man who survives is a villager you keep.',
    skip: () => { if (!P().smithies) T.autoBuild(P(),B_SMITHY,T.mainUnit()?.plots ?? []); order('return'); } },

  { title: 'Research',
    text: () => `<p>A <b>Research station</b> (Society) has a scholar who earns research points. Build one, then open <b>Research</b> (the button in the Society menu, or click the station) and choose <b>Resource gathering</b>.</p>
      <p>Nothing is studied until you choose, and after each tier you choose again: the research button says <b>New focus available</b> when it waits for you. Research runs 10× faster in this tutorial.</p>
      <p>Scholars, smiths and builders are <b>specialists</b>: the <b style="color:#8fc0ff">blue</b> part at the right of the conscription slider. They are drafted last of all, only once every ordinary villager is already a soldier, and then they would abandon their trade: rare, but it can happen.</p>`,
    task: 'Research Resource gathering to tier II',
    enter: () => gift(B_RESEARCH),
    done: () => P().tier[R_GATHER]>=2,
    glow: () => P().labs ? (P().study===R_GATHER ? [] : [cat('society'), '#openResearch', '#rGather']) : [cat('society'), bld(B_RESEARCH)],
    skip: () => { if (!P().labs) T.autoBuild(P(),B_RESEARCH); setStudy(P(),R_GATHER); P().tier[R_GATHER]=2; P().xp[R_GATHER]=0; P().study=-1; } },

  { title: 'Buildings in modules',
    text: () => `<p>With Resource gathering, resource buildings of a kind <b>join</b>. Place a second <b>Plantation</b> on the glowing spot beside your first. The two become one plantation that makes <b>3 wood</b> every 30 s instead of 1 + 1.</p>
      <p>At tier III, <b>four</b> in a 2×2 square join into one great plantation making <b>8</b>: the most efficient resource building there is, but it needs a lot of free ground. That is why its spot was kept clear.</p>`,
    task: 'Join two plantations',
    enter: () => gift(B_PLANTATION,2),
    done: () => P().blds.some(q => pType[q]===B_PLANTATION && pSpan[q]>=1),
    holo: () => { const f=firstOf(B_PLANTATION); return f<0 ? [] : holo(B_PLANTATION,f+2); },
    glow: () => [cat('resources'), bld(B_PLANTATION)],
    mark: () => { const f=firstOf(B_PLANTATION); return f<0 ? -1 : plotTile(f+2); },
    label: () => 'Join here',
    skip: () => { const f=firstOf(B_PLANTATION); if (f<0 || !T.buildAt(P(),f+2,B_PLANTATION)) T.autoBuild(P(),B_PLANTATION,P().blds.filter(q => pType[q]===B_PLANTATION)); } },

  { title: 'A bigger army',
    text: () => `<p>Grow your army: place another <b>Barracks</b> and an <b>Archer barracks</b> on the glowing spots touching it. Archers shoot over your spearmen's heads.</p>`,
    task: 'Grow one army to 4 modules, with archers',
    enter: () => { gift(B_BARRACKS); gift(B_ARCHERY); },
    done: () => (units[PLAYER] ?? []).some(u => u.plots.length>=4 && u.archCap>=5),
    holo: () => { const u=T.mainUnit(); if (!u) return []; const at=T.besideBarracks(PLAYER,u.plots), arch=u.archCap>=5, more=u.plots.length+(arch ? 0 : 1)<4;
      return [...(arch ? [] : at.map(q => ({ type:B_ARCHERY, q }))), ...(more ? at.map(q => ({ type:B_BARRACKS, q })) : [])]; },
    glow: () => [cat('military'), bld(B_BARRACKS), bld(B_ARCHERY)],
    mark: () => { const u=T.mainUnit(); return u ? plotTile(u.plots[0]) : -1; },
    label: () => 'Your army',
    after: 'One bigger army instead of several small ones: it fights as one, and its archers shoot over its spearmen.',
    skip: () => {
      const u=T.mainUnit(), at=T.besideBarracks(PLAYER,u?.plots ?? []), arch=!!u && u.archCap>=5, k=u?.plots.length ?? 0;
      if (!arch && !T.buildAt(P(),at.shift() ?? -1,B_ARCHERY)) T.autoBuild(P(),B_ARCHERY,u?.plots ?? []);
      if (k+(arch ? 0 : 1)<4){ const q=at.find(c => T.besideBarracks(PLAYER,[...(u?.plots ?? [])]).includes(c)) ?? -1; if (!T.buildAt(P(),q,B_BARRACKS)) T.autoBuild(P(),B_BARRACKS,u?.plots ?? []); }
    } },

  { title: 'How an army forms up',
    text: () => `<p>In battle an army lines up by <b>priority</b>, front to back:</p>
      <ol class="tgList"><li><b>Spearmen</b> hold the front</li><li><b>Pikes</b> stand right behind the front row and strike over it</li><li><i>(kept for units to come)</i></li><li><b>Archers</b> at the back</li><li>a capital's <b>castle</b> is fought last</li></ol>
      <p>Within each line the <b>professionals</b> take the highest priority: your ${hoplites()} stand in the front ranks and are usually the first to fight, with the levy behind them.</p>
      <p>Rows are 10 men wide. The two archer rows nearest the front shoot over the fight. The formation is automatic: you choose what your army is made of.</p>` },

  { title: 'Better houses',
    text: () => `<p>Villagers build their own houses, with 1 bed each. Research <b>Housing</b> to tier II, then build a <b>Builders guild</b> (Urban). Its builders upgrade houses to 2 beds (3 at tier III), for 3 wood and 3 stone each.</p>
      <p>Every bed brings new villagers a little faster, and so do <b>empty</b> houses: spare room lets a kingdom replace its war losses sooner. See the boost in the <b>population</b> menu at the top.</p>`,
    task: 'Housing tier II and a builders guild',
    enter: () => { gift(B_GUILD); T.topUp(P(),P().gold,[P().stock[0]+30,P().stock[1]+30,P().stock[2]]); },
    done: () => P().tier[R_HOUSING]>=2 && P().guilds>=1,
    glow: () => P().tier[R_HOUSING]<2 ? (P().study===R_HOUSING ? ['#tbPop'] : ['#openResearch', '#rHousing', cat('society')]) : P().guilds ? ['#tbPop'] : [cat('urban'), bld(B_GUILD)],
    after: 'Watch the builders walk out: houses grow a storey as they are upgraded.',
    skip: () => { P().tier[R_HOUSING]=Math.max(2,P().tier[R_HOUSING]); P().xp[R_HOUSING]=0; if (P().study===R_HOUSING) P().study=-1; if (!P().guilds) T.autoBuild(P(),B_GUILD); } },

  { title: 'Declaring war',
    text: () => `<p>Varn holds <b>Marchfield</b>, on your border. Click Varn's land (or Varn on the kingdoms board), press <b>War</b> and confirm.</p>
      <p>A declaration begins with a <b>30-second crisis</b> while both sides make ready. Then it is war. Under the crisis you see who takes part: <b>✓</b> joined, <b>✗</b> declined, <b>…</b> still deciding, and each side's estimated strength.</p>`,
    task: 'Declare war on Varn',
    enter: () => { if (!client.autoDraft && P().soldierShare<0.5) client.autoDraft=true; },
    done: () => inCrisis(PLAYER,T.TUT_RIVAL) || !!W.wars[PLAYER*M()+T.TUT_RIVAL],
    glow: () => ['#dWar', '#wpGo'],
    mark: () => flagTile(T.borderRegion()),
    skip: () => queueCommand({ type:'declare', nation:PLAYER, target:T.TUT_RIVAL }) },

  { title: 'Troops to the border',
    text: () => `<p>Varn is raising an army. Use the crisis to move yours up: select it in the Armies panel and ${orders} <b>Oakmere</b>, or press <b>Deploy</b>.</p>`,
    task: 'Have your army in the field when war begins',
    enter: () => { T.rivalArms(T.menOf(PLAYER)>=18 ? 2 : 1); },   // (Varn's army: about half of yours, so that the battle is yours to win)
    done: () => !!W.wars[PLAYER*M()+T.TUT_RIVAL] && out().length>0,
    glow: () => out().length ? [] : [...pickArmy(), '#cmList button[data-act="deploy"]'],
    mark: () => flagTile(T.firstRegion()),
    skip: () => order('station',T.firstRegion()) },

  { title: 'Capturing a region',
    text: () => `<p>War! With your army selected, ${orders} <b>Marchfield</b> to attack it. An army alone in an enemy region pulls the enemy flag down in 10 s and <b>occupies</b> the region.</p>`,
    task: 'Occupy Marchfield',
    done: () => W.rOcc[T.borderRegion()]===PLAYER,
    glow: pickArmy,
    mark: () => flagTile(T.borderRegion()),
    after: 'Marchfield is occupied. In a real match, what you occupy decides what you keep at peace.',
    skip: () => order('attack',T.borderRegion()) },

  { title: 'Battle: no retreat',
    text: () => `<p>Varn's army is coming to take Marchfield back. Hold it!</p>
      <p>Once a battle starts there is <b>no retreat</b>: armies fight to the end, and no order but <b>Reinforce</b> is taken. Reinforce sends the men waiting at your barracks (new recruits, and the wounded once healed) to the front. Find it in the Armies panel.</p>${story.lost ? `<p class="tgWarn">Your army was beaten. Let your barracks fill up again, then attack Marchfield once more: Varn's army is worn down too.</p>` : ''}`,
    task: "Defeat Varn's army",
    enter: () => { story.attacked=false; story.fought=false; story.lost=false; story.attackAt=W.simTime+6; },
    tick: () => {
      if (!story.attacked && W.simTime>=story.attackAt){ story.attacked=T.rivalAttack(T.borderRegion()); if (!story.attacked) story.attackAt=W.simTime+4; }
      const battle=W.armies.some(x => x.o===T.TUT_RIVAL && x.mode===A_BATTLE);
      if (battle) story.fought=true;
      if (story.fought && !battle && !story.lost && !out().length && (T.rivalArmy()?.men ?? 0)>0){ story.lost=true; show(); }   // (beaten: the way back is shown)
    },
    done: () => story.fought && !W.armies.some(x => x.mode===A_BATTLE) && (T.rivalArmy()?.men ?? 0)===0,
    glow: () => W.armies.some(x => x.o===PLAYER && x.mode===A_BATTLE) ? inArmies('#cmList button[data-act="reinforce"]') : [],
    mark: () => flagTile(T.borderRegion()),
    after: "Varn's army is beaten. Your survivors heal at home, slowly on the march, never in battle." },

  { title: 'The siege',
    text: () => `<p><b>Varnholt</b> is Varn's capital. A capital has no flag to pull down: it must be <b>besieged</b>. ${orders==='tap' ? 'Tap' : 'Right-click'} Varnholt with your army selected.</p>
      <p>The castle's garrison sallies out to meet you. Beat it, and your men storm the walls. When the castle falls, the kingdom falls with it.</p>
      <p>Press <b>Reinforce</b> first if men are waiting at your barracks.</p>${story.failed ? `<p class="tgWarn">Your army was driven off. Let your barracks fill up, then march on Varnholt again.</p>` : ''}`,
    task: 'Take Varnholt',
    enter: () => { story.recruit=false; story.went=false; story.failed=false; T.thinGarrison(4); },
    tick: () => {
      if (out().some(x => x.goal===T.enemyRegion())) story.went=true;
      else if (story.went && !out().length){ story.went=false; story.failed=true; T.thinGarrison(3); show(); }   // (beaten back: the way on is shown, and the castle's garrison stays thin)
    },
    glow: () => mine().some(x => x.mode!==A_HOME && !armyProblemFree(x.id)) ? inArmies('#cmList button[data-act="reinforce"]') : pickArmy(),
    done: () => !R()?.alive,
    mark: () => R()?.capTile ?? -1,
    after: 'Varn has fallen! One lesson is left: not every neighbour is an enemy.',
    skip: () => order('attack',T.enemyRegion()) },

  { title: 'A new neighbour',
    text: () => `<p>A new kingdom, <b>${T.FRIEND_NAME}</b>, has risen beside the ruins of Varn. It does not want war: it wants to deal with you.</p>
      <p>Kingdoms deal through <b>embassies</b>. Each embassy holds <b>one treaty</b> with one kingdom and flies that kingdom's flag. Only the kingdom that proposes a treaty needs an embassy for it.</p>
      <p>Open <b>Society</b> and place an <b>Embassy</b>.</p>`,
    task: 'Build an embassy',
    enter: () => { T.foundFriend(); gift(B_EMBASSY); deselect(); },   // (an army in hand would take a tap on the map as its order)
    done: () => P().embassies>=1,
    glow: () => [cat('society'), bld(B_EMBASSY)],
    mark: () => F()?.alive ? F().capTile : -1,
    label: () => T.FRIEND_NAME,
    skip: () => T.autoBuild(P(),B_EMBASSY) },

  { title: 'A trade agreement',
    text: () => `<p>Click <b>${T.FRIEND_NAME}</b>'s land (or its name on the kingdoms board), open <b>Treaties</b> and propose a <b>Trade agreement</b>: every 60 s each side gets 15% of the goods the other made.</p>`,
    task: `Make a trade agreement with ${T.FRIEND_NAME}`,
    done: () => !!tradeOf(PLAYER,T.TUT_FRIEND),
    glow: () => talks(T_TRADE),
    mark: () => document.querySelector('#diplo:not([hidden])') ? -1 : F()?.capTile ?? -1,
    after: `Accepted! Your embassy now flies ${T.FRIEND_NAME}'s flag: it holds this treaty. ${T.FRIEND_NAME} needed no embassy for it.`,
    skip: () => queueCommand({ type:'treaty', nation:PLAYER, target:T.TUT_FRIEND, kind:T_TRADE }) },

  { title: 'An alliance offer',
    text: () => `<p>${T.FRIEND_NAME} invites you into an <b>alliance</b>. Offers wait for your answer over the war bar: press <b>Accept</b>.</p>
      <p>An alliance is a <b>coalition</b>. The kingdom that proposes it <b>leads</b> it, and only the leader may invite more kingdoms (four at most), so alliances can't spread across the whole world. Allies are called to each other's wars, and may not fight each other.</p>`,
    task: `Accept ${T.FRIEND_NAME}'s alliance`,
    enter: () => { if (!allied(PLAYER,T.TUT_FRIEND)) proposeTreaty(T.TUT_FRIEND,PLAYER,T_ALLY); },
    tick: () => { if (!allied(PLAYER,T.TUT_FRIEND) && !pending(T_ALLY)) proposeTreaty(T.TUT_FRIEND,PLAYER,T_ALLY); },   // (an offer runs out in 30 s: it is made again)
    done: () => allied(PLAYER,T.TUT_FRIEND),
    glow: () => ['#wars button[data-act="taccept"]'],
    after: `Allies! ${T.FRIEND_NAME} proposed, so it leads your coalition and its embassy holds the alliance, flying your flag. Your embassy still holds the trade agreement.`,
    skip: () => queueCommand({ type:'treatyAnswer', nation:PLAYER, target:T.TUT_FRIEND, kind:T_ALLY, accept:true }) },

  { title: 'Freeing an embassy',
    text: () => `<p>Your only embassy is busy with the trade agreement. An embassy's treaty can be ended at any time: click <b>your embassy</b> and press <b>✕</b> beside its treaty.</p>`,
    task: 'End the trade agreement from your embassy',
    done: () => !tradeOf(PLAYER,T.TUT_FRIEND),
    glow: () => ['#emDrop'],
    mark: () => plotTile(embassyOf()),
    label: () => 'Your embassy',
    after: 'Your embassy is free again, ready for another treaty.',
    skip: () => queueCommand({ type:'treatyCancel', nation:PLAYER, target:T.TUT_FRIEND, kind:T_TRADE }) },

  { title: 'A protectorate',
    text: () => `<p>Now use your free embassy for something greater: open the treaties with <b>${T.FRIEND_NAME}</b> again and propose a <b>Federation</b>. You lead it, and ${T.FRIEND_NAME} becomes your <b>protectorate</b>.</p>`,
    task: `Make ${T.FRIEND_NAME} your protectorate`,
    done: () => leaderOf(T.TUT_FRIEND)===PLAYER,
    glow: () => talks(T_FED),
    mark: () => document.querySelector('#diplo:not([hidden])') ? -1 : F()?.capTile ?? -1,
    after: `${T.FRIEND_NAME} is your protectorate: it pays you a quarter of every good it makes and a tenth of its income, and joins your wars; in return you must defend it. A federation is an alliance too, so the old alliance treaty is gone and ${T.FRIEND_NAME}'s embassy is free again, while yours holds the federation. A protectorate leads nothing: the coalition is yours to lead now.`,
    skip: () => queueCommand({ type:'treaty', nation:PLAYER, target:T.TUT_FRIEND, kind:T_FED }) },

  { title: 'Well done!',
    text: () => `<p>You have played the whole game: land and outbidding, goods and modules, villagers and houses, professionals and levy, gear and research, war from declaration to siege, and diplomacy through your embassies.</p>
      <p>A real match has many kingdoms doing all of this at once. Good luck, ruler of ${you()}!</p>` },
];
const LAST = STEPS.length-1;
const WAR_FROM = STEPS.findIndex(s => s.title==='Declaring war'), PEACE_FROM = STEPS.findIndex(s => s.title==='A new neighbour');
const PAY_FROM = STEPS.findIndex(s => s.title==='Conscription');

/* ---------- the card ---------- */
let at = -1, met = false, folded = false, glowing: HTMLElement[] = [], card: HTMLElement | null = null, mark: HTMLElement | null = null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html='') => { const e=document.createElement(tag); e.className=cls; e.innerHTML=html; return e; };

function build(){
  card=el('section','plate','');
  card.id='tutGuide'; card.setAttribute('aria-label','Tutorial'); card.setAttribute('aria-live','polite');
  card.innerHTML=`<div class="tgHead"><span class="tgStep"></span><button class="tgFold" type="button" aria-label="Fold the guide">▾</button><button class="tgQuit x" type="button" aria-label="Leave the tutorial" title="Leave the tutorial">×</button></div>
    <h3 class="tgTitle"></h3><div class="tgBody"></div><div class="tgTask" hidden><i class="tgBox" aria-hidden="true"></i><span></span></div><p class="tgAfter" hidden></p>
    <div class="tgRow"><button class="tgSkip ghost" type="button">Skip step</button><button class="tgNext primary" type="button">Next</button></div>`;
  document.body.append(card);
  mark=el('div','','<span></span><b>▼</b>'); mark.id='tutMark'; mark.hidden=true; document.body.append(mark);
  card.querySelector<HTMLButtonElement>('.tgNext')!.onclick=next;
  card.querySelector<HTMLButtonElement>('.tgSkip')!.onclick=() => {
    const s=STEPS[at], b=card!.querySelector<HTMLButtonElement>('.tgSkip')!, i=at;
    s?.skip?.(); b.disabled=true;
    setTimeout(() => { if (at===i && !met) b.disabled=false; },3000);   // (if it did not take, it may be tried again)
  };
  card.querySelector<HTMLButtonElement>('.tgQuit')!.onclick=() => { if (confirm(tr('Leave the tutorial?'))) location.reload(); };
  card.querySelector<HTMLButtonElement>('.tgFold')!.onclick=() => { folded=!folded; show(); };
  view.addEventListener('pointerdown',() => { if (client.tutorial && isPhone() && !folded && at<LAST){ folded=true; show(); } });   // (on a phone the card folds away when the map is touched: ▸ opens it again)
}
function next(){
  if (at===LAST){ location.reload(); return; }
  go(at+1);
}
function go(i: number){
  at=i; met=false; folded=false;
  const s=STEPS[at];
  document.body.classList.toggle('tut-draft',/conscription slider/i.test(s.text().replace(/<[^>]+>/g,'')));   // (a phone shows the conscription row only with the Military and Armies sheets, and while a lesson is about it: ui/phone.ts)
  s.enter?.();
  show();
  const t=s.mark?.() ?? -1;
  if (t>=0 && !onScreen(t)) lookAt(t);
}
/** The camera on tile t: in the middle of the screen, or on a phone below the card and left of the armies panel. */
function lookAt(t: number){
  focusOn(t,Math.max(cam.zoom,cam.fitZ*2));
  if (!isPhone()) return;
  const z=cam.anim?.z1 ?? cam.zoom, dx=view.width*0.18/z, dy=view.height*0.12/z;   // (below the card, left of the armies panel)
  if (cam.anim){ cam.anim.x1+=dx; cam.anim.y1-=dy; } else { cam.x+=dx; cam.y-=dy; }
}
function show(){
  if (!card) return;
  const s=STEPS[at], q=<T extends HTMLElement>(c: string) => card!.querySelector<T>(c)!;
  card.classList.toggle('folded',folded);
  q('.tgFold').textContent=folded ? '▸' : '▾'; q('.tgFold').setAttribute('aria-expanded',String(!folded));
  q('.tgStep').textContent=at===LAST ? 'Tutorial complete' : `Tutorial · ${at+1} / ${LAST}`;
  q('.tgTitle').textContent=s.title;
  q('.tgBody').innerHTML=s.text();
  const task=q('.tgTask'); task.hidden=!s.task; task.classList.toggle('met',met); q('.tgTask span').textContent=s.task ?? '';
  const after=q('.tgAfter'); after.hidden=!(met && s.after); after.textContent=s.after ?? '';
  const nx=q<HTMLButtonElement>('.tgNext'), sk=q<HTMLButtonElement>('.tgSkip');
  nx.hidden=!!s.task && !met; nx.textContent=at===LAST ? 'Back to the menu' : met ? 'Continue' : 'Next'; nx.classList.toggle('go',met);
  sk.hidden=!s.skip || met; sk.disabled=false;
  if (at===LAST){ sk.hidden=false; sk.textContent='Keep playing'; sk.onclick=() => { card!.hidden=true; document.body.classList.remove('tut'); clearGlow(); if (mark) mark.hidden=true; client.tutorial=false; client.holo=[]; client.reserved=[]; }; }
  else sk.textContent='Skip step';
}
function clearGlow(){ for (const e of glowing) e.classList.remove('tutGlow'); glowing=[]; }
const COVERS = ['#me', '#topbar', '#board', '#command', '#bar', '#buildPanel'];
function onScreen(t: number){
  const [x,y]=screenOf(t), w=innerWidth, h=innerHeight;
  for (const e of [card, ...COVERS.map(id => document.querySelector<HTMLElement>(id))]){   // (under the card or a panel is out of sight)
    if (!e || e.hidden || !e.offsetParent) continue;
    const c=e.getBoundingClientRect(); if (x>c.left-20 && x<c.right+20 && y>c.top-40 && y<c.bottom+20) return false;
  }
  return x>40 && y>40 && x<w-40 && y<h-40;
}
function screenOf(t: number): [number, number] {
  const r=view.getBoundingClientRect(), k=r.width/view.width;
  const rx=(t%TW)*RS+RS/2, ry=((t/TW)|0)*RS+RS/2;
  return [r.left+(rx-cam.x)*cam.zoom*k, r.top+(ry-cam.y)*cam.zoom*k];
}

/** The tutorial begins (game.ts has set up its match): the guide's card, at its first step. */
export function beginGuide(){
  if (!card) build();
  card!.hidden=false; document.body.classList.add('tut'); story.attacked=false; story.fought=false; story.recruit=true; spot.plant=spot.quarry=-1; client.holo=[]; client.reserved=[];
  go(0);
}

/** Every fifth of a second while the tutorial runs: Varn's part, the gifts, the step's check, the lit buttons. */
export function updateTutorial(){
  if (!client.tutorial || at<0 || !card) return;
  const s=STEPS[at], me=P(); if (!me) return;
  if (at>=PAY_FROM && me.gold<150) T.topUp(me,150);   // (a war chest: unpaid soldiers desert, and the tutorial is not about that)
  if (at<PEACE_FROM){   // (once Varn is gone, the lessons in diplomacy need none of this)
    if (at>=WAR_FROM && story.recruit && !story.attacked) T.rivalUpkeep();   // (Varn fills its barracks until its army marches; then it has only its garrison)
    else if (at>=WAR_FROM && R()?.alive){ R().soldierShare=0; R().gold=Math.max(R().gold,2000); }
  }
  s.tick?.();
  { const h=met ? [] : s.holo?.() ?? []; if (JSON.stringify(h)!==JSON.stringify(client.holo)) client.holo=h; }   // (the holograms of the step, gone once it is done)
  if (isPhone()){   // (on a phone the card sits under whatever is along the top: the goods, a war's banner)
    let top=0; for (const id of ['#me', '#topbar', '#wars']){ const e=document.querySelector<HTMLElement>(id); if (!e || !e.offsetParent) continue; const r=e.getBoundingClientRect(); if (r.height && r.top<innerHeight*0.4) top=Math.max(top,r.bottom); }
    const v=`${Math.round(top+8)}px`; if (card.style.top!==v) card.style.top=v;
  } else if (card.style.top) card.style.top='';
  if (s.task && !met && s.done?.()){ met=true; show(); if (!s.after && at<LAST) setTimeout(() => { if (STEPS[at]===s && met) next(); },1400); }
  // the buttons to light: looked up afresh each time (a panel opens, a list is redrawn), changed only where they differ
  const g=(s.glow?.() ?? []).join(','), want=g ? [...document.querySelectorAll<HTMLElement>(g)].filter(e => e.offsetParent) : [];
  if (want.length!==glowing.length || want.some((e,i) => e!==glowing[i] || !e.classList.contains('tutGlow'))){   // (a button kept by a panel written in place may have had its class written over: since v189)
    for (const e of glowing) if (!want.includes(e)) e.classList.remove('tutGlow');
    for (const e of want) e.classList.add('tutGlow');
    glowing=want;
  }
}

/** Every frame while the tutorial runs: the marker over the place the step is about. */
export function tutorialFrame(){
  if (!mark) return;
  const s=client.tutorial && at>=0 ? STEPS[at] : undefined, t=s?.mark?.() ?? -1;
  if (t<0 || met){ mark.hidden=true; return; }
  const [x,y]=screenOf(t);
  mark.hidden=false; mark.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px)`;
  const r=region[t], name=s?.label?.() ?? (r ? RG.names[r] : '');
  txt(mark.firstElementChild as HTMLElement,name);   // (by the name given: in Russian the page holds it translated, and it was written again every frame)
}
export const tutorialStep = () => at;
export const tutorialSteps = () => STEPS.length;
