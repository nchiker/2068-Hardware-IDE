# TS2068 Hardware Lab on a Raspberry Pi 400: a quick start

**Not tried on a Pi 400 yet.** This is how it is meant to go.

1. **Write the card.** Download the image (`ts2068-....img.xz`) from the project's Releases page. Open Raspberry Pi Imager, choose
   "Use custom", pick the file, pick your SD card (8 GB or more), write. **Writing erases the card.** If a computer then offers to
   format the card or a drive on it, say **no**.
2. **Power on.** Put the card in the Pi 400, plug in a monitor, and power it. The logo shows, then the 2068 starts. The network is
   off; nothing needs it.
3. **F9** shows the whole lab over the 2068. F9 or Esc hides it. Everything you choose in the lab is kept.
4. **Network** (lab > System > Network). Choose your country, press **On**, pick your Wi-Fi, type its password, **Join**. A cable
   needs no setting: press On. **Off** switches the radio and the cable off again.
5. **Update** (lab > System > Update). With the network on, press **Check**. If a newer version is offered, press **Install N**. The lab
   restarts and runs the new version "on trial": if it does not start properly, the factory version comes back by itself after
   about a minute. If the screen says **Needs a new card**, write the new image (step 1).
6. **Factory version** (the button on the Update screen) puts back the version that came on the card. If a bad version shows nothing
   at all, press **Ctrl+Alt+Shift+F12**: the factory version returns in a few seconds, with no network and no mouse.

Your `c:` files, setup and Wi-Fi are not touched by an update or by Factory version. Writing a new card erases all of it: copy
your files off first.
