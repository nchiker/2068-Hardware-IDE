# The FPGA machine: a whole-machine architecture study

**This is the early study. For what is built and running now, see `docs/FPGA_OVERVIEW.md`, "Where it stands".**

Written 2026-12-04 by an agent, at the owner's request. **A study, not a design.** No HDL was written, nothing was
synthesised, no datasheet was read in full, no board was used. **Nothing here is designed or measured** unless a line
says so. Not tried on a Pi 400. The main session has not rechecked it.

Marks on every claim:
- **V** read in a file of this project (file:line) or the Technical Manual (`TM:line`,
  `~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`).
- **C** computed here. The arithmetic is shown. Script: `<scratch folder>`.
- **I** estimate or judgement. Chip and board facts are **from memory, not checked against a datasheet**, and are all I.

Section 6 holds suggestions for the owner. None of them is a decision.

## 0. Summary
- **One FPGA of about 20,000 to 25,000 LUTs** holds everything: Z80 core, stock SCLD, SCLD 2, doors, register ports,
  memory controller, two AYs, video output (I, section 4).
- **One outside RAM chip, 4 MB, 16 bits wide, 10 ns** (as `MACHINE_PLAN.md:438-442` proposes, V). The CPU always wins
  the RAM. The display reads one line ahead into line buffers, so it can give way. The engine takes what is left.
- **The stock 16K display RAM lives in block RAM inside the FPGA**, as the two 4416s sit behind the SCLD on a real
  2068 (V, TM:776). The stock display and the watch then never touch the outside RAM (I).
- **A helper microcontroller** (RP2350 or ESP32-S3) does the SD card, the `m:` RAM disk, the USB keyboard, the clock,
  Wi-Fi, and loads the ROM images at power-on (I).
- **Video out:** 640 x 480 active in an 896 x 524 raster at 28.224 MHz, 31.5 kHz, 60.11 Hz, as DVI on the HDMI socket.
  VGA is the same timing through a resistor DAC (C, section 3).
- **"The CPU is never delayed" can hold at 1x to 8x with the 16-bit SRAM** (C, section 2.5). At 8x the engine then
  runs at about half its invented rate in the worst case, unless the RAM can be cycled twice per clock tick.
  With SDRAM it holds at 1x and 2x only (I).
- **Top three risks:** RAM timing at 8x on a real board; whether monitors accept 60.11 Hz; the accuracy and speed of an open
  Z80 core (section 5).

## 1. Block diagram

```
                         28.224 MHz master clock ----> x5 PLL (141.12 MHz, DVI bits)
                                  |                    x2 (56.448 MHz, optional RAM slots)
   +------------------------------+--------------------------------------------------------------+
   | FPGA                                                                                        |
   |                                                                                             |
   |  +---------+  addr, data, M1, MREQ, IORQ, RD, WR                                            |
   |  | Z80     |<--------------------------------------------+                                  |
   |  | core    |---+--> doors: fetch and read comparators,   |  data in: RAM byte, or a         |
   |  | clock   |   |    3-byte patches, bank-in / bank-out   |  3-byte patch, or a register     |
   |  | enable  |   |                                         |                                  |
   |  | 1,2,4,8x|   +--> memory controller (mapper)           |                                  |
   |  +----^----+   |      8 slot registers (two bytes each), $F4, $FF paging, DOCK/EXROM/HOME,  |
   |       |        |      command bank, screen bank (3 images), video window $E0-$E5 + $48      |
   |  WAIT,|INT     |          |                    |                                            |
   |       |        |          v                    v                                            |
   |  +----+-----+  |   +--------------+     +-------------------+                               |
   |  | stock    |  |   | RAM arbiter  |     | stock display RAM |  16K block RAM, two ports     |
   |  | SCLD     |  |   | 1 or 2 slots |     | $4000-$7FFF HOME  |  port A: CPU                  |
   |  | counters |  |   | per tick     |     +---------+---------+  port B: stock display, watch |
   |  | 262x224T |  |   +--^--^--^--^--+               |                                         |
   |  | contend, |  |      |  |  |  |                  v                                         |
   |  | INT,     |  |  CPU-+  |  |  +-- display fetch (modes 1-6): offset, wrap, band            |
   |  | border,  |  |         |  +----- sprite fetch (16 a line)                                 |
   |  | $FE, $FF |  |         +-------- engine: box, copy, line, point, letter, questions,       |
   |  +----+-----+  |                   watch redraw; windows, covered map, cell records         |
   |       |        |                                                                            |
   |       |        +--> register ports $27/$2F -> $00-$0F machine, speed  $10-$1F, $38-$3F memory|
   |       |             $20-$2F keyboard  $30-$37 doors  $40-$7F SCLD 2  $80-$8F second AY      |
   |       |             $A0-$BF pins, clock  $C0-$CF storage  $D0-$DF network                   |
   |       v                                                                                     |
   |  stock pixels --> +--------------------------------------+                                  |
   |  SCLD 2 pixels -> | line buffers (two lines in, two out) |--> FLASH swap --> sprite mix     |
   |  sprite line ---> | sprite line buffer (colour + mask)   |    --> palette 256 x 24 bits     |
   |                   +--------------------------------------+    --> DVI encoder / VGA DAC     |
   |                                                                                             |
   |  AY 1 (stock, joystick port) + AY 2 ($80-$8F) + beeper --> sigma-delta audio                |
   |  storage block: registers $C0-$CF, 4 handles x 2 x 256 bytes, mailbox <--> SPI to helper    |
   |  keyboard: 8 x 5 matrix bits + 31 new-key bits, written by the helper (or PS/2 directly)    |
   +---------------------------------------------------------------------------------------------+
        |                    |                   |                |               |
   SRAM 2M x 16, 10 ns   HDMI socket (DVI)   helper MCU        audio jack     joystick x2,
   (ROM images, 32K      VGA (option)        RP2350 or         tape in/out    spare pins
   RAM, added banks,                         ESP32-S3
   system RAM, 512K                           |    |    |    |
   video memory)                             SD   USB  RTC  Wi-Fi, PSRAM for m:
```

What each block is, with its source:

| Block | What it does | Source | State in an FPGA |
|---|---|---|---|
| Z80 core | an open soft core with M1, MREQ, IORQ visible; clock enable every 8, 4, 2 or 1 ticks | `MACHINE_PLAN.md:439` (V); `core/clock.js:14-19` (V) | core not chosen |
| Stock SCLD | 14.112 MHz timing chain, 896 crystal ticks a line, 262 lines, 64 bytes fetched a line, contention, interrupt | TM:669-693 (V); `ACCURACY.md:14-21` (V) | not designed |
| SCLD 2 display | modes 1-6, two pictures, view offset with wrap, fixed lower band, FLASH from cell records, palette | `SCLD2_REGISTERS.md:193-196, 300, 379` (V); `core/scld2.js:418` (V) | not designed |
| Sprites | 64 records of 8 bytes, shadow and live; 16 a line; shapes in video banks 48-55; touch flags | `SCLD2_REGISTERS.md:217, 365-367, 445` (V); `core/scld2.js:85, 453, 485` (V) | not designed |
| Engine | commands 1-11, questions `$80-$84`, clipped to windows, busy makes the CPU wait | `SCLD2_REGISTERS.md:236, 259-293` (V) | not designed; speed invented (`core/scld2.js:111`, V) |
| Watch and tell | marks a stock cell on a write, redraws it later; "letter coming", "pixel coming" | `SCLD2_REGISTERS.md:136` (V); `core/scld2.js:6-25, 58` (V) | not designed |
| Doors | address comparators on fetches (M1 and MREQ) and some reads; 3-byte patches; bank in and out | `COMMANDS.md:76, 91, 118-120, 203-210` (V); `core/doors.js:11-14` (V) | not designed |
| Register ports | `$27` selects, `$2F` data; low address byte only | `HARDWARE_CONTROL.md:20` (V) | not designed |
| Memory controller | 8K slots, two-byte bank numbers, stock paging under them | `HARDWARE_CONTROL.md:93` (V); `MACHINE_PLAN.md:169-179` (V) | not designed |
| Storage block and helper | registers `$C0-$CF`, buffers, mailbox; the helper does SD and FAT | `STORAGE.md:82-102` (V) | not designed; handshake open |
| Two AYs | stock AY at 1.764 MHz; a second at `$80-$8F` (`$90-$9F` kept), each register its own | TM:425 (V); `MACHINE_PLAN.md:419-422` (V) | second AY built in the simulator (`core/sound.js`, step I; 3.8) |
| Keyboard | stock matrix plus new keys at `$20-$23` | `HARDWARE_CONTROL.md:61` (V) | not designed |
| Video out | two output lines per 2068 line | `FEASIBILITY_REVIEW.md:24-26` (V) | not designed |
| DMA | block copies without the CPU | `DMA.md` (V) | built in the simulator (`core/dma.js`, step M) |

**Pi-free.** The FPGA form has no Pi and no browser. Each feature that the Pi 400 form takes from the Pi needs its
own part here (V for the features, `PI_HARDWARE.md:22-29`; I for the right-hand column):

| Feature | Pi 400 form | FPGA form (I) |
|---|---|---|
| Storage `c:` | a folder on a FAT partition | SD socket on the helper |
| RAM disk `m:` | the page's memory | the helper's RAM, or spare room in the main RAM chip (section 6.6) |
| Keyboard | the Pi's own | USB keyboard on the helper, or PS/2 on two FPGA pins |
| Clock `$B8-$BB` | the Pi's | a clock chip with a battery on the helper's I2C |
| Temperature `$BC` | the Pi's processor | the helper's own sensor, or reads 0 ("unknown", V `PI_HARDWARE.md` register table) |
| Pins `$A4-$AF` | GPIO 2-27 | FPGA pins at 3.3 V with series resistors |
| Network | the Pi's | Wi-Fi on the helper |
| Sound | browser audio over HDMI | sigma-delta pin and a filter; HDMI audio is extra work |

## 2. Memory

### 2.1 What must be stored

