# TS2068 dream machine: spec summary

Draft from the TS2068 Hardware Lab. First written 2026-12-04; brought up to date and checked against the project's docs on 2026-12-11.

## The idea

The machine is a stock TS2068 at power-on, with new features reached from BASIC, and every part buildable in an FPGA. The design lives in a browser simulator, the TS2068 Hardware Lab. No complete FPGA design exists yet. The FPGA work (tools, measurements, a video test pattern and an SDRAM tester for the Tang Nano 20K, the Z80 core checks) is summarised in `docs/FPGA_OVERVIEW.md`; the video test pattern has run on the board and one monitor, and nothing else has. A Raspberry Pi 400 card image exists (releases 1 to 3, published 2026-12-10); the owner has booted it and updated it from the lab on a Pi 400. 4x runs smoothly there; 8x is a best effort (the stock ROM keeps real time, the heaviest demos fall behind, and the lab steps down by itself). Features added after about 2026-12-09 have not been tried on a Pi 400.

- **Stock at power-on.** Mode 0 runs the stock HOME and EXROM unchanged. The test suite checks 1,140 ROM cases and 26 commercial programs against a stock machine.
- **New features from BASIC.** Some are new `*` words (`*mode 6`, `*box`, `*sprite`). Others come through stock words the 2068 leaves unused: `CAT`, `ERASE`, `MOVE`, `FORMAT`, `OPEN #`. New screen modes change how stock BASIC words draw.
- **No stock ROM byte changes.** New code runs through "doors": the hardware notices a fetch or read at a given stock address and switches in a bank of new ROM code.

In this summary, **built** means built and tested in the simulator, **planned** means specified but not built, and **not designed** means nobody has worked it out yet.

## The parts

| Part | What it gives | State |
| --- | --- | --- |
| Processor | Z80 at 1x to 8x, set by software; stock timing loops kept at 1x | speed control built |
| Added memory | up to 1,792K of program RAM in 8K banks; `*store` and `*fetch` keep tables of strings and numbers in it | built |
| Command ROM | five 8K banks (40K) of new BASIC words and `@` functions, reached through the doors | built |
| Video chip (SCLD 2) | modes 1-6, palette, drawing engine, windows, letters | built |
| Motion | two pictures, a moving view, 64 sprites (`*sprites` moves a whole table), DMA copies | built (sprites 2026-12-04, DMA 2026-12-07, `*sprites` 2026-12-08) |
| Storage | SD card (`c:`), RAM disk (`m:`, up to 1 MB), tape (`t:`) | built (`m:` 2026-12-04) |
| Sound | a second AY chip, 16 registers at `$80-$8F`; `*sound chip,register,value` | built (2026-12-06); the Showcase and Christmas demos play six voices |
| Keyboard, joystick | PC-style keyboard with extra keys read by `@key(n)` and `*keys n` (registers `$20-$25`); joystick as stock | built (2026-12-08) |
| Pins | pins, clock and temperature readable from BASIC; later I2C, SPI, serial | simulated with a pretend Pi; real pins parked, not tried |
| Functions | `@name` words used inside expressions (`@frames`, `@key`, `@touch`) through a second door | built (step J) |
| Network | `n:` links two machines (a mailbox, registers `$D0-$DF`); `w:` reads the web; off until switched on outside BASIC | built in the simulator (2026-12-08); `n:` worked between a computer and a Pi 400 over Wi-Fi; `w:` tried only against a pretend web (no public address chosen) |

## Video (SCLD 2)

Six new modes reach 512 x 384 in 256 colours, held in 512K of video memory beside the stock screen.

| Mode | Size | Colours | Text | One picture |
| --- | --- | --- | --- | --- |
| 0 | stock 2068 screen | stock | 32 x 24 | stock |
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 | 24K / 48K |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 | 48K / 96K |
| 5 / 6 | 512 x 384 | 16 / 256 | 64 x 48 | 96K / 192K |

