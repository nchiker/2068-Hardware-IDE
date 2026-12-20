# F7 brief review (fresh Opus, 2026-12-20)

Reviewed: `fpga/F7_BRIEF.md` and `fpga/DECISIONS.md` F-54 to F-65 as of commit fdba8c3, against `docs/RUNBOOK_FPGA_ADVANCED.md` (sections 1-7),
`fpga/PLAN.md` 1-3 and 8, F-46 to F-53, `fpga/figures/tangnano20k.md`, the F4/F5 RTL (`ts_machine`, `ts_ports`, `ts_mem`, `ts_board_mem`, `ts_sdram_port`,
`ts_keys`, `ts_keyframe`, `ts_readback`, `ts_report`, `ts_xfer_m`, `ts_board_rst`, `ts_doubler`, `ts_top`), `fpga/gen-board.mjs`, `core/z80.js`, the JS port claims
(`core/*.js`), `docs/HARDWARE_CONTROL.md`, `fpga/PICO_BRIDGE.md`, `tools/fpga-tape.mjs`, `tests/run.mjs`. The SD command CRCs were recomputed here (CRC7,
x^7 + x^3 + 1): CMD0 `95`, CMD8 `87`, CMD55 `65`, ACMD41 `77` (HCS) and `E5`, CMD58 `FD`, CMD16 `15`. All seven in the brief are right. **The cell figures were
not used to judge anything** (the owner doubts them; `fpga/SCLD2_FIT.md` audit in progress).

**Every finding below was fixed in the brief and decisions by this reviewer** (the "Fixed" line says where). None is an owner question. With these fixes
**the brief is ready for the builder**; part 0 item 1 now says the review is already applied.

## Blockers (a correct build would fail a test, or the spec cannot be built as written)

**B1. "The trace from the hand-over equals the stock trace" is false for the CPU registers.** T80's reset sets PC, SP, A, F, A', F', I, R, IFF and IM, but
not its register file (`T80_Reg`: BC, DE, HL, IX, IY and the alternates have no reset). After the hand-over's reset they hold whatever the boot program left;
the JS machine starts with all of them 0 and AF' = 0 (`core/z80.js`: `s` initial values; `reset()` leaves them), while T80's reset gives AF' = `FFFF`. The F3
compare checks registers at every record, so `fpga-board-boot` (BOOT_RUN) and `fpga-rom-leap` would differ at their first record, and the stock ROM need not
overwrite IX or the alternate set within 300 frames. F4/F5 benches never met this because they load the JS registers at the start (`load_regs`, F3 4.4).
**Fix:** (a) the boot program sets BC, DE, HL, IX, IY, BC', DE', HL' to 0 just before `OUT ($C5),A` (the state F5's bitstream has at power-on, I: Gowin
initialises the register file to 0); the JS boot bench checks it at the `$C5` write; (b) every BOOT_RUN trace bench, at the first row after the hand-over's
reset, reads T80's registers (checks those eight are 0), then loads the JS machine's first-record registers exactly as every trace start does, and only then
starts comparing. The claim is reworded: equal to F5's start, which also loads registers. **Fixed:** brief 2.1, 4.5 step 6, part 2 test 1, part 3 test 1,
part 5 item 2; F-59.

**B2. Serial image frames sent back to back lose the next frame.** `ts_keyframe` ignores every input byte while it delivers a frame (state SDEL comes before
`in_valid` in its if-chain). With one bank-2 write per 8 clocks plus the handshake, 255 bytes take about 2,550 machine clocks, longer than one byte at
115,200 baud (2,450 clocks), so the `57` of the next frame arrives mid-delivery and is dropped, and the rest of that frame with it. `fpga-tape.mjs` already
waits each frame's time plus 4 ms (`--gap`) for this reason; the brief's `fpga-load.mjs` spec and its arithmetic (4.7) have no gap, and part 4's bench uses
the tool's encoder. **Fix:** `fpga-load.mjs` sends a frame, waits its transmission time plus `--gap` ms (default 4, as `fpga-tape.mjs`); the unit's streams
keep a gap longer than the delivery time; 4.7 counts the gaps (LeapNext about 8.6 s, Leap V2 about 2.6 s). **Fixed:** 2.6, 4.7, part 4; F-64.

