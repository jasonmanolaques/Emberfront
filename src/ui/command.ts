/* ---------- the armies panel, and orders on the map ----------
   One card for each army of ours (a barracks, or an order group of barracks: one phalanx). Since v162 a card is a big portrait of five of
   its men, in proportion to what it is made of (five hoplites for a hoplite barracks; three hoplites and two spearmen for half of each),
   with its orders beside it. Clicking the portrait, or a soldier of the army on the map, takes the army in hand (its men ringed in gold). With an
   army in hand, a right-click on a region gives it its order there (sim/war.ts): any region of an enemy's
   at war is attacked; one of ours (or an ally's, or one we occupy) is held. Under the row,
   Retreat (break off and fall back to the nearest region we hold) and Home (back to the barracks, to heal). */
import { K, PLAYER } from '../core/constants';
import { W, isLand, type Army } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { armyProblem, armyOf, waiting, A_HOME, A_BATTLE, humanById, crisisFoes, deployTarget, orderFor, neutralIn, enemyIn, contested } from '../sim/war';
import { flagCSS } from '../render/flags';
import { region, regionName, RG } from '../sim/regions';
import { tileOf, inBarracks } from '../sim/population';
import { units, unitAt, groupKeys, groupLead, occupiedUnit, qualityOf, MAX_MERGES } from '../sim/army';
import { fmt } from '../core/util';
import { hiresSprite, horseHires, hiresKey, HI_OY } from '../render/hires';
import { spriteTier } from '../render/people';
import { ELITES } from '../sim/elite';
import { pElite } from '../sim/state';
import type { Human } from '../sim/state';
import { client } from '../client';
import { cam, tileAt, flyTo } from '../render/camera';
import { armyWhere } from '../render/render';
import { armyName, renameArmy } from './armies';
import { armyStatus } from './army';
import { toast } from './hud';
import { $, setHTML, txt, hide, attr, isPhone } from './dom';

const reinAll=$('cmReinAll') as HTMLButtonElement, reinSub=$('cmReinAllSub');
const tacBtn=$('cmTac') as HTMLButtonElement;
const panel=$('command'), list=$('cmList'), count=$('cmCount'), fold=$('cmFold') as HTMLButtonElement, renameBtn=$('cmRename') as HTMLButtonElement, mergeBtn=$('cmMerge') as HTMLButtonElement;
let mode: 'list' | 'pick' | 'edit' | 'merge1' | 'merge2' = 'list', editKey=-1, focusEdit=false, mergeFirst=-1, deployPick=-1;   // (deployPick: the army whose deployment waits for the enemy to be picked)
const lastSel={ k:-1, t:0 }, DOUBLE_MS=400;   // (the row clicked last, and when: for a double click)
let folded=isPhone(), html='';
const tab=$('armiesTab'), tabN=$('armiesTabN');   // (the Armies tab of the bottom bar: on a phone the panel opens from it as a sheet, and folds away to it; since v194)

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
/** Our armies, by their lead barracks. */
const mine = () => W.armies.filter(x => x.o===PLAYER && !x.garrison).sort((a,b) => a.id-b.id);   // (the castle's garrison is the castle's: not an army of the list)
/** The army a row (a lead barracks' key) stands for. */
const armyFor = (key: number) => W.armies.find(x => x.o===PLAYER && x.plots.includes(key));
export const selectedArmy = () => { const x=client.selected>=0 ? armyOf(client.selected) : undefined; return x && x.o===PLAYER ? x : undefined; };

export function selectArmy(id: number){
  const x=armyOf(id); if (!x || x.o!==PLAYER) return;
  client.selected=x.id; folded=false; html=''; refreshCommand();
}
export function deselect(){ client.selected=-1; html=''; refreshCommand(); }

