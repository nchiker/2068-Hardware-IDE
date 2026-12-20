# F9 part 4b: the movers, a plan written after part 4a (builder, Sonnet, 2026-12-20; nothing here is built or measured)

Part 4a is in: the hold (`ts_contend`), the request's pause and straddle (`ts_irq`, `ts_machine` `fetch_clr`), `H` from the front (`ts_dma` `hv`/`h`/`pause`). `fpga-dma-hold` equals the JS F9 fit row for row
and record for record, with the HDL's own interrupt request, in `f9-dma-go` (every length 1 to 6,000 and a fill), `f9-dma-int` and `f9-dma-int2` (goes crossing the frame end with interrupts on; DI then EI in the next instruction).
Only the end RAM differs (nothing is copied). Planted: hold one T-state short (kind stop, row 306), no pause (kind int, row 58720). What is left is the copying and the display-byte timing.

## What the movers must do (from the brief 2.3, and what part 4a showed)
- Rate: at least 2 bytes a T-state (the hold is ceil(n/2) T-states); the SDRAM gives one word read at phase 0 and one word write at phase 6 a T-state (part 3: `d_rd`, `d_wr`, `slot_want`, `d_q`/`d_ok` valid from phase 5-6, a 12-clock job each),
  so word jobs, not bytes. A read left out when `slot_want` costs one T-state a refresh period (measured: about 1 in 5 reads with the second user running, 704 clock refresh gap, limit 1,757).
- Places: place 0 is display RAM `$4000-$7FFF` (`ts_dpram16k` port A, a byte a clock, free while the CPU is held; `a_addr[13:0]`, `a_we`, `a_din`, `a_q` one clock later) and SDRAM bank 0 `$8000-$FFFF` (offset addr - `$8000`);
  place 1 is SDRAM bank 3 (byte address, 21 bits). A word never straddles `$8000` (it is word aligned).
- Direction: up, or down when both ends are the same place and `target > source` and `target < source + length` (computed once per transfer, kept in a flop; the shared adder does `target - source`, then `length - that`).

## Datapath I would build (the brief's funnel, in word steps)
- The shift `r = (source[1:0] - target[1:0]) & 3` bytes is constant for a transfer (moved bytes advance both). The target word `tw` takes bytes from source words `sw = tw + ((source - target) >> 2)` and `sw + 1` (both directions): output = `{wb, wa} >> 8r` (a 4:1 byte-lane multiplexer, about 64 to 96 LUT). Up: `wa <= wb; wb <= read(next)`; down: `wb <= wa; wa <= read(previous)`. The first step needs two reads (the second doubles as the pipeline fill).
- First and last target words are masked by the byte counts (`mask = 4'b1111 << (ta & 3)` clipped at the end; for down copies the mirror). A fill outputs `{4{value}}` with the same masks.
- Start addresses by the shared adder: up `tmp = length - left`, down `tmp = left - 1`; `sa = source + tmp`, `ta = target + tmp`; then `left <= left - n` as now. n = min(left, 4,096) is already in the front (`hof`).
- Display targets (the part that makes pictures equal): the word's bytes (lane order up or reverse) go into a FIFO of {address 14, data 8} (16 entries, LUT RAM: 6 RAM16); entry j lands at tick `t0 + 24 + 4 (kfirst + j)`; `kfirst` is the go index of the first display byte (0 up, the number of SDRAM bytes above `$8000` for a down copy that crosses it). A signed tick counter `ftk` that starts at -24 at the go, pop when `ftk >= 0 && ftk[1:0] == 0 && ftk[14:2] == kfirst + pops`. Producer stops while 15 entries are queued (display-to-display and SDRAM-to-display run faster than 2 bytes a T-state: pacing, brief I3).
  Port A is shared with the pops: a pop wins, a source read waits one clock. Pushing and popping obey `t0 + 24 + 4k` exactly (D = 24, owner default); if the first word is not ready by `t0 + 24` the landing is late: raise a flag the unit reads (it must stay 0).
- Overlapping copies cannot see their own pending writes: up with `target < source`, and down with `target > source`, only ever write addresses the stream has already read (checked on paper; the unit's overlapping cases prove it).
- Timing from the front's `S_FIN`/`S_IDLE-continue` (about 5 clocks after the go at R2 phase 0); the hold ends after R3 + H T-states, T3 follows; the last job must end before the CPU's next SDRAM read (the bench counts LATE: part 3's bench shows the port serves it).

## Tests part 4b needs (each trace-compared with `tests/fpga-f9-fit.mjs`, `--replay none`, the end RAM now compared; scenario helper `dmaGoProgram` in `scenarios-f9.mjs`)
Copies 0->0, 0->1, 1->0, 1->1 at every source and target alignment (16 cases) for n = 1, 2, 3, 5, 64, 4,096, 6,000 (two goes), overlapping up and down in both places, fills, a copy into the display file during the visible frame
(pictures with the D-F9-3 mask in `compare.mjs`: not written yet), a 4,096-byte copy from place 1 into the display file, `*put`/`*get`/`*store`/`*fetch` typed, `demos/dma.tap` 100 frames. Planted: the down copy run upwards (kind ram), the funnel one lane off (kind ram), D = 23 (kind pic outside the mask).
The scenario `f9-dma-go` already exercises lengths 1 to 6,000 from `$C000` to `$E000` but the RAM there is zero: seed it with a pattern first (poke before the go) or the end-RAM compare proves nothing.

## Budget
F-90: the `ts_dma` row (front + movers) 780. The front is measured 384. The movers have 396 own cells for the funnel, the masks, the FIFO (6 RAM16 = 36), the address steps and the sequencer; measure the movers' skeleton first (F-79) before the tests.
