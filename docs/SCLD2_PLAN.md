# SCLD 2: the whole plan

**AGREED by the owner, 2026-11-30, with the recommended choice for each decision in section 9.** **Step A
(section 8) is built and tested in the simulator** (`SCLD2.md`); the rest is not. Nothing is designed in an FPGA. Not tried on a Pi 400. All the video hardware is invented. ROM facts come from `ROM_PLAN_FEATURES.md` (read from the
disassembly by a research agent; not run). If agreed, this replaces step 6 and step 7's graphics in `ROM_PLAN.md`.
**Changed after the Opus review of step B** (section 10, agreed by the owner). Where it differs from what follows,
section 10 holds.

## 1. The aim
**Choose a screen once; after that BASIC is BASIC.** `PRINT`, `INPUT`, `LIST`, the editor, reports, `CLS`,
scrolling, `PLOT`, `DRAW`, `CIRCLE` and the colour words work on the SCLD 2 picture. New words are only for things
stock BASIC cannot say.

**The rule for the design (owner):** the SCLD 2 handles what happens on screen, so **it decides what goes on which
screen and gives the answers when BASIC needs information back.** BASIC, `*` commands and machine code say what
they want. Only the SCLD 2 knows where it lands.

## 2. What a person sees
- **At power-on:** a stock TS2068. Same ROM, same behaviour. Nothing changes until `*mode`.
- **`*mode 2`:** the screen changes and clears to the current `PAPER`. The `K` cursor is there; carry on typing.
  The program and variables are kept.
- **`*mode 0`:** back to the stock screen, cleared. (A mode change clears, so there is never a hidden or black
  screen to type on.)
- **`NEW`, Reset, `USR 0`:** stock.
- **Errors, `BREAK`:** the mode stays, and the report is printed on it.

### Screens
| Command | Pixels | Colours | Text | Picture memory |
|---|---|---|---|---|
| `*mode 0` | stock | stock | 32 x 24 | stock |
| `*mode 1` | 256 x 192 | 16 | 32 x 24 | 24K |
| `*mode 2` | 256 x 192 | 256 | 32 x 24 | 48K |
| `*mode 3` | 512 x 192 | 16 | 64 x 24 | 48K |
| `*mode 4` | 512 x 192 | 256 | 64 x 24 | 96K |
| `*mode 5` | 512 x 384 | 16 | 64 x 48 | 96K |
| `*mode 6` | 512 x 384 | 256 | 64 x 48 | 192K |

Text uses the stock 8x8 letters, `CHARS` and user graphics included.

### Stock words in modes 1-6
| Words | In a new mode |
|---|---|
| `PRINT`, `LIST`, `INPUT`, `AT`, `TAB`, editor, reports, `scroll?` | same, wrapping at the mode's width |
| `INK`, `PAPER` | any colour of the mode, 0-15 or 0-255, **a colour for each pixel**, so no colour clash. 0-7 look as in stock |
| `BRIGHT`, `FLASH` | 16 colours: `BRIGHT 1` picks colours 8-15. 256 colours: no effect. `FLASH`: the chip's display flashes the cell |
| `INK 8`, `INK 9` | **change of meaning:** here they are colours 8 and 9, not "transparent" and "contrast" |
| `INVERSE`, `OVER`, `CLS`, `BORDER` | same (`BORDER` keeps the eight stock colours) |
| `PLOT`, `DRAW`, `CIRCLE` | same words, same bottom-left start; they reach the whole width and height above the two lower lines |
| `POINT` | stays 0 or 1: is the pixel other than the paper colour |
| `ATTR`, `SCREEN$` | work from a record of each character cell, so old programs that test the screen can work |

### New words (all of them)
| Words | Does |
|---|---|
| `*mode m` | choose the screen |
| `*palette c,r,g,b` | change what colour c looks like (replaces `*colour`) |
| `*draw p` / `*show p` | which of two pictures BASIC draws on / which is seen: smooth animation |
| `*box x,y,w,h` | filled box in the current `INK`; x, y count from the bottom left, as `PLOT` |
| `*copy x,y,w,h,tx,ty` | copy a block |
| `*sprite n,x,y,p` / `*sprite n` | place moving object n with shape p / hide it |
| `*shape p,x,y` | take shape p from the 16x16 pixels at x,y of the picture: draw it with ordinary words |

| `*window n,left,top,width,height` / `*window n` | make window n (2-7), in character cells / send BASIC's output there |
| `*stockscreen left,top,size` | where the normal screen appears; size 1, or 2 = doubled as far as the screen allows (name open) |

`*erase` goes: `CLS` does it. There is no `*text`. `*put`, `*get` and `*fill` act on the stock screen as now.

