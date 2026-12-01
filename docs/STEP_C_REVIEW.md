# Opus review of SCLD 2 step C, before building (2026-12-01, read-only, owner's standing rule)

Kept as written by the reviewer; not re-checked by the main session. Decisions for the owner: top of STATUS.md.

# SCLD 2 step C: review before building (read-only)

The findings are ranked with the most severe first. V = verified in the source, or by a throwaway run of the
simulator (scratchpad `c-ink.mjs`, `c-plot.mjs`; the project's test suite was not run). I = inferred. No project
file was changed.

**Verdict:** step C can be built on what exists. But the plan has a gap: it names no way for a colour above 7 to
reach the chip. It also lists the wrong places to change in the ROM, and two of its choices are more work and less
compatible than simpler ones. Fix these before building. Split C into C1 (colours and drawing), C2 (`*box`, `*copy`,
answers) and C3 (loading screens).

---

## 1. HIGH: a colour above 7 has no way to reach the chip (V)
- Letters: `takeLetter` (`core/scld2.js` 188-192) takes ink and paper from the stock colour byte (`value & 7`).
  `INK 200` leaves only `200 & 7 = 0` in `ATTR_T`.
- Clears: `CLS_B` (`$09AF`/`$09B8`) and `CLLHS` (`$08BC`) fill colour bytes from `ATTR_P`/`BORDCR`. In step B these
  are held and then redrawn from stock memory when the bank closes (`release()`), so every clear repaints with 3-bit
  colours.
- **`release()` repaints any held cell from stock memory.** Any bank write that is not told wipes colours above 7
  and colours a pixel at a time in that cell. This step B behaviour ("defer") does not suit step C.
- The register list has **no home for "current colours"**. MACHINE_PLAN 2.5 says "in the ROM's register set", but
  that set holds only the parameter index, the 32 parameters, the window and the answer index.

**What to build:**
- Name the registers. Suggestion: in the ROM's set, temporary ink and paper and permanent ink and paper (for
  example parameters 26/27 and 29/30; or window 0's record bytes 6/7 and 9/10, which would also give command 4 its
  colour).
- "A letter is coming" takes **ink and paper from those registers**, and **`BRIGHT`/`FLASH` from the colour byte**
  that stock writes. Rule: `BRIGHT` is ORed in only for colours 0-7. With this, `FLASH 8`, `BRIGHT 8` and `FLASHA`
  (the cursor only changes flash bits, `$1612-$1614`) need no change.
- Every place that writes `ATTR_T` must tell the chip. That list is complete (grep of home.inc and ex.inc, no IY
  forms):

| Site | Where | Change |
|---|---|---|
| `DO_ATTS` `$0888`: temp := perm, or temp := `BORDCR` (lower screen) | bank | tell the chip |
| scroll prompt: save `$07CE`, restore `$080A` (a `SELECT` in between runs `DO_ATTS`) | bank | save and restore the chip's temporary colours too |
| lower screen grows: `$084B`/`$0874` | bank | same |
| `$1C18` `ATTR_P` := `ATTR_T` (`INK` statement) | chunk 0, outside S0 | `LD HL,(ATTRT)` is 3 bytes; becomes `CALL helper` (in S0's freed chunk-0 space) that also says perm := temp |
| `COLOUR`/`HIFLSH` | chunk 1 | see finding 5 |
| `NEW` `$0DB1` | stock ROM | the start-up door resets the chip to ink 0, paper 7 |

- Clears are **told** (command 4 or 1, in permanent paper or `BORDCR` paper), and the cells they clear are settled.
- After this, **the bank's held writes are never repainted from stock memory.** They are told or taken in (finding
  2); colour bytes only update the cell record. Add a lab count, "cells repainted at release", and expect 0 in the
  tests.

## 2. HIGH: drawing clashes today; a simpler way to draw exactly as stock (V, run)
`c-plot.mjs`, mode 2: `PRINT INK 5;"O"`, then `PLOT INK 2;7,175` in the same cell. **All of the O turns to ink 2**
(`{"2":17,"7":47}`). The cause: `PLOTBC`'s pixel write is in chunk 1 and only watched, then `ATTBYT` runs in the bank
and the cell is repainted from stock memory. Letters do not clash (`A` stays ink 3 beside `/` in ink 4).

