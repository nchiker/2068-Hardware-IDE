# Accuracy: who says what (spike D, 2026-11-28)

**Labels:** *documented* = the Technical Manual says it. *Emulator consensus* = emulators agree, manual silent or
vague. *Unknown* = not established. *Measured* = seen on the owner's
TS2068. **The first measurement (next section) overrides the emulator columns where they differ.**

Sources read in code: TSRun (`machine.js`, `z80.js`), Fuse 1.9.1 and libspectrum (`~/fuse-build`,
`~/libspectrum-build`), ZEsarUX 13.0 (`~/zesarux-source`). Gathered by a research agent; the Fuse frame table,
Fuse delay table, ZEsarUX's "same as 48K" comment and the manual's clock text were spot-checked. No emulator
was run for this table.

| Fact | Manual | TSRun | Fuse | ZEsarUX | Our default | Label |
|---|---|---|---|---|---|---|
| CPU clock | 14.112 / 4 = 3.528 MHz | same | same | - | 3.528 MHz | documented |
| Frame | 896 master ticks a line (224 T), 262 lines, 60.1145 Hz | 58,688 T | 58,688 T | **69,888 T** (312 lines) | 58,688 T | documented (T per frame is derived) |
| First screen pixel | not found | T 8,992 (fitted) | T 9,169 | not compared | 8,992, as TSRun so traces match | **unknown** |
| Interrupt, when | "during vertical blanking" | frame start | frame start | its own frame end | frame start | emulator consensus |
| Interrupt during `DI` | not found | lost | taken if enabled within 32 T | lost | held 32 T (as Fuse) once contention work starts; as TSRun for the trace comparison | **unknown** |
| `$FF` bit 6 stops the interrupt | yes | yes | yes | yes | yes | documented |
| Contention, where | CPU use of the 16K display RAM while video needs it | none | `$4000-$7FFF` (also paged-in DOCK/EXROM there), all cycles | `$4000-$7FFF`; ordinary data reads appear **not** delayed | `$4000-$7FFF` | documented (area); detail unknown |
| Contention, pattern | CPU clock held until video finishes; no pattern given | none | 6,5,4,3,2,1,0,0 | 48K pattern, marked "TODO" in its source | selectable (below) | **unknown** |
| Contention on DOCK/EXROM mapped at `$4000-$7FFF` | not checked for this | none | delayed (called a bug by ts2068-p4) | delayed, by address (per ts2068-p4) | **not delayed** | one expert's statement, untested |
| Reading `$FF` | only implied by sample code | last write | last write ("TODO: check") | last write, normally | last write | emulator consensus |
| Floating bus | not found | none (`$FF`) | none | none | none | emulator consensus |
| AY clock | 14.112 / 8 = 1.764 MHz | 1.764 | 1.764 | 1.7734 | 1.764 | documented |
| AY ports, joystick | `$F5`, `$F6`; joysticks on register 14, A8/A9 pick the stick | same | same | joystick not found (from notes) | per manual | documented |

## Measured on a real TS2068 (2026-11-28)
ts2068-p4's `q10probe`, one machine, one run, read from a photo (`measurements/q10-2026-11-28-screen.jpg`,
numbers in the `.json`; check with `python3 measurements/compare.py`). Every row matched within 1 count.

| Finding | Evidence | Label |
|---|---|---|
| Frame is 58,688 T-states | reference and 50-frame counts identical to the no-contention values | measured (the rate in Hz was not) |
| HOME RAM delay has the `6,5,4,3,2,1,0,0` amount and shape | read at `$4000`, `$7FFF`, write `$5AFF` | measured |
| Same with code running from screen RAM (fetches and the rest) | `X5A` row | measured |
| EXROM and **empty** DOCK paged at `$4000` are delayed **like HOME** | `EXR`, `DCK` rows equal `R40` | measured; **contradicts** the statement below; see caveat |
| Port reads are delayed the same for low byte `$FB`, `$FE`, `$FF`, `$F4` | all four equal the model's "ULA port" rows, for high byte `$80` and `$40` | measured; **differs from Fuse** for `$FB` |
| No snow with I = `$40` | owner watched; saw none | measured |

Caveats: the probe does not read back any byte to prove the EXROM or DOCK was really paged in, and no cartridge
was meant to be fitted (DOCK RAM or ROM was not tested). Check that before calling the DOCK/EXROM result settled.
The counts are averages over two frames: they do **not** pin down the first delayed T-state. Not tested: port
writes, ports `$F5`/`$F6` and other low bytes, interrupt during `DI`, `$FF` read-back.

## Outside source: ts2068-p4
[timex-sinclair-projects/ts2068-p4](https://github.com/timex-sinclair-projects/ts2068-p4) (read 2026-11-28; a TS2068
on an ESP32-P4; GPL-2.0-or-later, so **no code is copied here**). Its `PLAN.md` reports, as statements by David
Anderson (TS-Pico developer), not as measurements:
- only HOME RAM `$4000-$7FFF` goes through the SCLD; DOCK, EXROM and other banks are not delayed even there;
- the SCLD stops the Z80 clock outright, and the 2068 shows no "snow";
- Fuse is wrong to delay DOCK and EXROM; ZEsarUX's pattern is copied from the 48K, so the two agreeing proves nothing.

Its `test/basic/q10probe.asm` measures contention, port delays, DOCK/EXROM delay, frame length and snow on a real
machine, and shows the counts on screen. Its notes (2026-10-31) say **not yet run on hardware**; no later result
was seen. On our spike machine with contention off, its REF and FRM counts equal the numbers in its
`docs/NOTES.md` exactly (loaded from audio; 58,688 T per frame), and every "lost" row is 0, as expected.

## Contention models
**Default: "measured"** (from the section above).
- Memory: any access or internal cycle with an address in `$4000-$7FFF`, whatever bank is mapped there (pending
  the paging check). In each of the 192 screen lines, for 128 T, delay by position mod 8: `6,5,4,3,2,1,0,0`.
- Port reads: every tested port behaves as the 48K-style "ULA port": high byte outside `$40-$7F`: 1 T free,
  then delayed, then 3 T; high byte inside: delayed, 1 T, delayed, 3 T. Untested ports and writes: assume the same.
- First delayed T: 9,168 (Fuse's value, **not** measured).

Also offered: **None** (as TSRun) and **Fuse** (differs from "measured" in which ports are delayed). The earlier
guess derived from the manual (`2,1,0,0`) is **dropped**: it does not match the machine.

## What each oracle is trusted for
| Oracle | Use | Do not use for |
|---|---|---|
| TSRun | CPU results, paging, screen contents, AY writes | contention, timing inside an instruction, MEMPTR flags |
| Fuse | frame length, a contention reference, interrupt window | proof of real hardware |
| ZEsarUX (`~/ts2068-debug`) | paging, screens, stepping | frame timing, contention, AY pitch |
| Technical Manual | documented facts | anything it does not state |

## Z80 test vectors (spike B)
[SingleStepTests/z80](https://github.com/SingleStepTests/z80), MIT. 1,604 files of 1,000 tests, about 1.37 GB,
one row per T-state. Made from another emulator core with fixes, so not hardware truth. **Known gap:** random
registers almost never end a block instruction (none of the 1,000 `LDIR` tests has BC = 1). Block instructions
need our own last-step tests, and ZEXALL.

## To measure on the real machine (PROJECT_PLAN section 5)
Frame length; contention cost and pattern; first-pixel position; interrupt during `DI`; `$FF` read-back.
