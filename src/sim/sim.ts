/* ---------- simulation entry points: worlds, matches, commands, ticks ----------
   No DOM, no canvas: this runs the same in a browser, a server or a test. */
import { B_TOWER, B_WORKS, TW, TH, NT, PW, PH, GEN_W, GEN_H, MAX_KINGDOMS, kingdomLimit, TICK, T_MOUNT, T_SNOW, B_CASTLE, B_CPART, GOLD_START, GOODS_START, BASE_GOODS, TAX_PER_VILLAGER, TAX_PER_TIER, DRAFT_LOSS, LAND_TAX, MINTER_BONUS, MARKET_BONUS, WAGE, NAVAL } from '../core/constants';
import { mulberry32 } from '../core/rng';
import { W, resizeGrid, pCenter, owner, occ, isLand, waste, terr, road, frontMark, pType, pOwner, pVar, pMain, pBurn, pTimer, pIn, pSleep, pSleepO, pAband, pHp, pTier, pSpan, pArmor, pArch, pEmb, pEmbT, pElite, type Nation, type Command } from './state';
import { on } from './events';
import { genMap } from './mapgen';
import { genRealMap, capitalsOn, REAL_MAPS } from './realmap';
import { genTutorialMap, TUT_MAP, TUT_W, TUT_H } from './tutmap';
import { VIEWS } from './mapview';
import { COUNTRIES, MAJOR, countryByCode, colourGap, type Country } from '../core/countries';
import { cultureOf } from '../core/cultures';
import { setOwner, stepAttack, stepBids, stepBoats, launch, touches, settleRegion } from './territory';
import { mergeArmies, unmergeArmies } from './army';
import { toRuins, build, buildBlock, buildTower, produce, resetHomes, PRODUCE_TICKS } from './buildings';
import { scanContacts, census, censusStep } from './census';
import { botThinkSteps } from './bots';
import { claimGrand, riseRival, chooseSide, capitulate, grandSteps } from './worldwar';
import { populationSteps, resetWalks, resetRooms, soldierMax, foundBonus } from './population';
import { fortUpkeep } from './war';
import { warmWays } from './roads';
import { resetWar, reinforceAll, endWar, acceptPeace, acceptPeaceSteps, armyOrder, armyOrderSteps, deescalate, declareWar, armyOf, A_HOME, P_GOALS, P_WHITE } from './war';
import { buildRegions, resetRegions, updateRegions, region, landHooks } from './regions';
import { resetStories, updateStories } from './story';
import { R_TAXES, setStudy, updateResearch } from './research';
import { isTraitor, PROTECT_GOLD, deliver } from './goods';
import { cutTies, proposeTreaty, cancelTreaty, answerTreaty, answerCall, approveWar, updatePacts, T_ALLY } from './pacts';
import { dcos, dsin, hypot } from '../core/dmath';
// specks of land no region reached become sea at map setup (sim/regions.ts tidyLand, since v113): the land and water are labelled again
landHooks.relabel=() => { labelWorld(); const lt: number[]=[]; for (let t=0;t<NT;t++) if (isLand[t] && !waste[t]) lt.push(t); W.landTiles=Int32Array.from(lt); W.landCount=lt.length; };
import { labelWorld, allocIsles, resetNaval, updateNaval, queueShip, colonize } from './naval';
import { incomeScale } from './modes';


