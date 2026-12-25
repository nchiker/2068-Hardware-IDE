# End review of the drawing commands G1 to G4 (branch g-wt)

Opus end review, 2026-12-25, of `0a44019..c473cfe`. Nothing was changed, committed or built with Gowin. Marks: **V** read in code or run, **C** calculated, **E** estimate.
Clock figures are at 28.224 MHz. My bench drives the real engine Verilog (`engine_top`) with memory that answers at once, so its times are the **shortest possible**; the board is slower.

## Verdict
**No wrong dot, colour, record or answer was found.** One real fault: some `FILL`s take seconds instead of a quarter of a second, because a part the design requires was left out (finding 1).
**Fix before merging: 1 and 2.** Findings 3 and 4 belong in the same commit. 5 and 6 are small.

## Findings

### 1. FILL has no waiting bit a row: some pictures take 4 to 90 times the lab's time (must fix)
- **What:** F-195 and brief 5.3 step 2 require one waiting bit a row (384 bits); LeapNext asked for it. The engine keeps only the first and last marked row (`NMIN`, `NMAX`, `fmark`), and each sweep reads
  both maps of **every** row between them (`fsw`, `frow`, `fspread` in `scld2_mc.uc`), about 290 clocks for a row of 512 dots with nothing to do (C). Neither F-221 nor LeapNext's row 28 says so.
- **Failure (V, the brief's own test pictures, every result right, only the time wrong):**

| Picture | Lab | Engine, at best |
|---|---|---|
| zigzag, mode 2 | 41 ms | **1.5 s** |
| zigzag, mode 4 | not in the brief | **6.0 s** (9.4 s when a read takes 6 clocks) |
| zigzag, mode 6 | 250 ms | **23.3 s** |
| snake of columns, mode 2 / 4 / 6 | 74 / 233 / 467 ms | 0.31 / 1.08 / 2.15 s |
| blank screen, mode 2 / 4 / 6 | 8.3 / 16.6 / 33 ms | 22 / 45 / 91 ms |

  A dithered or hatched area is this kind of picture. BREAK still works during it. LeapNext's plan names 467 ms as the worst picture tried.
- **Fix:** 384 x 1 bits of LUT RAM (6 RAM16, already in brief 11.2). `fmark` sets the row's bit, the start of a spread clears it, and `frow` tests it before `CALL fspread`. `flook` must also clear the bit of the row it looks at:
  the RAM holds anything at power-on, and a stopped FILL leaves bits set. The seed's bit is set after its look. 252 program words are free above word 2,307 (V).
  This should bring the zigzag near the lab's order of time (E). The snake will stay about 4 times the lab's, which is engine clocks; tell LeapNext that figure.
- **If it is not fixed,** it changes an agreed decision (F-195), so the owner and LeapNext must be asked first.

### 2. LeapNext's rows 26 to 29 are partly wrong, and the numbers clash (must fix at the merge)
- **Numbers:** main has its own row 26 (the stock ROM from the card). `git merge-tree` reports a conflict in `docs/LEAPNEXT_CHANGES.md`, the only one. The drawing rows become 27 to 30.
- **Old row 28 (FILL):** "a mode write or command 0 ends it at the next cell **row**" is wrong: painting stops at the next **cell** (`fpc: BT STOPQ`); before painting, at the next pixel row, with the picture unchanged.
  "Up to some tens of milliseconds" is true only of the pictures tried (finding 1). The times come from a bench with memory faster than the board's.
- **Old rows 26 and 27** say `$40` still reads 2 and that commands 12 and 14 are refused; rows 28 and 29 undo that. All four arrive in one merge, so LeapNext would read two contradicting states.
- **Fix:** one row, or four with the outdated sentences removed; the measured worst times; "next cell". All four say "not sent", so the message to the LeapNext session is still owed.
- Correct as written: the `$46` wait, the short `$52` hold after command 4, command 13 refused although `$40` reads 3, the answers 1 and 2.

### 3. The tests cannot see finding 1, nor a bad stop during painting (should fix with 1)
- **Time:** the engine bench skips FILL's time, slots and busy bit (`fillX`, `engine_bench.cpp`), and `g-draw` just allows 60 more frames. A FILL a hundred times too slow passes.
- **Stop:** the only stop tested is written straight after the command, before anything is painted. Brief 12 asks for a stop at 20 times. If a stop left half a cell or a wrong record, no test would fail.
- **Planted faults:** FILL has one (`FILLGROW`). Brief 12 also asks for: no pass from right to left, waiting bits not used, a stop that leaves half a cell, maps too long.
- **Fix:** the brief's zigzag and snake in mode 2 with a limit in clocks; stops at about 20 points spread over spread and paint, checking whole cells in order, records and answer 2; the missing planted faults.

### 4. Documents that are now wrong (should fix)
- `docs/SCLD2_REGISTERS.md` line 187 (`$40` reads 2 on the FPGA), 236-237 ("in the lab's chip only", "the FPGA comparisons use version 2"), 293 and 343 ("not designed, not measured" for FILL and CIRCLE).
- `fpga/DECISIONS.md` F-221 (b): give the measured worst times, and finding 1 if it stays.
- `docs/STATUS.md` has no line for G1 to G4 (the project asks for one a part).
- `fpga/ucasm.mjs` header: "pages 0 to 3" and "ucode_b.hex (1,024-2,047)"; the store now has pages 0 to 4 and words up to 2,559.

### 5. The `$46` hold in scld2_conn.v is not needed (small)
`scld2_motion` already holds a `$46` write while `busy` is high, and `busy` is `run` or the time debt, so it covers a running FILL (V). `f46` and the `filling` output through three modules do the same again.
No wrong behaviour. **Fix:** remove them, or say in F-221 why both stay.

### 6. After the merge (small)
Main's tape work also changed `ts_sdram_port.v` (the bank of the tape's writes). It merges by itself and does not touch `bo` (V). The 0.674 ns of F-222 is from before that merge, so only a release build of the merged tree gives the real figure.

