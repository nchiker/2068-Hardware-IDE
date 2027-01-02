# SECOND SUNRISE: plan for the board's showcase demo

Drafted 2027-01-01 (Opus, design only). Nothing is built. No hardware change is needed.

Marks: **V** = measured or proven (where is said), **C** = worked out from V figures, **E** = estimate, **U** = unknown until tried.
Everything here is **not tried on a Pi 400**.

## 0. In short

- **Name:** SECOND SUNRISE. A 1983 computer wakes up, and every minute shows it doing something a 1983 computer could not.
- **Shape:** 7 parts, 176 bars of music, 4 min 41 s, then it loops. One journey: dawn, flight, wormhole, relic, signal, voices, daylight.
- **Rule for every part:** it moves, it has its own colours, it fills the whole monitor, and a caption says in a few words what is special.
- **Runs from:** the card, CLASSIC + * COMMANDS, `LOAD "c:sunrise"`. The same files run in the browser lab.
- **Build:** 5 Sonnet builder runs and 4 Opus reviews. The risky effects are proved first.

Earlier demos already used the following, so nothing here repeats them:

- **AFTERGLOW:** warp stars, chrome logo, copper bars and sine scroller, bouncing ball, vector balls on a checker floor, icosahedron, palette plasma.
- **LEAPSHOW:** neon sunset, tunnel of rings, wire icosahedron, parallax mountains, photos.

## 1. What the board really does

Checked against the RTL of the release build: flash image `menureg-release.fs`, source `c947660`. `fpga/rtl` and `fpga/boards` have not changed since.

"Bench" is the Verilator model of the whole machine at 8x with the SDRAM model. I ran two timing programs on it on 2027-01-01, with 0 late display lines. It is the real RTL, but it is **not** the board.

Units: a frame is 262 lines and 60.1 Hz. A line is 1,792 ticks, and at 8x one tick is one CPU T-state.

### Picture

| Feature | On the board | Evidence | Lab and board |
|---|---|---|---|
| Modes | 1: 256x192, 16 colours. 2: 256x192, 256. 3: 512x192, 16. 4: 512x192, 256. 5: 512x384, 16. 6: 512x384, 256. Simple rows of dots | Owner passed modes 1-6 on the board | Same |
| Two pictures | Draw on one, show the other; swap once a frame | `scld2_motion.v`; passed | Same |
| Palette | 256 entries of 24-bit colour, and a change shows at once | `scld2_pal.v` | A mid-frame change lands about one line higher on the board |
| Palette by line | 20, 24 and 28 new colours in every one of 192 lines: no line ran over | V, bench | Lab must be at 8x |
| Border | Uses palette entries 0-7, so colour reaches all of the 640x480 monitor | RTL | Same |
| Scroll | Whole picture, by one dot, wraps, once a frame (read at line 39) | RTL; passed | Same |
| Scroll by line | **None.** No line interrupt either: the CPU polls the line number | RTL | Same |
| Fixed strip | The bottom 16 lines do not scroll: free caption strip | RTL | Same |
| Sprites | 64 of 16x16, 256 colours, mirror and flip, 16 on a line | Passed, modes 5 and 6 too | Same |
| Sprite shapes | 256 held; 64 new ones take 37 lines by DMA | V, bench | Same |
| Video memory | 512K, seen through any 8K slot | RTL | **Not cleared on the board** |

### Engine and DMA

| Job | Measured on the bench | Lab and board |
|---|---|---|
| DMA, added to video memory | 4 ticks a byte: 48K in 110 lines. CPU stops. 4,096 bytes a go | Same |
| 176 separate DMA goes of 256 bytes | 152 lines | |
| Engine copy, 256x176 | 51 lines, and the CPU keeps running | |
| Copy 88 rows to double them | 33 lines | |
| Keyed copy, 64x64 | 22 lines | Lab: 12 |
| 128 spans, 100 dots each | 18 lines: about 1,860 spans a frame | Same |
| **Hardware lines, mode 6** | **31.5 ticks a dot: at most 14,900 dots a frame** | **Lab: about 4 ticks a dot. The lab is 8 times too fast here** |
| Clear a mode 6 picture | 111 lines | Same |
| Text string, command 13 | **Not on the board**; the lab takes it. Do not use | Different |

