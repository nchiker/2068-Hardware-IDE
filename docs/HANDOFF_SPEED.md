# Handoff: the next item, `*speed` (written 2026-12-05)

**Owner's order (2026-12-04, memory "next after F"):** step G (`*` statements cheaper, **done, pushed 81153e5**), then
**`*speed`**, then **a second AY**. This file is where a new session starts `*speed`. Read CLAUDE.md, the top of
`docs/STATUS.md`, then this.

## Where things stand
- Branch `basic-video`. All night-runbook items pushed (`docs/RUNBOOK_NIGHT.md` log). After it, owner-approved small items:
  the report-after-`*sprite` wording (1dcb8ee) and **"camera and sprites wait for `*FLIP`"** (`$64` bit 2; see STATUS top
  for its commit). Nothing else open.
- Open owner question from step F, not urgent: the "left out" list (tile maps, copper, line interrupts, layers). My
  suggestion given to the owner: keep all out for now; a small copper (palette, camera, shown picture at chosen lines) is
  worth a study after the second AY.

## What `*speed` is (already agreed, V)
- `MACHINE_PLAN.md` 2.10 and 4.11: `*speed n` sets register `$08`, at or below the panel's ceiling. Stock timing loops
  run at 1x by **the slow door**. A program's own timing loops run fast: a stated limit. Interrupts and frames stay
  stock. Test: the comparison suite at 2x, 4x, 8x.
- `HARDWARE_CONTROL.md` "CPU speed" (lines 75-90), the register rules:
  - `$09` reads the ceiling, the speed chosen in the app. `$08` is written to go slower and back up to the ceiling.
    A higher value counts as the ceiling. 0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x. At reset, `$08` = ceiling.
  - `$08` reads the speed in effect: 0 while a tape plays; a value written then takes effect after.
  - Beeper pitch and tape SAVE change with speed (drop to 1x for them); the AY's pitch does not.
  - **Above 1x the interrupt request ends when the CPU accepts it** (at 8x a 32-T hold is 256 CPU T, a short handler
    would run twice). At 1x unchanged.
- `MACHINE_PLAN.md` doors table (~line 103): "slow: stock timing loops (`BEEP`, tape, printer), with which ROM is in
  that chunk: CPU at 1x while fetching there".
- `MACHINE_PLAN_REVIEW.md` item 15 (I): tape loops are in **EXROM**, whose addresses overlap HOME's, so each slow range
  needs a "which ROM is in chunk 0" qualifier; programs' own loops (turbo loaders, music, games) are not covered: say so.

## What exists in code (V, read 2026-12-05)
- `core/clock.js`: `CPU_SPEEDS = [1, 2, 4, 8]`, `ticksPerT(speed)`; `core/bus.js:35` `setSpeed`; `core/machine.js:72`
  `setSpeed` (calls `tape.followClock()`).
- `core/tape-deck.js:57` `followClock`: **a playing tape already forces 1x** (`clockDiv = TICKS_PER_VT`). This is the
  simulator's stand-in for part of the slow door; it is keyed on the deck, not on the fetch address.
- The lab's speed choice (app/lab.js, app/config.js) sets the machine speed. That is the ceiling to be.
- `core/hwregs.js:4`: "Settable CPU speed (`$08` `$09`) is not built either, so those read 0." **Not built: `$08`,
  `$09`, the slow door, `*speed`, the interrupt rule above 1x** (`machine.js:65` keeps `irqHold` at every speed; check).

## Unknowns to settle in the plan (whole plan first, then the owner's yes)
1. **The slow door's ranges, exactly:** stock BEEP (HOME; address not looked up), tape SAVE/LOAD loops in EXROM, printer
   (ZX printer port loops), and anything else timed by T-states (`PAUSE` is frame-timed: not slow). Find them in
   `out/rom-disasm`; list each range with the ROM it belongs to. Does the video ROM or a command bank copy any of them?
