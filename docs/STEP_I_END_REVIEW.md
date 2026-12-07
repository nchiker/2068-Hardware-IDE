# Step I end review (092d6f7..541bc7a; weight on I3, the mid review fixes, I4)

Reviewer: Opus, 2026-12-06. Read: the whole diff, `rom-ext/commands/bank-f2.asm` (`soundcmd`), `gate.inc` (`ends`,
`setreg`, `leave`, the error exits), `lib.inc` (the fast `NUMBER`/`TAKEBYTE`), `core/sound.js`, `core/config.js`,
`demos/chips.bas`, the docs changed in I4, `STEP_I_PLAN.md`, `STEP_I_MID_REVIEW.md`. No code edited.

**Nothing serious.** `*sound` is sound in every path I could find, the mid review's findings are all dealt with, and
the docs claim what was run. The findings are a doc sentence that is not quite true, stale comments and labels, and
two cosmetic points.

## Run
- `sound-cmd` 39, `sound2` 33, `sound2-mix` 10, `demos chips` 9 (27 s from load to end), `demo-listings` 38,
  `demos-page chips` 2, `ui-layout` 173 (ten demo buttons fit at 800x600), `sound2-speed` (second chip 0.134 ms a
  frame, load 1.5): all pass, and the counts match `STATUS.md` and `COMMANDS.md`.
- `programs`, `rom-compare`, `rom-compare-video` (through `tests/run.mjs`) were skipped by the runner: they passed at
  19:27-19:30 (after 020e935), and nothing they use has changed since. I4 changed no core file.
- `buildCommands(homeRom)` is byte for byte `roms/commands.bin` (`sound-cmd` tests the fresh build, so this matters).
- Throwaway probes (`/tmp/claude-1000/s/882323308445/scratchpad/probe1.mjs` to `probe4.mjs`):
  - Stored and run: `*sound 2,8,1 ;9,2`, `*sound 2,8,1; 9,2`, `*sound 2,8,(1);9,(2)`, `*sound 2 , 8 , 1 ; 9 , 2`,
    `*sound 2,8,1: *sound 2,9,3`. All write R8 and R9 correctly.
  - `*sound 2,8,q` gives `2 Variable not found`; the next `*sound` works. `*sound 2,8,"a"` is refused when entered.
  - `ON ERR` catching `*sound 2,8,1;16,0` 300 times: SP ends at `$61FA`, the same as the stock-`SOUND` control.
    2,000 passes of `*sound 2,8,i/8;9,1` in a `FOR` loop: SP is still `$61FA`. No stack leak on the normal path or
    the error path.
  - The stock AY's writes at boot match the `ACCURACY.md` claim (`7=64, 14=0, 7=<old>, 14=255`, from `$637E` and
    `$63D0` in RAM).
  - `NEW` with chip 1 playing a tone on A and an envelope on B, with tone on: both stop, R7 becomes `$3F` (port A
    still an input), R9 becomes 0, and R8 keeps 15. With a fixed volume and tone and noise off (a DC level), `NEW`
    leaves chip 1 alone.
  - Stock `SOUND` with values out of range (finding 1).
- The two FPGA core pages (fetched): JT49 is GPL-3.0 and `dnotq/ym2149_audio` is BSD-3-Clause, as written.

