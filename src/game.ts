/* ---------- game flow: ties the simulation to this browser's screen ---------- */
import { TW, S, PLAYER, setPlayer, B_SMITHY, B_TOWER } from './core/constants';
import { flagCSS } from './render/flags';
import { fitChoice, available, randomRivals, handPicked } from './ui/nations';
import { clamp, fmt } from './core/util';
import { W, owner, isLand, pType, tickState } from './sim/state';
import { listen } from './sim/events';
import { newWorld, startMatch, bordersOn, queueCommand, tick, tickSteps } from './sim/sim';
import { client, tickClock } from './client';
import { settlePlan } from './sim/naval';
import { cam, fitCam, focusOn } from './render/camera';
import { buildBase, paintAll, paintRoad, queueRepaint, queuePaint, sizeTerrain } from './render/terrain';
import { drawPlotAndNeighbours, queuePlot } from './render/sprites';
import { addFlash, fireBurst, gatePuff, addShot, addHit, dustPuff, addCorpse, floats, resetEffects } from './render/effects';
import { GOOD_NAME } from './sim/resources';
import { PW, isEurope, standardKingdoms, GAME_SPEED } from './core/constants';
import { resetStyles } from './render/style';
import { recolour } from './render/recolour';
import { resetLabels, resetGhosts, noteBlow, noteSwing, noteArrow, noteSplat, noteGun, arrowMs, noteOwnerChange, fallDeath } from './render/render';
import { hurtOf } from './render/deathcause';
import { PJ_ARROW, PJ_BULLET, PJ_STONE, PJ_JAVELIN, PJ_BOLT } from './render/effects';
import { ELITES } from './sim/elite';
const PROJ: Record<string, number> = { musket:PJ_BULLET, sling:PJ_STONE, javelin:PJ_JAVELIN, crossbow:PJ_BOLT };
import { humanById } from './sim/war';
import { onStory } from './ui/story';
import { resetPeople, spriteTier } from './render/people';
import { resetSpeech, say, pick, LINES } from './render/speech';
import { regionName, RG, region } from './sim/regions';
import { beginPick, pickProblem, picking, pickLeft, cancelPick, type MatchRules } from './sim/pick';
import { advance } from './sim/match';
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
import { TREATY_NAMES, T_TRADE, T_FED } from './sim/pacts';
import { settleProblem } from './sim/territory';
import { TUT_SEED, TUT_MAP } from './sim/tutmap';
import { startTutorial } from './sim/tutorial';
import { beginGuide } from './ui/tutorial';
import { leaveLobby } from './ui/online';
import { countryByCode } from './core/countries';
import { $, isPhone } from './ui/dom';
import { hush, S_DUCAT, sideOf } from './sim/grand';
import { resetGrandUI, herald } from './ui/grand';

