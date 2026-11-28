# TS2068 Hardware Lab

A browser lab for playing "what if" with TS2068 hardware. For fun; it may lead to a successor machine.

Read `docs/STATUS.md` (where the work stands), then `docs/PROJECT_PLAN.md` (decisions D1-D14, phases).

## Rules
- Plain ES modules, no build step, no npm. `"use strict"`, functions over classes, named constants for
  ports and addresses.
- The core has no DOM and runs in Node unchanged. Every phase has tests that run with one `node` command.
- Hardware facts come from the Technical Manual (`~/Projects/LeapG/docs/TS2068_Technical_Manual.txt`).
  Mark each fact documented, emulator consensus, or unknown (`docs/ACCURACY.md`).
- Any new hardware is allowed. Each new device ships with a "how it could be built" note (real chips,
  FPGA, or emulation only), a ready-to-run demo and a speed test.
- Code from TSRun is marked and credited (`CREDITS.md`).
- Ask the owner before pushing anything to GitHub.
- UI: little typing, few words, no needless scrolling; the app does its own setup.
- `probes/` holds our own test programs for the real TS2068.
- `spike/` is throwaway code. Do not build the real core on top of it without rewriting.
