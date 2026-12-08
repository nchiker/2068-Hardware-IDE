# Runbook: the remaining items (2026-12-08)

How to take each item from here to done without waiting for answers that could have been given earlier. The order is the
agreed one (`HANDOFF_NEXT.md`). Item 2, DMA to devices, was **skipped** (owner, 2026-12-08: no gain at 4x or 8x;
`STEP_O_REVIEW.md`).

## The loop for every item
1. **Does it pay?** Where the aim is speed, measure today's cost at 1x, 2x, 4x and 8x before designing. No visible gain
   at the speeds used (the owner's Pi runs at 4x): say so and skip.
2. Plan the whole item in one file (`STEP_x_PLAN.md`), with its owner questions at the top.
3. **Opus reviews every design** (owner, 2026-12-08), and the finished code (owner, 2026-12-06); no need to ask. Ask the
   plan's questions once.
4. One Sonnet builder runs the parts, committing each when its tests pass.
5. **Only the impacted tests, once** (owner, 2026-12-08: `run.mjs --all`; no reruns, no `--everything`), screens looked
   at, the owner's keys typed first.
6. Copy to the Pi (`pi-kit.mjs copy`), run the changed demos there, update `STATUS.md` and `HANDOFF_NEXT.md`, push.

Cheap agents (Haiku, Sonnet) do surveys, measurements, test runs and docs.

## Order now (owner, 2026-12-08)
`*sprites` (3), keyboard registers (4), then the showcase demo (6: "demo of features - impress me"). The Pi card build
(7) runs alongside, from now. Window input (5) after the showcase. Pi pins (8): nothing is wired, so real pins wait.

## Items

### 3. `*sprites`, many sprites from a table: planned
`STEP_P_PLAN.md`. It pays at every speed.
- **Decided:** bounce at the edges (owner, 2026-12-08).
- **Then:** plan review, build P1-P3. No owner hands needed beyond trying it.

### 4. Keyboard registers: check it is wanted before designing
Designed in outline only: `$20-$23` one bit per new key, `$24`, `$25` (`HARDWARE_CONTROL.md`). Not designed: which key is
which bit, ROM support (200-400 bytes, estimate), the FPGA side.
- **Pays?** It gives programs the new keys of the layout (draft 5). Nothing uses them today.
- **Owner:** which new keys matter and what for. With no answer, move it behind item 6.

### 5. Window input, and `LPRINT`/`LLIST` into a file: not designed
`INPUT #n` and `INKEY$ #n` on a window report J today; `INKEY$ #4` on the network comes with this.
- **Check first (a study, before any plan):** stock `INPUT #n` selects the K channel and clears the lower lines; whether
  the 2068 supports `INKEY$ #`; whether the stock printer stream can be pointed at a file. Any of these may be "no".
- **Owner:** how a window's input should look; the words for printing to a file.
- Two separate parts: either may be done without the other.

### 6. Showcase demo: wants `*sprites` first
Sprites, 256 colours, smooth scrolling and both sound chips at once; explains itself; no new hardware.
- **Check first:** it runs at full speed on the Pi (a 64-sprite mode 6 frame measured 9 ms of 16.6 there; sound and
  scrolling on top are not measured).
- **Owner:** what it should feel like (a game scene, a title sequence, a tour); look and listen on the monitor.

### 7. Pi card build: planned and reviewed, ready
`PI_CARD_BUILD_PLAN.md`, `PI_CARD_BUILD_REVIEW.md`. Does not depend on items 4-6; "once the parts above are in" was
the agreed order. Also to build into it: the image takes the lab's setup (`ts2068-machine.json`).
- **Owner, by hand:** `sudo apt install qemu-user-static zerofree`; run the build with `sudo`; a Wi-Fi file outside the
  repository (never pasted into a session); a spare card, 8 GB or more; try the public image.
- **Owner, to decide:** the go; whether ROMs go in a published image.
- **Unchecked:** rebuilding the boot files off the Pi, image size against GitHub's 2 GB, Pi 4 and 5. The review found
  the read-only protection can fail silently: the build must test it.

### 8. Pi hardware words (pins, clock, temperature; later I2C, SPI, mouse)
Registers `$A0-$BF` and a demo exist; no BASIC words are named. Real pins have never been tried.
- **Owner:** the words' names; whether there are LEDs and a button to wire (GPIO 16-24, 3.3 V only); which of I2C, SPI,
  mouse comes first. Serial is on hold.
- The kiosk starts the bridge without `--gpio`, so pins are pretend on the Pi until that changes.

## Open, not in the order
- Owner's tries: the two-window network test; `*store`/`*fetch` on the Pi; DMA and `@` typed tests
  (`STEP_M_END_REVIEW.md`, `STEP_J_PLAN.md` 5); Ctrl+Alt+F1 on the Pi.
- Not checked: the bridge's BrokenPipeError fix on the Pi.
- Step N choices Claude made that the owner has not confirmed (`NETWORK_PLAN.md` (R) marks and its reviews).
- Tang Nano 20K on order: tools and a monitor test can be prepared before it arrives, if asked.
- Housekeeping: old "not tried" and "not built" lines in `PI_HARDWARE.md`, `MACHINE_PLAN.md` section 6 and
  `ROM_PLAN_FEATURES.md` are out of date.
