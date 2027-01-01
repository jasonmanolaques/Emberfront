/* ---------- buildings panel: pick a building, then click your land to place it ---------- */
import { region } from '../sim/regions';
import { PLAYER, TW, PW, PS, B_FARM, B_BARRACKS, B_TOWER, B_MINTER, B_PLANTATION, B_QUARRY, B_COPPERMINE, B_RESEARCH, B_GUILD, B_SMITHY, B_HOSPITAL, B_PART, B_NAVAL, B_ARCHERY , NAVAL, B_EMBASSY, B_ELITE } from '../core/constants';
import type { Nation } from '../sim/state';
import { W, owner, pType, pTier, pOwner, pMain, pElite } from '../sim/state';
import { ELITES, TRAIT_NAMES, TRAIT_INFO, regionsOf, unlocked } from '../sim/elite';
import { RG } from '../sim/regions';
import { elitePortrait } from '../render/hires';
import { R_HOUSING, R_INFANTRY, hasMedics } from '../sim/research';
import { TASK_FORGE, TASK_HOME_GO, armorPrice, improvements } from '../sim/population';
import { units, armorWanted, smithReaches } from '../sim/army';
import { openResearch } from './research';
import { openArmy } from './army';
import { openNaval, closeNaval } from './naval';
import { queueCommand } from '../sim/sim';
import { eliteStructure, STRUCTURES, canAfford, costFor, tenths, placeProblem, structureOf, SIZE, BLOCKABLE, blockPlan, towerProblem, slotNear, fortSlots, towerRule, type Structure } from '../sim/buildings';
import { GOOD_NAME } from '../sim/resources';
import { client } from '../client';
import { drawIcon } from '../render/sprites';
import { styleOf } from '../render/style';
import { ui, toast } from './hud';
import { $, txt, hide, attr, setHTML, isPhone } from './dom';
import { buzz } from './haptics';
import { teamsOn } from '../sim/modes';

const panel=$('buildPanel'), list=$('buildList'), tip=$('btip'), title=$('buildTitle');
/** The building menus on the right: what each holds. */
export const CATEGORIES = [
  { id:'urban',     name:'Urban development',   types:[B_FARM, B_GUILD, B_MINTER, B_HOSPITAL] },   // (no watchtowers since v166)
  { id:'military',  name:'Military',            types:[B_BARRACKS, B_ARCHERY, B_SMITHY, ...(NAVAL ? [B_NAVAL] : [])] },   // (every kind of barracks)
  { id:'resources', name:'Resource buildings',  types:[B_PLANTATION, B_QUARRY, B_COPPERMINE] },
  { id:'society',   name:'Society advancement', types:[B_RESEARCH, B_EMBASSY] },
];
let category='urban';   // the menu showing, or the last one opened
const ICO=['wood','stone','copper'];
const owned = (n: Nation, type: number) => type===B_FARM ? n.farms : type===B_BARRACKS ? n.barracks-n.archeries : type===B_ARCHERY ? n.archeries : type===B_TOWER ? n.towers : type===B_MINTER ? n.minters
  : type===B_PLANTATION ? n.plantations : type===B_QUARRY ? n.quarries : type===B_COPPERMINE ? n.copperMines : type===B_RESEARCH ? n.labs : type===B_EMBASSY ? n.embassies : type===B_GUILD ? n.guilds : type===B_SMITHY ? n.smithies : type===B_HOSPITAL ? n.hospitals : type===B_NAVAL ? n.navals : 0;
const rows=new Map<number, HTMLButtonElement>();   // by type; a block of four by type+BLOCK
const BLOCK=1000;
const blockCost = (n: Nation, type: number) => blockPlan(n,0,type).cost;   // (the cost does not depend on where)