// what the simulation does, shown on screen
listen({
  tileChanged: (t,o) => { queueRepaint(t); addFlash(t,o); noteOwnerChange(t); },   // (painted with the next frame, each tile once: since v187 at once, nine times over)
  plotChanged: q => queuePlot(q),   // (the same: drawn with the next frame, each building once)
  roadBuilt: paintRoad,
  plotIgnited: q => { fireBurst(q); if (pType[q]===B_TOWER) queuePlot(q); },   // its walls come down
  buildingPlaced: onBuildingPlaced,
  capitalFell: onCapitalFell,
  eliminated: onEliminated,
  roleChanged: gatePuff,
  towerShot: (x0,y0,x1,y1,kill,victim) => { addShot(x0,y0,x1,y1,kill); noteArrow(victim,x0,y0,x1,y1); if (kill) noteSplat(x1,y1,true,x0,y0,arrowMs(x0,y0,x1,y1)); },
  arrowShot: (x0,y0,x1,y1,kill,victim,by) => {   // (what flies is the shooter's weapon's: an arrow, a bullet, a stone, a javelin or a bolt; since v159)
    const h=by!==undefined && by>=0 ? humanById(by) : undefined, pj=h?.elite ? PROJ[ELITES[h.elite]?.skin.weapon ?? ''] ?? PJ_ARROW : PJ_ARROW;
    addShot(x0,y0,x1,y1,kill,true,pj); noteArrow(victim,x0,y0,x1,y1,pj); if (h) noteSwing(h.id,victim); if (pj===PJ_BULLET) noteGun(x0,y0,x1,y1);   // (he looses: turned to his mark, drawn back between shots; a gun smokes)
    if (kill) noteSplat(x1,y1,true,x0,y0,arrowMs(x0,y0,x1,y1,pj));
  },
  // "+5 wood" over your own plantations, quarries and mines when they deliver
  produced: (q,id,good,amount) => { if (id===PLAYER) floats.push({ x:(q%PW)*8+8, y:((q/PW)|0)*8-1, text:`+${amount}`, t0:performance.now(), c:GOOD_COL[good] }); },
  // war
  hit: (x,y,kill,victim,attacker) => {
    addHit(x,y,kill); noteBlow(victim,attacker);
    if (victim>=0){
      const a=humanById(attacker), m=a ? undefined : hurtOf(victim), late=m && m.t>performance.now() ? m.t-performance.now() : 0;   // (felled by a missile still in the air: its blood when it lands, thrown its way)
      noteSplat(x,y,kill,a ? a.x : m ? x-m.dx : x,a ? a.y-2 : m ? y-m.dy : y,late);
    }
  },
  swing: noteSwing,
  story: onStory,
  died: (x,y,o,id,kind,tier,starved,h) => {
    const t=h && kind===1 ? spriteTier(h) : tier, el=h && kind===1 ? h.elite : 0;
    // close up, he falls as whatever felled him would have him fall (render/deaths.ts), and lies where he fell; the wounded who die where they lie
    // (field medics) do not fall again
    if (W.wounded.some(w => w.id===id) || !fallDeath(x,y,o,id,kind,t,starved,el)) addCorpse(x,y,o,id,kind,t,starved,el);
    noteDeath(id,o,kind);
    if (starved && o===PLAYER && performance.now()-starvedAt>30000){ starvedAt=performance.now(); log('Your homeless are starving: build houses','bad'); }
  },
  occupied: queuePaint,
  bldHit: dustPuff,
  invasionSails: (a,d,k) => {
    if (a===PLAYER) log(`Your fleet sails for ${nm(d)}`,'good');
    else if (d===PLAYER){ log(`${nm(a)} invades by sea!`,'bad'); toast(`${nm(a)} invades by sea`); }
    else log(`${nm(a)} invades ${nm(d)} by sea`);
  },
  shipBuilt: (o,_q) => { if (o===PLAYER){ log('A ship is ready in your harbour','good'); toast('Ship ready'); } },
  colonyBound: (o,_t) => { if (o===PLAYER) log('Settlers set sail','good'); },
  colonyFounded: (o,_t) => { if (o===PLAYER){ log('Settlers landed','good'); toast('Settlers landed'); } },
  warBegan: (a,d) => {
    if (a===PLAYER) log(`Your soldiers muster to attack ${nm(d)}`,'good');
    else if (d===PLAYER){ log(`${nm(a)} has declared war on you!`,'bad'); toast(`${nm(a)} attacks you`); }
    else log(`${nm(a)} goes to war with ${nm(d)}`);
  },
  crisis: (a,d) => {
    if (a===PLAYER) log(`You declare war on ${nm(d)}: war in 30 s`,'good');
    else if (d===PLAYER){ log(`${nm(a)} declares war on you! War in 40 s`,'bad'); toast(`${nm(a)} declares war!`); }
    else log(`${nm(a)} declares war on ${nm(d)}`);
  },
  escalated: (a,d) => {
    if (a===PLAYER){ log(`War with ${nm(d)}!`,'good'); toast(`War with ${nm(d)}`); }
    else if (d===PLAYER){ log(`War with ${nm(a)}!`,'bad'); toast(`${nm(a)}: war!`); }
    else log(`${nm(a)} goes to war with ${nm(d)}`);
  },
  battle: (a,b,x,y) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER ? b : a; log(`Your army meets ${nm(o)}'s in battle`,undefined,Math.floor(y/S)*TW+Math.floor(x/S)); floats.push({ x, y:y-8, text:'Battle!', t0:performance.now(), c:'#ffb27a' }); } },
  regionTaken: (r,by,from) => {
    const name=regionName(r);
    const at=RG.flag[r] ?? -1;
    if (by===PLAYER && W.rOcc[r]===PLAYER){ log(`${name} occupied`,'good',at); toast(`${name} taken`); }
    else if (from===PLAYER && W.rOcc[r]===by){ log(`${nm(by)} occupies ${name}`,'bad',at); toast(`${name} lost`); }
    else if (by===PLAYER){ log(`${name} won back`,'good',at); toast(`${name} won back`); }
    else if (from===PLAYER) log(`${nm(by)} retakes ${name}`,'bad',at);
  },
  warWon: (a,d) => { if (a===PLAYER){ log(`${nm(d)}'s castle falls. Victory!`,'good'); toast('War won'); } else if (d===PLAYER){ log(`${nm(a)} takes your castle. Defeat`,'bad'); toast('War lost'); } },
  armyOrdered: (o,_id,order,r) => { if (o!==PLAYER) return;
    if (order==='join') log(`Armies join forces in ${regionName(r)}`);
    else if (order==='regroup') log(`Army moves on to ${regionName(r)}`);
    else if (order==='garrison') log(`Your garrison sallies out`,'bad');
    else if (order==='retreat') log(`Your army retreats to ${regionName(r)}`,'bad'); },
  armyLost: (o,_id,r) => { if (o===PLAYER) log(`Your army${r ? ` in ${regionName(r)}` : ''} is destroyed`,'bad',r ? RG.flag[r] ?? -1 : -1); },
  regionChanged: (r,o,prev) => { if (o===PLAYER && prev!==PLAYER && !W.rOcc[r]){ log(`${regionName(r)} is yours`,'good',RG.flag[r] ?? -1); } else if (prev===PLAYER && o!==PLAYER && o) log(`${regionName(r)} is now ${nm(o)}'s`,'bad',RG.flag[r] ?? -1); },
  siege: (a,d,start) => {
    if (start){
      if (d===PLAYER){ log(`${nm(a)} besieges your capital!`,'bad',W.nations[d].capTile); toast('Your capital is under siege'); }
      else if (a===PLAYER){ log(`You besiege ${nm(d)}'s capital`,'good',W.nations[d].capTile); toast(`${nm(d)}'s capital is under siege`); }
      else log(`${nm(a)} besieges ${nm(d)}`);
    } else if (d===PLAYER) log('Siege lifted','good');
    else if (a===PLAYER) log(`Siege of ${nm(d)} over`);
  },
  deescalated: (a,d) => {
    if (a===PLAYER) log(`You back down from ${nm(d)}`);
    else if (d===PLAYER){ log(`${nm(a)} backs down`,'good'); toast(`${nm(a)} backs down`); }
    else log(`${nm(a)} backs down from ${nm(d)}`);
  },
  defending: (o,e,k) => {
    if (o===PLAYER) log(`${k} soldiers guard the ${nm(e)} border`,'good');
    else if (e===PLAYER) log(`${nm(o)} masses ${men(k)} on your border`,'bad');
  },
  reserves: (o,e,k,call) => {
    if (o===PLAYER){ if (call){ log(`${k} militia called up`,'good'); toast(`${k} militia called up`); } else log('Militia sent home'); }
    else if (e===PLAYER && call) log(`${nm(o)} calls up ${k} militia against you`,'bad');
  },
  armyHome: (a,d,why) => {
    if (a!==PLAYER) return;
    if (why==='cut'){ log(`Path to ${nm(d)} blocked`,'bad'); toast(`Your attack on ${nm(d)} was cut off`); }
    else if (why==='done'){ log(`Front with ${nm(d)} closed: army home`,'good'); toast('An army finished its front'); }
  },
  armyGone: (a,d,why) => { if (a===PLAYER && why==='lost') log(`Your army in ${nm(d)} has been wiped out`,'bad'); },
  peaceOffered: (from,to) => {
    if (to!==PLAYER) return;
    if (W.offerKind[from*W.M+to]===3){ log(`${nm(from)} demands independence`,'bad'); toast(`${nm(from)} demands independence`); }
    else if (W.offerKind[from*W.M+to]===4){ log(`${nm(from)} demands your surrender`,'bad'); toast(`${nm(from)}'s ultimatum`); }
    else if (W.offerKind[from*W.M+to]===2){ log(`${nm(from)} demands its war goals`,'bad'); toast(`${nm(from)} demands its war goals`); }
    else { log(`${nm(from)} offers peace`,'good'); toast(`${nm(from)} offers white peace`); }
  },
  bidsMet: (a,b,r,g) => { if (a!==PLAYER && b!==PLAYER) return; const o=a===PLAYER ? b : a; log(`Bidding war with ${nm(o)} over ${RG.names[r]}`); },
  peaceRefused: (from,to) => { if (from===PLAYER) toast(`${nm(to)} refuses peace`); },
  peaceMade: (a,b) => { if (hush.on) return; if (a===PLAYER || b===PLAYER) log(`Peace with ${nm(a===PLAYER?b:a)}`,'good'); else log(`${nm(a)} and ${nm(b)} make peace`); },
  // the Grand Ducat (since v200): its claim, its rival, the sides, the world war, its end
  grandClaimed: o => {
    if (o===PLAYER){ log('You claim the Grand Ducat: hold out 4 minutes','good'); herald('claim','You claim the Grand Ducat','Hold out 4 minutes: if no Grand Rival rises, you win the match'); }
    else { log(`${nm(o)} claims the Grand Ducat!`,'bad'); herald('claim',`${nm(o)} claims the Grand Ducat`,'A Grand Rival with 50,000 ducats has 4 minutes to rise'); }
  },
  grandLapsed: o => { log(o===PLAYER ? 'Your claim to the Grand Ducat fell with you' : `${nm(o)}'s claim to the Grand Ducat lapses`, o===PLAYER ? 'bad' : 'good'); },
  grandRival: (r,d) => {
    const sub='The world takes sides: in 2 minutes, a world war';
    if (r===PLAYER){ log(`You rise against ${nm(d)}: the world takes sides`,'good'); herald('rival','You are the Grand Rival',sub); }
    else if (d===PLAYER){ log(`${nm(r)} rises as Grand Rival!`,'bad'); herald('rival',`${nm(r)} rises against your claim`,sub); }
    else { log(`${nm(r)} rises against ${nm(d)}: choose a side`,'good'); herald('rival',`${nm(r)} rises as Grand Rival!`,'The world takes sides: choose yours within 2 minutes'); }
  },
  grandSide: (o,s,auto) => {
    const side=`${s===S_DUCAT ? 'Crown' : 'League'} of ${nm(s===S_DUCAT ? W.gd.ducat : W.gd.rival)}`;
    if (o===PLAYER) log(auto ? `You are placed in the ${side}` : `You join the ${side}`,'good');
    else if (!auto && (W.contact[PLAYER*W.M+o] || W.ally[PLAYER*W.M+o])) log(`${nm(o)} joins the ${side}`, sideOf(PLAYER) && sideOf(PLAYER)!==s ? 'bad' : undefined);
  },
  kingdomRecoloured: o => { recolour(o); if (o===PLAYER) resetGhosts(); },   // (a side's member in the world war, in a shade of its leader's colour: since v201)
  grandWar: (d,r) => { log(`World war: ${nm(d)} against ${nm(r)}`,'bad'); herald('war','World War',`${nm(d)} against ${nm(r)}: until one of the two capitulates`); },
  grandWon: (w,how,l) => {
    const mine=w===PLAYER || (how!=='time' && sideOf(PLAYER) && sideOf(PLAYER)===sideOf(w));
    log(w===PLAYER ? 'You are the Grand Ducat!' : `${nm(w)} is the Grand Ducat${how==='yield' ? `: ${nm(l)} capitulates` : how==='fall' ? `: ${nm(l)} has fallen` : ''}`, mine ? 'good' : 'bad');
    toast(w===PLAYER ? 'You are the Grand Ducat' : `${nm(w)} is the Grand Ducat`);
  },
  grandPeace: () => { log('The world war is over'); },
  allied: (a,b) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER?b:a; log(`${nm(o)} is now your ally`,'good'); toast(`Alliance with ${nm(o)}`); } },
  allyRefused: (a,_b,why) => { if (a===PLAYER) toast(why); },
  treatyProposed: (from,to,kind) => { if (to===PLAYER){ log(`${nm(from)} proposes a ${TREATY_NAMES[kind]}`,'good'); toast(`${nm(from)} proposes a ${TREATY_NAMES[kind]}`); } },
  treatyRefused: (from,to,_kind,why) => { if (from===PLAYER) toast(why); },
  treatyMade: (a,b,kind) => {
    if (a!==PLAYER && b!==PLAYER){ if (kind===T_FED) log(`${nm(b)} becomes the protectorate of ${nm(a)}`); return; }
    const o=a===PLAYER ? b : a;
    if (kind===T_TRADE){ log(`Trade agreement with ${nm(o)}`,'good'); toast(`Trade with ${nm(o)}`); }
    else if (kind===T_FED){ if (a===PLAYER){ log(`${nm(b)} is your protectorate`,'good'); toast(`${nm(b)}: your protectorate`); } else { log(`You are ${nm(a)}'s protectorate`,'bad'); toast(`Protectorate of ${nm(a)}`); } }
  },
  treatyEnded: (a,b,kind) => { if (a===PLAYER || b===PLAYER){ const o=a===PLAYER ? b : a; log(a===PLAYER ? `You end your ${TREATY_NAMES[kind]} with ${nm(o)}` : `${nm(o)} ends its ${TREATY_NAMES[kind]} with you`, a===PLAYER ? undefined : 'bad'); } },
  traded: (a,b,toA,toB) => { if (a===PLAYER || b===PLAYER){ const got=a===PLAYER ? toA : toB, o=a===PLAYER ? b : a; log(`Trade from ${nm(o)}: ${got.map((k,g) => `${Math.floor(k)} ${['wood','stone','copper'][g]}`).join(', ')}`,'good'); } },
  called: (to,from,_a,_d,defend) => { if (to===PLAYER){ log(defend ? `${nm(from)} calls you to defend it` : `${nm(from)} calls you to join its war`, defend ? 'bad' : 'good'); toast(`${nm(from)} calls you to arms`); } },
  callAnswered: (to,from,yes) => { if (from===PLAYER) log(yes ? `${nm(to)} answers your call to arms` : `${nm(to)} will not join you`, yes ? 'good' : 'bad'); },
  joined: (o,side,a,d) => { const e=side===a ? d : a; if (o===PLAYER){ log(`You join ${nm(side)} against ${nm(e)}`,'good'); } else if (e===PLAYER){ log(`${nm(o)} joins ${nm(side)} against you`,'bad'); toast(`${nm(o)} joins against you`); } else if (side===PLAYER) log(`${nm(o)} joins you against ${nm(e)}`,'good'); },
  joinedWar: (o,e) => { if (o===PLAYER) log(`At war with ${nm(e)} beside your ally`,'bad'); },
  traitor: (o,from,cut) => {
    if (o===PLAYER){ log(`You betrayed ${nm(from)}: traitor (2 min)`,'bad'); toast('Traitor'); }
    else log(`${nm(o)} betrays ${nm(from)}`, from===PLAYER ? 'bad' : undefined); void cut;
  },
  independence: (p,l) => { if (p===PLAYER){ log(`You rise against ${nm(l)}`,'bad'); toast('Independence war'); } else if (l===PLAYER){ log(`${nm(p)} rises against you!`,'bad'); toast(`${nm(p)} rises against you`); } else log(`${nm(p)} rises against ${nm(l)}`); },
  independenceEnded: (p,l,free) => { if (p===PLAYER) log(free ? `Free of ${nm(l)}!` : `Rising crushed by ${nm(l)}`, free ? 'good' : 'bad'); else if (l===PLAYER) log(free ? `${nm(p)} breaks free` : `${nm(p)} is your protectorate again`, free ? 'bad' : 'good'); else log(free ? `${nm(p)} breaks free of ${nm(l)}` : `${nm(p)}'s rising against ${nm(l)} fails`); },
  boatSails: (o,r) => { if (o===PLAYER) log(`Settlers sail for ${RG.names[r] ?? 'the island'}`); },
  boatLanded: (o,r,ok) => { if (o===PLAYER) log(ok ? `Settlers land on ${RG.names[r] ?? 'the island'}` : `Boat turns back: ${RG.names[r] ?? 'the island'} is full`, ok ? 'good' : undefined); },
  embassyMoved: (o,p) => { if (o===PLAYER) log(`Embassy for ${nm(p)} moved`); },
  tiesLapsed: (o,p) => { if (o===PLAYER){ log(`Embassy for ${nm(p)} lost: treaties over`,'bad'); toast(`Ties with ${nm(p)} lost`); } else if (p===PLAYER) log(`Treaties with ${nm(o)} lapsed`,'bad'); },
  tiesCut: (a,b) => { if (a===PLAYER) log(`Ties with ${nm(b)} cut`); else if (b===PLAYER){ log(`${nm(a)} cuts ties with you`,'bad'); toast(`${nm(a)} cuts ties`); } },
  independent: (p,l) => { if (p===PLAYER){ log(`${nm(l)} abandoned you: you're free`,'good'); toast('Independent'); } else if (l===PLAYER) log(`${nm(p)} leaves you: you didn't defend it`,'bad'); },
  approvalAsked: (l,p,d) => { if (l===PLAYER){ log(`${nm(p)} asks to attack ${nm(d)}`); toast(`${nm(p)} asks for war`); } else if (p===PLAYER) log(`Waiting for ${nm(l)} to approve war`); },
  approvalAnswered: (l,p,d,yes) => { if (p===PLAYER) log(yes ? `${nm(l)} approves your war on ${nm(d)}` : `${nm(l)} refuses your war on ${nm(d)}`, yes ? 'good' : 'bad'); },
  allianceBroken: (a,b) => { if (b===PLAYER) log(`${nm(a)} broke your alliance`,'bad'); },
  counterReady: (o,e) => { if (o===PLAYER){ log(`${nm(e)} driven out: counter-attack!`,'good'); toast('Ready to counter-attack'); } },
  // research and the builders guild
  researched: (o,topic,tier) => {
    if (topic===R_CASTLE){ const n=W.nations[o]; if (n.capTile>=0) drawPlotAndNeighbours(n.capPlot); }   // the castle is rebuilt at once
    if (o===PLAYER){ log(`${TOPIC_NAME[topic]} tier ${tier}: ${TIER_NEWS[topic]?.[tier] ?? ''}`,'good'); toast(`${TOPIC_NAME[topic]} tier ${tier}`); } refreshResearch(); },
  upgraded: (q,o,tier) => { dustPuff(q); if (o===PLAYER) floats.push({ x:(q%PW)*8+4, y:((q/PW)|0)*8-1, text: tier===3 ? 'Manor' : 'Stone house', t0:performance.now(), c:'#f0e6c8' }); },
  builderHired: (q,o,replaced) => { if (o===PLAYER && replaced) log(pType[q]===B_SMITHY ? 'New smith hired' : 'New builder hired'); },
  forged: (q,o,tier) => { if (o===PLAYER) floats.push({ x:(q%PW)*8+4, y:((q/PW)|0)*8-1, text:tier===1 ? 'Padded armour' : `Armour ${TIER_NAME[tier]}`, t0:performance.now(), c:'#dfe6ec' }); },
  deserted: (o,x,y,tier,gold) => {
    if (o!==PLAYER) return;
    log(gold ? `Unpaid soldier deserts (+${gold} ducats)` : 'Unpaid soldier deserts','bad');
    floats.push({ x, y:y-6, text: gold ? `+${gold} ducats` : 'Deserted', t0:performance.now(), c: gold ? '#ffe27a' : '#ff9a8a' });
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
  annexed: (loser,winner) => { if (winner===PLAYER){ log(`${nm(loser)} has fallen! Its land is half price for 1 min`,'good'); toast(`${nm(loser)} has fallen`); } },
});
const GOOD_COL=['#e9b26a','#dcd6cc','#ffa060'];
type Mood = 'good' | 'bad' | undefined;
const ORDER_LOG: Record<string, { mine: (r: string, foe: string) => [string, Mood]; theirs?: (r: string, foe: string) => [string, Mood] }> = {
  guard: { mine: (r,f) => [`Your ${r} holds your border with ${f}`,'good'] },
  ready: { mine: (r,f) => [`Your ${r} is ready at ${f}`,'good'],
           theirs: (_r,f) => [`${f} masses on your border`,'bad'] },
  assault: { mine: (r,f) => [`Your ${r} attacks ${f}!`,'good'],
             theirs: (r,f) => [`${f} attacks!`,'bad'] },
  hold: { mine: (r,f) => [`Your ${r} holds against ${f}`,undefined],
          theirs: (_r,f) => [`${f} halts`,'good'] },
  fell: { mine: (r,f) => [`Your ${r} has fallen`,'bad'],
          theirs: (r,f) => [`${f}'s ${r} has fallen`,'good'] },
  slain: { mine: (r,f) => [`Your ${r} has fallen`,'bad'],
           theirs: (r,f) => [`${f}'s ${r} has fallen`,'good'] },
};
const TIER_NEWS=[['','','stone houses','manors'],['','','+15% tax','+30% tax'],
  ['','','reinforced armour','heavy armour'],
  ['','','',''],
  ['','','fortress, towers +40%','citadel, towers +80%'],
  ['','','resource buildings join in pairs','resource buildings join in fours'],
  ['','','field medics','better medics','the best medics']];   // (field medics: since v161 here, its news was missing and its tier crashed the log)
