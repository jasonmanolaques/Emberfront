# Ducat: honest review and competitive comparison

*December 2026. Build reviewed: v160 (commit `4dd10fb`, bundle `index-CHadC7Vp.js`), live at playducat.io.*

## How to read this

Every claim about Ducat has a source tag:

| Tag | Meaning |
|---|---|
| **[code]** | Read in this repository |
| **[run]** | Seen while running the game in headless Chromium (Playwright, SwiftShader GPU) at 1280×800 and 390×844, against a local copy of the live server running the same build |
| **[sim]** | Measured with a headless script that drives `src/sim` directly (details in §1.3) |
| **[live]** | Measured against playducat.io with curl, or seen in a screenshot of the live title page |
| **[web]** | Secondary web sources: store pages, news, wiki or review sites. Lowest confidence |
| **[OF code]** | Read in the public OpenFront source (`github.com/openfrontio/OpenFrontIO`, cloned on 7 Dec 2026) |

**Limits of this review:**
- **No live matches joined.** I didn't join a live match, because joining starts a real match for real people. The online flow was tested on a local server instead.
- **Competitor sites blocked.** The network proxy here refused openfront.io, territorial.io, crazygames.com, Steam and Google Play, so I couldn't play either competitor. Their columns rest on the OpenFront source code plus web sources. Territorial.io is closed source, so its column is the least certain.
- **No real phone.** Phone results come from Chromium phone emulation (touch on, 390×844), not a real device.
- **Software GPU.** Frame rates were measured on a software GPU; a real GPU is usually faster.
- **Small balance sample.** The balance runs are 2 seeds × 4 strategies × 20 minutes each. That shows tendencies, not proof.

---

## Part 1: The current build

### 1.1 Feature inventory

| Area | What exists today |
|---|---|
| **Multiplayer** | **Players and transport.** Up to **30 humans** per match (`MAX_PLAYERS`). The rest of the **64 kingdoms** are bots (`KINGDOMS=64`) [code `src/net/protocol.ts`]. Lockstep relay over WebSockets: a turn every 100 ms carrying 2 simulation ticks [code `server/server.ts`].<br>**Lobbies.** There is **one public lobby, always counting down 60 s**. Everyone who presses Join plays the next match together; private lobbies were removed in v117 [code `server/server.ts` header]. The live title showed "2 online · 1 playing" [live screenshot].<br>**No** matchmaking, skill rating, teams or rejoin after a disconnect [code `leaveMatch`: the kingdom stays idle]. |
| **Bots** | Yes. They fill every empty place, expand, build, research, do diplomacy and fight wars. They only start wars when they run out of room (`roomy`, `botWar` in `src/sim/bots.ts`) [code]. No difficulty setting [code]. |
| **Maps** | Online play uses one map: **small Europe** (`PUBLIC_MAP='europe-s'`) [code]. Map data for Balkans, full Europe and World is still in the bundle (`src/sim/maps.ts`), but `MAPS` in `src/game.ts` lists Europe alone [code]. |
| **Economy and buildings** | Deep. Gold and taxes, people and villagers, houses with tiers, resource deposits per region, resource buildings, barracks, towers, markets, embassies, castle tiers, research tiers, region settling with economic outbidding, and farmland [code README, `src/sim/*`]. Of the three games, this is the richest economy. |
| **Units** | Soldiers in real formations with rows, fire and melee phases: spearmen and archer tiers, cavalry, militia and garrisons. **33 elite unit types** tied to key provinces, with hand-drawn high-res sprites [code README v101, v56–59 art]. Sieges with castle hit points [code]. |
| **Naval** | Boats for island colonisation, sea regions with sailing orders, and blockades [code README v101, v113]. No warships as a separate unit class, and no naval combat economy like OpenFront's trade ships [code: no such types in `src/sim`]. |
| **Diplomacy** | Very deep. Trade, non-aggression pacts, alliances with calls to arms, coalitions, federations, war goals, peace treaties, cutting ties, and traitor factions [code README v95–v99, `src/sim/state.ts` Command union]. **The deepest of the three games.** |
| **Special weapons** | **None.** No nuke equivalent or superweapon [code]. |
| **Game modes** | **Free-for-all only** [code]. Win conditions (`src/sim/victory.ts`): last kingdom standing, every remaining kingdom in one coalition, or every other human left the match. Solo vs bots is only offered when no server can be reached: a page opened from a file or the claude.ai preview (`panel()` in `src/ui/online.ts`) [code]. **Live players cannot play alone or practise** [live, code]. |
| **Accounts and progression** | Optional **Discord login** (`server/accounts.ts`). Levels from XP: 5 XP per minute (up to 90), +400 × peak land share, +300 for a win; `xpForLevel = 50·L·(L−1)` [code]. Settings sync, feedback form, account deletion and logout [code]. Accounts switch off without a database and Discord keys [code]. |
| **Leaderboards** | **In-match ranking only** (the trophy button) [run]. **No global or seasonal leaderboard**: there is no such route in `server/` [code]. |
| **Cosmetics** | Flag (country or **25 fantasy flags**), kingdom style (**8 fantasy styles**) and lettering. The fantasy options and lettering are for logged-in players [code `FANTASY_FLAGS`, `FANTASY_STYLES`]. 15 capital designs and per-culture houses [code README v119]. |
| **Monetization** | **None.** No ads, purchases or portal SDK [code; no such strings in `src/` or `index.html`]. |
| **Sound** | **None.** No `AudioContext`, `Audio()` or sound files anywhere in `src/` [code]. |
| **Tutorial / onboarding** | **None.** Nothing matches tutorial, onboarding or how-to-play in `src/` [code]. The in-game unit browser ("codex") is the only reference [run]. |
| **Languages** | English and Russian [code README i18n, v151]. |
| **Platforms** | Browser only, on desktop and phone layouts [code, run]. No app, portal build or Steam build [code]. |

