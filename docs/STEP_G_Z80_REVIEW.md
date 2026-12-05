# Step G: review of the fast paths in Z80 code

Reviewed: commits `4848853` (G1) and `913de5f` (G2). `STOCKSUBS_FAST` in `rom-ext/commands/lib.inc` and its use in
`bank-f0.asm` and `bank-f2.asm`. All work was done on a frozen copy of `913de5f`, compared with the ROM of `af9e464`
(before G). Line numbers are those of `913de5f`. Everything ran in the Node simulator. Not tried on a Pi 400.

**Counts: HIGH 0, MEDIUM 1, LOW 4.**

V = proved by a test that ran. I = inferred by reading.

## Findings

### M1 (V). The room check tests the wrong thing, so it never fires. `lib.inc:152-160` (`room_sub`), used at `lib.inc:169` and `lib.inc:302`

- `room_sub` returns carry when SP - STKEND is under 512. That is the Spectrum's layout. On a TS2068 the machine stack
  is a fixed 512 bytes at `$6000-$61FF`, below BASIC (Technical Manual 3.3.3). SP is about `$61F8`, STKEND about `$6866`.
  SP - STKEND wraps to about `$F992`. Carry is never set.
- Stock's test is `CHK_SZ` (`$1FBB`): STKEND + bytes + 80 must be below RAMTOP, else report 4.
- So `number_sub` and `stka_sub` never hand over to stock for lack of room, and never report "4 Out of memory".
- Concrete input, typed with real keys: `10 *sprite 0,5,50,0: PRINT "ok"`, then `CLEAR 26867` (the calculator's stack
  + 100), then `RUN`. Before G: "4 Out of memory, 10:1". After G: "0 OK, 10:2".
- The range of free bytes G (RAMTOP - STKEND) where the two ROMs differ: `*sprite 0,5,50,0` 87..111,
  `*copy 1,2,3,4,5,6` 87..116, `*camera 3,4` 87..91. `*hide 0`, `LET` and `POKE`: no difference.
- No memory above RAMTOP is written with today's words. With G = 87 and seven numbers the highest byte written is
  RAMTOP-52. Stock stays at or under RAMTOP-82. A word that stacks more than about ten numbers could pass RAMTOP.
- Unit level: with RAMTOP = STKEND + gap, `room_sub` gives no carry for every gap 0..700. Stock's TEM6 and STK_A
  report 4 for gap 0..85. The new subs return for every gap.
- The texts that say "512 bytes of room" are not true: `lib.inc:152`, `docs/STEP_G_PLAN.md` (G1, G2), `docs/STATUS.md`
  (G2 line).
- The test case "the calculator stack nearly full" in `tests/fast-numbers.mjs:64-67` uses rooms 700..190. Stock only
  refuses under about 117. The case cannot see this fault.
- Each call costs about 105 T for a test that never fires.

**Fix (tried in a scratch copy, V).** Test against RAMTOP. Same size, same time:

```
room_sub:     ld hl,(RAMTOP)    ; RAMTOP equ $5CB2, to add to names-stock.inc
        ld de,(STKEND)
        or a
        sbc hl,de
        ret c                   ; STKEND above RAMTOP
        ld a,h
        cp 2                    ; carry if under 512: stock does it, and reports 4 if it must
        ret
```

With it, five programs give the same report as before G at every G from 60 to 130. Add a test that sweeps G across
stock's edge (fresh RAMTOP for each case) against the ROM of `af9e464`.

### L1 (V). `fp2bc_sub` takes any nonzero sign byte as "negative". `lib.inc:263-279`

- Stock's FP2BC looks at bit 7 of the sign byte and works the size out with XOR and subtract. The fast path does
  `or a` on the sign byte, then two's complement.
- Same result for sign `$00` and `$FF`, the only forms stock makes. Different for other sign bytes. Those come only from
  a POKE into a hidden number or a variable, or a damaged program file.
- Concrete input: stored line `10 *camera 5,0`, the hidden number of the 5 changed to `00 01 05 00 00`, `RUN`.
  Before G: camera x = 3. After G: "B Integer out of range". With `00 80 05 00 00`: before -5, after B.
  9 of 45 such cases differ. All 9 have a sign byte other than `$00` or `$FF`.
- `takebyte_sub` is exact for every input (a nonzero sign byte goes to stock).

**Fix (tried in a scratch copy, V).** Hand such a number to stock before STKEND is changed. 8 bytes, 34 T on the fast
path. Measured cost with both fixes: under 0.3% (1,851 statements in 300 frames against 1,856).

```
        jr nz,fp2bc_sub_stock
        inc hl
        ld a,(hl)               ; the sign byte
        inc a
        cp 2
        jr nc,fp2bc_sub_stock   ; not 0 and not $FF
        dec a
        dec hl
        ld (STKEND),hl
        inc hl
        inc hl
        ld c,(hl)               ; as before from here
```

With it, 50 changed hidden numbers give the same result as before G. Or leave the code and write the limit down.

