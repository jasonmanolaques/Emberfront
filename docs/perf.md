# Performance

How fast Ducat runs, how it is measured, and the work to make it faster. Every number here says where and how it was measured.

## Measuring on a device

### The benchmark: `?bench`

Open the game with `?bench` at the end of its address, for example `https://playducat.io/?bench`, and leave the window alone.

1. The same 64-kingdom Europe match is played on every machine: seed 23, every kingdom run by a bot (the player's too). It is played fast to its world war (minute 35.5) and one minute past it. That takes 1 to 2 minutes on a laptop and up to about 10 on a slow phone, with the map shown as it plays out.
2. Then four views are measured for 10 seconds each, with the game running at its normal speed:
   - **normal**: the far picture, 3 screen pixels a map tile, over the biggest battle (178 men);
   - **close-up**: the same battle at 8 pixels a tile;
   - **overview**: the whole map;
   - **moving**: a sweep of the camera between the overview and two fronts.
3. A card shows the results, with a **Copy** button.

The *fingerprint* line is the match's state when the measuring begins. It is `1d447528` on every machine running this version. If it differs, the machine played a different game, and its numbers can't be compared.

### The live overlay: `?perf`

Open the game with `?perf` (for example `https://playducat.io/?perf`) and play as usual, solo or online. A box in the bottom-left corner shows the last second's numbers. **Report** opens the numbers since the page opened, for each view played in, with a **Copy** button. **Reset** starts the count again, and **–** folds the box away.

Neither is loaded without its word in the address. The game then carries none of the code (5.9 KB, fetched on demand), and a frame pays one test of a null.

### What the columns mean

| column | meaning |
|---|---|
| `fps` | frames a second |
| `frame ms p50/p95/max` | the time between frames: the middle one, the 95th of 100 (the slow ones a player notices), the slowest |
| `>50ms` | frames over 50 ms: hitches a player sees |
| `tick ms avg/p95/max` | a simulation tick's own time (20 ticks a second). Late in a match a tick is spread over several frames, so a slow tick need not be a slow frame |
| `sim` | the share of all the time the simulation took |
| `draw` | milliseconds a frame spent drawing the map, counted in JavaScript. A graphics card's own work, and the browser's, comes after it |
| `panels` | milliseconds a frame spent on the panels (the HUD) |
| `browser` | the rest of a frame: the browser's own work (painting, compositing) and idle time waiting for the screen |
| `speed` | the game's clock against real time. 100% is the speed everyone plays at; below it the game runs in slow motion (alone) or falls behind the other players (online) |
| `res` | the drawing's resolution (screen pixels to a CSS pixel). Since v202 it drops on its own when frames are slow (`render/quality.ts`) |

The `Graphics` line names the chip the browser draws with. **SwiftShader** or **llvmpipe** there means no graphics card is in use (a software renderer), and everything is slower.

## Measurements

The cloud container these numbers come from has 4 cores and no graphics card: Chromium draws in software there. A real device with a graphics card composites the picture much faster, so the final word on drawing comes from real devices.

### The benchmark in the container (v203, Chromium 159, software rendering)

| setup | normal | close-up | overview | moving | fast run |
|---|---|---|---|---|---|
| 1400×850, 1× | 60 fps | 60 fps | 60 fps | 59 fps | 76 s |
| 1440×900, 2× | 59 fps | 52 fps | 55 fps (draw 12.5 ms) | 51 fps, 4 frames >50 ms | 87 s |
| 1400×850, 1×, CPU 4× slower while measuring | 22 fps | 23 fps | 24 fps | 21 fps, max frame 150 ms | 71 s (at full speed) |

The game's clock held 100% in every view, except 93% while the camera moved at 4× slower. The fingerprint was `1d447528` in all three runs. At 4× slower the resolution dropped to 0.75× on its own, and a tick took 11.5 ms on average. Only about 23 ms of each 50 ms frame was the game's own code; the rest was the browser's own work and waiting for the screen. That is the next thing to look into (the normal view, milestone 3).

A whole benchmark at 4× slower would take about 10 minutes, most of it the fast run (an estimate: a first try had reached game minute 14.3 after 159 s, and later minutes cost more). 36.5 game minutes of simulation take a slow machine that long on their own. Only a saved snapshot of the match could shorten that (it needs the match's state written out and read back: milestone 5's rejoining).

## Tools

### `tools/perf/simbench.mjs`: the simulation alone, in plain node

```
node tools/perf/simbench.mjs [--seeds 5,11,23] [--war 20] [--out run.json] [--compare base.json] [--prof 2]
```

It plays the benchmark's match (the same start as `?bench`) for each seed, from the start to `--war` minutes into the world war, each seed in a process of its own, one after another. Every tick is timed, and the match's fingerprint is taken every game minute.

- `--compare base.json` checks the fingerprints minute by minute: a change meant to be exact must give the same game. It also sets the times side by side.
- `--bundle` takes a simulation built in another checkout (`--build-only out.mjs` there), for old-against-new runs.
- `--prof N` writes a CPU profile of N minutes of the first seed's world war.

It doesn't run under vitest, because vitest's transform runs the simulation about 3.5 times slower than the game's own build. `simbench --seeds 23 --war 1` ends on the tick the browser's benchmark starts measuring at, with the same fingerprint, `1d447528`. That shows the browser and node play the same game.
