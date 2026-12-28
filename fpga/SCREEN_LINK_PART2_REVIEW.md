# Review of SCREEN_LINK_PART2.md (stock PRINT and PLOT in modes 3-6) (Opus, 2026-12-28)

Read only: nothing was built, run or changed. **V** read in the source or a log, **C** worked out, **E** estimate. Line numbers are the tree at `8d7d174`.

## Verdict: build with changes

The approach is right: 1, 2 or 4 runs of command 10 for each stock cell, no program words, no block RAM, the lab as the reference. The address mapping, the doubling and the covered-cell rule are correct. Two RTL points must be added (P1, P2). The test plan has to change, because parts of it cannot run as written or would miss faults (P3 to P6). No owner decision is needed.

## Checked and correct
- **Mapping (V against `viewByte`, `viewCell`, `pictureCell`).** Source row `{sy, fi[2:1]}`; left half `v_q[7:4]`, each bit twice; cell `{col,sx}`, `{row,sy}`. The result equals the lab's in modes 1-6, scales 0-3, both colour depths.
- **Modes 1-2 with a scale (V).** The engine adds the view and cuts at `LBW = 256 - VL8`, so columns up to 63 are cut correctly. In modes 3-6 window 0 is the whole picture (`r_box`, `SMALL`), so the watch must add `left` and `top`, as designed.
- **Skip at 64 (V).** Needed only where the 8-bit parameter would wrap (sums of 256 and more). The engine cuts 64-255 itself. Skipping at 64 is simpler and safe.
- **Cut and covered cells (V).** Each run is one picture cell, so the engine's cut and `COVQ` equal the lab's per-pixel and per-record tests.
- **Slots (V).** 16 or 32 a run gives the lab's 32, 64, 64, 128 a stock cell.
- **View-write wait (V).** `run | r_hold | sw_act` cannot deadlock if `$58-$5A` stay out of `block`: no term of `start_w` or `int_start` then depends on the held write. `dv_open` ends with the DMA, not with the CPU.
- **View write in the clock a frame sweep would start (V).** Safe if `view_wr` is handled last in the block, as `mode_wr` is.
- **Mode write during the one-picture clear (V).** It waits only for `run`, so it can arrive then. It must clear both sets and drop the "one picture" latch, and so must `rst`. The design says the first; add the second.
- **`$47` during the clear with the watch off (V).** It is not held, so the latched picture number is needed, as designed.
- **`$5A` (V).** It is a register behind `$27/$2F`, not a Z80 port. Nothing else on the board answers it (`scld2_motion` starts at `$5B`), and it is the lab's and the documented number. **No port conflict.** LeapNext keeps `$45` = 0, so nothing is drawn for it.

## Required changes

### P1. Clear `sx` and `sy` when a cell starts (RTL)
The design never says when the run counter returns to 0. A mode write or a view write puts `st` to idle and may do so in the middle of a cell. The next sweep's first cell would then start at run 2, 3 or 4 and lose its first quarters.
- Set both to 0 in `S_CLR` (the one place passed once a cell) and at `start_w`.
- A skipped run must step the counter, not leave the cell.

### P2. `$5C` must wait for a sweep or a due redraw (RTL; small)
`scld2_motion` serves `$5C` whenever `run` and `r_hold` are 0 (`ready`), so also **between two runs of a sweep** and while `all` is due. After `$41`, `$45` or `$58-$5A`:
- a record **written** through `$5C` is painted over by the sweep. In the lab the view is drawn first and the write stays. This is a lasting wrong result, not only a late one;
- a record **read** can be the cleared one.

Section 10 names only the read. The fault exists today in modes 1-2, but part 2 makes the window up to four times longer and adds view writes.
- **Fix:** `ready = ~run & ~r_hold & ~sw_act`, and take `$5C` **out of `w_block`**. Both together: with `$5C` left in `block`, the walker waits for the CPU and the CPU for the walker.
- An internal start then can never meet a `$5C` access, because `int_start` implies `sw_act`. Keep R1-1's line.
- `PLANT_MEET` and `PLANT_GOT` can no longer be triggered. Replace them in `order` with `PLANT_RECWAIT` (the new term left out) and a case: view write, then `$5B`, `$5C` writes at once, then read back.
- Cells marked but only waiting for a frame stay as they are: the lab overwrites those records at the frame too.

### P3. The `lost` unit does not do what the design says (test)
Section 8 says mode 4 "now has a live watch". It has not: `r4LostProgram` writes `$45` = 0 just before `commands(4)` (V). The count of 17 a speed and the bound stay as they are, and **F-234 beside a sweep in modes 3-6 would go untested**.
- Add cases with the watch on in modes 4 and 6: a stock write then a video write in the same cell, in each of its run positions, and a video write during a whole redraw.
- Give them their own expected counts and bounds. The last run's longest wait was 129,161 clocks (V, all cases, mode 2 redraw included), so about 170 clocks a run at most. A whole redraw is then about 260,000 clocks in mode 4 and 530,000 in mode 6 with the CPU held (C), both above the present 200,000.

