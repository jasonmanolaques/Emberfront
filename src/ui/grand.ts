/* ---------- the Grand Ducat on screen (since v200; the rules: sim/grand.ts, sim/worldwar.ts) ----------
   The crown meter under the player's treasury (how near the 50,000 ducats are; the claim, or the rising against one, once they are there);
   the banner at the top of the screen through the claim's 4 minutes, the 2 minutes the world takes sides, the world war and its end; the side
   picker; the world war's one plate in the war bar; the marks on the board. Patched in place, 5 times a second at most: the bars move by
   transform alone, the text only when it changes. */
import { PLAYER, GAME_SPEED } from '../core/constants';
import { fmt } from '../core/util';
import { W } from '../sim/state';
import { queueCommand } from '../sim/sim';
import { flagCSS } from '../render/flags';
import { $, txt, hide, attr, setHTML, tip } from './dom';
import { client } from '../client';
import { weariness } from '../sim/worldwar';
import { cam, focusOn } from '../render/camera';
import { TW, TH } from '../core/constants';
import { grandOn, GD_GOLD, GD_NONE, GD_CLAIM, GD_RALLY, GD_WAR, GD_WON, GD_CLAIM_TICKS, GD_RALLY_TICKS, S_DUCAT, S_RIVAL, claimProblem, rivalProblem,
  sideProblem, yieldProblem, sideOf, sideMembers, sideStrength, sideLand, phaseLeft, boundTo, acrossSides, contribution, capitulated, sideDeaths, sideKills } from '../sim/grand';

const SEC = 10*GAME_SPEED;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);
const clock = (ticks: number) => { const s=Math.max(0,Math.ceil(ticks/SEC)); return `${(s/60)|0}:${String(s%60).padStart(2,'0')}`; };
const nm = (o: number) => o===PLAYER ? 'You' : W.nations[o]?.name ?? '';
const flag = (o: number, cls='flag') => `<i class="${cls}" style="${flagCSS(W.nations[o]?.code ?? '')}"></i>`;
/** The crown, and the crossed swords (inline, so they take the colour of their text). */
export const CROWN = '<svg class="gdi crown" viewBox="0 0 22 16" aria-hidden="true"><path d="M1 4.5 6 9.5 11 1.5 16 9.5 21 4.5 19 14H3z" fill="currentColor"/><path d="M3 14h16v2H3z" fill="currentColor" opacity=".75"/><circle cx="1.6" cy="3.6" r="1.6" fill="currentColor"/><circle cx="11" cy="1.6" r="1.6" fill="currentColor"/><circle cx="20.4" cy="3.6" r="1.6" fill="currentColor"/><circle cx="11" cy="10.5" r="1.4" fill="#c2273d"/></svg>';
export const SWORDS = '<svg class="gdi swords" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1h2.6l8.2 8.2-1.3 1.3L2.3 2.3 1 3.6z M15 1h-2.6L4.2 9.2l1.3 1.3 8.2-8.2L15 3.6z" fill="currentColor"/><path d="M2.6 10.6l2.8 2.8-1 1-1-1-1.6 1.6-1-1 1.6-1.6-1-1z M13.4 10.6l-2.8 2.8 1 1 1-1 1.6 1.6 1-1-1.6-1.6 1-1z" fill="currentColor" opacity=".8"/></svg>';
const sideName = (s: number) => { const L=s===S_DUCAT ? W.gd.ducat : W.gd.rival; return `${s===S_DUCAT ? 'Crown' : 'League'} of ${W.nations[L]?.name ?? ''}`; };

/* ---------- the parts, made once ---------- */
const banner=$('grand'), bIco=$('gdIco'), bTitle=$('gdTitle'), bTime=$('gdTime'), bTimeCap=$('gdTimeCap'), bBar=$('gdBar'), bFillD=$('gdFillD'), bFillR=$('gdFillR'),
  bSub=$('gdSub'), bActs=$('gdActs'), bLand=$('gdLand'), bLandD=$('gdLandD'), bL0=$('gdL0'), bLkD=$('gdLkD'), bLkR=$('gdLkR'), bCountD=$('gdCountD'), bCountR=$('gdCountR');
const crown=$('gdCrown'), cFill=$('gdCrownFill'), cText=$('gdCrownText'), cBtn=$('gdClaim') as HTMLButtonElement;
const pick=$('gdPick');
const scale = (el: HTMLElement, k: number) => { const v=`scaleX(${Math.max(0,Math.min(1,k)).toFixed(4)})`; if (el.dataset.t!==v){ el.dataset.t=v; el.style.transform=v; } };
const cls = (el: HTMLElement, c: string) => { if (el.dataset.c!==c){ el.dataset.c=c; el.className=c; } };

