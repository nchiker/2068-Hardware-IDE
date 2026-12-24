# Storage: redesign (Opus design review, 2026-12-24)

**Verdict: change the rule, keep the parts. The storage program works only when the running program touches a storage register, and the program waits for its result, as on NextNano. Everything that ran behind the program's back goes. The first try on the real board (load a file, reading only) comes next, before any more simulation of the hidden entry.**

Asked for by the owner: storage keeps failing its tests, NextNano shows how it is done, and **"this is a single user machine"** (2026-12-24). Nothing here reopens F-182: the board's own SD slot, the machine's own Z80, no storage chip.

Marks: **V** read in a source or a log, or shown by a run; **C** worked out from V; **I** estimate; **U** unknown; **suspected** = likely, not shown. NN = `~/fpga-src/NextNano/source` (GPL-3: method read, **no code copied**). "Worktree" = `2068-Hardware-IDE-store`, commit `22d4b92`. `c:` is the card. `w:` and `n:` are the web and the network (registers `$D0-$D8`), not part of this.

## 1. What NextNano does

1. **The Z80 does everything.** Port `$E7` selects the card, port `$EB` sends or takes one byte (V, `zxnext.vhd` 3592-3657). The SPI clock enable is the CPU's own (3595), so the card always keeps step with the CPU.
2. **A hidden ROM and RAM lie over `$0000-$3FFF`** while the card code runs (V, `device/divmmc.vhd` 94-101; `zxnext.vhd` 3322-3340). The program's memory above that stays in view.
3. **The way in is a known place the program goes to itself:** an instruction fetch at `$0000`, `$0008`, `$0038`, the ROM's tape routines `$04C6` and `$0562`, or `$3Dxx` (V, `zxnext.vhd` 3090-3147, start values 5466-5469). The way out is a fetch at `$1FF8-$1FFF` (3138) or RETN (`divmmc.vhd` 128-150). An NMI button is the one other way in (3149-3150), and a person presses it.
4. **State:** the hardware keeps one "mapped in" bit and one page register (`divmmc.vhd` 128-150; `zxnext.vhd` 4520-4535). For the NMI it can also keep the return address (2272-2315). Registers are the card software's business.
5. **The caller waits.** Nothing in the hardware splits the work, keeps a queue, holds the interrupt or hides the time. The SPI wait line goes to the DMA only (2042, 3612).
6. The file system is NextZXOS on the card, not in this source (V, `README.md` 36, 52-56). How it waits for a slow card and whether it turns interrupts off is **U**.

NextNano never proves that a program cannot notice the card code. It does not claim it.

## 2. Where ours differs, and who needs it

| Our requirement | NextNano | Who needs it | Keep? |
|---|---|---|---|
| Registers `$C0-$CF` through `$27`/`$2F` | ports and RST 8 | LeapNext and Classic+\* are written for them (V) | **yes** |
| All CPU registers and flags come back | the software's job | the instruction after an `IN` or in the middle of `INIR` needs them (C) | **yes**, built |
| Frames, BREAK and music go on while the card is slow | no | LeapNext's 180-frame limits and BREAK (V, `bank6-storage.asm` 127-160). It also says that stopping the CPU gives the same results (V, `LEAPNEXT_CHANGES.md`, storage notes) | **yes, the cheap way:** a step ends when the card is busy, and the next look goes on. Built |
| **A visit can fall on any instruction of any program, and no one can tell, to the tick, at 1x, 2x, 4x and 8x** | no | **nobody.** It exists only because of the once-a-frame visit for work left over | **no** |
| Work goes on after the command has ended: 4 queued sectors, freeing old clusters, counting free space | no | nobody. LeapNext sends INFO only to empty that queue (V, `bank6-storage.asm` 657-680) | **no** |
| Each step under 14,000 T | no | only "less than a frame", so that no interrupt is lost | loosen |

**Most of the difficulty of S2 comes from rows 4 and 5.** They are Opus decisions (F-186, F-187), not the owner's.

