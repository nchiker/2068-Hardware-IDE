# Step F plan: motion (two pictures, view offset, sprites)

Drafted by a Sonnet agent; reviewed by Opus 2026-12-04 (STEP_F_REVIEW.md), all findings applied. Nothing is built. **The owner answered section 7 on 2026-12-04 (section 7a): the recommendations, plus four words from Leap Arcade and the name `*camera`.**
Read-only draft: no test, no ROM build, no run was made. Marks: **V** = read in a file (file:line given),
**I** = inferred or estimated. Everything below is **not tried on a Pi 400** (the speed page was run on one on 2026-12-02;
no motion feature has been).
"Step F" is the SCLD 2 plan's "E. Motion" (`SCLD2_PLAN.md:155-157`, `MACHINE_PLAN.md` 4.4 "E"). Storage took the letter E.

## 0. What the owner already decided
- **The parts exist on paper, agreed 2026-11-30 (V, `SCLD2_PLAN.md:155-157`):** two pictures (shown and drawn chosen
  separately, change takes effect between frames, no flicker); view offset (moves the displayed picture, wrapping);
  sprites (64 of 16x16, 256 colours with one see-through, shapes in video memory, at most 16 on a line).
- **Words agreed (V, `SCLD2_PLAN.md:57-61`):** `*draw p` / `*show p`; `*sprite n,x,y,p` / `*sprite n`; `*shape p,x,y`
  (take shape p from the 16x16 pixels at x,y of the picture). No word was agreed for the offset or the touch questions
  (V, `SCLD2_PLAN.md:131-132`: "BASIC needs functions ... not designed yet").
- **Registers agreed (V, `SCLD2_REGISTERS.md`):** `$46` shown, `$47` drawn (193-194); shapes in video banks 48-55, picture 0
  banks 0-23, picture 1 banks 24-47, 56-63 kept (213-218); sprites `$60-$64` (348-369); frame, line, view offset `$65-$6B`
  (371-380); questions `$83` (touches) and `$84` (two sprites overlap) (292-293); command 6 (copy skipping the see-through
  colour) and "copy from" picture (parameter 14) (248, 268). **Interrupt code** may use the shown picture, view, sprites and
  frame registers, but not commands, windows or parameters (155-157).
- **Left out, registers kept free (V, `SCLD2_PLAN.md:160`):** tile maps, copper, line interrupts, layers. The owner was asked
  "say if any is wanted now"; no answer is recorded, so they stay out (section 8, question 1).
- **Stock memory is one screen; with two pictures it holds what was drawn most recently (V, `SCLD2_PLAN.md:101`).**
- **Done when (V, `SCLD2_PLAN.md` step table):** a demo game screen from BASIC without flicker; touches detected.
- **Owner, 2026-12-03/04 (V, `STATUS.md:77`, `STEP_D_RUNBOOK.md:216-222`):** motion is **one complete run**, after E;
  **the Pi 400 check waits until the machine is feature complete**; new code that replaces old code removes the old copy in
  the same step; whole plan first, big problems settled in it.
- **How we build (V, `CLAUDE.md:8-13`):** one Sonnet builder, parts straight through, commit each part when its tests
  pass, never push; stops only for an owner decision, a test failing twice, or `programs`/`rom-compare` no longer matching
  stock; two Opus reviews (G3 mid, G4 end); STATUS line per part; full suite by a low-cost agent.
- **Rules (V, `CLAUDE.md`):** FPGA feasibility; one machine, three forms; every feature works on a Pi 400, top speeds optional;
  each device ships an FPGA note, a demo and a speed test; ask before pushing.

## 1. Big problems, settled

### 1.1 Memory: do two mode-6 pictures fit?
**Yes, exactly, with nothing to spare in the 512K.** Video memory is 64 banks of 8K (V, `core/scld2.js:100`: `VIDEO_RAM_BANKS = 64`).
| Banks | Bytes | Use | V |
|---|---|---|---|
| 0-23 | 196,608 | picture 0 (mode 6 is 512 x 384 x 1 byte = 196,608) | `SCLD2_REGISTERS.md:213-216` |
| 24-47 | 196,608 | picture 1, **at the same place in every mode** | same |
| 48-55 | 65,536 | 256 shapes of 256 bytes (16 lines of 16, a byte a pixel) | same |
| 56-63 | 65,536 | kept (fonts, replacement shapes) | same |
Sum 524,288 = 512K (I, arithmetic). The smaller modes use the start of each half only (mode 1 uses 24K of its 192K). A fixed
base keeps the chip simple: picture p starts at byte p x 196,608 = `$30000` for p = 1. That is **not** a power of two: in an FPGA
it is a small add of 24 to the bank number (I), still trivial.
- **Cell records** (ink, paper, flags; 3 bytes a cell) are needed for **both** pictures (V, `SCLD2_REGISTERS.md:297-299`:
  6,144 records, 18K, "in chip memory, because the display reads them"). The simulator has one set (V, `core/scld2.js:148`);
  step F makes two. 2 x 3,072 x 3 = 18,432 bytes (I).
- **What is shared by both pictures:** the eight window records and the covered map (3,072 bits) (section 1.4), the palette, the
  mode, the stock view's place (`$58-$5A`), the register sets.
- **Window to video memory:** `$E0-$E5` still shows 6 banks from `$48` (0-58, V `scld2.js:101`). To reach picture 1 a program sets
  `$48` to 24 and up; to reach a shape it sets `$48` to 48 + (shape / 32) and looks at offset (shape mod 32) x 256 (I).
- **`$82` "pictures" answer** is a constant 1 today (V, `scld2.js:689`); it becomes 2.

### 1.2 Bandwidth (display + second picture + sprites + engine, at 1x/2x/4x/8x)
Numbers already on record (V unless marked): mode 6 shown is 11.8 MB/s average (`SCLD2_PLAN.md:174`); the worst case
about 62 MB/s plus watch; sprites **8.1 MB/s peak, not the plan's 4** (`FEASIBILITY_REVIEW.md:19-23`; 256 bytes a line x 524 output
lines x 60.11 Hz, I check: 8.06); engine 28 M pixels/s fill, 14 M copy, invented (`scld2.js:96`: `FILL_RATE`, `COPY_RATE`).
- **The second picture adds no display traffic.** Only one picture is shown. The other is a target for the engine and the
  processor, as picture 0 already is. It adds a bank-number add and a second block of record RAM.
- **The view offset adds no traffic.** The read address wraps (two 16-bit counters with a modular add; I).
- **Sprites add up to 8.1 MB/s at all four CPU speeds.** They are display work, tied to the video clock, not to the CPU.
- **The CPU and the engine are what grow with speed.** The table's processor row is a **safe upper bound**, not a measure: it
  counts one access a cycle, but the window gives at most about one access per 3-4 T (`LDIR` is 2 accesses in 21 T) (I).
  Bound: 3.5 / 7 / 14 / 28 MB/s at 1x / 2x / 4x / 8x (I). A copy (14 M px/s, read + write) is 28 MB/s of memory work (I).
| Demand, MB/s (I, averages) | 1x | 2x | 4x | 8x |
|---|---|---|---|---|
| mode 6 display | 11.8 | 11.8 | 11.8 | 11.8 |
| sprites, 16 a line | 8.1 | 8.1 | 8.1 | 8.1 |
| engine copy running | 28 | 28 | 28 | 28 |
| processor, upper bound | 3.5 | 7 | 14 | 28 |
| **sum** | **51** | **55** | **62** | **76** |
A 16-bit 10 ns RAM gives about 200 MB/s of raw cycles; an 8-bit one about 100 (I, from the chip's cycle time, not a datasheet
read). So the sum is about 25-40% of the 16-bit chip and about 50-75% of an 8-bit one; **bursts inside a line, refresh and
arbitration are not in these numbers**, which is why the review says an 8-bit chip does not meet the rates and "never
delayed" cannot hold at 4x/8x with SDRAM (V, `FEASIBILITY_REVIEW.md:19-23`). Step F **changes none of that verdict**; it adds the 8.1 MB/s
the review already counted (it counts 524 output lines). **Not designed or measured.**
- **Simulator:** the chip charges engine time for commands only (V, `scld2.js:96-99`); sprites, the offset and the flip cost the
  processor no wait. **Touch detection is display work, so it never makes the CPU wait.**

