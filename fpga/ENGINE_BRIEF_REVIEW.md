# Engine core brief review (fresh Opus, 2026-12-20)

Reviewed: `fpga/ENGINE_BRIEF.md` and `fpga/DECISIONS.md` F-67 to F-72 as of commit a4e4817. Read against `core/scld2.js` (whole file; it is unchanged
since 730da2c, so the brief's line numbers hold), `docs/SCLD2_REGISTERS.md`, `fpga/SCLD2_FIT.md` (sections 0, 2, 5, 6, 8, 11), `fpga/PLAN.md` 7b (F-66),
`docs/RUNBOOK_FPGA_ADVANCED.md` 4-7, `fpga/figures/budget-by-module.md`, the F1 wrapper (`fpga/figures/src/w_stock.v`, `stock_gowin.tcl`, `stock.cst`),
`tests/engine-time.mjs` (the stub bus) and the style of `fpga/F7_BRIEF_REVIEW.md`. Worked here from JS: the pacing formula and the debt's clock alignment,
the tally rules (fill odd ends, covered pieces, merged copy pieces, pixel path, points), the copy order with pieces, the record rules, every register
of the front against JS 1082-1198, and what each planted fault can and cannot show.

**Every finding below was fixed in the brief and the decisions by this reviewer** (the "Fixed" line says where). **None is an owner question.**
With these fixes **the brief is ready for the builder**; part 0 now says the review is already applied.

What holds (checked, no change): P = ceil(252·n/125) equals JS `ticksOf` for every n the engine can reach (JS divides in floating point, but 252n/125
is never within 1/125 of an integer unless it is one, so the ceiling is exact); the debt gives busy = max(P, R) exactly whatever the pattern of slot
reports (it is linear until saturation, and the positive end, 252 x 589,824, is under 2^29); the 16-colour fill tally, including covered runs (cell
edges are word-aligned, so Wd adds up across them); the whole-path copy tally per merged piece and the pixel path's 3 a pixel; copy order with pieces
(JS's reversed piece order with `copyWithin` is the same as one descending byte move of the kept bytes); records for fills and copies; the line machine,
area and stock's rule; the point rules and the one-entry record cache; the memory-port hazards (in order, read-after-write, one read outstanding)
cover the 16-colour read-merge-write and the overlapping pixel copy; the stub bus runs `core/scld2.js` unmodified (it touches only `bus`, `runTo`,
`follower`, `flashing`, `ram`).

## Blockers (a correct build would fail a test, or the measured figure could be wrong)

**B1. The bench's timing is not closed.** Section 6 says "JS tick t equals RTL clock t" and the sequence file carries JS's performed ticks, but the RTL
legitimately performs accesses later than JS in three cases the brief itself creates: a late command (R > P: every later access shifts), command 0 or
`$41` written while `run` is high (JS has no running engine), and the 128-clock window sweep after a mode write. Nothing says how the bench presents
later accesses, what is compared about waits, when CHECK is taken, or how P is measured once clocks have shifted. A correct RTL would either fail on
the first late command or the builder would invent a rule. Also: the stub bus of `tests/engine-time.mjs` records a stall but does not advance
`bus.ticks`, so "the tick it was performed at" is not what the stub gives unless the reference's stub advances it.
**Fix:** a replay rule (6.1 new): the bench keeps the CPU's own gaps (access i is presented at RTL performed(i-1) + (JS presented(i) - JS
performed(i-1))); each access's **hold** (clocks from presented to `cpu_ack`) must equal JS's hold, except holds that follow a late command, which are
counted as late by kind; a hold on a register JS never holds is always a failure; P and busy are measured from the RTL's own c0; status reads' busy
bit is compared unless the last command is late; CHECK k is taken when `run` falls after command k (the compared state changes only through accesses
that wait). Generator rules: accesses at least 12 clocks apart (`OUT (n),A` is 11 T, one clock a T at 8x: I) and the first `$52` or `$55` access at
least 140 clocks after a mode write (so the sweep is never seen). The reference's stub `stall(until)` sets `bus.ticks = until`, every access passes
`bus.ticks`, and the performed tick is `bus.ticks` after the call. A hang watchdog (20,000,000 clocks a command). **Fixed:** brief 6 (6.1 new), 4.1,
part 0; F-72.

**B2. Parameters and the window record are read through the current set and window, which can change during the run.** `$4A` writes and `bank_in` do
not wait (JS 1136), so a `$4A` write during the engine's load (about 30 clocks, a CPU access can come every 11 at 8x) makes `p_q` serve the other set:
wrong parameters. `w_q` and the cursor write `w_we` are tied to "window `win`", the front's current window, which follows the set too, so the cursor
could land in another window. JS does the whole command at the write. Also, `$51` reads do not wait and can coincide with the engine's parameter
reads, so the parameter store needs two read addresses (not said).
**Fix:** the front latches `eng_set` and `eng_win` at `go`; `p_q`, `w_q` and `w_we` use them; the parameter store has two read ports (CPU and
engine; Gowin may duplicate the RAM16, a front cost only); the window store may share one read address (a `$55` read waits while busy). New planted
`PLANT_SET` (the engine reads the live set; a hand sequence writes `$4A` 12 clocks after a command). **Fixed:** brief 4.1, 4.3, part 1; F-71.

