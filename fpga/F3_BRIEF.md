# F3 brief: the trace compare (for the Sonnet builder)

Written 2026-12-19 by the Opus designer at F2's decision point. **This brief is the spec**; `PLAN.md` F3 and section 2 rule 1 are the
goal. Where this brief and the plan differ, this brief wins and the difference is said here. Every choice below is made (sections 3, 5.1, 5.2 and 5.3 as changed by `DECISIONS.md` F-20 to F-23 after part 4, 2026-12-19); if you meet a
choice that is not here, write it as a design question (`fpga/stuck/F3-<n>.md`) and do not decide it yourself.

## 0. Rules for this step
- **Do not touch:** `core/` (the trace hooks the bus from outside), `fpga/vendor/t80/` and its patch (no T80 fix tonight; F-19 puts the
  DD/FD fix in a later part), `fpga/sim/t80/*` (F2's files: import them, never edit), and the other builder's files: `fpga/rtl/sd_*`,
  `fpga/boards/`, `fpga/build/`, `fpga/sim/sd_*`, `tests/fpga-sdram.mjs`. Before editing `tests/run.mjs` run `git status tests/run.mjs`;
  if another agent has it modified, wait for their commit.
- Commit with `git commit -m ... -- <your paths>` and push; never `git commit -a`; if the push is rejected, do not pull: report it.
- The boot unit (section 7) is a step-end run: wrap it in `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`.
- **A new T80 difference is a result, not a strike.** If the compare stops on an unknown difference that is a real behaviour difference
  between T80 and our Z80 (not a fault in your writer, bench or compare), write `fpga/stuck/F3-<n>.md` with the compare's printout;
  Opus classifies it (a new known entry, or a fault to fix). Two strikes (`PLAN.md` section 2) apply to your own code.
- Marks as in the figures files: V measured, C consensus or arithmetic, I inferred or our choice, U unknown.

## 1. What the HDL side is before F4 exists: T80 alone, driven by the JS machine's inputs
The JS machine (`core/machine.js`, stock, 1x) runs and writes a trace of every CPU T-state. The bench runs T80 (the converted Verilog F2
already builds, `fpga/sim/t80/lib.mjs` `buildBench`, with the bench-only register-load and readout patch) in Verilator and feeds it,
T-state by T-state, **only the inputs** recorded in the JS trace: the data bus value (what memory, a port or the acknowledge put there),
the interrupt line and the clock stop (contention). It records T80's own outputs (address, data out, pins) and registers in the same
format. The compare reads both.

**Why not a memory and port model fed by the ROM:** the memory map, paging (`$F4`, `$FF`), ports and contention are F4's HDL. A C++
copy would be a third version to keep in step and throwaway. With replay the same ROM still feeds both sides (the JS machine runs
`roms/ts2068-0.rom` and `-1.rom`; the bytes read are in the trace), the bench needs no memory map, and in F4 the replayed inputs are
replaced by the HDL SCLD and memory one at a time (data bus, then clock stop, then interrupt), with the same compare. A wrong address on
the HDL side is caught the T-state it happens, so replayed data never hides a difference.

**Scope:** stock machine only (`createMachine({ homeRom, exRom })` with defaults: speed 1, contention `'measured'`, `irqHold` 32, no
extra devices). The writer throws if `bus.clockDiv !== 8`, if `bus.devices.length !== 5`, or if `bus.stallTo !== 0` at a frame end.

## 2. Files
| Path | What |
|---|---|
| `fpga/sim/trace/format.mjs` | header write and read, row and record pack and unpack, the flag constants (section 3); shared by everything below |
| `fpga/sim/trace/shapes.mjs` | the rows of each bus call (section 4.1) |
| `fpga/sim/trace/scenarios.mjs` | `boot`, `int-mix`, `dd13` (section 6): how the JS machine is set up |
| `fpga/sim/trace/js-trace.mjs` | the writer: `node fpga/sim/trace/js-trace.mjs <scenario> <frames> <out-prefix>` |
| `fpga/sim/trace/trace_bench.cpp` | the Verilator bench: `trace_bench <js-prefix> <out-prefix> [--no-regs] [--slip R]` |
| `fpga/sim/trace/build.mjs` | builds the bench: calls `buildBench()` from `../t80/lib.mjs` for the Verilog (cached), then Verilator with top `T80s`, prefix `VT80s`, into `out/fpga/trace/obj/`, skipped when the hash of the Verilog, `trace_bench.cpp` and `fpga/tools.lock` is unchanged (as `lib.mjs` does) |
| `fpga/sim/trace/known.mjs` | the approved known differences and the masks (section 5), as data |
| `fpga/sim/trace/compare.mjs` | `node fpga/sim/trace/compare.mjs <js-prefix> <hdl-prefix> [--json FILE]` |
| `tests/fpga-trace.mjs` | the fast unit (section 7) |
| `tests/fpga-trace-boot.mjs` | the step-end unit (section 7) |
| `fpga/figures/trace.md` | results: rows a second for the writer and the bench, file sizes, each scenario's result and known counts, the boot result |

Output goes to `out/fpga/trace/` (ignored by git). A prefix `P` means the two files `P.rows` and `P.ins`.

## 3. The trace format (version 1)
Both files: a 1,024-byte header (compact UTF-8 JSON, padded with spaces, the 1,024th byte `\n`; F-22: the fields do not fit in 256), then fixed-size little-endian records; the count
is (file size - 1,024) / record size. A writer whose JSON passes 1,023 bytes stops with an error; nothing is shortened. The bench writes a header of the same length as the JS header it reads.
Header fields: `format: "ts2068-trace"`, `version: 1`, `kind: "rows" | "ins"`, `side: "js" | "hdl"`, `scenario`, `frames`,
`startTick` (master ticks of 28.224 MHz at row 0), `ticksPerRow: 8`, `frameTicks: 469504`, `firstFrameStart` (`bus.frameStart` at row 0),
`speed: 1`, `contention: "measured"`, `irqHold: 32`, `roms` (sha256 of both ROM files), `commit` (`git rev-parse --short HEAD`, plus
`-dirty` if `git status --porcelain` is not empty), `options` (the bench's flags, `""` for JS), `inputFrom` (HDL only: the JS prefix).

**Row = one CPU T-state = 8 master ticks** (row k starts at tick `startTick + 8k`). 8 bytes:
| Bytes | Field |
|---|---|
| 0-1 | `addr`, u16: the address bus (CPU output; on a stop row, what the CPU holds) |
| 2 | `dout`, u8: data the CPU drives (meaningful when WR; else 0) |
| 3 | `din`, u8: **input**, the data bus as given to the CPU this T-state (section 4.3) |
| 4-5 | `flags`, u16. Outputs: bit 0 RD, 1 WR, 2 MREQ, 3 IORQ, 4 M1, 5 RFSH, 6 HALT (1 = active). Inputs: bit 8 INT (request up at this row's start), bit 9 STOP (CPU clock held this T-state), bit 10 NMI (always 0 on stock). Bits 7, 11-15: 0 |
| 6 | `cycle`, u8 (JS rows only; 0 on HDL rows): 1 fetch, 2 read, 3 write, 4 idle, 5 in, 6 out, 7 acknowledge |
| 7 | `pos`, u8 (JS only): 1-based position among the non-stop rows of that bus call; 0 on stop rows |

**Instruction record = one JS step** (one instruction, one 4 T halted cycle, or one interrupt acknowledge). 36 bytes:
| Bytes | Field |
|---|---|
| 0-3 | `row`, u32: the first **non-stop** row of the step's first bus call (for an instruction, the T1 row of its first M1, after any wait; for an acknowledge, its first row) |
| 4 | `type`, u8: 0 instruction, 1 interrupt acknowledge, 3 halted cycle |
| 5 | `state`, u8: bit 0 IFF1, bit 1 IFF2, bits 2-3 IM, bit 4 EI (the last instruction was EI), bit 5 Q set (Q != 0), bit 6 halted, bit 7 registers not read (HDL acknowledge records) |
| 6-33 | u16 each: PC, SP, AF (A high), BC, DE, HL, IX, IY, AF', BC', DE', HL', WZ, then u8 I, u8 R |
| 34-35 | 0 |
Registers are **as they are when the step starts** (the state the previous step left). JS: `cpu.state` read just before
`stepInstruction()` (`q` and `ei` as the state holds them then). HDL: section 4.4.

## 4. Who writes what
### 4.1 Row shapes (`shapes.mjs`), identical to `tests/z80-bus.js`'s recorder, which F2's vectors and T80 were compared on
fetch(a, ir): `[a ----] [a r-m-] [ir, data] [ir]` with M1 on rows 1-2 and RFSH on rows 3-4; read(a): `[a] [a r-m-] [a]`;
write(a, v): `[a] [a -wm-, dout v] [a]`; idle(a, n): n rows `[a]`; in(p): `[p] [p] [p r--i] [p]`; out(p, v): `[p] [p] [p -w-i, dout v] [p]`;
acknowledge: 7 rows, address = PC at the acknowledge, pins `----`, M1 on rows 1-3 (a placeholder: these rows are masked, section 5).
A halted cycle is a fetch at the halted PC with HALT set on its 4 rows.

### 4.2 The JS writer (`js-trace.mjs`)
- Wraps `m.bus.cpuBus.fetch, read, write, idle, in, out, ack` (the CPU looks them up at each call: `bus.js` says a test may wrap them),
  reading `bus.ticks` before and after each call. Runs the machine with `m.stepInstruction()` only (never `runFrame`, whose halt skip would
  hide rows) for `frames` whole frames from the scenario's start.
- **Waits become stop rows, where `bus.js` puts them.** Memory cycles (fetch, read, write): the wait comes before row 1. `idle(a, n)` on a
  delayed address: a wait before each of its rows. Port cycles: as `portCycle()` in `bus.js` (high byte contended: a wait before row 1;
  then row 1; then a ULA port: one wait and the rest; a high contended non-ULA port: wait, row, wait, row, wait, then the last row).
  Compute each wait with `waitTicks(bus.contention.table, tick, bus.frameStart)` from `core/contention.js` (import only) and the public
  `bus.contention.chunks` and `.ulaPort`. **Self-check:** the rows a call wrote x 8 must equal its `bus.ticks` change, else throw "writer out
  of step with core/bus.js" with the call and the tick. Stop rows copy the outputs of the row before them, `cycle` of their call, `pos` 0.
- **INT:** after each frame end (when `bus.frameStart` has moved to `end`), if `m.video.irqEnabled()`, set INT on every row whose start tick
  is in `[end, end + 32 x 8)` (rows already written past `end` are still in the buffer: flush only rows before `end` at each frame end).
  Self-check: wrap `m.cpu.irq`; each time it returns true at tick T, row (T - startTick) / 8 must have INT, else throw.
- One record per `stepInstruction()` call, at the first non-stop row of that step's first bus call; type 1 if the step's first call was
  `ack`, else 3 if `state.halted` was set before the step, else 0.
- At the end: total rows x 8 must equal the ticks run.

### 4.3 The data bus input (`din`), decided
`din` of every row of a fetch, read or in call (its stop rows included) = the byte that call returned; acknowledge rows = `0xFF`;
write, out and idle rows keep the `din` of the row before (the bus holds its last value, as F2's bench model does); row 0 before any read = `0xFF`.

### 4.4 The bench (`trace_bench.cpp`)
- Reads the JS `.rows` file for the **inputs only** (`din`, INT, STOP, NMI) and **record 0 only** of the JS `.ins` (the starting
  registers). It must never read JS outputs (`addr`, `dout`, output flags, `cycle`, `pos`) or any later record; a reviewer checks this.
- Start: `reset_cpu()` then `load_regs()` from record 0 (as `t80_bench.cpp`; WZ and Q through `DIRWZ`/`DIRQ`). The load edge is not a row.
- Row k: drive `DI = din[k]`, `CEN = STOP[k] ? 0 : 1`, `NMI_n = 1`, `WAIT_n = 1`, `BUSRQ_n = 1`, and `INT_n = !INT[j]` where **j is the row
  just after the previous row with `CEN = 1`** (so a stop between two T-states does not move the sample: the JS machine looks at the request
  at the instruction boundary, before any wait). Then one clock edge, then sample the outputs into row k (`addr = A`; `dout = DO` when
  WR_n is low; the pins; HALT from `HALT_n`). The input flags written are the ones the bench drove. By reading `T80.vhd` (line 1415, the
  INT_n test at the edge that ends an instruction's last T-state, unregistered), T80 then takes an interrupt exactly when the JS machine
  does (I; `int-mix` checks it, section 7).
- **Records:** a small state machine on M1 starts (M1_n low in this row, high in the row before): state `start` -> new record; opcode
  (`din` of the fetch's row 3) DD or FD -> `xy`; CB or ED -> `second`; else `start`. In `xy`: DD or FD -> `chain`; ED -> `second`;
  else `start` (DD CB d op: the rest are reads). In `second`: -> `start`. In `chain`: new record, then as in `xy`. When HALT_n is low at
  the M1 start: new record, type 3, state `start`. These follow `core/z80.js` `step()` exactly (a DD or FD after DD or FD ends the step).
  Type is decided at the M1's second row: RD low -> instruction (or halted cycle), RD high -> acknowledge (type 1, registers not read;
  an acknowledge wins over HALT_n). Stop rows are skipped when looking for M1 starts ("the row before" is the last non-stop row).
- **Reading registers** (F2's validated point): at a record's M1, drive `WAIT_n = 0` for the edge that makes its second row (record that
  row as usual), then give **one extra edge** with `WAIT_n = 0`, `CEN = 1`, the same `DI` and `INT_n`; this edge is **not** a row. Read
  `REG`, `BWZ`, `BQ`, `BSetEI` (layout as `read_regs()` in `t80_bench.cpp`; HALT state from HALT_n); then `WAIT_n = 1` and go on.
  Only for records whose second row has RD low; never in an acknowledge. `--no-regs` skips the extra edge and writes records with bit 7.
  **As built (Opus end review, finding 4):** the bench cannot know at the edge that makes an M1's second row whether it is an acknowledge (RD is read after the edge), so `WAIT_n` is low on that edge for an acknowledge's T2 too; only the extra edge is skipped for it. Test 3 on int-mix (20 frames, with 19 acknowledges, HALT and IM 2) shows the rows are byte for byte the same with `--no-regs`, so the hold changes nothing (V).
- `--slip R` (the deliberate change, section 7): before row R, one extra edge with `CEN = 0` that **is** written as row R with its input
  flags copied from JS row R (STOP clear): T80 is then one T-state late from R on. HDL row k > R is still driven with JS row k's inputs,
  and the file keeps the JS row count (the last JS row is dropped). The JS rows file is not changed.
- Writes exactly as many rows as the JS file has, then stops. Prints one line: rows, records, seconds, rows a second.

## 5. The compare (`compare.mjs`)
### 5.1 What is compared
- **Inputs** (`din`, INT, STOP, NMI): must be equal on every row; a difference is kind `input` (a bench fault, never known).
- **Outputs, on rows where neither side has STOP and the JS row is not an acknowledge row:** `addr` (kind `bus_addr`); RD, WR, MREQ, IORQ
  (kind `pins`; MREQ is ignored on any row where either side has RFSH, as F2); `dout` when both sides have WR (kind `bus_data`).
- **Records:** matched by `row`; a record on one side only is kind `boundary`; a different `type` is kind `boundary`. For records where
  both sides have registers: every register (kind `regs`), WZ (kind `memptr`), IFF1, IFF2, IM, halted (kind `iff_im`), EI (kind `ei`),
  Q set or clear (kind `q`).
- The row files must have the same count; otherwise kind `length` at the **shorter file's last existing row** (its row count minus 1), and the report says both counts and the first missing row: `length: JS N rows, HDL M rows; the shorter ends at row n-1, row n missing`; the JSON adds `rows: { js, hdl }` (F-23).
- The first difference is the one at the lowest row; at the same row, row kinds (`input`, `bus_addr`, `pins`, `bus_data`) come before
  record kinds, in that order.
### 5.2 Masks (limits of the JS side, not T80 differences; printed in the header of every report)
M1 MREQ in refresh rows (above). M2 M1, RFSH and HALT pins are recorded, not compared (the vectors have no such pins; F2 did not compare
them). M3 acknowledge rows: address and pins not compared (the JS core has no pin model of it; T80's shape is not checked); the count of
rows still is (the next record must fall on the same row). M4 stop rows: outputs not compared. M5 Q (F-21): on a record whose registers are equal, HDL Q set, JS Q clear and F = 0 is not a difference, counted (`M5 n records` in every report and in the JSON's `knownCounts`); JS set and HDL clear is always kind `q`. It hides nothing: after an instruction that wrote F = 0 the real Z80's Q is 0, the same as after one that wrote nothing, and T80's yes/no with F = 0 is the value 0 too.
### 5.3 The approved known differences (from `fpga/figures/t80-differences.md`, and K5 from F-20; `known.mjs` holds exactly this)
The compare marks these as known, counts them by id and **does not stop** unless the entry says "stop".
| Id | What | Rule | Mark |
|---|---|---|---|
| K1 | MEMPTR | WZ differs at record n, and the step of record n-1 is one of: 22, 2A, DD 22, DD 2A, FD 22, FD 2A, ED 43, ED 4B, ED 53, ED 5B, ED 63, ED 6B, ED 73, ED 7B, ED 67, ED 6F, ED A1, ED A9, ED B1, C0, C8, C9, D0, D8, E0, E8, F0, F8, the DD and FD forms of those nine, D3, DD D3, FD D3 (the files with `memptr` in `t80-vectors.md`). Then WZ is not compared until it is equal again (K1 carry, counted). While carrying, F differing only in bits 3 and 5 at the record after BIT n,(HL) (CB 46, 4E, 56, 5E, 66, 6E, 76, 7E) is **K1, stop** | V |
| K2 | IORQ in two T-states | in an `in` or `out` call, at `pos` 2: JS `----`, HDL `r--i` (in) or `-w-i` (out); every other field equal. Which matches the real Z80 is **U** (say so in the report) | V for T80; U for the chip |
| K3 | DD/FD INC/DEC DE | BC or DE (and nothing else in `regs`) differs at the record after a step DD 13, DD 1B, FD 13 or FD 1B | V; **stop** (the machines' states now differ) |
| K4 | LD A,I/R P/V latch | at the record after an acknowledge whose previous step was ED 57 or ED 5F, F differs only in bit 2 | V (one scenario); **stop** |
| K5 | MEMPTR after an IM 2 acknowledge (F-20) | WZ differs at record n, record n-1 is an acknowledge and the JS record n-1 has IM 2: JS WZ = the handler address, T80 another value. Then WZ is not compared until it is equal again (K5 carry, counted). While a K5 carry runs, the BIT n,(HL) case of K1 is **KNOWN STOP K5**. After an IM 0 or IM 1 acknowledge a WZ difference stays unknown (`memptr`) | V for T80 (int-mix); the JS value is C (Fuse and our core set WZ to the new PC; Zilog does not document WZ); U for the chip |
A step's opcode bytes are taken from the JS rows: `din` at row 3 of its fetch rows, in order (the first two or three bytes are enough).
### 5.4 Exit codes and the report
0: rows and records equal to the end, apart from known differences (prints `MATCH`, rows, records, known counts). 1: an unknown
difference. 3: a known "stop" (prints `KNOWN STOP K<n>`, then the same report as 1). 2: unreadable input, headers that disagree
(scenario, frames, startTick, roms) or a version other than 1.
The report for the first unknown difference (or a known stop) is the rule 1 printout, and nothing is rerun to get it:
```
FIRST DIFFERENCE  kind bus_addr  row 152314  tick 1218512  frame 2  T 16848 in the frame (line 75, T 48 in the line)
  JS : addr 6014 din 3a dout -- RD- WR- MREQ- IORQ-  (read, pos 1)
  HDL: addr 6013 din 3a dout -- RD- WR- MREQ- IORQ-
  step: record 41022 at row 152311, type instruction, bytes 32 00 80 (PC 6013)
  registers at that step      JS                         HDL
     PC 6013 SP ff00 AF 0744 BC 0100 ...   (one line each side, all fields of section 3, differing ones marked *)
  registers at the step before  (same two lines)
  the 20 rows before (row, tick, then each side: addr din dout pins M1 RFSH INT STOP, a K mark on known rows):
  ...
  known so far: K1 12 (carry 40), K2 380, K3 0, K4 0, K5 3 (carry 3)     masks: M1-M5 (M5 41 records)
```
`--json FILE` writes the same as one object (`result`, `kind`, `row`, `tick`, `frame`, `known`, `context`, `registers`), which the tests read.

## 6. Scenarios (`scenarios.mjs`)
- **boot:** a fresh `createMachine({ homeRom, exRom })` (ROMs from `tests/lib.mjs`), traced from tick 0. The JS state at row 0 is the
  reset state; the bench loads it, so T80's own reset values are not compared (the real chip's are undefined apart from PC, I, R, IFF and IM).
- **int-mix** (interrupts at many offsets, contention, a halt, a K1 and K2 case): a fresh machine; before tracing, write into `m.memory.ram`
  (indexed by CPU address) and set `m.cpu.state`: PC 6000, SP FF00, IM 2, I 90, IFF1 0, IFF2 0, IX 8000, IY 5C3A, HL 4000, every other register 0.
  Bytes (hex):
  - `6000`: FB 00 7E 34 21 00 80 E5 E3 E1 DD 34 05 DB FE E6 07 D3 FE 21 00 40 32 00 80 ED 5B 00 80 3A 20 80 3C 32 20 80 E6 07 47 04 10 FE 3A 10 80 E6 03 20 01 76 C3 01 60
    (EI; loop: NOP; LD A,(HL); INC (HL); LD HL,8000; PUSH HL; EX (SP),HL; POP HL; INC (IX+5); IN A,(FE); AND 7; OUT (FE),A; LD HL,4000;
    LD (8000),A; LD DE,(8000); LD A,(8020); INC A; LD (8020),A; AND 7; LD B,A; INC B; DJNZ $; LD A,(8010); AND 3; JR NZ,+1; HALT; JP 6001)
  - `90FF`: 00, `9100`: 92 (the IM 2 vector for the bus value FF)
  - `9200`: F5 3A 10 80 3C 32 10 80 F1 FB ED 4D (PUSH AF; LD A,(8010); INC A; LD (8010),A; POP AF; EI; RETI)
  The loop sits in contended memory (`$6000`), its pass length changes with the counter at `8020` (DJNZ 1 to 8 times), so the frame
  interrupt lands at many places; one frame in four it lands in HALT. 20 frames.
- **dd13** (the K3 stop path, on real T80 behaviour): fresh machine, PC 8000, SP FF00, IFF1 0, IM 1, other registers 0; at `8000`:
  11 34 12 01 78 56 DD 13 00 18 FD (LD DE,1234; LD BC,5678; INC DE behind DD; NOP; JR to the NOP). 1 frame.

## 7. Tests and units
### `tests/fpga-trace.mjs` (unit `fpga-trace`, in `--all`): exit 77 with "NOT RUN" when `toolsOk()` from `../fpga/sim/t80/lib.mjs` is false
1. `shapes.mjs` rows equal `tests/z80-bus.js` recorder rows for one call of each kind (fetch, read, write, idle 3, in, out).
2. **boot, 5 frames:** writer self-checks pass; the bench runs; compare exits 0. Print the known counts.
3. **The holds change nothing:** the same with `--no-regs`; its `.rows` equals the run of 2 byte for byte after the header. Repeated on int-mix (acknowledges, HALT, IM 2; end review finding 4).
4. **int-mix, 20 frames:** compare exits 0; K1 > 0, K2 > 0 and K5 > 0 (the known marking works on real T80 output); acknowledge records: the
   same count on both sides, at least 19.
5. **dd13, 1 frame:** compare exits 3, `KNOWN STOP K3`, at the record after the DD 13 step (row of the NOP's fetch).
6. **The deliberate one-cycle change, end to end:** R = the first record row at or after row 600,000 of int-mix whose JS address differs
   from the JS row before it. Bench with `--slip R`: compare exits 1 with the first difference at **row R exactly**, kind `bus_addr` or `pins`.
7. **Each kind is found where it was put** (on copies of int-mix's HDL files, changed by the test; each must exit 1 at that row or record
   with that kind, and the JSON must hold 20 context rows and both sides' registers): an address bit flipped on a non-stop, non-acknowledge
   row (`bus_addr`); `dout` changed on a write row (`bus_data`); IORQ set on a read call's `pos` 2 row (`pins`, not K2); on an `out` call's
   `pos` 2 row, pins set to `-w--` (`pins`, not K2); B changed in an instruction record (`regs`); one record removed (`boundary`);
   STOP set on a row (`input`); the last row cut off (`length`).
Run time of the fast unit, once built: under 30 s (`PLAN.md` rule 3); write the measured time in `figures/trace.md`.
`tests/run.mjs`: `'fpga-trace': test([...MACHINE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/tools.lock'])`.

### `tests/fpga-trace-boot.mjs` (unit `fpga-trace-boot`, step-end): 300 frames of boot (as `bootedMachine`)
The JS machine's screen must then contain "Timex Computer" (`screenText` from `tests/lib.mjs`), so the trace is known to cover the
boot; then the bench and the compare. It passes on exit 0. Exit 1 or 3: the unit fails, the report goes in `figures/trace.md`, and an
unknown difference goes to the stuck page as section 0 says. It keeps the trace files only on failure (about 140 MB a side).
`'fpga-trace-boot': stepEnd(test([...MACHINE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/tools.lock']))`.
Run it once at the step's end, under the heavy lock.

## 8. Parts (commit and push each when its tests pass)
1. `format.mjs`, `shapes.mjs`, `scenarios.mjs`, `js-trace.mjs`, test 1 and the writer's self-checks on boot and int-mix (JS only).
2. `build.mjs`, `trace_bench.cpp`, `known.mjs`, `compare.mjs` (boot already has port cycles, so K2 marking is needed for test 2); tests 2 and 3.
3. The `int-mix` and `dd13` runs and the mutation tests: tests 4 to 7; the unit in `tests/run.mjs`.
4. The boot unit, `figures/trace.md`. One STATUS line per part, in your report (only the orchestrator edits `docs/STATUS.md` tonight).
Mid-step Opus review after part 2, end review after part 4 (`PLAN.md` section 5).

## 9. Out of scope
No T80 patch (the DD/FD fix is a later part, F-19); no change to `core/`; no SCLD, memory, contention or interrupt HDL (F4); speeds above
1x; NMI; the display (F4 compares frames as pixels); the Gowin post-synthesis netlist trace (`PLAN.md` section 4: a later part, briefed
by Opus after F3); the reuse list (awaiting the owner, `docs/OWNER_QUESTIONS.md`; F3 does not depend on it).

## 10. Left open for F4 (not needed for F3; no owner question)
Where the real SCLD stops the clock inside a cycle (the JS model puts the wait before T1, or after T1 for ULA ports; F4 takes it from the
Technical Manual and `docs/ACCURACY.md`, and the compare may then need to compare stops per bus call instead of per row: Opus decides at
F4); the INT pulse the SCLD drives (the JS hold of 32 T is Fuse's figure, unknown on real hardware); the IORQ timing the SCLD's port
decode needs (K2). No question for the owner comes out of F3.
**For F4 (inputs on stop rows):** the bench writes the INT of row j (the row after the last running row) on a stop row, and the compare requires the inputs to be equal on every row. On the stock machine INT is up at video T 0 to 31 and contention starts at T 8991 (`core/contention.js`), so no stop row falls inside the INT window and the two agree. When the SCLD's stops can fall in that window, a stop row's INT flag needs a rule (compare the input as driven, or as the JS row has it); Opus decides at F4.