### 1.2 New-player experience

What a new player sees on the live site and on a local copy of the same build [live, run]:

1. **Title page.** Name, lettering, flag, style, and one match card: "FREE FOR ALL · Europe · 64 kingdoms · bots fill the empty places · 0/30" with a countdown. **The only action is Join.** There is no "play now", "practice" or "how to play". If no other human joins, you wait up to 60 s for the countdown.
2. **Pick phase.** A banner reads "Pick your start · 13 s" over the whole of Europe. **No instruction** says to click a region. Hovering a region gives useful info, but **only with a mouse** (`hover.mouse` in `src/ui/input.ts`) [code]. A player who does nothing is placed automatically. In my desktop run that was Tataouine, North Africa [run].
3. **Confusing names.** Kingdoms carry real country names in random places: "Japan" in Tunisia, "Turkey" in the Netherlands [run]. For a game on a real map this reads as a bug to a newcomer.
4. **First message.** "X is founded! Expand fast". It **doesn't say how**: you settle a region by clicking it and choosing an amount of gold in the settle menu [code `openExpand`].
5. **After 60 s idle.** The desktop run sat at **0.3% of the land, 14 villagers and strength 0**, while bots had **200–400 strength and up to 0.9%**. The phone run sat at 0.16% [run]. Nothing on screen told the player they were falling behind or what to press.

**Is it clear why you win or lose?** Only partly. The conditions are strict ([code] `victory.ts`), and the balance runs show they are rarely reached (§1.3). In practice an online match "ends" for you when your castle falls or when every other human leaves. There is no end-of-match screen that explains what went wrong. I haven't seen the end screen in a run, so I can't rate it.

**The core problem:** the game's depth (regions, settling, outbidding, research, armies, diplomacy) hits a new player in the first minute with no guide, no sound and no solo mode to practise in.

### 1.3 Balance (headless simulation)

**Method [sim].** A temporary vitest script (deleted afterwards, not committed) did the following:
- Built the online map (`newWorld(seed,'europe-s')`), with one "player" kingdom and 63 bots.
- Ran 20 clock-minutes of play. That is 40 simulation minutes (24,000 ticks), because the game runs at 2× speed.
- Drove the player kingdom with one of four scripted strategies:

