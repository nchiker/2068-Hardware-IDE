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
- Storage `c:` as it is now: four files open for writing, the storage program loaded from the card. An earlier build (one writer, loaded from a PC) passed on the board.
- Stock ROM and tapes from the SD card.
- Drawing commands G1-G4 (parameter 15, colour rule, `FILL`, `CIRCLE`; no string command).

## Left, in the agreed order
1. Faster scroll while a window is open.
2. Carrier board bring-up (first week of January).
3. Cartridges from the card (waits for an owner answer).
4. Modes 5 and 6, DMA to video memory.
5. Stock-screen link, screen doors and screen ROMs.
6. Final builds and all tests once.
7. Network on a Pico 2 W.

## Size
Last release build: 16,329 of 20,736 logic cells, 34 of 46 block RAMs, 0.786 ns slack, no timing violations.

## Waiting on the owner
The board check (`docs/BOARD_CHECK_MORNING.md`); the cartridge and LeapNext ROM copy questions (`docs/HANDOFF_FPGA_RUN.md`); the carrier board; later a Pico 2 W.
