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

**Version 3, what counts as a BASIC program** (proposed by Claude, not yet confirmed). BASIC programs also use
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

## Compatibility rules (Version 2)
1. Every stock entry point, table and variable stays at its address. Moving stock code needs a stated reason.
2. Commands without `*` behave as before.
3. New hardware is off after power-on, Reset and `NEW`.
4. An extension takes no BASIC memory, and puts back banks, registers and anything else it borrows.
5. Every changed stock byte is listed with its reason. Each build runs the comparison suite and the program set.

Compatibility can be shown for what is tested, not promised.

## The connection: how a `*` command reaches its bank
**Checked (simulator, typed into stock):** `LOAD SAVE PLOT DRAW CIRCLE INK BORDER BEEP PRINT LPRINT CLS NEW LET CAT
FORMAT MOVE ERASE OPEN #`, each followed by `*`, are refused while the line is being checked, through `RST 8`, both
direct and numbered. `REM *` is accepted. Not every command was tried. This comes before the part where stock skips
the rest of a `CAT`/`FORMAT`/`MOVE`/`ERASE` line, so an extension can check the whole line itself.
**Not shown:** that an extension can then accept the line, have it stored with its numbers prepared, run it, and
return, including after `:` and `THEN`.

| Way | Stock ROM bytes | Good | Bad |
|---|---|---|---|
| **H.** Hardware switches in our bank when the processor starts at `$0008` | unchanged | most compatible | invented switching hardware; only reaches what ends in an error; on a real 2068 the connector signals are unchecked |
| **R.** A few planned changes at the error path | a few; 36 spare bytes at `$3CDC` appear unused | plainer hardware | changed bytes; scarce room |

**Recommended: try H first.** It must act only while the stock HOME ROM is in the first 8K, and must pass every
other error through unchanged. Code that is not a `*` command must not be able to tell it is there (ports and
timing included; software that already uses `RST 8` for its own purposes needs a test).

**H and R do not solve printing.** Text in new video modes needs changes inside stock output (`SENDTV` `$0500`,
`CLS` `$08EA`, scroll `$0939`, drawing at `$063B`). A replacement driver in the channel record is not enough: `CLS`
and colour items write the stock one back (checked: the source reloads `SENDTV`). Choices for later, none tried:
- (i) short redirects at the stock entry addresses into a bank;
- (ii) **a second HOME ROM** that the hardware shows only while a new mode is on: stock stays untouched in stock
  mode, and the new one keeps stock's addresses. Programs that use the new modes are new programs anyway.
(ii) looks best for compatibility and is the one to study first. It still needs all of rule 1.

## Design these once, before features that use them
1. **Bank map and far call:** nesting, calls back into stock, errors, `BREAK`, interrupts, restoring paging with
   cartridges. Room for several ROM banks. The prototype's choice (`$2000-$3FFF`) hides the font and much of the
   evaluator, graphics and calculator, so which section to use is open.
2. **`*` dispatcher:** finds the statement, asks each bank in turn, works while checking and while running. Later
   add-ons register here; this is the planned connection point.
3. **One owner of ports `$27`/`$2F` and borrowed slots,** safe during interrupts and errors.
4. **New variables:** the manual says space up to `$5EE9` is reserved and unused by stock (about 542 bytes from
   `$5CCC`, per the study). Programs may still use it: check with the program set. Give it a version byte.
5. **One restore routine** for `NEW`, errors and `BREAK`: video, slots, speed, sound.
6. **Screen back-end and colour rules,** with the video hardware's scroll and fill. By calculation, copying a
   256-colour screen takes 0.29 s at 1x, so software scrolling alone is too slow.
7. **Channel and driver format** for `OPEN #n,"name"`, with room for bank, handle and later devices.
Sketch large modes, banked memory and Timex banks first, far enough that records leave room for them.

