# F4: the stock machine in HDL (results)

Marks: V = measured here, once; C = consensus or arithmetic; I = inferred or our choice; U = unknown. Spec: `fpga/F4_BRIEF.md`. Decisions: `fpga/DECISIONS.md` F-25 to F-40.
Code: `fpga/rtl/stock/` (ours, MIT; JT49 is GPL-3.0 or later in `fpga/vendor/jt49/`, credited in `CREDITS.md`), bench `fpga/sim/machine/`, AY measurement `fpga/sim/ay/`.
Measured 2026-12-19 on the build machine. The unit table: "warm, alone" is one run of the unit by itself with the JS trace caches and the benches built (the build is not counted); "4 jobs together" is the same unit in one `node tests/run.mjs --all --jobs 4` run (the figures from the unit logs, so the rows a second there are lower: four benches share the machine). The unit limit of 30 s holds for the warm run alone, not under 4 jobs. The step-end rows below are cold-cache runs.

## What it is
The stock TS2068 in HDL: T80s (the F2 core, patch 0002 for IntAck) with the SCLD's clock stop (`ts_contend`), frame interrupt (`ts_irq`), ports (`ts_ports`: $FE keyboard, $F4, $FF, border,
speaker, MIC), memory map (`ts_mem`: display RAM 16K inside, the rest through a six-tick outside port), picture (`ts_video`, one pixel every 2 ticks, 896 x 262 columns by lines, blanking is F5's)
and the AY pair (`ts_ay` around JT49). One clock (28.224 MHz) with a `tick` enable. Simulation only; no board, no SDRAM, no monitor yet (F5). V
The Verilated bench (`machine_top`, `machine_bench.cpp`) runs it against a JS trace of our machine, row by row (every T-state, 8 ticks a row), with the interrupt, the clock stop, the keys and the sticks from the HDL.

## Tests (V, rows and records equal, RAM at the end equal, every frame pixel for pixel)
| Unit | What | Rows a side | Time, warm, alone | Time, 4 jobs together | Rows a second, alone / 4 jobs |
|---|---|---|---|---|---|
| fpga-stock-mem | memory map, paging, EXROM, outside latency 1 to 6, planted byte found | see the unit log | 23 s | 39 s | 105,000 / 66,000 |
| fpga-stock-contend | clock stops, paging under contention, stops from the HDL, planted stop found | see the unit log | 23 s | 35 s | 100,000 / 66,000 |
| fpga-stock-video | pictures (boot, border, flash, line modes), planted pixel found | see the unit log | 27 s | 43 s | 99,000 / 65,000 |
| fpga-stock-int | frame interrupt, F-29 window, 12-frame `intoff` scenario, planted interrupt found (6 frames) | 1.2 M (int-mix) | 26 s | 42 s | 100,000 / 66,000 |
| fpga-stock-keys | all 40 keys seen, speaker and MIC 40 changes equal | see the unit log | 9 s | 15 s | 99,000 / 64,000 |
| fpga-stock-ay | tones, noise, envelope (16 steps, sample for sample at EP 4), sticks; planted: a bench without the F-40 patch fails | see the unit log | 8 s | 12 s | 91,000 / 54,000 |
| **fpga-stock-boot** (step end) | 300 frames of boot, everything from the HDL; "Timex Computer" shown by the traced JS machine; frames 0 to 299 equal | 17,606,401 (1,777,646 records) | 204 s | 95,228 |
| **fpga-stock-programs** (step end) | hangman, androids, plot3d from snapshots (300 boot frames, keys, the tape, 50 more frames), 150 frames each | 8,803,148 each | 300 s in all (about 100 s each) | 91,000 to 95,000 |

Known T80 differences (the F3 list) in the boot run: K1 118,529 (carry 197,668), K2 1,722, K3 0, K4 0, K5 0, carry restarts 39,840. Programs: hangman K1 16,270, K2 1,632; androids K1 90, K2 5,568; plot3d K1 55,406, K2 1,295; K3 is 0 in all three,
so none was swapped. A unit is slower on a cold start because the JS trace cache is rebuilt after every `scenarios.mjs` change; the HDL bench runs about 95,000 to 105,000 rows a second alone. The units mem, contend, int and video each plant one difference (RAM byte, stop, interrupt, pixel) and find it at its row; ay plants a bench built without the F-40 patch and must see it fail; keys, boot and programs plant nothing. V

### How the program snapshots work (I)
`prog:<id>` (`scenarios.mjs`): the JS machine boots 300 frames, the tape (from `tests/programs`) is inserted, the keys J, SYMBOL SHIFT + P twice and ENTER type LOAD "", frames run until the tape has played and been quiet, the tape is
ejected, 50 frames run, and the machine runs on to the first instruction after T 48 of the frame (not halted). The trace starts there with the registers, the memory, the video and AY state of that machine; the bench loads the registers through the
bench-only register load, the RAM through the backdoor, the video and port state by preload and the AY registers by write strobes (`pl_ayw_*`; bench only, absent from a build). The frame's interrupt request is not carried over (T80 does not take an
interrupt that is already up at its first row, because its sampling is in the instruction before); the first row therefore starts after the request is taken or expired. I

