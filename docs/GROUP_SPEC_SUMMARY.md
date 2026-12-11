# A TS2068 "dream machine": spec summary from the Hardware Lab

Draft for the group (2026-12-04); superseded by `TS2068 dream machine spec summary.md`, which is kept up to date (its numbers differ: the memory table and LUT estimate were corrected). The design lives in a browser simulator, the TS2068 Hardware Lab. Every part has to be
buildable in an FPGA, and each part has a note on how. **Built** means built and tested in the simulator. **Planned** means
specified but not built. **Not designed** means nobody has worked it out yet. No FPGA design exists yet, and nothing has run
on real hardware or on a Pi 400.

## 1. The idea
- **At power-on it is a stock TS2068.** Mode 0 runs the stock HOME and EXROM unchanged. The simulator's test suite checks
  that 1,140 ROM cases and 26 commercial programs behave exactly as on a stock machine.
- **New features are reached from BASIC.** Some are new `*` words (`*mode 6`, `*box`, `*sprite`). Others come through stock
  words that the 2068 leaves unused (`CAT`, `ERASE`, `MOVE`, `FORMAT`, `OPEN #`). New screen modes change how stock BASIC
  words draw.
- **No stock ROM byte is changed.** New code runs through "doors": the hardware notices fetches or reads at given stock
  addresses and switches to banks of new ROM code.

## 2. The parts
| Part | What it gives | State |
|---|---|---|
| Processor | Z80, speed 1x to 8x set by software; stock timing loops kept at 1x | speed control built |
| Added memory | up to 1,792K of program RAM in 8K banks | built |
| Command ROM | four 8K banks of new BASIC words, reached through the doors | built |
| Video chip (SCLD 2) | modes 1-6, palette, drawing engine, windows, letters | modes 1-6 built |
| Motion | two pictures, a moving view, 64 sprites | planned (next step) |
| Storage | files on an SD card (`c:`), a RAM disk (`m:`), tape (`t:`) | `c:` built, `m:` being built |
| Sound | a second AY chip, each register its own port | planned |
| Keyboard, joystick | PC-style keyboard; joystick as stock | partly built |
| Pins | pins, clock and temperature readable from BASIC; later I2C, SPI, serial | simulated |
| Network | fetch a file from the web into storage | planned |

## 3. Video (SCLD 2)
| Mode | Size | Colours | Text | Picture |
|---|---|---|---|---|
| 0 | stock 2068 screen | stock | 32 x 24 | stock |
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 | 24K / 48K |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 | 48K / 96K |
| 5 / 6 | 512 x 384 | 16 / 256 | 64 x 48 | 96K / 192K |
- **Colours.** A 256-entry palette. Each text cell keeps its own ink and paper (0-255) and flags.
- **Drawing engine.** Filled boxes, block copies with overlap and see-through, letters, up to eight windows used as
  streams (`PRINT #n`), scrolling.
- **Built-in BASIC.** Stock `PRINT`, `PLOT`, `DRAW` and `CIRCLE` work in every mode. A new video ROM, a copy of stock with its
  screen code moved into a bank, tells the chip what to draw.
- **The processor's view.** It reaches video memory through a 48K window. Register ports cover everything else.
- **Video memory: 512K.** Picture 0 192K, picture 1 192K, 256 sprite shapes of 16 x 16 (64K), 64K kept for fonts. Two sets
  of cell colours add about 18K.
- **Motion (planned).**
  - Two pictures: one shown, one drawn, flipped between frames.
  - A view that moves both ways and wraps round, with a fixed lower band.
  - 64 sprites of 16 x 16 in 256 colours with one see-through colour, 16 to a line, mirror and flip.
  - Pixel-exact touch flags, computed each frame.
  - BASIC words: `*flip`, `*camera`, `*sprite`, `*hide`, `*shape`, `*touch`, `*hit`.
- **Output (not designed).** One 2068 line becomes two output lines: 896 x 524 at 28.224 MHz, 60.11 Hz. That keeps the stock
  frame timing exactly, so stock programs and interrupts behave as on a real machine. **Open risk:** some monitors may refuse
  60.11 Hz. The fallback is a frame buffer at 59.94 or 60 Hz that repeats a frame now and then.

## 4. Memory and bandwidth
- **RAM needed:** 1,792K for programs, 512K video and 128K system RAM for drivers, 2,432K in all. That fits one 4 MB chip,
  16 bits wide.
- **Bandwidth at its worst (estimates):** 51 MB/s at 1x, 55 at 2x, 62 at 4x and 76 at 8x.

  | What | MB/s |
  |---|---|
  | Mode 6 display | 11.8 |
  | Sprites at 16 a line | 8.1 |
  | A copy by the drawing engine | 28 |
  | The processor | up to 28 |
