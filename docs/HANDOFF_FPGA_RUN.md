# Handoff: the FPGA runbook run (updated 2026-12-22)

## Read first (2026-12-22)

**The owner's direction:** "LeapNext is the ultimate target for this board" and "LeapNext should not be limited to just 1x!" Order FPGA work by what LeapNext uses.

**Where it stands:** SCLD 2 R1 is done and pushed (5e3b347, ab66cf4; F-180): second picture, camera, FLASH. Release 1.663 ns, 11,942 cells, 39 block RAM; debug 1.497 ns, 15,164 cells, 42 block RAM. Board checks passed on the debug build (RAM load only, still loaded). Not done: nobody has looked at the flip demo on a monitor, the release build has not run on a board, nothing tried on a Pi 400. RS is not started.

**Read:** fpga/SCLD2_SPEED_STUDY.md (LeapNext at 4x, and section 8: the order of all remaining work; it overrides the review and SCLD2_REST_PLAN.md where they differ), then fpga/DESIGN_REVIEW_BEFORE_R2.md (the R2 and R3 corrections, the extras, test-time savings).

**Why LeapNext is at 1x:** every SCLD 2 mode is forced to 1x (SC2, F-142). The study says 4x looks possible for about 40-80 cells (estimate, nothing built).

**Proposed order (the owner has not yet said yes):** SP0 (`$08` reads the wanted speed; SPEED.TXT = 4 in LeapNext's card folder), SP1 (4x, CPU held only when the picture falls behind), board session with LeapNext's current build, storage c:, second AY and keys $20-$25, DMA to video, F-173 and the stock ROM to the card, sprites (R2), R3a then R3b, network. Then R4, R5, RE, extras. Classic+* in modes 1-6 needs R4.

**Owner decisions open:**
1. May the CPU be held for the picture above 1x (a new difference from the lab)? Recommended: yes.
2. The order above. Recommended: yes.
3. Which helper chip (Pico or ESP32 class) for storage and network.
4. If 4x misses timing: 2x everywhere (recommended), or 4x for the stock picture and 1x in SCLD 2 modes.
5. From the design review: lean debug build from R2; which extras, if any; accept starting from the SD card for good; FILL's rules.

**Before building:** correct the R2 and R3 plans (design review 2.2, 2.3; R3 as planned has a burst-capture data fault). The design review read R1 before its F-180 builds; decide whether a separate R1 mid review is still wanted.

**LeapNext session (peer):** told that DMA to video stays in the plan and waits for the engine. It handles SC17 and SC18 on its side. roms/leapnext-* here are older than ~/Projects/LeapNext/out/build/; refreshing needs the owner's yes, before the LeapNext board session.

No Fable review is needed now. The older notes below still hold where not replaced above.

## Earlier (2026-12-21)

A fresh session starts here. Then read CLAUDE.md, docs/RUNBOOK_FPGA_ADVANCED.md, docs/STATUS.md (end), fpga/DECISIONS.md (end), docs/OWNER_QUESTIONS.md.

## Night run 2026-12-21 (owner approved, replaces older rules where they differ)
- Order: C5, mid review (fresh Opus), C6 to C8, end review. Meanwhile a fresh Opus writes one build plan for the rest of
  SCLD 2 (a cell and block RAM limit per part), then build: second picture and camera, sprites, faster memory with modes
  5 and 6, stock-screen link and extra windows. Commit and push each as it passes.
- Fit is judged on a RELEASE build: no debug report or counters, keyboard = matrix and USB only. The debug build stays
  for testing (it may keep PC serial key typing).
- Our own size ceilings are reported, they do not stop work. Stop only if the chip is full, timing fails, a test fails
  twice, or stock 2068 behaviour breaks. DMA is revisited if space gets tight.
- Owner wants one table: every block of the finished machine, ours vs NextNano (cells, block RAM), each figure marked
  measured or estimated, updated by every build; fit questions are answered from it.
- The first session of the night ended at 21:49 when its terminal window closed (no crash, no OOM). C4 is 79458b2; C5
  was uncommitted and its test run had not finished.

- The orchestrator checks every build and test run about every 10 minutes while it runs (processes, lock waiters, log
  growth). Never run tests/run.mjs inside out/.plant.lock: tests inside it take that lock and the run hangs.

- Fit review: fpga/NEXTNANO_GAP_REVIEW.md (the per-block table and part limits). Owner's answers (2026-12-21, live):
  tapes load from the SD card (needs a design); the onboard speaker may go silent if space is needed (HDMI sound stays;
  no other audible change approved); the stock ROM may move out of block RAM (frees 12 blocks) and loads from the SD card like the other ROMs; move it back if block RAM is spare at the end (keep it a build option).
- Plan for the rest of SCLD 2: fpga/SCLD2_REST_PLAN.md (R0, R1, RS, R2 to R5, RE), after C8 and the end review. Its R0
  fixes a fault: ts_tape accepts 2 MB but video memory starts at 1 MB, so a longer tape overwrites pictures.

## Where it stands
- Engine 2 (M4) closed. Connected stage: CS, C1, C2, C3 done (30f321c). C0 and C4 to C8 wait for F10 to close.
- F10 CLOSED (2026-12-21): board top 4x (TOP=2, F-164): three stamps on the merged tree median +1.472 ns, 0 violations, median 11,959 cells (line 12,150), slices at most 78%; board checks at 1x, 2x, 4x pass. Open: 1x DMA line 31 vs JS 32. 2x fallback is TOP=1 (fpga-spd-top1). 8x is designed on paper (F-103 to F-115), its own step after C6's grade; Fable's page fpga/stuck/F10-4x.md has its costs. F10 and 4x worktrees removed; only the C worktree remains.
- Then: remove the F10 and C worktrees at the merge point; C builder does C0 (M4-7 cleanup, remove ONEPORT, identity build against CS hashes), confirm F-153's four facts, C4 to C8. C6 is the first fit build: three stamps, report counters ON.

## Rules that hold (owner's, all given in chat)
- Builders are Sonnet. Designers, decisions and every review are a fresh Opus each time (owner approved this for the runbook). Fable only: at the connected stage (approved up front), and whenever an Opus review writes a case for it in the review file. Otherwise ask before any model above Sonnet.
- Owner may be asleep: never wait on them. Buying a bigger board is their call; bring numbers. Fit claims need measured (V) figures, medians of three Gowin stamps.
- Memory (an OOM kill ended an earlier session): every heavy run in a capped scope: systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ... ; --jobs 2 or 3; one heavy command at a time; Gowin builds under the absolute lock /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock; plant tests under out/.plant.lock. If the cap kills a command, do not raise it: stop and report.
- Timing: worst setup slack under 0.3 ns or any hold violation stops the build. One change chosen by Opus, no seed hunting.
- A part over its limit gets one fresh-Opus decision (cut, saving or accept). Stall clock 45 min with no commit, output change or running test.
- Only impacted tests, run once (node tests/run.mjs --all --jobs N). No --everything. Commit own paths only, never git commit -a while a builder works. Push after reviews are fixed and affected tests pass: git fetch origin, git rebase origin/main, git push origin HEAD:main.
- Commits end with: Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>
- The orchestrator adds STATUS lines; builders do not edit docs/STATUS.md.
- In auto mode, Agent and SendMessage calls need a script of literal values only.
- Worktree copies (~/Projects/2068-Hardware-IDE-f10 branch f10-wt, -c branch c-wt) are local only; copy out/tests/passed.json, times.json and out/stock-cache in, never symlink.

## Open owner items
F10 questions 1 and 2 are answered (F-162, F-164), the report-counters decision (default ON), any board purchase.

## Standing owner instruction
If the merged 4x build fails (F-164, three stamps at TOP=2 in f10stamp/top2m), the owner wants a complete explanation of why NextNano's lessons were not used and a plan to get 4x back in the build: fpga/F10_4X_NEXTNANO.md, by a fresh Opus, before C4 starts. Fable's page fpga/stuck/F10-4x.md (branch 4x-wt) holds its NextNano reading (it waits one tick per SDRAM read; adopting that is a recorded difference from JS).
