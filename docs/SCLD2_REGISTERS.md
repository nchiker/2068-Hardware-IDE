# SCLD 2 register list (version 2)

**AGREED by the owner, 2026-11-30.** `*box` and `*copy` count from the bottom left, like `PLOT`. **Built (`core/scld2.js`, step A):** `$40-$44` with modes 0-2, `$45` bit 0 (watch), `$58-$5A`; unbuilt registers and bits
read 0, though `$40` already reads 2. The rest is not built. Nothing is designed in an FPGA. Not tried on a Pi 400. The plan is
`SCLD2_PLAN.md`. Registers are reached through ports `$27`/`$2F` (`HARDWARE_CONTROL.md`); part bit 1 of `$04`.

## General rules
- Reset (and the `$0D31` watch for `NEW`) gives the values in the "Reset" columns. Picture memory is kept.
- Unused registers and spare bytes read 0 and ignore writes. Software writes 0 to spare bytes and bits.
- A **data** register steps its index after each read or write, so `OTIR` and `INIR` work.
- Two-byte values are low byte first. Positions are two's complement, so they can be negative.
- All screen positions count from the **top left**. BASIC's bottom-left origin is the ROM's job to convert.
- With the new registers at reset, the chip behaves as version 1 does (the existing demos). The one visible
  difference is the version number.
