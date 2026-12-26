# AFTERGLOW

A six-part demo for the TS2068 FPGA machine. Original code, art and music, all made by the scripts here.

## Run it on the board

1. Copy `demos/wow/WOW.TAP` into the SD card's `FILES` folder, named `WOW.TAP`.
2. Start the board with the CLASSIC + * COMMANDS set.
3. Press J (LOAD), type `"c:wow"` with the quotes, press ENTER.

The program sets the CPU to 8x itself. It loops until you leave it.

| Key | What it does |
|---|---|
| Q, or Esc (CAPS SHIFT + SPACE) | leaves the demo: "0 OK" at the BASIC prompt |
| any other key | skips to the next part |

The exit keys are shown for the first six seconds. After leaving, BASIC is as it was: its screen memory and system variables,
the palette, the stock picture, no sprites, silence, the CPU speed you had. The screen is cleared to black on white and
RAMTOP is 65367. The demo keeps BASIC's 8K at $4000 and the palette in added memory banks 55 and 56 while it runs, and uses
banks 8-54 and 60 up, so anything you had put in those banks is lost. To run it again, LOAD it again.

## Parts (in the lab)

| # | On screen | Length | Pictures a second | Busiest frame |
|---|---|---|---|---|
| 1 | 3D starfield into warp, chrome logo by palette cycling | 14 s | 60 | 0.74 |
| 2 | Copper bars by palette, sine scroller with reflection | 35 s | 60 | 0.78 |
| 3 | Bouncing checkered ball: 25 sprites, a 25-sprite shadow, spin by palette, grid wall and floor, a thump | 25 s | 60 | 0.24 |
| 4 | 36 shaded vector balls changing shape over a checker floor and sunset | 25 s | 60 | 0.79 |
| 5 | Lit, filled icosahedron in the 512 wide mode, 16 orbiting sparks | 25 s | 30, even | 1.84 of its 2 |
| 6 | Palette plasma with camera sway and sprite lettering | 20 s | 60 | 0.26 |

Six AY voices (bass, arpeggio, drums, lead with vibrato, echo, pad) play throughout.

## Build and check

    node demos/wow/build.mjs            # needs sjasmplus; writes WOW.TAP
    node demos/wow/verify.mjs           # loads it by the keys above in the lab, saves pictures to shots/
    node demos/wow/verify.mjs --full    # also plays every part to its end and checks the loop
    node demos/wow/exit.mjs             # leaves with Q and Esc, then PRINT 2+2, loads again and leaves again

Source: `wow.asm`, `player.inc` (music), `build.mjs` (tables and tape), `art.mjs` (font, logo, balls, the grid), `music.mjs` (song),
`lab.mjs` (shared by the checks). The program has 157 bytes left below $C000.

## On the board, and not checked

The owner ran it on the board on 2026-12-25 and said it looks good. **The figures above are from the JavaScript lab;**
nothing was measured on the board. Not tried on a Pi 400.

- In part 5, short rows are slower on the board than in the lab, so it may drop below 30 pictures a second.
- Load time from the card is not measured.
- In part 4, 2 frames in 1400 put 17 sprites on one line (the limit is 16), so one ball loses a few lines.
