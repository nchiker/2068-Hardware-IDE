# Extension ROM: design and build (2026-11-29; no ROM file is changed)

**HISTORY (2026-11-30):** this changed-ROM design was replaced by the `*` commands, which leave the ROM stock
(`COMMANDS.md`). Its code and tests were removed; they are in git history (last present in commit `55ac2a7`). What
was learned here about slot 1, interrupts and stock calls still stands.

**Aim:** new BASIC commands with no setup lines, `ON ERR` left to the program, `STOP` normal, no BASIC memory used.
Lab bank design first, Timex's later (`ROM_EXPANSION.md`).

## What was checked
Scratch experiments in the simulator, on a copy of the HOME ROM changed **in memory only**.

| Fact | How it is known |
|---|---|
| At run time `CAT`, `FORMAT`, `MOVE`, `ERASE` all reach the jump at `$25E1` (to the "invalid I/O device" error) | listing; each tested with `"x",2` |
| With that jump redirected to a routine that moves `CH_ADD` (`$5C5D`) to the end of the statement and returns, BASIC carries on. No `ON ERR` | tested: 105 commands, mid-line, in a loop, after `THEN`; return address on entry `$1AB9`, the ROM's end-of-statement routine |
| The forms `CMD "x"` and `CMD "x";2` fail earlier with "Nonsense in BASIC" and never get there | tested, all four. So the form is `CMD "string",...` |
| Interrupts run no code in `$2000-$3FFF` (slot 1) | 1,042 interrupts followed, with keys going up and down; highest address `$03A7`. **Only code run was followed, not data read.** Not covered: tape, printer, second display file |
| 29 bytes after the jump, `$25E4-$2600`, are code the jump skips | listing and bytes. One HOME ROM value pointing into them is parts of three instructions. A search for direct addresses **cannot rule out computed ones** |
| The rest of the HOME ROM has little room | no run of `$00`/`$FF` longer than 36 bytes |

## Design (on paper, untested)
**Place.** The new code lives in a read-only **ROM bank** in the lab's bank numbers (suggest `$F0`), shown in
**slot 1** (`$2000-$3FFF`) only while a command runs. BASIC's program, variables and stack are never there.
Slots 4-6 can hold BASIC's data, so they are not safe for this.

**Way in.** Replace the 32 bytes from `$25E1` (the jump and the skipped code) with a stub that:
1. checks the registers answer (`$00` reads `$4C`) and an extension ROM is there (a new version register); if
   not, jumps to `$2567`, the stock error. About 21 bytes.
2. puts bank `$F0` in slot 1. 8 bytes. The next instruction then comes **from the new bank**, which holds the same
   bytes up to there and carries on with its own.

That is about 29 of 32 bytes. It leaves `B` alone, which by the listing holds the command's token.

**Way out.** No HOME ROM bytes: the bank's leaving code is placed so that, right after the switch back to stock,
the HOME ROM has a `RET` of its own at the next address.

**Calling ROM routines** (`TEM6`, `FP2BC` and what they use, partly in slot 1): push where to continue and the
routine's address, then leave as above; the `RET` enters the routine with the stock ROM in place. It returns to a
way back that switches the bank in again. The stub's switch may serve. `LD` and `OUT` keep the flags and `BC`;
`A` is lost. **This is the least proven part**, and must fit what the stub leaves.

**Safety.**
- The ROM raises its errors while the stock ROM is in place. The bank must leave before raising one of its own.
- A command it does not know ends at the stock "invalid I/O device".
- The stub changes the chosen register (`$27`). The stock interrupt is not known to touch it; a program's own
  handler must follow the rule in `HARDWARE_CONTROL.md`.
- With nothing fitted, the changed ROM must behave exactly as stock. The check writes to `$27`, still a
  **provisional** port.

**Commands.** `MOVE "PUT",n` and `MOVE "GET",n` first. The text after the comma is not checked when a line is
entered, so mistakes there show up only when it runs. Storage and network later: the 2060 used channels and
streams (`OPEN #`), which come in by another path, **not studied**.

