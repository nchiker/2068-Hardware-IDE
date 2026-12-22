# SCLD 2 connected stage: mid review (fresh Opus, 2026-12-21)

After C5 (`a3397d3`), before the fit build C6. Reviewed: CS, C1, C2, C3, C0, C4 (`79458b2`), C5. `tests/fpga-scld2c.mjs` (C1-C3) was not read line by line.

**Verdict: do not build C6 yet.** Findings 1, 2, 3 and 7 change the RTL or the build; finding 4 makes C7's CRC check fail on the board. None needs a redesign.
With the SCLD 2 off, reading the RTL found no change to stock behaviour. No fault was found in the clock crossings, the CPU wait (F-153) or the slot order.

Marks: **V** run in simulation for this review, **R** read in the source, not run. The simulations used a scratch copy of the repository with a probe in the bench top
and small Z80 programs (200 DMA goes each, started at different places in the picture, the CPU reading the last target byte straight after the go). No Gowin build, no board.

## Findings

### 1. HIGH (V). Modes 1-3: the CPU runs on before a short DMA has finished, and reads wrong bytes
- **Where:** `fpga/boards/tangnano20k/ts_top.v:119` and `fpga/sim/board/board_machine_top.v:121`: `.mv_hold(mv_busy && sc_mode == 3'd4)`.
- **Why:** the display asks for a whole line in one run (about 32 T-states in mode 1, 64 in modes 2 and 3). During it `slot_want` stays high and the movers' reads give way
  (`ts_dma_mv.v:66`). F-154 used the average rate, so only mode 4 extends the hold. A short DMA has no slack for a whole run.
- **Failure case,** 200 goes each, stock RAM `$A000` to `$B000`:

| Mode, bytes | Goes where the CPU ran on early | Longest, clk_mach | Wrong byte read | `mv_bad` |
|---|---|---|---|---|
| 0, 64 | 0 | 0 | 0 | 0 |
| 1, 16 | 36 | 317 | 24 | 1 |
| 2, 16 | 70 | 666 | 58 | 1 |
| 2, 128 | 59 | 390 | 51 | 1 |
| 2, 256 | 45 | 65 | 2 | 1 |
| 3, 40 | 54 | 617 | 46 | 1 |
| 4, 64 | 0 | 0 | 0 | 0 |

  1,000 and 4,096 bytes are clean in modes 1-3, which is why C4's tests pass. `mv_bad` means a read's word was not there: a wrong word could also be copied (not seen here: the targets were right at the end).
- **Fix (tried, V):** `.mv_hold(mv_busy && sc_mode != 3'd0)` in both files. Modes 1-3 then gave 0 early, 0 wrong, 0 bad; 1,000-byte goes in mode 2 kept their F9 hold.
  Mode 0 stays F9's. Restate **SC8**: in modes 1-4 a DMA may hold the CPU longer. A DMA into display RAM may gain 1 T-state.
- **Test:** finding 5.