/** The player answered the picker, or closed it: it doesn't open again on its own. */
let pickedAway=false, yieldArm=0, last=0, wantSides=false, bannerH=0;
export function resetGrandUI(){ slide=0; pickedAway=false; yieldArm=0; last=0; hide(pick,true); hide(banner,true); hide(crown,true); lastActs=''; lastPick=''; clearTimeout(heraldT); hide($('gdHerald'),true); }
/* ---------- the herald: the claim, the rising, the world war proclaimed in the middle of the screen for 4 s (game.ts) ---------- */
let heraldT=0, heraldEnd=0;
export function herald(kind: 'claim' | 'rival' | 'war', title: string, sub: string){
  const h=$('gdHerald'); if (!h) return;
  setHTML(h.querySelector('.ico') as HTMLElement,kind==='claim' ? CROWN : SWORDS);
  txt(h.querySelector('.t') as HTMLElement,title); txt(h.querySelector('.s') as HTMLElement,sub);
  h.className=`gdherald ${kind}`; hide(h,false);
  void h.offsetWidth; h.classList.add('go');   // (the animation from the start, for a second one in a row too)
  clearTimeout(heraldT); heraldT=window.setTimeout(() => hide(h,true),4100); heraldEnd=performance.now()+3300;   // (the side picker waits for it)
}
function act(a: 'claim' | 'rival' | 'side' | 'yield', side?: number){ queueCommand({ type:'grand', nation:PLAYER, act:a, ...(side ? { side } : {}) }); }

