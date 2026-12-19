# F3: the trace compare (results)

Marks: V = measured here, once; C = consensus or arithmetic; I = inferred or our choice; U = unknown. Spec: `fpga/F3_BRIEF.md`. Code: `fpga/sim/trace/`
(`format.mjs`, `shapes.mjs`, `scenarios.mjs`, `js-trace.mjs`, `trace_bench.cpp`, `build.mjs`, `known.mjs`, `compare.mjs`). Units: `fpga-trace` (fast, in `--all`),
`fpga-trace-boot` (step-end). Measured 2026-12-19 on the build machine, one run each.

## What it is
The JS machine (stock, 1x) is run one instruction at a time and every CPU T-state is written (a row, 8 bytes) with every step (a record, 36 bytes).
T80 (the converted Verilog of F2, in Verilator) is then driven T-state by T-state with **only the inputs** of that trace (data bus, interrupt
line, clock stop) and writes its own outputs and registers in the same format. The compare prints the first difference. The bench never reads a
JS output (`trace_bench.cpp` reads bytes 3 to 5 of a row, masked to the input bits, and record 0 of the JS `.ins`).

## Speed and size (V)
| | rows a second | notes |
|---|---|---|
| JS writer | 3.5 million (boot 5 frames), 5.9 million (int-mix 20 frames), 12.9 million (boot 300 frames) | includes the self-checks (rows x 8 against bus ticks on every call, INT rows against every taken interrupt) |
| T80 bench | 0.77 million (boot 5 frames and int-mix 20 frames), 0.93 million (boot 300 frames: 19.0 s) | one clock edge a row, plus one extra edge per instruction for the register read (not a row); printed by both units |
All speeds are from the final logs of the two units (`out/tests/fpga-trace.log`, `fpga-trace-boot.log`), one run.

| Trace | rows | records | rows file | ins file |
|---|---|---|---|---|
| boot, 5 frames | 293,442 | 36,685 | 2.3 MB | 1.3 MB |
| int-mix, 20 frames | 1,173,762 | 121,612 | 9.4 MB | 4.4 MB |
| boot, 300 frames | 17,606,401 | 1,777,646 | 140.9 MB | 64.0 MB |
The header is **1,024 bytes** (F-22; the brief said 256, the listed fields are 394 and 477 bytes), which makes every file 512 bytes longer than the first build's (boot 5 frames: rows 2,348,560 bytes, ins 1,321,684; the MB figures above do not change). The HDL side is the same size as the JS side.

Run times (V): the bench's Verilator build took about 2.5 minutes the first time (it is skipped while the Verilog, `trace_bench.cpp` and `tools.lock` are unchanged); the
fast unit `fpga-trace` takes **8 s** once built (limit 30 s); the boot unit takes **23 s** after the build (JS trace 1 s, bench 19.0 s, the rest compare and counting).

