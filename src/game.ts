/* ---------- game flow: ties the simulation to this browser's screen ---------- */
import { TW, PLAYER, setPlayer, B_SMITHY, B_TOWER } from './core/constants';
import { flagCSS } from './render/flags';
import { fitChoice, available, randomRivals, handPicked } from './ui/nations';
import { clamp, fmt } from './core/util';
import { W, owner, isLand, pType } from './sim/state';
import { listen } from './sim/events';
import { newWorld, startMatch, bordersOn, queueCommand, tick } from './sim/sim';
import { client } from './client';
import { settlePlan } from './sim/naval';
import { cam, fitCam, focusOn } from './render/camera';
import { buildBase, paintAll, paintRoad, paintTile, repaint, sizeTerrain } from './render/terrain';
import { drawPlotAndNeighbours } from './render/sprites';
import { addFlash, fireBurst, gatePuff, addShot, addHit, dustPuff, addCorpse, floats, resetEffects } from './render/effects';
import { GOOD_NAME } from './sim/resources';
import { PW, isEurope, standardKingdoms, GAME_SPEED } from './core/constants';
import { resetStyles } from './render/style';
import { resetLabels, resetGhosts, noteBlow, noteSwing, noteArrow } from './render/render';
import { onStory } from './ui/story';
import { resetPeople } from './render/people';
import { resetSpeech, say, pick, LINES } from './render/speech';
import { regionName, RG, region } from './sim/regions';
import { beginPick, pickProblem, picking, pickLeft, cancelPick } from './sim/pick';
const RANKS = ['', 'Leader', 'General', 'Captain', 'Commander', 'Grand Marshal'];
import { setupBuildPanel, toggleBuildPanel } from './ui/build';
import { ui, log, toast, showHUD, checkEnd, onEliminated, onCapitalFell, onBuildingPlaced } from './ui/hud';
import { soldierMax } from './sim/population';
import { setupDiplomacy, resetDiplomacy, noteDeath } from './ui/diplomacy';
import './render/nature';   // (paints the cacti)
import { refreshResearch, closeResearch } from './ui/research';
import { closeArmy } from './ui/army';
import { closeNaval } from './ui/naval';
import { deselect } from './ui/command';
import { openExpandSea } from './ui/expand';
import { resetArmyNames } from './ui/armies';
import { TIER_NAME } from './sim/army';
import { R_CASTLE } from './sim/research';
import { TOPIC_NAME } from './sim/research';
import { TREATY_NAMES, T_TRADE, T_NAP, T_FED } from './sim/pacts';
import { settleProblem } from './sim/territory';
import { isPhone } from './ui/phone';
import { $ } from './ui/dom';

