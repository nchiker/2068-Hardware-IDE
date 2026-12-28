# R4 part 2: stock PRINT and PLOT in picture modes 3-6 (design, 2026-12-28)

Written by reading only: nothing was built or run, nothing tried on a board or a Pi 400. Marks: **V** read in the source or a report, **C** worked out, **E** estimate. Follows `SCREEN_LINK_BRIEF.md` and `SCREEN_LINK_REVIEW.md`; where they differ on part 2, this file is newer.

## 1. State now (V)
- **Not done in RTL.** `scld2_watch.v`: `stock = mode == 1 || mode == 2`; in modes 3-6 `$45` is stored and nothing is marked. `$5A` does not exist (reads 0). A change of `$58/$59` is not followed in any mode.
- **Done in the lab** (`core/scld2.js`: `viewByte`, `pictureCell`, `viewCell`, `mark`, `setMode`, the `$58-$5A` writes). **No change in `core/` or `site/`.** The lab is the reference.
- Command 10 already works in all six modes, and its window 0 box is the view in modes 1-2 and the whole screen in modes 3-6 (`r_box`, `SMALL`). **No program words.**

## 2. The modes

| Mode | Picture | Colours | Bytes a line | Cells | `$5A` after a mode write | A stock character becomes |
|---|---|---|---|---|---|---|
| 1 | 256x192 | 16 | 128 | 32x24 | 0 | 8x8 (part 1) |
| 2 | 256x192 | 256 | 256 | 32x24 | 0 | 8x8 (part 1) |
| 3 | 512x192 | 16 | 256 | 64x24 | 1 (double width) | 16x8 |
| 4 | 512x192 | 256 | 512 | 64x24 | 1 | 16x8 |
| 5 | 512x384 | 16 | 256 | 64x48 | 3 (both) | 16x16 |
| 6 | 512x384 | 256 | 512 | 64x48 | 3 | 16x16 |

The pictures fill the same monitor area, so the stretched text looks the size of stock text (C). Scope: the stock 32-column HOME ROM only; no video ROM. `PLOT` keeps stock's 0-255, 0-175.

## 3. Address mapping

`wide = $5A bit 0 ? 2 : 1`, `tall = $5A bit 1 ? 2 : 1`, `left = $58`, `top = $59` (cells). They apply in **every** mode, also 1-2.

**Pixels.** Stock byte at `$4000 + a`, `a < $1800`: `col = a & 31`, `y = ((a>>5) & $C0) | ((a>>8) & 7) | ((a>>2) & $38)`. Bit `7-i` (i = 0 is left) covers picture pixels
`x = 8*left + (8*col + i)*wide + 0..wide-1`, `y' = 8*top + y*tall + 0..tall-1`, cut at the picture's edges.
Picture byte: `p*196608 + y'*bytesPerLine + (16 colours ? x>>1 : x)` (`p` = `$47`; left pixel in the high nibble).

**Attributes.** Stock byte `$5800 + n`: `col = n & 31`, `row = n >> 5`. Picture cells `(left + col*wide + dx, top + row*tall + dy)`, record index `r*cols + c`. Record: ink `(attr&7) | (BRIGHT ? 8 : 0)`, paper the same from bits 3-5, BRIGHT, FLASH. Palette entries 0-15, as part 1.

Cells of open windows 2-7 are left. Off-picture parts draw nothing. In modes 1-2 a view of 32 or more draws nothing (as built).

## 4. RTL changes

### 4.1 `scld2_watch.v`
- `stock` becomes `mode != 0`. The hook, the marks, `first/last`, the sweep triggers and the DMA rule stay as they are.
- **A stock cell is 1, 2 or 4 runs of command 10.** Add `sx`, `sy`. The mark is cleared once, before the first run. Each run goes fetch, parameters, start, wait.
- **Double on the way into `wp`, fetching again for each run.** The engine's parameter read path (`p_q`) is untouched.
  - Fetch row: `tall ? {sy, fi[2:1]} : fi[2:0]` (each source row is asked twice).
  - Stored byte: `wide ? each bit of (sx ? v_q[3:0] : v_q[7:4]) twice : v_q`. The colour byte is taken raw.
  - A CPU write between two runs marks the cell again, so the next sweep makes all runs agree.
- **Parameters 24, 25.** `c = wide ? {col, sx} : col`, `r = tall ? {row, sy} : row`. Modes 3-6 add `left`, `top` here (9-bit sums); **skip the run if either sum is 64 or more** (the byte would wrap). Modes 1-2 add nothing: the engine adds the view. The engine cuts the rest.
- `view_bad` applies to modes 1-2 only.
- New input `view_wr` (a view register changed): `st <= idle`, drop `any` and `fr`, `all <= link[0]`, as for `mode_wr`.

