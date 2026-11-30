# The program set (step 1 of `ROM_PLAN.md`)

26 real programs from archive.org, each run on a pair of ROMs with recorded key presses and compared with the
stock ROMs. It shows compatibility **for these paths only**.

## Use it
```
node tests/programs/fetch.mjs                              # once: download and check the files (--check: no network)
node tests/programs.mjs --home N0.rom --ex N1.rom          # then read the exit code and out/programs.log
```
Exit 0 same, 1 different, 2 not valid. Options: `--ref-home --ref-ex --only --jobs --log --fit` as in
`rom-compare.mjs` (`--fit` itself not tried here); `--shots DIR` (the reference's screen at each check, as PNG); `--observe` (what each program
uses, about 205 s); `--record`. A plain run takes about 100 s with 4 jobs on this PC.

- Program files are other people's work. They live in `out/programs/` (not in git). In git: `tests/programs/`
  (manifest with item, file name and SHA-256; key scripts; recorded screen fingerprints). No licence or rights
  field was found on the two archive.org items used. A missing or wrong file is **invalid**.
- A run is also invalid if the reference does not show the recorded screens. Look with `--shots` before you
  `--record`.
- Every run has two controls: a copy of the reference must be the same; a reference with one byte of the letter
  `T` changed must differ.
- Compared at each check, as in the ROM comparison: screen, BASIC program, variables, system variables, RAM above
  `RAMTOP`, border, ports, sound chip writes, beeps, printer; plus the number of tape-out bit changes. Free memory
  and machine code below `RAMTOP` are not compared. Only the first differing check is shown.
- Checks are at **fixed places in the script**. A ROM that changes the timing of something a program uses will
  show differences, even when a person would not mind. Judge those by looking.

## The programs
Depth: **running** = the main thing answered our keys; **started** = the main screen runs, but no key in play was
shown to work; **menu** = it answered keys, the main thing was not begun. None is title-only.
Items: T = `tspico-2068-tapes` (TAP), S = `ts2068-software` (TZX, cartridge).

| id | Item | What it is | Depth | What was seen |
|---|---|---|---|---|
| hangman | T | BASIC game | running | two letters guessed |
| mastermind | T | BASIC game | running | two guesses scored |
| startrek | T | BASIC game | running | orders, then quadrant status |
| checkers | T | BASIC game | menu | board; asks for a move, none made |
| frogger | T | BASIC game | running | a frog appears only when a key is held; no crossing |
| plot3d | T | BASIC graphics | running | surface drawn; takes no keys |
| androids | T | machine code game | running | maze scrolls with keys; fire uses energy |
| crazybugs | T | machine code game | running | player moves with keys |
| pinball | T | machine code game (Timex) | started | table, ball served; no flipper or score |
| cyberzone | T | machine code game | started | demo, then a real game; steering not shown |
| minesweeper | T | 2003 homebrew in C | started | joystick moves the pointer; no square opened |
| dragmaster | T | game (Timex) | running | G moves the rev counter; car never moved |
| gulpman | S | machine code game, TZX | started | game with chasers; steering not shown |
| timegate | S | machine code game, TZX | started | level chosen, cockpit drawn |
| disassembler | T | utility | running | disassembles the ROM |
| zeus | T | monitor, `PRINT USR` | running | disassembles the ROM |
| renumber | T | BASIC and machine code | running | renumbers itself |
| hotz | T | disassembler, two-stage load | running | disassembles the ROM |
| pascal | T | HiSoft Pascal | running | types, compiles, runs: prints 42 |
| figforth | T | Forth | running | `2 3 + .` gives `5 ok` |
| musicola | S | music, TZX | menu | practice page; note sound not judged |
| cart-flight | S | cartridge game | running | cockpit; power key works |
| cart-chess | S | cartridge game | running | we move, it answers |
| cart-toolkit | S | cartridge utility | running | converts numbers |
| cart-budgeter | S | cartridge application (Timex) | running | adds an account |
| cart-mterm | S | cartridge terminal | menu | menu and ink setting; no modem |

Some may be Spectrum programs adapted for the 2068 (Renumber says so). We did not check each one's origin.

## Tried, not in the set
No failure below is known to be a simulator fault. None was shown **not** to be one.

| Program (item) | What happened | Likely reason |
|---|---|---|
| Artworx (T) | menu, then "Play the tape to load picture #1" | needs picture tapes that are not in this file |
| Tech-Draw 2.0 (T) | drawing screen; our keys and joystick showed no drawing | controls not learned; not diagnosed |
| Trashman (S, TZX) | name entry moves with cursor keys; we never got past it | controls not learned; not diagnosed |
| TASWIDE, Timachine (T) | stopped with `D BREAK` | our blind test pressed SPACE; not retried |
| Sketcher, OS64 utility (T) | loaded to a prompt or listing | not explored further |
| HiSoft, Hot Z, fig-Forth, Minesweeper | failed at first | our key scripts were wrong; they work now |

