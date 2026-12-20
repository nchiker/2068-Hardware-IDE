# F8 end review (after parts 4-6)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F8_BRIEF.md`, `F8_MID_REVIEW.md`, `fpga/stuck/F8-1.md`, F-58, F-66, F-79, F-85, F-89 and `docs/RUNBOOK_FPGA_ADVANCED.md`
(F8, sections 4-5): commits 958e495 (I1-I5, parts 4-5) and cf5e4cd (part 6), the Gowin reports in `out/fpga/build/ts/`, the unit logs in `out/tests/`, and the board
itself (read-only checks and RAM loads under the board lock). Marks: V measured or read in a log here, C read or argued, I opinion.

**Verdict: no blocker. F8 can close.** The design holds, the Gowin figures are the measured ones, the board checks hold where I could re-run or recompute them,
and the three ROMs still work. The findings are doc honesty (F-66 copies again), one unit dependency that let the door-address check go stale, and the missing
OVERVIEW and PI_HARDWARE lines: fixed here. **F9's cell gate is met** (see 7); whether F9 starts tonight is the runbook's clock rule, not this review's.

## What was checked and holds
1. **Gowin figures (V, F-66, F-79).** `out/f8-gowin.log`, `ts.rpt.txt`, `ts.tr` and `gwsynthesis/ts_syn_rsc.xml` of the build at 06:03 give exactly the F8 row's
   figures: 9,858 logic (8,168 LUT + 1,360 ALU + 55 RAM16), 5,166 registers, 6,651 slices, 30 of 46 BSRAM; worst setup 1.603 ns (`run_m` to `mem/port/eng/dq_oen`,
   clk_mach to clk_sd), worst hold 0.319 ns (`u_rst/u_lb`), 0 and 0; clk_mach Fmax 33.273 MHz, 18 levels. Own cells: `u_m` (ts_machine) 312 LUT + 8 ALU, 22
   registers; `u_gw` 157 LUT, 71 registers, the store's 1 BSRAM; `u_doors` 188 LUT + 15 ALU, 37 registers. **The build is the committed RTL:** every source copied
   into `out/fpga/build/ts/` equals its file at 958e495 except for absolute paths in parameter strings and `ts_top.v`'s two generated defines (stamp
   `A37FED4F`, `HDMI_AUDIO`); the board reports `TS2068 FPGA A37FED4F`. Nothing estimated is presented as measured; the estimate miss is labelled (F-89).
   Two attribution notes added to the row (not new figures): part 5's F7 per-module baseline is a full-build run whose report was not kept, while part 1 used a
   synthesis-only baseline (`ts_machine` 153 vs 135), so "+134 in the skeleton" mixes recipes; and the machine grew +324 while the listed modules grew about +631,
   so about 300 cells left other modules or the packing (I). The total binds (F-79), so neither changes a decision.
2. **F-89 (C).** The decision is on V figures, the cut candidates are rightly called unmeasured, and the room arithmetic is right: 11,700 - 9,858 = 1,842.
3. **Board checks (V where re-run here, C where read).** The claims are only in `docs/STATUS.md` (part 6 kept no board log in `out/`), so I re-did what is cheap
   and read the tools for the rest:
   - Check 1/10 (V): the board was running the F8 build with `ROM CLASSIC  BRAM   BANKS 00 S1`, `GW 0 BANK FF DOOR 0 ENT 0000`, CRC DF0E1EB8, LOST 0, SLIP 0, LATE 0.
   - Check 3 (V): `fpga-load.mjs --banks roms/commands.bin --name CLASSICX` gave LEN/SUM equal, `ROM CLASSICX SERIAL BANKS 05 S1`, `GW 1 BANK FF DOOR 0 ENT 0000`, CRC
     DF0E1EB8. The brief asks for the JS F8 fit's frame 199, and `--js-crc` has no `classic-f8` choice, so the builder compared with the stock constant; computed
     here from the cached `gw-boot-fill` trace (the F8 fit from power-on with the banks): **frame 199 is DF0E1EB8**, as the stock `boot` trace's (same CRC routine
     as `--js-crc`). So the check holds as the brief wrote it.
   - Check 4 (V): typed again; `76`, and `--compare-js classic-f8 --keys` equal at frame 1072 (FRAMES 1074 to 1254).
   - Check 6 (V, partly): `*FILL 40` typed again gives `DOOR 1 ENT 0003` (screen not re-compared).
   - Check 5 (V by computation): the five printed sums equal `roms/commands.bin`'s 8K page sums computed here (42606, 62287, 42413, 20311, 58554); 57344 is 8,192 x `$FF`
     (past the last bank). The read-back program (`gateway-readback.asm`) was read: `DI`, `$35` read, n = 0 to the count inclusive, a correct 16-bit add with carry,
     `cnt` at 32848 as the BASIC lines PEEK. This closes the F7 review's I1 to the level of **16-bit additive sums** (a swapped pair would not show); the note
     now says so.
   - Can the screen checks fail? (C, `tools/fpga-screen.mjs`): `--compare-js` exits 1 if no frame in the window FRAMES-2 .. FRAMES-after+2 is equal; the JS
     machine types at frame 250 or loads the tape at 200, so a dump taken before that fails rather than passes. "Equal to JS" really is the JS F8 fit
     (`tests/fpga-f8-fit.mjs` machine `classic-f8`), not the HDL. Check 9's 561 is read from the screen, so an equal screen is an equal figure; the JS figure
     comes from the JS F8 fit (`fpga-f8-speed`), independent of the HDL. The GW line's `ENT` is not compared with anything (JS has no counter): it shows a door fired.
