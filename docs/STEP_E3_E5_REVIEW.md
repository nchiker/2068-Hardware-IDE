# Steps E3, E4, E5 review (Opus, mid-step, 2026-12-04)

Commits 6091334..50e4568 on `basic-video` (E3 a-e, E4, E5, `--jobs`, scld2-tape). Read with `git show`; the reviewer's scripts ran on a
copy of 50e4568 (`git archive`), not on the builder's working tree. V = run by the reviewer; I = read in code or inferred.

**Verdict: not ready to close G3-G5. Three HIGH bugs, all run (V): a plain `ERASE`/`CAT` with a number in its argument corrupts the
line; a BREAK or error between a `c:` header and its data makes the next `LOAD` take a block of the old file under the new name; and
answering N at CAT's "scroll?" leaves a handle open, so `SAVE "c:..."` gives J until `NEW`. The door designs are sound and FPGA-feasible.**

## HIGH

**1. A number in a plain `CAT`/`ERASE` argument is stored twice: the line is corrupted (V).** `rom-ext/commands/bank-f3.asm:1001-1011`
(`.go`: `X_CALC`, then `cat`/`erase` run `EXPRN` again).
When a line is checked, stock's class A has already read the argument and put each number's hidden copy (`$0E` + 5 bytes) into the line
before it found no comma. The bank then reads the argument again in syntax mode, and stock inserts a second copy.
Typed `10 ERASE "c:"+STR$ 1`: the program holds `31 0E 00 00 01 00 00 0E 00 00 01 00 00`. Small whole numbers still run by luck
(GET-CHAR skips bytes below `$10`). `ERASE "c:h"+CHR$ 105` lists as `105i???i??` and does not erase; typed directly, it never runs.
*Why it matters:* a saved program is damaged for good, with no report. `plain-words` has hidden numbers only in other statements.
*Fix:* in syntax mode do not read the argument again. If stock stopped at the statement's end (`:` or ENTER at CH_ADD) and the word is
ours, the argument is already checked: move CH_ADD there and `ends`. Otherwise hand the error to stock. Or remove the `$0E` copies
inside this statement before reading again. *Tests:* `ERASE "c:h"+CHR$ 105` typed; as line 10, then `LIST` (no extra bytes) and `RUN`.

**2. The "block pending" state is not cleared by an error or BREAK between header and data: the wrong file loads (V).**
`bank-f3.asm:630` (mode 3 goes to `.take` without looking at the name), `:528` (mode 1 takes any data block), `core/command-hw.js:166-172`.
Reviewer's script: `A.TAP` holds two CODE files (P1, P2); `B.TAP` holds `0123456789`. `LOAD "c:a" CODE 50000`, SPACE as the header
returns (D BREAK, mode stays 3). Then `LOAD "c:b" CODE 50000` prints "Bytes: c:b", 0 OK, and loads `abcdefghij`: P2 from A.TAP.
With a one-block file the next `LOAD "c:b"` gives R. Stock's "4 Out of memory" after a program header leaves the same state.
After a `SAVE` BREAK (mode 1), a headerless `W_TAPE` data block from machine code would go into the old file (I).
`tests/tape-door.mjs:229` checks that the state stays, as if that were right. E0 review finding 4 asked for this to be cleared at `$0055`.
*Why it matters:* a program gets another file's bytes with "0 OK". Decision 3 ("no prefix = tape") also breaks: a later `LOAD ""` reads the file.
*Fix:* the hardware already watches `$0055` and `$1A45`. Mode 1 and mode 3 belong to one statement. At either address with mode 1 or 3,
set a "stale" bit (a register the bank reads, or mode 4 = "drop first"). The next door entry closes handle 3 and treats the call as new.
Mode 2 (a file is the tape between statements) stays. *Tests:* the script above, both outcomes; the tape-door check at line 229 inverted.

**3. "scroll?" answered N (or BREAK while CAT prints) leaves the listing handle open (V).** `bank-f3.asm:1167-1240` (`cat`, `.entry`,
`pchar` through `PRINTA`). Stock raises D inside the print; the bank never closes the DIR handle or puts the program's handle back.
`freehandle` tries handle 3 first, the tape door's handle. Reviewer's script: 30 files, `CAT`, N: handles `closed,closed,closed,dir`.
Then `SAVE "c:x" CODE 40000,10` gives J. Four more times: all four handles are `dir`; `CAT` and `OPEN #4,"c:log"` give J. Only `NEW` or reset clears it.
*Why it matters:* one ordinary key press turns off `c:` for the session. The tape-door test answers N but never saves afterwards.
*Fix:* read each page of 16 entries into a stack buffer, CLOSE, then print (DIR takes the first entry number, so the next page reopens).
INFO before printing. Then no handle is open when stock can raise. *Test:* 30 files, CAT, N, then `SAVE "c:x"` gives 0 OK and all handles are closed.

