# Step O plan review (Opus, 2026-12-08)

Of `STEP_O_PLAN.md`. Its findings are **not yet worked into the plan**: the owner is asked first whether to build at all.

1. **No gain at 4x or 8x (measured).** 32K `SAVE`/`LOAD "c:"` takes 18/16 frames at 1x, 9/8 at 2x, 4/4 at 4x, 3/3 at 8x.
   The card's refills alone are 3.3 frames, so from 4x today's loop is already as fast. `m:` today is the same as `c:`;
   its expected gain rests on an invented "4 times faster", and on an FPGA `m:` sits behind the same helper
   (`STORAGE.md`). The plan's claim that `m:` gains on hardware is unsupported.
2. Network: a go would have to settle the named handle "looking", or a receive never arrives (`net-part.js:262`); there
   is no outbound buffer, so "room" must be defined (256 a go); only file links and raw web reads (a text link sends at
   each CR).
3. Drivers must write STOP on every exit (BREAK, report, `ON ERR`), and say that they overwrite the DMA's descriptor.
4. In `core/dma.js`: leave place 3 out of the top-down overlap test; "source at its end" is `AVAIL` 0 and EOF; say
   whether a go carries into the swapped buffer; check error 3 on every go; give the part each byte's time.
5. `MOVE` within the storage part: one job queue, so a piece costs a read and a write in turn; 100K is at least 20
   frames.
6. The `SCREEN$` row of section 7 is wrong: about 5 frames expected from 7.1.
7. The paging check is sound. IX must end as `INIR` leaves it; a range just below SP differs between the two paths.
8. ROM room, free before / above the gate: F3 176 / 1,336 bytes, F4 1,790 / 3,139, F2 293 / 3,139. Code goes in
   `tapefile.inc` and above the gate, not `lib.inc`.
9. FPGA: a multiplexer on the register path is enough (the processor is held); the LUT figure is a guess.
10. Tests to add: sizes 0, 1, 255, 256, 257, 4,097; named handle other than the chosen; slow and failing host part way;
    bad check byte and short file; MORE clear after BREAK and a caught report; network too big, switched off, text link;
    a mapper slot in the middle of the range; all four speeds.
