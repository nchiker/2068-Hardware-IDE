# The whole machine: one plan

**AGREED by the owner, 2026-11-30 ("agree all": the plan and every recommendation in section 10).** Written at the owner's request: "We need a complete plan for every part and how
those parts fit together." Draft 1 had an Opus review (`MACHINE_PLAN_REVIEW.md`); draft 2 takes its findings in
(section 11). Nothing here is built unless it says so. Built means built and tested in the simulator; nothing has
run on a Pi 400 and nothing is designed in an FPGA.

Once agreed, this plan holds where an earlier document differs (section 9 lists every change). Detail stays in
`SCLD2_REGISTERS.md`, `COMMANDS.md`, `HARDWARE_CONTROL.md`, `PI_HARDWARE.md`, `ROM_BUGS.md`. **A better way found
later is judged against this whole plan, not one step.**

Facts are marked V (read in the ROM source or code; checked by the main session or the review) or E (estimate).

## 1. The machine
A TS2068 that can be built in an FPGA, tried first on a Pi 400, designed in the simulator. At power-on it is a stock
TS2068. New features are reached from BASIC with `*` words; new screens change how stock BASIC words draw.

| Part | What it gives | From BASIC | Status |
|---|---|---|---|
| Register ports | one port pair for all new hardware | (machine code) | built |
| Doors | lets new code run without changing stock ROM bytes | (none) | built in parts; to unify |
| Added memory | up to 1,792K in 8K banks | `*put`, `*get`; later RAM disk | built |
| `*` commands | new words, code in command banks | `*name` | built (5 words) |
| ROMs | stock ROM in mode 0; a video ROM in new screens | (automatic) | stock built; video ROM planned |
| SCLD 2 | new screens, colours, drawing, windows, sprites | stock words, `*mode`, `*box`... | step A built |
| Printer, tape in new screens | `LPRINT`, `COPY`, `SAVE SCREEN$` | stock words | planned (4.5) |
| Channels | new places for `PRINT #` and `INPUT #` | `OPEN #`, `*` words | planned |
| DMA | block copies between memory, banks, video memory and devices, without the processor | `*dma`, `*put`, `*get`, `*store`, `*fetch`; machine code | built (step M, `DMA.md`); devices later |
| Storage | files | `*save`, `*load`, `*cat`... | planned |
| Network | files from the web; linking machines | channels: `OPEN #`, `MOVE` (4.9) | allowed; planned |
| Sound | a second sound chip | `*sound` | built (step I) |
| Speed | 1x to 8x, set by software | `*speed` | panel built |
| Keyboard, joystick | PC-style keyboard; new keys readable; joystick as stock | (automatic) | layout drawn |
| Pins, clock, temperature, later I2C, SPI, serial, mouse | | `*` words | pretend Pi built |
| Lab only | save states, debugger, comparisons, ROM choice (stock, Leap) | (lab) | partly built |

## 2. The big decisions

### 2.1 Three ROMs, chosen by hardware
- **Mode 0: stock HOME and EXROM, unchanged** (Version 2). New words come in through doors. Every stock program runs
  as today; the comparison suite proves it.
- **Modes 1-6: the video ROM**, a copy of stock HOME whose screen half is replaced (2.2). It shows only while
  `*mode` has turned it on **and both HOME chunks would show** (no `$F4` paging, cartridge or memory slot over
  chunks 0-1); otherwise stock HOME shows, all or nothing. EXROM is always stock.
- **Version 3** (later, own yes): one reworked ROM for all modes, with bug fixes. Built with the same tools.

### 2.2 The new screen code lives in a screen bank
**Why (V):** stock HOME has 36 free bytes at `$3CDC` and 22 fill bytes near `$0000`. The new screens need colours
0-255, 64 columns and 48 rows (about 50 places assume 32 x 24), coordinates above 255, and in modes 1 and 2 stock
screen memory written as stock does (agreed). **Rewriting the screen code in place was weighed** (the review's
suggestion): making scroll, clear and the letter's pixels chip commands frees about 200 bytes, plus 85 free and
dead bytes (E), against about 300 needed for step B and C's tell code, colours and 64 columns (E). No room for D.
So the bank, which the agreed plan allowed if HOME had no room.

**How (V unless marked):**
- **Text and printer code moves to the bank.** In the video ROM, chunk 0's screen and printer code (`$0500-$0A81`,
  1,410 bytes, "S0") becomes **20 stubs**: 18 routine starts (11 used by HOME code, 7 only by EXROM's table) and the
  two addresses the channel record holds (`$0584`, `$059E`). Nothing else jumps into its middle; it changes none of
  its own bytes. `$08A6`/`$08A9` are 3 bytes apart, so stubs are exactly one `JP`. `$0A00-$0A01` (the gate's way
  out) stays. About 1.3K of chunk 0 is then free in about 20 pieces (E).
- **Graphics and colour code stays in chunk 1** (`$23A6-$2453`, `$2603-$2853`): the calculator reads 22 inline
  sequences from it, so it cannot sit under a bank. Only the pixel steps (`SCRMBL`, `PLOTBC`, `DRAW_L`, `DRAWLN`)
  go to the bank. Its 16-bit coordinate changes (at least 8 places) become calls to helpers in chunk 0's freed space.
- **Everything else stays byte for byte stock** (the build proves it), so return addresses on the stack are good in
  either ROM. Return addresses are not the only state crossing a switch: section 2.6 resets the screen variables at
  every `*mode`.
- **The screen bank** (8K): S0's code, moved; the code that tells the chip; the pixel steps; and **same-address
  copies of everything S0 reads in `$2000-$3FFF`**: the font `$3D00-$3FFF`, the tape messages (`SEPRMT`,
  `$3C89-$3CDB`, read by `PUTMES`). Budget (E): S0 1.4K, font and messages 0.9K, tell code 0.6K, pixel steps 0.3K,
  64 columns and colours 0.8K: about 4K of 8K. If it grows past 8K, a door can name a second bank.
- **The bank is shown only while its own code runs.** A stub shows it; every way out hides it:
  - the out door (a `RET` in chunk 0) for returns;
  - **call-outs** for every call from bank code to code outside it: a small chunk-0 stub `CALL routine` (hidden at its
    first byte) then `RET` (shown at that byte). This covers the chunk-1 routines (`BREAK` `$2009`, the key wait of
    `scroll?` that reaches `$30D9`, `GET_XY` from `DRAW_L`) and the chunk-0 ones (`RST $10` at `$0778` for the
    letters of keywords, `RDCH`, `SELECT`);
  - jump-outs (the same, with `JP`), such as `JP C,TV_COL` at `$05AB` into the colour code;
  - the error door: an error inside the bank reads its number from the bank, so the bank is hidden at `$0055`, after
    that read; this door also puts back `$27` and the register set;
  - `LIST`'s early stop (`LD SP,(LISTSP)` at `$07B8`), rewritten to leave through the out door.
  **No count is kept:** a stub is always entered with the bank hidden. (Draft 1's count broke on `LIST`: a keyword
  prints its letters through the stub again.)
- **The chunk-1 stubs are door addresses with the bank's code at the same address** (`$2603`, `$263E`, `$2810`,
  `$2813`): the door acts before the instruction is read (`core/bus.js`), as door 2 does at `$3D00`.
