# Handoff: the Pi card's files partition, then the automated card build (2026-12-07, evening)

## Where it stands
- The owner ran, in their own terminal, a one-off script that backs up the Pi card (in this computer's reader, `/dev/sdb`
  at the time), checks the backup, shrinks the system partition by 1 GiB, adds `TS2068FILES` and adds the mount line.
  Started about 20:08; expected to say `DONE` about 21:00. **Its result has not been seen.** The script:
  `/tmp/claude-1000/s/748793282936/scratchpad/card-files.sh` (may be cleared by a restart).
- **First, check it has ended:** `pgrep -af card-files; pgrep -ax dd; pgrep -ax sha256sum`. While any of these shows, do
  not mount or touch the card (it would spoil the backup check).
- Backup: `~/ts2068-card-backup-2026-12-07.img.zst`. It holds the Pi's Wi-Fi password and keys: never commit or copy it
  out; suggest `chmod 600` to the owner.

## 1. Check the result
**Done 2026-12-07 (night):** card and Pi checks passed (`STATUS.md`). Left: the owner's typed save and power cycle.
- `lsblk -o NAME,SIZE,FSTYPE,LABEL` (the device name may differ): a third partition, 1G, vfat, `TS2068FILES`. The
  script changes nothing unless the backup matched the card.
- `udisksctl mount -b /dev/sdX2 -o ro`: `etc/fstab` has the `LABEL=TS2068FILES /mnt/ts2068-files` line, the folder
  `mnt/ts2068-files` is there. Unmount after.
- If it stopped or the third partition is missing, ask the owner for the terminal's last lines before doing anything.
- Then in the Pi (owner moves the card): `ssh -i ~/.ssh/ts2068_pi_ed25519 biscuit@ts2068.local`; it must show the 2068,
  `findmnt /mnt/ts2068-files` is mounted and writable, `~/lab-server.log` names that folder for files, and a file saved
  to `c:` is still there after a power cycle (the owner types it).

## 2. The automated card build (owner, 2026-12-07: "supposed to be part of the plan")
**Plan reviewed by Opus and updated: `PI_CARD_BUILD_PLAN.md`. Next: the owner's go to build.**
Write the **whole plan** and have the owner review it before building. It is steps 2-3 of `PI_QUICKSTART_PLAN.md`
(setup script, then a ready-made image; the end user picks the card in Imager, writes, powers on). No hand steps:
1. Fresh Raspberry Pi OS Lite 64-bit. 2. Kiosk programs and `ts2068-kiosk.service`. 3. Quiet boot and the Plymouth logo
(`STATUS.md`, 2026-12-02). 4. The lab on the FAT boot partition. 5. `TS2068FILES`, with the first start not stretching
the system over it. 6. Read-only system. 7. Nothing personal in it (Wi-Fi, user, SSH key, `/etc/sudoers.d/ts2068-setup`).
- The service file and the added packages are now in the repo: `pi/ts2068-kiosk.service`, `pi/card-settings.txt`.
- `tools/pi-files-partition.sh` (new) is the partition step for any card. Only its `--plan` mode has run: it gave the
  same numbers as the one-off script. It has no test yet. On the finished card `sudo bash ... /dev/sdX` should change
  nothing and say `DONE`.
- Update `PI_HARDWARE.md` "Files on the Pi" (says no card script exists, steps untried).
- The planned `docs/PI_CARD_BUILD.md` (the steps in order) is not written; the tool's header names it.

## FPGA board (owner, 2026-12-07)
A **Tang Nano 20K** is on the way: the first prototype `FPGA_BOARD_CHECK.md` recommends (checked 2026-12-06; do not
redo it). Which listing was ordered is not known; the kit seen there (arriving 2027-01-08) has no HDMI cable. Offered to
the owner, not yet asked for: before it arrives, install the tools and write the first experiment, the monitor test
(study section 5, risk 2). Owner, 2026-12-07: it will be a while; they expect **USB to be the easier keyboard**
(`FPGA_BOARD_CHECK.md` had suggested PS/2 first; its USB conditions still apply); they have an HDMI cable. The `STATUS.md` roadmap still says no board is chosen; its function-word rows are out of date
too (J and K are built).

## 3. Other open items
- Speed demo (`demos/speed.bas` line 170) says to set the panel to 8x; the kiosk has no panel, and `*speed` cannot go
  above the panel's setting. Needs the owner's choice: reword it, or give the kiosk a way to set the speed.
- Owner's: look and listen at the DMA build on the monitor; typed tests for DMA (top of `STEP_M_END_REVIEW.md`) and the
  `@` functions (`STEP_J_PLAN.md` section 5).
- Flip book's `MOVE "GET"` rate read 8 pages a second with DMA, 9 without; not looked into.