$('openResearch').addEventListener('click',()=>{ openResearch(); });
/** Builds the panel's rows once a match starts, with icons in the player's colours. */
export function setupBuildPanel(){
  list.textContent=''; rows.clear(); parts.clear();
  for (const s of STRUCTURES) for (const four of BLOCKABLE.includes(s.type) ? [false,true] : [false]){
    if (s.type===B_ELITE) continue;   // (the elite barracks: a row of their own each, below)
    if (s.type===B_TOWER && !towerRule.on) continue;   // (no watchtowers since v166)
    const b=document.createElement('button'); b.className='bld'; b.dataset.type=String(s.type); if (four) b.dataset.block='1';
    b.dataset.cat=CATEGORIES.find(c => c.types.includes(s.type))?.id ?? 'urban';
    const [fw,fh]=SIZE[s.type] ?? [1,1], c=document.createElement('canvas'); c.width=fw*PS*(four ? 2 : 1); c.height=fh*PS*(four ? 2 : 1);
    const cx=c.getContext('2d')!;
    if (four){ for (let i=0;i<4;i++){ const t=document.createElement('canvas'); t.width=PS; t.height=PS; drawIcon(t.getContext('2d')!,s.type,styleOf(PLAYER),0,W.nations[PLAYER]?.style); cx.drawImage(t,(i%2)*PS,((i/2)|0)*PS); } }
    else drawIcon(cx,s.type,styleOf(PLAYER),0,W.nations[PLAYER]?.style);
    if (fh<fw) c.style.height='16px';   // keep the pixels square for a 2x1 building
    const body=document.createElement('span'); body.style.display='grid'; body.style.gap='3px'; body.style.minWidth='0';
    body.innerHTML=`<span class="bn"><span></span><i></i></span><span class="costs"></span>`;
    (body.firstElementChild!.firstElementChild as HTMLElement).textContent=four ? s.name+' ×4' : s.name;
    const costs=body.lastElementChild as HTMLElement;
    s.cost.forEach((n,g)=>{ if (!n) return; const sp=document.createElement('span'); sp.innerHTML=`<i class="ico ${ICO[g]}"></i>${n*(four ? 4 : 1)}`; sp.dataset.good=String(g); costs.append(sp); });
    b.append(c, body);
    b.addEventListener('click', ()=>pick(s,four));
    b.addEventListener('pointerenter', ()=>showTip(s,b,four));
    b.addEventListener('focus', ()=>showTip(s,b,four));
    b.addEventListener('pointerleave', ()=>{ tip.hidden=true; });
    b.addEventListener('blur', ()=>{ tip.hidden=true; });
    list.append(b); rows.set(s.type+(four ? BLOCK : 0),b);
  }
  // an elite barracks for each elite, its icon the elite himself: shown in the Military menu once its key provinces are all held
  for (let e=1;e<ELITES.length;e++){
    const s=eliteStructure(e), E=ELITES[e];
    const b=document.createElement('button'); b.className='bld elite'; b.dataset.type=String(B_ELITE); b.dataset.elite=String(e); b.dataset.cat='military';
    const c=elitePortrait(PLAYER,e,E.skin.horse,2,0,24,24);   // (his finer pixels, close up: shown 36 px across, 1.5 to each)
    const body=document.createElement('span'); body.style.display='grid'; body.style.gap='3px'; body.style.minWidth='0';
    body.innerHTML=`<span class="bn"><span></span><i></i></span><span class="costs"></span>`;
    (body.firstElementChild!.firstElementChild as HTMLElement).textContent=`${E.name}`;
    const costs=body.lastElementChild as HTMLElement;
    s.cost.forEach((n,g)=>{ if (!n) return; const sp=document.createElement('span'); sp.innerHTML=`<i class="ico ${ICO[g]}"></i>${n}`; sp.dataset.good=String(g); costs.append(sp); });
    b.append(c, body);
    b.addEventListener('click', ()=>pick(s,false,e));
    b.addEventListener('pointerenter', ()=>showTip(s,b,false,e));
    b.addEventListener('focus', ()=>showTip(s,b,false,e));
    b.addEventListener('pointerleave', ()=>{ tip.hidden=true; });
    b.addEventListener('blur', ()=>{ tip.hidden=true; });
    list.append(b); rows.set(ELITE_KEY+e,b);
  }
  refreshBuildPanel();
}
const ELITE_KEY=2000;   // (rows: an elite barracks by ELITE_KEY+elite)
/** The elites the player holds some of the key provinces of (not all): what it still lacks. */
function eliteHint(){
  const el=$('eliteHint'), me=W.nations[PLAYER];
  if (!me || category!=='military' || panel.hidden){ hide(el,true); return; }
  const near: string[]=[];
  for (let e=1;e<ELITES.length;e++){
    const regs=regionsOf(e); if (!regs.length || unlocked(PLAYER,e)) continue;
    const held=regs.filter(r => W.rOwner[r]===PLAYER && !W.rOcc[r]); if (!held.length) continue;
    near.push(`<b>${ELITES[e].name}</b> (+${regs.filter(r => !held.includes(r)).map(r => RG.names[r]).join(', ')})`);
  }
  const html=near.length ? 'Professionals within reach: '+near.join('; ') : 'Professionals: hold all their key provinces.';
  setHTML(el,html);   // (since v189 by what was written last: the page's HTML read back every time before)
  hide(el,false);
}