**B3. The report lines cannot be built as specified.** (1) The template RAM is `tmpl[0:511]` with a 9-bit `pos`; today's 13 lines take 430 bytes, three more
take 529. (2) A field's kind is 2 bits (decimal, hex, word): the brief asks for two new kinds (`s`, `c`) plus a changed `w` for BRAM/SD/SERIAL, but `w` only
chooses OK/BAD from bit 0, and only one code (3) is free. (3) A transfer slot is 40 bits (`x_data`, `mvals`); an 8-character name is 64. **Fix:** template RAM
1,024 bytes, `pos` 10 bits (still one block RAM); one new kind `s` (code 3): character k of a field is byte (chars - 1 - k) of the value, ASCII, so a
40-bit source carries up to 5 characters; the machine side supplies ASCII: NAME as two 4-character sources, SRC as two 3-character sources (`BRA`+`M  `,
`SD `+`   `, `SER`+`IAL`), IMGT as one character (`-`, `H`, `E`, `B` chosen on the machine side). 12 new fields (49 of 64) and 12 new sources (ids 35-46,
`ts_xfer_m` NM 22 -> 34). The three lines are unchanged as text. **Fixed:** 2.7, section 5, section 8 row; F-65.

**B4. Part 2 test 5's expected result is wrong.** The highlight starts on the default (4.6), which for C2 is LEAPV2 (entry 4); four downs reach LNXTEST
(no wrap), so ENTER starts LNXTEST, not LEAPV2. **Fix:** the test moves down three times (stays on LNXTEST after one), up six times (stays on CLASSIC after
four), down four times, ENTER: LEAPV2 starts; the highlighted row is checked after every move. **Fixed:** part 2 test 5.

**B5. Part 2 test 1's 1.1 s bound fails a correct program for "never ready".** The program clears 16K before EI (344,064 T = 97.5 ms), gives ACMD41 60 frames
(0.998 s), then clears 16K again (97.5 ms): about 1.20 s before the hand-over. **Fix:** within 1.35 s of model time (C: 0.0975 + 1.0 + 0.0975 + slack for
CMD0/CMD8 at 392 kHz). **Fixed:** part 2 test 1.

## Important

**I1. R1 polling of 8 bytes misses a card with the longest response time.** A card may send up to 8 bytes of `$FF` before R1 (NCR; elm-chan's SD/MMC notes
give 0 to 8 bytes for SD cards, C; FatFs polls 10), so R1 can be the 9th byte read. The brief's fact row ("0 to 8 bytes (NCR 1-8)") is muddled. **Fix:** poll
up to 10 bytes; the C++ and JS models take NCR 0 to 8 bytes and the tests run both ends. **Fixed:** section 3, 4.1, part 1, part 2; F-63.

**I2. `ts_romctl`'s registers must not be reset by `mrst`.** The natural wiring (romctl in clk_mach with the machine's reset) would reopen the latch on every S1
press and clear the image counter at the hand-over (ILEN is read after it). The brief implies this but never says it. **Fix:** stated: only the events of 2.1
change them; `mrst` resets `ts_spi` only. **Fixed:** 2.1; F-59.

**I3. Card images have no sizes or cluster sizes.** `mkfs.fat -F 32` on a small image with its default cluster size can give fewer than 65,525 clusters; the
reader (correctly, by the FAT rule) then calls it "not FAT32". **Fix:** every FAT32 image: `-s 1`, a volume of 34,000 KB (66,900 clusters or so), C2 with the
volume from sector 2048; C5 (FAT16) 64 MB as written. **Fixed:** part 2 card list.

