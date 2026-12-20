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