/** Colours the rows the player can afford, greys out the rest, and shows how many of each they own. */
/** A row's parts that a refresh writes: found once when the rows are made (since v191: looked up again five times a second before). */
interface RowParts { count: HTMLElement; spans: HTMLElement[]; goods: number[]; texts: Text[]; said: number[] }
const parts=new Map<HTMLElement, RowParts>();
function partsOf(b: HTMLElement): RowParts {
  let P=parts.get(b);
  if (!P){
    const spans=[...b.querySelectorAll<HTMLElement>('.costs span')];
    P={ count:b.querySelector('.bn i') as HTMLElement, spans, goods:spans.map(sp => +sp.dataset.good!), texts:spans.map(sp => sp.lastChild as Text), said:spans.map(() => NaN) };
    parts.set(b,P);
  }
  return P;
}
const affords=(me: { stock: ArrayLike<number> }, price: readonly number[]) => { for (let g=0;g<price.length;g++) if (me.stock[g]<price[g]) return false; return true; };
/** Writes cost text c (a number, or -1 for ' free') into span k of a row, if it is not what it shows. */
function costText(P: RowParts, k: number, c: number){
  if (P.said[k]===c) return; P.said[k]=c;
  const s=c<0 ? ' free' : String(c), l=P.texts[k]; if (l.textContent!==s) l.textContent=s;
}
/** Colours the rows the player can afford, greys out the rest, and shows how many of each they own. */
export function refreshBuildPanel(){
  const me=W.nations[PLAYER]; if (!me) return;
  // (rows out of sight are left: toggleBuildPanel brings them up to date as it shows them; since v191 none while the panel is closed)
  if (!panel.hidden){
    let eliteK: Map<number, number> | null=null;
    for (const [key,b] of rows){
      if (key>=ELITE_KEY){   // an elite barracks: shown while its provinces are held
        const e=key-ELITE_KEY, open=unlocked(PLAYER,e);
        hide(b,category!=='military' || !open);
        if (b.hidden) continue;   // (one not shown is brought up to date when it is: since v182, every one five times a second)
        if (!eliteK){ eliteK=new Map(); for (let $i=0, $L=me.blds; $i<$L.length; $i++){ const q=$L[$i]; if (pElite[q] && pOwner[q]===PLAYER) eliteK.set(pElite[q],(eliteK.get(pElite[q]) ?? 0)+1); } }   // (each elite barracks' count, in one look at the buildings: since v182, one for each)
        const s=eliteStructure(e), price=costFor(me,s), ok=me.alive && affords(me,price);   // (its price only for one shown: since v187, worked out for every elite before)
        attr(b,'aria-disabled', !ok || !open ? 'true' : 'false'); b.classList.toggle('on', client.placing===B_ELITE && client.elite===e);
        const k=eliteK.get(e) ?? 0, P=partsOf(b);
        txt(P.count, k ? '×'+k : '');
        for (let j=0;j<P.spans.length;j++){ const g=P.goods[j]; costText(P,j,tenths(price[g])); P.spans[j].classList.toggle('short', me.stock[g]<price[g]); }
        continue;
      }
      if (b.hidden) continue;   // (not in the menu showing)
      const four=key>=BLOCK, type=four ? key-BLOCK : key, s=structureOf(type)!;
      const price=four ? blockCost(me,type) : costFor(me,s), ok=me.alive && affords(me,price);
      const locked=type===B_HOSPITAL && !hasMedics(me);   // (grayed out until field medics is learned)
      attr(b,'aria-disabled', !ok || locked ? 'true' : 'false'); b.classList.toggle('locked',locked);
      b.classList.toggle('on', client.placing===type && client.block===four);
      const k=owned(me,type), P=partsOf(b);
      txt(P.count, k ? '×'+k : '');
      // what it costs this kingdom now: the first gatherer is free, each farm makes the next dearer
      let free=true; for (let g=0;g<price.length;g++) if (price[g]){ free=false; break; }
      for (let j=0;j<P.spans.length;j++){
        const g=P.goods[j], sp=P.spans[j];
        hide(sp,free && j>0); costText(P,j,free ? -1 : tenths(price[g]));
        sp.classList.toggle('short', me.stock[g]<price[g]);
      }
    }
  }
  if (client.placing && !affords(me,client.block ? blockCost(me,client.placing) : costFor(me,client.placing===B_ELITE ? eliteStructure(client.elite) : structureOf(client.placing)!))) stopPlacing();
  if (client.placing===B_ELITE && !unlocked(PLAYER,client.elite)) stopPlacing();
  eliteHint();
}