/* ---------- nations ---------- */
function blankNation(id: number, name: string, hex: string, isPlayer: boolean, code=''): Nation {
  return { id, name, hex, isPlayer, style:cultureOf(code), nick:'', left:false, code, made:[0,0,0],
    gold:0, income:0, strength:0, might:0, tiles:0, alive:false, capTile:-1, capPlot:-1,
    plots:[], blds:[], bCount:0, houses:0, farms:0, fields:0, markets:0, sleepers:0, towers:0, mines:0, barracks:0, archeries:0, elites:0, minters:0, plantations:0, quarries:0, copperMines:0, labs:0, embassies:0, guilds:0, smithies:0, hospitals:0, jobs:[0,0,0,0,0], studying:0, unhoused:0, draftAll:false, navals:0, fleet:0, beds:0,
    sumX:0, sumY:0, ltx:0, lty:0, peak:0, expandAt:0, attackAt:0, ratio:0, nextThink:0, foundAt:0, nextCall:0, nextWar:0, nextOffer:0, nextSea:0, nextWave:0, mass:new Map(), waved:new Map(), hungry:0, x0:1e9, y0:1e9, x1:-1, y1:-1, wallR:0, nextWall:0, unpaid:0,
    soldierShare:0, humanProg:0, villagers:0, soldiers:0, militia:0, called:0, wageS:0, wageM:0, training:0, beggars:0, homeless:0, taxpayers:0, stock:[0,0,0], abandoned:0, surplusTicks:0,
    study:-1, tier:[1,1,1,1,1,1,1], xp:[0,0,0,0,0,0,0] };
}
export function makeNation(id: number, k: Country, isPlayer: boolean): Nation {
  const srand=W.srand;
  const n={ ...blankNation(id,k.name,k.hex,isPlayer,k.code), gold:GOLD_START, stock:[...GOODS_START], alive:true,
    expandAt:0.22+srand()*0.25, attackAt:0.5+srand()*0.3, ratio:0.3+srand()*0.25, nextThink:1+srand()*2, nextWar:100+srand()*100 };
  // the player starts with no soldiers requested; bots keep a fixed share of their own
  n.soldierShare = isPlayer ? 0 : 0.15+W.prand()*0.35;
  return n;
}
/** A country for a new kingdom from `pool`, its colour far enough from those taken (less fussy if it must). */
function pickCountry(pool: Country[], taken: Country[]){
  for (let $i=0, $L=[0.3, 0.18, 0]; $i<$L.length; $i++){ const gap=$L[$i];
    const ok=pool.filter(k => !taken.includes(k) && taken.every(o => colourGap(o.hex,k.hex)>=gap));
    if (ok.length) return ok[(W.srand()*ok.length)|0];
  }
  return undefined;
}

function blockOK(bx: number, by: number){
  if (bx<0||by<0||bx+1>=PW||by+1>=PH) return false;
  for (let y=by*4;y<by*4+8;y++) for (let x=bx*4;x<bx*4+8;x++){ const t=y*TW+x; if (!isLand[t]||waste[t]||terr[t]===T_MOUNT||terr[t]===T_SNOW||owner[t]) return false; }
  for (let $i=0, $L=[by*PW+bx, by*PW+bx+1, (by+1)*PW+bx, (by+1)*PW+bx+1]; $i<$L.length; $i++) { const q=$L[$i]; if (pType[q]===B_WORKS) return false; }   // (a region's works stand there)
  return true;
}
/** Nearest 2x2-plot block around tile (tx,ty) where a capital can be founded, or null. */
export function findBlock(tx: number, ty: number, maxR: number): [number, number] | null {
  const bx0=Math.round(tx/4)-1, by0=Math.round(ty/4)-1;
  for (let r=0;r<=maxR;r++) for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if (blockOK(bx0+dx,by0+dy)) return [bx0+dx,by0+dy];
  }
  return null;
}
const START_R = 8;   // tiles round its castle a kingdom starts with
function spawnNation(n: Nation, bx: number, by: number){
  const cx=(bx+1)*4, cy=(by+1)*4;
  for (let dy=-START_R;dy<=START_R;dy++) for (let dx=-START_R;dx<=START_R;dx++){
    if (dx*dx+dy*dy>START_R*START_R) continue; const x=cx+dx, y=cy+dy;
    if (x<0||y<0||x>=TW||y>=TH) continue; const t=y*TW+x;
    if (isLand[t] && !owner[t]) setOwner(t,n.id);
  }
  placeCastle(n,bx,by);
}
/** Kingdom n's castle on the 2×2 block of plots with its top-left at (bx,by): its capital. */
export function placeCastle(n: Nation, bx: number, by: number){
  n.foundAt=W.tickN;
  n.capTile=((by+1)*4)*TW+(bx+1)*4;
  const q=by*PW+bx; n.capPlot=q;
  for (let $i=0, $L=[q,q+1,q+PW,q+PW+1]; $i<$L.length; $i++){ const k=$L[$i]; pType[k]=B_CPART; pOwner[k]=n.id; pMain[k]=q; pBurn[k]=0; pHp[k]=0; }
  pType[q]=B_CASTLE; on.plotChanged(q);
}

