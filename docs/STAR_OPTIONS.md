# New commands: other ways than `keyword *` (study, 2026-11-30; no project code changed)

Marks: **[T]** tested here in the simulator, **[R]** read in the ROM listing, **[M]** Technical Manual, **[W]** web,
**[G]** guess. "Accepted" means the stock ROM stores the line. "Bank" is our new code in switched memory.

## In short
- The `$0008` switch is not the weak part. **How the command is written** decides how hard the return is.
- Write commands as **`*name ...` at the start of a statement**, not `PLOT *`.
- **New functions can be done**, with stock ROM bytes unchanged.
- This changes the earlier examples (`PLOT *`, `LOAD *`, `OPEN *`). It still uses `*`.
  **Decided after this study (2026-11-30): `*name`** (`ROM_PLAN.md`).

## A. How a new command is written
Stored lines are ordinary text bytes. No stock renumber was tried or found; outside tools may miss line numbers
inside new commands **[G]**.

| Form | Typing on stock keys | Stock when entered, then run | For us |
|---|---|---|---|
| **`*name`** | easy: Symbol Shift+B, then letters **[T]** | refused **[T]**; a stored one lists; run: "C Nonsense" **[T]** | **best**: bank gets control at one simple point |
| `PLOT *`, `CLS *` | easy **[T]**; after `*`, letter keys give letters, not keywords **[T]** | those tried are refused **[T]** | harder return (part B) |
| `SAVE/LOAD/VERIFY/MERGE *"x",n` | easy (`SAVE` typed **[T]**) | **accepted**, runs to J **[T]** (`LOAD`, `SAVE` run) | already means something |
| `RESET *` | easy **[T]** | **accepted, runs and does nothing** **[T]** | taken: a program may hold it |
| `@name`, `.name`, `!name`, `#name` | easy (typing **[T]**) | refused **[T]** | works like `*name`; Next uses `.name` **[W]** |
| New real word | **cannot be typed** at the start of a statement: letter keys give keywords there **[T]** (`P`) | no free token byte **[R, earlier study]** | Version 3 only, with editor changes |
| `CAT "x",...` `FORMAT` `MOVE` `ERASE` | Extended Mode keys **[T]** | `"string",anything` accepted, J **[T]**; numbers get no hidden copy **[T, earlier]** | bank is not asked when the line is entered |
| `RANDOMIZE USR n: REM ...` (Beta Disk style **[W]**) | possible **[T]** | accepted **[T]**; on stock it calls address n **[R]** | clumsy and unsafe elsewhere |
| `OPEN #4,"net:x"`, `PRINT #4;"..."` | easy (`OPEN #` typed **[T]**) | accepted; J at `OPEN`, O at unopened `PRINT #` **[T]** | **best for devices, files, network** |
| **`FN z(...)`** with no `DEF FN` | Extended Mode, Symbol Shift+2 **[T]** | **accepted**; "P FN without DEF" **[T]** | **new functions, in stock syntax** |
| `@` or `@name(...)` in a sum | easy **[G]** beyond `@` | refused **[T]** | named functions; works for bare `@` |

- **Correction to `ROM_PLAN.md`:** "`LOAD`, `SAVE` followed by `*` are refused" is true only for other shapes
  (`SAVE *1` is refused; `SAVE *"x",1` is accepted) **[T]**. This is Timex's unfinished device syntax **[R]**.
- `*name` clashes with nothing found: `*` means multiply only between two values, and the statement-start
  cases tried were all refused **[T]**. That is not proof for every line.
- A stored `*` line on a stock ROM: `LIST` shows it; Edit then Enter is refused and the line stays **[T]** (put in
  memory by hand, not loaded from tape). Save and load should keep the bytes **[G]**.
- Text after `*name` should keep BASIC's rules for quotes and `:`, because stock splits statements by them
  **[R]**. Letters come out lower case unless Caps Lock is on **[T]**, so match either case. The ROM's usual
  character reader skips spaces **[R]**, so the name's end needs a rule.

## B. How stock BASIC hands over
### What is on the processor stack when the ROM gives up **[T]**
| Line | At the "Nonsense" instruction `$1BED` | To accept it, the bank must |
|---|---|---|
| `*dir`, `@dir` when entered (`*` also after `:`, `THEN`); running, at line start | one word: end-of-statement `$1AB9`; first character in register C | read the rest, then take the normal way out **[R]** |
| `PLOT *1,2`, `PRINT @x`, `LET a=*5` | five words of half-done parsing | unwind, find the statement again, parse it all |
| `CLS *` | the end-of-statement word is already gone | the same, by another path |

I saw no stored "start of this statement"; line and statement number would have to find it again **[R, G]**.
Nothing is lost by trapping at `$0008` instead of earlier: the ROM has not yet reset the stack **[R]**. The extra
word there says which error site called.

