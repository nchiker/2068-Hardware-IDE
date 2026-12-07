# Step J end review (Opus, 2026-12-07)

Code read: `git diff 6f24640..298a26b` without the FPGA board check docs (J1 b6cc3c2, J2 6bcf362, J3 8a8103d, tests 298a26b).
Marks: **V** read in a file, **P** shown by a throwaway script (session scratchpad, not kept), **I** inferred.
No code changed, nothing rebuilt or committed. No change to the functions' names or forms: none was needed.

## Run here (alone, on 298a26b)
`functions` 133 of 133, `functions-speed` 3 of 3 (the same figures as `COMMANDS.md`), `demos ask` 6 of 6 (screens looked at:
`out/demos/ask-playing.png`, `ask-end.png`), `demos-page ask` 3 of 3 (so the last line-length edits are covered), `ui-layout` 173,
`ui-behaviour` 55, `storage-lab` 46, `commands-bin` 1, `commands` 78, `plain-words` 51; all passed. `demos/ask.tap` is the build of
`demos/ask.bas` (P). Not run: the full suite, `programs`, `rom-compare`, `rom-compare-video`.

## Findings, most serious first

### 1. Medium: the demo "Ask the machine" asks questions it never answers on screen
The screen shows three questions (`@touch(1): ball 1, a wall?`, `@touch(2): ball 2, a wall?`, `@hit(1,3): on the gem?`), but no
answer is ever printed beside them: what the functions return is only seen as the counts `walls 4 and 5   gem 4`, which carry no
label saying they come from those questions. "Each ball asks about itself." is wrong (the program asks). The step's main idea,
that asking about one sprite keeps the others' answers, is only stated in the last line ("Asking one keeps the others."); the
screen never shows it happen. The owner has said demos must explain themselves (memory: demos must show and explain).
The layout is clean (balls run between the text rows and never touch them; walls red, balls yellow, gem cyan).
**Fix:** print each answer live after its question each pass (`= 0`, `= 2 wall`; `@hit(1,3) = 1`), so the number the function gives is
what the viewer watches; label the counts ("bounces: 4 and 5, gem crossed: 4"); replace row 21's line with what the loop does
("The program asks; no POKE, no PEEK."); at the end, one line that shows the kept answer (for example, ball 2's last wall answer
was asked after ball 1's in the same pass, so `*touch` would have lost it). Lines stay 32 characters or less. Rebuild the tape,
rerun `demos ask` and `demos-page ask`, look at both screens.

### 2. Medium: the IM 2 limit is real, and it shows quickly (was "not seen, not tested")
P. A loop `FOR i=1 TO 3000: LET a=@speed: NEXT i` at 1x, 128K added, with a program's own IM 2 routine:
- routine reads a character **somewhere else** with `RST $18` (CH_ADD saved, pointed at an "x", put back; safe for stock BASIC:
  the same routine with `LET a=PI` runs all 3,000 turns on a stock machine and with the hardware): **`C Nonsense in BASIC` after
  34 interrupts** (about half a second). Ten `@speed` a turn: the same.
- routine that calls `RST $18` at the program's own CH_ADD (saved and put back): harmless, 3,000 turns, `0 OK`.
- (A routine that calls `RST $18` and does NOT put CH_ADD back breaks stock BASIC too: `SKIP_OVER` moves CH_ADD past a space or a
  hidden number. Not the door's fault.)
At `$2AAD` the hardware's bit agreed with the character every time when nothing read elsewhere (instrumented, 0 disagreements),
so the failure is exactly the one section 9 predicted: the routine's read lands between stock's read of the `@` and `$2AAD`.
**Fix (docs, recommended):** `COMMANDS.md` limit (3), the header comment of `core/command-hw.js`, `FPGA_ARCHITECTURE.md` 3.9
("Unknown") and `STEP_J_PLAN.md` section 9 say: shown, only when a program's own interrupt routine reads BASIC text at another
place through `RST $18`/`$20` (moving CH_ADD); a routine that reads at CH_ADD, or never reads text, is safe. Such routines are rare.
**Hardware alternative (owner's choice, not recommended now):** a second bit, "an interrupt was acknowledged since the last
`$2AAD`" (M1 with IORQ on the bus, cleared at `$2AAD` and at a statement start), with the note = `@` bit OR that bit. A wrong entry
is harmless (the bank checks the `@` and sends the error back to `$0008`), but a syntax error with no `@` would then sometimes reach
stock's handler later than on a stock 2068, which the `@` bit was built to avoid. Feasible in an FPGA (one bit, one bus decode).

### 3. Low: `@touch` moves the command hardware's index register in the middle of a statement
P. `OUT 39,51: OUT 47,100: OUT 39,52: OUT 47,7: OUT 47,@touch(1)+9` wrote the 9 into byte 49, not 101: `gathertouches` and
`keeptouches` leave the index at 49. Port `$27` is put back by the hardware, the index `$33` is not. (`*touch`, `*save` and the
storage words move it too, but between statements; a function runs inside one.) No command or demo streams across a function today.
**Fix:** in `fntouch`, read register `$33` before `gathertouches` and write it back before `fnbyte` (about 30 T), or say in
`COMMANDS.md`'s register table that the 256 bytes are the hardware's own and a program must not rely on the index across a `*`
word or a function.

### 4. Low: the owner's typed test no longer runs on the owner's machine
V. Before 298a26b, `tests/functions.mjs` ran the owner's four lines on `{ speed: 8, memory: 'plus-128k' }` (stock SCLD, as
section 5 of the plan: "Classic + * commands, 8x, 48K + 128K"). It now uses `FASTEST`, which adds `video: 'scld2'`.
**Fix:** `fitted({ speed: 8, memory: 'plus-128k' }, built.rom, true)` for that block.

### 5. Low: docs
- `COMMANDS.md` heading: "`tests/functions.mjs` 137"; since 298a26b it has 133 checks.
- `COMMANDS.md`, `*speed`: "Not a function: read the speed with `@speed`" now reads as a contradiction. Say "`*speed` gives no value:
  read the speed with `@speed`...".
- `STATUS.md` J3: "typed in Node and in the page": no test types it in the page, and I could not check a hand run; keep "in the
  page" only if the builder really typed it there.

### 6. Nit: `tests/run.mjs` lists the stock ROMs at the wrong path
`CORE` adds `roms/ts2068-0.rom` and `roms/ts2068-1.rom` ("tests/lib.mjs reads the stock ROMs"), but `tests/lib.mjs` reads
`../Leap-IDE/tsrun/roms/`. The bytes are the same today (compared), so no test is skipped wrongly. Point `tests/lib.mjs` at the
project's own `roms/`, or list the real path.

## 298a26b: does any change weaken a test or skip one that should run?
No, apart from finding 4.
- Every narrowed dependency list was checked against what the test reads (`tape-door`, `plain-words`, `tape-door-speed`, `commands`,
  `commands-more`, `added`, `page`, `ui-layout`, `ui-behaviour`, `basic`, `pi`, `storage-lab`, `motion`, `speed-door-speed`): the demo
  tapes each one clicks or loads, `tapes/labtest.tap`, the bridge, `demos/basic-tape.mjs` with `tools/make-tape.mjs`, `basic-move.asm`
  and `hw.inc` are listed. The others only grew.
- `--jobs 2` reaches `rom-compare`, `rom-compare-video` and `programs` (both read `--jobs`); a weight never exceeds the limit, so
  the pool cannot stall.
- `functions.mjs`: the 4 dropped checks are repeats of the owner's test; the values at 1x and 2x still tell `@speed` apart from the
  other functions in every sum; waiting for the report is stricter than a fixed frame count. Painting off: the touch checks still
  see 1, 2 and 3, so the chip's touch logic runs without painting (V `scld2.js` 518).

## Checked and right (V, and P where tests or scripts ran)
- Z80: the stack drop of 10 at `fnentry` (four pushes and `$1BEE`), B = 0 and FLAGS bit 6 at `OPTEST`, nothing stacked while checking,
  capitals only while checking, `fnnot` back to `$0008` with every register as it came, `fnnothing`'s put-back of CH_ADD, `@hit`'s
  n/m order as `*hit`, `fntouch`'s 18-byte frame (16 answers and the pushed BC) and the bit and byte of sprite n, `fnlong`'s short form
  and its floating point form (exponent `$98`, sign cleared). Errors (`outofrange`, `refused`) leave through `leave` with junk on the
  stack, which stock's handler drops, as every `*` word does.
- `@frames` cannot tear: high byte, `LD HL,(FRAMES)`, high byte again; stock's interrupt (`$0038`: `INC HL`, store, `INC (IY+$40)` on
  zero) is atomic to it. No `DI`.
- Bytes 32-48: no other bank uses them (F3 0-22, F1 2; V by every `CMDINDEX` use); reset and `NEW` clear all 256; `*mode` writes byte 48
  := 0 before the mode; the only mode writers are F1's `*mode` and a program's `OUT` (the stated limit).
- The door in `core/command-hw.js`: note at `$2AAD` = HOME in the first 16K and the `@` bit; forgotten at `$2AB0`; acted on at
  `$0008` after door 1's note and before the words door; the words note kept through the function door and door 2; the patch to
  `$2018` cleared by the fetch there; register `$30` reads 8 after a function (P).
- FPGA: two fetch comparators and the data of the next memory read (not M1, not refresh) compared with `$40` give the bit; two more
  fetch comparators, one note bit, one more patch target. No new memory. Feasible (I, not designed).
- Refusal as stock without the hardware, and for errors with no `@` (no entry, stock's state at stock's time): tested (`functions`,
  `commands`).
- P, not in the tests: `*speed 1: *speed @max` gives the app's speed; `SAVE "c:p"+STR$ @speed` and `LOAD "c:p"+STR$ @max` work.
