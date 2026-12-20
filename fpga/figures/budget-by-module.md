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
| F7 ROM sets (parts 0 to 4 built, part 5 measured: boot ROM, map, latch, hand-over, SD pins, serial image frames, the menu return, the ROM, IMG and P71 report lines) | 9,534 / 5,054 / **29 of 46** / 1.411 ns setup, 0.205 ns hold, 0 violations (part 5, 2026-12-20; **+881 cells, +312 registers, +3 BRAM** over the rebuilt default's 8,653 / 4,742 / 26, against the step limit of +900 cells and +3 BRAM: 19 cells of margin, and Gowin's noise is about 100; the whole of F7, nothing trimmed; see the F7 section below) | 500 to 800 cells (the runbook said 350 to 600), 3 BRAM (2 in the brief; 3 by F-73 after the boot program measured 5,275 bytes, V, against 4,096) | `fpga/F7_BRIEF.md`, `docs/RUNBOOK_FPGA_ADVANCED.md` |
| F8 register pair, command hardware, doors | part 0 (V, synthesis only, `fpga/sim/board/rom9_trial.v`, one run): **the 9-bit ROM trial (note for F10, nothing in F8 uses it): 24K of ROM with a 9th bit per byte takes 14 BSRAM + 9 LUT, not 12** (the same trial with 8 bits: 12 BSRAM + 8 LUT); so a door-tag bit costs +2 BSRAM and is not free. **Part 1, skeleton** (V, Gowin synthesis only, `run syn`, one run, 2026-12-20, `fpga/figures/src/scripts/f8_trial.mjs skeleton`, own folder `out/fpga/build/f8trial/skel/`, sources from the repository): whole machine 9,910 cells (8,367 LUT + 1,213 ALU + 55 x 6 RAM16) / 5,149 registers / **30 of 46 BSRAM**, against the same recipe's F7 synthesis of 9,424 / 29: **+486 cells, +1 BRAM** (the skeleton limit is 600; the step line is +1,100 and +1). Own cells, registers / ALU / LUT / BSRAM: `ts_gw` (pair, registers, q34, clear sequencer, door-switch state) **71 / 0 / 157 / 0** + `ts_gw_store` 0 / 0 / 0 / **1** (exactly one block, as F-79 wants; limit 200 cells and 63+8 flops: 71 flops is at the limit), `ts_doors` **21 / 0 / 200 / 0** (limit 350), `ts_machine` itself 16 -> 21 registers and 153 -> 269 LUT with its children's changes (`ts_contend` 23 -> 19, `ts_ports` 11 -> 16, `ts_mem` 41 -> 59, `ts_cpu` wrapper 40 -> 34 LUT): hooks about 130 (limit 150), `ts_romctl` 435 -> 439 LUT (F7+10 allowed). **Deviation from the brief's staging:** `ts_doors` is the full implementation in part 1, not a stub (a stub's outputs would be pruned by synthesis and the figure would say nothing); the 4-bit pair code and 3-bit letter register stand for the brief's wider registers. The I/O-T1 snoop is also in part 1. **Mid review notes (fresh Opus, `fpga/F8_MID_REVIEW.md`):** `ts_doors`' 21 registers exclude `ENT` (16 flops and its incrementer), which nothing read in the skeleton (the GW line is part 5), so synthesis pruned it: part 5's figure adds it; the hooks' about 130 counts `ts_machine` and its children only: `ts_board_mem`/`ts_sdram_port` (the `ov_addr` mux, `rd_b2`) measured 130 + 91 LUT against F7's 118 + 108 (net within Gowin's noise of about 100) and `ts_gateway`'s `ov_page` adder shows no own cells, so part 5 lists them with the hooks; the 9-bit trial is Gowin's **inference** from a `reg [8:0]` array (the netlist is encrypted, so which block shapes it chose is not visible): an explicit 2K x 9 block primitive was not tried, so +2 BSRAM is the inferred cost, not a proven one (F10 tries the primitive before counting it). **Part 5, the full build** (V, Gowin synthesis + place and route, `node fpga/build/build.mjs ts`, one run, 2026-12-20, `out/fpga/build/ts/`, the F7 baseline per module from the same recipe on the commit before part 1, `fpga/figures/src/scripts/f8_trial.mjs skeleton` in a worktree): **9,858 cells** (8,168 LUT + 1,360 ALU + 55 x 6 RAM16), **5,166 registers**, **30 of 46 BSRAM**, 6,651 slices, 0 setup and 0 hold violations; against F7's 9,534 / 5,054 / 29: **+324 cells, +112 registers, +1 BRAM** (step line +1,100 and +1: inside). Timing: worst setup slack **1.603 ns** (clk_mach to clk_sd, `run_m` to the engine's `dq_oen`: the SDRAM port's own path, not F8's; the floor is 0.3), worst hold slack 0.319 ns (clk27, `u_rst/u_lb`, not F8's); clk_mach alone: Fmax 33.27 MHz against 28.22 needed (about 5.4 ns of slack), 18 levels: **the same-fetch path is inside that, nothing relaxed**. Own cells (LUT + ALU) / registers / BSRAM, F7 baseline to F8 build: `ts_gw` 157 / 71 / 0 (limit 200) and `ts_gw_store` 0 / 0 / **1** (exactly one block); `ts_doors` 188 + 15 = **203** / 37 / 0 (limit 350; the 37 is the skeleton's 21 plus ENT's 16); `ts_romctl` 316 -> 311 LUT, **-5** (limit F7+10); `ts_report` + `ts_xfer_m` + `ts_readback` own: 711 + 449 -> 725 + 494 LUT, **+59** (limit F7+100: the GW line's four fields, 4 new sources); **hooks, counted as F-79 says (ENT is in `ts_doors`; the xy flop, the board side and the merge counted): `ts_machine` itself 135 -> 312 LUT, 0 -> 8 ALU = +185 cells and 16 -> 22 registers, `ts_cpu` +4, `ts_mem` +5, `ts_ports` +12, `ts_contend` +2, `ts_sdram_port` +9, `ts_board_mem` own +0, the `ts_top` merge +0 (it shows in `ts_machine` above): about +217, over the limit 150 by about 67: F-79's stop, `fpga/stuck/F8-1.md`; decided by F-89: the hooks' limit is now **230**, an estimate miss (brief 75 to 135, I), no cut, no rebuild.** Sum of the module changes about 631 (limit 810): inside. Of the +217, +134 was already in the skeleton (part 1: 135 -> 269) and **+43 came in parts 2 and 3** (the snoop's classes and the xy flop, the M1 and M4 changes, the same-fetch events: which of them is not attributed here, I). Nothing was pruned (the run is the full build). Build file `out/fpga/build/ts/impl/pnr/ts.fs` (7,262,008 bytes, stamp `A37FED4F`: its sources equal 958e495's RTL, checked file by file by the end review); part 6's board checks ran on it unchanged (F-89), and the board reports that stamp. **End review note (`fpga/F8_END_REVIEW.md`):** every figure above from part 5 was read again in `out/f8-gowin.log`, `ts.rpt.txt`, `ts.tr` and `ts_syn_rsc.xml` (V): equal. The F7 per-module baseline of part 5 (`ts_machine` 135 LUT) is a full-build figure from a worktree whose report was not kept; part 1's skeleton used a synthesis-only F7 baseline (`ts_machine` 153), so the "+134 already in the skeleton" mixes the two recipes (about +116 on part 1's own baseline). The whole machine grew +324 while the listed modules grew about +631, so about 300 cells left other modules or the packing (not attributed, I); the total binds (F-79). **The F8-fix rebuild and the stamp (F9 mid review, `fpga/F9_MID_REVIEW.md` 3; V, `node fpga/build/build.mjs ts` in worktrees, one run each, 2026-12-20):** the same RTL with three report stamps (`TS_GIT`, the only input that differs; the boot fix changes block-RAM contents only): stamp `A37FED4F` (this row) 9,858; `218A3180` (commit 218a318) **9,873** (8,183 LUT + 1,360 ALU + 55 x 6 RAM16); `7D5B919F` (7d5b919 plus the fix uncommitted, the bitstream on the board since the fix, `out/fpga/f8fix/ts.fs`) **10,038** (8,350 LUT + 1,358 ALU + 55 x 6), the F9 builder's figure reproduced to the cell; 5,166 registers and 30 BSRAM in all three, 0 setup and 0 hold violations. Synthesis own LUT + ALU: 9,416 / 9,431 / 9,596. Gowin is deterministic; the spread of 180 sits in modules the stamp does not touch (`ts_xfer_m` 492-532, `g_hdmi.hd` 835-868, `ts_tape` 639-662, T80 `mcode` 263-278, `ts_gw` 157-181, `ts_machine` own 295-320), so one build's total is good to about ±90 and a module's own row to about ±25. **The F8 baseline from now on is 10,038** (the board's bitstream, and the larger). A tree without `out/fpga/keys.hex` builds without the HID key table (9,543 cells, 29 BSRAM, V, not a machine figure); `build.mjs` now writes the table itself. | 500 to 800 | `docs/RUNBOOK_FPGA_ADVANCED.md` |
| F9 added memory and DMA | part 1 (V, synthesis only, `fpga/figures/src/scripts/f9_trial.mjs skeleton`, one run each): **memory part, mapper and hooks: about +190 cells** against the F8 sources (a clean worktree of 7d5b919, same recipe), from the per-module reports: `ts_mapper` 56 LUT + 6 x RAM16 (36) = 92 (limit 150; 14 registers, no block RAM); hooks about +98 (`ts_machine` +22, `ts_mem` +25, `ts_doors` +27, `ts_sdram_port` +11, `ts_gw` +7, `ts_ports` +5, `ts_contend` +1; limit 100). The whole-machine totals (8,506 LUT + 1,228 ALU + 61 RAM16) are not a clean delta: the baseline worktree lacked the generated tables, which changed `u_hid` and `u0`. The DMA, the SDRAM kind 3 and the display FIFO are not built yet. **Mid review, the clean delta (V, `f9_trial.mjs skeleton` synthesis only, the baseline a worktree of 7d5b919 with the key table, three stamps each side, 2026-12-20; `fpga/F9_MID_REVIEW.md` 2):** whole machine (LUT + ALU + 6 x RAM16) F8 9,806 / 9,761 / 9,926 (stamps 0, `218A3180`, `7D5B919F`), F9 part 1 10,188 / 9,959 / 9,944: **memory part about +153 (median against median; the paired deltas are +382, +198, +18) against the skeleton total of 250**; registers 5,166-5,168 to 5,182 (+14 to +16); RAM16 55 to 61. Per module, median deltas: `ts_mapper` **92** (89 to 94; limit 150); hooks **about +54** (`ts_machine` own +32, `ts_mem` +20, `ts_sdram_port` +15, `ts_doors` +2, `ts_ports` -3, `ts_gw` -12, `ts_contend` 0, `ts_board_mem` 0; limit 100). The builder's single run (hooks +98) is inside that spread. Part 5's full build decides (F-79), measured the same way | 700 to 1,100 | `docs/RUNBOOK_FPGA_ADVANCED.md` |
| Engine 2 fills and copies (M2: the clear, box and copy commands in microcode, 256 colours, no covered cell; the bench `fpga-engine2`; Gowin on the real program, no board) | **E2_core 1,169 own cells synthesis (1,174 PnR-scaled): MET against the 1,200 line by 31 (26 scaled); under M2's stop of 1,270 by 101; unchanged from M1 in every module (0 cells added) / 1 block RAM / Fmax 51.444 MHz / ALU 77 / 0 setup and 0 hold violations** (V for the build, C for the scaled figure; one run, one seed, 2026-12-20; the program is 327 words of 512, the first program, so the M3 words are a projection (I) in the section below) | 730 to 950 (designer), 870 to 1,100 (reviewer); line 1,200, stop 1,270 | `fpga/ENGINE2_BRIEF.md` 8 M2, F-86; section "Engine 2 fills and copies (M2)" below |
| Engine 2 M3a (format: the program ROM 1,024 x 36 in 2 block RAMs, 10-bit PC, JMPD, BT/BF in their page; no hardware added; the "no hardware added" reference for M3b; Gowin on the M2 program reassembled, no board) | **E2_core 1,139 own cells synthesis (1,144 PnR-scaled): MET against the 1,200 line by 61; under the stop of 1,270 by 131 / 2 block RAMs (ROM alone: exactly 2) / Fmax 47.661 MHz / ALU 77 / 0 setup and 0 hold violations** (V for the build, C for the scaled figure; one run, one seed, 2026-12-20; the program is 334 words of 1,024) | 730 to 950 (designer), 870 to 1,100 (reviewer); line 1,200, stop 1,270 | `fpga/ENGINE2_BRIEF.md` 8 M3a, F-87; section "Engine 2 M3a (format)" below |
| Engine 2 M3b (the program: 16-colour paths, scroll, covered cells, lines, points, records, cursor and answers; **no hardware added**; Gowin on the real 940-word program, no board; **incomplete engine: commands 3, 6, 10, 11 and the questions are not built, and the hardware they need is not in this figure**) | **E2_core 1,139 own cells synthesis (1,144 PnR-scaled), the same to the cell as M3a: MET against the 1,200 line by 61; under M3a's +100 and the 1,400 stop; 2 block RAMs / Fmax 47.661 MHz / ALU 77 / 0 setup and 0 hold violations / no DSP** (V; one run, one seed, 2026-12-20; the ROM's contents are invisible to Gowin, so a program change cannot move this figure: it is the M3a hardware again). **End review (F-88): the complete engine is about 1,450 to 1,720 PnR-scaled (I), most likely between 1,500 and 2,200; item (1) about 14,290 to 14,600 (C on I)** | 730 to 950 (designer), 870 to 1,100 (reviewer); line 1,200, stop 1,270 | section "Engine 2 M3b (the program)" below, `fpga/figures/engine2-core.md` |
| Engine core (SCLD 2 drawing engine, alone in Gowin, no board) | **E_core 4,348 own cells synthesis (4,505 PnR-scaled) / 1,115 registers (E_core's own; 1,406 the whole build with the front and the wrapper) / 0 block RAM / 12.824 ns setup slack** (V for the build, C for the scaled figure; commit of this row's parent 2ba1d52 plus the Gowin-fix edit of `scld2_engine.v`; section "Engine core alone" below) | none (measured) | `fpga/figures/engine-core.md` |
| M0 packing build (Engine 2 part M0: the F7 machine plus the present engine core, front included, as dead weight with one input and one output; `fpga/figures/src/scripts/m0_build.mjs`) | **14,544 / 6,458 / 29 of 46 / 2.439 ns worst setup of the 25 worst paths, 0 setup and 0 hold violations** (V, one run, one seed, 2026-12-20; base build stamp 107b8b5F, the F7 machine, 9,534; **+5,010 cells**). **Meaning:** placed and routed at these clocks (28.224 MHz machine, 112.896 MHz SDRAM clock) with 0 violations anywhere, so this is a fit of an island: **N cells of this mix fit; a connected machine of N cells may stop lower (U); N is no lower bound on our ceiling and no fit claim rests on it.** Only a failure would bound the ceiling (from above); this did not fail. Section "M0 packing build" below | none (measured) | `fpga/ENGINE2_BRIEF.md` 8 M0 |
| Engine 2 skeleton (M1: the six fixed modules of `scld2_mc`, a random program, alone in Gowin, no board) | **skeleton 1,060 own cells synthesis (1,065 PnR-scaled), E2_core (skeleton + `scld2_pace`) 1,169 (1,174 scaled) / 516 registers whole build (E2_core's own 251) / 1 block RAM / Fmax 51.444 MHz, 0 setup and 0 hold violations** (V for the build, C for the scaled figures; one run, one seed, 2026-12-20; the brief's skeleton limit is 1,000 and `scld2_mc_alu` is over its limit of 420 at 463: **the step stops at M1**, `fpga/stuck/ENGINE2-1.md`; section "Engine 2 alone" below) | 620 to 845 (the designer's parts list), 760 to 990 (the reviewer's); limit 1,000 | `fpga/ENGINE2_BRIEF.md` 3 |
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

## F7, measured (2026-12-20, V; part 5: the default build `node fpga/build/build.mjs ts` with all of F7 wired: the boot ROM, `ts_romctl` with the serial part, `ts_spi`, the bank-2 port, the outside-port interface, the 87/88/89/8B frames, the S1 long press and the ROM, IMG and P71 report lines)

Total: **9,534 cells** (7,869 LUT + 1,335 ALU + 55 x 6 RAM16), 5,054 registers, **29 of 46 block RAM**, 6,457 slices, 0 setup and 0 hold violations, I/O in the cell 117 of 117 (`iobcheck`). Worst setup slack **1.411 ns** (clk_sd to clk_sd, `eng/ready` to the engine's row register enable: the SDRAM controller's own path, not an F7 one; the worst clk_mach to clk_sd path is 2.432 ns), worst hold slack **0.205 ns**; Fmax clk27 87.043 MHz (needs 27.000), clk_mach 37.057 MHz (needs 28.223), clk_sd 134.290 MHz (needs 112.892), clk_pix 65.102 MHz (needs 28.225). Against the rebuilt default (8,653 / 4,742 / 26): **+881 cells, +312 registers, +3 block RAM**. The step's limit is +900 cells and +3 block RAM, so the margin is 19 cells, less than Gowin's run-to-run noise of about 100; the part 3 trial (8,996, with the registers that had no reader trimmed) rose by 538 cells with part 4. Log: `out/f7-gowin-5.log`; timing `out/fpga/build/ts/impl/pnr/ts.tr`.

Own cells from Gowin's per-module report (`ts_syn_resource.html`), registers / ALU / LUT / BSRAM: `ts_romctl` **182 / 32 / 435 / 0** (part 3's trial said 39 / 0 / 74 with the name, image counter and banks trimmed; the brief's guess for the serial part and all was 210 to 350 cells in all, so this is about 150 over), of which `ts_spi` 38 / 0 / 38 / 0 (inside it), `ts_bootrom` 2 / 0 / 0 / **3**, `ts_board_mem` 2 / 0 / 6 / 0 (+ the ROM's 12 BSRAM in `rom`), `ts_sdram_port` 243-260 / 50-61 / 108-118 (its growth from F7 is not separable: no per-module baseline was kept before F7), `ts_keys` 71 / 37 / 73 with each pin's receiver 33 / 0 / 28 and frame parser (`ts_keyframe`) 140 / 31 / 151 and 1 BSRAM (x 2), `ts_readback` parts: `ts_xfer_m` 44 / 0 / 467 (the 34-slot, 40-bit multiplexer), `ts_report` 295 / 12 / 734 and 1 BSRAM (its template RAM is 1,024 bytes since F7: still one block), `ts_board_rst` 107 / 59 / 103 (with the S1 long counter, 26 bits). These per-module numbers are Gowin's own, before it merges logic across module borders, so they do not add up to the total. Where the cells went (I): `ts_xfer_m` and `ts_report` grew with the 12 new sources and the `s` kind; `ts_romctl` carries the 64-bit name, the 45-bit image counter, the serial writer and the refusal counting.

