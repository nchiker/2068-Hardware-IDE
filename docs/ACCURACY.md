# Accuracy: who says what (spike D, 2026-11-28)

**Labels:** *documented* = the Technical Manual says it. *Emulator consensus* = emulators agree, manual silent or
vague. *Unknown* = not established. *Measured* = seen on the owner's
TS2068. **The first measurement (next section) overrides the emulator columns where they differ.**

Sources read in code: TSRun (`machine.js`, `z80.js`), Fuse 1.9.1 and libspectrum (`~/fuse-build`,
`~/libspectrum-build`), ZEsarUX 13.0 (`~/zesarux-source`). Gathered by a research agent; the Fuse frame table,
Fuse delay table, ZEsarUX's "same as 48K" comment and the manual's clock text were spot-checked. No emulator
was run for this table.

| Fact | Manual | TSRun | Fuse | ZEsarUX | Our default | Label |
|---|---|---|---|---|---|---|
| CPU clock | 14.112 / 4 = 3.528 MHz | same | same | - | 3.528 MHz | documented |
| Frame | 896 master ticks a line (224 T), 262 lines, 60.1145 Hz | 58,688 T | 58,688 T | **69,888 T** (312 lines) | 58,688 T | documented (T per frame is derived) |
| First screen pixel | not found | T 8,992 (fitted) | T 9,169 | not compared | 8,992, as TSRun so pictures match | **unknown** |
| Interrupt, when | "during vertical blanking" | frame start | frame start | its own frame end | frame start | emulator consensus |
| Interrupt during `DI` | not found | lost | taken if enabled within 32 T | lost | held 32 T (as Fuse); lost at once (as TSRun) in the comparison test | **unknown** |
| `$FF` bit 6 stops the interrupt | yes | yes | yes | yes | yes | documented |
| Contention, where | CPU use of the 16K display RAM while video needs it | none | `$4000-$7FFF` (also paged-in DOCK/EXROM there), all cycles | `$4000-$7FFF`; ordinary data reads appear **not** delayed | `$4000-$7FFF` | documented (area); detail unknown |
| Contention, pattern | CPU clock held until video finishes; no pattern given | none | 6,5,4,3,2,1,0,0 | 48K pattern, marked "TODO" in its source | `6,5,4,3,2,1,0,0` (below) | measured (start in the frame unknown) |
| Contention on DOCK/EXROM mapped at `$4000-$7FFF` | not checked for this | none | delayed (called a bug by ts2068-p4) | delayed, by address (per ts2068-p4) | delayed | measured (EXROM, empty DOCK) |
| Reading `$FF` | only implied by sample code | last write | last write ("TODO: check") | last write, normally | last write | measured (values `$00`, `$80`) |
| Floating bus | not found | none (`$FF`) | none | none | none | emulator consensus |
| AY clock | 14.112 / 8 = 1.764 MHz | 1.764 | 1.764 | 1.7734 | 1.764 | documented |
| AY envelope | 16 levels, 256 x EP AY clocks a period (TM 2.1.6: 16-level D/A; the period is datasheet arithmetic) | - | - | - | 16 steps of 16 x EP clocks in `ay.js`; the FPGA's JT49 (32 steps, a YM2149) is cut to 16 by one patch (F-40) and matches `ay.js` sample for sample at EP 4 | documented (levels); computed (timing) |
| AY ports, joystick | `$F5`, `$F6`; joysticks on register 14, A8/A9 pick the stick | same | same | joystick not found (from notes) | per manual | documented |

## Measured on a real TS2068 (2026-11-28)
ts2068-p4's `q10probe`, one machine, one run, read from a photo (`measurements/q10-2026-11-28-screen.jpg`,
numbers in the `.json`; check with `python3 measurements/compare.py`). Every row matched within 1 count.

