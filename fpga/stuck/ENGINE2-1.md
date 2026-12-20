# ENGINE2-1: the skeleton is over its limit (Engine 2 part M1; builder, Sonnet, 2026-12-20)

**Rule hit:** `ENGINE2_BRIEF.md` 8 M1 stops: "the skeleton total over 1,000" and "any module over its limit". Both fired in the one Gowin build with the complete hardware and a random program.
The brief says to end the step with this page and the per-module table as the night's result. M2 has **not** been started. Nothing was trimmed to get under, and no fix was tried.
Numbers are in `fpga/figures/budget-by-module.md` (sections "Engine 2 alone" and "M0 packing build"); this page does not copy them beyond the table below.

| Module | Own cells (V) | Limit | Designer / reviewer (I) |
|---|---|---|---|
| `scld2_mc` (top) | 24 | 60 | 10 to 25 / 20 to 50 |
| `scld2_mc_seq` | 106 | 130 | 70 to 100 / 70 to 100 |
| `scld2_mc_rom` | 0, 1 block RAM | 10, 1 block RAM | 0 / 0 |
| **`scld2_mc_alu`** | **463** | **420** | 180 to 250 / 280 to 360 |
| `scld2_mc_mem` | 91 | 110 | 60 to 90 / 60 to 90 |
| `scld2_mc_data` | 376 | 460 | 300 to 380 / 330 to 400 |
| **Skeleton** | **1,060** | **1,000** | 620 to 845 / 760 to 990 |
| `scld2_pace` (unchanged) | 109 | | 107 |
| **E2_core** | **1,169** (1,174 PnR-scaled) | 1,200 (the M2/M3 pass line) | 730 to 950 / 870 to 1,100 |

Checks that passed in the same build: 1 block RAM (the ROM alone was checked first: exactly 1 block RAM, 0 cells), no DSP, Fmax 51.444 MHz (limit 40), ALU cells 77 (limit 200), 0 setup and 0 hold violations,
registers 220 against the parts list's about 222.

## What the figures say (for the decider; I did not decide)
- The excess is one module: `scld2_mc_alu`, 103 over the reviewer's top and 43 over its limit. The rest of the skeleton is inside the reviewer's ranges (`data`, `seq`, `mem`, the top).
  Standalone synthesis of the same file gives 416 (under the 420 limit): the module's own row moves by about 50 with Gowin's attribution, so the **total** (1,060) is the firm figure.
- Where the ALU's cells go (diagnostic synthesis of the file alone, one B-source replaced by a register each time, LUT removed): FUNC 88, the three shifts 29, BYTE 22, CONST 20, AND and OR 21,
  SHADE 4. Nothing is a single large item; the register file (60) and the adder (20) are as the parts list says.
- **E2_core is 1,169 (1,174 scaled), 31 cells (26 scaled) under the pass line of 1,200.** The skeleton limit of 1,000 was derived as 1,200 minus the pace's 107 minus about 100 of Gowin noise; this build uses
  the 100 up (1,060 + 109 = 1,169 against 1,200 leaves 31). M2 and M3 add no hardware (program words are block RAM content), so the pass line is met by a margin under Gowin's noise.
  That is the fact the decision turns on; the brief's own rule is to stop.

