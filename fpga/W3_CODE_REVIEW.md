# Review of W3: the CPU at 8x (2026-12-23)

Reviewed: commit `44f75a3` against `af057b9` (the W3 code is `4f24238`; the rest is the merge of main). Marks: **V** read in the source or a report, or counted in the builder's own output files; **C** worked out from V; **I** estimate; **U** unknown. I ran no bench and no build, and changed no code. "port" is `fpga/rtl/board/ts_sdram_port.v`.

**Result: no fault found in the 8x logic; ready for the board after a new release build from the merged commit.** The main finding is about a test: the long run "with interrupts on" at 8x lost almost half of its interrupts, and nothing noticed.

| # | Finding | When |
|---|---|---|
| 1 | The release build is older than the merge; one line in the port breaks the project's own rule | before the board |
| 2 | The 300-frame interrupt run at 8x took 162 of 299 interrupts; its interrupts come from JS, not from `ts_irq` | before the next step (short, so better before the board) |
| 3 | Parts of the machine with no run at 8x: the slow door, the tape's 1x, the command doors, a DMA across the frame's end | before the next step |
| 4 | A DMA hold that is too long at 8x would pass | before the next step |
| 5 | The acknowledge rule is right, but `int-mix` holds one acknowledge at 8x | before the next step (being added) |
| 6 | Small things: tools, texts, two short clear times | note |

## Findings

