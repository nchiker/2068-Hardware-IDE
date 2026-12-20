# How NextNano fits, why our engine does not, and what to change (Fable review, 2026-12-20)

Docs and analysis only: no HDL written, no build run, no board, no simulator change. Asked for by the owner after the engine core measured 4,348 cells against an estimate of 800 to 1,300, the fourth sizing miss.

**Marks:** **V** measured (a Gowin report, or source read here, with the file); **C** calculated from V figures or cited; **I** inferred, an estimate of mine; **U** unknown. By F-66 nothing marked I in this file is a claim that anything fits. The I figures only choose what to measure next.

**Read for this:** `fpga/figures/engine-core.md`, `budget-by-module.md`, `nextnano.md`, `nextnano-modules.tsv`, `compare-nextnano.md`, `fpga/SCLD2_FIT.md`, `fpga/DECISIONS.md` (F-19, F-46, F-52, F-66 to F-72), `docs/SCLD2_REGISTERS.md`, `core/scld2.js` (pacing), all six files of `fpga/rtl/scld2/`, and NextNano's source in `~/fpga-src/NextNano/source` (commit `85306d5`; read, nothing run): `video/layer2.vhd`, `video/tilemap.vhd`, `video/sprites.vhd`, `sdram/ram_wrapper.sv`, `device/copper.vhd`, `device/dma.vhd`, and the wiring in `zxnext.vhd`. LeapNext was read only.

## 0. Verdict

1. **The owner is right.** NextNano is a bigger machine in fewer cells because of how it is built, not because of a trick in the tools. **Our engine core alone has more adder cells (1,487 ALU in its build, V) than the whole of NextNano, CPU included (1,454 ALU, V).**
2. **NextNano has no drawing engine at all.** Its Z80 and a 603-cell DMA do all the drawing. Its picture layers are read-out circuits of 146 to 220 cells each (V). So NextNano is not evidence that a 2-D command engine is cheap. It is evidence that everything around one can be.
3. **Our 4,348 cells measure a way of writing, not the engine's need.** `scld2_rect` is the simulator's arithmetic copied into hardware, each expression with its own adders, all in parallel, at 18 and 20 bits. Four separate clip calculators and five separate address generators are each used for one clock of a command (V, source; section 2).
4. **The same programmer-visible engine can be built as a small sequencer** with one adder, a register file in distributed RAM and its program in one block RAM. My estimate is 650 to 1,100 cells for the core (I). It is not designed in detail and not measured. Programs would see no difference.
5. **That estimate is of the same kind as the ones that failed.** So the first step is a two-part build of the new shape in Gowin alone (section 4, M1 and M2), with a pass line, before the rest is written.
6. **A small engine is needed but may not be enough.** The other 12,300 cells of the whole machine are still estimates (I). One of them, the register front, has already measured 659 against 150 to 400 (V). Our own ceiling is unmeasured. One cheap build measures it (M0).
7. **Why sizing failed four times:** the estimates counted functions, the builder was given behaviour and no structure, and nothing was built small first. The fix is a rule: every block gets a parts list (adders, registers, RAMs) in its brief and is built alone in Gowin before it joins the machine.
8. **Owner calls** (section 5): whether the simulator's invented engine timing may follow the hardware; and what gives way if the measured machine still does not fit (the larger board, or Classic+\*'s stock link on this board). No call is needed tonight.

## 1. How NextNano fits a Spectrum Next in 14,363 cells

Figures are Gowin's per-module report of our own build of NextNano (`fpga/figures/nextnano-modules.tsv`, V), as LUT + ALU, plus 6 a RAM16.