function rowName(x: Army){
  const u=unitAt(x.id) ?? x.plots.map(q => unitAt(q)).find(v => !!v), me=W.nations[PLAYER];
  return u ? armyName(me,u) : 'Army';
}
/** How many men the army has: in the field, and at its barracks. */
function strength(x: Army){
  let home=0, all=0;
  for (const k of groupKeys(PLAYER,x.id)){ const u=unitAt(k); if (!u) continue; all+=u.members.length; for (const h of u.members) if (h.war<0 && h.hp>0) home++; }
  return x.mode===A_HOME ? `${home} men` : `${x.men} out · ${home} at home`;
}
function status(x: Army){ return `${armyStatus(x)} · ${strength(x)}`; }
/** How full the army's barracks are, 0..1: its men (at home and out) over its places (since v141: the shading behind its box). */
function fullness(x: Army){
  let men=0, cap=0;
  for (const k of groupKeys(PLAYER,x.id)){ const u=unitAt(k); if (u){ men+=u.members.length; cap+=u.cap; } }
  return [cap ? Math.min(1,men/cap) : 0, men, cap] as const;
}
/* ---------- an army's quality and strength ----------
   Quality: the average tier of its soldiers (an archer tier I, an elite tier 4): under 1.75 low, under 2.5 medium, under 3.25 high, else elite,
   shown as rank stripes, one to four, in bronze, silver, gold and purple. Strength: its soldiers' hit points, summed (since v131). */
const QUALITY = [['Low','#b07a4a'],['Medium','#c9d0d6'],['High','#e8c24a'],['Elite','#c58bff']] as const;
function armyMen(x: Army){ const out: Human[]=[]; for (const k of groupKeys(PLAYER,x.id)){ const u=unitAt(k); if (u) for (const h of u.members) if (h.hp>0) out.push(h); } return out; }
/** The stripes (1 to 4, filled by the level) and the strength, as HTML. */
export function qualityBadge(level: number, avg: number, str: number){
  if (level<0) return '';
  const [name,col]=QUALITY[level];
  let svg=`<svg class="qsv" viewBox="0 0 10 14" aria-hidden="true">`;
  for (let i=0;i<4;i++){ const y=11-i*3.2; svg+=`<path d="M1 ${y+2} L5 ${y} L9 ${y+2}" fill="none" stroke="${i<=level ? col : 'rgba(255,255,255,.14)'}" stroke-width="1.8" stroke-linecap="square"/>`; }
  svg+='</svg>';
  return `<span class="qb" style="--qc:${col}" title="Quality: ${name} (average tier ${avg.toFixed(1)}) · strength ${str}">${svg}<b>${name}</b></span><span class="qs" title="Strength">⚔ ${fmt(str)}</span>`;
}
const qualityHtml = (x: Army) => { const q=qualityOf(armyMen(x)); return qualityBadge(q.level,q.avg,q.str); };
const btn = (act: string, label: string, attrs: string, opts: { off?: boolean; title?: string; cls?: string }={}) =>
  `<button class="ao ${opts.cls ?? ''}" data-act="${act}" ${attrs} ${opts.off ? 'disabled' : ''} ${opts.title ? `title="${esc(opts.title)}"` : ''}>${label}</button>`;

