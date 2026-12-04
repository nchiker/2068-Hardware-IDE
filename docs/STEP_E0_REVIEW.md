# Step E0 review (Opus, 2026-12-04)

**Verdict: E0 mostly holds, but the EXROM door's GO needs one design fix first.** The $146E door and the above-gate probe
prove what they claim. The EXROM door works for stock `SAVE`/`LOAD`. It breaks the machine when a command bank calls
the tape code (F1's `*save ... screen`), and the plan marks that case "as probed (V)" although it was never run. Fix
finding 1 in the E1 design before building on the door. Nothing found needs the owner to change decision 7 or 14.

V = I ran it (tests or a scratch script in my scratchpad, no repo file changed). I = read in the code or inferred.
Both E0 tests pass as committed (`e0-doors` 26/26, `above-gate` 7/7, V). The build gives the same `commands.bin` as the
committed one, and the free bytes F0 1,756, F1 896, F2 1,348, F3 3,765 are right (V).

## Findings

**1. HIGH: the EXROM door fires while a command bank is in slot 1, and the machine resets.** `tests/e0-doors.mjs:26-27`,
`docs/STEP_E_PLAN.md:450` (risk d). V.
- What is wrong: `exromInChunk0()` checks only `$F4`, the EXROM signal and the cartridge. It does not check
  `mapper.command`. F1's `tapecall` (`bank-f1.asm:273`) calls `W_TAPE` with F1 shown. The door then shows its own bank
  over F1, and its exit (`LEAVEAT-6`, register `$31`) turns the command bank off. `W_TAPE` then returns into F1's
  `call .go`, which is now stock bytes.
- I ran it: the door device, pass-on mode, `*mode 1`, `*save "one" screen`, a key. The screen shows the start-up
  copyright text (the machine reset). Without the door the same save ends "0 OK" (V).
- Risk (d) says "a tape name must pass on, as probed (V)". It was not probed. Only stock's typed `SAVE "zz"` was run.
- Why it matters: every `*save`/`*load ... screen` to tape would crash once the door is built. The plan's saving of
  "the F1 `tapecall` switch (~50)" (`STEP_E_PLAN.md:445`) also rests on this.
- Fix: the door acts only when no command bank is shown (`mapper.command === null`; in the FPGA one more input to the
  comparator). F1 keeps its own `c:`/`m:` switch and far-calls F3's `blockout`/`blockin`. Keep the ~50 bytes in the
  estimate. Add `*save "x" screen` with the door fitted to the E1 test, and change risk (d) to "not run; door off while a
  bank is shown".

**2. MEDIUM: the door does not keep the chosen register, and nothing tests it.** `STEP_E_PLAN.md:449` (risk c). V.
- What is wrong: `OUT 39,5`, then `SAVE "c:zz" CODE 40000,10` through the door, then `PRINT IN 39` gives **49** (`$31`,
  `LEAVEREG`), not 5. The test device enters by `mapper.showCommand` and never sets `inside`/`saved`.
- Why it matters: a program that has chosen a register before a `SAVE` reads the wrong register afterwards. The plan
  names this risk, but no test catches it.
- Fix: the real door enters through `command-hw.js`'s `enter()` (a new `DOOR.tape` number) so that `saved` is kept. Add
  "register kept across SAVE/LOAD `c:`" to the E1 tests.

**3. MEDIUM: the pass-on test is too weak, and R_TAPE pass-on is not tested.** `tests/e0-doors.mjs:80-88`,
`STEP_E_PLAN.md:427-428`. V/I.
- What is wrong: the check is `seen.exrom >= 2` and "0 OK". It does not look at the tape. A wrong half-cycle count or a
  wrong return would still say "0 OK". The plan's "and wrote the tape" is not what the test checks. Nothing runs the
  `R_TAPE` pass-on (`INC D : EX AF,AF' : DEC D`, on at `$00FF`).
- I checked both in a scratch script: the tape decodes to the right 19-byte header and 12-byte data block, and stock
  `LOAD "zz" CODE` of that tape through the pass-on door loads the 10 bytes (V). So the claim is true, but the suite will
  not catch a regression.
- Fix: in E1's door test, decode the tape as `scld2-tape.mjs` does, and `LOAD` it back with the door fitted.

**4. MEDIUM: errors and end of file from inside the door are not designed.** `STEP_E_PLAN.md:450` (risk e). I.
- What is wrong: the door runs with HOME paged back and interrupts off. If it raises a report (`RST 8` for "end of file",
  a storage error, BREAK in the BUSY wait), stock's error path skips the dispatcher's return, which would have put `$F4`
  and `$FF` back. Interrupts may stay off. Stock itself raises BREAK from `W_BORD` after `EI` (`ex.inc`, `$00F5-$00F8`).
- Also: for a data block the door has no name to test. It must remember "the last header was `c:`". A BREAK between
  header and data leaves that state stale, and the next tape data block would go to the file.
- Why it matters: an error path that leaves `$F4`/`$FF` or `DI` wrong is the kind of bug that shows up only on real use.
- Fix: in E1, raise reports only after putting `$F4` back and with interrupts on (the same state as `W_BORD`'s BREAK),
  or return carry-reset and let stock give "R Tape loading error". Clear the "file block pending" state on every header
  and on any error (the `$0055` door). Test: EOF under `LOAD`, BREAK during the wait, then a tape `SAVE`.

**5. MEDIUM: the proposed build check cannot see what it is meant to check, and its addresses are off.**
`STEP_E_PLAN.md:33, 361-362, 466-468`. V.
- What is wrong: "a bank's bytes between `gateend` and `$3C89` are the code, none beyond" cannot be tested on bytes.
  sjasmplus fills `org` gaps with 0, and code may contain `$FF`. The font copies are not where the plan says: F0 has door
  bytes at `$3D00-$3D0F` and the font from `$3D10` (`bank-f0.asm:353-356`); F2's copy starts at `$3D00`
  (`bank-f2.asm:1455-1456`), not `$3D10`. The `$3C89` limit has no stated need: stock's tape messages there are read only
  with stock shown. The real limit is `$3D00` (door 2 and the channel doors in F0; the font copy in F0 and F2).
- Line 33 says F3 "prints for `*cat`" and so needs a font copy. It does not. F3 prints through stock; in modes 1-6 that
  goes to F0/F2's drivers, which have the font (I).
- Fix: `ASSERT $ <= $3C89` (or `$3D00`) in every bank's source after its upper code. In the build: bytes `$3C89-$3CFF`
  are `$FF` in every bank; `$3D10-$3FFF` in F0 and `$3D00-$3FFF` in F2 equal the stock font; in other banks
  `$3D00-$3FFF` are `$FF`. Print the free bytes above the gate too.

**6. MEDIUM: "each bank adds 170-200 T" is true only for an empty bank, and `*dir` will stop being unknown.**
`docs/COMMANDS.md:114`, `STATUS.md:5`, `STEP_E_PLAN.md:417`. V/I.
- What is wrong: counting the gate's loop (`gate.inc`, `bank:` to `nextbank:`) gives 196 T for a bank with no names
  (I). The measured spread (171-198) is noise around that. A bank with names adds the name scan, about 30-40 T per
  letter compared. F3 will have names. Also `tests/commands.mjs:231` uses `*dir` and `*dir 3` as "unknown" names. If F3 or
  F4 ever adds `*dir`, that test fails for the wrong reason.
- Fix: write "an empty bank adds about 196 T; each name adds more" and measure again after E. Change the test's
  unknown names to ones storage will never use (e.g. `*zzq`).

**7. LOW: the interrupt claim is wrong, and there is a one-instruction window.** `STEP_E_PLAN.md:439`. V (code read).
- `W_TAPE` has 9 instructions before its `DI` at `$007A`; `R_TAPE` has 3 (`ex.inc`). Not 4.
- The door's `DI` is the bank's first instruction, after the patched `JP`. If interrupts are on at the fetch at `$0068`,
  one interrupt can be taken with the EXROM in chunk 0 and the door bank in slot 1. F1's `tapecall` does `DI` first;
  stock's dispatcher was not checked (I).
- Fix: correct the count. Check whether stock's `SAVE` path reaches `$0068` with interrupts off; if not, say why the
  window is harmless or let the hardware hold back INT until the target fetch.

**8. LOW: the door condition does not check chunk 1.** `tests/e0-doors.mjs:26`. I.
- It tests only `$F4` bit 0. If `$F4` bit 1 were also set, `HOMEBACK` clears only bit 0, and door 2 would not open
  (`homeIn(0b11)`), so the bank's stock call would fail. Stock and F1 both write `$F4 = 1`, so this does not happen today.
- Fix: act only when `$F4 == 1`. Then the door can write 1 back on exit and needs no saved `$F4` byte.

**9. LOW: small number and wording errors in section 11.** V.
- `STEP_E_PLAN.md:441`: the read pass-on is 19 bytes (`$218C-$219F`), not 17. Write 131 and 134 are right.
- `STEP_E_PLAN.md:461`: the "routine that ends at `$3C88`" is at `$3C80-$3C85` (`commands-probe-above.asm:66-71`). It
  proves code up to `$3C85`. Either put the `RET` at `$3C88` or change the text.
- `STEP_E_PLAN.md:446`, `STATUS.md:7`: "net about 1,500 bytes less" has no I mark in STATUS. With finding 1, take off
  the ~50 F1 bytes.
- `tests/e0-doors.mjs:116`: "stream pointer >= `$5C10`" would pass for any RAM address. For stream 5 it must be `$5C20`.
- `tests/e0-doors.mjs:106`: the length check `x === 0 ? !doorEntry || false : doorEntry` is right but hard to read;
  `(entered > 0) === doorEntry` says the same.

**10. LOW: the above-gate probe printed only in mode 0.** `tests/above-gate.mjs:15`. I.
- In modes 1-6 a `PRINT` from upper code goes stock -> channel door `$3D03` -> F0 -> F2 and back by door 2. It is the
  same gate, so it should work, but it was not run. F3's `*cat` will do exactly this.
- Fix: in E's `*cat` test, run it in mode 0 and in one of modes 1-6.

## What holds (checked)
- `LEAVEAT-6` is `ld a,LEAVEREG` (gate `leave`: 12 bytes, V by layout). The exit keeps flags, loses A, and the next fetch
  is stock's `RET` at `$3045`. The gate bytes do not change. A named label in `gate.inc` instead of `-6` would be safer.
- HOME must be back in chunk 0 before any gate use: `$0A00` and door 2 (`homeIn(0b11)`) both need it (V, `doors.js`).
- The `$146E` door: lengths 0, 2, 3+ come by `$146C`; length 1 comes by `$1472`/`$1486`, which clears the note, so the
  door does not fire (V, stock code at `$1465-$1491`). Paths by `$148B`/`$1491` also pass `$1472` first (I).
- The test device is a fair model of what an FPGA could do: fetch comparators on M1, three bytes driven onto the data
  bus over whatever chunk 0 shows, the bank shown at the fetch. Nothing in it is software-only. Its gaps are the
  `mapper.command` check (finding 1) and the register keeping (finding 2).
- `$F4` reads back what was written: Technical Manual 2.1.13.5 and `ACCURACY.md` (measured on a real machine).
- "Not tried on a Pi 400" is stated. No device was added in E0, so no new FPGA note is due. The bank-count changes in
  `commands-more.mjs` (six and fifteen banks) are right; no stale "three banks" text found.
