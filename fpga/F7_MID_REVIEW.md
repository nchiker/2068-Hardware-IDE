# F7 mid-step review (after part 3)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F7_BRIEF.md`, `F7_BRIEF_REVIEW.md`, F-54 to F-73 and `docs/RUNBOOK_FPGA_ADVANCED.md`: parts 0-3
(commits 01cf528 to 56bdbf9), `fpga/PICO_BRIDGE.md` and `tools/ch9350-check.mjs` (task P). Marks: V measured here (one run), C read or argued, I opinion.

**Verdict: no blocker. Ready for part 4** once the builder has read the "for part 4" list below (nothing in it blocks the start of part 4; items 1 and 2
must go in with part 4's RTL because part 4 already reruns every board unit).

## What was checked and holds (brief section 11, items 1-8)
1. **The latch (2.1), C.** `ts_romctl`: `stq` leaves BOOT only by the `$A5` write to `$C5` decoded while BOOT; it returns to BOOT only by `menu_ev`
   (tied 0 in part 3; part 4 wires S1 long and frame 8B). No register of `ts_romctl` has `mrst` in its block: S1, frame 81 and the hand-over's own 1 ms
   pulse reset the machine and `ts_spi`, never the map, banks, name, state or image counter. No path from a 2068 program reaches BOOT (the only inputs are
   the decoded boot ports, gated by BOOT). `PLANT_LATCH` fails at the first fetch (`$F3` from the boot ROM, not bank 2's `$AF`), V in `fpga-rom-map`.
2. **The three locks (2.4), C and V.** Lock 1: `en = (stq == S_BOOT)` gates every port, `$CF` included. Lock 2: part 4. Lock 3: `ts_mem` emits `ext_wr`
   for RAM only and the port's `rq_wr` takes `ext_wr` only with `ext_addr[16]`, always bank 0. The page-0 program run from bank 2 tries every write
   (bank-2 data after three address writes, map, banks, name, SPI control and data, `$A5` again, `$C0`, HOME writes, EXROM paged in by `$F4`/`$FF` and
   written) and changes nothing; the boot ports read `$FF` in RUN; the SPI pins never move. `PLANT_NOGUARD` and `PLANT_ROMWR` (at page 0, address 0) are
   found. Verified in the log, V.
3. **Bank-2 read path against F-46, C and V.** `rd_b2 = !ext_addr[16] && !boot_open && (EXROM ? ex_sd : home_sd)`, b = `{6'b0, ext_addr[14:0]}`; the
   job's bank and 21-bit address are machine-domain registers taken by the SDRAM side in the same machine clock as before (`c_bank`/`c_addr` copied with
   `rq_rd`/`rq_wr`), so no new logic on the clk_sd side but the wider row mux. With `home_sd = ex_sd = 0` every RAM job is bit-for-bit F5's (bank 0, row
   `{6'b0, o[14:10]}`). `fpga-board-sdram --bank2`: rd_q at SDRAM clock 16 for every bank-2 read, LATE 0, refresh gap 704/712 (limit 1,757), longest run
   of lost slots 1, 0 wrong bytes (V, its log).
4. **Outside-port interface, C and V.** `io_wr` is `ts_ports`' existing strobe, `io_addr`/`io_wdata` are wires; with `xio_sel` 0 the data mux is the old
   one. `fpga-stock-mem/-video/-keys/-ay/-int/-contend` passed after the change (V, logs 2026-12-20 00:21-00:22). `fpga-stock-boot` and
   `-programs` (step-end tier) were not rerun: see minor 8.
5. **Boot program against 4.1 and 4.4-4.6**: line by line, findings I1-I3 and M1-M4 below. The SD start-up (80 clocks with CS high, CMD0 with up to 10
   tries and 10 R1 polls, CMD8 echo `01 AA`, ACMD41 with HCS for v2, one try a frame up to 60 frames, CMD58 bit 31 and CCS, CMD16 only for byte
   addresses, CMD17 with block or byte address, token within 6 frames, error token, 2 CRC bytes) matches 4.1. FAT: VBR checks, MBR types, FAT16 field
   moves, data start, cluster count with root-directory sectors, FAT12/16/32 by cluster count, FAT32 28-bit mask, end of chain, chain entries 0, 1,
   `0FFFFFF7` and past the last cluster refused, one-sector FAT cache, 8.3 compares of 11 bytes, long-name pieces, volume labels and deleted entries
   skipped, `.`/`..` skipped, extension must be blank, sorted insertion of 9, saturating count: all as 4.4. The JS bench (`core/z80.js` only) and the C++
   model share no code with each other or the RTL (C, imports read).
