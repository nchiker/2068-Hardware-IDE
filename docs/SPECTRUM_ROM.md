# A Sinclair Spectrum ROM on the board (notes, 2026-12-31; parked by the owner, not needed yet)

**Tried:** the 48K Spectrum ROM boots in the browser core with the 2068's hardware; its copyright line shows and `PRINT 2+2` gives 4.
**Not tried:** anything on the board or a Pi 400, tapes, games.

**To put it on the card** (no FPGA change), a set `ROMS/SPECTRUM/`:

| File | Contents |
|---|---|
| `HOME.ROM` | the 16K Spectrum ROM (on the owner's computer: `/usr/share/spectrum-roms/48.rom`) |
| `NAME.TXT` | `Spectrum 48K` |
| `EXROM.ROM` | 8K of filler, only for tapes from the menu's `T` page |

**The filler (from reading `fpga/rtl/board/ts_tape.v`, F-172; not tried):** a set with no `EXROM.ROM` borrows Classic's, and a card tape then waits
for a fetch in the 2068's tape loader, which a Spectrum never makes. With another EXROM the tape should start when the program listens.

**Differences from a real Spectrum:** 60 Hz, so frame-timed games and music run about 20% fast; most 128K games have no sound (the sound chip's
ports differ); exact-timing games may glitch; the board has no joystick.

**Not in the public download:** the ROM is not ours to publish.
