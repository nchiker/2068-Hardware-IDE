# Storage S2 to S4: how it is built, and what is measured

Ours (storage), 2026-12-24. Design: `fpga/STORAGE_BRIEF.md` with `fpga/STORAGE_REDESIGN.md`, which wins. Reading has passed on the board (steps A and B below). Writing has not been run on the board. Not tried on a Pi 400.
The sections are in the order things were built: a later one replaces what an earlier one says is not built or not measured.

## In the FPGA
| Part | File | What it is |
|---|---|---|
| The hidden entry | `fpga/rtl/board/ts_visit.v` | a small state machine: at an instruction's first fetch the CPU is given `JP $0010` in place of the opcode, the hidden map comes in after the third byte, and `JP 0` at the end gets the replaced address |
| The registers | `fpga/rtl/board/ts_store.v` | `$C0-$CF`, the program's ports, 6 cause bits, handle state in distributed RAM, buffers in the command store's block RAM (grown to 2K x 8) |
| Hooks in the machine | `ts_machine.v`, `ts_mem.v`, `ts_irq.v`, `ts_speed.v` | doors, contention and the interrupt off during a visit; top speed; pages 252-255 and bank 3 mapped |
| SPI | `ts_spi.v` | 14 MHz and auto-read as two more control bits |
| T80 | (patch 0004, the interrupt enable brought out, went with the redesign) | |

**Outside the FPGA:** nothing new. The card is in the board's own SD slot. Memory: 0 new block RAMs; 32K of bank 2 for the program, 32K of bank 3 for its work area.

## Not designed or not built yet
- The port `$DF` window write (the window is fixed at page `$FF` until S9).
- Until S6 lowers the command banks' limit to 244, `$32` with banks 244-247 would show the program's pages.
- Loading from the card (S6): today only the serial load (`tools/fpga-load.mjs --storage`), which the release build does not take.
- ABORT of a running job. (DIR, INFO and writing files are built: steps B and C below.)
- The planted faults `PLANT_ST_*` in the storage RTL are run by no test since the door test was cut to its scenes.

## The driver (S3, S4)
A coroutine (`fpga/store/co.inc`): the code is written straight through and calls `YIELD` between steps; one visit does one step. Card layer: `card-steps.inc`. Volume and folder: `fat.inc`, over the boot
program's shared mount, chain and directory code. Files: `files.inc`.

**Measured on the JS bench** (instruction T-states, no memory waits): longest visit 13,644 T against the limit of 14,000; program size 3,146 bytes. Not measured: the same with the board's memory waits, and real cards.

## Release build (2026-12-24)
`node fpga/build/build.mjs ts --release`: **0 setup and 0 hold violations**; `clk_mach` 29.541 MHz against 28.223 needed (about 1.6 ns of slack); logic 12,870 (10,881 LUT, 1,191 ALU, 133 RAM16), registers 5,567, block RAM 39.
Section 9's cell limits per module: **not checked** (no per-module figure was made).

## S2 is not passed: the transparency unit fails
`tests/fpga-store-door.mjs` failed twice and was not run again (stop rule). The first run's failures were faults of the harness; the second run, after those were fixed, had 9 failed checks (log `out/fpga/store/door-fail2.log`):

| Scene | What differs first | Cause |
|---|---|---|
| `store-mix` at 2x, 4x, 8x | only the recorded EI bit, on the instruction after `EI` | not established; perhaps a visit right after `EI`, which the harness does not allow for |
| `int-mix` at 4x | the length of the trace | not established |
| `gw-ret` | an interrupt flag in one row | not established |
| `gw-home` | a keyboard `IN` gives another value | not established |
| visits at the door addresses (`gw-ret`, `gw-home`) | **a visit never ends** | not established; could be a fault in the hardware |
| `boot` at 4x with visits at fixed addresses | no visit at all (0, 3 wanted) | not established |

Equal in every row: `store-mix`, `int-mix` and `boot` at 1x (315, 214 and 18 visits).
Not run: the planted faults of this unit, and every other unit `run.mjs` counts as affected by the RTL changes.

## Step A of the redesign (2026-12-24, commit a8623ad): reading a file

| Build (Gowin) | logic cells | block RAM | clk_mach (needs 28.223) | setup / hold violations |
|---|---|---|---|---|
| debug (the one to load) | 17,294 | 42 | 30.687 MHz | 0 / 0 |
| release | 14,061 | 39 | 30.312 MHz | 0 / 0 |

