# ROM comparison tests: review and design (2026-11-29)

Goal: stock ROM = reference. Any candidate pair (16K HOME + 8K EXROM) must look the same to a BASIC user.
**Ran** = tried in this simulator with scratch scripts (not saved). **Read** = from source or docs. **Guess** = marked.

## 1. Leap V2 tests (read; none run)
- Cases are Python objects (`tools/qual/corpus.py`: id, feature, program lines, keys, expectation, known defects).
  The study report counts 619. Coverage is per feature (118 items from the source tables, `inventory.py`, CSVs).
- Input: the program is written straight into memory (no typing); keys go through the key latch; a few typed cases.
- Judging: hand-written expected values and an exact-fraction number oracle; screen read back with the ROM font.
  `qdiff.py` compares all RAM between two builds (compiler changes only). Border colour is the verdict in `tests/*.txt`.
- Speed (their docs): one emulator, boot snapshot, 0.4-0.7 s a case; corpus 10-20 min; `make test` about 32 min;
  `qdiff` about 30 min. Needs ZEsarUX and `~/ts2068-debug`. `~/2068-rom-benchmarks`: speed work, not needed here.
- Weak or broken (their docs): the V1 tests booted a different ROM from production; an over-size test ROM was
  truncated silently; 15 test sources never ran; 5 of the author's expectations were wrong; one emulator start
  stall in about 250; every suite booted zeroed RAM until `qpoweron.py` found an uncleared table.
- **Adopt:** one case table with ids; boot snapshot; filter by id; "hung" as a result; screen-as-text in reports;
  RAM-pattern boot check; mutation controls; coverage generated, not typed; never weaken a case to make it pass.
- **Does not fit:** its language cases and oracle (different BASIC), poking program text (here the ROM must
  tokenise), hooks on internal labels, ZEsarUX, border verdicts, known-defect markers (stock defects are the spec).

## 2. What this project has
- `tests/lib.mjs`: boot, screen to text (reads the font from the **reference** HOME ROM), call code, PASS/FAIL.
- `ext-move.mjs`, `extension.mjs`: extension ROM tests; programs come from `demos/basic-tape.mjs`, which has few
  tokens and writes whole-number hidden forms itself. **Do not use it here.** `keyboard.mjs` types by real matrix
  presses, 12 frames a chord. `roms/ts2068-0.rom`, `-1.rom` equal the TSRun copies the tests load (ran).
- `core/`: Node, no DOM. `createMachine({homeRom, exRom, extra})`; AY has `onRegisterWrite`; joystick is settable;
  tape plays TAP/TZX in. **No snapshot, no printer, no tape recorder.** None needs a core change (section 5).

## 3. Tried here (ran, stock ROM)
- **Typing through the ROM works fast:** put a key code in LAST_K (`$5C08`), set bit 5 of FLAGS (`$5C3B`), run
  frames until the ROM clears it. The ROM's editor, syntax check and tokeniser do the rest: typed `10 LET a=5`
  was stored with its hidden number. About 1-3 frames a key; 20 lines (about 330 keys): 1,100 frames, 0.6 s.
  Keyword codes are injected as one byte, so the physical keys are **not** tested this way.
- **Wait after ENTER**, or the ROM drops keys (a `SAVE` token sent too early was lost).
- **"Ready" without ROM addresses:** RAM unchanged for 4 frames, ignoring FRAMES (`$5C78-A`) and the machine stack
  (`$6000-$61FF`), is not enough: `10 GO TO 10` and `PAUSE 100` look quiet too. Adding "lower two screen rows not
  blank" rejected `GO TO 10` and waited through `PAUSE 100`. A 3,000-pass `FOR` loop (795 frames) and `INPUT` were
  tried with the quiet rule only.
- `SAVE`'s "press any key" needs a matrix press (injected key: no output). Then 11,757 tape edges came out of port
  `$FE` bit 3, pilot about 2,200 T. Not yet decoded to bytes.
- `LPRINT` with no printer: "0 OK", nothing seen. With a test device on port `$FB` reading `$81`: `LPRINT "A"` made
  2,057 writes and `COPY` 45,233. Pixel rebuilding from them is not yet done.
