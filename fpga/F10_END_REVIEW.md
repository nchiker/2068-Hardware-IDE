# F10 end review (parts 1 to 8)

Fresh Opus end reviewer, 2026-12-21. Read: `CLAUDE.md`; `docs/RUNBOOK_FPGA_ADVANCED.md` 5-7; `fpga/F10_BRIEF.md` (board checks, section 12);
F-94 to F-163 in `fpga/DECISIONS.md`; `fpga/F10_MID_REVIEW.md`; `fpga/F10_FABLE_REVIEW.md`; `fpga/stuck/F10-2.md`, `F10-3.md`, `F10-4.md`, `F10-6b.md`;
`fpga/figures/f10-speed.md`; the F10 rows of `fpga/figures/budget-by-module.md`; the end of `docs/STATUS.md`; `git log` and `git diff 809b87b..origin/main`
(RTL, boot, tests, docs). In the builder copy (`~/Projects/2068-Hardware-IDE-f10`, read only): the part 8 board logs `out/f10-board/check*.log`, the
builder's JS figure scripts `out/jsfig*.mjs`, and the three part 7 stamps `out/fpga/build/f10stamp/top1/{own,A1B2C3D4,11112222}/`. I changed no code and
ran no test, no build and no board session. Branch `4x-wt` (Fable's 4x work) is not part of this review.

## Blockers

None. Stock is intact: Classic at ceiling 1x gives CRC DF0E1EB8 on the board (check 1, check 10's end state), `core/` is untouched by the whole step,
and the board build meets every size and timing rule (figures below, re-read here).

## Important (the builder fixes these before F10 closes)

**I1. At 1x the board's `@frames` and DMA lines are one frame off the JS machine, and this is not a start-phase effect.**
`fpga/figures/f10-speed.md` line 40; logs `out/f10-board/check6.log`, `check7.log` (f10 copy); JS figures from `out/jsfig2.mjs` to `jsfig4.mjs` (not committed).
What was seen (V, the logs): check 6's program line (`10 PAUSE 1: LET f=@frames: FOR i=1 TO 300: NEXT i: PRINT "LOOP ";@frames-f`, then `RUN`) printed
**102** in four runs at 1x, JS 101; check 7's DMA line printed **31** at 1x, JS 32. At 2x both equal JS (51, 17). Check 4 (Classic's `PEEK` line) is equal at 1x.
**Decision: not a start-phase effect, and the brief's start-offset option would not separate it.** At 1x both machines put every T-state on the 8-tick
grid: JS rounds `bus.ticks` up to a multiple of 8 on any change to 1x (`setDiv`), and `ts_speed.v` does the same with the entry T-state of
`8 + ((8 - ph) mod 8)` ticks. Offsets 1 to 7 are states neither machine can be in at 1x, so the option has nothing to test there. Three things point at a
real difference, not noise:
- **The two 1x lines that differ ran at ceiling 2x with the setting at 1x** (`SPD C 1 S 0 E 0` in both logs, after `*speed 1`). The 1x line that matches
  (check 4) ran at ceiling 1x (`SPD C 0`), which is F9's machine by construction. No bench unit runs the "setting below the ceiling" state for more than
  a few frames: `fpga-spd-top1` runs only 2x scenarios and one clamped 4x request, and `f10-drop` covers only the transition.
- **The two lines move in opposite directions** (+1 and -1). That rules out a single rate error, but it does not rule out a rule that differs in one
  configuration (contention, the frame request, the DMA hold).
- **Input timing is an unlikely cause, but it is cheap to rule out.** Both measured intervals start after `PAUSE 1`, so they are frame-aligned. The only
  input left is ENTER still being held during the first frames of the loop: 120 ms on the board (`fpga-keys.mjs` `--hold` default) against 6 frames
  in `commands-lib.mjs` `chord`. That changes the keyboard routine by tens of T-states a frame for a few frames, about 0.5% of a frame (I). It would
  rarely tip one line, and tipping both is less likely still.

The docs also have the direction wrong: "reads one frame less" (`f10-speed.md` 40), "one frame under JS" (`docs/FPGA_OVERVIEW.md` 86,
`docs/HANDOFF_FPGA.md` 10). The `@frames` line reads one frame **more** (102 against 101).
**Fix (bounded; stop on the second failure, as usual):**
1. Commit the JS figure scripts as a tool (for example `tools/f10-boardfig.mjs`, made from `out/jsfig*.mjs`), so the reference figures can be rerun.
2. Board, about 2 minutes: run the same `@frames` program at ceiling 1x (`fpga-keys.mjs --speed 1`, which sends 8C 0) and at ceiling 2x with `*speed 1`.
   Then run each with `--hold 60` and `--hold 240`. JS, minutes: both lines at `speed: 1` and at `speed: 2` with `*speed 1`, with ENTER held for 6, 7
   and 8 frames, and with the typing shifted by 0 to 3 frames. Record every figure in the note.
3. Reading the result:
   - **Input timing:** the board's figure follows `--hold`, or JS gives 102 and 31 at fpga-keys' timing. Record it in the note as an input-timing
     effect (C) and close.
   - **The 2x-ceiling path (likely):** the board gives 101 at ceiling 1x and 102 at ceiling 2x with the setting at 1x, while JS gives 101 for both. Go to
     step 4.
4. Bench: one replay at TOP=1 from a snapshot taken after `*speed 1` has acted (ceiling 2x, setting 1x). Run check 6's `RUN` (about 105 frames) and
   check 7's line (about 35 frames) against JS traces of the same inputs (v1 rows if the writer allows them at a 2x ceiling, else v2, memory-capped).
   - A match proves the HDL equals JS for those inputs. The board's difference then comes from the inputs: record it as such.
   - A mismatch is a fault: name the first differing row, then apply the two-strike rule and write a stuck page.
   - Keep the scenario as a unit (`fpga-spd-1x-under-2x`): it is the coverage this path lacks.

**I2. The mid review's I1 fix (`ts_contend.v` line 47) has no test, and the reason given for skipping it is wrong.** STATUS (d33f6e1) says "no test
reaches it: the next fetch after OUT to $08 is never a contention point". That is true for the `$08` write: its 1x entry is R2 of the `OUT` to `$2F`, an
undelayed port (`nodelay`). The slow door's entries are not contention points either, since they fetch from ROM (`a_hi` = 00). **But the tape forcing
1x enters at the next opcode fetch's T1, at any address** (`ts_speed.v` `tape_n` sampled at `fetch1`; F-161 (1): "a program's own loader in RAM"
is the case at risk). A loader in `$4000-$7FFF` running at 2x when the tape starts gives a contended fetch T1 as the entry. At 2x that T1 starts on phase 0
one time in four. This is a real 2068 situation: loaders are commonly in `$5B00-$7FFF`. The developer frame 8C is a second route on the board.
**Fix:**
- Add scenario `f10-tape-lo`: `f10-tape` (`fpga/sim/trace/scenarios-f10.mjs` lines 56-70) with the loop at `$6000` and the display on. Start the deck
  at four successive instruction boundaries, or after 0 to 3 padding NOPs, so the entry fetch's T1 covers each even phase. Run it at 2x and 4x.
