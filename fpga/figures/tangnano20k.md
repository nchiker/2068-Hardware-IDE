# F5: the stock machine on the Tang Nano 20K (figures)

Written by the F5 builder as the parts are built (brief: `fpga/F5_BRIEF.md`). Marks: V measured (one board, one run unless said), D documented, C consensus or arithmetic, I our choice, U unknown.
Part 8 fills in the tool and resource figures; this file so far holds what part 0 measured and generated.

## Part 0

**SD_PHASE (F-43).** Tester X (`out/fpga/build/sd_x/impl/pnr/sd_x.fs`, SDRAM clock 112.896 MHz from pin 10) loaded on the board 2026-12-19 and read on /dev/ttyUSB1 (V, one board, one run):
`USING PHASE A CAP 0 WINDOW 11`, verdict PASS, 2,097,152 words, 0 errors, lock lost 0, CAP0 row `FFFFFPPPPPPPPPPP` (steps 5 to 15 pass). Capture point 0 and a window of 11 (8 or more), so
`SD_PHASE = 10` (the middle of the window; `fpga/boards/tangnano20k/pins.mjs`, `ts_phase.vh`). Fixed, no calibration at power-on.

**Does pin 70 receive? Yes (V, one board, one run).** The echo bitstream (`node fpga/build/build.mjs echo`, `fpga/boards/tangnano20k/echo_top.v`; pin 70 through two synchroniser registers and an output register to
pin 69; 41 logic cells, 25 registers, 0 setup and 0 hold violations in Gowin) was loaded with `openFPGALoader -b tangnano20k out/fpga/build/echo/impl/pnr/echo.fs`. The bytes `41 55 A5 48 65 6C 6C 6F` ("A", 0x55, 0xA5, "Hello")
written to /dev/ttyUSB1 at 115200 8N1 came back unchanged on the same port. So the BL616's bridge passes bytes from the PC to pin 70 and the report port (69) works both ways; the key and tape routes of
F-47 can use pin 70 (pin 71 and a USB-serial adapter stay the fallback the brief names; not needed). Not measured: other baud rates, long runs, bytes sent while the BL616 console is open.

**ROM images (F-45).** `node fpga/build/roms.mjs`: HOME `roms/ts2068-0.rom` 16,384 bytes SHA-256 `6338f94b2ee5000b81a64a4f055b8f1d2db6e669e52cafc11233ff63896fae13`; EXROM `roms/ts2068-1.rom` 8,192 bytes SHA-256
`e52e861bd30c144f174a596233c6f3e5804cff170fdc50d44ba61a1683b8174c`. The hex files and everything built from them stay in `out/`.

**Generated tables.** `fpga/gen-keys.mjs` (512 x 16-bit key table, 210 entries used; format in the file's header; no table entry for `[ ] \\` or F1-F4, which the simulator types as sequences), `fpga/gen-board.mjs` (palette, report template
of 12 lines of 32 characters and 33 fields, `ts.cst` and `ts_phase.vh` from `pins.mjs`). Unit `fpga-board-gen` (Node only, under 1 s).

**Deviations from the brief (part 0).** (1) `ts.cst` and `ts_phase.vh` are committed (generated, checked by the unit); the palette, key table, report template and ROM hex are in `out/`. (2) The key table's character bit means
"Shift adds no CAPS SHIFT of its own" (a typed character, or a chord that already holds CAPS SHIFT), not only "typed character"; the pressed keys are the same. (3) The two-clock harness (`fpga/sim/board/harness.h`,
`build.mjs`) was tried once on a throwaway counter module at all 4 x 8 edge and phase settings (counts equal); its first real user is part 1's bench. (4) `BOARD_HDL` in `tests/run.mjs` lacks `fpga/rtl/board` until part 1 creates it.

## Part 1: the SDRAM controller and its port

Files: `fpga/rtl/board/ts_sdram.v` (controller), `ts_sdram_port.v` (the port), `fpga/sim/board/sdram_top.v`, `sdram_bench.cpp`; unit `fpga-board-sdram` (about 6 s warm after the build, 16 s with the bench rebuilt; limit 30 s).
The model `fpga/sim/sd_model.v` gained READ and WRITE with auto-precharge (A10 = 1: the bank closes at the later of tRAS after its ACTIVE and, for a read, the next clock, for a write tWR after the command); no earlier test used A10 there (`fpga-sdram` re-ran: passes).

