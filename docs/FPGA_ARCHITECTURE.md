# The FPGA machine: a whole-machine architecture study

Written 2026-12-04 by an agent, at the owner's request. **A study, not a design.** No HDL was written, nothing was
synthesised, no datasheet was read in full, no board was used. **Nothing here is designed or measured** unless a line
says so. Not tried on a Pi 400. The main session has not rechecked it.

Marks on every claim:
- **V** read in a file of this project (file:line) or the Technical Manual (`TM:line`,
  `~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`).
- **C** computed here. The arithmetic is shown. Script: `/tmp/claude-1000/s/937163864982/scratchpad/fpga/calc.mjs`.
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
   |       |             $20-$2F keyboard  $30-$37 doors  $40-$7F SCLD 2  $80-$9F second AY      |
   |       |             $A0-$BF pins, clock  $C0-$CF storage  $D0-$DF network                   |
   |       v                                                                                     |
   |  stock pixels --> +--------------------------------------+                                  |
   |  SCLD 2 pixels -> | line buffers (two lines in, two out) |--> FLASH swap --> sprite mix     |
   |  sprite line ---> | sprite line buffer (colour + mask)   |    --> palette 256 x 24 bits     |
   |                   +--------------------------------------+    --> DVI encoder / VGA DAC     |
   |                                                                                             |
   |  AY 1 (stock, joystick port) + AY 2 ($80-$9F) + beeper --> sigma-delta audio                |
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
| Two AYs | stock AY at 1.764 MHz; a second at `$80-$9F`, each register its own | TM:425 (V); `MACHINE_PLAN.md:419-422` (V) | second AY not built in the simulator (`core/config.js:26`, V) |
| Keyboard | stock matrix plus new keys at `$20-$23` | `HARDWARE_CONTROL.md:61` (V) | not designed |
| Video out | two output lines per 2068 line | `FEASIBILITY_REVIEW.md:24-26` (V) | not designed |
| DMA | block copies without the CPU | `MACHINE_PLAN.md:28` (V) | planned, deferred; not in the simulator |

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

**Engine (C).** Invented rates: fill 28 million pixels a second, copy 14 million (`core/scld2.js:111`, V). In 256
colours a copy reads 14 MB/s and writes 14 MB/s: 28 MB/s. A fill writes 28 MB/s. In 16 colours both are half.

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
5. **DMA**, when designed, takes the CPU's slots while it holds the CPU. No new demand.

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
- **The line-39 latch:** shown picture, view offset, `$62`, `$63`, `$64` bit 0, and the sprite records if "go" is set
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
  **Unknown:** how the T-state grid lines up again with the video T-state when the speed changes. Not studied here.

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

## 4. FPGA sizing

### 4.1 Logic, block by block
All I. In 4-input LUTs. From memory of published core sizes and from counting registers, adders and comparators in
the notes. **Expect to be wrong by half either way.** Nothing was synthesised.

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
| DMA (planned) | 300 to 500 | not designed |
| Pins, later I2C, SPI, serial | 200 to 600 | not designed |
| **Sum** | **about 9,000 to 14,000** | middle about 11,500 |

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
| 9 | **Speed changes and the slow door:** how T-states line up with video T-states again | small, but touches stock timing loops | read `core/machine.js` and `core/bus.js` for what the simulator does; copy it |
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
The simulator charges 28 million pixels a second for fills and 14 million for copies, in every mode and at every CPU
speed (V `core/scld2.js:111`). In hardware:
- 16-colour modes move twice the pixels per slot.
- The engine slows when the display, sprites and CPU are busy (2.5).
- **Suggestion:** state the engine's rate as "about one RAM word per two ticks when the RAM is free", and have the
  simulator charge by words. Or leave it, and say plainly that engine time differs between the three forms.

### 6.3 The watch redraw costs nothing in the simulator
V `core/scld2.js:29-30`; `SCLD2_REGISTERS.md:129-135`. In hardware a marked cell in modes 5-6 is 128 word writes, and
a whole stock screen 98,304: 96 lines of free slots, about 6 ms, at best (C: 768 x 128 / 1,024 a line). Marked cells
are redrawn "before any command" (V `SCLD2_REGISTERS.md:136`), so **a command can wait several milliseconds for the
watch first**. The simulator shows none of that.
- **Suggestion A:** charge the watch in the simulator at the engine's write rate.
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
1. The slot counter in the simulator (risk 1, first half). No hardware.
2. The Z80 core against the project's vectors in an HDL simulator (risk 3). No hardware.
3. A test pattern at 896 x 524 on a bought HDMI FPGA board, on several screens (risk 2).
4. Stock 2068 on that board from SDRAM at 1x: boot to the copyright screen, then the program set.
5. SCLD 2 display and engine on that board; compare with `core/scld2.js`.
6. The SRAM board, 8x, two slots a tick (risk 1, second half).

The review's own list (`FEASIBILITY_REVIEW.md:38-39`, V) has the same items; this adds the order and the split between
no-hardware and hardware steps.
