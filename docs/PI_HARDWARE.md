# The Raspberry Pi's hardware, from the 2068

## One machine, three forms (owner, 2026-11-30). This replaces "programs use the Pi's hardware"
The owner chose to design these as **features of the new machine**, and: "The idea is that the PI is easy to obtain
and could allow someone to physically try before going to the trouble of FPGA. They PI gives a full board, case,
keyboard and components. That is why it was chosen."

| Form | What it is for |
|---|---|
| Browser simulator | design and test |
| **Pi 400** | a physical machine to try, easy to obtain: board, case, keyboard and components. It runs the simulator and its parts stand in for the machine's |
| FPGA | the machine built as hardware |

Rules for these features (**Claude's proposal** for carrying that out; not yet agreed one by one):
1. A 2068 program sees only the **machine's** registers, the same in all three forms. Nothing it uses is named or
   shaped after the Pi, Linux or the browser.
2. Each feature says what stands behind it in each form.
3. Programs ask whether a feature is there and wait on a "ready" bit. They do not count on how fast it answers,
   because the three forms will differ.
4. Optional extras that one form lacks read as "not fitted".

| Feature | Simulator | Pi 400 | FPGA (a first idea; **not designed or checked**) |
|---|---|---|---|
| Added memory | host memory | the Pi's memory | RAM chips beside the FPGA |
| Storage | **built (E1, E2): files kept by the browser** (IndexedDB, one key per file, 64 MB) | one folder on a separate small FAT partition or a USB drive, never the whole disk: bridge routes built (E2); on the Pi 400 the partition mounted and a file saved through the lab's file server came back after a restart (2026-12-07); the owner's typed `SAVE "c:hi"` and a power cycle **not tried**; E4-E5 add pictures, `OPEN #` streams and `MOVE` on the same folder (nothing new on the Pi side) | an SD card socket and a helper processor (not designed); `STORAGE.md` |
| Network (`NETWORK.md`; off until switched on) | **built (N2, N3): `w:` reads the web by the page's `fetch`; `n:` links windows of one browser** | built (N4): the bridge fetches and links, only when started with `--net`, or on the card by the lab's System tab (T1); the Network demo ran between this computer and a Pi 400 over Wi-Fi (2026-12-08); the System tab **not tried on a Pi 400** | a Wi-Fi module doing TLS, HTTP and the link blocks (not designed) |
| ROM sets (F7; the machine's ROMs, `ROMS` folders on a card) | built: the lab's ROM menu and its Load button (`stock`, `stock-commands`, `leap-v2`, `leapnext`) | choosing sets from its own card: **not tried on a Pi 400** (the lab itself has run there, card release 1) | built in the HDL and on the Tang Nano 20K over serial (`tools/fpga-load.mjs`); from a microSD card in SPI mode (menu, countdown): built and simulated, **not tried with a real card**; see `fpga/figures/f7-rom-sets.md` |
| Gateway and `*` commands (F8; ports `$27`/`$2F`, command banks, doors) | built: the lab's `stock-commands` choice (`core/command-hw.js`, `doors.js`, `hwregs.js`) | the lab has run there (card release 1); the gateway itself: **not tried on a Pi 400** | built in the HDL and run on the Tang Nano 20K with Classic + `*` commands loaded over serial (2026-12-20); see `fpga/figures/f8-gateway.md` |
| Added memory and the DMA (F9; registers `$10-$1F`, `$38-$3F`, `$F0-$F3`) | built: `core/mapper.js`, `core/dma.js` (the lab's `plus-1792k`, DMA) | the lab has run there (card release 1); added memory and the DMA themselves: **not tried on a Pi 400** | built in the HDL (bank 3 of the board's SDRAM, no block RAM) and run on the Tang Nano 20K with Classic + `*` commands loaded over serial (2026-12-20); not cleared at power-up (D-F9-2); see `fpga/figures/f9-memory-dma.md` |
| CPU speed (F10; registers `$08`/`$09`, the slow door, `SPEED.TXT`) | built: `core/bus.js`, `hwregs.js`, `slow-door.js`; 1x, 2x, 4x, 8x | the lab runs there (card release 1); the top speeds are optional on a Pi 400; **not tried on a Pi 400** for speed beyond the lab | **built and board-checked at 1x and 2x (2026-12-21): the board's top is 2x**; 4x equals JS in simulation but is not timing-clean on the board (F-162's one try failed; a further fix is looked at separately); a 4x or 8x request gives 2x; 8x designed on paper, not built, needs 4x on the board first. `fpga/figures/f10-speed.md` |
| SCLD 2 drawing commands (`$40` = 3: colour rule, FLIP, FILL, string, CIRCLE) | built: `core/scld2.js`; demo "Drawing" | the same program; **not tried on a Pi 400** (check list below) | engine program and, to plan with, 260-420 cells (an estimate), maps and fonts in the picture RAM, no outside part; not designed further, not measured |
| Clock | the computer's | the Pi's | a clock chip with a battery |
| Pins (parked) | pretend pins | GPIO | FPGA pins with protection; voltages to check |
| Temperature | pretend | the processor's | probably optional |

**Pi 400 check list, SCLD 2 drawing commands (none tried yet).** Start the demo "Drawing" from the Demos tab.
1. All six pages appear, SPACE goes on, and the end says `SCLD 2 DRAWING DEMO DONE`.
2. Page 3: the three shapes fill at once by eye; the snake changes between blue and green without the picture or sound stalling; after SPACE a red fill is stopped half way (red above, the old colour below) and a line says so.
3. Pages 2 and 5: the box flips and the rings come and go steadily.
4. Page 6: the four numbers, and whether the emulator keeps real speed while they are measured (note them beside the PC's: the page on the PC at 1x, from the Demos tab: boxes 3,601, fills 549, letters 45,792, circles 2,992 a second of the machine's time, give or take a few; a slower computer shows the same numbers, only later).
5. The worst FILL the tests know (a snake of columns, 512 x 384) is worked out in one go: 30 to 110 ms of host time in Node on the PC, by how busy it is; on the Pi it may be a short stop of the picture or sound. Page 3's snake is near that shape.

**Rule (owner, 2026-11-30): every feature must work on a Pi 400; top speeds are optional there** and may need an
FPGA or a faster computer. Where "top speed" begins is not set: measure with `app/speed.html` on a real Pi 400.
By earlier estimates (not measured) the faster CPU settings are the doubtful part
(`STUDY_SD_CARD_MACHINE.md`).

**Not done:** the registers have not been redesigned. What is below describes the code as **built**, which is still
Pi-named; step 3 of `ROM_PLAN.md` is where memory, storage and network are designed.

---

**Target (owner, 2026-11-29, said as "I believe"):** a Raspberry Pi 400 first.
**Goal as we understand it:** programs on the lab's 2068 can use the Pi's hardware. The wording was "the 2068 IDE
to have access to all the various hardware on the Pi"; if it meant something else (such as the lab's own panels
managing the Pi), this plan changes.

