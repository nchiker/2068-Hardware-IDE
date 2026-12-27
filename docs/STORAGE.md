# Storage: the part, registers `$C0-$CF` (step E1 built 2026-12-04; the browser and the Pi, step E2, built 2026-12-04)

**Invented hardware.** Nothing here exists on a real TS2068; no part of it is documented, measured or taken from another
emulator (`ACCURACY.md`). Plan: `STEP_E_PLAN.md` (sections 2, 3, 6, 7). Code: `core/storage-part.js`. **Not tried on a Pi 400.**
This is E1 (the part and its machine-code interface) and E2 (the page's Files panel, the browser's store, the Pi bridge's folder). No BASIC word uses it yet (E3 on).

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
| `$CD` | **volume (E6):** bit 0 = the volume chosen (0 `c:`, 1 `m:`), bit 1 = `m:` exists | bit 0: the volume of the **next** OPEN, DIR, ERASE or INFO; it goes back to 0 after that command; reset and `NEW` clear it |
| `$CE-$CF` | 0 | - |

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
| 10 | FORMAT_VOLUME (E6) | `m:` made empty, size in KB in `$C8-$CB`; 0 removes it; over 1,024: error 4; an `m:` handle open: error 10 |
| 11 | DISCARD | a handle open for writing is closed and the file is again what it was before the OPEN (a new file is gone); what FLUSH kept stays kept. On a reading handle: CLOSE. `MOVE` uses it when it fails |
| 0, 12-15 | kept | error 10 |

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
`flush(file, now)` is optional (E2): the **FLUSH command** calls it after it has written the buffer, never a full buffer going out by itself; `reset()` and `abort()` optional for the memory host; **E2's real hosts (IndexedDB, bridge) have both (`app/disk-host.js`)**: ABORT or reset while a call is still PENDING must cancel it, or it may finish inside the host later (the memory host cannot). Hosts built: `createMemoryDisk(files, { capacity })` (answers at once, 64 MB; `setMedia(false)` is the
"no card" control and test hook, `setReadOnly`), `createSlowDisk(inner, delay)`, `createFailingDisk(inner, { method, after, code })` (tests).
The part's own busy times are **invented**: open 4,000 T, one 256-byte fill or flush 1,500 T, DIR 4,000 T, erase 4,000 T,
close 1,500 T, info 1,000 T (`BUSY_VT`; `busy: 0` makes them 0). Not measured on any card.
The Media control is in the lab's page (E2, below).

## How it could be built in an FPGA (not designed, nothing measured)
**Replaced for the FPGA on 2026-12-22 (F-182): no outside chip; the machine's own Z80 runs the storage program from a hidden ROM page and uses the board's SD slot. The registers stay. Not designed yet.** The older choice was decision 6 (owner, 2026-12-04): a helper behind these fixed registers; an outside microcontroller recommended, a soft core the other option.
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
Simulator: `createMemoryDisk` (E1, tests), and in the page `app/disk-host.js` over IndexedDB (E2, built). Pi 400: one folder on a separate small
FAT partition through the bridge (E2, built and tested against a temporary folder; **not tried on a Pi 400**). FPGA: above (not designed).

**The board (2026-12-26):** `m:` is in SDRAM, run by the storage program (`fpga/RAMDISK_HIT_DESIGN.md` 1.8). Tested on the JS bench and in a short RTL memory scene, with a release build (2026-12-27); not on the board. On the board the first `$CD` read after a reset or `NEW` reads as no `m:` until the storage program has been visited.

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

## E2 as built: the page and the Pi (2026-12-04)
**Looked at in headless Chrome; the Pi parts ran only against a temporary folder on this computer. Not tried on a Pi 400.**
- **Media tab** (a fifth tab, after Demos; `docs/lab-ui-mockup.html` first): the tape line, then **Files on c:**: a **Media on / off** button, **Add…**, the
  list (name, size, **Download**, **Delete**), drop files on the list to import them, free space and where they are kept. The list has a fixed
  height and scrolls inside itself only when it is long. Media off is like pulling the card: the part gives error 1, the
  buttons are off, and the choice is kept over a reload (`settings.media`).
