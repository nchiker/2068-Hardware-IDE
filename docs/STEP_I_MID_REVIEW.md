# Step I mid-step review (I1 and I2, 092d6f7..47c9513)

Reviewer: Opus, 2026-12-06. Read: the committed diff, `docs/STEP_I_PLAN.md`, `core/hwregs.js`, `core/doors.js`,
`core/bus.js` (`watchFetches`), `core/tsrun/ay.js` (`ayReadReg`), the worklet, the stock listing around `$0EC8`
(Technical Manual, page 152). Run: `tests/sound2.mjs` (27 pass), `tests/sound2-mix.mjs` (7 pass), and one throwaway
script (`/tmp/claude-1000/s/882323308445/scratchpad/env.mjs`). Not run: `programs`, `rom-compare`, `sound2-speed`
(a builder is using the machine).

**Nothing serious.** The stock machine is unchanged: every new line in `core/sound.js` sits behind `if (ay2)`, the
machine only creates the sound device earlier (the device order is the same), and the second chip is fitted only with
the command hardware, which the app gives only with the stock HOME ROM. `$0EC8` is the report path
(`LD A,7: OUT ($F5),A: LD A,$FF: OUT ($F6),A`), reached from `M0E8D` for every report except when `ON ERR` is set,
where chip one is not silenced either. Several watchers on one address are allowed (`bus.watchFetches`), so the new door
does not displace another. The mix adds `a2 b2 c2` to the right slots, and the worklet clamps after its DC block.

## Findings, most serious first

### 1. Medium (verified by running): an envelope tone on chip two survives `NEW`
`core/sound.js:133` and `:137`. `NEW` writes only register 7 = `$FF` to chip two. A channel with its tone and noise off
but its volume on the envelope (bit 4) and a repeating envelope shape plays the envelope as a waveform (the AY "buzzer"
trick), and register 7 does not stop it.

Scenario: chip two R7=`$FF`, R8=`$10`, R11=8, R12=0, R13=`$0A`. `a2` plays at 430.7 Hz. Type `NEW`: still 430.7 Hz,
R7 255, R8 16. `MACHINE_PLAN.md` 4.10 says `NEW` silences both chips.

Fix: at start-up, chip two is ours with no stock to match, so silence it fully: R7 = `$FF` and R8-R10 = 0 (or all
registers 0 and then R7 = `$FF`). Add a `sound2` check with the envelope set-up above and `still(a2)` after `NEW`.
Reports: the owner chose "quiet as chip one does", and stock's report write does not stop an envelope tone on chip one
either (the same script, chip one: `0 OK` leaves it playing), so leaving reports at R7 only is consistent; say so in the
docs at I4.

### 2. Low (verified by running): the same envelope tone on chip one counts as "not sounding"
`core/sound.js:30`. `sounding` needs tone or noise on. The script's envelope tone on chip one survives `NEW` (430.7 Hz
after). This follows the owner's wording ("a volume in registers 8-10 with tone or noise on"), so it is not a bug
against the plan, but the plan's intent is that a playing chip one goes quiet at `NEW`. Fix (owner's call, since it
writes more than the tone and noise bits): when a channel has the envelope bit with tone and noise off, also clear that
channel's volume. Or record the gap in `ACCURACY.md`/`COMMANDS.md`.

### 3. Low (reading): channels B and C of chip two are never driven by a test
`tests/sound2.mjs:17,110-117` drives only channel A (`tone` writes R0, R1, R7=`$3E`, R8). `tests/sound2-mix.mjs:49-55`
places only `a2`. A swap of `b2`/`c2` in `ayTakeSample(ay2, ...)` (`core/sound.js:72`) or in `pushSound`
(`app/tsrun/sound.js:313-315`) would pass every test. Fix: in `sound2`, one tone per channel with three periods and
check each lands in its own `a2`/`b2`/`c2`; in `sound2-mix`, check that `b2` matches `b` and `c2` matches `c` in
stereo (C leans right).

### 4. Low (reading): "changes neither chip" checks one register of one chip
`tests/sound2.mjs:40-42`. "The first chip is untouched" looks at chip one's R0 and R8 only; "$90-$9F ... changing
neither chip" looks at chip one's R0 only and never at chip two. A part that also claimed `$90-$9F` write-only, or
mirrored writes into chip two, would pass. Fix: copy both register files before the writes and compare all 16 after.

### 5. Low (reading): "nothing is heard" uses `pitch() === 0`
`tests/sound2.mjs:60`. `pitch` counts rising crossings; noise or a sound with no clean crossings could still count as
"nothing heard", and `still`, written for exactly this in `tests/sound-lib.mjs:21`, is not used. Fix: `still(heard[n])`
for all six channels.

### 6. Low (reading): the full-scale test cannot tell "limited" from "never near the limit"
`tests/sound2-mix.mjs:22` says `play` returns "the largest raw level before the limit", but it returns only
`[left, right]`. The check at line 60 passes whether the clamp acted or the mix never got near 1. (It printed 1.000, so it
did clamp here.) Fix: compute the raw peak (before the clamp) in the test and check it is above 1 while the output
is at most 1; or correct the comment.

### 7. Note for I4's FPGA text (reading)
`core/sound.js:137` changes chip one's register 7 without a CPU write and without touching chip one's register
select. `STEP_I_PLAN.md` section 5 mentions only the second chip and the `$0EC8` comparator. In an FPGA this needs a
second write path into chip one's register file (fine for an AY core in the FPGA), plus the "is it sounding" test on
R7-R10; with an outside AY chip it would have to select register 7 and so lose the program's chosen register. Say which
in the I4 FPGA note.

## Checked and fine
- `$04` bit 2 is set only when fitted; no other part, demo or test reads that bit.
- Register 15 reads `$FF`, register 14 reads `$FF` as an input (`ayReadReg`); masks match an AY-3-8912.
- `$27` reads back; `$90-$9F` read 0.
- Boot and an idle `NEW` write the same to chip one as stock and leave the same registers (`sound2`, three cases).
- Reports in `*mode 1` (video ROM in chunk 0) also silence chip two.
- `reset()`, `resync()`, the skip-ahead and the silent run all include chip two.
- `CREDITS.md` and the header of `app/tsrun/sound.js` say it is no longer copied unchanged; the worklet still is.
- All `fitNewParts` and `video(scld)` callers were updated (only `spike/` still has the one-argument form).
