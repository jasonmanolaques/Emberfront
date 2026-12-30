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

### M4: the simulation's own cuts (v205)

Four changes, each exact: the same game to the tick. `simbench --compare` found the same fingerprint every game minute of all three seeds, and the golden test is unchanged.

- **The way between two blocks, kept** (`roads.ts`: `coarse`). An army's or a rider's long route starts with a search over the coarse grid (4×4-tile blocks, 304×248 on Europe), with costs that change only when the ground does. The same pair of blocks is asked for again and again (an army sent back and forth, riders between the same barracks and front), so each answer is kept, 2048 at most, until the costs change. 12% to 29% of the searches were answered from it.
- **The tables made at the match's start** (`warmWays`). The first army order of a match built the route search's tables and the coarse costs on the spot, 1.2 million tiles' worth, with a full garbage collection after: the slowest tick of the whole run in two seeds (seed 5 tick 2000: 54–86 ms; seed 23 tick 4343: 65–83 ms). They are now made when the match begins, along with the map's other tables.
- **The coarse search's inner loop** (`coarseOn`): the heap's pop and push inlined, its arrays held in locals. The same steps in the same order on the same float32 values.
- **A kingdom's fall, over its own ground only** (`war.ts`: `annex`). When a castle falls, the loser's land is freed tile by tile. That looked at all 1.2 million tiles of the map, which was most of a 15–22 ms slice of the tick. Now it looks only at the box round every tile the kingdom ever held, row by row: the same tiles in the same order. That slice is now 10–12 ms.

