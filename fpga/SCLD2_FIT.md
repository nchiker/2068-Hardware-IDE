# SCLD 2 fit study: does the machine LeapNext and Classic+\* need fit the Tang Nano 20K? (Task S, 2026-12-20)

Opus, docs only (runbook `docs/RUNBOOK_FPGA_ADVANCED.md`, task S). No HDL, no simulator change, no board use; LeapNext was read, not built or run.
**Marks on every figure:** **V** measured (a Gowin report or a file read here, with its source); **C** cited from a document or a maker's page, or arithmetic on V/C figures (the sum is shown); **I** inferred, an estimate of mine; **U** unknown.
Cells are Gowin logic cells: LUT4 + ALU + 6 x RAM16, as in `fpga/figures/nextnano.md`.

## 0. Verdict

**The whole machine of the owner's end result (three ROMs, Classic+\* in modes 1-6 with its demos, LeapNext with its tests, storage `c:`) does not fit the Tang Nano 20K by these estimates: a larger board is needed.** With the lean build (6,911 cells, V) and every known saving, the whole machine comes to about **16,200 cells at the middle estimate (13,300 to 19,300)**, against a ceiling of **about 13,000 to 14,400** (section 6).

**LeapNext alone could just fit, as a trial.** That means the lean build, F7 to F11, and only the SCLD 2 parts LeapNext uses (section 1). This comes to about **13,900 at the middle estimate (11,900 to 16,100)**, under the 14,400 ceiling by about 500. That margin is smaller than the error of any one estimate. It would fit only if those SCLD 2 parts come in at or below the middle. **What programs would see** in that trial (section 7): LeapNext runs fully, apart from file words if storage does not fit. Classic+\* would answer **J Invalid I/O device** to `*mode 1`-`6`, so its demos in those modes would not run on the FPGA: ask, christmas, dma, keys, motion, showcase and video. That breaks the "one machine, three forms" rule for Classic+\*, so it is the owner's call, not a cut to make quietly.

**Block RAM is not the limit.** The estimate is 36 to 44 of 46 blocks, and the 8 display-RAM blocks are a reserve (section 3). **SDRAM bandwidth is the limit at 8x.** The present controller (one 12-clock job at a time) cannot feed mode 6 at any speed. A burst controller fits the worst case at 1x to 4x. At 8x it needs bank interleaving, with video in bank 1 and the CPU in banks 0, 2 and 3 (section 4).

