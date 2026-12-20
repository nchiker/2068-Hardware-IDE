# Engine 2 end review, after M3 (M3a and M3b) (fresh Opus, 2026-12-20)

Reviewed: commits dad3500 (M3a), a791923, df7decb, b3ff31a, dd80244, 2f69c42 (M3b parts 1 to 5) and c1288c7 (the M3b Gowin build and docs), against `fpga/ENGINE2_BRIEF.md` (F-86, F-87), `fpga/ENGINE2_MID_REVIEW.md`, F-66, F-79, F-80, F-86, F-87 and the traps of the earlier engine reviews. Read: `scld2_mc.uc` (all 940 words), `scld2_mc_seq.v`, `scld2_mc_rom.v`, the M3b edits of `scld2_mc_data.v`, `tests/fpga-engine.mjs` (`unit2`, `plant2`, `ucasm`), `engine-seq.mjs` (pass rule, tight shapes, plants), `engine_bench.cpp` (what is compared when a command is late), `core/scld2.js` (lines and points 703-757, letters 655-700, copy 874-879, command 3 883-897, questions 953-968, grab 586-593), the M3a/M3b sections of `fpga/figures/budget-by-module.md` and `fpga/figures/engine2-core.md`, and LeapNext's sources (read only, `~/Projects/LeapNext` at e72258b).

Marks: **V** measured, **C** arithmetic on V or on documented facts, **I** estimate, **U** unknown.

**Decision made here: F-88** (the first-request target, the LOOK scan, and the two known differences it leaves: section "Question 3").

**Verdict.** What M3 built is right: the hardware matches `core/scld2.js` for every command it does (1, 2, 4, 5, 7, 8, all six modes, covered cells), the tests can fail, and E2_core 1,139 (1,144 scaled) is an honest figure **for that hardware**. But it is not the figure of the engine LeapNext needs. **LeapNext does not boot to its editor without command 10 (every letter it prints), and its 64-column cursor asks question `$81`.** The complete engine adds hardware (I: 300 to 530 cells) and words (I: 240 to 480) that the present core and ROM do not have. So the reading "under the 1,500 threshold" was correct for the incomplete core and is **probably not** correct for the complete one (I: about 1,450 to 1,720, middle about 1,560). Blocker B1 (the reading) is corrected here in the docs; nothing in the RTL or the program needs fixing.