**B3. The answer index is reset at the wrong time.** JS sets `aindex = 0` when the stock-rule line runs, at the write (JS 757); `$56` reads and writes do
not wait. The brief writes the answers at the line's end (`ans_we`), so a `$56` write made while the line runs is lost in the RTL and kept in JS,
and a `$56` read during the run differs. **Fix:** the engine loads p14 first and raises `ans_clr` (front: `aindex := 0`) at most 3 clocks after c0
when the command is 7 with p14 bit 0; `ans_we` at the end writes the five bytes and sets "answer set". With accesses 12 clocks apart (B1) no CPU
access falls between c0 and `ans_clr`. **Fixed:** brief 4.1, 4.3.

**B4. The front's semantics are not closed in two places.** (a) A mode write sets `$58` and `$59` to 0 (JS 1029; `SCLD2_REGISTERS.md` `$41`: "resets ...
the stock view's place"); the brief's mode-write row omits it, so after a mode write with no `$58`/`$59` write the RTL keeps the old view and every
window-0 command in modes 1-2 differs. (b) F-71 says "`$41` and command 0 wait while real work runs"; brief 4.1 says command 0 never waits. **Fix:**
(a) added to section 3's row and 4.1; (b) command 0 never waits (as JS: `SCLD2_REGISTERS.md` "Command 0 is taken at once"), clears the debt and status;
real work finishes, so a command 0 during `run` is a late event in the bench (B1); F-71 corrected. **Fixed:** brief 3, 4.1; F-71.

**B5. The measured figure could miss logic or count bench logic.** (a) E_core is "the own cells of" five named modules. A builder who puts the funnel
shifter, a divider or a comparator in a sub-module (natural Verilog) removes it from the sum without anyone noticing. (b) `dbg_tally[19:0]` is a
bench output of the engine: a 20-bit accumulator inside the measured modules that the machine does not need (pacing needs only the per-clock slots);
with hierarchy kept, Gowin does not prune a child's unused output, and the wrapper XORs every output anyway. (c) A `*` in the cell index or the
pacing would map to a DSP block, which is not a logic cell, so cells would be hidden. **Fix:** E_core = the own cells of `scld2_engine` **and every
module under it** (listed by name in the note); the engine exports `slot_v` (the pacing input) and the bench top `engine_top.v` keeps `dbg_tally`;
no `*` (cols is 32 or 64: a shift; 252v is shifts); the build's DSP count must be 0, else a stuck page; nothing bench-only in `fpga/rtl/scld2/` except
`PLANT_*` code under `ifdef`. **Fixed:** brief 2 (F-67, F-70), 4.1, 5, part 4, 12; F-67, F-70.

## Important (a wrong or misleading result is likely without it)

