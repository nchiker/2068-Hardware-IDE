# End review of the SCLD 2 drawing commands (parts L1 to L5)

Opus, 2026-12-23. Commits `1d21a4d..f536907` against `docs/SCLD2_DRAWING_BRIEF.md`. **Run** = my own scripts or the page in headless Chrome, **read** = by reading.
Scripts, logs and pictures: `/tmp/claude-1000/s/749198118669/scratchpad/drawrev2/`. No source changed. No Verilator or Gowin run. Not tried on a Pi 400.

**Result: no fault found in the chip (`core/scld2.js`). It can be merged into main after findings 1 to 6 are fixed;** they are in the demo, the tests and the texts. 7 to 9 can go in the same commit.

## Findings

### 1. MEDIUM: SPACE does nothing for four seconds on page 6, and is swallowed on pages 3 and 4

Status: **Fixed**: page 6 looks for SPACE while measuring and goes on at once; page 3 and 4 pauses (and page 4 between rows) go on; the snake screen says "SPACE: stop", then "SPACE: next". Demo test: presses in a pause and while measuring.

`demos/scld2-draw.asm:618-636`, `:435-439`, `:250-257`. The line "SPACE: next" is on the screen from the start.
- **Page 6 (run, real key in the page, 1x and 8x):** SPACE pressed while the four measurements run (60 frames each) is lost: nothing looks at the key. The user must press again
  after the last number.
- **Page 4 (run):** the results of the two `pause` calls are not used, so SPACE only shortens the pause. Five quick taps were needed to leave the page. Page 3 does the same between the shapes.
- **Fix:** look at `key` in `measure`'s loop, remember a press (as `wanted` does on page 3) and go on at once or after the present measurement; the same after each `pause`. Or print
  "SPACE: next" only when SPACE works.
- **Test:** `tests/scld2-draw-demo.mjs` waits long enough before every press, so it cannot find this. Add a press 30 frames into page 6 and one in page 4's first pause.

### 2. MEDIUM: four faults put into the chip are not found by `tests/scld2-draw.mjs`

Status: **Fixed**: strings and circles are in the random sequences; a string with the watch on; a `$5E` during a FILL; four planted faults, each found.

Each was a copy of the tree with one change; all 44 checks passed (run). A fifth change, 5 slots for the shape and not 4, was found, so the method works.

| Fault | Why it is not found |
|---|---|
| The string always draws on picture 0 | `strings` (`:968`) never writes `$47` |
| The string does not first draw what the watch has marked (`core/scld2.js:1059-1060`) | no string test has the watch on |
| CIRCLE obeys the area height of parameters 12-13, against brief 3.1 | `circles` (`:1164`) leaves 12-13 at 0 |
| A write of `$5E` does not wait for a FILL | no test writes `$5E` during a FILL |

The chip does the first three right (run, see "Checked"), and the fourth (read). **Fix:** put the string and CIRCLE into the random `sequence` (`:780`), which already has both pictures, a moved view and
values left in 12-13; add one string case with the watch on and one `$5E` during a FILL. Use the first three as planted faults: the string has two now, CIRCLE one.

### 3. LOW: the speed figures in the Pi check list are not the ones the demo shows

Status: **Fixed**: the test starts the demo with the stack below $8000; the check list has the page's figures, read from the page at 1x from the Demos tab after finding 1's change (3,601, 549, 45,792, 2,992).

`docs/PI_HARDWARE.md`, check list item 4: "boxes 4,079, fills 555, letters 47,552, circles 3,374 ... a slower computer shows the same numbers".
- **In the page at 1x (run): 3,770, 549, 46,496, 3,101.** The test puts the stack at `$FDF0`; the tape's BASIC loader leaves it below `$8000`, where the display delays the CPU. With the stack at `$7F00` Node gives
  3,771, 548, 46,496, 3,103 (run).
- Who tries the Pi would see 8 % fewer boxes and circles and look for a fault. **Fix:** give the page's figures, and start the test's demo with the stack where the loader leaves it.
- The demo's own numbers are right: I counted the commands from outside, at 1x and 8x, and got the same within 2.

### 4. LOW: how a string ends is not fully described, and a refused one leaves the old answer

Status: **Fixed**: a refused command 13 sets count and reason to 0 (one change in core/scld2.js, checked by the test); the register list has the reasons, the one-byte count and the interrupt rule.

`docs/SCLD2_REGISTERS.md:298-325`, `core/scld2.js:1044-1058` (all run).
- **A refused command 13 leaves the answers of the string before it:** after 5 letters and then a refusal, `$57` reads 5, 0. Brief 6.1 says command 13 sets both to 0. Fix: set them to 0, 0 also when it is
  refused, or write "read `$52` bit 0 first".
