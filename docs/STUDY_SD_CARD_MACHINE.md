# Quick study: from the web page to a machine you boot from an SD card (2026-11-28)

**The idea (owner):** play with configurations on the website; when one is settled, make a bootable SD card with
that configuration, for a real machine, "something like a Raspberry Pi 400".

**Verdict:** very workable, and most of it exists. Target a **Raspberry Pi 500** (a Pi 5 inside a keyboard).
**Nothing here has been run on any Raspberry Pi**: every speed figure for a Pi below is an estimate.

**Update 2026-11-29:** the owner believes the first target will be a **Pi 400**, with the 2068 able to use the
Pi's hardware (`PI_HARDWARE.md`). By the estimates below it should manage 1x and 2x, is doubtful at 4x and short at
8x: measure with `app/speed.html`.

## How it would work
1. **One base card image**, made once and written with Raspberry Pi Imager: Raspberry Pi OS, a small local
   server, and this app starting full screen in the browser ("appliance mode": just the 2068, no lab panels).
2. On the website, **Save machine** gives the `.ts2068.json` file the lab already makes.
3. **Copy that file onto the card's boot partition.** It is an ordinary FAT drive that Windows, macOS and Linux
   can open. At power-on the machine reads it and becomes that configuration.

One image serves every configuration: change one small file, or keep a card per machine. A web page cannot write
an SD card itself. Making a whole customised image per download is possible but means building and hosting very
large files; not recommended.

**Reused as is:** the simulator, machine files, ROM choice, cartridges and tapes, sound, and the PC key mapping
(it was designed around where PC keys are). **To build:** appliance mode; reading the machine file and a folder
of games from the card; starting at boot with sound and no desktop in sight; safe power-off (a read-only system,
so pulling the plug does no harm); the image recipe.

