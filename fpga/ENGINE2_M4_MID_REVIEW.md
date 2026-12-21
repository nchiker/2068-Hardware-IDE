# Engine 2 M4 mid review (after M4-4)

Fresh Opus reviewer (runbook section 5; not the builder), 2026-12-21. Reviewed commits 4d1ee07 (M4-1), 371f674 (M4-2),
3a3a3eb (M4-3), f95adf0 (M4-4) against `fpga/ENGINE2_M4_BRIEF.md`, `fpga/ENGINE2_M4_BRIEF_REVIEW.md`, F-120 to F-129,
`fpga/stuck/M4-3.md` and `core/scld2.js` (`drawLetter`/`letter` 664-702, `question` 953-968, `command` 908-942,
`cursorLetter` 889-901, `setPixel`/`pixelOf` 266-279, `shade` 259, the `$52`/`$57` reads).
Marks: **V** read in the file or log named, **C** argued from it, **I** opinion. No test was run by this review: the test
evidence is the builder's last logs, `out/tests/fpga-engine2.log` and `out/tests/fpga-engine2-plant.log` (20:36, V).
Nothing in RTL or tests was changed by this review.

**Verdict: no blockers. M4-5 may start after the builder fixes I1 to I4 (small); I5 and O2 are for the designer.**

## What holds (V unless marked)
- **Joined top and frozen port list** (`scld2_e2_top.v`): every port of brief 4 / F-124 is there with the right width and
  direction, the debug group is `busy`, `run`, `start`, `slot_v[9:0]`; the module is wiring only. `r_hold` joins the
  sweep wait (front 43), `mode_wr` is the performed mode write, `cpu_hit` covers `$41`, `$47`, `$4A`, `$50-$59`. The
  bench's `FRONT()` paths and `r_hold = 0` follow the review's B3.
- **ROM and sequencer**: two arrays (1,024 x 36 and 512 x 36), registered select, 36 LUT and exactly 3 block RAM alone
  (budget M4-2, V). PC and stack 11 bits; JMP/CALL `{cond[0], K}`; BT/BF `{pc[10:9], K[8:0]}`; JMPD `{0, K[9:4], cmd}`;
  IDLE 1,023. The assembler: `COND0` only at 1,536 or more, `DISPATCH` above 1,023, `PAGE` across pages 0-2,
  `FALLOFF` at 1,535, the two hex files, the old program's hash unchanged at M4-2, golden vectors for each new rule. The
  plant ROMPAGE (select registered twice) is the review's clean fault and was found.
- **Front**: 16 answer flops, `alen` set to 3/11/9 with `aindex := 0` at an accepted question write (front 159), `$57`
  reads 0 at or past `alen` (58), status `{busy, full, 5'b0, refused}`, codes 1-8, 10, 11 and `$80-$82` as 12-14,
  `$83`/`9` refused (D13), stop never refused, any `$52` write clears `full` and `refused`. All as JS `command()` and the
  register reads.
- **Word unit against JS** (C, checked bit by bit): the expander (256: lane j = `PAT[7-(4h+j)]`; 16: the high half is the
  left pixel), OVER (`on ? (pixel == oldPaper ? ink : paper) : old`, JS 676), inverse by XOR at LDPAT, the 16- and
  256-colour row bytes (bit 7 = leftmost pixel, JS 966 `0x80 >> dx`), the 256-colour first word in the high half, the flags
  byte `{FLASH, BRIGHT}` at bits 3/2 (JS stores `flags & 0x0C`), WRL and GWB as one-phase writes with 0 slots of their
  own (`_mem` 31).
- **Command 10** (`scld2_mc.uc` 1227-1310): clip by `col*8 >= width` / `row*8 >= height` before anything (no tally,
  no record); the covered test only for window 0 with any cell covered (`LOOK`, JS 668 `box.clipped`) and before the
  tally; KEEP merged first, then the merged BRIGHT shades both ink and paper (`F.SHADE` masks to the mode's colours like
  JS `shade`), INVERSE/OVER from p28; tally `8 * (c256 ? 4 : 2) * (over ? 2 : 1)` by one SLOT; record `(ink, paper,
  merged F/B)` by RWRF. Equal to JS 664-700.