### L2 (V, by the listing). `takesigned_sub` is assembled into F0 and never called there. `bank-f0.asm:411`, `lib.inc:285-298`

- Only `bank-f2.asm:370` calls it (`TAKESIGNED_FAST`). F0 carries 22 dead bytes.
- Fix: a second small macro for it, placed in F2 only. Those 22 bytes pay for the L1 fix in F0.

### L3 (V). The audit comment above `STOCKSUBS_FAST` has gaps. `lib.inc:141-150`

- `NUMBER` (`number_sub`) is not in the table. On the fast path it returns Z where stock's TEM6 returns NZ, BC = 0
  where stock leaves other values, DE = the new STKEND.
- `takesigned_sub` returns with Z set for a negative number too. The stock macro left NZ. Line 144 ("the same BC, A,
  Z and carry") is exact for `fp2bc_sub` and `takebyte_sub`, not for this one.
- No caller reads any of these (proved, see "the audit table" below). Only the comment needs the two lines.

### L4 (V). `tests/fast-numbers.mjs` does not test what three of its cases say

- `*scroll 1,1` and `*pan 3,4` have no `#`. Both are recorded as syntax errors. `takesigned_sub` is never run by this
  test (count 0). The same holds for `*cls 1`, `*copy 0,1`, `*put 0,0`, `*window 0,0,10,10`, `*fill 0,0,5,5`,
  `*get 0,0,5,5`, `*box 1,2,3,4,5`: syntax errors, so only the check pass is compared, and that goes to stock anyway.
  (`tests/windows.mjs` does run `*scroll #4,-1` and `*pan #4,-2`, without a before-G comparison.)
- Line 122, "`*sprite 0,5` (too few) is a syntax error as typed", ends in `|| textOf(...) !== ''`. It is always true.
- Lines 64-67, the nearly full case: see M1.
- Fix: add `*window #4,0,0,10,10`, `*scroll #4,1`, `*scroll #4,-1`, `*pan #4,255`, `*pan #4,-256` and a float; correct
  line 122; the sweep of M1.

## The two questions from the main session

**The small form `00 FF 00 00 00` ("-65536").**
- It can occur. Stock's own small-number addition makes it: `-65535-1`, `-65535+-1`, `-1-65535`, `-32768-32768`,
  `-65534-2`, `INT -65535.5` all leave `00 FF 00 00 00` in the variable (read from VARS).
- `-65536`, `0-65536`, `-2*32768` give the float `91 80 00 00 00`. `INT -65536` gives `81 80 00 00 00` (-1, stock's
  known fault).
- Stock for this form: FP2BC returns BC = 0, A = 0, no carry, NZ. FP2A the same. Neither reports B by itself.
- The fast `fp2bc_sub` and `takesigned_sub` return exactly the same. The old `TAKESIGNED` macro gave A = 0 with carry;
  so does the new sub. `TAKEBYTE` and `take16` report B on both ROMs.
- 154 statements with such a value (`*camera`, `*sprite`, `*scroll`, `*pan`, `*hide`, `*hit`, `*touch`, `*box`):
  0 different before and after G. `*camera`, `*sprite`, `*scroll`, `*pan` take it as 0. The others report B. Both ROMs.
- No finding.

**The audit table ("no caller reads HL, DE or the flags").**
- Right for every caller, with the two gaps of L3 in the text.
- Checked two ways. By reading each call site in `bank-f0.asm`, `bank-f2.asm` and the files F0 includes. And by a
  test that writes changing junk into every register the table calls unread, at each sub's return: `number_sub`
  AF BC DE HL; `takebyte_sub` all but A; `fp2bc_sub` all but BC and the carry and Z flags; `take16`, `signed16` all
  but HL; `stka_sub` all; `takesigned_sub` all but A and carry. `tests/fast-numbers.mjs` with the junk: 155 checks,
  0 failed. Three fuzz runs with the junk: 0 different.

## Seen, not a fault of the fast paths

- **A report just after `*sprite` can now drop that sprite change.** `10 *sprite 61,5,256,204: *cls #1E+2,(5)`, `RUN`.
  Both ROMs report "B Integer out of range, 10:2". Before G the sprite went live (21.6 ms from the go to the report).
  After G it does not (11.5 ms: the report writes `$64 := 0` before line 39 comes). The record as written is the same.
  This is step F's rule, met more often because statements are faster. For the owner to know. (V)
- **Step F review L1** is still in `onepicture` at `913de5f` (`bank-f0.asm:440-442`, `call ends` one level down):
  `*draw` and `*show` end the check pass with one return address left, on both ROMs (V). The message of `a769c0b`
  says it was fixed later; not checked here. The new subs do not call `ends`.
- **A bank is in for more of the time.** In a loop of `*` statements a bank was over slot 1 for 28-42% of the time
  before G, 56-69% after (V). A program's own interrupt mode 2 handler that calls a stock routine in `$2000-$3FFF`
  (tried: the RET at `$2E89`) stops the machine on both ROMs when the interrupt comes with a bank in (V, mode 0).
  The limit is old (`docs/COMMANDS.md`); it is now met about twice as often. Stock's own handler is safe.
- **With the two fixes, the exact BREAK check of the snapshot's test fails** (`10:3` where `10:1` was recorded: the
  timing moved; the second failure is the variable that BREAK left). The branch head already keeps only the report
  for that case, so it should pass there. Not run on the head by me.

