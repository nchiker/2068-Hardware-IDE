# R2 (sprites): end review

Opus, 2026-12-24. Branch `r2-wt` at `8e870be` against main (merge base `d932bca`). Marks: V run by me, R read in the source, C calculated. Not run: `tests/run.mjs`, Gowin, the board. One short bench of my own, kept outside the repository.

**Verdict: one fault to fix before merging (1), with its test. The rest can follow.** The port's timing change is right, and with no sprites the machine at 1x is stock as before (R).

## Must be fixed before merging

### 1. `$83` just before the frame's end reports the wrong sprites (V)
`fpga/rtl/scld2/scld2_spr.v` line 233 (`wk`) and line 260.

The copy for `$83` takes 128 clocks. Its start waits for the walker, but nothing holds the walker back once the copy runs. If `frame_tick` falls inside the copy, the walker takes the RAM address `ta`, and the copy goes on shifting in bits of the walker's index.

My bench is `spr_bench.cpp` with a start clock added to `L`. Mode 2, three pairs that touch (2-3, 20-21, 40-41), shown for one frame. Right answer: sprites 2, 3, 20, 21, 40, 41, background 2, 3.

| `$83` starts this many clocks before the tick | First answer | Next answer (should be empty) |
|---|---|---|
| 75 or more | right | empty |
| 60 | background bits missing | background 2, 3 |
| 30 | 40, 41 and the background missing | sprites 40, 41, background 2, 3 |
| 15 | sprites 2, 3, **35, 36, 55, 56** | sprites 20, 21, 40, 41, background 2, 3 |
| 1 | sprites **3, 4, 21, 22, 41, 42** | sprites 2, 3, 20, 21, 40, 41 |

So a program is told that sprites touched which never met. The window is about 4.5 microseconds a frame, at every speed. A loop paced to the frame can land in it every frame. LeapNext's `TOUCH(n)` ORs each answer into its own store, so a false touch stays until it is asked for.

**Fix (V on a scratch copy: all 14 start points right):** the walker waits for a running copy.
```
wire wk = walk && !sweeping && !q_run;
```
`walk` stays set until then, and no new copy starts while it is set.

**Test:** `touch` asks only from line 1 on, after the walker, so it could not find this. Give the bench's `L` a clock, ask `$83` at several clocks from 130 to 1 before the tick in line 261, and plant the old line.

## Should be fixed (tests; may follow the merge)

### 2. The `load` unit compares no picture (R)
`spriteLoadProgram` never sets MARK, so `check()` compares 0 pictures. `machine` compares pictures, but with the engine and the DMA idle. `fpga-ebuf`, which checks every word the port gives, ties `sp_t` to 0.

*Failure it would miss:* a sprite row that gets the engine's or the display's words when their bursts follow each other. No late line, no unfinished line, video memory right, wrong dots on the screen. I read that path (`bo`, `rb_o`, `sh`, `rb_sh`) and found it right.

*Fix:* a sprite user in `fpga-ebuf` with its words compared, and one plant (`rb_spr` from `bo`, or `sp_wa` with the wrong half).

### 3. The unfinished-line check passes if its figure is missing (R)
`fpga/sim/scld2/machine-check.mjs` lines 52 and 70: without the `SCSPR` line the value is NaN, and `if (hw.unfinished)` is false for NaN. *Failure:* the print is renamed or lost, and `load` still says ok. *Fix:* `if (hw.unfinished !== 0)`, with 0 given only by callers whose bench has no sprites.

### 4. `load` has no planted fault, and does not run at 8x (R)
The plan's `PLANT_SLOT18` went with the second slot and nothing replaced it. So nothing shows that `load` can find an unfinished line on the real port. 8x is a goal in every mode, and only 1x and 4x run. By count there is ample room: 59 jobs a line are needed (32 display, 16 sprites, 11 refresh), about 298 fit even when the CPU takes every second job (C).

*Fix:* add `r2-load-8x`, and a plant that puts the sprites last in `u_sel` or holds their job back.

## Low

- **5. The lean board build cannot show an unfinished sprite line (R).** `ts_top.v` line 215: with `LEAN_REPORT` the LATE field is 0. The review before R2 (1.7) wanted LATE kept there and a flag for this. Use the full report for the sprites' board session, or keep LATE. The field is also an OR of two counts: read it as "not zero", not as a number.
- **6. The debug build has not been built.** Release uses 42 block RAM; R1's debug build used 3 more than its release, so about 45 of 46 (C). Build it before the board session.
- **7. Text.** SC12 in `SCLD2_REST_PLAN.md` section 13 gives 256 clocks; after a mode write `$61` and `$83` wait up to 1,024 (36 microseconds), as row 21 says. F-215 (f) says the 3 block RAM are "not yet seen in a Gowin report"; they are now.

