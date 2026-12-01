# Foundations (ROM plan step 3). AGREED by the owner, 2026-11-30

The owner agreed foundations 1-5 ("I agree"), so step 3 is done, and later two-byte bank numbers. Nothing here is
built unless marked **[T]**. **Step 4 has since built much of this, with a few changes: `COMMANDS.md` says how it is
now** (door 2 is at `$3D00`; the hardware remembers port `$27`; registers `$30-$36`).
**Changed after the shared base review (2026-11-30):** command banks have their own switch (`$32`, bank 0 up to 254)
instead of slot 1 and two-byte numbers; "off after `NEW`" is its own part. So the register table and "door 2" text
in section 3, the two-byte far call in section 2, and doors 5 and 6 "at `$3D00`" (now door 2: other addresses will
be needed) are history.
Marks: **[T]** tested in the simulator, **[R]** read in the ROM listing, **[P]** proposed, not built or tested.
Nothing has been tried on a Pi 400 or designed in an FPGA.

## In short
| # | Foundation | Proposal |
|---|---|---|
| 1 | Bank map and far call | up to 8 command ROM banks, all shown in slot 1; a shared "gate" moves between them and stock |
| 2 | `*` dispatcher | each bank lists its own names; the first bank that knows a name runs it |
| 3 | Ports, slots, interrupts | the command hardware gets its own registers; leaving puts port `$27` and slot 1 back exactly |
| 4 | Our variables | 256 bytes inside the hardware, reached through registers; big buffers in separate system RAM |
| 5 | Putting things back | the hardware turns new parts off at `NEW` and reset; commands never fail while holding anything |

**Owner's decisions** are listed at the end.

## What it must satisfy
- Version 2: stock ROM bytes unchanged, stock addresses unchanged, new hardware off after reset and `NEW`, no BASIC
  memory taken (`ROM_PLAN.md`, compatibility rules).
- FPGA feasibility, and every feature works on a Pi 400 (`CLAUDE.md`).
- Version 3 uses the same bank code.

## 1. Bank map and far call
| Banks | Use |
|---|---|
| `$00-$DF` | added RAM, the programs' (built **[T]**) |
| `$E0-$E5` | video RAM (built **[T]**) |
| `$E6-$EF` | **system RAM**: ours, only as much as features need **[P]** |
| `$F0` | dispatcher and first commands (a one-command bank is built **[T]**) |
| `$F1-$F7` | more command banks, 64K of command ROM in all **[P]** |
| `$F8-$FE` | free |
| `$FF` | stock |

**Slot 1 (`$2000-$3FFF`) only.** `*fill` runs there **[T]**. BASIC's program, variables and stack are never there.
The stock interrupt ran no code there, and key reading read nothing there **[T, `EXTENSION_ROM.md`]**.
**Not covered:** tape, printer, second display file; no command may use them until each is tested.
Cost: while a command runs, the stock ROM's second half is hidden, so it is called through the gate.

**The gate [P]:** a small block with the same bytes at the same address in every command bank, ending just before
the address where the stock ROM happens to hold a `RET` (now `$3045`). It does three things:
- **leave** for a stock address (built **[T]**);
- **call stock** and come back (built **[T]**, one bank);
- **call another bank** and come back: writes the slot register; the next instruction comes from the new bank, which
  holds the same gate. The same idea took the 29-byte stub from HOME ROM into a bank **[T]**; bank to bank is **[P]**.

**To solve in step 4:** `*fill`'s stock call loses `A`, flags, `HL` and `BC` on the way in. Commands will need
routines that take them. Calls must also nest (bank, other bank, stock, back), using only the processor stack.

## More memory than 1,792K (agreed after the rest)
**The 64K above is only room for command code.** Programs' added memory is up to 224 banks, **1,792K** (built
**[T]**). That ceiling comes from a one-byte bank number.