## MEDIUM

**4. A tape-door failure leaves `$FF` bit 7 (the EXROM select) on (V).** `bank-f3.asm:774-782` (`fail`: `$F4` = 0, `EI`, `RAISE`).
Stock's own errors inside the Extension ROM leave through its `RST 8` (`XRST8` and `GOTO_BANK` to HOME, `ex.inc:8-30`), which clears it.
After `LOAD "c:none"`: `f4=0, exrom=true`. After a stock `LOAD ""` BREAK: `exrom=false`. A program that later sets `$F4` bits for the dock gets
the Extension ROM, and `IN 255` reads differently. `tests/tape-door.mjs:129, 203` check `$F4` only.
*Fix:* in `fail`, clear bit 7 of `$FF` as stock's switch to HOME does (keep the video bits). Or raise through the EXROM's own `RST 8`.
Add `bus.signals.exrom === false` to `stockAgain`.

**5. Arming is not safe against an interrupt inside the name copy (V).** `core/command-hw.js:101-111`. The read hook stays in after the
first name byte, so it takes the next memory read of any kind. Interrupts are on at `$0236` (V: IFF1 = 1). The reviewer forced an
interrupt after the first `LDIR` step of `SAVE "c:x" CODE 40000,10`: the second byte taken was the interrupt routine's (`$C2`, the low byte of
VIDMOD), the door stayed out, and stock asked "Start tape": the `c:` file would go to tape as "c:x". The window is one 21 T step per SAVE
(about 1 in 1,000-3,000 saves, I). A false arm is not possible with today's handler (`$C2` is not `:`). The FPGA note
("latch the data of its first two memory reads") has the same flaw.
*Fix:* take only the read inside the instruction fetched at `$0236`: stop after each read, take again at the next fetch of `$0236`
(`LDIR` comes back there after an interrupt). FPGA: "the first non-M1 read after the M1 at `$0237`, before the next M1". Keep the forced-interrupt test.

**6. BREAK sends ABORT, which drops every handle's queued work (I).** `bank-f3.asm:140` (`abort`), `:192-220` (`waitdata` tests SPACE first),
`core/storage-part.js:314-324`. With E5, a BREAK while one stream or `LOAD "c:x"` waits also drops another open file's queued flush or refill.
That handle then fails with error 9, and its data is lost at CLOSE. Slow hosts (the Pi bridge) make the window long.
Also `waitdata` tests SPACE alone, the tape rule, on every byte of `PRINT #`. Stock's channels use CAPS SHIFT + SPACE, so a game that uses SPACE while it logs to a file
gets "D BREAK".
*Fix:* on BREAK, give up waiting and CLOSE only our own handle (`stcmdq`), without ABORT. Keep ABORT for "the host never answers". Use
stock's BREAK test (CAPS SHIFT + SPACE) in the stream driver and CAT. If a per-handle abort is wanted, that is a register change: ask the owner.

