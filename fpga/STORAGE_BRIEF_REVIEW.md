**Verdict: build after these corrections.** The design (a hidden visit, small steps, our own driver) stands; no part needs a redesign. Findings 1 to 11 must be in the brief before the part they touch starts. S0 can start now; S1 needs finding 2 first.

# Review of STORAGE_BRIEF.md (fresh Opus, 2026-12-22)

Read and worked out on paper only: nothing was built, simulated or run on the board. Not tried on a Pi 400. The RTL was read in the working checkout while W1 was being built, so line numbers may move.
Marks: **V** read in a source, **C** worked out, **I** estimate, **U** unknown. "Brief 54" = line 54 of `fpga/STORAGE_BRIEF.md`; "lab" = `core/storage-part.js`.

| Severity | Findings |
|---|---|
| Severe (files lost, or time lost in every program) | 1-4 |
| Serious (wrong result, a hang, or a builder must guess) | 5-11 |
| Smaller | 12-21 |

## Severe

### 1. A delayed "free the old chain" can destroy PC files after the card was out
- **Where:** brief 206 (step 4), 221-222, 299-300.
- **Wrong:** after a card restart the brief compares the CID and volume number and reads the name table again. It says nothing about the waiting frees, cached FAT and directory sectors, the free-cluster position or the count. The same card can have been changed on a PC in between: CID and volume number are then equal.
- **Case (C):** SAVE replaces a file; CLOSE ends; the old chain waits to be freed. The owner takes the card out. A PC's disk check frees those clusters and new files are put on them, anywhere on the card. The card goes back in. The free goes on and marks the PC's files as free space; the next SAVE writes over them.
- **Correct 6.5 to:** "After ANY card restart (time-out, bad answer, card out, reset, `cold`), also when it is the same card, everything known about the card is dropped before the first write: waiting frees, queued writes, every cached sector, the free-cluster position, the free count, the name table. Chains not yet freed stay as lost clusters. All open handles fail with error 6, read handles too (their chain may have changed). A data block is sent only after R1 = `$00` to CMD24; any other answer means restart."
- **Tests to add:** the same CID back with a changed FAT, with a free waiting and with a read handle open. Planted fault: the free goes on after a restart.

### 2. The write check's two locks do not cover a swapped card or a wrong address
- **Where:** brief 359-361, 368.
- **Wrong:** (a) The check runs once, at the start. The same session pulls the card out and puts one back (368). If the ROM card goes in, the program has already passed its checks and writes at the old sector numbers. (b) Name, size and chain are read through our own arithmetic. A wrong data start, cluster size or byte/block address (SDSC) gives a wrong sector, and nothing notices before the write (C).
- **Correct 13.1 to add lock 3 and 4:**
  - "3. `WRITE.TST` is filled on the PC: every sector holds a fixed mark and its own number in the file. Before the first write to a sector the program reads it and compares both. Not equal: stop, write nothing more. What it writes keeps the mark and the number."
  - "4. After any restart of the card, or any answer that is not as expected, all locks are checked again from the start, and the CID must be the one of the first check. The pull-out test is the last test and writes nothing after it."
  - "The random sector number is limited to the file's size in one routine; every write goes through it."