- **The count is one byte.** With the cursor option 256 letters read as 0. Say so.
- **Reason 0 means "open, or closed by another command, a mode write or a reset".** The list says "0 open".
- **Reason 3 when the window is no longer a cursor window** (closed or another one selected in mid-string): sensible, because command 3's refusal and "full" can share one way out in the FPGA. But it is written
  nowhere. Add: "reason 3 with `$52` bit 6 = 0: the window is not open, or is 0 or 1".
- **Interrupts:** the list allows an interrupt that changes the ink. Add that it must give **no command and no question** (each closes the string) and must put back `$50` and `$4A` too if it uses them.

### 5. LOW: mistakes in the register list

Status: **Fixed** (register list; the brief's slot figure too).

`docs/SCLD2_REGISTERS.md`
- `:453` says `$5E-$5F` is free, under the line that gives `$5E` to the string; `:120` says it too. Only `$5F` is free.
- `:243-253`: the table for parameter 15 names commands 4, 7, 8. Bit 1 also works for 12 and 14, bits 0 and 5 for 12. A reader of the table alone does not find this.
- The parameter table has no line for the string (16-19), the radius (4-5) or FILL's seed (0-3).
- CIRCLE: "radius 20, 112 dots: about 1,500 slots" is only with the colour rule over new cells. Measured (run): **112 slots without the rule**, 1,008 and 1,392 with it at two places, 112 when the cells match already.
- Parameter 28: "Lines and points read bits 0-3 only" is older than this branch and wrong: in BASIC's case (modes 3-6, window 0, the ROM's set) they, and CIRCLE, obey bits 4 and 5
  (`core/scld2.js:702, 758-762`, read).

### 6. LOW: `LEAPNEXT_CHANGES.md`, rows 9 and 11 to 14

Status: **Fixed**, rows 9, 11, 13, 14.

- Row 11 says "`$40` still reads 2", row 14 says it reads 3. Row 9 says "no register or rule fixed yet". Correct both, or LeapNext reads three answers.
- Row 14 should name the two differences from LeapNext's own CIRCLE (`bank5-gfx.inc:944`, read): **a negative radius** draws the centre dot there and nothing here; in modes 1 and 2 LeapNext takes the low bytes and
  holds y at 191 first. LeapNext must keep both steps if it wants today's pictures.
- Row 13 should say that any command, also 0 and a question, closes the string, and that the count needs `$52` bit 0 = 0 first (finding 4).

### 7. LOW: three sentences in the demo do not explain

Status: **Fixed** (pages 1 and 5 with the suggested sentences; page 3 as suggested).

To someone who knows nothing (looked at in the page):
- **Page 1,** "Same lines and box, both sides." does not say what to look at. Suggested, 31 letters: "Right: touched squares recolour".
- **Page 5,** "Left clashes. Right vanishes." "Clashes" is not explained anywhere. Suggested, 31 letters: "Right: drawn twice, it is gone."
- **Page 3, the snake:** the second line says SPACE stops a fill, the last line says "SPACE: next". The first press stops, the second goes on. Print "SPACE: stop" there first.

Pages 2, 4 and 6 are clear. No text is cut off.

### 8. LOW: the Demos list is readable, but tight where it need not be

Status: **Fixed**: 14 px only up to a window height of 650 px.

`app/app.css:96`. At 800 x 600 the 17 demos fit without scrolling (run, five sizes); with the old 15 px it would scroll by 6 px. At 14 px the tails of "y" and "p" touch the line below. The tight height is used at 1920 x 1080
too, where half the panel is empty. **Fix, if wanted:** 14 px only under a window height of about 650 px. An 18th demo will not fit at 600.

### 9. LOW: small texts

