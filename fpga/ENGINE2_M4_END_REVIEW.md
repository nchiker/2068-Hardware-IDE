# Engine 2 M4 end review (M4-1 to M4-8)

Fresh Opus end reviewer (runbook section 5; not the builder, not the mid reviewer), 2026-12-21. Reviewed commits 4d1ee07 to
eb5d8c1 (and the STATUS line 7e9d980) against `fpga/ENGINE2_M4_BRIEF.md`, `fpga/ENGINE2_M4_BRIEF_REVIEW.md`,
`fpga/ENGINE2_M4_MID_REVIEW.md`, F-120 to F-137, `fpga/stuck/M4-3.md`, `M4-5.md`, `M4-6.md`, `fpga/figures/engine2-core.md`
("M4"), `fpga/figures/budget-by-module.md` and `core/scld2.js` (`cursorLetter` 889-901, `copyBox` 805-846, `grab` 586-593,
`question` 953-968, `command` 908-942, `drawLetter`/`letter` 664-702, the register reads and writes 1082-1198).
Marks: **V** read in the file, log or report named; **C** argued from the source; **I** opinion. No test and no Gowin build
was run by this review. The evidence is the builder's last logs (`out/tests/fpga-engine2.log`, `fpga-engine2-plant.log`,
2026-12-20 21:55, V) and the existing Gowin reports of the M4-6 stamps (`out/fpga/build/engine2_s1..s3/`, 21:46-21:47, V).
Nothing in RTL, tests or the program was changed by this review.

**Verdict: no blockers. M4 can close after the short end-of-step list at the bottom (one program word, one bench check
with one plant, docs). A Fable review is recommended (section "Fable review?").**

## What holds (V unless marked)
- **Reference.** `engine-ref.mjs` imports `core/scld2.js` unmodified; the bench compares picture, records, windows, memory,
  tally, P, holds and every read against it. No side under test is its own reference. `core/` is untouched in the step.
- **Command 11 (grab)**, `scld2_mc.uc` 1427-1523: x, y as s16; outside pixels 0 by `GWB GZ, 2, GZ`; 64 whole-word writes,
  little-endian lane 0 = leftmost (`scld2_mc_word.v` 74, 116: the fourth byte goes in as `{byte, GW[31:8]}`), shape base
  48 x 8K + p8 x 256 (half-byte address `12 << 16` + `p8 << 9`, within the 17-bit word address, C). **Tally 128 + the
  pixels inside**, which is what JS charges: `grab` calls `getPixel` with `quiet` false, so each inside pixel adds 1 on top
  of `countGfx(128)` (`scld2.js` 151, 277, 588; C). The brief's "tally 128" was short; the program and the ref test (line 79,
  128 to 384) are right.
- **Command 3**, `scld2_mc.uc` 1537-1599, against `cursorLetter`: WINLO for `n < 2`; `cols <= 0 || rows <= 0` refused through
  the box's clamped width and height (same formula as `windowBox` 649); the wrap `w4 = 0, w5++` before the full test; full only
  without bit 4; the scroll by `w5 - rows + 1` through command 2's `e1` (clamped there to the window's rows), then `w5 = rows - 1`;
  the letter with `w8 & 15` and `shade(w6/w7, w8 & 4)` through the shared `m4cc`; `w4++` with an 8-bit write-back. STAT is the
  first decision on every path, before any window write, scroll or drawing (F-131 (4)). The STOCK flag it sets is reloaded by
  command 2's entry (582) and command 7, so it cannot leak (F-135 (4) confirmed, C). The one gap is I1.
- **Command 6** (1601-1751) against `copyBox` with keying: always pixel by pixel (JS `whole` is false when keying), the two
  covered tests only for window 0 (JS `free` only when `clipped`), no records (JS 828 needs `keying < 0`), key =
  `p12 & colourMask` (`keyhit`, word 96), LINV cleared by an LDLC before the key's LDPAT (the F-133 (6) note acted on),
  source picture by p14 bit 7 and bit 0 as JS 876. Slots: RDS1 1, WRX 1 (256) or 2 (16), as `pixelOf`/`setPixel` charge. See I4
  for the port accesses behind those slots.