**Timex later.** Keep the part that reads commands apart from a small part that shows and hides a bank. Timex's
design needs its own version of the second, and of how the extension itself is reached.

**Shipping.** Keep our own source and the 32 changed bytes, applied to the ROM when it is loaded; leave
`roms/ts2068-*.rom` as they are. Rights still need settling before publishing. Leap needs its own study.

## Build steps
1. In tests only: a ROM bank in the mapper, the stub applied in memory, a bank that does nothing but return. Prove
   way in and way out; stock behaviour with nothing fitted; boot and interrupts unchanged.
2. Calls to ROM routines. If the 32 bytes cannot do it: a stub in RAM, or find more skipped code. The 1986-87
   articles name other blocked-off places, **not checked**.
3. `MOVE`, with the cases in `tests/basic.mjs` and no `ON ERR`.
4. A **ROM** menu choice, "Classic + extension", and its demo.

## Step 1: built, in tests only (2026-11-29)
**BASIC goes into the ROM bank and comes back.** The bank only steps over the statement. Source: `rom-ext/`
(`stub.asm`, `extension.asm`, `build.mjs`); test `node tests/extension.mjs` (25 checks, needs sjasmplus). The
stub is applied to a copy of the HOME ROM in memory; a ROM whose 32 bytes differ from stock is refused. Not in the
app yet.

| Claim | Result |
|---|---|
| Size of the stub | **29 of 32 bytes**; nothing else in the ROM changes |
| Way in and way out | 107 commands each way, at 1x, and at 8x with added memory; `B` held the token (`$CF-$D2`); slot 1 given back. Way out uses the stock ROM's `RET` at `$3045` |
| No setup in BASIC | no `ON ERR`; a program's own `ON ERR` caught only its own error; `STOP` normal |
| Nothing fitted, or memory without the bank | all four commands report what the stock ROM reports |
| Start-up | RAM and processor state after 300 frames equal the stock ROM's, in four set-ups |
| Entering lines | one good and one bad `MOVE` line: accepted and refused as on the stock ROM |
| Interrupts | forced at every instruction reached in the stub, the bank, the way out and the final `RET` (88, at 44 places): the program still finished |
| Does the interrupt READ `$2000-$3FFF`? | 40 keys, alone and with each shift, held 60 frames with slot 1 full of other bytes: RAM the same as with the stock ROM there (control: 116 of the 120 cases differ from no key). This answers the earlier gap for **key reading** |

**Side effect:** after a command, the chosen register (`$27`) is left at `$11`. A program must choose its register
again. With no registers fitted the stub still writes 0 to `$27` before the stock error.

**Not covered:** tape, printer and the second display file; `BREAK` inside the bank; a cartridge or `$F4` paging
while a command runs; Leap; real hardware. Calling ROM routines from the bank is **step 2, still unproven**; the
stub leaves 3 bytes.

## Step 2: the bank calls stock ROM routines (2026-11-29; in tests only)
**It works, and needs no more HOME ROM bytes:** the change is still the same 29. The bank now reads the expression
in `CMD "text",expression` as a whole number 0-32767 and does nothing else with it yet. `node tests/extension.mjs`
(40 checks).