/* ---------- game flow ---------- */
/** Generates a fresh map from `seed` and clears all match state. */
export function newWorld(seed: number, map='gen'){
  W.mapSeed=seed; W.map=REAL_MAPS.includes(map) || map===TUT_MAP ? map : 'gen';
  W.srand=mulberry32(seed^0x5bd1e995);
  W.prand=mulberry32(seed^0x2f6b3a1d);
  if (W.map==='gen'){ resizeGrid(GEN_W,GEN_H); genMap(seed); }
  else if (W.map===TUT_MAP){ resizeGrid(TUT_W,TUT_H); genTutorialMap(); }   // (the tutorial's own small land: sim/tutmap.ts)
  else { resizeGrid(VIEWS[W.map].w,VIEWS[W.map].h); genRealMap(W.map,7); }   // a real map's ground is the same every match
  if (W.map==='gen' || W.map===TUT_MAP) waste.fill(0);   // (only a real map has waste: genRealMap marks it)
  owner.fill(0); occ.fill(0); road.fill(0); frontMark.fill(0);
  pType.fill(0); pOwner.fill(0); pBurn.fill(0); pTimer.fill(0); pVar.fill(0); pAband.fill(0); pIn.fill(0); pSleep.fill(0); pSleepO.fill(0); W.sleepQ=[]; pHp.fill(0); pTier.fill(0); pSpan.fill(0); pArmor[1].fill(0); pArmor[2].fill(0); pArmor[3].fill(0); pArch.fill(0); pEmb.fill(0); pEmbT.fill(0); pElite.fill(0);   // (a barracks' archers, an embassy's country, an elite barracks: none left from a match before)
  W.burning=[]; W.attacks=[]; W.boats=[]; W.attackSeq=0; W.commands.length=0;
  W.nations=[blankNation(0,'Unclaimed land','#cfc6a8',false)];
  W.M=1; W.contact=new Int32Array(1);
  W.simTime=0; W.tickN=0;
  W.humans=[]; W.humanSeq=0; W.wounded=[];
  resetWar(1); resetStories(1); resetWalks(); labelWorld(); resetNaval(); resetHomes(); resetRooms();
  buildRegions(W.map,seed); resetRegions(1);
}

/** Founds the player's capital near tile t and places the bot kingdoms: `rivals` of them, countries
    picked at random, or the countries named (codes). Returns false if t has no room.
    Every kingdom is a real country: the player's is `me` (by default, on a real-world map the one
    whose capital is nearest t, else one at random). On a real-world map the bots are founded at
    their countries' real capitals. */
