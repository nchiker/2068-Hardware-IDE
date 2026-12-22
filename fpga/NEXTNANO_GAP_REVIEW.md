# Why SCLD 2 is tight when NextNano fits: review (fresh Opus, 2026-12-21)

Read-only review: no builds, no tests, nothing run from NextNano. Marks: **V** measured in a build report, **C** computed from V figures,
**I** estimate. Cells = LUT + ALU + 6 x RAM16. No fit claim here is V until the release build exists (F-66).

## Summary for the owner

**Why NextNano fits and we are tight.** The chip is not the difference. We have been grading a test build. About 2,750 of our cells
(C/I) are test reporting, counters and PC-serial paths that a finished machine does not need; NextNano has none of them.
Our Z80 is about 1,200 cells smaller than theirs (V), which hides the places where we are larger: the HDMI block (+398), the
sound mixing (+250), the DMA (+351), the keyboard (+509) and a tape player (659) they do not have (all V).

**Does SCLD 2 fit?** On a release build:

| Step | Cells | Block RAM (of 46) |
|---|---|---|
| Release machine today, with 4x | about 9,200 (C/I) | 27 |
| + SCLD 2 first stage | about 12,300 (C/I) | 36 |
| + the rest of SCLD 2, every part at its limit | about 14,500 (I) | 42-43 |
| + second AY, new keys and the storage door | about 15,300 (I) | 43-45 |
| after the HDMI, sound, keyboard and DMA trims | about 14,650 (I) | 43-45 |
| and with no tape player | about 14,000 (I) | 43-45 |

NextNano is 14,363 cells and our own engine trial 14,544; those are the largest that have been placed (V). So "possible but tight" is
right, but only with the release build **and** the trims. The first stage looks comfortable. **Block RAM is as tight as cells**, and
the orchestrator's answer says too little about it. The debug build cannot carry the finished machine.

**Three things the plan needs from the owner**
1. **Tape.** The tape player is filled only over the PC serial pin. With matrix and USB keys only, nothing can fill it. Either tapes load
   from the SD card (not designed) or the player goes (saves 659, V) and programs load through the planned `c:` storage door.
2. **Sound trims.** Two of them are audible or silence the board's own speaker (section 3c).
3. **Stock ROM.** Moving it out of block RAM frees 12 blocks, but the machine would then need a card or flash memory to start.

## The table

"Now" is build F9, stamp `A1B2C3D4`, synthesis (V). "Release" leaves out the test parts. Block RAM is shown now / release.

| Block | Ours now | Ours release | BRAM | NextNano's matching block | BRAM | Marks and notes |
|---|---|---|---|---|---|---|
| Z80 processor | 2,268 | 2,268 | 1 / 1 | Z80N: 3,470 | 0 | V; ours is 1,202 smaller |
| Stock video, contention, interrupt timing, line doubler | 292 | 292 | 1 / 1 | ULA, timing, framer: 673 | 2 | V |
| HDMI with sound packets | 1,354 | 1,318 | 0 / 0 | HDMI: 956 | 0 | V; release V from the F6 lean build |
| Machine core: memory map, ports, stock display RAM | 572 | 572 | 8 / 8 | Next registers, ports and glue; screen RAM: 2,553 | 13 | V; NextNano's glue also serves blocks we lack |
| ROM/SD loader, gateway, doors, top level | 768 | 651 | 4 / 4 | SD, DivMMC, Multiface; boot ROM: 57 | 4 | release I: serial image route out |
| Built-in stock ROM | 0 | 0 | 12 / 12 | none (ROM is in SDRAM): 0 | 0 | V |
| Memory controller | 430 | 275 | 0 / 0 | SDRAM with cache: 571 | 0 | release C: counters out |
| DMA | 954 | 954 | 0 / 0 | DMA: 603 | 0 | V |
| First AY sound chip | 392 | 392 | 0 / 0 | first of three AYs: 452 | 0 | V |
| Sound mixing, filter, speaker output | 338 | 297 | 0 / 0 | mixer, I2S: 88 | 0 | V; release V from the F6 lean build |
| Keyboard | 980 | 440 | 3 / 1 | USB keyboard, mouse, joystick: 471 | 0 | release I |
| Tape player | 659 | 659 | 0 / 0 | none: 0 | 0 | V; see owner question 1 |
| Reset, menu button, clock check | 393 | 205 | 0 / 0 | reset counter (in glue): 0 | 0 | release C |
| Test report and counters | 1,669 | 0 | 1 / 0 | none: 0 | 0 | V |
| **Sum of the above** | **11,069** | **8,323** | **30 / 27** | **9,894** | **19** | V / C+I / V |
| F10 (speeds to 4x), and synthesis to placed | 890 | 890 | 0 | (NextNano: +178 placed) | 0 | C: 11,959 placed median (V) less the sum |
| **Machine today** | **11,959** | **9,213** | **30 / 27** | | | V / C+I |
| NextNano only: Two more AYs, Soundrive | | | | 1,231 | 0 | V |
| NextNano only: Sprites | | | | 2,213 | 13 | V |
| NextNano only: Tilemap | | | | 220 | 0 | V |
| NextNano only: Layer 2 | | | | 146 | 0 | V |
| NextNano only: LoRes | | | | 48 | 0 | V |
| NextNano only: Copper | | | | 49 | 2 | V |
| NextNano only: CTC timers, IM2 | | | | 384 | 0 | V |
| NextNano only: Palettes | | | | 0 | 2 | V |
| **NextNano total** | | | | **14,185** (14,363 placed) | **36** | V |

