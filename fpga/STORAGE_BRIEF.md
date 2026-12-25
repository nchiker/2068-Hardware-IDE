# Storage c: from the board's SD slot, run by our own Z80 program (F-182): build brief (Opus, 2026-12-22)

**Where `STORAGE_REDESIGN.md` (2026-12-24, F-216, F-217) says otherwise, it wins:** sections 3.5, 5.1, 5.3, 6.3, 6.4, 10, 13.2 and 13.5 below are changed by it (no frame visit, no write queue, no background work, one writer for now).

**Nothing here is built. Not tried on a Pi 400.** This brief is for one Sonnet builder. LeapNext has checked it and answered section 14 (2026-12-22; two faults it found are corrected here: BUSY in section 4, INFO in 6.3). A fresh Opus has reviewed it (`fpga/STORAGE_BRIEF_REVIEW.md`, 2026-12-22: build after corrections, 21 findings); **its corrections are in this text**, marked (R1) to (R21).

Settled, not reopened (F-181 to F-185): the board's own slot, the machine's own Z80, no storage chip, one helper board for keyboard and Wi-Fi, registers `$C0-$CF` as in `docs/STORAGE.md`. **This work found no reason why the settled way cannot work.**

Marks: **V** read in a source or measured; **C** worked out from V; **I** estimate or our choice; **U** unknown. The RTL was read in the working checkout on 2026-12-22 while W1 was being built, so its line numbers may move. "SD" = SD Physical Layer Simplified Specification 6.00. "NN" = `~/fpga-src/NextNano` (GPL-3: method read, no code copied). Times "at 4x" use 14,112,000 T-states a second.

**What is measured with a real card (V, 2026-12-22, build 5E3B3470, 1x, `fpga/figures/f7-rom-sets.md` 38):** the owner's own microSD card, FAT32, is read by our boot program through `ts_spi`. The menu showed `CARD FAT32, 2 SETS`; Leap V2 started from the card with 24,576 bytes, SUM FD9D, ERR 00, equal to its two files, and its screen equals the simulator's. **One card only, reads only. Nothing has ever been written to a card from the board: write times and write behaviour are U.** Part S1 measures them, before the driver is written.

## 1. The design in short

1. A program touches a storage register. Easy things (status, counts, data bytes, choosing a handle) are answered by hardware at once.
2. For the rest, hardware puts a jump in place of the **next instruction**. The Z80 lands in a hidden 64K memory map with our program in it. We call this a **visit**.
3. The storage program does **one small step** (at most about 1 ms), puts everything back and returns. The running program carries on where it was.
4. If work is left, BUSY stays 1. Each look at BUSY gives the storage program another step. If nobody looks, it gets one step a frame.
5. **Waiting for the card is never a stop.** The step sees "card busy" and returns.
6. So frames are counted, BREAK works and music plays while a slow card writes. Only BUSY lasts longer.

| | |
|---|---|
| Longest stop a program can see | **about 1.0 ms by design (I), pass line 1.5 ms**, the same at 1x and 4x |
| Longest BUSY for one command | tens of ms on a normal card (I); about 2.5 s if every write takes the longest the SD specification allows (C) |
| New block RAM | 0 (I: shares a block that is 7/8 empty) |
| New cells | 330-470 (I) |
| New outside parts | none |

## 2. How NextNano does it, and what we do differently

| Topic | NextNano | Ours |
|---|---|---|
| Who runs the card | the Z80, through an SPI port pair `$E7` (select) and `$EB` (data) (V, `zxnext.vhd` 3592-3612, 3646) | the same |
| SPI speed | its SPI clock enable is `cpu_cen` (V, 3595), so SCK is half the CPU clock: 14 MHz with the CPU at 28 MHz (C) | 14.112 MHz while visiting |
| Hidden memory | a hidden ROM (read-only) and RAM banks laid over `$0000-$3FFF` from external RAM (V, `divmmc.vhd` 94-101; `zxnext.vhd` 3326-3338) | the whole 64K map is swapped, so no address of the running program matters |
| Entry | "automap": an instruction fetch at a fixed ROM address switches it in (V, `divmmc.vhd`) | the next instruction after a register access, at any address |
| Not using the program's stack | "stackless NMI": the return address goes to hardware registers (V, `zxnext.vhd` 2272-2315) | the same idea, with a jump in place of an NMI |
| FAT code | in NextZXOS on the card, not in its source tree (V, `README.md` 36-56) | our own |
| While the card works | the Z80 runs the card code, so the caller waits (C). How NextZXOS waits inside is U | split into steps |

## 3. Entry and exit

### 3.1 The trap
- A trap is asked for by an event in section 4, or by the frame tick (3.5). It is a register, `trap`.
- It acts at the next **true opcode fetch that starts an instruction**: `Cyc1` = 11 in T1 (not an interrupt acknowledge: V, T80 patch 0003), `pfx == 0` (no prefix pending: that register exists, V `ts_machine.v` 245) and HALT not active. **S2 first clears `pfx` at the interrupt acknowledge and in HALT**, as `ed`, `cb` and `xy` are cleared today: in HALT it follows the byte after the HALT and can be wrong afterwards, so a visit could split the interrupt routine's first instruction (R8). `fetch_clr` uses `pfx`, so the DMA stall unit is run again.
- In that instruction the Z80 is given `C3`, low, high of the storage program's entry address in place of the memory bytes. The doors already do this with `pat_hit` (V, `ts_machine.v` 145). Ours is chosen by a small state register, not by an address compare. **This is the existing door mechanism with one more source.**
- The address of the replaced fetch is kept in hardware (`ret`, 16 flops). The swap to the hidden map (`vis`) happens after the third byte. **Nothing is written to the program's memory or stack.**

### 3.2 The return
The storage program restores all registers, writes the EXIT port (`OUT (n),A` changes no register or flag) and runs `JP 0`. Hardware replaces the two address bytes with `ret` and drops `vis` after the second. The next fetch is the program's own.

