> **Historical (2026-12-09):** this was the plan before the card was built. The card has no terminal key and no copy-onto-the-card update; Wi-Fi and updates are in the lab, and 8x is no longer "0.8x". The steps to follow are in `docs/PI_QUICKSTART.md`.

# Pi 400 as the prototype machine: plan for review (2026-12-02, rewritten twice; not built)

**The point (owner, 2026-12-02):** what we build is downloaded into a prototype machine: a Pi 400 that **boots straight
into the emulator, full screen, in kiosk mode**. No desktop, no icons, nothing to start or change. It should look and
feel like the machine running natively. **It must be very simple for the end user.**

Nothing here is built or tried on a Pi. What I have not seen is marked *unknown*.

## The end user's whole job (the goal)
1. In Raspberry Pi Imager choose **Pi 400**, then **TS2068 Lab**, then the card; **Write**.
2. Put the card in the Pi 400 and power on. It is a 2068.

No Wi-Fi, user name, password, terminal, browser or download. Nothing the machine does needs the network.
**To update:** copy a new build onto the card's FAT partition from any computer (the card is the machine's cartridge).
**To power off:** unplug it. The system is read-only, so that cannot corrupt the card.
*Unknown:* whether Imager's custom list (a small catalogue file on a web page; the image on a download site such as a
GitHub release) works as I expect on the current Imager. **To check before promising it.** Fallback: "download the
image, then in Imager choose Use custom": three clicks instead of two.

## How the machine is made (what produces that card)
- **Base:** Raspberry Pi OS **Lite**, 64-bit. No desktop, panel or icons.
- **Display:** `labwc` (the compositor Pi OS already uses; changed from `cage`, which has no key bindings and so
  cannot offer an escape terminal) started on boot with one full-screen Chromium
  `--kiosk` on the lab's `?appliance` page and no panel or desktop, with the autoplay flag so sound needs no click, pointer hidden, no blanking,
  quiet boot. The browser stays: the same code runs in the simulator and on the Pi, and the Pi test stays the same test.
- **Storage:** the system partition is **read-only** (Pi OS overlay file system), so pulling the plug is safe. The lab,
  ROMs and games live on the card's **FAT partition**, readable and writable from any computer. This replaces my earlier
  "safe shutdown" idea, which I could not design (the Pi 400 has no power button).
- **Escape hatch (owner's idea):** **Super + T** opens a terminal, so a bad build cannot lock the prototype. It is bound
  in `labwc`'s config, so the page never sees it. The Raspberry key on its own is still **GRAPH** (`app/pc-keyboard.js`,
  `Meta`/`OS`). *Unknown:* that a bare Super press still reaches Chromium as GRAPH with that binding; that Super+T does
  not also send GRAPH first; which terminal program is installed on Lite. Test in step 1.
- **FPGA form:** the card or flash holds ROMs and programs; the kiosk is the case around them.
- **Rejected for now:** a desktop with auto-login (slower, more things to pop up); a native program instead of the
  browser (a second code base); a Buildroot minimal Linux (fastest boot and most like a machine, but a big job and awkward
  for Chromium; maybe later as polish).

## Unknowns, all needing the real Pi
- **Speed in the kiosk:** the Pi 400 test (`measurements/pi400-speed-2026-12-02.txt`) used desktop Chromium; `labwc` +
  Chromium on Lite is *not tried*. Re-run the speed test there.
- **Sound** on Lite (audio stack may be missing); **keyboard** passing through `labwc` (the Raspberry key as GRAPH; Super+T); hiding the Pi's boot text and logo
  (plain Pi OS hides most, *unknown* how much).
- **Read-only system with a writable FAT partition:** how the lab saves anything (tapes, settings) there.
- **Building the image:** by customising a flashed card on a Linux computer, or `pi-gen` (the Pi's own image builder).
  *Not designed.* Hosting for a 1-3 GB file.

## Order of work (engine first, then the one-click card)
1. **By hand on the real Pi:** flash Lite, install `labwc` and Chromium, start the lab, check speed, sound, keyboard, and
   the boot look. Write down every command that worked. *(Needs the Pi's drive reflashed with Lite.)*
2. **One setup script** (`tools/pi-kiosk-setup.sh`) that does exactly those commands on a Lite card, plus read-only root.
3. **The image:** build the ready-made card from that script; test on the Pi from a blank card with two actions.
4. **The Imager entry** (catalogue + hosting), then the written quick start (`PI_QUICKSTART.md`, "not tried on a Pi 400"
   for whatever has not been).
5. **Getting results back** while testing (speed tests, probes): a key in the kiosk saves a results file on the FAT
   partition (carry the card back), or sends it to `tools/receive.py` on the computer when the network is up.
   The paste page stays as a fallback.

## Rules this keeps
- 2068 programs see the machine's features, never Pi-only ones. Kiosk, update and card layout are the machine's
  furniture; a 2068 program cannot reach them.
- Every feature works on a Pi 400; top speeds may need faster hardware (8x ran at 0.8x on the Pi 400).
- No push without the owner's yes; `inbox/` stays out of git.

## Owner's answers (2026-12-02)
- **Boot text: hide it** (quiet boot and a plain splash or black screen). *Unknown:* the firmware's first rainbow
  screen and the bootloader cannot be hidden by software settings, so "all of it" may not be possible; to be checked on
  the Pi and reported honestly.
- **Pi 4/5: yes, if it adds no work.** Raspberry Pi OS Lite 64-bit is one image for the Pi 4, Pi 400 and Pi 5, so the
  plan stays the same and the docs say "Pi 4/5 should work, not tried". If a Pi 5 needs its own steps, drop it.
  The Pi 400 is the only one with measured numbers.
- **Reflash the Pi's drive with Pi OS Lite (64-bit)** and start step 1.
- **Still open:** is a terminal with `sudo poweroff` enough for shutting down (recommended), and is copying a build onto
  the card enough for updates, or also a network update from the computer?