## Engine core alone (Gowin, 2026-12-20, V; `node fpga/figures/src/scripts/engine_build.mjs`, top `w_engine`, `GW2AR-LV18QN88C8/I7`, 35.431 ns, one run of 32 s, one seed)

Whole build (place and route): **5,228 cells** (3,453 LUT + 1,487 ALU + 48 RAM16 x 6), **1,406 registers**, **0 block RAM, 0 DSP** (the report lists neither), 3,264 slices (32%), 0 setup and 0 hold violations, worst setup slack **12.824 ns**, worst hold slack 0.317 ns, Fmax 44.235 MHz. Place and route is 182 cells (3.6%) over synthesis (5,046): the ratio 1.0361 is used for the scaled figures (C).

Own cells from Gowin's per-module report (`impl/gwsynthesis/engine_syn_resource.html`), registers / ALU / LUT / RAM16 / BSRAM; cells = LUT + ALU + 6 x RAM16. The estimate column is the fit study's (`fpga/SCLD2_FIT.md` section 2, row E and D; I):

| Module | Registers | ALU | LUT | RAM16 | BSRAM | Own cells | Estimate beside it (I) |
|---|---|---|---|---|---|---|---|
| `scld2_engine` (control, box, colours, port mux, answers, cursor) | 293 | 82 | 812 | 0 | 0 | **894** | control 150 to 300 |
| `scld2_rect` (fills, copies with funnel and pieces, pixel path, record copies, scroll) | 544 | 987 | 1,761 | 0 | 0 | **2,748** | rectangle mover with clip 300 to 400 plus masks 100 to 200 |
| `scld2_line` | 146 | 123 | 269 | 0 | 0 | **392** | 150 to 250 |
| `scld2_point` (with the one-entry record cache) | 101 | 60 | 147 | 0 | 0 | **207** | 50 to 100 |
| `scld2_pace` | 31 | 43 | 64 | 0 | 0 | **107** | about 60 |
| **E_core** (the five modules above, C) | 1,115 | 1,295 | 3,053 | 0 | 0 | **4,348** | about 800 to 1,300 (their sum) |
| `scld2_front` (alone, C; the fit study's row D estimate is 150 to 400) | 106 | 6 | 365 | 48 | 0 | **659** | 150 to 400 |
| `w_engine` (the wrapper: a 72-bit input shift register and 112 registered outputs XOR-reduced into one: 72 + 112 + 1 = 185 registers) | 185 | 0 | 39 | 0 | 0 | 39 | not part of the engine |
| Sum of the table | 1,406 | 1,301 | 3,457 | 48 | 0 | 5,046 | |

**The subtraction (C):** whole build 5,228 - wrapper 39 x 1.0361 (40) = **5,188 cells** for the front and the engine core, of which E_core scaled **4,348 x 1.0361 = 4,505** and the front scaled 683. The front's 48 RAM16 (288 cells) are the parameter and window RAMs; RAM16 counts 6 cells here as in the rest of this file. **End review (`fpga/ENGINE_END_REVIEW.md`):** the 182 cells place and route adds are all ALU (+186 ALU, -4 LUT, V from the two reports), and E_core holds 1,295 of the 1,301 ALU, so sharing the uplift by ALU gives E_core about 4,530 and the front about 660 (C); the uniform ratio above (the brief's method) is kept, and the reading does not change. The per-module split is Gowin's attribution after optimising across module borders (`scld2_rect` synthesised alone gives 3,392 own cells against 2,748 here, V, a synthesis-only run in the review), so a single module's row can be off by hundreds; the E_core sum, everything under `scld2_engine`, is the figure to use.

