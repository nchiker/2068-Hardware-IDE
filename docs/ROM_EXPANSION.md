# Making the ROM use new hardware: what earlier designs did (notes, 2026-11-29; nothing built)

**Goal (owner):** ideally, change the stock ROM so BASIC can use the added memory and the video modes. The owner
also points to the TS 2060 and Sinclair Interface 1, which replaced and extended parts of the ROM, to the EXROM's
banking code, to the 2060's handling of networking and storage, and suggests **offering more than one bank
switching design**.

## What the Technical Manual says (documented; local text copy)
- The RAM at `$5EEA-$5FFF` is kept for **SYSCON**: AROS and LROS entries, **eleven 24-byte entries for "proposed
  expansion banks"** and an end marker. The original machine only uses the cartridge entries (3.3.2).
- RAM service routines for talking between banks are copied from the EXROM at start-up: `GET_STATUS`,
  `GET_NUMBER`, `BANK_ENABLE`, `GOTO_BANK`, `CALL_BANK`, `XFER_BYTES` and others (3.3.4). They move from chunk 3
  to chunk 7 when the second display file is used; chunks 2, 3 and 7 must stay HOME RAM.
- It lists bugs, among them `CALL_BANK` (fix: set `$6610` to 9) and bank updates being interrupted (6.5).
- Only devices "K", "S" and "P" are supported. **It suggests adding BASIC support for new devices without
  changing the ROM:** use `ON ERR` to catch the error from `OPEN`, `CAT`, `FORMAT` and the like, and read the
  BASIC line with your own machine code.