// what the simulation does, shown on screen
listen({
  tileChanged: (t,o) => { repaint(t); addFlash(t,o); },
  plotChanged: q => drawPlotAndNeighbours(q),
  roadBuilt: paintRoad,
  plotIgnited: q => { fireBurst(q); if (pType[q]===B_TOWER) drawPlotAndNeighbours(q); },   // its walls come down
  buildingPlaced: onBuildingPlaced,
  capitalFell: onCapitalFell,
  eliminated: onEliminated,
  roleChanged: gatePuff,
  towerShot: (x0,y0,x1,y1,kill,victim) => { addShot(x0,y0,x1,y1,kill); noteArrow(victim,x0,y0,x1,y1); },
  arrowShot: (x0,y0,x1,y1,kill,victim) => { addShot(x0,y0,x1,y1,kill,true); noteArrow(victim,x0,y0,x1,y1); },
  // "+5 wood" over your own plantations, quarries and mines when they deliver
  produced: (q,id,good,amount) => { if (id===PLAYER) floats.push({ x:(q%PW)*8+8, y:((q/PW)|0)*8-1, text:`+${amount}`, t0:performance.now(), c:GOOD_COL[good] }); },
  // war
  hit: (x,y,kill,victim,attacker) => { addHit(x,y,kill); noteBlow(victim,attacker); },
  swing: noteSwing,
  story: onStory,
  died: (x,y,o,id,kind,tier,starved) => {
    addCorpse(x,y,o,id,kind,tier,starved); noteDeath(id,o,kind);
    if (starved && o===PLAYER && performance.now()-starvedAt>30000){ starvedAt=performance.now(); log('Your beggars are dying in the streets: build houses, or improve them with a builders guild','bad'); }
  },
  occupied: paintTile,
  bldHit: dustPuff,
  invasionSails: (a,d,k) => {
    if (a===PLAYER) log(`${k} ship${k===1?'':'s'} sail with your armies for the coast of ${nm(d)}: they wait in line off it for your word`,'good');
    else if (d===PLAYER){ log(`${nm(a)} sails ${k} ship${k===1?'':'s'} for your coast! The landing zone is marked: send armies to it from the war bar`,'bad'); toast(`${nm(a)} invades by sea`); }
    else log(`${nm(a)} sails an invasion fleet for ${nm(d)}`);
  },
  shipBuilt: (o,_q) => { if (o===PLAYER){ log('A ship is ready in your harbour','good'); toast('Ship ready'); } },
  colonyBound: (o,_t) => { if (o===PLAYER) log('A ship sails with your settlers: the border begins where it lands','good'); },
  colonyFounded: (o,_t) => { if (o===PLAYER){ log('Your settlers land: your border spreads from there, and villagers can cross by boat','good'); toast('Settlers landed'); } },
  warBegan: (a,d) => {
    if (a===PLAYER) log(`Your soldiers muster to attack ${nm(d)}`,'good');
    else if (d===PLAYER){ log(`${nm(a)} has declared war on you!`,'bad'); toast(`${nm(a)} attacks you`); }
    else log(`${nm(a)} goes to war with ${nm(d)}`);
  },
  crisis: (a,d) => {
    if (a===PLAYER) log(`You declare war on ${nm(d)}: war in 40 s`,'good');
    else if (d===PLAYER){ log(`${nm(a)} declares war on you! War in 40 s`,'bad'); toast(`${nm(a)} declares war!`); }
    else log(`${nm(a)} declares war on ${nm(d)}`);
  },
  escalated: (a,d) => {
    if (a===PLAYER){ log(`War with ${nm(d)}!`,'good'); toast(`War with ${nm(d)}`); }
    else if (d===PLAYER){ log(`War with ${nm(a)}!`,'bad'); toast(`${nm(a)}: war!`); }
    else log(`${nm(a)} goes to war with ${nm(d)}`);
  },
  battle: (a,b,x,y) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER ? b : a; log(`Your army meets ${nm(o)}'s in battle`); floats.push({ x, y:y-8, text:'Battle!', t0:performance.now(), c:'#ffb27a' }); } },
  regionTaken: (r,by,from) => {
    const name=regionName(r);
    if (by===PLAYER && W.rOcc[r]===PLAYER){ log(`Your army brings down the flag of ${name}: it is occupied`,'good'); toast(`${name} taken`); }
    else if (from===PLAYER && W.rOcc[r]===by){ log(`${nm(by)} brings down your flag in ${name}: it is occupied`,'bad'); toast(`${name} lost`); }
    else if (by===PLAYER){ log(`Your flag flies again over ${name}`,'good'); toast(`${name} won back`); }
    else if (from===PLAYER) log(`${nm(by)} raises its flag again over ${name}`,'bad');
  },
  warWon: (a,d) => { if (a===PLAYER){ log(`You storm ${nm(d)}'s castle: the war is won, the kingdom is yours`,'good'); toast('War won'); } else if (d===PLAYER){ log(`${nm(a)} storms your castle: the war is lost`,'bad'); toast('War lost'); } },
  armyOrdered: (o,_id,order,r) => { if (o!==PLAYER) return;
    if (order==='join') log(`An army of yours joins another in ${regionName(r)}: they stand and fight as one while they share it`);
    else if (order==='regroup') log(`The battle is over: an army that joined it moves to ${regionName(r)}`);
    else if (order==='garrison') log(`Your castle's garrison marches out to meet the siege`,'bad');
    else if (order==='retreat') log(`Your army falls back to ${regionName(r)}: it rallies for 30 s before it takes orders again`,'bad'); },
  armyLost: (o,_id,r) => { if (o===PLAYER) log(`Your army${r ? ` in ${regionName(r)}` : ''} has nobody left standing: what is left of it is at its barracks`,'bad'); },
  regionChanged: (r,o,prev) => { if (o===PLAYER && prev!==PLAYER && !W.rOcc[r]){ log(`${regionName(r)} is yours: your flag goes up over all of it`,'good'); } else if (prev===PLAYER && o!==PLAYER && o) log(`${regionName(r)} is now ${nm(o)}'s`,'bad'); },
  siege: (a,d,start) => {
    if (start){
      if (d===PLAYER){ log(`Your capital is under siege! ${nm(a)} has encircled it: your defenders fight to the bitter end`,'bad'); toast('Your capital is under siege'); }
      else if (a===PLAYER){ log(`The capital of ${nm(d)} is under siege! Its defenders are fighting to the bitter end`,'good'); toast(`${nm(d)}'s capital is under siege`); }
      else log(`The capital of ${nm(d)} is under siege by ${nm(a)}`);
    } else if (d===PLAYER) log('The siege of your capital is over','good');
    else if (a===PLAYER) log(`The siege of ${nm(d)}'s capital is over`);
  },
  deescalated: (a,d) => {
    if (a===PLAYER) log(`You take back your declaration of war on ${nm(d)}`);
    else if (d===PLAYER){ log(`${nm(a)} takes back its declaration of war`,'good'); toast(`${nm(a)} backs down`); }
    else log(`${nm(a)} takes back its declaration of war on ${nm(d)}`);
  },
  defending: (o,e,k) => {
    if (o===PLAYER) log(`${k} of your soldiers march to hold your border with ${nm(e)}`,'good');
    else if (e===PLAYER) log(`${nm(o)} sends ${men(k)} to its border with you`,'bad');
  },
  reserves: (o,e,k,call) => {
    if (o===PLAYER){ if (call){ log(`You call up ${k} militia: they march to the front with ${nm(e)}, paid as soldiers`,'good'); toast(`${k} militia called up`); } else log('Your reserves head home to patrol again'); }
    else if (e===PLAYER && call) log(`${nm(o)} calls up ${k} militia against you`,'bad');
  },
  armyHome: (a,d,why) => {
    if (a!==PLAYER) return;
    if (why==='cut'){ log(`The way to ${nm(d)} is blocked: your army turns back`,'bad'); toast(`Your attack on ${nm(d)} was cut off`); }
    else if (why==='done'){ log(`Your army has no border left with ${nm(d)} on that front: it is unassigned, back at its barracks`,'good'); toast('An army finished its front'); }
  },
  armyGone: (a,d,why) => { if (a===PLAYER && why==='lost') log(`Your army in ${nm(d)} has been wiped out`,'bad'); },
  peaceOffered: (from,to) => {
    if (to!==PLAYER) return;
    if (W.offerKind[from*W.M+to]===3){ log(`${nm(from)} demands its independence: grant it from the war bar, or fight on`,'bad'); toast(`${nm(from)} demands independence`); }
    else if (W.offerKind[from*W.M+to]===4){ log(`${nm(from)} demands your submission: accept it from the war bar, or fight on`,'bad'); toast(`${nm(from)}'s ultimatum`); }
    else if (W.offerKind[from*W.M+to]===2){ log(`${nm(from)} demands its war goals: give them up from the war bar, or fight on`,'bad'); toast(`${nm(from)} demands its war goals`); }
    else { log(`${nm(from)} offers white peace: accept it from the war bar`,'good'); toast(`${nm(from)} offers white peace`); }
  },
  peaceRefused: (from,to) => { if (from===PLAYER) toast(`${nm(to)} refuses peace: they think they can win`); },
  peaceMade: (a,b) => { if (a===PLAYER || b===PLAYER) log(`Peace with ${nm(a===PLAYER?b:a)}`,'good'); else log(`${nm(a)} and ${nm(b)} make peace`); },
  allied: (a,b) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER?b:a; log(`${nm(o)} is now your ally: your soldiers may cross each other's land`,'good'); toast(`Alliance with ${nm(o)}`); } },
  allyRefused: (a,_b,why) => { if (a===PLAYER) toast(why); },
  treatyProposed: (from,to,kind) => { if (to===PLAYER){ log(`${nm(from)} proposes a ${TREATY_NAMES[kind]}: answer it over the war bar`,'good'); toast(`${nm(from)} proposes a ${TREATY_NAMES[kind]}`); } },
  treatyRefused: (from,to,_kind,why) => { if (from===PLAYER) toast(why); },
  treatyMade: (a,b,kind) => {
    if (a!==PLAYER && b!==PLAYER){ if (kind===T_FED) log(`${nm(b)} becomes the protectorate of ${nm(a)}`); return; }
    const o=a===PLAYER ? b : a;
    if (kind===T_TRADE){ log(`Trade agreement with ${nm(o)}: every 60 s each of you gets 15% of what the other made`,'good'); toast(`Trade with ${nm(o)}`); }
    else if (kind===T_NAP){ log(`Non-aggression pact with ${nm(o)}: no claims either way for 3 minutes`,'good'); toast(`Pact with ${nm(o)}`); }
    else if (kind===T_FED){ if (a===PLAYER){ log(`${nm(b)} is your protectorate`,'good'); toast(`${nm(b)}: your protectorate`); } else { log(`You are ${nm(a)}'s protectorate`,'bad'); toast(`Protectorate of ${nm(a)}`); } }
  },
  treatyEnded: (a,b,kind) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER ? b : a; log(a===PLAYER ? `You end your ${TREATY_NAMES[kind]} with ${nm(o)}` : `${nm(o)} ends its ${TREATY_NAMES[kind]} with you`, a===PLAYER ? undefined : 'bad'); } },
  traded: (a,b,toA,toB) => { if (a===PLAYER || b===PLAYER){ const got=a===PLAYER ? toA : toB, o=a===PLAYER ? b : a; log(`Trade with ${nm(o)}: you receive ${got.map((k,g) => `${Math.floor(k)} ${['wood','stone','copper'][g]}`).join(', ')}`,'good'); } },
  called: (to,from,_a,_d,defend) => { if (to===PLAYER){ log(defend ? `${nm(from)} calls you to defend it` : `${nm(from)} calls you to join its war`, defend ? 'bad' : 'good'); toast(`${nm(from)} calls you to arms`); } },
  callAnswered: (to,from,yes) => { if (from===PLAYER) log(yes ? `${nm(to)} answers your call to arms` : `${nm(to)} will not join you`, yes ? 'good' : 'bad'); },
  joined: (o,side,a,d) => { const e=side===a ? d : a; if (o===PLAYER){ log(`You join ${nm(side)} against ${nm(e)}`,'good'); } else if (e===PLAYER){ log(`${nm(o)} joins ${nm(side)} against you`,'bad'); toast(`${nm(o)} joins against you`); } else if (side===PLAYER) log(`${nm(o)} joins you against ${nm(e)}`,'good'); },
  joinedWar: (o,e) => { if (o===PLAYER) log(`At war with ${nm(e)} beside your ally`,'bad'); },
  traitor: (o,from,cut) => {
    const why=cut ? `turned on ${nm(from)} within a minute of cutting your ties` : `left ${nm(from)} to its fate`;
    if (o===PLAYER){ log(`You ${why}: faction traitor (2 min)`,'bad'); toast('Faction traitor'); }
    else log(cut ? `${nm(o)} turns on ${nm(from)} right after cutting their ties: a faction traitor` : `${nm(o)} leaves its ally ${nm(from)} to its fate: a faction traitor`, from===PLAYER ? 'bad' : undefined);
  },
  independence: (p,l) => { if (p===PLAYER){ log(`You rise against ${nm(l)}: independence war`,'bad'); toast('Independence war'); } else if (l===PLAYER){ log(`${nm(p)} rises against you!`,'bad'); toast(`${nm(p)} rises against you`); } else log(`${nm(p)} rises against its overlord ${nm(l)}`); },
  independenceEnded: (p,l,free) => { if (p===PLAYER) log(free ? `You are free of ${nm(l)}: the independence war is won` : `The rising is over: you are ${nm(l)}'s protectorate again`, free ? 'good' : 'bad'); else if (l===PLAYER) log(free ? `${nm(p)} is free of you: it has won its independence` : `${nm(p)} is your protectorate again`, free ? 'bad' : 'good'); else log(free ? `${nm(p)} wins its independence from ${nm(l)}` : `${nm(p)}'s rising against ${nm(l)} fails`); },
  boatSails: (o,r) => { if (o===PLAYER) log(`Your settlers set out by boat for ${RG.names[r] ?? 'the island'}: they settle it once they land`); },
  boatLanded: (o,r,ok) => { if (o===PLAYER) log(ok ? `Settlers land on ${RG.names[r] ?? 'the island'}` : `Boat turns back: ${RG.names[r] ?? 'the island'} is full`, ok ? 'good' : undefined); },
  embassyMoved: (o,p) => { if (o===PLAYER) log(`Your embassy for ${nm(p)} was taken: another of your embassies serves ${nm(p)} now`); },
  tiesLapsed: (o,p) => { if (o===PLAYER){ log(`Embassy for ${nm(p)} lost: treaties over`,'bad'); toast(`Ties with ${nm(p)} lost`); } else if (p===PLAYER) log(`${nm(o)} lost its embassy for you: your treaties with it are over`,'bad'); },
  tiesCut: (a,b) => { if (a===PLAYER) log(`Ties with ${nm(b)} cut (no hostility for 1 min)`); else if (b===PLAYER){ log(`${nm(a)} cuts its diplomatic ties with you: every treaty between you is over`,'bad'); toast(`${nm(a)} cuts ties`); } },
  independent: (p,l) => { if (p===PLAYER){ log(`${nm(l)} would not defend you: you are free of its federation`,'good'); toast('Independent'); } else if (l===PLAYER) log(`${nm(p)} is free of your federation: you did not defend it`,'bad'); },
  approvalAsked: (l,p,d) => { if (l===PLAYER){ log(`${nm(p)} asks to attack ${nm(d)}`); toast(`${nm(p)} asks for war`); } else if (p===PLAYER) log(`Your declaration of war on ${nm(d)} waits for ${nm(l)}'s approval`); },
  approvalAnswered: (l,p,d,yes) => { if (p===PLAYER) log(yes ? `${nm(l)} approves your war on ${nm(d)}` : `${nm(l)} refuses your war on ${nm(d)}`, yes ? 'good' : 'bad'); },
  allianceBroken: (a,b) => { if (b===PLAYER) log(`${nm(a)} broke your alliance`,'bad'); },
  counterReady: (o,e) => { if (o===PLAYER){ log(`Your land is free of ${nm(e)}: your army is ready to counter-attack`,'good'); toast('Ready to counter-attack'); } },
  // research and the builders guild
  researched: (o,topic,tier) => {
    if (topic===R_CASTLE){ const n=W.nations[o]; if (n.capTile>=0) drawPlotAndNeighbours(n.capPlot); }   // the castle is rebuilt at once
    if (o===PLAYER){ log(`Your scholars reach ${TOPIC_NAME[topic].toLowerCase()} tier ${tier}: ${TIER_NEWS[topic][tier]}`,'good'); toast(`${TOPIC_NAME[topic]} tier ${tier}`); } refreshResearch(); },
  upgraded: (q,o,tier) => { dustPuff(q); if (o===PLAYER) floats.push({ x:(q%PW)*8+4, y:((q/PW)|0)*8-1, text: tier===3 ? 'Manor' : 'Stone house', t0:performance.now(), c:'#f0e6c8' }); },
  builderHired: (q,o,replaced) => { if (o===PLAYER && replaced) log(pType[q]===B_SMITHY ? 'A villager takes up the fallen smith\'s hammer' : 'A villager takes up the fallen builder\'s tools at the guild'); },
  forged: (q,o,tier) => { if (o===PLAYER) floats.push({ x:(q%PW)*8+4, y:((q/PW)|0)*8-1, text:tier===1 ? 'Padded armour' : `Armour ${TIER_NAME[tier]}`, t0:performance.now(), c:'#dfe6ec' }); },
  deserted: (o,x,y,tier,gold) => {
    if (o!==PLAYER) return;
    log(gold ? `Unpaid, a soldier lays down his arms; his armour is scrapped for ${gold} gold` : 'Unpaid, a soldier lays down his arms and goes back to work','bad');
    floats.push({ x, y:y-6, text: gold ? `+${gold} gold` : 'Deserted', t0:performance.now(), c: gold ? '#ffe27a' : '#ff9a8a' });
  },
  armored: (id,x,y,tier) => { gatePuff(x,y-2,1); if (W.humans.find(h => h.id===id)?.o===PLAYER) floats.push({ x, y:y-6, text:tier===1 ? 'Padded armour' : `Armour ${TIER_NAME[tier]}`, t0:performance.now(), c:'#dfe6ec' }); },
  // an army's leader gives his orders aloud, and the log tells of those that matter to you
  order: (kind,a,d,rank,id,x,y) => {
    const r=rank ? RANKS[rank].toLowerCase() : 'army';
    if (kind==='fell' || kind==='slain'){
      // whoever is nearest cries it out
      let best=-1, bd=40*40; for (const h of W.humans) if (h.o===a && h.kind===1 && h.hp>0 && h.id!==id){ const e=(h.x-x)**2+(h.y-y)**2; if (e<bd){ bd=e; best=h.id; } }
      if (best>=0) say(best,`The ${r} has fallen!`);
    } else if (LINES[kind]) say(id,pick(LINES[kind]));
    const t=ORDER_LOG[kind]; if (!t) return;
    if (a===PLAYER){ const [text,mood]=t.mine(r,nm(d)); log(text,mood); if (kind==='fell' || kind==='slain' || kind==='ready') toast(text.split(':')[0]); }
    else if (d===PLAYER && t.theirs){ const [text,mood]=t.theirs(r,nm(a)); log(text,mood); }
  },
  annexed: (loser,winner) => { if (winner===PLAYER){ log(`You took the castle of ${nm(loser)}: its land and people are yours`,'good'); toast(`${nm(loser)} is yours`); } },
});
const GOOD_COL=['#e9b26a','#dcd6cc','#ffa060'];
type Mood = 'good' | 'bad' | undefined;
const ORDER_LOG: Record<string, { mine: (r: string, foe: string) => [string, Mood]; theirs?: (r: string, foe: string) => [string, Mood] }> = {
  guard: { mine: (r,f) => [`Your ${r} holds your border with ${f}`,'good'] },
  ready: { mine: (r,f) => [`Your ${r} stands ready on the border of ${f}: give the word in the war bar`,'good'],
           theirs: (_r,f) => [`An army of ${f} masses on your border`,'bad'] },
  assault: { mine: (r,f) => [`Your ${r} gives the order: into ${f}, attack!`,'good'],
             theirs: (r,f) => [`${f}'s ${r} attacks along the front`,'bad'] },
  hold: { mine: (r,f) => [`Your ${r} halts and holds the front against ${f}`,undefined],
          theirs: (_r,f) => [`${f}'s army halts and holds the front`,'good'] },
  fell: { mine: (r,f) => [`Your ${r} has fallen: his soldiers fight on against ${f} without him`,'bad'],
          theirs: (r,f) => [`You killed the ${r} of ${f}'s army: its soldiers fight on leaderless`,'good'] },
  slain: { mine: (r,f) => [`Your ${r} has fallen fighting ${f}`,'bad'],
           theirs: (r,f) => [`You killed the ${r} of ${f}'s army`,'good'] },
};
const TIER_NEWS=[['','','your builders guild can raise stone houses','your builders guild can raise manors'],['','','each villager pays 0.2 gold a second','each villager pays 0.3 gold a second'],
  ['','','your blacksmith can forge reinforced armour','your blacksmith can forge heavy armour'],
  ['','','your builders can rebuild watchtowers stronger','your builders can rebuild watchtowers into keeps'],
  ['','','your castle is rebuilt into a fortress','your castle is rebuilt into a citadel'],
  ['','','plantations, quarries and copper mines side by side join in pairs','plantations, quarries and copper mines join in squares of four']];