const nm = (id: number) => W.nations[id]?.name ?? 'Someone';
let starvedAt=-1e9;   // when the log last told of beggars dying of want
const men = (k: number) => `${k} soldier${k===1 ? '' : 's'}`;
/** The maps a match is played on (since v121 Europe alone: the generated Emberland, a testing ground, is gone from the game; the tests
    still build small generated worlds, sim/mapgen.ts). */
export const MAPS: { name: string; map: string; seed?: number; thumb?: string }[] = [
  { name:'Europe', map:'europe-s', thumb:'maps/europe.webp' },   // the real continent (the smaller of the two drawn)
  { name:'Russia', map:'russia', thumb:'maps/russia.webp' },      // Grand Ducat's second map (since v175): Russia alone, its neighbours grey waste
  // the 1v1 maps (44 regions) and the 2v2 maps (88 regions), since v169
  { name:'Britain & Ireland', map:'britain', thumb:'maps/britain.webp' },
  { name:'France', map:'france', thumb:'maps/france.webp' },
  { name:'Balkans', map:'balkan', thumb:'maps/balkan.webp' },
  { name:'Italy & North Africa', map:'italy', thumb:'maps/italy.webp' },
  { name:'Japan', map:'japan', thumb:'maps/japan.webp' },
];
/** Starts afresh on the current map (MAPS), or with `seed`, on a map generated from it (or on `map`, from that seed: online). */
export function newGame(seed?: number, map?: string){
  const m=MAPS[client.mapIndex];
  cancelPick(); client.fonts=[]; dropTick();
  if (seed!==undefined) newWorld(seed,map);
  else newWorld(m.seed ?? (Math.random()*2147483647)|0, m.map);
  fitChoice();
  ui.banner.textContent = 'Tap open land to found your capital';
  resetStyles(); resetLabels(); resetEffects(); resetGhosts(); resetPeople(); resetSpeech();
  toggleBuildPanel(false); resetDiplomacy(); resetGrandUI(); resetArmyNames(); closeResearch(); closeArmy(); closeNaval(); deselect();
  client.overShown=''; client.lastVillageLog=-99; client.autoDraft=false; client.autoPro=false; client.holo=[]; client.reserved=[]; client.placing=0; document.body.classList.remove('placing');
  client.tactical=false; document.body.classList.remove('tactical');
  setSoldierShare(0);
  sizeTerrain();   // (the real-world maps are bigger: the picture's tiles are let go and made again as they come into view)
  buildBase(); paintAll();
  fitCam();
}