function showTip(s: Structure, b: HTMLElement, four=false, elite=0){
  const me=W.nations[PLAYER];
  const price=me ? (four ? blockCost(me,s.type) : costFor(me,s)) : s.cost.map(c => c*(four ? 4 : 1));
  const cost=price.some(c => c) ? price.map((n,g)=>n ? `${tenths(n)} ${GOOD_NAME[g]}` : '').filter(Boolean).join(', ') : 'free';
  const short=me ? price.map((n,g)=>n>me.stock[g] ? `${Math.ceil(n-me.stock[g])} more ${GOOD_NAME[g]}` : '').filter(Boolean).join(', ') : '';
  tip.innerHTML=`<span class="t1"></span><span></span><span class="t3"></span>${short?'<span class="short"></span>':''}`;
  const [t1,t2,t3,t4]=tip.children as unknown as HTMLElement[];
  t1.textContent=four ? s.name+' ×4' : s.name; t2.textContent=s.info; t3.textContent=cost;
  if (elite){ const E=ELITES[elite]; t1.textContent=`${E.name} barracks`; t2.textContent=`${E.hp} HP · ${E.blow} melee${E.arrow ? ` · ${E.arrow} ranged` : ''}. ${TRAIT_NAMES[E.trait]}: ${TRAIT_INFO[E.trait]}. Needs ${(regionsOf(elite).length ? regionsOf(elite).map(r => RG.names[r]) : E.regions).join(' + ')}.`; }
  if (t4) t4.textContent='Need '+short;
  if (s.type===B_HOSPITAL && me && !hasMedics(me)){ t3.textContent='Research medics first'; }
  tip.hidden=false;
  if (isPhone()){ tip.style.top=''; return; }
  tip.style.top=Math.max(0,b.offsetTop+b.offsetHeight/2-tip.offsetHeight/2)+'px';
}