- When the bank writes a channel record (S0 puts its output address there), it writes the stub addresses `$0584` or
  `$059E`, never its own.
- `*` commands call the ROM through the gate, which puts slot 1 back first, so their printing reaches the bank.
- The IM 1 interrupt reaches only chunk 0, so it runs safely while the bank is in. IM 2: section 2.3.

### 2.3 One door part
All fetch watching becomes **one part with one table**. The doors' conditions accept the video ROM as HOME.

| Door | Fetch at | Does |
|---|---|---|
| statement | `$1A73` then `$0008` | `*name` statement: command bank 0 (built) |
| return | `$3D00` | back into the calling command bank (built) |
| start-up | `$0D31` | every new part off, video ROM off (built, to extend) |
| open, close | `$146E`; stock `CLOSE`'s unknown-channel path | channel open and close (storage needs both) |
| channel out, in | `$3D01`, `$3D02` | into a channel driver in a command bank |
| screen in | the video ROM's 20 + 4 stub addresses; the second byte of a call-out | screen bank shown |
| screen out | the out door; the first byte of a call-out or jump-out | screen bank hidden |
| screen error | `$0055` | screen bank hidden; `$27` and register set put back |
| slow | stock timing loops (`BEEP`, key click, tape, two key delays; not the printer, which is handshaked), by a per-byte tag on each ROM image | CPU at 1x for that instruction (built, step H) |
| function | `$2AAD` (only after an `@` was read at `$001B`/`$007B`), then `$0008` | `@name` in a sum: command bank 0 (built, step J; `FN` letters not used) |