| Strategy | What it does |
|---|---|
| **afk** (passive) | Gives no orders. This is a human who never learns the controls. |
| **bot** | The stock bot brain: a reasonable "average" player. |
| **cautious** | Bot brain with wars disabled (`attackAt=0`, `nextWar=∞`), expanding hard (`expandAt=0`, `ratio=0.8`). |
| **all-in** | Bot brain that drafts everything into soldiers every tick and declares war on its weakest neighbour every 10 s while not at war. |

"Land %" is the share of all land tiles on the map, including unclaimed land.

| Strategy | Seed | Peak land | Land at 20 min | Rank at 20 min (of alive) | Outcome |
|---|---|---|---|---|---|
| afk | 11 | 0.16% | — | — | **eliminated at 19.2 min** |
| afk | 23 | 0.12% | — | — | **eliminated at 17.6 min** |
| all-in | 11 | 0.93% | 0.74% | 49 / 63 | 9 wars declared, out of gold, 0 soldiers |
| all-in | 23 | 0.28% | — | — | 7 wars declared, **eliminated at 19.1 min** |
| bot | 11 | 1.60% | 1.39% | 29 / 63 | alive |
| bot | 23 | 1.16% | 0.73% | 52 / 59 | alive, shrinking |
| cautious | 11 | **2.73%** | 1.73% | 25 / 62 | **led the whole map from minute 5 to 11**, then lost land |
| cautious | 23 | 1.40% | 0.12% | 62 / 63 | was eaten down to its capital region |

| Map-wide | Seed 11 | Seed 23 |
|---|---|---|
| Leader's land at 20 min | 4.8–5.2% | 3.5–5.6% |
| Kingdoms still alive at 20 min (of 64) | 59–63 | 59–63 |
| A winner reached | **no** | **no** |

**Findings:**

- **Doing nothing loses, slowly.**
  - An idle kingdom stays at its starting region and is conquered at about **18–19 minutes**.
  - That's fair, but it's a long time to sit confused before the game ends for you.
- **All-in aggression is strongly punished.**
  - Declaring early wars with everything drafted starves the economy: gold 7, soldiers 0 at the end of seed 11.
  - It finished near the bottom or dead in both seeds.
  - That's sound design (economy matters), but a new player whose instinct is "attack" will lose without learning why.
- **Fast peaceful expansion wins the early game, then gets punished if undefended.**
  - Cautious was the biggest kingdom for 6 minutes on seed 11.
  - On seed 23 it was carved up because it never fought back.
  - There's a real expand-versus-defend tension, which is good.
  - **No dominant strategy** showed up in these crude scripts.
- **Matches are extremely long.** This is the biggest balance concern.
  - After 20 real minutes the leader holds about **5% of the land** and 59–63 of 64 kingdoms are alive.
  - The leader's share grows by about 0.2 percentage points a minute.
  - Extrapolating that, a "last kingdom standing" or "one coalition" result is **hours** away. The server caps a match at 4 hours (`MAX_TURNS`) [code].
  - In practice online matches end only when the other humans leave (the "abandoned" win) [code].
  - Competitors finish in about 10–30 minutes (Part 2).
- **Match length is the main pacing problem; economy balance is not.**

### 1.4 Mobile

What works on the phone [run, code]:
- The layout at 390×844 is **clean**: top strip, goods, trophy button and icon-only category buttons.
- No overlapping labels in the screenshots I took (title, lobby, pick, 0 s, 27 s, 60 s).
- Pinch zoom is supported [code `src/ui/input.ts`]. Text was readable in the screenshots.
- 60 fps in emulation [run].

Problems:

- **No touch path to send an army against a region.**
  - Attack, station and sail orders to a chosen region are only issued by `rightClick()`. That function is called only for mouse `button===2` (`src/ui/input.ts:108`) [code].
  - On touch you get the deploy, home and reinforce buttons, but **you can't point an army at an enemy region**. This blocks war on phones.
- **Hover tooltips are mouse-only** [code `hover.mouse`]. That includes:
  - pick-phase region info (who holds it, size, what it makes);
  - "Click to settle" hints.
- **A real device is still to be tested:** touch precision on small regions, memory, heat, and battery.