- **Names on import** (decision 10, `convertName` in `core/storage-part.js`): capitals; a character that is not `A-Z 0-9 _ -` becomes `_` in the name and
  is dropped from the extension; 8 and 3 characters at most; the last dot starts the extension. `my holiday picture.scr` becomes `MY_HOLID.SCR` and the message line
  says so. A name with nothing left (`.bashrc`) is refused, in red. Only case differing is not said (the machine folds case). A file that is open on the 2068 is not
  replaced or deleted ("open on the 2068").
- **In the browser:** the files live in a memory disk and are kept in IndexedDB, **one key per file (`file:NAME`, `app/store.js`)**, written at CLOSE, at the program's FLUSH
  and at ERASE (and by import and Delete), all read into memory at start. The page asks `navigator.storage.persist()`; the panel says when it was not granted ("It may clear
  them if the disk fills"; whether a real Chrome grants it is **not known**, headless Chrome answered yes or no without error). A store the browser refuses (a private window)
  leaves the files in memory only, and the panel says so. **64 MB** in all: a write past it gives error 4 (full), an import says "c: is full".
  One host serves every machine the page builds, so Stock machine or a ROM change keeps the files.
- **On the Pi:** `python3 tools/pi-bridge.py --files DIR` turns on `GET /pi/files` (names, sizes, free space, the 16 MB limit) and `GET`, `PUT`, `DELETE /pi/file/NAME`. `/pi/info` says
  `files: true` and the page then uses the folder instead of IndexedDB. **Rules (tested on the build computer's file system, not on FAT or a Pi 400):** the same `X-TS2068: 1` header and this computer's own `Host` as `/pi/sync`; PUT and DELETE also
  need the page's own `Origin`, and a PUT `Content-Type: application/octet-stream`; a name is 8.3 capitals only, so `..`, `/`, `\`, `%2e`, `%2f`, a leading dot, lower case or a long name are 400; the
  folder is never left: a symlink (to a file or a folder) that leads out is refused (403) in GET, PUT, DELETE and not listed; a file over 16 MB is 413 and is not listed; a PUT is
  written to `.NAME.tmp`, `fsync`ed, renamed over the old file, the folder `fsync`ed; a PUT that stops half way leaves the old file (a power cut is meant to as well; a rename on FAT is not known to be crash-safe: **not measured**); the browser reads a file whole at OPEN and the
  folder is read at every DIR and INFO (a PC may copy files in while the lab runs); a file whose name is lower case on disk (what a PC leaves on a FAT card) shows and opens as the capitals. **A PUT happens only at CLOSE and
  at FLUSH**, never for a full buffer, and OPEN_WRITE leaves the old file as it was until then; an empty write that is closed gives an empty file. A folder that is not there or not writable turns
  files off (the banner says so) and the page keeps the files itself.
- **The Z80 never waits for either host:** both answer PENDING while a request is out; the part asks again at the next register access and once a frame. **ABORT or reset while a request is out**
  drops it: an OPEN that was still fetching does not open later (tested with both). A request already on its way cannot be recalled: a PUT may land after the ABORT (the file is whole either way).
- **Differences from the plan (owner to see):** (1) the part gained an optional **`host.flush`** call so the FLUSH command, and only it, keeps the file (the plan's rule "PUT only at CLOSE/FLUSH" needs it; the host cannot tell a FLUSH from a full buffer otherwise).
  (2) **There was no "tape" place in the page, so Media is a new fifth tab** with the tape line in it. (3) The bridge's folder is **off unless `--files` is given** (no default path); the kiosk's `pi/labwc/autostart` now passes `--files /mnt/ts2068-files` (review fix below).
  (4) The 64 MB cap is for the browser; on the Pi it is the partition's free space and 16 MB a file. (5) The bridge host is chosen when `/pi/info` says `files: true` (as the plan said). (6) A file made or emptied is kept at CLOSE even if nothing was written.
- **What the Pi 400 needs, by hand (no card script exists to put it in; steps, not tried on a Pi 400):** see `PI_HARDWARE.md`, "Files on the Pi".
- **Tests (V):** `tests/storage-pi.mjs` 53 checks (a temporary folder: round trip, 19 bad names with three methods each, symlinks out, who may ask, half-sent PUT, 16 MB, the page's bridge host with the part on top, PUT only at CLOSE/FLUSH, DIR/INFO/ERASE,
  lower case on disk, PENDING finished by the frame tick alone, ABORT and reset while an OPEN is out, the bridge gone gives error 6); `tests/storage-lab.mjs` 30 checks (headless Chrome: the demo's file in the panel, kept after a reload and in one IndexedDB key, import and Download with the same bytes, drop, refused name, Delete, Media off error 1 and the demo's NO CARD, the 64 MB cap, error 4 at CLOSE);
  `storage-hw` 141 (three new checks for `host.flush`).

### E2 review fixes (STEP_E2_REVIEW.md, same day)
- **Not kept is said:** with the bridge but no `--files` the panel says "Not kept: no files folder on the Pi, so they go at power-off. See Files on the Pi." (not "Kept by this browser"). `pi/labwc/autostart` now passes `--files /mnt/ts2068-files` (harmless while the folder is missing). Not tried on a Pi 400.
- **Host:** a generation number (bumped by ABORT, reset and the Media control) and a key with every argument mean an old answer never reaches a later call; an OPEN opens its file only when the part takes the answer, so an ABORT in between leaves nothing open. A store quota error is error 4.
  A write that takes a file past **16 MB** is error 4 in the browser too (one limit in both forms). IndexedDB writes finish when the transaction **completes**, with `durability: 'strict'` for files.
- **Import never replaces:** a name already there gets the next free one (`VERYLON1.TAP`, `VERYLON2.TAP`; `SCREEN.SCR` again gives `SCREEN1.SCR`) and the message line says so; one import runs at a time.
- **After a failed CLOSE:** on the Pi the list shows the folder's file; in the browser the row says "not kept" until a later keep or import succeeds.
- **Two browser tabs: a limit, not fixed.** Each tab reads every file once at start. A file saved in tab A is not in tab B until B is reloaded, and B saving the same name overwrites it. A fix (read and list through the store at each OPEN and DIR) would also need the 64 MB total counted from the store; it is not simple, so it is stated here and left.
- **Bridge:** names are matched whole (a trailing newline is refused), a path other than `/pi/file/` is 404, each capital name is listed once on a case-sensitive disk, non-ASCII names are never shown as 8.3 ones. The "full" message says "over 16 MB" or "the Pi's folder is full" on the Pi and "c: is full (64 MB)" in the browser.
- **Tests:** `storage-pi` 73, `storage-lab` 42 (the page asked for `persist()`, name clashes, open files, the page with a real bridge and a folder, the no-folder message).

## E3 as built: stock SAVE, LOAD, VERIFY, MERGE on `c:` (2026-12-04)
- **The door** (`core/command-hw.js`, `rom-ext/commands/bank-f3.asm`): the Extension ROM's W_TAPE (`$0068`) and R_TAPE (`$00FC`), called by stock, show bank 3 when armed (a name began `c:`, `t:` or `m:`) or when the door's mode says a file is the tape; `$F4` must be 1, the EXROM on in chunk 0, no bank shown, the EXROM bytes as expected (the build checks them: `RELIED_ON_EXROM`). Names without a prefix see no change (0 T-states).
- **Arming:** stock's name copy (`LDIR` at EXROM `$0236`) is watched; its first two data bytes `c` `:` (either case) arm. `SLVM` (`$01AB`), reset and `NEW` clear it; the door's entry clears it.
- **Skips for `c:` SAVE:** `$086B` ("Start tape", key wait) goes on to `$088D`; `$0898` (1 s) to `$089D`, only with mode 1 (the header written).
- **State** (the command hardware's 256 bytes): mode 0 idle, 1 SAVE data pending, 2 LOAD file is the tape between statements, 3 in the middle of one; the program's chosen register. Handle 3 is the door's; `CAT`/`ERASE` take the first closed handle.
- **Errors** are raised after `$F4` is restored and interrupts are on (stock's RAISE): part errors map to J, F, F, 4, J, R, J, R, D, J. The pending state is cleared on every header, error, reset and NEW.
- **Bank room (after E6):** below the gate F0 1756, F1 498, F2 1348, F3 232 bytes free; above the gate 3139, 3139, 3139, 2037 (`rom-ext/commands-build.mjs` checks the area above).
- **Plain `CAT` and `ERASE` (last part of E3, owner's decision 17):** stock's own words, typed with no comma; `*cat` and `*erase` are gone. The hardware notes a read of the word's offset in stock's keyword table (`$1946-$1949`) and, at stock's error entry `$0008` (or CAT's or ERASE's class-5 routine, `$25C8`, `$25D4`), brings bank 3 in to read and run the whole statement; it finds the statement's start by walking the line. Details and the FPGA note: `COMMANDS.md`, "The plain words". `tests/plain-words.mjs` 35 checks. `FORMAT`, `MOVE`: stock's (J) until E5, E6.
- **Tests:** `tape-door` 62 checks (typed test with real keys, screen checked), `tape-door-speed`, `plain-words` 35. Demo: "Files on c:" (`demos/commands-files.tap`). Not tried on a Pi 400.
- **FPGA note:** see `COMMANDS.md`, "Arming, in an FPGA". The helper behind the registers is as above; nothing in the door is software-only.

**`SAVE ... CODE` from ROM addresses, on `c:` and `n:`** (unlike stock tape): the file gets what is paged in while the
tape door runs, the Extension ROM at 0-8191 and the command bank at 8192-16383. Stock tape saves the Home ROM at
8192-16383.

## E4 speed, pictures to `c:` (measured in the simulator by `tests/picture-files.mjs`, frames of 1/60.1145 s)
Mode 3: save 18, load 21; mode 5: save 46, load 48; mode 6: save 89, load 90 frames (about 1.5 s for the biggest). The tape takes 397, 763 and 1,189 s for the same pictures. Busy times are invented. Not tried on a Pi 400.

## E4 and E5 as built, and the differences from the plan (2026-12-04)
- **No new registers.** Pictures, `OPEN #` streams and `MOVE` use the same commands as E3; the command hardware's scratch bytes hold the door mode (0), the saved handle (1), the picture flag (2), saved stream handle (3), opened handle and direction (4, 5), `MOVE`'s state (6-19) and the break mode (21).
- **Handles:** 0-2 for streams and `MOVE` (two at once), 3 for the tape door; `CAT` and `ERASE` take the highest closed one.
- **Names:** `OPEN #` and `MOVE` add `.TAP` when there is no dot, as `SAVE` does (the plan's "as typed" was changed so `ERASE "c:log"` finds the file).
- **Differences from the plan:** the driver raises its own reports (no F0 error path); `OPEN` on a K/S/P stream is J; `NEW` loses unflushed bytes; BREAK sends no ABORT and the caller closes its own handle (one more wait for the part, up to about a second, then ABORT); `MOVE` copies bytes through the data register, with a 256-byte piece path for file to file.
- **Speed:** `PRINT #4` 2,000 characters 112 frames, 16K `MOVE` 8 frames, pictures as in "E4 speed". Busy times are invented. Not tried on a Pi 400.
- **RAM disk `m:` (E6): built as a second volume inside the part** (owner's decision 2026-12-04). Register `$CD`, command 10, a volume in each handle (`hv`), `m:` = a memory disk inside the part (`ramInfo()`, `ramFiles()` for the page), up to 1 MB (`MAX_RAM_KB`); not formatted = no media (error 1); kept over `NEW`; busy times a quarter of `c:`'s (invented). BASIC side and tests: `COMMANDS.md`. FPGA: one register bit and a volume bit per handle; `m:` is RAM in the helper (an outside microcontroller such as an RP2350 (as the TS-Pico uses) or an ESP32; an RP2350 has 520 KB of SRAM (I: not checked against a datasheet), so more than about 256 KB needs QSPI PSRAM; the 1 MB cap is the limit set here). Not designed, nothing measured, not tried on a Pi 400.
