# Review of SCLD 2 drawing parts L1 and L2 (after L2)

Opus, 2026-12-23. Commits `db6832e` and `1d21a4d` against `docs/SCLD2_DRAWING_BRIEF.md`. **Run** = my own scripts, **read** = by reading. My model was written from the
brief alone; the scripts are in `/tmp/claude-1000/s/749198118669/scratchpad/drawrev/`. No source changed, no Verilator or Gowin test run. Not tried on a Pi 400.

**Result: L1 is right. L2 has one serious fault (1). L3 can start when findings 1, 2 and 3 are fixed;** the rest can go in the same commit.

## Findings

### 1. SERIOUS: a FILL paints dots left over from an earlier FILL

Status: **Fixed** (the looked-at test in the paint step; brief 5.3; tests: two FILLs, junk in the maps, random sequences; two planted faults).

`core/scld2.js:993`. The paint step reads the P map for all 8 rows of a cell row. P is cleared only when a row is *looked at* (`:918`). In the first and last cell row
some rows may never have been looked at. They still hold the map of the FILL before, or whatever the program kept in banks 56-61.
- **Example (run), mode 2:** FILL a blank screen, CLEAR, draw a frame 20 x 20 at 100,80 (parameter 15 = 18), FILL inside it at 110,90. The inside is right (400 dots), and
  **1,024 dots outside it are painted too: a bar over the whole width, lines 100-103.**
- **Run at random:** 10 of 36 scenes wrong within 20 seconds. In a copy with the fix below, no scene was wrong that the model had right (see "Checked").
- **On the board even the first FILL can be wrong:** video memory is not cleared at power-on (SC17).
- **Fix:** the paint takes a row that was not looked at as empty: `lookedAt[cy * 8 + dy] ? ram[...] : 0`. In the FPGA: a first and a last looked-at row (the range is unbroken, brief 5.3)
  and a compare. The charge can stay. Add this to brief 5.3 step 5, or G3 will repeat it.
- **Test:** two FILLs on one chip, the second one small; and one FILL with rubbish in banks 56-61 first. Plant: the row test left out.

### 2. MEDIUM: a letter told during a FILL loses its colours, or its top half

Status: **Fixed** (writes of $4B-$4F wait while a FILL runs; a told letter or pixel begun before it is given up; test of all three; two planted faults).

`core/scld2.js:469`, `:410`, `:426`, `:1378`. Modes 1-2 with the watch and our video ROM; not LeapNext, which has the watch off.
- **All of it during the FILL (run):** ink 200 on paper 77 comes out as ink 2 on paper 7. This is the builder's reading.
- **The FILL ends between two rows of the letter (run):** rows 0-3 were only marked, rows 4-7 are taken as the letter. It is drawn **with its top half empty**, and the held redraw is
  cancelled, so it stays wrong until the cell is written again.
- A dot told by `$4C` and a clear told by `$4F` lose their colours above 7 in the same way (read).
- **When it happens:** a machine code program starts a FILL and returns to BASIC without waiting, and BASIC prints.
- **The FPGA plan does otherwise** (`fpga/SCLD2_REST_PLAN.md:407-408`, SC10): the letter's colour byte starts a letter when the engine is free, the next `$4B` waits, and `$4D-$4F` wait. "Mark
  only while a FILL runs" would be an extra rule in hardware, with a worse picture.
- **Fix:** while a FILL runs, a write of `$4B` to `$4F` waits for its end, as a parameter does (`if (filling()) waitFree(tick)`). Outside a FILL nothing changes. Clear `coming` and
  `pixel` at `:469` as well, for safety. Plain stock writes stay as they are: marked and drawn afterwards. Test all three cases.

### 3. MEDIUM: the tests could not find finding 1, and leave other gaps