**How a ROM routine is called.** The bank pushes, last first: where to carry on; the **way back** (`$25F6`, the
stub's last 8 bytes, which put the bank in slot 1); the routine. Then it leaves by the stock ROM's own `RET`. Each
`RET` takes the next address, so the routine runs with the stock ROM in place and returns through the way back.
- The first byte after the way back is shared by both ways in. They are told apart by the stack: on arrival from
  BASIC its top is `$1AB9` (end of statement); coming back from a routine it is an address in the bank.
- Kept across a call: the routine's flags and `BC`, `DE`, `HL`. **Lost:** `A`. A routine that needs `A` gets it
  from another ROM routine chained first: `$0018` (current character) before `TEM6` (`$1BE5`).
- The command's token (`B`) is kept on the stack across calls.
- The build checks the first bytes at `$0018`, `$1AB9`, `$1BE5`, `$2567` and `$3160`.

| Tested | Result |
|---|---|
| Constants, variables, sums, brackets, `VAL`, `PEEK`, loops, nearest-whole rounding | the right number in `BC`, up to 32767 |
| Refused by the bank (negative, 32768 and up, something after the number) | "J Invalid I/O device" at the command's line and statement |
| Refused by the ROM (unknown variable, string, divide by zero) | the ROM's own report at the right line and statement; **no `ON ERR` and no line fix-up needed**; stock ROM back in slot 1 |
| A program's own `ON ERR` | gets the right line; a command works afterwards |
| Number stack | unmoved after 150 more readings |
| Interrupts | forced at every instruction of the stub, way back, bank (not the refusal path), way out and final `RET`: 156 at 78 places |

**Bugs the tests caught.** 32768-65535 were first accepted: the ROM keeps such whole numbers in a short form that
the early size check lets through, so the result is now checked too. Separately, the test-tape builder silently cut
down numbers above 65535; it now refuses them.

**Not covered:** forced interrupts on the refusal path; `BREAK` during a command; calls to any routine other than
these three; a routine that needs `HL` or `A` as given by the bank; typing a command and running it directly;
tape, printer, second display file, other paging, Leap, real hardware. The chosen register is still left at `$11`.

## Steps 3 and 4: `MOVE` in the ROM, and in the lab (2026-11-29)
**Typing it** (classic keys; no setup, plain `RUN` is enough):
| Wanted | Real 2068 keys | In the lab on a PC |
|---|---|---|
| `MOVE` (one keyword, not four letters) | Extended Mode, then SYMBOL SHIFT + 6 | **Alt**, then **Ctrl+6** |
Then type `"put",0` as written. A space after `MOVE` or the comma does no harm. The key legend follows TSRun and has
not been checked on a real 2068.

**In the lab:** **ROM → Classic + extension**, or Demos tab → **Flip book**. No setup lines in BASIC:
```
10 PRINT "HELLO": MOVE "PUT",0
20 CLS: PAUSE 60: MOVE "GET",0
```
- `MOVE "PUT",n` copies the stock screen (6,912 bytes at `$4000`) to added-memory bank n; `"GET"` brings it back.
  Word and number are any BASIC expressions (either case); n must be a fitted bank, and for `GET` a filled one
  (see the end). Everything else, and `CAT`,
  `FORMAT`, `ERASE`, ends at "J Invalid I/O device".
- The word is read from the ROM's calculator stack (flag, address, length), where the ROM has already put it.
- The copy needs a second slot as a window: slot 5, or 4 or 6 if the stack is within 128 bytes of it. The slot's
  bank and write protection are put back. **BASIC's stack does not move with `CLEAR`** on the 2068 (it stayed in
  slot 3, as the manual says), so this guards only unusual cases.
- The lab makes the changed ROM when it loads, from `roms/ts2068-0.rom` and two pieces of our own,
  `roms/extension-stub.bin` and `roms/extension.bin` (`node rom-ext/build.mjs` remakes them; a test checks they
  match the source). Only that exact HOME ROM is changed. Your own ROM files are never changed.
- Choosing this ROM with 48K adds 128K, and says so.

`node tests/ext-move.mjs` (35 checks): screens move exactly; twelve refusals leave memory alone; the program's own
slot and write protection come back; RAM under the window is untouched; the stack forced into seven risky places;
forced interrupts all through the command, 14 of them part-way through a copy, with both banks as without them;
8x with the SCLD 2. `tests/page.mjs` covers the menu, the demo and a reload.

**Speed test** (in the demo, and in the tests): one `MOVE "GET",0` is 200,964 T-states, **57 ms at 1x** in the
simulator; the demo's 60 screens take 3.93 s there, loop included (by the ROM's frame counter, taken as 60 a
second).

**How it could be built** (nothing here has been tried): the registers and bank need the add-on board of
`SCLD2.md` (bank logic and RAM, FPGA the natural route). The 32 changed bytes need a replaced HOME ROM (an EPROM in
its place, if its package allows) or a board that overrides those addresses. **Not worked out.** The ports are
still provisional.

