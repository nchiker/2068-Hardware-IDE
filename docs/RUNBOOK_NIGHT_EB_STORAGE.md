# Night runbook, 2026-12-23: finish step EB, start storage

**Approved by the owner 2026-12-23 ("yes"), including a fresh Opus for reviews and design questions.** Rules: `docs/HANDOFF_FPGA_RUN.md`, "Rules that hold".

## Order
1. **EB finishes** (builder running since 19:16, worktree `~/Projects/2068-Hardware-IDE-eb`, branch `eb-wt`): impacted tests, release build, scroll figures.
2. **Opus end review of EB** (fresh, `fpga/EB_CODE_REVIEW.md`), findings fixed by a Sonnet builder, affected tests run once.
3. **EB merged and pushed**; `docs/LEAPNEXT_CHANGES.md` row 16 updated and LeapNext told; STATUS line.
4. **EB board checks that need no eyes:** load the debug build into RAM, report (CLOCK OK, CRC), typed line and screen dump, a tape load, the 1,000-PRINT program in MODE 4 at 4x and 8x. The frame counts and the monitor check wait for the owner.
5. **Storage** (`fpga/STORAGE_BRIEF.md` section 13), one Sonnet builder, as far as it gets: S0 (shared card routines, JS bench), S1 (card write check: **code and models only**), S2 (the hidden entry, stub program, release build), then S3 and S4 in simulation. Opus mid review after S4 if reached. Each part committed and pushed when its tests pass.

## Speed-up (owner: "anyway to speed this up?", 23:47)
The storage builder runs beside EB from the start, in worktree `~/Projects/2068-Hardware-IDE-store` (branch `store-wt`), stopping before the Opus mid review. EB test runs use 5 jobs. Heavy commands stay one at a time under `out/.heavy.lock`. After EB merges, `store-wt` is rebased on main before its merge (both may touch the SDRAM port).

## Also tonight (owner, late 2026-12-23)
LeapNext is finishing up: the remaining SCLD 2 items should reach the board as soon as possible. **Storage continues** (owner: "no, we need storage, so continue"). SCLD 2 items run beside it after EB, in the order of `fpga/LEAPNEXT_WINDOWS_ANSWER.md` (a fresh Opus is writing it) matched to LeapNext's ranking; one Sonnet builder per step, Opus end reviews; heavy runs one at a time.

## Builders after the order was settled (00:08 local)
Order: `fpga/LEAPNEXT_WINDOWS_ANSWER.md`. Running: EB (`eb-wt`), storage (`store-wt`), R5 windows and the `$83`/`$84` zeros (`r5-wt`), R3a then R2 sprites (`r3-wt`); the last two branch from `eb-wt`. Merge order: EB, R5, R3a, R2; storage when its review passes. Each gets an Opus end review before merging.
**For the owner in the morning (followed meanwhile, affects only later steps):** the new order replaces F-185 (and G before RE against F-192, F-202); R4 comes last, so Classic BASIC gets no new picture modes on the board until then; two SCLD 2 builders beside storage.

## Not tonight
- **The card in the Tang may be used for S1** (owner, 2026-12-23: "I accept everything on the tang card could be lost, all the files there are ones you put there"). This replaces "not the card with the ROM sets" for that card only. The board run still needs `WRITE.TST` copied onto it on a computer first, by the owner's hand (morning); the pull-out and reset-button tests need the owner too. Nothing writes to it before the card-write code passes its models with every planted fault.
- No new public download. No board flash writes. No Fable.
- Nothing that changes stock behaviour at 1x.

## Stop and leave a note for the morning
A test fails twice; `programs` or `rom-compare` no longer matches stock; release timing under 0.3 ns after normal fixes and an Opus page in `fpga/stuck/`; a memory cap kills a command; the chip is full. Other work that does not depend on the stopped item goes on.

## Sharing the computer
LeapNext runs its own work. One heavy command at a time on this side, 3 jobs, `MemoryMax=6G`. Check every 10 minutes for hangs and lock waits.

## Morning report
What merged, what stopped and why, figures marked measured or estimated, what needs the owner (monitor check of EB, the SD card for S1).

## Handoff (if this session is lost)
Read this file, then `docs/HANDOFF_FPGA_RUN.md` and the end of `docs/STATUS.md`.
- EB: `git log main..eb-wt` in the worktree shows what is written; unmerged and unpushed until step 3. Test results in the worktree's `out/tests/`.
- The board holds the debug build of `5f6c272` (the published download) unless step 4 has run.
- `main` holds the site changes of this evening (download `ts2068-fpga-5f6c272.fs`, setup steps). Open question to the owner: a ready-made Pico firmware file on the page.
- Lost key at 8x: told to LeapNext, not proven.
- `Pico/`, `fpga/boards/cdsCarrier.pdf`, `fpga/pics/Boards.jpg` are not ours to commit.