- **`$81`** (1318-1386): `s16` column and row, negative and box tests, zeros for all 11 bytes outside (tally 0), 8 rows
  then ink, paper, flags; tally 64, which is JS's 64 `getPixel` charges (`pixelOf` 277). **`$80`** (1389-1416):
  outside `{0,0,0}` with tally 0, else `{colour != paper, colour, 1}` with tally 1 (one `getPixel`).
- **The ANSB-after-the-next-RD timing (F-129 (3))** holds for any memory latency (C): the next RD cannot be requested until
  the clock after the previous word's `m_rvalid` (`outst`), `rowb` takes that word one clock later (`rv_d`), and the
  ANSB runs the clock after the RD's ack; the next word, even with `m_rvalid` in the ack clock, reaches `rowb` one clock
  after the ANSB. It relies on the ANSB being the very next word after the RD (as written).
- **Reference**: `engine-ref.mjs` runs `core/scld2.js` unmodified (import line 9); the bench compares picture, records,
  windows, tally, P and every read against it. No side under test is its own reference.
- **Plants**: all eight M4-4 plants are found at their expected kind and command, for the right reason (log V):
  LINV/LCOVER picture at the letter; OVER/KEEP picture at the second command; ROWB read 15 against 240 (halves swapped);
  ANS16 read 255 against 0 (byte 0 again at index 8); ASTALE read 153 against 0 (a stale `$81` byte after a `$80`);
  POINTQ tally 1 against 0. The 18 old plants still found. M4 hand cases: 201 commands, no difference (model A).
- **F-129 deviations**: ANSB 6/7 (pixel and pixel-not-paper) are the only way `$80` can answer; KEEPB/KEEPF as the
  merged bits are correct against JS 692-696; LDLC twice works (the first latches KEEP before the merge, the second the
  shaded colours). No act, condition or field was added. See I5 for what the designer should still do with them.

## Blockers
None.

## Important
**I1. `scld2_e2_top`'s default `VALID = 16'h7DFE` accepts commands 3, 6, 11 and `$82`, which have no program**
(`fpga/rtl/scld2/scld2_e2_top.v` 8; `scld2_mc.uc` dispatch words 3, 6, 11, 14 are `DONE`). Brief 3.2: "`cmd_valid` follows
this list as each command's program lands (a command without its program stays refused)". The bench overrides it
(`engine_top.v` 19, `35B6`), so no test sees it. Failure: the connected stage instantiates `scld2_e2_top` with the default;
a Classic+\* `OUT` of `$82` is accepted, `alen` becomes 9 and `$57` returns bytes 0-8 left from the last `$81` (JS answers
width, height, ...); a command 3 or 11 does nothing and is not refused. Fix: default `16'h35B6` now, widened with the
dispatch in M4-5/M4-6 (a parameter, not a port: no freeze issue), and say in the header that the connected stage passes
nothing.

**I2. The plant pool does not bound the Verilator builds** (`tests/fpga-engine.mjs` 89 and 176). `clean = bench(...)` is
started before `pool(..., 2, ...)`, so three builds run at once, each `verilator --build -j 4`
(`fpga/sim/board/build.mjs` 37: 12 compilers). `fpga-engine-plant` (old engine) uses the same code, so `run.mjs --jobs 2`
can run both plant units together: six builds, about 24 compilers. Failure: the out-of-memory the pool was meant to stop
(2026-12-20) comes back when both plant units are impacted, which every `fpga/rtl/scld2` edit does. Fix: await the clean
build before the pool (or put it in the pool), and give the plant benches `-j 2`; the comment's "at most n" then holds.

