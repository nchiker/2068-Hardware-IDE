# Second AY and new keys: end review

Opus, 2026-12-24. Reviewed: `main...ay-wt` (1411c8f, 0ad4aaf). Two short checks on benches, no unit rerun, no Gowin run by me, no board, not tried on a Pi 400.
Marks: **P** proven here (run), **R** read directly in the source, **S** suspected.

**Verdict: the sound half has no fault found. The keys half has one small fault (1) and one hole in the tests (2). Fix both before merging.** What LeapNext relies on holds on the board (by reading; see the table).

## Findings

### 1. A half-received keyboard frame can become a stuck key when `$24` changes (P, medium-low)
- **Failure, run on the `newkeys` bench (release form):** send `57 AB 01 02 00 04 00` (the start of a Shift+A frame) and stop. After the 2 ms gap the frame is dropped: no key down, as before. Then set `$24` to 1: **CAPS SHIFT and A go down** and stay down until the next good keyboard frame. The Pico sends a frame only when something changes, so that is the owner's next key press.
- **Cause (R):** the parsers write the bytes straight into `kb_frame`. Until now it was only read after a whole frame. Now `ts_hidkeys` reads it again whenever `$24` changes, and `busy` (`st == SKB`) falls when a frame is dropped.
- **When:** the Pico restarts or loses power in the middle of a frame, or a serial fault, and then a program start, a report or `NEW` changes `$24`. Rare.
- **Fix:** in `ts_kbframe.v` and `ts_keyframe.v` make `busy` a flip-flop: set when type 01 is accepted, cleared **only** when the eighth byte is in, not by a gap or a framing error. The second look-up then waits for the next good frame. One flip-flop a parser.
- **Test:** the script above in `fpga-newkeys`, on pin 71 (release form) and pin 70 (debug form; the unit builds only the release form, so `ts_keyframe`'s `busy` is not tested today).

### 2. No test sees `$24` set, or a held key in `$20-$23`, through the registers (P, medium)
- **Shown with a planted copy of `ts_gw.v`** in which `$24` can never be set and `$20` and `$22` are swapped: all 323 + 2,978 reads that `fpga-ay2` compares stay equal, so it passes. LeapNext's editor would then get wrong keys and double presses.
- **Why (R):** `fpga-ay2` prints `Q` (the value of `$24`) after writing 1, but compares only the `R` lines; its two "`$24` cleared" checks want 0 and pass if it was never 1. `gw-regs` never writes `$24`. Every bench of the gateway ties `newkeys` to 0. `fpga-newkeys` tests `ts_keys` alone, without the gateway. The wiring between them in `ts_top` is only linted.
- The source itself is right (R): the byte order, `$24` and the `ts_top` wiring.
- **Fix (small):** make `newkeys` an input of `ay2_top`. In `fpga-ay2`: read `$24` = 1 after the write, before the report and before `NEW`; give a pattern with four different bytes and compare `$20-$23` (`$23` bits 4-7 = 0); after a write of `$FF`, `$24` reads 1. Plant one of the two faults above.

### 3. Words that are out of date (R, low)
- `ts_hidkeys.v` header: "512 x 16 bits" is now 1,024 x 16, and "8 + 6 x 3 clocks" is now about 3 clocks a usage plus 3. `gen-keys.mjs`'s `keysFrom` comment does not name modifier bits 3 and 7.
- The Windows key now presses GRAPH with **every** ROM, plain Classic too; before, the board ignored it. It is the lab's rule and in the plan, so no fault, but it is the one thing a stock user can notice. Say it in STATUS.
- `LEAPNEXT_CHANGES.md` row 22 is still "not sent".

## What LeapNext relies on

| It relies on | On the board |
|---|---|
| `$04` bit 3 set | Yes. `$04` exists only with command banks loaded, which LeapNext needs anyway (R) |
| `$20-$23` as levels, 1 = held | Yes: registers on the machine clock, one bit a key, both serial sources ORed, lab's numbers (R; the numbers are tested against `pc-keyboard.js`) |
| 1 in `$24` bit 0 stops the stock presses | Yes, after about 1.5 microseconds (C). If a frame is just arriving, after that frame (under 1 ms). Shift with a new key still gives CAPS SHIFT, as in the lab, so `NK_SHIFTED` works |
| Key 17 = right SYMBOL SHIFT | Yes: right Ctrl sets bit 1 of `$22` and, with `$24` set, presses no stock SYMBOL SHIFT; a letter with it presses the letter alone, as in the lab |
| `$24` stays set | A fetch at `$0EC8` or `$0D31` with HOME in chunk 0 clears it. LeapNext's current build has a `ret` at `$0EC8`, but by its plan 1.3 slot 0 shows a RAM copy, and then the board's door is off (`st0` = 0), as the lab's is (R; its boot order was not traced) |

## Checked, no fault found
- **Stock at 1x:** without the command hardware the start-up and report doors cannot fire, so the first AY is as before. With it, `NEW` silences chip 1 only if it is sounding, as the lab does; its chosen register is not touched. The moved write address equals the old one for every CPU write.
- **Chip 2:** masks, registers 14 and 15, `$90-$9F`, reset. The silence writes come on consecutive clocks; JT49 stores on level, not edge, so all of them land.
- **Mixing:** both chips at the lab's gain. The widths hold at the worst case (1,530 x 640 fits 20 bits; the sum of products fits 32); it clips and does not wrap. One chip alone is as loud as before.
- **Clocks and timing:** everything new is on the machine clock. The builder's release build of 1411c8f has 0 setup and 0 hold violations (machine clock 30.6 MHz against 28.2), 14,805 cells, 42 of 46 block RAMs.
- **Stuck keys otherwise:** unplugging the keyboard sends a frame of zeros; a Pico restart sends one too; a reset keeps held keys, as the lab does. A Pico that loses power with a key down leaves it down: older than this work.
- **Tests:** both planted faults are real ones, and both units run again when `core/` changes.
- **Diff:** nothing unrelated. `main` has moved on by one commit since the branch; merge it in first.
