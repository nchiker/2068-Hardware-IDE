# Handoff: all remaining FPGA work (written 2026-12-25 for a new session)

The owner asked for all remaining work to be handed off. This is the one place to start.
Then read `CLAUDE.md` ("Settled for the FPGA": do not reopen), `docs/STATUS.md` (last lines),
`docs/HANDOFF_FPGA_RUN.md` (standing rules) and `fpga/REMAINING_PLAN.md` (agreed order).

## Approvals and escalation (owner, 2026-12-25)
- **Opus reviews are approved for anything new** in this handoff. No need to ask.
- A thing that **fails twice goes to an Opus**. If Opus cannot resolve it, it goes to **Fable**; the session then
  makes the changes Fable suggests. No need to ask. This covers the older "Fable only if the owner says yes".
- When reviews are fixed and the affected tests pass, merge and push without waiting.
- Builders are Sonnet. Any other use of a model above Sonnet: ask.

## Work left, in order
| # | Item | State |
|---|---|---|
| 1 | **Owner's board check** of last night's merged work | files ready, not done (below) |
| 2 | **Faster scroll with a window open** (REMAINING_PLAN part C) | baseline only, branch `scroll-wt`, see "Faster scroll" |
| 3 | **Cartridges from the card** | design notes only: branch `cart-wt`, `fpga/HANDOFF_CART.md`. Limit 244 to 228 **approved** |
| 4 | **Modes 5 and 6, then DMA to video** (`fpga/SCLD2_REST_PLAN.md` 11) | not started; LeapNext waits for it |
| 5 | **Stock-screen link and screen ROMs** (same, 12.1) | not started; size estimate is the least certain |
| 6 | **The finished machine** (same, 12.3): final builds, all tests once, docs and public page | not started |
| 7 | **Network** (REMAINING_PLAN part E), the owner's last | not started; no Pico 2 W yet |
| - | **Carrier board** (part D) | goes when the board arrives (first week of January), whatever else runs |

Notes on 4: the plan is older than storage, sprites and drawing, so check block RAM, cells and engine program room
first. After it, put `SCLD2` back in `LEAPNEXT_NEEDS` (`tools/fpga-card.mjs`; `fpga/STORAGE_D_REVIEW.md` finding 3).
Notes on 7: E1 and E2 need no board; E3 uses the present Pico and two more wires; E4 and E5 wait for a Pico 2 W.

**Smaller gaps, none planned in the table:** `$84` (engine-assisted sprite command) not built; `HIT` answers 0;
`FILL` is 3 to 6 times the lab on zigzag and snake pictures; release-build notes at the end of
`fpga/STORAGE_D_REVIEW.md`; a card pull-out test. The string command was dropped.

## Board check (owner, "later today" on 2026-12-25)
- Steps: `docs/BOARD_CHECK_MORNING.md`. Untested with these exact keys.
- Bitstream: `out/board-session/morning-release.fs` (main at the drawing merge; debug: `morning-debug.fs`).
- Card contents: `out/board-session/card-today/` (copy to the card the owner puts in this PC; label TEST,
  usually `/dev/sdb1`, `udisksctl mount -b`; check the device first).
- LeapNext ROM: its **font** build, copied to `out/board-session/leapnext-font/` (not merged in LeapNext).
- These are untracked files in the main checkout: do not clean `out/`.
- Load into RAM only: `~/Applications/oss-cad-suite/bin/openFPGALoader -b tangnano20k FILE.fs`. Serial `/dev/ttyUSB1`.
  S1 = reset (short), menu (2 s). The SD slot is under the USB cable: power off to take the card out.
- Then add a STATUS line for what passed, and remove worktrees no longer needed.

## Faster scroll
Stopped after the baseline measurement. **C1 and C2 are not built;** no RTL or microcode changed. Branch
`scroll-wt` (`06c464d`): the figure script and `fpga/HANDOFF_SCROLL.md` (proposed design, traps, next steps).
Baseline (bench, mode 4): a scroll with a window open is 1.73 to 1.89 times the lab (limit 1.05), a copy across a
window 2.14 to 2.90 times (limit 2). The plan is out of date in two places: the program store is now 2,560 words
with 2,195 used, and function code 7, meant for C2, is taken by `MASKL`/`MASKR`.

## Worktrees
- `../2068-Hardware-IDE-scroll` (`scroll-wt`) and `-cart` (`cart-wt`): **not merged**, live.
- `-g`, `-store`, `-rs`, `-ay`, `-eb`, `-r2`, `-r3`, `-r5`: merged; can be removed after the board check.

## Others
- LeapNext session: tell it every SCLD 2 or machine change (`docs/LEAPNEXT_CHANGES.md`, same commit, and a
  message). Never edit its repo. Agree heavy runs and board use with it directly. Its ROM on main here is
  `b2bbe0f` (the owner approved it).
- Heavy runs: `flock out/.heavy.lock` (main checkout) and `systemd-run --user --scope -q -p MemoryMax=6G
  -p MemorySwapMax=2G`. Check running builds about every 10 minutes.
- Not ours to commit: `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg`.
