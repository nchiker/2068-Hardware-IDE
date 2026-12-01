# Can the invented hardware be built? (2026-11-30, an Opus agent, at the owner's request)

Read-only. No HDL written or synthesised, no Pi used, no datasheets read in full. **The main session has not
rechecked it.** Marks: D documented, C the reviewer's arithmetic or measurement, J judgement, M from memory.

**Verdict:** it can be built, not exactly as written. Nearly all is ordinary FPGA logic (doors, gate, slots, two-byte
banks, palette, windows, engine, sprites, records, register pair). Four places assume instant work or seeing all at
once (findings 1-4). The Pi 400 is plausible at 1x and 2x with the new modes; 8x unlikely. Only a real Pi settles it.

## Findings
1. **Before step B. A long chip wait loses the frame interrupt** (the request lasts 32 video T-states, D; the Z80
   samples INT only at an instruction's end, M). A mode 6 copy is about 14 ms (C). Fix: the chip stops its
   interrupt-length count while it holds WAIT (a few flip-flops); in the simulator lengthen `requestUntil` by the
   wait. No stock change. One command must stay under a frame. (A real 2068 add-on would also starve DRAM refresh.)
2. **Before step B is done. Watch redraw has no rate limit** (C: `LDIR` on attributes at 1x 10.8 MB/s of pixels,
   `PUSH` 41 MB/s, x4 doubled, x8 at 8x). Fix: one dirty bit per stock cell (768 bits), drained at a set rate and
   before any engine command or question reads the picture; the picture lags up to about a frame. Turning watch on,
   view changes, command 9 and mode writes must report busy too. Helps the Pi as well.
3. **Before step D / choosing a board. "Never delayed" at 4x and 8x** cannot hold with SDRAM or DDR3 (C). Mode 6
   worst case about 62 MB/s plus watch (C); sprites are about 8.1 MB/s peak, not the plan's 4. 16-bit 10 ns SRAM
   meets it and the engine rates; 8-bit SRAM does not meet the rates. The Spectrum Next adds a wait at 28 MHz (D).
   On-chip memory without video RAM: about 127K now, 175K with 64K command ROM (C). **External RAM is needed on
   every realistic board.** GW5AT-60 and Cyclone V 5CSEBA6 hold the rest (D); GW2AR-18 does not (M).
4. **Before step D. 384 lines do not fit a 262-line frame.** Proposed (J): two output lines per 2068 line, 28.224
   MHz, 896 x 524, 60.11 Hz; stock timing kept. Some TVs may refuse it; fallback a frame buffer at 59.94 Hz with
   repeated frames. `core/raster.js` (640 x 240) must change.
5. **Processor:** a soft core gives 1x-8x and all signals; a real Z80 chip tops out near 20 MHz (M), so no 8x, and
   CMOS differs from NMOS quirks; soft-core accuracy unknown. Door matching must need M1 **and** MREQ; door 2's
   switch must act in the same cycle. IM 2 vector help is cheap: after an interrupt acknowledge, two memory reads see
   stock.
6. **Can wait:** drop `$45` bit 1 (write back; section 10 removed the need); question `$84` must count as busy;
   odd-edged 16-colour boxes need read-modify-write; file storage needs a helper processor.
7. **Pi 400, measured on this laptop (C):** mode 6 display 0.64 ms a frame, 16 sprites a line 0.18 ms, a
   whole-screen copy 3.2 ms written as the spike does it, 0.005 ms with `copyWithin`. At the project's guessed Pi
   factor the spike's copy is nearly a frame. Use block copies. **Buy a Pi 400 and run `app/speed.html` before
   step D.**

**Cheapest proofs, in order:** the interrupt fix in the spike; a Pi 400 speed run; a memory slot budget in the
simulator; on an FPGA board, 896 x 524 HDMI from external RAM while a 28 MHz Z80 core uses that RAM.
**Improvements:** block copies in the JS engine; palette lookup on the Pi's GPU; the budget counter; test a soft core
against the project's Z80 vectors.
**Not checked:** project tests, synthesis, datasheets, board survey, soft-core accuracy, sound, tape, Pi browser.
**Sources:** wiki.specnext.dev/CPU_Speed_Register; raspberrypi.com/products/raspberry-pi-400/specifications;
gowinsemi.com/en/product/detail/60; wiki.sipeed.com (Tang Mega 60K); cnx-software.com (Tang Console, 2025-05-27);
digikey.com (5CSEBA6U23I7N; IS61WV204816BLL datasheet copy).