| Method | Where (file; measured module) | Mark |
|---|---|---|
| **1. No general drawing engine.** The CPU draws. Layer 2 is memory the CPU pages in and writes; block moves and fills are the DMA, a one-dimensional copier. | `device/dma.vhd`: 603 cells, 228 registers. No rectangle, clip, line or letter hardware exists anywhere in the list. | V |
| **2. A layer is an address formula on the beam counters.** Layer 2 adds the scroll to the shared counters, wraps by looking at the top bits, compares four clip edges, and sends one address a pixel. No state machine, no setup pass. | `video/layer2.vhd` (222 lines): 116 + 30 = 146 cells, 105 registers, three resolutions. Tilemap: four states, 124 + 78 + 3 RAM16 = 220. Lores 48. | V |
| **3. One timing generator for every layer.** The layers take `i_phc`, `i_pvc`, `i_whc`, `i_wvc`; none counts for itself. | `timing_mod` 163 cells. | V |
| **4. Whatever the video reads often sits in block RAM, with its own port, so it needs no arbitration.** The ULA screen and the tilemap read banks 5 and 7 (12 block RAMs). Sprite patterns 8, sprite attributes 5, copper program 2, palettes 2, boot ROM 4. | `zxnext.vhd:6955` and `:7063` (`bank5_ram`, `bank7_ram`); 36 of 46 block RAMs in all. | V |
| **5. The SDRAM has two users only, and both read through a cache of 32-bit words.** The CPU's port has a 4-way cache; layer 2's port keeps one word, so one SDRAM read gives 4 pixels. **The CPU waits on a miss** (`RAM_A_WAIT` into the Z80's wait), so nothing is sized for a worst case. | `sdram/ram_wrapper.sv` (`WAYS = 4`, "Port-B single-line cache", `FREQ = 140_000_000`, CAS latency 2); `zxnext.vhd:2037`. `u_sdram` 571 cells. | V |
| **6. One thing at a time through one small machine.** Sprites: one four-state machine (`S_IDLE, S_START, S_QUALIFY, S_PROCESS`) takes the sprites in turn and writes a line buffer; two buffers swap each line. The copper is 47 cells because its program is in block RAM. The Z80's control is a table (`mcode`). | `video/sprites.vhd:290`; sprite logic 623 + 119; `copper_mod` 39 + 8; `mcode` 307 + 8. | V |
| **7. Narrow numbers.** Coordinates are 8 or 9 bits and wrap; nothing is signed 16-bit and clipped. Layer 2 has 30 ALU cells, the tilemap 78, the whole sprite unit 119. | the ALU column of the table | V |
| **8. The one multiply is a hard multiplier.** | `z80n`: 1 DSP. | V |
| **9. No report, no counters for a developer.** | nothing in the list (ours: 1,379 lean, 1,802 default) | V |
| **10. The design came from a small chip.** The Next's own board uses a Spartan-6 of about this size, and this RTL has been tuned for it for years. | from memory, not checked here | I |

**Where NextNano is not thrifty (V):** its register file and glue (`zxnext`, 2,291 + 47, 1,363 registers), the sprite line buffers in RAM16 (1,152 cells, plus 288 of multiplexers), and three AYs (1,618). It fits because the expensive kinds of circuit (wide arithmetic, parallel copies, worst-case memory timing) are absent, not because every block is small.

**What does not carry over (C):** its HDMI is under a non-commercial licence (F-52). Its code is GPL-3; our bitstream already carries GPL code (JT49, F-19), so its SDRAM wrapper stays the allowed fallback F-19 named. Ideas carry over freely.

## 2. Why our engine is 4,348 cells

### 2.1 What the source shows (V: `fpga/rtl/scld2/scld2_rect.v`, 387 lines; cells from `budget-by-module.md`)

`scld2_rect` is 2,748 cells, of which 987 are ALU (adders and comparators). Reading the source, the ALU cells are these, each written as its own combinational expression:

| What | Lines | Width | Used |
|---|---|---|---|
| Fill clip in pixels (`xs`, `ys`, `fx0` to `fy1`, `live`) | 35-38 | 18-bit signed | one clock a command |
| Fill clip again in cells (`cy0` to `rx1`, `rlive`) | 94-98 | 18-bit signed | one clock a command |
| Copy clip in pixels (`cpx0a` to `cy1n`, `clive`): 4 negations, 4 subtractions, about 10 comparisons | 103-113 | 18-bit signed | one clock a command |
| Copy clip again in cells (`qc_lo_a` to `qr_hi`, `qlive`): the same again | 176-183 | 18-bit signed | one clock a command |
| Five address generators, each a sum of three or four terms: fill (`faddr`), funnel (`sa`, `da`, `db`, `dbm1`, `sb`, `sbm1`, `mq`, `sidx1`), pixel path (`spx`, `dpx`, `spaddr`, `dpaddr`), piece scanner (`xc`, `txc`, `lxc`, `ltc`, `room`, `plen`), records (`qsc` to `qdcell`, `rcellx`) | 88, 100, 122-165, 184-187 | 10 to 20 bits | one path at a time |
| Seven covered-map addresses and their multiplexer | 190-193 | 12 bits | one at a time |

The rest (1,761 LUT) is the 42-state machine's decode, the multiplexers that pick among those parallel results, a 64-bit funnel shifter, the half-byte merge and 544 registers' enables.

**Three things make it large (I, from reading; no build split them):**
- **Parallel where it could be serial.** A command's setup happens once. The source gives each quantity its own adder, so about 60 adders and comparators sit idle for all but one clock. A clip is "a = max(a, b)" eight times; one subtractor does it in eight clocks, which no program can see (a point already takes 18 to 43 clocks, V).
- **The same sum four times.** With whole cells (the only case records are touched: `rec_en`, `qrec_en` require every coordinate to be a multiple of 8, and the window's edges are multiples of 8), the cell clip is the pixel clip shifted right by 3. Lines 94-98 and 176-183 are then wiring, not about 250 ALU cells (I; read, not tried).
- **Addresses recomputed, not stepped.** `left + x + px`, the row times the line length, and the byte addresses are formed afresh from their terms every clock. A counter that steps by one, and by a line at a row's end, does the same job.

The speed shows the same thing: 27 logic levels, 44 MHz (V). A datapath with one adder is short by construction.

`scld2_engine` (894 cells, 293 registers) copies 17 parameter and window bytes and six 16-bit coordinates out of the front's RAM into registers (about 230 registers, V, lines 46-47), then computes the box with its own comparators. The front (659) holds 160 bytes in 48 RAM16 (288 cells) with a second read port.

**How the estimate missed (not a defence):** the fit study priced "a rectangle mover with clip, 300 to 400" as if it were designed like NextNano's blocks. The brief (F-67 to F-72) then fixed behaviour to the clock and fixed the tally rules, but gave no structure: no list of adders, no cell limit per module, no trial build. The builder did what it was asked and matched the simulator, expression for expression. The measurement is true. What it measured is a transliteration.

### 2.2 What the same behaviour needs

What a program can see (C, `docs/SCLD2_REGISTERS.md`, `core/scld2.js`): the registers and their waits; what each command leaves in the picture, the records, the cursor and the answers; and how long busy lasts, which is max(P, R) with P = ceil(252 n / 125) clocks for the tally n (F-70). **A program cannot see how the hardware gets there.** The paced rate is slow: 2 clocks a 16-bit slot, so 4 clocks for each 32-bit word a fill writes and 8 for each word a copy moves (C). The present engine uses 1.4 and 2.2 clocks a slot (V) and so spends cells to finish early and then wait.

**Proposal: a microcoded engine with one datapath (I throughout; nothing built).**

| Part | What it is | Cells (I) |
|---|---|---|
| Register file | 16 registers x 20 bits in RAM16, two read ports: clip edges, counts, row and word addresses | 60 |
| Arithmetic | one 20-bit add/subtract with zero, sign and carry flags; operand multiplexers (register, constant from the program, shifted by the line length or by 3); byte load from the parameter RAM | 90 to 140 |
| Inner loop | one word-address counter (up or down) and one length counter, so a fill or a copy issues a request without an arithmetic step | 50 to 80 |
| Data | two 32-bit word registers, the 64-to-32 funnel shift by bytes, first and last masks, the 16-colour half-byte merge, the write-data multiplexer | 180 to 280 |
| Ports | memory, record and covered-map address and control from the datapath | 50 to 80 |
| Control | program counter of 9 bits, one return register, condition select; **the program in one block RAM** (512 words x 36 bits) | 90 to 140 |
| Pacing and tally | `scld2_pace` as it is (107, V) and the slot count of each access | 130 to 180 |
| Cursor and answers | written by program steps through the existing front ports | 20 to 40 |
| **Core** | replaces `scld2_engine`, `scld2_rect`, `scld2_line`, `scld2_point` (4,241 of the 4,348) | **650 to 1,100, 1 block RAM** |

- **Every command becomes program words, not cells.** That includes the ones not yet built: the letter (10 and 3), see-through copy (6), the questions, the grab, the watch's redraw. The fit study priced those at 430 or more cells (I); here they are block-RAM words (I). Windows 2 to 7 and their covered lookups, which LeapNext does not use, cost words too.
- **Speed (I):** fills and copies run in the inner loop inside the paced rate. A line step needs three or four arithmetic steps a pixel, so about 4 to 5 clocks against the paced 2 in 256 colours: late. The present line machine is already later than that (6.47 clocks a slot, every line late, V). If lines must keep pace, the error term gets its own 12-bit adder (about 40 cells, I).
- **The front** can drop to about 250 to 350 (I) if the core reads parameters through the register file and the second read port goes; or its 160 bytes move to a block RAM if one is free (block RAM is 29 of 46 today and planned to 36 to 44).
- **The existing bench is the asset.** `tests/fpga-engine.mjs` compares any engine against `core/scld2.js` with 18 planted faults. The new core sits behind the same ports and is tested by the same bench unchanged.
- **It is real hardware:** a sequencer and a ROM in the FPGA. The FPGA rule is met. NextNano's copper and the Z80's `mcode` are the same idea (V).

**The measurement that confirms or kills it:** section 4, M1 then M2. The pass line is **core own cells at or under 1,200 in synthesis, ALU at or under 200, 1 block RAM, Fmax 40 MHz or more**, with the bench passing kinds 1, 2, 4 and 5.

### 2.3 The other shapes, and why not first

| Shape | Cells (I) | What programs see | Reading |
|---|---|---|---|
| Trim the present RTL (cell clip from the pixel clip, coordinates clamped to 11 bits at load, stepped addresses) | core about 3,000 to 3,400 | nothing | Not enough. Do not polish it |
| The commands as Z80 code in ROM, drawing through the video window `$48` | engine 0 | **A different machine.** The CPU is held for the whole command. A mode 4 clear (98,304 bytes) by `LDIR` is about 0.6 s at 1x (C, 21 T-states a byte); the engine's paced busy for it is 3.5 ms (C) | An owner call; both ROMs change. Not recommended |
| A second small CPU as the engine | a T80 is 2,340 (V) | nothing | Worse than microcode |
| Next-style: no engine, a DMA with fill, layers read out, the ROM draws | engine 0, DMA about 600 (NextNano's, V) | **A different machine:** commands `$50-$57`, busy, records by the engine and windows all go; LeapNext's 29 command sites (V, counted) and Classic+\* are rewritten | The fallback if microcode fails M2 and the owner prefers this board to a larger one |

**Next-style is right for the display, though.** Rows A (display) and F (sprites) of the fit study should be written the way `layer2.vhd` and `sprites.vhd` are: an address formula on the stock counters, one fetch through a line cache, one serial sprite machine, the line buffer in block RAM. The study already prices them from those modules. They will only cost that if their briefs demand that structure.

## 3. Earlier decisions to revisit

| Decision | Finding | Recommendation | Do programs see it? |
|---|---|---|---|
| **The engine's concept: commands in the chip** | LeapNext needs commands 1, 2, 4, 5, 10 to reach its editor and 7, 8, 11 and the questions for its words; it never uses windows 2 to 7, commands 3, 6, 9 or `$82` (V, `SCLD2_FIT.md` 1.1). Classic+\* uses the rest | **Keep the concept, change the build** to the microcoded core. Unused generality then costs program words, not cells | No |
| **F-67 to F-72, the core as written** | A sound measurement of the wrong structure. The port (F-68), the record and map ports (F-69), the front's behaviour (F-71) and the bench (F-72) are good and stay | Replace the four core modules. Keep them in the tree until the new core passes the bench, then delete them in that step | No |
| **F-70, pacing exact to the clock** | The simulator's rate is invented (`core/scld2.js:110`). Exactness costs the pace unit (107, V) and a slot count on every path. It is also already not kept: points, lines and covered or clipped work run late (D1 to D4, V) | **Keep "busy for a modelled time", and let the model follow the hardware** where the hardware cannot keep it: a fixed charge a command, the line's real rate, covered and clipped steps charged. `fpga/PLAN.md` section 8 already says the simulator follows a better hardware design | **Yes, slightly:** busy times change by microseconds; frame-for-frame agreement with the board gets better, not worse. Owner call |
| **F-46, the slot rule (the CPU never waits; others get one 12-clock job a T-state)** | NextNano's CPU waits on a cache miss and its video reads 32-bit words through a one-word cache (V). Our rule makes the SDRAM controller carry every worst case | Keep at 1x, where stock timing is the point. **At F12 allow the CPU to wait at speeds above 1x** and give the display a word cache. Not a cell problem today (our SDRAM side is 146 to 302 against NextNano's 571, V) | At 1x no. Above 1x timing is not stock already. Owner call at F12, not now |
| **The report** | 1,379 cells lean, 1,802 default, and F7 added to it (`ts_xfer_m` 467 LUT, `ts_report` 734 LUT, V). NextNano: 0 | **A release build without it** (about 1,300 back, I, from the lean figures). For the developer build, a report that shifts raw values out for the PC to format | No |
| **F-52, our own HDMI encoder** | Ours 1,351 to 1,405 against NextNano's 956 (V). Theirs is non-commercial | **Keep ours.** Do the two known trims (the FIFO read as four copies, the five ECC blocks: 300 to 400, I) as one measured step when cells are needed | No |
| **The 14,400 ceiling** | It is NextNano's level, not ours. At our packing 85% of the slices holds about 13,000 (C). Neither is a build of ours | **Stop planning against either. Measure ours (M0).** Until then plan to 12,000 | No |
| **A larger board or a smaller engine** | A 4,500-cell engine with 27 logic levels is a poor design on any chip, and the end user's machine should stay cheap | **The smaller engine first.** The board question waits for M0 and M2, about a day of builder time. If M2 fails, the board is the honest answer | Owner call (money) |
| **How blocks are briefed** (the cause of all four misses) | Function counts were used as cell estimates | **Add to F-66:** every brief for new hardware lists its adders with widths, registers, RAMs and states, gives a cell limit per module, and has the builder synthesise the skeleton alone in Gowin before writing the rest. A module over its limit stops the builder | No |

## 4. Recommended path and order

Each measurement is one Gowin build with no board. Each adds its row to `fpga/figures/budget-by-module.md`.

| Step | What | Why | Reading |
|---|---|---|---|
| **M0. Our ceiling** | The F7 machine (9,534 cells, V) with the present engine and its test wrapper added as dead weight: inputs from a shift register, outputs folded into one LED. About 14,700 cells | The first build of ours near the ceiling. It costs nothing new: every source file exists | Places and meets timing: our ceiling is at least 14,700 (V). Fails: add less (the front and rectangle mover only, about 13,000) and try once more. Two builds bracket the ceiling |
| **M1. The skeleton** | The new core's fixed parts: register file, adder, loop counters, data path, ports, control and a block-RAM program of the right size with placeholder contents, behind the present core's ports | Measures the part of the estimate that does not depend on writing the program. An hour or two | Over 800 cells: stop and return to the designer before any program is written |
| **M2. Fills and copies** | Commands 1, 2, 4, 5 in the program; `tests/fpga-engine.mjs` kinds 1, 2, 4, 5 pass; Gowin alone | The pass line of 2.2 | Pass: write the line, point, letter and questions as program words (M3) and measure once more. Fail: section 2.3's last row or the larger board, an owner call |
| **M3. The rest of the core** | Lines, points, command 10, questions `$80`, `$81` | Finishes what stage A and LeapNext's boot need | Row in the budget table; the old four modules are deleted |
| **Then** | SCLD 2 stage A (display in the Next style, records), each block with a parts list and its own build first | | |

**Roles (owner's rule):** an Opus designer writes the microcode core's brief with its parts list and limits; a Sonnet builder does M0 to M3; Fable only if M1 or M2 misses.

**What I am unsure of (said plainly):**
- The 650 to 1,100 is my estimate. The data path (funnel, masks, half-byte merge) is its least certain part; it is the one part the present RTL also needs, and no build has split it out.
- Whether Gowin puts a two-read-port register file into RAM16 as cheaply as I count (U). M1 shows it.
- Lines at 4 to 5 clocks a pixel are late against today's simulator. Whether that matters is the pacing question.
- The other 12,300 cells are estimates of the kind that have run 2.7 to 4.6 times low on the two parts measured so far (the front and the core). The rows taken from NextNano's measured modules are better founded, but only if built in that style. The whole machine may still not fit this chip with a small engine.
- M0 measures packing with dead weight, which may place more easily than real connected logic. It is a lower bound on trouble, not a promise.

## 5. For the owner

Added as Question 4 in `docs/OWNER_QUESTIONS.md`:
1. **May the simulator's invented engine timing follow what the hardware can do cheaply?** Recommended: yes.
2. **Hold Question 3 (the larger board) for M0 and M2?** Recommended: yes; about a day. If M2 fails, the choice is the larger board or a Next-style machine without the engine on this board.

Not asked now: the CPU waiting on memory above 1x (F12).
