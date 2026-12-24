# Handoff: the FPGA runbook run (updated 2026-12-23, 16:35)

## Read first

**The owner settled the speed and storage questions on 2026-12-22.** Read CLAUDE.md "Settled for the FPGA", then `fpga/MEMORY_WAIT_DESIGN.md` (built as W1 to W3). Do not bring those questions back.

**W1 is done and committed (3a452e3, 2026-12-23).** With it: the 6 second countdown (F-191), LeapNext build `0be93adf9d31`, a test that a short reset keeps the SDRAM. Release build for the board: `out/fpga/build/ts_release/impl/pnr/ts_release.fs`, 0 violations, worst slack 2.2 ns.

**Where the night of 2026-12-23 ended (07:00 local, 12-24).** Runbook `docs/RUNBOOK_NIGHT_EB_STORAGE.md`. **EB is merged and pushed** (bench only, not on the board; LeapNext told). **R5 (windows)** built, Opus reviewed, fixed: branch `r5-wt` at `4680b12`, worktree `2068-Hardware-IDE-r5`; an open window makes main-screen scrolls about 3.4 times slower (F-211, a later step). **R3a** (display bursts): Opus decisions in `r3-wt` `fpga/R3A_REVIEW.md`; the Sonnet builder is applying them, merging main and `r5-wt`, and running one combined test; then push, then R2 (sprites). **Storage** (`store-wt`, not to be merged): S0, S1 done; S2 failed its transparency test twice and waits for the owner's word (`fpga/figures/f-storage-s2.md`); S3 and part of S4 pass on the JS bench. **Morning card test ready:** `2068-Hardware-IDE-store/fpga/figures/f-storage-s1.md`.

