# Storage steps A, B and C: end review of the code (Opus, 2026-12-24)

Reviewed: branch `store-wt` at `798930b` against `main`. **Verdict: the writing order and the FAT code are sound. No path was found that loses a finished file in normal use. Two things come before the first write on the board (1 and 2), four before merging (3 to 6).**

Marks: **shown** = run on the JS bench for this review (short scratch script, real storage program, `fsck.fat`); **read** = from the source only. Nothing was run on the RTL or the board. Not tried on a Pi 400.

## Before the owner writes to the card on the board

### 1. A start-up sends CMD0 without asking whether the card is still writing (read)
- **Where:** `fpga/boot/shared/spi.inc` `SDINIT`; `fpga/store/card-steps.inc` `CARD_INIT`. Ten bytes with CS high, then CMD0. The wait for the data line comes only after ten CMD0 without an answer.
- **Failure:** reset pressed while the card programs a sector (S1: usual 1.5 ms, longest 16.1 ms). The card keeps its power, and CMD0 can reach it in that time. The SD specification (3.01, 7.2.4) says CMD0 ends a running programming operation, "may destroy the data formats on the card", and that the host must prevent it. The same after a write time-out (40 frames): the next command starts the card again while it is busy. CRC does not help: the block was already accepted.
- **Not known:** how soon after a reset the boot program reaches CMD0, and what this card does. The planned 10-press reset test is exactly this case.
- **Fix:** before the first CMD0: CS low, read bytes until one is `$FF` (stop after about 1 s; in `CARD_INIT` with a `YIELD` and frames), CS high. A card that is not busy costs one byte, so F7's start time is safe. The boot half is in the bitstream (new build, also for `--card-check`); the storage half is only a new `STORAGE.BIN`.

### 2. A write has never run on the RTL (read; the figures file says so too)
- **Not exercised together:** the program's writes into a handle's buffer (`take_w`), `OTIR` to `$C1` with the CPU held, and the CRC sent by `ts_spi` behind `ts_romctl`. I found no fault by reading. The parts have their own tests.
- **Fix:** one scene in `tests/fpga-store-load.mjs`, at 1x and 8x: `OPEN_WRITE`, 1,300 bytes, `CLOSE`; then the card model's sectors through `fsck.fat` and the file compared. Nothing more.

## Before merging

### 3. Stopping between the two FAT copies makes the whole card read-only until a PC repairs it (shown)
- **Failure:** `ERASE` or `CLOSE` is sent, the program stops looking, then `NEW`. The next save gives error 5, and so does every later one. Shown at **8 of 60** stopping places in an `ERASE` and **8 of 50** in a `CLOSE` of a small file. `fsck.fat`: "FATs differ but appear to be intact". No file is lost.
- **Why it matters:** the rule (F-188, F-217) was made for a power cut of a millisecond. Now a half-done command can wait there for hours, and `NEW`, reset or switching off then hits it. Classic does this today: `ERASE`, BREAK, `NEW` (`bank-f3.asm` `erase`: `stcmd`, `cfail`, no wait).
- **Fix, ours (`FATPREP`):** when the copies differ, repair that one sector: copy 1 goes over copy 2, as `fsck.fat` does, **if every entry in copy 1 is possible** (0, a cluster of this volume, bad, end). Otherwise read-only as now. We always write copy 1 first, so it is the newer one. This changes an Opus rule, not an owner's decision. Test: stop after every look, `NEW`, save, disk check.

### 4. The half-done command (the open question): fix it where the program gives up
See "The open question" below: LeapNext in two places, our Classic bank in one. No FPGA change.

### 5. A full FAT32 card answers after many seconds, so programs report a time-out, not "full" (shown, then worked out)
- **Failure:** `ALLOC` looks at 32 entries a visit. A full card with 66,920 clusters took **161 frames and 3,143 visits** to say error 4; LeapNext gives up at 180. The owner's 29.8 GB card has about 1 to 2 million clusters: about 40 to 75 s (estimate). The same search is needed when the free places are far from the starting point.
- **Fix:** look through a whole FAT sector in one visit with a tight loop (a few thousand T, as `INFO` does); and error 4 at once when the free count is known to be 0.
- The full-card test passes because it waits up to 400,000 looks. Let it fail over 180 frames.

### 6. Two differences from the lab while a command runs (shown)
- **A name is wiped.** `CLOSE` on handle 0, no wait, `$C4` = 1, a name written, then `OPEN_READ`: error 3. The lab opens the file. Cause: `COMMAND` `.name` reads the chosen handle again at the command's **end**. Fix: keep the handle from the command's start.
- **OPEN stays 1 during `CLOSE`** (`$C1` = `$21`; the lab shows 0). LeapNext's `FW_CLOSE` tests that bit after BREAK and so keeps a handle that is about to close. Finding 4's wait cures it for LeapNext. Fix or write it into row 17.