- **`$82`** (1753-1775): the 9 bytes of JS 955, `colours` as (16, 0) or (0, 1); no read, tally 0; `alen` 9 from the front.
- **The F-131 hold** (`scld2_front.v` 44, 49, 124-135, 158): `stpend` set by an accepted command-3 write (the set is the last
  assignment, so it wins over the write's own clear and over a `run_d & ~run` in the same clock, C); cleared by a STAT with
  K = 0, by the run's end, by any `$52` write; `full`/`refused` gated by `stpend`; `st_act` wired inside `scld2_e2_top` only, so
  F-124's port list is unchanged. D14: 44 held reads, worst 50 clocks against 64, in models A, B and C (log V).
- **F-134/F-135 hardware**: `c_hi[15] = win[2:1] == 0` (`scld2_mc.v` 32) is exactly `n < 2` for a 3-bit window. The 8-bit
  `snib` (`scld2_mc_data.v` 89) leaves 16 colours bit-identical (`v = {0, sn}`, `vh = v[3:0]`) and writes the whole byte in 256.
- **Front, answers, codes**: VALID `16'h7DFE` is the set with a program (3, 6, 11, 12-14 added; 9, 15 and `$83` refused, D13);
  the bench no longer overrides it (F-132 I1). `alen` and `aindex` as JS 938, 1096.
- **Mid review fixes** (F-132): I1, I2 (clean build awaited, plant lock), I3 (added line), I4 and I6 done; I5 as F-130 (KEEP
  is the data unit's `pbr`/`pfl_`, word unit has no KEEP flops, plant KEEP in the program and found). Nits N1, N3, N4, N5, N6
  were left at the builder's discretion and are still open (nits below).
- **Plants**: 32 plants plus `--lose-write` (the "33"), all found, each at its expected kind, command and item, and each
  sequence clean on the unchanged RTL (`tests/fpga-engine.mjs` 186-198; log V). New ones for the right reason: FULL `$52`
  read 192 against 128 (full kept across the next command); STOPST a `$52` hold the reference never has (`stpend` kept by a
  stop); KEY picture row 20 (4-bit key in 256 colours); GRABOUT and GRAB16 the shape bytes (memory outside the pictures);
  POINTQ as a tally of 1 against 0 (the fault reads a pixel; recorded in F-129 (4)); ROMPAGE a `$81` tally of 0 against 64 at
  the real A-to-B call. ROMPAGE still accepts any FAIL (N3).
- **Figures honesty**: every M4-6 median recomputes from its stamps (E2_core 1,542 / 1,600 / 1,587 -> 1,587; each stamp's sum
  of the eight rows matches; front 817 / 825 / 829 -> 825; engine with front 2,359 / 2,425 / 2,416 -> 2,416; pair 744 / 768 /
  766 -> 766; Fmax 44.266). The s3 worst path is in the existing report as written (`engine2_s3/impl/pnr/engine2.tr`: slack
  8.775 ns, arrival 31.950, required 40.725, from `u_rom/mem_b` to `u_alu/z_s0`, 21 levels). The throughput table matches the
  log except one cell (N2). V and E marks are used as the rules ask; F-137's range is marked E.
- **Files**: nothing under `core/`, `fpga/rtl/board`, `fpga/rtl/stock`, `fpga/boards`, `fpga/sim/{trace,machine,board}`, `site/`
  or `tests/run.mjs` was touched. The one breach of section 0 is process only (nit P1).

## Blockers
None.

## Important
**I1. Command 3 at cursor row 255 with a wrap does not match JS** (`scld2_mc.uc` 1545-1553, C, not run). JS keeps the window
record in a `Uint8Array` (`scld2.js` 624), so `w[5]++` at 255 gives 0, `0 >= rows` is false and the letter is drawn at row 0
with `w4 = 1`. The program loads `w5` into a 20-bit register, `ADD LY, IMM 1` gives 256, `CMP LY, LT` is not negative, so it goes
to the full path (status `$41`, nothing drawn) or, with bit 4, to the scroll path with `SLY = 0 - rows + 1` (zero or negative) and
then draws at `rows - 1`. Failure: a Classic+\* driver that writes `w5 = 255` through `$54`/`$55` (for example "before the first
line") and then prints at the end of a row reads `$41` and sees no letter, where the simulator prints at row 0. The generator
never makes it (`w5` is `rd(5)`, `engine-seq.mjs` 165). Fix (program only, one word of the 137 free): `AND LY, IMM 255` after
`ADD LY, IMM 1` at 1550; hand cases `w4 >= cols, w5 = 255` with and without bit 4. Logic is unchanged (block RAM contents only), so
no Gowin rerun; record the new `ucode.hex` hash as the reference for C0's identity build (F-136 (5) says "byte-identical").

**I2. The bench cannot see F-131's busy rule** (`fpga/sim/scld2/engine_bench.cpp` 201, 206, 215-218, C). A held `$52` read
(`stRead`) is an excuse, and an excused `$52` read may show busy where the reference does not (the busy bit is masked). F-131
(1) added `run_d` precisely so a refusal read is released only after the run ends and reads `$41`/`$01` with busy clear, as JS
does; the review's first design (clear on every STAT) would read `$C1`. Failure: a later change that releases `stpend` at any STAT
(or drops `run_d`) passes every unit, and at 4x/8x a program that reads `$52` once after a refused command 3 sees busy set. The
log shows no "busy bit (status wait)" count, so the present RTL already reads busy as JS (V); only the check is missing. Fix
(bench only): on `stRead` with no `lateX` and no `driftX`, compare bit 7 exactly; add plant `STATREL` (front: `stpend` cleared by
every `st_act`), expected as a `$52` read of 193 against 65 in the full hand case.

**I3. `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md` do not carry M4's results** (V: OVERVIEW 75 and HANDOFF 14 still
describe the O1 limits; no 2,416, 1,587, F-136 or F-137). The runbook's top rule makes the measuring or deciding agent update
both (the brief hands them to the orchestrator from the report). Failure: the connected stage's designer and the owner read the
estimate before M4 (1,450-1,720, "between the lines") and not the measured baseline and the 14,340-15,090 range. Fix: the
orchestrator writes both at close: M4's figures (F-136 (4)), F-137's range and grade, s3's path as the first timing candidate,
M4-7 moved to C0.

**I4. A 256-colour keyed copy reads before every pixel write, and F-135 says the port count equals JS's charge; it does not**
(`scld2_mc_data.v` 76: `rf_needed` is 1 for every WRX; C). WRX's byte enable already covers one whole byte in 256 colours (`pmx`,
34), so its read-first is not needed there; it was harmless before M4-6 because WRX ran only in 16 colours. Per keyed pixel the
engine now makes four port accesses (RDS1, the barrier RD, WRX's read, WRX's write) against JS's charge of 2 slots in 256
colours (3 in 16). Memory and tallies still match (bench V). Failure: in the connected machine the engine's real SDRAM use in a
256-colour keyed copy is about twice what the pace assumes, so the CPU and display see more contention than the simulator
models, and the decision text a later designer reads is wrong. Fix now (docs only): a numbered difference D15 in
`engine2-core.md` (port accesses per pixel; the same class as the pixel copy's barrier RD, which predates M4), and the candidate
`rf_needed = (act == 8) & ~c256` (0-1 LUT) listed for the connected stage or the Fable review; not an RTL change in M4 (no
measurement after M4-6).

## Nits
- **N1.** `scld2_mc_word.v` 6-8: the header still says LDLC latches "KEEPB bit 12, KEEPF bit 13" and ANSB sources "6 and 7 zero";
  line 11 corrects both. Fix the header with I1's run (an RTL comment re-triggers the same units).
- **N2.** `engine2-core.md` 116: "letter, 16 colours ... 126-142". The log's plain 16-colour letters are R 128 (mode 3) and 136
  (mode 5); 142 is mode 1 with OVER and 126 is in no log read here. Quote the logged figures.
- **N3.** The ALU limit of F-123 ("ALU <= 200") is not reported at M4-6. From the existing reports (V): E2_core 149 ALU in
  synthesis (`u_core` T_Alu, s1-s3), 196 ALU for the whole `w_engine` after place and route (front 10 included). Under 200;
  add the line.
- **N4.** F-137 (1) takes 2,493 (whole `w_engine` place and route) as "the engine's own" upper reading; it includes the
  wrapper (37-41 LUT, 161 registers, V). Conservative by about 40; say so.
- **N5.** "33 planted faults" (`engine2-core.md` 125) is 32 plants and `--lose-write`; say so.
- **N6.** Carried from the mid review, still open: N1 the `.replace` idiom (`tests/fpga-engine.mjs` 241); N3 ROMPAGE accepts any
  FAIL (203; pin kind `tally`, the real command); N4 dead check (`fpga/ucasm.mjs` 100); N5 no stored hash of the default
  `generate(1..3)`; N6 `$80` takes PIXEL and NEQ from two reads.
- **N7.** Condition 30 ROWDONE and its `rtog` flop are built and never used (F-129 (3); `scld2_mc_word.v` 98, 113-115): a few
  cells of dead logic. A candidate for any saving list.
- **N8.** `engine2-core.md` 130: "even the 16-colour letter ... finishes about two accesses later at 1x" is hard to read. The
  point (C, mid review) is that at 1x the CPU's next letter takes far longer to write its parameters than R; only at 4x/8x does R
  show.
- **P1 (process).** The builder's part commits 4d1ee07, 371f674 and 3a3a3eb each added a line to `docs/STATUS.md`, which brief 0
  and runbook 7 reserve for the orchestrator. The lines are correct and nothing conflicted; no revert. Also, M4 ran in the main
  checkout and F10 in the worktree (the reverse of brief 0); the isolation the rule wants held.

## Fable review?
**Recommendation: yes, one Fable review, docs only, started now and finished before the connected stage's fit build.**

**The case.**
1. *The board decision sits on the edge, and the remaining room is mostly unexamined.* F-137 puts the connected stage at
   14,340-15,090 cells, 84-98% of slices (E). B is expected and C is a real risk past about 95%. The room-makers listed so far
   (F-137 (5)) are under 1% of slices. That list misses the largest single item in the engine: **the front's parameter and
   window arrays are 48 RAM16, 288 of the front's 825 cells** (`u_front` Ssram 48 in all three M4-6 reports, V). They are
   duplicated because each array has two asynchronous read ports (CPU and engine). One block RAM (39 -> 40 of 46, at the line)
   or one read port could save about 150-290 cells (I), 1-2% of slices at 0.61-0.67 slices a cell. That alone moves the top of
   the range by about the margin between B and C. It is a design change (synchronous reads move `BYTE[Pn]`/`BYTE[Wn]` by a clock
   in the microcode), not a builder's tidy.
2. *The same reads are on the timing path.* s3's 21-level path runs through the front's window-byte read into the ALU's adder
   (`engine2.tr`, V). A registered window and parameter read would fix the slow stamp and enable the block RAM at the same time.
   Context (V, `budget-by-module.md`): the machine's own `clk_mach` Fmax is already 37.06-37.14 MHz (F7, the default rebuild),
   so the engine's 37.5 MHz stamp is no worse than the machine. The risk is that both get worse at 90%+ slices.
3. *The designers' cost estimates are low.* F-136 (4) records three misses in a row, each 2-4 times low. The connected stage's
   rest (375-760, the widest range of the estimate) was priced by the same method.
4. *Track record and timing.* The last Fable review (`fpga/NEXTNANO_METHODS.md`) led to Engine 2: 4,348 -> 1,587 cells. Changes
   are cheapest now: the engine is closed and frozen at its ports, the connected stage has not wired it in, and the fit build waits
   for F10 anyway, so a docs-only review in parallel costs no schedule.

**What Fable examines.**
- (a) The engine and front's cell sinks, ranked with prices by F-136's rule: the 48 RAM16 (block RAM or one read port), the
  front's 16:1 answer read and the 40-bit `ans`/`ans_bd` choice, the ALU (474 cells median; its operand and FUNC choices), the
  word unit (523 joined; F-128 (6)'s shared compares and lanes), ROWDONE (N7), WRX's 256-colour read (I4). It may use
  synthesis-only knock-out runs of the engine alone (11-45 s each, under the heavy lock) to measure, not guess.
- (b) The s3 path: which single change (registered `BYTE[Wn]`/`BYTE[Pn]`, the ROM select, the flag from the carry a clock later),
  what it costs in microcode clocks, and whether it should be made before the connected build rather than as runbook 5's one
  change after a failure.
- (c) The connected stage's own design (`fpga/SCLD2_CONNECT_BRIEF.md`): the record RAM, covered map, display path, palette and
  the SDRAM port share, priced, and which of them could share block RAM or logic with the engine.

**What it could change.** It writes priced recommendations. The connected stage's Opus designer accepts or refuses each as a
numbered decision in F-140 to F-159. Accepted engine changes are built by a Sonnet builder in the connected stage's C0. F-136
(5)'s identity build then becomes a measured build with its own limit. `core/`, the frozen port list (unless the designer
reopens it as a stop) and the FPGA-feasibility rule stay as they are. Buying a board stays the owner's call.

**Value against cost (I).** Cost: one Fable session of reading and writing, plus a few engine-alone synthesis runs. No RTL is
changed by the review, and the connected stage's schedule does not move. Value: if it finds 1-2% of slices (the RAM16 item alone
plausibly does), the top of the range comes under about 95% and C becomes much less likely. Then the "whole machine with F11 and
sprites" question (F-137 (4), 15,540-16,890 cells) gets real numbers instead of "under 1%". If it finds nothing worth taking, the
owner gets the board question early with stronger evidence. Either outcome beats learning it from a failed fit build. It is also
what the owner asked for: "Use Fable when you get to connected stage, lets not wait until it won't fit."

## Can M4 close?
Yes, after this end-of-step list (builder, one commit, the impacted units once: `fpga-engine2`, `fpga-engine2-plant` and whatever
`run.mjs --all` picks; no Gowin run):
1. I1: `AND LY, IMM 255` after `ADD LY, IMM 1` in command 3, plus the two hand cases (`w5 = 255`, `w4 >= cols`, with and without
   bit 4). Print and record the new `ucode.hex` hash as C0's identity reference.
2. I2: the bench compares the busy bit exactly on D14 reads that are not late and have no drift; add plant `STATREL`. It must be
   found, and its sequence must pass clean.
3. N1: the word unit's header (same run).
4. Docs (`engine2-core.md`, added lines in `budget-by-module.md`): D15 and the WRX candidate (I4); N2, N3, N4, N5, N8.
5. Orchestrator: I3 (OVERVIEW and HANDOFF), the STATUS close line. Then M4 is closed and the Fable review can start.

If the orchestrator prefers to close at once, items 1-3 can move to C0 unchanged. They are small, but I1 is a real JS mismatch,
and they should not be dropped.
