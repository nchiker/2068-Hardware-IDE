# Handoff: R3a + windows merged, sprites (R2) next (2026-12-24)

Worktree /home/charlie.day/Projects/2068-Hardware-IDE-r3, branch r3-wt. Read CLAUDE.md first.

## Where it stands
- r3-wt holds: R3a (display reads in 4-word jobs) with the Opus review's steps (fpga/R3A_REVIEW.md, F-212), main (step EB), r5-wt (windows 2-7, F-210, F-211).
- Impacted units on the merged tree: 132 passed, 139 unchanged and skipped, 0 failed (includes fpga-scld2r5-machine).
- Release build of the merged tree: passes. 13,535 logic, 39 of 46 block RAM, worst setup slack 1.245 ns, 0 violations (fpga/figures/scld2-connected.md). A first build missed (0.275 ns); fixed in ts_sdram_port.v (write-done toggle one clock later).
- After that fix only the 10 port units reran, all passed; the owner said to skip the rest (F-214). The merge is ready to push.
- Storage (store-wt) is not part of this release: its full run of 2026-12-24 showed failures (fpga-spd-slow-4x, fpga-gw-doors-tape, fpga-store-door); its builder has to fix them. Merging it later will meet ts_sdram_port.v and tests/run.mjs changes.
- Not pushed, not merged to main: the orchestrator does that. LeapNext row 20 has to be sent to the LeapNext session.
- Not on the board, not tried on a Pi 400. Engine speed at 1x with R3a not measured (fpga/figures/src/scroll-mode4.mjs).

## What the owner said (2026-12-24, in this session)
- "you have my go ahead for sprites".
- Approved the test rule change (T6 of fpga/DESIGN_REVIEW_BEFORE_R2.md): see "Test rule" below. It was proposed with the two points under it.
- Offered and not answered separately: a board check of EB and windows (about 10 to 15 minutes of the owner at the monitor, needs a test build) before sprites pile on top; the storage builder doing the stock-ROM-to-card part next.
- SD card: the current card stays in the Tang. When the ROM step needs a card, the owner puts one in the computer's reader and Claude writes ROMS/CLASSIC (either card will do). Files cannot be copied to a card in the Tang.
- The owner tested something on the published stock build (site/fpga/ts2068-fpga-5f6c272.fs, loaded into RAM) and said they were done. Other work may have loaded something else since.

## Test rule
F-213 in fpga/DECISIONS.md, built in tests/run.mjs. The pass records of the ten narrowed units were carried over in this worktree (they passed on the same files); other worktrees will rerun them once.

## Sprites (R2): how to start
- Plan: fpga/SCLD2_REST_PLAN.md section 10, with fpga/DESIGN_REVIEW_BEFORE_R2.md 2.2 (S1-S8) and fpga/R3A_REVIEW.md section 6.
- The plan's first commit (second SDRAM slot, F-173) is replaced by R3a: do not build it; take PLANT_SLOT18 out.
- ts_sdram_port: bo / rb_o is one bit for two owners; make it two bits, delayed the same way, with buffers of the sprites' own. A later burst user must keep to aligned groups of 4.
- The load test also needs a DMA into display RAM with 16 sprites on every line: 0 late lines, 0 unfinished sprite lines. R3b needs mode 6 with 16 sprites checked (107 of 112 slots).
- LeapNext's MOVE s(,) writes $62 around the go wait (docs/STATUS.md): as in the lab.
- R5 makes a refused $83 / $84 answer length 0; R2 replaces that with the real answers.
- Block RAM: 39 of 46 in release today; sprites about +4 (estimate), the debug build about full (46). Report every Gowin build.
- Keep R2 in its own commits.

## Running things here
- Heavy runs: flock /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ...; --jobs 3. The storage builder shares the lock and waits with flock -w 86400.
- A command awaited from a script is moved to the background or stopped at 2 hours; a full run takes about 3 h 45 min. Start it so that it outlives the script.
- A fresh worktree: copy out/programs from the main repo; link test-data/z80 and test-data/zex; build one machine unit alone first (fpga/sim/t80/lib.mjs buildBench has no lock).
- Release build: node fpga/build/build.mjs ts --release. Slack at least 0.3 ns, 0 hold violations.

## Remaining after sprites
R3b modes 5 and 6 (needs the stock ROM on the card for the debug build) and DMA to video; G1-G4 drawing commands (docs/SCLD2_DRAWING_BRIEF.md); R4; RE. Storage: fpga/STORAGE_BRIEF.md, its own builder (branch store-wt, active on 2026-12-24).

## Speed of testing
LeapNext was finishing on 2026-12-24, so more of the computer is free (4 cores, 15 GB). --jobs 5 is worth trying; not measured. The owner said to do whatever gets everything done sooner.