### What "single user" lets us drop
- the visit once a frame, and with it the "interrupts on?" wire out of the Z80 (T80 patch 0004), the tape rule and the `CBEEP` rule;
- the write queue. A sector is written when it is full; CLOSE ends when the card has everything;
- freeing clusters and counting free space in the background;
- the sorted table of 512 names (12K). DIR reads the folder in its own order; LeapNext needs only that the order is stable (V, its answer 5);
- the tick-exact proof at random instructions as a gate, with its 14 planted faults;
- ABORT rules for work queued on other handles: there is none. ABORT ends the running command and its handle gets error 9;
- writing around one FAT sector whose two copies differ: the whole card becomes read-only until a PC has repaired it;
- reading back every FAT and directory sector: that was asked for because a card might not check what it gets (R18). CRC is now on, and the first write proves it;
- two files open for **writing** at once (**owner's decision, section 8**).

### What stays, because it guards the card, not one program from another
CRC on, and the cure for a reset in the middle of a write (the board showed that fault, V); one routine with range checks for every write; order data, FAT, directory; after any card restart forget everything and fail open handles; folders never touched; four handles for reading (`MOVE` needs two, `OPEN #` and the tape door use them all, V, `docs/COMMANDS.md` 85).

## 3. Why the tests fail

### 3.1 The three other units: stock behaviour is not disturbed
All seven failing scenes in `fpga-gw-doors-tape` (4), `fpga-spd-slow-4x` (1) and `fpga-spd-dcap` (2) stop at **the same single read**: `IN A,($2F)` at `$301B` in Classic+\*'s command bank, storage register `$C1`: JS `00`, FPGA `02` (V, the three logs).

- The bench has no storage program loaded. Then `$C1` reads `02` ("error") **on purpose**: LeapNext asked for it (its answer A4; brief section 4), because DELETE would otherwise report success. The lab machine used for the comparison has no storage part and answers 0. Nobody changed the comparison when the rule was agreed.
- **Proven** for `tape-c` and `tape-C` at 1x: with only that answer (and `$C3`) set to 0 in a scratch copy, all 80 frames are equal, 4.69 million rows each.
- **Suspected** for the other five: the same first difference, but what follows it was not run.
- It needs the command hardware, so a stock machine cannot reach it. The other units of that run whose lines are in the log passed, among them 2x slow doors, DMA at 2x and 4x, contention and memory waits (V, `queue3-tests.log`).

**Fix: in the test's machine, not in the FPGA.** The absent part answers `$C1` = 02 and `$C3` = 01.

### 3.2 `fpga-store-door`: 17 failures, mostly the harness
| Failure | Cause | Mark |
|---|---|---|
| "contention stops in the hidden map", 14 scenes | the new counter counts every stopped tick, **ordinary memory waits too** (`row_new = !stopping`, and a memory wait sets `stopping`: `ts_contend.v`) | **proven** |
| "visits without one step of the stub", visits over 5,000 ticks | two random visits back to back are counted as one. The count fits the chance: 36 of 743 at 1 in 25 | **proven** |
| "FIRST DIFFERENCE kind length" | the two checks above end the scene in round 0, before the rounds that bring both sides to the same length | **proven** |
| `gw-tape` at the doors: `$C1` 08 against 00 | as 3.1: the lab machine has no storage part | C |
| `store-regs`: 2 visits, 1 wanted | the brief's own rule: the first access after a reset is a visit too | C |
| `store-mix`, a visit at each request: 0 visits | probably the interrupt is taken before an instruction can start with the request up | suspected |

With only the first two rows changed in the bench (and the absent-part answer of 3.1, which these scenes do not use): **`store-mix` 8x (94 visits), `int-mix` 4x (74), `f10-beep` 4x (1,062) and `gw-ret` 1x (766) are equal in every row.** The first two ran 4 frames instead of 12 and 10. The run was stopped there (owner): `gw-home` and the door-address scenes were not reached. `store-mix` at 4x differed because the scratch copy had no ROM image yet, a fault of my copy; it was not repeated.

**So the hidden entry works, as far as shown. We were not at a wall in the hardware.**

## 4. Where the fault lies

- **The brief, first of all (Opus).** It asked for more than any program needs, made the proof of that a gate, and put the first real file on the board at S8, the last step but one. NextNano's way was in its section 2, and the extra demand was not questioned.
- **The testing.** The harness grew more difficult than the hardware. The last repair added checks that had not been tried on one scene, and then started all impacted units at once (3 h 21 min, V). An agreed rule (`$C1`) was not carried into the comparison.
- **The building, least.** Two real faults, both found by the review and fixed: the registers could not be reached through `$27`/`$2F`, and the interrupt request ran on for up to 15 ticks after a visit. The first would have shown in the first minute of a real `LOAD`.
- **What worked:** S1 on the real card. One board session gave true write times (usual at most 1.5 ms, longest 16.1 ms, 3,000 writes, 0 bad, V) and the reset fault. That is the pattern to repeat.

## 5. The design

1. A program writes a command, reads BUSY, or uses up a 256-byte buffer. **Only that** brings a visit, at the next instruction.
2. The visit does the work until the card says "busy" or the step has moved one sector. Then it returns with BUSY = 1. The next look at BUSY goes on from there.
3. **BUSY = 0 after CLOSE means the card has everything.** No light to wait for, nothing left to do later.
4. A program that stops looking stops the work. Nothing is lost by that: the file counts only after FLUSH or CLOSE, as in the lab.
5. A visit must end well inside a frame (16.6 ms). The bench limit becomes **4 ms**, reported from 1.5 ms. The interrupt stays held in a visit, as built, so no frame is lost.
6. The storage program absent: `$C0` 0, `$C1` 02, `$C3` 1, never a visit. Unchanged.

**1x stays the stock machine:** with a stock ROM set the registers do not exist and no visit can happen. With command banks, a program that does not use storage gets no visit either: now by construction, not by proof.

| Command | Now |
|---|---|
| Reading, 4 handles | as built in S4 |
| 256 bytes written | copied; every second time one sector is written, BUSY until the card is ready |
| INFO | answers at once: nothing is queued. Free space from the card's FSInfo; if that is not valid, a count of at most 60 frames a call that goes on at the next INFO |
| CLOSE | data, FAT (both copies), directory, FSInfo, old clusters freed, then BUSY = 0. 16 MB in 4K clusters: about 0.15 s (I), 1.5 s if every access took S1's longest 16 ms (C); LeapNext waits 3 s |
| Card slower than LeapNext's 3 s | ABORT: the file is the old or the new one, whole; some clusters may be lost, a PC's disk check returns them |

## 6. What survives

| Piece in the worktree | |
|---|---|
| Hidden map, JP entry, return address, register save (`ts_visit.v`, `entry.inc`) | **keep** |
| Registers, buffers, handles, 7 of the 8 causes (`ts_store.v`) | **keep**; take out the frame-tick cause. The frame counter stays for time-outs |
| Interrupt request held in a visit (`ts_irq.v`, the `vtail` fix) | **keep** |
| SPI: CRC16, CPU held while a byte moves (`ts_spi.v`) | **keep**: this is NextNano's "SPI in step with the CPU" |
| Card layer, start-up cure, S1 write check, shared boot routines | **keep** |
| FAT reading driver, coroutine (S3, S4) | **keep** |
| `--storage` in `tools/fpga-load.mjs` | **keep**: it makes the early board try possible |
| T80 patch 0004, frame tick, `F_WORK` | throw away |
| Write queue, name table, background work, FAT read-back | never build |
| `fpga-store-door`: 15 scenes, 14 planted faults | cut to two scenes, run only when `ts_visit` or its hooks change |

## 7. Build order

One Sonnet builder. The branch lacks R3a, R5 and the tape port's timing fix from main (V), so main is merged first.

| Step | Builds | Tested by (minutes marked I unless V) | Board |
|---|---|---|---|
| **A. A file from the card, reading only** | merge main; absent-part answer in the test machine; frame tick out | the JS file test; `store-regs` with 2 visits wanted; **one new scene: the RTL machine, the real storage program and the card model together load one file.** That path has never run as a whole. About 10 | one release build for timing; **debug build, storage program over USB. `LOAD "c:HELLO"` with real keys in Classic+\*, then in LeapNext, at 1x and 8x. Nothing is written to the card** |
| **B. The rest of reading** | DIR, INFO, 17 files, no card, card pulled | JS bench, 2 | `CAT`, `FILES` |
| **C. Writing** | one writer; order of section 5; then ERASE, append | JS bench with `fsck.fat`, a power cut after every single write, a folder, a full card; 5 | first S1's reset test, 10 presses (about 10 min of the owner's time, I). Then `SAVE`, `CAT`, `LOAD`, `ERASE`; the card in a PC: disk check clean |
| **D. Without the PC** | `ROMS/STORAGE.BIN` loaded by the boot program, command banks limited to 244, demo, speed test | boot units (9 s, V), `fpga-store-card` (141 s, V) | release build, demo, LeapNext's file words |

