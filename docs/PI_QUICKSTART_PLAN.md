# Pi quick start: plan for review (2026-12-02, not built)

**Owner's aim:** setting up a Pi should be far more automated than the first run was. Nothing here is built or tried;
every claim about a Pi's behaviour that I have not seen is marked *unknown*.

## What the first run needed (2026-12-02), and what hurt
| # | What the owner had to do | What went wrong |
|---|---|---|
| 1 | Flash Raspberry Pi OS with Pi Imager, choosing OS, drive, user, Wi-Fi | Imager's own download reset twice ("connection reset by peer"); the failure looked like a bad drive and cost an hour (the drive was fine: `f3probe`) |
| 2 | Download the image by hand, flash from file | the workaround |
| 3 | Copy the project onto the drive (done by Claude on the computer) | needed to know what to leave out (`test-data` is 1.3 GB) |
| 4 | Boot the Pi, find a browser | the Pi's first-boot browser install stopped with `dpkg was interrupted`; the fix command was typed wrongly (`dpkg--continue-a`) |
| 5 | `cp -r`, `cd`, `python3 tools/pi-bridge.py --open`, open the speed page, Measure, Copy results | typing, a long path |
| 6 | Get the numbers back to the computer | nothing existed; built `tools/receive.py` (paste page) on the day |

## The goal: three actions
1. **Flash** the stock Pi OS (Imager; or from a file if the download fails).
2. **Run one command on the computer** that prepares the card: `node tools/make-pi-card.mjs` (finds the card, copies the
   needed 6.5 MB, adds the first-boot setup, says what it did).
3. **Put the card in the Pi and power on.** The Pi sets itself up, opens the lab full-screen, and (if asked) runs the
   speed test and sends the result to the computer.

## Parts
- **A. `tools/make-pi-card.mjs` (on the computer).** Finds the `bootfs` partition (refuses anything that is not a small
  removable disk with `bootfs`), copies the project minus `.git`, `out`, `spike`, `test-data`, photos; writes the
  first-boot hook; ejects. No `sudo` if only `bootfs` (FAT) is touched.
- **B. First-boot setup (on the Pi), `tools/pi-setup.sh`.** Copies the project to the home folder, checks Python 3 and
  Chromium (installs Chromium only if absent, and runs `dpkg --configure -a` first if dpkg is interrupted), adds a
  desktop icon "TS2068 Lab", optionally starts the lab at login, full screen, and prints one line saying it is ready.
  - **Unknown:** how to run a script once at first boot from `bootfs` alone on the current Pi OS (Imager's own
    customisation uses `firstrun.sh` on older images and *cloud-init* on newer ones; which one the owner's image used
    is not checked). **To find out first:** look at `cmdline.txt` and the files on the owner's `bootfs`.
  - **Fallback if no hook works:** on the Pi, one short command that A prints on its last line; or an icon file placed
    where the desktop looks (needs the card's second partition, so `sudo` on the computer).
- **C. Results back (on the Pi and the computer).** The speed page gets a **Send** button. `receive.py` prints its web
  address and a short code; the card's setup file stores that address, so on the Pi it is one press. If no receiver is
  reachable the page shows **Save** (a file in Downloads) and says to copy it to the USB drive. *Unknown:* whether
  `<computer name>.local` works on the owner's network; the IP changes, so the card should carry the name, not the number.
- **D. A written quick start (`docs/PI_QUICKSTART.md`).** One page, the three actions, the Imager download-failure
  workaround, the `f3probe` check, and "not tried on a Pi 400" for everything not seen on a Pi.
- **E. Later, optional: a ready-made image** (the lab pre-installed, starting on boot) so step 2 disappears: flash and
  boot. It needs an image build and a place to host a 1-3 GB file; *not designed*.

## Rules this plan keeps
- 2068 programs see the machine's features, never Pi-only ones (CLAUDE.md). Nothing here adds a Pi-only feature; it is
  setup only.
- "Little typing, few words, the app does its own setup": the Pi side needs at most **one** typed line, ideally none.
- No push, no commit of `inbox/`; the receiver keeps its limits (one folder, 200 KB, 30 minutes).

## Questions for the owner
1. **Order:** build A + B + C first (recommended: the first-boot hook is the unknown, so try it on the real Pi before
   writing D), or write D first from what we know?
2. **Auto-start:** should the Pi open the lab full-screen at every login, or only put an icon on the desktop?
3. **Results:** is "the computer runs `receive.py` while testing" acceptable, or do you want results saved on the card
   as the default and the network path optional?
4. **Ready-made image (E):** worth planning now, or only after A-D work?
5. **Pi models:** support only the Pi 400 (what exists), or say "Pi 4/5 should work, not tried"?
