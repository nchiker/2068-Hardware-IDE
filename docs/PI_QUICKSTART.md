# TS2068 Hardware Lab on a Raspberry Pi 400: a quick start

**Status (2026-12-10):** release 1 is published: <https://github.com/nchiker/2068-Hardware-IDE/releases/latest>. The released image has been
booted on a Pi 400 (owner, 2026-12-10): about 25 seconds from power-on to the 2068, F9 opens the lab, it joins Wi-Fi, the Update screen says
it is up to date, and everything is smooth afterwards at 4×. Installing an update on a fresh card has not been tried.

## What you need
A Pi 400 with its power supply, a micro-HDMI cable and a monitor (with speakers: the Pi 400 has no headphone socket, so the sound
comes over HDMI), and an SD card of 8 GB or more. **Writing erases the card.**

## Five steps
1. On your computer, install **Raspberry Pi Imager** (raspberrypi.com/software).
2. Download `ts2068-....img.xz` (about 700 MB) from the project's [latest release](https://github.com/nchiker/2068-Hardware-IDE/releases/latest).
3. In Imager: **Choose OS > Use custom** (the file), **Choose Storage** (your card), **Write**. If it offers to customise settings,
   say **No**. If your computer then offers to format the card or a drive on it, say **no**.
4. Put the card in the Pi 400, plug in the monitor, then the power. The logo shows, then the 2068 starts (about 25 seconds). Nothing needs a network.
5. Press **F9** for the lab (its panels, menus and the demos); **F9** or **Esc** goes back to the 2068.

That is all. The Pi 400's own keyboard is the 2068's keyboard (US layout; the Raspberry key is GRAPH).

## If it does not start
- **Black screen for over a minute:** power off, write the card again (step 3). Try another SD card if it happens twice.
- **No sound:** sound goes out over HDMI; check the monitor's speakers and volume, and click or press a key once.
- **A bad update shows nothing at all:** press **Ctrl+Alt+Shift+F12**; the factory version returns in a few seconds, with no network and no mouse.

## Optional
- **Wi-Fi** (F9, then System > Network): choose your country, press **On**, pick your Wi-Fi, type its password, **Join**. A cable needs
  no setting: press On. **Off** switches the radio and the cable off again.
- **Updates** (System > Update): with the network on, press **Check**; if a newer version is offered, press **Install N**. The lab
  restarts and runs it "on trial": if it does not start properly, the factory version comes back by itself after about a minute.
  If the screen says **Needs a new card**, write the new image (step 3). A card never goes back to an older release, and updates are
  signed with keys in the card's system.
- **Factory version** (the button on the Update screen) puts back the version that came on the card.
- **Speed:** 4× is smooth on a Pi 400. At 8× the stock ROM keeps real time, but the heaviest demos fall behind, so the lab steps the
  speed down by itself for that visit (your choice of 8× is kept).

## Space
The settings partition is 256 MB and about 5 MB of it is kept for the system, so that what you save (the setup, the 2068 programs
switch) can never fill it for the updates; the saved setup may use the rest (about 250 MB), there is no quota. Your `c:` files, setup and Wi-Fi
are not touched by an update or by Factory version. Writing a new card erases all of it: copy your files off first.

## For the developer
Developing on a card (ssh, `tools/pi-kit.mjs`, `tools/pi-card.sh`, the Wi-Fi file) is a separate path, not for a first-time owner: see
`docs/HANDOFF_PI_CARD.md` and `docs/PI_TRIAL_CHECKLIST.md`.