SCLD 2 and the later steps. The limit column is the proposed ceiling for a part not built yet.

| Part | Estimate | BRAM | NextNano's nearest block | Limit | Mark |
|---|---|---|---|---|---|
| Engine with its front | 2,014 | 3 | none (its copper is 49) | built | V, alone |
| Registers, display, records, connection, palette RAM | 494 | 6 | layer 2 146, palettes 0 | built | V, alone |
| Joining it: palette/doubler, SDRAM port, hooks | 590 | 0 | | 90 + 200 + 300 | E, C6 measures it |
| **First stage** | **3,098** | **9** | | | C |
| Second picture, camera, FLASH | 100-200 | 3 | layer 2 146, tilemap 220 | 200 | I |
| Sprites (64, 16 a line) | 600-1,000 | 2 | 2,213; 773 without its RAM16 line buffers | 850, 2 blocks | I |
| Faster memory, modes 5 and 6 | 300-500 | 0 | whole controller 571 | 300 | I |
| Stock-screen link, screen doors | 360-850 | 0-1 | none alike | 600, 1 block | I |
| Extra windows, covered map | 150-400 | 1 | none alike | 250, 1 block | I |
| **Rest of SCLD 2** | **1,510-2,950** | **6-7** | | **2,200** | I |
| Second AY and new keys (F11) | 450-550 | 0-1 | 452 per AY | 500 | I |
| Storage door `c:` | 200-400 | 1 | SD and DivMMC 43 | 300 | I |

The estimates run past the limits at their high ends. If every SCLD 2 part came in high, the machine would be about 750 cells larger (C) and
would not fit without cuts. The limits are therefore a real constraint, not a formality.

## Corrections to the orchestrator's answer

The nine groups add up to 11,069 exactly, and the keyboard (471), DMA (603) and memory controller (571) figures for NextNano are right. These are not:

1. **Z80.** 3,329 counts LUTs only. In cells it is 3,470 (V, with its wrapper). Our advantage is larger than claimed.
2. **HDMI.** "920" leaves out RAM16 cells and the framer: 956 + 108 (V). And our 1,558 includes stock video, so the pairing was unfair to us.
   Like for like: HDMI 1,354 against 956; stock video 292 against 673; together 1,646 against 1,629, about equal.
3. **Sound.** NextNano's is 1,771 (V), not 1,500, for three AYs. One AY of ours is 60 cells smaller. Our excess is all in the mixing: 338 against 88.
4. **NextNano's glue was left out.** It is its second largest item, 2,553 cells (V). We are far smaller there.
5. **The baseline is old.** 11,069 is one synthesis stamp of F9, the lowest. With 4x the machine is 11,959 placed (V, median of three).
   The first stage on the *debug* build is therefore about 15,050 (C), not the 14,582 in `scld2-connected.md`.
