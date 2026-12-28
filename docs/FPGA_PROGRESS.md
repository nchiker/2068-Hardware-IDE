# FPGA progress: done, running, left (one page; updated 2026-12-27)

Details and figures: the top of `docs/STATUS.md`. To carry on the work: `docs/HANDOFF_FPGA_NEXT.md` (standing rules: `docs/HANDOFF_FPGA_RUN.md`). Decisions: `fpga/DECISIONS.md`. Size per block: `fpga/figures/budget-by-module.md`. Nothing here has been tried on a Pi 400.

## Done and tried on the board (Tang Nano 20K, one board)
- The stock 2068 (ROM from the SD card), HDMI picture and sound, USB keyboard through a Pico.
- ROM sets from the SD card, the `*` commands (Classic+*), up to 1,792K of added memory, DMA.
- SCLD 2 modes 1-4 with the drawing engine, windows 2-7 (at 4x), sprites (`$60-$64`, `$83`), `FILL`, `CIRCLE`; circles in modes 5 and 6.
- 1x, 2x, 4x and 8x (above 1x the processor may wait for memory).
- Cartridges, storage `c:` from LeapNext, the second AY (in the demos), files sent from a PC to the card.
- Network steps E1-E3, with a pretend helper on the present Pico.
- RAM disk `m:` and sprite overlap `$84` (2026-12-27, debug build; monitor not seen).
- Screen watch: stock `PRINT`, `PLOT`, `DRAW` and `LIST` into modes 1 and 2 (2026-12-27, debug build at 8x; the picture memory equals the lab's; monitor not seen). 
- A CPU write to video memory while the engine draws is no longer lost (SC3, F-234; 2026-12-27, debug build at 1x and 8x, board probe and a LeapNext scroll).
- In flash since 2026-12-27: the release build with all of the above. The owner's two check programs passed on it (2026-12-27, `docs/OWNER_CHECK.md`): also video DMA, sprites in modes 5 and 6, the new keys, faster scrolling with a window open, several files open for writing, and card out and in.

## Merged, not yet tried on the board
- Tapes picked from the card menu.
- Saving on the new menu's Setup page: never tried on a real card. (The owner has seen the final menu from the board's flash.)

## Public download
The second of 2026-12-28: bitstream of `f1877c5` (the one in flash), card files of `960c481` with LeapNext `6391bcb1effc`. Not tried: the release build itself, modes 3-6 on a monitor, the tape trim and the new `STORAGE.BIN` on the board, LeapNext with this bitstream, the sprite-loop fix on the board, the card zip on a fresh card, anything on a Pi 400. Network: pretend helper only; the Pico file is keyboard only.

## Left, in order (`docs/HANDOFF_FPGA_NEXT.md`)
1. RAM disk `m:`: done; passed on the release build (a LeapNext program saved on `m:` and loaded passed by hand, the owner, 2026-12-27, relayed by the LeapNext session).
2. Sprite overlap `$84`: in flash, passed on the release build (the owner, 2026-12-27).
3. BASIC's `PRINT` and `PLOT` in the new modes (the stock-screen link): modes 1 and 2 passed on a release build (the owner, 2026-12-27); modes 3-6 (stretched, F-236) passed on a test build and are in flash and the public download (not seen on a monitor); left: the video ROM for modes 3-6.
4. Network E4 and E5 (need a Pico 2 W).

Also: a write to video memory during a `FILL` can still be painted over (`docs/ACCURACY.md` SC3, meant so); the carrier board needs its own build.
## Size
Last release build (SC3): 0 timing violations, 0.862 ns setup slack (figures: `fpga/DECISIONS.md` F-234).

## Waiting on the owner
The carrier board; later a Pico 2 W.
