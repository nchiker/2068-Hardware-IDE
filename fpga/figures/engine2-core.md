# Engine 2 core (`scld2_mc`): the FPGA note, M0, M1, M2, M3a and M3b (2026-12-20)

Marks: **V** measured (Gowin reports, one run, one seed), **C** calculated from V, **I** estimate, **U** unknown. Cell and timing numbers live in `budget-by-module.md` ("M0 packing build", "Engine 2 alone", "Engine 2 fills and copies (M2)"); this note links
and does not copy them (the bench throughput below is not a Gowin figure and is here, as the brief 11 asks). Brief: `fpga/ENGINE2_BRIEF.md`; decision F-80; stuck page `fpga/stuck/ENGINE2-1.md`.

## What is in the FPGA (as built so far)
A sequencer over one adder. `scld2_mc` has the ports of the old `scld2_engine`: a 1,024 x 36 microprogram in 2 block RAMs (`scld2_mc_rom`; M3a, F-87: it was 512 x 36 in one), a 10-bit program counter with a 2-deep return stack (`scld2_mc_seq`; JMP and CALL reach K[9:0], JMPD is the dispatch, BT and BF stay in their own 512-word page, IDLE is word 1,023),
a 16 x 20 register file in RAM16 with two read ports and one 20-bit adder (`scld2_mc_alu`), a memory interface that takes its address from the register file and keeps the one-outstanding-read rule of
F-68 (`scld2_mc_mem`), and a data unit (the copy funnel, edge masks, half-byte merge, the point's pixel logic, the record registers; `scld2_mc_data`), plus the unchanged `scld2_pace`. The microassembler
`fpga/ucasm.mjs` writes the ROM's hex (`unit fpga-ucasm`: 56 hand-worked encodings, 50 refusals, plants, `--random`). **The program (M3b: 940 words of 1,024) is `fpga/rtl/scld2/scld2_mc.uc`:** ENTRY, the dispatch, the box, the clear colours, fills (1 and 4) with their records, copies (5) in 256 and 16 colours (whole path, pixel path, half-byte merge), scroll (2) with its cursor and bottom fill, covered cells (LOOK: fill runs, copy pieces cut at every cell edge and merged, pixel path probes, copy records), lines (7) with stock's rule and its answers, and points (8) with the one-entry record cache. Commands 3, 6, 10, 11 and the questions are not built (their dispatch entries are DONE). The M1 Gowin build used a random program; the M2 build the real one, and the figures are the same to the cell.
**Outside parts:** none for the core; in the machine the SDRAM, the record RAM and the covered-map RAM (not part of this core). **Not built or measured:** the SDRAM side, and everything in section 9 of the brief (the record RAM,
the covered map, the SDRAM controller and crossing, the register pair, commands 3, 6, 9, 10, 11).

## Block RAM
2 (the microprogram, 1,024 x 36; checked first by a synthesis of the ROM module alone: exactly 2 block RAMs, so no two-array fallback; M3a, V). It was 1 at M2. What the machine adds around it is U; the lean machine's sum with these 2 blocks is 40 to 47 of 46, worst 50 (I, brief 10, F-87), and with the third block the later commands need (end review, recommended) 41 to 48, worst 51 (I).

## Timing (V, the core alone in a mostly empty chip; inside the machine U)
Fmax 47.661 MHz at M3a (51.444 MHz at M2) against 28.224 MHz needed, 0 setup and 0 hold violations. The throughput table and the late cases follow (M2).


## Throughput (V from the bench: hand sequences run with `--cmds`, mode 4, 256 colours, window 0 unless marked), against the brief's 5.3 targets
R is the command's clocks from the write of the command to the end of its drawing; P is the pacing. Model A is zero-wait memory; model C has a job holding the port 4 clocks.

| Work | Target (brief 5.3) | Measured, model A (V) |
|---|---|---|
| Fill, a middle word | 1 clock (2 at most) | **1.0** (1 row of 1, 9, 17 words: R = 80, 88, 96) |
| Copy, a destination word | 3 | **3.0** (1 row of 1, 9, 17 words: R = 120, 144, 168) |
| Fixed cost of a command | | fill about 79 clocks, copy about 117 (R of one word, less its own words) (C) |
| Row overhead, fill / copy | at most 8 / 12 | **5 / 10** (a second row of 9 words adds 14 / 37 clocks; C) |
| Fill 64 x 64 aligned (records) | | R 1,540 against P 4,129 |
| Copy 64 x 64 aligned (records) | | R 4,091 against P 8,258 |
| Same two with model C | | R 4,612 (P 4,129: late) and 10,427 (P 8,258: late) |
| Pixel-path copy, line, point | | M3 |

**"Write to the first request" (brief 5.3, target at most 64), measured at M3a (V, model A, the bench's `first=` field: clocks from the command write to the first memory request, over the unit's 525 commands that made one):**

| Kind and mode | n | min | median | max |
|---|---|---|---|---|
| Clear (1), modes 2 / 4 / 6 | 19 / 20 / 25 | 61 / 58 / 58 | 61 / 58 / 58 | 73 / 59 / 73 |
| Box fill (4), modes 2 / 4 / 6 | 30 / 27 / 29 | 71 / 68 / 68 | 71 / 68 / 68 | 83 / 84 / 83 |
| Copy (5), modes 2 / 4 / 6 | 10 / 37 / 25 | 104 / 100 / 100 | 109 / 106 / 106 | 118 / 115 / 116 |

**The clear's usual 58 to 61 is inside the target and its worst, 73, is not; the box fill (68 to 84) and the copy (100 to 118) miss it throughout.** Why the maxima are 10 to 15 above the medians was not looked into (U). The M2 program is unchanged in this part, so these are the M2 figures, now measured. M3b may not add a clock before the 256-colour copy's first request (mid review I2).

**The pass rule (model A):** 135 commands of the unit's two sequences (kinds 1, 4, 5 with P at least 256, at least 8 destination words a row, no covered cell): **0 late.** Under model C every one of the hand commands above is late, including big ones; the bench excuses that model's holds as the older bench did, and the pass rule is stated for model A. **The margin at the tight end is small (V):** a 256-colour copy of 4 rows of 8 words has P = 259 and ran in 243 clocks in window 0 and **in 258 in window 1** (1 clock to spare); 3 rows of 10 words in window 1 ran in 242 against P = 242 (no spare). Anything that adds clocks to the copy's set-up would fail these shapes. The mid review can say whether the copy's set-up is to be shortened (words and clocks are both scarce) or the shape of the rule is to move.

**The late cases (model A, small commands):** an empty box R = 62; fills of 1 to 17 words and 1 to 2 rows are late against their P (P = 5 to 73; R = 80 to 102), and 1 to 3 rows of copy of up to 17 words likewise (R = 120 to 181 against P = 9 to 146). Late means R is above P; every one is a command with P under 256, which the pass rule excludes. D1 to D4 and D7 need lines, points and covered cells: M3. A per-class count of late commands over the sequences was not made (U).

## Size reading, M0, M1 and M2 (not a recommendation to buy anything)
**Superseded for the machine by the end review** (`fpga/ENGINE2_END_REVIEW.md`, question 1; the figures in `budget-by-module.md`, "Engine 2 M3b"): the complete engine, with the hardware commands 3, 6, 10, 11 and the questions need, is estimated (I) most likely between F-67's 1,500 and 2,200, and item (1) at NextNano's level. The bullets below are kept as the M0 to M2 record.
- **M0:** the F7 machine plus the present engine core as dead weight placed and routed at 14,544 cells with 0 violations. By the brief's rule that **bounds nothing** (an island with one input and one output).
- **M1:** skeleton 1,060 own cells against its limit of 1,000 (over), `scld2_mc_alu` over its limit, E2_core 1,169 (1,174 scaled) against the pass line of 1,200 (under, by less than Gowin's noise). The M1 stop fired
  and was decided by F-86 (`fpga/stuck/ENGINE2-1.md`): accepted with no cut, and M2 runs. The 1,200 line is reported, and M2 stops only if the hardware grows past M1's figure plus noise.
- **M2 (the real program, no hardware added):** every module's cells equal M1's, E2_core is **met** against the 1,200 line (by 31, under Gowin's noise) and under M2's stop of 1,270; ALU, block RAM, Fmax within their limits. The program is 327 words of 512 and projects over 512 for the whole engine (budget file, M2 section): the mid review decides the ROM size before M3.
- **On the brief's thresholds (F-67 kept):** E2_core 1,174 scaled is under about 1,500: stay on the Tang Nano 20K for SCLD 2 stage A, **if the program adds no hardware** (it must not; M3's rule). This is the
  skeleton's figure only.
- **Item (1), whole-machine release middle (C on V and I, brief 10):** 12,783 + E2_core + (0 to 430 for the rest of row E as program words) = **about 13,957 to 14,387** (I where the study's figures enter; E2_core is V).
  Against **13,000** (our packing estimate, I) it is above, by 957 to 1,387; against **14,400** (NextNano's level, C) it is just under, by 13 to 443. **M0 does not move either comparison** (a fit of an island
  bounds nothing), so no fit claim follows from these. The developer build with the serial report is 1,300 more (I). Step 5's F7 figure is high by an unknown share (U).
- Slices per cell, the front against row D and the 28.224 MHz margin for the whole machine: not measured here (U); the front alone is in the budget file's "Engine 2 alone".

## Three forms
Browser: built (`core/scld2.js`, the reference; never changed). Pi 400: the lab runs on one (card release 1); the engine core is not tried on a Pi 400. FPGA: measured alone (synthesis and place and route) and run against the reference in a Verilator bench (commands 1, 2, 4, 5, 7, 8, all six modes, covered cells; M3b), not on a board.

## Fixes and notes of M2 (for the mid review)
- **Hardware fixes: none.** The skeleton ran in the bench as built. The only RTL edit is the bench-only `ifdef PLANT_EDGE` in `scld2_mc_data` (the brief's EDGE plant); the build has it off.
- **A program fix the bench showed:** FL0 (the funnel's direction, BACK) is never reset, so a fill after a descending copy wrote its edge masks the wrong way round. Every fill now loads FL0 with 0 (`LDFL BACK` after `SUB PB, PB`, one word, no clock).
- **The DIR plant is defined differently from the brief's table.** "DESC forced 0" is not found by the brief's hand sequence (a copy of 4 bytes to the right within one row): an ascending funnel copy is overlap-safe for a shift of up to 4 bytes (corrected by the mid review: not "under 8"; at 5 to 7 bytes the read one word ahead takes a word written the step before). So DIR here is "the row loop runs ascending while the set-up is descending" (the word `BT BACK, drow` replaced by a NOP): found at the expected command and item. The sequence is unchanged (F-72); the brief's version ("DESC forced 0") is found by the mid review's hand case, a striped copy shifted 6 bytes (`handCases`, `fpga/ENGINE2_MID_REVIEW.md` I4).
- **Direction rule (also a note for the review):** the funnel's direction is BACK (tx > x) alone, not "ty > y or (ty = y and tx > x)"; rows already run bottom to top when ty > y, and for two different rows the in-row direction is free. The bench passes with it, copies in the same picture included.
- **Units:** `fpga-engine2` and `fpga-engine2-plant` are in `tests/run.mjs` (`node tests/fpga-engine.mjs unit2` and `plant2`).


## Engine 2 M3b: the program (2026-12-20)

**Built:** every micro-op of the format in use, for commands 1, 2, 4, 5, 7, 8 (section above). **Checked (V, bench models A, B, C and seed 2 model B, no difference from `core/scld2.js` row by row):** unit `fpga-engine2` on the full generator (all kinds, modes 1 to 6, windows on; 1,030 and 1,014 commands), the two tight 256-colour copy shapes (window 1, 4 rows of 8 words: P 259, R 256; 3 rows of 10 words: P 242, R 240; no clock was added before the copy's first request), `fpga-engine2-plant` (the 18 planted faults found at the named command and item, and `--lose-write`; the clean sequences pass on the clean RTL). **The pass rule (model A): 101 applicable commands, 0 late (seeds 1 and 2); 14 seeds in all (primary seeds 1, 3, 5, 7, 9, 11, 13 of this check): about 870 applicable, 3 late** (small 16-colour or 256-colour copies and fills with LOOK on and no covered cell in the box, 2 to 60 clocks over P; the generator's seeds 1 and 2 are what the unit runs).

**LOOK with no covered cell in the box (the cost, V).** LOOK is on for window 0 whenever any cell is covered, so a box that touches none still took the per-cell loops (one query a cell), which are 1.5 to 2 times the stock pace. The program now asks the box's cells once (fill: `fvr`; copy and scroll: `cov2` over the source and destination rectangles) and keeps the fast loops when none is covered (flag HIT). Before this, every one of the 6 extra seed pairs tried had late pass-rule commands (large scrolls and copies at about twice P, fills 10 to 20 percent over); after the copy part and the fill part, 3 late remain in all of them. **The price: with LOOK on, the first memory request comes after that scan** (3 clocks a cell): the table of "write to the first request" has medians of 300 to 5,500 and maxima to 9,600 for LOOK commands in modes 2, 3, 5, 6 (kind 5 mode 3 maximum 65,688 is the 16-colour pixel path, which was already slow before), against 58 to 118 where LOOK is off. The brief's target is 64 and the copy and fill missed it already at M3a; the pass rule holds. Decided by the end review (F-88): the 64 is a reported figure, not a target; the scan stays; the pass-rule misses it causes are D9, and the pixel path through covered cells is D10 (`ENGINE2_BRIEF.md` 12).

**Late-command split (model A, the unit's two seeds, P compared only when the bench can):** kind 1 28 of 59 late (empty 17, covered 7, small P 1, other 3); kind 2 105 of 131 (empty 50, small P 1, other 54; the end review found the 54 were mostly covered scrolls, which `classify()` did not tag: with the tag, covered 44, other 10, the 10 being narrow windows the pass rule leaves out, V); kind 4 138 of 203 (empty 108, covered 12, small P 11, other 7); kind 5 182 of 260 (empty 130, covered 30, pixel path 12, small P 9, other 1); kind 7 122 of 122 and kind 8 125 of 125 (lines and points are reported, not failed: D7).

**Not measured:** the later commands; the program with the later commands in it; timing inside the whole machine; anything on the board; Pi 400 (not tried).
