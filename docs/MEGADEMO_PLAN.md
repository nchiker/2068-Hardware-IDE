# 2068 Leap: plan for the board's showcase demo

Version 2, 2027-01-01 (Opus, design only). Version 1 was calm scenery. The owner asked for **movement and shapes**, so the
show is new. The framework of step A stays, with three small changes (section 4). No hardware change is needed.

Marks: **V** = measured or proven, **C** = worked out from V figures, **E** = estimate, **U** = unknown until tried.
Everything here is **not tried on a Pi 400**, and nothing of this demo has run on the board yet.

## 0. In short

- **Shape:** 13 short scenes, 140 bars of fast music, 3 min 44 s, then it loops.
- **Always moving:** solids, glass shapes, dots, glowing wire, a twister, a tunnel, a racing road, a spinning zoom, pouring bars, sprite swarms. Several at once.
- **Cut to the music:** 150 beats a minute. Something new at least every 4 bars (6.4 s). Every scene changes on a beat.
- **Beyond a Spectrum:** 8 of the 13 scenes run wholly at 60 pictures a second, the rest at 30. Shaded colours, 64 sprites, six voices and sampled drums.
- **Film first:** before any scene is coded, the owner sees a short film of all of them and says what is dull.

## 1. What the reference shows

I downloaded the video the page links (5 min 36 s, 720p) and looked at it: two pictures a second from start to end, and 12 a second at the cuts. I cannot hear it. What is said here about its music comes from its page.

| Time | What is on the screen | How it moves |
|---|---|---|
| 0:00 | A made-up disk loader; its bar bursts to fill the screen | Still, then a sudden burst |
| 0:07 | Two columns of thin rainbow strands that pour and cross; MEGADEMO drops in letter by letter, then sways | Fast and constant |
| 0:21 | The strands shrink to a stick, a dot, then an explosion ring; the bits rain down and build a name | Very fast: each step under a second |
| 0:25 | The name burns away, left to right | Flickers |
| 0:41 | A wall of fire fills the screen; a lettered tower rises through it | The busiest moment |
| 0:45 | The tower twists both ways, its colours swapping | Constant, 35 s |
| 1:20 | It swells to fill the screen; a chequered floor drops in; a ball of dots bounces and spins on it | Constant, 35 s |
| 1:56 | The floor falls; a lamp circles the dot ball | Slow |
| 2:18 | The ball becomes a turning globe, then we dive into it | Slow, then fast |
| 2:36 | A fake crash, INSERT DISK 2 | A joke |
| 2:43 | A wire sea swells under a small boat | Grows from calm to wild |
| 3:12 | Lightning, dawn, a church; light from its windows crosses the floor | Slow |
| 3:38 | The windows melt; rubber letters drop, squash and wobble | Bouncy |
| 4:03 | A rainbow scroller with a mirrored floor | Steady, 90 s |

**What makes it work**

- One strong shape in the middle, on black, always turning.
- Each scene grows out of the last one. The strands become the stick, the stick the explosion.
- Big moments land on the beat.

**What we can beat**

- It holds some scenes for 35 to 90 s. Ours change every 6 s and last 13 to 26 s.
- It shows one effect at a time. Ours layer two to four.
- Its parts share 8 colours, and some run at 25 pictures a second or fewer.

**A number for movement.** I measured how much of the picture changes from one 25th of a second to the next:

| Demo | Average | Time standing still |
|---|---|---|
| The reference | 6.9% | 9% |
| AFTERGLOW (our video of it) | 14.1% | 1% |
| **Target for this demo** | **15% or more, no scene under 5%** | **Never longer than a quarter second** |

`verify.mjs` will print this for every scene. It cannot say whether a scene is good, but it catches a dull one.

**Ours and theirs.** Twisters, pouring bars and dot balls are old demo standards, so we write our own versions. We do not copy its disk joke, name letters, colours, bars-to-dot-to-explosion cut, globe, boat or church. AFTERGLOW had stars, bars, one ball and one solid; each comes back here only in a bigger form.