/** On to the next map of MAPS. */
export function nextMap(){ client.mapIndex=(client.mapIndex+1)%MAPS.length; newGame(); }

/** One simulation step plus the checks this client makes after it (a tick left half done by stepSlices is finished first). */
export function step(){
  finishTick();
  tick();
  afterTick();
}
/** The checks this client makes after each tick. */
function afterTick(){
  if (W.tickN%10===5 && !client.tutorial) checkEnd();   // (the tutorial ends with its own card)
  const now=performance.now(), g=now-tickClock.at; tickClock.at=now;
  if (g<400) tickClock.gap+=(Math.min(200,Math.max(16,g))-tickClock.gap)*0.15;   // (a pause, a hidden tab, a game started: not counted)
}

/* ---------- the simulation a slice at a time (since v184) ----------
   Late in a game a tick can take longer than a frame: run whole in the frame it fell due, it stalled every third frame (a hitch the eye sees
   as choppy movement), and online two ticks came at once with every turn. Now a tick is worked through in parts (sim.ts tickSteps), as much
   of it in each frame as the time until the next tick is due calls for, the picture drawn in between. The parts are the same work in the same
   order, so the game comes out exactly as it did; tickState.open tells the screen's looks at the world that a tick is half done. */
let job: Generator<void, void, void> | null=null, jobWorld: unknown=null, jobMs=0;
/** What a tick has taken lately, in milliseconds (an average, for how much of each frame the simulation is given). */
export let tickMs=4;
/** Told of each tick finished by the slices, with the milliseconds it took (the ?perf overlay, ui/perf.ts; since v203): null without one. */
export const tickHook: { done: ((ms: number) => void) | null } = { done: null };
/** A new game: the tick under way (if any) is let go. */
export function dropTick(){ job=null; jobWorld=null; tickState.open=false; }
/** Is a tick half done? */
export const tickUnderWay = () => job!==null;
/** Works on the simulation until `until` (a performance.now() time): the tick under way first, then a new one each time `more()` says one
    is due; returns how many ticks it finished. */
