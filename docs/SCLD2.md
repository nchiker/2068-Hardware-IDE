# SCLD 2 and added memory (first step, built 2026-11-29)

**INVENTED hardware.** Nothing here can be checked against a real machine. It is for finding out what a successor
video chip should be. Registers go through `$27`/`$2F` (`HARDWARE_CONTROL.md`; the ports are still provisional).

## Added memory
48K + 0, 128K, 512K or 1,792K, in 8K banks. Registers `$10-$17` choose what each slot shows (`$FF` = stock),
`$18` banks fitted, `$19` write protect, `$1A` version. Never delayed by the video chip ("Successor" timing).
The part is also fitted, with 0 banks, when only the SCLD 2 is: its slots are how video RAM is reached.

## Video registers (part bit 1 of `$04`)
| Register | Meaning |
|---|---|
| `$40` | version, `1` |
| `$41` | mode: 0 stock picture (reset), 1 = 256x192 in 16 colours, 2 = 256x192 in 256 colours. Others read back as 0 |
| `$42` | palette entry to change |
| `$43` | that entry's red, then green, then blue, 8 bits each; then the next entry. Reads step the same way |
| `$44` | video RAM banks, `6` |

- 48K of its own video RAM, banks `$E0-$E5`, seen through any memory slot. Cleared at power-on, kept by Reset.
- Lines follow one another from the top (no 2068 interleave). Mode 2: a byte a pixel, 256 bytes a line.
  Mode 1: two pixels a byte, left in the high half, 128 bytes a line (uses `$E0-$E2`).
- Mode 1 uses palette entries 0-15. At reset those are the stock colours; entry n from 16 up is n as RRRGGGBB.
  **So the reset palette has only 249 different colours** (seven stock ones come up again; stock white is also the
  grey of the border). The demo and test picture load 256 different ones (all as RRRGGGBB). Open: whether reset
  should give 256 different colours instead.
- Border, frame timing and interrupt are the stock chip's. The stock display RAM and modes are untouched.
- Choices made for this first step, **open to change**: 24-bit palette; video RAM separate from added memory;
  one picture (no second page, no scrolling).

## In the lab
- **Memory** and **Video** menus. **Memory** tab: each bank, and which are in a slot, hold data or are in the picture.
- **Video** tab: resolution and colours with their cost, test picture, palette (click a colour to change it;
  changes are not saved, and Reset undoes them).
- Resolutions above 256x192 only show their cost: **not built**.

## What shapes cost (calculated)
Copy time is one `LDIR` of the whole picture at 21 T a byte: no interrupts, video delays or bank switching.

| Shape | Video RAM | 1x | 8x |
|---|---|---|---|
| 256x192, 16 / 256 | 24K / 48K | 0.15 / 0.29 s | 0.02 / 0.04 s |
| 512x192, 16 / 256 | 48K / 96K | 0.29 / 0.59 s | 0.04 / 0.07 s |
| 512x384, 256 | 192K | 1.17 s | 0.15 s |
| 640x480, 256 | 300K | 1.83 s | 0.23 s |

So an SCLD 2 probably needs its own fill and copy hardware (not designed). 300K also does not fit in the bank
numbers kept for video (`$E0-$FE` is at most 248K, and was to be shared).

