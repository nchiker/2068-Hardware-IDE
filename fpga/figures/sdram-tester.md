# SDRAM tester (F1b part 2, 2026-12-18)

A tester for the Tang Nano 20K's in-package SDRAM (8 MB, 32 bits wide, 4 banks x 2048 rows x 256 columns as NextNano wraps it) that reports on screen. For B3 (SDRAM, risk 3 of `docs/FPGA_ARCHITECTURE.md`). **Nothing here has been loaded into a board; the real chip has not been tested.**
Marks: **V** measured here (simulation, or Gowin's and nextpnr's reports, one run); **C** consensus or arithmetic, not checked on the chip; **I** our choice; **U** unknown.

## What it is
- `fpga/rtl/sd_engine.v`: command engine (read, write, burst-8 read, mode-register load, precharge all; open-page policy, one open row per bank, auto-refresh when idle; start-up wait, precharge, two refreshes, mode register). Timing values are inputs (tRCD, tRP, CAS latency, capture point) so the tester can change them while running.
- `fpga/rtl/sd_core.v`: the test sequence (17 phases): write and read the region with a pattern, again inverted; sweep A, tRCD 1-3 x tRP 1-3 (nine cells, each a random write then read of 64 words); sweep B, CAS latency 2 and 3 x capture point 0-2 clocks after the nominal one (six cells); read latency to a closed bank, an open row and the other row of an open bank; the same for burst-8; refresh count. Verdict PASS needs: no data errors, the nominal cells of both sweeps passing, no burst errors, every latency measured.
- `fpga/rtl/sd_lines.v`, `sd_video.v`: the 16-line report (verdict, words and errors, first bad address and the bits that differ, the two sweep tables, clocks to read, refreshes) on the same text box and 640 x 480 raster as the test pattern; the background is yellow while running, green on pass, red on fail.
- `fpga/boards/tangnano20k/sd_top.v`: rPLL 1 makes 112.5 MHz (27 x 25 / 6) for the tester, and the same 180 degrees later (CLKOUTP, as NextNano) for the chip's clock; rPLL 2 makes 126 MHz for the serialisers, divided by 5 for the 25.2 MHz pixel clock. The ten SDRAM ports are named as Gowin needs, so no pin lines. LEDs: PLL locks, done, pass, fail, a heartbeat (active low is **U**). Region tested on the board: 4 x 2048 x 256 words (RB = 11); in simulation 4 x 2 x 256 words (RB = 1).
- `fpga/sim/sd_model.v`: our own SDRAM model that checks the commands: counts every timing violation by kind (ACT on an open bank, tRP, tRCD, tRAS, tWR, command with a bank open, no start-up, tMRD, tRFC, refresh starved) and returns data only when the commands were legal; one faulty word can be injected.

## Simulation (V), `tests/fpga-sdram.mjs` (unit `fpga-sdram`, about 15 s; Verilator 5.055)
- A good chip (model tRCD 2, tRP 2): PASS, 0 errors, sweep A passes in exactly the cells with tRCD >= 2 and tRP >= 2, sweep B passes only at capture point 1 (the model holds data one clock), latency 6 / 9 / 12 clocks (hit / empty / miss) and burst-8 13 / 16 / 19, equal to the hand derivation; the model counts 0 violations outside sweep A and 0 new ones in the other phases. 199 refreshes in 151,000 clocks (every 760 clocks, 6.76 us at 112.5 MHz; the limit used is 7.8 us).
- One stuck bit at word 0x123: FAIL, 2 errors (the word read twice), first bad address 000123, bits 00000100. 
- Chip with tRCD 3: sweep A pattern follows. Chip with tRCD 1, tRP 1: all nine cells pass and the model counts 0 violations. Chip with tRP 4 (slower than the tester's nominal 3): FAIL, 344 errors.
- Report width: the test fails if Verilator lints any report line as not 32 characters.
- The finished screens of the good and the fault runs were looked at (`out/fpga/sd/good.png`); their hashes are in `fpga/sim/sd-golden.json`.
- **The model's minimums (tRCD 2, tRP 2, tRAS 5, tWR 2, tRFC 7, tMRD 2, start-up 22,000 clocks, refresh within 3000) are placeholders (U): the chip's datasheet was not read.** The model proves the tester finds what the model has; it says nothing about the chip.

## Gowin and open builds (one run each, one seed)
| | Gowin | Open (Yosys, nextpnr) |
|---|---|---|
| Logic cells | 3174 of 20736 (2650 LUT, 458 ALU, 11 RAM16) | 3117 ALU, 2653 LUT1-4 |
| Registers | 1375 | 1386 flip-flops |
| Block RAM | 2 of 46 | 2 |
| Fmax, 112.5 MHz domain | 128.7 MHz, 0 setup and 0 hold violations (V) | 104.9 MHz: **misses 112.5 MHz** |
| Fmax, 25.2 MHz domain | 58.6 MHz | 27.9 MHz (nextpnr was asked for 112.5 MHz on every clock; this domain needs only 25.2) |
Bitstream: both flows produced one. The first Gowin run failed the 112.5 MHz target (130 paths, worst -3.5 ns); the pattern generator was split into stages and two age checks registered, which brought it to +0.0 ns then 128.7 MHz. (Open numbers are from the earlier open-stat file for LUT and ALU count; the later runs reported only timing.) Design source is in `out/fpga/build/sd/` by `node fpga/build/build.mjs sd`.

## Not designed, not measured, unknown
- The chip: nothing was run on it. Real tRCD, tRP, CAS latency and refresh limits (**U**, datasheet not read). The address widths (11 row bits, 8 column bits, 4 banks) are from NextNano's wrapper (**C**, not checked on the chip).
- The clock phase to the chip and the capture point: CLKOUTP with PSDA "1000" is assumed to be 180 degrees (**U**; Q6). The sweep B table on the board is the answer.
- 112.5 MHz is used because it is reachable from 27 MHz in one rPLL (VCO 900 MHz; this Gowin refuses a VCO under 500 MHz, so ODIV 8); 108, 135 or other speeds are not tried. Two rPLLs at once is not tried on a board.
- tRAS (6 clocks) and tWR (3 clocks) are fixed constants in the engine, not swept.
- The tester does not exercise the chip's self-refresh or power-down, byte masks (DQM), or write bursts.
- The open flow does not meet 112.5 MHz: a Gowin-only build is what this tester needs (or a lower clock for the open flow).
- Whether the tester's data pattern (xorshift, inverted on the second pass) shows crosstalk or ground bounce at speed: not examined.