Tests, run once: `fpga-store-bench`, `fpga-store-steps`, `fpga-store-files`, `fpga-store-door regs` (2 visits at 1x and 8x) and `fpga-store-load` (new: RTL, storage program and card model; 1,300 bytes equal at 1x and 8x, 31 visits, longest 22,968 ticks, no card write). **Not run:** the seven scenes of `STORAGE_REDESIGN.md` 3.1 (their three units), and no other unit that the changed files would pick. **Not tried on a Pi 400.**

**Step A PASSED on the real board (2026-12-24, owner):** LeapNext at up to 8x ceiling, `load "c:HELLO"` printed `LOADED`, the program listed, and `run` printed `HELLO FROM THE SD CARD` and `Loaded by c:`. Nothing was reported for Classic + * commands.

**Board steps** (from the worktree; RAM load):
```
openFPGALoader -b tangnano20k out/board-session/storeA-debug.fs
node tools/fpga-load.mjs --banks roms/commands.bin --storage out/fpga/store/STORAGE.BIN                  # Classic + * commands, 1x; add --speed 8 for 8x
node tools/fpga-load.mjs --leapnext-build --storage out/fpga/store/STORAGE.BIN --speed 1                 # LeapNext; --speed 8 for 8x
```
Card: `node tools/fpga-card-files.mjs DIR` writes `FILES/HELLO.TAP` and `FILES/HELLO.BAS`. Classic: ENTER, then J, `"c:HELLO"`, ENTER: a green border, `HELLO FROM THE SD CARD`, `LOADED BY c:`, `0 OK, 30:1`. LeapNext: `load "c:HELLO"` ENTER (`LOADED`), ENTER (the listing), `run` ENTER (the two lines).

## Step B (2026-12-24): the rest of reading
**Built:** `DIR` and `INFO` in the storage program, `$CD` (`m:` is absent: error 1). No RTL change: the board build is step A's. `STORAGE.BIN` 4,409 bytes (was 3,361).
- `DIR` reads `FILES` in the folder's own order, from its start for every page (no name table), and lists the names the registers can write. No `FILES` folder: an empty list.
- `INFO`: FAT32 takes the card's FSInfo count; without a usable one, and on FAT16, the FAT is counted, at most 60 frames a call.
- Also fixed: MEDIA stayed set after a command found no card; a `$CD` write left a cause bit that would have turned a later read past the end into error 10; `$C3` read 0 when a handle with its own error was chosen.