4. **The three ROMs (F-58).** Classic: board CRC DF0E1EB8 (V above); `core/`, `tests/rom-compare`, `tests/programs`, `roms/` untouched since F7 except
   a256bec's three `allow.mjs` entries, whose effect on the stock comparisons is nil (the mid review read them); `programs` and `rom-compare` passed on that tree
   (`out/tests/*.log`: SAME, 26 of 26 and 1,140 of 1,140) and are skipped since as unchanged: still matching stock. `fpga-board-boot`, `fpga-board-programs`
   passed on the final RTL (06:21-06:24). Classic+\*: as 3 above. LeapNext: register pair and `$32` equal the JS map on the bench (part 1); **loaded here on the F8
   build over serial** (three files, LEN and SUM equal at the writer, not started), then the menu and `0`: Classic, CRC DF0E1EB8, `GW 0`. The board was left so.
5. **Mid review I1-I5 (V by the code and the logs).** I1: the `xy` flop is in `ts_machine` (`cb` needs `!xy`; `xy` cleared at reset, intack and HALT), `gw-io` has
   the four prefix cases eight times over, `PLANT_GW_NOXY` found. I2: `cat2`, `era2`, `gw-leave`, `gw-leave31` and `PLANT_GW_LEAVE` (found at row 419). I3:
   `gw-tape` and its three negatives, `gw-ret-f4`, `gw-store-f4` (H0 false, store kept on both sides), `tape-w`, `tape-n`, `open0`, `put`, `gw-ret6`. I4:
   `exromProblems` in `roms.mjs`, stock accepted and a damaged byte at each of the 7 places refused (`fpga-f8-fit.log`). I5: the set-equality (24 addresses plus the
   two data watches, planted mistype found) and the split into five door units. Unit logs: fill 6, words 11, tape 8, direct 13 scenarios equal; 7 door plants
   found. Part 5's FIT0 item: BOOT_RUN has `$40` and `fpga-rom` expects CLASSICX accepted.
6. **The cold-boot K1 caveat (C).** Recorded in STATUS, HANDOFF and the note: `gw-boot-fill` is equal row for row up to frame 297, where the first typed key
   reaches `BIT 7,(HL)` after a `RET` (WZ `02E4` vs `7FE4`; F differs only in bits 3 and 5, as K1 predicts). The unit accepts only exit 3 with "KNOWN STOP K1" at
   frame 250 or later, so a real difference earlier still fails. One thing was not said: that run's pictures are not compared once it stops (now in the note;
   the boot picture is covered by check 3's CRC, equal to the JS F8 fit's frame 199). The `fpga-f8-classicx` unit had never passed on record (its only log,
   05:17, is the failing run from before the K1 rule; it is not in `out/tests/passed.json`): **run here once** (see the end).

## Blockers
None.

## Important (fixed here)
- **E1. F-66 broken again.** STATUS (parts 0-5 line), OVERVIEW (parts 4-5 row) and HANDOFF (parts 4-5 line) copied the cells, registers, block RAM and slack.
  **Fixed:** each links to the F8 row. (The stuck page and F-89 keep theirs: they are the decision's record.)
- **E2. The door-address set-equality could go stale.** It lives in `fpga-f8-fit` (part `fit` of `tests/fpga-gw.mjs`) and reads `fpga/rtl/board/ts_doors.v` by a path
  built at run time, which `tests/run.mjs` does not follow; the unit's uses were `tests/fpga-f8-fit.mjs`, `core`, `commands.bin`. A mistyped door address in a later
  RTL change would have been SKIPPED as "nothing it uses has changed". **Fixed:** `ts_doors.v` added to the unit's uses; the unit ran once (0 s, see the end).
- **E3. OVERVIEW had no part 6 and no close** (the agent rule of the runbook): rows added for part 6 and this review. `PI_HARDWARE.md` had no F8 line in the
  three-forms table (CLAUDE.md): added, "not tried on a Pi 400".
- **E4. STATUS said 25 door scenarios**; there are 38 (plus 7 door plants). Fixed. The note had no board paragraph (the F7 note has one): added, with the sum caveat.

## Minor (not blocking; for the builder when the file is next touched)
- **M1. The doors units are not under 30 s** (fill 594 s, words 949 s, tape 955 s, plants 353 s, direct 51 s). One typed scenario is about 86 s (60 frames,
  3.5 million rows), so 30 s is not reachable without shortening, which the brief forbids before splitting. **Accepted as is**; when `tests/fpga-gw.mjs` next
  changes, split `words` and `tape` into units of at most 4 scenarios (on this 8-core machine that brings the wall time of a door rerun from about 16 to about 6
  minutes). Not worth a rerun now.
- **M2.** The set-equality checks the 24 door addresses, not the patch targets (`t_xxxx` constants are matched and then ignored) nor the 11 patch pairs, and its list
  of `command-hw.js` names is typed by hand. A door address added to `command-hw.js` under a new name would not be required. Extend it with F9's door changes.
- **M3.** `ts_machine.v` defines `XYTERM` with `` `define `` and never undefines it (a global macro in Verilog); harmless now, rename or `` `undef `` it at the next edit.
- **M4.** Part 6 kept no board log (F7 kept `out/f7-check9.log`); the checks are claimed only in STATUS. Future board parts: `tee` the session to `out/`.
- **M5.** `fpga-screen.mjs --js-crc` has only the stock `boot` choice; the brief's check 3 needs the F8 fit. Add a `classic-f8` choice (the `gw-boot-fill` trace) when
  the tool next changes.
- **M6.** The mid review's M2 (allow entries not scoped to the F8 fit), M4 ("not in F8" line placement: now printed by every door group) and M5 (only `@frames`
  traced among the `@` functions) remain; none blocks.

