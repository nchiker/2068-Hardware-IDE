# Questions for the owner (FPGA)

Written 2026-12-19 by the Opus designer at the F2 decision point. **Questions 1, 1b and 2 were answered yes to the recommendations on 2026-12-19 (recorded in F-19).** No work tonight waits on
these answers (the trace compare, F3, does not depend on them; the board design, F5, does). The detail is `fpga/DECISIONS.md` F-19.

**Words used:** a *core* is a ready-made building block for the chip, written by someone else. A *licence* is the terms for using it.
*GPL-3* means share-alike: whatever is built with it must be published with its full source (you already allowed this for the FPGA build, D15).
*MIT* and *BSD* mean only "keep the author's notice". A *logic cell* is one small unit of the chip; it has about 14,400 usable, and the
machine is expected to leave 0 to 3,000 spare.

## Question 1: the parts list (please answer for the whole list)

| Part | What we would use | Licence it brings | What we write ourselves | Recommendation |
|---|---|---|---|---|
| Z80 processor | **T80**, a free Z80 core used in many retro machines. Last night it matched our own Z80 on 1.6 million tests in every way a program normally sees | BSD: keep the notice | One small bug fix, later, kept as a separate file: one rare instruction form changes the wrong register pair | **use it** |
| Memory controller (talks to the board's 8 MB memory chip) | **Our own**, grown from the memory tester we already built | MIT (ours) | The parts that share memory between the processor, picture and sprites (we write those in any case), about 300 to 500 lines | **ours**; NextNano's (GPL-3, which you allowed) stays as the fallback |
| Sound chip (the AY) | **JT49**, a free AY/YM sound core | GPL-3 | The glue to the 2068's sound ports | **use it** |
| Picture out (HDMI socket) | **Our own** picture encoder: the one already showing the test pattern on your monitor | MIT (ours) | Nothing new | **ours** |

- **If yes:** the machine is built from these. The finished chip file is GPL-3 (because of JT49) and is published with its source, as D15 says.
- **If no to a part:** say which. Z80 instead written by us: weeks of work to redo what T80 already passes. Memory controller from NextNano
  instead: less to write now, but its parts must be reworked to our clocks and our sharing scheme, and that part becomes GPL-3 too.
  Sound chip written by us: a few hundred lines, MIT, but not yet proven on any chip.
- **1b, a licence detail in T80.** Its newest fixes (2026) were made with AI help and came with no licence statement of their own. Our
  reading is that they fall under the file's BSD notice. If you would rather not rely on that, we use the version before those fixes.
  Cost: about 11,000 more test differences come back, mostly in flag bits (some programs see these), and we would fix them ourselves.
  **Recommendation: accept the reading and use the newest version.**

## Question 2: should sound come through the HDMI cable?

Today our picture output carries no sound, so the monitor's speakers stay silent.

- **Recommendation: not now.** Sound would come from the board itself (it has a small amplifier with speaker pins; a headphone or line
  socket could be added). This can be changed later without redoing anything else.
- **If yes:** we add the sound part of hdl-util/hdmi (MIT or Apache: keep the notice), about 550 to 1,500 logic cells (much of the spare),
  and one more monitor test. Risk: some monitors may refuse sound together with the machine's unusual picture timing; nobody has tried it.
- **If no:** no extra cost; the board's own sound output needs designing (small) before sound can be heard.

**How to answer:** for example "yes to the list, 1b yes, HDMI sound later", or name what you want changed.

## Question 3 (2026-12-20, reworded the same day after an audit of the SCLD 2 fit study, `fpga/SCLD2_FIT.md`): a larger board now, or measure first?

**Superseded:** the first version of this question said "the whole machine does not fit; buy a larger board (recommended A)". You challenged that (NextNano, a bigger machine, fits this chip). A second Opus audit found you were right that the numbers were too high. Details are in the study's section 11.
- It priced invented parts above NextNano's measured parts of the same job.
- It kept about 1,300 cells of developer report that a finished machine does not need.
- It costed the SD storage as a design you did not choose.
- It rounded its sums up.
- It also forgot the tape player Classic needs, which goes the other way.

**What we know now (estimates, not measured; the study marks every figure):**
- **The whole machine is at the edge of the Tang Nano 20K, not over it.** That is the three ROMs, Classic+\* in modes 1-6 with its demos, LeapNext with its sprites, pictures and files, SD storage, and tapes. It comes to about 14,600 logic cells with the developer report and about 13,300 without it, against about 13,000 to 14,400 usable. Whether it fits is unknown.
- **LeapNext's whole set fits** at the middle estimate (about 13,000 with storage and the report, 11,700 without).
- **SCLD 2 keeps the stock chip.** Mode 0, timing, border and interrupt are the stock SCLD's own circuits, so nothing is counted twice (study section 2.1).
- **One part decides it:** the drawing engine (1,100 to 2,400 cells, nothing measured is like it). Writing its core and building it alone in Gowin is a small job with no board, and it settles most of the question.
- Nothing about this blocks tonight's work. F7 to F11 fit the 20K.

**Update, the engine core is measured (2026-12-20, builder; `fpga/figures/engine-core.md`, section "Engine core alone" of `fpga/figures/budget-by-module.md`).** The drawing engine's core, built alone in Gowin (V), is over the 2,200-cell line the audit set: the middle for the whole release machine recomputed from it is over both ceilings (13,000 and 14,400), by thousands of cells. Only the engine core is measured; the rest of the machine is still the study's estimate. By the audit's own rule the next step is the larger board before Classic+\*'s stock-link stage (choice A), or a much smaller engine first (the engine's mover alone is 63% of the core; a microcoded or shared design has not been measured). F7 to F11 and LeapNext's set are not affected.

| Choice | Cost | What you get | What you give up |
|---|---|---|---|
| A. Buy a Sipeed Tang Console 60K with its SDRAM module now | about US$69 for the board, US$89 or more in bundles with the SDRAM module (launch prices; check Sipeed's store) | almost 3 times the logic (59,904 against 20,736), 118 memory blocks against 46, HDMI and microSD, the same Gowin tools; room for everything and the network | money that may not be needed; a few days of porting; its SDRAM module may be 16 bits wide, half the 20K's memory speed |
| B. Stay on the Tang Nano 20K whatever happens | nothing | LeapNext's set (fits at the middle); the rest if the engine comes in low | if the engine comes in high: Classic+\* modes 1-6 on the FPGA, or the network |
| **C. Measure first** (recommended) | nothing now | the engine core built alone, then SCLD 2's first stage on the 20K; the board is chosen on real figures | a port later if the figures come in high |

**Recommendation: C.** Keep the 20K. Build the engine core alone early, then SCLD 2's first stage. Under about 1,500 cells for the engine core, stay on the 20K. Over about 2,200, buy the Console 60K before Classic+\*'s stock-link stage. Buying it now as insurance is fine if you like, but these numbers do not require it.

**How to answer:** "A", "B" or "C".

## Question 4 (2026-12-20, from the Fable review `fpga/NEXTNANO_METHODS.md`): the engine's timing, and when to decide the board

**What the review found.** You were right again: NextNano is the bigger machine in fewer cells. It has no drawing engine (its processor and a small DMA do the drawing), and our engine was written in a wasteful shape: the simulator's sums copied into hardware side by side. The review recommends keeping the commands exactly as programs see them and rebuilding the engine as a small sequencer that runs the commands from a program in the chip's memory. Its size is an estimate (650 to 1,100 cells against the 4,348 measured), so two small builds check it before the rest is written. A third build measures how much of our own design this chip really holds. About a day of builder time, no board.

**4a. May the simulator's engine timing follow the hardware?** The engine's speed in the simulator is invented. Keeping to it exactly costs cells, and the hardware already misses it for points, lines and clipped work. If the simulator charges what the hardware does cheaply, programs see "busy" last a few microseconds longer or shorter than today; what is drawn does not change, and the board and the simulator agree better.
- **Yes (recommended):** the simulator follows, as `fpga/PLAN.md` section 8 already allows.
- **No:** the hardware keeps today's invented times; more cells, and lines may need their own adder.

**4b. Hold Question 3 (the larger board) until those builds are in?** By the audit's old rule the 4,348 figure says "buy the Console 60K". The review says that figure measures how the engine was written, not what it needs.
- **Yes (recommended):** decide after the ceiling build and the new engine's first build. If the new engine misses its line (1,200 cells), the choice is then the larger board, or this board with a Next-style machine (no engine; the ROMs draw, which changes what programs see).
- **No, buy now:** fine as insurance (about US$69 to US$89); the engine is rebuilt either way, since 4,348 cells with slow logic is poor on any chip.

**How to answer:** for example "4a yes, 4b yes".

## Owner answers, 2026-12-20 (morning): "Go with Opus's recommendations"
Recommendations from the Opus advice (read-only, 2026-12-20) accepted: publish a bitstream once the SD card path passes on the board (Classic only inside); try the SD card and look and listen in one sitting (owner does the card write, `tools/fpga-card.mjs`; Claude never writes a card); do not buy a larger board yet; keep LeapNext files in the public repo (bitstreams never carry them, F-57); simulator follows the hardware slowdowns D7/D9/D10 (4a); program ROM to 1,536 words built as 1,024 + 512; write the brief for LeapNext's commands 10, $81, $80, 11 (Engine 2 M4); settle the board question after M4's measured figure; start F9 with all defaults (ceiling stays 11,700, DMA screen bytes 24 ticks late, added memory not cleared at power-up); accept the three F7 defaults. Next: F9 builder, Engine 2 cleanup, M4 brief, M4 build (one Gowin build at a time).

## Owner answer, 2026-12-20 (later): if it will not fit
A second Fable review is approved, with design changes if needed, and any improvements found along the way are to be implemented. Trigger: a measured (V) figure that shows no fit (F-66). Still the owner's call: buying a larger board, and moving the DMA screen-byte delay off 24 ticks (D-F9-3).

## Owner answer, 2026-12-20 (afternoon): the ceiling
Raise the ceiling so F10 can start. New ceiling for builds: **12,500 logic cells** (was 11,700), block RAM 30 of 46 unchanged unless a brief says otherwise, slices at most 80%. F-66 still applies: fit claims need measured (V) figures, three-stamp medians. The engine (Engine 2 M4) is still to be measured; if it later shows no fit, the owner-approved second Fable review applies.

## Owner answer, 2026-12-20 (afternoon): 8x with waits (`fpga/F10_8X_PLAN.md`, F-103 to F-108)
8x with waits is wanted: it is still much faster than stock, so it is an improvement. **The simulator (`core/`) stays as it is; the difference is only noted** (the board's 8x runs about 5.5x stock with 2 wait ticks on every memory read; the lab's 8x does not wait). Record it as a D-item in `docs/ACCURACY.md`/`fpga/DECISIONS.md`, in the FPGA note and in `docs/PI_HARDWARE.md`. Tests at 8x compare the HDL with the F10 reference trace writer's wait rule (clockDiv), not with `core/`. Question B (waits on every read or only outer memory) was not answered: default is every read (the plan's recommendation) unless the owner says otherwise. Open: the plan said no 8x bitstream is published before `core/` follows; with `core/` staying, publishing an 8x bitstream needs the owner's say (the difference stated on the page).

## Owner answer, 2026-12-20 (afternoon): order of work, to learn the fit early
Yes: put the LeapNext commands (Engine 2 M4: commands 10, $81, $80, 11) and the first connected SCLD 2 stage ahead of F11, and perhaps ahead of F10's 8x part. **F11 is held until the connected SCLD 2 build is measured** (F-66: the first measurement that can say fit or no-fit: cells, block RAM and timing together). F10's 2x/4x (running) continues; the 8x part 9 is after F10's end review and does not start before the M4 brief is written. If the connected build shows no fit, the owner-approved second Fable review applies.

## Owner answer, 2026-12-20 (afternoon): 8x order
"Build in whatever order makes the most sense." Decision (orchestrator, following the F10 cached-8x plan's verdict): the fixed 2-tick 8x is F10 part 9; the cache (`fpga/F10_CACHED8X_PLAN.md`) is built later only if the JS model step C0 shows at least 15% fewer 8x frames and the connected SCLD 2 build shows room. The cache's block-RAM variant is not taken.

## F10 question 1 (2026-12-21 morning): 4x on the board (F-160; case: `fpga/F10_FABLE_REVIEW.md` 1 and 4)

**Where it stands.** 4x runs exactly like the simulator in every bench test, but on the Tang Nano 20K it misses timing by a little: 2 of 3 builds fail by 0.3 and 1.2 ns (measured). The rule allowed one fix; it cured the processor's side and failed on the gateway's doors. So tonight the board's top speed was set to **2x** (a request for 4x gives 2x). The cause is understood: the memory byte travels across the chip twice before the doors use it (83% of the delay is wire, measured).

**The question:** one small change is expected to fix it and changes nothing a program can see: the doors keep the raw byte and decode it a moment later, on the same tick as now. **Try it once (three builds, about 6 minutes, plus about one to two builder hours for the change and two new tests), or stay at 2x on this board?**

- **Recommended: try it.**
- **What it buys back:** 4x on the board, exact, no waits; and the planned 8x (about 5.5x stock, with 2 waits a read) uses this same path, so 8x stays possible on this board.
- **What it costs:** about 20 more registers and 0 to 10 logic cells (booked as 30); no effect at 1x or 2x. If it fails, 2x stays and nothing else is lost; there is no third try.
- **If you say no (or it fails):** the board stays at 2x. 8x and 4x then need a new plan that reads the byte one clock later, which means 4x with 1 wait, a speed the simulator does not have (a recorded difference); the review rates that worse than this fix.

**How to answer:** "try it" or "stay at 2x".

## Owner answer, 2026-12-21: F10 question 1, "yes, do the fix"

The owner answered in a live message: **"yes, do the fix"**, that is, try the doors fix once (the doors keep the raw memory byte and decode it a moment later, `fpga/F10_FABLE_REVIEW.md` 1.3) to bring exact 4x back on the board. Recorded as F-162 in `fpga/DECISIONS.md`: one try, three builds at top 4x. Pass: the board's top becomes 4x. Fail: the board stays at 2x as now, with no second try, and 4x and 8x go to the later replan with the owner told. It runs in F10 after the builder's part 6, before part 7.

## F10 question 2 (4x fix and the cell line)

**The question (yes or no):** raise F10's cell line from 11,970 to **12,150** so the board ships at **4x**, after Fable's small timing remedy and three passing builds on the merged tree? **No** means the board stays at 2x and the 4x branch waits for a later step.

### Opus advice, 4x and the cell line (2026-12-21, fresh Opus, read only)

Marks: V measured, C calculated from V, E estimate, I inference.

**Recommendation: yes.** Raise the line to 12,150, take Fable's remedy first, merge after F10 closes and before the connected stage's C4, and keep 8x on the table as its own step after the connected stage's fit build (C6).

**1. The line.** F-160 set 11,970 expecting the simpler doors fix (about +632 over F9, E). Fable's working fix costs more: 11,940 at 4x against 11,626 at 2x on the same base, about **+314 cells for 4x** (C from V medians). Parts 7 and 8 added about +127 at 2x (11,626 to 11,753, C), so the merged tree should land near **12,060 to 12,070** (E), about 100 over the line. Build noise is about 90 cells a build, and Fable's three stamps spread 377 (V). So a line at 12,100 could stop the step on noise alone. **12,150** (F10 +880 over F9's 11,270) covers the estimate plus one build's noise and stays 350 under the 12,500 ceiling. A merged median over 12,150 still stops for you.

**2. What 4x and 8x buy, and what they cost on the fit question.**
- **4x:** exact 4x, no waits, the same as the simulator, with no recorded difference. Cost about 314 cells (C) and about 1.5 to 1.9 points of slices (E, at 0.49 to 0.62 slices a cell). The three stamps were at 75.8 to 77.4% of slices (V), under 80%.
- **8x (part 9):** about 5.5x stock in typical code, with 2 waits on each read (I). Limit 150 cells, estimate 35 to 110 (E, F-107). It runs on the same read path, so it is only possible if 4x ships.
- **The connected stage (SCLD 2), restated on F10's end figure instead of part 3's 11,484:** at 2x about **14,850 cells, 83 to 87% of slices** (C/E); with 4x about **15,165, 85 to 89%** (E); with 4x and 8x about **15,315, 85 to 90%** (E). NextNano is 14,363 cells at 85% (V).
- **Grades:** grade A (at most 12,500 cells, 80% of slices) is already out of reach at 2x. All three cases sit in grade B (fits the chip, over the ceiling), which is the expected grade either way. Grade C becomes likely near 95% of slices (F-156, I). 4x uses about a quarter of the room left at the top of the range (1.9 of about 7.6 points, E). That is real but small; the engine and the stage's own parts decide the board, not 4x.
- **Bigger board:** 4x makes a Tang Console 60K at most slightly more likely (about 314 of the 15,000 or so cells, E). It can also be undone: `TOP` is one line in `ts_top.v`, the 2x form stays built and tested (`fpga-spd-top1`), and F-162 (4) already says a later build that fails a 4x path drops to 2x with no strike. **Suggested rule for C6:** if the fit build fails only on 4x paths, rebuild at `TOP=1` and grade that build. A 4x path alone does not count as grade C. That way 4x can never be the thing that forces a board purchase.

**3. The thin stamp (+0.074 ns).** It passes the rule (0 violations in every stamp, median +0.787, V). But the binding test is the three new builds on the merged tree, and there is **no second try**: a 4x failure there means 2x. Fable's remedy (about 3 to 6 lookup tables, E; it changes no value the machine uses, it only takes the job counter out of that chain) is cheap insurance, and Fable would build it first for 8x anyway. **Take the remedy first**, in the same rebase, tested by the one impacted run that the merge needs anyway. The remedy adds no extra test runs or builds.

**4. Merge plan and order.**
1. The F10 builder finishes the end review fixes (I1, I2, I3, M1) in `~/Projects/2068-Hardware-IDE-f10`, runs the impacted tests once, pushes; F10 closes on `main` at 2x, as it passed. Nobody touches that tree meanwhile.
2. One builder rebases `4x-wt` onto that `main`: `ts_top.v` takes `TOP = 2`, `tests/fpga-board.mjs` takes the 4x line; Fable's section 5 remedy goes in as its own commit.
3. One impacted run, once (`node tests/run.mjs --all --jobs N`). It must include part 7's 4x units, `fpga-spd-top1` and the boot bench at `TOP=2` (`SPEED.TXT` 4 and 8 give `$09` = 2).
4. Three builds at `TOP=2` (own stamp, `A1B2C3D4`, `11112222`), one at a time under the heavy lock, never alongside a connected-stage build.
5. Verdict, read as F-162 reads it: median worst setup at least 0.3 ns, 0 setup and 0 hold violations in every stamp, slices at most 80%, median cells at most 12,150. **Pass:** push, board top 4x, the F10 row at `TOP=2` and a new decision row, docs (4x timing-clean on the 20K, V; not tried on a Pi 400), one board check at 4x. **Fail:** the board stays at 2x, no further try, and 4x and 8x go to the replan.
6. **Then the connected stage's C4**, using that row as its base. C4 to C6 edit `ts_sdram_port`, the file Fable's fix rewrites, so merging after C4 starts would mean conflicts and building the fit twice.
7. **8x (part 9)** as its own step **after C6's grade**, with its 150 cells shown in C6's projection. If C6 is grade B, build it; if C6 is grade C, it waits for the Fable review that grade C triggers.

**Time (I):** about one to two builder hours for the rebase and remedy, one impacted run, about 6 minutes for three builds. C4 starts that much later.

**How to answer:** "yes" (line 12,150, remedy first, 4x) or "no" (stay at 2x).

### F10 question 2: owner's answer (2026-12-21, live)
Yes: raise F10's cell line from 11,970 to 12,150 and ship 4x (TOP=2), with Fable's small remedy for the 0.074 ns stamp done first. Fail on the merged tree: the board stays at 2x, no further try.

### Standing owner instruction (2026-12-21, live)
If the merged 4x build fails (F-164), the owner wants a complete explanation of why the lessons from NextNano were not used, and a plan to get 4x back in the build. Written by a fresh Opus (Fable if its review makes a case), as fpga/F10_4X_NEXTNANO.md, read from the NextNano source (clone into the scratchpad, GPL-3 allowed, credit in CREDITS.md), with the wait-tick scheme costed against the JS-equal rule, before C4 starts.

## Answered 2026-12-22 (owner)
- **May the CPU wait for memory above 1x? Yes.** 1x stays exact. With the 128-byte buffer (F-181).
- **Storage chip? No.** The board's own SD slot (F-182). One helper board for USB keyboard and Wi-Fi (F-183).
- **These are closed** (F-184), and every change is reported to LeapNext (F-185).
