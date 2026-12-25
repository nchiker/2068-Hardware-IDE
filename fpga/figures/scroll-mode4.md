# The text scroll in SCLD 2 mode 4, on the machine bench (2026-12-23)

Ours (MIT). Marks: **V** measured here (Verilator), **C** arithmetic on V figures, **I** inferred, not measured. Nothing was changed in `core/` or the RTL. Not run on a board, not tried on a Pi 400.
Script: `fpga/figures/src/scroll-mode4.mjs` (`node fpga/figures/src/scroll-mode4.mjs`; figures also in `out/fpga/scld2m/run/scroll-mode4.json`, the last run only). Bench: the machine with the SCLD 2 joined and W2's port, this branch.

**Question (board session, 2026-12-23):** LeapNext, `MODE 4`, 1,000 times `PRINT i;" LEAPNEXT ";` takes 251 frames at 4x on the board and 178 in the lab.

## What LeapNext does (read in its source)
- `B4_SCROLL` (`src/banks/bank4-text.asm`): sets the window colours, waits until idle, parameter 13 = 1, command 2, and returns without waiting. No shadow copy in modes 3-6.
- In mode 4 the letters go through the wide print path (`B5_CELL`, `src/banks/bank5-modes.asm`), which starts with the same not-busy loop on `$52` as `TXT_CELL`: the letter after a scroll polls for the whole scroll.

The bench program does the same registers: command 2 on window 0 (the whole 64 x 24 screen), command 10 with all its parameters; its polling loop is `in a,($2F) / and $80 / jr nz` (LeapNext: `rlca / jr c`). "Held" is the same program with a read of `$55` in place of the loop (the SCLD 2 wait, F-166).

## Engine busy time, in machine ticks (28.224 MHz; 469,504 a frame)
| | 1x polled | 1x held | 2x polled | 2x held | 4x polled | 4x held | lab |
|---|---|---|---|---|---|---|---|
| **Scroll** (mean of 3) | 1,211,703 | 334,432 | 319,336 | 319,996 | 316,691 | 318,445 | **194,053** |
| Ratio to the lab | 6.24 | 1.72 | 1.65 | 1.65 | 1.63 | 1.64 | 1 |
| In ms | 42.9 | 11.8 | 11.3 | 11.3 | 11.2 | 11.3 | 6.9 |
| One letter (mean of 3) | 1,102 | 684 | 148 | 175 | 264 | 239 | 65 |
| A letter in a row of 64 | 670 | 846 | 186 | 175 | 505 | 212 | 65 |

All V, 0 late lines in every run. The lab's charge is `core/scld2.js`'s busy time for the same commands (14 million slots a second; a scroll is 96,256 slots). A scroll's runs differ by up to about 20% at 1x polled and 8% otherwise (where it starts in the picture). The 1x figures for a single letter are from three samples and vary with the picture.

## How 251 and 178 frames add up (C, I)
- The program prints 12,893 characters: 202 lines of 64, so **178 scrolls** if the output starts on the top line, up to 201 if it starts lower. Which, was not recorded.
- At 4x a scroll takes 316,691 - 194,053 = 122,638 ticks (4.3 ms, 0.26 frames) longer than in the lab. **178 to 201 scrolls: 46 to 52 frames of the 73.**
- Letters: at 4x the engine draws one in 6 to 18 microseconds, and BASIC takes longer than that between two letters (I), so they should add little. If every one of them were waited for in full it would be 12,893 x 200 ticks = 5 frames at the most.
- CPU memory waits at 4x without the 128-byte buffer: the W2 design study puts 4x at 3.86-3.95x (`MEMORY_WAIT_DESIGN.md`), 1-3%: 2 to 5 frames (I).
- **Not explained: about 11 to 25 frames.** LeapNext itself was not run on this bench.

The 1x pair seen before (789 and 493, a slightly different program): a polled scroll at 1x costs 2.2 frames more than the lab's, so the 296 frames would be about 137 scrolls. The size fits; the program differs, so it is not a check.

## What would help
- **The scroll is the main cause at every speed** (V).
- **LeapNext waiting in the held way instead of polling: nothing at 2x and 4x** (317 to 320 thousand ticks either way). **At 1x it is 3.6 times faster** (1,212 to 334 thousand): a polling CPU at 1x leaves the engine few memory jobs (SC4). It would cost LeapNext a `$55` read after the command; what a 12 ms hold does to its interrupts and sound was not looked at.
- **R3's display bursts: little, by these figures.** At 2x and 4x the engine already gets the free clocks, and a held 1x scroll is about as fast as those. Bursts for the display would give back only the share the display takes, estimated at about 15% of the clocks in mode 4 (I): a scroll of about 270 thousand ticks, still 1.4 times the lab's. This changes the earlier guess that R3 is the cure.
- **What is left is the engine's path to memory**: measured below.

## Where the ticks of a scroll go (V, second run, the same day)
Counters on every SDRAM clock while the engine runs, in a copy of the tree (`fpga/figures/src/scroll-mode4-probe.v`; no RTL changed here). Every clock goes to one state, that of the oldest job not yet done, so the states add up to the engine's busy time exactly; the scrolls take the same ticks as without the counters. Means of the three scrolls.

