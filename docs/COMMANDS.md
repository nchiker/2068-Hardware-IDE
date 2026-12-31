# The `*` commands (ROM plan step 4, built 2026-11-30)

New BASIC commands with the **stock ROM unchanged**. In the lab: **ROM → Classic + * commands** (it adds memory
and the SCLD 2 by itself). Design: `FOUNDATIONS.md`. **[T]** = tested in the simulator. The lab has run on a
Pi 400, and Classic + * commands runs on the FPGA board (Tang Nano 20K; `FPGA_PROGRESS.md`). A feature is not tried on a Pi 400 unless its section says so.

## The commands
| Command | Does | Bank |
|---|---|---|
| `*PUT n` | copy the stock screen (6,912 bytes) into added-memory bank n (by the DMA since step M) | 0 |
| `*GET n` | bring it back. A bank `*PUT` has not filled: "8 End of file", nothing changed | 0 |
| `*FILL n` | fill the screen's colour bytes with n (a small command the tests use) | 0 |
| `*MODE m` | the screen: 0 stock, 1 = 256x192 in 16 colours, 2 = in 256, 3-4 = text in 64x24, 5-6 = text in 64x48 (step D2). Both screens are cleared | 1 |
| `*PALETTE c,r,g,b` | colour c := red, green, blue | 1 |

- `*MODE` and `*PALETTE` are SCLD 2 plan **step A** (`SCLD2_PLAN.md`, built 2026-11-30). `*ERASE` is gone (`CLS` does
  it) and `*COLOUR` is now `*PALETTE`.
- **In modes 1 and 2 BASIC works as it always does [T, `tests/scld2-watch.mjs`]:** the chip draws what the stock ROM
  writes to its screen. Typing, `PRINT`, reports, colours, `FLASH`, `PLOT`, `DRAW`, `CIRCLE`, `POKE`, and reading
  back with `PEEK`, `SCREEN$`, `ATTR`, `POINT`. 64 columns and new drawing words are later steps. Other stock video
  modes are not followed.
- **No colour clash in modes 1 and 2 [T, `tests/scld2-tell.mjs`, `tests/scld2-colours.mjs`]:** each letter and each
  `PLOT`/`DRAW`/`CIRCLE` pixel keeps its own colours (steps B and C1). `INK` and `PAPER` take 0-15 in mode 1 and 0-255
  in mode 2 (8 and 9 are plain colours; above the range: "K Invalid colour"); `BRIGHT 1` turns 0-7 into 8-15. A colour
  statement on its own after `PRINT #n;` goes to the main screen. `POINT`, `ATTR`, `SCREEN$` and `PEEK` read stock
  memory, which holds the low three bits of each colour.
