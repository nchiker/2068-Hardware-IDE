# Study: SCLD 2 help for a ray engine, and a hardware `FILL`

**Written 2026-12-17, on the owner's request, from `NOTE_FROM_LEAPNEXT_RAY_AND_FILL.md`. A study only: no code, test or
plan change. Nothing here is designed in logic, synthesised, built in the simulator, or tried on a Pi 400 or an FPGA.
The owner decides whether any of it becomes a step; the note's own advice (wait until after a test run of the first
FPGA build) still stands.**

Marks, as in `FPGA_ARCHITECTURE.md`: **V** read in our docs or code, **C** computed here from V figures, **I** invented
or from memory. Every LUT figure is I and, like the study's own, could be wrong by half either way.

## 1. The budget

| Resource | Figure | Mark | Source |
|---|---|---|---|
| Whole machine as studied | 9,000 to 14,000 LUTs (middle about 11,500) | I | `FPGA_ARCHITECTURE.md` 4.1 |
| Tang Nano 20K (GW2AR-18), first prototype | 20,736 LUTs, 828 kbit block RAM in 46 blocks | V | `FPGA_BOARD_CHECK.md` |
| A full Gowin chip routing comfortably | about 80 to 85% full: 16,600 to 17,600 LUTs | I | judgement, not tried |
| Room left after the machine | about 2,600 to 8,600 LUTs | C | the two rows above |
| HDMI sound (a rival for that room) | 1,000 to 1,500 LUTs | I | `FPGA_ARCHITECTURE.md` 3.7 |
| Block RAM wanted by the machine | 388 kbit, about 28 blocks | C | `FPGA_ARCHITECTURE.md` 2.2 |
| Block RAM left | about 440 kbit, about 18 blocks | C | |
| Engine RAM time | 14 million slots a second, about 232,900 a frame | V, C | `SCLD2_REGISTERS.md`, owner 8.1 A |
| Speeds with no waits on the Tang's SDRAM | 1x and 2x only | I | `FPGA_ARCHITECTURE.md` 0, 4.3 |
| Hard multipliers in the GW2AR-18 | present: 48 of 18 x 18 | **documented** (datasheet); the tool report agrees | Gowin DS226-2.7E (2026-07-31) Table 1-1; Gowin's place-and-route report counts 24 DSP macros (F1, `fpga/figures/nextnano.md`) |

**RAM time is the real limit, not logic.** Block RAM is plentiful; LUTs are tight only at the high estimate.

## 2. A cheap check first: 4x already does much of it (C)

A frame is 58,688 T at 1x, so 234,752 T at 4x and 469,504 T at 8x. Leap Arcade's 4-pixel render (129k to 154k T) fits a
4x frame with 80k T or more to spare; the 2-pixel render (221k to 267k T) fits at 8x only. The Pi held 4x at about
100% and 8x at 57.6% (V, the note). So:

- At 4x and up, software alone gives a 128x96 ray picture every frame or two (C), before game logic and billboards.
- Hardware help matters most at **1x and 2x**, which are the only speeds the SDRAM prototype runs without waits, and for
  a full 256x192 picture. The prototype and the help suit each other.

**Do this first, with no new hardware:** run Leap Arcade's ray render at 4x in the simulator (the note's suggestion).

## 3. Item by item

### 3.0 Hardware `FILL` (flood fill): worth doing

- **What:** a command with a seed point, a fill colour, and a rule (fill up to a boundary colour, or replace one
  colour), aware of the mode.
- **How (I):** a scanline fill. The list of runs still to fill (left x, right x, y, direction: 32 bits) is a stack in
  block RAM: 1,024 entries, 32 kbit, 2 blocks. **No work area in video memory**, so banks 56-63 stay free and LeapNext
  can drop its four scratch banks and the 384-byte touched-cell table.
- **Bounded:** when the stack is full, the engine falls back to scanning the screen again, filling next to filled
  pixels, until a pass changes nothing. That needs no memory and cannot run away, but a spiral shape can need many
  passes (each about 1.8 ms in mode 2, C), so a worst case can take seconds. `BREAK` stops it: the engine already has a
  stop (`SCLD2_REGISTERS.md`, "Nothing is lost while busy").