/** The army's orders, beside its portrait (the hint only for the army in hand). */
function orders(x: Army, open=true){
  const hint=matchMedia?.('(pointer: coarse)').matches ? 'Tap a region to move or attack.' : 'Right-click a region to move or attack.';   // (a touch screen: a tap, since v161)
  const home=armyProblem(PLAYER,x.id,'return'), rein=armyProblem(PLAYER,x.id,'reinforce'), dep=deployProblem(x);
  const foes=deployPick===x.id ? deployChoices(x) : [];
  const pickBox=foes.length>1 ? `<div class="qdpick"><span>Against</span>${foes.map(([e]) => `<button class="qdf" data-act="qdgo" data-id="${x.id}" data-o="${e}" title="${esc(W.nations[e].name)}"><i class="flag" style="${flagCSS(W.nations[e].code)}"></i></button>`).join('')}</div>` : '';
  return `${open ? `<p class="dnote">${hint}</p>` : ''}${btn('reinforce',reinLabel(x),`data-id="${x.id}"`,{ off:!!rein, cls:'rein', title: rein ?? 'Waiting men ride up to it' })}`
    +`<div class="ato2">${btn('deploy','⚑ Deploy to border',`data-id="${x.id}"`,{ off:!!dep, cls:'deploy', title: dep ?? 'Guard the border of the coming war' })}${pickBox}${btn('home','🏠 Home',`data-id="${x.id}"`,{ off:!!home, cls:'homeb', title: home ?? 'Back to barracks' })}</div>`;
}
/** The enemies army x may deploy against, each with the region it would go to (those with no border with us left out). */
function deployChoices(x: Army): [number, number][] {
  const out: [number, number][]=[];
  for (const e of crisisFoes(PLAYER)){ const r=deployTarget(PLAYER,x.id,e); if (r && !armyProblem(PLAYER,x.id,'station',r)) out.push([e,r]); }
  return out;
}
/** Why army x can't deploy to a border now, or null. */
function deployProblem(x: Army){
  if (!crisisFoes(PLAYER).length) return 'No war coming';
  if (x.mode===A_BATTLE) return 'In battle';
  return deployChoices(x).length ? null : 'No border to guard';
}
/** Army x deploys against e, to region r. */
function deploy(x: Army, e: number, r: number){
  queueCommand({ type:'army', nation:PLAYER, army:x.id, order:'station', region:r });
  deployPick=-1; toast(`${rowName(x)} → ${regionName(r)} (vs ${W.nations[e].name})`);
}
/** The reinforce button's face: how many wait at the barracks, and what pressing it does. */
function reinLabel(x: Army){
  const w=waiting(x), coming=x.coming.length;
  return w ? `<b>⇪ Send ${w} reinforcement${w===1 ? '' : 's'}</b>`
    : coming ? `<b>⇪ ${coming} on the way</b>` : `<b>⇪ Reinforce</b>`;
}
function members(ms: number[]){
  const lines=ms.map((k,i) => { const u=unitAt(k), me=W.nations[PLAYER];
    return `<div class="gm"><span class="an">${u ? esc(armyName(me,u)) : 'Army'}${i===0 ? ' <i class="grp">lead</i>' : ''}</span><span class="as">${u?.members.length ?? 0} men</span></div>`; }).join('');
  return `<div class="ato">Merged</div>${lines}${btn('unmerge','Unmerge armies',`data-k="${ms[0]}"`,{ title:'At home only' })}`;
}

/* ---------- the portrait (since v162) ---------- */
interface Fig { k: string | number; horse?: string; n: number; elite: number }
/** What army x is made of, by figure: its living men; with none yet, what its barracks train (an elite's, archers, spearmen). */
function composition(x: Army): Fig[] {
  const m=new Map<string, Fig>();
  const add=(k: string | number, elite: number, n: number) => { const id=String(k), f=m.get(id); if (f) f.n+=n; else m.set(id,{ k, elite, n, horse: elite ? ELITES[elite]?.skin.horse : undefined }); };
  for (const key of groupKeys(PLAYER,x.id)){ const u=unitAt(key); if (u) for (const h of u.members) if (h.hp>0) add(hiresKey(1,h.elite,spriteTier(h)),h.elite,1); }
  if (!m.size) for (const key of groupKeys(PLAYER,x.id)){
    const u=unitAt(key); if (!u) continue;
    const e=u.plots.map(q => pElite[q]).find(v => v) ?? 0;
    if (u.eliteCap && e) add(e,e,u.eliteCap);
    if (u.archCap) add('t4',0,u.archCap);
    const rest=u.cap-u.eliteCap-u.archCap; if (rest>0) add('t1',0,rest);
  }
  return [...m.values()];
}
/** Five figures in proportion to the army's make-up (the largest remainders round up; professionals first on a tie). */
function pickFive(figs: Fig[]): Fig[] {
  const total=figs.reduce((k,f) => k+f.n,0); if (!total) return [];
  const order=figs.slice().sort((a,b) => b.n-a.n || (+(b.elite>0) - +(a.elite>0)));
  const q=order.map(f => f.n/total*5), base=q.map(Math.floor);
  let left=5-base.reduce((a,b) => a+b,0);
  const rank=order.map((_,i) => i).sort((a,b) => (q[b]-base[b])-(q[a]-base[a]) || (+(order[b].elite>0) - +(order[a].elite>0)) || order[b].n-order[a].n);
  for (const i of rank){ if (left<=0) break; base[i]++; left--; }
  const out: Fig[]=[]; order.forEach((f,i) => { for (let j=0;j<base[i];j++) out.push(f); });
  return out;
}
const PW_=76, PH_=48;
/** The portrait of five figures: two in the back row, three in front (the most numerous in the middle). */
function drawPortrait(c: HTMLCanvasElement, five: Fig[], o: number){
  if (c.width!==PW_){ c.width=PW_; c.height=PH_; }
  const g=c.getContext('2d')!; g.imageSmoothingEnabled=false; g.clearRect(0,0,PW_,PH_);
  // slots: back row first (drawn behind), then the front; the middle of the front takes the first figure
  const front=[five[1], five[0], five[2]], back=[five[3], five[4]];
  const put=(f: Fig | undefined, cx: number, feet: number) => {
    if (!f) return;
    const look=typeof f.k==='number' ? (f.k*7)&15 : (cx*5)&15;
    const man=hiresSprite(o,f.k,look,0,false,0,!!f.horse); if (!man) return;
    const x=Math.round(cx-12);
    if (f.horse){ g.drawImage(horseHires(o,0,false,f.horse),x,feet-18); g.drawImage(man,x,feet-36); }
    else g.drawImage(man,x,feet-HI_OY-19);
  };
  put(back[0],25,PH_-9); put(back[1],51,PH_-9);
  put(front[0],12,PH_-3); put(front[1],38,PH_-2); put(front[2],64,PH_-3);
}

