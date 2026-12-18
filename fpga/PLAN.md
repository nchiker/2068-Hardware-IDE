# FPGA plan: from tools to a stock 2068 on the Tang Nano 20K

Written 2026-12-17 from the owner's decisions of that day. Nothing in it has been built. The design it builds is
`docs/FPGA_ARCHITECTURE.md` (the study), the board is `docs/FPGA_BOARD_CHECK.md`, the tools are `TOOLS.md`, and
decisions made along the way go in `DECISIONS.md`.

## 0. What this plan gets us
- **Without the board** (steps F0-F5): measured logic and block RAM figures in place of the study's guesses, an open Z80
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
| Orchestrator | Sonnet (the main session) | runs this plan step by step; starts builders, reviewers and escalations; keeps `docs/STATUS.md`; commits and pushes | make design decisions; it may suggest |
| Builder | Sonnet (agent) | writes HDL, test benches and scripts for one step's parts; runs the impacted tests once; writes a design question when it meets one | decide design questions; try a third fix |
| Designer and reviewer | Opus (agent) | **makes every design decision** (writes it in `DECISIONS.md` with the reason); the two reviews per step; the first diagnosis when a builder is stuck | rerun tests that passed |
| Escalation | Fable (agent) | the problems Opus could not settle (section 3) | routine work |

The owner authorised Opus and Fable agents for these roles on 2026-12-17. Anything else above Sonnet is asked first.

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
5. **Synthesis is not a test loop.** A block is synthesised once at the end of its part; the whole design is placed and
   routed once at the end of a step. Figures are saved with the commit (`figures/`) and never rebuilt from unchanged
   sources. A full place and route may take minutes; the 31-cell counter took 7 s.
6. **Review findings are fixed together,** then the impacted tests run once.
7. **On the board, one load per change.** Where possible the design reports its own result (a pass or fail colour, or
   numbers on the screen), so the owner looks once and says what they see.

## 3. When it is stuck: the ladder
**Stuck** means any of: the same test fails twice; a fix moves the failure somewhere else; timing does not close after
one change; a difference between HDL and JS that nobody can explain from the log; a tool error with no answer in the
tool's documents; or two reviewers who disagree.

1. **Builder (Sonnet)** stops and writes `stuck/<step>-<n>.md`: what fails, the log lines, what it tried, what it
   thinks. One page.
2. **Opus** reads it with the code and the log, and either names the cause and the fix, or decides the design
   question. One attempt. The builder applies it and runs the test once.
3. **Fable** gets the same page plus Opus's attempt if: Opus's fix failed, Opus says it is not sure, or the problem
   touches more than one block (clocks, the SDRAM, timing across the design). Fable's answer is applied the same way.
4. **The owner** hears of it only if Fable could not settle it, or the answer changes what the machine is (a feature
   dropped, a cost in money, a licence). It comes as: what is wrong, in plain words; the options; Fable's
   recommendation.

**Design questions** take the same path without the failed test: the builder writes the question, its options and
its suggestion; Opus decides; Fable only when Opus is unsure and the choice is expensive to undo (a clock scheme, the
memory arbiter, anything that costs over about 1,000 LUTs or a quarter of the block RAM).

## 4. Language, layout and licences
- **Our HDL: Verilog** (Verilog-2005 plus the SystemVerilog parts both Verilator and Gowin accept). Reused VHDL
  parts stay VHDL; for simulation they are converted once with GHDL (`DECISIONS.md` F-1).
- **Licences:** D15 in `docs/PROJECT_PLAN.md` and `README.md` here. Our files are MIT. Reused files sit in
  `vendor/<name>/` at a pinned commit, only the files used, with their licence and a row in `CREDITS.md`.
- **Layout:**

| Path | Holds |
|---|---|
| `rtl/` | our blocks, one module per file |
| `vendor/` | reused cores (T80, JT49, the SDRAM controller, the HDMI encoder) |
| `sim/` | Verilator test benches and the trace compare |
| `boards/tangnano20k/` | the top level, pins (`.cst`), timing (`.sdc`), the Gowin build script |
| `figures/` | synthesis and timing reports kept as short Markdown tables, one per block or build |
| `stuck/` | the ladder's pages (kept: they are the record of what was hard) |
| `DECISIONS.md` | each design decision: what, why, who (Opus, Fable or owner), date |

- The HDL tests are Node scripts in `tests/` (`fpga-*.mjs`) that build and run the Verilator benches, so one command
  runs everything as today. They are skipped, with a message, when Verilator is not installed.

## 5. Steps without the board

Each step follows the project's flow: one builder runs the parts straight through, committing and pushing each part
when its tests pass; an Opus review mid-step and at the end; one STATUS line per part, other docs at the end.

### F0. The open tools (a short step, no review)
- Unpack the OSS CAD Suite into `~/Applications` (Verilator, iverilog, Yosys, nextpnr with Apicula, the GHDL plugin).
  No root. Record versions in `TOOLS.md`.
- Check: the counter from `TOOLS.md` built with Yosys and nextpnr as well, and a one-line Verilator bench.