### CPU, memory, sound and the rest

| Feature | On the board | Evidence |
|---|---|---|
| CPU | 1x, 2x, 4x, 8x. Above 1x it may wait for memory; 6.9-7.2x on real programs | `fpga/figures/f10-speed.md` |
| Table loops | Tunnel: 57.6 ticks a texel. Landscape: 100 ticks a sample. Writing video: 20 ticks a byte | V, bench |
| Memory | 1,792K added, 224 banks of 8K, any bank in any slot (slots 0 and 1 too) | `ts_mapper.v`; **not cleared at power-up** |
| Sound | Two AY chips, 6 voices, plus the beeper. Mixed to **mono**, 44.1 kHz, over HDMI | `ts_audio.v`; AFTERGLOW heard |
| Sampled sound | No hardware for it. The CPU can write AY volumes once a line, 15,720 times a second | Timing V on the bench; **the sound is U** |
| Speaker connector | Wired in the design, never connected or checked | U |
| Keyboard, mouse | USB keyboard through the Pico; mouse too | Passed |
| Card | Files in `FILES/` as `c:` | Passed. **Reading speed never measured** |
| Monitor | 640x480, 60 Hz. Each line of the machine is two lines on the monitor | `ts_doubler.v` |

**What this means for the design**

- The strong points are palette changes by line, DMA, lots of memory, and fresh sprite shapes every frame. The demo is built on these.
- Hardware lines are slow on the board, so only one part uses them, inside the board's figure.
- **Budgets use bench figures, never the lab's.** A part that is smooth in the lab proves nothing about lines.

## 2. The show

Tempo: 24 frames a beat, 96 frames a bar (150 BPM, felt as a slow 75). All changes land on a bar.

| # | Part | Bars | Length | Mode | Shows |
|---|---|---|---|---|---|
| 1 | FIRST LIGHT | 24 | 38 s | stock, 1, 2, 6 | 4,096 colours in 512x384 |
| 2 | FLIGHT | 28 | 45 s | 1 | CPU speed, 1x to 8x |
| 3 | WORMHOLE | 20 | 32 s | 2 | Textured 3D by the CPU |
| 4 | RELIC | 24 | 38 s | 2 | 64 sprites, new shapes every frame, and DMA |
| 5 | SIGNAL | 24 | 38 s | 6 | 512x384 line drawing |
| 6 | VOICES | 24 | 38 s | 2 | Sampled sound with a full-screen colour twister |
| 7 | DAYLIGHT | 32 | 51 s | 4 | Scrolling panorama, 4,096 colours, credits |

Captions sit in the bottom 16 lines: our own font, one line, at most 32 letters (64 in wide modes), sentence case. Each stays at least 4 s.

### Part 1: FIRST LIGHT

**What you see.** One scene, a sun coming up over a bay with headlands and an old lighthouse, drawn four ways. Each step is a wipe on a bar.

| Bars | Picture | Caption |
|---|---|---|
| 1-3 | Stock 2068 screen: 8 colours, clashing | "1983: two colors in every square" |
| 4-6 | Mode 1 | "16 colors, each one of 16 million" |
| 7-9 | Mode 2 | "256 colors" |
| 10-20 | Mode 6 | "512 x 384 and 4,096 colors" |
| 21-24 | The light moves from dawn to morning, and the title appears | "SECOND SUNRISE" |

**How.**

- **Ring palette:** entries 0-15 are fixed. Entries 16-255 are a ring of 240. Every line renews 20 entries that no longer show. 192 x 20 = 3,840 = 16 x 240, so the ring closes and the next frame starts right.
- **Colours:** 3,840 + 240 + 16 = 4,096 loads a frame. The build script counts the distinct colours really seen, and the caption says that number.
- **Light change:** the dots stay the same. Eight palette streams of 12K each are made from the same scene under a higher and higher sun.
- **Movement:** birds as sprites and glints on the water, both in fixed colours.
- **Art:** rendered by our own script (sky, sea, hills, lighthouse), then a colour optimiser with dither.

**Budget a frame.** 192 lines are the palette loop. In it, 1,129 to 1,437 of 1,792 ticks are used (V). The other 70 lines hold music, sprites and glints: about 15 (E).

**Colours:** ink blue, rose, apricot. **Out:** the sun swells to white.