## Demos and speed tests
| | Demo (button in the lab) | Speed test (Compare tab) |
|---|---|---|
| Memory | `tests/memory-banks.tap` (the lab's Added memory demo is BASIC, `demos/memory.bas`): marks every bank and reads all back | Bank switching |
| SCLD 2 from BASIC | `demos/video.bas` (Demos tab: **Video from BASIC**: rings, a town at dusk by palette alone, a 64-column page with windows) | the 10 fills of 48K, 3.1 s at 1x, are in the speed tests |
| SCLD 2 | `demos/scld2-colours.tap`: 256 different colours in four blocks, SPACE, 16 colours, SPACE, stock | SCLD 2 screen fill: 0.293 s at 1x, 0.037 s at 8x in the simulator |

Both use slot 5 (`$A000`). That it is safe under Leap is reported, **not verified**.

The BASIC commands that use added memory and this video part are in `COMMANDS.md`.

## How it could be built
**FPGA** is the natural route for both: video needs 48K of dual-port RAM (or time-shared RAM), a counter, a
256 x 24-bit palette and a video DAC or HDMI; added memory needs a bank register file and an SRAM chip. On a real
2068 an add-on would need a board on the expansion connector, and its own video output; whether the stock picture
and a second one can share a display is **not** worked out. On a Pi it is simply the simulator.

**Built (Tang Nano 20K, 2026-12-22):** the SCLD 2's modes 1-4, palette, drawing engine and video memory, with the machine. Video memory is 512K of the board's SDRAM (not dual-port RAM), shared with the processor, the DMA, the refresh and the tape; the palette, line store, records and engine program are block RAM; the picture goes out over HDMI. Figures, differences and what is not built: `fpga/figures/scld2-connected.md`.

### Sprites: how they are built in the FPGA source (step R2, 2026-12-24)
Merged; the sprite demo passed on the Tang Nano (modes 1-4, 2026-12-24). Not tried on a Pi 400. Figures: `fpga/figures/scld2-connected.md`; decision F-215.
- **In the FPGA** (`fpga/rtl/scld2/scld2_spr.v`): two copies of the 64 records (written and shown) and a line buffer of 1,024 x 15 in three block RAMs; for each line a scanner reads the 64 records and keeps the first 16 that
  cross it, a fetcher reads each one's row of 16 shape bytes (one 4-word burst), a composer puts it into the line buffer, lowest number on top; the display reads the buffer a line later and clears it. Touches are
  noted as dots are composed and shown; `$83` copies them into the answer bytes while the write of `$52` waits.
- **Outside:** the video memory in the board's SDRAM. No multiplier, no new part.
- **Memory and timing:** up to 16 bursts a line beside the display's, the CPU's and the engine's; on the bench, no late line and no unfinished sprite line with 16 on every line of four bands in mode 4, at 1x and 4x. A line that
  is not finished in time is dropped and counted. Release build: 707 logic cells and 3 block RAM more, setup slack 0.785 ns.
- **Since then:** modes 5 and 6 are built (step R3b, 2026-12-26; sprites in them not tried on the board). Question `$84` (overlap) is built (2026-12-27, F-230), modes 1-6: bench and release build only, not on the board. The CPU is held until it is answered, at most about 12 ms (computed).
- **Demo and speed test:** `demos/scld2-sprites.tap` (SPACE steps through five captioned screens, then frames for 100 rounds of 64 records: 100 in the lab).

## Goal: a ROM that uses them (owner, 2026-11-29)
"Ideally ... modify the stock ROM to use the extra memory and access the video modes." **Not started.** What earlier
designs did, and the choices, are in `ROM_EXPANSION.md`.
- **Room:** the 16K HOME ROM has no run of 64 or more `$00`/`$FF` bytes, so there is probably little free space.
  The 8K EXROM has about 2.2K in such runs (largest 1K at `$1800`); **not shown to be unused**.
- **Likely shape (suggestion):** a few small hooks in a copy of the ROM, with the new code in a bank of its own
  (bank numbers `$E6-$FE` are free or kept; a ROM bank is not designed).
- **First to find out:** where BASIC can be extended; how `PLOT`, `PRINT` and friends could draw in the new
  modes; what BASIC could use extra memory for (data, program storage, a RAM disk); which slot a ROM routine can
  switch safely, including its interrupt.
- **Rights:** the stock ROM is not ours (`roms/README.md`). Keep changes as our own source and a patch applied to
  a ROM, and settle this before publishing. Leap V2 is the owner's, MIT, with source: an easier second target.

## Step A: following the stock screen (built 2026-11-30)
The whole plan is `SCLD2_PLAN.md`; the registers are `SCLD2_REGISTERS.md`. With watch on (`$45` bit 0), writes to the
stock screen are drawn into the new picture. Used by `*MODE`. Demo: Demos tab → Video from BASIC (`demos/video.bas`).
Speed test: Compare tab, "SCLD 2 following the stock screen". Tests: `node tests/scld2-watch.mjs`. The Video tab
shows what the chip was last told. Not tried on a Pi 400.

### How it could be built in an FPGA (not designed or measured)
- **In the FPGA:** video logic that sees the processor's writes to 16384-23295; for a bitmap byte it reads that
  cell's colour byte and writes 8 pixels; for a colour byte it reads the cell's 8 bitmap bytes and writes 64 pixels
  (256 with a view doubled both ways). When `FLASH` changes phase it redraws the flashing cells, up to 768. A change
  of the view redraws all of it. A place for writes that arrive while it is busy (a queue, or a mark on each cell).
- **Outside:** the picture RAM (48K here) if the FPGA cannot hold it.
- **Memory and timing:** stock RAM must be readable by this logic without delaying the processor. In the simulator
  all of this takes no time, which hardware cannot do. By arithmetic, one colour byte at 1x arrives at most every
  few microseconds (a Z80 write loop), which needs some tens of millions of pixel writes a second at worst; faster
  CPU speeds need more. **The real limit, the queue's size and what the picture shows when it falls behind are
  unknown.**
