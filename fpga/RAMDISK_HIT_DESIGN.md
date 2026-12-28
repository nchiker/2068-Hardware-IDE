# The RAM disk `m:` on the board, and question `$84` (sprite overlap): design draft

Draft, 2026-12-25. On paper only: no code, no build, no test run, no board. Nothing here has been measured for these two items. Not tried on a Pi 400.
Marks: **R** read in a source or a record, **C** computed or reasoned from R, **E** estimated, **U** unknown.
Neither item is refused for room: both fit on paper (C, E). Release builds judge size and timing (F-66).

**Size base (R, F-222, the last release figures found there):** 16,329 logic cells of 20,736, 34 block RAM of 46. Later merges may differ (U).

---

# 1. The RAM disk `m:` (LeapNext `RAMDISK`)

## 1.1 What it has to do (R: `core/storage-part.js`, `docs/STORAGE.md`, `docs/COMMANDS.md`, LeapNext `ln_words.inc`, `P8.1.md`)
- `$CD` write bit 0: the volume of the next OPEN, DIR, ERASE or INFO, then back to `c:`. Read: bit 0 chosen, bit 1 `m:` exists. FLUSH, CLOSE and FORMAT leave it alone.
- Command 10, size in KB in `$C8-$CB`: makes `m:` empty; 0 removes it; over 1,024 is error 4; an open `m:` handle is error 10. LeapNext's `RAMDISK kb` is exactly this.
- Not made: error 1 (LeapNext run 21). No folders, 8.3 names, four handles shared with `c:`.
- Kept over `NEW` and reset, lost at power-off. Works with no card in the slot.
- On the board today (R, `files.inc`): `m:` answers error 1 and command 10 is refused. The flags for "volume chosen" and "`m:` exists" are already in the port (R, `ports.inc`).

## 1.2 NextNano
No RAM disk was found in NextNano's hardware source or README (R, one `grep`). Its file system is NextZXOS on the card, not in that source (R, `STORAGE_REDESIGN.md` 1.6); how it does a RAM disk is U. It is not needed as a proof here, since nothing is being called too big.

## 1.3 What to build
**The data is in SDRAM bank 0, `$100000-$1FFFFF`, as F-189 says** (R). Nothing uses it today: the port gives bank 0 only the 2068's RAM, bytes 0-`$7FFF` (C, `ts_sdram_port.v`). The builder confirms that neither boot program nor DMA writes above that (U: not searched exhaustively).

**The storage program reaches it through the window at `$E000-$FFFF`** (planned as S9, R: `P_WINDOW` `$DF` is named and not built).
- `OUT ($DF),page`, answered in a visit only: 0 = off (the window is bank 3 page `$FF`, as now), 8-255 = that 8K page of bank 0. Pages 1-7 count as off, so the 2068's RAM cannot be reached. The start of every visit sets it to 0.
- `ts_mem`: in a visit, window on and address `$E000` up, send out a new address kind. `ext_addr[22:21] = 01` is unused today (C from the `ts_mem` and `ts_board_mem` decode).
- `ts_board_mem`: that kind is an SDRAM access and returns `ram_q`. `ts_sdram_port`: bank 0, full 21-bit address. The CPU's read buffer tags by bank and address, so it needs no change (R).

**A small flat store of its own, not FAT.** `STORAGE_BRIEF.md` S9 says "the same driver on 1 MB as a small FAT volume". This draft proposes otherwise:
- the driver keeps the state of one mounted volume, and `MOVE` between `c:` and `m:` has two in use at once (C; how much of it would have to be doubled was not counted);
- 1 MB in 512-byte clusters is FAT12 size by the usual rule, and the driver is FAT16/32 (R for the driver, C for the rule);
- the lab's `m:` is a flat list of names (R). FAT's two copies, FSInfo and repair guard a card against a PC and a power cut; `m:` has neither.

The price is a second small set of file routines. The choice is for Opus or the builder, not the owner.

| In bank 0 | Where | Size |
|---|---|---|
| Data, in 256-byte blocks | pages 128-255 (`$100000-$1FFFFF`) | 1 MB, 4,096 blocks |
| Block chain, 2 bytes a block | page 126 | 8K |
| Directory, 256 entries of 32 bytes; entry 0 is the head (mark, size in KB, check sum) | page 127 | 8K |

Pages 126-127 are outside F-189's 1 MB, so that 1,024 KB is 1,024 KB of data (C).