/** Where the rivals of a game on a real map are founded: at their real capitals, at random places, or at random places that are never far from another kingdom. */
export type Placement = 'real' | 'random' | 'near';
export function startMatch(t: number, rivals: number | string[], me?: string, placement: Placement='real'){
  if (t<0) return false;
  const most=kingdomLimit(W.map)-1;
  if (Array.isArray(rivals)) rivals=rivals.slice(0,most); else rivals=Math.min(rivals,most);   // a full game is 64 (30 on Europe)
  const b=findBlock(t%TW,(t/TW)|0,W.map==='gen' ? 4 : 6);   // (a real capital may sit between sea and mountains)
  if (!b) return false;
  if (W.map!=='gen') return startReal(b,rivals,me,placement);
  const srand=W.srand, N=W.nations, taken: Country[]=[];
  const named=Array.isArray(rivals) ? rivals.map(c => countryByCode.get(c)).filter((k): k is Country => !!k && k.code!==me) : null;
  const add=(id: number, k: Country | undefined, player: boolean) => { k??=pickCountry(COUNTRIES,taken)!; taken.push(k); const n=makeNation(id,k,player); N.push(n); return n; };
  const mine=add(1,me ? countryByCode.get(me) : undefined,true);
  if (named) named.forEach((k,i) => add(i+2,k,false));
  else for (let i=0;i<(rivals as number);i++) add(i+2,undefined,false);
  if (named) tellApart(N);
  W.M=N.length; W.contact=new Int32Array(W.M*W.M);
  resetWar(W.M); resetStories(W.M); allocIsles(); resetRegions(W.M); warmWays();
  spawnNation(mine,b[0],b[1]);
  const caps=[mine.capTile];
  for (let i=2;i<W.M;i++){
    const n=N[i]; let placed=false, minD=34;
    for (let tries=0;tries<1500 && !placed;tries++){
      if (tries%120===119) minD=Math.max(12,minD-3);
      const lt=W.landTiles[(srand()*W.landTiles.length)|0], x=lt%TW, y=(lt/TW)|0;
      const bx=Math.round(x/4)-1, by=Math.round(y/4)-1;
      if (!blockOK(bx,by)) continue;
      const cx=(bx+1)*4, cy=(by+1)*4;
      if (caps.some(c=>hypot(c%TW-cx,((c/TW)|0)-cy)<minD)) continue;
      spawnNation(n,bx,by); caps.push(n.capTile); placed=true;
    }
    if (!placed){ n.alive=false; }
  }
  scanContacts(true); census();
  return true;
}

/** Kingdoms whose flags give nearly the same colour: each later one a shade lighter or darker. */
export function tellApart(N: Nation[]){
  for (let i=2;i<N.length;i++){
    const clash=(hex: string) => N.slice(1,i).some(o => colourGap(o.hex,hex)<0.1);
    if (!clash(N[i].hex)) continue;
    for (let $i=0, $L=[0.72,1.3,0.55,1.5]; $i<$L.length; $i++){ const f=$L[$i]; const h=shade(N[i].hex,f); if (!clash(h)){ N[i].hex=h; break; } }
  }
}
/** A random place that keeps near: at most this share of the map's width from the nearest other kingdom. */
const NEAR_FAR = 0.07;
const shade = (hex: string, f: number) => '#'+[1,3,5].map(i => Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*f))).toString(16).padStart(2,'0')).join('');

/** startMatch on a real-world map: the player founded at block b; the bots at their real capitals,
    either the countries named, or (a number of them) as far apart as the map allows, in colours
    that tell them apart. */
