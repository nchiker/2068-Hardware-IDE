# TS2068 Hardware Lab

A hobby project for playing "what if" with Timex Sinclair 2068 hardware: a faster processor, more memory,
better graphics, more sound. Change the processor speed and video delays while the machine runs, add memory and the invented
SCLD 2 video chip, watch the memory map, run sixteen demos, and time one program on two machines. It also runs on a Raspberry Pi 400
from an SD card (the card image is on the project's Releases page: `docs/PI_QUICKSTART.md`; release 1 has been booted on a Pi 400 and updated from the lab to
releases 2 and 3).
The front page, with pictures of the demos, is <https://nchiker.github.io/2068-Hardware-IDE/>; the lab itself is at `/lab/` there.

## On an FPGA board

The machine also runs on a Tang Nano 20K board with an SD card and a Raspberry Pi Pico for a USB keyboard.

- **Downloads and setup steps:** <https://nchiker.github.io/2068-Hardware-IDE/fpga/> (the download of 2026-12-31 adds the LeapG desktop in place of Leap V2, a USB mouse, a way back to the board's menu from software (`*menu`)
  and tidier menu keys; the menu and `*menu` were tried on the board with it; its network part has only been tried with a pretend helper, and no real network connections work yet)
- **Features in detail, what has been tried on a board and what has not:** [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md)
- **Sources:** `fpga/`. LeapNext, its BASIC, is at <https://github.com/nchiker/LeapNext>.
- **Demos for the board:** [AFTERGLOW](demos/wow/README.md) and [LEAPSHOW](demos/leapnext-show/README.md).

## Run it
```
node tools/serve.mjs --open
```
This serves the app on your computer only and opens it in your browser. No packages and no build step.

- **Load…** takes a cartridge (`.dck`), a tape (`.tap`, `.tzx`), your own ROM (`.rom`, 16K HOME or 8K EXROM) or
  a machine file (`.ts2068.json`). You can also drop a file on the page. For a tape, the app types `LOAD ""` and
  says **Loaded** when it is done (or that nothing has started). A tape that holds only a picture
  (`demos/scld2-picture.tap`) fits the * commands ROM and the SCLD 2 and types `*load "" screen`. **Reset** puts
  a tape back at its start.
- **One panel, on the left, in four tabs** (below the picture, behind **Lab**, in a window 600 pixels wide or less):
  - **Machine:** ROM; **Processor** and **Video delays** (8x is experimental, and no real 2068 runs faster than 1x,
    so delays at higher speeds are an assumption); **Memory** (48K, +128K, +512K, +1,792K), **Video**, **Extras**;
    a box that says what differs from a stock TS2068; **Stock machine** (a true stock 2068 with nothing in it),
    **Save…** (the file is named after the machine) and **Open…**.
  - **Demos:** sixteen demos with their own names. Each fits what it needs and restarts the machine.
  - **Look:** **Memory** (what the processor sees now, one square per added 8K bank), **Video** (a cost estimate,
    **Test picture**, **Stock picture**, the live colour count, Red/Green/Blue sliders and the palette) and **Pi**.
  - **Compare:** machine A (yours) against machine B (a 48K stock machine with another speed or video delays), one
    sentence and two bars. It links to the speed page (`app/speed.html`), which links back.
- A change that restarts the machine says **Machine restarted**, and asks first (in the page) if you have typed
  since it started. Cartridges, tapes, ROMs and settings are remembered. **Eject** takes out the cartridge, tape
  and your own ROMs. A running program's memory is not saved.
- **Keys** shows what the PC keys do. **F9** moves from the 2068 to the buttons and menus (Tab goes on from
  there); **Esc** comes back to the 2068. At 900 pixels wide or less, Sound, Joystick, Paste, Keys and Full screen
  are under **More**.
- **ROM** (Machine tab): *Classic TS2068*, where one key types a keyword, or *Leap V2*, where you type words in
  full. In Leap: Esc is BREAK, Insert adds a line, **Shift+Delete** deletes a line, F1-F4 type `load ""`, `run`,
  `list`, `save "`, and keys Leap has no use for (Tab, Alt, Caps Lock, Page Up / Down) do nothing.
- **Classic keys** are where PC habits expect them, and punctuation types itself:

  | PC key | TS2068 | PC key | TS2068 |
  |---|---|---|---|
  | Ctrl | SYMBOL SHIFT | Esc | BREAK |
  | Alt | EXTEND MODE | Tab | EDIT |
  | Shift | CAPS SHIFT | Caps Lock | CAPS LOCK |
  | Backspace | DELETE | Page Up / Down | TRUE / INVERSE VIDEO |
  | Windows key | GRAPH (if your desktop passes it on) | F1 F2 F3 F4 | type `LOAD ""`, `RUN`, `LIST`, `SAVE "` |

  F1 to F4 work at the start of a line with the stock ROM. A browser keeps some shortcuts, such as Ctrl+W, for
  itself: the page asks before closing while Ctrl is down, and **Full screen** gets more keys where the browser
  allows it.
- **Joystick** turns the arrow keys and Space into joystick 1; Space then does not type. A game pad works too.
- **Paste**: **Ctrl+V** (Cmd+V on a Mac) or the **Paste** button types the text on your clipboard into the 2068, key
  by key, about 20 characters a second with a Leap ROM (less with the classic ROM). Each new line is ENTER. Any key,
  Reset, or leaving the page stops it; that key is not typed. Characters the machine cannot type are skipped and
  counted in the message line. **Right Ctrl+V** is still SYMBOL SHIFT+V, and `/` types from its own key as before.
  - With **Leap V2** and **LeapNext** a key is pressed only when the ROM is waiting for one, so a long line or a
    slow one loses nothing. A program that reads `INKEY$` without ever waiting holds the paste until you stop it.
    After a command that leaves output on the screen, the next pasted key dismisses it, as a typed one would.
  - On **LeapNext** each line's leading spaces are left out: its editor indents a new line itself.
  - With the **classic** ROM one key types a keyword, so a program listing does not arrive as written. Text inside
    quotes, after `REM`, or typed at an `INPUT` does.

## Added memory and SCLD 2 (invented hardware)
Pick **Memory** and **Video**, or press a demo on the **Demos** tab: up to 1,792K of banked RAM, and 256x192 pictures in 16 or
256 colours. The stock ROM does not use them; programs do, through ports `$27` and `$2F`. See `docs/SCLD2.md`.

**ROM → Classic + * commands** adds commands to BASIC with no setup in the program and no change to the ROM:
`*PUT n` and `*GET n` keep screens in added memory; `*dma` copies and fills memory; `*store` and `*fetch` keep tables of strings and numbers there; `*SOUND chip,register,value` plays a second sound chip;
`*MODE`, `*COLOUR` and `*ERASE` drive the new picture
(`docs/COMMANDS.md`).

## Raspberry Pi
Choose **Extras: Raspberry Pi hardware** to give 2068 programs a Pi's pins, clock and temperature (pretend ones
unless run on a Pi with `tools/pi-bridge.py --gpio`, which has not been tried on a Pi). See `docs/PI_HARDWARE.md`.

## Where things are
`docs/STATUS.md` (where the work stands) · `docs/PROJECT_PLAN.md` · `docs/ACCURACY.md` (what is measured and what
is not) · `docs/DEVICE_INTERFACE.md` · `CREDITS.md` and `LICENSE` (parts are not under the MIT licence).
