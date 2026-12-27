# SC3: a CPU write to video memory while the engine draws (design and build instruction)

Opus design, 2026-12-27, for one Sonnet builder. Nothing was built or run for this page.
Marks: **V** read in the source or in a report, **C** computed, **E** estimate.

## Decision

**Worth fixing, except beside a `FILL`.** The write waits until the engine has finished, through the wait the SCLD 2 registers already use. About 15 cells and 3 flip-flops (E), all in the machine clock. **`ts_sdram_port.v` is not touched.**

| Case | After this step |
|---|---|
| Write during any command but `FILL` | waits, then lands on top, as in the lab |
| Write while the screen watch sweeps, or while marked cells wait for a sweep | the sweep is done first, then the write lands on top |
| Write during a `FILL` | not held, as today: it can be painted over. The program waits for `$52` bit 7 = 0 |
| Read during a command | not changed: shows partial work. Reading a byte, changing it and writing it back still needs the `$52` wait |

**Why the write is lost today (V).** The lab draws a command at once, so a later write stays. On the board the write goes to the SDRAM at once and the command reaches those bytes afterwards. It is an order fault; no memory job is dropped. With the watch on, the write need not even meet a sweep: a stock write marks a cell, a video write goes into the same cell, and the sweep at the next frame paints over it.

**How long the CPU waits.** The wait follows the engine's real work (`run`), not the pace added after it, unless marked cells also wait: a sweep starts only when `busy` is 0.
- Whole-window scroll, mode 4: 92,000 to 98,000 ticks, 3.3 to 3.5 ms (V, bench). Mode 6 about twice that (E).
- A sweep of the whole screen: 5 to 11 ms (E, from the review's 150,000 to 300,000 clocks).
- A frame is 469,504 ticks. The test prints the longest wait.
- Cost: a program that writes elsewhere in video memory while a command runs no longer works in parallel with it. Results equal the lab's, time may not.

**Not chosen**
- **The port's `wdef`/`wr_wait`** (the handoff's suggestion). A memory wait does not pause the interrupt request, which lasts 256 ticks, so a longer wait can lose a `FRAMES` tick. At 1x it can end off the T-state grid and leaves the engine one memory slot a T-state. The SCLD 2 wait does all three correctly (V: `ts_contend` `pause`, `grid_end`, `sc_hold`).
- **Holding through a `FILL`:** up to 1.5 s on the bench (V).
- **Keeping the writes and repeating them after the command:** needs a block RAM (42 of 46 used), a replay path into the port and a rule for a full list.
- **Holding only for the picture's addresses:** commands also read and write other banks (the shapes), so it needs per-command ranges.

## What changes

**1. `fpga/rtl/scld2/scld2_engine.v`:** new output `fill_o = (cmd == 5'd12)`.

**2. `fpga/rtl/scld2/scld2_watch.v`:** new output `mark_o = hk_hit`.

**3. `fpga/rtl/scld2/scld2_conn.v`:** new input `vw_want`, new output register `vw_hold`.
```verilog
always @(posedge clk) vw_hold <= !rst && !(e_busy && fill_o) && (run || flush_wait || mark_o);
```
`u_watch`'s `demand` becomes `c_dem | vw_want`, so a held write starts the sweep at once. `FILL` comes first in the rule because a sweep cannot start while a `FILL` runs: marked cells would otherwise hold the CPU to its end.

