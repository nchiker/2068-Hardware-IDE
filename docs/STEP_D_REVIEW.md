# Opus review of SCLD 2 step D, before building (2026-12-01, read-only, owner's request)

Kept as written by the reviewer; not re-checked by the main session. Decisions for the owner: top of STATUS.md.

V = checked in the source or docs (file:line given). I = inferred. Nothing was run: no tests, no simulator, no node. No project file was changed.

**Verdict:** D can be built on what exists, but not as the plan describes it. The plan's text says "patch about 50 places". Three things the plan leaves out are larger than that:
- **The chip is 256x192 throughout.** Video memory is 48K, there are 768 cells, and the display draws 192 lines of 256 pixels.
- **Modes 3-6 need their own text path.** The stock text code works out a stock screen address for every letter, scroll and clear. In modes 3-6 there is no stock memory to write, so every one of those routines has to become a message to the chip.
- **Coordinates above 255 touch 13 places in chunk 1, not 8.**

Split D into four parts. Build the chip first: it can be tested from machine code alone. Then text, then graphics, then windows and the `*save`/`*load` screen words.

---

## 1. HIGH: the chip, the lab display and the memory window are all 256x192 (V)
None of this is a bug. It is all the work that must come first.
- `core/scld2.js` has these fixed sizes:
  - `MODES` lists only modes 0-2 (73-77). `setMode` turns any other mode into 0 (515).
  - `VRAM_SIZE` is 6 banks, 48K (67), and `$44` reads 6 (569). `$48`/`$49` are not built.
  - There are 768 cells (`CELLS`, 66). The cell records and the `covered` map use it, and so do these index sums:
    - `viewByte`'s `*32` (145);
    - `pictureCell`'s `c < 32 && r < 24` (162);
    - `windowBox` 256/192/32/24 (331-333);
    - `cover()` (326);
    - `drawLetter`, `fillBox`, `copyBox` (342, 376, 401-406);
    - `cursorLetter` (424);
    - `takePixel`'s `px < 256 && py < 192` (247);
    - `getPixel`'s fixed line widths of 256 and 128 (127);
    - `paint`'s `x >> 1` (300) and its flash cell index (298).
- `core/mapper.js` 43 takes the first 6 banks of video memory once, at build time. It must follow `$48`: banks `$48`..`$48`+5 at `$E0-$E5`, and a remap when `$48` is written.
- `core/raster.js` 7: `FRAME_H = 240`. Modes 5/6 need two picture lines per 2068 line (`FEASIBILITY_REVIEW.md` 4), so the frame, the lab canvas and the screenshot tests must change. 512 across already fits: `SCREEN_W = 512`, one pixel per raster column.
- `copyBox` and `fillBox` work a pixel at a time, through closures and key arrays (384-410, 366-381). A mode 6 scroll moves about 188,000 pixels that way, once per new line. The feasibility review (finding 7) asked for block copies (`copyWithin`, `fill`) before D. On a Pi 400 a per-pixel scroll would probably take several frames (I).
- **Window 0 is the stock view** (`windowBox(0)`, 331). In modes 3-6 BASIC's text must fill 64 x 24 or 64 x 48 cells. So window 0 has to become the whole screen there, and the stock view a separate thing (as `SCLD2_REGISTERS.md` "Stock view" says: "not one of the eight windows").

**Build first (D1):** the mode table, 512K, `$48`/`$49`, records and the covered map sized to the mode (at most 3,072 cells), block copies, the two-line display, and window 0 = the whole screen in modes 3-6. Test it all from machine code. With D1 alone the plan's fallback already holds ("modes 3-6 stay machine-code and `*` only", `SCLD2_PLAN.md` 7).

## 2. HIGH: text in 64 columns needs a new text path, not 50 patches (V for the sites, I for the size)
- In modes 1 and 2 the bank runs stock's own text code, which writes stock memory, and the chip copies those writes (`$4B`). In modes 3-6 that cannot work:
  - `DFCC` and every address sum assume a 32 x 24 stock layout, so column 40 or row 30 has no address;
  - the writes would land in stock memory, which the stock view then shows.
