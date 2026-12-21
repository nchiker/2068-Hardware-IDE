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

## Engine 2 M4: the complete command set (2026-12-21; M4-1 to M4-8; end review done, its list closed in the same commit)

Marks as above (**V** measured, **C** calculated, **I** estimate, **U** unknown). Figures: `budget-by-module.md` ("Engine 2 M4-5", "Engine 2 M4-6 final measurement"); decisions F-120 to F-137 in `fpga/DECISIONS.md`; the brief `fpga/ENGINE2_M4_BRIEF.md`.

### What is in the FPGA (how it could be built)
- **The joined top `scld2_e2_top`** (frozen port list, F-124): the register front `scld2_front` (CPU registers $41, $47, $4A, $50-$59; 2 x 32 parameters, 8 x 16 window bytes, the 16-byte answer store, the status bits with command 3's one-flop hold), the microcoded core `scld2_mc` and `scld2_pace`. Nothing else: wiring only.
- **The core: eight modules.** `scld2_mc` (condition choice, act decode), `_seq` (11-bit program counter, 2-deep return stack), `_rom` (**1,536 x 36 in 3 block RAM**: array A 1,024 words in 2, array B 512 in 1), `_alu` (16 x 20 register file, one adder), `_mem` (the memory port, one outstanding read, the loop counter), `_data` (copy funnel, edge masks, merge, the point unit, record registers, the 8-bit `snib` for keyed copies), `_word` (new in M4: the letter's pattern, link and paper registers, the expander, OVER choice, the word compare, row byte, the 32-bit byte packer for the grab, the key compare, the final write-data choice), `scld2_pace` (unchanged). The new acts 26-31 (LDPAT, LDLC, WRL, ANSB, GWB, STAT) and conditions 27-31 (KEEPB, KEEPF, KEYHIT, ROWDONE, WINLO) are decodes of the existing microinstruction.
- **The program** (`scld2_mc.uc`): **1,400 of 1,536 words** (136 free, V; the end review's I1 added one word, `AND LY, IMM 255` in command 3's wrap, so a cursor at row 255 wraps to row 0 as the simulator's byte record does). Commands 1, 2, 3 (cursor letter), 4, 5, 6 (keyed copy), 7, 8, 10 (letter), 11 (grab) and the questions $80, $81, $82. $83 and $84 (sprites) are refused by the engine alone (D13). A few lines of the program are shared (the letter by commands 10 and 3, command 2's scroll by command 3).
- **Outside parts:** none for the engine. In the machine: the SDRAM (one outstanding read, F-68), the 8,192 x 18 record RAM, the 4,096-bit covered map; these are the connected stage's, not this note's.
- **Memory and timing needs:** the engine asks the port for one word a request and takes one outstanding read; it works with zero-wait (A), random 0-3 clock (B) and a 4-clock port job (C) memory in the bench, no difference from `core/scld2.js` in any of them. Clock: the machine clock, 28.224 MHz.
- **Not designed or measured (U):** the engine inside the whole machine (placement, routing and timing at 84-98% slices, F-137); the board; the sprite commands; a Pi 400 run with the engine (the Pi runs the simulator only).

### Size and timing (V, Gowin, three stamps 11111111 / A1B2C3D4 / 5EED0003, medians; M4-6's final measurement)
| Row | Figure | Limit |
|---|---|---|
| E2_core, synthesis own cells | **1,587** (1,542 / 1,600 / 1,587) | 1,599 |
| front | **825** (817 / 825 / 829) | 820, accepted by F-136 |
| engine with front | **2,416** (the median of the per-stamp sums) | |
| `_data` + `_word` joined | **766** | 770 |
| `_word` alone / `_data` alone (synthesis, once) | **362** / **412** | 370 / 410, accepted by F-136 |
| block RAM | **3** | exactly 3 |
| place and route, whole `w_engine` | logic 2,432 / 2,501 / 2,493, slices 1,501 / 1,513 / 1,547 | |
| Fmax (clock needs 28.224 MHz) | **44.27 MHz** median (44.266 / 44.474 / 37.515) | 40 |
| setup and hold violations | 0 and 0 in every stamp | none |
| words | 1,399 of 1,536 | 1,536 |

**Stamp s3, the slow one (V, read from its existing timing report `out/fpga/build/engine2_s3/impl/pnr/engine2.tr`, no rebuild):** the worst path has 21 logic levels, arrival 31.950 ns against a required 40.725 ns (setup slack **8.775 ns** at the 35.43 ns period; the report's Fmax is 37.515 MHz, the figure the stamp's clock constraint leaves). It runs from the program ROM's array B output (`u_core/u_rom/mem_b`, DO[10]) through the data unit's `dirty` decode and the front (`u_front` n731), the window index (`w_idx`: act 23 or K), the **front's window-byte RAM read** (`wm`, address to data), the ALU's operand-B choice (`BYTE[Wn]`), and then the whole ripple of the 20-bit adder (bits 5 to 19) into the flag register `u_alu/z_s0`. So the long path is *window byte read, then add, then flags*, not the memory port. The next three worst paths of s3 also start at the same ROM output (19 levels; they end in the register file and the flag `n`). **Candidate for the connected stage's one Opus change if C6's slack fails (F-136 (5)):** register the window-byte read (one clock) or take the flag from the adder's carry chain a clock later; neither is designed, nothing here was changed.

### Throughput (V, bench model A unless marked; R = clocks from the command write to the end of its drawing; P = the pace, 2.016 clocks a slot)
The speed test is the engine bench's: the LeapNext-shaped line of 64 letters (mode 4, ink 15 paper 4) and the same line with OVER, and the 64-letter runs of the generator.

| Work | P (pace) | R, worst of the bench (model A) | Letters a second at 28.224 MHz: at the pace / at R (C) |
|---|---|---|---|
| letter, 16 colours (modes 1, 3, 5) | 33 clocks | plain letters R 128 (mode 3) and 136 (mode 5); 142 is mode 1 with OVER (the log's figures) | 855,000 / about 210,000 |
| letter, 256 colours (modes 2, 4, 6) | 65 | 144-156 | 434,000 / about 190,000 |
| letter with OVER, 16 colours | 65 | 141-152 | 434,000 / about 190,000 |
| letter with OVER, 256 colours | 130 | 169-184 | 217,000 / about 160,000 |
| a 64-letter line, mode 4 (R 156 + 12 clocks between the CPU's writes) | 4,160 | about 10,750 | about 0.38 ms a line (C) |
| grab (command 11), clocks a slot | | 11.5-12 (A), 15-16 (B, C) | |
| keyed copy (6), clocks a slot | | 4.7-13.6 (A) | |
| $80 (1 slot) / $81 (64 slots) / $82 (no slot) | | about 52 clocks / 1.3 to 1.7 clocks a slot / not a drawn command | |

Every letter is later than the pace (D11: a letter's fixed cost, about 90 clocks, is more than its own P); none fails the bench's rule (R at most 2P + 256), so what the CPU sees is the letter taking its R, not P. At 1x the CPU's next letter takes far longer to write its parameters than R, so R does not show; only at 4x and 8x does the engine's R show, and then R, not the pace, is the limit. Command 3 adds D14: a `$52` read right after it waits for its status act, 44 held reads in the bench, the worst 51 clocks after the end-review cases (bound 64).

### Three forms (what stands behind each)
- **Browser simulator:** every command of the set is in `core/scld2.js`, which M4 never changed (it is the reference). Demos `demos/scld2-modes.tap` and `demos/scld2-colours.tap` exercise commands 10 and 4 in it.
- **Pi 400:** runs the simulator (card release 1 booted 2026-12-10); the engine is not on it, and these demos are not tried on a Pi 400.
- **FPGA:** the engine is measured alone (Gowin synthesis and place and route, three stamps) and run against the reference in a Verilator bench (about 1,000 commands a model, 3 memory models, 34 planted faults, all found: 33 plants plus `--lose-write`); it is not connected to the machine and not on a board.

### D15: a 256-colour keyed copy reads before every pixel write (end review I4, C)
In `scld2_mc_data.v` `rf_needed` is 1 for every WRX, so a WRX reads the word before it writes it. In 256 colours its byte enable already covers one whole byte (`pmx`), so that read is not needed there; it was harmless while WRX ran only in 16 colours. Per keyed pixel in 256 colours the engine therefore makes four port accesses (RDS1, the barrier RD, WRX's read, WRX's write) against the simulator's charge of 2 slots (3 in 16 colours). Memory and tallies still match the simulator (bench V); F-135's line "port count equals JS's charge" is wrong for this case. It is the same class as the pixel copy's barrier RD, which predates M4. In the connected machine the engine's real SDRAM use in a 256-colour keyed copy is about twice what the pace assumes (C). **Candidate, not made:** `rf_needed = (act == 8) & ~c256` (0 to 1 LUT, counted at 3 times by F-136 (4)), for the connected stage's C0 or the Fable review; no measurement has been made of it.

### Not measured, for the record
The engine's own R inside the machine (memory is never zero-wait there); timing and placement at 84-98% slices; the lean-build variants; the end review's findings (the review is next).

### Estimate rule from F-136 (4), for later decisions in this block
An approved change priced under 20 cells is **counted at 3 times its gate count until it is measured**, and a module row gets **at least its noise (about 25 cells) as margin** unless it is meant to fire on noise. M4's misses (M4-3, M4-5, M4-6) were each a few cells over because hardware was costed 2 to 4 times low; M4's measured figures above replace the estimates (the brief's 2,150-2,420 for the engine with front, I, which the measure tops).


## CS: the engine savings (connected stage's early part, 2026-12-21; F-150, F-151; V unless marked)

**What was built (four commits):** P-1 the front's `ONEPORT` parameter (0 = the old front the old engine uses; `scld2_e2_top` sets 1): one asynchronous read of `wm` at `run ? {eng_win, w_idx} : {win, rindex}` feeding both `w_q` and the `$55` read, the core's `w_idx = k[3:0]` (no act decode) and the write index its own wire `w_widx = rb`; P-2 the answer store `ansb1` 16 x 8, one byte written a clock (two RAM16), the 40-bit `ans` bus removed from the core (the front's input is tied 0 in `scld2_e2_top`; the port list of F-124 is unchanged), `ANSW` is now the length strobe (`alen` = 5) after five `ANSB` words (new source 8 = the STOPPED flag as byte 0; `ucasm` takes `ANSW` with no operands or with the old two registers, which the hardware ignores, so its golden encodings stand); S5 `rf_needed = (act == 8) & ~c256`; S6 ROWDONE and `rtog` removed (condition 30 reads 0); S4 (F-128 (6)) in its own commit: eight nibble compares serve both modes (a 256-colour pixel's EQ is its two nibbles ANDed) and one lane choice serves the expander and OVER. **A finding worth keeping:** the first P-2 build kept the 128 answer flops because the array's write sat inside a `generate` branch; Gowin extracted the RAM (`Extracting RAM for identifier 'ansb1'`) only once the array was written by one plain `always` block of its own.

**Tests (once per commit):** `fpga-engine-ref`, `fpga-engine`, `fpga-engine-plant` (the old engine, `ONEPORT` 0), `fpga-ucasm`, `fpga-engine2`, `fpga-engine2-plant` (34 plants, all found, OVER and KEY among them), `fpga-tp`, `fpga-clk`, `fpga-sdram`, `fpga-tp-hdmi`: all pass after S4 and after the answer-store fix. The program: **1,405 of 1,536 words** (+5).

**New references for C0's identity build (F-151 (4)):**
- `ucode.hex` sha256 `02dcd46d39b3a50c650fe08f5c0910657700795f9b25b2f5dba29cf300b4e09b`
- `ucode_b.hex` sha256 `b742d705d784363d19b733c7e148f6b81967682cf71356614ab9fb2f5f25beec`
- **stamp `11111111`: E2_core + front = 1,474 + 582 = 2,056** (C0's "within 90" counts from this, not from 2,359).

### Size and timing (Gowin, three stamps 11111111 / A1B2C3D4 / 5EED0003, medians; `engine_build.mjs --engine2`, synthesis and place and route)
| Row | s1 / s2 / s3 | Median | Limit (F-151 (3)) | Before (M4-6) |
|---|---|---|---|---|
| front, synthesis own cells (LUT + ALU + 6 x RAM16) | 582 / 577 / 585 | **582** | | 825 |
| E2_core (core, seq, rom, alu, mem, data, word, pace) | 1,474 / 1,521 / 1,457 | **1,474** | | 1,587 |
| **engine with front** | 2,056 / 2,098 / 2,042 | **2,056** | **2,260** | 2,416 |
| `_word` / `_data` / `_alu` | 450 / 451 / 434; 232 / 244 / 230; 458 / 478 / 453 | 450 / 232 / 458 | | 523 / 241 / 474 |
| whole `w_engine`, place and route logic | 2,121 / 2,167 / 2,110 | 2,121 | | 2,493 |
| registers | 561 / 561 / 561 | 561 | | 690 |
| slices | 1,296 / 1,299 / 1,263 | 1,296 | | 1,513 |
| block RAM | 3 / 3 / 3 | **3** | exactly 3 | 3 |
| **Fmax** (needs 28.224 MHz) | **43.155** / 48.323 / 47.096 | 47.096 | **>= 40 in every stamp** | 44.27 (s3 37.5) |
| setup / hold violations | 0 / 0 in every stamp | 0 | 0 | 0 |
| words | 1,405 | | 1,536 | 1,399 |

Saved: **360 cells** against M4-6's 2,416 (Fable's E: 217-304 for P-1, P-2 and S4 together; the answer store's 128 flops and the second window read port account for most). All limits hold (no stuck page).

**The worst path moved (V, s1's `.tr`, 23.14 ns, 18 levels, setup slack 12.26 ns):** ROM array B `DO[1]` (a K bit, fanout 57) - one LUT - the front's `run` choice (`n337`) - the window RAM read - the 8:1 choice - the ALU's operand B choice, the adder and the flag `z`. The act-23 decode and the `w_idx` choice are gone (was 4 LUTs and 10.4 ns before the RAM; now 2 LUTs), as Fable's S1 expected. s2 and s3 are 48.3 and 47.1 MHz.

### D15 after CS (V, the bench's port accesses, new in `engine_bench.cpp`: `ports=` and `slots=` in the `STAT` rows of the throughput table)
Command 6 (keyed copy), model A: mode 2 4,211 accesses for 2,806 slots (1.501), mode 4 1,800 for 1,200 (**1.500**), mode 6 4,139 for 2,758 (1.501); in 16 colours (modes 1, 3, 5) 1.34. So a 256-colour keyed pixel makes **three** port accesses (RDS1, the barrier RD, the WRX write) against the simulator's charge of two: S5 removed WRX's read (four to three) but the count is **not equal to JS's charge**, so **D15 is not closed; it now reads 1.5 accesses a charged slot in 256 colours** (the pixel copy's barrier RD, which predates M4, is the third). The connected engine's SDRAM use in a 256-colour keyed copy is about 1.5 times what the pace assumes (C, was about 2).

## C0 (connected stage, 2026-12-21): the cleanup and the identity build
The old engine's four modules (`scld2_engine.v`, `scld2_rect.v`, `scld2_line.v`, `scld2_point.v`), the `ENGINE2` ifdefs (`engine_top.v`, `w_engine.v`, `engine_build.mjs`, the bench's C++ compile), `engine_gowin.tcl` and the front's `ONEPORT` parameter (the one-port path kept; the 40-bit `ans` input and the old answer array gone) are deleted; `scld2_e2_top` is now `scld2_engine` (ports unchanged); `unit2`/`plant2` and the units `fpga-engine2`/`fpga-engine2-plant` are `unit`/`plant` and `fpga-engine`/`fpga-engine-plant`; `m0_build.mjs` is marked history. Units after it (each once): `fpga-ucasm`, `fpga-engine`, `fpga-engine-plant`, and the five `fpga-scld2c-*`: all pass.
**Identity build (V, `engine_build.mjs --engine2 --stamp 11111111 --tag _c0`):** `ucode.hex` 02dcd46d39b3a50c650fe08f5c0910657700795f9b25b2f5dba29cf300b4e09b and `ucode_b.hex` b742d705d784363d19b733c7e148f6b81967682cf71356614ab9fb2f5f25beec, both equal CS's; place and route logic 2,121 (1,701 LUT, 156 ALU, RAM16 44), registers 561, slices 1,296, block RAM 3, Fmax 43.155 MHz, 0 setup and 0 hold violations: every figure equals CS's stamp 11111111, so E2_core + front is 2,056 (limit: within 90 of it). MET.
