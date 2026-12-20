# FPGA progress: done, running, left (one page; written 2026-12-20 by the orchestrator)

Marks: **V** measured (Gowin 1.9.11.03, three-stamp medians where said; the report stamp alone moves the whole-machine total by about 430 cells, so single builds are a range), **I** estimate, **U** unknown. The figures live in `fpga/figures/budget-by-module.md` (the one budget table, F-66); this page only points at them. The detail of each step is in `docs/STATUS.md`, the plan in `docs/RUNBOOK_FPGA_ADVANCED.md`, decisions in `fpga/DECISIONS.md`.

## Done (each closed by a fresh Opus end review)
| Step | What | Measured (V) | Review |
|---|---|---|---|
| Task 0 | `--lean` build switch | stock 8,653 cells, lean 6,911 | |
| F7 | ROM sets from microSD or serial, menu on S1 held 2 s, Classic default | 9,534 cells, 29 of 46 block RAM, slack 1.411 ns | `fpga/F7_END_REVIEW.md` |
| F8 | the gateway: `*` commands for Classic+\*, 256-byte store, bank switch | 9,858 to 10,038 cells by stamp, 30 of 46, slack 1.603 ns | `fpga/F8_END_REVIEW.md` |
| F9 | added memory (mapper, SDRAM bank 3) and the DMA | median 11,270 cells (11,190 / 11,270 / 11,555), 30 of 46, slack median 1.498 ns, slices 73% | `fpga/F9_END_REVIEW.md` |
| Engine 2 (to M3b) | microcoded SCLD 2 drawing engine, **incomplete** (commands 1,2,4,5,7,8) | core 1,139 cells, 2 block RAM, 18 planted faults found | `fpga/ENGINE2_END_REVIEW.md` |

On the board now: the F9 build (RAM only), Classic running; the SD card in the board holds Classic+\* and Leap V2 sets and both start from the menu. Never tried: your own S1 hold with the new boot ROM; a Pi 400 for any of this.

## Running now
- **F10** (speed 2x and 4x, `$08`/`$09`, the slow door): Sonnet builder on `fpga/F10_BRIEF.md`, parts 0 to 8, mid review after part 4. Estimate (I): 280 to 570 cells. No 8x in this pass.
- **Designers/reviewers:** the M4 and connected-SCLD 2 briefs are being written; an Opus is reviewing the proposal to run builders in parallel; the cached-8x cost is being worked out.

## Left, in the agreed order
1. **Brief reviews** for `fpga/ENGINE2_M4_BRIEF.md` and `fpga/SCLD2_CONNECT_BRIEF.md`.
2. **Engine 2 M4:** the LeapNext commands (10, `$81`, `$80`, 11), program ROM to 1,536 words, then the cleanup. Output: the **complete engine's measured cells** (estimate I: 1,450 to 1,720).
3. **First connected SCLD 2 stage:** engine joined to the machine and video; one full Gowin build gives cells, block RAM, slices and slack together. **This is the first measurement that can say fit or no-fit.** If it shows no fit, the owner-approved second Fable review runs and its changes are implemented.
4. **F10 part 9, 8x with waits** (owner wants it; simulator unchanged, difference noted): fixed 2-tick waits (`fpga/F10_8X_PLAN.md`, 35 to 110 cells I) or a NextNano-style cache (being costed).
5. **F11** (second AY, new keys; budget about 800 cells): held until step 3 is measured. Needs the ceiling raised again.
6. **F12** (CPU waiting on memory above 1x) and the rest of SCLD 2 (record RAM, other modes): not briefed.

## Limits in force
Ceiling 12,500 logic cells (raised from 11,700 on 2026-12-20), block RAM 30 of 46 unless a brief says otherwise (the complete SCLD 2 is estimated at 41 to 48, so this will need an owner answer), slices at most 80%. Worst setup slack under 0.3 ns or any hold violation stops a step.

## Waiting on you
- Try your own S1 hold (2 s) on the board, with the monitor back.
- Publish a bitstream with the loader? (recommended: yes, Classic only inside, after the card path is tried.)
- Look and listen: the menu, Leap V2, Classic+\*.
- Whether 8x waits apply on every read (default) or outer memory only.
- The board question stays closed until step 3 is measured; do not buy yet.
