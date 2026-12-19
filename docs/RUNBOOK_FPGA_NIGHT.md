# Runbook: FPGA, night of 2026-12-19

For the orchestrator (Sonnet, the main session) while the owner sleeps. Read `docs/FPGA_OVERVIEW.md`, then `fpga/PLAN.md` sections 1-3, then this. Everything goes on `main`; the `dma` branch is gone. The board is unplugged and is **not needed** tonight. Append what happens to the Log at the bottom as you go.

## State at 2026-12-19 03:45
- F0, F1, F1b done and reviewed. B2 partly done on the board (modes 2, 3, 0, 1 show; mode 4 waves). Q1-Q12 decided (F-7 to F-18).
- F2: part 1 (T80 vendored, bench, register-load patch) and part 2 (all 1,604 vector files, differences sorted, register gap explained, Really_Wait checked) are pushed. **ZEXALL finished: 64 of 64 complete tests OK, 3 reduced tests agree with the JS Z80.** Not yet done: the F2 builder's summary and end-of-step docs (`docs/FPGA_OVERVIEW.md`, `docs/HANDOFF_FPGA.md`, one STATUS line). An uncommitted `fpga/sim/t80/lib.mjs` is the builder's.

## Tonight, in order
1. **Wait for the F2 builder's report.** Do not touch its files. If it has not reported after about 2 hours with no new commit, read its output file's tail only (never the whole file), then resume it with SendMessage; if it is dead, start a fresh Sonnet builder with the remaining F2 items (ZEXALL results into the docs, the summary, the end-of-step docs).
2. **At once, in parallel with 3** (different files, CPU is free now): the **F1b follow-up part**, one Sonnet builder, the list Opus wrote after F-18 (also in the F-14 to F-18 text of `fpga/DECISIONS.md`):
   - DEVICE string "GW2AR-18C" in every PLL in `tp_top.v` and `sd_top.v`; confirm the PA1003 warning is gone and the PLL frequencies are unchanged.
   - Sweep C at capture points 0, 1, 2 with the wrapping-run rule, HOLES mark and the sweep B agreement check; three new bench cases; golden screens updated.
   - Phase change procedure: 64 idle clocks each side, a 1.1 ms wait on the board (a parameter, short in simulation), the lock check with LOCK LOST on screen, re-initialise the chip.
   - SDRAM pins into I/O cells (three I/O-register options in `build.mjs`, register on read data, an output-enable register per data bit, the chip clock through an ODDR); report in `figures/sdram-tester.md` what Gowin accepted; a comment in `sd.sdc` on why there are no delays.
   - F-18 check: word 0 of every burst differs from word 1 and from the last word on the bus; a bench check.
   - Run `fpga-sdram` and `fpga-tp` once, then one Gowin build of each. Then one fresh **Opus** end review of the part; the builder fixes the findings.
3. **F2 end review and decision point.** After the F2 builder reports: a fresh Opus end review of F2 (code, the difference list, the figures); the builder fixes the findings. Then a different fresh Opus agent runs the **F2 decision point**: the reuse list (T80 or a fix of it, the SDRAM controller, HDMI, JT49) in `fpga/DECISIONS.md`. **Do not decide the HDMI encoder yourself and do not treat Opus's answer as the owner's.** Have Opus also write the question for the owner in plain words (what is reused, what licence that brings, what we write, the recommendation, the cost of each answer) into `docs/OWNER_QUESTIONS.md`. Tell the owner in the morning.
4. **F3, the trace compare**, only if F2 closed cleanly (no strike, review fixed, `programs` and `rom-compare` unchanged): one Sonnet builder runs F3 straight through as `fpga/PLAN.md` says, with the mid-step and end Opus reviews. Stop after F3's end review is fixed. **Do not start F4 or F5 tonight.**
5. Last: refresh `docs/HANDOFF_FPGA.md` and `docs/FPGA_OVERVIEW.md` to the true state, add a Log summary below, push.

## Rules for the night
- **Agents:** builders Sonnet; reviewers and the F2 decision Opus, a fresh agent each time, never the one whose work is reviewed (owner, F-4). Fable only for a stuck problem Opus could not settle, one attempt. Nothing above Sonnet outside those roles. Agent calls in auto mode must come from a script with literal values only.
- **Never wait on the owner.** Anything needing them (licences, money, what the machine is, the HDMI encoder) goes into `docs/OWNER_QUESTIONS.md` with a recommendation, and work that does not depend on it goes on.
- **Two strikes** (`PLAN.md` section 2): a test failing twice, or a fix that moves the failure, stops that builder; it writes `fpga/stuck/<step>-<n>.md`; then the ladder. If the ladder fails too, stop that line of work and write it in the Log.
- **Stop everything** if `programs` or `rom-compare` no longer match stock, or if a change to `core/` is needed (that is its own part and a stop).
- **Tests:** impacted only, run once (`node tests/run.mjs --all --jobs 4`); no one reruns what passed; no `--everything`. Heavy builds (Gowin) one at a time, and not while a long test runs.
- **Git:** push to `main` when a part's tests pass and reviews are fixed. Stage your own paths only, never `git commit -a`, `git pull --rebase --autostash` before pushing. No force-push, no branches (one branch, `main`).
- **Honesty:** the board has been used for the B2 test pattern only. Everything else is simulation, synthesis and place and route. Say "not tried on a board" where it holds; mark facts V, C, I, U as the figures files do.
- **Do not** run scripts from `~/fpga-src` (untrusted). **Do not** load anything into the board (it is unplugged). **Do not** touch `docs/FPGA_ARCHITECTURE.md` (the owner shared it as written; the overview is the maintained summary).
- Stop agents you started once they report and wait on nothing (TaskStop by id).

## Morning summary for the owner (write it as the last Log entry)
Plain words: what finished; what failed and why; the questions waiting for them (in `docs/OWNER_QUESTIONS.md`); whether B3 (SDRAM on the board) is ready to load and how; what comes next.

## Log
(append: time, what happened, commits)
