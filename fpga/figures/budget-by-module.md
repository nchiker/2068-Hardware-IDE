# Budget by module: what the 8,6xx cells are, and what a lean build drops (Task 0, 2026-12-20)

Marks: **V** measured (Gowin 1.9.11.03, one build, one seed, clean-enough tree), **C** calculated from V figures, **E** estimated, **U** unknown.
Source of the per-module table: Gowin's synthesis report `out/fpga/build/ts/impl/gwsynthesis/ts_syn_resource.html` of the 976c8e2 build (F6, the published bitstream; V).
The lean figures are from `node fpga/build/build.mjs ts --lean` (V, this task). The default build was rebuilt once from this task's tree to show the build switch changes nothing in it (below).

## Steps (the one budget table; each step's builder adds its measured row in the step's commit)

Sizing rule (`fpga/PLAN.md`): a claim about fit, a ceiling or buying a board rests on **V** figures only. **I**/**E** figures choose what to measure next, and a document quoting one repeats its mark. Other documents link here and do not copy these numbers.

| Step | Measured (V): cells / registers / BRAM / worst setup slack | Estimate (I), added cells | Where the estimate comes from |
|---|---|---|---|
| Stock + HDMI sound (F6, the default build) | 8,653 to 8,732 / 4,742 / 26 of 46 / 1.338 ns (976c8e2) and 1.826 ns (rebuilt) | none | measured, above |
| Lean build (`ts --lean`) | 6,911 / 3,421 / 24 / 1.505 ns (function not run) | none | measured, above |
| F7 ROM sets (part 3 of 6 built: boot ROM, map, latch, hand-over, SD pins; no report lines yet) | 8,996 / 4,838 / **29 of 46** / 2.388 ns setup, 0.205 ns hold, 0 violations (part 3, 2026-12-20; +343 cells and +3 BRAM over the rebuilt default's 8,653 / 26; Gowin noise about 100; **the total will grow in part 4**: ts_romctl's name, image-counter and banks registers have no reader yet and Gowin trims them, see the F7 part 3 section below) | 500 to 800 cells (the runbook said 350 to 600), 3 BRAM (2 in the brief; 3 by F-73 after the boot program measured 5,275 bytes, V, against 4,096) | `fpga/F7_BRIEF.md`, `docs/RUNBOOK_FPGA_ADVANCED.md` |
| F8 register pair, command hardware, doors | not yet | 500 to 800 | `docs/RUNBOOK_FPGA_ADVANCED.md` |
| F9 added memory and DMA | not yet | 700 to 1,100 | `docs/RUNBOOK_FPGA_ADVANCED.md` |
| Engine core (SCLD 2 drawing engine, alone in Gowin, no board) | not yet (the cheap measurement that decides the fit question; brief `fpga/ENGINE_BRIEF.md`, F-67 to F-72, not built) | none made; the fit study's share for this scope is about 800 to 1,300 (I, its row E items), row E as a whole 1,100 to 2,400 (I) | `fpga/SCLD2_FIT.md` sections 2 and 11 |
| SCLD 2 stages (LeapNext's set; the whole SCLD 2) | not yet | 3,200 to 5,900; 4,100 to 7,600 | `fpga/SCLD2_FIT.md` (paper study, audited) |
| **Ceiling** | NextNano, a larger machine, on this chip: 14,363 cells, 5,778 registers, 36 of 46 BRAM, 85% of slices (**C**, NextNano's level, from its published build) | | `fpga/figures/nextnano.md` |

**Our own limit is unmeasured.** NextNano's level shows a Gowin build of that size can exist on this chip; our design's packing may stop lower (the audit used about 13,000, an estimate). Only builds of our own steps, added row by row above, will tell.

**How to read a cell.** A "cell" is the budget's unit: LUT4 + ALU + 6 x RAM16 (a RAM16 counts as 6; `fpga/figures/nextnano.md`). Every number in the per-module table is the module's **own** cells (its children are separate rows), so the rows add up to the report's total. Synthesis total of 976c8e2: 7,152 LUT + 1,144 ALU + 55 x 6 RAM16 = **8,626** (V); place and route then reports **8,732** (V; the 106 cells are packing, and a rebuild moves it by about 100: the same tree built now gives 8,653 with the same 4,742 registers). Block RAM is counted separately.

## Whole design, full and lean

| | Default (976c8e2, V) | Default rebuilt now (V) | Lean (V) | Lean saves (C) |
|---|---|---|---|---|
| Logic cells, place and route | 8,732 | 8,653 | **6,911** | 1,742 (20%) |
| of which LUT / ALU / RAM16 | 7,132 / 1,270 / 55 | 7,053 / 1,270 / 55 | 5,872 / 733 / 51 | |
| Registers | 4,742 | 4,742 | **3,421** | 1,321 (28%) |
| Block RAM | 26 of 46 | 26 | **24** of 46 | 2 |
| Slices (CLS) | 5,985 (58%) | 5,953 (57%) | **4,672 (45%)** | 1,281 |
| Worst setup slack (any clock) | 1.338 ns | 1.826 ns | 1.505 ns | the worst path moves with the placement (the two builds' worst paths are both clk_mach to clk_sd); nothing is faster or slower by design |
| Worst hold slack | not recorded | 0.207 ns | 0.074 ns | |
| Setup / hold violations | 0 / 0 | 0 / 0 | 0 / 0 | |
| Fmax clk_mach (needs 28.223 MHz) | | 37.142 MHz | 37.139 MHz | |

The default rebuilt from this task's tree has exactly the registers (4,742), ALUs (1,270), RAM16 (55) and block RAM (26) of 976c8e2; only LUTs differ (7,053 against 7,132: Gowin's packing varies run to run). The switch is a Verilog define `LEAN`; with it off the sources compile to the same logic (`ts_keys` has a parameter `SECOND` = 1, `ts_readback` a parameter `LEAN` = 0, and the tape player instance is under `ifdef`).

## F7 part 3, measured (2026-12-20, V; the default build `node fpga/build/build.mjs ts` with the boot ROM, `ts_romctl`, `ts_spi`, the bank-2 port and the outside-port interface wired)

Total: **8,996 cells** (7,396 LUT + 1,270 ALU + 55 x 6 RAM16), 4,838 registers, **29 of 46 block RAM**, 6,145 slices, 0 setup and 0 hold violations, I/O in the cell 117 of 117 (`iobcheck`). Worst setup slack **2.388 ns** (clk_mach to clk_sd, `run_m_1` to the SDRAM data enable), worst hold slack **0.205 ns**; Fmax clk_mach 40.510 MHz (needs 28.223), clk_sd 154.619 MHz (needs 112.892). Against the rebuilt default (8,653 / 4,742 / 26): **+343 cells, +96 registers, +3 block RAM** (the step's limit is +900 cells and +3 block RAM; the boot ROM is exactly 3 blocks: `ts_bootrom` written once as three 2K x 8 arrays, the form F5 part 3b found Gowin keeps to the block count, so the one-array form and its fallback were never run).

Own cells and registers from Gowin's per-module report (`ts_syn_resource.html`), registers / LUT / ALU / BSRAM: `ts_romctl` 39 / 74 / 0 / 0, `ts_spi` 38 / 38 / 0 / 0, `ts_bootrom` 2 / 0 / 0 / **3**, `ts_board_mem` (the source select) 2 / 5 / 0 / 0, `ts_sdram_port` 243 / 108 / 61 / 0 (no per-module baseline for it was recorded before F7, so its growth is not separable; the bank-2 fields add a 21-bit address register, a 2-bit bank register and a write-source mux, I), `ts_machine`'s interface adds no cell of its own that Gowin lists apart. **Not yet a figure of the whole of F7:** `ts_romctl`'s name (64 registers), the image counter (45) and `banks` (8) drive only the report, which part 4 adds, so Gowin removes them from this build; their cost (about 120 registers and 60 to 100 cells, I) arrives with part 4's report sources. The boot program's 5,571 bytes sit in the boot ROM's three blocks (2.1 of the brief).

## Groups, with NextNano beside them

Ours is the 976c8e2 report (V) with the lean build's own cells (V) and the rebuilt default (V) for the saving; NextNano is `fpga/figures/compare-nextnano.md` and `nextnano-modules.tsv` (V, its own Gowin report; cells there are LUT + ALU, plus 6 x RAM16 where it has them).

| Group | Ours, 976c8e2 (cells; regs; BRAM) | Default rebuilt | Lean | Lean saves | NextNano, same function (cells; regs; BRAM) |
|---|---|---|---|---|---|
| Z80 | 2,378; 584; 1 | 2,340 | 2,327 | 13 (noise) | `z80n` incl. microcode, ALU: 3,435 (3,294 + 141); 418 regs; 0 BRAM; 1 multiplier. A bigger CPU (adds the Next's extra instructions); ours is a plain T80 |
| Video | 179; 168; 1 | 177 | 173 | 4 | `ula_mod` 402 (365 + 37) + `timing_mod` 163 (131 + 32) + HDMI framer 108 (98 + 10, 2 BRAM): 673; 320 regs. Not the same job: its ULA is the Next's, its framer scales to 720x576p |
| Sound | 742; 594; 0 | 769 | 699 | 70 (the peak counter of the report and the AUD sampler) | one AY (`psg0`) 452 (415 + 37), 270 regs; Turbosound with 3 AYs 1,618 (1,414 + 204), 905 regs; mixer 42; Soundrive 65; I2S 46 (25 + 21) |
| Memory and machine glue | 538; 574; 20 (ROM 12, display RAM 8) | 540 | 381 | 159 (the SDRAM port's counters) | `u_sdram` 571 (454 + 117), 571 regs (SDRAM controller with a 4-way cache); bank 5 and 7 RAM 12 BRAM; the Next's glue in `zxnext` itself 2,291 + 47 + 8 RAM16 (a lot more machine, E for the share that is comparable) |
| Keys | 911; 637; 3 | 898 | 533 | 365 | `usb_kbd` + companion + HID + sysctrl: 471 (343 + 128), 426 regs; 0 BRAM. No membrane scanner counted there |
| Tape | 671; 324; 0 | 648 | 0 | 648 | no module of its own in the Next's list (`nextnano-modules.tsv`); how it loads tapes was not looked at (U) |
| Report and debug | 1,802; 1,391; 1 | 1,770 | 1,379 | 391 | none in the list (closest: `sysctrl` 53, 35 regs). The report is ours only |
| HDMI | 1,405; 470; 0 | 1,405 | 1,351 | 54 (the HD counters inside `ts_hdmi`, no longer read) | `hdmi_inst` 956 (822 + 86 + 8 x 6 RAM16), 518 regs (3 TMDS encoders 230, data encoder 541 + 26); framer counted in Video |
| **Total** | **8,626** (V; PnR 8,732) | 8,547 (PnR 8,653) | **6,843** (PnR 6,911) | **1,704** (PnR 1,742) | **14,363** (V) |

The group of a module is my reading of what it does (the Gowin report has no groups): the clock check `u_rst` is in "report and debug" because the owner's challenge counted it there, though it also gates `run` (it cannot go in a lean build as it is). `ts_top`'s own 16 cells and the memory map, interrupt, ports and contention are in "memory and machine glue".

## The transfer path: `u_x` (341 cells)

`u_x` is `ts_xfer_m` inside `ts_readback` (`fpga/rtl/board/ts_xfer_m.v`): the machine side of the report's toggle handshake. The crystal's report sequencer sets a source number and toggles `req`; `u_x` copies that source's value (one of 22 slots of 40 bits, `mvals`) into the 40-bit register `xfer`, or reads one byte of display RAM for the screen dump, then toggles `ack`. Its 341 LUTs are a **22-to-1 multiplexer 40 bits wide**; the file's own estimate of "about 100 cells (guess)" was low by three times (V against E). 44 registers, no block RAM. Report values are, in this build, mostly zero-padded counters, so the multiplexer is wide because the values are many, not because they are wide. In the lean build 17 of the 22 slots are constant 0 and the multiplexer is 140 cells (V): it is not removed but shrinks by 201, which is in the "report and debug" saving.

## What the lean build drops (one switch, three groups)

`node fpga/build/build.mjs ts --lean` (define `LEAN`; out folder `out/fpga/build/ts_lean/`). Nothing is deleted from the sources: the default build still contains everything. One Gowin build with all three off: **6,911 cells (from 8,653), 3,421 registers (from 4,742), 24 block RAMs (from 26)** (V). The three were not built one at a time, so the split below is read from the per-module report of the two builds (C: it is exact per module, but a counter that vanishes in another module, such as the SDRAM port's, is put with the group that made it unread):

| Dropped or shrunk | What it does in the build | Cells saved (C, from the per-module report) | Registers | Notes |
|---|---|---|---|---|
| Tape player (`u_tape`) | `ts_tape` replaced by tie-offs: EAR stays 0, tape frames are taken and dropped (`tape_ready` 1), the SDRAM port's second user is idle | 648 (`u_tape`, 976c8e2: 671); the SDRAM port's own saving is counted in the last row | 324 | Loading a tape from the PC and the PLAY/STOP/CLR frames stop working in this build; the SD card route (the advanced runbook) must supply the tape |
| Second key decoder (the Pico's pin 71: `rx1`, `fr1`, part of the table lookup) | pin 71 is not read | 365 for the whole `u_keys` group: `rx1` 28 + 33 regs, `fr1` 163 (1 BRAM), the lookup `hid` 398 down to 281, the wrapper 80 down to 24, `fr0` 158 down to 144 | about 270 | the PC's pin 70 and the membrane stay; **a Pico or USB bridge in the F-42 plan would have to put its frames on pin 70, or the switch is off** |
| Report counters beyond a few | the per-second counters `u_st` (136 cells, 269 regs) and four HDMI samplers `u_xs`, `u_xa`, `u_xu`, `u_xo` (24 + 24 + 20 + 20) are not built; the transfer path `u_x` shrinks from 341 to 140 LUT because 17 of its 22 slots are 0; the counters they read in the SDRAM port (`port` 159 down to 46 cells with the tape's share, `eng` 142 down to 100), in `ts_audio` (peak, 16 regs and 21 ALU fewer) and in `ts_hdmi` (its ALU 72 down to 11) are no longer read and go too. Kept: FRAMES, CRC, PC, KEYS, the dump header, the clock check | report group 391, SDRAM port and engine about 155, sound 70, HDMI 54: about 670 together (C; it includes the tape's share of the port) | about 590 | RD, WR, REF, GAP, LATE, AUD, PEAK, HID, KERR, SUM, LEN, TERR, PLAY and the four HD lines read 0 in a lean build: the board checks that use them (`HD AS`, `RD`, `LATE`) are for the full build |

The three rows add to about 1,700 (648 + 365 + 670 = 1,683) against the measured whole of 1,704 in synthesis cells (V; PnR 1,742).

Not dropped, and why: the report sequencer `u_rep` (683 + 291 + 1 BRAM) and its UART (the text template; a smaller report is a redesign, not a switch); the clock check `u_rst` (121 + 3 x 93-bit frequency counters; it gates `run`, and the stop rule on `CLOCK BAD` needs it); `u_crc` (96 + 64 regs; the stock check "Classic CRC DF0E1EB8 at frame 199" needs it); the HDMI sender (1,351; sound over the cable is wanted).

## Per-module table (Gowin synthesis, 976c8e2; own cells of each module; lean column from the lean build)

Cells = LUT + ALU + 6 x RAM16. "Lean" is the same module's own cells in the lean build (0 = not built). Because Gowin's counts move by a few cells from run to run, differences under about 50 per module are noise (the Z80 core 1,880 against 1,831 LUT is the same logic).

| Module | Does | LUT | ALU | Regs | BRAM | RAM16 | Cells | Lean |
|---|---|---|---|---|---|---|---|---|
| **Z80** | | | | | | | | |
| &nbsp;&nbsp;&nbsp;&nbsp;u_cpu | Z80 wrapper (clock stop, bus) | 39 | 0 | 12 | 0 | 0 | **39** | 39 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u0 | T80s Z80 core | 1880 | 78 | 572 | 1 | 0 | **1958** | 1909 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;mcode | T80 microcode | 293 | 0 | 0 | 0 | 0 | **293** | 292 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;alu | T80 ALU | 9 | 7 | 0 | 0 | 0 | **16** | 15 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Regs | T80 register file (RAM16) | 0 | 0 | 0 | 0 | 12 | **72** | 72 |
| **Video** | | | | | | | | |
| &nbsp;&nbsp;&nbsp;&nbsp;u_video | screen and attribute fetch, pixel out | 58 | 4 | 71 | 0 | 0 | **62** | 57 |
| &nbsp;&nbsp;dbl | line doubler and line buffer (1 BRAM) | 92 | 7 | 97 | 1 | 3 | **117** | 116 |
| **Sound** | | | | | | | | |
| &nbsp;&nbsp;&nbsp;&nbsp;u_ay | AY port glue | 12 | 0 | 22 | 0 | 0 | **12** | 11 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_jt49 | JT49 sound chip (3 tone, noise, envelope) | 142 | 9 | 181 | 0 | 0 | **151** | 149 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_cen | JT49 clock enable | 6 | 0 | 5 | 0 | 0 | **6** | 6 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_chA | JT49 tone A | 40 | 0 | 13 | 0 | 0 | **40** | 51 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_chB | JT49 tone B | 41 | 0 | 13 | 0 | 0 | **41** | 40 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_chC | JT49 tone C | 37 | 0 | 13 | 0 | 0 | **37** | 39 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_ng | JT49 noise | 9 | 0 | 19 | 0 | 0 | **9** | 9 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_div | noise divider | 15 | 0 | 6 | 0 | 0 | **15** | 13 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_envdiv | envelope divider | 33 | 15 | 17 | 0 | 0 | **48** | 48 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_env | envelope | 21 | 0 | 14 | 0 | 0 | **21** | 21 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_exp | level table | 15 | 0 | 8 | 0 | 0 | **15** | 15 |
| &nbsp;&nbsp;u_aud | audio mixer, I2S, DSP multiply, peak | 151 | 196 | 283 | 0 | 0 | **347** | 297 |
| **Memory and machine glue** | | | | | | | | |
| ts_top | top glue (reset hold, LED beat) | 16 | 5 | 11 | 0 | 0 | **21** | 20 |
| &nbsp;&nbsp;u_m | machine top | 101 | 0 | 16 | 0 | 0 | **101** | 103 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_vclock | video clock and counters (SCLD) | 32 | 0 | 20 | 0 | 0 | **32** | 34 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_contend | contention | 20 | 0 | 6 | 0 | 0 | **20** | 20 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_irq | interrupt | 5 | 0 | 1 | 0 | 0 | **5** | 5 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_ports | ports and SCLD registers | 10 | 0 | 21 | 0 | 0 | **10** | 6 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_mem | memory map and banking | 46 | 0 | 10 | 0 | 0 | **46** | 46 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_disp | display RAM (16K, 8 block RAMs) | 0 | 0 | 0 | 8 | 0 | **0** | 0 |
| &nbsp;&nbsp;mem | membrane matrix scanner | 1 | 0 | 1 | 0 | 0 | **1** | 1 |
| &nbsp;&nbsp;&nbsp;&nbsp;rom | ROM 24K (12 block RAMs) | 0 | 0 | 1 | 12 | 0 | **0** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;port | SDRAM port (two users, counters) | 98 | 61 | 229 | 0 | 0 | **159** | 46 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;eng | SDRAM engine | 93 | 50 | 258 | 0 | 0 | **143** | 100 |
| **Keys** | | | | | | | | |
| &nbsp;&nbsp;u_keys | key wrapper (reset pulse, counters, OR of the two pins) | 66 | 14 | 47 | 0 | 0 | **80** | 24 |
| &nbsp;&nbsp;&nbsp;&nbsp;rx0 | serial receiver, pin 70 (PC) | 28 | 0 | 33 | 0 | 0 | **28** | 28 |
| &nbsp;&nbsp;&nbsp;&nbsp;rx1 | serial receiver, pin 71 (Pico) | 28 | 0 | 33 | 0 | 0 | **28** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;fr0 | frame parser, pin 70 | 127 | 31 | 130 | 1 | 0 | **158** | 144 |
| &nbsp;&nbsp;&nbsp;&nbsp;fr1 | frame parser, pin 71 | 132 | 31 | 130 | 1 | 0 | **163** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;hid | USB-key table lookup (shared) | 386 | 12 | 195 | 1 | 0 | **398** | 281 |
| &nbsp;&nbsp;&nbsp;&nbsp;mem | membrane matrix scanner | 29 | 15 | 69 | 0 | 2 | **56** | 56 |
| **Tape** | | | | | | | | |
| &nbsp;&nbsp;u_tape | tape player (bytes from the PC, pulses, SDRAM user 2) | 591 | 80 | 324 | 0 | 0 | **671** | 0 |
| **Report and debug** | | | | | | | | |
| &nbsp;&nbsp;u_rst | clock check, run, S1 reset (crystal side) | 68 | 53 | 85 | 0 | 0 | **121** | 120 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_gate | one-second gate and secs/resets counters | 30 | 31 | 35 | 0 | 0 | **61** | 60 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_fm | frequency counter, machine clock | 42 | 0 | 93 | 0 | 0 | **42** | 47 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_fi | frequency counter, crystal | 45 | 0 | 93 | 0 | 0 | **45** | 47 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_fp | frequency counter, pixel clock | 42 | 0 | 93 | 0 | 0 | **42** | 46 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_la | PLL A lock-loss counter | 7 | 13 | 18 | 0 | 0 | **20** | 20 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_lb | PLL B lock-loss counter | 7 | 13 | 18 | 0 | 0 | **20** | 20 |
| &nbsp;&nbsp;u_rb | report chain glue | 1 | 31 | 32 | 0 | 0 | **32** | 32 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_crc | frame CRC (CRC32 over the picture) | 96 | 0 | 64 | 0 | 0 | **96** | 95 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_xs | sampler, HDMI samples | 1 | 23 | 88 | 0 | 0 | **24** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_xa | sampler, HDMI ACR | 1 | 23 | 88 | 0 | 0 | **24** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_xu | sampler, HDMI underruns | 1 | 7 | 16 | 0 | 2 | **20** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_xo | sampler, HDMI overflows | 1 | 7 | 17 | 0 | 2 | **20** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_st | per-second counters (RD, WR, REF, AUD, GAP, PEAK, AS, ACR) | 1 | 135 | 269 | 0 | 0 | **136** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_x | transfer path: 22 x 40-bit report values into one register (ts_xfer_m, machine side of the handshake) | 341 | 0 | 44 | 0 | 0 | **341** | 140 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_slip | sampler, line slip | 2 | 7 | 17 | 0 | 2 | **21** | 21 |
| &nbsp;&nbsp;&nbsp;&nbsp;u_rep | report sequencer, text template, field table (1 BRAM) | 683 | 12 | 291 | 1 | 0 | **695** | 690 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;u_tx | UART transmitter | 42 | 0 | 30 | 0 | 0 | **42** | 41 |
| **HDMI** | | | | | | | | |
| &nbsp;&nbsp;u_hxs | audio sample crossing into the pixel clock | 2 | 0 | 21 | 0 | 0 | **2** | 2 |
| &nbsp;&nbsp;&nbsp;&nbsp;g_hdmi.hd | ts_hdmi: packets, FIFO, ECC, data islands | 789 | 72 | 404 | 0 | 32 | **1053** | 1006 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;enc_b | TMDS encoder blue | 90 | 34 | 15 | 0 | 0 | **124** | 111 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;enc_g | TMDS encoder green | 76 | 34 | 15 | 0 | 0 | **110** | 123 |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;enc_r | TMDS encoder red | 82 | 34 | 15 | 0 | 0 | **116** | 109 |
| &nbsp;&nbsp;out | dvi_out (serialiser pins, OSER10 hard cells) | 0 | 0 | 0 | 0 | 0 | **0** | 0 |

Block RAM in this build (26): ROM 12, display RAM 8, key tables 3 (`fr0`, `fr1`, `hid`; the lean build has 1), line buffer 1, T80 microcode 1 (`u0`), report template 1 (`u_rep`). One multiplier (DSP, `u_aud`). Hierarchy names above are the module instance names; `g_hdmi.hd` is `ts_hdmi` (the generate block name).

## Not measured

- Each of the three drops alone (one build each): only the three together were built, as asked. The split is C.
- Place-and-route per module (Gowin reports totals only; the per-module figures are the synthesis report's, 106 cells lower in total).
- Seeds: one seed each; the default's rebuild shows about 80 cells of noise in LUTs.
- The lean build was not loaded on the board (no board work in this task) and not run in a simulator beyond the Verilator lint of `ts_top` (it compiles with `LEAN` off in the tests; the lean form is only synthesised): its function (boots, shows, plays sound) is **U**. The report's line values in it are zeros as described.
- The SCLD 2 estimate (4,850 to 6,450) is E, from `docs/FPGA_ARCHITECTURE.md`; it has not been built.
