# Handoff: FPGA work after the file transfer (updated 2026-12-26, evening)

Read `CLAUDE.md` ("Settled for the FPGA": do not reopen), `docs/STATUS.md` and `docs/HANDOFF_FPGA_RUN.md` (standing rules).
The previous handoff (2026-12-25) is in git history; its items 1-4 are done.

## Done on 2026-12-26
- File transfer from the PC works on the board; the demo files and `TEST.DCK` are on the card.
- The new download (file transfer, modes 5 and 6) and the LeapShow video are published and were checked live.
- **Network E3 passed on the board** (the owner's five lines, with the present Pico and a pretend helper). The board's flash
  holds that build (`out/board-session/net-e3-release.fs`, slack 1.351 ns); the card has its `STORAGE.BIN` and the Pico its
  firmware. The published download is the build before it (no network).

## Check first
| Item | State when written |
|---|---|
| The network merge in local `main` (`e21d54a`): affected tests pass, then push | running; 11 passed, none failed |
| Boot menu (`menu2-wt`, `.claude/worktrees/menu`): S1 line, date, card/network status, stripes, mixed case, set names, Setup page (key `S`) | builder working. The owner asked for it to be loaded into temporary memory to look at; then send the new `NAME.TXT` files to the card. No Opus review yet (ask) |

## The work, in this order
### 1. RAM disk `m:` (and LeapNext's `RAMDISK`)
Design: `fpga/RAMDISK_HIT_DESIGN.md` part 1; the owner accepted its 255-file limit. **Started:** branch
`worktree-agent-aef068eb9ebfcbcb0` (`60ff63e`, `fpga/store/ram.inc`); `tests/fpga-store-ram.mjs` 104/104, short storage tests and
lint pass. Left: the RTL memory scene in `fpga-store-load` with planted faults, the SDRAM port units (F-214),
`fpga-store-load` and `-door`, the runner's selection, a release build, the review, the board check (design 1.7). Expect merge
conflicts with the network step in `docs/LEAPNEXT_CHANGES.md`, `docs/STATUS.md`, `ts_top.v` and `board_machine_top.v` (keep both).

### 2. Sprite overlap, question `$84` (LeapNext `HIT`)
Same file, part 2. Today `HIT` always answers 0 on the board. Goes in the sprite unit, not the drawing engine.

### 3. BASIC's own `PRINT` and `PLOT` in the new picture modes (the stock-screen link, R4)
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
  `/dev/ttyUSB1`. The menu counts down 6 s from power-on; Shift stops it; S1 held 2 s brings it back.
- Not ours to commit: `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg`.