| Finding | Evidence | Label |
|---|---|---|
| Frame is 58,688 T-states | reference and 50-frame counts identical to the no-contention values | measured (the rate in Hz was not) |
| HOME RAM delay has the `6,5,4,3,2,1,0,0` amount and shape | read at `$4000`, `$7FFF`, write `$5AFF` | measured |
| Same with code running from screen RAM (fetches and the rest) | `X5A` row | measured |
| EXROM and **empty** DOCK paged at `$4000` are delayed **like HOME** | `EXR`, `DCK` rows equal `R40`; confirmed by the paging probe below | measured; **contradicts** the statement below |
| Port reads are delayed the same for low byte `$FB`, `$FE`, `$FF`, `$F4` | all four equal the model's "ULA port" rows, for high byte `$80` and `$40` | measured; **differs from Fuse** for `$FB` |
| No snow with I = `$40` | owner watched; saw none | measured |

### Paging probe (ours, `probes/paging.asm`; same day, no cartridge)
`measurements/paging-2026-11-28.*`. In the same paged state that was timed:

| | Bytes at `$4000` (same before and after) | `$F4`, `$FF` read back | Write reached HOME | Counts (3 loops, 8 frames) |
|---|---|---|---|---|
| `$8000` reference | - | - | - | 10419, 9976, 9193 |
| HOME | marker | `00`, `00` | yes (control) | 10196, 9823, 8975 |
| EXROM | `F3 18 46 FF...`, the stock EXROM file's start; same through chunk 6 | `04`, `80` | no | 10196, 9823, 8975 |
| DOCK, empty | `B6` x 8 | `04`, `00` | no | 10196, 9823, 8975 |

So the banks **were** switched in while timed, and both were delayed exactly as much as HOME RAM. This also shows
that `$F4` and `$FF` read back the last value written (for the values tried), and that this EXROM appears in chunk
2 and chunk 6. The empty DOCK read `B6`, **not** `$FF` as TSRun and our spike return; why is not known, and one
reading does not show it is always `B6`. The HOME and bank counts equal the ones the spike gave with a
`6,5,4,3,2,1,0,0` delay by address (its 8000 row differed by one in one loop in that setup).

Limits: one machine. A DOCK with a cartridge fitted (ROM or RAM) was not tested. Counts are averages over many
phases: they do **not** pin down the first delayed T-state. Not tested: port writes, ports `$F5`/`$F6`, interrupt
during `DI`.

### Second machine (same day; stock, per the owner)
- **Timing probe (`q10probe`):** same values as machine 1 as far as read; screen moire blurs a few digits in the
  last column, and no readable digit differs. No snow.
- **Paging probe:** all twelve counts identical to machine 1; same port read-back and write results. EXROM
  `SWITCHED`, slow. DOCK slow, but its bytes were unstable (`F7 F7 F6 F7...`, changed after timing), so the probe
  said `SWITCH NOT SHOWN`; the write did not reach HOME and `$F4` read `04`, which indicate it was switched.
- **Second run** (powered off in between): all counts, port read-back and write results the same. DOCK read a
  stable `F7` x 8, so both banks said `SWITCHED`, `TIMES LIKE 4000 (SLOW)`.
- **Open, repeatable:** on this machine the EXROM read through chunk 2 gave `F3 B8 F6 FF...` in **both** runs,
  while the same runs read `F3 18 46 FF...` through chunk 6, which matches the ROM file and machine 1 (both
  chunks). The wrong bytes differ only by extra 1 bits (`18`->`B8`, `46`->`F6`). Cause unknown; only the first
  8 bytes were looked at. Do not model it.

So the delay results are **reproduced on two machines**. What a bank returns when read at `$4000` is **not** the
same on both.

Limits for both: stock machines, no cartridge.

### Port check (ours, `probes/ports.asm`; 2026-12-01, both machines, nothing plugged in)
Data: `measurements/ports-2026-12-01.json` (from the owner's photos of the screen). Control (the sound chip stores
what is written): 4 of 4 on both, so the test can see a store. No border or sound change on either (owner). Which
run was machine 1 and which machine 2 was not recorded: "A" and "B" here.
- **`$2F`, both:** reads `$FF` with high bytes `$00`, `$40`, `$80`, `$FF`; nothing written read back (0 of 4); `$F4`,
  `$FF`, a sound register and memory unchanged. Nothing answers or reacts. **Measured.**