### 2. MEDIUM (V). Mode 4: a DMA from SDRAM into display RAM costs picture lines
- **Where:** `fpga/rtl/board/ts_dma_mv.v:66`: `&& !tdisp` means reads for a display RAM target never give way.
- **Failure case:** mode 4, 24 goes of 4,096 bytes from `$A000` to `$6000`: **176 late lines** (255, the counter's end, over 200 goes). Those lines show the old line's dots. Modes 2 and 3: 0 late lines.
- **Fix (tried, V):** in mode 4 only, let these reads give way too: pass a "mode 4" level to `ts_dma_mv` and use `(!tdisp || m4)`. 200 goes: 0 late lines, all data right, the hold about 1.9 times as long.
  The mode gate itself was not tried (the test dropped `!tdisp` in every mode). **Do not do it in modes 0-3:** display bytes then miss their time.
  `mv_late` becomes 1 in mode 4, where the stock picture is hidden: mask it there, and add this to SC8.
- If it cannot be done cleanly in one try, record it as a numbered difference and go on. It does not block C6.

### 3. MEDIUM (R). A tape over 1 MB overwrites the SCLD 2's pictures
- **Where:** `fpga/rtl/board/ts_tape.v:18`, `FULL = 22'h200000`; video memory starts at 1 MB of the same bank.
- **Fix:** `FULL = 22'h100000` (R0 item 4, brought forward). Test: byte 1,048,577 is refused, video memory unchanged.

### 4. HIGH for C7 (V in the simulator). `scld2-connect` gives another CRC on real memory
- **Where:** `demos/scld2-connect.asm` (from line 32) sets mode 4 and draws without clearing the picture. The lab clears video memory at power-on (`docs/SCLD2.md:20`). No clear was found in the FPGA design,
  and the bench's SDRAM starts at 0, so no test sees it.
- **Failure case:** with video memory filled with other bytes first, the simulator's CRC is **3814, not F665**, and the picture and the answers screen differ. C7 check 2 would fail with nothing wrong in the hardware.
  `scld2-colours` shows the same pictures either way.
- **Fix:** the demo clears its whole picture first (command 4, the whole window, parameter 15 = 0, then wait). If the CRC changes, use the new one in the test and in C7.
  Run `demo-connect` with bank 1 pre-filled with a pattern, so this can fail.
- Record a difference (**SC17**; SC10-SC16 are taken): video memory is not cleared at power-on. Whether the hardware should clear it is for the plan's R1.

### 5. MEDIUM (R, and V through finding 1). The DMA tests cannot fail on what they claim
- **Where:** `tests/fpga-scld2m.mjs:144-147`. "No extension" in modes 2 and 0 cannot fail: the wiring allows an extension only in mode 4. Only 1,000-byte goes are used, modes 1 and 3 are never run,
  the target byte is checked at the program's end and not when the CPU resumes, and display RAM is avoided.
- **Fix:** one scenario a mode (1, 2, 3, 4): goes of 16, 40 and 128 bytes at places swept over the picture, the last target byte read straight after each go, results equal to JS, `mv_bad` 0.
  One more: mode 4, 4,096 bytes into `$6000`, late lines 0. Plant: the old `mv_hold` gate must be found.
  Keep the mode 0 check. For 1,000 bytes in mode 2, "no extension" still held after the fix.

### 6. MEDIUM (R). The last step to the monitor is never simulated for the SCLD 2
- **Where:** `board_machine_top.v:83,87`: the bench's doublers leave `pix_sc`, `pix_idx`, `pa_a` and `pa_q` unconnected; the SCLD 2 bench stops before the doubler (`:137`, `pa_a` 0).
  So the 9-bit line buffer, the palette's pixel-side port and the choice between stock and palette colour are only linted. By reading, their timing is right.
- **Fix:** a small bench of `ts_doubler` with `scld2_pal` on two unrelated clocks: one frame with stock pixels, palette pixels and a change between them inside a line; the RGB words compared with the expected colours.
  Plant: palette data one clock late. It can run beside the C6 builds, but must pass before C7.

### 7. HIGH for C6 (R). There is no release build, and `--lean` is not one
- **Where:** `fpga/build/build.mjs:35-37`; `ts_top.v:13-25,145-147`. `--lean` removes the tape player and the **USB keyboard's pin 71** and keeps the PC's pin 70: the wrong way round.
  `--lean-report` removes only counters. Section 6 of the brief grades the debug build, which the owner's rule replaces.
- **Fix:** add `--release` (below). A define reaches only `ts_top.v`: pass it to other modules as parameters.

### 8. LOW (R). The board cannot report SCLD 2 or DMA faults
- `sc_late` (`ts_top.v:134`) goes nowhere; `mv_late` and `mv_bad` are not read on the board. The report's picture CRC covers only the stock pixels, so it says nothing about an SCLD 2 picture.
- **Fix, debug build only:** show `late_cnt | {8'd0, sc_late}` in the existing LATE field. No new report field.

### 9. LOW (R). `$08` reads 0 in an SCLD 2 mode
- **Where:** `fpga/rtl/board/ts_gw.v:44`; the lab reads the setting back. The setting itself is kept. Record it as **SC18**; no change.

### 10. LOW (R). A build made now is stamped as changed
- `fpga/PICO_BRIDGE.md` is modified, so the stamp ends in `F`. Build from a clean worktree of the commit, or after its owner has committed it. Do not revert that file.

## C6: exactly what to do

**Before any Gowin build** (one commit each, impacted tests once):
1. Findings 1, 3, 4 and 5; finding 2 if it works in one try.
2. R0 item 2, the `--release` option, with its lint and key tests. R0 item 4 is finding 3. R0 item 3 starts with C6's figures. R0 item 1 comes after C8 and is not needed here.

**What `--release` (define `RELEASE`, folder `ts_release/`) leaves out:** `ts_readback`, `ts_stats`, the CRC, the screen dump, frequency and lock-loss counters, the SDRAM, HDMI, audio peak and key counters; pin 70 and its receiver;
every developer frame on both pins; both 256-byte frame buffers; the serial ROM route in `ts_romctl` (`LOADER_SERIAL` 0; the S1 menu and the SD loader must stay, so do not use `LOADER` 0).
**It keeps:** the Z80 to 4x (TOP = 2), stock video, DMA, doors, the built-in stock ROM, the SD loader, S1 (short reset, long menu), the clock check, AY, HDMI sound, the board speaker, matrix keys,
USB keys on pin 71 (one receiver, one keyboard-only reader, the key table), the tape player, all of the SCLD 2.
- Machine files are the same in both forms; only the top and debug blocks look at the define. Keep the top's port list and hold `uart_tx` at 1.
- **The tape player:** with no serial route its inputs are constant and Gowin may remove it, which would make the release build look about 659 cells too small. Hold its inputs in registers marked `syn_preserve` (not tried).
  Check the module's row: if it is far under 659, add the missing cells and mark the total C, not V.

**Builds** (one at a time, under `out/.heavy.lock`, capped scope):

| Build | Stamps | Use |
|---|---|---|
| `ts --release` | the commit's own, `A1B2C3D4`, `11112222` | the fit answer, medians |
| `ts` (debug) | the commit's own | board checks C7; reported, not the fit |

- Drop F-152's extra `--lean-report` stamp. If the debug build alone does not place or misses timing, build `--lean-report` for C7. That is **not** a no-fit.
- Use a separate folder for each stamp, so no report is overwritten.

**Release passes if** all three stamps place and route with 0 setup and 0 hold violations, and the median worst setup slack is at least 0.3 ns. One stamp that does not place: "placement not robust", report it and go on.
If only 4x paths fail, use F-164's fallback (TOP = 1). Two or more stamps that do not place, or over 46 block RAM: the chip is full, stop.
The size ceilings (12,500 cells, 80%, 40 block RAM) are reported and do not stop work.

**Report:** cells, registers, slices and block RAM (medians); worst setup and hold with the path; Fmax; one row a module, V or E, into the finished-machine table in `fpga/figures/scld2-connected.md`; release and debug side by side.
Expected (C/E): release about 12,300 cells and 36 block RAM, debug about 15,050 and 39. Check that nothing of the SCLD 2 or the tape was pruned.

## Checking the release build on the board, without PC serial

The debug build, from the same machine source, carries the proof (C7: report, typed tests, CRC). The release build gets a short check by hand. It needs the owner, so it does **not** hold up the night.
1. `openFPGALoader -b tangnano20k` to RAM only (USB programming still works; never flash; do not write a card).
2. LEDs: run on, clock-bad off, frame beat blinking, SDRAM ready on. Stock screen on the monitor.
3. S1: a short press resets; held 2 s and released, the boot menu. Choose the Classic+\* set from a card that already has it. The SCLD 2's registers answer only with it.
4. Type with the matrix, then with a USB keyboard through the Pico. The matrix must be wired and the Pico test still waits for a breadboard: with neither, stop after step 3 and say so.
5. There is no tape route yet, so type this. It must print `2`, then show a pale box (128 x 96) in the middle of a black picture; a key brings the stock screen back:

```
10 OUT 39,64: PRINT IN 47: PAUSE 100
20 OUT 39,65: OUT 47,1
30 FOR b=1 TO 2: OUT 39,80: OUT 47,0: OUT 39,81
40 FOR i=1 TO 16: READ a: OUT 47,a: NEXT i
50 OUT 39,82: OUT 47,4: NEXT b
60 PAUSE 0: OUT 39,65: OUT 47,0
70 DATA 0,0,0,0,0,1,192,0,0,0,0,0,0,0,0,0
80 DATA 64,0,48,0,128,0,96,0,0,0,0,0,0,0,0,1
```

   The register sequence was run in the simulator from machine code, with video memory filled with other bytes (V). The BASIC lines were not typed: run them once in the simulator first.
6. Sound over HDMI and from the speaker: `BEEP 1,0`.

This shows that the release build boots, loads from the card, reads keys and shows an SCLD 2 picture. It does not show 0 late lines or a CRC: those come from the debug build.