## Why this approach
| Approach | Reuse | Effort | Notes |
|---|---|---|---|
| **Linux + full-screen browser** | nearly all | small | **Recommended** |
| Linux, no browser (our core under Node with its own screen and sound) | core only | medium | faster start; only if the browser proves too heavy |
| Bare-metal rewrite in C | none | large | near-instant start, but a second simulator to keep matching |
| FPGA (the Spectrum Next's way) | design only | very large | real hardware rather than simulation: the true "successor", a project of its own |

The ESP32-P4 board you own runs `ts2068-p4` (a C emulator). It has no browser: our simulator would not run on it
without being rewritten.

## Which machine
| Machine | Processor | Price seen | For this |
|---|---|---|---|
| Pi 400 (keyboard computer) | Pi 4 class | $60 (4 GB), unchanged in April 2026 | Cheapest. Probably fine at 1x; likely too slow for the faster settings |
| **Pi 500** (keyboard computer) | Pi 5, 2.4 GHz | $130 in Feb 2026, then raised $50 in April: **check** | **Recommended**: about 2.2x a Pi 4 by Raspberry Pi's own benchmark (764 against 340) |
| Pi 500+ | as Pi 500; 16 GB, SSD, mechanical keys | $410 listed (Aug 2026, one review) | Same processor, so no faster for us. Its attraction is the keyboard |
| Pi 5 board in your own case | Pi 5 | not looked up | **The end goal**: your 3D-printed case and keyboard |

Prices come from search summaries; none was confirmed on a seller's page, and memory shortages have moved them
several times this year.

### Estimated speed (the number that decides it)
Measured on this laptop in headless Chrome, writing the screen flat out (the worst case): 1x ran about 14-17x
real time, 4x 4.3-5.4x, 8x 2.3x. **Scaled very roughly** by a guess that a Pi 5 has 0.55-0.7 of this laptop's
single-core speed and a Pi 4/400 0.25-0.3 (the laptop's benchmark score was **not** found; the Pi 400's is
inferred from the Pi 4's):

| Worst case, times real time (below 1.0 cannot keep up) | 1x | 4x | 8x |
|---|---|---|---|
| Pi 500 / Pi 5 | 8-12 | 2.4-3.8 | 1.3-1.6 |
| Pi 400 | 3.5-5 | 1.1-1.6 | 0.6-0.7 |

Browser overhead, picture scaling and heat on a Pi could make these worse. **Do not rely on them: measure.**

**Measuring is easy:** copy the project folder to any Pi, run `python3 -m http.server 8068` in it, open
`http://127.0.0.1:8068/`, choose 8x, play something busy, and read "this computer has ...x to spare" at the
bottom. No other installation.

## The keyboard fits this well
- A Pi 400 or 500 keyboard already has Esc, Tab, Caps Lock, Shift, Ctrl, Alt, arrows and function keys, where the
  app expects them. It will not have your 2068 labels, and some keys (Page Up / Down) may need its Fn key
  [from general knowledge: check on the machine].
- **Your own keyboard (draft 5) only has to behave as an ordinary USB keyboard** (a small microcontroller can do
  that) and it works with the app on any Pi or PC. That separates building the keyboard from building the
  computer. The 2068 key labels and the three spare keys are then free choices. (Not researched: the
  controller board and its firmware.)

## Things to settle before sharing cards
- **ROMs:** the stock Timex ROMs have unclear rights. A card given to others could ship with Leap (MIT) and let
  each person add their own.
- **TSRun's code** is in the app: Josef's permission must cover handing out images that contain it.
- **What the card is:** a simulation on a Linux computer. It looks and behaves like your machine; it is not new
  silicon, and a real 2068's cartridges and add-ons cannot plug into it.

## Suggested next steps
1. **Measure on a real Pi** before designing further. If you already have a Pi 4, 400 or 5, use it. If buying,
   a Pi 500 from a seller that takes returns.
2. If speed is good enough: build appliance mode and "read the machine file from the card" (testable on this
   laptop), then the image recipe, then try it on the Pi.
3. Later: your keyboard as a USB keyboard; a Pi 5 board in your printed case.

## An FPGA board and keyboard instead (asked the same day)
An FPGA is a chip whose circuits are loaded from a file, so the machine is **real digital hardware**, not a
program imitating it. That suits the "successor" goal. **Nothing below was run or built.**

**Found: 2068 FPGA work already exists** (GitHub, read 2026-11-28: licences and READMEs only, no code review):

| Project | What it is | Licence | Updated |
|---|---|---|---|
| [shaeon/TS2068_MiSTer](https://github.com/shaeon/TS2068_MiSTer) | TS2068 (NTSC, 262 lines) and TC2068 core for MiSTer; `.dck`, `.tap`, `.tzx`; ports Kyp069's core | GPL-3.0 | 2026-11-18 |
| [Kyp069/ts2068](https://github.com/Kyp069/ts2068) | the TS2068 FPGA design it comes from | GPL-3.0 | 2025-08-21 |
| [zambujal/TC2068_MiSTer](https://github.com/zambujal/TC2068_MiSTer) | TC2068 core built on MiSTer's Spectrum core; offers a Z80 with the Q flag behaviour; says tried on a MiSTer, still in test | **none found** | 2026-11-11 |
| [LoadZX/timex_scld](https://github.com/LoadZX/timex_scld) | the Timex video chip (TC2068 / TC2048) rebuilt, aimed at a small programmable chip, with circuit board files | CC BY-SA 4.0 | 2026-10-12 |
| [MiSTer-devel/ZXNext_MISTer](https://github.com/MiSTer-devel/ZXNext_MISTer) | the Spectrum Next on MiSTer | GPL-2.0 | 2026-10-22 |

Their video-delay behaviour was **not** established. Our probes and two real machines' numbers are a ready test
of it.

**The key catch:** a web page cannot turn your choices into a new FPGA design. Building one needs the maker's
tools and many minutes (MiSTer's use Intel Quartus). The workable form is **one FPGA design with every option
built in**, switched by settings: the same machine file on the SD card, read at start. So:
- only parts already built into the design can be chosen;
- **each new part is made twice** (JavaScript for the lab, a hardware language for the FPGA) and kept matching.
  `HARDWARE_CONTROL.md`'s registers are the shared contract, and our tests and probes can check both;
- how a core would read our machine file was not looked into.

Faster CPU settings should be far less of a problem than on a Pi: the Spectrum Next runs a Z80 in an FPGA at
28 MHz. Whether these 2068 cores can run faster, and what that takes, was not checked.

| Board | Price seen (**check**) | For this |
|---|---|---|
| **MiSTer** (Terasic DE10-Nano, or the MiSTer Pi clone) | DE10-Nano about $225; MiSTer Pi $99 board, $115 with RAM, in a review about two years old | **Best start:** 2068 cores exist for this platform. Whether memory add-on is needed by the 2068 core was not checked |
| Sipeed Tang Console 60K / 138K | $69 / $99 at launch; about $109 seen listed for a 60K | Cheaper; **no Spectrum or Timex core found**, so porting work |
| Spectrum Next clone N-Go (board) | EUR 139.90 before tax listed | A finished Spectrum-family computer; it is the Next's design, not a 2068 |

**Keyboard:** for a MiSTer, a keyboard that behaves as a USB keyboard is the straightforward route [the search
did not confirm USB keyboard details], so the same custom keyboard would serve Pi, PC and FPGA. But a core has its
own key mapping, and MiSTer keeps F12 for its menu: **our layout's extra keys would need changes in the core.**
Later, a keyboard on your own board could wire straight to the FPGA's pins.

**Licences:** changes to a GPL core must be shared under the GPL. Keep FPGA work in its own repository, apart from
this MIT-licensed project. Do not build on the core with no licence without its author's permission.

**Suggested path:** (1) get a MiSTer-type board; (2) run the stock TS2068 core and **our probes** on it, comparing
with your two real machines: that says how faithful it is before anything is built on it; (3) only then try one
small change (a speed setting) end to end. The Pi route stays the quicker way to a bootable card of what the lab
can already do; they do not exclude each other.

Further sources: [Tang Console (CNX Software)](https://www.cnx-software.com/2025/05/27/sipeed-tang-console-a-gowin-gw5ast-gw5at-board-with-60k-or-138k-lut-for-fpga-development-and-retro-gaming/),
[N-Go listing](https://ultimatemister.com/product/zx-spectrum-next-n-go-board/),
[MiSTer Pi review](https://www.timeextension.com/reviews/mister-pi-a-usd99-gateway-to-fpga-retro-gaming).

## Sources
- [A new 3GB Raspberry Pi 4 and memory-driven price increases (Raspberry Pi)](https://www.raspberrypi.com/news/a-new-3gb-raspberry-pi-4-for-83-75-and-more-memory-driven-price-increases/)
- [RAM shortage bumps Raspberry prices (The Register)](https://www.theregister.com/2026/02/02/raspberry_pi_ram_shortage_price_hike/)
- [500+ price and 3GB model (Tom's Hardware)](https://www.tomshardware.com/raspberry-pi/raspberry-pi-launches-3gb-model-to-fight-increasing-dram-prices-flagship-500-model-now-costs-almost-as-much-as-a-mac-mini)
- [500+ review with the $410 listing (itechguides)](https://www.itechguides.com/raspberry-pi-500-review-rgb-clicky-keys-and-nvme-storage-but-now-410/)
- [500+ specifications (LinuxGizmos)](https://linuxgizmos.com/raspberry-pi-updates-keyboard-pc-with-new-500-model/)
- [Benchmarking Raspberry Pi 5 (Raspberry Pi)](https://www.raspberrypi.com/news/benchmarking-raspberry-pi-5/)
- [Kiosk mode tutorial (Raspberry Pi)](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)
- [The boot folder](https://github.com/naushir/documentation/blob/master/configuration/boot_folder.md)