**The jobs.** 48,312 a scroll, **all of 32 bits** (none of 16): 23,736 reads (129 a pixel row: the 128 words copied and one more; 184 rows) and 24,576 writes (23,552 copied, 1,024 cleared). The lab's 96,256 slots are 16-bit halves. (The "49,152 words, 6.5 ticks each" of the first version of this page was the job count taken for words: it is about 6.5 ticks a job, **13.4 ticks a word copied**.)

**Ticks per job**, and the sum over a scroll:

| State | 1x held: read | write | scroll | 4x polled: read | write | scroll |
|---|---|---|---|---|---|---|
| Waiting for the engine core's request | 0.06 | 0.91 | 23,800 | 0.06 | 0.91 | 23,800 |
| Request on its way: core to the join register to the port | 1.51 | 1.98 | 84,400 | 1.51 | 1.98 | 84,400 |
| Port registering it, waiting for a slot | 0.02 | 0.25 | 6,500 | 0 | 0.23 | 5,800 |
| Controller still busy with the engine's previous command | 1.23 | 0.05 | 30,500 | 1.23 | 0.05 | 30,500 |
| Waiting for a display job | 1.13 | 1.38 | 60,700 | 0.23 | 1.62 | 45,200 |
| Waiting for a refresh | 0.11 | 0.04 | 3,600 | 0 | 0.08 | 2,100 |
| Waiting for the CPU | 0 | 0 | 100 | 0 | 0 | 0 |
| SDRAM command (go, and for a read up to its data) | 2.75 | 0.25 | 71,400 | 2.75 | 0.25 | 71,400 |
| The way back to the core | 2.25 | 0 | 53,400 | 2.25 | 0 | 53,400 |
| **Sum** | **9.06** | **4.86** | **334,400** | **8.03** | **5.12** | **316,700** |

- A write's command runs its 12 SDRAM clocks (3 ticks) while the next read is on its way: what is left of it shows as "previous command".
- The CPU costs nothing: polling at 4x made 3 to 6 memory jobs in a scroll. A polled `$52` is a port read, and the loop's code comes from the read buffer (I).
- The display's jobs: 15,400 a scroll at 4x, 20,600 at 1x held, 3 ticks each.
- Slots at 1x cost nothing when the CPU is held (every clock is a slot, F-166).

**Rows and banks.** All of video memory is SDRAM bank 1, so source and destination are **always in the same bank**. A row is 1 KB (two pixel lines in mode 4); the source of a scroll is 8 lines, 4 rows, below. Every one of the 24,576 writes is in another row than the read before it, and 47,107 of the 48,312 jobs (97.5%) are in another row than the engine job before. Today this costs nothing extra: every job opens and closes its row (closed page).

## What each change would save at 4x (C from the figures above; nothing designed)
Now 316,700 ticks a scroll; the lab 194,000.

| Change | Ticks a scroll | Saves |
|---|---|---|
| (a) only the request's hand-over hidden (84,400) | about 232,000 | about 84,000 |
| (a) the next job always at the port when a command ends: 48,312 jobs x 3 ticks + display 45,200 + refresh 2,100 | about 192,000 at best | at most 124,000 |
| (b) 32-bit jobs both ways | 316,700 | **nothing: they are 32-bit already** |
| (c) bursts of 4 words, everything one after another | about 200,000 | about 117,000 |
| (c) bursts of 4, core and memory working at the same time | about 128,000 | about 189,000 |
| (c) bursts of 8, one after another / at the same time | about 166,000 / 119,000 | about 151,000 / 198,000 |

- (a) at best needs a read asked for before the write before it has gone (two reads under way, or a queue), not only an earlier request from the core: with one read under way, each read's request, command and way back stay in series.
- (c) assumes, none of it designed or measured (I): a burst job of 12 + (N - 1) SDRAM clocks; per burst the same request, registering and way back as a single job today (about 3.8 ticks a read burst, 2.2 a write burst); the core at 3 ticks a word copied from the buffer (`engine2-core.md`, the core alone); display and refresh as today (47,300 ticks).
- At 1x held the display waits more (60,700 against 45,200); the other rows are the same.