**Recommended for modes 1 and 2 (simpler than the plan):**
- Move **only `PLOTBC`** to the bank: one door-2-style entry at **`$263E`**. The bank's copy ends `CALL ATTBYT` /
  `JP od`, never stock's tail `JP ATTBYT`, so the return to `$263B`, `DRAWLN` or EXROM happens with the bank hidden.
- `SCRMBL`, `DRAW_L` and `DRAWLN` stay stock. No door is needed at `$2603`, `$2810` or `$2813`; `F_PNT` keeps
  calling stock `SCRMBL`.
- Before its `LD (HL),A`, the bank's `PLOTBC` tells the chip **"a pixel is coming: mask B"** (a register beside
  `$4B`, about 4 `OUT`s). The chip draws the masked bit of the next stock write: set → temporary ink, clear → paper
  (the cell record's paper; or temporary paper if `PAPER` was given: then `TEM9` `$1C35`, 7 bytes in chunk 0, is
  patched to say "paper as it was").
- **Do not take in "bits that changed" without a mask.** `PLOT INK 2` on a pixel already lit in ink 5 changes no
  bit, and must still turn it to ink 2.
- `DRAW` and `CIRCLE` then give **stock's pixels by construction**: stock's `DRAWLN` and arc code still choose them.
  The chip's line command 7 is not needed in C. Leave its exactness to D. `DRAWLN` (`$2813-$284F`) is an 8-bit
  accumulator with a carry test, so it could be copied exactly in hardware with a 17-bit form, but in D the ROM may
  equally run a 16-bit Z80 line and send points.
- Cost: one message a pixel plus two doors. Measure it with the speed test (expected well under 2x on `DRAW`; not
  measured).
- The docs disagree: SCLD2_REGISTERS command 7 says pixels "need not match stock"; MACHINE_PLAN 2.7 says they do.
  Pick one.

## 3. HIGH (a decision): `POINT`/`ATTR`/`SCREEN$` from the chip are less compatible in modes 1 and 2 (V, by reasoning on the spec)
- Question `$80` counts a pixel as set when it is "not the cell's paper colour". Stock counts the bit. They differ:
  - `PRINT PAPER 2;INK 2;"A"`: stock `POINT` gives 1, the chip gives 0.
  - A later `PLOT PAPER 5` that changes the record's paper flips the answer for older pixels.
- `ATTR` returns a stock byte, so it cannot carry 200 either way. Asking the chip gains nothing.
- `SCREEN$` from stock memory matches stock exactly. The plan's left-over "the chip recognizing characters for
  `SCREEN$`" is then not needed.
- ROM cost if the chip answers anyway: doors at `F_PNT` `$2624`, `F_SCRN` `$288E` and `F_ATTR` `$28D7` (all in
  chunk 1, reached from the calculator), with call-outs to `GET_XY`, `STK_A` and the string stacking code.
- **Recommendation:** modes 1 and 2 answer from stock memory, with no ROM change (change 10.1 already keeps that
  memory exact). The chip answers in modes 3-6 (step D). Build questions `$80`-`$82` in the chip now for machine
  code. `$83`/`$84` are sprite questions and belong to E.
- **The cost of this choice:** `*box`/`*copy` are not seen by `POINT`. Choices:
  - (a) accept it and say so;
  - (b) in modes 1 and 2 the command also writes stock memory, with bit 3 hold on so the watch does not repaint.
    `*box` is cheap. A `*copy` not on whole cells is a bit-by-bit Z80 copy, about 1 s for a full screen (I).

## 4. MEDIUM: colour statements after `PRINT #n` go to the window (V, run)
- `c-ink.mjs`: `10 PRINT #4;"x";: INK 2: PRINT AT 10,0;"y"`. Result: **window ink 2, main screen `ATTR_P` still
  `$38`**, and "y" is printed in ink 0.
