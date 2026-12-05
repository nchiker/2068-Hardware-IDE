# Runbook: the night of 2026-12-04 (owner away; the session may reset)

**Owner's words (2026-12-04):** "when test pass, commit and push"; scope tonight: **step G, then the demo remake, then the FPGA
follow-ups**; after a reset, **resume from this runbook**. Read CLAUDE.md ("How we build") and docs/STATUS.md top first.

## Standing permissions tonight
- **Push without asking** when the full suite passes on exactly the commit being pushed (see "Pushing" below). Report after.
- Agents: Sonnet builders; Haiku for the full suite; **Fable allowed** for the step G Z80 review and the reviews below (owner approved
  Fable tonight). The two Opus reviews per step are done by the main session itself (no Opus subagent).
- **Effort (owner: "set the effort where needed"):** reviews get more, mechanical work does not.
  - Fable review of step G's Z80 fast paths: `effort: "xhigh"`. Any Fable review of the demos or the slot counter: `effort: "high"`.
  - Sonnet builders (step G, demos, slot counter): default effort; `effort: "high"` only for a builder sent back after a test failed
    twice or a review found a HIGH.
  - Haiku full-suite runs: default (`low` is fine).
  - The main session's own reviews: the owner may raise the session's effort; nothing to set here.
- **Stop and wait for the owner** for: a decision that is the owner's, a test failing twice, `programs`/`rom-compare`/
  `rom-compare-video` no longer matching stock, FPGA feasibility unclear, anything that changes what a 2068 program sees beyond the
  plans. Write the question at the top of STATUS.md and in the log below, then go on with work that does not depend on it.

## Order
1. **Main-session chip changes** (touch rule: only the shown sprite pixel touches the picture; `$46` waits for the engine; `$66` wraps
   at 262; TV -> monitor in the specs). Commit, full suite on that commit, push it.
2. **Step G** (docs/STEP_G_PLAN.md, section 10 decisions). Builder runs G1, G2, then pauses.
   - Mid-step review (main session, Opus) **and** a Fable review of the new Z80 fast paths (register by register against the stock
     routines they replace; the `ends` pattern of the fresh F review L1). Findings to the builder.
   - Builder: fixes, G3, G3b, the fresh-review F0 items (M1 go bit, L1, L3; L4/L5 notes), G5 docs and speed.
   - End review (main session). Fixes. Full suite. Push.
3. **Demo remake** (docs/DEMOS_PLAN.md, its "Decided" section: demos load from `c:`, the lab sets it up). One Sonnet builder, parts
   0-7 straight through, committing each part. Main session: mid review after part 3, end review after part 7. **Look at every demo's
   screens** (memory: demos must show and explain). The owner's typed test: start each demo from the Demos panel as the owner would,
   in the browser (`tests/page.mjs`-style), and let it run untouched for 2,000+ frames (no report). Listings readable. Full suite. Push.
4. **FPGA follow-ups** (docs/FPGA_ARCHITECTURE.md): build only what needs no owner yes:
   - **A RAM slot counter in the simulator** (a measurement: counts display, sprite, engine and CPU slots per line; changes no
     behaviour), with a test and numbers for modes 1-6 at 1x-8x, written into FPGA_ARCHITECTURE.md.
   - **Needs the owner's yes, so write proposals only:** engine time charged in RAM accesses instead of pixels a second; charging the
     watch redraw. One short section each in FPGA_ARCHITECTURE.md, recommendation first.

## Pushing
- The full suite runs on exactly the commit that is pushed. While a builder has uncommitted work in the main checkout, run the suite
  in a worktree at that commit: `git worktree add --detach .claude/worktrees/<name> <sha>` (it must sit in `.claude/worktrees/`
  because tests read `../Leap-IDE`), run `node tests/run.mjs --all --jobs` there (Haiku agent), then `git push origin <sha>:basic-video`.
  Remove the worktree after. **Before the suite, copy the generated and fetched inputs a fresh checkout lacks:**
  `cp -r out/rom-disasm out/programs .claude/worktrees/<name>/out/` (without them scld2-modes, scld2-text64 and programs fail).
- A check that fails only under load is rerun alone before calling it a failure: seen tonight with `page` ("8x never freezes"),
  `ui-layout`/`ui-behaviour` (gave up after 5 minutes) and `storage-lab` (the Pi-bridge import/Delete); all passed alone.

## Housekeeping
- Stop finished agents (TaskStop). Look for orphaned test processes (`ps -eo pid,ppid,args`, parent `systemd --user`) and kill them by
  pid. **Never `pkill -f` with a pattern that also matches your own command line.**
- Commit only your own paths while a builder works (never `git add -A`/`commit -a`), and commit **by path**: `git commit -m ... -- <paths>`.
  A plain `git commit` also takes what the builder has staged (a7c99a5 took its `git rm` of three old tapes).
- Every STATUS line: V/I marks and "Not tried on a Pi 400."

## After a reset
1. Read this file's log (below), STATUS.md top, `git log --oneline -15`, `git status`, `git log origin/basic-video -1`.
2. Background agents of the old session are gone. Uncommitted builder work in the tree: run its tests; if they pass and it matches a
   part of the plan, commit it as that part; if not, `git stash` it (named) and restart that part with a new builder brief.
3. Carry on from the first item in the log that is not done. Add a log line for each thing finished.

