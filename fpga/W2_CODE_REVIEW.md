# Review of the W2 code: the 128-byte read buffer (2026-12-23)

Reviewed: the uncommitted change on top of e9714f5. Marks: **V** run or read in the source or a report; **C** worked out from V; **U** unknown. "port" is `fpga/rtl/board/ts_sdram_port.v`. Nothing here was tried on the board or on a Pi 400. No source file was changed.

**Result: no fault found in the design.** The CPU never got an old or wrong byte from the buffer, and the pins do exactly what W1's did. The findings are about the tests and texts: 1 medium, 4 low.

My bench: W1's port and controller (from e9714f5) and W2's on the same inputs, each with its own SDRAM model, all outputs and pins compared at every SDRAM clock; beside them the bench's own copy of the memory. Random CPU traffic, DMA, display, engine and tape together, resets at any tick of an access, all four clock edges.

## Medium

### 1. No whole-machine test notices that the DMA does not empty the buffer
Where: `tests/fpga-wait.mjs:32` (`staleCheck`), `fpga/sim/trace/scenarios-f10.mjs:92` (`f10-wdma`), `tests/fpga-buf.mjs`.

- I built the machine bench with `PLANT_BUF_NOFLUSH` and ran 18 DMA and check programs at 4x (`f10-wcheck`, `f10-wdma`, `f10-wdmad` and the 15 of `fpga-spd`'s DMA group): **0 stale bytes in all of them** (V). None reads a byte, lets a DMA write it, and reads it again while the line is still held. I looked at the stale count and the programs' own counts, not at the JS rows. The SCLD 2 runs were not tried with this fault.
- The planted faults run only at the port, where the bench itself drives `go_dma` and `mv_busy`. So a wrong connection of `dma_go` in `board_machine_top.v` or `ts_top.v` would pass every test. Both are connected right (V, read).
- No machine run demands any hits either: a buffer that is always off passes with "hits 0, stale 0" (V, read).

Fix:
1. Add a program at 2x and 4x: read a target byte twice, start a 16-byte DMA onto it from one of two sources in turn, read it again, compare. The target's line must not share an index with the code around the go. I ran one like it (V):

| Bench | Speed | Stale bytes | Wrong values counted by the program |
|---|---|---|---|
| as built | 2x | 0 | 0 in 332 rounds |
| as built | 4x | 0 | 0 in 648 rounds |
| `PLANT_BUF_NOFLUSH` | 2x | 307 | 50 in 306 rounds |
| `PLANT_BUF_NOFLUSH` | 4x | 600 | 88 in 600 rounds |

2. Run `PLANT_BUF_NOFLUSH` on it in `fpga-wait`.
3. Fail `core-2x` and `core-4x` if `f10-wcheck` has no hits (it has 65,687 and 131,401 now, V).

**Fixed (2026-12-23).** `f10-wbuf` (`fpga/sim/trace/scenarios-f10.mjs`) in `fpga-wait` `core-2x` and `core-4x`: 0 wrong and equal to JS as built (510 and 994 rounds); `PLANT_BUF_NOFLUSH` found at 2x (214 wrong, 470 stale) and 4x (153 wrong, 921 stale). Minimum hits demanded: `f10-wcheck` 30,000, `f10-wbuf` 100, the SCLD 2 runs together 10,000.
SCLD 2: the 16 existing programs, run at 4x with the fault, show 0 stale bytes and are equal to JS (none reads a DMA's target while its line is held), so they cannot find it. `f10-wbuf4` (the same program in mode 4) was added to `plants`: clean 0 wrong in 957 rounds; with the fault 56 wrong, 824 stale.

## Low

### 2. The buffer's bench runs at one clock edge only
Where: `fpga/sim/board/buf_bench.cpp:195`: `TwoClock<Vtop>(m, 0, 0)`.

`harness.h` says every bench that crosses a clock runs at more than one `mach_edge`. The fill crosses a clock. Mine ran at all four with 0 wrong (V), so this is a gap, not a fault. Fix: take the edge as an argument; give the three seeds edges 0, 1 and 2 or 3.

**Fixed (2026-12-23).** The bench takes the edge as an argument; `fpga-buf check` runs four seeds, one at each edge: 0 wrong, 0 stale, no SDRAM rule broken.

### 3. Several guards cannot be shown to work, and the text does not say so
Where: port 74, 138, 407, 419, 432.

| Guard | Taken out alone | Why |
|---|---|---|
| `fp` cleared at a flush (419) | 0 wrong in both benches (V) | the next two do the same |
| `!flush && !sweeping` in `fill` (407) | 0 wrong (V) | as above |
| both of these together | 0 wrong (V) | the sweep goes before a fill (432) |
| `post` cancels a fill (407, 419), one or both | 0 wrong (V) | never happened in any run with resets of 40 ticks or more (V): the fill lands before the CPU's next access |
| `hold_run`, `d_busy`, `d_rd`, `d_wr` in `busy` (74), all four | 0 wrong (V) | `mv_busy` covers the DMA, and a read never passes a pending DMA job |
| `infl <= 0` at a hit (138) | 0 wrong (V) | nothing is in flight at a hit |

- `PLANT_BUF_LATEFILL` takes out **three** guards, not two: any one of the three is enough. The case itself is met (a fill arriving in the tick of a flush: 70 to 93 times a run in mine, V), so the fault is a real test of the three together.
- All are cheap and safe. Keep them. Fix: say in the comments at 407 and 74 that they are spare guards, and which one the tests can show (`mv_busy`: yes).

**Fixed (2026-12-23).** Comments at the `rbuf` instance (the `busy` terms, `infl`) and at "the line being filled" in `ts_sdram_port.v`; `PLANT_BUF_LATEFILL`'s text says three guards. Comments only.

### 4. A text that contradicts the build
`fpga/MEMORY_WAIT_DESIGN.md:78` still says "no hit, fill **or update**" while the buffer is off. The build updates a present line always, and must: with the update tied to "on", the builder's bench and mine both find old bytes (V). Fix: correct the table row and mark it, as the other corrections are.

**Fixed (2026-12-23).** The table's "Flush" row corrected and marked.

### 5. `docs/STATUS.md` has no line for W2 yet
The project's rule is one line a part. Add it with the commit.

**Open: the coordinator writes it.**

## The questions

**1. Can the CPU get an old or wrong byte? Not found.**

| Run | Reads | Hits | Wrong |
|---|---|---|---|
| W2 at 1x, 2x and 4x mixed, 5 seeds, 3,200 to 3,300 resets in each of four and none in the fifth | 1.38 million | 242,658 | 0 |
| Same RTL at 8x and the other speeds (see W3), 7 seeds | 1.45 million | 341,816 | 0 |

- *Writers.* CPU and deferred CPU writes update the line one tick after the port takes them, at any speed. The DMA writes banks 0 and 3 only; its go empties the buffer. Boot program and serial loader write bank 2 through `w2_wr`, which empties it. Tape, display and engine use bank 1 only, never held (V, read).
- *`mem_forget`* changes the mapping, not the memory; the tags are physical addresses, so nothing needs emptying (C).
- *Line being filled.* The fill is written before the end of the first tick after the take, so the next read finds it (C). A write in the ticks around a fill cannot leave an old byte: before the fill it cancels it, after it finds the line present (C).
- *Sweep.* A DMA go or reset inside a sweep starts it again. The movers start a few ticks after the go, inside the 32 (V, read).
- *LUT RAM.* Read without a clock, written at the edge: old value before it, new after. No access depends on more than that, so chip and simulator agree (C).
- *Very short resets.* With resets of 1 to 4 ticks W1's code and W2's both gave a few wrong bytes, never from a hit: the old read job was still running (V). The machine's resets last 1 ms, so this cannot happen there.

**2. The machine.**
- A hit loads `ram_r` at the end of T1's first tick and `fast4` is 0, so T80, the snoop and the doors all take the ordinary path, with the gateway's patch in it (V, read). The take is still `row_end`; no wait is set.
- An interrupt acknowledge reads no memory; IM 2 vectors are ordinary reads. A contention stop in T1 leaves the byte standing (C).
- `yield` looks at the last job. Fewer CPU jobs can only give the display more turns (C). Late lines in modes 1 to 4: left to the big run.
- **1x is untouched:** `hit` is 0 at 1x (V, read), and two runs at 1x beside W1's code, 276,000 reads with DMA, tape, display, engine and resets, had 0 differences in any output or pin (V).
- With hits switched off in a copy, W2 equals W1 at **every** speed: 0 differences in three mixed runs of 276,000 reads each (V). So the buffer is the only change in behaviour.

**3. `ts_sdram.v`: the same at the pins, clock for clock.**
- The job's data stands from the go on; `wd_r` has it two clocks later, and `dq_o` loads it at clock 4 as before (C). `dq_oen` and `dqm` are not changed.
- Command, address, bank, mask, output enable, and the data whenever we drive: 0 differences in the runs of question 2. In one of those mixed runs: 122,232 writes after a write, 190,055 reads after a write, 11,854 refreshes after a write (V).
- We drive only in the clock of a WRITE command. The nearest our drive came to the chip's, counting one clock for its turn-off, was **8 clocks** (V). One clock at the start of each run differs from this, in W1 as well: the enable has no start value (F-15).
- All 117 SDRAM pin registers are in the I/O cells, `dq_o` 32 of 32 (V, `iobcheck.mjs` on this build).
- The 0.504 ns path, `at4` to `dq_oen`, is a true single-clock path: `clk_sd` rising to the next rising edge, 8.858 ns, one LUT and wire, no exception in the report. No constraint is missing inside the chip; the pins have none by decision F-15 (V).

**4. `dmode_s`: no difference in any case.** It joins one *logic level* later, not one clock later. The expression is the same (C), and short DMA pieces were in the runs with 0 differences (V).

**5. The tests.**
- The seven faults do what their names say and the directed cases find each (V, read; guards taken out one by one above). Limits: findings 1 to 3.
- The port bench's check is independent: its own memory, compared at the CPU's take.
- The machine's stale check is **partly** independent. It compares with the chip model, but takes address, bank and "a write was posted" from the port, and looks at the buffer's output, not at what the CPU takes. A wrong address would hide from it; the comparison with the JS rows covers that where a run has it.

## For W3 (8x, a T-state of one tick)

I ran this port at 8x with only item 1 changed: 0 wrong (V, port bench only).

1. **port 118 and 122:** `eff == 2` must become "2 or 3" for `rf_f4` and `f4_m`. Left as it is, 8x gives right bytes but by the slow 2x rule.
2. **No spare tick left** (C): a fill is written in T3, a write's update too, and the next T1 reads both. Nothing in `ts_rdbuf` has to change, but no register may be added to the fill or the update.
3. **A deferred write** must hold the CPU in the same tick ("the write before has not gone"), not through the registered `wr_wait`. My bench did it that way.
4. **A CPU write can pass a DMA's last word** (C, not seen): only reads wait for a pending DMA job. With code outside the SDRAM no fetch comes between. At 8x the time from the hold's end to a write is about as long as the longest delay of that word. Hold the write, or the hold's end, while `d_busy`.
5. **The longest wait was 17 ticks** in my runs with display, tape and refresh; the checks allow 16. Work the limit out again.
6. **The DMA hold starts one T-state late** at 8x (known). The buffer is safe, since the sweep starts at the go; keep it so if the go moves.
7. **Benches:** `buf_bench.cpp` (speeds 0 to 2, the write's take tick), `buf_speed.mjs`, and `board_machine_top.v:282` (`wk_f4` is `eff == 2`).

*The list is now in `MEMORY_WAIT_DESIGN.md` 3.6 (2026-12-23).*

## Verdict

W2 can be committed after finding 1's test is added and passes, the small fixes 2 to 5, and the big run. No change to the RTL's logic is needed, so no new Gowin build (comments only).