- **Interrupt code** may use the palette, shown picture, view, sprites and frame registers, putting back any index
  it moves. It must **not** use commands, windows or parameters: the main program may be half way through them.
  (The palette's red/green/blue position cannot be saved, as today: only one of the two should set the palette.)

## Map
| Registers | For |
|---|---|
| `$40-$44` | identity, mode, palette (built) |
| `$45-$4F` | stock link, pictures, video memory |
| `$50-$57` | tell and ask: parameters, commands, answers |
| `$58-$5F` | windows and the stock view |
| `$60-$64` | sprites |
| `$65-$67` | frame and line |
| `$68-$6B` | view offset |
| `$6C-$6F` | kept: old-screen upgrades (own palette, replacement shapes) |
| `$70-$7F` | free (tile maps, copper, line interrupt, layers would go here) |

## Identity, mode, palette
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$40` | R | version, `2` | |
| `$41` | R/W | mode 0-6 (table below). Others read back as 0. A write stops the engine, resets all windows and the stock view's place, and sets the view offset to 0. It does **not** clear a picture | 0 |
| `$42` | R/W | palette entry | 0 |
| `$43` | R/W | red, green, blue of that entry in turn, then the next entry | stock 0-15; n from 16 as RRRGGGBB |
| `$44` | R | banks seen at `$E0-$E5`, `6` | |

| Mode | Size | Colours | Text cells | Bytes a line | Picture |
|---|---|---|---|---|---|
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 | 128 / 256 | 24K / 48K |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 | 256 / 512 | 48K / 96K |
| 5 / 6 | 512 x 384 | 16 / 256 | 64 x 48 | 256 / 512 | 96K / 192K |

Lines follow one another from the top. In 16 colours the left pixel is the high half of the byte.

## Stock link, pictures, video memory
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$45` | R/W | bit 0: **watch** (stock screen writes are drawn in the stock view). bit 1: **write back** (see "Stock view") | 0 |
| `$46` | R/W | picture shown, 0 or 1. Takes effect at the next frame; reads the value asked for | 0 |
| `$47` | R/W | picture drawn on, by commands and the stock view, 0 or 1 | 0 |
| `$48` | R/W | which video memory bank appears at `$E0` (0-58); `$E1-$E5` show the next five | 0 |
| `$49` | R | video memory in 8K banks, `64` (512K) | |
| `$4A-$4F` | | free | |

| Video memory banks | Use |
|---|---|
| 0-23 | picture 0 |
| 24-47 | picture 1 |
| 48-55 | 256 sprite shapes, 256 bytes each (16 lines of 16, a byte a pixel) |
| 56-63 | kept: fonts and replacement shapes |

`$48` does not follow `$47`. At reset `$E0-$E5` are the start of picture 0, as in version 1.

## Tell and ask
| Reg | R/W | Meaning |
|---|---|---|
| `$50` | R/W | parameter index, 0-31 |
| `$51` | R/W | parameter data |
| `$52` | W | command or question number |
| `$52` | R | status: bit 7 busy; bit 6 window full; bit 0 last command refused |
| `$53` | R/W | selected window, 0-7. All commands and most questions use it |
| `$56` | R/W | answer index |
| `$57` | R | answer data |

**How to use:** wait until not busy; set parameters; write the command; for a question, wait until not busy, then
read the answer (its index is set to 0). Parameters keep their values, so send only what changed.
While busy, writes to parameters, `$47`, `$53`, window records and `$52` are ignored, except command 0. (A write to
`$41` is not ignored: it stops the engine.) A command refused (unknown, or in mode 0) draws nothing and sets bit 0.

### Parameters
| Bytes | Name |
|---|---|
| 0-1, 2-3 | x, y |
| 4-5, 6-7 | width, height |
| 8-9, 10-11 | to-x, to-y |
| 12 | see-through colour for copy |
| 13 | rows to scroll |
| 14 | copy from: bit 0 picture number, bit 7 "use it" (0 = from the drawn picture) |
| 15 | spare |
| 16-23 | the 8 pattern bytes of a letter |
| 24-31 | spare |

**Positions are inside the selected window,** from its top left, and drawing is clipped to it. Pixels for drawing,
cells for text. Colours and `INVERSE`/`OVER` come from the window.

### Commands
| No. | Does |
|---|---|
| 0 | stop the engine |
| 1 | clear the window to paper; cursor to 0, 0 |
| 2 | scroll the window up by "rows" cells; the bottom is cleared to paper. Clears "window full" |
| 3 | letter: draw the pattern at the window's cursor, then move it on, wrapping at the window's right edge. Past the bottom: if the window scrolls by itself, it does; otherwise "window full", and further letters are refused until the cursor is moved or the window scrolled or cleared |
| 4 | filled box x, y, width, height |
| 5 | copy that box to to-x, to-y; overlaps come out right |
| 6 | the same, skipping pixels of the see-through colour |
| 7 | line from x, y to to-x, to-y (which pixels: fixed at build, need not match stock `DRAW`) |
| 8 | one point at x, y |
| 9 | redraw the whole stock view from stock memory (ignores the window) |

Copy reads only inside the window; what would come from outside is not drawn. With "copy from", the same window
area of that picture is the source.

### Questions
| No. | Asks (parameters) | Answer bytes |
|---|---|---|
| `$80` | point (x, y) | set (0/1: not the cell's paper colour), colour, inside window (0/1) |
| `$81` | cell (x = column, y = row) | 8 bytes: one bit a pixel, set = not paper; then ink, paper, flags |
| `$82` | screen | width (2), height (2), columns, rows, colours (2), pictures |
| `$83` | sprite touches since last asked | 8 bytes: bit n = sprite n touched a sprite; 8 bytes: bit n = sprite n touched background. Then cleared |
| `$84` | do two sprites overlap now (x = one, y = the other) | 0 or 1 |

- With `$81`, BASIC finds the character for `SCREEN$` by matching the 8 bytes against its letters, user graphics
  rules included, as stock does. `ATTR` is made from ink, paper and flags.
- **Cell records:** for every 8x8 cell of both pictures: ink, paper, flags (`BRIGHT`, `FLASH`). Drawing in a cell
  sets them to the colours used; clear sets them all. At most 6,144 records, 3 bytes each: 18K. Whether they sit
  in chip memory or video memory is not decided. **Direct writes to video memory do not update them.**

## Windows
A window is an **area of the picture** with its own cursor, colours, scrolling and clipping. Nothing is saved
underneath: where windows overlap, the latest drawing stays. Windows are placed on whole cells.

| Reg | R/W | Meaning |
|---|---|---|
| `$54` | R/W | window record index, 0-15 |
| `$55` | R/W | window record data, of the window chosen by `$53` |

| Byte | Meaning | Reset |
|---|---|---|
| 0, 1 | left column, top row | 0, 0 |
| 2, 3 | width, height in cells (cut to the screen; 0 = nothing is drawn) | whole screen |
| 4, 5 | cursor column, row | 0, 0 |
| 6, 7 | ink, paper (16 colours use the low 4 bits) | 0, 7 |
| 8 | flags: 0 `INVERSE`, 1 `OVER`, 2 `BRIGHT` (record only), 3 `FLASH` (record only), 4 scrolls by itself | 0 |
| 9-15 | spare: kept for letter width, height and font | 0 |

The chip gives no window a special job. **A BASIC convention:** window 0 is the main screen, window 1 the lower
lines; `*window` offers 2-7 to programs.

## Stock view
Where the old 256 x 192 screen appears, and how big. It is not one of the eight windows.

| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$58`, `$59` | R/W | left column, top row of the view | 0, 0 |
| `$5A` | R/W | bit 0: double across; bit 1: double down | 0 |
| `$5B-$5F` | | free | |

- With watch on, a stock bitmap write redraws its 8 pixels and an attribute write its cell, in the drawn picture,
  clipped to the screen, using the fixed stock colours' palette entries 0-15, `BRIGHT` and `FLASH` as stock.
- **A change of the view's place or size,** turning watch on, or a mode written while watching, redraws it. Old
  pixels elsewhere stay.
- A change of `FLASH` phase redraws the flashing cells in the picture.
- **Write back:** when a command draws inside the view, the chip updates stock memory (bit set = not paper;
  attribute = nearest stock colours). These writes are not drawn again. **Only at normal size:** a doubled view
  cannot hold finer drawing, so there write back does nothing.
- Writing video memory through `$E0-$E5` is never written back.
- Watch uses the stock screen at 16384 in its ordinary layout. Other stock video modes are not followed.

Because the view uses palette entries 0-15, `*palette` on those changes the old screen too. Its own palette is a
later addition (`$6C-$6F`).

## Sprites
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$60` | R/W | sprite number, 0-63 | 0 |
| `$61` | R/W | its 8-byte record in turn, then the next sprite | |
| `$62` | R/W | see-through colour in shapes | 0 |
| `$63` | R/W | background colour, for "touched background" | 0 |
| `$64` | R/W | bit 0: sprites shown | 0 |

| Record byte | Meaning |
|---|---|
| 0-1, 2-3 | x, y on the screen (not a window) |
| 4 | shape, 0-255 |
| 5 | flags: 0 visible, 1 mirrored, 2 upside down |
| 6-7 | spare |

- Reset clears all records. Sprites lie over the picture, are not part of it, and do not move with the view.
  A lower number is on top. At most 16 are drawn on one line; the lowest numbers win.
- In 16-colour modes sprites still use all 256 palette entries.
- **Touches** are noticed as the picture is displayed: two drawn, non-see-through sprite pixels in one place; or
  one over a picture pixel that is not the background colour. A sprite left out by the 16 limit, or off screen,
  touches nothing. Question `$84` compares shapes and places whether displayed or not.

## Frame, line, view
| Reg | R/W | Meaning | Reset |
|---|---|---|---|
| `$65` | R | frames since reset, 0-255, wrapping | 0 |
| `$66`, `$67` | R | current line of the 262; reading `$66` holds `$67` to match. Which number is the first picture line is fixed at build | |
| `$68-$69` | R/W | view x offset | 0 |
| `$6A-$6B` | R/W | view y offset | 0 |

The view offset says which picture pixel is at the top left, wrapping; it takes effect at the next frame, after
both bytes of a value are written (high byte last). It moves the whole picture, windows and stock view included.

## Not settled by this list
Engine speed (the plan proposes 28 million pixels a second filling, 14 million copying), the order of engine,
watch and processor writes that meet (not promised), memory sharing, video output, FPGA size and Pi 400 speed.
