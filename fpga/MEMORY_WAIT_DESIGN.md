# The CPU may wait: one memory rule for 2x, 4x and 8x, with a 128-byte buffer (Opus, 2026-12-22)

Owner approved the rule and the buffer on 2026-12-22. This is the build brief for steps **W1, W2, W3**. It replaces the method in `SCLD2_SPEED_STUDY.md` section 4 (SP1) and the wait
and cache parts of `F10_8X_PLAN.md` and `F10_CACHED8X_PLAN.md`. The study's sections 7 (`$08`) and 9, and the 8x plan's other T-state rules, still hold.

Marks: **V** measured or read in the source; **C** worked out from V; **S** simulated with `fpga/model/memwait.mjs`; **I** estimate; **U** unknown. Nothing here is built. Not tried on a Pi 400.

## 1. The rule

- **1x: nothing changes, tick for tick,** in every mode.
- **Above 1x: same results, and the CPU may wait for memory.** The lab's timing is no longer the target there. Recorded as difference **SC19** (F-181). SC2 (SCLD 2 modes forced to 1x) ends.
- A tape playing and the slow door still give 1x.

## 2. Expected speed (S)

LeapNext's own benchmarks (build in `out/build`, 2026-12-22), speed against the same program at 1x. Seven ordinary programs; the ranges are lowest to highest.

| | Now (single words, modes 2 and 4) | With 192 words a line (mode 4 + sprites) | With 384 words a line, bursts of 4 (mode 6 + sprites, needs R3) |
|---|---|---|---|
| 4x, no buffer | 3.86-3.95x | not run | not run |
| **4x, 128-byte buffer** | **3.90-4.00x** | 3.88-3.97x | 3.89-3.98x |
| 8x, no buffer | 5.07-5.33x | not run | not run |
| **8x, 128-byte buffer** | **6.77-7.21x** | 6.63-7.09x | 6.68-7.13x |
| 8x, 256-byte buffer | 6.95-7.37x | not run | not run |

- The lab with no waits gives 3.91-4.02x and 7.59-8.03x on the same programs.
- Hit rate of the 128-byte buffer: 74% to 84% on these seven. 0 late picture lines in every run. Longest refresh gap 1,280 SDRAM clocks (limit 1,757).
- Scrolling text gains about 2x at either speed: the drawing engine sets its pace.
- **Not in the model:** the engine's own memory jobs, the DMA's, and the buffer flush at a DMA. The model is ours and has not been checked against hardware.

## 3. How it works