### 1.5 Performance

**Simulation, Node, headless [sim]:**
- About **8–10 ms per tick** with 64 kingdoms after 20 clock-minutes of play.
- The budget is 50 ms per tick for real time (20 ticks a second), so that uses about 20% of one core.
- The README's own profile is 24 ms per tick at 17 minutes and 60–70 ms per tick at 33 minutes of simulation (a different machine and method) [code README]. **Very long matches can exceed the real-time budget** on slow phones.
- The client then plays turns more slowly instead of freezing (`STEP_BUDGET`, and "turns waiting" on the HUD) [code].

**Frame rate [run]:**
- 60 fps at both sizes during the first 60 s of a 64-kingdom match on a software GPU.
- **Not measured** late in a match in the browser. Memory growth over a long match was also **not measured**: I didn't run multi-hour browser sessions.

**Network [run]:**
- About **0.41–0.46 KB/s down**, 0.01 KB/s up, about 13 messages a second. Very light.

**Latency handling [code]:**
- Pure lockstep. A command takes effect when the server relays it in a turn, so each action waits for up to one turn (100 ms) plus a round trip.
- There's no client prediction. A client that falls behind catches up within a frame budget.
- **Not tested** under real packet loss or high round-trip times.

### 1.6 Technical risks

| Risk | Finding |
|---|---|
| **Is the server authoritative?** | **No.** The server relays commands and runs no simulation [code]. It does stamp each command with the sender's own nation (`cmd.nation = p.nation`), whitelists command types and caps each player at 20 commands per turn [code `command()`]. So a client **can't** issue commands for another kingdom. |
| **Desync** | Clients send a state hash every 50 turns. The server **only detects and logs** a mismatch: no resync, no kick, no vote [code `hash()`]. A desynced client keeps playing a different game without being told. None appeared in my runs, and a determinism test exists [code README]. |
| **Map-hack / information** | Every client holds the full game state, so there is no fog of war to protect. That's normal for lockstep games, OpenFront included [OF code docs]. |
| **XP cheating** | Awarding XP trusts the **client's own report** of won/peak ("the result … is his browser's word", `award()` in `server/server.ts`) [code]. Anyone can grant themselves levels. Harmless today, but a problem as soon as levels unlock cosmetics or appear on a leaderboard. |
| **Disconnects** | No rejoin. A dropped player's kingdom stays idle and is eaten [code]. |
| **Crashes / console errors** | No console errors and no page errors in the desktop and phone runs [run]. All 8 headless 20-minute simulations finished without an exception [sim]. |
| **Hosting** | Single Railway instance and a single process [live `server: railway-hikari`; code]. No region choice and no horizontal scaling. Fine at "2 online"; untested at hundreds. |

### 1.7 Launch readiness

| Item | Status | Source |
|---|---|---|
| Page title | `Ducat` only, with no tagline | [code `index.html`] |
| Meta description | **Missing** | [code] |
| Social preview (`og:*` / `twitter:*`, image) | **Missing**: links shared to Discord, TikTok bio or X get no card | [code] |
| Favicon | Inline SVG works in browsers; **`/favicon.ico` returns the page HTML** | [code, live] |
| `robots.txt`, `sitemap.xml` | **Missing**: the server's page fallback returns the 99 KB HTML with status 200 | [live] |
| Load size | HTML 99 KB, **JS 3.03 MB**, CSS 59 KB. **Sent uncompressed**: gzip would cut the JS to about 1.85 MB and the HTML to about 13 KB. Fonts come from Google Fonts. HTML is `cache-control: no-cache` | [live] |
| Load time | About 0.6 s each for the HTML and the JS from this datacenter. **A phone on 4G will be much slower** for 3 MB | [live] |
| Analytics | **None**: no visitor, funnel or retention data | [code, live] |
| Portal SDK (CrazyGames / Poki) | **None**: no SDK, no ad breaks, no "gameplay start/stop" events, no portal login | [code] |
| Legal | **Privacy page exists** (`/privacy`, 3 KB). **No terms page**: `/terms` returns the game HTML. Needed before ads or purchases | [live] |