export function stepSlices(until: number, more: () => boolean): number {
  let done=0;
  tickState.open=false;
  if (job && jobWorld!==W.nations) job=null;   // (a new world since it began: let go)
  try {
    let t=performance.now();
    for (;;){
      if (!job){ if (!more()) break; job=tickSteps(); jobWorld=W.nations; jobMs=0; }
      const end=job.next().done, now=performance.now();
      jobMs+=now-t; t=now;
      if (end){ job=null; tickMs+=(jobMs-tickMs)*0.1; done++; afterTick(); if (tickHook.done) tickHook.done(jobMs); }
      if (now>=until) break;
    }
  } catch (e){ job=null; throw e; }
  finally { tickState.open=job!==null; }
  return done;
}
/** The tick under way, finished now (before a whole tick is run some other way). */
export function finishTick(){ if (job) stepSlices(Infinity,() => false); }
/** The share of a frame the simulation is given: what `due` ticks take (by tickMs), a little over, at least 1 ms. At most 12 ms, or a whole
    tick's time where a tick takes longer (a slow machine late in a game: as before v184, when a frame ran at least a whole tick, the game's
    clock keeps up as well as the machine allows, the frames as even as they can be), and never more than 50 ms. Since v202 also up to
    SIM_SHARE of the frame's own time (frameMs, the time since the last): where the drawing takes long (a big screen, a slow machine, the
    overview of a world war), the frames come slowly, and 12 ms of each was too little: a tick or less a frame, and the game went at a
    third of its speed. Now the game's clock holds while the simulation takes no more than that share of the machine's time; at 60 frames
    a second nothing changes (12 ms is more than the share). */