- **Verdict of our feasibility review:**
  - A 16-bit 10 ns SRAM (about 200 MB/s of cycles) meets every rate with the processor never waiting.
  - An 8-bit SRAM does not meet the rates.
  - With SDRAM or DDR, the processor cannot stay free of waits at 4x and 8x. At 1x there is plenty of margin, so stock
    timing can be kept. Waits at the high speeds would be a spec decision. The Spectrum Next adds a wait at 28 MHz.
  - **On-chip memory is not enough** on any realistic board without outside RAM: about 175K is needed even without video
    memory.
- **A 16-bit bus** would also suit a 68000 core (the QL), though that is outside the lab's scope.

## 5. Storage
- **Names.** `c:` the card (FAT, 8.3 names), `m:` a RAM disk, `t:` tape. A name with no prefix means tape, as stock.
- **Files are .TAP files.** A program saved to `c:` is a tape image, so emulators read it, and a .TAP from the web
  loads directly.
- **What works from BASIC.** Stock `SAVE`, `LOAD`, `VERIFY` and `MERGE` on `c:` names; `CAT`, `ERASE`, `MOVE`;
  `OPEN #n,"c:log"` with `PRINT #`, `INPUT #` and `CLOSE #`; `FORMAT "m:";n` sizes the RAM disk.
- **Hardware interface.** Sixteen registers at `$C0-$CF`: four file handles, each with two 256-byte buffers, 32-bit sizes,
  a BUSY bit, error codes, and a "come back later" answer. The helper behind them can be slow: **an RP2350 (as the TS-Pico
  uses) or an ESP32 on SPI suits it.** The RAM disk lives in the helper's memory. A RAM disk above about 256K needs PSRAM on
  the helper (an estimate).
- **Speed in the simulator** (the helper's speed is invented).

  | Operation | Frames (1/60 s) |
  |---|---|
  | `SAVE` 48K | 28 |
  | `LOAD` 35K | 24 |
  | `PRINT #` of 2,000 characters | 112 |

## 6. Where the parts could go (estimates, for discussion)
- **What decides the split:** the video chip needs the fast RAM beside it. It reads and writes video memory at 50-76
  MB/s, and the Z80 reads its registers and its memory window inside its own bus cycles (up to about 28 MB/s at 8x).
- **What that suggests:**
  - **The FPGA:** the Z80 core, the stock SCLD, the video chip, the doors, two AYs, and one 16-bit RAM for everything.
  - **HDMI:** from the FPGA directly, or from an RP2350 that is sent finished lines. Mode 6 is about 12 MB/s of finished
    pixels.
  - **One RP2350:** FPGA configuration, storage (SD card, RAM disk), USB keyboard, and the network module if any.
- **A second FPGA for video** works only with a parallel bus between the two FPGAs, which costs pins. SPI is too slow for
  the Z80's register reads and memory window. It may also need a second RAM chip.
- **An RP2350 as the whole video chip** would hold 512K of video memory in a chip with 520K in all, beside its own code.
  PSRAM is likely too slow for 50-76 MB/s. It could do a reduced spec, such as modes 1-2 only, which need 24-48K a picture.
- **A closed box with SPI/I2S headers** fits: nothing in the design needs an outside bus, and the pins part maps onto the
  headers. Still open: whether cartridges (the DOCK slot) are wanted.

## 7. The RP2350 video projects in the thread (facts as stated on their pages)
- **tvtop-kiosk-firmware.**
  - DVI through HSTX, up to 720p60 and 1080p30. 640 x 480 at 25.2 MHz is also listed.
  - Needs a 372 MHz overclock for the big modes.
  - Keeps no frame in memory: each line is built from cached shapes, six lines ahead. The chip has 520K.
  - Says of an odd timing: "most monitors lock to it, some refuse".
- **Pico_Arcade_HSTX.**
  - 640 x 480 at exactly 60.000 Hz from a 320 x 240, 256-colour, double-buffered frame buffer (75K each), scaled 2x in
    software on one core.
  - HDMI audio, at the stock 126 MHz clock with no overclock.
- **Pico2DVI.**
  - Needs an overclock and a Peltier cooler.
  - Its video memory is outside the chip (32 MB over bit-banged SPI).
  - The signal degrades until monitors cannot receive it.
- **What this says for our design (estimate).**
  - An RP2350 can produce our output timing as an HDMI encoder: 28.224 MHz is close to the 25.2 MHz that runs without an
    overclock, and odd refresh rates such as 60.12 Hz are shown working.
  - The examples that hold a frame do so for 320 x 240 at one byte a pixel. Our 512 x 384 pictures, a second picture,
    sprites and the drawing engine are well beyond that.

## 8. Open questions
1. HDMI from the FPGA or an RP2350, and whether monitors accept 60.11 Hz. Trying the 896 x 524 timing on a few monitors would settle it.
2. SRAM, with no waits at any speed, or SDRAM, with waits at 4x and 8x.
3. Which FPGA and board holds the Z80, both video chips and the memory controller. Our review named the GW5AT-60 and the
   Cyclone V 5CSEBA6 as big enough, and the GW2AR-18 as too small.
4. One file convention shared with the TS-Pico's mass storage.
5. Closed box or cartridge slots.