`m:` stays after that. Reviews: Opus after B and after D.

**Testing rules for this step**
1. A changed bench or test runs on **one** scene first, and only then on more.
2. Compare **results** (bytes, registers, screen), not ticks, wherever storage is used. Ticks are compared only in scenes without storage, by the units that exist.
3. The seven scenes of 3.1 are run once, after the fix, as their three units. F-213 already keeps the other gateway and speed units still.
4. A test that fails twice is **read**, not run a third time. If the hardware is not at fault, the board try goes ahead.
5. Every step ends on the board.

**Stop point: after A.** If a file does not load on the board after two repair rounds, stop and bring the measured fault to an Opus. No new simulation campaign, and no step B. What is known then: whether the whole path works on the real machine.

## 8. For the owner

**One decision: may a program have only one `c:` file open for writing at a time?** Reading keeps four. A second one would get error 7, "too many open".
- *It allows:* copying, saving, loading, a log file. *It refuses:* `SAVE "c:"` while a program holds another file open for writing, and two output files at once. The lab and the Pi allow both.
- *It saves:* the hardest part of the writing driver, two unfinished files sharing out free clusters.
- **Recommended: yes for step C, lifted later if it is missed.** Steps A and B do not wait for the answer.

**Answered (owner, 2026-12-24, F-216):** one for now, and if that works, then several; no artificial limit because of a weakness in our code. So one writer is a count in step C's code, not its shape.

