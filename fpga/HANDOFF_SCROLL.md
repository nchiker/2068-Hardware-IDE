# Handoff: faster scroll while a window is open (REMAINING_PLAN.md part C, F-211), 2026-12-25

Worktree `/home/charlie.day/Projects/2068-Hardware-IDE-scroll`, branch `scroll-wt`. Not pushed, not merged.

## State
- **C1 and C2 are built, tested, in a release build and reviewed (Opus: no RTL or microcode fault; its three findings are fixed).** Commits on `scroll-wt`: C1 `fa7bece`, C2 `1f97343`, review fixes on top. Not pushed, not merged.
- Figures: `fpga/figures/scroll-mode4.md`. All limits met: engine time 0.51 to 0.59 x the lab for the scroll, 0.67 to 0.98 x for the copy (a program sees about the lab's time). Release build: setup 1.903 ns, 0 violations.
- Passed with C2: `fpga-ucasm`, `fpga-engine-ref`, `fpga-engine`, `fpga-engine-plant`, `fpga-scld2r5-map`, `-engine`, `-machine`, `fpga-scld2g-engine`, `fpga-scld2c-join`.
- Not run: the other units `--why` names for these files (anything built from `fpga/rtl`), the board.
- Not done: LeapNext row 32 is written, not sent; `docs/STATUS.md` is the orchestrator's.

The sections below are the handoff as written before C1 (the baseline and the proposed design).

## Baseline (V, Verilator machine bench, mode 4, CPU held, mean of 3, ticks)
| Shape | Window | 1x | 4x | lab | ratio | limit |
|---|---|---|---|---|---|---|
| Scroll one row | 20x8 at cell (20,8) | 322,231 | 322,124 | 170,828 | 1.89 | 1.05 |
| Scroll one row | 1x1 at cell (30,10) | 336,117 | 335,130 | 193,795 | 1.73 | 1.05 |
| Copy 256x64, (0,112) to (8,40) | 20x8 | 62,639 | 62,572 | 21,548 | 2.90 | 2 |
| Copy 256x64, (0,112) to (8,40) | 1x1 | 70,107 | 70,324 | 32,902 | 2.13 | 2 |

The scroll's lab figure for 20x8 equals the plan's (170,828). The plan's copy (lab 14,193) was another placement, not recorded; do not compare the two.

## Checked against the tree: where the plan is out of date
- The program store is 2,560 words, not 1,536 (F-202): 2,195 used, highest address 2,292. `BT`/`BF` reach only their own 512-word page; check free room in `r_look`'s page before adding code.
- **Function code 7 is not free** (`MASKL`/`MASKR` since the drawing commands). All `bm` and `CONST` codes are used too.
- `COVQ`'s K is free when the word has no immediate operand and no branch, as the plan says.

## Proposed design (read from the code, not built or tried)
- **K bits of `COVQ`:** K[0] row query, K[1] run query, K[2] descending. Syntax `COVQ reg, ROW|RUN|RUND` in `ucasm.mjs` (set `info.actK`).
- **`scld2_cover`:** inputs `q_row`, `q_run`, `q_desc` (act 12 and the K bit). Row query: `c_q` = any window 2-7 with `~dy[8] && dy < h && w != 0 && l < cols`. Plain queries unchanged.
- **C1, in `r_look` at `lkr`:** row query for `CROW(RSR)` then `CROW(RDR)`; if neither is crossed, `TQ = PSC`, `TU = LX`, `CALL emit`, `JMP lkn` (`emit` takes the ascending start column and the length in both directions). Otherwise the existing per-cell loop.
- **C2 run length:** the cover latches column and the windows' row hits, steps a cell a clock, stops at a change or at the picture's edge (col `cols-1` going up, 0 going down). The engine stalls (`stall` in `scld2_mc.v`) until done. `c_q` must hold the first cell's answer through the query word, so that the next word can `BT COV`.
- **Run value:** a `BYTE` operand with K[7] (free there), written `BYTE[RUN]`, value `(cells - 1) * 8`, merged at `byv` in `scld2_mc_alu.v` (same mux depth). The piece length is then `EDGE(SX) + BYTE[RUN]` (`EDGED` going down).
- **Piece logic:** query the source; if covered, skip `EDGE(SX) + run` (the destination need not be asked). Else query the destination; if covered, skip `EDGE(DX) + run`; else copy the smaller of the two. Cap each at `REM`. `BT COV` stays directly after `COVQ`, so the `COV-ADJ` rule needs no change; add the run operand on both sides of the branch.
- **Timing risk:** the stepping comparators add to a path that starts at the register file (distributed RAM). Stepping from registered column and row hits, with its own x comparators, keeps the plain path short. If C2 misses timing or fails twice, keep C1 (the plan's stop rule).

## Things that will break if missed
- `fpga/sim/scld2/engine_top.v` has two cover sources: the RTL (`COVER_RTL`) and a model in `engine_bench.cpp` (`recompute_cover`), used by `tests/fpga-engine.mjs`. The model knows nothing of row or run queries. Simplest: always use `scld2_cover` there, delete the model and the define (`tests/fpga-scld2r5.mjs`, `fpga-scld2g.mjs`), add the file to `RTL2` in `fpga-engine.mjs`.
- New cover ports also go into `scld2_conn.v`, `scld2_engine.v`, `scld2_mc.v`, `cover_bench.cpp`, and a tie-off in `fpga/figures/src/w_engine.v`.
- `r_look` holds the `MERGE` plants; keep their anchors. `r_copy` holds `DIR`.

## Owner's board check (after C1/C2 and a release build; nothing to check now)
LeapNext, `MODE 4`, a window open, 1,000 `PRINT`s behind it: frames before and after; the window stays clean.
