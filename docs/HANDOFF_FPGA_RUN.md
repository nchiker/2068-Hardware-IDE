# Handoff: the FPGA work (updated 2026-12-24, late)

## Read first

The owner settled the speed and storage questions on 2026-12-22: read CLAUDE.md "Settled for the FPGA" and do not reopen them. The order of the remaining work is `fpga/REMAINING_PLAN.md` (agreed by the owner 2026-12-24, drawing commands then moved up). The latest news is the end of `docs/STATUS.md`; if it or `git log` is newer than this page, it wins.

## Where it stands

| Step | State |
|---|---|
| Stock machine, ROM menu, SCLD 2 modes 1-4, engine, added memory, DMA, 1x to 8x, HDMI sound, USB keyboard through a Pico | merged, on the board |
| Faster memory (EB, R3a), windows 2-7 (R5) | merged, checked on the board at 4x (the 1,000 PRINTs timing also at 8x) |
| Sprites (R2: `$60-$64`, `$83`, modes 1-4; `$84` not built) | merged, reviewed, **passed on the board** |
| Second AY (`$80-$8F`), new keys (`$20-$25`) | merged, reviewed, **not on the board yet** |
| Storage `c:` (LOAD, FILES, SAVE, delete) | branch `store-wt`: passed on the board, reviewed, fixed; **being combined with main, not merged** |
| Drawing commands G1-G4 (`FILL`, `CIRCLE`) | branch `g-wt`: G1 and G2 committed, later parts being built. No string command on the board (LeapNext dropped it) |
| Network (Pico 2 W) | last, not started (plan part E) |

Release build of main after the AY merge: 0 violations, 15,037 logic cells, 42 of 46 block RAMs. Nothing has been tried on a Pi 400.

## Worktrees and what runs

- `../2068-Hardware-IDE-store` (`store-wt`): main is merged into it (`e26357d`); tests of the combined tree were running. When they pass: push to main, add the STATUS line, tell LeapNext (row 17 of `docs/LEAPNEXT_CHANGES.md`). Its board builds are in its `out/board-session/`.
- `../2068-Hardware-IDE-g` (`g-wt`, started from `r2-wt`): the drawing-commands builder's, with uncommitted work. It needs main (and storage, once merged) before its own merge.
- `../2068-Hardware-IDE-ay`, `-eb`, `-r2`, `-r3`, `-r5`: merged; can be removed.
- Check for running builds and test runs (`ps`) before starting a heavy one.

## Waiting for the owner

- Board session for the second AY and the new keys: `demos/chips.tap`, `demos/keys.tap`, then `PLAY` and the arrow and F keys in LeapNext.
- The carrier board, when it arrives (first week of January): `fpga/REMAINING_PLAN.md` part D. It needs a new `--carrier` build from that day's main; D1 to D3 are checks with no Tang fitted.
- Buying a Pico 2 W, when networking starts.

## Next, after storage and drawing

`fpga/REMAINING_PLAN.md` section 1: several files open for writing, storage without the PC (step D), faster scroll with a window open, carrier bring-up, ROMs/tapes/cartridges from the card (RS), modes 5 and 6 and DMA to video (R3b), stock-screen link (R4), the finished machine (RE), then the network.

**Who does what**
| Role | Model | Does |
|---|---|---|
| Orchestrator (the main session) | **Sonnet** | starts builders, watches builds about every 10 minutes, keeps STATUS, commits and pushes passed work, tells LeapNext. **It does not decide design, change a pass rule or judge fit** |
| Builder | Sonnet | one builder per step, straight through |
| Design, reviews, timing diagnosis | a fresh Opus each time | two reviews a step (mid and end); decisions; a page in `fpga/stuck/` when a build or test fails twice |
| Fable | only if the owner says yes | the case in `MEMORY_WAIT_DESIGN.md` section 6 |

**Ask the owner only about:** buying hardware, dropping a feature, a change to what stock programs do at 1x, or a Fable review. Anything else goes to Opus.

**LeapNext:** every SCLD 2 or system change goes into `docs/LEAPNEXT_CHANGES.md` in the same commit and to the LeapNext session (ListAgents, then SendMessage).
**Two sessions, one board (owner, 2026-12-22).** LeapNext and the FPGA stay in separate sessions. They meet at board sessions and design checks.

Rules: each project changes only its own files. A board session uses one fixed LeapNext version, committed in LeapNext first; write its commit in `roms/README.md`. When something fails on the board, run the same ROM in the simulator first: fails there too, it goes to LeapNext; fails only on the board, it is ours. Avoid long test runs in both sessions at once.

## Rules that hold
- Builders are Sonnet, designers and reviewers a fresh Opus. Ask the owner before any other use of a model above Sonnet. The owner may be asleep: do not wait on them where Opus can decide.
- Fit and timing are judged on a release build (no debug report or counters). Size ceilings are reported, they do not stop work. Stop if the chip is full, timing fails, a test fails twice or stock behaviour breaks. At least 0.3 ns setup slack and 0 hold violations; a miss is fixed as normal work (F-184), no seed hunting.
- Memory: every heavy run in a capped scope (`systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ...`), `--jobs 2` or 3, one heavy command at a time, Gowin builds under `out/.heavy.lock` of the main checkout, plant tests under `out/.plant.lock`. Never start `tests/run.mjs` inside `out/.plant.lock`. If the cap kills a command, do not raise it: stop and report.
- Check builds and test runs about every 10 minutes.
- Only impacted tests, run once (`node tests/run.mjs --all --jobs N`). Commit own paths only, never `git commit -a` while a builder works. Push after reviews are fixed and affected tests pass: `git fetch origin`, `git rebase origin/main`, `git push origin HEAD:main`.
- Commits end with: Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>
- The orchestrator adds STATUS lines; builders do not edit `docs/STATUS.md`.
- In auto mode, Agent and SendMessage calls need a script of literal values only.
- Worktrees: copy `out/tests/passed.json`, `times.json` and `out/stock-cache` in, never symlink.
- Not ours to commit: `Pico/` (a friend's files). The keyboard Pico is wired to the board: never plug it into the computer while it is.
