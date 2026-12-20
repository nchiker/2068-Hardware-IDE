# SCLD 2 drawing engine core, built alone (F-66 to F-72)

Ours. Brief `fpga/ENGINE_BRIEF.md`; source `fpga/rtl/scld2/` (`scld2_front`, `scld2_engine`, `scld2_rect`, `scld2_line`, `scld2_point`, `scld2_pace`); wrapper, constraints and script `fpga/figures/src/w_engine.v`, `engine.cst`, `scripts/engine_gowin.*`, `scripts/engine_build.mjs`; tests `tests/fpga-engine.mjs` (`ref`, `unit`, `plant`), parts 0 to 3 in commits d8ec93d, b75b68e, 377b1c1, 4936c35 (mid review), 2ba1d52. Cell, register and block RAM figures are in `fpga/figures/budget-by-module.md` (the one home of the numbers; section "Engine core alone"); this note holds what is not a cell count.

## What is in the FPGA
- **Front** (`scld2_front`): the register pair `$50`/`$51` and the two parameter sets (2 x 32 bytes, RAM16), the window records (8 x 16 bytes, RAM16), the waits of JS `waitFree`, `$52` status and commands, `$56`/`$57` answers, the start and go pulses, the window sweep after a mode write. **Engine** (`scld2_engine`): the load sequence, the box and colours, the cursor bytes, the answers, the command sequencer, the port mux. **Rectangle mover** (`scld2_rect`): fills (words, odd halves, covered words), copies (the whole path through a two-word funnel with pieces, the 16-colour pixel path, record copies), scroll. **Line machine** (`scld2_line`) and **point unit** (`scld2_point`, one-entry write-back record cache). **Pacing** (`scld2_pace`): the debt of 252 S - 125 k and the busy bit.
- **Outside parts:** none in this build. In the machine: the SDRAM (the engine's picture words, one request at a time, writes posted), the record RAM (18 bits x 8,192, ports `r_*`), the covered map (4,096 x 1, port `c_*`). Not built and not measured here: records 6 to 9 block RAM, the covered map's RAM and recompute, the SDRAM controller's burst and arbiter, the step into the SDRAM clock (F12).
- **Block RAM and SDRAM used here: none** (the measured build has the two front RAMs as RAM16, no block RAM, no DSP, no multiplier: the only `*` in the source is the constant lane index `8*l` of a loop in `scld2_rect`, which elaborates to wiring). The machine adds the records and covered map RAMs and the port.

## Timing (V, one run, one seed; Gowin 1.9.11.03, `GW2AR-LV18QN88C8/I7`, top `w_engine`, 35.431 ns)
- Fmax of `clk` **44.235 MHz** (27 logic levels on the worst path); worst setup slack **12.824 ns**, worst hold slack **0.317 ns**; 0 setup and 0 hold violations. The worst setup path starts in `u_engine/u_rect/cur_0` and ends in the rectangle mover's state register (`st_2`), 22.572 ns of data delay.
- **Slack at the SDRAM clock, 8.858 - 1000 / Fmax (C): -13.75 ns.** The engine is a `clk_mach` (28.224 MHz) block, not a `clk_sd` one; the figure says only that the engine as written could not run at the SDRAM's own period. Whether a pipelined engine could is not designed.
- Inside a whole machine (packing and routing at 12,000+ cells) the engine's Fmax is not measured (U); at 28.224 MHz the engine alone has 12.8 ns spare.

## Throughput (Verilator, seed 1, 1,030 commands; clocks a slot, paced rate 2.016; `out/fpga/engine/unit1/table.txt`)
Model A (zero wait: `m_ack` with `m_req`, `m_rvalid` the next clock), average over each kind's commands that have work; "late" = busy of the RTL longer than P (R > P):

| Kind | Model A clocks a slot | Late of the kind's commands | Model C (4 clocks a job) clocks a slot | Late |
|---|---|---|---|---|
| 1 clear | 1.41 | 1 of 42 | 2.91 | 42 of 42 |
| 2 scroll | 1.99 | 42 of 81 | 3.49 | 81 of 81 |
| 4 box | 1.37 (worst command 59.75) | 23 of 95 | 2.91 | 94 of 95 |
| 5 copy | 2.20 | 87 of 130 | 4.24 | 130 of 130 |
| 7 line | 6.47 | 51 of 51 | 9.36 | 51 of 51 |
| 8 point | 23.39 | 70 of 70 | 26.26 | 70 of 70 |

Model B (random stalls) lies between: kind 1 2.17, 2 3.04, 4 2.17, 5 3.82, 7 8.59, 8 25.41. The pass rule of brief 4.6 (model A; kinds 1, 2, 4, 5 with P of at least 256, at least 8 words a row, no covered cell): **101 commands to which it applies, 0 late.** The unit prints, for each kind, how many commands had P compared exactly (run fell before busy) and the split of the late ones (empty, covered, pixel path, small P, other).

## The late cases (known differences, not fixed here)
- **D1** clipped line steps cost a clock each and the simulator charges nothing. **D2** covered words in fills and copies likewise. **D3** the command overhead (up to about 40 clocks) is longer than P for tiny commands: a point is P 3 to 7, the RTL takes 18 to 43 clocks (table: kind 8, all 70 late); busy runs long by up to about 1.4 us, shorter than one `OUT` at 1x. **D4** with model C, lines in 256 colours run about twice their paced time unless the controller combines byte writes into one word (kind 7 model C 9.36 against 2.016 a slot).
- **D5 (mid review I6): throughput is below the brief's table**, and no speed work was done in part 3. Measured: whole-path copy 5 clocks a word (table 2), 16-colour pixel copy 5 a pixel (brief 4; was 6 or 9 before part 3 folded `X_NEXT` into `X_WR`), record copy 3 a cell (2), covered fill 3 a word (1), `m_ack` of the last request to `run` low 6 to 7 clocks (4). A table-speed engine would add about 50 to 150 cells (I, estimate, nothing built). The measured E_core is not within 200 cells of either threshold (see the budget table section), so D5 does not change the reading.
- **D6 (part 3):** the `slot_v` output is registered, one clock after `m_ack` (M1); the bench's tally and the pacing both take it from the register.

## Mark of each claim
Built and tested against `core/scld2.js` in Verilator (V): the front, pacing, rectangle mover, line and point, all kinds, 3 memory models, 18 planted faults and a lost write found. Measured alone in Gowin (V): the figures of the budget table's section and the timing above. Not designed or not measured (U): everything in the "outside parts" paragraph, the engine inside the machine, power, commands 3, 6, 9, 10, 11 and the questions, the CPU wait path in the T80 clock stop.

## Three forms
Browser: built (`core/scld2.js`, `tests/scld2-*.mjs`). Pi 400: the lab runs on one (card release 1); the engine there is not tried on a Pi 400. FPGA: measured alone, not on a board, and **over the budget** (see the budget table section). Demo and speed test: the engine's lab demos (`demos/video.bas`) and `tests/scld2-*-speed.mjs` stand; this step's speed test is the table above; the FPGA demo comes with stage A.

## What the figure measures (end review)
The figure is the cost of this RTL, not of the function: `scld2_rect` computes every clip, cell address and column sum with its own adder, in parallel, each used about one clock a command. Gowin synthesis-only knock-out runs and the trims that follow from them are in `fpga/ENGINE_END_REVIEW.md` (I4): trimming the present RTL leaves the core over 2,200 (I), so the reading stands; the re-architecture is `fpga/NEXTNANO_METHODS.md`.

## The fit study's range for the core
The study's section 8 gives the core 1,100 to 1,900; its own row E items give 860 to 1,410 and the brief 800 to 1,300. The measured figure is far outside all three. The study's row stays the estimate it was.
