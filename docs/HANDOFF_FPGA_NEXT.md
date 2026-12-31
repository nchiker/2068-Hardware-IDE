# Handoff: FPGA work (updated 2026-12-27, evening)

Read `CLAUDE.md` ("Settled for the FPGA": do not reopen), `docs/STATUS.md` and `docs/HANDOFF_FPGA_RUN.md` (standing rules).
The previous handoff (2026-12-25) is in git history; its items 1-4 are done.

## Where it stands
- **Flash holds `out/board-session/menureg-release.fs`** (2026-12-31). Before it: `out/board-session/watch2-release.fs` (`c975f951…`, written and verified 2026-12-28): screen watch in modes 3-6 (F-236) and the chip trims (F-235); restore image `sc3-release.fs`. The owner ran the check program on it (2026-12-28): check 13 passed at the monitor, a tape loads from the `T` menu; check 5's failure was the test's (fixed, `446f0b9`). The public download has these (published 2026-12-28).
- **Done (passed on a debug build, in flash):** 1. RAM disk `m:`. 2. Sprite overlap `$84`. 3. The screen watch (stock `PRINT` and `PLOT` in modes 1 and 2), part 1 of item 3. SC3, the lost video write (F-234). Details: top of `docs/STATUS.md`.
- **The public download was republished 2026-12-31** with the flash build (`menureg-release.fs` `d2a30dd6…`, restore `mouse-release.fs`), card files from `1f6676b` (same LeapNext `6391bcb1effc`) and the mouse Pico file. Earlier (the second publication of 2026-12-28): `watch2-release.fs`, and a card zip from `960c481` with the new `STORAGE.BIN` and LeapNext `6391bcb1effc`. Not tried: the sprite-loop fix by eye, LeapNext with this bitstream, the zip on a fresh card.

