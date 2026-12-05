# Step F fresh review (motion: two pictures, view offset, sprites), independent, 2026-12-04

Read: `git diff a29464d..9687ea7` for `core/scld2.js`, `rom-ext/commands/bank-f0.asm`, `bank-f1.asm`, `bank-f2.asm`,
`rom-video/tell.asm`, `rom-video/build.mjs`, against `STEP_F_PLAN.md` (section 7a) and `SCLD2_REGISTERS.md` ("Built
differently, step F"); also `core/machine.js`, `hwregs.js`, `raster.js`, `clock.js`, `scld.js`, `gate.inc`, `lib.inc` and the
four step F tests. The two earlier reviews were read only after this list was finished (last section).

Everything was run on a copy of commit `9687ea7` (`git archive` into the scratch folder), so the step G work in the
repo was neither read nor touched. No file in the repo was changed but this one. Not tried on a Pi 400.

Marks: **V** = shown by a scratch test that was run (its output is given); **I** = by reading only.
Scratch tests: `/tmp/claude-1000/s/937163864982/scratchpad/freview/<name>.mjs`, run as `node <name>.mjs` from that folder
(they import from `/tmp/claude-1000/s/937163864982/scratchpad/freview/snap/`, the copy of `9687ea7`).

**Verdict: no HIGH finding. 2 MEDIUM, 5 LOW.** The latch, the display and the touch pass held up against two fuzz tests
(section "Checked and found right"). The two MEDIUM findings are both about a guarantee the docs give that the code
does not keep: "each `*sprite` statement is all or none", and "no flicker" on a real chip.

## MEDIUM

### M1 (V). A `*sprite` statement is not all or none: a sprite can show for one frame at a place never asked for
- **Where:** `rom-ext/commands/bank-f0.asm:628-711` (`spritecmd`: the six record bytes go out one by one, then
  `$64` := 3 at line 707), `:715` (`hidecmd`); `core/scld2.js:194` (the latch copies the whole shadow while go is set)
  and `:1066` (a `$61` write first applies the latch, then stores the byte).
- **What happens:** go is one bit and stays set from the moment a `*sprite` sets it until line 39. The next `*sprite`
  (of another sprite, or the same one in the next loop pass) writes its record while go is still set. If line 39
  comes between its bytes, the latch copies a record with the new x and the old y. `COMMANDS.md` ("so each `*sprite`
  statement is all or none") and the plan (1.5, decision 3) say this cannot happen. The torn place also goes
  through the touch pass, so a sprite that jumps a long way (a new enemy, a shot put back) can report a touch it never had.
- **Reproduction, chip only** (`a-go-tear.mjs`): sprite 0 written whole with go before line 39, sprite 1's bytes
  across line 39.
  ```
  start: live sprite 1 x,y = 10 10
  this frame shows: sprite 0 at 50 50  sprite 1 at 50 10 (x is new, y is old: never asked for)
  next frame: sprite 1 at 50 50
  ```
- **Reproduction, BASIC with real keys** (`b-go-basic.mjs <speed> <frames>`): mode 2,
  `10 FOR i=0 TO 100: *sprite 0,i,i,0: *sprite 1,i,i,0: NEXT i: GO TO 10`; at every frame end the live record must be
  on the diagonal.
  ```
  CPU 1x, 12000 frames, sprite 1 moved 7791 times: 15 frames showed a sprite at a place never asked for
  first: frame 175: sprite 0 live at x 21, top line 140 (PLOT y 20); on the diagonal y would be 21
  ```
  About one frame in 800 at 1x (the six OUTs take about 270 T of a 58,688 T frame, and go is nearly always pending).
  At other speeds, same program: 2x 0 in 6,000 frames, 4x 4 in 6,000, 8x 0 in 12,000. At 2x and 8x this loop's writes
  land at a few fixed places in a video line (the contention model lines the statements up: at 8x the time between two
  `*sprite` statements is a whole number of lines), and none of those places straddles line 39; another program's will.
- **Suggested fix:** in `spritecmd` and `hidecmd`, write `$64` := (its bit 0) before the first record byte, so go is
  clear while the record is written, then set go as now. Statements whose go was still pending then go live together
  with this one, a frame later at worst. Tried by making every `$60` write clear go first (the same effect, done in the
  test, not in the bank): `node b-go-basic.mjs 1 12000 fix` gives
  ```
  WITH THE FIX CPU 1x, 12000 frames, sprite 1 moved 7655 times: 0 frames showed a sprite at a place never asked for
  WITH THE FIX CPU 8x, 12000 frames, sprite 1 moved 11878 times: 0 frames showed a sprite at a place never asked for
  ```
  (At 8x 122 of 12,000 moves came a frame late: that is the cost.)
  A chip-side alternative (a `$60` write clears go) changes the register rule for machine code too; the bank fix does not.
  Add the BASIC test above to `tests/motion-words.mjs` (it needs no painting and takes 4 s).

### M2 (V for the timing, I for what a chip would show). `$46` does not wait for the engine: a picture can be shown while the engine is still drawing it
- **Where:** `core/scld2.js:1064` (`$46`: `latchTo`, no `waitFree`; `$47` at `:1074` does wait);
  `rom-ext/commands/bank-f0.asm:467-476` (`showcmd`) and `:478-507` (`flipcmd`: `$46` is written first, the `$47`
  write that waits comes after).
- **What happens:** the simulator draws a command's pixels at once and only charges the time (`busyUntil`). A real
  engine is still writing pixels during that time. `*flip` right after a big `*box` or `*copy` writes `$46` while the
  engine is busy, and line 39 can come before the engine is done: an FPGA would show the picture half drawn for
  that frame. The simulator cannot show it, so "no flicker" (plan section 0; the demo's claim) is proved only for the
  simulator. This is an FPGA-form difference that nothing states.
- **Reproduction** (`h-flip-busy.mjs`): at each `$46` write, is the chip's busy bit (`$52` bit 7) still set at the
  coming line 39?
  ```
  mode 6  *box 0,0,512,368: *flip: GO TO 10: 401 flips; at 200 of them the engine was still busy when line 39 came (up to 5.7 ms of drawing still to do)
  mode 6  CLS : *flip: GO TO 10: 119 flips; at 0 of them the engine was still busy when line 39 came (up to 0.0 ms of drawing still to do)
  mode 4  *box 0,0,512,176: *flip: GO TO 10: 482 flips; at 361 of them the engine was still busy when line 39 came (up to 3.9 ms of drawing still to do)
  ```
- **Suggested fix:** `$46` waits for the engine like `$47` (`waitFree(tick)` in the `$46` write; one line), or
  `showcmd`/`flipcmd` wait for `$52` bit 7 to clear before writing `$46`. Interrupt code that writes `$46` while the
  main program runs a command then waits inside the handler; if that is not wanted, do the wait in the two words only
  and state the rule for machine code. Either way say it in `SCLD2_REGISTERS.md`. Not designed in an FPGA.

## LOW

### L1 (V). `*draw` and `*show` leave a word on the stack when a line is only checked
- **Where:** `rom-ext/commands/bank-f0.asm:440-442` (`onepicture` calls `ends`); `gate.inc:150-151` (`ends` drops
  exactly two words: its caller and stock's "end of statement").
- **What happens:** `ends` is written to be called from the command itself. Called one level down, it drops the
  return into `onepicture` and the return into `drawcmd`, and stock's "end of statement" (`$1AB9`) stays on the stack.
  Stock then returns into `$1AB9` at the line's end, once for each `*draw`/`*show` on the line, and it unwinds. It is
  harmless unless BREAK is down at that instant: `$1AB9` tests BREAK, and the typed line is lost.
- **Reproduction** (`c-ends.mjs`: the stack at `$1B4A` while a typed line is checked; `c2-ends-break.mjs`: BREAK
  pressed once the check has started):
  ```
  10 *fill 1      SP 61fc: 0e3d 3e00 21dd 0000
  20 *draw 1      SP 61fa: 1ab9 0e3d 3e00 21dd | SP 61fc: 0e3d 3e00 21dd 0000
  40 *flip        SP 61fc: 0e3d 3e00 21dd 0000
  70 *draw 1: *draw 1: *draw 1: *draw 1    SP 61fa: 1ab9 ... | SP 61f4: 1ab9 1ab9 1ab9 1ab9 | ... | SP 61fc: 0e3d 3e00 21dd 0000

     screen after: "  10> *FILL 1 |                               K"      (the line went in)
     screen after: "10 *DRAW 1 |        L"                                (the line is still in the editor, not stored)
  ```
  A person would have to press BREAK within a few milliseconds of ENTER, so this is a trap for later code more than
  a fault met today.
- **Suggested fix:** `call ends` in `drawcmd` and `showcmd` themselves (NUMBER, `call ends`, then a shared tail for
  TAKEBYTE, the range and the mode), or make `onepicture` a macro. Check step G's new code for the same pattern.

### L2 (V). `$66`/`$67` can read line 262
- **Where:** `core/scld2.js:1011`.
- **What happens:** an instruction that straddles the frame's end reads the register after the end but before the
  machine starts the next frame, so (tick - frame start) / 1,792 gives 262. The register list says 0-261.
- **Reproduction** (`f-line.mjs`: a tight read loop, 400 frames):
  ```
  CPU 1x: highest line read 262; lines 0-261 seen 262, beyond 261: 262
  CPU 8x: highest line read 262; lines 0-261 seen 262, beyond 261: 262
  ```
- **Suggested fix:** `heldLine = ... % LINES` (262 reads as 0, which is the line it really is).

### L3 (V). `*shape` does not follow a moved stock view (modes 1 and 2)
- **Where:** `core/scld2.js:519-526` (`grab` takes picture coordinates, no window); `bank-f0.asm:755-786`.
- **What happens:** `*box`, `PLOT` and `*copy` draw through window 0, which in modes 1-2 is the stock view at
  `$58`/`$59`. `*shape p,x,y` reads the picture from its own corner. With the view moved (machine code, or
  `OUT 39,88: OUT 47,2`), the shape is taken from the wrong place. No `*` word moves the view, so few will meet it.
- **Reproduction** (`e-shape-view.mjs`):
  ```
  stock view at column 0: *box 20,20,16,16 then *shape 0,20,20 -> the shape has 256 yellow pixels of 256
  stock view at column 2: *box 20,20,16,16 then *shape 0,20,20 -> the shape has 0 yellow pixels of 256
  ```
- **Suggested fix:** `grab` adds `windowBox(w).left`/`.top` like commands 4, 5 and 8 (and stays inside the window), or
  the docs say "picture point, not the stock view's".

### L4 (V). "scroll?" is hidden like `INPUT` when the drawn picture is not the shown one
- **Where:** the report patch covers the main loop's reports only (`rom-video/tell.asm` `report_fix`, `$0EC8`).
- **What happens:** the stated limit names `INPUT`. The "scroll?" prompt has the same fault: it is drawn on the hidden
  picture and the program waits for a key with nothing on the screen.
- **Reproduction** (`m-scroll.mjs`: `10 *draw 1: FOR i=1 TO 40: PRINT i: NEXT i`, `RUN`):
  ```
  drawn 1 shown 0 | stock memory lower line: "scroll?" | black pixels in the shown lower band: 0 | the program is still waiting: yes
  ```
- **Suggested fix:** add "scroll?" to the stated limit in `COMMANDS.md` and the manual (or `POKE 23692,255` in the
  example); no code.

### L5 (I). A report clears go, so a `*hide` typed after BREAK waits for the next `*sprite`
- **Where:** `rom-video/tell.asm` `report_fix` (`$64` := 0); `bank-f0.asm:715-746` (`hidecmd` keeps bit 0 as it reads it).
- **What happens:** as designed, and the end review's nit 5 says it. One more effect: after a real report `$64` bit 0
  is 0, and `*hide` keeps it 0, so only `*sprite` brings sprites back. That is what `COMMANDS.md` says ("they come back
  with the next `*sprite`"); listed so the manual says `*hide` alone does not.

## Checked and found right
- **The latch (V, `g-fuzz.mjs`, 6,000 frames).** Random writes to `$46`, `$47`, `$60-$64`, `$68-$6B` at random ticks,
  many within 300 ticks of line 39 and of the frame's end, some landing past the end as a straddling instruction's
  do; two real machines, one painting and one with `videoOn` false, against a model of "before the start of line 39:
  this frame; after: the next". CPU 1x mode 2, 8x mode 2, 4x mode 6, 2x mode 1, interrupts off. Compared at every frame
  end: shown, offset, `$62`, `$63`, `$64`, six live records; `$83` every third frame.
  ```
  CPU 1x mode 2: 1500 frames, differences so far 0
  CPU 8x mode 2: 1500 frames, differences so far 0
  CPU 4x mode 6: 1500 frames, differences so far 0
  CPU 2x mode 1: 1500 frames, differences so far 0
  ```
- **The display and the touch pass (V, `i-compose.mjs`).** 300 random cases in modes 1-6 against a plain per-pixel
  reference: offsets (odd, negative, +-32768, past the width and the area), the band, FLASH from the shown picture's
  records with drawn not shown, up to 64 sprites clipped at every edge and at the band, mirrored, flipped, the 16 a
  line, see-through, painted in three random spans; `$83` against a brute-force count.
  `300 cases, 1216000 pixels compared, 676 touch bytes not zero in the reference: 0 differences`
- **`*flip` and `*show` racing the frame's end (V, `k-flip-tear.mjs`, painting on).** A loop that clears the hidden
  picture to a new colour and flips, modes 2 and 4, CPU 1x and 8x, 1,000 frames each: no frame with two colours (at 8x a
  flip every frame). The order "write `$46`, read `$65`, wait" holds; a frame end between the write and the read only
  costs one more frame.
- **The words (V, `j-words.mjs`, `j2-sp.mjs`, `j3-ranges.mjs`).** 3,000 passes of every motion word with and without
  its optional numbers, modes 2 and 5: the machine stack and the calculator's stack stay level (`61fa`, 0). Ranges:
  `*sprite` -32768 and 32767 taken, -32769 and 32768 B; n 64, p 256, f 4 B; `*camera 0,-32768` B; `*touch` 23755 B,
  65472 taken, 65473 B; `*hit` 65535 taken; shape and mirror kept when p is left out.
- **The report patch (V, `d-onerr.mjs`, `l-patch.mjs`).** An error caught by `ON ERR GO TO` does not run it (drawn and
  the sprites stay). Stock has `3E 07 D3 F5` at `$0EC8` and no jump in the stock ROM lands on `$0EC9-$0ECB`. SELECT is
  put back on every path, mode 0 included (I). An interrupt inside the patch is harmless as long as the handler puts
  SELECT back, which is already the rule (I).
- **By reading (I):** both record sets in `setRecord`, `$5B/$5C`, `viewCell`, questions, letters, points, copy-from
  and FLASH; parameter 14 back to 0 on both `*copy` paths; `$47` with marked and held cells; reset and the mode write;
  error paths with a stack frame (stock's error handler resets SP); `signed16`; `$84` from the shadow.

## Against the two earlier reviews
Read after the list above was done (`STEP_F_MID_REVIEW.md`, `STEP_F_END_REVIEW.md`).
| Finding here | In the mid review | In the end review |
|---|---|---|
| M1 `*sprite` not all or none | no | no (it says "the go bit ... right") |
| M2 `$46` does not wait for the engine | no | no |
| L1 `ends` called one level down | no | no ("the words read their numbers the same way in both passes" is true; this is the stack) |
| L2 line 262 | no | no |
| L3 `*shape` and a moved view | no | no |
| L4 "scroll?" hidden | finding 6 covers `INPUT` only | no |
| L5 go cleared at a report | no | nit 5 (the same fact; the `*hide` effect is new) |
Their fixed findings were checked as built in `9687ea7` and hold: the touch pass after the latch in `tick`,
`*camera` y = -32768 gives B, `*load` in the same mode closes windows, `*copy ...,p` with p = drawn takes the plain path,
held cells go to the old picture, the address floor 23756, the low 4 bits of `$63` in 16-colour modes.