- **`$27`:** nothing stored and writes harmless on both. Reads: **machine A `$7F $7F $7F $FF`** (bit 7 low unless
  the high byte is `$FF`), **machine B `$FF` x 4**. So the bit-7 pull is that one machine's, not the design's (cause
  unknown; the machines already differed on EXROM reads, above). **Not modelled:** our stock machine reads `$FF`, as
  machine B.

### Port check 2: spare candidates `$37` and `$6F` (2026-12-01)
Same probe, other ports (`node probes/build.mjs ports2`; data `measurements/ports2-2026-12-01.json`). Kept in reserve,
for example for a message port of its own (speed). **Machine B (presumably):** control 4 of 4; both read `$FF` x 4,
store nothing, disturb nothing; no border or sound change. **Machine A:** `$37` reads `$7F $7F $7F $FF` (as its
`$27`), `$6F` reads `$FF` x 4; nothing stored or disturbed; no border or sound change.
**Pattern (machine A only):** reads of `$27` and `$37` (address bit 3 = 0) get data bit 7 low unless the high byte is
`$FF`; `$2F` and `$6F` (bit 3 = 1) are clean. The high-byte dependence is like keyboard row selection. A fault or
modification in that machine is a guess, not shown. **`$2F` and `$6F` are clean on both machines.**

## Outside source: ts2068-p4
[timex-sinclair-projects/ts2068-p4](https://github.com/timex-sinclair-projects/ts2068-p4) (read 2026-11-28; a TS2068
on an ESP32-P4; GPL-2.0-or-later, so **no code is copied here**). Its `PLAN.md` reports, as statements by David
Anderson (TS-Pico developer), not as measurements:
- only HOME RAM `$4000-$7FFF` goes through the SCLD; DOCK, EXROM and other banks are not delayed even there;
- the SCLD stops the Z80 clock outright, and the 2068 shows no "snow";
- Fuse is wrong to delay DOCK and EXROM; ZEsarUX's pattern is copied from the 48K, so the two agreeing proves nothing.

Its `test/basic/q10probe.asm` measures contention, port delays, DOCK/EXROM delay, frame length and snow on a real
machine, and shows the counts on screen. Its notes (2026-10-31) say **not yet run on hardware**; no later result
was seen. On our spike machine with contention off, its REF and FRM counts equal the numbers in its
`docs/NOTES.md` exactly (loaded from audio; 58,688 T per frame), and every "lost" row is 0, as expected.

## Contention models
**Default: "measured"** (from the section above).
- Memory: any access or internal cycle with an address in `$4000-$7FFF`, whatever bank is mapped there (EXROM and empty DOCK
  checked; a fitted cartridge not). In each of the 192 screen lines, for 128 T, delay by position mod 8: `6,5,4,3,2,1,0,0`.
- Port reads: every tested port behaves as the 48K-style "ULA port": high byte outside `$40-$7F`: 1 T free,
  then delayed, then 3 T; high byte inside: delayed, 1 T, delayed, 3 T. Untested ports and writes: assume the same.
- First delayed T: **8,991**, which lines up with the picture starting at 8,992 (Fuse uses 9,168). **Not
  measured, and these probes cannot measure it:** all 220 values from 8,967 to 9,186 gave both probes' numbers
  within 1 of machine 1, none matched all of them, and the closest (2 of 128 `q10probe` numbers differ) are far
  apart (9,009; 9,123-9,125; 9,157). `node tests/hardware-probes.mjs <q10probe.tap> --sweep`.
- At a faster CPU clock the CPU waits for the same free slot of the unchanged video chip. **Our assumption:** no
  such machine exists.

**How well "measured" reproduces the real machine** (`tests/hardware-probes.mjs`, `core/machine.js`): paging
probe 9 of 12 counts exact and the other 3 off by 1; `q10probe` 110 of 128 numbers exact and the other 18 off
by 1.

**Stock-machine choices that are not measured:** the interrupt request lasts 32 T (Fuse); the tape input reads 1
with nothing plugged in, and any even port reads the keyboard and sets the border (as TSRun); the sound chip's
registers are all 0 after reset (our reading of the AY datasheet; TSRun starts the mixer at `$3F`); an empty DOCK
reads `$FF` (real machines gave `$B6` and `$F7`).