**I1. The thresholds are applied to the right scope, but read alone they overstate "fits".** The audit's 1,500 and 2,200 are stated for the engine
core (fit study section 0 bullets), so E_core (row E's core, without the front, which is row D) is the right figure to hold against them. But the
study's own arithmetic does not give "fits" at 1,500 against our packing: whole release middle 13,319 with row E at 1,450 (C); with E = E_core 1,500
plus the rest of E not built here (letter, questions, touches, grab: about 310 to 550, I) the whole is about 13,700 to 13,900: under NextNano's 14,400,
over our packing's 13,000. And the study's section 8 says the core's share is "1,100 to 1,900", which its own row E items do not give (860 to 1,410;
the brief's 800 to 1,300 splits "point and questions"). **Fix:** section 9's item (1) is computed and reported in **every** band, with the
PnR-scaled E_core, against both ceilings, saying which one it passes; the two thresholds are quoted as the audit's; the section 8 mismatch is noted
in the FPGA note (not fixed in the study, whose row stays an estimate). **Fixed:** brief 9, 8 item 4; F-67.

**I2. The debt's clock alignment is ambiguous by one.** "Set to 0 at c0; every clock it adds ... and subtracts 125" can be read as 0 during clock
c0 + 1, which gives busy one clock long. JS: busy at tick t iff t < c0 + P. **Fix:** the register's value during clock c0 + k (k ≥ 1) is
252·S_k - 125·k, S_k = slots reported in clocks c0 .. c0 + k - 1; every slot is reported no later than the clock `run` falls; `slot_v` is 10 bits.
**Fixed:** brief 2 (F-70); F-70.

**I3. The bench's own model is incomplete.** (a) "Records start cleared": JS clears to ink 0, paper 7, flags 0 (JS 289), not to zero. (b) The bench
must compare the window bytes and recompute the covered map from the front's window store, but cannot read it through `$55` without moving `rindex`;
nothing says how (and the easy wrong way is to take the covered map from JS's state, which would put the reference on the RTL side). (c) Record
addresses 3,072-4,095 of each picture exist in the bench RAM and in no JS state. (d) No check that the core is quiet when idle. **Fix:** (a) stated;
(b) the front's window and parameter arrays and the answer register carry `/*verilator public_flat_rd*/` comments (comments only: no logic, Gowin
ignores them); the bench reads them, compares the window bytes, and recomputes the covered map from them as JS `cover()` does; (c) the bench
asserts those addresses are never written; (d) no memory, record or covered request while `run` is low. **Fixed:** brief 5, 6.

**I4. The planted faults miss three kinds of difference and two paths.** No planted run shows that the bench fails on status, on a wrong hold, or
on the set latch (B2), and none touches record copies or the point's record cache. **Fix:** `PLANT_REFUSE` (a command in mode 0 leaves status bit 0 clear, still drawing nothing: status),
`PLANT_NOWAIT` (`$51` writes do not wait while busy: hold), `PLANT_SET` (B2: picture row) in part 1; `PLANT_RECCOPY` (record copy columns never
reversed: record) in part 2; `PLANT_CACHE` (no write-back at the end of a point command: record) in part 3. 18 planted runs in all. **Fixed:** parts 1-3.

**I5. The copy's record loop can run 16 million clocks.** JS loops over max(w >> 3, 0) x max(h >> 3, 0) cells and tests "inside" for each; with
w and h up to 32,767 that is 4,095 x 4,095 tests, harmless in JS and 0.6 s of engine time in hardware. **Fix:** the RTL clips the cell loop to the
cells inside at both places (x, tx multiples of 8, so c0 = max(0, -x/8, -tx/8), c1 = min(w/8, (W - x)/8, (W - tx)/8), rows likewise), same order,
same result. **Fixed:** brief 4.4.

**I6. The builder time is low.** Part 1 carries the front, the pace, the whole bench (CPU model, three memory models, record RAM, covered map,
dumps, Node printing) and 10 planted builds; part 2 the funnel shifter with pieces, the pixel path and record copies. **Fix:** about 13 to 16 hours:
part 0 2 h, part 1 4.5 h, part 2 3.5 h, part 3 2 h, part 4 1.5 h, fixes 1 h; stop at 18 hours at a part boundary. **Fixed:** brief 12.

**I7. The reference's details.** P is read from the hook `engineEnd(start, until)` as until - start; a mode-0 refusal calls no hook (P = 0); the
hooks are a plain object assigned to `c.slotCounter` (no `core/slot-count.js`); the tally is the hooks' sum and must equal P's ceiling (a cross-check
in the reference, cheap). **Fixed:** brief 5, 6.

**I8. Colours of each fill were not written out.** 4.4 says how to fill but not in what: command 1 and 2's fill shade(paper), command 4
shade(p15 bit 0 ? paper : ink), bright = flags bit 2 (JS 919, 884, 925). **Fixed:** brief 4.4.

**I9. Model A's combinational acknowledge.** With `m_ack` in the same clock as `m_req`, the bench must evaluate, read `m_req`, set `m_ack`, evaluate
again and clock; the core must have no combinational path from `m_ack` to `m_req`. **Fixed:** brief 6.1.

## Minor

**M1.** Stock's rule tests x first (if both are outside, the x answer: the previous point); for lines H is the area's height; answers are written
even when the box is empty. **Fixed:** 4.4.
**M2.** A refused command leaves the debt as it was; a mode write keeps status, answers and "answer set"; a mode write of 0 resets windows to the
32 x 24 shape. **Fixed:** 4.1, 3.
**M3.** The generator touches only the front's registers (others read 0 in the front and not in JS); `$58` 0-31 and `$59` 0-23; larger values are not
specified for the RTL. **Fixed:** 6.
**M4.** "The JS division is exact" is the ceiling that is exact (floating point division). **Fixed:** F-70 text.
**M5.** A scroll by 0 copies the window onto itself and costs the whole copy's tally (JS 883); the RTL must do it, not skip it. **Fixed:** 4.3.
**M6.** `PLANT_MERGE` shows only if a merge boundary falls on an odd byte of one side (256 colours, tx - x odd, a covered cell making pieces); else
merging does not change the tally. **Fixed:** part 2.
**M7.** "PnR total - wrapper" mixes a PnR total with a synthesis figure: subtract the wrapper scaled by the same ratio, marked C. **Fixed:** part 4.
**M8.** Windows with w[0] ≥ cols or w[0] + w[2] > cols (width clamped to 0 or cut) belong in the generated windows; the box's left can then be up to
2,040 but nothing is drawn. **Fixed:** 6, 4.2.
**M9.** The unit list gains `PLANT_*` coverage names; the 13 planted faults of the brief become 18 (I4). **Fixed:** parts 1-3.