**Not covered:** typing a command and running it directly (not from a program); `BREAK` during a command; the
second display file or an SCLD 2 picture (`MOVE` copies the stock screen only); tape, printer, cartridges or other
paging during a command; Leap; real hardware. A command leaves the chosen register at `$11`.

## Fixed: a number typed by hand did not work (found by the owner, 2026-11-29)
The owner typed `MOVE "put",0` and got "invalid I/O device". **No number typed after the comma could work.** When a
line is entered, the ROM stores a hidden binary copy after each number it checks; for these four commands it skipped
everything after the comma, so there was no copy. All the tests passed because `demos/basic-tape.mjs` writes the
copies itself, and the "accepted when entered" tests never ran the line. (Variables did not need a copy.)

**Fix:** one more change, at `$25DB`: the call to the skip routine (`$2569`) becomes a call to check a numeric
expression (`TEM6`, `$1BE5`). The whole change is now **35 bytes from `$25DB`** (38 available; 31 differ from stock).
This replaces the "29 bytes" and "same as stock when entering lines" statements above:
- When **entered**, what follows the comma must now be one numeric expression, on this ROM only, **whether or not the
  new hardware is fitted**. The stock ROM accepts anything there (and then cannot run it).
- A line entered on the stock ROM has no copies, so its typed numbers fail here until the line is entered again.
- A later command that needs other things after the comma will need its own way of checking them.

**Tests added:** three lines loaded without copies, entered through the ROM and run (the ROM stored each exactly as
the builder does); `MOVE` typed with real key presses in the browser, directly and as a line followed by plain `RUN`.
**Lesson:** a feature a person types must be tested by typing it; a tape made by our builder is not the same thing.

## `GET` from an empty bank now says so (2026-11-29)
The owner typed `MOVE "get",1` after saving to bank 0 and got a black picture with no clue why: an unused bank is
all zeros, which shows as black on black. (The owner then ran the corrected program: **saving and restoring typed by
hand works**.)

Now `GET` from a bank that `PUT` has not filled stops with **"8 End of file"** (the stock ROM's own, raised at
`$11DF`) and copies nothing. `PUT` writes a 4-byte marker, `SCR1`, just after the 6,912 bytes of the screen, in the
1,280 the screen leaves unused. So the marker, not the picture, says a bank is filled: an all-black screen can be
saved. The marker stays through Reset, as added memory does, and is gone at power-on. A program that writes banks
itself keeps the marker unless it overwrites those 4 bytes, so `GET` can still show changed data. One `GET` is now
207,527 T-states, **59 ms at 1x**. `tests/ext-move.mjs`: 44 checks.

## Which keywords (study, 2026-11-29; the owner asked; nothing changed)
Read from the Technical Manual's ROM listing; the first four are also tested in the simulator. Key places follow the
legends in `keyboard/layout.mjs` (after TSRun, **not checked on a real 2068**): each is Extended Mode, then SYMBOL
SHIFT and the key.

| Keyword | Key | On the stock ROM | For us |
|---|---|---|---|
| `MOVE` | 6 | only reports an error | **ours now** (put, get) |
| `ERASE` | 7 | only reports an error | ours to use |
| `CAT` | 9 | only reports an error | ours to use |
| `FORMAT` | 0 | only reports an error | ours to use |
| `OPEN #` | 4 | **works**: ties a stream to "K", "S" or "P"; other names are an error | not for general commands. The right way in for storage and network later |
| `CLOSE #` | 5 | **works**: closes a stream | goes with `OPEN #` |
| `RESET` | P | by the listing: `RESET *` and `RESET #` have their expansion-bank code skipped over, so they do nothing; not run | spare in effect, but another way in, not studied, and its name suggests something else |

- `OPEN #` and `CLOSE #` have their own fixed shapes (`OPEN # number,"name"`; `CLOSE # number`) and are in use, so the
  owner's doubt is right for commands. The TS 2060 used channels and streams for its devices, which is the case for
  keeping them for storage and network (`ROM_EXPANSION.md`).
