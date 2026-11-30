# Leap V2 routines for our stock-compatible ROM (research, 2026-11-29)

Rule: BASIC must respond as in stock. Leap source: `~/2068-Leap`. Stock labels: `out/rom-disasm/movable/home.inc`.
**Measured** = run here. **Read** = from source or docs. **Guess** = marked.

## Bottom line
- **No Leap V2 routine can be dropped in unchanged.** Two give a real speed gain after adaptation: the scroll
  copy method and the line loop. Both are bigger than what they replace. Stock HOME has only 36 free bytes.
- **Leap's maths is not a worthwhile swap** (measured): little or no speed gain, and add/subtract differ.
- Leap's speed claims ("multiply five times faster", `SQR`, `SIN`, scroll) compare Leap with **older Leap**,
  not with stock.
- `~/2068-rom-benchmarks` (2026-09-15) compares whole BASICs: different sizes, single runs, an older Leap. It says
  nothing about single routines. Its own report says not to treat it as rigorous.

## How it was measured
Routine source was copied out of Leap, assembled alone with sjasmplus at `$9000`, and run in `core/` beside the
stock routine in the booted stock ROM. T-states are **uncontended** (real screen writes wait longer). Leap's
paging, call and error code are left out. Scripts are temporary (session scratchpad), not part of the project.

## Rank 1: worth trying first

### A. Screen scroll: the copy method
- Leap `kernel/graphics/graphics.asm` `GFX_SCROLL_OUTPUT_UP`. Stock `SCRL1` / `SCRLB` (`$0939`).
- What: unrolled `LDI`, 16 per pass, one screen third and scanline at a time. Stock uses `LDIR` (21 T a byte
  against 16).
- **Measured** (copy only, no bottom-line clear): stock 143,009 T, Leap 115,448 T: 19% less. Rows 0-22 bitmap
  bytes were identical on a patterned screen. Attributes were not compared.
- Size: Leap 100 bytes (includes its attribute copy); stock `$0939-$097D` is 68.
- Different: Leap always scrolls the whole screen. Stock scrolls `B` lines (lower screen too), then clears with
  its own colours; `scroll?` logic is outside this part. Leap also calls `GFX_SPRITE_INVALIDATE` and its own
  row clear. Interrupt timing is unaffected by the method (guess: no `DI` or stack tricks in it).
- So: **take the idea, keep stock's `B`-line loop.** The gain with a variable count is not measured. On real
  hardware contention should lower the percentage (guess).

## Rank 2: possible with adaptation

### B. Line drawing
- Leap `graphics.asm` `GFX_LINE`, `LINE_XSTEP`, `LINE_YSTEP`, `LINE_ATTR`, `LINE_DELTA`, `GFX_PIXEL_AT`.
  Stock `DRAWLN` (`$2813`), which calls `PLOTBC` (`$263E`) for every pixel.
- What: steps the screen address and bit mask along; writes colour once per cell, not once per pixel.
- **Measured**, six up-and-right lines plus one vertical (T, stock / Leap): 200x0 130,982 / 45,001;
  200x100 132,082 / 57,031; 100x100 66,564 / 33,617; 37x150 98,336 / 41,825; 1x170 102,700 / 44,128;
  255x3 167,064 / 57,377; 0x170 101,227 / 44,057. That is 2.0 to 2.9 times faster.
- Pixels: in all seven, one pixel differed. Expected: Leap draws both ends; stock skips the start (the count
  fits, the position was not checked). The error-term rule is the same by reading. Other directions: not run.
- Size: about 261 bytes with `GFX_PIXEL_AT` (220 without). Stock `DRAWLN` area is about 68 bytes; `PLOTBC`
  (34) must stay for `PLOT`.
- Assumes: `GFX_LINE_X0..ATTR/OVER` cells, y counted from the top, `GFX_MODE`, `EXX` registers free
  (stock keeps the calculator pointer in `H'L'`: must be saved).