function startReal(b: [number, number], rivals: number | string[], me?: string, placement: Placement='real'){
  const N=W.nations, caps=capitalsOn(W.map), cx=(b[0]+1)*4, cy=(b[1]+1)*4;
  const near=caps.slice().sort((p,q) => hypot(p.tile%TW-cx,((p.tile/TW)|0)-cy)-hypot(q.tile%TW-cx,((q.tile/TW)|0)-cy));
  const mine=(me ? countryByCode.get(me) : undefined) ?? near[0]?.country ?? pickCountry(COUNTRIES,[])!;
  const meN=makeNation(1,mine,true); N.push(meN);
  const chosen: { country: Country; tile: number }[]=[];
  if (Array.isArray(rivals)){
    // the countries named, at their capitals (those this map has)
    for (let $i=0, $L=rivals; $i<$L.length; $i++){ const code=$L[$i]; const p=caps.find(c => c.country.code===code) ?? (countryByCode.get(code) ? { country: countryByCode.get(code)!, tile:-1 } : undefined); if (p && p.country!==mine && !chosen.some(c => c.country===p.country)) chosen.push(p); }   // (a country with no capital on this map is founded at a random place)
  } else {
    // the bots' countries: capitals far enough apart, colours distinct, in a shuffled order
    const pool=caps.filter(p => p.country!==mine);
    for (let i=pool.length-1;i>0;i--){ const j=(W.srand()*(i+1))|0; [pool[i],pool[j]]=[pool[j],pool[i]]; }
    // on the world map, the great powers first, and only then the rest
    const groups=W.map==='world' ? [pool.filter(p => MAJOR.has(p.country.code)), pool.filter(p => !MAJOR.has(p.country.code))] : [pool];
    const placed=[[cx,cy]], taken=[mine];
    for (let $i=0, $L=groups; $i<$L.length; $i++) { const group=$L[$i]; for (let $i=0, $L=[[24,0.3],[24,0.18],[16,0.12],[11,0]] as const; $i<$L.length; $i++){ const $e=$L[$i], minD=$e[0], gap=$e[1];
      for (let $i=0, $L=group; $i<$L.length; $i++){ const p=$L[$i];
        if (chosen.length>=rivals) break;
        if (chosen.some(c => c.country===p.country)) continue;
        const x=p.tile%TW, y=(p.tile/TW)|0;
        if (placed.some(([px,py]) => hypot(px-x,py-y)<minD) || taken.some(o => colourGap(o.hex,p.country.hex)<gap)) continue;
        if (!findBlock(x,y,3)) continue;
        chosen.push(p); placed.push([x,y]); taken.push(p.country);
      }
    } }
    // a map with too few capitals for them all (France has Paris alone): the rest are countries from elsewhere, at random places
    while (chosen.length<rivals){ const k=pickCountry(COUNTRIES,taken); if (!k) break; chosen.push({ country:k, tile:-1 }); taken.push(k); }
  }
  // at random places instead of their capitals (each keeping its own country): anywhere on land with room, or never more than NEAR_FAR of the tiles from another kingdom
  if (placement!=='real' || chosen.some(c => c.tile<0)){
    const at: [number, number][]=[[cx,cy]], far=Math.round(TW*NEAR_FAR), minD=Math.max(18,Math.round(TW*0.012));
    for (let $i=0, $L=chosen; $i<$L.length; $i++){ const c=$L[$i];
      if (placement==='real' && c.tile>=0) continue;
      let spot=-1;
      for (let tries=0;tries<4000 && spot<0;tries++){
        let x: number, y: number;
        if (placement==='near'){
          const [px,py]=at[(W.srand()*at.length)|0], r=minD+W.srand()*(far*(1+tries/1500)-minD), a=W.srand()*Math.PI*2;
          x=Math.round(px+dcos(a)*r); y=Math.round(py+dsin(a)*r);
          if (x<0||y<0||x>=TW||y>=TH) continue;
        } else { const lt=W.landTiles[(W.srand()*W.landTiles.length)|0]; x=lt%TW; y=(lt/TW)|0; }
        if (!isLand[y*TW+x] || !findBlock(x,y,6)) continue;
        let nearest=Infinity; for (let $i=0, $L=at; $i<$L.length; $i++) { const $e=$L[$i], px=$e[0], py=$e[1]; nearest=Math.min(nearest,hypot(px-x,py-y)); }
        if (nearest<minD || (placement==='near' && nearest>far*(1+tries/1500))) continue;
        spot=y*TW+x; at.push([x,y]);
      }
      if (spot>=0) c.tile=spot;   // (no room found: it keeps its capital)
    }
  }
  chosen.forEach((c,i) => N.push(makeNation(i+2,c.country,false)));
  if (Array.isArray(rivals)) tellApart(N);
  W.M=N.length; W.contact=new Int32Array(W.M*W.M);
  resetWar(W.M); resetStories(W.M); allocIsles(); resetRegions(W.M); warmWays();
  spawnNation(meN,b[0],b[1]);
  // each at its capital, or as near it as there is room (close capitals push each other apart)
  chosen.forEach((c,i) => { const n=N[i+2], blk=findBlock(c.tile%TW,(c.tile/TW)|0,6) ?? roomElsewhere(); if (blk) spawnNation(n,blk[0],blk[1]); else n.alive=false; });
  scanContacts(true); census();
  return true;
}

/** A block of land with room for a castle somewhere on the map, away from the kingdoms founded so far (for one whose capital has no room:
    a small island crowded by its own mountains). Null if none is found. */
