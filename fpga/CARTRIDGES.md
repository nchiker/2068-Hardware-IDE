# Cartridges on the board (F-223)

A `.DCK` file in the card's folder `CARTS`, picked in the board's menu (C), behaves as in the lab. A cartridge runs only under Classic, so picking a file loads it and starts Classic at once; a refused file, or a card with no ROMS/CLASSIC, leaves the menu with the message. N on that page takes it out. After a visit to the menu the line under it still names the cartridge (or the tape): `CART TEST IN, 0 STARTS IT` and, under it, `C THEN N TAKES IT OUT` (a tape: `TAPE NAME IN, 0 THEN LOAD`); the name is kept in `ts_romctl` (`OUT ($C5),$61`, read at `$CB`, `$62` turns it). The test cartridge ends with a key press to BASIC (any key); a reset or NEW starts it again until it is taken out. A tape and a cartridge exclude each other; another ROM set takes the cartridge out. HOME pages are not taken (the menu says NOT THIS KIND YET).

## How it is built

In the FPGA:
- Two 16-bit words in `ts_romctl`: which of the 16 pages (DOCK and EXROM bank, chunks 0-7) are there, and which take writes. The boot program sets them through $C5; they act only after the boot program has handed over. $C7 bit 2 says a cartridge is in.
- In `ts_mem`, a page that is there turns a DOCK or EXROM access into an access to external memory; a write to a page that is not writable does nothing.
- In `ts_top`, one more page number for the SDRAM address: 236 + {EXROM, chunk}.
- No new block RAM and no new clock.

Outside the FPGA: nothing new. The board's own SDRAM and SD slot, run by the Z80.

Memory: 128 KB of SDRAM bank 2 (pages 236-251). The command banks give up 16: at most 228 (LeapNext uses none of those). The boot program grows by about 980 bytes; 276 of its 8,192 are free.

Timing: at 1x a cartridge page is read and written in the same ticks as the lab (compared tick for tick in simulation). Above 1x the results are the same and the CPU may wait for the SDRAM (F-181). Release build of 2026-12-25 (after the review's fixes): 16,180 logic, 6,654 registers, 34 block RAM; worst setup slack 1.087 ns (in the SDRAM port), 0 setup and 0 hold violations.

## Demo and speed test

`demos/cart-test.dck` (source `demos/cart-test.asm`, built by `node tools/make-test-cart.mjs`) is put into `CARTS` by `tools/fpga-card.mjs`; the lab loads it as any `.DCK`. It shows each kind of page working, then counts how many times 256 bytes are added up in 60 frames, from its own ROM and from the machine's RAM. In the lab both are 517. The board above 1x has no measured figure yet.

## Not designed or not measured

- HOME pages in a cartridge.
- A writable cartridge's contents are lost at power off (as a real RAM cartridge without a battery); nothing writes them back to the card.
- Not run on the board. Not tried on a Pi 400 (the browser lab's own cartridge loading is unchanged).
