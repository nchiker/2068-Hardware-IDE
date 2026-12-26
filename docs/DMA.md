# DMA, the block copier

**Invented hardware** (a TS2068 has none), built in the simulator as step M (`STEP_M_PLAN.md` is the plan and says why).
**Not tried on a Pi 400.** In the FPGA (`fpga/rtl/board/ts_dma.v`, `ts_dma_mv.v`) places 0, 1 and 2 and fill are built; place 2 is built and bench-tested, not yet on the board.

It copies by **place and address**, not by what the processor sees: the 2068's own RAM, added memory or video memory,
or it fills one of them with a value. Paging and write protection change nothing. **The processor stops while it
copies.** One "go" moves at most 4,096 bytes; a program loops on MORE. Interrupts are served between goes. Nothing
runs in the background. Fitted with the `*` commands (part bit 4 of register `$04`).

## Registers
Through the port pair `$27`/`$2F` (`HARDWARE_CONTROL.md`).

| Reg | Read | Write |
|---|---|---|
| `$F0` | version, 1 (0 = not fitted) | - |
| `$F1` | status: bit 0 MORE, bit 1 ERROR | 1 = GO, 0 = STOP; others ignored |
| `$F2` | index, 0-15 | set the index |
| `$F3` | the byte at the index, which then steps (15 goes to 0) | the same; bytes 12-15 ignore writes but still step |
| `$F4-$FF` | 0 (kept) | ignored |

The bytes behind `$F3`, numbers low byte first: 0 source place; 1-3 source address; 4 target place; 5-7 target
address; 8-10 length (0 = nothing to do); 11 must be 0; 12 error code; 13-15 bytes still to move.

| Place | What | Address |
|---|---|---|
| 0 | the 2068's own RAM (not what is paged over it) | `$4000-$FFFF` |
| 1 | added memory | 0 to size-1; bank n starts at n x 8192 |
| 2 | video memory (needs the SCLD 2) | 0 to 524,287; picture 1 starts at 196,608 |
| 3 | kept for devices | error 1 |
| 4 | fill, source only | the address's low byte is the value |

**Errors:** 1 the place or the pair is not possible (unknown or kept place, nothing fitted there, a start beyond what is
fitted, byte 11 not 0, fill as target); 2 the range runs past the end of its place, or starts below `$4000` in place 0.
A refused transfer moves nothing and takes no time.

## Rules
- GO with MORE clear checks bytes 0-11, then moves up to 4,096 bytes. GO with MORE set goes on. A transfer does not
  change bytes 0-11, so GO after the end repeats it.
- Writing any of bytes 0-11 abandons a transfer in progress. So do STOP, reset and `NEW`.
- **ERROR and byte 12 describe the last GO**; only GO, STOP, reset and `NEW` change them.
- A length of 0 is checked like any other. All zeroes (as after reset) is refused with error 2.
- A go may move fewer than 4,096 bytes. Programs loop on MORE and never count goes or time.
- Overlapping copies come out as if the source had been read first. Nothing wraps.
- Do not use the DMA from interrupt code; interrupt code that selects other registers puts `$27` back.
- Writes to `$4000-$7FFF` are seen as the processor's are (the beam, and the SCLD 2's watch, with `$45` bit 3).
- Before a go that touches video memory, what the watch has marked is drawn and the drawing engine is waited for.
- Writing picture memory does not change cell records.

## From BASIC
`*dma sbank,saddress,tbank,taddress,length` (`COMMANDS.md`): banks 255 (own memory, 16384-65535), 0-223 (added),
256-319 (video), 254 (fill). B for a number out of range or a range past the end; J for a start in memory that is not
fitted. `*put` and `*get` copy the screen by the part. `*store` and `*fetch` copy a BASIC string, array or row by it
(`COMMANDS.md`).

## Machine code
`demos/dma.inc` has `dmarun`: HL points at the 12 bytes; carry set if refused. It does not look at the keys: for more
than about 64K (16M would be 4,096 goes, about 2.4 s) read them between goes.

## Time (the simulator's invented model; no program may count on it)
- 4 ticks a byte (a tick is 1/28,224,000 s: 7.056 MB/s), copies and fills alike, at every CPU speed. The processor goes
  on at a video T-state edge. A full piece is 0.58 ms.