Needed by hand for step A: the card in a PC once, with a folder `FILES` and one file in it.

## 9. To record when this is accepted
- New decision, replacing parts of **F-186** (no visit without a storage access; no frame visit), **F-187** (4 ms; no queue) and **F-188** (differing FAT copies: card read-only; no read-back; no delayed freeing).
- `STORAGE_BRIEF.md`: a line at the top that this document wins; sections 3.5, 5.1, 5.3, 6.3, 6.4, 10, 13.2 and 13.5 change.
- `LEAPNEXT_CHANGES.md` and a message to LeapNext: `c:` works only while it is looked at; INFO answers at once; after CLOSE nothing is left over; one writer, if the owner agrees. **LeapNext should check that every CLOSE and ERASE is waited for** (its notes say "explicit commands wait for completion", V; not every caller was read).
- ST7 and ST11 of the brief get shorter; ST4 stays.

## 10. Not checked
No board, no card, no Gowin build. Of S2's units, only the scenes named in section 3 were run, in a scratch copy, and stopped early. The worktree's release figures (0 violations, 29.541 MHz, V) are from **before** the review's fixes and before R3a and R5; CRC and the SPI hold have no release figure. No result file of `fpga-store-files` was found; its commit says it passes. The program with card, SPI and RTL together has never run. One card kind only. Not tried on a Pi 400 (nothing changes there).
