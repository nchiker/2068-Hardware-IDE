# Step P: `*sprites`, many sprites from a table

**Plan, reviewed by Opus 2026-12-08 (its findings are all in here). Building.** Owner asked for it 2026-12-08, to be skipped if it did not pay.

## 1. It pays (measured 2026-12-08: Node, mode 2; not on a Pi 400)
Today: `FOR i=1 TO n: *sprite i-1,x(i),y(i): NEXT i`. Frames for one pass (60 a second):

| CPU | 8 sprites | 16 | 32 | 64 |
|---|---|---|---|---|
| 1x | 9.5 | 18.4 | 36.2 | 71.7 |
| 4x | 2.5 | 4.9 | 9.6 | 19.1 |
| 8x | 1.4 | 2.7 | 5.2 | 10.3 |

And that only places them: BASIC must also add to each `x(i)` and `y(i)`. About three quarters of the time is BASIC
(the loop, finding the array elements), which one statement removes at every speed. Expected with the word (estimate,
1,200-1,800 T a sprite): 64 sprites in about 2 frames at 1x, under 1 at 4x.

**A word that only places would not pay for moving things**, since the BASIC sums stay. So the word moves them.

## 2. The word
`*sprites s()` or `*sprites s(),f`. `s` is a number array of two dimensions, n rows (1-64). Row i drives sprite f+i-1
(f 0-63, left out 0; f+n at most 64), so sprite 0 can stay with the program.
- Columns **2**: x, y; places only. Columns **4 or more**: x, y, dx, dy, and any further columns are the program's own.
- With 4 columns each statement adds dx to x and dy to y, bounces, writes x, y, dx, dy back, and places the sprite.
- All the sprites change in the same frame (go cleared first, set once at the end), and with `*flip` as `*sprite` does.
  The sprites are shown, as `*sprite` shows them.
- Shape and mirroring stay as `*sprite` last set them. A hidden sprite stays hidden; its row is still moved.
- x and y as `*sprite` has them (bottom left, as `PLOT`). **A fraction is rounded as `*sprite` rounds it (floor of x+0.5, so -2.5 gives -2)
  and the whole number is written back,** so it is rounded once and lost. dx and dy are limited to -255..255 (report B).
- **Bounce** (owner, 2026-12-08), 4 or more columns only: x stays in 0..W-16 (W 256 in modes 1-2, 512 in 3-6), y in
  0..L-16 (L the `PLOT` lines of the mode: 176 or 368). Past the low edge: the edge, and dx = +|dx|. Past the high edge:
  the edge, and dx = -|dx|. Exactly on an edge is not past it. A sprite that starts outside snaps to the edge. The
  edges are the screen's: the camera does not move them.
- Zero is written back as stock's plain zero (never with the minus sign byte).
- Reports: **J** mode 0 or no SCLD 2; **2** no such array; **3** not two dimensions, 1 or 3 columns, more than 64 rows,
  or f+n over 64; **B** a number out of range. The mode is checked, then every row, before anything is written: a report
  leaves array and sprite records untouched (the sprites go off, as after any report).

## 3. As built (intended)
- Bank F2, where `findvar` is (room 293 bytes before the gate, 3,139 above); `sprites` first in F2's name table.
  `findvar` must also give the number of dimensions and columns. The last subscript varies fastest.
- Both number forms are converted in the bank (stock's calculator is not called: a fraction would cost 3,000 T each
  statement, for ever).
- Two passes over the array: check, then compute and write. No buffer on the machine stack.
- Records through `$60`/`$61`: write 4 bytes, read 4 to step to the next sprite.
- `BREAK` is not looked for inside the statement.
- Stated limit: about 2 frames with a command bank over slot 1 makes a program with its own IM 2 handler more likely
  to meet the old limit (`COMMANDS.md`) and fail.
- (Opus code review) `$60` and `$61` are chosen again for each row.
- No hardware change, so nothing new for the FPGA or the Pi 400.

## 4. Parts
| Part | Does |
|---|---|
| P1 | the word, typed with real keys; **measure 64 sprites at 1x, 4x, 8x and stop if over 4 frames at 1x** |
| P2 | bounce, reports, with `*flip`, fractions, `ON ERR` |
| P3 | speed test, manual, `COMMANDS.md`, a "64 bouncing" part in the Motion demo |

Tests: both forms, extra columns, f; n 1 and 64; whole and fraction forms (10/2, 0.5, -2.5), negatives; dx 0 outside;
dx past the limit; four edges in modes 1, 3, 5; exactly on an edge; starting outside; every report with array and
records unchanged; J in mode 0; 1 and 3 dimensions, 65 rows; sprites shown again after BREAK and CONTINUE; `s$()` and a
plain `s` beside it; an array not first in the variables; `*sprite` still found, `*spritesx` refused; all move in one
frame; a 64-row table of fractions timed. `rom-compare` and `programs` as stock.

Measured by the reviewer (1x): moving and placing 64 in BASIC, without bounce tests, takes 170 frames a pass.