### Part 2: FLIGHT

**What you see.** Flying low over the same coast, now in 3D: sea, beaches, hills, snow. It starts as a slide show at 1x, then the speed doubles on the beat until it is smooth.

**Captions:** "The 1983 speed: 1x", "2x", "4x", "8x", then "Every dot is worked out by the CPU".

**How.** A height map and a colour map of 128x128. 128 columns, 48 steps deep, nearest first. 512 ray directions are precomputed (48K), so the heading is free and the camera can bank round hills. Drawn 128x88, each dot doubled across (two dither nibbles in a byte) and each row doubled by the engine.

**Budget a picture at 8x.**

| Work | Lines | |
|---|---|---|
| Sampling 128 x 48 | 344 | C from V |
| Drawing 128 x 88 | 125 | C from V |
| Doubling the rows | 33 | V |
| Column setup, camera, music | 35 | E |
| **Total** | **537 of 786** (3 frames) | **20 pictures a second**, a third to spare |

At 1x it gives about 2 to 3 pictures a second (E). That is the point of the part.

**Colours:** 16 chosen for the land: deep teal, sand, moss, violet shade, snow. The sky and border are a palette gradient by line. **Out:** the nose lifts into cloud, then black.

### Part 3: WORMHOLE

**What you see.** A fast flight through a twisting throat of carved, glowing stone. Light runs down the walls with the drum, and the far end sways. Halfway, the stone turns to molten glass.

**Captions:** "11,264 texture dots, 30 times a second", "A table, a texture and a fast Z80".

**How.** A table gives the angle and depth of each dot. The CPU adds one offset for spin and speed, then reads the texture. The table is bigger than the window, so the camera can sway. The texture is drawn as a spiral so its seam closes, and it is mapped twice in memory so no masking is needed. 128x88, doubled both ways.

**Budget a picture.** Tunnel 362 (V) + rows 33 (V) + music and sway 15 (E) = **410 of 524 lines: 30 pictures a second**.

**Colours:** basalt black, ember, then bottle green and ice. **Not like LEAPSHOW's tunnel:** that one is rings; this one is a textured wall. **Out:** the light at the end fills the picture.

### Part 4: RELIC

**What you see.** A large golden astrolabe with eight jewelled arms, 128 dots across, turns over a moonlit sea. Every row of the sea slides at its own pace. Its glow lies on the water.

**Captions:** "64 sprites, redrawn 60 times a second", "Every row of the sea moves by itself".

**How.**

- **Object:** our own ray tracer makes 24 pictures. Eight equal arms mean 24 steps of 1.9 degrees look like a full turn.
- **Shapes:** each frame DMA writes the next 16K into shapes that are not showing. There is room for four sets.
- **Sea:** 176 DMA goes, one a row, each from its own start in a wide picture, into the hidden picture; then swap. This stands in for the line scroll the board does not have.

**Budget a frame.** Shapes 37 + rows 152 + records 7 (all V) = 196. Music and paths 12 (E). **208 of 262 lines: 60 pictures a second.**

16 sprites on a line is the limit, and the object uses 8. Up to 8 more can be sparks.

**Colours:** night blue, moon silver, gold, one red jewel. **Out:** the relic shrinks to a point, which becomes the dot of the next part.

### Part 5: SIGNAL

**What you see.** A black scope screen. The dot starts to draw: a glowing thread folds into flowers, knots and shells, and each shape bends into the next. Old strokes fade as on a phosphor tube.

**Captions:** "512 x 384: drawn by the chip, line by line", "The fading is only the palette".

**How.** Curves from sine tables, 200-256 short lines a picture. Each new curve uses the next colour number, and the palette makes older numbers darker. The oldest curve is drawn over in black. Lines are mode 6, at 31.5 ticks a dot.

**Budget.** 30 pictures a second means 524 lines. Hold to 400 lines of drawing: 22,700 dots (C), half to draw and half to erase, so **at most 11,000 dots a curve**. The curve tables are checked against this at build time.

**Colours:** green-white heart, sea-green tail, one amber thread for the second half. **Out:** the trace falls flat into a line, which starts to shake with a voice.

### Part 6: VOICES

**What you see and hear.** A choir comes in: sound this machine has never made. A tall ribbon of silk, coloured in full 24-bit, twists down the whole monitor and swells with the sound.