Also offered: **None** (as TSRun) and **Fuse** (differs from "measured" in which ports are delayed). The earlier
guess derived from the manual (`2,1,0,0`) is **dropped**: it does not match the machine.

## Invented hardware: none of this is documented, measured or consensus
- **The mouse, ports `$FBDF` (x), `$FFDF` (y), `$FADF` (buttons)** (`core/mouse.js`, `MOUSE_BORDER_SPRITES_PLAN.md` 2). Invented for this machine: no TS2068 has a mouse. The port layout is the one others' Kempston mouse interfaces use (from memory, not checked against a document); `$FF` for "no mouse", the rule that y never reads `$FF` with a mouse, the home position `$FE` and the cap of 99 counts a frame are our design. Only with the added parts; a stock set reads `$FF` as before. Not tried on a Pi 400.
- **Network, registers `$D0-$DF` (N1, N2; `core/net-part.js`, `NETWORK.md`).** Invented: every register, command and error code, the `w:` name, the limits and the reports they give. Nothing has been tried against a real web site or on a Pi 400.
- **Storage, registers `$C0-$CF` (E1, `core/storage-part.js`, `STORAGE.md`).** Every register, command, error code and the file format is our
  design; no real TS2068 or other emulator has it. The busy times (open 4,000 T, a 256-byte piece 1,500 T, DIR 4,000 T, and the other guesses of
  the same size) are invented, not measured on any card. The speed test's 1.25 s for 192K is `INIR` arithmetic plus the simulator's model, not a
  measurement of a card or of a Pi 400. The same holds for the other parts (command hardware, doors, SCLD 2, Pi part): see their files.
- **Streams, `MOVE` and the `OPEN` door (E4, E5).** Invented. The addresses `$146C`, `$146E`, `$1472`, `$25C8-$25D6`, `$1946-$1949`, `$1A45` and their bytes are read from our disassembly of the stock ROM (documented in the Technical Manual only as "not applicable" for FORMAT/MOVE); the channel letter `F`, the file names (`.TAP` added), the J/O/B/4/8 reports for the new cases and the BREAK rules are our design. Unflushed bytes lost at `NEW` is a consequence of the design, not a measured behaviour. Not tried on a Pi 400.
- **The RAM disk `m:` (E6, `core/storage-part.js`, `COMMANDS.md`).** Invented. Register `$CD` (volume), command 10 (FORMAT_VOLUME, size in KB), the 1 MB cap, `m:` kept over `NEW` and lost at power-off, error 1 (J) for a volume not made, and the busy times (a quarter of `c:`'s) are our design; nothing is documented, measured or taken from another emulator. Names `c:`/`m:`/`t:` follow Next/+3 letters from memory (not checked). FPGA/Pi: the helper holds `m:` in RAM (an RP2350's 520 KB SRAM: I, not checked against a datasheet). Not tried on a Pi 400.
- **Tape door and arming (E3, `core/command-hw.js`, `COMMANDS.md`).** Invented. The addresses it watches (`$0068`, `$00FC`, `$01AB`, `$0236`, `$0238`, `$086B`, `$0898`) and their bytes are read from our disassembly of the stock Extension ROM (documented/emulator consensus for the ROM itself); the door and the busy times are not measured on any machine. Stock tape behaviour with no `c:` name is compared with stock (`programs`, `rom-compare`: same).
- **The `@` functions (step J, `core/command-hw.js`, `rom-ext/commands/functions.inc`, `COMMANDS.md`).** Invented: no real TS2068 has them. The names,
  the forms, the kept touches and the door are our design. The addresses watched or used (`$001B`, `$007B`, `$2AAD`, `$2AB0`, `$2AD0`, `$0008`) and their
  bytes are read from our disassembly of the stock HOME ROM (checked by the build, in the video ROM too); `FRAMES` at 23672-23674 is documented
  (Technical Manual). Without the hardware, and for errors with no `@`, the machine is compared with stock (`programs`, `rom-compare`: same). The
  floating point form written for `@frames` above 65535 is tested against stock's own `PEEK` sum. Not tried on a Pi 400.
