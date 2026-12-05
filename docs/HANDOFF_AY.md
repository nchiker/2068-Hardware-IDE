# Handoff: the next item, the second AY (written 2026-12-05)

**Owner's order (memory "next after F"):** step G (done, 81153e5), `*speed` (step H, done and pushed, e0a0340), **the
second AY**, then **function words** and the demos changed to use them (`HANDOFF_SPEED.md`, last section). A new
session starts the AY here. Read CLAUDE.md, the top of `docs/STATUS.md`, then this.

## Where things stand
- Branch `basic-video`, pushed to e36d180. Nothing open from step H (owner accepted the rom-compare differences at
  speed and the 1x host cost: `STEP_H_PLAN.md` 4a).
- `demos-page` can fail under a loaded full suite (the Files demo's second run, "J Invalid I/O device"); alone it
  passes 20 of 20 (2026-12-04 and 2026-12-05). Not investigated: worth a look if it happens again.

## What is already agreed (V)
- `MACHINE_PLAN.md` 4.10 (line 421): a second AY at `$80-$9F`, **each of its registers a hardware register of its
  own**; stock AY and its joystick port unchanged; `*sound chip,register,value`; `NEW` silences both; FPGA: AY cores
  exist. Also line 500 ("11. Second AY: each register its own") and the `NEW` row at line 193 ("sound silenced").
- `HARDWARE_CONTROL.md`: registers `$80-$9F` are sound (line 67); `$04` bit 2 = "more sound" fitted (line 52).
- `ROM_PLAN_FEATURES.md` section 11 (line 137): stock `SOUND` (`$2128`) writes registers 0-16 to `$F5`/`$F6`; the
  report path (`$0EC8`) writes register 7 = `$FF` on the stock chip only; `STICK` selects register 14. Suite protects
  chip one's write order.
- `PROJECT_PLAN.md` phase 9 (line 190): "A demo plays on both chips; stock ROM still boots; the stock AY's register log
  is unchanged."
- `FPGA_ARCHITECTURE.md`: both AYs clocked every 16 ticks (1.764 MHz, line 400); "AY 1 + AY 2 + beeper -> sigma-delta
  audio" (line 70); "two AYs and beeper mix" 800-1,200 LUTs (line 513).

## What exists in code (V, read 2026-12-05)
- `core/sound.js` (110 lines): the stock AY (TSRun's `core/tsrun/ay.js`, credited), the speaker and tape mixed to four
  sample channels `ula, a, b, c`; its own time in video T-states, so CPU speed does not change pitch. Ports `$F5`
  (select, write only: not readable, `sound.js:77`) and `$F6`. Joysticks on port A, A8/A9 pick the stick.
- `app/tsrun/sound.js:296-305` interleaves the four channels for the worklet; `setSoundStereo` pans A/B/C (near,
  centre, far) or sums them as the one analogue output does.
- `core/config.js:26` `sound: ['ay-8912']`: the slot exists with one choice. `core/hwregs.js`: register `$27` **reads
  back** (`portRead` returns `selected`), unlike the AY's `$F5`.
- Not built: the second AY, its registers, `*sound`, silencing on `NEW` and reports, a demo.

## Unknowns to settle in the plan (whole plan first, then the owner's yes)
1. **"No shared select" is only half true:** the second AY's registers are reached through `$27`/`$2F`, which is a
   select too. The gain is that `$27` reads back, so an interrupt player can save and put it back; the stock AY's `$F5`
   cannot be read. Say this plainly; decide whether stock AY registers should also appear at `$90-$9F` (so a player can
   drive both chips the safe way), or `$90-$9F` stay kept.
2. **How BASIC reaches it:** `*sound chip,register,value` (agreed), or also stock `SOUND` with a chip number (feature
   11 says `TEM5` parsing allows a separator: needs a ROM change, which mode 0 forbids, so probably `*sound` only).
   `*sound` with several register/value pairs, as `SOUND` takes (`SOUND 7,62;8,15`)? Chip numbers 1 and 2, or 0 and 1?
3. **Silence on reports:** stock writes register 7 = `$FF` on chip one at every report. Should chip two also go quiet
   at a report (error, BREAK, STOP, "0 OK")? Through which door (the report path is already a door in modes 1-6;
   in mode 0 the start-up door only covers `NEW`)?
4. **Which chip:** AY-3-8912 like stock (one I/O port, unused) or AY-3-8910/YM2149 (the FPGA cores are mostly YM2149:
   envelope steps differ, 16 against 32). Registers 14-15 of chip two: read 0, `$FF`, or what was written?
5. **Mixing and stereo:** two chips summed may clip: what level each? With the app's stereo setting, where does chip
   two go (the same A/B/C spread, or chip one left and chip two right)? The worklet takes four channels now; it needs
   three more or a mix before it.
6. **The lab:** a sound slot choice (`ay-8912`, `two-ay`), or fitted with the command hardware? `$04` bit 2.
7. **Pi 400:** the second AY is more host work per sample (measure with `tests/bench.mjs`); sound goes out over HDMI,
   which is untested (`PI_HARDWARE.md:96`). Not tried on a Pi 400.
8. **FPGA note:** a second YM2149-class core, a mixer, the sigma-delta output (or I2S to a DAC: outside part); the
   AY's clock enable from the 28.224 MHz clock. Name a core and its licence; LUTs from published results (I).

## Tests to plan
- Mode 0 stays stock: `programs` 26 SAME, `rom-compare` and `rom-compare-video` the same; the stock AY's register log
  unchanged when chip two is fitted (phase 9's rule).
- Chip two's registers: every register written and read back through `$2F`; `NEW` silences both; reports (per 3).
- A tone on chip two only reaches the samples (and only chip two's channels); both chips together; level within range.
- The owner's typed test with real keys, success visible (for example `*sound 2,8,15` then a tone, and the screen
  shows `0 OK`; the test checks the samples).
- A ready-to-run demo that explains itself on screen (memory "demos must show and explain"): music or effects on both
  chips at once, saying which chip plays what. A speed test (host cost per frame with two chips).

## How to build it (CLAUDE.md "How we build")
- Main session writes `docs/STEP_I_PLAN.md` with the parts, the owner's questions first (the unknowns above), the
  tests and the typed test; asks the owner; then one Sonnet builder runs the parts straight through, committing each;
  two reviews by the main session (mid, end); full suite by a Haiku agent with `node tests/run.mjs --all --jobs 6`;
  ask the owner before pushing.
- Housekeeping: commit by path while a builder works (`git commit -m ... -- <paths>`); never `pkill -f` with a pattern;
  a builder Agent call is refused in auto mode (ask the owner to leave it).

## After the AY: function words
See `HANDOFF_SPEED.md`, last section: the FN door, then replace Motion's `*TOUCH 60000` + `PEEK` and Speed's
`OUT 39,9: IN 47` with functions.
