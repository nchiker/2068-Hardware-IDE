# Handoff: FPGA work after the file transfer (updated 2026-12-27, early morning)

Read `CLAUDE.md` ("Settled for the FPGA": do not reopen), `docs/STATUS.md` and `docs/HANDOFF_FPGA_RUN.md` (standing rules).
The previous handoff (2026-12-25) is in git history; its items 1-4 are done.

## Screen watch: board check A passed, in flash (2026-12-27)
The timing misses are fixed (F-233); release and debug builds pass with default placement (1.106 and 1.360 ns). Flash holds `out/board-session/screenwatch-release.fs` (`f7a8681a…`); restore image `hit-release.fs`. Details: top of `docs/STATUS.md`. **Monitor not seen.** Left: look at modes 1 and 2 on the monitor with `*mode 1` / `*mode 2` in Classic + \* commands, and run a ROM set on the release build. The check can be repeated with `node out/board-session/screenwatch-check/f233/board.mjs star` after loading `f233/screenwatch-debug.fs` into RAM.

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
- **Flash held `out/board-session/hit-release.fs` until the screen watch build replaced it (above)** (RAM disk and `$84`; written and verified after the `$84` check passed; restore image `menu-v2-release.fs`). The card has the new `ROMS/STORAGE.BIN` (13,067 bytes) and `ROMS/LEAPNEXT/BANKS.BIN` (`0bef19cb…`). **Monitor output not seen.** Left: run a ROM set on the release build, and look for flicker with sprites.
- Tell LeapNext: rows 42 and 43 of `docs/LEAPNEXT_CHANGES.md` are now in flash; `tests/board/HIT.BAS` passed on the debug build.
- When typing into LeapNext over serial: `NEW` first, and ENTER after each message (`LOADED`, `SAVED`, a `:` statement), or the first key is lost. Monitor output was not seen.

## Not yet seen or done
- The owner has seen the final menu from the board's flash (2026-12-27).
- **Saving on the Setup page has never been tried on a real card** (it writes `ROMS/DEFAULT.TXT`). Known limit: on a large
  FAT32 card with no settings file yet and no free-space hint, it may say the card is full; it then writes nothing.
- The public download is now the `fb20f13` build (the one in flash) with a matching card zip, approved by the owner. The zip has not
  been unzipped onto a card and tried as a whole. The Pico file is unchanged (keyboard only; the network needs firmware built from source).

## The work, in this order
### 1. RAM disk `m:` (and LeapNext's `RAMDISK`)
Design: `fpga/RAMDISK_HIT_DESIGN.md` part 1; the owner accepted its 255-file limit. **Started:** branch
`worktree-agent-aef068eb9ebfcbcb0` (`60ff63e`, `fpga/store/ram.inc`); `tests/fpga-store-ram.mjs` 104/104, short storage tests and
lint pass. Left: the RTL memory scene in `fpga-store-load` with planted faults, the units F-228 lists for the RAM disk,
`fpga-store-load` and `-door`, the runner's selection, a release build, the review, the board check (design 1.7). Expect merge
conflicts with the network step in `docs/LEAPNEXT_CHANGES.md`, `docs/STATUS.md`, `ts_top.v` and `board_machine_top.v` (keep both).

### 2. Sprite overlap, question `$84` (LeapNext `HIT`)
**Built** (2026-12-27, F-230, in the sprite unit; `fpga/RAMDISK_HIT_DESIGN.md` 2.7): benches and release build (`out/board-session/hit-release.fs`, with the RAM disk). **Passed on the board and in flash (2026-12-27, top of `docs/STATUS.md`).** Left: flicker on the monitor, a run on the release build. The CPU is held while `$84` is answered, at most about 12 ms (computed).

### 3. BASIC's own `PRINT` and `PLOT` in the new picture modes (the stock-screen link, R4)
**Part 1 (the screen watch, modes 1-2) is built and merged** (2026-12-27, F-231 to F-233), **passed board check A and is in flash** (`out/board-session/screenwatch-release.fs`). Left: a look at the monitor; later the video ROM for modes 3-6.
Brief: `fpga/SCREEN_LINK_BRIEF.md` on branch `worktree-agent-a7373444505f51d42` (`29d48b9`): first the screen watch alone (modes
1-2 with the stock ROM), later a video ROM for modes 3-6. Its owner questions have defaults there. `DESIGN_REVIEW_BEFORE_R2.md`
R1-1 must be fixed in the first commit. Classic + \* commands already prints and plots in the new modes in the lab; not tried on
the board.

### 4. Network
E1-E3 done. E4 and E5 need a Pico 2 W, which the owner does not have yet. Open questions: `fpga/NET_WIRE.md` section 5.
Pins 52 and 53 are also the monitor's DDC lines; they worked with the owner's monitor. Wiring: `fpga/PICO_BRIDGE.md`.

## Smaller items
- **A CPU write to video memory while a drawing command runs can be lost** (`docs/ACCURACY.md`, SC3; documented). The review
  put the fix at a few gates: hold a video write while the engine runs, with the port's `wdef`/`wr_wait`
  (`ts_sdram_port.v`). Its own step: release build, one scenario, one planted fault.
- **Tell LeapNext.** Its session was closed; `docs/LEAPNEXT_CHANGES.md` rows not marked sent are waiting. None needs a code
  change there. Never edit LeapNext from here.
- **Clean up after the merges:** remove merged worktrees under `.claude/worktrees/` and `../2068-Hardware-IDE-*`
  (check `git log main..` is empty first), and delete the recurring overnight check if the session that made it is still open.

## Also open (not in the owner's list for this handoff; do not lose them)
- Built, not tried on the board: video DMA (`MEMCOPY` to banks 256-319), sprites in modes 5 and 6, the extra PC keys, two files
  open for writing, a card pull-out.
- `fpga/STORAGE_D_REVIEW.md` findings 4 (code half) and 6.
- The carrier board (expected the first week of January): needs its own FPGA build.

## Approvals
The Opus and Fable approvals and the permission to write the board at night were for the 2026-12-25 handoff and that night.
**Ask the owner again** for Opus reviews of this work, and before writing the board.

## Practical
- Heavy runs: `flock out/.heavy.lock` and `systemd-run --user --scope -q -p MemoryMax=10G -p MemorySwapMax=2G`. Do not hold the
  lock over a multi-hour run while builders wait: on 2026-12-26 that stalled one for 6 hours.
- Board: `~/Applications/oss-cad-suite/bin/openFPGALoader -b tangnano20k FILE.fs` (RAM; add `-f --verify` for flash). Serial
  `/dev/ttyUSB1`. The menu counts down from power-on (6 s unless changed on Setup); Shift stops it; S1 held 2 s brings it back.
- Not ours to commit: `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg`.