## 3. How compatible it is
| | In stock screen (mode 0) | In modes 1-6 |
|---|---|---|
| Stock programs, machine code included | run as today. Proof is by the comparison suite and program set | see the rows below; not promised until tested |
| BASIC using only BASIC words | as today | intended to run. Differences: `INK 8`/`9`, `FLASH`, `BRIGHT` at 256, wrapping at 64 columns; in 512-wide modes a 256-wide drawing fills part of the screen |
| `POKE` and machine code that write screen memory | as today | **intended to show,** in a 256 x 192 area (doubled in the bigger modes) with stock colour cells |
| `PEEK` and machine code that read screen memory | as today | intended to match what is on screen within that area, as far as one bit a pixel and stock attributes can say |
| Software that changes video modes itself, or times itself against the stock picture | as today | not promised; use mode 0 |

`PEEK` of changed ROM bytes also differs in modes 1-6.

## 4. How it works: the SCLD 2 is in charge of the screen
In modes 1-6 there are two ways to reach it. Both obey the same choice of screen and picture.

### Way 1: tell it and ask it
| Tell it | Ask it |
|---|---|
| letter at row, column; clear; scroll these rows | what character is at row, column (`SCREEN$`) |
| plot, line, box, copy, in screen coordinates | is this point set (`POINT`); its colour |
| ink, paper, inverse, over; cursor here | a cell's colours (`ATTR`); the screen's width, height, rows, columns, colours |

The sender never works out a picture address, a bank or a pixel format. The SCLD 2 clips, picks the picture,
draws, and keeps a record of each text cell so that it can answer. A new screen shape later means changing the
chip, not every program that asks it for things.

### Way 2: it watches stock screen memory
- **Writes in:** when anything writes the stock screen (16384-23295), the SCLD 2 redraws those pixels or that
  colour cell on the new picture. It redraws a whole cell from stock memory, so this replaces any finer colours
  there.
- **Writes back:** when it draws through way 1 inside the 256 x 192 area, it also updates stock screen memory:
  the pixel bit (set = not paper) and the nearest stock attribute. So reading screen memory still tells the truth,
  as far as stock's format can. These write-backs are not redrawn a second time.
- Outside that area, and for finer colours, only way 1's questions give the full answer.
- Stock memory is one screen. With two pictures it holds what was drawn most recently, whichever picture that was.
- **Where the normal screen appears is chosen,** in character cells, normal size or doubled (the *stock view*).
  After `*mode` it fills the screen (doubled across in modes 3-6, and down in 5 and 6). **Writes back work only at
  normal size:** a doubled view cannot hold finer drawing, so reading stock memory there shows only what was
  written to it.

In mode 0 neither way is active.

### What this means for the ROM
- **Modes 1 and 2, way 2 alone, stock ROM unchanged:** `PRINT`, the editor, reports, `PLOT`, `DRAW`, `CIRCLE` and
  reading back should all just work, because the ROM carries on as it always has. It would look like stock, colour
  cells and all. This is expected from the design; **it is not tried.**
- **For what stock cannot say** (a colour for each pixel, more than eight inks, 64 columns, points beyond
  256 x 192) the ROM must use way 1. That takes **a second HOME ROM, shown only in modes 1-6**: stock with its
  screen routines redirected so they *tell and ask* the SCLD 2 and no longer work out screen addresses. This is
  choice (ii) of `ROM_PLAN.md`. Places to redirect (from the study): `SENDTV`, glyph drawing and colour, `CLS` and
  scroll, print position and cursor, `PLOT` / `DRAW` / `CIRCLE` / `POINT` / `ATTR` / `SCREEN$`, colour words,
  `COPY`, `NEW`. In mode 0 the real stock ROM is in place, unchanged.
- **The chip cannot do this part alone:** stock BASIC refuses `INK 200` and has no 40th column before anything
  reaches the screen.
- Numbers wider than a byte (512-wide drawing) still need ROM changes in how `PLOT`, `DRAW` and `CIRCLE` count.
  That remains the hardest ROM work.

## Windows and questions (added by the owner, 2026-11-30)
**Windows:** eight areas of the picture, each with its own cursor, colours, scrolling and clipping. Everything
sent by way 1 goes to the chosen window. Nothing is saved under a window: where they overlap, the latest drawing
stays. The normal screen's view can be placed beside them, so an old program can run in one part of a big screen
with notes or a listing elsewhere. That works as long as it uses only the normal screen. The machine still runs one
program at a time.

**More questions:** have sprites touched each other or the background; do two sprites overlap; the frame count and
current line. BASIC needs **functions** to read these answers, which are not designed yet.

