# Opus review of the SCLD 2 step D1 code (2026-12-01, read-only, owner's yes)

Kept as written by the reviewer, on commits `e926891..50274bf`. The main session then checked findings 1 and 3 against
the source (both hold) and corrected the runbook for finding 1. The rest is not re-checked. Its probe scripts were in
temporary storage and are not saved. No code has been changed because of it yet.

## Opus review of step D1 code (e926891..50274bf). Read-only. Nothing in the repo changed (git status is clean). My probe scripts are in /tmp/claude-1000/-home-charlie-day-Projects-2068-Hardware-IDE/6b7d7d00-e905-4dc1-ac99-fce464274ff2/scratchpad/opus-d1/

**Verdict:** the D1 chip is sound. Modes 1 and 2 behave exactly as before. Command 7 really is stock `DRAWLN`. I found no correctness bug in modes 3-6 drawing. The findings are one small regression, two interface traps for D2 and D3, one gap in the FPGA note, and one display glitch.

### Findings, most serious first

**1. MEDIUM, for D2 (fix the runbook before D2): `MODES equ 7` would also open `*save`/`*load` screen in modes 3-6.** (I)
- In `rom-ext/commands/bank-f1.asm`, one constant does three jobs: `MODES` at :27 is used by `*mode` (:55), by `needpicture` (:320-328, called by `*save`/`*load` at :343, :387, :408, :419, :465, :610) and by the `*load` header check (:573).
- The runbook's D2 step 4 says "`MODES equ 7`". Doing that makes `*save`/`*load` screen reachable in modes 3-6 before D4.
- Failure case: in mode 6 the block count is 3 x mode = 18 banks, written through `$E0` upward. That runs past `$E5` into banks that read `$FF`. `RECBYTES` stays 2,304. A save then holds the wrong data, and a load drops what it reads.
- Fix: in D2, give `*mode` its own limit (7) and keep `needpicture` and the header check at 3 (for example `PICTUREMODES equ 3`) until D4. Change runbook D2 step 4 to say so.

**2. MEDIUM, owner decision, cheap to do now: clears take `BRIGHT`/`FLASH` from parameter 28, which every letter and point also writes.** (I, design)
- In `core/scld2.js` :400-403, `clearInks` uses `rom[28] & 0x0C`, and `drawInks` uses all of `rom[28]`. Stock's `CLS` and scroll use `ATTR_P`, the permanent colours. The chip has no copy of the permanent `BRIGHT`/`FLASH`.
- Failure case in D2: `PRINT FLASH 1;"x"` leaves 28 with `FLASH` set. The next scroll or `CLS` that does not first rewrite 28 clears the bottom line, or the whole screen, flashing.
- The lower-screen clear in `BORDCR`'s colours must also overwrite 29/30 and put them back, and no colour operation saves them. The builder flagged both. Each one is a trap at every clear site in D2.
- Suggested fix: the chip already receives the `ATTR_P` byte on every `$4D` write. Keep its bits 6 and 7 as the permanent flags and use them for clears (or use spare parameter 31). Add a save/restore pair for 29/30, or let clears take 26/27 when a parameter-15 bit says so (for `BORDCR`).

**3. LOW, fix now: `colourok` now takes mode 0 as a 256-colour mode.** (V)
- In `rom-ext/commands/bank-f2.asm` :1260-1261, `and 1 / ret z` returns "any colour" when the mode is 0. The old `cp 2 / ret nc` went on to the 0-15 check.
- I ran `out/rom-ext/bank-f2.bin`'s `colourok` with E = 200: mode 0 takes it, mode 1 refuses it, mode 2 takes it.
- Failure case: a window stream still open after `*mode 0`, then `PRINT #4; INK 200;`, gives no "K Invalid colour".
- Fix: `or a / jr z,<the 16-colour check>` before `and 1`. Add mode 0 to the test at `tests/scld2-modes.mjs:539`, which tries only modes 1-6. `tv_col` in `tell.asm` is fine: it handles mode 0 first.

**4. LOW-MEDIUM, fix the docs now (the cost matters from D2 on): redrawing the watched stock view costs no engine time, and in modes 5/6 it is 4 times bigger.** (V for the code and the JS cost; I for the FPGA cost)
- `flush`/`viewCell` (`core/scld2.js` :205-230) never set `busyUntil`.
- In mode 6 one marked stock cell is 256 picture pixels. A program that rewrites the whole stock screen every frame causes 196,608 pixel writes, about 14 ms at the invented copy rate. That is nearly a whole frame of engine and video-memory time. The simulator does not charge it, and the FPGA note, the "one command under a frame" text and the speed test do not mention it.
- Measured JS cost on this laptop: 0.97 ms a frame in mode 6, against 0.45 ms in mode 2.
- D2 turns the watch on in modes 3-6, so this becomes the normal case for BASIC.
- Fix: add it to the FPGA note, and add a speed-test row: "watch on, whole stock screen rewritten each frame, mode 6".

