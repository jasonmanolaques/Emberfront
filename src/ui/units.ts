/* ---------- the unit browser: the elite units of a map, and where they come from (since v134) ----------
   Opened from the title. First the map (elites are tied to a map's provinces: only Europe is made so far), then every elite of it in a
   list on the left, searchable by name, trait or province, each with its picture; and on the right a still drawing of the map, a pin
   on each of the selected elite's key provinces (their land lit gold), the other elites' provinces as small dots (clicking one
   selects that elite). The map drawn is the one loaded behind the title. */
import { TW, TH } from '../core/constants';
import { RG, region } from '../sim/regions';
import { ELITES, TRAIT_NAMES, TRAIT_INFO, regionsOf } from '../sim/elite';
import { groundColours } from '../render/terrain';
import { eliteSprite, horseSprite } from '../render/people';
import { MAPS } from '../game';
import { client } from '../client';
import { $ } from './dom';
import { trName } from '../core/i18n';

const win=$('units'), pickPane=$('ubMaps'), browsePane=$('ubBrowse'), list=$('ubList'), search=$('ubSearch') as HTMLInputElement;
const view=$('ubMap') as HTMLCanvasElement, title=$('ubTitle'), info=$('ubInfo');
const SCALE = 2;          // canvas pixels per map tile
let sel = 0;              // the elite shown
let base: HTMLCanvasElement | null = null, baseFor: Int32Array | null = null;

/** The elites of the map loaded: those whose every key province is on it. */
const elitesHere = () => ELITES.slice(1).filter(e => regionsOf(e.id).length);
/** Where on the map region r is: its flag's tile. */
const spot = (r: number): [number, number] => { const t=RG.flag[r]; return [(t%TW)+0.5, ((t/TW)|0)+0.5]; };

/** The map as drawn under the pins: the overview's terrain, with the provinces' borders faintly lined. Made once per map. */
function baseMap(){
  if (base && baseFor===RG.tiles) return base;
  const c=document.createElement('canvas'); c.width=TW; c.height=TH;
  const g=c.getContext('2d')!, img=g.createImageData(TW,TH), d=img.data;
  new Uint32Array(d.buffer).set(groundColours());   // the land and the sea, nobody's colour on them
  for (let y=0;y<TH;y++) for (let x=0;x<TW;x++){
    const t=y*TW+x, r=region[t]; if (!r) continue;
    if ((x+1<TW && region[t+1] && region[t+1]!==r) || (y+1<TH && region[t+TW] && region[t+TW]!==r)){ const i=t*4; d[i]*=0.62; d[i+1]*=0.62; d[i+2]*=0.62; }
  }
  g.putImageData(img,0,0);
  base=c; baseFor=RG.tiles; return c;
}

/** An elite's picture: the man (on his horse, for a rider), facing right. */
function portrait(e: number, k: number){
  const c=document.createElement('canvas'); c.width=16*k; c.height=20*k;
  const g=c.getContext('2d')!; g.imageSmoothingEnabled=false;
  let fy=4*k; const coat=ELITES[e].skin.horse;
  if (coat){ const hs=horseSprite(0,0,false,coat); g.drawImage(hs,0,8*k,hs.width*k,hs.height*k); fy-=4*k; }
  const sp=eliteSprite(0,e,(e*7)&15,0,false); g.drawImage(sp,1*k,fy,sp.width*k,sp.height*k);
  return c;
}

/** A map pin: a red drop with a pale heart, its point on (x,y). */
function pin(g: CanvasRenderingContext2D, x: number, y: number, s: number){
  g.fillStyle='rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x,y+1,s*0.55,s*0.22,0,0,Math.PI*2); g.fill();   // its shadow
  g.beginPath(); g.moveTo(x,y); g.bezierCurveTo(x-s*0.15,y-s*0.6,x-s*0.7,y-s*0.95,x-s*0.7,y-s*1.4); g.arc(x,y-s*1.4,s*0.7,Math.PI,0); g.bezierCurveTo(x+s*0.7,y-s*0.95,x+s*0.15,y-s*0.6,x,y); g.closePath();
  g.fillStyle='#e2412a'; g.fill(); g.lineWidth=Math.max(1.5,s*0.14); g.strokeStyle='#2a0d06'; g.stroke();
  g.fillStyle='#fff1d8'; g.beginPath(); g.arc(x,y-s*1.4,s*0.27,0,Math.PI*2); g.fill();
}