function pick(s: Structure, four=false, elite=0){
  const me=W.nations[PLAYER]; if (!me) return;
  if (client.placing===s.type && client.block===four && client.elite===elite){ stopPlacing(); return; }
  if (elite && !unlocked(PLAYER,elite)){ toast(`Hold the ${ELITES[elite].name} provinces first`); return; }
  const price=four ? blockCost(me,s.type) : costFor(me,s);
  if (s.type===B_HOSPITAL && !hasMedics(me)){ toast('Research medics first'); return; }
  if (!price.every((c,g) => me.stock[g]>=c)){ toast('Not enough resources'); return; }
  client.placing=s.type; client.block=four; client.elite=elite;
  document.body.classList.add('placing');
  ui.banner.textContent=`Place ${s.name.toLowerCase()}${four ? ' ×4' : ''} · ${isPhone() ? 'tap it again' : 'Esc'} to stop`; ui.banner.hidden=false;
  refreshBuildPanel();
}
export function stopPlacing(){
  if (!client.placing) return;
  client.placing=0; client.block=false; ui.banner.hidden=true; document.body.classList.remove('placing'); refreshBuildPanel();
}

/** Opens building menu `cat` (the last one, if none is named), closes the panel when `open` is false,
    or, with no `open` given, when that menu is already showing. */
export function toggleBuildPanel(open?: boolean, cat=category){
  const show: boolean = open===undefined ? (panel.hidden===true || cat!==category) : open;
  if (show) category=cat;
  panel.hidden=!show;
  const c=CATEGORIES.find(c => c.id===category)!;
  title.textContent=c.name;
  for (const [key,b] of rows) b.hidden=key>=ELITE_KEY ? c.id!=='military' || !unlocked(PLAYER,key-ELITE_KEY) : !c.types.includes(key>=BLOCK ? key-BLOCK : key) || (key===B_EMBASSY && teamsOn());   // (no embassies in a 2v2: since v172)
  eliteHint();
  $('openResearch').hidden=c.id!=='society';   // (the research panel is a button away, not only a click on a station)
  for (const b of document.querySelectorAll<HTMLElement>('.qbuild .cat')) b.setAttribute('aria-expanded',String(show && b.dataset.cat===category));
  if (show) refreshBuildPanel(); else { tip.hidden=true; stopPlacing(); }
}

/** A click on the map while placing: build there if the plot is good. */
/** The tutorial's hologram for a building of `type` nearest plot q (within 2 plots: a near tap snaps to it), or -1; with none of that type, q. */
function holoSnap(type: number, q: number){
  const hs=client.holo.filter(h => h.type===type); if (!hs.length) return q;
  let best=-1, bd=2.6;
  for (const h of hs){ const d=Math.hypot((h.q%PW)-(q%PW),((h.q/PW)|0)-((q/PW)|0)); if (d<bd){ bd=d; best=h.q; } }
  return best;
}
export function placeAt(t: number){
  const me=W.nations[PLAYER], s=structureOf(client.placing); if (!me || !s || t<0) return;
  let q=((t/TW|0)>>2)*PW+((t%TW)>>2);
  if (client.tutorial){   // (since v162 the tutorial shows where a building goes, and it goes only there)
    const h=holoSnap(s.type,q);
    if (h<0){ toast('Place it on the glowing spot'); return; }
    q=h;
    const [w,hh]=client.block ? [2,2] : SIZE[s.type] ?? [1,1];
    const inHolo=(k: number) => client.holo.some(o => { const [ow,oh]=SIZE[o.type] ?? [1,1], x=(k%PW)-(o.q%PW), y=((k/PW)|0)-((o.q/PW)|0); return o.type===s.type && x>=0 && y>=0 && x<ow && y<oh; });
    for (let dy=0;dy<hh;dy++) for (let dx=0;dx<w;dx++){ const k=q+dy*PW+dx; if (client.reserved.includes(k) && !inHolo(k)){ toast('That ground is kept for a later lesson'); return; } }
  }
  if (s.type===B_TOWER){   // a watchtower: at the place of the four round the region's works nearest the pointer (the hologram shows which)
    const r=region[t], q=r ? slotNear(r,t) : -1;
    if (q<0){ toast(!r ? 'Pick a region' : fortSlots(r).some(k => k>=0) ? 'All four watchtowers of this region stand' : 'No room for watchtowers in this region'); return; }
    const why=towerProblem(me,q);
    if (why){ toast(why); if (why.startsWith('Not enough')) stopPlacing(); return; }
    queueCommand({ type:'build', nation:PLAYER, plot:q, kind:B_TOWER }); buzz('tap');
    return;
  }
  if (client.block){
    const plan=blockPlan(me,q,s.type,'any');
    if (plan.problem){ toast(plan.problem); if (plan.problem.startsWith('Not enough')) stopPlacing(); return; }
    queueCommand({ type:'build', nation:PLAYER, plot:q, kind:s.type, block:true }); buzz('tap');
    return;
  }
  const problem=placeProblem(me,q,s.type,'any');
  if (problem){ toast(problem); return; }
  const st=s.type===B_ELITE ? eliteStructure(client.elite) : s;
  if (!canAfford(me,st)){ toast('Not enough resources'); stopPlacing(); return; }
  queueCommand({ type:'build', nation:PLAYER, plot:q, kind:s.type, ...(s.type===B_ELITE ? { elite:client.elite } : {}) }); buzz('tap');   // (a phone's tick: since v209)
}

