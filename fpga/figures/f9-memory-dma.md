# F9: added memory and the DMA in the FPGA (how it could be built, and how it was)

Ours, MIT. Marks: **V** measured here, **C** emulator consensus or the Z80's cycle table, **I** inferred, **U** unknown. Cell, register and block-RAM figures are only in the F9 row of
`budget-by-module.md` (F-66); this note does not repeat them. Tested on the Tang Nano 20K with Classic + `*` commands; **not tried on a Pi 400.**

## What is built
- **The memory part (`ts_mapper`, hooks in `ts_mem`, `ts_contend`, `ts_doors`, `ts_sdram_port`):** the eight slots, banks 0-223 (1,792K; `$18` reads 224), the system bank, the
  protect bits, `$E0-$E5`, `$F4`, `fast` (a mapped chunk is not delayed). Slot and high-byte tables are LUT RAM (12 RAM16), **no block RAM**. The bytes live in the SDRAM's bank 3
  (2 MB; 1,800K used), reached through F-46's slots. Register `$04` reads `$51` (command part, memory part, DMA) through the one `DMA_ON` localparam of `ts_top.v`.
- **The DMA (`ts_dma`, `ts_dma_mv`, the word-write job of `ts_sdram`):** registers `$F0-$F3` through the pair `$27/$2F`; the front checks as `core/dma.js` `refused()` does, in its order, with one
  25-bit adder; the movers are **byte-serial**: a source byte a clock, byte lanes assembled into words and written as one word under a mask (SDRAM kind 3), the display file through
  the display RAM's port A. Down copies (an overlap upwards in memory) run from the top. The CPU is held for `ceil(n/2)` T-states by `ts_contend`; the frame interrupt request is paused
  and straddles a go as the JS machine does. The DMA uses the CPU's two SDRAM slots only while the CPU is held; refresh and the tape are untouched (LATE 0).
- **The report line `DMA nnnn llllll E e`** (go count mod 65,536, `left`, the error code), the 18th line.

## Cells, registers, slack (V)
In the F9 row of `budget-by-module.md`; the stopping pages `fpga/stuck/F9-1.md`, `F9-2.md`, `F9-3.md` give the decisions F-79, F-90 to F-93. Three-stamp medians, full builds: 11,270 cells,
30 of 46 block RAM, worst setup slack 1.498 ns, 0 violations. The F9 cap (1,300 over F8) is exceeded by 97 and accepted by F-93; the ceiling 11,700 binds and is met.

## Known differences from the simulator
- **D-F9-2:** the added memory is not cleared at power-up (the SDRAM keeps what it had; the simulator's is zero). A program that reads memory it never wrote sees the difference.
- **D-F9-3:** a DMA byte written to the display file lands **24 ticks after the go's start** (the JS machine writes it 8 ticks after; so 16 ticks later than the JS write). The picture can differ only
  in groups of 4 pixels painted in those 16 ticks; `fpga-dma-move-sweep` shows exactly the groups 0 and 8 ticks after a write differ and tests with a mask of 16 ticks. **A shift of one clock
  (D = 25) is below the picture's 8-tick groups and cannot be seen by a picture compare** (U for the exact figure); a T-state (D = 32) is seen and is the planted fault. Display bytes land up
  to about 20 ticks after the hold ends; a CPU read of display RAM so soon would see the old byte (U, not tested; the shortest CPU read after a go is 56 ticks later, C).
- **M6, the stall rows:** a go's stall is drawn by the writer as rows, so the bench's rows equal the JS trace's; this is not a difference.

## Notes from the mid review (kept)
- **M1:** the IM 2 hide also uncovers chunk 1 for the two pushes; with slot 1 mapped to RAM under a shown command bank a push there lands in the slot's RAM where the JS machine sinks it. It needs the stack in
  `$2000-$3FFF` while a command bank is shown, which already breaks in JS, so no working program meets it (C). A fix is one term (`ext_wr` dropped for chunk 1 while `cmd_on`).
- **M3:** `$C5` says "memory fitted" for every set, but the memory part answers only with `gw_on` (a set with banks): a card set with `NEEDS.TXT 512K` and no `BANKS.BIN` would start and find no memory part.
  No set on the card is like that (LeapNext has banks).
- **M5:** the board check of the card sets used the developer frame 8B (menu) and keys 0, 1, 2 (below). The owner's own S1 held 2 s with the new boot ROM is **not tried** and stays on the owner's list.

## Which LeapNext needs F9 meets
512K of added memory (`$18` = 224, as on the JS machine). **LeapNext still needs SCLD 2 to boot**; Classic + `*` commands says so when asked for the video places ("not fitted").

## Not designed or measured
The video window and DMA to video memory (SCLD 2); speeds above 1x (F10); any run on an FPGA other than the 20K; timing of the movers against other SDRAM chips.

## Board results (V, 2026-12-20, `dda9dd60`, RAM load only, the owner's SD card in the board, no monitor: `fpga-screen` dumps)
1. CLOCK OK, Classic BRAM, CRC DF0E1EB8, `DMA 0000 000000 E 0`.
2. `fpga-load --banks roms/commands.bin --name CLASSICX`: `GW 1`; `OUT 39,0/4/24: PRINT IN 47` = 76 / 81 / 224.
3. `demos/memory.tap`: the screen (display file, `$FF`, border) equals the JS F9 fit's at frame 14352 (idle).
4. `demos/dma.tap`: runs; equals the JS F9 fit's at frame 10872 (it ends on "Invalid I/O device" in the video-memory part, on both).
5. Typed lines after `PAUSE 1`: 40 x two `*dma` of the whole screen 46 frames; 30 x `*store` + `*fetch` 31 frames; 60 x `*get 0` 38 frames: **equal to the JS F9 fit's frames**.
6. Menu (frame 8B), key 1: CLASSICX from the card, CRC DF0E1EB8, `GW 1`; key 2: LEAPV2 from the card; key 0: Classic, CRC DF0E1EB8.
7. Five reads a minute apart: LOST 0, SLIP 0, LATE 0, CRC DF0E1EB8, lines unchanged.
The board is left holding the F9 build in RAM with Classic running.
