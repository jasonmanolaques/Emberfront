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

Neither is loaded without its word in the address. The game then carries none of the code (7.4 KB gzipped, fetched on demand), and a frame pays a couple of tests of a null.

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
| `paint` | the browser's own work after the frame's code: styles, layout, painting the page and, without a graphics card, turning the map's canvas into pixels. Measured with a message posted at the end of each frame, which runs once the browser is done with it (since v204) |
| `wait` | the rest of a frame: the graphics card's work and the wait for the screen's next refresh. Large `wait` with fast frames is idle time; large `wait` with slow frames means the graphics card is what holds them up |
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

### The baseline for the release work (v203 game, v204 tools)

Measured in this container with the tools below, before any of the release work's changes. Targets are in brackets.

**The simulation** (`simbench.mjs --seeds 5,11,23 --war 20`: Europe, 64 kingdoms, from the start to 20 game minutes into the world war, the game's own build in plain node):

| seed | world war at | ticks over the whole run: avg | before the war: avg / p99 / max | in the war: avg / p99 / max | fingerprint at the end |
|---|---|---|---|---|---|
| 5 | 33.5 min | 2.25 ms | 1.78 / 5.38 / 37.4 ms | 3.05 / 9.98 / 25.4 ms | `e3fc0ba1` (53.5 min) |
| 11 | 37.1 min | 2.08 ms | 1.83 / 5.25 / 28.4 ms | 2.55 / 9.07 / 31.1 ms | `d01a35d9` (57.1 min) |
| 23 | 35.5 min | 2.03 ms | 1.70 / 5.00 / 55.3 ms | 2.62 / 7.38 / 23.7 ms | `b4ceb3a3` (55.5 min) |

Targets (avg ≤1.5 ms, p99 ≤4, max ≤12): **none met.** The average is 35–50% over, the p99 two to two and a half times, and the slowest tick (a peace-time spike, not the war) four and a half times.

**The browser** (`browserbench.mjs --matrix`: `?bench`, seed 23, measured from minute 36.5 with the world war on, a battle of 178 men in the normal and close-up views; resolution `auto`; frames a second):

| setup | normal | close-up | overview | camera moving |
|---|---|---|---|---|
| 1440×900 at 1× | 60 | 60 | 60 | 57 (1 frame over 50 ms) |
| 1440×900 at 2× (drawn at 1.5×) | 58 | 55 | 57 | 50 (4 over 50 ms) |
| 1920×1080 at 1× | 60 | 59 | 60 | 56 |
| 1440×900 at 1×, CPU 4× slower | 16 | 15 | 17 | 15 (clock 94%) |
| 1440×900 at 2×, CPU 4× slower | 8 | 6 | 7 | 7 |
| 1920×1080 at 1×, CPU 4× slower | 15 | 16 | 16 | 14 (clock 90%) |

At full speed the game's clock held 100% everywhere; at 4× slower it fell below only while the camera moved. The targets (60 fps at full speed, ≥30 at 4× slower with the clock at 100%) are met at full speed at 1× and missed at 2× and at 4× slower. Where a frame of the normal view at 1440×900 1× goes: simulation 1.2 ms, drawing 1.9, panels 0.1, browser paint 5.8, waiting 7.7. The paint is this container's software drawing turning the canvas into pixels on the page's thread. A real graphics card does that elsewhere, so here it is the largest part of every frame, and at 4× slower it is a frame's 30–36 ms. Three faults showed up:

- At 2× and 4× slower the resolution stayed at 2× (2880×1800). The adaptive resolution had tried a step down, judged it on the next 3 seconds, which fell in a camera flight and were slower for that reason, undone it, and barred another try for five minutes. With the resolution pinned instead (`?res=`), 0.75× gave 18 and 20 fps in the normal view and overview against 14 and 16 at 1×.
- In the overview at 2×, the kingdoms' names cost 13–17 ms a frame. They are drawn again only about once a second, so the cost is the blending: at 2× they cover much of a 2880×1800 screen, and every pixel of each is blended every frame.
- The layer run (`--mode layers`, normal view, 1440×900 1×): leaving out the ground saves 2.2 ms a frame (paint 2.0), the borders 1.1, the flags 1.1, the army flags and labels 1.0; all layers out save 5.5 of the 7.4 ms of drawing and paint. In the overview the borders save 1.8, the ground 1.6, the names 1.3, the flags 1.1.

**Online** (`loadtest.mjs`: the game's own server on localhost with accounts off, filled with players that run no game, each sending its fingerprint every 50 turns and a move order every 2 s on average):

| load | server CPU | server memory | a player's traffic | turns' spacing p50 / p99 / max | a command to its turn p50 / p99 / max | desyncs, errors, drops |
|---|---|---|---|---|---|---|
| 1 match of 30 | 1.2% of a core | 107 MB, peak 111 (4.4 MB a match) | 1.47 KB/s down, 0.05 up | 100.2 / 101.3 / 101.7 ms | 50.5 / 100.3 / 101.7 ms | 0, 0, 0 |
| 50 matches of 30 (1500 players), 2 a match frozen for 15 s | 19.2% of a core (0.38% a match) | 171 MB (1.3 MB a match) | 1.46 KB/s down, 0.05 up | 100.2 / 103.3 / 147 ms | 51.2 / 100.2 / 146.8 ms | 0, 0, 0 |
| the same for 10 minutes (the test suite running beside it) | 18.9% of a core | 177 MB, flat from the third minute on (peak 212 while the frozen ones' turns piled up) | 1.48 KB/s down, 0.05 up | 100.2 / 106.5 / 179 ms | 51.2 / 100.4 / 170 ms (420,638 commands) | 0, 0, 0 |

A command waits for the next turn, up to its 100 ms, which is why its median is half a turn. The 100 frozen players (a tab in the background, a phone in a tunnel) had their turns held for them: their longest gap was 15.15 s, after which they read the backlog and were level with their match. Nobody else's turns came later for them (the server relays on its clock and waits for no one). Not covered yet: a player who drops is out of the match for good (there is no rejoin; M5), the only desync check is the server comparing the first fingerprint of each turn, and the server keeps sending to a player who never reads, without limit.

**Memory**: in 5-second traces of the normal view, 4 to 6 garbage collections, the longest 2.1 ms (target: none over 50 ms). The hour-long soak is still to be run.

**Loading** (`browserbench.mjs --mode load`, a first visit with nothing cached, over a 10 Mbit link with 40 ms latency, from the game's own server with production compression): **1173 KB** over the wire, the game's script 544 KB of it (brotli; 1.93 MB unpacked), the two menu pictures 215 KB, the maps' pictures 230 KB. Playable after **1.97 and 2.13 s** at full CPU, and **5.82 and 5.51 s** with the CPU 4× slower (target 5 s on a 10 Mbit link: met at full CPU, half a second over on a slow one, where parsing and running the script and making the first map take the time).

## The release work

### M3: drawing the normal view (v204)

**The ground, kept while it stays the same** (`render.ts`: `groundOnScreen`). Close up and far, the bottom of the picture is the sea round the map and the map's tiles. With the camera still, that is the same picture frame after frame, some forty scaled copies of a screenful of pixels. Now it is drawn once into a canvas the screen's size and copied in whole while nothing under it changes: the camera, the screen's size, which tiles are shown, and each tile's pixels. Each tile carries a version number, raised wherever its pixels are written. While the camera moves, the ground is drawn straight onto the screen as before. Measured A against B in one game (`--mode ab`, 1440×900 at 1×, 8 rounds):

| view | drawing + paint before | after | saved | the ground kept in | check |
|---|---|---|---|---|---|
| normal, a battle of 178 men | 7.4 ms | 6.5 ms | 0.92 ms (12%) | 85% of frames (made again 7%, drawn straight 8%) | 28 frames compared with a fresh drawing pixel for pixel: 0 different |
| close-up | 8.5 ms | 8.1 ms | 0.39 ms | 94% of frames | (same run) |

The close-up gains less: its trees and buildings are still drawn tile by tile every frame, over the glints on the sea and the conquest flashes, so they cannot simply go into the kept picture.

**The resolution fitted to the frames, judged fairly** (`quality.ts`). A step down to fewer pixels is tried and undone if the frames don't get quicker. The judgement used the 3 seconds after the step against an average of the seconds before. Those fell either side of a camera flight or a view change, so a step that helped was undone and barred for five minutes. Now only frames with the camera at rest count, those since it last moved before the step and those after it. If the camera moves during the trial, the step is kept, since frames count for more than sharpness. A step needs a tenth's gain (a sixth before), and a failed one bars the next try for a minute, doubling up to five. With the CPU 4× slower (`--rate 4`, frames a second):

| setup | normal before | after | overview before | after | drawn at |
|---|---|---|---|---|---|
| 1440×900 at 1× | 16 | 19 | 17 | 21 | 0.75× |
| 1440×900 at 2× | 8 | 16 | 7 | 16 | 1× |

At full speed the frames were already quick enough, so nothing changes there. Still short of 30 at 4× slower: what is left of a frame is a tick of the simulation (13–14 ms at 4× slower), the drawing's own code (12 ms) and this container's software paint (25–30 ms, much of it fixed costs that fewer pixels don't reduce). The simulation is M4's. The paint is not a real device's cost, since there a graphics card does it.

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

### `tools/perf/browserbench.mjs`: the benchmark in Chromium, here

```
npm run build
node tools/perf/browserbench.mjs [--size 1440x900] [--dpr 1|2] [--rate 4] [--gpu] [--mode bench|layers|ab] [--trace normal] [--matrix] [--out run.json]
```

It serves `dist/` on a port of its own (localhost only), opens `?bench` in Playwright's Chromium, and reads the results from the page (`window.__bench`).

- `--rate 4` makes the CPU 4 times slower while measuring (Chrome's throttling). The fast run stays at full speed unless `--rate-all` is given.
- `--gpu` asks for the canvas on an emulated graphics card (SwiftShader). In this container it has no effect: current Chromium uses SwiftShader for WebGL only, and with no graphics card the 2D canvas and the compositing stay in software (`chrome://gpu` reports `2d_canvas: unavailable_software` with every flag set tried). The run prints a note when that happens. So every container number is software drawing. There the browser turns the canvas into pixels on the main thread, a cost a graphics card takes off it, and drawing on a graphics card can only be measured on real devices.
- `--mode layers` (`?bench&layers`) leaves each layer of the drawing out in turn (`src/render/switches.ts`) in the normal, close-up and overview views of the same match. Each layer is measured right after a window with everything drawn, 4 rounds over, so the cost of a layer is what a frame saves without it. The resolution is held at the screen's own.
- `--mode ab` (`?bench&ab`) alternates `SW.b` off and on in the same views. A change under trial reads `SW.b` while it is being measured, A against B in one game, and the switch comes out again once the trial is over.
- `--trace normal` records 5 s of that view: each thread's busy milliseconds a second, the main thread's time by kind, and every GC pause.
- `--matrix` runs the standard set: 1440×900 at 1× and 2×, and 1920×1080 at 1×, each at full speed and at 4× slower.
- `--views overview,normal` measures only those views (`?bench&views=`), a shorter run.
- `--res 0.75` (or 1, 1.5, 2) pins the resolution (`?res=0.75`), to measure one against another. `--res full` holds the screen's own.
- `--check` (`?bench&check`) compares the kept ground with one drawn afresh, pixel for pixel, every 20th frame it is used, and reports any difference. It costs time, so don't time a run with it.
- `--profile normal` records 5 s of CPU profile in that view and lists the functions the page's thread spent its time in. Build with `npx vite build --minify false --outDir <dir>` and pass `--dist <dir>` to see their names.
- `--mode load` times a first visit over a 10 Mbit link (`--mbit`), served by the game's own server started here on localhost with accounts off: the time to the first playable frame, and what came over the wire.
- The report also lists how often the kingdoms' names were drawn again in each view, how the ground was kept (A/B runs), and the adaptive resolution's steps with the frames it judged them by.

### `tools/perf/loadtest.mjs`: the server under load, here only

```
node tools/perf/loadtest.mjs [--matches 50] [--players 30] [--secs 60] [--cmd 2] [--slow 2] [--stall 15]
```

It starts a server of its own on a free localhost port, with accounts off: every database and Discord setting is removed from its environment. It then fills the server with players that run no game. Each joins a Grand Ducat lobby (30 to a match, the most the game allows) and plays its part of the lockstep as a browser does: it reads every turn, sends its fingerprint every 50 turns and gives a command at random moments, every `--cmd` seconds on average. `--slow N` makes N players of each match stop reading their connection for `--stall` seconds, as a frozen tab or a phone in a tunnel would. The report gives the server's CPU and memory in all and per match, each player's bytes per second, the spacing of turns as players receive them, the time from a command to the turn that carries it, and desyncs, errors and drops. It never connects to another host.