- **The second AY (step I, `core/sound.js`, `COMMANDS.md`).** Invented: no real TS2068 has it. Registers `$80-$8F`, quiet at the `$0EC8` report path,
  silencing at `NEW`, `*sound` and the equal-level mix are our design. The chip itself behaves as the stock AY's model does (TSRun's `ay.js`,
  AY-3-8912; emulator consensus at best, not compared with a real chip). Not invented but found here (V in the simulator, from the stock ROMs): stock
  writes the AY during start-up and `NEW` too (code running from RAM sets register 7 to 64, writes register 14, puts register 7 back and writes register 14), and stock `NEW` leaves a playing
  tone on the stock chip. Not tried on a Pi 400.
- **Border through the palette, and `$64` bit 3 (sprites over the lower screen)** (`core/scld.js`, `core/scld2.js`, `MOUSE_BORDER_SPRITES_PLAN.md` 3, 4). Both invented for this machine. In the lab a palette write shows from the beam's place; on the board about a line higher (the doubler looks colours up one line later).
- **Motion (step F, `core/scld2.js`, `COMMANDS.md`, `SCLD2_REGISTERS.md`).** All invented; nothing documented, measured or emulator consensus. The picture and offset latch at line 39, the 16 sprites a line, the go bit, the touch rule and its lag, the shape format and banks 48-55, the "with flip" bit (`$64` bit 2), the report rule (drawn := shown at every report; sprites off after a report that is not "0 OK"; with flip off at every report), the busy times (256 pixels for `$83`/`$84`/command 11) and the cost numbers are our design or guesses. The line length used for the latch is the simulator's 1,792 ticks, not a measurement of a real SCLD.
- **`*speed`, registers `$08` `$09` and the slow door (step H, `core/slow-door.js`, `core/bus.js`, `HARDWARE_CONTROL.md`).** Invented; the rule that a stock timing loop
  runs at 1x is the project's agreed design, not anything a real 2068 has. The ranges are read from our disassembly of the stock ROMs (HOME `$03F3-$0435`,
  `$0354-$0358`, `$09ED-$09F1`; EXROM `$0068-$01AA`, `$08B0-$08B4`; emulator consensus for the ROM bytes themselves, byte-checked against `roms/`).
  **Lining up on the video T-state edge when the speed drops to 1x is our decision (I), not measured.** At 2x, 4x and 8x the BEEP's edges are the same T-states as at 1x
  (V in the simulator: exact with no video delays, within a video wait with them). Whether a hardware tag read with the opcode matches the simulator to the tick
  is unknown (`FPGA_ARCHITECTURE.md` 3.6). Not tried on a Pi 400.

**Tape from the card on the board** (RS, F-172; bench only): the lab's own tape player also starts during `LOAD "c:name"` with a tape inserted; the board's does not.

