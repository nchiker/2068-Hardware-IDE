# F10 mid review (parts 1 to 4)

Fresh Opus mid reviewer, 2026-12-21. Read: CLAUDE.md; runbook sections 5-7; F10_BRIEF.md, F10_BRIEF_REVIEW.md, F10_8X_PLAN.md,
F10_CACHED8X_PLAN.md; F-94 to F-118 (there is no F-119 yet); the F10 rows of `fpga/figures/budget-by-module.md`; commits 8679cd8,
f1e20bc, 8e1afb4 and the STATUS lines for parts 3 and 4; the worktree's test logs (`out/tests/` in the f10 tree). I changed no RTL or
tests. The one targeted check ran in a scratch copy outside the repo (see "Check run").

## Blockers

None.

## Important

**I1. A 1x-entry T-state that starts at video phase 0 misses its effective-tick latch.** `fpga/rtl/stock/ts_contend.v` line 47, with
lines 109-110; `fpga/rtl/stock/ts_speed.v` lines 48, 49 and 59.
`at_e = tick && !stopping && ((c_first && !al) || (al && ph == 0 && !gotp))`. `gotp` is cleared at `c_first` (line 109) but is
read in that same tick. The T-state before an entry runs at speed: its `c_first && !al` set `gotp` to 1. So when the entry's first
tick is itself phase 0 (`al = 1`, length `7 + ((0 - ph) mod 8) + 1 = 8` ticks), `!gotp` is still false on that tick. Phase 0 does
not come again inside the T-state, so `nstop_e` and `p_e` keep the values latched 2 or 4 ticks earlier.
Failure: a program in contended RAM at 2x or 4x (code at `$6000`, say) writes `$08 = 0` through `$27/$2F`, or frame 8C asks for
1x. The next fetch's T1 is at `$4000-$7FFF` inside the display area and starts on phase 0. That happens 1 time in 4 at 2x and 4x,
since T-states start on even phases. This T1 is a point, so the HDL stops for `8·d_old − p_old` ticks. JS (the header's own rule,
line 9: "the first phase-0 tick inside it") stops for `8·d` taken at this tick. The trace mismatch is `kind stop`, and the programs
see the timing difference.
None of the scenarios reach this: f10-regs1 and the others run their code at `$8000` (not contended), and the slow-door and EXROM
entries are at `$00xx-$09xx` (`a_hi = 00`, never a point). The tape forcing 1x is reachable only if code runs in `$4000-$7FFF`
while the tape starts.
Fix (one line): `at_e = tick && !stopping && (c_first ? (!al || ph == 0) : (al && ph == 0 && !gotp))`. Add a scenario: code at
`$6000` writes `$08 = 0` with the entry fetch started at each even phase, at 2x and at 4x, and include it in the
WNOP-style plant list.

