# Design review before R2 and R3 (fresh Opus, 2026-12-22)

Read only: no Gowin build, no test run, no board, no other file changed. R1 was reviewed as it stands in the working tree, uncommitted, with F-180 applied. Its test run was still going and its Gowin builds had not been made.

Marks: **V** measured, or read in the source or a report. **C** worked out from V figures. **I** estimate. Cells = LUT + ALU + 6 x RAM16. By F-66 nothing marked C or I is a claim that something fits. Nothing here has been tried on a Pi 400.

## Summary for the owner

- **The design is sound. No blocker was found in R1 or in the plans for R2 and R3.** Both plans need the changes below before a builder starts; two of them prevent faults that would be slow to find later.
- **Size looks better than timing.** With R1 as measured, the plan ends at about 14,030 cells (I) if the later parts keep to their limits. Our own R1 test build has already been placed at 14,978 cells (V). But that build had only 0.020 ns to spare (V), against our rule of 0.3. A full chip is a timing risk first and a size risk second.
- **The SD card step (RS) must come before sprites (R2).** Without it the test build would need at least 47 of the chip's 46 memory blocks (C).
- **Testing after a change inside the SCLD 2 can be cut by about half or more,** with the same tests still covering the changed code. About 60% of the time goes to tests whose simulated machine does not contain the SCLD 2 at all (V).
- **The extra ideas are much cheaper than the 2026-12-17 study said,** because the drawing engine is now a small programmed machine. `FILL` and a scaled column (textured walls, big sprites) become mostly program words. The recommended set, with the copper, costs about 210-470 cells and 1 memory block (I). They should follow the finished machine, and be tried in the simulator first.
- **No Fable review is needed now.** The case for one is written in section 5, with the result that would trigger it.

### Actions, in priority order

| # | Do | When | Why |
|---|---|---|---|
| 1 | Finish R1: F-180's one release and one debug build must pass | now | nothing else starts on an unproved memory port |
| 2 | Keep the order **RS, then R2** | fixed | block RAM of the test build (1.4) |
| 3 | Move R2's first commit, the second memory slot (F-173), **ahead of RS** | next | RS puts ROM reads on the SDRAM and takes slots away; see 2.1 |
| 4 | Build with Gowin **before** the long test run, and after every commit that touches the SDRAM port | from now | place and route takes about 20 s (V); the tests take about an hour |
| 5 | Narrow the test runner's file lists (1.6) | before RS | saves most of an hour on many runs |
| 6 | Correct the R2 plan: record clearing, line-buffer leftovers, program store, command numbers (2.2) | before R2 | missing from the plan |
| 7 | Correct the R3 plan: burst capture, counter widths, sprite time in modes 5 and 6 (2.3) | before R3 | one is a real data fault (C) |
| 8 | Split R3 into R3a (bursts, modes 1-4) and R3b (modes 5 and 6), each with a build | R3 | separates the timing risk from the picture work |
| 9 | Use the lean report build for board tests from R2 on, keeping LATE and GAP | R2 | agrees with F-180 (7) |
| 10 | Extras: lab first, hardware after RE | after RE | section 3 |

### Decisions for the owner

1. **Which extras, if any** (section 3). Recommended: the "flip pending" bit, `FILL` and the scaled column, tried in the simulator while R2-R5 are built, and put in the FPGA after RE. The copper is a good fourth.
2. **Stock ROM back in block RAM, or not.** The plan now ends at about 36 blocks (I), so the 12 for the ROM do not fit (48 of 46). Recommended: accept that the machine starts from the SD card, and use the spare blocks for features.
3. **The lean test build from R2 on** (action 9). It changes which build has to pass the timing rule. The release build, and any build put on the board, still must.
4. **SCLD 2 pictures at 2x speed** (3.8). Today the board drops to 1x in every SCLD 2 mode. For games this may be worth more than any drawing command. Recommended: a paper study after R3a.
5. **`FILL`'s rules:** which modes, what stops it, windows and view offset. LeapNext should be asked too.

## 1. The design and build as they stand

### 1.1 R1's code