- **Modes:** mode 2 (one byte a pixel) is the simple case. 16-colour modes test half bytes; modes 0-1 test ink against
  paper bits. Which modes LeapNext's `FILL` needs: ask LeapNext.
- **Time (C):** a whole 256x192 picture in mode 2 reads each pixel about 3 times. As words: 73,728 read slots plus
  24,576 write slots, about 7.0 ms. As bytes: about 12.3 ms.
- **Logic:** 600 to 1,000 LUTs (I). **Block RAM:** 2 blocks.
- **Unknown:** the exact rule at the screen's edge and at window edges; whether a fill obeys the view offset.

### 3.1 Scaled column, with a command queue: the best value

- **What:** one engine command, "scaled column": source column address, source step per screen row (fixed point),
  screen x, top, height, column width (1, 2 or 4 pixels), and a shade index or a see-through colour. It draws walls, and
  (3.3) billboards and zooms. It is a general scaler, useful past ray engines (big text, zooms, scaled sprites in any
  game), which suits the lab better than a block built only for raycasting.
- **Command queue (I):** buffer the **register writes themselves** (register, value: 16 bits), 256 entries, 4 kbit, one
  block. The CPU posts a column per ray and goes on casting; the engine pops writes as it goes. A question (`$80-$84`)
  or a read of answers waits until the queue is empty. "Busy" in `$52` means "queue not empty or engine working"; a new
  bit says "queue full". The queue also helps `FILL`, long box fills and any drawing the CPU should not wait for.
- **Time (C):** a full-height 256x192 wall picture is 64 columns 4 pixels wide x 192 rows x 2 words = 24,576 slots,
  about 1.8 ms or 6,200 T at 1x, against 60k to 72k T on the CPU today (at lower resolution). 2-pixel columns cost the
  same in slots. Texture reads: about 32 slots a column (a 64-texel column, read once into block RAM), about 2,000 a
  picture.
- **SDRAM catch (I):** a column write jumps 256 bytes a pixel, which SDRAM handles badly (a new row opened often). Gather
  about 8 columns in a block-RAM buffer (32 x 192 bytes, about 49 kbit, 3 blocks), then write them out a row at a time.
  The SRAM board (`FPGA_ARCHITECTURE.md` 4.3) does not need it. How often the Tang's SDRAM opens a new row for this:
  not worked out.
- **Textures:** banks 48-55 hold sprite shapes; a home for textures must be chosen (owner).
- **Logic:** 600 to 1,000 LUTs for the column, 150 to 250 for the queue, about 100 for the buffer's control (I).

### 3.2 Flip with a wait: mostly built already

- **Built (V):** `$46` takes effect at the next frame (latched at line 39) and a write waits for the engine, so a picture
  still being drawn is never shown; `$47` picks the picture drawn; `$65` counts frames.
- **Where the 39k T goes (I, as I read the note):** Leap Arcade's copy is of a "fine colour, two planes" back buffer, which
  looks like the stock chip's hi-colour screen, not SCLD 2 mode 2. Moving the renderer to mode 2 with `$46`/`$47`
  removes the copy with **no new hardware**. Check with LeapNext.
- **Small addition:** a "flip has happened" status bit, set at the latch, cleared by reading. About 10 LUTs (I).

### 3.3 Scaled sprites with a clip array: do it through 3.1

