# Storage: the part, registers `$C0-$CF` (step E1, built 2026-12-04)

**Invented hardware.** Nothing here exists on a real TS2068; no part of it is documented, measured or taken from another
emulator (`ACCURACY.md`). Plan: `STEP_E_PLAN.md` (sections 2, 3, 6, 7). Code: `core/storage-part.js`. **Not tried on a Pi 400.**
This is E1: the part and its machine-code interface. No BASIC word uses it yet (E3 on).

## What it is
Files by name, 8.3 only (`A-Z 0-9 _ -`, capitals, no folders). Four handles; each has **two 256-byte buffers**, so a refill
(reading) or a flush (writing) overlaps the program's use of the other buffer. Data moves through one register, `$C7`, with
`INIR`/`OTIR`, 256 bytes a piece. Sizes are 32-bit. Reading the registers: `OUT ($27),reg` then `IN a,($2F)`, as every part
(`HARDWARE_CONTROL.md`). Fitted with the command hardware (decision 13); part bit 7 in register `$04`; `$C0` reads 0 on a
machine without it, so programs ask first (find the registers as `demos/hw.inc` `findpart` does, mask `$80`).

## Registers
| Reg | Read | Write |
|---|---|---|
| `$C0` | version (1) | - |
| `$C1` | status: b0 BUSY, b1 ERROR, b2 EOF, b3 MEDIA, b4 READ-ONLY, b5 OPEN (b2 and b5 are for the chosen handle) | - |
| `$C2` | last command | command (**ignored, no error set, while a command is running**; ABORT is always taken; a command is taken while BUSY only means "waiting for data") |
| `$C3` | error code, while ERROR is set (else 0) | - |
| `$C4` | chosen handle (as written) | choose handle; 0-3 are real, any other value is "none" (a command then gives error 7) |
| `$C5-$C6` | AVAIL, 0-256 (low, high): bytes it may read, or room it may write, right now | - |
| `$C7` | next byte of the chosen handle | next byte into it. On a **closed** handle: the name (zero ends it) |
| `$C8-$CB` | result, low byte first: size after OPEN, free bytes after INFO | argument (DIR: first entry number) |
| `$CC` | XOR of every byte that went through `$C7` of the chosen handle since the last clear | any write clears it |
| `$CD-$CF` | 0 | - |

**BUSY** means a command is running, or the chosen handle has no data (reading) or no room (writing) and the part is working
on it. A program waits for BUSY = 0 before it looks at AVAIL. A refill that is going on while AVAIL is above 0 does not show.
**EOF** is set when no bytes follow what is in the buffer; AVAIL 0 and EOF is the end of the file. **ERROR** stays until the next
command is taken (a failure of one handle stays with that handle, below). A command written while **a command is running** (OPEN, CLOSE and
the like, not a refill) is ignored and sets no error, so the running command's result is not spoiled; the program sees that its command was not
taken because `$C2` still reads the old one. **A copy loop must check ERROR as well as BUSY and EOF**, or a failed handle (AVAIL 0, not BUSY, no EOF)
loops for ever.

| # | Command | Does |
|---|---|---|
| 1 | OPEN_READ | name written through `$C7` first; opens an existing file; size in `$C8-$CB`; first buffer filled |
| 2 | OPEN_WRITE | creates the file or empties it |
| 3 | OPEN_APPEND | opens at the end; size = the old size |
| 4 | CLOSE | flushes what is in the buffer, closes (handle and file) |
| 5 | FLUSH | writes the buffer to the host now (a full buffer goes by itself) |
| 6 | ERASE | name through `$C7` on a closed handle; deletes |
| 7 | DIR | on a closed handle (or one already listing): up to 16 entries into the buffer (16 bytes each: 12 name, zero-filled, then 4 size), starting at the entry in `$C8-$CB`. The handle stays open as a listing until CLOSE. AVAIL = bytes; EOF = no more entries after these |
| 8 | INFO | free bytes in `$C8-$CB`; MEDIA and READ-ONLY are in the status |
| 9 | ABORT | drops whatever is waiting; handles stay as they were; error 9 |
| 0, 10-15 | kept | error 10 |

