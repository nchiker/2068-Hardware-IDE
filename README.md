# TS2068 Hardware Lab

A hobby project for playing "what if" with Timex Sinclair 2068 hardware: a faster processor, more memory,
better graphics, more sound. **Release 0.2** is the first usable lab: change the processor speed and video
delays while the machine runs, watch its memory map, and time one test program on two machines.

## Run it
```
node tools/serve.mjs --open
```
This serves the app on your computer only and opens it in your browser. No packages and no build step.

- **Load…** takes a cartridge (`.dck`), a tape (`.tap`, `.tzx`), your own ROM (`.rom`, 16K HOME or 8K EXROM) or
  a machine file (`.ts2068.json`). You can also drop a file on the page. For a tape, the app types `LOAD ""`.
- **Machine** (left): pick a preset, or a processor speed and video delays. 8x is experimental, and no real 2068
  runs faster than 1x, so delays at higher speeds are an assumption. **Save machine** keeps the choice as a file.
- **Memory** and **Compare** (right): what the processor sees now; and a test run on this machine and another,
  showing 2068 time and, separately, how fast your computer simulated it.
- Cartridges, tapes, ROMs and settings are remembered. **Eject** goes back to a plain machine. A running
  program's memory is not saved.
- **ROM** (left panel): *Classic TS2068*, where one key types a keyword, or *Leap V2*, where you type words in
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
- **Arrows + Space: joystick** (the **Arrows** button) turns the arrow keys and Space into joystick 1; Space then does not type. A game pad works too.

## Added memory and SCLD 2 (invented hardware)
Pick **Memory** and **Video**, or press a demo button: up to 1,792K of banked RAM, and 256x192 pictures in 16 or
256 colours. The stock ROM does not use them; programs do, through ports `$27` and `$2F`. See `docs/SCLD2.md`.

**ROM → Classic + * commands** adds commands to BASIC with no setup in the program and no change to the ROM:
`*PUT n` and `*GET n` keep screens in added memory; `*MODE`, `*COLOUR` and `*ERASE` drive the new picture
(`docs/COMMANDS.md`).

## Raspberry Pi
Choose **Extras: Raspberry Pi hardware** to give 2068 programs a Pi's pins, clock and temperature (pretend ones
unless run on a Pi with `tools/pi-bridge.py --gpio`, **not yet tried on a Pi**). See `docs/PI_HARDWARE.md`.

## Where things are
`docs/STATUS.md` (where the work stands) · `docs/PROJECT_PLAN.md` · `docs/ACCURACY.md` (what is measured and what
is not) · `docs/DEVICE_INTERFACE.md` · `CREDITS.md` and `LICENSE` (parts are not under the MIT licence).