**Room kept for later, not designed:** upgrading old programs (their own palette; replacement shapes for patterns
the chip recognizes, which will miss graphics that move a pixel at a time); more letter sizes and fonts.

**A lab tool, not part of the machine:** a log of what the chip was told and asked, and where it drew. Built with
step A.

The registers: `SCLD2_REGISTERS.md`.

## 5. The video chip, complete
Registers `$40-$7F`. Designed as one set, so later building does not change earlier meanings.

| Part | What it does | Why |
|---|---|---|
| Modes | the six above; frame rate and interrupt stay stock | |
| Tell and ask (way 1) | command, status and answer registers; ink, paper, print position; a record of each text cell | one place that knows the screen |
| Stock memory watch (way 2) | redraws from writes; writes back what it draws | old habits keep working |
| Video memory | **512K**, separate from stock RAM; the 48K window `$E0-$E5` plus a register saying which 48K | room for two largest pictures (384K) and shapes; no new bank numbers |
| Palette | 256 of 24-bit colours (built) | |
| Engine: fill, copy, copy with a see-through colour, line, point | works in pixels, clips, reports busy; stop command | `CLS`, scroll, graphics, `*box`, `*copy` |
| Engine: **letter** | takes 8 pattern bytes and draws them in ink and paper, with inverse and over | fast `PRINT`; the processor need not find the font and the picture at the same time |
| Windows | eight, each with cursor, colours, scrolling, clipping | text, notes and old screen side by side |
| Two pictures | shown and drawn chosen separately; the change takes effect between frames | no flicker |
| View offset | moves the displayed picture, wrapping | smooth scrolling for games |
| Sprites | **64** of 16x16, 256 colours with one see-through, shapes in video memory, at most **16 on a line** | games |
| Current line | readable | programs can time changes down the screen |

**Left out:** tile maps, a copper (register changes timed by hardware), line interrupts, layers. Registers stay
free for them. Say if any is wanted now.

Every part can be used from machine code through the registers, with or without BASIC.

## 6. FPGA and Pi 400
- **Ways 1 and 2:** the cell record is 3,072 cells at most (64 x 48): a few kilobytes. Way 2 needs the video logic
  to see processor writes and to write stock screen memory itself, without adding delays to the processor (an
  invented rule). That is natural if stock RAM is inside the same machine, as in an FPGA; **not designed.** One
  colour-cell write redraws up to 256 pixels in mode 6, so many writes in a row need a queue or a "redraw this
  cell" mark.
- **In the FPGA:** display address counters, palette (256 x 24 bits), the engine (counters, adders, a state
  machine), sprite fetch with a line buffer, a rule for sharing video memory.
- **Outside:** most likely a RAM chip for the 512K (some FPGAs hold it themselves), and a video connector.
- **Memory traffic (calculated):** mode 6 shows 192K sixty times a second, 11.8 million bytes a second on average,
  more while a line is drawn; the stock line timing would need about 14 million. Engine speed proposed (invented):
  28 million pixels a second filling, 14 million copying, so a mode 6 clear takes 7 ms and a whole-screen copy
  14 ms. Sprites add up to 256 bytes a line, about 4 million a second. By arithmetic this suits a fast 8-bit or a
  16-bit RAM chip. **No chip, board or timing has been chosen or designed.**
- **Not designed:** HDMI or VGA output and how 192 and 384 lines are scaled to it; how the processor, display,
  engine and sprites take turns; whether 8x8 stock-timed output and these modes share one output cleanly.
- **Pi 400:** the chip is the simulator in the browser. Mode 6 with sprites and the engine is much more work than
  today. **Not measured.** It is tested for speed on this laptop at each build; only a real Pi 400 can settle it.

## 7. Risks
| Risk | How it is settled |
|---|---|
| Stock output may not funnel through the places the study found | build step B, before wider screens |
| The two ways may disagree (a program using both in one cell), or way 2 may be slow for fast machine code | rules above, tests that mix both, speed tests in step A |
| Screen code in a bank hides the font and part of the ROM while it runs | the letter engine and the gate; tested in B |
| 64 columns and two-byte coordinates may need very many ROM changes, and the second ROM's room is not measured | list every place before step D. If too costly, modes 3-6 stay machine-code and `*` only, and we say so |
| Machine too slow in the browser at mode 6 | speed test at each step |
| The ROM is Timex's; the second ROM is a changed copy | keep our own source and patch; settle rights before publishing |

## 8. Build order
One design, built in steps that can each be tried. Hardware parts are added in step order; their registers are all
assigned before step A.

