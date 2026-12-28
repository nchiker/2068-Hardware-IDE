# SCLD 2 connected stage: figures (C1-C3 early parts, then C6 at the end)

Ours (MIT). Parts C1, C2 and C3 of `fpga/SCLD2_CONNECT_BRIEF.md`, built in the worktree `../2068-Hardware-IDE-c` before the merge point. Marks: V measured here, E estimate, I from memory. The early parts' figures below are from benches and synthesis only; the board results are under "Board checks (C7)". Not tried on a Pi 400.

## What was built and what its bench shows (V, Verilator, `tests/fpga-scld2c.mjs`)
- **C1** `scld2_disp`, `scld2_regs`, `scld2_pal` (`fpga/sim/scld2c/c1_top.v`, `c1_bench.cpp`): 15 pictures (the `testPicture` chart, a random 512 KB image and the reset palette in modes 1-4, memory models A and B; modes 0, 5, 6 all stock) equal `core/scld2.js`'s `paintLine` in every pixel of the 512 x 192 window and equal the stock pixels outside it; 0 late lines. `$40 $42 $43 $44 $48 $49 $65 $66 $67`: 1,233 reads (the reset palette entry by entry, a random mix of 900 accesses) equal JS; the loader holds the first `$42` for 256 clocks. Plants NIBBLE, PALSTEP, LATE found; the clean build passes the same sequences.
- **C2** `scld2_rec`, `scld2_conn` (`c2_top.v`, `c2_bench.cpp`): the script (mode 4, four palette entries read back, 64 letters, two boxes, 64 OVER letters, `$81` and `$80` questions, two copies, a palette edit, mode 1 with 32 letters, boxes and questions, mode 0 with a box, a letter and a question) is 2,930 accesses and 176 commands. Models A and B: after every command the pictures, the records, the video memory outside them and the windows equal JS (FNV hashes as the engine bench), every read value equals JS (the busy bit of `$52` is polled to the end: SC4), four displayed frames (two frames after the engine is idle) equal `paintLine`, 0 late lines, the tally of every command equals JS's. Plants RECCLR (a record row differs at command 136), WAIT (`c_wait` low in a held access) and SLOTPRI (32 late lines) found. J1-J3 as built: the engine's request goes into a job register, `m_ack = ~job_full`, `m_rvalid` and `m_rdata` are one flop, `c_rdata` and `c_wait` one flop; the CPU model takes `c_rdata` the clock after `c_ack`.
- **SC9, the first line after a mode write:** `scld2_disp` keeps the mode of each line with its half of the line store (taken when the fetch is triggered), so a mode write in mid-line shows the old line once and never counts as late; the bench's late-line assert therefore needs no skip, and 0 late lines is asserted over the whole script.
- **SC4, the engine against the pace (V, model A, memory slot every 8 clocks, a refresh every 20th):** letters in mode 1 take 4.65 times their pace (9.5 clocks a charged slot), in mode 4 9.26 times (18.8 clocks a slot: a letter is 8 rows of 8 bytes, each row a read-modify-write of 2 words); `$81` 1.98 in mode 1, 11.7 in mode 4; the full table is printed by `node tests/fpga-scld2c.mjs join`. F12's burst controller is the remedy (brief 3.2), not this stage.
- Record RAM: one 3,072-word array came out as 5 block RAM; three 1,024 x 18 arrays (bank = address bits 11:10, each in its own plain `always` block) give 3 (V, same Gowin rule as the answer store in CS).

## C3, the skeleton synthesised alone (V; `scripts/scld2c_build.mjs`, `w_scld2c.v`, three stamps 11111111 / A1B2C3D4 / 5EED0003, Gowin synthesis and place and route, 2026-12-21)
Own cells = LUT + ALU + 6 x RAM16, median of three stamps, against F-156 (2):