## 2. What the board can do

"Bench" is the Verilator model of the real hardware at 8x. It is not the board. A frame is 262 lines at 60.1 Hz; a line is 1,792 ticks. All benches had 0 late display lines.

**The lab draws hardware lines about 8 times faster than the board. So a scene passes its budget on the bench, never in the lab.**

| Building block | Bench figure (V) | What it gives |
|---|---|---|
| Filled solids, 60 dots wide, edges worked out by the CPU | 256 rows in 43 lines | Solids at 60 a second |
| The same, 168 wide | 256 rows in 51 lines | Big ones cost little more |
| Clear 160x160, striped so that colour bars show behind | 20 lines | Bars behind a solid |
| 3D dots: two turns, depth, perspective, plot | 512 in 119 lines; rub out 13 | 512 dots at 60 a second |
| Spinning zoom, 128x88 | 265 lines, doubling 33 more | 30 a second |
| Textured tunnel, 128x88 | 362 lines, doubling 33 more | 30 a second |
| Pouring bars: copy the row above, add 24 dots | 176 rows in 89 lines | 60 a second |
| Rows by DMA, each from its own place | 64 wide: 48 lines for 176. 96: 62. 128: 73. 256: 152 | Twisters, roads |
| 128-wide row **and** a sound sample, one a line | Exactly one line each; about half the line to spare | Twister with sampled drums |
| 64 new sprite shapes | 37 lines | A large solid object, any shape |
| 64 sprite positions | 7 lines | |
| Palette change by line | 20 colours on every line; step A proof passed | Full-screen colour waves |
| Whole palette | 8 lines (C) | Bars, floors, pulses |
| Hardware lines, 256x192 | **35 ticks a dot** | 3,840 dots in 75 lines |
| Hardware lines, 512x384 | **31.5 ticks a dot** | About 11,000 dots a picture at 30 a second, drawn and rubbed out |
| Keyed copies, 32x32 | 24 in 140 lines: slow | Use sprites instead |

Other facts that shape the design:

- 64 sprites of 16x16, at most **16 on a line**.
- No scroll by line and no line interrupt: the CPU waits for the line.
- Modes: 256x192 and 512x384, both in 256 colours out of 16 million. Two pictures, swapped once a frame.
- The border uses palette entries 0-7, so colour can reach the edge of the 640x480 monitor.
- In 256x192 the whole picture fits in slots 2-7. A dot's address is then simply its row and column. This makes dots fast.
- 1,792K of added memory. Video and added memory are not cleared at power-up.
- Two AY chips, six voices, mono. Sampled sound only by CPU writes, one a line.
- Command 13 and FILL are not used. The speaker connector has never been tried.

Real scenes cost about 13% more than such loops suggest (step A: 607 lines where 537 were planned). The budgets below add 15%.

## 3. The show

24 frames a beat, 96 frames a bar. This is what the framework already has.

| # | Scene | Bars | Seconds | Pictures a second | Budget |
|---|---|---|---|---|---|
| 1 | BURST | 8 | 13 | 60 | 120 of 262 lines |
| 2 | SOLIDS | 12 | 19 | 60 | 175 of 262 |
| 3 | ROAD | 12 | 19 | 60 | 205 of 262 |
| 4 | GLASS | 8 | 13 | 30, sparks 60 | 375 of 524 |
| 5 | TUNNEL | 12 | 19 | 30 | 440 to 505 of 524 |
| 6 | DOTS | 12 | 19 | 60 | 215 of 262 |
| 7 | TWIST | 12 | 19 | 60 | every line, half used |
| 8 | ROTOR | 12 | 19 | 30, swarm 60 | 410 of 524 |
| 9 | POUR | 8 | 13 | 60 | 205 of 262 |
| 10 | THREAD | 8 | 13 | 30 | 450 of 524 |
| 11 | WAVES | 16 | 26 | 60 | 192 lines of colour, 25 of the other 70 |
| 12 | MEGAMIX | 8 | 13 | as each scene | as each scene |
| 13 | FINALE | 12 | 19 | 60 | 225 of 262 |