- `SOUND` register writes are captured. BREAK (CAPS SHIFT+SPACE on the matrix) stops a loop with report L.
- RAM after 200 frames of boot was identical from three starting contents (zero and two random fills), so stock boot
  appears to define all of `$4000-$FFFF`.
- Plain `RANDOMIZE` then `PRINT RND` changes with a delay of 1 frame (0.22428894, 0.22543335). SEED is 0 at boot.
- `CHANS` records hold ROM routine addresses. RAM `$6200-$683F` holds OS code and data; `PROG` is `$6856`.
- **Speed:** 28-60x real (60x with `video.videoOn=false`). New machine 0.3 ms; boot 200 frames about 0.1 s.
  Copying RAM, CPU registers, `ticks`, `frameStart` into a **new** machine and typing `PRINT 2*3`: 8 ms, same screen,
  one RAM byte different from not copying (not identified; probably FRAMES).

## 4. Design
**Command:** `node tests/rom-compare.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT]
[--log out/rom-compare.log] [--verbose] [--jobs N]`. Reference defaults to `roms/`.
**Exit:** 0 same; 1 differences; 2 run not valid (bad file or case, failed witness or control, harness crash).
No sjasmplus, no browser. Parallel by `node:worker_threads`.

**Judging** is reference against candidate; no expected values. But each case needs a **witness**: a pattern the
**reference** report line or screen must match (for example `^0 OK`, `^6 Number too big`). Without it, a mistyped
case gives "Nonsense in BASIC" on both ROMs and passes. A failed witness is exit 2. Every `ENTER` that enters a
line must also leave the ready state with no `?` marker unless the case is a syntax case.

**Run control.** Frame limits per step (default 1,500). Reference timeout = invalid case. Candidate gets 3x the
reference's frames plus 100, then `TIMEOUT` is a difference. Compare at "ready", never at a frame number.
A slower candidate is not a failure; the log gives one total speed ratio. Steps that must time (PAUSE, BEEP) say so.
Cases that end waiting with a blank lower screen (`PAUSE 0`, own loops) use explicit `frames`, `key` or `brk` steps.
Each ROM pair gets its own boot snapshot. Each case starts from it. Also set border (port `$FE`), `$F4`, `$FF` and
AY registers (read: these live outside RAM; at boot `$F4`=0, `$FF`=0, border 7, AY 14=255). A few cases cold boot
with dirty RAM, and the snapshot is checked against a real boot.

**Observed at each checkpoint**
| What | Rule |
|---|---|
| Screen bytes and attributes; second file only in modes that show it | exact |
| Report and lower screen; ERR NR, PPC, SUBPPC | exact |
| Stored program `PROG`..`VARS`; variables `VARS`..`E_LINE` | exact, hidden numbers included |
| User RAM from `E_LINE` areas up: only RAMTOP, bytes above it (POKE, LOAD CODE), UDG | exact |
| BASIC system variables that PEEK users use (list in one file) | exact |
| Border changes, AY writes `(reg, value)`, port `$FF`, `OUT` to unclaimed ports | same order, no times |
| BEEP (speaker edges), PAUSE length | pitch and length within 2% / 2 frames (**guess**; calibrate) |
| Tape output decoded to blocks; printer output rebuilt to pixels | exact bytes / pixels |
| Boot screen | exact, except lines on an allow list |

**May differ:** FRAMES; machine stack and ERR_SP; OS RAM code and `CHANS` routine addresses; free workspace and
calculator stack leftovers; unused RAM; internal use of ports `$F4`/`$FF` paging; speed. Each exclusion sits in one
file with a reason; no per-case blanket ignores. **Guess:** other scratch variables (CH_ADD, MEMBOT and so on) will
need adding as real candidates differ; each addition is reviewed.
`PEEK` of ROM and `USR` into ROM are not compared by default (decision 1).

**Randomness:** use `RND` from boot or `RANDOMIZE n`. Plain `RANDOMIZE` and FRAMES reads: check the rule
(SEED taken from FRAMES), not the value. `IN` from floating ports: only ports the simulator defines.

