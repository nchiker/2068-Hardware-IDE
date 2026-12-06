# Runbook: second AY, function words, demo update

Written 2026-12-06. After a reset, resume from the log at the bottom. Read CLAUDE.md ("How we build") and the top of
`docs/STATUS.md` first.

## Standing rules
- Sonnet builder, one per step, straight through, a commit per part. Haiku for the full suite. `light-worker` for doc
  chores. Nothing above Sonnet without the owner's yes; **Opus is approved for step I's two reviews only**: ask again
  for J and K.
- **Ask before every push.** The full suite (`node tests/run.mjs --all --jobs 6`) passes on exactly the commit pushed.
- **Stop for the owner:** an owner decision, a test failing twice, `programs` / `rom-compare` / `rom-compare-video` not
  matching stock, FPGA feasibility unclear.
- Commit by path while a builder works. Stop finished agents. Never `pkill -f` with a pattern.
- A check that fails only under load is rerun alone first (`demos-page`, `page`, `ui-layout`, `ui-behaviour`,
  `storage-lab` have done this).

## Stage 1: step I, the second AY (building)
Spec: `docs/STEP_I_PLAN.md` (owner's answers in section 1). Parts I1-I4.
1. [ ] Builder: I1 chip two, I2 mixing, I3 `*sound`, I4 demo, speed test, docs.
2. [ ] Opus mid review once I2 is committed; findings to the builder.
3. [ ] Opus end review after I4; fixes.
4. [ ] Look at the demo's screens. Full suite (Haiku).
5. [ ] Owner types the test (plan section 4) and hears two notes, then `0 OK` and quiet.
6. [ ] Ask to push. Update the stale roadmap table in `STATUS.md` (`light-worker`).

## Stage 2: step J, function words
Starting points: `HANDOFF_SPEED.md` last section, `STAR_OPTIONS.md` (door at `$2BD0`), `MACHINE_PLAN.md` 2.3.
Known [tested in a stand-in only]: `FN z(...)` with no `DEF FN` can be answered with the ROM unchanged, and a
program's own `DEF FN` still wins. **Not proven:** reading arguments, real bank switching, interrupts, errors,
`BREAK`, `ON ERR`.

1. [ ] Main session writes `docs/STEP_J_PLAN.md` and asks the owner (recommended first):
   - **Form:** `FN x()` with one letter now, named `@name()` later; or names now (more work, uses `@` for good).
   - **First functions:** touch, hit, speed in effect, highest speed, added banks. A frame timer or not.
   - **Letters:** which letter is which (a program's own `DEF FN` of that letter wins).
   - **Touch:** `*touch` clears what it reports. Settle whether asking about one sprite clears only that one.
2. [ ] J1, **proof first:** one function with one argument, in a command bank, through the real door; errors, `BREAK`,
   `ON ERR`, interrupts, a program's own `DEF FN`. Stop if the ROM bytes would have to change.
3. [ ] J2 the rest of the functions. J3 speed test (the cost of a call, and of stock's search of the whole program in a
   long one), docs, FPGA and Pi notes.
4. [ ] Review after J1 and at the end. Every part: stock comparisons match. A program using `FN` without `DEF FN` and
   without the new hardware still gets "P FN without DEF".
5. [ ] Owner's typed test with real keys (written in the plan, result visible on screen). Full suite. Ask to push.

## Stage 3: step K, demos use the functions
1. [ ] `demos/motion.bas`: the `*TOUCH 60000` + `PEEK 60000` lines (880, 1060, 9210, 9230) use the touch function.
2. [ ] `demos/speed.bas` 110: `OUT 39,9: LET t=IN 47` uses the highest-speed function.
3. [ ] Keep: `memory.bas` (shows raw hardware), the Flip book's `USR 32768`, frame-counter `PEEK`s unless J built a
   timer.
4. [ ] Each changed demo still explains itself on screen and says what the function does. Rebuild the tapes.
5. [ ] Start each from the Demos panel in the browser, let it run 2,000+ frames, look at the screens. Compare Motion's
   loop rate with today's 12 a second.
6. [ ] One review (end). Full suite. Ask to push.

## Log
- 2026-12-06: step I plan committed (f27b3ed), owner answered; builder started. No part committed yet.