| What | Size | Source | Where (I) |
|---|---|---|---|
| HOME ROM, EXROM | 16K + 8K | `roms/ts2068-0.rom`, `ts2068-1.rom` file sizes (V) | outside RAM, loaded at power-on, write-protected |
| Video ROM | 16K | `roms/ts2068-0-video.rom` (V) | same |
| Screen bank, three images | 3 x 8K | `roms/screen-bank*.bin` (V); `SCLD2_REGISTERS.md:389` (V) | same |
| Command banks | 32K now, 64K allowed | `roms/commands.bin` 32,768 bytes (V); `COMMANDS.md:207` (V) | same |
| Stock display RAM `$4000-$7FFF` | 16K | TM:776 (V) | **block RAM**, two ports |
| Stock RAM `$8000-$FFFF` | 32K | TM:395 (V) | outside RAM |
| Added banks `$00-$DF` | up to 1,792K | `MACHINE_PLAN.md:172` (V); `core/config.js:24` (V) | outside RAM |
| System RAM `$FF00-$FF0F` | 128K at most, 8K fitted now | `MACHINE_PLAN.md:176` (V); `core/config.js:121` (V) | outside RAM |
| Video memory | 512K: pictures 0 and 1 (192K each), shapes 64K, kept 64K | `SCLD2_REGISTERS.md:196, 213-218` (V) | outside RAM, word access |
| Cell records | 2 x 3,072 x 3 = 18,432 bytes | `SCLD2_REGISTERS.md:297-299` (V) | block RAM |
| Palette | 256 x 24 bits | `SCLD2_PLAN.md:171` (V) | block RAM |
| Sprite records | 64 x 8 live + 64 x 8 shadow = 1,024 bytes | `COMMANDS.md:141` (V) | block RAM |
| Covered map, marks | 3,072 bits; 768 x 2 marks and a settled flag | `SCLD2_REGISTERS.md:434` (V); `MACHINE_PLAN.md` 4.4 B (V) | block RAM |
| Storage buffers | 4 x 2 x 256 = 2K | `STORAGE.md:84` (V) | block RAM |
| RAM disk `m:` | up to 1 MB | `COMMANDS.md:96` (V) | the helper (decision of 2026-12-04, V `STORAGE.md:191`) |

**Outside RAM total (C):** 96K ROM images + 32K + 1,792K + 128K + 512K = 2,560K. With a 64K command ROM, 2,592K.
A 4 MB chip leaves about 1.5 MB free. (The plan's 2,432K, `MACHINE_PLAN.md:179`, counts no ROM images and no stock
RAM. It is the same sum otherwise.)

**ROM images in RAM.** An FPGA has no ROM chips. The helper copies the images into the RAM chip before it lets the
Z80 out of reset. The memory controller then refuses writes there. `COMMANDS.md:207` already allows "copied from a
flash chip into RAM at start" (V). The loader is not designed (I).

### 2.2 Block RAM budget (C)
| Item | Bits |
|---|---|
| Stock display RAM, 16,384 x 8 | 131,072 |
| Cell records, 18,432 x 8 | 147,456 |
| Palette, 256 x 24 | 6,144 |
| Picture line buffers, 4 lines x 640 x 8 (section 3.3) | 20,480 |
| Sprite line buffers, 4 lines x 512 x 24 (section 3.4) | 49,152 |
| Sprite records, 1,024 x 8 | 8,192 |
| Covered map 3,072 + marks 2,304 | 5,376 |
| Windows 8 x 16 x 8, two parameter sets 2 x 32 x 8 | 1,536 |
| Storage buffers 2,048 x 8, command scratch 256 x 8 | 18,432 |
| **Sum** | **387,840 bits, about 48K bytes** |

About 28 blocks of 18 kbit when each item is rounded up to whole blocks (I). The review's "about 127K now, 175K with
64K command ROM" (`FEASIBILITY_REVIEW.md:22`, V) kept the ROMs on the chip. Moving them out is why this is smaller.

### 2.3 RAM chip choices
All figures in this table are **I, from memory, not from a datasheet**. T is one Z80 clock period: 283.4 ns at 1x,
141.7 at 2x, 70.9 at 4x, 35.4 at 8x (C: 8, 4, 2, 1 ticks of 35.43 ns).

| RAM | One random access | Bulk rate | Pins | Fit |
|---|---|---|---|---|
| Async SRAM 16-bit, 10 ns (2M x 16, such as the IS61WV204816 the review names, `FEASIBILITY_REVIEW.md:45`, V) | one tick (35.4 ns) with margin; half a tick (17.7 ns) is tight | 2 bytes a slot | about 42 | **recommended** |
| Async SRAM 8-bit, 10 ns | the same | 1 byte a slot | about 32 | too little at one slot a tick (2.5) |
| SDRAM 16-bit at 113 to 141 MHz | 6 to 7 clocks, 53 to 62 ns, if idle; a burst in flight adds its own length | high in bursts | about 39 | waits at 4x and 8x |
| DDR3 | tens of clocks through a controller core | very high | many, fixed by the board | waits at 4x and 8x; large controller |
| QSPI PSRAM (the kind ESP32 and RP2350 boards carry) | about 16 clocks, 120 to 160 ns | about 50 to 66 MB/s in short bursts | 6 | not as the shared RAM; right for the helper's `m:` |
| HyperRAM | about 9 to 15 clocks before data | very high in bursts | 12 | a video-only second chip at best; not for the CPU above 2x |
| Parallel PSRAM, 55 to 70 ns | two ticks | 2 bytes per two ticks | about 42 | half the SRAM's slots: mode 6 with sprites does not fit |

### 2.4 Demand, recomputed
One 2068 line is 1,792 ticks, 63.49 us; 15,750 lines a second; 60.1145 frames a second (C from
`core/clock.js:6-13`, V; TM:680-682 gives the same line and frame rates, V).

**Display (C).** Bytes fetched per 2068 line = the mode's bytes a line (`SCLD2_REGISTERS.md:181-185`, V), doubled in
modes 5 and 6, which show two picture lines per 2068 line (`core/scld2.js:531-536`, V).

| Mode | Bytes per 2068 line | Average MB/s (x 192 x 60.1145) | Peak MB/s (x 15,750) |
|---|---|---|---|
| 1 | 128 | 1.48 | 2.02 |
| 2, 3 | 256 | 2.95 | 4.03 |
| 4, 5 | 512 | 5.91 | 8.06 |
| 6 | 1,024 | 11.82 | 16.13 |

The plan's 11.8 average is confirmed. Its "about 14 million" while a line is drawn (`SCLD2_PLAN.md:174-175`, V) is
16.1 by this arithmetic.

**Sprites (C).** 16 sprites x 16 bytes = 256 bytes per picture line. Modes 5-6: 512 bytes per 2068 line, peak
512 x 15,750 = 8.06 MB/s. The review's 8.1 is confirmed as a **peak**. Sprites are drawn only above the lower band
(`core/scld2.js:455`, V), so the frame average is 256 x 368 x 60.11 = 5.66 MB/s. Modes 1-4: peak 4.03, average 2.71.

**Engine (C).** The study's rates: fill 28 million pixels a second, copy 14 million. In 256 colours a copy reads 14 MB/s and
writes 14 MB/s: 28 MB/s. A fill writes 28 MB/s. In 16 colours both are half. (The simulator now charges one rate, 14 million
RAM slots a second, `core/scld2.js` `SLOT_RATE`, 8.1; a 256-colour copy is the same, a fill takes half the time the old
model gave it, so the engine's slots a line are 889 for both.)

**CPU (C).** The old table's "up to 28 MB/s at 8x" (`GROUP_SPEC_SUMMARY.md:66`, V) counts one access every T-state.
A Z80 memory cycle is 3 T, a fetch 4 T, so the bound is one access per 3 T: 1.18, 2.35, 4.70 and 9.41 million
accesses a second at 1x, 2x, 4x and 8x (C: 3.528 MHz x speed / 3). Each is one byte. **But each CPU access takes a
whole RAM slot**, and every fetch counts, not only window accesses, when one chip holds everything.

**MB/s hides the real limit.** A 16-bit chip moves 2 bytes a slot for the display, sprites and engine, and 1 byte a
slot for the CPU. So the budget below is in slots.

### 2.5 The budget in slots per 2068 line (C)
A slot is one RAM cycle. Worst case: mode 6, 16 sprites on every line, a 256-colour copy running, the CPU at its
bound. Wanted per 2068 line:

| Client | 16-bit RAM | 8-bit RAM | How |
|---|---|---|---|
| Display, mode 6 | 512 | 1,024 | 1,024 bytes |
| Sprites, modes 5-6 | 256 | 512 | 512 bytes; a shape row is 16 bytes at an even address, so 8 whole words |
| Engine copy at the invented rate | 889 | 1,778 | 28,000,000 bytes / 15,750 lines, halved for words |
| CPU at 1x / 2x / 4x / 8x | 75 / 150 / 299 / 598 | the same | 1,792 x speed / 8 / 3 |

Slots there are: **1,792 a line at one slot per tick** (35.4 ns, relaxed for a 10 ns chip), or **3,584 at two slots
per tick** (17.7 ns, tight).

Slots left for the engine after the CPU, the display and the sprites, and that as a share of the 889 (or 1,778) it
wants:

| | 1x | 2x | 4x | 8x |
|---|---|---|---|---|
| 16-bit, one slot a tick | 949 (107%) | 874 (98%) | 725 (82%) | 426 (48%) |
| 16-bit, two slots a tick | 2,741 | 2,666 | 2,517 | 2,218 (249%) |
| 8-bit, one slot a tick | 181 (10%) | 106 (6%) | **-43** | **-342** |
| 8-bit, two slots a tick | 1,973 (111%) | 1,898 (107%) | 1,749 (98%) | 1,450 (82%) |

Reading it:
- **16-bit, one slot a tick: everything fits, and the CPU never waits.** The engine meets its invented rate at 1x,
  nearly at 2x, and falls to about half in the worst case at 8x. That worst case needs a program touching memory in
  every cycle while 16 sprites sit on every line of a mode 6 picture. In the 70 lines with no picture the engine gets
  1,194 slots or more (C: 1,792 - 598), so over a whole frame at 8x it averages about 71% of its rate
  (C: (192 x 426 + 70 x 1,194) / (262 x 889)).
- **16-bit, two slots a tick: everything fits with 37% to spare** (C: 2,255 wanted of 3,584 at 8x). At 8x a CPU
  access still needs a whole tick (section 3.5), which leaves (1,792 - 598) x 2 = 2,388 slots for the 1,657 that the
  display, sprites and engine want (C). This is where the tight spot is: 17.7 ns per cycle on a 10 ns chip.
- **8-bit, one slot a tick: does not fit at 4x and 8x.** The display and sprites alone want 1,536 of 1,792 slots.
  This agrees with the review (`FEASIBILITY_REVIEW.md:20-21`, V).
- **8-bit, two slots a tick:** fits, with the engine a little slow at 4x and 8x.
- The "about 200 MB/s of raw cycles" for a 16-bit 10 ns chip (`STEP_F_PLAN.md:74`, `GROUP_SPEC_SUMMARY.md:68`, V) assumes a full cycle every
  10 ns. An FPGA's pin delays make 17.7 ns the realistic best (I). In byte terms that is 113 MB/s, not 200 (C).

### 2.6 The arbitration scheme (proposed, I)
1. **The CPU has priority, always.** Its access is granted in the tick it needs. Nothing else can hold the RAM for
   more than one slot, so nothing can make it wait.
2. **The display and the sprites read one line ahead** into line buffers (section 3.3). They are elastic: they take
   any free slot during the line before. Because the CPU uses at most one tick in three, they are sure of two ticks
   in three: 597 slots per output line of 896 ticks, against the 384 they need (C: 256 words of picture + 128 of
   shapes).
3. **The engine takes what is left**, and reports busy as today. Its speed then depends on load. Programs already wait
   on the busy bit and must not count on speed (`PI_HARDWARE.md:18-19`, V).
4. **The watch redraw is engine work.** It reads the stock display RAM in block RAM and writes video memory.
5. **DMA** takes 448 16-bit slots a line in the CPU's place during a go (C, from the simulator's 4 ticks a byte;
   `DMA.md`). That is more than the CPU at 1x-4x (75-299) and less than at 8x (598), so the worst line in 2.5 is
   unchanged. At 1x and 2x the engine's share during a go falls to about 65% (C). On 8-bit RAM with one slot a tick a
   go (896 byte slots) does not fit.

