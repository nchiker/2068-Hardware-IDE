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
| JS writer | 3.4 to 6.3 million (5 to 20 frames), 12.7 million (300 frames) | includes the self-checks (rows x 8 against bus ticks on every call, INT rows against every taken interrupt) |
| T80 bench | 0.70 million (5 to 20 frames), 0.90 million (300 frames: 19.7 s) | one clock edge a row, plus one extra edge per instruction for the register read (not a row) |
| compare | 17.6 million rows and 1.78 million records in under 3 s | |

| Trace | rows | records | rows file | ins file |
|---|---|---|---|---|
| boot, 5 frames | 293,442 | 36,685 | 2.3 MB | 1.3 MB |
| int-mix, 20 frames | 1,173,762 | 121,612 | 9.4 MB | 4.4 MB |
| boot, 300 frames | 17,606,401 | 1,777,646 | 140.9 MB | 64.0 MB |
The header is **1,024 bytes** (F-22; the brief said 256, the listed fields are 394 and 477 bytes), which makes every file 512 bytes longer than the first build's (boot 5 frames: rows 2,348,560 bytes, ins 1,321,684; the MB figures above do not change). The HDL side is the same size as the JS side.

Run times (V): the bench's Verilator build took about 2.5 minutes the first time (it is skipped while the Verilog, `trace_bench.cpp` and `tools.lock` are unchanged); the
fast unit `fpga-trace` takes **9 s** once built (limit 30 s); the boot unit takes **24 s** after the build (JS trace 2 s, bench 20 s, compare 2 s) plus the
`bootedMachine` check.

## Results by scenario (V)
| Scenario | Result | Known differences seen |
|---|---|---|
| boot, 5 frames | MATCH | K2 1 |
| **boot, 300 frames** (the step-end unit) | **MATCH**: 17,606,401 rows, 1,777,646 records, 193 interrupt acknowledges (IM 1), the screen shows "Timex Computer" at the end | K1 78,689 (carry 237,508), K2 1,722, K3 0, K4 0, K5 0; mask M5 871 records |
| int-mix, 20 frames | **MATCH**: 1,173,762 rows, 121,612 records, 19 acknowledges on each side, one frame in four ending in HALT. It first stopped at the first acknowledge (row 58,708: WZ differs after an IM 2 acknowledge, `fpga/stuck/F3-1.md`); Opus approved that as **K5** (F-20) | K1 2,236 (carry 2), K2 4,472, K3 0, K4 0, K5 18 (carry 18), M5 2,722 records |
| dd13, 1 frame | KNOWN STOP K3 at row 30, the NOP after DD 13 (BC 5679 on T80, 5678 expected) | K3 1 |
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

## What the compare does not do (I)
- It reads the JS trace's `cycle` and `pos` (JS side only) for the masks and K2; the bench does not.
- Mask **M5** (Q) is not in the brief; approved as built (F-21). It skipped 871 records of the boot trace and 2,722 of int-mix. It hides nothing: after an instruction that wrote F = 0 the real Q is 0, the same as after one that wrote nothing, so no later SCF or CCF can differ (the other way, JS Q set and HDL Q clear, is always a `q` difference).
- **K5 and the 19 acknowledges of int-mix:** K5 counts 18, as F-20 expected. The 19th (record 20,056) fell inside a K1 carry that was already running, so its WZ difference was counted as K1 carry (V, a throw-away print of the compare, removed). K5 is 0 in the boot trace (IM 1 only). K5's BIT n,(HL) stop during a carry has no planted test.
- A stop in the middle of a bus cycle is compared row by row, not per bus call (the brief's section 10 leaves that for F4).
- NMI is never driven (stock machine); speeds above 1x and extra devices are refused by the writer.
- The bench runs the Verilog that GHDL and Yosys make from the VHDL, not the VHDL Gowin builds (`PLAN.md` section 4); the post-synthesis netlist trace is a later part.
