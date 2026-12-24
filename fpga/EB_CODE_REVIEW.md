# Step EB: code and design review (fresh Opus, 2026-12-24)

Reviewed: `git diff main...eb-wt` (7 commits, to 8f0b3bd), the engine's client, port and controller in full, the brief, the figures and the raw outputs in `out/`.
No bench or test was run by this review: nothing that passed was repeated, and no suspected fault needed one. **Proven** = follows from the code or from an output file named here. **Suspected** = not shown.

## Verdict
**No fault found in the RTL. It may merge after findings 1 to 3 are fixed.** They are in the measuring script and the records; no RTL changes, so no test and no Gowin build has to run again (only the 1x part of the measuring script).

## Decision: the 1x rows over 1.05
**Change the script to a prompt hold for the limited 1x rows, and record the late-hold figures as a known difference (SC4). No RTL fix. The limit stays 1.05.**

| Why | |
|---|---|
| The limit is for a held CPU | Brief 7.2 says "1x held". For the first 1,470 ticks or so of these commands the CPU is not held: the interpreter is still on its way to the `$55` read. That stretch is the case "1x, CPU running", which the brief prints without a limit |
| The cause is shown | `out/fpga/scld2m/run/shapes-tight.json`: with a prompt hold the same 11 rows are 0.62 to 1.04; the worst of all 34 limited rows (modes 3 and 4) is 1.04. Modes 1 and 2 already pass with the late hold (worst 1.047) |
| No owner rule is broken | "1x is exactly the stock machine" is about stock programs: they send no engine job, and the job length and slots are unchanged. Drawing commands are not stock. Above 1x the rows pass |
| It is still real | A program that starts a short copy and reaches its next waiting access late does see it: about 1,100 ticks (39 microseconds) on a 4,258-tick copy. So it is written down, not hidden by the script |
| Why no fix now | The cure is more engine jobs at 1x while the CPU runs: R2's second slot and R3a's display bursts, both planned. Holding the CPU earlier would make programs see another machine (brief 8) |

How:
1. In `scroll-mode4.mjs`, at 1x only, the limited rows use the prompt hold (the `$55` read about 26 T-states after the command). Commit that code: today the claim rests on a temporary interpreter nobody can run again.
2. Keep the present late-hold rows at 1x, printed with their ratio, **no limit**, labelled "1x, held about 1,470 ticks after the command".
3. 2x, 4x and 8x stay as they are; do not run them again. Run `node fpga/figures/src/scroll-mode4.mjs 1` once, all four modes.
4. Keep the new interpreter code out of `fpga/sim/trace/`: many tests list that folder, and an edit there makes them all run again.

