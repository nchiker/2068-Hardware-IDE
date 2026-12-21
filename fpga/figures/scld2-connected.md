# SCLD 2 connected stage: the early parts' figures (C1-C3)

Ours (MIT). Parts C1, C2 and C3 of `fpga/SCLD2_CONNECT_BRIEF.md`, built in the worktree `../2068-Hardware-IDE-c` before the merge point. Marks: V measured here, E estimate, I from memory. Nothing here has run on a board or a Pi 400.

## What was built and what its bench shows (V, Verilator, `tests/fpga-scld2c.mjs`)
- **C1** `scld2_disp`, `scld2_regs`, `scld2_pal` (`fpga/sim/scld2c/c1_top.v`, `c1_bench.cpp`): 15 pictures (the `testPicture` chart, a random 512 KB image and the reset palette in modes 1-4, memory models A and B; modes 0, 5, 6 all stock) equal `core/scld2.js`'s `paintLine` in every pixel of the 512 x 192 window and equal the stock pixels outside it; 0 late lines. `$40 $42 $43 $44 $48 $49 $65 $66 $67`: 1,233 reads (the reset palette entry by entry, a random mix of 900 accesses) equal JS; the loader holds the first `$42` for 256 clocks. Plants NIBBLE, PALSTEP, LATE found; the clean build passes the same sequences.
- **C2** `scld2_rec`, `scld2_conn` (`c2_top.v`, `c2_bench.cpp`): the script (mode 4, four palette entries read back, 64 letters, two boxes, 64 OVER letters, `$81` and `$80` questions, two copies, a palette edit, mode 1 with 32 letters, boxes and questions, mode 0 with a box, a letter and a question) is 2,930 accesses and 176 commands. Models A and B: after every command the pictures, the records, the video memory outside them and the windows equal JS (FNV hashes as the engine bench), every read value equals JS (the busy bit of `$52` is polled to the end: SC4), four displayed frames (two frames after the engine is idle) equal `paintLine`, 0 late lines, the tally of every command equals JS's. Plants RECCLR (a record row differs at command 136), WAIT (`c_wait` low in a held access) and SLOTPRI (32 late lines) found. J1-J3 as built: the engine's request goes into a job register, `m_ack = ~job_full`, `m_rvalid` and `m_rdata` are one flop, `c_rdata` and `c_wait` one flop; the CPU model takes `c_rdata` the clock after `c_ack`.
- **SC9, the first line after a mode write:** `scld2_disp` keeps the mode of each line with its half of the line store (taken when the fetch is triggered), so a mode write in mid-line shows the old line once and never counts as late; the bench's late-line assert therefore needs no skip, and 0 late lines is asserted over the whole script.
- **SC4, the engine against the pace (V, model A, memory slot every 8 clocks, a refresh every 20th):** letters in mode 1 take 4.65 times their pace (9.5 clocks a charged slot), in mode 4 9.26 times (18.8 clocks a slot: a letter is 8 rows of 8 bytes, each row a read-modify-write of 2 words); `$81` 1.98 in mode 1, 11.7 in mode 4; the full table is printed by `node tests/fpga-scld2c.mjs join`. F12's burst controller is the remedy (brief 3.2), not this stage.
- Record RAM: one 3,072-word array came out as 5 block RAM; three 1,024 x 18 arrays (bank = address bits 11:10, each in its own plain `always` block) give 3 (V, same Gowin rule as the answer store in CS).

## C3, the skeleton synthesised alone (V; `scripts/scld2c_build.mjs`, `w_scld2c.v`, three stamps 11111111 / A1B2C3D4 / 5EED0003, Gowin synthesis and place and route, 2026-12-21)
Own cells = LUT + ALU + 6 x RAM16, median of three stamps, against F-156 (2):

| Module | stamps | median | registers | block RAM | limit |
|---|---|---|---|---|---|
| `scld2_regs` (with the palette loader) | 116 / 117 / 114 | **116** | 67 | 0 | 210 |
| `scld2_disp` | 175 / 176 / 174 | **175** | 116 | 1 (line store) | 410 |
| `scld2_rec` | 67 / 67 / 67 | **67** | 15 | 3 | 100 |
| `scld2_conn` (J1-J3, client, merge) | 139 / 134 / 135 | **135** | 57 | 0 | 180 |
| `scld2_pal` (palette, two copies, one read by the doubler, one by `$43`) | 0 | 0 | 0 | 2 | (in the doubler row, 90) |
| **New files alone (the engine as a black box)** | 497 / 494 / 490 | **494** | 255 | 6 | **880** |
| The engine included (`scld2_e2_top` and every module below it) | 2,047 / 2,014 / 2,005 | **2,014** | 396 | 3 | CS's 2,056 + 100 |
| Wrapper `w_scld2c` (its own shift registers, not a module's cost) | 64 / 62 / 64 | 64 | 232 | 0 | - |
| Whole `w_scld2c`, place and route logic | 2,640 / 2,602 / 2,591 | 2,602 | 888 | **9** | - |

All limits met, with margin (the new files at 56% of their limit). Place and route: slices 1,693 / 1,675 / 1,667 of 10,368; Fmax 44.6 / 45.7 / 46.2 MHz on the 28.2 MHz clock; 0 setup and 0 hold violations in every stamp. The palette gave 2 block RAM with a working `$43` read (the bench reads every entry back); a 1-block form was not tried (it needs a true dual port of 24 bits, which the GW2A does not have, I).

**Projection against 95% of the slices (E):** F10 part 3's machine 11,484 cells (V) + the engine 2,014 (V, this build) + the new files 494 (V) + the C6 rows at their limits 90 + 200 + 300 (E, upper) = **14,582 cells**. The machine alone at M0's measured ratio of 0.607 slices a cell is about 6,977 slices (E: M0's 8,836 slices over its 14,544 cells); the added 3,098 cells at 0.49 to 0.62 a slice are 1,518 to 1,921. **8,495 to 8,898 slices of 10,368 = 81.9% to 85.8%, against 95% (9,850).** On these figures grade C is not at risk from the early parts; what is not in the figure: F10's end figures, the report counters kept on (F-152), the machine's paths (C4-C6). Not measured: the machine with the stage joined.

## Not done in these parts (they belong to C4 onward)
`ts_gw`, `ts_mapper`, the wait in `ts_contend`/`ts_irq`, `ts_speed`'s 1x rule, the doubler's 2K x 9 line buffer and palette lookup in clk_pix, the crossing to clk_sd of the display's and the engine's requests (the bench has one clock), the covered map (tied off: no window covers another in these benches), the second picture's records, tape in the SDRAM slot order, a DMA over the display.
