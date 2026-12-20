# FPGA plan: from tools to a stock 2068 on the Tang Nano 20K

Written 2026-12-17 from the owner's decisions of that day. Nothing in it has been built. The design it builds is
`docs/FPGA_ARCHITECTURE.md` (the study), the board is `docs/FPGA_BOARD_CHECK.md`, the tools are `TOOLS.md`, and
decisions made along the way go in `DECISIONS.md`.

## 0. What this plan gets us
- **Without the board** (steps F0-F5, with F1b): measured logic and block RAM figures in place of the study's guesses, an open Z80
  core shown to match our own Z80 cycle for cycle (or the known differences listed), the stock SCLD and memory in HDL
  booting the stock ROM in simulation, and a Tang Nano 20K design that builds, meets timing and is ready to load.
- **With the board** (steps B1-B4): the board, monitors and SDRAM checked; a stock 2068 at 1x on a monitor.
- **After that** (L1-L7, outlined only): SCLD 2, sprites, engine, doors, DMA, the second AY and the faster speeds,
  one step each, same flow.

## 1. Roles (owner, 2026-12-17)
The owner is not an FPGA expert. So:

| Who | Model | Does | Does not |
|---|---|---|---|
| Owner | | sets goals; decides what touches values (licences, money, what the machine should be); plugs things in and looks at monitors | pick between technical options. When a question reaches the owner it comes in plain words, with a recommendation and what each answer costs |
| Orchestrator | Sonnet (the main session) | runs this plan step by step; starts builders, reviewers and escalations; keeps `docs/STATUS.md` | make design decisions; it may suggest |
| Builder | Sonnet (agent) | writes HDL, test benches and scripts for one step's parts; runs the impacted tests once; commits and pushes each part when its tests pass (as `CLAUDE.md` says); writes a design question when it meets one | decide design questions; try a third fix |
| Designer and reviewer | Opus (agent) | **makes every design decision** (writes it in `DECISIONS.md` with the reason); the two reviews per step (by a fresh Opus agent, never the one that made the decision being reviewed); the first diagnosis when a builder is stuck | rerun tests that passed |
| Escalation | Fable (agent) | the problems Opus could not settle (section 3) | routine work |

The owner authorised Opus and Fable agents for these roles on 2026-12-17 (recorded as F-4 in `DECISIONS.md`). Anything else above Sonnet is asked first.

**Words used here** (for the owner): *LUT* = one small logic gate-block of the chip; *block RAM* = the chip's built-in memory; *PLL* = a part that makes a new clock from the 27 MHz one; *place and route* = the tool that fits the design onto the chip; *meets timing* = every signal arrives in time at the chosen clock; *bitstream* = the file that is loaded into the chip.

**How it runs:** an agent cannot start other agents, so the orchestrator is the main Claude Code session switched to
Sonnet (`/model sonnet`), in default permission mode (auto mode refuses builder agents). It starts each agent with the
model named in the table. Routine reading of long logs may go to Haiku.

## 2. No long retest cycles
This has stalled other projects. The rules:

1. **One run tells you why.** Every comparison test prints the *first* point where the HDL and the JS core differ:
   the cycle, the bus (address, data, pins) and the registers on both sides, and the 20 cycles before. Nobody reruns
   a test to find out what went wrong; they read the log.
2. **Two strikes.** A builder that has a test fail gets one fix, with a written diagnosis first ("it fails because...").
   If the same test fails again, the builder stops. There is no third try by the same model: it goes up the ladder
   (section 3).
3. **Fast tests.** Each block's test bench in Verilator should run in under 30 s. Slow ones (booting the ROM in
   simulation, ZEXALL) run once at the end of a step, and only when their inputs changed.
4. **Impacted only, run once.** The HDL tests join `node tests/run.mjs`, which skips a test whose files are unchanged.
   Reviewers and the orchestrator read the logs; nobody reruns what passed. (This is the project's existing rule.)
   A test that cannot run (a tool missing) exits 77; `tests/run.mjs` reports it as NOT RUN, records nothing and does not count it as a failure, so it is never cached as passed. Each `fpga-*` unit lists `fpga/rtl`, `fpga/sim`, `fpga/vendor/<x>` and `fpga/tools.lock` among its inputs (and `core/` where it compares against the JS machine), so a changed `.v`, `.vhd`, `.cpp` or tool version reruns it. Slow units (the vectors, ZEXALL, the ROM boot, synthesis) are marked step-end and run by name once; ZEXALL takes 444 s in JS and may take an hour or more in Verilator (not measured), so it runs once at the end of F2.
5. **Synthesis is not a test loop.** A block is synthesised once at the end of its part; the whole design is placed and
   routed once at the end of a step. Figures are saved with the commit (`figures/`) and never rebuilt from unchanged
   sources. A full place and route may take minutes; the 31-cell counter took 7 s.
6. **Review findings are fixed together,** then the impacted tests run once.
7. **On the board, one load per change.** Where possible the design reports its own result (a pass or fail colour, or
   numbers on the screen), so the owner looks once and says what they see.

## 3. When it is stuck: the ladder
**Stuck** means any of: the same test fails twice; a fix moves the failure somewhere else; timing does not close after
one change; a difference between HDL and JS that nobody can explain from the log; a tool error with no answer in the
tool's documents; or two reviewers who disagree. ("A fix moves the failure" means the same bench or block; F2's
difference list shrinking is progress, not a strike.)

