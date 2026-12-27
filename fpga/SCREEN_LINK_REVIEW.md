# Review of the stock-screen link (R4), part 1: the screen watch

Opus review, 2026-12-27, of `fpga/SCREEN_LINK_BRIEF.md` against main at `84cc27d`. Only files were read; nothing was tested or built. Marks: V = from a report, C = computed or reasoned from the code, E = estimate.

**Verdict:** build it after the corrections below. The brief's direction is right. Nothing blocks it, and no owner decision is needed. Where this file and the brief differ, this file holds.

## What the brief gets wrong, and what to do instead

1. **`ANSCLR` (section 2).** It does not run for every command. `scld2_mc.v:54` already limits it to command 7, so no gate is needed. Drop `PLANT_ANSCLR`, but keep a check that answers survive a flush.
2. **Third parameter bank (`pm` 64 to 128 bytes).** Not needed. Command 10 reads only parameters 14 and 16-28, and the value of 14 does not matter to it. Use a 16 x 8 RAM16 in the watch and one registered select: `p_q = intern ? wp[p_idx[3:0]] : pm[...]`. Only internal command 10 is needed in part 1.
3. **Preserving `cmd`, `romset`, `eng_win`.** Not needed; they are read only while the engine runs. The internal start loads 10, 0, 0.
4. **Joining frame start.** Already done: `frame_tick` is an input of `scld2_conn`.
5. **Open question 2 (display RAM port B).** Settled: `ph` is the video phase at every CPU speed. Phases 2, 3, 5, 6 and 7 are free; the byte comes one clock after the address.
6. **DMA flush.** The brief gives no mechanism. Use step 5 below.
7. **`$45` read-back.** Bits 0, 2 and 3 must read back exactly. `*mode 1` writes 5 (watch plus video ROM), and `*box`/`*copy` read `$45`, OR in 8, and write the old value back (`rom-ext/commands/bank-f1.asm:85`, `bank-f2.asm`). Bit 2 is stored only and does nothing in part 1.
8. **`*mode` is a real test of the flush.** It clears the screen, writes `$47`=1, clears again, then writes `$47`=0. Each `$47` write must first finish the sweep into the old picture.
9. **"Impacted tests `--all`" and "parts 1-6 as one step".** Replaced by F-228 (named units) and the owner's "first part only".
10. **Board check A.** `$27/$2F` answers only with command banks loaded. Use the set `CLASSIC + *`, not plain Classic.
11. **Size figures.** All stale; see below.

## Fit

| | Logic cells (of 20,736) | Slices (of 10,368) | Block RAM (of 46) | Setup slack |
|---|---|---|---|---|
| Latest release, RAM disk (V, `docs/STATUS.md`) | 17,617 | 9,654 (93%) | 41 | 0.880 ns |
| Part 1 adds (E) | 230-380 | | 1 | |
| After part 1 (C/E) | about 17,850-18,000 | about 94-95% | 42 | build decides |

- Question `$84`, being built now, comes on top. Earlier parts overran their estimates by about 2x.
- All of R4 at the brief's estimates would reach about 97-99% of slices (E). Have the room list ready before part 3 (`fpga/SCLD2_REST_PLAN.md` section 4, items 1-4).

## SC3 (CPU video write lost during a drawing command)

**Do not fix it in this step; make it the next step.** It changes `ts_sdram_port.v`, where the worst timing paths are, and the watch does not touch that file. The watch does make SC3 slightly more likely, because the engine now also runs once a frame. That fix must not hold the CPU through a whole `FILL` (up to about 1.5 s), so it needs its own small design.

## Build instruction (Sonnet)

**0. Start point.** Wait until `$84` is merged (worktree `agent-a0de6240a2d3e8ac7`). It edits `scld2_front.v`, `scld2_conn.v`, `scld2_engine.v`, `scenarios-scld2.mjs` and `run.mjs`. Start from main after that.

**1. First commit: R1-1.** In `fpga/rtl/scld2/scld2_motion.v`, replace `if (m_own) got <= ~got;` with `if (!ready) got <= 1'b0; else if (m_own) got <= ~got;`. Its scenario and `PLANT_GOT` come in step 6, once an internal start exists.

**2. Hook** (`fpga/rtl/stock/ts_mem.v`, carried out through `ts_machine.v`).
- Register one clock after port A: valid = `dp_use ? dp_we : (wr_ev && is_disp)`, plus the port A address. This catches both CPU and DMA writes.
- Mark on the next clock if the address is below `$1B00`, the mode is 1 or 2, bit 0 is set and bit 3 (hold) is clear.
- Cell = the attribute offset, or `{a[12:11], a[7:5], a[4:0]}` for a bitmap byte.

**3. New file `fpga/rtl/scld2/scld2_watch.v`.**
- **`$45`** lives here and is claimed from `scld2_regs`. It is 0 after reset and NEW.
- **Marks:** 768 cells in one block RAM with one write port and one read port. The hook's write has priority; the walker's clear waits.
- **Pending state:** `any`, first row and last row. At a sweep's start, copy them to the walker and clear them in the same clock. A mark in that clock belongs to the next sweep.
- **`all` + `now`:** set when bit 0 rises, and by a mode write with the watch on. The next sweep then treats rows 0-23 as marked and starts without waiting for a frame.
- **Per cell:**
  - Read the mark and clear it first. Then read 8 rows and the colour byte through port B.
  - Fill `wp`: 16-23 rows, 24 column, 25 row, 26 ink, 27 paper, 28 = FLASH in bit 3 and BRIGHT in bit 2, the rest 0.
  - Request the internal start and wait for the engine.