`$3D01-$3D07` are font bytes of the space; no instruction was fetched in `$3D00-$3FFF` in 1,093 cases and 26
programs (V). **Slot 1 shows, lowest to highest:** stock or video ROM; `$F4` and cartridges; the memory slot; a
command bank (`$32`); the screen bank. The screen bank is only in while its own code runs, so it never meets a
command bank's code. The mapper's old view of command banks as bank numbers `$F0-$FE` goes (2.11).
**IM 2:** a vector read during an interrupt acknowledge is taken from what slot 1 shows without a command or screen
bank (the feasibility review's cheap fix), so a program's vector table works. **Interrupt code may not print** in
modes 1-6 (it could meet the bank half way through); stated as a limit.
**NMI:** stock (with `USRNMI` 0 it resets); doors ignore it.
FPGA: either comparators on M1 + MREQ, or **a tag bit beside each ROM byte** marking door addresses (block RAM is 9
bits wide), simpler than about 35 comparators; little state.

### 2.4 The chip gives the answers
**Changed (owner, 2026-12-01, step C decision 1):** in modes 1 and 2, `POINT`, `ATTR` and `SCREEN$` answer from stock
memory, as stock does, with no ROM change; `*box` and `*copy` also write stock memory there, so `POINT` sees them. The
chip answers in modes 3-6 (step D); its questions are built for machine code. The text below is the earlier rule.
In modes 1-6, `POINT`, `ATTR` and `SCREEN$` ask the chip (the owner's rule). `*box` and `*copy` are then seen by
`POINT`. In modes 1 and 2 the ROM still writes stock screen memory as stock does, so `PEEK` and machine code that
read or scroll it keep working, and the watch draws what programs write. `SCREEN$` in 256 colours: a pixel counts as
ink if it is not the cell's paper.

### 2.5 Colours
- **The current colours live in the chip** (the ROM's register set): permanent and temporary ink and paper 0-255 and
  flags. The ROM tells it wherever stock changes `ATTR_P` or `ATTR_T`: `COLOUR`/`HIFLSH` (range checks `$23EA`,
  `$2428`, `$23D3`), the `INK` statement's copy to permanent (`$1C18`), `TEM9` (`$1C35-$1C3C`), the cursor
  (`FLASHA` `$160E-$1628`), and the lower screen's colours. `NEW` (`$0DB1`) runs in stock, so it needs nothing.
- `ATTR_P`, `ATTR_T`, `MASK_P`, `MASK_T` still hold stock bytes: for a colour above 7, its low three bits.
- `INK 8`/`9` are plain colours in new screens; `BRIGHT` in 256 colours picks 8-15 (agreed).

### 2.6 Text sizes, and changing mode
- The print position stays in stock's variables (`S_POSN`, `DF_SZ`, `SCR_CT`, `ECHO_E`); 64 and 48 fit their bytes.
  `DFCC` is used only in modes 1 and 2.
- The places that assume 32 x 24 are in S0 (moved) except `INPUT` `$2254`/`$225B` and `LIST` `$150F`: patched.
- **Every `*mode` change, in or out:** clears the screen, puts the print position, `DF_SZ` and `SCR_CT` to stock's
  start values for the new mode, `COORDS` to 0,0, and keeps the colours (to stock bytes going to mode 0). So no
  variable from one mode is read by the other's code. Programs and variables are kept.
- Stock's own video modes (`$FF`: second screen, 64 columns, high colour) are for mode 0. In modes 1-6 they are not
  promised; `*mode` and `NEW` put `$FF` back to stock.

### 2.7 Drawing
`PLOT`, `DRAW`, `CIRCLE` keep their arithmetic in the ROM; the pixel step goes to the bank. `COORDS` keeps the low
bytes; the chip keeps the full position. **Lines:** the chip's line command uses stock `DRAW`'s own choice of pixels,
extended to 16 bits, so pictures and `POINT` come out as on stock (FPGA: a small adder state machine). Modes 1-2 draw
through stock's own code with a "pixel coming" message (C1); modes 3-6 use the line command (decided 2026-12-01). `GET_XY`'s
limit of 255 becomes the mode's size.

### 2.8 Letters
**Modes 1 and 2 (built, owner's choice 2026-11-30):** one message a letter, "a letter is coming" (`$4B`, with
`OVER`); the chip takes the 8 pixel rows and the colour byte stock writes as the letter (shape = new byte, or old XOR
new with `OVER`) and draws it in its own colours. Measured 26% slower than mode 0 with command 10 for every letter,
5% with this. The chip needs each written byte's old value (FPGA: read first, or a 6K copy). **Modes 3-6:** command
10, the letter told in full (no stock memory to take it from).

### 2.9 Channels
For storage, network and program windows. A channel record points at `$3D01`/`$3D02`; the door opens command bank 0,
which finds the driver by letter. Drivers are entered with the alternate registers in use (stock calls channels
inside `EXX`) and must keep them. Handles live in the driver's system RAM. `OPEN` and `CLOSE` doors come first (stock
`CLOSE` on an unknown letter jumps anywhere, `ROM_BUGS.md` 33). Works in mode 0 with the stock ROM. Timex's banked
channels (`CRCBN`) belong to the Timex bank design (4.2).

### 2.10 Speed
`*speed n` sets register `$08` (at or below the panel's ceiling, agreed). Stock timing loops run at 1x by the slow
door. A program's own timing loops run fast: stated as a limit. Interrupts and frames stay stock.
**Built in step H (2026-12-05):** `*speed 1|2|4|8` (bank F3), `$08`/`$09` in the register part, the slow door as a per-byte tag on each ROM image
(`core/slow-door.js`, ranges in `HARDWARE_CONTROL.md`), the speed in effect worked out in `core/bus.js` (tape, tag, `$08`, ceiling), a change down to
1x lined up on the video T-state edge. The comparison suite at 2x, 4x, 8x (`rom-compare.mjs --speed N`): `STATUS.md`. Demo "Speed".

### 2.11 Memory numbers and size
| Bank numbers | Use |
|---|---|
| `$00-$DF` | programs' RAM (up to 1,792K) |
| `$E0-$E5` | window into video memory; `$48` picks which 48K of the chip's 512K |
| `$E6-$FE` | kept (the mapper's `$F0-$FE` command bank view is removed) |
| `$FF` | stock |
| `$FF00-$FF0F` (high byte `$FF`) | **system RAM** for drivers, 128K at most. (Draft 2 said high byte `$01`, which the built two-byte numbers already give to programs' RAM; corrected while building step 1.) |

`isVideo` (`core/mapper.js`) treats only `$E0-$E5` as video. The command hardware's 256 bytes are the gate's.
**RAM in the FPGA:** 1,792K + 512K video + 128K system = 2,432K: a 4 MB chip (draft 1 said 2 MB: wrong).

## 3. How the parts fit: the shared things
| Thing | Users | Rule |
|---|---|---|
| Ports | stock: `$F4`, `$F5`, `$F6`, `$FF`, even ports; new: `$27`, `$2F` only | no new ports. `$27`/`$2F` checked on both real 2068s (2026-12-01, `ACCURACY.md`): empty, but one machine pulls bit 7 low on `$27` reads |
| Registers | `$00-$0F` machine, speed; `$10-$1F` memory; `$20-$2F` keyboard; `$30-$37` commands, doors; `$38-$3F` memory; `$40-$7F` video; `$80-$9F` sound; `$A0-$BF` pins, clock, temperature; `$C0-$CF` storage; `$D0-$DF` network; `$E0-$EF` I2C, SPI, serial (the mouse has its own read-only ports, low byte `$DF`, not registers); `$F0-$FF` DMA | a register claimed twice is refused (built) |
| Select port `$27` | ROM, programs, interrupt code | interrupt code puts it back; doors put it back for the ROM, commands and errors |
| Chunks 0-1 | stock or video ROM, `$F4`, cartridges, memory slots | video ROM all or nothing (2.1) |
| Slot 1 | memory slot, command banks, screen bank | order in 2.3 |
| Interrupt | stock frame interrupt | chip waits hold the processor, not the interrupt's length (agreed); interrupt code may not use commands, windows, or print in modes 1-6 |
| `NEW` (`$0D31`) | every new part | each part is reset by the start-up door; storage closes files; sound silenced; `$FF` and video ROM back to stock |
| Save states (lab) | every part | include every register, `$27`, and the door part's state |
| ROM room | video ROM 1.3K freed (E) + 36 bytes; screen bank 8K; command banks 3,840 bytes each today (V), more with a build change | |
| Stock RAM | BASIC | new parts never use it; drivers use system RAM |

## 4. The parts
"Ships" means the FPGA note, a demo and a speed test the project rules ask for.

### 4.1 Doors (shared)
Build: one part from today's command-hardware watchers and start-up reset, with the table in 2.3 and the IM 2 rule.
Tests: each door with and without its conditions (cartridge, `$F4`, memory slot, command bank), nesting through
`LIST` of keywords, errors inside the bank, `BREAK` at `scroll?`.

### 4.2 Added memory
Built; system RAM, `isVideo` and removing the `$F0-$FE` view done in build step 1. Later: RAM disk (through storage); arrays in banks
and programs over 64K belong to Version 3. Timex's bank design and banked channels: a later Memory-menu choice, after
its ROM faults are understood (`ROM_BUGS.md` 22-28).

### 4.3 ROMs
- **Stock:** unchanged. Version 2 fixes only where a door can apply them without changing bytes.
- **Video ROM:** a new `rom-video/` build from the movable source writes `roms/ts2068-0-video.rom` and the screen
  bank. It proves: unchanged outside S0, the graphics pixel steps and the listed patch sites; every stub at its
  address; `$3045`, `$0A00-$0A01` and all of `RELIED_ON` unchanged; the bank's same-address copies equal the ROM.
- **Version 3:** after the video ROM.

### 4.4 SCLD 2
The register list stands, with: hold automatic while the bank is in (bit 3 of `$45` stays for machine code); answers
from the chip in all new modes; current colours in the ROM's register set. Steps keep their order:
- **B:** door part, video ROM and bank, letters, clear, scroll, cursor; owner's test (`O` red, `/` green).
  **Built 2026-11-30 (simulator):** `*mode 1`/`2` turn the video ROM on; before each letter the bank says "a
  letter is coming" (`$4B`, with `OVER`; `rom-video/tell.asm`) and the chip takes the letter from stock's own writes
  (the owner chose this over command 10 for modes 1 and 2, 2026-11-30); each scroll is told (command 5); clears and everything else are drawn from stock memory when
  the bank closes (`SCLD2_REGISTERS.md`, "Built differently"). `tests/scld2-tell.mjs`: the owner's test in modes 1
  and 2, including what is shown; `*mode 0` clashes as stock; `FLASH` by the display; a scroll keeps both inks;
  `CLS`; the editor. The lab's BASIC video demo shows it (line 55). **Cost:** a print-heavy BASIC loop takes 5%
  longer in mode 2 than in mode 0 (80 frames against 76; with command 10 for every letter it was 26%).
  **FPGA (not designed or measured):** the chip's engine draws a letter of 64 pixels and copies whole cells with
  their records; two 768-bit mark sets (marked, held) and a settled flag per cell; the cell records (768 x 3 bytes)
  in block RAM read by the display for `FLASH`; the bank's open/close signal from the door part. Engine speed is
  invented (14 million RAM slots a second, `FPGA_ARCHITECTURE.md` 8.1). Not tried on a Pi 400.
- **B2:** windows **as streams, in the QL's style** (owner, 2026-11-30): `*window #n,left,top,width,height` opens stream n (4-15) on a chip window; `PRINT #n` carries colours and `AT`; a window keeps its colours; `*cls #n[,part]` (QL parts 0-4), `*scroll #n,rows`, `*pan #n,columns`; full windows scroll silently; `NEW` and `*mode` close them. The stock view's place. Details: `STATUS.md`, B2 section.
  **Built 2026-12-01 (simulator):** `*window #n,left,top,width,height` (streams 4-15, modes 1 and 2), `*cls #n[,part]`,
  `*scroll #n,rows`, `*pan #n,columns` in command bank 2 (`rom-ext/commands/bank-f2.asm`), with the window driver
  (letters, keywords, block graphics, user graphics; `INK`/`PAPER` 0-7, `FLASH`/`BRIGHT`/`INVERSE`/`OVER` 0-1,
  `AT`, `TAB`, `,`, ENTER, with stock's reports) and a copy of the font; the chip's window records and commands
  1-4; the stock view clipped around open windows; `*mode` closes windows. `tests/windows.mjs` 21. The lab's BASIC
  video demo shows a window beside the main screen (line 57). **Speed:** a print-heavy loop is about 30% slower to a
  window than to the main screen (105 frames against 81). **Not built:** `INPUT #n` (report J), placing the stock
  view (`*stockscreen`: matters with the bigger screens of step D), `INK`/`PAPER` 8 and 9 and `FLASH`/`BRIGHT` 8
  (report K, until step C). **FPGA (not designed):** 8 x 16 bytes of window records, a 768-bit "covered" map
  recomputed when a window moves, the engine's clear, scroll, box and cursor letter. Not tried on a Pi 400.
- **C:** colours 0-255, drawing through the chip, answers, `*palette`, `*box`, `*copy`. Split (owner, 2026-12-01) into
  C1 colours and drawing, C2 `*box`, `*copy` and the chip's questions, C3 new-picture loading screens.
  **C1 built 2026-12-01 (simulator),** with the review's fixes (`STEP_C_REVIEW.md`) and the owner's 7 decisions
  (`STATUS.md`): in modes 1 and 2 `INK`/`PAPER` take 0-15 or 0-255 (8 and 9 are plain colours; `*mode` drops their
  stock meaning from the masks and print flags); the current colours live in the chip's ROM register set and the
  screen bank tells it wherever stock changes `ATTR_T` (`DO_ATTS`, the two save/restore pairs, the `INK` statement at
  `$1C18`); a changed copy of stock's colour code (`TV_COL`) in the bank; clears drawn in the permanent colours; `PLOT`,
  `DRAW`, `CIRCLE` through a copy of `PLOTBC` in the bank at `$263E` (a door), with "a pixel is coming" before each
  pixel, so pictures are stock's pixel for pixel with no colour clash; a colour statement after `PRINT #n` goes to the
  main screen (`$1C01`, `$1C32`); `POINT`, `ATTR`, `SCREEN$` unchanged (stock memory); window `INK`/`PAPER` follow the
  mode, `FLASH`/`BRIGHT 8` leave the window's flag. The video ROM differs from stock outside S0 only at `$1C01`, `$1C18`,
  `$1C32` (the build checks). Registers: `SCLD2_REGISTERS.md`, "Built differently". `tests/scld2-colours.mjs` 19.
  Demo: line 58 of the lab's BASIC video demo. **Speed** (`tests/scld2-colours-speed.mjs`, frames, mode 0 against mode
  2): `DRAW` 36 full lines 139 against 165 (19% more), `CIRCLE` 1% more, `PRINT INK i` letters 2% more.
  **Limits:** machine code calling `COLOUR` through EXROM's table gets colours 0-7; a `POKE` to `ATTR_P` that keeps
  the low three bits keeps the chip's colour; a `POKE` to a colour byte, and the editor's flashing cursor, redraw that
  cell from stock memory (colours 0-7, as in step B); `PLOT PAPER n` leaves the cell's recorded paper.
  **FPGA (not designed or measured):** four colour bytes and two saved pairs in the ROM's register set; a pixel-coming
  latch (mask, cell, bit) and a fill flag; the engine draws one pixel or one cell in the given colours. Nothing new
  outside the FPGA. Not tried on a Pi 400.
  **C2 built 2026-12-01 (simulator):** `*box x,y,w,h`, `*copy x,y,w,h,tx,ty` in command bank 2 (`COMMANDS.md`); the
  chip draws (commands 4 and 5 in window 0, the stock view, clipped around open windows), then the bank writes the
  same pixels to stock memory with the watch held (bit 3 of `$45`), so `POINT`/`SCREEN$` see them (decision 2).
  Questions `$80` point, `$81` cell, `$82` screen for machine code (`SCLD2_REGISTERS.md`). `tests/scld2-box.mjs` 16.
  Demo: line 59. **Speed** (mode 2): `*box` of the whole 255 x 176 0.22 s (0.86 s before it filled whole bytes);
  `*copy` 128 x 176 on whole bytes 0.12 s, pixel by pixel 1.6 s (the Z80's stock-memory copy; the chip's own is
  quick at its invented rate). **Limits:** sizes 0-255, so a box cannot be 256 wide; colour bytes move only with
  whole cells; the answer index is shared by both register sets. **FPGA (not designed or measured):** nothing new in
  the chip beyond C1 and the engine's box and copy; questions read the picture and the cell records. Not tried on a
  Pi 400.
  **C3 built 2026-12-01 (simulator):** `*save "name" screen` / `*load "name" screen` on tape (owner: these words,
  plain bytes), command bank 1. Tape: header type 4 (stock `LOAD` passes it by; name, length, mode, block count), a
  block with mode, palette (768) and cell records (2,304), then 3 or 6 blocks of 8K from or into video memory through a
  borrowed slot. The Extension ROM's own `W_TAPE`/`R_TAPE` (Technical Manual 3.2.2.4, 4.2); an error inside them
  (`BREAK`) lands in the command's own error frame (ERR_SP), which puts the slot back before stock reports it. The
  header and colours wait in **one 8K bank of system RAM** (`$FF00`), now fitted with the command banks (2.11). Chip:
  record registers `$5B`/`$5C`. `tests/scld2-tape.mjs` decodes what `*save` writes and loads it back (modes 1 and 2),
  loads the demo tape `demos/scld2-picture.tap`, and checks `BREAK`. **Speed:** stock tape speed: mode 1 203 s, mode 2 332 s
  (measured on what `*save` writes). **FPGA (not designed or measured):** a second port on the cell-record RAM; 8K of system RAM (the outside RAM
  chip); tape as stock. Not tried on a Pi 400. Storage (4b) is to take the same words with an `"f:name"`.
- **D:** modes 3-6, 64 columns, 48 rows, coordinates over 255, 512K. **Reviewed** (`STEP_D_REVIEW.md`); the owner took
  all 8 recommendations (2026-12-01; `STATUS.md`): split into D1 chip and memory, D2 text, D3 graphics, D4 windows and
  pictures; one screen bank image per text size (32x24, 64x24, 64x48) picked by the hardware from the mode; the stock
  view watched and doubled in modes 3-6, `CLS` also clearing stock memory; lines by the chip's command 7 with stock
  `DRAWLN`'s pixels widened to 16 bits; the coordinates' high bits in one new chip register; `COPY` prints stock memory
  only (said plainly); `*save`/`*load` screen in modes 3-6 in D4; D1 may start before a Pi 400 arrives, but D1's
  speed test runs on one before D2. How it is built: `STEP_D_RUNBOOK.md`.
  **D1 built 2026-12-01 (simulator): the chip and memory, from machine code only.** Modes 3-6 (`core/scld2.js`); 512K
  of video memory, `$48`/`$49`, the mapper following `$48`; records and the covered map sized to the mode; fills and
  copies by whole bytes; window 0 the whole screen and the stock view watched and doubled; commands 7 (stock `DRAWLN`'s
  pixels) and 8; `BRIGHT` in command 10; clears in the permanent colours (parameters 29-31; the chip takes the permanent
  `BRIGHT`/`FLASH` from every `$4D` write, and `$4F` 7/8 save and restore the three; changed after the code review); `$5D` for the coordinates' high bits; the
  "16 or 256 colours" tests in `tell.asm` and `bank-f2.asm` fixed (2 and 3 bytes of the two ROMs changed, nothing
  moved). Details: `SCLD2_REGISTERS.md`, "Built differently, step D1". **BASIC still refused `*mode 3-6` until D2 (next note).**
  Tests: `tests/scld2-modes.mjs` (112 after the code review's fixes) and `tests/scld2-old.mjs` (3: modes 1 and 2
  against the chip before D1). Demo: `demos/scld2-modes.tap` (Video tab, a 512-wide size chosen, **Demo**).
  **Built 2026-12-03 (simulator), step D2:** `*mode 3`-`6` from BASIC (`*mode` limit 7; `*save`/`*load` screen stay at
  3, `PICTUREMODES`). Three screen-bank images from one source (`roms/screen-bank.bin`, `-64x24.bin`, `-64x48.bin`),
  each starting with the same jump table (`JP` at `$2000+3n`); the video ROM calls the table, and `core/video-rom.js`
  picks the image from the mode. Text in 64 columns is chip messages (letter = command 10; scroll = copy; clears = box).
  Every geometry constant is listed in `rom-video/geometry.mjs` (build prints `out/rom-video/geometry.txt`); four
  patches outside S0 (`$0E72`, `$2254`, `$225B`, `$150F`). `CLS` also clears stock memory. `BRIGHT 8`/`FLASH 8` work (fixed after the review: command 10's
  parameter 28 bits 4, 5 keep the cell's flag; a 2-bit mux in an FPGA, not designed or measured). Limits: ROM routines that return a screen address give a cell index; the lower screen does not climb with a scroll;
  `COPY` prints stock memory; `PLOT`/`DRAW` are D3.
  Test: `tests/scld2-text64.mjs`. Details: `SCLD2_REGISTERS.md`, "Built differently, step D2"; `COMMANDS.md`.
  **Built 2026-12-03 (simulator), step D3:** `PLOT`, `DRAW`, `CIRCLE`, `POINT`, `ATTR`, `SCREEN$` in modes 3-6 on the whole picture
  (x 0-511, y 0-175 / 0-367, B outside); `*box` and `*copy` with 16-bit numbers. 13 three-byte `CALL` patches in chunk 1 through
  call-in stubs (`$2624 $2635 $26CA $26CF $2764 $276F $279D $27AC $27C0 $27CA $2810 $288E $28D7`), 12 more jump-table entries in
  all three images (in the 32x24 image each does stock's own call), `rom-video/graphics.asm`. Chip: `$5D` is bits 8 of COORDS' x and y;
  command 7 takes an area (parameters 12-13) and "stock's rule" (parameter 14 bit 0: stop at the first point outside, answers say
  where stock leaves `COORDS`); points and lines keep the cell's flag for `BRIGHT 8`/`FLASH 8`. Coordinates wrap at 512 (stock's
  at 256) so a `DRAW` off the top or bottom leaves `COORDS` as stock does, tested at all four edges against stock. `*box`/`*copy`:
  bank F0 (`BOX16`, `COPY16`), far-called from F2. **FPGA:** the stop flag and two 16-bit positions of the line engine, an area
  register; not designed or measured. **Not tried on a Pi 400.** Tests: `tests/scld2-draw64.mjs` (73), speed `tests/scld2-draw64-speed.mjs`.
  Details: `SCLD2_REGISTERS.md`, "Built differently, step D3"; `COMMANDS.md`.
  **Built 2026-12-03 (simulator), step D4 (end of D):** `*window` in modes 1-6 (bank F0), `*cls #n[,part]`, `*scroll #n,rows`, `*pan #n,columns` in modes 3-6
  (bank F1; modes 0-2 handed to bank F2; F2 had 17 bytes free, 1,348 after the tidy-up), limits 64 x 24 / 64 x 48 from the mode; BASIC text and drawing in 3-6 already
  stayed out of open windows (chip `covered[]`; tested). The window letter driver is in bank F0 (one run of `OUT`s): 300 lines of 30
  letters 674 -> 539 / 538 frames (modes 2 and 5; 475 / 475 after the tidy-up, bank 0 calls its driver direct; F0 holds the stock font from $3D10, a space is 8 zero bytes). `*save`/`*load` screen in modes 3-6: 6/12/12/24 blocks, `$48` stepped and put back, cell
  records in own blocks, block size in the header; mode 6 = 1,189 s of tape, Node: save 104 s, load 123 s. `*stockscreen` not built.
  Tests: `windows.mjs` (85), `windows-picture.mjs`, `scld2-tape.mjs` (40), `scld2-window-speed.mjs`. **FPGA:** see `SCLD2_REGISTERS.md`
  "step D4"; not designed or measured. **Not tried on a Pi 400.** Opus review of D4 due at G4.
  - **The display:** the frame is 640 x 240, and **640 x 480 only in modes 5 and 6**; the lab's canvas follows. Built
    first with 480 rows always, the bench with video on was slower, over the runbook's 10% limit: with the second row
    copied once a line (the better of two tries), the best of 6 runs was 7 to 23% below the old code's, the medians
    from 1% above to 16% below. So that was dropped. With the frame made by the mode, the best of 6 runs of old and new
    code are 0 to 2% apart in all six video-on cases, the new medians 0 to 6% below [measured in Node, this laptop,
    other jobs running; single runs of unchanged code differ by up to 11%].
  - **Speed** [measured 2026-12-01, this laptop (i7-10610U, "powersave"), other jobs running, median of 3 runs; a frame
    is 16.6 ms]. `node tests/bench.mjs --scld2` (Node 24) and `--scld2 --chrome` (headless Chrome 145, the speed page
    `app/speed.html`; not a window on a screen). **Not tried on a Pi 400.**
    | ms | Node, two runs | headless Chrome |
    |---|---|---|
    | mode 6: a whole simulator frame, picture drawn | 2.23, 1.69 | 2.30 |
    | of that, drawing the picture | 1.61, 1.27 | 1.72 |
    | mode 6 full scroll, command 5 (512 x 376 up 8 lines) | 0.16, 0.12 | 0.16 |
    | the same with one window open | 0.79, 0.81 | 0.82 |
    | copying a 640 x 240 / 640 x 480 frame to a canvas (the call only) | - | 0.085 / 0.157 |
    These are the computer's time for the simulator's work. The 2068's wait for that scroll at the chip's **invented**
    14 million RAM slots a second (since 2026-12-05) is 13.75 ms for the copy (192,512 pixels = 192,512 slots read and written as
    words); a full clear is 98,304 slots, 7.0 ms; a whole-picture copy 196,608 slots, 14.0 ms. Redrawing the watched stock view
    is charged at the same rate (below).
  - **The watched stock view, mode 6** (speed row added after the code review; it measures **the simulator only**):
    watch on, the whole stock screen (6,912 bytes) written before every frame, one whole frame, picture drawn:
    2.69 and 2.64 ms in Node (two runs), 2.93 ms in headless Chrome, against 1.67, 1.69 and 1.74 ms for the plain mode
    6 frame in the same runs [measured 2026-12-01, this laptop, load about 1]. The difference, about 1 ms, includes the
    test's own 6,912 writes. No 2068 program writes that fast at stock speed. **Not tried on a Pi 400.**
  - **Limits:** BASIC cannot use the modes. C3's `*save`/`*load` screen reach video memory through `$E0` and take `$48`
    to be 0: a program that left `$48` elsewhere would save or load the wrong banks (D4 steps `$48` and puts it back).
    A change of the stock view's place (`$58-$5A`) still clears all the records, BASIC's in modes 3-6 included (D4).
    The engine charges every command at the copy rate, and a copy or box far larger than the screen is charged for its
    whole size (as before D1). With a window open, fills and copies go a cell's width at a time.
  - **How D1 could be built in an FPGA (not designed or measured).** In the FPGA: the mode's size and stride; a 6-bit
    base added to the window's bank number (`$48`); block RAM for the cell records (3 bytes x 3,072 cells; twice that
    with two pictures) and the covered map (3,072 bits); the engine's block copy and fill by memory words, with
    read-modify-write for an odd pixel in 16 colours; a line state machine (17-bit error sum, long and short sides, a
    step counter, two 16-bit positions with a clip test); a point (read the pixel and the cell's paper, write the pixel
    and the record); two more copies of 2 bits (`$5D`); for the permanent `BRIGHT`/`FLASH`, two data bits of a `$4D` write into 2
    flip-flops, and 3 bytes and two operations to save the clearing colours. Outside: video memory in a RAM chip (192K a picture, 512K in
    all; the review suggests a 16-bit 10 ns one), because block RAM is too small. Video output: two lines for each 2068
    line (896 x 524, 60.11 Hz is the review's proposal); about 28 MB/s of reads while a mode 6 line is shown
    (calculated, `STEP_D_REVIEW.md` 8). **The watched stock view is engine work too, and since 2026-12-05 the simulator charges it** (owner, 8.2 A): in modes 5 and 6 a
    marked stock cell is 64 and 128 slots (modes 1-6: 16, 32, 32, 64, 64, 128), so a stock screen rewritten whole each frame is 98,304
    slots in mode 6, 7.0 ms at the **invented** 14 million slots a second (it was the D1 reviewer's 14 ms estimate in pixels). A real chip would share that time and
    that video memory with commands and the display; whether it keeps up, or the view lags more, is not designed or
    measured. D2 turns watch on in modes 3-6, so BASIC will meet this. **Not designed:** how the display, the engine and the processor share that
    chip, the video output and its clock, the FPGA's size. **Not measured:** the real engine speed. Not tried on a Pi
    400.
- **E:** two pictures, view offset, sprites. **Built 2026-12-04 as step F (simulator; see `COMMANDS.md` "Motion", `SCLD2_REGISTERS.md` "step F"):** two pictures (`*draw`, `*show`, `*flip`, `*copy ...,p`), the view offset `*camera` with a fixed lower band, 64 sprites with `*sprite`, `*hide`, `*shape`, `*touch`, `*hit`, the line-39 latch, a frame-end touch pass, a report rule in the video ROM, the demo "Motion", the Video tab line and Pi rows in the speed page. Reviewed twice (`STEP_F_MID_REVIEW.md`, end review). **FPGA (not designed or measured):** `COMMANDS.md`, "Motion". Not tried on a Pi 400.
FPGA, Pi: `SCLD2_PLAN.md` section 6 and `FEASIBILITY_REVIEW.md`.

### 4.5 Printer and tape in new screens
- `LPRINT`: works as stock (the bank keeps the printer path).
- `COPY` (the 2040 prints 256 dots): modes 1 and 2 print stock memory, as stock. Modes 3-6 print the stock view's
  memory only (what programs wrote there); a full-picture `*copy` to the printer later if wanted.
- `SAVE SCREEN$`/`LOAD SCREEN$` (EXROM, stock), used mostly for tape loading screens: stock memory, 6,912 bytes, in
  every mode, so old loading screens load as before (in modes 1 and 2 the watch draws them as they arrive; in modes
  3-6 they appear in the stock view).
- **Loading screens for the new picture:** `*save "name" screen` and `*load "name" screen` on tape (and later
  storage) put the picture, palette and mode straight into video memory, so it builds up while it loads, as a stock
  loading screen does. Tape time at stock speed (E): mode 1, 24K, about 2 minutes; mode 2, 48K, about 4 minutes;
  stock 6,912 bytes, about 40 seconds. Packing the picture smaller is a later choice.
- **To check before step B:** which HOME chunks EXROM leaves in place while tape prints its messages; if HOME is
  paged out then, stock HOME prints them into stock memory, which the stock view shows.

### 4.6 `*` commands
Built: `*put`, `*get`, `*fill`, `*mode`, `*palette`. Each part adds its words in its own bank. Two-byte bank
numbers before storage (agreed). Names open.

### 4.7 Channels
**Built 2026-12-01 (simulator), after the Opus review (`CHANNELS_REVIEW.md`) and the owner's decisions:** channel
doors at `$3D03` (out) and `$3D06` (in), a close door at `$13CD` (and the fix for `ROM_BUGS.md` 33: a channel some
machine code made is just closed), the error door's insurance (`$0055` puts slot 1 and `$27` back), 10-byte records
before CHANS' `$80` (out, in, letter, driver bank, driver, two bytes), streams kept as offsets, records found from
`CURCHL`; `CHANOPEN` at `$200C` in bank 0 for other banks (`rom-ext/commands/channels.inc`). `tests/channels.mjs` 16
with a test channel: `PRINT #4` with colour codes, `INPUT #4`, `CLOSE #4`, two channels, reopening, the screen's
stream refused, a stock `CLOSE`, `NEW`, in a program, an error inside a bank. The `OPEN #` door waits for storage
(owner). Speed: measured with windows (B2), the first user.

### 4.8 Storage
**Built, steps E4 and E5 (2026-12-04):** pictures to `c:` (`*save`/`*load "c:name" screen`), `OPEN #n,"c:name"` with `PRINT #`, `INPUT #`, `LIST #`, `CLOSE #`, and `MOVE` between files and streams (`COMMANDS.md`, `STORAGE.md`). The tape door, the plain words, the `OPEN` door and `MOVE` are doors in the command hardware (fetch comparators and 3-byte patches); no stock ROM byte is changed. Not built: the RAM disk `m:` (E6, waiting for the owner's choice between a Z80 driver on every storage call and a volume in the storage part). DMA (4b0) stays deferred and untouched. **Not tried on a Pi 400.**
**File level (owner, 2026-11-30).**
- File level: registers `$C0-$CF`. Simulator: files kept by the browser; Pi 400: one folder; FPGA: SD card read by a
  small helper processor in the FPGA, not designed.
- Blocks: simpler FPGA, but the file system runs on the Z80 and the Pi shares a disk image, not a folder.
Words: `*save`, `*load`, `*cat`, `*erase`; `OPEN #n,"f:name"`. RAM disk: the same words on `m:`, a second volume inside the storage part (E6, built).
**Built, step E1 (2026-12-04): the part and its machine-code interface, no BASIC word yet.** `core/storage-part.js`: registers `$C0-$CF`,
BUSY, four handles with two 256-byte buffers each, 8.3 names, a host that answers or says PENDING; `createMemoryDisk`, a slow and a failing host
for tests; fitted with the command hardware; reset by the start-up door. Interface, FPGA note, demo and speed numbers: `STORAGE.md`. Seven differences
from the plan's interface are listed in `STORAGE.md` (error 10, error 7 for a bad handle, BUSY for "waiting", per-handle ERROR, DIR uses a handle, `now` in host calls, more invented times); the owner has not seen them yet. The Media control in the page, persistence and the Pi folder are E2. **Not tried on a Pi 400.**
**Built, step E3 (2026-12-04): stock SAVE, LOAD, VERIFY, MERGE on `c:` names** through the Extension ROM's tape routines (W_TAPE, R_TAPE) with an arming flag
set from stock's own name copy, so other names are untouched; `*cat`, `*erase`, `*tape`; a file is a tape (.TAP). `*save`/`*load` were not needed. Details: `STORAGE.md` "E3 as built", `COMMANDS.md`. **Not tried on a Pi 400.**

### 4.9 Network
**Owner, 2026-12-07: networking is done with channels, as on the Sinclair and QL, and machines can be linked as
Sinclair did.** This replaces `*fetch "url"` (2026-11-30, fetching only). Not designed. Starting idea (the `n:` name
is Claude's): `OPEN #4,"n:address"`, `INPUT #4`, `CLOSE #4`; `MOVE "n:address" TO "c:name"` to keep a file; a form for
another machine, with `PRINT #` to send. Web stays read-only; anything past these two comes back to the owner.
Simulator: the browser fetches (sites must allow it); Pi: the bridge; FPGA: an outside Wi-Fi module. How two machines
reach each other in each form is not designed.

### 4.10 Sound
A second AY at `$80-$9F`, **each of its registers a hardware register of its own** (no shared chip select an
interrupt music player could disturb). Stock AY and its joystick port unchanged. `*sound chip,register,value`.
`NEW` silences both. FPGA: AY cores exist.
**Built (step I, `STEP_I_PLAN.md`, `COMMANDS.md`):** registers `$80-$8F` (`$90-$9F` kept); `*sound` takes several register,value pairs; "no shared select"
is only half true, as `$2F` goes through `$27`, which can at least be read back; quiet at every report as the stock chip is.

### 4.11 Speed
`*speed n`, `$08`/`$09`, the slow door. Test: the comparison suite at 2x, 4x, 8x.

### 4.12 Keyboard and joystick
The drawn keyboard sends the stock matrix (two-step keys by sequence). New keys readable at `$20-$23`. Joystick stays
on the stock AY port. One-key entry dropped only in Version 3.

### 4.13 Pins, clock, temperature, I2C, SPI, serial, mouse
Machine features, named by what they do. Pi: the bridge; FPGA: pins on the board; simulator: pretend. Pins parked.

### 4.14 Lab only
Save states, debugger, comparisons, ROM choice (Leap is a lab choice; new parts are not promised with it). The
machine powers on with the stock ROM.

## 5. The FPGA machine (not designed)
Inside: Z80 core (M1, MREQ, IORQ visible to the doors), stock SCLD and SCLD 2, door part, register ports, memory
controller, two AYs, keyboard scanner, small helper processor for storage. Outside: a 4 MB RAM chip (16-bit, 10 ns
class), SD card, video connector, keyboard, audio, Wi-Fi module if network. **Not chosen:** board, Z80 core, video
output (two lines per 2068 line), memory timing.

## 6. The Pi 400 form
The simulator in the Pi's browser, started from the SD card, with the bridge for pins, storage folder and network.
Every feature must work; top speeds and mode 6 with sprites may need an FPGA. Tried on a Pi 400: the kiosk with the F9 lab at 4x, the speed test (2026-12-02) and the demos. **Not tried:** the helper, the Network screen, updates, real pins. The owner has one.

## 7. Build order
1. Shared fixes: door part (2.3), bank numbers and `isVideo`, register map, start-up resets for every part.
2. Video ROM and screen bank, **drawing exactly as stock** (no new drawing yet), on in mode 0 for the test: the
   comparison suite and program set must match stock, and `LIST` of keyword-heavy programs, errors in `scroll?`,
   `BREAK`, tape messages must work. This proves doors, stubs, call-outs and copies before any new drawing.
3. SCLD 2 B; then channels (built small: `OPEN` and `CLOSE` doors, channel doors, a driver table), moved before windows by the owner (2026-11-30); then B2 (windows as streams), C, D, E.
4. DMA (owner, 2026-11-30; **built as step M, 2026-12-07, after storage**, `DMA.md`): one block-copy part shared by storage, sound, network and picture loading. It was
   planned to be designed before storage; it was built after it, with register room kept for storage. Then
   storage, then network (fetching files), both on the channels built in step 3.
5. Speed, sound, keyboard registers.
6. Version 3, Timex banks: when the owner asks.
Each step: its tests, the comparison suite and program set, the speed test, the owner's typed keys run first. Opus
review before each section starts (owner's rule).

## 8. Checks
- **Done:** static survey of S0 and the graphics code (`screencheck`); Opus review of draft 1. Section 2.2 rests on
  them. Not traced at run time.
- **Done, measured:** EXROM's tape messages ("Start tape, then press any key.") go through `PUTMES` with no `$F4`
  paging and the video ROM in place, so in new screens they reach the chip like other text (4.5).
- **Build steps 1 and 2 (2026-11-30): done in the simulator.** `rom-video/build.mjs` moves S0 into the screen bank
  (20 entries, call-outs to `SELECT`, `RDCH`, `BREAK` and `RST $10`, jump-outs to `TV_COL` and `ERRB`, 1,412 bytes
  of bank code, 1,251 bytes of chunk 0 left free) and checks it; `core/video-rom.js` shows it. With the video ROM
  kept on in mode 0:
  - `tests/video-rom.mjs` 19 of 19: colour codes, `LIST` and `scroll?`, `BREAK` at `scroll?` (an error inside the
    bank, through the error door), `INPUT`, `EDIT`, `SAVE`'s message, `LPRINT` and `COPY`, each as stock; and while
    the bank was in, nothing read `$2000-$3FFF` outside its code and its copies.
  - The comparison suite with the stubs' time given back: **1,140 same, 0 different.**
  - The program set with the stubs' time given back: 24 of 26 same at the last check (androids after the R register
    was also given back). gulpman differs only in when a frame cuts a letter half drawn (its memory differs in 124
    of 5,265 frames and is the same at the end); pascal only in old return addresses below its own stack pointer,
    which nothing reads.
  - **The cost:** the stubs make text about 2-3% slower (one frame in 42 for 640 letters); drawing is unchanged.
    With real timing, the comparison differs in 2 timed cases and 15 programs (random seeds, beeps, game screens a
    step apart). Mode 0 uses the stock ROM, so this cost is only ever paid in the new screens.
  Not tried on a Pi 400.
- **Before step D:** whether the coordinate helpers and the bank budget hold.

## 9. What this changes in earlier agreements
1. The screen bank is the design for modes 1-6 (was the fallback): HOME has no room. It is only in while its own code
   runs; doors with call-outs and an error door, no count.
2. Modes 1 and 2: `POINT`, `ATTR`, `SCREEN$` ask the chip (were stock memory); stock memory is still written.
3. Hold and register set are automatic while the bank is in.
4. All fetch watching becomes one door part; channel doors at `$3D01`/`$3D02`; open and close doors before storage.
5. Current colours are kept in the chip; stock colour bytes keep the low three bits.
6. Bank numbers as in 2.11; system RAM `$FF00-$FF0F`, 128K at most; the `$F0-$FE` view goes.
7. A slow door keeps stock timing loops at 1x.
8. "One message a letter" set aside (2.8).
9. Every `*mode` resets the screen variables (2.6).
10. IM 2 vector reads come from slot 1 without banks; interrupt code may not print in modes 1-6.
11. Second AY: each register its own.

## 10. Decided by the owner (2026-11-30, "agree all")
1. The plan is agreed.
2. Storage: **file level.**
3. Network: **yes, fetching files only at first**; changed 2026-12-07 (4.9: channels, and linking machines).
4. `NEW` and `*mode` as in 2.6.
5. `COPY`, `SAVE SCREEN$`, `LOAD SCREEN$` and new-picture loading screens as in 4.5 (the owner pointed out that
   `SAVE SCREEN$` is for tape loading screens).
6. The limits are accepted: interrupt code may not print in modes 1-6; programs' own timing loops run fast at 2x-8x;
   machine code that calls the middle of stock screen routines fails in modes 1-6; stock `$FF` video modes only in
   mode 0.
7. `*` word names: decided together once the storage words exist.

## 11. Review of draft 1 (Opus, 2026-11-30): what changed
Taken: absolute doors, no count (finding 1); channel and screen bank no longer meet (2); `TV_COL` jump-out (3);
same-address copies of what S0 reads in chunk 1 (4); colour writers outside the bank listed (5); video ROM all or
nothing (6); screen variables reset at `*mode`, stub addresses in channel records, doors accept the video ROM (7);
EXROM stays stock, `SAVE SCREEN$` handled in 4.5 (8); RAM size corrected (9); IM 2 rule in the door part (10);
chunk-1 stubs as door-2-style addresses (11); coordinate helpers decided (12); bank budget and second bank (13);
the smaller points (slow door names its ROM, command bank free bytes, `$F0-$FE` view, error door restores, open door
needed by storage, `EXX`, save states, printer, tape, `$FF` modes, NMI, power-on ROM, joystick, AY registers).
Weighed and not taken: no bank at all (2.2, the numbers).
