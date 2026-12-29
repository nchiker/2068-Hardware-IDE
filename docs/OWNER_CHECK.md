# Owner check: what to run on the board

Two programs walk through the checks one at a time and end with a results screen. At each check: ENTER runs it, `s` skips it,
`q` shows the results; afterwards `r` does it again. From the results screen, type a check's number to redo it.
**Press keys only when the screen asks:** an early key can be lost. CAPS SHIFT + SPACE stops a program.
Both programs passed on the board (the owner, 2026-12-27, flash release build). Not tried on a Pi 400.

## Mouse, border, lower-screen sprites (2026-12-29)

**Passed on the board (the owner, 2026-12-29);** the unplug and no-mouse checks were not tried, nor a Pi 400. From the repo folder.
Keep this order: unplugging the Tang loses a RAM load.

1. Tang on the computer's USB, hold S1 2 s for the menu, send both files:
   - `node tools/fpga-send.mjs demos/mouse.tap --as MOUSE.TAP`
   - `node tools/fpga-send.mjs roms/commands.bin --to ROMS/CLASSICX --as BANKS.BIN`
2. Unplug the Tang. Take the wires off the Pico. Hold BOOTSEL (Zero: BOOT) while plugging the Pico into the computer, copy
   **one** file to `RPI-RP2`, unplug:
   - full-size Pico: `out/pico/rpipico-mouse/pico_bridge.ino.uf2`
   - loose RP2040-Zero: `out/pico/zero-mouse/pico_bridge.ino.uf2`
3. With both boards unplugged, wire 5V to 5V, GND to GND, GP0 to Tang pin 71 (network wires may stay). Keyboard and mouse
   go into the Pico through a combined wireless receiver, or a USB 2.0 hub.
4. Plug in the Tang, then load (RAM only; lost at power-off):
   `~/Applications/oss-cad-suite/bin/openFPGALoader -b tangnano20k out/board-session/mouse-release.fs`
5. In the menu press `T` before the 30 s countdown ends (SPACE pages the list), pick MOUSE. It says `Tape MOUSE: 0, then LOAD`:
   **ignore the 0** and press the number of CLASSIC + * COMMANDS (0 is plain Classic, with no SCLD 2).
6. Type `*speed 1`, then `LOAD ""` (`J`, `"`, `"`, ENTER).
7. Check:
   - Hub with a separate mouse, mouse out at the start: "NO MOUSE: plug one in.", ports 255. Plug in: the arrow appears in
     the middle. Unplug: the message returns. Plug back: no jump.
   - Combined receiver: the mouse is there from the start, so expect the arrow at once; skip the unplug checks.
   - Move it everywhere, including the bottom two text rows. Judge the speed.
   - Left button: the border takes the next of seven colours and the number matches. Holding right turns that colour.
   - Keep moving and press SPACE: speed test, about 16 frames at 1x (about 2 at 8x). The pointer hides during it. SPACE
     again ends with `MOUSE DEMO DONE`, `9 STOP statement`.
8. At BASIC, type while moving the mouse: no key sticks or is lost. The ports:
   `P`, then for each `IN`: Alt once and Ctrl+I, then the number: `PRINT IN 64479, IN 65503, IN 64223`.
   No mouse: 255 255 255. Mouse not moved: 254 254 255 (the third on the next line).

The mouse build is in flash since the check passed. Going back: write `out/board-session/watch2-release.fs` to flash. Old keys-only Pico file:
`out/pico/release/pico_bridge.ino.uf2`. If no mouse is seen, the Pico's debug text (GP4, 115200) says what mounted.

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

Check 13, modes 3 to 6, needs a bitstream with F-236 (in flash and in the public download since 2026-12-28). For each of modes 3, 4, 5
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
