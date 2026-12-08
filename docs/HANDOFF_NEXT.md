# Handoff: what comes next (owner, 2026-12-07)

## Where it stands (2026-12-08)
- `*store` and `*fetch` are built, reviewed (`STORE_FETCH_PLAN.md`) and part of the "Added memory" demo. `dma` was
  merged into `main`; both pushed at `a263909`. Work continues on either; they were the same at the merge.
- Full run: 101 passed, `page` and `pi-demos` failed under `--jobs 4` and passed alone. `pi-demos` has failed in three
  parallel runs; it probably belongs with the tests that run alone (not changed).
- **Pi 400:** build `a263909` is on the card. All 12 demos at 100% speed with no sound gaps, and `*store`/`*fetch`
  typed by key events worked (`measurements/pi400-demos-store-fetch-2026-12-08.md`). Not typed on its own keyboard.
- Owner saw the "Added memory" demo (2026-12-08): no issue with its length. Still the owner's: typed test
  `DIM n$(32): LET n$="CHARLIE": *store 0,0,n$` then `LET n$="": *fetch 0,0,n$: PRINT n$`.
- The earlier open items are in `HANDOFF_PI_CARD.md`, "Other open items" and "Owner's".

## Order (agreed)
1. **Networking, by channels, and linking machines as Sinclair did** (`MACHINE_PLAN.md` 4.9). Design first, then an
   Opus review of the plan. Settle: names for the web and for another machine, long addresses, what `INPUT #` and
   `MOVE` do with a web file, how two machines connect in the browser, Pi 400 and FPGA, and what a downloaded program
   may reach (`PI_HARDWARE.md`). `CHANNELS_STUDY.md` has the Sinclair and QL forms.
   **Planned and reviewed 2026-12-08 (`NETWORK_PLAN.md`); N1 and N2 (`w:`) built and reviewed; `n:` next.**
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