| Machine | How (web search summaries 2026-11-30; primary manuals not read) | For us |
|---|---|---|
| Spectrum 128 | port `$7FFD`: bits 0-2 put one of 8 RAM pages at `$C000`; bit 4 picks the ROM; bit 5 locks paging until reset. Partly decoded | simple, but one window in one place and a hard ceiling. Our eight 8K slots already do more |
| +2A / +3 | a second port, `$1FFD`, added all-RAM layouts | growing by a second port. (Layouts not checked) |
| Apple IIe | soft switches; separate ones for **reading** and **writing** the other 64K; one swaps zero page and stack; RAM can sit under the ROM at `$D000` | any of our slots can already show RAM over ROM. Read-one, write-another would help copies; we have no such thing |
| Apple RamWorks (add-on) | a bank register (`$C073`) chooses which bank acts as the "aux" 64K. Searches show clones answering other addresses | one more register took it far past the first design. Define the extension ourselves, early |
| Apple slot ROMs | each card has ROM at `$Cn00`, and shares `$C800-$CFFF`, let go by touching `$CFFF` | like our command banks: add-ons bring their code. Our header and one-owner gate do the arbitration |

From memory, **not checked:** the Spectrum 128 has a second screen chosen by a bit of the same port (an idea for
step 6), keeps a copy of the port in a system variable because it cannot be read, and its BASIC uses the extra
memory as a RAM disk; ProDOS does the same on a 128K Apple (`/RAM`).

**AGREED ("yes, use two-byte bank numbers"). Built in step 4 [T, `tests/added.mjs`]:** a bank number is **two
bytes**; registers `$38-$3F` hold the high byte for slots 0-7. How it works is in `HARDWARE_CONTROL.md`, "Memory".
Two changes from the proposal, made while building, so older software cannot be caught out:
1. **`$FF` as the low byte is always stock.** (Proposed: ordinary RAM with a high byte. Code that writes `$FF` to give
   a slot back could then have got RAM.) Cost: 255 banks, not 256, for each high byte.
2. **The high byte is used once,** by the next low byte written for that slot, then it is 0 again. (Proposed: it
   stays. Code that knows one byte, `MOVE` included, would then have picked the wrong bank.)

600 banks were tried. The machine choices still stop at 1,792K. How much a Pi 400 browser or an FPGA board can fit
is **not measured**; an FPGA would need outside RAM and a controller. The gate's far call and the dispatcher must
carry two bytes too.

**The real limit today is BASIC:** stock BASIC cannot use any added memory by itself. The plan's order stays: a RAM
disk first, then arrays, then programs (the last changes very much of the ROM).

## 2. Doors and dispatcher
A **door** is one exact way into our code. The hardware notes which door it used, and the bank reads that from a
register instead of working it out from the stack **[P]**.

| Door | Trigger | State |
|---|---|---|
| 1 statement | `JP C` at `$1A73`, then `$0008` | **[T]** |
| 2 back from stock | the bank asked, then `$0008` (return or error) | **[T]** |
| 3 `FN x()` | stock's "FN without DEF" | stand-in only (`STAR_OPTIONS.md`) |
| 4 `OPEN #` name | stock's unknown channel name (`$146E`) | **[R]** |
| 5, 6 channel output, input | see "Channels" | **[P]** |

**Bank header [P]:** at a fixed address in each command bank: a signature, header format, bank version, then a
table of entries: name, kind (statement or function), routine address. A bank that is not fitted reads `$FF`, so it
has no signature. The dispatcher in `$F0` searches `$F0` to `$F7` in order; **the first match wins**, so a later
add-on cannot take over a built-in name. A later add-on needs only a header: this is the planned connection point.

**Name rule** (used in step 2b **[T]**, my choice then): letters only, capital or small, ending at the first byte
that is not a letter. Spaces may follow `*`, not split the name.