All budgets are C and E, built from the V figures above, with the 15% added; the lists under each scene are before it. Each is proved on the bench before its art is made.

**Words on screen:** one short line at the bottom for the first two bars, then gone. It says what the machine is doing.

### 1. BURST

Out of black, a ring of 64 shaded balls bursts from the centre on each of the first beats, through 256 stars. Each burst is bigger and spins the other way. On bar 5 the balls rush in and form the title, one letter group a beat. On bar 7 the title turns edge-on and flies at the viewer.

- **Layers:** stars (CPU dots), 64 sprites, pulsing border.
- **Budget:** stars 50 E, sprite paths 30 E, records 7 V, palette 8, music 3.
- **Caption:** "64 sprites, 60 times a second"
- **Colours:** black, white-hot, orange. **Out:** a ball fills the screen on the beat.

### 2. SOLIDS

Three big filled shapes tumble and swing round each other, lit from one side. Each 4 bars they turn into others: cubes, then pyramids and eight-sided gems, then one huge star-shaped solid that punches forward on each kick. Thick colour bars roll behind them, and sparks fly off on the snare.

- **How:** 3D by the CPU, rows filled by the drawing engine. The bars are 88 bands whose colours move, so they cost almost nothing.
- **Budget:** clear 30 C, about 400 rows 67 C, corners and edges 30 E, palette 8, 32 sparks 14 E, music 3.
- **Caption:** "Solid 3D, 60 pictures a second"
- **Colours:** teal and magenta solids, gold bars on deep blue. **Out:** the star grows until one face fills the screen.

### 3. ROAD

A striped road races towards us, twisting, climbing and dropping. A great golden wheel, 128 dots across, spins and leaps along it. Hills slide past behind. On bar 5 the day flips to neon night. On bar 9 the road goes into a corkscrew of bends.

- **How:** each of 176 rows is its own DMA from a road picture, so every row bends by itself. The wheel gets 64 new sprite shapes a frame. This is the step A proof P3, with a road in place of the sea.
- **Budget:** proof P3 184 V, road shape 12 E, more music and paths 5 E.
- **Caption:** "Every row moves by itself"
- **Colours:** hot red and white kerbs, violet sky; then black and neon. **Out:** the wheel jumps at the viewer.

### 4. GLASS

A see-through cut gem spins fast. We see its front and back faces at once, and the colours mix where they cross. It changes shape each 2 bars: gem, cube, long crystal, double pyramid. It stretches on the kick. Sparks orbit it, passing in front and behind.

- **How:** on each row the front and back faces are cut into 4-6 pieces, each a mixed colour.
- **Budget for a picture:** clear 20, about 800 pieces 134 C, working out the pieces 110 E, corners 15 E, sparks twice 25 E, bars and music 20.
- **Caption:** "See-through 3D"
- **Colours:** ice blue, rose, lime on plum. **Out:** it spins down to a point, which opens as a hole.

### 5. TUNNEL

We fall down a twisting, ribbed tunnel. Its far end swings about, and its light flashes run towards us on the beat. A spiked mine tumbles ahead of us and dodges. On bar 5 the wall changes from metal to lava, on bar 9 the spin reverses and the speed doubles.

- **How:** a table for each dot's angle and depth, read by the CPU; the mine is 36 sprites with new shapes each picture.
- **Budget for a picture:** tunnel 395 V, shapes 21 C, records 4, music, palette and sway 20 E.
- **Caption:** "11,000 texture dots, 30 a second"
- **Colours:** steel and cyan, then ember. **Out:** the light at the end whites out the screen.
- **The tightest scene.** If it misses, the tunnel drops to 128x80.

### 6. DOTS

The white breaks into 512 dots. They swirl into a ball, a ring, a cube, a spiral shell, a wave and a word, one shape every 2 bars. The whole cloud spins on two axes. On the kick it swells; on the snare it scatters and snaps back.

