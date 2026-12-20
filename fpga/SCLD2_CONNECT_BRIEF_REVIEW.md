# SCLD 2 connected stage (C): brief review (before the Sonnet builder starts)

Fresh Opus reviewer, 2026-12-20. I read `fpga/SCLD2_CONNECT_BRIEF.md` and F-140 to F-149 (commit c43d795) against:
- `docs/RUNBOOK_FPGA_ADVANCED.md` (sections 5 and 7), `docs/OWNER_QUESTIONS.md` (the owner's answers of 2026-12-20), F-66, F-79,
  F-92, F-93, F-102 to F-108, F-120 to F-127, `fpga/ENGINE2_M4_BRIEF.md` 4.
- `fpga/NEXTNANO_METHODS.md`, `fpga/figures/nextnano.md`, `fpga/figures/budget-by-module.md` (F9, M0, M3b rows), `fpga/SCLD2_FIT.md`.
- `core/scld2.js` (`MODES`, `defaultColour`, `paintLine`, `areaLines`, `setMode`, `reset`, `read`/`write`), `core/bus.js` `stall`,
  `core/mapper.js`, `core/hwregs.js`, `core/doors.js`, `core/config.js`, `core/dma.js`; `docs/SCLD2_REGISTERS.md` "General rules".
- RTL (read only): `scld2_front.v`, `ts_machine.v` ports, `ts_contend.v`, `ts_irq.v`, `ts_doubler.v`, `ts_sdram_port.v` header;
  `demos/scld2-colours.asm`, `probes/build.mjs`.

Marks: V read in the file named, C argued from it, I opinion or memory. Nothing was built or run; the board was not touched;
`core/` was not edited.

**Verdict: the brief is sound in scope and method. Four blockers are fixed in the brief in this commit (F-141, F-144, F-146,
F-147 and F-148 amended). Three items (O1-O3) are the designer's, and only C4 waits for them. The builder may start C1-C3 when
runbook 7's gate is met (M4-1's frozen port list on `main` and one builder idle); today M4 has not started, so that is later.**

## 1. What holds
- **Chip and comparison figures (V, `fpga/figures/nextnano.md`):** GW2AR-18, 20,736 logic cells, 10,368 slices (CLS), 46 block
  RAM; NextNano 14,363 cells, 8,794 slices (85%), 36 block RAM; M0 14,544 at 86% slices, 29 block RAM; F9 11,270 median, 7,597
  slices, 30 block RAM.
- **The cell arithmetic** (C): 11,270 + 280-570 = 11,550-11,840; + 2,180-2,480 + 375-760 = 14,105-15,080. Module estimates sum to
  375-760; limits 900 against the skeleton's 850 (F-79: the total binds). Estimates are marked I throughout; nothing claims V
  that is not.
- **Spec facts (V, `core/scld2.js`):** `$40` 2, `$44` 6, `$49` 64, `$48` 0-58 (`HIGHEST_WINDOW_BASE`), part bit 1, line bytes
  128/256/256/512, the high half-byte on the left, `defaultColour`, `$66` holding `$67`, no stepping of the pair's select
  (`hwregs.js`). `areaLines` (176) matters only for the offset and sprites; with offset 0 all 192 lines come from memory, as the
  display design assumes.
- **A minimal, honest picture:** section 1 lists what is in and, in its NOT list, what is left out and what each costs later.
  Section 1 now also names the DMA's video place, `$47` = 1, the video ROM and F-58's LeapNext clause (review).
- **Early parts use new files only** (C1-C3: `fpga/rtl/scld2/scld2_{disp,regs,rec,conn}.v`, `fpga/sim/scld2c/`,
  `tests/fpga-scld2c.mjs`, the figures script), plus added lines in the three shared files; module-alone synthesis under the heavy
  lock is not a machine build. The worktree, `out/` copies, `--jobs 3`, push and conflict rules match runbook 7.
- **Gating of shared files:** C4 onward waits until F10 and M4 are closed and on `main` and the M4 worktree is removed; the fit
  build is the first whole-machine build and includes F10.
