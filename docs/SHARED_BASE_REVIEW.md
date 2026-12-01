# Review of the shared base (2026-11-30, an Opus agent, at the owner's request)

Foundations, hardware registers, `*` commands: design and code. Read-only; no project tests run. **The owner accepted
the recommendations. Fixed and tested: findings 1, 3, 4 (own switch, 255 banks), 5 (pinned and checked; the second
HOME must pass `checkHome` when built), 7, and the comparison setup gap. Documented: 6, `ends`, door decode, `NEW`.
Left: 2 (step B), NMI and cartridge tests. Only finding 1 was reproduced before fixing.** "V" = the reviewer says verified.

**Verdict:** the base can carry step B's second HOME ROM and screen bank after findings 1, 3 and 5 are fixed and 2
is designed in. Reported sound: gate, doors, stack-only nesting; interrupts, errors, `ON ERR`, `BREAK`, `USR`.

| # | Finding | Fix | When |
|---|---|---|---|
| 1 | **V, reproduced.** A waiting high byte for slot 1 (`$39`=1) joins the gate's low-byte write to `$11` (`gate.inc:16-19`, `:50-53`; `core/mapper.js`): `*fill 40` resets the machine, program lost. Tests cover slot 5 only. The spike's `GOBANK` does the same | Its own command-bank register that cannot select RAM (recommended), or write `$39`:=0 first | before B |
| 2 | I. The step B hook is in chunk 1 (`$3CDC`): wrong bytes run if a cartridge or EXROM is in chunk 1, or an IM 2 handler prints while a bank is in slot 1 | Second HOME only when both chunks are HOME; enter the screen bank only with chunk 1 HOME and slot 1 stock, else stock path, preferably by a hardware door; build check that no bank routine reaches a hook | design into B |
| 3 | V. One fetch watcher only (`bus.js:44`); the `NEW` reset exists only with a command ROM (`config.js:102-108`), and parts added later are not in its list. Contradicts "off after `NEW`". Same as F10 of the step B review | Several watchers; a small `NEW`-reset part fitted with any new part, turning off every other part | before B |
| 4 | V. Command banks: one-byte numbers, 8 at most (`mapper.js:24`); `FOUNDATIONS.md` says two bytes. The gate takes 325 bytes of each | Two-byte far call; allow `$F0-$FE` or more | before storage |
| 5 | V. The way out uses stock bytes `$3045` and `$0A00` (the second found by searching, inside code B changes); `$000E` and `$0053` are not checked | Pin the addresses; check every name used, against every HOME image | before B |
| 6 | V. IM 2 with I in `$20-$3F` reads its vector from the command bank during a `*` command | Document as a limit; hardware help is a question for the FPGA review | document now |
| 7 | V (code). Writing `$31` outside a command restores an old chosen-register value (`command-hw.js:101`) | Act only while a door entry is open | can wait |
| 8 | `ends` pops two words (top level only: add to the rules). NMI never raised or tested (stock NMI with USRNMI 0 resets). Door matching must require a memory read, not an interrupt acknowledge | | can wait; last one for FPGA |

**Documents against code:** `FOUNDATIONS.md` channels put doors 5 and 6 at `$3D00` (now door 2); sections 3 and 5
describe the old `$31` and door 2; line 77 two-byte calls. `ROM_PLAN.md` step 2b: register `$1C` and port `$27`
text out of date. Check counts differ between `COMMANDS.md` and `STATUS.md`.

**Test gaps:** `tests/commands-fit.mjs` fits no added memory or SCLD 2, unlike the lab's "Classic + * commands", so
`rom-compare` and `programs` never run their `NEW` reset. Untested: `USR 0` / reset turning parts off, cartridges
with commands, IM 2, finding 1, `$31` outside a command, NMI, printing with chunk 1 paged or from an interrupt.

**Improvements:** one table of doors in a part independent of the command ROM; a shared "check BREAK" routine that
closes open windows; storage must close host files at `$0D31`.

**Owner decisions:** (1) how slot 1 is switched to a command bank: own register (recommended). (2) How the screen
bank is entered: hardware door with stock fallback (recommended). (3) Two-byte command banks now: yes, before
storage. (4) `NEW` puts every slot back to stock, a program's own banks included: keep and document. (5) IM 2 limit:
document, decide hardware help after the FPGA review.

**Not checked:** project tests, spikes, comparison; `core/scld2.js` in depth, `app/`, Pi, EXROM paths to `$0D31`;
whether the assembler stops if the screen bank runs into `$3D00`.
