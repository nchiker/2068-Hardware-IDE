# F9 end review (after parts 2-6)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F9_BRIEF.md`, `F9_MID_REVIEW.md`, `F9_MOVERS_PLAN.md`, `fpga/stuck/F9-1.md` to `F9-3.md`, F-58, F-66, F-79, F-84, F-90 to F-93, the
runbook (`docs/RUNBOOK_FPGA_ADVANCED.md`, F9 and sections 5-6) and the pattern of `fpga/F8_END_REVIEW.md`: commits 1847519 to 4018d98. Read line by line: `ts_dma.v`, `ts_dma_mv.v`, the F9 parts of
`ts_contend.v`, `ts_irq.v`, `ts_machine.v`, `ts_doors.v`, `frames.mjs` (the D-F9-3 mask), `tests/fpga-mem.mjs`, the DMA scenarios of `scenarios-f9.mjs`, against `core/dma.js`, `core/bus.js`
(`portCycle`, `stall`) and `core/machine.js` (`endFrame`). Gowin reports of the three F9 builds. The board (RAM only, under the board lock; logs in `out/f9-review/`, not committed).
Marks: V measured or run here, C argued from what was read, I opinion.

**Verdict: no blocker. F9 can close.** The DMA matches `core/dma.js` in every check, order and direction; the hold and the request's pause are the JS stall; the Gowin figures are the reports';
the board checks hold where redone, and the three ROMs still load. Findings fixed here: copied figures (F-66) in four documents and a budget-table summary that the table did not show; a note
figure that was wrong (12 RAM16); an untested path (copies across `$8000` inside one piece: new unit, passes, can fail); the brief's `rom-compare-f9`/`programs-f9` units, never written (added,
pass); the missing PI_HARDWARE and HARDWARE_CONTROL lines. **What the owner must hear: F10 cannot start under the 11,700 ceiling (F-93): 430 cells are left and F10's budget is 600.**