- **How:** the V loop above, and each dot slides from one shape to the next. Near dots are bright, far ones dark.
- **Budget:** turn and plot 119 V, rub out 13 V, turning tables 20 E, sliding 34 E, music 3.
- **Caption:** "512 dots in 3D"
- **Colours:** white to amber to violet, on a dark moving gradient. **Out:** the dots fall into one upright line.

### 7. TWIST

The line widens into a tall four-sided column that twists, untwists and whips from side to side, with patterned faces running up it. Sampled drums and a shouted chord hit at the same time. Its colours snap on each snare. On bar 7 it bends like rubber. A swarm of sprites winds round it like a second ribbon.

- **How:** one row a line by DMA from 32 turns of the column, and one sound sample a line. Sound by three volumes of the second AY, as in the step A proof P2.
- **Budget for a line:** row and sample about 930 of 1,792 ticks V. Colours and choosing the row 350 E.
- **Caption:** "Sampled drums, a step every line"
- **Colours:** copper and turquoise, then lime and violet. **Out:** it stops face-on, and its pattern becomes the next scene's floor.

### 8. ROTOR

The pattern fills the screen and starts to spin, zoom and lurch, in and out on the beat. Above it a swarm of 64 glass balls flies in formation: a ring, a helix, a cube, a figure eight. The swarm moves at twice the rate of the floor. On bar 7 the floor becomes a bright maze of arrows.

- **How:** the CPU writes its own row code for each picture, because every row steps the same way.
- **Budget for a picture:** floor 298 V, making the row code 10 E, swarm twice 40 E, music 6.
- **Caption:** "CPU spin and zoom, 64 sprites"
- **Colours:** black and yellow with red balls, then pink and sky blue. **Out:** it zooms in until one square fills the screen.

### 9. POUR

Shaded bars pour down the screen like ropes of hot metal, folding over themselves. There are two, then they split and weave. Behind them a slow colour wave, in front a bouncing row of large letters made of sprites: the demo's name again, in a new face.

- **Budget:** two ropes 150 C, letters 18 E, palette 8, music 3.
- **Caption:** "Each row: the one above + a bar"
- **Colours:** silver, copper, blue steel. **Out:** the ropes swing apart like a curtain.

### 10. THREAD

Glowing wire in 512x384. A knot spins and ties itself into a ring, a shell, a star and a flower. Its old positions stay as a fading trail of colour, so it leaves ghosts as it turns. Two knots chase each other at the end.

- **How:** hardware lines; each new picture takes the next colour and the palette fades the old ones.
- **Budget for a picture:** at most 11,000 dots, drawn and then rubbed out, 390 C; corners 40 E, music and palette 15. The build refuses a shape with more dots.
- **Caption:** "512 x 384, drawn by the chip"
- **Colours:** electric green, then white to blue. **Out:** the wire shakes itself into noise, then stripes.

### 11. WAVES

The whole monitor ripples with colour, edge to edge, thousands of shades rolling through each other. Large letters ride across on a deep wave, tipping up and down with a mirrored row below: hello, thanks, and the credits. The colours jump to a new set each 4 bars, and the ripple changes direction.

- **How:** 20 new colours on each of 192 lines, in two halves that slide against each other. Letters are sprites of 32x32, 8 across (the 16-on-a-line limit); the mirror row is part of the picture's fixed colours, or dropped if it does not fit.
- **Budget:** colour loop 192 lines, 0 late in the step A proof P1, but with only 0.17 of a line spare. So 16 colours a line if 20 is too tight here. Of the other 70 lines: letters 12, choosing rows 7 E, music 3.
- **Caption:** none; the letters talk. They say how many colours are on the screen, as counted by the build.
- **Out:** the letters blow away.

### 12. MEGAMIX

Eight cuts, one bar each, back through the scenes: solids, tunnel, twister, dots, glass, road, rotor, thread. Each comes back in new colours and at its wildest moment.