export function refreshCommand(){
  attr(tacBtn,'aria-pressed',String(client.tactical));   // (a new game turns it off)
  const me=W.nations[PLAYER];
  const A=me ? mine() : [];
  const t=tab as HTMLButtonElement;
  if (!A.length || client.state!=='play'){ hide(panel,true); if (!t.disabled){ t.disabled=true; txt(tabN,''); attr(tab,'aria-expanded','false'); } return; }
  hide(panel,false); if (t.disabled) t.disabled=false;
  txt(tabN,String(A.length)); attr(tab,'aria-expanded',String(!folded));
  if (client.selected>=0 && !A.some(x => x.id===client.selected)) client.selected=-1;
  panel.classList.toggle('folded',folded); panel.classList.toggle('picked',!folded && client.selected>=0);   // (on a phone: folded, only the tab; an army in hand, only its card, the map clear to order it)
  txt(count,String(A.length));
  // Reinforce all: how many wait at the barracks of the armies out in the field, and how many armies would send for them
  let waitAll=0, armiesAll=0; for (const x of A){ if (!armyProblem(PLAYER,x.id,'reinforce')){ waitAll+=waiting(x); armiesAll++; } }
  const out=A.some(x => x.mode!==A_HOME);
  hide(reinAll,folded || !out); if (reinAll.disabled!==!armiesAll) reinAll.disabled=!armiesAll;
  const sub=armiesAll ? `${waitAll} men → ${armiesAll} arm${armiesAll===1 ? 'y' : 'ies'}` : A.some(x => x.coming.length) ? 'On their way' : 'Nobody waiting';
  txt(reinSub,sub);
  attr(fold,'aria-expanded',String(!folded)); txt(fold,folded ? '▸' : '▾');
  const U=(units[PLAYER] ?? []).slice().sort((a,b) => a.key-b.key);
  let next='';
  if (!folded){
    if (mode==='edit'){
      const u=unitAt(editKey), cur=u ? armyName(me,u) : 'Army';
      next=`<div class="rename"><p class="dnote">New name for ${esc(cur)}</p><input id="cmNameIn" maxlength="20" placeholder="Army" value="${esc(cur)}" aria-label="Army name"><div class="ato2"><button class="ao" data-act="save">Save</button><button class="ao" data-act="cancel">Cancel</button></div></div>`;
    } else if (mode==='pick') next=`<p class="dnote">${isPhone() ? 'Tap' : 'Click'} the army to rename.</p>`+A.map(x => `<button class="ahead" data-act="pick" data-k="${x.id}"><span class="an">${esc(rowName(x))}</span></button>`).join('');
    else if (mode==='merge1') next=`<p class="dnote">Pick the lead army (home only).</p>`+A.filter(x => x.mode===A_HOME && groupKeys(PLAYER,x.id).length<=MAX_MERGES).map(x => `<button class="ahead" data-act="m1" data-k="${x.id}"><span class="an">${esc(rowName(x))}</span></button>`).join('');
    else if (mode==='merge2') next=`<p class="dnote">Pick the army to merge in.</p>`+A.filter(x => x.id!==mergeFirst && x.mode===A_HOME && groupKeys(PLAYER,x.id).length===1).map(x => `<button class="ahead" data-act="m2" data-k="${x.id}"><span class="an">${esc(rowName(x))}</span></button>`).join('');
    else next=A.map(x => { const ms=groupKeys(PLAYER,groupLead(PLAYER,x.id)), open=x.id===client.selected, occ=ms.some(k => { const u=unitAt(k); return !!u && occupiedUnit(u); });
      return `<div class="arow acard${open ? ' open' : ''}${occ ? ' occ' : ''}">`
        +`<button class="ahead aport" data-act="sel" data-k="${x.id}" aria-pressed="${open}" aria-label="${open ? 'Selected: ' : 'Select '}${esc(rowName(x))}" title="${open ? 'Selected: right-click (or tap) a region to order it. Double-click: fly to it' : 'Select this army'}">`
          +`<span class="apin"><canvas class="apc" data-pc="${x.id}" width="${PW_}" height="${PH_}" aria-hidden="true"></canvas>`
          +`<span class="asel" aria-hidden="true">${open ? '✔ Selected' : 'Select'}</span>`
          +`<span class="afill" aria-hidden="true"><i data-fill="${x.id}"></i><b data-men="${x.id}"></b></span></span></button>`
        +`<div class="aside"><div class="an"><span class="anm">${esc(rowName(x))}${ms.length>1 ? ` <i class="grp">+${ms.length-1}</i>` : ''}</span></div><span class="aq" data-q="${x.id}"></span>`
          +`${occ ? '<span class="aocc">⚠ Barracks occupied: no recruits</span>' : ''}<span class="as" data-live="${x.id}"></span>${orders(x,open)}</div>`
        +`${open && ms.length>1 ? `<div class="amem">${members(ms)}</div>` : ''}</div>`; }).join('');
  }
  attr(mergeBtn,'aria-pressed',String(mode==='merge1' || mode==='merge2')); hide(mergeBtn,U.length<2);
  attr(renameBtn,'aria-pressed',String(mode==='pick' || mode==='edit')); hide(renameBtn,!U.length);
  if (next!==html){ html=next; setHTML(list,next); }
  if (focusEdit && mode==='edit'){ focusEdit=false; const inp=$('cmNameIn') as HTMLInputElement | null; if (inp){ inp.focus(); inp.select(); } }
  for (const el of list.querySelectorAll<HTMLElement>('[data-live]')){ const x=armyOf(+el.dataset.live!); if (x) txt(el,status(x)); }
  // (how full: a scale since v189, the compositor's to move; a width before, laid out again every frame it moved. Written as the page reads it back)
  for (const el of list.querySelectorAll<HTMLElement>('[data-fill]')){ const x=armyOf(+el.dataset.fill!); if (!x) continue; const [f,men,cap]=fullness(x), v=`scaleX(${Math.round(f*1000)/1000})`;
    if (el.style.transform!==v) el.style.transform=v; const t=`${men} / ${cap}`, b=el.nextElementSibling as HTMLElement | null; if (b) txt(b,t); }
  for (const el of list.querySelectorAll<HTMLCanvasElement>('canvas[data-pc]')){ const x=armyOf(+el.dataset.pc!); if (!x) continue;
    const five=pickFive(composition(x)), key=five.map(f => String(f.k)+(f.horse ?? '')).join(',');
    if (el.dataset.key!==key){ el.dataset.key=key; drawPortrait(el,five,PLAYER); } }
  for (const el of list.querySelectorAll<HTMLElement>('[data-q]')){ const x=armyOf(+el.dataset.q!); if (!x) continue; setHTML(el,qualityHtml(x)); }
  for (const el of list.querySelectorAll<HTMLButtonElement>('button[data-act="home"]')){ const off=!!armyProblem(PLAYER,+el.dataset.id!,'return'); if (el.disabled!==off) el.disabled=off; }
  if (deployPick>=0 && !A.some(x => x.id===deployPick && x.id===client.selected)) deployPick=-1;
  // (the reinforce buttons' labels: in the list's HTML, written with it; since v189 not again here, over the list's own nodes)
  for (const el of list.querySelectorAll<HTMLButtonElement>('button[data-act="reinforce"]')){ const off=!!armyProblem(PLAYER,+el.dataset.id!,'reinforce'); if (el.disabled!==off) el.disabled=off; }
}