/* ---------- each frame (hud.ts updateHUD) ---------- */
let lastActs='';
export function updateGrand(now: number){
  if (!grandOn() || !W.nations[PLAYER]){ hide(banner,true); hide(crown,true); hide(pick,true); return; }
  if (now-last<200) return;
  last=now;
  const g=W.gd, me=W.nations[PLAYER], ph=g.phase, alive=me.alive;
  crownMeter(ph,alive);
  if (ph===GD_NONE){ hide(banner,true); hide(pick,true); return; }
  hide(banner,false);
  cls(banner,`plate gd p${ph}${ph===GD_WON ? (g.winner===PLAYER || sideOf(PLAYER)===sideOf(g.winner) && g.how!=='time' && sideOf(PLAYER) ? ' mine' : '') : ''}`);
  let acts='';
  if (ph===GD_CLAIM){
    setHTML(bIco,CROWN);
    setHTML(bTitle,g.ducat===PLAYER ? '<b>You claim the Grand Ducat</b>' : `${flag(g.ducat)}<b>${esc(nm(g.ducat))}</b> claims the Grand Ducat`);
    txt(bTime,clock(phaseLeft())); txt(bTimeCap,'left');
    scale(bFillD,1-phaseLeft()/GD_CLAIM_TICKS); scale(bFillR,0);
    hide(bLand,true);
    txt(bSub,g.ducat===PLAYER ? 'Hold out: if no Grand Rival rises in time, you win the match' : `If no Grand Rival rises in time, ${nm(g.ducat)} wins the match`);
    if (alive && g.ducat!==PLAYER){
      const no=rivalProblem(PLAYER);
      acts=`<button type="button" class="gdb rival" data-gd="rival"${no ? ' disabled' : ''} title="${esc(no ?? 'Every tie with the claimant is cut; the world takes sides for 2 minutes, then a world war')}">${SWORDS}<span>Rise as Grand Rival</span></button>`
        +(no ? `<span class="gdneed">${fmt(Math.max(0,me.gold))} / ${fmt(GD_GOLD)} ducats</span>` : '');
    }
  } else if (ph===GD_RALLY || ph===GD_WAR){
    const D=g.ducat, R=g.rival, a0=sideStrength(S_DUCAT), b0=sideStrength(S_RIVAL), a=a0+b0 ? a0 : 1, b=a0+b0 ? b0 : 1, t=a+b;
    setHTML(bIco,SWORDS);
    setHTML(bTitle,ph===GD_RALLY ? `${flag(D)}<b class="d">${esc(nm(D))}</b><span class="vs">vs</span><b class="r">${esc(nm(R))}</b>${flag(R)}`
      : `<span class="ww">World War</span> ${flag(D)}<b class="d"><span class="lg">Crown of </span>${esc(nm(D))}</b><span class="vs">vs</span><b class="r"><span class="lg">League of </span>${esc(nm(R))}</b>${flag(R)}`);
    if (ph===GD_RALLY){ txt(bTime,clock(phaseLeft())); txt(bTimeCap,'to war'); }
    else { txt(bTime,clock(W.tickN-g.at)); txt(bTimeCap,'of war'); }
    scale(bFillD,a/t); scale(bFillR,b/t);
    const la=sideLand(S_DUCAT), lb=sideLand(S_RIVAL);
    hide(bLand,ph!==GD_WAR);
    if (ph===GD_WAR){   // (the Crown's share of the land; the marks: where it began, and where each side's computer leader gives up: worldwar.ts)
      scale(bLandD,la/((la+lb) || 1));
      const w=weariness((W.tickN-g.at)/(60*SEC));
      mark(bL0,g.share0); mark(bLkD,W.nations[D].isPlayer ? -1 : g.share0-w); mark(bLkR,W.nations[R].isPlayer ? -1 : g.share0+w);
    }
    txt(bCountD,`${sideMembers(S_DUCAT).length} · ⚔ ${fmt(a0)}`); txt(bCountR,`⚔ ${fmt(b0)} · ${sideMembers(S_RIVAL).length}`);
    const mine=sideOf(PLAYER);
    if (!alive) txt(bSub,ph===GD_RALLY ? 'The world takes sides' : `Until ${nm(D)} or ${nm(R)} capitulates`);
    else if (PLAYER===D || PLAYER===R) txt(bSub,ph===GD_RALLY ? `You lead the ${sideName(mine)}: the world takes sides` : `You lead the ${sideName(mine)}: hold your castle`);
    else if (mine) txt(bSub,`You fight for the ${sideName(mine)}${g.chose[PLAYER]<0 ? ' (placed there)' : ''}`);
    else if (boundTo(PLAYER)) txt(bSub,`${nm(boundTo(PLAYER))}, your overlord, chooses your side`);
    else txt(bSub,`Choose a side, or be placed where the sides are even`);
    const on=client.coalView===-1 || wantSides;
    acts=`<button type="button" class="gdb map${on ? ' on' : ''}" data-gd="sides" aria-pressed="${on}" title="Show the two sides on the map">Sides</button>`;
    if (alive && ph===GD_RALLY && !sideProblem(PLAYER,S_DUCAT)) acts+=`<button type="button" class="gdb pick" data-gd="pick">Choose a side</button>`;
    if (alive && !yieldProblem(PLAYER) && ph===GD_WAR){
      const armed=performance.now()-yieldArm<4000;
      acts+=`<button type="button" class="gdb yield${armed ? ' armed' : ''}" data-gd="yield" title="${esc(`The ${sideName(otherOf(mine))} wins the match`)}">${armed ? 'Sure? Capitulate' : 'Capitulate'}</button>`;
    }
  } else if (ph===GD_WON){
    setHTML(bIco,CROWN);
    setHTML(bTitle,g.winner===PLAYER ? '<b>You are the Grand Ducat</b>' : `${flag(g.winner)}<b>${esc(nm(g.winner))}</b> is the Grand Ducat`);
    txt(bTime,''); txt(bTimeCap,'');
    scale(bFillD,1); scale(bFillR,0); hide(bLand,true);
    txt(bSub,g.how==='time' ? 'No rival rose against the claim' : g.how==='yield' ? `${nm(g.loser)} capitulated${g.peace.length ? ': the world war is ending' : ''}` : `${nm(g.loser)} fell${g.peace.length ? ': the world war is ending' : ''}`);
    hide(pick,true);
  }
  if (wantSides && client.overview>=1){ wantSides=false; client.coalView=-1; }   // (zoomed out: the sides shown)
  if (acts!==lastActs){ lastActs=acts; setHTML(bActs,acts); }
  hide(bActs,!acts);
  { const h=Math.ceil(banner.offsetHeight+8); if (h!==bannerH && h>8){ bannerH=h; document.getElementById('game')?.style.setProperty('--gdh',`${h}px`); } }   // (on a phone the war bar and the toasts go under it; read 5 times a second, written when it changes)
  hide(bCountD,ph!==GD_RALLY && ph!==GD_WAR); hide(bCountR,ph!==GD_RALLY && ph!==GD_WAR);
  bBar.classList.toggle('split',ph===GD_RALLY || ph===GD_WAR);
  // the picker: by itself once, when the rival rises; then from the banner's button
  if (ph===GD_RALLY && alive && !sideProblem(PLAYER,S_DUCAT)){ if (!pickedAway && pick.hidden && performance.now()>=heraldEnd) hide(pick,false); if (!pick.hidden) drawPick(); }
  else hide(pick,true);
}
const otherOf = (s: number) => s===S_DUCAT ? S_RIVAL : S_DUCAT;
/** A mark on the land bar at share x (outside 0..1: none). Written only when it moves a tenth of a percent. */
function mark(el: HTMLElement, x: number){
  const off=!(x>0 && x<1); hide(el,off); if (off) return;
  const v=`${(x*100).toFixed(1)}%`; if (el.style.left!==v) el.style.left=v;
}
/** The crown meter in the treasury box: the way to 50,000 ducats, and the claim (or the rising) once they are there. */
function crownMeter(ph: number, alive: boolean){
  const me=W.nations[PLAYER], show=alive && (ph===GD_NONE || (ph===GD_CLAIM && W.gd.ducat!==PLAYER));
  hide(crown,!show); if (!show) return;
  const k=Math.max(0,me.gold)/GD_GOLD, can=ph===GD_NONE ? !claimProblem(PLAYER) : !rivalProblem(PLAYER);
  scale(cFill,k);
  crown.classList.toggle('ready',can); crown.classList.toggle('rival',ph===GD_CLAIM);
  txt(cText,can ? (ph===GD_NONE ? 'The crown is within reach' : 'You can rise against the claim') : `${Math.floor(Math.min(1,k)*100)}% of ${fmt(GD_GOLD)} for the ${ph===GD_NONE ? 'Grand Ducat' : 'Grand Rival'}`);
  hide(cBtn,!can);
  txt(cBtn,ph===GD_NONE ? 'Claim the Grand Ducat' : 'Rise as Grand Rival');
  attr(cBtn,'data-gd',ph===GD_NONE ? 'claim' : 'rival');
  tip(cBtn,ph===GD_NONE ? 'Every kingdom sees it: if no rival with 50,000 ducats rises within 4 minutes, you win the match' : 'Every tie with the claimant is cut; the world takes sides for 2 minutes, then a world war');
}