**Entering lines.** Case text writes keywords as `{PRINT}`; a fixed table gives the byte; the ROM does the rest.
Never write memory or use a tape to make the program. Tapes are used only to test `LOAD`, `MERGE`, `VERIFY`, built
from tape output that the **reference** saved. A separate **keys** suite presses real matrix chords for every
keyword, mode (K, L, C, E, G), symbol, CAPS LOCK, DELETE, cursor keys, EDIT, auto-repeat, INPUT editing and
"scroll?". It is needed because injection skips the ROM's key decoder. Lesson in `STATUS.md`: type what is typed.
**Open (ran):** injecting `$0C` for `DELETE` gave "Nonsense"; find its keys and code first.

**Log** (the only thing to read; hard limit 400 lines / 40 KB, truncation stated):
1. Verdict, ROM names and SHA-256, controls, cases run/same/different/invalid, speed ratio, wall time.
2. Differences by keyword, then grouped by identical signature (field + report pair) with a count.
3. First 25 groups, at most 12 lines each: case id, typed steps, step number, field, reference and candidate report,
   differing screen rows as text, pixel box or first differing address, and the one-line repro command.
4. Other ids packed on few lines. Then the coverage table summary and gaps. Passing cases are never listed.
With everything broken (even boot), print the boot difference once and stop.

**Controls, run every time** (failure = exit 2): (a) reference against a byte copy of itself on a subset: no
differences (`--full-control` runs all); (b) generated damaged copies must each be caught by a named case: a report
message letter, a token table letter, one font byte, one behaviour byte in HOME and one in EXROM (tape). Offsets
are found by searching the reference, and the harness refuses a mutant that was not found. (c) two runs of one case
give identical observations.

