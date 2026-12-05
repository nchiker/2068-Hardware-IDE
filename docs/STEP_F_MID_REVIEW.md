# Step F mid-step review (F1-F2), Opus, main session, 2026-12-04

Read: `git diff a29464d..f4521bf` (core/scld2.js, bank-f0/f1/f2.asm, rom-video/tell.asm and build.mjs, the new tests).
Run by hand with real keys: `*mode 1: *draw 1: PAPER 2: INK 7: CLS: PRINT "ONE": *flip` (red ONE shown), a 20-pass
`*draw`/`*flip` loop, `*copy ...,0`, `*camera 64,40` over a circle (centre at screen point 64,48, top wraps, lower band
fixed), `*flip` in mode 0 (J). Screens looked at: `out/owner-f1/*.png`, `out/owner-f2/a-camera-64-40.png`,
`out/motion-words/f1-5`, `f2-3`, `f2-5`. Statement cost against `LET a=1` in the same loop: `*draw` +0.2 ms, `*camera` +1.3 ms.

**Verdict: F1 and F2 are sound. No high findings.** The latch is right with painting on and off (a value written after
line 39 waits for the next frame; one written before is applied at the latest by `tick`). `*show` writes, then reads
`$65`, then waits, in the plan's order. The signed reader's limits are right. Parameter 14 goes back to 0 after a copy.
The builder's differences 1-8 are accepted (1: sprites off only when ERR_NR is not `$FF`, so a typed `*sprite` stays seen).

## Findings (the builder fixes them before F3)
1. **MEDIUM, for F3: where the touch pass runs.** It must run in `tick()` after `latchTo(Infinity)` and before
   `latched = false`, from the live state at that moment (what was shown in the frame that ended). Values written after
   line 39 are still pending then and must not count. Test it with painting on and off (same answers).
2. **LOW: `*camera x,-32768`.** -y does not fit in 16 bits (it stays -32768), so the view lands 64 lines off in
   modes 1-4 (32768 mod 176 = 32, but -32768 mod 176 = 144). Fix: B for y = -32768 (`*camera` range -32767..32767 for y), or
   reduce y modulo 176/368 in the bank before negating. Also say in the docs that y wraps evenly only inside that range
   (176 and 368 do not divide 65536).
3. **LOW: `*load` in the same mode no longer runs `modeto`.** Text windows stay open, the lower screen's size is not set back,
   and in modes 1-2 stock memory keeps the old screen. Keeping the other picture is right (plan 1.3 item 9). Make the rest
   a choice: either close the windows as before (a `$41`-free way) or state it. Add a test either way, and put it in the docs.
4. **LOW: `*copy ...,p` in modes 1-2 with p equal to the drawn picture** takes the copy-from path and skips the stock-memory
   copy, so `POINT` misses a copy that the plain form would have made. When p = drawn, take the plain path.
5. **LOW: held cells when `$47` changes** (plan section 9). `drawOn` flushes marked cells but not held ones (mark 2): at
   `release()` they are drawn into the new picture. No BASIC path is known to reach it (the report fix enters the bank
   with nothing held), but machine code writing `$47` while the video ROM bank is in can. Draw held cells into the old
   picture in `drawOn` (as the flush does), with a chip test.
6. **LOW: INPUT with drawn not equal to shown** stays a stated limit (as tested). The manual must say it, with the fix:
   `*show` the drawn picture (or `*draw` the shown one) before `INPUT`.
7. **NIT:** `rom-compare` was run after F1 only. The full suite at the end of F covers it.

Not tried on a Pi 400.
