# The FPGA part: an overview

Written 2026-12-18 for someone new to the project; updated at the end of every FPGA step (`fpga/PLAN.md` section 5). It is a map, not a spec: each section says where the detail is.
Nothing here has run on a board. Everything so far is simulation, synthesis and place and route.

## What we are trying to do
The TS2068 Hardware Lab is a browser simulator of a stock TS2068 plus invented extras (faster CPU, more memory, a
second video chip "SCLD 2", sprites, a drawing engine, DMA, a second AY). The simulator is where the ideas are tried.
The FPGA work asks: **could this machine be built in an FPGA?** The first target is a stock 2068 at normal speed on a
monitor; the extras come after (`fpga/PLAN.md` section 7).

The chosen board is the **Tang Nano 20K** (Gowin GW2AR-18: 20,736 four-input LUTs, 46 block RAMs, 8 MB SDRAM, HDMI
socket, microSD; about US$30). Why this board and not two others: `docs/FPGA_BOARD_CHECK.md`. The board has not
arrived (expected about 2027-01-08).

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
| F1b | A video test pattern (896 x 524 with 640 or 720 active, plus plain 640 x 480 and 720 x 480) and an SDRAM tester, each reporting on screen; the tester first run in simulation against a timing-checking SDRAM model | `fpga/figures/test-pattern.md`, `fpga/figures/sdram-tester.md` |

## What the numbers say so far
- NextNano as a whole is 11,643 LUT4, 5,778 registers and 36 of 46 block RAMs, 85% of the chip's slices.
- A stock-only machine needs about 5,000 to 5,500 logic cells of about 14,400 usable. The invented blocks need about
  6,000 to 8,800 more. So the spare room is 0 to 3,000 cells, and the ray and FILL ideas do not fit at the high end.
- The 28 MHz CPU clock is not the worry. The risk is the 112.5 to 141 MHz SDRAM and DVI clocks.
- The SDRAM tester reaches 128.7 MHz in Gowin and 104.9 MHz in the open tools, against a 112.5 MHz target.
- The GW2AR-18 has 48 hard 18 x 18 multipliers.
- All figures come from one placement seed and do not subtract the cost of the wrapper around each block.

## Decisions already made (owner)
GPL-3 is allowed for the repo (D15). NextNano's HDMI encoder is not used (non-commercial licence). Its SDRAM
controller may be used under GPL-3. T80 was licence-audited and is compatible. Keyboard: a wired Spectrum-style matrix
first, PS/2 as fallback, USB later. Details are in `fpga/DECISIONS.md` (F-0 to F-6).

## What is open
- **Design questions Q1 to Q7** from F1b (`fpga/QUESTIONS.md`): which video modes, the HDMI pin type, the PLL
  arrangement for 28.224 MHz, where the syncs sit, the TMDS clock channel, the SDRAM clock phase and whether 112.5 MHz
  is the SDRAM speed to design for. The builder assumed an answer for each so work could go on; none is decided.
- **The HDMI encoder:** hdl-util/hdmi (MIT or Apache-2.0, has audio, needs one new timing case) or our own DVI-only
  encoder. Decided at the end of F2, then confirmed by the owner. Nothing is synthesised yet.
- **T80 accuracy:** not yet compared with our Z80 (F2, next). Gowin counts 632 registers for it against 411 in the open flow, which is unexplained; F2 has a named part to find the cause.
- **F1b has had no Opus review yet.**

## What comes next
F2: run T80 against the 1,604 per-instruction test files our JavaScript Z80 passes, then ZEXDOC and ZEXALL, and sort
every difference by kind. F3: a trace compare between the JS machine and the HDL. F4: the stock SCLD and memory in
HDL, booting the stock ROM in simulation. F5: the Tang Nano design, ready to load. Then the board arrives and B1 to B4
check the monitors, the SDRAM and a stock 2068 at 1x on a real screen.

## Reading order
1. This page. 2. `docs/FPGA_ARCHITECTURE.md` sections 0, 4 and 5. 3. `fpga/PLAN.md`. 4. `fpga/QUESTIONS.md`.
5. `docs/HANDOFF_FPGA.md` (written for the agent that continues the work; the most compact status).
