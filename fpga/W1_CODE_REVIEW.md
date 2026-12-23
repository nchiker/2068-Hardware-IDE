**Verdict: commit after these fixes.** W1's own logic is right: I found no fault in the CPU wait, and both 20:08 changes keep the same behaviour. One real data fault turned up (finding 1). It is older than W1, but it is in the same path, its fix is small, and it needs the next release build anyway.

# Review of the W1 code (2026-12-22)

Marks: V read in the code or run, C worked out, I estimate, U unknown. Reviewed as it stood in the working tree after the 20:08 change. My bench runs used a changed copy outside the repo; no file here was changed except this one. Nothing in this review was tried on the board or on a Pi 400.

Findings: 1 high, 0 medium, 5 low.

## High

### 1. `$52` says "free" while the engine's last writes still wait for the SDRAM
Where: `fpga/rtl/scld2/scld2_mc_mem.v:25` (`stall`), `fpga/rtl/scld2/scld2_conn.v` (`jf`), `fpga/rtl/board/ts_sdram_port.v:82` (`set_t`, `etk`).

- At its end the engine waits only for a read that is out (`done_ui & outst`). Up to two writes can still be posted: one in `jf`, one in the port. `run` and then `busy` fall all the same (V).
- The sequence: mode 4, the display is fetching a line. A box 4 dots wide is started. Its one word is posted, `busy` falls, and the word waits until the fetch ends. The CPU reads `$52`, sees "free", and reads that byte through the video window. The CPU goes before the engine, so it gets the old byte (V). A CPU write there would be overwritten by the engine's older one (C, not run).
- Measured: 1,000 boxes of 4, 8, 16 and 64 dots, 250 of each. The last byte was set to another value first, then read as soon as `$52` said "free", and compared with `core/scld2.js` (V):

| Speed | Wrong bytes of 1,000 | Longest wait of such a write |
|---|---|---|
| 1x | 257 | 1,392 ticks |
| 2x | 67 | 462 ticks |
| 4x | 105 | 532 ticks |

- Every wrong byte was a read made while that word was waiting (257 of 257, 67 of 67, 105 of 105, V). Nearly all are in the 4 and 8 dot boxes.
- **It is not caused by W1.** At 1x the port behaves exactly as the committed one (see "found right"), and W1 changes nothing else here (V). The present tests miss it because none reads video memory straight after a short command.

The fix I tried:
1. `ts_sdram_port.v`: new output `ej_idle = (set_t == etk_m)`; pass it through `ts_board_mem.v` (1 where the port is absent).
2. `scld2_conn.v`: new input `ej_idle`; give the engine `m_idle = m_ack & ej_idle`. Pass `m_idle` through `scld2_engine.v` and `scld2_mc.v`.
3. `scld2_mc_mem.v:25`: `assign stall = (memact & ~mcmpl) | (done_ui & (outst | ~m_idle));`
4. Connect it in `ts_top.v`, `board_machine_top.v` and the other tops that hold these modules (`c2_top.v`, `engine_top.v`, `w_scld2c.v`, `w_engine.v`).

With it: 0 wrong of 1,000 at 1x and at 4x, no write left when `busy` falls, no late line; `w1-busy-4` and `w1-mode0` still equal JS (V). Size and timing: U, a release build must judge.

Add the test: short boxes in mode 4, `$52` polled, the last byte read at once, at 1x, 2x and 4x; and a planted fault that takes `m_idle` out. Put a line in `docs/LEAPNEXT_CHANGES.md` and tell LeapNext.

## Low

### 2. In mode 0 above 1x nothing makes the CPU wait for a late DMA word
Where: `fpga/boards/tangnano20k/ts_top.v:121` and `fpga/sim/board/board_machine_top.v:119` (`mvh`).

