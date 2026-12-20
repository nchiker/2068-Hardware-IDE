# F10 part 9 (optional): 8x with memory waits on the Tang Nano 20K, the plan

Written 2026-12-20 by a fresh Opus designer, at the owner's request ("cost 8x with waits"; the owner's reasoning, relayed by the orchestrator: 8x with
waits is still far faster than stock, so it is an improvement worth having; the waits are a recorded rule and the simulator follows). **This is a plan,
not a rewrite of `fpga/F10_BRIEF.md`**, which F10's builder is working from (parts 0-8, 1x/2x/4x). Decisions **F-103 to F-108** in `fpga/DECISIONS.md`.
No HDL was written, nothing was built or run, the board was not touched, nothing in `core/` was changed.

Read for this: `fpga/F10_BRIEF.md`, `fpga/F10_BRIEF_REVIEW.md`, F-36, F-37, F-46, F-66, F-79, F-92, F-94 to F-102, `fpga/figures/nextnano.md`,
`fpga/NEXTNANO_METHODS.md`, `fpga/PLAN.md` section 8, `fpga/figures/budget-by-module.md` (F7, F8, F9 rows), `fpga/rtl/board/ts_sdram_port.v` and
`ts_sdram.v` (headers), `core/bus.js`, `clock.js`, `contention.js`, `dma.js`, `machine.js`, `z80.js` (`irq`, `step`), `config.js`, `docs/OWNER_QUESTIONS.md`,
and NextNano's source (read only, nothing run): `source/sdram/ram_wrapper.sv` lines 1-140 and 440-720, `source/zxnext.vhd` lines 1825-1880, 2037,
3470-3495, 1660-1690.

Marks as the F10 brief: **V** measured or read in the file named; **C** arithmetic on V figures; **I** our choice or an estimate; **U** unknown. By F-66
nothing marked I here is a fit claim.

## 0. Verdict (short)
- **Worth building, by the owner's standard.** With 2 wait ticks on every memory read, 8x runs code at **5.0x to 6.8x stock** instruction by instruction
  (C, section 8), about **5.5x on typical code** (I). That is about 1.4 times the board's exact 4x. It costs an estimated **35 to 110 cells (I)** and no
  block RAM. It needs **no new clock**, and its reads reuse the two 4x paths F10 is building (`rd_q` into T80, the fast go).
- **Exact against a stated rule, not approximate.** The waits are a fixed rule: W = 2 ticks on every memory read at 8x, plus 8 ticks at the end of a DMA
  hold at 8x. Nothing depends on what the SDRAM happens to be doing, as it does in NextNano. The hardware is designed so that the rule always holds
  (section 3). So the trace compare stays exact against a reference that applies the same rule. The simulator then takes the same rule (a later `core/`
  step). Until it does, the lab's 8x and the board's 8x differ: **D-F10-4**, recorded.
- **Risks:** the SDRAM schedule at 8x has no spare clocks in three places (section 3). It adds two new one-SDRAM-clock paths. It depends on F10's 4x paths
  passing. And SCLD 2 cannot later share the SDRAM at 8x without raising W. Section 9 covers each.

## 1. How NextNano does 8x (V, its source) and what we take from it
- **Its CPU runs at `clk_28` with a clock enable every clock** (`zxnext.vhd` 1858-1860: `cpu_speed_r = "11"` gives `cpu_cen <= '1'`). Its machine clock is
  28.125 MHz and its "clk_140" is really 112.5 MHz (V, `figures/nextnano.md`). So its 28 MHz is our 8x tick, one machine clock.
- **Its waits:**
  - Every memory read at 28 MHz pulls WAIT for a clock (`sram_wait_n <= '0'` when `sram_req_t` or `cpu_bank5_sched`, `cpu_rd_n = '0'`,
    `cpu_speed_r = "11"`, lines 3480-3486). This includes block-RAM bank 5.
  - The SDRAM front end then holds `RAM_A_WAIT` until a response toggle comes back through two-flop synchronisers (`ram_wrapper.sv` 466-532).
  - A cache hit answers in the same fast clock the request is seen. A miss goes to the SDRAM. A due refresh can make the CPU wait (line 687).
  - **So its waits vary.** Nobody compares it to a model clock by clock.
- **Contention is off above 3.5 MHz** (`i_contention_en`, line 4846). Ours stays on at every speed, because JS keeps it (`contention.js`, V).
- **We take:** the clock enable every machine clock; one rule for every read (bank 5 waits too); the tick at 28 MHz-class with the SDRAM clock at 4 x.
- **We do not take:**
  - Variable waits. Our trace compare needs a rule the simulator can state, and a cache adds cells. NextNano's controller is 571 cells (V).
  - Half-cycle paths. NextNano's worst `clk_28` path is captured on the falling edge (V, `figures/nextnano.md`); our rule stays "no half-cycle paths".