### 1.3 What stock memory and BASIC drawing do with two pictures
Settled (recommendation, decision 6, section 7):
1. **Stock memory stays one screen and holds what was drawn most recently** (V, `SCLD2_PLAN.md:101`). `*draw` does not swap it.
   A swap would copy 6,912 bytes twice at 21 T a byte = about 290,000 T = 5 frames at 1x (I, `LDIR` arithmetic); a game that flips
   every frame could not afford it.
2. **Modes 1 and 2:** `PEEK`, `POINT`, `ATTR`, `SCREEN$`, **`COPY` (printer) and `SAVE SCREEN$`** read stock memory (V, `MACHINE_PLAN.md:118-120`).
   After `*draw 1` and a whole-screen redraw they tell the truth about what was just drawn. After drawing only part of the other picture they
   show a mix. **Stated limit.** A program that wants true answers redraws the whole picture, or uses mode 3-6.
3. **Modes 3-6:** `POINT`, `ATTR`, `SCREEN$` ask the chip (V, `STEP_D_RUNBOOK.md` D3 and `SCLD2_REGISTERS.md:416-424`). The chip answers
   from the **drawn** picture, so they are right for either picture. `$5B/$5C` cell records, questions `$80/$81`, commands and the
   watch all follow `$47`.
4. **The watch draws into the drawn picture** (V, `SCLD2_REGISTERS.md:194`: `$47` "by commands and the stock view"). Marked cells wait up to
   a frame (V, `scld2.js:5-8`). **Rule: a write to `$47` first draws what is marked, into the old picture** (as every command does,
   `scld2.js:~655` `flush()`), and counts as busy like other `$47` writes (V, `SCLD2_REGISTERS.md:235`). So a `POKE` just before
   `*draw 1` lands where it was meant (I).
5. **`*mode` clears both pictures** (and shows 0, draws 0, hides sprites; decision 7). It changes `$41` in the agreed list: shown, drawn, sprites. Bank F1's `modeto` already does `CALLSTOCK CLS` (V,
   `bank-f1.asm:84`). It gains: `$47` := 1, `CALLSTOCK CLS`, `$47` := 0. The clear goes through the same path as every other, so
   colours and records come out the same. A mode change makes both pictures' bytes wrong for the new layout, so leaving one dirty is not allowed.
6. **`CLS` and scroll act on the drawn picture** (and stock memory, as now).
7. **`*box`, `*copy` (same picture):** the chip draws in the drawn picture; in modes 1 and 2 the bank also writes stock memory (V,
   `bank-f2.asm:~640-690`, `HOLD`/`setpixels`). Unchanged.