Fixed order when several ask in one slot: CPU, sprite fetch, display fetch, engine. Sprite before display because a
sprite line must also be composed after it is fetched (section 3.4).

### 2.7 Can "the CPU is never delayed" hold?
The rule is the invented "Successor" timing (`HARDWARE_CONTROL.md:115`, V). Waits from a **busy engine** are part of
the design and are not counted here (`SCLD2_REGISTERS.md:236`, V).

| RAM | 1x | 2x | 4x | 8x | Mark |
|---|---|---|---|---|---|
| 16-bit 10 ns SRAM, one slot a tick | yes | yes | yes | yes; engine at 48% worst case | C for the slots; I for the pin timing |
| 16-bit 10 ns SRAM, two slots a tick | yes | yes | yes | yes | C; the 17.7 ns cycle is not measured |
| 8-bit 10 ns SRAM, one slot a tick | yes | yes | **no** in mode 6 with sprites | **no** | C |
| 8-bit 10 ns SRAM, two slots a tick | yes | yes | yes | yes; engine at 82% | C |
| One SDRAM | yes | yes | **no** (marginal) | **no** | I |
| QSPI PSRAM or HyperRAM as the one RAM | modes 1-2 perhaps | no | no | no | I |
| DDR3 | yes | likely | no | no | I |

SDRAM reasoning (I): a fetch gives the RAM 2 T from address to data: 567, 283, 142 and 71 ns at 1x to 8x (C). An
idle SDRAM answers in about 53 to 62 ns. A display burst of 8 words takes about 106 ns and cannot be cut short
cheaply. Worst case 168 ns: inside 283, outside 142. This agrees with the review (`FEASIBILITY_REVIEW.md:19`, V) and
with the suggestion waiting at `SCLD2_PLAN.md:250` (V): allow a wait at 4x and 8x.