1. **Builder (Sonnet)** stops and writes `stuck/<step>-<n>.md`: what fails, the log lines, what it tried, what it
   thinks. One page.
2. **Opus** reads it with the code and the log, and either names the cause and the fix, or decides the design
   question. One attempt. The builder applies it and runs the test once.
3. **Fable** gets the same page plus Opus's attempt if: Opus's fix failed, Opus says it is not sure, or the problem
   touches more than one block (clocks, the SDRAM, timing across the design). Fable's answer is applied the same way. **One attempt only:** if Fable's fix also fails, the step stops and the owner gets the three lines of section 9.
4. **The owner** hears of it only if Fable could not settle it, or the answer changes what the machine is (a feature
   dropped, a cost in money, a licence). It comes as: what is wrong, in plain words; the options; Fable's
   recommendation.

**Design questions** take the same path without the failed test: the builder writes the question, its options and
its suggestion; Opus decides; Fable only when Opus is unsure and the choice is expensive to undo (a clock scheme, the
memory arbiter, anything that costs over about 1,000 LUTs or a quarter of the block RAM).

## 4. Language, layout and licences
- **Our HDL: Verilog** (Verilog-2005 plus the SystemVerilog parts both Verilator and Gowin accept). Reused VHDL
  parts stay VHDL; for simulation they are converted with GHDL (`DECISIONS.md` F-1). The converted file is regenerated by the build script
  whenever the VHDL hash changes, kept in `out/`, never committed. Because Verilator then tests GHDL's output while Gowin
  builds the original VHDL, a short ROM-boot trace is also run on the Gowin post-synthesis netlist after F2's decision
  point, or the difference is written down as a known gap.
- **Licences:** D15 in `docs/PROJECT_PLAN.md` and `README.md` here. Our files are MIT. Reused files sit in
  `vendor/<name>/` at a pinned commit, only the files used, with their licence and a row in `CREDITS.md`, and a
  `SOURCE.md` (URL, commit, files, licence); our changes to them are kept as patch files, not edits in place. Gowin
  primitives only (rPLL, OSER10, ELVDS and the like), **no encrypted Gowin IP**: D15 needs full source and no locked
  bitstreams. Gowin EDA Education is for non-commercial use. ZXnano (bitstream only) and ZEX (GPL-2.0, fetched at test
  time) are never put in the repo or shipped.
- **Layout:**