---

## Part 2: Competitors

### 2.1 Corrections to the starting information

**Territorial.io:**
- Matches hold **about 500 players (512)**, not "hundreds" vaguely [web].
- Modes reported: team, battle royale, 1v1, zombie and a "full send disabled" variant [web].
- Clans use a name tag, with **global leaderboards** [web].
- Android and iOS apps with cross-play [web].
- Not verifiable first-hand: the site was blocked here and the game is closed source.

**OpenFront.io:**

- **Maps.**
  - Far more than "40+": the source defines **153 map types** (`Maps.gen.ts`, 153 map folders) [OF code].
  - These include fantasy and non-Earth maps (for example Mars and Pluto) [OF code, web].
  - Not all are necessarily in the public rotation.
- **Structures.**
  - The list also includes **factories and trains**: city, port, defense post, missile silo, SAM launcher, factory, plus warships, trade ships, transports and trains (`UnitType`) [OF code].
- **Special weapons.**
  - Atom bomb, hydrogen bomb and MIRV [OF code].
- **Modes.**
  - Free-for-all and Team.
  - **Ranked 1v1, 2v2, FFA and clan wars** (`RankedType`), with **clans** [OF code].
  - **Singleplayer vs bots with Easy / Medium / Hard / Impossible** [OF code].
  - **Private lobbies** [OF code].
- **Lobby size.**
  - Scales with map land area, from 5 up to about 50 or more.
  - Team games ×1.5; "compact" maps ×0.25; matchmaking presets for 2 and 4 players (`MapPlaylist.ts`, `MapPlayerCounts.ts`) [OF code].
- **Platforms.**
  - Browser and CrazyGames, with CrazyGames and Poki login exchange in `Auth.ts` [OF code].
  - An **Android app with Google Play billing** (`Payments.ts`) [OF code].
  - A **Steam** desktop shell (`DesktopShell.ts`), launched in Steam Early Access on **17 Sep 2026** (one source says $6.99), sharing servers with the web version [web, OF code].
  - **A native iOS app is not confirmed**: there is no iOS code path, though the CrazyGames app runs on iOS [OF code, web].
- **Monetization.**
  - In-game ads with adblock handling (`AdGatekeeper.ts`).
  - Paid checkout, Steam orders and Play billing [OF code].
- **Onboarding.**
  - An in-game step-by-step guide exists (`Tutorial.ts`, `Onboarding.ts`).
  - Their own design doc says **Poki playtests showed new players quitting within about 30 s** over spawning and attacking. A new scripted 2-minute tutorial is proposed, "not built yet" (`docs/OnboardingTutorial.md`) [OF code].
  - **Even the market leader in this genre is still fighting the first-30-seconds problem.**
- **Licence.**
  - Open source under **AGPL-3.0** for code and CC BY-SA 4.0 for assets.
  - A fork/rewrite of WarFront.io, about 3k GitHub stars [OF code, web].

**FrontWars.io:**
- A newer entrant on CrazyGames (VexxusArts, Sep 2025) [web].
- Territorial-style expansion with cities, defence posts, alliances and betrayal.
- You win by holding about **72–80% of the map** [web].
- It shows that portal players accept clones of this genre quickly.

### 2.2 Comparison table

Ahead / on par / behind is Ducat's position against the stronger of the two main competitors on that row.