## Checked and found right

All scratch files are in `/tmp/claude-1000/s/937163864982/scratchpad/greview/t/`.

- `tests/fast-numbers.mjs` on the snapshot: 155 checks, 0 failed.
- **The takes against stock, register by register** (`a-takes.mjs`, `a2-detail.mjs`): 7,224 comparisons in F0 and F2.
  `takebyte_sub` new against old; `fp2bc_sub` against stock FP2BC; `takesigned_sub` against stock FP2A and the macro.
  Small numbers of both signs, 0, -0, 255/256, 65535, the false -65536, floats from 0.3 to 1E38 of both signs, a
  nonzero fifth byte, 300 random floats, 200 random small numbers. 0 differences in the result or report, A, the carry
  and Z flags, BC, STKEND, the calculator's stack, the system variables (less BREG and FRAMES), IX, IY, SP, the bank
  left in. They differ only in HL, DE, DE' and the other flag bits, which no caller reads.
- **`number_sub` against stock's TEM6** (`b-number.mjs`): 35,340 run-pass comparisons. Texts `0`, `05`, `00012`,
  `65536`, `1E2`, `1e2`, `1E+2`, `1E-0`, `.5`, `5.`, `0.0`, `.`, `..`, `1.2.3`, `1EE5`, `1E+`, 20 digits; five-byte
  values whose text and value differ, and ones that hold `$0E`, `,`, `:` or ENTER; 28 followers (space, brackets,
  operators, letters, tokens, `$0E`, control codes); 17 first characters; no hidden number; 1,500 random. 0 differences
  in the report, A, CH_ADD, STKEND, the stack, FLAGS, the system variables, SP, the bank. On return only the flags, BC
  and DE differ.
- **Check pass.** Always stock: `bit 7,(iy+1)` at `lib.inc:167`; the takes come after `ends`. 21 syntax errors in
  the hand-made list and several hundred in the fuzz: the same place and the same report.
- **Edge cases by hand** (`k-targeted.mjs`): 134 lines, 0 different. Exponents to 1E99, leading zeros, `-0`, `- 5`,
  32767.4/32767.5, -32768.4/-32768.5, 255.4/255.5, `AND`/`OR`/`NOT` after a number, a space or a token after it, `REM`,
  variables `e`, `E`, `a1`, `e1`, arrays, `VAL`, `BIN`, `PI`, `DEF FN` with one and two arguments, `FOR` with a float
  step, `GO SUB`, `IF`, `GO TO` into a line, `CONTINUE`, words in capitals, twelve statements on a line.
- **Fuzz against the ROM before G** (`f-fuzz.mjs`): 9 runs, modes 0 to 6, 7,000 random lines typed and stored then
  run, 9,808 comparisons, 0 different. Compared: the report text, the system variables, the program and variables,
  the calculator's stack, the screen, the chip's registers, picture memory and the 64 sprite records. Weakness: many
  random lines end in a syntax error or a report; in modes 3 to 6 the report text is not read, only the state.
- **Stack balance** (`g-stack.mjs`): 92 lines, typed and stored. SP at the statement's end, at the report and at the
  next statement, the depth of the calculator's stack and the bank left in are the same before and after G.
- **ON ERR, reports, BREAK** (`g-flow.mjs`): `ON ERR GO TO` around 21 statements that report from inside a take: all
  caught, the same state. 84 report lines: 0 different. 60 BREAKs on each ROM in a loop of `*sprite`, `*camera`,
  `*hide`, `*hit` (28 pressed with a bank in after G): 60 BREAK reports, stack level, bank out, `CONTINUE` runs on.
- **Fallback to stock.** Stock re-reads STKEND and the stack, so the state handed over is right (V by the unit
  tests). The stack is 2 to 4 bytes deeper than before G at that moment (I); harmless.
- **The video ROM** (`roms/ts2068-0-video.rom`, modes 1 to 6): the routines the fast paths stand in for are byte for
  byte stock's (V).
- **Interrupts** (I): STKEND is written by one instruction; the five bytes above STKEND are read as stock reads them.
- **The build**: the sjasmplus listing of F2 matches the source; both snapshots build to their own `roms/commands.bin`.

Scratch tests by name: `c-room.mjs`, `d-memory.mjs` (M1); `j-poked.mjs` (L1); `n-fix.mjs`, `o-speed.mjs` (the fixes,
in the copy `/tmp/claude-1000/s/937163864982/scratchpad/greview/fix/`); `e-poison.mjs` (audit table); `h-65536.mjs`;
`l-live.mjs`; `i-bankin.mjs`, `m2.mjs` (interrupts).