**Measured in the bench (V, simulation: the HDL against the model with F-34's defaults, 4 runs of 200,000 T-states, machine edge on each of the 4 SDRAM edges, 4,096 second-user accesses in the same runs, a machine-reset window of 3,600 T-states).**
Per T-state, in SDRAM clocks counted from the machine edge that starts phase 0 of the RD row: request register set 4, taken (c_pend) 5, job taken (go) 6, ACTIVE at the pins after 7, READ after 10, **the read byte is in rd_q (SDRAM domain) at clock 16 in every one of about 104,000 reads**, ram_q (machine domain) loads it at 24, so the margin is 8 clocks and `LATE` stays 0. A CPU write: registered 28, taken 29, go 30, the job runs to clock 42 (= clock 10 of the next T-state).
Slots: the machine register is set at 8, the SDRAM side sees it at 9 and goes at 10. **No slot was lost to a write** (a write's job ends exactly at clock 10 of the next T-state, so the engine is idle then): the lost slots equal the CPU reads one for one, the longest run of lost slots is 1 (reads are at least 3 T-states apart), so the refresh gap stayed at 704 SDRAM clocks (model) / 703 (port's own count), 712 once in the run with the reset window, against 1,757 allowed (F-34). About 9,485 refreshes in 200,000 T-states (640 SDRAM clocks apart when no slot is lost; 176,400 a second at 1x). The brief's figure 640 + 96 + 12 = 748 assumed a slot lost after a write; the measured bound is 640 + 64 = 704. **Deviation from the brief (F-46 text): go at 6, byte in rd_q at 16 not 15 or 'about 16' (a capture register between the request and the go; one clock later and still 8 before it is taken), slot go at clock 10 not 8.**
Second user: the CPU read clock is the same (16) with and without it; 4,096 mixed reads and writes of bank 1 right; the writes go in with DQM masks, byte lanes right (500 words, each byte written alone, all four read back: 8,000 reads right). Planted data error (a bit flipped on a read of one word): found at that address. Power-up (the command log of the model): no command before 22,500 clocks, PRECHARGE (A10 = 1) at 22,501, REFRESH 22,504 and 22,513, MODE (A = 0x030: CL 3, BL 1) at 22,522.

**Added to the brief's port.** `rst_sd_n` (the machine-domain `run` register, used directly as the SDRAM side's reset, F-43), `mrst` (the machine is held in reset: every SDRAM clock is a slot so a machine reset does not stop the refresh; ts_vclock's `ph` stops at 7 in reset, so the refresh could not wait for phase 2), `gap_clr`, three debug outputs for the bench (`dbg_rd_load`, `dbg_slot`, `dbg_slot_lost`; unused in the board top). For the second user a write toggles `t_done` when the access is taken (its command goes out 4 clocks later; the next access cannot be taken for another T-state); a read toggles it with `t_q` valid.
Counters for the report (machine domain, free-running): `cnt_rd`, `cnt_wr` (counted from the machine-side requests), `cnt_ref`, `gap_max` (registered in the machine domain from the SDRAM side), `late_cnt`.

**FPGA note.** In the FPGA: the controller (a job counter, a power-up sequencer, the pin registers), the port's request registers and slot logic, counters. Outside: the in-package SDRAM. Not designed or measured: the Gowin build (part 8: I/O-cell registers, the 8.858 ns paths). Guess: 350 to 600 logic cells.

## Part 2: the board's memory

`ts_rom24k` (HOME 16K + EXROM 8K, one 24K array, 12 block RAMs by inference, `$readmemh` from `out/fpga/roms/`) and `ts_board_mem` (F4's outside port: ROM when `ext_addr[16]` = 0, else the SDRAM port; `ext_rdata` chosen by the `ext_addr[16]` registered at the read tick; the define `RAM_BRAM` replaces the port by a 32K block RAM array, the bring-up fallback). Simulation only so far; not built with Gowin.

How it could be built in an FPGA: 12 block RAMs for the ROM (not measured; the Gowin build is part 8), one 2:1 multiplexer and one registered select; the fallback costs 16 more block RAMs and no logic. Nothing outside the chip beyond the SDRAM of part 1. The ROM is in the bitstream, so no upload is needed.

Test (`fpga-board-mem`, `fpga-board-memmix`): F4's machine bench (`fpga/sim/machine/machine_bench.cpp`, unchanged) is copied with a two-clock evaluation by `fpga/sim/board/machine_build.mjs` and run on `board_machine_top.v` (ts_machine + ts_board_mem + sd_model). Boot 5 frames and paging 3 frames equal the JS machine row by row with the SDRAM clock at machine edge 0 and 2 (mem, 19 s); int-mix 20 frames and the `--ram bram` boot equal (memmix, 25 s); a planted EXROM byte is found at its row (kind din); a planted RAM byte in the end image (read through the model's array in the lane order of F-45) is found. The machine's tick is gated by `ready_m` in the bench (the board holds the machine in reset until the SDRAM is up).

## Part 3: the picture (line doubler, DVI raster, frame mark)

`ts_doubler` (F-44): a 2048 x 4 bit line buffer (one block RAM; write port `clk_mach`, read port `clk_pix`; window pixels only), a 896 x 524 raster in `clk_pix` (640/56/96/104 and 480/10/2/32, both syncs negative) whose counters read the buffer at `{vc[1], hc}` (every machine line twice), the palette from `out/fpga/palette.hex`, and three `ts_tmds` encoders (blue carries the syncs). The frame mark is a level that toggles at machine line 17, column 0; it crosses through two registers and an edge detect. The first mark after `run` loads the counters to (4, 0) (the mark is seen at counter 3 in every run, 2 in one), later marks are compared (a difference of more than 4 clocks adds 1 to SLIP and loads again). Simulation only; not built with Gowin.

How it could be built in an FPGA: one block RAM, two 12-bit counters with a range compare, a 16 x 24 bit palette, three encoders; four OSER10 and the TLVDS outputs are the board top's (part 8). Nothing outside the chip except the HDMI socket. Timing not measured (the test pattern's encoders reached 74 MHz, V). Other monitors: B2 tried two. Guess 300 to 500 cells, 1 block RAM.