## Findings, ranked
| # | Weight | Mark | Where | What | Fix |
|---|---|---|---|---|---|
| 1 | Medium | Proven | `docs/LEAPNEXT_CHANGES.md:25` (row 16) | **"up to about a quarter longer" is not an upper bound.** 1.26 was measured for one delay (184 T-states). A later hold or a `$52` poll is slower: the polled scroll is 2.07 times the lab, and short copies with a poll were never measured. The row also leaves out rows under 8 words, which the brief expects to be slower at every speed. "86,000 to 98,000" should be "86,000 to 100,000": `shapes.json` has 98,795 (4x) and 99,717 (1x). The "sent" column is empty | Reword: "was 1.26 times in the one case measured (hold about 1,470 ticks after the command); longer with a later hold or a poll". Add rows under 8 words. Send the row to LeapNext at the merge, then fill the column |
| 2 | Medium | Proven | `fpga/figures/src/scroll-mode4.mjs:26,92,115` | The script exits 1, and calls rows "held" whose first third is not held | The decision above |
| 3 | Medium | Proven | `docs/ACCURACY.md:165`, `docs/PI_HARDWARE.md:178`, `fpga/DECISIONS.md:198` | **SC3 and SC4 are out of date.** The first two still give SC4 by an old board figure (32 boxes, 26 frames against 8) and SC3 without the read lines. F-203 has SC4 as "at 1x while the CPU polls" | SC4: "slower than the pace for letters, rows under 8 words, and at 1x until the CPU is held". SC3: add "an engine read may come from a line of 16 bytes read earlier in the same command". Mark both bench only |
| 4 | Low | Proven | `scroll-mode4.mjs:80-88` | Brief 7.2 asks for rows under 8 words, printed without a limit. The script has none, so F-203's words about them are an estimate | Add copies of 1, 2 and 4 words a row, or mark the words E |
| 5 | Low | Proven (code), suspected (gap) | `ts_sdram_port.v:238` | `burst0`'s `!d_pend` and `!rsel` have no planted fault, and the DMA scenarios run boxes, so no unit was found that has burst **reads** beside DMA jobs. The code is right: a DMA job has `d_pend` high at its go, and a refresh ignores the burst flag | Not before the merge. When R3a touches this line, run one DMA scenario with a copy in place of the box |
| 6 | Low | Suspected (gap) | `fpga/sim/board/ebuf_bench.cpp:177,199` | The bench idles 16 ticks or more between commands, so a line fetched before a CPU write and arriving after the next `start` is probably never tried. By reading, the design is right: `start` clears `tv`, the late arrival sets only `here`, and the next fetch clears `here` when it is sent | Optional: now and then start the next command with no idle time |
| 7 | Low | Proven | `scld2_ebuf.v:12` | The comment still says "estimate, not built". The release build is 568 logic cells over W3's; the brief's estimate was 250 to 400 | Put the measured figure in at the next edit of the file. Not now: a comment edit would make its tests run again |

## Checked and found right
| | |
|---|---|
| Burst at the pins | ACTIVE after clock 1, READ or WRITE after 4, 5, 6, 7, auto-precharge on the last only (`ts_sdram.v:87-91`). Write to the next ACTIVE: tWR 3 + tRP 3, 0 spare on our nominal counts, 1 clock over the comparable chips' figure |
| Capture | Words in `rdata` after clocks 9 to 12. The fourth is written at clock 13, after the next go; `rb_h` still holds the old half then (`ts_sdram_port.v:301`). `er_t` toggles on that same edge, so the machine side never looks too early |
| Write line reuse | The port has read the last word by clock 6 after the go; the buffer can write that line again at clock 9 at the earliest |
| Arbitration | Order, job length and slots unchanged at every speed. The fast CPU read cannot carry the burst flag |
| Order of reads and writes | A fetch waits for J, the open line and unsent closed lines; a write after the fetch clears that word's `ok`; J's bytes are laid over a hit. No case found that gives an old word or a standstill |
| CPU and DMA writes | `start` empties the read lines. `m_idle` rises only when the last write has been taken, so a later CPU access follows it |
| 1x stock | Mode 0 starts no command, so no engine job. The stock units passed |
| Reset by `mem_forget` (one tick) | It could leave an old fetch's answer to be taken for a new one, but cannot in practice: the reset gives mode 0, and a command must wait for a mode write and its 3,072-clock record clear |
| Planted faults | All 11 found, by the check meant for them (`out/tests/fpga-ebuf-plants.log`) |
| Release build | The built `scld2_ebuf.v`, `ts_sdram.v` and `ts_sdram_port.v` equal the branch. Worst path 0.566 ns: `idle_r` through `slot1`, `go` to `jc`, a path from before EB, not the burst. W3 had 1.554 ns, so R5 and R3 start with less room there |

## Not known
- READ or WRITE on 4 clocks in a row has never run on the real chip. `sd_model` checks tRCD, tRAS, tWR and tRP, not two drivers on the data pins. The board session is the first proof: run a mode 4 scroll and compare video memory.
- Each shape was timed once, at one place in the picture. At 1x the ratio depends on that place, and the worst passing rows have 1% to spare.
- 8x with a CPU that is busy in memory was not measured (brief 10).
- Not tried on a Pi 400 (no change there).