**Recommendation (owner question in `docs/OWNER_QUESTIONS.md`):**
- Buy a **Sipeed Tang Console 60K with its SDRAM module** before F12. It has a Gowin GW5AT-60: 59,904 LUT4 (2.9 times ours), 118 block RAMs, HDMI, microSD and two 40-pin SDRAM-module headers. It was about US$69, or $89 in bundles that include the SDRAM module (C; launch figures, not rechecked).
- Keep the Tang Nano 20K for F7 to F11, and for **SCLD 2 stage A** (LeapNext's boot set, section 8). Stage A is the cheapest way to replace these estimates with a measured figure before porting.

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

## 2. Cells per part: the study's guesses against NextNano's measured blocks

Anchors (V): our modules from Gowin's synthesis report of 976c8e2 (`fpga/figures/budget-by-module.md`), and NextNano's modules (`fpga/figures/nextnano-modules.tsv`).
- Ours: stock video fetch `u_video` 62 cells; line doubler 117; SDRAM port 159 + engine 143 (302 with counters, 146 in the lean build); T80 2,339.
- NextNano: layer 2 146 (116 + 30); tilemap 220 (124 + 78 + 3 RAM16); ULA 402; lores 48; copper 47 plus 2 block RAM; DMA 603; sprites 942 LUT + 119 ALU + 192 RAM16 = 2,213 (of which 1,152 are the two RAM16 line buffers and 288 their read multiplexers), 13 block RAM.
- **NextNano's layer 2 and tilemap are small because their memory fetch lives in the 2,291-LUT glue of `zxnext`**, which cannot be divided out (U). So they bound the pixel path, not the fetch.

| Part | Study's guess (`FPGA_ARCHITECTURE.md` 4.1, I) | NextNano nearest (V) | This study (I) | Block RAM (I) | LeapNext | Classic+\* |
|---|---|---|---|---|---|---|
| A. Display: fetch one line ahead from SDRAM, 6 modes, 16/256 colours, two pictures (+24 on the bank), view offset with wrap, fixed lower band, `FLASH` from records, palette, merging into the doubler (modes 5-6 give each output line its own picture line), line-39 latch | 600-900 LUT | layer 2 146, tilemap 220, ULA 402 (fetch not included) | **500-900** | palette 1 (256 x 24 in one 512 x 36 block); line buffer 0-1 (4 lines of 512 x 8 = 16,384 bits = one 2K x 9 block, which may replace the doubler's present 2K x 4 block) | yes | yes |
| B. SDRAM controller grown for video: BL8/BL4 bursts in the gaps between CPU jobs, three more clients (display, sprites, engine) with fixed priorities, bank interleave for 8x | (in the 400-600 of "memory controller") | `u_sdram` 571 (a two-port 4-way cache) | **+300 to +600** over our 146-302 | 0 (the display writes straight into its line buffer, one block RAM port in the SDRAM clock) | yes | yes |
| C. Cell records: 2 pictures x 3,072 records; `$5B/$5C`; engine writes; display reads | in "SCLD 2 display" | none | **50-100** | **6** if packed as 18 bits (ink 8, paper 8, `BRIGHT`, `FLASH`) in 1K x 18 dual-port blocks; 9 if stored a byte at a time | yes | yes |
| D. Registers `$40-$6B`: read multiplexer, two register sets (2 x 32 parameter bytes, index, window select, answer index), 8 x 16 window records, 16 answer bytes | in "register ports" 300-500 (all 200 registers) | none comparable | **200-400** | 1 (the parameters, window records and answers in one block; or RAM16 at about 100-150 cells) | yes | yes |
| E. Engine: commands 1, 2, 4, 5, 7, 8, 10, 11, questions `$80`, `$81`, `$83`, `$84`; window clip; 16-colour half-byte masks; record updates; `OVER`/`INVERSE`/`BRIGHT`/keep flags; copy overlap direction; the 17-bit line machine with D3's stop rule and answers; busy and the CPU wait; **paced to the simulator's time** (section 5) | 1,500-2,500 | DMA 603 (a 1-D copier: no clip, no 2-D, no line, no letter) | **1,300-2,400** for LeapNext's commands; **+100 to +200** for 3, 6 and 9 | 0-1 (a burst buffer for copies; registers or RAM16 may do) | yes | yes |
| F. Sprites: 64 records live and shadow; a scanner (64 records in at most 192 ticks); a fetch of up to 16 shape rows of 16 bytes a picture line from SDRAM; composer (mirror, flip, see-through `$62`, lowest number on top, read before write); touches (sprite on sprite at compose time, sprite on picture at display time against `$63`; two 64-bit registers cleared on read) | 500-800 LUT (the review then put NextNano's 2,213 in its place) | sprites 2,213, of which the logic without the RAM16 line buffers and their multiplexers is about 773 (623 + 119 + 31) | **700-1,200** | 2: records (1,024 bytes) 1; line buffer 2 x 512 x 14 bits (8 colour + 6 sprite number) = 14,336 bits in one 1K x 18 block. NextNano's 13 blocks are its own 16K pattern memory; our shapes are in SDRAM (banks 48-55) | yes (P7.2) | yes |
| G. Video window `$E0-$E5` into SDRAM bank 1 (`$48` + k, precomputed per `FPGA_ARCHITECTURE.md` 6.7) | | | **20-50** | 0 | words only | yes |
| H. Watch and the stock link: marks, flush, command 9, letter and pixel coming, colour operations and saved pairs, hold, second-ROM bit, stock view place and double; a read of the stock display RAM's second port between the stock fetches | 400-600 | none | **500-900** | 0-1 (marks; they may share the covered map's block) | no | yes |
| J. Screen doors and image select (about 30 fetch addresses, 2-bit image) | (in "doors" 300-400) | none | **150-250** | 0 (comparators; no tag bit is possible for ROM held in SDRAM unless F8 stores tags beside it) | no | yes |
| K. Windows 2-7: covered map recompute, command 3 cursor letters | 150-250 | none | **200-400** | 1 (covered map 3,072 bits) | no (P12.7 option) | yes |
| **Sum: LeapNext's set** (A-G) | | | **3,200 / 4,500 / 5,900** (low / middle / high; 3,070-5,850 rounded) | **10-12** (9-15) | | |
| **Sum: the whole SCLD 2** (A-K) | **4,850-6,450** (the runbook's figure from 4.1) | | **4,100 / 5,800 / 7,600** | **11-14** (10-17) | | |

Reading it (I):
- **Sprites.** NextNano's 2,213 cells for sprites overstates ours, because 1,440 of its cells are RAM16 line buffers. Ours go in one block RAM (the 2026-12-04 rule keeps one sprite number a pixel, so 14 bits a pixel are enough).
- **The engine is still the large unknown,** because nothing measured is like it.
- A **microcoded engine** could cost about 600-1,000 cells plus 1-2 block RAM instead of 1,300-2,400. That would be a small sequencer in the FPGA running the commands from a block-RAM program at the SDRAM clock (eight clocks a 16-bit slot at 112.9 MHz). It is not designed or measured (I). It is still hardware in the FPGA, so the FPGA-feasibility rule allows it, and the 8.1 A pacing hides its speed from programs. It is the largest saving known if the cells run short.

## 3. Block RAM

| | Blocks | Mark |
|---|---|---|
| Default build now | 26 of 46 (ROM 12, display RAM 8, key tables 3, line buffer 1, T80 1, report 1) | V |
| Lean build | 24 (one key table and the pin-71 frame buffer go) | V |
| F7 (boot loader 2), F8 (0-1; F8 also decides whether door tags fit the ninth bit of the ROM blocks), F9 (0-1), F10 (0), F11 (0-1, a second JT49 table if not shared) | +2 to +6 (budgets: +3, +1, +1, 0, -) | I |
| SCLD 2, LeapNext's set | +10 to +12 (+9 to +15) | I |
| SCLD 2, the stock link and windows (Classic+\*) | +1 to +2 | I |
| **Total, lean, whole machine** | **37 to 44** (worst 47) of 46 | C (sum) |
| Reserve if needed | the stock display RAM (8 blocks) could move to SDRAM bank 0. It is 64 bytes a 2068 line for the stock fetch, plus CPU accesses at the CPU's own slots. Programs would see nothing, because contention is a clock-enable pattern, not a real clash (`FPGA_ARCHITECTURE.md` 3.6) | I, not designed |

Block RAM fits, tightly, and it is not what decides the board.

## 4. SDRAM bandwidth: 512K of video memory beside the CPU and the DMA (F-46 slots)

**Facts used:**
- The SDRAM clock is 112.896 MHz, so one 2068 line (1,792 ticks of 28.224 MHz, 63.49 us) is **7,168 SDRAM clocks** (C).
- The SDRAM is 32 bits wide, with 1 KB rows (256 columns x 32 bits) in each of 4 banks of 2 MB (C, F-36 and DS226).
- Our controller runs one closed-page job at a time, **12 clocks for one 32-bit word**. The CPU's read is ready at clock 16 of the T-state and taken at 24. Other users go only at phase 2 of a T-state with no CPU read (V, F-46 and `tangnano20k.md` part 1).
- A burst job is 12 / 15 / 19 clocks (F-15's engine counts, C). Here a BL8 burst (32 bytes) is taken as 19 clocks and a BL4 (16 bytes) as 15 (I).
- Refresh is about 168,000 a second, which is 10.7 a line, or 128 clocks (V on the board; C per line).

**Demand per 2068 line, worst case.** That is mode 6, 16 sprites on the line, and the engine copying at the simulator's rate of 889 16-bit slots a line (`SCLD2_REGISTERS.md`, 8.1 A). The CPU is at the study's bound of one access per 3 T: 75, 150, 299 and 598 a line at 1x, 2x, 4x and 8x. Real code makes about 0.31 accesses a T-state: 70 to 555 a line (V, the simulator's slot counter, `FPGA_ARCHITECTURE.md` 2.8). For LeapNext nearly every CPU access goes to SDRAM: its ROM, its slot-0 copy and its window banks are all in SDRAM (C, PLAN 0 item 3).

| Client | Bytes a line | Present controller: 12-clock single-word jobs | Burst controller (no interleave) |
|---|---|---|---|
| Display, mode 6 (two 512-byte picture lines) | 1,024 | 256 jobs = 3,072 clocks | 32 BL8 = 608 |
| Sprites, modes 5-6 (32 shape rows of 16 bytes) | 512 | 128 jobs = 1,536 | 32 BL4 = 480 |
| Engine at the simulator's rate | 1,778 | 445 jobs = 5,340 | 56 BL8 = 1,064 |
| CPU 1x / 2x / 4x / 8x | 75 / 150 / 299 / 598 accesses | 900 / 1,800 / 3,588 / 7,176 | the same (single jobs, the F-46 rule) |
| Refresh | | 128 | 128 |
| **Total at 1x / 2x / 4x / 8x** | | 10,976 / 11,876 / 13,664 / 17,252 (153% to 241%) | **3,180 / 4,080 / 5,868 / 9,456 (44% / 57% / 82% / 132%)** |

**Findings:**
- **The present slot rule cannot feed SCLD 2 at all** (C). It allows other users one 12-clock job per T-state, which is at most 224 a line at 1x. Mode 6's display alone needs 256 words, before sprites, the engine and refresh. F12 must replace the rule (I, a design need).
- **With bursts placed in the free clocks of each T-state, the worst case fits at 1x to 4x, and CPU reads never wait** (C). At 1x a T-state has 32 clocks: a 12-clock CPU job and a 19-clock BL8 burst fit side by side, so 224 bursts a line are possible against the 104 needed. At 4x, 3,580 clocks are left after the CPU's bound, which is 188 bursts against 104.
- **At 8x the CPU's bound alone (7,176 clocks) fills a controller that serves one bank at a time.** Even real code (555 accesses, 6,660 clocks) leaves 508 clocks, which is 26 bursts against the 48 that the display and sprites need in modes 5-6 (C). So 8x with SCLD 2 needs **bank interleaving**. Its data-bus use (C) is display 256 + sprites 128 + engine 445 + CPU 598 + refresh about 96 = about 1,520 clocks (21%). Bank 1's busy time is about 2,150 clocks (30%).
  - It works only if the scheduler keeps each CPU read at its fixed clock (F-46) and makes the video yield. Then the engine falls behind in the worst corner, as the study found for the SRAM design (53% on the worst line, `FPGA_ARCHITECTURE.md` 2.8). Because the engine is paced (section 5), a late engine is a difference from the simulator: its busy time runs long. The 8.1 A decision already allows this one corner (mode 6, 16 sprites, a memory-bound loop at 4x or 8x).
  - F-36 (5) already counts +1 or +2 waits at 8x from other users. Whether the CPU or the video gives way at 8x is F10's and F12's question (I, not designed). Nothing here changes the stock machine at 1x.
- **Page mode** could cut the display's cost further (I). A mode-6 picture line (512 bytes) is half of one 1 KB row, so its 16 bursts could share one ACTIVE.
- **The DMA (F9)** moves 448 bytes a line in the CPU's place during a go (C, the study's 2.6 item 5). As single-byte jobs that would be 5,376 clocks a line, more than the burst budget allows beside the display. F9's brief should let the DMA move whole words or bursts once SCLD 2 exists (I). Its video-memory targets report "not fitted" until then (runbook F9).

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
- **Our design packs worse.** The default has 5,985 slices for 8,732 cells, and the lean build 4,672 for 6,911 (both V). At our ratio of 0.68 slices a cell, 85% of the slices (8,813) holds **about 12,900 to 13,000 cells**.
- More logic usually packs better (I), so the true ceiling is likely between the two. Only a build shows it.

| Line | Low | Middle | High | Mark |
|---|---|---|---|---|
| Default build | 8,732 | 8,732 | 8,732 | V |
| **Lean build** (tape player, the pin-71 decoder and most report counters off) | 6,911 | 6,911 | 6,911 | V (`budget-by-module.md`; not loaded on the board) |
| F-52's cheap HDMI savings (one 16-bit sample, narrower counters, serial ECC) | -400 | -400 | -300 | I (F-52's own figures) |
| F7 ROM sets + F8 gateway + F9 memory and DMA + F10 speed + F11 second AY and keys | +2,200 | +2,925 | +3,650 | I (runbook F-54; step budgets add up to 4,700) |
| SCLD 2, LeapNext's set (A-G) | +3,200 | +4,500 | +5,900 | I (section 2) |
| **Lean + savings + F7-F11 + LeapNext's SCLD 2** | **11,911** | **13,936** | **16,161** | C |
| SCLD 2 for Classic+\* modes 1-6 (H, J, K, commands 3/6/9) | +900 | +1,300 | +1,700 | I |
| Storage `c:` (LeapNext's only file device; FAT in logic or a small sequencer; reuses F7's SPI master) | +500 | +1,000 | +1,500 | I (runbook F-56: a FAT reader in logic is 800-1,500) |
| **The whole three-ROM machine** | **13,311** | **16,236** | **19,361** | C |
| The same on the default build (not lean) | 15,532 | 18,057 | 21,182 | C |

The network (optional for LeapNext, `w:`/`n:`) and the study's ray and FILL ideas (1,800-3,200) come on top of all of this.

**Savings already known, not yet counted** (each is I unless marked):
- **The board amplifier's I2S path** while sound goes over HDMI: up to about 300 of `u_aud`'s 347 cells (V module size; the mixer and DC block stay). Programs see nothing, but the speaker socket goes quiet. That is an owner value, since F-48 kept it.
- **The report sequencer** `u_rep`: 695 cells and 1 block RAM (V). A shorter report would be a redesign; the lean build keeps it.
- **A microcoded engine:** -500 to -1,500 (section 2).
- **Cell records packed as 18 bits:** 6 blocks instead of 9 (section 2).
- **The stock display RAM in SDRAM:** +8 blocks (section 3).

Even taking the amplifier path off and building the engine microcoded at its best, the whole machine at the middle estimate would be about 14,400 cells. That is at NextNano's ceiling and over ours, with no room left for the network or the ray and FILL ideas. **So the answer does not depend on the savings: the whole machine needs a larger board.**

## 7. What programs would see on a Tang Nano 20K with the cuts that make LeapNext fit

| Cut | Programs see | Who decides |
|---|---|---|
| The lean build | Nothing (developer plumbing only). The PC tape player is gone from that bitstream, so Classic and Classic+\* load tapes only once the SD card plays tapes. Pin 71 is not read, so a Pico bridge must use pin 70 (F-42) | runbook (developer route) |
| HDMI savings | nothing | designer |
| The I2S path off | nothing; the board's speaker socket is silent | owner (F-48) |
| SCLD 2 without the stock link and windows 2-7 | **Classic+\*:** `*mode 1`-`6` and the words that need them give J. The demos ask, christmas, dma, keys, motion, showcase and video, and the lab's examples written for modes 1-6, do not run on the FPGA. Mode 0 words and the gateway still work. **LeapNext:** nothing, unless P12.7 user windows are built | **owner** |
| No storage `c:` | LeapNext's file words (`LOAD`, `SAVE`, `FILES`, `OPEN`...) give their device error; LeapNext has no tape (OD13), so it could keep nothing | **owner** |

## 8. Suggested order for F12+ (I; the order and the board are the owner's and the next designer's)
1. **Stage A, on the Tang Nano 20K, lean build: LeapNext's boot set.** That is A (display, one picture is enough), B, C, D, and E with commands 1, 2, 4, 5 and 10 only. It gives the first measured SCLD 2 figure and the burst controller's timing. LeapNext's `tests/leapnext.mjs` boot and typed checks then run on the board (F-58). Its cells decide finally whether stage B could fit the 20K.
2. **Stage B:** commands 7, 8 and 11, questions `$80`-`$84`, two pictures and the camera, sprites. That completes LeapNext's set.
3. **Stage C** (Classic+\*): the watch and stock link, the screen doors, windows 2-7, commands 3, 6 and 9.
4. Storage `c:`, then the network.

Stages B and C go on the larger board unless stage A's measured cells come in well under the low estimate.

## 9. Larger boards (`FPGA_ARCHITECTURE.md` 4.2's candidates; figures checked 2026-12-20 on the makers' or reporters' pages)

| Board | FPGA | LUT4 | Block RAM | RAM | HDMI, SD | Tools | Price | Verdict |
|---|---|---|---|---|---|---|---|---|
| Tang Nano 20K (ours) | GW2AR-18 | 20,736 | 46 (828 kbit) | 8 MB SDRAM in the package, **32 bits wide** | yes, yes | Gowin Education (V, we use it) | about US$30 | too small for the whole machine (this study) |
| **Tang Console 60K** (dock with the Mega 60K module) | GW5AT-LV60PG484A | **59,904** | **118 (2,124 kbit)** | 512 MB DDR3 (16-bit) on the module; **two 40-pin headers for an SDRAM module** | HDMI out, microSD (4-bit SD or SPI) | Gowin Education 1.9.11.03 or later builds the 60K (C, NanoMig's README; we have 1.9.11.03) | **US$69; US$89 to 139 in bundles with the SDRAM module and other parts** (C, launch pricing; current price not checked) | **recommended**: 2.9 times the LUTs, the same tools and vendor, HDMI and SD on the board. Retro FPGA projects run on it, for example NanoMig (C) |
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
- Nothing was synthesised for SCLD 2. Every SCLD 2 cell figure is I, expected to be wrong by half either way (the study's own warning). Sections 0 and 6 rest on the middle estimate.
- The lean build was not loaded on a board (V that it builds, U that it boots; `budget-by-module.md`).
- The arbiter at 8x, the burst scheduler's timing in `clk_sd`, and the microcoded engine are not designed.
- The packing ratio at 12,000+ cells is U.
- LeapNext's suite was not run, and LeapNext was not built. Its needs come from reading its source at HEAD of 2026-12-19, and they will grow with its steps 8-13: `WHEN ERROR`, `PLAY` and user windows (P12.7), which would add K.