- **Suggestion (not agreed): keep `MOVE`, and give each of the four its natural meaning.**
  `MOVE` copies things (`MOVE "put",n`, `MOVE "get",n`); `FORMAT` sets something up (video mode, colours); `CAT`
  shows what is there (which banks are filled); `ERASE` clears something (a bank, the new picture).
- Catch: Sinclair's and the 2060's storage used these same words for files. If storage comes, either the text after
  the keyword tells a file from a screen, or storage goes through `OPEN #` streams. Decide before storage.
- Drawing (`plot`, lines, boxes) fits none of the four well. Options, none studied: a text word after `FORMAT` or
  `MOVE`; extending `PLOT` and `DRAW` themselves (other places in the ROM); or a new way in.


## Several numbers, and the SCLD 2 from BASIC (2026-11-29; branch `basic-video`)
The owner agreed the names. Built:

| Command | Does | Keys in the lab |
|---|---|---|
| `MOVE "put",n` / `MOVE "get",n` | as before | Alt, Ctrl+6 |
| `FORMAT "mode",m` | picture: 0 stock, 1 = 16 colours, 2 = 256 colours | Alt, Ctrl+0 |
| `FORMAT "colour",e,r,g,b` | palette entry `e` := red, green, blue | Alt, Ctrl+0 |
| `ERASE "screen",c` | fill the SCLD 2 picture with colour `c` (0-15 in mode 1, 0-255 in mode 2) | Alt, Ctrl+7 |

Words and numbers can be any BASIC expressions; words in either case, spelled as above (`color` is not accepted).
Every number is 0-255. Everything else ends at "J Invalid I/O device": `CAT`, a wrong count of numbers, `ERASE`
in mode 0, and the video commands with no SCLD 2. A refused command changes nothing. `FORMAT` and `ERASE` need no
added memory. `ERASE` borrows a slot as `MOVE` does and puts it back.

**Seeing BASIC.** In modes 1 and 2 the stock screen is hidden: typing and reports go on but cannot be seen, until
`FORMAT "mode",0`. In the lab, **Video → Stock picture** also brings it back. Returning by itself is **not built**.

**HOME ROM change.** Still only inside `$25DB-$2600`. The line check is now a loop, "number, then comma, number",
placed after the stub, where nothing runs into it. To make room, the two hardware checks became one: register `$1B`
must read `$E1` (it read version 1 before, after a check that `$00` read `$4C`). This replaces "check the registers,
then the version" above. With nothing fitted the simulator reads `$FF`. On a real 2068 with some other add-on on
`$27`/`$2F`, one byte is a weaker check than two. The ports are still provisional.
- When **entered**, what follows the comma must be numbers with commas between. How many is checked only when run.
- The bank reads every number onto the ROM's calculator stack in turn, then converts them from the last one back,
  keeping them on the machine stack. The ROM routine at `$0020` (next character) is now called too.

**Checked** (simulator; `extension` 42, `ext-move` 84, `page` 104, none failed): each command's effect and 21
refusals plus two out-of-range colours; slot, write protection and RAM under the window kept; forced interrupts
through `FORMAT` and `ERASE`, at 16 points of the fills; 8x; lines loaded without number copies, entered through
the ROM and run; `FORMAT` and `ERASE` typed with real key presses in the test browser.
**Not covered:** `BREAK` during a command; `ERASE` with the stack forced elsewhere (it uses the code `MOVE` was
tested with); an error from the ROM part-way through the numbers other than an unknown variable; the second display
file, tape, printer, cartridges; Leap; real hardware; the owner's own browser.

**Speed test:** one `ERASE` in 256 colours is 1,056,917 T-states, **300 ms at 1x** in the simulator. The demo
(the old timing demo is gone; `tests/scld2-colours-speed.mjs` and the speed tests keep the figure: 10 fills of 48K, about 3.1 s at 1x).

**How it could be built:** as for `MOVE` above, plus the video board of `SCLD2.md`. A hardware fill would remove
most of `ERASE`'s time (not designed).