- Different, all must be rebuilt: one fixed attribute byte (stock uses `ATTR_T`, `MASK_T`, `PFLAG`: `INK 8/9`,
  `PAPER`, `FLASH`, `BRIGHT`); no `INVERSE` (stock's two flags give set, XOR, reset, unchanged); Leap clips,
  stock stops with `B Integer out of range` and leaves the part drawn; top limit is 175, not 191; stock updates
  `COORDS` at every pixel; line speed changes program timing.
- The measured gain will shrink once stock's colour and pixel rules are added (guess, size unknown).
- Stock `CIRCLE` and curved `DRAW` use `DRAWLN` (read: arc code), so they would gain too (amount not measured).

### C. Float multiply and divide (low value)
- Leap `rom/exrom_calc.asm` `FUNPK`, `FMUL`, `FDIV`, `CALC_ARITH_END`. Stock `FP_TIMES` (`$3489`),
  `FP_DIVIDE` (`$356E`).
- **Measured**, 2,000 random pairs each, exponents within about 2^-12..2^12:

| Operation | Different values | Different bytes | Average T stock / Leap |
|---|---|---|---|
| multiply, floats | 0 | 0 | 5,080 / 4,749 |
| divide, floats | 0 | 0 | 6,840 / 7,400 |
| multiply, small integers | 0 | 1,987 | 1,477 / 5,360 |
| divide, small integers (1,996) | 0 | 0 | 7,521 / 8,427 |

- Only possible use: Leap's multiply loop for the float path only (7% faster). Overflow, underflow, extreme
  exponents and known stock quirks were not tested, so equality is shown only for this sample.
- Different: Leap always returns float form (changes variable bytes seen by `PEEK`, and later integer speed);
  errors are Leap codes, not report 6; uses `CALC_*` cells (stock RAM has no room reserved for them) and `EXX`.
- Size: Leap's unpack, add, subtract, multiply, divide and round are about 640 bytes. Stock `$339C-$35D3` is
  567, without some shared helpers, so the two are not directly comparable.

### D. Tape block send and receive (reason: licence, not speed)
- Leap `kernel/storage/tapeblock.asm` `TAPE_SEND_BLOCK`, `TAPE_RECV_BLOCK`. Stock EXROM `W_TAPE`, `R_TAPE`.
- What: clean-room code (read, `NOTICE.md`), so it could replace Timex-owned code. No speed or size gain claimed
  or measured. Leap's pulse lengths are the usual 2168/667/735/855/1710 T (read).
- Check first: its delay counts against the TS2068 clock and stock's real pulse widths; `BREAK` and report
  codes; border stripe colours; `PORT_FE_SHADOW` against stock `BORDCR`; flags and registers on exit; programs
  that call the stock entry points; the fixed-address EXROM RAM block. Leap docs: emulator only, no real tape.
- Leap's `SAVE`/`LOAD` layer and header (`storage.asm`) are its own format: **not suitable**.

## Rank 3: not suitable

| Leap (file: label) | Stock | Why not |
|---|---|---|
| `exrom_calc.asm`: `FADD`, `FSUB` | `FP_ADD` `$33D3`, `FP_SUB` | Measured: 129 of 2,000 float sums differ in the last byte. 2,187 T against 2,033. Small integers: same values in 2,000, but float form and 3,015 T against 255 |
| `exrom_calc.asm`: dispatcher, `CALC_TABLE` | `UNKNOWN` (`RST $28`) | Few literals, 8-slot stack, no `EXX` design; BASIC and machine code need stock's calculator |
| `exrom_v2_float_fn.asm`: `SIN`/`COS`/`TAN`; `SQR` | `FP_SIN` etc., `FP_ROOT` | Leap works in degrees with its own series. Stock `SQR` is `x^.5` (7 bytes); a new method would change last digits (guess) |
| `exrom_format.asm`: `BASIC_FLOAT_TO_STRING_EXROM` | `OUTPUT` (`$31A1`) | Four fixed decimals; stock prints up to 8 significant digits and E form (read) |
| `math.asm`: `MATH_UMUL16`, `MATH_UDIV16`, `MATH_SQRT16` | `MULT` and calculator | Truncate, no overflow signal; divide by 0 gives 0 |
| `math.asm`: `MATH_RND16` | `RND` code | Xorshift: different sequence, so `RANDOMIZE n` programs change |
| `graphics.asm`: `GFX_PUTCHAR`, `GFX_PRINT_STRING` | `SENDTV` path | No `OVER`, `INVERSE`, colours, tokens or streams; Leap font. "510 T a character" is not a like-for-like stock figure |
| `graphics.asm`: `GFX_CLS`, `GFX_CLEAR_ROW` | `CLS`, `CLS_B` | Fixed colours and layout. The unrolling idea in A may apply (not measured) |
| `ext_v2_shapes_module.asm`: circle, fill | `CIRCLE` | Integer circle, so different pixels from stock's arcs (guess, not compared). Stock has no fill |
| `interrupt.asm` `KBD_ISR_TICK`, `io.asm` | `K_SCAN`, `UPD_K` | One-key tracking, no stock `KSTATE` rollover. "1,993 to 190 T" is against old Leap |
| `memory.asm`: `MEM_FILL`, `MEM_SHIFT_UP/DOWN` | `INSERT`, `DELREC` | Plain `LDIR`/`LDDR`, no pointer fix-up: no gain |
| `bank.asm`: `BANK_PAGE_EXROM_IN/OUT` | EXROM bank services | Leap's fixed chunk and counter; stock's service table is an interface |
| `sound.asm` `SOUND_BEEP`; `v2_ay_beep.asm` | `BEEP` (`$0436`) | Different pitch loop; AY version uses another sound chip |
| `exrom_sound.asm`: `SOUND_EXROM` | `SOUND` (`$2128`, 45 bytes) | One pair only; stock accepts a list |
| `exrom_printer.asm`, `printer_raster.asm` | `K_DUMP`, `K_LPR` | No shown gain; see licence note |
| `exrom_ulaplus.asm` | none | A new feature with Leap's parser, not a replacement. `OUT` already works. About 60 source lines; port writes are easy to rewrite |
| Sprites, video modes, editor, compiler, VM | none, or stock's editor | New behaviour or Leap data layouts |

## Licences and origin (read, not independently audited)
- Leap: MIT, owner's copyright. `patches/` (GPL emulator patches) is not ROM code. If code is taken, add it to
  `CREDITS.md`.
- `NOTICE.md`: three parts were once derived from the Sinclair/Timex ROM (tape block I/O, block-graphics builder,
  calculator dispatcher and exchange) and were replaced in `v2.1.0-emu.1`. **Take nothing from older tags or git
  history.** The dispatcher rewrite was **not** a separated clean-room job; its number format and literal values
  match stock on purpose. Tape code is described as clean-room, from a signal specification.
- `tools/check_provenance.py` fails on any run of 12 or more bytes shared with the stock ROMs. That finds
  copying, not rewritten derivation. Not run here.
- A, C and D: the scroll was written for Leap; float arithmetic and tape come from Leap-C (owner's, MIT).
- B: the line loop came from 2068-Forth v2.0 through Leap-C (D25). 2068-Forth's licence file is MIT, same owner.
  The line code's history inside 2068-Forth was not traced.
- Printer code: ported from 2068-Forth and **checked against a verbatim stock ROM listing** (its file header).
  Review it before any reuse.
- Putting Leap code in a stock-derived ROM does not clear Timex's rights on the rest (`STATUS.md`).

## Suggested next steps
1. Scroll: unroll the copies inside stock's `SCRL`, find room, measure with contention, compare the screens.
2. Room first: the faster routines cost bytes. EXROM (88 free) is no help to these without bank-call work.
3. Line: before porting, try a smaller change to stock (colour only on a cell change) and measure it (idea, untested;
   check `COORDS`, `INK 9` and reports).
4. Leave the maths alone. Any change must pass the comparison tests (`ROM_TESTS_DESIGN.md`) plus bit-exact
   screen and variable cases for every direction, `OVER`, `INVERSE`, colours and off-screen errors.