list.addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return;
  const act=b.dataset.act;
  if (act==='sel'){
    // a second click on the same row straight after the first (a double click): the army stays in hand and the camera flies to it (since v124)
    const k=+b.dataset.k!, t=performance.now(), twice=lastSel.k===k && t-lastSel.t<DOUBLE_MS;
    lastSel.k=twice ? -1 : k; lastSel.t=t;
    if (twice){ client.selected=k; const x=armyOf(k); if (x){ const [ax,ay]=armyWhere(x); flyTo(ax*K,ay*K,Math.max(cam.zoom,4*cam.dpr/K)); } }
    else client.selected=client.selected===k ? -1 : k;
    html=''; refreshCommand(); return;
  }
  if (act==='pick'){ editKey=+b.dataset.k!; mode='edit'; focusEdit=true; html=''; refreshCommand(); return; }
  if (act==='cancel'){ mode='list'; html=''; refreshCommand(); return; }
  if (act==='save'){ saveName(); return; }
  if (act==='m1'){ mergeFirst=+b.dataset.k!; mode='merge2'; html=''; refreshCommand(); return; }
  if (act==='m2'){ queueCommand({ type:'merge', nation:PLAYER, a:mergeFirst, b:+b.dataset.k! }); client.selected=mergeFirst; mode='list'; mergeFirst=-1; html=''; refreshCommand(); return; }
  if (act==='unmerge'){ queueCommand({ type:'unmerge', nation:PLAYER, key:+b.dataset.k! }); html=''; return; }
  if (act==='deploy'){
    const x=armyOf(+b.dataset.id!); if (!x) return;
    const ch=deployChoices(x);
    // one enemy, or all of them met at the same place: it goes at once; else a flag for each, to pick whose border
    if (ch.length===1 || new Set(ch.map(c => c[1])).size===1) deploy(x,ch[0][0],ch[0][1]);
    else if (ch.length) deployPick=deployPick===x.id ? -1 : x.id;
    html=''; refreshCommand(); return;
  }
  if (act==='qdgo'){
    const x=armyOf(+b.dataset.id!), e=+b.dataset.o!; if (!x) return;
    const r=deployTarget(PLAYER,x.id,e); if (r) deploy(x,e,r);
    html=''; refreshCommand(); return;
  }
  if (act==='home') queueCommand({ type:'army', nation:PLAYER, army:+b.dataset.id!, order:'return' });
  else if (act==='reinforce') queueCommand({ type:'army', nation:PLAYER, army:+b.dataset.id!, order:'reinforce' });
  html='';
});
function saveName(){
  const inp=$('cmNameIn') as HTMLInputElement | null, x=armyOf(editKey), u=x ? unitAt(x.id) ?? x.plots.map(q => unitAt(q)).find(v => !!v) : undefined;
  if (inp && u) renameArmy(u,inp.value);
  mode='list'; html=''; refreshCommand();
}
/** The tactical view on or off (since v196: the button in the panel's head, or T): the map plain grey, no buildings, only the armies. */
export function toggleTactical(on=!client.tactical){
  client.tactical=on; tacBtn.setAttribute('aria-pressed',String(on)); document.body.classList.toggle('tactical',on);
  toast(on ? 'Tactical view: your armies green, allies blue, enemies red' : 'Tactical view off');
}
tacBtn.addEventListener('click',() => toggleTactical());
renameBtn.addEventListener('click',() => { mode=mode==='pick' ? 'list' : 'pick'; folded=false; html=''; refreshCommand(); });
mergeBtn.addEventListener('click',() => { mode=mode==='merge1' || mode==='merge2' ? 'list' : 'merge1'; mergeFirst=-1; folded=false; html=''; refreshCommand(); });
list.addEventListener('keydown', e => { if ((e.target as HTMLElement).id!=='cmNameIn') return; if (e.key==='Enter'){ e.preventDefault(); saveName(); } else if (e.key==='Escape'){ e.stopPropagation(); mode='list'; html=''; refreshCommand(); } });
fold.addEventListener('click',() => toggleArmies());
/** Opens (true), folds (false) or flips the armies panel. On a phone, folded, the army in hand is let go: with the panel away a tap on the
    map is a tap on the map (else a tap on a neighbour's land would send it there, with nothing on the screen to say it was in hand). */
