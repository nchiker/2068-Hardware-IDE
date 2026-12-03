# Opus review of the SCLD 2 step D2 code (2026-12-03, read-only, owner's yes)

Reviewed `bcab940` + `d182a74`. Fixes made after it by the main session (see the end).

**Verdict:** D2 is sound. The geometry table is complete for every path checked; the four patch sites match stock; the
jump table is the same in all three images. Printing, `AT`, comma, `TAB`, `CHR$ 8` wrap, cursor-left in the editor,
`LIST` with "scroll?", auto-list, `INPUT AT` and the lower screen growing all behave as stock, in 64 columns. Two real
bugs, both cheap to fix; one documented limit wrong; the rest test gaps and owner's choices.

## Findings, most serious first
1. **HIGH, fixed: leaving mode 5/6 with a lower screen over 24 lines hung the machine** (`rom-ext/commands/bank-f1.asm`,
   `modeto`). `*mode` runs stock `CLS`, which does not reset `DF_SZ`. In mode 5/6 `PRINT #1` can grow the lower screen to
   47 lines; the 24-line `CLS_B` then got B = 31 and cleared below line 0. Typed in mode 5:
   `10 FOR i=1 TO 30: PRINT #1;i: NEXT i: *mode 0`, `RUN`: garbage, PC stuck at `$0997`. A typed `*mode 0` was safe
   (the main loop's `CLLHS` resets `DF_SZ` first). **Fix:** `modeto` sets `DF_SZ` to 2 first, as stock's main loop does.
2. **MEDIUM, fixed: auto-list was drawn in the border's colours** (`rom-video/text64.asm`, `clr_rows`). For the lower
   screen it set the chip's temporary colours (26/27) from `BORDCR`; stock `TSLIST` clears the lower screen with no
   `DO_ATTS` after it, so the listing printed in them. `*mode 3`, `BORDER 1`, `10 REM hello`: ink 7 on paper 1.
   **Fix:** parameters 29 and 30 are written from `BORDCR` directly; 26/27 are left alone. (Not colour save2/restore2:
   `$084B` holds that slot while the lower screen grows.)
3. **LOW, fixed (docs): "machine code through the ROM's table gets 32x24" was wrong.** Every S0 entry jumps to a call-in
   stub that calls the jump table, so a caller gets the current image's routine (checked: `CALL $0939` in mode 5 scrolls
   64x48). The real limit: routines that return a screen address (`DF_CC`) give a cell index in modes 3-6.
4. **LOW, owner's choice: the scroll leaves the lower screen where it is.** Stock `SCRL1` moves the lower lines up with
   the upper screen, so `PRINT #1` text climbs; D2 keeps it at the bottom. Now written in `COMMANDS.md` and the manual.
5. **LOW: test gaps.** Findings 1 and 2 (tests added); comma, `TAB`, `CHR$ 8` across a line end, cursor-left past
   column 0, `PRINT #1` during a scroll (checked by hand, right; no tests yet). Letters with no scroll are not slower:
   200 x `PRINT AT 0,0;` 30 letters: mode 0 348 frames, mode 2 374, mode 3 326, mode 5 326.
6. **The listed limits.** `BRIGHT 8`/`FLASH 8` draw as 0: real but small; a cheap chip fix is a "keep the cell's flag"
   choice in parameter 28 (bits 4-5), a 2-bit mux in an FPGA. **Owner's choice, can wait.** `DF_CC` as a cell index:
   acceptable. The `$0E72` patch's ~20 T-states a command: not a cost in stock mode 0 (`*mode 0` turns the video ROM
   off). FPGA image select: fine; only `*mode` writes the mode; a program's own `OUT` would change the image under the
   64-column counters (noted in `SCLD2_REGISTERS.md`).

## Checked and right
Patch sites against `home.inc` (`$0E72` 8 bytes, flags as stock; `$2254` with the `JR C` at `$2252` landing just after;
`$225B`; `$150F` keeps the carry `SBC` needs). Same jump table, font, tape messages and `PLOTBC` at `$263E` in all three
images. `rom-compare-video` SAME after the D2 build. `PICTUREMODES` 3, `*mode 7` refused. Print position
(`C = 65 - column`, `B = ROWS - line`); AT limits 22 and 46 give report 5. `SCR_CT` and "scroll?" after 22 or 46 lines.
`INPUT AT 15` grows the lower screen as stock. Typed `*mode 0` after 64 columns leaves the system variables as stock.

## Not checked
`LPRINT` with a printer; `COPY`; colours in modes 4 and 6; interrupts while the screen bank is shown; windows (D4) and
`PLOT`/`DRAW` (D3) in modes 3-6; a Pi 400.

## After the review (main session)
Findings 1 and 2 fixed with tests in `tests/scld2-text64.mjs`; both tests fail on the old ROMs (`DF_SZ` 31; the listing
not readable on paper 7) and pass on the new. Findings 3, 4 and the FPGA line written into `COMMANDS.md`, `STATUS.md`,
`MACHINE_PLAN.md`, `SCLD2_REGISTERS.md` and the manual.