Read in full: `scld2_motion.v`, `scld2_rec.v`, `scld2_disp.v`, `scld2_conn.v` and the hooks in `ts_machine.v`, `ts_video.v` and `ts_top.v`, against `core/scld2.js` (`applyLatch`, `showNow`, the register writes). **It follows the lab's rules.** The latch order, "with flip", the wrap of y, negative offsets, the fixed lower 16 lines, FLASH on the full 8 bits and the mode-write clears all agree (R1's units cover most of these; I read, and did not run, them).

| # | Finding | Weight |
|---|---|---|
| R1-1 | **`$5C` can use old data once something other than the CPU can start the engine (R4).** `got` means "the record has been read". If the engine starts between the read and the answer, `m_own` falls but `got` stays 1. The engine then changes port A's output, and `$5C` answers, or writes back, the wrong record. It cannot happen today: only the CPU starts the engine, and the CPU is held in `$5C`. **Fix in R4's first commit:** clear `got` whenever `ready` is low | medium, later |
| R1-2 | **The delayed latch is not clearly tested.** If `$6B` is written within about 10 clocks before line 39, the latch waits (`lpend`). The R1 units' descriptions name no case that aims at it. Add one to the small display bench, where the clock can be chosen | low |
| R1-3 | **R1 cost 358 cells against a limit of 200 (V).** Part is read-back: the asked x and y (32 flops) and their share of the read multiplexer. Moving the asked values to RAM16 might save 30-60 cells (I). Not now; add it to section 4 of the rest plan | low |
| R1-4 | `c2_bench.cpp` now compiles against the new record names, but `recw` reads picture 0's records only. Picture 1's are covered by `draw1` and `records` on the machine bench. Accept, and say so in the figures file | low |

F-180's edit reads correctly in the source: `at1`, `at4`, `at_m` and `idle_r` are loaded with the counter they describe, and `u_any` with `u_sel`. I did not repeat its proof.

### 1.2 Size

| After | Release cells | Mark |
|---|---|---|
| R1 (before F-180) | 11,870 | **V** |
| + RS 100, R2 850, R3 360, R4 600, R5 250, each at its limit | 14,030 | I |
| + second AY and keys 500, storage door 300 | 14,830 | I |
| The same if every later SCLD 2 part and RS overruns as R1 did (x 1.79) | 16,540 | I |

- The largest build of ours that has placed is R1's debug build: **14,978 cells, 8,964 slices (87%), 0 violations, 0.020 ns (V)**. The rest plan's line "nothing that large has been placed" is out of date for size. It is still true for timing.
- The overrun row is the real warning. It is about 80% of the chip's cells, and no build of ours has met timing there. The room list in the rest plan's section 4 returns about 610-950 cells (I).
- **Improvement:** do section 4's item 2 (HDMI sample store and error codes, 300-400 cells, I) as a planned step after R3, not as an emergency at the end. No program can see it, and it needs one listening check.

### 1.3 Timing headroom

- Worst release slack so far: 0.608 ns (C6, V), 0.734 ns (R1, V). Debug: 0.750, then 0.020 (V). The last two misses, C6 and R1, were **in the same place: the SDRAM port and controller at 112.9 MHz.** F10's 4x read path starts there too.
- F-165 and F-180 fix causes, not placements. That is the right method. The rule that comes from them should be a design rule for R2 and R3: **no new condition may stand in front of the pins, the go, or the job's address. Each becomes a register one clock earlier.**
- `clk_mach` is the next limit: 30.1 MHz against 28.2 in the C6 release build (V), about 2.2 ns (C). R2's mixer and R4's overlay in `ts_mem` both add to that clock. Record its worst path in every build, not only the worst path overall.
- **Build early.** Placement and routing took 12 s and 8 s (V, R1 release report). One Gowin build per part is too few when timing is the main risk. Build release after each commit that touches `ts_sdram_port.v` or `ts_sdram.v`. This is not seed hunting: each build is of different, finished source.

### 1.4 Block RAM (46 in the chip)

| After | Release | Debug | Mark |
|---|---|---|---|
| R1 | 39 | 42 | **V** |
| R2 straight after R1 | 44-45 | **47-48: does not fit** | C on the plan's counts |
| RS | 28 | 31 | C |
| R2, with a fourth program block (2.2) | 34 | 37 | I |
| R3 / R4 / R5 | 35 / 36 / 36 | 38 / 39 / 39 | I |
| + second AY 0-1, storage door 1 | 37-38 | 40-41 | I |