- **Bandwidth** (C): 224 slots a line, about 10.7 refreshes (SCLD2_FIT, V on the board), mode 4's 128 words, about 85 left for the
  engine; SC4 follows from it.

## 2. Blockers (fixed in this commit)
- **B1. The fit rule misread the owner's approval of the second Fable review.** The brief stopped on the owner's step ceilings
  (12,500 cells, 80% slices, block RAM 30) and called that the Fable case. The owner's rules are two different ones:
  - The ceilings mean "past any of them no further feature step starts" (owner, 2026-12-20). The owner did not call them chip limits.
  - The Fable review is approved for "a measured (V) figure that shows no fit".
  - F-93 (4) and (6) already ruled this way for 11,700: "a trigger only when a build fails to place or a measured figure shows the
    total cannot fit".
  - With the estimate at 14,100-15,100 cells, the old rule would have started the Fable review on a build that fits the chip.
  - **Fix: a graded rule (section 6, F-148).**
    - **A. Fit with margin:** under every ceiling.
    - **B. Fits the chip, over a step ceiling:** places and meets timing, block RAM ≤ 46. C7 and C8 run. There is no Fable review;
      the next feature step waits for the owner.
    - **C. No fit, measured:** two or three stamps fail to place or route, the design does not map, or timing fails after
      runbook 5's one Opus change. This is the only Fable trigger.
  - Every outcome reports the projection (V + I) against the chip.
  - A B whose projection is over the chip goes to the owner with the recommendation to run the Fable review. It does not start it,
    because its remainder is I (F-66).
- **B2. Name trap.** Until M4's cleanup, `scld2_engine` is the **old** 4,348-cell engine. M4's joined engine is `scld2_e2_top`
  (F-124). The brief said "`scld2_engine` (M4's)". Followed literally, C2 and C3 would compile the old engine, and a fit figure
  could include it. Fixed in sections 0 and 3.5. Also, C0 (the cleanup, if M4 did not do it) deletes files in M4's folder and edits
  `tests/run.mjs`, so it now runs at the merge point, not "first".
- **B3. The start-up door resets the SCLD 2 in JS, and the brief did not say so.**
  - What JS does (V, `core/config.js` 139, 144; `core/hwregs.js` 72; `core/scld2.js` 1068-1080): `NEW` (`$0D31`) runs `ports.reset()`,
    which resets every part, the SCLD 2 included. That sets mode 0 (records cleared, window sweep), reloads the palette, and sets
    `$65` to 0, `$48` to 0 and the entry and part to 0.
  - The brief ran the palette loader at machine reset only, "before any program can run".
  - **Fix (3.1, 3.3):** the machine reset or F8's door strobe resets the SCLD 2 side, and `$42`/`$43` wait while the loader runs.
    Planted fault DOORRST is added in C4.
- **B4. The demos cannot reach the registers with Classic alone.** The register pair answers only with `gw_on` and banks loaded
  (F-74). C5 and C7 now run with Classic+\* loaded. C7 gains F-58's items: Classic+\*'s F9 board checks, and LeapNext's images
  still load. The JS reference for C5 is now named: the F10 fit with the SCLD 2 part, as F-81 did for F9.

## 3. Smaller fixes made in the brief
- 3.2, F-141: "video bank `$48 + k`" used the register's *number* (literally `$90000` + ...). It now says `wb + k`, with `wb` the
  value of register `$48`.