/* ---------- the side picker ---------- */
let lastPick='';
function drawPick(){
  const g=W.gd, M=W.M, me=PLAYER;
  const card=(s: number) => {
    const L=s===S_DUCAT ? g.ducat : g.rival, ms=sideMembers(s), str=sideStrength(s);
    let allies=0, foes=0, near=0; for (let i=0;i<ms.length;i++){ const o=ms[i]; if (W.ally[me*M+o]) allies++; if (W.wars[me*M+o]) foes++; if (W.contact[me*M+o]) near++; }
    const notes=[allies ? `${allies} of your allies` : '', near ? `${near} neighbour${near>1 ? 's' : ''}` : '', foes ? `${foes} at war with you` : ''].filter(Boolean).join(' · ');
    const flags=ms.slice(0,12).map(o => flag(o)).join('')+(ms.length>12 ? `<em>+${ms.length-12}</em>` : '');
    return `<button type="button" class="gdp-card ${s===S_DUCAT ? 'd' : 'r'}" data-gd="side" data-side="${s}"><span class="gdp-ico">${s===S_DUCAT ? CROWN : SWORDS}</span>${flag(L,'bigflag')}`
      +`<span class="gdp-name">${esc(sideName(s))}</span><span class="gdp-role">${s===S_DUCAT ? 'with the Grand Ducat' : 'with the Grand Rival'}</span>`
      +`<span class="gdp-stats"><b>${ms.length} kingdom${ms.length>1 ? 's' : ''}</b> · <b>⚔ ${fmt(str)}</b></span><span class="gdp-flags">${flags}</span>`
      +`<span class="gdp-notes">${notes || '&nbsp;'}</span><span class="gdp-go">${s===S_DUCAT ? 'Join the Crown' : 'Join the League'}</span></button>`;
  };
  const html=`<button type="button" class="x" data-gd="close" aria-label="Close" title="Close: choose later from the banner">×</button>`
    +`<h2>${SWORDS}The world takes sides</h2><p class="gdp-sub">${esc(nm(g.rival))} rises against ${esc(nm(g.ducat))}'s claim. When the time is up, every kingdom of one side is at war with every kingdom of the other, until one of the two capitulates.</p>`
    +`<div class="gdp-cards">${card(S_DUCAT)}${card(S_RIVAL)}</div>`
    +`<p class="gdp-note">Choose within <b>${clock(phaseLeft())}</b>, or be placed on the weaker side. Your choice is final${W.nations.slice(1).some(n => n.alive && W.leader[n.id]===me) ? ': your protectorates follow you' : ''}.</p>`;
  if (html!==lastPick){ lastPick=html; setHTML(pick,html); }
}