### 4.2 `$58/$59/$5A` (`scld2_front.v`, `scld2_engine.v`, `scld2_conn.v`)
- Add `$5A` (2 bits, read back, in `cpu_hit`). A mode write sets 0, 1 or 3 as in section 2; reset 0.
- **A view write waits while `run`, `r_hold` or `sw_act`** (engine at work, records clearing, a sweep or a whole redraw due).
  - Waiting for `sw_act` matters: the lab draws each view in full, and old pixels stay. Three `OUT`s in a row must leave the same leftovers.
  - Do **not** add `$58-$5A` to the watch's `block` input: the walker would wait for the CPU and the CPU for the walker.
  - Marks that only wait for a frame are not waited for; the lab drops them too.
- A write of the same value does nothing (the compare gates `view_wr`, not the wait, to keep it out of the wait path).
- A changed value gives `view_wr` (watch on or off).

### 4.3 `scld2_rec.v`
The lab clears the **drawn** picture's records on a view change. Add a clear of one picture only (inputs `view_clr`, `drawn`; latch the picture; the same 3,072-clock counter and `r_hold`). `mode_wr` still clears both and restarts the counter. Tie the new inputs in the other tops that use the module.

### 4.4 Redraw cases

| Event (watch on) | What happens |
|---|---|
| Mode write, any 1-6 | Walker stops, records and windows reset, whole view of the new mode (`all`), after the clears |
| `$58/$59/$5A` changes | Drawn picture's records cleared, whole view at the new place and size; old pixels elsewhere stay |
| `$45` bit 0 rises | Whole view; records not cleared first |
| `$47` write | Marks drawn into the old picture first (as built) |

## 5. Interactions
- **`FILL`:** as built. The engine is busy, so no sweep starts; stock writes only mark and are not held; drawn afterwards. A view write waits for the `FILL` to end (the lab redraws at once and the end picture is the same). Difference to record: a CPU held there cannot send command 0 to stop the `FILL`.
- **Windows 2-7:** each run is one picture cell, so command 10's covered test is exactly the lab's.
- **Sprites:** laid over at display time; no change. Their memory jobs share the SDRAM with the sweep. `$83/$84` flush as built.
- **Scroll / camera (`$68-$6B`):** moves the whole picture, stock view included. No change.
- **Copy engine** (commands 5, 6) and all commands: wait for marked cells, so the latest drawing wins. **Video DMA:** as built.
- **CPU writes to video memory** (F-234): held during the now longer sweeps. Same rule, longer waits.
- **Modes 3-6 never hold stock writes** (there is no screen bank on the board).

## 6. Speed
- The pace already charges what the lab charges (16 or 32 slots a picture cell) (V).
- Whole redraw: 768 runs in modes 1-2, 1,536 in 3-4, 3,072 in 5-6 (C). From part 1's 150,000-300,000 clocks for 768: modes 5-6 about 0.6-1.2 million clocks, 1.3-2.6 frames (E). Less for rows that did not change: only marked cells are drawn.
- The CPU writes stock memory at full speed at 1x, 4x and 8x. It waits only for commands, `$47`, video DMA, video memory writes and view writes while cells are pending. A full scroll in mode 6 may show a frame or two late.
- The bench prints the measured whole-redraw time per mode; restate SC20 from it. A board figure from the release build.
- No effect in mode 0 or with `$45` bit 0 clear: the stock machine at 1x is unchanged.

## 7. How it could be built in an FPGA; size
Inside the FPGA only: a run counter, two 9-bit adders, a bit doubler on the watch's LUT RAM write, a 2-bit register with compare, a one-picture case in the record clear. Nothing outside.

| | Estimate (E) |
|---|---|
| Walker: runs, adders, doubler, row choice | 60-110 cells |
| `$5A`, compare, waits, `view_wr` | 20-40 |
| One-picture record clear | 10-20 |
| **Total** | **90-170 cells, about 60-120 slices** (twice that if it overruns as earlier parts did) |
| Block RAM, program words | 0, 0 |