## What holds (checked, no change)
- **M3a against F-87.** `scld2_mc_seq`: 10-bit PC and 2-deep stack; JMP and CALL to K[9:0]; BT/BF to {pc[9], K[8:0]}; JMPD to {K[9:4], cmd}; RET pops; DONE to 1,023; reset and `~valid` hold IDLE; the stack moves only on `~stall & ~go`. The dispatch table (words 16 to 31) has DONE for 0, 3, 6 and 9 to 15. The ROM is the `ts_bootrom` form, 1,024 x 36, and the module alone gave exactly 2 block RAMs (V, budget file). The assembler's new refusals (PAGE, MOVC-JMP, COND0, DONE-ACT, SIZE) each have a test case, and the page-1 golden vectors check out by hand (`BT Z, P1` at 600 to 700: K = 700 - 512 = 188 = $BC; seq 2 << 33 = $4_0000_0000: `4000000BC`).
- **No hardware added in M3b (V).** The only RTL edits are the bench-only `PLANT_NIBBLE` and `PLANT_TALLY` ifdefs in `scld2_mc_data`, off in the build. Gowin cannot see block RAM contents, so the M3b build equals M3a's to the cell. That proves "no hardware added", not that the program is small (the note says so).
- **The program against JS (read line by line):**
  - Lines: the area (p12 | p13 << 8 unsigned; a high byte of 128 or more sign-extends and is skipped, which equals "not under the height"). `sum = long >> 1` as (2·long) SHR2. Axis steps and the wrap. The first point is not drawn, the last is. Stock's rule: x tested before y, an x stop keeps the previous point, a y stop takes the new one, STOPPED. Answers only under stock's rule (JS 752). Length 0 answers the start point.
  - Points: the box test, the covered test (COVQ; the record base's +4,096 for picture 1 falls off the 12-bit `c_addr`, correct for a map of screen positions), the one-entry cache with write-back on a miss and at the end.
  - The 16-colour whole/pixel test: (X | TX | LX) & 1 with the box left added. The left is a multiple of 8, so the parity equals JS's `(x + x0) | (tx + x0) | (x1 - x0)`.
  - Scroll: `by = min(p13, H >> 3) << 3`, the copy always runs (also for 0), then the bottom fill. The cursor rule `w5 >= p13` (JS 913). Records unconditional (the box is always aligned).
  - The pre-scans (`fvr`, `cov2`/`cvr`) test only clipped, non-negative values before every `>>3` (mid review B1's rule holds).
- **The tests can fail, and the reference is never the side under test.** Expected states come only from `core/scld2.js` (`engine-ref.mjs`). All 18 plants are found at their named command and item, and their sequences pass on the clean RTL (V, rerun here because the MERGE sequence changed after the last logged run: `plant2` and the old engine's `plant` both find MERGE at `tally cmd=0 item=0`).
- **More seeds than the unit runs (V, here):** seeds 21 and 22 (models A, B, C on 21, model B on 22) give no difference on 1,023 and 1,004 commands, and the pass rule holds (92 applicable, 0 late).
- **What "late" hides (read in `engine_bench.cpp`).** When R > P, the bench still compares everything drawn at run's fall: picture rows, the rest of video memory, records, window bytes, and the tally exactly. It also compares every register read except the busy bit. A late command may only hold longer and read busy where JS does not, never the reverse. Only the end of busy against P goes unchecked. So "late is allowed" excuses **timing only**, never a picture or a count.
- **The late split, read against the old engine on the same seed (V, both units here):**

  | Kind | Old engine late | Engine 2 late |
  |---|---|---|
  | 1 | 18 | 28 |
  | 2 | 92 | 105 |
  | 4 | 131 | 138 |
  | 5 | 217 | 182 |

  - About half of each are empty boxes (P = 0, so any R > 1 is late).
  - Most of the rest are covered cells (D2) or P under 256 (D3/D8).
  - Lines and points are all late (D7, as the brief predicted).
  - So the bench compares as much as it did for the old engine. Speed is checked only by the pass rule (about 10% of commands: big, uncovered fills, copies and scrolls) and the tight shapes. **The owner should read "no difference" as "same picture, records, tally and register values", not "same speed".**

## Blockers
**B1. The size reading is the incomplete core's, and the docs let it read as the engine's (fixed here in the docs).**
- `docs/FPGA_OVERVIEW.md` (M3b row) says "under the 1,500 threshold". The budget file's item (1) still carries "0 to 430" for the rest of the engine, whose low end (0) assumed the later commands need no hardware. The mid review's I3 showed they do. The builder labelled the figure "incomplete", which is right, but gave no corrected range.
- **LeapNext needs the missing commands to boot** (V, read in its sources):
  - command 10 writes every letter (`bank4-text.asm:829`);
  - the 64-column cursor (`B4_INVERT_W`/`B4_CELLDEF_W`, mode 4 is the boot mode) asks `$81` (`bank4-text.asm:1835`);
  - `POINT`/`PIXEL()` and narrow-mode colouring ask `$80`/`$81` (`:894`, `:932`, `:453`);
  - `GRAB` is command 11 (`ln_motion.inc:274`).
  - Commands 3 and 6 and `$82` appear nowhere in LeapNext; Classic+\* needs them (`SCLD2_FIT.md` 1.2).
- **Corrected here:**
  - the reading with ranges (question 1 below);
  - a paragraph in the budget file's M3b section (the numbers' home, F-66);
  - the overview row and the handoff point to it.

## Important
**I1. The pass rule fails on seeds the unit does not run: 3 of 868 applicable (the builder's seven extra seed pairs, V by its report).**
- All 3 have LOOK on and no covered cell in the box, and are 2 to 60 clocks over P. The unit's seeds (1, 2) and seeds 21, 22 here have 0.
- The cause is the LOOK pre-scan before the first request (3 clocks a cell), on commands just over P = 256.
- **Decided (F-88):** accepted as known difference **D9** and reported, not hidden. The unit keeps its two seeds.

**I2. The first request now waits 300 to 9,600 clocks for LOOK commands, against the brief's 64.** Decided in F-88 (question 3).

**I3. The 16-colour pixel path with a covered cell in the rectangles is about 2.8 times the paced rate.**
- **Cost (C from the µIs of `pxl`):**
  - about 16 to 17 clocks a drawn pixel, against a paced 6.05;
  - 7 clocks for a skipped pixel whose source cell is covered, 14 when only its destination cell is, where JS charges 0;
  - one command waited 65,688 clocks before its first memory request (V, seed 1, kind 5, mode 3): a long covered stretch at its start.
- **Recorded as D10 (F-88).** It goes with D7 under the owner's question 4a (does the simulator follow?).
- **Remedy:** cut the pixel path at cell edges like the whole path, about 40 to 60 words (I), program only. Deferred, because words are now the scarce resource.

**I4. The program has 84 words left. The later commands need about 240 to 480 (I), LeapNext's set alone 155 to 325 (I).** Question 4: the recommendation is a 1,536-word ROM (3 block RAMs) at the later step.

**I5. The end of M3 is not done: the old engine's four modules, the `ENGINE2` ifdefs and the unit renaming.**
- The brief (7, 8) puts these at the end of M3. The handoff says they were not asked of M3b. They need `tests/run.mjs`, which carries the F8 builder's uncommitted edits, so they are not done here.
- **They must be done before the engine counts as the core** (question 5). `m0_build.mjs` still lists the old modules; it is history and can keep its own copy or be retired with them.

**I6. Covered scrolls were counted as "other" in the unit's late split (fixed here).**
- `classify()` tagged covered cells for fills and copies but not for scrolls, so the builder's "kind 2: other 54, not looked into" was mostly covered scrolls.
- **Fixed:** `classify()` now tags `covered-scroll`. The split for seed 1 is now covered 44, other 10 (V). The other 10 are narrow windows (fewer than 8 words a row), which the pass rule leaves out, so they are not pass-rule misses: 0 late of 101.

## Minor
- **M1. `tightShapes()`'s comment promised a variant with the destination shifted 2 bytes, which the code does not make (comment fixed).** Both shapes are word-aligned. A shifted variant would test the funnel's look-ahead word at the tight edge. Its P and margin are U. Add it with the later step's tests, not here, because it might need a set-up change.
- **M2. The MERGE plant's sequence changed (F-72 says the plant sequences stay).**
  - Justified: after the pre-scan, the old sequence's covered cell (7, 5) lay outside the copy's rectangle, so the merge code was never reached.
  - The old engine still finds it at the same item (V here).
  - Only the descending scan's merge is planted. The ascending one is covered by the random copies (`covered-copy` 122 on the unit's seeds).
- **M3. Stale lines in `engine2-core.md` (fixed):**
  - the block RAM paragraph said "39 to 46 of 46 with this block" (2 blocks since M3a: 40 to 47);
  - "Three forms" said "commands 1, 4, 5, 256 colours";
  - the size reading stopped at M2.
- **M4. Lines' first request reaches 10,317 clocks (V, kind 7 mode 4).** A long clipped run is stepped before the first drawn point. This is D1 as before, worse by D7's per-step cost.

## Question 1: is E2_core 1,139 (1,144 scaled) honest, and what does the complete engine come to?
**Honest for what it is:** the measured core of commands 1, 2, 4, 5, 7, 8 (V). It contains the ROM's 2 blocks and `scld2_pace`, and leaves out the front (673, measured apart), the record RAM, the covered map and its recompute (part K), the SDRAM port and the register pair. All of these are other rows of the fit study, as before.

**What the later commands add (I, by part, from the mid review's I3 list and JS 586-593, 655-700, 874-897, 953-968):**

| Part | Hardware it needs | Cells (I) | Words (I) | LeapNext? |
|---|---|---|---|---|
| Command 10, letter | pattern register and expander (8 bits to a word of ink/paper per pixel, 16 or 256 colours), the letter's paper register, a whole-word write (F(mask) of a full word is 2 slots, which equals JS's `countGfx`, so the tally works); OVER: a word compare against the cell's old paper and a 3-way pixel choice; KEEP from the record as two conditions (codes 27 to 31 are free) | 100 to 190 | 60 to 150 (8 rows unrolled or a row routine called 8 times; 16/256 and OVER variants) | **yes, to boot** |
| Questions `$80`, `$81` | answers from 5 bytes to 11 in the front with byte writes from the engine; the cell pattern from the same word compare as OVER; the pixel value into the answers | 105 to 150 | 55 to 105 | **yes (`$81` for the 64-column cursor)** |
| Command 11, grab | the shape bank in the engine's address reach; 16-colour pixels unpacked to bytes on the funnel; outside pixels written 0 (64 whole words: the tally of 128 follows) | 40 to 80 | 40 to 70 | yes (`GRAB`) |
| Command 3 | "refused" and "full" status bits into the front's `$52` (an act and 2 flops) | 10 to 20 | 40 to 70 | no |
| Command 6, keyed copy | an 8-bit source pixel, a full-byte pixel write in 256 colours, a key compare (an 8-bit register and a condition) | 25 to 45 | 30 to 60 | no |
| Question `$82` | constants already in the ALU's CONST set, through the byte answers above | 0 to 10 | 12 to 25 | no |
| Decode and B-source growth for the new acts | | 15 to 30 | | |
| **All** | | **300 to 530** (middle about 410) | **240 to 480** (middle about 350) | |
| **LeapNext's set** (10, 11, `$80`, `$81`, decode) | | **260 to 450** | **155 to 325** | |

Calibration: the mid review projected the present engine at 700 to 1,000 words, and M3b came to 940, near the top (C). These figures are therefore taken at the same 1.0 to 2.0 times a sketch.

**The complete engine (C on V and I):**
- **E2_core:** 1,144 + (300 to 530) + the third ROM block's sequencer and output choice (10 to 45, I) = **about 1,450 to 1,720 PnR-scaled, middle about 1,560.**
  - LeapNext's set only: about 1,410 to 1,640.
  - **On F-67's thresholds (1,500 / 2,200), the complete engine most likely sits "between"** (the five items of `ENGINE_BRIEF.md` 9). It is far under 2,200 in every case.
- **Item (1), the whole-machine release middle:** 12,783 + E2_core complete + the touch questions `$83`/`$84` (50 to 100, sprite logic: they were inside the old "0 to 430" and are not engine) = **about 14,290 to 14,600, middle about 14,440** (C on I).
  - The reading before this review was 13,927 to 14,357.
  - That is **at NextNano's level (14,400), over it at the middle**, and 1,290 to 1,600 over our packing estimate (13,000, I).
  - The developer build is 1,300 more (I).
- **Block RAM:** with the third ROM block, 41 to 48 of 46, worst 51 (I). The known reserve is the stock display RAM's 8 blocks (not designed).

## Question 2: does the hardware match JS, and is the pass rule honest?
- **It matches** for everything M3b built (section "What holds"):
  - the 16-colour merge (NIBBLE and TALLY plants found);
  - covered cells (COVER; `covered-clip` 99 and `covered-copy` 122 on the unit's seeds);
  - the pixel path (`copy-pixel` 69);
  - lines, with stock's stop rule both ways (`line-stop-x` 56, `line-stop-y` 21; LINE and STOCK plants);
  - points and the cache (CACHE plant);
  - scroll (`scroll-rows>=cells` 116) and the cursor (CURSOR plant).
- **The pass rule is honest as far as it goes.** 0 late on the unit's seeds and on 21 and 22 (V). The 3 misses of 868 on other seeds are reported in the handoff and the note, and are now D9 (F-88).
- **The late split** compares everything but timing (above). It does not hide a wrong picture or count.
- **Its weakness:** timing is checked on about one command in ten. That is the brief's design, and the owner should know it.

## Question 3: the LOOK pre-scan and the first-request target (decided: F-88)
- **Which matters: the pass rule, not the 64.**
  - The 64-clock target was a proxy for the tight 256-colour copy (brief 5.3), and it had already been missed at M3a by the box fill (68 to 84) and the copy (100 to 118), with the pass rule holding.
  - A program sees R against P: busy lasting longer than the simulator says. It never sees the first request.
  - The scan costs 3 clocks a cell of the command's own box (6 for a copy or scroll: both rectangles). The work it guards costs at least 32 clocks a cell at the stock pace (a 16-colour fill cell is 16 slots).
  - So for any command big enough to matter, the scan is under a tenth of P (C), and it replaced per-cell loops at 1.5 to 2 times the stock pace (V, the builder's before and after).
- **Cheaper ways (not built; design questions for the later step):**
  - (a) A sticky COV: COVQ ORs into HIT and counts down, giving 1 clock a cell (about 5 to 10 cells, I).
  - (b) Part K's recompute keeps the covered cells' bounding rows and columns: a constant-time box test (about 30 to 60 cells in part K plus one B source, I).
  - (c) Program only: scan the union of a scroll's two rectangles (one box instead of two). About 10 to 15 words, roughly halving a scroll's scan. Not worth words now.
- **F-88 records:**
  - the 64 becomes a reported figure, not a target;
  - the scan stays as built;
  - D9 (pass-rule misses with LOOK on and no covered cell in the box) and D10 (the pixel path through covered cells, I3) are known differences beside D7, all under the owner's question 4a;
  - (a) or (b) is the remedy if the owner wants D9 gone.
- **What a program would notice (D10):** in a 16-colour mode with any window open, an odd-aligned copy across covered cells runs at up to about 2.8 times the simulator's busy time.
  - Example (C on I): a 256 x 192 odd copy in mode 3 takes about 30 ms against the simulator's 10.5 ms, about 2 frames against under 1. It is visible only if a program does such copies every frame or times them.
  - The picture is the same.

## Question 4: program words past 768: what next?
- 940 used, 84 free (V). The later commands need 240 to 480 (I), and LeapNext's set alone needs 155 to 325 (I), so even LeapNext's set does not fit.
- **Slimming without touching the tight paths** wins about 40 to 80 words (I):
  - fold `fvr` into `cvr` (about 20; needs a register reshuffle, since `fill` keeps PB in r2);
  - fold the four LOOK fill loops (about 20; costs clocks only on covered rows);
  - small set-up sharing between lines and points.
  - Not enough.
- **Z80 routines through the front** (the questions computed from video memory through `$48`) change what a program sees and so `core/`. That is an owner question, and a poor one: LeapNext asks `$81` at every cursor blink in 64 columns.
- **Recommended: the ROM goes to 1,536 words (3 block RAMs) in the later commands' step.**
  - The format already reaches it (F-87): cond[0] is address bit 10.
  - Write it as a 1,024 array plus a 512 array chosen by a registered bit. An inferred 1,536-deep array may round up to 4 blocks, as `ts_rom24k` did.
  - Cost: 1 block RAM and about 10 to 45 cells (I).
  - Whole-machine block RAM: 41 to 48 of 46, worst 51 (I). That is over at the top, against the display RAM's 8-block reserve.
- **This is the owner's machine budget, not the reviewer's: recommended, not decided.**

## Question 5: before this engine counts as the SCLD 2 core in a machine
1. **The later commands, at least LeapNext's set** (10, `$81`, `$80`, 11), built with their hardware designed by a brief and reviewed (the table above), the ROM size decided, and benched against JS with plants. Then a Gowin figure of the **complete** engine (V) replaces this review's I.
2. **The end-of-M3 cleanup (I5):** old modules deleted, ifdefs gone, units renamed.
3. **The connected build:** the front, the engine, the record RAM (6 to 9 blocks, display port, mode-write clear), the covered map and its recompute (part K), the SDRAM port and arbiter (F12) and the register pair (F8), inside the machine build. Measure it there:
   - (V) the machine's PnR cells with and without SCLD 2, never as an island (M0's rule: an island bounds nothing);
   - slices per cell;
   - 28.224 MHz with 0.3 ns spare;
   - block RAM against 46.
4. **Pace against the real memory.** Model A is zero-wait. The bench needs a model of F12's port (its latency and the display's share) before anyone says "at stock pace": under model C every hand command is already late (V, M2).
5. **The owner's answers:**
   - 4a: does the simulator follow D7, D9 and D10, or does the hardware get the remedies?
   - the ROM's third block;
   - and, if the complete engine and item (1) land as estimated, the board question that F-67's "between" band and item (1) at 14,400 raise.

**Next steps, in order:** the cleanup (I5) once `tests/run.mjs` is free; a brief for "Engine 2 M4: LeapNext's commands" (10, `$81`, `$80`, 11; the 1,536-word ROM; the hardware rows above; plants for each; the shifted tight shape of M1); its build gives the complete engine's V figure; then 3 and 6 and `$82` for Classic+\*; then the connected build.

## Changed by this review
- `fpga/sim/scld2/engine-seq.mjs`: `classify()` tags `covered-scroll` (I6); the `tightShapes()` comment (M1). The generator's output is unchanged: `ref` passes, and the expected files are the same since only tags and a comment changed.
- `fpga/DECISIONS.md` F-88; `fpga/ENGINE2_BRIEF.md` (header, 5.3, 12; marked F-88).
- `fpga/figures/budget-by-module.md` (M3b section: the end review's reading); `fpga/figures/engine2-core.md` (M3: stale lines, kind 2's split, link).
- `docs/FPGA_OVERVIEW.md` (M3b row's reading), `docs/HANDOFF_FPGA.md` (one entry).
- **Tests (V, once, under the heavy lock, run directly):**
  - `ref`, `ucasm`, `plant` (old engine, for the MERGE sequence), `unit2`, `plant2`, `unit` (old engine, for `classify`);
  - `unit2` with seeds 21 and 22.
  - All pass.
- **No Gowin build** (no RTL changed).