6. **Not all 2,062 debug cells can go.** The reset block also holds the button, the menu and the clock check; about 205 stay (C). But counters
   and serial paths in other blocks go as well, so the total saving is **about 2,500-2,800** (C/I), more than the 2,000 claimed.
7. **The 12,400-13,300 range** for the first stage is reasonable, slightly high. This review computes about 12,300 (C/I).
8. **Left out of the claim:** the second AY and new keys, and the storage door, about 800 cells together (I).
9. **"JS-equal timing and a CPU that never waits"** as a cause: partly measured now. Speeds up to 4x cost 689 cells (V medians). The memory controller itself is
   141 cells *smaller* than NextNano's, so the cost is not there. The rest of the claim is unmeasured.

## Owner's topics

### 3a. Keyboard: only the matrix and USB (Pico bridge)

**What is there now:** 980 cells, 3 block RAMs (V). Two complete serial paths: pin 70 from the PC and pin 71 from the Pico, each with a receiver (28), a frame reader (181-183) and
a 256-byte buffer. Then a lookup that serves both (393), the matrix (56) and a wrapper (111).

**What goes:** the whole pin 70 path; every developer frame on both pins (reset, tape bytes, tape clear/play/stop, screen dump, tape select, ROM image, menu, speed); both
buffers; the second lookup source; the counters. **The key table stays**: one table serves the USB keys.

**What it saves:** 980 to about 440 cells, so about 540, and 2 block RAMs (I). The single-source lookup (281) and the matrix (56) are V; the reader (about 50-70) and wrapper are I.
Writing one key at a time instead of 40 at once might save 60-100 more (I).

**What the test tools lose** on a release build:

| Tool | On the release build |
|---|---|
| `fpga-keys.mjs` | not over the PC pin; possible over pin 71 with a 3.3 V USB-serial adapter in place of the Pico (keyboard frames only) |
| `fpga-tape.mjs`, `fpga-load.mjs` | no tape bytes or ROM images; ROM sets come from the SD card |
| `fpga-screen.mjs`, `fpga-read.mjs --machine` | no screen dump or report: look at the monitor |
| reset, menu, speed frames | use S1 (short press reset, held 2 s menu) and `SPEED.TXT` on the card |

**How board tests type then:** automated typed tests stay on the debug build. The release build gets a short check by hand, with the real keyboard through the Pico and the matrix,
watching the monitor. Two cautions: S1 held for the menu has not been tried by the owner yet, and a new breadboard is still needed for the Pico test.

**Debug build too:** join the two pins into one receiver and one reader. Both lines idle high, so an AND gate does it, provided both do not send at once.
That saves most of one path, about 180-200 cells and 1 block RAM (C).

### 3b. DMA, if space gets tight

Ours is 954: a front of 478 (registers, descriptor, checks) and movers of 476 (V). NextNano's is 603.

**Where the difference is.** NextNano moves one byte at a time as ordinary CPU bus cycles, with 16-bit addresses, through the CPU's own memory map. It
checks nothing. Ours has 24-bit lengths and 21-bit addresses, fill, overlap-safe direction, range and error reporting, its own four-byte memory jobs and its own path to the display RAM. It is
bigger because it is faster and does more; theirs has features ours lacks (I/O ports, a prescaler, restart).

| Option | Saves | What changes |
|---|---|---|
| Tidy: descriptor in RAM16, one word buffer fewer, smaller compares | 100-200 (I) | nothing |
| Do the checks a byte at a time | 100-200 (I) | a slightly later start; needs a timing check |
| Drop the overlap-safe direction | 91 (V, alone) | overlapping copies give wrong results |
| Rebuild it NextNano's way | about 400 (I) | much slower; the simulator must follow |

**Recommendation:** leave it until last, then take only the first row. The other rows need an owner decision.

### 3c. HDMI and audio, function for function