- No frame interrupt is lost by a go. A wait for the engine longer than a frame (a mode 6 copy plus a full watch
  redraw) loses one, as a processor write to an engine register does today; the DMA adds at most 0.58 ms to it.
- Approximations that only tearing can show (the bytes are never wrong): in a go that crosses the frame's end, bytes
  due after it are shown by the next frame from its first line, up to 9 lines early; a run into video memory catches
  the beam up every 64 bytes, not every byte.

## Speed (`node tests/dma-speed.mjs`; **the simulator only**)
Milliseconds of the machine's time for one copy, at 1x / 8x. The DMA's figures are the invented model above, not a
measurement of any hardware.

| Copy | By the processor or engine | By the DMA |
|---|---|---|
| 6,912 bytes to the screen | `LDIR` 56.0 / 7.2 | 1.1 / 1.0 |
| 49,152 bytes to a mode 2 picture | `LDIR` through the window 296.1 / 36.6 | 7.3 / 7.0 |
| A mode 6 picture to the other (196,608 bytes) | the engine's `*copy` 14.1 / 13.7 | 28.7 / 27.9 |

From BASIC in a `FOR` loop: `*get n` 9.7 / 2.2 ms, `*dma 0,0,255,16384,6912` 11.6 / 2.5 ms. Both copy by the DMA (1 ms);
the rest is BASIC reading the statement.

The engine stays the faster way to copy a rectangle of picture to picture. On the development computer (Node), simulating
192K video to video took under 1 ms; copies into `$4000-$7FFF` go byte by byte past the beam, and 16K took 0.27 ms in
mode 0 and 0.47 ms in mode 2 (the end review's probe). **Not tried on a Pi 400.**

## Demo
**Block copy** (`demos/dma.bas`, on the Demos tab): BASIC copies one character row with `PEEK` and `POKE`, `*dma` brings
a whole screen back at once, and a picture two screens tall rolls by, 45K copied with `*dma` and shown with `*flip` at
each step.

## Will it fit a Tang Nano 20K? (estimate; `STEP_M_PLAN.md` section 8)
Expected yes, **if the DMA moves words or bursts, not single bytes**: 400 to 800 LUTs and at most one block of RAM; on the
worst screen line about 790 of 1,792 ticks of SDRAM with bursts, and more than the whole line one byte at a time. The
SDRAM figures are from memory, no datasheet was opened, and nothing was synthesised, placed or tried.

## What a saved state would need
The 16 bytes, the index and ERROR. MORE is "bytes left is not 0". A go happens between two instructions, so a state is
never saved with half a go. (There is no snapshot facility yet.)

## How it could be built in an FPGA (not designed, synthesised or measured)
- **In the FPGA:** the register block; two 24-bit address counters, up or down; a 24-bit "left" counter and a 12-bit
  piece counter; the range and overlap compares; a place decoder (block RAM for `$4000-$7FFF`, outside RAM for the
  rest, so a place 0 copy across `$8000` changes memory part way); a 32-byte buffer with byte lanes.
- **Holding the processor:** by the same signal as the drawing engine's wait, so that the frame interrupt request's
  length counter stops during the hold as it does for WAIT. A plain clock-enable hold would let the request run out
  during a go, and the interrupt would be lost.
- **The engine:** before a go that touches video memory, the DMA asks it to draw the marked cells, then waits for its
  busy line.
- **Outside parts:** none new.
- **Memory:** during a go the DMA takes 448 16-bit slots a line in the processor's place (448 bytes read and written).
  That is more than the processor at 1x-4x (75-299) and less than at 8x (598), so the worst line in
  `FPGA_ARCHITECTURE.md` 2.5 is unchanged. At 1x the engine's share during a go falls to about 65% (computed). On 8-bit
  RAM with one slot a tick a go does not fit. On SDRAM it must move words or bursts, not single bytes
  (`STEP_M_PLAN.md` section 8: the Tang Nano 20K estimate).
- **Size:** 400 to 800 LUTs (estimate).
- **F9 (built on the Tang Nano 20K, 2026-12-20; simulator-equal, board-checked with Classic + `*` commands):** the movers are byte-serial and use the CPU's two SDRAM slots only while it is held; see `fpga/figures/f9-memory-dma.md` for what was built, the known differences (display bytes land 16 ticks after the simulator's) and what is not designed. Not tried on a Pi 400.
- **Unknown:** the memory controller and everything about timing on a real board.