function roomElsewhere(): [number, number] | null {
  const minD=Math.max(18,Math.round(TW*0.012)), at=W.nations.slice(1).filter(n => n.capTile>=0).map(n => [n.capTile%TW,(n.capTile/TW)|0]);
  for (let tries=0;tries<4000;tries++){
    const lt=W.landTiles[(W.srand()*W.landTiles.length)|0], x=lt%TW, y=(lt/TW)|0;
    if (at.some(([px,py]) => hypot(px-x,py-y)<minD)) continue;
    const blk=findBlock(x,y,6); if (blk) return blk;
  }
  return null;
}
/** True if nation a shares a land border with nation o (0 = unclaimed land). Read-only. */
export function bordersOn(a: number, o: number){
  for (let t=0;t<NT;t++) if (owner[t]===o && isLand[t] && touches(t,a)) return true;
  return false;
}

/* ---------- commands ---------- */
/** Where the interface's commands go: straight into the next tick (alone), or to the server (online: it hands them back to every player in
    the same turn, so every browser applies them on the same tick). */
export const commandSink = { send: null as ((c: Command) => void) | null };
export function queueCommand(c: Command){ if (commandSink.send) commandSink.send(c); else W.commands.push(c); }

// The simulation is the authority: a command is re-checked here, whatever the client saw.
function applyCommand(c: Command){
  if (W.nations[c.nation]?.left) return;   // (a player who left gives no more orders)
  if (c.type==='attack'){
    // gold settles unclaimed land, a region at a time; another kingdom's land is taken only by war (sim/war.ts)
    const n=W.nations[c.nation]; if (!n || !n.alive || c.tile<0 || !isLand[c.tile]) return;
    const o=owner[c.tile], r=region[c.tile];
    if (o!==0 && !(r && !W.rOwner[r] && !W.rOcc[r])) return;   // (land of a kingdom's: only in a region nobody controls yet, where it is outbid; since v108)
    const send=n.gold*c.ratio;
    if (send<2) return;
    if (r) settleRegion(c.nation,r,send);   // (a region, settled from where it touches the kingdom's land, and only that region)
    else if (W.contact[c.nation*W.M+o]) launch(c.nation,o,send);   // (land in no region: a tiny island)
  } else if (c.type==='colonize'){
    const n=W.nations[c.nation]; if (!NAVAL || !n || !n.alive || c.tile<0) return;
    colonize(n,c.tile,n.gold*c.ratio);
  } else if (c.type==='ship'){
    const n=W.nations[c.nation]; if (NAVAL && n) queueShip(n,c.plot);
  } else if (c.type==='soldiers'){
    const n=W.nations[c.nation]; if (!n || !n.alive) return;
    n.soldierShare=Math.min(n.draftAll ? 1 : soldierMax(n),Math.max(0,c.share));   // (not past the free villagers, unless the lock is on)
  } else if (c.type==='draftAll'){
    const n=W.nations[c.nation]; if (!n || !n.alive) return;
    n.draftAll=c.on; if (!c.on) n.soldierShare=Math.min(n.soldierShare,soldierMax(n));   // (locked again: the limit slides back to the free villagers)
  } else if (c.type==='build'){
    const n=W.nations[c.nation]; if (n){ if (c.kind===B_TOWER) buildTower(n,c.plot); else if (c.block) buildBlock(n,c.plot,c.kind,'any'); else build(n,c.plot,c.kind,'any',c.elite ?? 0); }   // (a watchtower: at one of its region's four places)   // the player may build over his own buildings
  } else if (c.type==='ally'){
    proposeTreaty(c.nation,c.target,T_ALLY);
  } else if (c.type==='treaty'){
    proposeTreaty(c.nation,c.target,c.kind,c.name);
  } else if (c.type==='treatyCancel'){
    cancelTreaty(c.nation,c.target,c.kind);
  } else if (c.type==='treatyAnswer'){
    answerTreaty(c.nation,c.target,c.kind,c.accept);
  } else if (c.type==='call'){
    answerCall(c.nation,c.a,c.d,c.accept);
  } else if (c.type==='approve'){
    approveWar(c.nation,c.target,c.accept);

  } else if (c.type==='declare'){
    declareWar(c.nation,c.target);
  } else if (c.type==='cutTies'){
    cutTies(c.nation,c.target);
  } else if (c.type==='reinforceAll'){
    reinforceAll(c.nation);
  } else if (c.type==='army'){
    armyOrder(c.nation,c.army,c.order,c.region ?? 0,c.tile ?? -1);
  } else if (c.type==='merge'){
    const x=armyOf(c.a), y=armyOf(c.b);   // (armies are merged and taken apart only at home)
    if ((!x || x.mode===A_HOME) && (!y || y.mode===A_HOME)) mergeArmies(c.nation,c.a,c.b);
  } else if (c.type==='unmerge'){
    const x=armyOf(c.key); if (!x || x.mode===A_HOME) unmergeArmies(c.nation,c.key);
  } else if (c.type==='deescalate'){
    deescalate(c.nation,c.target);
  } else if (c.type==='endWar'){
    endWar(c.nation,c.target,c.kind==='goals' ? P_GOALS : P_WHITE);

  } else if (c.type==='peace'){
    if (c.target>0 && c.target<W.M) acceptPeace(c.nation,c.target);
  } else if (c.type==='leave'){
    const n=W.nations[c.nation]; if (n && n.isPlayer) n.left=true;   // (his kingdom stays, doing nothing: nobody plays it)
  } else if (c.type==='grand'){   // (the Grand Ducat: since v200)
    if (c.act==='claim') claimGrand(c.nation);
    else if (c.act==='rival') riseRival(c.nation);
    else if (c.act==='side') chooseSide(c.nation,c.side ?? 0);
    else if (c.act==='yield') capitulate(c.nation);
  } else if (c.type==='research'){
    const n=W.nations[c.nation]; if (n && n.alive) setStudy(n,c.topic);
  }
}