**Captions:** "Real recorded sound? No: made by the CPU", "15,720 sound steps a second, 16 new colors a line".

**How.**

- **Sound:** once a line the CPU writes three volumes of the second AY, used together as a level of 256 steps. The first AY plays bass and bells. The choir is our own synthesis (formants), 5 bars, 125K.
- **Ribbon:** the picture never changes. Each line loads 16 colours from a table of turns. Four sets of 16 take turns by line, so the line being shown is never touched.
- **Full height:** the sound loop must run in all 262 lines, so music and movement are cut into small pieces, one a line.

**Budget a line.** Waiting, 48 palette bytes, three volumes and the border: no line of 192 ran over (V). The code for the other 70 lines is E.

**Colours:** plum, copper, pearl. **Out:** the ribbon unrolls into a horizon.

**If the sound fails the proof:** the choir becomes drums and short stabs, or the part keeps only the ribbon with AY music. The show still works.

### Part 7: DAYLIGHT

**What you see.** Full day. A slow ride along the coast from part 1: harbour, town, orchards, the lighthouse again. Large letters ride past on a wave, with greetings and credits. The sun goes down, and the picture ends on the first frame of part 1.

**Captions:** "Scrolling in 4,096 colors", then the controls: "Q leaves, any other key: next part".

**How.** The ring palette of part 1, in mode 4. Scrolling sideways does not disturb it, because the colours belong to rows. The panorama is 1,024 wide; the one or two columns coming in are written between frames. Letters are sprites in the 16 fixed colours.

**Budget a frame.** Palette loop: 192 lines. Of the other 70: columns 10 (E), records 7 (V), music 3 (E), letter paths 8 (E). **28 of 70.**

**Colours:** clear blue, white walls, orange roofs, green; then back to rose and ink.

### Music

- **Form:** one piece in D, with one 8-note theme that every part wears in new clothes.

| Part | Sound |
|---|---|
| 1 | A single pure voice, then a chord a mode: more colour, more notes |
| 2 | Bass and drums; the tempo feel doubles with each speed step |
| 3 | Driving arpeggio, full drums |
| 4 | Slow bells, echo, no drums |
| 5 | The theme as a lone lead; the trace bends with it |
| 6 | Choir over bass and bells |
| 7 | Everything, then the single voice again |

- **Made by:** `music/score.mjs` (the notes as text) and `music/synth.mjs` (instruments: envelopes, vibrato, echo, drums). The build turns it into a list of AY register changes for each frame.
- **Player:** about 250 bytes (E). It copies the changes for this frame. Data: up to 128K (E: 7 bytes a frame).
- **Sync:** the build writes `cues.inc` with the frame number of every bar, hit and part. Parts read the frame number; nobody counts by hand.
- **Listening:** the build also writes a WAV, so the music can be judged before any part exists.
- **Mono:** no stereo tricks.

## 3. How it loads, and the framework

### Loading and leaving

1. Card: `FILES/SUNRISE.TAP` (loader, font, loading picture) and `SUN1.DAT` to `SUN4.DAT`, each at most 416K.
2. Start CLASSIC + * COMMANDS, press J, type `"c:sunrise"`, press ENTER.
3. The loader sets 8x, saves BASIC's memory and palette, and reads the files with `INIR` from register `$C7`. The screen shows the horizon line growing as the bar.
4. Each bank has a checksum. A bad or missing file gives a plain message, "SUN3.DAT is missing or damaged", and goes back to BASIC.
5. Q or Esc leaves at any time. BASIC returns as it was: memory, palette, speed, silence, no sprites. Any other key goes to the next part.

Total size: at most 1,624K. Reading time is **U**: 7 to 16 s if the card gives the lab documents' guess of 100-250 KB/s. Step A measures it.

Nothing is read from the card during the show.

### Memory