**I4. The fragmentation recipe depends on mtools' allocation order.** If `mcopy` allocates after the last used cluster (a next-free hint) rather than in the
first hole, BANKS.BIN stays contiguous and the guard fails the unit (a strike for the tool's behaviour). **Fix:** a recipe that fragments under first-fit
and next-fit alike: after everything else, copy a 20-cluster filler `HOLE.BIN` to the root, then `FILL.BIN` sized to leave exactly 100 free clusters
(from `mdir`'s free bytes), delete `HOLE.BIN`, copy BANKS.BIN (112 clusters): it must take the 20-cluster hole and 92 of the 100 at the end, or the 100 at
the end and 12 of the hole; the guard stays. It also makes the chain cross many FAT sectors (tests the one-sector FAT buffer). **Fixed:** part 2 card C2.

**I5. `fpga-board-load` at the real baud rate cannot run in 30 s.** Leap V2, LeapNext and commands.bin are about 147K bytes = 360 M machine clocks of
bit streams (plus 4x SDRAM clocks in the model). **Fix:** the bench sets `ts_keys`' DIV to 16 and scales GAP and the inter-frame gap; one test at DIV 245 sends
a two-frame image. **Fixed:** part 4.

**I6. The port map cited is the register map.** `docs/HARDWARE_CONTROL.md`'s table lists the registers behind `$27`/`$2F`, not I/O ports; the brief (2.2,
part 6, 14.3) cites it for the I/O band `$C0-$CF` and would add a row there, which reads as reserving registers `$C0-$CF`. The I/O conclusion holds anyway:
the JS bus claims `$F4`, `$F5`, `$F6`, `$FF`, even ports and `$27`/`$2F` (`core/*.js` port claims), the HDL stock decode answers `$F4`, `$F6`, `$FF` and even
ports and acts on `$F5` writes (`ts_ports.v`), so odd `$C1-$CF` touch nothing stock. Also `$05` bit 0 is network there, and speed has no bit; the brief put
speed in bit 0 and network in bit 1. **Fix:** cite the JS claims and `ts_ports.v`; the doc change is a sentence under "The two ports"; `$C9` read: bit 0
network (as `$05` bit 0), bit 1 speed above 1x (ours, boot mode only); NEEDS mapping to match. **Fixed:** 2.2, 4.4, part 6, 14.3; F-60.

**I7. The menu's key rule breaks shifted keys and leaves the first poll undefined.** "A key acts when it is down and no key was down at the previous poll":
CAPS SHIFT pressed before 7 (a membrane user) never acts; and `fpga-rom-leap` holds `1` from reset, which acts only if the "previous poll" starts as all up.
**Fix:** CAPS SHIFT alone never acts and is ignored by the edge rule (the edge is on the other keys); the previous-poll state starts as all up when the menu is
first drawn, so a key held through start-up acts at the first poll. **Fixed:** 4.6.

**I8. Where a refused frame is counted was unclear.** 87 with a bad `t` said "ERR", 88/89 refusals said `img_err`, and `ts_keyframe` sends every bad sum to
`tape_err` today. **Fix:** frame-level faults (gap, framing, unknown type, n = 0, 87's bad t) count in ERR (and E71 if on pin 71); a bad sum of 88 or 89 and every
refusal of a well-formed 88/89 count in IERR only (not TAPE ERR); 82's bad sum stays TAPE ERR. **Fixed:** 2.6, 4.2; F-64.

**I9. The budget baseline was ambiguous** (8,732 or 8,653). **Fix:** the baseline is the default-build row of `budget-by-module.md` (8,653 cells, 26 block RAM
when reviewed: V, task 0's rebuild at cd72817, the same RTL as fdba8c3); the F7 cost is the measured total minus it, plus the per-module own cells of F7's
modules from Gowin's per-module report. The estimates stay marked I and are not used for decisions. **Fixed:** section 8.

**I10. A file of size 0 would cause a read error.** Its first cluster is 0, which the chain rule calls a read error (an empty NAME.TXT would make the whole card
"CARD READ ERROR"). **Fix:** a file of size 0 is never read (NAME.TXT: the folder name; NEEDS.TXT: no words; HOME/EXROM/BANKS: the size checks refuse it).
**Fixed:** 4.4.

**I12. The brief predates the owner's sizing rule F-66 (`PLAN.md` 7b, committed 179976b after fdba8c3)** and copies measured figures into
`f7-rom-sets.md`, `FPGA_OVERVIEW.md` and `HANDOFF_FPGA.md`. **Fix:** measured cells, registers, block RAM and slack go only into the F7 row of
`budget-by-module.md`'s Steps table in the part's commit; the other documents link to it; the step-budget baseline is that table's default-build row.
**Fixed:** section 0 Docs, part 3, part 5, sections 8 and 10.

**I11. Lock 3 of the write guard had no planted fault.** PLANT_NOGUARD only removes lock 1. **Fix:** `PLANT_ROMWR` (the port sends a HOME-address write to bank
2 when `home_sd` is 1): part 3 test 1's bank-2 check must fail. **Fixed:** part 3 test 2.

## Minor

- **M1.** 2.2 said odd ports "other than `$F4`, `$F5`, `$FF`": `$F4` is even. Fixed (with I6).
- **M2.** CMD58: CCS is valid only when OCR bit 31 (power-up done) is set; check it (else "card did not start"). Fixed in 4.1.
- **M3.** Folder names: a set folder with a non-blank extension is skipped; names are printed without trailing spaces; the set count saturates at 255. Fixed in 4.4, 4.6.
- **M4.** Test 6 compares every row, so EMPTY's NAME.TXT text is fixed (`EMPTY SET`). Fixed in part 2.
- **M5.** The S1 long-press length is a parameter (`LONG`, 54,000,000 on the board) so `fpga-board-report` need not simulate 2 s of crystal clocks; one check reads the board value. Fixed in 2.6, part 4.
- **M6.** With `BOOT0` = 0 the name starts as `CLASSIC ` (not 8 spaces), so the ROM line reads as the no-card path. Fixed in 2.1.
- **M7.** `build.mjs ts` runs `fpga/build/boot.mjs` before synthesis (as it runs `roms.mjs`). Fixed in section 5.
- **M8.** If the image is over 4,096 bytes even without FAT16: stop the part, stuck page; Opus decides (no string or feature cut by the builder). Fixed in 2.5.
- **M9.** Part 0's `pins.mjs` edit would rerun every BOARD_HDL unit (`fpga/boards/tangnano20k` is in their inputs), and part 3 reruns them again. Moved to part 3; part 0 keeps the schematic reading. Part 1's `ts_spi.v` under `fpga/rtl/board` also reruns them once (accepted, noted).
- **M10.** `fpga-card` boots the JS boot bench: `core/z80.js` added to its inputs. Fixed in section 7.
- **M11.** Board check 3: Leap V2 may draw a software cursor, so the dump is compared with the JS screens of every frame between the FRAMES values read just before and after the dump (pass if one matches, print which). Check 4 is skipped and logged if check 1 found a card with `ROMS`. Fixed in section 9 and the `fpga-screen.mjs` line.
- **M12.** 4.7's serial figures now include the 4 ms gaps (B2).
- **M13.** The JS bench also fails the run on a `$C3` write while BUSY. Fixed in part 2.
- **M14.** `PICO_BRIDGE.md`'s "never send `57 AB 8x` (81 to 86)" becomes 81 to 8F in part 6. Fixed in part 6.
- **M15.** In HOLD the machine is held in reset, so the monitor shows no picture for the seconds of a serial load (the doubler holds its raster at 0, 0). Written as a risk.
- **M16.** `boot.mjs` fails the build if the image holds DD or FD followed by 03, 0B, 13 or 1B (the T80 bug of F-19 (a) the rule forbids). Fixed in section 5.
- **M17.** Section 0 points to the runbook's board stop rule (section 5: CLOCK BAD, a load failing twice, no serial answer). Fixed.
- **M18 (information).** The FPGA machine has no expansion bus. If a later board exposes the 2068 bus, `$C1`, `$C3`, `$C9`, `$CB` match the Technical Manual's printer decode `1XXXX0XX` (in boot mode only). Written in 2.2.

## Checked and found right (no change)
- SPI timing: HALF 2 and 36 give 7.056 MHz and 392 kHz (inside 100-400 kHz); MISO is taken 35 ns after the rise and 35 ns before the fall (fast), data
  valid since the previous fall; one input register suffices. No-poll fast mode: any two port instructions are at least 11 T apart against a 4 T transfer.
- Bank-2 reads: `ext_addr[14:0]` gives HOME `0x0000-0x3FFF` and EXROM `0x4000-0x5FFF` (`ts_mem`: EXROM is `{4'b0010, a[12:0]}`); the map applies in RUN only;
  a ROM fetch from bank 2 is the same port job as a fetch from RAM, which F5 measured (LATE 0, longest lost-slot run 1, gap 704). In HOLD every SDRAM clock is
  a slot (`free_m`), so refresh continues; `w2_wr` every 8 machine clocks never overruns `c_pend`. Moving the field muxes into machine-domain registers keeps
  the clk_sd side to copies, as the 1.338 ns slack asks; BA[1] becomes a register (iobcheck 117 of 117 is then the right target).
- Write guard: `ts_mem` raises `ext_wr` only for `is_ram`; boot ports only in BOOT; image frames only in HOLD.
- Frames: types 87, 88, 89, 8B are free (`ts_keyframe` uses 01, 81-86); 89 fits 82's form with n = 10.
- FAT and MBR offsets, the cluster-count rule, end-of-chain values, directory fields, SDHC block / SDSC byte addressing, CMD0/CMD8/ACMD41/CMD58/CMD16/CMD17
  sequence and CRCs.
- The three report lines fit 32 characters (31, 29, 19). Part order, two reviews, stop rules and F-58 agree with the runbook.
