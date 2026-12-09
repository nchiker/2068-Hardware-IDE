# Step V: Pi stability (2026-12-09)

Plan: the ranked work in `HANDOFF_NEXT.md` ("Opus review of the whole Pi setup"). Built here: items 1, 2, 3. Item 4 (the Worker)
was designed (`STEP_V_WORKER_DESIGN.md`) and reviewed by Opus; the review says **not yet** (below). Items 5-7 are not built.

## Built (not tried on a Pi 400; items 2 and 3 are root's system files, so they need a new card, not an update)
1. **Step down per visit, never saved.** `app/step-down.js`, `app/main.js` (`cap`, `watchingSpeed`, `stepDownIfSlow`).
2. **Kiosk restart.** `pi/system/end-session`, `ExecStopPost` in `pi/ts2068-kiosk.service`, the lock and back-off in `pi/labwc/autostart`.
3. **Memory.** `pi/system/zram-generator.conf`, `sysctl-ts2068.conf`, `limit-tmpfs`, `ts2068-limits.service`, `memwatch` in autostart,
   the browser's 1 MB disk cache. Installed by `tools/pi-kiosk-setup.sh`.
Unknown until a Pi runs them: the share of a frame the step-down limit (75%) should be at 4x (4x was 10.4 ms of machine work, drawing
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
