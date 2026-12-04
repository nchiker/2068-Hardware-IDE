# Step E plan: storage (owner's decisions taken 2026-12-04)

**Reviewed by Opus 2026-12-04 (STEP_E_REVIEW.md); all findings applied.**
Drafted by a Sonnet agent for the main session. **Owner's answers are in section 7 (DECIDED); nothing is built yet.** Facts: V = read in code or docs
(file:line given), I = inferred or estimated. Read-only draft: no test, no ROM build was run.
Order after this: tidy-up (done), **E storage**, then motion (two pictures, view offset, sprites) as one run.
The Pi 400 check waits until the machine is feature complete. Everything below is **not tried on a Pi 400**.

## 0. What the owner has already decided
- Storage is **file level** (owner, 2026-11-30; `MACHINE_PLAN.md` 4.8, V): registers `$C0-$CF`; simulator = files kept by
  the browser; Pi 400 = one folder; FPGA = SD card read by a small helper processor, not designed.
- Words `*save` `*load` `*cat` `*erase`; `OPEN #n,"c:name"`; RAM disk = the same words on added memory (4.8, V).
- The `OPEN #` door waits for storage (`MACHINE_PLAN.md` 4.7, V). `*fetch` (4.9) later writes into storage.
- Most people will save pictures through storage; mode 6 tape is about 20 minutes (owner; 1,189 s, `STATUS.md` top, V).
- Rules (`CLAUDE.md`, `STEP_D_RUNBOOK.md` "Rules"): FPGA feasibility; one machine, three forms; each device ships an FPGA
  note, a demo and a speed test; stock ROM never changed; video ROM only at listed patch sites; no build step.

## 1. Big problems, settled
1. **The Z80 never waits for the host (V).** `core/pi-part.js` header: "None of these may wait". `PI_HARDWARE.md` rule 3:
   programs wait on a ready bit. IndexedDB and the Pi bridge are asynchronous, an SD card is slow. So the interface has
   a **BUSY bit** and the part works on a **host that may answer "pending"**. Tests use a host that answers at once and
   a slow one.
2. **Pictures are up to 192K plus records (V, `bank-f1.asm:158-163`).** A register must not hold a 16-bit size. Sizes are
   32-bit; data goes in **256-byte pieces through one data register** (`INIR`/`OTIR`); files are **sequences of tape
   blocks** (each block under 64K, as the built picture code already makes them). No file is read whole by the Z80.
3. **Bank space.** F0 ~1,700, F1 ~900, F2 ~1,350 free (I; code must end at `$2F00`, `gate.inc:5`, V). E needs about
   3,800-5,000 bytes (I, section 5). It does not fit. **A new bank F3 (F4 if F3 fills)**: add the file to `SOURCES`
   (`commands-build.mjs:15`, V); banks are numbered by place in `SOURCES`; names are searched 0 up, first wins (V).
   **Only `tests/commands-more.mjs` assumes a number (V):** the probe order (`:184`), `FARCALL 3` in
   `commands-probe-f2.asm:37`, and "fourteen banks" / `romBanks === 14` (`:200-203`, becomes 15). `channels.mjs:11` is
   fine (`channels-probe.asm:30` uses `BANK`, passed by the build). **Space above the gate** (code from `$3046`) may
   hold F3's code: E0 probes it (section 6) and F3/F4 is **engineering, decided from that probe**, not the owner's.
   Banks that **read the font themselves** keep a copy at `$3D00-$3FFF` (F0: door bytes `$3D00-$3D0F`, font from `$3D10`; F2: from
   `$3D00`; F1 has none; V). F3 only prints through stock, so it needs none: `tests/above-gate.mjs` prints from a bank with `$FF` there in
   modes 0, 2 and 5 and the letters appear (V; mode 5 by pixels). The real limit above the gate is `$3D00`; the owner's limit is `$3C88`.
4. **DMA (roadmap 4b0) is deferred, not dropped** (decision 1). The owner decided 2026-11-30 that DMA is designed before
   storage and shared by storage, sound, network and pictures (`MACHINE_PLAN.md:448`, `STATUS.md:395`, V). Storage does
   not need it: `INIR` moves a byte in 21 T (I): 256 bytes in 5,376 T, 192K in 4.13 M T = 1.17 s at 3.528 MHz (~168 KB/s;
   V by review). With the invented 1,500 T per piece the simulator was expected to show **about 1.5 s** (E1 measured 1.25 s: with two buffers the refill hides behind the `INIR`). The `$C7` stream register is a
   fixed port a later DMA can use as source or target. E7 does not touch 4b0 without the owner's yes.
5. **File format** (decision 2): a stored file is **a tape on disk** (the bytes of a `.TAP`). Header block (type, name,
   length, two parameters), data block, as stock `SAVE` writes. Then (a) the picture code already built for tape is
   reused by changing only where a block goes; (b) a stock program in a `.TAP` file loads with `*load "c:name"`; (c) our
   files open in other emulators (the type-4 picture header is passed by stock `LOAD`, `bank-f1.asm:158`, V). Text
   files made by `OPEN #` are plain bytes, no blocks. The header name inside an `c:` file is the name **without** the
   prefix, so stock `LOAD "x"` from the `.TAP` works. **Limit:** a multi-block `.TAP` (a game) loads only its first
   program with `*load`, unless the EXROM door (decision 7) is taken.
6. **FPGA feasibility is a flag for the owner** (section 3, decision 6). A file system on an FPGA needs a helper with
   firmware. Two forms, same registers: a soft core inside the FPGA, or an outside microcontroller (MiST's helper is an
   ARM outside the FPGA; I, from memory, not checked). Nothing here is designed. The interface is fixed in E1 so that it does not change when the helper is designed.

## 2. The register interface `$C0-$CF` (part bit 7)
`REGISTER_MAP` already lists `7: storage $C0-$CF` (`core/hwregs.js:20`, V). A register claimed twice is refused (V).
A new part `core/storage-part.js`, written like `core/pi-part.js` (V pattern): `{name, bit, registers, read, write, reset}`
and a **host** object behind it. Absent part reads `$C0` = 0 (not fitted); programs ask first.