## 1. Gowin figures (V, F-66)
- Re-read in `ts.rpt.txt` and `ts.tr` of `out/fpga/build/ts/` (stamp `dda9dd60`, the commit's own, the bitstream on the board: the report says `TS2068 FPGA DDA9DD60`) and
  `out/fpga/build/f9stamp2/A1B2C3D4/`, `11112222/`: logic 11,270 / 11,190 / 11,555 (median 11,270), registers 5,974 in all three, CLS 7,597 / 7,518 / 7,736, BSRAM 30 of 46, worst setup
  1.241 (`eng/jc` to `row_l` D) / 1.634 (`run_m` to `dq_oen`) / 1.498 ns (median 1.498), 0 setup and 0 hold violations in each: **equal to the F9 row, F-92 and F-93.** F-92's per-module claim:
  `mem/port/eng` own LUT + ALU 127 + 50 = 177 (`dda9dd60`), 126 + 50 = 176 for `A1B2C3D4` before and after F-92 (`ts_syn_rsc.xml`): equal. No RTL or board file changed after `dda9dd6`
  (`git diff dda9dd6 HEAD -- fpga/rtl fpga/boards fpga/gen-board.mjs fpga/boot fpga/build` is empty), so the board's build is the committed design.
- Medians of three stamps everywhere a figure is read against a limit (part 2, part 4b, part 5); nothing estimated is presented as measured; the estimate misses are labelled (F-90, F-91).
- **E1 (fixed): F-66 copies again.** STATUS (948 cells, limit 980, 11,270, 1.498 ns, 30 BSRAM), OVERVIEW (11,270, 30 BRAM, 1.498 ns), the FPGA note (its own line 3 says it does not repeat
  figures, then its "Cells" section did) and HANDOFF ("100 over 11,270"): each now links to the F9 row. The stuck pages and F-90 to F-93 keep theirs (they are the decisions' record).
- **E2 (fixed): the budget row's summary was in a fifth cell** of a four-column table (GitHub drops it): folded into the start of the measured cell as the row's headline, marked re-read here.
- **E3 (fixed): the note said "LUT RAM (12 RAM16)".** The build has 61 RAM16 against F8's 55: 6 added (the mapper's tables); the brief's display FIFO was never built (byte-serial movers).
  The count is now only in the budget row.

## 2. The board checks (V where redone, C where read)
The claims were only in the note and STATUS; **the builder kept no board log** (the F8 review's M4, again). Redone here on `dda9dd60`, RAM loads only, no flash, no card write, no BL616 console:
- **Check 1:** `CLOCK OK`, `ROM CLASSIC BRAM`, CRC DF0E1EB8, `GW 0`, `DMA 0000 000000 E 0`, LOST 0, SLIP 0, LATE 0.
- **Check 2 (`$04`):** CLASSICX by `fpga-load.mjs --banks roms/commands.bin` (LEN/SUM equal, `ROM CLASSICX SERIAL BANKS 05`, `GW 1`, CRC DF0E1EB8); `OUT 39,4: PRINT IN 47` printed **81**, and
  `fpga-screen.mjs --compare-js classic-f9 --keys` found the screen equal to the JS F9 fit's at frame count 774. So 81 is compared with the JS F9 fit (`tests/fpga-f9-fit.mjs`, `$04 = $51`), not a constant.
- **Check 5 (speed), with a line of my own:** `PRINT "KEPT": *dma 255,16384,0,0,6912: PAUSE 1: LET f=@frames: FOR i=1 TO 40: *dma 0,0,255,16384,6912: NEXT i: PRINT @frames-f` printed
  **33 on the board and 33 on the JS F9 fit** (screens equal at frame count 2336), `DMA 0052` afterwards (82 goes: two a 6,912-byte copy), LATE 0. **Can it fail? Yes:** my first try copied
  bank 0 to the screen before anything was put there; the board showed an earlier session's bytes (D-F9-2, the SDRAM keeps them through a RAM load) and the compare said DIFFERENT by 714 bytes.
  The builder's 46 / 31 / 38 frames could not be re-read (no log and the exact lines are not recorded); they come from the same tool path, which compares with the JS F9 fit after the same keys.
- **Check 6:** menu (frame 8B), key 0: Classic, CRC DF0E1EB8, `GW 0`. **LeapNext (F-58):** its three images loaded over serial (LEN and SUM equal at the writer, not started; it needs SCLD 2);
  the menu and key 0 again: Classic, CRC DF0E1EB8. The card's menu lists Classic, Classic+\*, Leap V2 (no LeapNext set on the owner's card).
- Not redone: 3, 4 (memory.tap, dma.tap; minutes of tape each) and 7. **The board is left with the F9 build and Classic running.**
- The `fpga-screen --compare-js` path can fail (C, read): it exits 1 if no frame count in FRAMES-2 .. after+2 is equal, and the JS machine types at frame 250, so an early dump fails.

## 3. The three ROMs (F-58) and stock
- `core/`, `roms/`, `tests/rom-compare`, `tests/programs` unchanged by F9 (`git log 1847519^..HEAD` on them is empty), so `programs` and `rom-compare` still match stock (last passed 2026-12-20
  03:12, inputs unchanged). **The brief's `rom-compare-f9` and `programs-f9` (section 7) were never written:** added (the F8 pattern with `--fit tests/fpga-f9-fit.mjs`) and run once (V): `rom-compare-f9` 1,140 same, 0 different (97 of 97 words with a case), `programs-f9` 26 of 26 same.
- Classic: CRC DF0E1EB8 (above). Classic+\*: checks 2 and 5. Leap V2: the builder started LEAPV2 from the card (key 2); not redone. LeapNext: loads (above).
- The boot ROM's FINDW fix (mid review): the card's key 1 started CLASSICX in the builder's check 6 (not redone; the serial route above does not go through FINDW).
- **`$04` and FIT0 in one place:** on the board yes (`ts_top.v` `FIT0_V` from `MEM_ON`/`DMA_ON`, `$04` from the same). The BOOT_RUN bench still has its own `8'h51` (mid review M2 asked for one
  define): a copy, which `fpga-rom` map test 1 expects; minor (M1 below).

## 4. The DMA against `core/dma.js` (C line by line, V by the units)
- **Registers:** `$F0` 1, `$F1` `{ERROR, MORE}`, `$F2` index (`v & 15`), `$F3` the byte at the index then +1, bytes 0-11 writable (each write drops MORE and `left`, keeps ERROR, as `abandon()`), 12-15
  read-only (index steps), `$F4-$FF` 0, stop = abandon + status 0 + error byte 0. ERROR is `err != 0`, which equals JS's separate status bit in every reachable state (set only by the checks,
  cleared with the error byte by stop and kept 0 by a successful piece). Reset all 0.
- **Checks in JS order:** error 1 (`kept`, target place not 0/1 (fill and video are places with no buffer here), `target >= size`, and for a non-fill source the same) before error 2 (`target < $4000`
  in place 0, `target + length > size`, source likewise, a fill having no source range); sizes `$10000` and `$1C0000` (224 x 8K, the system bank is not a DMA place). The 25-bit sums cannot overflow.
  `fpga-dma-regs` has the edges (`target = size`, length 0, `size` and `size + 1`, errors 1 and 2 at once) and the order plant.