A against B in one run on the same machine (`simbench --war 20`, v204 and v205 side by side, each on its own core; times in ms, a tick's longest part being the most a frame waits for the simulation in the browser, where ticks are cut into parts):

| seed | tick before the war: avg / max | v205 | tick in the war: avg / p99 / max | v205 | longest part before the war: p99 / max | v205 | longest part in the war: p99 / max | v205 |
|---|---|---|---|---|---|---|---|---|
| 5 | 1.75 / 59.5 | 1.78 / **36.0** | 2.68 / 8.88 / 23.8 | 2.77 / **6.70** / 21.5 | 2.12 / 47.8 | 2.22 / **17.9** | 1.70 / 16.2 | 1.87 / 15.7 |
| 11 | 1.98 / 31.3 | 1.97 / **22.9** | 3.01 / 10.90 / 35.7 | 3.00 / 10.38 / 38.7 | 2.03 / 29.3 | 1.96 / **14.4** | 2.42 / 10.1 | 2.46 / 30.3* |
| 23 | 1.91 / 64.1 | 1.89 / **42.8** | 2.58 / 7.31 / 31.5 | 2.53 / 7.39 / 23.4 | 2.12 / 30.5 | 2.22 / **22.4** | 2.08 / 13.8 | 2.03 / 18.8 |

\* Seed 11's 30.3 ms part (tick 53616) was the machine, not the game: replayed alone (`--at 53616`), that tick takes 4.1 ms and its longest part 0.5 ms. This machine's timings vary by ±20% from run to run, which is why A and B ran side by side.

The spikes are a third to two thirds lower. The average is the same, and that was expected. **Against the targets** (plain node: avg ≤1.5 ms, p99 ≤4, max ≤12):

- **Average: not met** (2.5–3.0 ms in the war). The profile has no single function left to cut: 72% of a war tick is the half-dozen passes over all 4000 people (sorting them out, regrouping, walking, posting, counting), and the time is in their first reads of each person, i.e. memory. Each person is an object of 51 fields, all of one hidden shape, with boxed numbers. Laying them out in typed arrays is M6's prototype, and it is a rewrite of the population code, so it waits for a yes.
- **p99: not met** (6.7–10.4 ms): the same passes on busy ticks.
- **Max: not met in node** (21–39 ms ticks). In the browser it matters less: a tick is played in parts between frames, and in the war a frame waits at most 1.9–2.5 ms for the simulation 99 times in 100. The longest parts left, 15–22 ms, are a route search's first slice when an army is ordered across the map, and a kingdom's fall (annex, then the census of every plot). At 4× slower those become 60–90 ms frames, a few times a match.

### M5: online at scale (v205)

- **A browser that stops reading is cut off.** When the turns the server holds for one browser pass a megabyte (`SLOW_BYTES`: past what the operating system already holds for its socket, ten minutes and more of normal turns), its connection is closed. Before, the server held them without end. Nobody else waits for a slow browser either way.
- **Out of step, by majority.** Every 50 turns each browser sends a fingerprint of its game. The server waits for all the match's players (at most 30 s) and takes the fingerprint most of them have for the game. A player whose fingerprint differs is told so, that player alone, once. Before, the first fingerprint to arrive was taken for the game, so one browser in error made the whole match look out of step. The server counts these (`/health`) and logs each with its turn.
- **Coming back after a dropped connection.** A player whose connection drops in a match keeps their place for 90 s (`GRACE_MS`), unless they left it (close code 1000) or closed or reloaded the page (1001). Their browser still has its game. It tries again every second, sends the token its `start` gave and the last turn it had, gets the turns it missed (the server keeps the last three minutes, `LOG_TURNS`), plays them through, and is back. A connection that goes silent (a network gone without a word, which can leave a socket open for minutes) is noticed after 4 s with no turn (turns come ten a second), and made again. Past the 90 s they have left, as before (`leave`), and a 1v1 opponent's wifi blip no longer hands over the win. Not covered: a browser that reloads or crashes has no game to come back with. That needs the whole game sent from a healthy browser (a snapshot), which needs every part of the simulation's state written out and read back, M6's question.
- `PROTOCOL` is 19.

Checks:

| check | result |
|---|---|
| `loadtest --matches 3 --liars 2`: 2 players a match send a wrong fingerprint | the 6 told they are out of step, once each; the 84 others not |
| `loadtest --matches 1 --cmd 0.01 --slow 2 --stall 80`: 40 times the normal traffic, 2 stop reading | both cut off after 22 s; the others' turns on time (p99 104.8 ms) |
| `loadtest --matches 2 --drop 3 --away 10`: 6 players lose their connection for 10 s | all 6 back with every turn, none missed, 7 ms after reconnecting to be level; no `leave` |
| the same with `--grace 5` | all refused, and every other player saw their `leave` |
| two Chromium players in a 1v1 (`rejoin-check`): one's socket closed | back and level 1.1 s after the drop |
| the same: both connections silent for 8 s (a relay holding their data) | noticed after 4.3 s; both back 0.4 s after the network returned, level at once; the same tick at the end, no player out of step |
| `loadtest --matches 50 --secs 90 --slow 2 --drop 2 --liars 1`: 1500 players, in each match 2 frozen for 15 s, 2 dropped for 10 s, 1 wrong fingerprint (the test suite running beside it) | server 15.0% of a core (0.30% a match), 167 MB (1.3 MB a match, the turn logs in it); turns p50 100.2, p99 110.2, max 160.5 ms; the 100 frozen 0 turns behind after; the 100 dropped all back with every turn, level 78 ms (p50) and 139 ms (max) after reconnecting, no `leave`; the 50 liars told, no one else |

### M6: the architecture, measured (v205)

The three rewrites the plan asked about, each prototyped or measured where this container can measure it. None is done: each is longer than a milestone, and none pays for itself on what was measured here.

**(c) People in typed arrays instead of objects.** Measured on a real game state (seed 23 at 40 min, 2771 people; `state-probe`, a scratch tool): one pass reading the 14 fields the hot passes read, over every person, takes 31.7 µs with the objects and 9.2 µs with typed arrays when warm (3.4×), and 47.4 against 10.3 µs cold (4.6×). A war tick makes about six such passes over some 4000 people, so typed arrays would save 0.3–0.5 ms of a 2.5 ms tick: 10–18% at best. The rest of each pass is its own logic (who works where, who walks to what, who fights whom), which typed arrays don't make quicker. A person has 51 fields, one of them a path object, read and written in 42 files. **Not worth it**: the gain is less than the machine's own noise between runs, for a rewrite of the population code.

**Can the world be written out (a snapshot, for a reload or crash mid-match)?** Partly measured: `v8.serialize` of the world object `W` at 40 min is 4.5 MB in 6 ms and read back in 8 ms (1.93 MB gzipped; the land's tiles 2.4 MB of it, the people 1.2 MB, the armies 0.9 MB). But `W` is not the whole game. Its random numbers are two closures with their state hidden inside, and the map's typed arrays (owner, plots, regions) live outside it, as do 91 top-level variables and 88 top-level tables in 19 of the simulation's 42 files (route caches, lists kept between ticks, counters). A snapshot that keeps a reloaded browser in step must write out every one of them, exactly. **Cost**: an audit of those 179 places, the random state made readable, a writer and reader for each, and a test that a game reloaded at any tick plays on to the same fingerprint. That is about a milestone and a half, so it waits for a yes. Sending it would take 2–3 s over 10 Mbit, inside the 15 s target. Until then, M5's rejoin covers a dropped connection, the common case, and a reloaded page does not come back.

**(b) The simulation in a Web Worker.** Not prototyped, because it is not a part that can be tried alone: the drawing and all the panels read the world directly, every frame (people's places, armies, the owner of each tile, each kingdom's numbers, buildings, research). In a worker, the page would need a copy of all that each tick. The people alone would be about 128 KB a tick, 2.5 MB/s, plus every tile that changed hands and every panel's numbers, and either a SharedArrayBuffer (the site and everything it loads served cross-origin isolated, the Discord avatars too) or a copy posted each tick. **The gain** would be the simulation's share of each frame: 1.2 ms at full speed, 13–14 ms at 4× slower (M3). That is the biggest single cut left at 4× slower, and nothing at full speed, where frames are already on time. **The cost** is a rewrite of how every panel and the renderer read the game: several milestones. **Recommended only if real devices at 4×-slow speeds matter** (old phones), and only after `?perf` numbers from such a phone show the simulation, not the paint, is what holds them back.

**(a) A WebGL renderer (PixiJS) for the map, borders and units.** Cannot be measured here: this container has no graphics card, and Chromium draws even WebGL in software (SwiftShader), so any number would be the emulator's. What can be said from the numbers: at full speed the drawing's own code is 1.9 ms a frame in the normal view, and the browser's paint 5.8 ms in this container's software canvas. A real device paints the 2D canvas on its graphics card already. **Recommended**: first run `?bench` on two or three real devices (a laptop with a 2× screen, a mid phone) and look at the paint column. If it is the paint that misses 60 fps there, a WebGL map is worth a prototype. If it is the drawing code or the simulation, it is not.

### M7: gameplay changes, proposed (none made)

Each measured with `simbench --war 20` on seeds 5, 11 and 23, the change and v205 side by side (ms a tick in the world war):

| change | war tick avg (3 seeds) | p99 | people at the end | what players would notice |
|---|---|---|---|---|
| v205 as it is | 2.53 / 2.64 / 2.43 (mean 2.53) | 6.35 / 10.03 / 6.53 | 4171 / 4011 / 4098 | |
| E1: bots think half as often (every 2.2–7 s, not 1.1–3.5 s) | 2.61 / 2.35 / 2.43 (mean 2.46, **−3%**) | 6.33 / 7.18 / 5.32 | 4596 / 3693 / 4207 | bots answer an attack or a free region up to twice as late; the world war came at 32.6–36.7 min against 33.5–37.1 |
| E2: births 25% slower (a person every 227 food, not 170) | 2.04 / 2.64 / 2.15 (mean 2.28, **−10%**) | 6.06 / 7.81 / 6.46 | 3187 / 4214 / 3017 (−14%) | smaller kingdoms and armies; slower growth after a war's losses; the world war 3.6 min later on average |

Both are small next to the machine's ±20% noise between runs, and neither comes near the 1.5 ms average. From the three seeds the war tick costs about 0.5 ms plus 0.5 ms for every thousand people. **An average of 1.5 ms would need about 2000 people in the late game, half of today's.** Players would see armies half the size and kingdoms with half the villagers, which is a different game. **Recommended: none of these.** In the browser a tick is played in parts between frames (M4), so at full speed the simulation costs 1.2 ms a frame and holds the clock at 100%. The per-tick average target matters less than it reads.

### M8: release polish (v206)

**A quality setting** (the title bar's button beside the language's; kept in the browser): **Auto** fits the resolution to the frames, as before. **High** always draws at the screen's own resolution. **Low** always draws at half of it, at most 1× and at least 0.75×: on a 2× screen 1×, on an ordinary one 0.75×. `?res=` in the address still overrides it.

**The overview in two layers** (`render.ts`: `drawScreen`; `camera.ts`: `setOverviewDpr`, `viewTop`). The overview's map is a picture of one pixel a tile, stretched, so a sharp screen's every pixel adds little to it. Over the overview the map is now drawn at half the screen's resolution (at least 1×: on an ordinary screen nothing changes). The kingdoms' and lands' names, the armies' flags with their numbers, the outbids' gold and the floating numbers go into a second canvas above it, at the screen's own resolution. The switch comes with the zoom, which keeps going across it. The second layer is kept for 10 s after it was last used, so that zooming back out finds it ready. The sharp layer is drawn at the drawing's own resolution, the one Auto has fitted to the frames, not at the screen's. On a fast machine the names stay at the screen's own; a slow one comes down to one layer at 1× or 0.75×, as before. With High, everything is one layer at full resolution. With Low, everything is one layer at Low's resolution.

A against B on the same match (`browserbench --mode ab --views overview --dpr 2`, 1440×900 at 2×, 8 rounds; ms a frame):

| overview, 2× screen | fps | drawing | browser paint | frame p95 / max |
|---|---|---|---|---|
| A: one layer at 2× | 49 | 14.2 | 4.5 | 33.3 / 50 |
| B: map at 1×, names at 2× | **56** | **1.0** | 15.1 | 33.3 / **33** |

A first version drew the sharp layer at the screen's resolution whatever the frames, and kept Auto from stepping down while over the overview. The matrix at 4× slower on the 2× screen caught it: the overview fell from 16 fps (v204) to 7, and the normal view to 8, because it started at 2× after the overview. Drawn at Auto's resolution, that run gives normal 15, close-up 19, overview 19 and the camera moving 18 (clock 89%, against 78%).

**Auto over the overview** (v208, `quality.ts`). Over the overview the map is drawn at its own lower resolution, so the frames there are quick whatever Auto's level, and Auto took that as room for a sharper picture. On the 2× camera sweep it went from 1.5× to 2× over the map and down again at each zoom in, and every kingdom's name was drawn again both ways: 15.5 a second, against 5.5 in v205, and 11 frames over 50 ms. Since v208 only a slow frame counts over the overview, so Auto may come down there but not go up.

The names' blending, which was most of the drawing at 2×, now happens in the browser's paint of the second layer. In this container that is in software. On a device with a graphics card the two layers are put together by the graphics card, so the gain there should be larger than here. The names and numbers are as sharp as before, pixel for pixel in a side-by-side screenshot. The map's dots and borders are a little coarser.

**The world's setup, quicker and the same** (v208, `realmap.ts`, `regions.ts`). Making the map and its regions (`newWorld`) is most of the start. At 4× slower it took 3.9 of the 5.4 s before the first playable frame; the rest is the script's own parse and the first frames. The same setup runs at the start of every match. It looked at every tile several times over, and for each look made a new array of the tile's four neighbours; it also worked out two layers of noise for every sea tile, which nothing there reads. Now:

- the distance fields walk masks, with the four neighbours written out;
- the region and sea passes take each tile's neighbours from one buffer, filled again for the next tile;
- the noise is worked out on land only.

The tiles are visited in the same order, and every array the setup makes is the same byte for byte on all ten maps (`moist` aside, at sea, where only the generated maps read it). The match's fingerprint and the golden test are unchanged. In node, beside the soak (best of three): Europe's title map 1415 → 1175 ms, the big Europe 2577 → 1957, Russia 1272 → 936, the world map 468 → 225.

**The hour-long soak** (`browserbench --mode soak`, `?bench&soak=N`): the bench's match played as it comes for N real minutes, the camera moved each minute between the overview, the biggest battle and close up. Each minute it records the frames (a second, the slowest, over 50 and 100 ms), the game's clock and the heap (lowest and highest), plus the garbage collector's pauses in 10-second traces at minutes 5, 20, 35 and 50. Results under "The release, before and after" below.

## The release, before and after (v203 → v208)

Before is v203, the game as it was live when this work began; after is v208. The simulation, the frames and the loading were measured with both builds side by side, on the same machine at the same time; the soak and the online numbers are v207's and v205's, since nothing they measure has changed since. This container ran slower on the day of the final runs than on the baseline's day: v203's own simulation by 16% (war tick 3.19 against 2.74 ms) and its own start at 4× slower by 40% (7.96 against 5.67 s). Today's numbers for v208 are therefore no better than its real ones.

**The whole release is exact.** v203 and v208 play the same three matches (`simbench --seeds 5,11,23 --war 20`) to the same fingerprint at every one of their 165 game minutes. No gameplay changed (M7 proposed changes and made none). `PROTOCOL` went from 18 to 19 in v205 for the rejoin's messages, so a v203 browser and a v208 server do not play together.

### The simulation (plain node, side by side, ms)

| seed | war tick avg | p99 | max | tick before the war, max | a tick's longest part before the war, max | in the war, p99 / max |
|---|---|---|---|---|---|---|
| 5 | 3.15 → 3.26 | 9.72 → 7.76 | 31.8 → 38.2 | 57.8 → **27.5** | 45.6 → **15.6** | 1.95 / 15.7 → 2.14 / **9.5** |
| 11 | 3.35 → 3.21 | 11.68 → 12.14 | 44.4 → 57.1 | 34.2 → **24.1** | 31.7 → **12.2** | 2.90 / 21.3 → 2.98 / **12.7** |
| 23 | 3.08 → 3.24 | 10.63 → 10.34 | 43.0 → 34.7 | 66.9 → **36.0** | 41.0 → **18.5** | 4.11 / 28.5 → 4.13 / **15.5** |

| target | result |
|---|---|
| avg ≤1.5 ms | **Not met**: 3.2 ms in the war here (2.5–3.0 on a quieter day), the same as before. 72% of a war tick is the passes over its 4000 people, and the time is in reading them, i.e. memory (M4). Typed arrays would save 10–18% at best (M6). Half as many people would reach it (M7), but that is a different game, so it was not done. |
| p99 ≤4 ms | **Not met**: 7.8–12.1 ms, the same passes on busy ticks. |
| max ≤12 ms | **Not met for a whole tick in node** (35–57 ms; noisy from run to run). In the browser a tick is played in parts between frames, and a frame waits for one part at most: in the war its p99 is 2.1–4.1 ms, its longest 9.5–15.5 ms (was 15.7–28.5). Before the war the longest part fell from 32–46 ms to 12–19 ms. |
| no tick over 50 ms at 4× slower, in the browser | **Not met at the extremes**: a 15.5 ms part is about 60 ms at 4× slower, a few times a match (a route search's first slice for an army sent across the map, a kingdom's fall). 99 parts in 100 stay under 17 ms at 4× slower. |

### The browser's frames (`browserbench --matrix`, seed 23 from minute 36.5 in the world war; fps, frames over 50 ms)

Both builds were measured at the same time; both reached the match fingerprint `1d447528` as the measuring began, so they measured the same game. v203 was built with v204's `src/ui/perf.ts` in place of its own (v203's `?bench` card has no `window.__bench` for the tool to read), with stand-ins for the counters that file prints but v203 does not keep (hence v203's "names drawn again 0.0/s"). Its game, drawing and quality code are v203's.

| run | normal | close-up | overview | moving |
|---|---|---|---|---|
| 1440×900 1×, full speed | 60 → 60 | 60 → 60 | 60 → 60 | 56 → 56 (0 → 0 over 50 ms) |
| 1440×900 2×, full speed | 52 → **58** | 53 → 54 (0 → 1) | 56 → **58** | 48 → 48 (7 → 9) |
| 1920×1080 1×, full speed | 59 → 58 | 58 → 59 | 60 → 59 | 52 → 52 (1 → 2) |
| 1440×900 1×, CPU 4× slower | 13 → 14 | 10 → **15** | 16 → **20** | 13 → **16** (clock 88% → 88%) |
| 1440×900 2×, CPU 4× slower | 7 → **12** | 7 → **16** | 6 → **19** | 6 → **16** (clock 90% → 85%) |
| 1920×1080 1×, CPU 4× slower | 10 → 12 | 7 → **11** | 10 → 10 | 7 → **10** (clock 66% → 77%) |

The game's clock held 100% in every still view of both builds (98–99% in two of v208's at 1920×1080 4× slower). The rows at 4× slower vary from run to run by up to 2× in this container: v208's three matrices today gave 6, 10 and 11 fps for the 1920×1080 sweep. The full-speed rows agreed within 3 fps.

| target | result |
|---|---|
| 60 fps at full speed | **Met in the still views at 1×** (58–60). **Not met at a 2× screen** (54–58 in the still views, was 52–56) **nor while the camera sweeps** (48–56, as before). In the sweep a frame's own work is 4.3–4.6 ms of drawing plus the simulation's part; what misses the frame is the browser's painting of the page, 9–13 ms a frame at 2× here, done in software because this container has no graphics card. On a device with one, that paint is the graphics card's. |
| ≥30 fps at 4× slower, clock at 100% | **Not met**: 10–20 fps (was 6–16), the clock at 77–88% while the camera sweeps and 98–100% while still. A frame there is the simulation's share (23–38% of the time), the drawing (13–21 ms) and the software paint (27–50 ms). Without the paint and the simulation's share a frame there would be about its drawing alone, 13–21 ms; that takes a graphics card and a Web Worker for the simulation (M6). |

### Memory: the hour-long soak (v207; v208 changed nothing that holds memory)

`browserbench --mode soak --minutes 60 --res auto`: 1440×900 at 1×, the bench's match played as it comes for 60 real minutes (game minutes 0 to 60, 491 to 4371 people, 44 to 76 armies), the camera moved each minute between the overview, the normal view and close up.

| target | result |
|---|---|
| flat heap | **Met.** The heap after each minute's collections: 123.5 MB at minute 1, 197.5 at minute 20, 205.4 at 30, 215.9 at 60. It grows as fast as the game's state, not on its own: from minute 30 to 60 the people went up by 77% and the heap by 5%. The highest in any minute: 301.7 MB. |
| GC pauses ≤50 ms | **Met.** Traces of 10 s at minutes 5, 20, 35 and 50: the longest pause 5.0, 9.3, 9.7 and 4.9 ms; at most 11.2 ms a second of collecting (minute 35, the world war's start). |
| frames ≤100 ms | **Met but for one**: 60 fps in every one of the 60 minutes, 18 frames over 50 ms in the hour. One frame of 133 ms (minute 34, the world war about to start) in 59 minutes of play. The first minute's two (the longest 1.3 s) are the match being made, before it is played (the world's setup, quicker in v208). |

### Online (`loadtest.mjs`, the game's own server on localhost; the server is v205's, unchanged since)

| target | result |
|---|---|
| a full match and 50 matches: CPU and memory a match | **Measured.** One match of 30: 1.2% of a core, 4.4 MB. 50 matches of 30 (1500 players) with faults in each: 15.0% of a core (0.30% a match), 167 MB (1.3 MB a match, the turn logs for rejoining in it). The players the load test makes run no game; two real browsers played a 1v1 (`rejoin-check`). |
| bytes a second | 1.46–1.48 KB/s down and 0.05 KB/s up a player. |
| turn latency | Turns 100.2 ms apart (p50), p99 110.2, max 160.5 at 50 matches; a command waits for the next turn, 51 ms (p50), p99 100.2. |
| zero desyncs | **Met.** No player out of step in any run, the two real browsers included (the same tick at the end). The 50 players made to send a wrong fingerprint were each told they are out of step, and no one else. |
| a slow client never slows others | **Met.** 100 frozen players at 50 matches (15 s each): no one else's turn came later, and the frozen were level again after reading their backlog. Two that stopped reading at 40 times the normal traffic were cut off after 22 s, the others' turns on time meanwhile (p99 104.8 ms). |
| rejoin within 15 s | **Met for a dropped connection**: 100 players dropped for 10 s at 50 matches all came back with every turn, level 78–139 ms after reconnecting; a real browser 1.1 s after its socket closed, and 0.4 s after a silent network came back (noticed in 4.3 s). **Not covered: a reloaded or crashed page**, which has no game left to come back with. That needs the whole game sent from another browser, a snapshot of the 179 places that hold state (M6), more than a milestone, so it waits for a yes. |

### Loading (`browserbench --mode load`: a first visit over 10 Mbit with 40 ms latency, from the game's own server with its compression; four visits each, v203 and v208 in turn)

| | v203 | v208 |
|---|---|---|
| playable, full CPU | 2.17, 2.78, 2.18, 2.25 s (mean 2.35) | 2.13, 2.32, 2.27, 2.07 s (mean **2.20**) |
| playable, CPU 4× slower | 8.33, 7.60, 8.14, 7.76 s (mean 7.96) | 6.22, 7.00, 6.50, 6.60 s (mean **6.58**, −17%) |
| over the wire | 1173 KB | 1176 KB (the script 547 KB, brotli) |

Target (playable ≤5 s on 10 Mbit): **met** at full CPU. **Not met** on a CPU 4× slower: 6.6 s here, on a day when v203 itself took 40% longer than on the baseline's. Most of what is left at 4× slower is making the title screen's world (about 3 s) before the menu can be used. Below 5 s there would need the menu shown before that world is made, or its tables shipped ready-made, each a change to how the game starts.

### What is left, and why

- **The simulation's average and p99** need fewer people (a gameplay change, M7) or a population rewrite worth 10–18% (M6). The game holds its clock at 100% at full speed all the same, since a tick is played in parts.
- **4× slower in the browser** (≥30 fps): 10–20 fps (was 6–16). What is left of a frame there is this container's software paint and the simulation's share. On a device with a graphics card the paint goes to the graphics card. The simulation's share would go only with a Web Worker (M6), a rewrite of how the page reads the game, worth it only if real slow devices show the simulation is what holds them back.
- **A reload mid-match** does not come back (the snapshot, M6).
- Real devices: everything here is one container with no graphics card. `?bench` on a laptop with a 2× screen and on a mid-range phone is the next measurement that matters.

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
node tools/perf/loadtest.mjs [--matches 50] [--players 30] [--secs 60] [--cmd 2] [--slow 2] [--stall 15] [--drop 2] [--away 10] [--grace 90] [--liars 1] [--cut 1048576]
```

It starts a server of its own on a free localhost port, with accounts off: every database and Discord setting is removed from its environment. It then fills the server with players that run no game. Each joins a Grand Ducat lobby (30 to a match, the most the game allows) and plays its part of the lockstep as a browser does: it reads every turn, sends its fingerprint every 50 turns and gives a command at random moments, every `--cmd` seconds on average. `--slow N` makes N players of each match stop reading their connection for `--stall` seconds, as a frozen tab or a phone in a tunnel would. `--drop N` makes N players a match lose their connection for `--away` seconds and come back with their token. `--grace` shortens the server's wait for them. `--liars N` makes N players a match send wrong fingerprints. `--cut` sets the server's limit on unread turns. The report gives the server's CPU and memory in all and per match, each player's bytes per second, the spacing of turns as players receive them, the time from a command to the turn that carries it, and desyncs, errors and drops. It never connects to another host.