const nm = (id: number) => W.nations[id]?.name ?? 'Someone';
let starvedAt=-1e9;   // when the log last told of beggars dying of want
const men = (k: number) => `${k} soldier${k===1 ? '' : 's'}`;
/** The maps, in the order New map goes through them. */
export const MAPS: { name: string; map: string; seed?: number }[] = [
  { name:'Emberland', map:'gen', seed:4242 },   // one landmass, small
  { name:'Europe', map:'europe-s' },            // the real continent (the smaller of the two drawn)
];
/** Starts afresh on the current map (MAPS), or with `seed`, on a map generated from it (or on `map`, from that seed: online). */
export function newGame(seed?: number, map?: string){
  const m=MAPS[client.mapIndex];
  cancelPick();
  if (seed!==undefined) newWorld(seed,map);
  else newWorld(m.seed ?? (Math.random()*2147483647)|0, m.map);
  $('mapName').textContent=`${m.name} · ${client.mapIndex+1}/${MAPS.length}`;
  fitChoice();
  ui.banner.textContent = W.map==='gen' ? 'Tap open land to found your capital' : 'Tap open land to found your capital: you play the country whose capital is nearest';
  resetStyles(); resetLabels(); resetEffects(); resetGhosts(); resetPeople(); resetSpeech();
  toggleBuildPanel(false); resetDiplomacy(); resetArmyNames(); closeResearch(); closeArmy(); closeNaval(); deselect();
  client.overShown=false; client.lastVillageLog=-99; client.paused=false;
  setSoldierShare(0);
  sizeTerrain();   // (the real-world maps are bigger: the picture's tiles are let go and made again as they come into view)
  buildBase(); paintAll();
  fitCam();
}