## Log (newest last; one line each)
- 2026-12-04 night: runbook written. Step G builder on G1 (fast-numbers test committed 2c8f632). Plans committed: FPGA study
  (ab7c987), demos plan + decisions (9e85e1c, bdf2b35), fresh F review (0fe3930). Main-session chip changes tested, not yet committed.
- Chip changes committed (e5ce357), runbook (0a06b67); full suite on 0a06b67 running in .claude/worktrees/touch-check. Effort
  settings added (owner). G1 committed (4848853): `*sprite 0,i,50,0` 35,795 -> 22,828 T.
- G2 committed (913de5f): `*sprite 0,i,50,0` 15,583 T (4.4 ms), under a four-number LET. Mid review (main): no findings; builder goes on
  with G3, G3b, F0 items. Fable Z80 review (xhigh) running on a copy of 913de5f -> docs/STEP_G_Z80_REVIEW.md. **Demo remake note:** the
  Motion demo runs 2.7 -> 2.9 passes a second (builder, V); most of a pass is not `*` statements. Part 0 of the remake must profile a
  pass before promising ~12 a second; if 12 is out of reach, tell the owner the real figure.
- G3, G3b committed (2b8196c): `*sprite 0,i,50,0` 13,690 T (3.9 ms, the plan's target); `*touch` 10,264. Found by the builder: `*CAMERA`
  and `*FLIP` are two writes, so about 1 frame in 100 shows the new camera over the old picture when line 39 falls between them.
  **Question for the owner (not blocking):** close it in the chip (the offset latched with `$46`, so a flip carries its camera) or only in
  programs (do both just after a frame starts)? The demo remake closes it in its program either way.
- **Pushed 0a06b67** (touch rule, `$46` waits, `$66` wraps, monitor wording, plans and reviews): full suite 46 pass, then the 6 that
  failed (missing out/ inputs, load) passed alone; programs SAME, rom-compare and rom-compare-video same. Item 1 done.
- F fixes (a769c0b) and G5 (821e4c0) in; my end review of G3/G3b/M1/L1/L3: no findings. Fable Z80 review (e2ed068): 0 high, 1 medium
  (`room_sub` never fires: report 4 lost when nearly full), 4 low; fixes sent to the builder (one commit). Owner note: a report just after
  `*sprite` can drop that sprite change (step F's report rule), met more often now. Next: fixes, full suite, push G.
- Z80 review fixes in (81153e5): room check against RAMTOP, odd sign bytes to stock; fast-numbers 173 checks. Step G builder stopped.
  Full suite on 81153e5 running in .claude/worktrees/touch-check (Haiku). **Demo remake builder started** (Sonnet, default effort;
  pauses after part 3 for the main session's mid review).
- **Pushed step G (81153e5):** full suite 59 pass, 0 fail (rom-compare, rom-compare-video, programs SAME, bench). Item 2 done.
  Demo remake part 0 in (6673d81).
- Demo parts 1-3 in (73938e4). Mid review: Flip book plain (wire box on blue), a Files statement wraps, demos end on "9 STOP";
  fixes sent, builder goes on to parts 4-7 without a pause.
- Demo remake parts 4-7 in (e5f5b8e..3aa69ee); builder's full suite 62 pass. End review (main): every demo looked at (Bigger screens and
  Pi pins rendered by me): good. Two small fixes sent (Motion's GO SUB leak on restart; linter 31 letters for lower-screen lines).
  Then: suite on the exact commit in the worktree, push, then item 4 (FPGA slot counter).
- Demo fixes in (b82da4e: Motion no GO SUB leak, tested over 3 crashes; 31-letter lower-screen rule). Suite on b82da4e running in the
  worktree (Haiku). **Item 4 started:** slot-counter builder (Sonnet): counter + test + numbers, then the two proposals (write only).
- Item 4 built: slot counter (7b68eb0; off by default, a with/without test proves no change; 44 checks), proposals 8.1/8.2 (1293d2a,
  owner questions at the top of STATUS). Review (main): hooks are one null test each; no findings. Mode 6 at 8x: the engine gets 53% of
  its demand on the worst line at one slot a tick (study: 48%), 100% at two slots a tick. Next: push b82da4e after its suite, then
  the suite on the head and push it.
- Demo remake pushed (b82da4e; suite 60 pass, ui-layout/ui-behaviour passed alone). Suite on e293b2f (slot counter) running.
  **Owner, 2026-12-05: "yes to both" (8.1 A engine in slots, 8.2 A watch redraw charged).** Builder started (item 5): record the
  decision, build 8.1 then 8.2, update every moved figure, full suite. Then end review (main), push.
- Slot-counter suite (e293b2f): 62 of 63; demos-page failed under load twice (a second suite ran beside it), so e293b2f is not pushed
  alone. Engine timing in (7101c9f, e85898b, 3b73979); my review: the three answers (`$84` charged by shape reads, redraw busy kept and
  documented, a told pixel charged) are in, with tests. Builder's full suite runs on clean 3b73979; push that head if it passes
  (demos-page rerun alone when nothing else runs).
- **Pushed 3b73979** (slot counter, proposals, engine in slots, watch redraw charged): builder's full suite on clean 3b73979, 64 pass,
  0 fail (programs SAME, rom-compare, rom-compare-video, demos-page, engine-time 37, bench); Motion still 12 passes a second.
  **All runbook items done.**