- **Routines that must become chip messages:** the address sums (`CL_SET`/`STTVCU`/`LDTVCU` `$05FF-$0630`), the letter write (`PR_ALL`, with `OR $58` at `$0716`), `ATTBYT`, scrolls (`$0939-$0973`, `SCRLB`), clears (`CLS_B` `$09AF-$09C8`, `CLLHS` `$08B3-$08CB`) and the bottom-line clear (`$0820-$0828`).
- **Constants to change:**
  - The geometry constants in S0. A grep finds 86 lines there with screen-like numbers. After the false hits (space `$20`, the `$5B` token, `$48`) are taken out, about 45-55 are geometry (I). Examples:
    - `$0549` `LD A,$19`; `$054F`, `$056D`, `$06B6`, `$0814`, `$092F`, `$09C0`, `$0A45` `LD C/A,$21`;
    - `$05B2` `LD A,$1F`; `$05DF`, `$09F5` `AND $1F`;
    - `$07C8`, `$0866`, `$08FF`, `$09D6` `$18`; `$0844` `SUB $19`; `$0927` `SUB $18`; `$0939` `LD B,$17`;
    - `$08E5` `LD BC,$1721`; `$0911` `LD BC,$1821`; `$0828`, `$08C2`, `$0A68` 32 bytes; `$094E` `LD BC,$0020`.
  - The tell code itself: `tell_scroll` sends a width of 256 and works from 24 lines (`rom-video/tell.asm` 72-88).
- **Outside S0 the plan names `INPUT` `$2254`/`$225B` and `LIST` `$150F`. All three are right (V):**
  - `$2254` `LD C,$21`: the input column is set to the left edge.
  - `$225B` `LD A,$19`: `SCR_CT`.
  - `$150F` `LD DE,$02C0`: 704 = 22 lines x 32, `LIST`'s guess at how much fits on a screen.
- **It misses one: `$0E72`** `LD A,$19 / SUB (S_POSN line) / LD (SCR_CT),A` (V, `home.inc` 2746-2748). This runs every time a command runs. Left alone in mode 5, `SCR_CT` goes wrong, so "scroll?" comes at the wrong moment (or wraps to a huge count). It is 8 bytes (`$0E72-$0E79`), enough for a `CALL` and fill bytes.
- **No other place outside S0 depends on the 32 x 24 size (V, grep of `home.inc` and `ex.inc`):**
  - `ECHO` (`$0C83-$0CF5`) only compares positions. `$0DDB`/`$0E28` set `DF_SZ` to 2, which is right in every mode. `$158B` compares only.
  - Nothing outside S0 reads `DFCC` or `DFCCL`.
  - EXROM never touches the print position.
  - EXROM's table does reach S0 (`SCRL1`, `SET_AT`, `SENDTV`, `CLLHS`, `SCRMBL`, `DRAWLN`, `PLOTBC`). Machine code that calls those gets 32 x 24 behaviour: state it as a limit.
- **The print position variables:** 64 and 48 fit their bytes (V). Stock stores column = 33 − column and line = 25 − row. In modes 3-6 that becomes 65 − column, and 49 − row in modes 5/6. `SCR_CT`, `DF_SZ` and `ECHO_E` are only compared with these, so they follow (I). `DFCC`/`DFCCL` mean nothing in modes 3-6; machine code that reads them gets stale values (a limit).
- **Recommended: one screen bank per text size, picked by the hardware from the mode.** Three 8K images: 32 x 24, 64 x 24, 64 x 48. The build makes each from the same S0 source, with the size as a constant and the memory routines replaced by chip messages in the 64-column images.
  - The `ci_` stubs in chunk 0 have fixed `CALL` targets. So each image starts with the same jump table (`$2000` + 3n), costing one `JP` per call.
  - The same-address copies (font, messages, `PLOTBC` at `$263E`) go into every image.
  - Gains: no "which mode?" port reads inside the text code, and each image has its own 8K.
  - FPGA cost: 16K more of ROM image and 2 select bits (I).
  - The alternative is one bank that reads the mode at each place, about 4 port operations each time. It is slower and harder to read.