## What timexsinclair.com says about the TS 2060
Read for us by a research agent; pages not re-read by us, scans and external links not opened.
- [Product specification, preliminary, 1984](https://www.timexsinclair.com/document/ts2060-interface-product-specification-preliminary/index.html):
  a bus expansion unit with a **16K firmware ROM** driving Microdrives from BASIC with the keyboard's existing
  keywords, **channels and streams** (up to 16), a network of up to 64 machines (channel "N"), RS-232 ("T", "B"),
  a printer port ("C", "G") and an optional CP/M module. It names ports `$E4-$E7` and `$EF`. It does **not** say
  which parts of the ROM it replaced, and gives no memory bank design.
- Whether it was ever released: the [product page](https://www.timexsinclair.com/product/bus-expansion-unit/index.html)
  and later articles do not settle it.
- [Brzozowski, "The mystery of the missing 253"](https://www.timexsinclair.com/article/the-mystery-of-the-missing-253/index.html)
  (1986-87, with later parts): the author's **reconstruction from the ROM code**: banks of eight 8K chunks, bank
  numbers FF HOME, FE EXROM, 00 DOCK, others given out at start-up along a daisy chain; **memory-mapped**
  registers, enabled through a sound chip port bit; many bugs in the ROM's routines; Home ROM places where
  `OPEN`, `CAT`, `FORMAT`, `MOVE`, `ERASE` and `RESET` for expansion banks are blocked off. **Read that series
  before using any routine.** Parts three and four were not read.
- [EXROM disassembly](https://archive.org/download/timex-sinclair-2068-rom-disassembly/Timex%20Sinclair%202068%20EXROM.txt) (not opened).

**Spot check against `roms/ts2068-0.rom`:** at `$25E1` there is a jump (`C3 67 25`) like the blocking one the
article describes; `$25B9` calls `$6499`, the manual's `BANK_ENABLE`; `$2487` loads `$0C4C`, the article's warm
reset address. Nothing else was checked.

**Sinclair Interface 1:** not researched. From general knowledge, unchecked: it pages in its own ROM when the
processor reaches certain Home ROM addresses (error handling is one). Its loose port decode may also answer `$27`
(`HARDWARE_CONTROL.md`).

## Three ways in
| Way | ROM changed? | For | Against |
|---|---|---|---|
| 1. `ON ERR` and machine code (the manual's) | no | safe, loads from tape, nothing to license | every program must set it up; clumsy [not tried] |
| 2. A paged extension ROM with a few hooks (2060 / Interface 1 idea) | a little | feels built in; new code has room of its own | needs a ROM bank design; stock ROM rights |
| 3. Timex's expansion banks (SYSCON, `CALL_BANK`) | fixes needed | the machine's own design | needs the memory-mapped registers; buggy; partly reconstruction |

**Suggestion:** try 1 first for one command (it shows what BASIC needs), then 2. For storage and network, follow
the 2060 and Sinclair habit of **channels and streams** instead of inventing new commands.

## Bank switching: offer more than one design (owner)
What is built now is **the lab's own**: any 8K bank in any 8K slot through `$27`/`$2F`. Timex's design differs,
and so does the Spectrum 128K's. One RAM pool could sit behind a choice of switching designs, picked in the
**Memory** menu:

| Design | How software switches | State |
|---|---|---|
| Lab slots | 8K banks, any slot, registers `$10-$17` | built |
| Timex expansion banks | 64K banks of eight chunks, memory-mapped registers, SYSCON | not built; sources above, partly reconstruction |
| Spectrum 128K style | 16K pages at `$C000` through port `$7FFD` (also screen, ROM choice and a lock bit) | not built; from general knowledge, **check first** |

For the 128K style: `$7FFD` needs more than the low address byte decoded, which our bus does not do yet. Paging
alone will **not** run 128K software: the 2068's ROM, screen options and sound ports differ. `$C000` holds chunk 7
(`$E000`), which the 2068's ROM may need as HOME RAM.

**Decided (owner, 2026-11-29): the lab design first, then Timex's.** So the first ROM work uses the lab slots;
Timex's expansion banks come after, as a second choice in the **Memory** menu. Spectrum 128K style is not
scheduled. Ways 1 and 2 can use either design; way 3 means Timex's.

## Experiment 1: new BASIC commands with no ROM change (2026-11-29, lab bank design)
**It works on the stock ROM in the simulator.** `MOVE "PUT",n` saves the screen to added-memory bank n and
`MOVE "GET",n` brings it back. Demo: **BASIC demo** button (`demos/basic-move.tap`); source `demos/basic-move.asm`,
`demos/basic-tape.mjs`; test `node tests/basic.mjs` (30 checks, after step 2 below).

A program needs these lines, and `ON ERR GO TO 900` at its start:
```
900 IF USR 32768=1 THEN ON ERR CONTINUE
910 ON ERR RESET: PRINT "ERROR ";PEEK 23739;" IN LINE ";PEEK 23736+256*PEEK 23737: STOP
```

How: the ROM accepts `MOVE`, `FORMAT`, `CAT` and `ERASE` lines (listing; entry tested for `MOVE`, the run-time error
for all four) and stops with error
`ERRT` = 19 when they run. The ROM saves the line (`ERRC` `$5CB8`) and statement number (`ERRS` `$5CBA`). The code
finds that statement in the program, does the work, **adds 1 to `ERRS`**, and BASIC's `ON ERR CONTINUE` then carries
on after it. Without the added 1 it would retry the same statement (from the listing; that loop was not run).

Tested: mid-line, end of line, after `THEN`, after a string holding ":" and `THEN`, 40 times in a loop; four bad
cases and an ordinary error are reported, with no retry; the ROM accepts the lines on entry and refuses one
without ",n" (entered through `EDIT`).

**What it shows a ROM extension would need to do better:**
1. **`ON ERR` catches `STOP` as well** (error 9), so a program must say `ON ERR RESET` before it stops.
2. **It takes over the program's own error handling**, and costs two BASIC lines in every program.
3. **Reading numbers needs the ROM's help.** Done in step 2 below.
4. **Error 19 is shared** with real use of these keywords, so the code also checks the words after `MOVE`.
5. **The routine must live somewhere:** here `$8000`, under `CLEAR 32767`. An extension ROM or bank would free that.

**Correction (2026-11-29):** on the stock ROM a number **typed by hand** after the comma gets no hidden binary copy,
so `MOVE "PUT",0` as typed would not work with this method; it was only tested from tapes made by our builder, which
adds the copies. (Seen in the bytes a typed line stores; this experiment was not rerun by typing.) Numbers held in
variables need no copy. The extension ROM fixes this (`EXTENSION_ROM.md`, end).

### Step 2: `n` can be any numeric expression
The code points `CH_ADD` (`$5C5D`) at the text after the comma, calls the ROM's `TEM6` (`$1BE5`, read a numeric
expression) and `FP2BC` (`$3160`, to a whole number), then puts `CH_ADD` back and keeps `HL'` for BASIC. The bytes
at both addresses match the listing in `roms/ts2068-0.rom`. Tested: loop variables, sums, brackets, division,
`VAL`; 200 readings leave the ROM's number stack where it was.
- **`FP2BC` flags:** *zero* clear means negative; *carry* means it did not fit. A first version read carry as
  "negative" and took -1 as bank 1; a test caught it. Values of 32,768 and up are refused before the call.
- A fraction goes to the **nearest** whole number (2.4 is bank 2).
- An expression the ROM cannot read raises its own error **inside the handler**, which is then entered again. The
  code notices and puts the command's line back in `ERRC`, so the report names it (tested: unknown variable 2,
  string 12, divide by zero 6).
- **For the extension ROM:** these addresses belong to the stock ROM. Leap and any changed ROM need their own.
  Strings such as `"PUT"` are still read as literal text.

**Not tested:** typing the command key by key; `BREAK` while trapping is on; Leap; the app's speeds above 1x; a
real 2068 (which has no added memory, so there only the error-trapping half could be checked).

## Next: an extension ROM
Design, the checks behind it and what is built: `EXTENSION_ROM.md`. `MOVE` now works with no `ON ERR`; the
experiment above is kept, with its tape (`demos/basic-move.tap`), but the lab's button runs the new demo.
