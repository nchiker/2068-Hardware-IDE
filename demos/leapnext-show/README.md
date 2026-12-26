# LEAPSHOW

A showcase written in LeapNext BASIC for the TS2068 FPGA machine: nine parts, each one `PROC`, each with a caption
naming the statements it uses. Original code, art and music; two photographs (NASA, and one of a TS2068 from timexsinclair.com). 689 lines, 20K. No machine code.
**Parts 1, 8 and 10 use picture modes 5 and 6 (512 x 384): they need a board build with those modes.** The public download's
build of 2026-12-25 does not have them; on the board this version has not been tried.

## Run it on the board

1. Copy `LEAPSHOW.BAS`, `EARTH.TAP`, `EARTH.PAL` and `TS2068.TAP` from `demos/leapnext-show/` into the SD card's `FILES` folder.
   Keep the names. Without the two `EARTH` files part 8 only says to copy them.
2. The card's `ROMS/LEAPNEXT` must hold LeapNext build `925600560c4b` or later (it is in the card download),
   and `ROMS/LEAPNEXT/SPEED.TXT` should hold `8`.
3. Start the LEAPNEXT set and type:

       load "leapshow"    ENTER
       ENTER              (clears the LOADED screen; without this the next key you type is lost)
       run                ENTER

"Getting ready" takes about 11 seconds in the lab at 8x (sine table, a bolder font, the 3-D positions). Then it loops.

| Key | Does |
|---|---|
| any key | next part (during a part's opening drawing, it takes effect when the drawing ends) |
| Esc (BREAK) | stops. Press ENTER, and the editor is back; `list` shows the program, `run` starts it again |

## Parts (lab, 8x, LeapNext build 925600560c4b)

| # | Shows | Statements | Length | Picture changes a second |
|---|---|---|---|---|
| 1 | Neon LEAPNEXT title, sunset, moving floor, twinkling stars | `PALETTE` `LINE` `PLOT` `RND` `SELECT` | 24 s | 59 |
| 2 | String art, two patterns, colours turning | `LINE` `SIN` `PALETTE` | 10 s | 60 |
| 3 | Tunnel of rings | `FRAME` `PALETTE` | 12 s | 60 |
| 4 | 32 bouncing shaded balls, then 24 on a curve | `GRAB` `SPRITE` `MOVE` | 24 s | 60, then 34 on the curve |
| 5 | Turning wire icosahedron | `PICTURE` `FLIP` `LINE` | 18 s | 15 |
| 6 | Mountains, lake and moon scrolling, birds | `CAMERA` `SPRITE` | 22 s | 60 |
| 7 | Three windows and a moving strip; this program's own source read from the card | `WINDOW` `WINDOW PAN` `OPEN` `FLINE$` `FONT` | 24 s | 53 (mode 4) |
| 8 | A photograph, the Apollo 17 "Blue Marble": 512 x 384 in 256 colours, brought in brightest colours first | `LOAD ... PICTURE` `PICTURE` `PALETTE` `OPEN` `VAL` | about 15 s | 60 while it appears, then still |
| 10 | A colour photograph of the TS2068 itself, 512 x 384 in 256 colours (shown between parts 8 and 9) | `LOAD ... PICTURE` `PICTURE` | 10 s | still |
| 9 | LIST ME end card | `CALL` `PALETTE` | 12 s | 50 |

A round is just under 3 minutes. Three tunes in three voices play on the second sound chip (`PLAY`).

At 4x everything still runs ("getting ready" 22 s; part 5 8, the curve 17, part 7 38, part 2 lasts 18 s). At 1x it
runs but is slow ("getting ready" 89 s; part 5 2 a second). The parts are timed by `FRAMES()`.

## The photograph

"View of the Earth seen by the Apollo 17 crew traveling toward the moon", AS17-148-22727, 7 December 1972.
**Credit: NASA.**

- Page: https://images.nasa.gov/details/as17-148-22727
- File used: https://images-assets.nasa.gov/image/as17-148-22727/as17-148-22727~orig.jpg (4579 x 4579, SHA-256
  `cb4c3d2da98ee72130ebfd2ea472fc84ede6726002c2a8c9cabd86e4deea9f0f`), fetched 2026-12-25.
- Terms: https://www.nasa.gov/nasa-brand-center/images-and-media/ says NASA images "generally are not subject to
  copyright in the United States", may be used factually without asking where no endorsement is implied, and NASA
  should be acknowledged. The record names no other copyright holder.

The source photograph is not kept here. To make the two files again (needs ffmpeg):

    node demos/leapnext-show/photo.mjs /path/to/as17-148-22727~orig.jpg

It cuts to 4:3 round the globe, scales to 512 x 384, chooses 224 colours of the machine's 24-bit palette for this
picture, dithers (Floyd-Steinberg), and writes `EARTH.TAP` in the format of LeapNext's `SAVE ... PICTURE` with mode 6.
`EARTH.PAL` is the same colours as text. `LOAD "earth" PICTURE` alone also shows it.

The lab loads the picture in 0.2 s at 8x (0.8 s at 1x). The lab does not model the SD card's speed: the time on the
board is not known.

## The photograph of the TS2068

From **timexsinclair.com**, used with the permission of its owner, **David Anderson** (as told by this project's owner,
2026-12-26): https://www.timexsinclair.com/wp-content/uploads/images/timex/ts2068-1024x512.jpg (SHA-256
`58073eec27e1a77ca2070df18332a33256701cd216b4073bfd1e3d460e419b16`). The permission is for this project: the picture is **not** under the project's licence and
is not free to reuse elsewhere. `TS2068.TAP` is made from it: padded to 4:3 with its own background, scaled to 512 x 384,
reduced to 224 colours, dithered. The credit is on screen.

    ffmpeg -i ts2068-1024x512.jpg -vf "pad=1024:768:0:128,fillborders=top=128:bottom=128:mode=smear" padded.jpg
    node demos/leapnext-show/photo.mjs padded.jpg ts2068

## Change it

`show-src.bas` is the readable source. Edit it, then:

    node demos/leapnext-show/build.mjs     # checks line lengths and tune lengths, writes LEAPSHOW.BAS
    node demos/leapnext-show/verify.mjs    # loads it with the keys above in the lab, saves pictures to shots/
    node demos/leapnext-show/verify.mjs --skip          # a key in every part
    node demos/leapnext-show/verify.mjs --break 6       # Esc in part 6, then run again

It can also be edited on the machine: `list`, change a line, `run`. `save "leapshow"` writes it back.
The program `POKE`s the part number to 31000 (for the check) and keeps its font at 30000-30767.

## Limits, and what has not been tried

- The owner ran this demo on the board on 2026-12-25 and said it looks good. **All figures below are from the JavaScript lab**; nothing was measured on the board. Not tried on a Pi 400.
- The picture-change figures count frames in which the picture differed, not loop passes. On the board they may be
  lower: its drawing and text timing differ from the lab's (mode 4 window scrolling in part 7 most of all).
- Whether many `PALETTE` writes during the display show any tearing on the monitor is not known.
- `FILL`, `HIT`, modes 5 and 6 and `MEMCOPY` to video memory are not used.