**Not supported by the simulator** (so not proven): real printer handshake, paper and speed (our test device is
invented from the manual's section 2.1.13.3); tape analogue levels; exact contention; real AY audio; microdrive or
network (CAT, FORMAT, MOVE, ERASE can only be checked as stock refusals; check what stock says); cartridges other
than `.dck` images (LROS and AROS cases are in section 8); Timex expansion banks; OPEN # beyond channels K, S, R, P.

## 5. Keywords and coverage
Token table at `$0098` (ran): 97 words. Codes `$A5-$FF`, plus `$7B-$7F`, plus DELETE. **Coverage today: none.**
Kinds: **N** normal, **E** each report it can raise, **B** edge values, **S** typed syntax accept/reject,
**K** real keys, **C** channel effect. Every word needs N, S, K; the report must show a table and name gaps.
| Group (count) | Words | Extra |
|---|---|---|
| Functions (30) | RND INKEY$ PI FN POINT SCREEN$ ATTR VAL$ CODE VAL LEN SIN COS TAN ASN ACS ATN LN EXP INT SQR SGN ABS PEEK IN USR STR$ CHR$ STICK FREE | B, E |
| Print items, operators, parts (13) | AT TAB NOT BIN OR AND <= >= <> LINE THEN TO STEP | B, E (also + - * / ^ = < >, slicing, priority) |
| Program (20) | DEF FN, STOP READ DATA RESTORE NEW CONTINUE DIM REM FOR GO TO, GO SUB, LET NEXT RUN IF CLEAR RETURN ON ERR, RESET | E, B |
| Screen (14) | INK PAPER FLASH BRIGHT INVERSE OVER BORDER CIRCLE PLOT DRAW CLS PRINT INPUT LIST | E, B, C pixels |
| Editing, misc (4) | DELETE POKE PAUSE RANDOMIZE | E, B |
| Sound, ports (3) | BEEP SOUND OUT | E, B, C |
| Tape (4) | SAVE LOAD VERIFY MERGE | E (wrong name, bad block, BREAK), C |
| Printer (3) | LPRINT LLIST COPY | C |
| Streams, storage (6) | OPEN # CLOSE # CAT FORMAT MOVE ERASE | E |
Reports 0-9, A-R and the tape and cartridge messages in the ROM each need at least one provoking case (some may be
unreachable: list them). Also: line entry (insert, replace, delete a line, line 0/9999/10000, long lines, memory
full), automatic LIST and "scroll?", UDGs, block graphics, arrays and strings, number printing, FP limits.
Coverage is **computed**: from the token bytes a case really typed, plus its declared kinds and passing witness.
It means "has a case of this kind", not "fully tested".
**Time (guess):** about 900 cases x 2 ROMs at 0.05-0.3 s is 1.5-9 min on one core; keys and tape cases are slowest.
Target under 5 min with 4 workers.

## 6. Build plan (separate cheaper agents; no shared files)
**Step 0, one agent first: the interface.** `tests/rom-compare/api.mjs` (constants and JSDoc, no logic) and one
sample case file:
- `Case = { id, covers:[word], kinds:['N'|'E'|'B'|'S'|'K'|'C'], steps:[Step], witness:{report?:RegExp, screen?:RegExp},
  observe?:[channel], bootRam?:'dirty', mustFail?:bool }`
- `Step =` `{enter:text}` (type, ENTER, wait ready, check) | `{type:text}` | `{keys:[[chord]]}` | `{brk:true}` |
  `{frames:n}` | `{check:true}` | `{tape:blocks | {fromSave:name}}` | `{joystick:[a,b]}` | `{limit:frames}`
- `createRig(roms) -> rig`; `rig.fresh(case) -> session`; `runCase(rig, case) -> {checkpoints:[Obs], frames, status}`
- `Obs = {screen, attrs, lower, report, vars:{...}, program, variables, userRam, ports, ay, beeps, tape, printer}`
- `compare(refObs, candObs) -> [{field, step, ref, cand, detail}]`; `writeLog(results) -> {text, exitCode}`
- File ownership: each case file exports `default [Case]`; ids start with the file name.
| Piece | Files (only its own) | Done when |
|---|---|---|
| 1 rig: snapshot, typing, ready, limits | `rom-compare/rig.mjs` | typed samples run; snapshot equals real boot |
| 2 channels: ports, sound, tape decode, printer | `channels.mjs` | reference SAVE decodes and reloads; LPRINT pixels match screen font |
| 3 observe, compare, exclusions | `observe.mjs`, `exclude.mjs` | reference against itself is silent, also with start delayed 1-7 frames |
| 4 runner, workers, log, coverage, controls, mutants | `../rom-compare.mjs`, `log.mjs`, `controls.mjs` | exit codes; log bounded when everything differs |
| 5 cases: functions and operators | `cases/functions.mjs` | witnesses pass |
| 6 cases: program words and reports | `cases/program.mjs` | witnesses pass |
| 7 cases: screen, sound, ports | `cases/screen.mjs`, `cases/sound.mjs` | witnesses pass |
| 8 cases: tape, printer, streams | `cases/io.mjs` | needs 2 |
| 9 cases: line entry, editing, real keys | `cases/entry.mjs`, `cases/keys.mjs`, `keymap.mjs` | all 97 reached by keys |
Order: 0; then 1; then 2-4 together; then 5-9 together. After 5-9, a review pass reads each witness for meaning.
Proof of the whole: ref against ref is 0; all mutants caught; the rebuilt ROM from `out/rom-disasm` is 0; a copy
with one routine moved (calls fixed) is 0. That last one tests the exclusion list, and none exists yet.

## 7. Decisions for the owner
1. **ROM addresses a user can reach.** Programs `PEEK` the font (`CHARS` is `$3C00`) and `USR` ROM routines. Must the
   font, token table or entry points stay put? Suggested: font fixed and tested; other ROM contents not compared.
2. **Timing.** Suggested: speed never fails; only BEEP and PAUSE are timed. May a candidate be slower at all?
3. **Deliberate differences** (boot message, a fixed stock bug, a new word): suggested one reviewed allow-list file
   naming case, field and reason; the log counts allowed differences in the summary.

## 8. Cartridges, bank services and video-mode change (plan step 5, 2026-11-30)
46 cases, making 1,139 and the boot screen. All of this is the **simulator only**; none was tried on a real 2068.
| File | Cases | What runs |
|---|---|---|
| `cases/cartridge.mjs` | 9 | start-up search; BASIC AROS (autostart, `RUN`, `GO TO`, error, missing line, long lines, `INPUT`); machine-code AROS; LROS; a header that is not a cartridge |
| `cases/banks.mjs` | 16 | routines in OS RAM: status, enable, word read, block copies, calls and jumps to HOME and DOCK; some services through the dispatcher |
| `cases/video.mjs` | 21 | `CHG_V` into modes 1, 2, 6, 62 and 128 and back, repeats, from a program, too little memory; OS RAM services at their new addresses |

**How they work.** The cartridge images and the machine code are made by the tests (`code.mjs`); the code is
loaded by a typed BASIC loader. A case may carry `cartridge` (a `.dck` file); it gets its own cold boot. Cartridge
BASIC lines cannot be typed, so they are written in the manual's stored form (5.1.2.1). `CHG_V` moves in a moved
ROM, so the test routine finds it from service table entry 8 (`$1FEE`, stock `$0EA3` = `CHG_V+$15`).

**Two new rules, reviewed on 2026-11-30:**
- While `VIDMOD` is not 0, the moved machine stack (`$F7C0-$F9BF`) is ignored by the "ready" check.
- Once the reference has opened the second display file, bytes `$F7C0-$FFEF` above `RAMTOP` are not compared for
  the rest of the case (`MOVED_OS` in `exclude.mjs`). The user graphics are still compared. Reason: that is the
  moved stack and OS code, not compared at their usual place either. Before the rule, six moved pairs differed in
  13 video cases, only in `userRam`, only at `$F7CB-$FFEF`, over every checkpoint (228 a variant). A stale address
  left in the moved code would now be seen only if a case runs it; the five `video-services-*` cases run some.

**How strong the new cases are.** Damaged copies of stock: 8 faults were put in, one at a time, before the
`video-services-*` cases existed; 7 were caught. The one missed was a changed relocation list entry, which led to
those cases. Then each of the list's 61 entries was damaged alone and the video cases run: **31 caught, 30 not.**
Missed: `$6232 $633E $6344 $6348 $634E $6357 $6417 $641E $6428 $6465 $646D $64AC $650E $6516 $653A $6566 $6694
$66C0 $66FD $6703 $6730 $674F $6750 $675A $6776 $677D $67A7 $67DC $67E3 $67F6`. Sorted by address in the
disassembly, **not traced**: 14 in `XFER_BYTES` and its helpers, 5 in `PUT_WORD`, 10 in bank status and selection
(expansion-bank branches; the simulator has no such bank), 1 in the dispatcher's RAM-service path. Scripts were
scratch work and are not in the repository.

**Left without a case**, because stock itself cannot do it here, and a reset or hang proves nothing:
- `XFER_BYTES`, or a RAM service through the dispatcher, after a mode change (see `ROM_BUGS.md`).
- `PUT_WORD`; a buffered `XFER_BYTES` of 1,200 bytes or a downward one.
- An AROS header with language type 3: stock did not reach "ready", with a garbled screen. The manual says report
  S. Guess, not checked: the error is raised before the system variables are set up.
- The dispatcher services for `GOTO_BANK`, `CALL_BANK` and `XFER_BYTES` (their table entries are one byte low).

**Coverage** with 1,139 cases: HOME 93.6% (12,163 of 12,993 instruction bytes), EXROM 79.3% (4,358 of 5,495).
Not run: expansion-bank code (`BLDSCT`, the largest gap, and branches of the bank routines), `PASSIN`, `PUT_WORD`,
parts of `INITSYSVAR`; in HOME `NEWDEV`, `OPCHAN`, `CLCHAN`, `RESET *`, bank `USR` return (`USRRET`) and smaller
pieces (`out/rom-disasm/coverage.txt`). Code that ran has not had every branch or address use tried.

**Result (2026-11-30):** stock against stock, and all six moved pairs against stock: 1,140 same, 0 different,
0 invalid, 9 of 9 controls (`--full-control` for stock). `residual.mjs`: nothing but `BREG` in all six.
