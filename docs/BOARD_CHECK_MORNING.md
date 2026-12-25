# Board check: the merged build (written 2026-12-25)

For the owner at the monitor, in this order. Nothing here has been rehearsed with these exact keys, on the board or
in the lab, and nothing has been tried on a Pi 400. If a step fails, note what you saw and go on. A fault that also
shows in the lab with the same ROM goes to the ROM's project; one that shows only on the board is ours.

## Get ready (PC)
1. Bitstream: the release build of the merged work (it takes everything from the card, nothing from the PC):
   `openFPGALoader -b tangnano20k /home/charlie.day/Projects/2068-Hardware-IDE/out/board-session/morning-release.fs`
2. Card (FAT32). Lay it out into an empty folder, then copy `ROMS`, and `FILES` if the card has none, to the card:
   `node tools/fpga-card.mjs DIR --leapnext`
   `--leapnext` takes `~/Projects/LeapNext/out/build`. **Use instead LeapNext's font build `925600560c4b`** (drawing, the
   storage wait fix, `CAT`, `FONT`; its own full run passed): its files are in `out/board-session/leapnext-font/`
   (untracked; banks sha256 `3fc228cb...`). It is not merged in LeapNext. The copy in `roms/` is older and does not
   use the board's drawing commands. Claude prepares the card folder with these files.
3. On the card, make a folder `TAPES` and copy in `demos/chips.tap`, `demos/scld2-sprites.tap`,
   `demos/scld2-flip.tap` and `demos/scld2-picture.tap`.
4. USB keyboard on the Pico. Esc is BREAK. Hold the board's S1 button for 2 seconds for the menu.

**To start a tape:** in the menu press `T`, then the tape's number (SPACE for more). Start the set named in the
step, type `LOAD ""` and ENTER (on the Classic ROMs: `J`, `"`, `"`, ENTER). The tape plays by itself. If the
program does not start by itself, type `RUN`.

**The card folder is already laid out** (2026-12-25): `out/board-session/card-today/` (font build, `TAPES` included).
Claude copies it to the card, so steps 2 and 3 above need no typing from the owner.

## 1. Second sound chip and new keys
1. Set CLASSIC + * COMMANDS, tape `chips.tap`. Listen: one chip alone, the other alone, then both (six voices).
2. New keys, still in Classic + *. Type this, RUN it, and hold one arrow at a time:
   `10 OUT 39,32: PRINT AT 0,0;IN 47;"  ": GO TO 10`
   Expected: left 1, right 2, up 4, down 8, none 0.
   (Do not use `demos/keys.tap` here: it uses picture mode 6, which the board cannot show.)
3. Set LEAPNEXT. Type `PLAY "T150 O5 cdefgabC", "O4 9c9g"`: the tune is heard. While it plays, `BEEP 1, 0` is heard
   too. In the editor the arrows move the cursor and F1 on an empty line runs the program.

## 2. Drawing commands (set LEAPNEXT)
1. Type these lines, then `RUN`:
   ```
   MODE 2
   CLS
   LINE 0, 20 TO 255, 20
   INK 2 : CIRCLE 128, 96, 50
   INK 5 : FILL 128, 96
   ```
   Expected: a line, a circle, and the circle filled.
2. Change the first line to `MODE 4` and RUN again.
3. BREAK during a fill: `NEW`, then type and `RUN`:
   `again: CLS : FILL 128, 96 : GOTO again`
   Press Esc several times over a few runs. Expected: it stops every time, and the machine still draws afterwards.
4. Compare anything odd with the lab (same LeapNext build). `FILL` is expected to be slower on the board than in the lab.

## 3. Sprites and flip again (set CLASSIC + * COMMANDS)
1. Tape `scld2-sprites.tap`. SPACE steps through the pages; they passed on the board before. The speed page took
   100 frames for 100 rounds.
2. Tape `scld2-flip.tap`. SPACE steps: smooth scroll; drawing while you watch; shown in one go, then a box that moves
   with no flicker; a flashing title; back to the stock picture.

## 4. Stock ROM and tapes from the card
1. Power-cycle, load the bitstream, let the menu count down into Classic. Type `PRINT 2+2`: 4.
2. Step 3 already loaded tapes. Also: load a second tape without power-cycling (S1 menu, `T`, another number).
3. Tape `scld2-picture.tap`, set CLASSIC + * COMMANDS, type `*load "" screen`.

## 5. Storage starts from the card, without the PC
The PC has only loaded the bitstream; nothing is sent to the board.
1. Set LEAPNEXT: type `FILES`. Expected: the card's `FILES` folder, with `DEMO.TAP`.
2. Set CLASSIC + * COMMANDS: `LOAD "c:demo"`, then `RUN` if it does not start. It draws, saves, reads back and
   times 16K.

## 6. Several files open for writing (set LEAPNEXT)
1. `NEW`, type these lines and `RUN`:
   ```
   h = OPEN("one.txt", "w")
   j = OPEN("two.txt", "w")
   FPRINT h, "one"
   FPRINT j, "two"
   FPRINT h, "one again"
   CLOSE h
   CLOSE j
   h = OPEN("one.txt", "r")
   PRINT FLINE$(h)
   PRINT FLINE$(h)
   CLOSE h
   h = OPEN("two.txt", "r")
   PRINT FLINE$(h)
   CLOSE h
   ```
   Expected: `one`, `one again`, `two`, and no error.
2. Switch the board off, put the card in the PC and run `fsck.fat -n` on its partition. Expected: clean.

## Report back
For each number: passed, or what you saw.
