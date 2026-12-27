// The real-world maps, and kingdoms as real countries with their flags and capitals.
import { describe, it, expect } from 'vitest';
import { TW, TH, NT, T_SNOW, T_MOUNT, MAX_KINGDOMS, EUROPE_KINGDOMS, kingdomLimit, standardKingdoms } from '../src/core/constants';
import { W, isLand, terr, waste, owner, isle } from '../src/sim/state';
import { newWorld, startMatch } from '../src/sim/sim';
import { RG, region } from '../src/sim/regions';
import { capitalsOn, REAL_MAPS, DATA } from '../src/sim/realmap';
import { VIEWS, tileXY } from '../src/sim/mapview';
import { STYLE_LIST } from '../src/core/cultures';
import { hasCultureHouse } from '../src/render/houses';
import { beginPick, claimRegion, pickTick, endPick, picking } from '../src/sim/pick';
import { setOwner } from '../src/sim/territory';
import { QUEUE } from '../src/net/protocol';
import { RU_NAMES } from '../src/i18n/ru';
import { readFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL, FANTASY, REALMS, countryByCode, flagPixels, flagSmall, colourGap } from '../src/core/countries';
import { HI_W, HI_H, flagHi, hiDrawn, scale3x } from '../src/core/flaghi';
import { cultureOf, TRADITIONS } from '../src/render/capitals';
import { EUROPE } from '../src/sim/maps';

/** The land tiles of the landmass tile s is on, 4-connected. */
function landmass(s: number){
  const seen=new Uint8Array(NT), q=[s], out: number[]=[]; seen[s]=1;
  while (q.length){ const c=q.pop()!, x=c%TW; out.push(c);
    for (const k of [x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]) if (k>=0 && k<NT && isLand[k] && !seen[k]){ seen[k]=1; q.push(k); } }
  return out;
}
/** Land tiles reachable from the first one, 4-connected. */
function reach(){
  const seen=new Uint8Array(NT), q=[W.landTiles[0]]; seen[q[0]]=1; let n=0;
  while (q.length){ const c=q.pop()!, x=c%TW; n++;
    for (const k of [x>0?c-1:-1, x<TW-1?c+1:-1, c-TW, c+TW]) if (k>=0 && k<NT && isLand[k] && !seen[k]){ seen[k]=1; q.push(k); } }
  return n;
}
const near = (a: number, b: number) => Math.hypot(a%TW-b%TW, ((a/TW)|0)-((b/TW)|0));