/** On to the next map of MAPS. */
export function nextMap(){ client.mapIndex=(client.mapIndex+1)%MAPS.length; newGame(); }

/** One simulation step plus the checks this client makes after it. */
export function step(){
  tick();
  if (W.tickN%10===5) checkEnd();
}

/** An online match begins (ui/online.ts): the world from the server's seed, this browser's kingdom `me`, every player's country in order
    (kingdoms 1, 2, ...), the bots after them; the 15 seconds of choosing, moved by the server's turns like the rest of the match. */
export function startOnline(seed: number, map: string, me: number, humans: string[], nicks: string[], rivals: number){
  const i=MAPS.findIndex(m => m.map===map); if (i>=0) client.mapIndex=i;
  client.online=true;
  newGame(seed,map);
  setPlayer(me);
  beginPick(humans,rivals,nicks);
  client.me=W.nations[me]?.code ?? client.me;
  $('intro').hidden=true; $('scrim').hidden=true; $('pause').hidden=true; $('leaveMatch').hidden=false;
  client.state='pick'; ui.banner.hidden=false; pickBanner();
  showHUD(false); fitCam();
}
/** The start card's button: the 15 seconds of choosing a starting region begin (sim/pick.ts), every kingdom choosing at once. */
export function startGame(){
  if (!client.me){ toast('Choose your country first'); return; }
  $('intro').hidden=true; $('scrim').hidden=true;
  if (!handPicked()) client.rivals=randomRivals();   // (the standard match: the rivals drawn at random, afresh for each game)
  beginPick(client.me, client.rivals.filter(c => c!==client.me), [client.name]);
  client.state='pick'; ui.banner.hidden=false; pickBanner();
  showHUD(false); fitCam();
}
/** The banner over the map while the regions are chosen: the time left, and the region you hold. */
export function pickBanner(){
  const P=picking; if (!P) return;
  const r=P.of[PLAYER], s=Math.ceil(pickLeft()/(GAME_SPEED*10));
  ui.banner.textContent=`Choose your starting region · ${s} s · ${r ? `yours: ${RG.names[r]} (click another to move)` : 'click a free region to claim it'}`;
}
/** A click on the map while the regions are chosen: claim that region (moving from the one held), if it is free and has room for a castle. */
export function pickClick(t: number){
  if (t<0) return;
  const r=region[t], why=pickProblem(PLAYER,r);
  if (why){ toast(why); return; }
  queueCommand({ type:'pick', nation:PLAYER, region:r });   // (taken on the next step: alone at once, online in the next turn, the same for everyone)
}
/** The time to choose is up (sim/match.ts advance founded every kingdom in its region): the game begins. */
export function finishPick(){
  enterPlay();
}