- Add plant `PLANT_SPD_ATE`: the old line, `(c_first && !al) || (al && ph == 0 && !gotp)`. List it in the slow plants with kind `stop`.
- If no start lands the entry on phase 0, write a gap line saying so. Never weaken the plant.

**I3. Several F10 docs claims are wrong or stale; fix them in the step's docs pass.**
- `fpga/figures/f10-speed.md` line 20 says the F-162 build "failed its timing ... the median worst setup was negative and two of three stamps had
  violations". **That describes F-119.** F-162 (`fpga/stuck/F10-2.md`, "Builder result after F-162") had a median of **+1.500 ns**, and **one** stamp
  (A1B2C3D4) had 3 setup violations (-0.514 ns). It failed only on the rule that every stamp must have 0 violations. Write that.
- **"the owner's question is open"** (`f10-speed.md` 20; `docs/HARDWARE_CONTROL.md` 104; `docs/PI_HARDWARE.md` 30 and 147; `docs/FPGA_OVERVIEW.md` 86) is
  stale. The owner answered yes (F-162), the one try failed, the board ships 2x, and a further 4x fix is being looked at separately (branch `4x-wt`).
  `docs/OWNER_QUESTIONS.md` ends at the answer (line 114) and has no result line: add one.
- **"8x ... not designed"** (`f10-speed.md` 34, `PI_HARDWARE.md` 30) contradicts F-103 to F-115. 8x is designed on paper twice
  (`fpga/F10_8X_PLAN.md`, `fpga/F10_CACHED8X_PLAN.md`), on top of the 4x read path. It is not built, and with the board at 2x it needs the replan of
  F-118 (5) and F-160 (4). The owner wants 8x kept on the table, so say exactly that: "designed on paper, not built, needs 4x on the board first; replan
  after the 4x fix".