**Reading against the audit's thresholds (brief section 9; the full text is in `fpga/figures/engine-core.md`):** E_core PnR-scaled **4,505 is over 2,200** (by 2,305; the lower threshold 1,500 is not near). Item (1), the whole-machine middle recomputed: about 12,300 (the study's release middle with row E's core taken out, I) + 4,505 = **about 16,800 cells for a release build (C on I), 18,100 for the developer build** (+1,300, I), against 13,000 (our packing, I) and 14,400 (NextNano's level, C): **over both**, by about 3,800 and 2,400. The part of the figure that is measured (V) is E_core alone; the rest of E (letter, questions, touch, grab: about 430 at the middle, I) and every other module are the study's estimates. D5 (throughput below the brief's table, a table-speed engine +50 to +150 cells, I) cannot move the reading: E_core PnR-scaled is 2,305 cells over the upper threshold (2,148 unscaled). **Where it goes:** `scld2_rect` is 63% of E_core and has 987 ALU (the adders and comparators of the clip, the funnel, the piece merging and the record copies), 4.6 to 6.9 times the study's estimate for the mover with its masks.

**Two things item (1) leaves out (end review, C on I):** the front measured over its row too (659 cells as built against row D's 150 / 250 / 400, which assumed the data in one block RAM): with the measured front in place of row D's middle the release middle rises by about 120 (data moved to a block RAM, I) to 430 (as built, C), to about 16,900 to 17,200; and the rest of E (about 430, I) was priced by the same count of functions that put the core at 800 to 1,300, so its error is more likely up than down. **What the RTL as written spends (end review, I from Gowin synthesis-only knock-out runs, not a design):** the four clip calculators used once a command, the seven covered-map cell adders and the ten three-term column adders of `scld2_rect` account for about 1,250 of its cells in context; with shared serial setup, one cell adder and stepped columns, and the smaller duplications in `scld2_line`, `scld2_point`, `scld2_engine` and `scld2_pace`, E_core would be about 2,750 to 3,050 (I) with no change programs can see: still over 2,200, so trimming the present RTL does not change the reading (`fpga/ENGINE_END_REVIEW.md` I4; the re-architecture is `fpga/NEXTNANO_METHODS.md`).

Not measured in this build: see `fpga/figures/engine-core.md`.

## M0 packing build (Gowin, 2026-12-20, V; `flock ... node fpga/figures/src/scripts/m0_build.mjs`, 113 s, one run, one seed; a fit of an island, not a lower bound)

The last default machine build (`out/fpga/build/ts/`, stamp **107b8b5F**: built from uncommitted changes on top of 107b8b5, the F7 machine, **9,534** cells, no F8) plus the present engine (`scld2_front`, `scld2_engine`, `scld2_rect`, `scld2_line`, `scld2_point`, `scld2_pace`) under `w_engine` (`u_m0`: a shift register in, 112 outputs XOR-reduced out), clocked by `clk_mach`; the one output is XORed into `O_led[4]`, so nothing is pruned (the copy of `ts_top.v` only; two anchored edits).

| | Cells (LUT + ALU + 6 x RAM16) | LUT / ALU / RAM16 | Registers | Block RAM | Slices | Worst setup slack | Violations |
|---|---|---|---|---|---|---|---|
| The F7 machine alone (the F7 row) | 9,534 | | 5,054 | 29 | | 1.411 ns | 0 / 0 |
| **M0 (place and route)** | **14,544** (71% of 20,736) | 11,104 / 2,822 / 103 | 6,458 | **29** of 46 | 8,836 of 10,368 (86%) | 2.439 ns (the worst of the 25 listed setup paths, a `clk_mach` to `clk_sd` path outside `u_m0`; no listed path is inside `u_m0`); worst hold 0.307 ns | **0 setup, 0 hold**, so none outside `u_m0` and none inside it |
| Added by the dead weight | **+5,010** | | +1,404 | 0 | | | |

Synthesis own cells of the added logic, from the per-module report (C, same method as "Engine core alone"): `u_m0` wrapper 38, `scld2_front` 661, `scld2_engine` 878, `scld2_rect` 2,739, `scld2_line` 395, `scld2_point` 209, `scld2_pace` 102: **5,022**; whole design synthesis 14,254, place and route 14,544 (+290, 2.0%). Fmax (V): `clk_mach` 40.231 MHz (24 levels; the old engine alone is 44 MHz), `clk_sd` 169.555, `clk_pix` 57.827, `clk_ms` 129.823, `clk27` 82.077 MHz; all clocks met. Timing was read from the 25 worst paths the report lists and the violation counts (both 0).

**What this figure means (ENGINE2_BRIEF.md 8 M0, review B2).** The 5,010 added cells are an island with one input and one output, which the placer can park anywhere; logic wired into the machine (the engine on the SDRAM port, the register pair, the record RAM) is harder to place. So **this is a fit of N = 14,544 cells of this mix at our clocks (V), and nothing more**: it is not a lower bound on our ceiling, a connected machine of that size may stop lower (U), and no claim that anything fits rests on it. **It did not fail, so there is no M0b and no upper bound from it either.** Against the levels the brief compares with: it is above 14,400 (NextNano's level, C) and above 13,000 (our packing estimate, I), and the build placed and routed at 86% of slices, NextNano's level being 85%; none of that makes a connected machine of those sizes fit.

## Engine 2 alone: the skeleton (M1; Gowin, 2026-12-20, V; `node fpga/figures/src/scripts/engine_build.mjs --engine2 --random 1`, top `w_engine` with `ENGINE2`, 35.431 ns, 10 s, one run, one seed)

`scld2_mc` (six modules: the top, `scld2_mc_seq`, `scld2_mc_rom`, `scld2_mc_alu`, `scld2_mc_mem`, `scld2_mc_data`) plus the unchanged `scld2_pace` and `scld2_front` under the measurement wrapper, with a random 512-word program (`fpga/ucasm.mjs --random 1`; every field value present, so nothing in the decode is pruned). Complete hardware, nothing stubbed. The ROM-alone synthesis check came first: `scld2_mc_rom` alone is **exactly 1 block RAM (pROMX9), 0 logic cells** (V, synthesis only).

Whole build (place and route): **1,882 cells** (1,442 LUT + 92 ALU + 58 RAM16 x 6), **516 registers**, **1 block RAM, no DSP listed**, 1,147 slices, 0 setup and 0 hold violations, Fmax **51.444 MHz** (16 levels; against 28.224 MHz: 15.99 ns of slack, C). Place and route is 8 cells over synthesis (1,874), a ratio of 1.0043 (C).

Own cells from Gowin's per-module report (registers / ALU / LUT / RAM16 / BSRAM; cells = LUT + ALU + 6 x RAM16), each beside the two estimates and the limit of `ENGINE2_BRIEF.md` section 3:

| Module | Registers | ALU | LUT | RAM16 | BSRAM | Own cells | Designer (I) | Reviewer (I) | Limit |
|---|---|---|---|---|---|---|---|---|---|
| `scld2_mc` (top: run, VL, VT, condition choice, decode) | 11 | 0 | 24 | 0 | 0 | **24** | 10 to 25 | 20 to 50 | 60 |
| `scld2_mc_seq` | 28 | 0 | 106 | 0 | 0 | **106** | 70 to 100 | 70 to 100 | 130 |
| `scld2_mc_rom` | 0 | 0 | 0 | 0 | 1 | **0** (1 block RAM) | 0 | 0 | 10, 1 block RAM |
| `scld2_mc_alu` | 10 | 20 | 383 | 10 | 0 | **463 (over its limit)** | 180 to 250 | 280 to 360 | **420** |
| `scld2_mc_mem` | 35 | 0 | 91 | 0 | 0 | **91** | 60 to 90 | 60 to 90 | 110 |
| `scld2_mc_data` | 136 | 12 | 364 | 0 | 0 | **376** | 300 to 380 | 330 to 400 | 460 |
| **Skeleton total** | **220** (list: about 222) | 32 | 968 | 10 | 1 | **1,060 (over its limit)** | 620 to 845 | 760 to 990 | **1,000** |
| `scld2_pace` (unchanged) | 31 | 45 | 64 | 0 | 0 | 109 (107 in "Engine core alone") | 107 | 107 | |
| **E2_core** (skeleton + pace) | 251 | 77 | 1,032 | 10 | 1 | **1,169** (1,174 PnR-scaled by 1.0043, C) | 730 to 950 | 870 to 1,100 | 1,200; ALU 200; 1 block RAM; 40 MHz |
| `scld2_front` (alone; 659 in "Engine core alone") | 106 | 6 | 379 | 48 | 0 | 673 | | | |
| `w_engine` (wrapper: 159 registers, one 32-LUT XOR tree) | 159 | 0 | 32 | 0 | 0 | 32 | | | |
| Sum of the table | 516 | 83 | 1,443 | 58 | 1 | 1,874 | | | |

**Against the brief:** the skeleton is **1,060, over the limit of 1,000 by 60 and over the designer's 845 and the reviewer's 990 (an estimate miss, recorded here)**; `scld2_mc_alu` is **463, over its limit of 420 by 43** and over the reviewer's 360 by 103, the module that caused it; every other module is inside its limit, and `scld2_mc_data` and `scld2_mc_seq` are inside the reviewer's range. Registers: the skeleton's 220 are inside the parts list's band (about 222 plus or minus 15%); the microinstruction register is the block RAM's output, not fabric. ALU cells: E2_core 77 (limit 200). No DSP. Fmax 51.444 MHz (limit 40). One block RAM. **The stops of M1 that fired: the skeleton total and one module.** A module's own row moves with Gowin's attribution (`ENGINE_END_REVIEW.md` I2): `scld2_mc_alu` synthesised alone (a diagnostic run, V) is 336 LUT + 20 ALU + 60 = 416, 47 less than in the build, which is why the total binds and not the rows. In that diagnostic, replacing one B-operand source by the register took out (LUT): FUNC 88, the three shifts 29, BYTE 22, CONST 20, AND and OR 21, SHADE alone 4; none is the whole excess.

**The brief's pass line against this figure (C):** E2_core 1,169 (1,174 scaled) is **31 cells (26 scaled) under the M2 and M3 pass line of 1,200**, a margin smaller than Gowin's run-to-run noise of about 100 (the skeleton limit of 1,000 had assumed that noise on top of the pace's 107). M2 and M3 add no hardware, so the program's words (block RAM content) do not change the cell count except through that noise.

## Engine 2 fills and copies (M2; Gowin, 2026-12-20, V; `node fpga/figures/src/scripts/engine_build.mjs --engine2`, the real program `fpga/rtl/scld2/scld2_mc.uc` (327 words), top `w_engine` with `ENGINE2`, 35.431 ns, 16 s, one run, one seed)

The same six modules and `scld2_pace` as M1, **no hardware changed** (the bench showed no hardware fix to be needed; the only RTL edit is the bench-only `ifdef PLANT_EDGE` in `scld2_mc_data`, which is off in the build). The program is block RAM content, which Gowin does not look through, so the build is the M1 build to the cell: the same 1,882 cells (1,442 LUT + 92 ALU + 58 RAM16 x 6) place and route, **516 registers, 1 block RAM, no DSP listed**, 1,147 slices, 0 setup and 0 hold violations, Fmax **51.444 MHz** (16 levels; 15.99 ns of slack against 28.224 MHz, C). Place and route is 8 cells over synthesis (1,874), a ratio of 1.0043 (C).

| Module (own cells: registers / ALU / LUT / RAM16 / BSRAM) | M1 | **M2** | M2 minus M1 | Limit |
|---|---|---|---|---|
| `scld2_mc` (top) | 24 (11 / 0 / 24 / 0 / 0) | **24** (11 / 0 / 24 / 0 / 0) | 0 | 60 |
| `scld2_mc_seq` | 106 | **106** (28 / 0 / 106 / 0 / 0) | 0 | 130 |
| `scld2_mc_rom` | 0, 1 block RAM | **0, 1 block RAM** | 0 | 10, exactly 1 |
| `scld2_mc_alu` | 463 | **463** (10 / 20 / 383 / 10 / 0) | 0 | 420 (over, as at M1: F-86) |
| `scld2_mc_mem` | 91 | **91** (35 / 0 / 91 / 0 / 0) | 0 | 110 |
| `scld2_mc_data` | 376 | **376** (136 / 12 / 364 / 0 / 0) | 0 | 460 |
| **Skeleton** | 1,060 | **1,060** | 0 | 1,000 (accepted by F-86) |
| `scld2_pace` | 109 | **109** (31 / 45 / 64 / 0 / 0) | 0 | |
| **E2_core** | 1,169 (1,174 scaled) | **1,169 (1,174 PnR-scaled by 1.0043, C)** | **0** | **line 1,200 reported; stop 1,270 (F-86)** |

**The reported line (F-86): E2_core is MET against 1,200, by 31 cells synthesis (26 scaled).** That margin is smaller than Gowin's run-to-run noise of about 100, so "met" is the build's reading, not a guarantee for the next build. **The stops of M2, none fired:** E2_core 1,169 against 1,270 (101 under), ALU cells 77 against 200, block RAM 1 (the ROM's), Fmax 51.444 MHz against 40, no DSP. E2_core PnR-scaled is 1,174, under F-67's 1,500, so the owner's question 4b does not arise.

**The program (V, `fpga/ucasm.mjs`): 327 words of 512** (highest address 340; words 2 to 15 are free: the dispatch table sits at 16 to 24 and the first routine at 25). By routine: box 30, clear colours 7, record colour 4, fill 36, fill records 23, clear 13, box command 27, copy 176, entry and dispatch 11. **Projection to M3 and to the whole engine (I; the mid review decides, and this is only an extrapolation):** M3 adds the covered-cell pieces (the brief's sketch 110 to 140 words), the 16-colour and pixel paths, scroll, lines and points, and the answers. The M2 routines came out larger than a bare reading of their steps (the copy is 176 words, mostly set-up and the two clips), so the rest is likely to follow; the brief's reviewer put the whole engine at 450 to 520 words, and **M2 already uses 327 of the 512**, so the remaining 185 look short for what is left (U: not written, so not measured). The mid review decides the ROM size (a 1,024-word ROM is 2 block RAM) before M3.

**Bench (V, `fpga-engine2`; model A zero wait, B random stalls, C a job holds the port 4 clocks):** seed 1 (525 commands) models A, B and C and seed 2 (517) model B: **no difference**; the 4 full-screen rows (modes 2 and 6, fill and copy) and the 3 hand commands: no difference; every command of kinds 1, 4, 5 in modes 2, 4, 6 compared (pictures, records, window cursors, tallies, P, holds, busy); **the pass rule of model A: 135 commands to which it applies, 0 late.** Classes on the unit sequences: rec-fill 119, rec-copy 27, copy-fwd-same 29, copy-back-same 42, copy-up 26, copy-down 38, copy-from 24. Planted faults (`fpga-engine2-plant`): **REFUSE, NOWAIT, SET, PACE, STOP, EDGE, CLIP, RECORD, DIR, RECCOPY all found at their expected command and item, and `--lose-write`**. The default `engine-seq.mjs` output is byte-identical (sha-256 of the expected file, seeds 1, 2, 3 before and after: 743be502..., f287cc07..., 2f0101a5..., unchanged).

**What was not measured:** the real program on a board; anything with the SDRAM controller, the record RAM or the covered map behind the ports (the bench's models stand in); the 16-colour modes, covered cells, scroll, lines, points (M3); timing inside the whole machine (U). The throughput and the late cases are in `fpga/figures/engine2-core.md`; the per-command clocks there come from hand commands, not from a full sweep.

**Item (1), the whole-machine release middle, recomputed with M2's figure (C on V and I, brief 10):** 12,783 + E2_core 1,174 (scaled, V) + (0 to 430, I) = **13,957 to 14,387** (E2_core is unchanged from M1, so the item is too). Against **13,000** (our packing estimate, I): above by 957 to 1,387. Against **14,400** (NextNano's level, C): under by 13 to 443. Block RAM: the lean machine's 38 to 45 of 46 (I) plus this block is 39 to 46 of 46 (I). M0's fit of an island moves neither comparison. Step 5's F7 part is high by an unknown share (U). The developer build with the serial report is 1,300 more (I). If the mid review makes the ROM 1,024 words (a second block RAM), the block-RAM sum rises by one (I) and the cells do not change.

## Engine 2 M3a (format; Gowin, 2026-12-20, V; `node fpga/figures/src/scripts/engine_build.mjs --engine2`, the M2 program reassembled for the new format (`fpga/rtl/scld2/scld2_mc.uc`, 334 words of 1,024), top `w_engine` with `ENGINE2`, 35.431 ns, 19 s, one run, one seed; the ROM alone: `--rom-only`, synthesis only, 2 s)

**What changed (F-87):** `scld2_mc_rom` is 1,024 x 36; `scld2_mc_seq` has a 10-bit PC and return stack, JMP and CALL go to K[9:0] (the format reserves cond[0] as bit 10, 0 while the ROM is 1,024 words), the new JMPD (seq 6) goes to {K[9:4], cmd}, BT and BF go to {PC[9], K[8:0]} inside their own 512-word page, IDLE is word 1,023. The program changed in two places: word 1 is JMPD, and dispatch entries 9 to 15 (words 25 to 31) are DONE, which moved the first routine from word 25 to 32 (334 words are 327 plus these 7). **No other hardware changed in this part;** the figures also carry the earlier mid review's I1 fix (the read slot under OVER counts for WRP only, in `scld2_mc_mem` and `scld2_mc_data`), which is in the tree since commit 122a472 and was not built before. Place and route is 8 cells over synthesis (1,854 against 1,846), a ratio of 1.0043 (C). **The ROM module alone reports exactly 2 block RAMs (BSRAM NUMBER 2, 1,024 x 36, no cells); no fallback to two 512 x 36 arrays was needed.**

| Module (own cells: registers / ALU / LUT / RAM16 / BSRAM) | M2 | **M3a** | M3a minus M2 | Limit |
|---|---|---|---|---|
| `scld2_mc` (top) | 24 (11 / 0 / 24 / 0 / 0) | **21** (11 / 0 / 21 / 0 / 0) | -3 | 60 |
| `scld2_mc_seq` | 106 (28 regs) | **100** (31 / 0 / 100 / 0 / 0) | -6 | 130 |
| `scld2_mc_rom` | 0, 1 block RAM | **0, 2 block RAMs** | 0, +1 block | 10, exactly 2 |
| `scld2_mc_alu` | 463 | **449** (10 / 20 / 369 / 10 / 0) | -14 | 420 (over, as at M1: F-86) |
| `scld2_mc_mem` | 91 | **95** (35 / 0 / 95 / 0 / 0) | +4 | 110 |
| `scld2_mc_data` | 376 | **367** (136 / 12 / 355 / 0 / 0) | -9 | 460 |
| **Skeleton** | 1,060 | **1,032** | -28 | 1,000 (accepted by F-86) |
| `scld2_pace` | 109 | **107** (31 / 45 / 62 / 0 / 0) | -2 | |
| **E2_core** | 1,169 (1,174 scaled) | **1,139 (1,144 PnR-scaled by 1.0043, C)** | **-30** | **line 1,200 reported; stop 1,270 (F-86)** |

**Reading.** The expected +10 cells in the sequencer (I) did not appear: it is 6 under M2 (3 more flops, and the old dispatch select `ui[9] ? {k[8:4], cmd} : k` is gone). The other module changes (ALU -14, data -9, mem +4, top -3, pace -2) are in modules the format does not touch, and `scld2_pace` is unchanged RTL: they are **Gowin's mapping noise plus the I1 fix, not savings to count on** (noise about 100 over a build; the two M1/M2 builds were identical only because block RAM contents are invisible to Gowin). **This build is the "no hardware added" reference for M3b: E2_core 1,139 synthesis (1,144 scaled) and the module cells above.** M3b's stop is E2_core PnR-scaled over 1,400 or more than 100 over this figure.

**The stops of M3a, none fired:** E2_core 1,139 against 1,270 (131 under), block RAM exactly 2, Fmax 47.661 MHz against 40 (17 levels, 28.224 MHz needed), no DSP listed, ALU cells 77 against 200, 0 setup and 0 hold violations, whole build 519 registers (M2: 516, the 3 are the sequencer's). Fmax is lower than M2's 51.444 MHz (the 10-bit next-address choice and the page mux are on the path; one seed, so not read closer than that, U). **The reported line (F-86): E2_core is MET against 1,200, by 61 cells synthesis (56 scaled).**

**Block RAM (the project's budget):** the engine now takes 2 blocks (the sum in `fpga/SCLD2_FIT.md` section 3: 40 to 47, worst 50, of 46, I). **Item (1), the whole-machine release middle, recomputed (C on V and I):** 12,783 + E2_core 1,144 (scaled, V) + (0 to 430, I) = **about 13,927 to 14,357** against 13,000 (I) and 14,400 (C); nothing here moves a fit claim.

**What was not measured:** timing inside the whole machine (U); the program words of M3b; the ROM at 1,536 or 2,048 words (3 or 4 blocks; the format reaches it with no field change, not built).

## Engine 2 M3b (the program; Gowin, 2026-12-20, V; `node fpga/figures/src/scripts/engine_build.mjs --engine2` on the real program, `fpga/rtl/scld2/scld2_mc.uc`, 940 words of 1,024, 11 s, one run, one seed)

**No hardware was added in M3b** (the only RTL edits are the bench-only `ifdef PLANT_NIBBLE` and `PLANT_TALLY` in `scld2_mc_data`, off in the build). The build report is the same as M3a's to the cell: PnR logic 1,854 (1,414 LUT, 92 ALU, 58 RAM16), registers 519, 2 block RAMs, Fmax 47.661 MHz (17 levels, 28.224 MHz needed), 0 setup and 0 hold violations, no DSP; per module the same as the M3a table above (`scld2_mc` 21, `seq` 100, `rom` 0 + 2 block RAMs, `alu` 449, `mem` 95, `data` 367, `pace` 107). **E2_core 1,139 synthesis (1,144 PnR-scaled by 1.0043, C).** Gowin cannot see the ROM's contents, so this build confirms that M3b's work needed no hardware change, not that the program is small. **Label: this is the core of an engine that is not complete.** Commands 3, 6, 10, 11 and the questions `$80` to `$82` are not built, and the hardware they lack (listed in `fpga/ENGINE2_MID_REVIEW.md` I3) is not in this figure; adding it will move E2_core.

**The stops of M3b, none fired:** program 940 words against the 1,024 stop (and **over the 768 reporting line by 172**, so the later commands' 170 to 320 words (I) do not fit in the present ROM: they need the 1,536-word ROM, 3 block RAMs, or a slimmer program); E2_core 1,139 against 1,400 and against M3a + 100; block RAM exactly 2; Fmax 47.661 against 40; no DSP.

**What was not measured:** timing inside the whole machine (U); the later commands; the program's size once the later commands are written (I only); the ROM at 1,536 or 2,048 words (not built).

**The end review's reading (`fpga/ENGINE2_END_REVIEW.md`, question 1; C on V and I; F-88).** The figure above is honest for commands 1, 2, 4, 5, 7, 8 (V), but LeapNext boots only with command 10 and its 64-column cursor asks `$81`, so it is not the engine's figure. The later commands' hardware (letter expander and word compare, answers from 5 to 11 bytes, grab's reach and unpacking, status bits, the keyed copy's 8-bit pixel and compare) is about **300 to 530 cells** (I; LeapNext's set 260 to 450), their words about 240 to 480 (I; LeapNext's set 155 to 325) against 84 free, so the ROM goes to 1,536 words (3 block RAMs, about 10 to 45 cells, I; recommended, owner's budget). **The complete engine: E2_core about 1,450 to 1,720 PnR-scaled, middle about 1,560 (I): most likely "between" F-67's 1,500 and 2,200** (LeapNext's set: about 1,410 to 1,640). **Item (1):** 12,783 + the complete E2_core + the touch questions `$83`/`$84` (50 to 100, sprite logic, which the earlier "0 to 430" held) = **about 14,290 to 14,600, middle about 14,440** (C on I), against 14,400 (C): at it, over at the middle; against 13,000 (I): over by 1,290 to 1,600. Block RAM with the third ROM block: 41 to 48 of 46, worst 51 (I). This replaces the M3a section's 13,927 to 14,357 as the reading for the machine.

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