- **Modes 3-6 from BASIC (step D2) [T, `tests/scld2-text64.mjs`]:** `*MODE 3`-`6` (limit 7; `*save`/`*load` screen work in 3-6 since step D4). `PRINT`, `LIST`, `INPUT`, the editor, reports
  and "scroll?" work in 64x24 (modes 3, 4) and 64x48 (modes 5, 6): the video ROM shows a screen bank for that size.
  `AT` counts 64 columns and 24 or 48 rows (the lower screen is 2 lines). `BRIGHT 8`/`FLASH 8` keep the cell's own flag. Machine code
  that calls the ROM's routines (`SCRL1`, `SET_AT` and the like) gets the current mode's size, but a routine that returns
  a screen address (`DF_CC`, `CL_SET`'s result) gives a cell index (row x 64 + column) in modes 3-6, not an address.
  **The lower screen stays at the bottom when the upper screen scrolls**; in stock (mode 0) text printed with `PRINT #1`
  climbs into the upper screen with it.
- **Graphics in modes 3-6 (step D3) [T, `tests/scld2-draw64.mjs`]:** `PLOT`, `DRAW`, `CIRCLE`, `POINT`, `ATTR` and `SCREEN$` work on the
  whole picture: x 0-511, y (from the bottom) 0-175 in modes 3 and 4, 0-367 in modes 5 and 6; outside that is report B. The
  numbers are 9 bits: the low byte is stock's `COORDS`, bit 8 of x and y is in chip register `$5D`. A `DRAW` that runs off the
  picture draws the part on it, leaves `COORDS` as stock does (left, right: the last point drawn; top, bottom: the first point
  outside, y = 176 or 368 above, 511 below, wrapping at 512 as stock's wraps at 256) and reports B. The same figures drawn by
  stock in mode 0 and by modes 3-6 are pixel for pixel the same. `POINT`, `ATTR` and `SCREEN$` ask the chip; `ATTR` keeps the low 3
  bits of ink and paper; cells are 0-63 by 0-23 or 0-47 (else B). `*box` and `*copy` take 16-bit numbers in modes 3-6 (0-65535,
  clipped to the picture, the lower screen's 16 lines never drawn on, no stock memory written). **Limits:** machine code that
  calls `PLOTBC`/`DRAWLN` through the Extension ROM's table stays 8-bit; a program that `POKE`s `COORDS` leaves `$5D` as it was; `INK`/`PAPER`
  8 and 9 are plain colours (as in modes 1 and 2). Not tried on a Pi 400. Speed: `tests/scld2-draw64-speed.mjs`
  (a `DRAW` loop takes 62 frames in mode 5 against 164 in mode 0; `CIRCLE`, which is mostly floating-point sums, 1252 against 1287).
  **COPY** (screen to printer) prints stock memory, which holds none of the 64-column text; the printer stays 32
  columns wide (`LPRINT` is as stock).
- They replace `MOVE "put"/"get"`, `FORMAT "mode"/"colour"` and `ERASE "screen"` of the changed ROM
  (`EXTENSION_ROM.md`, now history). Those words behave as stock again.
- **Writing them:** `*` (Symbol Shift + B; on a PC just type `*`), then the name **letter by letter**, in capitals
  or small letters. **A name BASIC accepts is stored and listed in capitals** (`*FILL 40`; owner's wish,
  2026-11-30): the gate changes it while the typed line is checked, before it is stored; the length is unchanged.
  A running program is never changed, so small letters from a tape stay and still run. Unknown names stay as typed. The name ends at the first character that is not a letter. At the start of a statement only,
  also after `:` and `THEN`. Numbers may be any BASIC expressions.
- **Reports are stock's:** a line that is wrong is refused when typed; "B Integer out of range" for a value over 255
  or a mode over 2; "J Invalid I/O device" if the machine cannot do it (bank not fitted, no SCLD 2). `*get` can report "8 End of file".
- Without the command hardware, stock refuses these lines when typed. A stored one lists, and reports "Nonsense"
  when run.

## Files on `c:` (step E3, built 2026-12-04)
Stock `SAVE`, `LOAD`, `VERIFY` and `MERGE` work on a name that starts `c:` (a file on the storage part, `STORAGE.md`), with every form stock has
(`CODE`, `SCREEN$`, `LINE`, `DATA`). `c:hi` is `HI.TAP`; a name with a dot (`c:game.tap`) is taken as typed; up to 8 letters after `c:`. A file is a tape on
disk (`.TAP` blocks), so a file stock `SAVE` wrote loads with stock `LOAD` from a tape deck and a stock .TAP loads with `LOAD "c:name"`. A file of several
blocks is read as a tape (`LOAD "c:game"` then the game's own `LOAD ""` takes the next blocks); `*tape` lets go of it. `t:` is the tape (the prefix comes off the name);
no prefix is the tape and cannot be changed; `m:` is the RAM disk (E6, below). **[T]** `tests/tape-door.mjs` (62 checks).
| Word | Does |
|---|---|
| `CAT` or `CAT "c:"` | the files: name and size, "scroll?" as stock, then the free bytes (stock's own word, see "The plain words") |
| `ERASE "c:name"` | delete a file (**F** if there is none) (stock's own word) |
| `*tape` | let go of a file that is acting as the tape |
| `*exit` | back to the board's menu, as S1 held 2 s (register `$0A`); the browser lab resets instead. **J** on a machine without it. It does not ask, and does not close files: save and `CLOSE #` first. **[T `tests/exit-cmd.mjs`]** |
| `*speed n` | the CPU at n times stock: 1, 2, 4 or 8, up to the speed chosen in the app; no number: back to it (step H) | 3 |
- **Reports:** F no such file or a bad name; J no card, or `m:` not made; R end of the file under `LOAD`; D `BREAK` (a file saved so far is kept, closed, as written: a header and part of a data block; stated, not a whole tape); 4 full.
- **How:** the Extension ROM's own tape routines (W_TAPE `$0068`, R_TAPE `$00FC`) are the door; bank 3 does the file work. The door acts **only for a `c:`, `t:` or `m:` name** (armed, below) or while
  it is serving a file as the tape; any other name runs stock's code with no change at all (0 T-states, no stack writes: all 26 programs of `tests/programs.mjs` match).
- **No "Start tape" and no wait for `c:`:** two more doors skip stock's prompt and key wait (`$086B`) and its 1 s wait between header and data (`$0898`), for an armed `c:` save only. A `t:` or no-prefix `SAVE` still asks.
- **Known limits:** a name that begins `c:` but fails before the tape routine (a bad `CODE` argument) leaves the flag armed until the next `SAVE`/`LOAD`/`VERIFY`/`MERGE` or `NEW`; the bank decides by the header's name, so this only costs time (a direct W_TAPE/R_TAPE call goes through the door, and the bank passes it on to stock). A file left as the tape after a partly read game stays until `*tape`, `NEW`, or the next header. A header served and then an error or a new statement (BREAK, `4 Out of memory`) makes the pending-block state stale (mode 4): the next tape call closes the file and starts afresh (the file stays open until then). While the mode is not 0 every tape call goes through the door, a little slower than stock, until a header clears it.
- **Speed (`tests/tape-door-speed.mjs`):** `SAVE "c:big48" CODE 16384,49152` 28.4 frames (0.5 s); 6,912-byte screen 8 frames; `LOAD` of 35K 24.2 frames, the screen 9.8; the tape takes about 17,700 frames (294 s) for 48K. Busy times are invented.
- **Arming, in an FPGA:** stock's `SLVM` (`$01AB`) clears a flag; the name copy `LDIR` at `$0236` (EXROM, `$F4 = 1`) makes the hardware latch the data of the first memory read after each of its first two fetches (the `LDIR` is fetched again for every byte; an interrupt between two steps runs other code whose reads are not latched, because the latch re-arms only at the next fetch of `$0236`; a data-bus latch and a 2-bit counter), and a comparator sets the flag to c, t, m, w or n when they are a letter and `:`; the fetch at `$0238` ends the watch. The tape door's two addresses and the two skip addresses fire only when the flag is set or the door's mode byte is not 0, with `$F4 = 1`, the EXROM signal on, no bank shown and the expected EXROM bytes. About 7 more address comparators, a latch, a counter, a 3-bit flag (none, c, t, m, w, n), two more 3-byte patches. The door's mode byte (byte 0 of the 256-byte scratch RAM in the simulator) would be a register of its own or a shadow copy in an FPGA, because comparators need it at once; modes 1 and 3 become 4 (stale) at a fetch of `$1A45` or `$0055`. The check of the expected Extension ROM bytes is a simulator safety (an FPGA's Extension ROM is fixed). Not designed or measured. Not tried on a Pi 400.

## E4 and E5 as built: pictures, `OPEN #`, `MOVE` (2026-12-04) **[T `tests/picture-files.mjs` 26, `tests/open-files.mjs` 53]**
- **Pictures to `c:` (E4).** `*save "c:name" screen` and `*load "c:name" screen` (modes 1-6) write and read the same blocks as the tape (a `.TAP` file) through F1's `tapecall` switch
  (the command hardware's byte 2 says a file is the target) and bank 3's `picopen`/`picout`/`picin`. A file with a foreign block first loads (the block is skipped). Mode 3, 5, 6 save 18/46/89 frames, load 21/48/90
  (tape: 397, 763, 1,189 s). Real tape is kept for mode 1 in `tests/scld2-tape.mjs`; `TAPE_MODES=2,3,6` runs the others on tape.
- **`OPEN #n,"c:name"` (E5).** Reads the file if it exists, else makes it; `"c:+name"` appends. Names are as everywhere in E (8.3, `.TAP` added when there is no dot: `c:log` is `LOG.TAP`).
  `PRINT #n`, `INPUT #n`, `LIST #n`, `CLOSE #n` work; `INPUT #` at the end gives stock's **8 End of file**; the wrong direction is **J**; `OPEN` on an open stream is stock's **O**; a full disk is **4**;
  a fourth file is **J** (handles 0-2 for streams, 3 is the tape door's); `OPEN` on a stream open to K, S or P is **J** (stock would reopen it). Channel letter `F`; the driver is bank 3's `strdrv` (it raises its own
  reports after the gate leaves: the plan's F0 "error, code n" path was not built). `NEW` closes the handle and loses what was not yet flushed; `*mode` with files open leaves them open; `LIST #n` stores keyword tokens, not text.
  Names of length 0 or 2 and over go through the door, one-letter names do not (stock's J). No `c:` name: stock's J.
- **Printing to a file (step S1) [T `tests/print-file.mjs`, `tests/link.mjs`].** `OPEN #3,"c:+log"` (also `m:`, and `n:2`) is
  taken while stream 3 is still on the printer; `LPRINT` and `LLIST` then go there, and `CLOSE #3` writes the file and
  gives the printer back. While stream 3 is on the printer, `OPEN #3,"c:log"` and `"c:+log"` both open for writing (appended; made if missing), never for reading, so `LPRINT` is never **J** on a second run. **Close it**
  (`NEW` leaves 0 bytes). An error or `CLEAR` leaves it open. The file holds 2068 codes (keywords one byte, `TAB` three,
  ENTER 13), not PC text. `COPY` still goes to the printer. It uses one of the three file streams. Streams 0-2, and
  stream 3 after `OPEN #3,"s"`, stay **J**. 100 lines of 19 characters to `m:`: 117 frames (about 19.5 ms a line,
  simulator). Not tried on a Pi 400.
- **`MOVE` (E5).** `MOVE "c:a" TO "c:b"`, `MOVE "c:a" TO #n`, `MOVE #n TO "c:b"`, `MOVE #n TO #m` copy until the end of the source; onto a file that exists replaces it; tape and `t:` are **J**; a closed stream is **O**;
  a stream over 15 is **B**; an incomplete `MOVE` (no `TO`) is stock's own error, cursor and all. Stock refuses these (its syntax wants a comma), so they come by the plain words' error door. File to file goes 256
  bytes at a time (one at a time when the machine stack is deep); the rest one byte at a time. A `MOVE` that fails leaves the destination file as it was. 16K `c:` to `c:` takes 8 frames; 2,000 characters by `PRINT #4` take 112 frames (the screen 386).
- **BREAK** for streams, `CAT` and `MOVE` is stock's (CAPS SHIFT + SPACE); the tape door keeps SPACE alone (as stock's tape routines). A BREAK does not send ABORT (that drops every handle's work): the failing call closes its own handle after the part finishes.
- **Door 7 (the `OPEN` door), in an FPGA (not designed or measured):** a fetch comparator at `$146C` sets a one-bit note, one at `$1472` clears it, and a fetch at `$146E` with the note set shows three bytes of ours (`JP` into bank 3) and switches the bank in; the bytes at
  `$146C-$1471` are checked by the build (`RELIED_ON`). Three comparators, one bit, one more 3-byte patch. Outside parts: none. `MOVE` adds nothing (the plain words' door).
- **Door 6 and the plain words** are described above; **door table** (`core/command-hw.js`): 1 statement (a `*` word), 2 stock (return), 3 channel (`chanout`/`chanin`), 4 close, 5 tape, 6 words (`CAT`, `ERASE`, `MOVE`), 7 `OPEN`.
- **Review fixes (`STEP_E3_E5_REVIEW.md`):** plain words strip stock's hidden number copies before reading again; a header followed by a new statement or an error makes the pending-block state stale (mode 4); `CAT` reads a page into a stack buffer and closes before printing
  (so "scroll?" answered N leaves nothing open); a tape-door failure clears the Extension ROM select; arming takes one read for each fetch of the name-copy `LDIR`; BREAK as above.
- **RAM disk `m:` (E6), as built (2026-12-04; owner's decision: a second volume inside the storage part, not a Z80 driver on added memory).** `FORMAT "m:";n` makes `m:` empty, **n in KB**, at most **1,024 (1 MB)**; past that **4 Out of memory**; `FORMAT "m:";0` removes it. `FORMAT "c:"` is stock's (nothing of ours: `FORMAT "c:"` alone is stock's syntax error, `FORMAT "c:";n` and `FORMAT "t:";n` are **J**; the comma forms `FORMAT "m:",n` and `FORMAT "c:",n` are stock's **J** too, as on a stock machine); a negative or over-65,535 n is **B**; an `m:` file open: **J**. `m:` takes every word that takes `c:`: `SAVE`/`LOAD`/`VERIFY`/`MERGE` (the tape door; no "Start tape" prompt), `OPEN #n,"m:x"` (with `+` to append), `CAT "m:"` (lists `m:` and its free bytes), `ERASE "m:x"`, `MOVE` between `c:` and `m:` both ways and inside `m:`, pictures (`*save "m:p" screen`). Names are 8.3 with `.TAP` added, as on `c:`; the same name may exist on both. **Not made (never formatted, or `FORMAT "m:";0`): J Invalid I/O device** (the part's error 1, no media), the same as no card; **no storage part: J**. `m:` is RAM in the part: empty at power-off, **kept over `NEW`**, not in IndexedDB or the Pi's folder. No `*ramdisk`, no reserved-banks register, no added-memory banks used (so `$18` and `*put` are not touched). **How:** a volume register `$CD` in the part (write bit 0 = 0 `c:` / 1 `m:` for the next OPEN, DIR, ERASE or INFO; then it is 0 again; CLOSE, FLUSH, ABORT and FORMAT do not use or clear it), each open handle remembers its volume, command 10 FORMAT_VOLUME (`STORAGE.md`). Bank 3 notes the volume in `prefix` (a state byte, index 22) and writes the register in `sendname` and for `CAT`'s DIR and INFO; bank F1's device byte is 2 for `m:`; `FORMAT` is a word of the plain-words door (token `$D0`, as `MOVE`). **Tests:** `tests/ram-disk.mjs` 47 checks (the owner's typed test first: `FORMAT "m:";64`, `SAVE "m:x" CODE 16384,6912`, `CAT "m:"`, `MOVE "m:x" TO "c:x"`, `LOAD "m:x" CODE`, `ERASE "m:x"`, `FORMAT "m:";0`, `SAVE "m:y"` = J), `storage-hw` 155, `picture-files` 31, the Files demo. **Speed** (`tests/ram-disk-speed.mjs`, frames of 1/60.1145 s, invented busy times, m: pieces a quarter of c:'s): SAVE 48K CODE 45 to `m:` and 45 to `c:`; LOAD 32K 30 from `m:` and 36 from `c:` (48K about 45 and 54, scaled); MOVE 48K 69 frames for c: to m:, m: to c:, m: to m: and c: to c: (the Z80's byte loop sets it, not the part). **FPGA and Pi 400 (not designed, nothing measured):** the FPGA side is one register bit (`$CD` bit 0) and a volume bit in each of the four handles; `m:` itself is RAM in the helper, an outside microcontroller such as an RP2350 (as the TS-Pico uses) or an ESP32. The helper's RAM sets the size: an RP2350 has 520 KB of SRAM (I: not checked against a datasheet), so an `m:` above about 256 KB needs QSPI PSRAM on the helper (I); an ESP32 class part with PSRAM holds the 1 MB cap. On a Pi 400 the bridge/host keeps `m:` in RAM. Not tried on a Pi 400.

## The web, `w:` (step N2, built 2026-12-08) **[T `tests/web.mjs`, `tests/net-part.mjs`, `tests/web-lab.mjs`]**
`OPEN #n,"w:host/path"`, `INPUT #`, `MOVE` from it; every other use of `w:` is J. Bank F4 (the fifth) holds the driver. The words, the switch, the address rules and the FPGA note: `NETWORK.md`. Bank code that must tidy up when stock raises an
error uses `TRAPERR` (`lib.inc`): `ERR_SP` points at a frame that returns through door 2.

## Other machines, `n:` (step N3, built 2026-12-08) **[T `tests/link.mjs`, `tests/link-lab.mjs`]**
`CAT "n:"`, `OPEN #n,"n:2"`, `SAVE`/`LOAD`/`VERIFY`/`MERGE "n:2"`, `MOVE "c:x" TO "n:2"`, `FORMAT "n:";5`. The words and
rules are in `NETWORK.md`. Bank F3 reads them and bank F4 does them. The routines that make a `.TAP` file into a tape
(header, data, skip, verify) are one copy, `rom-ext/commands/tapefile.inc`, assembled into F3 for `c:`/`m:` and into F4
for `n:` with that part's data and XOR registers.

**`INKEY$ #n` on `n:` and `w:` (step S1)** gives `""` at once when nothing has come, one character a call otherwise
(an empty one costs about 0.3 ms more than `LET k$=""`, simulator). An end mark read this way gives `""` and is used up. `INPUT #` and `MOVE` wait as
before. The driver knows `INPUT` by `FLAGX` bit 5 and the editor's address (`$0BE5`) on top of the error stack. Not
tried on a Pi 400.

## The plain words CAT and ERASE (step E3, last part; owner's decision 17, 2026-12-04) **[T `tests/plain-words.mjs`, 35 checks]**
`CAT`, `CAT "c:"`, `ERASE "c:name"` or `ERASE "c:"+a$` typed as they are (no `*`, no comma), alone, in a program line, in a line of several statements, after
`THEN`. The `*cat` and `*erase` words are gone. `MOVE` (E5) and `FORMAT "m:";n` (E6) use the same door; other `FORMAT` forms stay stock's.
- **Why a door:** stock's syntax table needs a comma after the first argument (`PACAT $1A16`, `PAERA $1A11`, `PAFORM $1A07`, `PAMOVE $1A0C`: class A or 10, `,`, class 5;
  `home.inc:4912-4930`): plain `CAT` and `ERASE "c:hi"` are refused on stock when typed (V). Interface 1's way is used: catch the syntax error.
- **The hardware** notes a memory **read** (not a fetch) of a word's offset in the keyword table, `$1946` CAT, `$1947` FORMAT, `$1948` MOVE, `$1949` ERASE (stock reads
  one once a statement, `LD C,(HL)` at `$1A7B`). The note is forgotten at the next statement (a fetch at `$1A45`), at reset and `NEW`, and when a door acts. If stock reaches
  its error entry `$0008` with the note set, or CAT's or ERASE's own class-5 routine (`$25C8`, `$25D4`: a statement that had the comma and a second argument), **bank 3** comes in (door 6, `DOOR.words`):
  the three bytes at `$0008` read `JP $2015`, or over the bank at `$25C8` / `$25D4` read `JP $2018` / `JP $201B`, until the fetch from there (the close and tape doors work the same way). Doors count only with
  HOME in both 16K halves. Without our hardware: stock exactly.
- **The bank reads and runs the whole statement** (as door 1 does for `*`; checking a line and running it both): it finds (1) stock's `ENDBTT` word on the stack, the first one above the
  error (stock pushes it at the start of every statement; 24 words searched; the stack is cut back to it), (2) the statement's start: the line is E_LINE to WORKSP (a typed program line begins with its number, skipped) or
  the program line that holds CH_ADD (found by walking PROG with the line lengths); the statements of the line are walked with a small scanner (`:` and `THEN` end one; quotes are skipped;
  the five bytes after `$0E` are a hidden number; `REM` runs to the end of the line) until the one that holds CH_ADD, the place stock was at. If its word is not CAT or ERASE
  (FORMAT, MOVE, or a statement that only read `$1946` as data, such as `PRINT PEEK 6470` that then failed) the bank hands the error back to stock exactly as the gate's `pass` does (the same screen as stock
  [T]). If it is ours, CH_ADD is put after the word, the calculator's stack is reset (`X_CALC`), and `cat` / `erase` run as a `*` command does (`ends`: syntax mode returns to stock's `ENDTEM`).
- **Forms:** `CAT` and `CAT "c:"` list; `ERASE "c:name"` deletes. A number, a second argument (`CAT "c:",1`), nothing after `ERASE`: refused when typed (C Nonsense in BASIC, the `?` cursor), or at run time. `CAT "m:"` lists `m:` (J if not made); no prefix: J. No storage fitted: J. Not found, bad name: F.
  An error inside the expression (`ERASE "c:"+b$`, b$ not defined) is stock's own.
- **Known limits:** a program that reads `$1946-$1949` and then fails with an error in the same statement goes through the bank's check and on to stock (same report; the extra time was not measured).
  The bank cannot see the statement if its line is in neither E_LINE nor the program (a line run by `VAL$` is not a statement), then C Nonsense. Not tried on a Pi 400.
- **In an FPGA (command hardware; not designed or measured):** four address comparators on **reads** (`$1946-$1949`: one 14-bit match with the low two bits ignored) setting a one-bit flag, cleared by a fetch comparator at `$1A45`, by reset, and by the door;
  at `$0008` (an address the part already patches for door 1) and at the two class-5 addresses a fetch with the flag set shows three bytes of ours (`JP` into bank 3) and switches the bank in. That is
  two more fetch comparators, one read comparator, one flag, two more 3-byte patches; the byte patterns are checked by the build (`RELIED_ON`: `$1946` the four offsets, `$1A45`, `$25C8`, `$25D4`, `$134E`). The read comparator is new (every earlier door watched fetches only).
  Outside parts: none. Memory: bank 3's 300 bytes of code. Timing: the note is set a few instructions before it is used.

## Motion: two pictures, the camera, sprites (step F, built 2026-12-04) **[T `tests/scld2-pictures.mjs` 23, `tests/scld2-offset.mjs` 21, `tests/scld2-sprites.mjs` 50, `tests/motion-words.mjs` 79, `tests/motion.mjs` 11, `tests/manual-motion.mjs` 52 lines]**
**On the FPGA (Tang Nano 20K, SCLD 2 rest R1):** the two pictures, the camera, FLASH and sprites are built, and the `*` words above run with Classic + * commands (`*hit` answers too, from the download of 2026-12-28; `FPGA_PROGRESS.md`). In the FPGA: six block RAMs of cell records, a latch at line 39 and a few small adders. Outside: the second 192K of the SDRAM's video memory. Compared with the simulator on the bench; on the board the demo `demos/scld2-flip.tap` runs with no late lines, its pictures not yet seen on a monitor. Figures: `fpga/figures/scld2-connected.md`. Not tried on a Pi 400.

All but `*sprites` in bank F0 above the gate (`rom-ext/commands/bank-f0.asm`); each needs mode 1-6, else **J Invalid I/O device** (a number out of range is **B**). Syntax and examples: `manual/index.html`, "Motion".
| Word | Does |
|---|---|
| `*draw p` | BASIC, the stock view and the drawing words draw on picture p (0 or 1). Marked cells go to the old picture first |
| `*show p` | picture p is shown from line 39 of the next frame; returns after the flip, at once if p is shown |
| `*flip` | show the drawn picture, draw on the other, wait for the flip; if drawn = shown only switches drawing. It sets "with flip" (`$64` bit 2): `*camera`, `*sprite`, `*hide` then show in the frame of the next `*flip`'s picture, never before it; `*draw`, `*show`, `*mode` and every report clear it (programs using only `*draw`/`*show` keep their timing) |
| `*camera x,y` | the bottom left of the drawing area shows picture point x,y (PLOT-style), wrapping; the lower band stays; x -32768..32767, y -32767..32767 (the chip takes -y, which does not fit for -32768: B) |
| `*sprite n,x,y[,p[,f]]` | sprite n (0-63) at screen point x,y (bottom left pixel), shape p (left out: shape and mirror stay), f 0-3; shows the sprites |
| `*sprites s()[,f]` | row i of number array s (n rows, 1-64) drives sprite f+i-1: 2 columns x,y (placed only), 4 or more x,y,dx,dy (moved, bounced, written back, placed) |
| `*hide n` | sprite n not shown, the rest kept |
| `*shape p,x,y` | shape p (0-255) from the 16 x 16 pixels at PLOT point x,y of the drawn picture (chip command 11) |
| `*touch a[,b]` | 64 bytes at a (23756 up, 64 below 65536: above the 2068's system variables, which end at STRMN `$5CCB`): bit 0 touched a sprite, bit 1 touched the picture, since last asked, then cleared; b sets the background colour |
| `*hit a,n,m` | 1 at a if sprites n and m (both shown) overlap now, from the records as last written (question `$84`), else 0 |
| `*copy x,y,w,h,tx,ty,p` | the existing `*copy` taking the box from picture p |
**`*sprites` (step P, built 2026-12-08) [T `tests/sprites-words.mjs`, `tests/sprites-speed.mjs`, `tests/motion.mjs`].** Bank F2 above the gate (`rom-ext/commands/sprites.inc`; `findvar` also gives the dimensions, in IX). Shape, mirroring and the visible flag stay (a sprite `*sprite` never set stays hidden; its row still moves); the sprites are shown (`$64`), go is off while the records are written and set once at the end, so all change in one frame, and with `*flip` as `*sprite` does. x, y as `*sprite` has them. A fraction is floor(v+0.5), as `*sprite` rounds it (-2.5 gives -2); with 4 or more columns the whole number is written back (plain zero, never with the sign byte), with 2 the array is not written. **Bounce** (4 or more columns): new x = x+dx; below 0 gives 0 and +|dx|, above W-16 gives W-16 and -|dx| (W 256 in modes 1-2, 512 in 3-6; y the same with L-16, L 176 or 368); on an edge is not past it. So a sprite outside snaps to the edge unless its step brings it inside. **Reports:** J mode 0 or no SCLD 2; 2 no such number array; 3 not two dimensions, 1 or 3 columns, over 64 rows, f+n over 64; B f over 63, x or y outside -32768..32767, dx or dy outside -255..255 (after rounding). Mode, then every row, is checked before anything is written. Both number forms are converted in the bank (stock's calculator is not called). `BREAK` is not looked for inside the statement; being long, it makes a program with its own IM 2 handler more likely to fail (the limit below). Records go through `$60`/`$61`: write 4 bytes, read 4. **Waiting for line 39 (2026-12-28, `sprwait.inc`; also `*sprite` and `*hide`):** go is off while records are written, which drops a change the chip has not yet taken. So if a change made in an **earlier frame** is still waiting and this frame has not reached line 39 (where the chip takes it), the statement first waits for that line (at most 39 lines, about 2.5 ms), also after `*flip`, which returns before line 39. Loops with `PAUSE` or `*flip` therefore show their passes. A change made earlier in the same frame is not waited for, so the statements of one pass are shown together. The frame is noted in the spare byte 6 of sprite 63's record. **Not covered:** a statement that starts after line 39 while a change waits, and runs past the next line 39, still drops that change (its own, newer records show a frame later); a loop with neither `PAUSE` nor `*flip` can show fewer of its passes for that reason.
**Speed** (simulator, frames of 1/60 s for one statement, `tests/sprites-speed.mjs`; not tried on a Pi 400):

| Rows of x,y,dx,dy | 1x | 4x | 8x |
|---|---|---|---|
| 16, whole numbers | 1.05 | 0.28 | 0.10 |
| 64, whole numbers | 3.41 | 0.94 | 0.47 |
| 16, all fractions | 2.41 | 0.66 | 0.40 |
| 64, all fractions | 8.54 | 2.28 | 1.19 |

A moving table pays for its fractions once (the rows come back whole); a 2-column table of fractions pays each statement. Against it, moving and placing 64 in BASIC without the edge tests: 170 frames at 1x (`STEP_P_PLAN.md`). **FPGA and Pi 400:** no new hardware; it is Z80 code in the command ROM using the sprite registers of step F. Nothing new to build in either; not tried on a Pi 400.
**How it works.** `$46` shown and `$47` drawn (picture p is video banks 24 x p up; banks 48-55 hold 256 shapes of 256 bytes, banks 56-63 are kept). `$46`, the view offset `$68-$6B` and the sprite registers are latched at line 39 of each frame; the offset values commit on their high bytes. Records go live at the latch only when `$64` bit 1 (go) is set, and the copy clears it, so each `*sprite` statement is all or none. The video ROM's report path (`$0EC8`) puts drawn := shown in modes 1-6 at every report, and after a report that is not "0 OK" (ERR_NR not `$FF`: an error, BREAK, STOP) writes `$64` := 0, so sprites go off. Touches are found by a pass in the chip's `tick()` at each frame end from the live records and the picture shown, so the answers do not depend on painting; they lag a `*sprite` by up to two frames (`PAUSE 3` before `*touch`).
**As built, against `STEP_F_PLAN.md`:** a typed `*sprite` stays after "0 OK" (sprites off only for real reports); `*hide n` replaces the one-number `*sprite n`; `*sprite` and `*hide` write the record by reading it back through `$60`/`$61` and writing it again; a `*load screen` of the mode already set does not clear (the other picture stays) but closes windows and puts the lower screen back; `*copy ...,p` in modes 1-2 with p not the drawn picture makes the copy in the chip only (stock memory holds the drawn picture; `POINT` does not see it), with p equal to the drawn picture it is the plain copy; a held stock write when `$47` changes is drawn into the old picture.
**Stated limits.** `INPUT` with drawn not equal to shown: the prompt is on the picture not shown (nothing reports; the same for the "scroll?" prompt of a long `PRINT`, which waits for a key with nothing on the screen); say `*show` for the drawn picture, or `*draw` for the shown one, first. The picture wraps at 176 and 368 lines, which do not divide 65536, so a very large `*camera` y wraps evenly only inside -32767..32767. A sprite line holds 16 sprites, counted by y range, lowest numbers first. After a report (BREAK, an error) the sprites are off and `*hide` alone does not bring them back, only the next `*sprite` does. A report that comes just after a `*sprite`, before the next frame, puts the sprites off before that change is shown (a report writes `$64` := 0, step F's rule); the change is not lost: the record is kept and shows with the next `*sprite`, which brings the sprites back (the chip copies all 64 records). Met more often since step G, as statements are faster. A command bank is over slot 1 for 56-69% of the time of a `*` loop (28-42% before step G), so a program's own IM 2 handler that calls stock code in `$2000-$3FFF` is met about twice as often: an old limit. A shape is picture memory: `*save screen` does not keep it. Sprites and the second picture have not been checked against anything real: all of it is invented.
**Speed (Node, `tests/fast-speed.mjs`, `tests/motion-speed.mjs`, `node tests/bench.mjs --scld2`; not tried on a Pi 400).** Step G made the `*` statements cheaper: banks F0 and F2 read a number written in the program (digits, its hidden copy, then `,` `:` or ENTER) and take or stack a whole number without stock's calculator, and F0 searches the hot words first (sprite, hide, touch, hit, camera, draw, show, flip, shape). Measured in one loop (mode 2, 200 passes, whole frames) as what the statement adds to a pass, against a `LET` in the same loop (before step G -> now): `*draw 0` 2.5 -> 1.5 ms, `*show 0` (already shown) 2.6 -> 1.6, `*hide 0` 3.1 -> 1.3, `*camera i,0` 4.6 -> 2.8, `*hit 60000,0,1` 6.4 -> 2.2, `*touch 60000` 6.9 -> 3.0, `*sprite 0,5,50,0` 9.9 -> 2.8, `*sprite 0,i,50,0` 10.1 -> 3.9 ms; a `LET a=1` adds 2.2 and `LET a=i+50+0+1` 5.7. **A number written another way goes the slow way** (the same result, about 3,000 T-states, nearly 1 ms, more for each such number): a space after it (`*sprite 0 ,5,6`), a sign (`-5`), a bracket, an operator (`*sprite 0,i+1,6`) and a variable; so does a typed line's first pass (the line is checked before it runs). F1's and F3's words (`*mode`, `*palette`, `*save`, `*load`, `*scroll`... in F1, the file words in F3) keep stock's slow reading. A statement the banks do not know costs about 9,239 T-states to reach stock's report with four banks (`*zzq`, V, typed). The Step G results are in `STEP_G_PLAN.md` section 11. 50 `*show` pairs take 99 frames (one frame a flip). Chip work in Node, mode 6 frame (1.9 ms): with offset 1.35, 16 sprites 2.2, 64 sprites 3.1; the touch pass 0.8 ms (64 sprites); copying picture to picture 0.57 ms real, 13.5 ms of invented engine time. The demo "Motion" (lab, Demos; `demos/motion.bas`, rebuilt in the demo remake) goes round its loop (one `*FLIP` a pass) 12 times a second (V, Node, 120 frames of the loop; the old demo did 3.8): names used every pass are defined first (BASIC walks the variable list), a `FOR` counts the camera, `@touch(0)` and one `IF` test the touch (step K; the same 12 a second as `*touch` and `PEEK`); the rest is stock BASIC (`INKEY$`, `IF`, `LET`), see `STEP_G_PLAN.md` section 11. If you BREAK it and type a long line, the lower screen grows over the bottom row of the picture and stock blanks it (the wall) on the picture then shown: keep lines typed after BREAK short, or `GO TO 50` to draw the wall again.
**How long a drawing command takes (owner's decision 2026-12-05, `FPGA_ARCHITECTURE.md` 8.1 and 8.2; V in the simulator, C and I for hardware; not tried on a Pi 400).** The engine is busy for the RAM slots a command takes (one slot = one access to one 16-bit word of the picture), at one invented rate of 14 million slots a second (2.016 ticks a slot), the same in every mode and at every CPU speed. Whole-picture `*box`/`CLS`: mode 6 7.0 ms (was 14.0), mode 2 1.8 ms (3.5), mode 5 3.5 ms (14.0), mode 1 0.9 ms; whole-picture `*copy`: mode 6 14.0 ms (same), mode 5 7.0 ms (14.0), mode 2 3.5 ms; a letter 2.3 us in mode 2, 1.1 us in mode 5, 4.6 us with OVER (all 4.6 us before). The touch and screen questions take no time; the overlap question is charged the shape words it reads. **The watch's redraw of the stock screen is engine time too**: 16, 32, 32, 64, 64, 128 slots a marked cell in modes 1-6, charged when the cells are drawn (before a command, at the frame's flush): a whole stock screen rewritten is 1.8 ms in mode 2 and 7.0 ms in mode 6, 20 changed cells 0.04 and 0.18 ms. A `*MODE`, a view change or turning the watch on redraws the whole stock view, so a command written right after `*MODE 6` waits up to 7 ms (1.8 ms in mode 2) for it. A program that polls the busy bit or writes a register sees it. Tested by `tests/engine-time.mjs`.
**How it could be built in an FPGA (not designed or measured).** In the FPGA: the shown and drawn picture bits (a +24 add on the bank number), the line-39 latch (a compare on the line counter), two 16-bit offset registers with wrap counters, a line comparator for the fixed band, a second 9,216-byte record RAM, sprite records (64 x 8 live and 64 x 8 shadow: 1K block RAM), a scanner that picks up to 16 sprites for the next line (64 comparisons in a line time), a line buffer fed from shape memory that keeps the sprite number of each pixel (6 bits), the touch logic (two 64-bit registers cleared on read, a compare with `$63`), the frame and line counters. Outside: the RAM chip that holds the 512K. Memory and timing: 8.1 MB/s of sprite fetch on top of the display; in modes 5-6 the scan and fetch must finish in one output line (about 896 clocks). Unknown: whether the scan fits beside the display fetch on the chosen RAM, the arbitration with the engine and the processor, the cost of the second record RAM on the chosen FPGA. The simulator's touch pass counts a pixel drawn on the shown picture after line 39 at the next frame; a chip would check each pixel as displayed. Not designed or measured. Not tried on a Pi 400.

## The SCLD 2's drawing commands (lab only; no `*` words yet) **[T `tests/scld2-draw.mjs`, `tests/scld2-draw-demo.mjs`, demo "Drawing"]**
The chip in the lab (`$40` = 3) draws with the colour rule, turns boxes over, fills areas (`FILL`, command 12), writes a row of text from a chip font
(command 13) and draws circles (command 14). **BASIC has no words for these yet**: a machine-code program uses the registers in
`SCLD2_REGISTERS.md`, "Drawing commands". The demo "Drawing" (`demos/scld2-draw.asm`, SPACE goes on) shows each, with its time. Not in the FPGA,
not tried on a Pi 400.

## `*speed` and the slow door (step H, built 2026-12-05) **[T `tests/speed-cmd.mjs` 18, `tests/slow-door.mjs` 34, `tests/speed-regs.mjs` 39, demo "Speed"]**
- `*speed 1`, `2`, `4` or `8` writes register `$08` (0 to 3). `*speed` alone goes back to the speed chosen in the app (reads `$09`). A number above
  the app's speed is the app's speed, silently (a program written for 8x still runs on a 2x machine). Any other number: "B Integer out of range".
  `NEW` puts the speed back to the app's speed. Word in bank F3, searched after the hot words. `*speed` gives no value: read the speed with
  `@speed` ("The `@` functions"), or the register with `OUT 39,8: PRINT IN 47` (0 to 3; 0 while a tape plays).
- **The slow door:** stock code that is timed by T-states runs at 1x whatever the speed, so `BEEP`, the key click, SAVE, LOAD, VERIFY, MERGE and the key
  delays sound and write as on a 2068: `BEEP 1,0` is the same note at every `*speed`. **A program's own timing loops run fast:** a limit, stated
  (a turbo loader, a music routine timed by `DEC BC`, a game's delay loop). Interrupts, `PAUSE` and `FRAMES` stay stock (frame-timed).
  Ranges in `HARDWARE_CONTROL.md`.
- The loop the owner's test times: `10 POKE 23672,0: FOR i=1 TO 500: NEXT i: PRINT PEEK 23672`: 156 frames at `*speed 1`, 23 at `*speed 8` with an 8x
  panel (6.8 times, not 8: a variable in RAM at `$4000-$7FFF` waits for the video chip at any speed).
- Written once in `core/hwregs.js`; nothing in the bank depends on timing.

## `*sound` and the second AY (step I, built 2026-12-06) **[T `tests/sound-cmd.mjs` 39, `tests/sound2.mjs` 33, `tests/sound2-mix.mjs` 10, demo "Two chips"]**
Invented. A second AY-3-8912 comes with the `*` commands (`$04` bit 2). The stock AY, `SOUND`, `STICK` and the joysticks are unchanged.
- `*sound chip,register,value[;register,value]...`, the pairs written as `SOUND` writes them, in order: `*sound 2,0,254;1,0;7,62;8,15`. Chip 1 is the stock AY, chip 2
  the new one. Chip 1 or 2, register 0-15, value 0-255, else **B Integer out of range**; pairs before the bad one have been written.
  **`*sound` is stricter than `SOUND`**, which reports no B for these: it writes the low byte of a value up to 65535 (`SOUND 8,-1` writes 1) and
  accepts a register 16. So a `SOUND` line turned into `*sound 1,...` may stop with B.
  Word in bank F2. A number followed by `;` is read the slow way (about 1 ms each, `STEP_G_PLAN.md`).
- Machine code: the second AY's register r is hardware register `$80+r` (`OUT 39,128+r: OUT 47,v`; `IN 47` reads it back). `$90-$9F` are kept. `$27`
  reads back, so an interrupt music player can save it and put it back; the stock AY's `$F5` cannot be read. Its port A has nothing on it (reads `$FF`
  as an input); register 15 reads `$FF`.
- **Quiet:** every report (`0 OK`, errors, `STOP`, `BREAK`) writes register 7 = `$FF` on the second chip, as stock does on its own (so a
  `*sound` typed on its own line is heard only while that line runs). `ON ERR` trapping an error is no report: neither chip is touched. **An envelope
  wave** (volume on the envelope, a repeating shape, tone and noise off) is not stopped by register 7, so it goes on after a report on both chips.
- **`NEW`** (and start-up) silences both: the second chip's mixer off and volumes 0. The stock chip is touched only if it is sounding, so boot and an
  idle `NEW` write exactly what stock writes: then its tone and noise bits are set (port A stays an input) and a channel on the envelope has its volume set to 0.
  A channel on the envelope counts even if a one-shot envelope has already died away: `NEW` then writes where stock would not, with nothing audible changed.
- **In the app** the second chip's A, B, C are added to the first chip's: same places (mono or stereo), same level, limited to full scale (it can only
  clip when both chips are loud at once).
- **Speed** (`tests/sound2-speed.mjs`, Node, video not painted): the second chip costs this computer about 0.13-0.17 ms a frame of 16.6. Not tried on
  a Pi 400; sound over HDMI there is untested.
- **FPGA:** `FPGA_ARCHITECTURE.md` 3.8.

## `*dma`, the block copier (step M, built 2026-12-07) **[T `tests/dma-words.mjs`, `tests/dma.mjs`]**
Invented (`DMA.md`). `*dma sbank,saddress,tbank,taddress,length` copies, or fills, without the processor's loop. Word in bank F2.

| Bank | Means | Address |
|---|---|---|
| 255 | the 2068's own memory (not what is paged over it) | 16384-65535 |
| 0-223 | added memory bank, as `*put` counts | 0-65535, counting on into the following banks |
| 256-319 | video memory bank 0-63 (picture 0 starts at 256, picture 1 at 280) | 0-65535, the same way |
| 254 | fill, source only | the byte, 0-255 |

- `length` 0-65535. `*dma 255,16384,0,0,6912` keeps the screen in bank 0; `*dma 0,0,255,16384,6912` brings it back;
  `*dma 254,255,255,16384,2048` fills the top third. Overlapping copies come out right. Nothing wraps.
- **B Integer out of range:** a bank code or number outside the table (254 as a target, an address in 255 below 16384,
  a fill byte over 255, a length over 65535), or a range that runs past the end of its memory.
  **J Invalid I/O device:** the start is in memory that is not fitted (on 128K, `*dma 254,0,15,8192,0` is J: bank 15
  address 8192 is bank 16). All five numbers are checked first; a refused statement moves nothing.
- The processor stops while the DMA copies, 0.6 ms at most at a time; the longest statement is about 9.3 ms of copying,
  plus at most one wait for the drawing engine. No `BREAK` test.
- A copy into video memory does not change stock memory (`POINT`, `SCREEN$` in modes 1 and 2 do not see it) nor the
  cell records. `*copy` and `*box` are faster inside video memory (`DMA.md`).
- `*put` and `*get` copy the screen by the DMA too (their window now carries only the mark): the screen copied is the
  2068's own RAM at `$4000`, not what a program has paged there.

## `*store` and `*fetch`: strings and array rows in added memory (built 2026-12-07) **[T `tests/store-words.mjs` 51, `tests/store-speed.mjs`, demo "Added memory", second part]**
Invented. `*store bank,address,v` copies a BASIC variable's bytes to added memory; `*fetch bank,address,v` copies them back. A table
too large for BASIC stays in the banks and BASIC holds one string or row of it. Words in bank F2; the copy is the DMA's (`DMA.md`).

| `v` | Bytes moved |
|---|---|
| `a$`, `a$()`, `b()` | all the data: a simple string's current length, or a whole array of any dimensions |
| `a$(i)`, `b(i)` | part i of the first dimension: a row, or one character or number if there is one dimension |

```
10 DIM n$(32)
20 LET r=700: LET k=INT (r/256)
30 *fetch k,32*(r-256*k),n$
```
- `bank` and `address` as in `*dma`: 0-223 added memory (the address counts on into the following banks), 255 the 2068's own, 256-319
  video, and for `*fetch` only 254, which fills `v` with the byte given as the address.
- Raw bytes, no header: the program works out the address. A number takes 5 bytes.
- A variable never changes size: `DIM` it, or give the string its length, first. BASIC's memory never moves.
- `a$` is the simple string or the character array of that name; `b()` and `b(i)` the number array only, never the number or `FOR`
  variable `b`. One letter, either case.
- **Reports:** **2 Variable not found**; **3 Subscript wrong** for 0, past the first dimension, or a subscript on a simple string
  (a negative one or one over 65535 is **B**, as `PRINT b(-1)` gives); **B** and **J** as `*dma`. A refused statement moves nothing.
  A zero length moves nothing, but bank and address are still checked.
- Refused when typed (the line is not taken, and the `?` marker shows where): a number's name alone (`n`), long names (`ab$`), slices (`a$(1 TO 2)`), a second subscript.
  A line may name a variable that does not exist yet.
- **Limit, as `*dma`:** the copy uses the 2068's own RAM, so a program that has paged another bank over its variables gets wrong results.

**Speed** (`node tests/store-speed.mjs`; **the simulator only**, its invented times; milliseconds for one in a `FOR` loop, the empty
loop taken off, by the machine's clock, at 1x / 8x). `@frames` and `FRAMES` do not count `LOAD`'s time (interrupts are off).

| | `*fetch` | `LOAD "m:..." DATA` |
|---|---|---|
| a 32 byte string | 4.5 / 0.7 | 49.9 / 7.8 |
| 8,192 bytes | 5.7 / 1.8 | 112.3 / 16.0 |

A row, `*fetch 0,0,t$(7)`, took 6.7 / 0.8. **Not tried on a Pi 400.**

**FPGA** (not designed, synthesised or measured): no new hardware. The two words are Z80 code in the command ROM, which finds the
variable and writes the DMA's 12 registers, so the machine needs only what `DMA.md` says the DMA needs (in the FPGA: its registers and
counters; outside: the added and video memory chips already there) and the command ROM's room: 379 bytes of bank F2. The time
shown is mostly the processor reading the statement and looking for the variable, which grows with the number of variables before it.
Unknown: the DMA's real speed on a board, as `DMA.md` says.

## The `@` functions (step J, built 2026-12-06) **[T `tests/functions.mjs` 135, `tests/functions-speed.mjs`, demo "Ask the machine"]**
Invented. A word that gives a number, written straight after `@` (SYMBOL SHIFT 2) wherever a number can stand. The stock ROM is unchanged.

| Written | Gives |
|---|---|
| `@touch(n)` | sprite n (0-63): 0 nothing, 1 it touched a sprite, 2 the picture, 3 both, since last asked |
| `@hit(n,m)` | 1 if sprites n and m, both shown, overlap now, else 0 (as `*hit`) |
| `@frames` | stock's frame counter (23672-23674), all 24 bits: 60 a second, round again after about 77 hours |
| `@speed` | the CPU speed in use: 1, 2, 4 or 8 (1 while a tape plays) |
| `@max` | the highest speed: the one chosen in the app |
| `@banks` | added 8K memory banks fitted: 0, 16 (128K), 64, 224 (1,792K) |

- **Forms.** No brackets without an argument (`@speed`; `@speed()` is also taken). Brackets are required with arguments (`@touch(n)`). Either case; a
  typed line keeps the name in capitals. Numbers only. `*speed @max` and `@hit(@touch(1),2)` work.
- **Reports:** a wrong argument: B. A name that is not one of these, a bare `@`, a missing or extra bracket: "C Nonsense in BASIC", the `?` where stock
  puts it. `@touch` and `@hit` in mode 0 or without the SCLD 2: J. Without the command hardware stock refuses `@` itself.
- **Touches are kept.** The chip forgets all touches when asked, so the bank keeps the ones not yet asked for: `@touch(1)` tells sprite 1's and keeps
  the rest. `*touch a` gives the kept ones too, then keeps none. Touches lag a `*sprite` by up to two frames (as with `*touch`), so wait (`PAUSE 2`)
  before asking. `*touch a,b` still sets the background colour; `@touch` has no such argument. `*mode` and `NEW` forget them.
- **Limits.** (1) A program that writes the video mode itself with `OUT` and ends at the mode of the last ask leaves old touches kept. (2) In `CAT`,
  `ERASE`, `FORMAT` and `MOVE` stock reads the statement and then the storage bank reads it again, so a function there runs twice: harmless except
  `@touch`, whose second answer is 0. (3) A program's own interrupt mode 2
  routine that reads BASIC text **at another place** through `RST $18` or `$20` (moving `CH_ADD`, then putting it back) can make a real function be
  refused, "C Nonsense in BASIC": shown by the end review with a made-up routine, after 34 interrupts (`STEP_J_END_REVIEW.md` 2). A routine that
  reads at `CH_ADD`, or never reads BASIC text, is safe, and stock's interrupt is. Such routines are expected to be rare (not surveyed). (4) A line with an `@` that is not a function reaches its
  "Nonsense" a fraction of a millisecond later than on a stock 2068, with the same state.
- **The door.** Stock's evaluator meets `@`, a character it does not know, and raises "Nonsense" (`$2AAD`, then `$0008`). The hardware keeps one bit,
  "the character just read was `@`" (the reads at `$001B` and `$007B`), and only then brings bank 0 in at `$0008`; bank 0 puts the value on the
  calculator's stack and goes on at stock's operator test (`$2AD0`). Other errors never bring it in. Details: `STEP_J_PLAN.md` sections 2 and 9.
- **Speed** (`tests/functions-speed.mjs`; 1x, ms a pass added to a loop, each with its `LET a=`; not tried on a Pi 400): a number `1` 2.3, `PI` 3.1,
  `PEEK 60002` 3.8, `@speed` 2.8, `@max` 2.8, `@banks` 3.0, `@frames` 2.7, `@hit(1,2)` 4.2, `@touch(1)` 4.7. The same work before:
  `*hit 60000,1,2: LET a=PEEK 60000` 6.0, `*touch 60000: LET a=PEEK 60001` 7.2.
- **FPGA:** `FPGA_ARCHITECTURE.md` 3.9.

## The new keys: `@key(n)` and `*keys` (step Q, built 2026-12-08) **[T `tests/keys-part.mjs`, `tests/keys-words.mjs` 22, `tests/keys-speed.mjs`, demo "Keys"]**
Invented. The keyboard design (`keyboard/layout.mjs`) has keys a 2068 does not. Each presses stock keys (the left arrow is
CAPS SHIFT + 5), so a program cannot tell them apart, and an arrow with SPACE is BREAK. These two words read each by itself.

| Written | Does |
|---|---|
| `@key(n)` | 1 while new key n (0-30) is held, else 0. Another n: B |
| `*keys 1` | the new keys stop pressing stock keys. `*keys 0`: they press them again. Another number: B |

| n | Key | n | Key | n | Key |
|---|---|---|---|---|---|
| 0-3 | left, right, up, down | 12-14 | TRUE VIDEO (Page Up), INV VIDEO (Page Down), GRAPH (Windows) | 18-22 | `-` `=` `[` `]` `\` |
| 4-8 | F1-F5 | 15, 16 | EXTEND MODE: left Alt, right Alt (and AltGr) | 23-24 | `;` `"` |
| 9-11 | EDIT (Tab), DELETE (Backspace), CAPS LOCK | 17 | SYMBOL SHIFT: right Ctrl | 25-27 | `,` `.` `/` |
| 28-30 | spares: read 0 | | | | |

- **`*keys` is for programs.** Every report, `NEW` and reset clear it, so typed as a command its own "0 OK" undoes it.
  Esc is still BREAK, and so is Shift with SPACE.
- **Registers** (part bit 3 of `$04`): `$20-$23` the keys, key n is bit (n AND 7) of `$20 + INT (n/8)`; `$24` bit 0 is
  `*keys`; `$25` version 1; `$26-$2F` read 0. Fitted only with the command hardware.
- **`INPUT` and `INKEY$` with `*keys 1`** get no punctuation and no Backspace from those keys (nor arrows, Tab and the
  rest): use `*keys 0` before `INPUT`. Letters, digits and space are typed on every layout.
- **Limits.** The punctuation keys are known by their place, as on a US keyboard. AltGr on Windows also sends left Ctrl,
  so SYMBOL SHIFT is pressed with it. F5 is read only in full screen, the
  kiosk and while `*keys 1` is on (otherwise it reloads the page). In joystick mode the arrows are the joystick's and keys 0-3 read 0. Number-pad
  arrows press stock keys only. Letting the Windows key go lets every key go (some desktops lose the others' release);
  many desktops keep that key. macOS reports Caps Lock as the lock, not the key.
- **Speed** (`tests/keys-speed.mjs`; 1x, ms a pass added to a loop, each with its `LET a=`; not tried on a Pi 400):
  a number 2.3, `@key(0)` 3.7, `INKEY$="q"` 4.0, `a$=INKEY$` 4.6, `OUT 39,32: LET a=IN 47` (all of keys 0-7) 6.8.
- **FPGA** (not designed, synthesised or measured): `HARDWARE_CONTROL.md`, "Keyboard".

## How it works
- **Function door:** above, "The `@` functions".
- **Door 1 (a command):** the hardware watches stock's jump for "this statement does not start with a keyword"
  (`$1A73`), then the next `$0008`. **Other errors never bring it in [T].**
- **Door 2 (back from stock):** a command calls a stock routine with `$3D00` as the return address: the first byte
  of the character set, which stock reads as a letter shape and does not run. No instruction was fetched in
  `$3D00-$3FFF` in the comparison suite or program set before this was built (measured). A program that ran code
  there would meet the command bank.
- **The gate** (`rom-ext/commands/gate.inc`): the same bytes in every bank; the only code that changes which bank
  is in slot 1, through the command hardware's own switch (`$32`), never the slot registers: whatever a program left
  in those, a waiting high byte included, cannot reach it **[T]**. Stock calls and calls to another bank keep A, flags, BC, DE and HL both ways **[T]**.
- **Dispatcher:** searches banks 0 up, as many as register `$35` says; **the first bank with the name wins [T]**.

### Registers (part bit 6 of `$04`)
| Register | Meaning |
|---|---|
| `$30` | read: the door used at the last entry (1 statement, 2 back from stock, 3 channel, 4 close, 5 tape, 6 `CAT`/`ERASE`..., 7 `OPEN #`, 8 function) |
| `$31` | **leave:** any write turns the bank switch off and puts the chosen register (`$27`) back to what it was. Outside a command it leaves `$27` alone **[T]** |
| `$32` | **bank switch:** the command bank (0 up) shown over slot 1; `$FF` stock. What slot 1 is set to stays underneath. Up to 255 banks (13 tried **[T]**) |
| `$33` / `$34` | index / data for 256 bytes inside the hardware (index steps itself). The storage words use bytes 0-22, the network's bank bytes 23-26 and 64-127 (the program's chosen network handle, the handle being opened, a received program's handle, the machine list), `@touch` and `*touch` bytes 32-48 (`@touch` puts the index back; the `*` and storage words do not) |
| `$35` / `$36` | command banks fitted / version (3) |

### A command bank
8 bytes at `$2000`: `JP` into the gate, `"*C"`, format 1, bank version, address of the name table. The table is:
name in small letters, 0, routine address; a 0 ends it. `lib.inc` gives the macros (`NUMBER`, `COMMA`, `TAKEBYTE`,
`CALLSTOCK`, `GOSTOCK`, `FARCALL`, `DONE`) and the gate gives `ends`.

**Rules for a command:** call `ends` only from the command's top level (it drops two words from the stack). It runs twice (line checked, then run) and must read its arguments the same way; nothing
may change before `call ends` (the gate's capitals are the one exception); while a slot is borrowed (`window.inc`) no stock calls and nothing that can report;
report only through stock, after leaving. A long command must check `BREAK` itself, by reading the keys (none is that long now; the old `*erase`, which did, is gone).

Build: `node rom-ext/commands-build.mjs` (needs sjasmplus) makes `roms/commands.bin` and checks every bank's gate
is the same and the stock bytes it relies on are there.

## Changes from the agreed design, found while building
- Door 2 moved from "ask, then `$0008`" to `$3D00`. The old way would have been upset by machine code in a command's
  number that catches errors; that case now works **[T]**.
- The hardware, not the bank, remembers the chosen register. A register tells how many banks are fitted, as showing
  a missing bank would remove the gate.
- Two-byte bank numbers: `$FF` is always stock, and the high byte is used once (`FOUNDATIONS.md`).
- Not built yet: system RAM banks `$E6-$EF`; function doors. (Channel doors and the `OPEN #` door are built: E5, below.)

## Tests
`node tests/commands.mjs` (77: typing, storing, running, refusals, other errors, interrupts) and
`node tests/commands-more.mjs` (53: each command, slots and stack, `NEW` with and without the commands, port
`$27`, the gate with six and fifteen banks, demo tapes). `tests/page.mjs` types commands with real key presses in a test browser. `node tests/scld2-watch.mjs` (25: the new screens). All can be run through `node tests/run.mjs`.
Stock comparison and
program set: `--fit tests/commands-fit.mjs` fits what the lab's "Classic + * commands" does (commands, 128K, SCLD 2). The program set does not use `*` lines, so it
shows only that the hardware's watching does no harm there.

## Speed
- The Flip book demo (Demos tab) times itself: it turns the pages slowly first, then flat out: `*GET` 52 pages a second and classic `MOVE "GET"` 8 a second in the simulator (`*GET` was 13 before it copied by the DMA, step M; not tried on a Pi 400). Demos that use `*` commands load from `c:` (the lab puts the tape there for you).
  The video demo times 5 screens of text in mode 2.
- Following the stock screen costs the 2068 no time (an invented rule: the chip's drawing takes none). Its cost to
  the simulator: Compare tab, "SCLD 2 following the stock screen".
- A statement that no bank knows reaches stock's report later: one that does not start with `*` about 350 T-states (the door is not
  taken); one that starts with `*` about 9,239 T-states with four banks (typed `*zzq`, step G; the old figure 5,500-5,850 was before the F banks' words), and **an empty bank adds about 196 T-states, a bank with names more** (measured
  in step E0 by `tests/commands.mjs`: 3 banks `*zzq` 5,531, 4 banks 5,724; the empty bank F3 was the fourth; V; bank F4, step N, is a fifth with no names). The old figure "350-2,600" was out of date.
- Host speed with the hardware fitted showed no slowdown on this laptop (`node tests/bench.mjs --commands`).
  **Not measured on a Pi 400.**

## How it could be built in an FPGA (not designed or measured)
- **Where the command banks live (F7, built in the HDL and simulated; not on a real card):** in the FPGA machine the command ROM's banks are bank 2 of the SDRAM, page 8 + n for bank n (from byte `0x10000`, 8 KB each), written there by the F7 loader from `BANKS.BIN` on a FAT32 card (set `CLASSICX`) or over the serial pin by `tools/fpga-load.mjs --banks`; the machine's bank number selects the page. Showing them in the words is F8. The note: `fpga/figures/f7-rom-sets.md`.
- **In the FPGA:** a comparison on the address during opcode fetches (M1 **and** MREQ: an interrupt acknowledge or
  a refresh must not match) for `$0008 $0D31 $1A73 $1A76 $2000 $3D00`; door 2 must switch within that fetch; a few bits of state; one byte to remember the chosen register; 256 bytes of on-chip RAM; logic that drives
  three bytes onto the data bus at `$0008-$000A` while the ROM is held off; the bank registers.
- **Memory:** command ROM, 16K now and 64K or more allowed: on-chip, or copied from a flash chip into RAM at start.
- **Timing:** the compare and the ROM override must be done within the fetch. Depends on the Z80 core and its clock.
- **Unknown:** whether the chosen Z80 core signals instruction fetches in the way needed; sizes; everything about a
  real FPGA.
- **Built for the Tang Nano 20K (F8, 2026-12-20):** the gateway's two ports, the 256-byte store in one block RAM, the command banks shown over `$2000-$3FFF` from the SDRAM, and the door comparators that do the patch within the same opcode fetch are in the HDL, compared row for row with this machine, and run on the board with Classic + `*` commands (`*FILL`, `*PUT` refused as here, the demo `gateway.tap`). Only the command part is fitted there; the words of the memory, storage, network and other parts answer "J Invalid I/O device". Details, outside parts and what was not built: `fpga/figures/f8-gateway.md` (figures only in `fpga/figures/budget-by-module.md`).

## Known limits
- `NEW`, reset and `USR 0` turn new parts off by way of `$0D31` **[T for `NEW`]**; RAM keeps its contents. This is a
  part of the door part (`core/doors.js`), fitted with any new part.
- **`*save "name" screen` and `*load "name" screen` (step C3, 2026-12-01, bank 1), modes 1 and 2:** the new picture
  on tape, as a stock loading screen: the mode, palette and cell colours, then the picture in 8K blocks straight from
  and into video memory, so it builds up while loading. `*save` asks "Start tape, then press any key." as stock
  `SAVE` does; `*load ""` takes the first picture and passes stock blocks by; `*load` sets the mode itself. About
  3.4 min for mode 1, 5.5 min for mode 2 at stock speed (203 s, 332 s measured) (plain bytes, owner's choice). `BREAK`: "D BREAK - CONT
  repeats", with everything put back. Mode 0, or no SCLD 2: "J Invalid I/O device". Stock screen memory is not on
  the tape: after a load `POINT` and `SCREEN$` see a clear screen. Demo tape: `demos/scld2-picture.tap`
  (`*load "" screen`). [T, `tests/scld2-tape.mjs`]
- **`*box x,y,w,h` and `*copy x,y,w,h,tx,ty` (step C2, 2026-12-01, bank 2), modes 1 and 2; modes 3-6 in step D3 (bank F0, 16-bit numbers, 176 or 368 lines, no stock memory written):** pixels from the bottom left
  as `PLOT`, on `PLOT`'s 176 lines, clipped at the edges with no report. `*box` fills in the permanent `INK` (`OVER`
  and `INVERSE` ignored); `*copy` moves pixels, and their colours when the copy is of whole cells (overlaps come out
  right). Both are drawn by the chip and also written to stock memory, so `POINT` and `SCREEN$` see them. Mode 0: "J
  Invalid I/O device". [T, `tests/scld2-box.mjs`]
- **Windows and pictures in modes 3-6 (step D4, 2026-12-03) [T, `tests/windows.mjs`, `tests/windows-picture.mjs`, `tests/scld2-tape.mjs`]:**
  `*window` (every mode; mode 0 refuses it at run time with J; bank F2 no longer has it), `*cls #n[,part]`, `*scroll #n,rows`, `*pan #n,columns` (modes 3-6) in banks F0 and F1: these banks' names are asked before bank F2's
  (first bank with the name wins), and hand modes 0-2 to F2's own commands. Free bytes before the gate after the tidy-up: F0 1,756, F1 896, F2 1,348 (the build prints them). A window is up to 32 x 24, 64 x 24 or 64 x 48 cells
  (the mode); sizes in pixels are 16 bits. BASIC's text and drawing in 3-6 already kept out of open windows (the chip draws
  nothing in the cells of windows 2-7, as `covered[]` did since B2): checked, no new code. Window letters: bank F0's driver sends a
  plain letter (32-127) in one run of `OUT`s (bank F2's driver does the rest): 300 lines of 30 letters, 674 frames before, 539 (mode 2)
  and 538 (mode 5) at D4, 475 and 475 after the tidy-up (bank 0 calls its driver direct; `tests/scld2-window-speed.mjs`). F0 keeps
  the stock font at its own address from $3D10, so the driver reads the same bytes as the home ROM; a letter whose pattern is at
  $2000-$3D0F goes to F2's driver (a space with the default CHARS is sent as 8 zero bytes: 563 frames without that shortcut).
  `*pan` by 64 or more in a window clears it all (the old limit of 63 left a column). `*save`/`*load` screen in 3-6: 6, 12, 12, 24 picture blocks of 8K; the video window ($48)
  is stepped 6 banks at a time and put back (errors too); the cell records have their own blocks of 4,608 bytes (1 in modes 3, 4,
  2 in 5, 6); the header holds the block size (8192) and block count; mode 6 is 1,189 s of tape. `*load` of a mode-5 picture
  in mode 0 switches to mode 5 (as for modes 1, 2), windows closed. Limits: the stock screen memory is not saved; `*stockscreen`
  not built. Not tried on a Pi 400.
- **Input in a window (step S2) [T `tests/window-input.mjs`].** `INPUT #n` and `INKEY$ #n` on a window, modes 1-6. The window driver's `OPIN` (bank F2,
  `winput.inc`, above the gate) gives stock's editor one key at a time and echoes it in the window; `_` is the cursor (drawn once, taken away at ENTER, STOP and each key).
  Only codes 32-127, DELETE, ENTER and STOP (on an empty line, sent as code 10: stock's own H) reach the editor; CAPS LOCK toggles `FLAGS2` bit 3; FLAGS bit 3 is set at every ask (letters, not keywords).
  DELETE at the start is swallowed (start: `WORKSP`+1 for a string without `LINE`, else `WORKSP`); `"` is refused in a string without `LINE`. INPUT is told from INKEY$ by `FLAGX` bit 5 **and** the word at `(ERR_SP)` being `$0BE5`
  (the bit stays set after `ON ERR` traps an error in an input wait): macro `ISINPUTSUB` in `lib.inc`, used by F2 and F4. `INKEY$ #n` gives the last key (no echo). `MOVE #n TO` with a window as the source (`MOVE #4 TO ...`) is **J**
  (bank F3 `mvpop`). Limits: no keywords, a bad number reports, scrolled-off text does not come back, the cursor in the last cell scrolls one character early, `OVER 1` leaves marks. The plan's
  "none yet" for the other keys was kept. Not tried on a Pi 400.
- **Windows (2026-12-01, bank 2):** `*window #n,left,top,width,height`, `*cls #n[,part]`, `*scroll #n,rows`,
  `*pan #n,columns`; `PRINT #n` to a window (and `INPUT #n`, step S2). Details: `MACHINE_PLAN.md` 4.4 (B2) and the top of `bank-f2.asm`.
- **Channels (2026-12-01):** bank 0 runs channels of ours (`channels.inc`): output and input doors at `$3D03` and
  `$3D06`, a close door at `$13CD`, `CHANOPEN` (`$200C`) for other banks. Drivers live in any bank; their rules are
  at the top of `channels.inc`. Details: `MACHINE_PLAN.md` 4.7. **Every memory slot goes back to stock,** a
  program's own banks holding code above `RAMTOP` included (owner's choice).
- **Interrupt mode 2 with `I` from `$20` to `$3F`:** during a `*` command the vector is read from the command bank.
  Hardware protection (two reads after the interrupt acknowledge see stock) is left for the FPGA design.
- A program with its own interrupt mode 2 table or code in slot 4, 5 or 6 could crash during `*put`, or `*get`. Not tested; open (`FOUNDATIONS.md`).
- Not covered: tape, printer or the second display file during a command; cartridges; memory nearly full.