| Banks | Use |
|---|---|
| 0-7 | Left alone |
| 8 | Framework |
| 9-15 | Code of parts 1-7, 8K each |
| 16-31 | Music |
| 32-33 | BASIC's memory and palette, saved (not in the files) |
| 34-35 | Font and captions |
| 36-81 | Part 1: pictures 36-69, eight palette streams 70-81 |
| 82-94 | Part 2: rays 82-88, heights 89-90, colours 91-92, other 93-94 |
| 95-105 | Part 3: table 95-100, two textures 101-104, other 105 |
| 106-165 | Part 4: 24 shape sets 106-153, sea 154-164, other 165 |
| 166-168 | Part 5 |
| 169-186 | Part 6: choir 169-184, tables 185-186 |
| 187-212 | Part 7: panorama 187-208, palettes 209-210, letters 211-212 |
| 213-223 | Spare, 88K |

Slots while the show runs: slot 0 is the framework, slot 1 the part's code. Slots 2-7 belong to the part. The tunnel uses 2 for table, 3 for video, 4-5 and 6-7 for the texture twice.

### Framework

- **Interrupts stay off.** A part calls `tick` at least once every 30 lines. `tick` looks at the frame counter (`$65`), plays the music and reads the keys. So the stack pointer is free for fast table reading, and the palette loop is steady. Never use HALT.
- **Calls in a part:** `init` (hidden set-up), `frame`, `leave`. The framework ends the part at its bar.
- **Shared routines:** `tick`, `flip`, `dma`, `palette fade`, `ring` (palette by line), `caption`, `wait for line`, `sprites off`, `map`.
- **Transitions:** the old part ends on a plain colour. The next part sets up behind it, in the hidden picture, and starts on the bar.
- **Machine rules every part keeps:**
  - Clear all memory it uses. The board does not.
  - After a mode write, wait for the record clear (3,072 clocks).
  - Never change a palette entry that this line or the next one shows. This also hides the one-line difference between lab and board.
  - Never use command 13 or FILL.

### Files

```
demos/megademo/
  README.md            how to run it
  build.mjs            builds everything
  layout.mjs           the bank table above: the only copy; writes layout.inc
  frame/               framework, loader, player, caption font
  lib/                 render, colour optimiser, ring palette, sprite cutter, savePng
  music/               score, instruments, choir, player data
  parts/1-first-light/ part.asm, art.mjs, test.mjs  (the same in 2-flight ... 7-daylight)
  proofs/              small proof programs of step A
  verify.mjs           the lab check
  bench.mjs            the HDL bench check
  shots/               pictures looked at
```

Assembler: `sjasmplus`, as for the other demos. Each part is assembled alone at the address of slot 1, with `layout.inc`, `frame.inc` and `cues.inc`. Made files go to `gen/`. The `.TAP` is committed, as AFTERGLOW's is; whether the 1.6 MB of `.DAT` is too is settled in step C with the public download.

`node demos/megademo/build.mjs --part 3` makes a short version with one part, for quick work and for the bench.

## 4. Testing

### Without the board

| Check | What it proves | How |
|---|---|---|
| `verify.mjs --part N` | The part runs, its frame rate, no missed frames, music in step | Lab at 8x; saves pictures at each caption and on the bars |
| `verify.mjs` | The whole show | Types `"c:sunrise"` as the owner will; then Q, and `PRINT 2+2` |
| `bench.mjs --part N` | **The real budget**, 0 late lines, same picture as the lab | The part's code on the Verilator bench for a few frames, like `tests/fpga-scld2m.mjs demo-*` |
| Build checks | Bank sizes, part 5's dot limit, colours counted, each palette change safe | In `build.mjs`; the build fails |
| Dirty memory | Nothing relies on cleared memory | Fill added and video memory with noise first |
| Pictures | It looks good | The builder opens every picture. The Opus review opens them again |
| Video | Movement and timing | `tools/demo-video.mjs` gets a `sunrise` choice; the owner can watch it |

- Each check is run by name, once. Not `--all`.
- Lab timing counts only for a first look. A part passes its budget on the **bench**.

### Only the board can say

| Question | How |
|---|---|
| Time to read 1.6 MB from a real card | The loader shows its own time in the proof version |
| Does the choir sound clean | The owner listens |
| Flicker or a torn line in the ring palette | The owner looks; the debug build's LATE, LOST and SLIP lines if in doubt |
| Colour and smoothness on a real monitor | The owner looks |

Files go to the card with `tools/fpga-send.mjs FILE --to FILES`, from the board menu, at 9-18 KB/s. The full set would need 90 to 180 s (C). Sending needs the owner's OK each time, and quiet time agreed with the LeapNext session.

