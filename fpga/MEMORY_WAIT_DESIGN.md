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
1. **`rd_wait`** (machine clock): set at the edge that registers a CPU read of the SDRAM (`rq_rd`'s edge); cleared at the machine edge that sees `soon_tog` change.
2. **`soon_tog`** (SDRAM clock): toggles **6 SDRAM clocks after the go** of a CPU read job. The byte is in `rd_q` 10 clocks after the go (V), so a clock enable given in the next machine tick always finds it there (C).
3. **The hold** (`ts_contend`, beside `sw_wait`): above 1x, at the `c_last` of a memory read's RD row, the clock enable is withheld while `rd_wait` is 1, and given in the first tick where it is 0. **Whole ticks, not whole T-states.** It counts as a
   contention stop does (time passes, the frame request is **not** paused).
4. With the memory free, at 4x: request at clock 4, go at 5, `soon_tog` at 11, `rd_wait` clears at 12, clock enable at 16. **0 waits, today's exact timing** (C). At 8x the same rule gives 2 ticks (C). There is no table of cases.
5. **`rd_wait` is a register and joins the clock enable at the last level,** because the enable goes to every T80 flop.

### 3.2 Reads and writes pending
- Today one `c_pend` serves both, and a read arriving while a write is pending can be lost (V, `ts_sdram_port.v`: `if (cpu_go) c_pend <= 0` comes last). The slot rule made that impossible; the new rule does not. **Give the write its own pending bit and
  fields.** A pending write always goes before a pending read.
- A write stays posted at its `c_take`. If the previous write has not gone yet, the CPU is held in that T2 and the new write is posted when it has. A write must never be dropped or change order.

### 3.3 Who gets the memory above 1x
| Order | User | When |
|---|---|---|
| 1 | refresh, only when overdue by 512 clocks | any free clock |
| 2 | the display, **if the last job was the CPU's and a display word is waiting** (`yield`) | next job |
| 3 | the CPU (write, then read) | any free clock |
| 4 | DMA | as now |
| 5 | refresh (normal), only in its present slot, the fetch's first refresh row | slot |
| 6 | tape, display, engine | any free clock |

- **`yield` is the whole guarantee for the picture:** never two CPU jobs in a row while a display word waits. No "behind" counter and no early closing of slots. The study's trap (a late slot gives the T80 a wrong byte) is gone, because a late job now makes the CPU wait.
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
| Read miss above 1x | the whole word is written into the line on arrival |
| CPU write, any speed | goes to the SDRAM as always; **if the line is present, its byte is updated**. Not present: nothing |
| Read at 1x | the buffer is not used and not filled |
| Flush | a 32-tick sweep writes the empty tag: at every `mrst` and at every DMA go. The buffer is off (no hit, fill or update) until the sweep has ended, `hold_run` is 0 and no DMA job is pending |
| Bank-2 writes (`w2_wr`) | only outside RUN, and `mrst` follows (V, F-56, F-59). A bench assertion guards it |

### 3.6 8x (W3)
- `TOP` = 3; ceiling and `SPEED.TXT` accept 8; `f4_m` becomes "4x or 8x". A T-state is one tick, so `c_first`, `c_take` and `c_last` are the same tick: check every user of them (`F10_8X_PLAN.md`).
- F-104's early write and F-105's DMA tail are **not** needed: a late job makes the CPU wait. The model has the plain write at T2.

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
other row must be equal**. The waits have their own checks: 0 with free memory at 4x, and never more than 16 ticks (the model's longest is 12). `core/` is not changed.

**Stale check:** in the bench every buffer hit is compared with the true memory byte.

**Planted faults:** `soon_tog` 1 clock early and the hold ignored (wrong byte); a write dropped while one is pending; a read overtaking a write; `yield` stuck at 0 (late lines); overdue refresh off; a write not updating a present line; no flush at a DMA; video memory buffered; the tag without its bank bits.

**Scenarios that must be there:** `LDIR`, `PUSH`/`CALL` runs (write after write), `EX (SP),HL`, polling `$52` while the engine fills in mode 4, a 1,000-byte DMA in modes 2 and 4 at 4x, speed changes 1x to 4x to 1x during a picture line, interrupts counted over 300 frames.

## 6. If timing misses

It is normal work: find the path, fix it, build again. No seed hunting. In this order:
1. Register or duplicate the named signal (as F-180).
2. **The hit path:** start the SDRAM job on every read, hit or not. At 8x a free memory loses nothing by it (C: the job ends as the next can start).
3. **The byte path:** send the byte through `ram_r` first (`soon_tog` 4 clocks later). This removes the `rd_q`-to-T80 path that has been the hard one since F10. Costs little (S: 3.78-3.88x at 4x, 6.37-6.82x at 8x, with 192 words a line), but 4x is then no longer tick-exact in mode 0.
4. Three different changes measured and failed: write the case for a Fable review and ask the owner. Work that does not depend on it goes on.

**4x is never given up for 8x, and no step drops the board to 2x or 1x without the owner.**
