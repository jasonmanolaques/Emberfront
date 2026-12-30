/* ---------- switches for measuring the drawing (since v204) ----------
   Set only by the benchmark (ui/perf.ts) when the address asks for a layer-by-layer ablation (?bench&layers) or an A/B run (?bench&ab):
   in play none is ever set, and a frame pays a test of a number for each of the drawing's layers.
   - SW.off: the layers left out of the picture, a bit each (L below): what each costs is what a frame saves without it.
   - SW.b: the B side of an A/B run, for a change under trial (the code under trial reads it; none does once the trial is over). */
export const SW = { off: 0, b: false };
/** The drawing's layers, a bit each, in the order render() draws them. */
export const L = {
  sea: 1,          // the sea round the map, its glints, the flashes of land changing hands
  ahead: 2,        // the map's tiles made ahead of the camera
  ground: 4,       // the map's picture: the tiles close up, the far picture, the overview, the fade between them
  work: 8,         // the production buildings at work (close up)
  borders: 16,     // the region flags, the relations (allies, wars, crises), the stakes, the Grand Ducat's edges
  flags: 32,       // the kingdoms' flags on the map and the embassies'
  boats: 64,       // settlers' boats, invasions, the smiths' links, the ships
  people: 128,     // the people and the men, the fallen and the wounded, the blood (close up)
  ways: 256,       // where the enemies' armies are going
  effects: 512,    // smoke and fire, arrows, blows
  names: 1024,     // the kingdoms', the lands' and the regions' names
  armies: 2048,    // the armies' flags, the barracks' and armies' labels, the battles' dice
  text: 4096,      // the outbids' gold, the people's speech, the floating numbers
} as const;
export type Layer = keyof typeof L;
export const LAYERS = Object.keys(L) as Layer[];
