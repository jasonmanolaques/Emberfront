/* ---------- the tutorial's guide (since v161): a card that walks a new player through the whole game, one step at a time ----------
   The match is the tutorial map's (sim/tutmap.ts, set up by sim/tutorial.ts): the player in Hearthmoor, Varn beyond Marchfield. Each step
   says what to do and why, lights up the buttons that do it, points at the place on the map, and moves on when the thing is done (or the
   player reads on, for a step that only explains). The guide gives what a step needs (ducats, goods) so that no lesson waits on the economy,
   and moves Varn when the story wants it to. A step can be skipped: the guide then does it itself. All of it runs on this client alone: the
   tutorial is never online, so the guide may change the world between ticks. */
import { PLAYER, RS, TW, B_FARM, B_BARRACKS, B_ELITE, B_ARCHERY, B_SMITHY, B_RESEARCH, B_GUILD, B_PLANTATION, B_QUARRY } from '../core/constants';
import { W, pType, pSpan, pOwner, pCenter } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { RG, region, cedeRegion } from '../sim/regions';
import { units } from '../sim/army';
import { inCrisis, armyProblem, A_HOME, A_BATTLE } from '../sim/war';
import { R_GATHER, R_HOUSING, setStudy } from '../sim/research';
import { ELITES } from '../sim/elite';
import * as T from '../sim/tutorial';
import { client } from '../client';
import { setSoldierShare } from '../game';
import { cam, view, focusOn } from '../render/camera';
import { isPhone } from './phone';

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
const pickArmy = () => client.selected>=0 ? [] : ['#cmFold[aria-expanded="false"]', '#cmList button.ahead[data-act="sel"]'];   // (on a phone the panel starts folded: its ▸ first)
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
const story = { attacked: false, attackAt: 0, fought: false, recruit: true, lost: false, went: false, failed: false };

