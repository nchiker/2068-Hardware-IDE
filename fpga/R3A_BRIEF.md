# R3a: the display reads video memory in 4-word jobs

Builder's brief (Sonnet, 2026-12-23), from `SCLD2_REST_PLAN.md` 11, `DESIGN_REVIEW_BEFORE_R2.md` 2.3 and `ENGINE_MEMORY_BRIEF.md` 6 (F-204, F-205).
Marks: **E** estimate. Built on step EB (branch `eb-wt`), which has the 12-clock burst. No new design decision is needed.

## What changes
Only `ts_sdram_port.v` (and the test benches). The display's word interface (`sc_d_req`, `sc_d_ack`, `sc_d_rvalid`, `sc_d_rdata`) stays as it is, so `scld2_disp`, `scld2_conn`, `ts_top` and `ts_board_mem` are untouched.

| Part | Rule |
|---|---|
| Request | The display asks for its words one a tick, in aligned groups of 4 (every line starts and ends on a multiple of 4 words: 32, 64 or 128). The word with address bits 1:0 = 0 posts one burst job for the line of 4; words 1 to 3 are taken in the following ticks and post nothing |
| Job | As the engine's: `burst` to the controller, 12 clocks, any slot (F-204). Order unchanged: refresh, tape, display, engine |
| Capture | 4 buffers of 4 words in RAM16 (16 x 32), written in `clk_sd`, read in `clk_mach`. The buffer number travels with the job. A burst returns all 4 words before its done toggle |
| Return | The port gives the words back one a tick, in order, on `sc_d_rvalid` |
| Whose words | `sd_rwe` goes to the engine's buffer only for the engine's words; the owner of the returning words is a register loaded every clock, as `rb_h` is |

**Why the buffers cannot overflow** (the fault B1 of the old plan): a new line job is posted only after the one before has been taken and after its 4 words were asked for, one a tick. So jobs are posted 4 ticks or more apart, and a buffer is emptied in 4 ticks. At most 2 or 3 are in use. There is no credit counter.

Widening the display's counters (B2), two picture lines (B3, B4) and modes 5 and 6 are R3b.

## Cost (E)
| | Cells | Block RAM |
|---|---|---|
| 16 x 32 RAM16 (8 RAM16) | 48 | 0 |
| Counters, buffer number, owner, output | 30 to 60 | 0 |
| Old `scq` path removed | -35 | 0 |
| Together | about 50 to 90 | **0** |

## Tests
| Unit | Shows |
|---|---|
| `fpga-ebuf` check, extended | The bench's display now reads a region of video memory that no command writes and compares **every word, in order, and their number**, beside random engine traffic, copies and the CPU, at 1x, 1x held, 2x, 4x, 8x, on all four clock edges |
| `fpga-ebuf` plants, extended | `R3A_BUFNO` (every job into buffer 0), `R3A_OWNER` (the returning words' owner not delayed), `R3A_EWE` (the display's words also written into the engine's buffer) |
| Impacted tests (`node tests/run.mjs --all`) | `fpga-scld2m-*`, `fpga-scld2r1-*`, `fpga-buf-*`, the board and stock units: pictures equal to the lab, 0 late lines, stock unchanged |
| Gowin release build | slack 0.3 ns or more, 0 hold violations, cells and block RAM |

Not tried on a Pi 400 (FPGA only: the simulator does not change). Not tried on the board.

## Result (2026-12-24): built, not passed; three planted faults need an Opus
The full run (`--all`): every real comparison with the lab is equal, 0 late lines, stock unchanged (`programs`, `rom-compare`, `fpga-stock-*`). Release build: slack 1.658 ns, 0 violations (figures in `figures/scld2-connected.md`).
Two units fail because planted faults are no longer found. All three faults were found with EB alone (`8f0b3bd`, the EB builder's own logs):

| Unit | Planted fault | With EB | With R3a | Why (inferred from the sources, not proven) |
|---|---|---|---|---|
| `fpga-scld2m-short` | `PLANT_M4TDISP` (a DMA read for a display target never gives way) | 73 late lines | 0 | The display needs 32 slots a line, not 128, so what the DMA leaves is enough in `late-4`. The design review (1.5) foresaw that this rule might not be needed |
| `fpga-wait-plants` | `PLANT_EJIDLE` (`$52` says free with a write waiting) | found at 1x, 2x, 4x, 8x | 1x only | Less load on the memory: the waiting write is gone before the CPU can look |
| `fpga-wait-plants` | `PLANT_WAIT_MVHOLD0` (the DMA's hold off after a switch to mode 0) | found | not found | Probably the same: the movers are done sooner |

**To decide (Opus):** for each, a scenario that shows the fault again (more load: a DMA beside it, for example), a change of what the test must find, or for `M4TDISP` removing the rule in `ts_dma_mv.v` (`m4`). The builder changed none of these tests. R2 is not started.