**Tests (JS bench):** `fpga-store-files` (17, 16 and 0 files, names not listed, `INFO` against `mdir` on FAT32 and FAT16 and with no FSInfo count, `m:`, no card, card pulled and put back) and `fpga-store-bench`: passed. Longest visit 37,863 T in the test, 38,343 T in the rehearsal (instruction T-states, no memory waits; limit 4 ms = 112,896 at 8x).
**Lab rehearsal** (the real ROMs typed with keys, the lab's storage part replaced by the real storage program on a card image; a scratch script, not a test in the repo): Classic `CAT`, `LOAD "c:HELLO"`, `CAT "m:"` (J), `CAT` with no card (J); LeapNext `load "c:HELLO"` and `files` / `run`. No card write.
`fpga-store-steps` passed after the last change.
**The seven scenes of `STORAGE_REDESIGN.md` 3.1, run once (2026-12-24, RTL of step A): all seven pass.** `fpga-gw-doors-tape` (4 scenes) 1,573 s, `fpga-spd-slow-4x` (1) 2,747 s, `fpga-spd-dcap` (2) 664 s; one unit at a time beside another session's run. So the absent-part answer was the cause of all seven, not only of the two proven before.
**Not run:** the RTL with the new program (`fpga-store-load`, `fpga-store-door`). **Not on the board. Not tried on a Pi 400.** `ABORT` of a running command is not built.

**Board steps** (from the worktree; RAM load of step A's build):
```
node fpga/build/store.mjs
openFPGALoader -b tangnano20k out/board-session/storeA-debug.fs
node tools/fpga-load.mjs --leapnext-build --storage out/fpga/store/STORAGE.BIN --speed 8
node tools/fpga-load.mjs --banks roms/commands.bin --storage out/fpga/store/STORAGE.BIN --speed 8
```
Card: `node tools/fpga-card-files.mjs DIR` writes 17 files into `DIR/FILES`. LeapNext: `files` ENTER, `run` ENTER: names and sizes (17 from this tool, plus whatever else is in `FILES`), then `n BYTES FREE`. Classic: ENTER, then `CAT` ENTER: the same list, `n bytes free`, `0 OK, 0:1`.

**Step B PASSED on the real board (2026-12-24, owner):** `LOAD "c:HELLO"` at 1x and at 8x, and `FILES` listed the files. So the lines above that say "not on the board" are as of the commit.

## Step C (2026-12-24): writing
**Built (`fpga/store/write.inc`):** `OPEN_WRITE`, `OPEN_APPEND`, the full-buffer write, `FLUSH`, `CLOSE`, `DISCARD`, `ERASE`; a `FILES` folder made when missing; a folder that grows. No RTL change: the board build for writing is step A's. `STORAGE.BIN` 8,569 bytes (was 4,409).
- One writer (`MAX_WRITERS`, F-216); everything about an unfinished file is in its handle's 64-byte record; one routine gives out clusters; one range-checked routine writes.
- The FAT is written as it is changed (both copies), so memory and card never differ. The folder changes only at `FLUSH` or `CLOSE`.
- **Differs from the redesign:** FSInfo is written at `FLUSH` as well as `CLOSE`, and once more after old clusters are freed, so a disk check finds nothing.
- **Read only** (error 5): the two copies of a FAT sector differ, one FAT, FAT32 mirroring off, no CRC. A reset between the two copies of a FAT write leaves the card so until a PC repairs it.
- **Not built:** `ABORT` of a running command (the command finishes).

**Tests (JS bench, run once after the last change):** `fpga-store-write` (new, about 35 s: FAT32 and FAT16 with `fsck.fat`, a power cut after every single card write (105 and 60), a PC's folder, long names, a read-only file, a folder that grows, no folder, a full card, read-only cards, card pulled, a command during a write), `fpga-store-files`, `fpga-store-bench`: passed. Longest visit in the write test 30,514 T (instruction T-states, no memory waits).
**Lab rehearsal** (real ROMs, typed keys, the real storage program on a card image; a scratch script): Classic `SAVE`, `CAT`, `NEW`, `LOAD`, `RUN`, `ERASE`; LeapNext `save`, `:files`, `load`, `run`, `:delete`; disk check clean after both.
**Not run:** the RTL with this program (`fpga-store-load`, `fpga-store-door`; the redesign names none for step C): **a write handle has not been run on the RTL.** `fpga-store-steps`, `fpga-store-card`. **Not on the board. Not tried on a Pi 400.**

## Reset test before writing is trusted (S1's, with the fix made since its board run)
Build `node fpga/build/build.mjs ts --card-check` (2026-12-24): 0 setup and 0 hold violations, `clk_mach` 30.307 MHz; logic 17,084, block RAM 42. Copy: `out/board-session/storeC-cardcheck.fs`. Steps and pass: `f-storage-s1.md`, step 6. It uses the boot program's card code, not the storage program's own.

## End review fixes (2026-12-24, commits 3a3c148 and e9c6701; `STORAGE_CODE_REVIEW.md`)
**Built:** the wait for a free data line before CMD0 (boot program, card check, storage program); FAT copies that differ repaired (F-218); a full card answers without a search when its free count says 0, else a FAT sector a visit (F-219); OPEN reads 0 during `CLOSE`; a bad chain fails its own handle only. No RTL change. `STORAGE.BIN` 8,955 bytes.

**Tests, on the final code:** `fpga-store-write`, `-steps`, `-files`, `-bench`, `-card`, `-load` and `-door` passed. `-load` now saves 1,300 bytes on the RTL at 1x and 8x (810 visits, longest 28,672 ticks, 12 card writes; `fsck.fat` clean). Full card of 66,920 clusters: 2 visits with a free count of 0, 1,569 with none.
**Not run:** the other units that `tests/run.mjs` picks for the changed shared bench files (129 in all: the additions are one scene, one card option and one counter).

| Build (Gowin) | logic cells | block RAM | clk_mach (needs 28.223) | setup / hold violations |
|---|---|---|---|---|
| card check (`storeR-cardcheck.fs`, from 3a3c148) | 17,299 | 42 | 30.152 MHz | 0 / 0 |
| debug, the one to load for storage (`storeR-debug.fs`, from 3a3c148) | 17,299 | 42 | 30.152 MHz | 0 / 0 |
| release (`storeR-release.fs`, from e9c6701) | 14,061 | 39 | 30.312 MHz | 0 / 0 |

**Not on the board. Not tried on a Pi 400.** The reset test and the first save are still to do: `f-storage-s1.md` step 6, then on a card that may be lost, `storeR-debug.fs` with `out/board-session/STORAGE-final.BIN`, and `fsck.fat -n` on the PC afterwards.

## Several files open for writing (2026-12-25, `REMAINING_PLAN.md` part A)
**Built:** `MAX_WRITERS` 1 to 4. Step C's code already kept each unfinished file in its handle's record, so nothing else changed. No RTL change; the board's build is the same as for writing with one file.
**Tests (JS bench, once):** `fpga-store-write` with new scenes: two files in turn 256 bytes at a time (both entries in one folder sector, no `FILES` folder at the start), four with random sizes over three rounds (replace, append, new, discard), full card with two open, card pulled with two open, a power cut after every write of a two-file scene (35 writes on FAT32, 19 on FAT16). All passed, as did `-bench`, `-steps`, `-files`. Longest visit 40,935 T (instruction T-states, no memory waits).
**Cost:** two files of 5,120 bytes written in turn take 69 sector writes on FAT32 with one sector a cluster, 43 on FAT16 with four.
**Lab rehearsal** (real ROMs, typed keys, real storage program on a card image; a scratch script): the program below printed `ONE line 40` and `TWO line 40`, `CAT` showed `ONE.TAP` and `TWO.TAP` at 471 bytes, disk check clean.
**Not on the board. Not tried on a Pi 400.**

**Board check** (Classic + * commands; `ERASE "c:ONE"` and `ERASE "c:TWO"` first if the files are there):
```
10 OPEN #4,"c:ONE": OPEN #5,"c:TWO"
20 FOR i=1 TO 40: PRINT #4;"ONE line ";i: PRINT #5;"TWO line ";i: NEXT i
30 CLOSE #4: CLOSE #5
40 OPEN #4,"c:ONE": OPEN #5,"c:TWO"
50 FOR i=1 TO 40: INPUT #4;a$: INPUT #5;b$: NEXT i
60 PRINT a$'b$: CLOSE #4: CLOSE #5
```
`RUN`: `ONE line 40`, `TWO line 40`, `0 OK, 60:3`. Then the card in the PC: `fsck.fat -n` clean, `FILES/ONE.TAP` and `FILES/TWO.TAP` of 471 bytes.

## Step D (2026-12-25): the storage program from the card
**Built:** the boot program loads `ROMS/STORAGE.BIN` to bank 2 pages 252-255 before a set with command banks, checks mark, version, length and sum, and sets `$C7` bit 4 at the hand-over. Missing or wrong: `c:` is absent and the set starts. A set without command banks loads nothing. Command banks 244 at most (boot program, `ts_gw`, `ts_romctl`, the tools). `FIT0` bit 7 (`STORAGE`). `tools/fpga-card.mjs` writes `STORAGE.BIN`, `FILES/` and `FILES/DEMO.TAP` (`fpga/store/demo.bas`: the demo and speed test). Boot image 5,551 of 6,144 bytes (was 5,330). `STORAGE.BIN` 8,955 bytes.
**Tests (once):** `fpga-rom card` (now with the storage program from the card: in place at `$1F8000` for Classic + * commands; one byte changed, another version, cut short, not ours, header only, empty, missing: not loaded, the set starts), `fpga-rom boot` (244 loads, 245 refused), `fpga-rom load`, `fpga-store-card`: passed.
**Lab rehearsal:** `LOAD "c:demo"` typed, on the card the tool makes, with the real storage program: ran to `0 OK, 330:1`, the file compared equal, disk check clean. The lab's card has no timing, so its speeds mean nothing.
**Not run:** RTL units for the changed RTL (two constants and a bench fit byte) and the boot program on the RTL. **Not on the board. Not tried on a Pi 400.**
**Not done:** `SCLD2`, `AY2`, `KEYS2` are not in `FIT0`, so the menu refuses LeapNext's card folder as the tool writes it.

| Build (Gowin, from cc5cde1) | logic cells | block RAM | clk_mach (needs 28.223) | setup / hold violations |
|---|---|---|---|---|
| release | 15,345 | 42 | 29.175 MHz | 0 / 0 |

The release figure includes what main brought since the last storage build (sprites, the second AY and keys), not only step D.

**Board steps** (release build in the board's flash or RAM; no PC after the card is written):
1. On the PC: `node tools/fpga-card.mjs DIR` (add `--leapnext` for LeapNext). Copy `DIR/ROMS` to the card's root; copy `DIR/FILES/DEMO.TAP` into the card's `FILES`.
2. Card in the board, power on, key 1 (Classic + * commands), ENTER past the start screen.
3. `LOAD "c:demo"` (J, then `"c:demo"`). The demo shows a picture, saves and reloads it, then times 16K each way.