/* ---------- simulation tick ---------- */
/** Gold a second before wages: the villagers' tax (there is no other income), with the minters' share. */
/** How many of n's soldiers draw wages: the trained soldiers, and militia called up to a front. */
export const paid = (n: Nation) => n.soldiers-n.militia+n.called;
/** What a kingdom's income is made of, in gold a second: its villagers' tax, its land tax, what its
    coin minters add to both, and what it pays its soldiers and its militia called up (a wage each). */
/** What each of n's taxpaying villagers pays a second, before the founding bonus: 0.1, and 15% more for each taxation tier above the first. */
const baseTaxRate = (n: Nation) => TAX_PER_VILLAGER*(1+TAX_PER_TIER*Math.max(0,n.tier[R_TAXES]-1));
/** ...and with it. */
export const taxRate = (n: Nation) => baseTaxRate(n)*(foundBonus(n) ? 1+FOUND_TAX : 1);   // (+15% a tier: +30% at tier 3; and +100% while the founding bonus lasts: +30% in v126-v165)
/** A new settlement's villagers pay twice the tax while its founding bonus to raising people lasts (+100%; +30% in v126-v165): a quick, lively start;
    and its land 200% more land tax, three times the usual (50% in v141-v164). */
export const FOUND_TAX = 1, FOUND_LAND = 2;
export function incomeParts(n: Nation){
  let lost=0; for (let b=1;b<W.M;b++) lost+=W.occCount[n.id*W.M+b];   // (land the enemy occupies pays no tax)
  const k=incomeScale(), tax=baseTaxRate(n)*n.taxpayers*k, land=LAND_TAX*Math.max(0,n.tiles-lost)*k, found=foundBonus(n) ? tax*FOUND_TAX+land*FOUND_LAND : 0;   // (the founding bonus on its own line: since v141)
  const boost=(tax+land+found)*(MINTER_BONUS*n.minters+MARKET_BONUS*n.markets);   // (coin minters, and the markets of the regions it holds: since v122)
  const draft=(tax+land+found+boost)*DRAFT_LOSS*Math.max(0,Math.min(1,n.soldierShare));   // (conscription: the hands under arms are lost to the economy)
  return { tax, land, found, boost, draft, soldiers:n.wageS, militia:n.wageM, towers:fortUpkeep(n.id) };
}
export const grossIncome = (n: Nation) => { const p=incomeParts(n); return p.tax+p.land+p.found+p.boost-p.draft; };
/** One tick, all at once (the tests, the tools, the tutorial). */
export function tick(){ const g=tickSteps(); while (!g.next().done){ /* each part in turn */ } }
/** One tick in parts (since v184): the same work in the same order, stopping at the places marked `yield` (between the bots' turns, the
    kingdoms' bookkeeping, every few armies and a few hundred people), so a long late-game tick can be spread over the frames drawn while it
    is due (game.ts) instead of stalling one of them. Nothing the simulation does depends on where it stops: the screen only looks between parts
    (and tickState.open tells the few tables that care). */