**Nothing here has run on a Raspberry Pi.** Facts about the Pi below are from general knowledge, not checked
against its documentation.

**Direction (owner, 2026-11-29):** use what is **built into the 400**: network, storage, memory and the like.
Expansion beyond that is not part of this for now. The pins are **parked**: built, but no further work on them.
Proposed order, not yet agreed: memory, storage, network.

## How it works
```
2068 program -> ports $27 $2F -> core/pi-part.js -> host -> pretend Pi (anywhere)
                                                        \-> tools/pi-bridge.py -> pretend pins, or gpiozero (--gpio)
```
- Fit it with **Extras: Raspberry Pi hardware** (machine file slot `extras: "pi"`). Off at reset, like every part.
- Boot checks and the Compare tab always get a pretend Pi. Only the machine on screen can reach real pins.

## Registers (part bit 5 of `$04`)
| Register | Meaning |
|---|---|
| `$A0` | Pi part version, `1`; `0` = not fitted |
| `$A1` | read only. bit 0: the Pi side is answering; bit 1: real pins |
| `$A2` | bit 0: pins on. **While 0, no pin is touched** and inputs read 0 |
| `$A4-$A7` | direction, 1 = output. First register is GPIO 0-7 (so `$A6` is GPIO 16-23) |
| `$A8-$AB` | output level |
| `$AC-$AF` | read only: pin levels |
| `$B0-$B3` / `$B4-$B7` | pull-up / pull-down on inputs (both set: up) |
| `$B8` | write anything: take one reading of the clock |
| `$B9` `$BA` `$BB` | read only: hours, minutes, seconds of that reading |
| `$BC` | read only: processor temperature, whole degrees C; 0 = unknown |
| `$BD-$BF` | kept |

