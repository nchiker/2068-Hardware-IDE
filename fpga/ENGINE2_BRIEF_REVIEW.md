# Engine 2 brief review (fresh Opus, 2026-12-20)

Reviewed: `fpga/ENGINE2_BRIEF.md` and `fpga/DECISIONS.md` F-79 and F-80 as of commit c46205d. Read against `core/scld2.js` (window box 642-659, points and lines 708-763, fill 767-799, copy 805-879, scroll 881-885, command 908-942, tally 142-155 and 266-279), `docs/SCLD2_REGISTERS.md`, the bench (`fpga/sim/scld2/engine-seq.mjs` including `planted()`, `engine_top.v`, `fpga/figures/src/w_engine.v`, `tests/fpga-engine.mjs`), the present RTL (`scld2_front.v`, `scld2_pace.v` kept; `scld2_engine.v`, `scld2_rect.v` for behaviour), `fpga/figures/budget-by-module.md`, `fpga/NEXTNANO_METHODS.md`, the three earlier engine reviews, `fpga/SCLD2_FIT.md` sections 3 and 6.2, F-66, F-70 to F-73, and the F7 build folder `out/fpga/build/ts/` that M0 copies. `fpga/F8_BRIEF.md`, F9 and F-74 to F-78, F-81 to F-85 (landed during this review, 67d1398) were read for conflicts only and not touched.

Marks: **V** measured, **C** arithmetic on V or on documented facts, **I** estimate (mine unless said), **U** unknown. Nothing here was built or run: no HDL, no Gowin, no Verilator.

**Every finding below was fixed in the brief and in F-79/F-80 by this reviewer** unless it says "owner" or "coordinator". None needs the owner before the builder starts. **With these fixes the brief is ready for M0 and M1 tonight** (section "Tonight" at the end).