### P4. The `watch` program does not fit six modes (test)
It is one program for modes 1-2. The table has 12K (`$C000-$EFFF`) and the results 3.8K (`$F000-$FEFF`). Six modes need about 26K and 4.6K (C). The table length is checked; **the results are not**, so they would run into the stack and `DONE`.
- One program for each mode, run in turn by the unit, and a check of the results' length in `loadProgram`.
- Run each new plant on one mode only (`PLANT_HALF` on 3, `PLANT_TALL` on 5). The unit already takes 1,000-1,300 s for two modes.

### P5. Two quiet frames are too few in modes 5 and 6 (test)
`step()` waits 2 frames, then marks the picture. A mode 6 redraw is 1.1 frames or more after it starts, up to 2.6 by the design's own estimate.
- Use 5 quiet frames after a redraw or a scroll in modes 5-6, and raise `extra` (30 frames).
- In the `view` unit let marks settle before each view write. The lab drops marks at a view write; on the board a frame may pass first and draw them at the old place. Both are allowed, but the old pixels then differ and the test fails by chance.

### P6. Faults the planned tests would miss (test)

| Fault | Why it is missed | Add |
|---|---|---|
| Records not cleared, wrong picture cleared, or only the first 1,024 or 2,048 cells | `records(L, 96)` reads 32 cells of row 0; a full view redraws them anyway | A small view (scale 0) in mode 6, then records **outside** it in all three RAM banks and in both pictures. A table op that reads N records and keeps a sum makes this fit |
| FLASH lost in `p28` | `stockPokes` masks colour bytes with `$7F` | Some cells with bit 7 set, checked by `$5C` only |
| Wrap at 256 | Only if a wrapped cell lands on something visible | `left` = 255 and 250, `top` = 255 and 250, old picture filled; plant `PLANT_NOSKIP` |
| Run counter not reset (P1) | One abort at one moment | Mode writes at 8 or more different delays into a redraw, modes 3 and 6; plant `PLANT_RUNKEEP` |
| View write does not wait | Found only if a middle view covers dots the last one does not | Go from large to small: scale 3, then `left`, then `top`, then scale 0 |
| `$5A` upper bits | Not listed | Write `$FF`, read 3; write `$FC` when it is 0: nothing happens |

### P7. Corrections to the text
- **Timing risk (sections 7, 10).** The view-write wait does **not** enter the CPU's clock enable. `scld2_conn`'s `c_wait` is unconnected; the CPU waits on `sc_pend`, a register in `ts_gw` (V). The new term ends at `sc_pend` and `sc_got`, with a 35 ns clock. The remedy named there is not needed. The real risk is placement.
- **Redraw time (section 6).** Restate from the measured bound: about 0.13, 0.26 and 0.53 million clocks for modes 1-2, 3-4 and 5-6 with the CPU held (C). It is longer when the CPU runs, and mode 6's display takes more memory time.
- **`FRAMES` (new, for SC20).** The interrupt request is held during these waits, but two frame starts inside one wait give one interrupt. In modes 5-6 a command or view write right after a redraw starts can therefore lose a tick of `FRAMES`. The lab's longest such wait is 0.42 frame (V, 198,181 ticks), so it loses none. A view write held by a `FILL` can lose many.
- **Docs to add.** `docs/DEVELOPER_GUIDE.md` section 5 ("In modes 3-6 it does not") and its list near line 823; `docs/FPGA_OVERVIEW.md`; `fpga/SCLD2_REST_PLAN.md` 12.1. `README.md` and `site/fpga/index.html` describe the public download: change them only when a new one is published.
- **LeapNext note.** Say that a changed `$58-$5A` now clears the drawn picture's records even with the watch off, as in the lab.

### P8. Fewer old units (F-228: only what the change touches)
- **Keep:** `fpga-scld2c-{regs,join}`, `fpga-scld2r1-{draw1,records}`, `fpga-scld2m-{join,dmavid}`, `fpga-scld2r2-machine`, `fpga-scld2r5-machine`, `fpga-wait-scld-8x`.
- **Drop, and list as "not rerun":** `fpga-board-{mem,memmix}`, `fpga-wait-{jam-4x,jam-8x}`, `fpga-scld2m-{short,dma}`, `fpga-scld2r1-latch`. Their logic is not changed.

## Size and timing
- The estimate of 90-170 cells is reasonable: all of part 1 is 145 cells in the present build (V, `figures/scld2-connected.md`). P2 adds about nothing. Even at twice the estimate the release build is near 9,700 slices, 94% (C).
- The column and row sums are used in different clocks (`pj` 0 and 1), so **one** 9-bit adder with a choice in front can serve both.
- **The lean debug build is the tight one:** 9,943 slices (96%) and 0.305 ns, in `clk_sd`, a path this step does not touch (V). With part 2 it would be at about 97-98% (C) and may fall under 0.3 ns by placement alone. That does not judge the step: only the release build does. Do the board check on the release build, as section 9 says. If a debug build is wanted for a memory read-back and it misses, fix the path (`eng/dq_r` to `rd_q`) as its own small task.

## What a user will notice (for information)
In Classic+\* modes 3-6, reports, `INPUT` and `LIST` now appear over pictures made with the \* commands, in large letters. Today they are invisible there. This is what the owner asked for and what modes 1-2 do.

## Owner decisions
None.
