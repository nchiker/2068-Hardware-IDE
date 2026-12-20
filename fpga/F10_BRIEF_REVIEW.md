# F10 brief review (before the F10 builder starts)

Fresh Opus reviewer, 2026-12-20. I read `fpga/F10_BRIEF.md` and F-94 to F-102 (commit 4131a6c) against:
- `core/`: `bus.js`, `clock.js`, `contention.js`, `machine.js`, `dma.js`, `hwregs.js`, `slow-door.js`, `memory.js`, `mapper.js`, `doors.js`,
  `command-hw.js`, `config.js`, and `z80.js` around line 980.
- `fpga/rtl/board/ts_sdram_port.v` (header and both sides), `ts_board_mem.v` and `ts_romctl.v` (the `w2_wr` sources), `fpga/rtl/stock/ts_irq.v`.
- `fpga/vendor/t80/T80s.vhd` lines 144-190, and the `DO`/`A` updates in `T80.vhd`.
- `docs/RUNBOOK_FPGA_ADVANCED.md` (the F10 row), `fpga/PLAN.md` section 8, F-25, F-27, F-36, F-46 and F-92 (6), `fpga/F9_END_REVIEW.md`,
  `docs/OWNER_QUESTIONS.md`, and the pattern of `fpga/F8F9_BRIEF_REVIEW.md`.

Marks: V read in the file named, C argued from it, I opinion. Nothing was built or run, and the board was not touched.

**Verdict: the builder may start once these fixes are in (they are, in this commit). There were four blockers. All are fixed in the brief, and F-94, F-96
and F-97 are amended. Two small items, O1 and O2, are the designer's to settle before part 3; parts 0-2 do not wait on them. The owner should hear
question 1 (8x) now. It does not hold up the builder.**

## 1. What holds (checked against core/ line by line)
- **The speed in effect** (V `bus.js` `applyClock`, `retag`, `setDiv`, `effective`) works as the brief says:
  - `base = tape ? 1x : min(setting, ceiling)`; `gate = slowDoor && base > 1`; `slowNow` is cleared when `gate` falls.
  - A change to 1x rounds the tick up to a multiple of 8; a change up does not wait.
  - The retag happens inside `fetch` after `tell()` and before the contention wait and the 4 T. `ack()` does not retag. A halted CPU fetches at PC
    (`z80.js` `step`).
  - The brief's `slow <= gate ? tag(a) : 0` at each fetch's T1 equals JS's conditional retag, because JS only skips the retag when the result would be 0.
- **The 1x entry** (C): 8 + ((8 − ph) mod 8) ticks equals JS's rounding followed by 8 ticks.
  - At 1x the tick count is always a multiple of 8. Stops are 8·d, the DMA's `stallTo` is ceil8, and every way into 1x rounds.
  - So when 1x is left and entered again (the tape stopping inside a tagged routine, or an acknowledge inside a tagged loop), JS's second rounding does
    nothing, and the HDL's "the previous T-state was 1x, so no entry" rule gives the same tick.
- **`$08`** (V `hwregs.js`, `bus.js` `portCycle`):
  - `$27`/`$2F` are undelayed, so the port cycle is `pass(1)`, then `portWrite` → `setSetting` → `applyClock`, then `pass(3)`. The write acts from R2,
    as the brief says.
  - A read gives `speedCode(bus.base)`, which is 0 while a tape plays.
  - A write stores `SPEEDS[min(v,3)]`, then at most the ceiling. Reset and the start-up door set it to the ceiling.
- **Contention** (V `contention.js` `waitTicks`): the wait is d·8 − (since & 7), with d taken at the access's start. That is the brief's 8·d − p, latched
  at the point row's effective first tick.
  - F-25's "stops after" draws the same totals.
  - A wait always ends on a phase-0 tick, so contention lines the CPU back up with the video grid (C).
  - `idle(addr, n)` waits at each internal T-state, and the high and ULA port waits fall at R1 and R2. All of these are points of the same kind.
