# Tester's guide: the TS2068 FPGA machine and LeapNext

For developers who will try it. It covers what the machine does, how to get it running, and how to report a problem.

## 1. What it is

A Timex Sinclair 2068 built in hardware on a Sipeed Tang Nano 20K board, with added parts we invented: faster CPU, more memory, a second video chip (SCLD 2), sprites, a DMA block copier, a second sound chip, new keys and SD card storage. A Raspberry Pi Pico connects an ordinary USB keyboard. Picture and sound go to a monitor over HDMI.

The browser lab (on the project's website) simulates the same machine. Use it to compare.

It starts several ROMs from a menu:

| Menu name | What it is | Added hardware it can use | `c:` files | Speed above 1x |
|---|---|---|---|---|
| CLASSIC (0) | the stock ROM | none. Nothing extra answers | no | no |
| CLASSIC + * COMMANDS | stock ROM plus `*` commands | all of it | yes | yes, with `SPEED.TXT` |
| LEAP V2 (MIT) | the Leap V2 BASIC ROM | none. Nothing extra answers | no | yes, with `SPEED.TXT` |
| LEAPNEXT | the LeapNext BASIC ROM | all of it | yes | yes, with `SPEED.TXT` |

## 2. Get running

**Quick way.** The project website's FPGA page has three downloads:

1. `ts2068-fpga.fs`, the bitstream for the board.
2. `ts2068-card.zip`. Unzip it to the top of the card. It has the ROM sets, LeapNext included, the demo tapes `CHIPS`, `SPRITES`, `FLIP` and `PICTURE`, the test cartridge, and `SPEED.TXT` for CLASSIC + * COMMANDS and LeapNext.
3. `pico_bridge.uf2`, the keyboard firmware.

With these, do 2.1, load the bitstream (`openFPGALoader -b tangnano20k ts2068-fpga.fs`), then 2.4. Sections 2.2 and 2.3 build the card and bitstream yourself.

You need:

- Tang Nano 20K with pin headers and a USB-C cable.
- A monitor with HDMI input (with speakers for sound) and a cable.
- A microSD card formatted FAT32. SDXC cards come as exFAT: reformat them.
- Raspberry Pi Pico (the original RP2040), micro-USB cable, micro-USB OTG to USB-A adapter, wired USB keyboard, breadboard, three jumper wires.
- A Linux computer with openFPGALoader and picocom. To build from source also git, Node.js, sjasmplus 1.23.1 and `patch`.

```
git clone https://github.com/nchiker/2068-Hardware-IDE.git
cd 2068-Hardware-IDE
```

Let your user open the board. Then replug it, and log out and in once.

```
echo 'SUBSYSTEM=="usb", ATTR{idVendor}=="0403", ATTR{idProduct}=="6010", MODE="0666"' | sudo tee /etc/udev/rules.d/99-tangnano20k.rules
sudo udevadm control --reload-rules
sudo usermod -aG dialout $USER
```

### 2.1 Set the board's clock chip (once)

The machine needs exactly 28.224 MHz. The setting is saved in the chip.

1. Plug in the board. Open the second serial port: `picocom -b 115200 /dev/ttyUSB1`.
2. Press Ctrl+X, then Ctrl+C (slowly), then Enter.
3. Type `clk set 0 0 28224k`, then `clk save`.
4. Leave picocom (Ctrl+A, Ctrl+X). Unplug the USB cable and plug it in again.

### 2.2 Make the SD card

```
node tools/fpga-card.mjs DIR --leapnext PATH
```

- `DIR` is a new or empty folder on your computer. Copy `ROMS`, `CARTS` and `FILES` from it to the root of the card.
- `PATH` is a folder holding `leapnext-0.rom`, `leapnext-1.rom` and `leapnext-banks.bin`.
  - For the current LeapNext (font build `925600560c4b`, version 3.0.0), take the `ROMS/LEAPNEXT` folder from the download. Its source is at https://github.com/nchiker/LeapNext (branch `font`).
  - To build the card with LeapNext here without those three files, use `--leapnext roms`. That copy in this repo is older: no `FONT`, and `FILL` only spreads until it meets set pixels.
  - Leave `--leapnext` off for no LeapNext.
- **For speed:** make a file `SPEED.TXT` holding `8` in `ROMS/CLASSICX`, `ROMS/LEAPNEXT` and `ROMS/LEAPV2`. Without it a set stays at 1x. CLASSIC (row 0) is always 1x.
- For tapes, make a folder `TAPES` and copy `.TAP` files into it. Use names of up to 8 characters (the menu shows short names).
- `ROMS/CLASSIC` must be there. The bitstream carries no stock ROM.

### 2.3 Get the bitstream and load it

To build your own release build you need Gowin EDA 1.9.11.03 Education, run as `~/.local/bin/gw_sh` (the FPGA page shows the wrapper script):

```
node fpga/build/build.mjs ts --release
openFPGALoader -b tangnano20k out/fpga/build/ts_release/impl/pnr/ts_release.fs
```

If you were given a `.fs` file, load that with the same `openFPGALoader` line. It loads into RAM, so load again after power-off. The older `ts2068-fpga-5f6c272.fs` download does not have most of what this guide describes.

### 2.4 The Pico keyboard bridge

1. With the Pico wired to nothing, hold BOOTSEL and plug it into the computer. Copy `site/fpga/pico_bridge.uf2` to the `RPI-RP2` drive. The LED then blinks slowly. Unplug it.
2. Unplug both boards. Wire three wires:

| Pico | Tang Nano 20K |
|---|---|
| VBUS (pin 40) | 5V |
| GND (pin 38) | GND |
| GP0 (pin 1) | pin 71 |

With the USB sockets at the top, chips facing you: on the Tang's right side, 5V is the first pin from the USB end, GND the second, and pin 71 the third from the HDMI end. Count the pins: some printed numbers do not match.

**Never put 5 V on pin 71. Never plug the Pico into a computer while it is wired to the Tang.**

3. Keyboard into the adapter, adapter into the Pico. The Tang powers the Pico. LED on: keyboard found. LED off: a key is down.

### 2.5 The menu

It appears at power-up and counts down 6 seconds to CLASSIC. Any key stops the countdown.

| Key | Does |
|---|---|
| 0-9 | start that ROM |
| Up, Down, then ENTER | choose and start |
| `T` | tapes: press 1-9, SPACE for more, 0 to go back |
| `C` | cartridges: press 1-9, SPACE for more, `N` takes it out, 0 to go back |
| S1 button, short press | reset |
| S1 button, held 2 seconds | back to this menu |

## 3. Keyboard

| PC key | 2068 |
|---|---|
| Shift | CAPS SHIFT (capitals and symbols type as on a PC) |
| Ctrl | SYMBOL SHIFT |
| Alt | EXTEND |
| Esc | BREAK |
| Backspace, Delete | DELETE |
| Tab | EDIT |
| Arrows | CAPS SHIFT + 5, 6, 7, 8 |
| Windows key | GRAPH |

Punctuation keys type their symbol (`*` is Shift+8). The layout is US. On the stock ROM, `P` gives `PRINT` and `J` gives `LOAD`.

**New keys.** Programs can read them one by one. Registers `$20-$23` hold 1 bit a key while it is held: 0-3 arrows, 4-8 F1-F5, 9 EDIT, 10 DELETE, 11 CAPS LOCK, 12 Page Up, 13 Page Down, 14 GRAPH, 15-16 left and right Alt, 17 right Ctrl, 18-27 `- = [ ] \ ; " , . /`. `$24` bit 0 set stops them pressing stock keys. In Classic+* use `@key(n)` and `*keys`. In LeapNext use `KEY(n)`. The board types nothing for `[ ] \` or F1-F4 on the stock ROM.

## 4. Hardware features

### 4.1 Registers

All added hardware is behind two ports: `OUT 39,r` picks register r (port `$27`), and `OUT 47,v` / `IN 47` write and read it (port `$2F`). This works with CLASSIC + * COMMANDS and LeapNext. `OUT 39,0: PRINT IN 47` prints 76.

| Registers | For |
|---|---|
| `$00-$07` | signature (76), version, parts fitted |
| `$08`, `$09` | CPU speed now, and the highest allowed: 0=1x, 1=2x, 2=4x, 3=8x |
| `$10-$19`, `$38-$3F` | added memory: slot banks, banks fitted, write protect |
| `$20-$25` | new keys |
| `$40-$6B` | SCLD 2 |
| `$80-$8F` | second sound chip |
| `$C0-$CF` | SD card storage |
| `$F0-$F3` | DMA |

In interrupt code, read `$27` first and write it back before returning.

### 4.2 Speed

1x is the stock machine. At 2x, 4x and 8x results are the same, but the CPU may wait for memory. Do not time anything by counting instructions above 1x: use frames.

Classic+*: `*speed 8` (also 1, 2, 4; `*speed` alone returns to the ceiling). LeapNext: `SPEED 8`, `MAXSPEED()`. BEEP and SOUND keep their pitch at every speed.

### 4.3 Memory

1,792K of added memory in 8K banks (0-223), shown in any of the eight 8K slots. Registers `$10-$17` say which bank each slot shows (255 = stock). It is not cleared at power-on. In Classic, slots 4, 5 and 6 are safe to change.

Classic+*: `*put n` and `*get n` keep and bring back a screen. `*store` and `*fetch` move strings and arrays.

### 4.4 DMA

Copies or fills while the CPU stops. One go moves up to 4,096 bytes; loop while `$F1` bit 0 (MORE) is set. `$F2` picks a byte, `$F3` reads or writes it: source place, source address, target place, target address, length. Place 0 is the 2068's RAM, 1 added memory, 4 fill.

```
*dma 255,16384,0,0,6912
CLS
*dma 0,0,255,16384,6912
```

The first keeps the screen in bank 0, the last brings it back. Bank 255 is the 2068's RAM, 254 (as source) fills.

### 4.5 SCLD 2 video

Its own 512K of video memory, a 256-colour palette from 24-bit values, and a drawing engine.

| Mode (`$41`) | Pixels | Colours | Text cells |
|---|---|---|---|
| 0 | stock picture | | |
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 |

| Registers | For |
|---|---|
| `$41` | mode. It does not clear the picture |
| `$42`, `$43` | palette entry, then red, green, blue |
| `$46`, `$47` | picture shown, picture drawn on (two pictures) |
| `$48` | video bank seen at `$E0-$E5` (reach video memory through a slot) |
| `$50`, `$51`, `$52` | parameter number, parameter data, command (read: bit 7 busy, bit 6 window full, bit 5 flip pending, bit 0 refused) |
| `$53-$55` | windows 0-7: select, record index, record data |
| `$56`, `$57` | answers |
| `$5B`, `$5C` | cell records (ink, paper, BRIGHT, FLASH for each 8x8 cell) |
| `$60-$64` | sprites |
| `$65-$67` | frame count, current line |
| `$68-$6B` | view offset (smooth scroll and camera) |

Commands: 1 clear window, 2 scroll, 3 letter at cursor, 4 box, 5 copy, 6 copy with see-through colour, 7 line, 8 point, 10 letter, 11 grab a sprite shape, 12 FILL, 14 CIRCLE, 0 stop. Questions: `$80` point, `$81` cell, `$82` screen, `$83` sprite touches.

Parameters: x (0-1), y (2-3), width (4-5), height (6-7), to-x (8-9), to-y (10-11). Two bytes each, low first, from the top left.

**Windows.** Up to six (2-7), placed on text cells, each with its own cursor, colours and clipping. Drawing and scrolling in window 0 leave open windows alone.

**Sprites.** 64 sprites of 16 x 16 dots, 256 shapes, mirror and upside down, up to 16 on a line, lower number on top. Question `$83` tells what each has touched.

**Demos** (tapes in `demos/`, run them in CLASSIC + * COMMANDS):

| Tape | Shows |
|---|---|
| `scld2-colours.tap` | 256 colours and 16 colours. SPACE steps on |
| `scld2-connect.tap` | mode 4: palette, letters, boxes, copies, asking the chip |
| `scld2-modes.tap` | text, lines and boxes in modes 3 and 4 (its mode 5 and 6 pages do not show) |
| `scld2-flip.tap` | second picture, smooth scroll, no-flicker animation, FLASH |
| `scld2-sprites.tap` | 64 sprites, mirroring, touching, the 16-a-line limit, a speed test |
| `scld2-speed.tap` | drawing times |
| `scld2-picture.tap` | a saved picture: `*load "" screen` |

The `.asm` file beside each demo is the register-level example to copy.

### 4.6 Sound

The stock AY chip plus a second one, so six voices. Sound and beeper come over HDMI.

```
10 *sound 2,0,254;1,0;7,62;8,15
20 PAUSE 100
```

`*sound chip,register,value` (chip 1 stock, chip 2 new). In machine code the second chip's register r is register `$80+r`. Demo: `chips.tap`.

### 4.7 SD card storage, `c:`

`c:` is the folder `FILES` on the card. Names are 8.3. Up to four files open at once, for reading or writing. No computer is needed.

Classic+* (stock words work on `c:` names; with no dot, `.TAP` is added):

```
SAVE "c:pic" SCREEN$
CLS
LOAD "c:pic" SCREEN$
CAT "c:"
ERASE "c:pic"
```

Also `VERIFY`, `MERGE`, `OPEN #n,"c:name"` with `PRINT #n` and `INPUT #n`, and `MOVE "c:a" TO "c:b"`. A file from stock `SAVE` is a normal `.TAP` file.

Try the card's demo: `LOAD "c:demo"` (then `RUN` if it does not start). It saves, reads back and times 16K.

A command moves on only while the program keeps waiting for it. Do not remove the card or power off while saving.

### 4.8 Tapes from the card

Press `T` in the menu, pick a tape, start CLASSIC or CLASSIC + * COMMANDS, then type `LOAD ""` (keys `J`, `"`, `"`, ENTER). The tape plays by itself. LeapNext does not load tapes.

Demos for Classic+*: `gateway.tap` (ports, registers, `*` words), `memory.tap` (added memory), `speed.tap` (speed), `chips.tap` (two sound chips), `scld2-*.tap` (above). Copy them into `TAPES` under short names.

### 4.9 Cartridges

`.DCK` files in the card's `CARTS` folder. Press `C`, pick one, then start CLASSIC (0). Starting any other ROM takes it out. A tape and a cartridge take each other out. Pages in the DOCK and EXROM banks work; HOME pages do not. What a program writes into cartridge RAM is lost at power-off.

The card has `TEST.DCK` (source `demos/cart-test.asm`). It checks each kind of page and times code run from the cartridge and from RAM.

## 5. LeapNext

A BASIC with no line numbers, a full-screen 64-column editor with coloured keywords, and about 465K free. It needs 512K, which the board has. Your program is kept over Reset; `NEW` clears it. The full manual is [docs/MANUAL.md in the LeapNext repository](https://github.com/nchiker/LeapNext/blob/font/docs/MANUAL.md).

Type a program line by line, then `run`. A line starting with `:` runs at once.

| Area | Words |
|---|---|
| Flow | `IF`/`ELSEIF`/`ELSE`/`ENDIF`, `FOR`, `REPEAT`, `SELECT ON`, `GOTO label`, `PROC`/`CALL`, `DEF FN` (8 parameters; recursion about 10,000 deep), `WHEN ERROR` |
| Data | decimal maths, strings, arrays up to 4 dimensions |
| Screen | `MODE` 1-4, `INK`, `PAPER`, `PALETTE`, `AT`, `TAB`, `WINDOW`, `WINDOW SCROLL`/`PAN`, `FONT` |
| Drawing | `PLOT`, `LINE`, `CIRCLE`, `FILL`, `BLOCK`, `FRAME`, `INVERT`, `CPLOT`, `POINT` |
| Motion | `PICTURE`, `FLIP`, `CAMERA`, `GRAB`, `SPRITE`, `MOVE` (many at once), `HIDE`/`SHOW`, `TOUCH`, `HIT` |
| Sound | `BEEP`, `CBEEP`, `SOUND`, `PLAY` (up to 3 voices, in the background, on the second chip) |
| Input, time | `INKEY$`, `KEY`, `STICK`, `PAUSE`, `SPEED`, `MAXSPEED` |
| Files | `SAVE`/`LOAD`/`VERIFY` (also `ALL`, `CODE`, `ARRAY`, `PICTURE`), `FILES` or `CAT`, `DELETE`, `COPY`, `OPEN`/`CLOSE`/`FPRINT`/`FLINE$` |
| Machine | `PEEK`, `POKE`, `USR`, `IN`, `OUT`, `REG`, `MEMCOPY` |

`y` counts from the top. Colour 0 (black) is see-through in sprites.

A circle, filled:

```
MODE 2
INK 2 : CIRCLE 128, 96, 50
INK 5 : FILL 128, 96
```

A tune in the background:

```
PLAY "T150 O5 cdefgabC", "O4 9c9g"
PRINT PLAY()
PAUSE 120
PLAY ""
```

Eight bouncing squares (BREAK stops):

```
DIM s(8, 4)
INK 2
BLOCK 0, 0, 15, 15 : GRAB 0, 0, 0 : CLS
FOR i = 0 TO 7
  s(i, 0) = i * 24 : s(i, 1) = i * 16 : s(i, 2) = 2 : s(i, 3) = 1
  SPRITE i, s(i, 0), s(i, 1), 0
NEXT i
again: MOVE s(,) : PAUSE 1 : GOTO again
```

A window:

```
WINDOW 1, 2, 2, 20, 6 : WINDOW 1 : PAPER 1 : INK 7 : CLS
FOR i = 1 TO 10 : PRINT "line "; i : NEXT i
WINDOW SCROLL 1
WINDOW 0
PAUSE 0
```

Files:

```
h = OPEN("log.txt", "w")
FPRINT h, "hello"
CLOSE h
h = OPEN("log.txt", "r")
PRINT FLINE$(h)
CLOSE h
```

### Known limits

- Array subscripts past 32,767 give error 11, although `DIM` accepts sizes to 65,535.
- After BREAK in a `PROC` with a local array named like a loaded array, typed statements may show the local one. Do not use `CLEAR` in such a `PROC`.
- A key pressed during a run and not read dismisses the last screen when the program ends.
- In the 256-wide modes `CIRCLE`, `FILL`, `BLOCK` and `FRAME` wrap x and the radius at 256.
- `FILL` overwrites video banks 312-317 (fewer in modes 1-4). It is slower on the board than in the lab.
- `FONT address`: keep the space character blank. Text prints about half as fast in modes 1-2 with a font set. `font` and `window` are reserved words.
- `LOAD ... CODE` works only as a typed command.
- `HIT(n, m)` answers 0 on the board.

## 6. Not in this build

- Picture modes 5 and 6.
- DMA or `MEMCOPY` to video memory (banks 256-319).
- The network (`w:`, `n:`).
- The RAM disk `m:` (and LeapNext's `RAMDISK`).
- The sprite overlap question `$84` (LeapNext `HIT`).
- The SCLD 2 string command (13).
- The link from the stock screen to the SCLD 2: Classic+* `*MODE` pictures do not show BASIC's `PRINT` and drawing. Lab demos that rely on it (and on modes 5 and 6) are left out above.
- HOME cartridge pages, and a matrix or PS/2 keyboard for the new keys.

## 7. Report a problem

Send:

1. What you did: the exact keys or a short program, from power-up.
2. The ROM set (menu name) and, for LeapNext, which build.
3. The speed (`*speed` value, `SPEED()`, or `OUT 39,8: PRINT IN 47`).
4. What you saw and what you expected. A photo of the screen helps.
5. Whether the lab shows the same with the same ROM. If it does, it is the ROM's problem. If only the board does, it is the hardware's.
6. The bitstream (file name or commit), your monitor, keyboard and card.

**If nothing types:** a slowly blinking Pico LED means no keyboard was found (try a plain wired one). Otherwise check the wire to pin 71.

**For more detail from the board**, load a debug build (`node fpga/build/build.mjs ts`, then load `out/fpga/build/ts/impl/pnr/ts.fs`). With it, a computer on the USB cable can read a report and type keys: `node tools/fpga-read.mjs --machine`, `node tools/fpga-keys.mjs P 2 SS+K 2 ENTER`. The report should say `CLOCK OK`.