## 2. The waits, exactly, and where they land
**The rule (F-103):** while the speed in effect is 8x, every memory read cycle gets **W = 2** extra ticks. W is drawn as a stop after T1, after any
contention stop on that T1. The memory read cycles are:
- the opcode fetch (M1), including prefix bytes and a halted CPU's repeated fetch;
- the operand and data reads;
- the IM 2 vector reads.

Nothing else waits. At 1x, 2x and 4x, W = 0. **The rule is uniform by address:** reads from block RAM wait too (Classic's ROM, the display RAM). So it is
one rule for every ROM set, every form, and every memory map (section 9, owner question B, has the alternative).

| Where | At 8x | Cycle-exact against the rule? | Why (marks) |
|---|---|---|---|
| Opcode fetch (incl. prefixes, HALT's fetch at PC) | T1, W stop, T2 (T80 takes at T2's clock enable), T3, T4 | yes | JS `fetch` is called for each M1 and for a halted CPU (`z80.js` `step`, V); T80 shows `Cyc1` = fetch in T1 (patch 0003, F-97) |
| Operand / data read | T1, W stop, T2, T3 | yes | JS `read`; `Cyc1` = read |
| IM 2 vector read (2 bytes) | as a read | yes | JS `irq()` reads the vector with `read16` (`z80.js` 1006, V); T80's vector reads show `Cyc1` = read (the review's `int-mix` check) |
| Memory write | no wait (posted) | yes | section 3: a write's SDRAM job fits inside its own 3 ticks |
| Internal T-states (`idle`), port cycles, the interrupt acknowledge (7 T) | no wait | yes | no memory read; `ack()` is `pass(7)` (V); T80's acknowledge M1 shows `Cyc1` = 00 |
| Contention on a delayed read | stop = (8·d − p) + W after T1 | yes | JS `waitTicks` is d·8 − (since & 7) at the access's start (V). W is added after it, so d is unchanged. **New at 8x: p takes every value 0-7** (2x and 4x produce only multiples of L), so F10's `8d − p` subtractor sees odd p for the first time |
| Refresh collision | none: refresh goes only in the M1's free 12 clocks at 8x | yes | section 3 (C) |
| The DMA stall | JS stall to `ceil8(t0 + 4n)` **+ 8** when the go's R2 runs at 8x (F-105); `pause` covers `[t0, S + 8)` | yes | the 8 ticks let the movers' last job finish before the CPU's next read (section 3, C/I) |
| Tape and sound pacing | the tape forces 1x (D-F10-3 unchanged); the slow door runs tagged routines at 1x, where W = 0 | yes | `bus.js` `applyClock`, `retag` (V) |
| The frame interrupt | F-96's tick count unchanged; waits only make instructions longer | yes | `requestUntil = end + 256 + waited` (V); T80 samples INT at the last clock enable |
| The slow door | 1x entry from 8x: 8 + ((8 − ph) mod 8) ticks, as at 2x/4x (any ph now) | yes | `setDiv` (V) |
| Picture (D-F10-1) | at L = 1 every display write shows one group early (W ≤ 8g + 15) | masked as at 4x: the write's group and the one before | F-100 arithmetic with L = 1 (C) |
| Sound (D-F10-2) | AY and speaker writes may move by one AY clock | as at 4x | F-100 |
| SCLD 2 / video reads | none in F10: the picture reads the display block RAM through its own port, which has no SDRAM traffic | n/a | F-45 (V). SCLD 2 later: section 9, risk 4 |
| **Lab against board (D-F10-4)** | the lab's 8x has no memory waits until the `core/` step S8 (section 4) | **a difference between forms**, not inside the compare | the reference applies the rule from outside `core/`, so the compare masks nothing |

