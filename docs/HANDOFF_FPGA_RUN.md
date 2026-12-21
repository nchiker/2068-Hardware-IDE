# Handoff: the FPGA runbook run (rough, 2026-12-21)

A fresh session starts here. Then read CLAUDE.md, docs/RUNBOOK_FPGA_ADVANCED.md, docs/STATUS.md (end), fpga/DECISIONS.md (end), docs/OWNER_QUESTIONS.md.

## Where it stands
- Engine 2 (M4) closed. Connected stage: CS, C1, C2, C3 done (30f321c). C0 and C4 to C8 wait for F10 to close.
- F10 (speed, `$08`/`$09`, slow door): parts 1 to 5 done. Board top is 2x (F-160, TOP=1 passes timing: +1.229 ns, 11,626 cells). Owner said yes to ONE try of the doors fix to bring 4x back (F-162, written by a fresh Opus). Next: part 5b (F-161, tape), parts 6 to 8, the doors fix, F10 end review, close.
- Then: remove the F10 and C worktrees at the merge point; C builder does C0 (M4-7 cleanup, remove ONEPORT, identity build against CS hashes), confirm F-153's four facts, C4 to C8. C6 is the first fit build: three stamps, report counters ON.

## Rules that hold (owner's, all given in chat)
- Builders are Sonnet. Designers, decisions and every review are a fresh Opus each time (owner approved this for the runbook). Fable only: at the connected stage (approved up front), and whenever an Opus review writes a case for it in the review file. Otherwise ask before any model above Sonnet.
- Owner may be asleep: never wait on them. Buying a bigger board is their call; bring numbers. Fit claims need measured (V) figures, medians of three Gowin stamps.
- Memory (an OOM kill ended an earlier session): every heavy run in a capped scope: systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ... ; --jobs 2 or 3; one heavy command at a time; Gowin builds under the absolute lock /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock; plant tests under out/.plant.lock. If the cap kills a command, do not raise it: stop and report.
- Timing: worst setup slack under 0.3 ns or any hold violation stops the build. One change chosen by Opus, no seed hunting.
- A part over its limit gets one fresh-Opus decision (cut, saving or accept). Stall clock 45 min with no commit, output change or running test.
- Only impacted tests, run once (node tests/run.mjs --all --jobs N). No --everything. Commit own paths only, never git commit -a while a builder works. Push after reviews are fixed and affected tests pass: git fetch origin, git rebase origin/main, git push origin HEAD:main.
- Commits end with: Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
- The orchestrator adds STATUS lines; builders do not edit docs/STATUS.md.
- In auto mode, Agent and SendMessage calls need a script of literal values only.
- Worktree copies (~/Projects/2068-Hardware-IDE-f10 branch f10-wt, -c branch c-wt) are local only; copy out/tests/passed.json, times.json and out/stock-cache in, never symlink.

## Open owner items
F10 question 1 (answered yes; see F-162), the report-counters decision (default ON), any board purchase.

## Standing owner instruction
If the merged 4x build fails (F-164, three stamps at TOP=2 in f10stamp/top2m), the owner wants a complete explanation of why NextNano's lessons were not used and a plan to get 4x back in the build: fpga/F10_4X_NEXTNANO.md, by a fresh Opus, before C4 starts. Fable's page fpga/stuck/F10-4x.md (branch 4x-wt) holds its NextNano reading (it waits one tick per SDRAM read; adopting that is a recorded difference from JS).