export function* tickSteps(): Generator<void, void, void> {
  // the commands first (since v185 here, before the rest of tickStart, as before: an army's order in parts, its way a slice of the search at
  // a time; the queue taken first, so one the interface gives meanwhile waits for the next tick as before)
  if (W.commands.length){
    const cmds=W.commands.splice(0);
    for (let $i=0, $L=cmds; $i<$L.length; $i++){ const c=$L[$i];
      if (c.type==='army' && !W.nations[c.nation]?.left) yield* armyOrderSteps(c.nation,c.army,c.order,c.region ?? 0,c.tile ?? -1);
      else if (c.type==='peace' && !W.nations[c.nation]?.left){ if (c.target>0 && c.target<W.M) yield* acceptPeaceSteps(c.nation,c.target); }   // (a peace, its armies sent home one at a time: since v186)
      else applyCommand(c);
    }
  }
  tickStart();
  yield;
  const N=W.nations;
  for (let i=1;i<N.length;i++){ const n=N[i]; if (n.alive && !n.isPlayer && W.simTime>=n.nextThink){ yield* botThinkSteps(n); yield; } }   // (a bot's turn to think can be long: one at a time)
  produce();
  updatePacts();
  yield* grandSteps();   // (the Grand Ducat's clock, its sides and its world war: since v200)
  updateResearch();
  updateNaval();
  yield;
  yield* populationSteps();
  tickEnd();
}
/** A tick begins (after the commands: tickSteps): the clock, taxes and wages, goods, boats, outbids, settling, fires and the census. */
function tickStart(){
  W.simTime+=TICK; W.tickN++;
  const N=W.nations;
  // each villager's tax (more with taxation research) and a small tax on the land, each coin minter adding
  // 10% to them, less the soldiers' wages (militia are paid only while called up); the treasury can go below zero
  for (let i=1;i<N.length;i++){
    const n=N[i]; if (!n.alive) continue;
    n.income=grossIncome(n)*(isTraitor(n.id) ? 0.5 : 1)-n.wageS-n.wageM-fortUpkeep(n.id);   // only housed, working villagers pay (a faction traitor's taxes are halved)
    const l=W.leader[n.id]; if (l && N[l]?.alive && n.income>0){ const cut=n.income*PROTECT_GOLD; n.income-=cut; N[l].gold+=cut*TICK; }   // (a protectorate pays its federation leader a tenth of its income)
    n.gold+=n.income*TICK;
  }
  // every kingdom makes 1 of each good every 30 s by itself (since v111, in place of a free first plantation, quarry and mine)
  if (W.tickN%PRODUCE_TICKS===0) for (let i=1;i<N.length;i++){ const n=N[i]; if (n.alive) for (let g=0;g<3;g++) deliver(n,g,BASE_GOODS); }
  if (W.boats.length) stepBoats();
  if (W.attacks.length>1) stepBids();   // (gold against gold in a contested region: since v122)
  for (let $i=0, $L=W.attacks; $i<$L.length; $i++) { const A=$L[$i]; if (!A.done) stepAttack(A); }
  if (W.tickN%2===0) W.attacks=W.attacks.filter(A=>!A.done);
  const burning=W.burning;
  for (let i=burning.length-1;i>=0;i--){ const q=burning[i]; pBurn[q]-=TICK; if (pBurn[q]<=0){ burning[i]=burning[burning.length-1]; burning.pop(); toRuins(q); } }
  censusStep(W.tickN%10);
}
/** A tick ends: regions, stories, and each kingdom's strength. */
function tickEnd(){
  const N=W.nations;
  updateRegions();
  updateStories();
  for (let i=1;i<N.length;i++){
    const n=N[i];
    n.strength = n.alive ? n.might : 0;
  }
}