**I2. The two 4x timing paths have not been measured, and part 4 made one of them wider.** `fpga/figures/budget-by-module.md` line 18
(the F10 part 3 row); `fpga/rtl/stock/ts_machine.v` lines 158-163; `fpga/rtl/board/ts_sdram_port.v` lines 81 and 119.
The brief asked the part 3 trial to name the rd_q → DI_Reg and rq_rd → go paths. The row only gives a synthesis-only machine Fmax of
33.4 MHz (F9's trial: 42.3 MHz, a 21% drop; target 28.224) and defers the paths to part 7's place and route.
Since then, part 4 moved `read_take`/`fetch_take` to `c_last` (lines 162-163). At 4x, `ram_q = rd_q` directly (port line 119),
so in the same single SDRAM period rd_q now drives T80's DI_Reg and also the doors' `di_take` (atSign and name-letter arming) and the
I/O-T1 snoop / pfx decode (`ts_machine.v` 188-208). The part 3 figure was taken before this change.
Failure: part 5 and part 6 build on the 4x read. Part 7's place and route then fails the 0.3 ns slack rule on this path. F-118 allows
one shared Opus change; if that fails, TOP = 1 (2x top) after three more parts of work.
Ask: one Gowin place-and-route of the skeleton as it is now, before part 5 if it is a short run and at the latest before part 6, that
reports both paths by name with their slack. It costs one tool run and settles F-118's branch early.

**I3. The step-end 1x units predate part 4's 1x changes.** In the f10 worktree, `out/tests/summary.txt` shows the impacted `--all`
at 00:25 passing (0 failed; the stock-\*, gw-doors-\*, mem-slots-\*, dma-\* and board-\* units). The step-end tier
(`fpga-f8-classicx`, `fpga-f9-words`, `fpga-f9-*-tap`, `fpga-stock-programs`, `fpga-board-programs`) last ran during part 3. Part 4
then changed behaviour at 1x as well: the door events are taken at T1 from Cyc1 at every speed (`ts_machine.v` 158-160; before, they
were taken at phase 0 of the RD row), `read_take` moved to `c_last`, and the irq acknowledge now clears at `c_take`.
This follows the rules (the tier runs at the step's end), so it is not a fault. But part 5 is the tape door, which sits on these same
door events.
Failure: a 1x door fault from part 4 (a name letter armed one tick off, say) first shows in part 7 mixed in with part 5's changes, and
is harder to place.
Recommendation (not a must): run `fpga-f8-classicx` and `fpga-f9-words` once, memory-capped, before part 5.

## The two known gaps

- **Classic+\* `*FILL 40` typed, not done.** Not needed before part 5. The `f9-cmd`/`f9-door16` scenarios at speed already cover the
  door path, and part 5 changes the doors again (the tape door). Do it in part 5's tests or in part 7's typed test, whichever comes
  first after the door changes settle.
- **Loops started at each of the 8 video phases, not tested separately.** `f10-pic` (`fpga/sim/trace/scenarios-f10.mjs` line 18)
  starts at one phase. The contention stop `8·d − p` depends on `p`, and I1 is a phase-dependent bug that a sweep would have found.
  It is cheap (one scenario generator, starting at 8 offsets): **do it with the I1 fix, before part 5.**

## Part 4's equality, the plants, and the c_last take

- **The JS tick trace is the reference.** `js-trace.mjs --ticks` rebuilds the per-tick rows from core's own clock and checks the tick
  counts for each call. Core is untouched by F10. The compare checks pins, STOP, CE and INT on every tick, and din on the CE tick of an
  RD row. The HDL is never the side under test against itself. One writer convention was fitted rather than derived: the INT tick of
  the acknowledge (`ts_irq.v` line 30, the clear at `c_take`, following the F-29 drawing rule). No program can observe it. Noted, not a
  finding.
- **The 4 plants are real faults, and each was found for the right reason:**
  - T2READ (the fast read started at T2) shows as din at row 3: the stale byte.
  - SLOT1X (a refresh slot at 1x) shows as din at row 277.
  - WNOP (`p` not subtracted) shows as kind stop at row 72,107.
  - IRQPH (phase-6 events counted instead of ticks) shows as kind int at row 469,759.

  Each one changes the logic it names, and the kind reported is the kind expected. The regs1 plants NOCLAMP (pins) and CTR (boundary)
  and the cyc1 swap were also found.
- **Taking the read at `c_last` is right for every cycle kind:**
  - Fetch: `!m1_n`, take at the last tick of T2. T80 latches DI on the clock enable that ends T2, as in `T80s.vhd` (`TState = 2 and
    Wait_n = '1'`).
  - Read: `m1_n`, likewise. The I/O read is not `mem_rd` and has its own strobe at `c_take` (`ts_ports.v`).
  - Interrupt acknowledge: no `mem_rd`, so it is not taken.
  - Stop ticks: `c_last` is high on every stop tick (`ts_speed.v` line 56), but `row_new` gates it off.

  At 1x, `c_last` is the tick that replaces phase 7, which is where F9 took the read (phase 6 load, phase 7 edge). The take moved but
  stayed equivalent. The cost is I2's fanout, not correctness.

## Check run (one, memory-capped, scratch copy)

A copy of origin/main (`git archive`) was made in `/tmp/claude-1000/s/706477444264/scratchpad/rv`, with one scratch scenario added
there only: `f10-slowexit` = `CALL $0435` (the tagged RET) from `$8000`, then `INC (HL)`, in a loop. The command was
`systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G env F10_SC=f10-slowexit:2 node tests/fpga-spd.mjs core-4x a`.
The question it answers: whether the first 4x read after a 1x T-state loses its byte. `f4_m`/`f4_s` lag `eff` by a tick
(`ts_sdram_port.v` line 51), so that read takes the slow go.

Result: **MATCH** (939,080 rows, gap_max 723, late_cnt 0). The first run was invalid because I had not copied the ROM hex files into the
scratch tree. That was my setup error, not F10's, and the rerun was the same check done properly.

Bench probes show why it holds. The transition read goes by `c_pend` one SDRAM clock after the fast go would have, and `rd_q` holds
the byte by about SDRAM clock 12, against the take at 16. Steady 4x reads use `fgo` as designed. So this is not a finding. On the
board the margin is part of I2.

## Figures and deviations

- **Marks and medians are honest.**
  - The skeleton is 11,369 / 11,484 / 11,681. The median 11,484 is +335 on F9's 11,149, under the 440 limit (F-117) by 105, marked V.
  - The spread of the three stamps is 312: one stamp alone (11,681) would be 532 over F9. F-66's median rule is what applies, and the
    row says so.
  - ts_contend is +95 against a limit of +100, which is tight. The row explains it: the hold moved there from ts_dma, which fell by 24.
  - Plumbing is +77 against +80.
- **The T80 patch measured alone** gives 2,679 cells without it and 2,452 with it, which is smaller with the patch. The row calls this
  noise and the patch about 3 LUTs by inspection. That is fair. It should carry an I (inspection) mark, not a V, because the figure
  does not measure the patch.
- **Registers 5,999** come from the first stamp only. The row should say so, or give the median.
- **Deviations, both recorded and acceptable:**
  - The DMA hold is a window counter (`hh = S − t0`, pause on `[t0, S)`) plus a `2L − 1` tail. This is the JS stall exactly; it
    matched at 2x and 4x with dma scenarios, and at 1x it reduces to F9's `ceil(gn/2)` T-states (the dma-\* units passed).
  - The irq counter is 8 bits. It skips `pause && straddle` ticks but never tick end − 1 (`ts_irq.v` line 21). 8 bits covers the
    longest count; IRQPH shows the compare sees counter faults.

## Programs and rom-compare; files touched

- `programs` and `rom-compare` are SKIP in the 00:25 run because nothing they read changed: `core/` is untouched by all three
  commits. They still match stock.
- Every file F10 changed is under `fpga/` or `tests/`, plus one runbook log line (part 1). Nothing in `core/` or in
  `fpga/vendor/` was changed except the new patch file `0003-t80s-cycle-kind.patch`, which the brief allows. None of SCLD 2's
  (connected stage) files were touched. The `ts_keys.v` and `ts_keyframe.v` edits are frame 8C plumbing, in scope.

## Nits

- **N1.** `fpga/rtl/board/ts_sdram_port.v` lines 82, 105 and 109: a write waiting in `c_pend` in the same clock as `fgo` with `idle`
  would be issued and the read lost. With today's job sources this cannot happen at 4x (a write and the next read are at least a T-state
  apart). Part 6 (more jobs on the port) must keep it impossible, or give `fgo` its own pending bit.
- **N2.** `fpga/rtl/stock/ts_speed.v` line 69: `set_r` keeps the unclamped value and `sm = min(set_n, cl)` clamps on use. This is
  equivalent, but the `$08` read (`setting = set_r`, line 60) returns the unclamped value. Check that this is what the brief means by
  "the setting" (JS returns what was written?). It matched in regs1, so probably fine.
- **N3.** After the boot menu changes the ceiling (`$C5`/FIT1), `set_r` keeps the old setting until `startup` (`mem_clr`) loads
  `cl`. If a menu entry runs the boot program without `mem_clr`, it could run at the old speed. Check this in part 7's boot bench.
- **N4.** Reset and frame 8C's transition to 1x at speed are not traced. The slow-door transition matched (check above), but those two
  are separate start-ups of the strobes.

## Fable review?

**No, not for F10 now.**
- The findings are logic faults that are cheap to fix and that tests can catch (I1), plus measurements not yet taken (I2).
- Cells are not the problem for F10: +335 against the 440 limit, with the 12,500 ceiling holding. The tight slice budget belongs to the
  connected stage (C-stage), whose own review covers it.
- A Fable review of the 4x read path today would argue without the one figure that decides it, the place-and-route slack of
  rd_q → DI_Reg and rq_rd → go. F-118 already gives the route: one shared Opus change, then TOP = 1.

**The case becomes good under one condition:** I2's place-and-route shows either path under the 0.3 ns slack rule, and the one Opus
change does not clear it.
- **What to review:** the 4x read path alone, from `ts_sdram_port.v` (fgo, rd_q, ram_q) through T80's DI_Reg, plus the
  `ts_machine.v` takes.
- **What it could change:** a registered DI with a known extra SDRAM clock, a multicycle constraint between the related clocks, a
  shorter CAS/column path in `ts_sdram.v`, or moving the doors' `di_take` off the critical net.
- **The value:** keeping 4x. It is the main visible gain of F10, and TOP = 1 gives it up.
- **The cost:** one Fable review of a few hundred lines, against losing a speed tier or redoing parts 5-7 later.

Under that condition I would recommend it before falling back to TOP = 1.

## What the builder must fix before part 5

1. **I1:** the `at_e` fix in `ts_contend.v` line 47, with the contended-code entry scenario at every even phase, at 2x and 4x.
2. **The 8-phase sweep** for `f10-pic` (known gap b), built with item 1's scenario generator.
3. **I2:** one place-and-route reading that names both 4x paths with slack. It is allowed to slip to before part 6 if the run is long,
   but it must not wait for part 7.

Recommended, not required: I3's two units once; marking the T80 patch figure I and the register count as one stamp.