export const SIM_SHARE = 0.45;
export const sliceBudget = (due: number, frameMs=16.7) => Math.min(Math.max(12,Math.min(tickMs,50),Math.min(frameMs,250)*SIM_SHARE),Math.max(1,tickMs*due*1.2));

/** An online match begins (ui/online.ts): the world from the server's seed, this browser's kingdom `me`, every player's country in order
    (kingdoms 1, 2, ...), the bots after them; the 15 seconds of choosing, moved by the server's turns like the rest of the match. */
export function startOnline(seed: number, map: string, me: number, humans: string[], nicks: string[], styles: string[], rivals: number, fonts: string[] = [], rules: MatchRules = {}){
  const i=MAPS.findIndex(m => m.map===map); if (i>=0) client.mapIndex=i;
  client.online=true;
  newGame(seed,map);
  setPlayer(me);
  beginPick(humans,rivals,nicks,styles,rules);
  client.fonts=['',...humans.map((_,i) => fonts[i] ?? '')];   // (the players are kingdoms 1, 2, ... in order; the bots keep the game's lettering)
  client.me=W.nations[me]?.code ?? client.me;
  $('intro').hidden=true; $('scrim').hidden=true; $('leaveMatch').hidden=false;
  client.state='pick'; ui.banner.hidden=false; pickBanner();
  showHUD(false); fitCam();
}
/** The start card's button: the 15 seconds of choosing a starting region begin (sim/pick.ts), every kingdom choosing at once. */
export function startGame(){
  if (!client.me){ toast('Choose your country first'); return; }
  $('intro').hidden=true; $('scrim').hidden=true; $('leaveMatch').hidden=false;
  if (!handPicked()) client.rivals=randomRivals(client.rivals.length);   // (the rivals drawn at random, afresh for each game, as many as chosen: since v167)
  // the Solo game mode (since v172): a 2v2 is the player and the first rival against the other two, each team in its colour
  const mode=client.soloMode, mine=client.soloTeam, theirs=mine===2 ? 1 : 2;
  const rivals=client.rivals.filter(c => c!==client.me).slice(0,mode==='duel' ? 1 : mode==='skirmish' ? 3 : undefined);
  beginPick(client.me, rivals, [client.name], [client.style], { mode, teams: mode==='skirmish' ? [mine,mine,theirs,theirs] : undefined });
  client.fonts=[]; client.fonts[PLAYER]=client.font;
  client.state='pick'; ui.banner.hidden=false; pickBanner();
  showHUD(false); fitCam();
}
/** The benchmark's match (?bench, ui/perf.ts; since v203): the standard Europe, from `seed`, kingdom `code` against 63 rivals drawn by the
    game's own randomness, so the same on every machine; the 15 seconds of choosing run at once (the player's kingdom founded where the
    choosing leaves room), then a bot plays it too, and no end card comes up. */