About 8 blocks stay free in the release build (I). That is enough for the extras, and not enough for the stock ROM's 12.

### 1.5 Memory bandwidth

At 1x, one job of 12 fast clocks per T-state is given to refresh, tape, display and engine. A line has 224 T-states. The CPU can take away up to 75 of them (C).

| Case, mode 4, worst line | Needed first | Left for the engine |
|---|---|---|
| Today's slot rule, CPU reading SDRAM all the time | 128 display + 11 refresh = 139 of 149 | **10 words a line** (C) |
| With the second slot | 139 of 224 | 85 (C) |
| With the second slot and 16 sprites | 203 of 224 | 21 (C) |
| R3's bursts, with sprites | 32 + 16 + 11 = 59 of 149 at clock 10 | about 90, plus 75 at clock 18 (C) |

The first row becomes common with RS, because stock ROM fetches then come from the SDRAM. This is why the second slot should come before RS.

**A gain the plan does not mention.** A DMA read ends at clock 18 and a DMA write starts at clock 30 (V, `ts_dma_mv.v`, `ts_sdram_port.v`), so with the second slot every DMA T-state at 1x still has one free slot. The DMA then need not give way to the display at all (C). The special rule for display targets (`m4`) and the longer hold (SC8) could go. Try it on `fpga-scld2m-dma` after the slot works: late lines must stay 0. If it fails, keep today's rule.

### 1.6 Test time

A change to one SCLD 2 file runs **93 units, 18,343 s of unit time (V, `run.mjs --why` on `scld2_motion.v`)**. Of that, about 7,400 s are SCLD 2 and engine units. **About 10,900 s, 60%, are others** (gateway doors, speed, DMA, memory slots, board).

Those benches do not contain the SCLD 2: `machine_build.mjs` adds its files only with `scld2: true` (V). They run because `BOARD_HDL`, and every group built on it, names the whole folder `fpga/rtl/scld2`. The reason given is `ts_top`, which only the lint unit `fpga-board-top` needs.

| # | Change | Effect | Risk to coverage |
|---|---|---|---|
| T1 | Take `fpga/rtl/scld2` and `fpga/ucasm.mjs` out of `BOARD_HDL`; add them to `fpga-board-top` and to any unit whose own build list has them | up to about 10,900 s less for a change inside the SCLD 2 (C) | none if the lists come from the builds: let each bench build write out its file list, and check the runner against it |
| T2 | The same for `scenarios-scld2.mjs`, which sits in `fpga/sim/trace` and so runs the stock, gateway and speed units (V) | similar, for a change to SCLD 2 scenarios only | `js-trace.mjs` imports it: check that the stock traces' hashes do not change |
| T3 | Shorten `fpga-scld2r1-flash` (1,512 s, the longest unit, V). Let the bench preset the frame counter just before a flash change | large (I) | keep one natural change of phase |
| T4 | Run each planted fault as its own unit, beside the clean run | same work, less waiting: long units now run their parts one after another | none |
| T5 | Test sprites and camera cases on the small display bench, and keep 2-3 whole-machine scenarios | keeps R2 from adding another hour | the machine bench must still cover each joint |
| T6 | Rerun a gateway, speed or DMA plant unit only when its test, bench or planted file changes; run all plants at RE | about 3,000 s a run (I) | small; an owner or orchestrator choice, since it changes the rule |

A change to `ts_sdram_port.v` still has to run nearly everything, and should. For those, action 4 matters most: find a timing miss in minutes, before the hour. Do not raise `--jobs`: memory is capped after an earlier crash.

### 1.7 What the debug build should carry

Agree with `R1_TIMING_DECISION.md` section 7. From R2 on, the board-test build is `--lean-report`:
- **Keep:** screen dump, CRC, PC, FRAMES, clock check, PC keys, serial ROM route, and **LATE** and **GAP**.
- **Add, a few cells each:** a flag "a sprite line was not finished in time" (R2). Without it a missing sprite on the board has no visible cause.
- **Leave out:** running rates, peak and HDMI totals, and developer frames on pin 71.