## The 11 to 25 frames: not settled
Running LeapNext's printing on the machine bench is not cheap: the bench takes its keys from a JS trace, and there is no scenario that starts LeapNext with the SCLD 2 and types a program; that would be a new harness. A cheap check in the lab only (LeapNext's own benchmark harness, a copy outside both trees, the ROMs of build `8d3694378e2e`) with the same 1,000 prints at 4x:
- the lab as it is: **162 frames**, 183 scrolls (**not the 178 of the board session**, so its program or starting state differs from this one);
- each scroll made 122,600 ticks longer (the bench's figure): **208 frames**, 46 more;
- each letter also 200 ticks longer: 208 frames. **Letters add nothing**: BASIC takes longer than the engine.

So the scroll is 46 frames of the 73 (as computed above). The rest stays open; the program the board session ran, and its lab figure, are needed to close it. CPU memory waits are not in this check.

## After step EB (2026-12-24): the engine moves 4 words a job
V, Verilator bench, the same script; release build by Gowin. Not run on a board, not tried on a Pi 400. The tables above are the state before EB.

| Mode 4 scroll, engine's work in ticks (mean of 3) | 1x polled | 1x held | 2x | 4x | 8x | lab |
|---|---|---|---|---|---|---|
| Before EB | 1,211,703 | 334,432 | 319,000 | 317,000 | not measured | 194,053 |
| **After EB** | **401,174** | **97,722** | **92,015 to 92,093** | **86,812 to 86,823** | **86,336 to 86,342** | 194,053 |

- All within the limit (1.05 x the lab: 203,755), 0 late lines. `busy` is never shorter than the lab's charge, so a program sees the lab's pace, not the figures above.
- 1x polled has no limit. It is slower than the brief's estimate (300,000 to 330,000).
- 64 letters in a row, engine's work at 4x held: 13,117 ticks (one letter: 205; lab 65). Letters stay slower than the lab, as the brief says.

**Other shapes** (modes 1-4, CPU held, letters apart). Worst ratio to the lab: 2x 1.03, 4x 1.04, 8x 1.03. All within 1.05.

**At 1x there are two figures** (`fpga/EB_CODE_REVIEW.md`; `node fpga/figures/src/scroll-mode4.mjs 1`, which exits 0).
| 1x, shapes other than letters | Worst ratio to the lab | Limit |
|---|---|---|
| Held from the command (the `$55` read 29 T-states after it) | 1.04 | 1.05: met |
| Held about 1,470 ticks after the command (the test interpreter's next entry, about 184 T-states) | 1.26 | none: the known difference SC4 |

In the second case 11 rows are over 1.05: `box 64x64` in mode 3 (1.09) and copies of 8 words a row by 1 to 4 dots in modes 3 and 4 (1.05 to 1.26). Until the CPU is held the engine has only the 1x slot. A later hold, or a `$52` poll, is slower still; short copies with a poll were not measured. Rows under 8 words are not measured.

**Release build:** 0 setup and 0 hold violations; worst slack 0.566 ns (`clk_sd`); logic 12,979 (12,411 before), registers 5,544, block RAM 39 (unchanged).

**The owner's 1,000 PRINTs** (expected about 199 to 205 frames, was 251) need the board: not done.

## With a window open, step C1 (2026-12-25, branch scroll-wt)
`node fpga/figures/src/scroll-mode4.mjs window 1 4`. V: Verilator machine bench, mode 4, CPU held, mean of 3, ticks; 1x and 4x differ by under 2%, 4x shown. 0 late lines. No release build yet.

| Shape | Window | Before | C1 | lab | C1 to lab | limit |
|---|---|---|---|---|---|---|
| Scroll one row | 20x8 at cell (20,8) | 322,124 | 176,545 | 170,828 | 1.03 | 1.05 |
| Scroll one row | 1x1 at cell (30,10) | 335,130 | 116,440 | 193,795 | 0.60 | 1.05 |
| Copy 256x64, (0,112) to (8,40) | 20x8 | 62,572 | 56,619 | 21,548 | 2.63 | 2 |
| Copy 256x64, (0,112) to (8,40) | 1x1 | 70,324 | 26,926 | 32,902 | 0.82 | 2 |

At 1x: 1.04, 0.60, 2.63, 0.81. The script exits 1 for the two 20x8 copy rows.

## Step C2 (the same day)
The same script and bench (V), 4x; 0 late lines. It exits 0.

| Shape | Window | C1 | C2 | lab | C2 to lab (4x / 1x) | limit |
|---|---|---|---|---|---|---|
| Scroll one row | 20x8 | 176,545 | 100,230 | 170,828 | 0.59 / 0.59 | 1.05 |
| Scroll one row | 1x1 | 116,440 | 98,915 | 193,795 | 0.51 / 0.52 | 1.05 |
| Copy 256x64 | 20x8 | 56,619 | 20,834 | 21,548 | 0.97 / 0.98 | 2 |
| Copy 256x64 | 1x1 | 26,926 | 22,147 | 32,902 | 0.67 / 0.67 | 2 |

Release build (`node fpga/build/build.mjs ts --release`, V): 0 setup and 0 hold violations; worst setup slack 1.903 ns (`clk_sd`), hold 0.227 ns; logic 16,301, registers 6,643, RAM16 227, block RAM 34. The program uses 2,187 of 2,560 words. The cover block is in none of the 25 worst paths.

**These are the engine's times, not what a program sees.** `$52` stays busy until the lab's time has passed (`scld2_pace.v`), so with the engine done within it a program sees about the lab's time (before: 1.7 to 1.9 x for the scroll, 2.1 to 2.9 x for the copy). A 16-colour copy with an odd start, end or length, and a keyed copy, still go pixel by pixel past a window; they were not measured here.
