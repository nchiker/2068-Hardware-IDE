# Step D runbook: bigger screens (modes 3-6)

Written 2026-12-01 by the main session after the Opus review (`STEP_D_REVIEW.md`) and the owner's decisions ("take
your recommendations", `STATUS.md`). It is the brief for whoever builds D: a Sonnet agent working step by step, with
the main session (Opus) checking at the gates. **It does not replace the review:** read the review's finding for each
part before building it. Where this runbook and the review differ, this runbook wins (it adds the owner's decisions);
where either differs from what the code shows, stop and report (rule 6).

## Who does what
- **The builder** (a Sonnet agent, or the main session): does one part at a time, in order, and stops at each gate.
- **The main session:** starts each part with this runbook as the brief, reads the gate report, checks the work,
  decides whether an Opus review is due, and talks with the owner. A builder never starts another agent, never asks
  for Opus itself, and never pushes.
- **Opus reviews:** the owner's standing yes covers a review "before each new section Opus has not reviewed"; D was
  reviewed as a plan. Code reviews named at gates G1 and G2 below are recommended; the main session asks the owner
  before running one (`STATUS.md`, "RULE: Opus reviews").

## Rules (from `CLAUDE.md` and `STATUS.md`; break none)
1. Plain ES modules, no build step, no npm; `"use strict"`; functions over classes; named constants for ports and
   addresses. The core has no DOM and runs in Node unchanged.
2. **FPGA feasibility is required.** Each new device or chip feature gets an FPGA note (what is in the FPGA, outside
   parts, memory and timing, what is not designed or measured), a demo and a speed test. Say "not tried on a Pi 400".
3. The stock ROM is never changed. The video ROM differs from stock only inside S0 and at the patch sites the build
   lists (`rom-video/build.mjs`, `PATCHES`); every new site goes in that list and the build's check.
4. Tests: one `node` command each; add every new test to `tests/run.mjs`. Before handing anything to the owner, run
   the owner's exact keystrokes (`tests/commands-lib.mjs`: `enter`, `type`, `chord`) and check what the **screen
   shows** (`m.video.frame()`), not only video memory.
5. Routine runs (the full suite, the ROM comparison, the program set, speed tests) go to a low-cost agent, in the
   foreground, one at a time, changing no files. A builder may run the single test it is working on.
6. **Stop and report (do not guess)** when: a decision taken by the owner would have to change; FPGA feasibility is
   unclear; a stock ROM fact is not in the Technical Manual (`~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`) or
   the disassembly; `rom-compare-video` or `programs` stop matching stock; `bench` slows by more than 10%; a test still
   fails after two honest tries; the runbook or the review disagrees with the code.
7. Commit each step once its tests pass (message ends with the `Co-Authored-By` line in use); **never push**: the main
   session asks the owner.
8. Docs in the owner's style: short plain sentences, few words; mark facts V (verified) or I (inferred) where it
   matters; update `MACHINE_PLAN.md` 4.4 D ("Built ..." note), `SCLD2_REGISTERS.md` ("Built differently"),
   `COMMANDS.md` and the top of `STATUS.md` at each step.

## Read first
`STATUS.md` (top), `STEP_D_REVIEW.md` (all), `MACHINE_PLAN.md` 2.2-2.8 and 4.4, `SCLD2_REGISTERS.md`, `SCLD2_PLAN.md`
(modes, "Where the normal screen appears"), `FEASIBILITY_REVIEW.md` 3, 4, 7. Code: `core/scld2.js`, `core/mapper.js`,
`core/raster.js`, `core/video-rom.js`, `rom-video/build.mjs`, `rom-video/tell.asm`, `rom-video/plot.asm`,
`rom-ext/commands/bank-f1.asm`, `bank-f2.asm`, `tests/scld2-*.mjs`. ROM source: `out/rom-disasm/movable/home.inc`
(regenerate with `node tools/rom/movable.mjs` if missing).
Builds: `node rom-video/build.mjs` (video ROM, screen bank), `node rom-ext/commands-build.mjs` (command banks),
`node demos/basic-tape.mjs` (demo tapes). Tests: `node tests/run.mjs NAME...` or `--all` (logs in `out/tests/`).

## The owner's decisions for D (2026-12-01)
1. Split into D1 chip and memory, D2 text, D3 graphics, D4 windows and pictures.
2. One screen bank image per text size (32x24, 64x24, 64x48), picked by the hardware from the mode.
3. The stock view in modes 3-6: watched, doubled to fill the screen; `CLS` also clears stock memory; latest drawing wins.
4. Lines in modes 3-6: chip command 7 with stock `DRAWLN`'s pixel choice widened to 16 bits, tested against stock.
5. Coordinates' high bits (x bit 8, y bit 8) in one new chip register; stock `COORDS` keeps the low bytes.
6. `COPY` in modes 3-6 prints stock memory only; say so plainly in `COMMANDS.md`.
7. `*save`/`*load` screen in modes 3-6 in D4; tape times up to about 17.5 minutes (mode 6).
8. D1 may start before a Pi 400 arrives; D1's speed test runs on a Pi 400 before D2 starts.

Modes (`SCLD2_REGISTERS.md`): 3/4 = 512x192 in 16/256 colours (64x24 cells); 5/6 = 512x384 in 16/256 (64x48 cells).
Bytes a line: 256/512/256/512. Picture sizes 48K/96K/96K/192K; picture 0 is video banks 0-23 in every mode.

---

## D1: the chip and memory (no BASIC changes)
Goal: modes 3-6 work in the chip and the lab display, tested from machine code and JavaScript. `*mode 3-6` stays
refused from BASIC (`bank-f1.asm` `MODES equ 3`).

**Work** (review finding 1, and 3 and 4 for the commands):
1. `core/scld2.js`:
   - `MODES` gains 3-6 (`width`, `height`, `colours`, `lineBytes`, `cols`, `rows`); `setMode` accepts them.
   - Video memory 512K (64 banks); `$44` reads 6; `$48` (window base, 0-58) and `$49` (reads 64) built.
   - Cell records, `covered` and every `32`/`24`/`256`/`192`/`768` sum go by the mode (cells = cols x rows, at most
     3,072). The review lists the places (finding 1, with line numbers as of 2026-12-01).
   - `copyBox` and `fillBox`: block copies by line (`copyWithin`, `fill`) for 256-colour modes and whole-byte cases;
     keep the per-pixel path only where it is needed (16 colours, odd x). Results must be identical (test both ways).
   - Window 0 = the whole screen in modes 3-6 (`windowBox`); the stock view becomes a separate thing there (it is
     drawn by the watch, doubled, as decision 3; `viewByte` gains the scale it already has, `viewScale`).
   - Command 7 (line): pixels exactly as stock `DRAWLN` (`home.inc` `$2813-$2852`: error term starts at half the long
     side, adds the short side, compares with the long side, no first point, one point per step of the long side),
     widened to 17-bit sums. Command 8: one point, with `OVER`/`INVERSE` and the record rule of `takePixel`.
   - Command 10 applies `BRIGHT` (8-15 for colours 0-7 only), as `takeLetter` does.
   - Clears for BASIC in modes 3-6 (review finding 7): in the ROM's register set, commands 1, 2 and 4 take their colours
     from parameters 29/30 (or 26/27); decide which, write it in "Built differently".
   - `$4B`, `$4C` and colour operation 6 act only in modes 1 and 2 (review finding 3).
   - New register for the coordinates' high bits (decision 5): pick a free number (`$5D`?), in the ROM's register set;
     list it in `SCLD2_REGISTERS.md`.
2. `core/mapper.js`: the video window follows `$48` (banks `$48`..`$48`+5 at `$E0-$E5`), with a remap on each write.
3. `core/raster.js` and the lab: two output lines per 2068 line for modes 5/6 (`FEASIBILITY_REVIEW.md` 4). Every
   screenshot and page test still passes; `FRAME_H` and the canvas change together.
4. Fix in passing (review finding 3): `rom-video/tell.asm` `tv_col` and `bank-f2.asm` `colourok` test "16 or 256
   colours" by the mode's colour count, not "mode 2 or above". (Modes 3-6 cannot be reached from BASIC yet, so add a
   comment and a unit check, not a typed test.)