- In mode 0 the DMA hold ends by its count, not when the movers are done. `dfirst` and `rq_fg` only know of jobs already posted. If the piece runs late, the CPU's read is posted before the mover's last write and gets the old byte.
- With DMA jobs held back on purpose (`BENCH_DJAM`, up to 47 clocks each): 311 wrong of 2,000 goes at 4x (V).
- **With real traffic I could not make it happen:** refresh plus a tape-like user every 100 to 163 ticks, 2,000 goes of 8 to 200 bytes at 2x and at 4x: 0 wrong, and no hold ended with the movers busy (V). So this is a guard, not a fault seen.
- Fix: `if (sc_mode != 3'd0 || sc_d_act || spd_eff != 2'd0) mvh <= 1'b1; else ...` in both files (use the top's own name for the speed). 1x is untouched. With it the held-back run has 0 wrong of 2,000, and normal goes take no longer, as the movers are always done (V).
- **As built (2026-12-23), narrower than the fix above.** With `mv_busy` as the condition, 8 of the 14 F9 DMA programs at 4x had a hold that ran longer than the JS with nothing late: `mv_busy` stays up one tick after the last word is issued, and a piece's last display-RAM byte lands one tick after the hold by plan. Above 1x in mode 0 the hold now waits for `mv_left` (`ts_dma_mv.v`): a word not yet issued to the port, or two or more bytes not yet moved, or one that does not go to the display RAM. The SCLD 2 modes and the switch back to mode 0 still wait for `mv_busy`; 1x is unchanged. Checked by `fpga-wait` core (`f10-wdmad`: the copy's last byte is the instruction fetched right after the hold; planted `PLANT_WAIT_LASTLATE` is found) and `plants` (`PLANT_WAIT_MVGUARD`).

### 3. The bench disturbs the CPU in the SCLD 2 runs
Where: `tests/fpga-wait.mjs:109`, `tests/fpga-scld2m.mjs:41`, `tests/fpga-scld2r1.mjs:54`.

- The bench gives T80 an extra clock to read its registers. In one traced case at 4x it landed in an I/O cycle: the CPU took the port byte before the register had answered, and a poll of `$52` read "free" with the engine running. That gave 26 false errors in my 1,000 reads. With `--no-regs` they were gone (V). Why the bench picks that T-state is U.
- These runs never use the register records. Fix: add `'--no-regs'` to the three calls. As it stands this can hide or invent an error.

### 4. The planted fault for "a read overtakes a DMA write" removes three things at once
Where: `fpga/rtl/board/ts_sdram_port.v:93, 174, 237`.