- **"Board checks at 1x and 2x passed"** (`docs/FPGA_OVERVIEW.md` 86, commit 12b8c2d, STATUS 1294). Check 6's own criterion (brief section 12, row 6:
  "no match is a fault") is not met at 1x. Write "passed at 2x; at 1x two lines are one frame off, open (I1)" until I1 is settled. STATUS is the
  orchestrator's to correct.
- `f10-speed.md` line 25 lists "the SDRAM fast path (the CPU's reads one SDRAM period late)" under what is in the board's FPGA. At TOP=1 the board has
  the 2x read (a read starts in T1, `ram_r` loads on arrival). The 4x fast go and `fast_q` are folded away (F-160; no `rd_q` path in any of the three
  `ts.tr` files, V). Say which is which.
- "Not tried on a Pi 400" is present wherever F10 is described (`PI_HARDWARE.md` 30, 147; `HARDWARE_CONTROL.md` 104; `f10-speed.md` "Three forms";
  `FPGA_OVERVIEW.md` 86), and none of them says that nothing has run on a Pi 400. Correct as written.

## Medium

**M1. Board check 7's "screens equal" was not done, and the board cannot see a mover fault.**
- The brief's check 7 asks for the figure, screens equal to the JS F10 fit, and `LATE 0000`. Part 8 compared the figure only:
  `fpga-screen.mjs --compare-js` knows `classic-f8` and `classic-f9` but not an F10 fit (`tools/fpga-screen.mjs` line 108).
- The report's `LATE` is the CPU port's `late_cnt`. The movers' own `mv_late` and `mv_bad` are left open in `fpga/boards/tangnano20k/ts_top.v` line 119.
- So the 2x movers of part 6 (first read in the start tick, two reads in flight, the `d_ok` toggle) have no data check on the board.
- The F9 end review showed that this compare can fail: it found 714 bytes DIFFERENT on a bad setup.
**Fix (builder, before closing; small):**
- Add `classic-f10` to `--compare-js` (the F9 pattern, using `tests/fpga-f10-fit.mjs` with `--speed`).
- Run check 7 once at 2x with the compare. Bank 0 must be filled first, as the F9 review did.
- Optional: put `mv_late` and `mv_bad` on the DMA report line as two sticky bits.

**M2. TAGPAT (the tag cleared where a door patch shows) is a plant that may test nothing.**
- `PATTAG` counts 25 ticks with tag and patch together, in both `f9-door:tapec` and `gw-tape`, and they come from start-up
  (`fpga/stuck/F10-4.md`, "Closed by F-161" 3).
- So no scenario has tag and patch together while the gate is on.
- The only overlap of patch places and tag ranges is EXROM `$0068`/`$00FC` inside `$0068-$01AA`.
**Fix (recorded gap; do it with I2 if convenient):** treat it as F-161 (6) treated the `$08`-reads-eff plant. Add a check by name to `fpga-spd-tags` that
lists every `ts_doors.v` patch place that falls inside a `ts_mem.v` tag range, and the condition under which it is fetched with the gate on. Then:
- If no such condition exists on any stock or lab image, drop the plant, keeping the scan.
- If one exists, name the scenario that reaches it (for example `LOAD "c:..."` at 2x with door 5 armed).

**M3. Cells for the 4x branch (recorded).** The F10 line is 11,970 (F-160).
- F-162's TOP=2 median was 11,933. Parts 5b to 7 then added about 127 at TOP=1 (11,626 to 11,753).
- So a 4x board on today's main is about **12,060** (I), over the step's line, though under the owner's 12,500 ceiling.
- A passing 4x fix from `4x-wt` therefore needs an owner decision on the line, and its three stamps must be read against 11,970, not only against
  timing.
- Say this in the hand-off to whoever reviews `4x-wt`.

## Recorded gaps (accepted for closing, each already written down)

- **PLANT_SPD_REFDEF** (the refresh not deferred for short pieces) is never found. The deferral is built as F-98 says, but no bench shows it is needed
  (`fpga/stuck/F10-4.md`, part 6, item 1). If the deferral got stuck on, refresh would stop and `gap_max` would show it in every bench, so the opposite
  fault is covered.