export function toggleArmies(open?: boolean){
  const f=open===undefined ? !folded : !open; if (f===folded) return;
  folded=f; if (folded && isPhone()) client.selected=-1;
  html=''; refreshCommand();
}
export const armiesOpen = () => !folded && !panel.hidden;
tab.addEventListener('click',() => toggleArmies());
reinAll.addEventListener('click',() => { if (reinAll.disabled) return; queueCommand({ type:'reinforceAll', nation:PLAYER }); reinAll.disabled=true; toast('Reinforcements sent'); });

/** The army of ours with a man near device pixel (sx,sy), if any: within 8 screen pixels of a man for a mouse, 22 for a finger (since v209:
    a fingertip covers a dozen men of the picture, and 8 made a phone player tap and tap again). */
export function armyAt(sx: number, sy: number, finger=false): Army | undefined {
  const wx=(cam.x+sx/cam.zoom)/K, wy=(cam.y+sy/cam.zoom)/K, r=Math.max(2.5,(finger ? 22 : 8)*cam.dpr/cam.zoom/K);
  let best: Army | undefined, bd=r*r;
  const byId={ get: humanById };   // (the simulation's own index: since v112)
  for (const x of mine()){
    for (const f of x.rows) for (const id of f){ const h=id ? byId.get(id) : undefined; if (!h || inBarracks(h)) continue; const d=(h.x-wx)**2+(h.y-2-wy)**2; if (d<bd){ bd=d; best=x; } }   // (one inside his barracks can't be clicked: the barracks can)
  }
  return best;
}
/** A right-click on the map at device pixel (sx,sy): with an army in hand, its order for the region there; else the army there is taken in hand. */
export function rightClick(sx: number, sy: number){
  const x=selectedArmy();
  if (!x){ const y=armyAt(sx,sy); if (y) selectArmy(y.id); return; }
  const t=tileAt(sx,sy), r=t>=0 ? region[t] : 0;
  if (!r && t>=0 && !isLand[t] && RG.sea[t]){   // (the sea: to that spot on it, and it holds there; since v113, since v173 the spot itself)
    const z=RG.sea[t], why=armyProblem(PLAYER,x.id,'sail',0,t);
    if (why){ toast(why); return; }
    queueCommand({ type:'army', nation:PLAYER, army:x.id, order:'sail', tile:t }); toast(`${rowName(x)} → ${RG.seaName[z]}`); return;
  }
  if (!r){ const y=armyAt(sx,sy); if (y) selectArmy(y.id); else deselect(); return; }
  const order=orderFor(PLAYER,x.id,r);   // (an enemy's ground: an attack; ours, an ally's, or ground we occupy: stationed there, to keep it)
  const why=armyProblem(PLAYER,x.id,order,r);
  if (why){ const y=armyAt(sx,sy); if (y && y!==x){ selectArmy(y.id); return; } toast(why); return; }
  queueCommand({ type:'army', nation:PLAYER, army:x.id, order, region:r });
  const fighting=W.armies.some(y => y!==x && y.o===PLAYER && region[tileOf(y.x,y.y)]===r && y.mode===A_BATTLE);
  // (sent into a contested region it may not occupy, an enemy's land there beside a neutral's: why it only holds there; since v196)
  const nb=order==='station' && !W.rOwner[r] && contested(r) && enemyIn(r,PLAYER) ? neutralIn(r,PLAYER) : 0;
  toast(nb ? `${rowName(x)} → ${regionName(r)} (no occupation: ${W.nations[nb].name} has land there)` : `${rowName(x)} → ${regionName(r)}`);
}