/** A click on your own land outside placing: a research
    station opens the research panel, a barracks its army's panel, and a builders guild or blacksmith
    says what its worker is up to. Returns true if it did. */
export function clickOwnBuilding(t: number){
  let q=((t/TW|0)>>2)*PW+((t%TW)>>2);
  if (pType[q]===B_PART) q=pMain[q];
  if (pType[q]===B_NAVAL && pOwner[q]===PLAYER){ closeNaval(); openNaval(q); return true; }   // (any part of the base, the piers over the water too)
  if (owner[t]!==PLAYER || pOwner[q]!==PLAYER) return false;
  const me=W.nations[PLAYER]!;
  if (pType[q]===B_RESEARCH){ openResearch(); return true; }
  if (pType[q]===B_BARRACKS){ closeNaval(); openArmy(q); return true; }
  if (pType[q]===B_NAVAL){ openNaval(q); return true; }
  if (pType[q]===B_SMITHY){
    const b=W.humans.find(h => h.work===q);
    const pad=me.tier[R_INFANTRY]<2;   // (before infantry research he makes padded armour, free; since v115)
    toast(!b ? 'Waiting for a smith'
      : b.load>=1 ? 'Delivering armour' : b.task===TASK_FORGE ? 'Forging armour'
      : !pad && me.stock[2]<armorPrice() ? 'Needs copper'
      : !(units[PLAYER] ?? []).some(u => smithReaches(u,(q%PW)*8+4,((q/PW)|0)*8+7.5)) ? 'No barracks in range'
      : (units[PLAYER] ?? []).some(u => smithReaches(u,(q%PW)*8+4,((q/PW)|0)*8+7.5) && armorWanted(me,u,[0,0,0,0])) ? 'No path to the barracks' : 'All armour racks full and up to date');
    return true;
  }
  if (pType[q]===B_HOSPITAL){
    const docs=W.humans.filter(h => h.work===q).length, beds=W.wounded.filter(w => w.hosp===q && w.bed>=0).length, out=W.wounded.filter(w => w.o===PLAYER && w.bed<0).length;
    toast(docs<2 ? 'Waiting for doctors' : beds ? `${beds}/2 beds in use` : out ? `Fetching ${out} wounded` : 'Beds free');
    return true;
  }
  if (pType[q]===B_GUILD){
    const b=W.humans.find(h => h.work===q);
    toast(!b ? 'Waiting for a builder' : me.tier[R_HOUSING]<2 && !improvements(me).length ? 'Research housing first'
      : b.fix>=0 ? 'Upgrading a house'
      : improvements(me).length ? 'No path to the houses' : 'Nothing left to upgrade');
    return true;
  }
  return false;
}