## Options (not chosen; for a fresh Opus or the owner)
1. **Accept the skeleton** at 1,060 (the limit's margin for noise was not needed; E2_core stays under 1,200 at this build) and run M2 with the pass line as written, knowing a later build can move by about 100.
2. **Cut the ALU first.** The brief says "do not trim to squeeze under" for M2's pass line; M1's rule is a stuck page and a decision. Candidates by cost are FUNC (88), the shifts, BYTE, CONST. Each is a design
   change to a part of the format (4.1 and 4.3), so it is a design question, not the builder's.
3. **Read M1 as the figure and stop**: E2_core 1,174 scaled is under the thresholds' 1,500, and item (1) (`ENGINE2_BRIEF.md` 10) is computable now (see `fpga/figures/engine2-core.md`).

Resume point: parts M0 and M1 are committed. M2 starts from `fpga/ENGINE2_BRIEF.md` 8 M2 once the decision is in the Log. The hardware in `fpga/rtl/scld2/scld2_mc*.v` is lint-clean
(Verilator `-Wall`) and **has not run in any bench**: only synthesis was measured, as M1 requires. M2 is where it first meets `core/scld2.js`.

## Decision (fresh Opus decider, 2026-12-20): F-86, option 1 with a margin rule. No ALU cut. Run M2.
**Why not cut (option 2).** Each candidate costs program words or clocks, and words are the resource that can still fail (450 to 520 of 512 by the reviewer, I). FUNC (88): ROWHA and SHL8 become 8 to 10 doubling µIs at each use, which falls on every point and line pixel (D7 grows from about 24 to about 35 clocks a pixel, I); CROW, SHR2 and the `>>3` shift are right shifts, which no add, AND or OR can make, so they cannot go; EDGE and EDGED add words to the covered-cell piece scans, already the largest routine. CONST (20): 8 constants become IMM loads chosen by mode, about 10 to 20 words and clocks in the box set-up, which the tightest copy case already needs inside 64 clocks. BYTE (22) is the only path to the parameters. AND/OR (21) serve the alignment test and the masks. A realistic cut is about 40 to 90 cells (I): "stop at 1,000" would mean spending tens of words to save about 0.4% of the whole machine.
**Why not stop (option 3).** The M1 figure is V for this RTL, which has never run, with a random program. As the size of a working engine core it is an estimate (I): bench fixes can change it, and M3's word count can force a second block RAM and a format change. M2 measures both, cheaply.
**The rule from here (brief sections 8 and 13, marked F-86).** 1,200 is reported ("met" or "missed by N"), not a stop. M2 stops over 1,270 synthesis (M1's 1,169 plus about 100 of noise: the hardware grew). M3 stops over 1,400 PnR-scaled or more than 100 over M2's. ALU 200, 1 block RAM, Fmax 40 are unchanged. The owner's question 4b comes only over F-67's 1,500 (scaled).
**What the figures mean.** F-67 reads E2_core 1,174 scaled as "stay on the 20K", and that reading holds at any figure under the new stops. What decides the board is item (1), the whole machine, and that is mostly I (`fpga/figures/engine2-core.md`). M0 bounds nothing. Only a connected machine build would make the whole machine V, and that is not part of this step.

## What the builder does next (M2; tonight if the runbook's time allows, otherwise next session)
1. Read F-86 and `fpga/ENGINE2_BRIEF.md` 8 M2 and M3 (the lines marked F-86). Do not change `scld2_mc_alu` to save cells.
2. Write the M2 program in `fpga/rtl/scld2/scld2_mc.uc`, scoped exactly as before: ENTRY, dispatch, box and colours, fill with records, whole-path copy with records, 256 colours, no covered cells, and the M2 plants, keeping the RECORD and SET rules of section 7. Print the words used.
3. Bench changes of section 7 (`engine_top.v`, `w_engine.v`, the `windows: false` option with its before/after hash of seeds 1 to 3, the parts `unit2` and `plant2`, and the units in `tests/run.mjs`). Get `fpga-engine2` and `fpga-engine2-plant` (10 plants plus `--lose-write`) passing. Fix RTL bugs the bench shows and list each one with its module. A new register, unit, act, condition or field is a new stuck page. Two strikes as usual.
4. One Gowin build of the real program: `flock -w 7200 .../out/.heavy.lock node fpga/figures/src/scripts/engine_build.mjs --engine2`.
5. Record in `budget-by-module.md`: the "Engine 2 fills and copies (M2)" row and the per-module table beside M1's, with E2_core against 1,200 (met or missed by N), against M1 (the change per module) and against the 1,270 stop; ALU, block RAM and Fmax; then item (1) recomputed with the M2 figure. Commit and push.
6. Stop for the mid-step review. Do not start M3. The review projects the whole engine's words and decides the ROM size first.