| Row | Ducat | Territorial.io | OpenFront.io | Ducat is… |
|---|---|---|---|---|
| **Multiplayer and match size** | 1 public lobby; ≤30 humans + bots to 64 kingdoms; no matchmaking, private lobbies or rejoin [code] | ~500 players per match [web] | Up to ~50+ by map size, private lobbies, matchmaking, ranked [OF code] | **Behind** |
| **Maps** | 1 online map (Europe); 3 more in the bundle but not offered [code] | Several, plus custom [web, unclear] | 153 map types [OF code] | **Behind** |
| **Visual style** | Hand-drawn medieval: animated soldiers in formation, 33 elite sprites, castles, culture-styled houses, blood and wound effects [code, run] | Minimal flat colour [web] | Flat pixel territory with icons [OF code, web] | **Ahead**: the clear standout |
| **Buildings / economy** | Deep: villagers, houses, resource regions, research, markets, outbidding, barracks, towers [code] | Very light: troop growth and interest [web] | Medium: gold, cities, ports, factories, trains, trade ships [OF code] | **Ahead** in depth (also a learning-curve cost) |
| **Naval** | Boats for colonising, sea regions, blockades; no warship combat [code] | Boats [web] | Transports, warships, trade ships, ports [OF code] | **Behind** OpenFront, **on par** with Territorial |
| **Diplomacy** | Trade, non-aggression, alliances, calls to arms, coalitions, federations, war goals, treaties, traitors [code] | Minimal; clans/teams outside the match [web] | Alliances with betrayal, emojis, embargo [OF code, web] | **Ahead** |
| **Special weapons** | None [code] | None [web] | Atom, hydrogen, MIRV + SAM defence [OF code] | **Behind** (a design choice, but nukes are OpenFront's clip magnet) |
| **Game modes** | FFA only; no solo on live [code, live] | Team, battle royale, 1v1, zombie, more [web] | FFA, team, ranked 1v1/2v2/FFA, clan wars, solo with 4 difficulties [OF code] | **Behind** |
| **Progression / accounts** | Discord login, levels, fantasy cosmetics; XP trusted from the client; no global leaderboard [code] | Clans + global leaderboards [web] | Accounts, clans, ranked, store cosmetics [OF code] | **Behind** |
| **Mobile quality** | Clean phone layout, 60 fps in emulation; **can't send armies to a region by touch**; mouse-only tooltips [run, code] | Native apps, built for touch [web] | Android app, playable on phone; reported as fiddly [OF code, web] | **Behind** |
| **Platforms / distribution** | Own website only [code, live] | Web + iOS + Android [web] | Web, CrazyGames, Poki login, Android, Steam [OF code, web] | **Behind** |
| **Monetization** | None [code] | Ads / premium reported [web, unclear] | Ads, store, Steam paid, Play billing [OF code] | **Behind** (not needed yet) |
| **Learning curve** | Steep, with no tutorial [code, run] | Very easy [web] | Medium-hard, guide exists [OF code] | **Behind** |
| **Typical match length** | **Not natural**: leader at ~5% after 20 min; ends when humans leave [sim, code] | Minutes; quick rounds [web] | Roughly 10–30 min, ends at a land-share target [web; exact rules not verified] | **Behind** |

**Tally:** clearly ahead on **visual style, economy depth and diplomacy**. Behind on almost everything that brings players in and keeps them: modes, maps, distribution, onboarding, mobile control, match length and progression.

---

## Part 3: Positioning and next steps

### 3.1 Unique selling point

**"A territory-io game where you can zoom in and watch your war happen."**
- Ducat is the only game of the three where a border clash becomes a visible battle: formations of drawn soldiers, archers firing, castles besieged, elite units, culture-styled towns. It also has real-country diplomacy on top.
- Territorial and OpenFront are coloured pixels and icons. **On screen, Ducat is the most distinctive game in the genre** [run, code], and that's exactly what short-form video rewards.

**The honest caveat:**
- Today that USP is **hidden behind the hardest first minute of the three games**, a match that never naturally ends, and a single lobby that's empty most of the time.
- The depth (economy, diplomacy) is a second USP for a smaller, strategy-minded audience. It doesn't help acquisition, and it hurts new-player retention until onboarding exists.
- The USP is real, but it isn't yet *usable* by a new player.

### 3.2 Top 5, in priority order

| # | What | Why | Effort |
|---|---|---|---|
| **1** | **A solo / practice mode on the live site, plus a short guided first match.** Solo vs bots one click from the title (the code path already exists; it's hidden when a server is reachable). A 5-step guide for that match: click a region in the pick phase → settle a region with gold → build a house/barracks → send an army at a neighbour → win a battle. | With 2 people online, "Join and wait 60 s, then be dropped into 64 kingdoms with no instructions" loses almost everyone. OpenFront's own Poki data says players leave in **30 s** over spawning and attacking. That's the same two things our pick banner and settle menu don't explain. Solo also removes the empty-lobby problem and gives every portal and video viewer something to click right away. | **M** (solo: S; guide: M) |
| **2** | **A real match end: shorter matches with a clear win and a results screen.** For example, a land-share or score target (FrontWars uses 72–80%), or a fixed match length (20–25 min) with the ranking deciding the winner. Add a results screen showing rank, land curve, battles won and XP. Make XP server-checked before it matters. | Matches currently don't end for hours [sim]. Without an ending there's no "one more game" loop, no win to share, and no clip with a climax. | **M** |
| **3** | **Full touch controls.** A touch way to send an army to a region (tap army → tap target, or an "attack here" button on a region sheet). Tap-and-hold info in place of hover tooltips. Then test on a real iPhone and Android. | Most portal and TikTok traffic is mobile, and today a phone player **can't wage war** [code]. The layout is already good [run], so this is the last blocker for mobile. | **M** |
| **4** | **Portal readiness and the launch basics.** Compression (gzip/brotli) and long cache headers for `/assets`. Meta description, `og:`/`twitter:` tags with a preview image of a battle. `favicon.ico`, `robots.txt`. A terms page. Privacy-friendly analytics with a funnel: title → join/solo → pick → first settle → first battle → 10 min → match end. Then a CrazyGames build with their SDK (gameplay start/stop, later ads). | Each Discord, X or TikTok link currently shows no preview. The 3 MB uncompressed bundle hurts phone loads. Without a funnel you can't tell which of #1–#3 worked. CrazyGames is where OpenFront and FrontWars found their audience, and portals need the SDK hooks. | **S** for the web basics, **M** for the SDK |
| **5** | **Clip and sharing tools built around the USP.** An "auto camera" or replay of the biggest battle at the end of a match. A one-tap "copy clip / screenshot" with the Ducat watermark. Then a Discord server with a weekly scheduled match night (fills the single lobby with humans at a known time). | The battles are the thing competitors can't show. Make it effortless for players and you to post them to TikTok/YouTube Shorts. A scheduled match night is the cheapest fix for "1 playing" until there are enough players for always-on lobbies. | **M** (scheduled nights: S) |

Next in line:
- More maps from the data already in the bundle (Balkans and World, as short-match maps).
- Rejoin after a disconnect.
- Desync recovery (resync or kick).
- Team/coalition mode.
- Sound: even a few battle, construction and UI sounds would add a lot to clips.

### 3.3 Biggest risks

1. **The first minute kills retention before the game can show its strengths.**
   - No tutorial, no solo on live, no sound, and an all-in instinct that the balance punishes hard [code, run, sim].
   - Depth is the selling point for people who stay; it's the reason people leave in the first 30 seconds.
2. **Empty lobbies.**
   - One public lobby and a 30-human cap means early on players mostly face bots after a 60 s wait.
   - If the bot match never ends, the session ends in boredom rather than a result.
3. **Match length.**
   - With no natural end inside a session [sim], the game has no rhythm of rounds, wins or rematches. That rhythm drives this genre on portals.
4. **Competitors move fast.**
   - OpenFront ships to Steam, Android and CrazyGames with ranked, clans, 150 maps and monetization.
   - It is **AGPL open source**, so new clones (FrontWars) arrive on portals quickly.
   - Competing on feature count is a losing race. Competing on look and battles is winnable.
5. **Late-match performance on phones.**
   - Simulation cost grows with territory and wars: 24–70 ms per tick late in the README profile.
   - Shorter matches (#2) also cap this risk.
6. **Trust and integrity at scale.**
   - Client-reported XP, desync that's only logged, and no rejoin are fine at 2 players online.
   - They become visible problems once there's a leaderboard or ranked play.
7. **One-person bus factor and a single server instance** [live]. There's no redundancy if Railway or the process goes down during a promotion push.

---

*Method notes:*
- *The balance script and the review's Playwright scripts were temporary and are not in the repo.*
- *Raw outputs (screenshots, per-minute land curves) stayed in the session scratchpad.*
- *No game code was changed for this review.*