- A 256-byte block is exactly one handle buffer: the program copies window to buffer port (`OTIR`) and back (`INIR`), with no sector buffer in between.
- **Order of writes:** data, chain, directory entry, as on `c:`. A new or overwritten file takes the old one's place at CLOSE; DISCARD frees the new chain.
- **At start** (`C_COLD`, `C_FRESH`) the program reads the head: a good mark and sum mean `m:` exists. Power-on SDRAM fails that check (C; SDRAM can hold old bytes through a very short power cut, harmless).
- **FORMAT** clears the chain map (only the blocks in use by that size) and the directory, 1K a step, BUSY until done.
- **Without this hardware** (old bitstream, new `STORAGE.BIN`): the program writes a byte through page 126, turns the window off and reads `$E000`. If the byte is there, the window is not built and `m:` stays absent. Without this test, `m:` would write into bank 3.

**Where the program branches on the volume:** OPEN (3 modes), refill, buffer used, FLUSH, CLOSE, ABORT, DISCARD, ERASE, DIR, INFO, FORMAT. Each handle's record gets a volume byte (a free byte: U, check the record's map). `NEEDCARD` is skipped for `m:`; `SETFLAGS` shows MEDIA from the volume chosen.

**Differences from the lab, to record**
| Lab (R) | Board |
|---|---|
| Free space byte for byte | each file takes whole 256-byte blocks |
| No limit on the number of files | 255 |
| DIR sorted by name | in entry order (as `c:` gives folder order) |
| Overwriting truncates at OPEN | the old file stays until CLOSE, so both need room for a moment |
| Invented busy times | the board's own |

One writer or several: whatever `c:` has (F-216).

## 1.4 Files
- `fpga/store/ram.inc` (new); `files.inc`, `write.inc`, `store.asm`, `ports.inc`.
- `fpga/rtl/stock/ts_mem.v`, `ts_machine.v` (wiring); `fpga/rtl/board/ts_store.v` (the page register), `ts_board_mem.v`, `ts_sdram_port.v`, the top's wiring.
- `fpga/sim/store/bench.mjs`, tests; `docs/STORAGE.md`, `docs/LEAPNEXT_CHANGES.md`, a decision in `fpga/DECISIONS.md`.
- Not touched: `core/`, LeapNext.

## 1.5 Memory, size, room
| | | Mark |
|---|---|---|
| SDRAM | bank 0: 1 MB + 16K | C |
| Block RAM | 0 more | C |
| Logic cells | 30-60 (8-bit register, a few compares, two address multiplexers) | E |
| Timing | one more choice in front of `addr_m` in the machine clock; F-165 holds if it stays there | C |
| Program room | `STORAGE.BIN` is 8,955 bytes (R, the built file) of 32K (R). `m:` adds 1,500-2,500 bytes | E |
| Work RAM | a few bytes | E |

**Speed (C from instruction counts, not measured):** 256 bytes are about 5,400 T of copying, one block a visit. Visits run at the board's top speed (R, `ts_speed.v`), so about 0.2 ms at 28.224 MHz before SDRAM waits, plus the visit's own overhead (U). Within the 4 ms limit even at 3.5 MHz (1.5 ms).

## 1.6 Tests
- **JS bench** (the real Z80 program on `fpga/sim/store/bench.mjs`, with a RAM model for the window), against `core/storage-part.js`: the cases of `tests/ram-disk.mjs` that belong to the part: save and load sizes 0, 1, 255, 256, 257, 48K; append; DISCARD; ERASE; full disk; 255 files; FORMAT 0, 1, 1,024, 1,025; `NEW` and reset keep it; both volumes open at once; `MOVE` each way; no card; no window hardware. One scene first.
- **RTL:** one new scene in `fpga-store-load`: format, write, read back through `ts_mem`, the port and the SDRAM model; the 2068's RAM unchanged. Planted faults: page guard off; wrong bank.
- **Port change:** `ts_sdram_port.v` is touched, so the port's units rerun (F-214: 10 units). Best built when no other port change is waiting.

## 1.7 Board check (rehearsed in the lab first)
`FORMAT "m:";64`, `SAVE "m:x" CODE 16384,6912`, `CLS`, `LOAD "m:x" CODE`, `CAT "m:"`, `NEW`, `CAT "m:"`, the reset button, `CAT "m:"`, `MOVE "m:x" TO "c:x"`. Then LeapNext: `RAMDISK 64`, save and load a program, `FILES "m:"`, `COPY` both ways. At 1x and 8x. The card needs the new `STORAGE.BIN`. Picture unchanged, no late lines in the board report.