describe('the real-world maps', () => {
  it('are the Balkans and Anatolia, Europe, the world and the 1v1 and 2v2 maps: the Balkans and the world one landmass, the rest crossed by boat too', () => {
    expect(REAL_MAPS).toEqual(['balkans','europe','europe-s','world','britain','france','balkan','italy','japan','russia']);
    for (const m of REAL_MAPS){
      newWorld(5,m);
      expect(W.map).toBe(m);
      expect(W.landCount).toBeGreaterThan(NT*0.14);   // (Japan, a long thin land, is the least)
      if (m==='balkans' || m==='world') expect(reach()).toBe(W.landCount);   // straits are bridged, stray islets dropped
      else { expect(DATA[m].includes('C'),m).toBe(false);   // (since v173 no land bridges on the 1v1 and 2v2 maps: their islands are settled by boat)
        let none=0; for (let t=0;t<NT;t++) if (isLand[t] && !region[t] && !waste[t]) none++; expect(none,m).toBe(0); }   // ...and every island is in a province
      let mount=0; for (let t=0;t<NT;t++) if (terr[t]===T_MOUNT || terr[t]===T_SNOW) mount++;
      if (m!=='britain') expect(mount).toBeGreaterThan(200);   // real ranges (Britain's highlands, under 1,350 m, are hills)
    }
  });

  it('cut the 1v1 maps (Britain & Ireland, France) into 44 regions and the 2v2 maps (the Balkans, Italy & North Africa, Japan) into 88, for 2 and 4 kingdoms', () => {
    for (const [m,k,n] of [['britain',2,44],['france',2,44],['balkan',4,88],['italy',4,88],['japan',4,88]] as const){
      newWorld(5,m);
      let land=0; for (let r=1;r<RG.n;r++) if (RG.land[r]) land++;
      expect(land,m).toBe(n);
      const names=RG.names.slice(1).filter((x,r) => RG.land[r+1]);
      expect(new Set(names).size,m).toBe(n);   // each its own name
      expect(names.filter(x => /^(Northern|Southern|Eastern|Western|North-eastern|North-western|South-eastern|South-western) | II+$|Prefecture/.test(x)),m).toEqual([]);   // ...a real place's, not a side of a province
      expect([kingdomLimit(m),standardKingdoms(m)]).toEqual([k,k]);
      // a full game: every kingdom founded, even where the map has one capital alone (Japan: the rest come from elsewhere)
      expect(startMatch(capitalsOn(m)[0].tile,10)).toBe(true);
      expect(W.nations.filter(x => x && x.alive).length,m).toBe(k);
    }
  });
  it('draw Europe at twice the scale, with the sea as it is: islands stand alone, and the mountains are where the ground is high', () => {
    newWorld(5,'europe');
    expect([TW,TH]).toEqual([1824,1488]);   // a tile is about 3 km, from Iceland to Azerbaijan
    expect(EUROPE.includes('C')).toBe(false);   // no land bridges
    const at=(lat: number, lon: number) => { const p=tileXY(VIEWS.europe,lat,lon,TW,TH)!; return p[1]*TW+p[0]; };
    // the islands, apart from the mainland (and from each other)
    const mainland=landmass(at(48.86,2.35)), main=new Set(mainland);
    for (const [lat,lon] of [[52.5,-1.5],[53.4,-8.0],[64.9,-18.5],[37.5,14.2],[40.1,9.0],[42.1,9.1],[35.2,24.9],[35.0,33.2]]){
      const t=at(lat,lon); expect(isLand[t]).toBe(1); expect(main.has(t)).toBe(false);   // Britain, Ireland, Iceland, Sicily, Sardinia, Corsica, Crete, Cyprus
    }
    expect(landmass(at(52.5,-1.5)).includes(at(53.4,-8.0))).toBe(false);   // (Britain and Ireland too)
    // since v122 an island too small for a region's works (2×2 plots) beside a castle is sea: Malta, though a capital stands there
    expect(capitalsOn('europe').find(c => c.country.code==='MT')).toBeUndefined();
    // snow and rock on the Alps, the Caucasus and Norway's fjells; none on the plains
    const high=(lat: number, lon: number, r: number) => { let k=0; const c=at(lat,lon); for (let dy=-r;dy<=r;dy++) for (let dx=-r;dx<=r;dx++){ const tr=terr[c+dy*TW+dx]; if (tr===T_MOUNT || tr===T_SNOW) k++; } return k; };
    expect(high(45.9,7.6,6)).toBeGreaterThan(40);    // the Alps by Monte Rosa
    expect(high(43.2,42.5,6)).toBeGreaterThan(40);   // the Caucasus
    expect(high(61.6,8.3,6)).toBeGreaterThan(40);    // Jotunheimen
    expect(high(47.0,19.8,8)).toBe(0);               // the Hungarian plain
    expect(high(52.2,5.3,8)).toBe(0);                // the Netherlands
    expect(high(55.5,37.5,8)).toBe(0);               // round Moscow
  });

  it('put places where they are: Ankara and Athens on land, the Black Sea at sea', () => {
    newWorld(5,'balkans');
    const at=(lat: number, lon: number) => { const p=tileXY(VIEWS.balkans,lat,lon,TW,TH)!; return p[1]*TW+p[0]; };
    expect(isLand[at(39.93,32.86)]).toBe(1);   // Ankara
    expect(isLand[at(43.4,34.0)]).toBe(0);     // the middle of the Black Sea
    expect(isLand[at(35.0,20.0)]).toBe(0);     // the Ionian Sea
    const caps=capitalsOn('balkans').map(c => c.country.code);
    for (const k of ['TR','GR','BG','RS','RO','HU','HR','AL','MK']) expect(caps).toContain(k);
    expect(caps).not.toContain('FR');
  });

  it('found the bots at their countries\' real capitals, and make the player the country whose capital is nearest', () => {
    newWorld(11,'balkans');
    const ankara=capitalsOn('balkans').find(c => c.country.code==='TR')!.tile;
    expect(startMatch(ankara+6,9)).toBe(true);
    const N=W.nations;
    expect(N[1].code).toBe('TR');
    expect(N[1].name).toBe('Turkey');
    expect(N.length).toBe(11);
    const caps=new Map(capitalsOn('balkans').map(c => [c.country.code, c.tile]));
    for (const n of N.slice(2)){
      expect(caps.has(n.code)).toBe(true);
      expect(near(n.capTile,caps.get(n.code)!)).toBeLessThan(26);   // at (or as near as the ground allows) the real capital
      expect(n.name).toBe(countryByCode.get(n.code)!.name);
      expect(n.hex).toBe(countryByCode.get(n.code)!.hex);
    }
    expect(new Set(N.slice(1).map(n => n.code)).size).toBe(10);   // no country twice
  });

  it('play the country chosen from its capital, against exactly the countries chosen, each at its own capital', () => {
    newWorld(3,'europe');
    const caps=new Map(capitalsOn('europe').map(c => [c.country.code, c.tile]));
    const rivals=['IT','AL','MK','BG','RS','TR','RO','HU','AT','SK','CZ','PL','DE','FR','ES','PT','GB','IE','NL','BE'];
    expect(startMatch(caps.get('GR')!,rivals,'GR')).toBe(true);
    const N=W.nations;
    expect(N[1].code).toBe('GR');
    expect(near(N[1].capTile,caps.get('GR')!)).toBeLessThan(8);   // Athens
    expect(N.slice(2).map(n => n.code)).toEqual(rivals);
    for (const n of N.slice(2)){ expect(n.alive).toBe(true); expect(near(n.capTile,caps.get(n.code)!)).toBeLessThan(26); }
    // close neighbours with near-identical flag colours are told apart
    for (let i=1;i<N.length;i++) for (let j=i+1;j<N.length;j++) expect(colourGap(N[i].hex,N[j].hex)).toBeGreaterThanOrEqual(0.05);
  });

  it('hold a full game on Europe: every country with a capital on it (60 and more, of the 64 a game holds), each at its real capital', () => {
    newWorld(2,'europe');
    expect([TW,TH]).toEqual([1824,1488]);
    const caps=capitalsOn('europe'), codes=caps.map(c => c.country.code);
    expect(codes.length).toBeGreaterThanOrEqual(60);
    for (const k of ['IS','PT','GB','FR','DE','IT','PL','RU','TR','EG','AZ','AD','VA','LI']) expect(codes).toContain(k);
    expect(startMatch(caps.find(c => c.country.code==='FR')!.tile,codes.filter(c => c!=='FR'),'FR')).toBe(true);
    expect(W.nations.length-1).toBe(Math.min(EUROPE_KINGDOMS,codes.length));   // every one asked for, up to the limit
    expect(W.nations.slice(1).every(n => n.alive)).toBe(true);
    const at=new Map(caps.map(c => [c.country.code, c.tile]));
    for (const n of W.nations.slice(1)) expect(near(n.capTile,at.get(n.code)!)).toBeLessThan(30);
    expect(W.landCount/EUROPE_KINGDOMS).toBeGreaterThan(15000);   // room to grow: more land each than a generated game of 10
  });

  it('are bigger than a generated map, so close capitals have room', () => {
    newWorld(3,'world'); expect([TW,TH]).toEqual([640,396]);
    newWorld(3,'balkans'); expect([TW,TH]).toEqual([560,348]);
    newWorld(3); expect([TW,TH]).toEqual([400,248]);
    expect(isLand.length).toBe(400*248);
  });
});