**Tests** (new `tests/scld2-modes.mjs`, in `tests/run.mjs`):
- each mode: size, colours, bytes a line, `$44`/`$48`/`$49`, the window at `$E0` following `$48`;
- the display shows a test picture in each mode (what is shown, from `m.video.frame()`);
- command 7 against a JavaScript copy of stock `DRAWLN`: **every** 8-bit line (x0, y0, x1, y1 in 0-255 / 0-175 is
  too many: take every (dx, dy) from a fixed start, both signs, about 262,000 lines) gives the same pixels;
- commands 1-5, 8, 10 in a 64x48 mode, clipping at the edges, records, `FLASH` by the display;
- block copies give the same picture as the old per-pixel path (random boxes, overlaps both ways);
- modes 1-2 behave as before: `scld2-watch`, `scld2-tell`, `scld2-colours`, `scld2-box`, `scld2-tape`, `windows`.

**Demo:** a machine-code demo (`demos/`, like `scld2-colours.asm`) that shows each of modes 3-6 with a test picture
and a line pattern. **Speed test:** a mode 6 frame drawn, and a mode 6 full scroll (command 5), timed in Node and in
the browser (`app/speed.html` or `tests/bench.mjs`), printed ready to run on a Pi 400.
**FPGA note:** outside RAM for video memory (192K a picture; 16-bit 10 ns chip), block RAM for records (3 bytes x
3,072 cells) and the covered map, the line state machine (17-bit adders), the two-line output; not designed or measured.