## 1.8 As built (2026-12-26; source and JS bench only: no Gowin build, not on the board)
`fpga/store/ram.inc`; decision F-229. As 1.3, with these additions:
- A handle's volume byte is offset 43 of its record (`H_VOL`).
- At start the chain map is rebuilt from the directory, so blocks of a file that was never closed are free again after a reset or `NEW` (else they would stay taken until FORMAT).
- The window register is in `ts_store` and is 0 whenever no visit runs; the page guard (pages 0-7 off) is in `ts_mem`.
- `STORAGE.BIN` went from 8,955 to 10,602 bytes. Longest visit on the JS bench: 77,406 T (2.7 ms at 28.224 MHz; SDRAM waits not counted).
- Differences from the lab beyond 1.3's table: a new 256th file gives error 4 at OPEN; on `m:` FLUSH keeps what was written, so a later DISCARD keeps it (as on `c:`; the lab drops a new file whole); a reset or `NEW` drops a file still open for writing (the lab keeps what had reached it).
- Tests: `tests/fpga-store-ram.mjs` (104 checks against the lab's part; its window is the bench's model, not `ts_mem`). The RTL scene of 1.6 is in `fpga-store-load` (2026-12-27): FORMAT, 1,300 bytes out and back through `ts_mem`, the port and the SDRAM model at 1x and 8x, `$C000-$FFFF` unchanged, the file found in bank 0; both planted faults found (`PLANT_RAM_NOGUARD`, `PLANT_RAM_BANK`). Its program is built with `WINPROBE`, a write through page 2 that the guard must stop (the shipped program never writes pages 1-7, so without it the guard cannot be seen). The port's and the other F-228 units passed (2026-12-27). Review fix (2026-12-27): the rebuild of the chain map at start followed each chain to its end, so a reset during an append (or after FLUSH and more writes) left blocks linked past the file and the next append wrote into the wrong one; it now keeps (size+255)/256 blocks a file and cuts the chain there. `fpga-store-ram` (139 checks, the new cases seen failing first) and `fpga-store-load` passed; the Gowin release build of this day is of the hardware, which did not change. **Not done:** the board check of 1.7.
- Fix (2026-12-28): a used entry is no longer changed in place. A re-save or append writes size and first block at offsets 18-23, then `$A5` at offset 24 (one byte: the point where the new file counts), copies them to 12-17 and clears the mark; the start repeats the copy if a reset cut it. Offsets 18-31 are zero on disks written before (FORMAT clears the page), so they read as before. `fpga-store-ram` cuts a re-save at every write and checks that the mark is cleared.

---

# 2. Question `$84`: do two sprites overlap now

## 2.1 What it has to do (R: `core/scld2.js` `overlapOf`, `docs/SCLD2_REGISTERS.md`, LeapNext `ln_motion.inc`)
- Parameters 0 and 1 are the two sprites (low 6 bits). The records are the ones **as last written** (shadow), and `$62` as last written, not the latched copies.
- Answer, 2 bytes: overlap 0 or 1; then bit 0 first sprite shown, bit 1 second shown. Shapes that overlap answer 1 even when not shown, on or off the screen.
- Overlap: both 16 x 16 shapes have a byte that is not `$62` at the same place, mirrors applied.
- LeapNext's `HIT` takes 1 only when the second byte is 3; a refused bit reads as "no". Classic+*'s `*hit` and `@hit` ask the same question.
- Board today: refused, zeros (F-210, F-215 g), so `HIT` is always 0.

## 2.2 What to build: in the sprite unit, not in the drawing engine
The lab calls it engine work and charges the shape words read (R). On the board:

| | In the engine's program | **In `scld2_spr` (proposed)** |
|---|---|---|
| Records | the engine has no path to them; new hardware needed (C) | the shadow RAM is there |
| Shapes | engine reads video memory | the sprites' 4-word row job is there |
| Program words | 70-90 (E, `R2_CODE_REVIEW.md`); 373 are free: 2,187 of 2,560 used (R, `scroll-mode4.md`) | 0 |
| Block RAM | 0 | 0 |

The engine route is not ruled out by room. It is just more parts. Command numbers are no longer short: `cmd` is 5 bits since G1 (R).

**Flow**
1. `scld2_front`: `$52 = $84` (mode not 0) holds the write, as `$83` does, until done; it waits for the engine to be idle first. Then answer length 2, pointer 0, not refused.
2. The front keeps a 6-bit copy of parameters 0 and 1 for each register set (24 flops), written when `$51` writes them. No new read path into the parameter RAM.
3. `scld2_spr` reads x, y, shape and flags of both from the shadow records (waits, as `$61` does, for the sweep and the line-39 copy). One subtractor gives dx and dy. If either is 16 or more, done.
4. For each row in the common range: fetch the first sprite's row and the second's into the two row buffers, then compare the common columns, one column in 2 clocks. Stop at the first hit.
5. Two answer bytes go to the front through `q_we`, `q_idx`, `q_d`.

**Sharing the fetcher with the picture.** The lines go first. `$84` works only while no line is being made (`run` = 0). If a line starts in the middle of a row, that row is dropped and done again afterwards; the existing "stale job" rule takes a job that is still out. Sprites off, or the lines outside the picture, cost nothing. In a picture line with 16 sprites some time is left each line in modes 1-4 (E).