- Cause: `TEM7` (`$1BF9`) and `TEM9` (`$1C29`) send the colour codes with `RST $10` to the current channel. Stock does
  not reselect, which is harmless when K, S and P all share `SENDTV`.
- Fix in the video ROM, chunk 0:
  - `CALL NZ,DO_ATTS` at `$1C01` becomes `CALL NZ,helper`, where helper = `LD A,2 / JP SELECT` (`SELECT` ends in
    `DO_ATTS` for S);
  - `CALL DO_ATTS` at `$1C32` changes the same way.
  - Each is 3 bytes for 3 bytes and keeps every return address.
- This is a B2 bug. Fix it in C, because C changes how colour codes are routed.

## 5. MEDIUM: the plan's list of places to change is partly wrong (V)
- **Do not patch `$23EA`/`$2428`/`$23D3` in chunk 1.** Patching cannot change how colours are stored, and chunk 1
  has 36 free bytes. `TV_COL` is reached only from S0 (the jump-out `jo_TV_COL` at `$05AB`). EXROM's table
  (`ex:1F52`/`1F54`) also reaches `COLOUR`/`HIFLSH`, but only for machine code.
- Instead, put a **changed copy of `TV_COL`..`A_2416` into the bank** (about 180 bytes, no chunk-1 calls) and drop
  the jump-out:
  - INK/PAPER: 0-15 in mode 1, 0-255 in mode 2, otherwise report K;
  - store the low 3 bits in `ATTR_T` and clear the mask bits for ink and paper;
  - **never set `PFLAG` bits 4/6** (`F_CB`/`B_CF`, "INK 9 contrast", read by `ATTBYT` at `$0721`/`$072F`);
  - tell the chip;
  - `FLASH`/`BRIGHT` (0, 1, 8) and `INVERSE`/`OVER` (0, 1) unchanged.
- Machine code that calls `COLOUR` through the EXROM table gets 3-bit colours: state it as a limit.
- **`FLASHA` needs nothing** (finding 1). `$23D3` (`INVERSE`/`OVER`) needs nothing.
- **Missing from the plan:**
  - the told clears (`CLS_B`, `CLLHS`);
  - the save/restore pairs at `$07CE`/`$080A` and `$084B`/`$0874`;
  - the release rule (finding 1);
  - **at `*mode` into 1 or 2, clear the 8/9 meaning left from mode 0:** `PFLAG` bits 4-7 and the ink and paper bits
    of `MASK_P`/`MASK_T` (I: they carry across `*mode`, since 2.6 keeps the colours).
- Speed: `DO_ATTS` runs at every `SELECT`. Its tell is a few `OUT`s; include it in the speed test.

## 6. MEDIUM: the window driver moving to colours 0-255 (V)
- `bank-f2.asm` `.ink`/`.paper` (`cp 8`): change to the mode's limit (16, or none in 256 colours). `INK`/`PAPER`
  8 and 9 become plain colours.
- `FLASH 8`/`BRIGHT 8`: "as it was" means leave the window's flag (follows decision 3).
- **Bug against what was agreed:** `cursorLetter` (`scld2.js` 367) applies `BRIGHT` only in 16 colours. Agreed:
  `BRIGHT` picks 8-15 in 256 colours as well. Also `| bright` must apply only to colours 0-7, or ink 16 becomes 24.
  Apply the same rule in `takeLetter`.