## Z80 of `*sound`, checked by reading (and the probes above)
- **Stack.** Checking pass: `push af` (A is junk), the pairs, then `pop af` before `call ends`. `ends` then pops its
  caller and "end of statement", as it expects. Running: the chip stays under each pair (`pop de`, `pop bc`,
  `push bc`). `.done` pops it before `ends`/`DONE`, so "end of statement" is on top for `leave`. The errors
  (`outofrange`, `nonsense`, stock's own reports from `TEM6`/`FP2A`) leave with words still on the stack, and stock's
  report resets SP from `ERR_SP`. The `ON ERR` probe confirms this.
- **Registers.** D = value (from `push af`), B = chip 0/1, A = register. Chip 1: `out ($F5),a` / `out ($F6),a`, the
  same as stock. Chip 2: `setreg` with B = `$80+r` and C = value. The chip range check (`dec a`, `cp 2`) rejects 0
  (giving `$FF`) and 3 or more.
- **`$27`.** `setreg` changes it and `leave` puts back the register chosen on entry (`sound-cmd`'s last check).
  An interrupt between `setreg`'s two `OUT`s is harmless if the player saves and restores `$27`, which is the design.
  On chip 1, `$F5` is exposed exactly as stock `SOUND` exposes it.
- **Fast numbers.** Only a number followed by `,` `:` or ENTER takes the fast path. A value followed by `;` goes to
  stock's `TEM6`, so the `ld hl,(CHADD)` / `cp ';'` after it sees what stock left. The spaces probes confirm this.
  No caller reads the flags or registers in which the fast path differs from stock's (see finding 2).

## Findings, most serious first

### 1. Low (verified by running): `COMMANDS.md` says `*sound` takes pairs "as `SOUND`", but stock `SOUND` never reports B
`docs/COMMANDS.md:160-161`. "the pairs as `SOUND` takes them" and "(pairs before the bad one have been written, as
with `SOUND`)" suggest that `SOUND` also stops with B at a bad pair. Stock `SOUND` (probe3) does not check the range at
all:
- `SOUND 16,5` writes "register 16".
- `SOUND 8,256` writes 0, `8,300` writes 44, `8,-1` writes 1, `8,65535` writes 255.
- All of these end in `0 OK`. (`SOUND 255,1` gives `C Nonsense in BASIC`.)

So `*sound 1,...` is stricter than `SOUND` on the same chip. A program converted from `SOUND 8,-1` to `*sound 1,8,-1`
stops with B. The range check is the plan's choice (`STEP_I_PLAN.md` section 2) and is fine. Only the comparison is
wrong.

Fix (docs only): "the pairs written as `SOUND` writes them, in order. Unlike `SOUND`, which writes the low byte of any
register or value up to 65535, `*sound` refuses a register over 15 or a value over 255 with B; pairs before the bad
one have been written."

### 2. Low (reading): the fast-number audit comment in `lib.inc` does not list `*sound`
`rom-ext/commands/lib.inc:145-153`. This comment lists every caller of the fast `TAKEBYTE` and `NUMBER`, and says
what each reads afterwards. It was written so that a later change to the fast path could be checked against it.
`soundcmd` is not listed:
- It calls `TAKEBYTE` three times. The next instructions are `dec a`, `push af` and `cp 16`. The flags pushed by
  `push af` end up in E and are never read.
- Its `NUMBER` is followed by `bit 7,(iy+1)`, which is not in the list "COMMA, `ends`, optnum or a ld hl,(CHADD)".

Both are correct today; only the audit is incomplete.

Fix: add `soundcmd` to the `TAKEBYTE` line of the F2 list, and `bit 7,(iy+1)` to the `NUMBER` line.

### 3. Low (reading): the FPGA document still gives the second AY `$80-$9F`
`docs/FPGA_ARCHITECTURE.md:62`, `:70`, `:96`. The block diagram and the table say "`$80-$9F` second AY".
`HARDWARE_CONTROL.md`, `COMMANDS.md` and section 3.8 say `$80-$8F` is the chip and `$90-$9F` is kept for sound. A
reader of the table alone would decode 32 registers. `MACHINE_PLAN.md:188` (the whole sound range) and `:422` (followed
by the "Built" note) are fine.

Fix: "`$80-$8F` second AY (`$90-$9F` kept)" in those three places.

### 4. Nit (reading): a check's label does not match its bounds
`tests/demos.mjs:265`. The label says "around E to F (660 to 700 Hz)", but the check accepts 650 to 790 Hz, which
includes a G (782 Hz). It printed 660.2.

Fix: tighten the check to `tune < 710`, or change the label to the range actually accepted.

### 5. Nit (screen looked at, `out/demos/chips-both.png`, `chips-end.png`): the drum is magenta
`demos/chips.bas:66` (`INK 3`). The yellow "CHIP 2, new: tune and drum" heading and the STATUS line ("yellow for chip
2 and cyan for chip 1") set up a colour key, but chip 2's drum row is magenta. The demo is otherwise clear: the
captions say which chip plays at each stage, and the last screen shows the form.

Fix: `INK 6` for the `*`, or leave as is (the row sits under the yellow heading).

### 6. Note (reading): `NEW` also changes chip 1 when nothing is heard
`core/sound.js:30` (`sounding`). A channel whose volume is on the envelope counts as sounding even after a one-shot
envelope has decayed to 0. In that case `NEW` sets chip 1's R7 bits 0-5 and that channel's volume to 0, where stock
writes nothing. Nothing audible changes, the rule is the one written in `COMMANDS.md`, `STEP_I_PLAN.md` and
`FPGA_ARCHITECTURE.md` 3.8, and `programs` and the `rom-compare` suites do not reach this case.

No change is needed unless the owner wants stock-exact registers here. That would need the envelope's state (shape
and position), which in an FPGA is the core's internal counter, not a register.

### 7. Note: I4's STATUS line does not name `programs`/`rom-compare`
The plan asks for both after every part. I4 changed no core file and the runner shows both unchanged since their pass
after 020e935. Fix: name them in the step-end STATUS line, with the end review.

## Checked and fine
- **Mid review findings.** 1 and 2: `NEW` zeroes chip 2's R8-R10 and the volume of a chip-1 channel on the envelope.
  3 to 6: the new tests are there and pass. 7: section 3.8 of the FPGA document describes the second write path and
  why the AY must be inside the FPGA.
- **Docs claim what was verified.**
  - Test counts and speed figures match runs.
  - "Not tried on a Pi 400" is said, and "the sound has not been listened to" is said honestly.
  - The FPGA note says nothing is designed, synthesised or measured, and marks the LUT figures I.
  - "every 16 ticks, 1.764 MHz" is right for the 28.224 MHz master clock (`core/clock.js`).
  - "about 1 ms" for a number followed by `;` agrees with `STEP_G_PLAN.md` (3k T more a number).
  - `ON ERR` is not a report: the door is on `$0EC8`, which a trapped error does not reach.
  - The README now says "ten demos" (`ui-behaviour` 10).
- **App.**
  - `pushSound`'s addition is marked, and `CREDITS.md` and the file header say so.
  - The `main.js` loudness count now includes chip 2.
  - The CSS change keeps ten demo buttons inside 800x600 (`ui-layout`).
- **Demo.**
  - It explains itself on screen: a caption for each stage, which chip plays what, the form at the end.
  - It stops both chips' volumes after each stage (line 9170) before the report also sets R7.
  - Its periods are right: C3 131 Hz bass, C5-G5 melody (period 211 gives 522 Hz), the echo an octave up.
  - It ends with `0 OK, 9990:1`, and both chips are quiet after.
