# Step J plan: function words, `@name`

Written by the main session, 2026-12-06, from `RUNBOOK_AY_FN_DEMOS.md`, `STAR_OPTIONS.md`, the HOME listing and the
command bank sources. Nothing built. Marks: **V** = read in a file, **I** = inferred or invented, **P** = shown in the
review's throwaway proof (section 8). Not tried on a Pi 400.
Opus reviewed this before building (section 8); the changes are listed there with their reasons.

## 0. Owner's decisions (2026-12-06)
Named functions with `@`; all of touch, hit, speed, highest speed, added banks, frame timer; asking about one sprite
keeps the others' touch results. (Kept by the review. The runbook's "`@name()`" spelling is kept too, as an accepted
spelling: section 1.)

## 1. The functions (names and forms are recommendations)
| Written | Gives | From |
|---|---|---|
| `@speed` | the CPU speed in use: 1, 2, 4 or 8 | register `$08` (code 0-3; reads 0 while a tape plays) (V `hwregs.js`) |
| `@max` | the highest speed (the app's): 1, 2, 4 or 8 | register `$09` (V) |
| `@banks` | added 8K memory banks fitted (0 with none; 16 with 128K, 224 with 1,792K) | registers `$1D` low, `$1E` high (V `mapper.js`, `config.js`) |
| `@frames` | stock's frame counter, all 24 bits (`FRAMES` 23672-23674): 60 a second, wraps after about 77 hours | read without tearing: high byte, low two, high again; repeat if the high byte changed. Never `DI`/`EI` |
| `@touch(n)` | sprite n (0-63): 0 none, 1 a sprite, 2 the picture, 3 both, since last asked | chip question `$83` and the held copy (section 3) |
| `@hit(n,m)` | 1 if sprites n and m, both shown, overlap now, else 0 | chip question `$84`, as `*hit` |

- **No brackets without an argument**, as stock's `PI`, `RND`, `INKEY$`: `@speed`. The runbook's `@speed()` is also
  accepted (empty brackets are stepped over) and lists as typed. `@speed(1)` is "C Nonsense" (P).
- **Brackets are required with arguments**: `@touch(n)`, never `@touch n`. Stock's `PEEK n+1` means `(PEEK n)+1`; a
  bank reading `n+1` with stock's reader would take the whole sum, so without brackets the two would disagree.
- Numbers only; no string functions. Names are letters only, in either case, written straight after `@` (no space).
  The line being checked gets the name in capitals, as `*` words do (P: `LIST` shows `@ADD(x,1)`).
- **Their own name table** in bank F0, not the `*` tables: `@speed` and `*speed` are different things, and `@put` must
  never run `*put`. Hot names first (`touch`, `hit`, `frames`).
- Wrong argument: B Integer out of range. Unknown name or bare `@`: C Nonsense in BASIC, `?` before the `@`, as stock (P).
- Without SCLD 2, or in mode 0, `@touch` and `@hit` report what `*touch` and `*hit` report today (J, via `motionmode`).

## 2. The way in (V for the stock bytes; I for the door)
- Stock's evaluator reaches `SUB $AF` at `$2AAB` with any character it does not know, and `JP C,$1BED` at `$2AAD`
  (bytes `D6 AF DA ED 1B`, one place in the ROM; the video ROM has the same bytes at the same place, V compared). The
  only way to `$2AAD` is EXPRN's term dispatch (`$2858` → `$2A42` → `$2A9D`), V. `@` (`$40`) goes this way, and so do
  many plain syntax errors (`PRINT 1+` then ENTER): the bank must tell them apart by the character, below.
- **Function door:** note the fetch at `$2AAD` (only with HOME in the first 16K, as door 1, **and only when the
  character is `@`**: section 9); forget it at `$2AB0` (not taken), when it acts, at reset and NEW. At the next `$0008` with the note, show `JP FNENTRY` there, as door 1 does,
  and bring in bank F0 through `enter()`. The door register reads 8 (`DOOR.function`; `seen.entries` gets a ninth place).
  `FNENTRY` is a fixed address in F0 (recommended `$2018`, after `COPY16`, the name table moving down; an `ASSERT` and a
  `lib.inc` name, as the others), and it goes in the door part's watched list so the fetch there takes the patch away.
- **Order at `$0008`:** door 1's note, then the function note, then the `CAT`/`ERASE` word note. The function door
  **keeps** the word note (today `enter()` clears it): a function is only part of a statement, and the statement's
  own error must still reach the words door afterwards (`ERASE "c:t"+STR$ @speed`).
- What is on the stack at `$0008` (V, P): `$1BEE` (RST 8's return), then EXPRN's priority word, then the rest as stock
  had it at `$2AAD`. `CH_ADD` points at the character (P). Registers: nothing the bank needs.
- The entry pushes AF, BC, DE, HL as the gate's `enter` does, checks that the character at `CH_ADD` is `@` and that a
  name in the function table follows (the name must end there: no further letter). If not: **pop the four registers
  and leave for stock's `$0008` again** (`GOSTOCK ERRENTRY`), not the gate's `pass`, so the hardware can still act on
  a `CAT`/`ERASE` note there (section 9).
- If ours: drop the four registers and `$1BEE` (SP up 10), so the priority word is on top again; `CH_ADD` past the name;
  read the arguments; then **in the running pass** put the result on the calculator's stack. **In both passes**: set
  `FLAGS` bit 6 (number), **B = 0**, and go on at stock's `$2AD0` (the operator test). So `@speed*2`, `-@max`,
  `SIN @speed` and `INT @frames` work by stock's own rules (P). ROM bytes unchanged.
  - **B = 0 is required** (V, P): when `(` follows a number, `$2AD1` jumps to `$2AF2`, which compares B with the
    waiting operator's priority. A stray B takes the `(` as an operator (P: the error lands in the wrong place; in the
    running pass it would feed `$28` to the calculator). With B = 0, `@speed(1)` is refused cleanly at the `(`.
- **Arguments:** `(`, stock's `TEM6` for each number, `,` between, `)`; each through `CALLSTOCK`. When checking, `TEM6`
  stores the hidden number copies (P: the stored line holds `$0E` and five bytes after each typed number). `TEM6` can
  move the line (`INSERT`): keep no pointer into the line across it; read `CH_ADD` again after each. **Read every
  argument before asking any hardware or touching any state** (an argument may itself be a function).
- **Checking pass** (a line being typed, a `VAL` string, an `INPUT` answer, a `DEF FN` or `DATA` line): same path,
  arguments checked, **nothing put on the calculator's stack** and nothing asked of any hardware (asking about touch
  clears it). Stock's own `PI` and `RND` stack nothing when checking (V `$29E5`, `$29B6`). A value stacked here stays
  under the real one: `VAL` checks then runs its string inside one sum, so `PRINT 1+VAL "@speed"` would print the
  speed alone and `10-VAL "@speed"` its negative (P, with the first draft's "dummy 0").
- **Capitals:** only while checking (`FLAGS` bit 7 clear). Checking never happens on program text while running; a
  `VAL` string and an `INPUT` answer are checked in a copy in the workspace (P: `LET a$="@speed": PRINT VAL a$;a$` leaves
  `a$` as typed).
- **Nesting** (`@hit(@touch(1),2)`, `*sound 2,8,@speed`, `*speed @max`): `CALLSTOCK` leaves the bank, which puts the
  program's `$27` back (V, `command-hw.js` write of `$31`), so a second entry is like a first; the outer one waits on
  the stack and comes back through door 2 and `tobank`. No `*` command keeps chip or command-hardware state across a
  `NUMBER` (V for `*touch`, `*hit`, `*fill`, `*sound`; J1 checks every `NUMBER`/`EXPRN` call in the four banks). A
  function changes no chip setting the program sees: `SELECTCHIP`/`CHIPDONE` put the register set back. P with a
  `*` command around the function (`*fill @add(1,2)`), not yet with a function inside a function's bank call.
- **Inside `CAT`/`ERASE`/`FORMAT`/`MOVE`** (the words door): stock walks the statement first and bank 3 then reads it
  again, so a function there runs twice when the statement runs. Harmless for all but `@touch`, whose second answer
  is 0. Written in the docs as a limit.
- `COMMAND_VERSION` goes to 3.

## 3. Touch results kept
- The chip forgets all touches when asked (V `scld2.js:915`). The bank keeps 16 bytes in the command hardware's 256:
  **bytes 32-47** (bytes 0-22 are in use by banks F1 and F3, V; byte 0 non-zero arms the tape door, so never there),
  and byte 48 the video mode seen at the last ask. Each ask ORs the chip's answer in, returns sprite n's two bits and
  clears only those.
- `*touch a` uses the same copy (gives held OR new, then clears all), so mixing the two loses nothing.
- The chip also clears its touches when the video mode is written (V `scld2.js` `setMode` → `clearSprites`). The bank
  cannot see that write, so: the hardware's reset clears all 256 bytes (reset and NEW, V); `*mode` clears the copy;
  and each ask compares the mode with byte 48 and clears the copy first if it changed. Limit, stated: a program's own
  write of the SAME mode by `OUT` leaves old touches in the copy.
- `*touch a,b` still sets the background colour; `@touch` has no such argument.

## 4. Parts
| Part | What | Tests (`tests/functions.mjs`, real keys) |
|---|---|---|
| J1 | **Proof:** the door, `@speed`, `@hit(n,m)` | typed, stored, listed, run; in `PRINT`, `LET`, `IF`, `FOR`, `DEF FN` body, `DATA`/`READ`, `VAL "@speed"`, **`1+VAL "@speed"` and `10-VAL "@speed"`**, `INPUT` (answer typed as `@speed`); `@speed()` accepted, `@speed(1)` refused; nested, including a function in a function's argument; inside a `*` command (`*speed @max`); unknown name, bare `@`, `PRINT 1+` as stock; `"a"+@speed` refused; `BREAK`, `ON ERR`, interrupts on; stack depth after 1,000 calls; `$27` unchanged; `ERASE "c:t"+STR$ @speed` does what `ERASE "c:t8"` does |
| J2 | `@max`, `@banks`, `@frames`, `@touch` and the held copy | each value against its register; `@frames` across a high-byte carry (set `FRAMES` to $00FFF0 and wait); touch of two sprites asked one at a time; `*touch` and `@touch` mixed; copy cleared by a mode change |
| J3 | Speed test, docs, FPGA and Pi notes | cost of a call against `PEEK` and against `*touch`+`PEEK` |

**Stop and ask** if the ROM bytes would have to change, if another error reaches the door and cannot be told apart, or
if `VAL` cannot be made right. Every part: `programs` 26 SAME, `rom-compare`, `rom-compare-video`; without the command
hardware `@` is refused exactly as stock does (P).

Settled by the review (were "look out for"): capitals (section 2, "Capitals"); the `CAT`/`ERASE` note (section 2,
"Order at `$0008`").

Space (V, after step I): bank F0 has 1329 bytes before the gate and 1895 above it.

## 5. The owner's typed test ("Classic + * commands", panel at 8x, 48K + 128K)
1. `PRINT @speed;" ";@max;" ";@banks` shows `8 8 16`.
2. `*speed 2: PRINT @speed;" ";@max` shows `2 8`.
3. `LET a=@frames: PAUSE 60: PRINT @frames-a` shows about 60.
4. `PRINT 1+VAL "@max"` shows `9`.

Keys: `@` is SYMBOL SHIFT with 2 (V: `keymap.mjs`, judged by the ROM's own decoder; P typed this way); on a PC, the
`@` character, whatever the layout (V `app/pc-keyboard.js`).

## 6. How it could be built in an FPGA (not designed or measured)
Two more address comparisons on instruction fetches (`$2AAD`, `$2AB0`), one note bit, and one more target for the
three-byte patch door 1 already has at `$0008` (it has two today: door 1's and the words door's). For the `@` bit
(section 9): two more fetch comparisons (`$001B`, `$007B`), the data of the memory read that follows such a fetch
(the tape door already takes the data of the read after a fetch, at `$0236`), an 8-bit compare with `$40`, one bit. No new memory, no
outside parts: the touch copy is in the command hardware's 256 bytes. The functions are Z80 code in the command ROM.
Pi 400: nothing new; not tried.

## 7. What the review could not prove
The stand-in (section 8) put the bank's code in RAM, so these are still unproven: the real patch and bank switch with
`enter()`, `leave` and door 2 around a function; a function inside a function's own `CALLSTOCK`; `$27` after each;
`BREAK` during a long argument; the touch copy; `@frames` at a carry; the speed of a call; anything on a Pi 400.

## 8. Review (Opus), 2026-12-06

**No decision in section 0 was changed.** One owner preference outside it changed in form: the runbook's `@name()`
stays accepted, but the documented spelling is `@name` (stock's `PI` way). The owner should see this.

### The proof
Throwaway, not kept in the project: `/tmp/claude-1000/s/882323308445/scratchpad/` (`fn.asm`, `proof.mjs`,
`proof2.mjs`, `proof3.mjs`). A JavaScript door watched `$2AAD`, `$2AB0` and `$0008` and showed `JP $F800` at `$0008`
as door 1 does; at `$F800` in RAM, Z80 code played the bank (`@speed` = 7, `@add(a,b)`, `@boom` = report B). Stock ROM
unchanged, lines typed with real keys. Results:
- `PRINT @speed` 7; `@speed()` 7; `@add(2,3)*2` 10; `@add(@add(1,2),@speed)` 10; `-@speed*2;SIN @speed` -14 0.6569866.
- `DEF FN f(x)=@add(x,1)*2` stored, run: `FN f(3)` 8; the stored lines hold the hidden copies; `LIST` shows capitals.
- `INPUT a` answered `@speed`: 14 for `a*2`. `ON ERR GO TO 100` catches B from `@boom`.
- `PRINT @nope`, `@speed` as a statement, `*nope @speed`, `PRINT 1+`: refused with the `?` where stock puts it.
- 1,000 calls in a `FOR` loop: SP at `$0008` the same every time (two values: outer and nested).
- With the real command banks fitted: `*fill @add(1,2)` and a stored `*fill @add(@speed,50)` set the colours to 3 and
  57 (a function inside a `*` command's `NUMBER`, through door 2).
- The first draft's "dummy 0" when checking: `1+VAL "@speed"` printed 7 and `10-VAL "@speed"` -7. Stacking nothing: 8, 3.
- B left non-zero at `$2AD0`: `@speed(1)` was refused at the wrong place. B = 0: at the `(`.

### Changes, with reasons
1. **Checking pass stacks nothing** (was "a dummy 0"). Stock stacks nothing when checking; a stacked value stays under
   the real one inside `VAL` and gives wrong sums (P).
2. **B = 0 at `$2AD0`**, and the exact stack and registers written down (V listing, P).
3. **The function door keeps the `CAT`/`ERASE` word note**, and the order at `$0008` is written down. `enter()` clears
   that note today; a function inside such a statement would have made the statement's own error go to stock (V
   `command-hw.js`). Settles one "look out for".
4. **Capitals settled**: only while checking; `VAL` and `INPUT` check a workspace copy (V, P). Settles the other.
5. **`@frames` is the full 24-bit counter** (was 16 bits, 18 minutes). A Pi kiosk runs for hours; `@frames-a` across
   a 16-bit wrap goes negative. 24 bits wrap after 77 hours and match the manual's own formula. Read without
   `DI` (a function must not turn interrupts on). The "cannot tear" note was about one `LD HL,(nn)`, which cannot tear.
6. **Brackets**: none needed without an argument, `@name()` accepted; brackets required with arguments, with the
   reason (`PEEK n+1`).
7. **Own name table for functions**, hot names first. The draft did not say; sharing the `*` tables would make `@put`
   run `*put`.
8. **`FNENTRY` placement, door register value, watched address**: written down (the draft said "a new entry").
9. **Arguments**: read with `TEM6`, no pointers kept across it (`INSERT` moves the line), all read before any
   hardware is asked; a rule for `*` commands too, with J1 checking every call site.
10. **Touch copy**: bytes 32-48 named (0-22 in use, V; byte 0 arms the tape door). The chip also clears its touches
    on a mode write, which the draft's "J2 finds" left open: `*mode` clears the copy and each ask compares the mode;
    the one gap (the same mode rewritten by `OUT`) is stated.
11. **Run twice inside `CAT`/`ERASE`/`FORMAT`/`MOVE`** (words door): new limit, written down.
12. **`@banks`** marked V (was "I: check the count"); 224 with 1,792K added.
13. **Tests added**: `1+VAL`, `10-VAL`, `DATA`/`READ`, `@speed()`/`@speed(1)`, `"a"+@speed`, `PRINT 1+`, a function in
    a function's argument, `*speed @max`, the `ERASE` line, `@frames` at a carry, mode change and the copy.
    Owner's test 4 added (`1+VAL "@max"`), so the checking-pass rule is seen on screen.
14. **The video ROM** has the same bytes at `$2AAD`, `$2AB0`, `$1BED`, `$0008`, `$2AD0` (V, compared byte by byte):
    the door works in every video mode. The build should check these bytes, as it checks the other stock names.

### Checked and left as it was
- The door at `$2AAD`/`$2AB0`: one place in each ROM; only EXPRN's term dispatch reaches it (V); nothing between
  `$2AAD` taken and `$0008` but `$1BED` (an interrupt between does not reach `$2AB0` or `$0008`). FPGA cost as written.
- Using the gate's `pass` for "not ours": its stack and registers match stock's `$0008` (V, P).
- Nesting through `CALLSTOCK` and door 2: `leave` puts `$27` back and `enter()` remembers the program's (V).
- `*sound` writes the AY between `NUMBER`s; a function does not touch the AY, so this is safe (V).
- `@speed` from `$08`, `@max` from `$09`: values and the 0-while-tape case (V).
- `@hit` as `*hit` (both shown, overlap now); `@touch` 0-3 as `*touch`'s bytes (V).
- Typing: `@` is SYMBOL SHIFT 2 at the L cursor (inside a sum it always is); letters after it are letters (V, P).
- The names (`@max` is short and clear beside `@speed`; it does block a later maths `@max(a,b)`, noted only).
- FPGA feasibility: comparators, one bit, one more patch target, existing RAM. Feasible (I, not designed).

## 9. J1 stop: the two problems (Opus review, 2026-12-06)
The builder stopped J1 (built, not committed) on two problems. Both diagnoses are right (V listing, P: J1 as built
fails `functions.mjs` twice with `CAT ?`; `plain-words`, `tape-door`, `open-files` fail on plain `CAT`).
1. Plain `CAT`: CAT wants an expression and meets ENTER; EXPRN sends ENTER to `$2A9D` and on through `$2AAD`, so the
   function door takes the error first, and the gate's `pass` goes straight to `$0053`: the words door, which acts at
   `$0008`, never sees it. Same for `ERASE`, `FORMAT`, `MOVE` with nothing after them.
2. Every expression syntax error (`PRINT 1+`, `LET a=*5`, `INK *5`, `OPEN #*`, ...) went through bank 0: same state at
   stock's handler, 292-888 T later.

### Decision: the hardware notes `$2AAD` only for `@`; bank 0 goes back to `$0008` when it is not ours
**a. The `@` bit (hardware).** The character EXPRN tests at `$2AAD` is visible on the data bus: every way into the
term dispatch `$2858` reads it with RST `$18` or RST `$20` (EXPRN `$2854`, `$296D`, `$2ACC`, `$2B4E`; V), whose last
read is the `LD A,(HL)` at `$001B` (GET_CHAR) or `$007B` (TC_HL, under NEXTCH), and nothing between that read and
`$2AAD` (SEARCH, ALNUM?, `$2A9D`) reads a character (V). So: on a fetch at `$001B` or `$007B` with HOME in chunk 0,
the hardware takes the data of the read that follows and keeps one bit, "it was `$40`". At `$2AAD` the note becomes
(HOME in the first 16K) **and** that bit (an assignment, not only a set). Reset and NEW clear the bit.
P (throwaway copy, below): at all 6,395 fetches of `$2AAD` in `commands`, `functions` and `plain-words`, the bit agreed
with the character in A (A + `$AF`); 0 disagreements.
- Every syntax error whose character is not `@` never brings the hardware in: stock's state at stock's time, no stack
  writes, as before J (the project's rule since the tape door's arming, step E3). Plain `CAT` is never noted and works
  as before, with no change to the order at `$0008`.
- The bank still checks `@` and the name (a known name is not implied by the bit).
- Limit, stated: an interrupt routine of a program's own (IM 2) that calls RST `$18`/`$20` between the read and
  `$2AAD` could change the bit. Stock's own interrupt does not. The bank's check makes a wrong bit harmless (later
  error, same state) except that a real `@name` could then be refused. **Since shown** (end review, `STEP_J_END_REVIEW.md` 2): it happens, and
  soon, when the routine reads BASIC text at ANOTHER place (moving CH_ADD); a routine that reads at CH_ADD, or reads no text, is safe. Such routines
  are rare (not surveyed).

**b. Not ours: back to `$0008` (bank 0).** The builder's proposal, kept: `fnnot: pop hl / pop de / pop bc / pop af /
GOSTOCK ERRENTRY` (new name `ERRENTRY equ $0008` in `names-stock.inc`; `RELIED_ON` already checks `$0008`). `enter()`
has spent the function note and kept the word note, so at the second `$0008` the words door acts if a `CAT`/`ERASE`/
`FORMAT`/`MOVE` note is pending, else stock runs `$0008` with every register and the stack as at the first. Still
needed with (a): `ERASE "c:t"+@nope`, `CAT @nope`, `ERASE @` go function door, then words door, then (word note now
spent) stock: the screen is stock's (P). It cannot loop: the second `$0008` has no function note.
Checked: ERASE/CAT/FORMAT/MOVE (only these four set the word note; V); `ON ERR` (the error still reaches `$0053`
unchanged); nested errors (`PRINT @hit(1+,2)`, `@hit(@,2)`, `ERASE "c:t"+STR$ @hit(@nope,1)`: the `?` at the inner
fault, P); no other way to `$2AAD` than `$2A9D` (V: no label or jump into `$2A9E`-`$2AAD`); the `$2AAD` `JP NC` twin at
`$2AB5` and `$2B1F` reach `$1BED` without the door (V).

**c. Rejected: relaxing the test for every expression error** (the builder's second proposal). It works, but every
typing mistake in a sum would run bank code, and the project has paid for exactness elsewhere (door arming). With (a)
the only errors that now pass through the bank are lines with an `@` that is not a function (`PRINT @`, `PRINT @nope`):
`@` becomes the machine's mark, as `*` is (`*zzq` and `@fill 1` at a statement's start already go through bank 0, "same
state, later"). **What the owner gives up:** on a machine with the new hardware, a line with a stray `@` reaches its
"Nonsense" report a fraction of a millisecond later than on a stock 2068; what the machine shows and holds is the same.

### What the builder changes (all proven in the throwaway copy: `commands`, `functions`, `plain-words`, `tape-door`, `open-files`, `commands-bin` pass)
- `core/command-hw.js`: `export const CHAR_READS = [0x001B, 0x007B], AT_SIGN = 0x40`; state `atSign` (cleared in
  `forget`); a **separate** `doors.add({ at: CHAR_READS, home: 0b01, fn })` (not in the long list, so the hottest fetches
  in BASIC do not walk `fetched`'s chain), `fn` sets `atSign = bus.peek((h << 8) | l) === AT_SIGN` from `bus.cpu.state`:
  the instruction there is `LD A,(HL)`, so the byte at HL is the data its read carries (say so in the comment; the FPGA
  takes it off the data bus). `FN_NOTE`: `fnNote = stockInFirst16K() && atSign`. Header comment and FPGA note: the `@`
  bit, and that the bank never sees other errors.
- Remove `FN_ENTRY` from the `doors.add` address list: `$2018` is already there as `WORDS_CAT`, and listing it twice
  registers `fetched` twice at `$2018` (harmless, wasted). Keep the constant, with a comment that `WORDS_CAT` watches it.
- `rom-ext/commands-build.mjs` `RELIED_ON`: `0x0018: [0x2A, 0x5D, 0x5C, 0x7E]` and a new `0x0078: [0x22, 0x5D, 0x5C, 0x7E]`
  (the video ROM has the same bytes, V; `rom-video/build.mjs` runs `checkHome` on it).
- `rom-ext/names-stock.inc`: `ERRENTRY equ $0008`. `functions.inc`: `fnnot` as above for both "not ours" exits; header
  comment no longer says "the gate's pass".
- `tests/commands.mjs`: `m.hook.fired` also counts `seen.entries[DOOR.function]` (it counts doors 1 and 2 only, so it
  was blind to the function door); `{PRINT} @` moves from the "stock's time" list to the "not ours, passed on" list, and
  `{PRINT} @nope` joins it; in `atHandler` set `entered` only when it is null (with the re-entry, a second `$0008` would
  restart the clock and hide the bank's time). The other lines stay "at stock's time" and pass unchanged.
- `tests/functions.mjs`: lines without `@` in the stock list (`PRINT 1+`, `PRINT #`, and add `LET a=*5`, `CAT` typed
  after a function line) also check `entries(m) === 0`; add `ERASE "c:t"+@nope`, `CAT @nope`, `ERASE @` as stock, with
  `seen.entries[DOOR.words] > 0`; add `PRINT @hit(1+,2)` with the `?` after `1+`.
- Speed: run the step's speed test before and after the `@` bit. A rough loop here (1,500 frames at 8x) showed no
  difference above its ±20 % noise; not a real measurement.

### Other findings in the uncommitted J1 code
1. `enter()` now keeps the word note through door 2 too (needed: a function's `CALLSTOCK` returns through door 2).
   Side effect, harmless: a `*` command whose argument reads `PEEK 6470`-`6473` and then fails goes to stock through
   bank 3's "not CAT or ERASE" path instead of directly: same report. Say so in the comment.
2. `fnhit` gives the chip m then n; `*hit` gives n then m. Both answers are symmetric (overlap, "both shown"), so no
   bug; swap to match `*hit` or note it.
3. The rest read correctly: the stack drop of 10, B = 0 and FLAGS bit 6 at `OPTEST`, nothing stacked when checking,
   capitals only when checking, `fnnothing` restoring `CH_ADD`, `@speed` from register `$08`, the error exits, `$27`
   kept (tested), `RELIED_ON` for `$2AAB` and `$2AD0` (bytes V).

Throwaway copy (not in the project): `/tmp/claude-1000/s/321698088272/scratchpad/proj` (`core/command-hw.js` with a
`PROOF` counter, `rom-ext/commands/functions.inc`, `tests/commands.mjs`, `tests/scratch-reentry.mjs`).

## 10. As built (builder, 2026-12-06)
J1-J3 built. Differences from the sections above:
- Section 3: `*mode` (and `*touch`) forget the kept touches by writing 0 to byte 48, so the next ask starts from none; the 16 bytes are not cleared one
  by one. The stated limit is a little wider than written: any `OUT` writes of the mode that END at the mode of the last ask keep the old touches.
- J1's `*speed @max` was tried as `*speed @speed` and `*fill @speed*7`, `@max` coming in J2.
- Demo "Ask the machine" (`demos/ask.bas`), as CLAUDE.md asks of new hardware. With it the Demos panel scrolled at 600 lines, so the one-line
  descriptions of "Added memory", "Speed" and "Two chips" were shortened.
- The tape builder (`demos/basic-tape.mjs`) stores `@NAME` as written.
- End review fixes (2026-12-07): the demo prints each answer; `@touch` puts register `$33` back; the IM 2 limit worded as shown.
Not shown: anything on a Pi 400.