2. **What does the slow door key on?** Fetch address in slot 0 plus which ROM is shown (the doors' tag bit per ROM byte,
   `MACHINE_PLAN.md` ~line 116, is the FPGA's way). Replace the tape deck's own 1x rule with it, or keep both?
3. **Lining the CPU's T-states up with video T-states again** after a speed change (`FPGA_ARCHITECTURE.md:471`,
   risk 9, unknown). The simulator: does `clockDiv` change mid-instruction? Contention above 1x (lab's "assumed")?
4. **`*speed` with no number** (show the speed?), `*speed` above the ceiling (silently the ceiling, as the register
   says, or an error?), and in mode 0: does `*speed` need the command banks only (yes, it is a `*` word; mode 0 stays
   stock at power-on because `$08` = ceiling and the app's default ceiling is 1x).
5. **Comparison suite at 2x, 4x, 8x:** which `rom-compare` cases are timing-dependent and must be allowed to differ
   (BEEP length in T-states should not differ, by the slow door; FRAMES counts should not). Write the expected list
   before building.
6. Pi 400: the top speeds may need a faster computer (CLAUDE.md); measure with `tests/bench.mjs` (it already has 2x-8x
   cases). Not tried on a Pi 400.
7. FPGA note: clock enables and the slow door, about 100 logic cells (`FPGA_ARCHITECTURE.md:508`, I).

## How to build it (CLAUDE.md "How we build")
- Main session writes `docs/STEP_H_PLAN.md` (or the next free letter) with the parts, the owner's questions first, the
  tests and the "owner types" test; ask the owner the open questions; then one Sonnet builder runs the parts straight
  through, committing each; two reviews by the main session (mid, end); full suite by a Haiku agent with
  `node tests/run.mjs --all --jobs N`; push when it passes on the exact commit (owner: "when tests pass, commit and push").
- Mode 0 must stay stock: `programs` 26 SAME, `rom-compare` and `rom-compare-video` the same, at 1x.
- A ready-to-run demo and a speed test (CLAUDE.md, each new device). Demos must show and explain themselves.
- Housekeeping: commit by path while a builder works (`git commit -m ... -- <paths>`); never `pkill -f` with a pattern;
  suite runs in a worktree go in `.claude/worktrees/` with `out/rom-disasm` and `out/programs` copied in.

## After `*speed`: the second AY (pointer only)
`MACHINE_PLAN.md` 4.10: a second AY at `$80-$9F`, each AY register its own hardware register (no shared select an
interrupt player could disturb); stock AY and its joystick port unchanged; `*sound chip,register,value`; `NEW`
silences both. FPGA: AY cores exist. `core/sound.js` holds the stock AY.

## After the second AY: function words (owner, 2026-12-05)
Agreed order: `*speed` (done, e0a0340), the second AY, then **function words**: `*` words can only be statements, so
a result reaches BASIC through memory or a register. Plans: the function door at `$2BD0` (`MACHINE_PLAN.md:104`, "FN
words (later)"; `COMMANDS.md:197` "function doors" not built); `STAR_OPTIONS.md` found `FN x(...)` with no `DEF FN`
works with stock bytes unchanged (recommended first), `@name()` for named functions later. First uses: touch and hit
results, the speed in effect and the ceiling, the number of added banks; a frame timer is optional.
**When they are built, replace the demo parts that needed them (owner):**
- `demos/motion.bas` 1060, 9210: `*TOUCH 60000: IF PEEK 60000 ...` and `PEEK 60000>1` -> a touch function.
- `demos/speed.bas` 110: `OUT 39,9: LET t=IN 47` -> a speed (ceiling) function.
Keep as they are: `demos/memory.bas`'s `OUT`/`IN`/`PEEK`/`POKE` (that demo shows the raw hardware) and the Flip book's
`USR 32768` (the classic way, compared with `*GET`). The frame-counter `PEEK`s may stay (stock idiom) or use a timer
function if one is built.