### 3.3 What happens in each case
| Case | What happens |
|---|---|
| Interrupts on | The interrupt line to the Z80 is masked from the replaced fetch until **one instruction of the program has started** after the return. A request that rises or stands in a visit does not run out: **from the first tick of the replaced fetch to the last tick of the visit `ts_irq` counts nothing (except the tick with `cnt` = 0, as today), whatever `straddle` is, and `fetch_clr` is masked.** Not simply "as for the DMA": that pause ends at the storage program's own second instruction (R4). The request is taken after that one instruction. **No frame is lost while a visit is shorter than a frame** (C) |
| Interrupt accepted just before the trap acts | The Z80 first acknowledges it and pushes to the program's own stack in the program's own map. The replaced fetch is then the first one of the interrupt routine (`$0038`, or the IM 2 address). The return goes there (C) |
| Interrupts off | The storage program never runs DI, EI or IM, so both flags and the mode are untouched. **The request's time stands still in the visit here too**, then runs on: a program that looks at BUSY inside a short `DI ... EI` loses no frame (R4) |
| After `EI` | The "one instruction" rule keeps EI's delay |
| Middle of OTIR or INIR | Each repeat is a new fetch of `ED` at the same address. The visit falls between two bytes; the return repeats it. BC, HL and the flags are restored |
| HALT | A replaced opcode is ignored in HALT, so the trap waits until the interrupt wakes the Z80, and then acts at the routine's first fetch. After `DI: HALT` nothing more happens until a reset: queued writes stay undone, and a CLOSE not waited for is never finished (ST11) |
| NMI | Not connected on this board (V, `.NMI_n(1'b1)`, `ts_machine.v` 279). If it ever is: mask it with `vis` |
| Reset (the board's reset button, developer frame) during a visit | The Z80 resets, `vis` and `trap` go to 0, all handles read closed, the card is deselected (V, `ts_spi.v` 21), `cold` is set. The next visit rebuilds its tables and starts the card again |
| NEW (start-up door) | The same for the registers, but only `fresh` is set: the tables in hidden RAM are whole at every step's end, so the card is only checked |

### 3.4 What is saved
| State | How |
|---|---|
| SP | in hidden RAM |
| AF BC DE HL IX IY, the other set | on the storage program's own stack in hidden RAM |
| R | exact: the program subtracts its own fixed count of fetches, bit 7 kept apart. Every path from entry to exit has a different count, so R is saved first and put back last |
| PC | `ret` |
| I, IM, IFF1, IFF2 | never touched |
| `$F4`, `$FF`, slots, protect, command bank `$32`, its store and index, SCLD 2, DMA, AY, border | never touched. The hidden map is laid over them, not written into them |
| Chosen register `$27` | never touched: the storage program uses its own ports (section 9), never `$27/$2F` |
| Speed `$08`, `$09` | the registers do not change. A visit runs at the **board's top speed** whatever they say, so a stop is as short at 1x as at 4x. The return to 1x uses the existing alignment (V, `ts_speed.v` 68) |

**Not restored:** the Z80's hidden WZ register, and the Q state. They show only in two undocumented flag bits of `BIT n,(HL)`, or of `SCF`/`CCF` right after the visit. EI's one-instruction delay is kept by the hardware, not by the Z80's own bit (a visit right after `EI` spends that bit). Known difference ST6.

**These must be switched off** (each is a planted fault). **From T1 of the replaced fetch until the return's last byte, not only while `vis` is 1** (R7): the doors' events (`fetch_go`, `read_go`, `read_take`), **the doors' own patch**, the slow door's tag; `hide` keeps its value. Otherwise a replaced fetch at `$0008` or `$0D31` works the door though the instruction has not run. From `vis` on: contention on memory and ports, the tape's 1x.

### 3.5 The frame tick
While the storage program has set `work`, hardware asks for one visit a frame, at the start of line 232 (just below the picture). None while a tape plays (it would lose edges). **None while the program has interrupts off, unless a command is running:** sound made by counting instructions (LeapNext's `CBEEP`) then has no clicks from queued writes or from freeing clusters. T80 has the flag as an output, `IntE` (V, `fpga/vendor/t80/T80.vhd` 132, 1307); `T80s` does not pass it on, so this needs one small patch beside those we have. Work left over waits for the next look, command or `EI`.

**The tick is a bit that stays set until its visit (R9).** It acts at the first instruction start where `IntE` = 1 or a command runs, so a program that lives in HALT gets it when its interrupt routine has turned interrupts on again. A second tick changes nothing. No tick is asked for while a tape plays, unless a command runs.

**Time-outs count frames in which a visit asked the card** and found it busy, not frames that went by: long gaps between visits then do not matter (R20). With `work` = 0 there is **no visit at all**: a program that does not use storage runs tick for tick as today. Stock ROM sets have no pair `$27/$2F` (`gw_on` = 0, V `ts_romctl.v` 42), so they cannot cause a visit.

## 4. Which registers are hardware, and BUSY

| Reg | Read | Write |
|---|---|---|
| `$C0` | hardware: 1 when the storage program is loaded, else 0 | nothing |
| `$C1` | hardware. **If it shows BUSY, a visit follows** ("a look") | nothing |
| `$C2` | hardware: last command | **visit**. While a command runs it is ignored, except ABORT |
| `$C3` | hardware: error code | nothing |
| `$C4` | hardware | hardware; a visit only when some handle has an error of its own (then `$C3` must change) |
| `$C5-$C6` | hardware: 256 - count if the handle is open, else 0 | nothing |
| `$C7` | hardware from the handle's 256-byte buffer. **The 256th count causes a visit** (refill or empty) | the same; on a closed handle the name goes into the buffer, no visit |
| `$C7`, not allowed (no data, wrong direction, handle over 3, failed handle) | gives 0, then a **visit** that sets the error | byte kept for the visit, which sets the error |
| `$C8-$CB` | hardware: result | hardware: argument |
| `$CC` | hardware: XOR | hardware: clear |
| `$CD` | hardware | **visit** (the status bits for card and read-only follow the volume) |

- A refill of fewer than 256 bytes is loaded at the buffer's end, so the count always starts at 256 - size and "256" always means "used up".
- **BUSY** = a command runs, or the chosen open handle has **`fill` = 1**, no error, count 256, and no EOF. The bits come from flops, so a program sees BUSY on the first read after its command, before and after the visit.
- **`fill`** = "when this buffer is used up, the storage program will refill or empty it". The storage program sets it when a handle is opened for reading or writing. **It is 0 for DIR**, whose one piece is never refilled: with more names to come and all 256 bytes read, the lab shows neither BUSY nor EOF (V, `core/storage-part.js` 119: nothing is queued). Without `fill`, FILES would hang on a folder with more than 16 files (found by LeapNext). ABORT of a pending refill or write sets the handle's error, which ends BUSY as in the lab (V, 351).
- **OPEN** drops as soon as CLOSE or DISCARD is accepted, not when it ends (V, 374). LeapNext's BREAK during CLOSE relies on it.
- **DISCARD works on a failed handle** and leaves it closed. CLOSE of one closes it and reports the error (V, `core/storage-part.js`, `close` and `discard`).
- **No storage program loaded** (`$04` bit 7 = 0): `$C0` reads 0, `$C1` reads ERROR alone (`$02`), `$C3` reads 1, commands do nothing, and there is never a visit. A program that does not test `$C0` first then gets "no media", not a false success.
- **`m:` absent** (until S9): OPEN, ERASE, DIR and INFO with `$CD` = 1 give error 1 (V, 100-102). They must never fall back to `c:`.
- **The rule behind BUSY (R6):** count 256, `fill` = 1, no EOF and no error of its own must always mean that a job for this handle is queued. The bench checks it after **every** visit.
- **ABORT, exactly as the lab (V, 347-357) (R6):** every handle with **any** queued refill or write gets error 9 of its own, also a read-ahead the program has not reached; a handle whose CLOSE or DISCARD was running is **open again** with error 9 (OPEN reads 1); an OPEN that was running leaves the handle closed; with nothing queued and no command, ABORT changes nothing, not even ERROR.
- "No error" in BUSY means the handle's **own** error, not the common flag.
- **EOF** = "last piece" flag of the chosen handle, set with the refill. **An empty file:** OPEN_READ sets EOF with count 256, else BUSY would stay for ever (R13).
- **XOR** counts only bytes a handle gave or took: not a name's bytes, not refused ones. It is 0 after OPEN, DIR and CLOSE (R13).
- `$C4` reads back all 8 bits as written. The count of a **closed** handle stops at its top, so a name of more than 256 bytes is refused and does not wrap; any accepted command sets it to 0, ABORT does not (R13).
- **Reset:** the handle state, `$C8-$CB` and `$CC` are in RAM that has no reset. A sweep after a reset clears them, as `ts_mapper`'s `clr_on` does (R13).
- **One buffer a handle in hardware, not two.** The second piece waits in hidden RAM (a card sector holds two pieces). If it is there, the visit loads it at once: AVAIL is 256 again on the instruction after the 256th byte. If not, BUSY shows.
- **The first access after a reset or NEW** causes a visit (`cold` or `fresh`). It does not start the card: only a command that needs the card does. ABORT and CLOSE at a ROM's cold start stay quick.
- In every visit the storage program also looks for a handle with count 256 and `fill` = 1, so no event can be missed when two fall together (R9).
- MEDIA reads 1 from the start-up until a command finds no card. It is then the last known state: the slot has no "card in" signal that we use.

## 5. How long the machine stops

### 5.1 Rule
**One visit does one step. A step is at most 1 ms at the visit's speed: 28,224 T-states at 8x** (C; the table below is in T-states and was worked out for 4x). A read or write of `$C1` while a transfer runs holds the CPU (`ts_spi`), so no SPI byte is lost or read early at any speed. The pass line is **1.5 ms** (42,336 machine ticks) on a 4x or 8x build, measured in the bench and on the board.

| Step | T-states (C from instruction counts, I for the rest) | At 4x |
|---|---|---|
| Entry, save, choose, restore, return | 600 | 0.04 ms |
| 256 bytes between a buffer and hidden RAM (INIR/OTIR, 21 T) | 5,400 | 0.38 ms |
| Read or write one sector (10,752 T of data + command) | 12,000 | 0.85 ms |
| Look at the card while it is busy | 3,000-4,000 | 0.21-0.28 ms |
| Look through one directory sector | 5,000 | 0.35 ms |
| Look through one FAT sector | 5,100-7,700 | 0.36-0.55 ms |

A visit does the event's own work and then **at most one step**, and together they obey the rule: a 256-byte copy and a sector move never share a visit. Sorting works on a table of 2-byte entry numbers, not on the 24-byte entries (0.2 s instead of 2.3 s for 512 names at 4x, C), in pieces that obey the rule (R14).

### 5.2 The card's own times
| | Longest | Mark |
|---|---|---|
| Write busy, SDHC | 250 ms | V, SD 4.6.2.2 |
| Write busy, SDXC | 500 ms | V, same |
| What a host should wait | more than 500 ms | V, same |
| Read, until the data comes | 100 ms | V, SD 4.6.2.1 |
| Start-up (ACMD41) | 1 s | V, SD section 4.2.3 |
| A usual single-sector write | 1-5 ms | I. **U for every card until part S1 measures it** |

These are waits with BUSY = 1, not stops. The storage program gives up after 40 frames (0.66 s) on a write and 10 frames on a read: error 6, MEDIA 0.

### 5.3 Each command
| Command | Longest single stop | BUSY, usual card (I) | BUSY if every card access takes the longest allowed (C) |
|---|---|---|---|
| OPEN_READ | 1 step | 2-10 ms | about 0.5 s + 0.1 s for each directory sector not yet read |
| OPEN_WRITE | 1 step | 1-10 ms | the same |
| OPEN_APPEND | 1 step | 1-10 ms; about 60 ms for 16 MB in 4K clusters | the same, and 0.1 s for each FAT sector of the file: 3.2 s for 16 MB in 4K clusters (R11) |
| 256 bytes read | 1 step | 0 or 1-2 ms | 0.1 s (0.2 s with a FAT sector) |
| 256 bytes written | 1 step | 0 while the queue has room | 0.25 s for one place, 0.75 s with a FAT sector |
| FLUSH | 1 step | 10-40 ms | 2.5 s (4 queued + 1 last + 4 FAT + 1 directory writes) |
| CLOSE after FLUSH | 1 step | 1-5 ms | 0.25 s |
| ERASE | 1 step | 2-10 ms | 0.5 s |
| INFO | 1 step | 0 after the queue; once after a mount, up to 60 frames (6.3) | 1.5 s (4 queued + 2 FAT writes) |
| DIR | 1 step | 1 ms after the first scan | 0.1 s for each directory sector, once |
| ABORT, DISCARD | 1 step | under 1 ms | under 1 ms (clusters are freed later) |
| First command after a card change | 1 step | 50-300 ms more | about 1.5 s more |

- **FLUSH at 2.5 s, about 2.8 s with the reads before it, is under LeapNext's 180 frames (3.0 s), with little room** (R16). LeapNext sends INFO first, which takes the queue's share. That is why **at most 4 sectors in all** wait in the write queue. If a FLUSH would touch more than two FAT sectors (each written twice), the earlier ones are written while the file is being written, not left for the FLUSH.
- SDXC cards may take 500 ms: then the worst FLUSH is 5 s and LeapNext gives up with ABORT and DISCARD. The file is then the old one or the new one, whole: the new one if the directory sector was already written. The 180 frames stay (LeapNext, question 10); S1's measured times come first.
- S1's measured times replace the "usual card" column before S4 is built.

### 5.4 What the machine sees
| | |
|---|---|
| Frame count | right. An interrupt can come up to one visit late, never twice, never lost |
| BREAK | seen: the frame interrupt reads the keyboard between visits |
| Music from the interrupt | plays on, up to 1 ms late in a frame that has a visit. AY tones do not stop |
| Beeper sound made by counting instructions | clicks only if it leaves interrupts on, or a command is still running (3.5) |
| Picture | never touched: the display reads its own memory |
| Pictures timed by the CPU line by line | can jump while work is pending; not otherwise |
| 180-frame deadlines | move in real time, as in the lab |
| Load on a program that does not look | one visit a frame: at most 6% (C) |
| **FS_WAITQ's 65,536 looks** | **do not run out.** A look that finds the card busy stays at least 3,000 T: 65,536 of them are 13.9 s at 4x and at least 7 s at 8x (C), against our own limit of 0.66 s for one card write and about 2.5 s for one command (5 s on the slowest SDXC). The same holds for the `*` commands' `stcmdq` (V, `bank-f3.asm` 214). The minimum of 3,000 T is a rule for the builder, with a test |

### 5.5 Expected speed (C on I)
16K written by OTIR, if a write takes 2 ms: about 10 frames at 4x, 14 at 1x. 16K read: about 6 frames at 4x, 10 at 1x. The lab's times are invented, so they are not the target.

## 6. The FAT driver

### 6.1 Choice: our own
| Candidate | Licence | Decision |
|---|---|---|
| **Our own, in Z80 assembly**, growing from `fpga/boot/boot.asm` (start-up 192, sector read 300, mount 454, chains 636-665, directories 908: V). **That reading code has now read a real card (V)** | MIT, ours | **yes.** Every loop must be able to stop after a step, and no library here is built that way |
| FatFs (ChaN), C | its own licence, described as close to BSD 1-clause; it would fit this MIT repository with its notice kept (from a search; **the licence file itself was not read**) | second choice. Needs a C compiler for the Z80, waits inside its disk calls, code size U |
| UnoDOS 3 | listed as GPL-3 (from a search) | no: GPL |
| NextZXOS, esxDOS | not ours to ship (I) | no |

### 6.2 On the card
- **`c:` is the folder `FILES` in the card's root: ordinary files, read and written by any PC.** This is what the Pi does with its folder (V, `docs/STORAGE.md` "On the Pi"). The browser keeps one key per file in its own store. If `FILES` is missing, the first write makes it.
- No other folder can be reached: names hold no `/` or `\`, and only this folder is searched. `ROMS` is safe from 2068 programs.
- FAT32 and FAT16, partition 1 or no partition table, 512-byte sectors: the boot program's rules. exFAT is refused (error 1): reformat as FAT32.

### 6.3 What it does
| Topic | Rule |
|---|---|
| Folders and labels | an entry with the folder or volume-label attribute is **never listed, opened, replaced or erased**; OPEN and ERASE of such a name give error 3. If `FILES` itself is a file, `c:` gives error 1 (R5) |
| **Guard on every write** | all writes go through **one routine that is told the kind** (data, FAT, directory, FSInfo) and checks the sector against that kind's range. A cluster number under 2 or over the last one is error 6. The top 4 bits of a FAT32 entry are kept (R5) |
| Free cluster | the search starts at FSInfo's hint. Its place is kept until the card restarts; ABORT and DISCARD do not reset it. The background count notes the first free cluster it meets (R11) |
| Names | **8.3 only**, as the registers allow. A PC file with a long name whose short form has `~` is not listed, nor is any name with a character other than A-Z 0-9 _ -, as in the lab (V, `storage-part.js` 54, 477). `readme.txt` from a PC shows as `README.TXT` |
| Long-name entries | never written. Kept when a file is replaced (the short name does not change), removed on ERASE |
| Table of names | read once into hidden RAM and sorted: 512 names, 24 bytes each. DIR and OPEN use it. A file beyond 512 can still be opened by name |
| Create, replace | data goes to **new** clusters. The directory entry changes only at FLUSH or CLOSE. This matches the Pi, where a PUT happens only then |
| Append | the last sector is filled up in place, then new clusters |
| Rename | no command asks for it. Not built |
| Erase | entry first, clusters after (6.4) |
| Folder full | one more cluster, cleared before it is linked |
| Free space | counted in clusters in RAM. Start: the card's FSInfo sector. If that is not valid, or on FAT16 (which has none), a count in steps, **in the background from the mount on**. **LeapNext uses INFO as its barrier** before CLOSE and OPEN, so INFO must not wait for the count on top of the queue: an INFO that finds queued writes answers when they are done, with what has been counted so far (never too much). Only an INFO that finds the queue empty may wait for the count, **once after a mount and at most 60 frames**. Queue and count together never add up. "Disk full" is decided by the search for a free cluster, not by this number. Shown at most `$FFFFFE00` |
| Biggest file | 16 MB, then error 4, as in the other forms |
| Date | fixed: this machine has no clock |
| Read-only | the card's own protect bits set the status bit; a file marked read-only gives error 5 |

### 6.4 Order of writes, and a power cut
Order at FLUSH or CLOSE: **1** data, **2** the new chain in FAT copy 1, then copy 2, **3** one directory sector (first cluster and size), **4** FSInfo (CLOSE only), **5** the old chain freed later. The count in FSInfo is then too low, never too high (R10).

**Before a FAT sector is changed for the first time after a mount, both copies are read (R3).** Equal: go on. **Different or unreadable: we never write that sector.** New clusters are taken elsewhere; a chain to be freed there stays as lost clusters; a file that must grow through it gives error 6. A PC's disk check can then still repair it from the good copy. With only one FAT, or with FAT32 mirroring off, the card is read-only.

**Every FAT and directory sector is read back and compared after it is written** (0.85 ms each): in SPI mode the card may not check what it receives (R18).

| Cut during | What is left |
|---|---|
| 1 or 2 | the old file, whole. Some clusters marked used by nobody |
| 3 | either file, whole, **if the card keeps its old sector or takes the new one**. The search found no promise of that from card makers. If the sector is torn, up to 16 names in it can be lost. One sector, once for each CLOSE or FLUSH |
| 4 or 5 | the new file, whole. Some lost clusters, or a free count that is too low |
| **A FAT sector (2 or 5)** | it holds the chains of 128 files' clusters or more, **`ROMS` too**. If copy 1 is torn, copy 2 is good, and the rule above keeps it so |
| Append | the old bytes in the file's last sector (up to 511) are written again, so a torn write can hurt them |

- "Lost clusters" cost space only. A PC's disk check returns them.
- A FAT sector also holds other files' chains; a torn FAT copy 1 is repaired from copy 2 by a PC's disk check, not by us (C). **The two exposures are the directory sector and each FAT sector written.** `FILES` is made by `fpga-card.mjs`, so that the root directory, where `ROMS` is listed, is not written by the machine as a rule.
- **The reset button is not a power cut:** the card keeps its power, **and it keeps waiting for the rest of a sector not fully sent** (measured on the board in S1, 2026-12-24: it is not dropped). Whatever the next start sends is taken as sector data. So: **CRC is switched on (CMD59) before anything is written**, every block goes with its CRC16 (`ts_spi`), and the first write after a start-up is first sent with a wrong CRC, which the card must refuse; a card that does not is not written to. A start-up whose CMD0 gets no answer ends the block (a byte, then 530 x `$FF`, until 8 x `$FF` come back) and tries again, then once more with `$FE` first; the block is refused for its CRC and the old sector stays. (The S2 review put the flush before the first CMD0; that costs 17 ms at every start and breaks F7's 1,000,000 T to the hand-over, and with CRC on the order does not matter.) The boot program switches CRC off again after its start-up: its reads send none. On the card models only: **not yet tried on a card**.
- **LED 4** (today the frame beat, V `ts_top.v` 217) shows "a command runs or work is left" when the storage program is loaded. The demo and the note say: **wait until the light is off before switching off or taking the card out.** "The command has ended" is not enough: the old chain is freed after it (R10).

### 6.5 Card taken out or changed
- Each command that needs the card first asks its status. A card that lost power does not answer as ready (I, tested in S1). Then: start the card again and read everything again.
- **After ANY restart of the card (time-out, bad answer, card out, reset, `cold`), also when it is the same card, everything known about it is dropped before the first write (R1):** waiting frees, queued writes, every cached sector, the place of the free search, the free count, the name table. The same card may have been changed on a PC meanwhile, and a free that went on would mark the PC's new files as free space. Chains not yet freed stay as lost clusters.
- **A data block is sent only after the answer `$00` to the write command.** Any other answer means restart (R1).
- **Every open handle fails (error 6), also one open for reading:** its chain may have changed.
- During a step: a time-out gives error 6 to that handle.
- Taken out while writing: as a power cut.

## 7. Memory

| What | Where | Size |
|---|---|---|
| Storage program | SDRAM bank 2, pages 252-255 (bytes `$1F8000-$1FFFFF`), seen at `$0000-$7FFF` | room 32K; needs 8-11K (I) |
| Its work area: stacks, name table 12K, sector buffers 5K, FAT sectors, queue | SDRAM bank 3, pages `$FC-$FE`, seen at `$8000-$DFFF` | 24K |
| Window | `$E000-$FFFF`: bank 3 page `$FF`, or a bank 0 page (for `m:`) | 8K |
| `m:` (part S9) | SDRAM bank 0, `$100000-$1FFFFF`, not used by anything today (C from the port's address rules, `ts_sdram_port.v` 99-100) | 1 MB |
| Four 256-byte buffers and the register page | the free 1,792 bytes of the command store's block RAM (V: 256 bytes used, `ts_gw.v` 130-131) | 0 new blocks (I) |

**Command banks are limited to 244** (248 now, V `boot.asm` 1197-1218) so that they never reach page 252. LeapNext has 7, Classic+\* 5 (V, file sizes). `ov_open`, the boot program, the serial start and `fpga-card.mjs` change together. (Since 2026-12-25 the limit is 228: F-223.)

**No 2068 program can write there:**
| Way in | Why not |
|---|---|
| CPU writes to bank 2 | no such path: a write is sent only for RAM and added memory (V, `ts_mem.v` 56), and bank 2 is written only by the boot ports and the serial loader outside RUN (F-62) |
| Memory slots | show bank 3 pages `$00-$DF` and `$E0` only (and video banks); every other number is "no memory" (V, `ts_mapper.v` 49-59) |
| DMA | added memory ends at `$1C0000`, the 2068's RAM at 64K (V, `ts_dma.v` 54-60) |
| Engine, tape | bank 1 only (V, `ts_sdram_port.v`) |
| `$32` | reading page 252 up would need bank 244 up: refused |

**Loading.** The boot program copies `ROMS/STORAGE.BIN` from the card before the chosen set, checks its size, sum and first 8 bytes (mark and version), and sets `$C7` bit 4 (**bits 2 and 3 are RS's**). Missing or wrong: `$04` bit 7 and `$C0` read 0 and everything else works. The boot program has 438 bytes free (C: 5,706 of 6,144 used, V); this needs 120-180 (I), so **it does not wait for RS's bigger boot ROM**. Debug builds can also load it over serial: frame 87 with t = 4 (t = 0 is RS's). **What switches it on after a serial load (R19):** the PC tool checks length and sum in the report, then sets bit 2 of the start frame's map byte (today it must be 0). The release build has no serial loader, so S3's board run is a debug build. The parser takes t = 1 to 3 today (V, `ts_keyframe.v` 58) and its `sel_t` is 2 bits: both grow.

## 8. RS and storage: what is shared, which goes first

**Storage first, then RS**, as F-185 has it. Reasons: LeapNext needs files; RS's gain (12 block RAM) is not needed before sprites; RS's reading of cards already works on one card, while writing is the unknown that should be met early.

| Piece | Built in | Used by |
|---|---|---|
| Card start-up, commands, sector read, volume and chain arithmetic, moved out of `boot.asm` into include files | storage S0 | both programs, same source. **The boot image must come out byte for byte the same** |
| SPI at 14 MHz with auto-read | storage S2 | RS may switch the boot program to it |
| "Load this file to that page" table in the boot program | storage S6 | RS adds VIDEO.ROM, SCREEN0-2, tapes |
| `$C7` bits | storage: 4. RS: 1, 2, 3 | |
| Boot ROM of 8K, Classic from the card, tape list, tape player | RS | |
| `tools/fpga-card.mjs`: adds `FILES/` and `STORAGE.BIN` | storage S6 | RS adds CLASSIC and TAPES |

The two programs never run at the same time. The boot program owns the SPI master in BOOT, the storage program in a visit. The boot program does **not** move into the storage program.

## 9. What is new in the FPGA

**Ports of the storage program** (odd, answered only in a visit; in no other state): `$C1` and `$C3` the SPI master as today, plus control bit 2 = 14 MHz, bit 3 = auto-read (reading a byte starts the next), bit 4 = clear the CRC16 of the bytes written, bit 5 = a data write sends the CRC (two writes, high byte first), bit 6 = with it, inverted (the proof that a card checks). A read or write of `$C1` during a transfer holds the CPU. **The other boot ports stay boot only.** Every bit of `$D1`, `$D3` and `$D7` and the header of `STORAGE.BIN` (mark, version, length, sum) are fixed in one include file in S0 (R19).

| Port | Read | Write |
|---|---|---|
| `$D1` | what caused the visit, **one bit for each cause**; `cold`, `fresh`. A visit clears only the bits it read (R9) | flags: command runs, work, error, MEDIA, READ-ONLY, visit on `$C4`, volume, `m:` exists |
| `$D3` | the byte the program wrote | handle to work on (0-7; 4-7 for the network) |
| `$D5` | its count, low byte | the same |
| `$D7` | its open, write, last, error, `fill` bits; count bit 8 | the same; one bit clears XOR |
| `$D9` | buffer byte, pointer + 1 | the same |
| `$DB`, `$DD` | - | buffer pointer |
| `$DF` | frame count, 8 bits, for time-outs | window page |
| `$E1` | the program's chosen handle | EXIT |

**Parts list and limits (F-79; all figures I)**
| Module | Adders | Flops | Other | Cells | Limit |
|---|---|---|---|---|---|
| `ts_visit`: trap, states, return address, masks, frame tick | none | about 26 | - | 60-90 | 110 |
| `ts_store`: registers, buffers' addressing, handle state | count + 1 (9), 256 - count (9), pointer + 1 (11), frames + 1 (8) | about 62 | handle state 8 x 22 bits (with `fill`) in 6 RAM16 (36 cells) | 190-260 | 300 |
| Hooks: patch source, map, contention, speed, interrupt, doors off, SPI modes, `$C7` bit | none | about 8 | - | 80-120 | 150 |
| **Total** | | **about 96** | **0 new block RAM** | **330-470** | **560** |

The planned table has 200-400 cells and 1 block RAM for this row (V, `fpga/figures/scld2-connected.md` 90). The release build judges it.

**Map in a visit** (`ts_mem`): lower half as a command-bank read with page 252 + n (the existing `ext_ov` path, never written); upper half as an added-memory access (the existing bank 3 path). Only the bank 0 window is a new address source. It is chosen in the machine clock before `addr_m`, so F-165 holds.

**Timing.** Every new select in the CPU's data path comes from a register set in T1; the byte is taken in T2 or later. Look first at `fq_on` and `pat_hit` (V, `ts_machine.v` 166, 145), the hard path since F10. A miss is fixed as normal work (F-184).

**With W1 to W3:** hidden reads wait like any others above 1x. The 128-byte buffer uses SDRAM addresses as tags, so the two maps cannot mix. At 8x a sector's INIR has 21 ticks a byte; SPI needs 16 with bit 2 and 32 without, and the hold makes up the difference.

**SPI:** 7.056 MHz has read one real card (V). SD default speed allows 25 MHz (V), and NextNano runs this slot at 14 MHz (C), so 14.112 MHz should do (I). **U until it is tried on the board. It is needed only at 8x (R17):** at 4x INIR and OTIR take 42 ticks a byte and 7.056 MHz SPI needs 32, so with auto-read a sector fits in one step. S3 passes at 7.056 MHz; 14 MHz is for W3, and a failure there does not stop S3 to S8.

## 10. The storage program
- **Two layers.** The *event part* runs at once, short: takes the command, moves 256 bytes, sets the registers. The *worker* does the long jobs. It has its own stack; `YIELD` saves SP and ends the visit, the next visit goes on after it.
- **One queue, in order**, as the simulator (LeapNext's INFO depends on it). Freeing clusters is not in the queue: it runs when the queue is empty, or first when the card is full.
- **Everything in RAM is consistent at each YIELD.** ABORT, NEW and DISCARD drop **command jobs only**; frees and the count go on (a card restart drops them, 6.5) (R6). If a sector is half sent, the event part first ends that transfer. **The card layer has a state "a block is still coming"** that outlives a dropped worker: after a read command the card may answer up to 100 ms later, and the next user of the card takes that block first (R6).
- Errors, "failure belongs to its handle", the common ERROR flag and what each command refuses: exactly `core/storage-part.js`.
- No `DD/FD` before `03 0B 13 1B` (T80 fault: the check in `fpga/build/boot.mjs` is reused).

## 11. w: and n: on $D0-$D8
They use the same visit. Kept free for them now, nothing more built:
- handles 4-7 of the state memory, event codes, the upper half of the register page, ports `$E3-$EF`, 8K of program room;
- **the last 512 bytes of the block RAM: four receive buffers of 128 bytes.** The registers let a program read what AVAIL says, so a piece may be smaller than 256. No new block;
- rule: the helper sends **only what was asked for**, at most one buffer at a time, so no byte is lost between visits;
- the once-a-frame visit can keep a link alive. Whether RECEIVE needs more is for the network brief.

## 12. The three forms
| Form | Behind `c:` | State |
|---|---|---|
| Browser | files kept in IndexedDB | built, unchanged |
| Pi 400 | the bridge's folder (`--files`) | built, mounted and written on a Pi 400 2026-12-07 (V, `docs/PI_HARDWARE.md` 104); unchanged. **Nothing of this brief has been tried there** |
| FPGA | `FILES/` on the board's card, this brief | not built |

**The simulator does not change:** no file in `core/` or `app/`.

**Where the FPGA differs from the lab** (for `docs/ACCURACY.md` and `docs/LEAPNEXT_CHANGES.md`):
| | Difference |
|---|---|
| ST1 | BUSY lasts as long as the card needs; the lab's times are invented |
| ST2 | INFO gives the card's free space, up to 4 GB (browser 64 MB) |
| ST3 | DIR lists at most 512 files |
| ST4 | DIR shows a new or replaced file only after FLUSH or CLOSE (the Pi does too; the browser shows it at OPEN) |
| ST5 | CLOSE of a failed handle keeps what the last FLUSH kept |
| ST6 | two undocumented flag bits; EI's delay is kept by the hardware, not by the Z80's own bit (3.4) |
| ST7 | up to one visit of extra time between two instructions while storage works |
| ST8 | `m:` is not there until S9: `$CD` bit 1 is 0, FORMAT_VOLUME gives error 10, every other command on it error 1 |
| ST9 | MEDIA is the last known state |
| ST10 | a used-up DIR with more names never shows BUSY; the lab shows it while **another** handle's write is queued (R15). The comparison tests allow it |
| ST11 | CLOSE and then `DI: HALT` without waiting: the lab ends the CLOSE, this machine never does, so the file is not saved (R15) |
| ST12 | after a card was taken out or had to be started again, every open handle fails with error 6, also one open for reading, even if the same card is back (R1) |
| ST13 | a folder made on a PC inside `FILES` is not listed, and its name gives error 3 (R5) |

## 13. Step plan (one Sonnet builder; two Opus reviews: after S4 and after S8)

S0 to S9 are the parts of this step. They have nothing to do with the board's buttons S1 and S2.

**Order: the unknowns first** (writing to a real card, then the hidden entry at speed), then the driver. In each part: unit, then one release Gowin build if RTL changed, then the wider tests. Release rule: setup slack at least 0.3 ns, 0 hold violations.

| Part | Builds | Files | Passes when |
|---|---|---|---|
| **S0** | shared card routines as include files; builder for the storage program; JS bench: the real program on `core/z80.js` with a model of section 9's ports | `fpga/boot/shared/*.inc`, `fpga/store/store.asm`, `fpga/build/store.mjs`, `fpga/sim/store/bench.mjs` | boot image has the same SHA-256 as before |
| **S1** | **card write check on the board** (13.1): sector write, status, time-outs; a test boot image, **no new RTL**; both card models get writes | `fpga/store/card.inc`, `fpga/store/card-check.asm`, `tools/fpga-write-test.mjs` (makes the file `WRITE.TST` on the PC's own disk; **the owner copies it to the card**) | right on both models with every fault of 13.3, then the board run; write times written in the note |
| **S2** | `ts_visit`, `ts_store`, hooks, SPI modes, with a **stub** program that spoils every register and returns | `fpga/rtl/board/ts_visit.v`, `ts_store.v`, changes in section 9's places | the transparency unit (13.2); section 9's limits; **release build meets timing** |
| **S3** | the card layer in steps, in a visit, at 7.056 MHz; 14 MHz tried | `card.inc` | longest step under the limit in the bench; board: S1's checks again in visits, reads and writes. 14 MHz is reported, not a pass rule |
| **S4** | mount, name table, OPEN_READ, DIR, INFO | `fpga/store/fat.inc`, `files.inc` | read tests on cards made by system tools |
| | **Opus mid review** | | |
| **S5** | OPEN_WRITE, OPEN_APPEND, CLOSE, FLUSH, ERASE, DISCARD, ABORT | `fat-write.inc` | 13.4; `fsck.fat -n` clean after every test that ends normally |
| **S6** | loading by the boot program and over serial, `$04` bit 7, 244 banks, `fpga-card.mjs` | `boot.asm`, `ts_romctl.v`, `ts_keyframe.v`, tools | boot units; no file, wrong file, old version: c: absent and the set still starts |
| **S7** | the whole machine: Classic+\* and LeapNext save and load | bench scenes | typed SAVE, LOAD, CAT, ERASE give the lab's screens; LeapNext's file words at 1x and 4x (8x if W3 is in) |
| **S8** | demo, speed test, note, docs, board session | 13.6 | 13.7 |
| | **Opus end review** | | |
| **S9** | `m:`: the same driver on 1 MB of SDRAM as a small FAT volume, FORMAT_VOLUME | `ram.inc`, bank 0 window | the `ram-disk` contract. May wait (section 14, 6) |

For S3's board run the storage program is loaded over serial, so `t = 4` (section 7) is built in S2, the card route in S6. Stop rules as before: a test failing twice, `programs` or `rom-compare` no longer matching stock. Impacted tests only, once.

### 13.1 The early card write check (S1)
**Why first:** every BUSY time in 5.3 and the queue's size rest on write times nobody has measured here. It needs only today's `ts_spi` at 7.056 MHz and a debug build with another boot image, so it can run before any new hardware exists.

**Four locks against writing to the wrong card or place (R2):**
1. The owner has said that this card may be overwritten. The card with the owner's ROM sets that is in the board now is **not** used unless the owner says so.
2. The program writes **only inside a file `WRITE.TST`** (16 MB, one unbroken run of clusters, made on a PC). It checks the name, the size and the unbroken chain first. Without that file it writes nothing and says so. So it needs no FAT writing code.
3. **Every sector of `WRITE.TST` is filled on the PC with a fixed mark and its own number in the file.** Before the first write to a sector the program reads it and compares both. Not equal: stop, write nothing more. What it writes keeps the mark and the number.
4. **After any restart of the card, or any answer that is not as expected, all locks are checked again from the start,** and the CID must be the one of the first check. The pull-out test is the last test and writes nothing after it.

The random sector number is limited to the file's size in one routine, and every write goes through it.

| Measured | How |
|---|---|
| Busy time of single writes (CMD24): 1,000 one after another, 1,000 at scattered places, 1,000 going back and forth between two far places (as data and FAT do) | loop counts of known T-states; smallest, usual, longest, and how many over 2, 10, 50, 250 ms |
| Read delay to the data token, 1,000 sectors | the same |
| Are the bytes right? | every sector read back and compared; again on the PC |
| Status (CMD13) after a write, during busy and after the card was pulled and put back | printed |
| Reset button pressed in the middle of a sector's data | the old or new sector is whole, not mixed |
| Start-up time after power-on and after a reset | printed |

The results go on the monitor and into the debug report, with the card's maker and size (CID, CSD). At least one card; two kinds are better. **What it changes:** the "usual card" column, the queue length, the give-up times. A single write over 250 ms on an SDHC card, or a mixed sector after a reset, goes to the Opus reviewer before S5.

### 13.2 Unit `fpga-store-door` (S2): the program must not notice
The RTL machine runs trace scenes with visits forced at **random fetches**. The JS machine runs the same scene with the same ticks added at the same places (waits as an input, W1's method). **The harness keeps its own request time and moves an interrupt request that is already up by the visit's ticks (R4):** the JS machine only lengthens one that rises inside a stall, so it would fail a right RTL. `core/` is not changed; `js-trace.mjs` is changed only after W1 is committed. **Every other row must be equal**: registers, flags, R, memory, interrupt count. At 1x, 2x, 4x (8x after W3).
Scenes: **forced visits on every door address and in the slow-door ranges (R7); visits inside short `DI ... EI` pieces (R4); `HALT` before an `ED` or `CB` instruction with a routine that begins with `PUSH IX` (R8)**; OTIR and INIR; EI then RET; DI; HALT; IM 1 and IM 2; prefix chains; a visit over the frame's end; a DMA beside a visit; `$08` written just before; a command bank shown; `$F4` = 1; stack in ROM, in contended RAM and at `$0000`; reset in a visit; 300 frames with visits, interrupts counted.
With `work` = 0 and no storage access: all present traces unchanged, tick for tick.

### 13.3 The simulated card
Two models as now (C++ at bit level, JS at byte level), sharing no code. Today both only read (V). New: CMD24, CMD13, CMD9, CMD10; data response; busy time fixed, random or per sector; image kept in memory. After S1 one setting uses the real card's measured times. Faults that can be set: no answer; busy for ever; busy 250 ms; write refused (CRC or write error token); read error at sector n; card out at byte n; other card in; power cut after write n; torn sector; a card that needs 8 bytes before its answer; SDSC.

### 13.4 Driver tests (JS bench, fast)
- **The contract:** those checks of `tests/storage-hw.mjs` that do not depend on invented times, run against the real storage program (the builder lists which apply and why the others do not).
- **Random:** 2,000 random operations on 4 handles beside `createMemoryDisk`; same bytes, sizes, errors; then `fsck.fat -n`, and `mcopy` reads the files back.
- **BUSY of a used-up DIR:** a folder with 17 files, DIR, read 256 bytes: BUSY 0, EOF 0, and CLOSE works. The same with exactly 16 files (EOF 1).
- **INFO as a barrier:** no valid FSInfo, FAT16, four queued sectors and a card that needs 250 ms a write: INFO, and then CLOSE, each end in under 180 frames; the free count is right later.
- **Long time without a visit:** a write still going on, then 300 frames with interrupts off and no look: no visit in them, no time-out, the bytes right afterwards.
- **Refused places:** no `STORAGE.BIN`: DELETE reports an error. `m:` absent: the four commands give error 1 and `c:` is untouched.
- **Power cut after every single write** of: new file, replace, append, erase, folder growth. `fsck.fat -n` may report only lost clusters, different FAT copies and a wrong free count. Each file is whole, old or new. Also allowed, for these cases only (R12): a chain longer than its file after a cut in an append or after a FLUSH; a part of a long name after a cut in ERASE.
- **The same card back, changed on a PC (R1):** with a free waiting and with a read handle open. Nothing of the PC's is touched; the handles fail.
- **Torn FAT copy 1, start again, SAVE (R3):** copy 2 of that sector is unchanged.
- **Folders and bad chains (R5):** ERASE, OPEN_WRITE and OPEN_READ of a folder; a chain with 0, 1, a too-high number, a loop.
- **A big card, 60% full from the start, no valid FSInfo (R11):** the first SAVE may time out, the second must work.
- **ABORT in every state (R6)**, against the lab; an empty file; a name of 300 bytes (R13).
- **Torn sector:** reported, not a pass rule. It shows what 6.4 says.
- Cards made by system tools only: FAT32 and FAT16; clusters of 1, 8 and 64 sectors; fragmented; full; long names; 600 files; FSInfo missing.
- **Longest step:** the bench counts T-states in each visit (SPI at 8x timing, the hold included) and fails over 1 ms (28,224 T). A look at a busy card under 3,000 fails too.

### 13.5 Planted faults (each must fail a test)
trap on a prefixed fetch; trap in HALT; interrupt not masked; request runs out in a visit; interrupt taken before one instruction ran; `vis` one fetch early and one late; the doors' patch left on; contention left on; R not corrected; `$32` able to show page 252; CPU write reaching page 252; boot port `$C5` open in a visit; BUSY without count 256; `fill` left at 1 for DIR; INFO that waits for the count behind a full queue; a time-out without asking the card again; a frame visit with interrupts off and no command; `m:` commands going to `c:`; `straddle` used in a visit; masks from `vis` only; `pfx` not cleared in HALT; tick and 256th byte together; a free that goes on after a restart; the FAT comparison left out; data sent after a bad answer; error 9 left off a read-ahead; OPEN 0 after an aborted CLOSE; name bytes in XOR; an empty file without EOF; a write outside its kind's range; a folder erased; the search started again at cluster 2; the write check with its data start wrong by one cluster, and with another card put in; directory written before the FAT; old chain freed before the directory; FAT copy 2 forgotten; busy card taken as ready; queue without limit; frame tick while a tape plays; the write check writing outside `WRITE.TST`.

### 13.6 Demo and speed test
- **Demo `demos/card.tap`** (runs by itself, says each step in words): what is in the slot; a picture is drawn and saved to `c:` while a counter and a tune go on, **so one sees that the machine does not stop**; CAT; load; then "SWITCH OFF, SWITCH ON, RUN ME AGAIN: IT IS STILL THERE" and "PUT THE CARD IN A PC: LOOK IN FILES". It runs in the browser too, with other words for the last two steps.
- **Speed test:** `tests/storage-speed.asm`: a 16K save and load at 1x and 4x in frames, beside 5.5 and the lab; longest visit and longest card write.
- **FPGA note `fpga/figures/f-storage.md`:** what is inside, outside parts (a card), memory, timing, what was not measured.

### 13.7 Board checks (S8)
The debug report gains one line: visits, longest visit in ticks, longest card busy in frames. **Nothing writes to a card until the owner has said that this card may be written.**
1. Classic: CRC DF0E1EB8 as now, 0 visits.
2. Card read at 7 and 14 MHz, 1,000 sectors, sums equal to the PC's (done in S3; not repeated if nothing changed).
3. The demo at 1x and 4x; longest visit under 1.5 ms; LATE 0; interrupts counted against the board's frame count.
4. `SAVE "c:HELLO"`, CAT, NEW, `LOAD "c:HELLO"` with real keys, the owner watching.
5. LeapNext: its file words on `c:`, one fixed version. Not `m:` (S9).
6. Card in a PC: files readable, disk check clean.
7. Card pulled out while reading, and while idle. No card at all.
8. Two or more kinds of card (SDHC at least; one older card if there is one).

## 14. LeapNext's answers (2026-12-22, from its source; nothing run)
Full text with file and line: `~/Projects/LeapNext/docs/FPGA_STORAGE_ANSWERS.md`. **No LeapNext code has to change**, given the corrections above.

| | Question | Answer |
|---|---|---|
| 1 | Is any wait loop hurt by a slow look at BUSY? | No |
| 2 | What counts instructions while a queued write may go on? | Only `CBEEP`. No `FS_BARRIER` before it; no frame visit while interrupts are off (3.5) |
| 3 | Does anything race the picture? | No. A user's own timing is not covered |
| 4 | Where are the free bytes used? | Printed only, unsigned 32 bits |
| 5 | Does anything depend on DIR's order, on more than 512 files, or on a new file being listed before CLOSE? | No. The order must be the same from page to page |
| 6 | Is `m:` needed at the first board session? | No. S9 may wait |
| 7 | Any command bank of 244 or more? | None |
| 8 | Does CLOSE of a failed handle rely on anything else? | No, but DISCARD must work on it (section 4) |
| 9 | Interrupts off for more than a frame with a file open for writing? | Only `CBEEP`, up to about 32 s |
| 10 | Is 5 s for the worst FLUSH acceptable? | The 180 frames stay. LeapNext sends INFO before FLUSH, so the time is split over two waits |

## 15. Risks
| Risk | How it shows early |
|---|---|
| **The entry is not perfectly invisible** at some speed, or its multiplexer misses timing | S2, before any FAT code: random visits against the JS machine, and a release build |
| **Real cards write slower or behave worse than assumed.** Reading worked on one card; writing is unknown | S1 on the board, before any new RTL and before the driver |
| 14 MHz fails on the board | S3; 7 MHz kept |
| A step is longer than planned | the bench fails over 1 ms from S3 on |
| Our FAT writing damages a card | power-cut and random tests with `fsck.fat`; a card given for testing first |
| Program over 32K | not expected (8-11K, I) |

If S2 shows that the entry cannot be made invisible, the next choice is the small soft core of F-182, with the same registers, buffers and card routines. **Nothing found so far points there.**

## 16. For the owner
Nothing to buy for the design and nothing dropped. Stock programs at 1x do not change. No Fable review is asked for. Needed when S1 is ready, and again in S3 and S8: **one microSD card that may be overwritten and lost.** Not the card with the ROM sets, unless the owner says so.

## 17. Decisions, recorded 2026-12-22 as F-186 to F-190 in `fpga/DECISIONS.md`
F-186 the visit (sections 3, 9). F-187 steps of at most 1 ms, one a frame when nobody looks, 4 queued sectors (5). F-188 our own driver, folder `FILES`, order of writes (6). F-189 memory places, 244 command banks, `STORAGE.BIN` (7). F-190 storage before RS, shared card routines, the write check first (8, 13.1).
## 18. Not checked
Nothing was simulated or built. The T-states in 5.1 are counted from instructions, not from a program. The real-card result was read in the figures file, not repeated. LeapNext's and `commands.bin`'s use of storage was read in their drivers (`bank6-storage.asm`, `bank-f3.asm`, part of `ln_words.inc`), not in every caller. FatFs's and UnoDOS's licence files were not opened. The SD specification was read for its times, start-up and data response only; the rest of its SPI chapter (CMD13, behaviour after power loss) must be read in S1. How NextZXOS waits for a card is not in NextNano's source.