6. **Card images by system tools only, C.** `cards.mjs` calls `mkfs.fat`, `sfdisk`, `mmd`, `mcopy`, `mdel`, `mdir`, `mshowfat`; the bench's sector patch
   added here changes what the JS card serves, never the image. The fragmentation guard (`mshowfat` runs >= 2, else the build throws and the unit fails)
   works: C2's BANKS.BIN is in 2 runs (V).
7. **Hand-over state.** The boot program clears `$4000-$7FFF` after `DI` and zeroes BC, DE, HL, IX, IY and the alternates (JS bench checks all eight and
   the display RAM at every hand-over; it fails any write to `$8000-$FFFF`); `fpga-rom-map` checks the eight registers at the first fetch after the reset.
   The trace from hand-over with the JS register load is part 5's (`fpga-board-boot` BOOT_RUN, `fpga-rom-leap`).
8. **Gowin trial against section 8, C.** +343 cells and +3 block RAM over the 8,653/26 baseline, 29 of 46, slack positive on every clock. The builder
   wrote plainly that `ts_romctl`'s name (64), image counter (45) and banks (8) registers have no reader yet and are trimmed, so part 3's figure
   understates F7 by about 120 registers and 60-100 cells (I); part 4 reads them through the report and must report the whole. Not a hidden cost: it is
   disclosed in the budget row.
- **tests/run.mjs:** the engine builder's commit b75b68e carried the `fpga-rom-map`, `-map2`, `-map3` entries; all five F7 units of parts 1-3 are present
  with `ROM_HDL` inputs as section 7 (the split of `fpga-rom-map` into three keeps each under 30 s). Nothing missing or broken (C, `--why` checked).
- **Task P (`PICO_BRIDGE.md`, `ch9350-check.mjs`):** frame, wiring, 3.3 V and flashing warnings, GUI bits, table generated and checked by `pico-bridge`;
  the checker resyncs as `ts_keyframe` does and already treats every type `>= 80` as a developer frame, so it covers F7's 87-8B. "Not tried on a Pi
  400" present. Part 6 updates "81 to 86" to 81 to 8F and the "after F7" sentences, as the brief says. No finding.

## Blockers
None.

## Important (all fixed here)
- **I1. A BANKS.BIN of 249 to 255 banks was accepted.** `ANALYZE` checked `size < 0x200000` only, so 249-255 banks passed, `$C9` got the count and the
  load ran past `0x1FFFFF`, wrapping onto HOME (bank-2 address is 21 bits). 4.4 says `MORE THAN 248 BANKS`. **Fixed:** `GETBANKS` >= 249 refuses with
  reason 5. **Test:** card C6 (system tools) with BIG (249 banks: refused, row 15 `MORE THAN 248 BANKS`), ODD (8,193 bytes: `BANKS.BIN IS NOT WHOLE 8K
  BANKS`, never tested before) and MAX (248 banks: loads to the last byte of bank 2, HOME and EXROM pages untouched, banks `$F8`), `fpga-boot` test 11 (V).