**What a command routine must do [P]** (the pattern is `*fill`'s **[T]**):
1. It runs twice: when the line is **checked** and when it **runs**. Both read the arguments the same way.
2. It reads arguments with stock's own routines (so typed numbers get their hidden copies).
3. It then calls the gate's **END**. When checking, END hands the line back to stock and does not return.
   So nothing before END may change anything.
4. After END: check every value, then act.
5. It ends at stock's end of statement. It reports errors only by **leaving first**, then using a stock report.
   So there are **no new error messages**.

An unknown name goes on to stock with stock's state **[T]**. With more banks, searching adds time before that
report; measure it in step 4.

## 3. Ports, slots, interrupts
**One owner [P]:** only the gate switches banks. The command hardware becomes its own "part" (bit 6 of `$04`):

| Register | Meaning |
|---|---|
| `$30` | read: the door used at the last entry |
| `$31` | **leave:** writing `v` puts slot 1 back to stock **and** makes `v` the chosen register, in one step |
| `$32` | ask for door 2 (replaces `$1C`, which goes back to "kept for memory") |
| `$33` / `$34` | index / data for the 256 bytes in section 4 |

- At every entry the gate first reads port `$27`; every leave passes it to `$31`. So **`$27` ends as the program
  left it**. Today it is left at `$11` (a known way software could notice). One write is needed because after slot 1
  is back, the bank is gone.
- **Borrowed slots** (a window onto another bank, slots 4-6): save the slot and its write protection, choose a slot
  that does not hold the stack, put both back. `MOVE` does this **[T]**. While borrowing: **no stock calls and
  nothing that can report an error.**
- **Interrupts stay on.** A program's own handler that uses `$27` must restore it (`HARDWARE_CONTROL.md`, rule 5).
  A program with its **own interrupt mode 2** code or table in a borrowed slot would crash. **Open:** choose the
  window to avoid the vector table, or switch interrupts off for short pieces (loses key reads and clock ticks).

## 4. Where our variables live
The planned area `$5CCC-$5EE9` is **not free**: three programs of the set write there (`ROM_PLAN.md`).

| Need | Place [P] | FPGA |
|---|---|---|
| Small state: handles, current settings | **256 bytes inside the command hardware** (`$33`/`$34`, index steps itself) | a tiny RAM in the chip |
| Large buffers: sectors, editor, fonts | **system RAM** `$E6-$EF`, through a borrowed slot | more of the same outside RAM |

- Nothing is placed in BASIC's memory, and nothing needs mapping to reach the small state.
- Programs can reach both **only on purpose**, through the ports. They are not protected.
- Cleared at power-on and reset. `NEW` clears the small state too.
- Stock routines cannot use these directly. Anything stock must read stays on the stack or the calculator stack.

## 5. Putting things back
| Event | What happens [P] | Why it works |
|---|---|---|
| `NEW`, reset, `USR 0` | The hardware watches stock's start-up address `$0D31` and turns new parts off: all slots stock, stock picture, no pending door. Added and video RAM keep their contents | `NEW` (`$0D1D`) runs on into `$0D31`; reset reaches it too **[R]**. The start-up memory test writes from the top of memory down, so slots must be stock **[R]** |
| Error from stock, outside a command | nothing to do; the hardware does not come in | door 1 only **[T]** |
| Error while a command is calling stock | it arrives at the bank first, which passes it on | door 2 **[T]** |
| Command's own error | it holds nothing borrowed when it reports | rules in 2 and 3 |
| `BREAK` during a long command | it checks `BREAK` between pieces, puts back, then reports | **[P]**, not tested in any command |
| `ON ERR` | no change: it acts later, in stock's handler | **[T]** with `*fill` |

CPU speed is the machine's own switch and is not changed by this.
**Not decided here:** whether an error should return to the stock picture. If step 6's overlay works, reports can
be seen without changing anything.
**Known gap:** door 2's request would be used up by a program's own `RST 8` inside a `USR` that sits in a command's
argument. Expected to crash; **not tested**. Test and fix or document in step 4.

## The three forms
| Piece | Browser and Pi 400 | FPGA [P, no sizes or timing worked out] |
|---|---|---|
| Doors | code watching each instruction fetch (**[T]** in the browser's simulator core, under Node) | comparisons on the fetch address, a few bits of state, the data bus driven for 3 bytes at `$0008` |
| Command ROM | a file loaded into memory | on-chip memory, or copied from a flash chip into RAM at start |
| Registers, 256 bytes | memory | logic and a tiny on-chip RAM |
| Added, video, system RAM | memory | outside RAM chips; how video shares them is open (`SCLD2.md`) |

**Speed risk for the Pi 400:** the watcher is now a wrapper around every instruction fetch. Its cost has **not**
been measured. Step 4 builds it into the bus and runs `tests/bench.mjs` before and after.

## Versions 2 and 3
Same banks, same gate, same dispatcher. Bank code takes stock addresses **by name** from a list per ROM build
(`rom-ext/names-stock.inc` **[T]**). Version 2 gets in through the doors above. Version 3 changes the ROM to jump
to the dispatcher itself, writing the door number to the same place **[P]**; its gate must find its own `RET`
address in that ROM (the build already searches for one).

## Sketches of later items, to be sure there is room (none designed in full)
**Services: storage and network.** One shape for both: a block of registers with **command**, **status** (busy,
ready, error number), a few **settings**, and a **data** register for blocks (`OTIR`/`INIR`). The 2068 never waits:
a program asks, then watches "ready", so the three forms may differ in speed.
- Storage proposed at **file level:** open, read, write, close, list, delete, rename, inside one folder.

| Form | Behind the file registers |
|---|---|
| Browser | pretend files |
| Pi 400 | one folder on the card or a USB drive |
| FPGA | an SD card, an SD controller, **and a helper processor** inside the FPGA, with its own program, to read the card's file system. Not designed |

- Network: the same block shape. Not designed until it is decided whether programs may use it.

**Memory:** built **[T]**. Timex's expansion banks later get their own switching code in the gate; commands only
ask the gate for a bank, so they do not change **[P]**.

**Picture (step 6):** first the overlay: the SCLD 2 lays the stock screen over the new picture, one paper colour
see-through. No ROM change by design. Fill, copy and line become hardware helpers that take a command and report
"ready", like a service. Larger modes get new mode numbers and need more video RAM banks (`$E6-$EF` are given to
system RAM here, so they would take new numbers or a wider video address). **That is a limit of this proposal.**

**Channels (`OPEN #n,"name"`, `PRINT #n`):** stock's record is 5 bytes: output address, input address, letter
**[R, `CHANNELS_STUDY.md`]**.
- Keep 5 bytes. Point the two addresses at two spots **in the character set** (`$3D00` and a few bytes on). They
  are doors 5 and 6: stock reads that area as letter shapes, and the hardware acts only on an instruction fetch.
  **Measured 2026-11-30:** no instruction was fetched in `$3D00-$3FFF` in the 1,093 comparison cases or the 26
  programs (scratch script; the same script did see fetches of `$0D31`). This does not prove no program does it.
- The record has no room for a handle: keep a table by stream number in the 256 bytes.
- **Unsolved:** `CLOSE` on an unknown letter may jump anywhere **[R]**, so `CLOSE` needs its own door before any
  channel exists. Door 4 is untried. Test all of this before storage uses it.

## What this does not settle
Calls that keep all registers; bank-to-bank calls; a nearly full memory; tape and printer from a command; mode 2
interrupts and borrowed slots; the `USR` gap; `CLOSE`; the Pi 400's speed; anything in an FPGA.

## If agreed: step 4
1. Command hardware as a part with registers `$30-$34`, built into the bus; speed measured before and after.
2. Gate, header and dispatcher, with two banks so searching and far calls are really used.
3. Move `*fill`, then `MOVE`, `FORMAT "mode"`, `ERASE "screen"` to `*` names (words chosen then); no stub left in
   the stock ROM.
4. `NEW` / reset watcher; a long command to test `BREAK`; test the `USR` gap.
5. Each build: `star` tests, the comparison and the program set with the hardware fitted, typed-key tests, a demo,
   a speed test and an FPGA note.

## Owner's decisions
1. **Foundations 1-5: AGREED** (name rule and no new error messages included).
2. **Storage level.** Recommended: **files** (small, safe 2068 code; easy in the browser and on a Pi 400; "one
   folder only" is easy to keep; the FPGA then needs a helper processor). The other way is **raw card blocks**:
   simpler FPGA hardware, but the file system must be written in Z80 code, and the Pi 400 would use a disk image
   file. Needed before storage, not for step 4.
3. **May 2068 programs reach the network?** Can wait until network design.