**Placement inside the call.** The real Z80 puts its wait states after T2 (Tw). We put W after T1, as F-25 puts contention. For JS only the call's total
counts (F-25's argument, C), so either place gives the same timing. After T1 is the right place for us for three reasons:
- the HDL uses one mechanism for both kinds of stop (`ts_contend`'s tick hold);
- T2 stays the T-state whose clock enable takes the byte, so F10's `read_take` at T2's take tick needs no change;
- the JS tick writer draws W as STOP ticks after T1, behind any contention stop.

## 3. The 8x SDRAM schedule: why W = 2 always holds (C, on the F-46 port and F10's 4x path)
Clocks are SDRAM clocks counted from the machine edge that starts T1 (c0). There are 4 per tick, related 4:1 (F-37, V on the board). The engine runs one
12-clock job at a time. A read's data is in `rdata` at go + 9 and in `rd_q` at go + 10 (V, `ts_sdram.v` header and F-97).

- **Read or fetch:** T1 is c0-c4, the W stop c4-c12, T2 c12-c16, and T80 takes at c16.
  - The request is registered at c4 (T1's first tick, F-97) and the fast go is at c5. The byte is in `rd_q` at c15, and T80 takes it from `rd_q` at c16.
  - This is exactly F10's 4x path: at 4x, T1 + T2 are also c0-c16. **8x adds no new read path** (C).
  - The job runs c5-c17.
- **M1:** T3 c16-c20, T4 c20-c24. The next T1 is at c24 or later, so its go is at c29 or later. **The hole c17-c29 is exactly one 12-clock job.**
  - At 8x the refresh slot is raised in the M1's T1 (known from `Cyc1`). The refresh then goes the clock the fetch's job ends (c17) and is done at c29.
  - If no refresh is due, the second user (tape) may take the hole.
- **3T read:** the next T1 is at c20, its go at c25. The hole is 8 clocks, so nothing else goes there.
- **Write (no wait, 3 ticks = 12 clocks):** at 8x the write is requested in T1 like a read (`Cyc1` = write) and goes at c5 by the fast go. The engine takes
  the byte for the WRITE command at job clock 4 (c9) from `wd_m`, which the machine registered at c8 (T80's `DO` is valid from c4, V `T80.vhd` 921-925).
  The job runs c5-c17. The next T1 is at c12, its request at c16, and the go at c17, when the engine is idle again. **No spare clock.**
  - Without the early write, a read right after a write would go at c22. Its byte would land at c32, against a take at c28, which needs W = 3 (C). That is
    the reason for F-104's write rule.
- **Induction (C):** every M-cycle at 8x lasts at least 3 ticks, which is 12 clocks, one job. So if each CPU job goes at its T1 + 5, the next one can too.
  Refresh and the tape take only M1 holes, DMA holds and reset (F10's stop-tick slot rule (b) is **not used at 8x**). So no CPU job at 8x ever waits.
  - The bench asserts this directly with a bench-only `go_late` count: every 8x CPU job goes at T1 + 5. It also asserts `late_cnt` 0.
- **Refresh rate (C):** an M1 comes at least every 23 T-states. At 8x with waits that is under 31 ticks, about 124 clocks, against REFI 640 and F-34's
  1,757. While the CPU is held (DMA, reset), F9's rule (c) gives every tick.
- **DMA (C on F-98's figures, which are themselves C/I):** at 8x the `OUT` ends at S + 3 (L = 1), so the CPU's next read job would go at about
  t0 + 4n + 4.25 ticks. The movers' last job ends at about t0 + 4n + 5.25 (F-98's 1-byte case at 4x is t0 + 9.25). That is about 1 tick short.
  - With F-105's tail, S becomes S + 8, and the CPU's go comes at t0 + 4n + 12.25 or later: about 6 ticks of margin. The bench checks every phase of t0.
  - Display bytes land at t0 + 8 + 4k (F-98's D_s), all before the `OUT` ends.
- **Speed changes:** 8x to 1x is the 1x entry, and the engine is long idle by then. 1x to 8x happens only at an instruction boundary (the slow door at
  T1, the tape at T1) or at R2 of the `OUT` (`$08`), which has no memory job. The last 1x job is over long before an 8x go (C, section 2.2 of the brief).

## 4. The simulator side, and how the tests stay honest
**Order (F-106): the hardware first, against a reference that applies the rule from outside `core/`; the simulator follows in a later step.** This is
a deliberate exception to `PLAN.md` 8's order ("the simulator change comes first"), for three reasons:
1. `core/` is closed tonight (runbook).
2. W is fixed by the hardware's measured timing. It is 2 if part 9b's two new paths pass, else 3 (F-107). Changing the simulator first could mean changing
   it twice.
3. The compare stays exact meanwhile. `core/bus.js` looks `cpuBus` up at call time "so a test may wrap one" (V, line 195). So the F10 fit can apply the
   rule from outside: wrap `bus.cpuBus.fetch` and `read` to add W ticks when `bus.clockDiv === 1`, and wrap `bus.stall` to add 8 then. In the F10 fit
   only the DMA calls `stall`; the video is `null`.

The constants live in one place, `tests/fpga-f10-fit.mjs` (`EIGHT_X = { readWait: 2, dmaTail: 8 }`). The RTL types its own copies as Verilog
parameters, and a unit checks that they are equal, the way F8's door list is checked (independence: compared, never imported).

**What the compare masks:** nothing new. D-F10-1 and D-F10-2 are as at 4x. D-F10-4 is between the lab and the board, not inside any compare.
**Publishing:** recommended rule (the owner decides publishing): no bitstream with 8x is published before S8. Otherwise the published lab and the
published board would run different 8x machines.

**The `core/` step S8 (a later step: a Sonnet builder, its own tests, one Opus review):**
- `core/clock.js`: `MEM_WAIT = { 1: 0, 2: 0, 4: 0, 8: 2 }` (ticks per memory read) and `DMA_TAIL_8X = 8`.
- `core/bus.js`: `setDiv` also sets `memWait`. `fetch` and `read` add `memWait` after the contention wait, before the T-states. `write`, `idle`, `in`, `out`
  and `ack` are unchanged. The cost is one add per read (the Pi 400 is not hurt; it does less work per frame at 8x).
- `core/dma.js` line 102: `stall(ceil8(start + n·4) + (bus.clockDiv === 1 ? DMA_TAIL_8X : 0))`.
- `core/config.js` `speedLabel`: 8x becomes "8× · 28.224 MHz, memory waits" (the clock is still 8x; the work done is about 5.5x).
- **Tests that pin 8x figures and will change (V, grep):**
  - `tests/dma.mjs` 194-203 (the `OUT` end at 8x, 419 ticks, gains 8);
  - `tests/demos.mjs` 282-283 (the speed demo's 1x/8x ratio must stay between 5 and 11: a read-heavy loop can come near 5, so check it);
  - `tests/added.mjs` 225-226 (video fill at 8x);
  - `tests/demos-page.mjs` 115;
  - `tests/commands-more.mjs` 274 (boots at 8x, unchanged).
  - `programs` and `rom-compare` run at 1x and are unaffected.
- **Docs:** `docs/HARDWARE_CONTROL.md` (CPU speed: 8x waits 2 ticks per memory read; the DMA's tail), `docs/ACCURACY.md` (the 8x waits: I, our choice; no
  such machine exists), `docs/PI_HARDWARE.md` (three forms: the Pi's 8x now matches the board's; not tried on a Pi 400), and the FPGA note.
- **Then:** the wrapper in `tests/fpga-f10-fit.mjs` is deleted (replaced code goes in the same step). Unit `fpga-8x-rule` then checks that `core/`'s
  constants equal the RTL's parameters, and the trace units run once against `core/` directly.

**Before or after the board?** 8x is built and passes its board checks **before** S8. S8 waits for part 9's measured W, so the simulator changes once.

## 5. Cells, block RAM, timing (F-79 parts list, F-107)
All estimates are I. The baseline for part 9 is F10's final median (three stamps, F-66). The F9 row is 11,270 (V).

| Module | Adders (width) | Registers | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `ts_speed`: e = 3 (L = 1; `c_first` = `c_take` = `c_last`), `TOP` = 3 | none new | 0 | none | none | 5 to 15 | **30** |
| `ts_contend`: a memory-wait row (T1 of `Cyc1` fetch/read at e = 3) and w = (point ? 8d − p : 0) + `MW` | a 2-bit constant into the 6-bit w (or folded into the subtractor) | 0 | none | none | 10 to 25 | **40** |
| DMA tail (the hold's third state ends at S + 2L − 1 + 8 at 8x; the counter reused) | none new | 0 to 1 | none | none | 5 to 15 | **25** |
| SDRAM port and engine: write requested in T1 and `rq_wr` in the fast go; the write byte from `wd_m` at job clock 4; the refresh slot from the M1's T1 at 8x; slot rule (b) off at 8x | none | 1 to 2 | none | none | 15 to 40 | **60** |
| `ts_romctl`, `ts_gw`, `ts_keyframe`: `TOP` 3 in the clamps; `$09` reads 3 | none | 0 | none | none | 0 to 10 | **15** |
| `ts_report`: nothing (the E code already has 2 bits) | none | 0 | none | none | 0 to 5 | **10** |
| **Part 9 total** (everything is fixed hardware, so the skeleton is the whole part) | | about 2 | **0 block RAM** | | **35 to 110** | **150** (module limits sum to 180; the total binds); the ceiling 12,500 binds the machine |

- **Room (C):** after F10 the room under 12,500 is 1,230 minus F10's measured delta (at most 600 by its budget), so at least 630. 8x at its limit leaves
  at least 480. F11's 800 needs room either way (F10 brief, owner question 3).
- **The 8x tick is one machine clock** (`clk_mach`, 28.224 MHz, 35.43 ns), the rPLL's CLKOUTD / 4 (F-37, R-X, V on the board). T80's clock enable fires
  every tick.
  - Gowin already times every `clk_mach` path at the full period. There is no multicycle path (F-37 (5)), whatever the clock enable does.
  - So a clock enable every tick adds no path the timing report does not already check (C).
  - Measured `clk_mach` headroom: Fmax 33.27 MHz in F8's full build, 18 levels, about 5.4 ns of slack; 37.06 MHz in F7 (V, `budget-by-module.md`).
    F10's own `clk_mach` paths are U until its part 3 trial.
- **No 140 MHz-class SDRAM clock is needed.** The SDRAM stays at 112.896 MHz. NextNano's "clk_140" is 112.5 MHz (V). Our engine's `clk_sd` Fmax is 134 MHz
  (F7, V) and the controller alone 118.6 (F-13, V), so 141 MHz would not meet timing anyway. A faster SDRAM clock would not lower W either, because the
  take is on a machine edge (C).
- **"No half-cycle paths" is kept.**
- **New one-SDRAM-clock paths (both U until a Gowin run):**
  - (i) `rq_wr` joins the fast go. That is one more term on the `go` path F-92 found thin, of the same kind as F10's fast go for reads.
  - (ii) `wd_m` (a machine register) into the engine's write byte at job clock 4. The byte goes on to `dq_o` in the I/O cells the next clock.
  - **The read paths are F10's 4x paths, reused** (`rd_q` into T80, `rq_rd` into `go`). If they pass at 4x they are the same paths at 8x (C).
- **Fallback (F-107):** if (i) or (ii) misses the slack rule after one Opus change, build **W = 3**:
  - the write goes at c6 by the ordinary go (no `rq_wr` in the fast go);
  - its byte goes from `wd_m` into the job latch at job clock 3, a fabric register, not the I/O cell;
  - a read after a write then goes at c18, its byte is in `rd_q` at c28, and T80 takes at c32 (C).
  - At W = 3, 8x runs about 4.2x to 6.3x, about 4.6x typical (I): barely above 4x.
  - If W = 3 also fails, the build keeps `TOP` = 2 (no 8x). F10 is untouched and there is no strike.
- **If F10 itself ends at `TOP` = 1** (its 4x paths fail): 8x has no `rd_q` path. It would take its byte from `ram_q` at the next machine edge (W = 3 or
  4), and 4x could be built with 1 wait by the same rule. That is an Opus replan with the owner told, not this plan.

## 6. Part 9: where it sits, its tests, planted faults, board checks, stop rules
**After F10's part 8 and its end review**, as F10's optional last part. A fresh Opus reviews this plan as part 9's brief before 9a starts (and adds any
bit-level detail it finds missing). The mid review comes after 9b's trial and the end review after 9d. One Sonnet builder runs 9a to 9d. Commit and push
each part when its tests pass. The rules are the F10 brief's section 0 (locks, no `core/`, RAM loads only, logs teed).

### 9a. The reference and the tick writer at 8x (no RTL change)
- The `EIGHT_X` wrapper in `tests/fpga-f10-fit.mjs` (section 4).
- `js-trace.mjs` v2 at `clockDiv` 1, with W drawn as STOP ticks after T1 (after any contention stop) and the DMA tail as STOP ticks after R3.
- `fpga-f10-speed` prints the 8x figures (JS, V once run).
- **Tests:**
  - `fpga-f10-speed` asserts that each timed loop's 8x frames are fewer than its 4x frames (the point of the part), that the `BEEP` line is equal at every
    speed, and that the 1x, 2x and 4x figures are unchanged by the wrapper.
  - `fpga-trace-ticks` at 8x: each call's ticks equal the wrapped machine's.
- **Planted:** the writer draws W before T1 (kind `stop`); the wrapper adds W at 4x (the "4x figures unchanged" check fails).

### 9b. The RTL and the Gowin trial
- **RTL:** `ts_speed` at e = 3 with `TOP` = 3; `ts_contend`'s memory-wait rows; the port's write in T1, its fast go and the byte at job clock 4; refresh
  from the M1's T1 at 8x, with rule (b) off at 8x; the DMA tail; the `$09`/`$C5`/frame `8C`/`SPEED.TXT` clamps at `TOP`.
- **Trial:** three stamps in `out/fpga/build/f10x8trial/`. Per-module rows go into a new "F10 part 9 (8x)" row of `budget-by-module.md` (F-66).
- **Tests** (v2 rows against the wrapped F10 fit or stock at 8x):
  - `fpga-spd-core-8x`: part 4's (a)-(h) at 8x, plus:
    - (i) write-then-read pairs: `LD (HL),A`, then `LD A,(HL)` at the same address and at another address;
    - (j) `PUSH`/`POP` and `CALL`/`RET` chains (write after write, with no spare clock);
    - (k) code running in block-RAM ROM and in SDRAM RAM, alternating;
    - (l) `HALT` with interrupts, and IM 2 at 8x;
    - (m) delayed reads at every phase p = 1-7.
    - In every scenario: `late_cnt` 0, `go_late` 0 (bench-only), `gap_max` under 1,757.
  - `fpga-spd-slow-8x`: part 5's list at a ceiling of 8x, where a `$08` write of 3 gives 8x.
  - `fpga-spd-dma-8x`: part 6's list at 8x, with t0 at all 8 phases, including the next instruction reading the last display byte back, and a hold across
    the frame end where the instruction after the `OUT` starts exactly at `requestUntil`.
  - `fpga-spd-regs8`: `$09` reads 3 at a ceiling of 8; `SPEED.TXT` `8` gives code 3.
  - `fpga-8x-rule`: the RTL's W and tail equal `EIGHT_X`.
  - F10's impacted units, once: they must pass unchanged. At e ≤ 2 the new terms do nothing.
- **Planted, one per kind:**

  | Planted fault | Expected failure |
  |---|---|
  | W = 1 | kind `stop` |
  | W on writes | kind `stop` |
  | W on the acknowledge | kind `stop` |
  | W at 4x | kind `stop` |
  | refresh by F10's T3 rule at 8x | `go_late` or `late_cnt` |
  | the write's go not fast | `go_late`, then a stale byte, kind `din` |
  | DMA tail 0 | the read-back's kind `din`, or `late_cnt` |
  | `c_take` left undefined for L = 1 | the write lands wrong, kind `ram` |
  | `TOP` left at 2 | `fpga-spd-regs8` |

### 9c. The full build and the step-end units
- `node fpga/build/build.mjs ts`, three stamps, and the row: cells per module, registers, block RAM, slack per clock, slices.
- **Step-end units, once by name:** `fpga-f10-classic8x` (Classic boot, 300 frames from hand-over at 8x, against JS stock at 8x wrapped: records and
  frames) and `fpga-f10-programs8x` (`androids`, 150 frames at 8x).

### 9d. Board checks (board lock; RAM loads only; nothing written to flash or the card; teed into `out/f10x8-board/`)
| # | Do | Pass |
|---|---|---|
| 1 | load; wait for the countdown; `fpga-read.mjs --machine` | `CLOCK OK`; `SPD C0 S0 E0`; CRC DF0E1EB8 at frame 199 (1x unchanged, F-58) |
| 2 | `fpga-keys.mjs --speed 8`, then `PRINT 2+2` typed | `SPD C3 S3 E3`; `4`; screen equal to JS stock at 8x (wrapped) |
| 3 | the speed-test lines at 1, 2, 4, 8 (`PAUSE 1`, a timed loop) | each equals the fit's figure, written in the Log first (start-phase offsets as F10 check 6); **8x fewer frames than 4x** |
| 4 | `BEEP 1,0` at 8x | within 1 frame of 1x; `N` grows |
| 5 | the DMA line at 8x (F10 check 7) | equals the fit's figure; screens equal; `LATE 0000` |
| 6 | CLASSICX: `*speed 8`, then `IN 47` with sel 8 and sel 9 | 3 and 3 |
| 7 | menu, Leap V2, `--speed 8` | start screen equal to JS `leap-v2` at 8x (wrapped) once idle |
| 8 | 5 minutes at 8x with CLASSICX, read once a minute | LOST, SLIP, LATE 0; refresh gap under 1,757 |
| 9 | a short tape at a ceiling of 8x | loads and runs; `T1` while playing |

Leave the board loaded with the part 9 build, Classic at 1x. Nobody watches or listens: a judgement of the picture or sound at 8x is an owner task.

**Stop rules:**
- A test failing twice, or a fix that moves the failure (two strikes).
- The part over 150 cells, or a module over its limit: a stuck page (F-79).
- Block RAM inferred.
- Slack under 0.3 ns on any clock, or a hold violation: one Opus change, then F-107's W = 3 build (an Opus decision; `EIGHT_X` changes with it), then
  `TOP` = 2.
- **`go_late` or `late_cnt` above 0 in any 8x scenario: a stuck page.** The builder never adds a wait to make a test pass: W is the simulator's rule.
- Board: `CLOCK BAD`, a load failing twice, or no serial answer.

**FPGA note:** a section "8x" in `fpga/figures/f10-speed.md`. It covers what is in the FPGA (the rule, the schedule of section 3), no outside parts,
block RAM 0, the measured row by link, D-F10-4 until S8, and what is not designed or measured (W = 1, owner question B's rule by memory, SCLD 2 at 8x).
The demo is `demos/speed.tap` at a ceiling of 8x (its end screen equal to the fit's); the speed test is board check 3.

## 7. Hooks F10's builder must keep now (so 8x needs no rework); none adds a test or a cell worth counting
- **H1. Speed codes stay 2 bits holding 0-3** everywhere (`setting`, `eff_r`, `base`, `ceil`). The 8x clamp is one build parameter, **`TOP`** (2 now; 3 with
  part 9; 1 is F-94's fallback). It is applied in the hardware wherever a code is set: `$08` writes, `$C5`, frame `8C`, the ceiling register.
  **`boot.asm` sends `$B3` for `SPEED.TXT` `8`** and lets the hardware clamp it. Then the boot ROM does not change for 8x, and part 7's planted fault
  ("8 stored unclamped as code 3") still bites at `TOP` = 2.
- **H2. `ts_speed`'s decode covers e = 3 now:** L = 8 >> e = 1, `ctr` 0 on the first tick, and **for L = 1 `c_take` = `c_first` = `c_last`** (the brief
  defines `c_take` only for L ≥ 2). At `TOP` = 2 it is never reached and costs nothing.
- **H3. Nothing CPU-side assumes T1 has 2 or more ticks.** At 8x a T-state is one tick, so nothing may be registered in T1's first tick and used in its
  second. Mark any such use in part 3's `ph` table.
- **H4. `ts_contend`:** keep the stop length as one sum, `w = (point ? 8d − p : 0) + mw`, with an input `mw[1:0]` (tied 0), and an OR term `mrow` in the
  point-row qualifier (tied 0). `p_e` stays 3 bits (8x gives odd p).
- **H5. `ts_sdram_port`:** keep the T1 request decode on `Cyc1` so that a write kind can join it (`rq_wr` from T1 behind a parameter later). Keep the
  engine's write byte loaded in one place, so that it can move from job clock 0 to 4. Keep the at-speed refresh-slot rule as one decode with a
  speed-indexed choice (8x raises it at the M1's T1 and drops rule (b)).
- **H6. The DMA hold:** S = `ceil8(t0 + 4n)` in one place, with a tail term (0 now) added there.
- **H7. The trace and the reference:** `js-trace.mjs` v2 and the compare accept `clockDiv` 1 (not only 2 and 4). STOP drawing allows extra stop ticks after
  any T-state. `tests/fpga-f10-fit.mjs` can take an option that wraps `bus.cpuBus.fetch`/`read` and `bus.stall` (H7 costs nothing if unused).
- **H8. Tools:** `fpga-keys --speed 8` and `fpga-screen --speed 8` send code 3, and the hardware clamps it (the brief already takes the multiple 1/2/4/8).
- **H9. `$09` reads the clamped ceiling** (at most `TOP`).

None of these changes a test, a figure or a decision of the F10 brief. H1's `boot.asm` detail and H2's `c_take` at L = 1 are the two the builder could
otherwise make in a way part 9 would have to undo.

## 8. Speed at 8x with W = 2 (C, per instruction; T = T-states, R = memory reads including fetches; speed = 8T / (T + 2R))
| Instruction | T | R | 8x with W = 2 | W = 1 (for comparison) | W = 3 (fallback) |
|---|---|---|---|---|---|
| `NOP` | 4 | 1 | 5.33x | 6.40x | 4.57x |
| `LD A,(HL)` | 7 | 2 | 5.09x | 6.22x | 4.31x |
| `LD (HL),A` | 7 | 1 | 6.22x | 7.00x | 5.60x |
| `JP nn` | 10 | 3 | 5.00x | 6.15x | 4.21x |
| `DJNZ` (taken) | 13 | 2 | 6.12x | 6.93x | 5.47x |
| `PUSH qq` | 11 | 1 | 6.77x | 7.33x | 6.29x |
| `CALL nn` | 17 | 3 | 5.91x | 6.80x | 5.23x |
| `LDIR` (repeating) | 21 | 3 | 6.22x | 7.00x | 5.60x |
| `ADD A,(IX+d)` | 19 | 4 | 5.63x | 6.61x | 4.87x |

Contention costs the same ticks at every speed, so it costs a larger share at 8x. The frame interrupt is per frame. Whole-program figures come from 9a's
JS run (V then) and board check 3 (V then). **W = 1 is not designed:** it needs the request taken from T80's address in the first SDRAM clock of T1
(F-36's path, through the doors' remap and the mapper in one SDRAM clock). It also has no refresh hole in the M1 (a 5-tick M1 is 20 clocks, under two
jobs), so refresh would make the waits vary. Recorded as a possible later improvement only (U).

## 9. Risks, verdict, owner questions
**Risks:**
1. **No spare clocks** in three places: write after write, the M1 refresh hole, and a read after a write. Any later change to the engine's job length, or
   another SDRAM user at 8x, breaks the rule. The `go_late` assertion catches it in the bench, not on the board.
2. **Two new one-SDRAM-clock paths** (section 5). The W = 3 fallback avoids both.
3. **It rests on F10's 4x paths.** If F10 ends at `TOP` = 1, this plan is replanned.
4. **SCLD 2 at 8x (F12 and later):** at 8x the CPU uses nearly every SDRAM job slot. SCLD 2's video memory, engine and sprites in SDRAM (planned for bank
   1's upper 1 MB, F-55) would get only M1 holes. SCLD 2's design must keep its memory off the CPU's SDRAM path at 8x (block RAM, a line cache filled in
   holes, or bursts), or W rises and the simulator changes again. F12's designer gets this as an input.
5. **The lab's 8x slows to match** once S8 lands: about 5.5x of work on a fast computer, where today it runs a true 8x. Programs see a slower 8x. No known
   software depends on 8x's exact speed (the slow door covers stock timing), but the speed demo's figures change (section 4).
6. **Nothing here is measured.** Every figure is C or I.

**Verdict:** build it as F10's optional part 9, after F10's end review. By the owner's standard (faster than stock, honest about the waits), it clearly
passes. About 5.5x of stock against 4x exact, for an estimated 35-110 cells, with an exact compare against a stated rule and a safe fallback. The one cost
that matters long term is risk 4. It is a design input for SCLD 2, not a reason to skip 8x.

**Owner questions (none holds up F10's builder):**
- **A. The lab's own 8x follows** (S8): 8x becomes "8x clock with memory waits", about 5.5x of work, the same in the browser, on the Pi 400 and on the
  board. *Answered in principle* by the owner's reasoning relayed on 2026-12-20; this confirms the detail. **Recommendation: yes** (one machine, three
  forms).
- **B. Uniform rule or by memory.** The default is uniform: every memory read waits, about 5.5x. The alternative is "by memory": on-chip memory (ROM chips,
  display RAM) does not wait, outer memory (RAM above `$8000`, added memory, command banks) waits. It is faster for BASIC (I) and the same schedule fits
  (C). But it is honest across ROM sets only if the card's ROM sets are also held in block RAM, which they are not (F-55 puts them in SDRAM bank 2):
  otherwise Leap V2 would run slower than Classic at 8x. That is not costed here. **Recommendation: uniform now;** revisit with SCLD 2's memory plan.
- **C. For information:** cells. Part 9 is about 35-110 (I) under 12,500 after F10. F11's 800 needs more room either way. D = 24 (D-F9-3) and buying a board
  stay your calls; nothing here touches them.
- **D. For information:** publishing. Recommended: no bitstream with 8x is published before the simulator follows (S8), so the published lab and board
  agree.

## 10. What is measured and what is not
- **V:**
  - the port's and engine's clock figures (`ts_sdram_port.v`, `ts_sdram.v` headers);
  - the 4:1 related clocks on the board (F-37);
  - `clk_mach` Fmax 33.27 / 37.06 MHz and `clk_sd` 134 MHz (F8, F7 builds);
  - the F9 baseline 11,270;
  - NextNano's waits and clocks (its source and our build of it);
  - `core/`'s speed, contention, DMA and interrupt rules.
- **C:** section 3's schedule and section 8's speeds.
- **I:** the cells, the typical 5.5x, and F-98's DMA timing that section 3 builds on.
- **U:** the two new paths' slack; F10's own 4x paths (until F10's part 3 trial and part 4); W = 1; SCLD 2 at 8x; and sound and picture at 8x judged by
  eye and ear.
