# F5 brief: the stock machine on the Tang Nano 20K (for the Sonnet builder)

Written 2026-12-19 by an Opus designer, after the owner's mode 5 picture check confirmed R-X (F-37). **This brief is the spec.** `PLAN.md` F5 is the goal,
`F4_BRIEF.md` and `figures/stock.md` are the machine it puts on the board, `figures/sdram-tester.md` and `figures/clock-tests.md` are what the board has shown. Where this
brief and the plan differ, this brief wins and says so. Every design choice is made here (section 2 lists them as F-43 to F-51). If you meet a choice that is
not here, write it as a design question (`fpga/stuck/F5-<n>.md`) and do not decide it yourself. No HDL was written with this brief; nothing in it is
measured unless marked V.

Marks: **V** measured (on the board, in a bench or in a tool report; one board, one run, one seed unless said), **D** documented (a datasheet, the Technical
Manual, a maker's page), **C** consensus or arithmetic (other projects, emulators, sums done here), **I** our choice or an inference, **U** unknown.
Sources: **TM** the Technical Manual (`~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`), **ACC** `docs/ACCURACY.md`, **JS** `core/` as it stands (read, never
changed), **NN** NextNano (`~/fpga-src/NextNano`, read only, untrusted: its pin file `source/nextNano.cst` and its README; nothing copied, nothing run).

## 0. Rules for this step
- **Do not touch:** `core/` (a stop, `PLAN.md` section 9); the vendored files in `fpga/vendor/`; the F1b and F-37 designs (`fpga/rtl/sd_*`, `tp_*`,
  `fpga/boards/tangnano20k/sd_*`, `tp*`, `sdx.*`) except to read and copy from them; `docs/FPGA_ARCHITECTURE.md` (the owner's). F4's stock RTL in `fpga/rtl/stock/`
  changes in one place only (part 6: the dump port, section 5); its units then run once.
- Commit with `git commit -m ... -- <your paths>` and push after each part whose tests pass; never `git commit -a`, no force-push, no new branch; if a push is
  rejected, do not pull: report it. Every Gowin build and every step-end unit runs under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`.
- **Two strikes** (`PLAN.md` section 2) for your own code. A difference between the HDL machine and the JS machine that is not a fault in your HDL or bench is
  a result: stuck page, stop that line, Opus classifies it.
- Only the impacted tests, once: `node tests/run.mjs --all --jobs 4` (`CLAUDE.md`). Nobody reruns what passed. One STATUS line per part in your report (the
  orchestrator edits `docs/STATUS.md`, `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md`).
- **Nothing is loaded into the board by the builder.** F5 ends with bitstreams that build and meet timing (`PLAN.md` F5). The board checks of section 8 are
  B4's, run by the orchestrator, except the one read of tester X in part 0.
- The decisions of section 2 are already in `DECISIONS.md` as F-43 to F-51 (short rows pointing here). A builder deviation is written in the part's report
  and in `figures/tangnano20k.md`, never silently.

## 1. What F5 builds, and what it does not
The F4 machine (`ts_machine`, unchanged except the dump port) on the board, at 1x: clocks from the MS5351 on pin 10 by scheme R-X, the stock ROM
in block RAM, RAM `$8000-$FFFF` in the SDRAM through our own controller grown from the tester's engine, the picture as DVI at 896 x 524 through a
line doubler, sound through the board's own amplifier, keys from a serial key stream and from a Spectrum membrane, a debug report on the serial port,
a tape player fed from the PC, and a power-on clock check. One bitstream, `out/fpga/build/ts/impl/pnr/ts.fs`.

Not F5 (later parts or steps): the PS/2 receiver (F-41's second route), the Pico firmware (F-42), joysticks (`joy0_n`, `joy1_n` tied to `$FF`),
cartridges, NMI, speeds above 1x and the T1-start read of F-36, the new keys `$20-$25`, the SD card, sound over HDMI (F-19 (d)), every invented
device, the T80 DD/FD patch (F-19 (a)), and loading the board (B4).

## 2. Decisions made in this brief (F-43 to F-51, in DECISIONS.md)
| # | Decision | Why | Mark |
|---|---|---|---|
| F-43 | **Clocks and resets (F-37 R-X built).** rPLL A: CLKIN pin 10 (`clk_ms`, FCLKIN "28.224"), IDIV_SEL 0, FBDIV_SEL 3, ODIV_SEL 8 (VCO 903.168 MHz), CLKOUT 112.896 MHz = `clk_sd`, DYN_SDIV_SEL 4: CLKOUTD 28.224 MHz = `clk_mach` (CLKOUTD_SRC "CLKOUT", the default); CLKOUTP = the chip clock through the ODDR (F-15), with **DYN_DA_EN "true" and the inputs tied to constants** PSDA = `SD_PHASE`, DUTYDA = `SD_PHASE` + 8, exactly the tester's form. rPLL B: CLKIN pin 10, IDIV_SEL 0, FBDIV_SEL 4, ODIV_SEL 4 (VCO 564.48), CLKOUT 141.12 MHz = `clk_ser`, CLKDIV 5 = `clk_pix` 28.224 MHz (mode 5's settings). The 27 MHz crystal (pin 4) runs the clock check, the report and the button. **Power-on clock check:** the machine, the SDRAM controller and the picture are held in reset until both rPLLs lock and one 1-second count of `clk_mach` against the crystal (`ts_fcount`, reused) reads 28,195,776 to 28,252,224 Hz (28.224 MHz +-0.1%); otherwise LED 3 is lit and the report says `CLOCK BAD` with the setup command. Later lock losses and bad counts are counted and reported, not acted on. Reset sequence: crystal domain sets `run` -> two registers into `clk_mach` -> SDRAM controller out of reset (`clk_sd` takes the machine-domain register directly: related clocks) -> its power-up sequence -> `ready` -> machine reset released. A machine reset (S1 or the dev frame, F-47) is a 1 ms pulse on `ts_machine` only: the SDRAM keeps its contents and its refresh, as a real reset keeps RAM. **SD_PHASE:** the middle step of tester X's window read in part 0; step 10 if that read fails (B3's middle at 112.5 MHz, window 5 to 15; at 112.896 MHz a step is 0.554 ns, not 0.556, so the same window to 0.03 ns: C). Fixed, no power-on calibration (answers F-15's open choice) | R-X is chosen and confirmed (F-37, owner 2026-12-19). Tying the dynamic inputs keeps the rPLL in the configuration tester X ran (V) rather than an untried static one. The check turns a board whose BL616 setting was lost into a lit LED and a line of text instead of a machine running at a wrong speed or an SDRAM clocked past its rating. +-0.1% is 30 times the 3.3 ppm offset measured (V) and far inside any 28.224 setting error worth stopping for. The window is 11 of 16 steps wide (V twice), so a fixed phase has about 2.5 ns either side (C); calibration costs a sweep engine for no measured need | V: mode 5 and tester X settings, window. C: arithmetic. U: CLKOUTD and dynamic phase on one rPLL together (each ran alone); the real CLKOUT-to-CLKOUTD phase (the timing report covers it) |
| F-44 | **The picture: the line doubler is the crossing.** The machine's pixel stream (`pix_*`, one pixel every 2 machine clocks) is written, in `clk_mach`, into a two-line buffer (one block RAM used as 2 x 640 x 4 bits: write port `clk_mach`, read port `clk_pix`), window pixels only (`pix_line` 16-255, `pix_col` 64-703, half = `pix_line[0]`). The DVI raster runs in `clk_pix`: 896 x 524, active 640 x 480, horizontal 640 / 56 front / 96 sync / 104 back, vertical 480 / 10 / 2 / 32, both syncs negative (F-10, mode 0 and mode 5's raster, V on the owner's monitors). DVI lines 2k and 2k + 1 show machine line 16 + k from half k[0]. **The only control signal that crosses:** a frame mark (a level in `clk_mach` that toggles at machine line 17, column 0) through two registers into `clk_pix`; the first mark after reset loads the DVI counters to (0, 0) plus a fixed pipeline constant; every later mark is compared with the counters and a difference of more than 4 clocks adds 1 to `SLIP` and reloads them. Nothing goes back. Colours: the simulator's `PALETTE` (`core/scld.js`), generated into a table. Encoder: ours (`ts_tmds.v`, `dvi_out.v`, TLVDS). **Amends F-37 (1):** its "dual-clock FIFO of at least 4 entries" is this line buffer | the doubler needs a line buffer anyway; with both clocks from pin 10 the two domains have the same frequency exactly (V: IN, MACH, PIX equal to the count), so after one alignment nothing drifts and no FIFO logic or handshake is needed. Aligning DVI line 0 to machine line 17 puts each DVI line pair 1,017 and 1,024 pixel clocks clear of the machine's writes on either side into that half (V, sim, per address; the first figure of this brief, 385, compared different addresses; C arithmetic: line L is written up to tick 1792 L + 1406, shown from 1792 (L + 1) to 1792 (L + 1) + 1535, and overwritten from 1792 (L + 2) + 128), so the synchroniser's 2 or 3 clocks do not matter. The SLIP count makes the "never drifts" claim a measurement | V: raster on two monitors (B2, mode 5). C: margins. I: the mark rule |
| F-45 | **ROM and memory map on the board.** **The ROM is in block RAM, filled at build time**: `ts_rom24k` holds HOME (16K) and EXROM (8K) in 12 block RAMs, read on `clk_mach`, initialised by `$readmemh` from `out/fpga/roms/home.hex`, `exrom.hex`, which `fpga/build/roms.mjs` makes from `roms/ts2068-0.rom` and `roms/ts2068-1.rom` (sizes checked: 16,384 and 8,192; SHA-256 printed and written in `figures/tangnano20k.md`), or from the files given with `--home FILE --exrom FILE` (for example the owner's Leap V2 ROMs, MIT). **Licence handling:** the ROM images and every bitstream that contains them stay build products in `out/` (never committed, never attached to a release or put on the site) until the owner decides otherwise (owner task 4); the images are used unchanged, so the copyright messages are unaltered (Amstrad's 1999 condition, `roms/README.md`); `fpga/README.md` gets a paragraph saying this; `CREDITS.md` already covers `roms/` and is not changed. **RAM** `$8000-$FFFF` is in the SDRAM, bank 0: offset o = `ext_addr[14:0]`, row = o[14:10] (rows 0-31), column = o[9:2], byte lane = o[1:0] (DQ bits 8 lane + 7 .. 8 lane), writes with DQM = NOT (1 << lane), reads with DQM 0000. The display RAM stays `ts_dpram16k` (F4). **Bring-up fallback:** build option `--ram bram` puts the 32K in 16 block RAMs instead (ROM, picture and the tape's SDRAM use unchanged); built once at the step end, loaded only if the SDRAM build does not boot | block RAM costs 12 of 46 block RAMs and no logic, needs no SD card, no FAT reader (about 1,000 cells or more, I) and no owner setup; the plan's other ideas (BL616, flash) need a loader too. The repo already carries these ROM files under the terms in `roms/README.md`; a bitstream is a new form of publication that Amstrad's statement (emulators) does not clearly cover and no Timex statement has been seen, so publishing stays the owner's call, as for the files. Byte lanes with DQM keep the 8 MB usable as bytes for L1-L7 (2 M words would not hold 2.5 MB one byte a word). The fallback splits an SDRAM fault from a machine fault in one load | D: Amstrad text as quoted in `roms/README.md`; C: NN fills block RAM with ROM content at build time on this chip (`bram_gowin_filled_single_clock.vhd`); I: the rest |
| F-46 | **The SDRAM controller and its port (F-19 (b) built, F-36 at 1x).** `ts_sdram.v`, grown from `sd_engine.v` (its pin side unchanged: F-15's I/O-cell registers, `dq_r` with no enable, one active-low output-enable register per bit, ODDR chip clock; **plus DQM from four registers that must also land in I/O cells**). **Every access is closed-page** (READ or WRITE with auto-precharge, A10 = 1), one job at a time, **a fixed job length of 12 SDRAM clocks from ACTIVE to the next ACTIVE** (reads, writes and refreshes alike). Timing counts: the tester's nominal ones, which ran on the board and meet F-34's envelope: CL 3, tRCD 3, tRP 3, tRAS 6, tWR 3, tRFC 9, tMRD 3, capture point 0; power-up as the engine (22,500-clock wait, precharge all, two auto-refreshes, mode register CL 3, BL 1). **The port (`ts_sdram_port.v`):** F4's outside-memory contract unchanged (read starts at phase 0 of the RD row, data by phase 6; write posted at phase 6). Every signal between `clk_mach` and `clk_sd` starts and ends in a register: the machine side registers `ext_rd`, `ext_wr`, address and data at the machine edge that ends the tick they are valid in; the SDRAM side takes a request on the first SDRAM clock that sees the register change; the read byte comes back in an SDRAM-domain register that changes only when a CPU read completes, and a machine-domain return register loads it at the edge that starts phase 6 of the RD row and holds it. **Slot rule:** a non-CPU job (refresh, the tape's second port) starts only on the SDRAM clock 10 of a T-state (go at 10: phase 2, the third SDRAM clock) in which no CPU read of RAM was requested at phase 0 (ROM reads never reach the port), and at most one per T-state; refresh comes first. A refresh is due every 640 SDRAM clocks (as the tester) | with related clocks and registers at both ends every crossing is a timed path of one SDRAM clock (F-37 (5)), with no synchroniser. With the slot rule a CPU read never waits: requested at phase 0, go at 6, ACTIVE after 7, READ after 10, data on the pins at 12, rd_q at 16, taken at clock 24 (V, sim: the bench measured 16 in every read). A non-CPU job goes at clock 10 (phase 2, the third SDRAM clock) and runs from 10 to 22 at the latest. A CPU write is posted at phase 6 (clock 24), goes at 30 and ends at 42, which is the next slot, so no slot is lost to a write. The next CPU read of RAM is at least 2 T-states after a write (two memory cycles are at least 3 T-states apart at 1x, I), so it finds the engine idle. A slot is lost only in the T-state of a CPU read request; memory cycles are at least 3 T-states apart, so no more than 1 slot in a row is lost (V, sim). Stops keep their slots, because the phase counter runs on `tick_m`, not on the CPU clock enable. Refreshes are then at most 640 + 64 = 704 clocks apart in ordinary running (V, sim, measured), inside F-34's 1,757; the bench prints the measured gap and the longest run of lost slots. Closed-page and a fixed job length make the latency the same every time, which the tests can then hold exactly. F-36's T1 start is not needed at 1x and is L7's | V: engine on the board (B3, B3b, tester X). D: F-34's figures of comparable parts. C: the arithmetic. U: the die's own timing (F-34) |
| F-47 | **Keys in F5: a serial key stream first, the membrane second; PS/2 and the Pico firmware are later parts.** (1) **Serial key stream:** a UART receiver (115200 8N1 on `clk_mach`: 28,224,000 / 115,200 = 245 exactly) and a parser for the CH9350 state-2 keyboard frame of F-42 (`57 AB 01` and the 8-byte boot report: modifiers, reserved, six usages), **on two pins: 70 (from the PC through the BL616's serial bridge: developer and orchestrator) and 71 (the Pico bridge's GP0, later, F-42)**, one receiver and parser each, one shared lookup. A gap of more than 2 ms between bytes restarts the parser. (2) **The HID table** is generated from the simulator's PC key map (`app/pc-keyboard.js`: Shift = CAPS SHIFT, Ctrl = SYMBOL SHIFT, Alt alone = both shifts (EXTEND), Esc = BREAK, Tab = EDIT, Backspace = DELETE, Caps Lock, the arrows, the stock SYMBOL SHIFT characters with "a typed character brings its own shifts", US layout) by `fpga/gen-keys.mjs` into a 512 x 16 table (usage and shift in, up to two matrix keys out) in one block RAM, looked up one usage at a time when a frame arrives. (3) **Membrane:** NN's 13 pins (F-41 (3)), rows driven low one at a time and otherwise left floating (output enable), columns on the FPGA's pull-ups through two registers, each row held 1,024 machine clocks (36.3 us) and read at its end, a whole scan 290 us; no debounce (the stock keyboard has none; the ROM's key scan handles bounce, I). (4) `keys_n` = membrane AND stream 70 AND stream 71, bit for bit. (5) **Developer frames, on pin 70 and, if pin 70 turns out not to receive, on pin 71 as well** (the Pico never sends them, so accepting both costs nothing; a 3.3 V USB-serial adapter on pin 71 is then the developer's route, 115200 8N1): `57 AB 81` machine reset; `57 AB 82 n d1..dn s` append n (1-255) tape bytes, s = their sum mod 256 (a wrong sum drops the frame and counts `TAPE ERR`); `57 AB 83` clear the tape; `57 AB 84` play; `57 AB 85` stop; `57 AB 86` send a screen dump. **Amends F-41 and F-42 (4) by reference:** the FPGA half of the end-user route is built in F5, before the membrane; PS/2 moves after B4 | the stream on pin 70 lets the orchestrator type at BASIC with no owner and no new parts, which makes B4's typing check readable over the serial port (rule 7), and it is the same receiver the Pico needs, so it is built once; the membrane is the stock keyboard and a few lines (F-41). Generating the table from the simulator's map keeps the three forms alike ("one machine, three forms"). One shared block-RAM table is smaller than two tables in logic | C: CH9350 frame (F-42, maker's datasheet as read there); V: pin 69 TX; U: whether the BL616 bridge passes bytes from the PC to pin 70 (settled in part 0 by the echo bitstream, below), and pin 71 on the header (C, NN wires it to an outside board) |
| F-48 | **Sound through the board's amplifier.** I2S to the MAX98357A: BCLK = `clk_mach` / 10 = 2.8224 MHz = 64 x 44,100, LRCLK = / 640 = **44,100 Hz exactly**, Philips format, 16-bit signed sample in each 32-bit slot (MSB one BCLK after the LRCLK edge), the same sample left and right, all outputs from registers on `clk_mach` (no clock net to a pin), PA enable driven high once `run` is set. The level each machine clock is the simulator's mix: (speaker XOR MIC) + 0.25 x the tape signal while a tape plays + the AY (`ay_mix`) at the weight `core/sound.js` gives it (read it; write the numbers in the part's note); summed over the 640 clocks of a sample, scaled by one hard multiplier, then the simulator's amplifier low-pass (`AMPLIFIER_TAU_T`) as a one-pole filter with the nearest power-of-two shift, then a one-pole DC block with shift 8 (about 27 Hz) | 28.224 MHz is exactly 640 x 44.1 kHz, so the sample rate needs no clock of its own (C); the MAX98357A needs no master clock (D, maker's datasheet as summarised in `FPGA_BOARD_CHECK.md` and NN's use); HDMI sound is not wanted now (F-19 (d)). The DC block keeps a steady speaker level out of a class-D speaker (I); it is the one place the board's sound differs on purpose from the simulator's | C: pins and the amplifier (NN, Sipeed's page); D/C: I2S format; I: weights as JS |
| F-49 | **Debug readback and developer tools.** A report on pin 69 (`ts_uart_tx` at DIV 234 from the crystal, V on the board), once a second and also when the clock check fails: a block of 32-character lines starting with `TS2068 FPGA` and ending with an empty line (section 4.4), made by a small sequencer from a text template in one block RAM (no 8,192-bit vector as in the clock tests). Values cross into the crystal domain by a toggle handshake (request toggle and acknowledge toggle, two registers each way; the values are held still while copied). **Frame CRC:** CRC-32 (IEEE, reflected, start FFFFFFFF, final XOR) over the 640 x 240 window pixels of each frame, one byte each (colour number, 8 folded to 0, rows in order), the same bytes F4's `.frames` hold; the report shows the last whole frame's. **Screen dump** (dev frame 86): the two display files (`$4000-$5AFF` and `$6000-$7AFF`), `$FF` and the border, read through the display RAM's port B in phases 2 to 7 (the picture reads it only in phases 0 and 1, F-27), one byte per handshake, sent as hex after the current report. The CPU is never held for it. **Last M1 address** (`PC`) sampled at the report. Tools: `tools/fpga-read.mjs --machine` (one block), `tools/fpga-screen.mjs` (asks for a dump, prints the screen as text through `core/` from outside and writes a PNG), `tools/fpga-keys.mjs` (sends key chords and the developer frames), `tools/fpga-tape.mjs FILE.tap` (clears, sends, checks LEN and SUM in the report, resends once if they differ) | every B4 check is then text the orchestrator reads (rule 7); the copyright screen is static, so its CRC on the board can be compared with the JS machine's at any frame after boot without lining up frame numbers; reading port B in its free phases keeps the dump invisible to programs | V: TX path. C: CRC-32. I: the rest |
| F-50 | **Tape from the PC.** TAP bytes from the developer frames go into SDRAM bank 1 (byte address t: row t[20:10], column t[9:2], lane t[1:0]; up to 2 MB) through the port's second user (slot rule, F-46). `ts_tape.v` plays them into `ear` as a tape: the standard ROM loader's pulses in T-states (pilot 2,168, 8,063 pulses for a header block (flag below 128) and 3,223 for data, sync 667 and 735, bit 0 two pulses of 855, bit 1 two of 1,710, a pause after each block) taken from the simulator's player, which is the reference: the test compares edges with it. Starts on dev frame 84, stops at the end or on 85; `ear` is 1 when not playing. No loader detection (the simulator's tape deck starts by itself; here the PC tool says play) | programs reach the stock machine the stock way: the ROM's own LOAD reads `$FE` bit 6, so nothing in the machine changes and B4 can load programs from the set. A tape player is ordinary FPGA logic (FPGA-feasible); the TAP buffer uses SDRAM that is otherwise idle, not block RAM | C: pulse lengths (the ROM's loader, emulator consensus; the JS player is TSRun's, used only as a test oracle, `CREDITS.md`); I: the rest |
| F-51 | **Pins** (`fpga/boards/tangnano20k/ts.cst`, from one table in `pins.mjs`, section 4.3): crystal 4, MS5351 CLK0 10, TMDS 33-40, the in-package SDRAM by its port names, report TX 69, key stream from the BL616 70, from the Pico 71, membrane rows A8-A15 on 26 27 16 15 28 25 29 30 and columns D0-D4 on 73 74 80 85 77 (NN), amplifier PA enable 51, data 54, LRCLK 55, BCLK 56 (NN), LEDs 2-5 on 17-20, S1 (reset) 88. **Not used:** 11 and 13 (MS5351 CLK1 and CLK2; 13 is also NN's BL616 SPI clock), 75, 76, 86 (NN's BL616 SPI), 41 and 42 (reserved for PS/2, F-41). LEDs 0 and 1 (15, 16) are membrane rows, so status uses LEDs 2-5 only; the joystick's pins are chosen when it is built (NN's 17-20 and 31 would take the LEDs). Columns D2 and D3 (80, 85) are also the microSD socket's DAT2 and DAT1 (NN's pin file), so the membrane and a 4-bit SD card cannot share them later | the membrane pins are already in the owner's wiring list (F-41 (3)); the rest are pins that have run in our designs or that NN uses on this board | V: 4, 10, 33-40, SDRAM, 69, 15-20 as LEDs; C: NN's pins; U: 70 forwarding, 71 on the header, S1's level (handled, section 4.2) |

## 3. Clocks, crossings and resets in one place
| Clock | From | Frequency | Runs |
|---|---|---|---|
| `clk27` | crystal, pin 4 | 27 MHz | clock check, report UART, S1 debounce, LED 3 |
| `clk_ms` | MS5351 CLK0, pin 10 | 28.224 MHz (V: 28.223909 against the crystal) | the two rPLL inputs; a counter for the report (IN) |
| `clk_sd` | rPLL A CLKOUT | 112.896 MHz | `ts_sdram` and the SDRAM side of `ts_sdram_port` only |
| `clk_mach` | rPLL A CLKOUTD (/4) | 28.224 MHz | `ts_machine` (with `tick` = 1), ROM, the port's machine side, line-buffer writes, keys, audio, tape, CRC, dump reader |
| `clk_ser` | rPLL B CLKOUT | 141.12 MHz | the four OSER10 only |
| `clk_pix` | CLKDIV 5 of `clk_ser` | 28.224 MHz | DVI raster, line-buffer reads, palette, TMDS |

**Crossings, the complete list (anything else is a review finding):** (the machine reset `mrst` also crosses `clk_mach` -> `clk_pix`, through two registers, to clear the doubler's `synced`; and `mrst` is high for every hold of the machine, 4.1.) `clk_mach` <-> `clk_sd`: registers both ends, related, timed (F-46). `clk_mach` -> `clk_pix`: the line
buffer (a dual-clock block RAM) and the frame mark through two registers (F-44), and (F6, HDMI build only) the sample: held 640 clocks, with a toggle through two registers (`ts_hdmi_xs`). `clk_mach`, `clk_pix` (SLIP) -> `clk27`: the report's toggle handshake. `clk27` ->
`clk_mach`: `run`, the S1 reset request and the dump and report requests, each through two registers. `clk27` -> `clk_pix`: `run` (the picture's reset and the frame-mark logic's start), through two registers in `clk_pix`; with `run` low the raster is held at (0, 0). `clk_ms`, `clk_mach`, `clk_pix` -> `clk27`: `ts_fcount` (as in the
clock tests, V). **Timing file `ts.sdc`:** `create_clock` on pins 4 and 10; `clk_sd` and `clk_mach` as clocks of rPLL A, `clk_mach` declared as generated from `clk_sd`
divided by 4 (`create_generated_clock`), so Gowin times their paths at one SDRAM clock; `clk_ser` and `clk_pix` likewise from rPLL B; groups declared
asynchronous: {`clk27`}, {`clk_ms`}, {`clk_sd`, `clk_mach`}, {`clk_ser`, `clk_pix`}. No multicycle path, no false path inside a group. The builder checks in
Gowin's report that the machine-SDRAM paths are listed with an 8.858 ns requirement; if Gowin does not accept the generated-clock form, that is a stuck
page (never two unrelated clocks for the same rPLL).

## 4. The top level
### 4.1 Files (ours, MIT, one module a file)
| File | Module | What | Part |
|---|---|---|---|
| `fpga/rtl/board/ts_sdram.v` | `ts_sdram` | the controller (F-46) | 1 |
| `fpga/rtl/board/ts_sdram_port.v` | `ts_sdram_port` | machine side, slot rule, byte lanes, second user, counters | 1 |
| `fpga/rtl/board/ts_rom24k.v` | `ts_rom24k` | HOME and EXROM in block RAM | 2 |
| `fpga/rtl/board/ts_board_mem.v` | `ts_board_mem` | F4's `ext_*` port to ROM or SDRAM port (or `--ram bram`); `ext_rdata` mux | 2 |
| `fpga/rtl/board/ts_doubler.v` | `ts_doubler` | line buffer, DVI raster, frame mark, SLIP, palette | 3 |
| `fpga/rtl/board/ts_uart_rx.v` | `ts_uart_rx` | 8N1 receiver | 4 |
| `fpga/rtl/board/ts_keyframe.v` | `ts_keyframe` | frame parser (keyboard and developer frames) | 4 |
| `fpga/rtl/board/ts_hidkeys.v` | `ts_hidkeys` | table lookup to 40 key bits, two sources | 4 |
| `fpga/rtl/board/ts_membrane.v` | `ts_membrane` | row scanner | 4 |
| `fpga/rtl/board/ts_audio.v` | `ts_audio` | mixer, filters, I2S | 5 |
| `fpga/rtl/board/ts_report.v` | `ts_report` | template sequencer, handshake, dump sender | 6 |
| `fpga/rtl/board/ts_framecrc.v` | `ts_framecrc` | CRC-32 of the window | 6 |
| `fpga/rtl/board/ts_board_rst.v` | `ts_board_rst` | clock check, reset sequence, S1 | 6 |
| `fpga/rtl/board/ts_tape.v` | `ts_tape` | TAP player | 7 |
| `fpga/boards/tangnano20k/ts_top.v`, `ts.cst`, `ts.sdc`, `pins.mjs` | `ts_top` | PLLs, CLKDIV, ODDR, tri-states, pins | 8 |
**Machine-reset wiring (part 8, `mrst`):** `mrst` goes to the port and the doubler and is high for *every* hold of the machine: the 1 ms reset (S1, dev frame 81) **and** the wait for the clock check, the SDRAM's power-on and `ready` (the machine's reset is released only when all are done). Otherwise the slot signal (`ph` = 1 of `ts_vclock`) never comes while the video counters are stopped, and the refresh stops for 28,224 clocks (a 1 ms reset) or the whole wait. A slot job right after `mrst` falls can push a RAM read's byte to `rd_q` at clock 23 (one clock of margin before it is taken at 24); it cannot happen on the board, since the CPU restarts in ROM.

Reused unchanged: `fpga/rtl/stock/*` (one port added in part 6), `ts_tmds.v`, `dvi_out.v`, `ts_uart_tx.v`, `ts_meas.v` (`ts_gate`, `ts_fcount`).
Generated (by scripts, into `out/`, never committed): ROM hex (`fpga/build/roms.mjs`), the key table (`fpga/gen-keys.mjs`), the palette and the
report template (`fpga/gen-board.mjs`). Simulation (`fpga/sim/board/`): benches and `build.mjs` as `fpga/sim/machine/build.mjs` (hash stamp written last,
under its own `flock`).

### 4.2 Behaviour that is not in section 2
- **Two-clock benches.** The C++ benches make `clk_sd` and derive `clk_mach` as one rising edge every 4, with the machine edge on SDRAM edge 0, 1, 2 or 3
  of each group (an argument), and `clk_pix` at the machine frequency with a phase given in eighths of a period. No test depends on which phase the
  board has (U), so every bench that crosses runs at more than one.
- **S1 (pin 88):** its level is sampled at the end of the power-on clock check as the idle level; a level different from idle for 20 ms is a press, which
  resets the machine once on release. So the button's polarity need not be known (U).
- **LEDs (active low, as `tp_top` and `sd_top` assume):** LED 2 `run`, LED 3 clock bad, LED 4 frame beat (bit 5 of the frame count), LED 5 SDRAM ready.
- **`tick`** is 1 on every `clk_mach` edge (1x). EAR comes from `ts_tape`; `joy0_n`, `joy1_n` are `8'hFF`; MIC goes only to the mixer.

### 4.3 Pin table (`pins.mjs` exports it; `ts.cst` is written from it by `gen-board.mjs`; all LVCMOS33 unless said)
| Port | Pin | Settings | Mark |
|---|---|---|---|
| `clk27` | 4 | PULL_MODE=NONE | V |
| `clk_ms` | 10 | PULL_MODE=NONE | V (GCLKT_6 in Gowin's report, mode 5) |
| `O_tmds_clk_p`, `O_tmds_data_p[0..2]` | 33,34 / 35,36 / 37,38 / 39,40 | LVDS25 as `tpc.cst` | V |
| SDRAM (`O_sdram_*`, `IO_sdram_dq`) | in-package | the exact names of `sd_top.v` (`stuck/F1-1.md`), no pin lines | V |
| `uart_tx` | 69 | PULL_MODE=UP DRIVE=8 | V |
| `key_rx_dev` | 70 | PULL_MODE=UP | C, forwarding U |
| `key_rx_pico` | 71 | PULL_MODE=UP | C (on the header: NN wires it out), U |
| `kb_row[0..7]` (A8-A15) | 26 27 16 15 28 25 29 30 | driven 0 or Z | C (NN README; F-41 (3)) |
| `kb_col[0..4]` (D0-D4) | 73 74 80 85 77 | PULL_MODE=UP | C (NN README) |
| `pa_en`, `i2s_din`, `i2s_lrck`, `i2s_bclk` | 51, 54, 55, 56 | DRIVE=8 | C (NN pin file) |
| `O_led[2..5]` | 17, 18, 19, 20 | as `tpc.cst` | V |
| `btn_s1` | 88 | PULL_MODE=NONE | C (NN pin file: "S1") |

### 4.4 The report block (32 characters a line, padded with spaces; one block a second)
```
TS2068 FPGA <8 hex: git commit>       (truncated to 32)
CLOCK OK|BAD MACH 28.223909
IN 28.223909 PIX 28.223909
LOCK A1 B1 LOST A0000 B0000
RUN 1 RESETS 0001 SECS 000123
FRAMES 00001234 SLIP 0000
CRC 1234ABCD PC 1234
SDRAM RD 0012345 WR 0001234
REF 0168005 GAP 0712 LATE 0000
KEYS 0000000000 HID 0012 ERR 00
AUD 44100 PEAK 12345
LEN 000000 SUM 0000 ERR 00 P0
```
RD, WR, REF: counts in the last second (REF about 168,000: the timer asks for a refresh every 640 clocks, 112,896,000 / 640 = 176,400, but a refresh waits for the next free slot, so on the board it came to 168,005 a second, 672 clocks apart; the first estimate of 176,400 was too high, 2026-12-19). GAP: the longest gap between refreshes in the last second, in SDRAM clocks
(must stay under 1,757). LATE: CPU reads whose byte was not in the SDRAM-domain register by SDRAM clock 23 of the T-state (must be 0). KEYS: `keys_n` inverted
as 10 hex digits (1 = down; row A8 in the low 5 bits). HID: keyboard frames taken (both pins); ERR: frames dropped. AUD: I2S frames counted against the
crystal in the last second, and the largest |sample|. LEN: tape bytes held, SUM: their 16-bit sum, ERR: bad frames, P: playing (the one name for the tape's byte count is LEN everywhere). With `CLOCK BAD` the block has one more
line: `SET: clk set 0 0 28224k;clk save` (exactly 32 characters) (and the next report repeats until the check passes). The dump, after a block: `DUMP FF xx BORDER x`, 432 lines of
64 hex digits (13,824 bytes at 32 bytes a line; file 0 then file 1), `END`, an empty line.

## 5. Parts, in order (commit and push each when its tests pass)
Each part: what, its tests (one `node` command each through `tests/run.mjs`), an FPGA note and a size guess in Gowin logic cells (LUT + ALU + 6 x RAM16;
all **I**, replaced by the figures of part 8).

### Part 0. Tools and the generated tables (no RTL yet)
1. **Board task, the only one in F5 (orchestrator, no owner, 2 minutes):** load `out/fpga/build/sd_x/impl/pnr/sd_x.fs`, `node tools/fpga-read.mjs`, copy
   the line `USING PHASE p CAP c WINDOW w` into `figures/tangnano20k.md`. **Also in this task, the echo bitstream** (`fpga/boards/tangnano20k/echo_top.v`, built by
   `node fpga/build/build.mjs echo`; about 10 cells: pin 70 straight to pin 69 through a register on the crystal clock, nothing else): load it, then send a byte over
   `/dev/ttyUSB1` with the BL616 bridge (115200 8N1) and read what comes back on the same port: bytes returned means pin 70 receives and the report port (69) works
   in both directions; nothing returned means pin 70 does not receive, and the key and tape routes use pin 71 (F-47 (5)) with a USB-serial adapter, to be known
   before part 4. The builder runs this itself and reports what it saw (the one board load F5 allows besides tester X). `SD_PHASE` = p if c is 0 and w is 8 or more; else 10, and the line goes in the report.
2. `fpga/build/roms.mjs`: ROM files to hex, size checks, SHA-256. `fpga/gen-keys.mjs`: the key table (F-47 (2)); if a table it needs is not exported by
   `app/pc-keyboard.js`, add only the word `export` there (the app tests that cover the file run once). `fpga/gen-board.mjs`: the palette from `core/scld.js`
   `PALETTE`, the report template, `ts.cst` from `pins.mjs`.
3. `fpga/sim/board/`: the two-clock bench harness (4.2) and its build script.
**Tests** (unit `fpga-board-gen`, Node only, a few seconds): ROM hex reads back to the files byte for byte; every key-table entry equals the simulator's
chord for that key and shift (the generator and the test import the same JS map; the test also checks 20 entries written out by hand in the test: A, Z,
1, 0, Enter, Space, Backspace, Esc, Tab, the four arrows, Shift+2, Shift+', Ctrl+P, Shift+;, ',', '.', '/', Alt alone); the palette equals `PALETTE`; every pin of
`ts.cst` is in the table of 4.3, none twice, none of 11, 13, 41, 42, 75, 76, 86. **Planted:** the same checks run on a copy of the key table with one wrong entry (for example the entry for `A` changed by one key bit) and the test requires the comparison to fail, so a check that cannot fail is found.
**FPGA note:** none (tools). Size: 0.

### Part 1. The SDRAM controller and its port
`ts_sdram` and `ts_sdram_port` as F-46. Ports of the port module: machine side `clk_mach`, `ext_addr[16:0]` (bit 16 = RAM), `ext_rd`, `ext_wr`, `ext_wdata`,
`ph[2:0]` (from `ts_vclock`), `ram_q[7:0]` (the return register), `rst_sd_n` (the machine-domain `run` register, the SDRAM side's reset), `mrst` (the machine is held in reset: every SDRAM clock is a slot), `gap_clr`; second user `t_req`, `t_we`, `t_addr[20:0]`, `t_wdata`, `t_done` (toggle), `t_q`; counters
for the report; `dbg_rd_load`, `dbg_slot`, `dbg_slot_lost` (bench probes, unused on the board); SDRAM side `clk_sd` and the engine's pin ports plus `dqm`.
**Tests** (unit `fpga-board-sdram`; bench `fpga/sim/board/sdram_bench.cpp` on `fpga/sim/sd_model.v` with F-34's defaults, under 30 s):
1. A CPU model drives the machine side as T80 does at 1x (reads at phase 0 of RD rows, writes at phase 6, at least 3 T-states apart, random addresses in
   `$8000-$FFFF`, random bytes, long runs of back-to-back cycles and stopped T-states mixed in) for 200,000 T-states with the machine edge on each of the 4
   SDRAM edges (4 runs): every read equals a reference array; the byte reaches the return register at the same SDRAM clock of the T-state in every read
   (printed; expect about 16) and never after clock 23; the model reports 0 timing violations and no refresh gap over 1,757 clocks; LATE 0.
2. The second user writes and reads 4,096 bytes of bank 1 at random while test 1's traffic runs: data equal, CPU read clocks unchanged (the slot rule).
3. Byte lanes: writes to the four bytes of one word one at a time, each read back, the other three unchanged (DQM).
4. Planted: the model's fault injection flips one bit of one word: the test finds it at that address (reports a data error, exit 1 inside the planted
   run, which the test expects).
5. Power-up: no command but NOP before 22,500 clocks; then precharge all, two refreshes, mode register (checked in the model's command log).
**FPGA note.** In the FPGA: the engine (about 120 lines, its pin side as the tester's), the port's registers and slot logic, counters. Outside: the
in-package SDRAM. Memory: 32K of 8 MB used for RAM, 2 MB for tape. Timing: everything in `clk_sd` registered (the tester's margin was 1%; this design has no
sweeps, so the controller should have more, I). Unknown: the die's own timing (F-34). Guess: 350 to 600 cells.

### Part 2. The board's memory: ROM, RAM, the machine on them
`ts_rom24k` and `ts_board_mem`: `ext_addr[16]` = 0 reads the ROM (address `ext_addr[14:0]`: HOME `$0000-$3FFF`, EXROM `$4000-$5FFF` as F4 4.3),
1 goes to the port; `ext_rdata` = ROM byte or `ram_q` by the registered `ext_addr[16]` of that read. `--ram bram` (a define) replaces the port by 16
block RAMs. The machine bench gets a board-memory build (`-DBOARD_MEM`): `ts_machine` + `ts_board_mem` + `sd_model` with the two clocks; the RAM backdoor
writes and reads the model's array (Verilator public access) in the lane order of F-45, and the ROM from the same hex files.
**Tests** (two units, each under 30 s once built; F4's tools, everything from the HDL; about 61 frames at two edges do not fit in one): **`fpga-board-mem`**: boot 5
frames and `paging` 3 frames compare exit 0 with RAM equal at the end, each with the machine edge on SDRAM edges 0 and 2; planted `--plant-mem` still found (now in
the model); the `--ram bram` build boots 5 frames equal. **`fpga-board-memmix`**: int-mix 20 frames at one edge (edge 0; F4 needed 26 s for int-mix alone), RAM equal
at the end; the same program at edge 2 runs inside the step-end `fpga-board-programs`. **Step-end, by name:** `fpga-board-boot` (300 frames, rows, RAM and frames equal, "Timex Computer" on the JS side, as
`fpga-stock-boot`) and `fpga-board-programs` (androids, 150 frames from its snapshot: the most RAM traffic of the three).
**FPGA note.** In the FPGA: 12 block RAMs of ROM, a multiplexer. Outside: the SDRAM. Timing: the ROM answers in one machine clock, far inside the 6-tick
budget (V at latency 1, F4). Unknown: none beyond part 1. Guess: 30 to 60 cells, 12 block RAMs (28 with `--ram bram`).

### Part 3. The picture: line doubler, DVI raster, frame mark
`ts_doubler` as F-44; TMDS words from `ts_tmds` (as the test pattern).
**Tests** (unit `fpga-board-video`; bench `fpga/sim/board/video_bench.cpp`: `ts_machine` on F4's memory model, boot 3 frames, then 2 frames of `modes`'
start, with `clk_pix` at phases 0, 3/8 and 7/8 of a period):
1. The TMDS words are decoded (as `tp_bench`) into 640 x 480 frames; each DVI frame equals the JS window frame of the same machine frame with every row
   twice, through the palette (the frames from F4's writer).
2. Syncs and data enable at exactly F-44's positions; 896 x 524 clocks a frame; SLIP 0 for every phase.
3. Planted: 8 `clk_pix` edges dropped in frame 2 (more than F-44's 4-clock threshold; one edge would be inside it and must give SLIP 0, which the test also checks): SLIP 1, the next frame equal again.
4. The 2-line margin: the bench records, for every line-buffer read, how many pixel clocks remain before the machine writes that address again; the
   smallest is printed and must be over 300.
**FPGA note.** In the FPGA: one block RAM, two counters, the palette (16 x 24 bits), three encoders, four OSER10. Outside: the HDMI socket (TLVDS, V).
Timing: `clk_pix` 28.224 MHz (the test pattern's encoders reached 74 MHz, V). Unknown: other monitors (B2 tried two). Guess: 300 to 500 cells, 1 block RAM.

**Mid-step Opus review after part 3** (section 9). Its findings (fixed in the first commit of the next session): M1 a machine reset is not a slip (the doubler takes `mrst` through two registers into `clk_pix` and clears `synced`, so the next mark reloads without counting; test: a dev reset frame leaves SLIP 0); M2 `mrst` wiring (4.1); M3 the figures of F-44 and F-46 above are the bench's.

### Part 3b. A skeleton of the board top in Gowin, before the rest is built (one run, no board load)
A skeleton `ts_top`: the two rPLLs, CLKDIV, the ODDR, `ts_machine` (F4), `ts_board_mem` (ROM and the SDRAM port and controller), `ts_doubler` with `ts_tmds` and the four OSER10 (as `tpc_top`), `ts.cst` and the first `ts.sdc` (section 3); keys, audio, report, tape tied off. **One Gowin run** (`node fpga/build/build.mjs ts`; no board load). **Checks:** 0 setup and 0 hold violations with the machine-SDRAM paths timed as one 8.858 ns domain (`clk_mach` and `clk_sd`; look at the CLKOUT to CLKOUTD skew hold paths, and that Gowin accepts `create_generated_clock`); `iobcheck` 117 of 117 SDRAM registers in I/O cells; the ROM takes 12 block RAMs (if `ts_rom24k.v` rounds up to 16, split it into a 16K array and an 8K array); the line buffer takes 1 block RAM. A failing path is pipelined once; a second failure is a strike: stop and report. The figures go into `figures/tangnano20k.md`. This tells the cost of the SDRAM design and the generated-clock form before parts 4-7 are written on top of it; part 8 then adds the rest.

### Part 4. Keys: the serial stream and the membrane
`ts_uart_rx` (start bit found by sampling at 16 per bit, data sampled at the bit middle; a framing error drops the byte and counts ERR), `ts_keyframe`
(header `57 AB`, then the type byte: 01 keyboard, 81-86 developer frames on either pin; the 2 ms gap rule), `ts_hidkeys` (on each keyboard frame: modifiers
and the six usages looked up in the table in turn, the 40 bits of that source rebuilt and swapped in at once; a report of all zeros releases all keys),
`ts_membrane` (F-47 (3)).
**Tests** (unit `fpga-board-keys`; bench on the blocks alone, bytes sent as 115200-baud bit streams on the machine clock):
1. For every usage in the table, with no modifier, with Shift, with Ctrl: `keys_n` equals the generated reference; six keys at once; release.
2. Both pins at once with different keys: `keys_n` is the AND; the developer frames are acted on from either pin (each parser keeps its own state; a frame is never mixed across pins).
3. Developer frames: 81 gives one reset pulse of 1 ms; 82 with a good sum delivers its bytes in order to the tape port, with a bad sum none and ERR + 1;
   83-86 give their one pulses.
4. A byte at 115200 x 1.02 and x 0.98 is still received (the BL616's and the Pico's rates are not ours, U).
5. Membrane: a model of the 40-key matrix (no diodes; each key a resistor of 500 ohms between its row and column, the pull-up a 50 kOhm resistor and 100
   pF per line: I) with keys pressed and released at random: `keys_n` equals the pressed set within one scan (290 us) after each change. 6. Planted: the model with two columns swapped (D1 and D2 wired the other way round): the test must find the difference (a key reads as its neighbour) and fail inside the planted run, which it expects.
**FPGA note.** In the FPGA: two receivers, two parsers, one shared block-RAM table, an AND, the scanner. Outside: 13 wires (membrane), a Pico later.
Timing: everything on `clk_mach`. Unknown: the membrane's resistance and the pull-ups' value (the settle time is 36 us against about 5 us for 50 kOhm and
100 pF, C), the BL616 forwarding. Guess: 200 to 400 cells, 1 block RAM.

### Part 5. Sound
`ts_audio` as F-48.
**Tests** (unit `fpga-board-audio`; bench on `ts_audio` alone): LRCLK edges exactly every 320 machine clocks, BCLK every 5; 16 bits each slot, MSB one
BCLK after the LRCLK edge, both slots equal; a speaker square wave, MIC, the tape bit and an AY level each give the steady level the formula gives (the
JS weights printed beside); the DC block brings a constant input to 0 within 1 s; no sample overflows at the largest input. PA enable follows `run`. Planted: the LRCLK divider set to 639 instead of 640 (and BCLK to /9): the same edge-spacing test must fail inside the planted run, which it expects.
**FPGA note.** In the FPGA: an accumulator, one hard multiplier, two shift-and-add filters, a shift register. Outside: the board's amplifier and a
speaker. Unknown: how the result sounds against a real 2068 (no probe). Guess: 100 to 250 cells, 1 multiplier.

### Part 6. Report, clock check, reset, CRC, dump
`ts_board_rst` (F-43), `ts_framecrc`, `ts_report` (F-49, 4.4). **The one change to F4's RTL** (four dump signals and one address port): `ts_machine` gets `dump_req` (in), `dump_addr[13:0]` (in),
`dump_q[7:0]` (out), `dump_ack` (out) and `m1_addr[15:0]` (out, a register holding the address of the last M1 fetch, loaded when M1 and MREQ are both active; the
report's `PC`): `ts_mem` puts `dump_addr` on port B of `ts_dpram16k` in phase 4 of a T-state when `dump_req` is set and takes the byte at
phase 5; in phases 0 and 1 port B carries the picture's address exactly as now. Tied off (`dump_req` 0) in every bench that does not test it.
**Tests** (unit `fpga-board-report`; benches on the blocks with the crystal and the machine clock at their real ratio, the gate shortened by a parameter as
`fpga-clk` does): 1. the clock check passes at 28.224 MHz, fails at 28.18 and 28.27 MHz and with LOCK A low (machine held in reset, LED 3, `CLOCK BAD` and
the SET line); 2. the report decoded from the pin: every line 32 characters, every field equal to the value the bench set; 3. a dump of a display RAM
filled by the backdoor (the UART divisor shortened by a parameter, as `fpga-clk` shortens its gate; the real DIV 234 is checked by test 2 on one line): all 13,824 bytes equal, `$FF` and border right; 4. the CRC of boot frame 4 from the HDL machine equals the CRC Node computes from
the JS `.frames` of that frame; 5. S1 with either idle level: one reset per press. **F4's units `fpga-stock-*` run once** (the dump port changed
`fpga/rtl/stock`): all must pass unchanged.
**FPGA note.** In the FPGA: counters, a 32-bit CRC, a template sequencer and its block RAM, the handshake registers. Outside: the BL616's serial bridge.
Guess: 500 to 1,000 cells, 1 block RAM.

### Part 7. Tape from the PC
`ts_tape` as F-50, on the port's second user.
**Tests** (two units, because a whole tape is about 25 million T-states and cannot be clocked at every SDRAM edge under 30 s). **`fpga-board-tape`** (frames and
storage): a TAP made by `tools/make-tape.mjs` (a short BASIC program: header and data block) sent as developer frames through `ts_uart_rx` and `ts_keyframe` into
`ts_sdram_port` and `sd_model` (both clocks, short tape); the bytes read back from the model equal the file; LEN and SUM equal the file's; a frame with a bad sum
is counted and the tool's resend makes LEN and SUM right. **`fpga-board-tapeplay`** (the player): `ts_tape` on a plain byte array (a bench memory answering in one
machine clock; the machine clock only, no SDRAM, no `clk_sd`): the list of `ear` edges (machine ticks / 8 = T-states) equals the simulator's player's edges for the
same TAP (`core/tsrun/tape.js` driven from outside `core/`), every edge of both blocks, within 1 T-state; stop (dev frame 85) and the pause after each block
checked. The SDRAM second user's slot timing is covered by `fpga-board-sdram` test 2, not here.
The part 7 bench also sends at least 64 KB over the serial (frames of up to 255 bytes) and checks the report's LEN and SUM against the file.
**FPGA note.** In the FPGA: a byte fetcher, a block-length counter, a pulse timer. Outside: none (the PC). Guess: 150 to 300 cells.

### Part 8. The board top, the build, the figures
`ts_top.v` (rPLLs, CLKDIV, ODDR, tri-states for the SDRAM data and the membrane rows, the blocks), `ts.cst` (generated), `ts.sdc` (section 3);
`node fpga/build/build.mjs ts [--phase N] [--static-phase] [--home F --exrom F] [--ram bram]` (one Gowin run; the open flow is not required for SDRAM designs, F-13).
**Checks (not unit tests; `PLAN.md` rule 5):** Gowin 1.9.11.03, one seed: 0 setup and 0 hold violations with `clk_sd` 112.896 MHz, `clk_mach` and
`clk_pix` 28.224 MHz, `clk_ser` 141.12 MHz; the machine-SDRAM paths listed at 8.858 ns; `node fpga/build/iobcheck.mjs` shows every SDRAM register in an I/O cell
(the tester's 113 plus 4 DQM = 117 of 117); pin 10 on a dedicated clock input as in mode 5. A failing path gets one fix (pipelining, as `dly_z` was); a
second failure is a strike; **never a relaxed constraint, a lower clock or a multicycle path**. Then the `--ram bram` build once (it must also meet
timing), and the `--static-phase` build once (DYN_DA_EN "false", PSDA_SEL and DUTYDA_SEL set from `SD_PHASE` as the static strings; CLKOUTD unchanged): the alternative to
dynamic phase if CLKOUTD with the dynamic inputs misbehaves on the board (F-43's U); it must also meet timing and is not loaded unless the first fails. Unit `fpga-board-top`: Verilator lint of `ts_top` with stub models of the Gowin primitives, and the `fpga-board-gen` pin checks on the final file.
**`figures/tangnano20k.md`:** tool, version, commit, settings, marks; logic cells, registers, block RAMs, multipliers, Fmax per clock, worst path per clock,
the I/O-cell count, `SD_PHASE` and where it came from, the ROM SHA-256s, the part guesses beside the figures, the unit times.

### Part 9. Step end
1. Step-end units once, under the heavy lock: `fpga-board-boot`, `fpga-board-programs`.
2. **The Gowin post-synthesis netlist trace** (`PLAN.md` section 4, recommended by `F4_BRIEF.md` section 12): one attempt to run boot 5 frames on Gowin's
   synthesised netlist of `ts_machine` in Verilator with Gowin's primitive models; equal rows mean Gowin's build of T80's VHDL behaves as GHDL's does.
   If Verilator cannot read the netlist or the models in one attempt, write it as a known gap in `figures/tangnano20k.md` (the plan allows that); not a strike.
3. End docs from your report (orchestrator): `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`, `fpga/README.md` (the ROM paragraph, F-45), STATUS.
**End Opus review after part 9** (section 9).

## 6. Units for `tests/run.mjs`
`BOARD_HDL = [...STOCK_HDL, 'fpga/rtl/board', 'fpga/sim/board', 'fpga/sim/sd_model.v', 'fpga/rtl/sd_engine.v', 'fpga/rtl/ts_tmds.v', 'fpga/rtl/ts_uart_tx.v', 'fpga/rtl/ts_meas.v', 'fpga/boards/tangnano20k', 'fpga/gen-keys.mjs', 'fpga/gen-board.mjs', 'fpga/build/roms.mjs', 'app/pc-keyboard.js', 'roms']`
```
'fpga-board-gen':      test(BOARD_HDL, ['gen'], 'fpga-board'),
'fpga-board-sdram':    test(BOARD_HDL, ['sdram'], 'fpga-board'),
'fpga-board-mem':      test(BOARD_HDL, ['mem'], 'fpga-board'),
'fpga-board-memmix':   test(BOARD_HDL, ['memmix'], 'fpga-board'),
'fpga-board-video':    test(BOARD_HDL, ['video'], 'fpga-board'),
'fpga-board-keys':     test(BOARD_HDL, ['keys'], 'fpga-board'),
'fpga-board-audio':    test(BOARD_HDL, ['audio'], 'fpga-board'),
'fpga-board-report':   test(BOARD_HDL, ['report'], 'fpga-board'),
'fpga-board-tape':     test([...BOARD_HDL, 'tools/make-tape.mjs'], ['tape'], 'fpga-board'),
'fpga-board-tapeplay': test([...BOARD_HDL, 'tools/make-tape.mjs'], ['tapeplay'], 'fpga-board'),
'fpga-board-top':      test(BOARD_HDL, ['top'], 'fpga-board'),
'fpga-board-boot':     stepEnd(test(BOARD_HDL, ['boot'], 'fpga-board')),
'fpga-board-programs': stepEnd(test([...BOARD_HDL, 'tests/programs'], ['programs'], 'fpga-board')),
```
One file `tests/fpga-board.mjs <part>`; each exits 77 (NOT RUN) when the tools are missing (`toolsOk()`), and `programs` when the program files are. Fast
units under 30 s warm (rule 3); if one is over, split it before lowering any run. Before editing `tests/run.mjs` run `git status tests/run.mjs`.

## 7. Budget: resources and timing
| Block | Logic cells | Block RAM | Mark |
|---|---|---|---|
| `ts_machine` (F4, with its measuring wrapper) | 3,215 | 9 (8 display, 1 T80) | V (Gowin, one run) |
| SDRAM controller and port | 350-600 | 0 | I |
| ROM | 30-60 | 12 | I (C: 24K / 2K a block) |
| picture | 300-500 | 1 | I (the test pattern with its text box: 786-838, V) |
| keys | 200-400 | 1 | I (F-42's estimate 150-400 for one route) |
| sound | 100-250 | 0 (1 multiplier) | I |
| report, check, CRC, dump | 500-1,000 | 1 | I (the clock tests' report with its picture: 2,314 cells, V) |
| tape | 150-300 | 0 | I |
| **Total** | **about 4,850 to 6,300 of 20,736 (23-30%; about 14,400 usable)** | **24 of 46** (40 with `--ram bram`) | I |
Registers: about 2,500 to 3,500 of 15,750 (I). This leaves the study's room for the invented blocks about as it was (the study's 5,000-5,500 for a stock
machine included its own ROM and video), but the 12 ROM block RAMs are new against the study's count of about 38 of 46 with its blocks (whether that count
had ROM in it is U): if L1-L7 run short of block RAM, the ROM moves to the SDRAM, loaded from the SD card at power-on (a later decision, not F5's).
**Timing (Gowin, one seed, one run each):** `clk_sd` 112.896 MHz is the tight one: the tester met 113.8 and 114.1 MHz (V, 1% margin) with its sweeps; the
controller here is smaller (I). `clk_mach` 28.224: the machine alone reached 42.07 MHz (V); the new machine-domain blocks are counters and tables. `clk_pix`
28.224: 74 MHz in the clock tests (V). Figures are a single seed and include no other seed or temperature.

## 8. After F5: the B4 board checks (orchestrator, over the serial port, no photo) and the owner's tasks
### 8.1 Orchestrator alone (B4 part A; one load per change, `PLAN.md` rule 7)
| # | Do | Read | Pass |
|---|---|---|---|
| 1 | `openFPGALoader -b tangnano20k out/fpga/build/ts/impl/pnr/ts.fs`; `node tools/fpga-read.mjs --machine` | the block | `CLOCK OK`, MACH within 28,221,000-28,227,000, LOCK A1 B1, RUN 1, FRAMES rising by 60 a second, SLIP 0000, LATE 0000, GAP under 1757, REF about 168,000 (was written 176,400; see section 5's RD, WR, REF note) |
| 2 | wait 10 s, read again | CRC | equal to the JS copyright screen's CRC (`node tools/fpga-screen.mjs --js-crc` prints it from a fresh JS machine at frame 300) and unchanged between two reports |
| 3 | `node tools/fpga-screen.mjs` | text and PNG | the copyright line ("Timex" in the text); the PNG looked at by the orchestrator |
| 4 | `node tools/fpga-keys.mjs P 2 SS+K 2 ENTER`; dump | text | `4` on the top line and `0 OK, 0:1` (keyword entry: P gives PRINT); KEYS 0000000000 afterwards, HID rising, ERR 00. If HID stays 0, pin 70 does not receive (the part 0 echo has already settled this): use the 3.3 V USB-serial adapter on pin 71 (the developer frames work there), or a stuck page if no adapter is at hand |
| 5 | `node tools/fpga-tape.mjs out/programs/hangman/hangman.tap`; `fpga-keys.mjs J SS+P SS+P ENTER`; `fpga-keys.mjs --tape-play`; dump every 10 s | LEN line, text | LEN and SUM equal the file's; P1 then P0; the program's own screen (as `tests/programs` shows it in the JS machine) |
| 6 | `fpga-keys.mjs --reset`, read | RESETS, FRAMES | RESETS + 1, frames restart, the copyright CRC again within 10 s |
| 7 | read once a minute for 10 minutes | the block | LOST A0000 B0000, SLIP 0000, LATE 0000, AUD 44100 (+-1) every time |
If 1 shows `CLOCK BAD` or no block: the BL616 setting (`clk set 0 0 28224k`, `clk save`; `clock-tests.md`). If the machine runs but never shows the copyright
CRC: load the `--ram bram` build once; if that one passes, the SDRAM path is the suspect (stuck page with both reports).

### 8.2 The owner (kept few; plain words)
1. **Look at the monitor once** after check 3 passes: the copyright screen, white paper, the border, steady (say what you see; one load).
2. **When the membrane sockets arrive:** wire the 13 jumpers of F-41 (3) (the table in `docs/FPGA_BOARD_CHECK.md`), then type a line on the 48K keyboard and say
   what shows. This is the owner's typed test with real keys (`CLAUDE.md`). Until then, the PC's keys over the serial port stand in.
3. **Optional, sound:** a small 4 ohm speaker on the board's speaker header (not bought yet: `FPGA_BOARD_CHECK.md` lists one), then listen while the
   orchestrator types.
4. **A values question, not blocking:** may a bitstream that contains the stock Timex ROM be published (on GitHub or the site)? Until you say yes, such
   bitstreams stay on this computer; a bitstream with your Leap V2 ROM (MIT) could be published either way.
(Still open from before, not F5's: F-34's request to Gowin for the SDRAM die's timing table.)

## 9. Reviews (a fresh Opus each, never the one whose work is reviewed; nobody reruns passed tests)
**Mid-step, after part 3:** (1) the crossing list of section 3 against the RTL: every signal between clocks is one of the listed kinds; (2) the slot rule
and the read latency figure from the part 1 log, redone by hand for one read and one refresh; (3) closed-page and the 12-clock job length against F-34's
figures; (4) F-15's pin rules kept (no enable on `dq_r`, no reset or initial value on the output enables, DQM registers); (5) the bench reads no JS output
other than what F4's machine bench may read; (6) the doubler's alignment arithmetic and the margin the bench printed; (7) the palette and the generated
tables come from the JS sources, not copies.
**End, after part 9:** parts 4-9 the same way; the timing file (generated clocks, groups, nothing relaxed); Gowin's report (violations, the 8.858 ns paths,
I/O cells); `figures/tangnano20k.md` marks; the ROM handling of F-45 (nothing with the stock ROM committed or published); the owner tasks still few.

## 10. What the builder reports per part (one STATUS line each)
What was built, the units and their results with run times, the measured figures (read latency clock, refresh gap, margins), deviations, the commit. At
the step end the three owner lines of `PLAN.md` section 9.

## 11. Open risks, and who decides
- **The BL616 may not pass bytes from the PC to pin 70** (U; part 0's echo bitstream answers it before part 4). Then B4 checks 3-6 (typing, tape, reset) fail unless
  the frames come in on pin 71: the developer frames are accepted on both pins and the fallback is a 3.3 V USB-serial adapter on pin 71 (the Pico never sends
  developer frames; it is for end users). The machine still boots and reports in any case.
- **CLKOUTD with the dynamic phase on one rPLL** has not run (each ran alone, V). The report's MACH line and the clock check show it at once.
- **SDRAM timing at 112.896 MHz in a bigger design:** 1% margin in the tester (V). One fix, then the ladder; never a lower clock.
- **The machine depends on a setting stored in the BL616** (F-37); the clock check and LED 3 make a lost setting visible; a board of our own carries a
  28.224 MHz oscillator (F-37 (5)).
- **Block RAM for later steps:** the ROM takes 12 (section 7).
- **Membrane pins 80 and 85 are also the SD socket's DAT2 and DAT1** (C): an SD card route later needs other membrane pins or SPI-only use (L5's decision). **Until then there is no microSD card in the socket** while the membrane is wired.
- **ROM publication** is the owner's (8.2, task 4).
- **The 30-second unit rule** with the two-clock benches (the SDRAM model runs every SDRAM clock): split units before lowering runs.

## 12. Out of scope (again, in one place)
`core/` changes; PS/2; the Pico firmware; joysticks; cartridges; NMI; speeds above 1x; the SD card; HDMI sound; invented devices; the T80 DD/FD patch;
loading the board (B4).
