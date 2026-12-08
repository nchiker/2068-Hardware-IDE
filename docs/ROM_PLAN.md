# ROM plan (2026-11-30). Agreed by the owner. Nothing in it is built unless it says so.

Detail and sources: `ROM_PLAN_FEATURES.md` (routines and addresses per feature), `ROM_PLAN_LEAP_ROUTINES.md`,
`ROM_MOVABLE.md`, `ROM_TESTS_DESIGN.md`. The two `ROM_PLAN_*` studies are by Sonnet agents, from reading code (Leap:
also their own timings). Only a few claims were re-checked. Sizes there are guesses. The features study was written
before the compatibility direction: where it says to move code or that old software need not run, **this plan wins**.

## Direction (owner)
- BASIC feels as close to stock as possible. Leap V2 is not the base; its routines may be used if BASIC responds
  the same way.
- **High software compatibility** is the main goal of Version 2 ("I believe with this approach we could provide a
  high level of software compatibility if planned correctly"). This replaces the earlier "old software does not have
  to run".
- New commands are marked with `*`, as Interface 1 did; their code lives in switched banks and returns to stock.
- Plan the connections once, so early work does not block later items. Programs from archive.org can test this.

## Three versions of the classic ROM (owner)
| Version | What may change | Compatibility goal |
|---|---|---|
| **1. Stock** | nothing | the original, and the baseline every comparison uses |
| **2. Compatible** | this plan | software of all kinds, machine code included |
| **3. Reworked** | ROM code may be changed and moved | 100% of BASIC programs, kept as closely as possible; anything else may shift |

This plan's rules, connection and steps are **Version 2's**. Version 3 has its own rules below.

**Version 3, what counts as a BASIC program** (agreed by the owner, 2026-11-30). BASIC programs also use
`PEEK`, `POKE`, `USR`, `IN` and `OUT`, so the line needs stating:
- Kept: keywords, results (`RND` order and number printing included), reports, saved programs and data on tape, and
  what BASIC programs commonly reach by number: screen memory, system variables, user graphics, the character set at
  15616, ports.
- Not promised: machine code, `USR` into the ROM, `PEEK` of ROM code, exact speed.
- 100% is the target. It can be shown only for what is tested; the program set shows what real programs rely on.

**So that features are built once for 2 and 3:** the `*` commands and their banks should be one source. A bank must
not hold stock ROM addresses typed in by hand: it takes them **by name** from a list made for each ROM build (the
labelled source gives the names). How a Version 3 reaches the banks may differ, since it needs no hardware switch;
the dispatcher and the banks should not care. Design this in step 3.

**Version 3 testing:** the same comparison suite and program set. Where moved code changes a stored address, each
ignored value needs its reason written down. Work on Version 3 starts after step 3, so the shared parts exist.

**Hardware target (owner, 2026-11-30):** the simulator is for designing something that **could be built in an
FPGA**, not an add-on for a real 2068. Where this plan or an older note speaks of a real 2068 add-on, its connectors
or its own hardware study, that is not a goal. For each new part, say how an FPGA would do it, and mark anything
that would work only in software. Nothing has been designed or measured in an FPGA.

## Compatibility rules (Version 2)
1. Every stock entry point, table and variable stays at its address. Moving stock code needs a stated reason.
2. Commands without `*` behave as before.
3. New hardware is off after power-on, Reset and `NEW`.
4. An extension takes no BASIC memory, and puts back banks, registers and anything else it borrows.
5. Every changed stock byte is listed with its reason. Each build runs the comparison suite and the program set.

Compatibility can be shown for what is tested, not promised.

## The connection: how a `*` command reaches its bank
**Checked (simulator, typed into stock):** `LOAD SAVE PLOT DRAW CIRCLE INK BORDER BEEP PRINT LPRINT CLS NEW LET CAT
FORMAT MOVE ERASE OPEN #`, each followed by **only** `*`, are refused while the line is being checked, through
`RST 8`. `REM *` is accepted. **Correction:** this does not hold for every ending. `SAVE *"x",1` (and, per
`STAR_OPTIONS.md`, `LOAD`, `VERIFY`, `MERGE` likewise) and `RESET *` are **accepted** by stock: leave those alone.

**Step 2, proved in the simulator (2026-11-30):** one made-up command, `INK * n`, with the stock ROM **unchanged**.
Typed with real keys it is accepted, stored as stock would store it, listed and run: after `:` and `THEN`, with
variables and sums, in `GO SUB`, 201 times in a loop, with `ON ERR`, `BREAK` and stock error reports. For seven other
errors, registers, stack top and `XPTR` reach stock's handler as stock would have them, 370-505 T-states later. The
stock comparison with the hardware fitted: no difference (`node tests/star.mjs`; `rom-ext/star.asm`,
`core/star-hook.js`; comparison command in `tests/star-fit.mjs`). **With the hardware fitted all 26 programs of the set match stock, but it was
triggered only once in those runs, so that says little about it.**
Not hidden from software: that delay; the register-select port is left at `$11` after any error; a few more bytes of
stack are used on every error (untested with memory nearly full). Not built: a lab button; a real 2068 design.
A first version passed with an empty program and broke programs that already had lines; the test now covers that.

| Way | Stock ROM bytes | Good | Bad |
|---|---|---|---|
| **H.** Hardware switches in our bank when the processor starts at `$0008` | unchanged | most compatible | invented switching hardware; only reaches what ends in an error; on a real 2068 the connector signals are unchecked |
| **R.** A few planned changes at the error path | a few; 36 spare bytes at `$3CDC` appear unused | plainer hardware | changed bytes; scarce room |

**Recommended: try H first.** It must act only while the stock HOME ROM is in the first 8K, and must pass every
other error through unchanged. Code that is not a `*` command must not be able to tell it is there (ports and
timing included; software that already uses `RST 8` for its own purposes needs a test).

**H and R do not solve printing.** For the ROM itself to draw text in new modes needs changes inside stock output (`SENDTV` `$0500`,
`CLS` `$08EA`, scroll `$0939`, drawing at `$063B`). A replacement driver in the channel record is not enough: `CLS`
and colour items write the stock one back (checked: the source reloads `SENDTV`).

**First to try: let the SCLD 2 do the work** (owner: "SCLD2 to do more work for us"; none of this is built):
- **(0) Stock screen on top.** The ROM goes on writing its own screen; the SCLD 2 lays it over the new picture as it
  displays it, with a chosen paper colour see-through. By design this needs **no ROM change** for `PRINT`, `INPUT`,
  the editor, scrolling, `CLS` or reports, so errors stay readable, and it serves all three versions. Limits: text
  keeps stock size, 8x8 colour cells and stock colour numbers; a program's coloured paper hides the picture behind.
- Drawing helpers in the video hardware (fill, copy, line), so a `*` command only sends it instructions.
- Later, if wanted: the hardware redraws stock text with other colours or columns. Not designed.

Choices if text must be drawn by the ROM in the new modes, none tried:
- (i) short redirects at the stock entry addresses into a bank;
- (ii) **a second HOME ROM** that the hardware shows only while a new mode is on: stock stays untouched in stock
  mode, and the new one keeps stock's addresses. Programs that use the new modes are new programs anyway.
Of these two, (ii) looks better for compatibility. It still needs all of rule 1. Study them only for what (0) cannot do.

**How a command is written (decided 2026-11-30):** `*name ...` at the start of a statement, for example `*dir`.
The owner leaned to "name *", said either was fine and asked which reads cleaner; Claude chose `*name`: the star
shows at once that the command is new, `INK * 40` looks like a sum, a new word before the star cannot be typed
(at the start of a statement letter keys give keywords), and stock gives up at a much simpler point.
Also from `STAR_OPTIONS.md` (Sonnet study, partly tested), with the `$0008` switch kept:
- new **functions** as `FN x()` first, which stock already accepts; named ones later;
- devices, files and network through `OPEN #n,"name"` and `PRINT #`;
- one written form and one set of bank code for Versions 2 and 3 (its guess, untried).
`INK * n` was only the proof and is not a planned command.

**Step 2b, shown in the simulator (2026-11-30):** one made-up command, `*fill n` (fills the colour bytes), with the
stock ROM **unchanged**. It replaces `INK * n`. `node tests/star.mjs`, 75 checks.
- **Telling its error from the others:** the stack is not enough. `DEF FN *` and `ON ERR *` say "Nonsense" with the
  same stack top as `*dir` (tested). So the hardware now watches stock's one jump for "this statement does not start
  with a keyword", `JP C` at `$1A73`: it notes that fetch, drops the note if execution goes on to `$1A76`, and
  otherwise acts at the next `$0008`. In the listing, that code is reached only from the statement start. An
  interrupt between the jump and `$0008` does not lose the note (forced at each instruction on the way, 1,230
  places).
- **Other errors no longer touch the hardware:** same state at stock's handler at the same T-state (16 lines tried).
  Only a statement starting without a keyword goes through the bank: names we do not know reach stock's handler
  with stock's state, 471-826 T-states later in the lines tried.
- **Return from stock routines:** the bank asks for it, through new register `$1C`; the request works once.
- **Name rule (Claude's choice):** letters, capital or small, ending at the first byte that is not a letter.
  `*fill40` means `*fill 40`; `*filla` and `*fi ll 5` are refused; spaces may follow the `*`.
- Stock comparison with it fitted: no difference, 1,093 cases; the bank came in 8 times (counted with a scratch
  wrapper). Program set: 26 of 26 the same, but the bank **never** came in, so that says only that watching is
  harmless there.
- **Not hidden from software:** for statements that do not start with a keyword, the delay, port `$27` left at
  `$11`, and a few more bytes of stack. **Not covered:** a program's own machine code that runs `RST 8` while it is
  called from inside a `*fill` number (`USR`), or its own interrupt handler doing so; both are guesses to go wrong.
  Memory nearly full. No lab button; no real 2068 design.
Where this plan says `PLOT *` or `LOAD *` as a future form, read `*name`.

## Design these once, before features that use them
1. **Bank map and far call:** nesting, calls back into stock, errors, `BREAK`, interrupts, restoring paging with
   cartridges. Room for several ROM banks. The prototype's choice (`$2000-$3FFF`) hides the font and much of the
   evaluator, graphics and calculator, so which section to use is open.
2. **`*` dispatcher:** finds the statement, asks each bank in turn, works while checking and while running. Later
   add-ons register here; this is the planned connection point.
3. **One owner of ports `$27`/`$2F` and borrowed slots,** safe during interrupts and errors.
4. **New variables: the planned place is NOT free.** The manual calls space up to `$5EE9` reserved and unused by
   stock (from `$5CCC`), but in the program set three programs write there with their own code (Androids, a chess
   cartridge, Hot Z), the first two across most or all of it. So do not put our variables there: keep them in
   memory of our own, out of programs' reach. Where, and how stock routines reach them, is open.
5. **One restore routine** for `NEW`, errors and `BREAK`: video, slots, speed, sound.
6. **Screen back-end and colour rules,** with the video hardware's scroll and fill. By calculation, copying a
   256-colour screen takes 0.29 s at 1x, so software scrolling alone is too slow.
7. **Channel and driver format** for `OPEN #n,"name"`, with room for bank, handle and later devices.
Sketch large modes, banked memory and Timex banks first, far enough that records leave room for them.

## Features
| Feature | Reached by | Stock routines to change | Main unknowns |
|---|---|---|---|
| New commands | `*name`, dispatcher | none with H | the dispatcher and bank map (step 3) |
| Text, editor, reports, `INPUT`, scroll in new modes | SCLD 2 overlay first; else second HOME or redirects | none with the overlay | whether stock-style text is enough |
| Readable screen after errors and `NEW` | follows from the overlay; restore routine | none with the overlay | what to keep or reset |
| Graphics in new modes | `*name` commands first | none for `*name` commands | 8-bit coordinates limit larger modes; `POINT`, `ATTR` meanings |
| More memory | RAM disk first, then arrays, then programs | none / many / very many | programs over 64K touch the whole interpreter |
| Channels | `OPEN *` or hooked `OPEN` | decide | 5-byte records; `CLOSE` does not check unknown letters |
| Storage, network | channel drivers, `*name` commands | none if new forms only | host file service; whether programs may use the network |
| Second sound chip | `*` form | none | register numbering |
| Faster CPU | hardware or a helper | maybe | tape, `BEEP` and other CPU-timed loops |
| 31-key keyboard | old key combinations work today | only for native use | interrupt must save the chosen register |
| Timex expansion banks | later | unknown | register protocol; mostly hardware |

**Leap V2 routines:** none drops in unchanged. Worth a later look: the scroll copy method (agent's measurement of the
copy step alone: 19% fewer T-states), and line drawing (faster in 7 cases, one pixel different in each, stock colour
modes missing). Its add/subtract differ from stock. Both candidates need room and neither is needed for the plan.

## Known ROM bugs
Owner asked whether to fix them. **Agreed (2026-11-30):** Version 1 none; Version 2 only freezes, resets and
corruption, where the fix is unlikely to break working software, each listed with its reason and test; Version 3
most, unless BASIC programs rely on the old behaviour. Deliberate differences go in `tests/rom-compare/allow.mjs`. Fixes need ROM room: plan them
with the features. The list is in `ROM_BUGS.md` (40 entries; 20 reproduced by a Sonnet agent, 3 of them rechecked). Nothing is fixed.
This is the exception to rule 2. Changed arithmetic needs its own yes. No single fix has been chosen yet: check
each against the rule (the agent's list of candidates was not checked against it). How Version 2 applies a fix
(changed bytes, listed under rule 5, or the hardware) is not designed. New `*` commands must not leave through an error while a stock `CALL_BANK` is open.

## What we have to protect the work (built)
- **Comparison suite:** `node tests/rom-compare.mjs --home N0.rom --ex N1.rom`; 1,139 cases, every keyword has at
  least one, simulated physical keys included. It judges stock behaviour, **not new features**, which need their own
  tests. It runs 93.6% of HOME and 79.3% of EXROM instruction bytes; expansion-bank code and parts of the bank
  routines are not run (`ROM_TESTS_DESIGN.md`, section 8). Speed alone never fails it. A third ROM bank needs a
  change to the test rig.
- **Movable labelled source:** `ROM_MOVABLE.md`. Under rule 1 we do not ship moved code; the labels help us read and
  change it safely.

## Order of work
| Step | Work | Done when |
|---|---|---|
| 1 (**built**: `PROGRAM_SET.md`, 26 programs, 18 exercised while running) | **Program set:** about 20 varied 2068 programs from archive.org; run each on stock with recorded keys, then replay and compare. Source and fingerprint recorded; files kept out of git | works on stock in the simulator; one command, one log. A title screen proves start-up only |
| 2 (**shown in the simulator** for `INK * n`) | **Prove the connection:** one made-up `*` command through H: typed, accepted, stored, run, after `:` and `THEN`, with typed numbers and variables, `ON ERR`, `BREAK`, errors, interrupts | works typed with real keys; suite and program set unchanged with it fitted |
| 2b (**shown** for `*fill n`) | **Prove the chosen form:** one made-up `*name` command in place of `INK * n`, and show its error can be told safely from every other | the same bar as step 2 |
| 3 (**agreed:** `FOUNDATIONS.md`) | Design foundations 1-5 on paper, with the sketches of the later items | owner agrees |
| 4 (**built:** `COMMANDS.md`) | Move the prototype's commands to the dispatcher | its tests pass; no stub in the stock ROM |
| 5 (**built:** `ROM_TESTS_DESIGN.md`, section 8; gaps listed there) | Add missing tests: cartridges, video-mode change, bank services | they run that code |
| 6 | **SCLD 2 first:** stock screen on top, then fill and copy hardware (likely the biggest gain), then lines and scrolling; foundation 6. **Decide on paper then** (owner agreed this order 2026-11-30): a second picture to draw while one shows, and sprites, as both change video memory. Second HOME or redirects only if that is not enough | text typed and seen over a new picture, stock ROM unchanged; stock mode unchanged |
| 7 | Readable return after errors and `NEW`, then graphics commands | typed and seen on screen |
| 8 | Channels, then RAM disk, storage, network | each with its own tests and demo |
| any time after 4 | Sound, speed, keyboard | |
| not scheduled | `*store` and `*fetch`: strings and array rows in added memory (`STORE_FETCH_PLAN.md`) | typed and seen; owner picks when |
| last | Larger modes, banked arrays or programs, Timex banks | |

Each new device still ships with a build note, a demo and a speed test (`CLAUDE.md`). A real 2068 add-on would need
its own hardware study; the simulator proves none of that.

## Decided (2026-11-30)
- High compatibility is the main goal, with the rules above (Version 2).
- New command forms use `*`, so stock commands keep stock meaning. The `MOVE`, `FORMAT "mode"` and `ERASE "screen"`
  prototype moves to `*` forms in step 4; exact words are chosen then.
- Start steps 1 and 2.
- Three versions, as above, with Version 3's meaning of "BASIC program" as written there.
- New commands are written `*name`.
- The bug-fix rule under "Known ROM bugs".

Later: what colours and `INK`, `BRIGHT`, `ATTR`, `POINT` mean at 256 colours; keep or reset the video mode after an
error; which kind of added memory first; network access.

**Open rights question:** the ROM and the disassembly are not ours (the disassembly's licence notices differ:
CC BY-SA 4.0 and CC BY 4.0; no permission from Timex was found). Settle this before publishing.