### 2.8 Measured: the RAM slot counter in the simulator (V for the simulator, C and I for the FPGA)
`core/slot-count.js` counts, for each 2068 line and each frame, the slots (one 16-bit access to the one outside RAM) that the
display, the sprites, the drawing engine and the processor would take. **A measurement only:** off by default; on, it reads
what the simulator already does and changes nothing (`tests/slot-count.mjs` runs one typed program with and without it,
at 1x and 8x, and compares the stock, added, video and system RAM, the frame, the processor's registers, the ticks and the
chip's log: identical). Off, the processor's bus is not wrapped at all and the video chip pays one test of a null variable
where it counts (a painted span, a fill or copy line, a pixel, a command). Test: 44 checks, about 90 s. The numbers come
from `node tools/slot-numbers.mjs` (11 s). Not tried on a Pi 400. Not designed or measured in an FPGA.

**The rules** (the simulator does not know the FPGA's access pattern, so each is a judgement, I):
- **Display:** every byte of the shown picture line, two bytes a slot, counted on the 2068 line it is shown on (the FPGA
  would fetch it a line earlier, 3.3). Cell records are in block RAM: not counted. Mode 0 shows block RAM: 0.
- **Sprites:** 8 words of shape row for each sprite whose 16 lines cover the picture line, at most 16, whether or not it is
  inside the picture sideways. The record scan is in block RAM: not counted.
- **Engine:** a fill or copy goes a picture line at a time in whole words, one slot for each word read and each word
  written; a half-covered word at an end of a 256-colour run is written with the byte lanes (no read); in 16 colours an
  odd end reads its word first (and a lone pixel is a read and a write). A letter is 8 rows of whole words (4 in 256
  colours, 2 in 16), read as well with OVER. Nothing is cached between pixels. The slots of a command are spread evenly
  over the ticks the engine is busy with it (so the counter shows the engine's DEMAND at the invented rate, not what
  the RAM would let it have).
- **Processor:** one slot for each instruction fetch, memory read and memory write, on the line where it starts. Not
  counted: internal cycles, ports, a chunk that is unmapped or write-protected, and the stock display RAM `$4000-$7FFF`,
  which the study keeps in block RAM (2.1). `CPU_ALL` counts those too, for comparison.
- **Watch:** the stock cells redrawn into the picture, counted apart from the engine's commands (the chip charges it engine time, 8.2), so it
  has a frame total and no line.

**Known counts** (all in the test, worked out by hand): a mode's display is 64, 128, 128, 256, 256, 512 slots on each of the
192 picture lines (the study's 128 to 1,024 bytes, halved). 16 sprites in mode 6: 256 slots on 8 lines (2,048 a frame); in
mode 2 128 on 16 lines. A full-screen `*box` in mode 2 is 192 x 128 = 24,576 slots (12,288 in mode 1), 444 a line while it
runs; a 256 x 96 copy is 24,576 slots at 889 a line (the study's figure, C and V agree). A letter is 32 slots, 64 with OVER.
A machine-code loop of 13 accesses in 42 T gives 18,165 (1x) to 145,323 (8x) slots a frame, as worked out. Redrawing the
whole stock screen: 24,576 slots in mode 2, 98,304 in mode 6.

**Numbers.** Slots a 2068 line, over 8 frames after 3 of warm-up. "CPU loop" is the busiest loop the processor can run on the
outside RAM (13 accesses in 42 T: 0.31 a T-state; the bound of 1 in 3 T is not reachable by real instructions). "16 sprites" are 64
sprite records in four bands of 16 on the first 64 picture lines (the most 64 records can put on a line); the worst line is
in a band. "Engine busy" has the CPU loop, the sprites and a copy of almost the whole picture, issued again each time the engine
is free. **C** is the study's own formula (2.4, 2.5) applied to every mode: display + sprites (128 in modes 1-4, 256 in 5-6) +
engine (889 in 256 colours, 444 in 16) + the CPU bound (75, 150, 299, 598). Capacity is 1,792 a line at one slot a tick, 3,584 at
two. "Engine gets" is the share of its demand left at the worst line after the others.

| Mode | CPU | Display only, avg | + CPU loop: worst / avg | + 16 sprites: worst / avg | Engine busy: worst line (display + sprites + engine + CPU) | C (study formula) | V - C | Engine gets, worst line, 1 / 2 slots a tick |
|---|---|---|---|---|---|---|---|---|
| 1 | 1x | 47 | 134 / 116 | 262 / 148 | **706** (64 + 128 + 444 + 70) | 711 | -5 | 100% / 100% |
| 1 | 2x | 47 | 203 / 186 | 331 / 217 | **775** (64 + 128 + 444 + 139) | 786 | -11 | 100% / 100% |
| 1 | 4x | 47 | 342 / 324 | 470 / 356 | **914** (64 + 128 + 444 + 278) | 935 | -21 | 100% / 100% |
| 1 | 8x | 47 | 619 / 602 | 747 / 633 | **1,191** (64 + 128 + 444 + 555) | 1,234 | -43 | 100% / 100% |
| 2 | 1x | 94 | 198 / 163 | 326 / 194 | **1,215** (128 + 128 + 889 + 70) | 1,220 | -5 | 100% / 100% |
| 2 | 2x | 94 | 267 / 232 | 395 / 264 | **1,284** (128 + 128 + 889 + 139) | 1,295 | -11 | 100% / 100% |
| 2 | 4x | 94 | 406 / 371 | 534 / 402 | **1,423** (128 + 128 + 889 + 278) | 1,444 | -21 | 100% / 100% |
| 2 | 8x | 94 | 683 / 648 | 811 / 680 | **1,700** (128 + 128 + 889 + 555) | 1,743 | -43 | 100% / 100% |
| 3 | 1x | 94 | 198 / 163 | 326 / 194 | **770** (128 + 128 + 444 + 70) | 775 | -5 | 100% / 100% |
| 3 | 2x | 94 | 267 / 232 | 395 / 264 | **839** (128 + 128 + 444 + 139) | 850 | -11 | 100% / 100% |
| 3 | 4x | 94 | 406 / 371 | 534 / 402 | **978** (128 + 128 + 444 + 278) | 999 | -21 | 100% / 100% |
| 3 | 8x | 94 | 683 / 648 | 811 / 680 | **1,255** (128 + 128 + 444 + 555) | 1,298 | -43 | 100% / 100% |
| 4 | 1x | 188 | 326 / 257 | 454 / 288 | **1,343** (256 + 128 + 889 + 70) | 1,348 | -5 | 100% / 100% |
| 4 | 2x | 188 | 395 / 326 | 523 / 358 | **1,412** (256 + 128 + 889 + 139) | 1,423 | -11 | 100% / 100% |
| 4 | 4x | 188 | 534 / 465 | 662 / 496 | **1,551** (256 + 128 + 889 + 278) | 1,572 | -21 | 100% / 100% |
| 4 | 8x | 188 | 811 / 742 | 939 / 774 | **1,828** (256 + 128 + 889 + 555) | 1,871 | -43 | 96% / 100% |
| 5 | 1x | 188 | 326 / 257 | 582 / 288 | **1,026** (256 + 256 + 444 + 70) | 1,031 | -5 | 100% / 100% |
| 5 | 2x | 188 | 395 / 326 | 651 / 358 | **1,095** (256 + 256 + 444 + 139) | 1,106 | -11 | 100% / 100% |
| 5 | 4x | 188 | 534 / 465 | 790 / 496 | **1,234** (256 + 256 + 444 + 278) | 1,255 | -21 | 100% / 100% |
| 5 | 8x | 188 | 811 / 742 | 1,067 / 774 | **1,511** (256 + 256 + 444 + 555) | 1,554 | -43 | 100% / 100% |
| 6 | 1x | 375 | 582 / 445 | 838 / 476 | **1,727** (512 + 256 + 889 + 70) | 1,732 | -5 | 100% / 100% |
| 6 | 2x | 375 | 651 / 514 | 907 / 545 | **1,796** (512 + 256 + 889 + 139) | 1,807 | -11 | 100% / 100% |
| 6 | 4x | 375 | 790 / 653 | 1,046 / 684 | **1,935** (512 + 256 + 889 + 278) | 1,956 | -21 | 84% / 100% |
| 6 | 8x | 375 | 1,067 / 930 | 1,323 / 961 | **2,212** (512 + 256 + 889 + 555) | 2,255 | -43 | 53% / 100% |

**Where V and C differ, and why:**
1. **The processor, every row (-5 at 1x to -43 at 8x).** The study counts one access every 3 T. Real instructions cannot: the
   busiest loop is 0.31 an T-state (70, 139, 278, 555 a line, worst single lines 72, 141, 280, 557). The study's figure is a
   bound, and the table's CPU part is under it by 7%.
2. **A typical program asks far less.** A BASIC loop (`10 LET a=a+1: 20 GO TO 10`) takes 37.6 outside slots a line at 1x,
   half the study's 75 (test). Of its accesses 28% are to `$4000-$7FFF` (the BASIC program and variables live there): 52.3 a line
   in all, 37.6 in the outside RAM. At 8x it makes 6.7 times the accesses of 1x, not 8: the video chip still delays
   accesses to `$4000-$7FFF` by the same time in ticks, which is more T-states at 8x (test).
3. **Sprites on every line cannot happen.** The study's worst case has 16 sprites on every line. With 64 sprite records
   there can be 16 on a line for at most 64 picture lines (64 of the 192 lines in modes 1-4, 32 of them in modes 5-6). The worst
   LINE is as the study says; the frame average is lower. Over a whole frame at 8x in mode 6 the engine gets 83% of its rate
   (C, 2.5: 71%), and at 4x 98%; in every other mode 99% or more (`tools/slot-numbers.mjs`, second table).
4. **The engine's fill was half the study's (found here; fixed 2026-12-05 by 8.1).** The simulator charged fills at the copy rate, so a
   256-colour fill asked 444 slots a line, not 889. Now every command is charged by its slots at 14 million a second: fills,
   copies and letters ask 889 slots a line while they run, in every mode (the numbers above were taken before the change).
5. **In modes 1 and 2, BASIC's drawing is mostly the watch's, not the engine's.** A typed `*box 0,0,256,192` in mode 2 left
   the engine almost idle (5,728 slots in 304 frames, the report's letters): the ROM also writes stock memory and the chip follows it, so the work shows as watch slots. Only in
   modes 3-6, where there is no stock memory to follow, is the box the engine's (typed `*box 0,0,512,384` in mode 6: at
   least 98,304 slots, the test).
6. **The conclusions of 2.5 and 2.7 stand.** At one slot a tick the worst line is 1,727 (1x) to 2,212 (8x) of 1,792 in mode 6:
   everything fits at 1x and 2x (1,796 at 2x is 4 slots over, which the engine gives up: 99.6% of its demand), the engine
   gets 84% at 4x and 53% at 8x on its worst line (C: 48%). With two slots a tick everything fits in every mode.

**What the counter cannot see:**
- Anything about timing inside a tick or a slot: arbitration collisions, the one-line-ahead buffers, the 17.7 ns half-tick,
  pin delays. It counts demand, not grants. It does not say who would be late.
- The engine's true access pattern: how it groups words, caches a word across pixels (lines, points and OVER letters are
  counted slot by slot and are an upper bound), or reads ahead. A copy that overlaps itself is counted as a plain copy.
- The sprite scan, the compose and the line buffers (block RAM); the record, palette and cell-record RAM; the stock display
  RAM's second port.
- The watch's TIME: it has no line, only a frame total.
- The DMA's goes: the simulator's slot counter does not count them (2.6 item 5 has the figure).
- Other users of the one RAM that the simulator does not model: the helper's loads, storage and DMA transfers, the tape
  fast loader. 8-bit RAM: only 16-bit slots are counted; the 8-bit demand of display, sprites and engine is the 16-bit
  count doubled (C, the study's table), the CPU's is the same.
- The display and sprites are counted only when the picture is painted (`videoOn`, true unless a caller turns it off).
- A line is the line a cycle STARTS on; a cycle past the frame's end goes on the last line.

The counter suggests no change to the hardware design, so there is no new "how it could be built" note.

## 3. Timing

### 3.1 Clocks
| Clock | Rate | Use | Mark |
|---|---|---|---|
| Master tick | 28.224 MHz, 35.43 ns | everything; twice the 2068's 14.112 MHz crystal | V `core/clock.js:6`; TM:669 |
| CPU enable | every 8, 4, 2 or 1 ticks | 3.528 MHz x 1, 2, 4, 8 | V `core/clock.js:14-19` |
| Stock pixel | every 4 ticks (7.056 MHz) | 256-wide pictures | V TM:689-690 |
| 512-wide pixel | every 2 ticks (14.112 MHz) | modes 3-6, the stock 512 mode | V `core/clock.js:12` |
| Output pixel | every tick | two output lines per 2068 line | C |
| AY clock | every 16 ticks (1.764 MHz) | both AYs | V TM:425; C |
| DVI bit clock | 282.24 MHz; 141.12 MHz with two bits a cycle | 10 bits a pixel | C: 28.224 x 10, x 5 |
| RAM slot clock (option) | 56.448 MHz | two slots a tick | C |

A 28.224 MHz crystal exists as a catalogue part (I, from memory). A PLL from a board's 25 or 27 MHz oscillator lands
within about 0.01% (C: 27 x 23 / 22 = 28.227). Programs count ticks, not seconds, so that error changes nothing they
can see. It moves the frame rate from 60.114 to 60.121 Hz.

### 3.2 The line and the frame
- 1,792 ticks a line (224 T x 8), 262 lines, 469,504 ticks a frame (V `core/clock.js:7-11`; the 896 in TM:680 counts
  crystal ticks).
- The picture window is 640 columns of two ticks and 240 lines; the picture itself starts at line 40 and 64 columns
  in (V `core/raster.js:9-12`).
- **The line-39 latch:** shown picture, view offset, `$62`, `$63`, `$64` bit 0, and the sprite records if "go" is set (with `$64` bit 2, "with flip", set, all but the picture wait for a frame in which `$46` was also written: one register bit gating the latch enables, no new memory traffic; invented)
  (V `SCLD2_REGISTERS.md:445`; `core/scld2.js:87`). In hardware: one compare on the line counter (V `COMMANDS.md:141`).
- The latch line is one line before the first picture line. **A display that fetches one line ahead needs exactly
  that** (I): line 39 is when it fetches picture line 0.
- **The sprite records' live copy** is 512 bytes copied at the latch. In block RAM that is 512 ticks at a byte a
  tick, 256 at a word a tick (C). It must finish before the first line's scan. It fits in line 39 (3.4).

### 3.3 Two output lines per 2068 line
Proposed by the review (`FEASIBILITY_REVIEW.md:24-26`, V). Worked out here (C, I):
- Each 2068 line of 1,792 ticks becomes two output lines of 896 ticks. 524 output lines a frame.
- The 640 window columns go out one per tick: **640 active of 896, and 480 active of 524.**
- Line rate 28,224,000 / 896 = 31,500 Hz. Frame rate 60.1145 Hz. (C)
- Modes 0-4: both output lines show the same 2068 line. Modes 5-6: each shows its own picture line.
- The stock SCLD makes its pixels in real time across 1,792 ticks, so that border and mid-line effects stay exact.
  They go into a line buffer and come out twice, at double speed, half a line to one line later (I). Programs cannot
  see that delay.
- The SCLD 2 picture is fetched into the same kind of buffer during the line before (2.6).
- Buffers: two lines being filled, two being shown, 640 x 8 bits each (2.2). Colour numbers are stored; the palette
  comes after, so `*palette` changes and FLASH act on what is shown (I).

### 3.4 The sprite line scan (C, with I where marked)
Work for one picture line:

| Step | Work | Ticks |
|---|---|---|
| Scan | 64 records: is this line inside y to y+15, and visible? | 64 to 192 (one to three record reads each, by how the record RAM is laid out, I) |
| Fetch | up to 16 x 8 words of shape from video memory | 128 RAM slots, spread over the line |
| Compose | up to 256 pixels into the sprite line buffer, lowest number first, read before write | 256 |

Worst case in series: 192 + 256 = 448 ticks, with the fetch running alongside.
- **Modes 5-6:** one output line, 896 ticks. 448 is 50% of it. **It fits** (C).
- **Modes 1-4:** one 2068 line, 1,792 ticks: 25%.
- **Line 39 in modes 5-6:** 512 (live copy) + 2 x 448 = 1,408 of 1,792 ticks (C). It fits.

`COMMANDS.md:141` asks whether "64 comparisons in a line time" and the fetch fit (V). By this arithmetic they do,
with half the line to spare. **Not designed or measured.** What is not settled is the RAM slots, not the tick count.

The line buffer must hold more than the note says. See 6.1.

### 3.5 The CPU at 8x
At 8x one T-state is one tick. A fetch has the address at the start of T1 and needs the byte at the end of T2: two
ticks, 70.9 ns (C). Tick one: door comparators, mapper, arbiter, address to the pins. Tick two: the RAM reads, and
the byte reaches the core's instruction register, through the patch multiplexer, **without an input register**.
Estimate (I): 5 ns clock to pin + 10 ns RAM + 3 ns pin in + 5 ns inside = 23 ns of 35.4. Plausible. So **at 8x a
CPU access takes a whole tick**, even when the display and engine use half ticks.

Door 2 "must switch within that fetch" (`COMMANDS.md:204-205`, V). That is why the comparators sit in tick one,
before the RAM address is formed. A tag bit stored beside each ROM byte (`core/doors.js:12`, V) arrives with the
data, one access too late to show another bank's byte in the same fetch (I). Comparators are the way.

### 3.6 Interrupt, wait, contention
- The interrupt request lasts 32 video T-states: 256 ticks (V `ACCURACY.md:129`). Above 1x it ends when the CPU
  accepts it (V `HARDWARE_CONTROL.md:82`). Its length counter stops while the chip holds WAIT (V
  `SCLD2_REGISTERS.md:129`).
- Contention is a pattern, not a real clash: in each of 192 lines, for 128 T, a delay of 6, 5, 4, 3, 2, 1, 0, 0 by
  position (V `ACCURACY.md:115`), first delayed T 8,991 (V `ACCURACY.md:118`). In the FPGA the stock display reads
  its own port of the block RAM and never clashes. The pattern is kept by holding the CPU's clock enable (I). TM:671-
  676 describes the real machine doing the same to the CPU clock (V).
- The slow door (V `MACHINE_PLAN.md:103`) changes the clock enable to 1x while fetching in stock timing loops.
  **Settled for the simulator in step H (I):** on a change down to 1x the CPU waits for the next video T-state edge (0 to 7 ticks: the tick count is
  rounded up to a multiple of 8); a change up waits for nothing; so stock code at 1x meets the contention pattern on the same grid as a real 2068, and at
  a 1x ceiling with no tape nothing moves. **How it could be built in an FPGA (not designed or measured):** in the FPGA, a counter on the 28.224 MHz
  clock gives the CPU's clock enable every 8, 4, 2 or 1 ticks (T80-class cores take a clock enable: from memory, not checked); the speed in effect is a
  2-bit choice from: tape playing, the slow tag, `$08`, `$09`; going down to 1x holds the enable until the counter's phase 0; about 100 logic cells
  (4.1). The tags: ROMs held in block RAM, 9 bits wide, so the slow tag is the ninth bit of each ROM byte, no comparators; each screen bank's copy of
  one loop a tag too if the banks are in block RAM, one 16-bit range compare if they are in outside RAM (not settled). **Unknown:** the hardware reads
  the tag with the opcode, so it may apply a few ticks later than the simulator (which applies it from the fetch's start); every instruction in a stock
  loop is tagged, so the loops keep their timing, and only the first instruction entering and leaving a range may differ by a few ticks; an
  interrupt taken inside a tagged loop has its acknowledge and pushes at the speed of the last opcode (1x), as the simulator. Not measured.

### 3.7 Video output options
| Output | Clocks | For | Against | Mark |
|---|---|---|---|---|
| **DVI on an HDMI socket, 640 x 480 in 896 x 524** | 28.224 MHz pixel, 141.12 MHz serialiser | no frame buffer; stock timing kept exactly | not a standard mode: some sinks may refuse | I |
| The same, declared as 720 x 480 (40 more border columns each side) | the same | close to 480p: line rate 31.5 against 31.47 kHz, frame 60.11 against 59.94 Hz; only the line length (896 against 858) and pixel clock (28.224 against 27) differ | still not standard | C for the numbers; I that monitors prefer it |
| VGA, resistor DAC | 28.224 MHz | analogue monitors lock to a range of rates; picture 22.7 us wide against VGA's 25.4, so a little narrow | 14 or more pins; fewer new screens have VGA | C, I |
| Frame buffer at a standard 59.94 or 60 Hz | a second clock | any monitor | a 640 x 480 x 8 buffer is 307K more RAM and about 18 MB/s written and read (C); a frame repeats every 5.7 s at 59.94 (C: 1 / (60.1145 - 59.94)); more logic | I |
| 15.75 kHz RGB, as a real 2068 | 14.112 MHz | CRT monitors | 384 lines would need interlace; modes 5-6 not shown properly | I |
| HDMI from an RP2350 fed finished lines | | `GROUP_SPEC_SUMMARY.md:99-100` (V) | a second fast link and the same odd timing; nothing saved | I |

DVI carries no sound. HDMI sound needs data islands: perhaps 1,000 to 1,500 more LUTs (I).

### 3.8 The second AY (built in the simulator, step I; not designed, synthesised or measured)
- **In the FPGA:** a second AY/YM2149-class core with the first one's clock enable (every 16 ticks, 1.764 MHz). Its register file is written and read
  as hardware registers `$80-$8F` (the register number is the low four bits; no bus-style address latch is needed). An adder per channel pair, or one
  adder after the two cores, with a limit, ahead of the sigma-delta output. One more address comparator on instruction fetches for `$0EC8`.
- **A second write path into the stock AY's registers.** At a start-up (`$0D31`) the hardware, not the processor, may write the stock chip's register
  7 (OR `$3F`) and clear registers 8-10 for channels on the envelope, without changing the chip's selected register. It needs "is it sounding": for each
  channel, volume bit 4, or volume bits 0-3 non-zero with its tone or noise bit in register 7 clear. With both AYs inside the FPGA this is a few gates
  and a multiplexer on the register write port. With a real outside AY chip it would have to select register 7 on the bus and so lose the program's
  chosen register: so the AY is inside the FPGA.
- **Cores seen (their GitHub pages read 2026-12-06; neither synthesised, tried or compared):** JT49 (`github.com/jotego/jt49`, Verilog, YM2149
  compatible, GPL-3.0) and `github.com/dnotq/ym2149_audio` (VHDL, YM2149, BSD-3-Clause). Neither page describes an AY-3-8912 mode: the read-back
  masks, the 16 volume steps and the envelope of the AY would have to be checked and probably added (I). GPL-3.0 is allowed in the FPGA build
  (D15, owner 2026-12-17), so either core may be used.
- **Outside parts:** none new. **Memory and timing:** two sets of 16 registers in logic; no RAM; nothing near a timing limit expected (I).
- **Unknown:** the real size of a chosen core (the table's 800 to 1,200 LUTs for two is I), how the sum should be levelled on real audio hardware.
- **Pi 400:** more work per sample in the simulator (about 0.13-0.17 ms a frame in Node on the development computer). Not tried on a Pi 400.

### 3.9 The function door, `@name` (built in the simulator, step J; not designed, synthesised or measured)
- **In the FPGA:** address comparators on instruction fetches for `$001B` and `$007B` (where stock reads a character of BASIC) and a data comparator
  for `$40` on the read that follows, giving one bit, "it was `@`". Two more fetch comparators (`$2AAD`, `$2AB0`), one note bit, and one more
  target (`$2018`) for the three-byte patch the statement door already puts at `$0008`. All gated by "HOME ROM in place", as the other doors.
- **Outside parts:** none. **Memory:** no new memory; the touches kept for `@touch` are 17 of the command hardware's 256 bytes. The functions are
  Z80 code in the command ROM (bank 0).
- **Timing:** the `$40` compare is on data of a ROM read, latched like any bus data; nothing near a timing limit expected (I). It is sampled on
  every character BASIC reads, but changes only that bit.
- **Unknown:** the real size (a few tens of LUTs, I); how often programs do what breaks the bit.
- **Known limit (shown in the simulator, `STEP_J_END_REVIEW.md` 2):** a program's own IM 2 routine that reads BASIC text at another place through
  `RST $18`/`$20`, between stock's read of the `@` and `$2AAD`, changes the bit and the function is refused. Reading at `CH_ADD`, or no text, is
  safe. A second bit ("an interrupt was acknowledged") would close it, at the price of some syntax errors without `@` reaching stock late; not built.

## 4. FPGA sizing

### 4.1 Logic, block by block
All I. In 4-input LUTs. From memory of published core sizes and from counting registers, adders and comparators in
the notes. **Expect to be wrong by half either way.** Nothing was synthesised. (F1 then measured cores and NextNano: see the measured table below this one.)

| Block | LUTs | Reasoning |
|---|---|---|
| Z80 core (T80 class) | 2,000 to 2,800 | published T80 results are in this range on 4-input parts; A-Z80 and TV80 are similar or larger; NextZ80 is smaller with less proven accuracy (from memory) |
| Stock SCLD | 500 to 800 | two counters, fetch and shift, attributes, flash, border, ports `$F4` `$FF` `$FE`, contention pattern, interrupt |
| Memory controller and arbiter | 400 to 600 | 8 slots x 16 bits, stock paging, the `$48` window, RAM pin timing, grant logic |
| Doors | 300 to 400 | about 60 comparators of 16 bits against constants at about 5 LUTs each (the lists at `COMMANDS.md:76-120, 204` and `MACHINE_PLAN.md:98-104`, V), conditions, a few 3-byte patches, state bits |
| Register ports | 300 to 500 | the read multiplexer over about 200 registers; most data sits in RAM blocks |
| SCLD 2 display | 600 to 900 | address counters with offset and wrap, band compare, fetch, FLASH swap, line buffer control, palette, output |
| Sprites | 500 to 800 | scanner, fetch, composer, mirror and flip, two 64-bit touch registers |
| Engine | 1,500 to 2,500 | the largest invented block: box and copy with 16-bit counters and clipping, overlap direction, 16-colour half-byte masks, the line machine with 17-bit adders (`core/scld2.js:47-48`, V), letter with OVER, point, shape grab, questions `$80-$84`, scroll, cursor, cell record updates |
| Watch and tell | 400 to 600 | marks, flush, letter-coming and pixel-coming latches, colour operations `$4C-$4F` |
| Windows, covered map | 150 to 250 | 8 records, recompute on a window change |
| Two AYs and beeper mix | 800 to 1,200 | open AY/YM cores, twice |
| Storage block, mailbox, SPI | 300 to 500 | registers, counters per handle, buffer swap |
| Keyboard, joystick | 100 to 200 | matrix bits from the helper, or PS/2 |
| DVI encoder | 300 to 400 | three TMDS encoders; the serialisers are hard cells |
| Speed, clock enables, slow door | about 100 | |
| Boot loader for ROM images | 150 to 250 | |
| DMA | 400 to 800 | `DMA.md`; not designed in logic |
| Pins, later I2C, SPI, serial | 200 to 600 | not designed |
| **Sum** | **about 9,000 to 14,000** | middle about 11,500 |

(Step M raised the DMA's row by 100 to 300; that is inside the sum's rounding, which was not redone.)

**Measured (V), F1, 2026-12-18** (`fpga/figures/cores.md`, `fpga/figures/nextnano.md`; Gowin EDA 1.9.11.03 and Yosys + nextpnr-himbaechel for the GW2AR-18; the guesses above are left as written):

| Block | Guess (I) | Measured (V) |
|---|---|---|
| Z80 core | 2,000 to 2,800 LUT | plain T80s (mist-devel `1a7364c`): **Gowin 2,301 LUT + 99 ALU + 12 RAM16 = 2,472 logic cells (RAM16 = 6 each), plus 1 block RAM (microcode pROM), 632 registers (inflated by retiming around that block RAM; 409 and no block RAM via Yosys Verilog, 2,353 cells), Fmax 48.5 MHz**; open flow 3,598 LUT4 + 330 ALU, 411 registers, 47.6 MHz. The Next's T80N inside NextNano: 3,294 LUT + 141 ALU + 418 registers + 1 MULT9X9. The Gowin figure is inside the guess, the open flow's is over it |
| Two AYs | 800 to 1,200 LUT (with beeper mix) | JT49 x2 (`947e2e1`): Gowin 689 LUT + 146 ALU, 803 registers (wrapper included, about 164), 151 MHz; open 1,093 LUT + 316 ALU, 114 MHz. NextNano's three YM2149: 1,414 LUT + 204 ALU |
| DVI encoder | 300 to 400 LUT | NextNano's three TMDS encoders: 170 LUT + 60 ALU. With its audio and info-frame packet encoder (541 LUT) the whole `hdmi` is 822 LUT + 86 ALU (in the design) and 972 LUT standalone. The serialisers are hard cells (3 OSER10) |
| Memory controller and arbiter | 400 to 600 LUT (slots and arbiter) | NextNano's SDRAM controller: 454 LUT + 117 ALU + 571 registers, no block RAM (in the design, 571 logic cells); standalone, placed and routed in Gowin: 411 LUT + 144 ALU + 40 RAM16 = 795 logic cells, 543 registers, clk 118.6 MHz at a 112.5 MHz target (met, small margin, about 5%: the SDRAM clock domain is the tight spot). A 2-port, 4-way-cache SDRAM controller, not our 8-slot arbiter. Covered by the repo's GPL-3 `LICENSE` (owner, F-6) |
| Keyboard | 100 to 200 LUT | NextNano's USB HID path: 343 LUT + 128 ALU; the wired matrix is not measured |
| DMA | 400 to 800 LUT | NextNano's Z80-DMA: 580 LUT + 23 ALU, 228 registers |
| Sprites | 500 to 800 LUT | NextNano's (a different design; 13 block RAMs, 192 RAM16): 942 LUT + 119 ALU + 6 x 192 RAM16 = **2,213 logic cells**, 237 registers (the old guess of 500 to 800 did not count RAM16 cells) |

**Multipliers (V, documented):** the GW2AR-18 has **48 hard 18 x 18 multipliers** (Gowin DS226-2.7E, 2026-07-31, Table 1-1; each DSP macro holds two 18 x 18, or one 18 x 36, or four 9 x 9, so Gowin's reports count 24 macros, 96 9 x 9). Max 275 MHz (18 x 18) and 265 MHz (multiply-add) at C8/I7, Table 3-16. NextNano uses one 9 x 9 (0.25 of a macro) for the Z80N multiply. Answers `STUDY_RAY_AND_FILL.md`'s open question: multipliers exist.

The whole NextNano (the Spectrum Next, 3 AYs, layer 2, tilemap, copper, DMA, USB, HDMI) takes **11,643 LUT4 + 1,454 ALU, 5,778 registers, 36 of 46 block RAMs, 85% of slices, and meets 28.125 MHz and 112.5 MHz by 0.7 and 1.6 ns** on this chip, using 14,363 logic cells (LUT + ALU + 6 x RAM16) and 85% of the slices: a design of our guessed size fits and runs on the board, but only just.
The machine's 28.224 MHz CPU clock is about 1.7x below a plain T80's Fmax (48 MHz). NextNano's 0.7 ns slack at 28 MHz is **not** a CPU limit: its worst path (`BusAck` to the DMA) is captured on the falling edge, so it gets half a period (allowed 17.778 ns, logic 17.019 ns); as a full-cycle path it would have about 18 ns. **Design rule: no half-cycle paths in our 28 MHz clock.**
Headroom: 15% of the slices are free (slices are the binding limit); about 14,400 logic cells at 85% of slices is the figure shown to place and route (one seed).
**Not measured:** our own blocks (SCLD, SCLD 2, engine, arbiter, doors), power, anything on a board. The open flow's higher LUT count is mostly counting (it counts LUT1s and filler LUTs; Gowin puts T80's microcode in a block RAM ROM and its register file in RAM16); Gowin's 632 registers for T80 against the open flow's 411 are explained (F2: block-RAM inference makes GowinSynthesis retime about 350 signals into extra flops; read through Yosys-made Verilog the same T80 is 2,353 logic cells, 409 registers, no block RAM; `fpga/figures/cores.md`, "Register gap"). **Budget with Gowin's figures** (Gowin builds the board), as logic cells = LUT + ALU + 6 x RAM16, and count the block RAM.

**Design budget (derived from V figures plus guesses; C or I where guessed), logic cells, Gowin figures.**

| Item | Logic cells | Mark |
|---|---|---|
| T80 (plain, plus 1 block RAM) | 2,472 | V |
| Two AYs (JT49 x2, less wrapper) | about 780 | V (less an estimated wrapper) |
| SDRAM controller (NextNano, in the design) | 571 | V |
| DVI video-only encoder | about 250 | I (guess) |
| Matrix keyboard | about 50 | I (guess) |
| Stock SCLD and arbiter | 900 to 1,400 | I (guess) |
| **Stock base** | **about 5,000 to 5,500** | C |
| Room at 85% of slices (about 14,400) | about 9,000 left | C |
| Study's guessed blocks (SCLD 2, sprites at NextNano's size, engine, DMA at NextNano's 603, doors, registers, storage) | about 6,000 to 8,800 | I |
| **Spare** | **0 to 3,000** | C |
| Ray and FILL items (`STUDY_RAY_AND_FILL.md`) | 1,800 to 3,200 (guess) | I: use the spare at the middle estimate, go over at the high end |
| HDMI audio (Spirkov's packet encoder; excluded by licence) | about 550 | V; a replacement is unmeasured |

Block RAM: our estimate about 28 blocks plus 1 for T80's pROM = **29**; the study's 9 more gives **38**, leaving 8 of 46 (C). Multipliers: 48, not a constraint. Timing: a single full-cycle 28 MHz clock has room; the risk is the 112.5 to 141 MHz SDRAM and DVI clocks (NextNano's SDRAM clock had 1.6 ns slack; the standalone controller met 112.5 MHz by about 5%).

**The Z80 core costs about a fifth of the machine** (I). The engine and the rest of SCLD 2 together cost more than the
CPU.

### 4.2 Which boards fit
All I, from memory. LUT and RAM counts should be checked against the makers' tables before any purchase.

| Family (example board) | LUTs | Block RAM | RAM on the board | Verdict |
|---|---|---|---|---|
| iCE40 UP5K | 5,280 | 120 kbit, plus 1 Mbit single-port | none | **no**: too small by half; too slow for 28 MHz and for DVI bits |
| Gowin GW1NR-9 (Tang Nano 9K) | 8,640 | 468 kbit | PSRAM in the package | **no**: below the low estimate once routed; PSRAM |
| ECP5 LFE5U-12 | 12,000 | 1,008 kbit | by board | borderline: fits only the low estimate |
| **Gowin GW2AR-18 (Tang Nano 20K)** | 20,736 | 828 kbit | 8 MB SDRAM in the package; HDMI and SD sockets | **fits as a first prototype**; SDRAM means waits at 4x and 8x |
| **ECP5 LFE5U-25 (ULX3S, Colorlight)** | 24,000 | 1,008 kbit | SDRAM on those boards | **fits**; open tools; for no waits it needs a board with SRAM |
| Gowin GW5A-25 (Tang Primer 25K) | 23,040 | 1,008 kbit | none; plug-in modules | fits; RAM on a plug-in is slow wiring |
| **Artix-7 35T** | 20,800 (6-input, worth more) | 1,800 kbit | by board (often DDR3) | **fits with the most margin**; the 15T is borderline |
| Cyclone IV EP4CE22 | 22,000 | 608 kbit | by board (often SDRAM) | fits |
| GW5AT-60, Cyclone V 5CSEBA6 | 60,000 and up | plenty | by board | fits; the review named these (`FEASIBILITY_REVIEW.md:23`, V) because it kept ROMs and more on the chip |

The review found the GW2AR-18 too small **for on-chip memory** (`FEASIBILITY_REVIEW.md:23`, V). With ROM images and
all RAM outside, the on-chip need drops to 388 kbit of its 828 (C). Whether the stock machine's whole 48K and ROMs
could sit in block RAM there, so that only added memory waits: 388 + 262 (32K) + 197 (24K ROM) = 847 kbit, just over
828 (C). **No.**

**No common hobby board carries a 4 MB, 16-bit, 10 ns SRAM** (I). So the no-wait machine needs its own board, or a
carrier board under an FPGA module. At 17.7 ns a cycle the RAM cannot hang on a pin-header cable (I).

**Pins (C, I):** RAM 42, DVI 8, helper link 8, audio 2, tape 2, two joysticks 10, clock and reset 3, spare pins 8:
about 85. VGA adds 14. A cartridge socket would add 40 or more. Whether cartridges are wanted is open
(`GROUP_SPEC_SUMMARY.md` section 8, V).

**Checked 2026-12-06 (`FPGA_BOARD_CHECK.md`, with sources):** first prototype **Tang Nano 20K**
([Amazon, pins soldered](https://www.amazon.com/Tang-Nano-20K-Development-Computer/dp/B0GCVFLFPP), US price not
checked; [Sipeed's store](https://sipeed.aliexpress.com/store/911876460)). Its LUT and block RAM figures above held.
Its SDRAM is 32 bits wide. No ULX3S 25F was found on sale. Exact 28.224 MHz needs both PLLs (one gives 28.200 MHz).
Its onboard BL616 can host a USB keyboard with community firmware, so no helper is needed for that alone. The
shopping list is in that file.

### 4.3 A two-stage path (I)
1. **A bought board with SDRAM and HDMI** (Tang Nano 20K class). Proves the output timing on real monitors, the Z80 core,
   stock timing, doors, SCLD 2. Runs 1x and 2x without waits. 4x and 8x either wait or are left off.
2. **A board with the 16-bit SRAM.** Proves no waits at 4x and 8x.

### 4.4 The helper
V: an outside microcontroller is the owner's recommended choice (`STORAGE.md:83`); RP2350 or ESP32 are named
(`GROUP_SPEC_SUMMARY.md:83-85`). The rest is I, from memory.

| | RP2350 | ESP32-S3 module with PSRAM |
|---|---|---|
| RAM for `m:` | 520K on the chip; 1 MB needs an added QSPI PSRAM (V `STORAGE.md:191` says the same, as I) | 8 MB PSRAM in the module |
| Wi-Fi for `*fetch` | only the W board | built in |
| USB keyboard | host mode, yes | host mode, yes |
| SD card | SPI | SPI or SD mode |
| Known to the group | the TS-Pico uses it (V) | |

Either can do the job. The link is SPI with the FPGA as the slave, plus a "ready" line each way (I). At 10 MHz a
256-byte piece crosses in 0.2 ms (C: 2,048 bits / 10 MHz). The simulator's invented busy time for a piece is 1,500 T
= 0.43 ms (C from `STORAGE.md:78`, V). SD cards can stall for 100 ms or more on a write (I). The registers allow that:
BUSY covers it (V `STORAGE.md:29-30`). The simulator's 28 frames for a 48K `SAVE` is 105 KB/s (C from
`GROUP_SPEC_SUMMARY.md:90`, V); plausible over SPI, **not measured on any card**.

## 5. Risks and unknowns, ranked

| # | Risk or unknown | Why it ranks here | What would settle it |
|---|---|---|---|
| 1 | **RAM timing at 8x, and two slots a tick.** The 23 ns fetch path and the 17.7 ns slot are estimates | the whole "never delayed" promise and the engine's speed rest on it | first, in the simulator: a slot counter per line using the section 2.5 costs, run over the demos and the program set, to see real demand, not the bound. Then on hardware: a RAM tester at 28.224 and 56.448 MHz with the Z80 core fetching at 8x beside a display fetch |
| 2 | **Do monitors accept 896 x 524 at 60.11 Hz?** | if many refuse, a frame buffer is needed, which adds RAM traffic and logic | a test-pattern design on any cheap HDMI FPGA board, tried on as many screens as can be found, as 640 x 480 and as 720 x 480. Needs nothing else from this study. The cheapest hardware experiment there is |
| 3 | **The open Z80 core: accuracy and speed.** Undocumented flags, interrupt timing, WAIT and the M1 signals the doors need; 28.224 MHz on the chosen FPGA | a wrong core breaks "stock at power-on" silently | software only: run the core in an HDL simulator against the project's own Z80 test vectors and the ROM comparison cases. Then synthesise the core alone with free tools for a speed figure |
| 4 | **The engine and watch as hardware.** Their behaviour is defined by 1,139 lines of JavaScript (`core/scld2.js`), with rules that assume instant work | largest invented block; most likely to differ from the simulator in corner cases | write it in HDL and run it in an HDL simulator against `core/scld2.js`, command by command, using the existing chip tests as inputs |
| 5 | **No ready board with the right SRAM** | decides whether stage 2 is a custom board | a board survey with datasheets open. This study did not do one |
| 6 | **Logic size**, good to a factor of about 1.5 | decides 12K against 25K parts | synthesise the Z80 core, an AY and a first engine; the rest scales from those |
| 7 | **The helper link:** mailbox handshake, buffer ownership, SD stalls, firmware and its licence (`STORAGE.md:95-101`, V) | not designed at all, but slow and forgiving | design the mailbox on paper; then a helper board on a PC's serial port pretending to be the FPGA side |
| 8 | **Stock timing in hardware:** where the contention pattern starts, the interrupt during `DI` (`ACCURACY.md:18`, unknown, V) | already unknown in the simulator; the FPGA inherits the same model | the project's probes on a real 2068, as before |
| 9 | **Speed changes and the slow door:** the tag read with the opcode may apply a few ticks later than the simulator's (3.6; the lining-up rule is settled as I) | small, but touches stock timing loops | `core/bus.js` and `core/slow-door.js` are what the simulator does; measure the first and last instruction of a range in the FPGA |
| 10 | **Sound out, tape in, cartridge slot, printer** | not designed; none blocks the rest | decide what the box has |

**Not checked by this study:** any datasheet; any synthesis; any board's stock or price; `core/contention.js`,
`core/bus.js`, `core/machine.js`, `core/mapper.js`, `core/command-hw.js` beyond their constants; the project tests.

## 6. Hard or wasteful in hardware: suggestions for the owner
**Every item is a suggestion, not a decision.**

### 6.1 The sprite line buffer and the touch rule
The simulator flags "touched the picture" for every drawn pixel of every sprite on the line, **also where another
sprite hides it** (V `core/scld2.js:489-498`: the test of `underColour` runs for each sprite n). The FPGA note keeps
"the sprite number of each pixel (6 bits)" (V `COMMANDS.md:141`). One number per pixel remembers only the top sprite,
so a hidden sprite's touch would be lost.
- **Suggestion A:** keep a 16-bit mask per pixel, one bit for each of the line's 16 sprites, beside the top colour:
  24 bits a pixel, 512 pixels, about 12 kbit a line (C). Then: picture touch = every sprite in the mask where the
  picture is not `$63`; sprite touch = every sprite in the mask where two or more bits are set. That gives the
  simulator's answers (I, by reading the loop; not tested).
- **Suggestion B:** change the rule so that only the visible sprite touches the picture. Simpler, but it changes
  built behaviour.
- Also already noted: the chip checks pixels as shown, the simulator at the frame's end (V `COMMANDS.md:141`).

### 6.2 The engine's speed is fixed in pixels; hardware works in RAM slots
**Built (2026-12-05, 8.1 A).** The simulator charges the RAM slots each command takes at 14 million a second, in every mode and at every CPU
speed (V `core/scld2.js` `SLOT_RATE`; it charged 28 and 14 million pixels a second before). In hardware:
- 16-colour modes move twice the pixels per slot.
- The engine slows when the display, sprites and CPU are busy (2.5).
- **Suggestion:** state the engine's rate as "about one RAM word per two ticks when the RAM is free", and have the
  simulator charge by words. Or leave it, and say plainly that engine time differs between the three forms.
  **Decided and built: 8.1 A (the simulator charges words, at one rate).**

### 6.3 The watch redraw is charged in the simulator (built 2026-12-05, 8.2 A)
V `core/scld2.js` `viewCell`/`settleWatch`; `SCLD2_REGISTERS.md` (engine time). In hardware a marked cell in modes 5-6 is 128 word writes, and
a whole stock screen 98,304: 96 lines of free slots, about 6 ms, at best (C: 768 x 128 / 1,024 a line). Marked cells
are redrawn "before any command" (V `SCLD2_REGISTERS.md:136`), so **a command can wait several milliseconds for the
watch first**. The simulator now shows that (8.2 A).
- **Suggestion A:** charge the watch in the simulator at the engine's write rate. **Decided and built: 8.2 A.**
- **Suggestion B:** redraw only the marked cells that the command is about to touch, and leave the rest for the
  once-a-frame pass. The engine already looks up each cell in the covered map; the mark is one more bit (I).

### 6.4 Cell records take 38% of the block RAM
147 of 388 kbit (C, 2.2). Fine on a 25K part. On a small part they could move to the kept video banks 56-63 (V
`SCLD2_REGISTERS.md:218`). The display would then fetch them, which adds traffic in a line that has FLASH (I).
- **Suggestion:** keep them in block RAM; note the fallback.

### 6.5 Engine rate at 8x
With one slot a tick the engine can fall to half its rate (2.5).
- **Suggestion:** accept it. It only shows when an 8x program touches memory every cycle during a mode 6 picture
  with 16 sprites a line. The other route, two slots a tick, is risk 1.

### 6.6 Where `m:` lives
The owner decided: in the helper (V `STORAGE.md:191`). A 4 MB RAM chip has about 1.5 MB free (C, 2.1), enough for the
1 MB cap. Using it would save the helper's PSRAM, but the helper would need a path to the FPGA's RAM, which is not
planned (V `STORAGE.md:101`) and would be slower to design.
- **Suggestion:** keep the decision. Choose a helper that has PSRAM.

### 6.7 The video window's bank add
`$E0-$E5` show video banks `$48` to `$48`+5 (V `SCLD2_REGISTERS.md:195`). An adder in the CPU's address path costs
time at 8x.
- **Suggestion (inside the FPGA only, nothing a program sees):** work out the six bank numbers when `$48` is written
  and store them.

### 6.8 About 30 port writes per window letter
V `SCLD2_REGISTERS.md:434-436`: a message port `$6F` would make it one block, and needs the owner's yes. Hardware
does not care either way. It is listed because the FPGA note raised it.

### 6.9 Things that looked hard and are not (I)
- Doors: about 60 comparators, about 300 LUTs. The read comparator and the data-bus latch for arming (`COMMANDS.md:76,
  118`, V) are ordinary.
- "A letter coming" needs the byte a write replaces (`core/scld2.js:58`, V): block RAM gives the old byte on the same
  cycle as the write.
- The view offset: two counters that wrap. An odd x offset in 256 colours costs one more word a line.
- The line-39 latch, the frame and line counters, two pictures (+24 on the bank number): a few registers each.
- Two-byte bank numbers: only as many bits as there is RAM need be built.

## 7. What a first experiment list looks like (I)
In order of cost:
1. The slot counter in the simulator (risk 1, first half). No hardware. **Done: 2.8.**
2. The Z80 core against the project's vectors in an HDL simulator (risk 3). No hardware.
3. A test pattern at 896 x 524 on a bought HDMI FPGA board, on several screens (risk 2).
4. Stock 2068 on that board from SDRAM at 1x: boot to the copyright screen, then the program set.
5. SCLD 2 display and engine on that board; compare with `core/scld2.js`.
6. The SRAM board, 8x, two slots a tick (risk 1, second half).

The review's own list (`FEASIBILITY_REVIEW.md:38-39`, V) has the same items; this adds the order and the split between
no-hardware and hardware steps.

## 8. Decisions on the engine's time (owner, 2026-12-05: A and A)
Two changes to how the simulator charges the engine's time, written from the slot counter's numbers (2.8). **The owner chose A for both (2026-12-05); built in the commits that follow this note.**
Both are about the simulator's TIME model, which programs see through the engine's busy bit and the waits on its registers.
Each is a decision for the owner (it changes numbers that docs, demos and speed tests quote). The marks are as in 2.8: slots are
V in the simulator; what a real RAM would give is C and I.

### 8.1 Charge the drawing engine in RAM slots, not pixels a second
**Decided (owner, 2026-12-05): A.** Time model: V in the simulator; C and I for hardware.
**Built (2026-12-05, V):** the chip keeps its own always-on tally of the counter's rules and charges `ceil(slots x 2.016)` ticks (`core/scld2.js` `SLOT_RATE`; `tests/engine-time.mjs`); the slot counter stays a separate, off-by-default measurement that agrees with it. Not built or measured on hardware: whether real RAM gives the engine 14 million slots a second in the worst corner stays C and I (2.8); nothing is designed in an FPGA. Not tried on a Pi 400. The text below is the proposal as written; the table's times are what the simulator now does.

**Recommendation: charge each command by the slots it takes (the counter's rules), at one fixed rate of 14 million slots a
second (2.016 ticks a slot, 889 a 2068 line), the same for every mode and CPU speed.** The 14 million is today's copy rate,
moved from pixels to slots, so a 256-colour copy takes exactly the time it takes now; fills and the 16-colour modes become faster,
as the hardware would be, and the number does not move with the display, the sprites or the CPU. It is also a rate the
FPGA can always meet at two slots a tick, and at one slot a tick in every case but the worst corner (mode 6, 16 sprites, a loop
of memory accesses at 4x or 8x: 84% and 53% of it on that line, 83% over a frame at 8x; 2.8). Say so in the docs, as 6.2 suggests.

What changes (V, from the counter; the times are slots x 2.016 ticks):

| Command | Today (pixels at 14 M a second) | Proposed |
|---|---|---|
| Full-screen fill, mode 6 (196,608 pixels) | 14.0 ms | 98,304 slots: 7.0 ms |
| Full-screen fill, mode 2 (49,152 pixels) | 3.5 ms | 24,576 slots: 1.8 ms |
| Full-screen fill, mode 5 (16 colours) | 14.0 ms | 49,152 slots: 3.5 ms |
| Full-screen copy, mode 6 | 14.0 ms | 196,608 slots: 14.0 ms (unchanged) |
| Full-screen copy, mode 5 | 14.0 ms | 98,304 slots: 7.0 ms |
| A letter, mode 2 / mode 5 / with OVER in mode 2 | 4.6 us | 32 / 16 / 64 slots: 2.3 / 1.1 / 4.6 us |

The choices:
- **A (recommended): slots at a fixed rate.** Cost: the counting rules (the hooks already in `core/scld2.js` for the counter; about 25 lines, I) become the simulator's own and always run; the cost is one addition a fill or copy line and a few for a
  pixel, no wrapped bus. Programs' timing stays the same in every mode and at every CPU speed, so demos and tests stay
  repeatable. Unknown: how many speed numbers in `STATUS.md`, `COMMANDS.md` and the speed tests move (every fill, every 16-colour
  command, every letter): it is found by running the suite after the change, and has not been counted. Not tried on a Pi 400.
- **B: slots at the rate the RAM would give, line by line** (display, sprites and the processor taken off 1,792 first).
  It is the hardware's own behaviour and shows the corner above. Cost: the counter always on, the bus wrapped always (a test and an
  addition on every memory access, which slows the core), the engine's time then depends on mode, sprites and CPU speed, so the
  same program takes different times on the same machine in different modes, and speed tests need a mode and a speed in
  their names. It models arbitration the study has only designed on paper (2.6, I). Not recommended before the FPGA design is
  measured.
- **C: leave pixels a second**, and say plainly (6.2) that the engine's time differs between the three forms. Cost: nothing now;
  16-colour modes and fills stay slower than hardware, and the simulator cannot be used to size the RAM.

### 8.2 Charge the watch redraw
**Decided (owner, 2026-12-05): A.** Time model: V in the simulator; C and I for hardware.
**Built (2026-12-05, V):** each cell the watch draws adds 16/32/32/64/64/128 slots, charged once per batch as engine busy time (`settleWatch`); a mode write, view change or watch-on leaves the engine busy for the whole stock-view redraw (the owner kept this). Not measured on hardware: the real arbitration between the watch's writes, the display and the CPU (C and I). Not tried on a Pi 400.

**Recommendation: charge it as engine work in the same slots (8.1 A), counted by marked cell: a cell takes 16, 32, 32, 64, 64
or 128 slots in modes 1 to 6, and the time is added to the engine's busy time when the cells are drawn (before a command, or at
the frame's flush).** The simulator draws the watched cells for nothing today (`core/scld2.js:29-30`, `SCLD2_REGISTERS.md:129-135`),
while the register document says marked cells are redrawn "before any command".

What it costs, measured (V): redrawing the whole stock screen is 24,576 slots in mode 2 and 98,304 in mode 6 (a machine-code loop that
rewrites all of `$4000-$5AFF` every frame: 24,576 and 98,304 slots a frame at 8x; 18,842 and 75,366 at 1x, where one `LDIR` of the
screen takes 2.5 frames). At 889 slots a line that is 27.6 lines (1.8 ms) in mode 2 and 110.6 lines (7.0 ms, 42% of a frame)
in mode 6. A program that changes 20 cells a frame costs 640 slots in mode 2 and 2,560 in mode 6: 0.04 and 0.18 ms. So only
programs that rewrite most of the screen are touched, and they would now find the engine busy for up to 7 ms after the rewrite.
A `CLS` in mode 2 redraws all 768 cells too (the chip fills each cell): 24,576 slots, 1.8 ms.

The choices:
- **A (recommended): charge marked cells at the same rate.** Cost: the cell count is known (the marked and held lists); one
  addition when cells are drawn. A command that follows a big rewrite waits (up to 7 ms in mode 6), as the hardware's engine
  would. Visible effects: programs using the watch in modes 3-6 with commands will run slower after whole-screen rewrites;
  `waits` in the chip's statistics rise. Unknown: which demos or tests rewrite the whole stock screen and then use `*` commands
  (not searched). If 8.1 is not accepted, charge each marked cell by its pixels at today's 14 million a second instead
  (mode 6: 256 pixels a cell x 768 cells = 196,608 pixels, 14 ms for the whole screen).
- **B: redraw only the cells the command is about to touch** (6.3 B) and leave the rest for the frame's pass. Charges less and
  waits less, but a program can see a picture that is not up to date inside a command's window, which is a behaviour change, and the
  engine needs a bit a cell for "touched by this command" (I, not designed).
- **C: leave it free**, and write in `SCLD2_REGISTERS.md` that the watch costs no time in the simulator and up to 7 ms on an
  FPGA. Cost: nothing now; a program tuned to the simulator may stall on hardware.
