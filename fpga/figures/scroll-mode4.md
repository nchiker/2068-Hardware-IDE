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
- **What is left is the engine's path to memory** (I): a scroll moves 49,152 words and takes 6.5 ticks for each, while the engine core alone copies a word in 3 clocks (`engine2-core.md`). Each word is its own SDRAM job with its own handshake. Bursts or queued requests for the engine's own reads and writes are what could reach the lab's 6.9 ms. Where the ticks go inside one job was not measured; that is the next measurement before any design.
