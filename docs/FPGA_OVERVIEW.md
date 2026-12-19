# The FPGA part: an overview

Written 2026-12-18 for someone new to the project; updated at the end of every FPGA step (`fpga/PLAN.md` section 5). It is a map, not a spec: each section says where the detail is.
The Tang Nano 20K board has been used once (2026-12-19, B2: the video test pattern on one monitor). Nothing else has run on it: the rest is simulation, synthesis and place and route.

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
the stock 16K display RAM in block RAM, and a helper microcontroller for the SD card and keyboard. Its section 5 ranks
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
| F1b | A video test pattern (five modes: 896 x 524 with 640 or 720 active at 28.200 MHz, the same with 640 active at exactly 28.224 MHz through both PLLs, plain 640 x 480 and 720 x 480; plus an emulated-LVDS build of 640 x 480) and an SDRAM tester (sweeps the chip's clock phase, capture point, CAS latency, tRCD and tRP and reports what the chip needs), each reporting on screen; the tester first run in simulation against a timing-checking SDRAM model. Opus end review: 13 findings, all fixed (2026-12-18), with decisions F-7 to F-13 | `fpga/figures/test-pattern.md`, `fpga/figures/sdram-tester.md`, `fpga/DECISIONS.md` |
| F2 | T80 vendored (`fpga/vendor/t80`, pinned commit, bench-only register-load patch), run in Verilator against all 1,604 vector files and ZEXDOC/ZEXALL; every difference sorted; register gap explained | `fpga/figures/t80-differences.md`, `t80-vectors.md`, `cores.md`, `tests/fpga-t80*.mjs` |
| B3 (first run) | The SDRAM tester ran on the board: VERDICT PASS, all 2,097,152 words written and read back twice with no error; a wide clock-phase window (11 of 16 steps at capture point 0); no PLL lock loss. The "chip minimum" lines show only the 1-clock floor, not the chip's real minimum, so how many waits 4x and 8x need is not answered yet. One board, one run. | `fpga/figures/sdram-tester.md` (last section) |
| F4 | The stock machine in HDL (T80, SCLD clock stop, interrupt, ports, memory map, picture, AY with JT49), compared row by row with our JS machine: 300 boot frames (17.6M rows), three programs from snapshots (150 frames each), keys, interrupt, AY. Whole machine 3,215 logic cells, 1,151 registers, 9 block RAMs, 42 MHz against 28.224 required (Gowin, one run). JT49's envelope has 32 steps and the AY-3-8912's has 16: one small patch on JT49 (F-40) makes it 16, and the test shows the sound equal to our JS machine's sample for sample (`fpga/stuck/F4-1.md`). Simulation only, nothing on a board yet | `fpga/figures/stock.md`, `fpga/F4_BRIEF.md`, `fpga/stuck/F4-1.md` |
| F3 | The trace compare: our JS machine and T80 in Verilator, compared row by row (every T-state's bus) and record by record (registers at each instruction). Boot over 300 frames matches (17.6M rows). A deliberate one-cycle slip is found at the exact row, and one planted change per kind of difference is found. Known T80 differences K1 to K5 and masks M1 to M5 are listed in every report. Display not compared yet (F4). Opus found the first version hid too much; fixed | `fpga/figures/trace.md`, `fpga/F3_BRIEF.md` |
| B2 (first part) | The test pattern loaded on the board and looked at on one monitor: standard 640 x 480 and 720 x 480 work, and so do 640 and 720 active in the machine's own 896 x 524 raster (28.200 MHz). Mode 4 (exact 28.224 MHz from the two PLLs in a row) shows a picture but the lower part waves, so the cascade is not clean. One screen only. | `fpga/figures/test-pattern.md` (last section) |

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
controller may be used under GPL-3. T80 was licence-audited and is compatible. Keyboard: a wired Spectrum-style matrix
first, PS/2 as fallback, USB later (F-0 to F-6).
Opus (design, 2026-12-18, F-7 to F-13): five test-pattern modes; true LVDS on the HDMI pins by default, an emulated-LVDS
build as the fallback for B2; the cascade of the two PLLs is allowed (NextNano does it) and gives 28.224 MHz exactly;
the machine's own clock scheme is provisional and goes to a stronger model before F5; the tester sweeps the SDRAM's
clock phase while running; the SDRAM runs at 112.5 MHz (108 as fallback).

## What is open
- **Design questions Q8 to Q12** from the F1b review fixes (`fpga/QUESTIONS.md`): how the tester picks its operating point,
  whether to constrain the SDRAM pins' timing, two checks of the PLL settings (a Gowin warning on the device string; a
  3.0 MHz phase-detector input), how long the PLL phase needs to settle, and one place the review's fix was done
  differently. Q1 to Q7 are decided (F-7 to F-13).
- **The reuse list (F-19, Opus recommendation, waiting for the owner):** T80 as it is; our own SDRAM controller grown from the tester's engine (NextNano's as a fallback); JT49 for sound; keep our own video encoder (it ran on the board in B2), no sound over HDMI for now. The questions are in `docs/OWNER_QUESTIONS.md`.
- **T80 accuracy (F2 done, 2026-12-18; reuse list confirmed by the owner 2026-12-19):** against our Z80's 1,604 vector files (1,604,000 vectors) 4.3% of vectors differ (4.2% without the 2,000 LD A,I/R vectors, which are a label, not a measurement), all sorted: MEMPTR (32,849), IORQ shown in two T-states on IN/OUT where the vectors show one (30,000; which matches the real chip is unknown), DD/FD INC DE/DEC DE acting on the whole BC pair (4,000), LD A,I/R interrupt latch (2,000 vectors; a label, not measured, and one interrupt scenario shows it). Flags, X/Y flags, Q, memory, ports, instruction length and interrupt state: no difference. ZEXDOC and ZEXALL: 64 of the 67 tests ran whole and passed in each program; the 3 longest were run reduced and their CRCs equal our Z80's (that compares T80 with our Z80, not with the original tests run whole). Dropping the clock enable at random changes nothing (the SCLD's way of holding the CPU). See `fpga/figures/t80-differences.md`. Gowin's 632 registers against 411 in the open flow are traced, with the cause an inference not isolated by a run (Gowin turns the instruction decode into a block-RAM ROM and adds about 350 retiming flops; `cores.md`).
- **F1b's review is done and fixed.** B2 is partly answered (one monitor accepts the 896 x 524 raster; the PLL cascade does
  not lock cleanly; other screens untried). The simulator-only SDRAM results prove the tester finds what its model has; the
  real chip's timing is unknown until B3.

