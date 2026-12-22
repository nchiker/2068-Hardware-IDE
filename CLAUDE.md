# TS2068 Hardware Lab

A browser lab for playing "what if" with TS2068 hardware. For fun. The point of the simulator is to design something
that could be built in an FPGA; adding the changes to a real 2068 is not a goal.

Read `docs/STATUS.md` (where the work stands), then `docs/PROJECT_PLAN.md` (decisions D1-D14, phases).

## How we build (owner, 2026-12-04)
- One Sonnet builder runs a step's parts straight through, committing and pushing each part when its tests pass (owner,
  2026-12-08); it stops
  only for an owner decision, a test failing twice, or `programs`/`rom-compare` no longer matching stock.
- Two Opus reviews per step (mid-step and end); the builder fixes the findings. Docs: one STATUS line per part, the rest at
  the step's end. **Only the impacted tests, run once** (owner, 2026-12-08): `node tests/run.mjs --all --jobs N` picks them
  and skips what is unchanged; no one reruns what has passed (builder, reviewer or Claude). No `--everything` at a step's
  end; only after a Node, Chrome or sjasmplus upgrade, or when asked. Kept: the owner's typed test with real keys and
  screens looked at (`docs/TEST_SPLIT_PLAN.md`). When it passes, commit and push without asking (owner, 2026-12-06).

## Settled for the FPGA (owner, 2026-12-22): do not reopen
These are closed. Only a **failed, measured release build** reopens one, and then the way to fix it comes first. Full text: `fpga/DECISIONS.md` F-181 to F-185.
- **The planned machine fits the Tang Nano 20K, and 4x and 8x are goals in every picture mode.** Not limits to argue about.
- **1x is exactly the stock machine. Above 1x: same results, and the CPU may wait for memory.** The lab's timing is not the target there.
- **8x has the 128-byte buffer** (`fpga/MEMORY_WAIT_DESIGN.md`), before sprites.
- **Storage uses the board's own SD slot, run by the Z80.** No storage chip. **One helper board** in all: a Pico W class board for USB keyboard and Wi-Fi.
- **Before saying "can't", "won't fit" or "needs another chip":** show how NextNano does it (`~/fpga-src/NextNano`) and what was measured here that rules it out.
- **Estimates are for planning.** Do not bring one to the owner as a doubt or a question. Only release builds judge size and timing.
- **A timing miss is normal work:** find the path, fix it, build again. Never answer it by lowering the speed.
- **Tell LeapNext:** every change to the SCLD 2 or the machine, and anything LeapNext must do differently, goes into `docs/LEAPNEXT_CHANGES.md` in the same commit and in a message to the LeapNext session. Never edit LeapNext from here.

## Rules
- Plain ES modules, no build step, no npm. `"use strict"`, functions over classes, named constants for
  ports and addresses.
- The core has no DOM and runs in Node unchanged. Every phase has tests that run with one `node` command.
- Hardware facts come from the Technical Manual (`~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`).
  Mark each fact documented, emulator consensus, or unknown (`docs/ACCURACY.md`).
- **FPGA feasibility is required.** Any new hardware is allowed only if it could be built in an FPGA machine
  (outside parts such as RAM chips or connectors are fine). No device that works only in software. If feasibility is
  unclear, ask the owner before building it.
- **One machine, three forms:** browser simulator, Pi 400 (a physical machine to try, easy to obtain, before an
  FPGA), and FPGA. 2068 programs see the machine's features, never Pi-only ones; each feature says what stands
  behind it in each form (`docs/PI_HARDWARE.md`).
- **Every feature must work on a Pi 400.** The top speeds are optional there: they may need an FPGA or a faster
  computer. The browser lab has run on a Pi 400 (card release 1, 2026-12-10: `docs/STATUS.md`); for any feature, say "not tried on a Pi 400" until it has.
- Each new device ships with a "how it could be built in an FPGA" note (what is in the FPGA, what outside parts,
  memory and timing needs, what is still unknown; say what has not been designed or measured), a ready-to-run demo
  and a speed test.
- Code from TSRun is marked and credited (`CREDITS.md`).
- Push to GitHub without asking once the work has passed: reviews fixed and the affected tests passing (owner, 2026-12-07).
- UI: little typing, few words, no needless scrolling; the app does its own setup.
- `probes/` holds our own test programs for the real TS2068.
- `spike/` is throwaway code. Do not build the real core on top of it without rewriting.