export function trySpawn(t: number){
  if (t<0) return;
  if (!startMatch(t, client.rivals.length ? client.rivals : standardKingdoms(W.map)-1, client.me || undefined, client.placement)){ toast('Pick open land away from water and mountains'); return; }
  enterPlay();
}
/** The match is under way: the panels for the player's kingdom, the camera on its castle. */
function enterPlay(){
  const me=W.nations[PLAYER];
  $('meName').textContent=me.name; $('meCrest').style.cssText=flagCSS(me.code);
  client.state='play'; ui.banner.hidden=true; showHUD(true);
  setupBuildPanel(); setupDiplomacy();
  if (!isPhone()) toggleBuildPanel(true,'resources');   // (the first plantation and quarry are free: the resource buildings are what the first minutes are for; on a phone it waits for a tap, the map first)
  focusOn(me.capTile, Math.max(cam.fitZ*2.2, 1.8*cam.dpr));
  log(`${me.name} is founded in ${RG.names[region[me.capTile]] ?? 'its region'}. Expand fast while the land is empty.`,'good');
}

/** Settling unclaimed land: spend `ratio` of the treasury pushing the border toward tile t.
    (Other kingdoms' land opens diplomacy.) */
export function playerAttack(t: number, ratio=0.4){
  const me=W.nations[PLAYER]; if (!me || !me.alive || t<0 || !isLand[t]) return;
  if (owner[t]){ const r=region[t]; if (!r || W.rOwner[r] || W.rOcc[r]) return; }   // (owned land: only in a region nobody controls yet, to settle the rest of it or outbid; since v113 this went nowhere)
  // the order always goes to the simulation, which has the final say; the checks here are only for feedback
  queueCommand({ type:'attack', nation:PLAYER, tile:t, ratio });
  { const r=region[t], why=r ? settleProblem(PLAYER,r) : bordersOn(PLAYER,0) ? null : 'Your border no longer touches unclaimed land'; if (why){ toast(why); return; } }
  const send=me.gold*ratio;
  if (send<2){ toast('Not enough gold yet'); return; }
  floats.push({x:(t%TW)*2+1, y:((t/TW)|0)*2, text:'−'+fmt(send)+' gold', t0:performance.now(), c:'#ffe27a'});
}