/* ---------- the world war's plate in the war bar (diplomacy.ts) ---------- */
/** Does the war bar leave the player's war with o to the world war's plate? */
export const inWorldWar = (o: number) => acrossSides(PLAYER,o) || (W.gd.phase===GD_WON && !!W.gd.side[PLAYER] && !!W.gd.side[o] && W.gd.side[PLAYER]!==W.gd.side[o]);
/** The plate: the two sides, their might, and the enemies at the player's own front, the strongest first (in the world war a region taken is
    the taker's at once: modes.ts conquest). */
export function grandPlate(): string {
  const g=W.gd, mine=sideOf(PLAYER);
  if (g.phase!==GD_WAR || !mine || !W.nations[PLAYER]?.alive) return '';
  const M=W.M, a=sideStrength(S_DUCAT), b=sideStrength(S_RIVAL), t=a+b || 1, foes: number[]=[];
  for (let o=1;o<M;o++) if (acrossSides(PLAYER,o) && W.nations[o].alive && W.contact[PLAYER*M+o]) foes.push(o);
  foes.sort((p,q) => W.nations[q].strength-W.nations[p].strength || p-q);
  const fronts=foes.slice(0,6).map(o => `<div class="wfront"><span class="wfl">${flag(o)}<span class="wn">${esc(W.nations[o].name)}</span></span><b class="wstr">⚔ ${fmt(W.nations[o].strength)}</b></div>`).join('')
    +(foes.length>6 ? `<div class="wfront more">and ${foes.length-6} more at your borders</div>` : '')
    +(!foes.length ? `<div class="wfront more">No enemy at your borders</div>` : '');
  const lead=mine===S_DUCAT ? g.rival : g.ducat, dD=sideDeaths(S_DUCAT), dR=sideDeaths(S_RIVAL);
  return `<div class="front war gdwar"><div class="fhead"><span class="chip war">${SWORDS}<span>World War · ${mine===S_DUCAT ? 'Crown' : 'League'} against <span class="wn">${esc(W.nations[lead].name)}</span></span></span></div>`
    +`<div class="gdtug"><span class="d">${esc(sideName(S_DUCAT))}</span><span class="r">${esc(sideName(S_RIVAL))}</span><i class="bar"><i class="fd" style="transform:scaleX(${(a+b ? a/t : 0.5).toFixed(3)})"></i></i><span class="gdtip">Take ${esc(W.nations[lead].name)}'s castle, or hold yours, to end it</span></div>`
    +`<div class="gdcas" title="Soldiers killed in the world war"><span class="d">☠ ${fmt(dD)}</span><span class="all">${fmt(dD+dR)} fallen in the world war</span><span class="r">☠ ${fmt(dR)}</span></div>${fronts}</div>`;
}

/* ---------- the board in the world war (hud.ts; since v201): two slides, a side's on each ----------
   Each kingdom of the side with the soldiers it has killed of the other side and lost to it, and whether it stands or has capitulated, those
   that have given the most to the war first (a death a point, a kill three: grand.ts contribution). The player's side is shown first. */
let slide=0, boardWide=false;
/** The world war's board ('' while there is none): the side `slide` shows, its totals, and its kingdoms (all of them on the overview, else
    the first six and the player). */
