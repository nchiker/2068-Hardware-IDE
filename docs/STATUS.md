# Status

- **Testing (2026-12-27, F-228).** Named units per kind of change. Not rerun: `demo-listings`, `manual-pages`, `manual-motion`, `manual-words`, `lab` (stale after the public docs commit `a99d05f`).
- **Where it stands (2026-12-27).** The current source, with the new boot menu and network E3, is merged and pushed; the menu build is in the board's flash and the owner has seen the final menu from it. The public FPGA download is commit `fb20f13` (2026-12-27): that build, with the new menu and network E3. The network has passed on the board only with a pretend helper (no real connections; a Pico 2 W is needed, not built), and saving on the Setup page has never been tried on a real card. What has and has not been tried: `docs/FPGA_PROGRESS.md`; next work: `docs/HANDOFF_FPGA_NEXT.md`. Entries below are a log; "not on the board" in them means at that date.
- **The RAM disk `m:` for the board (2026-12-26, builder; `fpga/RAMDISK_HIT_DESIGN.md` 1.8, F-229):** Z80 program, window RTL and `tests/fpga-store-ram.mjs` (104 checks on the JS bench); Verilator lint and a throwaway decode bench of `ts_store`/`ts_mem`. **2026-12-27: main merged; RTL memory scene with both planted faults in `fpga-store-load`; the F-229 RAM disk list of F-228 (29 units) passed.** Release build: 0 setup and hold violations, setup slack 0.880 ns, logic 17,617, slices 9,654, block RAM 41/46 (saved as `out/board-session/ramdisk-release.fs`, sha aa6c6c89…). Not on the board, not reviewed. Units outside that list that include the changed files: not rerun. Not tried on a Pi 400.
- **Boot menu: the code review's fixes (2026-12-27, builder, `menu2-wt`).** Saving from Setup: card CRC on (a reset cannot leave a half-written sector), each sector read twice, clusters checked, "Saving..." shown and a full card says so; left no longer hangs without Classic or a card; "Saved" shows once. `fpga-menu`, `fpga-boot` and `fpga-rom` classic, tapes, carts and rel passed; the other long units are owed. **Not on the board.**
- **Boot menu: the reviewed layout (2026-12-26, builder, `menu2-wt`).** Less on the first screen (list, one message, what is loaded, keys, the S1 line); Setup with arrows, ENTER saves and goes back, 0 cancels, and card, network and build date there; descenders on g, j, p, q, y. (`tests/fpga-rom.mjs` moved to this screen on 2026-12-27.)
- **Boot menu: mixed case and a Setup page (2026-12-26, builder, `menu2-wt`).** Lowercase letters; set names as `NAME.TXT` has them (`Leap V2`, `LeapNext (BASIC)`, `Classic + * commands`); key S: what starts by itself and after 3, 6, 10 or 30 s, saved in `ROMS/DEFAULT.TXT` (older files and boot programs read it as before). Boot ROM 12K in 6 block RAMs (F-226), 10,366 bytes used. Impacted menu, boot, card, send, store and network tests passed; release build 0 violations, setup slack 1.574 ns, block RAM 41/46, slices 9,595 (93%). **Not on the board,** not tried on a Pi 400.
- **Boot menu: four additions (2026-12-26, builder, branch `menu2-wt` on top of the network branch).** A line "HOLD S1 2 SECONDS FOR MENU", the build's date (HEAD's commit date), CARD and NET ON / OFF (HELLO to the helper, never waited for; `ts_net` answers `$E3`, `$E5` at boot), colour bars by the title; no keyboard status (nothing at boot can read it). Boot program 8,184 of 8,192 bytes (font now 5 bytes a glyph). The impacted menu, boot, send and network tests passed; release build 0 violations, setup slack 0.789 ns. **Not on the board,** not tried on a Pi 400.
- **Network E3 (2026-12-26, builder):** `ts_net.v`, pins 52 out and 53 in, `STORAGE.BIN` with `NET`, keys plus a pretend helper in the present Pico's firmware; serial bench, whole scene and lab rehearsal (`fpga/NET_WIRE.md` section 6). Opus review fixes in (an old `STORAGE.BIN` now reads error/off) and `send-wt` merged. **Passed on the board** (owner, 2026-12-26: all five lines of the check in `fpga/PICO_BRIDGE.md`, from temporary memory, setup slack 1.351 ns). Not tried on a Pi 400.
- **Picture modes 5 and 6 and video DMA (2026-12-26):** Opus reviewed and fixed, merged; release build 0 violations (sha 83035792…), written to the board's flash at the owner's word; the owner drew circles in modes 5 and 6 from LeapNext and they looked correct. Video DMA and sprites in these modes not tried on the board. File transfer in that build still does not answer on the real board.
- **Files from the PC to the card (`tools/fpga-send.mjs`, `fpga/SEND.md`; 2026-12-26):** Opus reviewed, fixes in, merged; 131 affected tests passed, release build 0 violations. Written to the board's flash (sha 7e3068fc…); no file sent on the board yet. The public download is still the earlier, board-tried build.
- **Menu and test cartridge fixes after the owner's board use (2026-12-25, branch `menu-wt`; benches, lab and release build, not on the board).** Picking a cartridge starts Classic at once; a menu opened again names the tape or cartridge and says how to take a cartridge out (name kept in `ts_romctl`, so it needs the new bitstream); a key press leaves the test cartridge for BASIC. Boot program 7,985 of 8,192 bytes.
**Owner decisions (2026-12-05, "yes to both"; `FPGA_ARCHITECTURE.md` section 8): A and A.** (1) The drawing engine is charged by the RAM slots each command takes, at one fixed rate of 14 million slots a second (2.016 ticks a slot), the same in every mode and CPU speed. (2) The watch redraw is charged as engine work at the same rate, by marked cell (16, 32, 32, 64, 64, 128 slots in modes 1-6). The time model is V in the simulator; C and I for hardware. Built (the line below).

