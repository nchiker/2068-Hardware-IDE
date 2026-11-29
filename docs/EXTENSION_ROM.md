# Extension ROM: short design (2026-11-29; no ROM file changed, nothing built)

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