- A billboard is the scaled column of 3.1 with a see-through colour (box copy already has one, V).
- The per-column clip is a CPU test, not hardware: a column of a billboard is either wholly behind the nearer wall in
  that screen column or wholly in front (a classic raycaster's walls fill floor to ceiling around the horizon), so the
  CPU skips the hidden ones, as early raycasting games did with a depth per column (I).
- Scaling inside the sprite scanner would cost more: a large sprite overloads the scanner's work per line and its line
  buffers (`FPGA_ARCHITECTURE.md` 3.4).
- **Logic:** close to 0 on top of 3.1 (I).

### 3.4 Copper (a table per line): cheap and good

- **What:** a table of palette changes per picture line (palette index, colour). Floor and ceiling shading and fog for
  no CPU time.
- **Block RAM:** 192 lines x 4 changes x 32 bits = 24 kbit, 2 blocks (C). The palette already sits in block RAM; the
  changes go in during the gap between lines, beside the CPU's palette writes (I: a second port or a time share).
- **Registers:** in the free `$70-$7F` (V: named there as a candidate).
- **Line interrupt (later, optional):** a compare on the line counter, about 50 LUTs (I). Off unless a program asks:
  the stock ROM's interrupt handler counts frames, so a second interrupt a frame would break stock code.
- **Logic:** 200 to 400 LUTs (I).

### 3.5 Ray-step unit: leave for later

- **What:** given pose and ray angle, walk a 32x32 map and return distance, wall type and texture offset.
- **How (I):** put the map in block RAM (8 kbit, one block) so it costs no RAM time. A step-by-step DDA with two adders
  and a compare a step, plus a multiply or two for the set-up.
- **Exactness:** the Doom work is bit-exact against a JS model (V, the note). Hardware can match it if the model uses
  whole-number maths only; this must be shown first.
- **Logic:** 1,000 to 1,500 LUTs plus multipliers (I). The most game-specific item, and the one most likely to push the
  build past the comfortable limit (section 4).

### 3.6 Multiply and divide: cheap, low priority

- A 16x16 multiply on a hard multiplier: about 50 LUTs of glue (I, if the multipliers exist). A divide done a bit at a
  time: 200 to 300 LUTs and about 16 to 32 ticks (I).
- The Spectrum Next's extra Z80 instructions as a CPU option: not looked at here.

## 4. Does it fit? (C from I figures)

Items 3.0, 3.1, 3.2, 3.3, 3.4 and 3.6 add **about 1,800 to 3,200 LUTs** and **about 9 blocks** of block RAM (of about 18
free). Item 3.5 adds 1,000 to 1,500 LUTs and 1 block.

| Case | Machine | HDMI sound | Items 0-4, 6 | Sum | Share of 20,736 |
|---|---|---|---|---|---|
| Low | 9,000 | 1,000 | 1,800 | 11,800 | 57% |
| Middle | 11,500 | 1,250 | 2,500 | 15,250 | 74% |
| High | 14,000 | 1,500 | 3,200 | 18,700 | 90% |
| High, with 3.5 | 14,000 | 1,500 | 4,700 | 20,200 | 97% |

- **At the middle estimate it fits on the Tang Nano 20K.** At the high one it does not route comfortably, and 3.5 makes
  that worse.
- A Primer 25K, an ECP5-25 or an Artix-7 35T gives real room (`FPGA_ARCHITECTURE.md` 4.2).
- **RAM time:** at 1x the engine has its full rate. A full wall picture (about 26,600 slots with textures) plus a
  whole-screen clear (24,576) is about 22% of a frame's 232,900 engine slots (C). At 8x on the SRAM board the engine
  averages about 71% of its rate in the worst case (V, `FPGA_ARCHITECTURE.md` 2.5), still enough for one picture a frame.
- With guesses this rough, **synthesise the base machine first.** One real LUT count tells more than this table.

## 5. In the simulator and on a Pi 400

- Each command is charged in RAM slots at 14 million a second, as today's engine is (owner, 8.1 A); the queue is
  modelled as register writes waiting their turn. All of it is plain JS in the core, no DOM.
- Every item can run on a Pi 400 at the speeds the Pi already holds; it takes work off the emulated CPU, so it should
  help there. **Not tried on a Pi 400.**
- Each item, if built, needs the usual: an FPGA note, a demo that explains itself, a speed test, and facts marked in
  `ACCURACY.md`.

## 6. Suggested order (if the owner wants a step)

1. The 4x check in the simulator (no hardware).
2. Leap Arcade on mode 2 with `$46`/`$47`, plus the "flip has happened" bit.
3. The scaled column and the command queue (walls, then billboards).
4. Hardware `FILL`.
5. The copper.
6. The ray-step unit and the divide, only once a real LUT count shows the room.

## 7. Open questions for the owner

- Whether this becomes a step, and when (before or after the first FPGA build).
- Where textures live in video memory.
- Which modes `FILL` must support, and its rule at window edges and with the view offset.
- Whether HDMI sound or these items get the spare logic if the real count is high.