Not covered on the board yet: R1 itself, F-166's speed gain, a DMA in an SCLD 2 mode, and the release build. Do these in one board session after F-180 passes and before RS changes how the machine starts.

## 2. The plans for R2 and R3

### 2.1 Do first

1. **Second slot (F-173) as its own step, before RS.** It is one condition in `slot_m`. It helps RS, and its timing effect is then seen alone.
2. **RS.**
3. **One board session** (1.7), if the owner is there; otherwise it does not block.

### 2.2 R2, sprites

The method is right: a serial scan, one composer and a line buffer in block RAM. Its times add up in modes 1-4, about 1,150 of 1,792 clocks (C). The touch rules match `touchPass` in the lab (V, read). Changes:

| # | Change | Why |
|---|---|---|
| S1 | **Add a clearing sweep.** A mode write and a reset must clear both record copies, the touches, `$64` and the `$60` index | the lab does it at once (V, `clearSprites`); block RAM needs 256 clocks. Hold `$61` and the latch's copy meanwhile, and add it to SC12. The plan names only the copy |
| S2 | **Clear the line buffer whenever the picture area is shown,** whether sprites are on or not. After a mode write, drop what the composer still holds and do not show its line | a line composed but never shown leaves pixels behind, which appear later as stray dots. Add a test: sprites off, mode change and flip in the middle of a frame, then on again |
| S3 | **Say that sprites count in `slot_want`,** or prove they need not (1.5) | the plan says the rule is kept but does not place the new user. A DMA could starve the sprites |
| S4 | **Give the program store its fourth block now:** 2,048 words | 131 words are free (V). `$84` needs 70-90 (I), and R4's command 9 and all extras need more |
| S5 | **Widen the command number from 4 to 5 bits** | `$84` takes entry 15 and R4 takes 9. Only 0, the stop, is left (V). It is cheap now and awkward later |
| S6 | **Design the scan for two picture lines at once,** although R2 uses one | R3 needs it: see B3 |
| S7 | Keep `$84` as the last commit. If it is troublesome, finish R2 without it and report it | it is the only part that touches the engine; the pictures do not need it |
| S8 | Synthesise scanner, fetch and composer alone after commit 3 and compare with 430 cells (170 + 90 + 170, I) before joining | R1's overrun was seen only at the end |

Keep the separate shadow and live blocks. Joining them saves one block but doubles the copy to 512 clocks, on the one line that has the least time.

### 2.3 R3, bursts, modes 5 and 6, DMA to video

| # | Change | Why |
|---|---|---|
| B1 | **Make the burst capture hold several bursts, not one.** | **A data fault as planned (C).** While the CPU is held by the SCLD 2, every clock is a slot (F-166), so bursts can start 15 fast clocks apart. The machine side needs about 16 to read four words, so the next burst can overwrite words not yet read. A RAM16 is 16 deep, so 4 bursts fit in the same 8 RAM16 at no cost: use the upper address bits as a burst number. Test with the CPU held |
| B2 | **Widen the counters.** `flw`, `req_cnt` and `rcv_cnt` are 8 bits and the store address uses 7 (V, `scld2_disp.v`). Mode 6 needs 256 words, and y needs 9 bits | 256 becomes 0 in 8 bits: the line would never be fetched |
| B3 | **Work out the sprite time for modes 5 and 6.** Two picture lines a machine line: copy 256 + two scans 384 + composing 1,024 = **1,664 of 1,792 clocks (93%)** on line 39 (C). With one scan that tests both lines: 1,472 (82%) | the plan gives no figure. 93% leaves nothing for waiting on memory |
| B4 | **Each of the two picture lines wraps on its own.** With the camera at 367, lines 2s and 2s + 1 are not neighbours | the fetch address must be worked out twice |
| B5 | Bursts start only at the clock-10 slot, or in a free slot during the SCLD 2 wait, never at clock 18. The slot's kind is a register beside `s_pend` | at clock 18 a burst would run into a CPU write at 30 |
| B6 | Job length and column step are registers loaded at the go (F-180) | keeps them out of the critical paths |
| B7 | **Split: R3a** = commits 1 and 2. Build, then measure polled and held boxes. **R3b** = doubler and modes 5 and 6 | R3a alone helps every mode and carries the timing risk |
| B8 | DMA to video: the lab starts the copy when its engine is free *by its own pace*; the chip waits for real work to end. Write the difference down (as SC4) | otherwise a test will compare tick for tick and fail |

