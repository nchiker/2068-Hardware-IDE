# Step F end review (F3-F4 and the whole step), Opus, main session, 2026-12-04

Read: `git diff 699bdeb..e0420d6` (core/scld2.js sprites, bank-f0.asm words, rom-video/tell.asm report patch, the demo, the docs).
Run by hand with real keys (mode 1): `*box` + `*shape 0,20,20`, `*sprite 0,100,50,0` (256 yellow pixels in its box, none
outside), `*sprite 1,108,58,0` and `*hit 60000,0,1` (1), sprite 1 moved with the shape left out and `*hit` again (0), `PAUSE 3:
*touch 60000`, `*hide 0` (gone), `*sprite 0,100,50` (back, shape kept), sprite 64 / f 4 / `*hide 64` (B), BREAK in a sprite loop
(report seen, sprites off), `CONTINUE` (sprites on), mode 0 (J). Demo: 60 frames across flips, the wall in both pictures in
every frame. Screens looked at: `out/owner-f3/*.png`, `out/motion/b-running`, `e-score`, `f-crashed`.

**Verdict: the step is sound. No high findings.** The chip's sprite compose, the touch pass (in `tick` after the latch, as the
mid review asked), `$84` from the shadow, the go bit, the 16-a-line limit and the band are right. The words read their numbers
the same way in both passes. The report patch turns sprites off only when ERR_NR is not `$FF`.

## Findings (the builder fixes them; then the full suite)
1. **MEDIUM: `*touch` and `*hit` accept addresses from 23734 (`$5CB6`), inside the 2068's system variables.** The 2068 adds
   ERRLN `$5CB6` to STRMN `$5CCB` after the Spectrum's set (Technical Manual p. 392: ERRLN, ERRC, ERRS, ERRT, SYSCON, MAXBNK,
   CRCBN, MSTBOT, VIDMOD, ARSBUF, ARSFLG, ADATLN, DTLNLN, STRMN). `*touch 23734` writes over SYSCON and VIDMOD. Fix: the
   lowest address is 23756 (`$5CCC`), in `LOWADDR`, `COMMANDS.md`, the manual, and a test at 23755 (B) and 23756 (works).
2. **MEDIUM: the speed text is wrong.** `COMMANDS.md` (and the F4 STATUS line) say a `*` statement costs about 5 ms and a
   `LET` about 2 ms. Measured in one loop, mode 2, 200 passes, FRAMES: `FOR ... LET a=1: NEXT` 8.3 ms a pass, with
   `LET a=1: LET a=1` 10.6, with `*hide 0` 9.1, with `*sprite 0,i,50,0` 16.3. So a `LET` is about 2.3 ms, `*hide 0` about
   3 ms, and `*sprite` with four numbers about 10 ms: the cost grows with the numbers read, not a fixed 5 ms. Measure each row
   against a `LET` in the same loop and correct the text. (The owner chose making `*` statements cheaper as the next step,
   after F is pushed: do not fix it in F.)
3. **LOW: the demo's wall after typing.** In `tests/motion.mjs` the line typed after BREAK
   (`LET s=0: LET a(1)=x: ...: GO TO 110`) is long enough to grow the lower screen over line 21, so stock blanks that row,
   wall included, on the picture shown then. After `GO TO 110` the wall flickers (in one picture only): `out/motion/e-score.png`
   has no wall. An owner doing the same meets it. Fix: a re-entry line in the demo that draws the wall on both pictures again
   (and the test goes there), or the test types shorter lines; say which in the STATUS line.
4. **LOW: 16-colour modes and the background colour.** The touch pass compares a 0-15 picture colour with the whole `$63`,
   so `*touch a,b` with b over 15 in modes 1, 3 and 5 makes every pixel "the background was touched". Compare the low 4 bits in
   16-colour modes (the plan's open question 9), with a test, and say so in `SCLD2_REGISTERS.md`.
5. **NIT:** `$64` := 0 at a real report also drops a pending go. That is right (sprites off), but say it in the register text.

Not tried on a Pi 400.
