# Engine core brief: measure the SCLD 2 drawing engine core in Gowin, alone (for the Sonnet builder)

Written 2026-12-20 by an Opus designer (owner approved Opus for the runbook roles) after the audit of the SCLD 2 fit study (`fpga/SCLD2_FIT.md`, commit 730da2c) named the engine as the one figure that decides the board. **This brief is the spec; its decisions are F-67 to F-72 in `DECISIONS.md`.** Where it and older text differ, this brief wins. A choice that is not here is a design question (`fpga/stuck/EC-<n>.md`), never decided by the builder. No HDL was written with this brief; nothing in it is measured unless marked V.

Marks: **V** measured (bench, tool report; one run, one seed), **C** arithmetic on V or documented figures, **I** our choice or an estimate, **U** unknown. The reference is `core/scld2.js` (cited as **JS** with line numbers at commit 730da2c); it is never changed and never the side under test.

## 0. Rules for this step
- **Do not touch:** `core/` (a stop), `~/Projects/LeapNext`, `~/2068-Leap`, the board (no `openFPGALoader`, no serial tools), `fpga/vendor/`, `docs/FPGA_ARCHITECTURE.md`, `fpga/build/build.mjs` (an F7 builder may be editing it; this step has its own build script).
- Commit with `git commit -m ... -- <your paths>` and push `main` after each part whose tests pass; never `git commit -a` (another builder works in the repo); no force-push, no branch; a rejected push is reported, not pulled. End commit messages with the attribution line the orchestrator gives you.
- Before editing a shared file (`tests/run.mjs`, `fpga/DECISIONS.md`, `fpga/figures/budget-by-module.md`, the docs) run `git status <file>`; if another agent has it modified and uncommitted, leave it and add your change in your next part.
- **The one Gowin build** runs under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. Verilator runs are not heavy.
- Two strikes (`fpga/PLAN.md` section 2). Only the impacted tests, once: `node tests/run.mjs --all --jobs 4`. One STATUS line per part goes in your report (the orchestrator writes `docs/STATUS.md`).
- **Every first difference is printed** (command index, its parameters, the item, expected and got): nobody reruns a test to find out why.

