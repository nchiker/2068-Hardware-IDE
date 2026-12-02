# Pi 400 as the prototype machine: plan for review (2026-12-02, rewritten; not built)

**The point (owner, 2026-12-02):** what we build is downloaded into a prototype machine: a Pi 400 that **boots straight
into the emulator, full screen, in kiosk mode**. No desktop, no icons, nothing to start or change. It should give the
look and feel of the machine running natively. Setting up the Pi is a one-time job; after that the Pi is a 2068.
(My first plan treated the Pi as a computer to launch the lab on. That was wrong.)

Nothing here is built or tried. What I have not seen on a Pi is marked *unknown*.

## What exists
- `?appliance` shows only the 2068 (`PI_HARDWARE.md`); `app/` runs from `tools/pi-bridge.py` (serves the lab and, with
  `--gpio`, the pins). The first run (2026-12-02) worked by hand: flash, copy, terminal, browser. Numbers:
  `measurements/pi400-speed-2026-12-02.txt`.
- `PI_HARDWARE.md` lists, as never designed: start at power-on in a full-screen browser; sound without a first click; a
  folder of games; safe power-off; the card image recipe. This plan is that list.

## The target: power on, and it is a 2068
1. Power on. Pi logo and boot text are hidden or brief (*unknown* how far a plain Pi OS can hide them).
2. The lab starts by itself, full screen, `?appliance`, mouse pointer hidden, no browser bars, no desktop visible.
3. The 2068 starts as the chosen machine (ROM and video set in the app's saved choice for this card).
4. Keyboard: the Pi 400's own keyboard is the 2068's keyboard (already the app's behaviour). Sound plays without a click.
5. Power off safely without a terminal (a key chord handled by the lab, then the Pi shuts down: *not designed*; the Pi 400
   has no power button, only unplugging).
6. A hidden way out for the owner (a chord that opens a terminal or stops the kiosk) so a bad build cannot lock the
   prototype: *not designed*.

## Parts
- **A. Kiosk setup on the Pi (`tools/pi-kiosk-setup.sh`, run once).** Auto-login to the desktop session; start the
  server (`pi-bridge.py`) as a service; start Chromium with `--kiosk` on `http://127.0.0.1:8068/?appliance`, with the
  autoplay flag for sound; hide the pointer; turn off screen blanking; quiet boot. *Unknown:* which display stack the
  owner's Pi OS image uses (Wayland with labwc, or X11) and so exactly which files hold the kiosk start-up and the
  pointer hiding; **look at the Pi first.** The script may need `sudo` on the Pi.
- **B. Getting a new build into the Pi (the "download" the owner described).** Two ways, owner to choose:
  1. **Card:** `tools/make-pi-card.mjs` on the computer copies a build (6.5 MB) to the Pi's card, as done by hand today.
     Needs the card out of the Pi.
  2. **Network (recommended to try):** the Pi, at start or on a key, fetches the build from the computer
     (`rsync`/`git pull` or a small pull from the computer's lab server) when it can reach it; otherwise runs what it has.
     No card swapping while iterating. *Unknown:* network name or address stability (`<computer>.local`?).
- **C. First setup with as little typing as possible.** Flash Raspberry Pi OS (Imager; from a file if its download
  fails), put the card in the computer, run one command that prepares the card (A's script and the build on `bootfs`),
  boot the Pi once, type **one** line (or none if a first-boot hook works: *unknown*; check `cmdline.txt` and the
  files on the owner's `bootfs`), and the Pi reboots into the kiosk.
- **D. Results and logs back (speed tests, probes).** Press a key in the kiosk (or a test mode) to send a results file to
  the computer's `receive.py` (or save it on the card); the paste page stays as the fallback. Tests must not need a
  desktop.
- **E. A ready-made card image** (everything installed, boots into the kiosk): flash and power on, nothing else.
  *Not designed;* needs hosting for a 1-3 GB file. Likely the end state for other people.
- **F. Written quick start** (`PI_QUICKSTART.md`), written after A-C have run on the real Pi, marked "not tried on a
  Pi 400" for whatever has not.

## Rules this keeps
- 2068 programs see the machine's features, never Pi-only ones. Kiosk, setup and updates are the machine's furniture,
  not features a 2068 program can reach.
- Every feature works on a Pi 400; top speeds may need faster hardware (8x ran at 0.8x on the Pi 400).
- No push without the owner's yes; `inbox/` stays out of git.

## Questions for the owner
1. **Updates:** card copy (B1), network pull (B2), or both?
2. **Escape hatch:** which chord should stop the kiosk and open a terminal? And which one shuts the Pi down safely?
3. **Boot look:** how much of the Pi's own boot text and logo must be hidden (plain Pi OS can hide most, not
   necessarily all)?
4. **Order:** try A on the real Pi first (recommended: the display stack and first-boot hook are unknown), then B, C, D,
   then write F?
5. **Pi models:** the Pi 400 only, or say "Pi 4/5 should work, not tried"?