## Size on the GW2AR-18 (V, one placement seed)
Whole machine, `ts_machine` as built (no TRACE_BENCH) inside `fpga/figures/src/w_stock.v` (inputs on one shift register, outputs registered and XOR-reduced to one pin; 67 + 64 registers of wrapper not subtracted), clock 28.224 MHz.
Gowin EDA 1.9.11.03 Education (`gw_sh`, GowinSynthesis then place and route), Slow 0.95 V 85 C C8/I7, scripts in `fpga/figures/src/scripts/stock_gowin.*` (run `node fpga/figures/src/scripts/stock_prep.mjs` first: it builds the T80 copy with patch 0002 and the JT49 copy with its patch under `out/fpga/` from the repo; the 1.9.11.03 run itself was made before the F-40 patch, which is one 5-bit register fed from 4 bits and was not re-run: I), commit of this file's parent 4c5a50f plus the F4 step-end changes.

| Measure | Gowin |
|---|---|
| Logic cells (LUT + ALU + 6 x RAM16) | **3,215** (3,011 LUT, 132 ALU, 12 RAM16) of 20,736 (16%) |
| Registers | **1,151** (1,149 logic, 2 I/O) of 15,750 (8%) |
| Block RAM | **9** of 46: 8 DPB (the display RAM, 2K x 8 each) + 1 pROM (T80's microcode, as in cores.md) |
| DSP | 0 |
| Fmax | **42.07 MHz** against 28.224 MHz required: met, slack 11.66 ns |
| Worst path | 23 levels, from T80's `MULU_Fakt1` register to the flag register `F_2` (inside the CPU, not in our blocks) |
| Place and route time | 5 s; the whole run (synthesis included) 34 s |

Open flow cross-check (Yosys 0.72+25 `synth_gowin`, whole wrapper, not placed): 3,673 LUT (LUT1 to LUT4), 1,090 wide-LUT muxes (MUX2_LUT5 to 8), 536 ALU, 939 flip-flops, 16 DPB (it maps the display RAM
to 16 half-size blocks where Gowin used 8). nextpnr was not run for this design. V

Each block alone (Yosys, one flatten each, so counts are LUT / ALU / flip-flops / wide muxes / DPB; Gowin's own per-block count was not taken):
| Block | Yosys | Brief's guess (I) |
|---|---|---|
| ts_vclock | 25 / 18 / 20 / 4 / 0 | about 25 cells |
| ts_contend | 27 / 30 / 6 / 6 / 0 | 40 to 80 cells |
| ts_irq | 15 / 0 / 1 / 3 / 0 | 10 to 20 cells |
| ts_ports | 153 / 0 / 21 / 94 / 0 | 50 + 40 cells |
| ts_mem (with the display RAM) | 86 / 0 / 41 / 13 / 16 | 100 cells + 8 block RAMs |
| ts_video | 76 / 48 / 71 / 21 / 0 | 200 to 320 cells |
| ts_ay (JT49 plus glue) | 335 / 136 / 310 / 25 / 0 | JT49 about 420 cells + 30 to 60 |

Read: the machine without T80 is smaller than guessed except `ts_ports` (the 40-key AND tree and read mux cost about 250 LUT + wide muxes, against about 90 guessed) and `ts_ay` (JT49 as vendored costs about 470 LUT + ALU here).
T80 is the bulk: 2,301 LUT, 99 ALU, 632 registers alone (`cores.md`). The wrapper's shift register and output XOR sit in every number. The ROM images (HOME 16K, EXROM 8K) and the RAM at $8000 to $FFFF are outside this build (F5: SDRAM or block RAM). I

## JT49 settings (V)
`jt49 #(.CLKDIV(3), .MUTE_NULL_PERIOD(0))`, `sel` 1, `clk_en` every 16 master ticks (so one JT49 divided clock is 1.764 MHz, tone period = 16 x TP of those, C). A tone period of 0 sounds as 1 (as ay.js).
Noise matches ay.js's m-sequence complemented, 719 of 719 and 700 of 700 bits (719 and 700 are what the unit counts; an earlier text said 720). The envelope period is 256 x EP on both sides and all 16 shapes have the same rise, fall and hold pattern. JT49 as upstream has 32 envelope steps
against 16 for the AY-3-8912 and ay.js (stuck page `fpga/stuck/F4-1.md`); decision F-40 cuts it to 16 with one patch (`fpga/vendor/jt49/patches/0001-eg-16-levels.patch`, applied to a copy in `out/fpga/jt49/`). With the patch the step is 2 x EP ticks on both sides and, at EP 4, all 16 shapes equal ay.js sample for sample over two periods from the second step on (V; one fixed lag of 1 tick); a bench built without the patch fails both checks. The volume curves are printed, not compared.

## Not done, not known
- Gowin's per-block count (only the whole machine and Yosys per block).
- No board run, no SDRAM, no monitor: F5. The Pi form and the browser simulator are unchanged by this step.
- The real SCLD's first pixel time and interrupt length are fits (ACC; first pixel F-27, interrupt length F-29).
- `fpga-t80-vectors` (patch 0002 changed the T80 build) and `fpga-trace-boot` (the trace writer changed) were run once at the end and passed (86 s and 26 s); ZEXDOC and ZEXALL were not rerun.
