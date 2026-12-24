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

## Result (2026-12-24)
The first full run (`--all`) had every real comparison with the lab equal, 0 late lines and stock unchanged, but three planted faults were no longer found. An Opus settled each (`R3A_REVIEW.md`; all its steps are built, F-212): the DMA keeps the lab's time for a display-RAM target (the `m4` rule is gone), the display's margin is checked with a load on the port (64 jobs a line: nothing late; 80: 51 late lines), `PLANT_EJIDLE` is found by a count of commands ending with a write under way (at all four speeds; wrong bytes at 1x), and `PLANT_WAIT_MVHOLD0` by `w1-mode0t` at 1x. `fpga-scld2m-short` and `fpga-wait-plants` pass.
Release build of the display's part (before these steps): slack 1.658 ns, 0 violations (figures in `figures/scld2-connected.md`). Engine speed at 1x not measured. Not on the board.