NextNano's HDMI encoder is non-commercial: ideas only, no code taken.

| Function | Ours | NextNano |
|---|---|---|
| Sample store | 4-deep, four samples read at once, 192 cells of RAM16 (V) | none: each sample goes straight into the packet |
| Error codes on packets | five generators in parallel | worked out bit by bit as the packet leaves |
| Packets a line | up to 3 | 2 |
| Channel encoders | 312 (V) | 230 (V) |
| Counters for tests | 36 (V) | none |
| Sample rate and colour | exact 44.1 kHz, 24-bit | 9-bit colour out |
| Sound before the encoder | filter, averaging over 640 clocks, DC removal, peak meter: 338 (V) | add, shift, clamp: 88 (V) |

| HDMI trim | Saves | Cost |
|---|---|---|
| Totals counters out | 36 (V) | already in the release figure |
| Smaller sample store | 100-190 (I) | bench rerun |
| Serial error codes | 150-250 (I) | bench rerun, one build |
| Leaner encoders | 60-80 (I) | bench rerun |

Those three rows sum to 310-520; plan on **300-400** (I), leaving HDMI at about 950. No 2068 program can see the change. It needs one listening check on the monitor.

| Audio trim | Saves | Cost |
|---|---|---|
| Peak meter out | 41 (V) | already in the release figure |
| Narrower filter and averaging | 50-100 (I) | a small change in sound |
| Board speaker output off | 60-100 (I) | the board's speaker is silent; owner's call |
| NextNano's simple mixer | 150-200 (I) | harsher sound, no longer the simulator's; not recommended |

There is nothing to gain in the AY itself.

## Recommended plan, in order

1. **Add a release option and measure it with C6**, three stamps, next to the debug build. Expected saving 2,500-2,800 (C/I). This replaces most of the I marks above.
2. **One shared receiver in the debug build:** about 180-200 cells, 1 block RAM (C).
3. **HDMI trim:** 300-400 (I).
4. **Owner decides the tape question:** 0 or 659 (V).
5. **The remaining SCLD 2 parts, one at a time**, each with a limit from the table and a synthesis of the part alone before it is joined. Sprites follow NextNano's
   method (shapes in memory, records in RAM), but with the line buffer in block RAM: its RAM16 line buffers and their multiplexers cost 1,440 cells (C).
6. **Block RAM decision before sprites:** the stock ROM (12 blocks) is the only large reserve looked at that needs no new kind of memory. ROM sets from the card already run from SDRAM.
7. **Audio trim:** 50-100 (I), only if needed.
8. **DMA tidy:** 100-200 (I), last.

The approved plan's size ceilings that report but do not stop work are sound, with one addition: **stop and ask when the projected release total passes 14,500 cells or 44 block RAMs**.
Past that, nothing we know of has been placed. Update the table from each build, so there is one set of figures.

## What the release build contains

**In:** Z80; stock video and contention; speeds 1x to 4x; built-in ROM; SD card loader with its boot ROM; S1 reset and menu; the start-up clock check; gateway, doors and memory
map; DMA; SDRAM; AY; sound over HDMI and the board speaker; line doubler; matrix keyboard; USB keyboard on pin 71; SCLD 2. The tape player waits for the owner's answer.

**Out:** the test report and its serial output (pin 69); screen dump, CRC and samplers; frequency and lock-loss counters; the counters in SDRAM, HDMI, audio and keyboard;
all developer frames; the serial ROM image route; the PC serial pin 70.

The machine's own logic must be the same source in both builds, so that a test on the debug build still counts for the release build.

## What only a build can settle

- The release total and its share of slices. The report is heavy in registers, so slices may not fall in step with cells.
- Whether the keyboard and loader savings are real; they are the weakest figures in the release column.
- The three joining rows of C6, and whether the joined machine meets timing at 4x.
- The size of the HDMI trim, and every row marked I.
- Whether about 14,500 cells of *our* logic places. NextNano's 14,363 did, but it is a different design.
- Per-module figures for F10; only its total and a few rows were kept.

None of the savings here has been built or tried on the board, and none of it has been tried on a Pi 400.