## F9 after F8 (V figures only)
F8's measured total is 9,858 cells and 30 BRAM. Room under tonight's 11,700 is **1,842 cells: at least 1,160, so by F-85 F9 may run whole** (and far above the
memory part's 350). Block RAM is at tonight's 30 ceiling; F9 uses none (F-85), so the F9 build's BRAM must stay 30. **The clock:** the runbook says F9 starts
only if F8 closed by 05:30 (latest start 06:30); this review ends after 07:00, so by the runbook's own timeline F9 does not start tonight. That is the
orchestrator's call under the runbook, not a review finding.

## Fixed here, and what ran (once each)
`docs/STATUS.md` (E1, E4, the review line), `docs/FPGA_OVERVIEW.md` (E1, E3), `docs/HANDOFF_FPGA.md` (E1, the review line), `docs/PI_HARDWARE.md` (E3),
`fpga/figures/f8-gateway.md` (board paragraph, K1 picture note), `fpga/figures/budget-by-module.md` (the build's stamp and the two attribution notes; no figure
changed), `tests/run.mjs` (E2). No RTL changed: no Gowin run. Board (RAM only, under the board lock): read-only reports, CLASSICX and LeapNext loaded over serial,
two typed lines, the menu; left with the F8 build and Classic running (CRC DF0E1EB8).
Units, once each under the heavy lock: `fpga-f8-classicx` **PASS** (629 s: androids and int-mix MATCH with pictures, the cold boot equal to frame 297 and the K1 stop
accepted by the unit's rule), `fpga-f8-fit` **PASS** (with `ts_doors.v` now in its uses: EXROM check, set-equality and its plant). Nothing else rerun.

## Carry from the board, 2026-12-20 (F9 builder): the boot ROM refused CLASSICX
On the board the menu refused CLASSICX with "CANNOT START: NEEDS COMMANDS" although `ts_top` passes `FIT0 = 8'h40` (the build's `ts_top.v` has it, V). The cause was in the boot program, not the RTL: `FINDW` (`fpga/boot/boot.asm`) ended with `ex de,hl`, so on a match it returned the table pointer in DE instead of the word's mask, and every NEEDS word read as unmet. No test could see it: the JS boot bench's `fit1` was always 0 (a refusal either way). Fix (commit 218a318): `FINDW` returns the mask in DE; test 4b of `tests/fpga-rom.mjs boot` (`fit1 = $40` starts CLASSICX) fails on the old boot ROM and passes on the new. The F8 end review's claim "board checks redone" did not include starting CLASSICX from the card (the checks loaded it by serial).
Rebuilt (V, Gowin, one run, a clean worktree of 7d5b919 plus the boot fix, `out/fpga/f8fix/ts.fs`, stamp 7D5B919F): 10,038 cells (8,350 LUT + 1,358 ALU + 55 x 6 RAM16), 5,166 registers, 30 of 46 block RAM, 0 setup and 0 hold violations. The F8 row says 9,858 cells for the same RTL; +180 is not explained (run-to-run noise is about 100 on this scale, the worktree's generated tables came from the main tree: I). Board (RAM only): loaded, menu by developer frame 8B, key 1: `ROM CLASSICX SD, BANKS 05, GW 1`; `*FILL 40` typed by `fpga-keys.mjs --line`: `0 OK, 0:1`, `DOOR 1 ENT 0003`, `fpga-screen.mjs --compare-js classic-f8 --keys '*FILL 40'` equal at frame count 2379. Not tried: LeapNext, a card boot with the new menu on S1 (the owner's card is in).