Also loaded and answered or reached a menu, left out to keep the set small: Wumpus, Black Jack, Tic-Tac-Toe, memory
test, Toolkit (tape), character editor, Crazy Bugs and Androids cartridges, War in the East, Blam, ACZ General
Ledger, MScript, Time-Gate side A.

**A test tool limit, not a program failure:** the ROM comparison's tape recorder reports an error when a game
toggles the tape-out bit (seen with Androids). This set therefore counts those changes and does not decode them.

## What the programs use (for compatibility planning)
From `--observe` on stock, **only on the paths the scripts run**. "Not seen" does not mean "does not use".

| Use | Seen in |
|---|---|
| **Own code writes `$5CCC-$5EE9`** (the area the plan wants for new variables) | **androids** `$5CCC-$5DB6`, `$5DC0-$5EE9`; **cart-chess** all of `$5CCC-$5EE9`; **hotz** `$5CCE-$5CED`, `$5D00-$5DE9` |
| BASIC `POKE` into that area | not seen |
| `RST 8` run from outside ROM | not seen in any of the 26 |
| BASIC `PEEK` of ROM | disassembler (`$0000-$000A`) |
| Own code reads the ROM's character shapes (`$3D00-$3FFF`) | androids, crazybugs, cyberzone, minesweeper, cart-flight, cart-mterm |
| Own code reads ROM code bytes | zeus (`$0000-$001A`), hotz (`$0000-$002B`): the addresses we asked them to disassemble |

**Direct calls and jumps into HOME ROM** (no EXROM entry was seen). `$0010` is reached by `RST $10`.

| Program | Addresses |
|---|---|
| dragmaster | `$0010` |
| pinball | `$0010 $1601` |
| gulpman | `$0010 $03F3` |
| minesweeper | `$1601` |
| renumber | `$1602` |
| cart-toolkit | `$1264` |
| pascal | `$0010 $02E1 $03F3 $24AA` |
| zeus | `$0010 $0D1D` (jump) `$1230 $1745` |
| hotz | `$0010 $03F3` (call and jump) `$08A6 $0914 $0C15 $1230 $134E $2891` |

**Port writes by the program's own code** (the border and speaker port is left out):

| Ports | Programs |
|---|---|
| sound chip `$F5`, `$F6` with sound data | cyberzone, cart-mterm |
| sound chip: register selected, as for reading the joystick (`$F5` = 14) | crazybugs, pinball, gulpman, timegate |
| `$F5` and `$F6` | minesweeper (also `$5F`, `$7F`; we did not check what for) |
| `$F5` only | cart-flight |
| paging `$F4` | cart-toolkit, cart-mterm, hotz |
| video and interrupt `$FF` (`$40`), and `$77` | cart-mterm |

Through BASIC or ROM routines: the sound chip (cyberzone, dragmaster, musicola) and the printer port `$FB`
(mastermind, figforth, cart-toolkit). Every tape program also shows the ROM loader's own `$F4` and `$FF` writes.

**How this is told apart.** The ROM runs some of its own code from RAM (the dispatcher near `$658C`). The observer
learns it from a plain boot, byte for byte, and counts it as ROM; without that, every BASIC program seemed to call
the ROM. A routine of ours that reads ROM, writes the area, writes a port, calls ROM and does `RST 8` was detected
on all five. Not counted: reads a ROM routine makes for a program that calls it. A ROM service in RAM that the
boot did not run, if its bytes had changed, would be counted as the program's.

## Not checked
- No real 2068, and no other emulator: "works" means in this simulator.
- Sound and colour flashing were not heard or watched; pictures are drawn without FLASH. Only standard video mode
  appeared at the checks.
- The games' controls were tried only as far as the table says. Long play, saving and loading from within a
  program, printer hardware and disk interfaces were not tried.
- A moved or changed ROM pair other than the two damaged ones below, and `--fit`, were not run.

## Can it fail? (2026-11-30)
| Candidate | Result |
|---|---|
| stock, run twice | 26 same, exit 0; the logs differ only in wall time |
| one byte of `RND`'s multiplier (HOME `$29C7`, `$16` to `$17`) | 7 different, 19 same, exit 1 |
| one byte of the letter `E` (HOME `$3E29`) | 24 different, 2 same, exit 1 |
| a program file missing, or one byte wrong | that program invalid, exit 2 |