- **Network on the board, E1 and E2 (2026-12-25, builder, branch `net-wt`; PC only).** The wire and what `ts_net` must do (`fpga/NET_WIRE.md`), `fpga/store/net.inc` (built with `-DNET`; `STORAGE.BIN` unchanged), a pretend helper, and the helper's logic in C++ (`fpga/pico/net_helper/`). `fpga-net` and `fpga-net-helper` pass. No FPGA logic, no firmware, no board. Not tried on a Pi 400.
- **Study: SCLD 2 help for a ray engine and a hardware `FILL` (2026-12-17, docs only).** `docs/STUDY_RAY_AND_FILL.md`, from LeapNext's note: items 0-4 and 6 add about 1,800 to 3,200 LUTs (I) and 9 blocks of block RAM; they fit the Tang Nano 20K at the middle estimate (74%), not at the high one (90%); the ray-step unit is left for later. Scaled column with a register-write queue first; billboards through it; flip is mostly built already (`$46`/`$47`); `FILL` keeps its run stack in block RAM. Not a step until the owner says so. No tests run.
- **FPGA build: GPL-3.0 allowed, `fpga/` started, Gowin EDA installed (2026-12-17, docs only).** D15 in `PROJECT_PLAN.md`, rules in `CREDITS.md` and `fpga/README.md`. Gowin 1.9.11.03 Education runs scripted with no display after two library fixes (`fpga/TOOLS.md`); a small counter design went through synthesis, place and route and bitstream for the GW2AR-18. No board yet. No tests run.
- **FPGA plan written (2026-12-17, docs only).** `fpga/PLAN.md`: Sonnet orchestrates and builds, Opus decides design and reviews, Fable when stuck (owner); two strikes then up the ladder; tests print the first difference; synthesis once per part; a better hardware design changes the simulator, never stock behaviour. Opus reviewed it (12 findings, all fixed in `PLAN.md`: F1b added, F2 register-load port, exit-77 test rule, licences, ladder). **F0 done (2026-12-17):** OSS CAD Suite unpacked, counter checked through Yosys, nextpnr-himbaechel, gowin_pack and Verilator (`fpga/TOOLS.md`, `fpga/tools.lock`); `gw_sh` itself not rerun; no board; no repo tests run. F1 done 2026-12-18 (`fpga/figures/`, `docs/FPGA_ARCHITECTURE.md` 4.1; Opus review fixed; owner decisions F-5 keyboard, F-6 HDMI/SDRAM/T80). Handoff: `docs/HANDOFF_FPGA.md`. Next: F1b, F2.
- **F1 part 1: NextNano measured (2026-12-18, builder).** Cloned outside the repo (commit `85306d5`), built unchanged with `gw_sh nextNano.tcl` on Gowin **1.9.11.03** (no version error, about 7 minutes). Whole design 11,643 LUT4 + 1,454 ALU, 5,778 registers, 36 of 46 block RAMs, 85% of slices, one 9x9 multiplier; `clk_28` (28.125 MHz) meets timing by 0.73 ns (Fmax 29.3), the "140 MHz" clock is really 112.5 MHz and meets by 1.6 ns (Fmax 137.2). Per module in `fpga/figures/nextnano.md` and `nextnano-modules.tsv`. Not loaded into a board; not simulated.
- **F1 part 2: T80, JT49 x1 and x2, NextNano SDRAM controller and HDMI encoder measured alone (2026-12-18, builder).** Gowin and Yosys + nextpnr-himbaechel for the GW2AR-18, one run each (`fpga/figures/cores.md`, wrappers and scripts in `fpga/figures/src/`). T80s: Gowin 2,301 LUT + 99 ALU, 48.5 MHz; open 3,598 LUT4, 47.6 MHz. JT49 x1: 346 / 562 LUT; x2: 689 / 1,093. Gowin place and route of the standalone SDRAM controller failed twice (pin banks, `fpga/stuck/F1-1.md`); its synthesis and the open flow are measured. Licences read from the files: T80 and YM2149 BSD-style, JT49 GPL-3 or later, the SDRAM controller has no header, **the HDMI encoder is non-commercial only (not GPL-compatible)**. Nothing vendored.
- **F1 part 3: figures written into `docs/FPGA_ARCHITECTURE.md` 4.1 and the multiplier question settled (2026-12-18, builder).** Measured table beside the guesses (guesses kept). The GW2AR-18 has 48 hard 18x18 multipliers (Gowin DS226-2.7E Table 1-1; Gowin reports 24 DSP macros); `STUDY_RAY_AND_FILL.md` updated. No repo tests (F1 has none); nothing tried on a Pi 400.
- **F1b part 2: SDRAM tester for the Tang Nano 20K (2026-12-18, builder).** `fpga/rtl/sd_*` (command engine, 17-phase test with tRCD/tRP and CAS/capture sweeps, latency and burst-8 measures, report text), `fpga/sim/sd_model.v` (our timing-checking SDRAM model with fault injection), `fpga/boards/tangnano20k/sd_top.v` (112.5 MHz tester, 25.2 MHz screen). Simulation passes in five chip cases; Gowin 128.7 MHz with 0 violations, open flow 104.9 MHz (misses 112.5). Model minimums are placeholders (datasheet not read); nothing run on a board. `fpga/figures/sdram-tester.md`, Q7 in `fpga/QUESTIONS.md`, unit `fpga-sdram`.
- **F1b part 1: test pattern for the Tang Nano 20K (2026-12-18, builder).** `fpga/rtl` (raster, our own TMDS encoder, text box with report, pattern), `fpga/boards/tangnano20k` (rPLL, CLKDIV, OSER10, TLVDS), four modes (896 x 524 with 640 or 720 active at 28.200 MHz = 60.06 Hz, standard 640 x 480 and 720 x 480): `tests/fpga-tp.mjs` (unit `fpga-tp`, reads only the TMDS words: raster, picture and encoder checked; the four pictures looked at). Gowin: 786-838 logic cells, 2 block RAM, pixel clock Fmax 74-86 MHz; the open flow also builds and packs. `tests/run.mjs` now treats exit 77 as NOT RUN. Not 28.224 MHz (one rPLL gives 28.200); six design questions in `fpga/QUESTIONS.md`; `fpga/figures/test-pattern.md`. **Not loaded into a board or seen on a monitor**; the PLL and serialisers are not simulated.
- **F1b review fixes, part 1: test pattern (2026-12-18, builder; `fpga/figures/test-pattern.md`, commit a711eb4).** Mode 4 added (mode 0 at exactly 28.224 MHz, 60.11 Hz, through both rPLLs in a row: F-7, F-9), an ELVDS build of mode 2 for B2 (F-8; Gowin builds it, the open packer refuses it), vsync now changes at the start of hsync, comment fixes. `fpga-tp` passes (five modes; the mode 4 picture looked at; modes 0-3 pictures byte-identical). Gowin and open builds of all five and the ELVDS one. Nothing run on a board; whether mode 4 locks, the 3.0 MHz phase-detector input of modes 0 and 1, and Gowin's "invalid DEVICE" warning on every rPLL are unknown.
- **F1b review fixes, part 2: SDRAM tester (2026-12-18, builder; `fpga/figures/sdram-tester.md`, commit 82e2e7f).** The tester no longer shows FAIL on a good chip whose data arrives a clock late (model fixed to have data at CL; capture point and phase now come from sweeps), has the run-time clock-phase sweep (F-12: 16 steps of 22.5 degrees, rPLL DYN_DA_EN, DUTYDA = PSDA + 8), reports the chip's smallest passing tRCD, tRP and CL from the sweeps (its own clock counts relabelled, not in the verdict), sweeps in rows 2/3, bank check fixed, refresh gap measured (660 clocks), 32-row text RAM, 180/270 degree wording corrected. `fpga-sdram` passes (10 chips; both screens looked at). Gowin 122.1 MHz at a 112.5 target, 0 violations; open flow 100.0 MHz. Review findings 1-13 fixed; SDRAM pin timing still unchecked and five questions (Q8-Q12) open in `fpga/QUESTIONS.md`. Nothing run on a board.
- **F2 part 1: T80 vendored and the bench (2026-12-18, builder).** `fpga/vendor/t80/` (mist-devel/T80 commit `1a7364c`, six VHDL files verbatim, `SOURCE.md`, `LICENSE`, `SHA256SUMS`, CREDITS row; our change is the patch `patches/0001-bench-register-load-wz-q.patch`, bench only: upstream already has the register load and readout, the patch adds MEMPTR, Q, the EI signal and the T-state counters). `fpga/sim/t80/`: Yosys with the GHDL plugin converts the patched VHDL to one Verilog file (F-1), Verilator builds the bench (`t80_bench.cpp`, about 25 s), a Node converter turns each vector JSON into the bench's text format. Unit `fpga-t80` (20 files, each also run with the clock enable stalled at random, 13 interrupt scenarios against the JS Z80) passes; the full 1,604 files and ZEXDOC/ZEXALL are step-end units. Nothing run on a board.
- **F2 part 2: all 1,604 vector files run on T80 (2026-12-18, builder).** 1,604,000 vectors, 68,838 differ (4.3%), all sorted: memptr 32,849 (16-bit loads, RET family, RRD/RLD, CPI/CPD), bus_pins 30,000 (IORQ one T-state early in IN/OUT), regs 4,000 (DD/FD 13 and 1B change BC, not DE), p 2,000 (LD A,I/R); flags, X/Y flags, Q, memory, port, length, interrupt state, bus address and data: no difference. Stalling the clock enable at random changes nothing in any file. Unit `fpga-t80-vectors` (step-end, 296 s with 4 jobs under load) holds a golden result; `fpga/figures/t80-vectors.md` (generated) and `t80-differences.md` (summary). Also: the Gowin register gap (632 against 411) is explained in `fpga/figures/cores.md` and `docs/FPGA_ARCHITECTURE.md`; `Really_Wait` is checked against the SCLD's clock gating. Nothing run on a board.
- **F2 part 3: ZEXDOC and ZEXALL on T80 (2026-12-18, builder).** 64 of 64 complete tests OK in each program (5,534 s and 5,801 s on 6 to 7 jobs). The three longest tests (about 35 billion T-states of ZEXALL's 46.7) run reduced by clearing counter-mask bits: their CRCs equal our Z80's in both programs (`--full` runs them whole, about 22 hours). Unit `fpga-t80-zex` (step-end, about 3 hours). Summary of every measured difference, the `Really_Wait` check and the DD 13 diagnosis in `fpga/figures/t80-differences.md`; `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md` updated. Opus end review done; its findings are being fixed; then the decision point (IORQ is shown in two T-states by T80 where the vectors show one: which is right is unknown, not a T80 bug; 64 of 67 tests run whole). The F2 mid-step review was not run (a departure). Nothing run on a board.
- **F2 end review fixes (2026-12-19, Opus review, builder commit 87d4df8).** Wording, marks and records corrected, no test rerun: the IORQ difference is not a T80 bug (vectors show it in one T-state, T80 in two; the real chip is unknown); the p kind is a label (66,838 differing vectors without it); DD/FD 13 acts on the whole BC pair (cause inferred); ZEX is 64 of 67 tests whole, 3 reduced and compared with our Z80 only; the register gap is traced, cause inferred; T80 LICENSE carries all notices. F2 reuse list: F-19, awaiting the owner (`docs/OWNER_QUESTIONS.md`).
- **F1b follow-up, F-14 to F-18 (2026-12-19, builder, commits ffdb8a0 and 18cbfc4 after the Opus review).** Tester: sweep C at three capture points with wrapping runs and HOLES, careful phase change (NOP, 1.1 ms wait, LOCK LOST, restart), reset released once after both PLLs lock (`sd_rst.v`; the review found the first version reset on every lock drop), all 113 SDRAM registers in I/O cells with the ODDR clock in Gowin's report, DEVICE "GW2AR-18C" (test-pattern bitstreams identical), F-18 pattern check. Gowin sd build 114.0 MHz against 112.5 needed, 0.118 ns worst slack (one seed). `fpga-sdram` and `fpga-tp` pass; goldens explained line by line. Questions Q13-Q18 in `fpga/QUESTIONS_F1b2.md`, undecided. Nothing new run on a board; B3 can be loaded.
- **F3: the trace compare (2026-12-19, builder; `fpga/F3_BRIEF.md`, `fpga/figures/trace.md`; decisions F-20 to F-24; commits to 6c5d9f4).** JS machine and T80 in Verilator, compared per T-state row and per instruction record. Boot over 300 frames matches (17.6M rows, 193 IM 1 acknowledges each side); int-mix matches with K5 = 19 = the acknowledges. Known T80 differences K1-K5 (K5: WZ after an IM 2 acknowledge, approved F-20) and masks M1-M5 print in every report. A deliberate one-cycle slip and one planted change per kind are found at the exact row; K1 and K5 stops are planted and seen. Opus end review found the carry rule hid WZ differences (13% of boot records uncompared) and that K5 never checked the JS value: both fixed. `core/` untouched; `programs` and `rom-compare` unchanged. Departures: no mid-step review; an unapproved `--candidate K5` switch was used for two parts. Display compare is F4's. Simulation only; nothing run on a board.
- **B3 first run on the board (2026-12-19, owner looked; `fpga/figures/sdram-tester.md` last section).** SDRAM tester: VERDICT PASS, 2,097,152 words, 0 errors, burst errors 0; clock-phase window 11 of 16 steps at capture point 0 (others fail), phase A used, LOCK LOST 0, sweeps agree; sweep A all nine cells pass, so CHIP MIN shows the 1-clock floor, not the chip's minimum (U; datasheet unread); latency lines are the tester's own counts. The wait counts for 4x and 8x are not yet measured. One board, one run, one monitor.
- **B3b, sweep H (2026-12-19, builder, F-35; run on the board: see the F-19 line below).** SDRAM tester: nine held-row cells (60 ms hold on the board, opposite data in the neighbouring row, one read each) added last; CHIP MIN now reads tRCD and tRP from them, sweep A is labelled FRESH, 27 screen lines, model has F-34's figures and an aged-row hypothesis. Simulation: good chip 3/3, aged chip passes A at 1 clock and H only at 3/3, control row error found; `fpga-sdram` and `fpga-tp` pass. Gowin build 113.8 MHz (needs 112.5), 0.103 ns slack, 113 of 113 in I/O cells; bitstream `out/fpga/build/sd/impl/pnr/sd.fs`.
- **Serial report of the SDRAM tester (2026-12-19, builder; owner asked for the board's result without a photo).** `fpga/rtl/ts_uart_tx.v` (ours, MIT: byte transmitter, 8N1, and `ts_uart_report`: "RES " + the 331-bit result bus as 84 hex digits, then the screen's 27 lines of 32 characters, an empty line ends it; sent when the tester is done and again every second), in the pixel clock domain (219 clocks a bit at 25.2 MHz = 115,200 baud +0.11%) so the text logic keeps its 25 MHz budget; `sd_top.v` pin 69 (TX; RX 70 unused), `tools/fpga-read.mjs`. Test: the bench decodes the pin and compares every byte with the result bus and the screen lines, 16 runs, two reports each, none before done: passes. Gowin: 112.711 MHz against 112.499 needed, worst slack 0.017 ns (was 0.103 ns: placement moved; met, thin), 0 violations. **Loaded and read on the board: ttyUSB1 carries the text** (ttyUSB0 gives nothing). B3b result in `fpga/figures/sdram-tester.md`. Pin 69/70 are from search results quoting Sipeed's schematic, not checked on paper here; the board confirmed 69.
- **F4 part 3: contention and the clock stop (2026-12-19, builder; commit 9aabfe8; fixes after the mid-step Opus review in the next commit).** `ts_contend` (F-26 point rule, the stop counter, T80's clock enable), scenario `contend` (every access kind at every phase, IM 1 and IM 2 interrupts with SP in `$4000-$7FFF`, INT window held 52,000 T so it ends before the next frame; contend's INT is replayed until part 4), unit `fpga-stock-contend` (boot 5, int-mix 20, paging 3, contend 3, planted stop, `--no-regs` rows equal; about 60 rows-a-second thousands, 45-60 s with a cold JS cache). Review fixes: a missing HDL `.ramend` is exit 2 and a planted final-RAM byte is found (kind ram); `--plant-int` refused until part 4; `ts_video` output and capture registers reset.
- **F4 part 4: the interrupt (2026-12-19, builder).** `ts_irq` (request set at the edge ending phase 6 of the last T-state of a frame when `$FF` bit 6 is 0, cleared at T 31 or at the first tick after the acknowledge's first row; none in the frame that starts at reset), bench `--plant-int F`, scenario `intoff` (12 frames: EI at T 4, 16, 23, 24, 28, 36 with a NOP or a HALT, then a frame that starts with `$FF` bit 6 set; the window ends so that the check at T 31 is taken and at T 32 is not), unit `fpga-stock-int` (boot 5, int-mix 20 with 19 acknowledges and K5 = 19, intoff 12, `dd13` KNOWN STOP K3, planted interrupt found at the frame's first row): all pass, 33 s with a cold JS cache, about 108,000 rows a second. Not tried on a board.
- **F4 part 5: the keyboard and `$FE` (2026-12-19, builder).** `ts_ports` reads any even port not claimed by `$F4` or `$F6` as `$A0 | EAR << 6 | keys` (the 40 key inputs ANDed by address line), `ts_machine` takes `keys_n` and `ear`; bench applies the scenario's `.inputs` from the first tick of their row and logs speaker/MIC changes; scenario `keys` (10 frames, 9 events press all 40 keys, several rows at once, 17 B values x 3 ports, `OUT` toggling bits 3 and 4); unit `fpga-stock-keys`: keys 10 and boot 5 match with the keyboard from the HDL, 40 speaker/MIC changes equal the JS OUT rows. 12 s, about 79,000 rows a second.
- **F4 part 6: the AY port pair with JT49 (2026-12-19, builder; stuck page `fpga/stuck/F4-1.md`).** JT49 (jotego/jt49 `947e2e1`, six files, GPL-3.0 or later) vendored in `fpga/vendor/jt49/` (`SOURCE.md`, `SHA256SUMS`, CREDITS row, README note); `ts_ay` (select latch, `$F6` read incl. register 14 from the sticks by A8/A9, register 15 and deselected = `$FF`, a clock enable every 16 ticks, MUTE_NULL_PERIOD 0); bench applies stick events; scenario `ay` (3 frames); unit `fpga-stock-ay`: `ay` 3 and boot 5 match with every port from the HDL, and `ay_bench` (ts_ay alone): tone periods 1, 2, `$123`, `$FFF`, 0 = 16 x TP AY clocks on JT49 and ay.js, noise = ay.js's sequence complemented, envelope period 256 x EP on both, all 16 shapes the same rises/falls/holds. **Result for Opus:** JT49's envelope has 32 steps, the AY-3-8912 and ay.js 16 (stuck page, not fixed). 7 s, about 96,000 rows a second.
- **F4 part 7 and step end (2026-12-19, builder; figures `fpga/figures/stock.md`, F-39).** `fpga-stock-boot` (300 frames, 17.6M rows, frames 0-299 equal, "Timex Computer" shown; 204 s) and `fpga-stock-programs` (hangman, androids, plot3d from snapshots, 150 frames each, 8.8M rows each; 300 s) pass. Whole machine on the GW2AR-18 (Gowin, one run): 3,215 logic cells, 1,151 registers, 9 block RAMs, 42.07 MHz against 28.224 MHz. `fpga-t80-vectors` and `fpga-trace-boot` passed once. The JT49 envelope question (`fpga/stuck/F4-1.md`) is decided in F-40 and built in the line below.
- **F4 end review, part B: Opus end-review fixes (2026-12-19, builder).** `fpga/vendor/jt49` is in the stock units' paths; warm run alone all six units are under 30 s (mem 23, contend 23, video 27, int 26 after trimming the planted run to 6 frames, keys 9, ay 8), 35 to 43 s with 4 jobs together; stock.md's table now gives both and the rows a second as logged; F-39 row completed; SOURCE.md and ts_ay.v agree on MUTE_NULL_PERIOD 0; stock.md wording fixed; two unused variables removed.
- **F4 end review, part A: JT49's 16-level envelope (2026-12-19, builder; F-40).** `fpga/vendor/jt49/patches/0001-eg-16-levels.patch` (one line in `jt49_eg.v` and a dated GPL notice), applied to a copy in `out/fpga/jt49/` by `fpga/sim/jt49.mjs` and read by both benches and the Gowin and Yosys scripts; `fpga-stock-ay` finds 16 steps of 2 x EP ticks, all 16 shapes equal ay.js sample for sample at EP 4, and fails a bench built without the patch (planted). The six vendored files are unchanged.
- **F-37 clock tests, part 1: modes 5 and 6 and the serial text report (2026-12-19, builder; `fpga/figures/clock-tests.md`).** Mode 5 = the MS5351's pin 10 into both rPLLs (112.896 and 141.12 MHz), mode 6 = NextNano's 112.5 / 28.125 MHz tree; each counts the clock in, the machine clock and the pixel clock against the 27 MHz crystal over a 27,000,000-clock gate and shows MHz, lock-lost counts and elapsed seconds; the same ten rows leave on pin 69 (`ts_uart_text`, `fpga-read.mjs --text`). `fpga-clk` unit (counter against model clocks, UART bytes decoded) and `fpga-tp` pass; Gowin met timing, bitstreams `out/fpga/build/tp_m5` and `tp_m6`; not loaded.
- **F-37 clock tests, part 2: tester X (2026-12-19, builder).** `node fpga/build/build.mjs sd x`: the SDRAM tester with its clock from pin 10 x 4 = 112.896 MHz (define `SD_X`, PLL numbers and the screen's clock text only); Gowin 114.129 MHz against 112.892 needed, 0 violations; the 112.5 build unchanged (112.711 MHz, as before); not loaded. Owner steps and how to read the results are in `fpga/figures/clock-tests.md`.
- **F-19 confirmed, B3b read on the board, F-37 measured (2026-12-19, docs only).** The owner confirmed the reuse list (F-19). B3b on the real chip (room temperature, one run): PASS, sweep H passes in every cell even at tRCD/tRP 1 clock, CONTROL ERR 0, so it cannot show the chip's minimum; the die's datasheet is not public (design uses 3/3 from similar chips, C). F-37 board session: CLK0 set to 28.224 MHz exactly (`clk set 0 0 28224k`, `clk save`, kept over a power-cycle; the command is `clk`, not `pll_clk`); mode 5, 330 one-second readings: IN, MACH, PIX 28.223908 to 28.223910 MHz, both PLLs locked, lost 0; mode 6 28.125000 MHz; tester X PASS, window 11. R-X chosen (F-37). The monitor picture's steadiness is not yet confirmed by the owner (unknown); F5 waits for it. Nothing tried on a Pi 400.
- **Keyboard for the FPGA form (2026-12-19, Opus decisions F-41, F-42; docs only).** F-41: membrane first, PS/2 second. F-42 (owner requirement: end users need common hardware): any USB keyboard through a Raspberry Pi Pico bridge feeding the FPGA a serial stream (CH9350 frame format); membrane and PS/2 are developer bring-up routes; parts ordered by the owner (`docs/FPGA_BOARD_CHECK.md`). Pico firmware not written; the FPGA receiver is written (F5 part 4, tried over the PC's serial line only, not with a Pico).
- **Mode 5 picture confirmed by the owner; R-X confirmed; F5 brief written (2026-12-19, docs only; Opus).** The owner's picture check: on the owner's first monitor the bottom of the grey area waved in modes 5, 6, 0 and 2 alike; mode 2 is a standard 640 x 480 at 60 Hz, so the waving is not caused by our clocks or by the 896 x 524 raster (the owner suspected the monitor stretching the one-pixel lines and the checker pattern, which fits a moiré effect: an inference, not isolated). On a second monitor the owner said mode 5 looks fine and steady (watched by the owner for about a minute or two, not the full five minutes; one monitor, one run). So every R-X condition of F-37 is met and F5 is unblocked. `fpga/F5_BRIEF.md` is the builder's spec for F5 (decisions F-43 to F-51 in `fpga/DECISIONS.md`); not started. No tests run; nothing tried on a Pi 400.
- **F5 part 0: tools, tables and the pin 70 echo (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** Brief and decisions fixed from the Opus review (one commit). Board (V, one run): tester X read `USING PHASE A CAP 0 WINDOW 11`, so `SD_PHASE` = 10; the echo bitstream (`build.mjs echo`) returned all 8 bytes sent to /dev/ttyUSB1, so **pin 70 receives** (F-47's pin 71 fallback is not needed). `fpga/build/roms.mjs`, `fpga/gen-keys.mjs` (HID key table from `createPcKeyboard`, 210 of 512 entries), `fpga/gen-board.mjs` (palette, report template, `ts.cst` from `pins.mjs`), the two-clock harness `fpga/sim/board/`; unit `fpga-board-gen` (every key-table entry, 22 hand-written chords, palette, pins, template, planted wrong entry, duplicate pin and short line all found).
- **F5 part 1: the SDRAM controller and its port (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_sdram.v` (closed-page, fixed 12-clock job, power-up as the engine, DQM registers) and `ts_sdram_port.v` (registers at both ends of every crossing, slot rule, second user, counters); `sd_model.v` learned auto-precharge. Unit `fpga-board-sdram` (6 s warm) passes: 4 x 200,000 T-states at all 4 clock alignments, 0 wrong bytes, read byte in rd_q at SDRAM clock 16 in every read (taken at 24, LATE 0), refresh gap 704 (limit 1,757), no slot lost to a write, second user 4,096 accesses right, byte lanes, planted fault found, power-up log right. `fpga-sdram` passes unchanged. Gowin build not yet run (part 8).
- **F5 part 2: the board's memory (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_rom24k` (HOME+EXROM in 12 block RAMs from `out/fpga/roms/`), `ts_board_mem` (F4 port to ROM or the SDRAM port; `RAM_BRAM` fallback), `board_machine_top.v` and `machine_build.mjs` (F4's bench copied with two clocks). Boot 5 and paging 3 frames equal at SDRAM edges 0 and 2, int-mix 20 and the bram boot equal, planted ROM and RAM bytes found. Units `fpga-board-mem` (19 s), `fpga-board-memmix` (25 s). Not yet built with Gowin.
- **F5 part 3: the picture (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_doubler` (two-line buffer in one block RAM, 896 x 524 raster, frame mark with SLIP, palette, `ts_tmds`), video bench `video_bench.cpp` (three clocks, monitor-style decode). Pictures equal the JS frames with every row doubled at pixel phases 0, 3/8 and 7/8; syncs and enable exact; SLIP 0; 8 dropped edges give SLIP 1 and the next frame is the picture again, 1 dropped edge SLIP 0; line buffer margin over 1000 clocks. Unit `fpga-board-video` (22 s). Not yet built with Gowin. Mid-step Opus review next.
- **F5 part 3b: the first Gowin run of the board top (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** Skeleton `ts_top.v` (rPLLs, CLKDIV, ODDR, machine, SDRAM port, doubler, DVI) and `ts.sdc` with the machine clock declared as `clk_sd` divided by 4 (`create_generated_clock`, accepted by Gowin): 0 setup and 0 hold violations (worst setup 1.70 ns on `clk_sd`), 3,745 logic cells, 1,611 registers, 22 block RAMs (ROM 12 after splitting 16K + 8K, line buffer 1); SDRAM registers in I/O cells 114 of 117 (the write data needed `keep`; three constants). Also the first-commit fixes of the mid-step review (a machine reset is not a SLIP, brief and decisions figures corrected). Gowin does not print a per-path relation, so the 8.858 ns of the crossing paths is inferred (U). Nothing loaded into the board.
- **F5 part 4: keys (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_uart_rx`, `ts_keyframe` (one per pin: keyboard frames, developer frames 81 to 86, tape frames with a block-RAM buffer and the sum checked before delivery), `ts_hidkeys` (the table lookup, one usage at a time, two sources), `ts_membrane` (13 pins, 1,024-clock rows), wrapper `ts_keys`; bench `keys_bench.cpp` with a resistor model of the matrix. Every usage with no modifier, Shift and Ctrl equals the generated reference; both pins AND; dev frames from either pin; tape frames up to 255 bytes; bytes at 0.98 and 1.02 of 115200; membrane with ghosting right within one scan; planted swapped columns found. Unit `fpga-board-keys` (3 s warm). Not built with Gowin yet.
- **F5 part 5: sound (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_audio`: I2S for the MAX98357A from the machine clock (LRCLK 44,100 Hz exactly, BCLK 2.8224 MHz), the simulator's mix (speaker XOR MIC, tape at 0.25 through the amplifier's low-pass at shift 9, the AY at the 47 kOhm / 100 kOhm ratio of the worklet), one multiplier used twice, a one-pole DC block. Decoded as the amplifier would: format and edge spacing exact, every source's level within 1% of the formula, DC block 0 after 1 s, no overflow, planted dividers found. Unit `fpga-board-audio` (5 s).
- **F5 part 6: report, clock check, reset, CRC, dump (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_board_rst` (clock check against the crystal with the +-0.1% limits, locks, run, S1 with either idle level, LED 3, resets), `ts_framecrc` (CRC-32 of the 640 x 240 window, equal to the JS frames' in 4 boot and 5 mode frames), `ts_report` (template and field table in one block RAM, double dabble, toggle handshake `ts_xfer_m`, per-second figures `ts_stats`, screen dump 13,824 bytes), the one F4 change (`ts_machine`/`ts_mem` dump port, `m1_addr`, `ph_o`, `ff_o`, `border_o`); F4's `fpga-stock-*` run once and pass unchanged; tools `fpga-read --machine`, `fpga-screen`, `fpga-keys`. Unit `fpga-board-report` (8 s).
- **F5 part 7: tape from the PC (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_tape`: the developer frames' bytes go into SDRAM bank 1 through the port's second user (LEN, SUM), and play into EAR as the ROM loader's pulses (the tape starts when the PC tool says play, a developer frame, F-50; the board does not detect the loader); every EAR edge of a header and a data block (12,078 edges, 31.9 million T-states) equals the simulator's player, worst difference 0 T-states; stop and play again, bad sum counted and resend, 66,000 bytes through the serial pin with LEN and SUM right; tool `tools/fpga-tape.mjs`. Units `fpga-board-tape` (8 s) and `fpga-board-tapeplay` (73 s).
- **F5 part 8: the board top, the Gowin runs and the first board checks (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** `ts_top` complete (ts_board_rst, ts_readback, ts_keys, ts_audio, ts_tape, the machine, memory, doubler, DVI); Gowin: 7,344 logic cells, 4,009 registers, 26 block RAMs, 0 setup and 0 hold violations on every clock, the SDRAM registers in the I/O cells (116 of 117); `--ram bram` and `--static-phase` builds also meet timing. On the board (B4): CLOCK OK, locks, the stock ROM boots (frame CRC DF0E1EB8 equals the JS machine's frame 199), typed `PRINT 2+2` shows 4, a TAP loaded from the PC runs "HARDWARE LAB TAPE OK". Unit `fpga-board-top` (1 s).
- **F5 end-review fixes (2026-12-19, builder; `fpga/figures/tangnano20k.md`).** Docs brought up to date first (overview, handoff, status, runbook log: the stock machine has been on the board; budget 7,344 logic cells, about 7,000 left). `fpga-board-tapeplay` (73 s) is a step-end unit. The report's commit stamp is 7 hex digits of HEAD plus 0 (clean tree) or F (dirty tree). USB usages with bit 7 set press nothing (RTL and reference, one test line). The membrane's row counter follows HOLD. Figures corrected: REF is about 168,000 a second (672 clocks apart: a refresh waits for a free slot), the block RAM breakdown, the CLKOUT to CLKOUTD phase marked U, two ways to cover the netlist gap. Board checks on a clean build (monitor not connected): the CPU reading the SDRAM at 187 reads a second (a PEEK loop) and up to 7,573 reads and 4,181 writes a second (hangman after its tape load: 6,299 bytes loaded by `fpga-tape.mjs --play`, the game runs): LATE 0, GAP 703; the old "LATE 0" was with RD 0 and proved nothing; LATE 0 at the full read rate is still inferred.
- **F5 part 9: step end (2026-12-19, builder).** `fpga-board-boot` (316 s: 300 frames, 17.6 million rows, RAM and every picture equal) and `fpga-board-programs` (173 s: androids 150 frames and int-mix 20 frames at SDRAM edge 2, equal) pass under the heavy lock; the Gowin netlist trace is a known gap (the netlist is encrypted, `fpga/figures/tangnano20k.md`). Waiting for the Opus end review.
- **F6 part 0: the JS reference (2026-12-19, builder).** The brief's Opus-review fixes first (commit 3ded22a: reset gated by the doubler's `synced`, planted late sample at 8 clocks, the FIFO strobe rule, SEG 440, decoder state machine, AVI checksum and ACR plants, mode 3 range note). `fpga/hdmi-ref.mjs` (packets, ECC by long division, TERC4, DVI video words, `expectedLine`, `makeStream` for the choice of each slot's packet, a preamble-driven `decode`, `checkDecoded`), unit `fpga-hdmi-ref` (`tests/fpga-hdmi.mjs ref`, 1.4 s): the eight hand vectors and four checksums match the brief, 1,002 random packets round trip, 2 frames decode with every check passing; planted flipped bit, swapped TERC4 entry, AVI checksum off by one and a dropped sample are each found.
- **F6 part 1: `ts_hdmi` alone (2026-12-19, builder).** `fpga/rtl/ts_hdmi.v` (schedule of 4.1, FIFO of 4, packets with ECC, TERC4, three `ts_tmds`, registered selector; the elaboration stops by an undefined module when HT - HA < 126; `ifdef PLANT_ACR` bench only), bench `fpga/sim/hdmi/` (`hdmi_top.v`, `hdmi_bench.cpp`), unit `fpga-hdmi` (`tests/fpga-hdmi.mjs unit`, 4.8 s warm, 9 s of builds): machine raster 3 frames and modes 2 and 3 one frame each, every word equals `expectedLine` fed the bench's strobe list, all decode checks, totals equal the reference (machine 2,200 samples, 45 ACR, UR 0, OV 0), video words equal plain `ts_tmds`; planted ACR bit found at line 1050 block 0 only, dropped strobe found at sample 100. Deviation: the Extended Control Period check is once per frame in mode 3 (26 control characters after its island).
- **F6 part 2: the crossing and the doubler with HDMI (2026-12-19, builder).** `ts_hdmi_xs.v` (toggle, three registers, edge detect, 16-bit sample copy), `ts_doubler` parameter `HDMI` (counters delayed 2 clocks, `ts_hdmi`, rst = registered `!run || !synced`) and ports `smp_stb`, `smp`, `hd_*`, `ts_audio` port `smp_o`, `ts_top` tie-offs (DVI unchanged), the F5 crossing list updated; bench `board_machine_top.v` (`BOARD_HDMI`: a sample counter in `clk_mach`, `--late`), `video_bench.cpp` (`--hdmi-dump`), unit `fpga-board-hdmi` (`tests/fpga-board.mjs hdmi`, 25 s): boot 3 frames at phases 0 and 3/8, modes at 7/8, 2 whole frames each, pictures equal the JS frames (every row twice), SLIP 0, 1,467 samples in order, UR 0, OV 0, AS 2,153 and ACR 44 in the run, every decode check passes; planted sample changed 8 clocks after the toggle found (299 twice, 300 missing); a machine reset in frame 2 leaves UR, OV, SLIP at 0. Impacted units run once and pass: `fpga-board-video` (85 s), `-audio`, `-mem`, `-memmix`, `-sdram`, `-keys`, `-report`, `-tape`, `-top`, `-gen`, `fpga-tp`, `-clk`, `-sdram`. **Stopped for the Opus mid-step review.**
- **F6 mid-step review fixes and part 3 (2026-12-19, builder).** Fixes (154d8d1): the `h-reset` block decodes the frames after the restart (3 whole frames, 4,716 packets all syndrome 0, 2,201 samples in order from the first one after it); `ecpAny` needs one extended control period a frame and none more than 50 ms apart; brief text for D3 (ours holds D3 high and drops it on the island's first packet character; hdl-util keeps it high; bench-only `D3_ALWAYS1` to try on a screen) and for the extended control period (not a deviation); right sample `(0x8000^n)&0xFFFF`. **Gowin trial** of `ts_hdmi` + `ts_hdmi_xs` (`figures/tangnano20k.md`): the undefined-module trick accepted, ECC 11 levels 13.9 ns (21 ns slack at 28.224 MHz), about 1,135 cells more than the DVI encoders (1,485 with them), 0 block RAM; `set_max_delay` accepted but inert beside the async clock groups (written into the figures instead of `ts.sdc`). **Part 3** (b7797c5): `ts_tone.v`, `ts_screen`/`tp_core` parameter `HDMI`, `build.mjs tp N --hdmi`, unit `fpga-tp-hdmi` (modes 2, 3, 5, tone equals the Node sequence, strobes exact, planted NUM 8 found), three bitstreams `out/fpga/build/tp_m{2,3,5}_hdmi/impl/pnr/*.fs`: 0 setup / 0 hold violations, +660 to +700 cells and +464 registers over the DVI builds (`figures/test-pattern.md`); the DVI tp builds are bit for bit unchanged. Impacted units run once, pass: `fpga-tp`, `-clk`, `-sdram`, `fpga-board-*`, `fpga-hdmi*`, `fpga-tp-hdmi`. Not loaded on the board. **Stopped before part 4.**
- **F6 part 4 and step-end docs: the machine with sound over HDMI (2026-12-19, builder).** `ts_top` under `HDMI_AUDIO` (`ts_hdmi_xs`, `ts_doubler #(.HDMI(1))`), `node fpga/build/build.mjs ts --hdmi`; the report gains the line `HD AS 44100 ACR 0900 UR 00 OV 00` (source ids widened to 6 bits, 13 lines; `fpga-board-report` checks AS, ACR, UR, OV). Gowin from a clean tree (8427c29), 0 setup / 0 hold: **8,661 cells, 4,742 registers, 26 of 46 block RAM, worst slack 1.338 ns** against 7,324 / 4,017 / 26 / 1.618 ns for the DVI `ts` rebuilt (HDMI sound = +1,337 cells, +725 registers; spare for new hardware about 5,700). **On the board (SRAM): `HD AS 44101 ACR 0900 UR 00 OV 00`, CLOCK OK, SLIP 0, LATE 0, frame CRC equal to the DVI build's, PRINT 2+2 and hangman by tape work, UR/OV 00 after 610 s.** Not heard yet: the machine's own sound over a screen's speakers (owner). Docs: `figures/tangnano20k.md`, `compare-nextnano.md`, `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`. **Stopped before the end-of-step Opus review.**
- **F6 end-review fixes and the owner hearing the machine (2026-12-19/20, builder).** The owner heard the machine over HDMI (tape loading tones, Hangman: picture and sound correct; low tone left, high tone right in the test patterns; commit cca449f). Fixes: UR and OV print as 2 hex digits (`HDUR`, `HDOV` in `gen-board.mjs` KINDS; the bench case now expects 82 for 130); `tests/fpga-board.mjs` prints the CLOCK BAD line `ls[13]`; `ts_report.v` header says 430 characters; stale docs (the false "nothing has run on a Pi 400" removed; picture looked at, sound heard); the cost written down correctly (+1,337 cells, +725 registers, spare about 5,700; where it goes, cheap savings not done: `DECISIONS.md` F-52, `tangnano20k.md`); `tools/fpga-read.mjs` checks `fuser` on the port and its timeout message names the bytes that arrived and the ports tried. AS 44101 is expected (the report second is 27,001,000 crystal clocks); mode 3's doubled beep (CTS 30,000, N 6272 is the legal 27 MHz row) has no cause in the logic (monitor likely, left alone).
- **F6 part 6: `ts` builds HDMI by default (2026-12-20, builder).** `node fpga/build/build.mjs ts` is the machine with sound over HDMI (`out/fpga/build/ts/impl/pnr/ts.fs`); `ts --dvi` gives the DVI machine (`out/fpga/build/ts_dvi/`); `tp` modes unchanged (`--hdmi` still selects the tone patterns). Clean tree (976c8e2), Gowin one run: 8,732 logic cells, 4,742 registers, 26 of 46 block RAM, 0 setup and 0 hold violations (the same source built 8,633 on a dirty tree and 8,661 in part 4: placement noise of about 100 cells between builds, so the cost figure is +1,300 to +1,400, not exact). SHA-256 of `ts.fs`: dd08352fa2c19d274cd13c4f60b16829a83a79d38a4a472f1c2ba251f3c3cf87. Loaded (SRAM) and read: CLOCK OK, CRC DF0E1EB8, SLIP 0, LATE 0, `HD AS 44101 ACR 0900 UR 00 OV 00` (UR and OV now in hex); after a reset the typed `PRINT 2+2` shows 4 in the screen dump; the hangman TAP loaded (LEN 6299 SUM 902B, ERR 0, play ended, the program runs, HD line unchanged). Not published to the site.
- **F6 HDMI build published (2026-12-20, owner: "publish the HDMI bitstream to the site").** `site/fpga/ts2068-fpga-hdmi-976c8e2.fs` (SHA-256 dd08352f...3c3cf87, clean tree 976c8e2) on the `/fpga/` page for the Tang Nano 20K; the e66fb49 DVI build kept as the previous version. Page: HDMI sound works on the owner's monitor (one monitor), no ordinary keyboard yet, same clock setup. Nothing claimed about a Pi. `tools/pages-prep.mjs` copies the directory; unchanged.
- **F7 parts 0-1: SD pins and the SPI master (2026-12-19, builder).** Part 0: the SD pins CS 81, MOSI 82, SCK 83, MISO 84 read from NextNano's `.cst` (C); Sipeed's schematic not reached (U), in `fpga/figures/f7-rom-sets.md`. Part 1: `ts_spi` (mode 0, 32 and 576 clocks a byte), `fpga/sim/spi/sd_card_model.h` (bit-level SPI card) and bench; unit `fpga-spi` (36 checks, 3 planted faults found).
- **F7 part 2: the boot program (2026-12-20, builder; F-73).** `fpga/boot/boot.asm` 5,571 bytes of 6,144 (3 block RAMs), FAT32 and FAT16 (FAT16 cost 296 bytes), menu, NEEDS words, hand-over; JS boot bench with its own byte-level SD card; cards by system tools (C1-C5, C9, CL; LNXTEST BANKS.BIN in 2 runs); unit `fpga-boot` (tests 1-10, planted faults found); key to hand-over 5,182,129 T for LNXTEST and 1,817,909 T for LEAPV2, each within 10% of the arithmetic in `fpga/figures/f7-rom-sets.md`.
- **F7 part 3: the boot-mode map, the latch, the hand-over, the write guard (2026-12-20, builder).** `ts_bootrom` (3 block RAMs), `ts_romctl` (boot ports, SPI master inside, bank-2 writer, image counter, 1 ms reset pulse), the bank-2 path in `ts_board_mem` and `ts_sdram_port`, the outside-port interface on `ts_machine`, the four SD pins in `ts_top` and `pins.mjs`; units `fpga-rom-map` (the maptest image, its page-0 program, 3 planted faults found), `fpga-rom-map2` and `fpga-rom-map3` (Leap V2 from bank 2 and the mixed map equal the JS machine's 5 frames; a flipped byte on the SDRAM path found), `fpga-board-sdram` (bank-2 traffic added: 0 wrong, LATE 0, gap 704). Gowin trial (V): the F7 row of `fpga/figures/budget-by-module.md` (F-66: the figures live there only). Mid review next.
- **F7 part 4: serial image frames, the menu return, the report lines, `fpga-load.mjs` (2026-12-20, builder).** `ts_keyframe` takes 87 (select), 88 (image bytes), 89 (start) and 8B (menu) on either pin; `ts_romctl` gains HOLD, the serial bank-2 writer (one write per 8 clocks), the refusals counted in IERR and the `LOADER` parameter (0 in the `--ram bram` build: no bank 2, frames refused, 8B and the S1 menu ignored); `ts_board_rst` makes the S1 long press (2.000 s) a menu event and no reset; the report grows to 16 lines (ROM, IMG, P71; kind `s`, sources 35-46) and FRAMES is cleared by `mrst`; `tools/fpga-load.mjs` (`--leapnext-build`, resend once), `fpga-keys.mjs --menu`, `fpga-read.mjs` for 16 lines. Unit `fpga-board-load` (tests 1-7: Leap V2, LeapNext and commands.bin equal in bank 2, refusals, 8B, P71/E71, planted dropped frame and `PLANT_NOHOLD` found, DIV 245, LOADER 0); `fpga-board-keys`, `-report` (S1 `LONG`), `-top` (also the NO_LOADER lint) updated. Gowin figures come with part 5.
- **F7 parts 5 and 6: the build, the step-end units, the board, `fpga-card.mjs` (2026-12-20, builder).** Gowin (V): the whole of F7 built, 0 setup and 0 hold violations, within the step's cell and block-RAM limits by a margin smaller than Gowin's run-to-run noise (figures only in the F7 row of `fpga/figures/budget-by-module.md`, F-66). Step-end units: `fpga-board-boot` now `BOOT_RUN` with the real `boot.bin` and no card (hand-over after 960,198 T-states, then 300 frames equal the JS machine), `fpga-rom-leap` (hand-over after 3,326,334 T-states, bank 2 equals the files, 300 frames equal the JS leap-v2 machine), `fpga-board-programs`, `fpga-stock-boot`, `fpga-stock-programs`. Board (no card): checks 1 to 9 of the brief passed, Leap V2 and `roms/commands.bin` loaded over serial, the menu equal to the bench byte for byte, LeapNext's files sent with LEN and 16-bit SUM equal at the bank-2 writer (bank 2 is not read back on the board; byte for byte in the benches); serial 9.3 KB/s. `tools/fpga-card.mjs` and unit `fpga-card` (the tool's folder boots in the JS bench; a HOME of 16,383 bytes refused); docs and the FPGA note complete.
- **F7 end review (2026-12-20, fresh Opus): `fpga/F7_END_REVIEW.md`. No blocker; F7 can close.** Fixed: F-66 copies in the note and here, the board's image claims (LEN/SUM at the writer, not a read-back), the note's "1 s start-up wait" (there is none), the note's three-forms, demo and friend lines, the `fpga-card` refusal checks that could not fail. For the builder with F8's first RTL change: an 89 whose last name byte is outside `$20-$5F` is refused without IERR + 1, and a refused 89 leaves the name partly shifted (drop the logic's character check, as the brief says).
- **F8 parts 0-5: the gateway built and measured (2026-12-20, builder).** The register pair and `$00-$0F`, command hardware `$30-$37`, the 256-byte store (one block RAM), command banks over `$2000-$3FFF` from the SDRAM, the door comparators with the same-fetch patch, the I/O-T1 snoop, the GW report line. HDL equal to the JS F8 fit row for row: store, snoop, 38 typed and direct door scenarios and 7 planted door faults found (more in the register, store and snoop units), androids 150 frames and int-mix 20 frames with pictures; the cold boot with `*FILL 40` typed is equal up to a K1 known stop (T80's WZ). Gowin (V): inside the step's cell and block-RAM limits, 0 setup and 0 hold violations; the hooks over their first limit, decided F-89 (figures only in the F8 row of `fpga/figures/budget-by-module.md`, F-66). Mid review `fpga/F8_MID_REVIEW.md` (I1-I5 done). Not tried on a Pi 400.
- **F8 part 6: the board checks (2026-12-20, builder).** On the Tang Nano 20K with the F8 build (RAM): 1 `CLOCK OK`, `GW 0 BANK FF DOOR 0 ENT 0000`, Classic CRC DF0E1EB8; 2 `OUT 39,0: PRINT IN 47` on Classic equals the JS stock screen (nothing answers); 3 CLASSICX over serial: `ROM CLASSICX SERIAL BANKS 05`, `GW 1`, CRC DF0E1EB8; 4 the same line prints 76, equal to the JS F8 fit; 5 first read-back of bank 2 (`gw-readback.tap`): sums 42606, 62287, 42413, 20311, 58554 and 57344 for the bank past the last, screen equal to the JS F8 fit; 6 `*FILL 40`: screen equal, `DOOR 1`, `ENT 0003`; 7 `*PUT 1`: `J Invalid I/O device`, equal; 8 `demos/gateway.tap` runs to its end screen, equal to the JS F8 fit; 9 its 500 `*FILL 40` took **561 frames, exactly the JS figure**, `ENT 0205` (517 doors) after the run; 10 menu then 0: Classic, `GW 0`, CRC DF0E1EB8; 11 five reads over 5 minutes: LOST 0, SLIP 0, LATE 0, ROM and GW lines unchanged; 2b Leap V2 over serial: `GW 0`, screen equal to the JS leap-v2 machine. The board runs the F8 build with Classic. End review needed. Not tried on a Pi 400.
- **F9 parts 4 to 6 (2026-12-20, Sonnet builder).** Part 4a the hold; 4b the byte-serial movers `ts_dma_mv` (over their first limit, raised by F-91): seven move scenarios equal to the JS F9 fit in rows, records and end RAM, MVFLAGS late 0 bad 0, pictures with a 16-tick mask after a JS write (D = 25 is below the picture's 8-tick groups; the planted fault is D = 32), planted faults found (down copy run up, target lane off by one, D = 32). Part 5: the report line `DMA`, `TS_DMA_ON` 1; the first build's thin worst slack stopped it (`fpga/stuck/F9-3.md`); F-92 (job latches load on every idle clock) fixed the timing, measured as medians of three builds; the step's cell budget overrun was accepted (F-93); figures only in the F9 row of `fpga/figures/budget-by-module.md` (F-66). Part 6: board checks 1 to 7 passed on `dda9dd60` (RAM only, the owner's SD card in, menu keys 0, 1, 2), `fpga/figures/f9-memory-dma.md`; the board holds the F9 build with Classic running (CRC DF0E1EB8). Not tried on a Pi 400. The owner's S1 held 2 s is still not tried (M5).
- **F9 end review (2026-12-20, fresh Opus): `fpga/F9_END_REVIEW.md`. No blocker; F9 closes.** The Gowin figures are the reports' (V); the DMA matches `core/dma.js`; the board checks hold where redone (CRC DF0E1EB8, `$04` = 81, a typed `*dma` loop 33 frames on the board and the JS F9 fit). Added: `fpga-dma-move-cross` (copies across `$8000`), `rom-compare-f9` and `programs-f9`. Not on the bench: `fpga-f9-memory`, `dma.tap` and the typed `*` words (board screens only). **Owner: F10 cannot start under the 11,700 ceiling (F-93).** Not tried on a Pi 400.
- **F9 part 3, SDRAM word jobs (2026-12-20, Sonnet builder).** `ts_sdram` kind 3 (word write under a 4-bit mask) and the port's DMA user (word read at phase 0, word write at phase 6, the read left out when `slot_want`). `fpga-board-sdram` extended: 4 edges x 40 bursts, banks 0 and 3, all 16 masks, 0 wrong words, CPU LATE 0, refresh gap 704 (limit 1,757), planted `slot_want` ignored found (gap 19,648). F-90 (front limit 400) in force.
- **F9 part 2, the DMA front (2026-12-20, Sonnet builder): STOPPED by F-79, `fpga/stuck/F9-1.md`.** `ts_dma` (registers, the checks, `left`/`MORE`/`ERROR`, stop) equals the JS F9 fit in `fpga-dma-regs`; the trace writer draws a DMA go's stall (mask M6, `fpga-dma-stall`). Gowin synthesis: the front is 382 to 388 cells (three stamps), limit 260; a fresh Opus decides. Mid review I3 to I5 done. Nothing moves yet (parts 3 and 4); not on the board.
- **F9 part 1, the memory part (2026-12-20, Sonnet builder): `ts_mapper` (8 slots, 224 banks and 1 system bank, `$10-$1F` and `$38-$3F` through the `$27`/`$2F` pair), the contention and doors hooks, SDRAM bank 3, `$04 = $41`.** Tests: `fpga-f9-fit`, `fpga-mem-slots-*` (the 12 scenarios equal the JS fit; 5 planted faults found), the stock and F8 units unchanged. Gowin trial (V, synthesis): mapper 92 cells, hooks about +98 (`fpga/figures/budget-by-module.md`). Not built: the DMA (parts 2 to 4). Not tried on the board or a Pi 400. Also: the F8 boot ROM fix of the same day (`fpga/F8_END_REVIEW.md`).
- **F8 end review (2026-12-20, fresh Opus): `fpga/F8_END_REVIEW.md`. No blocker; F8 can close.** The Gowin figures match the measured reports and the board's build is the committed RTL; board checks 1, 3, 4, 6 and 10 redone or recomputed (check 3's CRC equals the JS F8 fit's frame 199; check 5's sums equal the file's: 16-bit sums, not byte for byte); LeapNext's files load on the F8 build. `fpga-f8-classicx` had never passed on record: run once, passed. Fixed: F-66 copies here, in OVERVIEW and HANDOFF; `fpga-f8-fit` now reruns when `ts_doors.v` changes; OVERVIEW rows, a `PI_HARDWARE.md` line, the note's board paragraph. F9's cell gate is met (figures only in `fpga/figures/budget-by-module.md`). Not tried on a Pi 400.
- **Engine core parts 0-1 (2026-12-20, builder).** Part 0: `fpga/sim/scld2/engine-seq.mjs` (seeded sequences, classes counted from the parameters, hand cases, planted sequences) and `engine-ref.mjs` (`core/scld2.js` unchanged on a stub bus: per access presented/performed clocks and hold, per command P and tally, FNV hashes of the state); unit `fpga-engine-ref` (3 seeds, 2,724 commands, 56 classes at least 5 times). Part 1: `fpga/rtl/scld2/` front, pace, engine, rect (fills, records); Verilator bench `engine_bench.cpp` with the replay rule, models A/B/C; unit `fpga-engine` (908 commands of kinds 1 and 4 in modes 0-6: no difference in models A, B, C, P exact, tally exact) and `fpga-engine-plant` (10 planted faults and `--lose-write`, each found where expected). Nothing measured in Gowin yet.
- **Engine core part 2 (2026-12-20, builder): copies and scroll.** `scld2_rect` copy op (whole path through a two-word funnel with overlap direction, maximal free runs when the box is clipped with a covered cell, 16-colour pixel path, whole-cell record copy) and the engine's scroll (copy then fill, cursor row). Unit `fpga-engine` now kinds 1, 2, 4, 5 (908 commands, seed 1, models A, B, C no difference; seeds 2 and 3 also clean; model A pass rule 0 late of the commands it applies to); `fpga-engine-plant` 14 planted faults and `--lose-write` found. Whole-path copy takes about 5 clocks a destination word (target 2; paced 8.06). Mid review needed.
- **Engine core part 3 (2026-12-20, builder): lines and points.** `scld2_line` (17-bit Bresenham as JS `line`, stock's rule stops and answers, `ans_clr`/`ans_we`) and `scld2_point` (the one-entry write-back record cache, OVER/16-colour read-modify-write, KEEP bits, covered lookup); `view_left`/`view_top` latched at `go`; the 16-colour pixel copy now 5 clocks a pixel (X_NEXT folded into X_WR). `fpga-engine` runs every kind: seeds 1 (models A, B, C) and 2 (B) with no difference, pass rule 101 commands 0 late, per-kind P-exact counts and the split of late ones printed (kinds 7 and 8 are all late: reported, not failed, D1/D3), class counts on the unit's own sequences; three more planted faults (LINE, STOCK, CACHE), 18 plus `--lose-write`, all found. About 52% of the unit's commands have work (the rest are stops, empty windows, covered boxes, boxes outside): seed 2 added instead of 80%. Throughput below the brief's table stays recorded as D5 (no speed work). Not done: M5 tidy.
- **Engine core part 4 (2026-12-20, builder): the Gowin build, figures and docs.** `w_engine` wrapper, `engine.cst`, `engine_gowin.*`, `engine_build.mjs`; one run of 32 s (Gowin refused the load registers written from two always blocks: merged into the control block, unit rerun with no difference). **Measured (V): E_core 4,348 own cells, 4,505 PnR-scaled (C), 1,406 registers, 0 block RAM, 0 DSP, Fmax 44.235 MHz, setup slack 12.824 ns, hold 0.317 ns.** Over the audit's 2,200 line; the recomputed whole-machine middle is about 16,800 (release), over both 13,000 and 14,400. Rows in `fpga/figures/budget-by-module.md`, note `fpga/figures/engine-core.md`, HANDOFF, OVERVIEW, owner question 3, SCLD2_FIT updated. End review next.
- **Engine 2 part M2 (2026-12-20, builder): fills and copies in microcode.** `scld2_mc.uc` 327 words of 512; units `fpga-engine2` / `fpga-engine2-plant` (no difference in models A, B, C; ten plants and lost write found); E2_core 1,169 (1,174 scaled) unchanged, met against 1,200; mid review needed (program size).
- **Engine 2 part M4-1 (2026-12-21, builder): the joined top and the frozen port list (F-124).** `scld2_e2_top.v` joins front, core and pace; front gains `r_hold`, `mode_wr`, `cpu_hit`; `engine_top.v` and `w_engine.v` use it; `fpga-engine`, `fpga-engine2`, `fpga-engine-plant` pass (same hashes, no behaviour change). Port list frozen from this commit.
- **Engine 2 part M4-2 (2026-12-21, builder): ROM 1,536 and the sequencer (F-121).** `scld2_mc_rom` two arrays (1,024 + 512) with a registered select, alone: 36 LUT, 3 block RAM exactly; 11-bit PC/stack, JMP/CALL reach 1,024-1,535 by cond[0]; `ucasm` writes `ucode.hex` + `ucode_b.hex`, new refusals (COND0 at 1,536, JMPD above 1,023, BT/BF page, FALLOFF), present program words unchanged (hash 923415497298 unchanged); plant ROMPAGE found with the crossing copy (`fpga/sim/scld2/cross_program.mjs`); `fpga-ucasm`, `fpga-engine2`, `fpga-engine2-plant` pass.
- Engine 2 M4 limits settled (2026-12-20, designer, O1): skeleton 1,550 kept, complete engine stops over M4-3's median + 100 (never above 1,800), front 820; OVERVIEW and HANDOFF brought in line (F-123).
- Engine 2 part M4-3 (2026-12-21, builder): the skeleton with the new hardware (16 answer bytes, `full`, `scld2_mc_word`, acts 26-31, conditions 27-30) built and tested; Gowin, three stamps: skeleton 1,394 of 1,550, E2_core 1,499, front 805 of 820, 3 block RAM, Fmax 41.6 MHz, 0 violations; STOPPED: `scld2_mc_word` reads 481 in the joined report against its 360 (349 alone; data unit 209 against 410), `fpga/stuck/M4-3.md` waits for a decision.
- **Engine core part 5 (2026-12-20, builder): end-review fixes, closed.** M7 `endif` on its own line in `scld2_line.v`; M8 tidy (`ai` removed, `eng_set` merged into `romset`, `explain()`'s unused `o`); M5 recorded as a deviation in `fpga/ENGINE_BRIEF.md` (answers and status are checked through CPU reads); M6 not done. `fpga-engine` and `fpga-engine-plant` once: no difference, 18 plants and lost write found. No Gowin rerun (the figure stands; the tidy removes only unused or duplicate registers). No more work on this RTL: `fpga/ENGINE2_BRIEF.md`.
- **FPGA docs brought up to date (2026-12-19, docs only).** `docs/FPGA_OVERVIEW.md`, `docs/HANDOFF_FPGA.md`, `fpga/figures/clock-tests.md`, `docs/RUNBOOK_FPGA_AFTERNOON.md` corrected to the true state; new rule: every agent that decides or measures updates the overview and handoff in the same task.
- **H1: LeapNext as a dev ROM choice (2026-12-11, builder; owner approved LeapNext's change to this repo; not tried on a Pi 400).** `SLOTS.rom` / `ROM_LABELS` `leapnext` ("LeapNext (new Leap V2)"); three files in `roms/` (`leapnext-0.rom`, `leapnext-1.rom`, `leapnext-banks.bin`, LeapNext build `96e2d4985e6c`, SHA-256 in `roms/README.md`) loaded as HOME, EXROM and command banks like `commands.bin`; no video ROM; choosing it fits the SCLD 2 and at least 512K (`leapNextNeeds`, also applied to a later pick or a machine file); the Leap key profile; a tape says "LeapNext has no tape" and the picture-tape upgrade leaves it alone. Tests `tests/leapnext.mjs` and a block in `ui-behaviour`. Known limits for LeapNext in the lab: `roms/README.md` (one `OUT 47,n` crashes it until LeapNext P4.5).
- **Spec summary: a "Video part: what it must do" section (2026-12-11, owner's decision).** For a person building the video part on an RP2350: two pictures in every mode (mode 6 too) are *desired, not required*; modes 1-5 flipping with one mode 6 picture is acceptable, or more memory found. Z80 access times by speed (computed) and the invented numbers listed. The simulator has no one-picture-in-mode-6 setting. Docs only.
- **Spec summary brought up to date (2026-12-11).** `docs/TS2068 dream machine spec summary.md` (the owner's copy of the group summary) checked against the docs: sound, keys, network, `m:`, `*sprites`, `*store`/`*fetch` and `@` functions marked built; command ROM 40K (five banks), outside RAM 2,568K; the bandwidth table redone in RAM slots (the processor takes a whole slot a cycle; peak, not average, display); the LUT estimate (9,000 to 14,000) told apart from the chip size (20,000 to 25,000); Pi status (releases 1-3, 4x smooth, 8x best effort). `GROUP_SPEC_SUMMARY.md` points to it (its line numbers are cited elsewhere, so it was not rewritten); README demo count fixed. Docs only; no tests run.
- **Releases 2 and 3 published and installed on the Pi (2026-12-10, owner).** Release 2 (`card-2026-12-10-r2`: Christmas demo, kiosk keys fix, whole Update note) and release 3 (`card-2026-12-10-r3`: gentler Christmas music, 45 s start-up settle in the step-down) were each built as a draft by the `card` workflow, rebuilt and signed here (`tools/release-sign.sh`), then published as latest on the owner's word. The owner's card, started from release 1, installed both through F9 > System > Update (Check, Install) and each restarted fine; after 3, Christmas stayed at 4x on the first start. Not yet done: a fresh write of the newest image booted; the owner says the new music sounds okay, better on the PC than on the Pi, and does not want it worked on now. The earlier drafts (release 1 test builds) are left for the owner to tidy.
- **Christmas demo, owner's first hearing (2026-12-10).** Release 2 installed from the lab's Update on the Pi card (worked). On the Pi: the Christmas demo could not hold 4x (stepped to 2x; reason text not yet known), and the music sounded slightly out of tune and like a "disco version". Here the Christmas frame cost matches the Showcase's (4.7 and 4.5 ms a frame at 4x; 3.1 and 3.4x to spare), so the cause is not found. Music changed (not yet heard): the bass is a root and a fifth on beats 1 and 3 (not octaves every other step), chord stabs on beats 2 and 4 (not every off beat), drums on the beats only, and the chords were re-chosen to sit under the tune and its harmony; tune and harmony notes unchanged (christmas-player 26 checks). Owner's finding on the Pi: the step-down to 2x happens only on the first start of the page; choosing 2x then 4x again holds 4x, and so does Christmas after Showcase. So the cause is the cold page (the browser still compiling the core), and Christmas is about 40% dearer than Showcase in the machine alone (2.2 against 1.5 ms a frame at 4x, Node). Change: a machine just started is judged only after 45 s (START_SETTLE_SECONDS; a step down still waits 20 s). step-down test 26 checks. Not tried on a Pi 400 after the changes.
- **Christmas demo C4: the front page (2026-12-09, builder).** `site/img/demos/christmas.png` (`node tools/site-capture.mjs christmas`), the card second in the demos grid of `site/index.html`, fifteen to sixteen there and in `README.md`; the demo list is now 16 buttons, so `.demo` in `app/app.css` is 4 px shorter a button (padding 0, line heights 15 and 12) to keep the Demos panel from scrolling at 1024 x 600 (`ui-layout`); `ui-behaviour` counts 16; `demos-page:christmas` starts it from the panel.
- **Christmas demo C3: scenes 3 and 4 (2026-12-09, builder).** The sleigh: Santa and five reindeer-parts as 7 sprites, one `*SPRITES` a pass, bobbing; `*CAMERA` scrolls the night (2 dots a pass, seamless round the 256-dot picture) and `*FLIP` shows two identical pictures (captions printed on both); sleigh bells are the player's noise channel. The greeting: MERRY CHRISTMAS from 77 `*BOX`es (DATA), a shadow, 16 palette entries rolled one a pass along a 32-colour wave (a full turn about 11 s), two Showcase-style firework bursts out of the `*FETCH`ed tables (made by `christmasBlock`), the bang `POKE 63366,1`. SPACE goes on a scene, BREAK gives the machine back (camera 0, sprites off, stock interrupt), SPACE after scene 4 or 720 frames of it goes round to the snow. One round is about 4500 frames (90 s at 50 frames a second), of which about 34 s is painting behind the cards; the music loop is 64 s. Two rounds run at 4x with no report. `demos:christmas` 21 checks. Looked at, not heard; not tried on a Pi 400.
- **Christmas demo C2: scenes 1 and 2 (2026-12-09, builder).** `demos/christmas.bas`: a snowy village at night (36 flakes of three sizes moved by one `*SPRITES` a pass, three flakes put back at the top a pass, wind from `@frames`, windows and stars twinkling by `*PALETTE`), and the tree (palette entries 200-207 recoloured one a pass, presents under it one at a time); each scene is painted behind a card that says what is being made; captions name the words. The tape is `xmas` on `c:` (`c:christmas` is 9 letters, over the 8 `c:` allows). 23 flakes a second at 4x and 8x, none bounces back up. Looked at, not heard; not tried on a Pi 400.
- **Christmas demo C1: the music (2026-12-09, builder; `XMAS_DEMO_PLAN.md`).** The Showcase's player is now shared: `demos/music-player.inc` (the player, its numbers set by the file that includes it) with `showcase-player.asm` + `showcase-tune.inc` (the Showcase's code is byte for byte what it was) and `christmas-player.asm` + `christmas-tune.inc`: Jingle Bells' chorus, We Wish You a Merry Christmas twice, and a tag, 256 eighth-note steps of 15 frames (120 beats a minute, 64 s round), written note by note and a third-below harmony. `christmas-player` 26 checks: the pitch of every one of the 256 steps and where each note starts are read from the chips and compared with the melodies as sung. Heard by no one; not tried on a Pi 400.
- **Root tools: build the image and write the spare card without typing sudo (2026-12-09; owner asked).** `tools/root/`: `install.sh` (the owner runs it once with sudo; `--register /dev/sdX` marks the spare card) puts `ts2068-build-image [--release N]` and `ts2068-write-card [--check]` in `/usr/local/sbin` as root's and one sudoers rule for exactly those. The writer refuses anything but exactly one removable ~30 GB disk whose disk id was registered or left by an earlier write (so the original working card is never written), writes the newest developer image and reads it back. The build runs the repo's own scripts as root: while the rule is installed, whoever can change the repo has root here. `root-tools` 15 checks (no root needed).
- **The Pi says where it is (2026-12-09).** `/pi/info` gives `address` and `hostname` (`pi-bridge.py`, `own_address`: a UDP connect sends nothing); the five seconds of "F9: lab" at power-on adds `ts2068.local · 192.168.8.x` (or "no network"), and the status line keeps it. `pi` 48. Needs the new lab on the card.
- **Public card release 1 (2026-12-10).** Published (`card-2026-12-10`, signed with the main key) and booted by the owner on a Pi 400 from the spare card: about 25 s to the 2068, F9 opens the lab, Wi-Fi joins, Update says up to date, smooth at 4x. Found: the Update screen cut a release note after two lines (fixed here, goes out in release 2); picking a demo from the kiosk's lab left the keys with the lab (now closes the lab and hands them to the 2068). The Christmas demo plan (`docs/XMAS_DEMO_PLAN.md`) ships as release 2, which tests the updater.
- **Step-down fixes (2026-12-09).** `app/step-down.js`: a program that holds the speed down itself (Showcase sets its own speed and loads from tape) no longer starts the 10 s watch again (`hold()`), so a too-fast speed is now noticed; a page or machine just started is judged only after 20 s (`SETTLE_SECONDS`), so a slow start no longer steps 8x down to 4x, 2x and 1x; and the sound running dry (over 100 ms lost in a watch) counts as too slow. Owner on the Pi: 4x is smooth, 8x is a best effort there; a 2x start-up ramp was tried and removed (no gain). Tests: `tests/step-down.mjs` (23 checks) and the wide run (0 failed).
- **Indexed fast path (2026-12-09).** `core/z80.js` `indexed_ix` / `indexed_iy`: the DD/FD-prefixed opcodes that use IX or IY (LD r,(IX+d), LD (IX+d),r, ALU A,(IX+d), INC/DEC (IX+d), LD (IX+d),n, LD IX,nn, INC/DEC IX, LD IX,(nn), LD (nn),IX, PUSH/POP IX, JP (IX), LD SP,IX, ADD IX,rr), written out once for each register so there is no `s[x]` lookup. An IY-heavy loop at 8x: 1.85 -> 1.56 ms a frame on the PC. Vectors (1.6M), `z80-own`, `programs`, `rom-compare`, `rom-compare-video` and the wide run pass. Not done, on purpose: rebasing the tick counter (on the Pi a frame at 8x costs 14.2 ms with a small counter and 13.5 ms past 2^31: no gain, and every device's time stamps would need shifting).
- **8x on the Pi 400 (2026-12-09; tried on a Pi 400, dev card).** More opcodes in the fast path (EX AF,AF', EXX, LD HL,(nn), LD (nn),HL, JP (HL), LD SP,HL, IN/OUT (n), DI/EI, accumulator ops) and the bus helpers (delay check, wait, tick step, slow-door tag) written out in `fetch`/`read`/`write` of `core/bus.js`: the browser on the Pi stops inlining a deep call chain, so they showed up as separate calls (about 40% of the time). Stock ROM at the prompt: 4x spare 1.41x -> 1.83x; 8x 83% -> 99.9% of real time, 1.20x spare, sound gaps 7 ms in 10 s. Demos at 8x (10 s each): Showcase 99.2%, New colours 99.8%, Bigger screens 99.9%, Two chips 98.9%, Flip book 94.8%, Block copy 90.8%. Vectors (1.6M), `programs`, `rom-compare`, wide run pass. Not helped: writing push/pop out by hand, `s[x]` lookups (reverted).
- **New dev card tried on a Pi 400 (2026-12-09, image e8c7d72685b0).** Joins the owner's Wi-Fi by itself; zram swap active from boot; audio buffer 512 (device buffer 40 ms); a kiosk restart leaves the same processes (autostart 3, bridge 1). Step V parts 2 and 3 now tried on a Pi 400. Open: page redraws 55 Hz at 1x (`RUNBOOK_PI_MEASURE.md`).
- **Faster Z80 core (2026-12-09).** `core/z80.js` `fast(op)`: 230 common unprefixed opcodes done directly (the generic path decodes fields through `get8/set8/getRP`); same bus calls, so T-states are the same. CPU-only 30 -> 40.7 million instructions/s on the PC; all 1,604,000 vectors, `z80-own`, `programs`, `rom-compare` and the wide run pass. **Tried on the Pi 400 (dev card, 2026-12-09):** 4x spare 1.41x -> 1.47x, 8x 83% -> 90% of real time (about 17 ms a frame; about 20% more needed). Painter edit in `core/scld2.js` (256-colour path) about 3%. Also fixed: zram swap now a `30-` drop-in (Pi OS's rpi-swap drop-in had set the limit to 0, so there was no swap).
- **Step V, part 3: memory on the card (2026-12-09; `STEP_V_PLAN.md`; not tried on a Pi 400, needs a card build).** zram swap (half the memory, zstd; `systemd-zram-generator`), `ts2068-limits.service` caps the RAM-backed root layer (768M) and `/tmp` (256M), Chromium `--disk-cache-size=1048576`, and `memwatch` in autostart ends the kiosk browser (not a renderer) after 15 s under 12% memory free so `keep_browser` starts it again. `pi-system` 52 (memwatch and the cap run with fake commands). Thresholds and `/media/root-rw` unmeasured.
- **Step V, part 2: a kiosk restart leaves no old loops (2026-12-09; not tried on a Pi 400, needs a card build).** The service's `ExecStopPost=+/usr/lib/ts2068/end-session` ends the kiosk's own login session (service `login` or tty1, never an ssh session) and waits for it; `autostart` takes a lock (`flock -w 15`) and `keep` backs off 2, 4, 8, 16, 30 s for a command that ends within 20 s. These are root's system files: an update cannot carry them, only a new card.
- **Step V, part 1: the step down is for this visit only (2026-12-09).** `app/step-down.js`: median cost of a frame (machine plus drawing) over 10 s above a whole frame, or under 97% of real time; never while paused, held, loading, hidden or F9 open. The choice (and what is saved, in the browser and on the Pi) stays as chosen; the status line says "running 4x (8x chosen: too fast for this computer)"; `?nostep` turns it off; "x to spare" now includes drawing. `step-down` 13 checks, `page-speed` 11.
- **Step T, review fixes of parts 3a/3b (2026-12-09, builder; not tried on a Pi 400).** Helper: `lab-N` made 0755 under the unit's UMask=0077 (the launcher fell back to the factory copy while the factory page's `healthy` ended the trial), `--pick` refuses a lab the kiosk user cannot walk (mode bits), `healthy` carries the folder from the bridge's `TS2068_APP` and must equal the chosen trial copy; one 5 s deadline per request and a reserved slot for `factory`; a floor (highest release ever installed) in `app/state.json`, a failed number refused; flock lock file + unique temp names for `--pick` vs helper; data partition `-m 2`; empty `root-menu` in `menu.xml`. Release: `release-sign.sh FOLDER --commit SHA` rebuilds from the commit (deterministic tar, same bytes also under umask 077), signs only if its SHA-256 is the draft's, runs the helper's `unpack_archive`/`parse_update`, verifies against `pi/system/update-keys`; RELEASING.md says how a draft is found by tag is unverified and keys cannot be revoked. Tests `pi-update` 132 (run under umask 077), `pi-release`, `pi-admin`, `pi-system`. The kiosk user with a different uid than the helper could not be tried (no root).
- **Step T, part 3b: T2 Update screen, T3b release files and signing (2026-12-09, builder; `STEP_T_PLAN.md`; not tried on a Pi 400).** Lab **System > Update** (Check, Install N, Factory version, version line, notes as text, progress, errors in plain words; Network and Update are two screens of the tab; `healthy` is sent 8 s after the helper answers; `tests/pi-update-screen.mjs` with a real Enter key, screens in `out/pi-update/` at 1024x600 and 1920x1080). `tools/pi-stage.mjs --release N` writes `release N` as the second line of `VERSION`; `tools/release-assets.mjs` makes `ts2068-lab-N.tar.gz` (same files, same bytes) and `update.json`; `tools/release-sign.sh` signs with a key given by path (default `~/.config/ts2068/signing/main`), after checking size and SHA-256 and before reporting checking the signature; the workflow takes `release` and `notes`, builds the files into the DRAFT and never has a key or signs (`card-workflow`). `tests/pi-release.mjs` signs with throwaway keys and has the real helper install the result. Docs: `PI_QUICKSTART.md`, `RELEASING.md`, `PI_HARDWARE.md`, `PI_CARD_BUILD_PLAN.md`. Changes from the plan: no `back` verb (the plan's one "Factory version"), update progress is part of `status`, the helper is threaded.
- **Step T, part 3a: T1 security fixes and the helper's update verbs (2026-12-09, builder; `STEP_T_PLAN.md`).** `rc.xml` has no `<default />` (one key, Ctrl+Alt+Shift+F12; an empty `menu.xml`; foot gone from the image), kiosk service `Restart=always`; Chromium policy `DeveloperToolsAvailability` + `PrintingEnabled=false`; settings partition mounted before helper and kiosk (ordering only), the helper reads it again when it appears late; hostile partition: `O_NOFOLLOW|O_NONBLOCK` and a plain-file check, `net/`/`app/` must be real root folders, country checked on read, the NetworkManager key file is built again from name, kind and password; polkit rule `00-ts2068.rules`; helper unit sandboxed; connection name `ts2068-card`; Forget while unmounted is applied when the partition appears; status cached 4 s and polled only while the System tab shows; a long join is read from `status`. T2 helper: `check`, `install`, `healthy`, `factory`, `--pick` (root step before the kiosk), signature by `ssh-keygen -Y verify` against `pi/system/update-keys` (public keys only), size and SHA-256, a higher number, `tarfile` `filter='data'` with limits, install by unpack, sync, rename, then the state file; trial, two starts, 90 s; tests `pi-update` (throwaway keys, hostile archives, a stop after every write step). Not tried on a Pi 400.
- **Step T3a: GitHub builds today's image to a draft (2026-12-09, builder; `STEP_T_PLAN.md`).** `.github/workflows/card.yml`: by hand only (`workflow_dispatch`, a release name), `ubuntu-24.04-arm`, builds with `tools/pi-image-build.sh`, runs `tests/pi-image.mjs`, makes a DRAFT release (image `.img.xz`, `SHA256SUMS`, package list, `build.json`); no artifacts or cache, two actions pinned by commit, `contents: write` in the one job. The script gained `--work DIR`, `--work-free-gb`, `--out-free-gb`, and no qemu check on an ARM64 computer (local use unchanged); `tests/pi-image.mjs` leaves out the login name on the runner. `card-workflow` 17 (the YAML read as text, the script's `--check`). **Never run on GitHub; the runner's free disk (limits guessed 10 GB work, 2 GB out), the time, and whether the image tools work on it are unknown. Not tried on a Pi 400.**
- **Step T, part 2: T1 built (2026-12-09, builder; `STEP_T_PLAN.md`; stops for the Opus helper review, T2 not started).** Image: 4th partition `TS2068DATA` (ext4, 256 MB, `nofail,nodev,nosuid,noexec`; `net/` 700, `app/`, `user/`), `/usr/lib/ts2068` (launcher `start`, `ask`, `labwc/` with the card's `rc.xml`: Ctrl+Alt+Shift+F12 asks the helper for the factory copy, no Super+T), Chromium policy (only `127.0.0.1:8068`), polkit rule denying the kiosk user NetworkManager, groups trimmed, Bluetooth off, bridge and Chromium restart loops. Root helper `pi/system/helper` (socket, `SO_PEERCRED`, fixed verbs `hello status scan join net forget factory(stub) restart`, key file in `net/` mode 600 copied to `/run/NetworkManager/system-connections`, no password in output, logs or arguments). Bridge `POST /pi/admin/VERB` and the 2068-programs switch (`--helper`, `--programs`; `pi_net.Link.close` frees UDP 20680); lab **System** tab (Off/On, country, list, join, status, tick, Forget; shown only when the helper answers; 2nd machine hidden in the kiosk). `pi-kit.mjs net` and `machine` and `ts2068-net` removed. Tests: `pi-helper` 91, `pi-admin` 37, `pi-network` 23 (real keys; screens at 1024x600 and 1920x1080 looked at), `pi-system` 19, `pi-card`, `pi-lab`; `pi-image` skips the old three-partition image. **Not tried on a Pi 400; NetworkManager's wrong-password text, WPA3, `iw reg set`, helper-before-kiosk order and the build of the 4th partition are untried.**
- **Step T, part 1: review fixes of T0/T3a (2026-12-09, builder).** The setup is saved only from `chosen` (set at power-on and by a Stock machine / opened file; a demo's machine is never kept); `card.yml`: name `card-...`, an existing tag refused, `gh release create --repo ... -- TAG`, work folder `/mnt/ts2068-work` with `df -h` first; pointer fix (blank theme for labwc, visible one for Chromium, not tried on a Pi); kiosk hides the manual and speed links; while the lab is open keys are the lab's (Esc closes) even after a click; the bridge's `--setup-mount` makes `kept()` check the mount, and deep JSON is refused. `pi-lab` 36, `pi-setup` 36, `card-workflow`. **Not tried on a Pi 400.**
- **Step T0: the lab on the Pi, the full machine, a setup that is kept (2026-12-09, builder; `STEP_T_PLAN.md`).** F9 shows the lab over the 2068 in `?appliance` (pointer while open, "F9: lab" 5 s at power-on); the starting setup is `pi/full.ts2068.json`; a choice is kept by the bridge (`--setup`, `GET/POST/DELETE /pi/setup`, `GET /pi/full`) and comes back with the browser's store emptied; "Starting setup" resets; a bad saved file starts the full machine. `pi-setup` 33, `pi-lab` 31 (real F9/Esc keys; screens looked at at 1024x600 and 1920x1080). The pointer: labwc keeps the transparent theme (`pi/cursors/blank`), Chromium is started with a visible one (Adwaita from `adwaita-icon-theme`, found by `pi/labwc/autostart`) so the lab shows a pointer (**needs trying on the Pi**). Developer card: `lab-setup.json` on the files partition. Super+T stays until T1. **Not tried on a Pi 400.**
- **Step S2: input in a window (2026-12-08, builder).** `INPUT #n` (prompt, cursor, DELETE, ENTER, `LINE`, `STOP`, CAPS LOCK) and `INKEY$ #n` on a window in modes 1-6; `MOVE #n TO` stays J. `window-input` 32 checks; `windows` no longer expects J. Not tried on a Pi 400.
- **Step S1: printing to a file and network `INKEY$ #` (2026-12-08, builder).** `OPEN #3,"c:+log"` (`m:`, `n:`) for `LPRINT`/`LLIST`; `INKEY$ #n` on `n:`/`w:` gives `""` instead of waiting. The network part now ends a waiting RECEIVE when the program writes to the link. `print-file`, `link`. Not tried on a Pi 400.
- **Step R review fixes (2026-12-08).** Simulator sprites faster, same results (mode 6, 64 sprites, Node: touch pass 0.52 to 0.12 ms, painting 0.81 to 0.49 ms a frame). Showcase: a frame's wait in the swarm at 4x, music back after `CONTINUE`, speed and camera put back after BREAK, scenes end when `FRAMES` wraps; the Pi kit's report lists the seconds with sound drops. Not tried on a Pi 400 since.
- **Step R2: the demo "Showcase", first in the list (2026-12-08, builder).** Title, 64-ball swarm, night flight, fireworks, close with the six voices as bars; about 83 s a turn at 4x. Passes a second in the simulator at 1x / 4x: swarm 11 / 40 (the picture shows about 14 / 26), flight 7 / 26, fireworks 6 / 18, close 3 / 9. Node cost 1.3-2.7 ms a frame at 4x (Motion 2.7-2.9). `demos:showcase` 17, `demos-page:showcase`. Keys demo: right SHIFT label centred. Screens looked at; the music has been heard by no one; not tried by hand in a real browser or on a Pi 400. No review of step R's code yet.
- **Step R1: the Showcase's music player (2026-12-08, builder; `STEP_R_PLAN.md`).** `demos/showcase-player.asm`: six voices on the two chips from the frame interrupt, a 15 s tune with harmony, bass, chords, drums and a bang; code at `$F800` (the plan said `$FB00`: the tune needs the room), loaded by the tape block after the program. `showcase-player` 22. Heard by no one yet. Not tried on a Pi 400.
- **Step Q review fixes (2026-12-08, builder).** Letters, digits and space on punctuation places stay stock keys (AZERTY, Dvorak); F5 is the machine's while `*keys 1`; the Keys demo only sets joystick mode aside; its keyboard redrawn with labels centred and the spares marked. Not tried on a Pi 400.
- **FPGA developer-preview download published (2026-12-19, builder; owner decision: the bitstream with the stock ROMs may be published like `roms/`).** `site/fpga/` (page, `ts2068-fpga-e66fb49.fs` built by `node fpga/build/build.mjs ts` from a clean checkout of e66fb49, report stamp `e66fb490`, 0 setup and 0 hold violations; SHA-256 7b3f8ca9...4d930; T80 and JT49 notices), copied to `fpga/` on the site by `tools/pages-prep.mjs`, linked from the front page; `CREDITS.md` has the published-bitstream note. The page says plainly what works (stock ROM, report, PC typing and tape, DVI picture) and what does not (no user keyboard, no HDMI sound, sound not heard, one board). The bitstream was not loaded again for this.
- **Step Q3: the demo "Keys", speed test, manual, `COMMANDS.md`, `HARDWARE_CONTROL.md` (2026-12-08, builder).** A mode 6 keyboard that lights, a ship on the arrows (four other demo list lines shortened so the panel still fits 1024x600); ready in 6 s and about 7 moves a second at 1x; the demo turns joystick mode off. `@key(0)` 3.7 ms a pass against `INKEY$="q"` 4.0 (simulator). Screens looked at. No review of step Q's code yet. Not tried by hand in a real browser or on a Pi 400.
- **Step Q2: `@key(n)` and `*keys n` (2026-12-08, builder).** Bank F0 (1,235 and 1,206 bytes left); typed with real keys with the PC keys held (`keys-words` 22). Not tried on a Pi 400.
- **`*sprites` code review fixes (2026-12-08, builder).** Rounding unchanged: `*sprite` itself gives -2 for -2.5 (typed and compared), so the review's -3 was not made; `$60`/`$61` chosen again for each row; Motion's balls part is about 10 s (was 24), balls now burst from a corner, and a skipping key does not reach the game; more tests and the IM 2 wording. Not tried on a Pi 400.
- **Step Q1: the new keys' registers (2026-12-08, builder; `STEP_Q_PLAN.md`).** `$20-$25`, part bit 3, with the command hardware; the PC keyboard mapped onto them; bit 0 stops their stock presses and every report clears it. `keys-part` 32. Not tried in a real browser by hand or on a Pi 400.
- **Step P3: `*sprites` speed test, manual, `COMMANDS.md`, 64 bouncing balls in the Motion demo (2026-12-08, builder).** The demo's balls bounce as each is added, then 13.5 passes a second (simulator); the part adds about 24 s before the game (any key during the last loop skips on). Screens looked at. No review of the code yet. Not tried in a real browser by hand or on a Pi 400.
- **Step P2: `*sprites` bounce, reports, fractions (2026-12-08, builder).** `sprites-words` 46. Simulator, 64 rows: 3.23 / 0.89 / 0.42 frames at 1x/4x/8x; a table of fractions 8.36 at 1x (once for a moving table, whose rows come back whole). Not tried on a Pi 400.
- **Step P1: `*sprites s()` (2026-12-08, builder; `STEP_P_PLAN.md`).** Bank F2, above the gate; x,y or x,y,dx,dy rows, moved and placed; typed with real keys (`sprites-words`). Simulator, before the bounce: 64 rows 3.13 / 0.84 / 0.40 frames at 1x/4x/8x. Not tried on a Pi 400.
- **Network demo between this computer and the Pi 400; the Pi powers on as the lab's setup (2026-12-08).** `b610c53`: both start orders worked over Wi-Fi (`NETWORK.md`). `c6b8fe8` (owner's decision): "Save machine", then `pi-kit.mjs machine`; no setup saved yet, so the Pi is the stock 2068. Found: the Pi's browser storage is read-only (overlay), so settings chosen on the Pi are lost at power-off. The owner said the typed test they were asked for works. The card has `c6b8fe8`, network on; everything pushed.
- **Network and Speed demo captions; Network and Speed on the Pi 400 (2026-12-08).** The Network caption shows `OPEN #5,"w:": INPUT #5;LINE a$`; Speed at 1x says the faster speeds are in the browser lab (owner chose rewording). `page` and `pi-demos` now run alone. `--everything`: 109 of 112; the 3 failures were from the new demo text, fixed, then those and the affected tests passed (not rerun whole). Pi 400: both demos at 100%, no throttling, on `6fa6389` (`measurements/pi400-demos-network-speed-2026-12-08.md`); the Network demo's web part read the public file, its two-machine half was not run. The card now has `2154524` (the bridge's BrokenPipeError fix, not yet checked on the Pi), network on. Open for the owner: on the Pi the demo waits at "2nd machine". Flip book 8 against 9 pages is not DMA (the listing grew; no change).
- **Network end review: its 11 findings fixed (2026-12-08, builder; `NETWORK_END_REVIEW.md`).** Mailbox, `CLOSE #`, number clashes, the demo's web part, "2nd machine" doing its own setup, bridge rules. No Pi contacted; not tried between two computers or on a Pi 400.
- **Network N5: demo and speed test (2026-12-08, builder).** Demo "Network" (asks before turning it on; the second window runs the other half); `network-demo` 10, `net-speed`. Its web part needs the lab on a public https address (**none chosen: owner**). End review and `--everything` to come. **Not tried on a Pi 400.**
- **Network N4: the bridge (2026-12-08, builder).** `pi-bridge.py --net` fetches (`tools/pi_net.py`) and passes the link over UDP 20680; `pi-kit.mjs net on|off`. `bridge-net` (pretend site, two bridges here). **Not run between two computers, not tried on a Pi 400.**
- **Network N3: `n:` (2026-12-08, builder).** `CAT`, `OPEN #` both ways, `SAVE`, `LOAD`, `MOVE` to, `FORMAT` with `n:`; numbers and the mailbox in `app/link-host.js`; two windows ("2nd machine"). `link` 90 (two machines, lost blocks, BREAK) and `link-lab` 11. **Not tried on a Pi 400.**
- **Network mid-step review fixed (2026-12-08, builder; `NETWORK_MID_REVIEW.md`).** `INPUT #n;LINE a$`; a failed `MOVE` keeps the old file (storage command 11, DISCARD); handles are freed when stock raises (`TRAPERR`); more refused names. `--all` passed (`ui-layout` timed out once under load, passed alone). **Not tried on a Pi 400.**
- **Network N2: `w:` (2026-12-08, builder; `NETWORK.md`).** `OPEN #`, `INPUT #`, `MOVE` from the web; J for the other words; the Network tick; `app/web-host.js` with the address rules; bank F4 (`commands.bin` is 5 banks); the tape door's arming learnt `w`. `web` and `web-lab` with a pretend web (no real site tried). With the Pi bridge `w:` is J until N4. Next: the mid-step review, then N3. **Not tried on a Pi 400.**
- **Network N1: the part (2026-12-08, builder).** `core/net-part.js`, registers `$D0-$DF`, part bit 8, fitted with the command hardware; a host stands behind it, and a machine given none has the switch off. `net-part` 45 with pretend hosts (slow, failing, given up, switch off, reset, `NEW`). **Not tried on a Pi 400.**
- **Network planned (2026-12-08; `NETWORK_PLAN.md`).** `n:` links machines (a mailbox, numbers taken by themselves, `CAT "n:"`), `w:` reads the web; off until switched on outside BASIC. Opus review fixed in the plan; N0 probe done. Nothing built.
- **The table demo is part of "Added memory" (2026-12-08, builder; owner's request).** After the banks and slot 5, the same demo fills banks 0-5 with 1,536 stars and fetches from them; "Big table" is gone and the three shortened Demos lines are back (12 demos). It needs what it did: the `*` commands and 128K added memory. About 2 minutes in all. **Not tried on a Pi 400.**
- **`*store`/`*fetch` end review fixed (2026-12-07, builder).** The `DIM a$` check can fail now; the demo has a caption for the copy stage and a key to the bank colours; the build checks all of `RECLEN`; docs corrected. `commands.bin` unchanged. Open for the owner: the name `*fetch` collides with a planned network word. **Not tried on a Pi 400.**
- **`*store`/`*fetch` 3: docs (2026-12-07, builder).** `COMMANDS.md` (words, speed, FPGA note), manual, `DMA.md`, `PI_HARDWARE.md`, README, machine plan. To do: reviews, `--everything` at the step's end, the owner's typed test. Nothing pushed. **Not tried on a Pi 400.**
- **`*store`/`*fetch` 2: demo and speed test (2026-12-07, builder).** A demo (now part of "Added memory", the line above) and `tests/store-speed.mjs` (a 32 byte `*fetch` 4.5 ms against 49.9 for `LOAD "m:" DATA` at 1x). **Not tried on a Pi 400.**
- **`*store`/`*fetch` 1: the words (2026-12-07, builder; `STORE_FETCH_PLAN.md`; branch `dma`).** Bank F2 (293 bytes free before the gate, was 672); `commands.bin` rebuilt; `store-words` 51 with real keys (the owner's lines first); `--all` passed with `programs` and `rom-compare` same (`pi-demos` timed out under load, passed alone). Invented. **Not tried on a Pi 400.**
- **Files partition on the Pi 400 (2026-12-07).** `TS2068FILES` mounts and is writable; a file saved through the lab's file server came back byte for byte after a restart. Not yet: the owner's typed `SAVE "c:hi"` and a power cycle. `systemd-remount-fs` fails at start (the read-only overlay refuses to remount `/`). Card settings: `pi/card-settings.txt`, `pi/ts2068-kiosk.service`.
- **DMA on the Pi 400 (2026-12-07; build 15efe18; `measurements/pi400-demos-dma-2026-12-07.md`; unattended).** Idle and 12 demos at 100%, no sound gaps or errors; Flip book's `*GET` 13 to 52 pages a second. Not yet: the owner's look and typed DMA test.
- **First Pi 400 session (2026-12-07; build 87b16b3, without DMA; `measurements/pi400-demos-2026-12-07.md`).** Copy, keys, picture and 11 demos: 100% speed, no sound gaps, no errors; the owner saw and heard no issues. Needs a good supply (a weak one gave gaps and lost the network). Open: the Speed demo's panel advice cannot be followed in the kiosk; `c:` files are not kept (no files folder). New boot logo (owner chose striped lettering), put on that Pi.
- **Test split parts 1-6 built (2026-12-07, builder; `TEST_SPLIT_PLAN.md`; stopped for a shutdown).** (1) runner follows imports; `--why`, `--list`, `--everything`; a unit per demo. (2) `pi-card` and `pi-demos` (`pi-demos` did not get faster: 362 s). (3, 4) stock comparisons cached in `out/stock-cache`: `rom-compare` warm 6 s, `programs` warm 2 s. (5) only wall-clock tests run alone; `page-speed`; two browser lanes. (6) `demos-page` flat out. (7) the six biggest typed tests paint less; `windows-picture` through c:: 1,434 s to 731 s, same check counts. (8) step-end tier, with the Z80 proofs and `scld2-tape-real`. Opus review fixed (`TEST_SPLIT_REVIEW.md`). `--everything` on e27220c: 93 of 101; 5 picture tests failed from a review fix (repaired, fdee1d2), 3 browser tests timed out under load; all pass since. Step M passed with it.
- **M end review fixed (2026-12-07, builder; `STEP_M_END_REVIEW.md`).** The FPGA memory note is corrected (a go does not worsen the worst line); the Demos lines say what they fit again; Block copy times its loop on early lines and shows the copy alone (6 ms) beside the BASIC rate (46 a second); the Flip book turns slowly (5-6 frames a page) before it times flat out (52 and 8 a second). To do: full suite, the owner's typed test, ask before pushing.
- **M3: the DMA's demo, speed test and notes (2026-12-07, builder).** "Block copy" (twelfth on the Demos tab; three descriptions shortened so the tab still fits 1024x600), `tests/dma-speed.mjs`, `DMA.md` and the machine documents. To do: end review, full suite, ask before pushing. **Not tried on a Pi 400.**
- **M2: `*dma`; `*put` and `*get` use the part (2026-12-07, builder).** Bank F2; `dma-words` 20 with real keys (the owner's lines first); `commands.bin` rebuilt. `*GET` is much faster: the Flip book plays 55 pages a second (was 13), so its `*GET` stretch has 32 turns to stay watchable. **Not tried on a Pi 400.**
- **M1 mid review fixed (2026-12-07, builder; `STEP_M_MID_REVIEW.md`).** The FPGA notes say the hold stops the interrupt request's counter and the DMA asks the engine to draw marked cells; an engine wait over a frame loses one interrupt (as today); `docs/DMA.md` started; `dma` 51 checks.
- **M1: the DMA part (2026-12-07, builder; `STEP_M_PLAN.md`; branch `dma`).** `core/dma.js`, registers `$F0-$FF` (`$04` bit 4), fitted with the `*` commands; `video.freeAt`; `demos/dma.inc`. `tests/dma.mjs` 46 checks. `STOP` also clears ERROR and the error code. Next: mid review, then M2 (`*dma`). All invented; **not tried on a Pi 400.**
- **L3: trial kit docs (2026-12-07, builder).** `PI_HARDWARE.md` "The trial kit" (commands, what is touched on the card, debugging). To do: end review, full suite, ask before pushing. **Not tried on a Pi 400.**
- **L2: the trial kit's demo half (2026-12-07, builder; `STEP_L_PLAN.md`).** `pi-kit.mjs demos [id...]` and `show ID` (`tools/pi-demos.mjs`), `debug-on` in the card script, two debugging lines in `pi/labwc/autostart`, `attach()` in `tests/browser-lib.mjs`, checklist lines 8-9. `pi-trial` 92 checks, `page` 114 (checklist lines 4-5 with real keys). Not verified: the kiosk service and its leftover processes, Debian's Chromium and its debugging port, the real ssh tunnel, restart and demo times, sound. L1's commands do not load the new code. End review to come; not the full suite; nothing pushed. **Not tried on a Pi 400.**
- **L1: the Pi 400 trial kit's card half (2026-12-07, builder; `STEP_L_PLAN.md`).** `node tools/pi-kit.mjs check | copy | back [--orig] | off` (card script `tools/pi-card.sh`), checklist `PI_TRIAL_CHECKLIST.md`. `tests/pi-trial.mjs` 67 checks: a temporary folder as the card under `dash`, and stand-ins for ssh, sudo, systemctl, findmnt and ss. Not verified: FAT renames and space, `sudo -n`, the kiosk service's `-C` path, restarting, real ssh. Review before L2; not the full suite; nothing pushed. **Not tried on a Pi 400.**
- **Step K built (2026-12-07): the demos use the `@` functions.** Motion asks `@touch(0)` (a card before the game says what it answers; `*SHOW 0` now also makes the "Two pictures" caption visible); Speed uses `@max` and `@frames`; Flip book `@frames`. Motion 12.0 passes a second before and after (120 frames; 10.7 over 1,200); Speed 108/55/29/16 frames and Flip book 13/9 pages a second, unchanged. `demos` 74, `motion` 21, `demos-page` (flipbook, speed, motion), `demo-listings`, `programs`, `rom-compare`, `rom-compare-video` same. Full suite not run; not tried on a Pi 400.
- **Step J end review fixed (2026-12-07).** "Ask the machine" prints each answer beside its question and ends by showing ball 2's answer kept; `@touch` puts register `$33` back; the owner's test runs on the owner's machine (no added video); `tests/lib.mjs` reads the project's own ROMs; the IM 2 limit is worded as the review showed it. `functions` 135, `programs`, `rom-compare`, `rom-compare-video` same. Full suite not run; nothing pushed.
- **Test suite quicker (2026-12-07, owner's request).** `tests/run.mjs` lists what each test really reads (files that were missing could wrongly SKIP a test); with `--jobs` the three comparisons run 2 workers each and take 2 places. `functions` alone 597 to 152 s (1x unless speed is checked, no painting, waits for the report; 4 repeated checks dropped, 133 left). A seven-test `--jobs 6` mix: 761 to 724 s wall, 5290 to 3965 s CPU.
- **J3: step J built (2026-12-06, builder).** Speed test `tests/functions-speed.mjs` (`@hit` 4.2 ms a loop pass against 6.0 for `*hit` and `PEEK`; `@touch` 4.7 against 7.2), demo "Ask the machine", `COMMANDS.md`, FPGA (3.9) and Pi notes. The owner's typed test shows `8 8 16`, `2 8`, `60`, `9`, typed in Node and in the page (in the page: once by the builder, a throwaway script sending PC key events to the app in headless Chrome, with the SCLD 2 also fitted; no test repeats it there). `functions` 137 checks, `programs`, `rom-compare`, `rom-compare-video` same; `ui-behaviour`, `ui-layout` and `storage-lab` failed under load and passed alone. Not the full suite; end review to come; nothing pushed. Not tried on a Pi 400.
- **J2: `@max`, `@banks`, `@frames`, `@touch(n)` (2026-12-06, builder; `STEP_J_PLAN.md` sections 1 and 3).** `@frames` is all 24 bits, read again if the third byte moves. The touches not yet asked for are kept in bytes 32-48 of the command hardware's 256; `*touch` gives them too; `*mode` forgets them. Limit: mode writes by `OUT` that end at the mode of the last ask keep the old ones. `tests/functions.mjs` 133 checks (BREAK while an argument is being worked out is one), `programs`, `rom-compare` and `rom-compare-video` same. Not tried on a Pi 400.
- **J1: `@speed` and `@hit(n,m)` through the real function door (2026-12-06, builder; `STEP_J_PLAN.md` sections 4 and 9).** The hardware takes the door only when the character read is `@` (so other syntax errors, and a bare `CAT`, never bring it in); what is not a function goes back to `$0008`. `tests/functions.mjs` 89 checks, `programs`, `rom-compare` and `rom-compare-video` same, ROM bytes unchanged. A line with a stray `@` reaches "Nonsense" later than stock, with the same state. The `@` bit's cost to emulation speed was within the noise of five runs. J2 and J3 not built. Not tried on a Pi 400.
- **Step I end review fixed, step I closed (2026-12-06, builder; `STEP_I_END_REVIEW.md`).** Docs say `*sound` is stricter than `SOUND`, that `NEW` also writes for a died-away envelope, and `$80-$8F` in the FPGA document; the fast-number audit comment lists `soundcmd`; the demo's drum is yellow, like the rest of chip 2; the New colours button no longer says "SPACE moves on" twice. `roms/commands.bin` unchanged. `programs` 26 same, `rom-compare` and `rom-compare-video` same (run after the mid review fixes; nothing they use has changed in behaviour since). Full suite not run yet; nothing pushed. Not tried on a Pi 400.
- **Step I4 built, step I done (2026-12-06, builder): demo "Two chips", speed test, docs.** `demos/chips.bas` (3,165 bytes, from c:, the Demos tab's tenth button): Ode to Joy, first on the stock chip alone (chords, by `SOUND`), then the second alone (tune, echo and drum, by `*sound 2`), then both; the score is drawn as it plays, yellow for chip 2 and cyan for chip 1; about 27 s; screens looked at (`out/demos/chips-*.png`). `demos` 62 (the samples show which chip's channels sound at each stage), `demo-listings` 38, `demos-page` 22, `ui-layout` 173 (the demo buttons are tighter so ten do not scroll at 800x600), `ui-behaviour` 55, `page` 110, `lab` 38, `storage-lab` 46. `sound2-speed`: the second chip costs 0.13 to 0.17 ms a frame (Node). Docs: `COMMANDS.md` (`*sound`), `FPGA_ARCHITECTURE.md` 3.8 (the FPGA note; two cores and licences read from their pages, nothing synthesised), `HARDWARE_CONTROL.md`, `MACHINE_PLAN.md`, `ACCURACY.md`, `PI_HARDWARE.md`, README. End review and full suite still to do; nothing pushed. Not tried on a Pi 400, and the sound has not been listened to.
- **Step I mid review fixed (2026-12-06, builder; `STEP_I_MID_REVIEW.md`).** `NEW` also zeroes the second chip's volumes, and sets to 0 the volume of a stock-chip channel on the envelope (an envelope wave survived `NEW`); tests for channels B and C, both register files, silence by `still`, and the limit really acting. `sound2` 33, `sound2-mix` 10; `programs` 26 same, `rom-compare`, `rom-compare-video` same. Not tried on a Pi 400.
- **Step I3 built (2026-12-06, builder): `*sound chip,register,value[;register,value]...` (bank F2).** Chip 1 is stock's AY, chip 2 the second; register 0-15, value 0-255, else `B Integer out of range`; pairs are done as read, as `SOUND` does. `sound-cmd` 39 with real keys, the owner's typed test at 1x and 8x: 648.5 Hz and 434.1 Hz in the samples, then `0 OK` and quiet. `programs` 26 same, `rom-compare`, `rom-compare-video` same. Free before the gate: F0 1329, F1 389, F2 911, F3 160. Not tried on a Pi 400.
- **Step I2 built (2026-12-06, builder): the second chip reaches the speaker (`app/tsrun/sound.js`, a marked change to TSRun's file).** Its A, B, C are added to the first chip's, so both sit in the same places (mono or stereo) at the same level; the worklet, unchanged, limits to full scale. `sound2-mix` 7 (the app's own `pushSound` and worklet run in Node). `sound2-speed`: 0.664 ms a frame with one chip, 0.790 with two (Node, load 2.3, video not painted). `media`, `sound-margin`, `lab`, `page` pass. Not tried on a Pi 400.
- **Step I1 built (2026-12-06, builder): the second AY in the core (`core/sound.js`).** Registers `$80-$8F` (`$04` bit 2), fitted with the command hardware; quiet at every report (a door at `$0EC8`) and at `NEW`; `NEW` touches the stock chip only if it is sounding (owner), so boot and an idle `NEW` write what stock writes. `sound2` 27; `programs` 26 same, `rom-compare` and `rom-compare-video` same. Not tried on a Pi 400.
- **Step H5 built, step H done (2026-12-05, builder): demo "Speed", speed test, docs.** Demo "Speed" (`demos/speed.bas`, 1,300 bytes, from c:, the Demos tab's ninth button): says what `*speed` is, times a 300-pass loop at each `*speed` up to the panel's speed (read from `$09` with `OUT 39,9: IN 47`) and draws a bar each, plays `BEEP .3,0` at each and says why it sounds the same (the slow door); at a 1x panel it says to set the panel to 8x and stops. Looked at: the 8x screen shows bars of 108, 55, 29 and 16 frames. `tests/demos.mjs` has 10 more checks (53 in all): captions, the bars in order, 1x about 6.8 times 8x, the four BEEPs' edges the same within a video wait, the speed back at the panel's. `tests/speed-door-speed.mjs` (alone, 3 checks): the host figures of `bench.mjs` for the contention rows and the loop's frames and the BEEPs' length at each speed. The Demos list is tightened so nine buttons do not scroll at 800x600 (`ui-layout`). Docs: `COMMANDS.md` (`*speed`), `HARDWARE_CONTROL.md` (the door's ranges, the lining-up rule, the interrupt in a tagged loop), `MACHINE_PLAN.md` (2.10, doors row), `ACCURACY.md` (invented, I marks), `FPGA_ARCHITECTURE.md` 3.6 and open item 9 (the FPGA note: clock enable counter, the tag as a ninth block RAM bit, what is unknown), `PI_HARDWARE.md`. Not tried on a Pi 400.
- **Step H4 built (2026-12-05, builder): the comparison suite at 2x, 4x, 8x (`tests/rom-compare.mjs --speed N`, candidate only; `--no-door`: the slow door off; `createMachine({ slowDoor: false })`).** Reference at 1x, candidate = stock ROMs with the `*` hardware (`commands-fit.mjs`), 1,139 cases. **Without the door at 2x: 1097 same, 27 different, 16 invalid**: 17 BEEP cases differ (`sound-beep-*`, `sample-beep`, `banks-dispatch-sound`, `keys-run-sound-beep`, `video-sound-and-lines`, `entry-line-longer-than-screen`...) and 16 SAVE cases are invalid (the tape output does not decode: pulses of about 1,085 T instead of stock's): the suite sees the door. **With the door: 2x 1134 same, 6 different, 0 invalid; 4x 1133 / 7 / 0; 8x 1131 / 9 / 0** (the video run, `rom-compare.mjs` with `video-rom-fit.mjs`, gives the same cases at each speed). No BEEP, sound, tape, key, screen or report difference except the lines below. Different, by case: **time on a timed step (the interpreter's work sets it, allowed):** `keys-run-pause` (2x 160 to 155 frames), `screen-pause-in-loop` (114 to 106), `screen-pause-too-big` (6 to 3), and at 4x and 8x also `screen-pause-65536`. **`{frames:n}` then `check:'now'` (allowed):** `entry-full-while-typing` at every speed: beeps, one key click in progress at the checkpoint (3 edges against 2). **NOT in the allowed set (reported to the main session for a decision; all are a program's own loop against a fixed number of frames or a key press, which the faster interpreter changes, none involves the door):** `functions-inkey-held` (all speeds; `RUN`'s ENTER is still held when the faster program first reads `INKEY$`), `keys-break-then-continue` (all; where `GO TO 10`/`GO TO 20` is when BREAK arrives: line 10 or 20), and at 8x `keys-break-needs-both` (an `INKEY$` loop) and `program-continue-after-break` (a 600-pass `FOR` that has already finished when BREAK arrives). Logs `out/h4-*.log`, `out/h4v-*.log`. V in the simulator. Not tried on a Pi 400.
- **Step H3 built (2026-12-05, builder): `*speed` (bank F3).** `*speed 1|2|4|8` writes `$08` (0-3); `*speed` alone goes back to the app's speed (reads `$09`); a number above the app's speed is the app's speed, silently; any other number: B Integer out of range. Checked while the line is typed (stock's check pass), stored and listed as any word, searched last (F3 is the last bank, so the hot words keep their speed). F3 has 160 bytes before the gate (was 232). `tests/speed-cmd.mjs` (18 checks, in `run.mjs`), real keys: the owner's test at an 8x panel (`*speed 1`, the 500-pass loop, `RUN` shows 156 frames; `*speed 8`, `RUN` shows 23: 6.8 times, not 8, as the loop's variable accesses wait for the video chip at any speed), the forms and errors, `NEW` typed puts the speed back ($08 and a RAM loop's time), `*speed` in a stored line, and `BEEP 0.3,0` with the same edge gaps at `*speed 1` and `*speed 8`. `programs` 26 SAME, `rom-compare`, `rom-compare-video` match; 22 other command and picture tests pass. V in the simulator. Not tried on a Pi 400.
- **Step H2 built (2026-12-05, builder): registers `$08` and `$09` (`core/hwregs.js`).** `$09` reads the app's speed (0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x); `$08` reads the speed in effect (0 while a tape plays) and a written value goes to `bus.setSetting`: at most the ceiling, a higher value counts as the ceiling, effective at the next instruction. Reset, the start-up door (`NEW`) and the app's speed change (`machine.setSpeed`) put `$08` at the ceiling. A machine without the register ports has the ceiling and the slow door only. The lab's status line shows `1× of 8×` when the speed in effect is below the panel's. `tests/speed-regs.mjs` (39 checks, in `run.mjs`): every ceiling and value, reset, NEW, the app, tape (reads 0, the written value acts after), a RAM loop's time at 8, 4, 2, 1 ticks a T-state. `added` 51, `pi` 47, `doors` 14, `commands` 77, `commands-more` 49, `lab` 38, `media` 22, `machine` 26 pass. V in the simulator. Not tried on a Pi 400.
- **Step H1 built (2026-12-05, builder): speed in effect and the slow door (`core/slow-door.js`, `core/bus.js`).** `map.slow[c]` (per-byte tag, null when none) beside `map.read[c]`, set by memory (HOME: `$03F3-$0435` PARP, `$0354-$0358`, `$09ED-$09F1`; EXROM: `$0068-$01AA`, `$08B0-$08B4`), the video ROM (the first two HOME ranges) and each screen bank (its copy of the `$09ED` loop, found by its bytes); the mapper and cartridges clear the tag. The fetch runs the whole instruction at 1x when its opcode byte is tagged; one place works out the speed in effect (tape playing, tag, `$08` value, ceiling: `bus.setting`, `bus.base`, `bus.effective()`) and `followClock` is gone from the tape deck. A change down to 1x rounds `bus.ticks` up to a multiple of 8; at a 1x ceiling a fetch costs one extra test. No command-bank code is a T-state loop (searched: block copies, frame `HALT`s, handshaked waits). `tests/slow-door.mjs` (34 checks, in `run.mjs`): tag bytes against `roms/`, the three loops take the same ticks at 1x/2x/4x/8x, the same loop in RAM or a HOME cartridge page is not slowed, ticks line up, BEEP edges and a SAVE's pulses match 1x (exact with no video delays; within a wait with them; the one-second wait within a frame), an `EI: RET` handler runs once a frame at 8x, and no command-hardware JP patch (`$0008`, `$13CD`, `$146E`, CAT, ERASE, the SAVE arming points) lies in a tagged range (the tape doors' `W_TAPE`/`R_TAPE` patches do, by design: the JP runs at 1x, then the bank runs fast). An interrupt taken inside a tagged loop has its acknowledge and pushes at 1x (the last opcode's tag). `programs` 26 SAME, `rom-compare` and `rom-compare-video` match stock at 1x. Host cost (`tests/bench.mjs`, x real time, Node, hammer+contention, mean of 3 runs alternated with a worktree of 11289cf under the same load; run to run noise is about 5%): 1x video on 18.3 to 17.7 (3%), video off 29.0 to 27.6 (5%), idle 1x no change; 8x video on 2.9 to 2.7, off 3.6 to 3.5. The cost at 1x is the one `if (gate)` per fetch (a build with it removed matches before); a swapped fetch would make it free but would unwrap the wrappers tests and the slot counter put on `cpuBus.fetch`, so it was left. V in the simulator; I for hardware. Not tried on a Pi 400.
- **"With flip" built (2026-12-05, builder; owner's "Wait for *FLIP"): `*CAMERA`, `*SPRITE`, `*HIDE` after a `*FLIP` show in the frame of the next `*FLIP`'s picture, never before it.** `$64` bit 2: while set, the line-39 latch applies the offset, `$62`, `$63`, `$64` bit 0 and the records (go) only in a frame where a new `$46` is also applied. Set by `*flip` (before it writes `$46`); cleared by `*draw`, `*show`, `*mode` (the `$41` write, reset) and every report in modes 1-6 including "0 OK" (`report_fix` keeps bits 0-1 there); `*sprite`/`*hide` keep it as it was; `$64` reads it back; mode 0 stock. FPGA: one register bit gating the latch enables. (V) New `tests/motion-flip.mjs` (7: 1,500 frames of `*camera`/`*sprite`/`*flip` with a varying delay, picture, offset and sprite the same pass at every frame end; on the old build the same test shows 51 torn frames; BREAK and "0 OK" then a typed `*camera 5,0` live at the next frame); `scld2-sprites` 63 (was 50 plus 13: chip rules). `motion` 20 (12.0 passes a second), `motion-words` 80, `commands` 77, `commands-more` 49, `programs` 26 SAME, `rom-compare` and `rom-compare-video` match stock. Not tried on a Pi 400.

- **Engine time in RAM slots and the watch redraw charged, built (2026-12-05, builder; 8.1 A and 8.2 A, one commit).** The engine is busy for `ceil(slots x 2.016)` ticks, from the chip's own always-on slot tally (the counter's rules; `core/slot-count.js` stays a separate measurement that agrees: `tests/engine-time.mjs`, 37 checks, hand-worked times for the 8.1 table, 8.2's whole-screen rewrite in modes 2 and 6 (49,546 and 198,181 ticks), 20 cells, CLS in mode 2, overlap, a pixel told). Moved: mode 6 fill 14.0 to 7.0 ms, mode 2 fill 3.5 to 1.8, mode 5 fill 14.0 to 3.5, mode 5 copy 14.0 to 7.0, mode 6 copy 14.0 (same), a letter 4.6 us to 2.3 us (mode 2); the watch's redraw is now 1.8 ms (mode 2) to 7.0 ms (mode 6) for a whole stock screen, and a `*MODE` leaves the engine busy for it. Motion still 12.0 passes a second; `programs` 26 same, `rom-compare` and `rom-compare-video` same as stock. Tests changed: `scld2-pictures` (a mode 6 fill for the $46 wait), `slot-count` (889 slots a line for a fill), `scld2-old` (the busy bit left out of the comparison with the old chip). Docs: `COMMANDS.md`, `SCLD2_REGISTERS.md`, `MACHINE_PLAN.md`, `FPGA_ARCHITECTURE.md` 2.8, 4, 6.2, 6.3, 8. V in the simulator; C and I for hardware (real RAM arbitration not measured). Not tried on a Pi 400.

- **FPGA follow-up A built (2026-12-05, builder): a RAM slot counter in the simulator (`core/slot-count.js`).** A measurement, off by default: counts per 2068 line and frame the slots (16-bit RAM, one slot a tick or two) of display, sprites, engine and processor (and the watch redraw, counted apart); changes nothing (same program with and without, at 1x and 8x: same RAM, registers, ticks, frame). `tests/slot-count.mjs` (44 checks, added to `run.mjs`) has hand-derived counts: display 64-512 a line by mode, 16 sprites 256 (mode 6) / 128 (mode 2), a full-screen `*box` 24,576, a copy at the study's 889 a line, the CPU loop's 13 accesses in 42 T, a BASIC loop at 1x and 8x. Numbers for modes 1-6 at 1x-8x (`tools/slot-numbers.mjs`) are in `FPGA_ARCHITECTURE.md` 2.8 beside the study's (C): the worst line is 5 to 43 slots under the study's (its CPU bound is 1 access in 3 T, real loops reach 0.31 in a T), the conclusions of 2.5 stand; found: fills are charged at the copy rate (`FILL_RATE` unused), `$4000-$7FFF` accesses are 28% of a BASIC loop's, and BASIC's drawing in modes 1-2 is the watch's. V in the simulator; the FPGA side stays C and I. Not tried on a Pi 400.
- **FPGA follow-up B written (2026-12-05, builder): two proposals, no code (`FPGA_ARCHITECTURE.md` section 8, "Proposal: needs the owner's yes").** 8.1 engine time in RAM slots (fixed 14 M slots a second recommended; table of full-screen fills, copies and letters today and proposed, from the slot counter); 8.2 the watch redraw charged by marked cell (16 to 128 slots a cell; whole stock screen 24,576 slots in mode 2, 98,304 in mode 6, measured). Each has the choices with costs and what is unknown. V for the slot counts in the simulator; the RAM's real grants are C and I. Not tried on a Pi 400.
- **Demo remake parts 6 and 7 built (2026-12-05, builder): New colours, Bigger screens, Pi pins; list and docs.** New colours (`demos/scld2-colours.asm`): a title and a caption in black bands (rows 0 and 23, letters by chip command 10), a new stage where only the 256 palette entries turn (entries 1-254 rewritten each frame; the picture memory is the same bytes, tested), then the 16 bars with their own words ("24K of memory, not 48K"); Bigger screens: row 1 is one sentence 64 letters wide (the proof of 64 columns), the last row says `SPACE: next mode` (`back to the stock screen` for mode 6); Pi pins: the line `Pins 16-23 count. SPACE stops.`. Lab list: eight demos, ids memory, flipbook, colours, modes, video-basic, files, motion, pi; the Video from BASIC and Motion tapes now load from c: (`onC`). Docs: `COMMANDS.md` (Flip book and Motion rates), `EXTENSION_ROM.md`, `SCLD2.md` demo names. V (run, PNGs looked at). Not tried on a Pi 400.
- **Demo remake part 5 built (2026-12-05, builder): Motion (`demos/motion.bas`, 6,893 bytes), mode 2, loaded from c:.** A title card is shown while the world is drawn out of sight on picture 1 (about 30 s: hills as `*BOX` columns from 16 heights each, a moon, a mill, trees, stars), then `*SHOW 1` puts it all up in one frame, it is copied with `*COPY` to picture 0 and changed there (the mill's sails turn from a plus to a cross, the stars move a dot), and the game: Q up, A down, the camera moves 3 dots a pass, `*FLIP` each pass alternates the pictures so the sails turn and the stars twinkle, a star sprite scores (`*TOUCH` bit 0), the plane touching any drawn pixel that is not the sky ends it (`*TOUCH 60000,17`: bit 1), every 5 points the sky is darker by one `*PALETTE`, a crash flashes the sky red and asks Q or another key. Score is printed on both pictures. **Measured (V, Node, frames of the machine): 12.0 passes a second over 120 frames of the loop (10.7 a second over 1,000 frames that include some star catches; the old demo did 3.8); the loop is 6 statements and the stock BASIC around the `*` words is most of it.** Speed came from three changes found by profiling statement by statement: the names used every pass defined first (BASIC finds a variable by walking the list: 8.2 -> 10.1 a second), a `FOR` that counts the camera (no `LET`), and the touch test folded into one `IF`. Left alone 2,000 frames: it keeps flying, no report. A held BREAK leaves drawn = shown, so a later print to both pictures can miss: the test starts a fresh machine for the crash. `tests/motion.mjs` rewritten (19 checks; the old gauge test is gone), `demos-page` plays it 4,000 frames untouched. I (the rates), V (run, PNGs looked at). Not tried on a Pi 400.
- **Demo remake fixes and part 4 built (2026-12-05, builder): Flip book, Files, no STOP report at the ends; Video from BASIC (`demos/video.bas`, 4,707 bytes).** Flip book: sunset-coloured bands on blue (rows 1-14), a 3-sided cube with hatched faces in cyan, yellow and green drawn orthographically at one scale (square), 6 pages (it is 8 turns of the pages in the play), results on rows 17-18 and the caption on row 21; Files: every shown statement fits a row (the listing test now checks `LET s$=` strings and `AT r,c;"text"` for running off the row); Flip book, Added memory and Files now end with `0 OK, 9990:1` (running off the last line), not `9 STOP statement`. Video from BASIC: five rings (clash in stock, six colours in mode 2), a sunset town of 12 sky bands drawn with `*BOX`, dusk by `*PALETTE` alone (6 steps, about 4 s, video RAM unchanged), then a mode 5 page of 64 columns with a graph and two windows (white, red) that scroll; the whole run is about 3,100 frames (52 s), ends in mode 5 with `0 OK, 9990:1`. Tests: `demos` 43 checks, `demos-page` (video-basic added), `commands-more` lost its old video-demo run. V (run, PNGs looked at), I (the 4 s is measured, 245 frames). Not tried on a Pi 400.
- **Demo remake part 3 built (2026-12-05, builder): Files on c: (`demos/files.bas`, 3,542 bytes).** Eight stages on one screen (title bar, the statement as you would type it on row 2 in bright yellow, the result in rows 4-19, one caption on row 21): the run counter kept in `VISITS.TAP` (a growing row of coloured blocks, restarts after 6), a picture of three rings saved by `SAVE "c:rings" SCREEN$`, the screen cleared, `LOAD`ed back, `CAT`, a note added with `OPEN #4,"c:+notes"` / `PRINT #4`, every note read back with `INPUT #4`, `m:` (`FORMAT "m:";64`, `MOVE`, `CAT "m:"`), `ERASE`; ends "Run it again: it remembers." and leaves `VISITS.TAP` and `NOTES.TAP` (and the demo's own `FILES.TAP`). With Media off an `ON ERR` shows "No card: turn Media on, RUN." The 'tape: 45 s' in the caption is an estimate (I; 48K is 294 s on a tape, a 6,912-byte screen about 45 s); the demo no longer measures its own time (FRAMES stops while the tape routines run with interrupts off). `tests/demos.mjs files` 10 checks (V): run 1 (first-run caption, 9 STOP statement, captions in order, SAVE 4 and LOAD 6 frames, no key, loaded picture byte for byte the saved one in rows 3-19, c: ends with FILES/NOTES/VISITS, `m:` gone, part idle, stock back), run 2 by a typed `RUN`, run 3 on a new machine on the same card (three notes read back), the seventh run restarts the count, Media off gives the caption and a clean stop; `tests/demos-page.mjs files` starts it by a click twice in the page. Section 8 of `tests/tape-door.mjs`, `FILES_DEMO` and `commands-files.tap` are gone. PNGs in `out/demos/` looked at. After parts 1-3 (V): demo-listings 26, demos 34, demos-page 13, lab 38, ui-layout 173 (the Demos panel still fits 1024x600), ui-behaviour 55 (eight demos), page 110, storage-lab 46, commands-more 51, basic 29, added 49, tape-door 66, all 0 failed; no ROM or core file changed. Parts 1-3 are one commit (their files overlap in `basic-tape.mjs`, `lab.js`, `demos.mjs`). Not tried on a Pi 400.
- **Demo remake part 2 built (2026-12-05, builder): Added memory in BASIC (`demos/memory.bas`, 3,658 bytes, stock BASIC only: `OUT 39,21: OUT 47,b`, `POKE`, `PEEK`, `IN`).** A drawn map: 8 white slot boxes (ROM, ROM, RAM...) with their 0K-56K starts, 16 black bank boxes, slot 5 turns yellow and an L-shaped line (drawn and rubbed out with `OVER 1`) joins it to the bank it shows; each bank gets a colour by `POKE 40960,colour`; then 14 random banks are read with `PEEK 40960` and a readout box takes that colour with "from bank n"; the live statements (`OUT 47,n`, `POKE 40960,c`) are on rows 17-18; ends with slot 5 given back. Title bar says how many banks are fitted (224 with 1,792K; the first 16 are shown). The old machine-code check moved to `tests/memory-banks.asm` and `.tap` (`tests/added.mjs` uses it; `probes/build.mjs memory-banks`). `tests/demos.mjs memory` 14 checks (V, on 128K and on 1,792K): captions in order, 8 slot and 16 bank boxes, every bank's first byte is its colour and 6 colours show, the readout colour is the bank's in all 118 sampled frames, slot 5 stock at the end. `added` 49, `lab` 38. Not tried on a Pi 400.
- **Demo remake part 1 built (2026-12-05, builder): Flip book (`demos/flipbook.bas`, 3,765 bytes) and the lab loads BASIC demos from c:.** A cube turns 90 degrees in 8 pages; each page is drawn (about 4 s of drawing a page), kept twice with `*PUT` (banks 0-7 with the caption "*GET: pages from memory", banks 8-15 with the MOVE caption, so no caption is printed while playing), played 6 turns by `*GET` (14 pages a second, V) and by classic `MOVE "GET",n` through `ON ERR` (9 a second, V); both rates are printed at the end. Merged: "Screens in memory" and "MOVE in classic BASIC" are gone (`commands-screens.tap`, `basic-move.tap`, `SCREENS_DEMO`, `DEMO`, section of `tests/basic.mjs`/`commands-more.mjs`). **The lab:** a demo with `onC` puts its tape on c: as NAME.TAP (`app/main.js loadFromC`: Media switched on, `diskHost.importFile`, Files panel refreshed), resets and types `LOAD "c:name"` (J, quotes, name, ENTER); `needs` asks for the `* commands` ROM (the storage part comes with it); the demos' `.tap` files stay as the file put on c:. `tests/demos.mjs flipbook` 10 checks (V): captions in order, 8 different pages in banks 0-7 and the same in 8-15 (only row 21 differs), page marks seen while each way plays, both rates 10-20 and 5-12, no key, no report, typed `PRINT 1` and `CLS`, `LIST` work. `tests/demos-page.mjs` (new browser test: each demo started by a click on its Demos row at 1024x600, left alone to its end; `limitMs` option in `browser-lib.mjs`): memory, flipbook, files green. `tests/page.mjs` no longer waits for whole demos (the 5-minute limit); its demo clicks check the fit and the start. Part 0 tape builder checked by `demo-listings`. Not tried on a Pi 400.
- **Demo remake part 0 built (2026-12-05, builder): the tape builder and the listing rules.** `demos/basic-tape.mjs`: the whole keyword table of the 2068 (read from the ROM: tokens $A5 up and $7A-$7F, so GO SUB, DATA, INT, RND, SIN, IN, `>=`, `<=`, `<>` and the rest), decimals and big numbers stored as the ROM stores them (`.5` = 80 00 00 00 00; the old builder stored 5), a digit in a variable name no longer gets a hidden number, a `REM` is kept as typed, an unknown upper-case word throws (a misspelt keyword never reaches a tape), `readBas` reads `demos/<name>.bas`, `PROGRAMS` lists the listings. The six old tapes rebuild byte for byte. `tests/demo-listings.mjs` 20 checks (V): each rule is shown to catch a broken listing (steps of 10, REM ---- headings at the hundreds, 64 letters, captions 32/64, one-letter FOR/DIM/string names, unknown words), the five-byte numbers, and the ROM itself printing `.5 2.5 1E3 3.14159 100000` from a tape the builder made; it prints each tape's size and load time. `tests/demos-lib.mjs`: start a demo from c: as the lab will (needs applied, tape put on c:, `LOAD "c:name"` typed), wait for a caption, count colours, save PNGs. Not tried on a Pi 400.
- **Step G Z80 review fixes (2026-12-05, builder; `STEP_G_Z80_REVIEW.md`).** M1: `room_sub` tests RAMTOP - STKEND (it tested SP - STKEND, which never fired on the 2068, whose machine stack is below BASIC, so "4 Out of memory" was lost with little room); the fast-numbers gap sweep (13 gaps of RAMTOP - STKEND, 80 to 140, for `*sprite`, `*copy`, `*camera` in a program) is compared with the ROM before G and fails on the ROM before this fix. L1: `fp2bc_sub` hands a number whose sign byte is neither 0 nor `$FF` to stock (case: the hidden number POKEd to `00 01 05 00 00`, also 2, 128, 255). L2: `takesigned_sub` is assembled in F2 only (macro `TAKESIGNEDSUB`; F0 free 1,329, F2 1,006). L3: the audit table in `lib.inc` has NUMBER and takesigned_sub's Z. L4: fast-numbers runs `*window #4`, `*scroll #4,...`, `*pan #4,...`, `*cls #4,...` (so takesigned_sub is compared), and the syntax-error check is real: 166 cases, 173 checks. **Limits found (docs):** a report that comes just after a `*sprite` puts the sprites off before that change is shown (a report writes `$64` := 0, step F's rule; the record is kept and shows with the next `*sprite`), met more often now that statements are faster; and a command bank is over slot 1 for 56-69% of a `*` loop (28-42% before step G), so a program's own IM 2 handler that calls stock code in `$2000-$3FFF` is met about twice as often (an old limit). Not tried on a Pi 400.
- **G5 built, step G done (2026-12-04, builder): speed test, docs.** `tests/fast-speed.mjs` (statements against a LET in the same loop, the before numbers kept as data; 2 checks: none costs more than before, `*sprite 0,i,50,0` is under a LET with four numbers: 3.9 against 5.7 ms; in `run.mjs` as `alone`). Step G in all (V): `*sprite 0,i,50,0` 10.1 -> 3.9 ms, `*sprite 0,5,50,0` 9.9 -> 2.8, `*hide 0` 3.1 -> 1.3, `*camera i,0` 4.6 -> 2.8, `*hit` 6.4 -> 2.2, `*touch` 6.9 -> 3.0, `*draw 0` 2.5 -> 1.5. `fast-numbers`: 151 cases and 155 checks (the commit message of its first commit says 143; the recording is from the ROM of af9e464). Motion demo: a pass of its loop 274 -> 250 ms of CPU time (3.4 -> 3.8 passes a second); where the time goes by line is in `STEP_G_PLAN.md` section 11: about 190 of the 250 ms is stock BASIC, so the demo remake needs fewer BASIC statements, not only cheaper `*` ones. Docs: `COMMANDS.md` Speed (statement costs, the slow ways to write a number, `*zzq` 9,239 T), stated limits ("scroll?" like `INPUT`; after a report only `*sprite` brings sprites back), the manual's Motion cost remark and its limit, the demo's comment. Bank free before the gate: F0 1,315, F1 389, F2 1,014, F3 232. Not tried on a Pi 400.
- **Step F fresh-review fixes M1, L1, L3 built (2026-12-04, builder).** M1: `*sprite` and `*hide` clear go (`$64` bit 1, bit 0 kept) before they write the record and set it after, so a latch at line 39 never takes half a record. L1: `*draw` and `*show` call `ends` themselves (`onepicture` no longer does), so the check pass leaves nothing on the stack. L3: `*shape` adds the stock view's offset (`$58` columns, `$59` rows, in modes 1 and 2) like `*box` and PLOT. New test `motion-fresh` 7 checks (V; the L1 and L3 checks fail on the ROM before the fix; M1's go check fails on it with 26,785 of 41,784 record-byte writes made with go set; its frame check sees no tear on either ROM now, the speed-up moved the alignment that the review's loop hit). The whole set after G3b plus these (commands, commands-more, motion, motion-words, motion-fresh, fast-numbers, programs 26 SAME, rom-compare and rom-compare-video same, windows, windows-picture, plain-words, tape-door, ram-disk, open-files, picture-files, scld2-box/colours/pictures/sprites, channels, doors, added, above-gate, commands-bin): 26 tests, 0 failed. L4, L5 text goes in at G5. Not tried on a Pi 400.
- **G3 and G3b built (2026-12-04, builder): hot words first, `*touch` reads its answers in one pass.** F0's name table now runs sprite, hide, touch, hit, camera, draw, show, flip, shape, put, get, fill, window (first bank with the name still wins; `*put`/`*get`/`*fill`/`*window` are about 1,100 T slower, accepted). `*touch` reads the chip's 16 answers with one `inir` (index 0, then 16 reads of `$57`) into the frame and spreads them into the 64 bytes with eight-times-unrolled code. T-states (V): `*sprite 0,i,50,0` 15,583 -> 13,690 (0,5,50,0: 12,208 -> 9,458); `*hide 0` 6,713 -> 4,389; `*hit 60000,0,1` 10,226 -> 7,676; `*camera i,0` 10,598 -> 9,727; `*draw 0` 4,619 -> 5,112 (later in the table); `*touch 60000` 14,716 -> 10,264 (own code 5.9k, mostly the chip's wait). Free before the gate F0 1315 (the unrolled loop and the table cost nothing net). `fast-numbers` still passes against the recording of the ROM before step G (the recording can be redone with `FAST_ROM=` the old commands.bin; the BREAK case now keeps only the report, since where BREAK stops depends on speed). `motion` test: BREAK at `220:2` left `n` at 4 (a line's `IF n>3` not run) and gave "3 Subscript wrong" - the test now sets n=1; and the gauge check allows the odd frame (about 1 in 100) where `*CAMERA` and `*FLIP` land on two sides of line 39 (camera new, picture old, the box two columns off: found, not new; the demo remake must close it). Tests (V): commands 77, commands-more 53, motion 13, motion-words 80, fast-numbers 155, scld2-pictures, scld2-sprites, above-gate, doors, channels, added, commands-bin. Not tried on a Pi 400.
- **G2 built (2026-12-04, builder): a literal is read in the bank** (`number_sub` in `STOCKSUBS_FAST`, banks F0 and F2). When the statement runs (FLAGS bit 7), the text at CH_ADD is digits, `.`, `E` (a sign only just after E), then the hidden `$0E`, its five bytes, then `,` `:` or ENTER, and RAMTOP - STKEND is at least 512 (not SP - STKEND: the 2068's machine stack is below BASIC; the first build tested that and never handed over, Z80 review M1): the five bytes are copied to the calculator's stack, CH_ADD and FLAGS bit 6 set as stock leaves them. Anything else (check pass, sign, variable, bracket, operator, a space after the number, a number with no `$0E`) goes to stock's `TEM6` as before. T-states (V): `*sprite 0,5,50,0` 34,990 -> 12,208; `*sprite 0,i,50,0` 35,795 -> 15,583; `*hide 0` 10,995 -> 6,713; `*draw 0` 8,838 -> 4,619; `*camera i,0` 16,160 -> 10,598; `*hit 60000,0,1` 22,752 -> 10,226; `*touch 60000` 24,288 -> 14,716. Free before the gate: F0 1315, F2 1014. Tests (V): fast-numbers 155 same as before G, the G1 list incl. programs 26 SAME, rom-compare and rom-compare-video same. Not tried on a Pi 400.
- **G1 built (2026-12-04, builder): a whole number is taken and stacked in the bank** (`docs/STEP_G_PLAN.md` option A, banks F0 and F2; F1 and F3 keep stock's routines). `STOCKSUBS_FAST` in `lib.inc`: `takebyte_sub`, `fp2bc_sub`, `takesigned_sub`, `stka_sub`, `room_sub` look at the five bytes on the calculator's stack and do FP2A/FP2BC/STK_A in the bank when it is a whole number (else stock's call, which reports as before); the register audit is a comment table above the macro. T-states of one statement (profile, loop of a stored line, V): `*sprite 0,i,50,0` 35,795 -> 22,828; `*hide 0` 10,995 -> 9,087; `*draw 0` 8,838 -> 7,131; `*camera i,0` 16,160 -> 13,175; `*hit 60000,0,1` 22,752 -> 17,337; `*touch 60000` 24,288 -> 16,622. Free bytes before the gate: F0 1568 -> 1429, F2 1193 -> 1128. **Tests (V):** new `fast-numbers` 155 checks (151 lines recorded from the ROM of af9e464: text, system variables `$5C00-$5CCB` except BREG and FRAMES, calculator stack, picture checksum), and the same results after G1; commands 77, commands-more 53, motion 13, motion-words 80, programs 26 SAME, rom-compare same, windows 109, windows-picture 7, plain-words 51, tape-door 70, ram-disk 48, open-files 53, picture-files 31, above-gate 9, channels 16, doors 14, added 49, scld2-box/colours/pictures/sprites, commands-bin. Not tried on a Pi 400.
- **F4 built (2026-12-04, builder): the demo and the finish.** Demo "Motion" (`demos/commands-motion.tap`, built by `demos/basic-tape.mjs` `MOTION_DEMO`, in the lab's Demos list): mode 2, two pictures, a swaying camera, ship and three mines as sprites, touches (mine scores and changes the border, wall ends it), the gauge drawn on the hidden picture and shown by `*FLIP`, the score in the lower screen; about 3.4 passes of its loop a second before step G, 3.8 after (the "ten frames a second" first written here was wrong; measured by `*FLIP` writes in 20 s; a `*` statement then cost 3 to 10 ms, now 1 to 4). Lab Video tab line (shown, drawn, offset, sprites shown; `docs/lab-ui-mockup.html` first, `index.html`, `app/lab.js`). `core/speed.js` and `app/speed.html`: mode 6 rows for the offset, 16 and 64 sprites, the touch pass and a picture copy (Node and headless Chrome ran them), "not run on a Pi 400". Docs: `manual/index.html` Motion, `COMMANDS.md`, `SCLD2_REGISTERS.md`, `ACCURACY.md`, `PI_HARDWARE.md`, `MACHINE_PLAN.md` 4.4, `SCLD2_PLAN.md`, the FPGA note. V: `motion` 11 (the loaded tape, 120 frames with the gauge whole in every one, the score line unmoved, keys P and A move the ship, a mine on the ship scores, the wall ends it, BREAK leaves a report and sprites off; PNGs `out/motion/` looked at), `manual-motion` 52 lines typed, `lab`, `page`, `added`, `pi`. Review fixes (`STEP_F_MID_REVIEW.md` 2-5) in `6b7b6a7`. I: the whole of step F is invented and untried on hardware. End-review fixes (`STEP_F_END_REVIEW.md`): `*touch`/`*hit` addresses start at 23756 (above the 2068's system variables; test at 23755 and 23756); statement costs re-measured against a `LET` in the same loop (`LET` 2.2 ms, `*hide` 3.2, `*camera` 4.4, `*touch` 7.0, `*hit` 6.6, `*sprite` about 10; text corrected in `COMMANDS.md`, the manual, the demo comment; no speed-up in F); the demo test types short lines after BREAK so the wall is not blanked (the limit is stated in `COMMANDS.md`; a check that the wall is still there); the touch compare uses the low 4 bits of `$63` in 16-colour modes (chip test); the register text says a report's `$64` := 0 drops a waiting go. Not tried on a Pi 400.
- **F3 built (2026-12-04, builder): sprites.** Chip `$60`-`$64` (64 records of 8 bytes: x, y of the top line, shape, flags; written through `$60`/`$61` into a shadow copy, copied live at line 39 when `$64` bit 1 go is set, and go clears), `$62` see-through, `$63` background, per-line list of 16 (lowest number on top, mirror, upside down, none in the lower band, sprite pixel = a pixel of the mode), touch pass in `tick()` after the latch from the live state (independent of painting), `$83` touches (16 bytes, cleared when read), `$84` overlap from the shadow records, command 11 grab (banks 48-55 hold the 256 shapes), a mode write hides the sprites and clears the records. Words `*sprite n,x,y[,p[,f]]`, `*hide n`, `*shape p,x,y`, `*touch a[,b]`, `*hit a,n,m` (F0 above the gate); report patch: a report that is not "0 OK" puts the sprites off (`$64` := 0; a typed `*sprite` stays). V: `scld2-sprites` 50, `motion-words` 79 (typed: the plan's flow, `*hide 0`, `*hit 60000,0,1`, negative places, the band, 18 on a line, mirror and flip, files, BREAK and CONTINUE, modes 1, 4, 6; PNGs `out/motion-words/f3-*.png` looked at), neighbours green. Speed (`motion-speed`): `statement costs against a `LET` in the same loop: `*hide` +3.2 ms, `*sprite` +10, `*touch` +7 (a `LET` is 2.2); mode 2 picture 0.62 ms with no sprite, 0.83 with 16, 1.13 with 64; mode 6 1.21, 1.33, 1.61; touch pass at frame end 0.36 ms (16) and 1.05 (64) in mode 2. Bank free: below the gate F0 1568, F1 389, F2 1193, F3 232; above 1990, 3139, 3139, 2037. I: all of the sprite timing and the touch rule's lag (up to two frames). Not tried on a Pi 400.
- **F2 built (2026-12-04, builder): the view offset.** Chip `$68`/`$69` x and `$6A`/`$6B` y (16-bit signed, each value commits on its high byte, all latched at line 39 with `$46`), `$66`/`$67` the current line (reading `$66` holds `$67`), wrap at the width and at 176 (modes 1-4) or 368 (5-6), the lower screen not moved, 16 colours with odd offsets and FLASH follow, a mode write resets it. Word `*camera x,y` (F0, above the gate; x raw, y negated into the chip; modes 1-6; B Integer out of range outside -32768..32767). V: `scld2-offset` 21, `motion-words` 47 (typed; mode 2 bar moved 8 right and 8 down, mode 1 odd offset, mode 5 100,50, lower screen unchanged; PNGs `out/motion-words/f2-*.png` looked at), neighbours (scld2-old/box/modes/colours/watch/tell/pictures, doors, windows, commands, commands-more, commands-bin, above-gate, channels, plain-words, video-rom, picture-files) green. Speed (`motion-speed`): `FOR i=0 TO 511: *camera i,0` 30 frames (about 1.0 ms a statement), mode 6 picture 1.12 ms without and 1.23 ms with an offset in Node. Bank free: below the gate F0 1606, F1 425, F2 1210, F3 232; above 2944, 3139, 3139, 2037. I: whether the latch at line 39 and the engine's behaviour match a real chip is invented. Not tried on a Pi 400.
- **F1 built (2026-12-04, builder): two pictures.** Chip: `$46` shown (latched at line 39), `$47` drawn, two cell-record sets, command 6 and copy-from (parameter 14), `$65` frame counter by the `tick` hook, `$82` = 2. Words `*draw p`, `*show p` (waits for the flip, at once if shown), `*flip`, `*copy ...,p` (modes 1-2 and 3-6; modes 1-2 leave stock memory alone: stated limit), `*mode` clears picture 1, `*save`/`*load screen` follow the drawn picture (a same-mode `*load` no longer clears: the other picture stays). Video ROM patch at `$0EC8` (main loop's report): drawn := shown in modes 1-6 (sprites-off part comes with F3; `*sprite` typed alone must stay visible, so it will be only for real reports). V: `scld2-pictures` 22, `motion-words` 32 (typed, frames checked, PNGs `out/motion-words/f1-*.png` looked at), scld2-old/box/modes/colours/watch/tell/text64/draw64/tape, windows, windows-picture, commands, commands-more, picture-files, plain-words, tape-door, open-files, ram-disk, video-rom, above-gate, channels, doors; rom-compare, rom-compare-video and programs 26 same. Speed (`motion-speed`): 50 `*show` pairs 99 frames (one frame a flip), a `*draw` statement about 4.8 ms in a BASIC loop, mode 6 copy picture to picture 13.5 ms charged (invented rate), 0.9 ms real in Node; bench mode 6 frame 1.71 -> 1.75 ms (+2%). Bank free: below the gate F0 1672, F1 425, F2 1212, F3 232; above 2999, 3139, 3139, 2037. I: the line-39 latch and the report rule are invented. Not tried on a Pi 400.
- **E6 built (2026-12-04, builder): `m:` is a second volume inside the storage part** (owner's decision). `FORMAT "m:";n` (KB, 1 MB cap, 4 Out of memory past it; 0 removes it), `m:` for SAVE/LOAD/VERIFY/MERGE, `OPEN #`, `CAT`, `ERASE`, `MOVE` (both ways and inside), pictures; unformatted `m:` is J; kept over `NEW`, lost at power-off. Register `$CD`, command 10. `ram-disk` 47, `storage-hw` 155, `picture-files` 31, `tape-door` 70 (the Files demo has m: lines, looked at); rom-compare, rom-compare-video, programs same. Speed: 48K SAVE 45 frames (m: and c:), MOVE 48K 69; LOAD 32K 30 (m:) against 36 (c:). Bank free: below the gate F0 1756, F1 498, F2 1348, F3 232; above 3139 x3, 2037. FPGA: one register bit; the helper (RP2350 or ESP32; PSRAM above about 256 KB on an RP2350, I) holds `m:`. Not tried on a Pi 400.
- **E7 documents written (2026-12-04), E6 since built (line above).** `COMMANDS.md` (E4/E5 section with the door table and FPGA notes, stale and review fixes, a marked E6 placeholder), `STORAGE.md`, `MACHINE_PLAN.md` 4.8, `ACCURACY.md`, `PI_HARDWARE.md`, `STEP_E_PLAN.md` section 13, `manual/index.html` (OPEN #, CLOSE #, MOVE; the examples are those typed in `tests/open-files.mjs`). 4b0 DMA stays deferred. **E6 choice for the owner:** a Z80 driver that routes every storage call in bank 3 for `m:` (the plan) or a volume-select register and a RAM-backed volume in the storage part (new register hardware). Not tried on a Pi 400.
- **Review of E3-E5 fixed (`STEP_E3_E5_REVIEW.md`; 7 and the E5 docs go to E7).** 1: plain CAT/ERASE/MOVE strip stock's hidden number copies before reading the argument again (`plain-words` 51). 2: a header followed by a new statement or an error makes the pending-block state stale (mode 4), the next tape call closes the file (`tape-door` has the 4 Out of memory then LOAD "c:b" case). 3: CAT reads a page into a stack buffer and closes before printing (N at "scroll?" five times, then SAVE works). 4: a tape-door failure clears the Extension ROM select (bit 7 of `$FF`); `stockAgain` checks it. 5: arming takes one read per fetch of the name-copy LDIR (forced-interrupt test). 6: BREAK no longer sends ABORT (the failing call closes its own handle after waiting for the part); streams, CAT and MOVE use CAPS SHIFT + SPACE, the tape keeps SPACE. 8: `open-files` 53 checks, built from the sources; `commands-bin` checks the shipped ROM. 9: `scld2-modes` and `scld2-text64` are in one group. Low items done. rom-compare, rom-compare-video 1140 same, programs 26 same. Found by rom-compare on the way: an incomplete `MOVE` is now stock's own error.
- **E5 finished: MOVE, demo, speed.** `MOVE "c:a" TO "c:b"`, `MOVE "c:a" TO #n`, `MOVE #n TO "c:b"`, `MOVE #n TO #m` (door: stock's syntax error at `$0008`, as plain CAT; code above the gate in F3; file to file 256 bytes at a time, replaces an existing file, tape/`t:` is J, closed stream O, stream over 15 B); `OPEN #` names now get `.TAP` like every other word (`c:log` is LOG.TAP, so `ERASE "c:log"` finds it). `open-files` 31 checks. Speed (`open-speed`): 2,000 characters `PRINT #4` to a file 112 frames, to the screen 386 frames; MOVE of 16K c: to c: 8 frames. The "Files on c:" demo now logs three lines with `OPEN #`, reads them back, `MOVE`s the file (looked at). F3 free: below the gate 673, above 2196. Not tried on a Pi 400.
- **Owner's decision (E4):** `tests/scld2-tape.mjs` keeps real tape for mode 1 only; modes 2, 3 and 6 make the same checks through `c:` (41 checks); full tape for others with `TAPE_MODES=2,3,6`. Demos list made compact (3 px rows) so the Demos panel fits at 1024x600 (`page` 110, `ui-layout` 173 pass; `storage-lab` 42 passes in the main checkout).
## E4 and E5 built (2026-12-04, builder; parts of E4-E6)
- **E4 pictures:** `*save "c:name" screen` / `*load "c:name" screen` in modes 1-6, through F1's `tapecall` switch (command hardware byte 2) and bank 3's PICOPEN/PICOUT/PICIN; `picture-files` 26 checks. Not tried on a Pi 400.
- **E5 OPEN #:** `OPEN #n,"c:name"` (read if it exists, else create; `"c:+name"` appends; names as typed, 8.3) through a door at `$146E` (door 7, fires only after the `$146C` note; one-letter names and anything not `c:` go to stock's J). Bank 3 opens the stream with CHANOPEN (letter F, driver `strdrv`), at most 3 files (handles 0-2); PRINT # / INPUT # / CLOSE # work; the wrong direction is J, EOF is stock's `8`. `open-files` 16 checks. The E0 study test `e0-doors` and its probe were replaced by it (deleted). F3 free below the gate 670. Not tried on a Pi 400.

## Plain CAT and ERASE built (2026-12-04, last part of E3; owner's decision 17)
- **`CAT`, `CAT "c:"`, `ERASE "c:name"` (and `ERASE "c:"+a$`) are stock's own words, typed with no comma.** `*cat` and `*erase` are gone (`*tape` stays). The command hardware notes a **read** of the word's keyword-table offset (`$1946-$1949`), and at stock's error entry `$0008` (or CAT's/ERASE's class-5 routine, `$25C8`/`$25D4`, for `CAT "c:",1`) bank 3 comes in (door 6) and reads and runs the whole statement; the note is forgotten at `$1A45` (next statement), reset/NEW and when the door acts. The bank finds `ENDBTT` on the stack and the statement's start by walking the line (E_LINE or the program line holding CH_ADD; `:` and `THEN` end a statement; quotes, `$0E` numbers, `REM` skipped). FORMAT, MOVE and anything else go back to stock exactly. Details and FPGA note: `COMMANDS.md` "The plain words". **Not tried on a Pi 400.**
- **Proven (V, real keys, screen text):** direct, `10 CAT` + RUN, `CAT "c:"`, `CAT : PRINT "X"`, after `THEN`, with `:` in a string, hidden numbers, `REM`; ERASE with names, expressions, F/J errors; stock's FORMAT/MOVE/PEEK 6470 give the same screens as without the hardware. **Owner's typed test** (`tests/tape-door.mjs`): `10 PRINT "HI"`, `SAVE "c:hi"`, `NEW`, `LOAD "c:hi"`, `RUN` (HI), `CAT` (`HI.TAP 37 | 67108827 bytes free`), `ERASE "c:hi"` (0 OK), `CAT` (`67108864 bytes free`).
- **Tests:** `plain-words` 35 (new), `tape-door` 62, commands 77, commands-more 53, channels 16, e0-doors 18, above-gate 9, storage-hw 141, doors 14, basic 30, programs 26 SAME. Bank free bytes: below the gate F0 1756, F1 896, F2 1348, **F3 1593** (was 1891); above 3139 each.
- **Narrowed (coordinator's rule):** the bank takes CAT/ERASE only when stock refused the statement (the `$0008` path) and its first argument is not a number or a literal without a device prefix, or at run time through `$25C8`/`$25D4` when the first argument is a string with a device prefix; all else goes to stock through `pass`/`class5pass` (`plain-words` 47 checks). `rom-compare` and `rom-compare-video`: 1139 same, **1 different: `io-cat-syntax-bare` (typed `CAT`: stock refuses it, we accept it: that is the feature itself).** Needs the owner or the main session: `allow.mjs` entry for that case or a changed case. F3 free below the gate 1467.
- **Demo "Files on c:"** now uses `CAT` and `ERASE`; its picture lines use inks 1-6 (white on white was invisible). Looked at.

## E3 built, gate G3 (2026-12-04; builder's report in the main session)
- **The tape door** (`core/command-hw.js`; W_TAPE `$0068`, R_TAPE `$00FC`) now fires **only when armed** (stock's name copy at EXROM `$0236` is read: first two bytes `c:` / `t:` / `m:`; `SLVM` `$01AB`, reset, NEW and the door's entry disarm) or while its own mode says a file is the tape. Any other name sees stock unchanged (0 T-states, no stack writes). The first version entered on every tape call and moved gulpman, androids and cyberzone (R register and timing); fixed, `programs` 26 SAME.
- **Bank F3:** stock SAVE, LOAD, VERIFY, MERGE on `c:` names (a file is a .TAP; a stock .TAP loads; several blocks as a tape), `t:` strips the prefix, `m:` is J, `*cat`, `*erase`, `*tape`. Two more doors, for an armed `c:` SAVE only: `$086B` skips "Start tape" and the key wait, `$0898` the 1 s wait. Free bytes: below the gate F0 1756, F1 896, F2 1348, F3 1891; above 3139 each.
- **Tests (V):** `tape-door` 62 checks (typed test, real keys, screen checked), `tape-door-speed`, `e0-doors` 18, commands 77, commands-more 53, channels 16, above-gate 9, rom-compare same, programs 26 same. **Speed:** 48K CODE to `c:` 28.4 frames, screen 8; LOAD 35K 24.2, screen 9.8; tape about 17,700 frames for 48K.
- **Demo** "Files on c:" (`demos/commands-files.tap`, looked at: the loaded picture is clean).
- **Known limits:** a `c:` name that fails before the tape routine leaves the flag armed until the next SAVE/LOAD/VERIFY/MERGE or NEW. FPGA note: `COMMANDS.md`, "Arming, in an FPGA" (not designed). **Not tried on a Pi 400.**

## E2 built: the browser and the Pi, gate G2 (2026-12-04; builder's report in the main session)
- **Media tab** in the page (fifth tab; mock-up first, `docs/lab-ui-mockup.html`): tape line, **Media on/off**, Add…, the files on `c:` with Download and Delete, drop to import (a name that is not 8.3 is converted and said so, a name with nothing to use is refused), free space. Looked at (`out/storage-lab/*.png`).
- **Kept** in IndexedDB, one key per file (`file:NAME`), written at CLOSE, FLUSH and ERASE; `navigator.storage.persist()` asked; 64 MB cap says error 4 / "full". **Pi:** `tools/pi-bridge.py --files DIR` with `GET /pi/files`, `GET/PUT/DELETE /pi/file/NAME` (8.3 capitals only, folder never left, symlinks out refused, 16 MB, temp + fsync + rename, PUT only at CLOSE/FLUSH). `app/disk-host.js` is the host for both; both answer PENDING and drop what waits on ABORT or reset (E1 review 4 and 10).
- **One change to the E1 part:** an optional `host.flush` call, made by the FLUSH command only. Other differences are in `STORAGE.md` "E2 as built".
- **Tests (V):** `tests/storage-pi.mjs` 53 checks; `tests/storage-lab.mjs` 30 checks; `storage-hw` 141; `ui-layout` (Media tab added to its list) 173; `ui-behaviour` 55.
- **Review fixes done** (`STEP_E2_REVIEW.md`; list in `STORAGE.md`): not-kept message, autostart `--files /mnt/ts2068-files`, abort/stale-answer fixes, strict IndexedDB, import never replaces, bridge details. Two browser tabs: stated limit. `storage-pi` 73, `storage-lab` 42.
- **Not tried on a Pi 400.** No card script exists: the partition steps are written in `PI_HARDWARE.md`, "Files on the Pi". The kiosk's autostart is unchanged. Whether a real Chrome grants `persist()` is not known.

## E1 built: the storage part, gate G1 (2026-12-04; builder's report in the main session)
- **`core/storage-part.js`** (registers `$C0-$CF`, `STORAGE.md`): BUSY, four handles x two 256-byte buffers, 8.3 names, commands OPEN_READ/WRITE/APPEND, CLOSE, FLUSH, ERASE, DIR, INFO, ABORT, 32-bit sizes, XOR register `$CC`, a host that may answer PENDING. `createMemoryDisk`, `createSlowDisk`, `createFailingDisk`; fitted with the command ROM by `fitNewParts` (`storage:` null leaves it out), reset by the start-up door. **Seven differences from the plan's interface, listed in `STORAGE.md` (the Opus review's fixes are in: per-handle failure, FLUSH, frame tick).** No BASIC word yet. FPGA note in `STORAGE.md` (decision 6; nothing designed or measured).
- **Tests (V):** `tests/storage-hw.mjs` 138 checks (every command and error, BUSY with a slow host, underrun, 4 handles and the 5th, names, DIR over 46 entries, 300K both ways, XOR, ABORT, reset and `NEW`, the chosen register `$27` kept, part absent reads 0, the demo typed as `LOAD ""` ENTER with and without a card). `tests/storage-speed.mjs`: **192K by `INIR` in 75 frames (1.25 s)** with interrupts on, 74 with `DI` (the ROM's frame counter then advances 4 or 1 of 74), 192K written by `OTIR` 80 frames, a host 100 times slower 1,969 frames. Busy times are invented. **Not tried on a Pi 400.**
- **Demo** `demos/storage-hw.tap`: `LOAD ""` ENTER; saves the 6,912 screen bytes, clears, reads back, "THE PICTURE IS THE SAME"; with Media off "NO CARD" and error 001 (looked at). The Media control in the page is E2.


## Two small items before E1 (2026-12-04; builder's report to the main session)
- **A9 done: Leap's scroll copy in the 32 x 24 bank (modes 1-2).** Stock's three scroll `LDIR`s (`$0952`, `$0964`, `$097B`) call
  `scroll_copy` (16 `LDI` then `JP PE`, 36 bytes; 3 bytes more in S0; bank room before `$263E` 63 -> 24). Each moves a nonzero multiple of
  32 bytes upward, so BC ends 0 and A is kept (V: read in `home.inc`). Mode 0 uses stock's ROM, untouched. The bank is built from
  `rom-video/build.mjs` (`SCROLL_COPY`); 64-column banks do not scroll this way. Credit in `CREDITS.md`.
  **Speed (V, `tests/scld2-text64-speed.mjs`, 300 lines of 30 letters): mode 2 1,531 -> 1,310 frames; mode 0 1,487 (unchanged).**
  Mode 2 is now 11.9% faster than mode 0 here. Looked at: 40 coloured lines scrolled in mode 2 are pixel for pixel the same as before the change.
  No hardware-visible change: only the bank's code; FPGA note unchanged. **Not tried on a Pi 400.**
- **Mode 2 `DRAW` fix 1 done (`DRAW_MODE2_STUDY.md`): PLOT in the bank has its own copy of ATTBYT** ending in `JP od` (about 41 bytes in each bank; the
  `push hl / ld hl,od / ex (sp),hl` trick and its `JP ATTBYT` are gone). Stock's ATTBYT has one exit, its `RET` at `$073E` (V); the bank's own ATTBYT stays for its
  other callers (the letter code `$0700`, EXROM's table entry through the stub). Mode 0 untouched. **Speed (V, `tests/scld2-draw64-speed.mjs`, 60 `DRAW`s):
  mode 2 192 -> 182 frames (mode 0 164, so +11% not +17%); `CIRCLE` 1,304 -> 1,299.** Pictures and stock memory after lines, circles, OVER and INVERSE
  in mode 2 are identical to before the change (looked at). **Fix 2 (not saving SELECT) not built:** `plot.asm` keeps the program's chosen register on purpose.
  **The missing ~58 T a pixel (I, partly found):** measured extra per pixel (mode 2 against mode 0) is 205 T at 250 pixels, 210 at 150, 256 at 50, so a fixed
  part of about 3,000 T per `DRAW` plus about 190 T a pixel; the study's stepped figure was 159. With contention off the slope drops about 25 T
  (contention waits on the port instructions and the screen writes, which a stepped count of instruction times misses); the rest, about 10-30 T, is not found. The chip never made the
  processor wait (waits 0). **Not tried on a Pi 400.**

## E0 built, gate G0 reached (2026-12-04; builder's report in the main session; full results: `STEP_E_PLAN.md` section 11)
- **Bank F3** exists (empty): `roms/commands.bin` is 4 banks. Free before the gate: F0 1,756, F1 896, F2 1,348, **F3 3,765**. One more bank costs an
  unknown `*` statement **about 196 T for an empty bank, more per name** (5,531 -> 5,724 for the unknown `*zzq`; V); statements without `*` stay at 350 T.
- **EXROM `R_TAPE`/`W_TAPE` door: works (V)**, with a test-side device and a probe bank: typed `SAVE "c:zz" CODE` and `LOAD "c:zz" CODE` complete, the
  door sees header and data, HOME is paged back before the gate, `$F4` put back. Net about 1,550 bytes less Z80 in F3 (I; F1's `tapecall` switch stays: the door acts only with `$F4` = 1 and no bank shown, review 1); two more watched addresses
  in the FPGA. Needs a gate exit that does not use `$0A00` (jump to `LEAVEAT-6`). Open questions 5 and 6: nothing of ours to build (stock's `LOAD`
  loop does both; I). **Owner's go/no-go was GO (decision 7); nothing found that changes it.**
- **Space above the gate: the probe passes (V):** code at `$3050`, a stock call, `PRINT`, a routine whose `RET` is at `$3C88` (also in modes 2 and 5), IM 2 with the handler at
  `$3131`. No reason for `$2F00` is written anywhere. Proposed build check: `ASSERT $ <= $3C89` per bank, plus font and filler byte checks (plan section 11). The Opus review `STEP_E0_REVIEW.md` is fixed (plan section 11).
- **`$146E` OPEN door, option (a): works (V):** lengths 0, 2, 3+ reach it, length 1 never; "c:" and "xy" go on to stock's J; "c:x" opens and `PRINT #`/`CLOSE #` reach the driver.
- **Tests:** new `above-gate`, `e0-doors` (in `tests/run.mjs`). **Not tried on a Pi 400.** Nothing pushed.

## Step E started (2026-12-04)
- **Owner's answers written into `STEP_E_PLAN.md` section 7:** names `c:` storage, `m:` RAM disk, `t:` tape, no prefix = tape
  (Next/+3 letters, tape default); every other item as recommended (DMA deferred; FPGA helper yes, outside microcontroller
  recommended). Leap scroll copy for modes 1-2: yes. Study of mode 2 `DRAW` (17% slower than stock): yes. Bank code above
  `$2F00`: waiting for a study of how the TS-Pico handles it.

## HANDOFF: start step E, storage (2026-12-04, end of session)
- **Where it stands:** step D is finished and **pushed** on `basic-video` (`4b78824`): D4 (windows and pictures in modes 3-6), its
  Opus review fixes, and the tidy-up between D and E. Full suite after the tidy-up: 0 failed (13 run, 23 unchanged since passing);
  `rom-compare`, `programs`, `rom-compare-video` match stock; bench not slower. Owner's typed D4 test run with real keys and looked at
  (mode 5 window, circle kept out, `*pan`, `*save`/`*mode 0`/`*load` screen); demo window screens checked by eye. **Not tried on a Pi 400.**
- **Owner's decisions this session:** `*scroll #n` keeps its required row count; mode 6 tape time (~20 min) is fine, storage is the way
  to save pictures; **step E is storage**, then **motion as one complete run**; the Pi 400 check waits until the machine is feature
  complete; the tidy-up was done this session; new code that replaces old code removes the old copy in the same step.
- **Next: step E.** The plan is `docs/STEP_E_PLAN.md`, Opus-reviewed (`STEP_E_REVIEW.md`, all findings applied). **Start by asking the
  owner the decisions in its section 7** (13 items, recommendation first). Two need the owner's yes before building: the FPGA helper
  for the SD card (decision 6: a soft core in the FPGA, or an outside microcontroller shared with Wi-Fi) and deferring DMA (decision 1:
  the owner said on 2026-11-30 that DMA is designed before storage). Then the builder starts at E0 (studies: the EXROM tape door, the space
  above the $2F00 gate, the `$146E` door), with a go/no-go at G0.
- **Also for the owner:** may bank code go above the $2F00 gate (about 3-4 KB a bank of `$FF` filler; E0 probes it); the tidy-up items left
  (list below: Leap scroll copy and line drawing change stock timing; small speed items; box/copy merge).
- **How to work (owner's rule):** builder = a Sonnet agent with the plan as its brief, one part at a time, committing each, never pushing;
  full suite = a Haiku agent, foreground, one test at a time; main session checks, runs the owner's typed test with real keys and looks at
  the screens; Opus review at each gate's end of section; ask before each push. Builder briefs say: run every test the change could touch
  (D4's builder skipped `scld2-text64`), and look at demos by eye (window letters were solid blocks and nobody looked).
- **Bank space now:** F0 1,756, F1 896, F2 1,348 bytes free before the gate (the build prints them).

## Tidy-up done between D and E (2026-12-04; builder's report to the main session)
- **Items:** A4 bank F2's `*window` deleted (F0's `*window` reads the statement in every mode and refuses mode 0 itself: J; new checks in `windows.mjs`).
  A1 `NUMBER`, `COMMA`, `TAKEBYTE` call one copy in each bank (`STOCKSUBS`, `lib.inc`). A2 the slot helpers (`setslot`, `unprotect`, `clash`,
  `setreg`, `getreg`) and the ways to fail (`nonsense`, `outofrange`, `refused`) live once in the shared gate. A3 bank 0 calls its own channel driver
  direct; the video driver's slow path far-calls F2 (not a tail jump).
- **Bytes free before the gate** (the build now prints them): start F0 1,336, F1 373, F2 17. After A4 1,348 / 373 / 560.
  After A1 1,679 / 797 / 1,249. After A2 1,778 / 896 / 1,348. After A3 1,756 / 896 / 1,348 (A3 costs F0 22).
- **Speed:** 300 lines of 30 letters into a window: 539 (mode 2) and 538 (mode 5) before, 475 and 475 now. **Not tried on a Pi 400.**
- **Left for the owner (not built):** A5 driver fast path push/pop (~1%); A6 `outi` for `otir` (~1-2%); A7 ENTER in F0's driver (~2%);
  A9 Leap's scroll copy in the 32 x 24 screen bank (-19% per scroll, but it changes stock timing); A10 Leap's line drawing for modes 0-2;
  box/copy 8-bit and 16-bit merge (~300 bytes, high risk); tape loop merge (~100 bytes).
- **Question for the owner:** bank code must end at $2F00 (the gate), but no doc says why. The bank's $3046-$3CFF is `$FF` filler: about
  3.2-4 KB per bank may be usable (not tested).

## D4 built: windows and pictures in modes 3-6 (2026-12-03, gate G4 reached; builder's report to the main session)
- **Works:** `*window` (modes 1-6), `*cls`, `*scroll`, `*pan` (modes 3-6) with the limits from the mode; `*save`/`*load` screen in modes 3-6.
  BASIC text and drawing in 3-6 already avoided open windows (chip `covered[]`); now tested. Demo "Video from BASIC" line 54: a window in mode 5.
- **Where:** bank F0 holds `*window` and the window driver (`bigwindow.inc`, `bigdrv.inc`); bank F1 holds `*cls`/`*scroll`/`*pan` (`bigmove.inc`)
  and the tape code; they are asked before bank F2 and hand modes 0-2 over to it. F2 is unchanged (no new label, same bytes). Free now: F0 ~1,340 (the font copy at $3D10-$3FFF is not counted),
  F1 ~370, F2 17 (the runbook's 759/4,000 were not right).
- **Speed:** 300 lines of 30 letters into a window: 674 frames before, 539 (mode 2) and 538 (mode 5) now (the first 529/528 came from a driver that read the font from the wrong place; fixed in the review fixes: window letters are now compared with plain PRINT's in `windows.mjs`). **Not tried on a Pi 400.**
- **Tape:** mode 3 397 s, mode 5 763 s, mode 6 1,189 s (not 17.5 min). Node: mode 6 save 104 s, load 123 s; `scld2-tape.mjs` 6.5 min.
- **Review fixes (D4):** window letters were solid blocks in modes 1-6 (the fast path read the font in slot 1, where bank F0 sits): F0 now holds
  the stock font from $3D10, and a letter pattern in $2000-$3D0F goes to F2's driver (a space at $3D00 is 8 zero bytes). `*pan` pushed the
  window's height as its width; `*pan` by 64 or more left a column (the clamp to 63 is gone). Tests now compare window letters with plain
  PRINT's, pan in a 64 x 2 window, the whole cell map after `*load`, and BREAK in the 7th block of a mode-4 save. `*scroll #n` needs its row count
  (`*scroll #4,1`), in every mode 1-6.
- **Tidy-up item:** bank F2's `*window` body was unreachable; removed in the tidy-up (about 540 bytes).
- **Not done:** `*stockscreen`. Opus review done, its fixes in; pushed (`83904f4`).

## Old handoff: start D4 (2026-12-03; done)
- **Where it stands:** D1, D2 and D3 built, tested and **pushed** on `basic-video` (`65d27e6`; live on GitHub Pages).
  D2 had an Opus review; its two bugs are fixed. `BRIGHT 8`/`FLASH 8` work in 64 columns. The "Video from BASIC" demo
  shows modes 5 and 3. Full suite at D3: 31 sets, 0 failed; bench unchanged. Nothing tried on a Pi 400 since D1.
- **Next: D4** (windows and pictures in modes 3-6; the end of step D). **Start when the owner says "go".**
- **Do first:** read `STEP_D_RUNBOOK.md` "Rules", "The owner's decisions for D", **D4**, and **"Before building D4"**
  (bank F2 is full; what to change; fast tests; typed test; demo; docs; Opus review at G4). Then `STEP_D_REVIEW.md`
  findings 6 and 7.
- **How to work (owner's rule):** the builder is a Sonnet agent with the runbook as its brief, one part at a time,
  committing each, never pushing, stopping at G4. Full test runs go to a Haiku agent, foreground, one test per call,
  10-minute timeout each. The main session checks the work, runs the owner's typed test, asks before the Opus review
  and before each push. Session permissions: auto mode refused agent calls; the default mode works.
- **Owner's decisions this session:** `BRIGHT 8`/`FLASH 8` fixed before D3 (done); the lower screen stays at the
  bottom on a scroll in modes 3-6 (stock in mode 0); D3's DRAW off the top/bottom wraps the 9-bit coordinates at 512.
  The builder added "area" and "stop at the first point off" options to chip command 7: an addition to decision 4,
  explained to the owner, FPGA note written, not designed.
- **Open, not D4:** copy the new build to the Pi's card and try D2/D3, the manual link and the D2 text speed test there;
  `tools/pi-kiosk-setup.sh` (not written); repeat the power cut with read-only on; remove the temporary passwordless
  `sudo` from the Pi's card; Opus review of the finished step B code (ask first).
- **Test speed idea (not built):** `tests/run.mjs --jobs N` to run tests side by side (speed tests alone).

## Demo for D2 and D3 (2026-12-03)
- **Video from BASIC** (Demos tab) now also shows mode 5 text (300 numbers, `PRINT AT 44,40`), `PLOT`/`DRAW`/`CIRCLE`
  on 512 x 384 with `POINT`, and mode 3 colour text with a circle (tall, as 512 x 192 pixels are). Checked by eye in
  headless Chrome; `commands-more`, `page`, `ui-behaviour` pass. Not tried on a Pi 400.

## D3 built: graphics in modes 3-6 (2026-12-03, gate G3)
- **What works:** `PLOT`, `DRAW`, `CIRCLE`, `POINT`, `ATTR`, `SCREEN$` on the whole picture in modes 3-6. x 0-511; y 0-175 in
  modes 3 and 4, 0-367 in modes 5 and 6; outside is report B. `*box` and `*copy` take 16-bit numbers. Modes 0-2 are unchanged
  (`rom-compare-video`: same as stock; `programs`: same).
- **Off the edge, as stock:** a `DRAW` that leaves the picture draws the part on it and reports B. Left and right, `COORDS` stays at the
  last point drawn. Top and bottom, it is at the first point outside: y = 176 (modes 3, 4) or 368 (5, 6) above, 511 below (9 bits,
  wrapping at 512). Tested at all four edges, straight and slanting, against stock in mode 0, and a `DRAW` after it.
- **How:** 13 three-byte patches in chunk 1 call stubs; the 64-column screen banks do the work (`rom-video/graphics.asm`). Chip: `$5D`
  holds bit 8 of x and y; command 7 got an area (parameters 12-13) and "stock's rule" (parameter 14 bit 0); points and lines keep the
  cell's flag for `BRIGHT 8`/`FLASH 8`. `*box`/`*copy` 16-bit are in bank F0, called from F2 (F2 had 98 bytes left).
- **Speed (frames counted by the program, `tests/scld2-draw64-speed.mjs`):** 60 `DRAW`s: mode 0 164, mode 2 192 (as before D3),
  mode 5 62. 30 `CIRCLE`s: mode 0 1287, mode 2 1304 (1301 before), mode 5 1252. The bench is unchanged. **Not tried on a Pi 400.**
- **Limits:** machine code through the Extension ROM's `PLOTBC`/`DRAWLN` entries stays 8-bit; `POKE`ing `COORDS` leaves `$5D` as it was;
  `PLOT`/`POINT` ignore the sign, as stock does; `ATTR` keeps the low 3 bits of ink and paper; `ATTR`/`SCREEN$` take cells 0-63 by 0-23/0-47.
- **FPGA note:** the line engine stops on the clip test and holds a flag and two 16-bit positions; one area register; the ROM side is
  13 patches and about 810 bytes of each 64-column bank. Not designed or measured.
- **Tests:** `tests/scld2-draw64.mjs` (73 checks, about 75 s) and the speed test. The owner's typed test is first in it.

## D2 built: text in 64 columns and 48 rows (2026-12-03, gate G2)
- **What works:** `*mode 3`-`6` from BASIC. `PRINT`, `LIST`, `INPUT`, the editor, reports, "scroll?", `LPRINT`, tape
  messages and `CLS` in 64x24 (modes 3, 4) and 64x48 (modes 5, 6). `*mode` takes 0-6; `*save`/`*load` screen are still
  refused in modes 3-6 (`PICTUREMODES`, until D4). Mode 0 is still stock byte for byte (`rom-compare-video`: same).
- **How:** three screen-bank images from one source, with one jump table at `$2000+3n`; the mode picks the image. The
  64-column text is chip messages. Every size constant is in `rom-video/geometry.mjs`; four patches outside S0.
- **Speed:** 300 lines of 30 letters in BASIC, frames counted by the program: mode 0 1487, mode 2 1531, mode 3 592,
  mode 5 694. The 64-column modes are faster, not slower: the chip scrolls in one message. Test:
  `tests/scld2-text64-speed.mjs`. **Not tried on a Pi 400.**
- **Limits:** ROM routines that return a screen address give a cell index in modes
  3-6; the lower screen does not climb with a scroll (stock's does); `COPY`
  prints stock memory only; `PLOT`/`DRAW` in modes 3-6 are D3. Built for the simulator only; **not tried on a Pi 400.**
- **FPGA note:** a 2-bit image select from the mode in front of the ROM address lines, and no new chip registers.
  Not designed or measured. The image select needs three 8K images, so 24K instead of 8K of ROM for the bank.
- **Tests:** `tests/scld2-text64.mjs` (about 1 min, all modes; it read the 640 x 480 picture once per pixel and took
  25 min, fixed), the speed test above.
- **Opus review of D2 done** (owner's yes): `STEP_D2_CODE_REVIEW.md`. Fixed: a program that grew the lower screen past
  24 lines in mode 5/6, then `*mode`, hung the machine (`*mode` now sets `DF_SZ` to 2); auto-list was drawn in the
  border's colours (the lower-screen clear no longer touches the temporary colours). Both have tests, which fail on the
  old ROMs. Docs corrected.
- **DECIDED (owner, 2026-12-03: "take your recommendations"):** (1) **DONE (2026-12-03):** `BRIGHT 8`/`FLASH 8` in 64 columns get fixed
  **before D3**: a 2-bit "keep the cell's own flag" choice in parameter 28, with a test and an FPGA note (built: bits 4 and 5 of parameter 28; tests in `scld2-text64` and `scld2-modes`; FPGA: a 2-bit mux on the flag source, no new memory, timing not measured, not designed; not tried on a Pi 400). (2) The lower screen **stays at the bottom** when the upper screen scrolls in modes 3-6 (no old program
  depends on modes 3-6; mode 0 is still stock).
- **Keyword manual:** `manual/index.html`, linked from the lab's Machine tab ("Keyword manual", opens in its own tab;
  "Back to the lab" closes it). Every example was typed in the simulator. Not tried on the Pi kiosk.

## Simulator is public on GitHub Pages (2026-12-02)
- **Live:** https://nchiker.github.io/2068-Hardware-IDE/ , served from branch `basic-video`, root. The repo was made public
  by the owner (stock Timex ROMs included: owner's choice, Timex permission still unconfirmed, see `roms/README.md`).
  Each push to `basic-video` redeploys in a minute or two. `.nojekyll` is in the root.
- **Checked:** the page boots to the copyright screen in headless Chrome (9.7x real time); the only console error is the
  expected 404 for `pi/info` (no bridge on a static host, so the pretend Pi). **Not tried:** typing or demos on the live
  site, a Pi 400 on it.

## First run on a Pi 400 (2026-12-02): D1's speed test passed
- **Tried on a Pi 400** (`aarch64`, Raspberry Pi OS 64-bit, Chromium, 4 threads, started from a USB drive). Full numbers:
  `measurements/pi400-speed-2026-12-02.txt`. Times real speed (1.0x = real time), with video delays: BASIC prompt 6.9x,
  screen written flat out 4.7x, at 2x / 4x / 8x processor speed 2.5x / 1.5x / **0.8x**.
- **SCLD 2 mode 6:** a whole-machine frame 4.8 ms (budget 16.6 ms), a full scroll 0.4 ms (1.7 ms with a window open),
  a 640 x 480 picture copy 2.7 ms. D1 fits a Pi 400 with about 3x to spare.
- **Top speed:** 8x does not run in real time on a Pi 400 (0.8x); 4x does. This is the "top speeds are optional" rule.
- **Not measured:** the Node timings (`node tests/bench.mjs --scld2`; Node not installed on the Pi), the GPIO pins,
  sound, joystick, storage. Those stay "not tried on a Pi 400".
- **D2 may start when the owner says so.** The speed-test condition is met.
- **How the results came back:** `tools/receive.py` on the computer serves a paste page on the local network; the Pi's
  browser opens it and sends the text to `inbox/` (not committed). It stops by itself after 30 minutes.

## Owner's answers (2026-12-01, after the interface build)
- **Pushed** `basic-video` (D1, its review fixes, the new interface, the reviews).
- **Accepted:** the picture's slight softness at in-between window sizes (sharp up to a whole multiple, then smoothed).
- **DRAW off the screen: match stock** (decision recorded in `STEP_D_RUNBOOK.md`, D3). `$5D` at the top and bottom is
  still for D3 to settle and test.
- **Interface build report saved:** `LAB_UI_BUILD_REPORT.md`. The `demos/basic-move` button is added (seventh demo).
- All 29 test sets passed in a forced full run at `4114c23` (low-cost agent). Pi 400 speed test: the owner has the Pi
  from 2026-12-02; **D2 waits for it.**

## Pi 400 sound thumps found and fixed (2026-12-02)
- **What the owner heard:** muffled thumps in groups at the BASIC prompt on the Pi 400 (silent at the copyright screen).
- **Cause (measured on the Pi, read from the page through Chromium's debug port):** the Pi's HDMI audio is rendered in
  bursts of 2,048 samples (42.7 ms); the lab kept a 2-frame margin (1,596 samples). The queue ran dry and overfilled:
  58 ms of audio thrown away every second, the machine at 63 frames a second. At the copyright screen the same loss
  happened but it was silence. Not a stuck key, not HDMI start/stop, not CPU load; a fast computer's Chrome had zero loss.
- **Fix:** `app/sound-margin.js` sets the margin from the device's burst (burst in frames + 2, at most 8; the stock 2
  where bursts are no bigger than a frame) and sends it to the sound code, which is **not changed** (TSRun's file stays
  as copied). Pi 400: 5 frames, cap 9. `tests/sound-margin.mjs` 10 checks; page, lab, keyboard, ui-behaviour and ui-layout
  still pass. **Measured on the Pi after a clean reload: 0 ms thrown away, 0 ms silence over 60 s, 60.1 frames a
  second; the owner heard it go quiet and stay quiet while typing and playing beeps.** About 50 ms more delay from
  key to click on the Pi (the margin).
- **Found on the way:** 3 frames gave silence gaps (pops); 5 was clean. `lab.sound` on the debug object now shows
  `cut`/`gap` in ms (`globalThis.lab.sound`). Not tried on any other small computer.
- **The Pi is set up as the kiosk now:** Pi OS Lite (Debian 13), `labwc` + Chromium `--kiosk` on `?appliance`, lab
  server on boot, Super+T opens a terminal, pointer hidden (`app.css`).
- **Quiet boot and read-only system done on the Pi (2026-12-02, owner watched: no text, no flash of the lab, then the
  copyright screen).** Changes on the Pi, all still to go into `tools/pi-kiosk-setup.sh` (not written):
  - `cmdline.txt`: `console=tty1` -> `console=tty3`, plus `quiet loglevel=3 logo.nologo vt.global_cursor_default=0
    systemd.show_status=false consoleblank=0`; `config.txt`: `disable_splash=1` (backups `*.bak` on the card).
  - The kiosk starts from `/etc/systemd/system/ts2068-kiosk.service` (runs `labwc` as the user, `PAMName=login` on
    tty1; `getty@tty1` disabled), not from an auto-login: that hides the "(automatic login)" line. `~/.hushlogin`.
  - `~/.config/labwc/rc.xml` (Super+T = `foot`), `~/.config/labwc/autostart` (server and `chromium --kiosk
    ?appliance`, **from `/boot/firmware/2068-Hardware-IDE`, the FAT partition**). `index.html` applies `?appliance`
    at once (`1da5f0f`).
  - **Read-only system:** `sudo raspi-config nonint enable_overlayfs` (installs `overlayroot`, puts `overlayroot=tmpfs`
    first in `cmdline.txt`). Checked: a file written after it is gone after a reboot. **To undo:** remove that word
    from the card's `cmdline.txt` (or `sudo raspi-config nonint disable_overlayfs`) and reboot.
  - **Consequences:** the lab's saved choices (machine, ROM, settings; Chromium's profile) are forgotten at every
    power-off. **To update the machine, replace the folder `2068-Hardware-IDE` on the card's FAT partition** (any
    computer, or `sudo` on the Pi); the home-folder copy is no longer used.
  - **Boot logo (owner, 2026-12-02: "that worked", "looks good"):** Plymouth with the theme `ts2068`
    (`pi/plymouth/ts2068/`; installed in `/usr/share/plymouth/themes/` and in the boot image, `splash` on the boot line),
    then `swaybg` shows the same picture as the screen background until Chromium paints (the black gap went from
    about 3 s to much shorter). The picture, made by `python3 tools/make-boot-logo.py` (striped Fira Sans since 2026-12-07; before, the 2068's own letters):
    "TS2068", "HARDWARE LAB", three bars (bright red, yellow, green: **my choice, the owner asked for "the three colour
    bars" and gave no colours; change the three values in the tool**). **A new logo needs the read-only mode off**
    (`disable_overlayfs`, reboot, copy the theme, `update-initramfs -u -k all`, `enable_overlayfs`, reboot).
  - **Pointer:** a transparent cursor theme (`tools/make-blank-cursor.mjs` -> `pi/cursors/blank/`), set in
    `pi/labwc/environment`; the owner sees no pointer. The kiosk reads its settings from the card:
    `labwc -C /boot/firmware/2068-Hardware-IDE/pi/labwc` (so they change by copying the folder, with the system read-only).
  - **Power cut (owner):** cut and restored while running (before the logo work): came up fine. **To repeat now that
    read-only is back on after the logo change.**
  - Spare files on the card: `cmdline.txt.bak`, `cmdline.txt.bak2`, `config.txt.bak`. **Not yet tried:** the
    temporary passwordless `sudo` (`/etc/sudoers.d/ts2068-setup`) is still on this Pi's card, and under the overlay it can only be
    removed after `disable_overlayfs`; a fresh card made by the script will not have it.

## HANDOFF: start D2 (2026-12-02; done, superseded by the D4 handoff above)
- **Where it stands:** D1 (chip and memory, modes 3-6) is built, tested, reviewed and **pushed** on `basic-video`
  (`e470f00`). Its Pi 400 speed test passed (section above). The owner has said D2 may start; **start it when the owner
  says "go"** (the plan's rule), after the points below.
- **Do first:** read `STEP_D_RUNBOOK.md` ("Read first", "The owner's decisions for D", then **D2**), then
  `STEP_D_REVIEW.md` finding 2 and `STEP_D1_CODE_REVIEW.md` findings 1-5. Those findings were answered and fixed on
  2026-12-01 (see "Owner's answers" above); nothing waits for the owner.
- **D2 in one line:** `*mode 3-6` from BASIC; `PRINT`, `LIST`, `INPUT`, the editor, reports and "scroll?" in 64x24 and
  64x48; three screen-bank images from the same source; `*mode` gets its own limit (7) while `*save`/`*load` screen stay
  at mode 3 until D4 (`PICTUREMODES`). **Do not just set `MODES equ 7`.**
- **How to work:** the builder is a Sonnet agent (or the main session) doing one part at a time and stopping at gate G2;
  routine full test runs go to a low-cost agent, foreground; the first test is the owner's typed keystrokes
  (`*mode 5`, `PRINT AT 40,60;"X"`, `LIST`, `INPUT a$`...). An Opus review of D2's code is recommended at G2: **ask the
  owner first.**
- **Pi 400 numbers to design against** (`measurements/pi400-speed-2026-12-02.txt`): whole-machine frame in mode 6
  4.8 ms of 16.6 ms; 4.7x real time at stock speed; 0.8x at 8x processor speed. D2's text speed test should be run on
  the Pi too, using the receive path below.
- **Getting results back from the Pi (works today):** on the computer, `python3 tools/receive.py` (30 minutes, one
  folder `inbox/`, not committed); on the Pi's browser open `http://<computer IP>:8099/`, paste, **Send**. The IP was
  a home-network address (it changes). Or save a file and carry the USB drive back.
- **The Pi 400 and its USB drive:** the drive holds Raspberry Pi OS 64-bit and the project in
  `/boot/firmware/2068-Hardware-IDE` (6.5 MB: no `.git`, `out`, `spike`, `test-data`, photos). It is a copy: **a code
  change needs re-copying to the drive** (`rsync -rt --no-perms` with the same excludes; the card's `bootfs` is FAT).
- **Pi 400 = kiosk prototype (owner, 2026-12-02):** boots straight into the emulator full screen, no desktop; end user: pick "TS2068 Lab" in Imager, write, power on (design: Pi OS Lite + labwc + Chromium, Super+T = escape terminal, read-only system, build on the FAT partition). Plan for review, not built: `PI_QUICKSTART_PLAN.md`
  (kiosk setup script, how builds get downloaded into the Pi, results back, a ready-made image; five questions).
- **Open items carried over:** Opus review of the finished step B code (ask first); `~/z80-skills` 0.9.7 merge not
  pushed; whether to send `REPORT_FOR_DAVID.md`; command names; joystick fire off Space; Node timings and the GPIO,
  sound, joystick and storage features are still **not tried on a Pi 400**.

## New lab interface built (2026-12-01)
- **Built on `basic-video`, not pushed:** the approved layout of `LAB_UI_REVIEW.md`. One tabbed panel on the left
  (Machine, Demos, Look with Memory/Video/Pi, Compare), grouped buttons, one status line. The panel goes below the
  picture, behind **Lab**, at 600 pixels wide or less. The old Preset menu is gone (the data stays for Compare).
- **Behaviour fixed:** "Loaded" and "Nothing has started" are said; a restart is always said and asked first if you
  typed; Stock machine; picture tapes load with `*load "" screen`; Reset rewinds the tape; Paused shows over the
  picture; F9 / Esc move between the 2068 and the controls; the palette works by keyboard; startup failures name the file.
- **Tests:** new `ui-layout` and `ui-behaviour`; `page` and `lab` updated. `--all` was not run (another agent does it).
- **Not tried on a Pi 400.** The picture is smoothed when its box is not a whole multiple of 320 across: the owner
  should look at it at 1024x600 and 1366x768.

## D1 review fixes (2026-12-01)
- **Done and committed on `basic-video`, not pushed:** findings 2-7 of `STEP_D1_CODE_REVIEW.md`. **Nothing for D2, D3
  or D4 is built.** `*mode 3-6` is still refused. Not tried on a Pi 400.
- **2:** the chip now keeps the permanent `BRIGHT`/`FLASH` itself (parameter 31, from every `$4D` write). `$4F` 7 and 8
  save and restore the clearing colours. Colour statements reach the chip at once. A `POKE` to `ATTR_P` waits for the
  next `PRINT`, `LIST`, `CLS` or `PLOT`. Notes for D2 and D3: `SCLD2_REGISTERS.md`, "Built differently, step D1".
- **3:** in mode 0, windows take colours 0-15 again.
- **4:** redrawing the watched stock view is still free in the simulator. The docs now say so. New speed row
  (simulator only).
- **5:** entering mode 5 or 6 no longer shows see-through or old rows.
- **6:** written into the runbook's D3 section. **For the owner:** at the top and bottom edges, stock leaves `COORDS`
  at the first point off the screen, not the last point drawn. Choose before D3.
- **7:** new test `scld2-old` (needs git history). It found a D1 fault: a letter in mode 1 could get `BRIGHT` twice
  (only after machine code set a colour above 15). Fixed. The block-copy test now has its own reference.
- **Tests:** the single tests were run, not `--all`; another agent does that next. The bench shows no slowdown.


## Gate G1: owner's answers (2026-12-01)
- Full suite (low-cost agent, `--all`): 0 failures; 11 sets run, 16 skipped on the builder's earlier passes.
  The main session ran `tests/scld2-modes.mjs` directly: 91 checks, 0 failed.
- **Accepted:** the 640 x 480 frame only in modes 5 and 6.
- **Opus review of D1's code done:** `STEP_D1_CODE_REVIEW.md`. Chip sound; modes 1-2 as before. Runbook corrected
  (finding 1). Findings 2-5 were answered and fixed on 2026-12-01.
- **Pi 400:** the owner will have one on 2026-12-02; D1's speed test runs on it before D2. **D2 has not started.**
- D1 is not pushed.
- **Lab interface:** reviewed, and a new layout approved: `LAB_UI_REVIEW.md`, `lab-ui-mockup.html`. Not built yet.

## Step D1 built (2026-12-01): the chip and memory. Stopped at gate G1
- **Built and committed on `basic-video`, not pushed:** modes 3-6 in the chip and the lab, 512K with `$48`/`$49`,
  commands 7 and 8, `BRIGHT` in command 10, BASIC's clearing colours, `$5D`, block copies. **From machine code only:
  `*mode 3-6` is still refused.** Details, speed, FPGA note, limits: `MACHINE_PLAN.md` 4.4 D; registers:
  `SCLD2_REGISTERS.md`, "Built differently, step D1". `tests/scld2-modes.mjs` 91 checks. Demo
  `demos/scld2-modes.tap` (Video tab, choose 512 across, **Demo**, SPACE for the next mode).
- **The frame is 640 x 480 only in modes 5 and 6** (640 x 240 otherwise): 480 rows always slowed the video-on bench.
- **Run one at a time by the builder, all passing:** `scld2-modes`, `scld2-watch`, `scld2-tell`, `scld2-colours`,
  `scld2-box`, `scld2-tape`, `windows`, `added`, `machine`, `machine-vs-tsrun`, `lab`, `page`, `video-rom`, `doors`,
  `channels`, `commands`, `commands-more`. **The full suite (`node tests/run.mjs --all`) was not run.**
- **Next (gate G1):** full suite by a low-cost agent; the main session checks; ask the owner about an Opus review of
  D1's code, and to run the speed test on a Pi 400 (decision 8). **D2 does not start until the owner says so.**
- **Speed test on a Pi 400 (not tried):** copy this project to the Pi, then in it `python3 tools/pi-bridge.py --open`,
  open `http://127.0.0.1:8068/app/speed.html`, **Measure**, **Copy results**. With Node on the Pi, also
  `node tests/bench.mjs --scld2`.

## Handoff before D1 (2026-12-01, end of session)
- **Where it stands:** roadmap steps 1, 2, 3a, 4a, 3b and **all of step C (C1, C2, C3)** are built, tested (all 26
  test sets passed at the last full run) and pushed on branch `basic-video`. This handoff and `STEP_D_REVIEW.md` are
  pushed (owner's yes, 2026-12-01).
- **Step C, built 2026-12-01** (details, limits, FPGA notes: `MACHINE_PLAN.md` 4.4 C):
  - **C1:** `INK`/`PAPER` 0-15 (mode 1) or 0-255 (mode 2); letters, clears, `PLOT`, `DRAW`, `CIRCLE` with no colour
    clash, pixel for pixel as stock. `scld2-colours` 19. Speed: `DRAW` 19% slower than mode 0, `CIRCLE` 1%, coloured
    `PRINT` 2% (`tests/scld2-colours-speed.mjs`). Demo line 58.
  - **C2:** `*box`, `*copy` (also written to stock memory, so `POINT` sees them); the chip's questions `$80-$82`.
    `scld2-box` 16. `*box` of the whole screen 0.22 s, `*copy` 0.12 s (whole bytes) to 1.6 s (pixel by pixel). Demo
    line 59.
  - **C3:** `*save "name" screen` / `*load "name" screen` on tape (owner's words, plain bytes). `scld2-tape` 18. Tape
    time: mode 1 203 s, mode 2 332 s. Demo tape `demos/scld2-picture.tap`. One 8K bank of system RAM is now fitted
    with the command banks; chip record registers `$5B`/`$5C`.
- **Port check done on both real 2068s (2026-12-01):** ports `$27`/`$2F` stand; spare `$6F`. One machine pulls data
  bit 7 low on reads of ports with address bit 3 = 0 (that machine's own). `ACCURACY.md`, `measurements/`.
- **The 8 step D decisions are taken** (owner, 2026-12-01: "take your recommendations"; just below).
- **Next: follow `STEP_D_RUNBOOK.md`** (written so a Sonnet agent can do the work, stopping at its gates for the main
  session and Opus reviews). In short:
  1. (Done: answers recorded here, in `MACHINE_PLAN.md` 4.4 D and 2.7, and `SCLD2_REGISTERS.md` command 7.)
  2. Build **D1** (the chip and memory only; tested from machine code): modes 3-6 in the chip, 512K with `$48`/`$49`
     and the mapper following `$48`, records and the covered map sized to the mode, block copies (not per pixel),
     the two-line display (`core/raster.js`), window 0 = the whole screen in modes 3-6, commands 7 (stock `DRAWLN`'s
     pixels, tested against a JavaScript copy for every 8-bit line) and 8, command 10 applying `BRIGHT`, clears in the
     permanent colours. `*mode 3-6` stays refused from BASIC until D2.
  3. Fix on the way (review finding 3): the "16 or 256 colours" test in `tell.asm` `tv_col` and `bank-f2.asm`
     `colourok` reads "mode 2 or above"; `$4B`/`$4C`/fill must act only in modes 1 and 2.
  4. D1's speed test: a mode 6 frame and a mode 6 scroll, timed in Node and the browser, ready for a Pi 400.
  5. Full test run by a low-cost agent (foreground, no file changes); commit; push only with the owner's yes.
- **Other open items:** an Opus review of the finished step B code is still due (ask first); `~/z80-skills` 0.9.7 merge
  not pushed; whether to send `REPORT_FOR_DAVID.md`; command names; joystick fire off Space. No Pi 400 yet.
- **Speed notes from this session (owner asked why modes 1-2 are slower):** the cost is the Z80 telling the chip
  (`IN`/`OUT` through the register port). Agreed plan: leave it; one small fix (remember the mode in the screen bank
  instead of reading it) when convenient; window letters to be made cheaper when windows are next changed (D4); a
  message port of its own (`$6F`) only after the owner's yes.
- **To see it in the lab:** ROM "Classic + * commands", Video "SCLD 2", then the BASIC video demo (lines 55-59). Or
  `*mode 2`, then `INK 200: PAPER 100: CLS: CIRCLE 128,88,60`. Or insert `demos/scld2-picture.tap`, `*load "" screen`.

## DECIDED: 8 decisions for step D (bigger screens), from its Opus review (owner, 2026-12-01: "take your recommendations")
The review (`STEP_D_REVIEW.md`): D can be built on what exists, but it is bigger than the plan says. The chip, the
lab's display and the memory window are all 256x192 today; text in 64 columns needs its own text path (letters told
to the chip in full, about stock speed), not 50 patches; coordinates above 255 touch 13 places in chunk 1. It found
one place the plan missed (`$0E72`, the scroll count) and a small bug (modes 3 and 5 would be taken as 256 colours).
Fixes I will make without asking: those two; block copies in the chip; `BRIGHT` in command 10.
**The owner took every recommendation below.** How D is built: `STEP_D_RUNBOOK.md`.
1. **Split D** into D1 chip and memory, D2 text, D3 graphics, D4 windows and pictures. *Recommended.*
2. **64-column text code:** one screen bank image per text size (32x24, 64x24, 64x48), picked by the hardware from
   the mode. *Recommended* (no mode checks inside the text code; 16K more ROM in an FPGA). Other: one bank that checks
   the mode at each place.
3. **The stock view in modes 3-6:** watched, doubled to fill the screen; `CLS` also clears stock memory; latest
   drawing wins, so old loading screens and `POKE`s still show. *Recommended.* Others: watch off unless a program asks;
   or a normal-size view at a chosen place (`*stockscreen`).
4. **Lines in modes 3-6:** the chip's line command, using stock `DRAW`'s own choice of pixels widened to 16 bits,
   tested against stock for every 8-bit line. *Recommended* (fast, pictures as stock). Other: the ROM draws a point
   at a time (about stock speed, no new chip logic).
5. **Where coordinates above 255 are kept:** one new chip register for the two high bits; stock's `COORDS` keeps the
   low bytes. *Recommended.* Other: the full position in 4 chip registers.
6. **`COPY` in modes 3-6** prints stock memory only (BASIC's text is not in it): keep the agreed plan and say so.
   *Recommended.* Other: a later `*copy` of the picture to the printer.
7. **`*save`/`*load` screen in modes 3-6:** in D4; tape times up to about 17.5 minutes for mode 6 (mode 3 about 4.5,
   modes 4/5 about 9). *Recommended.* Others: modes 1-2 only until storage; or pack the picture smaller.
8. **Pi 400:** D1 may start now; buy the Pi and run D1's speed test on it before D2. *Recommended.* Other: wait for the
   Pi before any of D (the plan's wording).

## DECIDED: 7 decisions for step C (colours and drawing), from its Opus review (owner, 2026-12-01: "take all")
The review (`STEP_C_REVIEW.md`): step C can be built on what exists, but the plan has **no way for a colour above 7
to reach the chip** (letters take their colours from the stock colour byte, which holds 0-7), names some wrong places
to change, and two of its choices are more work and less compatible than simpler ones. It also found that `PLOT`
still clashes in mode 2 (letters do not). Fixes I will make without asking: the chip keeps the current colours in the
ROM's register set and the screen bank tells it wherever stock changes them; clears are told; a changed copy of
stock's colour code goes into the screen bank (the ranges become the mode's: 0-15 or 0-255); the window driver's
colours follow the mode.
**The owner took every recommendation below:**
1. **Where `POINT`, `SCREEN$` and `ATTR` get their answers in modes 1 and 2:** from **stock memory, as stock does**
   (the review: asking the chip gives different answers, e.g. `INK 2` on `PAPER 2`); the chip answers in modes 3-6
   (step D), and its questions are built for machine code. *This changes plan 2.4, which said the chip answers.*
2. **`*box` and `*copy` in modes 1 and 2** are also written to stock memory, so `POINT` and `SCREEN$` see them.
3. **Drawing:** stock's own `PLOT`/`DRAW`/`CIRCLE` code, with one "pixel coming" message before each pixel (as the
   letters), so pictures match stock pixel for pixel; the chip's line command waits for step D.
4. **A pixel cleared by `PLOT INVERSE 1` or `OVER 1`** takes the paper of its cell.
5. **Colour statements after `PRINT #4;...;`** (`INK 2` alone, as a statement) go to the main screen, not the window
   (today they follow the last stream used; in modes 1 and 2 only).
6. **`*box x,y,w,h` / `*copy x,y,w,h,tx,ty`:** bottom-left like `PLOT`; clipped at the screen's edges (no error); in
   the current `INK`, `OVER` and `INVERSE` ignored; in mode 0: "J Invalid I/O device".
7. **Split step C** into C1 (colours and drawing), C2 (`*box`, `*copy`, the chip's questions), C3 (new-picture
   loading screens on tape, with a register to save the cell records; their word names decided with storage's).

## DECIDED: 9 decisions from the Opus review of channels and windows (owner, 2026-12-01: "take your recommendations")
The review (`CHANNELS_REVIEW.md`) found the plan buildable, with fixes the main session will make without asking:
channel doors move to `$3D03`/`$3D06` (`$3D01-$3D02` are inside bank 0's jump), the driver's bank gets a font copy,
the register rule is corrected, records of 6 bytes say which window a stream is, a `CLOSE` door at `$13CD` (also
fixes `ROM_BUGS.md` 33), the driver makes stock's range checks and reports itself, chip window commands are added.
**The owner took every recommendation below:**
1. **Windows over the main screen in modes 1 and 2** (both are 256x192, so every window lies on the stock view;
   `RUN`, `CLEAR`, reports and scrolling would wipe or move windows): **clip the stock view around open windows**
   (a few rectangle comparisons in an FPGA). Others: accept the damage; or move windows after step D.
2. **`OPEN #` door** waits for storage (windows do not need it): **yes**.
3. **`INK`/`PAPER` 8 and 9, `FLASH 8` in a window:** follow the main screen of the same mode: **report K now,
   plain colours after step C**.
4. **A new line at the bottom of a full window:** **wait for the next letter, as the QL** (no empty last row).
5. **`*window #n` on a stream already a window: redefine it; on a stream open to K, S or P: report J.**
6. **`INPUT #n` / `INKEY$ #n` on a window:** **report J until window input is built**, as stock S and P do.
7. **`RUN`, `CLEAR`, `LOAD`:** **keep windows open**, as the QL (with 1, they are not wiped). `NEW`, `*mode` close them.
8. **A program that pages slot 1 away and prints to a window crashes:** **accept as a stated limit** (like the
   screen bank's).
9. **The error door also puts back the command bank and `$27`:** **yes** (cheap insurance).

## B2 (windows) in the QL's style - DECIDED by the owner (2026-11-30): "take the QL style, move channels before B2"
Research (Sonnet, from the QL User Guide; scratch notes, not in git): on the QL every window is a **channel**:
`OPEN #4,scr_200x100a50x50` or `WINDOW #4,w,h,x,y`; every screen command takes `#n` (`PRINT #4`, `CLS #4,part`,
`INK #4`, `PAPER #4`, `AT #4`, `SCROLL #4`, `PAN #4`, `BORDER #4`, `CSIZE #4`); graphics are per window and clipped;
a full window scrolls silently; overlapping windows save nothing underneath; `NEW` closes all but `#0-#2`.
Not confirmed there: which default channel `LIST` and `INPUT` use, and what `CLOSE` leaves on screen.

**Proposal (recommended over the plan's `*window n`, which switched all output at once):**
1. **A window is a stream.** `*window #4,left,top,width,height` (character cells) opens stream 4 on a chip window.
   Streams 0-3 stay stock (keyboard and lower lines, screen, printer); windows use streams 4-15, up to 6 at once
   (the chip's windows 2-7).
2. **Printing needs no new words:** stock `PRINT #4;` already carries `INK`, `PAPER`, `AT`, `TAB`, `OVER`,
   `INVERSE` inside it. Unlike the main screen, **a window keeps its colours** until changed (as the QL does).
3. **Window commands:** `*cls #4[,part]` (QL's parts: 0 all, 1 above the cursor line, 2 below it, 3 the cursor line,
   4 right of the cursor), `*scroll #4,lines`, `*pan #4,columns`. Stock `CLS` clears only the main screen.
   `INPUT #4` from a window, borders and drawing in a window come later (step C and channels).
4. A full window **scrolls silently**; overlapping windows save nothing; `CLOSE #4` frees the window and leaves its
   pixels; `NEW` and `*mode` close every window.
5. **Order change:** a window stream needs the channel door (roadmap 4a). So **4a (channels) moves before B2**,
   built small (`OPEN`/`CLOSE` doors, channel doors at `$3D01`/`$3D02`, a driver table); storage and network then
   reuse it.
**Not checked:** whether stock `PRINT #4` passes every colour code through to a channel driver unchanged (to test
first in 4a). Next after 3a: one Opus review of channels and QL-style B2 together (standing rule), then build.

## Roadmap (kept up to date; the plan: `MACHINE_PLAN.md`, section 7)
Done means built and tested in the simulator, not on a Pi 400 (see its row) or an FPGA. Pushed means on `basic-video`.
Step letters in the State column are the plan files' (`STEP_*_PLAN.md`).

| # | Step | State |
|---|---|---|
| - | Stock machine, lab app, ROM tests, `*` commands, added memory, SCLD 2 step A | done |
| - | Whole-machine plan | agreed 2026-11-30 |
| 1 | Shared fixes: door part, bank numbers, register map, `NEW` resets every part | done, pushed |
| 2 | Video ROM and screen bank, drawing exactly as stock | done, pushed |
| 3a | SCLD 2 B: `*mode` turns the video ROM on; letters (one message each), clear, scroll, cursor; the owner's `O`/`/` test | done, pushed |
| 4a | Channels (`CLOSE`, channel doors, records, a test channel), before windows | done, pushed |
| 3b | B2: windows as streams in the QL's style (`*window #n`, `*cls #n`, `*scroll #n,rows`, `*pan #n,columns`) | done, pushed |
| 3c | Colours 0-255, `PLOT`/`DRAW`/`CIRCLE` through the chip, `POINT`/`ATTR`/`SCREEN$`, `*palette`, `*box`, `*copy`, new-picture loading screens | step C done, pushed |
| 3d | Modes 3-6, 64 columns, 48 rows, 512K video memory | step D (D1-D4) done, pushed |
| 3e | Two pictures, view offset, sprites | step F done, pushed |
| 4b0 | DMA: a shared block-copy part (memory, banks, video memory, devices) | **built (step M, `DMA.md`)**; devices (storage, sound, network) still to come |
| 4b | Storage, file level: `c:` and `m:`, `SAVE`/`LOAD`, `CAT`, `ERASE`, `MOVE`, `OPEN #`, pictures | step E done, pushed |
| 4c | Network (`w:` reads the web, `n:` links machines) | step N done, pushed |
| - | Faster `*` statements | step G done, pushed |
| - | Demo remake; FPGA follow-ups (RAM slot counter, engine time) | done, pushed |
| 5 | Speed (`*speed`) | step H done, pushed |
| 5 | Second sound chip (`*sound`) | step I done, pushed |
| 5 | Keyboard registers | not started |
| - | Function words (`@name()`) | step J done, pushed |
| - | Demos use the functions | step K done, pushed |
| 6 | Version 3 ROM, Timex banks | when the owner asks |
| - | Pi 400: buy one, measure, try every feature | speed test run 2026-12-02 (passed); other features not tried |
| - | FPGA: choose a board, design | study written (`FPGA_ARCHITECTURE.md`); a Tang Nano 20K is on order, nothing synthesised |

Each step ships with its tests, a demo, a speed test and an FPGA note; Opus reviews before B2, C, D, E, DMA, sound,
storage and network.

## RULE FOR EVERY SESSION: use low-cost agents for routine tasks (owner)
**Do not run routine work in the main session. Hand it to a low-cost agent** (name `haiku` or `sonnet` in the call;
nothing above Sonnet, and no fork, without asking the owner).
- **Routine:** full test runs, the ROM comparison, the program set, speed runs, searching and surveying the code,
  web research, reading long documents, and drafting routine notes.
- **Main session keeps:** design, code changes, debugging, talking with the owner, and checking what agents report.
  A quick single test of a change just made, while debugging it, is fine.
- Make tests automatic, so an agent only reads a log. Say in the brief: run in the **foreground**, one at a time,
  change no project files. (Two agents stalled on background runs; one left monitors running.)
- Run speed tests with nothing else running, and do not change files while an agent is testing them.

This was missed for much of the 2026-11-30 session, until the owner asked.

## RULE: Opus reviews (owner, 2026-11-30)
- **Before each new section Opus has not reviewed,** have an Opus agent review it (read-only), then take its
  decisions to the owner. This is the owner's standing yes for those reviews; other Opus use needs asking, apart
  from step B's own work. Reviewed so far: **step B, the shared base, FPGA / Pi 400 feasibility.** B2, C, D, E,
  sound, storage and networking each need one before they start.
- **Work already done: the main session decides when a review is due, says so and asks before running it.** Due when:
  new work builds on or rewrites it and it had no Opus review; a fault appears that its tests should have caught; a
  known gap in its tests falls on something new work relies on; or before it is published or an FPGA design rests on
  it.
- **Still due:** one review of the finished step B code and what it rests on (step A's chip code, the base fixes,
  whether the comparison suite and programs run the screen paths B changes), before B is called done. A movable ROM
  review is not due: the spike moved no code.

## RESUME HERE: build order step 1 of `docs/MACHINE_PLAN.md` (2026-11-30)
**The whole-machine plan is AGREED** (`MACHINE_PLAN.md`; owner: "agree all", section 10). Read it first; it holds
over older documents where they differ (its section 9). The Opus review of draft 1: `MACHINE_PLAN_REVIEW.md`.
- **Owner's direction (2026-11-30):** "We need a complete plan for every part and how those parts fit together"; "if a
  better way is found we should look at it" - judge it against the whole plan.
- **Models (owner):** main session on Opus for the plan and building; low-cost agents for routine tasks and research;
  ask the owner before a Fable agent.
- **Decided:** storage at file level; network allowed for fetching files only; `*mode`/`NEW` reset the screen
  variables; `SAVE SCREEN$` keeps stock meaning (tape loading screens), new-picture loading screens get `*` words;
  four limits accepted; word names later.
- **Done: build steps 1 and 2** (results: `MACHINE_PLAN.md` section 8). Step 1: one door part (`core/doors.js`),
  bank numbers (system RAM `$FF00-$FF0F`, corrected from the plan's `$01`), register map, one fitting function
  (`fitNewParts`). Step 2: `rom-video/build.mjs` (writes `out/rom-video/`, not in git) and `core/video-rom.js`;
  with it kept on in mode 0 the comparison suite is 1,140 same when the stubs' time is given back; text is about 2-3%
  slower with real timing. Tests: `doors` 14, `video-rom` 19, `rom-compare-video` (in `tests/run.mjs`).
- **Next: step B.** Opus reviewed its old design and the whole plan (which holds its new design), so no further review is planned before it. Build: `*mode` turns the video ROM on (`$45`
  bit 2), the bank tells the chip each letter (command 10), clear, scroll, cursor; then the owner's test.
- The old step B spike (`spike/scld2-b/`) no longer builds; throwaway. Step B's earlier notes below are history.

## Before: build SCLD 2 step B, `PRINT` first (2026-11-30; paused, see above)
Read this section, then `SCLD2_PLAN.md` (section 10 wins), `SCLD2_REGISTERS.md` ("Also agreed" first) and
`SCLD2_STEP_B_REVIEW.md` (build plan). Older sections below are history.

**Done:** ROM plan steps 1-5; SCLD 2 **step A** (commit `6674880`, tried by the owner, not pushed); Opus reviews of
the step B design, the shared base (`SHARED_BASE_REVIEW.md`) and feasibility (`FEASIBILITY_REVIEW.md`); spikes in
`spike/scld2-b/`; **shared base fixes** (command banks have their own switch `$32`, numbers from 0, up to 255; the
`NEW` reset is `core/startup-reset.js`; the bus takes several fetch watchers; way-out addresses pinned and checked;
comparisons fit the lab's hardware). The owner accepted all decisions put to them.
**GitHub:** private `nchiker/2068-Hardware-IDE`. **Ask before each push.**

**Tests on the base fixes:** `scld2-watch` 25, `commands` 77, `commands-more` 53, `added` 49, `page` 109, `lab` 32,
`machine` 26, `machine-vs-tsrun` 3, `basic` 30, `pi` 47, `media` 22, `keyboard` 23, `z80-own` 23,
`hardware-probes` 6, `programs` 26 of 26, `rom-compare` 1140 same, 0 different. Speed, stock machine, old and new in
turn three times: -5% to +3% (within the spread; a first version was 5-17% slower in single runs).
`node tests/run.mjs NAME...` skips what passed and is unchanged. Not tried on a Pi 400.

**Next: step B** (owner: use Opus for it; that covers step B only).
- **Break the study-test cycle (owner raised it):** no more reviews or spikes before building. The only one left for
  step B is the review of the finished code. Test whatever needs testing. Keep notes short. Ask the owner only what
  blocks the build or changes what they agreed.
- **First thing to hand the owner:** `PRINT` in mode 2 without colour clash:
  `*mode 2`, then `PRINT AT 5,5; INK 2;"O"; AT 5,5; OVER 1; INK 4;"/"` (O stays red, / green). Try these keys in the
  simulator first. Then editor, `LIST`, `INPUT`, reports, scroll, `CLS`, `NEW`.
- **Must be in step B:** the screen bank by hardware door with stock fallback; interrupts surviving waits; batched
  watch redraws (before B is done); `FLASH` by the display (`scld2-watch`'s FLASH check must then compare the shown
  frame); fewer messages per letter (the spike: 1.89 x stock's T-states a letter); `checkHome` on the second HOME;
  block copies, not per-pixel loops. The spike's `GOBANK` writes `$11`: use the new switch.

**Constraints:** stock ROM bytes and addresses unchanged; new modes must not set `VIDMOD` (`ROM_BUGS.md`,
"Collisions with planned work"). After a stock video mode change, `XFER_BYTES` resets the machine (end of
`ROM_BUGS.md`). A built device ships with an FPGA note, a demo and a speed test. After touching the bus or video,
run `tests/bench.mjs`. Before the owner tries it, run their exact keystrokes and check the result can be seen.

**Open, no hurry:** whether the command names are right; moving joystick fire off Space (offered); before storage:
file or block level; whether 2068 programs may reach the network; no Pi 400 yet. `~/z80-skills` has the 0.9.7
merge committed and **not pushed** to the owner's fork.

**Publishing:** Josef has given the go-ahead for the TSRun files; what is known about the ROMs is in
`roms/README.md`. A 2011 report of Timex permission to Andrew Owen: the statement itself was not found.

**Tests**, each `node tests/NAME.mjs`: `commands`, `commands-more`, `page`, `added`, `lab`, `machine`, `basic`, `pi`,
`media`, `keyboard`, `z80-own`, `machine-vs-tsrun`, `hardware-probes`; `bench` (also `--commands`);
`rom-compare` and `programs` with `--fit tests/commands-fit.mjs`. These runs are routine: see the rule above.

**Goal (owner, 2026-11-30):** "The goal isn't to add these changes to a real 2068 - the point of the simulator is
built something that could be build in FPGA." So new hardware is designed to be buildable in an FPGA machine. Older
notes about a real 2068 add-on or its connectors are not open problems. Real 2068s still serve to check how faithfully
the stock machine is simulated. No FPGA design, board choice or study of existing FPGA cores has been done.

**Pi 400 (owner, 2026-11-30):** its features become features of the new machine; the Pi 400 is the easy-to-obtain
physical form to try before an FPGA. See the top of `PI_HARDWARE.md`. No code changed. Design memory, storage and
network that way in step 3.
**Rule (owner):** every feature must work on a Pi 400; top speeds are optional there. Not tried on a Pi.

**Direction (owner, in order given; later ones win)**
- Features should be reachable from BASIC. Raspberry Pi 400 first; GPIO pins parked.
- Concern: fixing the stock ROM one thing at a time may leave later items with no way to be done. Plan first. The
  switch-back-to-stock-picture patch is **not** to be added.
- BASIC as close to stock as possible. Leap V2 is not the base; its routines may replace stock ones if BASIC responds
  the same way.
- Interface 1's way: commands with `*`; their code in banks outside normal memory, run there, then return to stock.
- "I believe with this approach we could provide a high level of software compatibility if planned correctly"; "a good
  number of programs is available in archive.org". (Earlier "old software need not run" is superseded.)
- Work rules: "continue to work until you need my assistance"; low-cost subagents do routine tasks, research, testing,
  and tests are automated so an agent reads only a log.

**Asked order, done:** tests, movable code, compare, ROM plan.
- **Tests:** `node tests/rom-compare.mjs --home N0.rom --ex N1.rom` (read exit code and `out/rom-compare.log`).
  1,093 cases and the boot screen; 97/97 words have a case. `--full-control` on stock: 9/9 controls, about 4 minutes.
  `ROM_TESTS_DESIGN.md` (design; the code is the truth where they differ).
- **Movable source:** `ROM_MOVABLE.md`; tool `tools/rom/`; disassembly and output in `out/rom-disasm/` (**not in git**;
  if lost: archive.org item `timex-sinclair-2068-rom-disassembly`, David Anderson). Unmoved = stock byte for byte.
- **Compare:** all six moved pairs exit 0. `BREG` was added to `exclude.mjs` (reviewed by the main session: it holds
  the high byte of a command's ROM address); `node tools/rom/residual.mjs` compares it directly and found only that
  pattern (48, 12, 12 times in three variants; 0 other differences in all six).
- **Plan:** `ROM_PLAN.md`, with `ROM_PLAN_FEATURES.md` and `ROM_PLAN_LEAP_ROUTINES.md` (subagent studies, mostly not
  re-checked).
- **`*` tested (main session):** 18 commands followed by `*` are refused at line entry through `RST 8`, direct and
  numbered; `REM *` is accepted. Accepting, storing and running such a line is **not shown**.

**Owner decided (2026-11-30):**
- High compatibility is the main goal; new forms use `*`; commit on `basic-video`, leave `main`.
- **Three versions** of the classic ROM: 1 stock unchanged; 2 the plan (compatible); 3 reworked, may change and
  move code, keeping 100% of BASIC programs as closely as possible.
- **Command form: `*name`.** (Owner leaned to "name *", said either was fine, asked which reads cleaner; Claude's
  pick, with reasons, is in `ROM_PLAN.md`.)
- **Bug fixes:** Version 1 none; Version 2 only freezes, resets and corruption, when a fix is unlikely to break
  working software; Version 3 most, unless BASIC programs rely on them. Changed arithmetic needs its own yes.
- **Version 3 "BASIC program":** keeps what BASIC programs normally use (list in `ROM_PLAN.md`), including common
  `PEEK` / `POKE` places; not promised: machine code, `USR` into the ROM, `PEEK` of ROM code, exact speed.

**Built after commit `54e4dc5`:**
- **Step 1 built:** `PROGRAM_SET.md`; `node tests/programs/fetch.mjs`, then
  `node tests/programs.mjs --home N0.rom --ex N1.rom` (log `out/programs.log`). 26 programs; files in `out/programs/`.
- **Step 2 shown in the simulator:** `INK * n`, stock ROM unchanged (`core/star-hook.js`, `rom-ext/star.asm`,
  `names-stock.inc`, `node tests/star.mjs` 39 checks). Comparison with it fitted: same, 1,093 cases, hardware
  triggered 506 times in 495 of them (counted once with a scratch script). Program set with it: same, but triggered
  only once. Not in the lab. Details and limits: `ROM_PLAN.md`.
- **Owner added:** study cleaner ways than Interface 1 (`STAR_OPTIONS.md`: suggests `*name`, `FN x()`, `OPEN #`);
  "SCLD2 to do more work for us" (plan: stock screen laid over the new picture, first thing to try for step 6);
  known bugs, fix where possible? (`ROM_BUGS.md`, 40 entries).
**Tests**, each `node tests/NAME.mjs`. Run after the `core/bus.js` change, no failures: `star` 39, `page` 104,
`machine` 26, `z80-own` 23, `extension` 42, `ext-move` 84, `lab` 32, `basic` 30, `media` 22, `keyboard` 23; `bench`
slowest tracked case 5.9x (earlier 5.8-6.3); program set 26/26 same, stock against stock and with the `*` hardware
fitted. Not rerun since that change: `added` 38, `pi` 47, `machine-vs-tsrun` 3, `hardware-probes` 6 (`q10probe`
part SKIPPED: no tape path), `z80-vectors`, `zex`. The moved-ROM pairs were last compared before it.

**Noticed, not checked by the main session, not fixed:** after a report the ROM leaves sound register 7 at `$FF`, and
our AY then makes `STICK` read 0 (`core/tsrun/ay.js`; real chip unknown); in the lab PC Backspace sends CS+0, which
types `DELETE` after a line number or `:`.

**Open from before:** SCLD 2 start palette; (port check done 2026-12-01); rights before anything is published; whether a 2068 program may reach the network.

**Learned the hard way**
- **Test what a person types by typing it**, with real key presses, and run it. `demos/basic-tape.mjs` adds hidden
  number copies that typing may not. Passing tape tests once hid a bug the owner hit at once.
- Before giving the owner steps, run exactly those steps and check the result can be SEEN (a first program saved a
  blank screen). Give keys, not just text: `MOVE` is **Alt**, then **Ctrl+6**.
- BASIC's machine stack does not move with `CLEAR` on the 2068.
- After touching the bus, run `tests/bench.mjs`: a change once halved speed with every test passing.
- Very quick key taps (no hold) do not reach the 2068 (0 of 10 in the test browser; held 100 ms: 10 of 10). This
  may be why Claude in Chrome could not type; **not fixed**, the owner dropped it.
- This session had no connection to the owner's browser (Claude in Chrome not set up).

## Direction: features reachable from BASIC with the extension ROM; empty bank fixed (2026-11-29)
- **Owner:** "lets concentrate on features you can access from BASIC with extension". Timex banking waits.
- The owner has saved and restored a screen with commands typed by hand. `main` has the extension ROM.
- `MOVE "GET"` from an unfilled bank now stops with "8 End of file" and changes nothing. `ext-move` 44 / 44.
- **A limit to lift first:** after the comma there can be only **one number**. Most new commands need more.

## Owner's first typed `MOVE` failed; fixed (2026-11-29)
Hand-typed numbers after the comma never worked: my tests used tapes that supplied what typing does not
(`EXTENSION_ROM.md`, end). The ROM change is now 35 bytes from `$25DB`. Typed in the browser test: **Alt, Ctrl+6**,
then `"put",0`; plain `RUN`.
- **Waiting for the owner:** to try typing it again.

## Extension ROM, steps 3 and 4: `MOVE` works, and is in the lab (2026-11-29)
**ROM → Classic + extension**, or **Memory → BASIC demo**. No setup lines. Details and limits: `EXTENSION_ROM.md`,
end. `ext-move` 35 / 35. On branch `extension-rom`; `main` does not have the extension ROM.
- **The lab design is now usable.** Next in the agreed order: **Timex's expansion banks**.
- **Waiting for the owner:** to try it; whether to commit and merge; which commands come next (storage and
  network were to follow the 2060's channels and streams, not studied); the start palette (`SCLD2.md`); the port
  check on the real 2068s (`$27` `$2F` are still provisional); rights, before anything is published.

## Extension ROM, build step 2: ROM routines from the bank, in tests only (2026-11-29)
The bank reads `a+b` and the like with the stock ROM's routines, with **no extra HOME ROM bytes**. Errors name the
right line with no help from BASIC. `extension` 40 / 40. Results and limits: `EXTENSION_ROM.md`, end.

## Extension ROM, build step 1: done, in tests only (2026-11-29)
BASIC goes into ROM bank `$F0` and back through a 29-byte change at `$25E1`, applied in memory. `extension` 25 / 25.
Results and limits: `EXTENSION_ROM.md`, end. On branch `extension-rom`.

## Extension ROM: short design written (2026-11-29)
`EXTENSION_ROM.md`. Checked in scratch experiments (ROM copy changed in memory only): all four spare commands can
return to BASIC through the jump at `$25E1` with no `ON ERR`; interrupts ran no code in slot 1. The way in, way
out and ROM calls are **on paper only**. `basic-tape.mjs` learned `FORMAT`, `CAT`, `ERASE`.
## ROM work, step 2: `MOVE "PUT",n` takes any numeric expression (2026-11-29)
Read by the stock ROM's own routines (`ROM_EXPANSION.md`). `basic` 30 / 30.
- **Next:** design the extension ROM: where its code lives, how BASIC reaches it, and how to be free of the
  `ON ERR` limits (`STOP` trapped, two lines in every program, code in ordinary RAM). Then Timex banks.

## From the owner's first look at memory and video (2026-11-29)
- "I can't tell the 256 color demo is 256 colors": it showed **249**. Fixed: demo and test picture show 256
  different colours in four 8x8 blocks; the **Video** tab counts the colours in the picture.
- The colour change control went off the screen. The browser's pop-up chooser is replaced by sliders in the panel;
  the palette shrinks in short windows. Tested on screen at 1920x1080, 1366x768, 1280x650 and 1024x600.
- **The owner looked again: "looking good - I'm happy with the results."** For later, noted in `PROJECT_PLAN.md`:
  redesign the UI (getting busy) and expand the demos.
- Open: whether the reset palette should hold 256 different colours too
  (`SCLD2.md`).

## ROM work, experiment 1: `ON ERR` commands, no ROM change (2026-11-29)
Works in the simulator: `MOVE "PUT",n` / `MOVE "GET",n` keep screens in added memory. Results and limits:
`ROM_EXPANSION.md`, end. Since merged into `main`.
- **Next:** read numbers from variables through the ROM's evaluator; then design the extension ROM. After the lab
  design: Timex's expansion banks.

## Added memory and SCLD 2, first step (2026-11-29; committed on `rom-work`)
Details: `SCLD2.md`. Built: bank-switched RAM up to 1,792K; SCLD 2 with 256x192 in 16 or 256 colours and a
24-bit palette; **Memory** and **Video** menus; bank map; **Video** tab; two one-click demos; two speed tests.
- Checks: `added` 35, `pi` 47, `lab` 32, `page` 82, `machine` 26, `media` 22, `keyboard` 23, `z80-own` 23,
  `machine-vs-tsrun` 3, `hardware-probes` 6 with the `q10probe` part **skipped**. None failed.
- **Not tested:** the owner's own browser; sound while the new modes run; Leap with these parts; host speed with
  the new picture on a slow computer (a Pi in particular).
- **Speed:** the first version was about 6-18% slower than the last commit in worst-case runs (the new delay
  check). Fixed with a per-chunk table; back-to-back `tests/bench.mjs` runs then matched the last commit within
  run-to-run noise. SCLD 2 on screen, stock ROM idle, Node, times real: off 23.0, 16 colours 15.2, 256 colours
  19.8 (measured before the fix).
- **Next goal (owner):** a ROM that uses the memory and video modes: `ROM_EXPANSION.md`. Not started. **Decided:**
  the ROM work uses the lab's bank design first, then Timex's expansion banks.

**Direction (owner, 2026-11-29):** use the Pi 400's built-in hardware (network, storage, memory and so on), not
expansion beyond it. Pins are parked. Proposed order, not yet agreed: memory, storage, network. This replaces the
"Next" line in the section below.

## Raspberry Pi 400 as first target: built without a Pi (2026-11-29)
Details and the hardware list: `PI_HARDWARE.md`. Built: the `$27`/`$2F` registers; the Pi part (GPIO, clock,
temperature) with a pretend Pi; **Extras** choice and **Pi** tab; `tools/pi-bridge.py` (pretend unless `--gpio`);
demo `demos/pi-pins.tap`; speed page `app/speed.html`; `?appliance`.
- Checks: `pi` 47 / 47, `page` 70 / 70, `lab` 32, `machine` 26, `media` 22, `keyboard` 23, `z80-own` 23,
  `machine-vs-tsrun` 3, `hardware-probes` 6 with the `q10probe` part **skipped** (no tape path).
- Speed page on this laptop, headless Chrome, times real: idle 24.4, 1x worst 18.4, 2x 10.3, 4x 5.9, 8x 2.9
  (measured before the port-delay change to the bus). Pi 400 scaled by the study's guess of 0.25-0.3: 1x about
  5, 2x about 3, 4x about 1.5-1.8, 8x below 1. **Estimates.**
- **Not tested:** anything on a Pi; real GPIO and gpiozero (that code ran only against stand-ins); the bridge's
  timed release running in real time (its logic is tested); `--gpio` itself.
- Fixed on the way: the page test could run checks against the old page after a reload.
- **Next:** on the Pi 400, measure speed, then pretend demo, then real pins. Open for the owner: is the goal as
  written in `PI_HARDWARE.md`; which hardware next (suggested: I2C); whether 2068 programs may use the network.
- Package for the Pi: `out/pi400-lab.tar.gz` (not in git).

## Earlier handoff (2026-11-28, superseded)
- **Waiting on the owner, from Monday (no access to the real 2068s until then):** run the port check,
  `tapes/ports.wav`, on both machines (steps in the hardware-control section below). The laptop's sound was back
  on its speakers: switch to headphones first
  (`pactl set-card-profile alsa_card.pci-0000_00_1f.3-platform-skl_hda_dsp_generic "HiFi (HDMI1, HDMI2, HDMI3, Headphones, Mic1, Mic2)"`,
  then volume 100%).
- **New direction to study:** `STUDY_SD_CARD_MACHINE.md` (configure on the web, boot it from an SD card on a
  Raspberry Pi). Study only, not agreed or planned yet. First step it suggests: measure speed on a real Pi.
- **The app:** `node tools/serve.mjs --open` (the server stops when the session ends).
- Nothing has been pushed to GitHub.

## Keys follow the ROM; Leap V2 offered as the type-in-full machine (2026-11-28)
Machine panel has a **ROM** choice (a `rom` slot in machine files; old files mean `stock`): Classic TS2068, or
the owner's Leap V2 (`roms/leap-*.rom`). `app/pc-keyboard.js` has a profile for each. In **Leap**, only keys
Leap uses do anything (Esc, Backspace, Enter, arrows, Insert = blank line, **Shift+Delete = delete line**, F1-F4
type `load ""`, `run`, `list`, `save "`); **Tab, Caps Lock, Alt, Page Up/Down, Windows do nothing**: this fixes
the hazard that Tab sent CAPS SHIFT + 1, Leap's delete-line. Presets change hardware only. A cartridge switches
back to the classic ROM. The status line now says "ROM starts".
`node tests/keyboard.mjs` 23 / 23, `lab` 32 / 32, `page` 57 / 57. Leap's screen is read in tests through its own
font (`tests/lib.mjs`, `LEAP_FONT`, tied to release v2.1.2-emu.1).
**Not tested:** loading a Leap tape through the app; `save` under Leap; Leap at speeds above 1x beyond starting;
the owner's own browser.

## Hardware control: `HARDWARE_CONTROL.md` revision 2, agreed; ports provisional (2026-11-28)
A Fable review of revision 1 (`HARDWARE_CONTROL_REVIEW.md`) said "build with changes" (`$A3`/`$A7` clash with
DivIDE and the printer decode). The owner said "revise and commit". Revision 2: ports **`$27` (choose, readable)
and `$2F` (data)**; interrupt rule; safe memory slots; software speed only at or below the panel's ceiling;
new-part timing **Successor** (default) or **Add-on**. **Nothing of it is built.**

**Waiting on the owner: run `probes/ports.asm` on both real 2068s** (`tapes/ports.wav`, 24 s; `LOAD ""`, runs by
itself; nothing plugged in). It shows reads of `$27`/`$2F` with four high bytes, whether writes read back (with a
sound-chip control that must say 4 OF 4), and whether writes disturbed `$F4`, `$FF`, a sound register or
`$4000-$5FFF`. Border, sound and printer are for the owner to watch. `node probes/build.mjs ports && node
probes/test-ports.mjs`: 10 / 10 in our machine, including made-up add-ons it must report. A clean result would
show no effect **on those two machines**, not that the ports are free of every add-on.

**Before phase 7:** verify Leap's safe slot (5, reported by the review); give the bus per-mapping and per-port
delay for the two timing modes.

## The app's PC keyboard follows the keyboard design (2026-11-28; waiting for the owner to try it)
`app/pc-keyboard.js` rewritten to the owner's rule. `node tests/keyboard.mjs` **15 / 15**: every PC key in
`keyboard/layout.mjs` presses what the design says, and typed into the stock ROM: `[ ] \` (two steps),
punctuation, DELETE, CAPS LOCK, Ctrl+P, Alt then Q gives SIN, F1 and Esc, EDIT. `node tests/page.mjs` **50 / 50**
with real browser key presses for Ctrl, Alt and `[`.
- Typed characters still go by character, so `(` works from Shift+9. With Ctrl held, the physical key is used.
  Capitals follow the Shift key, so PC Caps Lock and the 2068's lock do not double up.
- Function keys: F1-F4 type the commands first suggested (changeable in `FUNCTION_KEYS`); F5 and up are left to
  the browser. **SHIFT for five more is not done.** The design's three spare keys have no PC mapping.
- Ctrl+W protection: the page asks before closing while Ctrl is down; a **Full screen** button also requests the
  browser's keyboard lock.
- **Not verified, needs the owner's real browser:** Ctrl+W / T / N behaviour; the close warning; full screen and
  keyboard lock; whether the desktop passes the Windows key on; Alt on its own (some browsers open a menu);
  AltGr on other layouts; Firefox.

## Phase 5: **Release 0.2, the first usable lab. Exit criteria met** (2026-11-28)
`node tools/serve.mjs --open`. Left: preset, processor 1x 2x 4x 8x, video delays (measured / Fuse / none),
"Boots stock ROM", Save and Open machine file. Right: **Memory** (live map) and **Compare** (one of three
benchmark programs on this machine and on a preset: simulated 2068 time, and separately how fast the simulator
ran).

| Check | Result |
|---|---|
| `node tests/lab.mjs` | 32 / 32 |
| Stock ROM boots | every preset, and every speed with every delay choice |
| 2x CPU on the arithmetic benchmark | half the simulated time (2.062 s to 1.031 s; also 1/4 and 1/8), within 1% |
| Frame length and sound pitch at 2x, 4x, 8x | unchanged |
| Machine file | round-trips; six kinds of bad file refused with a reason |
| `node tests/page.mjs` | 46 / 46, including the lab controls, save and reopen, memory after reload, a comparison, no scrolling or clipped panels |
| Earlier tests again | `machine` 26, `media` 22, `machine-vs-tsrun` 3, `hardware-probes` 23 (the same 18 numbers off by 1) |

- **Time unit is now 28.224 MHz** (twice the crystal) so that 8x is expressible; machine files and options store
  the speed as a multiple, never ticks. Same-conditions comparison with the Release 0.1 code: no slower.
- **8x is experimental.** How the video chip would delay a faster CPU is our assumption at every speed above 1x
  (the page says so).
- **Speed.** In the headless page 8x holds 100% with about 2.9x to spare with the stock ROM waiting. Worst case
  (screen writing flat out, `tests/bench.mjs`, other programs busy, load about 2.5): 4x ran 4.8x real time in
  Node and 4.3x in Chrome, **8x 2.4x and 2.3x**. Against spike A's targets the worst 4x case is now under the 5x
  Chrome target; it still keeps real time. Not optimised. The page shows "to spare" for the owner's real browser:
  **that number is the open measurement for D1 and D10.**
- Fixed on the way: the boot check froze the page for about a second (now in slices, longest pause 41 ms); its
  remembered results ignored which ROM was loaded; a test that could not fail.
- Not done: the generated block diagram (D11); "your own program" as a benchmark; save states; Debug tab
  (phase 6). The new keyboard (see `IDEAS_SPECNEXT.md`) waits for the owner's go-ahead.

## Phase 4: **Release 0.1, the stock machine in a page. Exit criteria met** (2026-11-28)
`node tools/serve.mjs --open`. `node tests/page.mjs` (headless Chrome): **23 / 23**. Boots; runs at 100.1% of
real speed; typed `PRINT "Hi"` runs; sound reaches the output; Pause, Reset, Eject; a tape loads with no typing;
a cartridge runs and is still in after a page reload; a wrong file is refused with a reason; joystick keys; fits
1920x1080, 1366x768, 1024x600 and 700x700 with no scrolling; no page errors or warnings. Screenshots in
`out/page/`.

- Frames are paced by the sound card when sound runs, else by the clock. While a tape plays the page runs ahead,
  silently.
- Saved between visits (IndexedDB): the loaded files and the sound and joystick settings. **Not** the running
  machine (save states are phase 7).
- **Not verified:** how it sounds (the test is headless and muted: it checks samples are produced, not hearing);
  the installed desktop browsers (the test uses Playwright's headless Chrome); Firefox; a game pad; `.tzx`;
  loading your own ROM files in the page; drag and drop.
- Spare speed in a visible browser with sound playing is **not measured** (D1, D10 open until then).

## Phase 3 (sound, joystick, cartridge, tape): **exit criteria met** (2026-11-28)
| Check | Result |
|---|---|
| `node tests/media.mjs` | 21 / 21 |
| Three Leap Arcade cartridges (shooter, vaults, breakout), 700 frames each with scripted keys and stick, against TSRun | registers, T-states, RAM, sound register write sequence equal; 14 display files each equal; audio samples differ by 0.001% of the signal at most |
| Sound chip pitch | 1102.1 Hz (expected 1102.5) at both 3.528 and 14.112 MHz |
| Tape through the stock ROM, real edges | `labtest.tap` and `paging.tap` load and run; also with a 14.112 MHz CPU |
| Earlier tests again | `z80-own` 23, `machine` 22, `machine-vs-tsrun` 3, `hardware-probes` 23: all pass (`core/z80.js` unchanged since its full tests) |

- **Departure from the plan:** no ROM trap for tape. Tapes play as real edges, and **the CPU is dropped to
  3.528 MHz while a tape plays**, then restored. For quick loading, the page (phase 4) should run unthrottled
  while a tape plays, as TSRun does.
- **Not tested:** TZX files; a tape that stops and resumes in parts; DOCK RAM and EXROM-bank cartridges (the HOME
  bank is tested); the beeper's sound apart from the comparison with the three games; anything by ear (no
  audio device yet). The joystick is tested through the sound chip's registers; whether these three games read it
  was not checked.
- **Speed with sound running but not being listened to** (`tests/bench.mjs`): stock speed 18-24x with video in
  Node and 17-24x in Chrome; the 14.112 MHz worst case **5.8x Node, 5.3x Chrome** (was 6.3 and 5.4). The Chrome
  margin over 5x is now very small, before sample generation, a display or audio output.

## Phase 2 (stock machine, headless, `core/`): **exit criteria met** (2026-11-28)
| Check | Result |
|---|---|
| `node tests/hardware-probes.mjs <q10probe.tap>` | 23 / 23. The probe programs run on our machine give the **real TS2068's numbers within 1**: paging 12 (9 exact), `q10probe` 128 (110 exact). Without the path, the GPL probe part is skipped |
| `node tests/machine-vs-tsrun.mjs` (contention off, TSRun's interrupt rule) | Boot: PC, registers, T equal at all 963,500 instructions. 700 frames with typing: registers, T, RAM equal; all pixels equal on the 664 frames where the picture held still. Expected: F bits 3/5; TSRun cuts a frame's last HALT cycle short (2 times) |
| `node tests/machine.mjs` | 22 / 22: paging, ports, screen modes 0 1 2 6, contention table, CPU clocks boot, determinism |
| `node tests/bench.mjs [--chrome]` | below |

**Bug caught by the pixel comparison, fixed, with a test:** sound writes to `$F6` (an even port) also set the
border. Port claims are first come, so whole-byte devices must precede the video chip.

**Speed**, real core, bus and video; times real speed, median of 3, with / without video. Measured while an
unrelated Java process used about one core (load average 1.5).

| Case | Node | Headless Chrome |
|---|---|---|
| Stock ROM idle | 24 / 33 | 24 / 34 |
| Screen hammer, no contention | 22 / 43 | 20 / 39 |
| Screen hammer + contention | 19 / 30 | 17 / 28 |
| Screen hammer + contention, 14.112 MHz | **6.3** / 8.2 | 5.4 / 7.3 |

Against spike A's targets with video: Chrome (5x) met in every case, the 4x-clock worst one only narrowly. Node
(10x) met at stock speed, **missed** by the 4x-clock worst case. Not optimised. D1 (plain JavaScript) and D10
(main thread) stand for now; re-measure in phase 4 with a real display and sound. Likely first place to look if
needed: video catching up on every screen write [not profiled].

Empty DOCK reads `$FF` (real: `$B6`, `$F7`, not understood). The sound chip has registers only; no sound yet.
Not yet in the stock machine: sound output, DCK loading, tape files, save states (phase 3 and later).
Replacement video devices now share one RGBA raster (`core/raster.js`) and the `exrom` bus signal; Toy256 has
not been ported from the spike.

## Phase 1 (Z80 core, `core/z80.js`): **exit criteria met** (2026-11-28)
| Check | Result |
|---|---|
| `node tests/z80-vectors.mjs` | 1,604 files, 1,604,000 vectors, 0 failed: registers with MEMPTR and Q, memory, ports, every T-state |
| `node tests/z80-own.mjs` | 23 / 23: what the vectors miss (block instructions' last step, IRQ, NMI, HALT, EI, prefix chains) |
| `node tests/zex.mjs zexall` | 67 OK, 0 errors (about 7 minutes) |
| `node tests/z80-vs-tsrun.mjs` | 10,000,000 stock-ROM instructions with 1,555 interrupts and a typed calculation (`12.333333`): same registers, T-states and bytes written. Expected differences: F bits 3/5 only (TSRun has no MEMPTR or Q); write order inside an instruction ignored |

Vectors: `node tools/fetch-vectors.mjs` (about 1.4 GB, pinned commit, git-ignored). Interrupt behaviour is checked
by our own tests only (from Z80 documentation as understood; not measured). IM 0 supports only an RST on the bus.
The core takes no clock: the bus keeps time (see the header of `core/z80.js`).

**Speed (risk R1), watch this.** `node spike/run-a2.mjs`: real core on the *spike* bus and video, Node, run back to
back with the old TSRun-CPU test while an unrelated Java process was busy (load average about 3 to 6; an earlier
run under more load was noisier and mostly lower). Times real speed, with video / without:

| Case | TSRun CPU on spike bus | `core/z80.js` on spike bus |
|---|---|---|
| Stock ROM idle | 34 / 61 | 21 / 29 |
| Screen hammer | 31 / 108 | 19 / 37 |
| Screen hammer + contention | 28 / 67 | 16 / 24 |
| Screen hammer at 14.112 MHz | 11 / 25 | **6.3** / 9.4 |

Stock speed has ample room. The 4x-clock worst case is **below the 10x Node target** of spike A. Nothing is
optimised yet, and the measurement includes throwaway code (a clock adapter around the spike bus, and video that
repaints on every screen write). Phase 2 writes the real bus and video: measure again there, in Node and the
browser, before deciding anything about D1 or D10. Browser speed with this core is not measured.

## 2026-11-28: repo set up, spikes A-D done. All four pass; no change to the plan's architecture.

| Spike | Result |
|---|---|
| A: speed of a swappable bus | **Pass.** Slowest case with video: 10.5x real time in Node, 10.3x in headless Chrome (needed 10x and 5x). Stock-speed cases: 23x-36x |
| B: verifying a new Z80 | **Pass.** 23 opcodes match 23,000 public vectors on registers, flags, MEMPTR, memory, ports and every T-state, plus 4 own `LDIR` last-step tests |
| C: replacing the video chip | **Pass.** Toy256 fitted with no change to the bus or machine: stock ROM boots with RAM identical to the stock machine; demo shows 256 colours |
| D: timing truth table | **Done.** `ACCURACY.md`. Contention pattern and interrupt-during-DI remain unknown |

Limits of these results:
- A and C use TSRun's CPU (times whole instructions; access times are estimated). The cost of a real per-cycle
  CPU is **not measured**; A's slowest case has little spare above the Node target. Re-measure in phase 1.
- A's Chrome run used Playwright's headless shell, not the installed Chrome, and no display or sound.
- A's contention was a stand-in pattern, there only to price the check. Spike video draws modes 0 and 1 only.

Design changes for the real core are listed in `DEVICE_INTERFACE.md` (RGBA frame, shared `$FF` signal, raster
helper).

## Run
```
node spike/run-a.mjs          # speed, Node (writes out/boot.png)
node spike/run-a-chrome.mjs   # speed, headless Chrome
node tools/fetch-vectors.mjs && node spike/run-b.mjs
node spike/run-c.mjs          # writes out/toy-256.png (rebuild demo: sjasmplus --raw=demo256.bin demo256.asm)
node tools/make-tape.mjs && node spike/run-tape.mjs
```
Spikes need the sibling checkout `../Leap-IDE/tsrun` (CPU and stock ROMs).

## Tape test on the real TS2068: **passed** (2026-11-28)
`tapes/labtest.wav` loaded on the owner's TS2068 from the Pop!_OS laptop's headphone port into EAR, at **100%**
output volume (the first play of a volume sweep, with the signal at nearly full scale). An earlier try with a
weaker file showed border stripes but no program name; its volume was not recorded. The laptop did not switch to
headphones by itself: the sound card profile had to be set to the Headphones one (`pactl set-card-profile`).

## Second TS2068 (2026-11-28)
Both probes run on it: delay timings match machine 1. Open: on it, EXROM bytes read through chunk 2 differ from
chunk 6 (extra 1 bits); same in two runs, cause unknown. See `ACCURACY.md`. Not blocking phase 1.

## Timing probe on the real TS2068: **done** (2026-11-28)
One run; results and conclusions in `ACCURACY.md` ("Measured on a real TS2068"), data in `measurements/`.
Open: first delayed T-state; interrupt during
`DI`; `$FF` read-back. To remake the audio: clone ts2068-p4 outside this repo, then
`node tools/tap2wav.mjs <clone>/test/basic/q10probe.tap out/q10probe.wav`.

The original photo (`docs/PXL_*`) has GPS data: it is git-ignored; keep it out of the repo.

## Paging probe (`probes/paging.asm`): **run on the real TS2068, passed** (2026-11-28)
EXROM and empty DOCK: `SWITCHED`, `TIMES LIKE 4000 (SLOW)`. Details in `ACCURACY.md`. Contention by address is
now the settled default. Phase 2 note: an empty DOCK read `B6` here, not `$FF`.
`node probes/build.mjs && node probes/test-paging.mjs` re-checks the probe in the spike machine (four situations).

**Spike harness bug found and fixed here:** with delays on, `spike/machine.js` let TSRun's frame budget ignore the
delay time, so interrupts came late. Spike A's "contention" row was taken with that bug. On the rerun all
other results held, but A's slowest Node row (14.112 MHz with video, a path the fix does not touch) read **9.8x**
against 10.5x before: it sits **at** the 10x target, not clearly above it. Re-measure with the real core.

**Owner's own browser (reported 2026-11-28):** at 8x, "to spare" reads **2.6x to 2.9x**, fluctuating; a game
played fine. Which browser, which game and whether sound was on were not recorded. So D1 (plain JavaScript) and
D10 (main thread) hold for what was tried. This is not the worst case: software that writes the screen flat out
at 8x had only 2.3x-2.4x *of real time* in headless tests (a different measure, without display or sound).

## Keyboard drawing, draft 5 (`keyboard/`): committed at the owner's request (2026-11-28)
Next for the keyboard, suggested but **not yet agreed**: make the app's PC keys follow this layout.
**Owner's rule (2026-11-28):** "match up where people are used to on a PC keyboard with the appropriate function
on the 2068 keyboard" (about draft 4, which they were "really liking"). Extended Mode and SYMBOL SHIFT belong at
Ctrl / Alt.

**What emulators do (checked):** **Fuse 1.9.1** (man page "KEY MAPPINGS" and `keyboard.c`): Ctrl, Alt and Meta
are all SYMBOL SHIFT; **Tab** is Extended Mode; Esc is EDIT. **TSRun** (`keyboard.js`, README): Ctrl is SYMBOL
SHIFT; Tab is EDIT; no Extended Mode key. ZEsarUX: not established. The Spectrum Next's PS/2 map was reported by
a research agent as Ctrl = SYMBOL SHIFT, Alt = EXTEND MODE (not re-read). **Chosen:** Ctrl = SYMBOL SHIFT, Alt
= EXTEND MODE (differs from Fuse for Alt and Tab).

**Draft 5:** the main block is the common PC **65% layout** (68 keys, 16 u, standard widths) plus the F1-F5
column: 73 keys, about 329 x 95 mm. Esc = BREAK, Backspace = DELETE, Tab = EDIT, Caps Lock = CAPS LOCK, Shift =
CAPS SHIFT, Ctrl = SYMBOL SHIFT, Alt = EXTEND MODE, Windows = GRAPH, Page Up / Down = TRUE / INV VIDEO, and
`- = [ ] \ ; " , . /` in their PC places. `[ ] \` need two steps on the stock machine (Extended Mode, then SYMBOL
SHIFT + Y / U / D), so a keyboard controller or the simulator must send a sequence. 3 keys are **spare** (top
right, right of the up arrow, the Fn place). `draw.mjs` checks the PC-place rule too.
Possible benefit, **not verified**: a ready-made 65% board or plate might take the main block, leaving F1-F5 as a
separate small pad; right-hand columns differ between 65% products.
The app now follows this (see the section above).

**Draft 4.** The owner on draft 3: "looks good, however, to make this easier lets go with normal size keys",
then chose **standard PC sizes** (over all-one-size). Only widths 1, 1.25, 1.5, 1.75, 2, 2.25 and 6.25 u; the
L-shaped ENTER is now a 2.25 u bar. **63 keys** (42 + 16 + 5), same 291 x 95 mm. Keys of 2 u and more (these
take stabilisers): BREAK, ENTER, left CAPS SHIFT, SPACE. To fit a 6.25 u space bar: the **second SYMBOL SHIFT
was removed**, and `"` moved to the right of P.
**Bug fixed:** drafts 2 and 3 had A to the right of Z. Rows are now offset as on a PC (from 1: Q +0.5, A +0.75,
Z +1.25), and `draw.mjs` checks that and the widths.
Standard widths do **not** mean an existing PC keyboard board or plate fits: this arrangement would need its own
plate (3D printable) and wiring or circuit board [assumption, not researched]. Key cap profiles per row are also
not researched.

**Draft 3** (after the owner's comments on draft 2: "function keys are good, layout is better, arrow keys should
be more PC standard"): draft 2 with the arrows as an inverted T at the bottom right (up above down). `,` `.` and
the second SYMBOL SHIFT sit right of the space bar, the right CAPS SHIFT is shortened to 1.75 u, and a `/` key
was added to fill the place right of the up arrow (our suggestion; may be changed). **64 keys**: 42 + 17 + 5,
same 291 x 95 mm. The checks now include the arrow arrangement.

The description below is of draft 2 and still applies except as above.
Draft 1 (extra keys placed around the unchanged 2068 block) was **rejected** as illogical. The owner asked for
function keys and to look at the Spectrum+, Spectrum 128K and Sinclair QL.

Draft 2: the **Spectrum+ / 128K arrangement** (the 128K's keyboard is laid out the same) with the **QL's column
of five function keys** on the left, carrying the 2068's keys and legends. 63 keys: the 2068's 42 (BREAK moves to
top right, one SYMBOL SHIFT to bottom left), 16 separate keys for its combinations (one is the second SYMBOL
SHIFT), F1-F5. Key area about 291 x 95 mm. `node keyboard/draw.mjs` checks the layout (42 stock keys, each row
of the main block filled to 14 u with no overlap, added keys' combinations match the legends) and writes
`layout.png`, `.svg`, `layout-kle.json`.

References (Wikimedia Commons, viewed, not copied into the repo): `Sinclair-zx-spectrum-plus.jpg`,
`ZX Spectrum128K.jpg`, `Sinclair ZX Spectrum 128 (AUIC).jpg`, `Sinclair QL Top.jpg`.

**Function keys, proposal, not agreed:** they have no stock meaning. New software reads them directly; with the
stock ROM each types a short command; SHIFT gives five more.

**Not checked:** legends against a real 2068 (they follow TSRun's description); widths are rounded from photos;
the KLE file was not opened in another tool. **Not researched:** parts, electronics, case. Open questions: caps
with five legends are unlikely to be off the shelf [assumption]; a 5 u space bar cap and the 2.25 / 2.75 /
L-shaped ENTER sizes need checking against what is sold [not verified]; 291 mm is wider than many printers'
beds, so the case would be printed in parts [assumption]. The 128K's separate keypad socket was noticed, not
pursued.

## Next
In the agreed order: the keyboard
drawing; design the one register port pair all new hardware will share (see `IDEAS_SPECNEXT.md`); phase 7,
paged memory expansion and save states.
Waiting on the owner: whether to send `REPORT_FOR_DAVID.md`. Nothing has been pushed to GitHub.
- F9 part 4a (2026-12-20): the hold (`ts_contend`), the request's pause and straddle (`ts_irq`, `fetch_clr` in `ts_machine`), H from the front (`ts_dma`); `fpga-dma-hold` equals the JS F9 fit row for row and record for record with the HDL's own request (f9-dma-go, f9-dma-int, f9-dma-int2); planted: hold one short (stop), no pause (int). The movers (4b) are not built: plan in `fpga/F9_MOVERS_PLAN.md`.
- Engine 2 M4-4 (f95adf0): command 10, $81, $80 in the program (1,130 of 1,536 words), 8 new plants found, impacted units pass; F-129; plant tests build 2 benches at a time (the 27-at-once build was the likely out-of-memory cause); mid review next.
- Engine 2 M4-5 (6ed0045): command 11 (grab) done, 1,193 of 1,536 words; E2_core 1,506 of 1,599, front 806, pair 711, 3 block RAM, 45.1 MHz (V, medians of three stamps); mid-review fixes in (fa15574, F-130 KEEP from the data unit); _word alone 362 against 360, stopped, see fpga/stuck/M4-5.md.
- Engine 2 M4-6 (cbf8c45): commands 3, 6 and $82 done, 1,399 of 1,536 words; E2_core 1,587 of 1,599, pair 766, _word alone 362, 3 block RAM, Fmax 44.3 (V, medians); stopped on front 825 over 820 and _data alone 412 over 410, see fpga/stuck/M4-6.md; F-134 (WINLO, 8-bit snib) to ratify.
- Engine 2 M4-8 (eb5d8c1): docs, FPGA note, speed test and three forms done; M4 baseline per F-136 (engine with front 2,416, E2_core 1,587, front 825, V); s3 worst path recorded; M4-7 (cleanup) moved to the connected stage C0; end review (fresh Opus) next.
- Engine 2 M4 CLOSED (e83272d, end review 00c4792): command 3 row-255 wrap (1,400 of 1,536 words; ucode.hex sha256 4d2ceb9d... is C0 identity reference), bench checks busy on a refused command 3 held $52 read, plant STATREL found (34 plants), D15 recorded, OVERVIEW and HANDOFF carry the measured figures. Fable review done (fpga/ENGINE2_FABLE_REVIEW.md, P-1 to P-9 for the connected stage designer). M4-7 cleanup moved to C0.
- F10 part 3 (f1e20bc): skeleton at ceiling 1x, Gowin synthesis median 11,484 cells (+335 over F9 11,149; limit 440, F-117), ts_contend +95 of +100, all impacted units pass, programs/rom-compare unchanged; the two 4x timing paths are measured at part 7 place and route.
- F10 part 4 (8e1afb4): 2x/4x core equals the JS tick trace (14 scenarios plus 20-frame stock and Leap V2 boots, refresh gap_max at most 1015); 4 planted faults found; the 4x fix takes the read byte at c_last; --speed N bench option; the 4x timing paths are measured at part 7; mid review next.
- Connected stage CS (F-150): engine with front 2,056 cells (limit 2,260; was 2,416), Fmax 43.2-48.3 MHz in three stamps, 3 block RAM, 1,405 of 1,536 words; new ucode hashes and stamp 11111111 sum in fpga/figures/engine2-core.md for C0 (V).
- Connected stage C1 (display, registers, palette; pixel-for-pixel against core/scld2.js, 15 pictures, 0 late lines; plants NIBBLE, PALSTEP, LATE found) and C2 (records and the join J1-J3; full script of 2,930 accesses and 176 commands on models A and B; plants RECCLR, WAIT, SLOTPRI found).
- Connected stage C3 (30f321c): the new files alone cost 494 cells (limit 880; regs 116, disp 175, rec 67, conn 135), 9 block RAM, Fmax 44.6-46.2 MHz, no violations; projection 14,582 cells, 81.9-85.8% of slices (E, rows at their limits). C0 and C4 onward wait for F10 to close; F-159.
- F10 part 4 review fixes (d33f6e1): I1 at_e fix in ts_contend.v (no test reaches it: the next fetch after OUT to $08 is never a contention point), f10-drop and f10-sweep match at 2x and 4x, the JS cache hash now includes scenarios-f10.mjs, fpga-f8-classicx and fpga-f9-words pass.
- F10 I2 (8cc4188): place and route of the machine fails on the 4x read path: 18 setup violations, 0 hold, worst -1.903 ns, all rd_q (clk_sd) into clk_mach through the di_take chain (V; 11,969 cells, 30 of 46 BSRAM, clk_mach Fmax 31.358 MHz); see fpga/stuck/F10-2.md; one Opus change (F-118) next.
- F10 F-119 (081884b, 56c5b20): the late SDRAM byte now enters the data bus at the last multiplexer; full impacted run 0 failed, WNOP, IRQPH, T2READ, SLOT1X found; at 4x (TOP=2) three stamps +1.458, -0.300, -1.163 ns (median -0.300, fails the 0.3 ns rule), all failing paths rd_q into the doors (armed, flet); TOP=1 also fails (-0.698); cells median 11,712 (+442 over F9, under the 11,870 line). Stopped before part 5; Fable review of the 4x read path started on the Opus case in fpga/stuck/F10-2.md.
- F10 coverage gap (fpga/stuck/F10-3.md): plant PLANT_SPD_FQPAT is not found by any scenario (the patch places are ROM addresses read from block RAM there).
- F10 F-160 (72be7f2, f440004): board top 2x (TOP=1); three stamps pass: median worst setup +1.229 ns, 0 setup and 0 hold violations, median 11,626 cells (limit 11,970); FQPAT plant now found by f9-door:put-b2.
- F10 part 5 (a537a5a): slow-door loops at 2x and 4x (beep, pause, delete, save, newdoor, tapec at 4x only, regs1), plants TAG435, NOAL, 08R3, STARTLATE found; open: tape forcing 1x (needs a bench option and a trace marker), TAGPAT plant, 08-read-eff plant (cannot differ), tag-range unit, typed *FILL 40; see fpga/stuck/F10-4.md.
- F10 part 5b (fb97124): tape bench input (trace kinds 2 and 3), f10-tape at 2x and 4x, PLANT_SPD_TAPE1X, tag-range unit fpga-spd-tags, typed *FILL 40 units; gaps in fpga/stuck/F10-4.md (F-161).
- F10 part 6 (8419710): the DMA at speed (units fpga-spd-dma and plants at 1x, 2x, 4x); REFDEF gap in fpga/stuck/F10-4.md.
- Connected stage C0 (974b8da): old engine, ifdefs and ONEPORT deleted, scld2_e2_top renamed scld2_engine, units fpga-engine and fpga-engine-plant; all impacted units pass; identity build (stamp 11111111) equals CS: hashes, 2,056 cells, 561 registers, 1,296 slices, Fmax 43.155 MHz, 3 block RAM, 0 and 0 violations (F-163). C4 onward waits for F10 to close.
- F10 part 6b (F-162, fail): the doors keep the raw byte (ts_doors.v), PLANT_SPD_DCAP, fn-hi and tape-C-hi, units fpga-spd-dcap*; TOP=2 three stamps: own +1.500 ns, 11112222 +1.657 ns, A1B2C3D4 -0.514 ns (3 setup violations, rd_q_0 to u_doors/at_b_0); median setup +1.500, median cells 11,933 (under 11,970); the rule needs 0 violations in every stamp, so it fails; TOP=2 and the doors change reverted (c6d5dd4), board ships TOP=1; figures in fpga/stuck/F10-2.md, gap in fpga/stuck/F10-6b.md. Owner then asked Fable to fix 4x (branch 4x-wt, fpga/stuck/F10-4x.md), using NextNano as the reference.
- F10 part 7 (ac53ece): SPEED.TXT, the SPD line and --speed options built; three stamps at TOP=1: median 11,753 cells (own 11,920, 11,753, 11,604), median worst setup +1.454 ns, 0 setup and 0 hold violations, slices at most 76%, 30 of 46 BSRAM; fpga-f10-classic4x and fpga-f10-programs4x match JS at 4x; impacted run 0 failed (85 passes).
- F10 part 8 (12b8c2d): board checks at 1x and 2x passed (RAM load); at 1x the @frames and DMA lines read 1 frame off JS (start-phase effect or fault not separated, listed in fpga/figures/f10-speed.md); board top 2x, 4x equals JS in simulation but is not timing-clean on the board; LeapNext serial half of check 10 not run. F10 stopped at the end review point.
- F10 end review (de42858): no blockers; builder fixes I1 (1x frame difference: board reads 1 more than JS, not a start-phase effect), I2 (ts_contend.v test, loop at $6000), I3 (docs), M1 (DMA screens at 2x); gaps TAGPAT, REFDEF, DCAP on fn-hi recorded; Fable review: no.
- 4x timing fix (Fable, owner asked; branch 4x-wt 1d6a64c, not on main, page fpga/stuck/F10-4x.md): cause was the one shared di_take multiplexer, 91.5% wire; fix gives T80, snoop and doors each a copy of rd_q and a multiplexer, and the fast go joins the SDRAM job at the last level; TOP=2 three stamps (base c6d5dd4, before parts 7 and 8): own +1.803 ns, A1B2C3D4 +0.787, 11112222 +0.074; 0 setup and 0 hold violations; median setup +0.787 (rule 0.3); median cells 11,940, slices at most 77.4%; 85 impacted units 0 failed; no recorded difference; NextNano uses a wait tick (not adopted: a recorded difference). 8x stays reachable. Needs: merge onto F10's main, three stamps on the merged tree, and the owner's call on the cell line (F-160: 11,970; merged estimate about 12,060 to 12,070).
- F10 end review fixes (74cda4e): I1 the 1x lines are an input effect (bench replays equal JS, unit fpga-spd-1x-under-2x; DMA line 31 vs JS 32 on the board unexplained beyond the input side); I2 f10-tape-lo0 to lo3 equal JS at 2x and 4x, PLANT_SPD_ATE found at 2x, not found at 4x (recorded gap); I3 docs corrected; M1 board check 7 screens equal JS at 2x (fpga-screen --compare-js classic-f10).
- F10 4x merged (e79b656, 964ddd9; F-164): Fable's 4X-2 plus the idle-free job selects; three stamps at TOP=2 on the merged tree (f10stamp/top2m): worst setup +1.563 / +1.472 / +0.675 ns (median +1.472), 0 setup and 0 hold violations, cells 12,250 / 11,959 / 11,947 (median 11,959, line 12,150), slices at most 78%; impacted run 86 passed, 0 failed. The board ships 4x (TOP=2); the 4x build is not yet run on the board (checks 4, 6, 7 at 4x to do).
- F10 4x on the board (4d1ca71, stamp 964DDD90, RAM load): checks 4, 5, 6 and 7 pass and equal JS at 4x ($09 and $08 read 2; an 8x request gives 4x; @frames 27; DMAF 10; screens equal); the 300-iteration peek loop reads 26 against JS 27 (start phase), the 1,000-iteration loop is exact; open: 1x DMA line 31 against JS 32, unexplained. F10 closed: board top 4x (TOP=2), 2x fallback built and tested (fpga-spd-top1), 8x designed on paper, not built; not tried on a Pi 400. F10 and 4x worktrees removed. C4 onward next.
- Connected SCLD 2 C5 (a3397d3): demos/scld2-connect and scld2-colours on the board bench at 1x equal core/scld2.js (pictures, video memory, palette, CRC F665, 0 late lines); units fpga-scld2m-demo-*; impacted run 0 failed after one fix to the new test's own check; mid review next, then C6.
- Fit (2026-12-21): fpga/NEXTNANO_GAP_REVIEW.md (per-block table against NextNano) and fpga/SCLD2_REST_PLAN.md (the rest of SCLD 2). Fit is judged on a release build; nothing of this is measured yet.
- Connected SCLD 2 mid review: all findings fixed with tests, including --release and the 1 MB tape limit (fe27378 to 606fad6); impacted run 106 passed, 0 failed.
- C6 (3a4b532): built and recorded, NOT passed. Release at 4x: 11,474 cells, 7,595 slices, 36 block RAM; debug 14,759, 9,036, 39. Worst setup slack 0.132 ns release, 0.042 ns debug, clk_sd (rule 0.3). Waits for the one Opus-chosen change; C7 and C8 not run.
- C6 (badf74e, 3d5f14f): passes at 4x with F-165's change; release 0.608 ns, debug 0.750 ns, 0 violations; 11,512 cells, 7,637 slices, 36 block RAM (release).
- C7 (efc4142): debug build checked on the board; CRC F665 and video memory equal the simulator, 0 late lines; dma.tap stops at PAPER 16 (no video ROM); monitor, sound, keys and release build not checked. Open: 32 full boxes take 26 frames on the board, 8 in the simulator.
- C8 (efc4142): figures, FPGA note, speed test and docs written; end review next.
- Connected SCLD 2 stage closed (end review, fpga/SCLD2_CONNECT_END_REVIEW.md): no blocker. Box gap is the one-memory-job-per-T-state rule (fix F-166 goes into R0); IN 39/IN 47 was a test script fault. Release SD loader never simulated (R0). R0 and R1 next.
- SCLD 2 rest R0 done (4225905, 5d8db96): release card boot simulated; F-166 brings a held full box to the simulator's pace on the bench; no Gowin build of R0 alone.
- SCLD 2 rest R1 built, not committed (in the main checkout): two pictures, camera, FLASH; release 11,870 cells, 39 block RAM, 0.734 ns; debug 0.020 ns (under 0.3, ts_sdram.v jc_3 to a_5); fpga-scld2c-join and -jplant do not compile (c2_bench.cpp record array names). Waits for the owner.
- 2026-12-22: SCLD 2 R1 done (5e3b347, ab66cf4; F-180): second picture, camera, FLASH; release 1.663 ns / 11,942 cells, debug 1.497 ns / 15,164; board checks pass on the debug build; not seen on a monitor. RS not started.
- 2026-12-22: design review (fpga/DESIGN_REVIEW_BEFORE_R2.md) and speed study (fpga/SCLD2_SPEED_STUDY.md) written; owner: LeapNext is the board's target and must not be limited to 1x. Handoff: docs/HANDOFF_FPGA_RUN.md; order and four decisions open.
- 2026-12-22: owner approved: the CPU may wait above 1x, 128-byte buffer, SD slot run by the Z80, one helper board (F-181 to F-185). Design and model written (fpga/MEMORY_WAIT_DESIGN.md, fpga/model/), nothing built. W1 is next. Changes for LeapNext: docs/LEAPNEXT_CHANGES.md.
- 2026-12-22: LeapNext ROMs refreshed to build babb687a1892 (16 affected tests pass). The test runner no longer counts them for every FPGA test (109 before, 16 now).
- 2026-12-22: USB keyboard through a Raspberry Pi Pico works on the board (F-42; `fpga/PICO_BRIDGE.md`): 49 frames, 0 dropped, the owner typed and ran a BASIC loop. Firmware in `fpga/pico/`, builds for the Pico and the RP2040-Zero. Not tried on a Pi 400.
- 2026-12-22: W1 started (Sonnet builder). The W1-W3 design was reviewed on paper by a fresh Opus (`fpga/MEMORY_WAIT_DESIGN_REVIEW.md`): it stands, with corrections: the 2x wait ends when `ram_r` has loaded (found by the builder), a CPU read never passes a DMA job, `yield` counts DMA jobs, `mv_hold` lasts past a switch to mode 0. W1 is not built or tested yet.
- 2026-12-22: monitor session with the owner (R1's debug build 5E3B3470, 1x): second picture, camera, FLASH, 256 colours, turning palette and mode 4 all look right; CRC F665; USB keyboard through the Pico and a BEEP over HDMI work. Not checked: AY sound, the speaker, a real SD card, the release build on the board. The storage brief (F-182) is being written.
- 2026-12-22: first real SD card on the board (R1's debug build): the menu lists the owner's FAT32 card and Leap V2 starts from it, bytes and screen equal to ours. One card only; not tried from power-on, nor with LeapNext.
- 2026-12-22: storage brief written on paper (F-182, `fpga/STORAGE_BRIEF.md`): the Z80 does short steps in a hidden memory map, longest stop 1.5 ms, `c:` is the card's `FILES` folder. Before the build: a fresh Opus review, LeapNext's answers to its section 14, and a card that may be overwritten. Not built.
- 2026-12-22: with the owner, R1's debug build: S1 held two seconds opens the ROM menu; a three-note AY chord is right over HDMI. W1: at 4x all SCLD 2 scenes equal the simulator on the bench; one planted fault open, decided by Opus (`fpga/stuck/W1-1.md`).
- 2026-12-22: R1's release build ran on the board for the first time (owner watching): card menu, Classic by default, USB keyboard, S1, Leap V2 from the card. No SCLD 2 mode tried on it. The owner finds the 3 s countdown very short.
- 2026-12-22: a friend has ordered five carrier boards (Tang 20K, RP2040-Zero, ESP-01S, clock module). Schematic reviewed; pin map and faults in `fpga/PICO_BRIDGE.md`. Our present builds must not run on it; a carrier build is to be made before the owner's board arrives.
- 2026-12-22: LeapNext checked the storage brief and answered its ten questions: no change needed in LeapNext. It found two design faults (BUSY would have hung FILES on more than 16 files; INFO could have run into LeapNext's 180-frame limit); both corrected in `fpga/STORAGE_BRIEF.md`. Next: a fresh Opus review.
- 2026-12-22: Opus reviewed the storage design (`fpga/STORAGE_BRIEF_REVIEW.md`): build after corrections, no redesign. All 21 findings are in `fpga/STORAGE_BRIEF.md`; decisions F-186 to F-190. Nothing built. The build comes after W3; it needs a microSD card that may be erased.
- 2026-12-22: the friend answered on the carrier board: the order goes on. Rule: carrier switch off whenever the Tang's USB is connected. Wi-Fi may stay on 54 and 56 (HDMI carries our sound). Open: which maker's 3.3 V converter is fitted. `fpga/PICO_BRIDGE.md`.
- 2026-12-22: `fpga/PINS.md` (new): every pin of the Tang, with our use, NextNano's, the carrier's and the planned carrier build's.
- 2026-12-22: proposal `fpga/CARRIER_V2_PINS.md`: matrix keyboard and two joysticks on 15 pins (joysticks as two more keyboard rows, as the 2068 does it), for a future carrier or as an add-on for the ordered one. Nothing built; the FPGA part goes with the carrier build after W1.
- 2026-12-22: `fpga/CARRIER_PINS.md`: the pin plan written for the carrier's designer.
- 2026-12-22: owner: the boot menu counts down 6 seconds, not 3 (F-191); to be built after W1 is committed. The carrier's designer: boards expected in the second week of January; he checks the 3.3 V converter; Wi-Fi pins and who drives the Wi-Fi module to be agreed after the holidays (`fpga/PICO_BRIDGE.md`).
- 2026-12-22: owner: plan the flip-pending bit, `FILL` and the scaled column for the lab after W1 (F-192). LeapNext asked for its rules and for other software that hardware could replace. Nothing designed or built.
- 2026-12-22: `docs/LEAPNEXT_OFFLOADS.md` (new): LeapNext's software that hardware could do, from a read-only survey. Best after `FILL`: boxes and lines that recolour the cells they touch. Four more need only the DMA that exists. Not decided.
- 2026-12-22: `docs/SCLD2_DRAWING_BRIEF.md` (new, Opus): design for boxes, lines and dots that recolour their cells, `FILL`, a text string, `CIRCLE`, the flip-pending bit; version register reads 3, no question per command (owner). Checked by LeapNext the same day; its three changes are in (a waiting bit a row in `FILL`: a zigzag took 5-11 s, now 0.25 s in the model; points and circles read no area; no colour rule after a loaded picture). Waits for the owner's choices (section 15). Nothing built.
- 2026-12-23: **W1 done (F-181): above 1x the CPU waits for memory; SCLD 2 modes run at 2x and 4x; 1x unchanged.** Release build: 0 setup and 0 hold violations, worst slack 2.2 ns, 12,031 cells, 39 block RAM. Opus code review (`fpga/W1_CODE_REVIEW.md`): six points fixed, one an older fault (`$52` said free while the engine's last write was on its way). The full run then found one fault of the test bench and a DMA wait at 4x that was too long; both fixed; every impacted test has passed since, `fpga-board-boot` and `fpga-spd-1x-under-2x` too. Not on the board yet, not tried on a Pi 400. Next: the board at 4x with LeapNext, the owner watching; the 6 second countdown (F-191); W2.
- 2026-12-23: the boot menu counts down 6 seconds (F-191, `b53ff71`): each digit 6 to 1, Classic at the end and the key stop are tested; not yet on the board.
- 2026-12-23: LeapNext ROMs refreshed to build `0be93adf9d31` (`4f66176`); on the board compare with `9023037d0653`.
- 2026-12-23: a short reset keeps the SDRAM (HOME RAM, video and added memory, `1283318`; tested at the memory port, not with the whole machine). Release build with all of this: 0 violations, worst slack 2.2 ns, 12,031 cells, 39 block RAM.
- 2026-12-23: owner: yes to all six choices of the drawing commands (`docs/SCLD2_DRAWING_BRIEF.md` section 15; F-193 to F-202). The lab build L1 to L5 starts now; the FPGA parts keep their place, last.
- 2026-12-23: the friend's carrier board has its own build (`carrier_top.v`, `e1d2dea`; keys on pin 42, reset button on 73, no matrix, onboard speaker off) and Zero firmware for GP12: 0 violations, 2.0 ns, 11,932 cells; the pin report matches the list. Not tried: no carrier board seen. Wi-Fi and clock modules not designed.
- 2026-12-23: debug build with W1 for the board session: 0 violations, 15,141 cells, 42 block RAM, but worst slack 0.146 ns, under our 0.3 line (path `mem/port/dmode_s` to the SDRAM job counter). Used for testing only; the release build has 2.2 ns. The path is looked at in W2, which changes the same file.
- 2026-12-23: W2 (the 128-byte buffer) started. The JS trace cache now knows the ROM files it depends on (`d72d24c`).
- 2026-12-23: **board session passed: LeapNext at 1x, 2x and 4x on W1** (debug build, owner at the monitor, editor in use at 4x; countdown seen). Drawing times equal the lab's (301, 149, 76 against 301, 150, 75 frames); scrolling text in mode 4 at 4x takes 251 frames against 178, probably SC4 (the engine's share of the memory slots), scrolling alone not measured. The owner finds the ROM menu too busy: a simpler one comes after W3, before storage.
- 2026-12-23: **W2 done (F-181): a 128-byte read buffer between the CPU and the SDRAM (banks 0, 2, 3; off while a mover is busy; video memory never buffered).** Release build: 0 violations, worst slack 0.504 ns, 12,506 cells, 39 block RAM. Opus code review fixed (`fpga/W2_CODE_REVIEW.md`). Bench only: not on the board yet, not tried on a Pi 400. Impacted tests with the drawing commands: 245 passed, 13 unchanged, 3 failed and settled (`0d33ec8`, tests only): two planted faults had become invisible because the buffer turned the reads they need into hits (new scenarios `tape-C-var-hi` and `f10-miss` find them), and `demos-page:keys` missed a question that came later than 60 ms (also before W2).
- 2026-12-23: **SCLD 2 drawing L1 (lab): the colour rule, OVER, FLIP and outline (parameter 15), "flip pending" (`$52` bit 5).** Lab only, not in the FPGA, not tried on a Pi 400 (the same for L2 to L5).
- 2026-12-23: **SCLD 2 drawing L2 (lab): `FILL`, command 12.**
- 2026-12-23: **SCLD 2 drawing L3 (lab): the string, command 13 and `$5E`, fonts 0-7 in video banks 62-63.**
- 2026-12-23: **SCLD 2 drawing L4 (lab): `CIRCLE`, command 14; `$40` reads 3 in the lab, the FPGA still 2.**
- 2026-12-23: **SCLD 2 drawing L5 (lab): the demo "Drawing" with a speed page.** End review: nine findings, all fixed (`5fb8161`).
- 2026-12-23: the Drawing demo opens with a night skyline that draws itself (mode 6, about 1,000 frames; owner asked for it), `scld2-draw-demo` 28 of 28, pictures looked at; Shift+6 types `^` in LeapNext in the lab. Lab only, not tried on a Pi 400.
- 2026-12-23: owner: cartridges (`.DCK`) on the FPGA go in the step "ROMs and tapes from the card" (`fpga/SCLD2_REST_PLAN.md`, RS). Not designed.
- 2026-12-23: LeapNext ROMs refreshed to build `8d3694378e2e` (LeapNext `719b28d`, step 10). `leapnext` 15 of 15, `keyboard` 25 of 25, `ui-behaviour` 64 of 64; the FPGA units that read these files run with W3. Not loaded into the board yet, not tried on a Pi 400.
- 2026-12-23: **W3 done (F-181): the CPU at 8x.** LeapNext's ten benchmarks on the SDRAM port: 6.90-7.18x. Release build with the simpler ROM menu: 0 violations, worst slack 1.554 ns, 12,411 cells, 39 block RAM. Opus end review: no fault in the logic, six findings, all fixed (`fpga/W3_CODE_REVIEW.md`). The Leap start equals the simulator over 9.39 million rows; 300 frames with the machine's own interrupts: 299 counted, 0 wrong values. 1x, 2x, 4x unchanged; all impacted units pass. Bench only: not on the board yet, not tried on a Pi 400.
- 2026-12-23: **the ROM menu is much simpler** (owner: "very busy"): title, sets, PRESS A NUMBER, the countdown, a red line only for a problem; boot program 5,216 of 6,144 bytes. `tools/fpga-load.mjs --speed` sets the ceiling (4 by default with `--leapnext-build`). On the bench, not on the board yet.
- 2026-12-23: **the mode 4 scroll measured** (`fpga/figures/scroll-mode4.md`): 11.2 ms at 4x, the lab 6.9 ms; the engine moves one word a job. Design for 4 words a job: `fpga/ENGINE_MEMORY_BRIEF.md` (step EB, its place put to the owner). Nothing built.
- 2026-12-23: LeapNext ROMs refreshed to build `529648463a2b` (LeapNext `7cbe108`, rebuilt here with the same bytes), for the lab and the board session at 8x. Not loaded into the board yet, not tried on a Pi 400.
- 2026-12-23: **board session at 8x passed** (W3 debug build `w3-debug.fs`, LeapNext `7cbe108`, owner at the monitor). 1x, 4x, 8x start and typing; `SPEED` changes; sound the same at 1x and 8x; no tearing or flicker. `MODE 2` drawing 301, 149, 75, 40 frames at 1x, 2x, 4x, 8x (lab 301, 150, 75, 37); `MODE 4` 1,000 PRINTs 210 at 4x and 176 at 8x (lab 161, 118; the 4x build before W2 gave 251). 600 passes of a memory test at 8x, about 24 minutes: 0 errors, with a DMA over the stock screen (DMA to video is not built on the board: `MEMCOPY` to banks 256-319 gives error 15). Clock: 94 s counted, 94 s on a stopwatch (60 passes; lab 82). Seen once: a key typed over USB serial was lost (the `N` of `NEW` after a run at 8x); not reproduced once, not in the lab, cause unknown. The release build of W3 was not loaded. Not tried on a Pi 400.
- 2026-12-23: the owner saw the simpler ROM menu on the monitor: looks good.
- 2026-12-23: the public front page and FPGA download page brought up to date (what runs on the board, what is not built, the download is the older stock-only preview).
- 2026-12-23: FPGA notes brought up to date (FPGA_OVERVIEW "Where it stands", fpga/README, FPGA_ARCHITECTURE header, the manual line, the site links the overview). manual-motion and manual-words pass.
- 2026-12-23: the lost key at 8x was not the serial line: 3494 key frames sent, 3494 counted by the board. Possibly the LeapNext editor missed a 120 ms press while redrawing (not proven; told to LeapNext).
- 2026-12-23: owner: yes to step EB (the engine moves 4 words a job, fpga/ENGINE_MEMORY_BRIEF.md), before storage. Builder started in worktree 2068-Hardware-IDE-eb (branch eb-wt); code only until the owner has finished with the computer.
- 2026-12-23: owner asked to publish the current FPGA build: site download is now ts2068-fpga-5f6c272.fs (debug build of W3, clean tree, 0 violations; loaded and checked: CLOCK OK, CRC DF0E1EB8, PRINT 2+2, a tape load, HDMI audio counters). Download and front pages updated, HDMI included. Not tried on a Pi 400.
- 2026-12-23: FPGA page: step-by-step setup of the Tang and Pico with wiring (Linux; commands for the Pico firmware build checked here).
- 2026-12-24: step EB merged (engine moves 4 words a job): 111 affected units passed, release build 0 violations (worst slack 0.566 ns), Opus end review fixed. Mode 4 scroll engine time about 92,000 to 98,000 ticks (was about 320,000), bench only; not on the board.
- 2026-12-24: for R2 (board sprites): LeapNext's MOVE s(,) writes sprite register $62 around the 'go' wait (LeapNext docs/parts/P12.8b_code_review.md L2); R2 must handle it as the lab does.
- 2026-12-24, 07:00: R5 reviewed and fixed (not merged, waits for one test run with R3a). Storage: S0, S1 done; S2 stopped, its transparency test failed twice (branch store-wt, not merged); waiting for the owner.
- 2026-12-24: storage S1 card write test on the board passed (writes usually under 1.5 ms, max 16 ms, read back 0 bad, sector whole after reset). Fault found: after a reset during a write the card start-up gets no answer until power is cycled; fix before S5. Pull-out test not done (card not reachable with the cable in).
- 2026-12-24: Paste in the lab (Ctrl+V, Cmd+V, or the Paste button; right Ctrl+V stays SYMBOL SHIFT+V): `app/paste.js`, unit `paste`. With the Leap ROMs a key goes in only while the ROM waits for one (about 20 characters a second); with the classic ROM it is timed and a BASIC listing does not arrive as written (keyword keys). Tried in headless Chrome, not in a desktop browser by hand, not on a Pi 400.
- 2026-12-24: R3a (display reads in 4-word jobs) and R5 (windows 2-7) merged: 132 units passed on the merged tree, release build 0 violations (1.245 ns), block RAM 39 of 46. 94 pass records carried over under the owner's skip given to that builder; rule F-213 (some plant units rerun less often). Not on the board. R2 sprites: fpga/HANDOFF_R2.md.
- 2026-12-24, board (owner at the monitor; debug build of d932bca, LeapNext from roms/ at 4x): 1,000 PRINTs in MODE 4 took 150 frames (before EB 210, lab 162). A window with 100 lines scrolling behind it: no issues, same picture as the lab. EB, R3a and R5 are now tried on the board at 4x; not at 8x.
- 2026-12-24, board, same test at 8x: 123 frames (before EB 176, lab 118). A run with the ceiling still at 4x (the load had capped it) took 161 against 150 on the first run; not explained.
- 2026-12-24, board: storage step A passed (branch store-wt, not merged): `load "c:HELLO"` from the board's SD card listed and ran under LeapNext, at 1x and at 8x. Plan: `fpga/STORAGE_REDESIGN.md`; step B (rest of reading) started. Owner: one file open for writing at first, then several, with no limit that only comes from weak code.
- 2026-12-24: owner: the lost keypress at 8x is not pursued any further. Networking on a Pico W goes last. Opus is planning the items that had no plan (`fpga/REMAINING_PLAN.md`).
- 2026-12-24: owner agreed `fpga/REMAINING_PLAN.md` as recommended: its order, a Pico 2 W for networking, our build in the carrier Tang's flash, the Wi-Fi password as plain text on the card.
- 2026-12-24, board: storage step B passed (branch store-wt, not merged): `files` then `run` listed the card. Step C (writing) started. Owner asked that `FILES` run at once like `RUN`; passed to the LeapNext session.
- 2026-12-24: storage step C (writing) built on store-wt 798930b, bench only. Open for the storage end review: on the board a command (CLOSE, ERASE) advances only while its registers are touched, so it stays half done if the program stops polling (LeapNext BREAK and time-out paths); the lab finishes it by itself. Owner to do: 10-press S1 reset test (`storeC-cardcheck.fs`), then save a file.
- 2026-12-24: owner: LeapNext is ready for the drawing commands, so G1-G4 are moved up and started (branch g-wt, from r2-wt). Owner also approved the lab fix for the `$64` sprite timing (after the sprites merge) and the storage end review (running).
- 2026-12-24: R2 sprites merged (`$60-$64`, `$83`, modes 1-4; `$84` not built): Opus end review fixed, the 13 units the fixes reach pass, release build 0.633 ns slack, 0 violations, 14,123 cells, 42 of 46 block RAM. The full run before the review passed; about 120 units touched only by file hash were not rerun. Not on the board yet.
- 2026-12-24: second AY (`$80-$8F`) and new keys (`$20-$25`) merged: Opus review fixed (phantom key after a cut-off USB frame; test gap), nine reached units pass, release build 0 violations (setup 1.461 ns, hold 0.074 ns), 15,037 logic, 42 block RAMs; about 120 units touched by file hash not rerun. With this the Windows key presses GRAPH with every ROM. Not on the board yet.
- 2026-12-24, board: card reset test during writes passed with the start-up wait fix: 2 resets (owner; 10 were asked), sector whole both times.
- 2026-12-24, board: first save from the storage program to a real card passed under LeapNext: save, `:files`, load, run, delete (build with review findings 1-2; branch store-wt, not merged). Disk check on the PC afterwards: clean (`fsck.fat -n`, 15 files, no errors).
- 2026-12-24, board: sprites passed (debug build of main with R2, Classic+`*` ROM, `demos/scld2-sprites.tap`): all five steps look right on the monitor, speed test 100 frames for 100 rounds.
- 2026-12-25: storage merged into main (`c:` on the SD card: LOAD, SAVE, FILES, delete; one file open for writing): Opus review fixed, combined with sprites and the second AY, 20 named units pass, release build 0 violations (0.787 ns), 15,362 cells, 42 of 46 block RAM (debug build 45). The board ran the pre-merge build; the fixes to review findings 3-7 and the merged build have not run on the board. Needs a PC to load the storage program (step D not built).
- 2026-12-25: merged: four files open for writing, and the storage program loaded from the card (`ROMS/STORAGE.BIN`) without a PC; LeapNext starts from the card menu (without SCLD2 in NEEDS: modes 5/6, MEMCOPY to video and `$84` missing). Opus review fixed; release build 0 violations (29.175 MHz), 15,345 cells, 42 block RAM, built before main was merged in; not on the board. Card contents for the check: `../2068-Hardware-IDE-store/out/board-session/card-storeD`.
- 2026-12-25: merged: stock ROM and tapes from the SD card (`--rom card` is now the default, so a card needs `ROMS/CLASSIC`). Two failed checks went to an Opus review (both test mistakes; two real tape-start faults found and fixed). Release build 0 violations, 0.491 ns slack, 31 of 46 block RAM, 15,379 cells. The `fpga-boot` slow-card margin was tightened from 50 to 48 busy answers because looking for `TAPES` reads one more sector. Screen ROMs wait for R4; cartridges wait for an owner answer (they lower the 244 command-bank limit). Not on the board.
- 2026-12-25: merged: SCLD 2 drawing commands on the board (G1-G4: parameter 15, colour rule, `FILL`, `CIRCLE`; no string, LeapNext dropped it; `$84` still not built). Opus review fixed (FILL keeps a waiting bit per row; zigzag in mode 6 from 23.3 s to 1.5 s on the bench, still 3-6 times the lab on zigzag and snake pictures). 62 units pass on the combined tree; release build 0 violations, 0.786 ns, 16,329 cells, 34 of 46 block RAM; debug 0.818 ns, 37. Not on the board. Board check: `LINE`, `CIRCLE`, `FILL`, BREAK during a fill, sprites and flip again, a card with `ROMS/CLASSIC`.
- 2026-12-25: merged: faster scroll with a window open (about the lab's time, was 1.7 to 1.9 x) and cartridges from the SD card (command banks at most 228). Opus reviews fixed; merged tree: 275 units passed, ui-behaviour passed on a rerun alone; release build 0 violations. Developer guide (docs/DEVELOPER_GUIDE.md) and quick-start download page published. Neither feature has run on the board.
- 2026-12-25: on the owner's board: menu from flash (the flash held NESTang before), both showpiece demos (`demos/wow`, `demos/leapnext-show`; music, the NASA photograph, Q/Esc exit), the test cartridge and Leap Arcade games from the menu. Merged `menu-wt` (a picked cartridge starts Classic; the menu names what is loaded). LeapNext is public (MIT) and in the card download. Running: modes 5/6 with video DMA (`modes56-wt`), files from the PC to the card (`send-wt`); network E1/E2 built on `net-wt`, not reviewed or merged.
- 2026-12-27: the new boot menu (Setup page on key S, mixed case, set names) is merged and saved in the board's flash (slack 1.574 ns); network E3 merged; full run 169 passed, 3 failed, fixed and rerun. Saving on Setup not tried on a real card; the download is not republished.
- 2026-12-27: question `$84` (LeapNext `HIT`) built in the sprite unit (F-230), bench only, not on the board. Passed: fpga-board-top, fpga-board-carrier, fpga-scld2r2-{frame,touch,hit,machine,load}, fpga-scld2r5-{engine,machine}, fpga-scld2r3-{sprites56,load56}, fpga-scld2r1-records, fpga-scld2m-join, fpga-scld2c-{regs,join}. Every other unit that includes the changed files (`node tests/run.mjs --why`: most of the FPGA units) is stale, **not rerun** (F-228). A failed T80 build twice was a race between two benches, fixed with a lock (68f0d09). Release build (with the RAM disk): 0 setup and hold violations, setup slack 1.122 ns, logic 17,776, slices 9,659, block RAM 41/46 (saved as `out/board-session/hit-release.fs`). Opus review: mergeable, no RTL change; its test and record fixes are in (all 16 rows asked in the load programs, longest hold there 1,531 machine clocks, 2,239 in `r2-machine`; planted HITBUSY and REFGO found).
- 2026-12-27: the screen watch (R4 part 1, F-231: stock `PRINT`/`PLOT` appear in picture modes 1 and 2 with `$45` bit 0) is built on a branch, waiting for its Opus review; bench only, not on the board, not tried on a Pi 400. Passed: fpga-scld2r4-{watch,speed,order,basic}, fpga-stock-{mem,video,contend,int}, fpga-scld2c-{regs,join}, fpga-scld2r1-{latch,draw1,records}, fpga-scld2m-{join,short,dma,dmavid}, fpga-scld2r2-machine, fpga-scld2r5-machine. Every other unit that includes the changed files is stale, **not rerun** (F-228). Release build with `--place 1`: 0 setup and hold violations, setup slack 1.229 ns (the default placement gave 0.016 ns, on the SDRAM port's engine path, not changed here), logic 18,024, slices 9,756 of 10,368, block RAM 42/46.