8. **`*copy x,y,w,h,tx,ty,p` (new seventh number): copy from picture p** (chip command 5 with "copy from", parameter 14, V
   `SCLD2_REGISTERS.md:248`; **not built today**, V: `copy()` at `scld2.js:~624` reads no parameter 12 or 14). It is the way to restore a background.
   - **Modes 1-2: `*copy ...,p` does not write stock memory** (it cannot know picture p's pixels), so `POINT` does not see the result (same family as item 2).
   - **In modes 3-6 `*copy` runs in bank F0 on the ROM's register set** (V, `bank-f0.asm:104-110`), the set the video ROM's scroll also uses (command 5). Copy-from is parameter 14 bit 7 and `DRAW` sets bit 0 of the same byte (V, `SCLD2_REGISTERS.md:248, 413`).
     **`*copy` puts parameter 14 back to 0 on every way out** (done, error, BREAK), or the next scroll would copy from the other picture.
   - **The seventh number is needed in F0's `COPY16` (modes 3-6) and in F2's `copycmd` (modes 1-2).** With copy-from, the cell **records come from picture q's set**, not only the pixels.
9. **`*save "name" screen` saves the drawn picture** (its pixels, its cell records through `$5B/$5C`, the palette, the mode). **`*load` loads
   into the drawn picture.** If the file's mode differs, `*load` changes mode first, as E4 does (V, `STATUS.md:5`), which makes
   drawn = 0 and clears both; **`*load` then puts `$47` back to what it was before**, so the file lands where asked. Sprites are not part of a picture and are not saved. The step stays `$48` over the right banks
   (V, `bank-f1.asm` `WBASEAT`, `VWBASE`): picture p starts at bank 24 x p. The file format does not change (V, `bank-f1.asm:~158`).
10. **Reports (BREAK, any error, the INPUT prompt) with drawn not equal to shown, an offset and sprites on.** The editor, reports and `INPUT` draw in the **drawn** picture: in modes 1-2 they write stock memory and the watch draws it there (V, `scld2.js:338-340` mark, `:240-244` flush); in modes 3-6 the ROM sends commands there (V, `SCLD2_REGISTERS.md:194`).
    Left alone, BREAK in a flip loop leaves "L BREAK into program" and all typing in the hidden picture: the machine looks hung. **Settled (recommendation, decision 1):**
    - **At every report in modes 1-6: drawn := shown (`$47` := `$46`), and sprites off (`$64` bit 0 := 0).** One patch site in the video ROM's report path, named in the build's patch list; mode 0 stays stock (the patch tests the mode first).
    - Then `*show 1` typed alone also draws on 1, so the editor is seen. `*draw 1` typed alone does nothing visible: it is for a program, or one line with `:`. The next `*sprite` turns sprites on again, so `CONTINUE` works.
    - **Alternative (stated limit):** no patch; the manual says "after BREAK type `*draw 0: *show 0`". Not recommended: the owner meets it first.

### 1.4 Windows, the covered map, the offset and a fixed lower band
- **Windows and the covered map belong to the screen, not to a picture** (I, a decision of this plan; they are "areas of the picture",
  V `SCLD2_REGISTERS.md:305`). One set of eight records, one covered map. A window's text goes into whichever picture is drawn.
  **Consequence:** a game with a text window must print into both pictures, or accept the text only in one.
- **The offset moves the picture, windows and stock view included, in BASIC's drawing area** (V, `SCLD2_REGISTERS.md:379-380`). All drawing, windows,
  the covered map, `PLOT` coordinates and cell records are in **picture coordinates** and know nothing of the offset. Only the
  display (and the touch check, which looks at what is displayed) applies it. So `PLOT 10,10` lands at the same picture
  pixel with or without an offset; on the screen it appears moved.
- **A fixed lower band (recommendation, decision 2):** the chip applies neither the x nor the y offset to the lines below BASIC's area (176 lines in modes 1-4, 368 in modes 5-6: the lower screen, V `SCLD2_REGISTERS.md:419`), and **draws no sprites there**.
  - The y offset then **wraps at A (176 or 368), not at H.**
  - It settles the editor and `INPUT` (they sit in the band, unmoved, with no sprite over them), and gives a game a fixed score line (`PRINT #1`).
  - FPGA cost: one line comparator (I). It is a narrow split, not the left-out line interrupt.
  - **Alternative (stated limit):** the lower screen moves with the offset and sprites draw over it; a program that scrolls and wants to type sets the offset back first, and the demo scrolls only an area without the score.
- **Sprites do not move with the offset** (V, `SCLD2_REGISTERS.md:364`); their positions are **screen** positions, clipped at the band.
- **Window clip is unchanged by two pictures:** `covered[]` is looked at for the drawn picture only (V, `scld2.js:384`, used by `viewByte`,
  `drawLetter`, `copyBox`).
- **16-colour modes with an odd offset:** a pixel is half a byte. The display reads by pixel position (V, `paintLine` `scld2.js:353-366`
  does `x >> 1` and a nibble), so an odd x offset needs only that the x index wraps before the nibble is taken (I).

### 1.5 Timing of flips (between frames; interrupt code)
- **The hook already exists (V):** `machine.js:61` calls every bus device's `onFrame` at each frame end; the hardware ports pass it on as `part.tick(now)` to every part (`hwregs.js:65`), and the SCLD 2 is a part (`config.js:118-120`). **The chip uses `tick(now)`. No new hook** (not in `scld.nextFrame`: two hooks would break the remove-replaced-code rule). It works with watch off, which sprites and flips need.
  Built in **F1**, with `$65`, because `*show` waits on `$65`.
- **The order is fixed by code (V, `machine.js:59-66`):** `screen.nextFrame`, then the parts' `tick`, then `cpu.irq()`. A latch at frame start therefore comes **before** the interrupt: every write by interrupt code would show one frame late.
- **Latch point (recommendation, decision 4): the start of the line before the first picture line, line 39** (V, `core/raster.js:12`, first picture line 40). Interrupt-code writes then show in the same frame, and nothing is drawn between frame start and line 39, so there is no tearing. The chip keeps the latch time (frame start + 39 x 1,792 ticks, I) and applies pending values when the clock passes it.
  FPGA: a compare on the line counter it already has.
  **Alternative:** latch at frame start; interrupt code's writes show one frame late (and "next frame" in the register list means the frame after the next interrupt).
- **Latched at the latch point:**
  - `$46` shown picture;
  - the view offset: **each value commits when its own high byte is written** (the agreed rule, V `SCLD2_REGISTERS.md:379-380`): x on `$69`, y on `$6B`. A latch between the x pair and the y pair moves only x for one frame (stated);
  - the sprite registers `$62` (see-through), `$63` (background), `$64` (shown, go) and the sprite records (a shadow copy of 64 x 8 bytes written by the processor, copied live at the latch when the **go bit** is set, see below).
  **Not latched:** `$47` drawn picture (acts at once, after the flush in 1.3 item 4), the palette, shapes (video memory; a shape drawn over while shown shows at once, as any picture byte does).
- **Sprite group update (recommendation, decision 3):** the copy to the live records happens at the latch only if **`$64` bit 1 ("go")** is set; the copy clears it. `*sprite` sets go after writing its 8 bytes, so each `*sprite` statement is all or none. Machine code updating a group writes all records, then sets go: all together or none.
  A BASIC program updating several sprites with several statements can show the first alone for one frame (stated).
  **Alternative:** no go bit; each record goes live at the next latch (a frame can fall half way through a group).
- **Touches lag up to two frames** after a `*sprite` (the latch, then the frame, then the pass at its end). Said in the manual and in the F3 typed test.
- **Reading back:** `$46` reads what was asked for (V, `SCLD2_REGISTERS.md:193`). To know the flip happened, machine code **writes `$46`, then
  reads `$65`, then waits until `$65` changes**. In that order only: read first and a frame boundary between read and write
  returns early (I). `$65` is the frame counter, 0-255, wrapping (V, `SCLD2_REGISTERS.md:374`), built in **F1**. Between frame start and line 39 the hidden picture is not shown, so the wait on `$65` stays right with the line-39 latch (I).
- **BASIC `*show p` does exactly that** and returns after the flip (decision 8), so the next statement may draw on the picture that
  was shown. **`*show p` of the picture already shown returns at once** (no frame wait). It does not use stock's FRAMES (that needs interrupts on; `$65` works with `DI`) (I).
- **Interrupt code:** may write `$46`, `$68-$6B`, sprite registers, read `$65-$67` (V, `SCLD2_REGISTERS.md:155-157`). **Must not write `$47`**: it
  is "drawn", and the main program may be half way through a command. **Sprite records:** `$61` steps a hidden byte pointer that no
  program can read back, so the palette's rule applies (V, `SCLD2_REGISTERS.md:157`): **either the interrupt handler or the main program writes
  sprite records, not both**. `$60` (sprite number) is readable and a write to it also sets the byte pointer to 0 (I).

### 1.6 The Pi 400 cost
Measured on a Pi 400 on 2026-12-02 (V, `measurements/pi400-speed-2026-12-02.txt`, `PI_HARDWARE.md:127-130`): the whole machine 4.7x real
time at 1x with video, 2.5x at 2x, 1.5x at 4x, **0.8x at 8x**; one mode 6 frame 4.814 ms of 16.6 ms, of which drawing the picture 2.961 ms;
a full scroll 0.406 ms; the page copy of a 640 x 480 picture 2.748 ms. **No motion feature has been run there.**
- **Laptop figures (V, `FEASIBILITY_REVIEW.md:33-35`):** mode 6 display 0.64 ms a frame, 16 sprites on a line 0.18 ms.
- **Scaling (V, `MACHINE_PLAN.md:334-335`, `measurements/pi400-speed-2026-12-02.txt:11-12`; applied to sprites: I):** the Pi's mode 6 frame is about 2.1-2.8 times the laptop's. So
  sprites at 16 a line are about **0.4-0.5 ms** on the Pi, the offset almost nothing, the touch pass about 0.3 ms (I, guesses from the spike). A mode 6
  frame with sprites would be about 5.5 ms of 16.6 (I). At 1x there is room; **at 8x the machine already runs at 0.8x, so sprites make it
  slower; the top speeds stay optional** (CLAUDE.md).
- **The second picture costs the Pi nothing at display time** and 18K of record arrays. Copy-picture-to-picture uses `copyWithin`, 0.005 ms
  (V, `FEASIBILITY_REVIEW.md:33-35`).
- **To keep it cheap:** the sprite pass runs only for lines that have a sprite; the touch pass runs once a frame and only when a sprite is shown;
  the offset splits a line into two runs instead of a modulo on each pixel (I).
- **Builder must add Pi rows to `app/speed.html`** (sprites 0 / 16 / 64, offset on, touch on), ready to run, and say they are **not run on a Pi 400**.

### 1.7 Bank room for the new `*` words (no bank F4)
Free bytes now (V, `STATUS.md:5-6, 12`): below the gate F0 1,756, F1 896, F2 1,348, **F3 670**; above the gate **3,139 in every bank**, `$3046-$3C88` (V, `commands-build.mjs:79-83, 159`; proven by E0, no code over `$3C89`; no bank uses it yet).
Estimated need (I), **recommended set** (section 4): `*draw` 70, `*show` 120 (with the wait), `*camera` 160 (two 16-bit numbers, the PLOT conversion), `*sprite` 300 (two forms, signed 16-bit
x and y, conversion, 8 bytes to the chip, go), `*shape` 160, `*touch` 290 (64 bytes, the optional b), a signed reader 15, a mode check 1-6 about 30, a small shared parser 100 = **about 1,250**.
The bigger set (with `*spritecolour`, `*shapeto`/`*shapefrom` 420, `*overlap`) is about 1,800.
- **Recommended: the motion words go in F0, above the gate.** Above the gate F0 has 3,139 free (plus 1,756 below). The dispatcher searches bank 0 first (V, `gate.inc:40-60`; `COMMANDS.md:113`), so `*sprite`, called many times a frame, is found first. A fifth bank would make every motion word pay four misses.
  The signed reader goes beside `take16` below the gate. F2 (1,348 + 3,139) is the second choice.
- **Small changes elsewhere:** F0 `COPY16` seventh number and parameter 14 reset (+60); F1 (`*save/load screen` base bank by picture, +60; `modeto` clears picture 1, +30; `*load` restores `$47`, +20; of 896); F2 (`copycmd` seventh number, +90; of 1,348).
- **E6 (RAM disk) is not built yet:** check every bank's free-bytes line at the start of F1 and at the end of each part.
- **Names match whole** (V, `gate.inc:82`: "the typed name must end here"), so `*shape` and `*show` do not clash.
- `tests/commands-more.mjs` already checks 15 banks (V, `:203`; the comment at `:175` is stale). With no new bank nothing changes there.

## 2. The register interface: as built today against what motion adds
Verified against `core/scld2.js`. `registers: [0x40, 0x7F]` (V, `scld2.js:717`) so no register map change.
| Reg | In `SCLD2_REGISTERS.md` | In `core/scld2.js` today (V) | Step F |
|---|---|---|---|
| `$40` | version 2 | built (`VIDEO_VERSION = 2`) | unchanged (version stays 2; a program asks `$82` for pictures, see 1.1) |
| `$41` | mode; write stops engine, resets windows, stock view, offset | built (`setMode`, `scld2.js:743`); offset does not exist yet | also: shown := 0, drawn := 0 (applied at once), sprites hidden and records cleared, both pictures' records cleared (decision 7) |
| `$42-$44` | palette, banks | built | unchanged |
| `$45` | link bits | built | unchanged |
| **`$46`** | shown picture 0/1, next frame, reads asked value | **not built** (reads 0) | **F1**, latched at line 39 |
| **`$47`** | drawn picture 0/1 | **not built** | **F1**: every draw, record and question uses the base 196,608 x p; set to `$46` at a report (1.3 item 10) |
| `$48-$4F` | window base, banks, register set, colour ops | built | `$48` unchanged; stays not following `$47` (V, `SCLD2_REGISTERS.md:220`) |
| `$50-$5D` | tell and ask, windows, stock view | built | unchanged. `$5B/$5C` follow `$47` |
| `$52` commands | 0-5, 7, 8, 10 | built (`COMMAND`, `scld2.js:77`); **6 not built** | **F1: command 6** (copy skipping the see-through colour **parameter 12**, V `SCLD2_REGISTERS.md:246`) and "copy from" (parameter 14 bit 7 uses it, bit 0 picture) for commands 5 and 6; **F3: command 11 grab** (below) |
| `$82` | screen: ..., pictures | built, pictures = 1 (`scld2.js:689`) | pictures = 2 |
| **`$83`** | touches since last asked: 8 + 8 bytes, then cleared | not built | **F3** |
| **`$84`** | do two sprites overlap now | not built | **F3**, answers from the **shadow** records (what the program last wrote), not the live ones; for machine code (no BASIC word in the recommended set) |
| **`$60-$64`** | sprites | **not built** | **F3**; `$64` bit 0 shown, **bit 1 go** (new, decision 3) |
| **`$65`** | frame counter | not built (the stock chip has `frames`, V `scld.js:19`, not readable here) | **F1**, with the `tick` hook |
| **`$66-$67`** | current line (of 262), reading `$66` holds `$67` | not built | **F2** (line = (tick - frame start) / **1,792** ticks: 224 T x 8, V `core/clock.js:7-8`, `raster.js:11`, `TICKS_PER_LINE`; the 896 in `ACCURACY.md:15` counts crystal ticks, not the simulator's) |
| **`$68-$6B`** | view offset x, y | not built | **F2** |
| `$6C-$6F` | kept | not built | stay unbuilt; `$6F` has been named for a window message port (V, `SCLD2_REGISTERS.md:436`) |
| `$70-$7F` | free | free | free |
New chip command (not in the register list; this plan adds it, marked as a change to the agreed list, I): **command 11, grab**: take the 16 x 16
pixels at x, y of the **drawn** picture into shape p (parameter 8 low byte = p). 16-colour pixels are stored as colour numbers 0-15.
It is needed because the processor cannot see the picture's bytes cheaply in both pixel formats; it reuses the picture reader (I).
Sprite record bytes (V, `SCLD2_REGISTERS.md:357-363`): 0-1 x, 2-3 y (signed 16 bits, screen pixels), 4 shape, 5 flags (0 visible, 1 mirrored, 2 upside down), 6-7 spare.
`$62` see-through colour, `$63` background colour (reset 0 both), `$64` bit 0 sprites shown, bit 1 go.

### 2.1 What each new register does in the chip (rules to build)
- **Pictures:** `picBase(p) = p x 196,608`. `ram[...]` index in `setPixel`, `getPixel`, `viewByte`, `fillRun`, `copyLine`, `question`, `paintLine` (shown
  base) all add a base. `recInk/recPaper/recFlags/flashCells` become two sets, chosen by `$47`; the display uses the shown set for `FLASH`.
- **Copy from picture q:** source base = q, **source records from picture q's set**, target base = drawn. Same-box overlap rule only when q = drawn. Charged as a copy.
- **Command 6:** as 5, skipping source pixels equal to parameter 12. Records are **not** copied (a see-through copy is not whole cells) (I).
- **Sprites in the picture path:** `paint()` gets the picture line, applies the offset (two runs; not below the band, 1.4), then composes sprites for that line
  (16 at most, lowest numbers first, see-through skipped, lower number on top; none in the band). One routine builds the line's sprite list; paint and touch both use it.
- **Touches (V rule, `SCLD2_REGISTERS.md:367-369`):** two drawn non-see-through sprite pixels in one place; or one over a picture pixel not equal to `$63`. A sprite left out by
  the 16 limit or off the screen or in the band touches nothing. Flags accumulate over the frame, cleared when `$83` is read.
  **Computed by a pass at each frame end** (in `tick`, for the frame just shown, from the live sprite records and the picture and offset that were shown). **It does not depend on painting**: the lab sets `videoOn = false` when the
  tab is hidden and for tests (V, `app/main.js:137`, `raster.js:21`), and touch answers must not change with that (I).
  **Stated difference from real hardware (engineering, not the owner's):** a chip would check each pixel as it is displayed; here a picture byte drawn on the **shown** picture after the latch counts at the next frame.
- **`$84`:** compares two sprites' shapes and places pixel by pixel, whether displayed or not, using the **shadow** records. Charged 256 pixels of engine time (I).
- **Question timing:** `$83` and `$84` use the busy rule (V, `SCLD2_REGISTERS.md:235-238`); `$84` counts as busy (V, `FEASIBILITY_REVIEW.md:29`).
- **Mode 0:** sprites, offset and pictures do nothing; commands refuse (V, `scld2.js` `command`: `if (!mode)`). The motion words need **mode 1-6**, else J: a new check (V: `needmode` in `bank-f2.asm:253-261` allows modes 1-2 only).

## 3. Each form
| | Simulator (browser, Node) | Pi 400 | FPGA (**not designed**) |
|---|---|---|---|
| Pictures | one `ram` array (V, `scld2.js:127`), base added; second record set | the same code; nothing new | +24 added to the bank number for picture 1; a second 9,216-byte record RAM; `$46` latched at line 39 |
| Offset | the display reads with two runs per line | the same | two 16-bit counters with wrap; two registers latched at line 39; one line comparator for the fixed band |
| Sprites | per-line list + compose in `paint`; shadow and live copies of the records; touch pass at frame end | the same, JS | 64 x 8 bytes live + 64 x 8 shadow (1K block RAM); a line scan choosing up to 16 sprites for the next line (64 comparisons in a line time, I); a line buffer fed from shape memory (256 bytes a line) that keeps **the sprite number of each pixel (6 bits)**; the touch bits come from it and a compare with `$63` (two 64-bit registers, cleared on read) |
| Shapes | video banks 48-55 | the same | in the RAM chip (64K) |
| Frame counter, line | the machine's tick | the same | counters already in the stock video logic |
| Speed | numbers in section 6 | **not tried on a Pi 400** | not measured |
**FPGA note (to ship; nothing designed or measured; says what stays unknown):**
- *In the FPGA:* the shown/drawn picture bits and their latch at line 39 (a compare on the line counter); a bank-number add (+24); 2 x 16-bit offset registers with latch and wrap counters; a line comparator for the fixed band; sprite record RAM (live and
  shadow, 1K); a sprite line scanner; a line buffer; the touch flag logic (two 64-bit registers); the frame counter and line counter; a second set of
  cell-record RAM (9,216 bytes at 3,072 cells x 3). All ordinary logic (V, `FEASIBILITY_REVIEW.md` verdict: "nearly all is ordinary FPGA logic").
- *Which line buffer (a choice to make, not made):* a whole-line buffer (512 pixels, double-buffered), or 16 sprite rows kept and a per-pixel x compare. Either holds the sprite number per pixel: **512 x 6 bits more**, still small. A "drawn" bit alone would not let a touch set the bit of the sprite underneath.
- *Outside:* the RAM chip that already holds the 512K; nothing else.
- *Memory and timing:* 8.1 MB/s of sprite fetch on top of the display (section 1.2). **Modes 1-4:** one sprite row per 2068 line (about 1,800 clocks at 28.224 MHz), rows held for the two output lines. **Modes 5-6:** each of the two output lines is its own picture line with its own sprite row (V, `scld2.js:370-375`), so the scan and fetch must finish in **one output line, about 896 clocks** (I). The 8.1 MB/s already counts 524 output lines (V, `FEASIBILITY_REVIEW.md:19-21`), so the bandwidth table stands.
- *Unknown:* whether the scan fits beside the display fetch on the chosen RAM; the arbitration with the engine and the processor (the review's finding 3, V); the real shape-fetch timing;
  the cost of the second record RAM on the chosen FPGA; HDMI output (still undecided, V `SCLD2_PLAN.md:179`).
Feasible by this reading, **no owner question needed** (nothing here is software-only). The ones to watch: the per-pixel sprite number in the line buffer and the sprite scan time in modes 5-6.

## 4. The BASIC side
All words are `*` commands in **bank F0, above the gate** (1.7). They run twice (check, then run) and must read their arguments the same way each time; **nothing
may change before `call ends`** (V, `COMMANDS.md` "A command bank"). Numbers are read with stock's `NUMBER`/`TAKEBYTE`.
**Negative numbers need a new signed reader beside `take16`** (about 15 bytes): `take16` jumps to `outofrange` on NZ (V, `bank-f0.asm:122-125`), and FP2BC sets NZ for a negative number and returns its size in BC (V, `names-stock.inc:11`), so `*sprite 0,-5,50,0` would give B today. The reader: FP2BC, carry to B, NZ negates BC, then checks -32768..32767. `*sprite` and `*camera` use it. No "offset of 32768" fallback.
**Errors are stock's** (V, `COMMANDS.md`): a number out of range is **B Integer out of range**; mode 0 or no SCLD 2 is **J Invalid I/O device**; a bad syntax is **C Nonsense in BASIC**, refused when typed.
**Why star words** (V, decision 17): no stock keyword fits. `DRAW` means a line, and a door reading `DRAW 1` as "draw on picture 1" would confuse; no 2068 keyword means show, offset, sprite or shape.

**Recommended set (fewer words; decision 5):**
| Typed | Does | Modes | Errors |
|---|---|---|---|
| `*draw p` | BASIC and the stock view draw on picture p (0 or 1) from now on. Marked cells go to the old picture first (1.3). | 1-6 | p not 0/1: B. Mode 0: J |
| `*show p` | picture p is displayed from the next latch; **returns after the flip, or at once if p is already shown**. | 1-6 | same |
| `*camera x,y` | the view moves (owner 2026-12-04: Leap Arcade's word; it wraps, Arcade's clamps). **Counted like `PLOT` (decision 10):** the bottom-left corner of the drawing area shows picture point x,y, wrapping (x at W, y at **A = 176 or 368**, the band stays, 1.4). `*camera 0,0` is plain. Chip: x_chip = x mod W, y_chip = (A - y) mod A (I). Applies at the next latch. | 1-6 | numbers beyond -32768..32767: B |
| `*sprite n,x,y[,p]` | sprite n shows shape p (**p left out: the shape and mirror stay**, as Arcade's `SHOW` without `FRAME`; p given: mirror 0), its **bottom-left pixel at screen point x,y** (decision 9; PLOT-style, but a **screen** point: with an offset or a moved stock view it is not the picture point). Turns the sprites on. Chip y_top = (A - 16 - y), A = 176 (modes 1-4) or 368 (modes 5-6) (I; from `SCLD2_REGISTERS.md:419`: "picture line = 175 or 367 - y"). x, y may be negative or off screen: the part on screen shows; nothing shows in the band. | 1-6 | n not 0-63, p not 0-255: B |
| `*sprite n,x,y,p,f` | also f: 0 none, 1 mirrored, 2 upside down, 3 both | | f over 3: B |
| `*hide n` | hide sprite n (position, shape and mirror kept), as Arcade's `HIDE` (replaces the one-number `*sprite n`) | | n over 63: B |
| `*flip` | show the drawn picture, draw on the other one from now on, and **wait for the flip** (as Arcade's end of tick). A game loop: draw, `*sprite`..., `*flip`. The newly drawn picture holds the frame before last: redraw what moves. If drawn = shown it only switches drawing. | 1-6 | Mode 0: J |
| `*hit a,n,m` | write 1 at address a if sprites n and m (both shown) overlap now, else 0 (question `$84`, the shadow records, their 16 x 16 boxes), as Arcade's `HIT(a,b)`. Address rule as `*touch` | 1-6 | n, m over 63, address bad: B |
| `*shape p,x,y` | take shape p from the 16 x 16 pixels of the **drawn** picture whose bottom-left pixel is PLOT point x,y (chip command 11). Colours are the picture's palette numbers; pixels equal to `$62` (default 0) become see-through when shown | 1-6 | p over 255: B |
| `*touch a[,b]` | write 64 bytes at a..a+63, **one for each sprite**: bit 0 set = it touched a sprite, bit 1 = it touched the background, since the last `*touch`; then clear (question `$83`, expanded from 16 bytes). **With b: b is the background colour** (`$63`, 0-255) for the passes that follow. **Address rule like POKE's:** the 64 bytes must fit below 65536, and not in the system variables (I: "above the system variables"; builder picks the one `POKE` uses) | 1-6 | address bad, b over 255: B |
| `*copy x,y,w,h,tx,ty,p` | the existing `*copy`, with an optional seventh number p: copy from picture p to the drawn one | 1-6 | p not 0/1: B |
- **Dropped from the recommended set:** `*shapeto`, `*shapefrom` (420 bytes), `*spritecolour`; `*overlap` came back as `*hit` (owner 2026-12-04). **`$84` and `$62` stay for machine code.** The see-through colour stays 0 unless machine code sets `$62`.
- **Shapes to files:** save the picture the shapes were drawn on (`*save "c:ships" screen`) and `*shape` again after loading it. No shape code on tape.
- **Alternative: the bigger set (decision 5), kept ready:** `*shapeto p,a` (copy shape p's 256 bytes to address a; `SAVE "c:ship" CODE a,256` then reuses E3's file words), `*shapefrom p,a`, `*overlap a,n,m` (1 or 0 at address a: do sprites n and m overlap now, question `$84`, reads the shadow records), `*spritecolour t,b` (see-through t and background b, 0-255, reset 0). Address rule as `*touch`. About +550 bytes (1.7). Shorter names are possible.
- **Name of the offset word: `*camera x,y`** (owner 2026-12-04; `*camera` and `*scroll` were the other names). Elsewhere in this plan "offset" is the chip's view offset that `*camera` sets.
- **Mode check:** every motion word needs mode 1-6, else J (2.1).
- **Why `*touch a` into memory, not a function:** a BASIC function needs a new syntax-table entry in stock's ROM, and the stock ROM is never changed (V, `STEP_D_RUNBOOK.md` rule 3); the video ROM changes only at listed
  patch sites. A statement that stores bytes needs no patch. A program reads them with `PEEK`: `IF PEEK (a+3)>=2 THEN ...` (touched the background), `IF PEEK (a+3)=1 OR PEEK (a+3)=3 THEN ...` (touched a sprite) (I).
  The program keeps 64 bytes safe with `CLEAR`.
- **Frame count and current line** are not BASIC words: stock's `FRAMES` (23672) is the frame count, and the line is for machine code (`$66-$67`).
- **What each does in each mode:** pictures and offset work the same in 1-6; the pixel is a pixel of the mode. In modes 1-2 a sprite pixel is two screen columns wide (V,
  `paintLine` doubles in 256-wide modes, `scld2.js:353`); in modes 3-6 one column; in modes 5-6 one picture line is one of the two output lines. So a sprite is 16 pixels of the **picture**, small in 5-6. Doubling is not offered
  (question 3).
- **Windows:** `*window` and `PRINT #n` draw in the drawn picture (1.4). `*draw`, `*show`, `*camera` and sprites **do not touch windows**; the covered map and records stay. A window shows in the shown picture only if
  the program drew there. `*mode` closes windows (V, `bank-f1.asm:70`).
- **`*save "name" screen`, `*load "name" screen`:** the drawn picture (1.3 item 9).
- **The two-pass rule:** each word reads all its numbers in the check pass with `NUMBER`, calls `ends`, then in the run pass takes them off the calculator stack last-first (V, `boxcmd`, `bank-f2.asm:640`). The
  optional last number (`*sprite ...,p,f`, `*touch a,b`, `*copy ...,p`) is found by looking for a `,` at that place in both passes (V, `cls` in `bank-f2.asm:263-277` does this for `#n[,part]`). Both are right.
- **BREAK:** none of these runs long enough to need a check. `*show` waits at most one frame (16.6 ms) (I). What BREAK shows is in 1.3 item 10.
- **Interaction with `INK`/`PAPER`:** `*shape` and `*sprite` use palette numbers, not the current colours.
- **Manual:** every example in `manual/index.html` is typed (rule from E). A `docs/COMMANDS.md` section "Motion" with the table above, the stated limits (1.3 items 2 and 8, 1.5) and "after BREAK".

## 5. Where the code goes
| What | Where | Size (I) |
|---|---|---|
| Chip: pictures, base, records x 2, command 6 and copy-from, `$46/$47`, `$82`, `$65`, `tick` | `core/scld2.js` | JS |
| Chip: `$66-$67`, view offset, display wrap, fixed band, line-39 latch | `core/scld2.js` | JS |
| Chip: sprites, shadow and live records, go bit, per-line compose, touches, `$83/$84`, command 11 | `core/scld2.js` (or a new `core/sprites.js` it calls; builder's choice, the file is already 912 lines) | JS |
| Words: `*draw *show *flip *camera *sprite *hide *shape *touch *hit` and the signed reader | **bank F0, above the gate** (signed reader beside `take16` below); no new bank | ~1,450 of 3,139 above the gate (+ 15 below) |
| `*copy` seventh number, parameter 14 reset | F0 `COPY16` (+60 of 1,756), F2 `copycmd` (`bank-f2.asm:727`, +90 of 1,348) | small |
| `*mode` clears picture 1; `*save/*load screen` base by picture; `*load` restores `$47` | F1 (`modeto` `bank-f1.asm:68`, picture code) | +110 of 896 free |
| Report path: drawn := shown, sprites off | **video ROM, one patch site** in the report path (builder finds it; named in the build's patch list); mode 0 stays stock | small (I) |
| Lab: Video tab line (shown, drawn, offset, sprites shown) | `app/` | small; `docs/lab-ui-mockup.html` first if the Video tab changes (E2's rule) |
**Patch sites in stock ROM: none. Patch sites in the video ROM: one (the report path).** No new door. `RELIED_ON` (the stock bytes the build checks) gains the bytes the new patch relies on, if any.
Sprites are composed into the frame by the chip; there is no separate overlay in the page canvas (dropped).
**Remove replaced code in the same step:** the single record arrays and the single `ram` base in `scld2.js` are replaced, not kept beside the new ones.

## 6. Parts and gates (streamlined flow: one builder, straight through)
Each part: tests in `tests/run.mjs` (one `node` command each), the owner's typed keys first (`tests/commands-lib.mjs`: `enter`, `type`, `chord`), the **screen** checked with `m.video.frame()` once per
reading (a mode 5/6 frame is costly, V `STEP_D_RUNBOOK.md`), commit when green, never push. STATUS line per part. `rom-compare`, `rom-compare-video`, `programs` (26 SAME) and `bench` (within 10%) go to a
low-cost agent: `node tests/run.mjs --all --jobs N`. **The builder stops only for:** an owner decision, a test failing twice, `programs`/`rom-compare` no longer matching stock, or a rule 6 case (stock fact not in the manual).
**The first line of every part is: `rom-compare-video` and `programs` still match stock in mode 0, and bench is within 10% with no sprite, no offset and picture 0 (the no-motion path costs nothing).**

**F1: two pictures (chip + `*draw`, `*show`, the report rule).** Chip: base, record sets, `$46`/`$47`, `$47` flush rule, command 6 and copy-from, `$82` = 2, **`$65` and the `tick` hook, the line-39 latch**. Bank F0 above the gate: `*draw` and `*show` only, the mode check 1-6. F1 bank: `modeto`
clears picture 1, `*save`/`*load screen` follow the drawn picture, `*load` restores `$47`. F0 `COPY16` and F2 `copycmd`: the seventh number, parameter 14 reset. **Video ROM: the report patch (drawn := shown; sprites off arrives with F3's `$64`).**
**Typed test first (screen checked), one line where the owner would type blind:** `*mode 2`; `PAPER 1: INK 7: CLS` (blue screen); `PRINT "ZERO"` (white ZERO on blue); then the one line
`*draw 1: PAPER 2: INK 7: CLS: PRINT "ONE": *draw 0`. **Screen must still show blue and ZERO, no red.**
Then `*show 1` (screen red with ONE, no ZERO); `*show 0` (blue with ZERO); `*show 0` again returns at once. Then `*draw 1: *copy 0,150,64,16,0,150,0: *draw 0` (copy from picture 0 into picture 1: the ZERO text area appears on the red picture, checked by pixels; the builder picks the exact box).
Then `*mode 6`, `*draw 1: CIRCLE 256,180,100: *draw 0`, `*show 1` (circle shown; picture 0 empty), `*show 0` (empty). `*show 2` gives B; `*draw -1` gives B; `*mode 0` then `*show 1` gives J.
`*save "x" screen` with drawn = 1 and `*load` back into drawn = 1 (picture 1 only changes). A mode 3 file loaded in mode 5 (mode changes, both cleared, `$47` put back).
**Report tests:** `*draw 1` then BREAK in a loop: the report is on the shown picture and drawn = shown; an error (`*draw 1: PRINT 1/0`) with drawn not equal to shown: the report is visible; `INPUT` with drawn not equal to shown (stated limit or fixed, as built); mode 0 unchanged.
**Chip tests** `tests/scld2-pictures.mjs`: both pictures keep their bytes; records separate; `FLASH` follows the shown picture; a watched write before `$47` lands in the old picture; window clip with covered cells on both; command 6; copy-from takes the records of picture q;
`$47` writes during busy wait; `$46` takes effect at line 39 only; **an IM 2 handler flipping `$46`: which frame shows it (the same frame with the line-39 latch)**; `$65` counts through the `tick` hook with watch off; a mode write resets; reset keeps bytes (V, `SCLD2_REGISTERS.md:148`);
**`*copy ...,1` then a scroll, in modes 3-6** (parameter 14 is 0 after `*copy`); **`*show` of the shown picture returns at once**. **Speed:** `*show` flip cost (frames per 100 flips); copy picture to picture, mode 6, in simulated ms (expected 14 ms charged, V `scld2.js:96`) and in real ms (Node and headless Chrome, `bench --scld2`).
**Gate G1:** report. No Opus review here.

**F2: the view offset, frame line and fixed band.** Chip: `$66-$67`, `$68-$6B` (each value commits on its own high byte), display with the offset (two runs per line; 16-colour odd x), the fixed lower band. Bank F0: `*camera` with the signed reader.
**Typed test first (mode 2, drawing area 176 lines; every expectation is a SCREEN x,y and a colour):** `*mode 2`, `PAPER 0: CLS`, `INK 2: *box 0,0,8,100` (a red bar: picture x 0-7, picture lines 76-175).
Before: screen x 0-7, lines 76-175 red. `*camera 8,0`: **picture x 0-7 shows at screen x 248-255**, lines 76-175 red; screen x 0-7 not red; checked on the frame. `*camera 0,0` (back).
`*camera 0,8`: the bar moves down 8 lines with a wrap at 176: screen x 0-7 red at lines 0-7 (picture lines 168-175 wrapped to the top) and 84-175; lines 8-83 not red. **The lower screen (lines 176-191, paper 0) is unchanged**; `*camera 0,0`. In mode 1 an odd offset `*camera 1,0`: the same bar at screen x 255 and the next pixel. A negative offset `*camera -8,0` equals `*camera 248,0`.
In mode 5: `*camera 100,50` (corner pixels as screen x,y and colour; wrap at 368). Typing `PRINT "X"` with an offset set shows it in the unmoved band, if the editor is there (the fixed band).
**Chip tests** `tests/scld2-offset.mjs`: the offset commits at line 39; **each pair commits on its own high byte, and a latch between the x pair and the y pair moves only x for one frame**; wrap at W and at A (176/368), not H; the band lines never move; 16 colours with odd offsets; `FLASH` cell with offset (cell index follows the wrapped x); `$65` counts frames; `$66/$67` read at known ticks (1,792 per line); `$41` sets offset 0. **Speed:** a mode 6 frame with offset on against off (ms, Node and Chrome); BASIC loop `FOR i=0 TO 511: *camera i,0: NEXT i` in frames (the `*` statement cost).
**Gate G2:** report.

**F3: sprites (chip + words).** Chip: records with shadow and live copies, the go bit, `$60-$64`, per-line compose (16 a line, priority, mirror, flip, see-through, none in the band), touches, `$83`, `$84`, command 11. Bank F0: `*sprite` (both forms and f), `*shape`, `*touch a[,b]`. Video ROM report path: sprites off.
**Typed test first (touches lag up to two frames, so `PAUSE 3` before each `*touch`):** `*mode 2`; `PAPER 0: CLS`; `INK 6: *box 20,20,16,16` (a yellow square); `*shape 0,20,20`; `PAPER 0: CLS`; `*sprite 0,100,80,0` (a yellow 16 x 16 square at screen point 100,80: pixels checked as screen x,y and colour at its four corners and
a pixel just outside, **on the frame**); `*sprite 1,108,88,0` (two overlap); `PAUSE 3: *touch 60000` then `PRINT PEEK 60000;PEEK 60001` (**prints `1 1`**); `*sprite 1,200,150,0`, `PAUSE 3: *touch 60000`, `PRINT PEEK 60000;PEEK 60001` (`0 0` after the clear);
`INK 4: *box 100,80,16,16` (green under sprite 0), `PAUSE 3: *touch 60000,0`, `PRINT PEEK 60000` (**2: touched the background**); with `*touch 60000,4` and `PAUSE 3: *touch 60000` it becomes 0 (green is now the background colour); `*sprite 0` hides it
(pixels gone). **Negative places:** `*sprite 2,-8,50,0` shows its right half (screen x 0-7); `*sprite 2,50,-8,0` shows its top half. **A sprite at the band:** `*sprite 3,100,-4,0` (bottom 4 lines in the band): not drawn there, no touch there. **Eighteen sprites on one line: the 17th and 18th are not drawn and do not touch.** Mirrored and flipped forms.
**Shapes to files:** draw the shape picture, `*save "c:ships" screen`, `NEW`, `*load "c:ships" screen`, `*shape 5,20,20`, `*sprite 2,50,50,5` shows the same square.
In mode 4 and mode 6 (pixel size); in mode 1 (16 colours, sprite colours 0-255). Offset moves the picture, not the sprite. **Report test:** sprites on, BREAK: sprites off, `CONTINUE`, the next `*sprite` shows them again.
**Chip tests** `tests/scld2-sprites.mjs`: record writes go live at the latch only with go set, and the copy clears it; the byte pointer rules; touches with painting on and off (`videoOn false`, the same answers); the 16 limit; off-screen; priority by number; `$84`
with a hidden sprite, from the shadow records; **a sprite in the second output line of modes 5-6 (its own picture row)**; **`*sprite` with negative x and y**; reset and `$41` clear records and keep shapes; the interrupt rule (an IM 2 handler moving sprite 0 while the main program draws); `$62/$63/$64` latch with the records. **Speed** `tests/motion-speed.mjs`: a mode 2 and a mode 6 frame with 0, 16 and 64
sprites (ms real, Node and Chrome) and the touch pass; BASIC: 8 `*sprite` calls in frames; `*touch` in frames.
**Gate G3 (mid-step): Opus review of the chip and the interface before F4** (ask the owner first; section 9).

**F4: the demo and the finish of BASIC.** Complete what is left of the words (`*copy` form checks, all error cases, all modes), the demo, the lab Video tab line, the Pi rows in `app/speed.html` (ready, **not run on a Pi 400**), docs.
**Demo "Motion" (`demos/commands-motion.tap`, built by `demos/basic-tape.mjs`, in `app/lab.js` list beside "Files on c:"):** a flicker-free game screen from BASIC, and the use of two pictures that needs them. Mode 2.
- **Picture:** the sky is the background colour (paper; `*touch 60000,sky` once). The ground is a block wall along the bottom of the drawing area. Both are drawn once on picture 0 and copied to picture 1 (`*draw 1: *copy ...,0: *draw 0`). **Only the wall and the mines count as touches**: nothing else in the game area but the sky colour and a gauge panel the ship and mines never enter (kept in a corner they are bounded away from).
- **The score** is printed in the fixed lower band with `PRINT #1` (it does not scroll with the ground).
- **The gauge/radar panel needs the two pictures:** each frame, on the hidden picture, `*draw d`, clear the panel (`*box`), `DRAW` the needle for the score or the nearest mine, `PRINT` the score, then `*show d` and `d = 1 - d`. No background store is needed.
- **Loop:** the player's ship (sprite 0) moves with Q A O P; three mines (sprites 1-3) bounce; the ground scrolls by `*camera` (x, steady). `*touch 60000` after each flip: a touch with a mine adds to the score and the border changes; a touch with the wall ends it with a message. SPACE leaves.
- **Looked at** (frames saved to `out/`): a 100-frame run with no frame showing a half-drawn panel (pixel check on every flip: the needle and the cleared panel agree with the score; this check now proves something, because the panel is redrawn every frame); the score line never moves; BREAK in the loop leaves a visible report. It must run in mode 2 on a Pi: **16 sprites and one scroll are within the 5.5 ms estimate** (I).
**Typed test of the demo** in `tests/motion.mjs`: load the demo tape with the owner's keys (`LOAD ""` ENTER), press the game keys, check the frames, check touches (mine, wall, sky does not count).
**Docs at the end:** `MACHINE_PLAN.md` 4.4 "E" built note; `SCLD2_REGISTERS.md` "Built differently, step F" (latch at line 39, go bit, band, report rule); `COMMANDS.md` "Motion"; `PI_HARDWARE.md` (not tried on a Pi 400); `ACCURACY.md` (all invented, none documented or emulator consensus); `SCLD2_PLAN.md` step table E "built";
`STATUS.md` top; `manual/index.html` (typed examples); the FPGA note of section 3 as `SCLD2_REGISTERS.md` text. **Speed table at the end** (section 6 rows), with the `app/speed.html` rows added **ready to run, not run on a Pi 400**.
**Gate G4 (end of F): Opus review of the whole step** (ask the owner first); then the owner decides what next; the Pi 400 check waits for "feature complete".

## 7. Decisions for the owner (recommendation first)
1. **What a report does (BREAK, error, INPUT):** drawn := shown and sprites off, in modes 1-6; one video ROM patch. (Alternative: no patch, a stated limit "type `*draw 0: *show 0` after BREAK".)
2. **A fixed lower band:** the offset does not move the 2 lines below BASIC's area (176/368) and no sprites draw there; the y offset wraps at 176/368. (Alternative: everything moves, a stated limit; the demo's score then needs its own area.)
3. **Sprite group update:** a "go" bit in `$64` (a new bit; `*sprite` sets it); a record goes live at the latch only with go set. (Alternative: each record goes live at the next latch.)
4. **Latch at line 39, not at frame start.** It changes what "next frame" means: interrupt code's writes show in the same frame. (Alternative: frame start, one frame late for interrupt code.)
5. **The word set:** `*draw`, `*show`, `*offset` (or `*scroll x,y`), `*sprite` (both forms + f), `*shape`, `*touch a[,b]` (b = background colour). Shapes to files: save the picture, `*shape` again. (Alternative: also `*shapeto`, `*shapefrom`, `*overlap`, `*spritecolour`, shorter names.)
6. **Stock memory with two pictures: stays one, holds the latest drawing; no swap on `*draw`.** Stated limit for `PEEK`, `POINT`, `COPY` and `SAVE SCREEN$` in modes 1-2 after a partial redraw; `*copy ...,p` does not write stock memory. (Alternative: swap, 5 frames a flip at 1x. Not recommended.)
7. **`*mode` clears both pictures, shows 0, draws 0, hides every sprite** (shapes are kept). Changes `$41`'s behaviour in the register list. (Alternative: leave picture 1 alone: bytes of the wrong layout.)
8. **`*show p` waits for the flip and returns after it; at once if p is already shown.** (Alternative: always returns at once; the program must `PAUSE 1`.)
9. **`*sprite n,x,y,p` counts like `PLOT`: the sprite's bottom-left pixel is at the screen point x,y.** (Alternative: the chip's top-left corner.)
10. **`*offset x,y` counts like `PLOT`: the bottom-left of the drawing area shows picture point x,y.** (Alternative: the chip's top-left pixel, y down.)
11. **Touch answers through `*touch a[,b]` (64 bytes in memory).** No new BASIC function (that would patch stock's syntax table, which we never change). The program must keep 64 bytes safe with `CLEAR`.
12. **Sprite size stays 16 x 16 pixels in every mode** (small in modes 5-6). A doubling flag in the record's spare bits can come later; room is kept.
13. **Left out stay left out** (tile maps, copper, line interrupts, layers). The question stands unanswered since the plan was agreed; the plan keeps the registers free.
14. **New chip command 11 (grab a 16 x 16 shape from the drawn picture)** is not in the agreed register list; a small addition. Recommended: yes (otherwise a program reads 256 pixels with 256 questions).
## 7a. DECIDED (owner, 2026-12-04)
"E6 - your recommendations - for words and behavior look at the Leap-Arcade syntax and words in F and then lets review those"; after the comparison with
Leap Arcade (`~/Projects/Leap-IDE/docs/ARCADE_LANGUAGE.md`, `ARCADE_LANGUAGE_BATCH2.md`): "1-4 yes, 6 camera, rest your recommendations".
- **From Leap Arcade (added to the word set of decision 5):** `*flip` (show the drawn picture, draw the other, wait: Arcade's end of tick); `*hide n` (Arcade's
  `HIDE`, replaces the one-number `*sprite n`); `*sprite n,x,y` with the shape optional (Arcade's `SHOW` without `FRAME` keeps the frame); `*hit a,n,m` (Arcade's
  `HIT`, 1 or 0 at a). The view word is **`*camera x,y`** (Arcade's `CAMERA`; ours moves both ways and wraps).
- **Kept as recommended, after the comparison:** x,y counted like `PLOT` (decisions 9, 10; Arcade counts from the top); sprites in screen coordinates (Arcade's are
  world coordinates; a program subtracts the camera itself); 16 x 16 sprites (Arcade's 16 x 24 player is two sprites here); mirror f 0-3 (Arcade's `FLIP` is f = 1).
  Arcade's score sits at the top; ours goes in the fixed lower band (decision 2).
- **Decisions 1-14: the recommendations** ("rest your recommendations"), with 5 changed as above.
- **Word set as decided:** `*draw p`, `*show p`, `*flip`, `*camera x,y`, `*sprite n,x,y[,p[,f]]`, `*hide n`, `*shape p,x,y`, `*touch a[,b]`, `*hit a,n,m`, `*copy ...,p`.
  About 1,450 bytes of F0's 3,139 above the gate (I; 1,250 + `*flip` 60 + `*hit` 130 + `*hide` 30 - the one-number form).

**Not the owner's (engineering, decided here):** the motion words go in bank F0 above the gate (no bank F4); the touch pass runs at each frame end, so a byte drawn on the shown picture mid-frame counts one frame later (2.1); the signed reader; `$65` and the hook in F1.
**Pi 400 check:** unchanged: waits until the machine is feature complete (owner, 2026-12-03).

## 8. Open questions
Closed by the review (kept so the numbers do not shift):
- **4 (negative numbers):** `take16` refuses them; a signed reader is built (section 4). **Closed.**
- **5 (frame-start flip against the interrupt):** the order is `nextFrame`, `tick`, `cpu.irq()` (V); the latch is at line 39 (decision 4). **Closed.**
- **6 (a sprite touching in the lower two lines):** the fixed band draws no sprites there (decision 2; with the alternative, stated). **Closed.**
Open:
1. Left-out parts (tile maps, copper, line interrupt, layers): still unanswered; the plan keeps registers `$70-$7F` free.
2. **A text window with two pictures:** must the program print into both? Is a "window follows the shown picture" bit wanted? (Not built; I judge it unnecessary.)
3. **Doubled sprites for modes 5 and 6:** wanted, as a record flag, later?
7. **The 16 sprites a line limit with a see-through line:** do transparent sprites count? (Plan: yes, they take a slot; the count is by position, not by pixels, I.)
8. **Mode 0 stock view shown beside sprites:** sprites exist only in modes 1-6. (Stated.)
9. **16-colour modes: touch background compares the picture colour 0-15 with `$63`'s low 4 bits** (I).
10. **Real hardware:** whether the display can read two shape lines and a picture line in one 2068 line on a 16-bit 10 ns chip (not designed); which line buffer (section 3).

## 9. Risks and what the Opus review should check
- **No-motion path:** `rom-compare-video`, `programs`, `bench` unchanged; the base add and the two-set records must cost nothing at picture 0 with no sprites (bench within 10%).
- **The report patch:** the one video ROM patch site (modes 1-6 only, mode 0 stock), in the build's patch list; BREAK, error and `INPUT` with drawn not equal to shown, offset and sprites on; `CONTINUE` after sprites off.
- **The fixed band:** the offset and the sprite compose and the touch pass all stop at line A (176/368); y wraps at A; the editor and `PRINT #1` sit unmoved.
- **`$47` flush and held cells:** a held write (bank in) when `$47` changes; a `*draw` called from a line run while the bank is closed; a `$47` write by machine code during a command. Marked cells drawn into the right picture.
- **Two record sets:** `setRecord`, `clearRecords`, `$5B/$5C`, `copyBox`'s record copy (from picture q's set), `flashCells`, picture saved on tape through `$5B/$5C` (V, `STEP_D_RUNBOOK.md` D4) for picture 1.
- **Parameter 14 after `*copy`:** put back to 0 on every way out, in F0's `COPY16`; the next scroll is right.
- **Stock memory in modes 1-2:** items 1.3 (1, 2, 8): the limits (including `COPY`, `SAVE SCREEN$`) are said in the manual, not hidden.
- **`*mode` leaves nothing dirty:** picture 1 cleared in the right colours and the right layout; the permanent colours kept. `*load` after a mode change puts `$47` back.
- **The hook and the latch:** one hook (`tick`, `hwregs.js:65`); it works with watch off; `reset` and `NEW` (V `scld2.js:~777`); the line-39 latch and the interrupt order (`machine.js:59-66`); a frame skipped by the browser does not lose a flip; `$46`, offset, sprites at the same tick.
- **The go bit and the shadow:** a frame start between two `*sprite` statements; machine code that sets go after a group; `$84` uses the shadow.
- **Touch independent of painting:** `videoOn false`; hidden-tab timing; a test that runs the same game twice, painted and not, and compares the answers. Touches lag up to two frames: said in the manual.
- **Interrupt rule:** an IM 2 handler writing `$46`, `$68-$6B`, sprite records while main code does commands; `$47` never touched from interrupts.
- **Offset and 16-colour odd offsets**, FLASH with offset, `PLOT` coordinates (picture, not screen), the covered map with offset (picture, V 1.4).
- **Sprite order and clip:** 16 a line, lowest first (the 17th and 18th not drawn); off-screen; signed positions through the signed reader; mirrored and flipped; 16-colour modes; sprites in the second output line of modes 5-6.
- **The words:** two-pass reading; every error; mode 0 gives J and mode 1-6 passes (not `needmode`'s 1-2); `*touch` address rule like POKE's; `*sprite` conversion in modes 1-4 against 5-6; the PLOT-style y flip; `*camera` y wrap at A (176/368), not H.
- **Bank room:** each part's free-bytes line (F0 above the gate; E6 may take room); the build's check that no routine above the gate reaches a hook; `commands-more.mjs` unchanged (15 banks).
- **Honesty:** the Pi numbers are guesses (I); nothing here ran on a Pi 400; the busy times are invented; the FPGA text says "not designed".
- **Demo:** the "no flicker" claim is checked by pixels on every flip, not by looking only; the panel redraw is what needs two pictures.

## 10. Before building (for the builder, after the owner's answers)
- Read: `STEP_D_RUNBOOK.md` "Rules" and "Gate report", `SCLD2_REGISTERS.md` (all), `core/scld2.js` (all: the places in 1.1-1.5), `core/scld.js` (`paintSpan`, `follower`), `core/machine.js` (`:59-66`), `core/hwregs.js` (`:65`), `core/raster.js`, `core/clock.js`,
  `rom-ext/commands/gate.inc`, `lib.inc`, `window.inc`, `bank-f0.asm` `take16` and `COPY16`, `bank-f1.asm` `modeto` and the picture code, `bank-f2.asm` `boxcmd`, `copycmd`, `cls`, `tests/commands-lib.mjs`, `demos/basic-tape.mjs`, `app/lab.js`, `app/speed.html`.
- Rule: new code that replaces old code removes the old copy in the same step.
- Stop and report (runbook rule 6), **on top of the owner's three stops (an owner decision, a test failing twice, `programs`/`rom-compare` no longer matching stock)**, when: FPGA feasibility is unclear, a stock ROM fact is not in the Technical Manual or the disassembly, `bench` slows over 10%, or this plan disagrees with the code.
- **Marks to keep:** each STATUS line says what was **V** (a test ran) and what is **I**; "not tried on a Pi 400" in every entry.
- Gate report as the runbook: what was built, test results, speed numbers and how measured, differences, commit hashes (not pushed).