- Only GPIO 2-27 can be used.
- **An input is only read if it has a pull-up or pull-down.** The bridge takes no other pin, so it does not
  disturb pins something else is using.
- Reset, taking the part out and leaving the page release the pins. If the bridge hears nothing for 2 seconds it
  releases them itself. One window at a time can hold them.

## Limits that matter
- **Timing is not kept.** The 2068 never waits: a read gives what the bridge last said, at least one round trip
  old (it is asked every 20 ms or so; **real delay not measured**). Output changes arrive in order but bunched.
  LEDs, buttons, relays: reasonable. Servos, bit-banged serial or I2C, tone from a pin: **no**. If more than 512
  changes wait, the oldest are dropped. Those need their own registers, with the Pi doing the timing.
- A browser slows a hidden tab's timers, so pins react slower there (and may be released).
- The register timing is the invented "Successor" mode: never delayed by the video chip.

## What a Pi 400 has, and where each stands
| Hardware | State | How a 2068 program would get it |
|---|---|---|
| GPIO pins | **built**; real pins untested | registers above |
| Clock | **built** | `$B8-$BB` (time only, no date) |
| Temperature | **built**; untested on a Pi | `$BC` |
| HDMI picture, sound over HDMI | the app, through the browser; untested | nothing needed. New video modes are phase 8. (The Pi 400 has no headphone socket) |
| Keyboard | the app's PC key mapping; untested on the Pi's own | nothing needed |
| USB game pad | the app already reads one as joystick 1; **never tested** | stock joystick |
| I2C, SPI, serial port, PWM | not built | block registers (write bytes, start, read back); the Pi does the timing |
| Storage (SD card, USB drives) | **registers `$C0-$CF` built (E1, `STORAGE.md`); the bridge's folder built (E2, `--files DIR`), mounted and written on a Pi 400 (2026-12-07)** | files in **one folder only**, never the whole disk; the owner's typed `SAVE` and a power cycle not tried on a Pi 400 |
| Network (Ethernet, Wi-Fi) | built (N4, `NETWORK.md`; on the card switched by the lab's System tab, T1); the System tab not tried on a Pi 400 | the owner agreed to channels (2026-12-08): off until switched on outside BASIC |
| Bluetooth | not planned | pads and keyboards paired in Pi OS should appear as ordinary ones [assumption] |
| Mouse | not built | position and button registers, from the browser |

## Motion (step F)
Two pictures, the view offset and sprites are chip features, so a 2068 program on a Pi 400 gets the same words as in the browser; nothing about them is Pi-only. **Not tried on a Pi 400.** The simulator's work for them (Node): a mode 6 frame is 1.9 ms plain, 1.35 with an offset, 2.2 with 16 sprites and 3.1 with 64; the touch pass 0.8 ms; a copy of a whole picture 0.6 ms. The Pi's measured mode 6 frame (4.8 ms) is 2.5 times the laptop's, so a frame with 64 sprites is expected at about 8 ms of 16.6 (a guess, I). The top speeds stay optional: at 8x the machine already runs at 0.8x on the Pi. `app/speed.html` has rows for the offset, 16 and 64 sprites, the touch pass and a picture copy, written to run on a Pi 400 and **not run on one**.

## Files on the Pi (step E2; the partition mounted and a file came back on a Pi 400, 2026-12-07; the owner's typed `SAVE` and a power cycle **not tried**; the steps below are by hand, the image build `tools/pi-image-build.sh` makes the partition on a new card)
The 2068's `c:` files live in one folder on a **separate small FAT partition** (decision 8), never on `/boot/firmware` (a power cut there could damage the FAT that boots the Pi).
1. **Make the partition** on the card, once (a PC can do it, or `parted`/`fdisk` on the Pi before the read-only overlay is on): FAT32, a few hundred MB, label `TS2068FILES`. Writing the card image with the Imager
   does not make it; the steps are by hand here; `tools/pi-image-build.sh` makes it for a new image.
2. **Mount it** where the kiosk user can write it: an `/etc/fstab` line such as `LABEL=TS2068FILES /mnt/ts2068-files vfat uid=1000,gid=1000,umask=022,flush,nofail 0 0` (user id and options are
   a guess: check with `id`), and `sudo mkdir /mnt/ts2068-files`. `flush` writes at once. With the read-only overlay, `/etc/fstab` must be changed with the overlay off (`disable_overlayfs`).
3. **Start the bridge with the folder:** the project's `pi/labwc/autostart` now starts `pi-bridge.py --files /mnt/ts2068-files`, so the mount point **is `/mnt/ts2068-files`**. It is harmless while the folder is missing: the bridge says so in its banner, and the Media tab says the files are
   **not kept** (they would sit in the kiosk browser's store, which goes at power-off). The kiosk reads `pi/labwc` from the card (`labwc -C /boot/firmware/2068-Hardware-IDE/pi/labwc`, `STATUS.md`, 2026-12-02), so copying the folder
   (`node tools/pi-kit.mjs copy`) brings the new `autostart`; the overlay stays on. **Not tried on a Pi 400.**
4. **Copy files in or out** with any computer: plug the card's partition in; names are FAT 8.3 (capitals shown whatever the case on disk; anything else is skipped by DIR). Check: open the **Media** tab, the files show; `curl -H 'X-TS2068: 1' http://127.0.0.1:8068/pi/files` on the Pi.
Open: whether the Pi's Chromium allows the files route in the kiosk, the partition's size, a power cut during a write (the temporary file and rename are meant to keep the old file; FAT has no journal and a rename there is not known to be crash-safe; **not measured, not tried on FAT or a Pi 400**). The step-E2 tests ran on the build computer's own file system.

## The trial kit (step L; **not tried on a Pi 400**)
Run on the development computer; owner's lines in `PI_TRIAL_CHECKLIST.md`, plan `STEP_L_PLAN.md`.
```
node tools/pi-kit.mjs check            reads only: card, kiosk, debugging, what a copy would change in pi/labwc
node tools/pi-kit.mjs copy             the committed lab onto the card, verified, then the Pi restarts
node tools/pi-kit.mjs back [--orig]    the previous copy (--orig: the one found before the first copy), then restart
node tools/pi-kit.mjs demos [id...]    speed page, idle, each demo measured; out/pi-trial/DATE-TIME/report.md; restart
node tools/pi-kit.mjs show ID          one demo on the Pi's screen, left there (debugging stays on)
node tools/pi-kit.mjs off              restart: debugging off, checked
   --pi user@host (or inbox/pi-host)   --key FILE   --seconds N   --local (this computer stands in; says so)
```
- **Card:** only the folders `2068-Hardware-IDE`, `.new`, `.old`, `.swap` and `.orig` (the copy found before the first kit
  copy, never removed) on `/boot/firmware`. The system, the logo, the overlay and the boot files are not touched.
- **Debugging** (for `demos` and `show`): `pi/labwc/autostart` gives Chromium the debugging port only while
  `/run/ts2068-debug` exists. `/run` is memory, so a restart or a power cycle ends it. The kit reaches the port through
  an ssh tunnel that listens on this computer only. While it is on, any program on the Pi or on this computer could drive
  the page.
- **A report is not a verdict:** its pictures are what the page drew, not what the monitor shows; picture, sound and keys
  are for the owner.

## Speed (step H)
`*speed`, `$08`/`$09` and the slow door are machine features (a 2068 program sees them the same in the browser, on a Pi 400 and in an FPGA); nothing is Pi-only. On a Pi 400 the top speeds stay optional: whether 8x runs at full speed needs a measurement with `tests/bench.mjs` (the earlier Pi figure above was 0.8x at 8x, **before** the slow door; the door adds one test per fetch above 1x and nothing at 1x). The Speed demo and `tests/speed-door-speed.mjs` print the loop's frames at each speed. **Not tried on a Pi 400.**

**FPGA (F10, 2026-12-21):** the board is built with the speeds 1x, 2x and 4x (the top is 4x, F-164: a request for 8x gives 4x; 4x equals the JS machine in simulation and the three-stamp build passes timing; not yet run on the board; `TOP = 1`, a top of 2x, is the fallback). The registers `$08`/`$09` and the slow door are the same words as in the browser. Pi 400: the top speeds stay optional; **not tried on a Pi 400**. Details: `fpga/figures/f10-speed.md`.

## The `@` functions (step J)
A machine feature: the door and the Z80 code in the command ROM are the same in the browser, on a Pi 400 and in an FPGA; nothing is Pi-only, and no
Pi hardware stands behind it. The extra check on each character BASIC reads showed no difference in the simulator's speed beyond the noise (five runs
in Node on the development computer). **Not tried on a Pi 400.**

## Demo and speed test
- **Demo:** Load `demos/pi-pins.tap` with the part fitted. Counts on GPIO 16-23, waits while GPIO 24 is low, shows
  time and temperature, SPACE stops. With pretend pins, watch and click them on the **Pi** tab. On a Pi: 8 LEDs
  **each with a resistor** on GPIO 16-23, and a button from GPIO 24 to ground. Build: `node probes/build.mjs pi-pins`.
- **Pi 400 speed test (tried 2026-12-02, Chromium on Raspberry Pi OS 64-bit):** the whole machine runs 4.7x real
  time with video delays (BASIC prompt 6.9x); at 8x processor speed 0.8x, at 4x 1.5x. An SCLD 2 mode 6 frame takes
  4.8 ms of 16.6 ms. Figures: `measurements/pi400-speed-2026-12-02.txt`. Nothing else here has been tried on a Pi 400.
- **Speed test:** Compare tab, **New-hardware writes** (simulated 2068 time). It says nothing about how fast real
  pins change.

## How it could be built
It already is a computer's own pins behind two ports: **emulation on a Pi**. On a real 2068 the same registers
would need a board on the expansion connector that decodes `$27`/`$2F`: a small FPGA or microcontroller with 3.3 V
pins and level shifting to the 5 V bus. Not designed; the ports are still provisional.

## The SCLD 2 on the FPGA board
The Tang Nano 20K build has modes 1-4, sprites, the second picture, the palette, the drawing engine and 512K of video memory; modes 5 and 6 and DMA to video memory are built in the source and tested in simulation only, not yet in the published build (`fpga/figures/scld2-connected.md`). The simulator, and so a Pi 400 running it, has all of the SCLD 2; the demos `scld2-connect` and `scld2-speed` have not been tried on a Pi 400. Where the board differs from the simulator: SC1 a wait ends on a T-state; SC2 ended with W1 (2026-12-22, built and simulated, not yet on the board: the board's last build still runs SCLD 2 modes at 1x); SC3 video memory read while the engine works shows partial work, and a CPU write into video memory (through a slot) made while a `FILL` is running can be painted over (during other commands it waits and lands on top, F-234, built, not on the board; with the screen watch on, the simulator, so also a Pi 400, paints a changed stock cell over such a write at the next frame, the board does not; not tried on a Pi 400); the simulator draws at once, so there the write stays. Wait until `$52` bit 7 is 0 first (with step EB, bench only: an engine read may also come from a line of 16 bytes read earlier in the same command); SC4 the engine is slower than the simulator's pace (32 full boxes: 26 frames on the board, 8 in the simulator; with step EB, on the bench only, it is slower than the pace for letters, rows under 8 words (estimate) and at 1x until the CPU is held); SC5 a mode write's record clear takes 3,072 clocks; SC6 ended with R3b (in simulation only so far); SC8 in modes 1-4 a DMA may hold the processor longer; SC9 the first line after a mode write may show the old line; SC17 video memory is not cleared at power-on; SC18 ended with W1 the same way (`$08` reads the wanted speed); SC19 (W1): above 1x the CPU may wait for memory, so results equal the simulator's and the time may not (1x is unchanged). Not built in this stage: the video ROM and stock-screen link (`PAPER 16` and up stop with an error).

## Trying it
Here, with pretend pins: `node tools/serve.mjs --open`, or through the bridge,
`python3 tools/pi-bridge.py --machine demos/pi.ts2068.json --open`.

On the Pi (**untested steps**): unpack `ts2068-lab` and in it run `python3 tools/pi-bridge.py --open`.
1. First measure: open `http://127.0.0.1:8068/app/speed.html`, press Measure, copy the results back.
2. Then the demo with pretend pins.
3. Only then, with the wiring checked, restart with `--gpio`. GPIO is **3.3 V only**; 5 V damages the Pi.

`http://127.0.0.1:8068/?appliance` shows only the 2068.

**The kiosk's lab (step T0; `STEP_T_PLAN.md`; the kiosk with F9 lab at 4x has run on a Pi 400; the pointer and the saved setup there not tried).** In `?appliance`, **F9** shows the whole lab over the 2068 and F9 or Esc hides it "F9: lab" shows for 5 seconds at power-on. The pointer is hidden by the page's CSS and shows while the lab is open; labwc keeps the transparent cursor theme (`pi/cursors/blank`) and `pi/labwc/autostart` starts Chromium with a visible one (the first of Adwaita, PiXflat, DMZ-White found; the image installs `adwaita-icon-theme`), so the lab shows a pointer (whether Chromium on labwc honours it is unknown until tried). While the lab is open its keys are the lab's, even after a click on the picture; Esc closes it. The keyword manual and speed-page links are hidden in the kiosk. With `--setup FILE` the bridge starts the 2068 as the **full machine** (`pi/full.ts2068.json`: `*` commands ROM, 4x, 512K, SCLD 2, Pi hardware, measured delays; pins stay pretend) and keeps a setup chosen in the lab (the Machine tab's menus, Stock machine, an opened machine file, sound, joystick, media; not a demo, tape, cartridge or own ROM) in that file (at most 4 KB, written temporary-file, sync, rename). Order at power-on: the saved setup, else `ts2068-machine.json`, else the full machine; a saved setup that does not pass `configFromText` starts the full machine with a message. "Starting setup" (header, Pi only) deletes it. Until the data partition exists (T1) the file is `lab-setup.json` on the files partition, a name too long for `c:`; a card without that folder says its choices are not kept.

## The RAM disk `m:` (E6)
`m:` is a second volume held in RAM by the storage part's host: on the Pi the page or the bridge's host keeps it in memory, so nothing is written to the card or the files folder, and it is empty when the machine is switched off (`FORMAT "m:";n` makes it again). It is limited to 1 MB. In a machine with an FPGA the helper (an outside microcontroller such as an RP2350, as the TS-Pico uses, or an ESP32) holds it; an RP2350's 520 KB of SRAM would need QSPI PSRAM for an `m:` above about 256 KB (I: not checked against a datasheet). **Not tried on a Pi 400.**

## The second AY (step I)
Nothing of the Pi's own: the second chip is worked out by the app and added to the first chip's sound before it goes to the browser's audio. It costs the
host about 0.13-0.17 ms a frame in Node on the development computer (`tests/sound2-speed.mjs`). Sound over HDMI is untested. **Not tried on a Pi 400.**

## The DMA (step M)
A machine feature (`DMA.md`): nothing of the Pi's own stands behind it, and nothing is Pi-only. In the browser and on a
Pi 400 the app copies the bytes itself; in an FPGA it is a block in the chip. In Node on the development computer, simulating
192K video to video took under 1 ms (`tests/dma-speed.mjs`), and 16K into `$4000-$7FFF`, which goes byte by byte past the
beam, 0.27 ms in mode 0 and 0.47 ms in mode 2 (the end review's probe). **Not tried on a Pi 400.**

## `*store` and `*fetch`
No new hardware: ROM words that use the DMA (above), so the Pi 400 and FPGA needs are the DMA's. **Not tried on a Pi 400.**

## Still to do for a boot-from-card machine
Start at power-on in a full-screen browser; sound without a first click; a folder of games; safe power-off; the
card image recipe. All need the Pi to try properly.

**The card's system and the Network screen (step T1; `STEP_T_PLAN.md`; not tried on a Pi 400).** The image gets a fourth partition `TS2068DATA` (ext4, 256 MB, `nofail,nodev,nosuid,noexec`) holding `net/` (root, 700), `app/` and `user/` (the saved setup and the 2068-programs switch); the bridge (`--setup-mount`) and the helper write there only while it is a mount point, else the lab says its choices are not kept. The kiosk service runs `/usr/lib/ts2068/start` (root's, read-only), which starts labwc with `/usr/lib/ts2068/labwc` (`rc.xml` without Super+T, `autostart`, `environment`); Ctrl+Alt+Shift+F12 asks the helper for the factory lab (a stub until T2). The **root helper** (`pi/system/helper`, `ts2068-helper.service`, socket `/run/ts2068/helper.sock`, group `ts2068`, caller checked with `SO_PEERCRED`) has fixed verbs (`hello status scan join net forget factory restart`) and takes no path, command or address; the Wi-Fi password goes page, bridge, helper once, into a root mode-600 NetworkManager key file in `net/` (copied to `/run/NetworkManager/system-connections` at each start); it is never logged or put on a command line. A polkit rule refuses the kiosk user all of NetworkManager; the kiosk user is out of `netdev adm lpadmin cdrom games`; Bluetooth is off; Chromium may open only `127.0.0.1:8068` and the bridge and Chromium restart two seconds after they end. The lab's **System** tab (shown only when the helper answers; the bridge's `POST /pi/admin/VERB`, same origin, `X-TS2068`) has Off/On, country, the Wi-Fi list, password, Join, status and Forget, and the tick "2068 programs may use it", which makes the bridge turn `w:` and `n:` (and UDP 20680) on and off. `pi-kit.mjs net` and `machine` and the `ts2068-net` file are gone. Untried: NetworkManager's reply to a wrong password, WPA3, the country setting (`iw reg set`) on the Pi 400's radio, whether the helper starts before the kiosk.