- `PLANT_WAIT_DMAOVER` takes out `rq_fg`'s DMA terms, `!d_want` and `dfirst` together. So the 20:08 term alone is not shown to be caught. In my runs a CPU read and a mover job never fell in one tick (V), so a plant on that term alone would probably not be found (C).
- Fix: say so in the comment at line 93 (the term is a guard for a case the CPU's hold already rules out). No new test needed.

### 5. Two small gaps in `tests/fpga-wait.mjs`
- Lines 43 and 48: the number of waits the JS side used is returned as `used` and never compared. Fix: fail if `used !== fig.n`.
- No run at speed has a user on the tape's port (`t_req` is tied to 0 in `board_machine_top.v`). My tape-like run passed (V), so this is a gap, not a fault. Fix: a bench-only define like mine, on one DMA scenario.

### 6. Texts that are no longer true
- `fpga/rtl/stock/ts_contend.v:79`: "join the clock enable at the last level". Since 20:08 they join one level earlier (line 102 says it right). Same in `fpga/MEMORY_WAIT_DESIGN.md:39`.
- `tests/fpga-scld2m.mjs:12` and `:185`: "the engine never runs above 1x". True for mode 0 only.
- `fpga/SCLD2_CONNECT_BRIEF.md:144, 382, 387, 430`: still give SC2 and SC18 as the rule. Add "ended by W1 (F-181)".

## Checked and found right

**1(a) `rq_fg`: the same as before.**
- The new form can only be stricter: no `d_rd` and no `d_wr` in the tick means no new DMA job on the SDRAM side (C). So it can never let a read overtake more than the old form did.
- It would differ only if `d_rd` or `d_wr` were high two ticks running. Their only source is `ts_dma_mv`. Tape, boot, serial image, display and engine use other inputs (V). Above 1x every mover job sets a one-tick gap (`jw`); at 1x reads are at phase 0 and writes at phase 6 (V).
- Counted at 4x, old form against new on every SDRAM clock: over 4 million fast goes in four runs, 0 differences, 0 double pulses (V).

**1(b) `ts_contend`: the same result.** `(cl & give | end) & !mw` equals `cl & !mw & give | end & !mw`; the same for `row_end` (C). The review does not number its 2x conditions; I read the second as "`rd_wait` stays a register". It does, and so does `wdef` (V). The reason was timing on the enable of every T80 flop, and the build meets it (1.348 ns, the builder's figure).

**1x.** I ran the committed port and controller beside the new ones at 1x, with random CPU, DMA, display, engine and tape traffic, resets and SCLD 2 waits: 4 million T-states, every output compared on every SDRAM clock, 0 differences, `rd_wait` and `wr_wait` never set (V). In three of the four runs the random engine user stalled early, so the engine is covered mainly by the first. By reading: overdue refresh, yield and `dfirst` all need `fast_s`; a wait needs a speed above 1x; the start-up refresh fix is right (V).

**Data safety** (C, by reading, but for finding 1): a pending write goes before a later read; a second write waits; `rd_wait` always ends, as each blocker lets its own job go. An interrupt is asked for 256 ticks and the longest instruction with waits is about 120 (I), so none is lost; the acknowledge drops it, so none is taken twice; frames are counted by the video counter, which never waits.

**Display and refresh.** 0 late lines in all my SCLD 2 runs (V). Largest refresh gap in the builder's logs 1,187 clocks, limit 1,757 (V).

**Tests.** Feeding the recorded waits to JS is sound: each wait is checked against its go clock, and the byte is compared at the end of the wait (V). The changed expectation (mode 1 at the 4x setting runs at 4x) is right: SC2 has ended (V).

**Leftovers and docs.** `sc_1x` is gone. "Built, bench only" and "not on the board" are true (V).

## What must run again

- **For the 20:08 change alone: nothing that passed earlier today with W1 code,** since both changes keep the same behaviour. That covers the `fpga-spd-*`, `fpga-scld2m-*`, `fpga-scld2r1-*`, `fpga-wait-scld-2x` and `fpga-wait-long` units.
- **Not run since before W1, so they must run:** `fpga-gw-*`, `fpga-dma-*`, `fpga-mem-slots-*`, `fpga-rom-map`, `-map2`, `-map3`, `-rel`, `fpga-board-load`, `fpga-spd-fill-*`, `-slow-plants-*`, `-dcap-plants`, `-dma-plants-*`, `-core-4x-b2` (V, log times).
- **Fixes 1 and 2 change the port and the SCLD 2.** So make all fixes first, then one release build, then one `node tests/run.mjs --all --jobs 3`. Its picks are then right; leave nothing out.
- **Missing from `--all`:** `fpga-board-boot` and `fpga-spd-1x-under-2x` are step-end units. Run both once by name: boot last ran at 10:11, before W1, and they guard 1x.
- The runner's new split of the SCLD 2 files is right: no other board unit builds them (V).

## Not checked

- Gowin: not run. Size and timing are the builder's, from one placement.
- The board, real SDRAM chips, 8x, a Pi 400.
- The fixes at 2x (finding 1) and in modes 1 to 3; the engine's own units with fix 1.
- A CPU write lost by finding 1 (worked out, not run).
- A speed change, a mover hold and a deferred write all in one clock: by reading only.

## For the owner

Nothing for the owner.