### 3.1 The wait (W1)
1. **`rd_wait`** (machine clock): set at the edge that registers a CPU read of the SDRAM (`rq_rd`'s edge); cleared **at 4x and 8x** at the machine edge that sees `soon_tog` change, **at 2x** at the edge that loads `ram_r`. The choice is a register latched with the read, and the same register drives `fast4`. *(corrected 2026-12-22, review)*
2. **`soon_tog`** (SDRAM clock): toggles **6 SDRAM clocks after the go** of a CPU read job. The byte is in `rd_q` 10 clocks after the go (V), so at 4x and 8x a clock enable given in the next machine tick always finds it there (C). At 2x the CPU takes `ram_r`, which loads at that same edge: too late, hence rule 1. *(corrected 2026-12-22, review)*
3. **The hold** (`ts_contend`, beside `sw_wait`): above 1x, at the `c_last` of a memory read's RD row, the clock enable is withheld while `rd_wait` is 1, and given in the first tick where it is 0. **Whole ticks, not whole T-states.** It counts as a
   contention stop does (time passes, the frame request is **not** paused). **Everything that takes the CPU's byte** (`fetch_take`, `read_take`: the snoop, the prefix state, the doors) is strobed in the tick that gives the clock enable, not at `c_last`. *(corrected 2026-12-22, review)*
4. With the memory free, at 4x: request at clock 4, go at 5, `soon_tog` at 11, `rd_wait` clears at 12, clock enable at 16. **0 waits, today's exact timing** (C). At 8x the same rule gives 2 ticks (C). There is no table of cases. At 2x: go at 6, `ram_r` at 20, take at 32, 0 waits. The first 4x read after a 1x T-state misses the fast go and may wait 1 tick (review, item 6: open). *(corrected 2026-12-22, review)*
5. **`rd_wait` is a register and joins the clock enable late, beside the contention rule and one level before the end,** because the enable goes to every T80 flop. *(corrected 2026-12-22, code review: the build of W1 moved it from the last level for timing; the result is the same)*

### 3.2 Reads and writes pending
- Today one `c_pend` serves both, and a read arriving while a write is pending can be lost (V, `ts_sdram_port.v`: `if (cpu_go) c_pend <= 0` comes last). The slot rule made that impossible; the new rule does not. **Give the write its own pending bit and
  fields.** A pending write always goes before a pending read.
- A write stays posted at its `c_take`. If the previous write has not gone yet, the CPU is held in that T2 and the new write is posted when it has. A write must never be dropped or change order.

### 3.3 Who gets the memory above 1x
| Order | User | When |
|---|---|---|
| 1 | refresh, only when overdue by 512 clocks | any free clock |
| 2 | the display, **if the last job was the CPU's or the DMA's and a display word is waiting** (`yield`) *(corrected 2026-12-22, review)* | next job |
| 3 | a CPU write, then the DMA, then a CPU read: **a read never passes a pending DMA job**, on the fast go too *(corrected 2026-12-22, review)* | CPU: any free clock; DMA: as now |
| 4 | (joined with 3) *(corrected 2026-12-22, review)* | |
| 5 | refresh (normal), only in its present slot, the fetch's first refresh row | slot |
| 6 | tape, display, engine | any free clock |

- **`yield` is the whole guarantee for the picture:** never two CPU or DMA jobs in a row while a display word waits *(corrected 2026-12-22, review)*. No "behind" counter and no early closing of slots. The study's trap (a late slot gives the T80 a wrong byte) is gone, because a late job now makes the CPU wait.
- **A DMA piece under 16 bytes never holds back an overdue refresh or a yielded display job;** otherwise nobody may go and the machine stops. *(corrected 2026-12-22, review)*
- **`mv_hold` stays on after a switch to mode 0** until the display's last fetch has ended and the movers are idle (a flop in place of `sc_mode != 0`, set by the mode or by `fbusy | want` of the fetch; `sc_d_req` falls one job too early). *(corrected 2026-12-22, review)*
- Refresh stays in its slot so that mode 0 at 2x and 4x is exactly today's machine while the engine is idle.
- **At 1x every slot rule stays as it is.** The change-over follows `fast_m`.
- **F-165 and F-180 stand:** each new condition (`yield`, overdue, "slot or any clock") is an SDRAM-clock register before the job choice; address, kind and owner selects get no wider.

### 3.4 SCLD 2 modes at speed
- `sc_1x` leaves `ts_speed`'s tape input. Keep a build parameter `SC_TOP` for the top speed in modes 1-4 (default: no cap). It is for finding faults, not a fallback to ship.
- `$08` reads the wanted speed (setting and ceiling, 0 only while a tape plays), study section 7. This ends SC18.

### 3.5 The 128-byte buffer (W2)
| Item | Choice |
|---|---|
| Size | 32 lines of 4 bytes (one SDRAM word), direct-mapped, LUT RAM, **0 block RAM** |
| Index, tag | address bits 6:2; tag = SDRAM bank and byte address bits 20:7 (16 bits) |
| Empty line | a tag the CPU can never read (bank 1, address bit 20 = 0). No valid bits |
| What it holds | CPU reads of SDRAM banks 0, 2 and 3. **Never video memory (bank 1)**: the engine and DMA write there. Block RAM reads need no buffer |
| Read hit | above 1x only: no SDRAM job. The byte loads `ram_r` at the end of T1's first tick, `fast4` stays 0 for that read, `rd_wait` is not set. No new input on the CPU's data bus |
| Read miss above 1x | the whole word is written into the line on arrival, if the buffer was on at the read's T1 and no flush has begun since *(corrected 2026-12-22, review)* |
| CPU write, any speed | goes to the SDRAM as always; **if the line is present, its byte is updated**. Not present: nothing |
| Read at 1x | the buffer is not used and not filled |
| Flush | a 32-tick sweep writes the empty tag: at every `mrst`, power-on included (LUT RAM starts at 0, a valid tag), and at every DMA go. The buffer is off (no hit, no fill) until the sweep has ended, `hold_run` is 0, **the movers are idle** and no DMA job is pending *(corrected 2026-12-22, review)*. **A present line is updated by a write all the same** (it must be: with the update tied to "on", old bytes are found) *(corrected 2026-12-23, W2 code review)* |
| Bank-2 writes (`w2_wr`) | only outside RUN, and `mrst` follows (V, F-56, F-59). A bench assertion guards it |

**As built (W2, 2026-12-23; bench only, not on the board, not tried on a Pi 400).** `ts_rdbuf` at the end of `fpga/rtl/board/ts_sdram_port.v`, as the table says, with these points:
- "Movers idle and no DMA job pending": no hit and no fill while `hold_run`, the movers' busy flag, the port's `d_busy` or a new job is high, seen one tick late (a register; a DMA's go has started the sweep by then).
- A write updates a present line whether the buffer is on or off (one tick after the port takes it); this is never less safe. A write posted before a fill lands cancels the fill. A fill never goes before the sweep.
- A boot port's write to bank 2 (`w2_wr`) also empties the buffer, so the bank-2 row does not depend on the reset that follows it.
- The fill's word crosses from the SDRAM side by a toggle and is written two machine edges after it arrives. **Check for W3:** that is before the next read can look at 2x and 4x; at 8x (one tick a T-state) it must be worked out again, as must a write's update one tick after its post.
- 24 RAM16, 156 LUT, 39 flip-flops, no block RAM (release build). Release build: 0 violations, worst slack 0.504 ns. The first build gave 0.241 ns on an old path (the SDRAM job's kind, through a multiplexer, to the data pins' registers); the write data now goes through a register of its own (`ts_sdram.v`, `wd_r`), same data at the pins.
- **Measured (bench, `fpga/sim/board/buf_speed.mjs`):** ten of LeapNext's benchmarks at 4x, their memory accesses replayed on the port: 3.98-4.00x, hit rate 73.2-79.9%, 0 late lines, longest wait 8 ticks, refresh gap 1,166. The model gives 3.97-4.00x on the same programs with the same hit rates to 0.3 points. The T80, the engine and the DMA are not in that measurement.
- **Checks:** `tests/fpga-buf.mjs` (directed and random traffic at the port at all four clock edges, seven planted faults); in every `fpga-wait` run, each byte the buffer gives compared with memory; `f10-wbuf` and `f10-wbuf4` (a byte read, overwritten by a DMA, read again) with the no-flush fault.
- Debug build: 0 violations, worst setup slack 0.924 ns (was 0.146 ns at W1; the short-piece flag now joins in the last logic level).

### 3.6 8x (W3)
- `TOP` = 3; ceiling and `SPEED.TXT` accept 8; `f4_m` becomes "4x or 8x". A T-state is one tick, so `c_first`, `c_take` and `c_last` are the same tick: check every user of them (`F10_8X_PLAN.md`).
- F-104's early write is **not** needed: a late job makes the CPU wait. The model has the plain write at T2. F-105's DMA tail is not needed **only** because a CPU read never passes a DMA job (3.3) and `mv_hold` applies in every mode at 8x. Above 1x in mode 0 it waits for what the movers have not yet issued to the port, not for a piece's last display-RAM byte, which lands at its own time one tick later (`mv_left`, W1; at 8x that margin must be checked again). *(corrected 2026-12-22, review; 2026-12-23, W1)*
- Four places fail when a T-state is one tick: contention's latched values, the start of the DMA hold, the SCLD 2 register read, and a deferred write. See `MEMORY_WAIT_DESIGN_REVIEW.md` section 4. *(corrected 2026-12-22, review)*

**From the W2 code review (`W2_CODE_REVIEW.md`, 2026-12-23), for W3's builder.** The reviewer ran W2's port at 8x with only item 1 changed: 0 wrong bytes (port bench only; items 3 to 6 are worked out, not all seen).
1. `ts_sdram_port.v`: every `eff == 2` test (`rf_f4`, `f4_m`) must be "2 or 3". Left as it is, 8x gives right bytes but by the slow 2x rule.
2. **The buffer has no spare tick left:** a fill is written in T3, a write's update too, and the next T1 reads both. Nothing in `ts_rdbuf` has to change, but **no register may be added to the fill or the update**.
3. **A deferred write** must hold the CPU in the same tick ("the write before has not gone"), not through the registered `wr_wait`.
4. **A CPU write can pass a DMA's last word** (worked out, not seen): only reads wait for a pending DMA job. With code outside the SDRAM no fetch comes between. At 8x the time from the hold's end to a write is about as long as the longest delay of that word. Hold the write, or the hold's end, while `d_busy`.
5. **The longest wait was 17 ticks** in the review's runs with display, tape and refresh; the checks allow 16. Work the limit out again.
6. **The DMA hold starts one T-state late** at 8x (known). The buffer is safe, since the sweep starts at the DMA's go; keep it so if the go moves.
7. **Benches to change:** `buf_bench.cpp` (speeds 0 to 2, the write's take tick), `buf_speed.mjs`, and `board_machine_top.v` (`wk_f4` is `eff == 2`).

**As built (W3, 2026-12-23). Every place that knows a speed code or L (= 8 >> code ticks a T-state), and what it does at 8x (code 3, L = 1):**

| Place | At 8x |
|---|---|
| `ts_speed.v` | the general rule already holds: every tick is `c_first`, `c_take` and `c_last` |
| `ts_top.v` TOP, `board_machine_top.v`, `machine_build.mjs`, `tests/fpga-f10-fit.mjs` | TOP = 3 |
| `ts_romctl` (ceiling), `ts_gw.v` `$09`, `ts_keyframe.v` 8C, the boot program's `SPEED.TXT` | already take 3 / "8" |
| `ts_contend.v` contention | `nstop` and the phase are the live values, not the latched ones (**changed**) |
| `ts_contend.v` DMA hold | starts in the go tick's own T-state (**changed**); window and tail follow L; the hold extension is as before |
| `ts_dma_mv.v` `left` | also waits for a piece's last display byte until the tick that writes it (**changed**): the hold can be up to 3 ticks longer than the lab's when the copy's target is display RAM |
| `ts_irq.v`, `ts_ports.v`, `ts_machine.v` strobes, `ts_doors.v` | follow `c_take` / events: no change |
| `ts_gw.v` SCLD 2 registers | a register answered at once still holds the CPU one tick (**changed**: `fast8`) |
| `ts_sdram_port.v` | the 4x rules are "4x or 8x" (**changed**); a deferred write holds the CPU in the same tick, and waits behind a DMA job that is waiting (**changed**) |
| `ts_rdbuf.v`, `ts_board_mem.v` | no change |
| Tape, slow doors | 1x, as at every speed |
| `fpga/sim/trace/js-trace.mjs` (the reference's writer) | at 8x the request stays on the row of the acknowledge's one tick (**changed**): the line as T80 takes it |
| Benches | `buf_bench.cpp`, `buf_speed.mjs` (`SPEED=8`), `machine_build.mjs` (`--speed 8`, `--ceil-flip`), `tests/fpga-wait.mjs` (8x parts; longest wait allowed 19 ticks) |

**Measured (W3, 2026-12-23, bench and release build; nothing on the board).** `SPEED=8 node fpga/sim/board/buf_speed.mjs`, ten of LeapNext's benchmarks: 6.90-7.18x, hit rate 73.3-80.4%, 0 late lines, longest wait 14 ticks in these, refresh gap 1,166 (the model: 6.90-7.18x). Longest wait seen with a jammed port: 17 ticks. Release build: worst setup slack 1.55 ns, 0 setup and hold violations, logic 12,411, block RAM 39.

**A limit of the trace benches at 8x:** where the bench takes a port byte or the interrupt from the JS rows, the rows are in step only as far as the waits are already in them, about one frame further for each of the three rounds. So at 8x (where free memory waits too) such a run is compared for 2 frames; longer runs read the keyboard in the HDL or check the program's own count. The interrupt is not replayed from such rows either: replayed INT rows lost almost half of f10-wint's interrupts at 8x (FRAMES 162 of 299, with no wrong value), so the unit uses the machine's own interrupt and checks FRAMES (299 of 300 at 4x and 8x).

## 4. Cost (I)

| Part | Cells | Block RAM |
|---|---|---|
| W1 | 60-120 | 0 |
| W2 (24 RAM16 = 144 cells by our count, compare, sweep) | 230-300 | 0 |
| W3 | 30-60 | 0 |
| **Together** | **320-480** | **0** |

Release is at 11,942 cells and 39 block RAM (V). The whole planned machine was about 14,890 (I), so with this about **15,200-15,400 (I)**. The largest build of ours that has placed and met timing is 15,164 (V).

## 5. Steps and what passes

**Order inside each step: units for the changed file, one release Gowin build, then the wider tests, then the board.** Place and route takes about 20 s (V); find timing trouble before the long tests.

| Step | Passes when |
|---|---|
| **W1** waits, turns, SCLD 2 modes at 2x and 4x, `$08` | every existing 1x, 2x and 4x unit in mode 0 passes **unchanged**; modes 1-4 at 2x and 4x end with the lab's pictures, records and memory; 0 late lines; refresh gap under 1,757; LeapNext boots and runs at 4x on the bench |
| **W2** buffer | the same, plus the stale check below at 0; the bench's speed is within 5% of section 2 or the difference is explained |
| **W3** 8x | the same at 8x; board checks at 1x, 2x, 4x and 8x; LeapNext at 8x on a monitor |

Timing for each release build: worst setup slack at least 0.3 ns, 0 hold violations.

**The reference stays exact although waits vary: waits are an input.** The bench records the wait ticks of every CPU access; the JS machine is run with those ticks added (wrap `bus.cpuBus.fetch/read/write`, as `tests/fpga-f10-fit.mjs` does), and **every
other row must be equal**. The waits have their own checks: 0 with free memory at 4x, and never more than 16 ticks (the model's longest is 12). `core/` is not changed. Each wait is also compared with the value worked out from its job's go clock, and a run with random delays of the CPU's jobs is required at 2x and 4x. *(corrected 2026-12-22, review)*

**Stale check:** in the bench every buffer hit is compared with the true memory byte.

**Planted faults:** `soon_tog` 1 clock early and the hold ignored (wrong byte); a write dropped while one is pending; a read overtaking a write; `yield` stuck at 0 (late lines); overdue refresh off; a write not updating a present line; no flush at a DMA; video memory buffered; the tag without its bank bits. Added *(corrected 2026-12-22, review)*: 2x cleared on `soon_tog`; take strobes at `c_last`; a short DMA piece blocking an overdue refresh; a read overtaking a DMA write; `mv_hold` off after a switch to mode 0; (W2) a fill after a flush, the buffer on while the movers are busy, no sweep at power-on; (W3) each one-tick item.

**Scenarios that must be there:** `LDIR`, `PUSH`/`CALL` runs (write after write), `EX (SP),HL`, polling `$52` while the engine fills in mode 4, a 1,000-byte DMA in modes 2 and 4 at 4x, speed changes 1x to 4x to 1x during a picture line, interrupts counted over 300 frames. Added *(corrected 2026-12-22, review)*: a 4,096-byte fill and a display RAM to added memory DMA in mode 4 at 4x; a DMA whose last word is the next instruction; mode 4 to 0 and a DMA at once; a DMA under 16 bytes with the refresh overdue.

## 6. If timing misses

It is normal work: find the path, fix it, build again. No seed hunting. In this order:
1. Register or duplicate the named signal (as F-180).
2. **The hit path:** start the SDRAM job on every read, hit or not. At 8x a free memory loses nothing by it (C: the job ends as the next can start).
3. **The byte path:** send the byte through `ram_r` first (`soon_tog` 4 clocks later). This removes the `rd_q`-to-T80 path that has been the hard one since F10. Costs little (S: 3.78-3.88x at 4x, 6.37-6.82x at 8x, with 192 words a line), but 4x is then no longer tick-exact in mode 0.
4. Three different changes measured and failed: write the case for a Fable review and ask the owner. Work that does not depend on it goes on.

**4x is never given up for 8x, and no step drops the board to 2x or 1x without the owner.**