| Step | Built | Done when |
|---|---|---|
| 0 | this plan agreed; full register list written | owner agrees |
| A. **The chip takes over the screen** | modes 1 and 2, way 2, `*mode`; **stock ROM**; the lab's log | type, run, draw and read back in mode 2 as on stock; stock suite unchanged |
| B. **Tell and ask** | way 1, second ROM: first `PRINT`, then editor, `LIST`, `INPUT`, reports, scroll, `CLS`, `NEW` | in mode 2 write, run and fix a program; two inks drawn in one character space with `OVER 1` do not clash, using only stock colour words. If redirecting `PRINT` fails, we rethink; A still stands |
| B2. **Windows** | windows, placing the stock view, `*window`, `*stockscreen` | an old program in one part of the screen, text scrolling in another |
| C. **Colour and drawing** | colour words, `PLOT`, `DRAW`, `CIRCLE`, `POINT`, `ATTR`, `SCREEN$`, `*palette`, `*box`, `*copy` | a set of ordinary BASIC graphics programs draws and reads back correctly |
| D. **Big screens** | modes 3-6, 64 columns, two-byte coordinates, 512K | the same programs and the editor in every mode |
| E. **Motion** (built as step F, 2026-12-04; `STEP_F_PLAN.md`) | two pictures, view offset, sprites | demo game screen from BASIC without flicker; touches detected. **Built:** the demo "Motion", `tests/motion.mjs`; not tried on a Pi 400 |

Each step ships with typed-key tests that check the screen, a demo, a speed test, FPGA notes and updated docs, plus
the stock comparison and program set.

## 9. Decisions (owner agreed the recommended choice for each)
1. **The aim:** stock words work in the new screens; the SCLD 2 directs and answers; a second ROM only for what
   stock cannot say. (Recommended.)
2. **Largest screen:** 512 x 384 in 256 colours (recommended: exactly double stock each way, 512K is enough), or
   also 640 x 480 (80 columns, but not a multiple of stock; two pictures need 1 MB and more memory speed).
3. **Mode numbers** `*mode 1`-`6` (recommended: little typing), or sizes such as `*mode 512,256`, which cannot
   tell 192 from 384 lines without a third number.
4. **`INK 8` and `9`** become plain colours in new screens (recommended), or keep their stock meanings, leaving two
   colours that `INK` cannot pick.
5. **512-wide drawing:** real pixels (recommended: sharp), or stock coordinates doubled (old programs fill the
   screen, but the extra detail is lost to `PLOT`).
6. **Sprites:** in, as above (recommended). Anything from "left out" wanted now?

## 10. Changes after the Opus review of step B (owner agreed all, 2026-11-30)
The review: `SCLD2_STEP_B_REVIEW.md`. The register details: `SCLD2_REGISTERS.md`. **None of this is built.**

1. **Modes 1 and 2: the second ROM keeps stock screen memory exactly as stock does,** holds the chip's watch
   meanwhile, and tells the chip what to draw. So `PEEK`, `SCREEN$`, `ATTR`, `POINT` and `COPY` read as on stock,
   and the chip need not write the processor's memory for BASIC. The chip still decides what is seen. **Modes 3-6**
   cannot be held in stock memory: there BASIC must ask the chip.
2. **The second ROM has a switch of its own,** set only by `*mode`.
3. **The ROM keeps the print position** for ordinary BASIC text, as stock does. The chip keeps it for program
   windows.
4. **A busy chip makes the processor wait;** nothing is dropped.
5. **Step B is done** when the test in section 8 passes (stock colour words only).
6. **If the HOME ROM has no room,** the second ROM may use a screen bank in slot 1, as a fallback only.

Improvements also agreed: the ROM has **its own register set**; a letter is **one command** with everything;
**`FLASH` is done by the chip's display;** **window 0 stays with the stock view** (built in B2). Left for step C: the
chip recognizing characters for `SCREEN$`.

**Open, to settle at the review before step C:** with change 1, stock memory knows only what the ROM or a program
wrote there. `*box` and `*copy` would not be seen by `POINT` in modes 1 and 2 unless the chip writes back (not
built) or those commands update stock memory. Also to test in B: anything that redraws from stock memory (moving
the view, say) brings back colour clash in what it redraws.

**Also agreed after the shared base and feasibility reviews** (`SCLD2_REGISTERS.md`, "Also agreed"): interrupts
survive chip waits; watch redraws are batched (up to about a frame behind); no write back; `BRIGHT` at 256 colours
picks 8-15; the screen bank is entered by hardware with a stock fallback; fewer messages per letter.
**To confirm at the review before step D** (the main session's suggestions, not decided): allow a wait on added
memory at 4x and 8x; video output as two lines per 2068 line; get a Pi 400 and measure; then choose an FPGA board.