| Module | stamps | median | registers | block RAM | limit |
|---|---|---|---|---|---|
| `scld2_regs` (with the palette loader) | 116 / 117 / 114 | **116** | 67 | 0 | 210 |
| `scld2_disp` | 175 / 176 / 174 | **175** | 116 | 1 (line store) | 410 |
| `scld2_rec` | 67 / 67 / 67 | **67** | 15 | 3 | 100 |
| `scld2_conn` (J1-J3, client, merge) | 139 / 134 / 135 | **135** | 57 | 0 | 180 |
| `scld2_pal` (palette, two copies, one read by the doubler, one by `$43`) | 0 | 0 | 0 | 2 | (in the doubler row, 90) |
| **New files alone (the engine as a black box)** | 497 / 494 / 490 | **494** | 255 | 6 | **880** |
| The engine included (`scld2_e2_top` and every module below it) | 2,047 / 2,014 / 2,005 | **2,014** | 396 | 3 | CS's 2,056 + 100 |
| Wrapper `w_scld2c` (its own shift registers, not a module's cost) | 64 / 62 / 64 | 64 | 232 | 0 | - |
| Whole `w_scld2c`, place and route logic | 2,640 / 2,602 / 2,591 | 2,602 | 888 | **9** | - |

All limits met, with margin (the new files at 56% of their limit). Place and route: slices 1,693 / 1,675 / 1,667 of 10,368; Fmax 44.6 / 45.7 / 46.2 MHz on the 28.2 MHz clock; 0 setup and 0 hold violations in every stamp. The palette gave 2 block RAM with a working `$43` read (the bench reads every entry back); a 1-block form was not tried (it needs a true dual port of 24 bits, which the GW2A does not have, I).

**Projection against 95% of the slices (E):** F10 part 3's machine 11,484 cells (V) + the engine 2,014 (V, this build) + the new files 494 (V) + the C6 rows at their limits 90 + 200 + 300 (E, upper) = **14,582 cells**. The machine alone at M0's measured ratio of 0.607 slices a cell is about 6,977 slices (E: M0's 8,836 slices over its 14,544 cells); the added 3,098 cells at 0.49 to 0.62 a slice are 1,518 to 1,921. **8,495 to 8,898 slices of 10,368 = 81.9% to 85.8%, against 95% (9,850).** On these figures grade C is not at risk from the early parts; what is not in the figure: F10's end figures, the report counters kept on (F-152), the machine's paths (C4-C6). Not measured: the machine with the stage joined.

## Not done in these parts (they belong to C4 onward)
`ts_gw`, `ts_mapper`, the wait in `ts_contend`/`ts_irq`, `ts_speed`'s 1x rule, the doubler's 2K x 9 line buffer and palette lookup in clk_pix, the crossing to clk_sd of the display's and the engine's requests (the bench has one clock), the covered map (tied off: no window covers another in these benches), the second picture's records, tape in the SDRAM slot order, a DMA over the display.

## The finished machine

C6, 2026-12-22, Gowin V1.9.11.03, GW2AR-18 (20,736 cells, 10,368 slices, 46 block RAM). **C6 passes at 4x (TOP = 2) with F-165's change (badf74e): worst setup slack 0.608 ns release, 0.750 ns debug (rule 0.3), 0 setup and 0 hold violations.** One build of each, from a clean worktree; the release figure is one placement, not a typical value. The debug build has since run on the board (C7, below); the release build has not run on a board. Not tried on a Pi 400.

### Whole chip (V, place and route)

| Build | Cells | Registers | Slices | Block RAM | Worst setup / hold, ns | Violations |
|---|---|---|---|---|---|---|
| **Release, TOP = 3, after the space trims (313484d, 2026-12-28)** | 17,296 | 7,217 | 9,465 (91%) | 42 | **1.115** / 0.074 | 0 / 0 |
| **Release, TOP = 3, with the screen watch in modes 3-6 (F-236, `f1877c5`, 2026-12-28)** | 17,528 | 7,223 | 9,694 (93%) | 42 | **1.034** / 0.074 | 0 / 0 |
| **Debug `--lean`, the same (313484d)** | 18,649 | 7,851 | 9,943 (96%) | 44 | **0.305** / 0.213 | 0 / 0 |
| **Release, TOP = 2 (badf74e)** | 11,512 | 5,092 | 7,637 (74%) | 36 | **0.608** / 0.211 | 0 / 0 |
| **Debug, TOP = 2 (badf74e)** | 14,824 | 7,043 | 9,053 (87%) | 39 | **0.750** / 0.211 | 0 / 0 |
| **R1 with F-180 (5e3b347): release** (second picture, camera, FLASH; one build) | 11,942 | 5,310 | 7,934 (77%) | 39 | **1.663** / 0.218 | 0 / 0 |
| **R1 with F-180 (5e3b347): debug** (one build) | 15,164 | 7,263 | 9,100 (88%) | 42 | **1.497** / 0.074 | 0 / 0 |
| R1 before F-180 (not committed): release | 11,870 | 5,305 | 7,854 (76%) | 39 | 0.734 / 0.318 | 0 / 0 |
| R1 before F-180 (not committed): debug, under the 0.3 ns rule | 14,978 | 7,256 | 8,964 (87%) | 42 | 0.020 / 0.213 | 0 / 0 |
| Before the change (606fad6): release, TOP = 2 | 11,474 | 5,092 | 7,595 (73%) | 36 | 0.132 / 0.076 | 0 / 0 |
| Before the change: debug, TOP = 2 | 14,759 | 7,043 | 9,036 (87%) | 39 | 0.042 / 0.074 | 0 / 0 |
| Before the change: release, TOP = 1 (measured only) | 11,400 | 5,072 | 7,539 (73%) | 36 | 0.479 / 0.074 | 0 / 0 |
| Before the change: debug, TOP = 1 (measured only) | 14,594 | 7,023 | 8,993 (87%) | 39 | 0.969 / 0.074 | 0 / 0 |

- **The change (F-165, `fpga/C6_TIMING_DECISION.md`):** the SDRAM job's address is chosen by `c_pend` and `d_pend` alone. F-164's TOP = 1 fallback was not needed.
- **R1 with F-180, the named path ends:** no path ending at `a_*` or `rcnt_*` is among Gowin's 25 worst in either build (over 2.54 ns release, 2.44 ns debug), and none ending at `k_l_*` in release; in debug `k_l_0` has 1.910 and `k_l_1` 2.094 ns (from `dmode_s`). The worst paths now start at `eng/k_l_1` and end at `dq_o` (release) and `dqm` (debug). Fmax release / debug, MHz: clk_sd 139.0 / 135.8, clk_mach 34.6 / 33.6, clk_pix 54.2 / 54.7, clk27 143.3 / 95.1. All 117 SDRAM registers are in I/O cells in both (`iobcheck.mjs`). Reports and bitstreams: `out/fpga/r1/` (before F-180: `out/fpga/r1-before/`, reports only; not in git).
- **Worst path at C6, both builds:** `mem/port/eng/due_s1` (the refresh timer) to `eng/k_l_0` (the job kind), clk_sd 8.858 ns; in the release build 8 logic levels through `slot0`, `doref0`, `kind0`.
- **Paths ending at `row_l` or `col_l`:** none is among Gowin's 25 worst in either build, so each has more than 1.71 ns (release) and 2.73 ns (debug) of slack. The exact figure is not in the report.
- Release stamps: the release build has no report, so the stamp is not used (the first build's three stamps were byte-identical). Release is therefore built once (F-165).
- Fmax, release / debug, MHz (needed): clk_sd 121.2 / 123.3 (112.9), clk_mach 30.1 / 35.2 (28.2), clk_pix 57.3 / 51.6 (28.2), clk27 179.4 / 86.3 (27).
- Our own ceilings (reported, not stops): release is under 12,500 cells, 80% of the slices and 40 block RAM.
- Reports and bitstreams: `out/fpga/c6-f165/`; the first C6 builds are in `out/fpga/c6/` (neither is in git).

### By block

**Current as of 2026-12-28 (the space trims, F-235; release build of `313484d`).** From Gowin's synthesis resource report of that build (cells = LUT + ALU + 6 x RAM16), so the sum is under the placed total (placement adds ALU cells). Gowin gives no slices per module; a row can move by a few tens of cells between syntheses with no change to its source. NextNano is the matching block in `fpga/NEXTNANO_GAP_REVIEW.md` section 2 (cells / block RAM). Not on a board.

| Block | Release | Block RAM | NextNano's matching block (cells / block RAM) | Mark (ours) |
|---|---|---|---|---|
| Z80 processor | 2,372 | 1 | Z80N 3,470 / 0 | V |
| Stock video, contention, interrupt timing, line doubler | 426 | 3 | ULA, timing, framer 673 / 2 | V |
| HDMI with sound packets | 802 | 0 | HDMI 956 / 0 | V |
| Machine core: map, ports, speed, stock display RAM | 863 | 8 | registers, ports, glue, screen RAM 2,553 / 13 | V |
| ROM/SD loader, gateway, doors, top level | 817 | 1 | SD, DivMMC, Multiface, boot ROM 57 / 4 | V |
| Built-in boot ROM (block RAM) | 17 | 6 | none 0 / 0 | V |
| Memory controller with its read buffer and engine side | 1,123 | 0 | SDRAM with cache 571 / 0 | V |
| DMA | 1,079 | 0 | DMA 603 / 0 | V |
| First AY sound chip | 448 | 0 | first AY 452 / 0 | V |
| Second AY sound chip | 402 | 0 | two more AYs, Soundrive 1,231 / 0 | V |
| Sound mixing, filter, speaker output | 301 | 0 | mixer, I2S 88 / 0 | V |
| Keyboard | 481 | 1 | USB keyboard, mouse, joystick 471 / 0 | V |
| Tape player | 504 | 0 | none 0 / 0 | V |
| Reset, menu button, clock check | 216 | 0 | in glue | V |
| RAM disk and card door, files from the PC, network | 1,053 | 2 | SD and DivMMC (in the loader row) | V |
| SCLD 2 engine with its front | 2,751 | 6 | none (copper 49) | V |
| SCLD 2 registers, display, records, camera, join, palette, line buffer | 1,850 | 9 | Layer 2 146 / 0, tilemap 220 / 0, palettes 0 / 2 | V |
| Sprites (with `$84`) | 929 | 4 | sprites 2,213 / 13 | V |
| Stock-screen link (the screen watch) | 145 | 1 | none alike | V |
| Extra windows, covered cells | 449 | 0 | none alike | V |
| **Sum** | **17,028** | **42** | | V, one synthesis |
| Placed, the whole chip | 17,296 (9,465 of 10,368 slices) | 42 of 46 | 14,363 / 36 | V |
| NextNano only: LoRes, copper, CTC and IM2 | | | 481 / 2 | - |

"Memory controller" holds the read buffer and the engine's side of the port; "registers, display, ..." holds the engine's line buffer (`scld2_ebuf`); "ROM/SD loader" and "Machine core" hold the top level's and the machine's own glue.

## R1: the second picture, the camera, FLASH (2026-12-22)

- **What it does:** two pictures (`$47` draws in one, `$46` shows one, latched at line 39), the camera (`$68-$6B`, latched the same way, with `$64` bit 2 "with flip"), the records of each cell through `$5B`/`$5C`, FLASH in 256 colours. Demo: `demos/scld2-flip.tap`.
- **In the FPGA:** `scld2_motion.v` (the registers, the line-39 latch, one 16-bit subtractor that wraps the camera's y), a second set of cell records (3 block RAM), and in the display an offset added to x and y and a FLASH swap. **Outside:** nothing new; the second picture is the next 192K of the video memory already in the SDRAM.
- **Cost:** release 11,512 to 11,870 cells (+358; the plan's estimate and line were 200), 36 to 39 block RAM (+3, as planned).
- **Timing:** release worst setup slack 1.663 ns, debug 1.497 ns, 0 setup and 0 hold violations (rule 0.3). Without F-180 the debug build had 0.020 ns (and release 0.734), both from decodes of the SDRAM job counter; F-180 (`fpga/R1_TIMING_DECISION.md`) holds them in registers. No job moves by a clock (proved in the decision; every unit passes unchanged). The cost and cell figures in the line above are from before F-180; with it release is 11,942 cells (+430 on C6).
- **Record RAM:** Gowin's true dual port has no read-before-write, and a separate read enable on the written port made Gowin ask for that mode, so port A reads on every clock that does not write.
- **Bench (V):** `tests/fpga-scld2r1.mjs` (latch, camera, flash, records, draw1) equals `core/scld2.js` in results, video memory, palette and pictures on video memory filled with other bytes, and each planted fault is found; `tests/fpga-scld2m.mjs demo-flip` does the same for the demo.
- **Tests (2026-12-22):** `node tests/run.mjs --all --jobs 3`, 0 failed (`fpga-scld2c-join` and `-jplant` had passed after the record arrays' new names in `c2_bench.cpp` and were not rerun), and `fpga-board-boot` by name.
- **Speed:** a camera step or a flip takes effect at the next line 39 (12 picture changes in the same frames as the simulator, V). No separate speed program; `scld2-speed` has not been run again.
- **Differences:** SC7 ends. SC10: `$5C` waits while the engine really runs; the simulator does it at once.
- **Board (V, 2026-12-22, debug build, stamp 5E3B3470, RAM load only, log `out/scld2-r1-board/session.log`):** stock boot CLOCK OK, CRC DF0E1EB8; Classic+\* over serial; `demos/memory.tap`, `dma.tap` and `scld2-connect.tap` show the same screens as in C7, which equal the simulator's (the dumps differ only in the second display file, which mode 0 does not show); `scld2-colours.tap` through its pictures; `scld2-flip.tap` through its five SPACE steps to `SCLD 2 DEMO DONE`. LOST 0, LATE 0, SLIP 0 in every report. The video memory CRC of C7's colours check was not repeated.
- **On a monitor (2026-12-22, the same debug build, 1x, RAM load, the owner watching):** `scld2-flip`, `scld2-colours` and `scld2-connect` looked as described in every step, no fault seen (camera, still caption band, second picture, no flicker, FLASH, 256 colours, turning palette, 16-colour bars, mode 4); CRC F665 on the answers screen. SPACE came from the USB keyboard through the Pico (pin 71: 28 frames, ERR 00). `BEEP 1,0` heard over HDMI, correct. LATE 0, LOST 0, SLIP 0 in every report.
- **The release build on the board (2026-12-22, the owner watching):** picture, USB keyboard, S1, the card menu and Leap V2 from the card work (`f7-rom-sets.md`); no SCLD 2 demo was run on it.
- **Not measured:** an SCLD 2 mode on the release build; a Pi 400 with this demo (not tried).

## What is in the FPGA, and what is outside (C8)
- **In the FPGA:** the SCLD 2's registers (`$40-$7F` through the pair `$27/$2F`), palette (2 block RAM), display readout (1 line block RAM), cell records (3 block RAM), the drawing engine (3 block RAM of program), the join to the memory (`scld2_conn`), the SDRAM port's display and engine clients, and the doubler's palette path. Block counts are Gowin's (V); cells are in "By block" above.
- **Outside parts:** none beyond the board's own SDRAM. Video memory is 512K of SDRAM bank 1 (`$E0-$E5` show the first 48K through slot 5); the tape buffer is in the same bank below 1 MB.
- **Memory sharing:** the CPU, then the DMA, then one non-CPU slot shared by the refresh, the tape, the display and the engine, in that order (`ts_sdram_port.v`). The engine takes only clocks nothing else wants, so it is slower than the simulator's pace (SC4, below). The display had 0 late lines in every board run (V).
- **Clocks and timing:** clk_mach 28.224 MHz, SDRAM 112.896 MHz, pixel clock 28.224 MHz; worst setup slack 0.608 ns release, 0.750 ns debug, one placement each.
- **Speed:** SCLD 2 modes run at 1x (SC2); 4x (`TOP` = 2) is the stock picture's. *(This is the build measured here. SC2 and SC18 ended in the source with W1, 2026-12-22: SCLD 2 modes run at 2x and 4x, `$08` reads the wanted speed, and SC19 is added: above 1x the CPU may wait for memory, same results, time not exactly the simulator's. Simulated; not on the board.)*
- **Not designed or measured:** the second picture and camera, sprites, the stock-screen link and video ROM (`$45`), DMA to video memory, modes 5 and 6, extra windows and covered map, the SDRAM bursts, the release build on a board, a USB keyboard through the Pico bridge, any FPGA other than the Tang Nano 20K, a Pi 400 with these demos.

## Board checks (C7, 2026-12-22, debug build of badf74e, stamp BADF74E0, RAM load only, logs in `out/scld2-c7/`, not in git)
| Check | Result (V) |
|---|---|
| Stock boot | CLOCK OK, ROM CLASSIC, CRC DF0E1EB8, LOST 0, LATE 0; units `fpga-board-boot` and `fpga-board-programs` pass |
| Classic+\* (`roms/commands.bin` over serial) | `GW 1`, `ROM CLASSICX` |
| `demos/memory.tap` | screen equal to the JS F9 fit's (frame 17021) |
| `demos/dma.tap` | stops at `K Invalid color, 590:2`; the screen equals the JS SCLD 2 reference without the video ROM, byte for byte. On F9 it stopped at "Invalid I/O device": `*MODE 2` now works, and `PAPER 16` needs the video ROM, not in this stage |
| LeapNext's three images | loaded, LEN and SUM equal, not started |
| `scld2-connect.tap` | CRC of the 96K picture F665, the simulator's; answers screen equal to JS byte for byte; LATE 0 |
| `scld2-colours.tap` | runs through its pictures and back to the stock screen, LATE 0; CRC of video memory's first 48K 12F9, the simulator's (read by a throwaway checksum program) |
| Frame counter `$65` | 60 over `PAUSE 60`; the board makes 60.1 frames a second (report FRAMES over SECS) |

**Checked later, 2026-12-22, with the owner (R1's build, see R1 above):** the pictures on the monitor, sound over HDMI (one BEEP), a USB keyboard through the Pico. Later the same day: a three-note AY chord (`SOUND ...: PAUSE 330`, the ROM silences the AY at the `OK` report) heard over HDMI; S1 held two seconds goes back to the ROM menu. **Not checked:** the speaker (none connected), matrix keys, the LEDs.

## Speed test: `demos/scld2-speed` (mode 4, 1x, one run each, counts in frames of 1/60 s, each +-1)
| | Board | Simulator | Board's rate |
|---|---|---|---|
| 2,048 letters (command 10) | 19 frames | 18 frames | about 6,500 letters a second |
| 32 full boxes of 98,304 bytes (command 4) | 26 frames | 8 frames | about 74 boxes a second |

The letters are limited by the Z80 feeding them; the boxes by the engine's memory clocks (SC4). One non-CPU memory job is started in a T-state (`ts_sdram_port.v`), and in this program the CPU is held by the SCLD 2's wait nearly all the time, so its memory positions stood empty: on the connected bench one held full box took 330,310 clocks, 3.33 times the simulator's pace. **F-166** (rest plan R0) gives the engine those clocks during the wait: 98,892 clocks on the bench in the end review's trial, against the pace of 99,090, and 32 boxes in 8 frames. The figures in the table above are from the board before F-166; a program that polls `$52` is not held and keeps the old rate. The simulator figure is `core/scld2.js` on the test fit `scld2Machine`.

## Known differences from the simulator
SC1-SC9, SC17 and SC18 as listed in `SCLD2_CONNECT_BRIEF.md` section 8. In short: a wait ends on a T-state (SC1); SCLD 2 modes run at 1x (SC2); memory read while the engine works shows partial work (SC3); the engine is slower than the pace (SC4); a mode write's record clear takes 3,072 clocks (SC5); no DMA to video memory (SC6); `$47` = 1 records land on picture 0's (SC7); in modes 1-4 a DMA may hold the processor longer (SC8); the first line after a mode write may show the old line (SC9); video memory is not cleared at power-on (SC17); `$08` reads 0 in an SCLD 2 mode (SC18). Also: no video ROM, so words that need the stock-screen link (`PAPER 16` and up in a video mode) stop with an error.

**Typed test (end review, finding 2):** the pair reads 64 and 2 in the simulator too, once the machine has booted first; the builder's scratch scripts typed at power-on, before BASIC was ready, and lost the first keys. Not a fault of the machine. A typed test in the simulator boots first (`tests/lib.mjs` `bootedMachine`, or 200 frames or more).

## Owner's check of the release build (by hand, not done)
Load `out/fpga/c6-f165/ts_release/ts_release.fs` into RAM (`openFPGALoader -b tangnano20k`, never flash), then the steps in `SCLD2_CONNECT_MID_REVIEW.md` "Checking the release build on the board". The program with line 10 as `10 OUT 39,64: LET v=IN 47: PRINT v: PAUSE 100` ran in the simulator and on the debug build (prints 2, mode 1 picture, a key returns); either form of line 10 works.

## Three forms
Simulator: all of the SCLD 2 (unchanged by this stage). Pi 400: runs the simulator; not tried on a Pi 400 with these demos. FPGA: this stage, on the Tang Nano 20K as above.

## R3a: the display in 4-word jobs (2026-12-24, `fpga/R3A_BRIEF.md`)
V: Verilator and one Gowin release build. Not run on the board, not tried on a Pi 400.

| Release build | EB (`8f0b3bd`) | with R3a |
|---|---|---|
| Logic (LUT + ALU + 6 x RAM16) | 12,979 | 13,073 (+94) |
| RAM16 | 143 | 151 (+8, the four capture buffers) |
| Registers | 5,544 | 5,536 |
| CLS | 8,411 | 8,417 (82%) |
| Block RAM | 39 | 39 |
| Worst setup slack | 0.566 ns | 1.658 ns (another placement; not a gain to count on) |
| Setup / hold violations | 0 / 0 | 0 / 0 |

In mode 4 the display takes 32 jobs a line instead of 128. `fpga-ebuf` compares every word the port gives the display (four seeds, all four clock edges, 1x to 8x): 0 wrong; `R3A_BUFNO`, `R3A_OWNER`, `R3A_EWE` found.
The engine's speed at 1x with this is not measured yet (`fpga/figures/src/scroll-mode4.mjs`).

## R5: the covered cells of windows 2-7 (F-210)

V, release build by Gowin on the tree with EB and R5, 2026-12-24, one placement: **13,509 cells** (11,004 LUT, 1,647 ALU, RAM16 143), 5,738 registers, **39 block RAM (unchanged)**, worst setup slack 1.361 ns (`clk_mach` to `clk_sd`), worst hold 0.228 ns, 0 violations. EB's release build before it: 12,979 cells, 5,544 registers. So R5 adds about **530 cells and 194 registers**: the plan's limit was 250 cells (**over by about 280**), and the estimate 210-250. Not on a board, not tried on a Pi 400.

## R3a and R5 merged: release build (2026-12-24)

V, one Gowin release build of the merged tree with the port's timing fix, one placement, not run on the board: logic **13,535** (10,978 LUT, 1,651 ALU, RAM16 151), 5,731 registers, **39 of 46 block RAM**, worst setup slack **1.245 ns**, 0 setup and 0 hold violations. Before the fix: 13,633 logic, slack 0.275 ns (under the 0.3 rule; `rsel` to `done_tog` in `ts_sdram_port`).

## R2: sprites, release build (2026-12-24)

V, two Gowin release builds of the R2 tree, one placement each, not run on the board, not tried on a Pi 400.

| Release build | R3a and R5 merged | R2, first build | R2 with the port's timing fix |
|---|---|---|---|
| Logic (LUT + ALU + 6 x RAM16) | 13,535 | 14,449 | **14,242** (+707) |
| LUT / ALU / RAM16 | 10,978 / 1,651 / 151 | 11,563 / 1,752 / 189 | 11,356 / 1,752 / 189 |
| Registers | 5,731 | 6,020 | 6,019 (+288) |
| Block RAM | 39 of 46 | 42 | 42 (+3) |
| Worst setup slack | 1.245 ns | 0.003 ns (under the 0.3 rule) | **0.785 ns** |
| Worst hold slack | | | 0.225 ns |
| Setup / hold violations | 0 / 0 | 0 / 0 | 0 / 0 |

The first build's worst path was the port's arbitration from the controller's `idle_r` back to it; the fix gives the controller a `go` that does not ask `idle` (it takes a job only while idle), in `ts_sdram_port.v`. Fmax after it: `clk_sd` 123.9 MHz (needs 112.9), `clk_mach` 31.6 (28.2), `clk_pix` 58.4 (28.2).

`scld2_spr` alone (S8; synthesis only): 447 LUT, 83 ALU, 41 RAM16, 215 registers, 3 block RAM; the line buffer is one true dual port block (yosys does not infer it, Gowin does). The plan's limits were 850 cells and 5 block RAM: **the step is under both** (707 cells and 3 block RAM in the release build, without `$84`). The module alone, counted the same way, is about 776 before place and route, against 630 for the plan's estimates of its parts. The debug build with R2 has not been built.

After the end review's fix (the walker waits for a `$83` copy), with main merged: one release build, logic **14,123** (11,236 LUT, 1,753 ALU, RAM16 189), 6,019 registers, 42 block RAM, worst setup slack **0.633 ns** (`clk_sd`), worst hold 0.201 ns, 0 violations. The table above is the build before it.

## R3b: picture modes 5 and 6, DMA to video memory (2026-12-26)

V, release build by Gowin on branch modes56-wt, one placement: **16,544 cells** (13,102 LUT, 2,062 ALU, RAM16 230) of 20,736, 6,700 registers, CLS 9,187 of 10,368 (89%), **37 block RAM** of 46, worst setup slack 1.337 ns, 0 setup and 0 hold violations. Fmax, MHz (needed): clk_sd 140.9 (112.9), clk_mach 29.3 (28.2), clk_pix 50.0 (28.2), clk27 159.3 (27). Main's build before it: 16,531 cells, 6,675 registers, CLS 9,266, 34 block RAM; the differences include placement noise, so only the three block RAMs can be put down to this step with confidence.

The first build of this tree met timing with only 0.007 ns (under the 0.3 ns rule): the slot's choice to the clock enable of `eh` (`ts_sdram_port.v`). `eh` is now written a clock after the engine's go, as `bo` already was.

How it is built in the FPGA: all inside the chip, no new outside part. The display reads two picture lines a screen line from video memory in the SDRAM, the line store holds both (512 words), the doubler shows one on each monitor line, the sprites use two line buffers. DMA to video memory goes through the movers, which wait until the drawing engine is free. Tested in simulation only: not on a board, not tried on a Pi 400.

After the review's fixes and the merge of main (menu, send, net), 2026-12-26: one release build, **16,949 cells**, 6,952 registers, CLS 9,378 (91%), 38 block RAM, worst setup slack **1.065 ns** (`clk_sd`), 0 setup and 0 hold violations. Fmax, MHz (needed): clk_sd 128.3 (112.9), clk_mach 29.2 (28.2), clk_pix 53.6 (28.2), clk27 135.6 (27).

## R4 part 1: the screen watch (2026-12-27, F-231)

V, one release build by Gowin with `--place 1`: **18,024 cells** (14,442 LUT, 2,154 ALU, RAM16 238) of 20,736, 7,289 registers, CLS 9,756 of 10,368, **42 block RAM** of 46, worst setup slack **1.229 ns**, worst hold 0.074 ns, 0 violations. Fmax, MHz (needed): clk_sd 131.3 (112.9), clk_mach 31.1 (28.2), clk_pix 53.1 (28.2). The default placement of the same tree met timing with only 0.016 ns (under the 0.3 ns rule), on the SDRAM port's engine path (`bword` to `wd_r`), which this step does not touch. Before this step (`$84` build): 17,776 cells, CLS 9,659, 41 block RAM. After the review's fix (a copy of `bword` for each byte lane, default placement): 18,137 cells, CLS 9,868, 42 block RAM, worst setup slack **0.014 ns** (`bw2` to `wd_r`), 0 violations: still under the rule. The path was the routing between the SDRAM port (bottom left) and the engine's line buffer (top right) and back, in one clock.

With the buffer's answer registered (F-232, 2026-12-27; the copies of `bword` removed), V, release build, default placement: worst setup slack **1.455 ns** (`clk_mach`, T80 to the tape player), worst on `clk_sd` 1.896 ns, worst hold 0.074 ns, 0 violations; **17,978 cells** (14,396 LUT, 2,154 ALU, RAM16 238), 7,309 registers, CLS 9,707 of 10,368, 42 block RAM of 46. Fmax, MHz (needed): clk_sd 143.6 (112.9), clk_mach 29.4 (28.2), clk_pix 51.9 (28.2).

How it is built in the FPGA: all inside the chip, no new outside part. A tap on the stock RAM's write port marks one of 768 cells in one block RAM; a walker reads a marked cell's 8 rows and colour byte through the display RAM's second port in free video phases and hands them to the drawing engine as command 10, once a frame or before a command, `$47`, `$83`/`$84` or a video DMA. Not measured: the time of a sweep of a whole screen (estimated 150,000-300,000 clocks). Not built: `$45` bit 2, modes 3-6, a change of `$58/$59`. Tested in simulation only: not on a board, not tried on a Pi 400.

## R4 part 2: the screen watch in modes 3-6 (2026-12-28, F-236)

V, one release build by Gowin of `f1877c5`, default placement: **17,528 cells** (14,094 LUT, 2,150 ALU, RAM16 214) of 20,736, 7,223 registers, CLS **9,694** of 10,368 (93%), 42 block RAM of 46, worst setup slack **1.034 ns** (`clk_sd`, the SDRAM's `dq_r` to the sprites' buffer, not a path of this step), worst hold 0.074 ns, 0 violations. Fmax, MHz (needed): clk_sd 127.8 (112.9), clk_mach 30.2 (28.2), clk_pix 46.2 (28.2). Before it (F-235): 17,296 cells, CLS 9,465; so 232 cells and 229 slices more, placement noise included (the design estimated 90-170 cells). `--lean` debug build, same source, default placement: 18,739 cells, 7,857 registers, CLS 10,035 (97%), 44 block RAM, worst setup slack 1.227 ns (`clk_mach`), worst hold 0.077 ns, 0 violations.

How it is built in the FPGA: all inside the chip, no new outside part. A stock cell is 1, 2 or 4 runs of the engine's command 10, one picture cell each: a run counter, a bit doubler on the write into the watch's 16-byte parameter bank (rows are asked twice), one 9-bit adder for the view's place in modes 3-6, the 2-bit `$5A` register with its compare, and a one-picture case in the record clear. No block RAM and no engine program words. A whole redraw is 768, 1,536 or 3,072 runs in modes 1-2, 3-4 and 5-6. Measured on the bench, the longest wait of a video write held during a whole redraw: 129,159 machine clocks in mode 2, 253,532 in mode 4, 509,971 in mode 6 (a frame is 469,504). Not measured: the time of a redraw on the board. Not built: the video ROM. Tested in simulation only: not on a board, not tried on a Pi 400.
