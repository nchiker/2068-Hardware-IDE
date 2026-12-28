# Owner check: what to run on the board

Two programs walk through the checks one at a time and end with a results screen. At each check: ENTER runs it, `s` skips it,
`q` shows the results; afterwards `r` does it again. From the results screen, type a check's number to redo it.
**Press keys only when the screen asks:** an early key can be lost. CAPS SHIFT + SPACE stops a program.
Both programs passed on the board (the owner, 2026-12-27, flash release build). Not tried on a Pi 400.

## Put the files on the card

Build: `node fpga/store/owner-check-build.mjs`. The files are in `out/owner-check/`.

| File | Goes to |
|---|---|
| `CHECK.TAP` | `FILES` |
| `CHECKLN.BAS` | `FILES` |
| `SPEED.TXT` | `ROMS/CLASSICX` and `ROMS/LEAPNEXT` (without it a set stays at 1x, not 8x) |

Either copy them with the card in the PC, or leave the card in the board, show the menu (hold S1 for 2 seconds) and run, in
the repository:

```
node tools/fpga-send.mjs out/owner-check/CHECK.TAP out/owner-check/CHECKLN.BAS --to FILES
node tools/fpga-send.mjs out/owner-check/SPEED.TXT --to ROMS/CLASSICX
node tools/fpga-send.mjs out/owner-check/SPEED.TXT --to ROMS/LEAPNEXT
```

(`--to FILES` is needed: without it a `.TAP` goes to `TAPES`.)

## Program 1: Classic + * commands (13 checks)

In the menu press the number of **Classic + * commands** (Shift stops the 30-second countdown first). Type, then ENTER:

    LOAD "c:check"

It starts by itself. Checks: speed, mode 1 drawing, mode 2 drawing, sprites, overlap (HIT), video DMA, lost writes (SC3),
RAM disk `m:`, `m:` after `NEW` (it asks you to type `NEW` and `LOAD "c:check"` again), two card files at once, card out
and in, new keys (USB keyboard), modes 3 to 6.

Check 13, modes 3 to 6, needs a bitstream with F-236 (in flash since 2026-12-28; not in the public download). For each of modes 3, 4, 5
and 6 it draws the mode 1 picture with stock `PRINT`, `PLOT`, `DRAW` and `CIRCLE` (the picture memory's three probe dots
are checked by the program), scrolls a listing, then `CLS` and a `FLASH BRIGHT` line; in mode 6 it shows a small view, moves
it and grows it back; then `*mode 0`. At the monitor: the text and drawing fill the picture, right colours, no missing
halves or stripes, `FLASH` flashes. Rehearsed in the lab with the video ROM off (as on the board): 0 dots wrong, PASS. The
check passed only in the lab; the card has not been written with this program.

## Program 2: LeapNext (10 checks)

In the menu press the number of **LeapNext (BASIC)**. Type each line, then ENTER. The empty ENTER after `LOADED` matters:
the first key there is swallowed.

    new
    load "c:checkln"
    (ENTER)
    run

Checks: speed, mode 4 printing and scrolling at 8x, sprites in mode 6 and in mode 5, overlap, moving sprites with HIT,
scrolling windows, RAM disk at 1x, sound and PLAY, new keys with Shift.

## What a program cannot do: by hand

1. **Power:** unplug the board and plug it in. The menu appears on the monitor and counts down.
2. **S1:** with a program running, hold S1 for 2 seconds. The menu comes back.
3. **Each ROM set** in the menu starts and shows its own start screen: Classic, Classic + * commands, Leap V2, LeapNext.
4. **Setup** (key `S` in the menu): change the wait, press ENTER, unplug and plug in. The new wait is used. Then change it
   back to what you had. Saving here has never been tried on a real card.
5. **Menu tape and cartridge:** press `T` in the menu, pick a tape, start Classic and type `LOAD ""`. Back in the menu, press
   `C` and pick the test cartridge; it starts by itself. (To take it out: `C`, then `N`.)
6. **A LeapNext program on `m:`** (passed by hand, the owner, 2026-12-27, as relayed by the LeapNext session; not to be redone) (straight after program 2, `checkln` still loaded), each line then ENTER:

       :ramdisk 64
       (ENTER)
       save "m:prog"
       (ENTER)
       new
       load "m:prog"
       (ENTER)

   Pass: `SAVED`, then `LOADED`, and the program is back. (`m:` is empty after power-off; that is meant.)

A ROM set cannot be put on `m:`: the menu loads sets from the card only, and `m:` is empty then.
The network is not checked (it needs a Pico 2 W).