**Updates and the factory copy (step T2; `STEP_T_PLAN.md`; not tried on a Pi 400).** The lab's **System > Update** screen has Check, Install N, Factory version, the version line, the release notes (as text) and a progress bar; its words for errors are plain (not signed by us, needs a new card, no update published, and so on). It talks to the root helper through the bridge (`check`, `install`, `factory`, `healthy`; progress is part of `status`). **Source:** the latest release of `nchiker/2068-Hardware-IDE` at a fixed https address in the helper (`.../releases/latest/download/`), assets `update.json`, `update.json.sig`, `ts2068-lab-N.tar.gz`; redirects to any host are followed (https only), because **the signature decides, not the host**. **Checks, in order:** `ssh-keygen -Y verify -n ts2068-update` against `/usr/lib/ts2068/update-keys` (two public keys: main and spare), then the fields of `update.json`, the size (at most 32 MB) and SHA-256 of the tarball, a number higher than the running lab's, "needs a new card" if the update asks for a newer system, then `tarfile` with `filter='data'` over ordinary files and folders only (names of letters, digits and `. _ + -`, at most 4000 entries, 64 MB unpacked, depth 10, no repeats), and `VERSION` inside must carry the signed number. **Install:** unpack into `app/.incoming`, sync every file and folder, rename to `app/lab-N`, then replace `app/state.json` (temporary file, sync, rename, sync the folder); a pulled plug before that last step leaves the old copy running, and the helper clears leftovers at its start. Two copies exist: the updated one and the factory one on the boot partition. **Trial:** the new copy is "on trial"; `helper --pick` (a root step, `ExecStartPre=+`, before the kiosk) counts its starts; the page says `healthy` 8 seconds after the System tab has heard the helper; with no report in 90 seconds, or on the third start after two that never reported, the factory copy runs again and the screen says the update did not start. Ctrl+Alt+Shift+F12 or **Factory version** puts the factory copy back at once (it also works with no network). An updated copy is used only while the boot copy is the one it was made over (`base` in the state), so a lab copied onto the boot partition wins. Setup, network and `c:` files are never touched. The helper runs threaded so a long download never blocks `factory` or `status`. **What an update cannot change:** Pi OS, Chromium, the kernel, the helper, the launcher, the kiosk service, the boot logo, the keys. **Not tried on a Pi 400:** everything above was run only against a pretend NetworkManager and a local test server with throwaway keys.