/** Naval settlement chosen in the settle menu: the next click on land is the coast the ship is to land on. */
export function startNavalSettle(){
  client.settling=1;
  ui.banner.textContent='Naval settlement: click the land to send a ship to (an island, or land within 10 tiles of the shore) · Esc to cancel'; ui.banner.hidden=false;
}
export function cancelNavalSettle(){ if (!client.settling) return; client.settling=0; ui.banner.hidden=true; }
/** The land clicked for the naval settlement: if a ship can reach it, the menu asks how much of the gold it carries. */
export function navalSettleAt(t: number, x: number, y: number){
  const me=W.nations[PLAYER]; if (!me || !client.settling) return;
  const plan=settlePlan(me,t);
  if (typeof plan==='string'){ toast(plan); return; }
  if (me.gold<2){ toast('Not enough gold yet'); cancelNavalSettle(); return; }
  cancelNavalSettle();
  openExpandSea(t,x,y);
}
/** A ship of the fleet takes `ratio` of the gold to the land at t, and the border begins where it lands. */
export function settleBySea(t: number, ratio: number){
  const me=W.nations[PLAYER]; if (!me) return;
  const send=me.gold*ratio; if (send<2){ toast('Not enough gold yet'); return; }
  queueCommand({ type:'colonize', nation:PLAYER, tile:t, ratio });
  floats.push({x:(t%TW)*2+1, y:((t/TW)|0)*2, text:'−'+fmt(send)+' gold', t0:performance.now(), c:'#ffe27a'});
}