**The board session at 4x with LeapNext passed (2026-12-23, W1's debug build, owner at the monitor).** Open from it: (a) measure the engine's scroll alone in mode 4 on the bench at 1x and 4x against the lab (251 against 178 frames for 1,000 PRINTs at 4x; answered in d2); (b) `tools/fpga-load.mjs --speed` sets the speed ceiling (done); (c) the ROM menu is redone and simple (done, in the W3 board builds; the owner has not seen it on the monitor yet); (d) the skyline scene at the start of the Drawing demo: done and merged; (d2) **the scroll: measured (`fpga/figures/scroll-mode4.md`) and designed (`fpga/ENGINE_MEMORY_BRIEF.md`, Opus: the engine moves 4 words a job through a small buffer; a mode 4 scroll from 317,000 to about 195,000 ticks at 4x, estimate). Its place, a step EB after W3's board session and before storage, was put to the owner on 2026-12-23: no answer yet**; model scripts in `fpga/model/engine/`; (e) **cartridges, `.DCK` files (owner, 2026-12-23: "one other item to consider")**: the lab loads them already (Load..., or drop the file; `core/tsrun/dock.js`, `core/memory.js`), and the FPGA has only an empty DOCK (`ts_mem.v`, reads $FF). **Decided (owner, 2026-12-23: "yes"): part of the step "ROMs and tapes from the card"**: the file's pages go into SDRAM, eight page flags for the DOCK (and for EXROM and HOME pages), a list of cartridges from the card, start by reset. Nothing designed or measured yet. Test: the five cartridges in `tests/programs/manifest.mjs`, equal to the lab.

**W2 (the 128-byte buffer) is done and pushed (2026-12-23), with the drawing commands in the lab.** **W3 (8x) is done and pushed (2026-12-23):** Opus end review (`fpga/W3_CODE_REVIEW.md`: no fault in the logic) with all findings fixed, release build 0 violations, 1.554 ns, 12,411 cells, 39 block RAM. **The board session at 8x passed (2026-12-23, `w3-debug.fs`, LeapNext `7cbe108`; figures in `docs/STATUS.md`).** Open from it: one key lost at 8x, seen once: not the serial line (3494 frames sent, 3494 counted by the board); possibly the LeapNext editor missing a 120 ms press while redrawing (not proven, told to LeapNext); `w3-release.fs` not loaded. Next: F-185's order (storage). Step EB (scroll, `fpga/ENGINE_MEMORY_BRIEF.md`) still waits for the owner's answer. (The one-tick margin of W1's review, fix 2, is closed: at 8x the hold waits for the last display byte.)

**Board session builds:** `out/board-session/`: `w3-debug.fs`, `w3-release.fs` (8x, the new ROM menu), `w1-debug.fs`, `w1-release.fs` (4x, to compare with). RAM loads only.

**Done beside it:** the carrier board's own build and firmware (`fpga/PICO_BRIDGE.md`, carrier section), not tried; it is older than W2 and W3 and must be built again before anyone uses it. The drawing commands in the lab (L1 to L5, `docs/SCLD2_DRAWING_BRIEF.md`).

**No builder is running and no worktree is open** (2026-12-23, 16:35).

**Who does what**
| Role | Model | Does |
|---|---|---|
| Orchestrator (the main session) | **Sonnet** | starts builders, watches builds about every 10 minutes, keeps STATUS, commits and pushes passed work, tells LeapNext. **It does not decide design, change a pass rule or judge fit** |
| Builder | Sonnet | one builder per step, straight through |
| Design, reviews, timing diagnosis | a fresh Opus each time (owner approved for this runbook) | a review after W1's units and release build pass and before its board session; an end review after W3; the brief for storage (F-182); a page in `fpga/stuck/` when a build or test fails twice |
| Fable | only if the owner says yes | the case in `MEMORY_WAIT_DESIGN.md` section 6 |

**Ask the owner only about:** buying hardware, dropping a feature, a change to what stock programs do at 1x, or a Fable review. Anything else goes to Opus.

**LeapNext:** every SCLD 2 or system change goes into `docs/LEAPNEXT_CHANGES.md` in the same commit and to the LeapNext session (ListAgents, then SendMessage). Its answers of 2026-12-22 are in that file; the storage brief must follow its "Storage" section.

**Two sessions, one board (owner, 2026-12-22).** LeapNext and the FPGA stay in separate sessions. They meet three times:
1. **After W1:** LeapNext on the board at 4x, the owner watching the monitor.
2. **Storage design (F-182):** LeapNext checks the brief before anything is built.
3. **After W3:** LeapNext on the board at 8x.

Rules: each project changes only its own files. A board session uses one fixed LeapNext version, committed in LeapNext first; write its commit in `roms/README.md`. When something fails on the board, run the same ROM in the simulator first: fails there too, it goes to LeapNext; fails only on the board, it is ours. Avoid long test runs in both sessions at once.

**Where it stands:** SCLD 2 R1 done (5e3b347): release 1.663 ns, 11,942 cells, 39 block RAM; debug 1.497 ns, 15,164 cells, 42 block RAM. The debug build passed its board checks. The owner looked at the flip, colours and mode 4 demos on the monitor on 2026-12-22: all correct, with the USB keyboard and a BEEP over HDMI. The release build ran on the board the same day (menu, Classic, keyboard, S1, Leap V2 from the card; no SCLD 2 mode). Not done: only one real SD card has been tried (2026-12-22: the menu lists it and Leap V2 starts from it), nothing
of this tried on a Pi 400.

**Before R2 and R3:** correct their plans (`fpga/DESIGN_REVIEW_BEFORE_R2.md` 2.2 and 2.3; R3 has a burst-capture data fault). They now build on W1's turns, not on the study's section 4 and 6. Judge size on the release build.

**Not ours to commit:** `Pico/` (a friend's files). The keyboard bridge (`fpga/pico/`) passed its bench test on 2026-12-22 and is committed; the Pico is wired to the board (never plug it into the computer while it is).

**Tests:** the LeapNext ROM refresh (build babb687a1892) is tested and committed. A LeapNext ROM refresh now runs 16 tests, not 109 (`tests/run.mjs`, `LAB_ROMS`). That edit changed the FPGA tests' file lists, so **the first FPGA test run after W1's code runs nearly all of them once**: about six hours of work, so build with Gowin first (`MEMORY_WAIT_DESIGN.md` section 5) and narrow the lists further where the design review (1.6) says.

## Earlier (2026-12-21)

Background only; the section above comes first and wins. Also useful: docs/RUNBOOK_FPGA_ADVANCED.md, docs/STATUS.md (end), fpga/DECISIONS.md (end), docs/OWNER_QUESTIONS.md.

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
- F10 CLOSED (2026-12-21): board top 4x (TOP=2, F-164): three stamps on the merged tree median +1.472 ns, 0 violations, median 11,959 cells (line 12,150), slices at most 78%; board checks at 1x, 2x, 4x pass. Open: 1x DMA line 31 vs JS 32. 2x fallback is TOP=1 (fpga-spd-top1). 8x is now W3 (F-181); Fable's page fpga/stuck/F10-4x.md has its costs. F10 and 4x worktrees removed; only the C worktree remains.
- Then: remove the F10 and C worktrees at the merge point; C builder does C0 (M4-7 cleanup, remove ONEPORT, identity build against CS hashes), confirm F-153's four facts, C4 to C8. C6 is the first fit build: three stamps, report counters ON.

## Rules that hold (owner's, all given in chat)
- Builders are Sonnet. Designers, decisions and every review are a fresh Opus each time (owner approved this for the runbook). Fable only: at the connected stage (approved up front), and whenever an Opus review writes a case for it in the review file. Otherwise ask before any model above Sonnet.
- Owner may be asleep: never wait on them. Buying a bigger board is their call; bring numbers. Fit claims need measured (V) figures, medians of three Gowin stamps.
- Memory (an OOM kill ended an earlier session): every heavy run in a capped scope: systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ... ; --jobs 2 or 3; one heavy command at a time; Gowin builds under the absolute lock /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock; plant tests under out/.plant.lock. If the cap kills a command, do not raise it: stop and report.
- Timing: at least 0.3 ns setup slack and 0 hold violations. A miss is fixed as normal work (F-184), no seed hunting.
- A part over its limit gets one fresh-Opus decision (cut, saving or accept). Stall clock 45 min with no commit, output change or running test.
- Only impacted tests, run once (node tests/run.mjs --all --jobs N). No --everything. Commit own paths only, never git commit -a while a builder works. Push after reviews are fixed and affected tests pass: git fetch origin, git rebase origin/main, git push origin HEAD:main.
- Commits end with: Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>
- The orchestrator adds STATUS lines; builders do not edit docs/STATUS.md.
- In auto mode, Agent and SendMessage calls need a script of literal values only.
- Worktree copies (~/Projects/2068-Hardware-IDE-f10 branch f10-wt, -c branch c-wt) are local only; copy out/tests/passed.json, times.json and out/stock-cache in, never symlink.

## Open owner items
F10 questions 1 and 2 are answered (F-162, F-164), the report-counters decision (default ON), any board purchase.
