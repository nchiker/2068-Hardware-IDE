# Runbook: second AY, function words, demo update

Written 2026-12-06. After a reset, resume from the log at the bottom. Read CLAUDE.md ("How we build") and the top of
`docs/STATUS.md` first.

## Standing rules
- Sonnet builder, one per step, straight through, a commit per part. Haiku for the full suite. `light-worker` for doc
  chores. Nothing above Sonnet without the owner's yes; **Opus is approved (owner, 2026-12-06) for step I's two
  reviews and for step J's reviews before and after**. Owner, 2026-12-06: whenever there are design decisions, Opus
  reviews the plan before building and the finished code after (no need to ask again).
- **When passed, commit and push; no need to ask** (owner, 2026-12-06, standard rule). The full suite (`node tests/run.mjs --all --jobs 6`) passes on exactly the commit pushed.
- **Stop for the owner:** an owner decision, a test failing twice, `programs` / `rom-compare` / `rom-compare-video` not
  matching stock, FPGA feasibility unclear.
- Commit by path while a builder works. Stop finished agents. Never `pkill -f` with a pattern.
- A check that fails only under load is rerun alone first (`demos-page`, `page`, `ui-layout`, `ui-behaviour`,
  `storage-lab` have done this).

## Stage 1: step I, the second AY (done and pushed)
Spec: `docs/STEP_I_PLAN.md` (owner's answers in section 1). Parts I1-I4.
1. [x] Builder: I1 chip two, I2 mixing, I3 `*sound`, I4 demo, speed test, docs.
2. [x] Opus mid review once I2 is committed; findings to the builder.
3. [x] Opus end review after I4; fixes.
4. [x] Look at the demo's screens. Full suite (Haiku).
5. [x] Owner listened in the app: "sounds good" (2026-12-06).
6. [x] Ask to push. Update the stale roadmap table in `STATUS.md` (`light-worker`).

## Stage 2: step J, function words
Starting points: `HANDOFF_SPEED.md` last section, `STAR_OPTIONS.md`, `MACHINE_PLAN.md` 2.3.

**Owner decided (2026-12-06):**
- **Named functions, `@name()`**, not `FN` letters (so `@` is the function mark for good; the `$2BD0` door and the
  letter choice are not used).
- **All of:** touch, hit, speed in effect, highest speed, added banks, frame timer.
- **Touch:** asking about one sprite keeps the others' results (the bank holds them; no hardware change).

Known [tested in a stand-in only]: a bare `@` in a sum can be given a value with the ROM unchanged (the door is
stock's "Nonsense" at `$1BED` in the middle of a sum). **Not proven:** names after `@`, arguments, accepting and
storing the line (hidden number copies), real bank switching, errors, `BREAK`, `ON ERR`, interrupts, telling this
"Nonsense" from others.

**What Opus may change (owner, 2026-12-06):** any aspect of the functions, **including the three decisions above if it
has a valid reason**. It makes the change in the plan and writes what changed and why; the main session tells the owner.
CLAUDE.md's rules still hold (FPGA feasibility, stock comparisons).

1. [x] Main session writes `docs/STEP_J_PLAN.md`: the exact names and forms (are brackets needed with no argument?),
   the door, and the typed test.
2. [x] **Opus review before building.** It edits the plan as above. Then show the owner the names and what changed.
3. [x] J1, **proof first:** `@` names with no argument and with one, in a command bank, through the real door:
   typed with real keys, stored, listed, run; errors, `BREAK`, `ON ERR`, interrupts. Stop if the ROM bytes would have
   to change or other "Nonsense" errors cannot be told apart. Main session checks it before J2.
4. [x] J2 the rest of the functions. J3 speed test (the cost of a call), docs, FPGA and Pi notes. Every part: stock
   comparisons match. Without the new hardware `@` is refused exactly as stock does.
5. [x] **Opus review after building.** It may change recommended aspects here too; the builder makes the fixes.
6. [ ] (pushed 596d1e5; only the owner's own typed test is left) Owner's typed test with real keys (written in the plan, result visible on screen). Full suite. Push.

## Stage 3: step K, demos use the functions
1. [x] `demos/motion.bas`: the `*TOUCH 60000` + `PEEK 60000` lines (880, 1060, 9210, 9230) use the touch function.
2. [x] `demos/speed.bas` 110: `OUT 39,9: LET t=IN 47` uses the highest-speed function.
3. [x] Keep: `memory.bas` (shows raw hardware), the Flip book's `USR 32768`, frame-counter `PEEK`s unless J built a
   timer.
4. [x] Each changed demo still explains itself on screen and says what the function does. Rebuild the tapes.
5. [x] Start each from the Demos panel in the browser, let it run 2,000+ frames, look at the screens. Compare Motion's
   loop rate with today's 12 a second.
6. [x] One review (end). Full suite. Push. (d9c7ce6)

## Stage 4: step L, Pi 400 trial kit (added 2026-12-06 for tonight; the Pi is reachable 2026-12-07 afternoon at the earliest)
Goal: the owner's first Pi session is mostly watching and listening, not setting up. No new machine hardware.
1. [x] `docs/STEP_L_PLAN.md`: what is copied to the card, what is measured by itself, what only the owner can judge
   (picture, sound, keys). Read `PI_HARDWARE.md`, `PI_QUICKSTART_PLAN.md`, the top of `STATUS.md`. Opus review.
2. [x] One command that copies the current lab to the card (read-only system: see `STATUS.md`), checks it arrived, and
   can put the old copy back. It does not change the OS, the boot logo or the overlay.
3. [x] One command that runs every demo on the Pi over ssh, records frame times, errors and a screen picture each, and
   writes one report. Tried tonight against Chromium on this computer only.
4. [x] A one-page checklist for the owner: little typing, expected result beside each line.
5. [x] Opus review of the code. Full suite. Push. Nothing here is "tried on a Pi 400" until it has been.

## Stage 5: FPGA board check (owner, 2026-12-06; research only, can run beside the others; buy nothing)
Suggested so far: Tang Nano 20K as a first prototype (`FPGA_ARCHITECTURE.md` 4.2, figures from memory).
1. [x] Sonnet checks makers' pages for the Tang Nano 20K, ULX3S (ECP5-25) and an Artix-7 35T board: LUTs, block RAM,
   outside RAM, HDMI, SD, PLL reach for 28.224 and 141.12 MHz, tools, price, availability. Each fact with its link;
   what could not be checked says so. Result: `docs/FPGA_BOARD_CHECK.md`, with a recommendation.
2. [x] Main session checks it and corrects section 4.2 where it was wrong.

## Stage 6: step M, DMA (owner, 2026-12-07; branch `dma`)
Spec: `docs/STEP_M_PLAN.md` (Opus-reviewed, owner answered). The Pi session uses `basic-video` (run the kit from a
checkout of it), not this branch.
1. [x] Plan, review, owner's answers.
2. [x] M1, then Opus mid review. M2, M3. Opus end review. Full suite. Push `dma`.

## Stage 7: split the tests (owner, 2026-12-07; branch `dma`)
Spec: `docs/TEST_SPLIT_PLAN.md`. New push rule: `--all` before a push, `--everything` at the end of each step.
1. [x] Parts 1-8, Opus review, `--everything` once (this also covers step M), push `dma`.
2. [x] Owner, 2026-12-07: "update main once it all passes": fast-forward `basic-video` and `main` to the passed commit
   (fast-forward only; stop if it is not one) and push both.

## Log
- 2026-12-06: step I plan committed (f27b3ed), owner answered; builder started. No part committed yet.
- 2026-12-06: owner answered the function word questions (stage 2).
- 2026-12-06: owner added Opus reviews before and after step J.
- 2026-12-06: step I built, both Opus reviews fixed (6920a74). Full suite: one timeout under load (`ui-behaviour`), 55 of 55 alone. Step J plan written and Opus-reviewed. Next: owner's typed test, push.
- 2026-12-06: owner: "sounds good, commit". **New session starts here:** (1) `basic-video` pushed 2026-12-06 (a2e8350), nothing to ask;
  (2) fix the stale roadmap table in `STATUS.md` (`light-worker`); (3) build step J with one Sonnet builder from
  `docs/STEP_J_PLAN.md` (reviewed; sections 7-8 say what is unproven), check after J1, Opus review at the end.
- 2026-12-07: step J built, reviewed, fixed and pushed (596d1e5). Full suite 75 tests: ui-layout and storage-lab failed under
  load, passed alone. Next: K, then L. The owner's typed test of J is open (`STEP_J_PLAN.md` section 5).
- 2026-12-07: step K built (864b24f), reviewed. Full suite on a4f1119: 73 pass; `demos-page` failed under load, passed alone;
  `storage-lab` failed one check ("the panel says where they are kept") in the suite and alone: the test read the panel
  before it had filled in; it now waits for the text. Next: suite on that commit, push; then build L from `STEP_L_PLAN.md`.
- 2026-12-07: step L built (d0dd772, fa0e079, 5ba7e78), two Opus reviews fixed (a8f0211, a48c308); suite 0 failed; pushed.
  **All stages built. New session starts here:** left for the owner: step J's typed test (`STEP_J_PLAN.md` section 5) and
  the Pi session. For the Pi: write `inbox/pi-host` (`user@host`), read `PI_TRIAL_CHECKLIST.md` and the end of
  `STEP_L_REVIEW.md`, run `check` first; run `demos` in the background (about half an hour). Not tried on a Pi 400.
- 2026-12-07, stopped for the owner to move the computer. **New session starts here** (branch `dma`, nothing of it pushed):
  - Step M (DMA) is built and reviewed; it waits for `--everything`.
  - Test split parts 1-6 committed (to ab1c584). **Part 7 is uncommitted in the tree and never run** (`paintLastOnly()` in
    `tests/commands-lib.mjs`, used by `functions`, `motion-words`, `scld2-text64`, `scld2-draw64`, `scld2-tape`,
    `windows-picture`; the last now uses `c:`). Next: copy their logs from `out/tests/`, run the six, compare check
    counts, commit. Old seconds: 307, 270, 234, 226, 208, 189.
  - Part 8: mark `only: true` on `scld2-old`, `fast-numbers`, `machine-vs-tsrun`, `slot-count`, `engine-time`,
    `above-gate`, `hardware-probes`; add `zex`, `z80-vectors`, `z80-vs-tsrun` the same way; `scld2-tape`'s mode 1
    real-tape round trip as its own such unit.
  - Then STATUS and the plan, Opus review, `--everything`, push `dma`, fast-forward `basic-video` and `main` (stage 7).
  - Waiting for the owner: the Pi session (until `basic-video` moves it gets the version without DMA); typed tests for
    the `@` functions (`STEP_J_PLAN.md` section 5) and DMA (top of `STEP_M_END_REVIEW.md`).
- 2026-12-07: Pi session done (`measurements/pi400-demos-2026-12-07.md`); new boot logo on the Pi. Test split finished and
  reviewed; tests pass; pushed `dma`, `basic-video`, `main`. DMA run on the Pi too (`measurements/pi400-demos-dma-2026-12-07.md`). Left for the owner: typed
  tests of the `@` functions (`STEP_J_PLAN.md` section 5) and DMA (top of `STEP_M_END_REVIEW.md`). Open from the Pi: Speed
  demo's panel advice in the kiosk; `c:` files not kept.
