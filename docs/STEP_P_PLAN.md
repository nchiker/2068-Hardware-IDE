# Step P: `*sprites`, many sprites from a table

**Plan only (2026-12-08). Not reviewed, not built.** Owner asked for it 2026-12-08, to be skipped if it did not pay.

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
`*sprites s()` where `s` is `DIM s(n,4)`, n 1-64: row i holds x, y, dx, dy of sprite i-1.
- Each statement adds dx to x and dy to y, writes them back into the array, and places the sprite.
- All the sprites change in the same frame (go is set once), and with `*flip` as `*sprite` does.
- Shape and mirroring stay as `*sprite` last set them: set each sprite once, then loop on `*sprites`.
- `DIM s(n,2)`: places only, nothing is added.
- x and y as `*sprite` has them. Whole numbers; a fraction is rounded as `*sprite` rounds it, and the rounded value is
  what is written back.
- **Edges (owner to choose; recommended: bounce).** A sprite that would leave the screen of the mode stays at the edge
  and its dx or dy changes sign. The other choices: wrap to the far side, or do nothing and let the program test.
- Reports: 2 no such array, 3 not 2 or 4 columns or more than 64 rows, B a number out of range. Every row is checked
  before any sprite moves or any value is written, so a report changes nothing.
- A hidden sprite stays hidden; its row is still moved.
- `@touch(n)` is unchanged.

## 3. As built (intended)
- Bank F2, where `findvar` (the array search of `*store`) already is; room 293 bytes before the gate, 3,139 above.
- Numbers in the array's whole-number form are read in the bank; others go through stock's conversion, as `*sprite` does.
- Records are written through `$60`/`$61`, which steps on from one sprite to the next.
- `BREAK` is not looked for inside the statement (it is under 2 frames).
- No hardware change, so nothing new for the FPGA or the Pi 400.

## 4. Parts
| Part | Does |
|---|---|
| P1 | the word for `(n,2)` and `(n,4)`, typed with real keys; **measure at 1x, 4x, 8x and stop if 64 sprites take over 4 frames at 1x** |
| P2 | edges, reports, with `*flip`, fractions, `ON ERR` |
| P3 | speed test, manual, `COMMANDS.md`, a "64 bouncing" part in the Motion demo |

Tests: both table shapes; n 1 and 64; each report leaves array and sprites untouched; an array that is not first in the
variables; a number array and a simple variable of the same letter; all move in one frame; `rom-compare` and `programs`
as stock.