## Checked and found right
| Subject | How |
|---|---|
| FILL's dots, colours, records, answer; rules A and B; ink and paper; colour rule; covered cells; both pictures; modes 1-6 | 960 random fills with random memory delays against a separate flood fill in my bench: 0 wrong (V) |
| A stop at any time | 290 of those were stopped, 25 of them part painted: always whole cells in order, answer 2; the longest wait after the stop 4,013 clocks, 0.14 ms (V) |
| FILL always ends | each spread clears bits in W, and a sweep that marks no row ends it (V, read); every run ended |
| Nothing written outside banks 56-61 | the other picture, the shapes and the fonts at `$7C000` compared after every fill (V) |
| Odd arguments: positions and sizes to -32,768 and 32,767, radius to 2,047, all 256 values of parameter 15, windows off the picture, both register sets | 2,520 random commands 4, 7, 8, 14 on the project's engine bench against the lab: no difference in picture, records or slots (V). Radius above 2,047 was read only |
| Command 4 with parameter 15 = 0 or 1 | takes the old code after one test of bits 1-4 (V); the plain values are also in the random run |
| Copy, letters, scroll, questions, sprites | their program text is unchanged; the shared parts (3-deep call stack, 12-bit address, line counter switch, stall) were read, no fault (V). Not rerun |
| An interrupt during FILL | reading and writing `$27`, `$32` and `$80-$8D` never reaches the engine (V, `ts_gw.v`). Window, register set and parameters are fixed or wait |
| LeapNext's use | its FILL loop touches only `$52`, stops once and polls; its CIRCLE keeps the radius to 2,047 (V, its source) |
| F-222, the SDRAM port | the last word of the old job lands 1 clock after the new go, the first word of the new job 10 clocks after it; the owner now changes 3 clocks after the go (it was 2). No hazard (V, read) |
| 1x stock | in mode 0 every drawing command is refused as before; the only shared change is F-222 (V, read) |

Not checked: the Gowin build, the board, a Pi 400, and the full test list (not run, as asked).
