# Tester's guide: the TS2068 FPGA machine and LeapNext

For developers who will try it. It covers what the machine does, how to get it running, and how to report a problem.

## 1. What it is

A Timex Sinclair 2068 built in hardware on a Sipeed Tang Nano 20K board, with added parts we invented: faster CPU, more memory, a second video chip (SCLD 2), sprites, a DMA block copier, a second sound chip, new keys and SD card storage. A Raspberry Pi Pico connects an ordinary USB keyboard. Picture and sound go to a monitor over HDMI.

The browser lab (on the project's website) simulates the same machine. Use it to compare.

It starts several ROMs from a menu:

| Menu name | What it is | Added hardware it can use | `c:` files | Speed above 1x |
|---|---|---|---|---|
| Classic (0) | the stock ROM | none. Nothing extra answers | no | no |
| Classic + * commands | stock ROM plus `*` commands | all of it | yes | yes, with `SPEED.TXT` |
| LeapG desktop | a window desktop with its own programs | 512K, SCLD 2, DMA, speed, storage | yes | yes, with `SPEED.TXT` |
| LeapNext (BASIC) | the LeapNext BASIC ROM | all of it | yes | yes, with `SPEED.TXT` |

## 2. Get running

**Show it off first:** the card download has two demos, AFTERGLOW and LEAPSHOW. Their keys are in 5.7.

**Quick way.** The project website's FPGA page has three downloads:

1. `ts2068-fpga.fs`, the bitstream for the board.
2. `ts2068-card.zip`. Unzip it to the top of the card. It has the ROM sets, the LeapG desktop and LeapNext included, the demo tapes `CHIPS`, `SPRITES`, `FLIP` and `PICTURE`, the test cartridge, and `SPEED.TXT` for CLASSIC + * COMMANDS, the LeapG desktop and LeapNext. All the card's files are listed in 7.4.
3. `pico_bridge.uf2`, the keyboard firmware.

**The card zip of 2026-12-31** has the LeapG desktop in place of Leap V2; that set has not been tried on the board from this zip.

**The download** (the second of 2026-12-28) has the bitstream of commit `f1877c5` and the card files of `960c481`. It has the newer menu (2.2, 2.3), the RAM disk `m:` (a re-save is now safe against a reset), the sprite overlap answer `$84` (`HIT`), stock `PRINT` and `PLOT` in picture modes 1 to 6 (stretched in modes 3-6) with the view scale register `$5A`, smaller use of the chip with no change in behaviour, a fix for lost video memory writes, a fix for sprite loops that showed nothing, LeapNext's `RAM DISK` and `OK` replies, and the network part. On this release bitstream the owner ran the check program (modes 3-6 seen on a monitor) and loaded a tape. A test build of the same source passed the Classic+* check program, modes 3-6 included, with the picture memory read back and no one at the monitor. **Not tried:** the new storage program's re-save on a board, LeapNext with this bitstream, the sprite-loop fix on a board, this card zip on a fresh card. Nothing has been tried on a Pi 400. Real network connections are not there yet: the network has passed on the board only with a pretend helper on the Pico, `pico_bridge.uf2` is the keyboard firmware alone (the menu shows the network as off), and a real network needs a Pico 2 W, not built. Saving on the Setup page has never been tried on a real card.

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
  - LeapNext (build `6391bcb1effc`) is in the download's `ROMS/LEAPNEXT` folder, the same as this repo's `roms/`. Its source is at https://github.com/nchiker/LeapNext.
  - To build the card with LeapNext yourself, use `--leapnext roms`.
  - Leave `--leapnext` off for no LeapNext.
- **For speed:** make a file `SPEED.TXT` holding `8` in `ROMS/CLASSICX`, `ROMS/LEAPNEXT` and any set of your own (`ROMS/LEAPG` in the download has one). Without it a set stays at 1x. CLASSIC (row 0) is always 1x.
- For tapes, make a folder `TAPES` and copy `.TAP` files into it. Use names of up to 8 characters (the menu shows short names). The whole card layout is in 7.4.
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

### 2.5 The menu, the button and the lights

The menu appears at power-up and counts down to the default set (Classic and 6 seconds, unless Setup or `ROMS/DEFAULT.TXT` says otherwise). Any key or CAPS SHIFT stops the countdown. It lists up to 9 ROM sets.

| Key | Does |
|---|---|
| 0-9 | start that ROM |
| Up, Down (or CAPS SHIFT + 7, 6), then ENTER | choose and start |
| `T` | tapes (shown only if `TAPES` holds a `.TAP`): 1-9, SPACE for more, 0 back |
| `C` | cartridges (shown only if `CARTS` holds a `.DCK` or one is in): 1-9 loads one and starts CLASSIC at once, SPACE for more, `N` takes it out, 0 back |

A line under the list shows the tape or cartridge that is in (for a cartridge: 0 starts it; to take it out, press C then N). After visiting a list page or Setup there is no countdown.

**Setup** (key `S` on the board's menu; saving has never been tried on a real card) has two settings: **At start** (any set listed that can start, or Stay in menu) and **Wait** (3, 6, 10 or 30 seconds). Up and down choose one, left and right change it. ENTER saves to the card and goes back, `0` goes back without saving. A card that is missing, full or cannot be written says so. A save turns the card's CRC on (a card without CMD59 is read and started as usual, but not written to), so a block cut off by a reset is refused, and reads every sector twice. Setup also shows the card's and the network's state and the build's date.

| S1 button | Does |
|---|---|
| short press | reset |
| held 2 seconds | back to this menu |

Board lights: 2 the machine runs, 3 the clock is wrong (do 2.1), 4 blinks with the frames, 5 the memory is ready.

| Menu message | Meaning |
|---|---|
| `INSERT CARD WITH ROMS/CLASSIC`, `NO CARD` | no card, or no stock ROM on it. It tries again every second |
| `THE CARD CANNOT BE READ`, `CARD READ ERROR` | format it FAT32, or try another card |
| `NO ROM SETS ON THE CARD` | no usable folder in `ROMS` |
| `HOME.ROM IS THE WRONG SIZE`, `BANKS.BIN IS TOO BIG` | a bad file in that set |
| `THIS MACHINE LACKS x` | the set's `NEEDS.TXT` asks for something this menu does not offer |
| `NOT A CARTRIDGE FILE`, `NOT THIS KIND YET` | a bad `.DCK`, or one with HOME pages |
| `TAPE TOO LONG` | a tape file over 1 MB |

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

**New keys.** Programs can read them one by one. Registers `$20-$23` hold 1 bit a key while it is held: 0-3 arrows, 4-8 F1-F5, 9 EDIT, 10 DELETE, 11 CAPS LOCK, 12 Page Up, 13 Page Down, 14 GRAPH, 15-16 left and right Alt, 17 right Ctrl, 18-27 `- = [ ] \ ; " , . /`. `$24` bit 0 set stops them pressing stock keys. In Classic+* use `@key(n)`; in a program, `*keys 1` stops them pressing stock keys and `*keys 0` lets them again. In LeapNext use `KEY(n)`. The board types nothing for `[ ] \` or F1-F4 on the stock ROM.

**Mouse** (in the source and the lab; not in the download above, not tried on a board). With CLASSIC + * COMMANDS or LeapNext: `IN 64479` (`$FBDF`) is x, `IN 65503` (`$FFDF`) is y (grows as the mouse moves up), `IN 64223` (`$FADF`) is the buttons, 0 = held (bit 1 left, bit 0 right). All three read 255 with no mouse. x and y wrap at 255; take the change once a frame as -128 to 127. It plugs into the Pico with the keyboard, through one wireless receiver or a hub (neither tried), and needs the new `pico_bridge.uf2`.

## 4. Hardware features

### 4.1 What has been tried on a board

"Never tried" means it is in the release build and works in the lab, but nobody has run it on a board.

| Tried on a board | Never tried on a board |
|---|---|
| menu, Classic, Leap V2 from the card, USB keyboard, S1 | tapes picked from the card menu |
| speeds 1x, 2x, 4x, 8x (the owner's checks ran at 8x) | a matrix keyboard, the speaker amplifier |
| modes 1-4, palette, two pictures, camera, FLASH | saving on the Setup page |
| sprites demo, windows, faster scrolling with a window open; both showpiece demos | a real network (needs a Pico 2 W) |
| FILL, CIRCLE, boxes, FONT from LeapNext | most Classic+* `c:` words one by one |
| `*fill`, `*dma`, `@frames`; HDMI sound (beeper, tape) | the sprite fix for loops (2026-12-28) |
| the second sound chip (music in both demos) | |
| cartridges (`TEST.DCK`) | |
| `LOAD "c:..."`, `LOAD ... PICTURE` from the card | |
| the stock ROM loaded from the card | |
| LeapNext files: save, list, load, delete | |
| modes 5 and 6 (circles from LeapNext); DMA to video memory; sprites in modes 5 and 6 | |
| RAM disk `m:`; `HIT`; `PRINT` and `PLOT` in modes 1 and 2 | |
| several files open for writing; card out and in; the new keys | |
| files sent from the PC (7.8) | |
| network, with a pretend helper on the Pico (firmware not in the download) | |

The first column was tried with earlier builds. In the download's build, `PRINT` and `PLOT` in modes 3-6 passed the owner's check at the monitor.

The stock AY chip (`SOUND`) has no recorded check of its own.

### 4.2 Registers

All added hardware is behind two ports: `OUT 39,r` picks register r (port `$27`), and `OUT 47,v` / `IN 47` write and read it (port `$2F`). This works with CLASSIC + * COMMANDS and LeapNext. With CLASSIC nothing answers.

| Registers | For |
|---|---|
| `$00-$07` | signature, version, parts fitted. `OUT 39,0: PRINT IN 47` prints 76; register 4 (what is switched on) prints 223 with the card's storage program loaded |
| `$08`, `$09` | CPU speed now, and the highest allowed: 0=1x, 1=2x, 2=4x, 3=8x |
| `$10-$19`, `$38-$3F` | added memory: slot banks, banks fitted, write protect |
| `$20-$25` | new keys |
| `$40-$6B` | SCLD 2 (section 5) |
| `$80-$8F` | second sound chip |
| `$C0-$CF` | SD card storage (7.7) |
| `$F0-$F3` | DMA (4.5) |

Other registers read 0. In interrupt code, read `$27` first and write it back before returning.

### 4.3 Speed

1x is the stock machine. At 2x, 4x and 8x results are the same, but the CPU may wait for memory. Do not time anything by counting instructions above 1x: use frames.

A set starts at the speed in its `SPEED.TXT` (1x without one). That speed is the ceiling.

- Classic+*: `*speed 2` (1, 2, 4 or 8; `*speed` alone goes back to the ceiling), `@speed`, `@max`.
- LeapNext: `SPEED 8`, `SPEED()`, `MAXSPEED()`.
- Anything: registers `$08`, `$09`.

BEEP and SOUND keep their pitch at every speed.

### 4.4 Memory

1,792K of added memory in 8K banks (0-223), shown in any of the eight 8K slots. Registers `$10-$17` say which bank each slot shows (255 = stock). It is not cleared at power-on. In Classic+*, slots 4, 5 and 6 are safe to change. A cartridge uses pages of its own, and leaves command banks for at most 228.

| Classic+* | Does |
|---|---|
| `*put n`, `*get n` | keep the screen in bank n (0-223), and bring it back. A bank not filled: report 8 |
| `*store bank,addr,v` | copy `a$`, `b()`, `a$(i)` or `b(i)` into a bank |
| `*fetch bank,addr,v` | copy it back |
| `@banks` | banks fitted (224) |

```
10 PRINT "HELLO": *put 1
20 CLS : PRINT "gone": *get 1
30 DIM a$(32): LET a$="stored": *store 2,0,a$
40 LET a$="": *fetch 2,0,a$: PRINT a$
```

A bank switch by hand (prints 123, then what the other bank holds):

```
OUT 39,21: OUT 47,7: POKE 40960,123: OUT 47,255: PRINT PEEK 40960: OUT 47,7: PRINT PEEK 40960: OUT 47,255
```

### 4.5 DMA

Copies or fills while the CPU stops. One go moves up to 4,096 bytes.

| Register | For |
|---|---|
| `$F0` | version (1) |
| `$F1` | read: bit 0 MORE (write GO again), bit 1 ERROR. Write 1 = GO, 0 = STOP |
| `$F2` | which byte of the job (0-15) |
| `$F3` | that byte; steps on by itself |

| Job byte | Holds |
|---|---|
| 0, 1-3 | source place, source address |
| 4, 5-7 | target place, target address |
| 8-10 | length |
| 11 | must be 0 |
| 12 | error: 1 place not possible, 2 out of range |
| 13-15 | bytes left |

Places: 0 the 2068's RAM (`$4000-$FFFF`), 1 added memory, 2 video memory (not tried on the board), 4 fill (source only).

Classic+*: `*dma source bank,address,target bank,address,length`. Bank 255 is the 2068's RAM (addresses 16384-65535), 0-223 added memory, 254 (as source) fills with the byte given as the address.

```
*dma 255,16384,0,0,6912
CLS
*dma 0,0,255,16384,6912
```

The first keeps the screen in bank 0, the last brings it back. LeapNext: `MEMCOPY` with bank 255 and 254.

### 4.6 Sound

The stock AY chip plus a second one, so six voices. Sound and beeper come over HDMI. There is also an output for a small speaker amplifier (never tried).

| From | Words |
|---|---|
| stock BASIC | `BEEP`, `SOUND r,v;r,v` (stock chip) |
| Classic+* | `*sound chip,reg,value[;reg,value...]` (chip 1 stock, 2 new) |
| LeapNext | `BEEP`, `CBEEP`, `SOUND [chip,] reg, value`, `PLAY` |
| machine code | the second chip's register r is register `$80+r` |

```
10 *sound 2,0,254;1,0;7,62;8,15
20 PAUSE 100
```

Demo: `chips.tap`.

## 5. Graphics hardware

Everything here is the SCLD 2, a second video chip with its own 512K of video memory. The ROM sets that can use it are CLASSIC + * COMMANDS and LeapNext. The stock picture and its modes (port `$FF`: second screen, hi-colour, 512 wide) work as on a 2068 in every set.

**Important on the board:** the chip copies the stock screen into the picture, so BASIC's `PRINT`, `PLOT`, `DRAW` and `LIST` show. In modes 3-6 the stock 32-column text and 256 x 176 drawing are stretched over the whole picture (`PLOT` past 255, 175 gives report B); the lab differs there (it has a video ROM with 64 columns). The published download does this too; modes 3-6 passed the check at the monitor. LeapNext draws its own text through the chip and is not affected.

### 5.1 Modes and pictures

| Mode (register `$41`) | Pixels | Colours | Text cells |
|---|---|---|---|
| 0 | stock picture | | |
| 1 / 2 | 256 x 192 | 16 / 256 | 32 x 24 |
| 3 / 4 | 512 x 192 | 16 / 256 | 64 x 24 |
| 5 / 6 | 512 x 384 | 16 / 256 | 64 x 48 |

- Writing `$41` stops the engine and resets windows, view offset and picture choice. It does not clear the picture (`*mode` and `MODE` do).
- There are two pictures, 0 and 1. `$46` is the one shown, `$47` the one drawn on. The shown picture changes at the next frame.
- **View offset** `$68-$69` (x) and `$6A-$6B` (y), high byte written last: smooth scroll and camera, wrapping. The bottom 16 lines do not move.
- `$65` counts frames; `$66/$67` give the line (of 262).
- `$40` reads 3, `$44` 6, `$49` 64, `$4A` the register set.

**Palette.** 256 colours, each 24-bit. Write the colour number to `$42`, then red, green, blue to `$43` (the number steps on). Colours 0-15 start as the stock colours; 16 and up read as RRRGGGBB.

**Video memory.** 64 banks of 8K. Put bank number `$E0-$E5` in a slot register (`$10-$17`) and that slot shows video memory, so the CPU can read and write it. On the board, wait for a drawing command or a clear to finish (`$52` bit 7 is 0) before writing bytes it covers: a write made while it runs can be overwritten (the simulator draws at once, so it does not show this). `$48` picks which six banks in a row (first one 0-58) those numbers show. Video banks 0-23 are picture 0, 24-47 picture 1, 48-55 sprite shapes, 56-61 FILL's working data (overwritten by FILL), 62-63 fonts.

**Cell records.** Each 8 x 8 cell has an ink, a paper and flags (BRIGHT, FLASH). Registers `$5B` and `$5C` set and read them.

### 5.2 The drawing engine

The chip draws by itself. Set parameters, write a command, wait until bit 7 of `$52` is 0.

| Register | For |
|---|---|
| `$50`, `$51` | parameter number, parameter value (steps on) |
| `$52` | write: command. Read: bit 7 busy, bit 6 window full, bit 5 flip pending, bit 0 refused |
| `$53` | window 0-7 to draw in |
| `$54`, `$55` | window record index, data |
| `$56`, `$57` | answers |
| `$5D` | high bits of BASIC's coordinates in the wide modes |

| Parameter | Holds (two-byte values: low first) |
|---|---|
| 0-1, 2-3 | x, y |
| 4-5, 6-7 | width, height (CIRCLE: 4-5 radius) |
| 8-9, 10-11 | to-x, to-y |
| 12 | see-through colour (command 6) |
| 13 | rows to scroll |
| 14 | copy from: bit 0 which picture, bit 7 use it |
| 15 | options (below) |
| 16-23 | letter pattern |
| 24, 25, 26, 27, 28 | column, row, ink, paper, flags |

Positions are inside the chosen window, signed, **from the top left**. Drawing is clipped.

| Command | Does |
|---|---|
| 0 | stop |
| 1 | clear the window |
| 2 | scroll the window by parameter 13 rows |
| 3 | letter at the cursor |
| 4 | box |
| 5 | copy a rectangle |
| 6 | copy, skipping the see-through colour (keyed copy) |
| 7 | line (the same pixels as stock `DRAW`; the first point is not drawn) |
| 8 | point |
| 10 | complete letter (pattern, place and colours in the parameters) |
| 11 | take a sprite shape from the picture (x, y; parameter 8 = shape) |
| 12 | FILL |
| 14 | CIRCLE (centre 0-3, radius 4-5; negative draws nothing, 0 the centre; keep it at 2047 or less) |

**Option byte (parameter 15).**

| Bits | Does |
|---|---|
| 0 | draw in paper colour (box, FILL) |
| 1 | follow the 8 x 8 cell colour rule (box, lines, points, CIRCLE) |
| 2-3 | box: 0 set, 1 OVER (exclusive or), 2 FLIP (swap), 3 refused |
| 4 | box outline only |
| 5 | FILL rule B |

**FILL.** Seed at 0-3, options at 15, command 12. Fills in four directions over the whole drawn picture. Rule A stops at set/unset (not paper / paper), rule B at any change of colour number. Open windows 2-7 act as walls. Wait for bit 7 of `$52` to clear; while it runs, touch only `$52`. Write 0 to stop. Then `$57` is 1 finished or 2 stopped. It overwrites video banks 56 and up (`MEMCOPY` numbers them from 256, so 312 and up). Measured on the board in modes 2 / 4: empty screen 21 / 43 ms, zigzag 205 / 570 ms, snake 226 / 750 ms. The board is 3-6 times slower than the lab on the last two.

**Questions** (write to `$52`, read the answers): `$80` a point (set, colour, inside), `$81` a cell (8 bytes, ink, paper, flags), `$82` the screen (width, height, columns, rows, colours, pictures), `$83` sprite touches. `$84` (sprite overlap) is not built.

A circle and a fill from Classic BASIC (there are no `*` words for these two). It prints 1 when the fill has finished:

```
10 *mode 2
20 OUT 39,80: OUT 47,0: OUT 39,81: OUT 47,128: OUT 47,0: OUT 47,96: OUT 47,0: OUT 47,50: OUT 47,0
30 OUT 39,80: OUT 47,26: OUT 39,81: OUT 47,2
40 OUT 39,82: OUT 47,14
50 IF IN 47>=128 THEN GO TO 50
60 OUT 39,80: OUT 47,0: OUT 39,81: OUT 47,128: OUT 47,0: OUT 47,96: OUT 47,0
70 OUT 39,80: OUT 47,15: OUT 39,81: OUT 47,0
80 OUT 39,80: OUT 47,26: OUT 39,81: OUT 47,5
90 OUT 39,82: OUT 47,12
100 IF IN 47>=128 THEN GO TO 100
110 OUT 39,87: LET r=IN 47
120 PAUSE 150: *mode 0: PRINT r
```

(39,80 = register `$50`; 81 = `$51`; 82 = `$52`; 87 = `$57`.)

### 5.3 Windows

Up to six (2-7), placed on whole text cells, each with its own cursor, ink, paper, INVERSE, OVER, BRIGHT, FLASH and clipping. Text, drawing and scrolling stay inside. Window 0 is the whole screen in modes 3 and 4 (in 1 and 2, the stock view) and leaves open windows alone. The record at `$54/$55`: left, top, width, height, cursor column and row, ink, paper, flags (0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH, 4 scroll by itself).

| Classic+* (window n is stream 4-15, up to 6) | Does |
|---|---|
| `*window #n,left,top,width,height` | open |
| `PRINT #n`, `INPUT #n`, `INKEY$ #n` | use it |
| `*cls #n[,part]` | clear it |
| `*scroll #n,rows`, `*pan #n,columns` | move its contents |

```
10 *mode 2
20 *window #4,2,2,20,6
30 PRINT #4;"hello"
40 *scroll #4,1: *pan #4,1: *cls #4: PRINT #4;"again"
50 PAUSE 0: *mode 0
```

LeapNext: `WINDOW` (6.2). Protecting an open window from window 0 was tried on the board.

### 5.4 Sprites

64 sprites of 16 x 16 dots from 256 shapes, mirrored or upside down, up to 16 on a line, the lower number on top. None show on the bottom 16 lines. Changes take effect at the next frame.

| Register | For |
|---|---|
| `$60` | sprite number |
| `$61` | its record: x (2 bytes), y (2), shape, flags (0 visible, 1 mirror, 2 upside down), 2 spare |
| `$62` | see-through colour |
| `$63` | background colour (for "touched the picture") |
| `$64` | bit 0 sprites shown, bit 1 go (show the changes together), bit 2 change with the next picture flip, bit 3 sprites over the lower screen too (in the source; not in the download above) |

In modes 1-6 the border is palette entry 0-7, the stock border's colour number (in the source; not in the download above).

Touches are found dot by dot as the screen is shown. Question `$83` gives 8 bytes "touched a sprite" and 8 "touched the picture", then clears them.

### 5.5 From Classic+*

| Word | Does |
|---|---|
| `*mode m` | 0 stock, 1-6. Clears both pictures |
| `*palette c,r,g,b` | set colour c |
| `*box x,y,w,h` | filled box in the permanent `INK`. x, y from the bottom left, as `PLOT`; 176 lines |
| `*copy x,y,w,h,tx,ty[,p]` | copy a box, from picture p if given |
| `*draw p`, `*show p` | picture drawn on, picture shown |
| `*flip` | show the drawn picture, draw on the other |
| `*camera x,y` | scroll the view to x, y |
| `*shape p,x,y` | take shape p from 16 x 16 dots at PLOT point x, y (the top left) |
| `*sprite n,x,y[,p[,f]]` | place sprite n (f: 1 mirror, 2 upside down, 3 both) |
| `*sprites s()[,f]` | move many from a number array (2 columns: x,y; 4: x,y,dx,dy, bouncing) |
| `*hide n` | hide sprite n |
| `*touch a[,b]` | 64 bytes at address a (23756 up), one a sprite; b sets the background colour |
| `@touch(n)` | 0 none, 1 a sprite, 2 the picture, 3 both |
| `*hit a,n,m`, `@hit(n,m)` | 1 if sprites n and m overlap now, else 0 |
| `@frames` | frame count |
| `*save "c:name" screen`, `*load "c:name" screen` | a picture in modes 1-6, to `c:` or tape |
| `*fill n` | fills the **stock** screen's colour bytes with n (not the FILL of 5.2) |

There is no word that clears the chip's whole picture (stock `CLS` does not reach it): use `*mode` again, or `*cls` on a window.

In a program, numbers may be any expressions. Errors are stock reports (B out of range, J no such hardware).

```
10 *mode 2
20 INK 2: *box 40,40,100,60
30 *copy 40,40,100,60,150,100
40 *palette 2,255,128,0
50 PAUSE 0: *mode 0
```

Sprites (in the lab this prints `3 3 1`; on the board the last number is 0):

```
10 *mode 2
20 INK 6: *box 0,0,32,32
30 *shape 0,8,23
40 *sprite 0,100,100,0
45 *sprite 1,104,100,0
50 PAUSE 10
60 LET t=@touch(0): LET u=@touch(1): LET h=@hit(0,1)
70 *mode 0: PRINT t;" ";u;" ";h
```

### 5.6 From LeapNext

LeapNext's words are in 6.2. Its `y` counts from the top.

### 5.7 Demos

Two showpieces are in the card download's `FILES` folder. Both ran on the owner's board (2026-12-25).

| Demo | ROM set | Keys | Stop |
|---|---|---|---|
| AFTERGLOW, in assembly ([source](../demos/wow/README.md)) | CLASSIC + * COMMANDS | `J`, `"c:wow"`, ENTER | Q or Esc |
| LEAPSHOW, in LeapNext BASIC ([source](../demos/leapnext-show/README.md)) | LEAPNEXT | `load "leapshow"`, ENTER, ENTER, `run`, ENTER | Esc, then ENTER |

Tapes in `demos/`, run in CLASSIC + * COMMANDS. The card download has four of them as `CHIPS`, `SPRITES`, `FLIP` and `PICTURE`; copy others into `TAPES` under names of up to 8 characters. The `.asm` file beside each is a register-level example.

| Tape | Shows |
|---|---|
| `scld2-colours.tap` | 256 and 16 colours. SPACE steps on |
| `scld2-connect.tap` | mode 4: palette, letters, boxes, copies, asking the chip |
| `scld2-modes.tap` | text, lines and boxes in modes 3 and 4 |
| `scld2-flip.tap` | second picture, smooth scroll, animation, FLASH |
| `scld2-sprites.tap` | 64 sprites, mirroring, touching, 16 a line, a speed test |
| `scld2-speed.tap` | drawing times |
| `mouse.tap` | a sprite pointer on the whole picture, the buttons and the border, the three ports, what reading them costs (not in the download above) |
| `scld2-picture.tap` | a saved picture: `*load "" screen` |

## 6. LeapNext

A BASIC with no line numbers, a full-screen 64-column editor with coloured keywords, and about 465K free. It needs 512K, which the board has. Your program is kept over Reset; `NEW` clears it. The full manual is [docs/MANUAL.md in the LeapNext repository](https://github.com/nchiker/LeapNext/blob/main/docs/MANUAL.md).

Type a program line by line, then `run`. A line starting with `:` runs at once. `y` counts from the top.

### 6.1 All the words

| Area | Words |
|---|---|
| Flow | `IF`/`ELSEIF`/`ELSE`/`ENDIF`, `FOR`, `REPEAT`, `SELECT ON`, `GOTO label`, `PROC`/`CALL`, `DEF FN` (8 parameters; recursion about 10,000 deep), `WHEN ERROR` |
| Data | decimal maths, strings, arrays up to 4 dimensions |
| Screen | `PRINT`, `INPUT`, `MODE` 1-6, `CLS`, `BORDER`, `INK`, `PAPER`, `BRIGHT`, `FLASH`, `INVERSE`, `OVER`, `ATTR`, `PALETTE`, `AT`, `TAB`, `WINDOW`, `WINDOW SCROLL`/`PAN`, `FONT` |
| Drawing | `PLOT`, `LINE`, `CIRCLE`, `FILL`, `BLOCK`, `FRAME`, `INVERT`, `CPLOT`, `COPY x0,y0,x1,y1 TO x,y`, `POINT`, `PIXEL` |
| Motion | `PICTURE`, `FLIP`, `CAMERA`, `GRAB`, `SPRITE`, `MOVE` (many at once), `HIDE`/`SHOW`, `TOUCH`, `HIT` |
| Sound | `BEEP`, `CBEEP`, `SOUND`, `PLAY` (up to 3 voices, in the background, on the second chip) |
| Input, time | `INKEY$`, `KEY`, `STICK`, `PAUSE`, `SPEED`, `MAXSPEED` |
| Files | `SAVE`/`LOAD`/`VERIFY` (also `ALL`, `CODE`, `ARRAY`, `PICTURE`), `FILES` or `CAT`, `DELETE`, `COPY`, `OPEN`/`CLOSE`/`FPRINT`/`FLINE$` |
| Typed commands | `RUN`, `LIST`, `NEW`, `SAVE`, `LOAD`, `VERIFY` |
| Machine | `PEEK`, `POKE`, `USR`, `IN`, `OUT`, `REG`, `MEMCOPY` |

`FRAMES()` is the frame count.

### 6.2 Graphics

| Word | Does |
|---|---|
| `MODE n` | 1-6; clears the screen |
| `PALETTE c,r,g,b` | set a colour |
| `PLOT x,y`, `LINE x0,y0 TO x1,y1`, `CIRCLE x,y,r` | point, line, circle |
| `FILL x,y` | flood fill in the print colour. BREAK stops it |
| `BLOCK`, `FRAME`, `INVERT x0,y0,x1,y1` | filled box, outline, invert |
| `CPLOT x,y` | a 4 x 4 dot on a 64 x 48 grid |
| `COPY x0,y0,x1,y1 TO x,y [,picture]` | copy part of a picture (from the other picture may not work on the board) |
| `POINT(x,y)`, `PIXEL(x,y)` | set or not; colour number |
| `FONT address`, `FONT 0` | your own letters (768 bytes), or the built-in ones |
| `WINDOW n,left,top,w,h`, `WINDOW n`, `WINDOW`, `WINDOW SCROLL r`, `WINDOW PAN c` | windows 1-6 |
| `PICTURE draw,show`, `FLIP`, `CAMERA x,y` | the two pictures and the view |
| `GRAB shape,x,y`, `SPRITE n,x,y,shape[,flip]`, `MOVE n,x,y`, `MOVE array(,)[,first]` | sprites |
| `HIDE n`, `SHOW n`, `TOUCH(n)`, `HIT(n,m)` | sprites touched and overlapping |

In modes 1 and 2, colours 0-7 follow the 8 x 8 cell rule. Colour 0 (black) is see-through in sprites.

### 6.3 Examples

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

Files (more in section 7):

```
h = OPEN("log.txt", "w")
FPRINT h, "hello"
CLOSE h
h = OPEN("log.txt", "r")
PRINT FLINE$(h)
CLOSE h
```

### 6.4 Sound, keys, time

| Word | Does |
|---|---|
| `BEEP seconds, semitones` | a note; the program waits |
| `CBEEP ms, semitones, border` | a note with a border colour; keys stop while it sounds |
| `SOUND reg,value`, `SOUND chip,reg,value` | sound chip registers |
| `PLAY a$[,b$[,c$]]`, `PLAY ""`, `PLAY()` | tune on the second chip, stop, is one playing |
| `INKEY$()`, `PAUSE n` (0 = wait for a key) | keys, waiting in 1/60 s |
| `KEY(n)` | 1 while new key n (0-30) is held (never tried on a board) |
| `STICK(n)` | always 0: the board has no joystick |

### 6.5 Known limits

- Array subscripts past 32,767 give error 11, although `DIM` accepts sizes to 65,535.
- After BREAK in a `PROC` with a local array named like a loaded array, typed statements may show the local one. Do not use `CLEAR` in such a `PROC`.
- A key pressed during a run and not read dismisses the last screen when the program ends.
- In the 256-wide modes `CIRCLE`, `FILL`, `BLOCK` and `FRAME` wrap x and the radius at 256.
- `FILL` overwrites video banks 312-317 (fewer in modes 1-4). It is slower on the board than in the lab.
- `FONT address`: keep the space character blank. Text prints about half as fast in modes 1-2 with a font set. `font` and `window` are reserved words.
- `LOAD ... CODE` works only as a typed command.

## 7. Files

| ROM set | SD card `c:` | Tapes from the menu | Cartridges |
|---|---|---|---|
| CLASSIC (0) | no | yes | yes |
| CLASSIC + * COMMANDS | yes | yes | no (taken out) |
| LEAPG DESKTOP | yes | no | no (taken out) |
| LEAPNEXT | yes | no | no (taken out) |

`c:` is the folder `FILES` on the card. No computer is needed. `c:` needs `ROMS/STORAGE.BIN`; without it there is no `c:`.

### 7.1 Names and limits

- Names are 8.3 (up to 8 letters, a dot, up to 3). Case does not matter.
- Classic+*: a name with no dot gets `.TAP` (`c:hi` is `HI.TAP`). LeapNext's `OPEN`, `DELETE` and `COPY` use the name as written.
- No sub-folders from programs. `t:` or no prefix is the tape (Classic+*).
- Files open at once: Classic+* 3 streams plus one file acting as tape; LeapNext 3.
- A card with only one FAT, or with no checksums, is read only.
- A command moves on only while the program keeps waiting for it. Folder changes are written at close. An interrupted save or delete can be left half done: do not remove the card or power off then.
- Listings come in the card's order, not sorted.

### 7.2 Classic+* (stock words with `c:` names)

| Words | Does |
|---|---|
| `SAVE`, `LOAD`, `VERIFY`, `MERGE "c:name"` | every stock form: program, `LINE`, `CODE`, `SCREEN$`, `DATA`. No "Start tape" prompt |
| `CAT` or `CAT "c:"` | names, sizes, free bytes |
| `ERASE "c:name"` | delete |
| `OPEN #n,"c:name"` | stream for reading, or a new file for writing |
| `OPEN #n,"c:+name"` | append |
| `PRINT #n`, `INPUT #n`, `INKEY$ #n`, `LIST #n`, `CLOSE #n` | use and close it |
| `MOVE "c:a" TO "c:b"`, `MOVE "c:a" TO #n`, `MOVE #n TO "c:b"` | copy |
| `OPEN #3,"c:+log"`, then `LPRINT`, `LLIST`, `CLOSE #3` | print to a file |
| `*save "c:p" screen`, `*load "c:p" screen` | chip picture, modes 1-6 |
| `*tape` | let go of a file that is acting as the tape |

A file written by `SAVE` is a normal `.TAP`, and a normal `.TAP` loads with `LOAD "c:name"`. A game with several blocks loads them in turn with `LOAD ""`.

Close written files: `NEW` drops what was not yet written.

| Report | Means |
|---|---|
| F | no such file, or a bad name |
| J | no card, no storage, or the stream cannot be used |
| 4 | card full |
| R | end of the file during `LOAD` |
| D | BREAK (what was saved so far is kept, closed) |

```
10 PRINT "PIC"
20 SAVE "c:pic" SCREEN$
30 CLS : LOAD "c:pic" SCREEN$
40 OPEN #4,"c:log": PRINT #4;"hello": CLOSE #4
50 OPEN #4,"c:+log": PRINT #4;"again": CLOSE #4
60 OPEN #4,"c:log": INPUT #4;a$: INPUT #4;b$: CLOSE #4: PRINT a$;" ";b$
70 MOVE "c:log" TO "c:log2": ERASE "c:log"
80 CAT "c:"
```

Arrays and bytes: `SAVE "c:arr" DATA a()`, `SAVE "c:bytes" CODE 16384,100`. The card's demo: `LOAD "c:demo"` (then `RUN` if it does not start); it saves, reads back and times 16K.

### 7.3 LeapNext

| Words | Does |
|---|---|
| `SAVE "name"`, `LOAD`, `VERIFY` | the program as text (`.BAS`) |
| `SAVE "name" ALL` | program and arrays (`.LNS`) |
| `... CODE`, `... ARRAY`, `... PICTURE` | bytes (`.TAP`), an array (`.ARR`), a picture (`.TAP`) |
| `FILES` or `CAT` | list, with free bytes |
| `DELETE name$`, `COPY from$ TO to$` | delete, copy (give the extension) |
| `h = OPEN(name$, "r" / "w" / "a")` | open, handle 0-2 |
| `FPRINT h, string`, `FLINE$(h)`, `FEOF(h)`, `CLOSE h` | write a line, read a line (up to 255 characters), at end, close |

`LOAD ... CODE` works only as a typed command. Handles stay open after an error or BREAK.

| Run error | Means |
|---|---|
| 21 | no card or storage |
| 22 | file not found |
| 23 | bad name or drive |
| 24 | card full |
| 25 | read only |
| 26 | read or write failed |
| 27 | no free handle, or a bad handle |
| 28-31 | underrun, aborted, wrong state |

```
h = OPEN("log.txt", "w")
FPRINT h, "hello"
FPRINT h, STR$(42)
CLOSE h
h = OPEN("log.txt", "a") : FPRINT h, "more" : CLOSE h
h = OPEN("log.txt", "r")
REPEAT rd
  IF FEOF(h) THEN EXIT rd
  PRINT FLINE$(h)
END REPEAT rd
CLOSE h
COPY "log.txt" TO "b.txt"
DELETE "log.txt"
```

### 7.4 The card

| On the card | Is |
|---|---|
| `ROMS/<set>/` | one folder per menu entry (up to 9) |
| `ROMS/CLASSIC` | the stock ROM (row 0). Must be there |
| `ROMS/CLASSICX`, `LEAPG`, `LEAPNEXT` | the other sets |
| `ROMS/DEFAULT.TXT` | line 1: the folder name the countdown starts, or `NONE`; line 2 (may be left out): seconds to wait, 3, 6, 10 or 30. Setup writes it |
| `ROMS/STORAGE.BIN` | the program behind `c:` |
| `TAPES/*.TAP` | tapes for the menu |
| `CARTS/*.DCK` | cartridges |
| `FILES/` | the `c:` drive (the download has `DEMO.TAP`, `TS2068.TAP`, `WOW.TAP`, `EARTH.TAP`, `EARTH.PAL`, `LEAPSHOW.BAS`, and the desktop's `*.LGP` programs and `WELCOME.WRI`) |

The download's `TAPES` holds `CHIPS`, `SPRITES`, `FLIP`, `PICTURE`, and `CARTS` holds `TEST.DCK`.

**Your own ROM set (add your own ROM).** Each folder in `ROMS` is one line of the menu.

1. Make a folder inside `ROMS` with a short name (8 characters or fewer), for example `MYSET`.
2. Put your ROM in it as `HOME.ROM`, exactly 16,384 bytes. Add `EXROM.ROM`, exactly 8,192 bytes, only if yours differs from the stock one.
3. Add `NAME.TXT`, a plain text file with one line: the name the menu shows.
4. Show the menu again (hold S1 for 2 seconds) and press the set's number.

Either copy the folder to the card in a PC, or send the files while the menu is up, from a copy of the repository (needs Node.js and sjasmplus):

```
node tools/fpga-send.mjs HOME.ROM --to ROMS/MYSET
node tools/fpga-send.mjs NAME.TXT --to ROMS/MYSET
```

A file with another name is renamed as it goes: `node tools/fpga-send.mjs myrom.bin --to ROMS/MYSET --as HOME.ROM`. To remove the set, delete its folder in a PC. Do not change `ROMS/CLASSIC`: the menu's row 0 needs it.

If the number is red or a message appears, see the menu messages (section 2.5); the usual cause is a file of the wrong size.

All the files a set can have:

| File | |
|---|---|
| `HOME.ROM` | 16,384 bytes (left out: the stock one) |
| `EXROM.ROM` | 8,192 bytes (left out: the stock one) |
| `BANKS.BIN` | command banks: whole 8K banks, 1-228 (optional). Only sets with banks get `c:` |
| `NAME.TXT` | the menu name |
| `NEEDS.TXT` | words: `MEMORY 512K COMMANDS STORAGE DMA SPEED AY2 KEYS2 SCLD2` are accepted. `NETWORK`, `PI` are refused (a board with an older build also refuses `AY2`, `KEYS2` and `SCLD2`) |
| `SPEED.TXT` | `1`, `2`, `4` or `8` |

### 7.5 Tapes from the card

Press `T` in the menu, pick a tape, start Classic or Classic + * commands, then type `LOAD ""` (keys `J`, `"`, `"`, ENTER). The tape plays by itself, with sound. LeapNext does not load tapes. A tape may be up to 1 MB. A tape and a cartridge take each other out. Loading a tape this way works on the board.

Demos for Classic+*: `gateway.tap` (ports, registers, `*` words), `memory.tap`, `speed.tap`, `chips.tap` and the `scld2-*.tap` of 5.7.

### 7.6 Cartridges

`.DCK` files in `CARTS`. Press `C` and pick one: it is loaded and CLASSIC starts at once (a cartridge runs only under CLASSIC; with no `ROMS/CLASSIC` the menu stays). Opening the menu again keeps it in; 0 starts it again, `C` then `N` takes it out, and any other ROM takes it out. Pages in the DOCK and EXROM banks work, read-only or writable; HOME pages do not. What is written into cartridge RAM is lost at power-off. `TEST.DCK` (source `demos/cart-test.asm`) checks each kind of page and times code run from the cartridge and from RAM (517 and 517 in the lab). A key press leaves it for BASIC; a reset or `NEW` starts it again until it is taken out. Cartridges, games among them, have run on the owner's board (2026-12-25).

### 7.7 Storage registers (machine code)

| Register | For |
|---|---|
| `$C0` | version |
| `$C1` | status: 0 busy, 1 error, 2 end of file, 3 card there, 4 read-only, 5 open |
| `$C2` | command: 1 open to read, 2 open to write, 3 append, 4 close, 5 flush, 6 erase, 7 list (16 entries of 16 bytes), 8 info, 9 abort, 11 discard |
| `$C3` | error: 1 no card, 2 not found, 3 bad name, 4 full, 5 read-only, 6 read/write failed, 7 too many open, 8 underrun, 9 aborted, 10 wrong state |
| `$C4` | handle 0-3 |
| `$C5-$C6` | bytes ready |
| `$C7` | data, and names |
| `$C8-$CB` | result or argument |
| `$CC` | XOR of the data |

Keep reading status while a command runs: the work is done only then.

### 7.8 Files from the PC (no card moving)

With the board on its menu (hold S1 for 2 s) and the USB cable plugged in:

```
node tools/fpga-send.mjs game.tap rom.dck              # .tap to TAPES, .dck to CARTS, others to FILES
node tools/fpga-send.mjs HOME.ROM --to ROMS/MYSET      # any folder, made if missing
node tools/fpga-send.mjs long-name.tap --as LONG.TAP   # names on the card are 8.3
node tools/fpga-send.mjs --list TAPES                  # what is on the card
```

Nothing is pressed on the machine; the menu reads the card again when the tool ends. A file is read back from the card and its CRC compared before it takes its place, so a failed or cut-off send leaves the old file (or none). The tool needs node and sjasmplus; the port is `/dev/ttyUSB1` unless `--port` says otherwise. Measured on a board, 2026-12-26, at 115200: 202 KB in 23 s (8.6 KB/s). `--baud 460800` has not been tried on a board. How it works: `fpga/SEND.md`.

## 8. Developer tools (debug build only)

The release build takes no orders over USB (its menu only takes files, 7.8). For a closer look, build and load a debug build (it also has more on screen for the developers):

```
node fpga/build/build.mjs ts
openFPGALoader -b tangnano20k out/fpga/build/ts/impl/pnr/ts.fs
```

The report comes on the second serial port (pin 69). Sending needs the computer wired to pin 70.

| Tool | Does |
|---|---|
| `node tools/fpga-read.mjs --machine` | reads the board's report. It should say `CLOCK OK` |
| `node tools/fpga-keys.mjs P 2 SS+K 2 ENTER` | types keys |
| `node tools/fpga-screen.mjs` | reads the stock screen back as text and a picture |
| `node tools/fpga-load.mjs --leapnext-build --speed 4` | sends a ROM set over USB |
| `node tools/fpga-tape.mjs FILE.tap --play` | sends a tape |

These were not run for this guide.

## 9. Not in this build

- Real network connections (`w:`, `n:`). The download has the machine's side; it has passed on the board only with a pretend helper in a Pico firmware built from source (2026-12-26; `fpga/PICO_BRIDGE.md`). A real network needs a Pico 2 W and is not built.
- The video ROM for 64 columns in modes 3-6 (stock text there is 32 columns, stretched; section 5).
- HOME cartridge pages.
- A joystick.
- A matrix or PS/2 keyboard for the new keys. The board has pins for a 2068 key matrix (rows 26,27,16,15,28,25,29,30; columns 73,74,80,85,77), never tried.

## 10. Report a problem

Send:

1. What you did: the exact keys or a short program, from power-up.
2. The ROM set (menu name) and, for LeapNext, which build.
3. The speed (`*speed` value, `SPEED()`, or `OUT 39,8: PRINT IN 47`).
4. What you saw and what you expected. A photo of the screen helps.
5. Whether the lab shows the same with the same ROM. If it does, it is the ROM's problem. If only the board does, it is the hardware's.
6. The bitstream (file name or commit), your monitor, keyboard and card.

**If nothing types:** a slowly blinking Pico LED means no keyboard was found (try a plain wired one). Otherwise check the wire to pin 71.

## 11. How the examples were checked

Run in the JavaScript lab, set up like the board (no video ROM, 1,792K, SCLD 2, 8x): the Classic+* programs for memory, sound, windows, sprites, the circle and fill, the `c:` words; and LeapNext programs for drawing, `PLAY`, sprites, `FLIP`, windows, files and mode 4. `*speed` was checked with typed lines. Not checked by running: the `*dma` screen restore (no errors, the picture not compared), the `INPUT #n` window word, what colours and shapes look like, and anything on a board. None of this was run on a board for this guide.
