# Step H plan: `*speed` and the slow door

Written by the main session, 2026-12-05, from `docs/HANDOFF_SPEED.md` and a reading of the ROM listings and the core.
Nothing built yet. Marks: **V** = read in a file (file:line) or measured, **C** = emulator consensus, **I** = inferred or
invented. Units: master ticks (28.224 MHz, `core/clock.js:6`), video T-states (8 ticks), CPU T-states (8, 4, 2 or 1
ticks at 1x, 2x, 4x, 8x). Not tried on a Pi 400.

## 0. What is already agreed (V)
- `MACHINE_PLAN.md` 2.10, 4.11; `HARDWARE_CONTROL.md` "CPU speed": `$09` reads the ceiling (the speed chosen in the
  app), `$08` is written to go slower and back up, a higher value counts as the ceiling, 0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x,
  `$08` = ceiling at reset, `$08` reads 0 while a tape plays (a value written then takes effect after it). Stock timing
  loops run at 1x by the slow door. A program's own timing loops run fast: a stated limit. Interrupts and frames stay
  stock. The AY's pitch does not change with speed.
- **The interrupt rule above 1x is already built (V `core/machine.js:63`):** the request ends when the CPU accepts it,
  at every speed. At 1x this is what every test already runs against, so "at 1x unchanged" holds. Nothing to build;
  a test at 8x proves a short handler runs once a frame.

## 1. Owner's questions (asked before building; recommended answer first)
**Answered (owner, 2026-12-05): all four as recommended.** `*speed 1|2|4|8`, alone = the ceiling, other numbers B;
above the ceiling = the ceiling, silently; the key delays are slow too; `NEW` puts the speed back to the ceiling.

1. **`*speed` numbers:** the multiple, `*speed 1`, `2`, `4`, `8` (recommended: what the panel shows), or the register
   value 0-3. Any other number: B Integer out of range. `*speed` alone: back to the ceiling.
2. **Above the ceiling** (`*speed 8` when the panel says 2x): the ceiling, silently, as the register does
   (recommended: a program written for 8x still runs on a 2x machine), or an error.
3. **The slow door also keeps stock's key delays at stock speed** (DELETE's repeat delay, the "wait for a key" pause,
   EXROM's pause before "press any key"): recommended yes, so typing feels the same at every speed. No: only BEEP and
   tape.
4. **`NEW` puts the speed back to the ceiling** (recommended: `NEW` turns every new part off, as for the second AY), or
   the speed stays as the program set it.

## 2. The slow door's ranges (V, `out/rom-disasm/original/*.txt`, byte-checked against `roms/`)
The door is keyed on **the byte being fetched**, not on an address: each ROM image carries a tag per byte, so a range
applies only while that ROM is the one showing (this settles the "which ROM is in chunk 0" qualifier, review item 15).
| Image | Range | What | Timed by |
|---|---|---|---|
| HOME (stock `ts2068-0.rom`) | `$03F3-$0435` | PARP: BEEP and the key click | T-states (V, HOME listing 690-735) |
| HOME | `$0354-$0358` | DELETE's repeat delay, `DEC BC` loop of `$4E20` | T-states (V, HOME 541-546); question 3 |
| HOME | `$09ED-$09F1` | "wait for a key" pause, `DEC BC` loop of `$9C40` | T-states (V, HOME 1838-1845); question 3 |
| video ROM (`ts2068-0-video.rom`) | `$03F3-$0435`, `$0354-$0358` | the same bytes as stock (V, compared byte for byte) | |
| video ROM | not `$09ED` | S0 (`$0500-$0A81`) is stubs there (V `rom-video/build.mjs:8-9`) | |
| screen banks (three) | the moved copy of the `$09ED` loop | found by the builder in the build's symbols | question 3 |
| EXROM (`ts2068-1.rom`) | `$0068-$01AA` | W_TAPE, W_BORD, R_TAPE, RD_BIT, R_EDGE (SAVE, LOAD, VERIFY, MERGE) | T-states (V, EXROM 108-385) |
| EXROM | `$08B0-$08B4` | AKEY's pause before "press any key" | T-states (V, EXROM 1718-1723); question 3 |
**Not slow (V):** the ZX printer (`$0A4A-$0A81` waits on the printer's ready bit, `IN A,($FB)`: handshaked, not timed);
`PAUSE`, key repeat, SAVE's one-second wait (`HALT` loops: frame-timed); the command banks (none of their code is timed
by T-states: the builder confirms by search). Programs' own loops (turbo loaders, music, games): fast, stated limit.

