# SCLD 2 fit study: does the machine LeapNext and Classic+\* need fit the Tang Nano 20K? (Task S, 2026-12-20; corrected by an audit the same day)

Opus, docs only (runbook `docs/RUNBOOK_FPGA_ADVANCED.md`, task S). No HDL, no simulator change, no board use; LeapNext was read, not built or run.
**Corrected 2026-12-20 by a second Opus audit** after the owner challenged the first verdict ("our project is smaller than NextNano, so something is wrong with your numbers"). The first version said the whole machine does not fit (about 16,200 cells). That verdict was not supported. What changed and why: section 11.
**Marks on every figure:** **V** measured (a Gowin report or a file read here, with its source); **C** cited from a document or a maker's page, or arithmetic on V/C figures (the sum is shown); **I** inferred, an estimate; **U** unknown.
Cells are Gowin logic cells: LUT4 + ALU + 6 x RAM16, as in `fpga/figures/nextnano.md`.

## 0. Verdict

**Whether the whole machine fits the Tang Nano 20K is unknown (U). At the middle estimate it sits at the ceiling, not over it.** The whole machine is the owner's end result: three ROMs, Classic+\* in modes 1-6 with its demos, LeapNext with its tests, storage `c:`, and tapes for Classic.
- With the serial report kept (the developer build): about **14,600 cells at the middle (12,200 to 18,400)** (I).
- Without the serial report (a release build; NextNano carries none): about **13,300 (10,900 to 17,100)** (I).
- The ceiling is about **13,000 to 14,400** (C, section 6). The ranges cross it on both sides.

**Measured since (2026-12-20):** the engine core came in at 4,505 cells PnR-scaled (V/C), over the 2,200 line below, and item (1) of `fpga/ENGINE_BRIEF.md` section 9 gives about 16,800 for a release machine, over both 13,000 and 14,400: `fpga/figures/budget-by-module.md` (section "Engine core alone") and `fpga/figures/engine-core.md`. The row E estimates below stay as the estimates they were.

**LeapNext's set fits at the middle estimate** (I). That is the lean build, F7 to F11, the SCLD 2 parts LeapNext uses and storage `c:`: about **13,000 with the report (11,000 to 16,300), 11,700 without** (I). The margin is 0 to 1,400 cells with the report and 1,300 to 2,700 without. Classic+\* would keep modes 1-6.

**The engine decides it.** Its estimate (1,100 to 2,400 cells) is the widest part, and nothing measured is like it. The display, the sprites and the SDRAM controller are now costed from NextNano's measured modules of the same function (section 2).
- **One cheap measurement settles most of it:** write the engine's core and synthesise it alone in Gowin, with no board. The core is the rectangle mover for commands 1, 2, 4 and 5 (with clip, masks and overlap direction) and the line machine for commands 7 and 8.
- Under about 1,500 cells, the whole machine fits a release build at the middle estimate.
- Over about 2,200 cells, it does not fit, and Classic+\*'s stock link (section 2, H to K) needs the larger board.

**Block RAM is not the limit** (36 to 44 of 46, section 3).

**The SDRAM limit was our slot rule, not the chip** (section 4).
- F-46 gives users other than the CPU one 12-clock job per T-state, at phase 2 only. Mode 6 outgrows that.
- The chip has the room. With today's single-word jobs and a freer rule, the display and the sprites fit at 1x. The bursts planned in B carry the engine as well, up to 4x.
- At 8x the bound is the CPU's 12-clock jobs with no wait, which is our choice. NextNano's CPU waits on a miss.

**Recommendation (owner question 3, reworded): C, measure first.**
- Keep the Tang Nano 20K for F7 to F11 and for SCLD 2 stage A.
- Synthesise the engine core early (one module, no board).
- Decide the board on those figures.
- The Tang Console 60K stays the candidate if the figures come in high. Buying it now is cheap insurance, not a need these numbers show. Note that its SDRAM module may be 16 bits wide, which would halve the bandwidth section 4 counts on.

## 1. Which SCLD 2 parts each ROM needs

### 1.1 LeapNext (read in `~/Projects/LeapNext`, read only; HEAD as of 2026-12-19, step 7 closed)

Its chip register names are in `src/include/ln_text.inc` (V). The commands and questions it writes were found by searching every write to `$52` in `src/` (V).

| SCLD 2 part | To boot to the editor (`tests/leapnext.mjs`: mode 4, status row `2068 LEAP V2.1.2`, typed `pr`) | For its own tests and words | Source (V) |
|---|---|---|---|
| Modes 1-6, display from video memory | mode 4 (64 columns, 256 colours, 512 bytes a line) | all six (`MODE 1-6`; text 64 x 48 in 5-6) | `CR_MODE $41`; PLAN 3.3; our `tests/leapnext.mjs:63` |
| Palette `$42/$43` | yes (reset palette at `MACHINE_RESTORE`) | `PALETTE c,r,g,b` | `CR_PAL`, `CR_PCOL` |
| Register set `$4A`, parameters `$50/$51`, window select `$53`, answers `$56/$57`, busy and wait | yes | yes | `CR_SET` ... `CR_ADAT` |
| Window records `$54/$55` | window 0's colours | the same; user windows (P12.7) are an option, not built | `bank4-text.asm:264`, `bank5-gfx.inc:162` |
| Command 1 clear, 2 scroll, 4 box, 5 copy, 10 letter | yes: text, `CLS`, scroll by copy (P4.7) | yes | `bank4-text.asm:339, 375, 519, 741, 829` |
| Commands 7 line, 8 point | no | `PLOT`, `LINE`, `FRAME` | `bank4-text.asm:1038`, `ln_px.inc:148` |
| Command 11 (shape grab) | no | `GRAB` | `ln_motion.inc:274` |
| Questions `$80` point, `$81` cell | `$81` is used by the editor's cell reads (I: not traced which keystroke) | `POINT`, `PIXEL()`, `FILL`, `INVERT`, `BLOCK`/`CPLOT` in narrow modes | `bank4-text.asm:453, 894, 932, 1835` |
| Questions `$83` touches, `$84` overlap | no | `TOUCH()`, `HIT()` | `ln_motion.inc:128, 285` |
| Cell records, `FLASH` by the display | yes (every letter writes records) | `FLASH`, `BRIGHT`; `$5B/$5C` for picture files (P8.2) | `ln_pic.inc:11-12` |
| Two pictures `$46/$47`, line-39 latch, "with flip" | no | `PICTURE`, `FLIP` (P7.1) | `CR_SHOWN`, `CR_DRAWN`, `CR_MOTCTL` |
| View offset `$68-$6B` | no | `CAMERA` | `CR_CAMXL` ... |
| Sprites `$60/$61/$63/$64`, 16 a line, touch pass | no | `SPRITE`, `MOVE`, `SHOW`, `HIDE`, `TOUCH()`, `HIT()` (P7.2) | `CR_SPRSEL` ... |
| Frame counter `$65`, line `$66/$67` | `$65` (frame timing; I for its exact use at boot) | the `FLIP` wait | `CR_FRAME`, `CR_LINELO` |
| Video window `$48` (`$E0-$E5` into video memory) | no | picture files | `ln_pic.inc:45-49` |
| **Not used anywhere in `src/`** (no definition and no write found) | | | watch (`$45` is always written 0, P3.6), hold, second ROM, the screen banks, "letter coming" `$4B`, "pixel coming" `$4C`, colour operations `$4D-$4F`, stock view `$58-$5A`, `$5D`, see-through `$62`, commands 3, 6, 9, question `$82`, windows 2-7 |

