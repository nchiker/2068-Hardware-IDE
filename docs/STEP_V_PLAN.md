# Step V: Pi stability (2026-12-09)

Plan: the ranked work in `HANDOFF_NEXT.md` ("Opus review of the whole Pi setup"). Built here: items 1, 2, 3. Item 4 (the Worker)
was designed (`STEP_V_WORKER_DESIGN.md`) and reviewed by Opus; the review says **not yet** (below). Items 5-7 are not built.

## Built (not tried on a Pi 400; items 2 and 3 are root's system files, so they need a new card, not an update)
1. **Step down per visit, never saved.** `app/step-down.js`, `app/main.js` (`cap`, `watchingSpeed`, `stepDownIfSlow`).
2. **Kiosk restart.** `pi/system/end-session`, `ExecStopPost` in `pi/ts2068-kiosk.service`, the lock and back-off in `pi/labwc/autostart`.
3. **Memory.** `pi/system/zram-generator.conf`, `sysctl-ts2068.conf`, `limit-tmpfs`, `ts2068-limits.service`, `memwatch` in autostart,
   the browser's 1 MB disk cache. Installed by `tools/pi-kiosk-setup.sh`.
Unknown until a Pi runs them: the share of a frame the step-down limit (now a whole frame, after an Opus review found 75% too tight) should be at 4x (4x was 10.4 ms of machine work, drawing
extra), whether `/media/root-rw` is the overlay's mount, the 12% memory line, that the session's `Service` is `login` and `TTY` is `tty1`.

## The Worker: Opus review (2026-12-09), summary
Verdict: **do not build the full design now.** 4x already holds; 8x fails in a Worker too (runFrame alone is 18-20 ms against 16.6).
The Worker buys keys, F9 and drawing that stay alive when overloaded and no main-thread GC pauses in the machine. It costs about
1,500 changed lines and a second path. Build the cheaper bundle first, measure on the Pi, then decide. Must-fix before any build:
(1) the inline mode must go through the same async client API (in-page MessageChannel), not a synchronous `lab.machine`; (2) main.js
reads the machine in more places than the design lists (cartridge/tape insert errors, `tape.state`, `bus.base/speed`, `keyboard.quiet`,
eject, `ramInfo`, `sound.listen`, the test-picture loop); (3) the files panel, web host, Pi tab, `pagehide` and `storage.persist` are
main-thread callers of hosts; (4) a generation number on every message; (5) sound control and data must share one channel (transfer
`node.port` to the Worker, or an `attach` message and all control through the Worker); (6) `AudioContext` is not in a Worker (clock offset
as the minimum of receive time minus audio time); (7) pace from the main thread's rAF `tick` so motion does not judder (fallback timer in
the Worker); (8) `?turbo`, `?second`, `document.hidden` passed in. Build order: P0 the cheap bundle (this step's items 1-3, an adaptive
per-refresh budget, a bridge poll that backs off when no pins are used, the per-frame garbage), re-measure on the Pi; P1a
`machine-host.js` on the main thread behind an async channel; P1b lab and files panel on snapshots; P2 the sound queue model; P3 the
Worker behind `?worker` with a spike for transferring `node.port`; P4 measure on the Pi, then make it the default. The Worker is not a
prerequisite for a WASM core. A WASM core must own the Z80, bus, memory and the video painter together (the profile in the design).

## Opus review: what gives the best experience on the Pi 400 (2026-12-09)
Verdict: the Chromium kiosk with the JS core, the read-only root, signed updates and the bridge is the right host (only it keeps
F9 and live hardware changes identical to the browser). What is wrong is tuning and pacing. Findings (estimates marked est.; not tried on a Pi):
- Fixed after it: `labIsOpen` only saw the narrow drawer (`body.open`), not F9's `body.labopen`, so the step-down kept watching with F9
  open; and its limit of 75% of a frame was too tight (idle 4x is about 11.8 ms machine plus drawing): now a whole frame, or under 97% of real time.
- The machine's frame is 60.1145 Hz (NTSC, `core/clock.js`), not 50: a 60 Hz monitor is right, but one picture in about 8.7 s is never
  shown. Option: lock to the screen's refresh (runs 0.19% slow, sound 3 cents flat) or keep exact and accept the hitch: **owner decides**.