**The SCLD 2 on the Tang Nano 20K** (connected stage, `fpga/figures/scld2-connected.md`): results (pictures, video memory, palette, register reads) are compared with `core/scld2.js`, not timing. Recorded differences: SC1 a wait ends on a T-state; SC2 ended with W1 (2026-12-22, built and simulated, not yet on the board: the board's last build still runs SCLD 2 modes at 1x); SC3 video memory read while the engine works shows partial work, and a CPU write into video memory (through a slot) made while a `FILL` is running can be painted over by it; the simulator draws at once, so there the write stays. During any other command the write waits and lands on top (F-234; bench, and on the board 2026-12-27). Wait until `$52` bit 7 is 0 before a `FILL`'s area is written and before reading video memory (the hardware is left like this; with step EB, bench only: an engine read may also come from a line of 16 bytes read earlier in the same command); SC4 the engine is slower than the simulator's pace (32 full boxes: 26 frames on the board, 8 in the simulator; with step EB, on the bench only, it is slower than the pace for letters, rows under 8 words (estimate) and at 1x until the CPU is held); SC5 a mode write's record clear takes 3,072 clocks; SC6 ended with R3b (the DMA reaches video memory; a go that touches it waits for the engine); SC7 (records of picture 1 landing on picture 0's) ended with the second picture (R1); SC10 `$5C` waits while the engine runs; SC8 in modes 1-4 a DMA may hold the processor longer; SC9 the first line after a mode write may show the old line; SC17 video memory is not cleared at power-on; SC18 ended with W1 the same way (`$08` reads the wanted speed); SC19 (W1): above 1x the CPU may wait for memory, so results equal the simulator's and the time may not (1x is unchanged). A `$84` (overlap) write of `$52` holds the CPU until the answer is ready, where the simulator makes the busy bit last: 9,036 machine clocks at most on the sprite bench with 16 sprites a line, about 12 ms at most (computed from a frame's lines, not measured). Of the stock-screen link the screen watch for modes 1 to 6 is built (F-231, F-236: SC20); not built: the video ROM (`PAPER 16` and up stop with an error; in modes 3-6 stock text stays 32 columns, stretched, where the lab's video ROM gives 64). Sprites, the second picture and, in simulation only so far, modes 5 and 6 are built. The second picture, camera and FLASH (rest plan R1) are compared with `core/scld2.js` on the bench only; on the board their demo ran with no late lines, and its pictures have not been seen. Measured on the board only by memory checksums and counters; the picture has not been looked at on a monitor. SC20 (screen watch, a CPU write to video memory makes a due sweep run first and lands on top of it, in the lab too, F-234; beside a `FILL` the write is not held and on the board does not stay: the `FILL` or the sweep after it paints over it; F-231, F-236): the lab redraws a changed cell at once; on the board a sweep takes real time and runs once a frame (or before a command), so a cell may show a frame earlier or later. In modes 3-6 a stock cell is 2 or 4 runs of the engine, so the longest wait of a video write during a whole redraw, measured on the bench (`fpga-scld2r4-lost`), was 129,159 machine clocks in mode 2, 253,532 in mode 4 and 509,971 in mode 6 (1.09 frames of 469,504; not measured on a board, and longer with the CPU running); a `$58-$5A` write and a `$5C` access wait for a sweep or a due redraw, also one the engine's unfinished time holds back (the lab draws at once, so the results are the same; but a `$5C` access made while a `FILL` runs waits for the `FILL` and the marked cells and lands on top of them, where the lab takes it at once and draws the marked cells over it at the next frame). Two frame starts inside one such wait give one interrupt: in modes 5 and 6 a command or a view write right after a redraw starts can lose a tick of `FRAMES` (the lab's longest wait is 0.42 frame and loses none), and a view write held by a `FILL` can lose many. A CPU held by a view write during a `FILL` cannot send command 0 to stop it.

**The DMA** (step M, `DMA.md`): all invented, no TS2068 has one. Its registers, places, errors, 4,096-byte goes and
time (4 ticks a byte) are our own choices and the simulator's model.

**Storage on the board** (`fpga/STORAGE_BRIEF.md` section 12, ours, no TS2068 has it): differences from the lab's `c:`, the brief's ST1-ST13. Those of the hidden visit (built in step S2, simulation only): ST6, two
undocumented flag bits (`BIT n,(HL)`, or `SCF`/`CCF` right after a visit: the hidden WZ and Q are not restored); ST7, up to one visit of extra time between two instructions while storage works; ST11, `CLOSE` then
`DI: HALT` without waiting leaves the file unsaved.

## What each oracle is trusted for
| Oracle | Use | Do not use for |
|---|---|---|
| TSRun | CPU results, paging, screen contents, AY writes | contention, timing inside an instruction, MEMPTR flags |
| Fuse | frame length, a contention reference, interrupt window | proof of real hardware |
| ZEsarUX (`~/ts2068-debug`) | paging, screens, stepping | frame timing, contention, AY pitch |
| Technical Manual | documented facts | anything it does not state |

## Z80 test vectors (spike B)
[SingleStepTests/z80](https://github.com/SingleStepTests/z80), MIT. 1,604 files of 1,000 tests, about 1.37 GB,
one row per T-state. Made from another emulator core with fixes, so not hardware truth. **Known gap:** random
registers almost never end a block instruction (none of the 1,000 `LDIR` tests has BC = 1). Block instructions
need our own last-step tests, and ZEXALL.

## To measure on the real machine (PROJECT_PLAN section 5)
Frame length; contention cost and pattern; first-pixel position; interrupt during `DI`; `$FF` read-back.