export function startBench(seed: number, code: string){
  leaveLobby();
  client.online=false; client.tutorial=false;
  client.mapIndex=Math.max(0,MAPS.findIndex(m => m.map==='europe-s'));
  newGame(seed,'europe-s');
  setPlayer(1);
  beginPick(code,standardKingdoms('europe-s')-1,[''],[''],{ mode:'grand' });
  client.fonts=[];
  $('intro').hidden=true; $('scrim').hidden=true; $('leaveMatch').hidden=false;
  while (!advance()){ /* the choosing, to its end */ }
  W.nations[PLAYER].isPlayer=false;
  client.overShown='lwd';
  finishPick();
}
/** The banner over the map while the regions are chosen: the time left, and the region you hold. */
export function pickBanner(){
  const P=picking; if (!P) return;
  const r=P.of[PLAYER], s=Math.ceil(pickLeft()/(GAME_SPEED*10));
  ui.banner.textContent=`Pick your start · ${s} s${r ? ` · ${RG.names[r]}` : ''}`;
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
  if (!startMatch(t, client.rivals.length ? client.rivals : standardKingdoms(W.map)-1, client.me || undefined, client.placement)){ toast('Pick open land, away from water and mountains'); return; }
  enterPlay();
}
/** The menu's Tutorial button (since v161): a guided match on the tutorial's own map against Varn, with the guide's card (ui/tutorial.ts). */
export function startTutorialGame(){
  leaveLobby();   // (the next online match would otherwise begin under it)
  client.online=false; client.tutorial=true; client.rivals=[];
  newGame(TUT_SEED,TUT_MAP);
  setPlayer(1);
  if (!startTutorial(countryByCode.get(client.me),client.name,client.style)){ client.tutorial=false; toast('The tutorial could not start'); return; }
  client.fonts=[]; client.fonts[PLAYER]=client.font;
  $('intro').hidden=true; $('scrim').hidden=true; $('leaveMatch').hidden=false;
  enterPlay();
  toggleBuildPanel(false);
  beginGuide();
}
/** The match is under way: the panels for the player's kingdom, the camera on its castle. */
function enterPlay(){
  const me=W.nations[PLAYER];
  $('meName').textContent=me.name; $('meCrest').style.cssText=flagCSS(me.code);
  client.state='play'; ui.banner.hidden=true; showHUD(true);
  setupBuildPanel(); setupDiplomacy();
  if (!isPhone()) toggleBuildPanel(true,'resources');   // (the first plantation and quarry are free: the resource buildings are what the first minutes are for; on a phone it waits for a tap, the map first)
  focusOn(me.capTile, Math.max(cam.fitZ*2.2, 1.8*cam.dpr));
  log(`${me.name} is founded! Expand fast`,'good');
}