/** Draws the map with the selected elite's provinces lit and pinned. */
function drawMap(){
  const g=view.getContext('2d')!; view.width=TW*SCALE; view.height=TH*SCALE;
  g.imageSmoothingEnabled=false; g.drawImage(baseMap(),0,0,TW*SCALE,TH*SCALE);
  // canvas pixels per screen pixel, as the map is fitted into its box: the pins and names keep their size on screen
  const box=view.getBoundingClientRect(), k=box.width && box.height ? 1/Math.min(box.width/view.width, box.height/view.height) : SCALE;
  const regs=sel ? regionsOf(sel) : [];
  // the selected elite's provinces: their land lit gold
  if (regs.length){
    g.fillStyle='rgba(255,210,63,.8)';
    for (const r of regs) for (let i=RG.start[r];i<RG.start[r+1];i++){ const t=RG.tiles[i]; g.fillRect((t%TW)*SCALE,((t/TW)|0)*SCALE,SCALE,SCALE); }
  }
  // every other elite: a small dot on its provinces
  for (const e of elitesHere()){
    if (e.id===sel) continue;
    for (const r of regionsOf(e.id)){ const [x,y]=spot(r); g.fillStyle='#2a0d06'; g.beginPath(); g.arc(x*SCALE,y*SCALE,4*k,0,Math.PI*2); g.fill(); g.fillStyle=e.ranged ? '#8fd0ff' : '#f2e6c8'; g.beginPath(); g.arc(x*SCALE,y*SCALE,2.6*k,0,Math.PI*2); g.fill(); }
  }
  // the pins, and each province's name beside its pin
  const s=13*k;
  g.font=`700 ${Math.round(s)}px "Barlow Semi Condensed", "Roboto Condensed", "Segoe UI", system-ui, sans-serif`; g.textBaseline='middle'; g.lineJoin='round';
  for (const r of regs){
    const [x,y]=spot(r); pin(g,x*SCALE,y*SCALE,s);
    const name=trName(RG.names[r]), tx=x*SCALE+s*0.9, ty=y*SCALE-s*1.4;
    g.lineWidth=Math.max(3,s*0.3); g.strokeStyle='rgba(8,14,22,.92)'; g.strokeText(name,tx,ty); g.fillStyle='#ffe9a8'; g.fillText(name,tx,ty);
  }
}

/** The selected elite's card under the map. */
function drawInfo(){
  const e=ELITES[sel]; if (!e){ info.textContent=''; return; }
  const stats=`${e.hp} HP · ${e.blow} melee`+(e.arrow ? ` · ${e.arrow} ranged` : '');
  info.innerHTML='';
  const h=document.createElement('b'); h.textContent=e.name;
  const kind=document.createElement('span'); kind.className='ubKind'; kind.textContent=`${e.ranged ? 'Ranged' : 'Melee'} · ${TRAIT_NAMES[e.trait]}: ${TRAIT_INFO[e.trait]}`;
  const st=document.createElement('span'); st.textContent=stats;
  const where=document.createElement('span'); where.className='ubWhere'; where.textContent='Hold '+regionsOf(sel).map(r => RG.names[r]).join(' and ')+' to build their barracks; it trains on if they are lost.';
  info.append(h,kind,st,where);
}