## 1. What this step builds, and what it does not
**Builds:** the SCLD 2 drawing engine core in Verilog (`fpga/rtl/scld2/`), written to be reused in the machine: the rectangle mover for commands 1 (clear), 2 (scroll), 4 (box) and 5 (copy), with window clip, the covered map, 16-colour half-byte masks, overlap direction and whole-cell records; the line machine for commands 7 (line, with the area and stock's rule and its answers) and 8 (point); the pacing counter that keeps the engine busy for the simulator's time; a minimum register front (`$41`, `$47`, `$4A`, `$50-$59`); a memory port with a modelled interface. A Verilator bench compares it with `core/scld2.js` command by command, picture row by row. Then **one** Gowin synthesis and place-and-route of the core alone (no board, no machine) gives the figures.

**Not built:** commands 3, 6, 9, 10, 11; questions `$80-$84`; the watch, stock view drawing, letter/pixel coming, colour operations `$4B-$4F`; the covered-map recompute (windows 2-7, part K); the cell-record RAM and its clear on a mode write (part C); the video memory controller, bursts and the crossing into `clk_sd` (part B); the display, sprites, palette; the register pair `$27`/`$2F` decode and the CPU wait into the T80; `$5B-$5D`; anything on the board. Out-of-scope command numbers written to `$52` are refused (status bit 0) in this front, where JS would run them; the bench never writes them.

## 2. The decisions in short
**F-67 Scope, place and reading.** The core is measured before any SCLD 2 stage (fit study section 8 step 0). It runs in `clk_mach` (28.224 MHz, F-37); Fmax is reported, and if it reaches 112.896 MHz the core could sit in `clk_sd` (C). The figure compared with the audit's thresholds is **E_core: the own cells of the engine modules** (`scld2_engine`, `scld2_rect`, `scld2_line`, `scld2_point`, `scld2_pace`), from Gowin's per-module synthesis report, plus the same sum scaled to place and route (C). The front and the wrapper are reported apart; the wrapper is subtracted. Section 9 gives the reading.

**F-68 The memory port (32-bit words, one request at a time).** Picture memory is the 512K of video memory as 32-bit words (the SDRAM's width, F-36). Ports, all in `clk_mach`:

| Signal | Dir | Meaning |
|---|---|---|
| `m_req` | out | a request is presented; held with its fields until `m_ack` |
| `m_we` | out | 1 write, 0 read |
| `m_addr[16:0]` | out | word address: byte address A[18:2] |
| `m_be[3:0]` | out | write byte enables; bit i = byte 4·addr + i; reads return all 4 bytes |
| `m_wdata[31:0]` | out | bits 8i+7..8i = byte 4·addr + i (little-endian lanes) |
| `m_ack` | in | the request is taken at this clock edge (fields sampled) |
| `m_rvalid`, `m_rdata[31:0]` | in | read data, exactly one per read, at least one clock after its `m_ack` |

Rules: requests are served in the order given; a read after a write sees the write; writes are posted (the core may present its next request the clock after a write's `m_ack`); **at most one read outstanding** (no new request between a read's `m_ack` and its `m_rvalid`). Why: a 32-bit word carries two simulator slots, so one 4-clock job per word already meets the paced rate of 2.016 clocks a slot for fills and copies (C: 2 slots per 4 clocks); a burst interface is the controller's business (F12), not the core's. In 16 colours a lone half-byte is a read-modify-write of its word (byte enables are byte-wide); in 256 colours every write uses byte enables and never reads first.

**F-69 Cell records and the covered map are ports, not memories.**
- Records: `r_addr[12:0]` = {picture, cell[11:0]}, cell = (py>>3)·cols + (px>>3) (< 3,072); `r_re` (data in `r_q` the next clock), `r_we` with `r_d`; one access a clock (a block RAM port). Record word `[7:0]` ink, `[15:8]` paper, `[16]` BRIGHT (flags bit 2), `[17]` FLASH (flags bit 3), 18 bits (the fit study's packing, C row).
- Covered map (drawn picture's geometry, one map): `c_addr[11:0]` = cell, `c_q` the next clock; `any_cov` a level. Both RAMs, the map's recompute and the records' clear on a mode write live in the bench (and later in parts C and K), so their cost is **not** in this measurement.

**F-70 Pacing, exact.** The engine stays busy for P = ceil(252·n / 125) clocks after the clock c0 in which the command write is performed, where n is the command's **tally** of simulator slots (JS 115 `ticksOf`: 28,224,000 / 14,000,000 = 252/125 exactly; the JS division is exact, C). `scld2_pace`: a signed 30-bit debt, set to 0 at c0; every clock it adds (v·252 = (v<<8) − (v<<2)) for the slots v reported that clock and subtracts 125; the negative end saturates at −2^29. `busy = run | (debt > 0)`, where `run` is the real work. So busy ends at max(P, R), R the clock real work ends; when R ≤ P the RTL equals JS to the clock. **n is computed from the JS counting rules (section 4.5), never from the port's accesses.** `dbg_tally[19:0]` (slots since c0; at most 589,824 = a 16-colour pixel copy of mode 5, C) is a bench output. Command 0 and a mode write clear the debt; real work, if any, finishes (JS draws a command whole at once, so stopping mid-way would differ).

**F-71 The minimum front.** `scld2_front` holds the registers below with the JS semantics (JS 1082-1198), the waits of JS (`waitFree`), and a CPU port (section 4.1). Parameters (2 sets x 32 bytes) and window records (8 x 16 bytes) are Verilog arrays with synchronous write and asynchronous read, so Gowin can map them to RAM16. A mode write resets the window records by a 128-clock sweep; accesses to `$55` and command writes wait during the sweep (status busy does not show it). The front's cost is reported as a partial measure of the fit study's row D, not counted in E_core.

**F-72 The bench and the measurement.** JS runs the command sequences first and writes the expected state after every command; the Verilator bench runs the same sequences and stops at the first difference with a full dump; Node prints that difference by picture row. Memory models A (zero wait), B (random stalls) for correctness and C (4 clocks a job) for the throughput table. One planted fault per kind. One Gowin build with a shift-register wrapper (the F1 method, `fpga/figures/src/w_stock.v`), the wrapper's own cells read from the per-module report and subtracted.

## 3. Facts used (from the reference and the register list)
| Fact | Where |
|---|---|
| Modes 1-6: width 256/256/512/512/512/512, height 192/192/192/192/384/384, colours 16/256 alternating, bytes a line 128/256/256/512/256/512, cells 32x24, 64x24, 64x48; mode 0 refuses every command | JS 119-128, 911; `SCLD2_REGISTERS.md` Mode table |
| Picture p at byte p·196,608 (0x30000) of video memory; line y at y·lineBytes; 16 colours: left pixel in the high half-byte | JS 140, 270-274 |
| Window box: window 0 = stock view (modes 1-2: left = `$58`·8, top = `$59`·8, size to the picture's edge) or whole screen (3-6), clipped by the covered map; window n ≥ 1: left w[0]·8, top w[1]·8, size max(0, min(w[2], cols − w[0]))·8 and the same for rows, not clipped | JS 642-650 |
| Colours: `basic` = window 0, modes 3-6, the ROM's set current. Clears (1, 2, 4): basic ? ink p29, paper p30, flags p31 & 0x0C : w[6], w[7], w[8]. Lines and points: basic ? ink p26, flags p28 (bits 0-5) : w[6], w[8] & 0x0F | JS 656-659 |
| shade(c, bright) = (bright and c < 8 ? c \| 8 : c) & (256 colours ? 0xFF : 0x0F) | JS 259 |
| Fill, copy, scroll, clear, box, line, point exactly as written | JS 708-763 (point, line), 767-799 (fill), 805-879 (copy), 881-885 (scroll), 908-942 (command) |
| Slots: a run of bytes [A, B) counts Wd(A,B) = B > A ? ((B−1)>>1) − (A>>1) + 1 : 0; a pixel write 1 (256) or 2 (16); a pixel read 1 | JS 152-153, 266-279 |
| Waits: writes of `$50`, `$51`, `$53`, `$55`, `$47`, `$52` (not command 0) and reads of `$55`, `$57` wait while busy; everything else at once | JS 1091-1172 |
| A mode write: mode, drawn = shown = 0, both pictures' records cleared, windows reset (w[2] = n < 2 ? cols : 0, w[3] = n < 2 ? rows : 0, w[7] = 7, the rest 0), busy cleared; parameters, window select and indexes kept | JS 627-631, 1017-1040 |

## 4. Exact formats
### 4.1 The front's ports and registers (`scld2_front`)
CPU port: `cpu_req`, `cpu_we`, `cpu_reg[5:0]` (register − `$40`), `cpu_wdata[7:0]`; out `cpu_ack` (one clock: the access is performed at this edge), `cpu_rdata[7:0]` (with `cpu_ack`), `cpu_wait` (the access is held). `bank_in` (input; current set = `$4A` bit 0 OR `bank_in`; the bench ties it 0, the wrapper drives it). Synchronous active-high `rst` gives JS `reset()` values (mode 0 with the windows of a 32 x 24 shape).

| Reg | R | W |
|---|---|---|
| `$41` | mode | 0-6, else 0; the effects of section 3's last row on the front (drawn 0, window sweep, debt cleared); **waits while `run`** (hardware only: JS never sees a late engine) |
| `$47` | drawn | bit 0; waits |
| `$4A` | regset | bit 0 |
| `$50` / `$51` | index / data (index + 1 mod 32) of the current set | the same; both writes wait; reads do not |
| `$52` | status: bit 7 busy, bit 0 refused (bit 6 always 0: only command 3 sets it) | command: status := 0; 0 = stop (no wait, clears the debt); 1, 2, 4, 5, 7, 8 start the engine (mode 0: refused); others refused; waits unless 0 |
| `$53` | window of the current set | & 7; waits |
| `$54` / `$55` | index / data of window `$53`'s record (index + 1 mod 16) | the same; `$55` reads and writes wait |
| `$56` / `$57` | answer index / answer byte (index < 5 and an answer set: byte, else 0; index + 1 mod 256) | `$56` any; `$57` read waits |
| `$58`, `$59` | plain registers into the box | plain (no record clear, no redraw: the bench writes them only right after a mode write, section 6) |
Other registers read 0 and ignore writes. Engine side: `go` (one clock), `cmd[3:0]`, `mode[2:0]`, `drawn`, `romset` (current set is 1), `win[2:0]`, `view_left[7:0]`, `view_top[7:0]`; parameter read `p_idx[4:0]` → `p_q[7:0]` (current set, combinational); window record `w_idx[3:0]` → `w_q[7:0]` (window `win`, combinational), `w_we`, `w_wd[7:0]` (the engine writes cursor bytes 4, 5); answers `ans_we`, `ans[39:0]` = {y hi, y lo, x hi, x lo, stopped} (byte 0 in [7:0]); `busy`, `run` from the engine, `stop` to it.

### 4.2 Picture addresses
Byte address A[18:0] = pbase + (py << lsh) + (256 colours ? px : px >> 1), pbase ∈ {0, 0x30000}, lsh 7, 8 or 9 by lineBytes; word = A[18:2], lane A[1:0]; 16 colours: px[0] = 0 is bits [7:4] of the byte. Highest address 0x30000 + 383·512 + 511 = 393,215 < 2^19 (C). Coordinates: parameters are 16-bit signed (JS `s16`), sums 17-bit signed; box left and top 10 bits, width and height 10 bits; a box with width or height ≤ 0 is empty for every command (nothing drawn, no record, tally 0).

### 4.3 The engine's sequence for one command (`scld2_engine`)
1. **Load** (from `go`): mode, drawn, win, romset latched; parameter bytes 0-15 and, when `basic`, 26, 28, 29, 30, 31; window bytes 0-3 and 5-8; one byte a clock through `p_idx`/`w_idx`. The command's working values go into the engine's own registers (x, y, w, h, tx, ty, area 16 bits each; rows p13; p14; p15 bit 0; ink, paper, flags), because the front's store is a RAM.
2. **Box and colours** (section 3). 
3. **Run**: commands 1, 2, 4, 5 go to `scld2_rect` (2 = its copy then its fill, as JS `scrollUp`: by = min(p13, height >> 3)·8); 7 and 8 to `scld2_line` (8 = one point straight to `scld2_point`, box without the area; 7 = the area box: lines = p12 \| p13 << 8, if non-zero and below the height it replaces it). Only one unit is active, so the engine multiplexes the three ports by command.
4. **End**: cursor writes (command 1: w[4] = w[5] = 0; command 2: if w[5] ≥ p13 then w[5] −= p13; both unconditional, empty box or not); command 7 with stock's rule (p14 bit 0) writes the answers; the point unit's record cache is written back; `run` falls.

### 4.4 The units (here W and H are the box's width and height; picture x = box left + column)
- **`scld2_rect`: fills** (JS 767-799). Rows dy from max(0, y) to min(H, y + h) − 1, columns from max(0, x) to min(W, x + w) − 1; words of the run in ascending order, **one covered lookup per word** (a word starts at a picture x that is a multiple of 4 in 256 colours and of 8 in 16 colours, and cells start at multiples of 8, so a word never spans two cells: C), covered words skipped when the box is clipped and `any_cov`. 16 colours: an odd first or last pixel is a read-modify-write of its half-byte (it may share the word with whole bytes: one read, one write). Records when (x \| y \| w \| h) & 7 == 0: cells r from max(0, y >> 3) to min(H >> 3, (y + h) >> 3) − 1 (arithmetic shifts), c likewise, skipping covered cells when clipped; record = {flags & 0x0C, shade(paper), shade(ink)} with bright = flags bit 2.
- **`scld2_rect`: copies** (JS 805-871). x0 = max(0, −x, −tx), x1 = min(w, W − x, W − tx), y0, y1 likewise; empty when x1 ≤ x0 or y1 ≤ y0. Rows in descending order when ty > y, else ascending. **Whole path** (256 colours always; 16 colours when x + x0, tx + x0 and x1 − x0 are all even): each row moves bytes [S, E) of the source line to the destination line, descending when tx > x, else ascending, through a two-word funnel shifter (source and destination lanes differ by (S − D) mod 4); partial end words written with byte enables; when clipped and `any_cov`, the row is cut into pieces at every cell edge of the source and of the destination (JS 861-868: b = min(x1, a + 8 − ((x + a) & 7), a + 8 − ((tx + a) & 7))), pieces whose source and destination cells are both free are kept and **adjacent kept pieces merge** (this changes the tally, 4.5). **Pixel path** (16 colours otherwise): pixel by pixel, descending when tx > x, skipping a pixel whose source or destination cell is covered (when clipped); read the source word, read the destination word, write the merged half-byte. Source picture: p14 bit 7 ? p14 bit 0 : drawn; a copy from the other picture never overlaps. Records when (x \| y \| w \| h \| tx \| ty) & 7 == 0: cells = max(w >> 3, 0), lines = max(h >> 3, 0), order reversed by ty > y and tx > x (JS 829-844), a cell copied only when both places are inside the box (0 ≤ · < W, H) and free; read the source record (source picture), then write it (drawn picture): two clocks a cell.
- **`scld2_line`** (JS 737-758): long = max(\|dx\|, \|dy\|) (16 bits unsigned), short the other, sum (17 bits) starts at long >> 1; each of the long steps adds short, and if sum ≥ long subtracts long and steps both, else steps the long axis; positions stay inside the two end points (16-bit signed, C). With stock's rule: before drawing, x outside [0, width) stops (answers: stopped 1 and the previous point); y outside [0, area height) stops with that point. The first point is not drawn; the last is. Without the rule the answers are not written. One step a clock when the point unit can take it.
- **`scld2_point`** (JS 708-724): skip if x < 0, y < 0, x ≥ W, y ≥ H (no slots); cell; skip if clipped and covered (no slots); KEEP bits 4, 5 of the flags take BRIGHT/FLASH from the cell's record; colour = shade(ink, bright); on = OVER ? ((pixel ≠ record paper) == INVERSE) : !INVERSE (OVER reads the pixel); write on ? colour : paper; record := {flags & 0x0C, paper, on ? colour : record ink}. **A one-entry write-back record cache** (cell, record, dirty): consecutive points in one cell read the record once; written back when the cell changes and at the end (the final records equal JS's, C).

### 4.5 The tally (n), per run, from the JS rules only
- Fill run, row py, pixels [a, b) (picture x; picture and line bases are even, so only in-line offsets matter, C). 256 colours: Wd(a, b). 16 colours: T = 2·(a & 1); a′ = a + (a & 1); if b odd and b > a′: T += 2 and b′ = b − 1, else b′ = b; T += Wd(a′ >> 1, b′ >> 1). With covered cells, each run between covered cells is a run (cell edges are even: the sum is the same as JS's pieces, C).
- Whole-path copy, per **merged** piece [a, b): Wd(S, E) + Wd(D, D + E − S) with S, E, D the in-line byte offsets of JS 855.
- Pixel-path copy: 3 for each pixel copied (1 read + 2 for the 16-colour write).
- Point drawn: (OVER ? 1 : 0) + (256 colours ? 1 : 2); a skipped point or line step: 0.
- Records, loads, covered lookups: 0. Scroll: its copy plus its fill.

### 4.6 Throughput targets (clk_mach clocks; model A: `m_ack` with `m_req`, `m_rvalid` the next clock; the paced rate is 2.016 clocks a slot)
| Work | Target | Paced (C) |
|---|---|---|
| Fill words in a run (256: 4 pixels, 16: 8 pixels a word) | 1 clock a word | 4.03 a word |
| Whole-path copy | 2 clocks a destination word | 8.06 a word (2 + 2 slots) |
| Pixel-path copy (16 colours) | 4 clocks a pixel | 6.05 |
| Point drawn, record-cache hit: 256 colours without OVER / with OVER or 16 colours / 16 with OVER | 2 / 4 / 6 clocks | 2.02 / 4.03 / 6.05 |
| Record writes (fill) / copies | 1 / 2 clocks a cell | 0 |
| Skipped line step | 1 clock | 0 |
| Row turnaround in fills and copies (last request of a row to the first of the next) | ≤ 2 clocks | |
| Command overhead: performed write to first memory request; last `m_ack` to `run` low | ≤ 40; ≤ 4 (+ the cache write-back) | |
A new request may be presented in the clock its read's `m_rvalid` is high. **Pass rule (model A):** every command of kinds 1, 2, 4, 5 with P ≥ 256, at least 8 destination words a row on average, and no covered cell in its box has R ≤ P. Lines and points are reported, not failed (point overhead and clipped steps cost real clocks the simulator does not charge: section 10, D1 and D3).

## 5. Files (ours, MIT, Verilog-2005, one module a file, no vendor primitives, no `initial` in logic)
| File | What | Part |
|---|---|---|
| `fpga/rtl/scld2/scld2_front.v` | the front (4.1) | 1 |
| `fpga/rtl/scld2/scld2_engine.v` | load, box, colours, dispatch, port multiplexing, end; instantiates the four below | 1 |
| `fpga/rtl/scld2/scld2_pace.v` | the debt (F-70) | 1 |
| `fpga/rtl/scld2/scld2_rect.v` | fills (part 1), copies (part 2), their records and tallies | 1, 2 |
| `fpga/rtl/scld2/scld2_line.v`, `scld2_point.v` | line machine, point with the record cache | 3 |
| `fpga/sim/scld2/engine_top.v` | bench top: front + engine, every port to C++; `PLANT_*` defines (bench-only) | 1 |
| `fpga/sim/scld2/engine_bench.cpp` | CPU model, memory models A/B/C, record RAM (8,192 x 18) with the mode-write clear of both pictures, covered map with its recompute (JS 632-639, on mode writes and on `$55` writes of window ≥ 2 index < 4), checks and dumps | 1 |
| `fpga/sim/scld2/engine-seq.mjs` | the sequence generator (seeded) and hand cases | 0 |
| `fpga/sim/scld2/engine-ref.mjs` | runs `core/scld2.js` on a stub bus (as `tests/engine-time.mjs`: `createScld2(stub)`, `slotCounter` hooks `gfx`, `read`, `write`, `pixelWrite`, `pixelRead`, `paint`, `engineBegin`, `engineEnd(start, until)`) and writes the expected file | 0 |
| `tests/fpga-engine.mjs` | units `ref`, `unit`, `plant` | 0-3 |
| `fpga/figures/src/w_engine.v`, `engine.cst` (clk 4, si 88, so 15, as `stock.cst`), `scripts/engine_gowin.tcl`, `engine_gowin.sdc` (`create_clock -period 35.431`), `scripts/engine_build.mjs` (makes `out/fpga/build/engine/`, copies, runs `gw_sh`, prints the figures) | the build | 4 |
| `fpga/figures/engine-core.md` | the FPGA note (section 8) | 4 |

## 6. The sequences and the comparison
**Sequence file** (text, one access a line: tick, register, value or `R`; `CHECK` after every command). Node resolves each wait on the JS side (an access to a waiting register while JS is busy is performed at JS's `busyUntil`) and writes the ticks it was performed at. JS tick t equals RTL clock t: a CPU access performed in clock t changes front state from t + 1; `dbg_busy` during clock c0 + k is 1 iff k < max(P, R).
**Content** (seeded PRNG; seed printed): mode 0 (refusals), then each mode 1-6 with: `$58` 0-31 and `$59` 0-23 in modes 1-2, written only right after the mode write; 0 to 3 windows of 2-7 opened at random cells (so `any_cov` and covered cells occur); `$4A` 0/1; `$47` toggled; window colours and flags (all of INVERSE, OVER, BRIGHT, FLASH) by `$55`; p26-p31 with KEEP bits in p28; about 150 commands a mode: boxes and clears with x, y, w, h in [−40, W + 40], 30% multiples of 8, odd 16-colour ends; copies with overlap (tx − x in −9..9 on the same rows; rows ± 1..8), copy-from the other picture, odd 16-colour alignments; scrolls 0-60 rows; lines with ends in [−600, 1100], ten a mode from ±30,000, area 0 or random, stock's rule on and off (both stop kinds); points; back-to-back command writes (waits) and status reads. Hand cases: the seven full-screen rows of `tests/engine-time.mjs` (their tally and busy as there). Video memory starts as 512K of seeded random bytes written into `c.ram` and loaded by the bench; records start cleared.
**Expected after each command (JS):** a hash (FNV-1a 32) of each picture row of both pictures in the mode's geometry, one of the rest of video memory; one of each record row (both pictures) and one of the record space beyond the mode's cells; the 128 window bytes; answers and their length; status; P; the tally (sum of the hooks: read/write by Wd, `pixelWrite` 1 or 2, `pixelRead` 1, `gfx` n).
**Bench:** compares as it goes; at the first difference writes the whole state (video memory, records, window bytes, answers) and stops. Node replays JS to that command and prints: command index and parameters, the item (picture p row y and the first differing byte with 8 bytes each side, or record cell (column, row) fields, or window byte, answer byte, status, tally, P). **Busy** is compared (P exactly) only for commands with R ≤ P; others are counted as late by kind. The tally is compared always.
**Runs:** model A (correctness and the throughput table), model B (seeded: 0-3 clocks before `m_ack`, `m_rvalid` 1-4 clocks after; correctness only), model C (`m_ack` 3 clocks after `m_req` rises, so a job holds the port 4 clocks, about the F5 controller's 12 SDRAM clocks; `m_rvalid` the clock after `m_ack`: the table's second column; no pass/fail).

## 7. Parts, in order (commit and push each when its tests pass)
### Part 0. Review fixes and the reference side (no RTL)
Brief-review findings fixed in this file. `engine-seq.mjs`, `engine-ref.mjs`, unit **`fpga-engine-ref`** (Node, seconds): the reference run twice gives identical expected files; every class below occurs at least 5 times in the generated sequences, counted from the parameters (not from JS internals): each command in each mode; 16-colour odd first end and odd last end; covered cells in a clipped box; whole-cell records (fill, copy); copy whole path forward and back on the same rows, up and down, pixel path, copy-from; scroll with rows ≥ cells; line stopped on x and on y, area set, OVER, INVERSE, KEEP; waits. The seven hand rows give their `engine-time.mjs` busy values.

### Part 1. Front, pace, engine skeleton, fills (commands 1 and 4)
Unit **`fpga-engine`** with the sequences filtered to kinds 1 and 4 (and the register traffic), models A and B: no difference; the throughput table's fill rows meet 4.6. **Planted** (each a separate Verilator build with one `PLANT_*` define compiled only for that run; each passes only because its failure is found at the expected command and item, on a short hand sequence): `PLANT_EDGE` (a 256-colour run ending at lane 2 drops its last byte enable: picture row), `PLANT_NIBBLE` (16-colour odd end writes the wrong half: picture row), `PLANT_CLIP` (fill right edge one pixel wide of the box: picture row), `PLANT_COVER` (covered ignored in fills: picture row in a covered cell), `PLANT_RECORD` (record ink not shaded by BRIGHT: record), `PLANT_PACE` (subtracts 124: P), `PLANT_TALLY` (16-colour odd end counted 1: tally), and the bench-side `--lose-write` (model B drops one write: picture row; proves the compare without any RTL change).

### Part 2. Copies and scroll (commands 5 and 2)
`fpga-engine` with kinds 1, 2, 4, 5. **Planted:** `PLANT_DIR` (same-row overlapping copy always ascending: picture row), `PLANT_MERGE` (pieces not merged: tally), `PLANT_CURSOR` (command 2 leaves the cursor row: window byte).
**Mid-step Opus review after part 2** (section 11).

### Part 3. Line machine and point (commands 7 and 8)
`fpga-engine` with every kind, models A and B; model C for the table. **Planted:** `PLANT_LINE` (sum starts at long >> 1 plus 1: picture row), `PLANT_STOCK` (the y-outside stop reports the previous point: answer). The throughput table (both models, clocks a slot by kind, late counts by kind) is printed by the unit and copied into the FPGA note in part 4.

### Part 4. The Gowin build (one run), figures and docs
`flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock node fpga/figures/src/scripts/engine_build.mjs` (Gowin 1.9.11.03, `GW2AR-LV18QN88C8/I7`, top `w_engine`, GowinSynthesis, default options, hierarchy kept as in the `ts` builds). **The wrapper** (as `w_stock.v`): every input of `w_engine`'s two blocks (`rst`, the CPU port, `bank_in`, `m_ack`, `m_rvalid`, `m_rdata`, `r_q`, `c_q`, `any_cov`) from one shift register on `si`; every output registered and XOR-reduced to `so`. Read and record (V): from place and route, logic cells (LUT / ALU / RAM16), registers, block RAM, slices and their %; from the per-module synthesis report (`impl/gwsynthesis/*_syn_resource.html`), each module's own LUT, ALU, registers, RAM16, block RAM and cells; from the timing report, Fmax of `clk`, worst setup and hold slack at 35.431 ns, violations. Computed (C): E_core = the five engine modules' own cells; E_core scaled by (PnR total / synthesis total); front alone; wrapper alone; PnR total − wrapper; slack at the SDRAM clock = 8.858 − 1000 / Fmax ns. Then section 8's writing.

### Part 5. End-review fixes
Fixed together; impacted units once. The Gowin build is not rerun unless the end review shows its figure is wrong, and then only once, on Opus's word.
**End Opus review after part 4** (section 11).

## 8. Where the results go (sizing rule, `fpga/PLAN.md` 7b: the budget table is the only home of the numbers)
1. **`fpga/figures/budget-by-module.md`:** in "Steps", the "Engine core" row becomes `E_core cells / registers / BRAM / worst setup slack` (V, commit), the estimate column "none (measured)", the source `fpga/figures/engine-core.md`; a new section "Engine core alone (Gowin, <commit>)" with the per-module own-cell table (as the existing per-module table: LUT, ALU, regs, BRAM, RAM16, cells), the wrapper row, the front row, and the subtraction shown; beside each engine module the fit study's estimate for that function (I): rectangle mover with clip 300-400 plus masks 100-200, line machine 150-250, point about 50-100, pacing about 60, control 150-300 (their sum, about 800-1,300, is this scope's share of row E; E as a whole is 1,100-2,400); the front beside row D (150-400).
2. **`fpga/figures/engine-core.md`** (the FPGA note): what is in the FPGA (the modules, their roles), outside parts (none here; in the machine the SDRAM), block RAM and SDRAM use (none measured here; what the machine adds: records 6-9 blocks, covered map 1, the controller), timing (Fmax, slacks, the SDRAM-clock reading), **the throughput table** (models A and C), the late cases D1-D4 with counts, what was not designed or measured (section 10), U items; cell figures by link to the budget table, not copied. Three forms: browser: built (`core/scld2.js`, `tests/scld2-*.mjs`); Pi 400: the lab runs on one (card release 1), the engine there not tried on a Pi 400; FPGA: measured alone, not on a board. Demo and speed test: the engine's existing lab demos and speed tests stand (`demos/video.bas`, `tests/scld2-*-speed.mjs`); this step's speed test is the throughput table; the FPGA demo comes with stage A.
3. **`docs/FPGA_OVERVIEW.md`** one row in "What is done", **`docs/HANDOFF_FPGA.md`** one "Done" entry: what was measured, **which side of the thresholds** (section 9) and the reading in words, with a link to the table (no numbers copied).
4. **`docs/OWNER_QUESTIONS.md` question 3:** one added paragraph: the measurement's reading and the recommendation that follows from section 9, with the link. **`fpga/SCLD2_FIT.md`:** one line under section 0 pointing to the measured row (the study's row E stays as the estimate it was).

## 9. Reading the figure (the audit's thresholds, `SCLD2_FIT.md` sections 0 and 8)
- **E_core under about 1,500 cells:** stay on the Tang Nano 20K for SCLD 2 stage A (the audit: the whole machine fits a release build at the middle estimate).
- **Over about 2,200:** the larger board before Classic+\*'s stock-link stage (owner question 3's Console 60K).
- **Between, these decide (each stated with its figure and mark):** (1) the whole-machine middle recomputed with row E replaced by E_core (V) plus the rest of E not built here (letter 150-250, questions `$80`/`$81` 60-150, touch questions 50-100, grab 50: I), against 13,000 (our packing) and 14,400 (NextNano's level); (2) the build's slices per cell against the lean build's 0.68 (slices bind, not cells); (3) whether 28.224 MHz is met with 0.3 ns to spare; (4) the measured front against row D; (5) the microcoded engine (fit study section 2: −500 to −1,400, not designed) as the next measurement before any purchase.
In every case the builder states the reading; the board is the owner's decision (money).

## 10. What this build does NOT measure, and known differences
- **Not measured:** the memory port's cost in the real controller (bursts, a four-client arbiter, the step into `clk_sd`, F12); the cell-record RAM (6-9 blocks, its display port, the mode-write clear); the covered map's RAM and recompute; the register pair decode and the CPU wait in the T80/SCLD clock stop; commands 3, 6, 9, 10, 11 and the questions; placement inside the whole machine (packing and routing at 12,000+ cells, Fmax there); real memory throughput (models only); power. The front's window sweep and RAM16 use are this front's choices, revisited at integration.
- **Known differences from JS (findings for a later `PLAN.md` section 8 question, not fixed here):** D1 clipped line steps cost a clock each and the simulator charges nothing (a ±30,000 line without stock's rule runs about 60,000 clocks against a paced time of its drawn points); D2 covered words in fills and copies likewise; D3 the command overhead (up to about 40 clocks) exceeds P for tiny commands (a point is P = 3 to 7), so busy runs long by up to about 1.4 µs: shorter than one `OUT` at 1x (11 T = 88 clocks), possibly visible at 8x; D4 with model C (4 clocks a job) lines in 256 colours run about twice their paced time unless the controller combines byte writes to one word. The FPGA note gives the counts.

## 11. Reviews (a fresh Opus each; nobody reruns passed tests)
**Brief review before the builder starts** (its findings are part 0). **Mid, after part 2:** the front against JS 1082-1198 line by line; the tally rules against JS 152-153, 266-279, 767-871 (merging, odd ends); copy order and the funnel; the pacing alignment (P exact); the reference never the side under test (expected values come only from `core/scld2.js`; no generated table shared with the RTL); each planted run really fails without its expectation. **End, after part 4:** parts 3-4 the same way; the Gowin reports (hierarchy present, nothing relaxed, wrapper subtracted, marks); the reading of section 9 against the audit's text; the docs carry no copied numbers.

## 12. Budget, time and stop rules
- **Cells:** none (a measurement; no ceiling applies to the core). Block RAM expected 0 (I).
- **Time:** builder about 8 to 12 hours (I): part 0 1.5 h, part 1 2.5 h, part 2 2.5 h, part 3 2 h, part 4 1 h (the Gowin run itself minutes), fixes 1 h. Over 14 hours of work: stop at the next part boundary, everything pushed, and report.
- **Units:** `fpga-engine` under 30 s warm per run; if longer, split into `fpga-engine-16` and `fpga-engine-256` (by colours) before shortening anything. Each exits 77 when Verilator is missing. Inputs: `fpga/rtl/scld2`, `fpga/sim/scld2`, `tests/fpga-engine.mjs`, `fpga/tools.lock`, `core/scld2.js`, `core/scld.js`, `core/raster.js`, `core/mapper.js`, `core/clock.js`.
- **Stops:** a test failing twice; a JS behaviour this design cannot match (stuck page, never a change to `core/`); setup slack under 0.3 ns at 28.224 MHz or any hold violation (the cell figures still stand, V; stuck page; one change chosen by Opus; no seed hunting); a per-module report without the hierarchy (stuck page; a second build only on Opus's word); any need for the board.

## 13. Out of scope (in one place)
`core/`; the board; the machine top and `build.mjs`; SCLD 2 stages A-C; commands 3, 6, 9, 10, 11; questions; watch and stock link; display, sprites, palette; the SDRAM controller and bursts; records and covered RAMs; LeapNext and 2068-Leap; publishing.