| Path | Holds |
|---|---|
| `rtl/` | our blocks, one module per file |
| `vendor/` | reused cores (T80, JT49, the SDRAM controller, the HDMI encoder) |
| `sim/` | Verilator test benches and the trace compare |
| `boards/tangnano20k/` | the top level, pins (`.cst`), timing (`.sdc`), the Gowin build script |
| `figures/` | synthesis and timing reports kept as short Markdown tables, one per block or build; each says tool, version, commit, settings and V/C/I marks (Gowin's timing report is what counts) |
| `fpga/tools.lock`, `fpga/tools.mjs` | pinned tool versions; one helper that finds the tools (`FPGA_TOOLS` overrides the path) |
| `stuck/` | the ladder's pages (kept: they are the record of what was hard) |
| `DECISIONS.md` | each design decision: what, why, who (Opus, Fable or owner), date |

- The HDL tests are Node scripts in `tests/` (`fpga-*.mjs`) that build and run the Verilator benches, so one command
  runs everything as today. They are skipped, with a message, when Verilator is not installed.

## 5. Steps without the board

Each step follows the project's flow: one builder runs the parts straight through, committing and pushing each part
when its tests pass; an Opus review mid-step and at the end; one STATUS line per part, other docs at the end. **The end-of-step docs include `docs/FPGA_OVERVIEW.md`** (what is done, the numbers, what is open, what is next): a step is not finished until it is current (owner, 2026-12-18).

### F0. The open tools (setup, not a step: no reviews)
- Download `oss-cad-suite-linux-x64-<date>.tgz` from the YosysHQ/oss-cad-suite-build releases into a new empty folder,
  unpack to `~/Applications/oss-cad-suite` (no root). Do not source its `environment` file in `.bashrc` (its library
  paths can clash with the `gw_sh` wrapper); tests call `bin/` through `fpga/tools.mjs`. Record versions in
  `fpga/tools.lock` and `TOOLS.md`.
- Check each tool: `verilator --version` and a built bench, `iverilog -V`, `yosys -V`, `ghdl --version`,
  `yosys -m ghdl`, `gowin_pack`, `openFPGALoader --list-boards | grep tangnano20k`.
- Check: the `TOOLS.md` counter through `synth_gowin`, `nextpnr-himbaechel --device GW2AR-LV18QN88C8/I7
  --vopt family=GW2A-18C` (Apicula's route; there is no `nextpnr-gowin`) and `gowin_pack`; compare with Gowin's own
  figures; then check `gw_sh` still works. This becomes `tests/fpga-tools.mjs`.

### F1. Measure what exists
- **NextNano:** clone outside the repo, build with `gw_sh nextNano.tcl`. If Gowin 1.9.11.03 refuses it, the owner is
  asked to download 1.9.12.03 (the version it was tested on). Record LUTs, registers, block RAM, multipliers per
  module and whether 140 and 28 MHz meet timing (`figures/nextnano.md`).
- **Alone, for the GW2AR-18, in Gowin and in Yosys:** T80 (plain), JT49 (one, and two), NextNano's SDRAM controller
  and HDMI encoder. `figures/cores.md`.
- Check T80's licence (thought to be BSD-style, not checked) and each candidate's.
- Write the measured figures into `docs/FPGA_ARCHITECTURE.md` 4.1 beside the guesses, marked measured (V).
- Also settles the datasheet question left open by `docs/STUDY_RAY_AND_FILL.md`: does the GW2AR-18 have multipliers.

**F1 done (2026-12-18).** Measured figures are in `figures/nextnano.md` and `figures/cores.md` and in `docs/FPGA_ARCHITECTURE.md` 4.1, with a design budget. Findings: NextNano's 28 MHz slack is a half-cycle path, not a CPU limit (our rule: no half-cycle paths); budget with Gowin's figures as LUT + ALU + 6 x RAM16 plus block RAM; the SDRAM controller placed and routed in Gowin (met, small margin, `stuck/F1-1.md` resolved by Opus); T80's licence audited (BSD-style, compatible; the 2026 fixes have no separate grant); NextNano's HDMI encoder is excluded (F-6) and candidates are listed in `cores.md`.

### F1b. The test pattern and the SDRAM tester (moved up)
- These two small designs do not depend on F2-F4, and monitor acceptance is the study's second risk (its answer could
  change the clock plan). Build both here (`figures/` for each) so B2 and B3 can run the day the board arrives. The
  SDRAM tester is first run in Verilator against an SDRAM model.

### F2. The Z80 core against ours
- Every vector sets all registers first, including MEMPTR, Q, P, EI and R, and compares the bus per T-state. So F2
  adds a register-load port used only by the bench (a separate patch, never part of a build), and fixes which clock edge
  samples each T-state. Node converts the vector JSON to a simple format the bench reads; the bench traps the CP/M call
  at PC=5 as `tests/zex.mjs` does.
- A Verilator bench drives T80 with the 1,604 per-instruction vector files our JS Z80 passes (`tests/z80-vectors.mjs`):
  registers, memory, ports and every T-state on the bus. Then ZEXDOC and ZEXALL (`tests/zex.mjs`). F2 passes when every
  vector has run and every failure is sorted into a kind of difference, not when T80 matches 100%.
- Output: pass counts, and a list of differences grouped by kind (flags, MEMPTR, bus timing, interrupt timing).
- **Register-count gap (owner, 2026-12-18):** Gowin counts 632 registers for T80 and the open flow 411 (`figures/cores.md`). A named part of F2: find the cause (a configuration difference, or the tools counting differently), write the diagnosis, and correct any figure in `docs/FPGA_ARCHITECTURE.md` 4.1 that rests on it. Not left to the end-of-step review.
- **Decision point (Opus, then the owner):** Opus recommends the reuse list (T80 or a fix of it; the SDRAM
  controller; HDMI; JT49) from F1 and F2. **Decision needed: the HDMI encoder** (NextNano's is excluded, F-6): hdl-util/hdmi (MIT or Apache-2.0, with audio, needs one new 896x524 timing case) or our own DVI-only encoder; candidates and unknowns in `figures/cores.md`. The owner confirms it in plain terms (what is reused, what licence that
  brings, what we write).

### F3. The trace compare (the backbone)
- A Node tool runs the JS machine (`core/`) and writes a cycle trace: bus address, data, pins, and a few chosen
  signals. The Verilator bench writes the same format. A compare prints the first difference as section 2 rule 1 says. The trace hooks the bus from outside `core/` (as the slot-count tool does). Level: the CPU bus per T-state with wait ticks, the interrupt time and port writes; the display is compared as frame pixels, because the JS core takes contention from a table (`core/contention.js`), not from a cycle-by-cycle fetch.
- Used by every later step. Its own test: a deliberate one-cycle change must be found and reported correctly.

### F4. Stock SCLD and memory in HDL (simulation only)
- Parts: the memory map and banking (ports `$F4`, `$FF`), the stock display (fetch, attributes, flash, border, the
  modes), contention, the interrupt, keyboard and `$FE`, the AY port pair (with JT49 if chosen).
- **When HDL and JS disagree on stock behaviour,** the Technical Manual, the `docs/ACCURACY.md` marks and the `probes/` results decide, not the JS core. Any change to `core/` is its own part, runs `programs` and `rom-compare`, and is a stop (section 9).
- Check: boot the stock ROM in Verilator to the copyright screen; the frame must match the simulator's pixel for
  pixel, and the trace must match through boot. Then a short subset of the program set.
- The first real figures for our own blocks (`figures/stock.md`).

### F5. The Tang Nano 20K design, ready to load
- **The builder's spec is `F5_BRIEF.md` (Opus, 2026-12-19, decisions F-43 to F-51); where it and the items below differ, the brief wins.**
- Clocks: **decided in `DECISIONS.md` F-37 (2026-12-19), which replaces the rest of this item where they differ** (machine clock = SDRAM clock / 4 from one PLL; 28.224 MHz from the board's MS5351 if the owner's test passes; the two-PLL cascade waved on the board). As first planned: 28.224 MHz from the 27 MHz crystal through both PLLs (28.200 MHz with one, as a fallback); the 141.12 MHz clock is the DVI bit clock (5 x the pixel clock), not an SDRAM clock; the SDRAM clock comes from an
  output of the same two PLLs (no PLL is spare, `docs/FPGA_BOARD_CHECK.md`), and F5 names which one. The DVI output
  at 896 x 524.
- **Keys: reviewed in `DECISIONS.md` F-41 (2026-12-19): membrane first, PS/2 second, USB by a host in the FPGA third; not the onboard BL616. As first written (owner, 2026-12-18):** a wired Spectrum-style matrix keyboard is primary; PS/2 is the fallback. Matrix: 13
  wires straight to the header (8 rows driven from A8-A15, 5 data lines with pull-ups), no shifter, no protocol; the pin
  list is NextNano's (`docs/` there; GPL-3, we take the pins and idea, not the code) and is checked against our own
  pinout here, since NextNano's design also uses HDMI, SDRAM and SD. Our scanner is a few lines of Verilog. The new
  keys (`$20-$25`) have no place on a plain membrane: they come from PS/2 or are left out until decided. Fallback: PS/2
  through the level shifter (the board check's second route now). Neither has been designed or tried; B4 needs typing,
  so this is settled in F5, not left open.
- The SDRAM controller and arbiter boot the stock ROM in Verilator with an SDRAM model before F5 counts as done.
- The stock machine from F4 on the reused SDRAM controller, the ROM images loaded at power-on (how: an Opus decision;
  the BL616 or flash).
- A separate test-pattern design for B2, and a separate SDRAM tester for B3, each reporting on screen.
- Check: all three build and meet timing. `figures/tangnano20k.md`. Not loaded into a board.

### F6. Sound over the HDMI cable (added 2026-12-19, owner)
- The owner reversed F-19 question 2: sound through the monitor or TV is wanted (end users own one; the board's speaker socket is a 1.25 mm 2-pin). **Spec: `F6_BRIEF.md` (Opus, decision F-52).** Our own data-island encoder beside the unchanged I2S amplifier path, 44.1 kHz 16-bit stereo, N 6272 / CTS 31,360, the machine's own 896 x 524 raster with VIC 0, three test-pattern bitstreams with a tone as screen controls, a report line, one owner listening sitting. Two Opus reviews as every step.

## 6. Steps with the board (when it arrives)
Each says exactly what the owner does and what they should see.

- **B1. Bring-up:** load ZXnano (a ready bitstream) to check HDMI, the SD card and a USB keyboard on the owner's monitors.
  Plan A for loading the board is openFPGALoader (it lists the `tangnano20k` board); Gowin's programmer is the fallback. The USB permission rule is one udev line the owner runs (written out here when B1 is reached). Whether ZXnano's USB keyboard needs the BL616 companion firmware is checked first: writing that firmware is an owner decision and needs a recovery note.
- **B2. Monitors:** the test pattern at 896 x 524, 60.11 Hz (and 60.06 Hz), then 640 x 480 and 720 x 480, on every screen
  the owner has. Risk 2 in the study. A screen that refuses is noted, not fixed, until Opus decides.
- **B3. SDRAM:** the chip's smallest passing tRCD, tRP and CAS latency (whole clocks, from the tester's sweeps), the clock-phase window and the capture point inside it, shown on screen (the tester's own clock counts are not figures of the chip). Settles how many waits
  4x and 8x need on this board (study 4.3) and the 8-column buffer question in `docs/STUDY_RAY_AND_FILL.md`.
- **B4. Stock 2068 at 1x:** the F5 design. Boot to the copyright screen, type at BASIC, then programs from the set.

## 7. Later steps (outlined; each gets its own plan when reached)
L1 SCLD 2 display and windows · L2 sprites · L3 the engine and watch (the largest block, study risk 4) · L4 doors and
register ports · L5 DMA and storage link · L6 the second AY · L7 2x, then 4x and 8x with the waits B3 measured.
Each block ships with what `CLAUDE.md` asks of a device (an FPGA note, a demo, a speed test), now with measured figures.
The ray and FILL ideas (`docs/STUDY_RAY_AND_FILL.md`) wait for L3's figures.

## 7b. Sizing rule (owner, 2026-12-20; decision in `DECISIONS.md`)
- A claim about fit, a ceiling, or buying a board rests on measured (**V**) figures. Estimates (**I**, **E**) may only choose what to measure next; any document that quotes one repeats its mark.
- `fpga/figures/budget-by-module.md` is the only budget table. Each step's builder adds its measured Gowin cells, registers, block RAM and slack there, in the same commit as the step.
- Other documents link to that table and do not copy its numbers.
- Every brief for new hardware gives a parts list: for each module its adders and widths, registers, RAMs and states, with a cell limit per module and a skeleton total. The skeleton (the fixed hardware, nothing pruned) is built alone in Gowin first. A module over its limit stops the step at that boundary (F-79; first used in `ENGINE2_BRIEF.md`).

## 8. When the hardware finds a better design (owner, 2026-12-17)
The simulator is not the master copy of the invented hardware. If building a block shows a better way to do it
(simpler logic, fewer RAM slots, easier timing, the same or more for programs), **the simulator changes**; the board is
not tied to a worse design to match it.

- **What may change:** only invented hardware (SCLD 2, sprites, engine, doors, DMA, storage, the second AY, speeds).
  **Never stock 2068 behaviour:** that stays as the real machine and the Technical Manual have it, and `programs` and
  `rom-compare` must still match stock afterwards.
- **Who decides:** the builder writes the proposal as a design question (what changes, why it is better, the cost in
  LUTs, block RAM and RAM slots, what 2068 software sees differently). Opus decides; Fable when it is expensive to undo
  (section 3).
- **The owner is asked** only if programs would see a difference that breaks existing software: our demos, the
  video and command ROMs, LeapNext (which uses SCLD 2), or the documented register map. The question comes with what
  breaks and what each software project would have to change.
- **Order:** the simulator change comes first, as its own part with its tests (`core/`, the device docs, the demos
  that use it), so the trace compare (F3) always compares against the agreed design. Then the HDL is matched to it.
- **Recorded** in `DECISIONS.md`, and the study (`docs/FPGA_ARCHITECTURE.md`) is corrected in the same step. The Pi
  form changes with the simulator: update `docs/PI_HARDWARE.md` and keep saying "not tried on a Pi 400".

## 9. When the orchestrator stops
For an owner decision; when the ladder reaches the owner; when a step needs the board or the owner's hands; or if
`programs` or `rom-compare` stop matching stock (only a section 8 change touches `core/`, and never stock behaviour).
At each step's end it gives the owner three lines: what was shown, what is next, anything needed from them.

## Not settled here
- Whether the ROM images load through the BL616 or the board's flash (F5, Opus).
- USB keys through the BL616's firmware were seen (NextNano uses FPGA-Companion), not tried; later, an owner decision.
- Gowin's programmer on this Linux: not tried.
