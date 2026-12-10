# Runbook: Pi fixes, faster core, Pi measurements (started 2026-12-09)

Follow top to bottom. Tick a line when done and add one result line under it. **Who** says who does it: `me` = Claude (code,
judgement); `light` = a Haiku/light-worker agent (routine: test runs, ssh reads, reporting). No Opus or fork without asking.
Owner is away: nothing here needs them except R8 (moving the card). Do not scan the network. Do not print Wi-Fi values.

The Pi: dev card `df5b114de357`, address 192.168.8.131 (`ssh -i ~/.ssh/ts2068_pi_ed25519 ts2068@192.168.8.131`), debug flag
`/run/ts2068-debug` set (Chromium DevTools on 127.0.0.1:9222 on the Pi; reach it through an ssh tunnel). The root is a RAM overlay:
anything written there is gone at reboot, so a live change is a trial only; the fix goes in the repo and the next image.

## A. Pi fixes
- [x] **R1 (me) zram swap.** Cause: Pi OS's `rpi-swap` ships `/usr/lib/systemd/zram-generator.conf.d/20-rpi-swap-zram0-ctrl.conf`
  (`host-memory-limit=0`, `fs-type=none`), which wins over our main `/etc/systemd/zram-generator.conf`, so the generator says
  "too much memory, limit is 0MB, ignoring" and no swap exists. Fix: install ours as a *drop-in sorted after it*
  (`/etc/systemd/zram-generator.conf.d/30-ts2068.conf` with `host-memory-limit = none`, `fs-type = swap`, `zram-size = ram / 2`,
  zstd), and `/etc/rpi/swap.conf.d/50-ts2068.conf` (`Mechanism=zram`, no swap file on a read-only root). Trial it live on the Pi
  (daemon-reload, start, `/proc/swaps`), then change `pi/system/`, `tools/pi-kiosk-setup.sh`, `tests/pi-system.mjs`. Boot-time
  ordering can only be proved on a new card (R8).
- [x] **R2 (light) kiosk-restart leak check on the Pi.** Count autostart, bridge and browser processes and sessions before and
  after `sudo systemctl restart ts2068-kiosk` (twice); expect the same counts, one lock holder, no "Address already in use" in
  `~/lab-server.log`/`~/autostart.log`. Report numbers only; me to judge.

## B. Faster core (uncommitted in `core/z80.js`, `core/scld2.js`)
- [x] **R3 (light) run the impacted tests once:** `node tests/run.mjs --all --jobs 4` from the repo; also `node tests/z80-vectors.mjs`
  and `node tests/z80-own.mjs` have passed already (1,604,000 vectors, 23 checks) and are not rerun. Report the failing test names
  and the last 40 lines of each failure; a test failing once is rerun alone, once. `programs` or `rom-compare` not matching stock
  is a stop.
- [x] **R4 (me) judge R3; commit and push** the core change with its speed numbers (cpubench 30 -> 40.7 Msteps/s) in the message and a
  STATUS line. Keep or drop the `scld2.js` painter edit by whether R3 and the numbers justify it (about 3%).

## C. Pi measurements (after R1 to R4; Pi quiet, `vcgencmd get_throttled` = 0x0 first)
- [x] **R5 (me, scripts in the scratchpad; light may run them) M1 and M3:** over the DevTools tunnel, frames per second and cost per
  frame at 1x, 2x, 4x, 8x with F9 closed and then open; requestAnimationFrame rate; `?nostep` so the step-down does not interfere;
  `lab.stepCap`. This is the faster-core result on the Pi: does 8x hold now, how much to spare at 4x.
- [x] **R6 (light) M2, M4, M5:** audio device and `get_throttled`; boot time (`systemd-analyze`); then try
  `--audio-buffer-size=512` (live, by restarting the browser with the flag by hand) and count sound gaps over 5 minutes.
  M7 (key-to-sound with a phone camera) needs the owner: leave it.
- [ ] **R7 (me) decide and write up:** `docs/STEP_V_PLAN.md` results, STATUS line, HANDOFF. 6x only if 8x still fails on the
  Pi after the faster core; Worker only if M3 says a pure 8x frame is 14 ms or less or the keys stall at 4x with F9 open.