## What comes next
The owner answers `docs/OWNER_QUESTIONS.md` (the reuse list). B3 (SDRAM tester on the board) is ready to load. F4 is done (the stock machine in HDL, simulation only, booting the stock ROM pixel for pixel and compared with the JS machine through the F3 trace; `fpga/figures/stock.md`). F5: the Tang Nano design, ready to load; before it the machine clock scheme goes to a stronger model (F-9). Then B4: a stock 2068 at 1x on a screen.

## Tools, to try it yourself
What we use (versions in `fpga/tools.lock`, the install notes and the fixes this Linux needed in `fpga/TOOLS.md`). The two toolchains build the same designs; Gowin's is what the figures count, the open one is the cross-check.
- **Board:** Sipeed Tang Nano 20K (Gowin GW2AR-18). Sipeed's pages: <https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html>.
- **Gowin EDA 1.9.11.03 Education** (free, non-commercial, not open source; download from Gowin's site after a free sign-up): install guide <https://wiki.sipeed.com/hardware/en/tang/common-doc/install-the-ide>.
- **OSS CAD Suite** (Yosys, nextpnr, Verilator, GHDL, openFPGALoader, all in one download, no root): <https://github.com/YosysHQ/oss-cad-suite-build/releases>. Gowin support in the open tools is Project Apicula: <https://github.com/YosysHQ/apicula>.
- **Loading the board:** openFPGALoader, <https://github.com/trabucayre/openFPGALoader>. On Linux it needs one `udev` rule so a normal user may open the board's USB chip (an FTDI FT2232, ID 0403:6010): `SUBSYSTEM=="usb", ATTR{idVendor}=="0403", ATTR{idProduct}=="6010", MODE="0666"` in `/etc/udev/rules.d/`. Then `openFPGALoader -b tangnano20k file.fs` loads into the chip's RAM (lost at power-off).
- **Cores looked at or used:** NextNano, a Spectrum Next on this board (GPL-3): <https://github.com/RetroSilicon/NextNano>; T80 Z80: <https://github.com/mist-devel/T80>; JT49 sound: <https://github.com/jotego/jt49>.
- **Our builds:** `node fpga/build/build.mjs tp 2` builds test-pattern mode 2 (modes 0 to 4) and `node fpga/build/build.mjs sd` the SDRAM tester; the bitstreams land in `out/fpga/build/`. The Verilator tests are `tests/fpga-*.mjs`, run by `node tests/run.mjs`.

## Reading order
1. This page. 2. `docs/FPGA_ARCHITECTURE.md` sections 0, 4 and 5. 3. `fpga/PLAN.md`. 4. `fpga/QUESTIONS.md`.
5. `docs/HANDOFF_FPGA.md` (written for the agent that continues the work; the most compact status).