Test (`fpga-board-video`, 22 s): F4's machine bench copy with three clocks (`video_bench.cpp` included by `machine_build.mjs` 'video'; `clk_pix` rising edge at 0, 3/8 and 7/8 of the machine period after `clk_mach`'s). The bench reads only the TMDS words, as a monitor would, and places each pixel by the syncs. Boot and modes pictures equal the JS window frame of the same number with every row twice, through the palette; every clock of every whole frame has the right data enable and sync levels (896 x 524 clocks); SLIP 0 at the three phases. 8 `clk_pix` edges dropped in frame 2 give SLIP 1 (the mark came at counter 891) and the next frame is the picture again but for the first row's first pixels (a load starts the raster 4 clocks into its first line); one dropped edge gives SLIP 0 and every frame stays equal.

Measured margins (clocks): the line buffer is read at least 1017 clocks before the machine writes the same address again (the brief's 385 compared the last pixel read with the first pixel written, which are different addresses; the per address figure is 1024: the second row of a pair, x 0, against the write of x 0 in the line after next) and at least 1024 clocks after the machine wrote it. Frame 0 starts at the first load: its first row is cut (counters begin 4 clocks in, no hsync before it).

## Part 3b: the first Gowin run of the board top (skeleton)

Tool Gowin EDA 1.9.11.03 Education (`gw_sh`, GowinSynthesis, place and route), one seed, one run (36 s), `node fpga/build/build.mjs ts` (new: the `ts` design, `--ram bram` and `--static-phase` flags; no open flow, F-13), speed grade C8/I7, setup model Slow 0.95 V 85 C, hold model Fast 1.05 V 0 C; commit: the one after 99ddbe8. Design: `fpga/boards/tangnano20k/ts_top.v` (a skeleton: two rPLLs, CLKDIV, ODDR, `ts_machine`, `ts_board_mem` with the SDRAM port, `ts_doubler`, `dvi_out`) and `ts.sdc`. **Tied off or missing, so the figures are low by about the cost of these (I):** keys (tied to no key down), the clock check and reset sequence, the report, audio, the tape, the second user (`t_addr` tied to 0); the AY and the port's counters are kept by one parity LED. Nothing was loaded into a board.

| Figure | Value | Mark |
|---|---|---|
| Logic cells | 3,745 of 20,736 (19%): 3,257 LUT, 416 ALU, 12 RAM16 | V |
| Registers | 1,611 of 15,915 (11%); 82 of them in I/O cells | V |
| Block RAM | 22 of 46: ROM 12 (pROM), display RAM 8 (DPB), line buffer 1 (SDPB), one pROMX9 (a table: the palette or the AY's) | V |
| Multipliers | 0 | V |
| Fmax (Gowin's table, per clock) | clk_sd 159.7 MHz (needs 112.892), clk_mach 38.5 MHz (needs 28.223), clk_pix 84.0 MHz (needs 28.225); clk_ser is not listed (the OSER10 clock has no logic) | V |
| Setup / hold violations | 0 / 0 (4,193 endpoints, 7,985 paths) | V |
| Worst setup slack | 1.700 ns, clk_sd to clk_sd (the SDRAM engine's job counter to the job registers' clock enables; 8.858 ns period) | V |
| Worst hold slack | 0.205 ns, clk_mach to clk_mach (the doubler's write address to the line buffer) | V |

**The generated-clock form is accepted (V).** `create_generated_clock -name clk_mach -source u_pll_a/CLKOUT -master_clock clk_sd -divide_by 4 u_pll_a/CLKOUTD` and the same for `clk_pix` (divide by 5 from `clk_ser`) appear in Gowin's clock summary as Generated clocks (35.432 ns and 35.430 ns); the constraint report lists both as TC_GENERATED_CLOCK, Actived. Gowin warns CK3000 that it cannot relate `clk27` to the rPLLs' other outputs (their automatic default clocks); the groups are asynchronous, so this is expected. **The 8.858 ns requirement of an individual machine-SDRAM path is not visible (U):** Gowin prints only the 25 worst setup and 25 worst hold paths, and none of them crosses between `clk_mach` and `clk_sd`, so every such path has setup slack over 2.47 ns and hold slack over 0.425 ns, but the report names no crossing path and its relation. The CLKOUT to CLKOUTD skew hold paths are in the same position: none is among the 25 worst. The per-path relation needs a report of the paths between two clocks, which `gw_sh` does not give (not found).

**ROM: 12 block RAMs after a split.** The first run, with `ts_rom24k.v` as one 24,576-byte array, gave 16 pROM (26 block RAMs in all): Gowin rounded it to 32K. HOME (16K) and EXROM (8K) as two arrays with a registered select give 12 (8 + 4), the same timing in the benches (the part's unit passes unchanged). **Line buffer: 1 block RAM (SDPB).**

**SDRAM registers in I/O cells (`node fpga/build/iobcheck.mjs out/fpga/build/ts/impl/pnr/ts.sdf`): 114 of 117; the other 3 are constants, not registers (V).** First run: 82 of 117, the 32 write-data registers were merged (`dq_o <= {4{wb_l}}` made 8 registers drive 4 pins each, delays 1.5 to 4.1 ns to the pins): fixed once by marking `dq_o` `keep` and `syn_preserve` as `dq_oen` already was (32 of 32 after). Left: `A[8]`, `A[9]` are constant 0 in this skeleton because the second user's address is tied to 0 (the real top has them as registers), and `BA[1]` is constant 0 by design (banks 0 and 1 only): in the final build expect 116 registers in I/O cells and one constant, which part 8 checks again. The chip clock leaves through the ODDR (delay 0). DQM: 4 of 4 in I/O cells.

**Deviations (part 3b).** (1) The skeleton counts its own phase (`ph_t`, a copy of `ts_vclock`'s counter) because `ts_machine` has no `ph` output yet; part 6 adds the output with the dump port and removes the copy. (2) `build.mjs ts` filters `ts.cst` to the ports the top file has. (3) `--static-phase` is only defined by the build script (a `STATIC_PHASE` define); the top handles it in part 8.