## Features
| Feature | Reached by | Stock routines to change | Main unknowns |
|---|---|---|---|
| New commands | `*`, dispatcher | none with H | accept, store and run (step 2) |
| Text, editor, reports, `INPUT`, scroll in new modes | second HOME or redirects | yes, many | video hardware helpers; colour rules |
| Readable screen after errors and `NEW` | follows from text in new modes; restore routine | yes | what to keep or reset |
| Graphics in new modes | `*` forms first (`PLOT *`) | none for `*` forms | 8-bit coordinates limit larger modes; `POINT`, `ATTR` meanings |
| More memory | RAM disk first, then arrays, then programs | none / many / very many | programs over 64K touch the whole interpreter |
| Channels | `OPEN *` or hooked `OPEN` | decide | 5-byte records; `CLOSE` does not check unknown letters |
| Storage, network | channel drivers, `LOAD *` | none if `*` only | host file service; whether programs may use the network |
| Second sound chip | `*` form | none | register numbering |
| Faster CPU | hardware or a helper | maybe | tape, `BEEP` and other CPU-timed loops |
| 31-key keyboard | old key combinations work today | only for native use | interrupt must save the chosen register |
| Timex expansion banks | later | unknown | register protocol; mostly hardware |

**Leap V2 routines:** none drops in unchanged. Worth a later look: the scroll copy method (agent's measurement of the
copy step alone: 19% fewer T-states), and line drawing (faster in 7 cases, one pixel different in each, stock colour
modes missing). Its add/subtract differ from stock. Both candidates need room and neither is needed for the plan.

## What we have to protect the work (built)
- **Comparison suite:** `node tests/rom-compare.mjs --home N0.rom --ex N1.rom`; 1,093 cases, every keyword has at
  least one, simulated physical keys included. It judges stock behaviour, **not new features**, which need their own
  tests. It runs 88.8% of HOME and 62.2% of EXROM instruction bytes; cartridge, bank services and video-mode changes
  are mostly not run. Speed alone never fails it. A third ROM bank needs a change to the test rig.
- **Movable labelled source:** `ROM_MOVABLE.md`. Under rule 1 we do not ship moved code; the labels help us read and
  change it safely.

## Order of work
| Step | Work | Done when |
|---|---|---|
| 1 | **Program set:** about 20 varied 2068 programs from archive.org; run each on stock with recorded keys, then replay and compare. Source and fingerprint recorded; files kept out of git | works on stock in the simulator; one command, one log. A title screen proves start-up only |
| 2 | **Prove the connection:** one made-up `*` command through H: typed, accepted, stored, run, after `:` and `THEN`, with typed numbers and variables, `ON ERR`, `BREAK`, errors, interrupts | works typed with real keys; suite and program set unchanged with it fitted |
| 3 | Design foundations 1-5 on paper, with the sketches of the later items | owner agrees |
| 4 | Move the prototype's commands to the dispatcher | its tests pass; no stub in the stock ROM |
| 5 | Add missing tests: cartridges, video-mode change, bank services | they run that code |
| 6 | Study and choose: second HOME or redirects; video hardware helpers; foundation 6 | a proof that stock mode is unchanged |
| 7 | Text in a new mode, then readable return, then graphics | typed and seen on screen |
| 8 | Channels, then RAM disk, storage, network | each with its own tests and demo |
| any time after 4 | Sound, speed, keyboard | |
| last | Larger modes, banked arrays or programs, Timex banks | |

Each new device still ships with a build note, a demo and a speed test (`CLAUDE.md`). A real 2068 add-on would need
its own hardware study; the simulator proves none of that.

## Decided (2026-11-30)
- High compatibility is the main goal, with the rules above (Version 2).
- New command forms use `*`, so stock commands keep stock meaning. The `MOVE`, `FORMAT "mode"` and `ERASE "screen"`
  prototype moves to `*` forms in step 4; exact words are chosen then.
- Start steps 1 and 2.
- Three versions, as above.

Later: what colours and `INK`, `BRIGHT`, `ATTR`, `POINT` mean at 256 colours; keep or reset the video mode after an
error; which kind of added memory first; network access.

**Open rights question:** the ROM and the disassembly are not ours (the disassembly's licence notices differ:
CC BY-SA 4.0 and CC BY 4.0; no permission from Timex was found). Settle this before publishing.
