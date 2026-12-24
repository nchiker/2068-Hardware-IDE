# R5 code review: windows 2-7 keep window 0 out; zeros for `$83`/`$84`

Opus, 2026-12-24. Reviewed: `main..r5-wt` (9af8b0d, 233086b, bc68c73, cf87c24). No unit that had passed was rerun. No board, no Gowin run, not tried on a Pi 400.
Marks: **P** proven here (run or read directly), **S** suspected.

**Verdict: no fault found in the logic. It may merge after findings 1 to 3 are fixed** (one test, and words in the records). Finding 1 also needs a decision about a later step.

## Findings

### 1. An open window makes a main-screen scroll 3.4 times slower, and no record says so (P, medium)
Machine bench, the R5 build, CPU held, 1x, engine ticks. "Lab" is the lab's charge for the same command.

| Mode 4, window 0 | No window | One 20x8 window | Lab, same window | One 1x1 window in the corner |
|---|---|---|---|---|
| Scroll, one row | 99,494 | **336,528** | 170,828 | **342,236** (lab 193,859) |
| Copy 256x64 across the window | 19,905 | **59,160** | 14,193 | not touched: 16,335 |
| Clear | 36,284 | 71,206 | 88,769 | 74,325 |
| Box, whole screen | 28,574 | 65,356 | 88,769 | 74,326 |

- The scroll is the same at 4x and 8x (338,066 and 340,891), as the engine's clock does not change. Mode 2 at 4x: 158,951, lab 73,802. Mode 6 at 8x: 658,061, lab 369,009. Mode 4 at 1x with a `$52` poll: 560,575.
- So with any window open the scroll is back to its time before step EB (317,000 to 334,000). Results are right and the display had 0 late lines.
- Cause: not `scld2_cover`. The engine's program (`r_look`, `scld2_mc.uc`) asks for the source and destination cell at every cell edge **on every picture line**. It is older than R5, but R5 is what first makes it run on the machine.
- The tests cannot show it: the engine unit's pace rule leaves covered cells out, and `scroll-mode4.mjs` opens no window.
- **Fix before merging (records):** add this to LeapNext row 18; add "with no window open" to the scroll in row 16; add "copies and scrolls in window 0 while a window 2-7 is open" to SC4.
- **For a later step (design, S):** let `scld2_cover` also answer "this character row has a covered cell", which the six row compares already nearly give, and take the fast row loop for rows without one. Estimate for the 20x8 window: about 190,000 ticks; for the 1x1 window about 115,000. Not designed or sized.

### 2. No test checks that `$83`/`$84` are refused, or any refused command in modes 1-6 (P, medium)
- The machine programs drop every `$52` read (`scenarios-scld2.mjs:275-278`), so "`$52` bit 0 is still set" (row 18, and what LeapNext is told to test) is checked by nothing.
- The builder's bug (9af8b0d: every refused command except `$83`/`$84` sent `go`) was found only because `fpga-engine` sends refused commands in **mode 0**. No unit sends one in modes 1-6, and the R5 units would have passed with the bug.
- The final RTL is right (P): the front alone, 7 modes x 256 command codes: refused bit, `start`, `go`, answer length and `$56` all as wanted (except the refused bit of command 3, which this bench cannot read because it has no engine to end that command). Mode 0 leaves the old answer alone, as the lab does.
- **Fix:** a small front bench or engine-sequence case: in modes 1-6 send 9, 12-15, `$83`, `$84`, `$85`, `$FF` after a `$81`; want bit 0 = 1, not busy, picture unchanged, `$57` zeros for `$83`/`$84` and the old bytes for the rest. Plant the builder's bug.

### 3. Records that are out of date or incomplete (P, low)
- `docs/LEAPNEXT_OFFLOADS.md:30` still says windows 2-7 on the board are "not built".
- `fpga/SCLD2_REST_PLAN.md:490` still lists SC15 (the wait after a window moves); F-210 ends it.
- F-210 and plan 12.2 give the 192 flip-flops but not the measured size: **about 530 cells, limit 250**. Only `figures/scld2-connected.md` says it.
- `docs/STATUS.md` has no R5 line (the rule is one line a part).

### 4. Smaller points (low)
- **Size (S):** 530 cells is twice the estimate; the release build fits with timing met, so it is no reason to stop. Places to save: columns stop at 64 and rows at 48, so the 8-bit bytes can be held shorter, clamped as they are written.
- `fpga/figures/src/scripts/scld2c_build.mjs` lists its files by name and lacks `scld2_cover.v`, so it cannot build `scld2_conn` (P, read). It already lacked `scld2_motion.v`, from R1. Fix the list or mark the script as history.
- The machine unit runs at 1x only. The runs here cover 4x and 8x, so nothing is owed now.
- **Not R5 (P):** lines are about 15 to 20 times the lab's charge with no window open (mode 4, corner to corner: 15,925 to 20,354 ticks, lab 1,031). Row 16 and SC4 name letters and short rows only. Add lines.

## What was checked and found right
- **Cover rule (P):** `scld2_cover` against the lab's rule, 19.7 million checks, 0 wrong: every start 0-255 with every size 0-255 on each axis for 32 and 64 columns and 24 and 48 rows (so sums past 255 do not wrap), then 240,000 random record writes in modes 1-6 with all windows, each checked straight after the write.
- **Scroll offsets (P, read):** the camera moves only the display; the engine's cells are picture cells, as in the lab. The stock view's place is added before the cell is asked.
- **Records changing while the engine works (P):** `$53` and `$55` writes are held until it is free, a mode write until its real work ends, and commands wait for the sweep. Command 3 writes bytes 4 and 5 only. Back-to-back commands with windows opened, moved and closed between them, no polling: mode 4 at 1x, mode 1 at 4x, mode 6 at 8x: video memory equal to the lab.
- **Commands 1, 2, 4, 5, 10 and 7 (P):** video memory equal to the lab in all eight runs made here (28 commands each, four window sets), 0 late lines.
- **Stock and 1x (P, read):** in mode 0 no command starts and the comparers' answer is not used. No stock path is touched.
- **Planted faults:** COVEDGE, COVMODE, COVOLD and OLDANS each change what the tests compare. The gap is finding 2.

## Combining
- **With main (P):** `fpga/rtl`, `fpga/sim` and `tests` on `r5-wt` differ from main by R5's own changes only, so R5 was tested on the EB that main has. A trial merge conflicts only in `docs/LEAPNEXT_CHANGES.md` (row 16 beside row 18): keep main's row 16, with finding 1's words.
- **With R3a (163e0b0) (P for the files, S for the whole):** no shared RTL or test file. R3a changes the memory port, R5 the engine's cell answer. Text conflicts in `LEAPNEXT_CHANGES.md` and `figures/scld2-connected.md` (keep both sections). The two have never run or been built together: after the second merge run `fpga-scld2r5-machine` and the units `run.mjs` picks, and make one release build. The sum is about 13,600 cells and 39 block RAM (E).

Benches used, not kept in the project: `/tmp/claude-1000/s/067372789084/scratchpad/r5rev/cov.cpp`, `front.cpp`, `speed.mjs`.