- **Colours.** A 256-entry palette of 24-bit colours: entries 0-15 start as the stock colours and 16 up as RRRGGGBB. Each text cell keeps its own ink, paper (0-255) and flags.
- **Drawing engine.** Filled boxes, block copies (overlap and see-through handled), letters, up to eight windows used as streams (`PRINT #n`), scrolling, panning, and saving or loading a whole screen (modes 3-6). Engine time is charged at an invented 14 million RAM slots a second: a mode 6 fill takes 7.0 ms and a mode 6 copy 14.0 ms.
- **BASIC draws in every mode.** Stock `PRINT`, `PLOT`, `DRAW` and `CIRCLE` work in all modes. A video ROM (stock with its screen code moved to a bank) tells the chip what to draw. Watch mode (register $45, bit 0) also redraws writes to the stock screen into the new picture. In mode 2, 60 DRAWs take 182 frames against 164 in mode 0.
- **Processor access.** A 48K window into video memory, plus register ports. Register $48 (0-58) picks the video bank seen at $E0, and $E1-$E5 show the next five. Registers are reached through ports $27 and $2F.
- **Video memory, 512K:** picture 0 (192K), picture 1 (192K), 256 sprite shapes of 16 x 16 (64K), 64K kept for fonts and replacement shapes (not built). Two sets of cell colours add about 18K.
- **Motion (built, step F, 2026-12-04; `*sprites` added 2026-12-08).** Two pictures (one shown, one drawn, flipped between frames). A view that moves both ways and wraps round. 64 sprites of 16 x 16, 256 colours plus see-through, 16 to a line, mirror and flip. Pixel-exact touch flags, cleared when read; the touch rule's lag of up to two frames is invented. The shown picture is latched at line 39. Also \*draw, \*show and \*copy. Words: `*flip`, `*camera`, `*sprite`, `*sprites`, `*hide`, `*shape`, `*touch`, `*hit`. The touch rule: only a sprite pixel that shows touches the picture.
- **DMA (built, step M, 2026-12-07).** Registers `$F0-$FF`; words `*dma`, `*put` and `*get`. The Flip book's `*get` runs at 55 pages a second in the simulator (it was 13), and the Block copy demo's copy takes 6 ms. On a Pi 400 the Flip book rose from 13 to 52 pages a second (2026-12-07 build, measured unattended; the owner's look and typed test were not done). During a go, DMA takes 448 16-bit RAM slots a line (computed).
- **Output (studied, not built).** Each 2068 line becomes two output lines: 896 x 524 ticks of a 28.224 MHz clock (640 x 480 active), 31,500 Hz lines, 60.1145 Hz frames. This keeps the stock frame timing exactly, so programs and interrupts behave as on a real machine. **Open risk:** some monitors may refuse 60.11 Hz; the fallbacks are declaring the mode as 720 x 480 (31.5 kHz and 60.11 Hz against 31.47 kHz and 59.94 Hz), or a frame buffer at 59.94 or 60 Hz that repeats a frame every 5.7 s and adds about 307K of RAM and 18 MB/s of traffic. Preferred output is DVI on the HDMI socket with a 141.12 MHz serialiser; a VGA resistor DAC is the alternative. None of this is checked against a datasheet.

## Video part: what it must do

For anyone building the video part alone (for example on an RP2350), this is what the rest of the machine expects of it. It does not say what a first version must have.

**Must have (full spec):**
- Modes 0-6 as in the table above, with the stock 2068 modes unchanged, and the 256-entry palette.
- Output timing of 896 x 524 ticks at 28.224 MHz. Another raster is fine if it keeps the same line rate (31,500 Hz) and frame rate (60.1145 Hz): 800 x 524 at 25.2 MHz does (computed, 2026-12-11). Whether monitors accept 60.11 Hz is untested.
- The Z80's view: register ports `$27` and `$2F`, the 48K window into video memory, and the registers in the existing register documents (`SCLD2_REGISTERS.md`). Each read or write must finish inside the Z80's own bus cycle (below).
- The shown picture is latched at line 39; a flip takes effect between frames.

**Desired, not required (owner, 2026-12-11): two pictures in every mode, including mode 6.** Two mode 6 pictures take 384K; with sprite shapes, fonts and cell colours that is the 512K in the spec. A design that cannot hold that may do page flipping in modes 1-5 and keep one picture in mode 6, or find more memory. A build that does this must say so, and `*flip` in mode 6 then has to give an error or do nothing (the simulator has no such setting yet). No demo is known to need a mode 6 flip (the Showcase uses mode 6 but flips only in scenes that start in mode 2; read from the sources, not run). The 2068 programs see the same machine either way except for this one limit, so each build must say which modes flip.

**Time allowed for a Z80 access** (computed from the Lab's FPGA study, which allows two T-states for the data to arrive; **the figure the video part must meet is not yet agreed**):

| Speed | 1x | 2x | 4x | 8x |
| --- | --- | --- | --- | --- |
| Two T-states | 567 ns | 283 ns | 142 ns | 71 ns |

A video part that answers in time at 1x has not been shown to answer at 4x or 8x. Slower answers would need a wait state at the high speeds, which is a spec decision (see Memory and bandwidth).

**Invented numbers a builder should not treat as fixed:** the drawing engine's rate (14 million RAM slots a second), the sprite touch rule's lag of up to two frames, and the time the storage and network helpers take.

**What is shown only in the simulator:** all of the above. Nothing in this section has been built or timed in logic.

## Memory and bandwidth

One 4 MB RAM chip, 16 bits wide, holds everything: 1,792K for programs, 512K of video memory and 128K of system RAM for drivers plus 104K of ROM images and 32K of stock RAM (2,568K in all, or 2,592K with a 64K command ROM; about 1.5 MB of the chip stays free). The stock 16K display RAM sits in the FPGA's own block RAM. The 1,792K is a maximum, not a fixed split.

Worst-case demand on that RAM, in RAM slots per 2068 line (computed in the Lab's FPGA study; mode 6, 16 sprites on every line, a 256-colour copy running, the processor at its bound). A 2068 line has 1,792 slots at one slot a tick (35 ns, easy for a 10 ns chip), or 3,584 at two a tick (17.7 ns, tight):

| Demand | 1x | 2x | 4x | 8x |
| --- | --- | --- | --- | --- |
| Mode 6 display (peak 16.1 MB/s) | 512 | 512 | 512 | 512 |
| Sprites, 16 a line (peak 8.1 MB/s) | 256 | 256 | 256 | 256 |
| Drawing engine copying, at its invented rate | 889 | 889 | 889 | 889 |
| Processor, every cycle a memory access | 75 | 150 | 299 | 598 |
| **Total** | **1,732** | **1,807** | **1,956** | **2,255** |

At one slot a tick the processor never waits, and the engine keeps what is left of its 889: 107%, 98%, 82% and 48% at 1x, 2x, 4x and 8x. That worst case needs a program touching memory every cycle while 16 sprites sit on every line of a mode 6 picture; over a whole frame at 8x the engine averages about 71% of its rate. At two slots a tick everything fits with 37% to spare at 8x. (The first draft of this table counted the processor in bytes, which hid that each of its accesses takes a whole slot, and used average rather than peak display demand.)

Our feasibility review's verdict:

- **16-bit 10 ns SRAM** keeps the processor free of waits at every speed. "About 200 MB/s" assumes a cycle every 10 ns; pin delays make 17.7 ns the realistic best, which is 113 MB/s. No common hobby board carries such a chip, so it needs its own board.
- **8-bit SRAM** does not meet the rates at one slot a tick (display and sprites alone want 1,536 of 1,792 slots); at two slots a tick it fits with the engine a little slow at 4x and 8x.
- **SDRAM or DDR** cannot keep the processor free of waits at 4x and 8x (it holds at 1x and 2x). At 1x there is plenty of margin, so stock timing can be kept; waits at the high speeds would be a spec decision. (The Spectrum Next adds a wait at 28 MHz.)
- **On-chip memory is not enough** on any realistic board: about 175K is needed even without video memory.

A 16-bit bus would also suit a 68000 core for the QL, though that is outside this design.

## Storage

Files live on an SD card as .TAP files, used through stock BASIC words. A slow helper chip behind 16 registers does the work. On the Pi 400 the card's files partition mounts and a saved file survived a restart; the owner's typed `SAVE "c:hi"` and a power cycle were not done.

- **Names.** `c:` the card (FAT, 8.3 names), `m:` a RAM disk, `t:` tape. A name with no prefix means tape, as stock.
- **A file is a .TAP.** A program saved to `c:` is a tape image: emulators read it, and a .TAP from the web loads directly.
- **From BASIC.** Stock `SAVE`, `LOAD`, `VERIFY` and `MERGE` on `c:` names; `CAT`, `ERASE`, `MOVE`; `OPEN #n,"c:log"` with `PRINT #`, `INPUT #` and `CLOSE #`; `FORMAT "m:";n` sizes the RAM disk.
- **Hardware.** Registers `$C0-$CF`: four file handles, each with two 256-byte buffers, 32-bit sizes, a BUSY bit, error codes and a "come back later" answer. So the helper may be slow: an RP2350 (as the TS-Pico uses) or an ESP32 on SPI suits it. The RAM disk `m:` lives in the helper's memory (1 MB at most); above about 256K it needs PSRAM on the helper (estimate).

Speed in the simulator (the helper's own speed is invented), in frames of 1/60 s:

| Operation | Frames |
| --- | --- |
| `SAVE` 48K to `c:` | 28 |
| `LOAD` 35K from `c:` | 24 |
| `PRINT #` of 2,000 characters | 112 |

## Where the parts could go

One FPGA with one fast RAM, plus an RP2350 helper, fits the design best (estimate). The FPGA holds the Z80 core, stock SCLD, the video chip, the doors, both AYs and the RAM controller; the helper does the SD card, `m:`, USB keyboard, clock, network and loading the ROM images at power-on. The video chip needs the fast RAM beside it, and the Z80 reads the chip's registers and memory window inside its own bus cycles.

&#91;embedded content: suggested split · one FPGA, one RAM, one RP2350\]

- **A second FPGA for video** needs a parallel bus between the two FPGAs, since SPI is too slow for the Z80's register reads and memory window. That costs pins, and may need a second RAM chip.
- **An RP2350 as the whole video chip** would hold 512K of video memory in 520K, beside its own code; PSRAM is likely too slow for about 55 to 71 MB/s (the slot totals above, two bytes a slot). It could run a reduced spec, such as modes 1-2 (24-48K a picture).
- **A closed box with SPI/I2S headers** fits: nothing needs an outside bus, and the pins part maps onto the headers. Cartridge slots are still open.

## The RP2350 video projects in the thread

An RP2350 can produce our output timing as an HDMI encoder. The projects that hold a whole frame do it at 320 x 240, far below our 512 x 384 pictures, second picture, sprites and engine (estimate).

| Project | Output | Frame held in memory | Clock | Stated limits |
| --- | --- | --- | --- | --- |
| [tvtop-kiosk-firmware](https://github.com/aarongayle/tvtop-kiosk-firmware) | DVI via HSTX: 720p60 (60.12 Hz), 1080p30; 640 x 480 at 25.2 MHz also listed | none: each line built from cached shapes, six lines ahead; 520K SRAM | 372 MHz overclock for the big modes | odd timings: "most TVs and monitors lock to it, some refuse" |
| [Pico\_Arcade\_HSTX](https://github.com/terenceang/Pico_Arcade_HSTX/blob/main/docs/Video.md) | 640 x 480 at exactly 60.000 Hz via HSTX, HDMI audio | 320 x 240, 256 colours, double-buffered (75K each), scaled 2x in software on one core | 126 MHz, no overclock | none stated |
| [Pico2DVI](https://github.com/Aiden-Chostner/Pico2DVI) | HDMI/DVI | two buffers in 32 MB outside the chip, over bit-banged SPI | overclocked, with a Peltier cooler | signal degrades until monitors cannot receive it |

Our 28.224 MHz pixel clock is close to the 25.2 MHz that runs without an overclock, and odd refresh rates such as 60.12 Hz are shown working.

## Open questions

1. HDMI from the FPGA or from an RP2350, and whether monitors accept 60.11 Hz. Trying the 896 x 524 timing on a few monitors would settle it.
2. SRAM (no waits at any speed) or SDRAM (waits at 4x and 8x).
3. Which FPGA and board holds the Z80, both video chips and the memory controller. The logic estimate is 9,000 to 14,000 4-input LUTs (middle about 11,500; "expect to be wrong by half either way"; nothing synthesised). The 20,000 to 25,000 LUTs quoted elsewhere is the size of chip that leaves room, not a second estimate. The first feasibility review named the GW5AT-60 and the Cyclone V 5CSEBA6 because it wanted ROMs and RAM on the chip, and called the GW2AR-18 too small for that. With all RAM outside, the Lab's FPGA study recommends the GW2AR-18 (Tang Nano 20K, 20,736 LUTs, 8 MB SDRAM, HDMI) as a first prototype: 1x and 2x run without waits, 4x and 8x wait or are left off. A board with the 16-bit SRAM comes second (none is sold; it needs its own board). Board facts are from memory and were checked against sellers' pages on 2026-12-06 only.
4. One file convention shared with the TS-Pico's mass storage.
5. A closed box, or cartridge slots (DOCK); slots add 40 or more pins to the roughly 85 the design needs.
