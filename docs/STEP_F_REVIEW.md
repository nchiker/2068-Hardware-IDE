# Opus review of the step F (motion) draft plan, before building (2026-12-04, read-only)

Applied to STEP_F_PLAN.md on 2026-12-04

V = checked in source or docs (file:line). I = inferred. Nothing was built or run. No other file was changed. The builder's
uncommitted step E work (`bank-f3.asm`, `lib.inc`, `commands.bin`, `open-files.mjs`) was not touched. Plan lines are `STEP_F_PLAN.md:n`.

**Verdict:** the plan can be built after fixes.
- Most V marks check out: `scld2.js` line numbers, the register list, the Pi figures, the memory map arithmetic, the bandwidth sums.
- One big problem is not settled: what the owner sees after BREAK, an error or a typed `*draw`, when drawn is not shown, an offset
  is set and sprites are on.
- The demo cannot work as written, and the score would scroll away with the ground.
- Three facts are wrong: negative numbers (take16 refuses them), the line length (1,792 ticks, not 896), and atomic sprite updates.
- A new bank F4 is not needed: the space above the gate holds the motion words.

---

## 1. HIGH: BREAK, errors and typing with two pictures, an offset and sprites are not settled (V/I)
- **What the plan says:** `*draw` changes where BASIC draws (`STEP_F_PLAN.md:248`). The lower screen moves with the offset, as a
  "stated limit" (`:116-117`). Sprites over the lower lines are open question 6 (`:355`). BREAK is "none of these runs long" (`:274`).
- **What happens:** the editor, the reports and `INPUT` all draw in the **drawn** picture. In modes 1-2 they write stock memory and the
  watch draws it into the drawn picture (`scld2.js:338-340` mark, `:240-244` flush). In modes 3-6 the ROM sends commands, which draw
  there too (`SCLD2_REGISTERS.md:194`).
  - BREAK in the demo between `*draw d` and `*show d` leaves drawn ≠ shown. "L BREAK into program" and everything typed after it go
    into the hidden picture. The machine looks hung.
  - The plan's own F1 typed test (`:300`) has the owner type `PAPER 2: INK 7: CLS` and `PRINT "ONE"` **blind**, after `*draw 1`.
  - With a y offset the editor's two lines sit mid-screen. With an x offset they wrap. Sprites stay on over the listing.
- **Why it matters:** the owner's rule is "big problems settled in the plan". This is the first thing the owner meets.
- **Fix (owner decision; recommendation first):**
  1. **At every report, drawn := shown** (one patch site in the video ROM's report path; modes 1-6 only, so mode 0 stays stock).
     `*show 1` typed alone then also draws on 1, so the editor is seen. `*draw 1` typed alone does nothing visible; the manual says to
     use it in a program, or with `:` on one line.
  2. **At every report, sprites off** (`$64` bit 0 := 0). The next `*sprite` turns them on again, so `CONTINUE` works.
  3. **The lower screen is not moved by the offset**: see finding 2.
  - Section 5's "Patch sites in the video ROM: none" (`:289`) becomes one. Name it in the build's patch list.
  - Tests: BREAK in the demo, then the report is visible on the frame; an error with drawn ≠ shown; `INPUT` with drawn ≠ shown (stated limit).

## 2. HIGH: the demo cannot work as written (V/I)
- **Two pictures cannot be a clean background and a double buffer at once.** The demo keeps picture 1 as the clean background and
  flips d between 0 and 1, refreshing d "from picture 1" (`:325-327`). When d = 1 it copies picture 1 onto itself and prints the
  score into the "clean" background.
- **Nothing in it needs two pictures.** Sprites are an overlay and never damage the picture. The ground scrolls by offset. `PRINT AT`
  overwrites whole cells. So the "no half-drawn score" pixel check (`:327`) proves nothing.
- **The score scrolls away.** The offset moves everything (`SCLD2_REGISTERS.md:380`), so a score printed with `PRINT AT` slides with
  the ground.
- **"Touched the background" means any pixel not equal to `$63`** (`SCLD2_REGISTERS.md:367-368`). Sky, hills and the score all count,
  not only the wall. The game would end on the hills.
- **Fix:**
  - Draw something that does need two pictures. For example, a gauge or radar redrawn each frame on the hidden picture: `*draw d`,
    `*box` to clear the panel, `DRAW` the needle, `PRINT` the score, `*show d`, `d=1-d`. No background store is needed.
  - Owner decision: a **fixed lower band**. The chip does not apply the y or x offset to the lines below BASIC's area (176 or 368
    lines: the lower screen), and draws no sprites there. The y offset then wraps at A (176 or 368), not H.
    - FPGA cost: one line comparator. It is a narrow split, not the left-out line interrupt.
    - It also settles finding 1's editor problem, and gives a game a fixed score line (`PRINT #1`).
    - Otherwise state it as a limit, and the demo scrolls only the area without the score.
  - Make the sky the background colour (`*spritecolour 0,sky`). The wall is the only other colour in the game area.