**5. LOW, fix now (cosmetic): switching into mode 5 or 6 part way through a frame shows see-through rows for that frame.** (V)
- When I switched to mode 5 half way down a frame, its 480-row frame had 46,592 pixels with alpha 0. The following frames were fine.
- Cause: `second` starts as zeros (`core/scld2.js:696`) and is only painted from the switch onward, but `tallFrame` (`core/scld.js:26-36`) copies all its rows. The same buffer also keeps old rows from an earlier tall frame.
- Fix: when entering a tall mode, copy the frame's own rows into `second` (`second.set(<the frame's pixels>)`), or have `tallFrame` copy only rows painted since the switch.

**6. LOW, for D3: `DRAW` off the screen.** (V for the stock ROM, I for D3)
- Stock `DRAWLN` (`home.inc` `$2841-$2852`, plus `PLOTBC`'s y check) draws up to the edge, then gives report B. `COORDS` is left at the last point drawn.
- Command 7 clips silently.
- The `$2810` patch must match stock: draw the part that is on the screen, set `COORDS` and `$5D` to the last point drawn, then give report B. The runbook only says "report B outside", which could be read as drawing nothing.

**7. LOW, tests: what they really prove.**
- **The block-copy test checks new code against new code.** It compares the block path with the new per-pixel path, and both share the new clip sums (`x0`/`x1`/`y0`/`y1`, `scld2.js` :519-520). So it cannot catch a clipping change. I ran the old chip (e926891) against the new one in modes 1 and 2 with random register traffic: window records, the view's place and scale, watch and hold, the bank in and out, stock writes, `$4B`/`$4C`/`$4F`, commands 1-5 and 10. Picture memory and records were identical over about 600 runs of 300 steps (`diff12.mjs`, `diff12b.mjs`). The only difference was the intended `BRIGHT` in command 10. (V) It is worth keeping a test like this.
- **`pixelsDiffer` is misnamed.** At `scld2-modes.mjs:377-382` it compares counts of `seen.copies`, not the pixels charged, so it says nothing about busy time.
- **One check is timed.** At :389-395 the block path must be at least 5 times quicker. That may fail on a busy Pi 400.

### Checked and right
- **Command 7 is stock `DRAWLN`.** I read `$2813-$2852`: equal sides step along x, `RRA` runs with carry clear (so half the long side), and a carry counts as reaching the long side. The test is sound: it counts each line's points, checks every stock point and finds no strays. Turning y upside down in D3 keeps the same pixels, because the rule uses only the sizes and signs of dx and dy.
- **`$48` and the mapper** remap on each write, and reset and `NEW` set it to 0.
- **Graphics sites:** the review's 13 chunk-1 sites cover all graphics. The other `GET_XY` callers are `$21A6` (`PRINT AT`) and `$2902` (the joystick), which are not graphics. `DRAW`'s arcs reach `DRAWLN` through `DRAW_L` (`$27B2`/`$27D0`), which the `$2810` patch covers.
- **The ROM fixes:** the `tell.asm` fix is right, and `*box` already copies 29/30 into window 0's record, so the builder's "`*box` must set 28" note for D3 is enough.
- **Speed test method:** it is fine. Worst-case JS costs on this laptop (V): a 65,535-step line 0.38 ms, a mode 6 clear 0.12 ms, a one-row command-2 scroll 0.21 ms.
- **"One command under a frame"** holds at the invented rate for commands 1, 2, 7, 8 and 10 (14.0 ms at most). The FPGA bandwidth figures are plausible.

### Decisions for the owner
1. **Finding 2:** keep "set 28, 29 and 30 before every clear" in the ROM, or have the chip keep the permanent flags from `$4D` and add a save/restore for 29/30. I recommend the chip change, made in D1 now.
2. **Finding 4:** should the simulator charge engine time for redrawing the watched stock view? At least the FPGA note and the speed test should mention it.
3. **Finding 1** is a runbook correction. The main session can make it; it needs no owner choice unless you want one.

### Not checked
- Nothing on a Pi 400 or in a browser window.
- I did not run the full suite, the bench or the page tests.
- `core/video-rom.js`; the demo's assembly line by line; the C3 tape code beyond the `MODES` use; `FLASH` in 16-colour tall modes beyond the existing test; the docs the main session is writing now.