| Way | Stock bytes | Cost to normal BASIC | Verdict |
|---|---|---|---|
| Hardware trap at `$0008` | unchanged | none until an error | **use this** |
| Trap at `$1BED` or `$2BD0` only | unchanged | none until reached | same reach, more addresses; no real gain |
| Trap at statement dispatch or class table | unchanged | **every statement**, timing changes **[G]** | only to change an accepted command; avoid |
| Trap every expression term | unchanged | very high **[G]** | not needed for functions |
| `ON ERR` (the manual's own suggestion for I/O words **[M]**) | none | takes the program's `ON ERR` | works on stock; poor |
| Channel records (handler addresses held in RAM) **[R]** | none | none | good for data once open; needs a way to open |
| Timex bank devices | needs changes: the `OPEN`/`SAVE *` bank code is jumped over **[R]** | none | a stream-to-bank path remains **[R]**, needs unbuilt hardware |
| LROS cartridge, BASIC AROS **[M]** | none | | takes over at start-up, or runs BASIC from cartridge; no new commands |

I found no RAM jump in the ordinary statement path **[R: searched `JP (HL)` and calls into RAM; not a full
proof]**. The Function Dispatcher is a service for machine code **[M]**. `USRNMI` is for NMI only **[R]**.

Others **[W]**: Interface 1 switches in on fetches at `$0008` and `$1708`, and offers a RAM vector for more
commands. Beta Disk also uses fetch addresses (Fuse sets `$3Cxx-$3Dxx` for 48K; its paging code was not read).

### One trap, four doors **[R; first two tried]**
| ROM gives up at | Gives us | Tried |
|---|---|---|
| `$1BED` Nonsense, statement start | `*name` commands | stack **[T]**; accepting not done here (another session) |
| `$2BD0` no `DEF FN` (only when running) | `FN x(...)` functions | **stand-in works [T]** |
| `$146E` channel name | `OPEN #n,"name"` | no |
| `$2567` "Invalid I/O device" | `SAVE *`, `CAT` and the rest | no |

`$1BED` in the middle of a sum also gives **named functions**: nothing needs unwinding there.

**The stand-in** (throwaway, not kept in the project): JavaScript played hardware and bank, ROM unchanged. `@` as 42 worked in `PRINT`, `IF`, `FOR`,
`LET` and with `+ * / -`. `FN z(...)` as 1000 worked inside sums, and a program's own `DEF FN` still won **[T]**.
**Not done:** reading arguments, string results, real bank switching, interrupts, errors.

`FN` limits: one letter (26 number and 26 string names, shared with the program's own). Stock stores the hidden
number copies in arguments **[T]**. It searches the whole program before giving up, every call **[R]**, so it is
slow in long programs. A program using `ON ERR` to catch "P" would no longer see it for names we take **[G]**.

## Recommended
**Version 2** (stock bytes unchanged): one trap at `$0008`, active only with the stock HOME ROM showing. Choose
by the calling address; pass everything else through.
1. Commands: `*name`.
2. Functions: `FN x()` first (cheapest); `@name()` when real names are wanted (`*name()` should work too **[G]**).
3. Devices, files, network: `OPEN #` names and `PRINT #`.
4. Leave `SAVE *`, `LOAD *`, `RESET *` and the four spare words unclaimed until storage is designed.

**Version 3** (code may change): same writing. At those four places the ROM calls one dispatcher with a table
(kind, name, bank, routine). Room must be made by moving code. Real new tokens can wait: they need editor,
`LIST` and parser work, and such programs would mean nothing on stock **[G]**.

**One command form and one set of bank code can serve both [G, design untried].** Give the bank one entry rule:
which door; checking or running; where the text is. It leaves by ROM routines taken by name for each build.
Only the way in differs: V2 turns the trap's calling address into the door number; V3 passes it directly.

## What each choice rules out later
| Choice | Closes or limits |
|---|---|
| `*name` | no keyword look; the same `*name` cannot later mean something else. `keyword *` could still be added |
| `keyword *` first | ties new features to old keywords; each shape needs its own return path |
| `FN` letters | only 52 names. Does not block named functions later |
| `@name` | uses `@` as the function mark for good |
| Only a `$0008` trap | cannot change anything stock **accepts**; printing in new modes still needs its own answer |
| Taking `SAVE *` or `RESET *` now | closes Timex's device syntax; `RESET *` changes old behaviour |
| New tokens | stock cannot list or run them properly; a byte assignment is hard to change later |

## Still unproven
- Accepting, storing, running and returning from any new **command** (the other session's job).
- Telling a statement-start error from other errors safely: some commands may fail with the same stack top
  **[R]**. Register C alone may not be enough; the hardware may need to note the fetch before `$1BED` **[G]**.
- Hidden number copies, `ON ERR`, `BREAK`, interrupts and bank switching with any of these doors. A bank that
  accepts a line must store the copies, or typed numbers fail when run **[T, earlier]**.
- Channel and device doors; named functions with arguments; string functions.
- Real 2068: whether an add-on can see the fetch and replace the ROM in time. Shipping Version 3 as an LROS
  cartridge is only an idea **[G]**.

Sources: [Interface 1 notes](https://worldofspectrum.org/faq/reference/48kreference.htm),
[extending BASIC with VECTOR](https://spectrumcomputing.co.uk/pub/sinclair/games-info/s/SpectrumExtendedBASIC.txt)
(search summary only), [Fuse Beta Disk source](https://sources.debian.org/src/fuse-emulator/1.3.2%2Bdfsg1-1/peripherals/disk/beta.c),
[Next dot commands](https://cs.hmc.edu/~oneill/specnext/dot-cmds.html). Leap V2 and SE Basic were not studied.