- **Also:** name the PC tool that makes the file (none is in S1's file list). Planted faults: data start wrong by one cluster; another card put in.

### 3. After a torn FAT sector, our next write destroys the good copy
- **Where:** brief 206, 211, 216.
- **Wrong:** 211 calls the directory sector "the one real exposure". It is not: 216 itself says a FAT sector holds other files' chains. One FAT32 sector holds 128 entries, FAT16 256, for any file on the card, `ROMS` too (C). Worse, the driver reads copy 1, changes it and writes it to copy 1 and copy 2.
- **Case (C):** power fails while copy 1 is written and the sector is torn. Copy 2 is still good. At the next start, one SAVE needs that sector: the torn copy is read, changed and written over copy 2. Files outside `FILES` are now lost for good. So **yes, as written the driver can damage files outside `FILES`.**
- **Correct 6.4 to add:** "Before a FAT sector is changed for the first time after a mount, both copies are read. Equal: go on. **Different or unreadable: that sector is never written by us.** New clusters are taken elsewhere; a chain to be freed there stays as lost clusters; a file that must grow through it gives error 6. A PC's disk check can then still repair it from the good copy." And: "With one FAT only (the boot code accepts it, V `boot.asm` CHKVBR), or with FAT32 mirroring off, the card is read-only." Correct 211: the exposures are the directory sector **and** each FAT sector written.
- **Cost (C):** one more read for each FAT sector for each mount. Making `FILES` changes the root directory's sector, where `ROMS` is listed: let `fpga-card.mjs` make it, so this happens once at most.
- **Test:** power cut with a torn copy 1, start again, SAVE: copy 2 of that sector is unchanged. Planted fault: the comparison left out.

### 4. Frame interrupts are lost in a visit if it is built "as for the DMA"
- **Where:** brief 54, 56, 161, 375-376; `ts_irq.v` 24, 32; `ts_machine.v` 248.
- **Wrong (V):** the DMA's pause counts only while `straddle` is 1, and `straddle` is cleared by the first opcode fetch of **any** instruction (`fetch_clr`). In a visit the storage program's own second instruction clears it. The request then runs out 256 ticks later, 32 T at 1x.
- **Case (C):** a program waits 40 ms for BUSY with looks. Two or three frame interrupts fall inside visits and are lost: FRAMES, the keyboard and music fall behind, and LeapNext's 180-frame limit stretches.
- **Interrupts off (56) is wrong too:** "ends as on the stock machine" is only true in the program's own time. With `DI: OUT ($27),A: IN A,($2F): EI` around a status look, the visit falls before the `EI`. The stock program never loses a frame there; ours does when the frame starts in the visit.
- **Correct 3.3 to:** "From the first tick of the replaced fetch to the last tick of the visit, `ts_irq` counts nothing (except the tick with `cnt` = 0, as today), **whatever `straddle` is and whether interrupts are on or off**. `fetch_clr` is masked in the visit."
- **The reference in 13.2 needs a rule as well.** The JS machine lengthens only a request that rises **inside** a stall (V, `machine.js` 64). One that is already up (the case "EI, then a visit") is not moved, so the JS side loses it and a **right** RTL would fail. `js-trace.mjs` also refuses a stall outside an `out` (V, 145). Write: "the harness keeps its own request time and moves an up request by the visit's ticks; `core/` is not changed; `js-trace.mjs` is changed only after W1 is committed." Forced visits must also fall inside short `DI ... EI` pieces.

## Serious

### 5. Folders and labels inside FILES; no guard on the sector written
- **Where:** brief 185-201. Directory entry attributes are not mentioned.
- **Case (C):** a PC makes the folder `FILES/BACKUP`. `ERASE "c:BACKUP"` finds an 8.3 name, deletes the entry and frees the cluster: everything in the folder is lost. OPEN_WRITE of that name does the same.
- **Case (C):** a broken chain gives cluster 0 or 1. The sector number is then below the data area: a write lands in the FAT or the root directory.
- **Correct:** "Entries with the folder or the volume-label attribute are never listed, opened, replaced or erased; OPEN and ERASE of such a name give error 3. A `FILES` that is a file: `c:` gives error 1." And: "All writes go through one routine that is told the kind (data, FAT, directory, FSInfo) and checks the sector against that kind's range; a cluster number under 2 or over the last one is error 6. FAT32's top 4 bits of an entry are kept."
- **Tests:** ERASE, OPEN_WRITE and OPEN_READ on a folder; a chain with 0, 1, a too-high number and a loop.

### 6. ABORT is not fully described, and can leave BUSY on or a handle that nobody can close
- **Where:** brief 101, 102, 151, 300.
- **What the lab does (V, lab 347-357):** (a) every handle with **any** queued fill or flush gets error 9, also a read-ahead the program has not reached; (b) a handle whose CLOSE or DISCARD was running is **open again** with error 9; (c) with nothing queued and no command, ABORT does nothing and leaves ERROR as it was; (d) an OPEN that was running leaves the handle closed.
- **Cases:** brief 102 drops OPEN at CLOSE. If ABORT then comes and OPEN stays 0, LeapNext's `FS_RESET` skips the handle (V, bank6 `bit 5,a: jr z,.nx`) and DISCARD gives error 10. If a read-ahead is dropped without an error, the handle later reaches count 256 with `fill` = 1, no EOF and no work: **BUSY for ever** (C).
- **"Simply drop the worker" (300) is wrong in two places (C):** a background free dropped by ABORT or DISCARD loses clusters each time; and after CMD17 the card owes a data block for up to 100 ms, which cannot be ended "first" within one step.
- **Correct:** copy (a) to (d) into section 4, and add the rule "count 256, `fill` = 1, no EOF and no error of its own must always mean that a job for this handle is queued". In section 10: "ABORT, NEW and DISCARD drop command jobs only; frees and the count go on (a card restart drops them, 6.5). The card layer has a state 'a block is still coming' that outlives the dropped worker; the next user of the card takes that block first." The bench checks the rule after **every** visit.

### 7. The masks must start at the replaced fetch, not at `vis`
- **Where:** brief 46, 78. "During a visit" reads as `vis` = 1, which begins only after the third byte.
- **Case (V for the timing, C for the result):** the doors act in the first tick of T1 of the fetch (`ts_machine.v` 193-195). If the replaced fetch is at `$0008`, `$146E`, `$3D00` or `$0D31`, the door acts at once: it switches the bank, or runs the start-up reset, though the instruction is not run yet. The same address is fetched again after the return, with the notes already used up. Whether that still works is luck.
- **Correct 78 to:** "From T1 of the replaced fetch until the return's last byte: no `fetch_go`, `read_go` or `read_take` to the doors, no door patch, no slow-door tag. The `hide` flag keeps its value. Contention is off from `vis` on." In 13.2 add **forced visits on every door address and in the slow-door ranges**; random fetches will rarely hit them. Planted fault: masks from `vis` only.

### 8. After HALT the prefix register can be wrong, so a visit can split an instruction
- **Where:** brief 44, 59; `ts_machine.v` 245-249.
- **Wrong (V):** in HALT the T80 keeps fetching the byte after the HALT, and `pfx` follows it. `ed`, `cb` and `xy` are cleared in HALT and at the acknowledge (228-230); `pfx` is not.
- **Case (C):** `HALT` followed by an `ED` or `CB` instruction; `pfx` flips between 0 and 1. It wakes with 1. The interrupt routine begins with `PUSH IX` (`DD E5`). The `DD` fetch sets `pfx` to 0, so the `E5` looks like a new instruction and is replaced. After the return it runs as `PUSH HL`: IX comes back wrong.
- **Correct 3.1 to add:** "S2 first clears `pfx` at the interrupt acknowledge and in HALT, as `ed`, `cb` and `xy` are." Run the DMA stall unit, because `fetch_clr` uses `pfx`. Scene: exactly the case above. Planted fault: the clear left out.

### 9. The frame tick and the event port: when the tick is judged, and events that overwrite each other
- **Where:** brief 81, 270.
- **Guess 1:** is "interrupts off" judged at line 232 or when the trap acts? A program that lives in `HALT` always gets the tick in HALT with interrupts on, but the trap acts in the interrupt routine with interrupts off. If it is dropped there, a queued write **never** gets a visit (C).
- **Guess 2:** `$D1` is "what caused the visit". If it is a code, a frame tick in the same instruction as the 256th byte overwrites "buffer used up".
- **Correct:** "The frame tick is a bit that stays set until its visit. It acts at the first instruction start where `IntE` = 1 or a command runs. A second tick changes nothing. No tick is asked for while a tape plays, unless a command runs." (In LeapNext it then acts at the `RETI` after `EI`.) "`$D1` holds one bit for each cause; a visit clears only the bits it read. The storage program also looks for a handle with count 256 and `fill` = 1 in every visit." Planted fault: tick and 256th byte together.

### 10. "Wait until the file command has ended" is not safe advice
- **Where:** brief 206, 218, 299.
- **Wrong (C):** freeing the old chain runs **after** CLOSE has ended and writes FAT sectors. A user who waits for the command and then switches off can hit exactly such a write. The order in 206 also contradicts itself: 5 (FSInfo, in CLOSE) cannot follow 4 (later).
- **Correct:** order "1 data, 2 FAT, 3 directory, 4 FSInfo (CLOSE only), 5 the old chain later; the count in FSInfo is then too low, never too high". The board's LED 4 (now the frame beat, V `ts_top.v` 217) shows "a command runs or `work` = 1" when the storage program is loaded. The demo and the note say: "wait until the light is off". A program that frees nothing for 2 s after CLOSE is not a fix.

### 11. Looking for a free cluster can take longer than LeapNext's 3 seconds, again and again
- **Where:** brief 143, 200. No rule for where the search starts.
- **Case (C on I):** a 32 GB card with 32K clusters has about 7,630 FAT sectors. Each takes about 1.7 ms to read and look through, so 3 s covers about 1,750 of them, the first 7 GB. No valid hint in FSInfo and more than that in use: the first SAVE times out. If the search begins at cluster 2 each time, every later SAVE does too.
- **Correct 6.3 to:** "The search starts at FSInfo's hint. Its position is kept until the card restarts; ABORT and DISCARD do not reset it. The background count notes the first free cluster it meets." Test: a big card, 60% full from the start, no valid FSInfo: the first try may time out, the second must work.
- **Also (C):** OPEN_APPEND walks the whole chain. 16 MB in 4K clusters is 32 FAT sectors: about 60 ms as a rule, 3.2 s at the longest. Table 5.3 says "the same" as OPEN_READ: correct it.

## Smaller

**12. The power-cut test would fail a right driver (brief 389).** Append, and writing on after a FLUSH, link new clusters before the directory's size changes. A cut between them leaves a chain longer than the file, and `fsck.fat` reports that (C; the message is from memory, I). ERASE of a long name over two sectors can leave a part of the name. Allow both messages, for these cases only.

**13. Register details a builder would guess (section 4).** Lab lines are V. Add:
- XOR counts only bytes a handle gave or took: **not the name's bytes**, nor refused ones (lab 208-216). It is 0 after OPEN, DIR and CLOSE. Else `$CC` is wrong after every OPEN_WRITE.
- An empty file: OPEN_READ must set EOF with count 256 (lab 114, 168). "Set with the refill" misses it, and BUSY would stay 1 for ever.
- "No error" in BUSY means the handle's **own** error, not the common flag.
- `$C4` reads back all 8 bits as written (lab 394, 406).
- The count of a closed handle stops at its top, so a name of over 256 bytes cannot wrap into a good one. Any accepted command sets it to 0 (lab 366); ABORT does not.
- The handle state is in LUT RAM, which has no reset. "All handles read closed" needs a sweep, or four valid flops, as `ts_mapper` has `clr_on`.
- `$C8-$CB` and `$CC` are in block RAM or LUT RAM too: the first read after a reset gives old bytes. Clear them in the same sweep.

**14. Sorting names (brief 125, 194).** Moving 24-byte entries for 512 names costs about 33 million T, 2.3 s at 4x (C). Sort a table of 2-byte numbers: 0.2 s. "50-300 ms more" (152) holds only then. A full folder is also at least 32 sectors: 3.2 s at the longest for the first command.

**15. Two differences from the lab are not listed (320).** (a) A used-up DIR with more names shows BUSY in the lab while **another** handle's write is queued (lab 119-120); ours does not. Ours is better; the comparison tests must allow it. (b) CLOSE, then `DI: HALT` without waiting: the lab ends the CLOSE by its frame tick (lab 381), ours never does, so the file is not saved. Add ST10 and ST11.

**16. FLUSH at 2.5 s leaves out the reads (146, 154).** The FAT and directory sectors must be read first: about 0.3 s, so 2.8 s of LeapNext's 2.99 s (C). It holds, with little room. LeapNext sends INFO first, so its own FLUSH is about 1.8 s. Four queued sectors is right; do not raise it.

**17. 14 MHz is not needed at 4x (295).** At 7.056 MHz a byte takes 32 machine ticks; INIR and OTIR take 21 T = 42 ticks at 4x. With auto-read a sector fits in the same single step (C). Only 8x (21 ticks) needs 14 MHz. So S3 passes at 7 MHz; 14 MHz is for W3, and a failure there does not stop S3 to S8.

**18. No check of what the card received.** In SPI mode the card does not check the data CRC unless CMD59 turns it on (I, to be read in S1). Then "write refused (CRC)" in 13.3 cannot happen, and a bad byte in a FAT sector goes unseen. Add: "every FAT and directory sector is read back and compared after the write" (0.85 ms each), or a CRC16 in the SPI master with CMD59.

**19. How S2 and S3 load and switch on the program (247, 354).** `$C7` is open in BOOT only (V). Nothing says what sets `$04` bit 7 after a serial load. Say: "a complete t = 4 image whose length and sum the PC tool has checked in the report, then bit 2 of the start frame's map byte" (today it must be 0, V `ts_romctl.v` case 89). The release build has no serial loader (`LOADER_SERIAL` 0, V), so S3's board run is a debug build. Fix the header of `STORAGE.BIN` (which bytes are mark, version, length, sum) and every bit of `$D1`, `$D3` and `$D7` in one include file in S0.

**20. The time-out (81, 137).** The rule "ask again first" is right. The 8-bit frame count wraps after 4.3 s, and after a long gap one look may be too short for a slow card. Simpler: count **frames in which a visit asked the card** and give up at 40. Then no gap and no wrap matters.

**21. Planted faults still missing,** besides those named above: `straddle` used in a visit; error 9 left off a read-ahead at ABORT; OPEN 0 after an aborted CLOSE; data sent after a bad R1; name bytes counted in XOR; empty file without EOF; a write outside its kind's range; a folder erased; the search restarted at cluster 2.

## The questions asked

| Question | Answer |
|---|---|
| Does `fill` give the lab's BUSY in every state? | Yes for a running CLOSE or DISCARD ("a command runs"), for a handle that is not chosen, for a failed handle and for a used-up DIR. **Only with corrections** after ABORT (6) and for an empty file (13). One harmless difference (15a) |
| Can a loop wait for ever? | Yes, in three ways as written: ABORT without an error (6), an overwritten event or a dropped tick (9), an empty file (13). None after the corrections |
| A write queued, interrupts off, never a look? | No hang. The data waits; a file is only promised after FLUSH or CLOSE, and a running command still gets its visits. Exception: CLOSE, then `DI: HALT` (15b) |
| INFO (6.3) | Right. At most 4 queued sectors, or at most 60 frames of counting, never both |
| Is it buildable by one Sonnet builder? | Yes, once 4, 6, 9, 13 and 19 are written in. The unknowns come first, and S2, S3 and S4 do not depend on S1's figures, so they can go on if no card may be written yet |

## Paths and blocks to watch (the release build judges)
- `pat_hit`, `fq_on` and the patch multiplexer (`ts_machine.v` 145-168): the visit's select from a register set before T1; `ret` adds 16 bits to a multiplexer in front of the T80's data.
- `ts_speed`: `vis` into `e` is a path to the T80's clock enable. Use the registered `vis` only.
- `fetch_go` with the trap term, in front of the doors' 35 compares.
- `ts_mem`'s `ext_addr` and `addr_m` (F-165), and later W2's tag compare behind it.
- The `$2F` read multiplexer in `ts_gw`, and the block RAM's address: index, handle count or visit pointer.

## Checked and found right
- The replaced fetch, `JP`, and return through `JP 0` against the T80: PC, one R step for each fetch, no stack use; `IntE` exists in `T80.vhd` and not in `T80s` (V).
- Interrupt sampling at an instruction's end: "one instruction first" keeps EI's delay and cannot starve interrupts (C). IM 2 and the acknowledge are not trapped (`Cyc1` = 00) (V).
- OTIR and INIR repeats, `DD CB`, `DD ED` and prefix chains: `pfx` is right outside HALT (V, C).
- DMA: the hold and `mv_hold` end before the next fetch, so no visit meets a running piece; the storage program starts none (C).
- `rd_wait`, a deferred write, and 1x to 4x to 1x: the visit is ordinary traffic above 1x; the return rounds up to the 8-tick grid as the slow door does (V, C). W2's tags are SDRAM addresses, so the two maps cannot mix, and writes at 1x update a line (C).
- A visit from line 232 ends by line 248, at the 1.5 ms limit by line 256: never over the frame's start (C).
- "No 2068 program can write there": `$32`, slots, DMA limits, bank-2 writes (V). 244 banks end at page 251 (C).
- 1,792 free bytes = 4 x 256 + 256 + 512 (C). 65,536 looks = 13.9 s at 4x, 7.0 s at 8x (C). 6% load (C). INFO 1.5 s (C). 5.5's 16K save at 4x: about 145 ms before FAT work (C).
- `$CD` with no `m:`, `$C0` = 0 with `$C1` = ERROR, OPEN dropping at CLOSE, DISCARD on a failed handle (V).

## Not checked
Nothing by simulation or build. W1's code as such. The SD specification and `fsck.fat`'s source were not opened. The cell figures in section 9. Section 11 (network) beyond the byte count. LeapNext beyond `bank6-storage.asm` and its interrupt routine. What real cards do in a torn write (U).

## For the owner
Nothing for the owner.