/** Asks the kingdom to keep `v` (0..1) of its people as soldiers. */
export function setSoldierShare(v: number){
  const me=W.nations[PLAYER]; v=clamp(v,0,me && !me.draftAll ? Math.floor(soldierMax(me)*100)/100 : 1);   // (not past the free villagers, unless the lock is open)
  soldiersEl.value=String(Math.round(v*100)); $('soldiersVal').textContent=Math.round(v*100)+'%'; soldiersEl.style.setProperty('--fill',(v*100)+'%');
  if (W.nations[PLAYER]) queueCommand({ type:'soldiers', nation:PLAYER, share:v });
}
const soldiersEl=$('soldiers') as HTMLInputElement;

export function centerHome(){ const me=W.nations[PLAYER]; if (!me) return; const t=me.capTile>=0?me.capTile:(me.lty*TW+me.ltx); focusOn(t,Math.max(cam.zoom,cam.fitZ*2.2)); }
export function setPaused(p: boolean){ client.paused=p; $('pause').innerHTML = p ? '<svg viewBox="0 0 9 9"><path fill="currentColor" d="M2 1h1v1h1v1h1v1h1v1H5v1H4v1H3v1H2z"/></svg>' : '<svg viewBox="0 0 9 9"><path fill="currentColor" d="M2 1h2v7H2zM5 1h2v7H5z"/></svg>'; $('pause').setAttribute('aria-label',p?'Resume':'Pause'); if (p) toast('Paused'); }