**Shapes just written.** GRAB, or the CPU through a memory slot, then `HIT` at once: the builder must show that the engine's line buffer (`scld2_ebuf`) and posted writes have reached SDRAM before the row is read (U). If "engine idle" does not mean that, wait for the buffer's idle too.

**Time (E, not measured):** 16 rows of two jobs and up to 32 clocks of compare are about 1,000-1,500 clocks, 40-55 microseconds, plus the waits for line work. The CPU waits meanwhile, at every speed. The lab makes the busy bit last instead. To record as a difference.

**Modes 5 and 6:** the question needs no picture, so it can answer there too, as the lab does.

## 2.3 What it touches, and the order
**Build it after `modes56-wt`.** That branch was not visible here when this was written (R, `git branch -a`), so its changes are taken from `SCLD2_REST_PLAN.md` 11 and `R2_CODE_REVIEW.md` (C).

| File | `$84` | Modes 5 and 6 (expected) |
|---|---|---|
| `fpga/rtl/scld2/scld2_spr.v` | the question's states, record and row reads, compare | a second line buffer, both lines scanned, wider line numbers: **same file, same fetch logic** |
| `fpga/rtl/scld2/scld2_front.v` | `$84` accepted and held; the parameter copies; the R5 refusal and its planted faults (`PLANT_OLDANS`, `PLANT_ELSE`) rewritten | perhaps none |
| `fpga/rtl/scld2/scld2_conn.v` | wiring | wiring |
| engine program, `ts_sdram_port.v`, `core/` | **not touched** | |

Modes 5 and 6 also leave less free time a line, so `$84`'s wait there must be measured after the merge.

Also: `docs/LEAPNEXT_CHANGES.md` (row 21 no longer says refused), a message to LeapNext, a decision in `fpga/DECISIONS.md`. LeapNext needs no code change (R).

## 2.4 Size
| | | Mark |
|---|---|---|
| Logic cells | 150-250. Sprites came to 707 (R); `scld2_cover` came to twice its limit (R), so hold this loosely | E |
| Block RAM, program words, SDRAM | 0 (row buffers and records are there) | C |
| Memory banks | reads video memory shapes, bank 1, byte `$60000` + shape x 256 of video memory | R |
| Timing | the compare reads the row buffer's one port, as the composer does: one more multiplexer on its address | C |

## 2.5 Tests
- New part `hit` of `tests/fpga-scld2r2.mjs`, against `core/scld2.js`: every mirror pair of both sprites; dx and dy at -16, -15, 0, 15, 16; far apart with 16-bit wrap values; see-through only overlap; `$62` changed without a latch; hidden sprites; n = m; both register sets; during a full 16-sprite screen (picture unchanged, no dropped line); across the line-39 copy; a shape written just before.
- Planted faults: a mirror ignored; latched `$62` used; a row lost when a line interrupts.
- Reruns: the other `fpga-scld2r2` parts and `fpga-scld2r5-machine` if reached by their file lists (`node tests/run.mjs --all` picks).

## 2.6 Board check
A short program in Classic+* (`*hit`) and one in LeapNext (`PRINT HIT(0,1)`): two shapes with holes, moved past each other one pixel at a time; the screen prints the answers, and they equal the lab's list. Then the same while many sprites move: no flicker, no late lines.

---

## 2.7 As built (2026-12-27: source, benches and release build, setup slack 1.122 ns; not on the board)
As 2.2, decision F-230. Differences from the text above:
- The compare takes one column in 2 clocks, one comparator, and one more clock at a row's end.
- The longest hold seen on the bench (16 sprites a line, modes 2 and 4) was 9,036 machine clocks; the bench's memory is slower than the port.
- `fpga-scld2r2-hit` covers 2.5 (planted HITMIR, HITLATCH, HITLOST) except "a shape written just before", which is in the machine scenario (`askOverlaps`, scld2r2 machine and r3 sprites56); the load program asks $84 in each round (scld2r2 load, r3 load56). Its full-picture scene leaves out modes 5 and 6: with the bench's slow memory 16 sprites in both picture lines do not finish.
- `fpga-scld2r5` no longer expects `$84` to be refused; its planted ELSE and OLDANS went with the code, the engine part now plants REFUSE.

---

## 3. For the owner
| # | Question | Recommended |
|---|---|---|
| 1 | `m:` on the board holds at most **255 files** (the lab has no such limit, only the size). All right? | **Answered: yes, 255 is fine (owner, 2026-12-25).** |

Nothing to ask about `$84`.

## 4. Not checked
No test, bench, build or board. The cell and code-size figures are estimates. The handle record's free bytes, the flush of the engine's buffer before a shape is read, and any writer to bank 0 above 32K are left to the builder. The Pi 400 is not affected (it runs the lab); not tried there.
