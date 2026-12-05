# Step G plan: cheaper `*` statements

Drafted by a Sonnet agent, 2026-12-04, from a study with scratch scripts (not kept in the repo). Nothing is built in the repo.
No ROM source, core file or test was changed. Marks: **V** = measured or read in a file (file:line or the scratch measurement named),
**I** = inferred or estimated. Everything below is **not tried on a Pi 400**.
Units: T-states of the 2068's Z80 (3.528 MHz, so 3,528 T = 1 ms; V `core/clock.js:6,15`). Bus waits (contention) are inside the figures.

## 0. Why this step
A `*sprite n,x,y,p` costs 10 ms, a `LET` 2.2 ms (V `STATUS.md`, F4 end review). Motion programs run `*` statements in a loop, so
the cost sets the frame rate (the Motion demo makes about ten frames a second). Target: `*sprite` with four numbers close to a
`LET` with four numbers. Rules that stay: stock ROM never changed, mode 0 stays stock (`rom-compare`, `rom-compare-video`,
`programs` 26 SAME), no new hardware needed (FPGA feasibility), plain ES modules, tests run with one `node` command.

## 1. What was measured, and how
- **Profiler (scratch, not in the repo):** a machine as `tests/motion-lib.mjs` `fitted(2)` makes it (V), a stored line
  `10 FOR i=1 TO 6: <statement>: NEXT i: POKE 60000,1`, `RUN`, then `m.stepInstruction()` one instruction at a time (V `core/machine.js:89`).
  Each step's T-states = `bus.ticks` before and after, divided by `bus.clockDiv` (contention included). Which bank is in slot 1 = `m.added.memory.command`
  (V `core/mapper.js:71`; null = stock). A statement runs from one fetch of `$1A45` (stock's statement start, V `commands-build.mjs` RELIED_ON `0x1A45`)
  to the next, with `PPC` = 10. Iterations 2-6 are averaged (the first makes the variable). The frame interrupt (about 900 T a frame,
  1.3%) is taken out. Routines of the banks come from `buildCommands()` symbols (V `commands-build.mjs:139`); the rebuilt ROM equals `roms/commands.bin`.
- **Attribution:** each T-state goes to the bank routine that was last running when stock was entered (so stock's work for a `NUMBER` call is a
  `NUMBER` cost, with the gate's `leave`/`tobank` glue counted apart).
- **Agreement with FRAMES (V):** total / 3,528 gives `*draw` 2.5 ms (FRAMES 2.7), `*hide 0` 3.1 (3.2), `*camera` 4.6 (4.4), `*hit` 6.5 (6.6),
  `*touch` 6.9 (7.0), `*sprite 0,i,50,0` 10.1 (about 10), `LET a=1` 2.2 (2.2).

## 2. The profile (V; one statement, run of a stored line, T-states)
| Statement | Total | Stock before + after the door | Name search (gate) | NUMBER | TAKEBYTE | 16-bit takes | Word's own code (+STKA, optnum, chip I/O) | Glue (gate `leave`/`tobank`) in the columns |
|---|---|---|---|---|---|---|---|---|
| `LET a=1` | 7,704 | all stock | - | - | - | - | - | - |
| `LET a=i+50+0+1` | 19,389 | all stock | - | - | - | - | - | - |
| `POKE 60001,i` | 11,793 | all stock | | | | | | |
| `BORDER 1` | 6,340 | all stock | | | | | | |
| `*draw 0` | 8,838 | 1,155 | 2,218 | 3,025 | 1,926 | 0 | 514 | 633 |
| `*show 0` | 9,124 | 1,152 | 2,483 | 3,026 | 1,953 | 0 | 511 | 633 |
| `*hide 0` | 10,995 | 1,178 | 3,723 | 3,033 | 2,011 | 0 | 1,050 | 787 |
| `*camera i,0` | 16,160 | 1,189 | 3,211 | 6,960 | 0 | 3,773 (+211 COMMA) | 815 | 1,166 |
| `*hit 60000,0,1` | 22,752 | 1,183 | 4,626 | 9,304 | 4,023 | 1,936 | 1,244 (+437 COMMA) | 1,436 |
| `*touch 60000` | 24,288 | 1,195 | 4,418 | 3,235 | 4,014 | 1,937 | 9,489 | 1,449 |
| `*sprite 0,i,50,0` | 35,795 | 1,168 | 3,598 | 13,457 | 7,898 | 3,745 (+451 COMMA) | 5,478 | 2,748 |
Per call (V, `*sprite`: 4 `NUMBER`, 4 `TAKEBYTE`, 2 `signed16`, 2 `STKA`, 2 `COMMA`): **a `NUMBER` is about 3,270 T** (stock reading the number 2,860, glue 410);
**a `TAKEBYTE` about 1,990** (stock FP2A 1,550, glue 440); **a `signed16` about 1,900**. A variable instead of a literal adds about 1,000 (`*sprite 0,i,50,0` 35.8k against `0,5,50,0` 35.0k plus 0.8k).
Comparison (V): `LET a=i+50+0+1` 19,389 and `POKE 60001,i` 11,793 are the stock statements with the same numbers.

**Where the stock time goes (V, the hot addresses of `*sprite`, not an exact map):**
- `NUMBER` calls stock's `TEM6` then `EXPRN` (`$2854`). In run mode a literal is easy (skip the digits to the `$0E`, stack the 5 bytes, `STK_M`; V Technical Manual `M2A73`-`M2A81`), but
  `EXPRN` first searches a table for the character with `SEARCH` (`$136B`, a byte-by-byte loop; V `M2858`) and again an operator table at its end (`M2AE1`): about 1,000 T a number, 5,000 T in all of `*sprite`.
- `TAKEBYTE` calls `FP2A`, which calls `FP2BC` (`$3160`): two calculator entries (`RST $28`, `QUIT`, then `DROP`, `QUIT`; V `M3160`-`M316B`) for a number that is already a whole number.
- The **gate's name search** walks the name table byte by byte: 250 T a name passed (V `gate.inc:112` `skip`). `sprite` is the 9th name of bank F0, `hide` the 10th.
- Pre/post (1,200 T a statement): stock's statement loop, the `RST 8` error entry and the end of statement. Stock; not changeable.

**Name search by word (V, typed line, T-states from the statement start to the word's first instruction; includes the capitals loop):**
F0 `*put` 1,502, `get` 1,738, `fill` 2,086, `window` 2,582, `draw` 2,727, `show` 3,039, `flip` 3,336, `camera` 3,822, `sprite` 4,192, `hide` 4,274, `shape` 4,794, `touch` 4,991, `hit` 5,137;
F1 `mode` 5,610 ... `scroll` 7,479; F2 `cls` 7,044 ... `copy` 9,054; F3 `tape` 9,426; **an unknown `*zzq` 9,239** (the old text said 5,500; four banks with 33 names now).

## 3. The guesses in the brief, checked
- **"The check pass re-reads each number at run time": false (V).** A stored line has no check pass at run time: FLAGS bit 7 is set, `ends` returns at once (`gate.inc:148`), the profile shows one `ends` and no `ENDTEM` before the run.
  A typed line (direct command) has both passes, once. The slow part is stock's `EXPRN` and the calculator, called through the gate's glue.
- **"The dispatcher's name search costs a lot": partly true (V).** 3.6k of 35.8k for `*sprite` (10%), and 1.2k to 3.7k for the others. The big costs are the numbers (13.5k) and the takes (11.6k).

## 4. Options
| # | Option | Saves (V = prototype measured; I = estimate) | Risk to stock / mode 0 | FPGA | Bank bytes | Two-pass rule |
|---|---|---|---|---|---|---|
| A | **Take a whole number in the bank** (`takebyte_sub`, a new `fp2bc_sub`, `stka_sub`): look at the 5 bytes at STKEND-5; if `00 sign lo hi 00` do FP2A/FP2BC/STK_A here, else call stock as now | V: `TAKEBYTE` 1,990 -> 180, `signed16` 1,900 -> 220; `*sprite` -10.4k T | none (bank code only; stock never runs differently) | none: ROM code | about +240 in each bank that uses it (F0 +198 measured) | unchanged: takes come after `ends`, which never returns in a check |
| B | **Read a literal in run mode in the bank** (`number_sub`: digits, `$0E`, 5 bytes, then `,` `:` or ENTER; copy to the calculator stack; set FLAGS bit 6; else stock's `TEM6`) | V: `NUMBER` 3,270 -> 340 for a literal; `*sprite` -8.9k T (3 literals) | none: run mode only; a typed line still goes through stock (hidden copies stored) | none | in the 240 above (105) | unchanged: the check pass still reads with stock; this is "numbers in run mode only" |
| C | Hot words first in F0's name table (`sprite hide touch hit camera draw show flip shape put get fill window`) | V: `sprite` 3,598 -> 1,290, `draw` 2,218 -> 2,637 (later), `hide` 3,723 -> 1,449 | none (names are unique; a name must end where typed) | none | 0 | none |
| D | First-letter index or a length byte in each name table, with the gate's search changed | I: name search about 600 T for any word (saves 1-4k) | gate changes in all banks; tests that build extra banks (`commands-more`: 6 and 15 banks) must follow | none | **the gate is full** (V: `enter` to `leave` fill `$2F00-$3045`; 2 bytes spare); needs `setslot`/`unprotect`/`clash` (about 90 bytes) moved out of the gate, or a per-bank search routine | none |
| E | A variable read in the bank (`FIND_N` through one `CALLSTOCK`, not through `EXPRN`) | I: 3.3k -> about 1.5k per variable | none | none | about +60 | run mode only |
| F | A run-time cache of the parsed statement (address -> bank, routine) | I: the name search only (about 3k); numbers still have to be read | **stale after an edit, `MERGE`, `POKE` into the program**; wrong word run | needs a RAM and invalidation logic | RAM | a cached statement skips the check; unsafe |
| G | Skip the check pass of a stored line | V: 0 (there is none at run time) | - | - | - | - |
| H | Hardware name lookup (CAM / hash register) | I: 3k | none | a software-free device is possible but costs logic for 3k T; not needed | - | none |

Prototype (V; scratch copy of `rom-ext` in the scratchpad, F0 only, built with sjasmplus, not in the repo): A + B + C together,
same loop and numbers as section 2:
| Statement | Before | After | LET with the same numbers |
|---|---|---|---|
| `*hide 0` | 10,995 (3.1 ms) | 4,434 (1.3 ms) | `LET a=1` 7,704 |
| `*draw 0` | 8,838 | 5,140 | |
| `*camera i,0` | 16,160 | 9,609 | |
| `*hit 60000,0,1` | 22,752 | 7,430 | |
| `*touch 60000` | 24,288 | 12,935 (its own code is 9.4k: a later look) | |
| `*sprite 0,5,50,0` (literals) | 34,990 | 9,555 (2.7 ms) | `LET a=i+50+0+1` 19,389 |
| `*sprite 0,i,50,0` | 35,795 (10.1 ms) | 13,610 (3.9 ms) | 19,389 (5.5 ms) |
**`*sprite` with four numbers falls to 13.6k T, under a `LET` with four numbers (19.4k).** What is left in the 13.6k: the variable 3.2k (stock `EXPRN`), the word's own code and chip I/O 6k, stock pre/post 1.2k, name search 1.3k.

**Equivalence check done in the scratch (V):** 50 typed lines (valid, floats, negatives, out of range, `1E3`, spaces, 3 programs, modes 0, 2, 5, errors) run on the stock-path ROM and the prototype: the same screen text
and the same bytes in `$5C00-$5CFF` (the system variables), except the calculator's scratch byte `BREG` (`$5C67`), which stock's `RST $28` changes and the bank path does not.

## 5. Recommendation
**Do A, B and C (parts G1-G3). Do not do D, F, G, H now; E is optional (G4).**
Why: A and B are bank code only (no stock byte, no new hardware: the same ROM image could be in an FPGA machine's bank ROM), they keep the two-pass rule as it is, they
leave stock's path as the fallback for everything unusual, and they bring `*sprite` under a four-number `LET` (V prototype). C costs no bytes. D saves less than A and B together and needs the gate's bytes. F is unsafe. Expected saving: **about 22k T (6.2 ms) on a `*sprite` with a variable, 25k on one with literals; 6.5k T on `*hide`; 4k on `*draw`**.
Not all words: the benefit reaches every word in banks that include the fast subs (F0, F2, F1). F3 has 232 bytes free (V `STATUS.md`) and keeps the stock subs (its words are file calls, not in loops).

## 6. Parts (one builder straight through; each part commits when its tests pass; never push)
**G1: take a whole number in the bank (A).**
- In `lib.inc` a second macro `STOCKSUBS_FAST` next to `STOCKSUBS` (F3 keeps the old; the old one is removed from a bank in the same part that moves it to the fast one: no copy kept, `remove-replaced-code`). New: `room_sub` (carry if RAMTOP - STKEND < 512; the first draft tested SP, which on the 2068 is below BASIC and never fired: Z80 review M1), `takebyte_sub`, `fp2bc_sub`, `stka_sub`. `take16`, `signed16` (F0) call `fp2bc_sub`; the `CALLSTOCK STKA` of `optnum` and `spritecmd` call `stka_sub`. Each falls back to the stock call when the number is not `00 00 lo hi 00` (or, for a take, not in range), so stock reports the error with its own code.
- **Audit (the builder, by reading each use):** what a caller reads after a take. Stock's FP2A leaves BC = 00:lo and HL, DE at calculator values; the fast path sets B = 0, C = lo and keeps HL, DE. `bank-f2.asm:281` has a note that FP2A "does not keep C". Check every `TAKEBYTE`, `TAKE16`, `signed16`, `take16` use in F0, F1, F2.
- Tests: all existing tests in section 8 still pass; new `tests/fast-numbers.mjs` (section 7).
**G2: read a literal in the bank (B).** `number_sub` fast path, in `STOCKSUBS_FAST`. Conditions: FLAGS bit 7 set (run mode); at CH_ADD digits, then `$0E`; the 5 bytes then `,` `:` or ENTER; room for 5 bytes (RAMTOP - STKEND at least 512, else stock). It copies the 5 bytes to STKEND, sets CH_ADD past them and FLAGS bit 6, and returns A = the next character, as `EXPRN` does. Everything else (check mode, a sign, a variable, `1E3`, a space, an operator, a bracket) goes to stock's `TEM6` as now. Tests as G1.
**G3: hot words first (C).** Reorder F0's name table. `docs/COMMANDS.md` lists the order as "first bank with the name wins": unchanged between banks. Update the table text if it lists order. Tests as G1 plus `tests/commands.mjs` name checks.
**G4 (optional, only if the owner says yes): a variable in the bank (E).** One `CALLSTOCK FIND_N` path for a single-letter variable followed by `,` `:` ENTER, in run mode. Measure first; keep only if it saves 1k T or more a variable.
**G5: speed test and end of step.** `tests/fast-speed.mjs` (the profile cut down: the statements of section 2 in a FOR loop, FRAMES against a `LET` in the same loop, before and after numbers printed; the "before" column is the table in section 2, kept in the test as data); `docs/COMMANDS.md` Speed section (the old 5,500 T figure for `*zzq` is stale: 9,239 T typed with four banks), the ten-frames-a-second line of the Motion demo checked again, `STATUS.md` line per part; the manual's remarks that a `*` statement costs 3 to 10 ms updated. "Not tried on a Pi 400."
FPGA note (what stands behind it): no hardware is added. The code is in the command banks' ROM, an 8K bank each; the FPGA machine holds the same bank image. Nothing is designed or measured for an FPGA. Not tried on a Pi 400 (nothing has run on one; the speed is T-states in the simulator at 3.528 MHz).

## 7. Tests (new and kept)
- **Every existing `*` word gives the same results and errors, typed and in programs (V to run):** `motion-words` 79, `motion` 11, `commands` 77, `commands-more` 53, `commands-bin`, `above-gate`, `windows`, `windows-picture`, `scld2-*` that use `*`, `picture-files` 31, `plain-words` 51, `tape-door` 70, `ram-disk` 47, `open-files`, `manual-motion` 52, `lab`, `page`, `pi`, `added`; then the whole suite by a low-cost agent with `node tests/run.mjs --all --jobs N`.
- **Syntax errors still caught when a line is typed (V to run, new):** typed `*sprite 0,5,`, `*sprite 0,5`, `*hide`, `*sprite "a",1,2`, `*camera 1 2`, `*sprite 0,5 6,7` (nonsense), a line with a bad word after a good one: each gives the same report and the line is not stored as on the HEAD ROM. A stored line with `*sprite 0,5,50,0` then listed shows the hidden numbers stored by stock (the fast path only reads them).
- **`tests/fast-numbers.mjs` (new):** the 50 lines of the scratch equivalence check, with expected texts and the system-variable bytes recorded from the HEAD ROM (commit `9687ea7`) before any change, plus: a literal then a space, `,` `:` ENTER; `1E3`, `.5`, `2.5` (rounds to 3 as stock), `-5`, `-0`; 255, 256, 65535, 65536, -32768, -32769, 32767, 32768 in `*sprite x` and `*camera`; a variable holding 2.5 and one holding 300; a program with a line edited so a literal has no hidden number (as stock: the same result); a program where the calculator stack is nearly full (RAMTOP - STKEND under 512: the fast path must hand over to stock, which reports `4` or runs as stock); BREAK in a loop of `*sprite`; every error report of F0 words after the change.
- **`rom-compare` and `rom-compare-video` 1140 same (one known different `io-cat-syntax-bare`), `programs` 26 SAME:** run after G1, G2, G3 (V to run). No stock ROM byte is changed; the program set has no `*` line, so they show only that nothing outside the banks moved.
- **Speed (new, G5):** before and after numbers for every statement of section 2 (T-states from the profile style and FRAMES from a `FOR` loop of 200), printed, with a pass/fail only for the equivalence.
- **Build checks kept:** `commands-build.mjs` RELIED_ON bytes (the fast paths use no new stock address; `STKEND` `$5C65` is a system variable, not ROM), `checkUpper`, the gate bytes equal in all banks (the gate is not touched in G1-G3).

## 8. Decisions for the owner (recommendation first)
1. **Do G1, G2 and G3 (A, B, C), bank code only.** Recommended. Alternative: G3 alone (zero bytes, saves 2.3k on `*sprite`, 6%) or G1 alone (saves 10k, 29%).
2. **Bytes:** F0 +198 (1,568 free before the gate -> 1,370); F1 about +240 of its 389 free (leaves about 150); F2 about +240 of 1,193; **F3 stays on the stock subs (232 free).** Recommended. Alternative: no change in F1 (words `*mode`, `*palette`, `*save`, `*load`, `*cls`, `*scroll`, `*pan` keep their current speed).
3. **G4, a variable in the bank:** recommended **no** for now; measure after G3 and ask. A variable stays at 3.2k T.
4. **The name search (D) and the gate bytes:** recommended **no**. After G3 the search is 1.3k for the hot words and 9k only for a name no bank knows. Alternative: free 90 gate bytes by moving window helpers into the banks that use them and add a first-letter index (a gate change in every bank, every test that builds its own bank).
5. **Words slower after G3:** `*put`, `*get`, `*fill`, `*window` move to the end of F0's table (about +1,100 T each; not used in loops). Recommended: accept.
6. **Stated limit to put in the manual:** a number written with a space after it (`*sprite 0 ,5,6`), an operator (`*sprite 0,i+1,6`), a bracket, or a sign goes the slow way: the same result, 3k T more a number. Recommended: state it.
7. **Out of this step:** `*touch` spends 9.4k T in its own code (stock memory writes of the touch bytes: not read in this study); `*hit` 3.1k. Ask for a separate look. Recommended: yes, as G6 after G5, only if the owner says so.

## 9. Open (not known)
- The prototype is F0 only and was not run through the repo's tests (they load `roms/commands.bin`); the 50-line check and the profile did run on it. The builder must run the suites.
- The register audit (G1) is not done; one place is known (`bank-f2.asm:281`).
- Cost of F1's and F2's own words was not profiled (only F0's are).
- The frame interrupt's 900 T a frame and the video engine's work are outside these figures.
- A Pi 400: not tried. The fast paths are plain Z80 code, so the same T-states are expected there; nothing measured.

## 10. Opus review and decisions (main session, 2026-12-04)
The owner chose this step ("make `*` statements cheaper", after F). Review of the profile and plan: the method is sound (totals match the
FRAMES numbers); the brief's guesses are rightly refuted; the fallbacks keep stock behaviour for everything unusual. Settled here
(engineering, no owner question needed):
- **Do G1, G2, G3** (decision 1).
- **Banks (decision 2): F0 and F2 get the fast paths** (the words games call each frame: motion words, `*box`, `*copy`, `*cls`, `*scroll`).
  **F1 and F3 keep stock's routines** (F1 has 389 bytes free and its words are rarely in a loop; F3 has 232). A profile can move F1 later.
- **G4 (variables): no, for now** (decision 3): with A+B+C a `*sprite 0,x,y` is under a four-number `LET`. Measure the Motion demo's frame
  rate in G5 and say it in STATUS.
- **D: no** (decision 4). **Reorder: accept** the slower `*put`/`*get`/`*fill`/`*window` (decision 5). **Manual remark: yes** (decision 6).
- **`*touch` (decision 7): include a small part G3b:** read the 16 answers in one pass (`$56` once, then `$57` sixteen times) into a
  16-byte buffer, then spread them into the 64 bytes. Measure before and after. `*hit` stays.
- **Review points for the builder:**
  1. G2 checks the characters between CH_ADD and `$0E` are number characters only (digits, `.`, `E`, a sign after `E`), else stock.
  2. G1/G2 keep every register and flag the stock calls they replace keep or set (FP2BC's carry and Z/NZ, FP2A's carry), per call site;
     write the audit as a comment table in `lib.inc` (the known one: `bank-f2.asm:281`).
  3. `fast-numbers` records its expected results from the ROM at `af9e464` (HEAD before G) and compares the whole of the system
     variables (`$5C00-$5CCB` except BREG) and the calculator stack after each line, not only screen text.
  4. The Motion demo must stay right (its tests) and its new frame rate goes in STATUS.
Mid-step review after G2; end review after G5 (both in the main session). Not tried on a Pi 400.

## 11. Results (builder, 2026-12-04; V = run, I = inferred)
Built as G1 (a whole number taken and stacked in the bank, F0 and F2), G2 (a literal read in the bank), G3 (hot words first in F0), G3b (`*touch` in one pass);
F1 and F3 keep stock's routines. `tests/fast-numbers.mjs` (151 cases, 155 checks, recorded from the ROM of af9e464: text, system variables except BREG and FRAMES,
calculator stack, picture checksum) and `tests/fast-speed.mjs` are the tests; `rom-compare`, `rom-compare-video` and `programs` match stock. Not tried on a Pi 400.

**One statement, T-states (profile of a stored line; V). 3,528 T = 1 ms.**
| Statement | Before | G1 | G2 | G3 + G3b | Now, ms |
|---|---|---|---|---|---|
| `*draw 0` | 8,838 | 7,131 | 4,619 | 5,112 | 1.4 |
| `*show 0` | 9,124 | 7,416 | 4,966 | 5,429 | 1.5 |
| `*hide 0` | 10,995 | 9,087 | 6,713 | 4,389 | 1.2 |
| `*camera i,0` | 16,160 | 13,175 | 10,598 | 9,727 | 2.8 |
| `*hit 60000,0,1` | 22,752 | 17,337 | 10,226 | 7,676 | 2.2 |
| `*touch 60000` | 24,288 | 16,622 | 14,716 | 10,264 | 2.9 |
| `*sprite 0,5,50,0` | 34,990 | 21,891 | 12,208 | 9,458 | 2.7 |
| `*sprite 0,i,50,0` | 35,795 | 22,828 | 15,583 | 13,690 | 3.9 |
| `LET a=i+50+0+1` (stock) | 19,389 | | | | 5.5 |
Bank free bytes before the gate: F0 1,568 -> 1,315, F2 1,193 -> 1,014 (F1 389 and F3 232 unchanged). What is left in `*sprite 0,i,50,0` (13.7k): the variable 3.2k
(stock `EXPRN`), the word's own code and chip I/O 8k (the record read-modify-write, the go clear added by the review fix included), stock before and after 1.2k, name search 1.3k.

**One pass of the Motion demo (V; `demos/commands-motion.tap`, 5 passes, instruction by instruction, ms of CPU time; the frame interrupt, 13,600 T a pass, is left out).**
Before step G 273.7 ms a pass, now 250.4 ms (a 9% gain); by `*FLIP` writes over 20 s of machine time 3.4 passes a second before, 3.8 now.
| Line | What it does | ms | of it stock | of it bank (gate, words, chip waits) |
|---|---|---|---|---|
| 240 | `INK 0: *BOX` (gauge cleared), `INK 1: *BOX`, `INK 6: *BOX w+3,151,s*5+1,8`, `INK 5: PLOT`, `DRAW 20-s*3,18` | 75.7 | 37.3 | 38.4 |
| 210 | `LET b(n)=b(n)+f(n): IF b(n)<24 OR b(n)>130 ...` (arrays) | 26.2 | 26.2 | 0 |
| 200 | `LET a(n)=a(n)+e(n): IF a(n)<0 OR a(n)>240 ...` (arrays) | 25.9 | 25.9 | 0 |
| 220 | `*SPRITE n,a(n),b(n): LET n=n+1: IF n>3 ...` | 23.5 | 21.4 | 2.1 |
| 250 | `*CAMERA w,0: *FLIP` (the wait for the flip is most of it) | 16.5 | 2.5 | 14.0 |
| 230 | `LET w=w+v: IF w>47 OR w<1 THEN LET v=-v` | 13.4 | 13.4 | 0 |
| 110 | `LET k$=INKEY$: IF k$="q" ...` | 10.5 | 10.5 | 0 |
| 260 | `*TOUCH 60000: LET t=PEEK 60000` | 7.6 | 5.2 | 2.4 |
| 190 | `*SPRITE 0,x,y` | 5.7 | 3.6 | 2.1 |
| 120-180, 270-290 | the four key `IF`s, the limits, `IF t>1`, `IF t=1`, `GO TO 110` | 4-5 each, 41.7 in all | all | 0 |
Reading: time spent in the banks (gate, words, chip waits) is 59 ms of the 250, 14 of it the wait for the flip; the rest, about 190 ms, is stock BASIC, including the stock half of each `*` statement (its expression reading): `PLOT` and `DRAW` and the
`IF`s/`LET`s on arrays and expressions (2-4 ms each, as the profile showed for `LET a=i+50+0+1`). The gauge (line 240) is the largest single block; the arrays in
200-220 come next; `*FLIP` waits for the frame (a wait, not work). For about 12 passes a second (about 83 ms) the remake must cut the stock BASIC to a third:
fewer `LET`/`IF` per pass (several mines per pass instead of one with arrays), a gauge that is not redrawn from `*BOX` + `PLOT` + `DRAW` each pass, and a `*FLIP`
that follows work that fills the frame wait. **Found while measuring:** `*CAMERA w,0: *FLIP` are two writes, and when line 39 falls between them one frame shows the new
camera over the old picture (the gauge two columns off, about 1 frame in 100); the remake should write the camera and the flip within one latch.