- Sound is probably 130-170 ms behind the key and about 100 ms behind the picture (est.): the device takes 2,048-sample bursts, so the
  queue's low mark is 5 frames. Try `--audio-buffer-size=512` (then 1024) on the Chromium line; fall back to PipeWire; measure gaps over 5 minutes.
- The Pi is about 3.2x slower than this PC on the same benchmark (not 7x). "8x cannot run in any host" is not shown: the full machine
  at the prompt is 4.1 ms here at 8x, so about 13 ms on a Pi if the ratio holds. The 8x screen hammer (19-20 ms) cannot fit. **Measure M3 first.**
- Cheap tuned bundle (route A): bridge polling only while pins are in use, 60 Hz forced (`video=HDMI-A-1:1920x1080@60`), `performance`
  governor, Chromium flags (`--disable-component-update --disable-background-networking --disable-renderer-backgrounding
  --disable-background-timer-throttling`), boot trims (bridge wait, pre-made profile), an optional sharp integer-4x picture.
- A faster JS core with no build step (flat 256-case Z80 dispatch, bus fast path, whole-cell painting; est. 25-40%, unproven; prototype in
  Node first) is the only cheap path towards 8x. The Worker only if M3 says a pure 8x frame is 14 ms or less, or the keys stall at 4x with F9 open.
- Not worth it: another browser (WPE/Firefox), WASM (needs a compiler, two cores), a native core (every device would need a twin; the
  FPGA is already the native form). A Node core with a thin presenter and Chromium only for F9 is a fallback if sound cannot get under about 80 ms.
- Ranked: (1) route A bundle, (2) audio buffer and screen-locked pacing, (3) faster JS core, (4) the Worker, (5) Node presenter, (6) the rest: no.
- Measurements on the dev card (script and commands in the review's report; M1 frames per refresh and events, M2 the audio device and
  `get_throttled`, M3 a full-machine Worker or Node loop at 4x/8x, M4 boot time, M5 the audio flag, M7 key-to-sound with a phone at 240 fps)
  need the Pi: not yet run.
- Owner decides: whether 8x on the Pi is a goal; lock to the screen or exact 60.1145 Hz; sharp 4x with a border or the soft 4.5x;
  PipeWire on the card if the flag fails; Node on the card; no overclock by default.

## Pi 400 measurements, 2026-12-09 (dev card df5b114, 1920x1080 true 60 Hz, 39 C, throttled 0x0; log in `RUNBOOK_PI_MEASURE.md`)
- **Faster JS core** (`fast(op)`, 230 unprefixed opcodes; +35% CPU-only on the PC): on the Pi 4x spare 1.41x -> 1.47x, 8x 83% -> 90% of real time
  (about 17 ms a frame against 16.6). Only 4-8% on the Pi: the Pi's frame is mostly not the Z80 loop. 8x needs about 20% more.
- **Kiosk restart:** no leaked loops over two restarts. **zram:** was never active on the card (Pi OS's rpi-swap drop-in set the limit to 0); fixed as a `30-` drop-in, works live, a new card shows the boot.
- **Sound (M2, M5):** HDMI card 0 only, bare ALSA, 48 kHz; Chromium closes the device while the machine is silent. `--audio-buffer-size=512`: device buffer 85 -> 40 ms, no gaps at 1x/2x/4x. Built in.
- **Boot (M4):** 12.5 s; the kiosk starts at 9.5 s (network.target waits for NetworkManager 2.7 s; `console-setup` 4.6 s is not needed).
- **New finding: the page redraws at 55 Hz at 1x, 58 at 2x, 49 at 4x, 18 at 8x** on a true 60 Hz screen, although the machine itself runs at 100% with
  3.3x spare at 1x. So the Pi misses screen refreshes even when the code is nearly idle: compositing a 1080p canvas in Chromium/labwc is a cost
  of its own (judder). Not yet investigated: try a smaller output mode (1280x720), a canvas the size of the screen, GPU raster flags.
- **Decision (R7):** the Worker is not justified: the keys do not stall at 4x with F9 open (100%, 1.43-1.51x). 6x is not needed yet: 4x is solid and 8x is
  within about 20%. Next, if the owner wants 8x or smoother motion: (a) the redraw rate (affects every speed), (b) a second core pass (bus, video).