Besides SCLD 2, LeapNext needs other parts to boot (V, `src/rom/ln_shim.asm`, `kernel/graphics/ln_scr.asm:144`):
- the register pair (signature `$4C`);
- the command banks with `$32`;
- the slot registers `$10-$1E` with write protect `$19`;
- **at least 64 added banks (512K)**, below which it halts.

The cold start checks only these. The runbook's list (`$04` bits, `$40` = 2) is PLAN text that is not built (V, `docs/parts/P4.5.md:38`). The editor's line insert moves source text with the DMA (PLAN 1.5, C); whether typing `pr` alone reaches the DMA is U. Parts that are absent read 0 and ignore writes (`SCLD2_REGISTERS.md`, general rules), so writes such as `MACHINE_RESTORE`'s `DMA STOP` and `AY 2 off` do no harm (I). The new keys read 0, which means "not held", when absent (C, `HARDWARE_CONTROL.md:143`).

### 1.2 Classic+\* in modes 1-6 and its demos (`docs/MACHINE_PLAN.md` 2.1-2.8 and 4.4, `docs/COMMANDS.md`, `docs/SCLD2_REGISTERS.md`)

Everything LeapNext uses, plus the stock link:
- **the video ROM** (16K) and **three screen-bank images** (8K each). These are ROM data in SDRAM bank 2 (F-55), so they cost no logic, but the hardware picks the image from the mode.
- **the screen doors**: 20 + 4 stub addresses, both bytes of each call-out, the out door and the error door at `$0055` (MACHINE_PLAN 2.3);
- **the watch**: 768 marked and 768 held marks, a settled flag a cell, the batched redraw before each command and at the frame's flush, and command 9;
- **the stock view**: place and double, `$58-$5A`;
- **hold**, the second-ROM bit, "letter coming" `$4B`, which needs the old byte of each write (block RAM gives it on the same cycle), "pixel coming" `$4C`, and colour operations `$4D-$4F` with two saved pairs and parameters 29-31;
- **windows 2-7** with the covered map (3,072 bits), and command 3 (cursor letters with wrap, scroll and "full");
- command 6 (see-through copy) and question `$82`.

What the demos use (V, counting the words in `demos/*.bas`):

| Demo | Mode | SCLD 2 words used |
|---|---|---|
| ask | 2 | `*box`, `*shape`, `*sprite` |
| christmas | 2 | `*box`, `*camera`, `*copy`, `*draw`/`*flip`/`*show`, `*palette`, `*shape`, `*sprite`; also `*dma` and `*speed` |
| dma | 2 | `*box`, `*draw`/`*flip`/`*show`, `*palette`; also `*dma` |
| keys | 6 | `*box`, `*copy`, `*palette`, `*shape`, `*sprite` |
| motion | 2 | `*box`, `*camera`, `*copy`, `*draw`/`*flip`/`*show`, `*palette`, `*shape`, `*sprite` |
| showcase | 2 and 6 | all of the motion words, plus `*dma` and `*speed` |
| video | 2 and 5 | `*box`, `*palette`, `*window` |
| scld2-modes, scld2-colours, scld2-picture | | machine code and tape |

In modes 1 and 2 BASIC draws through the watch: stock writes are followed into video memory. **So without the watch, Classic+\* modes 1-2 show nothing**, and with them most of the demos.

## 2. Cells per part: the first version's guesses against NextNano's measured blocks

**Anchors (V):**
- **Ours:** our modules from Gowin's synthesis report of 976c8e2 (`fpga/figures/budget-by-module.md`): stock video fetch `u_video` 62 cells; line doubler 117; SDRAM port 159 + engine 143 (302 with counters, 146 in the lean build); T80 2,339.
- **NextNano:** its modules (`fpga/figures/nextnano-modules.tsv`): layer 2 146 (116 + 30); tilemap 202 (124 + 78) + 3 RAM16 = 220; ULA 402; lores 48; copper 47 plus 2 block RAM; DMA 603; sprites 942 LUT + 119 ALU + 192 RAM16 = 2,213 (of which 1,152 are the two RAM16 line buffers and 288 their read multiplexers), 13 block RAM; `u_sdram` 571.

**Correction to the first version:** it said NextNano's layer 2 and tilemap "are small because their memory fetch lives in the 2,291-LUT glue of `zxnext`". **That is wrong** (V, read in `~/fpga-src/NextNano/source`):
- `video/layer2.vhd` makes its own SDRAM address and request inside its 146 cells. That covers scroll X and Y with wrap, the clip window, three resolutions (256 x 192 x 8, 320 x 256 x 8, 640 x 256 x 4), the bank offset, the request toggle and the pixel out. Port B of `u_sdram` takes the address straight from it (`zxnext.vhd:1686`).
- The tilemap reads its map and patterns from block RAM through its own address port, inside its 220 cells (`tm_mem_addr_o`, `zxnext.vhd:4753-4757`).
- Outside them are only the palettes (block RAM), the layer mixer in the glue (cannot be divided out, U) and port B's one-word cache inside `u_sdram`'s 571.
- **So layer 2 plus tilemap (366 cells) is a fair measured anchor for a display's pixel path and fetch address**, not only a lower bound.