- **The DMA hold** (V `dma.js` line 102, `bus.stall`): the `OUT` ends at S + 3L with S = ceil8(t0 + 4n).
  - The brief's hold of h = S − t0, with R3's clock enable withheld until S + 2L − 1, gives S + 3L for every n ≥ 1, including 4n < 2L (C, checked at 2x
    and 4x with t0 at phase 4).
  - `pause` covers JS's `[stallFrom, stallTo)`.
- **D-F10-1's mask is exact** (C, F-27 with X = W + 2L − 2). The HDL shows group g new iff W ≤ 8g + 17 − 2L. JS paints each pixel at its last tick.
  - At 4x, a write at W = 8g′ + k shows from group g′ − 1 when k ≤ 5, and from g′ when k ≥ 6.
  - At 2x the cut is at k ≤ 1.
  - All differences fall in groups g′ − 1 and g′. At 1x (k = 0) nothing changes.
  - X itself is right for memory and for ports, with the stop drawn after T1 or R2.
- **T80** (V `T80s.vhd` lines 144-190, `T80.vhd` lines 921-925):
  - `DI_Reg <= DI` on the clock enable with `TState = 2`, so T80 takes the byte at the end of T2.
  - `DO` is set at the clock enable ending T1, so the write data is valid at T2's `c_take` at every speed.
  - `A` is set at `T_Res`, so the address is valid all through T1.
  - Every input of `Cyc1` (MCycle, TState, IR, ISet, F, IntCycle) is a T80 register that changes only on a clock enable. Within a T-state of 2-8 ticks
    T80 sees no clock enable, so `Cyc1` is stable from T1's first tick (C).
- **The interrupt's rise and sampling** (C): the rise at the edge ending tick end − 2 is seen by an instruction starting at end, and not by one starting
  at end − 1 (possible at 4x). This matches JS, which runs that instruction before `endFrame`.
- **The serial image writes (`w2_wr`) cannot collide with a fast read** (V `ts_romctl.v` line 68): `ser_wr` needs `in_hold`, so the machine is held.
  Board check 10 is safe at any ceiling.
- **The gate and budget arithmetic:**
  - Room: 12,500 − 11,270 = 1,230.
  - The module limits sum to 720, and the estimates to 280-573 (C).
  - The flops come to about 45 for the skeleton and about 61 in all.
- **The rules:** every needed lock, the board rules, no card writes, `core/` untouched, the vendored T80 and its sums unchanged, the three ROMs at each step
  end, and a planted fault for every kind in parts 3-6.
- **Stock behaviour at 1x:** with the ceiling at 1x, every T-state is 8 ticks on phase 0, every stop is 8·nstop, and h is a multiple of 8, so the strobes
  are phases 0, 6 and 7 and the machine is F9's (C). `core/` is not changed, so `programs` and `rom-compare` stand. The one change at 1x is `$C9` bit 1,
  which only boot mode can read.

## 2. Blockers (fixed in this commit)
- **B1. The tick-counted interrupt clear was one tick late when a DMA hold covered the frame's last tick, and the error showed at 1x too.**
  - JS: `waited = stallTo − max(end, stallFrom)` counts only stall ticks at or after `end`.
  - The brief counted ticks "from the rise", so its first counted tick is end − 1, and it skipped paused ticks there too.
  - With t0 ≤ end − 1 < S, the HDL therefore cleared at S + 256 and not at S + 255. At 1x `requestUntil` = S + 256 is a multiple of 8, so an instruction
    starting exactly there takes the interrupt in the HDL and not in JS.
  - That breaks part 3's "every F9 unit passes unchanged" in any F9 scenario whose hold crosses the frame end. It would have cost a strike and looked like
    a T80 problem.
  - F9 was exact because its phase-6 events never looked at tick end − 1.
  - **Fix:** tick end − 1 always counts, and from `end` on the brief's rule applies (2.3, F-96). Planted fault added in part 6, also run at 1x.
