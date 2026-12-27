# Credits

## TSRun, by Josef Jelínek

[TSRun](https://github.com/josef-jelinek/TSRun) is a browser emulator for the Timex Sinclair 2068.
Josef gave the owner of this project permission to use it (reported by the owner, 2026-11-28), and has given the
go-ahead for publishing the copied files (reported by the owner, 2026-11-30).
TSRun has no licence file, so any code taken or adapted from it:

- says so in its file header,
- stays out from under this project's MIT licence unless Josef agrees otherwise.

Adapted from TSRun:

| File | From TSRun |
|---|---|
| `core/tsrun/ay.js`, `tape.js`, `dock.js` | the sound chip, the TAP/TZX player and the `.dck` reader, **copied unchanged** below a header (see `core/tsrun/README.md`) |
| `app/tsrun/sound.js`, `sound.worklet.js` | playing the samples through the browser, **copied** below a header. `sound.worklet.js` is unchanged; `sound.js` has two marked additions (the invented second AY's channels are added to the first chip's; a volume: one gain node and `setSoundVolume`) |
| `core/sound.js` | mixing and sample timing (its `renderAudioTo`, `ulaRunTo`, `setUlaLevel`) |
| `core/tape-deck.js` | noticing a loader, and stopping the tape (its `noteTapeRead`, `stopTapeIfLoaderIdle`) |
| `core/scld.js` | which memory each screen mode shows, flash and colour selection (its `paintScreenSpan`); the picture's geometry in `core/raster.js` also matches TSRun's |

The tests and `spike/` also run TSRun from a local `../Leap-IDE/tsrun` checkout (as an oracle, and for the stock
ROM files); those are not copied here. `core/z80.js` is this project's own.

## Leap (the owner's own project)

- `rom-video/build.mjs` (`SCROLL_COPY`): the scroll copy in the 32 x 24 screen bank (modes 1-2) copies with `LDI` in runs of 16
  instead of `LDIR`, the method of Leap's `GFX_SCROLL_OUTPUT_UP` (`~/Projects/Leap-Cartridge/leap/kernel/graphics/graphics.asm`,
  MIT). Only the idea and the 16-`LDI` loop are Leap's; the surrounding code is stock's (`SCRL`, `$0939`). Mode 0 uses stock's ROM unchanged.

## Also
- `app/pc-keyboard.js` (since rewritten) and the headless-browser test helper `tests/browser-lib.mjs` grew from
  the owner's Leap IDE.
- The stock TS2068 ROMs in `roms/` have their own terms: see `roms/README.md`. For the Sinclair and Amstrad code in
  them: "Amstrad have kindly given their permission for the redistribution of their copyrighted material but retain
  that copyright" (the note Amstrad's 1999 statement asks for).

## FPGA build (GPL-3.0 allowed)

The owner decided on 2026-12-17 (`PROJECT_PLAN.md` D15) that the FPGA build may use GPL-3.0 code. So:

- the simulator, the app and the docs stay MIT, and so does HDL we write ourselves;
- any file taken or adapted from a GPL project says so in its header, keeps its licence, and gets a row here;
- the combined FPGA design is GPL-3.0, so each bitstream released goes out with its full source;
- no GPL-2.0-only code (it cannot be combined with GPL-3.0), and no board that refuses a bitstream its owner built.

One GPL file set is in this repo: JT49 (below, GPL-3.0 or later, `fpga/vendor/jt49/`). The other reused core, T80, is BSD-style (below). A candidate not used so far: NextNano (`github.com/RetroSilicon/NextNano`, GPL-3.0).

### JT49 (AY-3-8910 / YM2149 sound chip), vendored in `fpga/vendor/jt49/`

Jose Tejada Gomez, JT49, GPL-3.0 or later; jotego/jt49 commit `947e2e1` (2026-11-09), six files verbatim, each with its own GPL header, plus one patch (`fpga/vendor/jt49/patches/0001-eg-16-levels.patch`, F-40: a 16-level envelope as the AY-3-8912, with a dated notice of modification in the patched file), and upstream's `LICENSE` (`fpga/vendor/jt49/SOURCE.md`). Used behind our own `fpga/rtl/stock/ts_ay.v` (MIT). The owner confirmed the GPL-3.0 use on 2026-12-19 (F-19). A bitstream that includes it goes out with its full source.

### T80 (Z80 core), vendored in `fpga/vendor/t80/`

Daniel Wallner (T80, 2001-2002), MikeJ (2005), Sorgelig (2018) and others; BSD-style notice kept in each file and in
`fpga/vendor/t80/LICENSE`; mist-devel/T80 commit `1a7364c` (`fpga/vendor/t80/SOURCE.md`). A bitstream that includes it must reproduce the
notice in its documentation. Our changes are patch files (`fpga/vendor/t80/patches/`); the bench-only patch is never part of a build.

### Published bitstream (developer preview, 2026-12-19)

(Now: the current download holds no Timex ROM; the stock ROM is read from the SD card, and the ROM files are in the card zip. The older
bitstreams, still offered on the page, hold it.)

The owner decided on 2026-12-19 that the board bitstream containing the stock ROMs may be published on the public site, on the same
footing as the ROM files the web lab already publishes (`roms/`, see `roms/README.md`: Amstrad's permission note above applies to the
code in them). The bitstream (`site/fpga/`, page `fpga/` on the site) is built from this repository at the commit named on its page and
goes out with that source. Its notices: T80's BSD-style text in `site/fpga/LICENSE-T80.txt` (a copy of `fpga/vendor/t80/LICENSE`),
JT49's GPL-3.0 in `site/fpga/LICENSE-JT49-GPL-3.0.txt` (a copy of `fpga/vendor/jt49/LICENSE`); the combined design is GPL-3.0.

## ts2068-p4

[timex-sinclair-projects/ts2068-p4](https://github.com/timex-sinclair-projects/ts2068-p4), GPL-2.0-or-later. Used
as a reference for hardware facts and as an outside test tool (its timing probe). No code or files from it are in
this repo.

## Fira Sans

The lettering of the Pi's boot logo (`pi/plymouth/ts2068/logo.png`) is drawn with Fira Sans (SIL Open Font Licence).
The font files are not in this repo.

## Hardware reference

Timex Sinclair 2068 Technical Manual (Timex Computer Corporation).

Timex, Sinclair and ZX Spectrum are trademarks of their owners; this project is not affiliated with them.

## Photograph

`demos/leapnext-show/EARTH.TAP` and `EARTH.PAL` are made from NASA's photograph AS17-148-22727 (Apollo 17, 7 December
1972). Credit: NASA. Source and terms: `demos/leapnext-show/README.md`.

`demos/leapnext-show/TS2068.TAP` is made from a photograph from timexsinclair.com, used with the permission of David Anderson,
the site's owner, who is working on this project with its owner. It is not under this project's licence.
Source: `demos/leapnext-show/README.md`.
