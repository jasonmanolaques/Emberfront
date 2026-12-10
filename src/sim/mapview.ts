import { datan, dexp, dlog, dtan } from '../core/dmath';
/* ---------- the real-world maps' framing: which part of the globe, and how it is flattened ----------
   Shared by the game (capitals onto tiles, latitude for the climate) and by tools/realmaps.ts,
   which draws the maps from Natural Earth's coastlines, lakes, mountain ranges and deserts. */

export interface MapView {
  lon0: number; lon1: number;   // west and east edges (a whole turn of the globe wraps round)
  lat0: number; lat1: number;   // north and south edges
  proj: 'eq' | 'miller';        // plain latitude and longitude, or Miller's cylinder (the world)
  w: number; h: number;         // its size in tiles (bigger than a generated map's, so close capitals have room)
  of?: string;                  // its ground is another map's, drawn again at this size
  dem?: boolean;                // its mountains and hills were drawn from real elevation, tile by tile (else from named ranges)
  fray?: number;                // degrees of latitude the climate's bands wander by, with the noise (a map far into the Arctic: no straight tundra line)
}
const RAD = Math.PI/180;
const millerY = (lat: number) => 1.25*dlog(dtan(Math.PI/4+0.4*lat*RAD));
const millerLat = (y: number) => (2.5*datan(dexp(0.8*y))-0.625*Math.PI)/RAD;

/** Longitude to a column (continuous, not wrapped). */
export const colOf = (v: MapView, lon: number, w: number) => (lon-v.lon0)/(v.lon1-v.lon0)*w;
/** Latitude to a row (continuous). */
export function rowOf(v: MapView, lat: number, h: number){
  if (v.proj==='miller'){ const a=millerY(v.lat0), b=millerY(v.lat1); return (a-millerY(lat))/(a-b)*h; }
  return (v.lat0-lat)/(v.lat0-v.lat1)*h;
}
/** The latitude of the middle of row y. */
export function latOf(v: MapView, y: number, h: number){
  if (v.proj==='miller'){ const a=millerY(v.lat0), b=millerY(v.lat1); return millerLat(a-(y+0.5)/h*(a-b)); }
  return v.lat0-(y+0.5)/h*(v.lat0-v.lat1);
}
/** A place on the globe to a tile column and row, or null if it is off this map. */
export function tileXY(v: MapView, lat: number, lon: number, w: number, h: number): [number, number] | null {
  let L=lon;
  if (v.lon1-v.lon0>=359.9){ while (L<v.lon0) L+=360; while (L>=v.lon0+360) L-=360; }
  else if (v.lon1>180 && L<v.lon1-360) L+=360;   // (a map across the date line, like Russia's: Chukotka's west longitudes are past 180)
  const x=Math.floor(colOf(v,L,w)), y=Math.floor(rowOf(v,lat,h));
  return x<0 || y<0 || x>=w || y>=h ? null : [x,y];
}

export const VIEWS: Record<string, MapView> = {
  balkans: { lon0:12, lon1:46, lat0:49, lat1:33, proj:'eq', w:560, h:348 },
  // Europe and its neighbours, from Iceland to Azerbaijan (a little past Moscow) and from the Nile to the Arctic: room for 64
  // kingdoms and then some, at twice the scale of the other maps (a tile is about 3 km)
  europe: { lon0:-25, lon1:51, lat0:71.5, lat1:29, proj:'eq', w:1824, h:1488, dem:true },
  // the same Europe at two thirds of the size in each direction (4/9 of the tiles), for testing: a tile is about 4.6 km
  'europe-s': { lon0:-25, lon1:51, lat0:71.5, lat1:29, proj:'eq', w:1216, h:992, dem:true, of:'europe' },
  world: { lon0:-169, lon1:191, lat0:78, lat1:-56, proj:'miller', w:640, h:396 },   // cut through the Bering Strait
  // the 1v1 map: Britain and Ireland, from the Scillies to Orkney (Shetland left out), at a scale that cuts them into 44 regions
  // of a Europe region's size (a tile is about 2.6 km); the French coast across the Channel is left out
  britain: { lon0:-10.7, lon1:1.9, lat0:59.45, lat1:49.8, proj:'eq', w:312, h:412, dem:true },
  // the 2v2 map: the Balkan peninsula, from Slovenia to Crete and the Bosporus, cut into 88 regions of a Europe region's size
  // (a tile is about 2.4 km); Italy, Hungary, Romania and Anatolia are left out
  balkan: { lon0:13.3, lon1:29.4, lat0:46.95, lat1:34.75, proj:'eq', w:556, h:552, dem:true },
  // the second 1v1 map: France from Ouessant to Alsace and the Pyrenees, cut into 44 regions of a Europe region's size; Corsica,
  // too far out to join, the Channel Islands and the neighbours' land are left out
  france: { lon0:-5.2, lon1:8.25, lat0:51.15, lat1:42.25, proj:'eq', w:298, h:287, dem:true },
  // the second 2v2 map: Italy across the sea from North Africa (Algeria's coast, Tunisia, Tripolitania), cut into 88 regions;
  // the land north of the Alps and east of the Adriatic is left out, and the Sahara below the 32nd parallel
  italy: { lon0:3, lon1:19, lat0:47.2, lat1:32, proj:'eq', w:486, h:601, dem:true },
  // the third 2v2 map: Japan's four main islands, from Kyushu to Hokkaido, cut into 88 regions; Korea, China and Russia left out
  // Grand Ducat's second map: Russia from Kaliningrad to Chukotka past the date line, and from Franz Josef Land to the Caucasus,
  // cut into as many regions as Europe's (a tile is about 6 km at the 60th parallel); the neighbours' land is grey waste, no one's
  russia: { lon0:19, lon1:191.2, lat0:82, lat1:40.8, proj:'eq', w:1656, h:792, dem:true, fray:4 },
  japan: { lon0:128.5, lon1:146, lat0:45.6, lat1:30.95, proj:'eq', w:769, h:820, dem:true },
};