## 3. MEDIUM: negative numbers are refused by take16 today (V)
- **The plan:** "check that -5 comes out as 65531" (`:243`, open question 4 `:353`), with a fallback of "an offset of 32768".
- **The code:** `take16` jumps to `outofrange` on NZ (`bank-f0.asm:122-125`). FP2BC sets NZ for a negative number and returns its
  size in BC (`names-stock.inc:11`). So `*sprite 0,-5,50,0` gives B today.
- **Fix:** a signed reader beside take16 (about 15 bytes): FP2BC, carry → B, NZ → negate BC, then check -32768..32767. Use it in
  `*sprite` and `*offset`. Drop the 32768 fallback. Close open question 4.

## 4. MEDIUM: `$66/$67` divides by the wrong line length (V)
- `:195` says line = (tick - frame start) / 896 ticks, citing `clock.js:7-12`.
- A line is 224 T x 8 ticks = **1,792 ticks** (`clock.js:7-8`; `raster.js:11`). The "896" in `ACCURACY.md:15` counts 14.112 MHz
  crystal ticks, not the simulator's 28.224 MHz ticks.
- The FPGA note's "about 1,800 clocks" (`:234`) is right. **Fix:** 1,792 (`TICKS_PER_LINE`).

## 5. MEDIUM: `*show` needs `$65`, but `$65` is built a part later (V)
- `*show` waits on `$65` (`:136-139`) and is built in F1 (`:298`). `$65` and the frame hook are built in F2 (`:138`, `:194`, `:308`).
- **Fix:** build `$65` and the frame hook in F1.

## 6. MEDIUM: the frame hook already exists; the latch point needs a decision (V/I)
- **The hook is there:** `machine.js:61` calls every bus device's `onFrame` at each frame end. The hardware ports pass it on as
  `part.tick(now)` to every part (`hwregs.js:65`), and the SCLD 2 is a part (`config.js:118-120`). So the chip gets `tick(now)`. Do
  not add a call in `scld.nextFrame` (`:133-135`). The plan's own remove-replaced-code rule argues against two hooks.
- **The order is fixed by code:** `screen.nextFrame`, then the parts' `tick`, then `cpu.irq()` (`machine.js:59-66`). So a latch at
  frame start comes **before** the interrupt. Every write by interrupt code (`$46`, offset, sprites) shows **one frame late**.
  Open question 5 (`:354`) is answered by this.
- **Fix:** choose and state it.
  - **Recommended:** latch at the start of the line before the first picture line (line 39; `raster.js:12`). Handler writes then show
    in the same frame, and nothing is drawn between frame start and the latch, so there is no tearing. `*show`'s wait on `$65` is
    still right: the hidden picture is not being shown between frame start and line 39.
  - FPGA: a compare on the line counter it already has.
  - Or keep frame start, and state the one-frame delay for interrupt code.

## 7. MEDIUM: the shadow copy does not make a sprite update "all together or none" (I)
- `:129-130` claims it. A frame start can fall between two `*sprite` statements, or half way through a machine-code update. The copy
  then takes a half-updated set.
- **Fix (owner decision, a change to `$64`):** the shadow goes live at the latch only after the program sets a "go" bit (`$64` bit 1),
  which the copy clears. `*sprite` sets it each time. Or drop the claim: each record goes live at the next latch.
- **Also:** `$84` "uses the live records" (`:216`). After `*sprite ...: *overlap ...` it answers for the old places. Use the shadow
  (what the program last wrote).
- **Also:** touches lag up to two frames after a `*sprite` (latch, then the frame, then the pass). Say so in the manual and in the F3
  typed test (`:315`).

## 8. MEDIUM: the FPGA note's sprite design misses two things (I)
- **Touch between sprites needs the sprite number per pixel.** The plan's line buffer holds a "drawn" bit (`:225`, `:238`). To set the
  bit of the sprite underneath too, the buffer must keep which sprite drew each pixel: 6 bits a pixel. That is 512 x 6 bits more,
  still small.
- **Modes 5-6 fetch per output line, not per 2068 line.** Each of the two output lines is its own picture line, so its own sprite row
  (`scld2.js:370-375`). The scan and fetch must finish in one output line (about 896 clocks at 28.224 MHz), not 1,800. The "fetched
  twice or held" (`:235`) is the other way round: rows are held in modes 1-4, fetched per output line in modes 5-6. The 8.1 MB/s
  already counts 524 output lines (`FEASIBILITY_REVIEW.md:19-21`), so the bandwidth table stands.