## D. Next card
- [x] **R8 (me, then owner moves the card).** Build (`sudo -n /usr/local/sbin/ts2068-build-image`), write the spare card, owner moves it
  to the Pi. Check on the new card: it joins Wi-Fi by itself (the file's password was fixed 2026-12-09), `/proc/swaps` shows zram
  at boot, kiosk restart leaves no extra loops. Ask the owner for nothing but the card move.

## Log
(one line per result as items finish)
- R1: tried live on the Pi: `/proc/swaps` shows zram0 1.9 GB zstd priority 100. Repo: 30- drop-in, rpi-swap.conf, setup, `pi-system` 52 checks pass. `pi-image` has a new check that fails against the old card image until R8 builds the new one.
- R2: counts identical at baseline and after two restarts (autostart 3, bridge 1, kiosk main 1, sessions 3); no "Address already in use"; zram0 in /proc/swaps. No leaked loops.
- R5 (Pi 400, 1920x1080, `get_throttled` 0x0, 39 C, DevTools allowed live because the card's policy blocks them; `?nostep`; lab closed unless said). Old core -> faster core:
  1x 99.9% 2.94x spare -> 100% 3.00x; 2x 2.09x -> 2.26x; 4x 99.8% 1.41x -> 99.9% 1.47x; 8x 83% 0.90x (1.7 s sound gaps / 10 s) -> 90% 0.98x (1.0 s gaps).
  4x with F9 open 100%, 1.43x -> 1.51x. The page's rAF rate is only 53.7 Hz at 1x, 57.6 at 2x, 47 at 4x, 18 at 8x (frames per refresh 1.1 to 3).
  So the faster core gives 4-8% on the Pi; 8x is still short (about 17 ms a frame against 16.6) and needs about 20% more.
  Dev-card fix still to make: the card's Chromium policy has DeveloperToolsAvailability 2, which stops measuring (tools/pi-demos.mjs too); the dev build should set 1.
- R3: wide run 106 pass, 17 skipped, 1 fail (`pi-image`, my zram check used `same` before it was defined; moved; it now fails only against the old card image until R8). `programs`, `rom-compare`, `rom-compare-video` match stock.
- R4: faster core committed.
- R6 (Pi 400): audio works: while the 2068 makes sound Chromium holds HDMI card 0 (RUNNING, 48 kHz, device buffer 4096 frames = 85 ms); it closes the device when the machine is silent. Card 1 not used. No PipeWire/Pulse on the card (bare ALSA).
  `--audio-buffer-size=512` (live) made the device buffer 1920 frames = 40 ms (about 45 ms less delay); no sound gaps at 1x, 2x, 4x over 20 s each. Put in `pi/labwc/autostart`. Not judged by ear; M7 (key to sound, phone camera) is the owner's.
  Boot: kernel 2.8 s + user 9.6 s = 12.5 s; the kiosk starts at 9.5 s after network.target (NetworkManager 2.7 s). `console-setup` takes 4.6 s and is not needed by a kiosk: a boot trim to consider. Display: true 1080p60 (148.5 MHz), CPU 1.8 GHz ondemand at max, 39 C, throttled 0x0.
  rAF rate is 55 Hz at 1x on a true 60 Hz screen: the page misses refreshes even at 1x (spare 3.3x), not a monitor problem; to look into with the route A bundle.
  Dev build now sets DeveloperToolsAvailability 1 for `dev` only.
- Redraw rate, first look (Pi, live): paused machine = 60.0 rAF/s exactly, so the screen/compositor is fine; running = 54-58 (1x), 45-58 (4x, varies run to run). Silencing the 20 ms bridge poll (the page's `fetch` of `pi/sync`) changed nothing (1x 54.5 -> 55.1, 4x 57.7 -> 56.7). So it is not the poll; the page's own per-frame work (machine, drawing, sound, garbage: STEP_V_PLAN item 6) is the suspect. Next: a CDP trace or `Performance.getMetrics` per frame, and removing the per-frame `Uint32Array`/`loudAt` allocations.
- R8: image `e8c7d72685b0` built from the committed files (HEAD e8c7d72); `node tests/pi-image.mjs` on it: 48 checks, 0 failed (zram drop-ins, DevTools policy 1 for dev). Writing to the spare card. After the owner moves it to the Pi: check Wi-Fi joins by itself, `/proc/swaps` at boot, kiosk restart counts, `--audio-buffer-size` in the browser's command line.
- R8 on the Pi 400 (new card e8c7d72685b0, 2026-12-09): joined the Wi-Fi by itself (no wrong-key lines), `ts2068-dev.local` resolves, zram0 1.9 GB active from boot (no `too much memory` message), `--audio-buffer-size=512` in the browser, DevTools policy 1, throttled 0x0, 605 MB used. Kiosk restarts twice: autostart 3, bridge 1, browser 11, sessions 3 each time, no `Address already in use`. All runbook items done.
- 8x push (owner: "8x is a desire"): Pi profile at 8x showed fetch/read/retag/isDelayed/waitTicks/wait/pass as separate calls (~40%). Writing them into `bus.js` fetch/read/write: 8x 90% -> 99.9%, spare 0.98 -> 1.20 (4x 1.47 -> 1.83). Hand-inlined push/pop and `s[x]` removal: no gain, reverted. Steady-state deopts after warm-up: 1 in 30 s (the 23 seen earlier were warm-up after speed changes). The Pi is about 8x slower than the PC for this code at every speed (1x runFrame 3.5 ms vs 0.38 ms), of which about 3 ms a frame is fixed (sound chips about 0.7 ms, video 0.6 ms). Demos at 8x: see STATUS. Flip book 94.8% and Block copy 90.8% are short although the page reports spare 1.26x and 1.75x: look at what they do (DMA/memory copy, drawing).
- Flip book and Block copy at 8x (Pi, after c3e3e8c): both are the ROM's idle key-wait loop of the `* commands` ROM (PC histogram: INC HL, CALL, EX AF,AF', FD CB BIT (IY+d), EXX, JR Z, PUSH/POP, LD HL,(nn), RET cc, JP (HL), about 38,000 instructions a frame at 8x, 2.4 ms on the PC) once the demo's own work is done. Pi: a machine frame costs about 14-15 ms there (Flip book `runFrame` 15.3 ms; Block copy 8.2 ms only in a halted moment; over 10 s the page's script time was 77% of wall time for 539 frames = about 14 ms each). The sound-paced loop (`pump`) then falls behind: 91-97% real time, sound gaps 0.4-0.9 s per 10 s. So it is the same pure per-instruction cost, not DMA or drawing. Per instruction: about 55 ns on the PC (25 ns for the CPU alone with a trivial bus), about 0.4 us on the Pi. Raising V8's inlining budgets by `--js-flags` (cumulative 3000, size 1500): no clear gain (noise +-8%), reverted. NOTE: `measure-pi.mjs` adds another rAF counter each run, so its rAF figures double after repeated runs on one page (the scratch script, not the app).
  Options left for 8x on the idle-loop worst case: (a) a fast path for `FD CB d op` (BIT/SET/RES on (IY+d)) and the remaining generic instructions; (b) rebasing the tick counter so it stays a small integer (about 4% on the PC, more on the Pi after a minute); (c) the AY chip's per-tick work (6% on the Pi); (d) a different execution technique (registers as locals in one big loop, or WebAssembly): large, risky.
- Items 1 and 2 of the options (owner: "do 1 and 2 now"): (1) done: `indexed_ix`/`indexed_iy`, IY loop 1.85 -> 1.56 ms/frame at 8x on the PC; indexed BIT (FD CB) left on its existing path (already lean; removing `s[x]` there measured nothing). (2) not done: measured on the Pi, a frame at 8x costs 14.2 ms with a small tick counter and 13.5 ms with it past 2^31 (the PC's 4% does not show on the Pi); a rebase would touch raster, sound, AY, tape, SCLD2 busy engine, DMA and the parts for no gain.
- 2026-12-09, Flip book / Block copy at 8x after the indexed fast path (Pi 400): machine 98.7% / 90.5%. Per-frame times (10 s): mean 9.5-10.6 ms, p99 20-26 ms, max 27-32 ms, so the machine is busy about 55-60% yet the demos still fall behind. Tried and dropped (no clear gain): (a) the final canvas draw (present(): smoothing 'high' costs 10.7 ms a refresh on the Pi, 'low' 5.3 ms; skipping the draw altogether changed the frame times and the shortfall by nothing measurable); (b) a sound-queue margin that follows the longest gap between refreshes (Block copy sound gap 857 -> 521 ms, Flip book 181 -> 448 ms: noise). The page's refresh gaps (p90 20-60 ms, max 65-85 ms) are the open cause, not the machine's own cost.