export function sidesBoard(wide: boolean): string {
  boardWide=wide;
  const g=W.gd; if (!grandOn() || (g.phase!==GD_WAR && g.phase!==GD_WON) || !g.rival || !g.side[g.ducat] || !g.side[g.rival]) return '';
  const s=slide || sideOf(PLAYER) || S_DUCAT, o2=otherOf(s), ms: number[]=[];
  for (let o=1;o<W.M;o++) if (g.side[o]===s && W.nations[o]) ms.push(o);
  ms.sort((p,q) => contribution(q)-contribution(p) || +W.nations[q].alive-+W.nations[p].alive || p-q);
  const top=wide ? ms.length : 6, rows: string[]=[];
  for (let i=0;i<ms.length;i++){
    const o=ms[i], you=o===PLAYER; if (i>=top && !you) continue;
    const down=capitulated(o);
    rows.push(`<li class="${you ? 'you' : ''}${down ? ' down' : ''}">${flag(o)}<span class="nm">${boardMark(o)}${esc(W.nations[o].name)}${you ? ' (you)' : ''}</span>`
      +`<span class="k">${fmt(g.kills[o])}</span><span class="dd">${fmt(g.deaths[o])}</span><span class="st ${down ? 'ko' : 'ok'}">${down ? 'Capitulated' : 'Alive'}</span></li>`);
  }
  const L=s===S_DUCAT ? g.ducat : g.rival, d=s===S_DUCAT ? 'd' : 'r', standing=ms.filter(o => !capitulated(o)).length;
  return `<div class="gds-head ${d}"><button type="button" class="gds-arr" data-gd="slide" data-side="${o2}" aria-label="${esc(sideName(o2))}" title="${esc(sideName(o2))}">‹</button>`
    +`<span class="gds-t"><span class="gds-ico">${s===S_DUCAT ? CROWN : SWORDS}</span><b>${esc(sideName(s))}</b>${flag(L)}</span>`
    +`<button type="button" class="gds-arr" data-gd="slide" data-side="${o2}" aria-label="${esc(sideName(o2))}" title="${esc(sideName(o2))}">›</button></div>`
    +`<div class="gds-sum"><span>${standing} of ${ms.length} standing</span><span class="k">⚔ ${fmt(sideKills(s))}</span><span class="dd">☠ ${fmt(sideDeaths(s))}</span></div>`
    +`<div class="gds-dots" role="tablist">${[S_DUCAT,S_RIVAL].map(k => `<button type="button" role="tab" class="${k===S_DUCAT ? 'd' : 'r'}${k===s ? ' on' : ''}" data-gd="slide" data-side="${k}" aria-selected="${k===s}" aria-label="${esc(sideName(k))}"></button>`).join('')}</div>`
    +`<ol class="gds-list ${d}"><li class="gds-cols"><span></span><span>Kingdom</span><span class="k" title="Soldiers of the other side killed">Kills</span><span class="dd" title="Soldiers lost">Deaths</span><span class="st">Status</span></li>${rows.join('')}</ol>`;
}

/* ---------- the board's marks (hud.ts) ---------- */
/** The crown (the claimant, the Grand Ducat), the swords (the Grand Rival), or a side's colour, for kingdom o. */
export function boardMark(o: number): string {
  const g=W.gd; if (!grandOn() || g.phase===GD_NONE) return '';
  if (g.phase===GD_WON) return o===g.winner ? `<b class="gdm crown" title="The Grand Ducat">${CROWN}</b>` : '';
  if (o===g.ducat) return `<b class="gdm crown" title="Claims the Grand Ducat">${CROWN}</b>`;
  if (o===g.rival && g.phase>=GD_RALLY) return `<b class="gdm swords" title="The Grand Rival">${SWORDS}</b>`;
  const s=g.side[o]; return s ? `<b class="gdm dot ${s===S_DUCAT ? 'd' : 'r'}" title="${esc(sideName(s))}"></b>` : '';
}

/* ---------- the clicks ---------- */
document.addEventListener('click', e => {
  const b=(e.target as HTMLElement).closest('[data-gd]') as HTMLElement | null; if (!b || (b as HTMLButtonElement).disabled) return;
  const k=b.dataset.gd;
  if (k==='claim' || k==='rival'){ act(k); last=0; }
  else if (k==='pick'){ pickedAway=false; hide(pick,false); lastPick=''; drawPick(); }
  else if (k==='close'){ pickedAway=true; hide(pick,true); }
  else if (k==='sides'){
    if (client.coalView===-1 || wantSides){ client.coalView=0; wantSides=false; }
    else { wantSides=true; if (client.overview<1) focusOn((TH>>1)*TW+(TW>>1),cam.fitZ); }   // (the overview first, the whole map: the sides are drawn there)
    last=0;
  }
  else if (k==='side'){ act('side',+b.dataset.side!); pickedAway=true; hide(pick,true); last=0; }
  else if (k==='slide'){ slide=+b.dataset.side!; const el=$('gdSides'); setHTML(el,sidesBoard(boardWide)); el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); }
  else if (k==='yield'){ if (performance.now()-yieldArm<4000){ yieldArm=0; act('yield'); } else yieldArm=performance.now(); last=0; lastActs=''; }
});
void GD_RALLY_TICKS;
