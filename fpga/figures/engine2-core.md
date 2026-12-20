# Engine 2 core (`scld2_mc`): the FPGA note, M0 and M1 (2026-12-20; M2 and M3 not started)

Marks: **V** measured (Gowin reports, one run, one seed), **C** calculated from V, **I** estimate, **U** unknown. Numbers live in `budget-by-module.md` ("M0 packing build", "Engine 2 alone"); this note links
and does not copy them. Brief: `fpga/ENGINE2_BRIEF.md`; decision F-80; stuck page `fpga/stuck/ENGINE2-1.md`.

## What is in the FPGA (as built so far)
A sequencer over one adder. `scld2_mc` has the ports of the old `scld2_engine`: a 512 x 36 microprogram in one block RAM (`scld2_mc_rom`), a 9-bit program counter with a 2-deep return stack (`scld2_mc_seq`),
a 16 x 20 register file in RAM16 with two read ports and one 20-bit adder (`scld2_mc_alu`), a memory interface that takes its address from the register file and keeps the one-outstanding-read rule of
F-68 (`scld2_mc_mem`), and a data unit (the copy funnel, edge masks, half-byte merge, the point's pixel logic, the record registers; `scld2_mc_data`), plus the unchanged `scld2_pace`. The microassembler
`fpga/ucasm.mjs` writes the ROM's hex (`unit fpga-ucasm`: 49 hand-worked encodings, 33 refusals, plants, `--random`). **No program exists yet** (it is M2 and M3); the Gowin build used a random program.
**Outside parts:** none for the core; in the machine the SDRAM, the record RAM and the covered-map RAM (not part of this core). **Not built or measured:** everything in section 9 of the brief (the record RAM,
the covered map, the SDRAM controller and crossing, the register pair, commands 3, 6, 9, 10, 11).

## Block RAM
1 (the microprogram; checked first by a synthesis of the ROM module alone: exactly one block RAM, 512 x 36). What the machine adds around it is U; the lean machine's sum with this block is 39 to 46 of 46 (I, brief 10).

## Timing (V, the core alone in a mostly empty chip; inside the machine U)
Fmax 51.444 MHz against 28.224 MHz needed, 0 setup and 0 hold violations. **Not yet measured:** the throughput table against the brief's 5.3 targets, the late cases D1 to D8: they need the program (M2, M3).

## Size reading, M0 and M1 (not a recommendation to buy anything)
- **M0:** the F7 machine plus the present engine core as dead weight placed and routed at 14,544 cells with 0 violations. By the brief's rule that **bounds nothing** (an island with one input and one output).
- **M1:** skeleton 1,060 own cells against its limit of 1,000 (over), `scld2_mc_alu` over its limit, E2_core 1,169 (1,174 scaled) against the pass line of 1,200 (under, by less than Gowin's noise). The M1 stop fired
  and was decided by F-86 (`fpga/stuck/ENGINE2-1.md`): accepted with no cut, and M2 runs. The 1,200 line is reported, and M2 stops only if the hardware grows past M1's figure plus noise.
- **On the brief's thresholds (F-67 kept):** E2_core 1,174 scaled is under about 1,500: stay on the Tang Nano 20K for SCLD 2 stage A, **if the program adds no hardware** (it must not; M3's rule). This is the
  skeleton's figure only.
- **Item (1), whole-machine release middle (C on V and I, brief 10):** 12,783 + E2_core + (0 to 430 for the rest of row E as program words) = **about 13,957 to 14,387** (I where the study's figures enter; E2_core is V).
  Against **13,000** (our packing estimate, I) it is above, by 957 to 1,387; against **14,400** (NextNano's level, C) it is just under, by 13 to 443. **M0 does not move either comparison** (a fit of an island
  bounds nothing), so no fit claim follows from these. The developer build with the serial report is 1,300 more (I). Step 5's F7 figure is high by an unknown share (U).
- Slices per cell, the front against row D and the 28.224 MHz margin for the whole machine: not measured here (U); the front alone is in the budget file's "Engine 2 alone".

## Three forms
Browser: built (`core/scld2.js`, the reference; never changed). Pi 400: the lab runs on one (card release 1); the engine core is not tried on a Pi 400. FPGA: measured alone (synthesis and place and route), not
run in a bench and not on a board.