### Proofs first

These small programs come before any art. If one fails, the plan changes while it is cheap.

| # | Proof | Passes when | If it fails |
|---|---|---|---|
| P1 | Ring palette in modes 6 and 4, with a test picture, border and sprites | Lab and bench show the same picture, 0 late lines; clean on the board | 16 colours a line, or a double set by turns |
| P2 | One sound step a line in **all 262 lines**, with the ribbon and the music player | No line over on the bench; clean on the board | See part 6 |
| P3 | 64 new shapes + 176 DMA rows + records every frame | 60 a second on the bench, no tear | Rows in pairs: 88 goes |
| P4 | Read four 416K files and check them | Right in the lab; time known on the board | A title screen with music while it loads, or less data |
| P5 | One full landscape picture from real maps | 3 frames or less on the bench | 40 steps, or 15 pictures a second |

P1 also finds where in the line the number in `$66` changes, so the border can change cleanly at the edge.

## 5. Build steps

All builders are **Sonnet**. Reviews are **Opus**, which the owner asked for. Each builder commits only its own paths, never `git commit -a`, and pushes when its checks pass. Each adds one line to `docs/STATUS.md`. A builder stops for an owner decision or when a check fails twice.

```
A framework and proofs -> review 1 -> owner's board look
   -> B1 music | B2 parts 1, 7 | B3 parts 2, 3 | B4 parts 4, 5, 6   -> review 2 (first parts) -> review 3 (all)
   -> C join and finish -> review 4 -> owner's board run
```

### A. Framework and proofs (1 builder)

- **Files:** `frame/`, `lib/`, `proofs/`, `layout.mjs`, `build.mjs`, `verify.mjs`, `bench.mjs`, and a dummy part with a caption.
- **Brief:** sections 1, 3 and 4 of this plan. Learn the pattern from `demos/wow/`. Use `demos/hw.inc`, `demos/dma.inc` and `demos/storage.inc`. Base the bench on `tests/fpga-scld2m.mjs` and `fpga/sim/trace/scenarios-scld2.mjs`, and do not change what they do now.
- **Order:** bench check, `tick` and loader, then P1 to P5, then the part calls and captions.
- **Done when:**
  - Two dummy parts play, change on a bar, skip by key and leave cleanly to BASIC.
  - P1-P5 pass on the lab and bench, with a table of measured lines added to this plan.
  - It works from noisy memory.
- **Review 1:** the timing proofs, the exit, the part calls. The calls are frozen after it.
- **Then the board:** P1, P2 and P4 as one small `.TAP` with its data, looked at and listened to by the owner. B2's and B4's ring and sound work waits for this; the rest can start.

### B. Music and parts (4 builders, side by side)

Each works only in its own folders. A change to `frame/`, `lib/` or `layout.mjs` is asked for, not made.

| Builder | Work | Done when |
|---|---|---|
| **B1 music** | Score, instruments, choir, `cues.inc`, WAV. Gives a plain click track with the right cues first, so others can start | 176 bars, loops cleanly, at most 128K; the WAV of each part noted for the review; choir played by P2's code |
| **B2 pictures** | Renderer for the coast, colour optimiser, part 1, then part 7. Start with three still pictures | Distinct colours counted; the light change has no flash; scroll is smooth; 0 late lines |
| **B3 CPU 3D** | Part 2, then part 3 | 20 and 30 pictures a second **on the bench**, even pace; 1x to 8x steps on the beat |
| **B4 chip** | Part 4, then 5, then 6 | 60, 30 and 60 a second on the bench; part 5 inside 11,000 dots; part 6 no line over |

Every part is also done only when:

- its captions are on screen and true;
- its pictures were opened and look finished: no empty areas, no clash, nothing cut off;
- it starts from any other part by key, and leaves no sprites, sound or odd scroll behind.

**Stills before code:** each builder first makes one still picture of each part with its art script and looks at it. Poor art is fixed there.

- **Review 2 (mid):** parts 1, 2 and 4 and the first half of the music: looks, code, budgets.
- **Review 3 (end):** all parts. Findings go to the builder that owns the part.

### C. Join and finish (1 builder; can be A's, continued)

