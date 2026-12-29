# SCLD 2 register list (version 2)

**AGREED by the owner, 2026-11-30.** `*box` and `*copy` count from the bottom left, like `PLOT`. **Built
(`core/scld2.js`; steps A, B, C and D1, in the simulator):** modes 3-6, `$48`, `$49`, `$5D` and commands 7 and 8
(step D1, from machine code only; see "Built differently, step D1"); `$40-$44` with modes 0-6; `$45` bits 0 (watch), 2 (video ROM),
3 (hold); `$4A`; `$4B` (a letter is coming, bit 0 `OVER`: see "Built differently"); `$4C-$4F` (colours, step C1); `$50-$53`; `$56`/`$57` (answers, step C2); `$58-$5A`; commands 0, 5 (copy) and 10
(letter); cell records; `FLASH` done by the display; batched watch; waits. Unbuilt registers, bits and commands read
0 or are refused. Nothing is designed in an FPGA. Not tried on a Pi 400. The plan: `SCLD2_PLAN.md` and
`MACHINE_PLAN.md`.
**Built differently from the text below, in step B (the main session's design, within the agreed plan):**
- **The automatic hold (while the screen bank is in) DEFERS instead of dropping:** a held stock write is drawn from
  stock memory when the bank closes, unless a letter (command 10) or a copy (command 5) has drawn its cell
  meanwhile; a copy made while the bank is in "settles" its destination, so stock's own line moves there are not
  drawn. So clears, `PLOT`'s colour byte and an interrupt's writes still appear; the bank tells only letters and
  scrolls. Bit 3 of `$45`, set by machine code, still drops writes as the text below says.
- **`$4B`, a letter is coming** (new, the owner's choice for modes 1 and 2): write bit 0 = `OVER`; while the bank
  is in, the next 8 pixel rows written to one cell and then that cell's colour byte are the letter: shape = the new
  byte, or the old byte XOR the new one with `OVER` (so `INVERSE` needs nothing); drawn in the colour byte's ink and
  paper (8-15 with `BRIGHT`), with the `OVER` rule of command 10. A write to another cell, or the bank closing, ends
  it. The bank sends this instead of command 10 in modes 1 and 2.
- **Windows (step B2):** records `$53-$55` and commands 1-4 built. Windows 2-7 start closed (width 0), not whole
  screen; while one is open the stock view draws nothing in its cells. Command 3 does not scroll as soon as the
  cursor passes the bottom: the next letter scrolls first (bit 4) or is refused ("window full"), as the QL. Command 4
  fills in the window's ink, or its paper with parameter 15 bit 0. Record bytes 9-15 are left to the driver.
- **Colours (step C1, 2026-12-01; `docs/STEP_C_REVIEW.md`):** the current colours 0-255 live in the ROM's register
  set: parameters 26/27 temporary ink and paper, 29/30 permanent. New registers, written by the screen bank:
  `$4C` **a pixel is coming** (write the mask: the next stock bitmap write's bit under it is the pixel; when its cell's
  colour byte is written the pixel is drawn in the temporary ink if set, else in the cell's recorded paper; the record
  takes that ink and the byte's `BRIGHT`/`FLASH`); `$4D` **temporary := permanent**, written with stock's `ATTR_P` byte
  (a permanent colour whose low three bits no longer match the byte, as after a `POKE 23693`, is taken from the byte;
  since the D1 fixes, bits 6 and 7 of the byte also set the permanent `BRIGHT` and `FLASH`, parameter 31);
  `$4E` **temporary := this stock byte's colours** (the lower lines, `BORDCR`); `$4F` **colour operations**: 1
  permanent := temporary, 2/3 save/restore temporary, 4/5 a second save/restore, 7/8 save/restore the clearing
  colours (since the D1 fixes), 6 colour bytes drawn in the permanent colours (clears: the cell redrawn from stock memory in them) until 0 or the bank closes. A letter coming
  (`$4B`) takes ink and paper from the temporary colours and `BRIGHT`/`FLASH` from stock's byte. **`BRIGHT` picks 8-15
  for colours 0-7 only**, in 16 and 256 colours (window letters, clears and boxes too). All of these act only while
  watching (modes 1 and 2).
- **Questions (step C2):** `$80`-`$82` built as the table says; `$83`/`$84` (sprites) wait for step E. The answer
  index (`$56`) is one, shared by both register sets. BASIC does not use them in modes 1 and 2 (it reads stock memory).
- **Cell records, read and written (step C3):** `$5B` (a write goes back to the first), `$5C` (ink, paper, flags
  of cell 0, then cell 1 ..., 2,304 bytes; a write sets the record at once). For saving and loading pictures.
- **Watch marks cells and redraws whole cells** (once a frame and before any command), not single bytes.
- **The video ROM's switch (`$45` bit 2) and the register set follow the screen bank** (`core/video-rom.js`):
  while the bank's code runs the chip uses the ROM's set.
**Built differently, or settled, in step D1 (2026-12-01; V = checked by `tests/scld2-modes.mjs`):**
- **`$48`** takes 0-58; a larger value is ignored (V). A mode write leaves it; reset and `NEW` set it to 0.
  `$E0-$E5` follow it at once (V). `$44` reads 6, `$49` reads 64 (V).
- **A mode write sets the stock view's scale `$5A`** to what fills the screen: 0 in modes 0-2, 1 in 3 and 4, 3 in 5
  and 6 (V). Its place is 0, 0.
- **Window 0** is the stock view in modes 1 and 2 and the whole screen in modes 3-6 (V). In every mode neither it nor
  the stock view draws in the cells of open windows 2-7 (V).
- **Modes 3-6 never hold a watched write back,** the screen bank shown or not: it is drawn at the next frame or before
  the next command, so the latest drawing wins (V). `$4B`, `$4C` and colour operation 6 act only in modes 1 and 2 (V);
  `$4D`, `$4E` and operations 1-5 act in every mode.
- **Colours for BASIC's clears: parameters 29, 30, 31** (permanent ink, paper, flags), not 26, 27. When the ROM's
  register set is in use, window 0, **modes 3-6**: commands 1, 2 and 4 take ink from 29, paper from 30 (command 4:
  parameter 15 bit 0 picks the paper), and `BRIGHT` and `FLASH` from 31 bits 2 and 3, and give those to the records
  (V). Everywhere else they use the window's record, as before, so modes 1 and 2 and `*box` there are unchanged (V).
  Why the permanent ones: stock's `CLS` and scroll use `ATTR_P`.
  **Changed after the D1 code review (finding 2; owner's yes):** the flags first came from parameter 28, which every
  letter and point also writes. Now the chip keeps them itself, in **parameter 31** (was spare):
  - **Every write of `$4D`** (the `ATTR_P` byte) sets 31 from the byte: bit 6 to bit 2 (`BRIGHT`), bit 7 to bit 3
    (`FLASH`), the rest 0 (V). Parameter 28 does not touch clears (V).
  - **`$4F` operation 7 saves parameters 29-31, operation 8 puts them back** (new; one slot; reset: ink 0, paper 7,
    no flags, in the save too) (V). Operations 0-6 were in use; 7 and 8 were free (an unknown one does nothing).
  - A program's own register set keeps 31 as an ordinary spare byte. Modes 1 and 2 never read it.
  - **In an FPGA (not designed or measured):** on a `$4D` write, two data bits go into 2 flip-flops (the two used
    bits of parameter 31), beside the colour bytes it already sets; 3 more bytes and two operations for the save.
    Nothing outside the FPGA. Not tried on a Pi 400.
- **When `$4D` is written** (V: ROM source `home.inc`, `rom-video/tell.asm`; `plot.asm` writes only `$4C`). Two places,
  both only while the video ROM is on: stock's `DO_ATTS` for the **main screen** (for the lower lines it writes `$4E`
  with `BORDCR` instead), and, since this fix, the colour statement's hook at `$1C18`, with the byte stock stores in
  `ATTR_P` at `$1C1B`.
  - **Reaches the chip at once:** `INK`, `PAPER`, `FLASH`, `BRIGHT` as statements (V: typed, `tests/scld2-colours.mjs`).
    Before this fix `FLASH` and `BRIGHT` waited for the next main-screen `DO_ATTS`. `INVERSE` and `OVER` do not change
    `ATTR_P`.
  - **Does not reach it at once:** any other change of `ATTR_P` (23693): `POKE`, machine code, `LOAD CODE` over the
    system variables. It arrives at the next main-screen `DO_ATTS`: `PRINT`, `LIST`, `CLS`, and the end of `PLOT`,
    `DRAW`, `CIRCLE` (V for `PRINT`, typed). Until then 29-31 are stale. The lower lines (`INPUT`, reports, the editor)
    do not bring it. Machine code that prints by `RST $10` without selecting a stream does not bring it either (I).
  - **While the video ROM is off** (mode 0, or machine code that turns on watch alone) nothing is told. `*mode` writes
    29 and 30 itself, not 31; the `CLS` it ends with runs `DO_ATTS` for the main screen, which sets 31 (I).
  - **`NEW` and reset:** the chip's reset gives 0 on 7 with no flags, which is `NEW`'s `$38`.
  - **`CLS` is safe in every case:** stock's `CLS` runs `DO_ATTS` for the main screen just before it clears
    (`$08F9-$0901`) (V).
  **For D2:**
  - At `CLS`, and at a scroll made while `PRINT` or `LIST` is writing, send nothing: 29-31 are already right, because
    those select the main screen first (I for the scroll).
  - **Do not write `$4D` at a clear site to bring the colours up to date:** it also sets the temporary colours.
  - **The one gap:** after a `POKE 23693` with no main-screen `DO_ATTS` since, a clear or scroll reached only through
    the lower lines (`CLLHS` gives the old lower lines `ATTR_P`, `$08BC`) would use the chip's old 29-31, where stock
    uses the new byte. D2 must test this case. If it shows, write parameter 31 (flags) there from `ATTR_P`; the inks
    then need the rule `$4D` has (keep a 0-255 colour whose low three bits match), and a message that does that without
    touching 26 and 27 is not built.
  - **The lower lines clear in `BORDCR`'s colours:** `$4F` 7; write 29 = `BORDCR` bits 0-2, 30 = bits 3-5, 31 =
    `BORDCR` bits 6-7 moved to bits 2-3; clear; `$4F` 8. The temporary colours are not touched.
  - Parameter 28 no longer matters to clears.
  **For D3:** `*box` writes window 0's record, which these modes ignore in the ROM's set; there commands 1, 2 and 4
  use 29-31, so `*box` needs to set nothing for the usual case. To follow a `POKE`d `ATTR_P` as it does in modes 1
  and 2, it must write 31 from `ATTR_P` (`boxcolours` already makes that value). Lines and points (commands 7, 8)
  still take their flags from parameter 28, which every letter writes: set 28 before drawing.
- **Commands 7 and 8 take colours** from the window's record (ink, flags). In the ROM's set, window 0, modes 3-6:
  **temporary ink, parameter 26,** and flags, parameter 28 (V).
- **Command 7** draws stock `DRAWLN`'s pixels: no first point, the last one drawn, one point for each step of the long
  side (V: all 261,121 lines with dx and dy from -255 to 255, against a copy of the routine that was itself checked
  against the real ROM on 700 lines). Positions are signed 16 bits, the sums 17. It clips each point; the engine is
  busy for every step, drawn or not. `INVERSE` and `OVER` act on each point.
- **Command 8 and each point of a line:** as stock `PLOT` chooses. Without `OVER`: set unless `INVERSE`. With `OVER`:
  "set now" means not the cell's recorded paper; `OVER` turns it over, `OVER` with `INVERSE` leaves it. A set point
  takes the ink and makes it the cell's ink; a cleared one takes the recorded paper. `BRIGHT`/`FLASH` go to the
  record (V). It differs from stock only where ink and paper are the same colour (accepted, step C decision 1).
- **Command 10 applies `BRIGHT`** (flags bit 2: colours 0-7 become 8-15), in every mode (V). "0-7" is the colour as
  given, before a 16-colour mode cuts it to 4 bits, as in the other commands. D1 first shaded after the cut, which
  made a "letter coming" in mode 1 `BRIGHT` twice for a current colour such as 150 (only machine code can set one there);
  fixed after the code review, found by `tests/scld2-old.mjs`.
- **A mode write also ends a letter or pixel coming and colour fill** (V: `tests/scld2-old.mjs` allows for it).
- **`$5D`, the coordinates' high bits** (new, owner's step D decision 5): bit 0 = x bit 8, bit 1 = y bit 8; other bits
  read 0. **One copy in each register set,** like the parameters; `$4A` and the screen bank pick (V). A mode write and
  reset clear both. The chip does not use it: it is storage for the ROM (from D3), stock `COORDS` keeping the low bytes.
  `$5E-$5F` were free then; `$5E` is the string's now (lab version 3), `$5F` is free.
- **Cell records** go by the mode: columns x rows, row by row, at most 3,072. `$5C` goes round after 2,304, 4,608 or
  9,216 bytes (V). A mode write also sends `$5B` back to the first.
- **Fills and copies move whole bytes** (in 16 colours, odd edges a pixel at a time, and a copy that is not on whole
  bytes at both places is done a pixel at a time). The same picture and records as pixel by pixel (V: 400 random boxes
  in each mode).
Registers are reached through ports `$27`/`$2F` (`HARDWARE_CONTROL.md`); part bit 1 of `$04`.

## Also agreed (2026-11-30, after the base and feasibility reviews; not built)
- **Interrupts and waits:** the chip makes the interrupt, and stops counting its length while it holds the processor,
  so a wait cannot lose it. One command must take less than a frame. The simulator lengthens the request by the wait.
  **Engine time (owner, 2026-12-05, `FPGA_ARCHITECTURE.md` 8.1 and 8.2, A and A; built).** A command keeps the engine busy
  for the RAM slots it takes (one slot = one access to one 16-bit word of the picture's RAM; the counting rules are
  `core/slot-count.js`'s and `FPGA_ARCHITECTURE.md` 2.8's) at one **invented** rate of 14 million slots a second (2.016
  ticks a slot, 889 slots a 2068 line), the same in every mode and at every CPU speed. A whole-picture fill takes 7.0 ms
  in mode 6, 1.8 ms in mode 2, 3.5 ms in mode 5; a whole-picture copy 14.0 ms in mode 6 and 7.0 ms in mode 5; a letter
  2.3 us in mode 2 (4.6 us with OVER). Questions `$83` (touches) and the screen question read no video RAM: no time;
  `$84` (overlap) is charged the shape words it reads. **Redrawing the watched stock view is engine work at the same
  rate**, by cell: 16, 32, 32, 64, 64, 128 slots a cell in modes 1-6 (a whole stock screen 24,576 slots in mode 2,
  1.8 ms; 98,304 in mode 6, 7.0 ms; 20 changed cells 0.04 and 0.18 ms). It is added to the engine's busy time when the
  cells are drawn: before a command or question, at the frame's flush, when a held cell is released, a clear's colour
  bytes (charged together when the bank closes or the engine is next asked), and a pixel told (1 slot in 256 colours, 2 in 16).
  So a `*MODE`, a view change or turning the watch on (each redraws the whole stock view) leaves the engine busy
  for that time, and a command after it waits up to 7 ms in mode 6 (`$47`, `$46` and the parameter registers wait too).
  Time model: V in the simulator; what real RAM would give is C and I, not measured. Not tried on a Pi 400.
  The earlier model (pixels a second; the watch free; owner 2026-12-01) is gone. A program that rewrites the whole
  stock screen every frame in mode 6 makes the chip write 98,304 slots a frame (7.0 ms of the engine's time)
  (`MACHINE_PLAN.md` 4.4 D).
- **Watch is batched:** a stock write only marks its cell (768 marks); marked cells are redrawn at a set rate, and
  before any command or question reads the picture. The picture may lag about a frame. Turning watch on, a view
  change, command 9 and a mode write while watching report busy. **Needed before step B is done.**
- **No write back:** `$45` bit 1 is dropped. How `POINT` sees `*box` and `*copy` is settled before step C.
- **`BRIGHT` in 256 colours:** inks and papers 0-7 become 8-15.
- **The screen bank** (step B) is entered by hardware at a fetch in chunk 0, only when chunk 1 is HOME and slot 1 is
  stock; otherwise the stock path runs. The second ROM shows only when both HOME chunks do. The build checks that no
  routine in the bank can reach a hook.
- **Fewer messages per letter** (to design in step B: for example hold implied by the ROM's register set, and a
  letter command that takes the stock attribute).

## General rules
- Reset (and the `$0D31` watch for `NEW`) gives the values in the "Reset" columns. Picture memory is kept.
- Unused registers and spare bytes read 0 and ignore writes. Software writes 0 to spare bytes and bits.
- A **data** register steps its index after each read or write, so `OTIR` and `INIR` work.
- Two-byte values are low byte first. Positions are two's complement, so they can be negative.
- All screen positions count from the **top left**. BASIC's bottom-left origin is the ROM's job to convert.
- With the new registers at reset, the chip behaves as version 1 does (the existing demos). The one visible
  difference is the version number.
- **Interrupt code** may use the palette, shown picture, view, sprites and frame registers, putting back any index
  it moves. It must **not** use commands, windows or parameters: the main program may be half way through them.
  (The palette's red/green/blue position cannot be saved, as today: only one of the two should set the palette.)

## Map
| Registers | For |
|---|---|
| `$40-$44` | identity, mode, palette (built) |
| `$45-$4F` | stock link, pictures, video memory, register set |
| `$50-$57` | tell and ask: parameters, commands, answers |
| `$58-$5F` | windows and the stock view |
| `$60-$64` | sprites |
| `$65-$67` | frame and line |
| `$68-$6B` | view offset |
| `$6C-$6F` | kept: old-screen upgrades (own palette, replacement shapes) |
| `$70-$7F` | free (tile maps, copper, line interrupt, layers would go here) |

## Identity, mode, palette
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$40` | R | version: `3` in the lab and on the FPGA with the drawing commands below (the FPGA without command 13), `2` in the lab's version 2 and in FPGA builds before them | |
| `$41` | R/W | mode 0-6 (table below). Others read back as 0. A write stops the engine, resets all windows and the stock view's place, and sets the view offset to 0. It does **not** clear a picture | 0 |
| `$42` | R/W | palette entry | 0 |
| `$43` | R/W | red, green, blue of that entry in turn, then the next entry | stock 0-15; n from 16 as RRRGGGBB |
| `$44` | R | banks seen at `$E0-$E5`, `6` | |

| Mode | Size | Colours | Text cells | Bytes a line | Picture |
|---|---|---|---|---|---|
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 | 128 / 256 | 24K / 48K |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 | 256 / 512 | 48K / 96K |
| 5 / 6 | 512 x 384 | 16 / 256 | 64 x 48 | 256 / 512 | 96K / 192K |

Lines follow one another from the top. In 16 colours the left pixel is the high half of the byte.

**The border** in modes 1-6 is palette entry 0-7: the colour number the stock border would have (port `$FE` bits 0-2; with port `$FF` bit 2 set, the complement of the ink, bits 3-5). Mode 0 is the stock border. A program that loads other colours into entries 0-7 changes its border; there is no control bit. On the board a palette change in mid-frame shows about one line higher than in the lab.

## Stock link, pictures, video memory
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$45` | R/W | bit 0: **watch** (stock screen writes are drawn in the stock view). bit 1: unused (was write back). bit 2: **second ROM** (it is seen wherever stock HOME ROM would be). bit 3: **hold** (see below) | 0 |
| `$46` | R/W | picture shown, 0 or 1. Takes effect at the next frame; reads the value asked for | 0 |
| `$47` | R/W | picture drawn on, by commands and the stock view, 0 or 1 | 0 |
| `$48` | R/W | which video memory bank appears at `$E0` (0-58); `$E1-$E5` show the next five | 0 |
| `$49` | R | video memory in 8K banks, `64` (512K) | |
| `$4A` | R/W | bit 0: **register set**, 0 = programs', 1 = the ROM's | 0 |
| `$4B-$4F` | | free | |

- **Second ROM:** a switch of its own, not tied to the mode. Only `*mode` sets it; programs must not (nothing in the chip
  stops them). The chip's reset, `NEW`'s
  `$0D31` included, clears it. A program that writes only `$41` keeps stock ROM. **Never switched from interrupt
  code.**
- **Hold:** while set, stock writes are not drawn, and setting or clearing it redraws nothing. The second ROM
  sets it while it writes stock memory as stock does and tells the chip the same thing itself. It must put `$45` back
  as it found it on every way out, errors and `BREAK` included. A write by interrupt code during a hold is not drawn.
- **Register set:** two copies of the parameter index and 32 parameter bytes (`$50`, `$51`), the selected window
  (`$53`) and the answer index (`$56`). `$4A` says which copy those registers reach, and which a command or
  question uses. Window records, answers, the engine and everything else are shared. The ROM puts back `$4A` and
  the select port (`$27`) as it found them, so a program's settings survive a ROM call. Interrupt code still may
  not use commands. About 40 bytes more in the chip (the review's estimate; not designed).

| Video memory banks | Use |
|---|---|
| 0-23 | picture 0 |
| 24-47 | picture 1 |
| 48-55 | 256 sprite shapes, 256 bytes each (16 lines of 16, a byte a pixel) |
| 56-61 | **FILL's two maps (lab version 3): a FILL overwrites 56 and half of 57 (modes 1-2), 56-58 (modes 3-4) or 56-61 (modes 5-6)** |
| 62-63 | eight fonts of 2K (command 13) and replacement shapes (no command writes them) |

`$48` does not follow `$47`. At reset `$E0-$E5` are the start of picture 0, as in version 1.

## Drawing commands: lab version 3 (parts L1 to L4 of `SCLD2_DRAWING_BRIEF.md`)
**Built in the lab's chip (`core/scld2.js`, checked by `tests/scld2-draw.mjs`) and, except command 13 and `$5E`, in the FPGA source (`fpga/rtl/scld2/`, checked by
`tests/fpga-scld2g.mjs` on the benches; not yet run on the board). Not tried on a Pi 400.** The lab's chip has a start option, version 2 or 3 (3 by default). Version 2 turns all of this off. **`$40` reads 3 in version 3** (the drawing commands are in), 2 in version 2.
The brief is the full rule; this is what a program sees.

**`$52` bit 5, flip pending.** 1 from a write of `$46` (also if that picture is the one shown) until the chip changes the picture at line 39, or a mode
write or a reset. Reading does not clear it; command 0 does not touch it. All modes.

**Parameter 15** (commands 4, 7, 8; bit 1 also 12 and 14; bits 0 and 5 also 12; 0 and 1 behave as version 2):
| Bits | Meaning |
|---|---|
| 0 | command 4, operation 0 only, and command 12: paper, not ink |
| 1 | **the colour rule**, commands 4 (operations 0, 1), 7, 8, 12, 14 |
| 2-3 | command 4: 0 set, 1 OVER, 2 FLIP, 3 refused (`$52` bit 0, nothing drawn) |
| 4 | command 4: outline only |
| 5 | command 12: rule B (by colour number), not rule A; the others ignore it |
| 6-7 | ignored; write 0 |

- **Colour rule:** a cell that gets a dot takes the command's ink, paper, BRIGHT and FLASH (the window record's bytes 6-8, or BASIC's parameters in the
  ROM's set, modes 3-6, window 0: boxes 29-31, lines and points 26-28; **lines and points now have a paper:** window byte 7 or parameter 27). If the
  cell's record differs, all 64 dots are redrawn first (a dot that is not the recorded paper becomes the ink, any other the paper). A dot that is clipped
  off or covered leaves its cell alone. The record is then the command's, also where only paper dots were drawn.
- **OVER (operation 1)** without the rule: a dot of the recorded paper becomes the command's ink, any other the cell's paper; the record takes the
  command's ink, BRIGHT, FLASH and keeps the paper. With the rule: the cell first takes the colours, then the dots are turned over between them.
- **FLIP (operation 2):** a dot of the recorded paper becomes the cell's own recorded ink, any other the paper. The record does not change. Twice gives
  the picture back if the cell holds only its two colours.
- **Outline:** up to four boxes one dot thick, each clipped by itself; no dot twice. Width or height 0 or less draws nothing.
- **Time (slots):** boxes with rule, OVER, FLIP or outline: 32 a cell wholly inside in operation 0, else 64 (16 and 32 in 16 colours), once a side for an
  outline. Lines and points: a redrawn cell 64 or 32, then the dot as before.

**FILL, command 12** (part L2). Fills an area of the whole drawn picture (`$47`) from a seed.
**From a program:**
1. Parameters 0-3: the seed x, y (signed, from the top left). Parameter 15: bit 0 paint in paper, not ink; bit 1 the colour rule; bit 5 rule A (0) or
   rule B (1). The selected window gives the colours only (ink, paper, BRIGHT, FLASH, as command 4): no window, no area, the view offset ignored.
2. Write 12 to `$52`. Read `$52` until bit 7 is 0. Reading `$52` never waits, and interrupts run.
3. To stop (BREAK): write 0 to `$52`, then read until bit 7 is 0. The cell in work is finished, none other begun, so every cell is wholly old or
   wholly new with its record; a stop while the fill is still spreading changes nothing.
4. The answer: `$56` = 0, read `$57`: 1 finished, 2 stopped.

**While it runs, touch only `$52`, and stop first.** These wait for the end, and after a wait no stop can follow: another command, a write of a
parameter (`$50`, `$51`), `$53`, a read or write of `$55`, a read of `$57`, a write of `$5E`, a write of `$46` or `$47`, a write of `$4B`-`$4F`, and a DMA to
video memory. A mode write or reset ends it, perhaps part painted. Plain stock screen writes are drawn after it. A letter told by the screen bank
keeps its colours (its `$4B` waits); one begun before the FILL is drawn from stock memory afterwards. **A program that reads or writes picture
memory (`$E0`) or records (`$5C`) meanwhile gets an undefined result** (the lab shows the finished fill from the start; a board shows part of it).

- **Seed** off the picture or in a covered cell: nothing is drawn, the answer is "finished". Cells covered by open windows 2-7 are walls.
- **Rule A:** a dot is "set" when it is not its cell's recorded paper, as picture and records were when the command began; the fill goes over dots
  that are set as the seed is, or not set as it is. **Rule B:** over dots of the seed's colour number. Neighbours: left, right, up, down.
- **Painting:** at the end, cell rows from the top, cells left to right. With the colour rule a painted cell takes the command's colours as above; without
  it only the filled dots change, and the record becomes the command's only if all 64 dots are filled. OVER and INVERSE do nothing.
- **Work space: video banks from 56 are overwritten** (from video address `$70000`: map W, then map P, each width x height / 8 bytes; a map row
  is width / 8 bytes, the leftmost dot the top bit of the first byte): bank 56 and half of 57 in modes 1-2, banks 56-58 in modes 3-4, 56-61 in
  modes 5-6. Banks 62-63 are not touched. The maps need not be cleared first.
- **Time** (slots): every 32-bit word of a map read or written: 2; looking at a row: its picture words and the row of both maps; per cell row painted,
  its eight map rows; a painted cell 64 (32 in 16 colours). The worst picture tried (a snake of columns, 512 x 384): 467 ms of the lab's time; a
  blank 512 x 384 screen 33 ms. A worse picture may exist.
- **In the lab** the fill is worked out at once (tens of milliseconds of the computer's time for the worst picture, in Node on a PC) and its time
  charged; a stop puts back the cells not yet reached, so the screen may show the finished fill early, never a wrong end.
- **In the FPGA (built; benches only):** engine program, a 32-bit sideways-grow unit, and one waiting bit a row (384 bits of the chip's small RAM). No new
  block RAM and no outside part: the maps (up to 48K) are in the picture RAM. **It charges no slots and takes its own time, longer than the lab's.**
  On the engine bench with memory that answers at once (the shortest possible; the board is slower, not measured), modes 2 / 4 / 6: blank 21 / 43 / 87 ms,
  zigzag 205 / 570 / 1,470 ms, snake of columns 226 / 750 / 1,510 ms. A stop before painting takes effect at the next pixel row, during painting at the next cell.

**A string, command 13 and `$5E`** (part L3): one command, then a code a write, for a row of text in a chip font.
1. Set the parameters, then write 13 to `$52` (it draws nothing; the count and reason become 0, the string is open, the answer index 0).

   | Parameter | Meaning |
   |---|---|
   | 16 | font 0-7 (low three bits) |
   | 17, 18 | first and last code allowed (LeapNext: 32, 126) |
   | 19 bit 0 | bold: each shape row OR itself shifted right one dot |
   | 19 bit 1 | use the selected window's cursor (below) |
   | 24, 25 | column and row of the first letter, in the selected window |
   | 26, 27, 28 | ink, paper, flags, exactly as command 10 (INVERSE, OVER, BRIGHT 8, FLASH 8) |

2. Select `$5E` and write the codes (`OTIR` will do). Each write waits while the chip is busy. A code outside first..last closes the string (reason 2);
   a column past the window's edge or a row outside it closes it too (reason 1). Else the letter is drawn as command 10 draws it, at column
   24 + count. The shape is the 8 bytes at video address `$7C000` + 2048 x font + 8 x code; bold first, then INVERSE.
3. Once closed, further writes are ignored at no cost, so `OTIR` may run to its end. Any other command (also 0), a mode write or a reset closes it.
4. Answers: `$56` = 0, read `$57` twice: **the count** of letters done, then **the reason**. The read waits for the last letter. **Read `$52` bit 0 first:**
   1 means command 13 was refused (count and reason are then 0). The count is one byte: with the cursor option 256 letters read as 0.

   | Reason | Meaning |
   |---|---|
   | 0 | open, or closed by another command or question, a mode write or a reset |
   | 1 | right edge of the window, or a row outside it |
   | 2 | a code outside first..last |
   | 3 | the window is full (`$52` bit 6 = 1); with `$52` bit 6 = 0: in mid-string the window is no longer open, or 0 or 1 is selected |

Parameters are read at every letter and none is changed, so ink may change in mid-string (from an interrupt). Such an interrupt
must give **no command and no question** (each closes the string), and must put back `$27`, and `$50` and `$4A` too if it uses them. There are no
control codes. A letter in a cell covered by an open window is counted but not drawn.

- **With the window's cursor** (19 bit 1): window 2-7, open, else command 13 is refused (`$52` bit 0). Place, colours, wrap and scroll are command 3's;
  24-28 are not used. A full window without scroll: `$52` bits 6 and 0, reason 3, closed.
- **Time (slots) a letter:** command 10's plus 4 for the shape: 36 in 256 colours, 20 in 16; 68 and 36 with OVER.
- **Fonts:** banks 62-63, eight of 2K, 256 codes each. No command and no FILL writes them; mode writes, reset and NEW do not clear them; after power-up
  they hold rubbish, so load a font once (`MEMCOPY` into banks 62-63, or through `$E0` with `$48` = 58).
- **How it could be built in an FPGA (not designed, not measured):** a one-code latch, a count, an open flag and a reason at `$5E`, and eight bytes
  from the font into the letter expander that command 10 already has (brief 11.1, 11.2). No outside part; the fonts are in the picture RAM.

**CIRCLE, command 14** (part L4). Parameters 0-1 and 2-3 the centre x, y (signed, in the selected window), 4-5 the radius (signed; negative
draws nothing, 0 the centre only), parameter 15 bit 1 the colour rule. Each dot is drawn exactly as command 8 draws one (colours, INVERSE, OVER, clip,
cover; no area height), by the midpoint method, the four poles first. No dot comes twice for radius 1-2047, so OVER is right. No answers, and no
"last position" changes. Time: command 8's for each dot inside the window, plus redrawn cells. Radius 20, 112 dots, 256 colours: 112 slots
without the colour rule, or with it where the cells have the colours already; about 1,000 to 1,400 with it over cells of other colours. Dots outside
are not charged by the lab but cost an engine time: keep the radius to 2047 or less.
**In the FPGA (built; benches only):** engine program that calls command 8's dot routine four or eight times a step; no new hardware and no outside part.
Its pictures, records and slot counts are the lab's on the engine bench; its speed on the board is not measured.

## Tell and ask
| Reg | R/W | Meaning |
|---|---|---|
| `$50` | R/W | parameter index, 0-31 |
| `$51` | R/W | parameter data |
| `$52` | W | command or question number |
| `$52` | R | status: bit 7 busy; bit 6 window full; **bit 5 flip pending (lab version 3, see "Drawing commands")**; bit 0 last command refused |
| `$53` | R/W | selected window, 0-7. All commands and most questions use it |
| `$56` | R/W | answer index |
| `$57` | R | answer data |

**How to use:** wait until not busy; set parameters; write the command; for a question, wait until not busy, then
read the answer (its index is set to 0). Parameters keep their values, so send only what changed.
**Nothing is lost while busy:** a write to parameters, `$47`, `$53`, window records or `$52`, and a read of answers,
**makes the processor wait** until the engine is free. Command 0 is taken at once. (A write to `$41` also is: it
stops the engine.) A long wait delays interrupts by as long as the drawing takes. The simulator must charge this
time; its engine speed is invented, and the wait is not designed in an FPGA. A command refused (unknown, or in mode 0) draws nothing and sets bit 0.

### Parameters
| Bytes | Name |
|---|---|
| 0-1, 2-3 | x, y. Commands 12 (the seed) and 14 (the centre) too |
| 4-5, 6-7 | width, height. Command 14: 4-5 the radius |
| 8-9, 10-11 | to-x, to-y |
| 12 | see-through colour for copy. **Command 7 (step D3): with 13, the area's height in lines (0 = the window's)** |
| 13 | rows to scroll |
| 14 | copy from: bit 0 picture number, bit 7 "use it" (0 = from the drawn picture). **Command 7 (step D3): bit 0 = stock's rule (see "Built differently, step D3")** |
| 15 | **the drawing commands' option byte (lab version 3, see below); 0 and 1 as before.** Bit 0: command 4 fills in the paper |
| 16-23 | the 8 pattern bytes of a letter. **Command 13:** 16 font, 17 first code, 18 last code, 19 bold and cursor bits |
| 24, 25 | command 10: column, row |
| 26, 27 | command 10: ink, paper |
| 28 | command 10: flags, as window record byte 8, but bit 4 = keep BRIGHT, bit 5 = keep FLASH (D2 fix: the cell's own flag is used, and bits 2 and 3 are ignored for that flag). Bits 6-7 unused. Lines, points and circles read bits 0-3 only, except in BASIC's case (modes 3-6, window 0, the ROM's set), where they obey bits 4 and 5 too |
| 29-31 | spare in a program's set. In the ROM's set: permanent ink, permanent paper (step C1), permanent flags (31: bit 2 `BRIGHT`, bit 3 `FLASH`; "Built differently, step D1") |

**Positions are inside the selected window,** from its top left, and drawing is clipped to it. Pixels for drawing,
cells for text. Colours and `INVERSE`/`OVER` come from the window.

### Commands
| No. | Does |
|---|---|
| 0 | stop the engine |
| 1 | clear the window to paper; cursor to 0, 0 |
| 2 | scroll the window up by "rows" cells; the bottom is cleared to paper. Clears "window full" |
| 3 | letter: draw the pattern at the window's cursor, then move it on, wrapping at the window's right edge. Past the bottom: if the window scrolls by itself, it does; otherwise "window full", and further letters are refused until the cursor is moved or the window scrolled or cleared |
| 4 | filled box x, y, width, height |
| 5 | copy that box to to-x, to-y; overlaps come out right |
| 6 | the same, skipping pixels of the see-through colour |
| 7 | line from x, y to to-x, to-y: **the pixels stock `DRAW` (`DRAWLN`) would choose, widened to 16 bits** (owner, 2026-12-01; step D decision 4) |
| 8 | one point at x, y |
| 9 | redraw the whole stock view from stock memory (ignores the window) |
| 10 | **letter, complete:** parameters 16-28 (index 16, then one `OTIR` of 13 bytes). Drawn at that column and row of the window, in that ink, paper and flags. The window's cursor and colours are neither used nor changed; nothing wraps or scrolls; outside the window nothing is drawn |
| 12 | **FILL** (lab version 3): see "Drawing commands" |
| 13 | **string** (lab version 3): then codes written to `$5E`; see "Drawing commands" |
| 14 | **CIRCLE** (lab version 3): see "Drawing commands" |

Command 3 is for text whose place the chip keeps (program windows, step B2). The ROM keeps the print position for
ordinary BASIC text in its own stock variables, and uses command 10. With `OVER`, where the letter's bit is set
(after `INVERSE`): a pixel in the cell's recorded paper colour becomes the ink, any other becomes paper; where it is
clear, the pixel is left. (Proposed; confirm when built.)

A copy of whole cells to whole cells takes their cell records with it (scrolling needs this). The second ROM scrolls
with copy: stock scrolls part of the screen, and commands 1 and 2 clear to the window's paper, which the ROM does
not set.

Copy reads only inside the window; what would come from outside is not drawn. With "copy from", the same window
area of that picture is the source.

### Questions
| No. | Asks (parameters) | Answer bytes |
|---|---|---|
| `$80` | point (x, y) | set (0/1: not the cell's paper colour), colour, inside window (0/1) |
| `$81` | cell (x = column, y = row) | 8 bytes: one bit a pixel, set = not paper; then ink, paper, flags |
| `$82` | screen | width (2), height (2), columns, rows, colours (2), pictures |
| `$83` | sprite touches since last asked | 8 bytes: bit n = sprite n touched a sprite; 8 bytes: bit n = sprite n touched background. Then cleared |
| `$84` | do two sprites overlap now (x = one, y = the other) | 0 or 1 |

- With `$81`, BASIC finds the character for `SCREEN$` by matching the 8 bytes against its letters, user graphics
  rules included, as stock does. `ATTR` is made from ink, paper and flags.
- **Cell records:** for every 8x8 cell of both pictures: ink, paper, flags (`BRIGHT`, `FLASH`). Drawing in a cell
  sets them to the colours used; clear sets them all. At most 6,144 records, 3 bytes each: 18K, **in chip memory**,
  because the display reads them. FPGA cost not measured. **Direct writes to video memory do not update them.**
- **`FLASH` is done by the display:** in a cell whose record has it set, in the other flash phase, paper-coloured
  pixels are shown in the ink and all others in the paper. The picture's bytes do not change. In a stock view,
  watched attribute writes set the record. (Step A redraws picture bytes instead; step B changes that.)

## Windows
A window is an **area of the picture** with its own cursor, colours, scrolling and clipping. Nothing is saved
underneath: where windows overlap, the latest drawing stays. Windows are placed on whole cells.

| Reg | R/W | Meaning |
|---|---|---|
| `$54` | R/W | window record index, 0-15 |
| `$55` | R/W | window record data, of the window chosen by `$53` |

| Byte | Meaning | Reset |
|---|---|---|
| 0, 1 | left column, top row | 0, 0 |
| 2, 3 | width, height in cells (cut to the screen; 0 = nothing is drawn) | whole screen |
| 4, 5 | cursor column, row | 0, 0 |
| 6, 7 | ink, paper (16 colours use the low 4 bits) | 0, 7 |
| 8 | flags: 0 `INVERSE`, 1 `OVER`, 2 `BRIGHT` (record only), 3 `FLASH` (record only), 4 scrolls by itself | 0 |
| 9-15 | spare: kept for letter width, height and font | 0 |

**While the second ROM is selected (bit 2 of `$45`), window 0 has the stock view's place and size:** moving one
moves the other, so an old program's `PRINT`s and `POKE`s stay together. The ROM draws all its text, the lower lines
included, in window 0, in stock's 32 x 24 cells. `*window` offers 2-7 to programs. **To work out before B2:**
letters in a doubled view must be doubled; modes 3-6 have more than 32 columns; window 1's use.

## Stock view
Where the old 256 x 192 screen appears, and how big. It is not one of the eight windows.

| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$58`, `$59` | R/W | left column, top row of the view | 0, 0 |
| `$5A` | R/W | bit 0: double across; bit 1: double down | 0 |
| `$5B`, `$5C` | | cell records, read and written (step C3) | |
| `$5D` | R/W | coordinates' high bits: bit 0 x bit 8, bit 1 y bit 8 (step D1) | 0 |
| `$5E` | W | a code of the open string (command 13, lab version 3); ignored when no string is open | - |
| `$5F` | | free | |

- With watch on, a stock bitmap write redraws its 8 pixels and an attribute write its cell, in the drawn picture,
  clipped to the screen, using the fixed stock colours' palette entries 0-15, `BRIGHT` and `FLASH` as stock.
- **A change of the view's place or size,** turning watch on, or a mode written while watching, redraws it. Old
  pixels elsewhere stay.
- `FLASH` is done by the display, as above. (Step A, as built, redraws the flashing cells instead.)
- Watch uses the stock screen at 16384 in its ordinary layout. Other stock video modes are not followed.

Because the view uses palette entries 0-15, `*palette` on those changes the old screen too. Its own palette is a
later addition (`$6C-$6F`).

## Sprites
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$60` | R/W | sprite number, 0-63 | 0 |
| `$61` | R/W | its 8-byte record in turn, then the next sprite | |
| `$62` | R/W | see-through colour in shapes | 0 |
| `$63` | R/W | background colour, for "touched background" | 0 |
| `$64` | R/W | bit 0: sprites shown; bit 1: go; bit 2: with flip; bit 3: sprites on the whole picture, the lower screen too | 0 |

| Record byte | Meaning |
|---|---|
| 0-1, 2-3 | x, y on the screen (not a window) |
| 4 | shape, 0-255 |
| 5 | flags: 0 visible, 1 mirrored, 2 upside down |
| 6-7 | spare |

- Reset clears all records. Sprites lie over the picture, are not part of it, and do not move with the view.
  A lower number is on top. At most 16 are drawn on one line; the lowest numbers win.
- Sprites show on the 176 lines above the lower screen (368 in modes 5 and 6). With `$64` bit 3 they show on all 192 (384). Bit 3 is latched at line 39 with bit 0, and a mode write clears it, so set it after the mode. In the lower screen the view offset does not apply, for the picture or for the "touched the picture" test. The `*` commands keep bit 3.
- In 16-colour modes sprites still use all 256 palette entries.
- **Touches** are noticed as the picture is displayed: two drawn, non-see-through sprite pixels in one place; or
  one over a picture pixel that is not the background colour, where that sprite pixel is the one shown (a pixel hidden under a
  lower-numbered sprite does not touch the picture; changed 2026-12-04 so the display's one sprite number a pixel can tell it).
  A sprite left out by the 16 limit, or off screen,
  touches nothing. Question `$84` compares shapes and places whether displayed or not.

## Frame, line, view
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$65` | R | frames since reset, 0-255, wrapping | 0 |
| `$66`, `$67` | R | current line of the 262; reading `$66` holds `$67` to match. Which number is the first picture line is fixed at build | |
| `$68-$69` | R/W | view x offset | 0 |
| `$6A-$6B` | R/W | view y offset | 0 |

The view offset says which picture pixel is at the top left, wrapping; it takes effect at the next frame, after
both bytes of a value are written (high byte last). It moves the whole picture, windows and stock view included.

## Not settled by this list
Engine speed beyond the simulator's 14 million slots a second (`FPGA_ARCHITECTURE.md` 8.1; real RAM not measured), the order of engine,
watch and processor writes that meet (not promised), memory sharing, video output, FPGA size and Pi 400 speed.

**Built differently, or settled, in step D2 (2026-12-03; V = checked by `tests/scld2-text64.mjs`):**
- **No new registers.** The 64-column text uses command 10 (letter: parameters 16-23 the pattern, 24 column, 25 row, 28
  flags), commands 1, 2, 4, 5 and the colour operations `$4F` 7, 8, 1 and `$4E` as in D1 (V).
- **Screen-bank image by mode:** modes 0-2 show the 32x24 image, 3-4 the 64x24 one, 5-6 the 64x48 one. In an FPGA this is
  a 2-bit image select from `$44`'s mode, in front of the ROM address lines. Only `*mode` writes the mode, never while
  the screen bank is shown; a program's own `OUT` to `$44` would change the image under the 64-column position counters
  (I, not guarded).
- **Print position in 64-column images:** the position counters are as in stock (`C = COLS+1-column`, `B = ROWS-row`, with COLS 64 and ROWS 24 or 48); `DFCC` and
  `DFCCL` hold a cell index (row x 64 + column), so a program must not read them as addresses (V).
- **The printer stays 32 columns wide** (the `PR` flag path is unchanged) (V).
- **`BRIGHT 8` and `FLASH 8` work in 64 columns (fixed after the D2 review; owner's choice 2026-12-03).** Command 10 reads
  two more bits of parameter 28: bit 4 keeps BRIGHT, bit 5 keeps FLASH. A kept flag comes from the target cell's record,
  not from bit 2 or 3. The ROM sets them from stock's `MASK_T` bits 6 and 7, which stock sets for 8 (V, from the
  disassembly and `tests/scld2-text64.mjs`; chip test in `tests/scld2-modes.mjs`). Bits 4 and 5 were free: nothing reads
  parameter 28 above bit 3 (V). Clears, lines and points ignore them.
  **FPGA:** a 2-bit mux on the flag source (the record's two flag bits or parameter 28's). No new memory. Timing not
  measured; not designed. Not tried on a Pi 400.

**Built differently, or settled, in step D3 (2026-12-03; V = checked by `tests/scld2-draw64.mjs`):**
- **`$5D` (built in D1) is the high bits of BASIC's `COORDS`:** bit 0 = bit 8 of x, bit 1 = bit 8 of y, in the ROM's set. The low
  bytes stay in stock's `COORDS`. `CLS` (and `*mode`) clear them. A program that `POKE`s `COORDS` leaves them as they were (limit).
- **Command 7 grew a "stock's rule" (parameter 14 bit 0) and an area (parameters 12-13).** Without them it is as in D1 (V:
  `tests/scld2-modes.mjs`). The area: lines (command 7) are clipped to that many lines from the top (BASIC's 176 or 368; 0
  = the window's), so the lower screen (the bottom 16 lines) is never drawn on by them. **Command 8 reads no area** (corrected 2026-12-23: this said points obey it too; the chip never did). With the rule on, the line stops at the first
  point outside (x outside, or line outside the area) as stock `DRAWLN` stops, and the answers (read from `$56`/`$57`, index 0
  after the command) say: byte 0 = 1 if it stopped early; bytes 1-2 x and 3-4 y (16 bits, from the top, signed) of where stock
  leaves `COORDS`: when x is outside, the point before it (nothing past the edge is stored); when the line is outside, that
  point itself. Without the rule the answers are not changed. Parameter 14 bit 0 is free in command 7 (command 5's "copy from" is another command).
  **FPGA:** the line state machine already clips each point; it stops on the clip test and holds a flag and two 16-bit
  positions to read: 5 bytes of answer registers, one 16-bit compare for the area. Not designed or measured. Not tried on a Pi 400.
- **Points and lines now keep the cell's own flag for `BRIGHT 8` and `FLASH 8`** (parameter 28 bits 4, 5), as a letter does (V).
- **What BASIC does with them (`rom-video/graphics.asm`):** in the 64-column images `PLOT` is command 8, `DRAW` command 7 with
  the rule, `POINT` question `$80`, `ATTR` and `SCREEN$` question `$81` (y turned round: picture line = 175 or 367 - y).
  Numbers are 9 bits: x 0-511, y 0-175 (modes 3, 4) or 0-367 (5, 6); anything else is report B. A `DRAW` that leaves the
  picture draws the part inside and leaves `COORDS` as stock does, then reports B: left and right, the last point drawn;
  top and bottom, the first point outside, with y = 176 (modes 3, 4) or 368 (5, 6) above and 511 below, wrapping at 512 as
  stock's 8 bits wrap at 256 (V: tests at all four edges against stock in mode 0). `PLOT`'s and `POINT`'s sign is not looked at, as stock.
  `ATTR` and `SCREEN$` take cells 0-63 and 0-23 or 0-47, else report B. `ATTR` gives stock's byte from the low 3 bits
  of ink and paper (colours above 7 are lost). `SCREEN$` matches the cell's pixels (a pixel is set where it is not the cell's paper) against the character set.
- **Machine code through the ROM's `PLOTBC`/`DRAWLN` entries stays 8-bit** and uses the high bits as `$5D` has them.
- **FPGA note for the graphics (not designed or measured; not tried on a Pi 400):** the chip needs the two small
  additions above (a stop flag and two position registers for the line engine, an area register); the ROM side is 13 patch sites in
  the video ROM (3-byte calls, in a 32x24 image they are stock's own call) and one more bank routine (about 810 bytes of each 64-column 8K screen bank; 9 bytes in the 32x24 one).

**Built differently, or settled, in step D4 (2026-12-03; V = checked by `tests/windows.mjs`, `tests/windows-picture.mjs`, `tests/scld2-tape.mjs`):**
- **No new chip register or command.** BASIC's text and drawing in modes 3-6 already kept out of open windows (V): the chip's
  clipped window 0 draws nothing in the cells of windows 2-7 (`covered[]`), for letters, boxes, copies, points and lines.
  The window records hold cells (8 bits), so a window is up to 64 x 48; the commands' boxes and copies use the 16-bit parameters of D1.
- **FPGA note, windows:** the clip map (3,072 bits) and eight 16-byte records are in the chip already; nothing more. The window
  letter driver is Z80 code (one run of `OUT`s: select the ROM's set, the window, read the waiting byte, 8 pattern bytes, command 3,
  the space flag, put the chip back: about 30 port writes). A message port (`$6F`, owner's yes needed) would make it one block. Not designed or measured.
- **FPGA note, pictures on tape:** nothing in the chip but `$48` (video window base, 0-58): a picture of more than 6 banks is read
  or written 6 banks at a time, stepping `$48` by 6 and putting it back. The tape format: header (type 4, name, byte 11-12 = block
  size 8192 in modes 3-6, mode, block count 6/12/12/24), a block with the mode and palette (769 bytes), then 1 (modes 3, 4) or 2
  (modes 5, 6) blocks of 4,608 bytes of cell records (read through `$5B`/`$5C`), then 8K picture blocks. The tape machinery is
  the Extension ROM's, as on a real 2068; mode 6 is 1,189 s of tape. Memory: one 8K buffer (system RAM). Not designed or measured. Not tried on a Pi 400.

**Built differently, or settled, in step F (2026-12-04; V = checked by `tests/scld2-pictures.mjs`, `scld2-offset.mjs`, `scld2-sprites.mjs`, `motion-words.mjs`):**
- **Registers as the list, with these settled.** `$46` shown (a write waits for the engine, as `$47` does, so a picture still being drawn is never shown; latched at line 39 of the frame, `TICKS_PER_LINE` 1,792 simulator ticks a line; reads what was asked), `$47` drawn (acts at once after drawing the marked cells into the old picture, and the held ones), `$65` the frame counter (by the chip's `tick()` hook, so it runs with the watch off and with interrupts off), `$66`/`$67` the line (reading `$66` holds `$67`), `$68-$6B` the view offset (each value commits on its high byte; all go live at the latch; x taken modulo the width, y modulo 176 or 368 and the chip's y is the line of the top, so BASIC writes -y), `$60-$64` sprites. `$82` answers 2 pictures. A mode write sets shown and drawn to 0, offsets to 0, clears both pictures' cell records, hides the sprites and clears their records (shapes, `$62` and `$63` stay).
- **Latch.** Picture and offset and `$62`, `$63`, `$64` bits 0 and 3 latch at line 39; the sprite records go live then only if `$64` bit 1 (go) is set, and the copy clears it. A write after line 39 waits for the next frame; one before it counts in that frame. The chip's frame end (`tick`) applies what is waiting, then runs the touch pass, then starts the next frame. **`$64` bit 2, "with flip" (2026-12-05):** while it is set the latch applies the offset, `$62`, `$63`, `$64` bits 0 and 3 and the records (go) only in a frame where a new `$46` is also applied; otherwise they keep waiting. `*flip` sets it (before it writes `$46`); `*draw`, `*show`, `*mode` (the `$41` write, and reset) and every report in modes 1-6 (including "0 OK") clear it; `*sprite` and `*hide` keep it as it was. `$64` reads it back. So after a `*flip`, `*camera`, `*sprite` and `*hide` show in the same frame as the next `*flip`'s picture (`tests/motion-flip.mjs`, `scld2-sprites.mjs`). FPGA: one register bit gating the existing latch enables; no new memory traffic. Invented.
- **Sprite records** (8 bytes: x lo, hi; the line of the top lo, hi; shape; flags bit 0 visible, 1 mirrored, 2 upside down; 2 spare), written through `$60` (select, resets the byte pointer) and `$61` (steps; reads give the shadow, and after 8 bytes it goes on to the next sprite). Not read back from the live records. Either an interrupt handler or the main program writes records, not both.
- **Shapes** are 16 x 16 bytes in video banks 48-55 (256 each); colour numbers of the picture; `$62` colour is see-through; 16-colour pictures give numbers 0-15 and sprites still use all 256 palette entries. Command 11 (parameter 0-3 x, y of the top left in the picture, parameter 8 the shape) fills one from the drawn picture. Charged 256 pixels of engine time.
- **Touches:** `$83` (a question: 16 bytes, 8 for "touched a sprite", 8 for "touched the picture", one bit a sprite; cleared when asked); the pass runs once a frame from the live records and the shown picture with its offset: a drawn non-see-through sprite pixel over another touches both; a shown sprite pixel (not one hidden under a lower-numbered sprite) over a picture pixel not `$63` touches the picture (in 16-colour modes only the low 4 bits of `$63` are compared). Sprites left out by the 16-a-line limit, off screen or in the lower screen touch nothing. `$84` (question, parameters 0 and 1 the sprites): answer byte 0 overlap of the shapes' pixels, byte 1 bit 0 and 1 the two are shown; from the shadow records; charged 256 pixels.
- **Command 6** is a copy that skips source pixels equal to parameter 12 (cell records are not copied); a "copy from" picture q is parameter 14 bit 7 with q in bit 0 for commands 5 and 6 (the ROM's scroll shares command 5, so a program must put parameter 14 back to 0).
- **The video ROM report path** (`$0EC8`, `rom-video/tell.asm` `report_fix`): in modes 1-6 `$47` := `$46`; if ERR_NR is not `$FF`, `$64` := 0; after "0 OK" `$64` := `$64` and 3 (with flip, bit 2, goes, and bit 3, so no sprite covers the report; bits 0-1 stay). Mode 0 is stock's.
- **FPGA note, step F:** see `COMMANDS.md`, "Motion". In short: two bank bits and a +24 add, a line-39 latch, two offset counters with wrap and a band comparator, 2K of sprite record RAM, a 16-sprite scanner and a line buffer with a 6-bit sprite number a pixel, two 64-bit touch registers, a second 9,216-byte record RAM. Not designed or measured. Not tried on a Pi 400.