- **How:** the same scene code with a "variant" number. No new art.
- **Needs:** every scene ready in 6 frames or less after a cut. That is a rule for all scenes.

### 13. FINALE

Everything together at 60 a second: colour bars roll, a large gem spins in the middle, 256 dots circle it as a ring, and 64 sprites fly round in formation and spell the last words. On the last bar it all falls into the centre, goes dark for one beat, and BURST starts again.

- **Budget:** clear and gem 90 C, dots 66 C, sprites 20 E, palette 8, corners 10 E, music 3.
- **Colours:** all the scene colours in turn.

### Cuts

- A cut lands on the first beat of a bar. The last beat before it is the way out, drawn by the old scene.
- The screen is one plain colour for at most 6 frames (a tenth of a second) while the next scene sets up. 48K goes to the screen in under half a frame (V).
- **Flashes:** never more than three bright flashes a second. Pulses on the kick are in the border or the shape, not the whole screen.

### Music

Fast, driving and original: 150 beats a minute, drums nearly all the way, a hook that returns in every scene.

| Scenes | Sound |
|---|---|
| 1 | Hits, a rising noise, then the beat drops |
| 2, 3 | Kick on every beat, rolling bass, the hook |
| 4, 5 | Broken beat, fast arpeggio, a second tune |
| 6 | Half the drums drop out for 4 bars, then a build |
| 7 | Sampled drums and chord stabs, the heaviest part |
| 8, 9 | The hook in a new key, echo |
| 10 | Thin and tense, a long build |
| 11 | The big tune |
| 12, 13 | Everything; drum fills on each cut |

- **Made by** our own score and instruments in JavaScript, packed for each frame as the framework already does. At most 128K.
- **Listening:** the build writes a WAV. The owner hears it with the film.
- **Sync:** `cues.inc` gives every kick, snare and bar to the scenes.

## 4. Framework: what changes

Step A's framework, loader, music player, bench and checks all stay. Three small changes, in this order:

1. **More code banks.** Only 9-15 are free for code, and there are 13 scenes. Add 36-41 as well, and keep 42-43 for shared tables (sines, multiply tables, perspective). The parts' data then starts at 44. Changes: `layout.mjs`, and the two places in `build.mjs` that use `BANKS.code + i`. The part table already holds a bank number, so `frame.asm` needs nothing here.
2. **A part may be listed more than once,** with a variant number the part can read (`F_VARIANT`). Used by MEGAMIX. Changes: one more byte in the part table and its lookup.
3. **The movement figure** in `verify.mjs`, and a count of frames from the cut to the first picture of the next scene.

Also:

- The rule "end on a plain colour" stays. `leave` must be quick: the way out is drawn by `frame` in the last beat.
- `FW_TICK` already puts slot 2 back after the music, so a scene may use slots 2-7 for the picture.
- **Proofs P1, P2 and P3 are used** by scenes 11, 7 and 3. **P5, the landscape, is not used.** Keep it as a spare scene.
- `PLAN` in `layout.mjs` describes version 1; replace it with the table below.

### Memory

| Banks | Use |
|---|---|
| 0-7 | Left alone |
| 8 | Framework |
| 9-15, 36-41 | Code of the 13 scenes |
| 16-31 | Music |
| 32-33 | BASIC's palette, saved (not in the files) |
| 34-35 | Font |
| 42-43 | Shared tables |
| 44-215 | Scene data, given out by the build in order |
| 216-223 | Spare |

Scene data in banks (E): BURST 4, SOLIDS 2, ROAD 66, GLASS 2, TUNNEL 25, DOTS 4, TWIST 42, ROTOR 7, POUR 2, THREAD 2, WAVES 12, FINALE 4. Together 172.

Files: at most 206 banks, 1,648K, in four files. Four files hold 208. So data is nearly full; ROAD's wheel can drop from 24 to 16 pictures if needed.

Loading, leaving, keys and the typed start, `LOAD "c:leap"`, are as built in step A. Card time is still **U**.

### Files