**Gate G1 (stop and report):** what was built, test results (the full suite by a low-cost agent), speed numbers,
anything that differs from this runbook. The main session then: checks the work; recommends to the owner an Opus
review of the D1 code (the chip is the base of D2-D4); asks the owner to run D1's speed test on a Pi 400 (decision 8).
**D2 does not start until the owner has said so.**

## D2: text in 64 columns and 48 rows
Goal: `*mode 3`-`6` from BASIC; `PRINT`, `LIST`, `INPUT`, the editor, reports and "scroll?" in 64x24 and 64x48.

**Work** (review finding 2):
1. Three screen bank images (decision 2): 32x24 (today's), 64x24, 64x48, made by `rom-video/build.mjs` from the same
   S0 source with the size as a constant. Each image starts with the same jump table at `$2000` + 3n, so the chunk-0
   call-in stubs keep fixed targets. Same-address copies (font, tape messages, `PLOTBC` at `$263E`) in every image.
   `core/video-rom.js` shows the image the mode picks (FPGA: 2 select bits).
2. In the 64-column images, the stock-memory routines become chip messages: the address sums (`$05FF-$0630`), the
   letter (`PR_ALL`, `ATTBYT`) as command 10 (pattern by `OTIR` from the font address; ink and paper already in
   parameters 26/27), scrolls (command 5 or 2, with the lower-screen rule), clears (`CLS_B`, `CLLHS`), the bottom-line
   clear. The print position: column = 65 - column, line = 49 - row (modes 5/6) or 25 - row (3/4). Every geometry
   constant the review lists, and any others found (list them all in the build, as a table with addresses).
3. Patches outside S0, through call-in stubs (rule 3): `$0E72` (`SCR_CT`), `$2254` (input column), `$225B` (`SCR_CT`),
   `$150F` (`LIST`'s 704). `tell_scroll` takes the width and rows from the mode.
4. `CLS` in modes 3-6 also clears stock memory, with the hold on (decision 3). `*mode` accepts 3-6. **Do not just set `MODES equ 7`** (`STEP_D1_CODE_REVIEW.md`, finding 1): `bank-f1.asm` also uses
   `MODES` in `needpicture` and the `*load` header check. Give `*mode` its own limit (7) and keep those two at 3 (for
   example `PICTUREMODES equ 3`) until D4, with a test that `*save`/`*load` screen are still refused in modes 3-6.
5. `COPY` prints stock memory only (decision 6): say so in `COMMANDS.md`.

**Tests** (new `tests/scld2-text64.mjs`): **the owner's typed test first**: `*mode 5`, `PRINT AT 40,60;"X"`, `LIST`,
`INPUT a$`, a report, a program that fills the screen and meets "scroll?"; then the editor, `LPRINT`, tape messages,
64-column -> `*mode 0` -> `INPUT` (the lower-screen position, review finding 7). What is shown is checked. The ROM
comparison with the video ROM kept on (`rom-compare-video`) must still match stock in mode 0, and modes 1-2 tests pass.
**Speed:** a print-heavy BASIC loop in modes 0, 2, 3, 5 (frames by the program's own counter), as
`tests/scld2-colours-speed.mjs` does. Expected (review): about stock speed, within about 15%.

**Gate G2:** report as G1. The main session recommends an Opus review of D2's code (the largest ROM change since step
B) before D3, and asks the owner to try the typed test in the lab.

## D3: graphics in modes 3-6
**Work** (review findings 4, 5): the 13 chunk-1 sites (table in the review) as 3-byte `CALL` patches through call-in
stubs: `F_PNT` `$2624`, `PLOT` `$2635`, `CIRCLE` `$26CA`/`$26CF`, the six `STK_A` after `XCOORD`/`YCOORD`
(`$2764 $276F $279D $27AC $27C0 $27CA`), `DRAW_L` `$2810` (modes 3-6: the whole line by command 7, then B = C = 0 so
stock `DRAWLN` returns at once), `F_SCRN` `$288E`, `F_ATTR` `$28D7` (questions `$80`/`$81`; y turned around from the
bottom). Ranges: x 0-511, y 0-175 (modes 3/4) or 0-367 (5/6), report B outside. `PLOT` by command 8. `*box`/`*copy`
16-bit in modes 3-6 (`FP2BC`), no stock-memory copy there.
**A `DRAW` that runs off the screen must match stock `DRAWLN`** (`STEP_D1_CODE_REVIEW.md`, finding 6; owner,
2026-12-01). Command 7 clips silently, so the `$2810` patch does the rest: **draw the part that is on the screen, leave
`COORDS` and `$5D` at the last point drawn, then report B.** Not "report B and draw nothing".
**Check one detail with the main session before building it** (V: stock's `$2813` run in the real ROM, and `home.inc`
`$263E-$2852`): the sentence above is exactly stock when the line leaves by the **left or right** edge (`DRAWLN` tests
x before it calls `PLOTBC`). When it leaves by the **top or bottom**, `PLOTBC` writes `COORDS` (`$263E`) before it
tests y, so stock leaves `COORDS` at the **first point off the screen**: from 10,170 up 20 it draws to 10,175, leaves
10,176 and reports B; from 10,5 down 20 it draws to 10,0, leaves y = 255 and reports B. So "last point drawn" and
"as stock" differ there. **Decided (owner, 2026-12-01): match stock.** Left and right: `COORDS` at the last point drawn. Top and bottom: `COORDS`
at the first point off the screen, as stock leaves it. D3 must also decide, write down and test what `$5D` holds for a
point one below the bottom (stock's y is then 255) and above the top.
**Decided (main session, 2026-12-03, from the owner's "match stock"):** in modes 3-6 the coordinates are 9 bits (low
byte in `COORDS`, bit 8 in `$5D`) and wrap as stock's 8 bits do, at 512 instead of 256. One below the bottom: y = 511
(`COORDS` y 255, `$5D` y bit 8 set). One above the top: y = 176 in modes 3/4 (`$5D` y bit 8 clear, as stock), y = 368
in modes 5/6 (`COORDS` y $70, `$5D` y bit 8 set). Left and right edges leave the last point drawn, so x never wraps.
Test all four, and that a following `DRAW` from the wrapped point behaves as stock does from its wrapped point.
Test both cases at all four edges, slanting lines too, against stock in mode 0.
**Tests:** `DRAW`/`CIRCLE`/`PLOT` in mode 5 against the same figures drawn by stock in mode 0 where they overlap (8-bit
coordinates: identical pixels); `POINT`, `ATTR`, `SCREEN$` answers; coordinates above 255; the limits (machine code
through EXROM's table stays 8-bit). **Speed:** `DRAW` and `CIRCLE` in modes 0, 2, 5.
**Gate G3:** report; main session checks; no Opus review planned unless the main session finds a reason (rule above).

## D4: windows and pictures in modes 3-6
**Work** (review findings 6, 7): `*window` in 64x24/64x48 (`needmode`, the `cp 33`/`cp 25` limits), BASIC's text and
drawing clipped around open windows in every mode, window letters made cheaper (one block of `OUT`s; see `STATUS.md`
speed notes), placing the stock view (`*stockscreen`, decision 3's "other" left for later unless the owner asks),
`*save`/`*load` screen in modes 3-6 (decision 7): block count from the mode (6, 12, 12, 24), step `$48` and put it back
(errors included), the records in a tape block of their own, a block count and size in the header instead of the
2-byte length.
**Tests:** `windows.mjs` and `scld2-tape.mjs` extended to modes 3-6 (mode 6 tape is about 17.5 minutes of simulated tape:
keep one mode-6 round trip only). **Speed:** window printing in modes 2 and 5.
**Gate G4 (end of D):** report; the main session updates the roadmap, and the owner decides on step E.

### Before building D4: what D1-D3 left (main session, 2026-12-03)
- **Bank F2 is full** (0 bytes free; `*box`/`*copy` 16-bit already had to go to F0). Free: F0 about 759 bytes, F1 about
  4,000. The window commands (`*window`, `*cls`, `*scroll`, `*pan`, `needmode`) are in F2. Move what D4 grows into F1
  (fixed far-call entries in `lib.inc`, as D3 did with `BOX16`/`COPY16` at `$2012`/`$2015`). Do not squeeze F2 by
  rewriting working code.
- **What to change** (from the code at `65d27e6`): `needmode` (`bank-f2.asm` ~273) refuses modes 0 and 3-6; the place
  check takes `cp 33` / `cp 25` (32 x 24 cells). In modes 3-6 the limits are 64 x 24 or 64 x 48 cells: take them from
  the mode, not new constants scattered about. `PICTUREMODES equ 3` (`bank-f1.asm` 28; used at ~330 and ~577) gates
  `*save`/`*load` screen: raise it only when the 3-6 picture format works.
- **The chip already clips to open windows** (`core/scld2.js`, `covered[]`, the "clipped" box). D2's 64-column text and
  D3's graphics go through the chip, so check whether BASIC text and drawing in modes 3-6 already avoid open windows
  before adding code; write down what is new and what was already there.
- **Mode changes and windows:** `*mode` closes windows (`modeto`, `CHANSHUT`) and now sets `DF_SZ` to 2 first (D2
  review finding 1). Keep both.
- **Leap V2's tape code as a reference** (owner, 2026-12-03): `~/2068-Leap/rom/v2_saveall.asm` sends a second
  data block after a silent gap long enough for `LOAD`'s checks of the first (`SA_GAP`), checks a CRC, and puts
  memory back on a failure (format: `docs/V2_SAVE_ALL_FORMAT.md` there). Read for ideas; code taken is marked and
  credited (`CREDITS.md`).
- **Tests stay fast:** read the frame **once** per screen reading (`m.video.frame()` builds a 640 x 480 picture each call
  in modes 5/6: the D2 test once took 25 minutes because of it). One mode-6 tape round trip only (about 17.5 minutes of
  simulated tape: measure how long it takes in Node and say so). Every new test goes in `tests/run.mjs`.
- **The owner's typed test first**, for example: `*mode 5`, `*window #4,40,10,20,20`, `PRINT #4;"HELLO"`,
  `*scroll #4`, `CIRCLE 256,180,150` (stays out of the window), `*save "big" screen`, `*mode 0`, `*load "" screen`.
- **A demo is required** (CLAUDE.md): extend "Video from BASIC" (`demos/basic-tape.mjs`, `VIDEO_DEMO`, rebuild with
  `node demos/basic-tape.mjs`) with a window in mode 5. Keep its test in `tests/commands-more.mjs` passing (it ends in
  mode 2 and times lines 60-70). Run the demo in the lab and look at it. No new demo button.
- **Docs at the end:** `COMMANDS.md`, `manual/index.html` (`*WINDOW`, `*CLS`, `*SCROLL`, `*PAN`, `*SAVE`/`*LOAD ...
  SCREEN`: remove their "not yet" for modes 3-6, and type every example), `SCLD2_REGISTERS.md` "Built differently",
  `MACHINE_PLAN.md` 4.4 D, the FPGA note (tape format, block count, the bank step), top of `STATUS.md`.
- **Gate G4 includes an Opus review of D4's code** (end of D; the main session asks the owner first). Then the owner
  decides on step E.

## After D (owner, 2026-12-03)
- **Tidy-up** (below): this session, after D4's fixes are pushed.
- **Step E is storage** (`MACHINE_PLAN.md` 4.8: file level, `$C0-$CF`, `*save`/`*load`/`*cat`/`*erase`,
  `OPEN #n,"f:name"`). Its plan is prepared in the handoff for the next session: one complete plan, Opus-reviewed,
  before building. The FPGA side (SD card, helper processor) must be settled in it or asked.
- **Then motion** (two pictures, view offset, sprites) as one complete run.
- **Pi 400 check waits** until the machine is feature complete. Still say "not tried on a Pi 400".

## Tidy-up between D and E: size and speed of the ROM banks (owner, 2026-12-03)
**When:** after G4 (D4's Opus review fixes in, full suite passing), before step E starts. Sooner only if D4 runs out
of room in F1: then stop and ask the owner.
**Why:** E (two pictures, sprites) needs bank space; F2 is full and F0 has about 759 bytes. Freeing space first is
cheaper than squeezing during E.
1. **Survey, no changes** (a Sonnet agent). Use the owner's Z80 skills: `optimize-z80` (size and speed together,
   ranked; read-only by design), with `organize-z80` for what lives in which bank and `audit-z80`'s craft review
   for repeated or dead code. Skills are in `~/z80-skills/skills/`; the owner said the main session may run
   `optimize-z80` (2026-12-03); a Sonnet agent follows its `SKILL.md`. Report: free bytes per bank (F0, F1, F2, screen banks, S0); code repeated across
   banks (32/64-column paths, window checks); far calls on busy paths (window letters, text, `PLOT`); dead code
   from D1-D3. Each item: bytes or cycles saved, risk.
   **Compare with Leap (owner, 2026-12-03):** where our banks still do Z80 work on busy paths, compare
   2068-Leap-C 1.2.0's display code (`~/2068-Leap-C/CHANGELOG.md` 1.2.0, `docs/milestones/M14-display.md`;
   from 2068-Forth 2.0: unrolled `LDI` scroll, faster `draw()`) and Leap V2's scroll copy and line drawing
   (`ROM_PLAN_LEAP_ROUTINES.md` A, B). Anything taken is marked and credited (`CREDITS.md`).
   **Already chosen (owner, 2026-12-03):** delete F2's `*window` (name and body, about 250 bytes; unreachable since
   F0's `*window` answers first); F0 reads the statement in every mode and refuses mode 0 itself at run time (J).
   Check: `*window` in mode 0 typed and in a program gives J; a line typed in mode 0 runs in mode 5.
   Rule from now on: new code that replaces old code removes the old copy in the same step.
2. **The owner picks** from the list. Rewrite working code only where the gain is clear.
3. **The builder changes one item at a time**, committing each. After each: `rom-compare-video` and `programs` still
   match stock, `bench` within 10% (runs by a low-cost agent, rule 5).

---

## Gate report (what the builder hands back each time)
1. What was built (files, registers, commands, patch sites), in a few lines.
2. Test results: the full suite summary from the low-cost agent's run (`out/tests/summary.txt`), and the new tests.
3. Speed numbers, with how they were measured.
4. Anything that differs from this runbook or the review, every rule-6 stop, and every limit found.
5. The commit hashes (not pushed).