- **B2. The start-up door's setting reset has to act in the same tick, as the tag does, and the brief did not say so.**
  - JS runs `tell()`, then `startup()`, then `hwregs.reset()`, then `setSetting(speed)`, all inside `fetch` before the retag (V `bus.js`, `doors.js`,
    `hwregs.js`). So the fetch at `$0D31` already runs at the ceiling.
  - A builder following "set to the ceiling by ... the start-up door" would register the reset. The `$0D31` T1 would then run at the old setting after any
    program's `$08` write and `NEW`.
  - No listed test reached the case, so the mismatch would first have shown on the board.
  - **Fix:** 2.2 states that the reset reaches `eff` combinationally. Part 5 gets the scenario `$08` = 0 at ceiling 4x, then `NEW`, with a planted
    fault.
- **B3. The 8x rationale misquoted a project rule.** F-94 said "`CLAUDE.md` makes top speeds optional per form". `CLAUDE.md` makes them optional on
  the Pi 400 *because they may need an FPGA*. The decision itself is sound by `PLAN.md` 8: one wait per read is not a better design, no program breaks,
  and the lab already offers 4x as a ceiling and labels 8x "experimental" (`config.js`). But the stated reason was wrong.
  - Not building 8x means no physical form runs the owner's first what-if priority at its top speed. The only FPGA route to 8x (F-36's SRAM board) is not
    designed or bought.
  - **Fix:** 2.1 and section 14 now say so, and F-94's rationale is corrected. This is the owner question in section 4 below.
- **B4. 4x has two new timing risks, and the brief named one.**
  - The fast go (`rq_rd && !rd_d && idle` straight into `go`) puts a register launched in the machine domain at clock 4 into `go`. `go` drives `jc`,
    `k_l`, `b_l` and the command pins: the `due` → `go` path F-92 measured as the thin one.
  - The brief's `TOP=1` fallback removed only the `rd_q` path. At 2x the F9 go at clock 6 is early enough (`rd_q` at 16, `ram_q` at the machine edge at 20,
    T80 takes at 32, C), so 2x needs neither path.
  - Also, `rd_q` is already the chosen byte (V: `rd_q <= rdata[8 * c_addr[1:0] +: 8]`), so the brief's suggested mitigation, moving the lane select into
    the SDRAM domain, would have changed nothing.
  - F-36's "16 clocks free at 4x" assumed a request at SDRAM clock 1. F-46's port registers it at clock 4, which leaves 1 clock.
  - **Fix:** 2.1, 2.4, section 12, F-94 and F-97 now name both paths. `TOP=1` drops both. Part 3's trial reports both paths by name. Section 12 names
    F-36's request-at-c1 path as one candidate for the single Opus change (I).

## 3. Smaller fixes made in the brief
- Header: the review is recorded. Section 1: "exactly JS at 4x" is marked as a design target (C; U until part 4 passes), not a fact.
- 2.4, the tape door's tag (V `command-hw.js` `mapMemory`): the patch replaces `map.read[0]` but not `map.slow[0]`. So the patched `JP $2009` at `$0068`
  (inside the tagged `$0068-$01AA`) runs at 1x as a 1x entry, and `$2009` runs fast. The HDL's tag must ignore the patch mux. A scenario and a planted
  fault are added to part 5.
- 2.4, "no SDRAM region is contended" was not quite true: the EXROM paged into chunk 2 or 3 is delayed by address (V `bus.js` `delayed`). It is harmless,
  because `rd_q` holds the byte through the stop. One such read is added to part 4 (g).
- 2.4, boot mode: the HOME-shown flag for the tags is 0 while the boot ROM is shown.
- 2.6, snapshot preloads: added the previous T-state's speed (it decides whether the first T-state is a 1x entry), and the interrupt count if the start
  falls inside a request window.