### F1. Measure what exists
- **NextNano:** clone outside the repo, build with `gw_sh nextNano.tcl`. If Gowin 1.9.11.03 refuses it, the owner is
  asked to download 1.9.12.03 (the version it was tested on). Record LUTs, registers, block RAM, multipliers per
  module and whether 140 and 28 MHz meet timing (`figures/nextnano.md`).
- **Alone, for the GW2AR-18, in Gowin and in Yosys:** T80 (plain), JT49 (one, and two), NextNano's SDRAM controller
  and HDMI encoder. `figures/cores.md`.
- Check T80's licence (thought to be BSD-style, not checked) and each candidate's.
- Write the measured figures into `docs/FPGA_ARCHITECTURE.md` 4.1 beside the guesses, marked measured (V).
- Also settles the datasheet question left open by `docs/STUDY_RAY_AND_FILL.md`: does the GW2AR-18 have multipliers.

### F2. The Z80 core against ours
- A Verilator bench drives T80 with the 1,604 per-instruction vector files our JS Z80 passes (`tests/z80-vectors.mjs`):
  registers, memory, ports and every T-state on the bus. Then ZEXDOC and ZEXALL (`tests/zex.mjs`).
- Output: pass counts, and a list of differences grouped by kind (flags, MEMPTR, bus timing, interrupt timing).
- **Decision point (Opus, then the owner):** Opus recommends the reuse list (T80 or a fix of it; the SDRAM
  controller; HDMI; JT49) from F1 and F2. The owner confirms it in plain terms (what is reused, what licence that
  brings, what we write).

### F3. The trace compare (the backbone)
- A Node tool runs the JS machine (`core/`) and writes a cycle trace: bus address, data, pins, and a few chosen
  signals. The Verilator bench writes the same format. A compare prints the first difference as section 2 rule 1 says.
- Used by every later step. Its own test: a deliberate one-cycle change must be found and reported correctly.

### F4. Stock SCLD and memory in HDL (simulation only)
- Parts: the memory map and banking (ports `$F4`, `$FF`), the stock display (fetch, attributes, flash, border, the
  modes), contention, the interrupt, keyboard and `$FE`, the AY port pair (with JT49 if chosen).
- Check: boot the stock ROM in Verilator to the copyright screen; the frame must match the simulator's pixel for
  pixel, and the trace must match through boot. Then a short subset of the program set.
- The first real figures for our own blocks (`figures/stock.md`).

### F5. The Tang Nano 20K design, ready to load
- Clocks: 28.224 MHz from the 27 MHz crystal through both PLLs (28.200 MHz with one, as a fallback); the 140-odd MHz
  SDRAM clock. The DVI output at 896 x 524.
- The stock machine from F4 on the reused SDRAM controller, the ROM images loaded at power-on (how: an Opus decision;
  the BL616 or flash).
- A separate test-pattern design for B2, and a separate SDRAM tester for B3, each reporting on screen.
- Check: all three build and meet timing. `figures/tangnano20k.md`. Not loaded into a board.

## 6. Steps with the board (when it arrives)
Each says exactly what the owner does and what they should see.

- **B1. Bring-up:** load ZXnano (a ready bitstream) to check HDMI, the SD card and a USB keyboard on the owner's monitors.
  Install Gowin's programmer access (USB permission rule; the owner runs one command).
- **B2. Monitors:** the test pattern at 896 x 524, 60.11 Hz (and 60.06 Hz), then 640 x 480 and 720 x 480, on every screen
  the owner has. Risk 2 in the study. A screen that refuses is noted, not fixed, until Opus decides.
- **B3. SDRAM:** random access time and row-change cost measured by the tester, shown on screen. Settles how many waits
  4x and 8x need on this board (study 4.3) and the 8-column buffer question in `docs/STUDY_RAY_AND_FILL.md`.
- **B4. Stock 2068 at 1x:** the F5 design. Boot to the copyright screen, type at BASIC, then programs from the set.

## 7. Later steps (outlined; each gets its own plan when reached)
L1 SCLD 2 display and windows · L2 sprites · L3 the engine and watch (the largest block, study risk 4) · L4 doors and
register ports · L5 DMA and storage link · L6 the second AY · L7 2x, then 4x and 8x with the waits B3 measured.
Each block ships with what `CLAUDE.md` asks of a device (an FPGA note, a demo, a speed test), now with measured figures.
The ray and FILL ideas (`docs/STUDY_RAY_AND_FILL.md`) wait for L3's figures.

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
- **Recorded** in `DECISIONS.md`, and the study (`docs/FPGA_ARCHITECTURE.md`) is corrected in the same step.

## 9. When the orchestrator stops
For an owner decision; when the ladder reaches the owner; when a step needs the board or the owner's hands; or if
`programs` or `rom-compare` stop matching stock (only a section 8 change touches `core/`, and never stock behaviour).
At each step's end it gives the owner three lines: what was shown, what is next, anything needed from them.

## Not settled here
- Whether the ROM images load through the BL616 or the board's flash (F5, Opus).
- How keys reach the machine on the board: the BL616's USB keyboard firmware was seen, not tried.
- Gowin's programmer on this Linux: not tried.
