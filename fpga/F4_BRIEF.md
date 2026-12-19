# F4 brief: the stock SCLD and memory in HDL, simulation only (for the Sonnet builder)

Written 2026-12-19 by an Opus designer, at the night runbook's optional step 5 (`docs/RUNBOOK_FPGA_NIGHT.md`). **This brief is the spec.**
`PLAN.md` F4 and section 2 are the goal; `F3_BRIEF.md` and `figures/trace.md` are the tools it builds on. Where this brief and the plan
differ, this brief wins and says so. Every choice below is made (section 2 lists them). If you meet a choice that is not here, write it as
a design question (`fpga/stuck/F4-<n>.md`) and do not decide it yourself. No HDL was written with this brief; nothing in it is measured
unless marked V.

Marks, as in the figures files: **V** measured here, **C** consensus, documented or arithmetic, **I** inferred or our choice, **U** unknown.
Sources: **TM** = the Technical Manual (`~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`, line numbers), **ACC** = `docs/ACCURACY.md`
(its labels: documented, emulator consensus, measured, unknown), **JS** = `core/` as it stands (read, never changed by F4).

## 0. Rules for this step
- **Do not touch:** `core/`; the VHDL in `fpga/vendor/t80/` (F4 adds one patch file, part 0); the F1b files (`fpga/rtl/sd_*`, `fpga/rtl/ts_*.v`
  outside `fpga/rtl/stock/`, `fpga/rtl/tp_core.v`, `fpga/boards/`, `fpga/build/`, `fpga/sim/sd_*`, `fpga/sim/tp*`); `fpga/sim/t80/*` except the
  one change to `lib.mjs` in part 0; `docs/FPGA_ARCHITECTURE.md` (the owner's; see section 12). Before editing `tests/run.mjs` run
  `git status tests/run.mjs`; if another agent has it modified, wait for their commit.
- Commit with `git commit -m ... -- <your paths>` and push after each part whose tests pass; never `git commit -a`; if the push is rejected, do
  not pull: report it. Step-end runs and every Gowin build go under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`.
- **Two strikes** (`PLAN.md` section 2) for your own code. A difference between the HDL machine and the JS machine that is not a fault in your
  HDL, bench or tools (a T80 behaviour, a JS artefact, a question of what the real 2068 does) is **a result, not a strike**: write
  `fpga/stuck/F4-<n>.md` with the report and stop that line; Opus classifies it.
- **When HDL and JS disagree on stock behaviour** the TM, the ACC marks and the `probes/` results decide, not the JS core (`PLAN.md` F4). This
  brief already makes the HDL equal to the JS machine on every point listed (section 5); none of them needs a `core/` change. If one turns
  out to, that is a stop (`PLAN.md` section 9): write the stuck page, do not change `core/`.
- Only the impacted tests, once: `node tests/run.mjs --all --jobs 4` (`CLAUDE.md`). Nobody reruns what passed. One STATUS line per part goes
  in your report (only the orchestrator edits `docs/STATUS.md`, `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md` while agents run).
- Before part 1 starts, `DECISIONS.md` gets the decisions of section 2 as F-25 to F-33, text as written here, "Opus, 2026-12-19"
  (done 2026-12-19 with the review fixes, before part 0). F-38 records where F4's figures go.

## 1. What F4 builds, and what it does not
The stock TS2068 as Verilog around T80, run in Verilator, compared T-state by T-state with the JS machine through F3's trace and frame by
frame as pixels: the memory map and paging (`$F4`, `$FF` bit 7), the display (fetch, attributes, FLASH, border, the eight mode values of
`$FF` bits 0-2 and the 64-column ink), contention as the SCLD holding the CPU's clock enable, the frame interrupt, the keyboard and `$FE`,
and the AY port pair `$F5`/`$F6` with JT49. One clock domain, ideal clocks.

Not F4 (F5 or later): PLLs and the F-37 clock scheme; DVI timing, the line doubler and the encoder; the SDRAM controller and arbiter (F4 has a
simulation model of the outside memory behind a fixed port, section 4.3); loading the ROM images at power-on; the matrix keyboard scanner
and pins; sound output (sigma-delta, amplifier); cartridges (DOCK and HOME cartridge pages); tape (EAR is an input held at 1); NMI; speeds
above 1x and the slow door; every invented device; the T80 DD/FD fix (F-19 (a), its own part); the Gowin post-synthesis netlist trace
(`PLAN.md` section 4; recommended for F5, section 12).

## 2. Decisions made in this brief (to be F-25 to F-33)
| # | Decision | Why | Mark |
|---|---|---|---|
| F-25 | **Where the clock stops: after the T-state that causes it.** The SCLD sees a T-state's address and pins during that T-state and withholds the next clock enables: after T1 of a memory cycle, after each internal T-state with a delayed address, after T1 of a port cycle whose high byte is `$40-$7F`, after the first T-state with IORQ of any port cycle. The JS core puts each wait **before** the T-state it delays (`core/bus.js`); the F3 writer gets an option that draws the same wait **after** that T-state instead (`--stops after`, section 6.1). The wait is the same length, computed at the same tick, and every call ends at the same tick, so nothing the CPU or a program can see moves; only the stop rows move inside a call. With stops after, the bench drives INT as the row has it (no "row just after the previous running row" rule), and mask M4 is lifted: stop rows are compared, since both sides then hold the outputs of the T-state before them | the SCLD cannot stop the clock before T1 of a cycle whose address it has not seen yet: TM 671-675 says the clock is stopped "when the CPU addresses" the display RAM while the video needs it (documented), so the address comes first. Proof that timing is unchanged: in the JS core a call is a list of (wait w_i computed at tick t_i, then T-state i); drawn the other way it is (T-state i at t_i, then w_i stops); T-state i+1 starts at t_i + 8 + w_i x 8 in both. The JS machine checks the interrupt at the tick where an instruction's last call ends, which with stops after is the row where T80 next has a clock enable, so INT is read from that row directly | C (arithmetic); where the real SCLD stops inside a cycle is U, the total is what ACC measured |
| F-26 | **The contention point rule (which T-states start a stop), from T80's pins plus one signal.** A non-stop row r is a point when its address is in `$4000-$7FFF` (whatever is paged there) and it has none of MREQ, IORQ, RFSH, and the previous non-stop row had neither IORQ nor MREQ-without-RFSH, and the row is not part of the 7-T interrupt acknowledge (`IntAck_n_o` high); **or** when r is the first non-stop row of a port cycle with IORQ (the previous non-stop row had no IORQ) and no M1 (all ports behave as ULA ports in the measured model). The stop length is `[6,5,4,3,2,1,0,0][(lt + 1) & 7]` for 2068 lines 40 to 231 and T in the line lt from 31 to 158, else 0. "Part of the acknowledge" needs T80's `IntCycle_n`, which `T80s` keeps inside, and it must cover only the 7-T acknowledge cycle (all seven acknowledge rows are MCycle 1), not the pushes and the IM 2 vector reads that follow it, since `IntCycle` stays set through those and the JS core charges them like any other access (`core/bus.js`): a new patch `fpga/vendor/t80/patches/0002-t80s-intack-out.patch` adds the output port `IntAck_n_o` to `T80s` and nothing else, with `IntAck_n_o <= '0' when IntCycle_n = '0' and MCycle = "001" else '1';`. It is a build patch (used by Gowin and by every bench), unlike 0001 (bench only) | the rule gives exactly the JS core's points: T1 of fetch, read and write; every row of `idle(addr, n)`; port R1 when the high byte is delayed; the ULA wait. It never fires on T2/T3 of a read or write, on the refresh rows (T80 shows MREQ in the T4 row), on port R3/R4, or in an acknowledge (`core/bus.js` `ack()` has no wait). Row by row the pins of T80 equal the JS shapes (F2: 0 bus_addr and 0 pin differences outside K2), except that T80 shows IORQ in R2 already (K2), which is where the ULA stop now sits. An acknowledge's first rows look like a fetch's on the pins, so one internal signal is needed; a real Z80 shows it a half T-state later by IORQ, which a single-edge core cannot | C for the JS equivalence (read); the pattern and its start T 8,991: ACC "measured" (pattern), start not measured (ACC: 8,991 lines up with the picture; Fuse 9,168); I that the real SCLD decides on these signals |
| F-27 | **Write strobes and the picture: pixel-exact with the JS machine.** Every CPU write that the machine stores (memory, and the port registers `$F4`, `$FF`, `$FE` bits, `$F5`, `$F6`) takes effect at the clock edge that ends **phase 6** of one row: for memory, the row with MREQ and WR (T2); for a port, the second non-stop row with IORQ and WR (T80's R3). The picture generator works in groups of one T-state (4 window pixels of 2 ticks): the state it shows for the group whose nominal T-state is g (display RAM bytes, `$FF`, border, the FLASH phase) is read in **phases 0 and 1 of T-state g + 2**. Its output then leaves through a pipeline of any fixed length, tagged with the pixel's line and column | the JS raster paints a pixel with the state as it is at the pixel's last tick (`core/raster.js` `runTo`, called with the write's tick by `scld.js` `beforeWrite` and `portWrite`). The JS write tick W is the start of T1 of the write (memory) or the start of R2 after the ULA wait (port), in both cases 8 ticks before the row named above, and a multiple of 8. A pixel of group g sees a write iff W <= 8g. In the HDL the write lands at the edge ending tick W + 14 and a read in phase 0 or 1 of T-state g + 2 (ticks 8g + 16, 8g + 17) sees it iff W + 14 < 8g + 16, the same condition. Reads in phases 0-1 never meet a write in phase 6 on the same edge, so the dual-port RAM needs no collision rule | C (arithmetic on the JS core); that it matches a real SCLD mid-line is U (the real SCLD fetches two bytes ahead, TM 684-693; the first pixel's T is not measured, ACC) |
| F-28 | **The data bus.** The CPU's `DI` is the selected memory byte while MREQ and RD are both active, the selected port byte while IORQ and RD are, else `$FF` (nothing drives the bus: no floating-bus value, ACC "emulator consensus"). The trace compares `din` only where the CPU takes it: on the row after a non-stop JS row with RD (fetch and read row 3, `in` row 4) and on every acknowledge row (`$FF`) | T80 takes the opcode (`IR <= DInst`, `T80.vhd` 529, MCycle 1 TState 2) and read data (`DI_Reg`, `T80s.vhd` TState 2) at the edge that ends the RD T-state, which is the edge that produces the next row; the JS writer gives every row of a read call the byte, and write, idle and out rows the last value, which the HDL bus does not hold and T80 never takes | C (read) |
| F-29 | **The frame interrupt.** The request rises at video T 0 of each frame if `$FF` bit 6 is 0 at that tick, and falls at video T 32 or on the first row of the interrupt acknowledge, whichever comes first. No request in the frame that starts at reset. The F3 writer, with `--stops after`, ends the INT rows at the acknowledge's first row (inclusive) | the JS machine holds the request 32 T (`core/machine.js` `DEFAULT_IRQ_HOLD`, Fuse's figure) and drops it when the CPU takes it (`requestUntil = 0`); it raises none in frame 0; TM 741-745: the SCLD raises *INT "during the vertical blanking interval ... if enabled by the INTEN bit". The F3 writer marked the whole 32 T window even after an acknowledge; T80 could then take a second interrupt that the JS machine cannot (no scenario does), so the rows now say what the JS machine holds | TM documented (when, the enable); 32 T: emulator consensus (Fuse), U on hardware; drop at acknowledge: our JS model, U on hardware. **Known small gap, I:** the JS machine reads `$FF` bit 6 at the end of the instruction that crosses the frame end, the HDL at the frame's first tick; they differ only if that instruction's own `OUT ($FF)` changes bit 6 after the frame end. Not exercised by any scenario; if a trace shows it, it is a stuck page for Opus (a K6 candidate), not a fix |
| F-30 | **Clocks: one domain, the clock scheme (F-37) not needed.** Everything in F4 runs on one clock `clk` with a clock enable `tick` (one master tick of 28.224 MHz nominal); the benches drive `tick = 1`. A T-state is 8 ticks; the CPU's clock enable is phase 7 of a T-state unless the SCLD stops it. The outside memory (ROM images, RAM `$8000-$FFFF`) is a port on that clock with a fixed contract (section 4.3): a read starts at phase 0 of the RD row and its byte must arrive by phase 6; a write is posted at phase 6. The picture leaves as one pixel every 2 ticks with its line and column. No PLL, no other clock, only rising edges (`figures/cores.md` rule: no half-cycle paths) | F-37's scheme R gives the machine a clock of 28.224 MHz (R-X) or 28.125 MHz (R-N), 8 ticks a T-state either way; only seconds per tick change, never a count or a test result. The SDRAM side is F5's. **Section 4.3 is the 1x simulation contract**: a read that starts at phase 0 and arrives by phase 6. F5's arbiter may start the read in T1 (F-37 (5), F-36), earlier than this contract's phase 0 of the RD row, so the contract is looser than F5 needs and F5 is not bound by it where it can do better. At 1x six ticks are 213 ns at 28.2 MHz; an idle SDRAM read is about 53-62 ns (`FPGA_ARCHITECTURE.md` 2.3, I); under scheme R memory requests cross with plain registers (the clocks are related 4:1, F-37) | C, I |
| F-31 | **Stock behaviour as the JS machine has it** (memory map, ports, keyboard, AY port pair; the table in section 5). Where the TM is silent the JS (TSRun) choice is kept and marked; where a probe measured something the JS does not model (an empty DOCK reads `$B6` or `$F7`, not `$FF`; one machine's EXROM bytes through chunk 2), ACC already says "do not model", and the HDL follows ACC | the trace compare needs one reference; ACC records each such choice and its label | as each row says |
| F-32 | **The staged swap and the tools.** The machine bench (`fpga/sim/machine/`) runs the whole HDL machine and can, per run, take the CPU's clock stops, its INT line, and the data of `in` calls to named ports from the JS trace instead of from the HDL (`--replay`, `--hdl-ports`), so each part is compared alone as F3 section 1 foresaw (data bus, then clock stop, then interrupt). The compare learns three output kinds for what the HDL now drives (`din`, `stop`, `int`), a RAM check at the end (`ram`), and a frame compare (`frames.mjs`). Programs are started from a snapshot taken from the JS machine after their tape has loaded, not traced through the load | each part must be shown alone, or a failure in part 1 could hide in part 3's noise; a traced tape load is minutes of rows (about 3 GB a side) | I |
| F-33 | **The AY: JT49's plain top behind our own `ts_ay.v`,** which does the port pair: the register select latch (the whole byte; a high nibble other than 0 deselects the chip), the AY-3-8912 read masks, register 14 from the joysticks while port A is an input, register 15 reads `$FF`, all registers 0 at reset. F-19 is confirmed by the owner (2026-12-19), so part 6 is not gated | F-19 (c) recommends JT49; the port behaviour is `core/sound.js` and `core/tsrun/ay.js` (TSRun; their notes cite the datasheet) | V for JT49's size (`figures/cores.md`); C for the port behaviour (TSRun, datasheet as read there); JT49 against a real AY-3-8912 U |

## 3. How F4 avoids the clock scheme (F-37)
The machine clock scheme is decided (F-37, scheme R: the machine clock is a quarter of the SDRAM clock, source by a board test) and is F5's. F4 depends on none of it: F-30's one domain with a tick enable is the same
logic under every source; the outside memory port's contract (section 4.3) is the 1x simulation contract, and part 1 tests it
at latencies 1 and 6 ticks so F5 knows the margin; the picture stream at 2 ticks a pixel is what the pixel FIFO and a line doubler for 896 x 524 take.

## 4. The HDL top level
### 4.1 Files (ours, MIT, one module a file, `fpga/rtl/stock/`)
| File | Module | What |
|---|---|---|
| `ts_machine.v` | `ts_machine` | the stock machine: T80s and the blocks below; the bench-only port group under `ifdef TRACE_BENCH` |
| `ts_vclock.v` | `ts_vclock` | phase (0-7, ticks in the T-state), T in the line (0-223), line (0-261), frame start; preload for snapshots |
| `ts_contend.v` | `ts_contend` | the point rule (F-26), the stop counter, the CPU clock enable |
| `ts_irq.v` | `ts_irq` | the interrupt request (F-29) |
| `ts_mem.v` | `ts_mem` | the memory map, the outside-memory port, display RAM port A, write strobes, the `DI` multiplexer |
| `ts_dpram16k.v` | `ts_dpram16k` | 16,384 x 8, two ports (A: CPU read and write; B: picture read), inferred block RAM |
| `ts_ports.v` | `ts_ports` | port decode and the registers `$F4`, `$FF`, border, speaker, MIC; keyboard and EAR read; the AY select and data strobes |
| `ts_video.v` | `ts_video` | the picture generator (F-27) |
| `ts_ay.v` | `ts_ay` | the AY port pair around `jt49` (part 6) |

Simulation only (`fpga/sim/machine/`, never synthesised): `ext_mem_model.v` (ROM images and RAM, a latency parameter), `machine_bench.cpp`,
`build.mjs` (as `fpga/sim/trace/build.mjs`: the Verilog of T80 from `buildBench()`, then Verilator with top `ts_machine`, `-DTRACE_BENCH`,
into `out/fpga/machine/obj/`, skipped while the hash of every input file and `tools.lock` is unchanged). The build runs under `flock -w 7200 out/fpga/machine/.build.lock`, and the hash stamp is written last, after the Verilator build has finished, so two test processes never build at once and an interrupted build is never taken for a finished one).

### 4.2 `ts_machine` ports
```
module ts_machine (
  input         clk, tick, rst,            // rst synchronous, active high: T80 in reset, counters and registers to their reset values
  // outside memory (section 4.3)
  output [16:0] ext_addr,  output ext_rd, output ext_wr, output [7:0] ext_wdata, input [7:0] ext_rdata,
  // inputs
  input  [39:0] keys_n,                    // row r (address line A8+r) in bits 5r..5r+4 = KB0..KB4; 0 = key down
  input         ear,                       // tape in; 1 with nothing plugged in
  input  [7:0]  joy0_n, joy1_n,            // AY port A inputs for the two sticks, 0 = active
  // picture: one pixel every 2 ticks, all 896 columns x 262 lines (blanking is F5's)
  output        pix_valid, output [8:0] pix_line, output [9:0] pix_col, output [3:0] pix_c,   // c: bit 3 BRIGHT, 2 G, 1 R, 0 B
  output        frame_start,               // one tick at video T 0, phase 0
  // sound
  output        speaker, mic,              // $FE bits 4 and 3 as last written
  output [9:0]  ay_mix                     // jt49 'sound' (part 6; 0 before)
`ifdef TRACE_BENCH
  , ... (section 7.2)
`endif
);
```
Column `pix_col` = 4 x lt + phase / 2 (0-895); the JS window pixel x is `pix_col - 64` and window row y is `pix_line - 16`
(`core/raster.js`: the picture starts at line 40, T 32; the window at line 16, T 16; 640 x 240).

### 4.3 The outside-memory port (the contract with F5)
- Address space: `ext_addr[16] = 1`: RAM, `ext_addr[15:0]` = the CPU address (`$8000-$FFFF` only). `ext_addr[16] = 0`: ROM images,
  HOME ROM at `$0000-$3FFF`, EXROM at `$4000-$5FFF` (`$4000 | addr[12:0]`).
- Read: `ext_rd` is high for the one tick at phase 0 of the RD row (T2 of a fetch or read) when the selected source is outside;
  `ext_addr` holds from that tick to phase 7. `ext_rdata` must be valid from phase 6 to phase 7 (the machine takes it at phase 7 into
  `DI`). Latency budget: 6 ticks.
- Write: `ext_wr` high for the one tick at phase 6 of the MREQ+WR row when the target is outside RAM; `ext_addr` and `ext_wdata` valid
  in that tick. Posted: the port must accept the next request 10 ticks later (the earliest next one at 1x is 2 T-states after).
- `ext_mem_model.v`: `$readmemh` of the two ROM files (made by `build.mjs` from `roms/ts2068-0.rom`, `-1.rom` into `out/`) and of
  the RAM image (section 6.2); parameter `LAT` (1-6, default 2): `ext_rdata` takes the byte `LAT` ticks after `ext_rd` and holds it.
  A bench-only backdoor reads all RAM at the end.

### 4.4 Timing conventions (read these before writing RTL)
- Tick n = one `clk` with `tick = 1`. Row k (CPU T-state k of the trace) covers ticks 8k to 8k + 7; phase = n mod 8 (from `ts_vclock`).
- The CPU clock enable for the edge that **produces** row k is evaluated in phase 7 of row k - 1. Row k is a stop row if that enable was 0.
- T80's outputs for row k are valid from the edge that starts tick 8k; every block reads them during row k.
- Inputs presented to T80 at the edge producing row k (`DI`, `INT_n`) are what the trace writes as row k's `din` and INT (as the F3 bench).
- Writes land at the edge ending phase 6 (F-27). Picture reads for group g: phases 0-1 of T-state g + 2.
- Everything is `always @(posedge clk) if (tick) ...`; no negative edges, no gated clocks, no latches.

## 5. Parts, in order (commit and push each when its tests pass)
Each part: interface, behaviour with its source, tests, FPGA note and size guess (`CLAUDE.md`; these are stock blocks, so no demo or speed
test is asked; the note is). Size guesses are Gowin logic cells (LUT + ALU + 6 x RAM16), all **I**, and are replaced by the part's one
synthesis run (section 9) in `figures/stock.md`.

### Part 0. Tools (no HDL behaviour yet)
1. `0002-t80s-intack-out.patch`: `IntAck_n_o : out std_logic` placed after `HALT_n` in `T80s`'s port list, `IntAck_n_o <= '0' when IntCycle_n = '0' and MCycle = "001" else '1';`
   in its architecture (low only in the 7-T acknowledge, MCycle 1; the pushes and the IM 2 vector reads are not covered). It must apply alone (builds) and after 0001 (benches): check both with `patch --dry-run`. `fpga/sim/t80/lib.mjs`:
   `PATCH` becomes a list, 0002 then 0001; `T80_PATCH` (used by `older.mjs`) still replaces the list with its one file. Add a row to
   `fpga/vendor/t80/SOURCE.md` for the new patch.
2. `js-trace.mjs`: `--stops after` (F-25): emit row i, then its stops, each a copy of row i's outputs; header field `stops: "after"`
   (absent means `"before"`; F3's units keep `"before"`). Self-check added: in after mode no stop row is the first row of a call. INT rows
   end at the acknowledge's first row (F-29), after mode only. New outputs (section 6.2): `.ram`, `.ramend`, `.inputs`, `.frames`
   (`--frames`), and the `machine` header field.
3. `trace_bench.cpp` (F3's T80-alone bench): reads `stops` from the JS header; with `"after"` it drives `INT_n = !INT[k]` for row k (F-25).
4. `compare.mjs` and `known.mjs`: section 6.3 (the `stops` header must agree, M4 lifted in after mode, the kinds `din`, `stop`, `int`, `ram`
   when the HDL header says the HDL drove them). `fpga/sim/trace/frames.mjs`: section 6.4.
5. `scenarios.mjs`: the new scenarios of section 6.5 (JS side only here; each writer run must pass its self-checks).
**Tests** (added to `tests/fpga-trace.mjs`, unit `fpga-trace`): (a) boot 5 frames and int-mix 20 frames with `--stops after` through the
F3 bench: compare exits 0 and every known count (K1-K5, carries, M5) equals the same scenario's count with stops before, run in the same
test (the move changes nothing T80 can see); (b) in a copy of int-mix's after-mode HDL rows, one stop row moved from after its point to
before it: exit 1 at that row, kind `bus_addr` or `pins` (M4 lifted works); (c) the writer's new files read back (sizes, headers) for boot
5 frames. Time still under 30 s for the unit; if not, (a) uses 10 frames of int-mix.

### Part 1. The memory map and paging (`$F4`, `$FF` bit 7), the data bus
**Interface.** `ts_mem` takes the CPU address, MREQ, RD, WR, M1-free row signals from T80, `f4[7:0]` and `exrom` (= `$FF` bit 7) from
`ts_ports`, phase; drives `ext_*`, RAM port A, and `DI`. `ts_ports` (this part: `$F4` and `$FF` read and write only; odd ports other than
`$FF` read `$FF`).
**Behaviour.**
| Fact | Rule | Source, mark |
|---|---|---|
| chunks | 8 chunks of 8K; `$F4` bit c set: chunk c shows EXROM if `$FF` bit 7 is 1, else the DOCK; clear: chunks 0-1 HOME ROM, 2-7 RAM | TM 1099-1103, documented; `core/memory.js` |
| EXROM | the 8K EXROM shows in every chunk it is paged into (offset = address bits 12-0) | JS; ACC paging probe: the EXROM file's bytes in chunk 2 and chunk 6, measured on machine 1 |
| empty DOCK | reads `$FF` | JS choice; machines read `$B6` and `$F7`, not understood (ACC: do not model) |
| writes | to HOME ROM, EXROM or the empty DOCK go nowhere; to RAM chunks 2-7 are stored | JS; ACC paging probe ("write reached HOME: no" while paged) |
| `$F4` read | the last value written; `$FF` read: the last value written | ACC measured (`$00`, `$80`, `$04`) |
| reset | `$F4` = 0, `$FF` = 0 | JS (`memory.js`, `scld.js` `reset`) |
| display RAM | `$4000-$7FFF` RAM is `ts_dpram16k` (port A); `$8000-$FFFF` is outside RAM; the picture always reads display RAM, whatever is paged | TM 775-785 (the video RAM is separate from the CPU bus); `scld.js` reads `memory.ram` |
| port decode | by the low address byte; `$F4` and `$FF` read and write; reads of odd ports other than `$FF` give `$FF` | JS (`bus.js`, slot order in `machine.js`) |
| data bus | F-28 | |
**Tests** (unit `fpga-stock-mem`; clock stops and INT replayed from the JS trace, `in` data from the HDL for `F4,FF,odd` only, section 7.1):
1. boot, 5 frames: compare exits 0; RAM at the end equal (`ram`); known counts printed.
2. int-mix, 20 frames: exits 0; K1, K2, K5 > 0 and K5 = the acknowledges (as F3); RAM equal.
3. `paging`, 3 frames: exits 0; RAM equal; and in the JS machine's RAM the scenario's own results show the EXROM's first bytes
   `F3 18 46 FF` through every chunk it paged and `$FF` from the DOCK (the scenario checks itself).
4. boot 5 frames with `--ext-latency 6`, and boot 5 frames with `--ext-latency 1`: both exit 0 (the 1x simulation contract, F-30).
6. **Timing first (M3):** the builder's first act in this part is to measure the bench's rows a second on boot 5 frames and write it in the part's report; the JS traces (`.rows`, `.ram`, `.inputs`, `.frames` and the rest of the writer's output) are cached under `out/fpga/machine/js-cache/`, keyed by the hash of the writer's inputs (`js-trace.mjs`, `scenarios.mjs`, `core/`, the ROM files, scenario name and frames, options), so the second run of a scenario does not write it again; the stamp is written last. If a fast unit still takes over 30 s once built, split it (for example `fpga-stock-mem-latency` for test 4) before lowering any scenario.
5. planted: `--plant-mem A` flips bit 0 of the byte the outside memory returns for address A the first time it is read (A = the first
   EXROM fetch address in `paging`, found from the JS rows by the test): compare exits 1 at that fetch's row 3, kind `din`, with the 20
   rows and both register sets.
**FPGA note.** In the FPGA: the map is a few gates on `f4`, `exrom` and address bits 15-13; the display RAM is 8 block RAMs of 2K x 8
(GW2AR-18 has 46, C); the rest is the outside memory port. Outside parts: the SDRAM in F5. Memory and timing: one access per T-state at
most at 1x, a 6-tick budget for outside reads. Not designed: the SDRAM crossing (F5), cartridges. Guess: 80-150 cells plus 8 block RAMs.

### Part 2. The display: fetch, attributes, FLASH, border, the modes
**Interface.** `ts_vclock` (counters; frame start), `ts_video` (port B of the display RAM; `ff`, `border` from `ts_ports`; output
`pix_*`). `ts_ports` gains the even-port write: border = bits 2-0, MIC = bit 3, speaker = bit 4 (any even low byte that `$F4` and `$F6` do
not claim first).
**Behaviour** (all from `core/scld.js` `paintSpan` and `core/raster.js`; marks per row):
| Fact | Rule | Mark |
|---|---|---|
| line and frame | 224 T (1,792 ticks) a line, 262 lines; frame start = video T 0 = the interrupt's start; the first frame starts at reset (tick 0) | TM 680-682 documented; frame start = interrupt: emulator consensus (ACC) |
| screen area | lines 40-231, columns 128-639 (T 32-159); border elsewhere | JS (TSRun's fitted 8,992); ACC: the first pixel's T is unknown |
| addresses | screen line sy = line - 40: bitmap offset `((sy & 0xC0) << 5) \| ((sy & 7) << 8) \| ((sy & 0x38) << 2)` + column byte; attribute row `(sy >> 3) << 5` + `$1800` | TM 708-719 documented |
| mode = `$FF` & 7 | 0: bitmap and attributes in file 0 (`$4000`). 1: file 1 (`$6000`). 2: bitmap file 0, one attribute byte per pixel line from file 1 at the same offset. 6: 64 columns, left byte file 0, right byte file 1 | TM 1025-1035 and 1584-1609, documented |
| modes 3, 4, 5, 7 | 3: bitmap file 1, attributes file 0 per line. 4: left file 0, right = file 0's attribute row. 5: left file 1, right = file 1's attribute row. 7: left = right = file 1 | TSRun's choice (JS); TM: "may produce unpredictable results" (U) |
| colours, modes 0-3 | ink = `(a & 7) \| BRIGHT`, paper = `((a >> 3) & 7) \| BRIGHT`, BRIGHT = `a` bit 6; FLASH (`a` bit 7) swaps them while bit 4 of the frame count is 1; border colour = border register, not bright | TM 695-697 documented (swap; 1.879 Hz = 60.1145 / 32, C); phase: frame count 0 at reset (JS) |
| colours, modes 4-7 | ink = `$FF` bits 5-3, paper = ink xor 7, never bright; the border is the paper colour | TM 1598-1605 documented for mode 6; same rule for 4, 5, 7 (JS) |
| pixel width | modes 0-3: each source pixel is 2 columns (4 ticks); modes 4-7: 1 column (2 ticks) | TM 691-692 (7.056 MHz), `raster.js` |
| frame count | +1 (8 bits) at each frame start | JS (`scld.js` `nextFrame`) |
| when state shows | F-27 | |
`pix_c` for "bright black" is 0, as for black: the JS frame cannot tell them apart (`PALETTE` gives both 0,0,0), so the frame files store
the colour number with 8 folded to 0 on both sides.
**Reads.** For each group (one T-state, 4 columns) in the screen area: modes 0-3, the bitmap byte and the attribute byte of the cell;
modes 4-7, the one byte (left or right) the 4 columns fall in. At most 2 reads a T-state, in phases 0 and 1 (F-27).
**Tests** (unit `fpga-stock-video`; stops and INT replayed, `--frames`):
1. boot, 5 frames: frames 0-4 equal pixel for pixel (`frames.mjs` exits 0).
2. `modes`, 18 frames: equal; the scenario shows each mode value 0-7 for 2 frames with patterned display memory (every attribute value
   appears, inks 0-7 in the 64-column modes across the frames), then mode 0 for frames 16-17, where FLASH has swapped (frame count bit 4).
3. `raster`, 3 frames: equal (border writes, `$FF` writes and display RAM writes landing at every phase against the beam; section 6.5).
4. planted: `--plant-pix F,X,Y` changes one HDL pixel: `frames.mjs` exits 1 naming that frame and pixel.
5. the RAM check and the row compare of part 1 still exit 0 on these runs.
**FPGA note.** In the FPGA: two counters (ticks in the T-state, T in the line, line), an address generator, one block RAM port read up to
twice a T-state, colour selection; FLASH from the frame counter; no line buffer (F5 adds the doubler's). Memory: display RAM port B.
Timing: one tick per read, at 28.2 MHz. Unknown: the real SCLD's fetch timing and first pixel (ACC). Guess: 200-320 cells.

### Part 3. Contention and the clock stop
**Interface.** `ts_contend` takes T80's address, MREQ, IORQ, RFSH, M1, `IntAck_n_o`, the stop-row state, line and lt from `ts_vclock`;
gives T80's `CEN` (phase 7 and not stopping) and the bench's stop flag.
**Behaviour.** F-26, exactly. The delay is by address alone: EXROM or the empty DOCK paged at `$4000-$7FFF` is delayed like RAM (ACC,
measured on two machines); port delays the same for every low byte (ACC measured for `$FB`, `$FE`, `$FF`, `$F4`; the rest assumed). While a
stop runs the rule is not looked at again (the CPU holds the point row's outputs). The pattern ends on a 0 by construction, so a T-state that
follows a stop is never itself delayed by the same rule twice (C).
**Tests** (unit `fpga-stock-contend`; stops from the HDL, INT replayed):
1. boot 5 frames, int-mix 20 frames: exit 0 (`stop` compared on every row; with stops after, outputs on stop rows too).
2. `contend`, 3 frames: exit 0; and from the JS rows the test counts points by kind (memory T1, idle, port R1, ULA wait; the ULA-wait point is found from the JS rows' `cycle` and `pos` fields, not from HDL pins, since T80 shows IORQ already in R2, K2) at each value of
   `(lt + 1) & 7` with a stop: every kind at every one of the 6 delaying phases at least once (the scenario covers the rule).
3. planted: `--plant-stop R` drops one stop at row R (R = the 10th stop row of `contend`, from the JS rows): exit 1 at R, kind `stop`.
4. interrupts inside the contended area (H1): the `contend` run includes an IM 1 and an IM 2 interrupt taken with SP in `$4000-$7FFF` and I = `$40` (so the pushes and the IM 2 vector reads are in the delayed area); exit 0 with `stop` compared on every row, and from the JS rows the test finds at least one stop on an interrupt push row and one on the IM 2 vector read, so the pushes and vector reads are shown to be charged as the JS core charges them, while the 7 acknowledge rows have none.
**FPGA note.** In the FPGA: a decode of address bits 15-14, three pin flags and `IntAck_n`, a 3-bit table and a 3-bit down counter gating
the CPU's clock enable; the display never really competes for the RAM (it has its own port), the pattern is kept because stock programs
count on it (`FPGA_ARCHITECTURE.md` 3.6). Timing: one compare on the counters. Unknown: the real start T (8,991 is a fit, ACC). Guess:
40-80 cells.

**Mid-step Opus review after part 3** (section 10).

### Part 4. The interrupt
**Interface.** `ts_irq` takes frame start, lt, line, `$FF` bit 6, `IntAck_n_o`; gives `INT_n`.
**Behaviour.** F-29, exactly. Row k's INT is the value presented at the edge producing row k; for rows of video T 0 to 31 of a frame with the
request up, it is 1.
**Tests** (unit `fpga-stock-int`; stops and INT from the HDL; `in` data still `F4,FF,odd`):
1. boot 5 frames: exit 0. int-mix 20 frames: exit 0, acknowledges 19 on both sides, K5 = 19.
2. `intoff`, 6 frames: exit 0 (bit 6 set before a frame start and cleared again inside the window: no interrupt that frame; EI at several T
   inside and just after the window; a HALT taken and one not).
3. `dd13`, 1 frame: `KNOWN STOP K3` at the same row as F3 (known stops still work on the machine bench).
4. planted: `--plant-int F` holds the request of frame F off for its first T: exit 1, kind `int`, at that frame's first row.
**FPGA note.** In the FPGA: one flip-flop set at the frame start, cleared at T 32 or by the acknowledge; the enable bit sampled at the frame
start. Unknown: the real pulse length and whether an acknowledge ends it (ACC: 32 T is Fuse's). Guess: 10-20 cells.

### Part 5. The keyboard and `$FE`
**Behaviour.**
| Fact | Rule | Source, mark |
|---|---|---|
| read | any even port not claimed first by `$F4` or `$F6`: `$A0 \| EAR << 6 \| keys`; keys = AND of the 5-bit rows whose address line A8+r is 0 | TM 755-766 (rows on A8-A15, D5 and D7 not keyboard; the TM names port `$FE`); any even port: TSRun's choice, not measured |
| bits 7, 5 | read 1 | JS (`keyboard.js` `0xA0`); TM: "not used" |
| EAR | bit 6 = the `ear` input, 1 with nothing plugged in | JS (`earIdle` 1, TSRun, not measured); TM 2493 documented (bit 6 is the tape input) |
| write | (part 2) border bits 2-0, MIC bit 3, speaker bit 4 | TM 1046-1056 documented |
**Tests** (unit `fpga-stock-keys`; everything from the HDL except `in` data of `$F6`):
1. `keys`, 10 frames: exit 0 (every keyboard read's `din` compared); the key events of the scenario (`.inputs`) press each of the 40 keys
   at least once, and several rows at once; reads use one and several address lines low, and even ports other than `$FE`.
2. boot 5 frames: exit 0 with the keyboard from the HDL.
3. speaker and MIC: the bench logs each change of `speaker` and `mic` with its row; they equal the even-port `out` rows of the JS trace
   (bits 4 and 3 of `dout`, the row of the write's R3), in `keys`, which writes both bits.
**FPGA note.** In the FPGA: a 40-bit input from the matrix scanner (F5, wired matrix primary, F-5), an AND tree, the port read multiplexer.
Outside: 13 wires (F5). Guess: 30-60 cells.

### Part 6. The AY port pair with JT49 (F-33)
**First:** vendor JT49 (`jotego/jt49` `947e2e1`; the six files of `figures/cores.md`) into `fpga/vendor/jt49/` with `LICENSE`, `SOURCE.md`,
`SHA256SUMS`, a `CREDITS.md` row and the GPL-3.0 note of `fpga/README.md` (the bitstream becomes GPL-3.0, F-0, D15). Copy from the clone
already made for F1 (`~/fpga-src/jt49`) after checking its commit and the hashes; run no script from there.
**Behaviour** (`ts_ay`; `core/sound.js`, `core/tsrun/ay.js`):
| Fact | Rule | Mark |
|---|---|---|
| `$F5` write | latches the whole byte as the register select | TM 399, 1009 documented (address port, write only) |
| chip select | a select whose high nibble is not 0 deselects: writes go nowhere, `$F6` reads `$FF` | ay.js (TSRun, "mask-programmed 0000"), C |
| `$F6` write | register = value AND the AY-3-8912 mask `FF 0F FF 0F FF 0F 1F FF 1F 1F 1F FF FF 0F FF FF`; writing register 13 restarts the envelope | ay.js, C (AY returns missing bits as 0; a YM returns them as written) |
| `$F6` read | the register as stored; register 14: the sticks while register 7 bit 6 is 0 (port A input): `joy0_n` if A8 is 1, AND `joy1_n` if A9 is 1 (`$FF` if neither), else the stored value; register 15: `$FF` | TM 1083-1087 and 2.1.6.1 documented (port A for the joysticks, A8/A9 per ACC); register 15: ay.js (the 8912 has no port B) |
| `$F5` read | `$FF` (nothing answers) | JS; TM: `$F5` write only |
| reset | every register 0, select 0 | JS (the datasheet as read; TSRun starts the mixer at `$3F`); not measured |
| clock | 1.764 MHz: a clock enable every 16 ticks | TM 425 documented (14.112 / 8) |
JT49 is driven with its register number on each write (no address latch inside it, F-19 (c)); `ts_ay` keeps the select and the masks so the
read-back is the AY's whatever JT49 stores. JT49 settings: say in `figures/stock.md` which `CLKDIV` / `sel` gives tone period = 16 x TP
AY clocks.
**Tests** (unit `fpga-stock-ay`; everything from the HDL):
1. `ay`, 3 frames: exit 0 (every `$F6` read's `din` compared): all 16 registers written with `00`, `FF`, `55`, `AA` and read back,
   deselected selects, register 14 with port A in and out under joystick events, A8/A9 combinations, register 15, `$F5` read.
2. boot 5 frames with every port from the HDL: exit 0.
3. `fpga/sim/ay/ay_bench.cpp` (`ts_ay` alone): for tone periods 1, 2, `$123`, `$FFF` and 0, the period of channel A's tone in AY clocks;
   noise periods 1 and 31; the envelope period for EP 1 and `$10`; for each of the 16 shapes the sequence of envelope levels over two
   periods. Each against the datasheet's arithmetic (tone `16 x TP`, noise `16 x NP`, envelope `256 x EP` clocks, 0 counted as 1 where
   ay.js does so) and ay.js run with the same writes. Report the envelope's steps per period (an AY has 16; a YM 32): if JT49 gives 32, that
   is a question for Opus (`stuck/F4-<n>.md`), not a fix. The output levels (JT49's volume curve against ay.js's table) are printed, not
   compared (U against a real chip).
**FPGA note.** In the FPGA: JT49 (Gowin 346 LUT + 73 ALU, 402 registers with the measurement wrapper, 173.6 MHz; V, `figures/cores.md`) and
the glue; no RAM. Outside: none in F4; the audio output (sigma-delta pin or the board's amplifier) is F5's, not designed. Unknown: JT49
against a real AY-3-8912. Guess: glue 30-60 cells.

### Part 7. The boot, the programs, the figures (step end)
1. **`fpga-stock-boot`** (step-end): 300 frames of boot, everything from the HDL: rows and records exit 0, RAM equal, frames 0-299 equal
   pixel for pixel; the JS machine's `screenText` contains "Timex Computer" (as F3), so frame 299 is the copyright screen on both sides.
2. **`fpga-stock-programs`** (step-end): three programs from `tests/programs/manifest.mjs`, started from a snapshot (section 6.6): one BASIC
   program (`hangman`), one machine-code game (`androids`) and `plot3d` (graphics). 150 frames each: rows and frames equal. If a program
   stops on `KNOWN STOP K3` or does not load in the JS machine, replace it by another of the same kind and say which in `figures/stock.md`.
   Exit 77 (NOT RUN) if the program files are missing (`node tests/programs/fetch.mjs` puts them in `out/programs/`).
3. **Synthesis** (`figures/stock.md`): each part's blocks once at the part's end in Gowin (and Yosys), as the F1 wrappers do
   (`figures/src/w_*.v`, `figures/src/scripts/`); at the step end one Gowin place and route of `w_stock.v` (`ts_machine` with T80's VHDL plus
   0002, JT49 if part 6 is done, the outside-memory port and picture brought out through a shift-register wrapper like `w_t80.v`) at 28.224
   MHz: logic cells, registers, block RAMs (expect 8 + 1), Fmax, worst path, and the part guesses of section 5 beside the figures.
4. `fpga-t80-vectors` once (patch 0002 changed `fpga/vendor/t80`); ZEXDOC and ZEXALL are **not** rerun (an output port changes no logic;
   the vectors show it).
5. End docs (orchestrator, from your report): `docs/FPGA_OVERVIEW.md`, `docs/HANDOFF_FPGA.md`, `fpga/README.md`, `DECISIONS.md` rows for any
   decision taken during the step.
**End Opus review after part 7** (section 10).

## 6. Trace tools: what changes
### 6.1 Stops after (F-25)
Writer: as part 0. Bench (F3's and the machine bench): INT for row k = row k's flag. Compare: refuses (exit 2) headers whose `stops`
differ. Nothing else in the format changes; the version stays 1 (no version-1 file is kept, F-22).

### 6.2 New files (each with the 1,024-byte header of F-22, `kind` naming the file)
| File | Written by | Holds |
|---|---|---|
| `P.ram` | JS | RAM `$4000-$FFFF` (49,152 bytes, CPU-address order) at row 0; the bench preloads display RAM and the outside model from it |
| `P.ramend` | both | the same at the end of the last row |
| `P.inputs` | JS | 16-byte records: u32 row, u8 kind (0 keyboard: 8 row bytes of 5 bits; 1 sticks: 2 bytes), the data, zeros. The JS scenario changes inputs only between steps, right after the step in which a frame ends; the record's row is the first row of the next step; the bench applies the data from the first tick of that row (so no read ever sees a half-made change) |
| `P.frames` | both | 640 x 240 bytes a frame, colour number 0-15 with 8 folded to 0; JS: `m.video.frame()` read right after the step that ended the frame; HDL: the window pixels of that frame |
JS `.rows` header field `machine`: `{ f4, ff, border, flash, aySel, ayRegs, vt0, fresh }` (hex strings where bytes): the state at row 0.
`fresh: true` for the scenarios that start from `createMachine` (then the HDL starts from reset and raises no INT in frame 0); `vt0` = video
T of row 0. Taken from outside `core/`: `m.memory.f4`, `m.video.portFF`, `m.video.border`, `m.sound.regs`; `flash` by counting
`m.video.nextFrame` calls from machine creation (wrap it), `aySel` by wrapping `m.sound.portWrite` from creation (the select is private).
HDL `.rows` header field `driven`: `{ din: "hdl", inPorts: "F4,FF,odd" | ... | "all", stop: "hdl" | "js", int: "hdl" | "js", latency }`.

### 6.3 Compare (`compare.mjs`)
- `stops: "after"`: M4 lifted: outputs are compared on stop rows like any row (both sides hold the point row's outputs).
- **`din`** (when `driven.din`): `din` is compared only on the rows of F-28 (after a non-stop JS row with RD; acknowledge rows); not under
  `input`. Report: the read's address, the paging state (`$F4`, `$FF` from the last writes in the JS rows) and both bytes.
- **`stop`** (when `driven.stop === "hdl"`): STOP compared on every row. Report adds: the point row (address, pins, kind of call from the JS
  `cycle`/`pos`), its line and lt, the pattern value, and the stop counts of that call on both sides.
- **`int`** (when `driven.int === "hdl"`): INT compared on every row. Report adds: the frame, video T, `$FF` at the frame start (from the JS
  rows' last `$FF` write before it), and the last acknowledge.
- **`ram`**: after rows and records match, the two `.ramend` files byte for byte; the first difference with its address, both bytes and the
  last JS write row to it (found in the JS rows).
- Order at one row: `input`, `din`, `stop`, `int`, `bus_addr`, `pins`, `bus_data`, then the record kinds. Inputs still under `input`
  (bench faults): NMI always; `din`, STOP, INT where the HDL header says the JS drove them.
- Known differences K1-K5 and masks M1, M2, M3, M5 unchanged (section 8).

### 6.4 `frames.mjs`
`node fpga/sim/trace/frames.mjs <js-prefix> <hdl-prefix> [--json FILE] [--png DIR]`: headers must agree (scenario, frames, roms); exit 0
when all frames are equal, 1 at the first different pixel, 2 for unreadable input. The report: frame, x, y, line, lt and phase of the pixel,
both colours, how many pixels differ in that frame, `$FF` and border at that pixel's tick and the last five writes to display memory and to
`$FF` or an even port before that tick (read from the JS `.rows`), and `--png`: the two frames and a difference map (reuse
`tests/programs/png.mjs` if it fits; else a few lines of PNG in the tool).

### 6.5 New scenarios (`scenarios.mjs`; code bytes and setup written by the builder, each documented in a comment like int-mix's)
| Name | Frames | What it must cover |
|---|---|---|
| `paging` | 3 | every chunk 0-7 paged to EXROM and to the DOCK at least once, a read (8 bytes) and a write attempt there, `IN` of `$F4` and `$FF` after each change; code and stack in chunks not paged at that time; results stored in RAM at `$9000` up |
| `modes` | 18 | display files filled with a pattern in which every attribute value occurs (FLASH and BRIGHT included) and the bitmaps differ between files; `OUT ($FF)` with mode 0-7 for 2 frames each (inks 0-7 spread over the 64-column modes), then mode 0 |
| `raster` | 3 | after an interrupt-synchronised start, per line: an `OUT` to `$FE` (border) whose T advances by one per line through a whole 8-T cycle, an `OUT ($FF)` switching mode 0/1 and 0/6 mid-line, and display RAM writes to the cell the beam is about to draw and the one it has just drawn; code in `$8000` up |
| `contend` | 3 | from uncontended code, every access kind on `$4000-$7FFF` at every phase of the pattern: reads, writes, `INC (HL)`, `PUSH`/`POP` and `EX (SP),HL` with SP there, `LDIR` inside it, `JR`/`DJNZ` run from a copy at `$6000`, `IN A,(n)` and `OUT (C),r` with high bytes `$40-$7F` and `$80`, an odd port, I = `$40` with `LD SP,HL` / `INC SP` (IR delayed idles), lines inside and outside 40-231; **one IM 1 and one IM 2 interrupt taken with SP in `$4000-$7FFF` and I = `$40`** (H1: pushes and the vector read charged) |
| `intoff` | 6 | F-29: `$FF` bit 6 set before a frame start and cleared inside its window (no interrupt that frame); EI at T 4, 16, 28, 31, 32 and 36 of a window (by a timed loop); one frame with HALT, one without |
| `keys` | 10 | key events (`.inputs`) at frames 1-9 pressing all 40 keys over the run, several rows at once; reads with `IN A,(C)` for B = each one-zero row byte, two-zero bytes and `$00`, low bytes `$FE`, `$FC`, `$00`; `OUT` to `$FE` toggling bits 3 and 4 |
| `ay` | 3 | F-33 table (part 6 test 1); stick events in `.inputs` |
Machine scenarios start from `createMachine({ homeRom, exRom })` (`fresh`). Each scenario's writer run must pass the F3 self-checks.

### 6.6 Program snapshots (part 7)
`prog:<id>`: a fresh machine with the counting wraps of 6.2 installed; load the program as `tests/programs/runner.mjs` does (its TAP into the
tape deck, the keys `J`, `SS+P`, `SS+P`, `ENTER`, `runFrame` until the tape has been quiet for its `QUIET_AFTER_END`); stop the tape so
`keyboard.ear` gives `earIdle` (check: a `$FE` read in the trace has bit 6 set); run 50 more frames with `runFrame`; then trace from that
point (the first instruction boundary after a frame end): `startTick = bus.ticks`, `firstFrameStart = bus.frameStart`, `fresh: false`,
`vt0 = (startTick - frameStart) / 8`, and the INT request as the JS machine holds it (up if that frame's enable was set and not yet taken).
The bench loads RAM, the CPU registers (record 0, as F3), and `machine` into the HDL through the preload port (7.2) before the first row.

## 7. The machine bench (`fpga/sim/machine/machine_bench.cpp`)
### 7.1 Command line
`machine_bench <js-prefix> <out-prefix> [--replay stop,int] [--hdl-ports LIST] [--ext-latency N] [--no-regs] [--frames]
[--plant-mem A] [--plant-stop R] [--plant-int F] [--plant-pix F,X,Y]`. LIST: comma-separated low bytes in hex and the words `odd` (odd
low bytes but `$FF`), `even` (even low bytes but `$F4`, `$F6`), `all`; `in` data of other ports comes from the JS row. Defaults: nothing
replayed, `all` ports, latency 2. It reads from the JS side only: the header, record 0, `.ram`, `.inputs`, and for replay the input flags and
the `din` of `in` rows of replayed ports. **Never a JS output** (`addr`, `dout`, output flags, `cycle`, `pos`) or a later record: a
reviewer checks this, as in F3.

### 7.2 Bench-only port group of `ts_machine` (`ifdef TRACE_BENCH`; tied off or absent in builds)
- T80 observation: A, DO, the seven pins, `IntAck_n_o`, `DI` and `INT_n` as presented, the clock enable, phase.
- Register readout as F3 section 4.4: `dbg_wait_n` to T80's `WAIT_n`; `dbg_hold`: while 1 every block of the machine sees `tick = 0` and T80
  gets one clock enable from `dbg_cen` (the extra edge, not a row); REG, BWZ, BQ, BSetEI out; DIRSet, DIR, DIRWZ, DIRQ in (load at start).
  `--no-regs` skips the extra edge, as F3.
- Overrides, each with an enable: STOP (the clock enable for the next edge), INT, and `DI` while IORQ and RD are active.
- Preload (before the first row, with `rst` low and `dbg_hold` high): `f4`, `ff`, border, speaker, MIC, frame count, AY select and
  registers, video T and phase, the interrupt request and the `fresh` flag (0 enables INT in the first frame).
- RAM backdoor: write display RAM and the outside model before the start, read both at the end (`.ramend`).
- Plants: as 7.1, inside the bench where possible (`--plant-mem` in `ext_mem_model.v` through a parameter or port).
### 7.3 Rows and records
Rows are written once per T-state at phase 0 (outputs of that row; `din`, INT and STOP as presented at the edge that produced it). Records:
F3's state machine on M1 starts, unchanged. Prints one line: rows, records, frames, seconds, rows a second.

## 8. The F3 known differences and masks, now
| Id | Still compared as in F3? | Why it matters in F4 |
|---|---|---|
| K1, K5 (MEMPTR) | yes, unchanged | register-only; no HDL block reads WZ. Program traces will show K1 counts (boot: 118,529 in F3) |
| **K2** (IORQ in two T-states) | yes, unchanged | **load-bearing:** the ULA stop sits after T80's first IORQ row (F-26) and a port write lands in T80's second IORQ row (F-27). If T80's IORQ timing is ever changed (a patch), both rules change with it: say so in that patch's part |
| K3 (DD/FD INC/DEC DE) | yes, known stop | a program that uses it stops the compare; part 7 then swaps the program. The F-19 fix part removes it |
| K4 (LD A,I latch) | yes, known stop | INT now comes from the HDL; same rule |
| M1 (MREQ in refresh rows) | yes | the point rule treats MREQ with RFSH as no MREQ, and `ts_mem` reads only on MREQ and RD, so T80's refresh MREQ shape (T4) does not matter |
| M2 (M1, RFSH, HALT pins not compared) | yes | the point rule uses M1 and RFSH: a wrong one would now show as a `stop` difference, so M2's pins are checked indirectly |
| M3 (acknowledge rows) | address and pins still not compared; `din` (`$FF`) and INT now are | the HDL relies on `IntAck_n_o` and IORQ with M1 in the acknowledge |
| M4 (stop rows) | **lifted** with stops after | both sides hold the point row's outputs; this checks that T80 holds its pins while its clock enable is low (F3 listed it as uncovered) |
| M5 (Q with F = 0) | yes, unchanged | register-only |

## 9. Units for `tests/run.mjs`
One test file `tests/fpga-stock.mjs` with parts, plus the two step-end files. Each exits 77 with "NOT RUN" when `toolsOk()` (from
`fpga/sim/t80/lib.mjs`) is false. `STOCK_HDL = [...MACHINE, 'fpga/rtl/stock', 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/sim/machine', 'fpga/tools.lock']`:
```
'fpga-stock-mem':      test(STOCK_HDL, ['mem'], 'fpga-stock'),
'fpga-stock-video':    test(STOCK_HDL, ['video'], 'fpga-stock'),
'fpga-stock-contend':  test(STOCK_HDL, ['contend'], 'fpga-stock'),
'fpga-stock-int':      test(STOCK_HDL, ['int'], 'fpga-stock'),
'fpga-stock-keys':     test(STOCK_HDL, ['keys'], 'fpga-stock'),
'fpga-stock-ay':       test([...STOCK_HDL, 'fpga/vendor/jt49', 'fpga/sim/ay'], ['ay'], 'fpga-stock'),
'fpga-stock-boot':     stepEnd(test([...STOCK_HDL, 'fpga/vendor/jt49'])),
'fpga-stock-programs': stepEnd(test([...STOCK_HDL, 'fpga/vendor/jt49', 'tests/programs'])),
```
(add `fpga/vendor/jt49` only once it exists). Each fast unit must run in under 30 s once built (`PLAN.md` rule 3); write the measured times
and rows a second in `figures/stock.md`. If a unit is over, lower its scenario frames (never below: boot 3, int-mix 10, the new scenarios as
listed) before asking anything. The bench's Verilator build is not counted (it is skipped while its inputs are unchanged).
Not tests: synthesis and place and route (`PLAN.md` rule 5), run once by script.

**Run once at the step's end (slow), under the heavy lock, by name:** `fpga-stock-boot` (about 17.6 million rows a side; guess 1-4
minutes for the bench, I), `fpga-stock-programs` (3 x 150 frames plus the JS tape loads), `fpga-t80-vectors`, the Gowin place and route of
`w_stock`. `fpga-trace-boot` is not rerun unless part 0 changed a file it uses in a way its fast unit does not cover (it does change
`js-trace.mjs`: run it once at the step end too). Trace files are kept only on failure.

## 10. Reviews (fresh Opus each, never the one whose work is reviewed; nobody reruns passed tests)
**Mid-step, after part 3.** Checks: (1) the bench reads no JS output (7.1); (2) `ts_contend` is F-26 exactly, including the acknowledge and
the refresh rows, and STOP is compared on every row; (3) the write strobes and the picture's read phases are F-27's arithmetic in RTL (the
reviewer redoes it for one memory write and one port write from a log); (4) the overrides and plants are multiplexers only and change
nothing when off (evidence: the `--no-regs` rows of int-mix equal the normal rows byte for byte, run once by the builder in part 3);
(5) only rising edges, one clock, `tick` everywhere; (6) the outside-memory contract (4.3) and the latency test; (7) the part guesses next to
the part synthesis figures; (8) the after-mode writer self-checks.
**End, after part 7.** Everything above for parts 4-6, the boot and programs results, `figures/stock.md` (tool, version, commit, settings,
marks), the docs, and section 8's table against the code.

## 11. What the builder reports per part (one STATUS line each)
What was built, the units and their results with run times, the known counts, the commit. At the step end: the three owner lines of
`PLAN.md` section 9.

## 12. Open, and who decides
- **Owner:** nothing in F4 needs the owner (F-19, JT49 and GPL-3.0, is confirmed, 2026-12-19).
- **Owner, decided (delegated to Claude, 2026-12-19):** F4's figures (`figures/stock.md`) go in `fpga/figures/`, not in `docs/FPGA_ARCHITECTURE.md` (the owner's study stays as written); `FPGA_OVERVIEW.md` points to them.
- **Opus, if they come up (stuck pages, not fixes):** a `int` difference from the `$FF` bit 6 timing of F-29 (a K6 candidate); JT49's
  envelope steps (part 6); any HDL/JS difference the TM, ACC or a probe would decide against the JS core (that also stops the step).
- **Recommended for F5, not F4:** the Gowin post-synthesis netlist trace (`PLAN.md` section 4) on the whole machine once F5 builds it, since
  that is where Gowin's build of T80's VHDL and our Verilog first run together.

## 13. Out of scope (again, in one place)
`core/` changes; SCLD 2 and every invented device; speeds above 1x; NMI; cartridges; tape; the DD/FD patch; PLLs, DVI, the doubler, SDRAM,
pins, ROM loading at power-on (F5); anything on the board.