From 9,465 of 10,368 slices (V, F-235): about 9,530-9,600 (92-93%) (C). Watch the timing of the view-write wait into the CPU wait path; fix a miss by finding the path (register the wait in the access's first clock).

## 8. Tests (named units, F-228; run once each)
All in `tests/fpga-scld2r4.mjs` with programs in `fpga/sim/trace/scenarios-scld2.mjs`. The lab reference must run **without the video ROM** (stock HOME), also where `*mode` writes `$45` = 5.

| Unit | Change | Lines it exercises | New plant |
|---|---|---|---|
| `fpga-scld2r4-watch` | Modes 1-6: CPU and DMA writes, BRIGHT, FLASH, hold, windows 2-7 at odd cells (cutting a doubled character), both pictures, `FILL` beside | `stock`, run counter, doubler, row choice, cols/rows sums | `PLANT_HALF` (`sx` ignored), `PLANT_TALL` (`sy` ignored) |
| `fpga-scld2r4-view` (new) | All modes, scales 0-3; `left/top` 0, 3, 31, 32, 63, 64, 255; three writes back to back; same value; watch off; record reads through `$5C` of both pictures; `$5A` read-back and after a mode write | `$5A`, view wait, `view_wr`, one-picture clear, `view_bad`, skip at 64 | `PLANT_VIEWNOWAIT`, `PLANT_VIEWNOCLR`, `PLANT_CLRBOTH` |
| `fpga-scld2r4-speed` | Add modes 4 and 6 under LDIR and DMA at 1x, 4x, 8x; a write between two runs of one cell; print redraw clocks | clear-before-first-run, re-mark | existing `CLRLATE` |
| `fpga-scld2r4-order` | Add in mode 6: command, `$47`, video DMA, view write during a redraw and during `FILL` | `flush_wait`, `sw_act`, no deadlock | existing |
| `fpga-scld2r4-basic` | Add `*mode 3` to `*mode 6`: `PRINT`, `PLOT`, `DRAW`, `CIRCLE`, `LIST` scroll, `CLS`, mode 0 | the whole path from stock ROM | |
| `fpga-scld2r4-lost` | Mode 4 now has a live watch: recheck the expected held counts (17 a speed) and the 200,000-clock bound; change them only with the cause understood | F-234 beside longer sweeps | existing |

Also, because the front, engine ports and record RAM change: `fpga-scld2c-{regs,join}`, `fpga-scld2r1-{latch,draw1,records}`, `fpga-scld2m-{join,short,dma,dmavid}`, `fpga-scld2r2-machine`, `fpga-scld2r5-machine`, `fpga-board-{mem,memmix}`, `fpga-wait-{jam-4x,jam-8x,scld-8x}`. Check the list with `node tests/run.mjs --why`. No lab units (`core/` unchanged). Then one release build: 0 violations, at least 0.3 ns.

Docs in the same step: a STATUS line; `DECISIONS.md` F-236; `ACCURACY.md` SC20 (view now followed; redraw times; the `FILL` case); `LEAPNEXT_CHANGES.md` (stock view in modes 3-6 and `$5A` now on the board) and a message to LeapNext; the FPGA note and size figures.

## 9. Board check (with the owner's permission)
RAM load of the release build, under `out/.board.lock`, never flash. Set **Classic + * commands**. Rehearse in the lab from a fresh load; in the lab, type `OUT 39,69: OUT 47,1: CLS` after `*mode` to switch the video ROM off.

For md = 3, 4, 5, 6:
1. `*mode md`, then `PRINT INK 2;"O"; INK 4;"/"`, `PLOT 10,10: DRAW 100,50`, `CIRCLE 128,90,40`, `LIST` past a screen, `CLS`. Look: stock text and drawing fill the screen, right colours, no missing halves or stripes.
2. `PRINT AT 0,0; FLASH 1; BRIGHT 1;"A"`.
3. In mode 6: `OUT 39,90: OUT 47,0` (small view, top left), `OUT 39,88: OUT 47,16`, `OUT 39,89: OUT 47,12`, then 3 to `$5A` again. Old pixels stay outside the view.
4. `*mode 0`: the stock screen as it was.

Optionally add a check to `fpga/store/check.bas` (and `docs/OWNER_CHECK.md`): the drawing of line 9600 in modes 3-6. Its dot probe (line 9900) must read the doubled position: `x = 2*px` and `2*px+1`; line `175-py` in modes 3-4, `2*(175-py)` and one below in 5-6; bytes a line from section 2; DMA bank `256 + offset/8192`.

## 10. Risks
- **The wait on view writes can deadlock** if the start is blocked by the same write (4.2). The order unit covers it.
- Longer sweeps make video-memory writes, commands and DMA wait longer, and a program that prints all the time in modes 5-6 will see parameter writes wait. Same results.
- A moving view (`$58` every frame) in modes 5-6 costs a whole redraw a step, so it steps slower than in the lab (E).
- `$5C` right after a mode or view write can read records not yet drawn (as SC20 today; the lab draws at once). A command or `$47` first waits.
- Slices and `clk_mach`: section 7.

## 11. Owner decisions
**None.** Behaviour follows the lab and the settled rules. For information: on the board `*mode 3-6` shows the 32-column text stretched, where the lab's same command shows 64 columns (the video ROM, out of scope), and lab programs that `PLOT` past 255,175 report B there.
