# Engine 2 brief: the microcoded SCLD 2 drawing engine core, with a parts list (for the Sonnet builder)

Written 2026-12-20 by an Opus designer (owner approved Opus for the runbook roles), after the engine core measured 4,348 own cells (`fpga/figures/budget-by-module.md`, section "Engine core alone") and the Fable review `fpga/NEXTNANO_METHODS.md` (commit 089f73b) proposed a microcoded core. **Reviewed the same day by a fresh Opus (`fpga/ENGINE2_BRIEF_REVIEW.md`: 3 blockers, 7 important, 7 minor, all applied here and in F-79, F-80; its appendix A has sample microprograms for the fill, the copy and the line).** **This brief is the spec; its decisions are F-79 (the sizing rule's parts list, amending F-66) and F-80 (this core) in `fpga/DECISIONS.md`.** A choice that is not here is a design question (`fpga/stuck/E2-<n>.md`), never decided by the builder. No HDL was written with this brief. Nothing in it is measured unless marked V.

**Amended 2026-12-20 by F-86 (fresh Opus decider, stuck page `fpga/stuck/ENGINE2-1.md`).** M1 stopped on its limits (skeleton 1,060 against 1,000; `scld2_mc_alu` over its limit). The skeleton is **accepted as built, no ALU cut**, and M2 runs. The 1,200 line is kept as the **reported** line (met, or missed by N) and is no longer the stop; the stops of M2 and M3 are now the "no hardware added" checks against the measured M1 figure and F-67's 1,500 (sections 8 and 10). The mid review also projects the program words of the whole engine (section 13). Changed text is marked "(F-86)".

**Amended 2026-12-20 by F-87 (the mid review after M2, `fpga/ENGINE2_MID_REVIEW.md`).** The M2 program is 327 words for about a third of the work. The present engine projects to about 700 to 1,000 words and the whole engine to about 870 to 1,320 (I). So **the program ROM becomes 1,024 words in 2 block RAMs**, with a format that reaches 2,048 without another change (4.1, 4.2). M3 splits into **M3a** (the format change, measured) and **M3b** (the program) (section 8). Changed text is marked "(F-87)".

**Amended 2026-12-20 by F-88 (the end review after M3, `fpga/ENGINE2_END_REVIEW.md`).** The "write to the first request" target of 5.3 becomes a reported figure; the LOOK pre-scan stays; D9 and D10 join section 12. The complete engine (commands 3, 6, 10, 11 and the questions) is estimated there with its hardware (I). Changed text is marked "(F-88)".

Marks: **V** measured (bench, tool report; one run, one seed); **C** arithmetic on V or documented figures; **I** our choice or an estimate; **U** unknown. By F-66, nothing marked I is a claim that anything fits. The reference is `core/scld2.js` (**JS**). It is never changed and never the side under test.

## 0. Rules for this step
- **Do not touch:** `core/` (a stop); `fpga/rtl/scld2/scld2_front.v` and `scld2_pace.v` (kept exactly: F-71, F-70); `fpga/rtl/board/`, `fpga/boards/`, `fpga/build/build.mjs`, `fpga/boot/` (other builders and the F7/F8 reviewers work there); `fpga/vendor/`; `~/Projects/LeapNext`, `~/2068-Leap`; the board (no `openFPGALoader`, no serial tools).
- **The simulator is not changed and its timing is kept.** The owner has not answered Question 4a (may the engine's timing follow the hardware). F-70 pacing stays exact as built. A place where the hardware is late is reported (section 12), never "fixed" in `core/`.
- **Do not polish the present `scld2_rect` or its neighbours.** They stay untouched in the tree until M3 passes, then they are deleted in the same part (replaced code goes).
- Commit with `git commit -m ... -- <your paths>` and push `main` after each part whose tests pass. Never `git commit -a`. No force-push, no branch. A rejected push is reported, not pulled. End commit messages with the attribution line the orchestrator gives you.
- Before editing a shared file (`tests/run.mjs`, `fpga/DECISIONS.md`, `fpga/figures/budget-by-module.md`, the docs), run `git status <file>`. If another agent has it modified and uncommitted, leave it and add your change in your next part.
- **Every Gowin build** runs under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. Verilator runs are not heavy.
- Two strikes (`fpga/PLAN.md` section 2). Only the impacted tests, once: `node tests/run.mjs --all --jobs 4`. One STATUS line per part goes in your report (the orchestrator writes `docs/STATUS.md`).
- **Every first difference is printed** (the bench already does this: command index, parameters, item, expected and got). Nobody reruns a test to find out why.

## 1. What this step builds, and what it does not
**Builds:**
1. **M0:** one Gowin build that measures how full this chip gets with our machine in it (section 8: what it does and does not bound).
2. **M1:** the new core's fixed hardware (the skeleton), built alone in Gowin with a placeholder program.
3. **M2:** fills and copies in microcode, checked by the existing bench, then measured against the pass line.
4. **M3:** the rest of the present engine's commands in microcode, matched to `core/scld2.js` row by row, then the final Gowin measurement.

The new core is `scld2_mc` ("mc": microcoded). It has exactly the ports of today's `scld2_engine`, so the front, the bench top, the C++ bench and the wrapper see no change. It does what the present core does: commands 1, 2, 4, 5, 7, 8 as section 3 of `fpga/ENGINE_BRIEF.md` defines them, with the same tallies, records, cursor bytes, answers and pacing.

**Not built:** commands 3, 6, 9, 10, 11 and the questions. They become program words in a later step. Any hardware they need is a design question then. (F-87: JS has no command 9; the list is 3, 6, 10, 11 and the questions `$80` to `$82`, since `$83`/`$84` are sprite logic. The hardware they lack is listed in `ENGINE2_MID_REVIEW.md` I3.) Also not built: the watch, the colour operations, windows' covered-map recompute (part K), the record RAM and its clear (part C), the SDRAM controller and its crossing (F12), the display, sprites, palette, the register pair and CPU wait, anything on the board. Also not built: a slimmer front. Fable's 250 to 350 for a front read through the register file is a later item, not this step.

## 2. The decisions in short
**F-79 (sizing rule, part 2, amends F-66).** Every brief for new hardware gives a parts list per module: its adders with widths, its registers, its RAMs and its states. Each module gets a cell limit, and the step gets a skeleton total. The builder builds the skeleton alone in Gowin before writing the rest. A module over its limit, or the skeleton over its total, stops the builder at that boundary. Estimates are made per part of the parts list, never per function. This brief is the first written that way (section 3).

**F-80 (this core).** The engine core becomes a sequencer. It has:
- one 20-bit adder;
- a 16 x 20-bit register file in RAM16 with two read ports;
- a 36-bit microinstruction from one block RAM (512 words);
- a small memory interface that takes its address from the register file;
- a data unit (the copy funnel, edge masks, half-byte merge, the point's pixel logic, the record registers);
- the present `scld2_pace`, unchanged.

Every command is program words. What a program sees stays the same: registers, waits, picture, records, cursor, answers, tally and busy.

**Kept exactly (F-68 to F-72):**
- The memory port (F-68), with all of its rules.
- The record and covered-map ports (F-69).
- Pacing exact to the clock (F-70), by the unchanged `scld2_pace` fed from the registered slot count.
- The front (F-71): `scld2_front.v` is not edited.
- The bench and its method (F-72): JS expected files, the replay rule, models A, B and C, planted faults, the shift-register wrapper.

## 3. Parts list and limits (F-79)
Cells are Gowin synthesis own cells from the per-module report: LUT + ALU + 6 x RAM16. **E2_core** is the own cells of `scld2_mc` and of every module under it, `scld2_pace` included. The **skeleton total** is E2_core minus `scld2_pace`. `scld2_pace` is carried unchanged and already measured: 107 cells, 43 ALU (V). The estimates are the designer's and the reviewer's, each built from these parts (I). They are not a fit claim.

| Module (file in `fpga/rtl/scld2/`) | Adders (width) | Registers (flops) | RAMs | States | Estimate, designer (I) | Estimate, reviewer (I) | **Limit** |
|---|---|---|---|---|---|---|---|
| `scld2_mc` (top: wiring, `run`, the go/latch of `view_left/top`, `ans_clr`, `w_idx` mux, `ans` assembly, the act and op decode) | none | run 1, VL 5, VT 5 | none | none | 10 to 25 | 20 to 50 (with the decode, about 30) | **60** |
| `scld2_mc_seq` (sequencer) | PC + 1 (9) | PC 9, return stack 2 x 9, pointer 1, valid 1 | none | none (the microinstruction is the state) | 70 to 100 | 70 to 100 | **130** |
| `scld2_mc_rom` (program store) | none | the block RAM's output | **1 block RAM**, 512 x 36 (**F-87: 2 block RAMs, 1,024 x 36, from M3a**) | none | 0 | 0 | **10, exactly 1 block RAM (F-87: exactly 2 from M3a)** |
| `scld2_mc_alu` (register file, B operand, FUNC, CONST, BYTE, adder, result mux, flags) | one add/subtract (20) | Z 1, N 1, FL 8 | register file 16 x 20 with 2 read ports: 10 RAM16 (60 cells) | none | 180 to 250 | 280 to 360 (RF 60, adder 20, result mux 40, B mux 60, FUNC 90, CONST 20, BYTE 10, flags 15) | **420** |
| `scld2_mc_mem` (memory interface, loop counter, slots) | CNT down-count (16) | CNT 16, FIRSTF 1, OUTST 1, phase 2, SLC 3, slot_r 10 | none | auto-read: 3 (idle, read, write) | 60 to 90 | 60 to 90 | **110** |
| `scld2_mc_data` (data unit) | slot rule (4-bit sum) | SW0 32, SW1 32, R 2, FM 8, LM 8, SNIB 4, FCOL 8, PFL 6, FREC 18, REC 18, CV 1, DIRTY 1, rpend 1 | none | none | 300 to 380 | 330 to 400 | **460** |
| `scld2_pace` (unchanged) | debt (30) | 31 | none | none | 107 (V) | 107 (V) | not in the skeleton total |
| **Skeleton total** (the six modules above) | | about 222 flops | 1 block RAM, 10 RAM16 | | 620 to 845 | 760 to 990 | **1,000** |
| **E2_core** (skeleton + pace), the M2 and M3 line | | | | | 730 to 950 | 870 to 1,100 | **1,200 reported; stop over 1,270 at M2, over 1,400 scaled at M3 (F-86); ALU ≤ 200; 1 block RAM; Fmax ≥ 40 MHz** |

**Why the skeleton limit is 1,000 (brief review B1).** M2 and M3 add no hardware, so E2_core at M2 is the skeleton plus `scld2_pace` (107, V) give or take Gowin's run-to-run noise (about 100). The pass line 1,200 therefore admits a skeleton up to about 1,000 (1,200 − 107 − about 100). A tighter stop at M1 would end the step on a core that passes M2. A skeleton above the designer's 845 is still **recorded in the budget table as an estimate miss** (F-79's purpose), even when it is under 1,000.

**M1's result and F-86.** M1 measured the skeleton at 1,060 and E2_core at 1,169 (V for this RTL with a random program; figures in `budget-by-module.md`, "Engine 2 alone"). Both stops fired; the decider accepted the skeleton without a cut (F-86, reasons there and on the stuck page). From here **the M1 figure is the reference for "no hardware added"**: M2's and M3's E2_core are compared with it, not with the 1,000 derived above.

The module limits add up to more than 1,000 on purpose: each sits about 15% over the reviewer's top, so it catches a gross miss in one module, not Gowin's attribution across module borders (a module's own row can move by hundreds: `ENGINE_END_REVIEW.md` I2). The total is what binds.

**ALU cells expected:** about 20 (adder) + 9 (PC) + 16 (CNT) + about 6 (slot rule) + 43 (pace) = about 95 (I), against the limit of 200. The present core has 1,295 (V).

## 4. The core, bit by bit
### 4.1 The microinstruction (36 bits, one word a clock)
| Bits | Field | Meaning |
|---|---|---|
| 35:33 | `seq` | 0 NEXT; 1 JMP (K[8:0]; if K[9] is 1, the target is {K[8:4], cmd[3:0]}: the dispatch table); 2 BT (branch to K[8:0] if the condition {K[9], cond} is true); 3 BF (if false); 4 CALL K[8:0] (push PC + 1); 5 RET (pop); 6 reserved (refused); 7 DONE (`run` falls at the end of this clock, PC to IDLE). **(F-87, from M3a:** 1 JMP and 4 CALL go to {cond[0], K[9:0]}; 6 is **JMPD**, the dispatch, to {K[9:4], cmd[3:0]}, and K[9] is no longer JMP's dispatch flag; 2 BT and 3 BF keep the condition {K[9], cond} and go to {PC[top:9], K[8:0]}, inside the branch's own 512-word page. cond[0] of JMP, CALL and JMPD must be 0 while the ROM has 1,024 words. MOVC is refused with JMP, CALL and JMPD, because their cond field is address)** |
| 32:29 | `cond` | the condition's low 4 bits (4.2); also the condition of MOVC |
| 28:26 | `op` | 0 NOP; 1 MOV d ← B; 2 ADD d ← d + B; 3 SUB d ← d − B; 4 CMP (flags of d − B, no write); 5 AND; 6 OR; 7 MOVC d ← B if cond (cond 0 to 15; flags unchanged) |
| 25:22 | `d` | destination register and A operand. For memory, record and covered-map acts it is also the register that holds the address |
| 21:18 | `rb` | B register (bm 0, 4, 5, 6, 7). For WWR it is the window byte index |
| 17:15 | `bm` | B operand: 0 RF[rb]; 1 IMM (K sign-extended); 2 BYTE (K: 4.3); 3 CONST[K[2:0]]; 4 RF[rb] << c256; 5 RF[rb] >> 3; 6 RF[rb] << 3; 7 FUNC(RF[rb], K[2:0]) |
| 14:10 | `act` | the side action (4.4) |
| 9:0 | `K` | an immediate, a BYTE or CONST or FUNC selector, or a branch target with K[9] as condition bit 4 or the dispatch flag |

**Conflicts the assembler refuses:**
- A K operand (bm 1, 2, 3, 7) together with JMP, BT, BF or CALL.
- MOVC with BT or BF.
- MOVC with a condition of 16 or more.
- A reserved code.

**Flags:** Z and N are set by ops 1 to 6 from the 20-bit result (CMP from the difference). NOP and MOVC leave them unchanged.

**N is valid only for values under 2^19 in size.** Coordinates (16-bit parameters, 17-bit sums), cell indices and counts qualify. **Half-byte addresses (4.9) can reach 786,431 and are never compared**; their N is meaningless.

### 4.2 The sequencer (`scld2_mc_seq`)
**Next PC:**

| Situation | Next PC |
|---|---|
| `rst` | IDLE |
| `go` | 0 (ENTRY) |
| the µI stalls (4.5) | PC (the same word is read again) |
| otherwise | by `seq` |

The ROM is read synchronously: the address is the next PC, and the word is in the output register in the next clock. So the next PC is combinational from the µI register, the registered flags and the live inputs. A one-clock `valid` flop after reset makes the first word a NOP.

**`run`** rises at `start` (clock c0), as today, and falls at the end of the DONE µI. **DONE stalls while OUTST is set** (no read is outstanding when `run` falls), and DONE never shares a µI with a memory act (1 to 8) or SLOT (their slots would be reported after `run` falls). At `go`, CV and DIRTY are cleared.

**Layout:**
- Word 0 is ENTRY: `MOV P14, BYTE[p14] ; ANSCLR`. It runs in clock c0 + 2, so `ans_clr` comes within F-71's 3 clocks.
- Word 1 is the dispatch `JMP` with K[9] set.
- Words 16 to 31 are the dispatch table (one JMP per command number; unused entries are DONE).
- IDLE is word 511: `NOP ; JMP 511`. It has no act.
- **(F-87, from M3a)** The PC and the return stack are 10 bits. IDLE is word 1,023. Word 1 is `JMPD` with the table's base (16). Every unused table entry up to 31 is DONE.

**Return stack:** 2 deep. The assembler refuses a static call chain deeper than 2, and any recursion.

**Conditions (5 bits; 0 to 15 are also usable by MOVC):**

| # | Name | Meaning |
|---|---|---|
| 0 | Z | zero |
| 1 | NZ | not zero |
| 2 | N | negative |
| 3 | NN | not negative |
| 4 | LE | N or Z |
| 5 | GT | not LE |
| 6 | LAST | CNT = 1 |
| 7 | CZ | CNT = 0 |
| 8 | COV | `c_q` (valid only in the µI right after a COVQ) |
| 9 | LOOK | `win = 0` and `any_cov`: the box is clipped and some cell is covered |
| 10 | C256 | 256 colours |
| 11 | CV | REC holds a point-cache record |
| 12 | DIRTY | the cached record must be written back |
| 13 | WIN0 | window 0 |
| 14 | BASIC | romset and window 0 and mode 3 or more |
| 15 | SMALL | mode 1 or 2 |
| 16 to 23 | FL0 to FL7 | the flag bits |
| 24 | DRAWN | `drawn` |
| 25 | TALL | mode 5 or 6 |
| 26 | COLS64 | modes 3 to 6 |
| 27 to 31 | reserved | refused |

Conditions use the registered flags and counters as they stand at the start of the clock, and the live `c_q`. **FL0** is DESC: the funnel's shift direction for RDS (4.5). **FL7** is STOPPED: byte 0 of ANSW. FL1 to FL6 belong to the program.

### 4.3 Register file and ALU (`scld2_mc_alu`)
- **RF:** `reg [19:0] rf [0:15]`, written synchronously at d with the result when the op writes and the µI does not stall. Read asynchronously at d (port A) and rb (port B). Gowin maps this to RAM16SDP4, duplicated for the two read ports: 10 RAM16. That is C from the front's arrays: its two-read-port arrays came out as 48 RAM16 (V).
- **The adder:** 20 bits, add or subtract (SUB, CMP), one instance. AND and OR are LUTs. The result mux covers MOV, add/subtract, AND, OR.
- **BYTE (bm 2):**
  - K[4:0] is the index.
  - K[5] = 1 takes the window byte `w_q` (so `w_idx` = K[3:0]); otherwise the parameter `p_q` (so `p_idx` = K[4:0]).
  - K[6] = 1 gives {sign-extended byte, 8'b0}; otherwise the byte zero-extended.
  - So a 16-bit signed parameter is `MOV X, BYTE[lo] ; ADD X, BYTE[hi]`.
  - Parameters and window bytes stay readable for the whole command: the front latched the set and window at go, and `$51` and `$55` writes wait while busy. **A freed register can always be reloaded from the front.**
- **CONST (bm 3, K[2:0]):**
  - 0: width (256 or 512)
  - 1: height (192 or 384)
  - 2: cols (32 or 64)
  - 3: rows (24 or 48)
  - 4: PIC1 = 0x60000, picture 1's base in half-byte units
  - 5: LB2, a picture line in half-byte units (256, 512 or 1,024 by mode)
  - 6: VL8 = `view_left[4:0]` · 8
  - 7: VT8 = `view_top[4:0]` · 8

  VL and VT are latched at go, as today: `$58`/`$59` writes do not wait. CONST 6 and 7 are not gated by the mode: window 0's left and top are VL8 and VT8 only in modes 1 and 2 (SMALL), and 0 in modes 3 to 6 whatever `$58`/`$59` hold, so the program uses them only under SMALL (JS 644-645).
- **FUNC (bm 7, K[2:0]):**
  - 0 ROWHA: v << (lsh + 1), lsh = 7, 8 or 9 by the mode's line bytes (a row to half-byte units).
  - 1 CROW: (v >> 3) << cs, cs = 5 for 32 columns, 6 for 64 (a picture row to its cell-row index).
  - 2 SHR2: v >> 2 (half-byte units to 16-bit slot index, for Wd).
  - 3 SHL8: v << 8.
  - 4 SHADE: shade(v[7:0], PFL[2]) = (bright and v < 8 ? v | 8 : v), masked to 0xFF or 0x0F by the mode.
  - 5 EDGE: 8 − (v & 7), the distance to the next cell edge.
  - 6 EDGED: ((v − 1) & 7) + 1, the distance down to the previous cell edge (the descending piece scan of copies under LOOK; brief review I1).
  - 7 is reserved. The builder may define it if the program needs it, within the `alu` limit, and lists it in the note.

  Logical shifts are taken only on values not under 0: clip before shifting.
- **FL[7:0]:** loaded only by LDFL (4.4).

### 4.4 Acts (5 bits)
The **address** of every memory, record and covered-map act is RF[d] (port A). Memory: word = RF[d][19:3], lane = RF[d][2:0]. Record: RF[d][12:0], with bit 12 the picture. Covered map: RF[d][11:0]. The µI's ALU op usually steps d, and that write lands only when the act completes. **CNT −1** means CNT is decremented when the act completes.

| # | Act | What it does |
|---|---|---|
| 0 | NONE | |
| 1 | RD | read the word; 0 slots; data to SW1 (SW0 ← SW1) |
| 2 | RD1 | the same, 1 slot |
| 3 | RDS | funnel read, 0 slots: data shifted in by FL0. Ascending: SW0 ← SW1, SW1 ← data. Descending: SW1 ← SW0, SW0 ← data |
| 4 | RDS1 | pixel-path source read, 1 slot, placed as RD. At m_ack, SLC ← RF[d][2:0]. At m_rvalid, SNIB ← the half-byte of the data at SLC (pixel 2l is the high half of byte l) |
| 5 | WRF | fill write. If the mask has a half lane, it reads the word first (0 slots). Write: be and data from PM and FCOL; slots F(PM). FIRSTF ← 0; CNT −1 |
| 6 | WRC | copy write: data from the funnel, be from PM, slots F(PM). FIRSTF ← 0; CNT −1 |
| 7 | WRP | point write. Reads first if 16 colours or PFL OVER (1 slot if OVER, else 0). Writes the PXU's value at the lane; slots c256 ? 1 : 2. REC ← NEWREC, DIRTY ← 1; CNT −1 |
| 8 | WRX | pixel-copy write. Reads the destination first (0 slots), then writes SNIB at the lane; 2 slots. CNT −1 |
| 9 | RRD | `r_re`; REC ← `r_q` in the next clock; CV ← 1, DIRTY ← 0 |
| 10 | RWRF | `r_we`, `r_d` = FREC; CNT −1 |
| 11 | RWRR | `r_we`, `r_d` = REC; DIRTY ← 0 |
| 12 | COVQ | `c_addr` = RF[d][11:0] this clock; `c_q` is tested by the next µI only |
| 13 | LDCNT | CNT ← res[15:0]; FIRSTF ← 1 |
| 14 | LDFM | FM ← 8'hFF << res[2:0] |
| 15 | LDLM | LM ← 8'hFF >> (7 − res[2:0]) |
| 16 | LDR | R ← res[2:1] (the funnel's byte shift) |
| 17 | LDFCOL | FCOL ← res[7:0] |
| 18 | LDREC | FREC ← {PFL[3], PFL[2], res[15:0]} |
| 19 | LDPFL | PFL ← res[5:0]: INVERSE 0, OVER 1, BRIGHT 2, FLASH 3, KEEP-BRIGHT 4, KEEP-FLASH 5 |
| 20 | SLOT | slot_r ← res[9:0] (a lump, used for a copy row's source tally) |
| 21 | LDFL | FL[d[2:0]] ← N (the registered flag of the previous op); op must be NOP |
| 22 | DECN | CNT ← CNT − 1 |
| 23 | WWR | `w_we`; `w_idx` = rb; `w_wd` = RF[d][7:0]; op must be NOP |
| 24 | ANSW | `ans_we`; `ans` = {RF[rb][15:0], RF[d][15:0], 7'b0, FL7}; op must be NOP |
| 25 | ANSCLR | `ans_clr` = (cmd = 7) and `p_q`[0]. The µI's B must be BYTE parameter 14, low |
| 26 to 31 | reserved | refused |

`res` is this µI's ALU result. Loads 13 to 20 happen in the clock the µI completes. One act a µI: a load is never in the same µI as a memory act.

**A branch µI cannot carry a K operand** (4.1), so a step in a µI with BT or BF comes from a register (bm 0, 4, 5, 6): for example `WRF DA ; ADD DA, STEP8 ; BF LAST, w`, or a register holding 1 for `RWRF RA ; ADD RA, ONE ; BF LAST, r`. Where registers are short, the step goes in a separate non-memory µI placed where the next memory µI would stall anyway (section 5.2).

**`r_re`, `r_we`, `m_req` only while `run`** (the bench checks this): IDLE has no act, and DONE is the last µI of a command.

### 4.5 The memory interface (F-68 reused, `scld2_mc_mem`)
- **Stall rule:** a µI with a memory act (1 to 8) stalls while OUTST is set. It then presents its request (`m_req`, `m_we`, `m_addr` = RF[d][19:3], `m_be`, `m_wdata`, all held, since RF[d] cannot change before completion). It stalls until `m_ack`. For WRF, WRP and WRX with a read first, the first `m_ack` ends the read phase, the µI waits for `m_rvalid`, and the second `m_ack` (the write's) completes it. **Only the completing clock** writes the RF and loads the registers of 4.4, and only then does `seq` take effect.
- **OUTST** is set at a read's `m_ack` and cleared at its `m_rvalid`. So there is at most one read outstanding, and the next request is presented the clock after `m_rvalid`. A read µI completes at its `m_ack`; non-memory µIs run while the read is outstanding (only memory acts and DONE wait on OUTST). Do not add a stall there: the copy loop's speed depends on it.
- **No combinational path from `m_ack` or `m_rvalid` to `m_req`:** `m_req` depends on the µI register, OUTST and the phase register. `m_ack` does reach the next PC (the stall), which F-68 allows. Model A's `m_ack` with `m_req` then has no loop.
- **Read data:** SW1/SW0 as in the act table, loaded at `m_rvalid`. The fill's merge and the PXU use SW1. Fills, points and the pixel path run with FL0 = 0.
- **Funnel:** `({SW1, SW0} >> 8·R)[31:0]`.

  The program sets the copy up as follows. Let D be the destination's first byte in half-byte units (HA), S the source's, and E_D the destination's last byte's last unit (odd).
  - **Ascending (FL0 = 0):**
    - Load SA = S − (D & 6) as an HA (its word is m0 + q, and R = (S − D) mod 4 bytes).
    - Load DA = D, FM from D, LM from E_D, CNT = (E_D >> 3) − (D >> 3) + 1, and R.
    - One prefetch RDS, then loop `RDS ; WRC BF LAST`.
    - Each source read is a word strictly above the last word written, so overlap is safe (C).
  - **Descending (FL0 = 1):**
    - Let S' and D' be the last source and destination bytes in HA (D' = E_D − 1).
    - Load SA = S' − (D' & 6) + 8 (the word m1 + q + 1, the same R) and DA = D'.
    - FM still comes from D and LM from E_D (see Masks).
    - The registers step −8.
    - The same loop. Each source read is a word not yet written.

  The prefetch and the read past the run's end are reads, so they have no side effect. `m_addr` may be any 17-bit word.
- **Masks:** FM is the low end's mask (from the run's first unit) and LM the high end's (from its last unit), in either direction.
  - The low end is the first word written when ascending and the last when descending: lowend = FL0 ? LAST : FIRSTF, highend = FL0 ? FIRSTF : LAST.
  - PM = (lowend ? FM : FF) & (highend ? LM : FF). A one-word run gets both.
  - hi = PM{6,4,2,0}, the high half of lanes 3 to 0 (even pixel). lo = PM{7,5,3,1}. full = hi & lo; half = hi ^ lo.
  - be = hi | lo, using the PMX of 4.7 for WRP and WRX.
  - Write data, lane l: the high half is `hi[l] ? Vh : SW1[8l+7:8l+4]` and the low half is `lo[l] ? V[3:0] : SW1[8l+3:8l]`.
  - V = FCOL (WRF), the PXU value (WRP), SNIB (WRX). Vh = c256 ? V[7:4] : V[3:0]. WRC takes the funnel instead.
  - In 256 colours every lane is full when the masks come from HA (the last unit is odd). So **one slot rule serves every write: F(mask) = 2·popcount(half) + (number of 16-bit halves with a full lane)**.

    This equals JS: Wd in 256 colours; T with its odd ends in 16 colours (`ENGINE_BRIEF.md` 4.5, C). For a one-pixel PMX it is c256 ? 1 : 2.
- **CNT:** 16 bits, loaded by LDCNT. LAST = (CNT = 1), tested before the decrement, so `BF LAST, loop` runs CNT times. 16 bits covers a line's 65,535 steps.

### 4.6 Records and covered map (F-69)
- `r_addr` = RF[d][12:0] for RRD, RWRF, RWRR. The program puts the picture in bit 12: the cell base for the drawn picture is precomputed with + 4,096 · drawn, and the copy's source with its own picture.
- `r_q` is captured into REC in the clock after RRD (rpend).
- `c_addr` = RF[d][11:0] during COVQ only. The covered map is the drawn picture's: bit 12 is ignored.
- **Adjacency rules (the assembler checks them):**
  - COV is tested only by the µI right after a COVQ, and that µI carries no memory act (if it stalled, `c_q` would no longer belong to the COVQ).
  - Neither a REC user (WRP, RWRR) nor another RRD comes right after an RRD.
- **REC is shared:** it is the point's one-entry cache (CV and DIRTY; both are cleared at go), and a copy's record in flight. FREC is a fill's record {FLASH, BRIGHT, paper, ink}.

### 4.7 The pixel unit (PXU, in `scld2_mc_data`)
The lane is RF[d][2:0] of the WRP or WRX µI.

- **PMX:**
  - 16 colours: one-hot at RF[d][2:0].
  - 256 colours: bits 2l and 2l + 1, with l = RF[d][2:1].
- **oldb** = SW1's byte at lane RF[d][2:1].
- **oldp** = c256 ? oldb : (RF[d][0] ? oldb[3:0] : oldb[7:4]).
- **bright** = PFL[4] ? REC[16] : PFL[2]; **flash** = PFL[5] ? REC[17] : PFL[3].
- **colour** = shade(FCOL, bright). FCOL holds the raw ink for points.
- **papm** = c256 ? REC[15:8] : {4'b0, REC[11:8]}.
- **on** = PFL[1] ? ((oldp ≠ papm) == PFL[0]) : ¬PFL[0].
- **V** = on ? colour : papm.
- **NEWREC** = {flash, bright, REC[15:8], on ? colour : REC[7:0]}.

This is the present `scld2_point`'s logic without its address arithmetic and in-box test (JS 708 to 724). Those become program words.

### 4.8 How pacing taps the slot count
`slot_r` (10 bits) is registered. In a completing clock it is loaded with the completing access's slots: the read rule of the act, or F(mask) for a write. In a SLOT µI it is loaded with `res[9:0]`. Otherwise it is 0. A memory µI and a SLOT µI never share a clock.

`slot_v` = `slot_r` feeds the unchanged `scld2_pace` (`start`, `clr_pace`, `run`), as D6 does today. The program puts DONE at least one µI after the last completing access, so every slot is reported no later than the clock in which `run` falls (F-70).

A copy row's source tally is one lump, Wd(S, E) = ((E_HA − 2) >> 2) − (S_HA >> 2) + 1, the same for every row of a command (C). Destination slots come from the writes. **The tally is never derived from the port's activity except through these JS rules.**

### 4.9 Coordinates, half-byte addresses, and reusing the pixel arithmetic
- **HA (half-byte address)** = byte address x 2 + half (16 colours: pixel x itself; 256 colours: 2x).
  - A row's HA = picture base (0 or PIC1) + ROWHA(row).
  - A pixel's HA offset = x << c256 (bm 4).
  - The word is HA[19:3], the byte lane HA[2:1], the half HA[0].
  - The masks take HA[2:0] directly in both colour depths.
- **Bases computed once a command, offsets per pixel.** The window's left and top are multiples of 8. So:
  - a picture point's HA = HBASE + ROWHA(y) + (x << c256), with HBASE = picture base + ROWHA(top) + (left << c256);
  - its cell = CBASE + CROW(y) + (x >> 3), with CBASE = 4,096 · picture + CROW(top) + (left >> 3);
  - x and y are relative to the box.

  This replaces the present core's seven covered-map addresses and five address generators with one adder and two shifts.
- **Cell clips are pixel clips >> 3 (no second clip).**
  - Fill records are written only when (x | y | w | h) & 7 = 0, and then the box, x, y, w and h are all multiples of 8. So the cell rows max(0, y >> 3) to min(H >> 3, (y + h) >> 3) are FY0 >> 3 to FY1 >> 3, from the pixel clip FY0 = max(0, y), FY1 = min(H, y + h), taken only when it is not empty.
  - Copy records (all six multiples of 8): the cells inside at both places are KX0 >> 3 to KX1 >> 3, from the copy's pixel clip KX0 = max(0, −x, −tx), KX1 = min(w, W − x, W − tx). The same holds for rows.
  - The record loops reuse those registers through bm 5. That this equals JS is C; the bench confirms it.
- **The copy's direction** is decided once per command from the coordinates: DESC = ty > y, or ty = y and tx > x. For one picture this equals the present `da > sa` on bytes, because a row's in-line byte difference is under a line. For two pictures any order is right.

## 5. The program (`fpga/rtl/scld2/scld2_mc.uc`): routines, budgets, targets
### 5.1 Routines
These are a sketch for the builder: structure and budgets are binding, and the microcode is the builder's.

- **ENTRY and dispatch** (2 words, plus 16 of table).
- **Box and colours** (about 30). Window 0: modes 1 and 2 from VL8 and VT8, otherwise the whole picture. Window n: w0·8, w1·8, max(0, min(w2, cols − w0))·8, and the same for rows. Colours by `BASIC` and the command (`ENGINE_BRIEF.md` section 3). FCOL and FREC are loaded with SHADE. HBASE and CBASE are computed here for points.
- **Fill** (1, 4, scroll's bottom; about 70):
  - The clip with MOVC, for example max(a, 0): `CMP a, Z0 ; MOVC.N a, Z0`.
  - AHA = (left + FX0) << c256 and BHA = ((left + FX1) << c256) − 1. FM and LM are loaded once, CNTV = (BHA >> 3) − (AHA >> 3) + 1.
  - Per row: DA = ROWHA + AHA, LDCNT, then `WRF ; BF LAST, self`, and ROWHA += LB2.
  - LOOK: runs of one cell, each tested with COVQ (the same tally as JS's runs, since cell edges are even, C).
  - Records: when aligned, cell loops over FY0 >> 3 to FY1 >> 3 and FX0 >> 3 to FX1 >> 3: `RWRF ; ADD RA, ONE ; BF LAST`, testing COVQ per cell under LOOK.
- **Copy** (5, scroll's top; about 130):
  - The clip KX0, KX1, KY0, KY1; DOWN, BACK and DESC as FL bits; `whole` as in `ENGINE_BRIEF.md` 4.4.
  - Whole path: the funnel loop of 4.5 per row. SROW and DROW step by ±LB2, and the row's source lump goes through SLOT.
  - LOOK: pieces cut at every source and destination cell edge (EDGE), with adjacent kept pieces merged before they move. Each merged piece is one funnel run with its own lump.
  - Pixel path (16 colours otherwise): `RDS1 ; WRX ; BF LAST` per pixel, the registers stepping ±1, with two COVQs per pixel under LOOK.
  - Records: the cells inside both places, in JS's order (`ENGINE_BRIEF.md` 4.4: reversed by ty > y and tx > x). Per cell: RRD at the source cell, then RWRR at the destination, two COVQs under LOOK, then DECN.
- **Scroll** (about 15): by = min(p13, H >> 3) << 3. Copy (0, by, W, H − by) to (0, 0), then fill (0, H − by, W, by) with shade(paper). A scroll by 0 still copies (JS 883).
- **Line** (about 45):
  - Per line: long and short sides, SUM = long >> 1, SX and SY as ±1 or 0, FLAT as an FL bit, CNT = long; length 0 goes straight to its answers.
  - The area: lines = p12 | p13 << 8 replaces H if it is not 0 and under H.
  - Per step: SUM += short; on a wrap SUM −= long and both axes step, otherwise the long axis.
  - The area test (x first, then y) is both stock's rule and the point's box test, so a line's points skip the point routine's own test.
  - Then the point body: HA and CELL from the bases, COVQ under LOOK, the cache, WRP. A skipped step uses DECN.
- **Point** (8; about 45): the box test, then the same body.
  - The cache: `CMP CELL, CCELL` with CV.
  - On a miss: if DIRTY, RWRR at CCELL; then RRD at CELL; CCELL ← CELL.
  - At command end: if DIRTY, RWRR.
- **End** (about 15):
  - Cursor bytes by WWR (command 1: w4 = w5 = 0; command 2: if w5 ≥ p13 then w5 −= p13). Both are unconditional, empty box or not.
  - ANSW for command 7 with stock's rule.
  - The cache write-back, then DONE.

**Program size: about 360 of 512 words by the designer's count, 450 to 520 by the reviewer's hand sketches (I, `ENGINE2_BRIEF_REVIEW.md` I2 and appendix A).** The covered-cell copy pieces are the largest routine (110 to 140 words: two scans of about 32 and one emission of about 37). The 512-word limit is a real risk at M3. So:
- Write for words from the start: row bases at box column 0 (a run's start is `MOV SA, SRH ; ADD SA, LO<<c256`); one emission routine for both copy directions, the caller swapping the piece's ends around its CALL; B operands that do the work (`SUB T, FUNC SHR2(SA)`, `ADD CELL, X>>3`); the cell probe as a CALL.
- The assembler prints the words used. The M2 program is measured at M2, and **the mid review projects M3's words** before M3 starts.
- Over 512 stays a stuck page. The known ways out (a 1,024-word ROM in 2 block RAMs, which needs 10-bit targets and so a format change; or a small hardware piece scanner) are design questions, never the builder's. M1's cell figure stands either way.
- **(F-87) Decided by the mid review:** the measured M2 program is 327 words, about 1.6 times its sketches, and the present engine projects to about 700 to 1,000 words (I). **The ROM is 1,024 words (2 block RAMs) from M3a.** M3's limit is 1,024 (a stop); its words are also reported against 768, the reserve for the later commands (170 to 320 words, I). With words no longer the binding resource, M3 prefers clocks: separate loops per case, where the tight copy has no clock to spare (`ENGINE2_MID_REVIEW.md` I2).

### 5.2 Register use
The 16 registers suffice for each routine (I, from the sketches below). A routine short of registers reloads parameters from the front (2 µIs each) or recomputes. It never adds registers: that is a design question.

| Routine | Live in its inner loop (a sketch, not binding) |
|---|---|
| Fill rows | FX0/AHA, FY0, FX1, FY1, LEFT, TOP, BW, BH, ROWHA, ROWS, CNTV, DA, STEP8, PB, T, spare (a zero is `IMM 0`; the records' ONE reuses a dead row register) |
| Copy whole path, no covered cell | S0, D0, SA, DA, LBS (±LB2), STEP (±8), WORDS, LUMP, ROWS, T (10; the rest free) |
| Copy, covered-cell pieces (worked by the review, I) | XS = left + x, XD = left + tx, KS, KE (scan start and end), SRH, DRH (row bases at box column 0, stepping by LBS), SY, DY (picture rows for CROW, stepping ±1), ROWS, A (scan column), PS (pending piece start; HAVE is an FL bit), LBS, and the temporaries T, U, SA, DA: 16. Cell probes are recomputed each time (`MOV U, FUNC CROW(SY) ; MOV SA, XS ; ADD SA, A ; ADD U, SA>>3 ; COVQ U`), so no cell-base register is held. The emission uses only T, U, SA, DA. Its funnel loop is three µIs and needs no STEP register at the same speed: `L: RDS SA ; ADD SA, IMM ±8` / `ADD DA, IMM ±8` / `WRC DA ; BF LAST, L` (the middle word runs in the clock the write would stall on OUTST; DA starts one step back). KS can be recomputed from the parameters (6 to 8 µIs) if one more register is needed |
| Line | X, Y, SUM, LONG, SHORT, SX, SY, BW, AH, HBASE, CBASE, HA, CELL, CCELL, T (the x stop's previous point is X − SX, and Y − SY after a wrap, recorded in an FL bit) |

### 5.3 Speed targets
Model A, clocks. The paced rate is 2.016 clocks a slot (C).

| Work | Target | Paced (C) | Present core (V, `engine-core.md`) |
|---|---|---|---|
| Fill, middle words | 1 clock a word (2 at most) | 4.03 a word | 1.41 a slot (kind 1) |
| Whole-path copy | 3 a destination word | 8.06 a word | 5 a word |
| Pixel-path copy (16 colours) | 5 a pixel | 6.05 | 5 |
| Row overhead, no covered cell: fill / copy | ≤ 8 / ≤ 12 | | |
| Record write (fill) / record copy | 1 / ≤ 12 a cell | 0 | 1 / 3 |
| Write to the first memory request (fills, copies) | ≤ 64 (**F-88: reported, not a target**; the pass rule and the tight shapes are the speed checks) | | ≤ 40 target |
| Line, drawn pixel (cache hit, 256 colours, no OVER, no covered cell) / skipped step | ≤ 24 / ≤ 12 | 2.02 to 6.05 / 0 | 6.47 a slot |
| Point command | ≤ 64 | 3 to 7 | 18 to 43 |

**Pass rule (bench, model A, unchanged):** every command of kinds 1, 2, 4, 5 with P ≥ 256, at least 8 destination words a row on average, and no covered cell has R ≤ P. The unit already fails otherwise. Lines and points are reported, not failed, as today. They will be slower than the present core's (D7).

**The tightest case (brief review I6):** a 256-colour copy of 4 rows of 8 words has P about 259 (C). R ≈ set-up + 4 × (24 + about 10) + about 15 at the end: with the set-up at the 64-clock target R ≈ 215; at 80 it is about 230. So the copy's path from the command to its first request must stay within the 64-clock target: compute the records' bounds and anything else row 0 does not need after the rows. Fills have more room (R about 0.8 P at worst).

## 6. The microassembler and its test
- **`fpga/ucasm.mjs`** (ours, MIT, plain ES module).
  - It exports `assemble(source, { plant, random })`.
  - Its command line writes `out/fpga/engine2/ucode.hex` (512 lines of 9 hex digits), `ucode.lst` (address, hex, source line), and one `ucode-PLANT_<name>.hex` per microcode plant.
  - Source syntax: one µI a line, `label: OP d, B ; ACT ; SEQ cond, target`, with `.reg NAME n`, `.flag NAME i`, `.equ`, `.routine` and `.end`.
  - A plant is a suffix `;@PLANT NAME: <replacement µI>` on the line it replaces. The replacement is one word for one, so addresses never move.
  - `--random <seed>` writes 512 pseudo-random words for M1, and checks that every value of every field appears at least once.
- **Refusals,** each with its rule named in the error:
  - the K conflicts of 4.1;
  - MOVC rules;
  - op not NOP with LDFL, WWR, ANSW;
  - ANSCLR without BYTE parameter 14;
  - COV not right after COVQ, or tested by a µI with a memory act;
  - DONE in a µI with a memory act or SLOT;
  - REC used or RRD right after RRD;
  - an undefined label;
  - more than 512 words;
  - a call chain deeper than 2, or recursion;
  - a reserved code;
  - an unknown plant name;
  - a plant that changes no word;
  - **(F-87, from M3a)** a BT or BF whose target is outside the branch's 512-word page (PAGE); MOVC with JMP, CALL or JMPD; cond[0] = 1 on JMP, CALL or JMPD while the ROM is 1,024 words; DONE together with RRD, RWRF, RWRR, DECN or COVQ (these acts are not gated by completion and would repeat while DONE stalls on OUTST); more than 1,024 words. The hex is 1,024 lines; `--random` writes 1,024 words.
- **Unit `fpga-ucasm`** (Node, seconds; new part `ucasm` in `tests/fpga-engine.mjs`):
  1. **Golden encodings written by hand from the table of 4.1** (never produced by the assembler): at least one per seq code, op, bm and act; a branch on a condition of 16 or more; the dispatch JMP.
  2. Each refusal above, on a bad snippet, with its named error.
  3. The program assembled twice gives identical files.
  4. Each plant's hex differs from the clean one only in that plant's tagged words.
  5. `--random` coverage.

  The RTL decodes the same table. A mismatch there shows in the bench, at its first difference.

## 7. The bench and the planted faults (F-72 carried over)
**Changed (nothing else):**

| File | Change |
|---|---|
| `fpga/sim/scld2/engine_top.v` and `fpga/figures/src/w_engine.v` | An `` `ifdef ENGINE2 `` chooses `scld2_mc` in place of `scld2_engine` (identical ports). `engine_top.v` passes `` `UCODE_HEX `` to the core's `UCODE` parameter when defined. The default is `"out/fpga/engine2/ucode.hex"`, read by `$readmemh` when the model starts (the bench runs at the repo root). |
| `fpga/sim/scld2/engine-seq.mjs` | One option, `windows: false`: the writes that open windows 2 to 7 are not emitted, while their random draws still happen. **With default options the output is byte-identical to today's:** the builder hashes the expected files of seeds 1 to 3 before and after and puts both in the report. |
| `tests/fpga-engine.mjs` | New parts: `ucasm` (section 6); `unit2` (as `unit`, RTL list with the new files, define `ENGINE2`, the assembler run first); `plant2` (as `plant`, with the table below). |
| `tests/run.mjs` | Units `fpga-ucasm`, `fpga-engine2`, `fpga-engine2-plant`. |

**At M2,** `unit2` runs `generate(seed, { kinds: [1, 4, 5], modes: [2, 4, 6], windows: false })`. That is 256 colours, no covered cell, and both kinds of record: a clear always writes records, so they cannot wait for M3.
- Models A, B and C on seed 1, and model B on seed 2.
- The hand cases whose commands and modes fall inside the subset. The others print "deferred to M3".
- The class check is limited to copy-fwd-same, copy-back-same, copy-up, copy-down, copy-from, rec-fill, rec-copy (each at least 3).
- The model A pass rule applies.

**At M3** `unit2` runs exactly what `unit` runs today (every kind, mode and class, both seeds, every hand case). At the end of M3:
- `unit2`/`plant2` replace `unit`/`plant`, and the units go back to their old names.
- The `ENGINE2` ifdefs go.
- `scld2_engine.v`, `scld2_rect.v`, `scld2_line.v`, `scld2_point.v` are deleted.

**Planted faults: the same 18 names, sequences and expected findings** (`engine-seq.mjs` `planted()`, unchanged). Each run is a separate Verilator build with `PLANT_<name>`, and also `UCODE_HEX` for a microcode plant. Each is found at its expected command and item, and the same sequence passes on the clean core.

| Name | Where it lives in engine 2 | The fault | Part |
|---|---|---|---|
| REFUSE, NOWAIT, SET | `scld2_front.v` (unchanged) | as today | M2 |
| PACE, STOP | `scld2_pace.v` (unchanged) | as today | M2 |
| EDGE | data unit (`ifdef`) | LM drops lane 2's byte enable for a 256-colour run ending at lane 2 | M2 |
| CLIP | microcode | the fill's right edge uses FX1 + 1 | M2 |
| RECORD | microcode | FREC's ink not shaded (MOV in place of SHADE) | M2 |
| DIR | microcode | DESC forced 0 | M2 |
| RECCOPY | microcode | record-copy columns never reversed | M2 |
| NIBBLE | data unit (`ifdef`) | the half-lane merge writes the wrong half | M3 |
| TALLY | data unit (`ifdef`) | F(mask) counts a half lane as 1 | M3 |
| COVER | microcode | the LOOK branch of fills replaced by NOP | M3 |
| MERGE | microcode | kept pieces not merged | M3 |
| CURSOR | microcode | command 2's cursor write skipped | M3 |
| LINE | microcode | SUM starts at long >> 1 plus 1 | M3 |
| STOCK | microcode | a y-outside stop reports the previous point | M3 |
| CACHE | microcode | the end-of-command write-back replaced by NOP | M3 |

So 10 run at M2 and 18 at M3, plus `--lose-write`, which is bench-side and kept.

**Two rules so a correct core finds each plant at its expected item (brief review B3):**
- **RECORD:** the program computes the record's shaded ink (for LDREC) in its own word, separate from the shade used for FCOL, and the plant replaces only that word. Otherwise command 4's fill colour changes too (the hand sequence fills in the shaded ink), the bench reports the picture first, and the plant is "not found".
- **SET:** command 4's p15 is read no earlier than clock c0 + 14 (after the box). The hand sequence's `$4A` write is performed 12 clocks after the command write, so an earlier read would hide the front's plant.

**Microcode bugs get planted faults too:** 10 of the 18 are in the program. The assembler test proves each changes only its words, and the bench proves each is found.

## 8. Parts, in order
Commit and push each part when its tests pass. Each Gowin figure goes into `fpga/figures/budget-by-module.md` in the same commit (F-66).

### M0. Our packing build (one Gowin build; a second only if the first fails)
- **The script:** `fpga/figures/src/scripts/m0_build.mjs` (new). The whole script, the copy included, runs inside the locked command (`flock ... node .../m0_build.mjs`): F8's builder rebuilds `out/fpga/build/ts/` under the same lock.
  - It copies the sources, `pins.cst` and `c.sdc` of the last default machine build (`out/fpga/build/ts/`, the F7 machine, 9,534 cells, V) into `out/fpga/build/m0/`. It takes the commit from that build's `TS_GIT` stamp and records it as found, its dirty flag included (today `107b8b5F`: the trailing F means part 5 was built from uncommitted changes on top of 107b8b5). If the stamp is an F8 build, the M0 row says the base is the F8 machine.
  - It adds `scld2_front.v`, the present `scld2_engine.v`, `scld2_rect.v`, `scld2_line.v`, `scld2_point.v`, `scld2_pace.v` and `w_engine.v`.
  - It patches **only the copy** of `ts_top.v` with two anchored edits, and stops if either anchor is not found exactly once:
    1. Before the last `endmodule`: `wire m0_so; w_engine u_m0 (.clk(clk_mach), .si(fcnt[0]), .so(m0_so));`
    2. `assign O_led = ~{ready_m, fcnt[5], led_bad, run27};` becomes `... fcnt[5] ^ m0_so ...`.
  - It writes `run.tcl` as `build.mjs` does (the same options, name `m0`) and runs `gw_sh`.
  - If `out/fpga/build/ts/` is missing, it stops: the orchestrator rebuilds it. **Never run `build.mjs` here**, since the board's file lives in that folder.
- **Read (V):** PnR logic cells (LUT / ALU / RAM16), registers, block RAM, slices and %, every clock's worst setup and hold slack, violations, and whether place and route finished. **Violations are listed in two groups:** paths wholly inside `u_m0` (the dead weight's own logic: the old engine has 27 logic levels and 44 MHz alone, V) and all others.
- **"Fits at N"** means it placed and routed, with 0 violations outside `u_m0` and worst setup slack ≥ 0.3 ns on every clock outside `u_m0`. N is the PnR cells. If the only violations are inside `u_m0`, the result is "placed and routed at N, timing U" and still counts as a fit for packing (no M0b on that account).
- **If it fails** (not placed, not routed, or violations outside `u_m0`), one second build: `m0b` with `fpga/figures/src/w_m0b.v` (new: `scld2_front` + `scld2_rect` only, inputs from one shift register, outputs XOR-reduced, the F1 method). That is about 13,000 cells (C on V). No third build without Opus's word.
- **What the figure means (brief review B2).** The 5,200 added cells are an island with one input and one output, which the placer can park anywhere: easier than logic wired into the machine (I). So:
  - **a fit at N** means N cells of this mix placed and routed at our clocks (V). A connected machine of N cells may stop lower (U). **N is never quoted as a lower bound on our ceiling, and no fit claim rests on it alone.**
  - **a failure at N** means the ceiling for connected logic is below N (C on V; I that connected logic is no easier). This is the firm direction.
  - A connected version needs F8's bus decode and F12's memory port (integration work), so it is not offered here.
- **Budget table:** row "M0 packing build" and a short section (both builds if two), each with the meaning above in one line. No other file copies the numbers.

### M1. The skeleton (stop at the limits)
- **Files:** `fpga/ucasm.mjs` and the unit `fpga-ucasm`; the six new modules of section 3, complete hardware with nothing stubbed; `engine_top.v` and `w_engine.v` with `ENGINE2`; `scripts/engine_build.mjs` with `--engine2 [--random SEED]`. That flag adds the new files and the define, copies the hex into the build folder with its path made absolute (as `build.mjs` does for its ROM tables), and writes `out/fpga/build/engine2/`.
- **The ROM:** written as `ts_bootrom` writes its blocks: `reg [35:0] mem [0:511]; initial $readmemh(UCODE, mem); always @(posedge clk) q <= mem[addr];`. Gowin maps that form to block RAM (C from `ts_bootrom` and `ts_report`, V). 512 x 36 is exactly 18 Kbit, one block only in its 36-bit form, and Gowin has rounded an inferred array up before (`ts_rom24k.v`, V). **So M1 starts with a synthesis-only Gowin run of `scld2_mc_rom` alone** (minutes, heavy lock): not exactly 1 block RAM is a stuck page at once, before the other modules are written.
- **Checks:** a Verilator lint of the new RTL with no warning of width, unused or undriven nets (a named `lint_off` with its reason is allowed where a field is legitimately unused by some decode; each one is listed in the note); then one Gowin build with `--random 1`.
- **Read:** per-module own cells, ALU, registers, RAM16, block RAM; Fmax; the total register count against the parts list's flops (about 222, ±15%). Outside that band something was trimmed or added: report which module. If Gowin puts the µI register in fabric (+36 flops in the ROM module) rather than in the block RAM's output register, report it; it is not a mismatch.
- **The skeleton against the estimates:** above the designer's 845 is written in the budget table as an estimate miss, with the module that caused it, even when under the limit.
- **Stops (each one ends the step with a stuck page):**
  - the skeleton total over 1,000;
  - any module over its limit;
  - ALU over 200 (E2_core);
  - block RAM not exactly 1, or the ROM mapped to logic;
  - any DSP;
  - Fmax under 40 MHz.

### M2. Fills and copies (the pass line)
- **Program:** ENTRY, dispatch, box and colours, fill with records, copy (whole path, records), all for 256 colours without covered cells, plus the M2 plants.
- **Tests:** `fpga-engine2` (the M2 subset of section 7) and `fpga-engine2-plant` (10 plants + `--lose-write`) pass. Then one Gowin build of the real program.
- **Hardware fixes (F-86).** The skeleton has never run. A fix the bench shows is needed (a wrong decode, a missing enable, a width) is allowed and is not "adding hardware". Each fix is listed in the report with its module. A new register, unit, act, condition or field is still a design question (stuck page).
- **Reported line (F-86):** E2_core against 1,200 (the Fable proposal's figure): "met" or "missed by N". Not a stop.
- **Stops (F-86; any one):** E2_core (synthesis own cells) **over 1,270** (M1's 1,169 plus Gowin's noise of about 100: the hardware grew beyond the skeleton; stuck page naming the modules that grew and the fixes); ALU over 200; block RAM not 1; Fmax under 40 MHz. If E2_core PnR-scaled is over 1,500 (F-67's line), the stuck page also carries the owner's question 4b as Fable framed it (the larger board, or a Next-style machine on this board). Do not trim to squeeze under any line.
- **Report also:** E2_core minus M1's, per module; the program words used; item (1) of section 10 recomputed with M2's figure.
- **Mid-step Opus review after M2,** before M3 starts (section 13). It also projects M3's program words from the measured M2 program (section 5.1), and those of the whole engine (F-86, section 13).
- **Then stop for the review.** M3 does not start until the mid review's findings are fixed.

### M3 as amended by F-87 (this replaces the list below where they differ)
**Before M3a:** the mid review's fixes are in (`ENGINE2_MID_REVIEW.md`: B1 `frecs` clips before shifting, I1 the read slot under OVER only for WRP, I4 the striped DIR hand case). Nothing is left open from M2.

**M3a. The format change, then measure (no M3 program word before it passes):**
1. `scld2_mc_rom` becomes 1,024 x 36.
   - First a synthesis-only Gowin run of the module alone, under the heavy lock. It must report exactly 2 block RAMs.
   - If it does not, write the ROM as two 512 x 36 arrays chosen by a registered address bit 9.
   - Still not 2: a stuck page.
2. `scld2_mc_seq`: a 10-bit PC and return stack, the targets of 4.1 (F-87), JMPD on seq 6, IDLE 1,023. `scld2_mc` passes what the sequencer needs. Nothing else changes.
3. `fpga/ucasm.mjs`: 1,024 lines, plus the F-87 refusals of section 6.
4. `fpga-ucasm`: the changed golden vectors worked out by hand again from 4.1 (JMP, CALL, JMPD, a BT in page 1), each new refusal, and a page-crossing BT.
5. The program: word 1 becomes `JMPD`, and table entries 25 to 31 become DONE.
6. `fpga-engine2` and `fpga-engine2-plant` pass.
7. One Gowin build, recorded in a row "Engine 2 M3a (format)": E2_core per module against M2's, block RAM, Fmax.
   - Expected about +10 cells in `scld2_mc_seq` (I). The I1 fix moves a few LUTs either way.
   - **This figure is the "no hardware added" reference for M3b.**
8. **Stops:** E2_core over 1,270 synthesis (F-86's M2 stop carried); block RAM not exactly 2; Fmax under 40 MHz; any DSP.
9. Commit and push.

**M3b. The program (scope as below; F-87 limits):**
- **Scope:**
  - scroll with its cursor;
  - the 16-colour paths: fills with half lanes, the whole/pixel test, the pixel path;
  - covered cells: fill runs, fill records, copy pieces with merge, the pixel path's two probes, copy records;
  - lines with the area, stock's rule and the answers;
  - points with the cache and its write-back.

  Also the 8 M3 plants: NIBBLE and TALLY as data-unit `ifdef`s (bench only); COVER, MERGE, CURSOR, LINE, STOCK and CACHE in the program.
- **Rules:**
  - **Clip before every shift** (`>>3`, SHR2, CROW on a difference: mid review B1).
  - **The 256-colour copy without LOOK gains no clock before its first request** (mid review I2). Its margin is 1 clock and 0 clocks on the two shapes below. New tests (16 colours or pixel path, LOOK) go behind a branch that copy does not take, or the set-up is shortened first.
  - Add those two shapes as hand cases, with the model A pass rule applied to them: a 256-colour copy in window 1 of 4 rows x 8 words, and one of 3 rows x 10 words.
  - Prefer clocks to words: separate row loops per case.
  - Print "write to the first request" per class (brief 5.3).
- **Stops:**
  - the program over 1,024 words;
  - E2_core PnR-scaled over 1,400, or more than 100 over M3a's figure;
  - block RAM not exactly 2;
  - Fmax under 40;
  - any DSP.

  **Reported, not stops:** E2_core against 1,200 ("met" or "missed by N"), and the words against 768. Over 768, the whole engine projects past 1,024, and the later step plans a third block or software help. The format already reaches 2,048.
- **Then** the rest of M3 below: one Gowin build, the deletion of the old modules and of the `ENGINE2` ifdefs, the units renamed, the docs of section 11, and the end review.

### M3. The rest, then the final measurement
- **Program:** scroll, the 16-colour modes (half bytes, the pixel path), covered cells (fill runs, copy pieces, records under LOOK), lines and points with the cache, the cursor and answers.
- **Tests:** `fpga-engine2` runs today's full `unit` content, and all 18 plants pass. **No hardware is added in M3.** A need for any is a stuck page.
- **Then:** one Gowin build. Delete the four old modules and the `ENGINE2` ifdefs, and rename the units (section 7).
- **Reported line (F-86):** E2_core against 1,200, "met" or "missed by N", as at M2.
- **Stops:**
  - E2_core PnR-scaled over 1,400 (F-86: F-67's 1,500 less Gowin's noise; over 1,500 adds the owner's question 4b);
  - E2_core more than 100 over M2's (M3 is program words; Gowin's noise is about 100);
  - Fmax under 40;
  - block RAM not 1;
  - the program over 512 words.
- **Then** the docs of section 11 and the end Opus review.

## 9. What each Gowin figure means (V) and does not
- **E2_core** is the synthesis own cells of `scld2_mc` and everything under it, each module listed (V). Also given: the same sum scaled by PnR total / synthesis total (C), as for the present core.
  - It includes the program's block RAM and `scld2_pace`.
  - It excludes the front (reported apart, a partial row D) and the wrapper (its own cells read and subtracted).
- **It does not include** (each named in the note):
  - the record RAM (6 to 9 block RAM in the machine), its display port and its clear on a mode write;
  - the covered map's RAM and its recompute (part K);
  - the SDRAM controller, its arbiter, bursts and crossing into `clk_sd` (F12);
  - the register pair decode and the CPU wait;
  - commands 3, 6, 9, 10, 11 and the questions: program words later (I), plus any hardware a design question adds then.
- **Fmax and slack** are the core alone in a 32 % or so empty chip. Inside the machine they are U.
- **M0's figure** is packing with dead weight (section 8): a failure bounds the ceiling from above; a fit bounds nothing.
- **None of these** is the whole machine. The whole machine stays an estimate except where a row of the budget table is V.

## 10. Reading the result (the audit's thresholds, plus the recomputation)
**Thresholds on E2_core, PnR-scaled (F-67's rule kept):**
- Under about 1,500: stay on the Tang Nano 20K for SCLD 2 stage A.
- Over about 2,200: the larger board before Classic+\*'s stock-link stage.
- Between: the five items of `ENGINE_BRIEF.md` section 9.

Because M3 stops at 1,400 PnR-scaled (F-86; it was 1,200), a finished M3 reads "under 1,500" on the thresholds. **So the deciding figure is item (1),** computed in every case. A cell more or less in E2_core is a cell more or less in item (1); the whole machine, not the engine, is what sits at the ceiling (item (1) with M1's figure: `fpga/figures/engine2-core.md`; mostly I).

**Item (1): the whole-machine release middle, recomputed (C on V and I).** Start from the fit study's release middle, 13,319 (I, `fpga/SCLD2_FIT.md` 6.2). Then:
1. Take out row E's middle, 1,450 (I).
2. Add E2_core, PnR-scaled (V/C).
3. Add the rest of row E as program words, 0 to 430 (I). Give both ends.
4. Replace row D's middle, 250 (I), with the measured front, 683 PnR-scaled (V/C): +433.
5. Replace the study's F7 middle, 400 (I, from its 200 to 600), with F7's measured +881 (V): +481.

The result is about **12,783 + E2_core + (0 to 430)**. The developer build (serial report kept) is 1,300 more (I). Step 5 is high by an unknown share (U): part of F7's measured +881 is the report's growth (`ts_xfer_m`, `ts_report`, V, not separable), which a release build without the report does not carry.

**Compare both builds against (brief review B2):**
- (a) **M0** by its rule (section 8): if M0 (or M0b) failed at N, a build at or above N does not fit (C on V); if M0 fitted at N, say "N cells of dead-weight mix placed and routed; a connected machine may stop lower (U)", and draw no fit conclusion from it;
- (b) **14,400**, NextNano's level (C), always;
- (c) **13,000**, our packing estimate (I), always.

State where each build stands against each. Also state:
- **block RAM:** the whole lean machine's sum from `fpga/SCLD2_FIT.md` section 3 (38 to 45 of 46 with F-73, I) plus this ROM's block: 39 to 46 of 46 (I) (**F-87:** with the ROM's 2 blocks, 40 to 47 of 46, worst 50 (I): over by 1 at the top, against the stock display RAM's 8 blocks as a known reserve, not designed);
- slices per cell against the lean build's 0.68 (C);
- 28.224 MHz met with 0.3 ns spare;
- the front against row D.

**The board remains the owner's decision (money).** The builder writes the reading; it does not recommend a purchase beyond what the rule says.

## 11. Where the results go (F-66: numbers only in the budget table)
1. **`fpga/figures/budget-by-module.md`:**
   - Steps rows "M0 packing build", "Engine 2 skeleton (M1)", "Engine 2 fills and copies (M2)", "Engine 2 core (M3)": V figures and their commit.
   - A section "Engine 2 alone" with the per-module table, each module beside its section 3 estimate and limit, and the wrapper, the front and the subtraction shown, as the existing "Engine core alone" section does. That section stays, as history.
2. **`fpga/figures/engine2-core.md`** (the FPGA note):
   - what is in the FPGA, and the outside parts (none here; in the machine, the SDRAM, the record and covered RAMs);
   - block RAM (1 here; what the machine adds);
   - timing, and the throughput table (models A and C) against section 5.3's targets;
   - the late cases D1 to D8 with counts;
   - what was not designed or measured, and the U items;
   - three forms. Browser: built (`core/scld2.js`). Pi 400: the lab runs on one (card release 1); the engine there is not tried on a Pi 400. FPGA: measured alone, not on a board.
   - demo and speed test: the lab's `demos/video.bas` and `tests/scld2-*-speed.mjs` stand; this step's speed test is the throughput table.
3. **`docs/FPGA_OVERVIEW.md`:** one row. **`docs/HANDOFF_FPGA.md`:** one "Done" entry. Both say which side of the line and of each ceiling, with links and no copied numbers.
4. **`docs/OWNER_QUESTIONS.md`, Question 4:** one paragraph with M0's and M3's readings and the link.

## 12. Known differences from JS (counted and reported, not fixed here)
- **D1 to D4** as today (`ENGINE_BRIEF.md` 10): clipped line steps, covered words, overhead on tiny commands, lines on real memory.
- **D5:** replaced by the new throughput table.
- **D6:** `slot_v` registered, as today.
- **D7 (new): lines and points will be slower than the present core.** The estimate is about 19 to 24 clocks a drawn pixel against 6.5 to 13 (I), and 6 to 12 a skipped step against 1. Both are late against the paced 2 to 6 clocks, and the bench excuses late commands (holds, busy and the busy bit only; everything drawn is compared). **The worst case grows twelve times:** a ±30,000 line without stock's rule has about 60,000 skipped steps, about 720,000 clocks, **about 25 ms of busy** (C on I), more than a frame, where JS charges only the drawn points and the present core takes about 2 ms (D1). Programs that wait on `$52` see it. Question 4a decides whether the simulator follows; the FPGA note gives the count of such lines and their R. If the owner says no, incremental HA and cell stepping is the known remedy for drawn pixels (about 80 to 100 cells, I, not designed), and skipped steps need a clip of the line's step range (not designed).
- **D8 (new): the command overhead before the first request** (load, box, clip, up to about 64 clocks) is longer than today's 40. More small commands will be late (counted by reason, as today).
- **D9 (F-88): with LOOK on and no covered cell in the box,** the pre-scan (3 clocks a cell) may make a command just over P = 256 late: 3 of 868 applicable on extra seeds, 2 to 60 clocks (V by the builder; 0 on the unit's seeds). Reported, not failed.
- **D10 (F-88): the 16-colour pixel path with a covered cell in its rectangles** costs about 16 to 17 clocks a drawn pixel and 7 to 14 a skipped one (C), against a paced 6.05 and JS's 0 for a skipped pixel: up to about 2.8 times the simulator's busy time on such copies. Remedy (not built): cut the pixel path at cell edges, about 40 to 60 words (I). D7, D9 and D10 go to the owner's question 4a together.

## 13. Reviews, time, stops
- **Reviews** (a fresh Opus each; nobody reruns passed tests):
  - **Brief review** before the builder starts (done: `fpga/ENGINE2_BRIEF_REVIEW.md`, applied in this file; nothing left for the builder to fix).
  - **Mid, after M2:** the format against 4.1; the stall and OUTST rules against F-68 (no combinational `m_ack`→`m_req`, one read outstanding); the funnel start addresses for both directions; F(mask) against JS 152-153 and 266-279; the M2 subset filter and the default-output hash; each microcode plant really fails without its expectation; the assembler's golden vectors written from the table, not from the assembler.
    **Also (F-86):** each hardware fix made in M2 is a fix and not a feature; and the program words of **the whole engine**, not only M3: M3's routines plus commands 3, 6, 9, 10, 11 and the questions (LeapNext needs 10, 11 and the questions: `SCLD2_FIT.md` 1.1). If the whole engine projects over 512 words, the review decides **before M3 is written** whether the ROM becomes 1,024 words (2 block RAMs; a 10-bit target, so a format change), so the format changes once. That second block puts the lean machine's block-RAM sum at 40 to 47 of 46 at the top (I): the review states it beside the cells.
  - **Mid (done 2026-12-20: `fpga/ENGINE2_MID_REVIEW.md`, F-87).** Two blockers: one fixed, one decided as M3a. Two importants fixed, one turned into an M3 rule, one listed for the later commands' step.
  - **End, after M3:** the rest the same way, and also: M3a's format against F-87, and the 2 block RAMs in the ROM module; the Gowin reports (hierarchy kept, every module under `scld2_mc` in E2_core, 1 block RAM in the ROM module, no DSP, no bench logic in the measured modules, wrapper subtracted); item (1) against section 10; the docs carry no copied numbers; the old modules really deleted.
- **Time (I):** builder about 18 to 23 hours.

  | Part | Hours |
  |---|---|
  | M0 (the script, one build of the whole machine, maybe M0b; the locked run can wait behind F8's builds while the assembler is written) | 1.5 to 2 |
  | M1 (the ROM-alone synthesis check, assembler and its test 2, six modules 2.5, scripts 0.5, build 0.5) | 5 to 6 |
  | M2 (microcode 3, unit and plants 1.5, build) | 5 to 6 |
  | M3 (scroll, 16 colours, covered cells, pieces, pixel path, lines, points, plants, deletion, build, docs) | 6 to 9 |
  | M3a (F-87: ROM and sequencer, assembler and its test, one ROM-alone synthesis, one build) | 1.5 to 2.5 |

  Over 26 hours of work: stop at the next part boundary, everything pushed, and report.
- **Tonight (2026-12-20, brief review): M0 and M1 only.** They do not depend on the program-size question (section 5.1) and give the two figures that decide the most. M2 starts in the next session, after the coordinator has read M1's figure. A stop at M1 is a result, not a failure of the night.
  **F-86 (M1 read and decided):** M2 may start tonight if the runbook's time allows (5 to 6 hours, I); its Verilator work is not heavy, its one Gowin build runs under the heavy lock behind F8's. M2 ends at its build; the mid review and M3 are later.
- **Stops:**
  - the limits of section 8 at each boundary;
  - a test failing twice;
  - a JS behaviour this design cannot match (stuck page; never a change to `core/`);
  - setup slack under 0.3 ns at 28.224 MHz or any hold violation (the cell figures still stand, V);
  - a per-module report without the hierarchy;
  - any need for the board, `build.mjs` or `fpga/rtl/board/`.
- **Units:** `fpga-engine2` under 30 s warm per run (split by colours before shortening anything). Each unit exits 77 when Verilator is missing. Inputs: `fpga/rtl/scld2`, `fpga/sim/scld2`, `fpga/ucasm.mjs`, `tests/fpga-engine.mjs`, `fpga/tools.lock`, and the `core/` files the present units list.

## 14. Out of scope (in one place)
`core/`; the front's and pace's sources; the board; the machine top, `build.mjs`, `fpga/rtl/board/`, the boot files; SCLD 2 stages A to C; commands 3, 6, 9, 10, 11 and the questions; watch and stock link; display, sprites, palette; the SDRAM controller; the record and covered RAMs; a slimmer front; LeapNext and 2068-Leap; publishing.