- **"One address bit" is wrong** (`:45`, `:223`). Picture 1 starts at 196,608 = `$30000`, not a power of two. It is a small add on
  the bank number (+24). Still trivial.
- **Say which line buffer:** a whole-line buffer (512 pixels, double-buffered) or 16 sprite rows with a per-pixel x compare.
- Feasibility holds either way. The note correctly says "not designed".

## 9. MEDIUM: `*copy ...,p` leaves parameter 14 set for the ROM's scroll (V/I)
- In modes 3-6 `*copy` runs in bank F0 on the **ROM's** register set (`bank-f0.asm:104-110`). Copy-from is parameter 14 bit 7
  (`SCLD2_REGISTERS.md:248`).
- The video ROM's scroll also uses command 5 in that set. If `*copy ...,1` leaves bit 7 set, the next scroll copies from the other
  picture. `DRAW` sets bit 0 of the same byte (`SCLD2_REGISTERS.md:413`).
- **Fix:** `*copy` puts parameter 14 back to 0 on every way out. Add a test: `*copy ...,1`, then a scroll.
- **Also:** the seventh number is needed in F0's `COPY16` too, not only in F2 (`:285` counts F2 only). With copy-from, the records come
  from picture q's set (`:208` says only the pixel base). In modes 1-2, say whether `*copy ...,p` writes stock memory (it cannot know
  picture p's pixels: it should not).

## 10. MEDIUM: bank F4 is not needed (V)
- The space above the gate is free in every bank: **3,139 bytes** each, `$3046-$3C88` (`commands-build.mjs:79-83, 159`; `STATUS.md:12`).
  It was proven by E0. The plan mentions it (`:164`) and then sizes the work against the space below the gate only (`:167`).
- About 1,800 bytes fit above the gate in F0 (1,756 below + 3,139 above) or F2 (1,348 + 3,139).
- **Recommended: F0, above the gate.** The dispatcher searches bank 0 first (`gate.inc:40-60`; `COMMANDS.md:113`). `*sprite`,
  called many times a frame, is then found first. A fifth bank would make every motion word pay four misses (`:170-171`).
- E6 (RAM disk) has still to be built. Check every bank's free-bytes line at F1's start.
- `commands-more.mjs` already checks 15 banks (`tests/commands-more.mjs:203`), not 14 (`:175` is stale). With no F4, nothing changes there.
- This is engineering, not the owner's: remove decision 7.

## 11. MEDIUM: F2 typed test expectations are wrong (V/I)
- `*offset 8,0`: picture x 0-7 shows at **screen** x 248-255, not "picture pixels 248-255" (`:309`).
- `*offset 0,8`: screen lines 0-7 show picture lines 184-191 (the lower screen, paper 0). They are not "a red bar at the top". The red
  column only moves down 8 lines. With a fixed lower band (finding 2), the wrap is at 176 and the top shows lines 168-175 of the column.
- **Fix:** write each expected pixel as screen x,y and colour.

## 12. LOW: the offset commit rule differs from the register list (V)
- The register list commits each value (x or y) when its own high byte is written (`SCLD2_REGISTERS.md:379-380`).
- The plan commits x only when `$6B` is written (`:145`), and its test says the same (`:310`).
- **Fix:** keep the agreed rule. State that a frame start between the x and y pairs moves only x for one frame.
- Also say which other sprite registers latch: `$62`, `$63`, `$64`.

## 13. LOW: the BASIC words (V/I)
- **No stock keyword fits** (decision 17). `DRAW` means a line; a door that read `DRAW 1` as "draw on picture 1" would confuse. No
  2068 keyword means show, offset, sprite or shape. Star words are right; say so in the plan.
- **Ten new words is many** for an owner who wants few. The agreed four were `*draw`, `*show`, `*sprite`, `*shape`
  (`SCLD2_PLAN.md:57-61`; the plan cites `:70-72`). Recommend to the owner:
  - drop `*shapeto`/`*shapefrom` (420 bytes): save the picture the shapes were drawn on (`*save "c:ships" screen`), then `*shape` again;
  - drop `*overlap`: `*touch` serves games, and `$84` stays for machine code;
  - fold `*spritecolour t,b` into an optional number, for example `*touch a,b` (b the background colour). The see-through colour
    stays 0 unless machine code sets `$62`.
  - Or keep them, with shorter names.
- **`*offset`:** consider `*scroll x,y` (no `#`). The word exists for windows as `*scroll #n,rows` (`bank-f2.asm:53`). Owner's choice.
- **`*show p` of the picture already shown:** return at once (no frame wait). Say so.
- **Sprite place:** "bottom-left at PLOT point x,y" (`:251`) is a **screen** point; with an offset or a moved stock view it is not
  the picture point. Say so.