- 2.8:
  - `$C5` sets the ceiling only, so the boot program runs at 1x up to the hand-over. Its `$CF` bank-2 writes are CPU-class SDRAM jobs that were never
    designed for speed. A boot-bench check is added.
  - "`$08`/`$09` writes to `$09`" was garbled; it now reads "a write to `$09` is ignored".
  - The `core/hwregs.js` header comment ("next instruction") is noted as wrong, to be fixed in a later `core/` step.
- 2.5: why D_s = 8 at speed is not the owner-reserved change to D-F9-3. It lands exactly with JS, and 24 at speed would be a stale-read fault.
- Tests that could not fail:
  - `fpga-f10-speed` only printed. It now asserts that frames fall with speed and that the `BEEP` line's frames are equal at every speed.
  - `fpga-spd-regs1` had no planted fault; one is added (the clamp left out).
  - The D-F10-1 mask had no planted fault; one is added (the mask widened by one group).
  - `SPEED.TXT` had no planted fault; one is added (8 stored as code 3).
  - `fpga-spd-cyc1` also runs on `int-mix` (IM 2 vector reads, the acknowledge's `00`).
- Board checks:
  - `--speed` took 2 meaning 2x in check 2 but meant 4x in checks 3, 5 and 9. It is now the multiple (1/2/4/8) everywhere, and the tool sends the code.
  - Check 4: BEEP's frames at 4x equal the JS figure and are within 1 frame of 1x, not equal to 1x: the interpreter around BEEP runs at 4x. Classic reads
    FRAMES by `PEEK`.
  - Check 6: one start-phase offset per speed per session.
- Section 8: the skeleton estimate was "200 to 350", but its rows sum to 200-413 plus the pre-check latches. It is corrected to "200 to about 430"; see O1.
- Section 10: `SPEED.TXT` on a real card is "not measured" (bench images only).

## 4. For the owner (put these now; neither holds up the builder)
1. **8x on the Tang Nano 20K (F-94, brief question 1).** Speed is your first what-if priority. On this board 8x cannot match the simulator: every read
   would need one wait (F-36). The default builds 1x, 2x and 4x exactly as the simulator does, and no program can tell the board from the lab set to 4x.
   8x then runs only in the browser on a fast computer, until a board with SRAM (F-36) or a new SDRAM design. The other choice is to slow the simulator's 8x
   to match (8x would run at about 6-7x everywhere). **Nothing F10 builds is wasted whichever you choose.**
2. **The DMA screen-byte delay at 1x (D-F9-3, brief question 2).** Default: it stays 24 ticks, as you decided. At 2x and 4x F10 must land the bytes at the
   simulator's own time: 24 would let a program read the old byte back. Moving 1x to the same time is your call; the brief recommends it.
3. For information: after F10, the room under 12,500 will likely be below F11's 800 (brief question 3).

## 5. Open items for the designer (before part 3; parts 0-2 may run)
- **O1. Skeleton limit 400 against an estimate up to about 430.**
  - F-79 means a limit to sit above its estimate with margin. As it stands, a skeleton inside its own estimate can trip the stop.
  - **Recommendation (I):** raise it to 450, still under the step budget of 600. Otherwise confirm 400 deliberately in F-102.
- **O2. Room for the fast go.** If part 3's trial shows the fast go's path under the slack rule, the "one change" is shared with the `rd_q` path (the rule
  allows one Opus change in all). The designer should say now whether the two paths share that one change, or each gets its own before `TOP=1`.
  - **Recommendation (I):** one change for both, as written. F-36's request-at-c1 path addresses both at once, because it removes the fast go and the
    straight `rd_q` take.

## 6. Not re-checked
- The F9 bench internals.
- `js-trace.mjs`'s per-call tick check.
- The boot ROM's free bytes (525, taken from the brief, V there).
- Section 2.4's 2x gap figure "640 + 272". It is C, and part 4 (h) measures it.
- The pre-check's 8-12 clocks against 22 ticks (the brief's I).