If R3a misses timing, mode 5 (16 colours) without sprites needs 128 + 11 = 139 slots a line (C), which single reads can give. Mode 6 cannot be done that way. That is a fallback worth keeping.

### 2.4 Reviews

Keep two reviews, but put the first **after R3a** instead of after R2. The memory port is then complete, and that is where the faults have been.

## 3. The additional items

Source: `docs/STUDY_RAY_AND_FILL.md` (2026-12-17) and LeapNext's note. The study priced each item as separate hardware. Since then the engine became a microcoded machine (F-80), so its cell figures are too high for anything the engine can do as a program. All figures here are I unless marked. None has been synthesised.

| Item | Cells: study / now | Block RAM | Program words | Lab first? | Recommendation |
|---|---|---|---|---|---|
| 3.1 `FILL` | 600-1,000 / **30-100** | 0 (study: 2) | 120-180 | yes | **Yes,** after RE |
| 3.2 Scaled column (textures) | 600-1,000 / **60-150** | 0 (study: 3) | 50-80 | yes | **Yes,** after RE |
| 3.3 Command queue | 150-250 / 120-220 | 1 | 0 | yes | With 3.2, if the lab shows a gain |
| 3.4 Flip pending bit | 10 / about 2 | 0 | 0 | yes | **Yes,** any time |
| 3.5 Copper (colours by line) | 200-400 / 120-220 | 1 (study: 2) | 0 | yes | Good fourth |
| 3.6 Ray step | 1,000-1,500 / 60-120 as a program | 0-1 | 100-200 | yes, exactness first | Later |
| 3.7 Multiply, divide | 250-350 / 40-80, multiply only | 0 | 0 | yes | Low |
| 3.8 SCLD 2 at 2x | not studied | 0 | 0 | the lab has it | **Study after R3a** |

**Fit beside the whole plan (I):** 3.1, 3.2, 3.4 and 3.5 add about 210-470 cells and 1 block; with the queue about 330-690 and 2. On the 14,830 of 1.2 that gives about 15,040-15,520 cells and at most 40 blocks. Block RAM has room. **Cells are above anything we have placed (14,978, V), so this is not a fit claim.** With the HDMI trim (300-400) it comes back to about the size already placed. Program words: 1,405 now (V) + `$84` + command 9 + 3.1 + 3.2 = about 1,700-1,800 of 2,048.