**4. `fpga/rtl/board/ts_board_mem.v`:** new input `vw_hold`, new outputs `vw_wait` and `vw_want`. In front of the SDRAM port only:
```verilog
reg vh = 1'b0, vdef = 1'b0;                      // vh: this address is video memory and the engine is drawing; vdef: a write is kept back
wire vnew = ext_wr && vh;
always @(posedge clk_mach) begin
  vh <= mv && vw_hold;                           // PLANT_VW_LOST: vh <= 1'b0
  vdef <= !mrst && (vnew || (vdef && vh));
end
wire ext_wr_p = (ext_wr || vdef) && !vh;         // to the port, in place of ext_wr
assign vw_wait = vdef || (vnew && eff == 2'd3);  // 8x: the write's tick is also the T-state's last (as sc_wait in ts_gw)
assign vw_want = vdef;
```
`vh` may be a register because the address stands from T1 and the write is in T2, also at 8x (V: above 1x a read already uses the address in T1's first tick). In the `RAM_BRAM` variant tie `vw_wait` and `vw_want` to 0.

**5. `fpga/boards/tangnano20k/ts_top.v` and `fpga/sim/board/board_machine_top.v`, the same way:** join the three wires; the machine's `.sc_wait` becomes `sc_wait || spi_wait || vw_wait`. In the bench top also count the held writes and the longest wait, and print `VHOLD n max`.

**6. Tie `vw_want` to 0** where `scld2_conn` is used alone: `fpga/sim/scld2/spr_top.v`, `fpga/sim/scld2c/c2_top.v`, `fpga/figures/src/w_scld2c.v`.

## Why the data cannot be lost

1. **The write is kept.** While `vdef` is 1 the CPU stands in the write's T-state, so its address and data stand. The port gets one `ext_wr_p` tick, when `vh` has fallen.
2. **It lands after the command.** `run` falls only when the engine's last write job has been taken by the SDRAM side (`m_idle`, W1 review 1). The CPU's write is posted at least one tick later.
3. **A write before a command stays before it.** A posted CPU job goes ahead of the engine's jobs, as today.
4. **No gap at a command's start.** `run` rises on the edge that performs the `$52` write; `vh` follows two ticks later. The next instruction's write is further away than that at 8x.
5. **No gap at a mark.** `mark_o` is up one tick after the stock write, `vh` two ticks after that: three ticks, which is the distance of the two writes of one `PUSH` at 8x.
6. **It ends.** A held CPU makes no new marks and gives no command. The sweep starts when `busy` is 0 and clears the marks. A DMA that touches video memory holds the CPU itself, so no write waits behind it. A machine reset clears `vdef`.
7. **Mode 0 is untouched:** `run` and `flush_wait` are 0, so `ext_wr_p` is `ext_wr` in the same tick. 1x stays the stock machine.
8. **1x after a wait:** the write may start up to 12 SDRAM clocks later than normal, behind an engine job. It still ends before the next read (C). `late_cnt` must stay 0.

## Build order

1. The RTL above, lint, then the scenario `r4-lost` in `fpga/sim/trace/scenarios-scld2.mjs` and the part `lost` in `tests/fpga-scld2r4.mjs` and `tests/run.mjs`.
2. Run the units below, once each. Commit and push when they pass.
3. Release build, default placement. Then the docs, in one commit.

**The scenario, unit `fpga-scld2r4-lost`:** modes 2 and 4, each at 1x, 4x and 8x, against `core/scld2.js` (video memory, RAM, palette, pictures).
- A whole-window clear, a scroll and a large copy; right after each command, with no `$52` read, single writes and an `LDIR` into the first and last rows it changes. For the copy, also into source rows not yet read.
- Mode 2 with the watch on: a stock write, then at once a video write into the same cell; two quiet frames; compare. Also with a sweep already running.
- A `FILL` with a video write outside its area and off its maps (bank 56 up), then a `$52` read: bit 7 must still be 1, once without marks and once with marked cells waiting. This shows the CPU was not held.
- The test also requires: held writes above 0 at each speed, `late_cnt` 0, no late lines. It prints the longest wait; above one frame, report it.

**The planted fault:** `PLANT_VW_LOST` (`vh` stays 0) must be found by a difference in video memory.

**Units (F-228's list for this step, changed because the port file is not touched)**
- New: `fpga-scld2r4-lost`
- Memory: `fpga-board-mem fpga-board-memmix`
- Waits: `fpga-wait-jam-4x fpga-wait-jam-8x fpga-wait-scld-8x`
- SCLD 2: `fpga-scld2m-short fpga-scld2g-engine fpga-scld2c-join fpga-scld2m-join`
- Watch (its `demand` changes): `fpga-scld2r4-order fpga-scld2r4-watch`
- **Left out:** `fpga-board-tape fpga-board-sdram fpga-sdram fpga-buf-check fpga-buf-plants fpga-ebuf-check fpga-ebuf-plants`. They test the port, which does not change. If the builder has to change the port after all, they run too. List every other stale unit in `docs/STATUS.md` as not rerun.

## Size and timing

Today's release build (V): 9,851 of 10,368 slices (95.0%), 42 of 46 block RAM, setup slack 1.106 ns on `clk_sd`; `clk_mach` reaches 31.384 MHz against 28.223, about 3.6 ns to spare (C).
- **Size:** about 15 cells, 3 flip-flops, no block RAM, about 10 slices (E). Earlier SCLD 2 parts overran their estimates about twice.
- **`clk_sd`:** no register or gate of that clock changes. The risk is placement: at 95% full, any change moves the tight port paths. The F-233 paths are the first to look at.
- **`clk_mach`:** one more gate in front of the port's write, and at 8x one more term on the way to the CPU's clock enable, in the form `sc_wait` already has.
- **If the 8x term is the worst path:** make it a register set in T1 from T80's cycle kind (`cyc1` = 10, a write) with `mv && vw_hold`.
- **If a `clk_sd` path misses:** find the path and cut it, as in F-232 and F-233. Do not lower the speed.

## Docs, with the release build

- `fpga/DECISIONS.md`: F-234 (this design, why not the port, `FILL` left out, the unit list).
- `docs/ACCURACY.md` SC3: keep only the reads and the `FILL` case. SC20: a video write now makes a due sweep run first.
- `docs/LEAPNEXT_CHANGES.md`, a new row, and a message to the LeapNext session: "A CPU write to video memory waits while a drawing command other than `FILL` runs, so it is no longer drawn over. Nothing has to change. During a `FILL`, and before reading video memory, wait for `$52` bit 7 = 0 as now."
- `docs/HANDOFF_FPGA_NEXT.md` (remove the item), `docs/PI_HARDWARE.md`, one `docs/STATUS.md` line, "not tried on a Pi 400".

## Board check (later, with the owner's permission)

RAM load of the `--lean` debug build. One small machine code program as a `.tap`, rehearsed in the lab first, results read from the stock screen dump:
1. Mode 4, at 1x and at 8x, 100 rounds: clear the whole window, write 16 bytes into its last row at once, wait for `$52`, compare. It prints the number of wrong bytes: **0**.
2. The same program on the build now in flash, first: it should print more than 0. If it prints 0, the program does not show the fault and must be changed.
3. A `FILL` with a write outside its area: `$52` bit 7 is still 1 after the write.
4. LeapNext at 8x: a typed program with `MODE 4`, `PRINT` and a scroll looks as before; late-line count 0.
