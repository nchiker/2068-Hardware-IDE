# Handoff: FPGA work after the file transfer (written 2026-12-26)

The owner asked for this handoff, **to be run once the file transfer fix has passed and the demo files have been sent to the
card with it.** Then read `CLAUDE.md` ("Settled for the FPGA": do not reopen), `docs/STATUS.md` and `docs/HANDOFF_FPGA_RUN.md`
(standing rules). The previous handoff (2026-12-25) is in git history; its items 1-4 are done.

## Before starting: check these are done
| # | Item | State when written |
|---|---|---|
| a | Transfer fix (`send-wt`: `8cd2931`, `c10471e`) passes its Opus review and is merged | review running |
| b | Its build written to the board (ask the owner). `--list CARTS` works, then `demos/cart-test.dck --as TEST.DCK` | build saved: `out/board-session/sendfix-release.fs` |
| c | Send `LEAPSHOW.BAS`, `EARTH.TAP`, `EARTH.PAL`, `TS2068.TAP` from `demos/leapnext-show/` to `FILES`; owner watches LeapShow | the new parts are lab only |
| d | Publish the new download (bitstream and card zip together, `tools/fpga-release.mjs`) and remake both videos (`tools/demo-video.mjs`, `site/fpga/videos/`). The owner has already said to publish once the transfer works | waiting on b |

A card's first write with the tool has never been tried on real hardware: the owner was told to copy off anything that is
only on the card. `out/board-session/modes56-release.fs` is the build in flash before the fix.

## The work, in this order
### 1. RAM disk `m:` (and LeapNext's `RAMDISK`)
Design on paper: `fpga/RAMDISK_HIT_DESIGN.md` part 1. The owner accepted its 255-file limit. Not built, not measured.

### 2. Sprite overlap, question `$84` (LeapNext `HIT`)
Same file, part 2. Today `HIT` always answers 0 on the board. Goes in the sprite unit, not the drawing engine.

### 3. BASIC's own `PRINT` and `PLOT` in the new picture modes (the stock-screen link, R4)
`fpga/SCLD2_REST_PLAN.md` 12.1. The size estimate is the least certain of all. `fpga/DESIGN_REVIEW_BEFORE_R2.md` R1-1 must be
fixed in R4's first commit (clear `got` whenever `ready` is low). Block RAM is 38 of 46 in the transfer-fix build.

### 4. Network
Steps E1 and E2 are merged, **on the PC only** (`fpga/NET_WIRE.md`; section 5 lists what is left and two open questions:
the helper's total memory limit, and switch-on versus Wi-Fi joined). E3 uses the present Pico and two more wires (from the
2026-12-25 handoff). E4 and E5 need a Pico 2 W, which the owner does not have yet.

## Smaller items
- **A CPU write to video memory while a drawing command runs can be lost** (`docs/ACCURACY.md`, SC3; documented). The review
  put the fix at a few gates: hold a video write while the engine runs, with the port's `wdef`/`wr_wait`
  (`ts_sdram_port.v`). Its own step: release build, one scenario, one planted fault.
- **Tell LeapNext.** Its session was closed; `docs/LEAPNEXT_CHANGES.md` rows not marked sent are waiting. None needs a code
  change there. Never edit LeapNext from here.
- **Clean up after the transfer is merged:** remove merged worktrees under `.claude/worktrees/` and `../2068-Hardware-IDE-*`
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
  `/dev/ttyUSB1`. The menu counts down 6 s from power-on; Shift stops it.
- Not ours to commit: `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg`.