## 7. MEDIUM: new-picture loading screens (I, unless marked)
- **Can be done without new hardware:** video banks `$E0-$E5` can be mapped into any slot (V, `mapper.js`
  `isVideo`). A command bank picks a slot from 4-7 that does not hold SP. Not slots 0-1, 2 (screen and system
  variables) or 3 (EXROM's RAM code at `$6200`, channels at `$6840`). For each 8K block: map one video bank, call
  EXROM's `LD_BYTES` with `IX=$8000`-style address and `DE=8192`, then put the slot back. The picture builds up
  block by block while loading.
- Blocks: a header and a mode, palette and records block first (`*mode` is set before the picture arrives), then 3
  (mode 1) or 6 (mode 2) blocks.
- The slow door keeps tape timing at 1x. Not checked: how a command bank reaches `LD_BYTES` through HOME's bank
  call.
- **Missing hardware detail (V):** there is no register to **read or write cell records** (only question `$81`, one
  cell, read-only), and direct video-memory writes "do not update them". So `FLASH` cells cannot be saved or
  restored. Add a record index/data pair like the palette's (`$4C`/`$4D` are free). In an FPGA it is a second port
  on the record block RAM.
- Time at stock speed: about 2.5 and 5 minutes for modes 1 and 2 (the plan says 2 and 4). Packing it smaller is the
  owner's call.
- Not in MACHINE_PLAN 4.4 C: 4.5 gives no step. The names clash with the future storage `*save`/`*load`
  (decision 10.7). **Make it C3, or put it after storage.** Nothing else in C depends on it.

## 8. LOW: `*box`, `*copy`, `*palette`
- `*palette` is built (`bank-f1.asm`); nothing to do. In mode 1 and 2 it also changes the stock view's colours
  0-15 (stated).
- Coordinates: x, y = the box's bottom-left corner, as `PLOT`, so the top line = 175 - (y + h - 1). The arithmetic
  shows a box lies on whole cells (records move with it) exactly when x, y, w and h are multiples of 8.
- Decide:
  - limit to `PLOT`'s 176 lines (recommended), or allow the lower 16;
  - clip or report B (recommended: values 0-255, clipped);
  - colour = permanent `INK`; does `INVERSE`/`OVER` apply? (recommended: no);
  - mode 0: refuse (recommended) or draw in stock memory.
- Drawing is in window 0 (the stock view), clipped around open windows.
- Command 4 takes its colour from the selected window's record. The command bank must set window 0's ink, or use the
  colour home from finding 1, and must select and then restore the ROM's register set (`$4A`) itself: only the
  screen bank does that automatically.

## 9. LOW: building notes (V)
- **Bank layout:** S0's moved code ends at `$25ED` (`bank.sym` `BANKEND`), 22 bytes before `$2603`. The copies start
  at `$3C89`, leaving about 5.7K free. Each chunk-1 door entry needs its code at the fixed address (`$263E`), so
  `build.mjs` must place code around it (ORG plus `ASSERT`). C needs well under 1K (I).
- **The build check** ("video ROM differs from stock outside S0") needs a list of allowed sites: `$1C01`, `$1C18`,
  `$1C32`, and `$1C35` if used. The chunk-1 bytes at `$263E` can stay stock, because the door shows the bank before
  the fetch.
- STATUS B2 item 3 says "drawing in a window comes in step C". No stock word draws on a stream, so it needs new
  words. Not planned: push it to later, or design it.

## 10. FPGA, Pi 400
Nothing new is hard:
- a few colour registers;
- the "pixel coming" mask (it needs the old byte, which the letter path already needs);
- a record port;
- no new ports.

Not designed or measured in an FPGA, and not tried on a Pi 400. Speed: per-pixel messages on `DRAW`/`CIRCLE`, the
`DO_ATTS` tell, and told clears. Measure each at build.

## Decisions for the owner
1. Modes 1 and 2: `POINT`/`ATTR`/`SCREEN$` from **stock memory** (recommended) or from the chip, as the agreed
   2.4/9.2 say. If stock memory, are `*box`/`*copy` invisible to `POINT` (a), or written to stock memory as well
   (b)?
2. Drawing in 1 and 2 by **stock's code with one "pixel coming" message** (recommended), instead of the chip's line
   command.
3. What `PLOT PAPER n` / `INVERSE` does to a cleared pixel: the cell's paper (simple) or the given paper (needs the
   `$1C35` patch).
4. The colour statement goes to the main screen after `PRINT #n` (recommended fix, finding 4).
5. `*box`/`*copy`: area, clip or error, `INVERSE`/`OVER`, mode 0 (finding 8).
6. Loading screens: C3 or after storage; tape format; the time; a cell-record register.
7. Split C into C1 / C2 / C3, each with its demo, speed test and FPGA note.
