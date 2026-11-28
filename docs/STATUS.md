# Status

## Phase 1 (Z80 core, `core/z80.js`): **exit criteria met** (2026-11-28)
| Check | Result |
|---|---|
| `node tests/z80-vectors.mjs` | 1,604 files, 1,604,000 vectors, 0 failed: registers with MEMPTR and Q, memory, ports, every T-state |
| `node tests/z80-own.mjs` | 23 / 23: what the vectors miss (block instructions' last step, IRQ, NMI, HALT, EI, prefix chains) |
| `node tests/zex.mjs zexall` | 67 OK, 0 errors (about 7 minutes) |
| `node tests/z80-vs-tsrun.mjs` | 10,000,000 stock-ROM instructions with 1,555 interrupts and a typed calculation (`12.333333`): same registers, T-states and bytes written. Expected differences: F bits 3/5 only (TSRun has no MEMPTR or Q); write order inside an instruction ignored |

Vectors: `node tools/fetch-vectors.mjs` (about 1.4 GB, pinned commit, git-ignored). Interrupt behaviour is checked
by our own tests only (from Z80 documentation as understood; not measured). IM 0 supports only an RST on the bus.
The core takes no clock: the bus keeps time (see the header of `core/z80.js`).

**Speed (risk R1), watch this.** `node spike/run-a2.mjs`: real core on the *spike* bus and video, Node, run back to
back with the old TSRun-CPU test while an unrelated Java process was busy (load average about 3 to 6; an earlier
run under more load was noisier and mostly lower). Times real speed, with video / without:

| Case | TSRun CPU on spike bus | `core/z80.js` on spike bus |
|---|---|---|
| Stock ROM idle | 34 / 61 | 21 / 29 |
| Screen hammer | 31 / 108 | 19 / 37 |
| Screen hammer + contention | 28 / 67 | 16 / 24 |
| Screen hammer at 14.112 MHz | 11 / 25 | **6.3** / 9.4 |

Stock speed has ample room. The 4x-clock worst case is **below the 10x Node target** of spike A. Nothing is
optimised yet, and the measurement includes throwaway code (a clock adapter around the spike bus, and video that
repaints on every screen write). Phase 2 writes the real bus and video: measure again there, in Node and the
browser, before deciding anything about D1 or D10. Browser speed with this core is not measured.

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

## Second TS2068 (2026-11-28)
Both probes run on it: delay timings match machine 1. Open: on it, EXROM bytes read through chunk 2 differ from
chunk 6 (extra 1 bits); same in two runs, cause unknown. See `ACCURACY.md`. Not blocking phase 1.

## Timing probe on the real TS2068: **done** (2026-11-28)
One run; results and conclusions in `ACCURACY.md` ("Measured on a real TS2068"), data in `measurements/`.
Open: first delayed T-state; interrupt during
`DI`; `$FF` read-back. To remake the audio: clone ts2068-p4 outside this repo, then
`node tools/tap2wav.mjs <clone>/test/basic/q10probe.tap out/q10probe.wav`.

The original photo (`docs/PXL_*`) has GPS data: it is git-ignored; keep it out of the repo.

## Paging probe (`probes/paging.asm`): **run on the real TS2068, passed** (2026-11-28)
EXROM and empty DOCK: `SWITCHED`, `TIMES LIKE 4000 (SLOW)`. Details in `ACCURACY.md`. Contention by address is
now the settled default. Phase 2 note: an empty DOCK read `B6` here, not `$FF`.
`node probes/build.mjs && node probes/test-paging.mjs` re-checks the probe in the spike machine (four situations).

**Spike harness bug found and fixed here:** with delays on, `spike/machine.js` let TSRun's frame budget ignore the
delay time, so interrupts came late. Spike A's "contention" row was taken with that bug. On the rerun all
other results held, but A's slowest Node row (14.112 MHz with video, a path the fix does not touch) read **9.8x**
against 10.5x before: it sits **at** the 10x target, not clearly above it. Re-measure with the real core.

## Next
Phase 2: the stock machine, headless (real bus, memory, SCLD video, keyboard), with the **measured** contention
model including port delays. Check it against the real machines' probe counts in `measurements/`, and against
TSRun with contention off. An empty DOCK read `B6` / `F7` on real machines, not `$FF`. Re-measure speed.
Waiting on the owner: whether to send `REPORT_FOR_DAVID.md`. Nothing has been pushed to GitHub.