| Reg | Read | Write |
|---|---|---|
| `$C0` | version (1); 0 = not fitted | - |
| `$C1` | status: b0 BUSY, b1 ERROR, b2 EOF (selected handle), b3 MEDIA present, b4 READ-ONLY, b5 handle OPEN | - |
| `$C2` | last command | **command** (ignored with an ERROR if BUSY) |
| `$C3` | error code (valid while ERROR) | - |
| `$C4` | selected handle 0-3 | select handle (each has two 256-byte buffers, so a refill overlaps the drain) |
| `$C5-$C6` | AVAIL: bytes the program may read, or room it may write, now without waiting (0-256) | - |
| `$C7` | next byte of the selected handle's buffer | next byte into it (**this is the stream register**) |
| `$C8-$CB` | result (32-bit, low first): file size after OPEN, free bytes after INFO | argument (DIR: first entry number) |
| `$CC` | XOR of every byte through `$C7` of the handle (a tape block's checksum) | any write clears it |
| `$CD-$CF` | kept (0) | - |

Commands (`$C2`), each sets BUSY until done, ERROR on failure:
| # | Command | Does |
|---|---|---|
| 1 | OPEN_READ | file name was written through `$C7` (zero end); open it; size in `$C8-$CB`; buffer filled |
| 2 | OPEN_WRITE | create or empty the file |
| 3 | OPEN_APPEND | open at the end |
| 4 | CLOSE | flush and close the handle |
| 5 | FLUSH | write the buffer now (a full buffer flushes by itself) |
| 6 | ERASE | name through `$C7`; delete |
| 7 | DIR | up to 16 entries into the buffer (16 bytes each: 12 name, 4 size), from entry `$C8-$CB`; AVAIL says how many bytes |
| 8 | INFO | free bytes into `$C8-$CB`, MEDIA, READ-ONLY |
| 9 | ABORT | stop what is running (BREAK); handles stay as they were |
| 10-15 | kept | rename, seek and the like come later without changing the rest |

Rules of the stream (I, designed here):
- **Read:** after OPEN the part fills the buffer (BUSY). AVAIL = bytes left in it. Reading `$C7` with AVAIL = 0 is an
  error ("underrun", ERROR set, reads 0). When the last byte is read the part refills at once (BUSY again). EOF is set
  when the file has no more bytes after the buffer; AVAIL 0 and EOF = end of file.
- **Write:** AVAIL = room. A full buffer flushes by itself (BUSY). CLOSE flushes the rest.
- **A bulk copy** is: `n = min(AVAIL, left)`; `INIR`/`OTIR` n bytes with interrupts off; if AVAIL = 0 wait for BUSY = 0
  (checking BREAK, as `STEP_D` rule says long commands must, `COMMANDS.md`, V). 256 bytes never need a wait inside.
- **Errors** (`$C3`): 1 no media/not fitted, 2 not found, 3 bad name, 4 full, 5 read-only, 6 read/write failed, 7 too many
  open (4 handles), 8 underrun, 9 aborted.
- **Names:** exactly **FAT 8.3** (1-8 characters, optional dot and 1-3, `A-Z 0-9 _ -`), case folded to capitals, no
  folders (decision 4). Same in all three forms. `*save` adds `.TAP` only if the base name has 8 or fewer characters
  (else bad name). `DIR` skips host files that do not fit (long names, Mac `._x`). The Files panel import converts a name
  (and says so) or refuses it (decision 10).
- **Reset and `NEW`** (the start-up door resets every part: `core/doors.js:19`, V): close all handles, drop BUSY, clear ERROR.
  Written files are kept; a half-written file is kept **as far as the host flushed it** (per form, section 3).
- **Busy time in the simulator is invented:** open 4,000 T, one 256-byte fill or flush 1,500 T, DIR 4,000 T (named
  constants, marked invented; tests also run with 0 and with a 100x slower host). Not measured on any real card.
- **Interrupts during a transfer:** `DI` across 768 pieces drops most frame interrupts (FRAMES falls behind, as with stock
  tape); keeping them on relies on the rule that interrupt code puts `$27` back. E1 measures both.
- **No card:** the simulator has a Media control (and a test hook) that makes MEDIA 0, so error 1 can be tested.

**Host interface** (no DOM, no network; like `pi-part.js`, V): every call returns a result or `PENDING`; the part asks
again on its next register access or timer tick and shows BUSY meanwhile.
`host.status()`, `host.open(name, mode)`, `host.read(file, n)`, `host.write(file, bytes)`, `host.close(file)`,
`host.erase(name)`, `host.dir(from, n)`, `host.info()`. `createMemoryDisk(files)` is the first host (instant);
`createSlowDisk(...)` and `createFailingDisk(...)` are for tests.

**E1 as built: seven differences from this section (the Opus review of E1; the owner to see; details in `STORAGE.md`).**
1. Error **10 "wrong state"** is added (busy, handle already open or not open, wrong direction, file open for writing, DIR on a file handle).
2. **Error 7 is also given for a handle above 3** (a fifth handle is refused by choosing handle 4).
3. **BUSY also means** "the chosen handle has no data or room and the part is working on it"; a command is still taken then. A command written while a command runs is **ignored with no error** (this section said "with an ERROR").
4. **ERROR is per handle for stream failures** (a failed refill or flush, or ABORT): it shows whenever that handle is chosen, writes to it are refused, CLOSE closes it and reports the error. For commands it stays until the next command is taken.
5. **DIR uses one of the four handles** and keeps it as a listing until CLOSE (a program with four files open cannot list).
6. **Host calls take `now`; `reset()` and `abort()` are optional** in the simulator (required for E2's real hosts); a PENDING call is asked again on a register access and once a frame.
7. **Invented busy times** for close (1,500 T), erase (4,000 T) and info (1,000 T), as the plan gave only open, a piece and DIR.

## 3. What stands behind it in each form
| | Simulator (browser) | Pi 400 | FPGA (not designed) |
|---|---|---|---|
| Host | `createMemoryDisk`: a Map name to bytes, all in memory | the same, with the files read and written through the bridge | SD card (SPI) and a helper processor running FAT |
| Persistence | IndexedDB, **one key per file** (`file:NAME`; `app/store.js:4, 14-25`, V: any key); the host keeps the file in memory and writes its key at CLOSE, FLUSH and ERASE; ask `navigator.storage.persist()`. A `pagehide` write may not finish: a file open then is kept only as far as its last CLOSE or FLUSH | one folder on a **separate small FAT partition** (or a USB drive), mounted writable for the kiosk user with `flush` (decision 8); a PC can copy files in; `--files DIR` overrides | the SD card's root folder (FAT32, 8.3, no sub-folders) |
| Import, export | Files panel: drop files in, a Download and a Delete button each. No zip (no build step) | copy files to the folder with any computer | take the card to any computer |
| Wiring | `app/` builds the part with the memory host, or with the bridge host if `/pi/info` says files are on (as `bridgeInfo()` does for pins, `app/main.js:599`, V) | `tools/pi-bridge.py` gets `GET /pi/files`, `GET/PUT/DELETE /pi/file/NAME` (same `X-TS2068` header rule as `/pi/sync`, V `bridge-host.js:8`); bridge host in `app/` | register block in the main logic, mailbox to the helper |
| Fitted | with the command hardware, no setting (rule: the app does its own setup) | same | optional: `$C0` reads 0 with no card socket |

**Pi bridge rules (I):** names checked by the same rule as the machine's (no `/`, no `..`, no leading dot, 12 characters);
the folder is never left (resolve and compare, as the static server does, V `pi-bridge.py:173`); size limit 16 MB a file;
write to a temporary name, `fsync`, rename (a power cut leaves the old file); the browser reads a file whole at OPEN. A
host flush goes into the host's **memory copy**; the bridge PUT happens only at CLOSE and at an explicit FLUSH command
(a full buffer flushing by itself would PUT a mode-6 picture's growing file about 768 times, each `fsync`ed).
**Why not `/boot/firmware` (review):** it holds the lab, `cmdline.txt` and the kernel (`STATUS.md:142-149`, V), so a power
cut mid-write can damage the FAT that boots the Pi, which breaks "pulling the plug is safe" (`PI_QUICKSTART_PLAN.md:26`);
and the bridge runs as the kiosk user (`pi/labwc/autostart:4`) while the boot partition is probably root-owned (umask 022,
I; `STATUS.md:148`: install needs `sudo`). A damaged files partition cannot stop booting. The card script makes the
partition. Not tried on a Pi 400.

**FPGA note (to ship with E1; nothing designed or measured).**
- *In the FPGA:* the register block above (about 12 registers, a status byte, a XOR byte); **four handles x 2 x 256-byte
  buffers** (2K, one block RAM); a mailbox of command, handle, argument, result between the register block and the
  helper; a reset line.
- *The helper, two options behind the same registers (decision 6):* **(a)** a soft core inside the FPGA (PicoBlaze/6502/Z80
  class, not chosen) with about 8-16K of code and data RAM for firmware doing SD over SPI, FAT32 root folder, 8.3 names,
  read, write, create, delete, directory; **(b)** an outside microcontroller (ESP32 class) doing SD/FAT **and** the Wi-Fi
  that `MACHINE_PLAN.md` 4.9 already plans outside the FPGA, with ready FAT firmware (FatFs-class, permissive licence;
  from memory, not checked). Nothing here is software-only, so feasibility holds either way (I).
- *Outside:* an SD card socket (3.3 V, so no level shifting on the card side), and four to six wires (plus the
  microcontroller in option b).
- *Memory and timing:* the firmware needs a 512-byte sector buffer and a FAT cache (I); SD in SPI mode at 12-25 MHz reads
  a sector in under 1 ms (I, from memory); a 256-byte piece in about 1 ms means 100-250 KB/s, near what `INIR` moves (167 KB/s, I). With one buffer the Z80
  drains 256 bytes in about 1.5 ms, then waits about 1 ms for the refill; two buffers let the refill overlap. The Z80
  may still wait on BUSY, which the design allows.
- *Not designed or unknown:* which helper option; the helper core; the FAT firmware and its licence (a ready one or our own); SDHC and
  SDXC cards, formatting, card removal while open, power cut during a write (the flush at CLOSE is the only safety),
  the helper's access to the RAM chip (none planned: it only sees its own buffers).
- *Alternative, weighed:* a bare SPI register and FAT on the Z80 (DivMMC style). The owner chose file level (4.8). A FAT
  driver would not fit one 3,840-byte bank (I) and the Pi would share a disk image, not a folder (4.8, V).
- **FPGA feasibility is likely but not settled: this goes to the owner as decision 6 before E1 is built.**

## 4. The BASIC side
**Names (owner, 2026-12-04, Next/+3 letters):** `c:NAME` storage, `m:NAME` RAM disk, `t:NAME` tape; no prefix = tape, always
(tape is the default; there is no command to change the default, so old programs behave as before; `*save "name" screen`
stays tape). `t:` is the same as no prefix (the prefix is removed before the tape header is written).
A name without a dot gets `.TAP` from `*save`/`*load`/`*erase`/`*cat`. `OPEN #` takes the name as typed (8.3).

| Typed | Does |
|---|---|
| `*save "c:x"` | the BASIC program and variables (header type 0, as stock `SAVE`) |
| `*save "c:x" LINE n` | the same, autostart at line n |
| `*save "c:x" CODE a,n` | type 3 |
| `*save "c:x" SCREEN$` | type 3, from 16384, 6,912 bytes in every screen mode (`ex.inc:740-742`, V) |
| `*save "c:x" DATA a()` / `a$()` | an array (types 1, 2) |
| `*save "c:x" screen` | the new picture, modes 1-6, the type-4 blocks that `*save "x" screen` writes to tape now (V) |
| `*load "c:x"`, `... CODE [a[,n]]`, `... SCREEN$`, `... DATA a()`, `... screen` | the same ones back |
| `CAT` / `CAT "c:"` / `"m:"` (plain words, decision 17) | list: name and size, the lower screen, "scroll?" as stock; then "free" bytes |
| `ERASE "c:x"` (plain word) | delete |

Syntax is read as stock `SAVE`/`LOAD` read it: a string, then a keyword token (`CODE` `$AF`, `SCREEN$` `$AA`, `LINE`,
`DATA`), then numbers with `TEM6`; the `screen` word as `nameread` does (`bank-f1.asm:197`, V). Every command runs twice
(check, then run) and must read its arguments the same way (`COMMANDS.md` rules, V).
No `VERIFY`, `MERGE`, rename, seek in E (decision 9).

**How it reuses the tape code** (I): the picture code in F1 sends every block through `tapecall` (`bank-f1.asm:273`, V:
A = flag, DE = length, IX = address, carry = done). E adds one switch byte (tape or device). With a device selected,
`tapecall` far-calls F3's `blockout`/`blockin` (this switch stays even with the EXROM door: the door does not act while a bank is shown), which keep the same registers and carry. So the picture code,
the borrowed video slot, the `$48` stepping, BREAK and error clean-up are **unchanged**; only 30-40 bytes go into F1. A block
in a file is `[length+2 (2 bytes)] [flag] [data] [XOR]`, the XOR coming from `$CC` (no Z80 loop). F1's `savecmd` and
`loadcmd` keep their names; for a `c:`/`m:` name with any form other than `screen` they far-call F3 (as D4 handed modes
to F2, V `STATUS.md`). A name with no prefix and any form but `screen` reports "C Nonsense in BASIC" (stock `SAVE` is the
tape word).
**Programs, code, arrays** are new Z80 code in F3 that uses stock's own routines through `CALLSTOCK` (room for a new
program with `INSERT` `$12BB` and `DELREC` `$1750`, `names-stock.inc`, V; variable lookup for arrays), about 1,700 bytes
(I). **Unless the EXROM door below is taken**: then most of it is not needed.
**The EXROM door (decision 7; required E0 study).** Stock `LOAD` calls `R_TAPE` and `SAVE` calls `W_TAPE` by absolute calls
inside the EXROM (`ex.inc:1056, 1229, 1482` and `1807`; labels `:139, 284`; names at `bank-f1.asm:173-174`, `$00FC`,
`$0068`; V). A door there sends `c:` names to the storage part and gives stock `SAVE`, `LOAD`, `VERIFY` and `MERGE` in
every form, and "a file as the tape" (`*tape "c:game"`: a game's
own `LOAD "" CODE` works; esxDOS `.TAP` support is the precedent, I). Stock names hold 10 characters: `c:` plus an 8-character
name fits; storage adds `.TAP` itself. So stock forms give 8-character names, `*save` full 8.3 (I). Cost: FPGA: one more fetch comparator, gated on the
`$F4`/`$FF` state (I); simulator: a door condition `homeIn` lacks (`doors.js:8-9, 32-39`, V), an overlay on the **EXROM
image** (not HOME; `command-hw.js:104-114` patches `map.read[0]` as HOME, V), and the bank must page HOME back into chunk 0
before it uses the gate (the gate has never run with EXROM in chunk 0). E0 builds a probe and reports bytes saved and
risk; the owner decides at G0. It settles open questions 5 and 6 either way.

**Errors, as stock reports only** (the ROM is not changed): not fitted, no media, unknown prefix, 4 open files, wrong
direction = **J Invalid I/O device** (`$12`, `home.inc:3705`, V); bad name or **file not found** = **F Invalid file name**
(`$0E`, `home.inc:2871, 3708`, V; stock has no "not found", I; decision 11: F or R); read error, wrong block type, bad XOR = **R Tape loading error**
(`$1A`, `bank-f1.asm:189`, V); full = **4 Out of memory** (`RST 8` byte `$03`, `home.inc:2854-2858`, V); end of a file under `INPUT #` =
**8 End of file** (byte `$07`, `home.inc:3016`; `ENDOFFILE $11DF`, V); BREAK = **D** (`$0C`, V). Every path leaves first (slot put back, handle closed,
the `tapecall` `.caught` frame, V `bank-f1.asm:273`), then reports.

**`OPEN #n,"c:name"`:** the door at **`$146E`** (stock `RST 8` "invalid I/O device" at the end of `OPCHAN`).
- **Who falls through (V, `home.inc:3699-3703`):** `OPCHAN` does `DEC BC / LD A,B / OR C / JR Z`, so lengths **0 and 2 or
  more** reach `$146E` (`"c:"` and `""` do; `""` has BC = `$FFFF`). The stream pointer then the return address are on the
  stack, DE = the string (`home.inc:3697-3708`; `CHANNELS_REVIEW.md` finding 9).
- **The second way in:** a single unknown letter reaches the same `$146E` through `$1486` (`home.inc:3727`) with an extra
  word on the stack. Two ways to tell them apart. **(a) Recommended:** the hardware notes a fetch at `$146C` and acts at
  `$146E` only if `$146E` is the very next fetch, as `$1A73`/`$1A76` already work (`command-hw.js:69-70`, V): no stack
  guessing and no Z80 bytes. **(b)** bank 0 looks at the top stack word (length 1 against a STRMS pointer >= `$5C10`):
  costs bytes in F0 and trusts a value range.
- **Overlay:** `$146E` is in chunk 0, so a 3-byte `JP $20xx` is shown over `$146E-$1470`, as the close door does
  (`command-hw.js:17-20, 62, 104-114`). The door belongs in `command-hw.js` (parts call `doors.add`; there is no table).
  `RELIED_ON` (`commands-build.mjs:19`) gets `$146E: CF 12 CF 0E`. Bank F0 gets a new fixed entry after `COPY16`
  (`bank-f0.asm` header) and a far call to F3. The command hardware's FPGA note gains one patch address.
- **Exit:** stock continues at `$1461` with HL = the stream pointer and DE = the offset (`home.inc:3687-3690`). The door pops
  the stream pointer and returns with DE set; it must not take `CHANOPEN`'s statement path.
- The door looks at the first two characters: `c:` or `m:` (any case), else it goes on to stock's `RST 8`. It then calls
  `CHANOPEN` (`channels.inc:130`, V) with a channel letter for storage and one for the RAM disk (the builder picks two letters
  not used by stock or by our channels, and records them in `COMMANDS.md`), driver in F3, and the record's two spare bytes = handle and
  direction.
- Direction: a file that exists opens for **input**; one that does not opens **new for output**. `"c:+name"` appends.
  To rewrite, `*erase` first (decision 5). `PRINT #n`/`LIST #n` to an input file, or `INPUT #n`/`INKEY$ #n` on an output
  file: report J.
- **Driver rules** (`channels.inc` header, V): entered with the alternate registers in use and must keep IX, IY and them;
  no `RST $10`; leave before reporting. OPOUT: `out ($C7)` of the character (the part buffers, flushes when full; a full
  buffer waits on BUSY, checking BREAK).
- **Driver error path (new, F0):** drivers cannot report while their bank is in (`channels.inc:9-13`) and `chanout` only
  restores A and clears carry. Extend `chanout`/`chanuse` in F0 so a driver returns "error, code n"; bank 0 leaves, then
  does `RST 8`. This serves `PRINT #` to an input file (J), disk full during the automatic flush, write failed. The F0
  bytes are counted in section 5.
  OPIN: carry and A = a byte; no carry and Z = none yet (BUSY); no carry and NZ = end of file. OPCLOSE: CLOSE command.
- Text is raw bytes: ENTER is 13, no translation. `INPUT #n` reads to ENTER.
- At most **3** such streams plus the one handle for `*save`/`*load` = 4 handles.
- `NEW` closes streams of ours by letter (`CHANSHUT`, V) and resets the part. `*mode 0` with files open: they **stay
  open** (`CHANSHUT` closes one letter; `channels.inc:204-205`, V). `OPEN` on an open stream: **O Invalid stream**
  (`CHANNELS_REVIEW.md` 9).

**RAM disk `m:`** (E6, DECIDED by the owner 2026-12-04, "your recommendations"): **a second volume inside the storage part, not a Z80 driver on added memory.**
- **Volume register `$CD`** (new, in the part's block; it was kept, reading 0): write bit 0 = the volume (0 `c:`, 1 `m:`) for the **next** OPEN, DIR, ERASE, INFO or FORMAT; after
  that command the register goes back to 0, so a program that never touches it sees `c:` as before. Read: bit 0 the volume now chosen, bit 1 `m:` exists (formatted). Each
  open handle remembers the volume it was opened on, so reads, writes, FLUSH and CLOSE need no register. Reset and the start-up door (`NEW`) put it back to 0.
- **Command 10, FORMAT_VOLUME:** size in KB in `$C8-$CB`; `m:` is made empty at that size (0 removes it). Over **1,024 KB (1 MB)**: error 4 (BASIC: **4 Out of memory**). Any `m:` handle open: error 10.
- **The volume is RAM in the helper** (an ESP32-class microcontroller with a few MB, or the bridge/host on the Pi): lost at power-off; **kept over `NEW`**; not in IndexedDB, not in the Pi folder.
  Not formatted (or removed): `m:` has no media, error 1, BASIC **J Invalid I/O device**. Without the storage part `m:` is J too.
- **BASIC:** `FORMAT "m:";n` (n in KB; `FORMAT "m:";0` removes it), `SAVE`/`LOAD`/`VERIFY`/`MERGE` `"m:x"` through the tape door, `OPEN #n,"m:x"`, `CAT "m:"`, `ERASE "m:x"`,
  `MOVE` between `c:` and `m:` both ways and within `m:`, pictures to `m:`. `FORMAT "c:"` stays J (F2). **No `*ramdisk`, and decision 9's "reserved banks" register is NOT needed**: `m:` takes no
  added-memory banks, so a program cannot overwrite it and `$18` is unchanged.
- **Z80 side:** bank 3 sets the volume from the name's prefix (`prefix` notes it, `sendname`, `CAT`'s DIR and INFO write the register): a few sites, no new routing of handle calls.
- **FPGA:** the FPGA side is one register bit and a bit in each handle; the helper holds `m:` in its RAM. Pi 400: the bridge/host keeps it in RAM. Not tried on a Pi 400.
- The earlier plan (a Z80 driver on top banks of added memory, a window chooser, a reserved-banks register, `*ramdisk n`) is withdrawn.
- Handle buffers (3 x 256) live in **bank `$FF00`** of system RAM (a bank number, not an address; `bank-f1.asm:179`,
  `mapper.js:13`, V) at offsets from about 3,200 up; C3 uses up to 32 + 3,073 = 3,105 (V).
- Contents survive `NEW` and reset (V `COMMANDS.md`), are lost at power-off, and are never written to the browser store.
  If F3 would overflow, the RAM disk goes to **F4**.

## 5. Where the code goes
| What | Where | Size (I) |
|---|---|---|
| Register driver, handle and block code (`blockout`, `blockin`, name write, wait with BREAK) | **F3** | ~500 |
| `*save`/`*load` forms: program, LINE, CODE, SCREEN$ (less if the EXROM door is taken) | F3 | ~900 |
| `DATA` arrays (same) | F3 (or F4) | ~400 |
| `*cat`, `*erase`, size and free printing | F3 | ~450 |
| Open door routine and file channel driver | F3 | ~500 |
| RAM disk, `*ramdisk`, slot chooser | F3 if it fits, else F4 | ~1,000 |
| New fixed entry for the `$146E` door, far call to F3 | **F0** | ~30 |
| Driver error path in `chanout`/`chanuse` | **F0** | ~40 |
| Switch in `tapecall`, hand-off from `savecmd`/`loadcmd` (**needed even if the EXROM door is taken**: the door is off while a command bank is shown; E0 review 1) | F1 | ~50 (F1 has ~900) |
| Door in `command-hw.js`, reset and close of the part | `core/` | JS |
Total ~3,800-5,000 against 3,840 per bank. Check at the end of every part with the build's "free bytes" line and stop at
G-gates if a bank is over. **Patch sites in stock ROM: none** (one new **door** at `$146E` in `command-hw.js`, bytes in
`RELIED_ON`; the EXROM door, if taken, adds the `R_TAPE`/`W_TAPE` sites). The video ROM is not touched.

## 6. Parts and gates
Each part: tests in `tests/run.mjs`, one `node` command, the owner's typed keys first (`tests/commands-lib.mjs`: `enter`,
`type`, `chord`) with what the **screen shows** checked (`m.video.frame()` once per reading, a mode-5/6 frame costs a lot,
`STEP_D_RUNBOOK.md`, V); commit when green; never push; the full suite, `rom-compare-video`, `programs` and `bench`
(within 10%) go to a low-cost agent, foreground, one test per call. Builder = Sonnet, main session = Opus checks.
Docs at each part: `MACHINE_PLAN.md` 4.8 "Built ..." note, a new `docs/STORAGE.md` (registers, host interface, formats,
FPGA note), `COMMANDS.md`, `PI_HARDWARE.md` (Storage row), `ACCURACY.md` (all of it **invented hardware**, none documented
or emulator consensus), top of `STATUS.md`, `manual/index.html` (every example typed).

**E0: study and bank (no feature).** (1) Build F3 as an empty bank (header, gate, names `db 0`); fix the three places in
`commands-more.mjs` (section 1.3); the lab's bundled `commands.bin` is 4 banks; measure the dispatcher cost of one more bank
(statement that no bank knows: was 350-2,600 T, `COMMANDS.md` V). (2) **Required study of the EXROM `R_TAPE`/`W_TAPE` door**
(section 4): a probe with the EXROM in chunk 0, the overlay on the EXROM image, HOME paged back before the gate; report bytes
saved against bytes and risk added; go/no-go at G0. (3) Probe the **space above the gate**: code at `$3046` and up, a stock
call from there, an IM 2 vector, PRINT; decide F3/F4 from it. (4) Prove the `$146E` door (option a) with a probe.
(5) Write the decisions taken. **Gate G0:** the owner's answers to section 7; report; Opus review before E1 (ask first).

**E1: the part and the machine-code interface (no BASIC).** `core/storage-part.js`, `createMemoryDisk`, slow and failing
hosts, `REGISTER_MAP` untouched (V), fitted by `fitNewParts` with the command ROM (`core/config.js:115`, V), reset by
the start-up door (`doors.js:4-5, 18, 76`, V). Docs: `STORAGE.md`, FPGA note. **Test** `tests/storage-hw.mjs`: every command and
error; BUSY with slow host; underrun; 4 handles and the 5th; names (bad, case, long); DIR over 40 entries; a 300K file in
256-byte pieces both ways; XOR register; ABORT; `NEW`/reset with open handles; part absent reads 0. No typed BASIC test: **machine-code
exception** (or `RANDOMIZE USR` of the demo). Demo `demos/storage-hw.asm` saves 6,912 bytes and reads them back, and a
no-card case (Media control off, error 1). Both transfer variants (`DI` and interrupts on) are measured. **Speed test** `tests/storage-speed.mjs` (first row): `INIR`
of 192K, in frames, ready to run on a Pi (about 1.5 s expected in the simulator, I; **built: 1.25 s**, the refill hides behind the `INIR`, `STORAGE.md`). **Gate G1:** report; Opus code review recommended (the interface is the base).

**E2: the browser and the Pi.** Persistence in `app/` (IndexedDB, key per file), Files panel (list, Download, Delete, drop to import, name converted or refused (decision 10); one
place: Media, beside tape; `docs/lab-ui-mockup.html` first), `storage.persist()`, the Pi bridge folder and routes
(`tools/pi-bridge.py`), `app` bridge host, `tests/bridge-lib.mjs` reused. **Tests:** `tests/storage-lab.mjs` (page test:
file kept after a reload, import and export bytes equal, a 64 MB cap reports "full", layout tests still pass),
`tests/storage-pi.mjs` (starts the bridge with a temp folder: round trip, `..` and `/` refused, symlink out refused, a
name that is not 8.3 refused, a half-sent PUT leaves the old file, a PUT only at CLOSE/FLUSH). **Gate G2.**

**E3: words for programs, code, screen, cat, erase.** Section 4. **Owner's typed test first:**
`10 PRINT "HI"`, `*save "c:hi"`, `NEW`, `*load "c:hi"`, `RUN` (shows HI), `CAT` (shows `HI.TAP`), `ERASE "c:hi"`, `CAT`
(empty); then `POKE 40000,201`, `*save "c:c" CODE 40000,1`, `POKE 40000,0`, `*load "c:c" CODE`, `PRINT PEEK 40000` (201);
`*save "c:x" LINE 10`; a wrong name (F); `*load "c:none"` (F); no card (J). **Also:** a file `*save` wrote loads with the **stock
`LOAD` from tape** (feed it to `core/tape-deck.js` as a TAP: the proof of decision 2); a stock `.TAP` program loads with
`*load`. Arrays in E3b if bank room is short. **Demo:** extend "Video from BASIC" or add "Files" in `demos/basic-tape.mjs`
(`VIDEO_DEMO` pattern, V; keep `commands-more`'s timing test passing). **Speed test:** `*save`/`*load` 48K CODE and the
stock screen, in frames, against tape (stock tape is about 1.5 minutes for 48K, I). **Gate G3.**

**E4: pictures to storage.** `*save "c:pic" screen` / `*load` in modes 1-6 through the `tapecall` switch. **Typed test first:**
`*mode 5`, `CIRCLE 256,180,150`, `*save "c:pic" screen`, `*mode 0`, `*load "c:pic" screen` (mode 5 and the circle shown,
checked on `m.video.frame()` once), `*cat`. One mode-6 round trip only (Node tape time was 104 s save, 123 s load,
`STATUS.md`, V; expected a few seconds here, I). BREAK during a save; a half-read file; a picture saved in mode 3 loaded
while in mode 5; the file's blocks are the same as the tape blocks (compare with `scld2-tape.mjs`'s decoder, V). **Speed:**
mode 3, 5, 6 save and load, in seconds of simulated time, against tape's 397 / 763 / 1,189 s (V). **Gate G4.**

**E5: `OPEN #n,"c:name"`.** The door and the driver. **Typed test first:** `OPEN #4,"c:log"`, `PRINT #4;"HELLO"`, `CLOSE #4`,
`OPEN #4,"c:log"`, `INPUT #4;a$`, `PRINT a$` (HELLO), `CLOSE #4`; then `LIST #4` of a program into a file and back;
`INPUT #4` at the end (8 End of file); `"c:"`, `""`, `"f"`, `"x"` and `"xy"` all give stock's J or F and `"c:x"` opens;
`OPEN #4,"c:log"` on an open stream gives O Invalid stream; `PRINT #` to an input file gives J (the error path); disk
full during `PRINT #` gives 4; a program that opens 4 files; `NEW` with files open (closed); `*mode 0` with files open
(they stay open); a 100K text file. **Demo:** a "Files" demo that logs lines with `OPEN #` and reads them back.
`tests/channels.mjs` (16, V) must still pass. **Speed:** 2,000 characters `PRINT #4` against `PRINT` to the screen, frames.
**Gate G5.**

**E6: RAM disk (as decided, a second volume in the storage part).** `FORMAT "m:";n`, `m:` for every word and `OPEN #`. Tests: the E3-E5 typed tests with `m:`; two files, erase,
full (4); survives `NEW`; `FORMAT "m:";0` then `SAVE "m:y"` (J); no storage fitted (J). **Demo:** copy a picture `c:`
to `m:` and show it back. **Speed:** the same as E4 on `m:`. **Gate G6.**

**E7: finish.** `*fetch` is not here (4c, own plan). Update the roadmap (4b0 DMA **deferred**, not touched without the owner's yes; 4b done), the manual,
`PI_HARDWARE.md`, the FPGA note final check. Whole suite and program set by the low-cost agent. **Gate G7 (end of E):**
Opus review of the E code (owner's yes first), then the owner decides on motion.

## 7. Decisions (DECIDED by the owner, 2026-12-04: "use the mix: c: m: t:, tape default; rest recommended")
1. **DMA deferred, not dropped** (changes the 2026-11-30 order, owner's yes). Storage does not need it; `$C7` is a fixed port a
   later DMA can use. 4b0 is not touched without the owner's yes.
2. **File format: a file is a tape on disk (`.TAP` blocks).**
3. **Device names: `c:` storage, `m:` RAM disk, `t:` tape; no prefix = tape (the default, not changeable).** As the
   Spectrum Next / +3 letters (from memory, not checked against NextZXOS docs); no default-drive command.
4. **Names: exactly FAT 8.3, capitals, no folders, same in all forms.**
5. **`OPEN #n,"c:name"`: exists = read, new = write, `"c:+name"` appends; at most 3 at once.**
6. **FPGA helper: yes, behind the fixed registers; recommended an outside microcontroller shared with the Wi-Fi of 4.9
   (ready FAT firmware); a soft core in the FPGA stays the other option.** Owner's yes; E1 may be built.
7. **EXROM `R_TAPE`/`W_TAPE` door: GO** (owner, 2026-12-04, given before E0's numbers). E0 still reports bytes and risk; if the
   probe shows a risk the plan did not foresee, the main session stops and asks again.
8. **Pi files: a separate small FAT partition (or a USB drive), writable by the kiosk user, `flush`.**
9. **RAM disk: `m:` is a second volume inside the storage part (volume register `$CD`), made by `FORMAT "m:";n` (KB, 1 MB cap), kept over `NEW`, lost at power-off. No `*ramdisk`, no reserved-banks register (owner, 2026-12-04, "E6 - your recommendations").**
10. **PC files that do not fit 8.3: `DIR` skips them; import converts the name and says so.**
11. **"File not found" = F Invalid file name.**
12. **Left out of E: rename, seek, folders, `*copy`; `VERIFY`, `MERGE` unless decision 7 is taken.**
13. **Storage fitted by default with the `*` commands, no setting.**
    **Push:** the owner said yes to pushing once the full suite passes (2026-12-04).
14. **Bank code above the gate: yes, in `$3046-$3C88`, if E0's probe passes** (owner, 2026-12-04). The gate is `$2F00-$3045`
    and must end on stock's `RET` at `$3045` (`commands-build.mjs:14`, `gate.inc:5`, V); the real rule is "no code over the
    gate". `$3C89-$3CDB` holds stock messages and `$3D00-$3FFF` the font copy in banks that print (V). The build must check
    each bank's upper area against `$3C89`. TS-Pico precedent studied: not the same case (it never pages out chunk 1; it
    pages extra code in chunk 5), so it does not settle this.
15. **Leap's scroll copy in modes 1-2: yes** (mode 0 stays stock byte for byte). A small item before E1, with
    `rom-compare-video` and `programs` still matching stock in mode 0 and a speed number.
16. **Study why mode 2 `DRAW` is 17% slower than stock** (192 against 164 frames, 60 `DRAW`s): yes, read-only, report the
    cause and a fix. **Owner's yes on the fix** (2026-12-04), mode 0 staying stock byte for byte.

17. **Plain `CAT`, `ERASE`, `FORMAT`, `MOVE`; the star words `*cat`/`*erase` are removed** (owner, 2026-12-04). Stock's syntax table
    needs a comma after the first argument (`PACAT $1A16`, `PAERA $1A11`, `PAFORM $1A07`, `PAMOVE $1A0C`: class A or 10, `,`, class 5;
    `home.inc:4912-4930`, V; typed on stock, V: `CAT` and `ERASE "c:hi"` are rejected). **Way chosen (owner, "do your recommendation"):
    catch the syntax error as Interface 1 did:** the hardware notes the read of the word's syntax-table offset (`$1946-$1949`) and, at
    stock's error entry `$0008`, brings the bank in to read and run the whole statement, as door 1 does for `*`. Proven on `CAT` first.
    FPGA: address comparators on reads plus a flag. FORMAT and MOVE: `docs/STEP_E_FORMAT_MOVE.md`.
    **As built (CAT and ERASE, 2026-12-04, `docs/COMMANDS.md` "The plain words"):** the hardware notes a read of `$1946-$1949` (all four words), forgets the note at the next statement (`$1A45`), at reset/NEW
    and when the door acts; at `$0008` with the note set, or at CAT's or ERASE's class-5 routine (`$25C8`, `$25D4`), bank 3 comes in (door 6). The bank finds stock's `ENDBTT` on the stack, finds the
    statement's start by walking the line (E_LINE, or the program line that holds CH_ADD; `:` and `THEN` end a statement, quotes, `$0E` numbers and `REM` are skipped), and runs `cat` or `erase`
    like a `*` command; FORMAT, MOVE and other statements are handed back to stock exactly. `*cat` and `*erase` are removed. Proven: direct, in a program line, with other statements, after `THEN`. Not tried on a Pi 400.

**Engineering, not the owner's** (decided in the plan or by E0): new bank F3/F4 (from the above-gate probe); the way in to
`$146E` (option a); per-file IndexedDB keys; the host flush pattern; the driver error path in F0; two buffers per handle;
the slot chooser.

## 8. Open questions
1. Which FPGA helper (decision 6) and which FAT firmware (licence).
2. Browser limits: IndexedDB quota on the Pi's Chromium; whether `storage.persist()` is granted; private windows.
3. The files partition on the Pi: size, mount options, and whether a power cut still hurts it (not tried on a Pi 400).
4. Does a PC copying files into the Pi folder while the lab runs need a rescan? (Plan: DIR reads the folder every time.)
5. How stock `LOAD` of a program from a running BASIC program continues (NXTLIN, autostart): settled by the E0 door study.
6. A `.TAP` with several programs: settled by the E0 door study (limit in section 1.5 if the door is not taken).
(Arrays or programs over 64K are a **stock limit**, not a question: `MACHINE_PLAN.md` 4.2.)

## 9. Risks and what an Opus review should check
- **Register protocol races:** BUSY set before the command is seen; AVAIL stale after a refill; underrun reads; `$27`
  selection kept across `INIR` while an IM 2 handler changes it (`DI` around pieces; the rule that interrupt code puts `$27`
  back, `MACHINE_PLAN.md` section 3, V).
- **Stuck BUSY:** a host that never answers; BREAK during the wait; `NEW` mid-command; the ABORT path.
- **Clean-up on every error path:** borrowed slot, `$48` stepped, handle open, `ERRSP` frame, the open door's extra stack word.
- **The `$146E` door:** both ways in; lengths 0, 1, 2; a first letter other than `f`/`d`; the exit at `$1461`;
  an open on a stream already in use; `OPEN` run while the video ROM or a cartridge shows (door conditions).
- **Loading a program while a program runs:** room, `VARS`, `E_LINE`, the running line pointer.
- **Names:** path escape in the bridge (`..`, `/`, symlinks, `%2e`), case clashes, the 12-character limit equal in browser,
  bridge and any FPGA; FAT-illegal characters; 8.3 exactly.
- **The file format claim:** a stock `LOAD` really loads what `*save` wrote; our type-4 header does not upset a stock
  tape loader; a mode-6 file is not truncated by 16-bit lengths (32-bit sizes everywhere in the part, 16-bit only in blocks).
- **Bank room:** each part's build line; F3 near `$2F00`; the three `commands-more` places; F0's new bytes.
- **Honesty of speed numbers:** all invented busy times; nothing measured on a Pi 400 or an SD card; the first 192K
  figure is `INIR` arithmetic (I), to be confirmed by the E1 speed test.
- **FPGA claims:** helper (both options), firmware, 8 buffers, SD timing are stated as not designed.

## 10. Before building (for the builder, after the owner's answers)
- Read: `STEP_D_RUNBOOK.md` "Rules" and "Gate report", `CHANNELS_REVIEW.md` findings 8-9 and 13, `core/pi-part.js`,
  `core/hwregs.js`, `core/doors.js`, `core/command-hw.js`, `rom-ext/commands/channels.inc`, `bank-f1.asm` 150-330 and 419-827, `lib.inc`, `window.inc`,
  `app/store.js`, `app/bridge-host.js`, `tools/pi-bridge.py`, `tests/commands-lib.mjs`, `tests/channels.mjs`, `tests/bridge-lib.mjs`.
- Rule: new code that replaces old code removes the old copy in the same step (`STEP_D_RUNBOOK.md` tidy-up, V).
- Stop and report (runbook rule 6) when a decision would change, FPGA feasibility is unclear, a stock ROM fact is not in the
  Technical Manual or the disassembly, `rom-compare-video` or `programs` stop matching stock, `bench` slows over 10%,
  a test fails after two tries, or this plan disagrees with the code.
- Gate report as the runbook: what was built, test results, speed numbers and how measured, differences, commit hashes (not pushed).

## 11. E0 results (built 2026-12-04 by a Sonnet builder; V = run in a test, I = inferred or read in code)
Not tried on a Pi 400. Nothing here is a feature: the probes are test assets (`tests/`). Mode 0 stayed stock.

**E0.1 Bank F3 (empty).** `rom-ext/commands/bank-f3.asm` (header, gate, `names: db 0`, `STOCKSUBS`); `SOURCES` has it; the lab's
`roms/commands.bin` is **4 banks** (32,768 bytes). The three places in `commands-more.mjs` and `commands-probe-f2.asm` are fixed (the
probe banks are now 4 and 5; `FARCALL 4`; "fifteen banks", `romBanks === 15`). Build line: **free bytes before the gate F0 1,756,
F1 896, F2 1,348, F3 3,765** (V). **Dispatcher cost of one more bank:** unknown `*` statements 5,531 -> 5,724 (`*dir`), 5,543 -> 5,714
(`*`), 5,656 -> 5,845, 5,604 -> 5,796, 5,646 -> 5,844 T: **about 196 T for an empty bank** (the measured spread 171-198 is noise around it; counting the gate's loop gives 196, I; about 55 us at 3.5 MHz). A bank with names adds more: the name scan, about 30-40 T per letter compared (I); measure again after E. `tests/commands.mjs` now uses the unknown name `*zzq` (it was `*dir`, which storage may use); a statement that does not
start with `*` stays at 350 T (V, `tests/commands.mjs`). The "350-2,600" figure in `COMMANDS.md` was out of date (corrected).

**E0.2 The EXROM `R_TAPE`/`W_TAPE` door: it works (V).** `tests/e0-doors.mjs` + `tests/commands-probe-doors.asm`. The test's own device
(the code `command-hw.js` would gain) notes a fetch at `$0068` (W_TAPE) or `$00FC` (R_TAPE) with `$F4` bit 0 set, the EXROM signal on and
no cartridge in chunk 0 (V: `memory.f4`, `signals.exrom`, `exCart`), puts `JP $2100/$2103` over those bytes **in the EXROM image** (the copy
of whatever chunk 0 shows) and shows the probe bank over slot 1. The bank: `DI`; `IN A,($F4)`; clears bit 0 so **HOME is in chunk 0**; uses
the gate (a `CALLSTOCK`) and works; puts `$F4` back; leaves.
- **Typed, with real keys:** `SAVE "c:zz" CODE 40000,10` finishes "0 OK": the door saw the header (type 3, name `c:zz      `, length 10,
  start 40000) and the data block (flag `$FF`, DE = 10 and the bytes; the check byte is the door's to make). `LOAD "c:zz" CODE 40000`
  prints "Bytes: c:zz", "0 OK", and the 10 bytes the door supplied are in memory. In pass-on mode stock's own `SAVE "zz"` ran through the
  door and wrote the tape, "0 OK" (V). Afterwards `$F4` = 0 and no bank is shown.
- **Facts the study found (V unless marked):**
  1. The gate's `leave` ends at `POP AF : RET` at **`$0A00`, in chunk 0**: with the EXROM there it is the wrong bytes. So the bank must page HOME
     back in chunk 0 before any gate use (done above), and must exit **with `$F4` restored before the last gate write**, by a way out that
     does not go through `$0A00`: jump to **`LEAVEAT-6`** (the gate's `ld a,LEAVEREG` inside `leave`; no gate change, bytes identical in every
     bank) with the target on top of the stack; the next fetch is stock's `RET` at `$3045`. A is lost on that way (flags are kept): pass-on
     does stock's `EX AF,AF'` first. (HL too: the door sets its target by HL, so for W_TAPE the bank does the `LD HL` last.)
  2. Pass-on must do the overwritten instructions itself: W_TAPE `LD HL,W_BORD : PUSH HL`, the half-cycle count, then go on at `$0077`; R_TAPE
     `INC D : EX AF,AF' : DEC D`, go on at `$00FF`.
  3. Handled calls return to **`W_BORD` (`$00E5`)** with carry set (as stock does: border, `EI`, key check). **W_BORD gives "D BREAK" if
     SPACE is down** (stock's own rule; seen when a test key was still held): a real door takes time, so this is rare, I.
  4. Interrupts: the door `DI`s as its first instruction. Stock has **9 instructions** before its `DI` in W_TAPE (`$0068-$007A`, data path) and 3 in R_TAPE. Whether interrupts are on at `$0068` was not checked (I): if they are, one can be taken at the patched `JP`, but stock's own window is longer, so the door adds no new exposure. A hardware option is to hold back INT until the target fetch.
  5. `$F4` reads back what was written (Technical Manual 2.1.13.5 R/W, ACCURACY.md; V). The FPGA needs it readable too (it is).
- **Cost (bytes):** the probe's door code is 131 (write) + 134 (read) bytes, most of it logging and fake data. Measured pieces: pass-on 31 / 19,
  page HOME back + restore 14, exit 7. **Estimate (I): the real door glue is 120-160 bytes in F0 or F3** (entry, name test `c:`/`m:`,
  page back, far-call to F3's `blockout`/`blockin`, exit) plus three `JP` entries in F0 (9 bytes), the hardware (JS) and `RELIED_ON` bytes for
  `$0068` and `$00FC` (in the EXROM image, not HOME: the check needs the EXROM). **Saved (I): about 1,700 bytes of Z80 for program, LINE, CODE,
  SCREEN$ and DATA. The F1 `tapecall` switch (~50) is NOT saved (review 1)**; stock's own `SAVE`, `LOAD`, `VERIFY`, `MERGE` then work for `c:` and `m:` names,
  and a file as the tape (`*tape`) is possible. **Net about 1,550 bytes less Z80 (I); two more watched addresses in the FPGA** (compare on M1 at
  `$0068` and `$00FC`, gated on `$F4` bit 0 and the EXROM signal; I, not designed).
- **Risks:** (a) not run: types 0 (program), 1-2 (arrays), `VERIFY`, `MERGE`, a name of `c:` plus 8 characters, `LOAD ""` with a file as the tape
  (all the same call; I); (b) BREAK key rule above; (c) the door must keep the chosen register as `command-hw.js` does (`inside`/`saved`; the test
  device did not); (d) **found by the Opus review (V):** F1's own `tapecall` calls W_TAPE with F1 shown; a door that fires then shows its own bank over F1 and the machine resets. **The door acts only when `$F4` is exactly 1 and no command bank is shown** (`mapper.command === null`; one more input to the FPGA comparator); `tests/e0-doors.mjs` now types `*save "one" screen` with the door fitted and it ends "0 OK" (V; it resets without the guard, V). F1 keeps its own `c:`/`m:` switch; (e) the end of
  a file under `LOAD` has no tape equivalent: the door has to raise a report (R), I. **Nothing found that changes decision 7 (GO).**
- **Open question 5 (V by code, I by test):** `LOAD` of a program from a running program continues exactly as with tape: the door only supplies
  blocks to stock's own code (`NXTLIN`, autostart, `VARS` are stock's). Nothing of ours to build. Not run with a program.
- **Open question 6 (I, code read at `ex.inc:1042-1060`):** stock `LOAD` reads headers in a loop (`JR NC,A_04D6`, "Program: name" for a
  mismatch). A door that serves the blocks of a `.TAP` file in order, answers carry-reset when the block's flag differs from the one asked,
  and carry-set for a match, gives **multi-block `.TAP` files exactly as tape does**; nothing extra to build. The E0 probe served one header
  and one data block; a several-block file was not run.

**E0.3 The space above the gate: it works (V).** `tests/above-gate.mjs` + `tests/commands-probe-above.asm` (a 5th bank). Code at `$3050` runs; a
stock call (`CALLSTOCK`) from there returns to the right place; `PRINT` through stock from there shows its letters (after stock's stream select,
`CHOOSESTREAM` with A = 2: the upper screen); a routine whose last byte (a `RET`) is at `$3C88` runs and returns; the same in modes 2 and 5 (V); **IM 2** with the vector table in RAM and the
handler at `$3131` in the bank ran for every interrupt (3 of 3 `HALT`s) and the command ended with "0 OK". So **the probe passes**; nothing was
moved. **Why `$2F00`:** nothing in the code or git history says. `55ac2a7` (the commit that made the gate, 2026-11-30) has no message about it; the
gate has "the same bytes at the same addresses in every bank, checked by the build", and the build's check compares only the gate's bytes. I think
it was a safe round address with room (I). **Build check (proposed, review 5):** `ASSERT $ <= $3C89` after each bank's upper code (the owner's limit; it
leaves stock's messages at `$3C89-$3CDB` alone); code must not overlap the
gate (`$2F00-$3045`, `gateend`). A byte test cannot tell code from filler (sjasmplus fills gaps with 0 and code may hold `$FF`), so the build checks
instead: bytes `$3C89-$3CFF` are `$FF` in every bank; `$3D10-$3FFF` in F0 and `$3D00-$3FFF` in F2 equal the stock font (and F0's `$3D00-$3D0F` are its
door bytes); in the other banks `$3D00-$3FFF` are `$FF`. Print the free bytes above the gate beside the existing line. An IM 2 handler in a
bank runs only while that bank is shown (a handler reached during a stock call runs stock bytes): the same rule as any bank code (I).

**E0.4 The `$146E` door, option (a): it works (V).** Same test. The device notes a fetch at `$146C`, forgets it at `$1472` (the `JR Z` taken) and
acts at `$146E` only when `$146E` is the next fetch, with `JP $2106` over `$146E-$1470` (HOME image). The bank: `OPEN #5,"c:x"` and `"C:HELLO"` open
(the door calls `CHANOPEN` on stream 5 with a driver, returns to `$1461` with HL = the stream entry and DE = its new offset; `PRINT #5;"QR"` reaches
the driver as Q R ENTER, `CLOSE #5` tells it); lengths **0, 2, 3+** reach the door (`""`, `"c:"`, `"xy"`, `"c:x"`: door entered, counted); lengths **1**
(`"c"`, `"x"`, which come in by `$1486`) do **not** reach the door; every other name goes on to stock's own `RST 8` and gives "J Invalid I/O
device" (the bank passes on with `GOSTOCK $146E`). The stream pointer on the stack at the door is >= `$5C10`. No stack guessing, no bytes of Z80 for
the way in. FPGA: three watched addresses, one 3-byte patch (as the close door). **Not run:** an open on a stream already in use, the video ROM or a
cartridge in chunk 0 (door conditions, `homeIn`).

**E0 review fixes (`STEP_E0_REVIEW.md`, all ten taken; 2026-12-04).**
- **1 (V):** the door acts only with `$F4 == 1` and no command bank shown; F1 keeps its `tapecall` switch (sections 4, 5 and 11 corrected); new check in `e0-doors`.
- **2 (design, E1/E3 test):** the real door enters through `command-hw.js`'s `enter()` (a new `DOOR.tape`), so `saved` keeps the program's chosen register and the
  bank's leave restores it. The test device does not (V: `OUT 39,5`, door `SAVE`, `IN 39` gave 49). **E1/E3 test:** `OUT 39,5`, `SAVE "c:zz"`, `LOAD "c:zz"`, `IN 39` reads 5.
- **3:** the pass-on check now decodes the tape W_TAPE's pass-on wrote (19-byte header, 12-byte data block, XORs right) and `LOAD`s it back through R_TAPE's pass-on (V). E1/E3 keep both.
- **4 (design for E3):** inside the door HOME is in chunk 0 and interrupts are off. A report (`RST 8`: end of file, storage error, BREAK in the BUSY wait) must be raised only
  after `$F4` (and `$FF`) are put back and with interrupts on (the state `W_BORD` is in when it raises BREAK), or the door returns carry-reset and stock says "R Tape loading
  error". The door keeps "the last header was `c:`" for the data block that follows: **clear that "block pending" state on every header, on any error (the `$0055` door) and
  on reset/`NEW`**, or a BREAK between header and data sends the next tape block to the file. Tests: end of file under `LOAD`, BREAK during the wait, then a tape `SAVE`.
- **5, 6, 7, 9, 10:** build check, dispatcher cost, interrupt count, numbers (19 bytes, `$3C88` `RET`, `$5C20` stream pointer, I marks) and the mode 2 and 5 print: done above and in the tests.


## 12. E2 results (built 2026-12-04 by a Sonnet builder; V = run in a test)
Details and the six differences are in `STORAGE.md`, "E2 as built". In short: the Media place is a **new fifth tab** (the page had no tape place); the part got an optional **`host.flush`** call
(E1 core change, 3 checks) so only the FLUSH command keeps a file; the bridge folder is **off unless `--files DIR`** and the kiosk autostart is **not changed**; no card script exists, the partition steps are in `PI_HARDWARE.md`. Tests: `storage-pi` 53, `storage-lab` 30 (V). **Not tried on a Pi 400.**

## 13. E3-E5 as built (2026-12-04, Sonnet builder; reviewed by Opus, `STEP_E3_E5_REVIEW.md`, all findings fixed)
- **E3:** tape door (W_TAPE/R_TAPE with arming), plain `CAT`/`ERASE` through the syntax-error door (decision 17 as built: the bank takes a statement only when stock refused it, or at run time through the class 5 routines), `*tape`. `io-cat-syntax-bare` is the one allowed rom-compare difference (owner approved).
- **E4:** pictures to `c:` through F1's `tapecall` switch; real tape kept only for mode 1 in `scld2-tape` (owner's decision).
- **E5:** `OPEN #` door at `$146E` (door 7), the F3 driver `strdrv` (reports raised from bank 3, so the planned F0 error path was not built), `MOVE` (door 6, above the gate; `FORMAT` came with E6). Names get `.TAP`. Differences from the plan and the numbers are in `COMMANDS.md` and `STORAGE.md`.
- **Section 7 decisions:** 1-17 held; decision 14 (code above the gate) is used (F3 above-gate code: `MOVE`, hidden-number strip). The planned section-5 sizes were not exceeded: F3 free below the gate 472, above about 1,900.
- **E6 (RAM disk `m:`, `FORMAT "m:";n`): built (2026-12-04), as the owner decided: a second volume inside the storage part** (section 4; volume register `$CD`, command 10, 1 MB cap, KB units). No `*ramdisk`, no reserved-banks register (decision 9 changed). `ram-disk` 47, `storage-hw` 155, `picture-files` 31; speed in `COMMANDS.md`. Bank free bytes: below the gate F0 1756, F1 498, F2 1348, F3 237; above 3139, 3139, 3139, 2037. The helper is an outside microcontroller such as an RP2350 (as the TS-Pico uses) or an ESP32; an `m:` above about 256 KB on an RP2350 needs PSRAM (I, not checked against a datasheet). Not tried on a Pi 400.
- **E7:** documents done (this file, `COMMANDS.md`, `STORAGE.md`, `MACHINE_PLAN.md` 4.8, `ACCURACY.md`, `PI_HARDWARE.md`, the manual); roadmap: 4b0 DMA deferred and not touched, 4b built apart from E6.
