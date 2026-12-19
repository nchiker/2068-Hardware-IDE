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