- **PLANT_SPD_DCAP on `fn-hi`** is not found, because the `@` is read twice from one address (`F10-6b.md`). It is found on `tape-C-hi`. The doors change
  it tested was reverted, but the plant and units stay valid on the old doors.
- **PLANT_SPD_FQPAT:** closed (`f9-door:put-b2`, 9 patched reads, plant found).
- **PLANT_SPD_TAGPAT:** M2.
- **PLANT_SPD_D24 at 2x** cannot differ (L = 4), so it is listed at 4x only.
- **The ROM's `LOAD ""` inside a pilot tail:** not built (the writer cannot start inside a block).
- **`gw-boot-fill` and `f9-door:tapec` at 2x** end at the known stop K1.
- **`SPEED.TXT` on a real card:** bench images only.
- **LeapNext over serial** (check 10's first half): not run.
- **Reset and frame 8C transitions are not traced** (mid review N4; also the second route to I2's entry).
- **The tag sources the board lacks** (`VIDEO_RANGES`, `bankTags`) are named in the note and checked by `fpga-spd-tags`.

## Figures (re-read here, V)

Read from `ts.rpt.txt` and `ts.tr` of `out/fpga/build/f10stamp/top1/{own,A1B2C3D4,11112222}/` (f10 copy):

| Figure | own | A1B2C3D4 | 11112222 | Median | Rule |
|---|---|---|---|---|---|
| Logic cells | 11,920 | 11,753 | 11,604 | **11,753** | under the 11,970 line (217 left) and the 12,500 ceiling (747 left) |
| Change against F9's 11,270 | | | | **+483** | under F-160's +700 and under the original 600 |
| Registers | 6,023 | 6,023 | 6,023 | 6,023 | |
| Slices (CLS of 10,368) | 7,874 (76%) | 7,842 (76%) | 7,687 (74%) | | 80% |
| Block RAM | 30 of 46 | 30 of 46 | 30 of 46 | | F10 adds none |
| Worst setup slack, ns | +1.579 (`eng/pw_0` to `ras_n`) | +1.051 (`eng/jc_0` to `wb_l_2`) | +1.454 (`eng/jc_3` to `col_l_1`) | **+1.454** | 0.3 ns |
| Setup and hold violations | 0 and 0 | 0 and 0 | 0 and 0 | | 0 |
| clk_mach Fmax, MHz | 37.586 | 33.887 | 35.083 | | 28.224 |

- **No `rd_q` path in any of the three timing reports**, so F-160's fold holds (I for the netlist, V for the report).
- The smallest hold slack is +0.074 ns (`dbl/wd_r_1` into the line buffer, stamp 11112222). That is the doubler, not F10, and the same figure appears in
  the F-160 and F-162 stamps. It is positive; watch it.
- The budget row (`budget-by-module.md` line 19) matches all of these.
- **The own stamp is `B861E83F` (a dirty tree), not a clean commit as F-160 step 5 asked.** I compared the stamp folder's copied sources with
  `origin/main`. They are identical except for absolute paths in the `$readmemh` parameters and the two build `define`s, so the measured netlist is the
  committed RTL. Note this in the row; no rebuild is needed.

## Correctness read of the step's RTL since the mid review

- **The `at_e` fix** is right for every entry phase. An entry starting on phase 0 is 8 ticks long and latches at its first tick. An entry starting at
  phase k > 0 is `16 - k` ticks long and latches at the one phase-0 tick inside it. Continuous 1x latches at `c_first`, as before. What is missing is
  only the test (I2).
- **F-160's `TOP` plumbing** is complete:
  - `ts_top.v` has one `localparam TOP = 1` passed to `ts_machine`, `ts_board_mem` and `ts_romctl`.
  - The port gates `f4_m`, `fast4` and `fgo`.
  - `ts_machine` puts `fq_on` in a `generate`.
  - `ts_romctl` clamps both the `$C5` `$B0-$B3` write and frame 8C to `TOP`. `$09` reads the clamped ceiling (check 5: `A1`).
- **The mid review's N2 is resolved:** `$08` reads `spd_base` = min(setting, ceiling) (`ts_gw.v` 41), not `set_r`. **N3 is resolved:** the hand-over's
  reset loads `set_r <= cl`, and check 9 shows `SPD C1 S1` after the menu and 8C.
- **Part 6's port changes** cross between clocks only through registers on related clocks. Gowin times them, and they pass:
  - `d_busy` (`ts_sdram_port.v` 79), `dmode_s` (85) and the `d_ok` toggle (51, 120).
  - At 1x, `d_ok` is still refreshed at phase 5, before the movers' phase-6 check, so a leftover toggle value from a fast go cannot fool a 1x go.
- **The `SPEED.TXT` reader** (`fpga/boot/boot.asm` `SPEEDRD`) maps 1, 2, 4 and 8 to `$B0-$B3` and leaves anything else alone. The boot bench covers
  1, 2, 4, 8, `x` and no file (`tests/fpga-rom.mjs` 12). An empty file is not covered (`RDFIRST`'s `ret z` path).
- **Nothing works only in software.** Every `PLANT_*` and `TRACE_BENCH` path is bench-only. The trace's tape kinds 2 and 3 stand in for the deck only in
  the bench; the board uses `ts_tape`, and check 8 shows `SPD T1 E0` while `memory.tap` plays. The `SPD` line, the ceiling register and the boot reader
  are ordinary FPGA logic. Outside parts: none new.

## Nits

- **N1.** Check 4's 1x line printed `LOOP -156` (`PEEK 23672` is the low byte of FRAMES), which is 100 mod 256. The note says "100". Say "-156, that is
  100 mod 256", or use `@frames` there too.
- **N2.** The mid review's N1 is still unenforced, and it is wider than written. In `ts_sdram_port.v` lines 111-112, a read request that arrives while
  a CPU write is still in `c_pend` overwrites `c_wr` and `c_addr`, so the write is lost (at 4x, `fgo` also issues the write and drops the read).
  - At 2x the schedule keeps them about 20 SDRAM clocks apart against at most one 12-clock job ahead (I), so the board is safe today.
  - Add a bench counter, "read request while a write is pending", that fails the unit at any value above 0. The `4x-wt` work should carry it.
- **N3.** `out/jsfig*.mjs`, `fig*.mjs` and `cmp.mjs` in the f10 copy hold the only record of how the JS figures for checks 4 to 7 were made. Commit what
  I1 needs (I1 step 1) and delete the rest with the worktree.
- **N4.** The brief's board checks 4, 6 and 7 were written for 4x. Part 8 ran them at 1x and 2x, which is right for a 2x board. Say so once in the note,
  so a later 4x board knows which checks to run at 4x.

## Fable review?

**No.**
- F10's open items are a measurement with a decision rule (I1), a missing scenario and plant (I2), docs (I3), and one board compare (M1). Each is cheap
  and settles by test, not by judgement across fields.
- The one hard question in this step, 4x on the Tang Nano 20K, already had its Fable review (`fpga/F10_FABLE_REVIEW.md`), and its ranked option was tried
  as F-162. The owner has since asked Fable to look for a 4x fix on `4x-wt`, outside this step.
- A second Fable review from inside F10 would duplicate that work, and the owner's rule is to ask before using a model above Sonnet.
- **The one case where I would put a Fable review to the owner:** I1 step 4 shows a mismatch, the first differing row is in T80 or in a 1x rule shared
  with `core/`, and two fixes fail under the two-strike rule. That is the stuck-page ladder, and the owner decides.

## What the builder must fix before F10 closes

1. **I1:** the input-timing check and the ceiling-1x against ceiling-2x board runs; if needed the TOP=1 bench replay of the two 1x lines. Then one
   decision recorded in `fpga/figures/f10-speed.md` (input effect, C) or a fault handled under the two-strike rule. Correct the direction (102 > 101).
2. **I2:** scenario `f10-tape-lo` and plant `PLANT_SPD_ATE` (found at 2x and 4x), or a gap line if no start reaches phase 0.
3. **I3:** the docs corrections listed (F-162's figures, the owner question's state, 8x "designed on paper, not built", "passed at 2x, 1x open", the
   board's 2x read path, `OWNER_QUESTIONS.md` result line).
4. **M1:** `classic-f10` in `fpga-screen.mjs --compare-js` and check 7 at 2x with screens compared.

Impacted tests once for I2's scenario and plant (`node tests/run.mjs --all --jobs N`, memory-capped). No rerun of what passed, no new Gowin build:
nothing in the board's RTL changes.

Recorded, not required to close: M2 (TAGPAT scan), M3 (the 4x cell line, for the `4x-wt` review), the gaps listed above, N1 to N4.