- 3.3, F-146: **the palette is likely 2 block RAMs, not 1** (I: Gowin's BSRAM guide, from memory).
  - The GW2A's true dual-port mode is at most 18 bits a port. Only semi-dual-port reaches 36 bits, and it has one write port and
    one read port.
  - A 24-bit pixel read beside a machine-side read and write for `$43` is two blocks, unless the designer finds another read path
    for `$43`.
  - So block RAM is 38 → **39** (I), and the stage adds 9 (8 if the palette fits in 1). C1's module-alone synthesis shows which.
- 3.4: the record clear is 3,072 / 8 = **384** T-states, not 435.
- Section 4: the skeleton's flops sum to **206**, not 204.
- Section 5: slices at 0.61-0.67 slices a cell give **83-98%**, not 85-94%. The top of that range is near what places at all, so
  outcome C is a real possibility, not only "over the ceilings". The 47.7 MHz is M3b's engine alone.
- 3.1: `bank_in` is tied 0 (the video ROM is not in this stage). `$66` is read at the JS device tick.
- Section 8: SC1 now says that JS's clock may stay off the 8-tick grid after a wait, so later events can be up to 7 ticks apart
  (results are compared, not timing). Two differences are added: SC6 (the DMA's video place is not fitted) and SC7 (`$47` = 1
  records).
- Section 9: added to the shared-file list:
  - `ts_contend` and `ts_irq` (the wait; F10 rewrites both)
  - `ts_video`, `ts_gateway`/`ts_doors`
  - `fpga/sim/board/*`
  - `fpga/build/build.mjs`
- Section 0: `probes/build.mjs` (one word in `DEMOS`) and the C8 docs are now in the edit list. Before this, the demo build would
  have been "an edit outside the list", which is a stop.
- C2: commands 10, `$80` and `$81` are M4's later parts. The full script runs only once they are on `main`.

## 4. Recommendations on the three questions
1. **The fit rule:** graded, as in B1. The step ceilings decide whether the next feature step starts. The chip's limits (place,
   route, block RAM 46, slack 0.3 ns with 0 violations) decide fit. **Only outcome C (a measured no-fit) triggers the Fable
   review.** NextNano's 85% and M0's 86% are precedents that such a fill places. They are not limits.
2. **Block RAM line 30 → 40 for this stage:** yes. The owner's own answer says "unless a brief says otherwise", so the brief now
   sets 40 and tells the owner. Under the graded rule the value only separates A from B, and neither is a no-fit.
3. **The fit build before F10's 8x part 9:** yes, with part 9 starting **after C7's board checks**, not straight after C6. Then no
   HDL change is in flight while the C6 build is on the board, and after outcome C part 9 waits for the Fable result.
   - Part 9 is ≤ 150 cells and 0 block RAM (I).
   - Its fallbacks (W = 3, then no 8x) remove its new paths, so it cannot turn a fit into a no-fit except by those cells. The C
     report adds them as I.
   - The owner delegated this order on 2026-12-20, so it is no longer an owner question.

## 5. Open items for the designer (before C4; C1-C3 do not wait)
- **O1. Where the wait holds the CPU.** F9's DMA hold withholds the edge *after* R3, when T80 has already taken the I/O byte.
  `$55` and `$57` reads wait while the engine is busy (V `scld2_front.v` `wait_busy`), and they must return the byte of the
  `cpu_ack` clock. So the hold must stretch the I/O cycle before the take, with `ts_irq`'s pause over the same window. Name the
  edge and the signal once F10's tick-based `ts_contend`/`ts_irq` (F-96) is on `main`. C2's CPU model holds until `cpu_ack`, which
  is the front's contract.
- **O2. The DMA and `slot_want`.** F9's movers drop their phase-0 read whenever `slot_want` is high. Say whether display and engine
  requests raise it. If they do, a DMA go in modes 1-4 may land late against JS. If they do not, the DMA's job can take the slot
  and cause late lines. A C4 bench scenario is added (a DMA go in mode 4 with the engine filling).
- **O3. Engine work in mode 0 above 1x.** JS draws in mode 0 (mode 1's shape), and above 1x F10 leaves non-CPU jobs few slots.
  Either "mode ≠ 0 **or** engine busy forces 1x", or measure the mode-0 rate at 2x and 4x and show that a command always ends.

## 6. Not re-checked
- M4's internals and its estimates (taken from F-123).
- The F10 fit's present state (F10 is running).
- The slot arithmetic beyond the per-line totals.
- Whether the doubler's 2K x 9 infers as one block (2K x 9 is a listed BSRAM shape, I; C3 measures it).