const STEPS: Step[] = [
  { title: 'Welcome to Ducat',
    text: () => `<p>You rule <b>${P().name}</b>, a young kingdom in <b>Hearthmoor</b>. To the east lies <b>Varn</b>.</p>
      <p>This guided match teaches the whole game: land, goods, people, soldiers, research and war. The game runs while you read. Nothing here can be lost, and <i>Skip step</i> does a step for you.</p>`,
    mark: () => flagTile(T.homeRegion()) },

  { title: 'Expand into new land',
    text: () => `<p>Land is bought with <b>ducats</b>. Click inside <b>Oakmere</b>, north-east of your castle, and choose how much of your treasury to send. Settlers take the land tile by tile: the more you send, the more they take.</p>`,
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

  { title: 'Resource buildings',
    text: () => `<p>Your kingdom makes 1 wood, 1 stone and 1 copper every 30 s by itself. Resource buildings make more.</p>
      <p>Open <b>Resources</b> in the build bar and place a <b>Plantation</b> (wood) and a <b>Stone quarry</b> (stone) on your land.</p>`,
    task: 'Build a plantation and a stone quarry',
    enter: () => { gift(B_PLANTATION); gift(B_QUARRY); },
    done: () => P().plantations>=1 && P().quarries>=1,
    glow: () => [cat('resources'), ...(P().plantations ? [] : [bld(B_PLANTATION)]), ...(P().quarries ? [] : [bld(B_QUARRY)])],
    skip: () => { if (!P().plantations) T.autoBuild(P(),B_PLANTATION); if (!P().quarries) T.autoBuild(P(),B_QUARRY); } },

  { title: 'Villagers and farms',
    text: () => `<p>Your people are <b>villagers</b>. They pay taxes, carry goods and build their own houses. A new villager arrives every few seconds while there is room, and each <b>farm</b> makes them come 3% faster.</p>
      <p>Open <b>Urban</b> and place two farms.</p>`,
    task: 'Build 2 farms',
    enter: () => gift(B_FARM,3),
    done: () => P().farms>=2,
    glow: () => [cat('urban'), bld(B_FARM)],
    after: 'More villagers mean more taxes, and more people who can become soldiers.',
    skip: () => { for (let i=P().farms;i<2;i++) T.autoBuild(P(),B_FARM); } },

  { title: 'Barracks',
    text: () => `<p>Soldiers are villagers who have been drafted. Open <b>Military</b> and place a <b>Barracks</b>. It holds 5 levy spearmen: cheap, trained in a moment, 100 HP and paid 0.2 ducats a second.</p>`,
    task: 'Build a barracks',
    enter: () => gift(B_BARRACKS),
    done: () => T.plainBarracks(PLAYER).length>=1,
    glow: () => [cat('military'), bld(B_BARRACKS)],
    skip: () => T.autoBuild(P(),B_BARRACKS) },

  { title: 'Professional soldiers',
    text: () => `<p>Holding <b>Hearthmoor</b> and <b>Oakmere</b> together unlocks the <b>${hoplites()}</b>, professional heavy infantry. Place a <b>${hoplites()} barracks</b> (Military), <b>touching your barracks</b>.</p>
      <p>A ${hoplite()} trains in <b>30 s</b> instead of a moment and is paid 0.5 a second. In return he has <b>200 HP</b> and a heavier blow.</p>
      <p>Every soldier is a villager who no longer works or pays taxes. A few good soldiers cost your economy far less than a crowd of poor ones: <b>quality saves population</b>.</p>`,
    task: `Build a ${hoplites()} barracks`,
    enter: () => gift(B_ELITE,1,T.TUT_ELITE),
    done: () => T.eliteBarracks(PLAYER).length>=1,
    glow: () => [cat('military'), eliteBtn(T.TUT_ELITE)],
    skip: () => T.autoBuild(P(),B_ELITE,T.plainBarracks(PLAYER),T.TUT_ELITE) },

  { title: 'Conscription',
    text: () => `<p>Barracks stay empty until you draft people. Drag the <b>Conscription</b> slider in the bottom bar to the right.</p>
      <p>The mark on the slider is the share that fills every barracks; 🔒 snaps the slider to it and keeps it there. Drafting costs income: at 100% you lose half of it, because those hands stop working.</p>`,
    task: `Train 4 spearmen and 1 ${hoplite()}`,
    done: () => { const c=counts(); return c.levy>=4 && c.elite>=1; },
    glow: () => P().soldierShare>0.05 ? [] : ['#soldiers', '#soldierLock'],
    after: 'Your first soldiers stand ready in their barracks. While they are at home, they rest inside.',
    skip: () => setSoldierShare(0.5) },

  { title: 'Moving an army',
    text: () => `<p>Each barracks is an <b>army</b>. Pick yours in the <b>Armies</b> panel, then ${orders} inside <b>Oakmere</b> to station it there.</p>
      <p>${orders==='tap' ? 'Tap' : 'Right-click'} your own land to station an army, or an enemy region to attack it.</p>`,
    task: 'Station an army in Oakmere',
    done: () => mine().some(x => x.goal===T.firstRegion() && x.mode!==A_HOME),
    glow: pickArmy,
    mark: () => flagTile(T.firstRegion()),
    skip: () => order('station',T.firstRegion()) },

  { title: 'The blacksmith',
    text: () => `<p>A <b>Blacksmith</b> (Military) forges armour for the barracks near him. Padded armour gives a spearman +20 HP. He makes one piece every 20 s and hangs it on the barracks' racks.</p>
      <p>Place a blacksmith <b>close to your barracks</b>. Soldiers put armour on when they come home, so then press <b>Home</b> on your army.</p>`,
    task: 'Get padded armour onto a spearman',
    enter: () => gift(B_SMITHY),
    done: () => W.humans.some(h => h.o===PLAYER && h.pad && h.hp>0),
    glow: () => P().smithies ? (out().length ? ['#cmList button[data-act="home"]'] : []) : [cat('military'), bld(B_SMITHY)],
    after: 'Better gear keeps your soldiers alive, and every man who survives is a villager you keep.',
    skip: () => { if (!P().smithies) T.autoBuild(P(),B_SMITHY,T.mainUnit()?.plots ?? []); order('return'); } },

  { title: 'Research',
    text: () => `<p>A <b>Research station</b> (Society) has a scholar who earns research points. Build one, then open <b>Research</b> (the button in the Society menu, or click the station) and choose <b>Resource gathering</b>.</p>
      <p>Research runs 10× faster in this tutorial.</p>`,
    task: 'Research Resource gathering to tier II',
    enter: () => gift(B_RESEARCH),
    done: () => P().tier[R_GATHER]>=2,
    glow: () => P().labs ? (P().study===R_GATHER ? [] : ['#openResearch', '#rGather']) : [cat('society'), bld(B_RESEARCH)],
    skip: () => { if (!P().labs) T.autoBuild(P(),B_RESEARCH); setStudy(P(),R_GATHER); P().tier[R_GATHER]=2; P().xp[R_GATHER]=0; } },

  { title: 'Buildings in modules',
    text: () => `<p>With Resource gathering, buildings of a kind can <b>join</b>. Place a second <b>Plantation</b> right beside your first, to its left or right with edges touching. The two become one plantation that makes <b>3 wood</b> every 30 s instead of 1 + 1.</p>
      <p>At tier III, four in a square make 8.</p>`,
    task: 'Join two plantations',
    enter: () => gift(B_PLANTATION,2),
    done: () => P().blds.some(q => pType[q]===B_PLANTATION && pSpan[q]>=1),
    glow: () => [cat('resources'), bld(B_PLANTATION)],
    mark: () => plotTile(firstOf(B_PLANTATION)),
    skip: () => T.autoBuild(P(),B_PLANTATION,P().blds.filter(q => pType[q]===B_PLANTATION)) },

  { title: 'One army from many barracks',
    text: () => `<p>Barracks join too. Modules that touch (left, right, above or below) are one barracks with <b>one army</b>, up to 100 men. Each module adds 5 places.</p>
      <p>Place another <b>Barracks</b> and an <b>Archer barracks</b> touching the barracks you have.</p>`,
    task: 'Grow one army to 3 modules, with archers',
    enter: () => { gift(B_BARRACKS); gift(B_ARCHERY); },
    done: () => (units[PLAYER] ?? []).some(u => u.plots.length>=3 && u.archCap>=5),
    glow: () => [cat('military'), bld(B_BARRACKS), bld(B_ARCHERY)],
    mark: () => { const u=T.mainUnit(); return u ? plotTile(u.plots[0]) : -1; },
    after: 'One bigger army instead of several small ones: it fights as one, and its archers shoot over its spearmen.',
    skip: () => { const u=T.mainUnit(), p=u?.plots ?? [], arch=!!u && u.archCap>=5; if (!arch) T.autoBuild(P(),B_ARCHERY,p); if (p.length+(arch ? 0 : 1)<3) T.autoBuild(P(),B_BARRACKS,p); } },

  { title: 'How an army forms up',
    text: () => `<p>In battle an army lines up by <b>priority</b>, front to back:</p>
      <ol class="tgList"><li><b>Spearmen</b> (and ${hoplites()}) hold the front</li><li><b>Pikes</b> stand behind them</li><li><i>(kept for units to come)</i></li><li><b>Archers</b> at the back</li><li>a capital's <b>castle</b> is fought last</li></ol>
      <p>Rows are 10 men wide. The two archer rows nearest the front shoot over the fight. The formation is automatic: you choose what your army is made of.</p>` },

  { title: 'Better houses',
    text: () => `<p>Villagers build their own houses, with 1 bed each. Research <b>Housing</b> to tier II, then build a <b>Builders guild</b> (Urban). Its builders upgrade houses to 2 beds (3 at tier III), for 3 wood and 3 stone each.</p>
      <p>More beds mean room for more people, and every bed also brings new villagers a little faster.</p>`,
    task: 'Housing tier II and a builders guild',
    enter: () => { gift(B_GUILD); T.topUp(P(),P().gold,[P().stock[0]+30,P().stock[1]+30,P().stock[2]]); },
    done: () => P().tier[R_HOUSING]>=2 && P().guilds>=1,
    glow: () => P().tier[R_HOUSING]<2 ? (P().study===R_HOUSING ? [] : ['#openResearch', '#rHousing', cat('society')]) : P().guilds ? [] : [cat('urban'), bld(B_GUILD)],
    after: 'Watch the builders walk out: houses grow a storey as they are upgraded.',
    skip: () => { P().tier[R_HOUSING]=Math.max(2,P().tier[R_HOUSING]); P().xp[R_HOUSING]=0; if (!P().guilds) T.autoBuild(P(),B_GUILD); } },

  { title: 'Declaring war',
    text: () => `<p>Varn holds <b>Marchfield</b>, on your border. Click Varn's land (or Varn on the kingdoms board), press <b>War</b> and confirm.</p>
      <p>A declaration begins with a <b>30-second crisis</b> while both sides make ready. Then it is war.</p>`,
    task: 'Declare war on Varn',
    enter: () => { if (P().soldierShare<0.5) setSoldierShare(0.5); },
    done: () => inCrisis(PLAYER,T.TUT_RIVAL) || !!W.wars[PLAYER*M()+T.TUT_RIVAL],
    glow: () => ['#dWar', '#wpGo'],
    mark: () => flagTile(T.borderRegion()),
    skip: () => queueCommand({ type:'declare', nation:PLAYER, target:T.TUT_RIVAL }) },

  { title: 'Troops to the border',
    text: () => `<p>Varn is raising an army. Use the crisis to move yours up: pick it in the Armies panel and ${orders} <b>Oakmere</b>, or press <b>Deploy</b>.</p>
      <p>An army that holds its ground for 10 s <b>digs in</b>: +15% strength until it attacks.</p>`,
    task: 'Have your army in the field when war begins',
    enter: () => { T.rivalArms(T.menOf(PLAYER)>=18 ? 2 : 1); },   // (Varn's army: about half of yours, so that the battle is yours to win)
    done: () => !!W.wars[PLAYER*M()+T.TUT_RIVAL] && out().length>0,
    glow: () => out().length ? [] : [...pickArmy(), '#cmList button[data-act="deploy"]'],
    mark: () => flagTile(T.firstRegion()),
    skip: () => order('station',T.firstRegion()) },

  { title: 'Capturing a region',
    text: () => `<p>War! With your army in hand, ${orders} <b>Marchfield</b> to attack it. An army alone in an enemy region pulls the enemy flag down in 10 s and <b>occupies</b> the region.</p>`,
    task: 'Occupy Marchfield',
    done: () => W.rOcc[T.borderRegion()]===PLAYER,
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
    glow: () => W.armies.some(x => x.o===PLAYER && x.mode===A_BATTLE) ? ['#cmList button[data-act="reinforce"]'] : [],
    mark: () => flagTile(T.borderRegion()),
    after: "Varn's army is beaten. Your survivors heal at home, slowly on the march, never in battle." },

  { title: 'The siege',
    text: () => `<p><b>Varnholt</b> is Varn's capital. A capital has no flag to pull down: it must be <b>besieged</b>. ${orders==='tap' ? 'Tap' : 'Right-click'} Varnholt with your army in hand.</p>
      <p>The castle's garrison sallies out to meet you. Beat it, and your men storm the walls. When the castle falls, the kingdom falls with it.</p>
      <p>Press <b>Reinforce</b> first if men are waiting at your barracks.</p>${story.failed ? `<p class="tgWarn">Your army was driven off. Let your barracks fill up, then march on Varnholt again.</p>` : ''}`,
    task: 'Take Varnholt',
    enter: () => { story.recruit=false; story.went=false; story.failed=false; T.thinGarrison(4); },
    tick: () => {
      if (out().some(x => x.goal===T.enemyRegion())) story.went=true;
      else if (story.went && !out().length){ story.went=false; story.failed=true; T.thinGarrison(3); show(); }   // (beaten back: the way on is shown, and the castle's garrison stays thin)
    },
    glow: () => mine().some(x => x.mode!==A_HOME && !armyProblemFree(x.id)) ? ['#cmList button[data-act="reinforce"]'] : [],
    done: () => !R()?.alive,
    mark: () => R()?.capTile ?? -1,
    skip: () => order('attack',T.enemyRegion()) },

  { title: 'Victory!',
    text: () => `<p>Varn has fallen. You have played the whole game: land and regions, goods and modules, villagers and houses, levy and professionals, gear and research, and war from declaration to siege.</p>
      <p>A real match has many kingdoms doing all of this at once. Good luck!</p>` },
];
const LAST = STEPS.length-1;
const WAR_FROM = STEPS.findIndex(s => s.title==='Declaring war');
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
  card.querySelector<HTMLButtonElement>('.tgQuit')!.onclick=() => { if (confirm('Leave the tutorial?')) location.reload(); };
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
  if (at===LAST){ sk.hidden=false; sk.textContent='Keep playing'; sk.onclick=() => { card!.hidden=true; document.body.classList.remove('tut'); clearGlow(); if (mark) mark.hidden=true; client.tutorial=false; }; }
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
  card!.hidden=false; document.body.classList.add('tut'); story.attacked=false; story.fought=false; story.recruit=true;
  go(0);
}

