# Why `DRAW` in mode 2 is slower than stock (study, 2026-12-04)

Read-only study by a Sonnet agent; checked by the main session. V = read or measured, I = inferred.
Owner's yes on a fix (2026-12-04): fixes 1 and 2 below, after E0, mode 0 staying stock byte for byte.

**Measured (V):** one `PLOT 10,10: DRAW 150,100` (150 pixels), stepped in the core: mode 0 729 T a pixel, mode 2 889 T (+159,
+22%). PLOTBC + SCRMBL: 357 T against 498 (+141); the out door's `RET` adds 12. ATTBYT and the DRAWLN loop cost the same in
both. No contention difference. The speed test (60 `DRAW`s: 164 against 192 frames) implies about 217 T a pixel; about 58 T
a pixel is not yet found (I).

**Where the time goes (I, from instruction timings):**
1. `rom-video/plot.asm:31-42`, the "pixel coming" message: about 88 T a pixel; saving and restoring SELECT is about 30 of it.
2. `rom-video/plot.asm:44-46`, `push hl / ld hl,od / ex (sp),hl` to make ATTBYT return through the out door: about 40 T,
   plus the 12 T `RET` at `od`.

**Fixes, ranked (all in the bank's copy; mode 0 untouched):**
1. **Own ATTBYT copy ending in `JP od`** (about -40 T a pixel, about 35 bytes, low risk; check ATTBYT's exits and callers):
   192 to about 187 frames (I).
2. **Do not save SELECT** if the door guarantees the ROM register set is selected while the bank is in (`tell.asm:4`
   suggests so): about -30 T, medium risk (every exit, error and interrupt path). **Main session check: doubtful.** The
   comment at `plot.asm:32-33` says SELECT holds *the program's* chosen register, which a BASIC program may have set with
   `OUT`; dropping the restore would change what the program sees. Build only if the builder proves no program-visible change.
3. 1 + 2: about 192 to 180 frames (I); still slower than mode 0.
4. **The chip's line command 7 in modes 1-2** (as modes 3-6, stock's rule): mode 2 faster than mode 0 (I). High risk: the
   chip must write stock memory for `POINT`/`SCREEN$` and match stock pixels in every INVERSE/OVER/colour case. FPGA-feasible.
   Not approved; for the owner.
5. **Leap's line code (A10)** with a per-pixel message: about 2x, about 300 bytes; high risk, pixels differ from stock.
   Not approved; for the owner.

Not tried on a Pi 400.

**Built (2026-12-04):** fix 1 only (`rom-video/plot.asm`: own ATTBYT copy ending in `JP od`). 60 `DRAW`s: mode 2 192 -> 182 frames (V). Fix 2 not built
(it would change what a program sees in port `$27`). The unexplained ~58 T a pixel: about 25 T is contention waits; see `STATUS.md`.