/** Settling unclaimed land: spend `ratio` of the treasury pushing the border toward tile t.
    (Other kingdoms' land opens diplomacy.) */
export function playerAttack(t: number, ratio=0.4){
  const me=W.nations[PLAYER]; if (!me || !me.alive || t<0 || !isLand[t]) return;
  if (owner[t]){ const r=region[t]; if (!r || W.rOwner[r] || W.rOcc[r]) return; }   // (owned land: only in a region nobody controls yet, to settle the rest of it or outbid; since v113 this went nowhere)
  // the order always goes to the simulation, which has the final say; the checks here are only for feedback
  queueCommand({ type:'attack', nation:PLAYER, tile:t, ratio });
  { const r=region[t], why=r ? settleProblem(PLAYER,r) : bordersOn(PLAYER,0) ? null : 'No free land on your border'; if (why){ toast(why); return; } }
  const send=me.gold*ratio;
  if (send<2){ toast('Not enough ducats yet'); return; }
  floats.push({x:(t%TW)*2+1, y:((t/TW)|0)*2, text:'−'+fmt(send)+' ducats', t0:performance.now(), c:'#ffe27a'});
}

/** Naval settlement chosen in the settle menu: the next click on land is the coast the ship is to land on. */
export function startNavalSettle(){
  client.settling=1;
  ui.banner.textContent=isPhone() ? 'Tap land to send settlers by ship · tap here to cancel' : 'Click land to send settlers by ship · Esc to cancel'; ui.banner.hidden=false;
}
export function cancelNavalSettle(){ if (!client.settling) return; client.settling=0; ui.banner.hidden=true; }
/** The land clicked for the naval settlement: if a ship can reach it, the menu asks how much of the gold it carries. */
export function navalSettleAt(t: number, x: number, y: number){
  const me=W.nations[PLAYER]; if (!me || !client.settling) return;
  const plan=settlePlan(me,t);
  if (typeof plan==='string'){ toast(plan); return; }
  if (me.gold<2){ toast('Not enough ducats yet'); cancelNavalSettle(); return; }
  cancelNavalSettle();
  openExpandSea(t,x,y);
}
/** A ship of the fleet takes `ratio` of the gold to the land at t, and the border begins where it lands. */
export function settleBySea(t: number, ratio: number){
  const me=W.nations[PLAYER]; if (!me) return;
  const send=me.gold*ratio; if (send<2){ toast('Not enough ducats yet'); return; }
  queueCommand({ type:'colonize', nation:PLAYER, tile:t, ratio });
  floats.push({x:(t%TW)*2+1, y:((t/TW)|0)*2, text:'−'+fmt(send)+' ducats', t0:performance.now(), c:'#ffe27a'});
}

/** Asks the kingdom to keep `v` (0..1) of its people as soldiers. */
export function setSoldierShare(v: number){
  const me=W.nations[PLAYER]; v=clamp(v,0,me && !me.draftAll ? Math.floor(soldierMax(me)*100)/100 : 1);   // (not past the free villagers, unless the lock is open)
  soldiersEl.value=String(Math.round(v*100)); $('soldiersVal').textContent=Math.round(v*100)+'%'; soldiersEl.style.setProperty('--fill',(v*100)+'%');
  if (W.nations[PLAYER]) queueCommand({ type:'soldiers', nation:PLAYER, share:v });
}
const soldiersEl=$('soldiers') as HTMLInputElement;

export function centerHome(){ const me=W.nations[PLAYER]; if (!me) return; const t=me.capTile>=0?me.capTile:(me.lty*TW+me.ltx); focusOn(t,Math.max(cam.zoom,cam.fitZ*2.2)); }
