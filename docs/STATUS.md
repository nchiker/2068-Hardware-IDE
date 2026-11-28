# Status

## 2026-11-28: repo set up, spikes A-D done. All four pass; no change to the plan's architecture.

| Spike | Result |
|---|---|
| A: speed of a swappable bus | **Pass.** Slowest case with video: 10.5x real time in Node, 10.3x in headless Chrome (needed 10x and 5x). Stock-speed cases: 23x-36x |
| B: verifying a new Z80 | **Pass.** 23 opcodes match 23,000 public vectors on registers, flags, MEMPTR, memory, ports and every T-state, plus 4 own `LDIR` last-step tests |
| C: replacing the video chip | **Pass.** Toy256 fitted with no change to the bus or machine: stock ROM boots with RAM identical to the stock machine; demo shows 256 colours |
| D: timing truth table | **Done.** `ACCURACY.md`. Contention pattern and interrupt-during-DI remain unknown |

Limits of these results:
- A and C use TSRun's CPU (times whole instructions; access times are estimated). The cost of a real per-cycle
  CPU is **not measured**; A's slowest case has little spare above the Node target. Re-measure in phase 1.
- A's Chrome run used Playwright's headless shell, not the installed Chrome, and no display or sound.
- A's contention was a stand-in pattern, there only to price the check. Spike video draws modes 0 and 1 only.

Design changes for the real core are listed in `DEVICE_INTERFACE.md` (RGBA frame, shared `$FF` signal, raster
helper).

## Run
```
node spike/run-a.mjs          # speed, Node (writes out/boot.png)
node spike/run-a-chrome.mjs   # speed, headless Chrome
node tools/fetch-vectors.mjs && node spike/run-b.mjs
node spike/run-c.mjs          # writes out/toy-256.png (rebuild demo: sjasmplus --raw=demo256.bin demo256.asm)
node tools/make-tape.mjs && node spike/run-tape.mjs
```
Spikes need the sibling checkout `../Leap-IDE/tsrun` (CPU and stock ROMs).

## Tape test on the real TS2068: **passed** (2026-11-28)
`tapes/labtest.wav` loaded on the owner's TS2068 from the Pop!_OS laptop's headphone port into EAR, at **100%**
output volume (the first play of a volume sweep, with the signal at nearly full scale). An earlier try with a
weaker file showed border stripes but no program name; its volume was not recorded. The laptop did not switch to
headphones by itself: the sound card profile had to be set to the Headphones one (`pactl set-card-profile`).

## Timing probe on the real TS2068: **done** (2026-11-28)
One run; results and conclusions in `ACCURACY.md` ("Measured on a real TS2068"), data in `measurements/`.
Open: a follow-up probe that proves the EXROM was paged in while timed; first delayed T-state; interrupt during
`DI`; `$FF` read-back. To remake the audio: clone ts2068-p4 outside this repo, then
`node tools/tap2wav.mjs <clone>/test/basic/q10probe.tap out/q10probe.wav`.

The original photo (`docs/PXL_*`) has GPS data: it is git-ignored; keep it out of the repo.

## Paging probe (`probes/paging.asm`, ours, MIT): ready, **not yet run on the real machine**
Settles the caveat on the DOCK/EXROM result. In the same paged state it is timed in, it shows the bytes read at
`$4000` (before and after), ports `$F4`/`$FF` read back, whether a write reached HOME RAM (HOME is the control:
YES), and counts for three loops with a verdict. Play `tapes/paging.wav` (39 s) after `LOAD ""`; it runs by
itself and ends with `9 STOP statement`.
`node probes/build.mjs && node probes/test-paging.mjs` checks it in the spike machine in four situations (no
delays, delay by address, delay HOME only, paging broken). The spike's delay pattern and access times are
approximate: this tests the verdict logic, **not** the counts the real machine should show.
Expected if the first measurement is right: `SWITCHED`, `TIMES LIKE 4000 (SLOW)`.
An empty DOCK's bytes on real hardware are unknown; if they are unstable it will say `CHG` and
`SWITCH NOT SHOWN`, and the write column and `$F4` read-back then need reading by eye.

**Spike harness bug found and fixed here:** with delays on, `spike/machine.js` let TSRun's frame budget ignore the
delay time, so interrupts came late. Spike A's "contention" row was taken with that bug. On the rerun all
other results held, but A's slowest Node row (14.112 MHz with video, a path the fix does not touch) read **9.8x**
against 10.5x before: it sits **at** the 10x target, not clearly above it. Re-measure with the real core.

## Next
Phase 1: the real Z80 core (`core/z80.js`), starting from the spike's per-cycle bus calls, against the full
vector set. Nothing has been pushed to GitHub.
