# LeapNext's software work that hardware could do

2026-12-22. Read from LeapNext's source and notes (a Sonnet survey; the main rows checked by the orchestrator). Nothing run, designed or built. LeapNext's own answers follow after its step 9b (`docs/FPGA_SCLD_HELPS_ANSWERS.md` there). Not tried on a Pi 400.
Marks: V measured by LeapNext in the simulator, C worked out, I guess. T = one CPU step at 1x; a frame is 58,688 T. File names are under `~/Projects/LeapNext/src/`.

## A. New SCLD 2 commands, best first

| # | Software today | Cost today | Hardware | State | Likely gain |
|---|---|---|---|---|---|
| A1 | `FILL` (`banks/bank5-gfx.inc` `B5_FILL`) | V: a whole mode 2 screen 58.6M T (16-17 s at 1x, 2 s at 8x); mode 5 242.6M T (69 s at 1x); one dot 2.4M T | `FILL` | planned (F-192) | 2-3 frames for a whole screen (I) |
| A2 | `BLOCK`, `FRAME`, `INVERT`, `CPLOT` in modes 0-2 with colours 0-7: each cell is asked (`$81`), changed, drawn again | V, on a trial version of P4.9: 331K, 243K, 480K T a statement; `INVERT` in mode 4 375K | a box that sets or flips dots **and recolours every cell it touches** | new, not designed | 10-20K T a statement (I) |
| A3 | `LINE` in modes 1-2 walks its cells to recolour them (`banks/bank4-text.asm`) | V: 45% of `SPIN.BAS` | command 7 with the same recolouring | new, not designed; LeapNext offered it | up to that 45% |
| A4 | `CIRCLE`, one point at a time | V: 64 frames for the `gfx-circle` program; one circle not known | a circle command, with A3's recolouring | new, not designed | large (I) |
| A5 | Full redraw of the 64-column editor | V: 29.2 frames for a screen of 60-letter lines | a "draw a run of text" command, font in video memory | new, not designed; the largest of these | 25-35% (I); the rest is LeapNext's own work |

**A1, A2 and A3 share one rule: what happens to a cell's colours when a drawing enters it.** Design them together, from LeapNext's answer.

## B. Hardware the lab has today; only LeapNext would change

| # | Software today | Cost today | With the DMA |
|---|---|---|---|
| B1 | `DIM` clears the array by CPU (`banks/ln_arr.inc`) | C: 1.4M T for 64K | 34K T (C) |
| B2 | Start-up clears 48K (`kernel/graphics/ln_scr.asm`) | C: 1.0M T, 17 of 81 frames | start-up about 20% shorter (C) |
| B3 | Deep recursion moves the stack to a bank and back (`banks/ln_spill.inc`) | V: 587,500 T each time, about 327,000 of it copying | about 0.3M T less (C) |
| B4 | A stored array replaced by one of another size (`banks/ln_arr.inc`) | C: 42 T a byte | about 95% less (C); rare |

The DMA in the lab moves a byte in 4 ticks (8 ticks = 1 T at 1x), and the CPU stops meanwhile. The board's own rate for these four: not measured.

## C. Already done in hardware, or no gain
- Editor scrolling uses the engine; line insert and delete use the DMA; sprite shapes are cleared by the engine.
- `SAVE` and `LOAD` of a picture: the DMA cannot reach storage, so nothing planned helps today.
- `FLIP`: the new bit makes the code shorter, not the wait.
- Letters (`PRINT`), `CLS`, short string moves, the key scan, palette resets, searches, multiply and divide: little or nothing to gain.
