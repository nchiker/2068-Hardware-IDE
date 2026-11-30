# The `*` commands (ROM plan step 4, built 2026-11-30)

New BASIC commands with the **stock ROM unchanged**. In the lab: **ROM → Classic + * commands** (it adds memory
and the SCLD 2 by itself). Design: `FOUNDATIONS.md`. **[T]** = tested in the simulator. **Nothing has run on a
Pi 400 or been designed in an FPGA.**

## The commands (names are Claude's choice in this step; the owner may change them)
| Command | Does | Bank |
|---|---|---|
| `*PUT n` | copy the stock screen (6,912 bytes) into added-memory bank n | `$F0` |
| `*GET n` | bring it back. A bank `*PUT` has not filled: "8 End of file", nothing changed | `$F0` |
| `*FILL n` | fill the screen's colour bytes with n (a small command the tests use) | `$F0` |
| `*MODE m` | picture: 0 stock, 1 = 16 colours, 2 = 256 colours | `$F1` |
| `*COLOUR e,r,g,b` | palette entry e := red, green, blue | `$F1` |
| `*ERASE c` | fill the new picture with colour c (0-15 in mode 1). `BREAK` stops it | `$F1` |

- They replace `MOVE "put"/"get"`, `FORMAT "mode"/"colour"` and `ERASE "screen"` of the changed ROM
  (`EXTENSION_ROM.md`, now history). Those words behave as stock again.
- **Writing them:** `*` (Symbol Shift + B; on a PC just type `*`), then the name **letter by letter**, in capitals
  or small letters. **A name BASIC accepts is stored and listed in capitals** (`*FILL 40`; owner's wish,
  2026-11-30): the gate changes it while the typed line is checked, before it is stored; the length is unchanged.
  A running program is never changed, so small letters from a tape stay and still run. Unknown names stay as typed. The name ends at the first character that is not a letter. At the start of a statement only,
  also after `:` and `THEN`. Numbers may be any BASIC expressions.
- **Reports are stock's:** a line that is wrong is refused when typed; "B Integer out of range" for a value over 255
  or a mode over 2; "J Invalid I/O device" if the machine cannot do it (bank not fitted, no SCLD 2, `*erase` in
  the stock picture). `*get` can report "8 End of file".
- In modes 1 and 2 the stock screen is hidden. Type `*mode 0`, use **Video → Stock picture**, or `NEW`.
- Without the command hardware, stock refuses these lines when typed. A stored one lists, and reports "Nonsense"
  when run.

## How it works
- **Door 1 (a command):** the hardware watches stock's jump for "this statement does not start with a keyword"
  (`$1A73`), then the next `$0008`. **Other errors never bring it in [T].**
- **Door 2 (back from stock):** a command calls a stock routine with `$3D00` as the return address: the first byte
  of the character set, which stock reads as a letter shape and does not run. No instruction was fetched in
  `$3D00-$3FFF` in the comparison suite or program set before this was built (measured). A program that ran code
  there would meet the command bank.
- **The gate** (`rom-ext/commands/gate.inc`): the same bytes in every bank; the only code that changes which bank
  is in slot 1. Stock calls and calls to another bank keep A, flags, BC, DE and HL both ways **[T]**.
- **Dispatcher:** searches banks `$F0` up, as many as register `$35` says; **the first bank with the name wins [T]**.

### Registers (part bit 6 of `$04`)
| Register | Meaning |
|---|---|
| `$30` | read: the door used at the last entry (1 or 2) |
| `$31` | **leave:** any write puts slot 1 back to stock and the chosen register (`$27`) back to what it was |
| `$33` / `$34` | index / data for 256 bytes inside the hardware (index steps itself). **No command uses them yet** |
| `$35` / `$36` | command banks fitted / version |

### A command bank
8 bytes at `$2000`: `JP` into the gate, `"*C"`, format 1, bank version, address of the name table. The table is:
name in small letters, 0, routine address; a 0 ends it. `lib.inc` gives the macros (`NUMBER`, `COMMA`, `TAKEBYTE`,
`CALLSTOCK`, `GOSTOCK`, `FARCALL`, `DONE`) and the gate gives `ends`.

**Rules for a command:** it runs twice (line checked, then run) and must read its arguments the same way; nothing
may change before `call ends` (the gate's capitals are the one exception); while a slot is borrowed (`window.inc`) no stock calls and nothing that can report;
report only through stock, after leaving. A long command checks `BREAK` itself, by reading the keys.

Build: `node rom-ext/commands-build.mjs` (needs sjasmplus) makes `roms/commands.bin` and checks every bank's gate
is the same and the stock bytes it relies on are there.

## Changes from the agreed design, found while building
- Door 2 moved from "ask, then `$0008`" to `$3D00`. The old way would have been upset by machine code in a command's
  number that catches errors; that case now works **[T]**.
- The hardware, not the bank, remembers the chosen register. A register tells how many banks are fitted, as showing
  a missing bank would remove the gate.
- Two-byte bank numbers: `$FF` is always stock, and the high byte is used once (`FOUNDATIONS.md`).
- Not built yet: system RAM banks `$E6-$EF`; function, `OPEN #` and channel doors.

## Tests
`node tests/commands.mjs` (75: typing, storing, running, refusals, other errors, interrupts) and
`node tests/commands-more.mjs` (55: each command, slots and stack, `BREAK`, `NEW`, port `$27`, the gate with four
banks, demo tapes). `tests/page.mjs` types commands with real key presses in a test browser. Stock comparison and
program set with the hardware fitted: `--fit tests/commands-fit.mjs`. The program set does not use `*` lines, so it
shows only that the hardware's watching does no harm there.

## Speed
- Demo tapes (Memory → BASIC demo, Video → BASIC demo) time themselves: 60 `*get` in 3.9 s, 10 `*erase` of 48K in
  3.1 s, at 1x in the simulator.
- A statement starting without a keyword that no bank knows reaches stock's report about 350-2,600 T-states later.
- Host speed with the hardware fitted showed no slowdown on this laptop (`node tests/bench.mjs --commands`).
  **Not measured on a Pi 400.**

## How it could be built in an FPGA (not designed or measured)
- **In the FPGA:** a comparison on the address during instruction fetches for `$0008 $0D31 $1A73 $1A76 $2000
  $3D00`; a few bits of state; one byte to remember the chosen register; 256 bytes of on-chip RAM; logic that drives
  three bytes onto the data bus at `$0008-$000A` while the ROM is held off; the bank registers.
- **Memory:** command ROM, 16K now and 64K or more allowed: on-chip, or copied from a flash chip into RAM at start.
- **Timing:** the compare and the ROM override must be done within the fetch. Depends on the Z80 core and its clock.
- **Unknown:** whether the chosen Z80 core signals instruction fetches in the way needed; sizes; everything about a
  real FPGA.

## Known limits
- `NEW`, reset and `USR 0` turn new parts off by way of `$0D31` **[T for `NEW`]**; RAM keeps its contents.
- A program with its own interrupt mode 2 table or code in slot 4, 5 or 6 could crash during `*put`, `*get` or
  `*erase`. Not tested; open (`FOUNDATIONS.md`).
- Not covered: tape, printer or the second display file during a command; cartridges; memory nearly full.