### 3.1 `FILL` (flood fill)
- **Gives:** `FILL` in one command. LeapNext can drop its four scratch banks and its 384-byte table.
- **How:** a scanline fill as engine program. The colour test exists already (`KEYHIT`, V), and so do run fills and masks (V). **The list of runs can live in video memory,** in the kept banks 56-63, through the engine's normal memory port, so it needs no block RAM.
- **Bandwidth and time:** engine slots only. A whole 256 x 192 picture takes about 2-3 frames (I). The study's 7 ms assumed several pixels tested at once.
- **Correction to the study: the hardware's stop does not end work in progress.** Command 0 only clears the pace (V, `scld2_pace.v`). `FILL` needs a "stop asked" flag that its loop tests: one flop and the free condition 30 (V). `BREAK` depends on it.
- **Open:** cell records (does a fill change a cell's ink?), windows, a full run list, and which modes.

### 3.2 Scaled column
- **Gives:** textured walls, scaled sprites with a see-through colour, zooms and big text. The study counts 60,000-72,000 T of CPU time for one picture of walls.
- **How:** one engine command. For each row: add the step, read the texture byte, write 1, 2 or 4 pixels with byte masks. The masks and the see-through test exist (V). New: spreading one byte over a word, a shade offset, and one address function (function 7 is free, V).
- **Bandwidth:** 64 columns of 192 rows, 4 pixels wide, are 12,288 writes and 2,000-12,000 texture reads (C). That is about a quarter to a half of a frame's 58,688 slots. The study's 8-column buffer is not needed: our controller opens a row for every job anyway (V), so writing down a column costs nothing extra.
- **Textures:** in mode 2 each picture uses 48K of its 192K (C), so textures fit in the unused part. No new bank is needed.

### 3.3 Command queue
A 256-entry list of register writes. It pays only if the CPU has other work while the engine draws, as a ray caster does. Questions and reads must wait for it to empty, which makes it the item most likely to cause subtle order faults. **Measure it in the lab with 3.2 before deciding.**

### 3.4 Flip pending bit
`$46` reads back which picture was asked for. One more bit would say "not shown yet"; the flop exists (`dirty`, V). It replaces counting frames through `$65`. The study's other point stands: `$46` and `$47` already remove the 39,000 T back-buffer copy, with no new hardware.

### 3.5 Copper
A table of palette changes by picture line: sky and floor shading, and more colours in 16-colour modes, at no CPU cost. NextNano's copper is 47 LUT + ALU cells and 2 block RAM (V); ours also needs a share of the palette's write port. The palette is read on the monitor side, a line later than the machine draws (V), so changes must be timed to the monitor's line. A line interrupt is a small addition, but must be off unless asked for: the stock ROM counts frames by interrupt.

### 3.6 Ray step
As separate hardware it is not worth 1,000 cells or more. As an engine program with one hard multiplier (the chip has 48, V) it may be cheap. The map would be read from video memory. First show in the lab that whole-number arithmetic gives exactly the reference pictures. Do it after 3.2 proves useful, if at all.

### 3.7 Multiply and divide
A 16 x 16 multiply through the register pair costs the CPU about 150 T in `OUT` and `IN` alone (I), so the gain over software is modest.

### 3.8 SCLD 2 modes at 2x (not in the study)
- **Why it matters:** the study's first advice is "run the ray engine at 4x". **On the board that is not possible in a picture mode:** every SCLD 2 mode runs at 1x (SC2, V).
- **Room (C):** a line is 7,168 fast clocks. After R3a, mode 4 with sprites and refresh needs about 850. A CPU at 2x reading as fast as it can needs about 1,800. A 15-clock burst fits in the 36 clocks between two such reads. At 4x only 12 are left, so 4x would need the CPU to wait.
- **Unknown:** the slot rule at 2x, its timing, and CPU writes. Paper study only, after R3a.

### Not worth doing now
Scaled sprites in the sprite unit (3.2 does it), and separate hardware for rays. Tile maps and layers are only named as possible uses of free registers. NextNano's tilemap is 220 cells (V), but it reads its map from block RAM. If a game needs tiles, the engine's box copy already draws them.

### Order
1. **In the lab, while R2-R5 are built:** 3.4, 3.1, 3.2, each with a demo that explains itself and a speed test, charged with the engine's *measured* rate. The queue only if 3.2 shows a gain.
2. Try them on a Pi 400.
3. After RE, with real cell and timing figures: 3.4, then 3.1, then 3.2, one build each. Then 3.5.

## 4. What I could not settle

- Whether F-180 passes: its builds had not been made.
- Every figure marked I. R1's estimate was too low by 79%, so read them with that in mind.
- Whether 14,000 cells or more meet timing. Only R2's and R3a's builds will show the trend.
- The DMA gain in 1.5 and the capture fault in B1 are worked out from the source, not simulated.
- How long an impacted run takes after T1-T5. Unit times were taken with several tests running at once.

## 5. Fable review: the case, held ready

**Not asked for now.** F-180 removes a known cause, the release build passes even before it, and R2's effect on the port is one condition.

**Ask for it if** the release build is under 0.3 ns or has a hold violation (a) with F-180 in, or (b) after the second slot, R2 or R3a, when the bad path is in `ts_sdram_port.v` or `ts_sdram.v`.

**The case would be:** another failure in the same place, after F-165 and F-180, means the structure is at its limit, not one path. More single changes would cost a day each and give no promise for a chip 85-90% full. **The questions:** which jobs can start a clock later without a 2068 program seeing it; whether the choice of the next job can be made a whole clock before it is needed at 1x; whether 4x should have its own small path into the controller; and whether the plan's order or contents should change. **To read:** this file, F-165, F-180, `fpga/F10_FABLE_REVIEW.md` and the failing build's report.