| Part | First version (I) | NextNano, same function? (V) | Corrected (I): low / mid / high | Block RAM (I) | LeapNext | Classic+\* |
|---|---|---|---|---|---|---|
| A. Display: fetch one line ahead from SDRAM, 6 modes, 16/256 colours, two pictures (+24 on the bank), view offset with wrap, fixed lower band, `FLASH` from records, palette, merging into the doubler (modes 5-6 give each output line its own picture line), line-39 latch | 500 / 700 / 900 | **yes, mostly:** layer 2 146 + tilemap 220 = 366, each with its own fetch address, scroll and wrap, clip, several resolutions, attributes (tilemap). Not in them: our line-ahead buffer control, the second picture, the band, `FLASH` | **300 / 450 / 650** | palette 1 (256 x 24 in one 512 x 36 block); line buffer 0-1 (4 lines of 512 x 8 = 16,384 bits = one 2K x 9 block, which may replace the doubler's present 2K x 4 block) | yes | yes |
| B. SDRAM controller grown for video: BL8/BL4 bursts in the gaps between CPU jobs, three more clients (display, sprites, engine) with fixed priorities, bank interleave for 8x | +300 / +450 / +600 over our 146-302 | **partly:** `u_sdram` 571 (two ports, a 4-way cache, single-word jobs, no bursts). Ours at the middle is 146 + 450 = 596, NextNano's level | **+300 / +450 / +600** (unchanged) | 0 (the display writes straight into its line buffer, one block RAM port in the SDRAM clock) | yes | yes |
| C. Cell records: 2 pictures x 3,072 records; `$5B/$5C`; engine writes; display reads | 50 / 75 / 100 | none (the tilemap's attributes are inside its 220, counted in A) | **50 / 75 / 100** | **6** if packed as 18 bits (ink 8, paper 8, `BRIGHT`, `FLASH`) in 1K x 18 dual-port blocks; 9 if stored a byte at a time | yes | yes |
| D. Registers `$40-$6B`: read multiplexer, two register sets (2 x 32 parameter bytes, index, window select, answer index), 8 x 16 window records, 16 answer bytes | 200 / 300 / 400 | not comparable: the Next's registers live in the `zxnext` glue (2,291), not divisible | **150 / 250 / 400** (with the data in one block RAM, the logic is index counters and a read multiplexer of about 30 live registers) | 1 (the parameters, window records and answers in one block; or RAM16 at about 100-150 cells) | yes | yes |
| E. Engine: commands 1, 2, 4, 5, 7, 8, 10, 11, questions `$80`, `$81`, `$83`, `$84`; window clip; 16-colour half-byte masks; record updates; `OVER`/`INVERSE`/`BRIGHT`/keep flags; copy overlap direction; the 17-bit line machine with D3's stop rule and answers; busy and the CPU wait; **paced to the simulator's time** (section 5) | 1,300 / 1,850 / 2,400 | **not comparable:** DMA 603 is a 1-D copier with a Z80-DMA register interface (no clip, no 2-D, no line, no letter). It does show what a sequenced mover with counters costs here | **1,100 / 1,450 / 2,400** (a count by function, I: rectangle mover with clip 300-400, pixel formats and masks 100-200, line machine 150-250, letter 150-250, point and questions 100-200, touch questions 50-100, grab 50, pacing and busy about 60, control 150-300; the high end is kept from the first version) | 0-1 (a burst buffer for copies; registers or RAM16 may do) | yes | yes |
| F. Sprites: 64 records live and shadow; a scanner (64 records in at most 192 ticks); a fetch of up to 16 shape rows of 16 bytes a picture line from SDRAM; composer (mirror, flip, see-through `$62`, lowest number on top, read before write); touches (sprite on sprite at compose time, sprite on picture at display time against `$63`; two 64-bit registers cleared on read) | 700 / 950 / 1,200 | **yes, mostly:** NextNano's sprite logic without the RAM16 line buffers and their multiplexers is 773 (623 + 119 + 31). It has 128 sprites with scaling, rotation and anchors (we have none of these). It lacks our two 64-bit touch registers and SDRAM shape fetch | **600 / 800 / 1,000** | 2: records (1,024 bytes) 1; line buffer 2 x 512 x 14 bits (8 colour + 6 sprite number) = 14,336 bits in one 1K x 18 block. NextNano's 13 blocks are its own 16K pattern memory; our shapes are in SDRAM (banks 48-55) | yes (P7.2) | yes |
| G. Video window `$E0-$E5` into SDRAM bank 1 (`$48` + k, precomputed per `FPGA_ARCHITECTURE.md` 6.7) | 20 / 35 / 50 | none | **20 / 35 / 50** | 0 | words only | yes |
| H. Watch and the stock link: marks, flush, command 9, letter and pixel coming, colour operations and saved pairs, hold, second-ROM bit, stock view place and double; a read of the stock display RAM's second port between the stock fetches | 500 / 700 / 900 | none | **300 / 500 / 700** (marks in block RAM; the cell index from a stock write address is wiring; the flush reuses the engine's letter path) | 0-1 (marks; they may share the covered map's block) | no | yes |
| J. Screen doors and image select (about 30 fetch addresses, 2-bit image) | 150 / 200 / 250 | **yes, the same kind:** NextNano's DivMMC automap (11) and Multiface (14) trap about 10 fetch addresses in 25 cells (some decode sits in the glue, U) | **60 / 100 / 150** | 0 (comparators; no tag bit is possible for ROM held in SDRAM unless F8 stores tags beside it) | no | yes |
| K. Windows 2-7: covered map recompute, command 3 cursor letters | 200 / 300 / 400 | none | **150 / 250 / 400** | 1 (covered map 3,072 bits) | no (P12.7 option) | yes |
| Commands 3, 6, 9 | 100 / 150 / 200 | none | **100 / 150 / 200** | 0 | no | yes |
| **Sum: LeapNext's set** (A-G) | **3,200 / 4,500 / 5,900** as printed; its own rows add to **3,070 / 4,360 / 5,650** | | **2,520 / 3,510 / 4,700** (C, sum) | **10-12** (9-15) | | |
| **Sum: the whole SCLD 2** (A-K and 3, 6, 9) | 4,100 / 5,800 / 7,600 | | **3,130 / 4,510 / 6,150** (C, sum) | **11-14** (10-17) | | |

Reading it (I):
- **The first version's sums were rounded up**, by 140 at the middle and 250 at the high end of LeapNext's set (C, its own rows).
- **Sprites.** NextNano's 2,213 cells overstate ours, because 1,440 of its cells are RAM16 line buffers and their multiplexers. Ours go in one block RAM (the 2026-12-04 rule keeps one sprite number a pixel, so 14 bits a pixel are enough).
- **The engine is still the large unknown:** 1,300 cells between its low and high, more than every other SCLD 2 row's spread together. Measure it first (section 8).
- **A microcoded engine** could cost about 600 to 1,000 cells plus 1 to 2 block RAMs instead of 1,100 to 2,400. That is a small sequencer in the FPGA running the commands from a block-RAM program at the SDRAM clock (eight clocks for a 16-bit slot at 112.9 MHz). It is not designed or measured (I). It is still hardware in the FPGA, so the FPGA-feasibility rule allows it, and the 8.1 A pacing hides its speed from programs. It is the largest saving known if the cells run short.

### 2.1 SCLD 2 beside the stock SCLD: is anything counted twice? (audit, 2026-12-20)

**SCLD 2 does have the stock SCLD's function, by keeping the stock chip, not by copying it** (C, `docs/SCLD2.md` "Video registers": "Border, frame timing and interrupt are the stock chip's. The stock display RAM and modes are untouched"; `SCLD2_REGISTERS.md` `$41`: mode 0 is the stock picture at reset; `MACHINE_PLAN.md` 4.4: `*mode 0` behaves as stock).
- **Mode 0 is the stock SCLD itself:** `ts_video`, `ts_vclock`, contention and the interrupt in the stock machine (V, RTL).
- **In modes 1-6, SCLD 2 supplies only the pixels.** The stock chip still gives the frame timing, the border, the interrupt and contention. It still fetches from the stock display RAM, which the watch follows.

**In the FPGA, the study costs SCLD 2's new circuits only. It reuses the stock machine's** (C, checked row by row against section 2's A and the lean build's modules):

| Stock circuit, already in the lean 6,911 (V) | Used by SCLD 2 | Costed again in the total? |
|---|---|---|
| Frame and line timing, `u_vclock` (34 cells) | yes: the display reads its counters | no. A has no timing generator, and nor do NextNano's layer 2 and tilemap, which take their counters from `timing_mod` (V, their ports `i_phc`, `i_pvc`) |
| Border, interrupt, contention (`u_video`, `u_irq`, `u_contend`) | yes, unchanged | no |
| Stock address counters and attribute fetch (`u_video`, 57) | kept for mode 0 and the watch | no. A's address counters are SCLD 2's own, for linear lines in SDRAM with offset and wrap. That is a different job from the 2068 interleave |
| `FLASH` phase (frame counter bit 4 in `ts_video`) | yes: `FLASH` from records uses the same phase | at most a few cells, if A's count assumed its own counter (I) |
| Line doubler and line buffer (`dbl`, 116 cells, 1 block RAM) | yes: modes 1-6 merge into it; modes 5-6 give each output line its own picture line | no new doubler is costed. "Merging into the doubler" in A is a multiplexer and the width change. The 0-1 block RAM in A is the 2K x 9 buffer that may replace the doubler's present 2K x 4 block |
| Palette: stock 16 x 24 colours as logic inside `ts_doubler` (V, `pal[rq]`) | no: SCLD 2's palette is a 256 x 24 block RAM; mode 0 keeps the stock table | no. The two tables do different jobs. Serving mode 0 from the block RAM could save about 30 cells (I), only if the stock colours could not be changed by `$42/$43`, which the simulator would have to confirm (U) |
| HDMI encoder and TMDS (1,351) | yes, unchanged | no |

**So the total does not double-count the stock video.** The overlap is at most about 50 cells (`FLASH` phase, a frame counter), well inside the noise of one build (about 100). The corrected total stands.

## 3. Block RAM

| | Blocks | Mark |
|---|---|---|
| Default build now | 26 of 46 (ROM 12, display RAM 8, key tables 3, line buffer 1, T80 1, report 1) | V |
| Lean build | 24 (one key table and the pin-71 frame buffer go) | V |
| F7 (boot loader 2; **3 since F-73**, so every sum in this table is 1 higher: 38 to 45, worst 48), F8 (0-1; F8 also decides whether door tags fit the ninth bit of the ROM blocks), F9 (0-1), F10 (0), F11 (0-1, a second JT49 table if not shared) | +2 to +6 (budgets: +3, +1, +1, 0, -) | I |
| SCLD 2, LeapNext's set | +10 to +12 (+9 to +15) | I |
| SCLD 2, the stock link and windows (Classic+\*) | +1 to +2 | I |
| Engine 2's program ROM (F-87: 1,024 x 36; the row for SCLD 2 above predates the microcoded engine, F-80). **Measured alone: exactly 2 blocks** (M3a, `fpga/figures/budget-by-module.md`) | +2 | V (the module alone), I for the sum |
| **Total, lean, whole machine** | **37 to 44** (worst 47) of 46 | C (sum) |
| **Total with the engine's 2 blocks and F-73's 3 for the boot ROM** | **40 to 47** (worst 50) of 46 (`fpga/ENGINE2_MID_REVIEW.md`) | I (C on the rows above) |
| Reserve if needed | the stock display RAM (8 blocks) could move to SDRAM bank 0. It is 64 bytes a 2068 line for the stock fetch, plus CPU accesses at the CPU's own slots. Programs would see nothing, because contention is a clock-enable pattern, not a real clash (`FPGA_ARCHITECTURE.md` 3.6) | I, not designed |

Block RAM is as tight as cells at the top of the range: with F-73's third boot-ROM block and the engine's 2 (F-87) the lean machine is 40 to 47 (worst 50) of 46 (I), over by 1 to 4 at the top, so it may decide the board. The stock display RAM's 8 blocks are a known reserve, not designed. (This replaces the earlier line "Block RAM fits, tightly, and it is not what decides the board", which held before the microcoded engine's program memory was sized; mid review of Engine 2, 2026-12-20.)

## 4. SDRAM bandwidth: 512K of video memory beside the CPU and the DMA (F-46 slots)

**Facts used:**
- The SDRAM clock is 112.896 MHz, so one 2068 line (1,792 ticks of 28.224 MHz, 63.49 us) is **7,168 SDRAM clocks** (C).
- The SDRAM is 32 bits wide, with 1 KB rows (256 columns x 32 bits) in each of 4 banks of 2 MB (C, F-36 and DS226).
- **Our controller** runs one closed-page job at a time, **12 clocks for one 32-bit word**, with tRCD and CL of 3 (the figures of two similar chips, C, F-34 to F-36; B3b passed at 1 clock at room temperature, so the die's real minimum is U). The CPU's read is ready at clock 16 of the T-state and taken at 24. Other users go only at phase 2 of a T-state with no CPU read (V, F-46 and `tangnano20k.md` part 1).
- **NextNano's controller** on the same chip (V, read in `source/sdram/ram_wrapper.sv`): single-word jobs of about 8 clocks (tRCD 2, CL 2 at 112.5 MHz). It does no bursts. It has a 4-way cache of 32-bit words for the CPU and a one-word cache for layer 2. **Its CPU waits on a miss** (`RAM_A_WAIT` drives the Z80's wait, `ZXNext_tang.sv:507`).
  - Its only video from SDRAM is layer 2: 256 or 320 bytes a line (V, `layer2.vhd`). That is a quarter to a third of our mode 6's 1,024.
  - The ULA, the tilemap, the sprite patterns and the copper are all in block RAM.
  - **So NextNano shows that a simple controller feeds a quarter of our worst demand. It does not show more than that.**
- A burst job is 12 / 15 / 19 clocks (F-15's engine counts, C). Here a BL8 burst (32 bytes) is taken as 19 clocks and a BL4 (16 bytes) as 15 (I).
- Refresh is about 168,000 a second, which is 10.7 a line, or 128 clocks (V on the board; C per line).

**Demand per 2068 line, worst case.** That is mode 6, 16 sprites on the line, and the engine copying at the simulator's rate of 889 16-bit slots a line (`SCLD2_REGISTERS.md`, 8.1 A).
- The CPU is at the study's bound of one access per 3 T: 75, 150, 299 and 598 a line at 1x, 2x, 4x and 8x.
- Real code makes about 0.31 accesses a T-state: 70 to 555 a line (V, the simulator's slot counter, `FPGA_ARCHITECTURE.md` 2.8).
- For LeapNext nearly every CPU access goes to SDRAM: its ROM, its slot-0 copy and its window banks are all in SDRAM (C, PLAN 0 item 3).

| Client | Bytes a line | Single-word 12-clock jobs (any free window) | Burst controller (no interleave) |
|---|---|---|---|
| Display, mode 6 (two 512-byte picture lines) | 1,024 | 256 jobs = 3,072 clocks | 32 BL8 = 608 |
| Sprites, modes 5-6 (32 shape rows of 16 bytes) | 512 | 128 jobs = 1,536 | 32 BL4 = 480 |
| Engine at the simulator's rate | 1,778 | 445 jobs = 5,340 | 56 BL8 = 1,064 |
| CPU 1x / 2x / 4x / 8x | 75 / 150 / 299 / 598 accesses | 900 / 1,800 / 3,588 / 7,176 | the same (single jobs, the F-46 rule) |
| Refresh | | 128 | 128 |
| **Total at 1x / 2x / 4x / 8x** | | 10,976 / 11,876 / 13,664 / 17,252 (153% to 241%) | **3,180 / 4,080 / 5,868 / 9,456 (44% / 57% / 82% / 132%)** |
| Display + sprites + CPU + refresh, engine idle, at 1x | | **5,636 (79%)** (C) | 1,088 + 900 + 128 = 2,116 (30%) |

**Findings (corrected):**
- **The present slot rule cannot feed mode 6** (C). It gives other users one 12-clock job per T-state, which is at most 224 a line at 1x. Mode 6's display alone needs 256 words. **This is our rule, not the chip.**
  - The first version read it as a memory-controller limit "at any speed". That overstated it.
  - The chip has 7,168 clocks a line: 597 single-word jobs at 12 clocks, or about 896 at NextNano's 8.
  - With today's 12-clock jobs and a rule that lets the display and the sprites take any free 12-clock window, they fit at 1x at 79% (C, last row).
  - F12 replaces the rule in any case (B in section 2, costed at NextNano's controller size).
- **With bursts placed in the free clocks of each T-state, the worst case fits at 1x to 4x, and CPU reads never wait** (C).
  - At 1x a T-state has 32 clocks: a 12-clock CPU job and a 19-clock BL8 burst fit side by side. That allows 224 bursts a line against the 104 needed.
  - At 4x, 3,580 clocks are left after the CPU's bound: 188 bursts against 104.
  - Without bursts, the engine at its full rate does not fit beside the display at any speed (C, the middle column). Bursts are a standard SDRAM feature, so this is a design need, not a board need.
- **At 8x the bound is our CPU rule**: one 12-clock closed-page job per access with no wait (C).
  - The CPU's bound alone is 7,176 clocks, which fills a controller that serves one bank at a time. Even real code (555 accesses, 6,660 clocks) leaves 508 clocks: 26 bursts against the 48 that the display and sprites need in modes 5-6.
  - The data bus is not the limit. Its use at 8x is display 256 + sprites 128 + engine 445 + CPU 598 + refresh about 96 = about 1,520 clocks (21%) (C).
  - The ways out:
    - **bank interleaving**, with video in bank 1 and the CPU in banks 0, 2 and 3; bank 1's busy time is about 2,150 clocks (30%);
    - **shorter jobs**: 8 clocks if the die runs at 2/2 as NextNano's does (U), which would make the CPU's bound 4,784;
    - a **CPU cache** like NextNano's;
    - **accepting a wait** at 8x. F-36 (5) already counts 1 or 2.
  - If the scheduler keeps each CPU read at its fixed clock (F-46) and makes the video yield, the engine falls behind in the worst corner. The study found the same for the SRAM design (53% on the worst line, `FPGA_ARCHITECTURE.md` 2.8). Because the engine is paced (section 5), a late engine is a difference from the simulator: its busy time runs long. The 8.1 A decision already allows this one corner (mode 6, 16 sprites, a memory-bound loop at 4x or 8x).
  - Whether the CPU or the video gives way at 8x is F10's and F12's question (I, not designed). Nothing here changes the stock machine at 1x.
- **Page mode** could cut the display's cost further (I). A mode-6 picture line (512 bytes) is half of one 1 KB row, so its 16 bursts could share one ACTIVE.
- **The DMA (F9)** moves 448 bytes a line in the CPU's place during a go (C, the study's 2.6 item 5).
  - As single-byte jobs that would be 5,376 clocks a line, more than the burst budget allows beside the display.
  - F9's brief should let the DMA move whole words or bursts once SCLD 2 exists (I). Its video-memory targets report "not fitted" until then (runbook F9).
- **None of this argues for a larger board** (I). The Console 60K's SDRAM module may be 16 bits wide (section 9), which halves the bytes per clock. On that board 4x with mode 6 and 16 sprites would need interleaving or page mode too.

**Where the video memory goes (the runbook's proposal, bank 1's upper half): agreed** (I).
- 512K fits in the upper 1 MB of bank 1, with 512K left over, which is a natural home for the 128K of system RAM (`MACHINE_PLAN.md` 2.11).
- Video traffic then never shares a bank with the CPU's banks 0, 2 and 3, which is what makes interleaving possible at 8x.
- Its only other users are the tape (slow, in the lower 1 MB) and the CPU through `$E0-$E5`, which is rare.
- **Condition:** the tape buffer stays under 1 MB. The tape player's position and length registers are 22 bits (4 MB), so F12 must cap it (C, `tangnano20k.md` part 7).
- The ROM area (bank 2) is already full at its planned maximum: HOME 16K, EXROM 8K, 248 command banks of 8K, the video ROM 16K and three screen banks of 8K come to 2,048K, exactly bank 2 (C). One more image does not fit there; the spare 512K of bank 1 could take it.

## 5. Timing and pacing (I unless marked)
- **The engine must be paced to the simulator's time** (`ceil(slots x 2.016)` ticks a command, 8.1 A), even when the hardware could go faster. This is not a style choice (C): F-58's board checks compare frame CRCs and screen dumps with the JS machine at the same frame number, so a drawing that ends in a different frame fails the check. A pacing counter costs about 30 cells, inside E.
- The engine can run in `clk_mach` (28.224 MHz: one 16-bit slot every 2.016 ticks is the simulator's rate exactly) or in `clk_sd`. `clk_mach` meets 37 to 41 MHz now (V) against the 28.224 it needs.
- **The risk is `clk_sd`:** worst setup slack 1.338 to 1.826 ns today (V). A burst scheduler with four clients in that domain is the step most likely to fail timing. F12's brief should give it a register stage on every client's request.


## 6. The total against the ceiling

**The ceiling, two ways (C):**
- **14,400 cells** at 85% of slices is NextNano's own level: 14,363 cells in 8,794 of 10,368 slices.
- **Our design packs worse today.** The default build uses 5,985 slices for 8,732 cells, and the lean build 4,672 for 6,911 (both V). At our ratio of 0.68 slices a cell, 85% of the slices (8,813) holds **about 12,900 to 13,000 cells**.
  - Part of the reason is the report: its counters are rich in registers and poor in logic. `u_st` has 269 registers in 136 cells, and each frequency counter has 93 registers in about 45 cells (V). Ours have 0.50 to 0.54 registers a cell, NextNano 0.40 (C).
  - The engine and the display are mostly logic. So the true ceiling is likely between the two figures (I). Only a build shows it.
- 85% is the level NextNano is shown to place and meet timing at. It is not a hard limit; beyond it is U.

### 6.1 Why our stock machine costs more per function than NextNano's in places, and what could come down (V for each module, C for the gaps)

| Function | Ours, lean (V) | NextNano (V) | Gap | Could come down? |
|---|---|---|---|---|
| Z80 | 2,327 (T80) | 3,435 (Z80N) | ours 1,108 less | no need |
| Stock video: fetch, SCLD clock, contention, line doubler | 57 + 34 + 20 + 116 = 227 | ULA 402 + timing 163 + framer 108 = 673 | ours 446 less | no need |
| SDRAM | 146 | 571 | ours 425 less (B grows it to about NextNano's level) | already counted in B |
| Keys | 533 (serial receiver, frame parser with developer frames, USB table, membrane 56) | 471 (USB HID path and companion) | about equal | the membrane (56) is a developer route (F-42) (I) |
| One AY | 395 (JT49 with its glue) | 452 (`psg0`) | about equal | no |
| Mixer and I2S | 297 (`u_aud`: mixer, DC block, I2S, multiplier) | mixer 42 + I2S 46 = 88 | **ours about 209 more** | 100 to 200 with the I2S path kept (I); up to 300 with it off (silent speaker socket: an owner value, F-48) |
| HDMI | 1,351 | 956 (`hdmi_inst`; its framer is counted with video) | **ours 395 more** | yes: F-52's cheap savings, 300 to 400 (the FIFO read 4 at a time is 4 copies, 192; five ECC blocks) (I) |
| Report and debug | **1,379** (sequencer 690, UART 41, transfer path 140, CRC 95, clock check and counters 360, chain 32, slip 21) | **0** | **ours 1,379 more** | **yes:** about 1,300 in a release build without the serial report (a small run gate stays, about 80, I). Or a smaller report that keeps the board checks (a binary dump the PC formats): 500 to 900 saved (I, a redesign) |
| Machine glue | 225 | `zxnext` glue 2,291 + more | ours far less (far less machine) | no need |
| Tape | 0 in lean (`u_tape` 671 in the default) | none | | Classic and Classic+\* need tapes, so the player comes back (below) |

**So the owner is right that our machine is smaller in function** (C). At NextNano's level per function, our lean stock machine would be about **5,000 cells**: 6,911 − report 1,300 − HDMI 400 − mixer 200 (C on V figures, I for the savings). Everything we carry above NextNano's per-function cost is the report, the HDMI encoder and the mixer, about 2,000 cells together. The first version kept all three except F-52's HDMI saving.

### 6.2 The total

| Line | Low | Middle | High | Mark |
|---|---|---|---|---|
| **Lean build** (tape player, the pin-71 decoder and most report counters off) | 6,911 | 6,911 | 6,911 | V (`budget-by-module.md`; not loaded on the board) |
| F-52's cheap HDMI savings (one 16-bit sample, narrower counters, serial ECC) | -400 | -400 | -300 | I (F-52's own figures; the gap to NextNano is 395, C) |
| Mixer toward NextNano's level, I2S kept | -200 | -100 | 0 | I |
| F7 ROM sets + F8 gateway + F9 memory and DMA + F10 speed + F11 second AY and keys | +1,950 | +2,700 | +3,450 | I: F7 200-600 (NextNano's split: SPI 32 + DivMMC 11, V; ours adds the serial image route and boot mapping), F8 500-800, F9 600-1,000 (NextNano's DMA 603, V, plus slot registers), F10 200-500, F11 450-550 (our JT49 395, V, plus the new keys) |
| SCLD 2, LeapNext's set (A-G) | +2,520 | +3,510 | +4,700 | I (section 2) |
| **LeapNext trial: lean + savings + F7-F11 + LeapNext's SCLD 2** | **10,781** | **12,621** | **14,761** | C |
| Storage `c:`: file level behind registers, a helper does SD and FAT (owner's decision 6, `docs/STORAGE.md`); FPGA side: about 12 registers, 2K of buffers in 1 block RAM, mailbox | +200 | +350 | +1,500 | I (the high end is a soft core in the FPGA in place of an outside helper; the first version's 500-1,500 assumed FAT in logic, which the owner did not choose) |
| **LeapNext with storage** | **10,981** | **12,971** | **16,261** | C |
| Tape player kept for Classic and Classic+\* (the lean base drops it; the first version did not add it back) | +648 | +648 | +648 | C (`u_tape`, V; less if an SD route replaces it, not designed) |
| SCLD 2 for Classic+\* modes 1-6 (H, J, K, commands 3/6/9) | +610 | +1,000 | +1,450 | I (section 2) |
| **The whole three-ROM machine, serial report kept** | **12,239** | **14,619** | **18,359** | C |
| The same as a release build without the serial report | 10,939 | 13,319 | 17,059 | C (−1,300) |
| The same with a smaller report that keeps the board checks | 11,339 to 11,739 | 13,719 to 14,119 | 17,459 to 17,859 | C (−500 to −900, I) |

The network (optional for LeapNext, `w:`/`n:`) and the study's ray and FILL ideas (1,800-3,200) come on top of all of this. Nothing in the total costs a second copy of the stock video (section 2.1).

**Savings known, not counted above** (each is I unless marked):
- **The board amplifier's I2S path** while sound goes over HDMI: up to about 100 more beyond the mixer line (`u_aud` 297 lean, V). Programs see nothing, but the speaker socket goes quiet. That is an owner value, since F-48 kept it.
- **The membrane scanner** in a release build: 56 (V). It is a developer route (F-42).
- **A microcoded engine:** -500 to -1,400 against E (section 2).
- **Cell records packed as 18 bits:** 6 blocks instead of 9 (section 2).
- **The stock display RAM in SDRAM:** +8 blocks (section 3).

**Reading it (I):**
- The whole machine sits at the ceiling at the middle estimate: 300 over our packing's 13,000 and 1,100 under NextNano's 14,400 as a release build; 200 over 14,400 with the full report.
- Its low end fits easily and its high end does not. That spread is the honest answer.
- The engine alone moves the middle by up to 950 (1,450 against 2,400). The engine is therefore the measurement to make (section 8).

## 7. What programs would see if cells run short on the Tang Nano 20K

These are cuts to reach for only if the engine and stage A come in high. In the middle case none of them is needed beyond the first three.

| Cut | Programs see | Who decides |
|---|---|---|
| The lean build | Nothing (developer plumbing only). The PC tape player stays in the corrected count, because Classic needs tapes. Pin 71 is not read, so a Pico bridge must use pin 70 (F-42) | runbook (developer route) |
| HDMI and mixer savings | nothing | designer |
| A release bitstream without the serial report | Nothing. Developers lose the board checks on that bitstream (F-58 compares frame CRCs and screen dumps through the report), so the checks run on a build with the report, which must still fit or leave a part out (U) | owner (what a published bitstream carries) and designer |
| The I2S path off | nothing; the board's speaker socket is silent | owner (F-48) |
| SCLD 2 without the stock link and windows 2-7 | **Classic+\*:** `*mode 1`-`6` and the words that need them give J. The demos ask, christmas, dma, keys, motion, showcase and video, and the lab's examples written for modes 1-6, do not run on the FPGA. Mode 0 words and the gateway still work. That breaks "one machine, three forms" for Classic+\*. **LeapNext:** nothing, unless P12.7 user windows are built | **owner**; only if the engine measures high |
| No storage `c:` | LeapNext's file words (`LOAD`, `SAVE`, `FILES`, `OPEN`...) give their device error; LeapNext has no tape (OD13), so it could keep nothing | **owner** |

## 8. Suggested order for F12+ (I; the order and the board are the owner's and the next designer's)
0. **The engine core, synthesised alone (cheap, no board, can come before F12).**
   - What: the rectangle mover (commands 1, 2, 4, 5 with clip, 16-colour masks and overlap direction) and the line machine (7, 8 with D3's stop rule), as one module with its pacing counter.
   - How: Gowin, one run, against the 1,100 to 1,900 its share of E predicts.
   - Why first: it is the one figure that moves the whole-machine verdict.
1. **Stage A, on the Tang Nano 20K, lean build: LeapNext's boot set.**
   - What: A (display, one picture is enough), B, C, D, and E with commands 1, 2, 4, 5 and 10 only.
   - It gives the first measured SCLD 2 figure on the board and the burst controller's timing.
   - LeapNext's `tests/leapnext.mjs` boot and typed checks then run on the board (F-58).
2. **Stage B:** commands 7, 8 and 11, questions `$80`-`$84`, two pictures and the camera, sprites. That completes LeapNext's set, which fits the 20K at the middle estimate.
3. **Stage C** (Classic+\*): the watch and stock link, the screen doors, windows 2-7, commands 3, 6 and 9.
4. Storage `c:`, then the network.

**The board for stage C and the network is decided on step 0's and stage A's figures**, not on these estimates. If the engine core measures under about 1,500 cells and stage A lands at or under its middle, stay on the 20K with a release build. If not, port to the larger board before stage C.

## 9. Larger boards (`FPGA_ARCHITECTURE.md` 4.2's candidates; figures checked 2026-12-20 on the makers' or reporters' pages)

| Board | FPGA | LUT4 | Block RAM | RAM | HDMI, SD | Tools | Price | Verdict |
|---|---|---|---|---|---|---|---|---|
| Tang Nano 20K (ours) | GW2AR-18 | 20,736 | 46 (828 kbit) | 8 MB SDRAM in the package, **32 bits wide** | yes, yes | Gowin Education (V, we use it) | about US$30 | whole machine at the ceiling (unknown); LeapNext's set fits at the middle (this study, section 0) |
| **Tang Console 60K** (dock with the Mega 60K module) | GW5AT-LV60PG484A | **59,904** | **118 (2,124 kbit)** | 512 MB DDR3 (16-bit) on the module; **two 40-pin headers for an SDRAM module** | HDMI out, microSD (4-bit SD or SPI) | Gowin Education 1.9.11.03 or later builds the 60K (C, NanoMig's README; we have 1.9.11.03) | **US$69; US$89 to 139 in bundles with the SDRAM module and other parts** (C, launch pricing; current price not checked) | **the candidate if the engine core and stage A measure high**: 2.9 times the LUTs, the same tools and vendor, HDMI and SD on the board. Retro FPGA projects run on it, for example NanoMig (C) |
| Tang Mega 60K dock | the same chip | 59,904 | 118 | 512 MB DDR3; **no SDRAM header mentioned** | HDMI, SD | the same | not checked | not chosen: DDR3 only would need a DDR3 controller. Gowin's is encrypted IP, which the plan's licence rule excludes, and an open one is a large new risk (I) |
| Tang Primer 25K | GW5A-LV25MG121 | 23,040 | 56 (1,008 kbit) | none on the board; a 40-pin SDRAM module on the dock | **no HDMI socket** (PMOD), SD not listed | Gowin | about US$25-37 (C, store listings) | **no**: only 11% more LUTs than the 20K, and it loses the HDMI socket and the in-package SDRAM |
| Tang Mega 138K / Console 138K | GW5AST-138 | 138,240 | 340 | 1 GB DDR3 | HDMI, SD | **may need the paid Gowin licence** (C, one reader's comment, unverified) | US$99 (C) | more than needed, and the licence is U |
| ECP5-25/85 (ULX3S), Artix-7 35T | | 24,000 / 84,000 / 20,800 (6-input) | | SDRAM / by board | by board | other toolchains | not checked | not chosen: a new toolchain and new primitives for no gain over the Console 60K (I) |

**Unknowns for the Console 60K (U, to check before buying or at the port):**
- **The SDRAM module's width and speed.** Sipeed's Primer 25K page describes its module as "32MB x2 16bit 143MHz" (C, Sipeed wiki as quoted by a search). Whether the Console uses the same module is U.
  - A 16-bit module halves the bytes per clock against the 20K's 32-bit in-package chip. With bursts, the section 4 worst case becomes about 69% at 1x and over 100% at 4x without interleave (C, the same table with 16-byte bursts). So on that board, 4x with mode 6 and 16 sprites also needs interleaving or page mode.
  - Using both 16-bit chips of the module side by side would give 32 bits again (I).
- **The primitives.** The GW5A family uses its own `PLL` primitive in place of `rPLL`, so our clock tree (F-37) is redone (C for the family split, I for the work). Whether the HDMI serialisers and the true-LVDS outputs keep their names is U.
- **The board clock.** Whether the Console has a settable clock chip like the 20K's MS5351 is U. Without one, R-X's exact 28.224 MHz needs another source (F-37 has the PLL options).
- **The keyboard route.** The BL616 USB-serial bridge to the FPGA is there (C), so the PC tools should carry over. The Pico on a spare pin is I.

Not tried on a Pi 400: this is the FPGA form only. The Pi 400 runs the browser lab (card release 1, 2026-12-10).

## 10. Not done or not known
- Nothing was synthesised for SCLD 2. Every SCLD 2 cell figure is I. Display, sprites, the SDRAM controller and the doors are now anchored on NextNano's measured modules of the same function. The engine, registers, watch and windows have no measured equivalent.
- The lean build was not loaded on a board (V that it builds, U that it boots; `budget-by-module.md`).
- The release build without the report and the smaller report are not designed. Where the board checks run if a full-report build does not fit is U.
- The arbiter at 8x, the burst scheduler's timing in `clk_sd`, and the microcoded engine are not designed. Whether our SDRAM die runs at NextNano's 2/2 timing (8-clock jobs) is U.
- The packing ratio at 12,000+ cells is U.
- LeapNext's suite was not run, and LeapNext was not built. Its needs come from reading its source at HEAD of 2026-12-19, and they will grow with its steps 8-13: `WHEN ERROR`, `PLAY` and user windows (P12.7), which would add K.

## 11. What changed in the audit (2026-12-20, second Opus, after the owner's challenge)
The first version said **"the whole machine does not fit; buy a larger board before F12"** at about 16,200 cells. That was not supported by its own sources. Corrected:
1. **The display was priced above NextNano's measured equivalent** on a false premise. NextNano's layer 2 and tilemap generate their own fetch addresses (V, source read), so their 366 cells are a fair anchor. A: 700 → 450 at the middle.
2. **Sprites** were priced above NextNano's measured logic (773 without its RAM16 line buffers): 950 → 800. **The doors** (J) were priced above NextNano's DivMMC and Multiface traps: 200 → 100.
3. **Storage `c:`** was costed as FAT in logic (500-1,500). The owner chose a file-level device with a helper behind registers (decision 6, `docs/STORAGE.md`), so the FPGA side is 200-400.
4. **The developer report (1,379 cells, V) was kept in the total.** NextNano carries none. Without it, a release build is 1,300 lower. Section 6.1 shows that the report, our HDMI encoder and our mixer are the only places where our stock machine costs more than NextNano's per function.
5. **Its sums were rounded up**: LeapNext's set was printed as 4,500 / 5,900 against its rows' 4,360 / 5,650.
6. **The engine** was re-counted by function (1,450 at the middle against 1,850). It is still an estimate with no measured equivalent, and now the one figure to measure first.
7. **Omitted, the other way:** the tape player (648, V) that Classic and Classic+\* need was dropped with the lean build and never added back.
8. **SDRAM:** "cannot feed mode 6 at any speed" was the F-46 slot rule, not the chip (section 4).
9. **Asked by the owner:** does SCLD 2 have the stock SCLD's function, and does the study cost a second copy of the stock video? It does have the function, by keeping the stock chip (mode 0, timing, border, interrupt). The study costs no second copy; the overlap is at most about 50 cells (section 2.1).

Result: the whole machine is about 14,600 with the report and 13,300 without, against 13,000 to 14,400. The verdict is unknown at the ceiling, not "does not fit". LeapNext's set fits at the middle. Owner question 3 is reworded from "buy now" to "measure first".