describe('countries', () => {
  it('name every kingdom on generated maps too, chosen or at random, in colours that tell them apart', () => {
    newWorld(4242);
    let s=-1; for (let r=0;r<60 && s<0;r++) for (let dy=-r;dy<=r && s<0;dy++) for (let dx=-r;dx<=r;dx++){ const k=(TH/2+dy*3)*TW+TW/2+dx*3; if (startMatch(k,['FR','DE','JP'],'BR')){ s=k; break; } }
    expect(W.nations.slice(1).map(n => n.code)).toEqual(['BR','FR','DE','JP']);
    newWorld(4242);
    let t=-1; for (let r=0;r<60 && t<0;r++) for (let dy=-r;dy<=r && t<0;dy++) for (let dx=-r;dx<=r;dx++){ const k=(TH/2+dy*3)*TW+TW/2+dx*3; if (startMatch(k,9)){ t=k; break; } }
    const N=W.nations.slice(1);
    for (const n of N) expect(countryByCode.get(n.code)?.name).toBe(n.name);
    for (let i=0;i<N.length;i++) for (let j=i+1;j<N.length;j++) expect(colourGap(N[i].hex,N[j].hex)).toBeGreaterThan(0.1);
  });

  it('each build their capital in their own tradition, from two dozen', () => {
    const used=new Set(REALMS.map(k => cultureOf(k.code)));
    for (const c of used) expect(c==='west' || TRADITIONS.includes(c)).toBe(true);
    expect(TRADITIONS.length).toBeGreaterThanOrEqual(42);   // (27, and 15 more since v119)
    expect(TRADITIONS.every(t => used.has(t))).toBe(true);   // every tradition has a country
    expect([cultureOf('TR'), cultureOf('GR'), cultureOf('RU'), cultureOf('CN'), cultureOf('JP'), cultureOf('US'), cultureOf('FR'), cultureOf('DE'), cultureOf('IE')]).toEqual(['ottoman','greek','kremlin','chinese','japanese','capitol','gothic','west','celtic']);
  });

  it('each have a 12 by 8 flag (6 by 4 for a standard) and a capital', () => {
    expect(COUNTRIES.length).toBeGreaterThan(60);
    for (const k of COUNTRIES){
      const p=flagPixels(k.code);
      expect(p).toHaveLength(96);
      expect(new Set(p).size).toBeGreaterThan(1);   // more than a plain sheet
      expect(flagSmall(k.code)).toHaveLength(24);
      expect(Math.abs(k.cap[0])).toBeLessThan(70);
    }
    expect(new Set(COUNTRIES.map(k => k.code)).size).toBe(COUNTRIES.length);
  });

  it('choose the culture they build in, or build in their flag\'s (since v119)', () => {
    expect(STYLE_LIST.length).toBe(43);
    expect(STYLE_LIST.filter(s => s.kind==='fantasy').length).toBe(8);
    for (const s of STYLE_LIST) expect(s.id==='west' || TRADITIONS.includes(s.id)).toBe(true);   // (every one has a capital drawn)
    for (const s of STYLE_LIST) expect(s.id==='west' || hasCultureHouse(s.id)).toBe(true);       // (and houses of its own)
    newWorld(5,'europe-s'); beginPick(['FR','DE','XX'],5,['','',''],['elven','','nonsense']);
    const N=W.nations;
    expect(N[1].style).toBe('elven'); expect(N[2].style).toBe(cultureOf('DE')); expect(N[3].style).toBe(cultureOf(N[3].code));
    expect(N.slice(4).every(n => n.style===cultureOf(n.code))).toBe(true);
  });

  it('fly beside 150 kingdoms of the past and of legend, each with its own flag (since v118; 100 more since v197)', () => {
    expect(HISTORICAL.length+FANTASY.length).toBe(150); expect([HISTORICAL.length,FANTASY.length]).toEqual([75,75]);
    expect(HISTORICAL.every(k => k.kind==='historical' && !!k.era)).toBe(true); expect(FANTASY.every(k => k.kind==='fantasy')).toBe(true);
    expect(COUNTRIES.every(k => !k.kind)).toBe(true);
    expect(new Set(REALMS.map(k => k.code)).size).toBe(REALMS.length);   // (no code taken twice)
    expect(new Set(REALMS.map(k => k.name)).size).toBe(REALMS.length);
    const looks=new Set<string>();
    for (const k of [...HISTORICAL,...FANTASY]){
      const p=flagPixels(k.code);
      expect(p).toHaveLength(96); expect(new Set(p).size).toBeGreaterThan(1);
      expect(p.every(c => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
      looks.add(p.join(''));
    }
    expect(looks.size).toBe(150);   // (every flag different)
    expect(countryByCode.get('BYZ')!.name).toBe('Byzantine Empire');
  });

  it('have a full-size flag each, scanned from the real one for every country (since v138, v139)', () => {
    expect([HI_W,HI_H]).toEqual([36,24]);
    const looks=new Set<string>();
    for (const k of REALMS){
      const { w, h, px:p }=flagHi(k.code);
      expect(p).toHaveLength(w*h);
      expect(Math.abs(w/h-1.5)).toBeLessThan(0.04);                // (all shown in a 3:2 box)
      expect(p.every(c => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
      expect(new Set(p).size).toBeGreaterThan(1);
      looks.add(p.join(''));
    }
    expect(looks.size).toBe(REALMS.length-1);                      // (every flag different, but Indonesia's and Monaco's, alike in life too)
    expect(flagHi('ID').px.join('')).toBe(flagHi('MC').px.join(''));
    expect(COUNTRIES.every(k => hiDrawn(k.code))).toBe(true);      // (every country of today scanned, none merely enlarged)
    expect(REALMS.every(k => hiDrawn(k.code))).toBe(true);
    // a symmetric design is exactly symmetric in pixels, left to right
    const mirrored=(code: string) => { const { w, h, px }=flagHi(code); for (let y=0;y<h;y++) for (let x=0;x<w;x++) if (px[y*w+x]!==px[y*w+w-1-x]) return false; return true; };
    for (const c of ['JP','CH','CA','LB','GE','IL','MK','FRS','SUN','JER','BYZ','LIO','SAL','KRU','PIS','SPA','NAV','GRL','TWR','HRG','ECL','LOT','SVN','AXE','BLA','SAS','ASY','INC','HUN','AST','LIT','TOK']) expect([c,mirrored(c)]).toEqual([c,true]);
    // the United States: 13 stripes of 3 pixels, 50 stars
    const us=flagHi('US'); expect([us.w,us.h]).toEqual([58,39]); expect(us.px.filter((c,i) => c==='#ffffff' && (i%58)<29 && i<21*58).length).toBe(50);
    // the big flag keeps the small one's colours where they are plain: the stripes of France, the field of Japan
    expect(flagHi('FR').px[0]).toBe(flagPixels('FR')[0]); expect(flagHi('JP').px[0]).toBe('#ffffff'); expect(flagHi('JP').px[12*36+18]).toBe('#bc002d');
    // Scale3x: a lone pixel stays a 3×3 block, a diagonal step is rounded
    expect(scale3x(['a','b','b','b'],2,2)).toHaveLength(36);
    expect(scale3x(['a','a','a','a'],2,2).every(c => c==='a')).toBe(true);
  });

  it('Europe holds 64 kingdoms: you and 63 rivals, however many are asked for, out of all the countries that could play', () => {
    expect([kingdomLimit('europe'), EUROPE_KINGDOMS, kingdomLimit('balkans'), kingdomLimit('gen')]).toEqual([64, 64, MAX_KINGDOMS, MAX_KINGDOMS]);
    expect([standardKingdoms('europe'), standardKingdoms('europe-s'), standardKingdoms('gen')]).toEqual([64, 64, 24]);   // (the standard match: a full one on Europe)
    newWorld(5,'europe');
    const all=capitalsOn('europe');
    expect(all.length).toBeGreaterThan(60);   // (more than 29 could be drawn from; since v122 Malta's is sea)
    const me=all.find(c => c.country.code==='GR')!;
    const rivals=COUNTRIES.map(c => c.code).filter(c => c!=='GR');   // (every country: those with no capital on the map are founded at random places)
    expect(startMatch(me.tile,rivals,'GR')).toBe(true);
    expect(W.nations.length-1).toBe(64);
    expect(W.nations[1].code).toBe('GR');
  });

  it('have a small Europe: the same Europe at two thirds of the size each way, with the standard 64 kingdoms', () => {
    newWorld(5,'europe-s');
    expect([TW,TH]).toEqual([1216,992]);
    const big=capitalsOn('europe').length, small=capitalsOn('europe-s').length;
    expect(small).toBeGreaterThan(big*0.85);               // nearly every capital is still on land
    const at=(lat: number, lon: number) => { const p=tileXY(VIEWS['europe-s'],lat,lon,TW,TH)!; return p[1]*TW+p[0]; };
    expect(isLand[at(48.86,2.35)]).toBe(1);                // Paris
    expect(isLand[at(52.5,-1.5)]).toBe(1);                 // Britain
    expect(isLand[at(45,-1.5)]).toBe(0);                   // the Bay of Biscay
    expect(W.landCount).toBeGreaterThan(NT*0.2);
    expect(kingdomLimit('europe-s')).toBe(64);
    const me=capitalsOn('europe-s').find(c => c.country.code==='FR')!;
    const rivals=capitalsOn('europe-s').map(c => c.country.code).filter(c => c!=='FR');
    expect(startMatch(me.tile,rivals,'FR')).toBe(true);
    expect(W.nations.length-1).toBe(Math.min(64,rivals.length+1));
    expect(W.nations.slice(1).every(n => n.alive)).toBe(true);   // (every one founded: one whose capital has no room, at a random place with room)
  });

  it('lets a country with no capital on the map play there all the same, founded at a random place', () => {
    newWorld(5,'europe-s');
    const on=new Set(capitalsOn('europe-s').map(c => c.country.code)), away=COUNTRIES.find(k => !on.has(k.code))!;
    expect(away).toBeDefined();
    const all=capitalsOn('europe-s'), me=all.find(c => c.country.code==='DE')!;
    expect(startMatch(me.tile,[away.code,'FR','IT'],'DE')).toBe(true);
    const n=W.nations.find(k => k.code===away.code)!;
    expect(n).toBeDefined(); expect(n.alive).toBe(true); expect(n.capTile).toBeGreaterThanOrEqual(0);
  });

  it('can found the rivals at random places, or at random places that keep near each other, each still its own country (a standard match of 24)', () => {
    const run=(placement: 'real' | 'random' | 'near') => {
      newWorld(5,'europe-s');
      const all=capitalsOn('europe-s'), me=all.find(c => c.country.code==='DE')!;
      const rivals=all.map(c => c.country.code).filter(c => c!=='DE').slice(0,23);
      expect(startMatch(me.tile,rivals,'DE',placement)).toBe(true);
      const ns=W.nations.slice(1).filter(n => n.alive);
      return { ns, real:new Map(all.map(c => [c.country.code, c.tile])) };
    };
    const real=run('real'); expect(real.ns.length).toBe(24);
    for (const n of real.ns) expect(near(n.capTile,real.real.get(n.code)!)).toBeLessThan(30);   // (each at its capital)
    const rnd=run('random'); expect(rnd.ns.length).toBe(24);
    expect(rnd.ns.filter(n => near(n.capTile,rnd.real.get(n.code)!)>60).length).toBeGreaterThan(8);   // (most are far from their capitals)
    expect(new Set(rnd.ns.map(n => n.code)).size).toBe(24);
    const nr=run('near'); expect(nr.ns.length).toBe(24);
    const far=TW*0.07*1.7, close=nr.ns.filter(n => nr.ns.some(o => o!==n && near(n.capTile,o.capTile)<far)).length;
    expect(close).toBeGreaterThanOrEqual(15);                 // everyone has another kingdom within reach
  });
});

describe('Russia (since v175)', () => {
  it('is cut into about as many regions as Europe, its neighbours grey wasteland no one may hold, and is a Grand Ducat map', () => {
    newWorld(5,'russia');
    expect(W.map).toBe('russia');
    const names=new Set<string>(); let regions=0;
    for (let r=1;r<RG.n;r++){ if (!RG.land[r]) continue; regions++; names.add(RG.names[r]); expect(RU_NAMES[RG.names[r]],RG.names[r]).toBeTruthy(); }
    expect(regions).toBeGreaterThan(560); expect(regions).toBeLessThan(600);
    expect(names.size).toBe(regions);   // (every region's name its own)
    let w=0, land=0;
    for (let t=0;t<NT;t++){ if (!isLand[t]) continue; if (waste[t]){ w++; expect(region[t]).toBe(0); } else land++; }
    expect(w).toBeGreaterThan(100000);
    expect(W.landCount).toBe(land);   // (the wasteland isn't counted as land to hold)
    const at=(lat: number, lon: number) => { const p=tileXY(VIEWS.russia,lat,lon,TW,TH)!; return p[1]*TW+p[0]; };
    expect(waste[at(53.9,27.6)]).toBe(1);   // Minsk
    expect(waste[at(55.75,37.6)]).toBe(0);  // Moscow
    expect(isle[at(54.7,20.5)]).not.toBe(isle[at(55.75,37.6)]);   // Kaliningrad is reached by sea
    expect([standardKingdoms('russia'), kingdomLimit('russia')]).toEqual([64, 64]);
    expect(QUEUE.grand.maps).toContain('russia');
    expect(readFileSync('src/game.ts','utf8')).toContain("map:'russia'");   // (and in the solo maps)
  });

  it('starts a match by choosing regions, and no kingdom ever holds the wasteland', () => {
    newWorld(5,'russia'); beginPick('RU',7);
    let t=0; for (let i=0;i<NT;i++) if (waste[i] && isLand[i]){ t=i; break; }
    setOwner(t,1); expect(owner[t]).toBe(0);
    for (let i=0;i<60 && picking;i++) pickTick();
    endPick();
    let held=0; for (let i=0;i<NT;i++) if (waste[i] && owner[i]) held++;
    expect(held).toBe(0);
    expect(W.nations.filter(n => n.alive).length).toBeGreaterThan(5);
  });
});