- **`$58/$59`:** if bits 7:5 of either are not 0, clear the mark and draw nothing, as the lab does.
- **When to sweep:** on `frame_tick` with `any`; on `now`; or on demand (steps 4 and 5). Do not draw each mark at once: that is 8-9 times the work.
- **Mode write or reset** aborts the walker. **Watch off** drops the marks; a sweep already running finishes.
- **Modes 3-6:** `$45` is stored, the watch is inactive (part 2).

**4. Internal start and waits** (`scld2_front.v`, `scld2_engine.v`, `scld2_conn.v`, `scld2_motion.v`).
- **Start only when** the raw `busy` is 0, `sweeping` is 0, `r_hold` is 0, no `q_req` is present, and the CPU is not presenting `$41` or `$5C`. Set `intern`; a CPU command clears it.
- **`ebusy = busy | sweep active`** replaces `busy` for the CPU waits, `$46`, `$52` bit 7 and the DMA. The internal start itself keeps the raw `busy`.
- **Demand a flush and wait for it:** a nonzero `$52` write (mode not 0), a `$47` write, and `$83`/`$84`.
- **No flush:** `$46` waits only for a running sweep; `$5C` waits only for the engine; command 0 is not held.
- Register these flags, so the CPU enable path does not grow.

**5. Video DMA.** Add `mv_vid` (already a wire in both tops) as an input of `scld2_conn`; leave `ts_dma*.v` alone.
- `sc_busy` to the DMA also includes "marks pending while watching" and "sweep active".
- `dv_open` sets on `mv_vid & ~sc_busy` and clears on `~mv_vid`. Demand a flush while `mv_vid & ~dv_open`. Never start a sweep while `dv_open`.
- Wire `fpga/boards/tangnano20k/ts_top.v` and `fpga/sim/board/board_machine_top.v` the same way.
- Tie the new inputs where the changed modules are used: `c2_top.v`, `spr_top.v`, `engine_top.v`, `ay2_top.v`, `report_top.v`, `w_scld2c.v`, `w_engine.v`.
- Add the new file to the file lists in `fpga/sim/scld2/spr-scene.mjs`, `tests/fpga-scld2c.mjs`, `fpga/figures/src/scripts/scld2c_build.mjs`, and `machine_build.mjs` if it does not list the folder.

**6. New units** in `tests/fpga-scld2r4.mjs`, following `tests/fpga-scld2r1.mjs`; register them in `tests/run.mjs`. Compare after two quiet frames, with the watch still on.
- **`fpga-scld2r4-watch`:** modes 1 and 2, random CPU and DMA screen writes, hold, watch on/off, windows 2-7 open, `FILL` running, both pictures, `$58/$59` including 32 or more (set before the watch goes on).
- **`fpga-scld2r4-speed`:** LDIR and DMA at 1x, 4x and 8x, with the same end picture.
- **`fpga-scld2r4-order`:** a command, `$83`/`$84`, `$47`, `$46`, `$5C` and a video DMA, each right after a stock write; the `*mode` sequence from item 8; answers survive a flush; a `$5C` loop during sweeps (R1-1).
- **`fpga-scld2r4-basic`:** typed `*mode 1` and `*mode 2`, `PRINT INK`, `PLOT`, `DRAW`, `LIST`, then mode 0. With `$45` = 0 the machine stays stock.
- **Plants:** `PLANT_NOFLUSH`, `PLANT_GOT`, `PLANT_CLRLATE` (mark cleared after the read), `PLANT_DMAFLUSH`, `PLANT_HOLD`.

**7. Release build**, one, under `out/.heavy.lock`. Pass: 0 violations and at least 0.3 ns slack. On a miss, find the path, fix it and build again.

**8. Docs, same step.**
- `docs/STATUS.md`: one line, with the units not rerun and "not tried on a Pi 400".
- `fpga/DECISIONS.md`: the next free number (F-230 is taken by `$84`), amending F-177's internal command.
- `docs/ACCURACY.md`: amend SC3. Add SC20: a sweep takes real time (about 150,000-300,000 clocks for a whole screen, E), so a cell may show a frame earlier or later; a change of `$58/$59` is not followed until part 2.
- `docs/LEAPNEXT_CHANGES.md`: a new row, and a message to the LeapNext session. LeapNext writes `$45` = 0, so it has nothing to do.
- The FPGA note and the new size figures.

## Units to run, once each (F-228)

- **New:** `fpga-scld2r4-watch`, `fpga-scld2r4-speed`, `fpga-scld2r4-order`, `fpga-scld2r4-basic`
- **Stock:** `fpga-stock-mem`, `fpga-stock-video`, `fpga-stock-contend`, `fpga-stock-int`
- **SCLD 2:** `fpga-scld2c-regs`, `fpga-scld2c-join`, `fpga-scld2r1-latch`, `fpga-scld2r1-draw1`, `fpga-scld2m-join`, `fpga-scld2m-short`, `fpga-scld2m-dma`, `fpga-scld2r2-machine`, `fpga-scld2r5-machine`
- **Added by this review:** `fpga-scld2r1-records` (the unit that covers `$5C`) and `fpga-scld2m-dmavid` (the DMA's busy signal changes)

## Board check A (later, with the owner's permission)

RAM load with `CLASSIC + *`. Rehearse the typed lines in the lab first: `*mode 2`, `PRINT INK 2;"O"; INK 4;"/"`, `PLOT 10,10: DRAW 100,50`, `LIST`, `*mode 0`.