- Real cues, transitions between real parts, the loading screen, loop, final files, README, video, one page in the docs for the owner's check with exact keys.
- Ask the owner before adding it to the public download. `tools/fpga-release.mjs` has the demo list.
- **Done when:** the full typed run plays twice round in the lab with no missed frame beyond each part's rate; Q works in every part; every part passed the bench; the video exists.
- **Review 4:** watches the video's pictures from start to end as a viewer: is any part dull, unclear or like another?
- **Then the owner's run on the board.**

### Size

| Step | Runs | New code (E) |
|---|---|---|
| A | 1 Sonnet | 1,500 lines of assembly, 1,200 of script |
| B1 | 1 Sonnet | 900 of script, 100 of assembly |
| B2 | 1 Sonnet | 900 of assembly, 1,200 of script |
| B3 | 1 Sonnet | 1,100 of assembly, 600 of script |
| B4 | 1 Sonnet | 1,400 of assembly, 1,000 of script |
| C | the A builder again, or a fresh one | 300 of each |
| Reviews | 4 Opus | none |

To spend less: run B2, B3 and B4 one after another with one builder, or drop part 5 first, then part 3. The show still has its story.

## 6. Risks, biggest first

1. **Sampled sound (part 6).** Timing fits on the bench for the picture lines, but nobody has heard it, and the 70 other lines are not written. P2.
2. **Art.** Seven parts need real pictures made by script. Stills first, and reviews that look.
3. **Ring palette on a real monitor.** Bench is good; eyes are not in yet. P1.
4. **Loading time.** Unknown. P4.
5. **The lab flatters.** Hardware lines are 8 times faster there. Budgets pass on the bench only.
6. **Part 4 fills 80% of the frame.** Little room for more. P3.

## 7. Questions for the owner

1. **Is the idea right?** SECOND SUNRISE, one coast from dawn to dusk, 7 parts, under 5 minutes. *Recommended: yes.*
2. **May we use the board once early,** for a small test of colours, sound and card speed, before the big work starts? You would look and listen. *Recommended: yes; it settles three of the top risks.*
3. **Is a wait at the start fine?** It loads about 1.6 MB from the card first, perhaps 7 to 16 seconds, with a loading picture. *Recommended: yes; then nothing stops the show.*
4. **Names in the credits?** *Recommended: you give the exact words; until then it says only "Made for the TS2068 FPGA".*
5. **Later, not for this demo:** two small hardware changes would help future demos and games: faster hardware lines (the lab is 8 times faster than the board), and a sideways scroll for each line. *Recommended: not now.*

## Measured in step A (2027-01-01; lab and HDL bench, nothing on the board)

Step A was cut short when the owner asked for parts with more movement and shapes: the proofs below were already written,
P4 is the loader's own timing, and no more were made. The framework runs with interrupts off (no interrupt handler).
A line is 1,792 T-states at 8x; a frame is 262 lines.

| Proof (`demos/megademo`) | Plan | HDL bench, measured |
|---|---|---|
| P1, new colours every line, mode 6 and mode 4 | 0 late lines, same picture as the lab | 0 lines late; picture 100% the lab's; 20 colours a line; 2,539 colours in the picture (the plan guessed about 3,800); the ring's tightest line had 10 idle polls left (about 0.17 of a line) |
| P1, border write | find where `$66` changes | `$66` steps a few dots before the line starts; a write from a tight poll (about 30 T a turn) is clean; from `FW_LINE` it shows up to about 35 dots late |
| P2, a sample step on all 262 lines, ribbon and music | no line over | 0 late (after the framework's new-frame music piece was split in two; before, about 1 a frame); steps average 1,791.98 T apart, 1,579 to 1,835; tightest line had 2 idle polls left (very little) |
| P3, 64 new shapes, 176 DMA rows, records every frame | 60 a second | 60 a second, none missed; 184 of 262 lines (lab 176) |
| P4, four files of 416K read and checked | right in the lab; time on the board | right in the lab; **the time can only be measured on the board** |
| P5, landscape 128 x 48 steps, 128 x 88 | 3 frames (786 lines) or less; estimate 537 | 607 lines (lab 542), so 3 frames a picture, about 20 a second |

Only the board can show: the card's read time, what the sample sounds like (jitter of about 0.1 of a line), flicker or
torn lines in the colour changes on the monitor, and how the colours look.