Status: **Fixed**, but for docs/STATUS.md (the coordinator's).

- `docs/PI_HARDWARE.md` (table) and `SCLD2_REGISTERS.md` (FILL's FPGA note) give "145-235 cells". Brief 11.2 says to **plan with 260-420**, because R1 came out at 1.79 times its estimate. Give that figure.
- Brief `:46`: "No program was found that compares" `$40`. There is one: `rom-ext/commands/bank-f1.asm:52` (`cp 2`, `jp c`). It takes 2 or more, so 3 is fine. Correct the sentence.
- `tests/scld2-draw.mjs:1` and `tests/run.mjs` (the comment above `scld2-draw`) still say parts L1 and L2.
- `docs/STATUS.md` has no line for L1 to L5 (left to the coordinator).

## Checked and right

**1. The fixes of the first review.** Right and complete.
- **Random comparison on the real source (run): 1,190 scenes of up to 14 commands, none wrong.** Random junk in the maps, the fonts, the shapes and the unused part of both pictures; 3,373 FILLs, 2,228 of them after an earlier one,
  1,133 stopped (263 part painted) and followed by more commands; modes 1-6, both pictures, both register sets, moved view, windows partly off. Every dot, record and byte outside the maps was compared.
- **In an FPGA:** the looked-at rows are one unbroken range (read), so a first row, a last row and a compare are enough. The charge counts the eight map rows either way, so it stays. `$4B-$4F` wait as SC10 plans.

**2. The string.**
- In the same scenes: 3,406 strings, 17,837 letters against my own model: codes at and next to both ends of the range, bold with INVERSE and OVER, "BRIGHT 8", edges, covered cells, cursor option with wrap, scroll and full window, ink, paper,
  flags and font changed in mid-string, the other register set used in between, commands and questions in between, count, reason and time of each letter.
- **Equal to command 10** with the watch on, held cells, picture 1 and a moved view: 300 runs, none different (run).
- **On the Z80:** 480 rows of 64 codes by `OTIR` with an IM 2 routine that uses `$27`/`$2F` and puts `$27` back: the same picture as without interrupts, at 1x and 8x. At 8x each letter waits 52 T after OTIR's 21: 73 T, as the brief says (run).
- The brief has one letter width, 8 dots; there is no 6-dot case to test.

**3. CIRCLE.** Radius 0 to 2,047 against LeapNext's steps in 16-bit arithmetic, whole and off each side: 4.2 million dots, none different (run). In the random scenes 3,314 circles with the rule, OVER, covered cells and centres near
-32,768 and 32,767, none wrong. The step value leaves 16 bits only from radius 23,255 (run), so "2,047 or less" is safe.

**4. `$40` = 3.** No test for exactly 2 in `rom-ext`, `rom-video`, `demos`, `probes` or the tests. LeapNext's sources do not read `$40`, and its ROM and banks do not hold the usual code for it (search).
**LeapNext's present ROM runs as before (run):** two typed programs (modes 2 and 6; CIRCLE, FILL, BLOCK, INVERT, FRAME, LINE, PLOT, PRINT), one at 1x and one at 1x and 8x, on the core of `3f02eb0` and on this one: memory, video memory,
records, picture, waits, registers and time equal at every step.

**5. Old programs and the FPGA comparisons.**
- Five older SCLD 2 demos at 1x and 8x, and 16 typed lines of BASIC and `*` commands in modes 0, 2, 4, 6: everything equal to `3f02eb0`, times too (run).
- The three places that make a chip for a comparison name version 2: `engine-ref.mjs:49`, `scenarios-scld2.mjs:594`, `fpga-scld2c.mjs:36` (read).
- **Build from `core/` without naming a version:**

| File | Sees version 3? |
|---|---|
| `fpga-gw`, `fpga-mem` (`fitNewParts`) | no: no SCLD 2 is fitted |
| `fpga-f8-fit`, `fpga-f9-fit`, `fpga-f10-fit`, `scenarios.mjs` (`createMachine`) | no: they fit their own parts, without an SCLD 2 |
| `fpga-scld2m`, `fpga-scld2r1`, `fpga-wait`, `fpga-engine`, `fpga-board` | no: through the three places above |
| `slot-count`, `engine-time`, `tools/slot-numbers.mjs` | **yes; does not matter:** they measure the lab and use none of the new commands |
| main, not committed: `buf_speed.mjs` | no: it uses LeapNext's pinned copy of the core |

- The FPGA trace cache takes in all of `core/`, so the traces are made again once after the merge. That is no failure.

**6. The demo in the page (run, headless Chrome, real keys):** from the Demos tab at 1x and 8x, slow, with quick taps and with SPACE held, after "New colours", and after Reset in the middle. It always loads, ends in the stock picture, and the page
reports no error. The stopped FILL is right at both speeds. (At 8x this computer fell to 4x during the run; page 6 then said 4X, which is right.)

**7. The planted faults** give the message that belongs to the fault (read in the log of the builder's run). The FPGA notes say "not designed, not measured" and are honest, but for the cell figure in finding 9.

**8. The documents** otherwise say what the chip does. The FILL text now starts from the program's side and is good to follow.

## For the merge
- The branch merges cleanly with main's last commit (tried with `git merge-tree`, nothing written).
- **Main's working folder has changes that are not committed** in `docs/LEAPNEXT_CHANGES.md` and `tests/run.mjs` (W2). This branch changes both files. Commit W2 first, then merge.