## The `$64` poll: the board is right, the lab is wrong
- **The rule** (`docs/SCLD2_REGISTERS.md`, "Latch"): the records go live at line 39 and the copy clears go. The board does that.
- **The lab** applies a due latch on a write, on a `$52` read and when it paints, but not on a `$64` read. V: go set early in the frame, `$64` reads 3 at lines 38, 41 and 200; after any write to `$62` it reads 1.
- **Fix in the lab, one line:** `latchTo(tick)` before `return ctlAsked` in `core/scld2.js`. The `$52` read already does the same. It changes the lab's timing for programs that poll (the demo's 200 frames should become about 100), so it needs the owner's yes. LeapNext's review offered the same line.
- **The builder was right** not to change the lab inside R2.

## LeapNext
**`MOVE s(,)` is safe on the board (R, its `ln_sprs.inc`).** It reads `$62` and writes the same value back, then reads `$64`. In the lab the write makes the due copy happen. On the board it changes nothing: `$62` reads back what was written. A record write that meets the copy is held, not lost. Because of that write, its loops already run at the same pace in both; row 21's warning is for other programs.

Two things to add to row 21 before it is sent (its state is "not sent"):
1. **`HIT(n,m)` always answers 0 on the board** until `$84` is built. LeapNext takes the refused bit as "no", without an error. `TOUCH(n)` works in modes 1-4. Row 21 names `$84` but says "nothing new".
2. **In modes 5 and 6 `$83` is accepted and answers zeros;** it is not refused. `$52` bit 0 does not tell LeapNext that sprites are missing there.

If the lab line is agreed, say also that the `$62` write is then no longer needed, and is harmless.

## Checked, no fault found (R)
- **The `go` change in `ts_sdram_port.v`.** The controller takes a job only on `go && idle_r`. The port's own bookkeeping still uses the `go` with idle, so both agree on every clock, with and without the fast go, and during start-up.
- **1x stock.** In mode 0, and with sprites off, `sp_t` stands still. The port's choice, `slot_want`, yield and burst are then the same functions as before.
- **Between the clocks.** Job fields stand from `sp_t` to `sp_rt`; the fourth word is written on the edge that toggles `sp_rt`. A dropped line's late words land before a new job can be asked for.
- **Line buffer.** Composer and display always use different halves. The clear falls in the free clock between two dots. A mode write sweeps the buffer and hides it meanwhile.
- **Against the lab.** The 16 a line (hidden at the sides, still counted), edges, both mirrors, order, see-through, `$63` in 16 colours, touches with the camera and before FLASH, "with flip", `$60`-`$63` after a mode write and a reset.
- **`frame` and `touch`** compare every dot and every read, and each of their planted faults can be found.

## Left out: what each needs
**`$84` (overlap).**
- *Data:* both shadow records and `$62`. The shadow RAM's read port is shared with `$61` and the copy, so it waits for those.
- *As planned, in the engine:* a 32-byte scratch, 70-90 program words (I) with 131 free (V, from the review before R2), and a command number. Only 0 (stop), 9 (kept for R4) and 15 are left, so take S4 (a fourth program block) and S5 (5-bit numbers) with it.
- *Another way, to weigh first:* in `scld2_spr`, as `$83` is. The row fetch and buffers are there; add two record registers, a compare and a loop of up to 16 rows. No program words, no command number. It must share the fetcher with the line's work, and its time will not be the lab's.
- *Answer:* 2 bytes: overlap, then bit 0 and bit 1 for the sprites shown. Shapes that overlap answer 1 even when not shown.

**Modes 5 and 6 (with R3b).** They have no picture on the board yet, so sprites wait for that.
- *Per machine line:* two picture lines. One scan that tests both, two lists of 16, up to 32 row jobs beside mode 6's 64 display jobs and 11 refreshes: 107 of 149 (the plan's figure).
- *Memory:* the second line buffer.
- *Widths:* `ly` to 9 bits, 368 lines, the trigger's last line to 39 + 183.
- *Display:* the mixer and the touch compare twice a column, and the doubler showing two different lines.
- *Time:* on line 39 about 1,472 of 1,792 clocks with one scan (C, the review before R2). That is tight; a composer of one dot a clock would halve the largest part.