/** The list, filtered by the search: by name, trait, kind or province. */
function renderList(){
  const q=search.value.trim().toLowerCase();
  const shown=elitesHere().filter(e => !q || [e.name, TRAIT_NAMES[e.trait], e.ranged ? 'ranged' : 'melee', ...regionsOf(e.id).map(r => RG.names[r])].some(s => s.toLowerCase().includes(q)));
  list.innerHTML='';
  if (!shown.length){ const li=document.createElement('li'); li.className='none'; li.textContent='No unit matches.'; list.append(li); return; }
  for (const e of shown){
    const li=document.createElement('li'), b=document.createElement('button');
    b.type='button'; b.className='ubUnit'+(e.id===sel ? ' on' : ''); b.setAttribute('aria-pressed',String(e.id===sel));
    const pic=portrait(e.id,3); pic.className='ubPic';
    const txt=document.createElement('span'); txt.className='ubTxt';
    const n=document.createElement('b'); n.textContent=e.name;
    const sub=document.createElement('small'); sub.textContent=`${e.ranged ? 'Ranged' : 'Melee'} · ${TRAIT_NAMES[e.trait]}`;
    const reg=document.createElement('small'); reg.className='ubReg'; reg.textContent=regionsOf(e.id).map(r => RG.names[r]).join(' · ');
    txt.append(n,sub,reg); b.append(pic,txt);
    b.onclick=() => select(e.id);
    li.append(b); list.append(li);
  }
}

function select(e: number){
  sel=e; drawMap(); drawInfo();
  renderList();
  list.querySelector('.ubUnit.on')?.scrollIntoView({ block:'nearest' });
}

/** The map chosen: its elites. */
function browse(){
  pickPane.hidden=true; browsePane.hidden=false; $('ubBack').hidden=false;
  title.textContent=`${MAPS[client.mapIndex]?.name ?? 'Map'} · professional units`;
  search.value=''; sel=elitesHere()[0]?.id ?? 0;
  renderList(); drawMap(); drawInfo();
}
/** First: which map. */
function choose(){
  pickPane.hidden=false; browsePane.hidden=true; $('ubBack').hidden=true; title.textContent='Unit browser';
  pickPane.innerHTML='';
  const note=document.createElement('p'); note.className='dnote'; note.textContent='Professional units are tied to a map’s provinces. Choose a map.';
  pickPane.append(note);
  const row=document.createElement('div'); row.className='ubMapRow';
  MAPS.forEach((m,i) => {
    const b=document.createElement('button'); b.type='button'; b.className='ubMapCard';
    const thumb=document.createElement('canvas'); thumb.width=TW; thumb.height=TH; if (i===client.mapIndex) thumb.getContext('2d')!.drawImage(baseMap(),0,0);
    const cap=document.createElement('span'); cap.innerHTML=`<b></b><small></small>`; cap.querySelector('b')!.textContent=m.name; cap.querySelector('small')!.textContent=`${elitesHere().length} professional units`;
    b.append(thumb,cap); b.onclick=() => browse(); row.append(b);
  });
  const soon=document.createElement('div'); soon.className='ubMapCard soon'; soon.innerHTML='<span><b>More maps</b><small>Coming later</small></span>';
  row.append(soon); pickPane.append(row);
}

export function openUnits(){ win.hidden=false; $('intro').hidden=true; choose(); }
/** Closed: back to the title, if the title is where the player still is (a match may have begun meanwhile: then it just goes). */
function closeUnits(){ win.hidden=true; if (client.state==='intro') $('intro').hidden=false; }
/** Shut at once, nothing else (a match begins: online.ts). */
export function shutUnits(){ win.hidden=true; }

export function setupUnits(){
  addEventListener('resize', () => { if (!win.hidden && !browsePane.hidden) drawMap(); });
  $('unitBrowser').onclick=openUnits;
  $('ubClose').onclick=closeUnits;
  $('ubBack').onclick=choose;
  search.oninput=renderList;
  win.addEventListener('keydown', ev => { if (ev.key==='Escape'){ ev.stopPropagation(); closeUnits(); } });
  // clicking a dot or pin on the map selects the elite whose province it marks
  view.onclick=ev => {
    const r=view.getBoundingClientRect(), x=(ev.clientX-r.left)/r.width*TW, y=(ev.clientY-r.top)/r.height*TH;
    let best=0, bd=Infinity;
    for (const e of elitesHere()) for (const g of regionsOf(e.id)){ const [px,py]=spot(g), d=(px-x)**2+(py-y)**2; if (d<bd){ bd=d; best=e.id; } }
    if (best && bd<(TW/40)**2) select(best);
    else { const t=Math.floor(y)*TW+Math.floor(x), e=t>=0 && t<TW*TH ? ELITES.findIndex((E,i) => i>0 && regionsOf(i).includes(region[t])) : -1; if (e>0) select(e); }
  };
}
