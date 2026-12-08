# Handoff: what comes next (owner, 2026-12-07)

## Where it stands (2026-12-08, after step N)
- **Networking (step N) is built, reviewed twice and pushed** (`NETWORK.md`, `NETWORK_END_REVIEW.md`): `w:` reads the
  web, `n:` links machines, the "Network" demo. Not tried against a real web site by a test, between two computers or on a
  Pi 400.
- `--everything` on `e2eb25a`: `page` and `pi-demos` failed under `--jobs 4` and passed alone (as in earlier runs; they
  probably belong with the tests that run alone, not changed).
- **Pi 400:** the card still has `a263909` (before networking); on it the 12 demos and `*store`/`*fetch` passed
  (`measurements/pi400-demos-store-fetch-2026-12-08.md`).
- The public site (GitHub Pages) now publishes `main`.
- Asked, not answered: make the lab check for newer ROM and demo files, so a cached ROM cannot meet a newer demo.
- Owner's: the two-window typed test (`NETWORK.md`), the `*store`/`*fetch` typed test on the Pi.
- The earlier open items are in `HANDOFF_PI_CARD.md`, "Other open items" and "Owner's".

## Order (agreed)
1. **Networking, by channels, and linking machines as Sinclair did** (`MACHINE_PLAN.md` 4.9). Design first, then an
   Opus review of the plan. Settle: names for the web and for another machine, long addresses, what `INPUT #` and
   `MOVE` do with a web file, how two machines connect in the browser, Pi 400 and FPGA, and what a downloaded program
   may reach (`PI_HARDWARE.md`). `CHANNELS_STUDY.md` has the Sinclair and QL forms.
   **Planned and reviewed 2026-12-08 (`NETWORK_PLAN.md`); Done 2026-12-08.**
2. **DMA to and from devices** (owner, 2026-12-08): files first (`MOVE`, `SAVE`, `LOAD`; the Z80's byte loop limits `MOVE`
   today), then network copies. The DMA's place 3 is kept for devices; nothing is designed behind it.
3. **A word that moves many sprites from a table** in one statement (owner, 2026-12-08). Not designed.
4. **Keyboard registers.**
5. **Window input:** `INPUT #n` and `INKEY$ #n` on a window (both report J today). With it,
   **printing to a file** (owner, 2026-12-07): `LPRINT` and `LLIST` into a file. Not designed; redirecting the stock
   printer stream is not checked.
6. **Showcase demo** (owner, 2026-12-07): sprites, 256 colours, smooth scrolling and both sound chips at once, using
   what is built (no new hardware). It explains itself on screen. Not designed; check it runs at full speed on the Pi.
7. **Pi card build** (`HANDOFF_PI_CARD.md`, `PI_CARD_BUILD_PLAN.md`), once the parts above are in.
8. **Hardware words for the Pi device** (pins, clock, temperature; later I2C, SPI, mouse). Serial is on hold (owner, 2026-12-07; modern
   machines have no serial port; a USB-carried serial channel was discussed).

Other channel items noted as "later", not placed in the order and not checked against the code: borders and drawing in
a window; placing the stock view (`*stockscreen`).

Other "wow" ideas, not agreed: a two-player game over the link; sampled sound fed by DMA; raster effects ("copper").