## To pass to LeapNext when its session is open again
`manual/leapnext.html` (built from LeapNext's `docs/MANUAL.md`) is out of date since the download of 2026-12-28 (`94f6e6f`): it says `HIT`, `m:` and `PLAY` need a newer build than the public one, that the download has LeapNext `925600560c4b`, and that faster scrolling with a window open and card pull-out are untried (both passed 2026-12-27). Since the second download of 2026-12-28 also: the public download shows stock `PRINT` and `PLOT` in modes 3-6 and has `$5A`. Line numbers: 106-119, 134-135, 715, 751, 824 of the built page. Also the trims row (F-235) in `docs/LEAPNEXT_CHANGES.md`: nothing changes for LeapNext, but not yet sent.

## The owner still has to check by eye
**Passed, owner at the board (2026-12-27):** `LOAD "c:check"` (`docs/OWNER_CHECK.md`) on the flash release build: every Classic + \* check passed except card out and in, skipped (the owner cannot reach the card with the USB-C power cable plugged in). Program 2 (LeapNext, `c:checkln`) also passed, every check. Card out and in (check 11) passed too, the same day. Saving a LeapNext program on `m:` and loading it (by-hand item 6) passed too (the owner, by hand, 2026-12-27, relayed by the LeapNext session). Still to do: items 1-5 of the by-hand list in `docs/OWNER_CHECK.md`.

- Power-up from flash: the menu appears.

## Left
- Item 3: the screen watch covers modes 3-6 (F-236, characters stretched). The 64-column video ROM is not built (`fpga/SCREEN_LINK_BRIEF.md`, parts 3-5).
- Item 4, network: E1-E3 done; E4 and E5 need a Pico 2 W, which the owner does not have yet. Open questions: `fpga/NET_WIRE.md` section 5. Pins 52 and 53 are also the monitor's DDC lines; they worked with the owner's monitor. Wiring: `fpga/PICO_BRIDGE.md`.
- LeapNext: all `docs/LEAPNEXT_CHANGES.md` rows are sent (2026-12-27).
- Tests: every stale unit was run by name on 2026-12-27 (289 passed, none failed or skipped). The by-name-only units (`only` in `tests/run.mjs`) were not run.
- A LeapNext card start typed about 24 s after loading the board gave no result (44 s worked). Explained: the owner's card menu counts down 30 s, so LeapNext had not started. Not a fault (the reading of the test timings is inference). Before typing on the board after a load, wait for the menu to finish, over 30 s plus the load, or check the ROM line and FRAMES in the report.

## Done on 2026-12-26
- File transfer from the PC works on the board; the demo files and `TEST.DCK` are on the card.
- The new download (file transfer, modes 5 and 6) and the LeapShow video are published and were checked live.
- **Network E3 passed on the board** (the owner's five lines, with the present Pico and a pretend helper); merged and pushed.
  The card has its `STORAGE.BIN` and the Pico its firmware.

## Done overnight, 2026-12-27
- The new boot menu (S1 line, build date, card and network status, mixed case, set names, the Setup page on key `S`, the
  reviewed simpler layout) is merged, pushed and **saved in the board's flash** (`out/board-session/menu-v2-release.fs`,
  setup slack 1.574 ns, verified). Opus code review done, its findings fixed. The new `NAME.TXT` files are on the card.
- "Add your own ROM" is in the developer guide (7.4) and on the FPGA page.
- Full run: 169 passed, 3 failed (`boot_open` used before its declaration in `ts_top.v`; the card check's screen reader).
  Fixed in `fb20f13`; those three and `fpga-menu` pass. The new release build differs from the reviewed one only in the date on
  the menu. No full rerun for that date: test by named units only (`fpga/DECISIONS.md` F-228); never `--all`, `--everything` or `--force`.

## Board run, 2026-12-27 (details: top of `docs/STATUS.md`)
- Flash then held `out/board-session/hit-release.fs` (RAM disk and `$84`; written and verified after the `$84` check passed; restore image `menu-v2-release.fs`). The card has the new `ROMS/STORAGE.BIN` (13,067 bytes) and `ROMS/LEAPNEXT/BANKS.BIN` (`0bef19cb…`). **Monitor output not seen.** Left: run a ROM set on the release build, and look for flicker with sprites.
- When typing into LeapNext over serial: `NEW` first, and ENTER after each message (`LOADED`, `SAVED`, a `:` statement), or the first key is lost. Monitor output was not seen.

## Not yet seen or done
- The owner has seen the final menu from the board's flash (2026-12-27).
- **Saving on the Setup page has never been tried on a real card** (it writes `ROMS/DEFAULT.TXT`). Known limit: on a large
  FAT32 card with no settings file yet and no free-space hint, it may say the card is full; it then writes nothing.
- The downloads of 2026-12-28 replaced the `fb20f13` one; the Pico file is unchanged (keyboard only; the network needs firmware built from source).

## Smaller items
- Never edit LeapNext from here.
- The old worktrees were removed on 2026-12-27 (the `-store` folder's bitstreams are in `out/board-session/store-wt/`).

## Also open (not in the owner's list for this handoff; do not lose them)
- Built, not tried on the board: video DMA (`MEMCOPY` to banks 256-319), the extra PC keys, two files
  open for writing, a card pull-out.
- `fpga/STORAGE_D_REVIEW.md` findings 4 (code half) and 6.
- The carrier board (expected the first week of January): needs its own FPGA build.

## Approvals
The Opus and Fable approvals and the permission to write the board at night were for the 2026-12-25 handoff and that night.
The permission of 2026-12-27 (debug loads, board and SD card writes while away) was for the screen watch and SC3 checks. The owner asked for an Opus review of each design step (2026-12-27). **Ask the owner again** before writing the board.

## Practical
- `--lean` debug builds have no tape player: send a test `.tap` to the card (`tools/fpga-send.mjs FILE.tap --to FILES`, board on the menu), load it with `LOAD "c:name"` (start with `fpga-load.mjs ... --storage out/fpga/store/STORAGE.BIN`), then `ERASE` it.
- LeapNext over serial: after a load, `new` first. `fpga-load`, `fpga-tape` and `fpga-read` end by killing themselves (exit 137), also when all is well.
- Heavy runs: `flock out/.heavy.lock` and `systemd-run --user --scope -q -p MemoryMax=10G -p MemorySwapMax=2G`. Do not hold the
  lock over a multi-hour run while builders wait: on 2026-12-26 that stalled one for 6 hours.
- Board: `~/Applications/oss-cad-suite/bin/openFPGALoader -b tangnano20k FILE.fs` (RAM; add `-f --verify` for flash). Serial
  `/dev/ttyUSB1`. The menu counts down from power-on (6 s unless changed on Setup); Shift stops it; S1 held 2 s brings it back.
- Not ours to commit: `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg`.