## Results by scenario (V)
| Scenario | Result | Known differences seen |
|---|---|---|
| boot, 5 frames | MATCH | K2 1 |
| **boot, 300 frames** (the step-end unit) | **MATCH**: 17,606,401 rows, 1,777,646 records, 193 interrupt acknowledges (IM 1) on each side (counted by the unit), the traced machine's own screen shows "Timex Computer" at the end | K1 118,529 (carry 197,668), K2 1,722, K3 0, K4 0, K5 0, carry restarts 39,840; mask M5 871 records |
| int-mix, 20 frames | **MATCH**: 1,173,762 rows, 121,612 records, 19 acknowledges on each side, one frame in four ending in HALT. It first stopped at the first acknowledge (row 58,708: WZ differs after an IM 2 acknowledge, `fpga/stuck/F3-1.md`); Opus approved that as **K5** (F-20) | K1 2,236 (carry 0), K2 4,472, K3 0, K4 0, **K5 19** (carry 19; the unit checks K5 = the acknowledges), carry restarts 1, M5 2,722 records |
| dd13, 1 frame | KNOWN STOP K3 at row 30, the NOP after DD 13 (BC 5679 on T80, 5678 expected) | K3 1 |
| bitk1, 1 frame (LD HL,(07FF); BIT 0,(HL)) | KNOWN STOP K1 at row 28, the JR's fetch (JS F 5c, T80 F 54: bits 3 and 5 from WZ 0800 against 07ff) | K1 2 |
| bitk5, **2 frames** (IM 2, EI, HALT; handler at A800 starts with BIT 0,(HL)) | KNOWN STOP K5 at row 58,720, the fetch of A802 (JS F 38 bits from WZ A800, T80 F 10 from WZ 8000) | K5 2 |
With one frame, bitk5 matches with K5 0: the interrupt comes at the end of frame 0, after the last traced row, so the acknowledge needs frame 1. The T80 WZ values in these two stops are what the run shows (V); that T80 would do this was inferred beforehand (I), and both stopped as predicted.
K4 (LD A,I then an interrupt) is not exercised by any scenario here (F2's `ld_a_i_int` scenario saw it once). The IM 1 acknowledges of boot match
(WZ included); the WZ difference is in IM 2 (K5, approved, F-20; the chip's own value is U) (T80 leaves WZ at an unrelated value, 8000 in the case shown; the JS sets it to the handler address).

## The planted changes (V, `tests/fpga-trace.mjs`)
| Planted in the HDL files of int-mix | Found |
|---|---|
| T-state slipped (`--slip R`, R = first record row at or after 600,000 whose address differs from the row before: 600,045) | row 600,045 exactly, `bus_addr` |
| address bit flipped, row 200,007 | row 200,007, `bus_addr` |
| `dout` changed on a write row, 300,002 | row 300,002, `bus_data` |
| IORQ set on a read call's second row, 400,008 | row 400,008, `pins` (not K2) |
| an `out` call's second row set to `-w--`, 528,412 | row 528,412, `pins` (not K2) |
| B changed in a record | the record's row 350,904, `regs` |
| one record removed | row 528,212, `boundary` |
| STOP set on a row, 700,000 | row 700,000, `input` |
| last row cut off | row 1,173,760 (the shorter file's last row), `length`; the report says `length: JS 1173762 rows, HDL 1173761 rows; the shorter ends at row 1173760, row 1173761 missing` and the JSON has `rows` (F-23) |
Each report held the 20 rows before and both sides' registers.

Planted in the registers of copies of int-mix (each must be found at its record; the rules of K1, K5 and M5 must not over-match):
| Planted | Found |
|---|---|
| a K1 carry running, the JS WZ changed in the step before (no K1 step), T80's WZ set to the JS one xor 1 | row 58,732, `memptr` (the old rule counted it as carry) |
| WZ bit 0 flipped, no carry, step before neither K1 nor acknowledge | row 58,736, `memptr` |
| IFF2 flipped | row 4,160, `iff_im` |
| EI bit flipped | row 4,160, `ei` |
| T80 Q cleared where the JS has Q set | row 58,900, `q` |
| T80 Q set where the JS has none and F is not 0 | row 4,160, `q` |
| T80 Q set where the JS has none and F is 0 | MATCH, M5 2,723 (one more than 2,722) |
| JS copy: the first acknowledge's IM set to 1 | row 58,708, `memptr` (the next record) |
| JS copy: the JS WZ after the first acknowledge is not the handler address | row 58,708, `memptr` |

## What F3 does not cover
- **Simulation only (Verilator); nothing has run on the board.**
- **Contention is replayed, not checked:** the STOP rows come from the `core/contention.js` table and T80 is only shown to obey them. That the SCLD stops the clock at the right times is checked in F4. The rule "sample the interrupt before any wait" is not exercised on stock (INT is up at video T 0 to 31; contention starts at T 8991).
- **The display is not compared.** PLAN F3 says frames as pixels; the brief (section 9) moves that to F4; not built.
- **The masks and what each hides:**
  - M1 MREQ is not compared on rows where the JS row has RFSH (the refresh rows): a wrong MREQ there on T80 would not be seen. (End review finding 8: it was "either side" and is now the JS row only.)
  - M2 the M1, RFSH and HALT pins are recorded but not compared: a wrong M1 or RFSH or HALT pin on T80 would not be seen.
  - M3 the acknowledge cycle's address and pins are not compared: when T80's IORQ and M1 come in an acknowledge, which F4's SCLD needs to put the vector on the bus, is not checked (only that the next record falls on the same row).
  - M4 stop rows: outputs are not compared, so it is not checked that T80 holds its pins while CEN = 0.
  - M5 Q (above): hides nothing.
- **T80 takes interrupts where the JS machine does** is shown (193 acknowledges in boot and 19 in int-mix land on the same rows, and from HALT), but only for an INT that rises at the start of the 32 T window.
- **The register read:** the bench holds the bus one extra clock to read registers; the rows are the same byte for byte with `--no-regs` on boot (5 frames) and on int-mix (acknowledges, HALT, IM 2), and the bench's `WAIT_n` is low on an acknowledge's T2 edge too, which is shown to change nothing.

## What the compare does not do (I)
- It reads the JS trace's `cycle` and `pos` (JS side only) for the masks and K2; the bench does not.
- Mask **M5** (Q) is not in the brief; approved as built (F-21). It skipped 871 records of the boot trace and 2,722 of int-mix. It hides nothing: after an instruction that wrote F = 0 the real Q is 0, the same as after one that wrote nothing, so no later SCF or CCF can differ (the other way, JS Q set and HDL Q clear, is always a `q` difference).
- **K5 and the 19 acknowledges of int-mix (end review findings 1 and 2):** the first build let a running carry swallow any WZ difference, so the 19th acknowledge (it fell inside a K1 carry) was counted as K1 carry and K5 was 18. Now a carry holds only while WZ is what it was at the last record that has both sides' registers; a changed WZ that still differs ends it and is explained afresh (K1 step, or an IM 2 acknowledge whose JS WZ equals the JS PC, else `memptr`). K5 is now 19 = the acknowledges, and boot's carries restart 39,840 times (K1 118,529 starts), with no unknown difference. K5 is 0 in the boot trace (IM 1 only).
- A stop in the middle of a bus cycle is compared row by row, not per bus call (the brief's section 10 leaves that for F4).
- NMI is never driven (stock machine); speeds above 1x and extra devices are refused by the writer.
- The bench runs the Verilog that GHDL and Yosys make from the VHDL, not the VHDL Gowin builds (`PLAN.md` section 4); the post-synthesis netlist trace is a later part.
