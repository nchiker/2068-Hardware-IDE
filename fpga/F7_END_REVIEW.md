# F7 end review (after parts 4-6)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F7_BRIEF.md`, `F7_MID_REVIEW.md`, F-54 to F-73 and `docs/RUNBOOK_FPGA_ADVANCED.md` (section 3 F7, sections
5-6): parts 4-6 (commits 107b8b5 and 09a803a, plus the F7 doc hunks that went into the engine builder's c0cdbf4), the Gowin report of the build loaded on
the board, the step-end and board logs in `out/`. Marks: V measured or read in a log here, C read or argued, I opinion.

**Verdict: no blocker. F7 can close.** The design holds, the tests can fail, the board checks passed. The findings are doc honesty (fixed here) and two small
`ts_romctl` items that go in with F8's first RTL change (no rebuild or board rerun for them alone).

## What was checked and holds
1. **Gowin figures (V, `out/f7-gowin-5.log`, `out/fpga/build/ts/impl/pnr/ts.tr`, `ts.fs` built 01:02, after 107b8b5; 09a803a changed no RTL).** 0 setup and
   0 hold violations; the worst setup path is 1.411 ns, `mem/port/eng/ready_s0` to `row_l_5` (clk_sd inside the SDRAM controller), the worst clk_mach to
   clk_sd path 2.432 ns, worst hold 0.205 ns. 1.411 ns is well above the 0.3 ns stop line; before F7 the worst clk_sd figure was 1.338 ns, so the port's new
   fields cost no timing that shows above noise. 29 block RAM (the boot ROM is exactly 3), iobcheck 117 of 117.
2. **Budget (C).** +881 cells over the rebuilt default (8,653) against "stop above +900". By the brief's rule (section 8) it is within budget and is written
   as "within 100 of the line", which `budget-by-module.md` does (19 cells of margin, noise about 100). Honest, but it is not a real margin: the same RTL
   built twice gave 8,653 and 8,732 (published 976c8e2), so against the other baseline F7 is +802. Read it as **F7 used its whole cell budget**. The guesses
   were low where expected: `ts_romctl` alone is about 150 cells over its 210-350 (the 64-bit name, the 45-bit image counter, the serial writer). No Opus
   decision is needed (the rule is "above").
3. **F8 and F9 after F7 (C, from the F7 row and the runbook's limits).** Tonight's ceiling is 11,700 cells and 30 block RAM; after F7 there are 2,166 cells
   and 1 block RAM below it. F8's budget (1,100 cells, +1 block RAM) fits whole and reaches 30 block RAM. F9's budget (1,300, +1) does not: after a full F8 it
   has about 1,066 cells and **no** block RAM tonight (F-73 said so for block RAM; the cells are new). Against the 14,400 usable (NextNano's level), about
   4,870 cells remain after F7, which F8-F11's estimates (I) already take most of; the SCLD 2 question is the engine review's, not this one.
4. **F-66.** The figures are in the F7 row and section of `budget-by-module.md` only after the fixes below (the note and STATUS had copied them again).
   OVERVIEW and HANDOFF linked. The runbook's Log line (orchestrator's) also repeats them; a log is history and was left.
5. **The write guard and the latch under serial frames (C, `ts_romctl.v`; V in `fpga-board-load` tests 3, 5, 7 and `fpga-rom-map`).** After a hand-over or a
   serial start a 2068 program cannot reach bank 2: the boot ports are decoded only in BOOT, `ext_wr` goes to bank 0 only, and the serial writer needs HOLD.
   Frames 88 and 89 in RUN are refused and counted (test 3, readings 8 and 9: IERR + 1, writes unchanged); `PLANT_NOHOLD` is found. A malformed frame is
   dropped by the parser (bad sum: IERR, never TAPE ERR; n = 0, bad 87 `t`, gaps: ERR). The only way to bank 2 from RUN is a well-formed `87` (by design,
   2.1), which holds the machine in reset first. Pin 71 accepts the same frames, so a Pico that sent `57 AB 87` could reload ROMs; `PICO_BRIDGE.md` now says
   never 81 to 8F. In LOADER 0 (`--ram bram`) all three frame types are refused, 8B and the S1 menu ignored, `rd_b2` tied 0 (test 7, lint of both forms).
6. **S1 long press (C, `ts_board_rst.v`; V in `fpga-board-report`).** The press counts to `LONG` (26 bits, saturating, 54,000,000 < 2^26); the action is at the
   release: at least `LONG` gives the 1 ms menu level and no reset, `DEB` to under `LONG` the reset and no menu, never both; presses before `run` are
   ignored. `ts_top` passes no `LONG`, so the default stands, and the test checks both (the regex on the default and no `#(` on the instance). The menu level
   is 1 ms long and `ts_romctl` reloads its pulse every clock of it, so a menu from S1 resets the machine for about 2 ms (from 8B, 1 ms): harmless.
7. **Report lines (C).** 16 lines; the template RAM 1,024 bytes, one block; kind `s` (code 3); sources 35-46 in `ts_xfer_m` (NM 34); FRAMES cleared by `mrst`.
   `fpga-board-report` decodes every field.
8. **The 3-ROM rule F-58 (V, logs).** Classic unchanged: `core/` untouched since the brief (git), board CRC DF0E1EB8 in checks 1, 5, 6 and every reading of
   check 9 (frames 764 to 15,432 after the hand-over; the CRC is the stock idle frame's, F5's check); `fpga-board-boot` (BOOT_RUN, real `boot.bin`, no card):
   300 frames from the hand-over MATCH, pictures included; `fpga-board-programs`, `fpga-stock-boot`, `fpga-stock-programs` passed. Classic+\*: its banks
   reach the writer on the board (`ROM CLASSICX SERIAL BANKS 05`, LEN and SUM equal), byte for byte in the bench. LeapNext: its three images byte for byte in
   the benches (SD and serial), LEN and SUM at the writer on the board (see I1).
9. **The board checks (V, `out/f7-check9.log`, the note, the runbook Log).** Check 1 `ROM CLASSIC  BRAM   BANKS 00 S1` and the CRC; check 3 Leap V2 over
   serial with the dump equal to the simulator's leap-v2 machine at a frame count inside the FRAMES range; check 4 the menu byte for byte against
   `menu-nocard.bin`; check 5 Classic again; checks 6-7 as above; check 8 speed; check 9 LOST 0, SLIP 0, LATE 0. The "display file 1 left out" compromise
   is sound: `--compare-js` compares the file the mode shows (file 0 in mode 0), so the picture on the monitor is what is proven equal; file 1 holds what the
   earlier program left in display RAM, which a serial start does not clear (only the card route's boot program clears it). The tool fault in check 6 (the
   report read before the last byte) was a tool fix and a rerun, not a strike: correct.
10. **Speed (V and C).** 255 bytes a frame = 260 x 10 / 115,200 s = 22.57 ms + the 4 ms gap = 26.57 ms, 9.6 KB/s; the tool sleeps `ceil(22.57) + 4` = 27 ms
    plus timer slack, so 9.28-9.38 KB/s is what that code gives (about 3% slower, as written). HOME 1.76 s against 1.71 s checks out.
11. **`fpga-card.mjs` (C).** It writes files into a new or empty directory with `writeFileSync`; it never opens a device. Paths under `/dev` are refused
    after `resolve()`; a symlink to a block device fails the "not an empty directory" check (`statSync` follows it); all sizes are checked before anything
    is written. It never runs against an SD card unless a person points it at a mounted card's empty folder, which is its intended morning use.
12. **Tests that can fail (V).** Planted faults exist and are found for load (a dropped 88 frame named at its first byte; `PLANT_NOHOLD`), card (a 16,383-byte
    HOME), map (three), boot (three), spi (three). Two checks in `fpga-card` could not fail (M3, fixed).
13. **Docs.** SD pins marked C (NextNano's file; Sipeed's schematic not reached) with the gap listed; "U" for real cards in SPI mode at 7 MHz; "not tried on a
    Pi 400" in `PI_HARDWARE.md` (and now in the note); `HARDWARE_CONTROL.md` one sentence, `COMMANDS.md` one paragraph, `PICO_BRIDGE.md` 81 to 8F and present
    tense, `fpga/README.md`. `docs/FPGA_ARCHITECTURE.md`, `core/`, `fpga/vendor/` and `site/` untouched since the brief (git log empty for them).
14. **The swept-in shared docs (V, `git show c0cdbf4`).** The F7 builder's part 5-6 hunks of `budget-by-module.md` (row and section), `f7-rom-sets.md`
    (parts 4-6), `FPGA_OVERVIEW.md` (the F7 row), `HANDOFF_FPGA.md` and `STATUS.md` went in with the engine builder's part 4 commit, beside the engine's own
    hunks. Each is present at HEAD; part 3's trial figure is kept in the section as the earlier reading; the mid review's links survive. Nothing lost; only the
    commit message does not name them.

## Blockers
None.

## Important (fixed here)
- **I1. The board did not prove "byte for byte".** The note, STATUS and the runbook Log said LeapNext's files (and implicitly the command banks) "loaded byte
  for byte" on the board. The IMG line's LEN and SUM are counted by `ts_romctl` as the bytes go to the bank-2 writer, and SUM is a 16-bit additive sum; nothing
  on the board reads bank 2 back. So the board proves the right count with the right sum reached the writer (a swapped pair would not show); the SDRAM's
  contents are proven on the board only for Leap V2's HOME and EXROM (it runs from them), and byte for byte only in the benches. **Fixed** in the note (board
  paragraph and the LeapNext line), STATUS and OVERVIEW. F8's `$32` gives the first board read of the command banks: the F8 end review should check them there.
- **I2. "It contains the card's 1 s start-up wait" was false** (note, twice). The C++ model answers ACMD41 busy 3 times (`acmd41_busy = 3`), about 4 frames;
  the 1 s is only ACMD41's limit. 3,326,334 T (0.94 s) is the whole boot from reset with contention. **Fixed**, with the JS bench's interval said to be a
  different one (from the key) and the no-card pair (725,611 T JS, 960,198 T HDL) given with the contention reading marked I.
- **I3. F-66 broken again** in `f7-rom-sets.md` (the cells, block RAM, slack and margin in the parts 4-5 paragraph; `ts_romctl`'s LUT and registers) and in
  STATUS (the full Gowin line). **Fixed:** both link to the F7 row and section.

## Minor
- **M1. A refused 89 can leave the name partly shifted, and one refusal is not counted** (`ts_romctl.v` lines 110-113). The logic checks each name byte for
  `$20-$5F` (the brief says the name is stored as written: 2.7) and shifts bytes 1-7 into `nm` as they arrive. A bad byte among 1-7 refuses the frame
  (IERR + 1) with the earlier bytes already shifted in; a bad 8th byte (index 9) refuses it with **no** IERR (the `case 4'd9` has no else). Only in HOLD (the
  ROM line shows the half-shifted name until the next good 89 or a menu) and only from a sender other than the tool (which refuses such names). **For the
  builder, with F8's first RTL change (so the next Gowin build and board units cover it):** drop the character check (`chok`) from `ts_romctl`, as the brief
  says; then a refusal can only come at bytes 0-1, before any shift, and every refusal is counted; add an 89 with a bad character to `fpga-board-load` test 3
  (accepted as stored, or refused, whichever the brief then says). Saves a few cells.
- **M2. Registers after a serial start.** T80's reset leaves BC, DE, HL, IX, IY and the alternates as the previous program left them; the boot program zeroes
  them only on the card route. Stock and Leap V2 set what they use, so nothing differs; written as known behaviour in the note (fixed).
- **M3. Two `fpga-card` checks could not fail:** a path under `/dev` and a non-empty directory were checked by exit code only, and `mkdir` under `/dev/null`
  also exits 1; "nothing was written" after the planted HOME was printed, not checked. **Fixed:** the test requires the tool's own message and that the planted
  run created nothing (`tests/fpga-rom.mjs`).
- **M4. The S1 boundary is tested at 2,900 and 3,100 clocks for `LONG` 3,000,** not at `LONG` and `LONG` - 1 as part 4 asked. The code is `db >= LONG` on a
  counter that saturates at `LONG`; the 3% band is 60 ms on the board. Accepted; the builder may tighten it when `fpga-board-report` next changes.
- **M5. Check 9 was five readings a minute apart (about 4 minutes first to last), not 5 minutes.** As the brief's table says ("read once a minute for 5
  minutes"); the note's "5 minute watch" now says what was done (fixed).
- **M6. The note lacked the three-forms, demo and friend lines** of brief section 10 (they were in `PI_HARDWARE.md`, `README.md`, `PICO_BRIDGE.md`). **Fixed**
  in the note.
- **M7. OVERVIEW said "Classic ... loaded over serial".** Classic comes from block RAM. **Fixed.**
- **M8. Not on the board yet (owner's morning, as planned):** a real card (and with it the SD pins, still C), the S1 long press. Unchanged; listed in the note.
- **M9. Stray empty file `node` at the repository root** (untracked, 0 bytes, 00:23): not ours, left for the orchestrator.

## Fixed here, and what ran (once, under the heavy lock)
`fpga/figures/f7-rom-sets.md` (I1, I2, I3, M2, M5, M6), `docs/STATUS.md` (I1, I3, the review line), `docs/FPGA_OVERVIEW.md` (I1, M7, F7 closed),
`docs/HANDOFF_FPGA.md` (the review line, F8/F9 budget), `tests/fpga-rom.mjs` (M3). The test change reruns its seven units: `fpga-spi`, `fpga-boot`,
`fpga-rom-map`, `fpga-rom-map2`, `fpga-rom-map3`, `fpga-board-load`, `fpga-card`: all passed (V, `out/tests/*.log`). No RTL changed, so no Gowin run and no
board work; the board still holds the F7 build with Classic running.

## For the builder (with F8's first RTL change; not blocking F7)
1. M1: remove the name-character check from `ts_romctl` and test an 89 with a bad character.
2. M4 (optional): S1 at exactly `LONG` and `LONG` - 1.
3. F8 end review: read the command banks on the board through `$32` (the first read-back of bank 2's banks there, I1).