/** Every fifth of a second while the tutorial runs: Varn's part, the gifts, the step's check, the lit buttons. */
export function updateTutorial(){
  if (!client.tutorial || at<0 || !card) return;
  const s=STEPS[at], me=P(); if (!me) return;
  if (at>=PAY_FROM && me.gold<150) T.topUp(me,150);   // (a war chest: unpaid soldiers desert, and the tutorial is not about that)
  if (at>=WAR_FROM && story.recruit && !story.attacked) T.rivalUpkeep();   // (Varn fills its barracks until its army marches; then it has only its garrison)
  else if (at>=WAR_FROM && R()?.alive){ R().soldierShare=0; R().gold=Math.max(R().gold,2000); }
  s.tick?.();
  if (isPhone()){   // (on a phone the card sits under whatever is along the top: the goods, a war's banner)
    let top=0; for (const id of ['#me', '#topbar', '#wars']){ const e=document.querySelector<HTMLElement>(id); if (!e || !e.offsetParent) continue; const r=e.getBoundingClientRect(); if (r.height && r.top<innerHeight*0.4) top=Math.max(top,r.bottom); }
    const v=`${Math.round(top+8)}px`; if (card.style.top!==v) card.style.top=v;
  } else if (card.style.top) card.style.top='';
  if (s.task && !met && s.done?.()){ met=true; show(); if (!s.after && at<LAST) setTimeout(() => { if (STEPS[at]===s && met) next(); },1400); }
  // the buttons to light: looked up afresh each time (a panel opens, a list is redrawn), changed only where they differ
  const g=(s.glow?.() ?? []).join(','), want=g ? [...document.querySelectorAll<HTMLElement>(g)].filter(e => e.offsetParent) : [];
  if (want.length!==glowing.length || want.some((e,i) => e!==glowing[i])){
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
  const r=region[t], name=r ? RG.names[r] : '';
  const sp=mark.firstElementChild as HTMLElement; if (sp.textContent!==name) sp.textContent=name;
}
export const tutorialStep = () => at;
export const tutorialSteps = () => STEPS.length;