**I3. A stale stop in `fpga/figures/budget-by-module.md` 305**: "Stop for the complete engine (O1): M4-3's median + 100 =
about 1,605 to 1,622". F-128 (3) replaced it with **1,599 synthesis own cells (median)**, PnR-scaled only reported, never
above 1,800. M4-5 is the part that applies it; a builder reading 305 would apply the wrong figure on the wrong basis. Fix:
add a line under it (added lines only, runbook 7) pointing to F-128's 1,599.

**I4. Hardware was added after M4-3, against the premise of the +100 stop** (F-123 O1 (2), F-128 (3): "no hardware is added
after M4-3"). F-129 added `fb`, `ff` and two 2:1 choices on `rec` (`scld2_mc_word.v` 29, 105) and widened ANSB's choice
with source 6 (8 bits) and source 7 (a 12:1 bit choice) (86-87). My estimate is 15-30 cells (I). Failure: M4-5's E2_core
reading lands over 1,599 by less than the added cells plus noise, and the stop page blames noise or the program. Fix
(builder, no RTL change): say in the M4-5 figures how much F-129 added, by `--only scld2_mc_word` (synthesis only, one run,
against M4-3's 349 alone); F-128 (2) already reruns that figure, so this only moves it into M4-5.

**I5. (designer) F-129 is a builder's row that changes the brief's definitions; ratify it, and consider the cheaper KEEP.**
Brief 3.4 defined KEEPB/KEEPF as `p[28]` bits latched at the letter's start; F-129 made them the merged BRIGHT/FLASH
through new latches. Correct (C), but the data unit already computes exactly these bits for points:
`pbr = pfl[4] ? rec[16] : pfl[2]`, `pfl_ = pfl[5] ? rec[17] : pfl[3]` (`scld2_mc_data.v` 44). After `LDPFL` of
`p28 & 63` (`{kf, kb, F, B, over, inv}`) they equal `keepb`/`keepf`. Conditions 27/28 could be wired to `pbr`/`pfl_`, and
`fb`, `ff`, `kb`, `kf` and the two choices removed; the letter would then do `LDPFL LF`, the two branches,
`LDPFL` merged, and one LDLC (a word and a clock fewer). That is a saving of perhaps 6-12 cells (I, not measured) on the
module that stopped M4-3. If taken, the plant KEEP moves to the program (as the brief first had it). The designer's
choice; nothing here is wrong as built.

**I6. D11 is about twice the brief's figure** (log V, model A): worst R per mode 130/178/146/187/145/173 clocks against P
33/65 (modes 1-6), with the first memory request 69-88 clocks after the command write. The brief (6, B5) expected 60-80 for
16 colours and 70-90 for 256. This is not a fail (the line is 2P + 256 = 322/386) and the class of difference is accepted,
but the figure the owner will read for "letters a second" should be the measured one. At 8x the CPU's next letter
(about 15 port writes, about 11 clocks each, about 165 clocks) will wait on most letters; at 1x never (C). Fix: put the
measured R per mode (and with OVER) in the M4-5 figures and in `engine2-core.md` at M4-8, not the brief's estimate.

## Nits
- **N1.** `tests/fpga-engine.mjs` 236: `'000047461'.replace('000047461', '000407461')`. The value (`000407461`: act 29, K
  `0x61`, d = 1 at bit 22) is right, but the idiom shows a hand vector corrected to the tool's output. Write the literal.
- **N2.** `tests/fpga-engine.mjs` 157: the D11 line says "worst R and its P" but `e.p = P` takes the last letter's P, not the
  worst one's (a 16-colour OVER letter has P 65, plain 33). Keep the P with the R.
- **N3.** `tests/fpga-engine.mjs` 199: ROMPAGE counts any `FAIL` as found (the other plants check kind and command). Since
  M4-4 it is found at `cmd=9` as a `$81` tally (0 against 64) through the real program's A-to-B dispatch, not through the
  moved `r_pbases`. Fine as evidence, but pin the expected kind and command as the others do.
- **N4.** `fpga/ucasm.mjs` 100: `if (n > 31) fail('RESERVED', ...)` after `n > 31` was already refused is dead code.
- **N5.** Default-sequence identity: with `E2`, `unit2` now always uses option `m4` (`tests/fpga-engine.mjs` 30), so nothing
  runs or hashes the default `generate(1..3)` any more. It is byte-identical by construction (`r3` is drawn only when `m4`
  is set, `engine-seq.mjs` 164-165, C), but the brief asked for the hash before and after. One line in the `ref` part that
  hashes `generate(seed)` without options against a stored value would keep it checked. The present kinds now get about
  70% of their old steps per seed; the class counts in the log are still well over 3.
- **N6.** `$80` reads the word twice (`scld2_mc.uc` 1408-1411) and takes PIXEL and NEQ from `sw1` on two clocks. If the
  second read's `m_rvalid` lands on the PIXEL clock and a CPU write through the bank window changed that pixel between the
  reads, the answer is `{neq(new), old, 1}` (inconsistent). Needs a CPU pixel write within about 40 clocks of the `OUT`
  (only at 2x and above, C). Same class as D12; note it, or take NEQ first (both then come from the second word).
- **N7.** The 4-bit paper compare in 16 colours (`scld2_mc_word.v` 41, as `_data`'s `papm` already does) differs from JS
  (`colour !== recPaper[cell]`, 8 bits) only for a record paper above 15 in a 16-colour mode, which only `$5C` record
  writes can make (JS 1179). Outside M4; a note for whoever adds `$5B`/`$5C`.
- **N8.** `engine-seq.mjs` 165: `win` and `set` are computed and unused.

## O2: command 3's status timing (designer, before M4-6)
**What JS does** (V, 889-901, 908-909): at the command write `status = 0`, then `cursorLetter` sets `refused` (window 0 or 1,
no columns or rows) or `full | refused` (cursor past the bottom, no auto-scroll, `w[8] & 0x10` clear). In both cases it
returns before drawing, the tally is 0, so busy is 0 at once: a `$52` read right after shows `$01` or `$41` with busy clear.
**What the RTL does** (V): act 31 STAT sets `full`/`refused` when the program reaches it (front 130-131), some tens of
clocks after the write (dispatch, the window record reads, the `min` of columns and rows, the compares). The `$52` read
never waits (`canWait`, bench), the bench compares bits 6 and 0 exactly, and at 8x an `IN` can follow its `OUT` by about
11 clocks. A second gap (C): a stop (`$52 = 0`) is accepted during run and clears the bits (front 149); if STAT fires after
it, `full` reads set after a stop, where JS reads 0.

**To decide:** (1) whether a `$52` read may wait; (2) the bound on when STAT fires; (3) what a stop or a later command write
does to a STAT still to come.

**Recommendation** (the brief review's (a), extended):
- One flop `stpend` in the front: set by an accepted command-3 write, cleared by STAT, by `run` falling, or by any `$52`
  write. `hold` gains `rd & is52 & stpend`. `st_full`/`st_refused` act only while `stpend` is set, so a stop or a new
  command makes a late STAT harmless. Cost: about 1 flop and 3-5 LUTs (C), inside the front's 15 cells of room.
- The program puts STAT (with K = 0 on the drawing path) **before** any scroll or drawing, as the routine's first decision,
  so the hold is short; the designer sets a bound (suggest: STAT within 40 clocks of the write, printed by the bench). At 1x
  the next `IN` comes about 88 clocks after the `OUT`, so no program waits there (C).
- The bench: a `$52` read may wait while command 3 is in flight (an excused hold, as `late`), never otherwise; D14 records
  it. Plant FULL stays; add one plant for the stop case (`stpend` not cleared by a `$52` write).
- Not recommended: (b) "valid when busy is 0" (a program that reads once, as JS allows, sees 0 at 4x/8x); computing the
  status in the front at the write (the window record compare and `min` there is tens of LUTs; the front has 15 left).