Errors: 1 no media, 2 not found, 3 bad name, 4 full, 5 read-only, 6 read/write failed, 7 too many open (or no such handle),
8 underrun (a read at AVAIL 0, or a write with no room), 9 aborted, **10 wrong state** (busy, handle already open or not open, wrong
direction, file already open for writing, DIR on a handle with a file). **10 is not in the plan (it had 1-9); the plan's rules need
it.** A file open for writing cannot be opened again or erased; any number of readers may share one.

**A failure belongs to its handle.** A failed refill or flush (card pulled, disk full) or an ABORT that dropped a handle's work shows as ERROR (with its
code in `$C3`) whenever that handle is chosen, from the time the failure is found (not at the byte that caused it), whatever other commands
were taken since. A failed handle gives 0 for reads and **refuses writes** (error set again, byte dropped). CLOSE closes it, frees the host file,
and ends with that error (data was lost); the handle is then fresh. An OPEN_READ whose first read fails closes itself and gives error 6. A name written
and not used by a command is dropped by the next command (a second name replaces it). Reset and the start-up door (`NEW`) close every handle, drop BUSY, clear ERROR
and choose handle 0; **files already written to the host stay, what was still in a buffer is lost.**

## E1 as built: seven differences from the plan's section 2 (owner to see)
1. **Error 10 "wrong state"** (busy, handle already open or not open, wrong direction, file already open for writing, DIR on a file handle). The plan had 1-9; its rules need one more.
2. **Error 7 also for a handle above 3.** With handles chosen by `$C4`, "too many open" cannot otherwise happen; choosing 4 is how a fifth handle is refused.
3. **BUSY also means** the chosen handle has no data (reading) or no room (writing) and the part is working on it. A command is still taken then.
4. **ERROR is per handle for stream failures** (a refill or flush that failed, ABORT); it stays until CLOSE. For commands it stays until the next command is taken. (The plan said "ERROR stays" only.)
5. **DIR uses one of the four handles** and leaves it open as a listing until CLOSE. A program with all four handles open cannot list; it closes one first.
6. **Host calls take `now`, and the host may have `reset()` and `abort()`** (simulator interface only; the registers do not change).
7. **Invented busy times for close (1,500 T), erase (4,000 T) and info (1,000 T)** (the plan gave open, a piece and DIR). Also: a command written while a command is running is ignored with no error (the plan: "ignored with an ERROR").

## Host interface (no DOM, no network)
Every call returns a result, `{ error: code }`, or `PENDING`. A PENDING call is asked again at the next register access **and once a frame** (`part.tick`, called by the register ports part's `onFrame`, which the machine calls at every frame end), so a program that never touches the part still gets its flushes and refills done. `now` is the time in master
ticks. `status()` -> `{ media, readOnly }`; `open(name, 'read'|'write'|'append', now)` -> `{ file, size }`; `read(file, n, now)`;
`write(file, bytes, now)`; `close(file, now)`; `erase(name, now)`; `dir(from, n, now)` -> `{ entries, more }`; `info(now)` -> `{ free }`;
`reset()` and `abort()` optional in the simulator; **E2's real hosts (IndexedDB, bridge) must have both**: ABORT or reset while a call is still PENDING must cancel it, or it may finish inside the host later (the memory host cannot). Hosts built: `createMemoryDisk(files, { capacity })` (answers at once, 64 MB; `setMedia(false)` is the
"no card" control and test hook, `setReadOnly`), `createSlowDisk(inner, delay)`, `createFailingDisk(inner, { method, after, code })` (tests).
The part's own busy times are **invented**: open 4,000 T, one 256-byte fill or flush 1,500 T, DIR 4,000 T, erase 4,000 T,
close 1,500 T, info 1,000 T (`BUSY_VT`; `busy: 0` makes them 0). Not measured on any card.
The Media control in the lab's page (Media, beside tape) is E2; E1 has the hook only.

## How it could be built in an FPGA (not designed, nothing measured)
Decision 6 (owner, 2026-12-04): a helper behind these fixed registers; an outside microcontroller recommended, a soft core the other option.
- *In the FPGA:* the register block above (about 12 registers, a status byte, a XOR byte); four handles x two 256-byte buffers (2K,
  one block RAM); a mailbox of command, handle, argument and result between the register block and the helper; a reset line.
  The name is kept in the closed handle's own buffer (the simulator keeps it beside).