## Low: fix when the file is open anyway

7. **A damaged file that is only read ends an unfinished write** (read). A bad chain leaves through `E3`, which also drops the mount, so the next command fails every handle. It matters more with several writers. Fix: a bad chain gives error 6 to its own handle; only a failed card access drops the mount.
8. **A card that takes the wrong CRC gets FAT copy 1 changed and copy 2 not** (read): the proof runs on the first write, which is a FAT sector. Such a card is refused anyway. Fix: run the proof on a sector rewritten with its own contents, or send copy 2 as well.
9. **Reads are not checked against the card's CRC** (read). A wrong bit in a FAT or folder sector would be written back with the change. S1 read back 3,000 writes with 0 bad: a known risk, nothing to build now.
10. **The free count in FSInfo is wrong after a stop in a write** (shown). `INFO` can show a little too much; a PC's disk check puts it right.
11. **Text and leftovers.** `f-storage-s2.md` still says at the top that no card is written, that writing, `DIR` and `INFO` are not built, and lists T80 patch 0004. `fpga-store-write.mjs` line 230 announces a test of a folder that cannot grow, but none follows. The `PLANT_ST_*` faults in the RTL are run by no test since the door test was cut: remove them or say so in `ts_visit.v`.

## The open question: a command that stays half done

**Recommendation: the program that gives up waits for the end, quietly. LeapNext does this for DELETE and CLOSE, and we do it in our Classic commands. The FPGA keeps the rule "work only while the program looks" (F-217).**

| Path | What happens | To do |
|---|---|---|
| LeapNext `DELETE`, then BREAK or time-out (`FS_ERASE`, line 591) | parked. The next storage command waits for idle first and finishes it. `NEW` finishes it too. **Reset or switching off does not** | after a BREAK or time-out here, call its own `FS_WAITQ` before returning |
| LeapNext user `CLOSE`, then BREAK (`FS_CLOSE` 432, `ln_hand.inc` 79) | parked, and the handle still counts as open (finding 6). A second `CLOSE` then reports an error although the file is saved | `FS_WAITQ` at `.brk`, before OPEN is read |
| the same, time-out | `FS_UNWIND_ONE` already waits | nothing |
| LeapNext `NEW` (`FS_RESET`, 617-633) | `FS_WAITQ` looks up to 65,536 times and every look moves the work on. A normal `CLOSE` needs well under 1,000 | **nothing: not a fault in practice** |
| Classic `ERASE`, then BREAK (`bank-f3.asm`) | parked; `NEW` straight after it hits finding 3 | ours: wait for idle, without the BREAK test, before the report |

**Why not on our side in hardware:** a visit each frame while a command runs would work, but it brings back visits at any instruction, needs a new build and the door tests again, and still leaves reset and power-off open. Finding 3's repair closes those for every program. **Both are needed: 4 makes it rare, 3 makes it harmless.** In the lab the extra wait changes nothing. Row 17 of `LEAPNEXT_CHANGES.md` must name the two places, and it is not sent yet.

**Finding 4, Classic `ERASE` (builder, 2026-12-24): nothing changed.** It does wait. After a BREAK, `stcmd` goes to `cfail`, which sends its CLOSE through `stcmdq`; `stcmdq` first waits, without a BREAK test, until BUSY is 0 (`bank-f3.asm`, `.w0`: up to 65,536 looks, and every look moves the work on), so the erase ends before the report. It is the same bound that this review calls "not a fault in practice" for LeapNext's `NEW`.

## Looked at and found right

- **Order of writes:** data, FAT, folder, FSInfo, old clusters. A new chain is in no folder before `CLOSE` or `FLUSH`. The end mark is written before the link to it.
- **Failures:** full card, card pulled, failed `FLUSH`, `DISCARD` after `FLUSH`: only the file's own new clusters are freed; after a card restart nothing is freed or written.
- **Range check:** every write goes through `WRSECT`.
- **Several writers:** with only `MAX_WRITERS` set to 4, four files written in random turns with `FLUSH` between, one discarded: contents equal, disk check clean (shown, one run, no power cuts). Nothing blocks it but finding 7.
- **1x stock:** without command banks there is no register, no visit, and every new input is 0 (read). With banks, a program that uses no storage gets no visit.
- **The diff:** nothing unrelated or suspicious. It merges into `main` without conflict today.
- **The write test can fail:** it compares contents and runs `fsck.fat` after every single write. What it lacks is `NEW` or reset in a command (3) and a time limit on a full card (5).

## Board session, once 1 and 2 are done
A card that may be lost, or a copy of it first. The reset test (10 presses), then `SAVE`, `CAT`, `LOAD`, `ERASE`, then `fsck.fat -n` on the PC. Until 3 and 4 are in: no BREAK, `NEW`, reset or switching off while a save or erase runs. If saving gives error 5 afterwards, the files are intact; `fsck.fat` on the PC cures it.
