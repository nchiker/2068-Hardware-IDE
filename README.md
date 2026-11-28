# TS2068 Hardware Lab

A hobby project for playing "what if" with Timex Sinclair 2068 hardware: a faster processor, more memory,
better graphics, more sound. **Release 0.1** is the stock machine in a web page.

## Run it
```
node tools/serve.mjs --open
```
This serves the app on your computer only and opens it in your browser. No packages and no build step.

- **Load…** takes a cartridge (`.dck`), a tape (`.tap`, `.tzx`) or your own ROM (`.rom`, 16K HOME or 8K EXROM).
  You can also drop a file on the page. For a tape, the app types `LOAD ""` for you.
- Cartridges, tapes, ROMs and settings are remembered. **Eject** goes back to a plain machine. A running
  program's memory is not saved.
- Keys do what is printed on your PC keyboard. `Esc` is BREAK, `Tab` is extended mode. **Arrows: joystick** turns
  the arrow keys and Space into joystick 1. A game pad works too.

## Where things are
`docs/STATUS.md` (where the work stands) · `docs/PROJECT_PLAN.md` · `docs/ACCURACY.md` (what is measured and what
is not) · `docs/DEVICE_INTERFACE.md` · `CREDITS.md` and `LICENSE` (parts are not under the MIT licence).