**7. E5 has no documents and no FPGA note.** The project rule: each new device ships with a "how it could be built in an FPGA" note.
`docs/COMMANDS.md:142` still says "Not built yet: ... `OPEN #` and channel doors". `COMMANDS.md`, `STORAGE.md`, `manual/index.html` and
`ACCURACY.md` say nothing of `OPEN #n,"c:name"`. The `$146C`/`$1472`/`$146E` comparators and the patch are described only in a code comment.
The plan asked for the channel letter (`F`) to be recorded in `COMMANDS.md`. The demo and speed test are known to be missing.
These differences from the plan also need writing down:
- the driver raises its own reports from bank 3 after the gate leaves (the plan's F0 "error, code n" path was not built);
- `OPEN` on a stream open to K, S or P gives J, where stock reopens it (`bank-f3.asm:1571`);
- `NEW` loses bytes not yet flushed: reviewer's script, `PRINT #5;"ABC"` then `NEW` left `KEEP` at 0 bytes;
- `LIST #4` stores keyword tokens, not text (V).

**8. E5's tests are thin, and the e0-doors deletion lost door-entry counts.** `tests/open-files.mjs` has 16 checks. It has none for:
`LIST #` and reading back; `INPUT #` at the end (8); names `""`, `"x"`, `"xy"`; `O` on an open file stream; disk full (4); `NEW` or `*mode`
with files open; a 100K file; BREAK in `PRINT #`. The deleted `e0-doors` counted door entries for each name length; nothing does now.
The reviewer ran these (V): `""`, `"xy"`, `"c:"` enter the door; `"x"`, `"c"` do not; all give J; EOF gives 8; a second OPEN gives O.
Weak checks: `:45` accepts F or J; `:59` passes if "Invalid" appears anywhere. The test uses `roms/commands.bin`, not a build of the
sources, so a stale binary passes. *Fix:* add the plan's E5 list, with `seen.entries[7]` counts; build from source as the other tests do.

**9. `--jobs`: two tests build the video ROM into one folder at once (I).** `tests/scld2-modes.mjs:688` and `tests/scld2-text64.mjs:272` call
`rom-video/build.mjs` `build({ save: false })`, which writes and assembles in `out/rom-video/build/` (`rom-video/build.mjs:300-310`). Neither test is
`alone` and they share no group, so they can run together: one truncates a file the other's `sjasmplus` is reading. The `commands-build`
temp folders fixed only the command banks. *Fix:* a `mkdtemp` folder in `rom-video/build.mjs`, or put both tests in one group.
The rest of the runner is sound: one process writes `passed.json`, `times.json` and the logs, one log per test, the browser tests are grouped.
**Also:** no `bench` run is reported since `watchReads` went in. Every memory read on a machine with command hardware now pays one more test.
Plan section 6 asks for bench within 10%.

## LOW

10. **No test proves "a name without a prefix: 0 T-states".** No check that `seen.entries[5]` stays 0. The reviewer ran
    `SAVE "cat"`, `"c"`, `"zz"`, `"mx"`: 0 door entries, the prompt shown (V); `"C:Q"` arms (V). Add these as checks.
11. **The documented "known limit" is the wrong one.** `COMMANDS.md` "Known limits" says a flag left armed makes a direct `W_TAPE`/`R_TAPE`
    call "taken for `c:`". The bank decides by the header's name, so it only costs time (I). The real limit is finding 2.
    While mode is not 0, every later tape call goes through the door, so it is slower than stock until a header clears it (I).
12. **FPGA note details.** The tape door and the `$0898` skip are gated by the mode byte, which is byte 0 of the 256-byte on-chip RAM.
    A comparator needs it as a register (a shadow copy, or a register of its own): say so. The "expected EXROM bytes" check is a simulator
    safety (the FPGA's EXROM is fixed): say so.
13. **E4 speed numbers.** `tests/picture-files.mjs:177` prints "frames; 50 a second". The 2068 runs 60.1145 frames a second (`STORAGE.md`).
    The mode 3, 5 and 6 figures are not written in `STORAGE.md` or `STATUS.md` against tape's 397/763/1,189 s.
14. **scld2-tape (owner's decision, fine).** Coverage was lost: on `c:` the picture is no longer loaded after a foreign stock CODE block,
    so `picin`'s skip of a block that is not asked for is not tested. Put a foreign block first in the file.
15. **Tidy-up.**
    - `rom-ext/commands-build.mjs:43`: the comment for `$25D4` sits on the `$25D6` line.
    - `commands-build.mjs:118, 147`: the temp folder is left behind when a build throws.
    - `core/command-hw.js:148`: two statements on one line.
    - `tests/tape-door-speed.mjs` is not in `tests/run.mjs`.
16. **Small checks that accept too much.**
    - `tape-door.mjs:346`: `|| /scroll\?/`.
    - `tape-door.mjs:198`: the `IN 39` match.
    - `picture-files.mjs:166-172`: the load loop runs to 3,000 frames if the load finishes within one frame; the timing would then be wrong.

## Checked and found right (V unless marked)
- **Exits:** `$F4` back to 0, slot 1 and the chosen register put back, interrupts on before RAISE, on every tape-door exit tried: F, J, R, D,
  `m:`, no card. The OPEN, word and picture doors leave through the gate.
- **Arming:** only on stock's name copy, with `exromHas` and no bank shown. `SLVM` disarms first, so an armed flag left behind is harmless (I).
  A name held in a variable, `MERGE` and `VERIFY` arm as meant. `c`/`t`/`m` without `:` do not arm.
- **The word door with tricky lines:** IF..THEN PRINT : CAT; `PRINT "REM": CAT`; `PRINT """:""": CAT`; `DEF FN` with `ERASE FN a$()`;
  `ON ERR GO TO` catching an `ERASE` F; `CAT : CAT`; a false IF; `CAT "c:"+""`. All right. FORMAT, MOVE and `PEEK 6470` stay stock's.
- **The OPEN door, both ways in:** lengths 0, 2 and 3+ enter the door; one-letter names (through `$1486`) do not.
- **Tests and permissions:** `channels` 16 and `open-files` 16 pass on 50e4568. `allow.mjs`: one case (`io-cat-syntax-bare`), 19 fields, each
  with the owner's reason.
- **FPGA:** every door is address comparators on fetches, one on reads, a few latches and 3-byte patches. Nothing is software-only.
  The notes say "not designed or measured".

Not tried on a Pi 400.