## 3. How the door works
- **Speed in effect** = 1x if a tape plays, else 1x if the instruction's opcode byte is tagged slow, else
  min(`$08`, ceiling). The tape deck's own 1x rule (`core/tape-deck.js:57`) stays: it is the agreed "`$08` reads 0 while a
  tape plays" and covers turbo loaders the door cannot. Both feed one function; `followClock` goes.
- **Simulator:** `map.slow[c]` beside `map.read[c]` (a tag array, or null), set by every device that maps a ROM image
  (memory: HOME and EXROM; the video ROM; the mapper's screen banks). The fetch sets the CPU's ticks per T-state from
  the tag before the fetch's own cycles, so a whole instruction runs at one speed. At a ceiling of 1x with `$08` and no
  tape this costs one test per fetch, nothing else.
- **Lining up again (unknown 3, decided here, I):** on a change down to 1x, the CPU waits for the next video T-state
  edge (0 to 7 ticks: `ticks` rounded up to a multiple of 8). A change up needs no wait. So stock code at 1x always
  meets the contention pattern on the same grid as a real 2068. At 1x with no change nothing moves: mode 0 at 1x stays
  exactly as today.
- **Contention above 1x:** unchanged (the lab's "assumed", `core/contention.js:35`).
- **`$08`, `$09`:** in the register part's own `$00-$0F` (`core/hwregs.js:12`). They exist only with the register ports
  (any new part fitted); a machine with none still has the ceiling (the panel) and the slow door. A write to `$08` takes
  effect at the next instruction. Reset (and `NEW` if question 4 is yes) sets `$08` to the ceiling; changing the speed
  in the app sets both. Reads give the speed in effect.
- **The app:** when the speed in effect is below the ceiling, the status line shows it (`1× of 8×`). Nothing else.

## 4. Parts (one Sonnet builder, straight through, commit each part when its tests pass, never push)
- **H1. Speed in effect and the slow door (core).** `map.slow`, the tags for the images in section 2, the fetch rule,
  the 1x alignment, the tape rule folded in. Test `tests/slow-door.mjs`: at 2x, 4x, 8x, `BEEP 0.5,0` gives the same
  `OUT $FE` edge times (video T-states, from the BEEP's first edge) as at 1x; a `SAVE` writes the same pulses; the key
  delays take the same frames; a ROM copied into RAM at chunk 0 (or a cartridge) is not slowed; at 8x an `EI: RET`
  handler runs once a frame; `bus.ticks` lands on a multiple of 8 when the door shuts. Mode 0 at 1x: `programs` 26 SAME,
  `rom-compare`, `rom-compare-video` match stock. `node tests/bench.mjs` at 1x and 8x before and after (host cost).
- **H2. Registers `$08` `$09`.** In `core/hwregs.js`; reset, `NEW` (question 4), the app's speed change. Tests: reads
  and writes at each ceiling, higher values, `$08` reads 0 during a tape and the written value after.
- **Mid-step review** (main session) after H2.
- **H3. `*speed`.** In a command bank with room (F3 has 1,593 bytes, F1 896; V `STATUS.md:40`), searched after the
  hot words so they stay as fast. Forms per questions 1 and 2. **Owner's typed test (real keys, run first):** at an 8x
  panel, `*speed 1`, `10 POKE 23672,0: FOR i=1 TO 500: NEXT i: PRINT PEEK 23672`, `RUN` (a number about 8 times
  the one after `*speed 8` and `RUN`), then `BEEP 1,0` sounding the same at both. Success shows on the screen.
- **H4. The comparison suite at 2x, 4x, 8x.** `--speed N` for the candidate in `tests/rom-compare.mjs` (and the video
  run), reference at 1x. **Expected before running (I):** only `time` on timed steps that the interpreter's work sets
  and checkpoints of `{frames:n}` + `check:'now'` steps may differ; BEEP pitch and length, sound, tape, keys, screens
  must match. A first run **without** the door (H1 off) should show BEEP and SAVE differing: that proves the suite sees
  it. Any other difference with the door on stops the builder (owner decision). Results listed by case in STATUS.
- **H5. Demo, speed test, docs.** Demo "Speed" (explains itself on screen): times one loop at `*speed 1, 2, 4, 8` up to
  the ceiling (read from `$09`), draws a bar for each, plays the same BEEP at each and says why it sounds the same; at a
  1x ceiling it says to set the panel to 8x. Speed test: the H1 bench figures and the loop's frames per speed. Docs:
  COMMANDS.md (`*speed`), HARDWARE_CONTROL.md (the door's ranges, the alignment rule), MACHINE_PLAN.md 2.10 and the
  doors row, ACCURACY.md marks, FPGA_ARCHITECTURE.md 3.6 (unknown 3 settled as I), PI_HARDWARE.md, STATUS.
- **End review** (main session), builder fixes, full suite by a Haiku agent (`node tests/run.mjs --all --jobs N`),
  ask the owner before pushing.

## 4a. Owner's decisions at the end (2026-12-05)
- **rom-compare at 2x, 4x, 8x: accepted.** Beyond the list in H4, four cases differ because a program's own loop races a
  key press or a set number of frames (`functions-inkey-held`, `keys-break-then-continue`, `keys-break-needs-both` at 8x,
  `program-continue-after-break` at 8x; STATUS H4 line). Allowed class added: a program's own timing against keys or
  frames. No BEEP, sound, tape, key, screen or report difference.
- **Host cost kept:** the slow door's one test per fetch costs about 3-5% at 1x (noise about 5%); 8x 2.9 to 2.7 times real
  time with video on (STATUS H1 line).

## 5. How it could be built in an FPGA (I; nothing designed or measured)
- **In the FPGA:** a counter on the 28.224 MHz clock gives the CPU's clock enable every 8, 4, 2 or 1 ticks (T80-class
  cores take a clock enable: from memory, not checked). The speed in effect is a 2-bit choice: tape playing, the slow
  tag, `$08`, `$09`. Going down to 1x holds the enable until the counter's phase 0. About 100 logic cells
  (`FPGA_ARCHITECTURE.md` 4.1).
- **The tags:** ROMs held in block RAM, which is 9 bits wide, so the slow tag is the ninth bit of each ROM byte: no
  comparators. The screen banks' copy of one loop: a tag too if the banks are in block RAM, one 16-bit range compare
  if they are in outside RAM (where they live is not settled).
- **Unknown:** the hardware reads the tag with the opcode byte, so it may apply a few ticks later than the simulator
  (which applies it from the fetch's start). Every instruction inside a stock loop is tagged, so the loops' timing is
  the same; only the first instruction entering and leaving a range may differ by a few ticks. Not measured.
- **Pi 400:** the same rules in the emulator; whether 8x runs at full speed needs a measurement (`tests/bench.mjs`).
  Not tried on a Pi 400.

## 6. Not in this step
A program's own timing loops (stated limit). `*speed` as a function (read `$08` with `OUT 39,8: PRINT IN 47`).
The second AY (next step, `MACHINE_PLAN.md` 4.10).