### 1. Build again from the merged commit, with one line moved
- **The build** (worst slack 1.554 ns) is of 09:02; the merge with the simpler ROM menu is of 13:52 (V). The RTL is the same (V, compared file by file), but the menu is not in it.
- **The line:** port 281 is `` `endif fast_s <= fast_m;``. It is the only code after a directive on its line in all our Verilog (V, searched). `ts_doors.v:145` and `F8_MID_REVIEW.md` I6 forbid this, because Gowin is not proven to keep such code.
- **It did no harm in this build:** `fast_s`, `ovd` and `yld` are all in the placed netlist, as in W2's (V, `ts_release.sdf`). If a tool did drop it, `fast_s` would stay 0: no overdue refresh and no turn for the display at 2x, 4x and 8x, on the board only, with every bench still right (C).
- **Fix:** put `fast_s <= fast_m;` on a line of its own, then make the release build. Logic unchanged, so no bench has to run again. Proof: `fast_s` in the new `.sdf`, 0 violations.

### 2. The long interrupt run at 8x does not test the interrupt
Where: `tests/fpga-wait.mjs:36, 258-264`; `fpga/sim/machine/machine_bench.cpp:212`.

The ROM's own frame counter (`FRAMES`, `$5C78`) at the end of the builder's runs (V, `out/w1/run/*.ramend`):

| Run | Frames | FRAMES |
|---|---|---|
| JS, 8x, no waits | 300 | 299 |
| Bench, 4x | 300 | 299 |
| **Bench, 8x** | 300 | **162** |

- **Cause (C):** `f10-wint` runs with `--replay int`: T80 gets INT from the JS rows. In the long 8x run those rows have no waits, so each request ends when the JS CPU took it, often before the bench's CPU looks. This points at the test, not at the hardware.
- **So the run shows** right memory bytes over 300 frames. It does not show 300 interrupts, and `ts_irq` is not in it at all. The 2-frame compare of `f10-wint` has the same replayed INT (1 acknowledge).
- **What does show the machine's own interrupt at 8x:** the Leap boot, 19 acknowledges, and `int-mix`, 1, both compared with JS (V, counted). That is good evidence, but short.
- **Fix:** run `f10-wint` at 8x **without** `--replay int` and with `--hdl-ports all` (as the Leap boot does, so the ROM's key scan reads the machine's own keyboard), and fail unless FRAMES is the number of frames less 1. 30 frames are enough. Check FRAMES in the 4x run too. Why `f10-wint` is on the replay list I did not find (U); the comment there fits `contend`.

### 3. No run at 8x for these
Where: `tests/fpga-spd.mjs` has groups for 1x, 2x and 4x only; `fpga-wait.mjs` `core-8x`, `jam-8x` do not have them (V). I read each path and found it right (C), so this is about proof.

| Not run at 8x | A fault that would pass today | Existing program |
|---|---|---|
| the slow door (ROM `BEEP`) | 1x entered at a wrong phase: wrong pitch | a 2-frame program that calls the ROM's beeper |
| the tape's 1x, from 8x | first fetch at 1x a tick out | `f10-tape`, `f10-tape-lo0` to `lo3` |
| command doors and their patched byte | the patch misses a one-tick take | `f9-cmd` |
| a DMA across the frame's end | the request counted during the hold | `f9-dma-int`, `f9-dma-end` |
| EXROM and contention at every phase | | `f10-exrom`, `f10-sweep` |

**Fix:** put these through `fed()` at 8x, 2 frames each. The DMA pair may need the program's own count, as `f10-wdmad` does. Doors that need typed keys: leave to the board.

### 4. A DMA hold that is too long would pass
Where: `tests/fpga-wait.mjs:97-106`. At 8x `f10-wdmad` is judged only by its own count of wrong bytes. That finds a hold that is too **short** (`PLANT_8X_LASTBYTE` proves it). A hold 50 ticks too long gives right bytes and passes. Fix: have the bench print the longest hold beyond the JS one and fail above 3 ticks.

### 5. The acknowledge row
See (d) below. Fix: `PLANT_8X_ACKLATE` must be found on `int-mix`, by a difference of kind `int`. Finding 2's run adds the number.

### 6. Notes
- **Tools:** `fpga-load --leapnext-build` sends 4x unless told otherwise (`tools/fpga-load.mjs:24`), so the 8x session needs `--speed 8`. The texts in `tools/fpga-keys.mjs:4, 13` still say the top is 2x.
- **A card whose `SPEED.TXT` says 8** now really starts at 8x; until now it was held to 4x.
- **Two clear times are in clocks, not T-states:** after `$0D31` the gateway's store clears for 255 clocks, and after a reset the SCLD 2 parameters for 128. At 8x that is 255 and 128 T-states (32 and 16 at 1x). A `$34` or `$51` write in that time is lost. I know of no program that does it; LeapNext's cold start was not checked for `$51` (U). `ts_gw.v:5-6` says "32 T-states": correct the text.
- **Old texts:** `ts_dpram16k.v:3` ("writes in phase 6") is not true above 1x; at worst one wrong picture byte for one frame, as already at 2x and 4x (C). Also `ts_dma.v:66` and `ts_romctl.v:16`.
- **Records:** `docs/LEAPNEXT_CHANGES.md` row 15 is still "not sent"; `docs/STATUS.md` has no W3 line (the coordinator's).

## 1. What is right at one tick a T-state (read and worked through)

| Place | Judgement |
|---|---|
| `c_first` = `c_take` = `c_last` | every user holds when they fall together |
| Contention | the live phase and `nstop` at 8x give JS's stop at all 8 phases |
| DMA go and hold | the hold starts in the go's own tick; the end waits for the last display byte (`left`). **This closes W1's fix 2**: no margin is left to run out |
| Write after a DMA's last word; write after a write | `wafter` keeps the order; `wr_wait` holds in the same tick |
| Read buffer | fill and update land before the next T1 reads them; no register was added |
| SCLD 2 register read | one extra tick if answered at once, else held until ready |
| Speed change | 8x to and from 1x at 8 phases (`f10-drop`), 8x to and from 4x (ceiling flip); entry to 1x aligned |
| Interrupt, HALT, IM 2 | right; NMI is tied off |
| AY, beeper, keyboard | the AY runs on its own 1.76 MHz enable; a one-tick write reaches it. Beeper and keyboard are plain registers and need no 1x. `BEEP` keeps its pitch by the slow door |
| Tape | forces 1x at the next fetch |
| Refresh | the M1 slot, with the overdue rule behind it |

I found no place in the RTL that the builder missed. The missed places are in the tests (findings 2 to 4).

## 2. 1x, 2x and 4x
**Unchanged (C).** Every change is behind "speed code is 3", or behind `c_first` and `c_last` in one tick, which cannot happen when a T-state has 2 ticks or more. The builder's 37 units agree.

## 3. The weaker comparisons

| | Can it hide a fault? |
|---|---|
| (a) `f10-wdmad` by its own count | wrong bytes: no. A hold too long: yes (finding 4) |
| (b1) even ports from JS | little: the Leap boot reads the machine's own ports for 20 frames and is compared. A pressed key at 8x is not tested: type on the board |
| (b2) replayed INT | **yes, and it did** (finding 2) |
| (c) `PLANT_WAIT_LASTLATE` only at 4x | no: at 8x the hold waits for that byte, so the fault cannot show; `PLANT_8X_LASTBYTE` is its 8x form |
| (d) `Math.max(clockDiv, 2)` | no: the argument is right |

**(d) in full.** The request drops at the edge that ends the acknowledge's first T-state. At 8x that T-state is one tick, so its own row still shows INT and the next does not. The writer gives the same two rows. `compare.mjs:222` compares INT in every row when the machine makes it, and `int-mix` is not on the replay list, so both rows are demanded (V). T80 cannot take the request twice: its enable is already off (C). The weakness is only the number: `int-mix` has 1 acknowledge at 8x, the Leap boot 19.

## 4. Timing on the real chip
- **Constraints: right for 8x (V).** `ts.sdc` has clocks and asynchronous groups only, no multicycle or false path. `clk_sd` and `clk_mach` are in one group, and their crossings are timed at one SDRAM clock (8.858 ns in the report). That was already so at 4x, so nothing true at 4x became false.
- **The worst paths are inside the SDRAM engine** (`idle_r` to its job latches, 1.554 ns), not in the 8x logic (V). The worst crossing shown has 1.871 ns.
- **What simulation cannot show:** the SDRAM pins have no timing constraint (F-15), and at 8x they carry more reads and writes back to back. Power and heat also rise. Only the board shows this: step 7 below.

## 5. The board session at 8x
Load with `node tools/fpga-load.mjs --leapnext-build --speed 8` (LeapNext `8d3694378e2e`). Stop at the first wrong thing and try it again at 4x.

| | Do | Right when | Risk it covers |
|---|---|---|---|
| 1 | New build at 1x, then 4x, as last time | same as before, picture steady | the build itself |
| 2 | 8x: start, ask for the speed, type and edit a line with real keys | 8 shown, no lost or double keys | reads, keyboard, interrupt |
| 3 | `SPEED` 1, 8, 4, 8 by hand, then in a loop | never hangs | speed change |
| 4 | `MODE 2` drawing | under 76 frames (301, 149, 76 at 1x, 2x, 4x); about 40 (I) | drawing registers and their wait |
| 5 | `MODE 4`, 1,000 x `PRINT i;" LEAPNEXT ";` | well under 251 frames at 4x (lab 162 for this ROM); no torn or flickering lines. At 8x the drawing engine sets the pace, so do not expect half | display, engine and refresh together |
| 6 | `BEEP` and `SOUND` at 1x, then 8x | same pitch and length | slow door, AY |
| 7 | 10 minutes at 8x: write and read back much RAM, with a memory copy to the screen in the loop | 0 errors counted | SDRAM pins, DMA, refresh, heat |
| 8 | During 7: `FRAMES` against a watch for one minute | about 60 a second | lost interrupts (finding 2) |

## Verdict
**W3's logic is right, and 8x can go to the board once finding 1's build is made.** Do finding 2's short run first if possible: it is the one claim in the report that the evidence does not carry. Findings 3 to 5 before the next step.