- **`*touch` address range** 24000-65472 (`:258`) protects nothing in particular. Use POKE's rule (the 64 bytes must fit below 65536)
  or "above the system variables". Same for `*shapeto`.
- **Mode check:** `needmode` allows modes 1-2 only (`bank-f2.asm:253-261`). The motion words need "mode 1-6", else J.
- The two-pass rule and the optional last number (`cls`, `bank-f2.asm:263-277`) are right.

## 14. LOW: other facts and wording (V)
- `SCLD2_PLAN.md:122-124` is cited for "BASIC needs functions"; it is at `:131-132`. HDMI is at `:179`, not `:183`.
- Processor use of video memory "one access a cycle" (`:63`) overstates it: the window gives at most about one access per 3-4 T
  (`LDIR` is 2 accesses in 21 T). The table is a safe upper bound. Say so.
- "Sprites 0-17 on one line: the 17th is not drawn" (`:317`): 18 sprites; the 17th and 18th are not drawn.
- `*load` that changes the mode makes drawn = 0 (`:105-106`). Put `$47` back after the mode change, so loading lands where asked.
- `COPY` (printer) and `SAVE SCREEN$` in modes 1-2 read stock memory too: the same mix as `POINT`. Add them to the stated limit.
- "A sprite overlay in the page canvas" (`:288`): sprites are composed into the frame. Say what the overlay is for, or drop it.

## 15. LOW: parts, tests and flow (V/I)
- Two Opus reviews (G3 mid, G4 end) and one builder straight through match `CLAUDE.md:8-13`. The stop list in section 10 (`:382-383`)
  adds stops (bench over 10%, plan disagrees with the code). Keep them, but say they are on top of the owner's three.
- **Add tests:**
  - BREAK and an error with drawn ≠ shown, offset and sprites on (finding 1);
  - an IM 2 handler flipping `$46`: which frame shows it (finding 6);
  - `*sprite` with negative x and y (finding 3);
  - `*copy ...,1` then a scroll, in modes 3-6 (finding 9);
  - a sprite in the second output line of modes 5-6;
  - `*show` of the shown picture;
  - the Pi rows in `app/speed.html`, ready and **not run on a Pi 400**.
- The F1 typed test has the owner type blind after `*draw 1` (`:300`). With finding 1 it becomes one line:
  `*draw 1: PAPER 2: INK 7: CLS: PRINT "ONE": *draw 0`.
- Pi 400: the scaling (2.1-2.8x the laptop) checks out (`MACHINE_PLAN.md:334-335`; `measurements/pi400-speed-2026-12-02.txt:11-12`).
  The sprite and touch costs are guesses from the spike. "Not tried on a Pi 400" is kept throughout.

---

## Corrections to the owner's decision list
- **1 (stock memory one screen):** sound. Add `COPY` and `SAVE SCREEN$` to the limit, and say `*copy ...,p` does not write stock memory.
- **2 (`*show` waits):** sound. Add "returns at once if p is already shown".
- **3 (`*mode` clears both):** sound. Note it also changes `$41` in the agreed list (shown, drawn, sprites).
- **4, 5 (PLOT-style places):** sound. Say the sprite point is a screen point. If the fixed band is taken, the offset's y wraps at 176/368.
- **6 (touch into memory):** sound (no function without a syntax-table change). Fold the background colour in, and drop `*overlap` (finding 13).
- **7 (bank F4):** remove. Not the owner's, and not needed: above the gate in F0 (finding 10).
- **8 (shapes as code):** offer instead "no `*shapeto`/`*shapefrom`: save the picture and grab again" (two words fewer).
- **9, 10, 11:** sound.
- **12 (touch pass at frame end):** engineering, not the owner's. Tell the owner the stated difference.
- **Missing decisions:**
  - what a report does: drawn := shown and sprites off (recommended), or a stated limit (finding 1);
  - a fixed lower band not moved by the offset and free of sprites (recommended), or a stated limit (finding 2);
  - sprite group update: a "go" bit in `$64` (recommended), or each record live at the next latch (finding 7);
  - the latch point: line 39 (recommended), or frame start with a one-frame delay for interrupt code (finding 6). Engineering, but it changes
    what "next frame" means in the register list: tell the owner;
  - fewer words and their names (finding 13).
- **Not the owner's; fix in the plan:** the signed reader (3), 1,792 ticks (4), `$65` in F1 (5), the `tick` hook (6), parameter 14 put back
  (9), F0's `COPY16` seventh number (9), the FPGA note (8), the test expectations (11).
