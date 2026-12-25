# FPGA progress: done, running, left (one page; updated 2026-12-25)

Details and figures: the end of `docs/STATUS.md`. The plan and order: `fpga/REMAINING_PLAN.md`. Decisions: `fpga/DECISIONS.md`. Size per block: `fpga/figures/budget-by-module.md`. To carry on the work: `docs/HANDOFF_FPGA_RUN.md`. Nothing here has been tried on a Pi 400.

## Done and tried on the board (Tang Nano 20K, one board)
- The stock 2068, HDMI picture and sound, tape from a PC, USB keyboard through a Pico.
- ROM sets from the SD card, the `*` commands (Classic+*), up to 1,792K of added memory, DMA.
- SCLD 2 modes 1-4 with the drawing engine; the faster engine and display memory access; windows 2-7 (at 4x).
- 1x, 2x, 4x and 8x (above 1x the processor may wait for memory).
- Sprites (`$60-$64`, `$83`; `$84` not built).

## Merged, not yet on the board
- Second AY (`$80-$8F`) and new keys (`$20-$25`).
- Storage `c:` (LOAD, FILES, SAVE, delete; one file open for writing; the storage program is loaded from a PC). The pre-merge build passed on the board; the merged build and the last review fixes have not run on it.

## Running
- Drawing commands G1-G4 (`FILL`, `CIRCLE`; branch `g-wt`). No string command on the board.

## Left, in the agreed order
1. Several files open for writing.
2. Storage without the PC (`STORAGE.BIN` loaded by the boot program).
3. Faster scroll while a window is open.
4. Carrier board bring-up (first week of January).
5. ROMs, tapes and cartridges from the card.
6. Modes 5 and 6, DMA to video memory.
7. Stock-screen link and screen doors.
8. Final builds and all tests once.
9. Network on a Pico 2 W.

## Size
Last release build of main: 15,037 of 20,736 logic cells, 42 of 46 block RAMs, no timing violations.

## Waiting on the owner
The board session for the second AY and new keys; the carrier board; later a Pico 2 W.
