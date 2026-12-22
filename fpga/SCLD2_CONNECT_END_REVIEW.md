# SCLD 2 connected stage: end review (fresh Opus, 2026-12-22)

After C8 (`61192c9`). Reviewed: `a3397d3..HEAD`, the C6 reports, the C7 log, and `fpga/SCLD2_REST_PLAN.md` as the next work.

**Verdict: no blocker; the stage closes.** R0 and R1 may start now, with the changes in "What the builder changes". The order of the rest plan stays.

Marks: **V** run or read in a report for this review, **R** read in the source, **C** worked out, **E** estimate. No Gowin build, no board, no test suite. Experiments ran in a scratch copy of the repository.

## Findings

### 1. MEDIUM (V). 32 full boxes: 26 frames against 8. The slot rule wastes free memory time
- **Not a drawing fault and not a wrong simulator model.** The bench at HEAD gives the board's figure for `demos/scld2-speed`: 26 frames (letters 18; board 19). Video memory is right.
- **Cause (C):** one non-CPU job is started in a T-state (`fpga/rtl/board/ts_sdram_port.v`, `slot_m`). A frame has 58,688 slots. Refresh takes about 2,900 and the mode 4 display 24,576, so about 31,200 are left. 32 boxes are 786,432 words: **25.2 frames**.
- The simulator charges 14 million 16-bit slots a second and does not count the display: 6.7 frames, read as 7 or 8.
- **But the limit is our rule, not the chip.** In this program the CPU is held by the SCLD 2's own wait for nearly all of that time, so its SDRAM positions stand empty. The port already gives every clock to other jobs in a hold above 1x (`free_m`), but not at 1x.
- **Fix, tried on the bench (V):** let `free_m` also be high while the CPU is held by the SCLD 2 wait (`stopping && wstop` in `ts_contend.v`), at 1x too. Never for the DMA's hold: its timing at 1x must stay.

| Bench, mode 4 | HEAD | With the fix | Simulator |
|---|---|---|---|
| One full box, CPU held (unit `join`), clocks | 330,310 | **98,892** | 99,090 (C) |
| `scld2-speed`, 32 boxes, frames | 26 | **8** | 8 |
| `scld2-speed`, 2,048 letters, frames | 18 | 18 | 18 |

  `join` still equals JS (results, video memory, palette). Late lines 0, `late_cnt` 0, refresh gap 707 in both forms.
- **What it does not fix:** a program that polls `$52` while the engine works is not held, so it keeps today's rate.
- **Not tried:** the other units with the fix, and its timing in Gowin. The experiment read the signal through a bench-only path; the real change needs a wire from `ts_contend` through `ts_machine` and `ts_board_mem` to the port.
- **Plan R3:** still needed, for modes 5 and 6 and for programs that poll. Its bursts alone would bring the 32 boxes only to about 16 frames (C). R3's content and the order do not change.

### 2. LOW (V). Typed `IN 39` and `IN 47`: the test script was wrong, not the machine
- With the machine booted first (300 frames), `scld2Machine` prints `64 2`, as the board does.
- The builder's scratch scripts typed at power-on, before BASIC was ready, and the first keys were lost:
  - `10 OUT 39,64: ...` was stored as line **64**. It ran after line 20, so the two printed lines changed places. The report `64:4` in that output shows it.
  - In the direct line the `OUT 39,64` was lost, so register 0 was read: `0 76`, the reset selection and the signature.
- The mid review's `PRINT IN 47` was "not 2" for the same reason. Its line 10 was right.
- **Fix:** replace the "Open note" in `fpga/figures/scld2-connected.md` with this cause, and drop "line 10 replaced" from the owner's steps (either form works). Any typed test in the simulator boots first (`tests/lib.mjs` `bootedMachine`, or 200 frames or more).

### 3. MEDIUM (R). The release form of the SD loader has never been simulated
- **Where:** `fpga/rtl/board/ts_romctl.v:65,100-101` with `LOADER_SERIAL = 0`. Only `ts_top`'s lint covers it; the boot bench (`fpga/sim/board/board_machine_top.v:58`) always uses the default, 1.
- By reading, the card path does not depend on the parameter. But the release build has no other way to load a ROM set, and nobody has run it.
- **Fix:** run one boot scenario (card, menu, start of CLASSICX) with `LOADER_SERIAL = 0`. In R0, before the owner is asked to check the release build.

### 4. MEDIUM (R). Nothing in the rest plan says who clears video memory
- The lab clears it at power-on; the hardware does not (SC17). The mid review left the choice to R1, but `SCLD2_REST_PLAN.md` section 8 does not mention it.
- **Failure case:** a program shows picture 1 with `$46` before drawing all of it. The lab shows black, the board shows what the RAM held.
- **Decision:** no clear in hardware. SC17 stays, and programs clear what they show. R1's units and demo run with `--sc-fill` and must cover **both** pictures. R3's and R4's existing demos get the same run once; one that needs clean memory gets a clear.

