# The FPGA part: an overview

Written 2026-12-18 for someone new to the project; brought up to date 2026-12-19 (late evening: the owner's mode 5 picture result, the F5 brief). It is updated at the end of every FPGA step and whenever an agent decides or measures something (`fpga/PLAN.md` section 5). It is a map, not a spec: each section says where the detail is. Marks used: documented (in a datasheet or manual), measured (one board, one run unless said), unknown.
The Tang Nano 20K board has been used on 2026-12-19 for the video test pattern (B2, one monitor), the SDRAM tester (B3 and B3b) and the clock measurements (F-37). The stock machine (F4) has not been on the board: it exists in simulation, synthesis and place and route only. Nothing has run on a Raspberry Pi 400.

## What we are trying to do
The TS2068 Hardware Lab is a browser simulator of a stock TS2068 plus invented extras (faster CPU, more memory, a
second video chip "SCLD 2", sprites, a drawing engine, DMA, a second AY). The simulator is where the ideas are tried.
The FPGA work asks: **could this machine be built in an FPGA?** The first target is a stock 2068 at normal speed on a
monitor; the extras come after (`fpga/PLAN.md` section 7).

The chosen board is the **Tang Nano 20K** (Gowin GW2AR-18: 20,736 four-input LUTs, 46 block RAMs, 8 MB SDRAM, HDMI
socket, microSD; about US$30). Why this board and not two others: `docs/FPGA_BOARD_CHECK.md`. The board arrived on 2026-12-18 
(earlier than the expected 2027-01-08) and is detected by openFPGALoader.

## The design on paper
`docs/FPGA_ARCHITECTURE.md` is the whole-machine study (written before anything was built, so its figures are
estimates unless marked V for measured). In short: Z80 core, stock SCLD and memory, SCLD 2, doors and register ports,
two AYs, video as DVI at 640 x 480 active inside an 896 x 524 raster at 28.224 MHz, outside RAM for the big memory,
the stock 16K display RAM in block RAM, and a helper microcontroller for the SD card and keyboard (the keyboard plan has since changed, see Decisions). Its section 5 ranks
the risks; the top three are RAM timing at 8x, whether monitors accept 896 x 524 at 60.11 Hz, and the accuracy and
speed of an open Z80 core.

## How the work is run
`fpga/PLAN.md` is the plan. Steps without the board are F0 to F5; steps with it are B1 to B4; later work is L1 to L7.
The owner is not an FPGA expert, so Opus agents make design decisions (written in `fpga/DECISIONS.md`), Sonnet agents
build, and the owner is asked only about values: licences, money, what the machine should be. Rules to avoid long
retest loops: every comparison test prints the first point of difference, two failures stop a builder, and tests that
passed are not rerun.

## What is done
| Step | What | Where the result is |
|---|---|---|
| F0 | Open-source FPGA tools installed (Yosys, nextpnr, Verilator and others) and checked beside Gowin's own tools (1.9.11.03) | `fpga/TOOLS.md`, `fpga/tools.lock` |
| F1 | Measured NextNano (a GPL Spectrum Next on this same board) and the cores we might reuse (T80 Z80, JT49 sound, SDRAM controller, HDMI) | `fpga/figures/nextnano.md`, `fpga/figures/cores.md`, `docs/FPGA_ARCHITECTURE.md` 4.1 |
| F1b | A video test pattern (first five modes: 896 x 524 with 640 or 720 active at 28.200 MHz, the same with 640 active at exactly 28.224 MHz through both PLLs, plain 640 x 480 and 720 x 480; plus an emulated-LVDS build of 640 x 480) and an SDRAM tester (sweeps the chip's clock phase, capture point, CAS latency, tRCD and tRP and reports what the chip needs), each reporting on screen; the tester first run in simulation against a timing-checking SDRAM model. Opus end review: 13 findings, all fixed (2026-12-18), with decisions F-7 to F-13 | `fpga/figures/test-pattern.md`, `fpga/figures/sdram-tester.md`, `fpga/DECISIONS.md` |
| F2 | T80 vendored (`fpga/vendor/t80`, pinned commit, bench-only register-load patch), run in Verilator against all 1,604 vector files and ZEXDOC/ZEXALL; every difference sorted; register gap explained | `fpga/figures/t80-differences.md`, `t80-vectors.md`, `cores.md`, `tests/fpga-t80*.mjs` |
| B3 (first run) | The SDRAM tester ran on the board: VERDICT PASS, all 2,097,152 words written and read back twice with no error; a wide clock-phase window (11 of 16 steps at capture point 0); no PLL lock loss. Its first sweep (rows written just before they are read) passed even at 1 clock for tRCD and tRP, so it showed only the 1-clock floor. One board, one run. | `fpga/figures/sdram-tester.md` (last section) |
| F4 | The stock machine in HDL (T80, SCLD clock stop, interrupt, ports, memory map, picture, AY with JT49), compared row by row with our JS machine: 300 boot frames (17.6M rows), three programs from snapshots (150 frames each), keys, interrupt, AY. Whole machine 3,215 logic cells, 1,151 registers, 9 block RAMs, 42 MHz against 28.224 required (Gowin, one run). JT49's envelope has 32 steps and the AY-3-8912's has 16: one small patch on JT49 (F-40) makes it 16, and the test shows the sound equal to our JS machine's sample for sample (`fpga/stuck/F4-1.md`). Simulation only, nothing on a board yet | `fpga/figures/stock.md`, `fpga/F4_BRIEF.md`, `fpga/stuck/F4-1.md` |
| F3 | The trace compare: our JS machine and T80 in Verilator, compared row by row (every T-state's bus) and record by record (registers at each instruction). Boot over 300 frames matches (17.6M rows). A deliberate one-cycle slip is found at the exact row, and one planted change per kind of difference is found. Known T80 differences K1 to K5 and masks M1 to M5 are listed in every report. Display not compared yet (F4). Opus found the first version hid too much; fixed | `fpga/figures/trace.md`, `fpga/F3_BRIEF.md` |
| B2 (first part) | The test pattern loaded on the board and looked at on one monitor: standard 640 x 480 and 720 x 480 work, and so do 640 and 720 active in the machine's own 896 x 524 raster (28.200 MHz). Mode 4 (exact 28.224 MHz from the two PLLs in a row) shows a picture but the lower part waves, so the cascade is not clean. One screen only. | `fpga/figures/test-pattern.md` (last section) |
| B3b | Sweep H added to the tester (F-34 to F-36): rows are held 60 ms with opposite data next to them, then read once. **Run on the real chip (measured, room temperature, one run): PASS, every cell passes even at tRCD and tRP of 1 clock (8.9 ns), CONTROL ERR 0, phase window 11, lock lost 0.** So the hold test cannot show the chip's real minimum at room temperature. The die's own datasheet is not public (unknown); the design uses the 3/3 clock figures of two similar 64 Mbit chips (marked C: from other parts, not this die). For the waits: with the SDRAM clock exactly 4 times the machine clock, 0 waits per CPU read up to 4x and 1 at 8x; with an unrelated clock, 2 at 8x (arithmetic, not built). | `fpga/figures/sdram-tester.md` (last section), `fpga/DECISIONS.md` F-34 to F-36 |
| Serial readback | The tester and the clock tests send their report as text on the board's second serial port (FPGA pin 69, 115200 baud, `ts_uart_tx.v`; `node tools/fpga-read.mjs` reads `/dev/ttyUSB1`), so results are read without a photo. | `fpga/figures/sdram-tester.md`, `fpga/figures/clock-tests.md` |
| F-37 clock tests | Scheme R decided (F-37, 2026-12-19): the machine clock is the SDRAM PLL's own divided output, exactly a quarter of the SDRAM clock; the DVI clocks come from the other PLL. Board session the same day (measured, one board, one session): the board's MS5351 clock chip, output CLK0 (pin 10), was set to exactly 28.224 MHz with the BL616 console command `clk set 0 0 28224k` (the chip reports 28,224,000 Hz) and saved with `clk save`; the setting survived a replug and a power-cycle. **Mode 5** (pin 10 into both PLLs): over 330 one-second readings (about 5.5 minutes) the pin-10 clock (IN), the machine clock (MACH) and the pixel clock (PIX) each read 28.223908 to 28.223910 MHz against the 27 MHz crystal (about 3.3 parts per million below 28.224000; probably the crystal's own error, not isolated); both PLLs stayed locked on every reading, lock-lost count 0. **Mode 6** (NextNano's tree, 112.5 / 28.125 MHz): 28.125000 MHz, stable at 376 s, lock lost A 1 (probably at power-up, not isolated), B 0. **Tester X** (SDRAM at 112.896 MHz from pin 10): VERDICT PASS, 2,097,152 words with no error, phase window 11, lock lost 0, sweeps agree, MIN RCD 1 RP 1. By F-37's reading rules this makes R-X (exact 28.224 MHz from pin 10) the chosen source. **Picture (owner, 2026-12-19; watched, not measured):** on the owner's first monitor the bottom of the grey area waved in modes 5, 6, 0 and 2 alike; mode 2 is a standard 640 x 480 at 60 Hz, so the waving is not caused by our clocks or by the 896 x 524 raster (the owner suspected the monitor stretching the one-pixel lines and the checker pattern, which fits a moiré effect: an inference, not isolated). On a second monitor the owner said mode 5 looks fine and steady (watched by the owner for about a minute or two, not the full five minutes; one monitor, one run). So every R-X condition is met: **R-X is confirmed as the clock source.** | `fpga/figures/clock-tests.md`, `fpga/DECISIONS.md` F-37 |

| F5 part 0 | Tables and tools for the stock machine on the board: ROM hex, the HID key table made from the simulator's PC key map, palette, report template, pin table (`pins.mjs` to `ts.cst`). Board (measured, one board, one run): tester X gave window 11 at capture 0, so the SDRAM clock phase is fixed at step 10; the echo bitstream sent back every byte written to the board's serial port, so the BL616 passes bytes from the PC to FPGA pin 70 (the key and tape routes can use it). | `fpga/figures/tangnano20k.md`, `tests/fpga-board.mjs gen` |
| F5 part 1 | The machine's SDRAM controller and its port in HDL (simulation only so far): every access closed-page with a fixed 12-clock job; the CPU's read byte is ready 16 SDRAM clocks into the T-state against 24 needed; refreshes are at most 704 clocks apart against 1,757 allowed; the tape's second port works beside the CPU without delaying it. Not built in Gowin yet. | `fpga/figures/tangnano20k.md`, `tests/fpga-board.mjs sdram` |

## What the numbers say so far
- NextNano as a whole is 11,643 LUT4, 5,778 registers and 36 of 46 block RAMs, 85% of the chip's slices.
- A stock-only machine needs about 5,000 to 5,500 logic cells of about 14,400 usable. The invented blocks need about
  6,000 to 8,800 more. So the spare room is 0 to 3,000 cells, and the ray and FILL ideas do not fit at the high end.
- The 28 MHz CPU clock is not the worry. The risk is the 112.5 to 141 MHz SDRAM and DVI clocks.
- The SDRAM tester reaches 122.1 MHz in Gowin (0 violations) and 100.0 MHz in the open tools, against a 112.5 MHz target: designs that use the SDRAM are Gowin builds (F-13). Pin timing of the SDRAM is not constrained or checked (open question Q9).
- The test pattern is about 800 logic cells (4% of the chip); the tester about 3,300 (16%).
- The GW2AR-18 has 48 hard 18 x 18 multipliers.
- All figures come from one placement seed and do not subtract the cost of the wrapper around each block.

## Decisions already made
Owner: GPL-3 is allowed for the repo (D15). NextNano's HDMI encoder is not used (non-commercial licence). Its SDRAM
controller may be used under GPL-3. T80 was licence-audited and is compatible. Keyboard: F-5 and F-41 put a wired
Spectrum-style matrix first and PS/2 second. **F-42 (owner requirement, 2026-12-19: people setting the machine up later must be able to use hardware they already own) amends this:** the end-user route is any ordinary USB keyboard through a Raspberry Pi Pico used as a bridge, feeding the FPGA a one-way serial stream (115200 baud, the CH9350 frame format); the membrane and PS/2 are developer bring-up routes. The owner has ordered the parts (list with ASINs in `docs/FPGA_BOARD_CHECK.md`, keyboard section). The Pico firmware and the FPGA receiver are not written; nothing has been tried (F-41, F-42).
Opus (design, 2026-12-18, F-7 to F-13): five test-pattern modes; true LVDS on the HDMI pins by default, an emulated-LVDS
build as the fallback for B2; the cascade of the two PLLs is allowed (NextNano does it) and gives 28.224 MHz exactly;
the machine's own clock scheme was decided later (F-37, above); the board design's choices for F5 (clocks and the power-on clock check, the line doubler as the pixel crossing, the stock ROM in block RAM with bitstreams that contain it kept unpublished until the owner decides, the SDRAM controller and its slot rule, keys from a serial stream and the membrane, sound through the board's amplifier, the serial report, a tape player fed from the PC, the pin list) are F-43 to F-51 in `fpga/F5_BRIEF.md`; the tester sweeps the SDRAM's
clock phase while running; the SDRAM runs at 112.5 MHz (108 as fallback).

## What is open
- **Design questions Q8 to Q12** from the F1b review fixes (`fpga/QUESTIONS.md`): how the tester picks its operating point,
  whether to constrain the SDRAM pins' timing, two checks of the PLL settings (a Gowin warning on the device string; a
  3.0 MHz phase-detector input), how long the PLL phase needs to settle, and one place the review's fix was done
  differently. Q1 to Q7 are decided (F-7 to F-13).
- **The reuse list (F-19, confirmed by the owner 2026-12-19):** T80 as it is (the 2026 fixes accepted under its BSD notice); our own SDRAM controller grown from the tester's engine (NextNano's as a fallback); JT49 for sound (with one small patch, F-40, giving the AY-3-8912's 16 envelope levels); our own video encoder (it ran on the board in B2); no sound over HDMI for now. See `docs/OWNER_QUESTIONS.md` and `fpga/DECISIONS.md` F-19.
- **T80 accuracy (F2 done, 2026-12-18; reuse list confirmed by the owner 2026-12-19):** against our Z80's 1,604 vector files (1,604,000 vectors) 4.3% of vectors differ (4.2% without the 2,000 LD A,I/R vectors, which are a label, not a measurement), all sorted: MEMPTR (32,849), IORQ shown in two T-states on IN/OUT where the vectors show one (30,000; which matches the real chip is unknown), DD/FD INC DE/DEC DE acting on the whole BC pair (4,000), LD A,I/R interrupt latch (2,000 vectors; a label, not measured, and one interrupt scenario shows it). Flags, X/Y flags, Q, memory, ports, instruction length and interrupt state: no difference. ZEXDOC and ZEXALL: 64 of the 67 tests ran whole and passed in each program; the 3 longest were run reduced and their CRCs equal our Z80's (that compares T80 with our Z80, not with the original tests run whole). Dropping the clock enable at random changes nothing (the SCLD's way of holding the CPU). See `fpga/figures/t80-differences.md`. Gowin's 632 registers against 411 in the open flow are traced, with the cause an inference not isolated by a run (Gowin turns the instruction decode into a block-RAM ROM and adds about 350 retiming flops; `cores.md`).
- **F1b's review is done and fixed.** B2 is partly answered (one monitor accepts the 896 x 524 raster; the PLL cascade does
  not lock cleanly; other screens untried). The real SDRAM's minimum tRCD and tRP is still unknown: the tester passes at the 1-clock floor even with held rows (B3b), and the die's datasheet is not public.

## What comes next
Done and settled: the reuse list (F-19), the machine clock scheme (F-37, R-X chosen by the measurements above), F4 (the stock machine in HDL, simulation only, booting the stock ROM pixel for pixel and compared with the JS machine through the F3 trace; `fpga/figures/stock.md`). **Next: F5**, the Tang Nano board design (the stock machine with the SDRAM, the machine clock from pin 10 and the DVI output). F5 is unblocked (the owner's picture check, 2026-12-19, see the F-37 row above) and its builder brief is written: `fpga/F5_BRIEF.md` (decisions F-43 to F-51). **Not started:** the F5 build, B4 (a stock 2068 at 1x on a screen), the Pico firmware and the FPGA keyboard receiver. Later: the DD/FD INC DE patch for T80 as its own part.

## Tools, to try it yourself
What we use (versions in `fpga/tools.lock`, the install notes and the fixes this Linux needed in `fpga/TOOLS.md`). The two toolchains build the same designs; Gowin's is what the figures count, the open one is the cross-check.
- **Board:** Sipeed Tang Nano 20K (Gowin GW2AR-18). Sipeed's pages: <https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html>.
- **Gowin EDA 1.9.11.03 Education** (free, non-commercial, not open source; download from Gowin's site after a free sign-up): install guide <https://wiki.sipeed.com/hardware/en/tang/common-doc/install-the-ide>.
- **OSS CAD Suite** (Yosys, nextpnr, Verilator, GHDL, openFPGALoader, all in one download, no root): <https://github.com/YosysHQ/oss-cad-suite-build/releases>. Gowin support in the open tools is Project Apicula: <https://github.com/YosysHQ/apicula>.
- **Loading the board:** openFPGALoader, <https://github.com/trabucayre/openFPGALoader>. On Linux it needs one `udev` rule so a normal user may open the board's USB chip (an FTDI FT2232, ID 0403:6010): `SUBSYSTEM=="usb", ATTR{idVendor}=="0403", ATTR{idProduct}=="6010", MODE="0666"` in `/etc/udev/rules.d/`. Then `openFPGALoader -b tangnano20k file.fs` loads into the chip's RAM (lost at power-off).
- **Cores looked at or used:** NextNano, a Spectrum Next on this board (GPL-3): <https://github.com/RetroSilicon/NextNano>; T80 Z80: <https://github.com/mist-devel/T80>; JT49 sound: <https://github.com/jotego/jt49>.
- **Reading results and the clock chip:** `node tools/fpga-read.mjs` (add `--text` for the clock tests) reads the board's report from `/dev/ttyUSB1` at 115200 baud. The BL616 console is on the same USB port: enter it with Ctrl+X, then Ctrl+C slowly, then Enter. The clock command is `clk` (for example `clk set 0 0 28224k`, `clk save`, `clk forget`; the first version of our notes said `pll_clk`, which was wrong). Entering the console stops the serial bridge until the USB cable is replugged.
- **Our builds:** `node fpga/build/build.mjs tp 2` builds test-pattern mode 2 (modes 0 to 6; 5 and 6 are the clock tests) and `node fpga/build/build.mjs sd` the SDRAM tester (`sd x` is the 112.896 MHz version); the bitstreams land in `out/fpga/build/`. The Verilator tests are `tests/fpga-*.mjs`, run by `node tests/run.mjs`.

## Reading order
1. This page. 2. `docs/FPGA_ARCHITECTURE.md` sections 0, 4 and 5. 3. `fpga/PLAN.md`. 4. `fpga/QUESTIONS.md`.
5. `docs/HANDOFF_FPGA.md` (written for the agent that continues the work; the most compact status).