- **I2. The 2 s limit on start-up plus mount (4.1) was not implemented.** Each read had its 100 ms limit and ACMD41 its 1 s, but a slow card could hold the
  mount for many seconds. **Fixed:** a flag `mnt` (set at start, cleared at `AFTER`) makes `RDSEC` stop with "card did not start" once `frames` (counted
  from ACMD41's start) reaches 120. **Test:** C2 with ACMD41 busy 58 frames and about 4 frames a read: `CARD DID NOT START`, Classic row only; busy 50:
  the menu (V).
- **I3. `fpga-rom-map3` test 4 could not fail.** The stock ROM reads no EXROM byte in its first 5 boot frames: the same run with bank 2 all zeros
  matched (V, run here). **Fixed:** test 4 runs the `paging` scenario (3 frames), which reads the EXROM, with map 2, and a second run with the EXROM pages
  of bank 2 zero must fail with kind `din` (it does, at row 124, V).
- **(found while fixing I2) A failed start or mount showed the sets found before the failure.** 4.5 step 3: with `menu_asked` the menu after a failure
  has the Classic row only. **Fixed:** `FAIL` (not while loading) sets the set count and highlight to 0; the I2 test checks row 3 is blank (V).

## Minor
- **M1. Sector 0 starting `EB`/`E9` whose BPB fails was "not FAT32"** instead of being tried as an MBR (4.4; GRUB's MBR code starts `EB 63 90`).
  **Fixed** (the MBR check follows a failed BPB); test 11 serves C2 with `EB 63 90` patched into the MBR by the bench card: menu as usual (V).
- **M2. CMD8's R1 `$FF` (or any byte with bit 7 set and bit 2 set) counted as a v1 card.** **Fixed:** v1 needs bit 7 clear and bit 2 set (`and $84; cp 4`);
  otherwise "card did not start" (4.1). Covered by the v1 (C4) and v2 runs, no new test.
- **M3. The FAT cache named a sector before reading it.** A read error on a FAT sector left `fat_sec` naming a sector `FBUF` did not hold; after the
  key and a retry the chain could be followed from the old sector's bytes. **Fixed:** `fat_sec` is written after `RDSEC` returns. No test (the JS card's
  error token is persistent; a once-only error that lands on the cached sector needs a bench change out of proportion to a three-line reorder).
- **M4. CMD0: after 10 tries, an R1 other than `$FF` gives "card did not start"**, not "no card" as 4.1 says. Kept (I: a card that answers is not
  missing); accepted here, the end review need not reopen it. `LOADERR` also sets `menu_asked` so the menu after a read error has no countdown (I: avoids
  a countdown restarting a failing load); accepted.
- **M5. `fpga-rom-map2`'s planted byte was not checked at its row** (it printed row 2 against "row 1"; din is compared on the row after the read, F-28).
  **Fixed:** the test requires row = read row + 1, as `fpga-board-mem` does.
- **M6. F-66: `HANDOFF_FPGA.md` and `STATUS.md` copied the Gowin figures.** **Fixed:** both link to the F7 row of `budget-by-module.md`.
  `f7-rom-sets.md` and `FPGA_OVERVIEW.md` already only linked.
- **M7. Stale comments:** `boot.asm`'s header said a 4K ROM and named the fitted bytes FIT1/FIT2 (2.2 says FIT0/FIT1): fixed. `ts_sdram_port.v`'s header
  still says ROM reads never reach the port and RAM is the only CPU traffic: for the builder (item 2 below).
- **M8. `fpga-stock-boot` and `fpga-stock-programs`** (step-end tier) last passed on 2026-12-19, before the outside-port interface. Part 5 adds them to its
  step-end run by name (one run each), as the brief's part 3 asked for "`fpga-stock-*` unchanged".
- **M9. `fpga-board-sdram --bank2`** draws bank-2 reads and writes from the low 32K only; writes above `0x7FFF` (pages 4-255) are exercised only by
  `fpga-rom-map` (page 8). Optional for part 4: let the `w2_wr` addresses span 21 bits with a sparse reference.
- **M10. `PLANT_EDGE` was planted on the card side** (a bit-late MISO stream) rather than as a late sample in `ts_spi`; equivalent in a clock-level model
  (a sample one clock after the falling edge sees the next bit), and the note says so. Accepted.

## For part 4 (the builder; go in with part 4's RTL, which reruns every board unit anyway)
1. **`--ram bram` (NO_LOADER) has no bank 2.** Today `rd_b2` there would route a HOME or EXROM read to the block-RAM RAM's stale byte as soon as part 4's
   serial start or menu event set `home_sd`/`ex_sd` or reopened BOOT. Decided here (I, Opus, within F-59: that build is "no loader"): under `RAM_BRAM`
   `ts_board_mem` ties `rd_b2` to 0, and `ts_romctl` gets a parameter `LOADER` (0 with NO_LOADER) under which `menu_ev`, frames 87/88/89 and HOLD have no
   effect (frames 87, 88 and 89 refused and counted in IERR; 8B and the S1 long press ignored). `fpga-board-top` lints the lean and default forms; add the NO_LOADER define to
   its lint once.
2. **`ts_sdram_port.v` header:** rewrite the lines on ROM reads and the address layout (bank 2 reads for mapped ROM regions, `w2_*` writes, bank in a
   machine-domain register).
3. **Part 4's measurement must be the whole of F7:** with the report reading name, banks and the image counter, the per-module `ts_romctl` figure grows;
   report it beside part 3's so the trimmed cost is visible. Figures only in the F7 row (F-66); STATUS, HANDOFF and OVERVIEW link.
4. **Boot image:** 5,619 bytes now (V), 525 left of 6,144. Any part-4 change to `boot.asm` reruns `fpga-boot` and the three map units.

## Fixed here, and what ran (once, under the heavy lock)
`fpga/boot/boot.asm` (I1, I2, the Classic-row fix, M1, M2, M3, M7), `fpga/sim/boot/cards.mjs` (card C6), `fpga/sim/boot/boot-bench.mjs` (the card's
sector patch option), `tests/fpga-rom.mjs` (boot test 11, map2 row check, map3 test 4), `docs/STATUS.md`, `docs/HANDOFF_FPGA.md` (M6),
`fpga/figures/f7-rom-sets.md` (image size). Units: `fpga-boot` failed once on the new check (the Classic-row finding), fixed, then `fpga-boot`,
`fpga-rom-map`, `fpga-rom-map2`, `fpga-rom-map3` pass; `fpga-spi` passed (V, `out/tests/*.log`). No RTL changed, so no board unit and no Gowin run.