Status: **Fixed** (junk and an earlier FILL before every FILL test; random sequences on one chip with both pictures, view, windows off the picture, sizes past 32,767, commands after stops, stops in every mode with and without the rule; watched write after a stop in the FILL tests; slots exact against a second model and the brief figures within 1: the 46 and 94 slots were the test's snake of rows drawn mirrored).

`tests/scld2-draw.mjs` (read).
- **Every FILL runs on a new chip with zeroed memory** (`:405`, `:478`). This hid finding 1.
- **Never tried:** picture 1 (`$47` is not written before a drawing command); a view offset in modes 1-2; a window partly off the picture; width or height above 32,767; a command after a stop;
  a stop without the colour rule or in another mode than 4; a stop after a watched write and a frame flush.
- **The slot check is too loose** (`:502`): 600 slots either way, where the checkerboard has 666. Measured: 14 of the 16 figures equal the brief's to within one slot. The snake of rows
  is 46 (mode 2) and 94 (mode 6) slots **under** it; I did not find why. It is 0.04 % and does not matter in itself. Use the measured figures with a tolerance of 1.
- **Fix:** a random sequence of commands on one chip, as my `rand2.mjs` does.

### 4. LOW: the register list leaves out things that wait, and so end the chance to stop

Status: **Fixed** (register list, brief 5.4, LEAPNEXT row 12).

`docs/SCLD2_REGISTERS.md:279` names commands, parameters, `$46`, `$47` and DMA. **A write of `$53`, a read or write of `$55` and a read of `$57` wait too** (`core/scld2.js:1335-1337, 1397, 1424`,
read). A BREAK loop or an interrupt that touches one of them stops the program until the FILL is over. Say it as a rule: "while it runs, touch only `$52`, and stop first." Say the
same in `LEAPNEXT_CHANGES.md` row 12. Add `$4B-$4F` after finding 2.

### 5. LOW: reading during a FILL is not described

Status: **Fixed** (register list).

Read through `$E0` or `$5C`, the lab shows the finished fill as soon as it starts (run: `$5C` gives the new ink while `$52` says busy). The board shows partial work (SC3), and there `$5C` waits
(SC10), so after it no stop can follow. `SCLD2_REGISTERS.md:280` speaks of writing only. Add "or reads". No code change.

### 6. LOW: papers

Status: **Fixed**, but for docs/STATUS.md, whose lines the builder gives to the coordinator (not edited here).

- `docs/STATUS.md` has no line for L1 or L2 (CLAUDE.md: one line a part).
- `LEAPNEXT_CHANGES.md` row 11: "parts L1" should be "part L1". Row 12 should tell LeapNext that builds before the fix of finding 1 paint wrongly.
- `SCLD2_REGISTERS.md:230` says every FILL overwrites banks 56-61. Modes 1-2 use 56 and half of 57, modes 3-4 use 56-58 (brief 10). Say so there.
- The FILL text is right but written for the chip's builder. Put a program's view first: set the seed, parameter 15, command 12, poll, stop, read the answer (the loop of brief 5.6),
  then the maps and slots.

### 7. For the FPGA part G3 (notes, no change now)

Status: **Entered** in the brief, 11.7.

- **Paint needs a place for part of P.** The lab reads a whole cell row of the maps and then paints. An engine would read 8 words, paint 4 cells, and go on: 256 bits held. Brief 11.2 has no
  line for them. The sum of slots is the same; a stop may fall a few cells differently.
- **The W map need not be read in the paint step** (M = P). The charge includes it (`core/scld2.js:988`), and so does the brief's figure. It errs on the safe side.
- **The register set and window must be fixed when the command starts:** `$4A` does not wait, and a FILL is long enough for a program to change it (read).

## Checked and right
- **My random comparison (run):** about 1,780 scenes of up to 14 commands on one chip, modes 1-6: boxes with all values of parameter 15, lines, points, FILL. Both pictures, both register sets,
  windows 0 to 3 partly off the picture, view offsets, covered cells, sizes 0, 1 and above 32,767, "BRIGHT 8", cells of many colours, stops at random times and more commands after them.
  Every dot and record of both pictures, banks 48-55 and 62-63. **It ran on a copy with finding 1 fixed.** The first 1,067 scenes gave two differences, both a fault of my model
  (it cleared records for a view offset of 0,0); after I corrected it, 717 new scenes gave none.
- **Stops:** always a whole number of cells from the top, dots and records; answer 2, or 1 when it came after the end (run). With watched writes and a frame flush before the stop: 400 runs, none
  wrong (run, also on the fixed copy). After a DMA to video or a waiting register the FILL is whole (read, and the builder's test). A mode write or reset drops the list (read). The lab has no saved machine, so that case
  does not exist.
- **Brief 5.6's loop on the simulated Z80:** stops, answer 2, picture unchanged (run, stopped while spreading).
- **One pass each way is enough** in every picture tried (run).
- **Old programs:** parameter 15 = 0 and 1 give the old picture, records and time (the builder's test, passed again inside my script). Writers of parameter 15 in `rom-ext`, `rom-video` and `demos`
  send 0 or 1; none of them reads `$52` (read, by search). Version 2: every value as before, command 12 refused, bit 5 is 0.
- **FPGA comparisons:** the three places that make a reference chip (`engine-ref.mjs:49`, `scenarios-scld2.mjs:594`, `fpga-scld2c.mjs:36`) all ask for version 2. The other FPGA tests with
  an SCLD 2 go through them; `fpga-gw` and `fpga-mem` use `fitNewParts` for device names and order only (read).
- **The builder's model** shares only constants with the chip (`MODES`, `DRAW15`). The seven L1 plants do what they say (run); the L2 plants too (read).
- **LeapNext:** its interrupt uses `$20-$23` and puts `$27` back, so its BREAK loop works. Its `LINE` and `PLOT` do not write parameter 15 today; its boxes leave 0 or 1 there, so the present ROM
  is safe, but after the change both must write it each time (its own check says so). **Finding 1 would hit it at the second FILL.**

## The builder's readings
| Reading | Answer |
|---|---|
| A plain set box with the rule does not redraw a cell it covers wholly; 32 or 16 slots | **agree** (brief 4.5; same result) |
| Paint reads both maps for each cell row; 64 or 32 slots a painted cell | **agree** as a charge: it gives the brief's figures. The hardware needs P only |
| Map row = width / 8 bytes, leftmost dot the top bit | **agree** |
| Watched writes in a FILL are marked and drawn afterwards; a letter loses its colours | **agree for plain writes, not for told letters, dots and clears:** `$4B-$4F` wait (finding 2) |
| After something has waited, no stop can follow | **agree:** hardware does the same. List all that waits (finding 4) |
| View or record writes in a FILL are undefined | **agree.** Add reading (finding 5) |
| Command 4 ignores BRIGHT 8 and FLASH 8 | **agree:** brief 3.1 step 3, "where the command obeys them today" |