- **Go:** MORE clear: the checks, `left = length` or 0; `left == 0`: no hold; else n = min(left, 4,096), H = ceil(n / 2) (`hof`), `left -= n`, MORE = `left > n`. MORE set: no checks. Equal to `go()`.
- **Direction and bytes:** down exactly when same place, `target > source`, `target < source + length` (fill never); down starts at `source + length - 1` and continues across pieces; fill writes
  `desc[1]`. An overlapping copy reads each source byte before any write can reach it (C: in both directions the write of address X comes after the read of X, and the word read-ahead only reads
  earlier, which is what `copyWithin` gives); `fpga-dma-move-ovl` (d = 1 to 33, both directions, places 0, 1 and the display file) is equal and finds the NODOWN plant.
- **The hold:** `ts_contend` holds the edge ending R3 (`dma_first`) and H - 1 more (`dh`): H held T-states, the instruction ends where JS's does (rows and records equal in `f9-dma-go`, every length);
  the hold-short plant is found (kind stop). H = 1 works (dh = 0); the plant's `H - 2` wraps for H = 1, bench only.
- **The request:** a 5-bit count of phase-6 events from the rise, not counted while `pause && straddle`; with no pause it clears at line 0 T 31 exactly as the old `clear_point`; `straddle` is set at
  the rise and cleared by the next instruction's first fetch (`pfx` skips CB/ED/DD/FD bytes), so only the go of the instruction during which the request rose pauses it, as `endFrame`'s `waited`.
  `pause` is H phase-6 samples from R2 (`pw`, set by S_FIN at clock 4, before R2's phase 6): the JS window `[t0, t0 + 8H)`. `f9-dma-int` and `f9-dma-int2` equal; the no-pause plant is found (kind int).
- **The picture mask (D-F9-3):** `frames.mjs` masks a group only if it is painted in `[tw, tw + 16)` after the JS write of a DMA byte to its bitmap or attribute byte: exactly the two 8-tick groups between
  the JS write and the HDL's (t0 + 24 + 4k against t0 + 8 + 4k). It is the measured difference, inside the owner's 24 (F-84, F-92 (6)); an early byte (outside to the left) or a late one (D = 32, found
  at frame 6, x 64) fails. `f9-mv-disp` (8 pixels masked) and `f9-mv-sweep` (32) pass.
- **The 20-tick window after a hold (the note's U): judged C, no CPU read can see it.** Byte k lands at t0 + 24 + 4k, the last at most t0 + 4n + 20; the CPU is released at t0 + 16 + 8H and runs the I/O
  T3, so the `OUT` ends at t0 + 24 + 8H >= t0 + 4n + 24, at least 4 ticks after the last byte, and neither the hold nor the I/O T3 has a memory access. Only the picture sees the 16 ticks (the mask).
  This rests on `late` staying 0 (every move scenario prints `MVFLAGS late 0 bad 0`, and a missing line fails the unit). The note now says so.
- **The planted faults are real** (V, logs of the last run and the defines read): NODOWN (`down` forced 0, kind ram in `f9-mv-ovl`), LANE (lane + 1, ram in `f9-mv-a`), D32 (`D_LOAD` 31, pic in
  `f9-mv-sweep`), hold-short (stop, `f9-dma-go`), no-pause (int, `f9-dma-int`), H16 without st0 and EXROM without st0 (din, `f9-door16`, `f9-tape0`), the check order (din), and part 1's five; each
  must be found under its kind (the mid review's rule). Run here too: NODOWN and LANE on the new `f9-mv-cross` (both found, kind ram).
- **E4 (fixed): copies across `$8000` inside one piece were not tested.** No scenario had a place-0 source or target crossing from the display RAM (port A) to the SDRAM, which is where
  `ts_dma_mv` changes path: the first SDRAM word read ahead from `$8000` (`S_INIT`), a down copy reading on below `$8000`, display bytes paced after fast SDRAM bytes. Added `f9-mv-cross` (12 single
  goes and one two-go down copy, up and down, overlapping, place 1 both ways, a fill, 4,096-byte pieces crossing mid-piece) and the unit `fpga-dma-move-cross`: MATCH rows, records, end RAM,
  MVFLAGS late 0 bad 0 (V), and it finds the NODOWN and LANE plants.

## 5. The missing `fpga-f9-memory` unit
Not written (STATUS, HANDOFF and the note say so). What that leaves: `demos/memory.tap` (200 frames) and `demos/dma.tap`, and the typed `*put`/`*get`/`*store`/`*fetch` of part 4's list, are
never trace-compared on the bench; they are checked on the board only, by the idle screen against the JS F9 fit's and by the typed speed lines. The paging they use is covered row for row by
`f9-slot0-7`, `f9-banks` (`tests/memory-banks.tap`, every bank marked and read back) and the move scenarios; the commands' own code is the JS ROM's either way. So the end results and the frame
counts are checked, the intermediate pictures and rows are not. **Not blocking; write `fpga-f9-memory` (and `dma.tap` 100 frames) with F10's first HDL change**, when every F9 unit reruns anyway.

## 6. Docs
- STATUS, HANDOFF, OVERVIEW: E1 and the review lines; OVERVIEW's F9 row had two cells of three (fixed). DMA.md: the F9 paragraph links the note, no figures: holds.
- **E5 (fixed):** `PI_HARDWARE.md` had no F9 row in the three-forms table (CLAUDE.md): added ("not tried on a Pi 400"). `HARDWARE_CONTROL.md`'s Memory section said new RAM is cleared at power-on,
  which the board does not do: an FPGA line with D-F9-2 added. `$F0-$FF` there already points to `DMA.md`.
- The note: E1, E3, the U window (section 4), D-F9-2 as seen on the board, what the bench does and does not test (section 5), the review's board re-checks.
- D-F9-3's wording "16 ticks, accepted up to 24" is in the note, DMA.md and `frames.mjs`; F-92 (6) also named `known.mjs` and `docs/ACCURACY.md`, which hold no FPGA picture differences (`known.mjs`
  lists the compare masks M1-M6; D-F9-3 is a picture mask in `frames.mjs`). Left as is (M3).

## 7. F-93's consequence (for the owner)
F9 ends at 11,270 cells (median), 430 under the owner's 11,700 ceiling for the advanced steps, with slices at 73.3% (highest stamp 74.6%) against the runbook's 75%. F10's budget is 600 and F11's
800, so **no further feature step can start until the owner raises the ceiling or makes room** (the lean build's developer plumbing, F-52's HDMI savings; F-93 (5)). That is the runbook's own
morning question, not a 20K no-fit: the machine places and meets timing at 54% of cells, so the pre-approved second Fable review is not triggered (F-66, the owner's answer).

## Blockers
None.

## Minor (not blocking; for the builder when the file is next touched)
- **M1.** The BOOT_RUN bench's `FIT0 = 8'h51` is a second copy of the board's `FIT0_V` (mid review M2): take it from one define with `tests/fpga-rom.mjs`' `boot_ports`.
- **M2.** Board parts keep no log (F8 review M4, again): `tee` the session into `out/` and name the typed lines in the note, so a reviewer can re-read the figures.
- **M3.** D-F9-3 is not in `known.mjs` or `docs/ACCURACY.md` as F-92 (6) said; either add a line there or amend F-92 (6) to the places it lives.
- **M4.** `ts_dma_mv`: a down copy whose source descends below `$8000` keeps reading SDRAM words below the crossing (bank-0 offsets `$7FFC` and down, at most two, discarded: harmless, `f9-mv-cross`
  equal); and `pace_skip` never leaves a read out for the refresh while the target is the display file (paced to one word in two T-states, so the refresh still finds slots, C; no bench measures
  the refresh gap during a place-1-to-display copy). Neither changes a result.
- **M5.** The owner's own S1 held 2 s with the new boot ROM is still not tried (mid review M5).

## Fixed here, and what ran (once each)
`fpga/figures/f9-memory-dma.md`, `fpga/figures/budget-by-module.md` (the headline, no figure changed), `docs/STATUS.md`, `docs/FPGA_OVERVIEW.md`, `docs/HANDOFF_FPGA.md`, `docs/PI_HARDWARE.md`,
`docs/HARDWARE_CONTROL.md`, `fpga/sim/trace/scenarios-f9.mjs` (`f9-mv-cross`), `tests/fpga-mem.mjs` (group `cross`), `tests/run.mjs` (`fpga-dma-move-cross`, `rom-compare-f9`, `programs-f9`).
No RTL changed: no Gowin run. Board: as section 2. Tests (V): `node tests/run.mjs --all --jobs 6` once: **56 passed, 0 failed** (the units my edits to `fpga/sim/trace` reach, every F9, F8, stock and board unit, `fpga-dma-move-cross`, `rom-compare-f9`, `programs-f9`). The step-end units had last passed before F-92 changed `ts_sdram.v`, so they ran once by name on the final RTL: `fpga-board-boot` (543 s), `fpga-board-programs` (306 s), `fpga-f8-classicx` (825 s) **PASS**.
