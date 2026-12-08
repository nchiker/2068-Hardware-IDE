# Handoff: the automated Pi card build, ready to start (2026-12-07, night)

## Where it stands
- **The owner's card has its files partition and it works on the Pi 400** (`STATUS.md`): mounted, writable, the lab uses
  it, a file saved through the lab's file server survived a restart. The one-off card script is finished with.
- **The card build is planned, reviewed and not started:** `PI_CARD_BUILD_PLAN.md` (review: `PI_CARD_BUILD_REVIEW.md`;
  its findings are all in the plan). The owner's decisions are at the end of the plan.
- Branch `dma`; the commits after `83b0bd8` are local, not pushed.

## Next: ask the owner for the go to build
The owner has not said to start. They may be away for a while.
- Then: one Sonnet builder, plan "Order of work" step 1 (setup and build scripts, developer image, automatic checks).
  Ask before any Opus review.
- The owner runs, in their own terminal: `sudo apt install qemu-user-static zerofree` (not installed on 2026-12-07),
  then the build.
- The developer image needs the owner's Wi-Fi in a file outside the repo. Give them the format; they do not paste the
  password into the session.
- Trials are on the owner's **spare card** (8 GB or more); the working card is not touched.

## Owner's, when there is time (none blocks the build)
- Typed test on the Pi: `10 PRINT "HI"`, `SAVE "c:hi"`, unplug and replug, `LOAD "c:hi"`, `RUN`. Record in `STATUS.md`.
- Does Ctrl+Alt+F1 on the Pi leave the 2068 for a login screen? Inferred by the review, not tried; Ctrl+Alt+F7 or
  unplugging should get back. The plan has the fix.
- `chmod 600 ~/ts2068-card-backup-2026-12-07.img.zst` (it was still readable by others). It holds the Pi's Wi-Fi
  password and keys: never commit or copy it out.

## Reaching the working Pi
`ssh -i ~/.ssh/ts2068_pi_ed25519 biscuit@ts2068.local`. Read-only system; the lab is on `/boot/firmware`.

## FPGA board (owner, 2026-12-07)
A **Tang Nano 20K** is on the way: the first prototype `FPGA_BOARD_CHECK.md` recommends (checked 2026-12-06; do not
redo it). Which listing was ordered is not known; the kit seen there (arriving 2027-01-08) has no HDMI cable. Offered to
the owner, not yet asked for: before it arrives, install the tools and write the first experiment, the monitor test
(study section 5, risk 2). Owner, 2026-12-07: it will be a while; they expect **USB to be the easier keyboard**
(`FPGA_BOARD_CHECK.md` had suggested PS/2 first; its USB conditions still apply); they have an HDMI cable. The `STATUS.md`
roadmap still says no board is chosen; its function-word rows are out of date too (J and K are built).

## Other open items
- Speed demo (`demos/speed.bas` line 170) says to set the panel to 8x; the kiosk has no panel, and `*speed` cannot go
  above the panel's setting. Needs the owner's choice: reword it, or give the kiosk a way to set the speed.
- Owner's: look and listen at the DMA build on the monitor; typed tests for DMA (top of `STEP_M_END_REVIEW.md`) and the
  `@` functions (`STEP_J_PLAN.md` section 5).
- Flip book's `MOVE "GET"` rate read 8 pages a second with DMA, 9 without; not looked into.