```
demos/megademo/
  film/                the mock-up film, one script a scene
  shared/              3D, rows, dots, letters: used by several scenes
  parts/<scene>/       part.asm, art.mjs, proof notes
  music/               score, instruments, samples, cues
```

The rest is as step A made it.

## 5. Proofs

Each proof is the first job of the builder who owns the scene, with plain art, on the **bench**. No art before its proof passes.

| # | Proof | Passes when | If it fails |
|---|---|---|---|
| Q1 | SOLIDS: three turning solids over moving bars | 60 a second, 215 lines or less | Two solids |
| Q2 | TWIST: 128-wide row, sample, 5 colours on every line; music in the other 86 | No line late, samples evenly spaced | 96 wide, or AY drums |
| Q3 | DOTS: 512 dots while changing shape | 60 a second | 400 dots |
| Q4 | ROTOR: floor at 30, swarm at 60 | Both steady | Swarm at 30 |
| Q5 | GLASS: front and back faces mixed | 30 a second | A simpler gem |
| Q6 | POUR: two ropes and letters | 60 a second | One rope, wider |
| Q7 | TUNNEL with the mine | 30 a second | 128x80 |
| Q8 | WAVES: two halves of colour, letters on top | No line late | 16 colours a line |
| Q9 | A cut from any scene to any other | 6 frames or less | Shared tables kept ready |
| Q10 | THREAD: 11,000 dots | 30 a second | Fewer dots |

Q2 is the riskiest: it has been measured as a bare loop only, and nobody has heard the sound.

## 6. Build steps

Builders are **Sonnet**, reviews are **Opus**. Each builder commits only its own paths, pushes when its checks pass, and adds one line to `docs/STATUS.md`. It stops for an owner decision or when a check fails twice.

```
A framework (done) + 3 changes -> review 1
B0 film and first music -> THE OWNER WATCHES -> changes to the film
B1 music | B2 3D shapes | B3 rows and colour | B4 CPU scenes  -> review 2 (proofs, first scenes) -> review 3 (all)
C joins, MEGAMIX, FINALE -> review 4 -> owner's board run
```