- **Room:** the current bank's code ends at `$27F0` and the copies start at `$3C89` (`out/rom-video/build/bank.sym`). That leaves about 5.3K free, plus 165 bytes between `$2599` and `$263E`. The plan's budget of 0.8K for "64 columns and colours" is low. I put the 64-column text path at 1-1.5K, 16-bit graphics at about 0.5K, and `POINT`/`SCREEN$`/`ATTR` at about 0.3K. That still fits (I).

## 3. HIGH: how a letter reaches the chip in modes 3-6, and what it costs (I, from the code)
- Command 10 with everything told, as planned. It costs less than it looks:
  - Pattern bytes 16-23 can go with one `OTIR` straight from the font address (`CHARS`, a UDG, or the bank's same-address font copy). No buffer is needed.
  - **Parameters 26/27 of the ROM's register set already hold the current ink and paper** (`COLOURS_AT`, `scld2.js` 64; the step C1 design). So a letter sends only: index 16, 8 pattern bytes, column, row, index 28, flags (OVER, INVERSE, BRIGHT, FLASH from `PFLAG`/`ATTR_T`), and command 10.
  - Estimate: about 12 `OUT`s plus the `OTIR`, roughly 450-500 T a letter. That replaces stock's 8 row writes and `ATTBYT` (about 400-500 T). **So `PRINT` in modes 3-6 should cost about the same as stock, within about 15%** (I; measure it). The chip's own time (64 pixels at the invented rate) is about 16 T.
- **Chip fix needed:** command 10 does not apply `BRIGHT` (`letter()` 359-364 passes the colours on raw; only `takeLetter` shades them, 221). Apply the agreed rule there: `BRIGHT` picks 8-15 for colours 0-7 only.
- **Bug to fix in D:** the 16-or-256-colour test reads "mode 2 or above = 256 colours":
  - `tv_col` (`tell.asm` 219-226: `dec a / jr nz,.any`);
  - the window driver's `colourok` (`bank-f2.asm` 1258-1261: `cp 2 / ret nc`).
  Modes 3 and 5 are 16-colour modes, so `INK 200` would be accepted there.
- **Also:** `$4B` (letter coming), `$4C` (pixel coming) and colour operation 6 (fill) act whenever the chip is "watching" (`scld2.js` 583-584, 464). In D the watch may be on in modes 3-6 for the stock view. So make those three act only in modes 1 and 2.

## 4. HIGH: coordinates above 255: 13 places in chunk 1 (V)
Every graphics path works on bytes:
- `GET_XY` (`$2660`) uses `FP2A` (0-255) and returns bytes in B and C, signs in D and E.
- `DRAWLN` (`$2813-$2852`) is an 8-bit stepping loop. It gives report B when x passes 255 (`$2841-$2852`).
- `CIRCLE` turns its centre into bytes (`INS_U1` at `$26CA`/`$26CF`).
- `DRAW`'s arc code puts the current position on the calculator stack from `XCOORD`/`YCOORD` in 6 places.
- `COORDS` is 2 bytes of stock RAM.

**Sites (3-byte `CALL` patches, so no address moves):**
| Site | Change |
|---|---|
| `$2624` `F_PNT`: `CALL GET_XY` | modes 3-6: 16-bit x, y; ask question `$80`; drop the return address; `JP STK_A` |
| `$2635` `PLOT`: `CALL GET_XY` | 16-bit x, y |
| `$26CA`, `$26CF` `CIRCLE`: `CALL INS_U1` | 16-bit centre |
| `$2764`, `$276F`, `$279D`, `$27AC`, `$27C0`, `$27CA`: `CALL STK_A` after `LD A,(XCOORD)` or `(YCOORD)` | stack low byte + 256 x the high bit |
| `$2810` `DRAW_L`: `CALL GET_XY` | modes 3-6: draw the whole line, then return B = C = 0, so stock `DRAWLN` returns at once (`$2813-$281E`: `OR C / RET Z`) |
| `$288E` `F_SCRN`, `$28D7` `F_ATTR`: `CALL GET_XY` | modes 3-6: ask question `$81`; drop the return address; answer |

- **Where the high bits live:** stock `XCOORD`/`YCOORD` keep the low bytes, as the plan says. x needs 1 more bit (0-511) and y needs 1 (0-367). Put them in one new chip register, which the ROM's register set keeps. Do not use parameters 0-3: scrolls and commands overwrite them (`tell_scroll`). A program that `POKE`s `COORDS` leaves the high bits stale (a limit).
- **Patches or doors:** these patches go through call-in stubs in chunk 0, which has 1,251 bytes free. That is simpler than more same-address doors. A door at `$2624`, `$288E` or `$28D7` would force the bank to hold a full copy of each stock routine at that exact address, for modes 1 and 2. The build's "differs from stock only at" list grows by these 13 sites.
- **Pixels in modes 3-6:**
  - `PLOT` cannot use "pixel coming": there is no stock write to watch. Use **command 8, one point**, defined with `OVER` and `INVERSE` from `PFLAG`, the temporary ink, and the record rule from `takePixel`. That is about 10 `OUT`s a pixel.
  - Long lines: use **command 7 with `DRAWLN`'s own pixel choice, widened to 16 bits.** `DRAWLN` starts its error term at half the long side (`$2824-$2826`), adds the short side, compares with the long side, does not plot the first point, and plots one point per step of the long side. That carries over to 17-bit adders exactly.
  - Test the chip's line against a JavaScript copy of stock `DRAWLN` for every 8-bit case (about 262,000 lines; quick in Node).
  - Then decision 3 of step C ("pictures as stock's") holds in every mode. And `SCLD2_REGISTERS.md` command 7 ("need not match stock") must be changed to match `MACHINE_PLAN` 2.7.
- **Ranges:** x 0-511. y 0-175 in modes 3/4 and 0-367 in 5/6, from the bottom. The bottom 16 lines stay for the lower screen, as stock. Report B outside those.
- Machine code that calls `PLOTBC`/`DRAWLN`/`SCRMBL` through EXROM's table stays 8-bit (a limit).

## 5. MEDIUM: `POINT`, `ATTR`, `SCREEN$`, stock memory and the stock view in modes 3-6 (V for the code, I for the cost)
- **The chip answers** (owner's step C decision 1). The cost is small:
  - `POINT`: question `$80`, about 10 port operations.
  - `ATTR`: question `$81`, read answers 8-10, build a stock byte: low 3 bits of ink and paper, `BRIGHT`, `FLASH`. Colours above 7 are lost, as with `ATTR_T` in C1.
  - `SCREEN$`: the 8 bytes from `$81` ("set = not paper"), matched against `CHARS` by stock's own compare loop (`$28A8-$28D3`). It differs from stock only when ink = paper, which decision 1 accepts.
  - Questions count from the top left, so the bank turns y around (picture line = 175 − y or 367 − y).
- **What other things see** (stock memory is no longer the picture):
  - `PEEK`/`POKE` of `$4000`, `LOAD SCREEN$` and machine code all see stock memory only.
  - **BASIC's text and `PLOT` are not in stock memory** in modes 3-6.
  - `COPY` (S0) prints stock memory, so it prints none of the program's text. The plan accepted this (4.5), but people will see a blank page. Say so in `COMMANDS.md`.
  - `SAVE SCREEN$` saves stock memory.
- **The stock view in modes 3-6 needs a decision (finding 9, decision 3).** The plan says it fills the screen, doubled (`SCLD2_PLAN.md` "Where the normal screen appears"). With the watch on, one `POKE` to `$4000` redraws a 16 x 8 or 16 x 16 block over BASIC's text.
  - `modeto` (`bank-f1.asm` 61-75) writes the mode, then turns the watch on (which redraws all the old stock memory, doubled), then calls `CLS`. If the 64-column `CLS` does not also clear stock memory, the old picture stays there. Then any later write to one cell brings that cell back.
  - Recommended: `CLS` in modes 3-6 also clears stock memory, with the hold on. That costs about what stock's `CLS` costs.

## 6. MEDIUM: 512K video memory and C3's `*save`/`*load` screen (V)
- **What D needs:** 512K, `$48` (0-58), `$49` (64), and the mapper following `$48`. Picture 0 stays at banks 0-23 in every mode (mode 6 fills exactly 24). `$46`/`$47` (two pictures) and sprite banks 48-55 belong to E.
- **C3 breaks in modes 3-6 as written (`bank-f1.asm`):**
  - The block count is `3 x mode` (386-391): mode 3 gives 9 (needs 6), mode 5 gives 15 (needs 12), mode 6 gives 18 (needs 24).
  - The window bank counts up from `$E0` (470, 487), so it runs past `$E5`. Step `$48` instead, and put it back afterwards, errors included.
  - `RECBYTES` is 2,304 (162). Mode 5/6 records are 9,216 bytes, so palette + records + header no longer fit the one 8K system bank. It needs two banks, or the records sent in a block of their own.
  - The header's 2-byte "length of all the data" (header bytes 11-12, described at 153) cannot hold mode 6's 196,608 bytes or more. Store the block count and size instead.
  - `needpicture` refuses modes 3-6 (`MODES equ 3`, 27).
- **Tape time at stock speed (I):** mode 3 about 4.5 minutes, modes 4/5 about 9, mode 6 about 17.5. Worth telling the owner. Packing the picture smaller stays a later choice.

## 7. MEDIUM: windows, the lower screen, `*mode` (V)
- **`bank-f2.asm` is all 32 x 24 and bytes:**
  - `needmode` refuses modes 3 and up (273-281);
  - `*window` checks `cp 33`/`cp 25` (319-330);
  - `*box`/`*copy` use `TAKEBYTE`, clip at 256 / `PLOTLINES` 176 (652-690), and copy to stock memory (`lineat`, `cellat`).
  In modes 3-6: 16-bit numbers (`FP2BC`), the mode's size, and no stock-memory copy.
- **Clearing to the permanent colours:** commands 1, 2 and 4 take their colour from the window's record (`scld2.js` 447, 418, 451). In modes 3-6 BASIC's `CLS`, scroll and lower-screen clears must use the permanent paper (or `BORDCR`'s for the lower lines), as stock does. Either the bank writes window 0's record before each clear, or (simpler) in the ROM's register set commands 1, 2 and 4 take parameters 29/30. Decide in D1.
- **The lower screen:** 2 lines at the bottom (rows 22-23, or 46-47). "scroll?" comes after 22 or 46 lines. The lower screen may grow to 24 or 48 lines (`$0844` `SUB $19` becomes the mode's row count + 1).
- **Windows over BASIC's text:** recommended: in every mode, BASIC's text and drawing are clipped around open windows, as the stock view is in modes 1/2 (B2 decision 1). The chip already has the `covered` map; size it to the mode.
- **`*mode`:** `MODES` becomes 7. Into modes 3-6: the watch and the stock view as decided (finding 5). Every `*mode` runs `CLS` in the new mode's code, which resets `S_POSN`, `DF_SZ` and `SCR_CT` (2.6). Not checked: that stock `CLS` going back to mode 0 resets the lower-screen position (`S_POSNL`, `ECHO_E`) after a 64-column value. Test 64-column → mode 0 → `INPUT`.
- **Placing the stock view** (`*stockscreen`, moved to D at B2) is still open: decision 3.

## 8. LOW: speed, Pi 400, FPGA (I unless marked)
- **Letters:** about stock speed (finding 3).
- **Scroll:** a whole mode 6 screen moves about 188,000 pixels. At the invented 14 million pixels a second that is 13.5 ms, under a frame (the rule "one command under a frame", `SCLD2_REGISTERS.md`). Stock's 32 x 24 scroll by `LDIR` is about 34 ms, so the chip scroll is faster even though the screen is 4 times larger. At 8x the processor waits on the chip instead.
- **Drawing:** command 7 per line is far faster than stock. Command 8 per pixel costs about stock's time per pixel.
- **Pi 400:** the risk is JavaScript work, not the Z80:
  - drawing 196,608 pixels a frame (0.64 ms on the laptop, `FEASIBILITY_REVIEW.md` 7);
  - per-pixel copies (finding 1).
  The plan says buy a Pi 400 before D. If one has not arrived, D1's speed test should include a mode 6 frame and a mode 6 scroll timed in the browser, ready to run on the Pi. Not tried on a Pi 400.
- **FPGA (not designed or measured):**
  - Mode 6 shows 192K at two output lines per 2068 line: about 28 MB/s while a line is drawn, plus the engine's copies (about 28 MB/s read + write) and the processor. A 16-bit 10 ns RAM chip outside the FPGA covers it (feasibility review 3). Block RAM is too small for 192K-384K.
  - In block RAM: records 6,144 x 3 bytes (two pictures); the covered map 3,072 bits; one line state machine (17-bit adders); a point command; one high-bits register; up to three 8K screen bank images (or in the outside RAM).
  - Video output: two lines per 2068 line (896 x 524, 60.11 Hz, proposed, `FEASIBILITY_REVIEW.md` 4). A 15 kHz TV cannot show 384 lines without interlace.

## 9. Split and order (recommended)
1. **D1, chip and memory:**
   - modes 3-6 in the chip; 512K, `$48`/`$49` and the mapper; records and covered map by mode; block copies; two-line display;
   - window 0 = whole screen in 3-6; commands 7 (`DRAWLN`-exact, with the exhaustive test) and 8; command 10 `BRIGHT`; colours for clears.
   - Tests from machine code. Demo: each mode's test picture. Speed: frame drawing and scroll, laptop and Pi.
   - `*mode 3-6` stays refused from BASIC until D2.
2. **D2, text:**
   - one screen bank per text size; the 64-column text path; the patches at `$0E72`, `$2254`, `$225B`, `$150F`; `tell_scroll` widths;
   - `CLS` also clears stock memory; `*mode 3-6`.
   - The owner's typed test first: `*mode 5`, `PRINT AT 40,60;"X"`, `LIST`, `INPUT`, a report, "scroll?". Then the editor, `LPRINT`, tape messages.
3. **D3, graphics:** the 13 chunk-1 sites; `POINT`/`ATTR`/`SCREEN$` from the chip; `*box`/`*copy` 16-bit; the `tv_col`/`colourok` fix (or do it in D2).
4. **D4, windows and pictures:** `*window` in 64 x 48, clipping, placing the stock view, `*save`/`*load` screen in modes 3-6.

## Decisions for the owner
1. **Split D into D1-D4 as above.** Recommended. Alternatives: D as one step (a long time with nothing to try), or text and graphics together.
2. **How the 64-column text code is chosen.** Recommended: one screen bank image per text size, picked by the hardware from the mode (3 x 8K, no mode checks in the text code). Alternative: one bank that reads the mode at each place (slower, more tangled).
3. **The stock view in modes 3-6.** Recommended: watch on, doubled to fill the screen (`SCLD2_PLAN.md`), `CLS` clears stock memory too, latest drawing wins; old loading screens and `POKE`s still show. Alternatives: watch off unless a program asks (cleaner, but `LOAD SCREEN$` shows nothing); or a normal-size view at a chosen place (`*stockscreen`), now or in D4.
4. **Lines in modes 3-6.** Recommended: chip command 7 using stock `DRAWLN`'s pixel choice widened to 16 bits, tested against stock for every 8-bit case. Alternative: the bank runs a 16-bit Z80 line and sends a point per pixel (about stock speed, no new chip logic).
5. **Where the coordinate high bits live.** Recommended: one new chip register (x bit 8, y bit 8), with stock `COORDS` keeping the low bytes. Alternative: a full 16-bit position in chip registers (4 bytes); it costs more `OUT`s and gives the same result.
6. **`COPY` in modes 3-6.** Recommended: keep the agreed plan (prints stock memory only) and say plainly that BASIC's text is not in it. Alternative: a later `*copy` to the printer from the picture.
7. **`*save`/`*load` screen in modes 3-6.** Recommended: in D4, with the record block in its own tape block and a block count in the header. Tell the owner the tape times (up to about 17.5 minutes for mode 6). Alternatives: modes 1-2 only until storage (4b); or pack the picture smaller.
8. **Pi 400.** Recommended: D1 may start now; buy the Pi and run D1's speed test on it before D2. Alternative: wait for the Pi before any of D (the plan's wording).