### 5. LOW (V). Text that is wrong
- `fpga/figures/scld2-connected.md:121`: "mode 4 fills at 2.32 times the simulator's pace" is not the connected machine's figure. It is **3.3 times** (330,310 against 99,090 clocks). Replace it with finding 1's cause, and its result once built.
- `demos/scld2-speed.asm:1`: mode 4 has 256 colours, not 16.
- `fpga/rtl/stock/ts_contend.v:24` and `fpga/rtl/board/ts_dma.v` (`mv_busy_o`): "mode 4 only" is now modes 1 to 4.

### 6. LOW (R). Not covered on the board
- No DMA was run on the board while an SCLD 2 mode was on; mid review findings 1 and 2 are proved on the bench only. Add one such run to the next board session.
- The palette bench uses one fixed phase between its two clocks; the mid review asked for unrelated clocks. The crossing is a RAM written long before it is read, so no fault is expected.

## The five questions

1. **Boxes:** finding 1. A wasteful slot rule, with a small fix. It does not change R3 or the order.
2. **Ports:** finding 2. A test script fault.
3. **Mid review fixes and release build:** the fixes are real.

| Mid review finding | State | Can its test fail? |
|---|---|---|
| 1, 5 DMA hold in modes 1-3 | fixed in `ts_top` and the bench | yes, `PLANT_MVHOLD4` |
| 2 late lines in mode 4 | fixed, mode 4 only | yes, `PLANT_M4TDISP` |
| 3 tape over 1 MB | fixed | yes (C): the memory above 1 MB is read back |
| 4 demo's CRC | fixed | yes, video memory filled first |
| 6 last step to the monitor | bench added | yes, `PLANT_PAL_LATE` |
| 7 release build | added | lint and keys only (finding 3) |
| 8 late lines in the report | added | a text check of the source; enough for a debug field |

   The release build is what it claims. It leaves out the report, pin 70, developer frames and the serial image route, and nothing else a user needs was found missing. Tape playback is built but has no way to be filled until RS, as recorded. The last impacted runs show 0 failed.

   The board's "0 late lines" stands: the counter clears only at a reset or `NEW`, not at a mode change.
4. **Figures table:** correct (V). Cells, registers, slices, block RAM, slack, Fmax and violations match both F-165 reports. Every release row and the debug rows checked add up from the resource files to 11,406 and 14,663. The sizes of the older C6 builds match too; their slack was not re-read.
5. **R0 and R1:** right to start, with the changes below.

## What the builder changes

**R0** (items 2, 3 and 4 are done; item 1 is met except for the owner's `fpga/PICO_BRIDGE.md`, `Pico/` and `fpga/pico/`: leave them alone and build from a clean worktree)
1. **New item 5, F-166: free slots during the SCLD 2 wait** (finding 1), in its own commit.
   - `free_m <= mrst || (hold_run && fast_m) || sc_hold`, with `sc_hold` = `stopping && wstop`.
   - Test in `fpga-scld2m-join`: the held full box takes at most 1.05 times its pace. The present design (3.3 times) must fail it.
   - Must stay equal: the `fpga-scld2m-*`, `fpga-dma-*`, `fpga-board-memmix`, `-sdram` and `-tape` units, and the stock units the runner picks.
   - Its timing is measured by R1's Gowin build. If that build misses 0.3 ns on a path through `free_m` or `s_pend`, revert this commit alone and keep SC4 as it is. No second try.
2. The boot scenario of finding 3.
3. The text fixes of findings 2 and 5.

**R1**
4. The `--sc-fill` rule of finding 4, on both pictures.
5. Everything else in section 8 stands, including its first check (latch strobe against fetch trigger).

**The plan's text**
6. Section 5, first row: the measured release build, **11,512 cells, 36 block RAM (V)**, not 12,300. The running totals fall by 788, so the end is about 13,870 cells (E). It is still not a claim that it fits.
7. "Three stamps and medians" in section 3, R2, R3 and RE: one release build that must pass by itself (F-165). RE's block RAM count is that build's.
8. R3: the burst length and column count must not enter `row0` or `col0` (F-165 (7)). The worst path is now the refresh timer into the job kind, 0.608 ns in release, so R2's second slot and R3's burst kind both land near it. Look at that path first.
9. R3, SC4: measure a held box and a polled box separately.

**Next board session:** `scld2-speed` again (expect about 8 frames for the boxes), and one DMA with an SCLD 2 mode on.

No Fable review is asked for.