| Step | Work | Done when |
|---|---|---|
| **A2** (A's builder) | The three changes | Dummy parts still pass; a part listed twice plays twice |
| **B0 film** | A PC script draws each scene at its real size, colours and rate, 6-8 s each, with its cut. Rough music under it. One MP4 | The movement figure passes; the owner has watched it and said yes or what to change |
| **B1 music** | Score, instruments, drum samples, cues, WAV | 140 bars, loops cleanly, 128K or less |
| **B2 shapes** | `shared/` 3D first, then SOLIDS, GLASS, THREAD | Q1, Q5, Q10, then the scenes |
| **B3 rows** | ROAD, TWIST, WAVES, POUR | Q2, Q8, Q6, then the scenes |
| **B4 CPU** | DOTS, ROTOR, TUNNEL, BURST | Q3, Q4, Q7, then the scenes |
| **C** | Real cuts, MEGAMIX, FINALE, loading picture, README, video, the owner's check page with exact keys | Q9; the typed run plays twice round; Q leaves from every scene |

**A scene is done when:**

- it holds its rate on the bench and passes the movement figure;
- it looks like the film, at least as good: the builder opens pictures from every bar, and eight in a row to see the movement;
- something changes every 4 bars, and its cut in and out lands on the beat;
- it starts from any other scene by key and leaves nothing behind.

**Reviews:** 1 the three changes and the calls. 2 the proofs and one scene from each builder. 3 all scenes. 4 the whole show as a viewer, from the video: where does it sag?

**The film is the cheapest step and the most useful one.** The reference's author says the same: his best scenes were second tries, judged from short films before any code.

**Size (E):** 7 Sonnet runs (A2 and C can be the same builder) and 4 Opus reviews. About 6,000 lines of assembly and 4,500 of script. To spend less, drop POUR first, then THREAD.

## 7. Testing

| Check | What it proves |
|---|---|
| `verify.mjs --part N` | Runs in the lab from noisy memory; pictures; movement figure; no missed frames |
| `bench.mjs --part N` | **The real budget**; no late lines; the same picture as the lab |
| `verify.mjs` | The whole show, started by the owner's own keys; Q; then `PRINT 2+2` |
| `tools/demo-video.mjs` | The film of the real thing, for review 4 and the owner |

Run each by name, once. Not `--all`.

Only the board can show: card reading time, how the samples sound, torn or flickering lines, and the colours on a real monitor. Sending files needs the owner's OK each time and quiet time agreed with the LeapNext session.

## 8. Risks, biggest first

1. **Taste.** Numbers cannot say "exciting". The film and the owner's word come first.
2. **TWIST.** Sound and picture on every line, never heard. Q2.
3. **Little room:** TUNNEL may need up to 96% of its time; THREAD, DOTS and FINALE 82 to 86%. Q3, Q7, Q10.
4. **Cuts in 6 frames.** Q9.
5. **Memory is 99% full in the files.** The wheel can shrink.
6. **Card time is unknown.** About 1.6 MB.

## 9. Questions for the owner

1. **Is this the right kind of show?** *Recommended: say yes to making the film (B0) only. You judge the rest from that.*
2. **The name** (answered 2027-01-02): **2068 Leap**. The mock-up film and the scene list are approved.
3. **May we use the board once early,** to see the line colours, hear a sample and time the card? *Recommended: yes, with the proofs from step A.*
4. **What should the credits say?** *Until you choose: "Made for the TS2068 FPGA".*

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

## Measured with the show joined (step C and its fix step, 2027-01-02; lab and HDL bench, nothing on the board)

Each scene alone, with its real music, at the heaviest stretch tried. MEGAMIX's bar of it was benched whole after the
review's fixes (turned colours go through the framework there).

| Scene | Plan's budget | Bench, lines | MEGAMIX bar | Frame limit | Note |
|---|---|---|---|---|---|
| BURST | 120 | 131 | | 262 | as the title flies apart |
| SOLIDS | 175 | 190, 212, 242 | 240 | 262 | three solids, the star, its punch at the viewer |
| ROAD | 205 | 193 | 194 | 262 | |
| GLASS | 375 | 378 (all 766 frames) | 234 | 524 | one big gem throughout; two in bars 5-8 reached 523 |
| TUNNEL | 440-505 | 505 | 512 | 524 | |
| DOTS | 215 | 211 | 218 | 262 | the wider figures |
| TWIST | every line | 0 late | 0 late | | a wholly missed frame is now counted too |
| ROTOR | 410 | 401 | 417 | 524 | |
| POUR | 205 | 235 | | 262 | two mirrored 24-dot ropes, two metals |
| THREAD | 450 | 461; 503 with the way-out shake | 449 | 524 | the shake draws each wire once |
| WAVES | | 0 late | | | |
| FINALE | 225 | 235 | | 262 | dots 128, smaller solid |

No picture was missed and no line late in these runs. SOLIDS, ROAD, TUNNEL, BURST and WAVES alone keep step C's figures: the fix step did not
change their work a picture.

**Memory:** 207 banks in four files (208 fit): code 12, music 12, font 2, framework 1, scene data 181 (ROAD 46, TWIST 29,
TUNNEL 27, WAVES 25, ROTOR 17, BURST 11, DOTS 8, POUR 5, SOLIDS 4, THREAD 4, GLASS 3, FINALE 2). The board has no more
added memory (banks 224 up are video and stock). Saved without dropping anything a viewer sees: ROAD's wheel 12 turns
for 16, its far rows one in two and its stars repeating every 24 lines; TWIST's samples kept once for each different
frame.

**Changed from the plan:** FINALE has two rings of 128 dots, not 256 dots, and its words are 16 x 16 sprite letters. A
MEGAMIX bar is its scene part-way through with red, green and blue turned round, in the palettes the scene loads and
in those it writes picture by picture.