## What holds (checked, no change)
- **The tally rules in hardware form.** F(mask) = 2·popcount(half) + (16-bit halves with a full lane) equals JS for 16-colour fills with odd ends (checked by hand on the five end cases: odd start alone, even end alone, one pixel odd, one pixel even, a half lane and a full lane in one half) and equals Wd in 256 colours; one-pixel PMX gives c256 ? 1 : 2; the copy's source lump Wd(S, E) = ((E_HA − 2) >> 2) − (S_HA >> 2) + 1 with E_HA exclusive is JS's `countRead` in half-byte units; destination writes with masks from HA give Wd(D, D + E − S) because line bases (LB2) and PIC1 are multiples of 8 half-byte units, so FM, LM, R and the word count are the same on every row of a command (C).
- **The funnel start addresses, both directions.** Ascending: SA = S − (D & 6) makes the source byte for destination lane 0 of the first word land at funnel byte R = SA[2:1] = (S − D)/2 mod 4; each read is a word strictly above the last written. Descending: SA = S′ − (D′ & 6) + 8, steps −8: the source word read at step i is ws − 1 − i ≤ m1 − i, never one already written (C, worked here; the brief's claims are right).
- **Pacing.** `slot_r` loaded at the completing edge and DONE at least one µI later reports every slot while `run` is high; the debt is linear, so lumps (SLOT) keep busy = max(P, R). `start` at c0 loads the debt with v = 0 (the idle µI has no act). ENTRY at c0 + 2 gives `ans_clr` within F-71's 3 clocks.
- **The PXU** against JS `drawPoint` (KEEP from the record, shade, OVER compare with the record's paper, NEWREC); records and covered-map adjacency; cell clips as pixel clips >> 3 for fills and copies (all coordinates multiples of 8 when records are touched; empty pixel range gives an empty cell range); the copy direction rule DESC = ty > y or (ty = y and tx > x) (for ty ≠ y the order of pieces cannot matter: different lines).
- **D7/D8 and the bench.** Slower lines, points and set-up do not break the replay rule, the late semantics or the row-by-row compare: lines and points were already late (excused for holds, busy and the busy bit only); pictures, records, window bytes, answers, status and the tally are compared for every command, late or not; CHECK is taken when `run` falls, so the compare point is unchanged. The pass rule stays reachable (section 5.3 now shows the tightest case).
- **The microassembler test** (golden encodings written by hand from 4.1, refusals, determinism, plant isolation, `--random` coverage) is the right shape, and a random ROM is the right way to stop Gowin pruning decode paths at M1.
- **Block RAM tonight.** The engine's ROM block is in the engine-alone build only, so it does not touch tonight's machine ceiling of 30 (F-73: F7 29, F8 at most 1). Consistent. The machine-level sum is a different matter (I4).
- **The 18 plants** keep their names, sequences and expected findings; the M2/M3 split matches the hand cases' modes and commands (every M2 plant's sequence is mode 2 or mode 0 and commands 4 and 5).

## Blockers (a correct build would stop or fail, or a reading could be wrong)

**B1. M1's stop line is stricter than the pass line it protects, and the parts list underprices one module.** M2 and M3 add no hardware (the brief's own rule), so E2_core at M2 is the M1 skeleton plus `scld2_pace` (107, V) give or take Gowin's noise (about 100). The pass line is E2_core ≤ 1,200, so any skeleton up to about 1,000 passes M2; the M1 stop at 800 would end the step on a core that passes. And 800 is likely to be crossed: the `alu` estimate (180 to 250) prices the register file (60), the adder (20) and the flags, and leaves 100 to 170 for the B-operand path. Counted per part (I, Gowin's MUX2 primitives not counted as LUT, as in the budget's cell): result mux of add/AND/OR/MOV about 40; the 8-way B multiplexer about 60 (the shifted RF forms and the narrow BYTE and CONST inputs); the FUNC unit about 90 (ROWHA a 3-way shift on 19 bits, CROW, SHADE, EDGE, and its own 6-way multiplexer); CONST about 20; BYTE about 10; flags and write enables about 15: **`alu` about 280 to 360**. The data unit's 300 to 380 has its top at its own limit (380) with no margin; my count is 330 to 400 (two 32-bit load multiplexers 64, the byte funnel about 64, the write-data merge about 64, the PXU about 70, masks and F about 30, REC/r_d about 36, the rest about 30). The act and seq decode (about 30) is in no row. **Reviewer's skeleton: about 760 to 990 (I)**, against the designer's 620 to 845. Both are estimates; that is what M1 is for. But a stop at 800 would most likely stop a core the pass line accepts, and the `alu` limit of 280 would most likely stop it even with the total under. Per-module rows are also soft by up to hundreds (Gowin attributes across module borders: `ENGINE_END_REVIEW.md` I2).
**Fixed:** section 3 shows both estimates per module; module limits are set at about 15% over the reviewer's top (mc 60, seq 130, rom 10, alu 420, mem 110, data 460) so they catch gross misses, not attribution noise; **the skeleton total limit is 1,000** = the pass line 1,200 − pace 107 − about 100 of Gowin noise, stated as derived from the pass line; a skeleton above the designer's 845 is recorded in the budget table as an estimate miss (F-79's purpose) even when under 1,000. M2's pass line and every reading threshold are unchanged. F-80 updated. **Coordinator:** tell the owner the M1 line moved from 800 to 1,000 and why; the deciding line (1,200, then 1,500 and 2,200 on the thresholds) did not move.

**B2. M0's meaning is stated backwards, and the reading would turn it into a fit claim.** Section 8 says "fits at N: our ceiling is then at least N (V)", and section 10 compares the machine against "M0's ceiling" as a lower bound. But the 5,200 added cells are an island with one input and one output: the placer can park them anywhere, which is easier than logic wired into the machine. A connected machine of N cells may fail where the island fitted (U). So a fit at N is **not** a lower bound on our ceiling for connected logic; read as one, a release machine of about 14,000 would "pass M0's ceiling of about 14,800" on a figure that bounds nothing, the overclaim F-66 forbids. **The informative direction is the failure:** if M0 fails at N, connected logic of that size would fail too (I: it is no easier), so the ceiling is below N. A second gap: the dead weight is the old engine (27 logic levels, 44 MHz alone). In a 97%-full chip its own paths may fail 28.224 MHz while everything else meets it, which says nothing about capacity.
**Fixed:** sections 8, 9, 10 and F-80: M0 "fits at N" = N cells of this mix placed and routed at our clocks (V), connected logic may stop lower (U), never quoted as a bound; "fails at N" = the ceiling for connected logic is below N (C on V, I that connected logic is no easier); violations are split into those wholly inside `u_m0` and the rest, and a build whose only violations are inside `u_m0` counts as "placed and routed, timing U" (no M0b on that account). The reading compares every build against 13,000 (I) and 14,400 (C) always, and against M0 by the rule above. A connected alternative is not available without F8's bus decode and F12's memory port (integration work), so M0 stays as briefed with the corrected meaning; the budget row is named "M0 packing build", not "ceiling".

**B3. Two planted faults would be found at the wrong item on a correct core.** (a) **RECORD** (box 0,0,16,16 in mode 2, window ink 2, BRIGHT, command 4 with p15 = 0, expected item: record): the natural program shades the ink once and uses it for both FCOL (command 4 fills in ink) and FREC. A plant that replaces that one SHADE with MOV changes the picture too, the bench reports the picture first, and the plant check fails although the core is right. (b) **SET** (`$4A` performed 12 clocks after the command write; p15 bit 0 differs between the sets): the front's plant is only visible if the program reads p15 after the `$4A` write lands (from c0 + 13). A program that reads p15 early, for example at dispatch, makes PLANT_SET "not found".
**Fixed:** section 7: the program computes the record's shaded ink in its own word (the one RECORD replaces; one word); command 4's p15 is read no earlier than c0 + 14 (after the box, which takes longer than that anyway). The CLIP, COVER, DIR, MERGE and the other microcode plants were checked against their hand sequences: each changes the expected item first.

## Important (a wrong or misleading result is likely without it)

**I1. The register budget for the covered-cell copy pieces: proved here by construction, with two rules the brief did not state.** (a) **A branch µI cannot carry a K operand** (4.1's first refusal), so every inner-loop step in a µI with BF or BT comes from a register: the brief's `WRF ; BF LAST, self` must be `WRF DA ; ADD DA, STEP8 ; BF LAST, w` (STEP8 is in its list), and `RWRF ; ADD RA, ONE ; BF LAST` needs a register holding 1 (not in its list; a dead fill register serves). (b) The brief's copy line "plus 5 for pieces (A, PS, XS, XD, T)" totals 16 and leaves out the cell-row bases, the scan end and a second temporary. **A working allocation (16 registers, I, not assembled):** XS = left + x, XD = left + tx, KS and KE (scan start and end), SRH and DRH (row half-byte bases at box column 0, stepping by LBS), SY and DY (picture rows for CROW, stepping ±1), ROWS, A (scan column), PS (pending piece start; HAVE is an FL bit), LBS (±LB2), and four temporaries T, U, SA, DA. The cell probes are recomputed each time (`MOV U, FUNC CROW(SY) ; MOV SA, XS ; ADD SA, A ; ADD U, SA>>3 ; COVQ U`), so no cell-base register is held; the piece emission uses only T, U, SA, DA, and the funnel loop is written in three µIs so that it needs no STEP register at the same speed: `L: RDS SA ; ADD SA, IMM ±8` / `ADD DA, IMM ±8` / `WRC DA ; BF LAST, L` (the middle word runs in the clock the write would stall on OUTST anyway; DA starts one step back). KS is recomputable from the parameters (6 to 8 µIs) if one more register is ever needed. **Fixed:** section 5.2 states rule (a), the allocation, the three-µI loop, and that FUNC 6 is **EDGED** = ((v − 1) & 7) + 1, the distance to the previous cell edge, for the descending scan (about 3 LUT; the builder no longer has to invent it).

**I2. Program size: the reviewer's count is 450 to 520 words (I), not about 360.** Hand sketches (appendix A): fill with records and LOOK about 85; copy about 250 (set-up about 50, whole-path rows 11, records about 25, pixel path about 25, covered-cell pieces about 110 to 140: two scans of about 32 and a shared emission of about 40); lines 60 (flat and steep loops) and points 45; box and colours 30; dispatch 18; scroll and end 30. The 512-word limit is therefore a real risk at M3, not a remote one. **Fixed:** section 5.1 gives the count and the word-saving forms the sketches use (row bases at box column 0, so a run's start is `MOV SA, SRH ; ADD SA, LO<<c256`; one emission routine for both directions with the LO/HI swap around its CALL; `SUB T, FUNC SHR2(SA)` and `ADD d, RF>>3` as B operands; probes as a CALL); the assembler prints words used, the M2 program is measured, and the **mid review projects M3's words before M3 starts**. Over 512 stays a stuck page; the two known ways out are named there (a 1,024-word ROM in 2 block RAMs, which needs a 10-bit target and so a format change, or a small hardware piece scanner): a design question, not the builder's. M1's measurement stands either way (the ROM is block RAM; one more address bit is a few cells).

**I3. The ROM's shape must be confirmed before anything else is built.** 512 x 36 is exactly 18 Kbit, one GW2A BSRAM only in its 36-bit (x9) form. Gowin has rounded an inferred array up before (`ts_rom24k.v`: one 24K array became 16 blocks, V). If it infers 2 blocks or LUTs, M1 stops on "block RAM not exactly 1" after hours of work. **Fixed:** M1 starts with a synthesis-only Gowin run of `scld2_mc_rom` alone (minutes, heavy lock); not 1 block: a stuck page at once. Also: the µI register is the BSRAM's own output register; if Gowin pulls it into fabric (+36 flops in the ROM module), that is reported, not counted as a mismatch in the ±15% flop check.

**I4. "Block RAM, of which the machine has spare" is not true at the top of the range.** `SCLD2_FIT.md` section 3 (with F-73) puts the whole lean machine at 38 to 45 of 46 blocks (I); the engine's ROM makes it 39 to 46. **Fixed:** F-80's reason and section 10 (the reading adds the block-RAM line: the machine sum with +1, against 46). Not a stop tonight.

**I5. Four hardware and assembler rules were missing (each would give a wrong result on some program the assembler accepts).**
- A µI that tests COV must not carry a memory act: if it stalls, `c_q` no longer belongs to the COVQ.
- DONE must not share a µI with a memory act or SLOT (their slots would be reported after `run` falls, against F-70); the brief only says "at least one µI after".
- DONE stalls while OUTST is set, so no read is outstanding when `run` falls (else its `m_rvalid` lands in the next command's SW registers or after the CHECK).
- `run` rises at `start` (clock c0), as today (the brief did not say when); DIRTY is cleared at `go` with CV.
**Fixed:** 4.2, 4.4, 4.5, 4.6 and the refusal list of section 6.

**I6. The pass rule's tightest case is a small copy, and it bounds the copy's set-up.** The pass rule takes commands with P ≥ 256 and at least 8 destination words a row: a 256-colour copy of 4 rows of 8 words has P about 259 (C). R ≈ set-up + 4 × (24 + about 10) + end about 15. With set-up at the target's 64 clocks R ≈ 215; my sketch's copy set-up is about 50 to 80 µIs (window box, four clips, empty test, DESC, picture, bases, the emission arithmetic), giving R ≈ 200 to 230: it passes, with 30 to 60 clocks to spare (C on I). Fills have more room (R about 0.8 P at worst). **Fixed:** section 5.3 names this case and says the copy's path to its first request must stay within the 64-clock target (put records and anything else not needed for row 0 after the rows).

**I7. D7 grows a known difference by twelve times, and the owner should hear it with Question 4a.** A ±30,000 line without stock's rule has about 60,000 skipped steps. At the target of 12 clocks a skipped step that is about 720,000 clocks, **about 25 ms of busy** (C), over a frame, where JS charges only the drawn points and the present core takes about 2 ms (D1). Programs that wait on `$52` see it. **Fixed:** section 12 D7. **Coordinator:** add it to Question 4a's paragraph when M3 reports.

## Minor
- **M1.** M0 copies `out/fpga/build/ts/`, whose stamp today is `107b8b5F` (the trailing F means a dirty tree: part 5's build was made from uncommitted changes on top of F7 part 4, V). F8's builder will rebuild that folder (`F8_BRIEF.md` part 4). Fixed: the copy runs inside the locked command; the stamp is recorded as found, dirty flag included; if it is an F8 build the M0 row says so.
- **M2.** Item (1) step 5 replaces F7's middle with its measured +881, but part of that is the report's growth (`ts_xfer_m`, `ts_report`, V, not separable), which a release build without the report does not carry: item (1) is high by that share (U). Fixed: one sentence in section 10.
- **M3.** CONST 6 and 7 (VL8, VT8) are not gated by the mode; window 0 in modes 3 to 6 has left = top = 0 whatever `$58`/`$59` hold. Fixed: 4.3 says the program uses them only under SMALL.
- **M4.** M1's lint "no warning of unused nets": a K bit or a field unused by some decode can warn legitimately. Fixed: a named `lint_off` with its reason is allowed, each listed in the note.
- **M5.** Time: M3 holds the covered-cell pieces (the largest routine), the pixel path, lines, points and the 16-colour cases: 6 to 9 hours, not 5 to 7. Fixed: total 18 to 23 h (I), stop at 26 h at a part boundary.
- **M6.** Planted microcode runs could share one Verilator build with the hex path as a plusarg, but the `$readmemh` sits in a measured module, so a plusarg there would be bench logic in the RTL (F-67). Kept as briefed (one build each); noted so nobody "optimises" it into the RTL.
- **M7.** Model B and a non-memory µI: a read completes at `m_ack`, and non-memory µIs run while it is outstanding. That is right (only memory acts and now DONE wait on OUTST); noted in 4.5 so the builder does not add a stall that slows the copy loop.

## Changed by this review
`fpga/ENGINE2_BRIEF.md` (header; sections 3, 4.2 to 4.6, 5.1 to 5.3, 6, 7, 8 M0 and M1, 9, 10, 12, 13), `fpga/DECISIONS.md` F-79 (module limits carry attribution margin; the skeleton limit derives from the pass line when the later parts add no hardware) and F-80 (M0's meaning, M1 at 1,000, block RAM), `docs/HANDOFF_FPGA.md` (the Engine 2 entry: reviewed, tonight's parts), this file. No HDL, no bench, no test, no budget figure changed, so no unit was run.

## Tonight
**Run M0 and M1 only.** M0 (about 2 h, mostly the locked Gowin run, which can wait behind F8's builds while the builder writes `ucasm.mjs`) and M1 (5 to 6 h) are independent of the program-size question (I2) and give the two figures that decide the most: our packing at about 14,800 cells and the skeleton against 1,000. M2 needs 5 to 6 h more and ends in the mid review; start it in the next session, after the coordinator has read M1's figure. If M1 stops, the stuck page and the per-module table are the night's result, and that is a useful one.

## Appendix A. Sample microprograms (sketches, I; not assembled; for the word and register counts above)
Notation as 4.1: `op d, B ; act ; seq`. `X<<c` is bm 4, `X>>3` bm 5, `F.NAME(X)` bm 7.

**Fill rows (commands 1, 4, scroll's bottom; both colour depths; no LOOK).** On entry X, Y, W, H are the box-relative parameters; LEFT, TOP, BW, BH, PB (picture base) from the box routine.
```
fill:  ADD W, X            ; x + w
       CMP W, BW
       MOVC.GT W, BW       ; FX1
       CMP X, IMM 0
       MOVC.N X, IMM 0     ; FX0
       ADD H, Y
       CMP H, BH
       MOVC.GT H, BH       ; FY1
       CMP Y, IMM 0
       MOVC.N Y, IMM 0     ; FY0
       CMP W, X
       BT LE, frec         ; empty in x
       CMP H, Y
       BT LE, frec
       MOV ROWS, H
       SUB ROWS, Y
       ADD Y, TOP
       MOV RH, F.ROWHA(Y)
       ADD RH, PB
       ADD X, LEFT
       MOV X, X<<c ; LDFM          ; first unit
       ADD W, LEFT
       MOV W, W<<c
       SUB W, IMM 1 ; LDLM         ; last unit (odd)
       MOV CV, W>>3
       SUB CV, X>>3
       ADD CV, IMM 1               ; words a row
       MOV STEP8, IMM 8
       BT LOOK, fill_look
row:   MOV DA, RH
       ADD DA, X
       MOV T, CV ; LDCNT
w:     WRF DA ; ADD DA, STEP8 ; BF LAST, w     ; 1 clock a word (2 more for a half-lane end)
       ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BF Z, row                               ; 6 clocks a row
frec:  ...                                     ; records, about 14; LOOK runs and records about 28 more
```
About 85 words in all. The same words serve 16 and 256 colours (the half-byte address and F(mask) carry the difference).

**Copy, whole path, no covered cell (one row loop for both directions; LBS = ±LB2, STEP = ±8, set once).**
```
crow:  MOV SA, S0
       MOV DA, D0
       MOV T, WORDS ; LDCNT
       MOV T, LUMP ; SLOT          ; the row's source tally
       RDS SA ; ADD SA, STEP       ; prefetch
c:     RDS SA ; ADD SA, STEP
       WRC DA ; ADD DA, STEP ; BF LAST, c       ; 3 clocks a word, model A
       ADD S0, LBS
       ADD D0, LBS
       SUB ROWS, IMM 1
       BF Z, crow                               ; about 10 clocks a row
```

**Copy with covered cells: one emission for the piece [LO, HI) of the current row** (ascending LO = PS, HI = A; descending the caller swaps PS and A around the CALL; SRH and DRH are the row bases at box column 0). Uses only T, U, SA, DA.
```
emit:  MOV DA, DRH
       ADD DA, LO<<c ; LDFM        ; D
       MOV U, DRH
       ADD U, HI<<c
       SUB U, IMM 1 ; LDLM         ; E_D
       MOV T, U>>3
       SUB T, DA>>3
       ADD T, IMM 1 ; LDCNT        ; words
       BF DESC, e1
       MOV DA, U
       ADD DA, IMM 7               ; descending: D' + 8 (DA & 6 = D' & 6)
e1:    MOV SA, SRH
       ADD SA, LO<<c               ; S
       MOV U, SRH
       ADD U, HI<<c
       SUB U, IMM 2                ; E_S - 2
       MOV T, F.SHR2(U)
       SUB T, F.SHR2(SA)
       ADD T, IMM 1 ; SLOT         ; Wd(S, E_S)
       MOV T, DA
       AND T, IMM 6
       BT DESC, e2
       SUB SA, T ; LDR             ; ascending: S - (D & 6)
       SUB DA, IMM 8
       RDS SA ; ADD SA, IMM 8
a:     RDS SA ; ADD SA, IMM 8
       ADD DA, IMM 8
       WRC DA ; BF LAST, a
       RET
e2:    MOV SA, U
       SUB SA, T
       ADD SA, IMM 8 ; LDR         ; descending: S' - (D' & 6) + 8
       RDS SA ; ADD SA, IMM -8
d:     RDS SA ; ADD SA, IMM -8
       ADD DA, IMM -8
       WRC DA ; BF LAST, d
       RET
```
About 37 words; each scan (step to the next source or destination edge with EDGE or EDGED, the room to KE, two probes, the HAVE bookkeeping) about 32 words a direction; the row loop and swaps about 20.

**Line, flat loop, per step (256 colours, no OVER, cache hit, no LOOK).**
```
l:     ADD SUM, SHORT
       CMP SUM, LONG
       BT N, nw ; ADD X, SX        ; the long axis always steps
       SUB SUM, LONG
       ADD Y, SY
nw:    CMP X, IMM 0  / BT N, xout  / CMP X, BW  / BF N, xout
       CMP Y, IMM 0  / BT N, yout  / CMP Y, AH  / BF N, yout
       MOV HA, F.ROWHA(Y) / ADD HA, HBASE / ADD HA, X<<c
       MOV CELL, F.CROW(Y) / ADD CELL, CBASE / ADD CELL, X>>3
       BT LOOK, lk
       CMP CELL, CCELL / BF Z, miss / BF CV, miss
       WRP HA ; BF LAST, l
```
About 22 clocks a drawn pixel and 6 to 12 a skipped step: D7's figures hold. The x stop's "previous point" is X − SX (and Y − SY after a wrap): an FL bit records the wrap. 15 registers.