- *The helper, same registers either way:* **(a)** a soft core inside the FPGA (PicoBlaze/6502/Z80 class, not chosen), 8-16K for firmware
  doing SD over SPI, FAT32 root folder, 8.3 names; **(b)** an outside microcontroller (ESP32 class) doing SD/FAT and the Wi-Fi that
  `MACHINE_PLAN.md` 4.9 plans outside the FPGA; ready FAT firmware exists (FatFs class, permissive licence; from memory, not checked).
  Nothing in either is software-only, so feasibility holds (I).
- *Outside:* an SD card socket (3.3 V) and four to six wires, plus the microcontroller in (b).
- *Memory and timing:* the firmware needs a 512-byte sector buffer and a FAT cache (I). SD in SPI mode at 12-25 MHz reads a sector in
  under 1 ms (I, from memory), so a 256-byte piece in about 1 ms: 100-250 KB/s, near what `INIR` moves (about 167 KB/s). With two buffers
  the refill overlaps the Z80's use; the Z80 may still wait on BUSY, which the design allows.
- *Not designed:* **the mailbox handshake** between the register block and the helper (who owns which buffer when; "ready" must be a flag the helper sets
  after it has filled a buffer over time, where the simulator lands a refill whole and at once); **buffer ownership on a flush**: the simulator swaps the two
  buffers (the host gets the full one, the Z80 writes into the other); hardware must do the same swap and not let the Z80 overwrite the buffer the helper is
  reading. **What is logic and what is helper firmware** is not decided; a first guess (I): in logic BUSY, AVAIL, EOF, the XOR, name collection and the state errors
  (10, 7, 8); in the helper the name-in-use check, DIR formatting, FAT work. BUSY, AVAIL and EOF are simple functions of per-handle counters and flags a register
  block can hold (I). *Also not designed or unknown:* which helper; its core; the FAT firmware and its licence; SDHC/SDXC, formatting, card removal while open,
  power cut during a write (the flush at CLOSE is the only safety); the helper's access to the RAM chip (none planned).
- *Alternative weighed:* a bare SPI register with FAT on the Z80 (DivMMC style). The owner chose file level (4.8).

## What stands behind it in each form
Simulator (built, E1): `createMemoryDisk`, files in memory only (persistence in the browser is E2). Pi 400: one folder on a separate small
FAT partition through the bridge (E2; not built, not tried on a Pi 400). FPGA: above (not designed).

## Demo and speed test
- `demos/storage-hw.asm` (tape `demos/storage-hw.tap`): draws a test picture, saves the 6,912 bytes of the screen to `SCREEN.SCR`, clears
  the screen, reads it back, says whether it is the same. With the Media control off it says "NO CARD" and shows error 001.
  **Keys:** `LOAD ""` then ENTER (the tape's loader starts it; it ends at "9 STOP statement"). Build: `node probes/build.mjs storage-hw`.
  There is no Media control in the page yet (E2); in the lab the tape runs the success case. Test: `tests/storage-hw.mjs`.
- `tests/storage-speed.mjs`: a Z80 program reads a 192K file in 768 pieces with `INIR` (needs sjasmplus). In the simulator (V, 2026-12-04,
  frames counted by the test, one frame is 1/60.1145 s):

  | | frames | seconds |
  |---|---|---|
  | interrupts on | 75 | 1.25 |
  | `DI` around each piece | 74 | 1.23 (the ROM's frame counter advanced 4 of 74) |
  | `DI` for the whole transfer | 74 | 1.23 (the counter advanced 1) |
  | **write** 192K with `OTIR`, interrupts on | 80 | 1.33 |
  | a host 100 times slower (150,000 T a piece), reading | 1,969 | 32.8 |

  `INIR` alone is 21 T a byte: 70.4 frames for 192K; the program's loop adds about 5. **Why 1.25 s and not the plan's 1.5 s:** the plan assumed the 1,500 T refill was not hidden; with two buffers it runs behind the 5,376 T `INIR` of the other buffer, so only the `INIR` and the loop count (tested: 8 pieces with no wait). Keeping interrupts on costs nothing here; `DI` makes the
  frame counter fall behind (stock tape loading does the same). With interrupts on, an interrupt routine must leave the register chosen at `$27` as
  it found it (the stock ROM's does not touch it). Nothing was measured on a Pi 400 or a card.
